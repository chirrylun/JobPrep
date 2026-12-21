import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { IllegalAction, act, randomSeed, replay, scoreAttempt, start, validateScenario, view, type PlayerAction, type Scenario, type SimState } from '@jobprep/sim'

// Simulation routes. The browser only ever sends which button was pressed.
// State, hidden rules and scoring stay here, and the score is rebuilt from the saved log.
//   POST /sim/start              { slug }                       start, or carry on with an unfinished attempt
//   GET  /sim/attempts/:id                                      the current screen (for refresh or a dropped connection)
//   POST /sim/attempts/:id/act   { seq, actionId, thingId? }    one decision
//   POST /sim/attempts/:id/finish                               the score

type Row = { id: string; slug: string; version: number; content: unknown; status: string }
const cache = new Map<string, { at: number; scenario: Scenario; row: Row }>()
const CACHE_MS = 60_000

async function loadById(db: SupabaseClient, scenarioId: string): Promise<{ scenario: Scenario; row: Row } | null> {
  const hit = cache.get(scenarioId)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit
  const { data } = await db.from('sim_scenarios').select('id, slug, version, content, status').eq('id', scenarioId).maybeSingle()
  if (!data) return null
  const v = validateScenario(data.content)
  if (!v.ok) return null
  const entry = { at: Date.now(), scenario: v.scenario, row: data as Row }
  cache.set(scenarioId, entry)
  return entry
}

async function latestPublished(db: SupabaseClient, slug: string): Promise<string | null> {
  const { data } = await db.from('sim_scenarios').select('id').eq('slug', slug).eq('status', 'published').order('version', { ascending: false }).limit(1).maybeSingle()
  return data?.id ?? null
}

const userId = (req: any): string => req.user.id

export function registerSimRoutes(app: FastifyInstance, db: SupabaseClient) {
  const mine = async (id: string, uid: string) => {
    const { data } = await db.from('sim_attempts').select('*').eq('id', id).eq('user_id', uid).maybeSingle()
    return data
  }
  const expired = (a: { expires_at: string | null }) => !!a.expires_at && new Date(a.expires_at).getTime() < Date.now()

  const resync = async (id: string, seed: unknown, sc: Scenario): Promise<SimState | null> => {
    const { data: events } = await db.from('sim_events').select('seq, action_id, thing_id').eq('attempt_id', id).order('seq')
    if (!events || events.some((e, i) => e.seq !== i)) return null
    try {
      const state = replay(sc, Number(seed), events.map((e) => ({ actionId: e.action_id, thingId: e.thing_id ?? undefined })))
      await db.from('sim_attempts').update({ state, turn: state.turn }).eq('id', id).eq('status', 'in_progress')
      return state
    } catch {
      return null
    }
  }

  app.post('/sim/start', async (req, reply) => {
    const body = z.object({ slug: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/) }).safeParse(req.body)
    if (!body.success) return reply.code(400).send({ error: 'Bad request' })
    const uid = userId(req)
    const scenarioId = await latestPublished(db, body.data.slug)
    if (!scenarioId) return reply.code(404).send({ error: 'Not found' })
    const loaded = await loadById(db, scenarioId)
    if (!loaded) return reply.code(500).send({ error: 'This test is not ready' })

    // Carry on where they stopped, if there is a live attempt.
    const { data: open } = await db.from('sim_attempts').select('*').eq('user_id', uid).eq('scenario_id', scenarioId).eq('status', 'in_progress').order('started_at', { ascending: false }).limit(1).maybeSingle()
    if (open && !expired(open)) return { attemptId: open.id, view: view(loaded.scenario, open.state as SimState) }

    const seed = randomSeed()
    const state = start(loaded.scenario, seed)
    const limit = loaded.scenario.timeLimitSeconds
    const { data, error } = await db.from('sim_attempts').insert({
      user_id: uid, scenario_id: scenarioId, seed, state, turn: 0,
      expires_at: limit ? new Date(Date.now() + limit * 1000).toISOString() : null,
    }).select('id').single()
    if (error || !data) return reply.code(500).send({ error: 'Could not start' })
    return { attemptId: data.id, view: view(loaded.scenario, state) }
  })

  app.get('/sim/attempts/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const a = await mine(id, userId(req))
    if (!a) return reply.code(404).send({ error: 'Not found' })
    const loaded = await loadById(db, a.scenario_id)
    if (!loaded) return reply.code(500).send({ error: 'This test is not ready' })
    return { status: a.status, view: view(loaded.scenario, a.state as SimState) }
  })

  app.post('/sim/attempts/:id/act', async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = z.object({
      seq: z.number().int().min(0),
      actionId: z.string().max(40),
      thingId: z.string().max(40).optional(),
    }).safeParse(req.body)
    if (!body.success) return reply.code(400).send({ error: 'Bad request' })
    const a = await mine(id, userId(req))
    if (!a) return reply.code(404).send({ error: 'Not found' })
    const loaded = await loadById(db, a.scenario_id)
    if (!loaded) return reply.code(500).send({ error: 'This test is not ready' })
    const sc = loaded.scenario
    const state = a.state as SimState

    if (a.status !== 'in_progress') return reply.code(409).send({ error: 'Finished', view: view(sc, state) })
    if (expired(a)) {
      await db.from('sim_attempts').update({ status: 'expired', finished_at: new Date().toISOString() }).eq('id', id).eq('status', 'in_progress')
      return reply.code(410).send({ error: 'Time is up' })
    }
    // A repeated tap (slow network, double click) must not count twice: show where things stand.
    if (body.data.seq < a.turn) return { view: view(sc, state) }
    if (body.data.seq > a.turn) return reply.code(409).send({ error: 'Out of step', view: view(sc, state) })

    const move: PlayerAction = { actionId: body.data.actionId, thingId: body.data.thingId }
    let next: SimState
    try {
      next = act(sc, state, move)
    } catch (e) {
      if (e instanceof IllegalAction) return reply.code(400).send({ error: e.message })
      throw e
    }

    // Log first. The primary key on (attempt, seq) means the same decision can only be saved once.
    const { error: logErr } = await db.from('sim_events').insert({ attempt_id: id, seq: a.turn, action_id: move.actionId, thing_id: move.thingId ?? null })
    if (logErr) {
      // The saved log is the truth. If the stored state fell behind it, rebuild the state from the log.
      const synced = await resync(id, a.seed, sc)
      return reply.code(409).send({ error: 'Out of step', view: synced ? view(sc, synced) : undefined })
    }
    const { error: upErr } = await db.from('sim_attempts').update({ state: next, turn: next.turn }).eq('id', id).eq('turn', a.turn)
    if (upErr) {
      await resync(id, a.seed, sc)
      return reply.code(500).send({ error: 'Could not save' })
    }
    return { view: view(sc, next) }
  })

  app.post('/sim/attempts/:id/finish', async (req, reply) => {
    const { id } = req.params as { id: string }
    const a = await mine(id, userId(req))
    if (!a) return reply.code(404).send({ error: 'Not found' })
    const loaded = await loadById(db, a.scenario_id)
    if (!loaded) return reply.code(500).send({ error: 'This test is not ready' })
    const sc = loaded.scenario

    // Already scored: give the same answer again.
    if (a.status === 'submitted' && a.result) return seekerResult(a.result)

    const { data: events } = await db.from('sim_events').select('seq, action_id, thing_id').eq('attempt_id', id).order('seq')
    const log: PlayerAction[] = (events ?? []).map((e) => ({ actionId: e.action_id, thingId: e.thing_id ?? undefined }))
    if ((events ?? []).some((e, i) => e.seq !== i)) return reply.code(500).send({ error: 'The record is incomplete' })
    // Scored from the saved log, not from the state the browser has been shown.
    if (replay(sc, Number(a.seed), log).turn < sc.turns.total) return reply.code(409).send({ error: 'Not finished yet' })

    const result = scoreAttempt(sc, Number(a.seed), log)
    const { error } = await db.from('sim_attempts').update({ status: 'submitted', finished_at: new Date().toISOString(), result }).eq('id', id).eq('status', 'in_progress')
    if (error) return reply.code(500).send({ error: 'Could not save' })
    return seekerResult(result)
  })
}

/** The seeker sees a score, a short status and at most one strength and one gap. Nothing else. */
function seekerResult(result: any) {
  return { score: result.overall as number, band: result.band as string, strongest: result.strongest as string | undefined, weakest: result.weakest as string | undefined }
}

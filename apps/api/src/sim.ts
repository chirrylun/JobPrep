import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { IllegalAction, act, combineResults, planDecisions, randomSeed, replay, scoreAttempt, start, validateScenario, view, type Module, type PlayerAction, type PlayerView, type Result as ScoreResult, type Scenario, type SimState } from '@jobprep/sim'

// Simulation routes. The browser only ever sends which button was pressed.
// State, hidden rules and scoring stay here, and the score is rebuilt from the saved log.
// Everything is keyed by the test attempt, so a simulation can only be run from a test the person started:
// retakes, limits, links and the test's clock all work as for any other test.
//   POST /sim/:ta/start                                   open the test (or carry on where they stopped)
//   GET  /sim/:ta                                         the current screen
//   POST /sim/:ta/act    { seq, actionId, thingId? }      one decision
//   POST /sim/:ta/finish                                  the score (also once time is up: decisions made so far count)
//
// A role test is made of one or more modules (published scenarios, pinned to a version). The recruiter's minutes are
// shared between them by weight, and each module's number of decisions follows from its share and its own pace.
// The test's clock is test_attempts.expires_at, set when the seeker pressed Start.

type Mod = { slug: string; version: number; weight: number; skills?: string[] }
type Loaded = { id: string; scenario: Scenario }
const cache = new Map<string, { at: number; v: Loaded }>()
const CACHE_MS = 60_000

async function loadVersion(db: SupabaseClient, slug: string, version: number): Promise<Loaded | null> {
  const key = `${slug}@${version}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.v
  const { data } = await db.from('sim_scenarios').select('id, content, status').eq('slug', slug).eq('version', version).maybeSingle()
  if (!data || data.status === 'draft') return null
  const v = validateScenario(data.content)
  if (!v.ok) return null
  const loaded = { id: data.id as string, scenario: v.scenario }
  cache.set(key, { at: Date.now(), v: loaded })
  return loaded
}

type Run = {
  ta: { id: string; user_id: string; status: string; expires_at: string | null; started_at?: string }
  minutes: number
  mods: Mod[]
  loaded: Loaded[]
  totals: number[] // decisions per module
  only?: string[] // the skills the recruiter chose, if they chose
}

const userId = (req: any): string => req.user.id
const secondsLeft = (iso: string | null): number | null => (iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 1000)) : null)
const timeUp = (iso: string | null) => !!iso && new Date(iso).getTime() <= Date.now()

export function registerSimRoutes(app: FastifyInstance, db: SupabaseClient) {
  /** The test attempt, its modules and how many decisions each has. Null if it is not theirs or not a simulation. */
  async function loadRun(taId: string, uid: string): Promise<Run | 'notfound' | 'broken'> {
    const { data: ta } = await db.from('test_attempts').select('id, user_id, status, expires_at, started_at, test_id').eq('id', taId).eq('user_id', uid).maybeSingle()
    if (!ta) return 'notfound'
    const { data: test } = await db.from('tests').select('settings').eq('id', ta.test_id).maybeSingle()
    const s = (test?.settings ?? {}) as { sim?: Mod[]; minutes?: number; skills?: string[] }
    if (!Array.isArray(s.sim) || s.sim.length === 0) return 'notfound'
    const loaded: Loaded[] = []
    for (const m of s.sim) {
      const l = await loadVersion(db, m.slug, m.version)
      if (!l) return 'broken'
      loaded.push(l)
    }
    const minutes = s.minutes ?? 15
    const modules: Module[] = s.sim.map((m, i) => ({ scenario: loaded[i].scenario, weight: m.weight }))
    const only = Array.isArray(s.skills) && s.skills.length > 0 ? s.skills : undefined
    return { ta, minutes, mods: s.sim, loaded, totals: planDecisions(modules, minutes), only }
  }
  const asModules = (r: Run): Module[] => r.mods.map((m, i) => ({ scenario: r.loaded[i].scenario, weight: m.weight, skills: m.skills }))

  type Att = { id: string; module: number; seed: number; state: SimState; turn: number; status: string }
  const attempts = async (taId: string): Promise<Att[]> => {
    const { data } = await db.from('sim_attempts').select('id, module, seed, state, turn, status').eq('test_attempt_id', taId).order('module')
    return (data ?? []) as Att[]
  }

  /** Opens the module's run if it has none yet. */
  async function openModule(r: Run, index: number): Promise<Att | null> {
    const existing = (await attempts(r.ta.id)).find((a) => a.module === index)
    if (existing) return existing
    const sc = r.loaded[index].scenario
    const seed = randomSeed()
    const state = start(sc, seed, r.totals[index])
    const { data, error } = await db.from('sim_attempts').insert({
      user_id: r.ta.user_id, scenario_id: r.loaded[index].id, seed, state, turn: 0, test_attempt_id: r.ta.id, module: index, expires_at: r.ta.expires_at,
    }).select('id, module, seed, state, turn, status').single()
    if (error || !data) return (await attempts(r.ta.id)).find((a) => a.module === index) ?? null // two taps at once: the other one won
    return data as Att
  }

  /** The module the person is on: the first one that is not done. */
  async function current(r: Run): Promise<{ index: number; att: Att } | 'all-done' | null> {
    const list = await attempts(r.ta.id)
    for (let i = 0; i < r.mods.length; i++) {
      const a = list.find((x) => x.module === i)
      if (!a) {
        const opened = await openModule(r, i)
        return opened ? { index: i, att: opened } : null
      }
      if (!(a.state as SimState).done) return { index: i, att: a }
    }
    return 'all-done'
  }

  /** What the phone shows. Progress runs across all modules, so it is one bar for the whole test. */
  function screen(r: Run, index: number, att: Att, done: number): { view: PlayerView; module: { index: number; of: number; title: string }; secondsLeft: number | null } {
    const v = view(r.loaded[index].scenario, att.state)
    const ofAll = r.totals.reduce((a, b) => a + b, 0)
    return {
      view: { ...v, progress: { ...v.progress, turn: done + att.state.turn, of: ofAll } },
      module: { index, of: r.mods.length, title: r.loaded[index].scenario.title },
      secondsLeft: secondsLeft(r.ta.expires_at),
    }
  }
  const decisionsBefore = (r: Run, index: number) => r.totals.slice(0, index).reduce((a, b) => a + b, 0)

  async function resync(att: Att, sc: Scenario, total: number): Promise<SimState | null> {
    const { data: events } = await db.from('sim_events').select('seq, action_id, thing_id').eq('attempt_id', att.id).order('seq')
    if (!events || events.some((e, i) => e.seq !== i)) return null
    try {
      const state = replay(sc, Number(att.seed), events.map((e) => ({ actionId: e.action_id, thingId: e.thing_id ?? undefined })), total)
      await db.from('sim_attempts').update({ state, turn: state.turn }).eq('id', att.id).eq('status', 'in_progress')
      return state
    } catch {
      return null
    }
  }

  const taParam = z.object({ ta: z.string().uuid() })

  async function enter(req: any, reply: any) {
    const p = taParam.safeParse(req.params)
    if (!p.success) { reply.code(400).send({ error: 'Bad request' }); return null }
    const r = await loadRun(p.data.ta, userId(req))
    if (r === 'notfound') { req.log.warn({ ta: p.data.ta }, 'sim: attempt not found for this user'); reply.code(404).send({ error: 'Not found' }); return null }
    if (r === 'broken') { req.log.error({ ta: p.data.ta }, 'sim: a module could not be loaded'); reply.code(500).send({ error: 'This test is not ready' }); return null }
    return r
  }

  app.post('/sim/:ta/start', async (req, reply) => {
    const r = await enter(req, reply); if (!r) return
    if (r.ta.status !== 'in_progress') return reply.code(409).send({ error: 'Finished' })
    const c = await current(r)
    if (!c) return reply.code(500).send({ error: 'Could not start' })
    if (c === 'all-done') return { done: true }
    return screen(r, c.index, c.att, decisionsBefore(r, c.index))
  })

  app.get('/sim/:ta', async (req, reply) => {
    const r = await enter(req, reply); if (!r) return
    const c = await current(r)
    if (!c) return reply.code(500).send({ error: 'Could not load' })
    if (c === 'all-done') return { done: true }
    return screen(r, c.index, c.att, decisionsBefore(r, c.index))
  })

  app.post('/sim/:ta/act', async (req, reply) => {
    const r = await enter(req, reply); if (!r) return
    const body = z.object({ seq: z.number().int().min(0), actionId: z.string().max(40), thingId: z.string().max(40).optional() }).safeParse(req.body)
    if (!body.success) return reply.code(400).send({ error: 'Bad request' })
    if (r.ta.status !== 'in_progress') return reply.code(409).send({ error: 'Finished' })
    // Out of time: no more decisions. The client then asks for the score, which counts what was done.
    if (timeUp(r.ta.expires_at)) return reply.code(410).send({ error: 'Time is up' })
    const c = await current(r)
    if (!c) return reply.code(500).send({ error: 'Could not load' })
    if (c === 'all-done') return { done: true }
    const done = decisionsBefore(r, c.index)
    const sc = r.loaded[c.index].scenario
    const state = c.att.state

    // A repeated tap (slow network, double click) must not count twice: show where things stand.
    const seq = body.data.seq - done
    if (seq < state.turn) return screen(r, c.index, c.att, done)
    if (seq > state.turn) return reply.code(409).send({ error: 'Out of step', ...screen(r, c.index, c.att, done) })

    const move: PlayerAction = { actionId: body.data.actionId, thingId: body.data.thingId }
    let next: SimState
    try {
      next = act(sc, state, move)
    } catch (e) {
      if (e instanceof IllegalAction) return reply.code(400).send({ error: e.message })
      throw e
    }
    // Log first. The primary key on (attempt, seq) means the same decision can only be saved once.
    const { error: logErr } = await db.from('sim_events').insert({ attempt_id: c.att.id, seq: state.turn, action_id: move.actionId, thing_id: move.thingId ?? null })
    if (logErr) {
      const synced = await resync(c.att, sc, r.totals[c.index])
      return reply.code(409).send({ error: 'Out of step', ...(synced ? screen(r, c.index, { ...c.att, state: synced }, done) : {}) })
    }
    const { error: upErr } = await db.from('sim_attempts').update({ state: next, turn: next.turn }).eq('id', c.att.id).eq('turn', state.turn)
    if (upErr) {
      await resync(c.att, sc, r.totals[c.index])
      return reply.code(500).send({ error: 'Could not save' })
    }
    // Module finished: go straight on to the next one, or tell the phone the test is complete.
    if (next.done) {
      const nxt = await current(r)
      if (nxt && nxt !== 'all-done') return screen(r, nxt.index, nxt.att, decisionsBefore(r, nxt.index))
      return { done: true, ...screen(r, c.index, { ...c.att, state: next }, done) }
    }
    return screen(r, c.index, { ...c.att, state: next }, done)
  })

  app.post('/sim/:ta/finish', async (req, reply) => {
    const r = await enter(req, reply); if (!r) return
    // Already scored: give the same answer again, and make sure the score reached the test.
    const { data: ta2 } = await db.from('test_attempts').select('status, result').eq('id', r.ta.id).maybeSingle()
    const list = await attempts(r.ta.id)
    const allDone = r.mods.every((_, i) => !!list.find((x) => x.module === i && (x.state as SimState).done))
    if (ta2?.status === 'submitted' && ta2.result) return seekerResult(ta2.result)
    // Not all decisions made: only allowed once the time is up. Decisions not made earn nothing.
    if (!allDone && !timeUp(r.ta.expires_at)) return reply.code(409).send({ error: 'Not finished yet' })

    // Scored from the saved logs, not from any state the browser has been shown.
    const results: (ScoreResult | null)[] = []
    for (let i = 0; i < r.mods.length; i++) {
      const att = list.find((x) => x.module === i)
      if (!att) { results.push(null); continue } // never reached
      const { data: events } = await db.from('sim_events').select('seq, action_id, thing_id').eq('attempt_id', att.id).order('seq')
      if ((events ?? []).some((e, k) => e.seq !== k)) return reply.code(500).send({ error: 'The record is incomplete' })
      const log: PlayerAction[] = (events ?? []).map((e) => ({ actionId: e.action_id, thingId: e.thing_id ?? undefined }))
      const res = scoreAttempt(r.loaded[i].scenario, Number(att.seed), log, { partial: true, total: r.totals[i] })
      results.push(res)
      await db.from('sim_attempts').update({ status: 'submitted', finished_at: new Date().toISOString(), result: res }).eq('id', att.id).eq('status', 'in_progress')
    }
    const combined = combineResults(asModules(r), results, r.only)
    const { error } = await db.rpc('finish_sim_test_attempt', { p_attempt: r.ta.id, p_result: testResult(combined, handling(r, allDone)) })
    if (error) return reply.code(500).send({ error: 'Could not save' })
    return seekerResult(combined)
  })
}

type Handling = { used_seconds: number | null; allowed_seconds: number | null; finished: boolean }

/** How the test was handled: time used out of the time allowed, and whether every decision was made before the clock ran out. */
function handling(r: Run, allDone: boolean): Handling {
  const start = r.ta.started_at ? new Date(r.ta.started_at).getTime() : null
  const end = r.ta.expires_at ? new Date(r.ta.expires_at).getTime() : null
  const allowed = start !== null && end !== null ? Math.round((end - start) / 1000) : null
  const used = start === null ? null : Math.max(0, Math.round((Math.min(Date.now(), end ?? Infinity) - start) / 1000))
  return { used_seconds: used, allowed_seconds: allowed, finished: allDone }
}

/** The same shape the ranking screens already read for role tests: a band, an overall score and one ratio per area. */
function testResult(r: ScoreResult, handled: Handling) {
  return {
    handling: handled,
    band: r.band,
    overall: r.overall,
    competencies: r.skills.map((s) => ({ key: s.id, name: s.label, weight: 1, ratio: Math.round(s.score) / 100 })),
    missing: [] as string[],
    claims: [] as unknown[],
    strongest: r.strongest,
    weakest: r.weakest,
  }
}

/** The seeker sees a score, a short status and at most one strength and one gap. Nothing else. */
function seekerResult(result: any) {
  return { score: result.overall as number, band: result.band as string, strongest: result.strongest as string | undefined, weakest: result.weakest as string | undefined }
}

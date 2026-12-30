import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { Busy, CodeError, Kit, finishKit, markKit, runStage, saveStage, submitStage, viewKitAttempt, includedStages } from '@jobprep/code'
import type { Clock, KitRow, KitStore, PartScore } from '@jobprep/code'

// Project kits. The browser sends answers; the server marks them with fixed checks in a sandbox.
//   GET  /kit/:ta/:m                  the project (no hidden checks, solutions, planted bugs or skill names), saved answers, time left
//   POST /kit/:ta/:m/:stage/save   {answer}  keep the answer as typed (autosave)
//   POST /kit/:ta/:m/:stage/run    {code}    fix and build stages: run the visible checks
//   POST /kit/:ta/:m/:stage/submit {answer}  hand in one stage
//   POST /kit/:ta/:m/finish           mark everything (a stage not handed in is marked from its last saved answer)
// :ta is the test attempt, :m is the position in the test's settings.code list. Only the person who started it can use these.

export type CodeMod = { slug: string; version: number; weight?: number; skills?: string[]; stages?: string[] }
type LoadedKit = { at: number; kit: Kit }
const cache = new Map<string, LoadedKit>()
const CACHE_MS = 60_000

/** A published project, parsed. Null if it is missing, a draft or malformed. */
export async function loadKit(db: SupabaseClient, slug: string, version: number): Promise<Kit | null> {
  const key = `${slug}@${version}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.kit
  const { data } = await db.from('kits').select('content, status').eq('slug', slug).eq('version', version).maybeSingle()
  if (!data || data.status === 'draft') return null
  const parsed = Kit.safeParse(data.content)
  if (!parsed.success) return null
  cache.set(key, { at: Date.now(), kit: parsed.data })
  return parsed.data
}

/** What this test uses of the project: its picked skills, and the stages chosen when the test was made. */
const pickedOf = (m: CodeMod) => ({ skills: m.skills && m.skills.length ? m.skills : undefined, stages: m.stages && m.stages.length ? m.stages : undefined })

/** The saved answers of one project in one attempt. */
export function kitStore(db: SupabaseClient, taId: string, uid: string, m: number): KitStore {
  return {
    async rows() {
      const { data } = await db.from('kit_attempts').select('stage_id, answer, runs, last_run_at, submitted').eq('test_attempt_id', taId).eq('module', m)
      return (data ?? []).map((r): KitRow => ({ stageId: r.stage_id, answer: r.answer, runs: r.runs, lastRunAt: r.last_run_at ? new Date(r.last_run_at).getTime() : null, submitted: r.submitted }))
    },
    async save(stageId, patch) {
      const row: Record<string, unknown> = { test_attempt_id: taId, user_id: uid, module: m, stage_id: stageId, updated_at: new Date().toISOString() }
      if (patch.answer !== undefined) row.answer = patch.answer
      if (patch.runs !== undefined) row.runs = patch.runs
      if (patch.lastRunAt !== undefined) row.last_run_at = patch.lastRunAt === null ? null : new Date(patch.lastRunAt).toISOString()
      if (patch.submitted !== undefined) row.submitted = patch.submitted
      const { error } = await db.from('kit_attempts').upsert(row, { onConflict: 'test_attempt_id,module,stage_id' })
      if (error) throw new CodeError(500, 'Could not save')
    },
  }
}

/** Where a person's projects stand: the score of each, and whether every stage has been handed in or closed. */
export async function codeStanding(db: SupabaseClient, taId: string, mods: CodeMod[], _only?: string[]): Promise<{ parts: PartScore[]; allMarked: boolean } | 'broken'> {
  const { data } = await db.from('kit_attempts').select('module, stage_id, answer, submitted').eq('test_attempt_id', taId)
  const rows = data ?? []
  const parts: PartScore[] = []
  let allMarked = true
  for (let m = 0; m < mods.length; m++) {
    const kit = await loadKit(db, mods[m].slug, mods[m].version)
    if (!kit) return 'broken'
    const picked = pickedOf(mods[m])
    const mine = rows.filter((r) => r.module === m)
    const stages = includedStages(kit, picked)
    if (stages.some((s) => !mine.find((r) => r.stage_id === s.id && r.submitted))) allMarked = false
    const answers: Record<string, unknown> = {}
    for (const r of mine) answers[r.stage_id] = r.answer
    const res = await markKit(kit, answers, picked)
    const labels = Object.fromEntries(kit.skills.map((k) => [k.id, k.label]))
    parts.push({ weight: mods[m].weight ?? 1, overall: res.overall, skills: Object.entries(res.skills).map(([id, s]) => ({ id, label: labels[id] ?? id, score: s.score })) })
  }
  return { parts, allMarked }
}

/** Closes every project of an attempt from what was saved. Used when time ran out and nobody came back. */
export async function markAllCode(db: SupabaseClient, taId: string, uid: string, mods: CodeMod[]): Promise<void> {
  for (let m = 0; m < mods.length; m++) {
    const kit = await loadKit(db, mods[m].slug, mods[m].version)
    if (kit) await finishKit(kit, pickedOf(mods[m]), kitStore(db, taId, uid, m))
  }
}

/** `onFinished` runs after a project is closed, so the test can be finished once every part is done. */
export function registerCodeRoutes(app: FastifyInstance, db: SupabaseClient, onFinished: (taId: string, uid: string) => Promise<void>) {
  const params = z.object({ ta: z.string().uuid(), m: z.coerce.number().int().min(0).max(9), stage: z.string().regex(/^[a-z0-9_]{2,40}$/).optional() })
  const saveBody = z.object({ answer: z.unknown() })
  const runBody = z.object({ code: z.string().max(20_000) })

  /** Everything the rules need, for this person's attempt. Null if it is not theirs or has no such project. */
  async function load(req: any, reply: any) {
    const p = params.safeParse(req.params)
    if (!p.success) { reply.code(400).send({ error: 'Bad request' }); return null }
    const uid = req.user.id as string
    const { data: ta } = await db.from('test_attempts').select('id, user_id, expires_at, test_id').eq('id', p.data.ta).eq('user_id', uid).maybeSingle()
    if (!ta) { reply.code(404).send({ error: 'Not found' }); return null }
    const { data: test } = await db.from('tests').select('settings').eq('id', ta.test_id).maybeSingle()
    const mod = ((test?.settings as { code?: CodeMod[] } | null)?.code ?? [])[p.data.m]
    if (!mod) { reply.code(404).send({ error: 'Not found' }); return null }
    const kit = await loadKit(db, mod.slug, mod.version)
    if (!kit) { req.log.error({ mod }, 'kit: project could not be loaded'); reply.code(500).send({ error: 'This test is not ready' }); return null }
    const store = kitStore(db, ta.id as string, uid, p.data.m)
    const clock = (): Clock => ({ now: Date.now(), endsAt: ta.expires_at ? new Date(ta.expires_at).getTime() : null })
    return { p: p.data, kit, picked: pickedOf(mod), store, clock }
  }

  const fail = (reply: any, e: unknown) => {
    if (e instanceof CodeError) return reply.code(e.status).send({ error: e.message })
    if (e instanceof Busy) return reply.code(503).send({ error: 'Many people are running code right now. Please try again in a moment.' })
    throw e
  }

  app.get('/kit/:ta/:m', async (req, reply) => {
    const c = await load(req, reply); if (!c) return
    try { return await viewKitAttempt(c.kit, c.picked, c.store, c.clock()) } catch (e) { return fail(reply, e) }
  })
  app.post('/kit/:ta/:m/:stage/save', async (req, reply) => {
    const c = await load(req, reply); if (!c) return
    const b = saveBody.safeParse(req.body); if (!b.success || !c.p.stage) return reply.code(400).send({ error: 'Bad request' })
    try { return await saveStage(c.kit, c.picked, c.store, c.clock(), c.p.stage, b.data.answer) } catch (e) { return fail(reply, e) }
  })
  app.post('/kit/:ta/:m/:stage/run', async (req, reply) => {
    const c = await load(req, reply); if (!c) return
    const b = runBody.safeParse(req.body); if (!b.success || !c.p.stage) return reply.code(400).send({ error: 'Bad request' })
    try { return await runStage(c.kit, c.picked, c.store, c.clock(), c.p.stage, b.data.code) } catch (e) { return fail(reply, e) }
  })
  app.post('/kit/:ta/:m/:stage/submit', async (req, reply) => {
    const c = await load(req, reply); if (!c) return
    const b = saveBody.safeParse(req.body); if (!b.success || !c.p.stage) return reply.code(400).send({ error: 'Bad request' })
    try { return await submitStage(c.kit, c.picked, c.store, c.clock(), c.p.stage, b.data.answer) } catch (e) { return fail(reply, e) }
  })
  app.post('/kit/:ta/:m/finish', async (req, reply) => {
    const c = await load(req, reply); if (!c) return
    try {
      await finishKit(c.kit, c.picked, c.store)
      await onFinished(c.p.ta, (req as any).user.id as string)
      return { done: true }
    } catch (e) { return fail(reply, e) }
  })
}

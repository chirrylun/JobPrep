import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { CodeError, Problem, finishPart, runInWorker, runVisible, saveDraft, scoreCodeSkills, submitOne, viewPart } from '@jobprep/code'
import type { Clock, PartScore, Row, Runner, Store } from '@jobprep/code'

// Coding parts. The browser sends code; the server runs it in a sandbox and marks it.
//   GET  /code/:ta/:m                  the problems (no hidden checks), the saved code, the time left
//   POST /code/:ta/:m/:i/save  {code}  keep the code as typed (autosave), without running it
//   POST /code/:ta/:m/:i/run   {code}  run the visible checks
//   POST /code/:ta/:m/:i/submit {code} hand in problem i: every check runs, the candidate is only told it was saved
//   POST /code/:ta/:m/finish           mark everything (anything not handed in is marked from its last saved code)
// :ta is the test attempt, :m is the position in the test's settings.code list. It only works for the person who started it.

export type CodeMod = { slug: string; version: number; weight?: number; skills?: string[] }
type Mod = CodeMod
type LoadedPart = { at: number; id: string; problems: Problem[]; skills: string[]; labels: Record<string, string> }
const cache = new Map<string, LoadedPart>()
const CACHE_MS = 60_000

// In the built server the worker is its own file beside server.js. While developing it is read from the package.
const workerFile = import.meta.url.endsWith('.ts')
  ? new URL('../../../packages/code/src/worker.ts', import.meta.url)
  : new URL('./codeWorker.js', import.meta.url)
const runner: Runner = (p, code, only) => runInWorker(p, code, only, { workerFile })

/** A published code part, with the skills it can check and their plain names. Null if it is missing, a draft or malformed. */
export async function loadCodePart(db: SupabaseClient, slug: string, version: number): Promise<LoadedPart | null> {
  const key = `${slug}@${version}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit
  const { data } = await db.from('code_parts').select('id, problems, status, skills, skill_labels').eq('slug', slug).eq('version', version).maybeSingle()
  if (!data || data.status === 'draft') return null
  const parsed = z.array(Problem).safeParse(data.problems)
  if (!parsed.success) return null
  const v: LoadedPart = { at: Date.now(), id: data.id as string, problems: parsed.data, skills: (data.skills ?? []) as string[], labels: (data.skill_labels ?? {}) as Record<string, string> }
  cache.set(key, v)
  return v
}

/** Where a person's coding parts stand: the score of each, and whether every problem in every part has been marked. */
export async function codeStanding(db: SupabaseClient, taId: string, mods: CodeMod[], only?: string[]): Promise<{ parts: PartScore[]; allMarked: boolean } | 'broken'> {
  const { data } = await db.from('code_attempts').select('module, problem_index, score, submitted').eq('test_attempt_id', taId)
  const rows = data ?? []
  const parts: PartScore[] = []
  let allMarked = true
  for (let m = 0; m < mods.length; m++) {
    const part = await loadCodePart(db, mods[m].slug, mods[m].version)
    if (!part) return 'broken'
    const mine = rows.filter((r) => r.module === m)
    if (part.problems.some((_, i) => !mine.find((r) => r.problem_index === i && r.submitted))) allMarked = false
    const scores = part.problems.map((_, i) => mine.find((r) => r.problem_index === i)?.score ?? null)
    const ids = mods[m].skills?.length ? mods[m].skills! : part.skills
    const sc = scoreCodeSkills(part.problems, scores, ids, part.labels, only)
    parts.push({ ...sc, weight: mods[m].weight ?? 1 })
  }
  return { parts, allMarked }
}

/** The saved rows of one coding part of one attempt. */
export function codeStore(db: SupabaseClient, taId: string, uid: string, m: number): Store {
  return {
    async rows() {
      const { data } = await db.from('code_attempts').select('problem_index, code, runs, last_run_at, submitted, score, result').eq('test_attempt_id', taId).eq('module', m)
      return (data ?? []).map((r): Row => ({ problemIndex: r.problem_index, code: r.code, runs: r.runs, lastRunAt: r.last_run_at ? new Date(r.last_run_at).getTime() : null, submitted: r.submitted, score: r.score, result: r.result }))
    },
    async save(i, patch) {
      const row: Record<string, unknown> = { test_attempt_id: taId, user_id: uid, module: m, problem_index: i, updated_at: new Date().toISOString() }
      if (patch.code !== undefined) row.code = patch.code
      if (patch.runs !== undefined) row.runs = patch.runs
      if (patch.lastRunAt !== undefined) row.last_run_at = patch.lastRunAt === null ? null : new Date(patch.lastRunAt).toISOString()
      if (patch.submitted !== undefined) row.submitted = patch.submitted
      if (patch.score !== undefined) row.score = patch.score
      if (patch.result !== undefined) row.result = patch.result
      const { error } = await db.from('code_attempts').upsert(row, { onConflict: 'test_attempt_id,module,problem_index' })
      if (error) throw new CodeError(500, 'Could not save')
    },
  }
}

/** Marks every coding part of an attempt from what was saved, handed in or not. Used when time ran out and nobody came back. */
export async function markAllCode(db: SupabaseClient, taId: string, uid: string, mods: CodeMod[]): Promise<void> {
  for (let m = 0; m < mods.length; m++) {
    const part = await loadCodePart(db, mods[m].slug, mods[m].version)
    if (part) await finishPart(part.problems, codeStore(db, taId, uid, m), runner)
  }
}

/** `onFinished` runs after a part is marked, so the test can be closed once every part is done. */
export function registerCodeRoutes(app: FastifyInstance, db: SupabaseClient, onFinished: (taId: string, uid: string) => Promise<void>) {
  const loadPart = (slug: string, version: number) => loadCodePart(db, slug, version)

  const params = z.object({ ta: z.string().uuid(), m: z.coerce.number().int().min(0).max(9), i: z.coerce.number().int().min(0).max(9).optional() })
  const body = z.object({ code: z.string().max(20_000) })

  /** Everything the rules need, for this person's attempt. Null if it is not theirs or has no such part. */
  async function load(req: any, reply: any) {
    const p = params.safeParse(req.params)
    if (!p.success) { reply.code(400).send({ error: 'Bad request' }); return null }
    const uid = req.user.id as string
    const { data: ta } = await db.from('test_attempts').select('id, user_id, expires_at, test_id').eq('id', p.data.ta).eq('user_id', uid).maybeSingle()
    if (!ta) { reply.code(404).send({ error: 'Not found' }); return null }
    const { data: test } = await db.from('tests').select('settings').eq('id', ta.test_id).maybeSingle()
    const mod = ((test?.settings as { code?: Mod[] } | null)?.code ?? [])[p.data.m]
    if (!mod) { reply.code(404).send({ error: 'Not found' }); return null }
    const part = await loadPart(mod.slug, mod.version)
    if (!part) { req.log.error({ mod }, 'code: part could not be loaded'); reply.code(500).send({ error: 'This test is not ready' }); return null }
    const store = codeStore(db, ta.id as string, uid, p.data.m)
    const clock = (): Clock => ({ now: Date.now(), endsAt: ta.expires_at ? new Date(ta.expires_at).getTime() : null })
    return { p: p.data, part, store, clock }
  }

  const fail = (reply: any, e: unknown) => {
    if (e instanceof CodeError) return reply.code(e.status).send({ error: e.message })
    if ((e as Error)?.message === 'busy') return reply.code(503).send({ error: 'Lots of people are running code right now. Try again in a moment.' })
    throw e
  }

  app.get('/code/:ta/:m', async (req, reply) => {
    const c = await load(req, reply); if (!c) return
    try { return await viewPart(c.part.problems, c.store, c.clock()) } catch (e) { return fail(reply, e) }
  })
  app.post('/code/:ta/:m/:i/save', async (req, reply) => {
    const c = await load(req, reply); if (!c) return
    const b = body.safeParse(req.body); if (!b.success || c.p.i === undefined) return reply.code(400).send({ error: 'Bad request' })
    try { return await saveDraft(c.part.problems, c.store, c.clock(), c.p.i, b.data.code) } catch (e) { return fail(reply, e) }
  })
  app.post('/code/:ta/:m/:i/run', async (req, reply) => {
    const c = await load(req, reply); if (!c) return
    const b = body.safeParse(req.body); if (!b.success || c.p.i === undefined) return reply.code(400).send({ error: 'Bad request' })
    try { return await runVisible(c.part.problems, c.store, runner, c.clock(), c.p.i, b.data.code) } catch (e) { return fail(reply, e) }
  })
  app.post('/code/:ta/:m/:i/submit', async (req, reply) => {
    const c = await load(req, reply); if (!c) return
    const b = body.safeParse(req.body); if (!b.success || c.p.i === undefined) return reply.code(400).send({ error: 'Bad request' })
    try { return await submitOne(c.part.problems, c.store, runner, c.clock(), c.p.i, b.data.code) } catch (e) { return fail(reply, e) }
  })
  app.post('/code/:ta/:m/finish', async (req, reply) => {
    const c = await load(req, reply); if (!c) return
    try {
      const r = await finishPart(c.part.problems, c.store, runner)
      await onFinished(c.p.ta, (req as any).user.id as string)
      return r
    } catch (e) { return fail(reply, e) }
  })
}

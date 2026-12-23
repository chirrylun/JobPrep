import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { checkScenario, validateScenario, type Scenario } from '@jobprep/sim'

// Admin routes for adding scenarios. Only people in app_admins can use them.
//   GET  /admin/sim/scenarios          one row per scenario (latest version)
//   GET  /admin/sim/scenarios/:slug    the latest version's content
//   POST /admin/sim/check  {content}   validate, then play it with the test bots at the shortest, normal and longest length
//   POST /admin/sim/save   {content, publish}   save as a draft, or publish as a new version
// A published version never changes. Publishing again makes version + 1, and tests already created keep the version they were made with.

const userId = (req: any): string => req.user.id

export type Report = { at: 'shortest' | 'normal' | 'longest'; decisions: number; random: number; greedy: number; strong: number; trick: string; trickScore: number; warnings: string[] }

/**
 * Plays the scenario with simple bots. This runs inside a web request, so it has to stay quick: the careful bot
 * is the slow one (its cost grows with the square of the run length), so it plays few games and the longest run
 * is checked at no more than 20 decisions.
 */
export function runChecks(sc: Scenario, only?: Report['at']): Report[] {
  const L = sc.length
  const all: [Report['at'], number][] = [['shortest', L.min], ['normal', L.reference], ['longest', Math.min(L.max, 20)]]
  const points = only ? all.filter(([at]) => at === only) : all
  return points.map(([at, total]) => {
    const c = checkScenario(sc, { seeds: 6, rollouts: 2, strongSeeds: 3, total })
    return { at, decisions: total, random: Math.round(c.random), greedy: Math.round(c.greedy), strong: Math.round(c.strong), trick: c.bestTrick.action, trickScore: Math.round(c.bestTrick.score), warnings: c.warnings }
  })
}

export function registerSimAdminRoutes(app: FastifyInstance, db: SupabaseClient) {
  async function admin(req: any, reply: any): Promise<boolean> {
    const { data } = await db.from('app_admins').select('user_id').eq('user_id', userId(req)).maybeSingle()
    if (!data) { reply.code(403).send({ error: 'Not allowed' }); return false }
    return true
  }

  app.get('/admin/sim/scenarios', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const { data, error } = await db.from('sim_scenarios').select('slug, version, title, status, created_at').order('slug').order('version', { ascending: false })
    if (error) return reply.code(500).send({ error: 'Could not load' })
    const bySlug = new Map<string, { slug: string; title: string; latest: number; status: string; published: number | null }>()
    for (const r of data ?? []) {
      const cur = bySlug.get(r.slug)
      if (!cur) bySlug.set(r.slug, { slug: r.slug, title: r.title, latest: r.version, status: r.status, published: r.status === 'published' ? r.version : null })
      else if (cur.published === null && r.status === 'published') cur.published = r.version
    }
    return { scenarios: [...bySlug.values()] }
  })

  app.get('/admin/sim/scenarios/:slug', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const p = z.object({ slug: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/) }).safeParse(req.params)
    if (!p.success) return reply.code(400).send({ error: 'Bad request' })
    const { data } = await db.from('sim_scenarios').select('version, status, content, check_report').eq('slug', p.data.slug).order('version', { ascending: false }).limit(1).maybeSingle()
    if (!data) return reply.code(404).send({ error: 'Not found' })
    return data
  })

  app.post('/admin/sim/check', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const body = z.object({ content: z.unknown() }).safeParse(req.body)
    if (!body.success) return reply.code(400).send({ error: 'Bad request' })
    const v = validateScenario(body.data.content)
    if (!v.ok) return { ok: false, errors: v.errors }
    return { ok: true, report: runChecks(v.scenario) }
  })

  app.post('/admin/sim/save', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const body = z.object({ content: z.unknown(), publish: z.boolean().default(false) }).safeParse(req.body)
    if (!body.success) return reply.code(400).send({ error: 'Bad request' })
    const v = validateScenario(body.data.content)
    if (!v.ok) return reply.code(422).send({ ok: false, errors: v.errors })
    const sc = v.scenario
    const slug = sc.id
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(slug)) return reply.code(422).send({ ok: false, errors: ['id: use lower case letters, numbers and _ (start with a letter)'] })

    const { data: rows } = await db.from('sim_scenarios').select('id, version, status').eq('slug', slug).order('version', { ascending: false })
    const draft = (rows ?? []).find((r) => r.status === 'draft')
    const nextVersion = (rows?.[0]?.version ?? 0) + (draft ? 0 : 1)
    const version = draft ? draft.version : nextVersion
    const content = { ...(body.data.content as object), version }
    // Publishing only records one quick check. The full check is the Check button.
    const report = body.data.publish ? runChecks(sc, 'normal') : null
    const row = { slug, version, title: sc.title, content, status: body.data.publish ? 'published' : 'draft', check_report: report }
    const q = draft
      ? db.from('sim_scenarios').update(row).eq('id', draft.id)
      : db.from('sim_scenarios').insert(row)
    const { error } = await q
    if (error) return reply.code(500).send({ error: 'Could not save' })
    if (body.data.publish) await db.from('sim_scenarios').update({ status: 'retired' }).eq('slug', slug).eq('status', 'published').lt('version', version)
    return { ok: true, slug, version, status: row.status, report }
  })
}

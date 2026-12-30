import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { CodeError, Kit, checkKit, runStage, viewKitAttempt } from '@jobprep/code'
import type { KitRow, KitStore } from '@jobprep/code'
import example from '../../../packages/code/kits/backend-orders.json'

// Admin routes for project kits. Only people in app_admins can use them.
//   GET  /admin/kits                    one row per project (latest version)
//   GET  /admin/kits/example            the finished example project, to download and edit
//   GET  /admin/kits/:slug              the latest version's file
//   POST /admin/kits/check   {content}  the automatic check: a line for every rule that fails, naming the stage
//   POST /admin/kits/save    {content, publish}   save as a draft, or publish as a new version (publishing needs a clean check)
//   POST /admin/kits/:slug/retire       stop offering it in new tests (tests already made keep working)
//   POST /admin/kits/preview {content}  what a candidate would see, without any attempt
//   POST /admin/kits/preview/run {content, stage, code}   run the visible checks of one stage
// A published version never changes. Publishing again makes version + 1, and tests already created keep the version they were made with.

const userId = (req: any): string => req.user.id
const slugOk = /^[a-z][a-z0-9_]{1,39}$/

/** A rough time for the whole project: each stage's own minutes, or an estimate by kind (the same estimate the database uses). */
export function minutesFor(k: Kit): number {
  const by = { read: 5, review: 4, fix: 10, build: 14, test: 10 } as const
  const m = k.stages.reduce((n, s) => n + (s.minutes ?? by[s.kind]), 0)
  return Math.min(180, Math.max(10, Math.ceil(m / 5) * 5))
}

export function registerKitAdminRoutes(app: FastifyInstance, db: SupabaseClient) {
  async function admin(req: any, reply: any): Promise<boolean> {
    const { data } = await db.from('app_admins').select('user_id').eq('user_id', userId(req)).maybeSingle()
    if (!data) { reply.code(403).send({ error: 'Not allowed' }); return false }
    return true
  }
  const body = z.object({ content: z.unknown() })

  app.get('/admin/kits', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const { data, error } = await db.from('kits').select('slug, version, title, track, status, minutes, created_at').order('slug').order('version', { ascending: false })
    if (error) return reply.code(500).send({ error: 'Could not load' })
    const by = new Map<string, { slug: string; title: string; track: string; latest: number; status: string; published: number | null; minutes: number }>()
    for (const r of data ?? []) {
      const cur = by.get(r.slug)
      if (!cur) by.set(r.slug, { slug: r.slug, title: r.title, track: r.track, latest: r.version, status: r.status, published: r.status === 'published' ? r.version : null, minutes: r.minutes })
      else if (cur.published === null && r.status === 'published') cur.published = r.version
    }
    return { kits: [...by.values()] }
  })

  app.get('/admin/kits/example', async (req, reply) => {
    if (!(await admin(req, reply))) return
    return example
  })

  app.get('/admin/kits/:slug', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const p = z.object({ slug: z.string().regex(slugOk) }).safeParse(req.params)
    if (!p.success) return reply.code(400).send({ error: 'Bad request' })
    const { data } = await db.from('kits').select('version, status, content, check_report').eq('slug', p.data.slug).order('version', { ascending: false }).limit(1).maybeSingle()
    if (!data) return reply.code(404).send({ error: 'Not found' })
    return data
  })

  app.post('/admin/kits/check', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const b = body.safeParse(req.body)
    if (!b.success) return reply.code(400).send({ error: 'Bad request' })
    return await checkKit(b.data.content)
  })

  app.post('/admin/kits/save', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const b = z.object({ content: z.unknown(), publish: z.boolean().default(false) }).safeParse(req.body)
    if (!b.success) return reply.code(400).send({ error: 'Bad request' })
    const report = await checkKit(b.data.content)
    const parsed = Kit.safeParse(b.data.content)
    // A draft only has to be readable. Publishing needs every rule to pass.
    if (!parsed.success || (b.data.publish && !report.ok)) return reply.code(422).send({ ok: false, report })
    const kit = parsed.data
    if (!slugOk.test(kit.id)) return reply.code(422).send({ ok: false, report: { ...report, ok: false, problems: [{ message: 'id: use lower case letters, numbers and _ (start with a letter)' }] } })

    const { data: rows } = await db.from('kits').select('id, version, status').eq('slug', kit.id).order('version', { ascending: false })
    const draft = (rows ?? []).find((r) => r.status === 'draft')
    const version = draft ? draft.version : (rows?.[0]?.version ?? 0) + 1
    const row = { slug: kit.id, version, title: kit.title, track: kit.track, content: kit, skills: kit.skills, minutes: minutesFor(kit), status: b.data.publish ? 'published' : 'draft', check_report: report }
    const { error } = await (draft ? db.from('kits').update(row).eq('id', draft.id) : db.from('kits').insert(row))
    if (error) return reply.code(500).send({ error: 'Could not save' })
    if (b.data.publish) await db.from('kits').update({ status: 'retired' }).eq('slug', kit.id).eq('status', 'published').lt('version', version)
    return { ok: true, slug: kit.id, version, status: row.status, report }
  })

  app.post('/admin/kits/:slug/retire', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const p = z.object({ slug: z.string().regex(slugOk) }).safeParse(req.params)
    if (!p.success) return reply.code(400).send({ error: 'Bad request' })
    const { error } = await db.from('kits').update({ status: 'retired' }).eq('slug', p.data.slug).eq('status', 'published')
    if (error) return reply.code(500).send({ error: 'Could not retire' })
    return { ok: true }
  })

  // Preview: the candidate's view built from the file itself, with nothing saved anywhere.
  const memStore = (): KitStore => {
    const data: KitRow[] = []
    return { async rows() { return data }, async save(id, p) { const r = data.find((x) => x.stageId === id); if (r) Object.assign(r, p); else data.push({ stageId: id, answer: null, runs: 0, lastRunAt: null, submitted: false, ...p }) } }
  }
  app.post('/admin/kits/preview', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const b = body.safeParse(req.body); const k = Kit.safeParse(b.success ? b.data.content : null)
    if (!k.success) return reply.code(422).send({ error: 'This file is not readable yet. Run the check to see why.' })
    return await viewKitAttempt(k.data, undefined, memStore(), { now: Date.now(), endsAt: Date.now() + minutesFor(k.data) * 60_000 })
  })
  app.post('/admin/kits/preview/run', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const b = z.object({ content: z.unknown(), stage: z.string().max(40), code: z.string().max(20_000) }).safeParse(req.body)
    const k = Kit.safeParse(b.success ? b.data.content : null)
    if (!b.success || !k.success) return reply.code(422).send({ error: 'Not readable' })
    try { return await runStage(k.data, undefined, memStore(), { now: Date.now(), endsAt: null }, b.data.stage, b.data.code) } catch (e) {
      if (e instanceof CodeError) return reply.code(e.status).send({ error: e.message })
      throw e
    }
  })
}

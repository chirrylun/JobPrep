import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { CodeError, Kit, STAGE_LEVELS, checkKit, runStage, viewKitAttempt } from '@jobprep/code'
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
  const by = { read: 5, review: 4, fix: 10, build: 14, test: 10, component: 14 } as const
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

  // ---- Roles: which projects a role's test draws from ----
  //   GET    /admin/packs                      every role with its projects, plus the published projects that could be added
  //   POST   /admin/packs/:slug/projects {kit} add a published project to the role's pool
  //   POST   /admin/packs/:slug/projects/:kit/remove  take a project out of the pool
  //   POST   /admin/packs/:slug/pick {skills?, level?} the stages a candidate would get for those skills, and the minutes
  //   POST   /admin/packs/:slug/preview {skills?, level?}  the candidate's screen for that pick (nothing saved)
  //   POST   /admin/packs/:slug/preview/run {kit, stage, code}  run the visible checks of one stage
  type Mod = { kind?: string; slug: string; weight?: number; skills?: string[] }
  const packSlug = z.object({ slug: z.string().regex(/^[a-z][a-z0-9-]{1,59}$/) })
  const publishedKit = async (slug: string) => {
    const { data } = await db.from('kits').select('slug, version, title, track, content').eq('slug', slug).eq('status', 'published').order('version', { ascending: false }).limit(1).maybeSingle()
    const parsed = data ? Kit.safeParse(data.content) : null
    return data && parsed?.success ? { row: data, kit: parsed.data } : null
  }
  const brief = (k: Kit, version: number) => ({
    slug: k.id, title: k.title, track: k.track, version, stages: k.stages.length, minutes: minutesFor(k),
    skills: k.skills.map((s) => ({ id: s.id, label: s.label })),
    levels: Object.fromEntries(STAGE_LEVELS.map((l) => [l, k.stages.filter((s) => s.level === l).length])) as Record<(typeof STAGE_LEVELS)[number], number>,
    noLevel: k.stages.filter((s) => !s.level).length,
  })
  const loadPack = async (slug: string) => {
    const { data } = await db.from('role_packs').select('slug, name, area, status, modules').eq('slug', slug).maybeSingle()
    return data
  }
  const picked = async (modules: Mod[], skills: string[] | null, level: string | null = null) => {
    const { data, error } = await db.rpc('_pack_pick', { p_modules: modules, p_skills: skills && skills.length ? skills : null, p_level: level })
    if (error) throw new Error('pick failed')
    return (data ?? []) as { slug: string; stage_id: string; minutes: number; skills: string[] }[]
  }

  app.get('/admin/packs', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const [{ data: packs, error }, { data: kits }] = await Promise.all([
      db.from('role_packs').select('slug, name, area, status, modules').neq('status', 'hidden').order('area').order('name'),
      db.from('kits').select('slug, version, content').eq('status', 'published').order('version', { ascending: false }),
    ])
    if (error) return reply.code(500).send({ error: 'Could not load' })
    const latest = new Map<string, { version: number; kit: Kit }>()
    for (const r of kits ?? []) {
      if (latest.has(r.slug)) continue
      const k = Kit.safeParse(r.content)
      if (k.success) latest.set(r.slug, { version: r.version, kit: k.data })
    }
    const out = []
    for (const p of packs ?? []) {
      const mods = (p.modules ?? []) as Mod[]
      const projects = mods.filter((m) => m.kind === 'code').flatMap((m) => { const l = latest.get(m.slug); return l ? [brief(l.kit, l.version)] : [] })
      const missing = mods.filter((m) => m.kind === 'code' && !latest.has(m.slug)).map((m) => m.slug)
      const simParts = mods.filter((m) => m.kind !== 'code').length
      let minutes = 0
      if (projects.length) { try { minutes = (await picked(mods, null)).reduce((n, r) => n + r.minutes, 0) } catch { /* shown as 0 */ } }
      out.push({ slug: p.slug, name: p.name, area: p.area, status: p.status, projects, missing, simParts, minutes })
    }
    const inAny = new Set((packs ?? []).flatMap((p) => ((p.modules ?? []) as Mod[]).map((m) => m.slug)))
    const available = [...latest.values()].map((l) => ({ ...brief(l.kit, l.version), used: inAny.has(l.kit.id) }))
    return { packs: out, available }
  })

  // A new, empty role. It stays out of recruiters' lists until a test is added, because a role with no tests is not "ready".
  const newRole = z.object({
    name: z.string().trim().min(2).max(60), area: z.string().trim().min(2).max(40),
    aliases: z.array(z.string().trim().min(2).max(60)).max(20).default([]),
  })
  app.post('/admin/packs', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const b = newRole.safeParse(req.body)
    if (!b.success) return reply.code(400).send({ error: 'Give the role a name and an area.' })
    const base = b.data.name.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50)
    if (!/^[a-z][a-z0-9-]{1,49}$/.test(base)) return reply.code(400).send({ error: 'Start the name with a letter.' })
    const { data: taken } = await db.from('role_packs').select('slug, name').ilike('name', b.data.name)
    if (taken && taken.length > 0) return reply.code(409).send({ error: `There is already a role called ${taken[0].name}.` })
    const { data: used } = await db.from('role_packs').select('slug').like('slug', `${base}%`)
    const have = new Set((used ?? []).map((r) => r.slug))
    let slug = base
    for (let n = 2; have.has(slug); n++) slug = `${base}-${n}`
    const aliases = [...new Set([b.data.name.toLowerCase(), ...b.data.aliases.map((a) => a.toLowerCase())])]
    const { error } = await db.from('role_packs').insert({ slug, name: b.data.name, area: b.data.area, aliases, modules: [], status: 'published' })
    if (error) return reply.code(500).send({ error: 'Could not save' })
    return { slug }
  })

  app.post('/admin/packs/:slug/projects', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const p = packSlug.safeParse(req.params); const b = z.object({ kit: z.string().regex(slugOk) }).safeParse(req.body)
    if (!p.success || !b.success) return reply.code(400).send({ error: 'Bad request' })
    const pack = await loadPack(p.data.slug)
    if (!pack) return reply.code(404).send({ error: 'Not found' })
    if (!(await publishedKit(b.data.kit))) return reply.code(422).send({ error: 'Only a published project can be added.' })
    const mods = (pack.modules ?? []) as Mod[]
    if (mods.some((m) => m.slug === b.data.kit)) return { ok: true }
    if (mods.some((m) => m.kind !== 'code')) return reply.code(422).send({ error: 'This role is built from simulations. Projects can only be added to a tech role.' })
    const next = [...mods, { kind: 'code', slug: b.data.kit, weight: 1 }]
    const { error } = await db.from('role_packs').update({ modules: next }).eq('slug', pack.slug)
    if (error) return reply.code(500).send({ error: 'Could not save' })
    return { ok: true }
  })

  app.post('/admin/packs/:slug/projects/:kit/remove', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const p = packSlug.extend({ kit: z.string().regex(slugOk) }).safeParse(req.params)
    if (!p.success) return reply.code(400).send({ error: 'Bad request' })
    const pack = await loadPack(p.data.slug)
    if (!pack) return reply.code(404).send({ error: 'Not found' })
    const next = ((pack.modules ?? []) as Mod[]).filter((m) => m.slug !== p.data.kit)
    if (next.length === 0) return reply.code(422).send({ error: 'A role needs at least one project. Add another one first.' })
    const { error } = await db.from('role_packs').update({ modules: next }).eq('slug', pack.slug)
    if (error) return reply.code(500).send({ error: 'Could not save' })
    return { ok: true }
  })

  const pickBody = z.object({ skills: z.array(z.string().max(60)).max(30).optional(), level: z.enum(STAGE_LEVELS).optional() })
  app.post('/admin/packs/:slug/pick', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const p = packSlug.safeParse(req.params); const b = pickBody.safeParse(req.body ?? {})
    if (!p.success || !b.success) return reply.code(400).send({ error: 'Bad request' })
    const pack = await loadPack(p.data.slug)
    if (!pack) return reply.code(404).send({ error: 'Not found' })
    const mods = (pack.modules ?? []) as Mod[]
    const rows = await picked(mods, b.data.skills ?? null, b.data.level ?? null)
    const stages: { kit: string; kitTitle: string; id: string; title: string; kind: string; level: string | null; minutes: number; skills: string[] }[] = []
    const labels = new Map<string, string>()
    for (const m of mods) { const k = m.kind === 'code' ? await publishedKit(m.slug) : null; k?.kit.skills.forEach((x) => labels.set(x.id, x.label)) }
    for (const r of rows) {
      const k = await publishedKit(r.slug); if (!k) continue
      const s = k.kit.stages.find((x) => x.id === r.stage_id); if (!s) continue
      stages.push({ kit: r.slug, kitTitle: k.kit.title, id: s.id, title: s.title, kind: s.kind, level: s.level ?? null, minutes: r.minutes, skills: r.skills })
    }
    const covered = new Set(stages.flatMap((s) => s.skills))
    const wanted = b.data.skills?.length ? b.data.skills : [...labels.keys()]
    const uncovered = wanted.filter((id) => !covered.has(id)).map((id) => ({ id, label: labels.get(id) ?? id }))
    return { stages, minutes: stages.reduce((n, s) => n + s.minutes, 0), uncovered }
  })

  const clockFor = (mins: number) => ({ now: Date.now(), endsAt: Date.now() + mins * 60_000 })
  app.post('/admin/packs/:slug/preview', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const p = packSlug.safeParse(req.params); const b = pickBody.safeParse(req.body ?? {})
    if (!p.success || !b.success) return reply.code(400).send({ error: 'Bad request' })
    const pack = await loadPack(p.data.slug)
    if (!pack) return reply.code(404).send({ error: 'Not found' })
    const rows = await picked((pack.modules ?? []) as Mod[], b.data.skills ?? null, b.data.level ?? null)
    if (rows.length === 0) return reply.code(422).send({ error: 'No stages match this level and these skills.' })
    const kits = [...new Set(rows.map((r) => r.slug))]
    const stages: unknown[] = []
    for (const slug of kits) {
      const k = await publishedKit(slug); if (!k) continue
      const ids = rows.filter((r) => r.slug === slug).map((r) => r.stage_id)
      const v = await viewKitAttempt(k.kit, { stages: ids }, memStore(), clockFor(0))
      for (const s of v.stages) stages.push({ ...s, kit: slug })
    }
    const minutes = rows.reduce((n, r) => n + r.minutes, 0)
    return { id: pack.slug, title: pack.name, secondsLeft: minutes * 60, stages }
  })
  app.post('/admin/packs/:slug/preview/run', async (req, reply) => {
    if (!(await admin(req, reply))) return
    const b = z.object({ kit: z.string().regex(slugOk), stage: z.string().max(40), code: z.string().max(20_000) }).safeParse(req.body)
    if (!b.success) return reply.code(400).send({ error: 'Bad request' })
    const k = await publishedKit(b.data.kit)
    if (!k) return reply.code(404).send({ error: 'Not found' })
    try { return await runStage(k.kit, undefined, memStore(), { now: Date.now(), endsAt: null }, b.data.stage, b.data.code) } catch (e) {
      if (e instanceof CodeError) return reply.code(e.status).send({ error: e.message })
      throw e
    }
  })
}

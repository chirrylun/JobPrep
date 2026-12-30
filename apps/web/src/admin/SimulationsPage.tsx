import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { Card } from '../app/Card'
import { SimError } from '../lib/sim'
import { Field, Pill } from './ui'
import { ScenarioImport } from './ScenarioImport'
import type { Imported } from './ScenarioImport'
import { KITS_KEY, listKits } from '../lib/kitAdmin'
import { PACKS_KEY, SCENARIOS_KEY, STARTER, checkScenarioText, deletePack, getScenario, listPacks, listScenarios, saveScenario, savePack } from '../lib/simAdmin'
import type { AdminPack, CheckRow, PackModule } from '../lib/simAdmin'

const input = 'w-full rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink'

/** Where scenarios and role tests are set up. A role test is a few scenarios, each with a weight. Recruiters choose the skills to check, and the parts and time follow from that. */
export default function SimulationsPage() {
  const [tab, setTab] = useState<'tests' | 'scenarios'>('tests')
  return (
    <div className="fade-up space-y-5">
      <div>
        <h1 className="text-4xl leading-[1.05]">Simulations</h1>
        <p className="mt-2 text-lg text-muted">Scenarios are the hands-on parts. A role test puts one to four of them together for a job. Recruiters pick the time limit and the number of decisions follows from it.</p>
      </div>
      <div className="flex gap-2">
        {(['tests', 'scenarios'] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className={`rounded-full px-4 py-2 font-semibold ${tab === t ? 'bg-ink text-paper' : 'bg-chip'}`}>{t === 'tests' ? 'Role tests' : 'Scenarios'}</button>
        ))}
      </div>
      {tab === 'tests' ? <Packs /> : <Scenarios />}
    </div>
  )
}

function Report({ rows }: { rows: CheckRow[] }) {
  return (
    <div className="space-y-2 text-sm">
      <p className="text-muted">Average score of simple players at each length. A good scenario: random play low, careful play high.</p>
      {rows.map((r) => (
        <div key={r.at} className="rounded-2xl bg-chip px-4 py-3">
          <p className="font-semibold">{r.at} · {r.decisions} decisions</p>
          <p>Random {r.random} · Quick {r.greedy} · Careful {r.strong} · Best single trick “{r.trick}” {r.trickScore}</p>
          {r.warnings.map((w) => <p key={w} className="mt-1 font-semibold text-accent">{w}</p>)}
        </div>
      ))}
    </div>
  )
}

function Scenarios() {
  const qc = useQueryClient()
  const list = useQuery({ queryKey: SCENARIOS_KEY, queryFn: listScenarios })
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [report, setReport] = useState<CheckRow[] | null>(null)
  const [note, setNote] = useState('')

  function parse(): unknown | null {
    try { return JSON.parse(text) } catch { setErrors(['This is not valid JSON. Check commas and quotes.']); return null }
  }
  async function load(slug: string) {
    setBusy('load'); setErrors([]); setReport(null); setNote('')
    try { const r = await getScenario(slug); setText(JSON.stringify(r.content, null, 2)); setOpen(true); setNote(`Version ${r.version} (${r.status}).`) }
    catch { setErrors(['Could not open that scenario.']) }
    setBusy('')
  }
  async function check() {
    setErrors([]); setReport(null); setNote('')
    const c = parse(); if (c === null) return
    setBusy('check')
    try {
      const r = await checkScenarioText(c)
      if (r.ok) setReport(r.report); else setErrors(r.errors)
    } catch { setErrors(['Could not run the check.']) }
    setBusy('')
  }
  async function save(publish: boolean) {
    setErrors([]); setReport(null); setNote('')
    const c = parse(); if (c === null) return
    setBusy(publish ? 'publish' : 'save')
    try {
      const r = await saveScenario(c, publish)
      setReport(r.report); setNote(publish ? `Published as version ${r.version}. Tests made from now on use it.` : `Draft saved (version ${r.version}).`)
      await qc.invalidateQueries({ queryKey: SCENARIOS_KEY })
    } catch (e) {
      // The server did not answer in time: do not start another slow request. Otherwise the scenario most likely has a mistake, and the check says what.
      if (e instanceof SimError && (e.code === 0 || e.code >= 500)) setErrors(['The server did not answer in time. Wait a minute, press Check, then try again.'])
      else try { const r = await checkScenarioText(c); setErrors(r.ok ? ['Could not save. Please try again.'] : r.errors) } catch { setErrors(['Could not save. Please try again.']) }
    }
    setBusy('')
  }

  return (
    <div className="space-y-5">
      {list.isLoading && <p className="text-muted">Loading…</p>}
      {list.error && <p role="alert" className="font-semibold text-accent">Could not load scenarios.</p>}
      <ul className="space-y-3">
        {list.data?.map((s) => (
          <li key={s.slug} className="flex flex-wrap items-center gap-3 rounded-3xl border border-line bg-white p-5">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold">{s.title} <Pill tone={s.published ? 'good' : 'warn'}>{s.published ? `Live v${s.published}` : 'Draft'}</Pill>{s.status === 'draft' && s.published && <Pill>Newer draft v{s.latest}</Pill>}</p>
              <p className="mt-1 text-sm text-muted">{s.slug}</p>
            </div>
            <Button type="button" variant="ghost" disabled={!!busy} onClick={() => void load(s.slug)}>Edit</Button>
          </li>
        ))}
      </ul>
      {list.data?.length === 0 && <Card><p className="text-muted">No scenarios yet.</p></Card>}
      {!open && (
        <div className="space-y-4">
          <Button type="button" onClick={() => { setText(JSON.stringify(STARTER, null, 2)); setOpen(true); setErrors([]); setReport(null); setNote('') }}>New scenario</Button>
          <ScenarioImport onImported={(i) => { setText(JSON.stringify(i.scenario, null, 2)); setOpen(true); setErrors([]); setReport(null); setNote(`Imported “${i.scenario.title}” from the sheet. Press Check, then Save draft or Publish.`) }} />
        </div>
      )}
      {open && (
        <Card>
          <Field label="Scenario" hint="The id decides its short name. Saving again makes a new version.">
            <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} rows={22} className={`${input} font-mono text-sm`} />
          </Field>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button type="button" variant="ghost" disabled={!!busy} onClick={() => void check()}>{busy === 'check' ? 'Checking…' : 'Check'}</Button>
            <Button type="button" variant="ghost" disabled={!!busy} onClick={() => void save(false)}>{busy === 'save' ? 'Saving…' : 'Save draft'}</Button>
            <Button type="button" disabled={!!busy} onClick={() => void save(true)}>{busy === 'publish' ? 'Publishing…' : 'Publish'}</Button>
            <Button type="button" variant="ghost" disabled={!!busy} onClick={() => setOpen(false)}>Close</Button>
          </div>
          {note && <p role="status" className="mt-4 font-semibold text-leaf">{note}</p>}
          {errors.length > 0 && <ul role="alert" className="mt-4 list-disc space-y-1 pl-5 font-semibold text-accent">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
          {report && <div className="mt-4"><Report rows={report} /></div>}
        </Card>
      )}
    </div>
  )
}

function ImportBlock({ publishNow, setPublishNow, onImported, label }: { publishNow: boolean; setPublishNow: (b: boolean) => void; onImported: (i: Imported) => void | Promise<void>; label?: string }) {
  return (
    <div className="space-y-2">
      <ScenarioImport label={label ?? 'Import a role test from a sheet'} onImported={onImported} />
      <label className="flex items-center gap-2 text-sm text-muted">
        <input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} />
        Make the scenario live straight away (it is checked with the test players first)
      </label>
    </div>
  )
}

type Draft = { slug: string; name: string; area: string; level: string; aliases: string; modules: PackModule[]; minutes: number; status: 'draft' | 'published'; isNew: boolean }
const blank: Draft = { slug: '', name: '', area: 'Sales', level: 'mid', aliases: '', modules: [], minutes: 15, status: 'draft', isNew: true }

function Packs() {
  const qc = useQueryClient()
  const packs = useQuery({ queryKey: PACKS_KEY, queryFn: listPacks })
  const scenarios = useQuery({ queryKey: SCENARIOS_KEY, queryFn: listScenarios })
  const [d, setD] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [publishNow, setPublishNow] = useState(false)
  const kits = useQuery({ queryKey: KITS_KEY, queryFn: listKits })
  const live = scenarios.data?.filter((s) => s.published) ?? []
  const liveKits = kits.data?.filter((k) => k.published) ?? []

  /** A sheet can hold the scenario and the role. The scenario is saved, and the role form is filled in, ready to save. */
  async function fromSheet(i: Imported) {
    setError(''); setNote('')
    let version = 0
    try {
      const r = await saveScenario(i.scenario, publishNow)
      version = r.version
    } catch {
      let msg = 'Could not save the scenario from this sheet.'
      try { const c = await checkScenarioText(i.scenario); if (!c.ok) msg = c.errors.join(' ') } catch { /* keep the general message */ }
      setError(msg); return
    }
    await qc.invalidateQueries({ queryKey: SCENARIOS_KEY })
    const mod: PackModule = { slug: i.scenario.id, weight: i.role?.weight ?? 1 }
    const base: Draft = d ?? {
      ...blank,
      slug: i.role?.slug ?? i.scenario.id.replace(/_/g, '-'), name: i.role?.name ?? i.scenario.title, area: i.role?.area ?? blank.area,
      level: i.role?.level ?? blank.level, aliases: (i.role?.aliases ?? []).join(', '), minutes: i.role?.minutes ?? blank.minutes,
    }
    const modules = base.modules.some((m) => m.slug === mod.slug) ? base.modules : [...base.modules, mod].slice(0, 4)
    setD({ ...base, modules })
    setNote(publishNow
      ? `“${i.scenario.title}” is live (version ${version}) and added below. Check the role details, then save.`
      : `“${i.scenario.title}” is saved as a draft (version ${version}) and added below. Publish it in Scenarios before the role test goes live.`)
  }

  function edit(p: AdminPack) {
    setError(''); setD({ slug: p.slug, name: p.name, area: p.area, level: p.level, aliases: p.aliases.join(', '), modules: p.modules, minutes: p.minutes, status: p.status, isNew: false })
  }
  async function save(status: 'draft' | 'published') {
    if (!d) return
    setBusy(true); setError('')
    const e = await savePack({ slug: d.slug, name: d.name, area: d.area, level: d.level, aliases: d.aliases.split(',').map((a) => a.trim()).filter(Boolean), modules: d.modules, minutes: d.minutes, status })
    if (e) setError(e)
    else { await qc.invalidateQueries({ queryKey: PACKS_KEY }); await qc.invalidateQueries({ queryKey: ['tests', 'role-packs'] }); setD(null) }
    setBusy(false)
  }
  async function remove(slug: string) {
    if (!window.confirm('Delete this role test? Tests already made from it keep working.')) return
    const e = await deletePack(slug)
    if (e) setError(e); else await qc.invalidateQueries({ queryKey: PACKS_KEY })
  }
  const setMod = (i: number, m: Partial<PackModule>) => d && setD({ ...d, modules: d.modules.map((x, k) => (k === i ? { ...x, ...m } : x)) })

  return (
    <div className="space-y-5">
      {packs.isLoading && <p className="text-muted">Loading…</p>}
      {packs.error && <p role="alert" className="font-semibold text-accent">Could not load role tests.</p>}
      {error && !d && <p role="alert" className="font-semibold text-accent">{error}</p>}
      <ul className="space-y-3">
        {packs.data?.map((p) => (
          <li key={p.slug} className="flex flex-wrap items-center gap-3 rounded-3xl border border-line bg-white p-5">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold">{p.name} <Pill tone={p.status === 'published' ? 'good' : 'warn'}>{p.status === 'published' ? 'Live' : 'Draft'}</Pill></p>
              <p className="mt-1 text-sm text-muted">{p.area} · {p.modules.length} scenario{p.modules.length === 1 ? '' : 's'} · {p.min_minutes}–{p.max_minutes} min · {p.made} made</p>
            </div>
            <Button type="button" variant="ghost" onClick={() => edit(p)}>Edit</Button>
            <Button type="button" variant="ghost" onClick={() => void remove(p.slug)}>Delete</Button>
          </li>
        ))}
      </ul>
      {packs.data?.length === 0 && <Card><p className="text-muted">No role tests yet. Publish a scenario first, then put it in a role test.</p></Card>}
      {note && <p role="status" className="font-semibold text-leaf">{note}</p>}
      {!d && (
        <div className="space-y-4">
          <Button type="button" onClick={() => { setError(''); setNote(''); setD(blank) }}>New role test</Button>
          <ImportBlock publishNow={publishNow} setPublishNow={setPublishNow} onImported={fromSheet} />
        </div>
      )}
      {d && (
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name"><input className={input} value={d.name} maxLength={80} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="Sales Representative" /></Field>
            <Field label="Short name" hint="lower case, dashes"><input className={input} value={d.slug} disabled={!d.isNew} maxLength={60} onChange={(e) => setD({ ...d, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') })} placeholder="sales-rep" /></Field>
            <Field label="Area"><input className={input} value={d.area} maxLength={40} onChange={(e) => setD({ ...d, area: e.target.value })} /></Field>
            <Field label="Level">
              <select className={input} value={d.level} onChange={(e) => setD({ ...d, level: e.target.value })}>
                <option value="junior">Junior</option><option value="mid">Mid</option><option value="senior">Senior</option>
              </select>
            </Field>
          </div>
          <div className="mt-4"><Field label="Other names for this role" hint="Used to find it when a recruiter types a job title"><input className={input} value={d.aliases} onChange={(e) => setD({ ...d, aliases: e.target.value })} placeholder="sales agent, account executive" /></Field></div>

          <div className="mt-5"><ImportBlock publishNow={publishNow} setPublishNow={setPublishNow} onImported={fromSheet} label="Add a scenario from a sheet" /></div>
          <p className="mt-5 text-sm font-semibold">Parts <span className="font-normal text-muted">Each part checks some skills. A recruiter picks skills, and only the parts that check them are in the test. Time follows from the parts.</span></p>
          <ul className="mt-2 space-y-2">
            {d.modules.map((m, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <select aria-label="Scenario or project" className={`${input} flex-1`} value={m.slug ? `${m.kind === 'code' ? 'code' : 'sim'}:${m.slug}` : ''}
                  onChange={(e) => { const [k, ...rest] = e.target.value.split(':'); const { kind: _k, ...keep } = m; void _k; setD({ ...d, modules: d.modules.map((x, n) => (n === i ? { ...keep, slug: rest.join(':'), ...(k === 'code' ? { kind: 'code' as const } : {}) } : x)) }) }}>
                  <option value="">Choose a scenario or project</option>
                  <optgroup label="Scenarios">{live.map((s) => <option key={s.slug} value={`sim:${s.slug}`}>{s.title}</option>)}</optgroup>
                  <optgroup label="Projects">{liveKits.map((k) => <option key={k.slug} value={`code:${k.slug}`}>{k.title}</option>)}</optgroup>
                  {m.slug && !(m.kind === 'code' ? liveKits.some((k) => k.slug === m.slug) : live.some((s) => s.slug === m.slug)) && <option value={`${m.kind === 'code' ? 'code' : 'sim'}:${m.slug}`}>{m.slug} (not live)</option>}
                </select>
                <input aria-label="Skills this part checks" placeholder="Skill ids, comma separated. Empty means all." className={`${input} min-w-[16rem] flex-1`} value={(m.skills ?? []).join(', ')}
                  onChange={(e) => setMod(i, { skills: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} />
                <Button type="button" variant="ghost" onClick={() => setD({ ...d, modules: d.modules.filter((_, k) => k !== i) })}>Remove</Button>
              </li>
            ))}
          </ul>
          {d.modules.length < 4 && <Button type="button" variant="ghost" className="mt-2" onClick={() => setD({ ...d, modules: [...d.modules, { slug: '', weight: 1 }] })}>Add a part</Button>}

          {error && <p role="alert" className="mt-4 font-semibold text-accent">{error}</p>}
          <div className="mt-5 flex flex-wrap gap-3">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => void save('draft')}>Save draft</Button>
            <Button type="button" disabled={busy} onClick={() => void save('published')}>{busy ? 'Saving…' : 'Save and make live'}</Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setD(null)}>Close</Button>
          </div>
        </Card>
      )}
    </div>
  )
}

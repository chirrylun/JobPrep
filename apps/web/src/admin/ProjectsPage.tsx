import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { Card } from '../app/Card'
import { SimError } from '../lib/sim'
import { Pill } from './ui'
import { KITS_KEY, checkKitFile, downloadJson, getExample, getKit, listKits, previewKit, retireKit, saveKit } from '../lib/kitAdmin'
import type { KitPreview, KitReport } from '../lib/kitAdmin'

type Loaded = { name: string; content: unknown; title: string; id: string; skills: { id: string; label: string }[]; stages: number }

const KIND: Record<string, string> = { read: 'Read', review: 'Review', fix: 'Fix', build: 'Build', test: 'Write tests' }

function summary(name: string, content: unknown): Loaded | string {
  const c = content as { id?: unknown; title?: unknown; skills?: { id: string; label: string }[]; stages?: unknown[] }
  if (!c || typeof c !== 'object' || typeof c.id !== 'string' || typeof c.title !== 'string' || !Array.isArray(c.stages)) return 'This does not look like a project file. Download the example to see the shape.'
  return { name, content, title: c.title, id: c.id, skills: Array.isArray(c.skills) ? c.skills : [], stages: c.stages.length }
}

/** Where tech projects are added. A project is one JSON file: upload it, read the automatic check, save a draft or publish. */
export default function ProjectsPage() {
  const qc = useQueryClient()
  const list = useQuery({ queryKey: KITS_KEY, queryFn: listKits })
  const fileRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<Loaded | null>(null)
  const [report, setReport] = useState<KitReport | null>(null)
  const [preview, setPreview] = useState<KitPreview | null>(null)
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  const reset = () => { setReport(null); setPreview(null); setNote(''); setError('') }
  const slow = (e: unknown) => (e instanceof SimError && (e.code === 0 || e.code >= 500) ? 'The server did not answer in time. Wait a minute and try again.' : 'Something went wrong. Please try again.')

  async function runCheck(f: Loaded) {
    setBusy('check')
    try { setReport(await checkKitFile(f.content)) } catch (e) { setError(slow(e)) }
    setBusy('')
  }
  async function pick(f: File | undefined) {
    if (!f) return
    reset(); setFile(null)
    try {
      const s = summary(f.name, JSON.parse(await f.text()))
      if (typeof s === 'string') { setError(s) } else { setFile(s); await runCheck(s) }
    } catch { setError('This is not a valid JSON file.') }
    if (fileRef.current) fileRef.current.value = ''
  }
  async function openExisting(slug: string) {
    reset(); setBusy('load')
    try {
      const r = await getKit(slug)
      const s = summary(`${slug}.json`, r.content)
      if (typeof s === 'string') setError(s); else { setFile(s); await runCheck(s) }
    } catch { setError('Could not open that project.') }
    setBusy('')
  }
  async function save(publish: boolean) {
    if (!file) return
    setNote(''); setError(''); setBusy(publish ? 'publish' : 'save')
    try {
      const r = await saveKit(file.content, publish)
      setReport(r.report)
      if (r.ok) { setNote(publish ? `Published as version ${r.version}. Tests made from now on use it.` : `Draft saved (version ${r.version}).`); await qc.invalidateQueries({ queryKey: KITS_KEY }) }
      else setError(publish ? 'It cannot be published until the problems below are fixed.' : 'This file cannot be read yet. See the problems below.')
    } catch (e) {
      // A failed check comes back as an error status, so read it again to say why.
      try { const rep = await checkKitFile(file.content); setReport(rep); setError(rep.ok ? 'Could not save. Please try again.' : 'It cannot be saved until the problems below are fixed.') } catch { setError(slow(e)) }
    }
    setBusy('')
  }
  async function look() {
    if (!file) return
    setBusy('preview'); setError('')
    try { setPreview(await previewKit(file.content)) } catch { setError('Could not build the preview. Run the check to see why.') }
    setBusy('')
  }
  async function retire(slug: string) {
    if (!window.confirm('Stop offering this project in new tests? Tests already made keep working.')) return
    try { await retireKit(slug); await qc.invalidateQueries({ queryKey: KITS_KEY }) } catch { setError('Could not retire it.') }
  }
  async function template() {
    try { downloadJson('project-example.json', await getExample()) } catch { setError('Could not download the example.') }
  }

  return (
    <div className="fade-up space-y-5">
      <div>
        <h1 className="text-4xl leading-[1.05]">Projects</h1>
        <p className="mt-2 text-lg text-muted">A project is a small piece of real work for one tech role. Upload the file and we check it before it can go live. Recruiters pick the skills, and the stages follow.</p>
        <p className="mt-2 text-sm text-muted">Projects added to the same role pack form one pool, so use the same skill ids in each. A stage can set <code>minutes</code> (default: read 5, review 4, fix 10, build 14, test 10) and a <code>slot</code>; stages that share a slot are interchangeable and only one is used.</p>
      </div>

      {list.isLoading && <p className="text-muted">Loading…</p>}
      {list.error && <p role="alert" className="font-semibold text-accent">Could not load projects.</p>}
      <ul className="space-y-3">
        {list.data?.map((k) => (
          <li key={k.slug} className="flex flex-wrap items-center gap-3 rounded-3xl border border-line bg-white p-5">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold">{k.title} <Pill tone={k.published ? 'good' : 'warn'}>{k.published ? `Live v${k.published}` : k.status === 'retired' ? 'Retired' : 'Draft'}</Pill>{k.status === 'draft' && k.published && <Pill>Newer draft v{k.latest}</Pill>}</p>
              <p className="mt-1 text-sm text-muted">{k.slug} · {k.track} · about {k.minutes} minutes</p>
            </div>
            <Button type="button" variant="ghost" disabled={!!busy} onClick={() => void openExisting(k.slug)}>Open</Button>
            {k.published && <Button type="button" variant="ghost" onClick={() => void retire(k.slug)}>Retire</Button>}
          </li>
        ))}
      </ul>
      {list.data?.length === 0 && <Card><p className="text-muted">No projects yet.</p></Card>}

      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <input ref={fileRef} type="file" accept=".json,application/json" className="sr-only" aria-label="Project file" onChange={(e) => void pick(e.target.files?.[0])} />
          <Button type="button" disabled={!!busy} onClick={() => fileRef.current?.click()}>Upload a project file</Button>
          <Button type="button" variant="ghost" onClick={() => void template()}>Download the example</Button>
        </div>
        <p className="mt-2 text-sm text-muted">The example is a finished Backend project. Copy it, change it, upload it. A new file with the same id makes a new version.</p>

        {error && <p role="alert" className="mt-4 font-semibold text-accent">{error}</p>}
        {file && (
          <div className="mt-5 space-y-4">
            <div>
              <p className="font-semibold">{file.title} <span className="font-normal text-muted">· {file.id} · {file.stages} stages · {file.name}</span></p>
              <p className="mt-1 text-sm text-muted">Skills: {file.skills.map((s) => s.label).join(', ') || 'none listed'}</p>
            </div>
            {busy === 'check' && <p className="text-muted">Checking… this can take a few seconds.</p>}
            {report && <ReportView r={report} labels={Object.fromEntries(file.skills.map((s) => [s.id, s.label]))} />}
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="ghost" disabled={!!busy} onClick={() => void runCheck(file)}>Check again</Button>
              <Button type="button" variant="ghost" disabled={!!busy} onClick={() => void look()}>{busy === 'preview' ? 'Opening…' : 'Preview as a candidate'}</Button>
              <Button type="button" variant="ghost" disabled={!!busy} onClick={() => void save(false)}>{busy === 'save' ? 'Saving…' : 'Save draft'}</Button>
              <Button type="button" disabled={!!busy || !report?.ok} onClick={() => void save(true)}>{busy === 'publish' ? 'Publishing…' : 'Publish'}</Button>
            </div>
            {note && <p role="status" className="font-semibold text-leaf">{note}</p>}
            {preview && <PreviewView p={preview} />}
          </div>
        )}
      </Card>
    </div>
  )
}

function ReportView({ r, labels }: { r: KitReport; labels: Record<string, string> }) {
  const line = (f: { stage?: string; message: string }) => <li key={`${f.stage}${f.message}`}>{f.stage && <span className="font-semibold">{f.stage}: </span>}{f.message}</li>
  return (
    <div className="space-y-3 text-sm">
      <p role="status" className={`text-base font-semibold ${r.ok ? 'text-leaf' : 'text-accent'}`}>{r.ok ? 'The check passed. This project can be published.' : `The check found ${r.problems.length} ${r.problems.length === 1 ? 'problem' : 'problems'}.`}</p>
      {r.problems.length > 0 && <ul className="list-disc space-y-1 pl-5 text-accent">{r.problems.map(line)}</ul>}
      {r.warnings.length > 0 && <div><p className="font-semibold">Worth a look (does not stop publishing)</p><ul className="list-disc space-y-1 pl-5 text-muted">{r.warnings.map(line)}</ul></div>}
      <div>
        <p className="font-semibold">Checks for each skill</p>
        <div className="mt-1 flex flex-wrap gap-2">{Object.entries(r.skillUnits).map(([id, n]) => <Pill key={id} tone={n >= 3 ? 'good' : 'warn'}>{labels[id] ?? id}: {n}</Pill>)}</div>
      </div>
      {Object.keys(r.timings).length > 0 && <p className="text-muted">Model solution speed: {Object.entries(r.timings).map(([s, ms]) => `${s} ${ms} ms`).join(' · ')}</p>}
    </div>
  )
}

function PreviewView({ p }: { p: KitPreview }) {
  return (
    <div className="rounded-2xl bg-chip p-4 text-sm">
      <p className="font-semibold">What a candidate sees: {p.title}</p>
      <ol className="mt-2 space-y-2">
        {p.stages.map((s, i) => (
          <li key={s.id}><span className="font-semibold">{i + 1}. {s.title}</span> <Pill>{KIND[s.kind] ?? s.kind}</Pill>{s.intro && <p className="text-muted">{s.intro}</p>}{s.prompt && <p>{s.prompt}</p>}</li>
        ))}
      </ol>
      <p className="mt-2 text-muted">Hidden checks, model solutions, planted bugs and skill names are never sent. Running code in the preview comes with the candidate screen.</p>
    </div>
  )
}

import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { Card } from '../app/Card'
import { SimError } from '../lib/sim'
import { Pill } from './ui'
import { KITS_KEY, checkKitFile, downloadJson, getExample, saveKit } from '../lib/kitAdmin'
import type { KitReport } from '../lib/kitAdmin'

type Loaded = { name: string; content: unknown; title: string; id: string; skills: { id: string; label: string }[]; stages: number }

function summary(name: string, content: unknown): Loaded | string {
  const c = content as { id?: unknown; title?: unknown; skills?: { id: string; label: string }[]; stages?: unknown[] }
  if (!c || typeof c !== 'object' || typeof c.id !== 'string' || typeof c.title !== 'string' || !Array.isArray(c.stages)) return 'This does not look like a project file. Download the example to see the shape.'
  return { name, content, title: c.title, id: c.id, skills: Array.isArray(c.skills) ? c.skills : [], stages: c.stages.length }
}

/** A project is one JSON file: upload it, read the automatic check, save a draft or publish. Publishing hands the project to the role page. */
export default function ProjectUploader({ onPublished }: { onPublished: (slug: string) => Promise<void> }) {
  const qc = useQueryClient()
    const fileRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<Loaded | null>(null)
  const [report, setReport] = useState<KitReport | null>(null)
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  const reset = () => { setReport(null); setNote(''); setError('') }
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
  async function save(publish: boolean) {
    if (!file) return
    setNote(''); setError(''); setBusy(publish ? 'publish' : 'save')
    try {
      const r = await saveKit(file.content, publish)
      setReport(r.report)
      if (r.ok) { setNote(publish ? `Published and added to this role (version ${r.version}).` : `Draft saved (version ${r.version}).`); await qc.invalidateQueries({ queryKey: KITS_KEY }); if (publish) await onPublished(file.id) }
      else setError(publish ? 'It cannot be published until the problems below are fixed.' : 'This file cannot be read yet. See the problems below.')
    } catch (e) {
      // A failed check comes back as an error status, so read it again to say why.
      try { const rep = await checkKitFile(file.content); setReport(rep); setError(rep.ok ? 'Could not save. Please try again.' : 'It cannot be saved until the problems below are fixed.') } catch { setError(slow(e)) }
    }
    setBusy('')
  }
  async function template() {
    try { downloadJson('project-example.json', await getExample()) } catch { setError('Could not download the example.') }
  }

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <input ref={fileRef} type="file" accept=".json,application/json" className="sr-only" aria-label="Project file" onChange={(e) => void pick(e.target.files?.[0])} />
          <Button type="button" disabled={!!busy} onClick={() => fileRef.current?.click()}>Upload a test file</Button>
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
              <Button type="button" variant="ghost" disabled={!!busy} onClick={() => void save(false)}>{busy === 'save' ? 'Saving…' : 'Save draft'}</Button>
              <Button type="button" disabled={!!busy || !report?.ok} onClick={() => void save(true)}>{busy === 'publish' ? 'Publishing…' : 'Publish'}</Button>
            </div>
            {note && <p role="status" className="font-semibold text-leaf">{note}</p>}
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

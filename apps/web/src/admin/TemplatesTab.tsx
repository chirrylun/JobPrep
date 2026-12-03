import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { TemplateInputSchema } from '../../../../packages/shared/src/index'
import type { Blueprint, Level, Section, Slot, Status, TestMode, Track } from '../../../../packages/shared/src/index'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { Card } from '../app/Card'
import {
  QUESTIONS_KEY, TEMPLATES_KEY, TESTS_KEY, blueprintOf, deleteTemplate, generateTest, listQuestions, listTemplates, saveTemplate,
} from '../lib/admin'
import type { QuestionRow, TemplateRow } from '../lib/admin'
import { Field, Pill } from './ui'
import { KIND_LABEL, LEVELS, STATUSES, TRACKS, csv, input } from './consts'

type Draft = {
  name: string; description: string; mode: TestMode; track: Track; level: Level
  duration: string; passMark: number; status: Status; blueprint: Blueprint
}

const blankSlot = (): Slot => ({ kind: 'mcq', count: 3 })
const blankSection = (): Section => ({ title: '', scenario: '', slots: [blankSlot()] })

const emptyDraft = (): Draft => ({
  name: '', description: '', mode: 'practice', track: 'frontend', level: 'mid',
  duration: '', passMark: 60, status: 'draft', blueprint: { sections: [blankSection()] },
})

const fromRow = (r: TemplateRow): Draft => ({
  name: r.name, description: r.description, mode: r.mode, track: r.track, level: r.level,
  duration: r.duration_minutes ? String(r.duration_minutes) : '', passMark: r.pass_mark, status: r.status,
  blueprint: blueprintOf(r),
})

/** How many published questions could fill this slot (not counting other slots). */
function available(slot: Slot, d: Draft, bank: QuestionRow[]) {
  return bank.filter(
    (q) =>
      q.status === 'published' && q.kind === slot.kind && q.track === d.track && q.level === d.level &&
      (!slot.difficulty || q.difficulty === slot.difficulty) &&
      (!slot.topics?.length || q.topics.some((t) => slot.topics!.includes(t))),
  ).length
}

function Editor({ id, initial, bank, onDone }: { id: string | null; initial: Draft; bank: QuestionRow[]; onDone: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const [d, setD] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }))

  const setSection = (i: number, patch: Partial<Section>) =>
    set('blueprint', { sections: d.blueprint.sections.map((s, n) => (n === i ? { ...s, ...patch } : s)) })
  const setSlot = (i: number, j: number, patch: Partial<Slot>) =>
    setSection(i, { slots: d.blueprint.sections[i].slots.map((s, n) => (n === j ? { ...s, ...patch } : s)) })

  const total = d.blueprint.sections.reduce((n, s) => n + s.slots.reduce((m, x) => m + (x.count || 0), 0), 0)

  function parse() {
    const res = TemplateInputSchema.safeParse({
      name: d.name, description: d.description, mode: d.mode, track: d.track, level: d.level,
      durationMinutes: d.duration ? Number(d.duration) : null, passMark: d.passMark, status: d.status, blueprint: d.blueprint,
    })
    if (!res.success) {
      setError(res.error.issues[0]?.message ?? 'Check the form')
      return null
    }
    setError('')
    return res.data
  }

  async function save(): Promise<boolean> {
    const t = parse()
    if (!t) return false
    setBusy(true)
    const err = await saveTemplate(id, t)
    setBusy(false)
    if (err) { toast.error('Could not save', err); return false }
    await qc.invalidateQueries({ queryKey: TEMPLATES_KEY })
    return true
  }

  async function saveAndClose() {
    if (await save()) { toast.success('Template saved'); onDone() }
  }

  async function generate() {
    if (!id) return toast.info('Save the template first')
    if (!(await save())) return
    setBusy(true)
    const r = await generateTest(id, '')
    setBusy(false)
    if (r.error) return toast.error('Could not generate', r.error)
    await qc.invalidateQueries({ queryKey: TESTS_KEY })
    toast.success('Test generated', 'Find it under the Tests tab.')
  }

  async function remove() {
    if (!id || !window.confirm('Delete this template? Tests made from it stay.')) return
    const err = await deleteTemplate(id)
    if (err) return toast.error('Could not delete', err)
    await qc.invalidateQueries({ queryKey: TEMPLATES_KEY })
    onDone()
  }

  return (
    <div className="space-y-5">
      <Card title={id ? 'Edit template' : 'New template'}>
        <div className="space-y-4">
          <Field label="Name"><input className={input} value={d.name} maxLength={100} onChange={(e) => set('name', e.target.value)} placeholder="Mid-level React practise: forms and state" /></Field>
          <Field label="Description"><input className={input} value={d.description} maxLength={500} onChange={(e) => set('description', e.target.value)} /></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Mode">
              <select className={input} value={d.mode} onChange={(e) => set('mode', e.target.value as TestMode)}>
                <option value="practice">Practise (guided, no timer)</option>
                <option value="real">Real (timed, one attempt)</option>
              </select>
            </Field>
            <Field label="Role">
              <select className={input} value={d.track} onChange={(e) => set('track', e.target.value as Track)}>{TRACKS.map((t) => <option key={t}>{t}</option>)}</select>
            </Field>
            <Field label="Level">
              <select className={input} value={d.level} onChange={(e) => set('level', e.target.value as Level)}>{LEVELS.map((t) => <option key={t}>{t}</option>)}</select>
            </Field>
            <Field label="Time limit" hint="minutes, blank for none">
              <input className={input} inputMode="numeric" value={d.duration} onChange={(e) => set('duration', e.target.value.replace(/\D/g, '').slice(0, 3))} />
            </Field>
            <Field label="Pass mark" hint="%">
              <input className={input} inputMode="numeric" value={d.passMark} onChange={(e) => set('passMark', Math.min(100, Number(e.target.value.replace(/\D/g, '')) || 0))} />
            </Field>
            <Field label="Status">
              <select className={input} value={d.status} onChange={(e) => set('status', e.target.value as Status)}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
            </Field>
          </div>
        </div>
      </Card>

      {d.blueprint.sections.map((s, i) => (
        <Card key={i} title={`Section ${i + 1}`}>
          <div className="space-y-4">
            <Field label="Title"><input className={input} value={s.title} maxLength={100} onChange={(e) => setSection(i, { title: e.target.value })} /></Field>
            <Field label="Scenario" hint="the situation the candidate is dropped into">
              <textarea className={input} rows={2} maxLength={1500} value={s.scenario} onChange={(e) => setSection(i, { scenario: e.target.value })} />
            </Field>
            <div className="space-y-2">
              <p className="text-sm font-semibold">Questions to pick</p>
              {s.slots.map((slot, j) => {
                const have = available(slot, d, bank)
                const short = have < slot.count
                return (
                  <div key={j} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-paper p-3">
                    <input aria-label="Count" className={`${input} !w-16`} inputMode="numeric" value={slot.count}
                      onChange={(e) => setSlot(i, j, { count: Math.min(20, Number(e.target.value.replace(/\D/g, '')) || 0) })} />
                    <select aria-label="Type" className={`${input} !w-auto`} value={slot.kind} onChange={(e) => setSlot(i, j, { kind: e.target.value as Slot['kind'] })}>
                      {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                    <select aria-label="Difficulty" className={`${input} !w-auto`} value={slot.difficulty ?? ''} onChange={(e) => setSlot(i, j, { difficulty: e.target.value ? Number(e.target.value) : undefined })}>
                      <option value="">Any difficulty</option><option value={1}>Difficulty 1</option><option value={2}>Difficulty 2</option><option value={3}>Difficulty 3</option>
                    </select>
                    <input aria-label="Topics" className={`${input} !w-48`} placeholder="topics (optional)" defaultValue={slot.topics?.join(', ') ?? ''}
                      onBlur={(e) => setSlot(i, j, { topics: csv(e.target.value) })} />
                    <Pill tone={short ? 'warn' : 'good'}>{have} available</Pill>
                    {s.slots.length > 1 && (
                      <button type="button" className="ml-auto text-sm font-medium text-muted hover:text-ink" onClick={() => setSection(i, { slots: s.slots.filter((_, n) => n !== j) })}>Remove</button>
                    )}
                  </div>
                )
              })}
              {s.slots.length < 6 && <button type="button" className="text-sm font-semibold underline" onClick={() => setSection(i, { slots: [...s.slots, blankSlot()] })}>Add a slot</button>}
            </div>
            {d.blueprint.sections.length > 1 && (
              <button type="button" className="text-sm font-semibold text-accent hover:underline" onClick={() => set('blueprint', { sections: d.blueprint.sections.filter((_, n) => n !== i) })}>Remove section</button>
            )}
          </div>
        </Card>
      ))}
      {d.blueprint.sections.length < 8 && (
        <Button variant="ghost" onClick={() => set('blueprint', { sections: [...d.blueprint.sections, blankSection()] })}>Add a section</Button>
      )}

      {error && <p role="alert" className="font-semibold text-accent">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={busy} onClick={() => void saveAndClose()}>Save template</Button>
        <Button variant="ghost" disabled={busy || !id} onClick={() => void generate()}>Generate a test ({total} questions)</Button>
        <Button variant="ghost" onClick={onDone}>Close</Button>
        {id && <button type="button" onClick={() => void remove()} className="ml-auto text-sm font-semibold text-accent hover:underline">Delete</button>}
      </div>
    </div>
  )
}

export default function TemplatesTab() {
  const templates = useQuery({ queryKey: TEMPLATES_KEY, queryFn: listTemplates })
  const bank = useQuery({ queryKey: QUESTIONS_KEY, queryFn: listQuestions })
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null)

  if (editing) {
    return <Editor key={editing.id ?? 'new'} id={editing.id} initial={editing.draft} bank={bank.data ?? []} onDone={() => setEditing(null)} />
  }

  return (
    <div className="space-y-4">
      <div className="flex">
        <Button className="ml-auto" onClick={() => setEditing({ id: null, draft: emptyDraft() })}>New template</Button>
      </div>
      {templates.isLoading && <p className="text-muted">Loading…</p>}
      {templates.error && <p role="alert" className="font-semibold text-accent">Could not load templates.</p>}
      {templates.data?.length === 0 && <Card><p className="text-muted">No templates yet. A template is the recipe tests are generated from.</p></Card>}
      <ul className="space-y-3">
        {templates.data?.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => setEditing({ id: r.id, draft: fromRow(r) })} className="block w-full rounded-3xl border border-line bg-white p-5 text-left transition hover:border-ink">
              <div className="flex flex-wrap items-center gap-2">
                <Pill>{r.mode === 'real' ? 'Real' : 'Practise'}</Pill><Pill>{r.track}</Pill><Pill>{r.level}</Pill>
                <Pill>{r.duration_minutes ? `${r.duration_minutes} min` : 'No timer'}</Pill>
                <Pill tone={r.status === 'published' ? 'good' : r.status === 'draft' ? 'warn' : 'plain'}>{r.status}</Pill>
              </div>
              <p className="mt-3 font-semibold">{r.name}</p>
              {r.description && <p className="mt-1 text-sm text-muted">{r.description}</p>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

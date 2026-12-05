import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { TemplateInputSchema } from '../../../../packages/shared/src/index'
import type { Level, Section, Slot, Status, Track } from '../../../../packages/shared/src/index'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { TEMPLATES_KEY, TESTS_KEY, deleteTemplate, generateTest, saveTemplate } from '../lib/admin'
import type { QuestionRow } from '../lib/admin'
import { Choice, Pill } from './ui'
import { KIND_LABEL, LEVELS, TRACKS, csv, input } from './consts'
import { blankSection, blankSlot } from './templateDraft'
import type { TemplateDraft } from './templateDraft'
import Wizard from './Wizard'
import { starText } from '../lib/stars'
import type { WizardStep } from './Wizard'

/** How many published questions could fill this slot (not counting other slots). */
function available(slot: Slot, d: TemplateDraft, bank: QuestionRow[]) {
  return bank.filter(
    (q) =>
      q.status === 'published' && q.kind === slot.kind && q.track === d.track && q.level === d.level &&
      (!slot.difficulty || q.difficulty === slot.difficulty) &&
      (!slot.topics?.length || q.topics.some((t) => slot.topics!.includes(t))),
  ).length
}

const slotText = (s: Slot) =>
  `${s.count} × ${KIND_LABEL[s.kind]}${s.difficulty ? ` · ${starText(s.difficulty)}` : ''}${s.topics?.length ? ` · ${s.topics.join(', ')}` : ''}`

const BASE = 7 // name, description, mode, role, level, time, pass mark

function Preview({ d, bank, focus }: { d: TemplateDraft; bank: QuestionRow[]; focus: number }) {
  const total = d.blueprint.sections.reduce((n, s) => n + s.slots.reduce((m, x) => m + (x.count || 0), 0), 0)
  return (
    <div className="rounded-3xl border border-line bg-white p-5">
      <p className={`text-lg font-bold leading-snug ${d.name.trim() ? '' : 'text-muted'}`}>{d.name.trim() || 'Your template name'}</p>
      {d.description.trim() && <p className="mt-1 text-sm text-muted">{d.description}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Pill>{d.mode === 'real' ? 'Real' : 'Practise'}</Pill><Pill>{d.track}</Pill><Pill>{d.level}</Pill>
        <Pill>{d.duration ? `${d.duration} min` : 'No timer'}</Pill><Pill>Pass at {d.passMark}%</Pill>
      </div>
      <ol className="mt-4 space-y-3">
        {d.blueprint.sections.map((s, i) => (
          <li key={i} className={`rounded-2xl border p-3 transition ${focus === i ? 'border-ink' : 'border-line'}`}>
            <p className="text-sm font-semibold"><span className="text-muted">{i + 1}.</span> {s.title.trim() || <span className="text-muted">Untitled section</span>}</p>
            {s.scenario.trim() && <p className="mt-1 line-clamp-2 text-xs text-muted">{s.scenario}</p>}
            <ul className="mt-2 space-y-1">
              {s.slots.map((slot, j) => {
                const have = available(slot, d, bank)
                return (
                  <li key={j} className="flex items-center justify-between gap-2 text-xs">
                    <span>{slotText(slot)}</span>
                    <Pill tone={have < slot.count ? 'warn' : 'good'}>{have} in bank</Pill>
                  </li>
                )
              })}
            </ul>
          </li>
        ))}
      </ol>
      <p className="mt-4 border-t border-line pt-3 text-sm font-semibold">{total} question{total === 1 ? '' : 's'} in total</p>
    </div>
  )
}

export default function TemplateWizard({
  id, initial, bank, onDone,
}: { id: string | null; initial: TemplateDraft; bank: QuestionRow[]; onDone: () => void }) {
  const toast = useToast()
  const qc = useQueryClient()
  const [d, setD] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // null = not moved yet: a template being edited opens on its last step, a new one on the first.
  const [at, setIndex] = useState<number | null>(null)
  const set = <K extends keyof TemplateDraft>(k: K, v: TemplateDraft[K]) => setD((p) => ({ ...p, [k]: v }))
  const sections = d.blueprint.sections
  const setSection = (i: number, patch: Partial<Section>) =>
    set('blueprint', { sections: sections.map((s, n) => (n === i ? { ...s, ...patch } : s)) })
  const setSlot = (i: number, j: number, patch: Partial<Slot>) =>
    setSection(i, { slots: sections[i].slots.map((s, n) => (n === j ? { ...s, ...patch } : s)) })

  const steps: WizardStep[] = [
    {
      key: 'name', title: 'What is this template called?', canContinue: d.name.trim().length > 0,
      body: <input className={input} autoFocus value={d.name} maxLength={100} onChange={(e) => set('name', e.target.value)} placeholder="Mid-level React: forms and state" aria-label="Template name" />,
    },
    {
      key: 'description', title: 'Describe it in a sentence', help: 'Who is it for, and what does it check? You can skip this.',
      canContinue: true, nextLabel: d.description.trim() ? 'Continue' : 'Skip',
      body: <input className={input} autoFocus value={d.description} maxLength={500} onChange={(e) => set('description', e.target.value)} aria-label="Description" />,
    },
    {
      key: 'mode', title: 'Is it for practice, or for real?', canContinue: true,
      body: (
        <div className="grid gap-3">
          <Choice selected={d.mode === 'practice'} onClick={() => set('mode', 'practice')} title="Practise" hint="Friendly. People see explanations as they go." />
          <Choice selected={d.mode === 'real'} onClick={() => set('mode', 'real')} title="Real" hint="Timed, one attempt. Used by recruiters to compare people." />
        </div>
      ),
    },
    {
      key: 'role', title: 'Which kind of work is it for?', canContinue: true,
      body: <div className="grid gap-3 sm:grid-cols-2">{TRACKS.map((t) => <Choice key={t} selected={d.track === t} onClick={() => set('track', t as Track)} title={t === 'frontend' ? 'Frontend' : 'Backend'} />)}</div>,
    },
    {
      key: 'level', title: 'And which level?', canContinue: true,
      body: <div className="grid gap-3 sm:grid-cols-2">{LEVELS.map((l) => <Choice key={l} selected={d.level === l} onClick={() => set('level', l as Level)} title={l[0].toUpperCase() + l.slice(1)} />)}</div>,
    },
    {
      key: 'time', title: 'Should there be a time limit?', help: 'Minutes. Leave it empty for no timer.',
      canContinue: true, nextLabel: d.duration ? 'Continue' : 'No timer',
      body: <input className={`${input} !w-40`} autoFocus inputMode="numeric" value={d.duration} onChange={(e) => set('duration', e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="30" aria-label="Minutes" />,
    },
    {
      key: 'pass', title: 'What score counts as a pass?', help: 'A percentage.', canContinue: true,
      body: <input className={`${input} !w-40`} autoFocus inputMode="numeric" value={d.passMark} onChange={(e) => set('passMark', Math.min(100, Number(e.target.value.replace(/\D/g, '')) || 0))} aria-label="Pass mark percent" />,
    },
  ]

  sections.forEach((s, i) => {
    const label = s.title.trim() || `section ${i + 1}`
    steps.push(
      {
        key: `s${i}-title`, title: i === 0 ? "Let's build the test. What is the first section called?" : `What is section ${i + 1} called?`,
        canContinue: s.title.trim().length > 0,
        body: <input className={input} autoFocus value={s.title} maxLength={100} onChange={(e) => setSection(i, { title: e.target.value })} placeholder="Fixing a slow form" aria-label="Section title" />,
      },
      {
        key: `s${i}-scene`, title: `What is going on in “${label}”?`, help: 'The situation the candidate is dropped into. You can skip this.',
        canContinue: true, nextLabel: s.scenario.trim() ? 'Continue' : 'Skip',
        body: <textarea className={input} rows={3} autoFocus maxLength={1500} value={s.scenario} onChange={(e) => setSection(i, { scenario: e.target.value })} aria-label="Scenario" />,
      },
      {
        key: `s${i}-slots`, title: `Which questions go in “${label}”?`, help: 'Say how many, and what kind. We pick matching questions from the bank each time a test is made.',
        canContinue: s.slots.length > 0 && s.slots.every((x) => x.count > 0),
        body: (
          <div className="space-y-2">
            {s.slots.map((slot, j) => {
              const have = available(slot, d, bank)
              return (
                <div key={j} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white p-3">
                  <input aria-label="How many" className={`${input} !w-16`} inputMode="numeric" value={slot.count}
                    onChange={(e) => setSlot(i, j, { count: Math.min(20, Number(e.target.value.replace(/\D/g, '')) || 0) })} />
                  <select aria-label="Type" className={`${input} !w-auto`} value={slot.kind} onChange={(e) => setSlot(i, j, { kind: e.target.value as Slot['kind'] })}>
                    {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  <select aria-label="Difficulty" className={`${input} !w-auto`} value={slot.difficulty ?? ''} onChange={(e) => setSlot(i, j, { difficulty: e.target.value ? Number(e.target.value) : undefined })}>
                    <option value="">Any difficulty</option><option value={1}>{starText(1)}</option><option value={2}>{starText(2)}</option><option value={3}>{starText(3)}</option>
                  </select>
                  <input aria-label="Topics" className={`${input} !w-44`} placeholder="topics (optional)" defaultValue={slot.topics?.join(', ') ?? ''}
                    onBlur={(e) => setSlot(i, j, { topics: csv(e.target.value) })} />
                  <Pill tone={have < slot.count ? 'warn' : 'good'}>{have} in bank</Pill>
                  {s.slots.length > 1 && (
                    <button type="button" className="ml-auto text-sm font-medium text-muted hover:text-ink" onClick={() => setSection(i, { slots: s.slots.filter((_, n) => n !== j) })}>Remove</button>
                  )}
                </div>
              )
            })}
            {s.slots.length < 6 && <button type="button" className="text-sm font-semibold underline" onClick={() => setSection(i, { slots: [...s.slots, blankSlot()] })}>Add another kind of question</button>}
          </div>
        ),
      },
    )
  })

  const moreIndex = BASE + sections.length * 3
  steps.push(
    {
      key: 'more', title: 'Add another section?', canContinue: true, nextLabel: "That's everything",
      body: sections.length < 8 ? (
        <Button type="button" variant="ghost" onClick={() => {
          set('blueprint', { sections: [...sections, blankSection()] })
          setIndex(moreIndex)
        }}>Add another section</Button>
      ) : <p className="text-muted">Eight sections is the most a template can have.</p>,
    },
    {
      key: 'review', title: 'Ready to save?', help: 'Drafts stay hidden. Only published templates are shown to recruiters.', canContinue: true,
      body: (
        <div className="grid gap-3">
          {(['draft', 'published', 'archived'] as Status[]).map((s) => (
            <Choice key={s} selected={d.status === s} onClick={() => set('status', s)} title={s[0].toUpperCase() + s.slice(1)} />
          ))}
        </div>
      ),
    },
  )

  const index = at ?? (id ? steps.length - 1 : 0)
  const focus = index >= BASE && index < moreIndex ? Math.floor((index - BASE) / 3) : -1
  const total = sections.reduce((n, s) => n + s.slots.reduce((m, x) => m + (x.count || 0), 0), 0)

  function parse() {
    const res = TemplateInputSchema.safeParse({
      name: d.name, description: d.description, mode: d.mode, track: d.track, level: d.level,
      durationMinutes: d.duration ? Number(d.duration) : null, passMark: d.passMark, status: d.status, blueprint: d.blueprint,
    })
    if (!res.success) {
      setError(res.error.issues[0]?.message ?? 'Check your answers')
      return null
    }
    setError('')
    return res.data
  }

  /** Saves, and returns the template's id (new or existing). */
  async function save(): Promise<string | null> {
    const t = parse()
    if (!t) return null
    setBusy(true)
    const { id: savedId, error: err } = await saveTemplate(id, t)
    setBusy(false)
    if (err || !savedId) { toast.error('Could not save', err ?? ''); return null }
    await qc.invalidateQueries({ queryKey: TEMPLATES_KEY })
    return savedId
  }

  async function saveAndClose() {
    if (await save()) { toast.success('Template saved'); onDone() }
  }

  async function saveAndGenerate() {
    const savedId = await save()
    if (!savedId) return
    setBusy(true)
    const r = await generateTest(savedId, '')
    setBusy(false)
    if (r.error) return toast.error('Saved, but could not generate a test', r.error)
    await qc.invalidateQueries({ queryKey: TESTS_KEY })
    toast.success('Template saved and test generated', 'Find it under Tests.')
    onDone()
  }

  async function remove() {
    if (!id || !window.confirm('Delete this template? Tests made from it stay.')) return
    const err = await deleteTemplate(id)
    if (err) return toast.error('Could not delete', err)
    await qc.invalidateQueries({ queryKey: TEMPLATES_KEY })
    onDone()
  }

  return (
    <Wizard
      heading={id ? 'Edit template' : 'New template'}
      steps={steps}
      index={index}
      onIndex={(i) => { setError(''); setIndex(i) }}
      preview={
        <>
          <Preview d={d} bank={bank} focus={focus} />
          {index === steps.length - 1 && (
            <div className="mt-4 rounded-3xl border border-line bg-white p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-muted">Change something</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {steps.slice(0, BASE).map((s, n) => (
                  <button key={s.key} type="button" onClick={() => setIndex(n)} className="rounded-full bg-chip px-3 py-1 text-sm font-semibold capitalize text-muted hover:bg-chip-active hover:text-ink">{s.key}</button>
                ))}
                {sections.map((_s, i) => (
                  <button key={i} type="button" onClick={() => setIndex(BASE + i * 3)} className="rounded-full bg-chip px-3 py-1 text-sm font-semibold text-muted hover:bg-chip-active hover:text-ink">Section {i + 1}</button>
                ))}
              </div>
            </div>
          )}
        </>
      }
      error={error}
      onCancel={onDone}
      quickSave={id ? { label: 'Save changes', busy, onSave: () => void saveAndClose() } : undefined}
      lastActions={
        <>
          <Button type="button" disabled={busy} onClick={() => void saveAndClose()}>{busy ? 'Saving…' : 'Save template'}</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void saveAndGenerate()}>Save and make a test ({total})</Button>
          {id && <button type="button" onClick={() => void remove()} className="text-sm font-semibold text-accent hover:underline">Delete</button>}
        </>
      }
    />
  )
}

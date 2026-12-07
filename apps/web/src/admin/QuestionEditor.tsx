import { trackName } from '../../../../packages/shared/src/index'
import { useState } from 'react'
import { McqBodySchema } from '../../../../packages/shared/src/index'
import type { Level, McqOption, QuestionInput, Status, Track } from '../../../../packages/shared/src/index'
import { Button } from '../components/Button'
import { Field } from './ui'
import { KIND_LABEL, LEVELS, STATUSES, TRACKS, input } from './consts'
import { buildQuestion, newOption } from './draft'
import { starText } from '../lib/stars'
import type { Draft } from './draft'

export default function QuestionEditor({
  initial, saving, onSave, onCancel, onDelete,
}: {
  initial: Draft
  saving: boolean
  onSave: (q: QuestionInput) => void
  onCancel: () => void
  onDelete?: () => void
}) {
  const [d, setD] = useState<Draft>(initial)
  const [error, setError] = useState('')
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }))
  const isMcq = d.kind === 'mcq'
  const editable = isMcq || initial.rawBody !== null

  function setOption(i: number, patch: Partial<McqOption>) {
    set('options', d.options.map((o, n) => (n === i ? { ...o, ...patch } : o)))
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const r = buildQuestion(d)
    if (!r.ok) return setError(r.error)
    setError('')
    onSave(r.q)
  }

  const publishing = d.status === 'published'
  const mcqCheck = isMcq ? McqBodySchema.safeParse({ options: d.options.filter((o) => o.text.trim()), shuffle: d.shuffle }) : null

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Type">
          <select className={input} value={d.kind} disabled={initial.rawBody !== null} onChange={(e) => set('kind', e.target.value as Draft['kind'])}>
            {Object.entries(KIND_LABEL).map(([k, l]) => (
              <option key={k} value={k} disabled={k !== 'mcq' && initial.rawBody === null}>{l}{k !== 'mcq' && initial.rawBody === null ? ' (coming next)' : ''}</option>
            ))}
          </select>
        </Field>
        <Field label="Role">
          <select className={input} value={d.track} onChange={(e) => set('track', e.target.value as Track)}>
            {TRACKS.map((t) => <option key={t} value={t}>{trackName(t)}</option>)}
          </select>
        </Field>
        <Field label="Level">
          <select className={input} value={d.level} onChange={(e) => set('level', e.target.value as Level)}>
            {LEVELS.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Difficulty">
          <select className={input} value={d.difficulty} onChange={(e) => set('difficulty', Number(e.target.value))}>
            <option value={1}>{starText(1)}</option>
            <option value={2}>{starText(2)}</option>
            <option value={3}>{starText(3)}</option>
          </select>
        </Field>
      </div>

      <Field label="Topics" hint="comma separated, e.g. hooks, rendering">
        <input className={input} value={d.topics} onChange={(e) => set('topics', e.target.value)} maxLength={200} />
      </Field>

      <Field label="Scenario" hint="the real-life situation. Optional but this is what makes it realistic.">
        <textarea className={input} rows={3} maxLength={1500} value={d.scenario} onChange={(e) => set('scenario', e.target.value)}
          placeholder="Your team's checkout page re-renders on every keystroke and users on low-end phones complain…" />
      </Field>

      <Field label="Question">
        <textarea className={input} rows={3} maxLength={2000} value={d.prompt} onChange={(e) => set('prompt', e.target.value)} />
      </Field>

      {isMcq ? (
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Options <span className="font-normal text-muted">tick every correct one</span></legend>
          {d.options.map((o, i) => (
            <div key={o.id} className="rounded-2xl border border-line bg-paper p-3">
              <div className="flex items-center gap-3">
                <input type="checkbox" aria-label={`Option ${o.id} is correct`} checked={o.correct} onChange={(e) => setOption(i, { correct: e.target.checked })} className="h-5 w-5 accent-black" />
                <input className={input} placeholder={`Option ${o.id.toUpperCase()}`} value={o.text} maxLength={300} onChange={(e) => setOption(i, { text: e.target.value })} />
                {d.options.length > 2 && (
                  <button type="button" onClick={() => set('options', d.options.filter((_, n) => n !== i))} className="text-sm font-medium text-muted hover:text-ink">Remove</button>
                )}
              </div>
              <input className={`${input} mt-2`} placeholder="Why is this right or wrong? (shown after answering)" value={o.why} maxLength={400} onChange={(e) => setOption(i, { why: e.target.value })} />
            </div>
          ))}
          <div className="flex items-center gap-5">
            {d.options.length < 6 && (
              <button type="button" onClick={() => set('options', [...d.options, newOption(d.options.length)])} className="text-sm font-semibold underline">Add an option</button>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={d.shuffle} onChange={(e) => set('shuffle', e.target.checked)} className="h-4 w-4 accent-black" /> Shuffle options
            </label>
          </div>
        </fieldset>
      ) : (
        <p className="rounded-2xl bg-chip p-4 text-sm text-muted">
          {editable ? 'The body of this question type is edited in a later release. You can still change its labels and status here.' : ''}
        </p>
      )}

      <Field label="Explanation" hint="shown after answering in practise tests">
        <textarea className={input} rows={3} maxLength={2000} value={d.explanation} onChange={(e) => set('explanation', e.target.value)} />
      </Field>

      <Field label="Status" hint="only published questions are used when generating tests">
        <select className={input} value={d.status} onChange={(e) => set('status', e.target.value as Status)}>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </Field>

      {publishing && mcqCheck && !mcqCheck.success && (
        <p role="alert" className="text-sm font-semibold text-accent">{mcqCheck.error.issues[0]?.message}</p>
      )}
      {error && <p role="alert" className="text-sm font-semibold text-accent">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save question'}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        {onDelete && (
          <button type="button" onClick={onDelete} className="ml-auto text-sm font-semibold text-accent hover:underline">Delete</button>
        )}
      </div>
    </form>
  )
}

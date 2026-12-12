import { useState } from 'react'
import type { Level, QuestionInput, Status, Track } from '../../../../packages/shared/src/index'
import { trackName } from '../../../../packages/shared/src/index'
import { Button } from '../components/Button'
import { Choice, Pill } from './ui'
import { LEVELS, TRACKS, input } from './consts'
import { buildQuestion, newOption } from './draft'
import type { Draft } from './draft'
import Wizard from './Wizard'
import Stars from '../components/Stars'
import type { WizardStep } from './Wizard'
import { Rich } from '../components/Rich'

const LEVEL_HINT: Record<Level, string> = {
  entry: 'Just starting out', junior: 'Up to about 2 years', mid: 'About 2 to 5 years', senior: '5 years or more', lead: 'Leads other people',
}
const DIFFICULTY = [
  { v: 1, title: 'Easy', hint: 'Most people at this level get it right' },
  { v: 2, title: 'Medium', hint: 'About half the people at this level get it right' },
  { v: 3, title: 'Hard', hint: 'Only the strongest get it right' },
]
const TOPIC_IDEAS: Record<Track, string[]> = {
  frontend: ['hooks', 'state', 'rendering', 'forms', 'accessibility', 'css', 'performance', 'testing'],
  backend: ['apis', 'databases', 'auth', 'caching', 'queues', 'testing', 'security', 'performance'],
  'data-analyst': ['sql', 'excel', 'dashboards', 'statistics', 'data-cleaning', 'visualisation', 'ab-testing', 'metrics'],
}

const topicList = (s: string) => s.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)

function Preview({ d }: { d: Draft }) {
  const opts = d.options.filter((o) => o.text.trim())
  return (
    <div className="rounded-3xl border border-line bg-white p-5">
      <div className="flex flex-wrap gap-2">
        <Pill>{trackName(d.track)}</Pill><Pill>{d.level}</Pill><Pill><Stars level={d.difficulty} size={12} /></Pill>
        {topicList(d.topics).map((t) => <Pill key={t}>{t}</Pill>)}
      </div>
      {d.scenario.trim() && <p className="mt-4 rounded-2xl bg-chip p-3 text-sm text-muted"><Rich text={d.scenario} /></p>}
      <p className={`mt-4 font-semibold leading-snug ${d.prompt.trim() ? '' : 'text-muted'}`}>{d.prompt.trim() ? <Rich text={d.prompt} /> : 'Your question will show here'}</p>
      <ul className="mt-3 space-y-2">
        {(opts.length ? opts : [{ id: 'a', text: '', correct: false, why: '' }, { id: 'b', text: '', correct: false, why: '' }]).map((o, i) => (
          <li key={o.id} className={`flex gap-3 rounded-2xl border px-3 py-2 text-sm ${o.correct ? 'border-leaf bg-leaf-soft' : 'border-line'}`}>
            <span className="font-bold text-muted">{String.fromCharCode(65 + i)}</span>
            <span className={`min-w-0 ${o.text ? '' : 'text-muted'}`}>{o.text ? <Rich text={o.text} /> : 'Answer option'}</span>
            {o.correct && <span className="ml-auto text-xs font-bold text-leaf">Correct</span>}
          </li>
        ))}
      </ul>
      {d.explanation.trim() && (
        <p className="mt-4 border-t border-line pt-3 text-sm text-muted"><span className="font-semibold text-ink">After answering: </span><Rich text={d.explanation} /></p>
      )}
    </div>
  )
}

export default function QuestionWizard({
  initial, editing, saving, onSave, onCancel, onDelete,
}: {
  initial: Draft
  editing: boolean
  saving: boolean
  onSave: (q: QuestionInput) => void
  onCancel: () => void
  onDelete?: () => void
}) {
  const [d, setD] = useState<Draft>(initial)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }))
  const setOption = (i: number, patch: Partial<Draft['options'][number]>) => set('options', d.options.map((o, n) => (n === i ? { ...o, ...patch } : o)))

  const filled = d.options.filter((o) => o.text.trim())
  const optionsOk = filled.length >= 2 && filled.some((o) => o.correct)
  const built = buildQuestion(d)

  const steps: WizardStep[] = [
    {
      key: 'role', title: 'Who is this question for?', help: 'Pick the kind of work.', canContinue: true,
      body: <div className="grid gap-3 sm:grid-cols-2">{TRACKS.map((t) => <Choice key={t} selected={d.track === t} onClick={() => set('track', t as Track)} title={trackName(t)} />)}</div>,
    },
    {
      key: 'level', title: 'What level is it aimed at?', canContinue: true,
      body: <div className="grid gap-3 sm:grid-cols-2">{LEVELS.map((l) => <Choice key={l} selected={d.level === l} onClick={() => set('level', l as Level)} title={l[0].toUpperCase() + l.slice(1)} hint={LEVEL_HINT[l]} />)}</div>,
    },
    {
      key: 'difficulty', title: 'How hard should it be for that level?', canContinue: true,
      body: <div className="grid gap-3">{DIFFICULTY.map((x) => <Choice key={x.v} selected={d.difficulty === x.v} onClick={() => set('difficulty', x.v)} title={x.title} hint={x.hint} badge={<Stars level={x.v} word={false} />} />)}</div>,
    },
    {
      key: 'topics', title: 'What is it about?', help: 'Topics help templates pick the right questions. Add a few.', canContinue: true,
      nextLabel: d.topics.trim() ? 'Continue' : 'Skip',
      body: (
        <>
          <input className={input} autoFocus value={d.topics} maxLength={200} onChange={(e) => set('topics', e.target.value)} placeholder="hooks, state" aria-label="Topics, separated by commas" />
          <div className="mt-3 flex flex-wrap gap-2">
            {TOPIC_IDEAS[d.track].map((t) => {
              const on = topicList(d.topics).includes(t)
              return (
                <button key={t} type="button" aria-pressed={on}
                  onClick={() => set('topics', (on ? topicList(d.topics).filter((x) => x !== t) : [...topicList(d.topics), t]).join(', '))}
                  className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${on ? 'bg-ink text-paper' : 'bg-chip text-muted hover:bg-chip-active hover:text-ink'}`}>{t}</button>
              )
            })}
          </div>
        </>
      ),
    },
    {
      key: 'scenario', title: 'Set the scene', help: 'Describe a real situation at work. It makes the question feel real. You can skip this.',
      canContinue: true, nextLabel: d.scenario.trim() ? 'Continue' : 'Skip',
      body: <textarea className={input} rows={4} autoFocus maxLength={1500} value={d.scenario} onChange={(e) => set('scenario', e.target.value)} placeholder="Your checkout page re-renders on every keystroke and people on cheaper phones are complaining…" />,
    },
    {
      key: 'prompt', title: 'What do you want to ask?', canContinue: d.prompt.trim().length > 0,
      body: <textarea className={input} rows={4} autoFocus maxLength={2000} value={d.prompt} onChange={(e) => set('prompt', e.target.value)} placeholder="What is the best first step to find out why it is slow?" />,
    },
    {
      key: 'options', title: 'Add the answer options', help: 'Write at least two, and tick every one that is right.',
      canContinue: optionsOk,
      body: (
        <div className="space-y-3">
          {d.options.map((o, i) => (
            <div key={o.id} className="rounded-2xl border border-line bg-white p-3">
              <div className="flex items-center gap-3">
                <input type="checkbox" aria-label={`Option ${String.fromCharCode(65 + i)} is correct`} checked={o.correct} onChange={(e) => setOption(i, { correct: e.target.checked })} className="h-5 w-5 shrink-0 accent-black" />
                <input className={input} placeholder={`Option ${String.fromCharCode(65 + i)}`} value={o.text} maxLength={300} onChange={(e) => setOption(i, { text: e.target.value })} />
                {d.options.length > 2 && (
                  <button type="button" onClick={() => set('options', d.options.filter((_, n) => n !== i).map((x, n) => ({ ...x, id: String.fromCharCode(97 + n) })))} className="shrink-0 text-sm font-medium text-muted hover:text-ink">Remove</button>
                )}
              </div>
              <input className={`${input} mt-2 !py-2 text-sm`} placeholder="Why is it right or wrong? (optional, shown after answering)" value={o.why} maxLength={400} onChange={(e) => setOption(i, { why: e.target.value })} />
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-5">
            {d.options.length < 6 && <button type="button" onClick={() => set('options', [...d.options, newOption(d.options.length)])} className="text-sm font-semibold underline">Add an option</button>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.shuffle} onChange={(e) => set('shuffle', e.target.checked)} className="h-4 w-4 accent-black" /> Shuffle the order</label>
          </div>
        </div>
      ),
    },
    {
      key: 'explanation', title: 'Explain the answer', help: 'What should someone learn from this? Shown after they answer. You can skip this.',
      canContinue: true, nextLabel: d.explanation.trim() ? 'Continue' : 'Skip',
      body: <textarea className={input} rows={4} autoFocus maxLength={2000} value={d.explanation} onChange={(e) => set('explanation', e.target.value)} />,
    },
    {
      key: 'review', title: 'Ready to save?', help: 'Drafts stay hidden. Only published questions are used in tests.',
      canContinue: true,
      body: (
        <div className="grid gap-3">
          {(['draft', 'published', 'archived'] as Status[]).map((s) => (
            <Choice key={s} selected={d.status === s} onClick={() => set('status', s)} title={s[0].toUpperCase() + s.slice(1)}
              hint={s === 'draft' ? 'Save it, but keep it out of tests' : s === 'published' ? 'Ready to be used in tests' : 'Retire it'} />
          ))}
        </div>
      ),
    },
  ]

  const [index, setIndex] = useState(editing ? steps.length - 1 : 0)
  const [error, setError] = useState('')

  function save() {
    if (!built.ok) {
      setError(built.error)
      return
    }
    setError('')
    onSave(built.q)
  }

  const jump = steps.slice(0, -1)

  return (
    <Wizard
      heading={editing ? 'Edit question' : 'New question'}
      steps={steps}
      index={index}
      onIndex={(i) => { setError(''); setIndex(i) }}
      preview={
        <>
          <Preview d={d} />
          {index === steps.length - 1 && (
            <div className="mt-4 rounded-3xl border border-line bg-white p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-muted">Change something</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {jump.map((s) => (
                  <button key={s.key} type="button" onClick={() => setIndex(steps.findIndex((x) => x.key === s.key))} className="rounded-full bg-chip px-3 py-1 text-sm font-semibold capitalize text-muted hover:bg-chip-active hover:text-ink">{s.key}</button>
                ))}
              </div>
            </div>
          )}
        </>
      }
      error={error}
      onCancel={onCancel}
      quickSave={editing ? { label: 'Save changes', busy: saving, onSave: save } : undefined}
      lastActions={
        <>
          <Button type="button" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save question'}</Button>
          {onDelete && <button type="button" onClick={onDelete} className="text-sm font-semibold text-accent hover:underline">Delete</button>}
        </>
      }
    />
  )
}

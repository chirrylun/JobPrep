import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import Stars from '../components/Stars'
import { useAccount } from '../lib/useAccount'
import { Card, Kicker } from './Card'
import CustomQuestions from './CustomQuestions'
import { LAUNCHED_KEY, TestError, addTestItem, editKey, removeTestItem, replaceTestItem, updateTestSettings, useEditableTest } from '../lib/tests'
import type { CustomQuestion, EditItem, EditableTest } from '../lib/tests'
import { Rich } from '../components/Rich'

const input = 'w-full rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink'
const TIMES = [0, 15, 20, 30, 45, 60, 90]
const MARKS = [50, 60, 70, 80]
const toCustom = (i: EditItem): CustomQuestion => ({ scenario: i.scenario ?? '', prompt: i.prompt, options: i.options.map((o) => ({ text: o.text, correct: o.correct })) })

function Settings({ test }: { test: EditableTest }) {
  const qc = useQueryClient()
  const [title, setTitle] = useState(test.title)
  const [time, setTime] = useState<number>(test.duration_minutes ?? 0)
  const [mark, setMark] = useState(test.pass_mark)
  const [state, setState] = useState<'' | 'saving' | 'saved' | string>('')
  async function save() {
    setState('saving')
    try {
      await updateTestSettings(test.id, title, time === 0 ? null : time, mark)
      await Promise.all([qc.invalidateQueries({ queryKey: editKey(test.id) }), qc.invalidateQueries({ queryKey: LAUNCHED_KEY })])
      setState('saved')
    } catch (e) { setState(e instanceof TestError ? e.message : 'Could not save.') }
  }
  const pill = (on: boolean) => `rounded-full border px-4 py-1.5 text-sm font-semibold ${on ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`
  return (
    <Card>
      <h2 className="text-xl font-extrabold">Settings</h2>
      <label htmlFor="et-title" className="mt-4 block font-semibold">Title</label>
      <input id="et-title" value={title} maxLength={120} onChange={(e) => { setTitle(e.target.value); setState('') }} className={`${input} mt-2`} />
      <p className="mt-4 font-semibold">Time limit</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {[...new Set([...TIMES, time])].sort((a, b) => a - b).map((m) => <button key={m} type="button" aria-pressed={time === m} className={pill(time === m)} onClick={() => { setTime(m); setState('') }}>{m === 0 ? 'No limit' : `${m} min`}</button>)}
      </div>
      <p className="mt-4 font-semibold">Pass mark</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {[...new Set([...MARKS, mark])].sort((a, b) => a - b).map((m) => <button key={m} type="button" aria-pressed={mark === m} className={pill(mark === m)} onClick={() => { setMark(m); setState('') }}>{m}%</button>)}
      </div>
      <div className="mt-5 flex items-center gap-4">
        <Button disabled={state === 'saving' || !title.trim()} onClick={() => void save()}>{state === 'saving' ? 'Saving…' : 'Save settings'}</Button>
        {state === 'saved' && <span role="status" className="font-semibold text-muted">Saved</span>}
        {state && state !== 'saved' && state !== 'saving' && <span role="alert" className="font-semibold text-accent">{state}</span>}
      </div>
    </Card>
  )
}

function Questions({ test }: { test: EditableTest }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const locked = test.locked

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key); setError('')
    try { await fn(); await qc.invalidateQueries({ queryKey: editKey(test.id) }) }
    catch (e) { setError(e instanceof TestError ? e.message : 'Something went wrong.') }
    setBusy('')
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xl font-extrabold">Questions <span className="text-muted">({test.items.length})</span></h2>
        {!locked && <div className="flex gap-2">
          <Button variant="ghost" disabled={busy !== '' || test.items.length >= 40} onClick={() => void run('add', () => addTestItem(test.id))}>{busy === 'add' ? 'Adding…' : 'Add one of ours'}</Button>
          <Button variant="ghost" disabled={busy !== '' || test.items.length >= 40} onClick={() => setAdding(!adding)}>Write your own</Button>
        </div>}
      </div>
      <p className="text-sm text-muted">Each candidate gets their own set: our questions are drawn fresh for every person at the same topic and difficulty as the ones below, so answers can't be passed around. Your own questions are the same for everyone.</p>
      {locked && <p className="rounded-2xl bg-chip p-4 text-sm font-semibold">Someone has already started this test, so the questions are locked to keep everyone's scores fair. To change them, make a new test.</p>}
      {error && <p role="alert" className="font-semibold text-accent">{error}</p>}
      {adding && !locked && (
        <Card>
          <CustomQuestions value={[]} onChange={(q) => { if (q[0]) { setAdding(false); void run('add', () => addTestItem(test.id, q[0])) } }} onEditing={() => undefined} />
          <button type="button" className="mt-3 text-sm font-semibold text-muted underline" onClick={() => setAdding(false)}>Cancel</button>
        </Card>
      )}
      <ol className="space-y-3">
        {test.items.map((it) => (
          <li key={it.id} className="rounded-3xl border border-line bg-white p-5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted">
              <span>#{it.position}</span>{it.custom ? <span>Your question</span> : <span>Ours</span>}
              {it.difficulty ? <Stars level={it.difficulty} size={12} /> : null}
              {it.topics.slice(0, 3).map((t) => <span key={t} className="rounded-full bg-chip px-2 py-0.5 normal-case">{t}</span>)}
            </div>
            <p className="mt-2 font-semibold leading-snug"><Rich text={it.prompt} /></p>
            {open === it.id && (
              <ul className="mt-3 space-y-1.5 text-sm">
                {it.options.map((o) => <li key={o.id} className={o.correct ? 'font-semibold' : 'text-muted'}>{o.correct ? '✓ ' : '• '}<Rich text={o.text} /></li>)}
              </ul>
            )}
            <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold">
              <button type="button" className="underline" onClick={() => setOpen(open === it.id ? null : it.id)}>{open === it.id ? 'Hide answers' : 'Show answers'}</button>
              {!locked && it.custom && <button type="button" className="underline" onClick={() => setEditing(editing === it.id ? null : it.id)}>Edit</button>}
              {!locked && !it.custom && <button type="button" className="underline disabled:opacity-40" disabled={busy !== ''} onClick={() => void run(it.id, () => replaceTestItem(it.id))}>{busy === it.id ? 'Swapping…' : 'Swap for another'}</button>}
              {!locked && <button type="button" className="text-muted hover:text-ink disabled:opacity-40" disabled={busy !== ''} onClick={() => { if (window.confirm('Remove this question?')) void run(it.id, () => removeTestItem(it.id)) }}>Remove</button>}
            </div>
            {editing === it.id && !locked && (
              <div className="mt-4 rounded-2xl bg-paper p-4">
                <CustomQuestions value={[toCustom(it)]} onChange={(q) => { if (q[0]) { setEditing(null); void run(it.id, () => replaceTestItem(it.id, q[0])) } }} onEditing={() => undefined} />
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Recruiters: change a test's settings any time, and its questions until someone starts it. */
export default function EditTest() {
  const { id = '' } = useParams()
  const account = useAccount()
  const { data, isLoading, error } = useEditableTest(id)
  if (account && account.active !== 'recruiter') return <Navigate to="/app/tests" replace />
  return (
    <div className="space-y-6 fade-up">
      <Link to="/app/tests" className="inline-block font-medium text-muted hover:text-ink">← Your tests</Link>
      <div><Kicker>Edit test</Kicker><h1 className="mt-1 text-4xl leading-tight">{data?.title ?? 'Edit test'}</h1></div>
      {isLoading && <p className="text-muted">Loading…</p>}
      {error && <p role="alert" className="font-semibold text-accent">We could not open that test.</p>}
      {data && <>
        <Settings key={`${data.id}-${data.title}-${data.duration_minutes}-${data.pass_mark}`} test={data} />
        <Questions test={data} />
      </>}
    </div>
  )
}

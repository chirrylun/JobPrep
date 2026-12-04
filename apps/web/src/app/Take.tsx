import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { Card, Kicker } from './Card'
import { ATTEMPTS_KEY, logIntegrity, rpc, saveAnswer, startFromLink, submitAttempt, TestError } from '../lib/tests'
import type { Result, SlugInfo, TakeAttempt, TakeItem } from '../lib/tests'

/** Someone opened a test link. Show what it is, then start. */
export function TakeLink() {
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const info = useQuery({ queryKey: ['tests', 'slug', slug], queryFn: () => rpc<SlugInfo>('test_by_slug', { p_slug: slug }) })

  if (info.isLoading) return <p className="text-muted">Loading…</p>
  const t = info.data
  if (!t) return <Card><h1 className="text-2xl">We could not find that test</h1><p className="mt-2 text-muted">Check the link, or ask the person who sent it.</p></Card>
  if (t.attempt?.status === 'in_progress') return <Navigate to={`/app/take/${t.attempt.id}`} replace />

  async function start() {
    setBusy(true); setError('')
    try { navigate(`/app/take/${await startFromLink(slug)}`) } catch (e) { setError(e instanceof TestError ? e.message : 'Could not start.'); setBusy(false) }
  }

  return (
    <div className="mx-auto max-w-xl fade-up">
      <Kicker>Test</Kicker>
      <h1 className="mt-2 text-4xl leading-tight">{t.title}</h1>
      <Card className="mt-6">
        <ul className="space-y-2.5 text-lg">
          <li>{t.questions} questions</li>
          <li>{t.duration_minutes ? `${t.duration_minutes} minutes. The timer starts when you press Start and cannot be paused.` : 'No time limit'}</li>
          <li>One attempt only</li>
        </ul>
        <p className="mt-5 rounded-2xl bg-chip px-4 py-3 text-sm text-muted">
          Switching to another tab or pasting text is recorded and shown to the person who sent this test. They will also see your name, email and score.
        </p>
        {t.own && <p role="alert" className="mt-4 font-semibold text-accent">This is your own test. Share the link with candidates instead.</p>}
        {error && <p role="alert" className="mt-4 font-semibold text-accent">{error}</p>}
        {t.attempt ? (
          <p className="mt-5 font-semibold">You have already taken this test. <Link to="/app/progress" className="underline">See your scores</Link></p>
        ) : (
          <Button className="mt-6" disabled={busy || t.own} onClick={() => void start()}>{busy ? 'Starting…' : 'Start the test'}</Button>
        )}
      </Card>
    </div>
  )
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function Question({ item, answer, onChange, disabled }: { item: TakeItem; answer: { selected?: string[]; text?: string }; onChange: (a: { selected?: string[]; text?: string }) => void; disabled: boolean }) {
  const selected = answer.selected ?? []
  return (
    <div>
      {item.scenario && <p className="mb-3 rounded-2xl bg-chip px-4 py-3 text-muted">{item.scenario}</p>}
      <h2 className="text-2xl font-extrabold leading-snug">{item.prompt}</h2>
      {item.kind === 'mcq' ? (
        <fieldset className="mt-5 space-y-2.5" disabled={disabled}>
          <legend className="sr-only">{item.multi ? 'Choose all that apply' : 'Choose one'}</legend>
          {item.multi && <p className="text-sm font-semibold text-muted">Choose all that apply.</p>}
          {item.options?.map((o) => {
            const on = selected.includes(o.id)
            return (
              <label key={o.id} className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3.5 transition ${on ? 'border-ink bg-chip' : 'border-line bg-white hover:bg-chip'}`}>
                <input type={item.multi ? 'checkbox' : 'radio'} name={`q${item.position}`} className="mt-1" checked={on}
                  onChange={() => onChange({ selected: item.multi ? (on ? selected.filter((x) => x !== o.id) : [...selected, o.id]) : [o.id] })} />
                <span className="leading-snug">{o.text}</span>
              </label>
            )
          })}
        </fieldset>
      ) : (
        <textarea rows={9} maxLength={8000} disabled={disabled} aria-label="Your answer" value={answer.text ?? ''} onChange={(e) => onChange({ text: e.target.value })}
          className="mt-5 w-full rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink" placeholder="Write your answer here" />
      )}
    </div>
  )
}

export function TestRunner() {
  const { id = '' } = useParams()
  const load = useQuery({ queryKey: ['tests', 'attempt', id], queryFn: () => rpc<TakeAttempt>('get_attempt', { p_attempt: id }), staleTime: Infinity, refetchOnWindowFocus: false })
  if (load.isLoading) return <p className="text-muted">Loading your test…</p>
  if (load.error || !load.data) return <Card><p>We could not open that test.</p><Link className="mt-3 inline-block font-semibold underline" to="/app/tests">Back to tests</Link></Card>
  if (load.data.status !== 'in_progress') return <ResultLoader id={id} />
  return <Runner key={id} id={id} attempt={load.data} />
}

type Live = Extract<TakeAttempt, { status: 'in_progress' }>

function Runner({ id, attempt }: { id: string; attempt: Live }) {
  const queryClient = useQueryClient()
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, { selected?: string[]; text?: string }>>(() => attempt.answers ?? {})
  const [left, setLeft] = useState<number | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const timers = useRef<Record<number, number>>({})
  const submitted = useRef(false)
  // The server's clock decides the time, not the device's.
  const [offset] = useState(() => new Date(attempt.now).getTime() - Date.now())

  const finish = useCallback(async () => {
    if (submitted.current) return
    submitted.current = true
    setBusy(true)
    try {
      const r = await submitAttempt(id)
      setResult(r)
      await queryClient.invalidateQueries({ queryKey: ATTEMPTS_KEY })
    } catch (e) {
      submitted.current = false
      setError(e instanceof TestError ? e.message : 'Could not submit. Please try again.')
    }
    setBusy(false)
  }, [id, queryClient])

  useEffect(() => {
    if (!attempt.expires_at) return
    const end = new Date(attempt.expires_at).getTime()
    const tick = () => {
      const s = Math.max(0, Math.round((end - (Date.now() + offset)) / 1000))
      setLeft(s)
      if (s <= 0) void finish()
    }
    tick()
    const t = window.setInterval(tick, 1000)
    return () => window.clearInterval(t)
  }, [attempt.expires_at, finish, offset])

  // Real tests: record when the person leaves the tab or pastes.
  const real = attempt.mode === 'real'
  useEffect(() => {
    if (!real || result) return
    const onBlur = () => logIntegrity(id, 'blur')
    const onHide = () => document.hidden && logIntegrity(id, 'blur')
    const onPaste = () => logIntegrity(id, 'paste')
    window.addEventListener('blur', onBlur); document.addEventListener('visibilitychange', onHide); document.addEventListener('paste', onPaste)
    return () => { window.removeEventListener('blur', onBlur); document.removeEventListener('visibilitychange', onHide); document.removeEventListener('paste', onPaste) }
  }, [real, id, result])

  if (result) return <ResultView result={result} />

  const item = attempt.items[index]
  const answered = (n: number) => { const a = answers[String(n)]; return Boolean(a?.selected?.length || a?.text?.trim()) }
  const unanswered = attempt.items.filter((i) => !answered(i.position)).length

  function change(a: { selected?: string[]; text?: string }) {
    setAnswers((cur) => ({ ...cur, [String(item.position)]: a }))
    window.clearTimeout(timers.current[item.position])
    timers.current[item.position] = window.setTimeout(() => void saveAnswer(id, item.position, a).catch(() => setError('We could not save your last answer. Check your connection.')), 400)
  }

  async function submit() {
    if (unanswered > 0 && !window.confirm(`You have ${unanswered} unanswered question${unanswered > 1 ? 's' : ''}. Submit anyway?`)) return
    // make sure the latest answers are saved first
    await Promise.all(Object.entries(timers.current).map(async ([pos]) => { window.clearTimeout(timers.current[Number(pos)]); const a = answers[pos]; if (a) await saveAnswer(id, Number(pos), a).catch(() => undefined) }))
    void finish()
  }

  const last = index === attempt.items.length - 1
  return (
    <div className="mx-auto max-w-2xl fade-up">
      <div className="flex items-center justify-between gap-4">
        <div><Kicker>{attempt.title}</Kicker><p className="mt-1 text-sm text-muted">Question {index + 1} of {attempt.items.length}</p></div>
        {left !== null && <p className={`rounded-full px-4 py-1.5 text-lg font-extrabold tabular-nums ${left < 60 ? 'bg-accent-soft text-accent' : 'bg-chip'}`} role="timer" aria-label="Time left">{mmss(left)}</p>}
      </div>
      <div className="mt-3 h-1.5 rounded-full bg-chip" role="progressbar" aria-valuemin={0} aria-valuemax={attempt.items.length} aria-valuenow={index + 1}>
        <div className="h-1.5 rounded-full bg-ink transition-all" style={{ width: `${((index + 1) / attempt.items.length) * 100}%` }} />
      </div>
      {real && <p className="mt-4 text-sm text-muted">Leaving this tab and pasting text are recorded.</p>}
      {item.section_title && <p className="mt-6 text-xs font-bold uppercase tracking-wide text-muted">{item.section_title}</p>}
      <div className="mt-3"><Question key={item.position} item={item} answer={answers[String(item.position)] ?? {}} onChange={change} disabled={busy} /></div>
      {error && <p role="alert" className="mt-4 font-semibold text-accent">{error}</p>}
      <div className="mt-8 flex items-center gap-3">
        <Button variant="ghost" disabled={index === 0 || busy} onClick={() => setIndex(index - 1)}>Back</Button>
        {last ? <Button disabled={busy} onClick={() => void submit()}>{busy ? 'Submitting…' : 'Submit test'}</Button>
              : <Button disabled={busy} onClick={() => setIndex(index + 1)}>Next</Button>}
      </div>
      <div className="mt-8 flex flex-wrap gap-2" aria-label="Jump to a question">
        {attempt.items.map((q, i) => (
          <button key={q.position} type="button" aria-label={`Question ${i + 1}${answered(q.position) ? ', answered' : ''}`} onClick={() => setIndex(i)}
            className={`h-9 w-9 rounded-full text-sm font-bold ${i === index ? 'bg-ink text-paper' : answered(q.position) ? 'bg-leaf-soft' : 'border border-line'}`}>{i + 1}</button>
        ))}
      </div>
    </div>
  )
}

function ResultLoader({ id }: { id: string }) {
  const r = useQuery({ queryKey: ['tests', 'result', id], queryFn: () => rpc<Result>('get_result', { p_attempt: id }) })
  if (r.isLoading) return <p className="text-muted">Loading…</p>
  if (!r.data) return <Navigate to="/app/tests" replace />
  return <ResultView result={r.data} />
}

export function ResultView({ result }: { result: Result }) {
  const real = result.mode === 'real'
  return (
    <div className="mx-auto max-w-2xl fade-up">
      <Kicker>{result.title}</Kicker>
      <h1 className="mt-2 text-5xl font-extrabold tracking-tight">{result.percent ?? 0}%</h1>
      <p className="mt-2 text-lg text-muted">
        {result.passed ? `You passed (pass mark ${result.pass_mark}%).` : `Pass mark is ${result.pass_mark}%.`}
        {result.needs_review && ' Written answers are not in this score. A person reads those.'}
      </p>
      {real && <Card className="mt-6"><p>Your answers were sent. The person who sent this test will be in touch if you are a good fit.</p></Card>}
      {result.review && (
        <ol className="mt-8 space-y-4">
          {result.review.map((q, n) => {
            const right = q.options?.filter((o) => o.correct).map((o) => o.id).sort().join() ?? ''
            const got = (q.selected ?? []).slice().sort().join()
            const ok = q.kind === 'mcq' && right === got
            return (
              <li key={q.position} className="rounded-3xl border border-line bg-white p-5">
                <p className="text-sm font-bold text-muted">Question {n + 1}{q.kind === 'mcq' ? (ok ? ' · Correct' : ' · Not quite') : ''}</p>
                <p className="mt-1 font-semibold leading-snug">{q.prompt}</p>
                {q.options && (
                  <ul className="mt-3 space-y-2 text-sm">
                    {q.options.map((o) => (
                      <li key={o.id} className={`rounded-xl border px-3 py-2 ${o.correct ? 'border-leaf bg-leaf-soft' : (q.selected ?? []).includes(o.id) ? 'border-accent bg-accent-soft' : 'border-line'}`}>
                        <span className="font-semibold">{o.text}</span>{(q.selected ?? []).includes(o.id) && ' (your answer)'}
                        {o.why && <span className="block text-muted">{o.why}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {q.kind === 'written' && (
                  <div className="mt-3 space-y-2 text-sm">
                    <p className="text-muted">Your answer: {q.text || 'No answer'}</p>
                    {q.key_points && <p><strong>A strong answer covers:</strong> {q.key_points.map((k) => k.point).join('; ')}</p>}
                    {q.model_answer && <p><strong>Example answer:</strong> {q.model_answer}</p>}
                  </div>
                )}
                {q.explanation && <p className="mt-3 rounded-xl bg-chip px-3 py-2 text-sm"><strong>Why:</strong> {q.explanation}</p>}
              </li>
            )
          })}
        </ol>
      )}
      <div className="mt-8 flex gap-3">
        <Link to="/app/practise" className="rounded-full bg-ink px-6 py-3 font-semibold text-paper">Practise more</Link>
        <Link to="/app/progress" className="rounded-full border border-line bg-white px-6 py-3 font-semibold">See my progress</Link>
      </div>
    </div>
  )
}

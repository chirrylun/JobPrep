import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { backToPartner, fetchPartnerResult } from '../lib/partnerLaunch'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import Stars from '../components/Stars'
import { Card, Kicker } from './Card'
import AuthForm from '../components/AuthForm'
import PublicTestCard from '../components/PublicTestCard'
import { prepareGuestClaim, useSessionKind } from '../lib/guest'
import ShareCard from './ShareCard'
import { useAttemptChallenge } from '../lib/share'
import { rememberedJob, usePublicJob } from '../lib/jobs'
import { logIntegrity, refreshTestData, rpc, saveAnswer, submitAttempt, TestError, usePublicTests } from '../lib/tests'
import type { Answer, Result, TakeAttempt, TakeItem } from '../lib/tests'
import { Rich } from '../components/Rich'
import { SimRunner } from './SimPlayer'
import { CodePlayer } from './CodePlayer'
import { codeView } from '../lib/code'
import { SimError } from '../lib/sim'
import { KIND_HELP, buildParts, partIndexOf } from './parts'
import { PartIntro } from './PartIntro'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function Question({ item, answer, onChange, disabled }: { item: TakeItem; answer: Answer; onChange: (a: Answer) => void; disabled: boolean }) {
  const selected = answer.selected ?? []
  return (
    <div>
      {item.scenario && <p className="mb-3 rounded-2xl bg-chip px-4 py-3 text-muted"><Rich text={item.scenario} /></p>}
      <h2 className="text-2xl font-extrabold leading-snug"><Rich text={item.prompt} /></h2>
      {item.kind === 'confirm' ? (
        <fieldset className="mt-5 grid grid-cols-2 gap-3" disabled={disabled}>
          <legend className="sr-only">Yes or no</legend>
          {([[true, 'Yes'], [false, 'No']] as const).map(([v, label]) => (
            <label key={label} className={`flex cursor-pointer items-center justify-center rounded-2xl border px-4 py-4 text-lg font-bold transition ${answer.value === v ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:bg-chip'}`}>
              <input type="radio" className="sr-only" name={`q${item.position}`} checked={answer.value === v} onChange={() => onChange({ value: v })} />
              {label}
            </label>
          ))}
        </fieldset>
      ) : item.kind === 'number' ? (
        <div className="mt-5">
          <div className="flex items-center gap-3">
            {item.unit === '₦' && <span className="text-2xl font-extrabold text-muted" aria-hidden>₦</span>}
            <input inputMode="numeric" autoComplete="off" disabled={disabled} aria-label="Your answer" placeholder={item.unit === '₦' ? 'Amount in naira' : 'Type a number'}
              value={typeof answer.value === 'number' ? answer.value.toLocaleString('en-NG') : ''}
              onChange={(e) => { const raw = e.target.value.replace(/[^0-9]/g, '').slice(0, 12); onChange(raw === '' ? {} : { value: Number(raw) }) }}
              className="w-full max-w-xs select-text rounded-2xl border border-line bg-white px-4 py-3 text-2xl font-bold outline-none focus:border-ink" />
            {item.unit && item.unit !== '₦' && <span className="text-lg text-muted">{item.unit}</span>}
          </div>
        </div>
      ) : item.kind === 'mcq' ? (
        <fieldset className="mt-5 space-y-2.5" disabled={disabled}>
          <legend className="sr-only">{item.multi ? 'Choose all that apply' : 'Choose one'}</legend>
          {item.multi && <p className="text-sm font-semibold text-muted">Choose all that apply.</p>}
          {item.options?.map((o) => {
            const on = selected.includes(o.id)
            return (
              <label key={o.id} className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3.5 transition ${on ? 'border-ink bg-chip' : 'border-line bg-white hover:bg-chip'}`}>
                <input type={item.multi ? 'checkbox' : 'radio'} name={`q${item.position}`} className="mt-1" checked={on}
                  onChange={() => onChange({ selected: item.multi ? (on ? selected.filter((x) => x !== o.id) : [...selected, o.id]) : [o.id] })} />
                <span className="min-w-0 leading-snug"><Rich text={o.text} /></span>
              </label>
            )
          })}
        </fieldset>
      ) : (
        <textarea rows={9} maxLength={8000} disabled={disabled} aria-label="Your answer" value={answer.text ?? ''} onChange={(e) => onChange({ text: e.target.value })}
          className="mt-5 w-full select-text rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink" placeholder="Write your answer here" />
      )}
    </div>
  )
}

export function TestRunner() {
  const { id = '' } = useParams()
  const load = useQuery({ queryKey: ['tests', 'attempt', id], queryFn: () => rpc<TakeAttempt>('get_attempt', { p_attempt: id }), staleTime: Infinity, refetchOnWindowFocus: false })
  if (load.isLoading) return <p className="text-muted">Loading your test…</p>
  if (load.error || !load.data) return <Card><p>We could not open that test.</p><Link className="mt-3 inline-block font-semibold underline" to="/">Back to JobPrep</Link></Card>
  if (load.data.status !== 'in_progress') return <ResultLoader id={id} />
  if (load.data.sim) return <HandsOnRunner key={id} id={id} title={load.data.title} hasSim={load.data.has_sim ?? true} hasCode={load.data.has_code ?? false} />
  return <Runner key={id} id={id} attempt={load.data} />
}

/**
 * A hands-on test: simulations first, then coding parts, all on the test's one clock.
 * Coding parts are opened one after another until the server says there are no more. The last one closes the test.
 */
function HandsOnRunner({ id, title, hasSim, hasCode }: { id: string; title: string; hasSim: boolean; hasCode: boolean }) {
  const queryClient = useQueryClient()
  const [stage, setStage] = useState<'sim' | 'code'>(hasSim ? 'sim' : 'code')
  const [simParts, setSimParts] = useState(0)
  const [codeAt, setCodeAt] = useState(0)
  const [error, setError] = useState('')

  const nextCode = async () => {
    setError('')
    try {
      // Is there another coding part? The server answers 404 when there is not.
      await codeView(id, codeAt + 1)
      setCodeAt(codeAt + 1)
    } catch (e) {
      if (e instanceof SimError && e.code !== 404) { setError('We could not carry on. Check your connection and try again.'); return }
      await refreshTestData(queryClient)
      await queryClient.invalidateQueries({ queryKey: ['tests', 'attempt', id] })
    }
  }

  if (stage === 'sim') return <SimRunner id={id} title={title} then={hasCode ? (n) => { setSimParts(n); setStage('code') } : undefined} />
  return (
    <>
      <CodePlayer key={codeAt} ta={id} module={codeAt} title="Write some code" kicker={hasSim ? `${title} · Part ${simParts + codeAt + 1} of ${simParts + codeAt + 1}` : `${title} · Coding`} onDone={() => void nextCode()} />
      {error && <p role="alert" className="mx-auto mt-4 max-w-3xl font-semibold text-accent">{error}</p>}
    </>
  )
}

type Live = Extract<TakeAttempt, { status: 'in_progress'; items: TakeItem[] }>

function Runner({ id, attempt }: { id: string; attempt: Live }) {
  const queryClient = useQueryClient()
  const [index, setIndex] = useState(0)
  const [reviewing, setReviewing] = useState(false)
  const [seen, setSeen] = useState<Set<number>>(() => new Set())
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => attempt.answers ?? {})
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
      await refreshTestData(queryClient)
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

  // Real tests: record when the person leaves the tab or pastes. Built to avoid false flags:
  //  - one departure counts once, however many browser events it fires (switching tabs fires two);
  //  - the tab being hidden is a clear departure, but the window merely losing focus (a notification,
  //    the address bar, a system pop-up) only counts if it lasts more than a couple of seconds;
  //  - the first moments after the page opens are ignored, and only pastes into an answer box count.
  const real = attempt.mode === 'real'
  useEffect(() => {
    if (!real || result) return
    const openedAt = Date.now()
    let away = false
    let timer: number | undefined
    const leave = () => {
      window.clearTimeout(timer)
      if (away || Date.now() - openedAt < 3000) return
      away = true
      logIntegrity(id, 'blur')
    }
    const back = () => { window.clearTimeout(timer); if (!document.hidden && document.hasFocus()) away = false }
    const onHide = () => { if (document.hidden) leave(); else back() }
    const onBlur = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { if (!document.hasFocus() || document.hidden) leave() }, 2500) }
    const onPaste = (e: Event) => { if (e.target instanceof HTMLElement && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) logIntegrity(id, 'paste') }
    window.addEventListener('blur', onBlur); window.addEventListener('focus', back)
    document.addEventListener('visibilitychange', onHide); document.addEventListener('paste', onPaste)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('blur', onBlur); window.removeEventListener('focus', back)
      document.removeEventListener('visibilitychange', onHide); document.removeEventListener('paste', onPaste)
    }
  }, [real, id, result])

  // While a test is open, the questions cannot be copied, selected, dragged or printed.
  // Typing in your own answer box still works. This stops casual copying, not screenshots.
  useEffect(() => {
    if (result) return
    const inAnswerBox = (t: EventTarget | null) => t instanceof HTMLElement && t.tagName === 'TEXTAREA'
    const stop = (e: Event) => {
      if (inAnswerBox(e.target)) return
      e.preventDefault()
    }
    const events = ['copy', 'cut', 'contextmenu', 'dragstart', 'selectstart'] as const
    events.forEach((n) => document.addEventListener(n, stop))
    return () => events.forEach((n) => document.removeEventListener(n, stop))
  }, [result])

  if (result) return <ResultView result={result} attemptId={id} />

  const item = attempt.items[index]
  const answered = (n: number) => { const a = answers[String(n)]; return Boolean(a?.selected?.length || a?.text?.trim() || a?.value !== undefined) }
  const unanswered = attempt.items.filter((i) => !answered(i.position)).length

  function change(a: Answer) {
    setAnswers((cur) => ({ ...cur, [String(item.position)]: a }))
    window.clearTimeout(timers.current[item.position])
    timers.current[item.position] = window.setTimeout(() => void saveAnswer(id, item.position, a).catch(() => setError('We could not save your last answer. Check your connection.')), 400)
  }

  async function submit() {
    // make sure the latest answers are saved first
    await Promise.all(Object.entries(timers.current).map(async ([pos]) => { window.clearTimeout(timers.current[Number(pos)]); const a = answers[pos]; if (a) await saveAnswer(id, Number(pos), a).catch(() => undefined) }))
    void finish()
  }

  const parts = buildParts(attempt.items)
  const pi = partIndexOf(parts, index)
  const part = parts[pi]
  const multi = parts.length > 1
  const inPart = index - part.from + 1
  const partSize = part.to - part.from
  const last = index === attempt.items.length - 1
  const clock = left === null ? null : mmss(left)

  if (reviewing) return (
    <div className="mx-auto max-w-xl select-none fade-up print:hidden">
      <div className="flex items-center justify-between gap-4">
        <Kicker>{attempt.title}</Kicker>
        {clock && <p className={`rounded-full px-4 py-1.5 text-lg font-extrabold tabular-nums ${left !== null && left < 60 ? 'bg-accent-soft text-accent' : 'bg-chip'}`} role="timer" aria-label="Time left">{clock}</p>}
      </div>
      <h1 className="mt-3 text-3xl font-extrabold leading-tight">Check your answers</h1>
      <p className="mt-2 text-muted">{unanswered > 0 ? `You have not answered ${unanswered} ${unanswered === 1 ? 'question' : 'questions'}. Tap a part to go back to it.` : 'You have answered everything. Once you submit, you cannot change your answers.'}</p>
      <ul className="mt-5 space-y-3">
        {parts.map((p, n) => {
          const total = p.to - p.from
          const done = attempt.items.slice(p.from, p.to).filter((q) => answered(q.position)).length
          return (
            <li key={p.key}>
              <button type="button" disabled={busy} onClick={() => { const open = attempt.items.slice(p.from, p.to).findIndex((q) => !answered(q.position)); setSeen((s) => new Set(s).add(n)); setIndex(p.from + Math.max(0, open)); setReviewing(false) }}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-4 text-left hover:bg-chip">
                <span className="font-bold">{multi ? `Part ${n + 1}${p.title ? `: ${p.title}` : ''}` : 'Your answers'}</span>
                <span className={`shrink-0 text-sm font-bold ${done === total ? 'text-leaf' : 'text-accent'}`}>{done === total ? `✓ ${done} of ${total}` : `${done} of ${total}`}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {error && <p role="alert" className="mt-4 font-semibold text-accent">{error}</p>}
      <div className="mt-8 flex items-center gap-3">
        <Button variant="ghost" disabled={busy} onClick={() => setReviewing(false)}>Back</Button>
        <Button disabled={busy} onClick={() => void submit()}>{busy ? 'Submitting…' : 'Submit test'}</Button>
      </div>
    </div>
  )

  if (multi && !seen.has(pi)) return (
    <PartIntro kicker={`${attempt.title} · Part ${pi + 1} of ${parts.length}`} title={part.title} text={part.intro || undefined} clock={clock}
      facts={[`${partSize} ${partSize === 1 ? 'question' : 'questions'} in this part.`, KIND_HELP[part.kind], 'Your answers save as you go.']}
      action={pi === 0 ? 'Start' : 'Start this part'} onStart={() => setSeen((s) => new Set(s).add(pi))} />
  )

  return (
    <div className="mx-auto max-w-2xl select-none fade-up print:hidden">
      <div className="flex items-center justify-between gap-4">
        <div><Kicker>{attempt.title}</Kicker><p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">{multi ? `Part ${pi + 1} of ${parts.length} · ` : ''}Question {multi ? inPart : index + 1} of {multi ? partSize : attempt.items.length}{attempt.items[index]?.difficulty ? <Stars level={attempt.items[index].difficulty ?? 2} /> : null}</p></div>
        {clock && <p className={`rounded-full px-4 py-1.5 text-lg font-extrabold tabular-nums ${left !== null && left < 60 ? 'bg-accent-soft text-accent' : 'bg-chip'}`} role="timer" aria-label="Time left">{clock}</p>}
      </div>
      <div className="mt-3 flex gap-1.5" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={attempt.items.length} aria-valuenow={index + 1}>
        {parts.map((p, n) => {
          const size = p.to - p.from
          const filled = n < pi ? 1 : n === pi ? inPart / size : 0
          return <div key={p.key} className="h-1.5 rounded-full bg-chip" style={{ flex: size }}><div className="h-1.5 rounded-full bg-ink transition-all" style={{ width: `${filled * 100}%` }} /></div>
        })}
      </div>
      <p className="mt-4 text-sm text-muted">Your answers save as you go.{real && ' Leaving this tab and pasting text are noted. Copying the questions is switched off.'}</p>
      {multi && part.title && <p className="mt-6 text-xs font-bold uppercase tracking-wide text-muted">{part.title}</p>}
      <div className="mt-3"><Question key={item.position} item={item} answer={answers[String(item.position)] ?? {}} onChange={change} disabled={busy} /></div>
      {error && <p role="alert" className="mt-4 font-semibold text-accent">{error}</p>}
      <div className="mt-8 flex items-center gap-3">
        <Button variant="ghost" disabled={index === 0 || busy} onClick={() => setIndex(index - 1)}>Back</Button>
        {last ? <Button disabled={busy} onClick={() => setReviewing(true)}>Check and submit</Button>
              : <Button disabled={busy} onClick={() => setIndex(index + 1)}>{index + 1 === part.to ? 'Next part' : 'Next'}</Button>}
      </div>
      <div className="mt-8 flex flex-wrap gap-2" aria-label="Jump to a question">
        {attempt.items.slice(part.from, part.to).map((q, i) => (
          <button key={q.position} type="button" aria-label={`Question ${i + 1}${answered(q.position) ? ', answered' : ''}`} onClick={() => setIndex(part.from + i)}
            className={`h-9 w-9 rounded-full text-sm font-bold ${part.from + i === index ? 'bg-ink text-paper' : answered(q.position) ? 'bg-leaf-soft' : 'border border-line'}`}>{i + 1}</button>
        ))}
      </div>
    </div>
  )
}

function ResultLoader({ id }: { id: string }) {
  const r = useQuery({ queryKey: ['tests', 'result', id], queryFn: () => rpc<Result>('get_result', { p_attempt: id }) })
  if (r.isLoading) return <p className="text-muted">Loading…</p>
  if (!r.data) return <Navigate to="/" replace />
  return <ResultView result={r.data} attemptId={id} />
}

export function ResultView({ result, attemptId }: { result: Result; attemptId?: string }) {
  const real = result.mode === 'real'
  const guest = useSessionKind() === 'guest'
  // Only offered when this result is the test that job asks for, not any test taken later in the same visit.
  const remembered = rememberedJob()
  const rememberedDetail = usePublicJob(remembered ?? '').data
  const jobSlug = remembered && rememberedDetail?.test?.title === result.title ? remembered : null
  return (
    <div className="mx-auto max-w-2xl fade-up">
      <Kicker>{result.title}</Kicker>
      {result.pack ? <h1 className="mt-2 text-4xl font-extrabold tracking-tight">Thank you. Your answers are in.</h1> : result.sim ? <>
        <h1 className="mt-2 text-5xl font-extrabold tracking-tight">{result.percent ?? 0}%</h1>
        {(result.strongest || result.weakest) && (
          <details className="mt-3 max-w-sm rounded-2xl bg-chip px-4 py-3">
            <summary className="cursor-pointer font-semibold">How you did</summary>
            {result.strongest && <p className="mt-2">{result.strongest}</p>}
            {result.weakest && <p className="mt-1">{result.weakest}</p>}
          </details>
        )}</> : <>
        <h1 className="mt-2 text-5xl font-extrabold tracking-tight">{result.percent ?? 0}%</h1>
        <p className="mt-2 text-lg text-muted">
          {result.passed ? `You passed (pass mark ${result.pass_mark}%).` : `Pass mark is ${result.pass_mark}%.`}
          {result.needs_review && ' Written answers are not in this score. A person reads those.'}
        </p></>}
      {attemptId && result.status === 'submitted' && <PartnerBack attemptId={attemptId} />}
      {real && !jobSlug && (
        <Card className="mt-6">
          <p>Your answers were sent to the person who gave you this test.</p>
        </Card>
      )}
      {real && jobSlug && (
        <Card className="mt-6 border-ink">
          <p className="font-semibold">Your test is done, but you have not applied yet.</p>
          <p className="mt-1 text-muted">{result.passed === false ? 'You can still go back to the job and apply.' : 'Go back to the job and send your application.'}</p>
          <Link to={`/j/${jobSlug}`} className="mt-4 inline-block rounded-full bg-ink px-6 py-3 font-semibold text-paper">Back to the job to apply</Link>
        </Card>
      )}
      {attemptId && !result.pack && !result.sim && <ChallengeBanner attemptId={attemptId} percent={result.percent ?? 0} />}
      {attemptId && !result.pack && !result.sim && result.status === 'submitted' && <ShareCard attemptId={attemptId} percent={result.percent ?? 0} />}
      {result.review && (
        <ol className="mt-8 space-y-4">
          {result.review.map((q, n) => {
            const right = q.options?.filter((o) => o.correct).map((o) => o.id).sort().join() ?? ''
            const got = (q.selected ?? []).slice().sort().join()
            const ok = q.kind === 'mcq' && right === got
            return (
              <li key={q.position} className="rounded-3xl border border-line bg-white p-5">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-bold text-muted"><span>Question {n + 1}{q.kind === 'mcq' ? (ok ? ' · Correct' : ' · Not quite') : ''}</span>{q.difficulty ? <Stars level={q.difficulty} size={12} className="font-semibold" /> : null}</p>
                <p className="mt-1 font-semibold leading-snug"><Rich text={q.prompt} /></p>
                {q.options && (
                  <ul className="mt-3 space-y-2 text-sm">
                    {q.options.map((o) => (
                      <li key={o.id} className={`rounded-xl border px-3 py-2 ${o.correct ? 'border-leaf bg-leaf-soft' : (q.selected ?? []).includes(o.id) ? 'border-accent bg-accent-soft' : 'border-line'}`}>
                        <span className="font-semibold"><Rich text={o.text} /></span>{(q.selected ?? []).includes(o.id) && ' (your answer)'}
                        {o.why && <span className="block text-muted"><Rich text={o.why} /></span>}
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
                {q.explanation && <p className="mt-3 rounded-xl bg-chip px-3 py-2 text-sm"><strong>Why:</strong> <Rich text={q.explanation} /></p>}
              </li>
            )
          })}
        </ol>
      )}
      {guest ? <GuestCta /> : (
        <div className="mt-8 flex gap-3">
          <Link to="/app/practise" className="rounded-full bg-ink px-6 py-3 font-semibold text-paper">Practise more</Link>
          <Link to="/app/progress" className="rounded-full border border-line bg-white px-6 py-3 font-semibold">See my progress</Link>
        </div>
      )}
    </div>
  )
}

/** Shown once, after a guest finishes: this is the moment they care about their score. */
/** The test was taken to apply for a job on a partner's site: take the signed result back there. */
function PartnerBack({ attemptId }: { attemptId: string }) {
  const r = useQuery({ queryKey: ['partner-result', attemptId], queryFn: () => fetchPartnerResult(attemptId), retry: false })
  const d = r.data
  if (!d) return null
  return (
    <Card className="mt-6">
      <p className="font-semibold">{d.passed ? `You passed. You can now apply on ${d.partner}.` : d.passed === false ? `You did not reach the pass mark this time. You can return to ${d.partner}.` : `Your result is being checked. You can return to ${d.partner}.`}</p>
      <a href={backToPartner(d)} className="mt-4 inline-block rounded-full bg-ink px-6 py-3 font-semibold text-paper">Back to {d.partner}</a>
    </Card>
  )
}

function GuestCta() {
  const more = usePublicTests(null, 3)
  return (
    <>
      <section className="mt-8 rounded-3xl border border-line bg-white p-6 sm:p-8" aria-labelledby="keep-result">
        <Kicker>Keep this result</Kicker>
        <h2 id="keep-result" className="mt-2 text-3xl leading-tight">Add more to what they see.</h2>
        <ul className="mt-5 space-y-3">
          {[
            'Add your skills and projects. If you choose to be visible, the person who sent this test sees them next to the result you just sent.',
            'Your score is saved to your account, so you can find it again.',
            'Practise on guided tests with the reason behind every answer.',
          ].map((t) => (
            <li key={t} className="flex gap-3 leading-snug"><span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-leaf" />{t}</li>
          ))}
        </ul>
        <div className="mt-7 max-w-sm"><AuthForm emailLabel="Email me a sign-up link" onBeforeLeave={prepareGuestClaim} referral /></div>
        <p className="mt-5 text-sm text-muted">Hiring too? You can send your own tests from the same account.</p>
      </section>
      {(more.data?.length ?? 0) > 0 && (
        <section className="mt-10" aria-label="More tests">
          <h2 className="text-2xl">Try another test</h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">{more.data?.slice(0, 2).map((t) => <PublicTestCard key={t.slug} t={t} />)}</ul>
        </section>
      )}
    </>
  )
}

/** When this test was started from a friend's challenge: how you did against their score. */
function ChallengeBanner({ attemptId, percent }: { attemptId: string; percent: number }) {
  const c = useAttemptChallenge(attemptId).data
  if (!c) return null
  const who = c.name.trim() || 'them'
  const won = percent > c.percent, tied = percent === c.percent
  return (
    <div role="status" className="mt-6 rounded-3xl bg-chip px-5 py-4">
      <p className="text-lg font-extrabold">
        {won ? `You beat ${who}'s ${c.percent}%.` : tied ? `You matched ${who}'s ${c.percent}%.` : `${who === 'them' ? 'They' : who} scored ${c.percent}%. You scored ${percent}%.`}
      </p>
      <p className="mt-0.5 text-muted">{won ? 'You can send it on to someone else.' : tied ? 'Same score.' : 'You can take it again from their link.'}</p>
    </div>
  )
}

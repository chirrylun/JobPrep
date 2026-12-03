import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { PathSchema } from '../../../../packages/shared/src/index'
import type { Path } from '../../../../packages/shared/src/index'
import Logo from '../components/Logo'
import AuthForm from '../components/AuthForm'
import { Button } from '../components/Button'
import { loadDraft, saveToServer, storeDraft } from '../lib/onboardingApi'
import type { Draft } from '../lib/onboardingApi'
import {
  BENEFITS,
  PERIODS,
  activeSteps,
  firstName,
  isAnswered,
  parseSalary,
  readable,
  summaryItems,
} from '../onboarding/steps'
import type { Answers, ChoiceStep, Period, Step } from '../onboarding/steps'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''))

function initialDraft(pathParam: string | null): Draft {
  const d = loadDraft()
  const parsed = PathSchema.safeParse(pathParam)
  if (parsed.success && one(d.answers.path) !== parsed.data) {
    // They clicked a card on the homepage: start on the next question.
    return { ...d, answers: { ...d.answers, path: parsed.data }, stepId: 'name', done: false }
  }
  if (parsed.success && d.stepId === 'path') return { ...d, stepId: 'name' }
  return d
}

function Bubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="fade-up flex items-start gap-3" role="status">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-paper" aria-hidden="true">J</span>
      <p className="rounded-2xl rounded-tl-sm bg-chip px-4 py-2.5 text-base leading-snug">{children}</p>
    </div>
  )
}

function Typing() {
  return (
    <div className="flex items-start gap-3" aria-hidden="true">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-paper">J</span>
      <p className="flex items-center gap-1 rounded-2xl rounded-tl-sm bg-chip px-4 py-4">
        <span className="dot h-1.5 w-1.5 rounded-full bg-muted" />
        <span className="dot h-1.5 w-1.5 rounded-full bg-muted" />
        <span className="dot h-1.5 w-1.5 rounded-full bg-muted" />
      </p>
    </div>
  )
}

function Preview({ answers, steps }: { answers: Answers; steps: Step[] }) {
  const path = one(answers.path) as Path | ''
  const filled = steps.filter((s) => s.id !== 'path' && isAnswered(s, answers))
  return (
    <aside className="sticky top-8 rounded-3xl border border-line bg-white p-6" aria-label="What you will get">
      <p className="text-xs font-bold uppercase tracking-wide text-muted">What you'll get</p>
      {path ? (
        <ul className="mt-4 space-y-3">
          {BENEFITS[path].map((b) => (
            <li key={b} className="flex gap-3 leading-snug">
              <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-leaf" />
              {b}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 leading-snug text-muted">Answer a few easy questions. We'll show you what JobPrep will do for you.</p>
      )}
      {filled.length > 0 && (
        <>
          <p className="mt-7 text-xs font-bold uppercase tracking-wide text-muted">
            {firstName(answers) ? `${firstName(answers)}'s` : 'Your'} profile so far
          </p>
          <dl className="mt-3 space-y-2.5 text-sm">
            {filled.map((s) => (
              <div key={s.id} className="fade-up">
                <dt className="text-muted">{s.short}</dt>
                <dd className="font-semibold">{readable(s, answers)}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </aside>
  )
}

export default function Start() {
  const [params] = useSearchParams()
  const [draft, setDraft] = useState<Draft>(() => initialDraft(params.get('path')))
  const [carry, setCarry] = useState<string | null>(null)
  const [typing, setTyping] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const heading = useRef<HTMLHeadingElement>(null)

  const { answers, stepId, done } = draft
  const steps = useMemo(() => activeSteps(answers), [answers])
  const index = Math.max(0, steps.findIndex((s) => s.id === stepId))
  const step = steps[index]
  const known = Boolean(answers.path)
  const progress = done ? 1 : known ? index / steps.length : 0.03

  useEffect(() => {
    storeDraft(draft)
  }, [draft])

  useEffect(() => {
    window.scrollTo({ top: 0 })
    heading.current?.focus({ preventScroll: true })
    return () => window.clearTimeout(timer.current)
  }, [stepId, done])

  function update(next: Draft, save = false) {
    setDraft(next)
    if (save) void saveToServer(next)
  }

  function setAnswer(value: string | string[]) {
    update({ ...draft, answers: { ...answers, [step.id]: value } })
  }

  function pick(opt: string) {
    if (step.kind === 'multi') {
      const cur = Array.isArray(answers[step.id]) ? (answers[step.id] as string[]) : []
      setAnswer(cur.includes(opt) ? cur.filter((x) => x !== opt) : [...cur, opt])
    } else {
      setAnswer(opt)
      setTyping(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setTyping(false), 450)
    }
  }

  function goNext(skip = false) {
    let nextAnswers = answers
    if (skip && step.id in answers) {
      nextAnswers = { ...answers }
      delete nextAnswers[step.id]
    }
    const nextSteps = activeSteps(nextAnswers)
    const at = nextSteps.findIndex((s) => s.id === step.id)
    const upcoming = nextSteps[at + 1]
    // Text answers get their reply on the next screen, like a chat.
    const v = nextAnswers[step.id]
    setCarry(!skip && (step.kind === 'text' || step.kind === 'salary') && v ? step.reply(v, nextAnswers) : null)
    setTyping(false)
    if (upcoming) {
      update({ ...draft, answers: nextAnswers, stepId: upcoming.id }, true)
    } else {
      update({ ...draft, answers: nextAnswers, stepId: 'done', done: true }, true)
    }
  }

  function goBack() {
    setCarry(null)
    setTyping(false)
    if (done) {
      update({ ...draft, done: false, stepId: steps[steps.length - 1].id })
      return
    }
    const prev = steps[index - 1]
    if (prev) update({ ...draft, stepId: prev.id })
  }

  const value = answers[step.id]
  const answered = isAnswered(step, answers)
  const rangeBad = step.kind === 'salary' && (() => {
    const { min, max } = parseSalary(value)
    return Boolean(min && max && Number(min) > Number(max))
  })()
  const canContinue = (answered || Boolean(step.optional)) && !rangeBad
  const reply = (step.kind === 'single' || step.kind === 'multi') && answered && !typing ? step.reply(value, answers) : null

  return (
    <div className="min-h-screen">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3">
          <Logo />
          <Link to="/" className="text-sm font-medium text-muted hover:text-ink">Exit</Link>
        </div>
        <div className="h-1 bg-chip" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Your progress">
          <div className="h-1 bg-accent transition-all duration-500" style={{ width: `${progress * 100}%` }} />
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-12 px-5 py-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:py-14">
        <main className="max-w-xl" key={done ? 'done' : step.id}>
          {done ? (
            <Summary draft={draft} onBack={goBack} />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (canContinue) goNext(!answered)
              }}
            >
              {carry && (
                <div className="mb-6">
                  <Bubble>{carry}</Bubble>
                </div>
              )}
              <h1 ref={heading} tabIndex={-1} className="text-4xl leading-[1.05] outline-none sm:text-5xl">
                {step.question(answers)}
              </h1>
              {step.help && <p className="mt-3 text-lg text-muted">{step.help}</p>}

              <div className="mt-8">
                {step.kind === 'text' ? (
                  <input
                    autoFocus
                    aria-label={step.question(answers)}
                    value={one(value)}
                    maxLength={step.maxLength}
                    placeholder={step.placeholder}
                    onChange={(e) => setAnswer(e.target.value)}
                    className="w-full rounded-2xl border border-line bg-white px-5 py-4 text-xl outline-none focus:border-ink"
                  />
                ) : step.kind === 'salary' ? (
                  <SalaryInput value={value} onChange={setAnswer} invalid={rangeBad} />
                ) : step.kind === 'multi' ? (
                  <MultiChoice step={step} answers={answers} onPick={pick} />
                ) : (
                  <SingleChoice step={step} answers={answers} onPick={pick} />
                )}
              </div>

              <div className="mt-6 min-h-[3rem]" aria-live="polite">
                {typing ? <Typing /> : reply ? <Bubble>{reply}</Bubble> : null}
              </div>

              <div className="mt-8 flex items-center gap-4">
                <Button type="submit" disabled={!canContinue} className="min-w-36">
                  Continue
                </Button>
                {index > 0 && (
                  <button type="button" onClick={goBack} className="font-medium text-muted hover:text-ink">
                    Back
                  </button>
                )}
                {step.optional && !answered && (
                  <button type="button" onClick={() => goNext(true)} className="font-medium text-muted hover:text-ink">
                    Skip
                  </button>
                )}
              </div>
            </form>
          )}
        </main>

        <div className="hidden lg:block">
          <Preview answers={answers} steps={steps} />
        </div>
      </div>
    </div>
  )
}

function SalaryInput({
  value,
  onChange,
  invalid,
}: {
  value: string | string[] | undefined
  onChange: (v: string[]) => void
  invalid: boolean
}) {
  const { period, min, max } = parseSalary(value)
  const digits = (s: string) => s.replace(/\D/g, '').slice(0, 9)
  const field = (id: string, label: string, v: string, set: (x: string) => void) => (
    <div className="flex-1">
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
      <div className="flex items-center rounded-2xl border border-line bg-white px-4 focus-within:border-ink">
        <span className="text-xl text-muted" aria-hidden="true">$</span>
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          value={v ? Number(v).toLocaleString('en-US') : ''}
          onChange={(e) => set(digits(e.target.value))}
          placeholder="0"
          className="w-full bg-transparent px-2 py-4 text-xl outline-none"
        />
      </div>
    </div>
  )
  return (
    <div>
      <div role="radiogroup" aria-label="How often you are paid" className="mb-5 inline-flex rounded-full bg-chip p-1">
        {PERIODS.map((p) => (
          <button
            key={p.value}
            type="button"
            role="radio"
            aria-checked={period === p.value}
            onClick={() => onChange([p.value as Period, min, max])}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              period === p.value ? 'bg-ink text-paper' : 'text-muted hover:text-ink'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex gap-3">
        {field('salary-min', 'From', min, (x) => onChange([period, x, max]))}
        {field('salary-max', 'To', max, (x) => onChange([period, min, x]))}
      </div>
      {invalid && (
        <p role="alert" className="mt-3 text-sm font-semibold text-accent">
          The first number should be lower than the second.
        </p>
      )}
    </div>
  )
}

function SingleChoice({ step, answers, onPick }: { step: ChoiceStep; answers: Answers; onPick: (v: string) => void }) {
  const current = one(answers[step.id])
  return (
    <div role="radiogroup" aria-label={step.question(answers)} className="space-y-3">
      {step.options(answers).map((o) => {
        const on = current === o.value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(o.value)}
            className={`flex w-full items-center gap-4 rounded-2xl border px-5 py-4 text-left transition ${
              on ? 'border-ink bg-chip' : 'border-line bg-white hover:border-ink/50'
            }`}
          >
            <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${on ? 'border-ink' : 'border-muted/50'}`}>
              {on && <span className="h-2.5 w-2.5 rounded-full bg-ink" />}
            </span>
            <span>
              <span className="block text-lg font-semibold leading-snug">{o.label}</span>
              {o.hint && <span className="block text-sm text-muted">{o.hint}</span>}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function MultiChoice({ step, answers, onPick }: { step: ChoiceStep; answers: Answers; onPick: (v: string) => void }) {
  const cur = Array.isArray(answers[step.id]) ? (answers[step.id] as string[]) : []
  return (
    <div role="group" aria-label={step.question(answers)} className="flex flex-wrap gap-2.5">
      {step.options(answers).map((o) => {
        const on = cur.includes(o.value)
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(o.value)}
            className={`rounded-full border px-5 py-2.5 text-base font-semibold transition ${
              on ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink/50'
            }`}
          >
            {on && <span aria-hidden="true">✓ </span>}
            {o.label}
            {o.hint && !on && <span className="ml-1.5 font-normal text-muted">· {o.hint}</span>}
          </button>
        )
      })}
    </div>
  )
}

function Summary({ draft, onBack }: { draft: Draft; onBack: () => void }) {
  const name = firstName(draft.answers)
  const items = summaryItems(draft.answers)
  return (
    <div className="fade-up">
      <h1 className="text-4xl leading-[1.05] sm:text-5xl">{name ? `You're all set, ${name}.` : "You're all set."}</h1>
      <p className="mt-4 text-lg text-muted">Here's what you'll get:</p>
      <ul className="mt-5 space-y-3">
        {items.map((t) => (
          <li key={t} className="flex gap-3 text-lg leading-snug">
            <span className="mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-leaf text-xs font-bold text-white" aria-hidden="true">✓</span>
            {t}
          </li>
        ))}
      </ul>

      <div className="mt-10 rounded-3xl border border-line bg-white p-6">
        <h2 className="text-2xl leading-tight">Make an account to save this</h2>
        <p className="mb-6 mt-2 text-muted">It keeps your answers and gets you started right away.</p>
        <AuthForm emailLabel="Email me a sign-up link" />
      </div>

      <button type="button" onClick={onBack} className="mt-6 font-medium text-muted hover:text-ink">
        ← Change an answer
      </button>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { RoleSchema } from '../../../../packages/shared/src/index'
import Logo from '../components/Logo'
import { Button } from '../components/Button'
import { MultiChoice, SalaryInput, SingleChoice } from '../components/StepInputs'
import { addRole, setActiveRole } from '../lib/account'
import type { Account, Role } from '../lib/account'
import { ACCOUNT_KEY } from '../lib/useAccount'
import { isAnswered, parseSalary } from '../onboarding/steps'
import type { Answers } from '../onboarding/steps'
import AccountGate from './AccountGate'
import { roleSteps } from './roleSteps'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''))

/** Where to go after switching. Only places inside the app are allowed. */
function useNext() {
  const [params] = useSearchParams()
  const next = params.get('next') ?? ''
  return /^\/app(\/[A-Za-z0-9/_-]*)?$/.test(next) ? next : '/app'
}

const INTRO: Record<Role, string> = {
  seeker: 'A few quick questions so we can set up your practice.',
  recruiter: 'A few quick questions so we can set up your hiring.',
}

/** Already set up: just switch to it. */
function JustSwitch({ role }: { role: Role }) {
  const navigate = useNavigate()
  const next = useNext()
  const queryClient = useQueryClient()
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    void (async () => {
      await setActiveRole(role)
      await queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY })
      navigate(next, { replace: true })
    })()
  }, [role, navigate, queryClient, next])
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-5 py-12">
      <p className="text-lg text-muted" role="status">Switching...</p>
    </main>
  )
}

function Flow({ role, account }: { role: Role; account: Account }) {
  const navigate = useNavigate()
  const after = useNext()
  const queryClient = useQueryClient()
  const steps = roleSteps(role)
  const known = account.roles[account.active]?.answers ?? {}
  const [answers, setAnswers] = useState<Answers>({
    name: one(known.name),
    path: role === 'recruiter' ? 'hire' : 'prepare',
  })
  const [index, setIndex] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)

  const step = steps[index]
  const value = answers[step.id]
  const answered = isAnswered(step, answers)
  const rangeBad =
    step.kind === 'salary' &&
    (() => {
      const { min, max } = parseSalary(value)
      return Boolean(min && max && Number(min) > Number(max))
    })()
  const canContinue = (answered || Boolean(step.optional)) && !rangeBad && !saving
  const reply = (step.kind === 'single' || step.kind === 'multi') && answered ? step.reply(value, answers) : null

  useEffect(() => {
    window.scrollTo({ top: 0 })
    heading.current?.focus({ preventScroll: true })
  }, [index])

  function setAnswer(v: string | string[]) {
    setAnswers({ ...answers, [step.id]: v })
  }

  function pick(opt: string) {
    if (step.kind === 'multi') {
      const cur = Array.isArray(value) ? value : []
      setAnswer(cur.includes(opt) ? cur.filter((x) => x !== opt) : [...cur, opt])
    } else {
      setAnswer(opt)
    }
  }

  async function next(skip: boolean) {
    let final = answers
    if (skip && step.id in answers) {
      final = { ...answers }
      delete final[step.id]
      setAnswers(final)
    }
    if (index < steps.length - 1) {
      setIndex(index + 1)
      return
    }
    setSaving(true)
    setError('')
    const err = await addRole(role, final)
    if (err) {
      setError('We could not save your answers. Try again.')
      setSaving(false)
      return
    }
    await queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY })
    navigate(after, { replace: true })
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-3">
          <Logo />
          <Link to="/app" className="text-sm font-medium text-muted hover:text-ink">Cancel</Link>
        </div>
        <div className="h-1 bg-chip" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((index / steps.length) * 100)} aria-label="Your progress">
          <div className="h-1 bg-accent transition-all duration-500" style={{ width: `${(index / steps.length) * 100}%` }} />
        </div>
      </header>

      <main className="mx-auto max-w-xl px-5 py-10 lg:py-14" key={step.id}>
        {index === 0 && <p className="fade-up mb-6 rounded-2xl bg-chip px-4 py-3 text-base">{INTRO[role]}</p>}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (canContinue) void next(!answered)
          }}
        >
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

          <p className="mt-6 min-h-[1.5rem] text-base text-muted" aria-live="polite">{reply}</p>
          {error && <p role="alert" className="mt-2 text-sm font-semibold text-accent">{error}</p>}

          <div className="mt-6 flex items-center gap-4">
            <Button type="submit" disabled={!canContinue} className="min-w-36">
              {index === steps.length - 1 ? (saving ? 'Saving...' : 'Finish') : 'Continue'}
            </Button>
            {index > 0 && (
              <button type="button" onClick={() => setIndex(index - 1)} className="font-medium text-muted hover:text-ink">
                Back
              </button>
            )}
            {step.optional && !answered && (
              <button type="button" onClick={() => void next(true)} className="font-medium text-muted hover:text-ink">
                Skip
              </button>
            )}
          </div>
        </form>
      </main>
    </div>
  )
}

export default function SwitchRole() {
  const { role } = useParams()
  const parsed = RoleSchema.safeParse(role)
  if (!parsed.success) return <Navigate to="/app" replace />
  const target = parsed.data
  return (
    <AccountGate>
      {(account) => (account.roles[target] ? <JustSwitch role={target} /> : <Flow role={target} account={account} />)}
    </AccountGate>
  )
}

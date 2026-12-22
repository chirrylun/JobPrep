import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Account, RoleRow } from '../lib/account'
import { firstName } from '../onboarding/steps'
import { Card, Kicker } from './Card'
import { picked, text, weeklyGoal, words } from './facts'
import { ProfileCard } from './StrengthCard'
import TopicsPanel from './TopicsPanel'
import { useMyTopics } from '../lib/candidates'
import { finished, startPractice, takenByTemplate, TestError, useAvailableTests, useMyAttempts } from '../lib/tests'
import type { AvailableTest } from '../lib/tests'
import { JobRow } from '../pages/JobBoard'
import { rankJobs, useMyApplications, usePublicJobs } from '../lib/jobs'

function NextStep({ answers }: { answers: RoleRow }) {
  const a = answers.answers
  const track = text(a, 'track')
  const level = text(a, 'level')
  const navigate = useNavigate()
  const tests = useAvailableTests()
  const attempts = useMyAttempts()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const rows = attempts.data ?? []
  const done = finished(rows).filter((x) => x.mode === 'practice')
  const taken = takenByTemplate(rows)
  const practice = (tests.data ?? []).filter((t) => t.mode === 'practice' && t.ready)
  // Best match first: same role and level, then same role, then anything. Untaken before taken.
  const rank = (t: AvailableTest) => (t.track === track ? 2 : 0) + (t.level === level ? 1 : 0)
  const next = [...practice].sort((x, y) => Number(taken.has(x.id)) - Number(taken.has(y.id)) || rank(y) - rank(x))[0]
  const open = rows.find((x) => x.status === 'in_progress' && x.mode === 'practice')
  const last = done[0]
  const loading = tests.isLoading || attempts.isLoading

  async function go() {
    if (open) return navigate(`/app/take/${open.id}`)
    if (!next) return navigate('/app/practise')
    setBusy(true); setError('')
    try { navigate(`/app/take/${await startPractice(next.id)}`) } catch (e) { setError(e instanceof TestError ? e.message : 'Could not start.'); setBusy(false) }
  }

  const trackWord = words(a, 'track').toLowerCase()
  const levelWord = words(a, 'level').toLowerCase().replace(/ level$/, '').replace(/-level$/, '')
  const kicker = 'Your next step'
  let heading = `Take your first practise ${trackWord} test`
  let body = `A quick practise test${levelWord ? ` at the ${levelWord} level` : ''} gives you a real score to build from. No pressure, you can retake it.`
  let cta = 'Start the practise test'
  if (open) {
    heading = 'Finish your practise test'
    body = `You started "${open.title}". Pick up where you left off.`
    cta = 'Continue'
  }

  if (last) {
    const best = done.reduce((b, x) => ((x.percent ?? 0) > (b.percent ?? 0) ? x : b), done[0])
    const real = finished(rows).filter((x) => x.mode === 'real')
    const realPassed = real.filter((x) => x.passed).length
    const realBest = real.length ? Math.max(...real.map((x) => x.percent ?? 0)) : null
    const stats: [string, string][] = [
      ['Real tests taken', String(real.length)],
      ['Passed', real.length ? `${realPassed} of ${real.length}` : '0'],
      ['Best real score', realBest === null ? '—' : `${realBest}%`],
    ]
    return (
      <section className="rounded-3xl bg-ink p-7 text-paper sm:p-9">
        <p className="text-xs font-bold uppercase tracking-wide text-paper/60">Your best practice score</p>
        <p className="mt-2 text-6xl font-extrabold leading-none tracking-tight sm:text-7xl">{best.percent}%</p>
        <p className="mt-2 text-paper/70">On "{best.title}"{done.length > 1 ? ` · ${done.length} practice tests done` : ''}</p>
        {open && (
          <p className="mt-4 text-paper/75">
            You have an unfinished practice test, "{open.title}".{' '}
            <Link to={`/app/take/${open.id}`} className="font-semibold text-paper underline">Continue it</Link>
          </p>
        )}

        <div className="mt-7 border-t border-paper/15 pt-6">
          <p className="text-xs font-bold uppercase tracking-wide text-paper/60">Real tests from recruiters</p>
          <dl className="mt-3 grid grid-cols-3 gap-3">
            {stats.map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-paper/10 p-3 sm:p-4">
                <dt className="text-xs text-paper/60 sm:text-sm">{k}</dt>
                <dd className="mt-1 text-xl font-extrabold sm:text-2xl">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 max-w-lg text-paper/75">
            {real.length
              ? `You have passed ${realPassed} of ${real.length} real ${real.length === 1 ? 'test' : 'tests'}. Keep practising to push your scores up.`
              : 'You are ready for a real test. Jobs that come with a test let you take it when you apply.'}
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-5">
          <Link to="/app/jobs" className="inline-flex items-center justify-center rounded-full bg-paper px-6 py-3 font-semibold text-ink transition hover:bg-chip">Browse jobs</Link>
          <Link to="/app/practise" className="font-semibold text-paper/80 underline hover:text-paper">Practise more</Link>
        </div>
      </section>
    )
  }

  return (
    <section className="rounded-3xl bg-ink p-7 text-paper sm:p-9">
      <p className="text-xs font-bold uppercase tracking-wide text-paper/60">{kicker}</p>
      <h2 className="mt-3 text-3xl leading-[1.05] sm:text-4xl">{heading}</h2>
      <p className="mt-3 max-w-md text-lg text-paper/75">{body}</p>
      {error && <p role="alert" className="mt-3 font-semibold text-paper">{error}</p>}
      <div className="mt-6 flex flex-wrap items-center gap-5">
        <button type="button" disabled={busy || loading} onClick={() => void go()}
          className="inline-flex items-center justify-center rounded-full bg-paper px-6 py-3 font-semibold text-ink transition hover:bg-chip disabled:opacity-60">
          {busy ? 'Starting…' : !loading && !practice.length && !open ? 'See practise tests' : cta}
        </button>
        {last && <Link to="/app/progress" className="font-semibold text-paper/80 underline hover:text-paper">See your progress</Link>}
        {!last && <Link to="/app/practise" className="font-semibold text-paper/80 underline hover:text-paper">Browse all practise tests</Link>}
      </div>
    </section>
  )
}

/** A few open jobs, best fit first. Hidden when there are none. */
function JobsForYou({ answers }: { answers: RoleRow }) {
  const jobs = usePublicJobs('')
  const applied = useMyApplications()
  const slugs = new Set((applied.data ?? []).map((a) => a.slug))
  const top = rankJobs(jobs.data ?? [], text(answers.answers, 'track'), text(answers.answers, 'level'), text(answers.answers, 'role')).filter((j) => !slugs.has(j.slug)).slice(0, 3)
  if (top.length === 0) return null
  return (
    <section aria-label="Jobs for you">
      <div className="mb-3 flex items-end justify-between gap-3">
        <Kicker>Jobs for you</Kicker>
        <Link to="/app/jobs" className="font-semibold underline">See all jobs</Link>
      </div>
      <ul className="space-y-3">{top.map((j) => <JobRow key={j.slug} j={j} />)}</ul>
    </section>
  )
}

function WeeklyGoal({ answers }: { answers: RoleRow }) {
  const { sessions, basis } = weeklyGoal(answers.answers)
  const [weekAgo] = useState(() => Date.now() - 7 * 86400_000)
  const doneThisWeek = finished(useMyAttempts().data ?? []).filter((x) => new Date(x.submitted_at ?? x.started_at).getTime() > weekAgo).length
  const shown = Math.min(doneThisWeek, sessions)
  return (
    <Card title="This week">
      <p className="text-2xl font-extrabold leading-tight tracking-tight">
        {sessions} {sessions === 1 ? 'session' : 'sessions'}
      </p>
      <div className="mt-4 h-2 rounded-full bg-chip" role="progressbar" aria-valuemin={0} aria-valuemax={sessions} aria-valuenow={shown} aria-label="Sessions done this week">
        <div className="h-2 rounded-full bg-leaf transition-all" style={{ width: `${(shown / sessions) * 100}%` }} />
      </div>
      <p className="mt-3 text-sm text-muted">
        {doneThisWeek >= sessions ? `${doneThisWeek} done. Goal reached this week.` : `${doneThisWeek} done.`} {basis ? `Based on the ${basis} a week you said you can give.` : 'A small plan you stick to beats a big one you drop.'}
      </p>
    </Card>
  )
}

function Interview({ answers }: { answers: RoleRow }) {
  const a = answers.answers
  if (text(a, 'goal') !== 'interview') return null
  const soon = text(a, 'when') === 'asap'
  return (
    <Card title="Interview coming up">
      <p className="text-lg leading-snug">
        {soon
          ? 'You need a job as soon as you can, so keep each session short and focused.'
          : 'You have some time. Spread your practice across the week.'}
      </p>
    </Card>
  )
}

function Skills({ answers }: { answers: RoleRow }) {
  const skills = picked(answers.answers, 'skills')
  const topics = useMyTopics().data
  return (
    <Card title="Strongest and weakest topics" className="md:col-span-2">
      {topics && topics.length > 0 ? <TopicsPanel topics={topics} practise /> : (
        <>
          {skills.length > 0 && (
            <ul className="mb-3 flex flex-wrap gap-2">
              {skills.map((s) => (
                <li key={s} className="rounded-full bg-chip px-3.5 py-1.5 text-sm font-semibold">{s}</li>
              ))}
            </ul>
          )}
          <TopicsPanel topics={[]} />
        </>
      )}
    </Card>
  )
}

export default function SeekerHome({ account }: { account: Account }) {
  const row = account.roles.seeker
  if (!row) return null
  const name = firstName(row.answers)
  const wantsToBeSeen = row.visible || text(row.answers, 'path') === 'seen'

  return (
    <div className="fade-up space-y-5">
      <div>
        <Kicker>Home</Kicker>
        <h1 className="mt-2 text-4xl sm:text-5xl">{name ? `Hi, ${name}` : 'Hi there'}</h1>
      </div>

      <NextStep answers={row} />

      <JobsForYou answers={row} />

      <div className="grid gap-5 md:grid-cols-2">
        <WeeklyGoal answers={row} />
        <Interview answers={row} />
        <Skills answers={row} />
      </div>

      <ProfileCard answers={row} userId={account.userId} visible={row.visible} showStrength={wantsToBeSeen} />
    </div>
  )
}

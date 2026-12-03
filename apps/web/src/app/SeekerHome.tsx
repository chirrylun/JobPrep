import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ButtonLink } from '../components/Button'
import { useCv, useProjects } from '../lib/profile'
import { setVisibility } from '../lib/account'
import type { Account, RoleRow } from '../lib/account'
import { ACCOUNT_KEY } from '../lib/useAccount'
import { firstName } from '../onboarding/steps'
import { Card, Kicker } from './Card'
import { picked, profileChecklist, text, weeklyGoal, words } from './facts'

function NextStep({ answers }: { answers: RoleRow }) {
  const a = answers.answers
  const track = words(a, 'track').toLowerCase()
  const level = words(a, 'level').toLowerCase()
  return (
    <section className="rounded-3xl bg-ink p-7 text-paper sm:p-9">
      <p className="text-xs font-bold uppercase tracking-wide text-paper/60">Your next step</p>
      <h2 className="mt-3 text-3xl leading-[1.05] sm:text-4xl">
        Take your starting {track} test
      </h2>
      <p className="mt-3 max-w-md text-lg text-paper/75">
        A short test{level ? ` at the ${level} level` : ''}. It gives you a real score to work from.
      </p>
      <ButtonLink to="/app/tests" className="mt-6 !bg-paper !text-ink hover:!bg-chip">Start the test</ButtonLink>
    </section>
  )
}

function WeeklyGoal({ answers }: { answers: RoleRow }) {
  const { sessions, basis } = weeklyGoal(answers.answers)
  return (
    <Card title="This week">
      <p className="text-2xl font-extrabold leading-tight tracking-tight">
        {sessions} {sessions === 1 ? 'session' : 'sessions'}
      </p>
      <div className="mt-4 h-2 rounded-full bg-chip" role="progressbar" aria-valuemin={0} aria-valuemax={sessions} aria-valuenow={0} aria-label="Sessions done this week">
        <div className="h-2 rounded-full bg-leaf" style={{ width: '0%' }} />
      </div>
      <p className="mt-3 text-sm text-muted">
        0 done. {basis ? `Based on the ${basis} a week you said you can give.` : 'A small plan you stick to beats a big one you drop.'}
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
  return (
    <Card title="Strongest and weakest topics">
      {skills.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-2">
          {skills.map((s) => (
            <li key={s} className="rounded-full bg-chip px-3.5 py-1.5 text-sm font-semibold">{s}</li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted">After your first test, we'll show which of these you know best and which need work.</p>
    </Card>
  )
}

function VisibilitySwitch({ visible }: { visible: boolean }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function toggle() {
    setBusy(true)
    setError('')
    const err = await setVisibility(!visible)
    if (err) setError('Could not save that. Try again.')
    else await queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY })
    setBusy(false)
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-5">
        <div>
          <p className="text-lg font-semibold leading-snug">Let recruiters find you</p>
          <p className="text-sm text-muted">
            {visible ? 'On. Recruiters can see how well you did.' : 'Off. Nobody can see your scores.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={visible}
          aria-label="Let recruiters find you"
          disabled={busy}
          onClick={() => void toggle()}
          className={`relative h-8 w-14 shrink-0 rounded-full transition disabled:opacity-50 ${visible ? 'bg-leaf' : 'bg-muted/40'}`}
        >
          <span className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-all ${visible ? 'left-7' : 'left-1'}`} />
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-accent">{error}</p>}
    </div>
  )
}

function Strength({ answers, userId }: { answers: RoleRow; userId: string }) {
  const cv = useCv(userId).data
  const projects = useProjects(userId).data
  const items = profileChecklist(answers.answers, { hasCv: Boolean(cv), projects: projects?.length ?? 0 })
  const done = items.filter((i) => i.done).length
  return (
    <Card title="Profile strength">
      <p className="text-2xl font-extrabold leading-tight tracking-tight">{done} of {items.length}</p>
      <ul className="mt-4 space-y-2.5">
        {items.map((i) => (
          <li key={i.label} className={`flex items-center gap-3 ${i.done ? 'text-muted' : ''}`}>
            <span
              className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-bold ${i.done ? 'bg-leaf text-white' : 'border border-muted/50'}`}
              aria-hidden="true"
            >
              {i.done ? '✓' : ''}
            </span>
            {!i.done && /CV|portfolio/.test(i.label) ? <Link to="/app/profile" className="font-semibold underline">{i.label}</Link> : <span className={i.done ? 'line-through' : ''}>{i.label}</span>}
            <span className="sr-only">{i.done ? '(done)' : '(to do)'}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Preview({ answers, userId }: { answers: RoleRow; userId: string }) {
  const a = answers.answers
  const cv = useCv(userId).data
  const projects = useProjects(userId).data ?? []
  const level = words(a, 'level')
  const track = words(a, 'track')
  const place = text(a, 'place')
  const role = text(a, 'role')
  const skills = picked(a, 'skills')
  const link = text(a, 'link')
  return (
    <Card title="What recruiters see">
      <p className="mb-3 text-sm text-muted">Recruiters on a free plan see a short preview like this. The full CV and portfolio need a paid recruiter plan. <Link to="/app/profile" className="font-semibold underline">Edit your profile</Link></p>
      <div className="rounded-2xl bg-paper p-5">
        <p className="text-xl font-extrabold leading-tight tracking-tight">{firstName(a) || 'You'}</p>
        <p className="mt-1 text-muted">{[role || (track && `${track} developer`), level, place].filter(Boolean).join(' · ')}</p>
        {skills.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {skills.slice(0, 5).map((s) => (
              <li key={s} className="rounded-full bg-chip px-3 py-1 text-xs font-semibold">{s}</li>
            ))}
          </ul>
        )}
        {cv?.headline && <p className="mt-3 font-semibold">{cv.headline}</p>}
        {cv?.summary && <p className="mt-1 text-sm text-muted">{cv.summary.length > 140 ? `${cv.summary.slice(0, 140)}…` : cv.summary}</p>}
        {projects.length > 0 && <p className="mt-2 text-sm text-muted">{projects.length} {projects.length === 1 ? 'project' : 'projects'} in the portfolio</p>}
        <p className="mt-3 text-sm text-muted">Test score: none yet</p>
        {link && <p className="mt-1 truncate text-sm font-semibold">{link}</p>}
      </div>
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

      <div className="grid gap-5 md:grid-cols-2">
        <WeeklyGoal answers={row} />
        <Interview answers={row} />
        <Skills answers={row} />
      </div>

      {wantsToBeSeen ? (
        <>
          <Card><VisibilitySwitch visible={row.visible} /></Card>
          <div className="grid gap-5 md:grid-cols-2">
            <Strength answers={row} userId={account.userId} />
            <Preview answers={row} userId={account.userId} />
          </div>
        </>
      ) : (
        <Card><VisibilitySwitch visible={row.visible} /></Card>
      )}
    </div>
  )
}

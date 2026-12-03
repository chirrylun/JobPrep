import { ButtonLink } from '../components/Button'
import type { Account, RoleRow } from '../lib/account'
import { firstName } from '../onboarding/steps'
import { Card, Kicker } from './Card'
import { picked, text, weeklyGoal, words } from './facts'
import StrengthCard from './StrengthCard'
import VisibilitySwitch from './VisibilitySwitch'
import { ButtonLink as GoLink } from '../components/Button'

function NextStep({ answers }: { answers: RoleRow }) {
  const a = answers.answers
  const track = words(a, 'track').toLowerCase()
  const level = words(a, 'level').toLowerCase()
  return (
    <section className="rounded-3xl bg-ink p-7 text-paper sm:p-9">
      <p className="text-xs font-bold uppercase tracking-wide text-paper/60">Your next step</p>
      <h2 className="mt-3 text-3xl leading-[1.05] sm:text-4xl">
        Take your first practise {track} test
      </h2>
      <p className="mt-3 max-w-md text-lg text-paper/75">
        Take a quick practise test{level ? ` at the ${level} level` : ''}. It helps give you a real score to build from. You can always get better so no pressure.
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
            <StrengthCard answers={row} userId={account.userId} />
            <Card title="Your public profile">
              <p className="text-lg leading-snug">See exactly what recruiters see about you, and add your CV and any projects you've built or worked on.</p>
              <GoLink to="/app/profile" className="mt-5">Open your profile</GoLink>
            </Card>
          </div>
        </>
      ) : (
        <Card><VisibilitySwitch visible={row.visible} /></Card>
      )}
    </div>
  )
}

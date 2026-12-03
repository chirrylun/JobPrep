import { ButtonLink } from '../components/Button'
import type { Account } from '../lib/account'
import { firstName } from '../onboarding/steps'
import { Card, Kicker } from './Card'
import { picked, words } from './facts'

const STEPS = [
  { title: 'Pick a role', text: 'Say who you are hiring for.' },
  { title: 'Pick a test', text: 'Choose one or multiple tests made for your target role and level.' },
  { title: 'Share a link', text: 'Post it or share it to candidates. They can start right away without signing up.' },
]

export default function RecruiterHome({ account }: { account: Account }) {
  const row = account.roles.recruiter
  if (!row) return null
  const a = row.answers
  const name = firstName(a)
  const who = picked(a, 'hireFor').filter((x) => x !== 'other')
  const roleText = who.length ? who.map((w) => `${w} developers`).join(' and ') : 'developers'
  const levels = words(a, 'hireLevel').toLowerCase()

  return (
    <div className="fade-up space-y-5">
      <div>
        <Kicker>Home</Kicker>
        <h1 className="mt-2 text-4xl sm:text-5xl">{name ? `Hi, ${name}` : 'Hi there'}</h1>
      </div>

      <section className="rounded-3xl bg-ink p-7 text-paper sm:p-9">
        <p className="text-xs font-bold uppercase tracking-wide text-paper/60">Your next step</p>
        <h2 className="mt-3 text-3xl leading-[1.05] sm:text-4xl">Create your first test</h2>
        <p className="mt-3 max-w-md text-lg text-paper/75">
          For {roleText}{levels ? `, ${levels}` : ''}. We've already filled that in from what you told us.
        </p>
        <ol className="mt-6 grid gap-3 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-2xl bg-paper/10 p-4">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-paper text-sm font-bold text-ink" aria-hidden="true">{i + 1}</span>
              <p className="mt-3 font-semibold">{s.title}</p>
              <p className="mt-1 text-sm text-paper/70">{s.text}</p>
            </li>
          ))}
        </ol>
        <ButtonLink to="/app/tests/new" className="mt-6 !bg-paper !text-ink hover:!bg-chip">Create a test</ButtonLink>
      </section>

      <Card title="Good to know">
        <p className="text-lg leading-snug">
          Candidates don't need an account to take your test. Share the link and they can start straight away.
        </p>
      </Card>
    </div>
  )
}

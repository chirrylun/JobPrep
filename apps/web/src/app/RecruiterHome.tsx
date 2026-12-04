import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ButtonLink } from '../components/Button'
import { useLaunchedTests } from '../lib/tests'
import type { LaunchedTest } from '../lib/tests'
import type { Account } from '../lib/account'
import { firstName } from '../onboarding/steps'
import { Card, Kicker } from './Card'
import { picked, words } from './facts'

const STEPS = [
  { title: 'Pick a role', text: 'Say who you are hiring for.' },
  { title: 'Pick a test', text: 'Choose one or multiple tests made for your target role and level.' },
  { title: 'Share a link', text: 'Post it or share it to candidates. They can start right away without signing up.' },
]

/** Once a test exists: how many people took the recruiter's tests and how they scored. */
function TestsSummary({ tests }: { tests: LaunchedTest[] }) {
  const [copied, setCopied] = useState(false)
  const people = tests.reduce((n, t) => n + t.taken, 0)
  const scored = tests.filter((t) => t.average !== null && t.taken > 0)
  const weight = scored.reduce((n, t) => n + t.taken, 0)
  const average = weight ? Math.round(scored.reduce((n, t) => n + (t.average ?? 0) * t.taken, 0) / weight) : null
  const latest = [...tests].sort((x, y) => y.created_at.localeCompare(x.created_at))[0]
  const top = [...tests].sort((x, y) => y.taken - x.taken)[0]
  const stats: [string, string][] = [
    ['Tests live', String(tests.length)],
    ['Average score', average === null ? '—' : `${average}%`],
    ['Most taken', top.taken ? top.title : '—'],
  ]
  async function copy() {
    await navigator.clipboard?.writeText(`${window.location.origin}/t/${latest.slug}`).catch(() => undefined)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <section className="rounded-3xl bg-ink p-7 text-paper sm:p-9">
      <p className="text-xs font-bold uppercase tracking-wide text-paper/60">People who took your tests</p>
      <p className="mt-2 text-6xl font-extrabold leading-none tracking-tight sm:text-7xl">{people}</p>
      <p className="mt-2 text-paper/70">
        {people ? `Across ${tests.length} ${tests.length === 1 ? 'test' : 'tests'}.` : 'Nobody yet. Share your test link to get your first candidate.'}
      </p>

      <dl className="mt-7 grid grid-cols-3 gap-3 border-t border-paper/15 pt-6">
        {stats.map(([k, v]) => (
          <div key={k} className="min-w-0 rounded-2xl bg-paper/10 p-3 sm:p-4">
            <dt className="text-xs text-paper/60 sm:text-sm">{k}</dt>
            <dd className={`mt-1 truncate font-extrabold ${k === 'Most taken' ? 'text-base sm:text-lg' : 'text-xl sm:text-2xl'}`} title={v}>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 max-w-lg text-paper/75">
        Latest test: <span className="font-semibold text-paper">"{latest.title}"</span>
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-5">
        {people ? (
          <Link to="/app/candidates" className="inline-flex items-center justify-center rounded-full bg-paper px-6 py-3 font-semibold text-ink transition hover:bg-chip">See your candidates</Link>
        ) : (
          <button type="button" onClick={() => void copy()} className="inline-flex items-center justify-center rounded-full bg-paper px-6 py-3 font-semibold text-ink transition hover:bg-chip">
            {copied ? 'Link copied' : 'Copy the test link'}
          </button>
        )}
        <Link to="/app/tests" className="font-semibold text-paper/80 underline hover:text-paper">See all tests</Link>
        <Link to="/app/tests/new" className="font-semibold text-paper/80 underline hover:text-paper">Create another test</Link>
      </div>
    </section>
  )
}

export default function RecruiterHome({ account }: { account: Account }) {
  const row = account.roles.recruiter
  const tests = useLaunchedTests()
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

      {tests.data?.length ? <TestsSummary tests={tests.data} /> : (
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
      )}

      <Card title="Good to know">
        <p className="text-lg leading-snug">
          Candidates don't need an account to take your test. Share the link and they can start straight away.
        </p>
      </Card>
    </div>
  )
}

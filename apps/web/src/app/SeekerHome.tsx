import { Link } from 'react-router-dom'
import type { Account, RoleRow } from '../lib/account'
import { firstName } from '../onboarding/steps'
import { Card, Kicker } from './Card'
import { text } from './facts'
import { ProfileCard } from './StrengthCard'
import { JobRow } from '../pages/JobBoard'
import { STAGE, STAGE_NOTE, rankJobs, useMyApplications, usePublicJobs } from '../lib/jobs'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** Where your applications stand. Shown only once you have applied. */
function Applications() {
  const applied = useMyApplications().data ?? []
  if (applied.length === 0) return null
  const shown = [...applied].sort((a, b) => Number(b.stage === 'shortlisted') - Number(a.stage === 'shortlisted') || b.created_at.localeCompare(a.created_at)).slice(0, 3)
  const shortlisted = applied.filter((a) => a.stage === 'shortlisted').length
  return (
    <section aria-label="Your applications">
      <div className="mb-3 flex items-end justify-between gap-3">
        <Kicker>{shortlisted > 0 ? `Your applications · ${shortlisted} shortlisted` : 'Your applications'}</Kicker>
        <Link to="/app/jobs?tab=applied" className="font-semibold underline">See all {applied.length}</Link>
      </div>
      <ul className="space-y-3">
        {shown.map((a) => (
          <li key={a.slug}>
            <Link to={`/j/${a.slug}`} className="block rounded-3xl border border-line bg-white p-5 transition hover:border-ink">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-extrabold">{a.title}</p>
                  <p className="text-sm text-muted">{[a.company, a.location].filter(Boolean).join(' · ')} · applied {day(a.created_at)}</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${a.stage === 'shortlisted' ? 'bg-leaf-soft text-leaf' : 'bg-chip text-muted'}`}>{STAGE[a.stage]}</span>
              </div>
              <p className="mt-2 text-sm text-muted">{STAGE_NOTE[a.stage]}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Open jobs, best fit first. Jobs you already applied to are left out. */
function JobsForYou({ answers }: { answers: RoleRow }) {
  const jobs = usePublicJobs('')
  const applied = useMyApplications()
  const slugs = new Set((applied.data ?? []).map((a) => a.slug))
  const top = rankJobs(jobs.data ?? [], text(answers.answers, 'track'), text(answers.answers, 'level'), text(answers.answers, 'role')).filter((j) => !slugs.has(j.slug)).slice(0, 5)
  return (
    <section aria-label="Jobs for you">
      <div className="mb-3 flex items-end justify-between gap-3">
        <Kicker>Jobs for you</Kicker>
        <Link to="/app/jobs" className="font-semibold underline">See all jobs</Link>
      </div>
      {jobs.isLoading && <p className="text-muted">Loading…</p>}
      {!jobs.isLoading && top.length === 0 && (
        <Card><p className="text-lg text-muted">No new jobs for you right now. Check back soon. Keep your profile ready so you can apply fast.</p></Card>
      )}
      <ul className="space-y-3">{top.map((j) => <JobRow key={j.slug} j={j} />)}</ul>
    </section>
  )
}

/** One line that sends people to Practise. Practice has its own page now. */
function PractiseNudge() {
  return (
    <Card title="Practise">
      <p className="text-lg leading-snug">Sharpen your skills with practise tests. A better profile gets you seen by more recruiters.</p>
      <Link to="/app/practise" className="mt-3 inline-block font-semibold underline">Go to Practise</Link>
    </Card>
  )
}

export default function SeekerHome({ account }: { account: Account }) {
  const row = account.roles.seeker
  if (!row) return null
  const name = firstName(row.answers)
  const wantsToBeSeen = row.visible || text(row.answers, 'path') === 'seen'

  return (
    <div className="fade-up space-y-6">
      <div>
        <Kicker>Home</Kicker>
        <h1 className="mt-2 text-4xl sm:text-5xl">{name ? `Hi, ${name}` : 'Hi there'}</h1>
      </div>

      <Applications />
      <JobsForYou answers={row} />
      <ProfileCard answers={row} userId={account.userId} visible={row.visible} showStrength={wantsToBeSeen} />
      <PractiseNudge />
    </div>
  )
}

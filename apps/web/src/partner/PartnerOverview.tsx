import { useQuery } from '@tanstack/react-query'
import { PARTNER_STATS_KEY, fetchPartnerStats, useThisPartner } from '../lib/partner'
import type { PartnerStats } from '../lib/partner'
import { Stat } from '../admin/ui'
import { timeAgo } from '../admin/format'

const EVENT_TEXT: Record<string, (s: number | null) => string> = {
  recruiter_joined: () => 'A recruiter joined through you',
  test_created: () => 'A recruiter created a test',
  candidate_started: () => 'A candidate started a test',
  candidate_completed: (s) => (s === null ? 'A candidate finished a test' : `A candidate finished a test with ${s}%`),
  candidate_passed: (s) => (s === null ? 'A candidate passed' : `A candidate passed with ${s}%`),
}

/** Thirty small bars, one per day. The numbers are also written out for anyone not using the picture. */
function DayBars({ title, values, days, tone }: { title: string; values: number[]; days: string[]; tone: string }) {
  const max = Math.max(1, ...values)
  const total = values.reduce((a, b) => a + b, 0)
  return (
    <figure className="rounded-3xl border border-line bg-white p-5">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted">{total} in the last 30 days</span>
      </figcaption>
      <div className="mt-5 flex h-28 items-end gap-[3px]" role="img" aria-label={`${title}: ${total} in the last 30 days`}>
        {values.map((v, i) => (
          <span key={days[i]} title={`${days[i]}: ${v}`} className={`flex-1 rounded-t-[3px] ${v ? tone : 'bg-chip'}`} style={{ height: `${v ? Math.max(8, (v / max) * 100) : 4}%` }} />
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted"><span>30 days ago</span><span>Today</span></div>
    </figure>
  )
}

export default function PartnerOverview() {
  const p = useThisPartner()
  const { data, isLoading, error } = useQuery<PartnerStats>({ queryKey: PARTNER_STATS_KEY, queryFn: fetchPartnerStats, refetchInterval: 60_000 })

  const empty = !!data && data.recruiters + data.started + data.tests === 0
  const rate = data && data.completed ? Math.round((data.passed / data.completed) * 100) : null

  return (
    <div className="space-y-10">
      <header>
        <h1 className="text-4xl sm:text-5xl">{p.status === 'active' ? 'What you bring in' : `Welcome, ${p.name}`}</h1>
        <p className="mt-3 text-lg text-muted">
          {p.status === 'active' ? 'Recruiters and candidates who came to JobsPrep through you. Counts only, no personal details.' : 'Your numbers will show here once you are approved and recruiters start using tests.'}
        </p>
      </header>

      {error && <p role="alert" className="rounded-2xl bg-accent-soft px-5 py-4">We could not load your numbers. Refresh to try again.</p>}
      {isLoading && <p className="text-muted" role="status">Loading your numbers...</p>}

      {data && (
        <>
          <section aria-label="Totals" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Recruiters" value={data.recruiters} hint="Joined through you" />
            <Stat label="Tests created" value={data.tests} hint="By those recruiters" />
            <Stat label="Candidates" value={data.started} hint={`${data.completed} finished`} />
            <Stat label="Passed" value={data.passed} hint={rate === null ? 'No finished tests yet' : `${rate}% of finished tests`} />
          </section>

          {empty ? (
            <section className="rounded-3xl bg-chip p-7">
              <h2 className="text-2xl font-extrabold">Nothing yet, and that is normal</h2>
              <p className="mt-2 max-w-xl text-lg text-muted">
                {p.status === 'active'
                  ? 'Your first numbers appear here as soon as a recruiter on your platform sets up a test. Check Integration to finish connecting.'
                  : 'Once you are approved, check Integration to finish connecting. Then your first numbers appear here.'}
              </p>
            </section>
          ) : (
            <>
              <section className="grid gap-4 md:grid-cols-2" aria-label="Last 30 days">
                <DayBars title="Candidates per day" values={data.days.map((d) => d.candidates)} days={data.days.map((d) => d.day)} tone="bg-leaf" />
                <DayBars title="Recruiters per day" values={data.days.map((d) => d.recruiters)} days={data.days.map((d) => d.day)} tone="bg-ink" />
              </section>
              <section>
                <h2 className="mb-3 text-xl font-extrabold">Latest</h2>
                <ul className="divide-y divide-line rounded-3xl border border-line bg-white">
                  {data.recent.map((r, i) => (
                    <li key={i} className="flex items-center justify-between gap-4 px-5 py-3.5">
                      <span>{(EVENT_TEXT[r.kind] ?? (() => r.kind))(r.score)}</span>
                      <span className="shrink-0 text-sm text-muted">{timeAgo(r.created_at)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}
        </>
      )}
    </div>
  )
}

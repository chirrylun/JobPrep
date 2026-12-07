import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Card } from '../app/Card'
import { OVERVIEW_KEY, TEST_TOTALS_KEY, fetchOverview, fetchTestTotals } from '../lib/admin'
import { Pill, Stat } from './ui'
import Conversion from './Conversion'
import { ROLE_LABEL, describeEvent, timeAgo } from './format'

export default function Overview() {
  const { data, isLoading, error } = useQuery({ queryKey: OVERVIEW_KEY, queryFn: fetchOverview, refetchInterval: 60_000 })
  const totals = useQuery({ queryKey: TEST_TOTALS_KEY, queryFn: fetchTestTotals, refetchInterval: 60_000 }).data
  if (isLoading) return <p className="text-muted">Loading…</p>
  if (error || !data) return <p role="alert" className="font-semibold text-accent">Could not load the overview.</p>

  return (
    <div className="fade-up space-y-8 sm:space-y-10">
      <div className="space-y-2">
        <h1 className="text-3xl leading-[1.1] sm:text-4xl">Overview</h1>
        <p className="text-base text-muted sm:text-lg">How JobsPrep is doing right now.</p>
      </div>

      <section aria-label="People" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="People" value={data.users} hint={`${data.new_7d} new this week`} />
        <Stat label="Active this week" value={data.active_7d} hint="signed in within 7 days" />
        <Stat label="Job seekers" value={data.seekers} hint={`${data.visible} visible to recruiters`} />
        <Stat label="Recruiters" value={data.recruiters} hint={`${data.both} use both sides`} />
      </section>
      <section aria-label="Content" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="CVs approved" value={data.cvs} />
        <Stat label="Portfolio projects" value={data.portfolio_items} />
        <Stat label="Tests by recruiters" value={data.tests_created} />
        <Stat label="Published questions" value={data.questions} />
      </section>
      <section aria-label="Tests taken" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="People who took tests" value={totals?.takers ?? '…'} hint={totals ? `${totals.takers_7d} this week · members and guests` : 'members and guests'} />
        <Stat label="Times tests were taken" value={totals?.takes ?? '…'} hint={totals ? `${totals.repeats} were repeat takes · ${totals.takes_7d} this week` : 'repeat takes included'} />
        <Stat label="Guests" value={data.guests} hint={`${data.guests_7d} new this week, ${data.guest_tests} tests`} />
        <Link to="/admin/guests" className="rounded-3xl border border-line bg-white p-4 transition hover:bg-chip sm:p-5">
          <p className="text-sm font-semibold text-muted">Guest details</p>
          <p className="mt-2 text-lg font-extrabold leading-tight">See who took a test without an account</p>
        </Link>
      </section>

      <Conversion />

      <Card title="Latest activity">
        {data.recent.length === 0 ? (
          <p className="text-muted">Nothing yet. Activity shows up here as people use the app.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.recent.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                {e.guest
                  ? <Link to="/admin/guests" className="font-semibold underline-offset-2 hover:underline">{e.email}</Link>
                  : <Link to={`/admin/users/${e.user_id}`} className="font-semibold underline-offset-2 hover:underline">{e.email}</Link>}
                <span className="text-muted">{describeEvent(e.kind, e.meta)}</span>
                {e.guest ? <Pill>Guest</Pill> : e.role && <Pill>{ROLE_LABEL[e.role] ?? e.role}</Pill>}
                <span className="ml-auto text-sm text-muted">{timeAgo(e.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { Card } from '../app/Card'
import { JOBS_KEY, JOB_STATS_KEY, USER_PAGE, fetchAdminJobs, fetchJobStats } from '../lib/admin'
import { Pill, Stat } from './ui'
import { timeAgo } from './format'

/** Jobs recruiters have posted, how many ask for a test first, and how many applications came in. */
export default function JobsPage() {
  const [page, setPage] = useState(0)
  const stats = useQuery({ queryKey: JOB_STATS_KEY, queryFn: fetchJobStats, refetchInterval: 60_000 })
  const list = useQuery({ queryKey: [...JOBS_KEY, page], queryFn: () => fetchAdminJobs(page), placeholderData: (p) => p })
  const s = stats.data
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / USER_PAGE)) : 1
  return (
    <div className="fade-up space-y-5">
      <div>
        <h1 className="text-4xl leading-[1.05]">Jobs</h1>
        <p className="mt-2 text-lg text-muted">Jobs recruiters have posted and the applications they receive.</p>
      </div>

      {s && (
        <Card title="Overview">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <Stat label="Jobs posted" value={s.jobs} hint={`${s.jobs_7d} in the last 7 days · ${s.open} open`} />
            <Stat label="Posted with a test" value={s.with_test} hint={`${s.direct} let people apply directly`} />
            <Stat label="Recruiters posting" value={s.recruiters} />
            <Stat label="Applications" value={s.applications} hint={`${s.applications_7d} in the last 7 days`} />
            <Stat label="With a test first" value={s.applications_with_test} hint="applicants who passed the job's test" />
            <Stat label="Applied directly" value={s.applications_direct} />
            <Stat label="Shortlisted" value={s.shortlisted} />
          </div>
        </Card>
      )}

      {list.isLoading && <p className="text-muted">Loading…</p>}
      {list.error && <p role="alert" className="font-semibold text-accent">Could not load jobs.</p>}
      {list.data && list.data.rows.length === 0 && <Card><p className="text-muted">No jobs posted yet.</p></Card>}

      <ul className={`space-y-3 ${list.isFetching ? 'opacity-60' : ''}`}>
        {list.data?.rows.map((j) => (
          <li key={j.id} className="rounded-3xl border border-line bg-white p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{j.title}</span>
              <Pill tone={j.status === 'open' ? 'good' : 'plain'}>{j.status === 'open' ? 'Open' : 'Closed'}</Pill>
              <Pill>{j.guarded ? 'Test first' : 'Apply directly'}</Pill>
              <span className="ml-auto text-sm text-muted">{timeAgo(j.created_at)}</span>
            </div>
            <p className="mt-1 text-sm text-muted">
              {[j.company, j.location].filter(Boolean).join(' · ')} · <Link to={`/admin/users/${j.owner_id}`} className="underline">{j.owner || 'recruiter'}</Link>
            </p>
            <p className="mt-1 text-sm">
              {j.applications} application{j.applications === 1 ? '' : 's'}{j.shortlisted > 0 && ` · ${j.shortlisted} shortlisted`}
              {j.guarded && ` · test: ${j.test_title ?? 'removed'}`}
            </p>
          </li>
        ))}
      </ul>

      {pages > 1 && (
        <div className="flex items-center gap-3">
          <Button variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="text-sm text-muted">Page {page + 1} of {pages}</span>
          <Button variant="ghost" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </div>
  )
}

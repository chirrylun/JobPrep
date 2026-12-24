import { useState } from "react"
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ButtonLink } from '../components/Button'
import { useMyApplicants, useMyJobs } from '../lib/jobs'
import { UNREAD_KEY, fetchUnread } from '../lib/inbox'
import type { Account } from '../lib/account'
import { firstName } from '../onboarding/steps'
import { Card, Kicker } from './Card'

const WEEK = 7 * 86_400_000

function Tile({ n, label, to }: { n: number; label: string; to: string }) {
  return (
    <Link to={to} className="rounded-3xl border border-line bg-white p-5 transition hover:border-ink">
      <p className="text-4xl font-extrabold leading-none">{n}</p>
      <p className="mt-2 text-sm font-semibold text-muted">{label}</p>
    </Link>
  )
}

type Item = { key: string; text: string; to: string; action: string }

/** Home: four numbers you can tap, then what needs you next. No test results here. */
export default function RecruiterHome({ account }: { account: Account }) {
  const row = account.roles.recruiter
  const jobs = useMyJobs()
  const pipe = useMyApplicants('', 'new')
  const unread = useQuery({ queryKey: [...UNREAD_KEY, 'home'], queryFn: () => fetchUnread('recruiter') })
  const [now] = useState(() => Date.now())
  if (!row) return null
  const name = firstName(row.answers)
  const list = jobs.data ?? []
  const open = list.filter((j) => j.status === 'open')
  const fresh = pipe.data?.counts.new ?? 0
  const short = pipe.data?.counts.shortlisted ?? 0
  const loading = jobs.isLoading || pipe.isLoading

  // Rows come best fit first, so the first names for each job are its top fits.
  const top = new Map<string, string[]>()
  pipe.data?.rows.forEach((r) => top.set(r.job_id, [...(top.get(r.job_id) ?? []), r.name]))

  const attention: Item[] = []
  open.filter((j) => j.new_applicants > 0).forEach((j) => {
    const names = (top.get(j.id) ?? []).slice(0, 2)
    attention.push({
      key: `n${j.id}`, to: '/app/candidates', action: 'Review',
      text: `${j.title}: ${j.new_applicants} new ${j.new_applicants === 1 ? 'applicant' : 'applicants'}${names.length ? `, best fit ${names.join(' and ')}` : ''}`,
    })
  })
  open.filter((j) => j.applicants === 0 && now - Date.parse(j.created_at) > WEEK).forEach((j) =>
    attention.push({ key: `q${j.id}`, text: `${j.title} has no applicants after a week`, to: `/app/discover?job=${j.id}`, action: 'See suggested people' }))

  const DAY = 86_400_000
  open.filter((j) => j.closes_on && Date.parse(j.closes_on) + DAY - now <= 3 * DAY).forEach((j) => {
    const left = Math.ceil((Date.parse(j.closes_on!) + DAY - now) / DAY)
    attention.push({ key: `c${j.id}`, text: `${j.title} closes ${left <= 1 ? 'today' : `in ${left} days`}`, to: `/app/jobs/${j.id}`, action: 'Open' })
  })

  return (
    <div className="fade-up space-y-5">
      <div>
        <Kicker>Home</Kicker>
        <h1 className="mt-2 text-4xl sm:text-5xl">{name ? `Hi, ${name}` : 'Hi there'}</h1>
      </div>

      {list.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile n={open.length} label="Open jobs" to="/app/jobs" />
          <Tile n={fresh} label="New applicants" to="/app/candidates" />
          <Tile n={short} label="Shortlisted, waiting" to="/app/candidates" />
          <Tile n={unread.data ?? 0} label="Unread messages" to="/app/inbox" />
        </div>
      )}

      <Card title="Needs attention">
        {loading ? <p className="text-muted">Loading…</p> : list.length === 0 ? (
          <div className="space-y-3"><p className="text-lg text-muted">Post your first job to start getting applicants.</p><ButtonLink to="/app/jobs/new">Post a job</ButtonLink></div>
        ) : attention.length === 0 ? (
          <p className="text-lg text-muted">You are all caught up.</p>
        ) : (
          <ul className="divide-y divide-line">
            {attention.map((t) => (
              <li key={t.key} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <p className="min-w-0 text-lg leading-snug">{t.text}</p>
                <Link to={t.to} className="shrink-0 rounded-full border border-line px-4 py-2 text-sm font-semibold hover:border-ink">{t.action}</Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

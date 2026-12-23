import { Link } from 'react-router-dom'
import { ButtonLink } from '../components/Button'
import { useMyApplicants, useMyJobs } from '../lib/jobs'
import type { Account } from '../lib/account'
import { firstName } from '../onboarding/steps'
import { Card, Kicker } from './Card'

type Todo = { key: string; text: string; to: string; action: string }

/** Home is a short to-do list: what needs the recruiter next. */
export default function RecruiterHome({ account }: { account: Account }) {
  const row = account.roles.recruiter
  const jobs = useMyJobs()
  const pipe = useMyApplicants('', 'new')
  if (!row) return null
  const name = firstName(row.answers)
  const list = jobs.data ?? []
  const open = list.filter((j) => j.status === 'open')
  const fresh = pipe.data?.counts.new ?? 0
  const short = pipe.data?.counts.shortlisted ?? 0
  const quiet = open.filter((j) => j.applicants === 0)
  const loading = jobs.isLoading || pipe.isLoading

  const todo: Todo[] = []
  if (list.length === 0) todo.push({ key: 'post', text: 'Post your first job', to: '/app/jobs/new', action: 'Post a job' })
  if (fresh > 0) todo.push({ key: 'new', text: `${fresh} new ${fresh === 1 ? 'applicant' : 'applicants'} to review`, to: '/app/candidates', action: 'Review' })
  if (short > 0) todo.push({ key: 'short', text: `${short} shortlisted ${short === 1 ? 'person' : 'people'} to contact`, to: '/app/candidates', action: 'Contact' })
  quiet.forEach((j) => todo.push({ key: `q${j.id}`, text: `${j.title} has no applicants yet. Share its link.`, to: '/app/jobs', action: 'Get link' }))
  if (open.length > 0) todo.push({ key: 'discover', text: 'Find people for your open jobs', to: '/app/discover', action: 'Discover' })

  return (
    <div className="fade-up space-y-5">
      <div>
        <Kicker>Home</Kicker>
        <h1 className="mt-2 text-4xl sm:text-5xl">{name ? `Hi, ${name}` : 'Hi there'}</h1>
      </div>

      <Card title="To do">
        {loading ? <p className="text-muted">Loading…</p> : todo.length === 0 ? (
          <p className="text-lg text-muted">You are all caught up.</p>
        ) : (
          <ul className="divide-y divide-line">
            {todo.map((t) => (
              <li key={t.key} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <p className="min-w-0 text-lg leading-snug">{t.text}</p>
                <Link to={t.to} className="shrink-0 rounded-full border border-line px-4 py-2 text-sm font-semibold hover:border-ink">{t.action}</Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {list.length === 0 && !loading && (
        <ButtonLink to="/app/jobs/new">Post a job</ButtonLink>
      )}
    </div>
  )
}

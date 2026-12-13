import { useState } from 'react'
import { Link } from 'react-router-dom'
import SiteHeader from '../components/SiteHeader'
import SiteFooter from '../components/SiteFooter'
import { JOB_LEVEL, JOB_TYPE, WORK_MODE, labelOf, usePublicJobs } from '../lib/jobs'
import type { JobCard } from '../lib/jobs'

const ago = (iso: string) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 30 ? `${d} days ago` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function JobRow({ j, applied = false }: { j: JobCard; applied?: boolean }) {
  return (
    <li>
      <Link to={`/j/${j.slug}`} className="block rounded-3xl border border-line bg-white p-6 transition hover:border-ink">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-2xl font-extrabold leading-tight">{j.title}</h2>
            <p className="mt-1 font-semibold text-muted">{j.company}{j.location && ` · ${j.location}`}</p>
          </div>
          <span className="text-sm text-muted">{ago(j.created_at)}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
          {[labelOf(WORK_MODE, j.work_mode), labelOf(JOB_TYPE, j.job_type), labelOf(JOB_LEVEL, j.level)].map((c) => <span key={c} className="rounded-full bg-chip px-3 py-1">{c}</span>)}
          {j.guarded && <span className="rounded-full bg-leaf-soft px-3 py-1 text-leaf">Take a test to apply</span>}
          {applied && <span className="rounded-full bg-ink px-3 py-1 text-paper">You applied</span>}
        </div>
        {j.salary && <p className="mt-3 text-sm font-semibold">{j.salary}</p>}
      </Link>
    </li>
  )
}

/** Open jobs, for anyone. */
export default function JobBoard() {
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const jobs = usePublicJobs(term)
  return (
    <div className="min-h-screen">
      <SiteHeader ctaTo="/start?path=prepare" ctaLabel="Create free account" />
      <main className="mx-auto max-w-3xl px-5 pb-20 pt-8">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">Jobs</p>
        <h1 className="mt-1 text-4xl leading-tight sm:text-5xl">Open jobs</h1>
        <p className="mt-2 text-lg text-muted">Some jobs ask you to pass a short test first. That way your skills get seen before your CV.</p>
        <form role="search" className="mt-6 flex gap-2" onSubmit={(e) => { e.preventDefault(); setTerm(q.trim()) }}>
          <input aria-label="Search jobs" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Job title, company or place"
            className="min-w-0 flex-1 rounded-2xl border border-line bg-white px-4 py-3.5 text-lg outline-none focus:border-ink" />
          <button type="submit" className="rounded-full bg-ink px-6 py-3 font-semibold text-paper">Search</button>
        </form>
        {jobs.isLoading && <p className="mt-6 text-muted">Loading…</p>}
        {jobs.data?.length === 0 && (
          <p className="mt-8 rounded-3xl border border-line bg-white p-6 text-lg text-muted">
            {term ? 'No jobs match that search.' : 'No jobs are open right now. Check back soon.'}
          </p>
        )}
        <ul className="mt-6 space-y-3">{jobs.data?.map((j) => <JobRow key={j.slug} j={j} />)}</ul>
        <p className="mt-10 text-muted">Hiring? <Link to="/start?path=hire" className="font-semibold text-ink underline">Post a job, free</Link>.</p>
      </main>
      <SiteFooter />
    </div>
  )
}

import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useAccount } from '../lib/useAccount'
import { Card } from './Card'
import {
  JOB_TYPE, MY_JOBS_KEY, WORK_MODE, deleteJob, jobLink, labelOf, setApplicationStage, setJobStatus, useApplicants, useMyJobs,
} from '../lib/jobs'
import type { Stage } from '../lib/jobs'

const Head = ({ title, text }: { title: string; text?: string }) => (
  <div>
    <p className="text-xs font-bold uppercase tracking-wide text-muted">Jobs</p>
    <h1 className="mt-1 text-4xl leading-tight sm:text-5xl">{title}</h1>
    {text && <p className="mt-2 text-lg text-muted">{text}</p>}
  </div>
)

const STAGE: Record<Stage, string> = { new: 'New', shortlisted: 'Shortlisted', rejected: 'Not a fit' }
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

export function JobsPage() {
  const account = useAccount()
  const { data, isLoading } = useMyJobs()
  if (account && account.active !== 'recruiter') return <Navigate to="/app" replace />
  return (
    <div className="space-y-6 fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Head title="Your jobs" text="Post a job, ask applicants to pass a test first, and see who gets through." />
        <Link to="/app/jobs/new" className="rounded-full bg-ink px-6 py-3 font-semibold text-paper">Post a job</Link>
      </div>
      {isLoading && <p className="text-muted">Loading…</p>}
      {data?.length === 0 && (
        <Card>
          <p className="text-lg font-semibold">No jobs yet.</p>
          <p className="mt-1 text-muted">Post your first job in about two minutes. Choose a test for applicants to pass, or let anyone apply.</p>
          <Link to="/app/jobs/new" className="mt-4 inline-block font-semibold underline">Post a job</Link>
        </Card>
      )}
      <ul className="space-y-3">
        {data?.map((j) => (
          <li key={j.id}>
            <Link to={`/app/jobs/${j.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-3xl border border-line bg-white p-5 transition hover:border-ink">
              <div className="min-w-0 flex-1 basis-full sm:basis-0">
                <p className="truncate text-xl font-extrabold">{j.title}</p>
                <p className="text-sm text-muted">
                  {[j.company, j.location, labelOf(WORK_MODE, j.work_mode), labelOf(JOB_TYPE, j.job_type)].filter(Boolean).join(' · ')}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {j.guarded ? `Test first: ${j.test_title ?? 'test removed'}${j.pass_mark != null ? ` · pass mark ${j.pass_mark}%` : ''}` : 'Apply directly'}
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${j.status === 'open' ? 'bg-leaf-soft text-leaf' : 'bg-chip text-muted'}`}>{j.status === 'open' ? 'Open' : 'Closed'}</span>
              <span className="text-right">
                <span className="block text-2xl font-extrabold leading-none">{j.applicants}</span>
                <span className="text-xs text-muted">{j.new_applicants > 0 ? `${j.new_applicants} new` : 'applicants'}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function JobDetailPage() {
  const { id = '' } = useParams()
  const created = Boolean((useLocation().state as { created?: boolean } | null)?.created)
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { data, isLoading, error } = useApplicants(id)
  const [copied, setCopied] = useState(false)
  const [err, setErr] = useState('')

  async function refresh() {
    await Promise.all([qc.invalidateQueries({ queryKey: ['jobs', 'applicants', id] }), qc.invalidateQueries({ queryKey: MY_JOBS_KEY })])
  }
  async function act(fn: () => Promise<void>) {
    setErr('')
    try { await fn(); await refresh() } catch { setErr('That did not work. Try again.') }
  }
  if (error) return <div className="space-y-4"><Link to="/app/jobs" className="font-medium text-muted hover:text-ink">← Your jobs</Link><p className="text-lg text-muted">We could not find that job.</p></div>
  if (isLoading || !data) return <p className="text-muted">Loading…</p>
  const { job, rows } = data
  const link = jobLink(job.slug)

  return (
    <div className="space-y-6 fade-up">
      <Link to="/app/jobs" className="inline-block pb-3 font-medium text-muted hover:text-ink">← Your jobs</Link>
      <Head title={job.title} text={job.guarded ? `Applicants take "${job.test_title ?? 'the test'}" first. Pass mark ${job.pass_mark ?? 0}%.` : 'Anyone can apply directly.'} />
      {created && <p role="status" className="rounded-2xl bg-leaf-soft p-4 font-semibold text-leaf">Your job is live. Copy the link below and share it.</p>}
      <Card title="Share this job">
        <div className="flex flex-wrap items-center gap-3">
          <code className="min-w-0 flex-1 truncate rounded-xl bg-chip px-3 py-2.5 text-sm">{link}</code>
          <Button onClick={() => { void navigator.clipboard?.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800) }}>{copied ? 'Copied' : 'Copy link'}</Button>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="ghost" onClick={() => void act(() => setJobStatus(job.id, job.status === 'open' ? 'closed' : 'open'))}>{job.status === 'open' ? 'Close applications' : 'Reopen applications'}</Button>
          <Button variant="ghost" onClick={() => {
            if (!window.confirm(`Delete "${job.title}"? The link will stop working and ${rows.length} application${rows.length === 1 ? '' : 's'} will be lost.`)) return
            void act(async () => { await deleteJob(job.id); await qc.invalidateQueries({ queryKey: MY_JOBS_KEY }); navigate('/app/jobs') })
          }}>Delete job</Button>
        </div>
        {err && <p role="alert" className="mt-3 font-semibold text-accent">{err}</p>}
      </Card>

      <h2 className="text-2xl">{rows.length} {rows.length === 1 ? 'applicant' : 'applicants'}</h2>
      {rows.length === 0 && <Card><p className="text-lg text-muted">No one has applied yet. Share the link above.</p></Card>}
      <ol className="space-y-3">
        {rows.map((a) => (
          <li key={a.id} className={`rounded-3xl border bg-white p-5 ${a.stage === 'rejected' ? 'border-line opacity-60' : 'border-line'}`}>
            <div className="flex flex-wrap items-start gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-lg font-extrabold">{a.name} <span className="ml-1 rounded-full bg-chip px-2.5 py-0.5 text-xs font-bold text-muted">{STAGE[a.stage]}</span></p>
                <a href={`mailto:${a.email}`} className="text-sm text-muted underline">{a.email}</a>
                {a.phone && <p className="text-sm text-muted">{a.phone}</p>}
                {a.link && /^https?:\/\//i.test(a.link) && <a href={a.link} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-semibold underline">{a.link}</a>}
                {a.note && <p className="mt-2 whitespace-pre-line text-sm">{a.note}</p>}
                <p className="mt-1 text-xs text-muted">Applied {day(a.created_at)}</p>
              </div>
              {job.guarded && <div className="text-right"><p className="text-3xl font-extrabold leading-none">{a.percent ?? 0}%</p><p className="text-xs text-muted">test score</p></div>}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {(['shortlisted', 'rejected', 'new'] as Stage[]).filter((s) => s !== a.stage).map((s) => (
                <button key={s} type="button" onClick={() => void act(() => setApplicationStage(a.id, s))}
                  className="rounded-full border border-line px-4 py-1.5 text-sm font-semibold hover:border-ink">
                  {s === 'shortlisted' ? 'Shortlist' : s === 'rejected' ? 'Not a fit' : 'Move back to new'}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

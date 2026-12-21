import { useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useAccount } from '../lib/useAccount'
import { Card } from './Card'
import { JobRow } from '../pages/JobBoard'
import { text } from './facts'
import {
  JOB_TYPE, MY_JOBS_KEY, WORK_MODE, deleteJob, jobLink, labelOf, rankJobs, setApplicationStage, setJobStatus, useApplicants, useMyApplications, useMyJobs, usePublicJobs,
} from '../lib/jobs'
import type { Stage } from '../lib/jobs'
import { clearDraft, setJobFlow, setJobTest, startTestChange } from '../lib/jobs'
import { useLaunchedTests } from '../lib/tests'
import { BandChip, ScoreDetail } from '../components/RoleScore'

const Head = ({ title, text }: { title: string; text?: string }) => (
  <div>
    <p className="text-xs font-bold uppercase tracking-wide text-muted">Jobs</p>
    <h1 className="mt-1 text-4xl leading-tight sm:text-5xl">{title}</h1>
    {text && <p className="mt-2 text-lg text-muted">{text}</p>}
  </div>
)

const STAGE: Record<Stage, string> = { new: 'New', shortlisted: 'Shortlisted', rejected: 'Not a fit' }
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

const STAGE_NOTE: Record<Stage, string> = {
  new: 'Sent. The recruiter has not looked yet.', shortlisted: 'Shortlisted. They may contact you.', rejected: 'Not moving forward this time.',
}

/** Job seekers: open jobs, best fit first, and the jobs they applied to. */
function SeekerJobs({ track, level }: { track: string; level: string }) {
  const [tab, setTab] = useState<'open' | 'applied'>('open')
  const [q, setQ] = useState('')
  const jobs = usePublicJobs(q.trim())
  const applied = useMyApplications()
  const appliedSlugs = new Set((applied.data ?? []).map((a) => a.slug))
  const ranked = rankJobs(jobs.data ?? [], track, level)
  const tabBtn = (id: 'open' | 'applied', label: string) => (
    <button type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
      className={`rounded-full px-5 py-2.5 font-semibold transition ${tab === id ? 'bg-ink text-paper' : 'bg-chip text-ink hover:bg-chip-active'}`}>{label}</button>
  )
  return (
    <div className="space-y-6 fade-up">
      <Head title="Jobs" text="Some jobs ask you to pass a short test first. That way your skills are seen before your CV." />
      <div role="tablist" aria-label="Jobs" className="flex gap-2">
        {tabBtn('open', 'Open jobs')}
        {tabBtn('applied', `My applications${applied.data?.length ? ` (${applied.data.length})` : ''}`)}
      </div>

      {tab === 'open' && (
        <>
          <input aria-label="Search jobs" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by job title, company or place"
            className="block w-full rounded-2xl border border-line bg-white px-4 py-3.5 text-lg outline-none focus:border-ink" />
          {jobs.isLoading && <p className="text-muted">Loading…</p>}
          {jobs.data?.length === 0 && <Card><p className="text-lg text-muted">{q ? 'No jobs match that search.' : 'No jobs are open right now. Check back soon.'}</p></Card>}
          <ul className="space-y-3">
            {ranked.map((j) => (
              <JobRow key={j.slug} j={j} applied={appliedSlugs.has(j.slug)} />
            ))}
          </ul>
        </>
      )}

      {tab === 'applied' && (
        <>
          {applied.isLoading && <p className="text-muted">Loading…</p>}
          {applied.data?.length === 0 && (
            <Card><p className="text-lg font-semibold">You have not applied yet.</p>
              <button type="button" onClick={() => setTab('open')} className="mt-2 font-semibold underline">See open jobs</button></Card>
          )}
          <ul className="space-y-3">
            {applied.data?.map((a) => (
              <li key={a.slug}>
                <Link to={`/j/${a.slug}`} className="block rounded-3xl border border-line bg-white p-5 transition hover:border-ink">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xl font-extrabold">{a.title}</p>
                      <p className="text-sm text-muted">{[a.company, a.location].filter(Boolean).join(' · ')} · applied {day(a.created_at)}</p>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${a.stage === 'shortlisted' ? 'bg-leaf-soft text-leaf' : 'bg-chip text-muted'}`}>{STAGE[a.stage]}</span>
                  </div>
                  <p className="mt-2 text-sm text-muted">{STAGE_NOTE[a.stage]}{a.guarded && a.percent != null && ` Your test score: ${a.percent}%.`}</p>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

export function JobsPage() {
  const account = useAccount()
  const { data, isLoading } = useMyJobs()
  if (account && account.active !== 'recruiter') {
    const a = account.roles.seeker?.answers ?? {}
    return <SeekerJobs track={text(a, 'track')} level={text(a, 'level')} />
  }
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

type JobTestInfo = { id: string; title: string; guarded: boolean; test_title: string | null; pass_mark: number | null }

/** Swap the test on a live job, or take it off so anyone can apply. People who already applied keep their result. */
function ChangeTest({ job, applicants, onDone }: { job: JobTestInfo; applicants: number; onDone: () => Promise<void> }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const tests = useLaunchedTests()
  const fromPicker = params.get('test')
  const [open, setOpen] = useState(Boolean(fromPicker))
  const [pick, setPick] = useState<string | 'none' | null>(fromPicker)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const list = tests.data ?? []

  function leave(to: string) { startTestChange(job.id, job.title); navigate(to) }
  async function save() {
    if (pick === null) return
    setBusy(true); setErr('')
    try {
      await setJobTest(job.id, pick === 'none' ? null : pick)
      clearDraft(); setJobFlow(false); setParams({}, { replace: true }); setOpen(false); await onDone()
    } catch { setErr('Could not change the test. Try again.') }
    setBusy(false)
  }
  return (
    <Card title="Test for this job">
      <p className="text-muted">{job.guarded ? `Applicants take "${job.test_title ?? 'the test'}" first. Pass mark ${job.pass_mark ?? 0}%.` : 'No test. Anyone can apply directly.'}</p>
      {!open && <div className="mt-4"><Button variant="ghost" onClick={() => setOpen(true)}>{job.guarded ? 'Change test' : 'Add a test'}</Button></div>}
      {open && (
        <div className="mt-4 space-y-3">
          {applicants > 0 && <p className="rounded-2xl bg-chip p-3 text-sm text-muted">{applicants} {applicants === 1 ? 'person has' : 'people have'} already applied. They keep their application and score. Only new applicants will take the new test.</p>}
          <ul className="space-y-2">
            {list.map((t) => (
              <li key={t.id}><label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-line p-3 has-[:checked]:border-ink">
                <input type="radio" name="job-test" checked={pick === t.id} onChange={() => setPick(t.id)} />
                <span className="min-w-0 flex-1"><span className="font-semibold">{t.title}</span>{t.id === fromPicker && <span className="ml-2 text-xs font-bold text-leaf">Just made</span>}</span>
              </label></li>
            ))}
            <li><label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-line p-3 has-[:checked]:border-ink">
              <input type="radio" name="job-test" checked={pick === 'none'} onChange={() => setPick('none')} />
              <span className="font-semibold">No test, anyone can apply</span>
            </label></li>
          </ul>
          <div className="flex flex-wrap items-center gap-4">
            <button type="button" className="font-semibold underline" onClick={() => leave('/app/tests/pick')}>Pick one of ours</button>
            <button type="button" className="font-semibold underline" onClick={() => leave('/app/tests/new')}>Build a new test</button>
          </div>
          {err && <p role="alert" className="font-semibold text-accent">{err}</p>}
          <div className="flex gap-3">
            <Button onClick={() => void save()} disabled={busy || pick === null}>{busy ? 'Saving…' : 'Save'}</Button>
            <Button variant="ghost" onClick={() => { clearDraft(); setJobFlow(false); setParams({}, { replace: true }); setOpen(false) }}>Cancel</Button>
          </div>
        </div>
      )}
    </Card>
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

      <ChangeTest job={job} applicants={rows.length} onDone={refresh} />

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
              {job.guarded && <div className="text-right"><p className="text-3xl font-extrabold leading-none">{a.percent ?? 0}%</p><p className="mt-1 text-xs text-muted">{a.result ? <BandChip band={a.result.band} /> : 'test score'}</p></div>}
            </div>
            {a.result && <ScoreDetail result={a.result} />}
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

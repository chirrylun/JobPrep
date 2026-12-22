import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import SiteHeader from '../components/SiteHeader'
import SiteFooter from '../components/SiteFooter'
import { Button } from '../components/Button'
import { ensureSession } from '../lib/guest'
import { JOB_LEVEL, JOB_TYPE, WORK_MODE, JobError, applyToJob, forgetJob, labelOf, rememberJob, usePublicJob } from '../lib/jobs'
import type { JobDetail } from '../lib/jobs'

const field = 'block w-full rounded-2xl border border-line bg-white px-4 py-3.5 text-lg outline-none focus:border-ink'

function ApplyForm({ job }: { job: JobDetail }) {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [link, setLink] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    try {
      await ensureSession()
      await applyToJob(job.slug, { name, email, phone, link, note })
      forgetJob()
      await qc.invalidateQueries({ queryKey: ['jobs', 'job', job.slug] })
    } catch (err) {
      setError(err instanceof JobError ? err.message : 'Could not send your application. Please try again.'); setBusy(false)
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <div><label htmlFor="ap-name" className="mb-1.5 block text-sm font-semibold">Your name</label>
        <input id="ap-name" required autoComplete="name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={field} /></div>
      <div><label htmlFor="ap-email" className="mb-1.5 block text-sm font-semibold">Email</label>
        <input id="ap-email" type="email" required autoComplete="email" value={email} maxLength={120} onChange={(e) => setEmail(e.target.value)} className={field} /></div>
      <div><label htmlFor="ap-phone" className="mb-1.5 block text-sm font-semibold">Phone <span className="font-normal text-muted">(optional)</span></label>
        <input id="ap-phone" type="tel" autoComplete="tel" value={phone} maxLength={30} onChange={(e) => setPhone(e.target.value)} className={field} /></div>
      <div><label htmlFor="ap-link" className="mb-1.5 block text-sm font-semibold">Link to your CV, portfolio or LinkedIn <span className="font-normal text-muted">(optional)</span></label>
        <input id="ap-link" type="url" inputMode="url" value={link} maxLength={300} onChange={(e) => setLink(e.target.value)} placeholder="https://" className={field} /></div>
      <div><label htmlFor="ap-note" className="mb-1.5 block text-sm font-semibold">A short note <span className="font-normal text-muted">(optional)</span></label>
        <textarea id="ap-note" rows={4} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} className={field} /></div>
      {error && <p role="alert" className="font-semibold text-accent">{error}</p>}
      <Button type="submit" disabled={busy || !name.trim() || !email.trim()}>{busy ? 'Sending…' : 'Send my application'}</Button>
    </form>
  )
}

function Apply({ job }: { job: JobDetail }) {
  const navigate = useNavigate()
  const t = job.test
  if (job.own) return <p className="text-muted">This is your job. <Link to="/app/jobs" className="font-semibold text-ink underline">See your applicants</Link>.</p>
  if (job.applied) return <p role="status" className="rounded-2xl bg-leaf-soft p-4 font-semibold text-leaf">You have applied. The recruiter will contact you if you are a good fit.</p>
  if (job.status === 'closed') return <p className="text-lg text-muted">This job is no longer taking applications.</p>
  if (!t) return <><h2 className="mb-4 text-2xl">Apply for this job</h2><ApplyForm job={job} /></>

  const passed = t.best?.passed === true
  const used = t.attempts_used >= t.max_attempts
  if (passed) return (
    <>
      <p role="status" className="mb-5 rounded-2xl bg-leaf-soft p-4 font-semibold text-leaf">You passed the test with {t.best?.percent ?? 0}%. You can apply now.</p>
      <h2 className="mb-4 text-2xl">Apply for this job</h2>
      <ApplyForm job={job} />
    </>
  )
  return (
    <div>
      <h2 className="text-2xl">Take a short test to apply</h2>
      <p className="mt-2 text-muted">{job.company} asks everyone to pass this test first, so your skills are seen before your CV.</p>
      <ul className="mt-4 space-y-1 text-lg">
        {t.questions === 0
          ? <li>A short hands-on test: you make a few decisions, one at a time</li>
          : <>
              <li><span className="font-semibold">{t.questions}</span> questions</li>
              <li>{t.duration_minutes ? <><span className="font-semibold">{t.duration_minutes}</span> minutes</> : 'No time limit'}</li>
            </>}
        {t.pass_mark > 0 && <li>Pass mark <span className="font-semibold">{t.pass_mark}%</span></li>}
      </ul>
      {t.best && t.pass_mark > 0 && <p className="mt-4 rounded-2xl bg-chip p-4 font-semibold">Your last score was {t.best.percent ?? 0}%. You need {t.pass_mark}%.</p>}
      {used
        ? <p className="mt-4 font-semibold text-accent">You have used all your attempts on this test.</p>
        : <Button className="mt-5" onClick={() => { rememberJob(job.slug); navigate(`/t/${t.slug}`) }}>{t.best ? 'Try again' : 'Take the test'}</Button>}
      <p className="mt-3 text-sm text-muted">You do not need an account. When you pass, you come back here to apply.</p>
    </div>
  )
}

/** One job, with how to apply. */
export default function JobPage() {
  const { slug = '' } = useParams()
  const { data: job, isLoading } = usePublicJob(slug)
  // A real title for the browser tab and for search results and shared links.
  useEffect(() => {
    if (!job) return
    const before = document.title
    document.title = `${job.title} at ${job.company} | JobsPrep`
    return () => { document.title = before }
  }, [job])
  return (
    <div className="min-h-screen">
      <SiteHeader ctaTo="/start?path=prepare" ctaLabel="Create free account" />
      <main className="mx-auto max-w-3xl px-5 pb-20 pt-6">
        <Link to="/jobs" className="inline-block pb-3 font-medium text-muted hover:text-ink">← All jobs</Link>
        {isLoading && <p className="text-muted">Loading…</p>}
        {!isLoading && !job && <p className="text-lg text-muted">We could not find that job. It may have been removed.</p>}
        {job && (
          <article>
            <h1 className="text-4xl leading-tight sm:text-5xl">{job.title}</h1>
            <p className="mt-2 text-xl font-semibold text-muted">{job.company}{job.location && ` · ${job.location}`}</p>
            <div className="mt-4 flex flex-wrap gap-2 text-sm font-semibold">
              {[labelOf(WORK_MODE, job.work_mode), labelOf(JOB_TYPE, job.job_type), labelOf(JOB_LEVEL, job.level)].map((c) => <span key={c} className="rounded-full bg-chip px-3.5 py-1.5">{c}</span>)}
              {job.salary && <span className="rounded-full bg-chip px-3.5 py-1.5">{job.salary}</span>}
            </div>
            <div className="mt-8 whitespace-pre-line text-lg leading-relaxed">{job.description}</div>
            <section aria-label="Apply" className="mt-10 rounded-3xl border border-line bg-white p-6 sm:p-8"><Apply job={job} /></section>
          </article>
        )}
      </main>
      <SiteFooter />
    </div>
  )
}

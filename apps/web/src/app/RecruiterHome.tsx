import { Link } from 'react-router-dom'
import { ButtonLink } from '../components/Button'
import { useMyJobs } from '../lib/jobs'
import type { Account } from '../lib/account'
import { firstName } from '../onboarding/steps'
import { Card, Kicker } from './Card'

const STEPS = [
  { title: 'Post the job', text: 'Add the role, company and what you need.' },
  { title: 'Pick the role', text: 'We attach the test for it. Applicants do real tasks from the job.' },
  { title: 'Share the link', text: 'Send the job link. Applicants appear ranked, best first.' },
]

export default function RecruiterHome({ account }: { account: Account }) {
  const row = account.roles.recruiter
  const jobs = useMyJobs()
  if (!row) return null
  const name = firstName(row.answers)
  const list = jobs.data ?? []
  const applicants = list.reduce((n, j) => n + j.applicants, 0)
  const fresh = list.reduce((n, j) => n + j.new_applicants, 0)
  const live = list.filter((j) => j.status === 'open').length

  return (
    <div className="fade-up space-y-5">
      <div>
        <Kicker>Home</Kicker>
        <h1 className="mt-2 text-4xl sm:text-5xl">{name ? `Hi, ${name}` : 'Hi there'}</h1>
      </div>

      {list.length > 0 ? (
        <section className="rounded-3xl bg-ink p-7 text-paper sm:p-9">
          <p className="text-xs font-bold uppercase tracking-wide text-paper/60">Applicants across your jobs</p>
          <p className="mt-2 text-6xl font-extrabold leading-none tracking-tight sm:text-7xl">{applicants}</p>
          <p className="mt-2 text-paper/70">{fresh ? `${fresh} new since you last looked.` : applicants ? 'Nothing new right now.' : 'Nobody yet. Share a job link to get your first applicant.'}</p>
          <p className="mt-4 text-paper/75">{live} {live === 1 ? 'job' : 'jobs'} open</p>
          <div className="mt-6 flex flex-wrap items-center gap-5">
            <ButtonLink to="/app/jobs" className="!bg-paper !text-ink hover:!bg-chip">See your jobs</ButtonLink>
            <Link to="/app/jobs/new" className="font-semibold text-paper/80 underline hover:text-paper">Post another job</Link>
          </div>
        </section>
      ) : (
        <section className="rounded-3xl bg-ink p-7 text-paper sm:p-9">
          <p className="text-xs font-bold uppercase tracking-wide text-paper/60">Your next step</p>
          <h2 className="mt-3 text-3xl leading-[1.05] sm:text-4xl">Post your first job</h2>
          <p className="mt-3 max-w-md text-lg text-paper/75">Pick the role and we protect the job with a test made for it.</p>
          <ol className="mt-6 grid gap-3 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-2xl bg-paper/10 p-4">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-paper text-sm font-bold text-ink" aria-hidden="true">{i + 1}</span>
                <p className="mt-3 font-semibold">{s.title}</p>
                <p className="mt-1 text-sm text-paper/70">{s.text}</p>
              </li>
            ))}
          </ol>
          <ButtonLink to="/app/jobs/new" className="mt-6 !bg-paper !text-ink hover:!bg-chip">Post a job</ButtonLink>
        </section>
      )}

      <Card title="Good to know">
        <p className="text-lg leading-snug">Applicants do not need an account. They open your job link, take the test and apply.</p>
      </Card>
    </div>
  )
}

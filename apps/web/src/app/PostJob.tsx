import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useAccount } from '../lib/useAccount'
import { LAUNCHED_KEY, TestError, createTestFromPack, matchRolePack, useRolePacks } from '../lib/tests'
import { RoleChooser } from './PickRole'
import type { RolePick } from './PickRole'
import LimitNotice from './LimitNotice'
import {
  JOB_LEVEL, JOB_TYPE, WORK_MODE, JobError, MY_JOBS_KEY, createJob, labelOf,
} from '../lib/jobs'
import type { JobLevel, JobType, WorkMode } from '../lib/jobs'
import Wizard from '../admin/Wizard'
import type { WizardStep } from '../admin/Wizard'
import { Choice } from '../admin/ui'
import JobMatch from './JobMatch'
import { CURRENCIES, PAY_PERIODS, formatPay, groupDigits } from '../lib/pay'
import type { PayPeriod } from '../lib/pay'

const input = 'block w-full rounded-2xl border border-line bg-white px-4 py-4 text-xl outline-none focus:border-ink'
const first = (v: unknown) => (Array.isArray(v) ? v[0] : v) as string | undefined

function Round({ on, children, onClick }: { on: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`rounded-full border px-5 py-2.5 font-semibold transition ${on ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`}>
      {children}
    </button>
  )
}

/** Recruiters: post a job one question at a time. The job is protected by the role's test, and they get a link for the job. */
export default function PostJob() {
  const account = useAccount()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const packs = useRolePacks()

  const company0 = first(account?.roles.recruiter?.answers?.company) ?? ''
  const [i, setI] = useState(0)
  const [title, setTitle] = useState('')
  const [company, setCompany] = useState('')
  const [location, setLocation] = useState('')
  const [workMode, setWorkMode] = useState<WorkMode>('onsite')
  const [jobType, setJobType] = useState<JobType>('full-time')
  const [level, setLevel] = useState<JobLevel>('junior')
  const [currency, setCurrency] = useState('NGN')
  const [payMin, setPayMin] = useState('')
  const [payMax, setPayMax] = useState('')
  const [period, setPeriod] = useState<PayPeriod>('month')
  const [description, setDescription] = useState('')
  const [track, setTrack] = useState('')
  const [skills, setSkills] = useState<string[]>([])
  const [closesOn, setClosesOn] = useState('')
  const [pick, setPick] = useState<RolePick | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (account && account.active !== 'recruiter') return <Navigate to="/app" replace />

  const shownCompany = company || company0
  const salary = formatPay(currency, payMin, payMax, period)
  const role = packs.data?.find((p) => p.slug === pick?.slug) ?? null
  const suggested = matchRolePack(title, packs.data ?? [])?.slug ?? null
  function cancel() { navigate('/app/jobs') }

  async function post() {
    setBusy(true); setError('')
    try {
      const made = pick ? await createTestFromPack(pick.slug, { minutes: pick.minutes }) : null
      if (made) await qc.invalidateQueries({ queryKey: LAUNCHED_KEY })
      const r = await createJob({ title, company: shownCompany, location, workMode, jobType, level, salary, description, test: made?.id ?? null, track, skills, closesOn })
      await qc.invalidateQueries({ queryKey: MY_JOBS_KEY })
      navigate(`/app/jobs/${r.id}`, { state: { created: true, slug: r.slug } })
    } catch (e) { setError(e instanceof JobError || e instanceof TestError ? e.message : 'Could not post the job.'); setBusy(false) }
  }

  const steps: WizardStep[] = ([
    {
      key: 'title', title: 'What is the job?', help: 'A clear title helps the right people find it, for example "Frontend developer".',
      canContinue: title.trim().length >= 3,
      body: <input id="job-title" aria-label="Job title" autoFocus value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Job title" className={input} />,
    },
    {
      key: 'where', title: 'Who is hiring and where?',
      canContinue: shownCompany.trim().length > 0,
      body: (
        <div className="space-y-5">
          <div><label htmlFor="job-company" className="mb-1.5 block text-sm font-semibold">Company</label>
            <input id="job-company" value={shownCompany} maxLength={80} onChange={(e) => setCompany(e.target.value)} placeholder="Company name" className={input} /></div>
          <div><label htmlFor="job-location" className="mb-1.5 block text-sm font-semibold">Location <span className="font-normal text-muted">(optional)</span></label>
            <input id="job-location" value={location} maxLength={80} onChange={(e) => setLocation(e.target.value)} placeholder="Lagos, Nigeria" className={input} /></div>
          <div role="group" aria-label="Where they work" className="flex flex-wrap gap-2">
            {WORK_MODE.map((m) => <Round key={m.value} on={workMode === m.value} onClick={() => setWorkMode(m.value)}>{m.label}</Round>)}
          </div>
        </div>
      ),
    },
    {
      key: 'kind', title: 'What kind of role is it?', canContinue: true,
      body: (
        <div className="space-y-6">
          <div><p className="mb-2 text-sm font-semibold">Type</p>
            <div role="group" aria-label="Type of job" className="flex flex-wrap gap-2">{JOB_TYPE.map((m) => <Round key={m.value} on={jobType === m.value} onClick={() => setJobType(m.value)}>{m.label}</Round>)}</div></div>
          <div><p className="mb-2 text-sm font-semibold">Experience</p>
            <div role="group" aria-label="Experience level" className="flex flex-wrap gap-2">{JOB_LEVEL.map((m) => <Round key={m.value} on={level === m.value} onClick={() => setLevel(m.value)}>{m.label}</Round>)}</div></div>
        </div>
      ),
    },
    {
      key: 'match', title: 'Who are you looking for?', help: 'Choose the category and the skills that matter most. We use them to suggest the best people for this job. You can skip this.',
      canContinue: true,
      body: <JobMatch track={track} skills={skills} onTrack={setTrack} onSkills={setSkills} />,
    },
    {
      key: 'details', title: 'Tell people about the job', help: 'What they will do, what you need, and anything they should know before applying.',
      canContinue: description.trim().length >= 20,
      body: (
        <div className="space-y-5">
          <textarea id="job-description" aria-label="Job description" rows={9} value={description} maxLength={8000} onChange={(e) => setDescription(e.target.value)}
            placeholder={'What you will do\n\nWhat we are looking for\n\nWhat we offer'} className={`${input} text-lg leading-relaxed`} aria-describedby="job-description-count" />
          <div id="job-description-count" className="-mt-3 flex justify-between gap-4 text-sm text-muted">
            <span role="status">{description.trim().length >= 20 ? '' : `Write at least 20 characters (${description.trim().length} so far)`}</span>
            <span>{description.length} / 8000</span>
          </div>
          <div><label htmlFor="job-closes" className="mb-1.5 block text-sm font-semibold">Last day to apply <span className="font-normal text-muted">(optional)</span></label>
            <input id="job-closes" type="date" value={closesOn} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setClosesOn(e.target.value)} className={input} />
            <p className="mt-1 text-sm text-muted">The job closes by itself after this day.</p></div>
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">Pay <span className="font-normal text-muted">(optional)</span></legend>
            <div className="grid grid-cols-2 gap-3">
              <div><label htmlFor="job-currency" className="mb-1 block text-xs text-muted">Currency</label>
                <select id="job-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className={input}>
                  {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                </select></div>
              <div><label htmlFor="job-period" className="mb-1 block text-xs text-muted">Paid</label>
                <select id="job-period" value={period} onChange={(e) => setPeriod(e.target.value as PayPeriod)} className={input}>
                  {PAY_PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select></div>
              <div><label htmlFor="job-pay-min" className="mb-1 block text-xs text-muted">Amount, or lowest</label>
                <input id="job-pay-min" inputMode="numeric" value={payMin} maxLength={14} onChange={(e) => setPayMin(groupDigits(e.target.value))} placeholder="300,000" className={input} /></div>
              <div><label htmlFor="job-pay-max" className="mb-1 block text-xs text-muted">Highest <span>(optional)</span></label>
                <input id="job-pay-max" inputMode="numeric" value={payMax} maxLength={14} onChange={(e) => setPayMax(groupDigits(e.target.value))} placeholder="450,000" className={input} /></div>
            </div>
            {salary && <p className="mt-2 text-sm text-muted">Shown as: <span className="font-semibold text-ink">{salary}</span></p>}
          </fieldset>
        </div>
      ),
    },
    {
      key: 'protect', title: 'Which role is this for?', help: 'We attach the test for that role. Applicants do real tasks from the job before they can apply, and you see them ranked.',
      canContinue: Boolean(pick) || open,
      body: (
        <div className="space-y-4">
          <RoleChooser packs={packs.data ?? []} loading={packs.isLoading} pick={pick} suggested={suggested} onPick={(p) => { setPick(p); setOpen(false) }} />
          <Choice selected={open} onClick={() => { setOpen(true); setPick(null) }} title="Skip the test for now" hint="Anyone can apply straight away, with no test." />
        </div>
      ),
    },
    {
      key: 'review', title: 'Check and post', canContinue: true,
      body: (
        <div className="space-y-4">
          <p className="text-lg text-muted">Your job goes live straight away, on the jobs page and on its own link.</p>
          {error === 'FREE_LIMIT' || error === 'PRO_LIMIT' ? <LimitNotice error={error} /> : null}
          {pick && role && (
            <p className="rounded-2xl bg-chip p-4"><span className="font-semibold">{role.name} test · {pick.minutes} min</span><br />
              <span className="text-muted">Applicants take this before they can apply.</span></p>
          )}
          {open && <p className="rounded-2xl bg-chip p-4 text-muted">Anyone can apply directly, with no test.</p>}
        </div>
      ),
    },
  ] as WizardStep[])

  const idx = Math.min(i, steps.length - 1)
  const canPost = title.trim().length >= 3 && shownCompany.trim() && description.trim().length >= 20 && (open || Boolean(pick))

  const preview = (
    <article className="rounded-3xl border border-line bg-white p-6">
      <h3 className="text-2xl font-extrabold leading-tight">{title.trim() || 'Job title'}</h3>
      <p className="mt-1 font-semibold text-muted">{shownCompany || 'Company'}{location && ` · ${location}`}</p>
      <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
        {[labelOf(WORK_MODE, workMode), labelOf(JOB_TYPE, jobType), labelOf(JOB_LEVEL, level)].map((c) => <span key={c} className="rounded-full bg-chip px-3 py-1">{c}</span>)}
      </div>
      {salary && <p className="mt-3 text-sm font-semibold">{salary}</p>}
      {description && <p className="mt-3 line-clamp-4 whitespace-pre-line text-sm text-muted">{description}</p>}
      <div className="mt-4 rounded-2xl bg-chip p-3 text-sm">
        {pick && role ? <><span className="font-semibold">Take a test to apply</span><span className="text-muted"> · {role.name}</span></> : open ? <span className="font-semibold">Apply directly</span> : <span className="text-muted">Test: not chosen yet</span>}
      </div>
    </article>
  )

  return (
    <div className="fade-up">
      <Wizard
        heading="Post a job" steps={steps} index={idx} onIndex={setI} preview={preview} error={error === 'FREE_LIMIT' || error === 'PRO_LIMIT' ? '' : error} onCancel={cancel}
        lastActions={<Button type="button" disabled={!canPost || busy} onClick={() => void post()}>{busy ? 'Posting…' : 'Post the job'}</Button>}
      />
    </div>
  )
}

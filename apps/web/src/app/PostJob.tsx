import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useAccount } from '../lib/useAccount'
import { LAUNCHED_KEY, TestError, createTestFromPack, setTestRetakes, useLaunchedTests } from '../lib/tests'
import RoleTestPicker from './RoleTestPicker'
import type { PackChoice } from './RoleTestPicker'
import {
  JOB_LEVEL, JOB_TYPE, WORK_MODE, JobError, MY_JOBS_KEY, clearDraft, createJob, inJobFlow, labelOf, loadDraft, saveDraft, setJobFlow,
} from '../lib/jobs'
import type { JobLevel, JobType, WorkMode } from '../lib/jobs'
import Wizard from '../admin/Wizard'
import type { WizardStep } from '../admin/Wizard'
import { Choice } from '../admin/ui'

const setFlow = setJobFlow

type Gate = 'test' | 'open' | null
type Source = 'role' | 'template' | 'mine' | 'build' | null
type Draft = {
  title: string; company: string; location: string; workMode: WorkMode; jobType: JobType; level: JobLevel
  salary: string; description: string; gate: Gate; source: Source; test: string | null
}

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

/** Recruiters: post a job one question at a time. Applicants can be asked to pass a test first. */
export default function PostJob() {
  const account = useAccount()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [params] = useSearchParams()
  const returned = params.get('test')
  const tests = useLaunchedTests()

  const saved = inJobFlow() ? loadDraft<Draft>() : null
  const company0 = first(account?.roles.recruiter?.answers?.company) ?? ''

  const back = Boolean(returned && saved)
  const [i, setI] = useState(back ? 99 : 0)
  const [title, setTitle] = useState(saved?.title ?? '')
  const [company, setCompany] = useState(saved?.company ?? '')
  const [location, setLocation] = useState(saved?.location ?? '')
  const [workMode, setWorkMode] = useState<WorkMode>(saved?.workMode ?? 'onsite')
  const [jobType, setJobType] = useState<JobType>(saved?.jobType ?? 'full-time')
  const [level, setLevel] = useState<JobLevel>(saved?.level ?? 'junior')
  const [salary, setSalary] = useState(saved?.salary ?? '')
  const [description, setDescription] = useState(saved?.description ?? '')
  const [gate, setGate] = useState<Gate>(back ? 'test' : (saved?.gate ?? null))
  const [source, setSource] = useState<Source>(saved?.source ?? null)
  const [test, setTest] = useState<string | null>(back ? returned : (saved?.test ?? null))
  const [pack, setPack] = useState<PackChoice | null>(null)
  const [made, setMade] = useState<string | null>(null) // the test we already made for this job, if posting failed after
  const [otherWays, setOtherWays] = useState(Boolean(back || (saved?.source && saved.source !== 'role')))
  const [retakes, setRetakes] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Back from building or picking a test: the test is already chosen and we start on the last step.
  useEffect(() => { if (back) setFlow(false) }, [back])

  if (account && account.active !== 'recruiter') return <Navigate to="/app" replace />

  const shownCompany = company || company0
  const chosen = tests.data?.find((t) => t.id === test) ?? null
  const retakesNow = retakes ?? Math.max(0, (chosen?.max_attempts ?? 1) - 1)
  const draft = (): Draft => ({ title, company: shownCompany, location, workMode, jobType, level, salary, description, gate, source, test })

  function leaveToBuild(kind: 'template' | 'build') {
    saveDraft({ ...draft(), source: kind }); setFlow(true)
    navigate(kind === 'template' ? '/app/tests/pick' : '/app/tests/new')
  }
  function cancel() { clearDraft(); setFlow(false); navigate('/app/jobs') }

  async function post() {
    setBusy(true); setError('')
    try {
      // How many times someone can retry a failed test is a setting on the test itself.
      let testId = test
      if (gate === 'test' && source === 'role' && pack) { testId = made ?? (await createTestFromPack(pack.slug, pack.vars)).id; setMade(testId) }
      if (gate === 'test' && source !== 'role' && chosen && retakesNow !== chosen.max_attempts - 1) await setTestRetakes(chosen.id, retakesNow)
      await qc.invalidateQueries({ queryKey: LAUNCHED_KEY })
      const r = await createJob({ title, company: shownCompany, location, workMode, jobType, level, salary, description, test: gate === 'test' ? testId : null })
      clearDraft(); setFlow(false)
      await qc.invalidateQueries({ queryKey: MY_JOBS_KEY })
      navigate(`/app/jobs/${r.id}`, { state: { created: true, slug: r.slug } })
    } catch (e) {
      const limit = e instanceof TestError && (e.message === 'FREE_LIMIT' || e.message === 'PRO_LIMIT')
      setError(e instanceof JobError ? e.message : limit ? 'You have used all the tests your plan allows. Upgrade, or choose a test you already made.' : e instanceof TestError ? e.message : 'Could not post the job.')
      setBusy(false)
    }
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
          <div><label htmlFor="job-salary" className="mb-1.5 block text-sm font-semibold">Pay <span className="font-normal text-muted">(optional)</span></label>
            <input id="job-salary" value={salary} maxLength={60} onChange={(e) => setSalary(e.target.value)} placeholder="₦300,000 to ₦450,000 a month" className={input} /></div>
        </div>
      ),
    },
    {
      key: 'apply', title: 'How should people apply?', help: 'A test shows you who can do the job before you read a single CV.',
      canContinue: gate !== null,
      body: (
        <div className="grid gap-3">
          <Choice selected={gate === 'test'} onClick={() => { setGate('test'); setI((n) => n + 1) }} title="They take a test first"
            hint="Applicants must pass a JobsPrep test before the apply button opens. Only people who can do the work reach you." badge={<span className="rounded-full bg-leaf-soft px-2.5 py-0.5 text-xs font-bold text-leaf">Recommended</span>} />
          <Choice selected={gate === 'open'} onClick={() => { setGate('open'); setTest(null); setI((n) => n + 1) }} title="They apply directly" hint="Anyone can apply straight away. No test." />
        </div>
      ),
    },
    ...(gate === 'test' ? [{
      key: 'test', title: 'How should applicants be screened?', help: source === 'role' || !otherWays ? 'Everyone who finishes can apply. You see them ranked, best first.' : 'People must score at least the pass mark to apply.',
      canContinue: source === 'role' || !otherWays ? Boolean(pack) : Boolean(test),
      body: !otherWays ? (
        <div className="space-y-4">
          <RoleTestPicker jobTitle={title} value={pack} onChange={(v) => { setPack((cur) => { if (JSON.stringify(cur) !== JSON.stringify(v)) setMade(null); return v }); setSource(v ? 'role' : null) }} />
          <button type="button" className="font-semibold underline" onClick={() => { setOtherWays(true); setPack(null); setSource(null) }}>Use a different test</button>
        </div>
      ) : (
        <div className="grid gap-3">
          <button type="button" className="mb-1 w-fit font-semibold underline" onClick={() => { setOtherWays(false); setTest(null); setSource(null) }}>← Back to the ready-made test for a role</button>
          <Choice selected={source === 'template'} onClick={() => leaveToBuild('template')} title="Use one of our tests" hint="Ready-made tests written by our team. We make your own copy." />
          <Choice selected={source === 'mine'} onClick={() => setSource('mine')} title="Use a test I already made" hint={tests.data?.length ? `${tests.data.length} to choose from` : 'You have not made one yet'} />
          {source === 'mine' && (
            <ul className="space-y-2 pl-2">
              {tests.isLoading && <li className="text-muted">Loading…</li>}
              {tests.data?.length === 0 && <li className="text-muted">No tests yet. Pick one of ours or build a new one.</li>}
              {tests.data?.map((t) => (
                <li key={t.id}><Choice selected={test === t.id} onClick={() => setTest(t.id)} title={t.title} hint={`${t.taken} taken · ${t.duration_minutes ? `${t.duration_minutes} min` : 'no time limit'}`} /></li>
              ))}
            </ul>
          )}
          <Choice selected={source === 'build'} onClick={() => leaveToBuild('build')} title="Build a new test" hint="Pick the role, level and topics, or write your own questions." />
          {chosen && source !== 'role' && (
            <div className="rounded-2xl border border-line bg-white p-4">
              <p className="font-semibold">If someone does not pass, can they try again?</p>
              <div role="group" aria-label="Retakes" className="mt-3 flex flex-wrap gap-2">
                {[0, 1, 2, 3].map((n) => (
                  <Round key={n} on={retakesNow === n} onClick={() => setRetakes(n)}>{n === 0 ? 'No retakes' : n === 1 ? '1 retake' : `${n} retakes`}</Round>
                ))}
              </div>
              <p className="mt-2 text-sm text-muted">This is saved on the test, so it also applies anywhere else you share it.</p>
            </div>
          )}
        </div>
      ),
    }] : []),
    {
      key: 'review', title: 'Check and post', canContinue: true,
      body: (
        <div className="space-y-4">
          <p className="text-lg text-muted">Your job goes live straight away, on the jobs page and on its own link.</p>
          {gate === 'test' && !chosen && !pack && !tests.isLoading && <p className="font-semibold text-accent">Pick a test first, or go back and let people apply directly.</p>}
          {gate === 'test' && pack && source === 'role' && (
            <p className="rounded-2xl bg-chip p-4"><span className="font-semibold">Ready-made test for {pack.name}</span><br />
              <span className="text-muted">Applicants take it before they apply. You see them ranked, best first.</span></p>
          )}
          {gate === 'test' && chosen && source !== 'role' && (
            <p className="rounded-2xl bg-chip p-4"><span className="font-semibold">{chosen.title}</span><br />
              <span className="text-muted">Applicants must take this test and pass before they can apply.</span></p>
          )}
          {gate === 'open' && <p className="rounded-2xl bg-chip p-4 text-muted">Anyone can apply directly. You can still add a test later by posting a new job.</p>}
        </div>
      ),
    },
  ] as WizardStep[])

  const idx = Math.min(i, steps.length - 1)
  const canPost = title.trim().length >= 3 && shownCompany.trim() && description.trim().length >= 20 && (gate === 'open' || (gate === 'test' && (Boolean(chosen) || (source === 'role' && Boolean(pack)))))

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
        {gate === 'test' ? <><span className="font-semibold">Take a test to apply</span>{source === 'role' && pack ? <span className="text-muted"> · {pack.name}</span> : chosen && <span className="text-muted"> · {chosen.title}</span>}</> : gate === 'open' ? <span className="font-semibold">Apply directly</span> : <span className="text-muted">How to apply: not chosen yet</span>}
      </div>
    </article>
  )

  return (
    <div className="fade-up">
      <Wizard
        heading="Post a job" steps={steps} index={idx} onIndex={setI} preview={preview} error={error} onCancel={cancel}
        lastActions={<Button type="button" disabled={!canPost || busy} onClick={() => void post()}>{busy ? 'Posting…' : 'Post the job'}</Button>}
      />
    </div>
  )
}

import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'

export type WorkMode = 'onsite' | 'hybrid' | 'remote'
export type JobType = 'full-time' | 'part-time' | 'contract' | 'internship'
export type JobLevel = 'entry' | 'junior' | 'mid' | 'senior' | 'lead'

export const WORK_MODE: { value: WorkMode; label: string }[] = [
  { value: 'onsite', label: 'On site' }, { value: 'hybrid', label: 'Hybrid' }, { value: 'remote', label: 'Remote' },
]
export const JOB_TYPE: { value: JobType; label: string }[] = [
  { value: 'full-time', label: 'Full time' }, { value: 'part-time', label: 'Part time' },
  { value: 'contract', label: 'Contract' }, { value: 'internship', label: 'Internship' },
]
export const JOB_LEVEL: { value: JobLevel; label: string }[] = [
  { value: 'entry', label: 'Entry' }, { value: 'junior', label: 'Junior' }, { value: 'mid', label: 'Mid-level' },
  { value: 'senior', label: 'Senior' }, { value: 'lead', label: 'Lead' },
]
export const labelOf = <T extends string>(list: { value: T; label: string }[], v: string) => list.find((x) => x.value === v)?.label ?? v

export type JobCard = {
  slug: string; title: string; company: string; location: string; work_mode: WorkMode; job_type: JobType; level: JobLevel
  salary: string; created_at: string; guarded: boolean
}
export type JobDetail = JobCard & {
  description: string; status: 'open' | 'closed'; own: boolean; applied: boolean
  test: null | {
    slug: string; title: string; duration_minutes: number | null; pass_mark: number; questions: number
    max_attempts: number; attempts_used: number; best: null | { percent: number | null; passed: boolean }
  }
}
export type MyJob = {
  id: string; slug: string; title: string; company: string; location: string; work_mode: WorkMode; job_type: JobType
  status: 'open' | 'closed'; created_at: string; guarded: boolean; test_title: string | null; pass_mark: number | null
  applicants: number; new_applicants: number
}
export type Stage = 'new' | 'shortlisted' | 'rejected'
export type Applicant = {
  id: string; name: string; email: string; phone: string; link: string; note: string; percent: number | null; result?: import('./tests').ScoreResult | null
  stage: Stage; created_at: string
}
export type Applicants = {
  job: { id: string; slug: string; title: string; company: string; status: 'open' | 'closed'; guarded: boolean; test_title: string | null; pass_mark: number | null }
  rows: Applicant[]
}

const MESSAGES: Record<string, string> = {
  'recruiters only': 'Only recruiter accounts can post jobs.',
  'bad title': 'Give the job a title of at least 3 letters.',
  'bad company': 'Add the company name.',
  'bad description': 'Describe the job in at least a couple of sentences.',
  'test not found': 'We could not find that test. Pick another one.',
  'sign in first': 'Please start the test or sign in first.',
  'job not found': 'We could not find that job.',
  'job closed': 'This job is no longer taking applications.',
  'own job': 'This is your own job.',
  'name needed': 'Please enter your name.',
  'bad email': 'Please enter a valid email address.',
  'too long': 'One of your answers is too long.',
  'already applied': 'You have already applied for this job.',
  'test missing': 'The test for this job is no longer available. Please contact the recruiter.',
  'test first': 'You need to pass the test before you can apply.',
}
export class JobError extends Error {}

async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new JobError('Sign-in is not set up.')
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw new JobError(MESSAGES[error.message] ?? 'Something went wrong. Please try again.')
  return data as T
}

export type MyApplication = {
  slug: string; title: string; company: string; location: string; job_status: 'open' | 'closed'; stage: Stage
  percent: number | null; created_at: string; guarded: boolean
}
export const MY_APPLICATIONS_KEY = ['jobs', 'applied'] as const
export const useMyApplications = () => useQuery({ queryKey: MY_APPLICATIONS_KEY, queryFn: () => rpc<MyApplication[]>('my_applications'), refetchOnMount: 'always' })

/** Best fit first: same experience level, and the job title names the kind of work they chose. */
export function rankJobs(jobs: JobCard[], track: string, level: string): JobCard[] {
  const word = ({ frontend: 'front', backend: 'back', data: 'data' } as Record<string, string>)[track] ?? ''
  const score = (j: JobCard) => (j.level === level ? 2 : 0) + (word && j.title.toLowerCase().includes(word) ? 3 : 0)
  return [...jobs].sort((a, b) => score(b) - score(a))
}

export const MY_JOBS_KEY = ['jobs', 'mine'] as const
export const useMyJobs = () => useQuery({ queryKey: MY_JOBS_KEY, queryFn: () => rpc<MyJob[]>('my_jobs'), refetchOnMount: 'always' })
export const useApplicants = (id: string) => useQuery({ queryKey: ['jobs', 'applicants', id], queryFn: () => rpc<Applicants>('job_applicants', { p_job: id }), refetchOnMount: 'always' })
export const usePublicJobs = (q: string) => useQuery({ queryKey: ['jobs', 'public', q], queryFn: () => rpc<JobCard[]>('public_jobs', { p_q: q || null }), staleTime: 30_000 })
export const usePublicJob = (slug: string) =>
  useQuery({ queryKey: ['jobs', 'job', slug], enabled: Boolean(slug), queryFn: () => rpc<JobDetail | null>('public_job', { p_slug: slug }), refetchOnMount: 'always', refetchOnWindowFocus: true })

export type NewJob = {
  title: string; company: string; location: string; workMode: WorkMode; jobType: JobType; level: JobLevel
  salary: string; description: string; test: string | null
}
export const createJob = (j: NewJob) =>
  rpc<{ id: string; slug: string }>('create_job', {
    p_title: j.title, p_company: j.company, p_location: j.location, p_work_mode: j.workMode, p_job_type: j.jobType,
    p_level: j.level, p_salary: j.salary, p_description: j.description, p_test: j.test,
  })
export const setJobStatus = (id: string, status: 'open' | 'closed') => rpc<void>('set_job_status', { p_job: id, p_status: status })
export const setApplicationStage = (id: string, stage: Stage) => rpc<void>('set_application_stage', { p_application: id, p_stage: stage })
export const setJobTest = (id: string, test: string | null) => rpc<void>('set_job_test', { p_job: id, p_test: test })
export const deleteJob = (id: string) => rpc<void>('delete_job', { p_job: id })
export const applyToJob = (slug: string, a: { name: string; email: string; phone: string; link: string; note: string }) =>
  rpc<void>('apply_to_job', { p_slug: slug, p_name: a.name, p_email: a.email, p_phone: a.phone, p_link: a.link, p_note: a.note })

export const jobLink = (slug: string) => `${window.location.origin}/j/${slug}`

/** Remember which job a person came from so the test result can send them back to it. */
const RETURN_KEY = 'jobprep.jobreturn.v1'
export const rememberJob = (slug: string) => { try { sessionStorage.setItem(RETURN_KEY, slug) } catch { /* private window */ } }
export const rememberedJob = () => { try { return sessionStorage.getItem(RETURN_KEY) } catch { return null } }
export const forgetJob = () => { try { sessionStorage.removeItem(RETURN_KEY) } catch { /* private window */ } }

/** A job being posted, kept while the recruiter goes off to build a test. */
const DRAFT_KEY = 'jobprep.jobdraft.v1'
export function saveDraft(d: unknown) { try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d)) } catch { /* private window */ } }
export function loadDraft<T>(): T | null { try { const s = sessionStorage.getItem(DRAFT_KEY); return s ? (JSON.parse(s) as T) : null } catch { return null } }
export function clearDraft() { try { sessionStorage.removeItem(DRAFT_KEY) } catch { /* private window */ } }

/** Set while a recruiter is away building or picking a test for a job. The test screens read it to send them back. */
const FLOW_KEY = 'jobprep.jobflow.v1'
export const inJobFlow = () => { try { return sessionStorage.getItem(FLOW_KEY) === '1' } catch { return false } }
export const setJobFlow = (on: boolean) => { try { if (on) sessionStorage.setItem(FLOW_KEY, '1'); else sessionStorage.removeItem(FLOW_KEY) } catch { /* private window */ } }

/** Changing the test on a job that is already live: remember which job, then reuse the pick/build screens. */
export function startTestChange(jobId: string, title: string) { saveDraft({ title, changeJob: jobId }); setJobFlow(true) }
/** Where the pick/build screens send the recruiter once a test exists. */
export function afterTestMade(testId: string): string {
  const d = loadDraft<{ changeJob?: string }>()
  return d?.changeJob ? `/app/jobs/${d.changeJob}?test=${testId}` : `/app/jobs/new?test=${testId}`
}

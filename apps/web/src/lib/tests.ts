import { useQuery } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'

export type AvailableTest = {
  id: string; name: string; description: string; mode: 'practice' | 'real'; track: string; level: string
  duration_minutes: number | null; pass_mark: number; questions: number; ready: boolean; topics: string[]; difficulty: number | null
}
export type AttemptRow = {
  id: string; title: string; mode: 'practice' | 'real'; status: string; percent: number | null; passed: boolean | null
  started_at: string; submitted_at: string | null
  template_id: string | null; test_id: string | null; track: string; level: string
}
/** What a person has answered: options picked, text written, or (for ready-made role tests) a yes/no or a number. */
export type Answer = { selected?: string[]; text?: string; value?: boolean | number }
export type TakeItem = {
  position: number; section_title: string; section_scenario: string; kind: 'mcq' | 'written' | 'code' | 'confirm' | 'number'
  prompt: string; scenario: string; points: number; unit?: string | null; difficulty?: number | null; multi: boolean | null; options: { id: string; text: string }[] | null
}
export type TakeAttempt =
  | { id: string; title: string; status: 'submitted' | 'expired'; mode: string }
  | { id: string; title: string; status: 'in_progress'; mode: 'real'; sim: true; has_sim?: boolean; has_code?: boolean; expires_at: string | null; now: string }
  | { id: string; title: string; status: 'in_progress'; mode: 'practice' | 'real'; sim?: undefined; expires_at: string | null; now: string; answers: Record<string, Answer>; items: TakeItem[] }
export type ReviewItem = {
  position: number; kind: string; difficulty?: number | null; prompt: string; explanation: string | null; selected: string[] | null; text: string | null
  options: { id: string; text: string; correct: boolean; why: string }[] | null; model_answer: string | null
  key_points: { point: string }[] | null
}
export type Result = { sim?: boolean; band?: string | null; strongest?: string | null; weakest?: string | null; status: string; title: string; mode: 'practice' | 'real'; percent: number | null; passed: boolean | null; pass_mark: number; needs_review: boolean; review: ReviewItem[] | null; pack?: boolean }
export type LaunchedTest = { id: string; title: string; slug: string; track: string; level: string; duration_minutes: number | null; created_at: string; listed: boolean; taken: number; average: number | null; max_attempts: number; allow_sharing?: boolean }
/** How a person did on a ready-made role test: weighted by what matters for the role. */
export type ScoreResult = {
  sim?: boolean; strongest?: string; weakest?: string
  handling?: { used_seconds: number | null; allowed_seconds: number | null; finished: boolean }
  band: string; overall: number; missing: string[]
  competencies: { key: string; name: string; weight: number; ratio: number }[]
  claims: { label: string; value: number | null; needed: number | null; unit: string }[]
}
export const MISSING_BAND = 'Missing a must-have'
export type ResultRow = { attempt: string; result?: ScoreResult | null; percent: number | null; passed: boolean | null; needs_review: boolean; submitted_at: string; name: string; email: string; guest: boolean; blur: number; paste: number; attempts?: number }
export type TestResults = { total: number; shown: number; locked: number; rows: ResultRow[] }
export type TestPreview = {
  sim?: boolean; code?: boolean
  title: string; duration_minutes: number | null; track: string; level: string; pass_mark: number; company: string | null
  questions: number; own: boolean; max_attempts: number; attempts_used: number; difficulty: number | null
  attempt: { id: string; status: string; percent: number | null; passed: boolean | null; submitted_at: string | null } | null
} | null
export type MyAttempt = { id: string; status: string; percent: number | null; passed: boolean | null }
export type PublicTest = {
  slug: string; title: string; track: string; level: string; duration_minutes: number | null; created_at: string; company: string | null; questions: number; difficulty?: number | null
  max_attempts?: number; attempts_used?: number; mine?: MyAttempt | null
}
/** A question a recruiter wrote themselves. */
export type CustomQuestion = { scenario: string; prompt: string; options: { text: string; correct: boolean }[] }

/** Plain words for the errors our functions raise. */
const MESSAGES: Record<string, string> = {
  'in use by a job': 'A job you posted uses this test. Delete that job first.',
  'already taken': 'You have used all your attempts on this test.',
  'confirm retake': 'Please confirm that you want to retake this test.',
  'bad time': 'The time limit must be between 5 and 240 minutes.',
  'bad retakes': 'Retakes can be between 0 and 9.',
  'this is your own test': 'This is your own test. Share the link with candidates instead.',
  'free limit': 'FREE_LIMIT',
  'pro limit': 'PRO_LIMIT',
  'not enough questions': 'There are not enough questions for that mix yet. Try fewer questions or fewer topics.',
  'no questions yet': 'This test has no questions yet. Please check back soon.',
  'test not found': 'We could not find that test.',
  'time is up': 'Time is up.',
  upgrade: 'UPGRADE',
  'name needed': 'Please enter your name to start.',
  'sign up first': 'Create a free account to take practise tests.',
  'bad question': 'One of your questions is incomplete. Each needs a question, at least two answers and one marked correct.',
  'bad count': 'A test can have between 1 and 40 questions.',
  locked: 'Someone has already started this test, so its questions can no longer change. You can still edit the title, time and pass mark.',
  'last question': 'A test needs at least one question.',
  'no other questions': 'We have no other questions at this level to use.',
  'bad title': 'Give the test a title.',
  'bad role title': 'Type the role in a few words, for example "Product designer". Frontend, Backend and Data analyst are in the list above.',
  'pack not found': 'We could not find that role.',
  'no stages at level': 'We do not have a test for those skills at this level yet. Choose other skills.',
  'too many': 'You have sent a lot of requests today. Please try again tomorrow.',
  'own questions only': 'For another role, write your own questions. Add at least one.',
}
export class TestError extends Error {}

export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new TestError('Sign-in is not set up.')
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw new TestError(MESSAGES[error.message] ?? 'Something went wrong. Please try again.')
  return data as T
}

export const AVAILABLE_KEY = ['tests', 'available'] as const
export const ATTEMPTS_KEY = ['tests', 'attempts'] as const
export const LAUNCHED_KEY = ['tests', 'launched'] as const

export const useAvailableTests = () => useQuery({ queryKey: AVAILABLE_KEY, queryFn: () => rpc<AvailableTest[]>('available_tests') })
export const useMyAttempts = () => useQuery({ queryKey: ATTEMPTS_KEY, queryFn: () => rpc<AttemptRow[]>('my_attempts'), refetchOnMount: 'always' })

/** Everything that shows a score or a test status. Called when an attempt finishes so no screen keeps an old number. */
export const refreshTestData = (qc: QueryClient) =>
  Promise.all(['tests', 'activity', 'candidates', 'candidate', 'discover'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
export const useLaunchedTests = () => useQuery({ queryKey: LAUNCHED_KEY, queryFn: () => rpc<LaunchedTest[]>('my_launched_tests') })

export const startPractice = (template: string) => rpc<string>('start_attempt', { p_template: template })
export const startFromLink = (slug: string, guest?: { name: string; email: string }, retake = false) =>
  rpc<string>('start_attempt', { p_slug: slug, p_retake: retake, ...(guest ? { p_name: guest.name, p_email: guest.email || null } : {}) })
/** How many extra attempts each candidate gets on a test (0 to 9). */
export const setTestRetakes = (test: string, retakes: number) => rpc<void>('set_test_retakes', { p_test: test, p_retakes: retakes })
export const setTestAiTraining = (test: string, ok: boolean) => rpc<void>('set_test_ai_training', { p_test: test, p_ok: ok })
export const setTestSharing = (test: string, on: boolean) => rpc<void>('set_test_sharing', { p_test: test, p_on: on })
export const setTestListed = (test: string, listed: boolean) => rpc<void>('set_test_listed', { p_test: test, p_listed: listed })

export const useTestPreview = (slug: string) => useQuery({ queryKey: ['tests', 'preview', slug], queryFn: () => rpc<TestPreview>('test_preview', { p_slug: slug }), refetchOnMount: 'always' })
/** Tests recruiters chose to list for everyone. Works without signing in. */
export const usePublicTests = (track: string | null = null, limit = 12) =>
  useQuery({ queryKey: ['tests', 'public', track ?? 'all', limit], queryFn: () => rpc<PublicTest[]>('public_tests', { p_track: track, p_limit: limit }), staleTime: 60_000, refetchOnMount: 'always' })
export const saveAnswer = (attempt: string, position: number, answer: unknown) => rpc<void>('save_answer', { p_attempt: attempt, p_position: position, p_answer: answer })
export const submitAttempt = (attempt: string) => rpc<Result>('submit_attempt', { p_attempt: attempt })
export const logIntegrity = (attempt: string, kind: 'blur' | 'paste' | 'copy') => void rpc('log_integrity', { p_attempt: attempt, p_kind: kind }).catch(() => undefined)
export const launchTest = (template: string, title: string) => rpc<{ id: string; slug: string }>('launch_test', { p_template: template, p_title: title })

/** A short slug is the last part of a pasted link, or the text itself. */
export function slugFrom(input: string): string {
  const m = /\/t\/([A-Za-z0-9]+)/.exec(input.trim())
  return m ? m[1] : input.trim()
}

/* ---- Recruiters building their own test ---- */

export type BankSummary = { ready: boolean; topics: { topic: string }[] }
export type SampleQuestion = { prompt: string; scenario: string; difficulty: number; topics: string[]; options: { id: string; text: string }[] }
export type BuilderSlot = { count: number; difficulty?: number; topics?: string[] }

export const useBankSummary = (track: string | null, level: string | null) =>
  useQuery({
    queryKey: ['tests', 'bank', track, level],
    queryFn: () => rpc<BankSummary>('bank_summary', { p_track: track, p_level: level }),
    enabled: Boolean(track && level),
  })

export const useSamples = (track: string | null, level: string | null) =>
  useQuery({
    queryKey: ['tests', 'samples', track, level],
    queryFn: () => rpc<SampleQuestion[]>('sample_questions', { p_track: track, p_level: level }),
    enabled: Boolean(track && level),
    staleTime: 10 * 60_000,
  })

export const useBankCount = (track: string | null, level: string | null, topics: string[]) =>
  useQuery({
    queryKey: ['tests', 'bank-count', track, level, [...topics].sort().join(',')],
    queryFn: () => rpc<number>('bank_count', { p_track: track, p_level: level, p_topics: topics }),
    enabled: Boolean(track && level),
  })

export const createRecruiterTest = (t: { title: string; track: string; level: string; duration: number | null; passMark: number; slots: BuilderSlot[]; custom: CustomQuestion[]; listed: boolean; otherRole?: string }) =>
  rpc<{ id: string; slug: string }>('create_recruiter_test', {
    p_title: t.title, p_track: t.track, p_level: t.level, p_duration: t.duration, p_pass_mark: t.passMark, p_slots: t.slots,
    p_custom: t.custom, p_listed: t.listed, ...(t.otherRole ? { p_other_role: t.otherRole } : {}),
  })

/** Finished attempts only, newest first. */
export const finished = (rows: AttemptRow[]) => rows.filter((a) => a.status !== 'in_progress' && a.percent !== null)

/** For each practice template: how many times taken and the best score. */
export function takenByTemplate(rows: AttemptRow[]) {
  const map = new Map<string, { times: number; best: number; last: string }>()
  for (const a of finished(rows)) {
    if (a.mode !== 'practice' || !a.template_id) continue
    const prev = map.get(a.template_id)
    const at = a.submitted_at ?? a.started_at
    map.set(a.template_id, {
      times: (prev?.times ?? 0) + 1,
      best: Math.max(prev?.best ?? 0, a.percent ?? 0),
      last: prev && prev.last > at ? prev.last : at,
    })
  }
  return map
}

export type EditItem = { id: string; position: number; prompt: string; scenario: string; difficulty: number | null; topics: string[]; custom: boolean; options: { id: string; text: string; correct: boolean }[] }
export type EditableTest = { id: string; title: string; slug: string; track: string; level: string; duration_minutes: number | null; pass_mark: number; locked: boolean; items: EditItem[] }
export const editKey = (id: string) => ['tests', 'edit', id] as const
export const useEditableTest = (id: string) => useQuery({ queryKey: editKey(id), queryFn: () => rpc<EditableTest>('recruiter_test', { p_test: id }) })
export const updateTestSettings = (id: string, title: string, duration: number | null, passMark: number) =>
  rpc<void>('update_recruiter_test', { p_test: id, p_title: title, p_duration: duration, p_pass_mark: passMark })
export const removeTestItem = (item: string) => rpc<void>('remove_test_item', { p_item: item })
export const replaceTestItem = (item: string, custom: CustomQuestion | null = null) => rpc<void>('replace_test_item', { p_item: item, p_custom: custom })
export const addTestItem = (test: string, custom: CustomQuestion | null = null) => rpc<void>('add_test_item', { p_test: test, p_custom: custom })
export const deleteRecruiterTest = (test: string) => rpc<void>('delete_recruiter_test', { p_test: test })

/** Ready-made tests for a role. Recruiters never see the word "pack". They choose the time limit; the decisions follow from it. */
export type RolePack = { slug: string; name: string; area: string; aliases: string[]; minutes: number; min_minutes: number; max_minutes: number; skills: { id: string; label: string }[] }
export type RolePreview = { slug: string; name: string; level?: string; uncovered: string[]; minutes: number; min_minutes: number; max_minutes: number; decisions: number; checks: string[]; parts: { title: string; minutes: number; skills: string[] }[] }
export const useRolePacks = () => useQuery({ queryKey: ['tests', 'role-packs'], queryFn: () => rpc<RolePack[]>('role_packs_list'), staleTime: 10 * 60 * 1000 })
export const useRolePreview = (slug: string | null, vars: Record<string, unknown>) =>
  useQuery({ queryKey: ['tests', 'role-preview', slug, vars], enabled: Boolean(slug), queryFn: () => rpc<RolePreview>('role_pack_preview', { p_slug: slug, p_vars: vars }), placeholderData: (x) => x })
export const createTestFromPack = (slug: string, vars: Record<string, unknown>, title?: string) =>
  rpc<{ id: string; slug: string }>('create_test_from_pack', { p_slug: slug, p_vars: vars, p_title: title ?? null })
export const requestRole = (role: string) => rpc<void>('request_role_pack', { p_role: role })

const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean)
/** The ready-made test that fits a job title, if we have one. */
export function matchRolePack(title: string, packs: RolePack[]): RolePack | null {
  const t = words(title).join(' ')
  if (!t) return null
  let best: { p: RolePack; score: number } | null = null
  for (const p of packs) {
    for (const a of [p.name, ...p.aliases]) {
      const k = words(a).join(' ')
      if (!k) continue
      const hit = t === k ? 100 + k.length : (` ${t} `).includes(` ${k} `) ? k.length : 0
      if (hit > 0 && (!best || hit > best.score)) best = { p, score: hit }
    }
  }
  return best?.p ?? null
}

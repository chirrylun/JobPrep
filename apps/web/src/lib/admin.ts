import { supabase } from './supabase'
import { BlueprintSchema, QuestionInputSchema, ShortfallSchema } from '../../../../packages/shared/src/index'
import type {
  Blueprint,
  Level,
  QuestionInput,
  QuestionKind,
  Shortfall,
  Status,
  TemplateInput,
  TestMode,
  Track,
} from '../../../../packages/shared/src/index'

function db() {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}

/* ---- Questions ---- */

export type QuestionRow = {
  id: string
  kind: QuestionKind
  track: Track
  level: Level
  difficulty: number
  topics: string[]
  scenario: string
  prompt: string
  body: unknown
  explanation: string
  status: Status
  version: number
  updated_at: string
}

export const QUESTIONS_KEY = ['admin', 'questions'] as const

export async function listQuestions(): Promise<QuestionRow[]> {
  const { data, error } = await db()
    .from('question_bank')
    .select('id,kind,track,level,difficulty,topics,scenario,prompt,body,explanation,status,version,updated_at')
    .order('updated_at', { ascending: false })
    .limit(500)
  if (error) throw error
  return (data ?? []) as QuestionRow[]
}

export function toQuestionInput(r: QuestionRow): QuestionInput | null {
  const parsed = QuestionInputSchema.safeParse({ ...r })
  return parsed.success ? parsed.data : null
}

export async function saveQuestion(id: string | null, q: QuestionInput): Promise<string | null> {
  const row = {
    kind: q.kind,
    track: q.track,
    level: q.level,
    difficulty: q.difficulty,
    topics: q.topics,
    scenario: q.scenario,
    prompt: q.prompt,
    body: q.body,
    explanation: q.explanation,
    status: q.status,
  }
  const { error } = id
    ? await db().from('question_bank').update(row).eq('id', id)
    : await db().from('question_bank').insert(row)
  return error ? error.message : null
}

export async function deleteQuestion(id: string): Promise<string | null> {
  // Questions already copied into tests stay there (question_id is set to null).
  const { error } = await db().from('question_bank').delete().eq('id', id)
  return error ? error.message : null
}

// Change the status of many questions at once. Done in chunks so a long selection stays within URL limits.
export async function setQuestionsStatus(ids: string[], status: Status): Promise<{ done: number; error: string | null }> {
  let done = 0
  for (let n = 0; n < ids.length; n += 100) {
    const chunk = ids.slice(n, n + 100)
    const { error, count } = await db().from('question_bank').update({ status }, { count: 'exact' }).in('id', chunk)
    if (error) return { done, error: error.message }
    done += count ?? chunk.length
  }
  return { done, error: null }
}

/* ---- Templates ---- */

export type TemplateRow = {
  id: string
  name: string
  description: string
  mode: TestMode
  track: Track
  level: Level
  duration_minutes: number | null
  pass_mark: number
  blueprint: unknown
  status: Status
  updated_at: string
}

export const TEMPLATES_KEY = ['admin', 'templates'] as const

export async function listTemplates(): Promise<TemplateRow[]> {
  const { data, error } = await db()
    .from('test_templates')
    .select('id,name,description,mode,track,level,duration_minutes,pass_mark,blueprint,status,updated_at')
    .order('updated_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as TemplateRow[]
}

export function blueprintOf(r: TemplateRow): Blueprint {
  const p = BlueprintSchema.safeParse(r.blueprint)
  return p.success ? p.data : { sections: [] }
}

export async function saveTemplate(id: string | null, t: TemplateInput): Promise<{ id?: string; error?: string }> {
  const row = {
    name: t.name,
    description: t.description,
    mode: t.mode,
    track: t.track,
    level: t.level,
    duration_minutes: t.durationMinutes,
    pass_mark: t.passMark,
    blueprint: t.blueprint,
    status: t.status,
    updated_at: new Date().toISOString(),
  }
  const res = id
    ? await db().from('test_templates').update(row).eq('id', id).select('id').single()
    : await db().from('test_templates').insert(row).select('id').single()
  return res.error ? { error: res.error.message } : { id: res.data.id as string }
}

export async function deleteTemplate(id: string): Promise<string | null> {
  const { error } = await db().from('test_templates').delete().eq('id', id)
  return error ? error.message : null
}

// Change the status of many templates at once. Done in chunks so a long selection stays within URL limits.
export async function setTemplatesStatus(ids: string[], status: Status): Promise<{ done: number; error: string | null }> {
  let done = 0
  for (let n = 0; n < ids.length; n += 100) {
    const chunk = ids.slice(n, n + 100)
    const { error, count } = await db().from('test_templates').update({ status, updated_at: new Date().toISOString() }, { count: 'exact' }).in('id', chunk)
    if (error) return { done, error: error.message }
    done += count ?? chunk.length
  }
  return { done, error: null }
}

/* ---- Generated tests ---- */

export type TestRow = {
  id: string
  title: string
  mode: TestMode
  track: Track
  level: Level
  duration_minutes: number | null
  pass_mark: number
  settings: unknown
  status: Status
  created_at: string
  test_items: { id: string }[]
}

export const TESTS_KEY = ['admin', 'tests'] as const

export async function listTests(): Promise<TestRow[]> {
  const { data, error } = await db()
    .from('tests')
    .select('id,title,mode,track,level,duration_minutes,pass_mark,settings,status,created_at,test_items(id)')
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw error
  return (data ?? []) as unknown as TestRow[]
}

export function shortfallsOf(settings: unknown): Shortfall[] {
  const raw = (settings as { shortfalls?: unknown } | null)?.shortfalls
  if (!Array.isArray(raw)) return []
  return raw.flatMap((s) => {
    const p = ShortfallSchema.safeParse(s)
    return p.success ? [p.data] : []
  })
}

export async function generateTest(templateId: string, title: string): Promise<{ id?: string; error?: string }> {
  const { data, error } = await db().rpc('generate_test', { p_template_id: templateId, p_title: title || null })
  return error ? { error: error.message } : { id: data as string }
}

export async function deleteTest(id: string): Promise<string | null> {
  const { error } = await db().from('tests').delete().eq('id', id)
  return error ? error.message : null
}

// Delete many tests at once. Done in chunks so a long selection stays within URL limits.
export async function deleteTests(ids: string[]): Promise<{ done: number; error: string | null }> {
  let done = 0
  for (let n = 0; n < ids.length; n += 100) {
    const chunk = ids.slice(n, n + 100)
    const { error, count } = await db().from('tests').delete({ count: 'exact' }).in('id', chunk)
    if (error) return { done, error: error.message }
    done += count ?? chunk.length
  }
  return { done, error: null }
}

export type TestTotals = { takers: number; takes: number; repeats: number; takers_7d: number; takes_7d: number }
export type TestCounts = Record<string, { takers: number; takes: number }>
export const TEST_TOTALS_KEY = ['admin', 'test-totals'] as const
export const TEST_COUNTS_KEY = ['admin', 'test-counts'] as const
export async function fetchTestTotals(): Promise<TestTotals> {
  const { data, error } = await db().rpc('admin_test_totals')
  if (error) throw error
  return data as TestTotals
}
export async function fetchTestCounts(): Promise<TestCounts> {
  const { data, error } = await db().rpc('admin_test_counts')
  if (error) throw error
  return data as TestCounts
}

export type ItemRow = {
  id: string
  position: number
  section_title: string
  section_scenario: string
  points: number
  snapshot: { kind: QuestionKind; prompt: string; difficulty: number; topics: string[] }
}

export async function listItems(testId: string): Promise<ItemRow[]> {
  const { data, error } = await db()
    .from('test_items')
    .select('id,position,section_title,section_scenario,points,snapshot')
    .eq('test_id', testId)
    .order('position')
  if (error) throw error
  return (data ?? []) as unknown as ItemRow[]
}

export async function setTestStatus(id: string, status: Status): Promise<string | null> {
  const { error } = await db().from('tests').update({ status, updated_at: new Date().toISOString() }).eq('id', id)
  return error ? error.message : null
}

/* ---- Users and activity ---- */

export type AdminOverview = {
  users: number; new_7d: number; active_7d: number
  seekers: number; recruiters: number; both: number; visible: number
  cvs: number; portfolio_items: number; tests_created: number; questions: number
  guests: number; guest_tests: number; guests_7d: number; guest_tests_7d: number; member_tests: number
  recent: ActivityRow[]
}
export type ActivityRow = {
  id: number; user_id: string; email?: string; guest?: boolean; role: string | null; kind: string
  meta: Record<string, unknown>; created_at: string
}
export type AdminUserRow = {
  id: string; email: string | null; created_at: string; last_sign_in_at: string | null
  providers: string[]; roles: string[]; active_role: string | null
  visible: boolean; has_cv: boolean; portfolio: number; tests: number; plan: 'paid' | 'trial' | 'ended' | 'free'
}
export type AdminUserDetail = {
  id: string; email: string | null; created_at: string; last_sign_in_at: string | null
  providers: string[]; active_role: string | null; plan: string | null
  roles: { role: string; answers: Record<string, unknown>; visible: boolean; created_at: string }[]
  cv: { headline: string | null; skills: string[] | null; experience: number; education: number; approved_at: string | null } | null
  portfolio: { title: string; url: string | null; repo_url: string | null; tags: string[] | null; created_at: string }[]
  tests: { id: string; title: string; mode: string; status: string; created_at: string; questions: number }[]
  events: ActivityRow[]
}

export const OVERVIEW_KEY = ['admin', 'overview'] as const
export const USERS_KEY = ['admin', 'users'] as const
export const USER_PAGE = 25

export async function fetchOverview(): Promise<AdminOverview> {
  const { data, error } = await db().rpc('admin_overview')
  if (error) throw error
  return data as AdminOverview
}

export async function fetchUsers(search: string, role: string, plan: string, page: number): Promise<{ total: number; rows: AdminUserRow[] }> {
  const { data, error } = await db().rpc('admin_users', {
    p_search: search, p_role: role, p_plan: plan, p_limit: USER_PAGE, p_offset: page * USER_PAGE,
  })
  if (error) throw error
  return data as { total: number; rows: AdminUserRow[] }
}

export async function fetchUserDetail(id: string): Promise<AdminUserDetail | null> {
  const { data, error } = await db().rpc('admin_user_detail', { p_user: id })
  if (error) throw error
  return (data as AdminUserDetail | null) ?? null
}

/* ---- Importing many questions at once ---- */

export async function insertQuestions(rows: QuestionInput[]): Promise<string | null> {
  const { error } = await db().rpc('admin_import_questions', { p_rows: rows })
  return error ? error.message : null
}

/* ---- Guests and conversion ---- */

export type Conversion = {
  guests: number; guests_with_results: number; converted: number; converted_free: number; converted_paid: number
  guest_rate: number; guest_to_paid: number; accounts: number; free: number; paid: number; free_to_paid: number
}
export type GuestRow = {
  guest_id: string; name: string; email: string; first_seen: string; last_seen: string; tests: number; best_percent: number | null
  last_test: string | null; converted_at: string | null; cleaned_at: string | null; state: 'open' | 'free' | 'paid'
  account_email: string | null; account_id: string | null
}
export const CONVERSION_KEY = ['admin', 'conversion'] as const
export const GUESTS_KEY = ['admin', 'guests'] as const

export async function fetchConversion(): Promise<Conversion> {
  const { data, error } = await db().rpc('admin_conversion')
  if (error) throw error
  return data as Conversion
}
export async function fetchGuests(search: string, state: string, page: number): Promise<{ total: number; rows: GuestRow[] }> {
  const { data, error } = await db().rpc('admin_guests', { p_search: search, p_state: state, p_page: page })
  if (error) throw error
  return data as { total: number; rows: GuestRow[] }
}
export async function cleanupGuests(): Promise<number> {
  const { data, error } = await db().rpc('admin_cleanup_guests')
  if (error) throw error
  return data as number
}

export type GuestAttempt = {
  id: string; title: string; mode: 'practice' | 'real'; status: string; percent: number | null; passed: boolean | null
  started_at: string; submitted_at: string | null; sent_by: string | null
}
export async function fetchGuestActivity(id: string): Promise<GuestAttempt[]> {
  const { data, error } = await db().rpc('admin_guest_activity', { p_guest: id })
  if (error) throw error
  return (data as { attempts: GuestAttempt[] }).attempts
}

export const TEMPLATE_DIFFICULTY_KEY = ['admin', 'template-difficulty'] as const
/** Difficulty (1 easy to 3 hard) of every template, worked out from the questions it draws on. */
export async function fetchTemplateDifficulties(): Promise<Record<string, number | null>> {
  const { data, error } = await db().rpc('admin_template_difficulties')
  if (error) throw error
  return (data ?? {}) as Record<string, number | null>
}

/* ---- Shares and challenges ---- */

export type ShareStats = {
  shares: number; shares_7d: number; challenges: number; results: number; sent: number; channels: Record<string, number>
  plays: number; plays_guests: number; finished: number; beaten: number; signed_up: number
}
export type ShareRow = {
  code: string; name: string; percent: number; created_at: string; title: string; mode: 'practice' | 'real'; user_id: string
  sharer: string; sharer_guest: boolean; challenged: number; shown: number; sent: number; plays: number; beaten: number
}
export const SHARE_STATS_KEY = ['admin', 'share-stats'] as const
export const SHARES_KEY = ['admin', 'shares'] as const
export async function fetchShareStats(): Promise<ShareStats> {
  const { data, error } = await db().rpc('admin_share_stats')
  if (error) throw error
  return data as ShareStats
}
export async function fetchShares(page: number): Promise<{ total: number; rows: ShareRow[] }> {
  const { data, error } = await db().rpc('admin_shares', { p_page: page })
  if (error) throw error
  return data as { total: number; rows: ShareRow[] }
}

export type JobStats = {
  jobs: number; jobs_7d: number; open: number; with_test: number; direct: number; recruiters: number
  applications: number; applications_7d: number; applications_with_test: number; applications_direct: number; shortlisted: number
}
export type AdminJobRow = {
  id: string; title: string; company: string; location: string; status: 'open' | 'closed'; guarded: boolean
  created_at: string; owner_id: string; owner: string; test_title: string | null; applications: number; shortlisted: number
}
export type RoleRequest = { id: string; role: string; status: 'open' | 'done'; created_at: string; done_at: string | null; user_id: string; email: string }
export const ROLE_REQUESTS_KEY = ['admin', 'role-requests'] as const
export async function fetchRoleRequests(): Promise<RoleRequest[]> {
  const { data, error } = await db().rpc('admin_role_requests')
  if (error) throw error
  return data as RoleRequest[]
}
export async function finishRoleRequest(id: string): Promise<void> {
  const { error } = await db().rpc('admin_finish_role_request', { p_id: id })
  if (error) throw error
}
export const JOB_STATS_KEY = ['admin', 'job-stats'] as const
export const JOBS_KEY = ['admin', 'jobs'] as const
export async function fetchJobStats(): Promise<JobStats> {
  const { data, error } = await db().rpc('admin_job_stats')
  if (error) throw error
  return data as JobStats
}
export async function fetchAdminJobs(page: number): Promise<{ total: number; rows: AdminJobRow[] }> {
  const { data, error } = await db().rpc('admin_jobs', { p_page: page })
  if (error) throw error
  return data as { total: number; rows: AdminJobRow[] }
}

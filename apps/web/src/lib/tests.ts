import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'

export type AvailableTest = {
  id: string; name: string; description: string; mode: 'practice' | 'real'; track: string; level: string
  duration_minutes: number | null; pass_mark: number; questions: number; ready: boolean
}
export type AttemptRow = {
  id: string; title: string; mode: 'practice' | 'real'; status: string; percent: number | null; passed: boolean | null
  started_at: string; submitted_at: string | null
  template_id: string | null; test_id: string | null; track: string; level: string
}
export type TakeItem = {
  position: number; section_title: string; section_scenario: string; kind: 'mcq' | 'written' | 'code'
  prompt: string; scenario: string; points: number; multi: boolean | null; options: { id: string; text: string }[] | null
}
export type TakeAttempt =
  | { id: string; title: string; status: 'submitted' | 'expired'; mode: string }
  | { id: string; title: string; status: 'in_progress'; mode: 'practice' | 'real'; expires_at: string | null; now: string; answers: Record<string, { selected?: string[]; text?: string }>; items: TakeItem[] }
export type ReviewItem = {
  position: number; kind: string; prompt: string; explanation: string | null; selected: string[] | null; text: string | null
  options: { id: string; text: string; correct: boolean; why: string }[] | null; model_answer: string | null
  key_points: { point: string }[] | null
}
export type Result = { status: string; title: string; mode: 'practice' | 'real'; percent: number | null; passed: boolean | null; pass_mark: number; needs_review: boolean; review: ReviewItem[] | null }
export type LaunchedTest = { id: string; title: string; slug: string; track: string; level: string; duration_minutes: number | null; created_at: string; taken: number; average: number | null }
export type ResultRow = { attempt: string; percent: number | null; passed: boolean | null; needs_review: boolean; submitted_at: string; name: string; email: string; blur: number; paste: number }
export type TestResults = { total: number; shown: number; locked: number; rows: ResultRow[] }
export type SlugInfo = { title: string; duration_minutes: number | null; track: string; level: string; questions: number; own: boolean; attempt: { id: string; status: string } | null } | null

/** Plain words for the errors our functions raise. */
const MESSAGES: Record<string, string> = {
  'already taken': 'You have already taken this test.',
  'this is your own test': 'This is your own test. Share the link with candidates instead.',
  'free limit': 'FREE_LIMIT',
  'not enough questions': 'There are not enough questions for that mix yet. Try fewer questions or fewer topics.',
  'no questions yet': 'This test has no questions yet. Please check back soon.',
  'test not found': 'We could not find that test.',
  'time is up': 'Time is up.',
  upgrade: 'UPGRADE',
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
export const useMyAttempts = () => useQuery({ queryKey: ATTEMPTS_KEY, queryFn: () => rpc<AttemptRow[]>('my_attempts') })
export const useLaunchedTests = () => useQuery({ queryKey: LAUNCHED_KEY, queryFn: () => rpc<LaunchedTest[]>('my_launched_tests') })

export const startPractice = (template: string) => rpc<string>('start_attempt', { p_template: template })
export const startFromLink = (slug: string) => rpc<string>('start_attempt', { p_slug: slug })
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

export type BankSummary = { total: number; difficulty: Record<'1' | '2' | '3', number>; topics: { topic: string; count: number }[] }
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

export const createRecruiterTest = (t: { title: string; track: string; level: string; duration: number | null; passMark: number; slots: BuilderSlot[] }) =>
  rpc<{ id: string; slug: string }>('create_recruiter_test', {
    p_title: t.title, p_track: t.track, p_level: t.level, p_duration: t.duration, p_pass_mark: t.passMark, p_slots: t.slots,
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

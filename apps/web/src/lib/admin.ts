import { useQuery } from '@tanstack/react-query'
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

/* ---- Am I an admin? ---- */

export function useIsAdmin() {
  return useQuery({
    queryKey: ['is-admin'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      if (!supabase) return false
      const { data, error } = await supabase.from('app_admins').select('user_id').limit(1)
      return !error && (data?.length ?? 0) > 0
    },
  })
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

export async function saveTemplate(id: string | null, t: TemplateInput): Promise<string | null> {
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
  const { error } = id
    ? await db().from('test_templates').update(row).eq('id', id)
    : await db().from('test_templates').insert(row)
  return error ? error.message : null
}

export async function deleteTemplate(id: string): Promise<string | null> {
  const { error } = await db().from('test_templates').delete().eq('id', id)
  return error ? error.message : null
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

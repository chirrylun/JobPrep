import { QuestionInputSchema } from '../../../../packages/shared/src/index'
import type { Level, McqOption, QuestionInput, Status, Track } from '../../../../packages/shared/src/index'
import { csv } from './consts'

export const newOption = (n: number): McqOption => ({ id: String.fromCharCode(97 + n), text: '', correct: false, why: '' })

export type Draft = {
  kind: 'mcq' | 'code' | 'written'
  track: Track
  level: Level
  difficulty: number
  topics: string
  scenario: string
  prompt: string
  explanation: string
  status: Status
  options: McqOption[]
  shuffle: boolean
  // code / written bodies are kept as-is until their editors ship
  rawBody: unknown
}

export function emptyDraft(): Draft {
  return {
    kind: 'mcq', track: 'frontend', level: 'mid', difficulty: 2, topics: '', scenario: '', prompt: '', explanation: '',
    status: 'draft', options: [newOption(0), newOption(1), newOption(2), newOption(3)], shuffle: true, rawBody: null,
  }
}

export function draftFrom(q: QuestionInput): Draft {
  const base = { ...emptyDraft(), kind: q.kind, track: q.track, level: q.level, difficulty: q.difficulty, topics: q.topics.join(', '),
    scenario: q.scenario, prompt: q.prompt, explanation: q.explanation, status: q.status, rawBody: q.body }
  if (q.kind === 'mcq') return { ...base, options: q.body.options, shuffle: q.body.shuffle }
  return base
}

/** Returns the validated question, or the first thing wrong with it. */
export function buildQuestion(d: Draft): { ok: true; q: QuestionInput } | { ok: false; error: string } {
  const body =
    d.kind === 'mcq'
      ? { options: d.options.filter((o) => o.text.trim()), shuffle: d.shuffle }
      : d.rawBody
  const res = QuestionInputSchema.safeParse({
    kind: d.kind, track: d.track, level: d.level, difficulty: d.difficulty, topics: csv(d.topics),
    scenario: d.scenario, prompt: d.prompt, explanation: d.explanation, status: d.status, body,
  })
  if (res.success) return { ok: true, q: res.data }
  const issue = res.error.issues[0]
  return { ok: false, error: issue?.message ?? 'Check the form' }
}


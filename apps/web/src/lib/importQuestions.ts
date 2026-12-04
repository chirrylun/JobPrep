import { QuestionInputSchema } from '../../../../packages/shared/src/index'
import type { QuestionInput } from '../../../../packages/shared/src/index'

export type ParsedRow = { row: number; ok: true; q: QuestionInput } | { row: number; ok: false; error: string; prompt: string }

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Header text (as people may write it) -> the field it fills. */
const ALIASES: Record<string, string> = {
  role: 'track', track: 'track', 'role frontend backend': 'track',
  level: 'level', difficulty: 'difficulty', topics: 'topics', topic: 'topics',
  scenario: 'scenario', question: 'prompt', prompt: 'prompt',
  correct: 'correct', 'correct answer': 'correct', 'correct answers': 'correct',
  explanation: 'explanation', status: 'status', type: 'kind', kind: 'kind', shuffle: 'shuffle',
}
for (const l of 'abcdef') {
  ALIASES[`option ${l}`] = `opt_${l}`
  ALIASES[`why ${l}`] = `why_${l}`
}

const FRIENDLY: Record<string, string> = {
  track: 'Role must be frontend or backend',
  level: 'Level must be entry, junior, mid, senior or lead',
  difficulty: 'Difficulty must be 1, 2 or 3',
  status: 'Status must be draft, published or archived',
  prompt: 'The question is empty',
  body: 'Each question needs at least two options and one marked correct',
}

const WORD_DIFFICULTY: Record<string, number> = { 'warm up': 1, easy: 1, standard: 2, medium: 2, stretch: 3, hard: 3 }

function difficulty(v: string): number {
  const n = Number(v)
  if (Number.isInteger(n)) return n
  return WORD_DIFFICULTY[norm(v)] ?? NaN
}

/** First row is the header. Blank rows and the sheet's instruction rows are skipped. */
export function parseQuestionRows(sheet: string[][]): { rows: ParsedRow[]; error?: string } {
  const headerAt = sheet.findIndex((r) => r.some((c) => ALIASES[norm(c ?? '')] === 'prompt'))
  if (headerAt < 0) return { rows: [], error: 'Could not find a "Question" column. Start from the template sheet.' }
  const cols: Record<string, number> = {}
  sheet[headerAt].forEach((h, i) => {
    const f = ALIASES[norm(h ?? '')]
    if (f && !(f in cols)) cols[f] = i
  })

  const rows: ParsedRow[] = []
  for (let i = headerAt + 1; i < sheet.length; i++) {
    const r = sheet[i] ?? []
    const cell = (f: string) => (cols[f] === undefined ? '' : (r[cols[f]] ?? '').trim())
    if (!r.some((c) => (c ?? '').trim())) continue
    const rowNo = i + 1

    const kind = (cell('kind') || 'mcq').toLowerCase()
    if (kind !== 'mcq') {
      rows.push({ row: rowNo, ok: false, error: 'Only multiple choice questions can be imported for now.', prompt: cell('prompt') })
      continue
    }

    const correct = new Set(cell('correct').toUpperCase().split(/[^A-F]+/).filter(Boolean))
    const options = 'abcdef'.split('')
      .map((l) => ({ id: l, text: cell(`opt_${l}`), correct: correct.has(l.toUpperCase()), why: cell(`why_${l}`) }))
      .filter((o) => o.text)
    const ids = new Set(options.map((o) => o.id.toUpperCase()))
    const strayCorrect = [...correct].filter((c) => !ids.has(c))

    const res = QuestionInputSchema.safeParse({
      kind: 'mcq',
      track: cell('track').toLowerCase(),
      level: cell('level').toLowerCase(),
      difficulty: difficulty(cell('difficulty') || '2'),
      topics: cell('topics').split(/[,;]/).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 8),
      scenario: cell('scenario'),
      prompt: cell('prompt'),
      explanation: cell('explanation'),
      status: (cell('status') || 'draft').toLowerCase(),
      body: { options, shuffle: !/^(no|false|0)$/i.test(cell('shuffle')) },
    })
    if (res.success && strayCorrect.length === 0) rows.push({ row: rowNo, ok: true, q: res.data })
    else {
      const issue = res.success ? undefined : res.error.issues[0]
      const field = issue?.path.length ? String(issue.path[0]) : ''
      const error = strayCorrect.length
        ? `Correct answer ${strayCorrect.join(', ')} has no option text`
        : (FRIENDLY[field] ?? issue?.message ?? 'Check this row')
      rows.push({ row: rowNo, ok: false, error, prompt: cell('prompt') })
    }
  }
  return { rows }
}

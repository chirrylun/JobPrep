import { z } from 'zod'

/** One check. Hidden checks are marked but never shown to the candidate, not even the inputs or the expected answer. */
const Weighted = { name: z.string().max(80).optional(), hidden: z.boolean().default(false), weight: z.number().positive().max(100).default(1) }

const Limits = z.object({
  /** Time allowed for each check, in milliseconds. */
  timeMs: z.number().int().min(50).max(5000).default(1000),
  /** Memory the candidate's code may use, in megabytes. */
  memoryMb: z.number().int().min(4).max(128).default(32),
}).default({ timeMs: 1000, memoryMb: 32 })

const Compare = z.object({
  /** Numbers within this distance count as equal. */
  tolerance: z.number().min(0).max(1).default(0),
  /** Lists may come back in any order. */
  unordered: z.boolean().default(false),
}).default({ tolerance: 0, unordered: false })

const Base = {
  id: z.string().regex(/^[a-z0-9_]{3,60}$/),
  title: z.string().min(3).max(120),
  /** What the candidate reads. Plain words, with one or two examples. */
  prompt: z.string().min(10).max(4000),
  /** The code the candidate starts with. */
  starter: z.string().max(4000).default(''),
  skills: z.array(z.string()).default([]),
}

export const JsProblem = z.object({
  ...Base,
  language: z.literal('javascript'),
  /** The name of the function the candidate must write. */
  entry: z.string().regex(/^[A-Za-z_$][\w$]*$/),
  tests: z.array(z.object({ ...Weighted, args: z.array(z.json()), expected: z.json() })).min(1).max(60),
  limits: Limits,
  compare: Compare,
})

export const SqlProblem = z.object({
  ...Base,
  language: z.literal('sql'),
  /** Creates the tables and rows the candidate queries. Shown to the candidate. */
  setup: z.string().min(10).max(20000),
  /** A correct query. Its answer is the expected answer for every check, so the data can change per check. */
  solution: z.string().min(6).max(4000),
  /** Each check runs on the setup plus its own extra rows, so a query that hard-codes the visible answer fails. */
  tests: z.array(z.object({ ...Weighted, extra: z.string().max(20000).default('') })).min(1).max(30),
  /** Rows must come back in this exact order, as with ORDER BY. */
  ordered: z.boolean().default(false),
  limits: Limits,
})

export const Problem = z.discriminatedUnion('language', [JsProblem, SqlProblem])
export type Problem = z.infer<typeof Problem>
export type JsProblem = z.infer<typeof JsProblem>
export type SqlProblem = z.infer<typeof SqlProblem>

export type Status = 'pass' | 'fail' | 'error' | 'timeout'
export type CheckResult = {
  index: number
  name: string
  hidden: boolean
  weight: number
  status: Status
  /** Visible checks only. */
  detail?: { input?: unknown; expected?: unknown; got?: unknown; message?: string }
}
export type RunResult = {
  /** Whole-number score from 0 to 100, weighted by check. */
  score: number
  passed: number
  total: number
  checks: CheckResult[]
  /** What the candidate's code printed with console.log, cut short. */
  output: string[]
  /** A problem with the code as a whole, for example a syntax error. */
  message?: string
}

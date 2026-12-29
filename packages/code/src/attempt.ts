import { publicView } from './run'
import type { Problem, RunResult } from './problem'

/**
 * The rules for taking a coding part, kept apart from the database so they can be tested on their own.
 * The API supplies a Store (saved rows) and a runner (the sandbox).
 */
export type Row = { problemIndex: number; code: string; runs: number; lastRunAt: number | null; submitted: boolean; score: number | null; result: RunResult | null }
export type Store = { rows(): Promise<Row[]>; save(problemIndex: number, patch: Partial<Omit<Row, 'problemIndex'>>): Promise<void> }
export type Runner = (p: Problem, code: string, only?: 'visible') => Promise<RunResult>
export type Clock = { now: number; /** When the test's clock ends, or null for no limit. */ endsAt: number | null }

export class CodeError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

export const MAX_RUNS = 40
export const MIN_GAP_MS = 1500
export const MAX_CODE = 20_000
const GRACE_MS = 5000

const blank = (i: number): Row => ({ problemIndex: i, code: '', runs: 0, lastRunAt: null, submitted: false, score: null, result: null })
const find = (rows: Row[], i: number) => rows.find((r) => r.problemIndex === i) ?? blank(i)
const open = (c: Clock) => c.endsAt === null || c.now <= c.endsAt + GRACE_MS

function check(problems: Problem[], i: number, code: string) {
  if (!Number.isInteger(i) || i < 0 || i >= problems.length) throw new CodeError(404, 'No such problem')
  if (code.length > MAX_CODE) throw new CodeError(400, 'That is too much code.')
}

/** What the candidate sees: each problem without hidden checks, plus their saved code. */
export async function viewPart(problems: Problem[], store: Store, clock: Clock) {
  const rows = await store.rows()
  return {
    secondsLeft: clock.endsAt === null ? null : Math.max(0, Math.ceil((clock.endsAt - clock.now) / 1000)),
    problems: problems.map((p, i) => {
      const r = find(rows, i)
      return { ...publicView(p), code: r.code || p.starter, submitted: r.submitted, runsLeft: Math.max(0, MAX_RUNS - r.runs) }
    }),
  }
}

/** Autosave while typing: keeps the code without running it, so time running out never loses what was typed. */
export async function saveDraft(problems: Problem[], store: Store, clock: Clock, i: number, code: string) {
  check(problems, i, code)
  const r = find(await store.rows(), i)
  if (r.submitted) return { saved: false }
  if (!open(clock)) throw new CodeError(410, 'Time is up.')
  if (code !== r.code) await store.save(i, { code })
  return { saved: true }
}

/** "Run": the visible checks only. The code is saved either way, so nothing is lost if the page closes. */
export async function runVisible(problems: Problem[], store: Store, runner: Runner, clock: Clock, i: number, code: string) {
  check(problems, i, code)
  const r = find(await store.rows(), i)
  if (r.submitted) throw new CodeError(409, 'You already handed this one in.')
  if (!open(clock)) throw new CodeError(410, 'Time is up.')
  if (r.runs >= MAX_RUNS) throw new CodeError(429, 'You have used all your runs for this one.')
  if (r.lastRunAt && clock.now - r.lastRunAt < MIN_GAP_MS) throw new CodeError(429, 'Wait a moment before running again.')
  await store.save(i, { code, runs: r.runs + 1, lastRunAt: clock.now })
  const res = await runner(problems[i], code, 'visible')
  return { ...res, checks: res.checks.map((c) => ({ index: c.index, name: c.name, status: c.status, detail: c.detail })) }
}

/** "Hand in": every check, hidden ones too. The candidate is only told it was saved. */
export async function submitOne(problems: Problem[], store: Store, runner: Runner, clock: Clock, i: number, code: string) {
  check(problems, i, code)
  const r = find(await store.rows(), i)
  if (r.submitted) return { submitted: true }
  if (!open(clock)) throw new CodeError(410, 'Time is up.')
  const res = await runner(problems[i], code)
  await store.save(i, { code, submitted: true, score: res.score, result: res })
  return { submitted: true }
}

/** The part's score. Anything not handed in is marked from the last saved code, so running out of time never loses work. */
export async function finishPart(problems: Problem[], store: Store, runner: Runner) {
  const scores: { problem: string; score: number; passed: number; total: number }[] = []
  for (let i = 0; i < problems.length; i++) {
    let r = find(await store.rows(), i)
    if (!r.submitted) {
      const code = r.code
      const res = code.trim() && code.trim() !== problems[i].starter.trim() ? await runner(problems[i], code) : null
      await store.save(i, { submitted: true, score: res?.score ?? 0, result: res })
      r = { ...r, submitted: true, score: res?.score ?? 0, result: res }
    }
    const x = r.result
    scores.push({ problem: problems[i].id, score: r.score ?? 0, passed: x?.passed ?? 0, total: x?.total ?? 0 })
  }
  const score = scores.length ? Math.round(scores.reduce((n, s) => n + s.score, 0) / scores.length) : 0
  return { score, problems: scores }
}

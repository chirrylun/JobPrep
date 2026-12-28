import { runJs } from './js'
import { runSql } from './sql'
import type { Problem, RunResult } from './problem'

/** Runs code against a problem in this thread. Use `runInWorker` from a server so a stuck run can be stopped. */
export function runProblem(p: Problem, code: string, only?: 'visible'): Promise<RunResult> {
  if (code.length > 20_000) return Promise.resolve({ score: 0, passed: 0, total: 0, checks: [], output: [], message: 'That is too much code.' })
  return p.language === 'javascript' ? runJs(code, p, only) : runSql(code, p, only)
}

/** The version of a problem that is safe to send to the candidate: no hidden checks, no reference answer. */
export function publicView(p: Problem) {
  const base = { id: p.id, title: p.title, prompt: p.prompt, starter: p.starter, language: p.language }
  if (p.language === 'javascript') return { ...base, entry: p.entry, examples: p.tests.filter((t) => !t.hidden).map((t) => ({ args: t.args, expected: t.expected })) }
  return { ...base, setup: p.setup }
}

import { Worker } from 'node:worker_threads'
import type { Attempt } from './js'
import type { Exec } from './exec'
import type { ComponentProblem } from './component'
import type { JsProblem, Problem, RunResult } from './problem'

export type Pool = { workerFile?: URL; maxParallel?: number; maxQueue?: number; hardMs?: number }
export type Limits = { timeMs: number; memoryMb: number }
export type Task =
  | { op: 'problem'; problem: Problem; code: string; only?: 'visible' }
  | { op: 'runJs'; problem: JsProblem; code: string; only?: 'visible' }
  | { op: 'component'; problem: ComponentProblem; code: string; only?: 'visible' }
  | { op: 'evaluate'; code: string; entry: string; argsList: unknown[][]; limits?: Limits }

/** Raised when too many runs are already waiting. The caller decides how to tell the person. */
export class Busy extends Error {
  constructor() { super('busy') }
}

let running = 0
const waiting: (() => void)[] = []

/**
 * Runs one task in its own worker thread and stops the thread if it hangs. At most `maxParallel` run at once and
 * `maxQueue` wait; beyond that the task is refused with `Busy`. `queue: 'wait'` never refuses (used for marking,
 * which must not be lost).
 */
async function runTask<T>(task: Task, hardMs: number, o: Pool, queue: 'limit' | 'wait', tooSlow: T): Promise<T> {
  const { maxParallel = 2, maxQueue = 20 } = o
  if (running >= maxParallel) {
    if (queue === 'limit' && waiting.length >= maxQueue) throw new Busy()
    await new Promise<void>((go) => waiting.push(go))
  } else running++
  try {
    return await new Promise<T>((resolve, reject) => {
      const w = new Worker(o.workerFile ?? new URL('./worker.ts', import.meta.url), {
        workerData: task,
        resourceLimits: { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32 },
      })
      const timer = setTimeout(() => { void w.terminate(); resolve(tooSlow) }, hardMs)
      w.once('message', (m: { ok?: T; error?: string }) => { clearTimeout(timer); void w.terminate(); m.ok !== undefined ? resolve(m.ok) : reject(new Error(m.error)) })
      w.once('error', (e) => { clearTimeout(timer); reject(e) })
    })
  } finally {
    const next = waiting.shift()
    if (next) next(); else running--
  }
}

const SLOW: RunResult = { score: 0, passed: 0, total: 0, checks: [], output: [], message: 'Your code took too long to run.' }

export function runInWorker(problem: Problem, code: string, only?: 'visible', o: Pool = {}): Promise<RunResult> {
  return runTask({ op: 'problem', problem, code, only }, o.hardMs ?? 12_000, o, 'limit', SLOW)
}

/**
 * The executor a server installs with `setExecutor`. A candidate pressing Run can be refused when the line is long.
 * Marking and publishing checks wait their turn instead.
 */
export function pooledExecutor(o: Pool = {}): Exec {
  const hard = o.hardMs ?? 15_000
  return {
    runJs: (code, problem, only) => runTask({ op: 'runJs', code, problem, only }, hard, o, only === 'visible' ? 'limit' : 'wait', SLOW),
    runComponent: (code, problem, only) => runTask({ op: 'component', code, problem, only }, hard, o, only === 'visible' ? 'limit' : 'wait', SLOW),
    evaluate: (code, entry, argsList, limits) => runTask<Attempt[]>(
      { op: 'evaluate', code, entry, argsList, limits },
      Math.max(hard, argsList.length * (limits?.timeMs ?? 1000) + 3000), o, 'wait',
      argsList.map(() => ({ kind: 'timeout', message: 'Too slow overall.' }) as Attempt),
    ),
  }
}

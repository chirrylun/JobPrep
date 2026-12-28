import { Worker } from 'node:worker_threads'
import type { Problem, RunResult } from './problem'

export type Pool = { workerFile?: URL; maxParallel?: number; maxQueue?: number; hardMs?: number }
let running = 0
const waiting: (() => void)[] = []

/**
 * Runs code in its own worker thread and stops the thread if it hangs. At most `maxParallel` runs go at once and
 * `maxQueue` wait; beyond that a run is refused, so a flood of submissions cannot take the server down.
 */
export async function runInWorker(problem: Problem, code: string, only?: 'visible', o: Pool = {}): Promise<RunResult> {
  const { maxParallel = 2, maxQueue = 20, hardMs = 12_000 } = o
  if (running >= maxParallel) {
    if (waiting.length >= maxQueue) throw new Error('busy')
    await new Promise<void>((go) => waiting.push(go))
  } else running++
  try {
    return await new Promise<RunResult>((resolve, reject) => {
      const w = new Worker(o.workerFile ?? new URL('./worker.ts', import.meta.url), {
        workerData: { problem, code, only },
        resourceLimits: { maxOldGenerationSizeMb: 256, maxYoungGenerationSizeMb: 32 },
      })
      const timer = setTimeout(() => { void w.terminate(); resolve({ score: 0, passed: 0, total: 0, checks: [], output: [], message: 'Your code took too long to run.' }) }, hardMs)
      w.once('message', (m: { ok?: RunResult; error?: string }) => { clearTimeout(timer); void w.terminate(); m.ok ? resolve(m.ok) : reject(new Error(m.error)) })
      w.once('error', (e) => { clearTimeout(timer); reject(e) })
    })
  } finally {
    const next = waiting.shift()
    if (next) next(); else running--
  }
}

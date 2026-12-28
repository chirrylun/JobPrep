import { parentPort, workerData } from 'node:worker_threads'
import { runProblem } from './run'
import type { Problem } from './problem'

const { problem, code, only } = workerData as { problem: Problem; code: string; only?: 'visible' }
runProblem(problem, code, only).then(
  (r) => parentPort?.postMessage({ ok: r }),
  (e) => parentPort?.postMessage({ error: String(e?.message ?? e) }),
)

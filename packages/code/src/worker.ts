import { parentPort, workerData } from 'node:worker_threads'
import { runProblem } from './run'
import { runJs, evaluate } from './js'
import { runComponent } from './component'
import type { Task } from './pool'

const t = workerData as Task
const work = t.op === 'problem' ? runProblem(t.problem, t.code, t.only) : t.op === 'runJs' ? runJs(t.code, t.problem, t.only) : t.op === 'component' ? runComponent(t.code, t.problem, t.only) : evaluate(t.code, t.entry, t.argsList, t.limits)
work.then(
  (r) => parentPort?.postMessage({ ok: r }),
  (e) => parentPort?.postMessage({ error: String(e?.message ?? e) }),
)

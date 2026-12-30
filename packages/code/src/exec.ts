import { runJs as rawRunJs, evaluate as rawEvaluate } from './js'

/** Where candidate code actually runs. Tests run it in this thread. The server swaps in a pool of worker threads. */
export type Exec = { runJs: typeof rawRunJs; evaluate: typeof rawEvaluate }

let current: Exec = { runJs: rawRunJs, evaluate: rawEvaluate }
export const setExecutor = (e: Exec) => { current = e }

export const runJs: Exec['runJs'] = (...a) => current.runJs(...a)
export const evaluate: Exec['evaluate'] = (...a) => current.evaluate(...a)

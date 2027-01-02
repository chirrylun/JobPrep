import { runJs as rawRunJs, evaluate as rawEvaluate } from './js'
import { runComponent as rawRunComponent } from './component'

/** Where candidate code actually runs. Tests run it in this thread. The server swaps in a pool of worker threads. */
export type Exec = { runJs: typeof rawRunJs; evaluate: typeof rawEvaluate; runComponent: typeof rawRunComponent }

let current: Exec = { runJs: rawRunJs, evaluate: rawEvaluate, runComponent: rawRunComponent }
export const setExecutor = (e: Exec) => { current = e }

export const runJs: Exec['runJs'] = (...a) => current.runJs(...a)
export const evaluate: Exec['evaluate'] = (...a) => current.evaluate(...a)
export const runComponent: Exec['runComponent'] = (...a) => current.runComponent(...a)

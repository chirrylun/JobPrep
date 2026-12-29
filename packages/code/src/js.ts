import { getQuickJS } from 'quickjs-emscripten'
import type { QuickJSContext } from 'quickjs-emscripten'
import { same, brief } from './compare'
import type { CheckResult, JsProblem, RunResult, Status } from './problem'

const MAX_RESULT = 100_000
const MAX_LINES = 20
const MAX_LINE = 300
/** The most time one whole run may take. Checks that do not get a turn count as timed out. */
const TOTAL_MS = 6000

/**
 * Runs a candidate's JavaScript against the checks. It runs inside QuickJS compiled to WebAssembly, which has
 * no files, network, clock or host objects at all. Each check gets a fresh realm, so one check cannot change the next.
 * Answers are compared here, outside the sandbox, so the candidate's code can never touch the expected values.
 */
export async function runJs(code: string, p: JsProblem, only?: 'visible'): Promise<RunResult> {
  const QuickJS = await getQuickJS()
  const rt = QuickJS.newRuntime()
  rt.setMemoryLimit(p.limits.memoryMb * 1024 * 1024)
  rt.setMaxStackSize(256 * 1024)
  let deadline = Infinity
  rt.setInterruptHandler(() => Date.now() > deadline)

  const output: string[] = []
  const checks: CheckResult[] = []
  let message: string | undefined
  const tests = p.tests.map((t, index) => ({ t, index })).filter(({ t }) => only !== 'visible' || !t.hidden)

  const started = Date.now()
  try {
    for (const { t, index } of tests) {
      const base = { index, name: t.name ?? `Check ${index + 1}`, hidden: t.hidden, weight: t.weight }
      const show = (d: NonNullable<CheckResult['detail']>) => (t.hidden ? undefined : d)
      if (Date.now() - started > TOTAL_MS) { checks.push({ ...base, status: 'timeout', detail: show({ message: 'Your code was too slow overall.' }) }); continue }
      const ctx = rt.newContext()
      deadline = Date.now() + p.limits.timeMs
      try {
        const r = attempt(ctx, code, p.entry, t.args, output)
        if (r.kind === 'syntax') { message = r.message; checks.push({ ...base, status: 'error', detail: show({ message: r.message }) }); continue }
        if (r.kind !== 'ok') {
          checks.push({ ...base, status: r.kind, detail: show({ input: brief(t.args), message: r.message }) })
          continue
        }
        const ok = same(r.value, t.expected, p.compare)
        checks.push({ ...base, status: ok ? 'pass' : 'fail', detail: ok ? undefined : show({ input: brief(t.args), expected: brief(t.expected), got: brief(r.value) }) })
      } finally {
        deadline = Infinity
        ctx.dispose()
      }
    }
  } finally {
    rt.dispose()
  }
  return tally(checks, output, message)
}

export type Attempt =
  | { kind: 'ok'; value: unknown }
  | { kind: 'syntax'; message: string }
  | { kind: 'error' | 'timeout'; message: string }

function attempt(ctx: QuickJSContext, code: string, entry: string, args: unknown[], output: string[]): Attempt {
  // console.log is the only thing handed in. It copies text out and cannot reach anything else.
  const log = ctx.newFunction('log', (...hs) => {
    if (output.length < MAX_LINES) output.push(hs.map((h) => String(ctx.dump(h))).join(' ').slice(0, MAX_LINE))
  })
  const con = ctx.newObject()
  ctx.setProp(con, 'log', log)
  ctx.setProp(ctx.global, 'console', con)
  log.dispose(); con.dispose()

  const loaded = ctx.evalCode(`'use strict';\n${code}`, 'candidate.js')
  if (loaded.error) {
    const e = ctx.dump(loaded.error) as { name?: string; message?: string }
    loaded.error.dispose()
    if (e?.message === 'interrupted') return { kind: 'timeout', message: 'Your code took too long to start.' }
    return { kind: e?.name === 'SyntaxError' ? 'syntax' : 'error', message: `${e?.name ?? 'Error'}: ${e?.message ?? 'could not load'}`.slice(0, 300) }
  }
  loaded.value.dispose()

  const call = `(function(){
    var stringify = JSON.stringify;
    try {
      if (typeof ${entry} !== 'function') return stringify({ no: 'There is no function called ${entry}.' });
      var r = ${entry}.apply(null, ${JSON.stringify(args)});
      if (r && typeof r.then === 'function') return stringify({ no: 'Write a normal function. Async functions are not used here.' });
      return stringify({ ok: r === undefined ? null : r });
    } catch (e) { return stringify({ no: String(e && e.message ? e.message : e).slice(0, 200) }); }
  })()`
  const res = ctx.evalCode(call, 'run.js')
  if (res.error) {
    const e = ctx.dump(res.error) as { name?: string; message?: string }
    res.error.dispose()
    if (e?.message === 'interrupted') return { kind: 'timeout', message: 'Your code took too long.' }
    if (/out of memory/i.test(e?.message ?? '')) return { kind: 'error', message: 'Your code used too much memory.' }
    return { kind: 'error', message: `${e?.name ?? 'Error'}: ${e?.message ?? 'failed'}`.slice(0, 300) }
  }
  const text = ctx.getString(res.value)
  res.value.dispose()
  if (text.length > MAX_RESULT) return { kind: 'error', message: 'The answer was far too large.' }
  let parsed: { ok?: unknown; no?: string }
  try { parsed = JSON.parse(text) } catch { return { kind: 'error', message: 'The answer could not be read. Return plain numbers, text, lists or objects.' } }
  if (typeof parsed.no === 'string') return { kind: 'error', message: parsed.no }
  return { kind: 'ok', value: parsed.ok }
}

export function tally(checks: CheckResult[], output: string[], message?: string): RunResult {
  const total = checks.reduce((n, c) => n + c.weight, 0)
  const got = checks.reduce((n, c) => n + (c.status === 'pass' ? c.weight : 0), 0)
  return { score: total ? Math.round((got / total) * 100) : 0, passed: checks.filter((c) => c.status === 'pass').length, total: checks.length, checks, output, ...(message ? { message } : {}) }
}
export type { Status }

/**
 * Calls one function many times with different inputs, each in a fresh realm, and returns what each call gave.
 * Used to work out expected answers and to compare a candidate's tests against correct and buggy versions.
 */
export async function evaluate(code: string, entry: string, argsList: unknown[][], limits = { timeMs: 1000, memoryMb: 32 }): Promise<Attempt[]> {
  const QuickJS = await getQuickJS()
  const rt = QuickJS.newRuntime()
  rt.setMemoryLimit(limits.memoryMb * 1024 * 1024)
  rt.setMaxStackSize(256 * 1024)
  let deadline = Infinity
  rt.setInterruptHandler(() => Date.now() > deadline)
  const out: Attempt[] = []
  const started = Date.now()
  try {
    for (const args of argsList) {
      if (Date.now() - started > TOTAL_MS) { out.push({ kind: 'timeout', message: 'Too slow overall.' }); continue }
      const ctx = rt.newContext()
      deadline = Date.now() + limits.timeMs
      try { out.push(attempt(ctx, code, entry, args, [])) } finally { deadline = Infinity; ctx.dispose() }
    }
  } finally { rt.dispose() }
  return out
}

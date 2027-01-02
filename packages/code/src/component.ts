import { readFileSync } from 'node:fs'
import { getQuickJS } from 'quickjs-emscripten'
import type { QuickJSContext, QuickJSRuntime } from 'quickjs-emscripten'
import { transform } from 'sucrase'
import { same, brief } from './compare'
import { tally } from './js'
import type { CheckResult, RunResult } from './problem'

/**
 * Runs a candidate's React component without a browser. React and a small test renderer run inside the same QuickJS
 * sandbox as every other stage, each check in a fresh realm with a fake clock and a fake network. A check is plain data:
 * steps (click, type, wait) and questions. The questions are asked inside the sandbox, but the expected answers stay out here,
 * so the candidate's code can never see them.
 */
export type Step = Record<string, unknown>
export type ComponentTest = {
  name?: string; hidden: boolean; weight: number; skill: string
  /** Props the component starts with. A string like "$spy:onSave" becomes a function that records its calls. */
  props?: Record<string, unknown>
  /** Answers the fake network gives, in order for the same address and method. */
  net?: { url: string; method?: string; json?: unknown; status?: number; delay?: number; fail?: boolean }[]
  storage?: Record<string, string>
  steps: Step[]
}
export type ComponentProblem = { entry: string; tests: ComponentTest[]; limits: { timeMs: number; memoryMb: number } }

const TOTAL_MS = 6000
const MAX_TICKS = 5000
const MAX_LINES = 20
const EXPECT_KEYS = ['is', 'atMost', 'atLeast', 'note'] as const

let assets: { bundle: string; harness: string } | undefined
const load = () => assets ??= {
  bundle: readFileSync(new URL('./component/react.bundle.js', import.meta.url), 'utf8'),
  harness: readFileSync(new URL('./component/harness.js', import.meta.url), 'utf8'),
}

/** The question steps of a test, with what each should answer. */
export const questionsOf = (t: ComponentTest) => t.steps.filter((s) => typeof s.q === 'string')

/** Turns the candidate's JSX into plain JavaScript. */
export function compile(code: string): { ok: true; js: string } | { ok: false; message: string } {
  try { return { ok: true, js: transform(code, { transforms: ['jsx', 'imports', 'typescript'], jsxRuntime: 'classic', production: true }).code } }
  catch (e) { return { ok: false, message: `SyntaxError: ${String((e as Error).message).replace(/\s*\(\d+:\d+\)$/, '').slice(0, 200)}` } }
}

type Seen = { kind: 'ok'; seen: unknown[] } | { kind: 'syntax' | 'error' | 'timeout'; message: string }
const TOO_LONG = 'Your component took too long.'

function evalIn(ctx: QuickJSContext, src: string, name: string): string | null {
  const r = ctx.evalCode(src, name)
  if (r.error) {
    const e = ctx.dump(r.error) as { name?: string; message?: string }
    r.error.dispose()
    return e?.message === 'interrupted' ? 'interrupted' : `${e?.name ?? 'Error'}: ${e?.message ?? 'failed'}`.slice(0, 300)
  }
  r.value.dispose()
  return null
}
function callIn(ctx: QuickJSContext, src: string): { value?: unknown; error?: string } {
  const r = ctx.evalCode(src, 'step.js')
  if (r.error) {
    const e = ctx.dump(r.error) as { name?: string; message?: string }
    r.error.dispose()
    if (e?.message === 'interrupted') return { error: 'interrupted' }
    if (/out of memory/i.test(e?.message ?? '')) return { error: 'Your component used too much memory.' }
    return { error: String(e?.message ?? 'failed').slice(0, 300) }
  }
  const value = ctx.dump(r.value) as unknown
  r.value.dispose()
  return { value }
}
const bad = (m: string): Seen => (m === 'interrupted' ? { kind: 'timeout', message: TOO_LONG } : { kind: 'error', message: m })

/** Runs the steps of one test in a fresh realm and returns what each question saw. */
function runTest(rt: QuickJSRuntime, js: string, entry: string, t: ComponentTest, output: string[], setDeadline: (at: number) => void, timeMs: number): Seen {
  const { bundle, harness } = load()
  const ctx = rt.newContext()
  setDeadline(Date.now() + timeMs)
  try {
    const log = ctx.newFunction('log', (...hs) => { if (output.length < MAX_LINES) output.push(hs.map((h) => String(ctx.dump(h))).join(' ').slice(0, 300)) })
    const con = ctx.newObject()
    for (const k of ['log', 'error', 'warn', 'info']) ctx.setProp(con, k, log)
    ctx.setProp(ctx.global, 'console', con)
    log.dispose(); con.dispose()

    // The clock goes in first, because React's scheduler keeps hold of setTimeout when it loads.
    for (const [src, name] of [[harness, 'harness.js'], [bundle, 'react.js'], ['__boot()', 'boot.js'], [`__setup(${JSON.stringify(JSON.stringify({ entry, net: t.net, storage: t.storage }))})`, 'setup.js']] as const) {
      const m = evalIn(ctx, src, name)
      if (m) return bad(m)
    }
    const loaded = evalIn(ctx, `'use strict';\n${js}`, 'candidate.js')
    if (loaded === 'interrupted') return { kind: 'timeout', message: 'Your code took too long to start.' }
    if (loaded) return { kind: /^SyntaxError/.test(loaded) ? 'syntax' : 'error', message: loaded }

    const seen: unknown[] = []
    for (const raw of [{ render: t.props ?? true } as Step, ...t.steps]) {
      // Only the question is sent in, never the expected answer.
      const step: Step = { ...raw }
      for (const k of EXPECT_KEYS) delete step[k]
      const r = callIn(ctx, `__do(${JSON.stringify(JSON.stringify(step))})`)
      if (r.error !== undefined) return bad(r.error)
      if (typeof step.q === 'string') seen.push((JSON.parse(String(r.value ?? '{}')) as { o: unknown }).o)
      // Let promises and timers that are now due finish, as they would in a browser.
      for (let i = 0; ; i++) {
        if (i >= MAX_TICKS) return { kind: 'error', message: 'Something keeps scheduling work forever (a timer or effect that never stops).' }
        for (let n = 0; n < 100; n++) {
          const e = rt.executePendingJobs(1000)
          if (e.error) { const d = ctx.dump(e.error) as { message?: string }; e.error.dispose(); return bad(String(d?.message ?? 'failed').slice(0, 300)) }
          if (e.value === 0) break
        }
        const tk = callIn(ctx, '__tick()')
        if (tk.error !== undefined) return bad(tk.error)
        if (tk.value !== true) break
      }
    }
    return { kind: 'ok', seen }
  } finally {
    setDeadline(Infinity)
    ctx.dispose()
  }
}

/** Whether what a question saw matches what it should. */
export function answers(q: Step, got: unknown): boolean {
  if ('is' in q) return same(got, q.is, { tolerance: 0, unordered: false })
  const n = typeof got === 'number' ? got : NaN
  if (typeof q.atMost === 'number' && !(n <= q.atMost)) return false
  if (typeof q.atLeast === 'number' && !(n >= q.atLeast)) return false
  return 'atMost' in q || 'atLeast' in q
}
const wanted = (q: Step) => ('is' in q ? q.is : 'atMost' in q ? `at most ${q.atMost}` : `at least ${q.atLeast}`)

/** Runs every test (or only the visible ones) against one component. Same result shape as the function stages. */
export async function runComponent(code: string, p: ComponentProblem, only?: 'visible'): Promise<RunResult> {
  const compiled = compile(code)
  const tests = p.tests.map((t, index) => ({ t, index })).filter(({ t }) => only !== 'visible' || !t.hidden)
  const base = ({ t, index }: (typeof tests)[number]) => ({ index, name: t.name ?? `Check ${index + 1}`, hidden: t.hidden, weight: t.weight })
  if (!compiled.ok) {
    const checks: CheckResult[] = tests.map((x) => ({ ...base(x), status: 'error', detail: x.t.hidden ? undefined : { message: compiled.message } }))
    return tally(checks, [], compiled.message)
  }
  const QuickJS = await getQuickJS()
  const rt = QuickJS.newRuntime()
  rt.setMemoryLimit(Math.max(p.limits.memoryMb, 48) * 1024 * 1024)
  rt.setMaxStackSize(512 * 1024)
  let deadline = Infinity
  rt.setInterruptHandler(() => Date.now() > deadline)
  const output: string[] = []
  const checks: CheckResult[] = []
  let message: string | undefined
  const started = Date.now()
  try {
    for (const x of tests) {
      const { t } = x, b = base(x)
      const show = (d: NonNullable<CheckResult['detail']>) => (t.hidden ? undefined : d)
      if (Date.now() - started > TOTAL_MS) { checks.push({ ...b, status: 'timeout', detail: show({ message: 'Your code was too slow overall.' }) }); continue }
      const r = runTest(rt, compiled.js, p.entry, t, output, (at) => { deadline = at }, p.limits.timeMs + 300)
      if (r.kind !== 'ok') {
        if (r.kind === 'syntax') message = r.message
        checks.push({ ...b, status: r.kind === 'syntax' ? 'error' : r.kind, detail: show({ message: r.message }) })
        continue
      }
      const qs = questionsOf(t)
      const miss = qs.findIndex((q, i) => !answers(q, r.seen[i]))
      checks.push(miss < 0 ? { ...b, status: 'pass' } : { ...b, status: 'fail', detail: show({ message: String(qs[miss].note ?? 'The screen was not as expected.'), expected: brief(wanted(qs[miss])), got: brief(r.seen[miss]) }) })
    }
  } finally {
    rt.dispose()
  }
  return tally(checks, output, message)
}

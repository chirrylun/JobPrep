import { CodeError } from './attempt'
import type { Clock } from './attempt'
import { runComponent, runJs } from './exec'
import { componentProblem, includedStages, kitView, markKit, workProblem } from './kitMark'
import type { Scope } from './kitMark'
import type { Answers, KitResult } from './kitMark'
import type { Kit, Stage } from './kit'

/**
 * The rules for taking a project, kept apart from the database so they can be tested alone.
 * One clock for the whole project; the stages can be done in any order and any answer can be changed until time is up or the project is handed in.
 */
export type KitRow = { stageId: string; answer: unknown; runs: number; lastRunAt: number | null; submitted: boolean }
export type KitStore = { rows(): Promise<KitRow[]>; save(stageId: string, patch: Partial<Omit<KitRow, 'stageId'>>): Promise<void> }

export const KIT_MAX_RUNS = 40
export const KIT_MIN_GAP_MS = 1500
const GRACE_MS = 5000
const open = (c: Clock) => c.endsAt === null || c.now <= c.endsAt + GRACE_MS

const stageOf = (kit: Kit, picked: Scope, id: string): Stage => {
  const s = includedStages(kit, picked).find((x) => x.id === id)
  if (!s) throw new CodeError(404, 'No such stage')
  return s
}

/** Keeps only the shape a stage expects, so nothing odd is stored or marked. */
export function cleanAnswer(s: Stage, raw: unknown): unknown {
  if (JSON.stringify(raw ?? null).length > 40_000) throw new CodeError(400, 'That is too much.')
  const a = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  switch (s.kind) {
    case 'read': return { answers: (Array.isArray(a.answers) ? a.answers : []).slice(0, s.items.length).map((x) => (typeof x === 'string' ? x.slice(0, 500) : '')) }
    case 'review': return { lines: [...new Set((Array.isArray(a.lines) ? a.lines : []).filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= 200))] }
    case 'fix': case 'build': case 'component': {
      if (typeof a.code === 'string' && a.code.length > 20_000) throw new CodeError(400, 'That is too much code.')
      return { code: typeof a.code === 'string' ? a.code : '' }
    }
    case 'test': {
      const cases = (Array.isArray(a.cases) ? a.cases : []).slice(0, s.maxCases)
        .filter((c) => c && typeof c === 'object' && Array.isArray((c as { args?: unknown }).args) && 'expected' in (c as object))
        .map((c) => ({ args: (c as { args: unknown[] }).args, expected: (c as { expected: unknown }).expected }))
      return { cases }
    }
  }
}

/** What the candidate sees: the project without hidden checks or skill names, with their saved answers. */
export async function viewKitAttempt(kit: Kit, picked: Scope, store: KitStore, clock: Clock) {
  const rows = await store.rows()
  const v = kitView(kit, picked)
  return {
    id: v.id, title: v.title,
    secondsLeft: clock.endsAt === null ? null : Math.max(0, Math.ceil((clock.endsAt - clock.now) / 1000)),
    stages: v.stages.map((s) => {
      const r = rows.find((x) => x.stageId === s.id)
      const saved = (r?.answer ?? null) as Record<string, unknown> | null
      const isCode = s.kind === 'fix' || s.kind === 'build' || s.kind === 'component'
      const withCode = isCode && typeof saved?.code === 'string' && saved.code ? { starter: saved.code } : {}
      return { ...s, ...withCode, saved: isCode ? null : saved, submitted: r?.submitted ?? false, runsLeft: Math.max(0, KIT_MAX_RUNS - (r?.runs ?? 0)) }
    }),
  }
}

/** Autosave and "Save": keeps the answer without marking it. */
export async function saveStage(kit: Kit, picked: Scope, store: KitStore, clock: Clock, id: string, answer: unknown) {
  const s = stageOf(kit, picked, id)
  const clean = cleanAnswer(s, answer)
  const r = (await store.rows()).find((x) => x.stageId === id)
  if (r?.submitted) return { saved: false }
  if (!open(clock)) throw new CodeError(410, 'Time is up.')
  await store.save(id, { answer: clean })
  return { saved: true }
}

/** "Run" in a fix or build stage: the visible checks only. */
export async function runStage(kit: Kit, picked: Scope, store: KitStore, clock: Clock, id: string, code: string) {
  const s = stageOf(kit, picked, id)
  if (s.kind !== 'fix' && s.kind !== 'build' && s.kind !== 'component') throw new CodeError(400, 'This stage has nothing to run.')
  const clean = cleanAnswer(s, { code }) as { code: string }
  const r = (await store.rows()).find((x) => x.stageId === id)
  if (r?.submitted) throw new CodeError(409, 'You already handed this one in.')
  if (!open(clock)) throw new CodeError(410, 'Time is up.')
  if ((r?.runs ?? 0) >= KIT_MAX_RUNS) throw new CodeError(429, 'You have used all your runs for this one.')
  if (r?.lastRunAt && clock.now - r.lastRunAt < KIT_MIN_GAP_MS) throw new CodeError(429, 'Wait a moment before running again.')
  await store.save(id, { answer: clean, runs: (r?.runs ?? 0) + 1, lastRunAt: clock.now })
  if (s.kind === 'component') {
    const c = await runComponent(clean.code, componentProblem(s), 'visible')
    return { checks: c.checks.map((x) => ({ index: x.index, name: x.name, status: x.status, detail: x.detail })), output: c.output, message: c.message }
  }
  const res = await runJs(clean.code, workProblem(s), 'visible')
  return { checks: res.checks.map((c) => ({ index: c.index, name: c.name, status: c.status, detail: c.detail })), output: res.output, message: res.message }
}

/** "Hand in" one stage. Nothing is marked yet and the candidate only hears that it was kept. */
export async function submitStage(kit: Kit, picked: Scope, store: KitStore, clock: Clock, id: string, answer: unknown) {
  const s = stageOf(kit, picked, id)
  const clean = cleanAnswer(s, answer)
  const r = (await store.rows()).find((x) => x.stageId === id)
  if (r?.submitted) return { submitted: true }
  if (!open(clock)) throw new CodeError(410, 'Time is up.')
  await store.save(id, { answer: clean, submitted: true })
  return { submitted: true }
}

/** Marks the whole project from what was saved, handed in or not, so running out of time never loses work. */
export async function finishKit(kit: Kit, picked: Scope, store: KitStore): Promise<KitResult> {
  const rows = await store.rows()
  const answers: Answers = {}
  for (const s of includedStages(kit, picked)) {
    const r = rows.find((x) => x.stageId === s.id)
    // A stage never touched still gets a closed row, so the test knows every stage is settled.
    if (!r || !r.submitted) await store.save(s.id, { submitted: true })
    if (r) answers[s.id] = r.answer
  }
  return markKit(kit, answers, picked)
}

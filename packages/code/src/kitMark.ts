import { same } from './compare'
import { evaluate, runComponent, runJs } from './exec'
import type { ComponentProblem } from './component'
import { JsProblem } from './problem'
import { evidenceOf, stageSkills } from './kit'
import type { Kit, Stage } from './kit'

/** What one person handed in for each stage. A missing stage counts as nothing handed in. */
export type Answers = Record<string, unknown>
export type Evidence = { skill: string; weight: number; got: number }
export type KitResult = {
  /** 0 to 100. */
  overall: number
  skills: Record<string, { score: number; units: number }>
  stages: { id: string; score: number }[]
}

const exact = { tolerance: 0, unordered: false }
const asObj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/**
 * What of a project a test uses. `skills` are the ones the recruiter picked. `stages` are the stages chosen when the test was made,
 * so every candidate gets the same ones. A plain list of skills still works and means "every stage that shows one of them".
 */
export type Scope = string[] | { skills?: string[]; stages?: string[] } | undefined
const skillsIn = (sc: Scope): string[] | undefined => (Array.isArray(sc) ? sc : sc?.skills)?.filter(Boolean)
const stagesIn = (sc: Scope): string[] | undefined => (Array.isArray(sc) ? undefined : sc?.stages)

/** The stages a test includes: the ones chosen for it, or else those that can show at least one picked skill, or else all of them. */
export function includedStages(kit: Kit, scope?: Scope): Stage[] {
  const only = stagesIn(scope), picked = skillsIn(scope)
  if (only && only.length > 0) return kit.stages.filter((s) => only.includes(s.id))
  if (!picked || picked.length === 0) return kit.stages
  return kit.stages.filter((s) => stageSkills(s).some((k) => picked.includes(k)))
}

/** Reads a typed answer as JSON, or as plain text when the expected answer is text. */
export function readAnswer(text: unknown, expected: unknown): { ok: boolean; value?: unknown } {
  if (typeof text !== 'string') return { ok: false }
  const t = text.trim()
  if (!t) return { ok: false }
  try { return { ok: true, value: JSON.parse(t) } } catch { /* not JSON */ }
  return typeof expected === 'string' ? { ok: true, value: t.replace(/^['"]|['"]$/g, '') } : { ok: false }
}

export const workProblem = (s: Extract<Stage, { kind: 'fix' | 'build' }>) =>
  JsProblem.parse({ id: `kit_${s.id}`, language: 'javascript', title: s.title, prompt: s.prompt, starter: s.starter, entry: s.entry, tests: s.tests, limits: s.limits, compare: s.compare })

export const componentProblem = (s: Extract<Stage, { kind: 'component' }>): ComponentProblem => ({ entry: s.entry, tests: s.tests, limits: s.limits })

export async function markStage(s: Stage, answer: unknown): Promise<Evidence[]> {
  const a = asObj(answer)
  const ev = evidenceOf(s)
  const zero = () => ev.map((e) => ({ ...e, got: 0 }))
  switch (s.kind) {
    case 'read': {
      const want = await evaluate(s.code, s.entry, s.items.map((i) => i.args), s.limits)
      const typed = Array.isArray(a.answers) ? a.answers : []
      return s.items.map((it, i) => {
        const w = want[i]
        if (!w || w.kind !== 'ok') return { skill: it.skill, weight: it.weight, got: 0 }
        const r = readAnswer(typed[i], w.value)
        return { skill: it.skill, weight: it.weight, got: r.ok && same(r.value, w.value, exact) ? 1 : 0 }
      })
    }
    case 'review': {
      const lines = Array.isArray(a.lines) ? [...new Set(a.lines.filter((n): n is number => Number.isInteger(n)))] : []
      const bad = new Set(s.badLines)
      const hits = lines.filter((n) => bad.has(n)).length
      const wrong = lines.length - hits
      return [{ skill: s.skill, weight: 1, got: Math.max(0, (hits - 0.5 * wrong) / bad.size) }]
    }
    case 'fix': case 'build': {
      if (typeof a.code !== 'string' || !a.code.trim()) return zero()
      const r = await runJs(a.code, workProblem(s))
      return s.tests.map((t, i) => ({ skill: t.skill, weight: t.weight, got: r.checks.find((c) => c.index === i)?.status === 'pass' ? 1 : 0 }))
    }
    case 'component': {
      if (typeof a.code !== 'string' || !a.code.trim()) return zero()
      const r = await runComponent(a.code, componentProblem(s))
      return s.tests.map((t, i) => ({ skill: t.skill, weight: t.weight, got: r.checks.find((c) => c.index === i)?.status === 'pass' ? 1 : 0 }))
    }
    case 'test': {
      const raw = Array.isArray(a.cases) ? a.cases.slice(0, s.maxCases) : []
      const cases = raw.filter((c) => c && typeof c === 'object' && Array.isArray((c as { args?: unknown }).args) && 'expected' in (c as object)) as { args: unknown[]; expected: unknown }[]
      if (cases.length === 0) return zero()
      const right = await evaluate(s.code, s.entry, cases.map((c) => c.args), s.limits)
      // A case only counts if the correct version agrees with it. A wrong expectation catches nothing.
      const valid = cases.filter((c, i) => right[i]?.kind === 'ok' && same((right[i] as { value: unknown }).value, c.expected, exact))
      if (valid.length === 0) return zero()
      const out: Evidence[] = []
      for (const b of s.bugs) {
        const got = await evaluate(b.code, s.entry, valid.map((c) => c.args), s.limits)
        const caught = got.some((g, i) => g.kind !== 'ok' || !same(g.value, valid[i].expected, exact))
        out.push({ skill: s.skill, weight: 1, got: caught ? 1 : 0 })
      }
      return out
    }
  }
}

/** Marks a whole project. Only the picked skills count, and a stage nobody handed in scores nothing. */
export async function markKit(kit: Kit, answers: Answers, scope?: Scope): Promise<KitResult> {
  const picked = skillsIn(scope)
  const stages = includedStages(kit, scope)
  const total: Record<string, { sum: number; weight: number; units: number }> = {}
  const per: KitResult['stages'] = []
  for (const s of stages) {
    const ev = await markStage(s, answers[s.id])
    let g = 0, w = 0
    for (const e of ev) {
      if (picked?.length && !picked.includes(e.skill)) continue
      const t = (total[e.skill] ??= { sum: 0, weight: 0, units: 0 })
      t.sum += e.got * e.weight; t.weight += e.weight; t.units++
      g += e.got * e.weight; w += e.weight
    }
    per.push({ id: s.id, score: w ? Math.round((g / w) * 100) : 0 })
  }
  const skills: KitResult['skills'] = {}
  for (const [k, t] of Object.entries(total)) skills[k] = { score: Math.round((t.sum / t.weight) * 100), units: t.units }
  const list = Object.values(skills)
  return { overall: list.length ? Math.round(list.reduce((n, s) => n + s.score, 0) / list.length) : 0, skills, stages: per }
}

/** What a candidate may see: no hidden checks, no model solution, no planted bugs, no answers, no skill names. */
export function kitView(kit: Kit, scope?: Scope) {
  return {
    id: kit.id, title: kit.title,
    stages: includedStages(kit, scope).map((s) => {
      const base = { id: s.id, title: s.title, intro: s.intro, kind: s.kind }
      switch (s.kind) {
        case 'read': return { ...base, code: s.code, entry: s.entry, calls: s.items.map((i) => i.args) }
        case 'review': return { ...base, code: s.code, prompt: s.prompt }
        case 'fix': case 'build': return { ...base, prompt: s.prompt, entry: s.entry, starter: s.starter, examples: s.tests.filter((t) => !t.hidden).map((t) => ({ args: t.args, expected: t.expected })) }
        case 'component': return { ...base, prompt: s.prompt, entry: s.entry, starter: s.starter, checks: s.tests.filter((t) => !t.hidden).map((t) => t.name ?? 'Check'), preview: { props: s.tests.find((t) => !t.hidden)?.props ?? {}, net: s.tests.find((t) => !t.hidden)?.net ?? [] } }
        case 'test': return { ...base, prompt: s.prompt, code: s.code, entry: s.entry, maxCases: s.maxCases }
      }
    }),
  }
}

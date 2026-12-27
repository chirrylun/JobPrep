import { decisionsFor, evalExpr, replay, type PlayerAction, type SimState } from './engine'
import type { Scenario } from './schema'

export type SkillScore = { id: string; label: string; score: number }
export type Result = {
  overall: number
  band: string
  skills: SkillScore[]
  outcomes: { id: string; label: string; score: number }[]
  /** One short line each, for the seeker. Either can be absent. */
  strongest?: string
  weakest?: string
}

const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n))
const scale = (x: number, floor: number, ceiling: number) => clamp(((x - floor) / (ceiling - floor)) * 100)
/** A longer run collects proportionally more, so the score ranges stretch with the length. */
const stretch = (sc: Scenario, state: SimState) => (sc.scoring.scaleWithLength ? state.total / sc.length.reference : 1)
const weighted = (rows: { score: number; weight: number }[]) => {
  const w = rows.reduce((a, r) => a + r.weight, 0)
  return w === 0 ? 0 : rows.reduce((a, r) => a + r.score * r.weight, 0) / w
}

/** Scores a finished state. Pure: same scenario and state always give the same result. */
export function scoreState(sc: Scenario, state: SimState): Result {
  const ctx = { state, scenario: sc }
  const outcomes = sc.scoring.outcomes.map((o) => ({
    id: o.id,
    label: o.label,
    weight: o.weight,
    score: Math.round(scale(evalExpr(o.value, ctx), o.floor * stretch(sc, state), o.ceiling * stretch(sc, state))),
  }))
  const skills: SkillScore[] = sc.scoring.skills.map((s) => ({
    id: s.id,
    label: s.label,
    score: Math.round(scale(state.points[s.id] ?? 0, s.floor * stretch(sc, state), s.ceiling * stretch(sc, state))),
  }))
  const outcomePart = weighted(outcomes)
  const skillPart = skills.length ? weighted(skills.map((s, i) => ({ score: s.score, weight: sc.scoring.skills[i].weight }))) : outcomePart
  const ow = skills.length ? sc.scoring.outcomeWeight : 1
  const overall = Math.round(outcomePart * ow + skillPart * (1 - ow))
  const band = [...sc.scoring.bands].sort((a, b) => b.min - a.min).find((b) => overall >= b.min)?.label ?? ''

  const sorted = [...skills].sort((a, b) => b.score - a.score)
  const best = sorted[0]
  const worst = sorted[sorted.length - 1]
  const fill = (t: string, skill: string) => t.replace('{skill}', skill.toLowerCase())
  return {
    overall,
    band,
    skills,
    outcomes: outcomes.map(({ id, label, score }) => ({ id, label, score })),
    strongest: best && best.score >= 50 ? fill(sc.scoring.strongestText, best.label) : undefined,
    weakest: worst && worst !== best && worst.score < 75 ? fill(sc.scoring.weakestText, worst.label) : undefined,
  }
}

/**
 * The server's way to score: rebuild the attempt from its seed, its length and its action log, then score that.
 * Only when time runs out may an unfinished run be scored (`partial`): decisions not made earn nothing.
 */
export function scoreAttempt(sc: Scenario, seed: number, log: PlayerAction[], opts: { partial?: boolean; total?: number } = {}): Result {
  const state = replay(sc, seed, log, opts.total)
  if (!state.done && !opts.partial) throw new Error('The attempt is not finished.')
  return scoreState(sc, state)
}

/** `skills`: the skills this part is responsible for. Others it happens to measure are ignored. */
export type Module = { scenario: Scenario; weight: number; skills?: string[] }

/**
 * A role test can be made of several modules (for example "handling customers" and "reading numbers").
 * The overall score is the weighted average. Areas with the same id in different modules are merged, so a
 * recruiter sees one "Prioritising" line, not one per module. A module that was never reached counts as 0.
 */
export function combineResults(modules: Module[], results: (Result | null)[], only?: string[]): Result {
  const w = modules.map((m) => m.weight)
  const totalW = w.reduce((a, b) => a + b, 0) || 1
  let overall = Math.round(results.reduce((a, r, i) => a + (r?.overall ?? 0) * w[i], 0) / totalW)
  const bands = modules[0].scenario.scoring.bands

  const counts = (i: number, id: string) => (!only || only.includes(id)) && (!modules[i].skills || modules[i].skills!.includes(id))
  const merged = new Map<string, { id: string; label: string; weight: number; sum: number; wsum: number }>()
  results.forEach((r, i) => {
    if (!r) {
      // A part that was never reached: the skills it was meant to check score 0 when the recruiter asked for them.
      if (only) for (const sk of modules[i].scenario.scoring.skills) {
        if (!counts(i, sk.id)) continue
        const weight = (sk.weight ?? 1) * w[i]
        const cur = merged.get(sk.id) ?? { id: sk.id, label: sk.label, weight: 0, sum: 0, wsum: 0 }
        cur.weight += weight; cur.wsum += weight
        merged.set(sk.id, cur)
      }
      return
    }
    for (const sk of r.skills) {
      if (!counts(i, sk.id)) continue
      const weight = (modules[i].scenario.scoring.skills.find((x) => x.id === sk.id)?.weight ?? 1) * w[i]
      const cur = merged.get(sk.id) ?? { id: sk.id, label: sk.label, weight: 0, sum: 0, wsum: 0 }
      cur.weight += weight; cur.sum += sk.score * weight; cur.wsum += weight
      merged.set(sk.id, cur)
    }
  })
  const skills: SkillScore[] = [...merged.values()].map((m) => ({ id: m.id, label: m.label, score: Math.round(m.sum / m.wsum) }))
  // Only the skills the recruiter chose count. The overall score is their weighted average.
  if (only && skills.length > 0) {
    const tw = [...merged.values()].reduce((a, m) => a + m.weight, 0) || 1
    overall = Math.round([...merged.values()].reduce((a, m) => a + (m.sum / (m.wsum || 1)) * m.weight, 0) / tw)
  }
  const band2 = [...bands].sort((a, b) => b.min - a.min).find((b) => overall >= b.min)?.label ?? ''
  const first = modules[0].scenario.scoring
  const sorted = [...skills].sort((a, b) => b.score - a.score)
  const best = sorted[0], worst = sorted[sorted.length - 1]
  const fill = (t: string, skill: string) => t.replace('{skill}', skill.toLowerCase())
  return {
    overall, band: band2, skills,
    outcomes: [],
    strongest: best && best.score >= 50 ? fill(first.strongestText, best.label) : undefined,
    weakest: worst && worst !== best && worst.score < 75 ? fill(first.weakestText, worst.label) : undefined,
  }
}

/** Each module's share of the test's minutes, and the number of decisions that makes for each. */
export function planDecisions(modules: Module[], minutes: number): number[] {
  const totalW = modules.reduce((a, m) => a + m.weight, 0) || 1
  return modules.map((m) => decisionsFor(m.scenario, (minutes * m.weight) / totalW))
}

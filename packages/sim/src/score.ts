import { evalExpr, replay, type PlayerAction, type SimState } from './engine'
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
    score: Math.round(scale(evalExpr(o.value, ctx), o.floor, o.ceiling)),
  }))
  const skills: SkillScore[] = sc.scoring.skills.map((s) => ({
    id: s.id,
    label: s.label,
    score: Math.round(scale(state.points[s.id] ?? 0, s.floor, s.ceiling)),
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

/** The server's way to score: rebuild the attempt from its seed and action log, then score that. */
export function scoreAttempt(sc: Scenario, seed: number, log: PlayerAction[]): Result {
  const state = replay(sc, seed, log)
  if (!state.done) throw new Error('The attempt is not finished.')
  return scoreState(sc, state)
}

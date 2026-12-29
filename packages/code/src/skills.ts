/**
 * Turning problem scores into skill scores, and joining the parts of a role test into one result.
 * Kept free of the database so the rules can be tested on their own.
 */
export type SkillScore = { id: string; label: string; score: number }
export type PartScore = { /** The part's share of the test, normally its minutes. */ weight: number; overall: number; skills: SkillScore[] }

/**
 * Each skill's score is the average of the problems that check it (a problem names its skills).
 * A skill that no problem names takes the average of all problems in the part, so a part is never scored as nothing.
 * `only` is the skills the recruiter picked. A problem that was never reached counts as 0.
 */
export function scoreCodeSkills(problems: { skills: string[] }[], scores: (number | null)[], skillIds: string[], labels: Record<string, string>, only?: string[]): PartScore {
  const all = problems.length ? scores.slice(0, problems.length).concat(Array(Math.max(0, problems.length - scores.length)).fill(null)).map((s) => s ?? 0) : []
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
  const wanted = skillIds.filter((id) => !only || only.includes(id))
  const skills = wanted.map((id) => {
    const own = all.filter((_, i) => problems[i].skills.includes(id))
    return { id, label: labels[id] || id, score: Math.round(mean(own.length ? own : all)) }
  })
  return { weight: 0, overall: Math.round(mean(skills.map((s) => s.score))), skills }
}

/** Joins parts by weight. A skill that several parts check is averaged by their weights, so the recruiter sees one line for it. */
export function mergeParts(parts: PartScore[], bands: { min: number; label: string }[]): { overall: number; band: string; skills: SkillScore[] } {
  const totalW = parts.reduce((a, p) => a + p.weight, 0) || 1
  const overall = Math.round(parts.reduce((a, p) => a + p.overall * p.weight, 0) / totalW)
  const by = new Map<string, { id: string; label: string; sum: number; w: number }>()
  for (const p of parts) for (const s of p.skills) {
    const cur = by.get(s.id) ?? { id: s.id, label: s.label, sum: 0, w: 0 }
    cur.sum += s.score * p.weight; cur.w += p.weight
    by.set(s.id, cur)
  }
  const skills = [...by.values()].map((s) => ({ id: s.id, label: s.label, score: Math.round(s.sum / (s.w || 1)) }))
  const band = [...bands].sort((a, b) => b.min - a.min).find((b) => overall >= b.min)?.label ?? ''
  return { overall, band, skills }
}

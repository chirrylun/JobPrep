import type { Answers } from '../onboarding/steps'
import { categoryOf } from './categories'

/** Tracks that are software or data work. Anything else is "other": sales, operations, marketing, finance and so on. */
const TECH_TRACKS = ['frontend', 'backend', 'data-analyst']
const TECH_TITLE = /\b(developer|engineer|programmer|software|front ?end|back ?end|full ?stack|devops|web|mobile|react|data (scientist|analyst|engineer)|machine learning|qa|sdet|cloud)\b/i

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? '') : (v ?? '')).trim()

/**
 * True when the seeker is going for software or data work, so GitHub and code links make sense.
 * Someone who chose "Something else" but typed a developer job title still counts.
 * Answers saved before other roles existed have a tech track, so they keep working.
 */
export function isTechSeeker(a: Answers): boolean {
  const track = one(a.track)
  if (TECH_TRACKS.includes(track)) return true
  const cat = categoryOf(track)
  if (cat) return cat.id === 'software' || cat.id === 'data'
  if (track === 'other') return TECH_TITLE.test(one(a.role))
  return true
}

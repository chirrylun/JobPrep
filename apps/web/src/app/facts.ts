import { STEPS, isAnswered, readable } from '../onboarding/steps'
import type { Answers } from '../onboarding/steps'
import { isTechSeeker } from '../lib/seekerKind'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''))

/** A text answer, trimmed. Empty string if they skipped it. */
export const text = (a: Answers, id: string) => one(a[id]).trim()

/** The list of picked values, e.g. the skills. */
export const picked = (a: Answers, id: string) => {
  const v = a[id]
  return Array.isArray(v) ? v : v ? [v] : []
}

/** The words shown for an answer ("junior" becomes "Junior"). Empty if skipped. */
export function words(a: Answers, id: string) {
  const s = STEPS.find((x) => x.id === id)
  return s && isAnswered(s, a) ? readable(s, a) : ''
}

/** How many practice sessions to aim for, from the hours they said they can give. */
export function weeklyGoal(a: Answers) {
  const sessions = ({ lt1: 1, '1-3': 2, '3-6': 4, '6+': 6 } as Record<string, number>)[one(a.time)] ?? 2
  return { sessions, basis: words(a, 'time').toLowerCase() }
}

export type CheckItem = { label: string; done: boolean }

/** What makes a profile stronger. Developers get GitHub prompts. Everyone else gets LinkedIn and portfolio ones. The last one is true once they take a test. */
export function profileChecklist(a: Answers, extra: { hasCv?: boolean; projects?: number; cvLinks?: string[]; testsTaken?: number } = {}): CheckItem[] {
  const tech = isTechSeeker(a)
  const links = extra.cvLinks ?? []
  return [
    { label: 'Add your name', done: Boolean(text(a, 'name')) },
    { label: 'Say which job you want', done: Boolean(text(a, 'role')) },
    ...(tech ? [{ label: 'Pick the skills you are good at', done: picked(a, 'skills').length > 0 }] : []),
    { label: 'Say where you are based', done: Boolean(text(a, 'place')) },
    tech
      ? { label: 'Add a GitHub or LinkedIn link', done: Boolean(text(a, 'link')) || links.some((u) => /github\.com|linkedin\.com/i.test(u)) }
      : { label: 'Add a LinkedIn or portfolio link', done: Boolean(text(a, 'link')) || links.length > 0 },
    { label: 'Add your CV', done: Boolean(extra.hasCv) },
    { label: 'Add a project to your portfolio', done: (extra.projects ?? 0) > 0 },
    { label: 'Take your first test', done: (extra.testsTaken ?? 0) > 0 },
  ]
}

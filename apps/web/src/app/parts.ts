import type { TakeItem } from '../lib/tests'

/**
 * Every test is a list of parts, whatever the role. A part is a run of questions under one heading,
 * or a simulation. The same frame (intro, progress, review) is used for all of them, so new kinds of
 * part (a coding task, say) slot into the same flow instead of needing their own page.
 */
export type PartKind = 'questions' | 'written' | 'scenario'
export type Part = { key: string; kind: PartKind; title: string; intro: string; from: number; to: number } // from and to are indexes into the items, to is exclusive

const KIND_TITLE: Record<PartKind, string> = { questions: 'Questions', written: 'Written answers', scenario: 'Hands-on scenario' }
export const KIND_HELP: Record<PartKind, string> = {
  questions: 'Choose the answer you think is best. You can go back and change an answer before you submit.',
  written: 'Write your answers in your own words. Be clear and keep to the point. A person reads these.',
  scenario: 'You are put in a real situation and make a series of decisions, one at a time.',
}

const kindOf = (items: TakeItem[]): PartKind => (items.every((i) => i.kind === 'written') ? 'written' : 'questions')

/** Groups the items into parts by their section heading. Items with no heading form one part. */
export function buildParts(items: TakeItem[]): Part[] {
  const parts: Part[] = []
  items.forEach((it, i) => {
    const last = parts[parts.length - 1]
    const title = (it.section_title ?? '').trim()
    if (last && last.title === title && last.key.endsWith(`:${title}`)) { last.to = i + 1; return }
    parts.push({ key: `${parts.length}:${title}`, kind: 'questions', title, intro: (it.section_scenario ?? '').trim(), from: i, to: i + 1 })
  })
  return parts.map((p) => {
    const kind = kindOf(items.slice(p.from, p.to))
    return { ...p, kind, title: p.title || (parts.length > 1 ? KIND_TITLE[kind] : '') }
  })
}

export const partIndexOf = (parts: Part[], item: number) => Math.max(0, parts.findIndex((p) => item >= p.from && item < p.to))

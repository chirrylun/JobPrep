export type Filters = { track: string; level: string; skills: string[] }
export const NO_FILTERS: Filters = { track: '', level: '', skills: [] }
export type Filterable = { track: string; level: string; topics: string[] }

export const TRACKS: [string, string][] = [['', 'Any role'], ['frontend', 'Frontend'], ['backend', 'Backend']]
export const LEVELS: [string, string][] = [['', 'Any level'], ['entry', 'Entry'], ['junior', 'Junior'], ['mid', 'Mid-level'], ['senior', 'Senior'], ['lead', 'Lead']]

export function filterTemplates<T extends Filterable>(list: T[], f: Filters): T[] {
  return list.filter((t) =>
    (!f.track || t.track === f.track) && (!f.level || t.level === f.level) &&
    (f.skills.length === 0 || f.skills.some((s) => t.topics.includes(s))))
}


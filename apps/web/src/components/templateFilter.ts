export type Filters = { track: string; level: string; skills: string[]; difficulty: string; mode: string }
export const NO_FILTERS: Filters = { track: '', level: '', skills: [], difficulty: '', mode: '' }
export type Filterable = { track: string; level: string; topics: string[]; difficulty?: number | null; mode?: string }

export const TRACKS: [string, string][] = [['', 'Any role'], ['frontend', 'Frontend'], ['backend', 'Backend'], ['data-analyst', 'Data analyst']]
export const LEVELS: [string, string][] = [['', 'Any level'], ['entry', 'Entry'], ['junior', 'Junior'], ['mid', 'Mid-level'], ['senior', 'Senior'], ['lead', 'Lead']]
export const DIFFICULTIES: [string, string][] = [['', 'Any'], ['1', 'Easy'], ['2', 'Medium'], ['3', 'Hard']]
export const MODES: [string, string][] = [['', 'Any'], ['practice', 'Practise'], ['real', 'Real test']]
export const DIFFICULTY_LABEL: Record<number, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }

export function filterTemplates<T extends Filterable>(list: T[], f: Filters): T[] {
  return list.filter((t) =>
    (!f.track || t.track === f.track) && (!f.level || t.level === f.level) &&
    (!f.difficulty || String(t.difficulty ?? '') === f.difficulty) && (!f.mode || t.mode === f.mode) &&
    (f.skills.length === 0 || f.skills.some((s) => t.topics.includes(s))))
}

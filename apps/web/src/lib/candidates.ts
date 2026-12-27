import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { rpc } from './tests'
import type { ScoreResult } from './tests'

export type CandidateRow = {
  attempt: string; test_id: string; test: string; percent: number | null; passed: boolean | null; needs_review: boolean; result?: ScoreResult | null
  submitted_at: string; guest: boolean; name: string; email: string; profile: string | null
  track: string | null; level: string | null; place: string | null
  blur: number; paste: number
}
export type Candidates = { total: number; locked: number; rows: CandidateRow[] }
export type CandidateFilters = { test: string; result: 'all' | 'passed' | 'review'; min: number; sort: 'score' | 'recent' }

export const useCandidates = (f: CandidateFilters) =>
  useQuery({
    queryKey: ['candidates', f],
    queryFn: () => rpc<Candidates>('my_candidates', { p_test: f.test || null, p_result: f.result, p_min: f.min, p_sort: f.sort }),
    placeholderData: keepPreviousData,
    enabled: f.test !== '',
  })

export type DiscoverRow = {
  id: string; name: string; track: string | null; level: string | null; place: string | null; role: string | null
  skills: string[]; hits: number; has_cv: boolean; applied: string[]; saved: boolean
}
export type DiscoverFilters = { track: string; level: string; skills: string[]; page: number; applied: boolean; saved: boolean }

export const useDiscover = (f: DiscoverFilters) =>
  useQuery({
    queryKey: ['discover', 'people', f],
    queryFn: () => rpc<{ total: number; rows: DiscoverRow[]; locked?: number; locked_strong?: number; limited?: boolean; limit?: number }>('discover_people', { p_track: f.track, p_level: f.level, p_skills: f.skills, p_page: f.page, p_applied: f.applied, p_saved: f.saved }),
    placeholderData: keepPreviousData,
  })

/** Categories that have people (with counts) and the most common skills for the chosen category. */
export const useCategories = (track: string) =>
  useQuery({
    queryKey: ['discover', 'categories', track],
    queryFn: () => rpc<{ tracks: { name: string; n: number }[]; skills: { name: string; n: number }[] }>('discover_categories', { p_track: track }),
    placeholderData: keepPreviousData,
  })

export type Preview = {
  full: boolean; headline: string | null; summary: string | null; skills: string[] | null
  experience?: { title?: string; company?: string; period?: string }[] | null; education?: unknown[] | null
  links?: { label?: string; url?: string }[] | null; projects?: { title: string; description: string | null; url: string | null }[]
  hidden?: { skills: number; experience: number; education: number; projects: number }
  /** Pro recruiters: how many full CVs they have opened this month. `capped` means this one stayed short because the limit is used up. */
  quota?: { used: number; limit: number; resets: string } | null
  capped?: boolean
}
export const usePreview = (id: string, enabled: boolean) =>
  useQuery({ queryKey: ['candidate', id], queryFn: () => rpc<Preview | null>('candidate_preview', { p_candidate: id }), enabled })

export const LEVEL: Record<string, string> = { entry: 'Entry', junior: 'Junior', mid: 'Mid-level', senior: 'Senior', lead: 'Lead' }
export const TRACK: Record<string, string> = { frontend: 'Frontend', backend: 'Backend', 'data-analyst': 'Data analyst' }
export const trackLabel = (t: string) => TRACK[t] ?? (t.charAt(0).toUpperCase() + t.slice(1).replace(/[-_]/g, ' '))

export type Activity = {
  days: { d: string; n: number }[]; total: number; active_days: number; real_total?: number
  tests: { title: string; mode: 'practice' | 'real'; percent: number | null; passed: boolean | null; at: string; recruiter: boolean }[]
}
export const useMyActivity = () => useQuery({ queryKey: ['activity', 'me'], queryFn: () => rpc<Activity>('my_activity'), refetchOnMount: 'always' })
export const useCandidateActivity = (id: string) =>
  useQuery({ queryKey: ['activity', id], queryFn: () => rpc<Activity | null>('candidate_activity', { p_candidate: id }) })

export type TopicStat = { topic: string; asked: number; right: number; percent: number }
export const useMyTopics = () => useQuery({ queryKey: ['topics', 'me'], queryFn: () => rpc<TopicStat[]>('my_topics'), refetchOnMount: 'always' })
export const useCandidateTopics = (id: string) =>
  useQuery({ queryKey: ['topics', id], queryFn: () => rpc<{ full: boolean; topics: TopicStat[]; count?: number }>('candidate_topics', { p_candidate: id }) })

/** Best topics first, weakest last. A topic at 90% or more is never called weak. */
export function splitTopics(all: TopicStat[]): { strong: TopicStat[]; weak: TopicStat[] } {
  const n = all.length
  const strong = all.slice(0, Math.min(3, Math.ceil(n / 2)))
  const weak = all.slice(strong.length).slice(-Math.min(3, Math.floor(n / 2))).filter((t) => t.percent < 90).reverse()
  return { strong, weak }
}

export const savePerson = (id: string, saved: boolean) => rpc<void>('save_person', { p_candidate: id, p_saved: saved })

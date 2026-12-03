import { useQuery } from '@tanstack/react-query'
import { CvDetailsSchema, ProjectSchema, cleanUrl } from '../../../../packages/shared/src/index'
import type { CvDetails, ProjectInput } from '../../../../packages/shared/src/index'
import { supabase } from './supabase'

export const CV_KEY = ['cv'] as const
export const PROJECTS_KEY = ['projects'] as const
export const MAX_PROJECTS = 12

export type Project = ProjectInput & { id: string }

async function loadCv(userId: string): Promise<CvDetails | null> {
  if (!supabase) return null
  const { data, error } = await supabase.from('cv_profiles').select('headline, summary, skills, experience, education, links').eq('user_id', userId).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const parsed = CvDetailsSchema.safeParse(data)
  return parsed.success ? parsed.data : null
}

async function loadProjects(userId: string): Promise<Project[]> {
  if (!supabase) return []
  const { data, error } = await supabase.from('portfolio_projects').select('id, title, description, url, repo_url, tags').eq('user_id', userId).order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []).flatMap((r) => {
    const p = ProjectSchema.safeParse(r)
    return p.success ? [{ ...p.data, id: String(r.id) }] : []
  })
}

export const useCv = (userId: string) => useQuery({ queryKey: [...CV_KEY, userId], queryFn: () => loadCv(userId), staleTime: 60_000 })
export const useProjects = (userId: string) => useQuery({ queryKey: [...PROJECTS_KEY, userId], queryFn: () => loadProjects(userId), staleTime: 60_000 })

/** Saves the details the person approved. Returns an error message, or null. */
export async function saveCv(userId: string, cv: CvDetails): Promise<string | null> {
  if (!supabase) return 'Sign-in is not switched on yet.'
  const clean = CvDetailsSchema.parse({ ...cv, links: cv.links.map((l) => ({ label: l.label, url: cleanUrl(l.url) })).filter((l) => l.url) })
  const { error } = await supabase.from('cv_profiles').upsert({ user_id: userId, ...clean, approved_at: new Date().toISOString(), updated_at: new Date().toISOString() })
  return error ? 'Could not save that. Try again.' : null
}

export async function removeCv(userId: string): Promise<string | null> {
  if (!supabase) return 'Sign-in is not switched on yet.'
  const { error } = await supabase.from('cv_profiles').delete().eq('user_id', userId)
  return error ? 'Could not remove that. Try again.' : null
}

export async function saveProject(userId: string, input: ProjectInput, id?: string): Promise<string | null> {
  if (!supabase) return 'Sign-in is not switched on yet.'
  const parsed = ProjectSchema.safeParse({ ...input, url: cleanUrl(input.url), repo_url: cleanUrl(input.repo_url) })
  if (!parsed.success) return 'Give the project a title.'
  const { error } = id
    ? await supabase.from('portfolio_projects').update(parsed.data).eq('id', id).eq('user_id', userId)
    : await supabase.from('portfolio_projects').insert({ ...parsed.data, user_id: userId })
  return error ? 'Could not save that. Try again.' : null
}

export async function removeProject(userId: string, id: string): Promise<string | null> {
  if (!supabase) return 'Sign-in is not switched on yet.'
  const { error } = await supabase.from('portfolio_projects').delete().eq('id', id).eq('user_id', userId)
  return error ? 'Could not remove that. Try again.' : null
}

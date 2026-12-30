import { call } from './sim'
import type { CodeRun, CodeView } from './code'

export type ProjectBrief = { slug: string; title: string; track: string; version: number; stages: number; minutes: number; skills: { id: string; label: string }[] }
export type PackRow = { slug: string; name: string; area: string; status: string; projects: ProjectBrief[]; missing: string[]; simParts: number; minutes: number }
export type Available = ProjectBrief & { used: boolean }
export type PickedStage = { kit: string; kitTitle: string; id: string; title: string; kind: string; minutes: number; skills: string[] }

export const PACKS_KEY = ['admin', 'packs'] as const
export const listPacks = () => call<{ packs: PackRow[]; available: Available[] }>('GET', '/admin/packs')
export const addProject = (pack: string, kit: string) => call<{ ok: true }>('POST', `/admin/packs/${pack}/projects`, { kit })
export const removeProject = (pack: string, kit: string) => call<{ ok: true }>('POST', `/admin/packs/${pack}/projects/${kit}/remove`)
export const pickStages = (pack: string, skills: string[]) => call<{ stages: PickedStage[]; minutes: number }>('POST', `/admin/packs/${pack}/pick`, { skills })
export const previewPack = (pack: string, skills: string[]) => call<CodeView & { stages: (CodeView['stages'][number] & { kit: string })[] }>('POST', `/admin/packs/${pack}/preview`, { skills })
export const previewRun = (pack: string, kit: string, stage: string, code: string) => call<CodeRun>('POST', `/admin/packs/${pack}/preview/run`, { kit, stage, code })

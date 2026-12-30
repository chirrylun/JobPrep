import { supabase } from './supabase'
import { call } from './sim'

export type ScenarioRow = { slug: string; title: string; latest: number; status: string; published: number | null }
export type CheckRow = { at: 'shortest' | 'normal' | 'longest'; decisions: number; random: number; greedy: number; strong: number; trick: string; trickScore: number; warnings: string[] }
export type CheckReply = { ok: true; report: CheckRow[] } | { ok: false; errors: string[] }
export type SaveReply = { ok: true; slug: string; version: number; status: string; report: CheckRow[] | null }
export type PackModule = { slug: string; weight: number; skills?: string[]; /** 'code' means the slug names a project, not a scenario. */ kind?: 'code' }
export type AdminPack = {
  slug: string; name: string; area: string; level: string; aliases: string[]; modules: PackModule[]
  minutes: number; status: 'draft' | 'published'; min_minutes: number; max_minutes: number; ready: boolean; made: number
}

export const SCENARIOS_KEY = ['admin', 'sim-scenarios'] as const
export const PACKS_KEY = ['admin', 'role-packs'] as const

export const listScenarios = () => call<{ scenarios: ScenarioRow[] }>('GET', '/admin/sim/scenarios').then((r) => r.scenarios)
export const getScenario = (slug: string) => call<{ version: number; status: string; content: unknown; check_report: CheckRow[] | null }>('GET', `/admin/sim/scenarios/${slug}`)
export const checkScenarioText = (content: unknown) => call<CheckReply>('POST', '/admin/sim/check', { content })
export const saveScenario = (content: unknown, publish: boolean) => call<SaveReply>('POST', '/admin/sim/save', { content, publish })

function db() {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}
export async function listPacks(): Promise<AdminPack[]> {
  const { data, error } = await db().rpc('admin_role_packs')
  if (error) throw error
  return data as AdminPack[]
}
export async function savePack(p: { slug: string; name: string; area: string; level: string; aliases: string[]; modules: PackModule[]; minutes: number; status: 'draft' | 'published' }): Promise<string | null> {
  const { error } = await db().rpc('admin_save_role_pack', { p })
  if (!error) return null
  if (error.message.includes('modules not published')) return 'Publish every scenario in this test first.'
  if (error.message.includes('slug')) return 'The short name needs lower case letters, numbers and dashes.'
  if (error.message.includes('name')) return 'Add a name.'
  if (error.message.includes('modules')) return 'Add up to four scenarios, each with a weight above 0.'
  return 'Could not save.'
}
export async function deletePack(slug: string): Promise<string | null> {
  const { error } = await db().rpc('admin_delete_role_pack', { p_slug: slug })
  return error ? 'Could not delete.' : null
}

/** A small valid scenario to start from. Copy it, change the words and numbers, then press Check. */
export const STARTER = {
  schemaVersion: 1,
  id: 'my_scenario',
  version: 1,
  title: 'A day in the job',
  brief: 'Write two or three plain sentences telling the person what the job is and what to do.',
  length: { secondsPerDecision: 30, min: 6, max: 30, reference: 12 },
  stats: [
    { key: 'waiting', label: 'Waiting (hours)', scope: 'thing', format: 'number', visible: true },
    { key: 'open', label: 'Open', scope: 'thing', format: 'number', visible: false },
    { key: 'solved', label: 'Done', scope: 'world', format: 'number', visible: true },
  ],
  world: { solved: 0 },
  things: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `t${n}`, name: `Task ${n}`, stats: { waiting: { min: 1, max: 30, step: 1 }, open: 1 } })),
  actions: [
    { id: 'do', label: 'Do it now', applies: 'thing', when: { cmp: 'eq', a: { ref: 'self.open' }, b: 1 }, effects: [{ do: 'set', stat: 'open', value: 0 }, { do: 'add', stat: 'solved', on: 'world', value: 1 }] },
    { id: 'pass', label: 'Pass it on', applies: 'thing', when: { cmp: 'eq', a: { ref: 'self.open' }, b: 1 }, effects: [{ chance: 0.5, then: [{ do: 'set', stat: 'open', value: 0 }, { do: 'add', stat: 'solved', on: 'world', value: 1 }] }] },
  ],
  rules: [{ id: 'age', when: { cmp: 'eq', a: { ref: 'self.open' }, b: 1 }, effects: [{ do: 'add', stat: 'waiting', value: 2 }] }],
  scoring: {
    outcomes: [{ id: 'done', label: 'Tasks done', value: { ref: 'world.solved' }, floor: 0, ceiling: 12 }],
    skills: [{ id: 'oldest', label: 'Oldest first', floor: 0, ceiling: 6 }],
    behaviours: [{ skill: 'oldest', when: { all: [{ action: 'do' }, { cmp: 'gt', a: { ref: 'self.waiting' }, b: 15 }] }, points: 1 }],
  },
}

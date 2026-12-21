import { TRACKS } from '../components/templateFilter'
import type { AvailableTest, RolePack } from '../lib/tests'

/** One role a recruiter can hire for. Either a group of technical tests, or one ready-made role test. */
export type RoleOption = { key: string; name: string; area: string; track?: string; slug?: string; hint: string }

export function roleOptions(tests: AvailableTest[], packs: RolePack[]): RoleOption[] {
  const tech = TRACKS.filter(([v]) => v).map(([v, name]): RoleOption => {
    const n = tests.filter((t) => t.track === v).length
    return { key: `track:${v}`, name, area: 'Engineering', track: v, hint: n === 1 ? '1 test' : `${n} tests` }
  }).filter((o) => o.hint !== '0 tests')
  const roles = packs.map((p): RoleOption => ({ key: `pack:${p.slug}`, name: p.name, area: p.area, slug: p.slug, hint: 'Ready-made test' }))
  return [...roles, ...tech]
}

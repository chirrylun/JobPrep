import { useMemo } from 'react'
import FilterBar, { Group, Segmented, SkillPicker } from './FilterBar'
import type { ActiveFilter } from './FilterBar'
import { DIFFICULTIES, LEVELS, MODES, NO_FILTERS, TRACKS } from './templateFilter'
import type { Filterable, Filters } from './templateFilter'

const name = (list: [string, string][], v: string) => list.find(([k]) => k === v)?.[1] ?? v

/**
 * Role (and Practise/Real, for admins) stay on show. Level, difficulty and skills open under "More filters".
 * Skills offered are the ones that appear in `items`, most common first.
 */
export default function TemplateFilters({ items, value, onChange, showMode = false }: { items: Filterable[]; value: Filters; onChange: (f: Filters) => void; showMode?: boolean }) {
  const skills = useMemo(() => {
    const n = new Map<string, number>()
    for (const t of items) for (const s of t.topics) n.set(s, (n.get(s) ?? 0) + 1)
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([s]) => s)
  }, [items])
  const set = (p: Partial<Filters>) => onChange({ ...value, ...p })
  // Role and type are on show already, so only the hidden ones are counted and listed as chips.
  const active: ActiveFilter[] = [
    ...(value.level ? [{ key: 'level', label: name(LEVELS, value.level), onRemove: () => set({ level: '' }) }] : []),
    ...(value.difficulty ? [{ key: 'diff', label: name(DIFFICULTIES, value.difficulty), onRemove: () => set({ difficulty: '' }) }] : []),
    ...value.skills.map((s) => ({ key: `s-${s}`, label: s, onRemove: () => set({ skills: value.skills.filter((x) => x !== s) }) })),
  ]
  const anyOn = active.length > 0 || !!value.track || !!value.mode
  return (
    <FilterBar
      active={active}
      onClear={() => onChange(NO_FILTERS)}
      lead={<>
        {showMode && <Segmented label="Type" value={value.mode} onChange={(mode) => set({ mode })} options={MODES.map(([v, l]): [string, string] => [v, v === '' ? 'All types' : l])} />}
        <Segmented label="Role" value={value.track} onChange={(track) => set({ track })} options={TRACKS.map(([v, l]): [string, string] => [v, v === '' ? 'All roles' : l])} />
      </>}
      aside={anyOn && !active.length ? <button type="button" className="text-sm font-semibold text-muted underline" onClick={() => onChange(NO_FILTERS)}>Clear</button> : undefined}
    >
      <Group label="Level" value={value.level} options={LEVELS.map(([v, l]): [string, string] => [v, v === '' ? 'Any' : l])} onChange={(level) => set({ level })} />
      <Group label="Difficulty" value={value.difficulty} options={DIFFICULTIES} onChange={(difficulty) => set({ difficulty })} />
      <SkillPicker skills={skills} value={value.skills} onChange={(s) => set({ skills: s })} />
    </FilterBar>
  )
}

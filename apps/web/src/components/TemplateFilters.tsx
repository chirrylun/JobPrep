import { useMemo, useState } from 'react'
import { DIFFICULTIES, LEVELS, MODES, NO_FILTERS, TRACKS } from './templateFilter'
import type { Filterable, Filters } from './templateFilter'

const pill = (on: boolean) =>
  `rounded-full border px-4 py-1.5 text-sm font-semibold transition ${on ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`

function Row({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="w-16 text-xs font-bold uppercase tracking-wide text-muted">{label}</span>
      {options.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} className={pill(value === v)} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  )
}

/** Role, level, difficulty and skill filters (plus practise or test, when `showMode` is set). Skills offered are the ones that appear in `items`. */
export default function TemplateFilters({ items, value, onChange, showMode = false }: { items: Filterable[]; value: Filters; onChange: (f: Filters) => void; showMode?: boolean }) {
  const [all, setAll] = useState(false)
  const skills = useMemo(() => {
    const n = new Map<string, number>()
    for (const t of items) for (const s of t.topics) n.set(s, (n.get(s) ?? 0) + 1)
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([s]) => s)
  }, [items])
  const shown = all ? skills : skills.slice(0, 10)
  const active = value.track || value.level || value.difficulty || value.mode || value.skills.length > 0
  const toggle = (s: string) => onChange({ ...value, skills: value.skills.includes(s) ? value.skills.filter((x) => x !== s) : [...value.skills, s] })
  return (
    <div className="space-y-3 rounded-3xl border border-line bg-white p-5">
      {showMode && <Row label="Type" options={MODES} value={value.mode} onChange={(mode) => onChange({ ...value, mode })} />}
      <Row label="Role" options={TRACKS} value={value.track} onChange={(track) => onChange({ ...value, track })} />
      <Row label="Level" options={LEVELS} value={value.level} onChange={(level) => onChange({ ...value, level })} />
      <Row label="Difficulty" options={DIFFICULTIES} value={value.difficulty} onChange={(difficulty) => onChange({ ...value, difficulty })} />
      {skills.length > 0 && (
        <div role="group" aria-label="Skills" className="flex flex-wrap items-center gap-2">
          <span className="w-16 text-xs font-bold uppercase tracking-wide text-muted">Skill</span>
          {shown.map((s) => <button key={s} type="button" aria-pressed={value.skills.includes(s)} className={pill(value.skills.includes(s))} onClick={() => toggle(s)}>{s}</button>)}
          {skills.length > 10 && <button type="button" className="text-sm font-semibold underline" onClick={() => setAll(!all)}>{all ? 'Fewer' : `${skills.length - 10} more`}</button>}
        </div>
      )}
      {active && <button type="button" className="text-sm font-semibold underline" onClick={() => onChange(NO_FILTERS)}>Clear filters</button>}
    </div>
  )
}

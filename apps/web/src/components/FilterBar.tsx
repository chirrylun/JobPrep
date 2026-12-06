import { useId, useMemo, useState } from 'react'
import type { ReactNode } from 'react'

const pill = (on: boolean) =>
  `rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${on ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`

/** Pill-shaped switch between a few options. The first things people reach for sit in this. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap rounded-full bg-chip p-1">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${value === v ? 'bg-ink text-paper' : 'text-muted hover:text-ink'}`}>{l}</button>
      ))}
    </div>
  )
}

/** A named group of single-choice pills inside the panel. */
export function Group({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div role="group" aria-label={label} className="space-y-2">
      <p className="text-xs font-bold uppercase tracking-wide text-muted">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} className={pill(value === v)} onClick={() => onChange(v)}>{l}</button>)}
      </div>
    </div>
  )
}

/** Pick skills: the most common ones as pills, a search box for the rest. Picked skills stay on show. */
export function SkillPicker({ skills, value, onChange, empty = 'Skills show up here as they are added.' }: { skills: string[]; value: string[]; onChange: (v: string[]) => void; empty?: string }) {
  const [q, setQ] = useState('')
  const id = useId()
  const toggle = (s: string) => onChange(value.includes(s) ? value.filter((x) => x !== s) : [...value, s])
  const needle = q.trim().toLowerCase()
  const shown = useMemo(() => {
    if (needle) return skills.filter((s) => s.toLowerCase().includes(needle)).slice(0, 24)
    return [...new Set([...value, ...skills.slice(0, 10)])]
  }, [skills, value, needle])
  return (
    <div role="group" aria-labelledby={id} className="space-y-2">
      <p id={id} className="text-xs font-bold uppercase tracking-wide text-muted">Skills</p>
      {skills.length === 0 && value.length === 0 ? <p className="text-sm text-muted">{empty}</p> : (
        <>
          {skills.length > 10 && (
            <input type="search" aria-label="Search skills" placeholder={`Search ${skills.length} skills`} value={q} onChange={(e) => setQ(e.target.value)}
              className="w-full max-w-xs rounded-full border border-line bg-white px-4 py-2 text-sm outline-none focus:border-ink" />
          )}
          <div className="flex flex-wrap gap-2">
            {shown.map((s) => <button key={s} type="button" aria-pressed={value.includes(s)} className={pill(value.includes(s))} onClick={() => toggle(s)}>{s}</button>)}
            {needle && shown.length === 0 && <span className="text-sm text-muted">No skill called that.</span>}
          </div>
        </>
      )}
    </div>
  )
}

export type ActiveFilter = { key: string; label: string; onRemove: () => void }

/**
 * One tidy filter area for every list.
 *  - `lead`: the one or two choices people use most, always on show.
 *  - `children`: everything else, tucked behind a "More filters" button that shows how many are on.
 *  - `active`: what is switched on, as chips you can tap away, so nothing is hidden by the closed panel.
 */
export default function FilterBar({ lead, children, active, onClear, aside }: { lead?: ReactNode; children?: ReactNode; active: ActiveFilter[]; onClear: () => void; aside?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const panel = useId()
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {lead}
        {children && (
          <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition ${open ? 'border-ink' : 'border-line hover:border-ink'} bg-white`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></svg>
            More filters
            {active.length > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-xs text-paper">{active.length}</span>}
          </button>
        )}
        {aside && <div className="ml-auto">{aside}</div>}
      </div>
      {open && children && <div id={panel} className="space-y-5 rounded-3xl border border-line bg-white p-5">{children}</div>}
      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Filters on">
          {active.map((a) => (
            <button key={a.key} type="button" onClick={a.onRemove} aria-label={`Remove filter: ${a.label}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-chip px-3 py-1 text-sm font-semibold hover:bg-chip-active">
              {a.label}<span aria-hidden="true" className="text-muted">×</span>
            </button>
          ))}
          <button type="button" className="text-sm font-semibold text-muted underline" onClick={onClear}>Clear all</button>
        </div>
      )}
    </div>
  )
}

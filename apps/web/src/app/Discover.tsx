import { useState } from 'react'
import { Card } from './Card'
import { Button } from '../components/Button'
import { Head } from './filters'
import FilterBar, { Group, Segmented, SkillPicker } from '../components/FilterBar'
import CandidateProfile from './CandidateProfile'
import { LEVEL, trackLabel, useCategories, useDiscover } from '../lib/candidates'
import type { DiscoverFilters, DiscoverRow } from '../lib/candidates'

const PAGE = 18
const EMPTY: DiscoverFilters = { track: '', level: '', skills: [], page: 0, applied: false }

/** A plain word instead of a number: how many of the skills you picked this person has. */
function matchLabel(hits: number, picked: number): string | null {
  if (picked === 0) return null
  const share = hits / picked
  return share >= 0.75 ? 'Strong match' : share >= 0.5 ? 'Good match' : 'Partial match'
}

/** Matched skills first, then the rest. Three at most, so a card stays easy to read. */
function chips(c: DiscoverRow, picked: string[]) {
  const first = c.skills.filter((s) => picked.includes(s))
  const rest = c.skills.filter((s) => !picked.includes(s))
  const all = [...first, ...rest]
  return { shown: all.slice(0, 3), more: Math.max(all.length - 3, 0) }
}

/** Browse job seekers who chose to be visible. Pick a category, then the skills you need. */
export default function Discover() {
  const [f, setF] = useState<DiscoverFilters>(EMPTY)
  const [open, setOpen] = useState<string | null>(null)
  const cats = useCategories(f.track).data
  const { data, isLoading, error, isFetching } = useDiscover(f)
  const set = (p: Partial<DiscoverFilters>) => setF((x) => ({ ...x, page: 0, ...p }))
  const filtered = f.track !== '' || f.level !== '' || f.skills.length > 0
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1
  const everyone = (cats?.tracks ?? []).reduce((a, t) => a + t.n, 0)

  return (
    <div className="fade-up space-y-6">
      <Head kicker="Discover" title="Discover" text="Job seekers who chose to be seen. People matching more of your skills come first." />

      <Segmented label="Who to show" value={f.applied ? 'applied' : 'all'} onChange={(v) => set({ applied: v === 'applied' })}
        options={[['all', 'Everyone'], ['applied', 'Applied to my jobs']]} />

      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 text-sm font-semibold text-muted">
          Category
          <select value={f.track} onChange={(e) => set({ track: e.target.value, skills: [] })}
            className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink outline-none focus:border-ink">
            <option value="">All categories{everyone ? ` (${everyone})` : ''}</option>
            {(cats?.tracks ?? []).map((t) => <option key={t.name} value={t.name}>{trackLabel(t.name)} ({t.n})</option>)}
          </select>
        </label>
      </div>

      <SkillPicker skills={(cats?.skills ?? []).map((s) => s.name)} value={f.skills} onChange={(skills) => set({ skills })} empty="Skills show up here as people add them." />

      <FilterBar
        active={[
          ...(f.level ? [{ key: 'level', label: LEVEL[f.level] ?? f.level, onRemove: () => set({ level: '' }) }] : []),
        ]}
        onClear={() => setF({ ...EMPTY, applied: f.applied })}
      >
        <Group label="Level" value={f.level} onChange={(level) => set({ level })} options={[['', 'Any'], ...Object.entries(LEVEL) as [string, string][]]} />
      </FilterBar>

      {isLoading && <p className="text-muted">Loading…</p>}
      {error && <p role="alert" className="font-semibold text-accent">Could not load candidates.</p>}
      {data && <p className="text-sm font-semibold text-muted">{data.total} {data.total === 1 ? 'person' : 'people'}{f.skills.length > 1 ? ', best matches first' : ''}</p>}
      {data && data.rows.length === 0 && <Card><p className="text-lg text-muted">{filtered ? 'No one matches that yet. Try fewer filters.' : f.applied ? 'No visible job seeker has applied to one of your jobs yet.' : 'No one has chosen to be visible yet.'}</p></Card>}

      <ul className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${isFetching ? 'opacity-60' : ''}`}>
        {data?.rows.map((c) => {
          const label = matchLabel(c.hits, f.skills.length)
          const { shown, more } = chips(c, f.skills)
          return (
            <li key={c.id} className={`min-w-0 rounded-3xl border bg-white p-5 ${open === c.id ? 'border-ink sm:col-span-2' : 'border-line'}`}>
              {c.applied.length > 0 && (
                <p className="mb-3 inline-flex max-w-full items-center gap-1.5 rounded-full bg-leaf-soft px-3 py-1 text-xs font-bold text-leaf">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
                  <span className="truncate">Applied to {c.applied.length === 1 ? c.applied[0] : `${c.applied.length} of your jobs`}</span>
                </p>
              )}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-extrabold">{c.name}</p>
                  <p className="text-sm text-muted">{c.role ?? [c.level && LEVEL[c.level], c.track && trackLabel(c.track)].filter(Boolean).join(' ')}</p>
                  <p className="text-sm text-muted">{[c.level && LEVEL[c.level], c.place].filter(Boolean).join(' · ')}</p>
                </div>
                {label && <p className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${label === 'Strong match' ? 'bg-leaf-soft text-leaf' : 'bg-chip text-muted'}`}>{label}</p>}
              </div>
              {shown.length > 0 && (
                <p className="mt-3 flex flex-wrap gap-1.5">
                  {shown.map((s) => <span key={s} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${f.skills.includes(s) ? 'bg-leaf-soft text-leaf' : 'bg-chip text-muted'}`}>{s}</span>)}
                  {more > 0 && <span className="px-1 text-xs text-muted">+{more}</span>}
                </p>
              )}
              {c.has_cv && <p className="mt-2 text-xs font-semibold text-muted">CV added</p>}
              <div className="mt-3 border-t border-line pt-3">
                <button type="button" aria-expanded={open === c.id} className="text-sm font-semibold underline" onClick={() => setOpen(open === c.id ? null : c.id)}>
                  {open === c.id ? 'Hide profile' : 'View profile'}
                </button>
                {open === c.id && <div className="mt-3"><CandidateProfile id={c.id} /></div>}
              </div>
            </li>
          )
        })}
      </ul>

      {data && data.total > PAGE && (
        <div className="flex items-center gap-3">
          <Button variant="ghost" disabled={f.page === 0} onClick={() => setF({ ...f, page: f.page - 1 })}>Previous</Button>
          <span className="text-sm text-muted">Page {f.page + 1} of {pages}</span>
          <Button variant="ghost" disabled={f.page + 1 >= pages} onClick={() => setF({ ...f, page: f.page + 1 })}>Next</Button>
        </div>
      )}
    </div>
  )
}

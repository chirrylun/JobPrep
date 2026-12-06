import { useState } from 'react'
import { Card } from './Card'
import { Button } from '../components/Button'
import { Head } from './filters'
import FilterBar, { Group, Segmented, SkillPicker } from '../components/FilterBar'
import CandidateProfile from './CandidateProfile'
import { LEVEL, TRACK, useDiscover, useFacets } from '../lib/candidates'
import type { DiscoverFilters } from '../lib/candidates'

const PAGE = 18

/** Browse job seekers who chose to be visible. Pick a role, then the skills you need. */
export default function Discover() {
  const [f, setF] = useState<DiscoverFilters>({ track: '', level: '', skills: [], min: 0, page: 0, mine: false })
  const [open, setOpen] = useState<string | null>(null)
  const facets = useFacets(f.track).data?.skills ?? []
  const { data, isLoading, error, isFetching } = useDiscover(f)
  const set = (p: Partial<DiscoverFilters>) => setF((x) => ({ ...x, page: 0, ...p }))
  const toggle = (s: string) => set({ skills: f.skills.includes(s) ? f.skills.filter((x) => x !== s) : [...f.skills, s] })
  const filtered = f.track !== '' || f.level !== '' || f.skills.length > 0 || f.min > 0
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1

  return (
    <div className="fade-up space-y-6">
      <Head kicker="Discover" title="Discover" text="Job seekers who chose to be seen. Anyone matching more of your skills comes first." />

      <div role="radiogroup" aria-label="Who to show" className="inline-flex rounded-full bg-chip p-1">
        {([[false, 'All job seekers'], [true, 'Took my tests']] as const).map(([v, l]) => (
          <button key={l} type="button" role="radio" aria-checked={f.mine === v} onClick={() => set({ mine: v })}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${f.mine === v ? 'bg-ink text-paper' : 'text-muted hover:text-ink'}`}>{l}</button>
        ))}
      </div>

      <FilterBar
        active={[
          ...(f.level ? [{ key: 'level', label: LEVEL[f.level] ?? f.level, onRemove: () => set({ level: '' }) }] : []),
          ...f.skills.map((s) => ({ key: `s-${s}`, label: s, onRemove: () => toggle(s) })),
          ...(f.min > 0 ? [{ key: 'min', label: `${f.min}%+ best score`, onRemove: () => set({ min: 0 }) }] : []),
        ]}
        onClear={() => setF({ track: '', level: '', skills: [], min: 0, page: 0, mine: f.mine })}
        lead={<Segmented label="Role" value={f.track} onChange={(track) => set({ track, skills: [] })} options={[['', 'All roles'], ...Object.entries(TRACK) as [string, string][]]} />}
      >
        <Group label="Level" value={f.level} onChange={(level) => set({ level })} options={[['', 'Any'], ...Object.entries(LEVEL) as [string, string][]]} />
        <SkillPicker skills={facets.map((s) => s.name)} value={f.skills} onChange={(skills) => set({ skills })} empty="Skills show up here as people add them." />
        <Group label="Best test score" value={String(f.min)} onChange={(v) => set({ min: Number(v) })} options={[['0', 'Any'], ['50', '50%+'], ['70', '70%+'], ['90', '90%+']]} />
      </FilterBar>

      {isLoading && <p className="text-muted">Loading…</p>}
      {error && <p role="alert" className="font-semibold text-accent">Could not load candidates.</p>}
      {data && <p className="text-sm font-semibold text-muted">{data.total} {data.total === 1 ? 'person' : 'people'}{f.skills.length > 1 ? ' matching at least one skill' : ''}</p>}
      {data && data.rows.length === 0 && <Card><p className="text-lg text-muted">{filtered ? 'No one matches that yet. Try fewer filters.' : f.mine ? 'No visible job seeker has taken one of your tests yet.' : 'No one has chosen to be visible yet.'}</p></Card>}

      <ul className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${isFetching ? 'opacity-60' : ''}`}>
        {data?.rows.map((c) => (
          <li key={c.id} className={`min-w-0 rounded-3xl border bg-white p-5 ${open === c.id ? 'border-ink sm:col-span-2' : 'border-line'}`}>
            {c.touched.length > 0 && (
              <p className="mb-3 inline-flex max-w-full items-center gap-1.5 rounded-full bg-leaf-soft px-3 py-1 text-xs font-bold text-leaf">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
                <span className="truncate">Took your test{c.touched.length === 1 ? `: ${c.touched[0]}` : `s (${c.touched.length})`}</span>
              </p>
            )}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-extrabold">{c.name}</p>
                <p className="text-sm text-muted">{c.role ?? [c.level && LEVEL[c.level], c.track && TRACK[c.track]].filter(Boolean).join(' ')}</p>
                <p className="text-sm text-muted">{[c.level && LEVEL[c.level], c.place].filter(Boolean).join(' · ')}</p>
              </div>
              {c.best !== null && <div className="text-right"><p className="text-2xl font-extrabold leading-none">{c.best}%</p><p className="mt-1 text-xs text-muted">best test</p></div>}
            </div>
            {c.skills.length > 0 && (
              <p className="mt-3 flex flex-wrap gap-1.5">
                {c.skills.map((s) => <span key={s} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${f.skills.includes(s) ? 'bg-leaf-soft text-leaf' : 'bg-chip text-muted'}`}>{s}</span>)}
                {c.more > 0 && <span className="px-1 text-xs text-muted">+{c.more}</span>}
              </p>
            )}
            <div className="mt-3 border-t border-line pt-3">
              <button type="button" aria-expanded={open === c.id} className="text-sm font-semibold underline" onClick={() => setOpen(open === c.id ? null : c.id)}>
                {open === c.id ? 'Hide profile' : 'View profile'}
              </button>
              {open === c.id && c.touched.length > 1 && <p className="mt-3 text-sm text-muted">Took: {c.touched.join(', ')}</p>}
              {open === c.id && <div className="mt-3"><CandidateProfile id={c.id} /></div>}
            </div>
          </li>
        ))}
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

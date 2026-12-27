import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Card } from './Card'
import Upsell from './Upsell'
import { Button } from '../components/Button'
import { Head } from './filters'
import FilterBar, { Group, Segmented, SkillPicker } from '../components/FilterBar'
import CandidateProfile from './CandidateProfile'
import { LEVEL, savePerson, trackLabel, useCategories, useDiscover } from '../lib/candidates'
import { MY_JOBS_KEY, setJobMatch, useMyJobs } from '../lib/jobs'
import JobMatch from './JobMatch'
import { useQueryClient } from '@tanstack/react-query'
import type { DiscoverFilters, DiscoverRow } from '../lib/candidates'

const PAGE = 18
const EMPTY: DiscoverFilters = { track: '', level: '', skills: [], page: 0, applied: false, saved: false }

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
  const [jobId, setJobId] = useState('')
  const [editing, setEditing] = useState(false)
  const qc = useQueryClient()
  const jobs = (useMyJobs().data ?? []).filter((j) => j.status === 'open')
  const job = jobs.find((j) => j.id === jobId) ?? null
  const [params] = useSearchParams()
  const wanted = params.get('job') ?? ''
  const cats = useCategories(f.track).data
  const { data, isLoading, error, isFetching } = useDiscover(f)
  const set = (p: Partial<DiscoverFilters>) => setF((x) => ({ ...x, page: 0, ...p }))
  // Arriving from the home page with a job picked.
  useEffect(() => {
    if (wanted && !jobId && jobs.some((j) => j.id === wanted)) pickJob(wanted)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, jobs.length])
  const filtered = f.track !== '' || f.level !== '' || f.skills.length > 0
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1
  function pickJob(id: string) {
    setJobId(id); setEditing(false)
    const j = jobs.find((x) => x.id === id)
    setF((x) => ({ ...x, page: 0, track: j?.track ?? '', level: j?.level ?? '', skills: j?.skills ?? [] }))
  }
  async function saveMatch(track: string, skills: string[]) {
    if (!job) return
    await setJobMatch(job.id, track, skills)
    await qc.invalidateQueries({ queryKey: MY_JOBS_KEY })
    setF((x) => ({ ...x, page: 0, track, skills }))
  }
  async function toggleSave(c: { id: string; saved: boolean }) {
    await savePerson(c.id, !c.saved)
    await qc.invalidateQueries({ queryKey: ['discover', 'people'] })
  }

  return (
    <div className="fade-up space-y-6">
      <Head kicker="Discover" title="Discover" text="Job seekers who chose to be seen. People matching more of your skills come first." />

      {jobs.length > 0 && (
        <div className="space-y-3">
          <label className="inline-flex flex-wrap items-center gap-2 text-sm font-semibold text-muted">
            Find people for
            <select value={jobId} onChange={(e) => pickJob(e.target.value)}
              className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink outline-none focus:border-ink">
              <option value="">Any role</option>
              {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}{j.location ? ` (${j.location})` : ''}</option>)}
            </select>
          </label>
          {job && job.skills.length === 0 && !editing && (
            <p className="text-sm text-muted">This job has no category or skills yet, so we cannot match people to it. <button type="button" className="font-semibold text-ink underline" onClick={() => setEditing(true)}>Add them</button></p>
          )}
          {job && (editing || (job.skills.length > 0 && editing)) && (
            <MatchEditor track={job.track} skills={job.skills} onSave={(t, s) => saveMatch(t, s).then(() => setEditing(false))} onCancel={() => setEditing(false)} />
          )}
          {job && job.skills.length > 0 && !editing && <button type="button" className="text-sm font-semibold text-muted underline" onClick={() => setEditing(true)}>Change this job's category and skills</button>}
        </div>
      )}

      <Segmented label="Who to show" value={f.applied ? 'applied' : f.saved ? 'saved' : 'all'} onChange={(v) => set({ applied: v === 'applied', saved: v === 'saved' })}
        options={[['all', 'Everyone'], ['applied', 'Applied to my jobs'], ['saved', 'Saved']]} />

      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 text-sm font-semibold text-muted">
          Category
          <select value={f.track} onChange={(e) => set({ track: e.target.value, skills: [] })}
            className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink outline-none focus:border-ink">
            <option value="">All categories</option>
            {(cats?.tracks ?? []).map((t) => <option key={t.name} value={t.name}>{trackLabel(t.name)}</option>)}
          </select>
        </label>
      </div>

      <SkillPicker skills={(cats?.skills ?? []).map((s) => s.name)} value={f.skills} onChange={(skills) => set({ skills })} empty="Skills show up here as people add them." />

      <FilterBar
        active={[
          ...(f.level ? [{ key: 'level', label: LEVEL[f.level] ?? f.level, onRemove: () => set({ level: '' }) }] : []),
        ]}
        onClear={() => setF({ ...EMPTY, applied: f.applied, saved: f.saved })}
      >
        <Group label="Level" value={f.level} onChange={(level) => set({ level })} options={[['', 'Any'], ...Object.entries(LEVEL) as [string, string][]]} />
      </FilterBar>

      {isLoading && <p className="text-muted">Loading…</p>}
      {error && <p role="alert" className="font-semibold text-accent">Could not load candidates.</p>}
      {data && <p className="text-sm font-semibold text-muted">{data.total} {data.total === 1 ? 'person' : 'people'}{data.limited && (data.locked ?? 0) > 0 ? `, showing your best ${data.limit}` : f.skills.length > 1 ? ', best matches first' : ''}</p>}
      {data && data.rows.length === 0 && <Card><p className="text-lg text-muted">{filtered ? 'No one matches that yet. Try fewer filters.' : f.saved ? 'You have not saved anyone yet.' : f.applied ? 'No visible job seeker has applied to one of your jobs yet.' : 'No one has chosen to be visible yet.'}</p></Card>}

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
                <button type="button" aria-pressed={c.saved} className="float-right text-sm font-semibold underline" onClick={() => void toggleSave(c)}>{c.saved ? 'Saved' : 'Save'}</button>
                {open === c.id && <div className="mt-3"><CandidateProfile id={c.id} /></div>}
              </div>
            </li>
          )
        })}
      </ul>

      {data?.limited && (data.locked ?? 0) > 0 && (
        <Upsell
          title={`${data.locked} more ${data.locked === 1 ? 'person matches' : 'people match'}`}
          text={`${(data.locked_strong ?? 0) > 0 ? `${data.locked_strong} of them ${data.locked_strong === 1 ? 'is a strong match' : 'are strong matches'} for the skills you picked. ` : ''}The free plan lists your best ${data.limit}. Pro lists everyone and opens up to 25 full CVs a month. ${f.skills.length === 0 ? 'Picking skills first puts the right people at the top.' : ''}`.trim()}
        />
      )}

      {data && !data.limited && data.total > PAGE && (
        <div className="flex items-center gap-3">
          <Button variant="ghost" disabled={f.page === 0} onClick={() => setF({ ...f, page: f.page - 1 })}>Previous</Button>
          <span className="text-sm text-muted">Page {f.page + 1} of {pages}</span>
          <Button variant="ghost" disabled={f.page + 1 >= pages} onClick={() => setF({ ...f, page: f.page + 1 })}>Next</Button>
        </div>
      )}
    </div>
  )
}

function MatchEditor({ track, skills, onSave, onCancel }: { track: string; skills: string[]; onSave: (t: string, s: string[]) => Promise<void>; onCancel: () => void }) {
  const [t, setT] = useState(track)
  const [s, setS] = useState(skills)
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-4 rounded-3xl border border-line bg-white p-5">
      <JobMatch track={t} skills={s} onTrack={setT} onSkills={setS} />
      <div className="flex gap-3">
        <Button disabled={busy || !t} onClick={() => { setBusy(true); void onSave(t, s).finally(() => setBusy(false)) }}>{busy ? 'Saving…' : 'Save'}</Button>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  )
}

import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Card } from './Card'
import { Head } from './filters'
import FilterBar, { Group, Segmented } from '../components/FilterBar'
import CandidateProfile from './CandidateProfile'
import BulkEmail from './BulkEmail'
import { LEVEL, TRACK, useCandidates } from '../lib/candidates'
import type { CandidateFilters } from '../lib/candidates'
import { useLaunchedTests } from '../lib/tests'
import { BandChip, ScoreDetail } from '../components/RoleScore'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** Everyone who took one of this recruiter's tests, best first. */
export default function Candidates() {
  const [params, setParams] = useSearchParams()
  const [f, setF] = useState<CandidateFilters>({ test: params.get('test') ?? '', result: 'all', min: 0, sort: 'score' })
  const [open, setOpen] = useState<string | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [composing, setComposing] = useState(false)
  const [tab, setTab] = useState<'all' | 'left' | 'stayed'>('all')
  const tests = useLaunchedTests().data ?? []
  const { data, isLoading, error } = useCandidates(f)
  const set = (p: Partial<CandidateFilters>) => setF((x) => ({ ...x, ...p }))
  const pick = (id: string) => { setTab('all'); setOpen(null); setPicked(new Set()); setComposing(false); setF({ test: id, result: 'all', min: 0, sort: 'score' }); setParams(id ? { test: id } : {}) }
  const chosen = tests.find((t) => t.id === f.test)
  const filtered = f.result !== 'all' || f.min > 0 || tab !== 'all'
  // The tab filter runs here, on the people already loaded, so it never changes what the free plan counts.
  const rows = (chosen ? data?.rows ?? [] : []).filter((x) => tab === 'all' || (tab === 'left' ? x.blur > 0 : x.blur === 0))
  // One address per person, even if they took the test twice.
  const reachable = [...new Map(rows.filter((x) => x.email).map((x) => [x.email!.toLowerCase(), { email: x.email!.toLowerCase(), name: x.name, attempt: x.attempt }])).values()]
  const chosenPeople = reachable.filter((r) => picked.has(r.email))
  const allPicked = reachable.length > 0 && chosenPeople.length === reachable.length
  const toggle = (email: string) => setPicked((p) => { const n = new Set(p); if (n.has(email)) n.delete(email); else n.add(email); return n })
  const toggleAll = () => setPicked(allPicked ? new Set() : new Set(reachable.map((r) => r.email)))

  return (
    <div className="fade-up space-y-6">
      <Head kicker="Candidates" title="Candidates" text="Pick a role to see the people who took its test, best scores first." />

      {tests.length === 0 ? (
        <Card><p className="text-lg text-muted">No one has taken a test yet.</p>
          <Link to="/app/jobs/new" className="mt-3 inline-block font-semibold underline">Post your first job</Link></Card>
      ) : (
        <>
          <div>
            <p className="mb-2 text-sm font-semibold text-muted">Test</p>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {tests.map((t) => (
                <li key={t.id} className="min-w-0">
                  <button type="button" aria-pressed={f.test === t.id} onClick={() => pick(f.test === t.id ? '' : t.id)}
                    className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition ${f.test === t.id ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`}>
                    <span className="min-w-0 truncate font-semibold">{t.title}</span>
                    <span className={`shrink-0 whitespace-nowrap text-sm ${f.test === t.id ? 'text-paper/70' : 'text-muted'}`}>{t.taken} {t.taken === 1 ? 'person' : 'people'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {!chosen && <p className="text-muted">Choose a test above to see its candidates.</p>}

          {chosen && <FilterBar
            active={[...(f.min > 0 ? [{ key: 'min', label: `${f.min}%+ score`, onRemove: () => set({ min: 0 }) }] : []), ...(tab !== 'all' ? [{ key: 'tab', label: tab === 'left' ? 'Left the tab' : 'Stayed on the test', onRemove: () => setTab('all') }] : [])]}
            onClear={() => { setTab('all'); setF({ test: f.test, result: 'all', min: 0, sort: f.sort }) }}
            lead={<Segmented label="Result" value={f.result} onChange={(result) => set({ result })} options={[['all', 'Everyone'], ['passed', 'Passed'], ['review', 'Answers to read']]} />}
            aside={<Segmented label="Order" value={f.sort} onChange={(sort) => set({ sort })} options={[['score', 'Best score'], ['recent', 'Newest']]} />}
          >
            <Group label="Tab" value={tab} onChange={(v) => setTab(v as 'all' | 'left' | 'stayed')} options={[['all', 'Any'], ['left', 'Left the tab'], ['stayed', 'Stayed on the test']]} />
            <Group label="Score" value={String(f.min)} onChange={(v) => set({ min: Number(v) })} options={[['0', 'Any'], ['50', '50%+'], ['70', '70%+'], ['90', '90%+']]} />
          </FilterBar>}

          {chosen && isLoading && <p className="text-muted">Loading…</p>}
          {chosen && error && <p role="alert" className="font-semibold text-accent">Could not load candidates.</p>}
          {chosen && data && rows.length === 0 && (
            <Card><p className="text-lg text-muted">{filtered ? 'No one matches those filters.' : 'No one has finished this test yet. Share its link to get started.'}</p></Card>
          )}

          {reachable.length > 0 && (
            <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm font-semibold">
              <input type="checkbox" className="h-4 w-4 accent-ink" checked={allPicked} onChange={toggleAll} />
              {allPicked ? 'Clear selection' : `Select all ${reachable.length} with an email`}
            </label>
          )}

          <ol className="space-y-3">
            {rows.map((x) => (
              <li key={x.attempt} className={`rounded-3xl border bg-white p-5 transition ${x.email && picked.has(x.email.toLowerCase()) ? 'border-ink' : 'border-line'}`}>
                <div className="flex items-start gap-3 sm:gap-4">
                  <input type="checkbox" aria-label={x.email ? `Select ${x.name}` : `${x.name} has no email`} disabled={!x.email}
                    title={x.email ? undefined : 'No email given'} className="mt-1.5 h-4 w-4 shrink-0 accent-ink disabled:opacity-30"
                    checked={!!x.email && picked.has(x.email.toLowerCase())} onChange={() => x.email && toggle(x.email.toLowerCase())} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-extrabold"><span className="break-words">{x.name}</span>
                      {x.result ? <BandChip band={x.result.band} /> : x.passed && <span className="rounded-full bg-leaf-soft px-2.5 py-0.5 text-xs font-semibold text-leaf">Passed</span>}
                      {x.needs_review && <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">Answers to read</span>}
                    </p>
                    {x.email ? <a href={`mailto:${x.email}`} className="break-all text-sm text-muted underline">{x.email}</a> : <p className="text-sm text-muted">No email given</p>}
                    <p className="mt-1 text-sm text-muted">
                      {day(x.submitted_at)}
                      {x.track || x.level ? ` · ${[x.level && LEVEL[x.level], x.track && TRACK[x.track]].filter(Boolean).join(' ')}` : ''}
                      {x.place ? ` · ${x.place}` : ''}{x.guest ? ' · no account' : ''}
                    </p>
                    <p className={`mt-0.5 text-sm ${x.blur >= 3 || x.paste > 0 ? 'font-semibold text-accent' : 'text-muted'}`}
                      title="How often they left the test tab or pasted text while taking it. A signal to ask about, not proof of anything.">
                      {x.blur > 0 ? `Left the tab ${x.blur}×` : 'Stayed on the test'}{x.paste > 0 ? ` · pasted ${x.paste}×` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-2xl font-extrabold">{x.percent ?? 0}%</span>
                </div>
                {x.result && <ScoreDetail result={x.result} />}
                {x.profile && (
                  <div className="mt-3 border-t border-line pt-3">
                    <button type="button" aria-expanded={open === x.attempt} className="text-sm font-semibold underline" onClick={() => setOpen(open === x.attempt ? null : x.attempt)}>
                      {open === x.attempt ? 'Hide profile' : 'View profile'}
                    </button>
                    {open === x.attempt && <div className="mt-3"><CandidateProfile id={x.profile} /></div>}
                  </div>
                )}
              </li>
            ))}
          </ol>

          {chosen && data && data.locked > 0 && (
            <Card className="border-ink"><p className="text-lg font-semibold">{data.locked} more {data.locked > 1 ? 'results are' : 'result is'} waiting.</p>
              <p className="mt-1 text-muted">The free plan shows the first 5 results of each test. <Link to="/app/billing" className="font-semibold text-ink underline">Upgrade to see everyone</Link>.</p></Card>
          )}
        </>
      )}

      {chosenPeople.length > 0 && (
        <div className="sticky bottom-24 z-10 md:bottom-4 mx-auto flex w-fit max-w-full items-center gap-3 rounded-full bg-ink py-2 pl-5 pr-2 text-paper shadow-lg">
          <span className="text-sm font-semibold">{chosenPeople.length} selected</span>
          <button type="button" onClick={() => setPicked(new Set())} className="text-sm text-paper/70 underline hover:text-paper">Clear</button>
          <button type="button" onClick={() => setComposing(true)} className="rounded-full bg-paper px-5 py-2 text-sm font-semibold text-ink hover:opacity-90">Email them</button>
        </div>
      )}
      {composing && chosenPeople.length > 0 && (
        <BulkEmail recipients={chosenPeople} subject={chosen ? `${chosen.title}` : ''} onClose={() => setComposing(false)}
          onRemove={(email) => { toggle(email); if (chosenPeople.length === 1) setComposing(false) }} />
      )}
    </div>
  )
}

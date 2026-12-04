import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Card } from './Card'
import { Chip, FilterRow, Head } from './filters'
import CandidateProfile from './CandidateProfile'
import { LEVEL, TRACK, useCandidates } from '../lib/candidates'
import type { CandidateFilters } from '../lib/candidates'
import { useLaunchedTests } from '../lib/tests'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** Everyone who took one of this recruiter's tests, best first. */
export default function Candidates() {
  const [f, setF] = useState<CandidateFilters>({ test: '', result: 'all', min: 0, sort: 'score' })
  const [open, setOpen] = useState<string | null>(null)
  const tests = useLaunchedTests().data ?? []
  const { data, isLoading, error } = useCandidates(f)
  const set = (p: Partial<CandidateFilters>) => setF((x) => ({ ...x, ...p }))
  const filtered = f.test !== '' || f.result !== 'all' || f.min > 0

  return (
    <div className="fade-up space-y-6">
      <Head kicker="Candidates" title="Candidates" text="Everyone who has taken one of your tests, with the best scores first." />

      {tests.length === 0 ? (
        <Card><p className="text-lg text-muted">You have not sent a test yet.</p>
          <Link to="/app/tests/new" className="mt-3 inline-block font-semibold underline">Create your first test</Link></Card>
      ) : (
        <>
          <div className="space-y-3 rounded-3xl border border-line bg-white p-4 sm:p-5">
            {tests.length > 1 && (
              <FilterRow label="Test">
                <select aria-label="Test" value={f.test} onChange={(e) => set({ test: e.target.value })}
                  className="max-w-full rounded-full border border-line bg-white px-3.5 py-1.5 text-sm font-semibold">
                  <option value="">All tests</option>
                  {tests.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
              </FilterRow>
            )}
            <FilterRow label="Result">
              <Chip on={f.result === 'all'} onClick={() => set({ result: 'all' })}>Everyone</Chip>
              <Chip on={f.result === 'passed'} onClick={() => set({ result: 'passed' })}>Passed</Chip>
              <Chip on={f.result === 'review'} onClick={() => set({ result: 'review' })}>Answers to read</Chip>
            </FilterRow>
            <FilterRow label="Score">
              {[[0, 'Any'], [50, '50%+'], [70, '70%+'], [90, '90%+']].map(([v, l]) => <Chip key={v} on={f.min === v} onClick={() => set({ min: Number(v) })}>{l}</Chip>)}
            </FilterRow>
            <FilterRow label="Order">
              <Chip on={f.sort === 'score'} onClick={() => set({ sort: 'score' })}>Best score</Chip>
              <Chip on={f.sort === 'recent'} onClick={() => set({ sort: 'recent' })}>Newest</Chip>
              {filtered && <button type="button" className="ml-auto text-sm font-semibold text-muted underline" onClick={() => setF({ test: '', result: 'all', min: 0, sort: f.sort })}>Clear filters</button>}
            </FilterRow>
          </div>

          {isLoading && <p className="text-muted">Loading…</p>}
          {error && <p role="alert" className="font-semibold text-accent">Could not load candidates.</p>}
          {data && data.rows.length === 0 && (
            <Card><p className="text-lg text-muted">{filtered ? 'No one matches those filters.' : 'No one has finished a test yet. Share your test link to get started.'}</p></Card>
          )}

          <ol className="space-y-3">
            {data?.rows.map((x) => (
              <li key={x.attempt} className="rounded-3xl border border-line bg-white p-5">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-extrabold">{x.name}
                      {x.passed && <span className="rounded-full bg-leaf-soft px-2.5 py-0.5 text-xs font-semibold text-leaf">Passed</span>}
                      {x.needs_review && <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">Answers to read</span>}
                    </p>
                    {x.email ? <a href={`mailto:${x.email}`} className="text-sm text-muted underline">{x.email}</a> : <p className="text-sm text-muted">No email given</p>}
                    <p className="mt-1 text-sm text-muted">
                      {x.test} · {day(x.submitted_at)}
                      {x.track || x.level ? ` · ${[x.level && LEVEL[x.level], x.track && TRACK[x.track]].filter(Boolean).join(' ')}` : ''}
                      {x.place ? ` · ${x.place}` : ''}{x.guest ? ' · no account' : ''}
                    </p>
                  </div>
                  <span className="text-2xl font-extrabold">{x.percent ?? 0}%</span>
                </div>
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

          {data && data.locked > 0 && (
            <Card className="border-ink"><p className="text-lg font-semibold">{data.locked} more {data.locked > 1 ? 'results are' : 'result is'} waiting.</p>
              <p className="mt-1 text-muted">The free plan shows the first 5 results of each test. <Link to="/app/billing" className="font-semibold text-ink underline">Upgrade to see everyone</Link>.</p></Card>
          )}
        </>
      )}
    </div>
  )
}

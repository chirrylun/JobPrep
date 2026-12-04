import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Card } from './Card'
import { Chip, FilterRow, Head } from './filters'
import CandidateProfile from './CandidateProfile'
import { LEVEL, TRACK, useCandidates } from '../lib/candidates'
import type { CandidateFilters } from '../lib/candidates'
import { useLaunchedTests } from '../lib/tests'

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** Everyone who took one of this recruiter's tests, best first. */
export default function Candidates() {
  const [params, setParams] = useSearchParams()
  const [f, setF] = useState<CandidateFilters>({ test: params.get('test') ?? '', result: 'all', min: 0, sort: 'score' })
  const [open, setOpen] = useState<string | null>(null)
  const tests = useLaunchedTests().data ?? []
  const { data, isLoading, error } = useCandidates(f)
  const set = (p: Partial<CandidateFilters>) => setF((x) => ({ ...x, ...p }))
  const pick = (id: string) => { setOpen(null); setF({ test: id, result: 'all', min: 0, sort: 'score' }); setParams(id ? { test: id } : {}) }
  const chosen = tests.find((t) => t.id === f.test)
  const filtered = f.result !== 'all' || f.min > 0

  return (
    <div className="fade-up space-y-6">
      <Head kicker="Candidates" title="Candidates" text="Pick a test to see the people who took it, best scores first." />

      {tests.length === 0 ? (
        <Card><p className="text-lg text-muted">You have not sent a test yet.</p>
          <Link to="/app/tests/new" className="mt-3 inline-block font-semibold underline">Create your first test</Link></Card>
      ) : (
        <>
          <div>
            <p className="mb-2 text-sm font-semibold text-muted">Test</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {tests.map((t) => (
                <li key={t.id}>
                  <button type="button" aria-pressed={f.test === t.id} onClick={() => pick(f.test === t.id ? '' : t.id)}
                    className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition ${f.test === t.id ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`}>
                    <span className="min-w-0 truncate font-semibold">{t.title}</span>
                    <span className={`shrink-0 text-sm ${f.test === t.id ? 'text-paper/70' : 'text-muted'}`}>{t.taken} {t.taken === 1 ? 'person' : 'people'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {!chosen && <p className="text-muted">Choose a test above to see its candidates.</p>}

          {chosen && <div className="space-y-3 rounded-3xl border border-line bg-white p-4 sm:p-5">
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
              {filtered && <button type="button" className="ml-auto text-sm font-semibold text-muted underline" onClick={() => setF({ test: f.test, result: 'all', min: 0, sort: f.sort })}>Clear filters</button>}
            </FilterRow>
          </div>}

          {chosen && isLoading && <p className="text-muted">Loading…</p>}
          {chosen && error && <p role="alert" className="font-semibold text-accent">Could not load candidates.</p>}
          {chosen && data && data.rows.length === 0 && (
            <Card><p className="text-lg text-muted">{filtered ? 'No one matches those filters.' : 'No one has finished this test yet. Share its link to get started.'}</p></Card>
          )}

          <ol className="space-y-3">
            {chosen && data?.rows.map((x) => (
              <li key={x.attempt} className="rounded-3xl border border-line bg-white p-5">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-extrabold">{x.name}
                      {x.passed && <span className="rounded-full bg-leaf-soft px-2.5 py-0.5 text-xs font-semibold text-leaf">Passed</span>}
                      {x.needs_review && <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-accent">Answers to read</span>}
                    </p>
                    {x.email ? <a href={`mailto:${x.email}`} className="text-sm text-muted underline">{x.email}</a> : <p className="text-sm text-muted">No email given</p>}
                    <p className="mt-1 text-sm text-muted">
                      {day(x.submitted_at)}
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

          {chosen && data && data.locked > 0 && (
            <Card className="border-ink"><p className="text-lg font-semibold">{data.locked} more {data.locked > 1 ? 'results are' : 'result is'} waiting.</p>
              <p className="mt-1 text-muted">The free plan shows the first 5 results of each test. <Link to="/app/billing" className="font-semibold text-ink underline">Upgrade to see everyone</Link>.</p></Card>
          )}
        </>
      )}
    </div>
  )
}

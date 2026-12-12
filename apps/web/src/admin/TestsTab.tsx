import { trackName } from '../../../../packages/shared/src/index'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { Card } from '../app/Card'
import { TESTS_KEY, TEST_COUNTS_KEY, deleteTest, deleteTests, fetchTestCounts, listItems, listTests, shortfallsOf } from '../lib/admin'
import type { TestRow } from '../lib/admin'
import { Pill } from './ui'
import Stars from '../components/Stars'
import { KIND_LABEL } from './consts'
import { Rich } from '../components/Rich'

const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`
const times = (n: number) => `${n} ${n === 1 ? 'take' : 'takes'}`

function Detail({ test, onBack, counts }: { test: TestRow; onBack: () => void; counts?: { takers: number; takes: number } }) {
  const items = useQuery({ queryKey: ['admin', 'items', test.id], queryFn: () => listItems(test.id) })
  const short = shortfallsOf(test.settings)
  let last = ''
  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="font-medium text-muted hover:text-ink">← All tests</button>
      <Card>
        <h2 className="text-2xl leading-tight">{test.title}</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Pill>{test.mode === 'real' ? 'Real' : 'Practise'}</Pill><Pill>{trackName(test.track)}</Pill><Pill>{test.level}</Pill>
          <Pill>{test.duration_minutes ? `${test.duration_minutes} min` : 'No timer'}</Pill><Pill>pass {test.pass_mark}%</Pill>
          <Pill>{people(counts?.takers ?? 0)}</Pill><Pill>{times(counts?.takes ?? 0)}</Pill>
        </div>
        {short.length > 0 && (
          <div role="alert" className="mt-4 rounded-2xl bg-accent-soft p-4 text-sm">
            <p className="font-semibold text-accent">Not enough published questions for some slots:</p>
            <ul className="mt-1 list-disc pl-5">
              {short.map((s, i) => <li key={i}>Section {s.section}: wanted {s.wanted} {KIND_LABEL[s.kind].toLowerCase()}, found {s.found}</li>)}
            </ul>
          </div>
        )}
      </Card>
      {items.isLoading && <p className="text-muted">Loading…</p>}
      <ol className="space-y-3">
        {items.data?.map((it) => {
          const head = it.section_title !== last
          last = it.section_title
          return (
            <li key={it.id}>
              {head && it.section_title && <p className="mb-2 mt-4 text-xs font-bold uppercase tracking-wide text-muted">{it.section_title}</p>}
              <div className="rounded-3xl border border-line bg-white p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Pill>#{it.position}</Pill><Pill>{KIND_LABEL[it.snapshot.kind]}</Pill><Pill><Stars level={it.snapshot.difficulty} size={12} /></Pill><Pill>{it.points} pt</Pill>
                </div>
                <p className="mt-2 font-semibold leading-snug"><Rich text={it.snapshot.prompt} /></p>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export default function TestsTab() {
  const toast = useToast()
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: TESTS_KEY, queryFn: listTests })
  const counts = useQuery({ queryKey: TEST_COUNTS_KEY, queryFn: fetchTestCounts }).data ?? {}
  const [open, setOpen] = useState<TestRow | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [deleting, setDeleting] = useState(false)
  const all = data ?? []
  const picked = all.filter((t) => selected.has(t.id))
  const allPicked = all.length > 0 && picked.length === all.length
  const toggle = (id: string) => setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })
  const toggleAll = () => setSelected(allPicked ? new Set() : new Set(all.map((t) => t.id)))

  async function removePicked() {
    const ids = picked.map((t) => t.id)
    if (ids.length === 0) return
    const taken = picked.reduce((n, t) => n + (counts[t.id]?.takes ?? 0), 0)
    const extra = taken > 0 ? ` ${taken} ${taken === 1 ? 'take' : 'takes'} will lose their link to the test, though people keep their own history.` : ''
    if (!window.confirm(`Delete ${ids.length} ${ids.length === 1 ? 'test' : 'tests'}?${extra} This cannot be undone.`)) return
    setDeleting(true)
    const { done, error } = await deleteTests(ids)
    setDeleting(false)
    if (done > 0) toast.success(`${done} ${done === 1 ? 'test' : 'tests'} deleted`)
    if (error) return toast.error('Some could not be deleted', error)
    setSelected(new Set())
    await qc.invalidateQueries({ queryKey: TESTS_KEY })
    await qc.invalidateQueries({ queryKey: TEST_COUNTS_KEY })
  }

  async function remove(t: TestRow) {
    if (!window.confirm(`Delete "${t.title}"?`)) return
    const err = await deleteTest(t.id)
    if (err) return toast.error('Could not delete', err)
    setSelected((prev) => { const next = new Set(prev); next.delete(t.id); return next })
    await qc.invalidateQueries({ queryKey: TESTS_KEY })
  }

  if (open) return <Detail test={open} onBack={() => setOpen(null)} counts={counts[open.id]} />

  return (
    <div className="space-y-4">
      {isLoading && <p className="text-muted">Loading…</p>}
      {error && <p role="alert" className="font-semibold text-accent">Could not load tests.</p>}
      {data?.length === 0 && <Card><p className="text-muted">No tests yet. Open a template and press “Generate a test”.</p></Card>}
      {all.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold">
            <input type="checkbox" className="h-4 w-4 accent-ink" checked={allPicked} onChange={toggleAll} />
            {allPicked ? 'Clear selection' : `Select all ${all.length}`}
          </label>
          {picked.length > 0 && (
            <>
              <span className="text-sm text-muted">{picked.length} selected</span>
              <button type="button" disabled={deleting} onClick={() => void removePicked()}
                className="ml-auto rounded-full border border-accent px-4 py-1.5 text-sm font-semibold text-accent transition hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-40">
                {deleting ? 'Deleting…' : `Delete ${picked.length}`}
              </button>
            </>
          )}
        </div>
      )}
      <ul className="space-y-3">
        {data?.map((t) => {
          const short = shortfallsOf(t.settings).length > 0
          return (
            <li key={t.id} className="flex items-center gap-3 rounded-3xl border border-line bg-white p-5">
              <input type="checkbox" aria-label={`Select ${t.title}`} className="h-4 w-4 shrink-0 accent-ink" checked={selected.has(t.id)} onChange={() => toggle(t.id)} />
              <button type="button" onClick={() => setOpen(t)} className="min-w-0 flex-1 text-left">
                <p className="truncate font-semibold">{t.title}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Pill>{t.mode === 'real' ? 'Real' : 'Practise'}</Pill><Pill>{trackName(t.track)}</Pill><Pill>{t.level}</Pill>
                  <Pill>{t.test_items.length} questions</Pill>
                  <Pill>{people(counts[t.id]?.takers ?? 0)}</Pill><Pill>{times(counts[t.id]?.takes ?? 0)}</Pill>
                  {short && <Pill tone="warn">incomplete</Pill>}
                </div>
              </button>
              <Button variant="ghost" className="!px-4 !py-2 text-sm" onClick={() => void remove(t)}>Delete</Button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

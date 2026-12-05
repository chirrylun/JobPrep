import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { Card } from '../app/Card'
import { TESTS_KEY, deleteTest, listItems, listTests, shortfallsOf } from '../lib/admin'
import type { TestRow } from '../lib/admin'
import { Pill } from './ui'
import Stars from '../components/Stars'
import { KIND_LABEL } from './consts'

function Detail({ test, onBack }: { test: TestRow; onBack: () => void }) {
  const items = useQuery({ queryKey: ['admin', 'items', test.id], queryFn: () => listItems(test.id) })
  const short = shortfallsOf(test.settings)
  let last = ''
  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="font-medium text-muted hover:text-ink">← All tests</button>
      <Card>
        <h2 className="text-2xl leading-tight">{test.title}</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Pill>{test.mode === 'real' ? 'Real' : 'Practise'}</Pill><Pill>{test.track}</Pill><Pill>{test.level}</Pill>
          <Pill>{test.duration_minutes ? `${test.duration_minutes} min` : 'No timer'}</Pill><Pill>pass {test.pass_mark}%</Pill>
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
                <p className="mt-2 font-semibold leading-snug">{it.snapshot.prompt}</p>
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
  const [open, setOpen] = useState<TestRow | null>(null)

  async function remove(t: TestRow) {
    if (!window.confirm(`Delete "${t.title}"?`)) return
    const err = await deleteTest(t.id)
    if (err) return toast.error('Could not delete', err)
    await qc.invalidateQueries({ queryKey: TESTS_KEY })
  }

  if (open) return <Detail test={open} onBack={() => setOpen(null)} />

  return (
    <div className="space-y-4">
      {isLoading && <p className="text-muted">Loading…</p>}
      {error && <p role="alert" className="font-semibold text-accent">Could not load tests.</p>}
      {data?.length === 0 && <Card><p className="text-muted">No tests yet. Open a template and press “Generate a test”.</p></Card>}
      <ul className="space-y-3">
        {data?.map((t) => {
          const short = shortfallsOf(t.settings).length > 0
          return (
            <li key={t.id} className="flex items-center gap-3 rounded-3xl border border-line bg-white p-5">
              <button type="button" onClick={() => setOpen(t)} className="min-w-0 flex-1 text-left">
                <p className="truncate font-semibold">{t.title}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Pill>{t.mode === 'real' ? 'Real' : 'Practise'}</Pill><Pill>{t.track}</Pill><Pill>{t.level}</Pill>
                  <Pill>{t.test_items.length} questions</Pill>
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

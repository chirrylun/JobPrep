import { trackName } from '../../../../packages/shared/src/index'
import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { Card } from '../app/Card'
import { QUESTIONS_KEY, insertQuestions, listQuestions } from '../lib/admin'
import { parseQuestionRows } from '../lib/importQuestions'
import type { ParsedRow } from '../lib/importQuestions'
import { readSheet } from '../lib/sheet'
import Stars from '../components/Stars'
import { Pill } from './ui'

type Status = 'sheet' | 'draft' | 'published'

export default function ImportPage() {
  const toast = useToast()
  const qc = useQueryClient()
  const pick = useRef<HTMLInputElement>(null)
  const bank = useQuery({ queryKey: QUESTIONS_KEY, queryFn: listQuestions })
  const [fileName, setFileName] = useState('')
  const [rows, setRows] = useState<ParsedRow[] | null>(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState<Status>('sheet')
  const [busy, setBusy] = useState(false)

  async function onFile(file: File | undefined) {
    if (!file) return
    setError('')
    setRows(null)
    setFileName(file.name)
    try {
      const parsed = parseQuestionRows(await readSheet(file))
      if (parsed.error) setError(parsed.error)
      else if (parsed.rows.length === 0) setError('No questions found in that file.')
      else setRows(parsed.rows)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that file.')
    }
  }

  // A question is the same only if its situation and its question line both match.
  // Comparing the question line alone skips real questions like "What is the best fix?".
  const sameKey = (q: { scenario?: string | null; prompt: string }) =>
    `${q.scenario ?? ''} ${q.prompt}`.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const existing = new Set((bank.data ?? []).map(sameKey))
  const seen = new Set<string>()
  const checked = (rows ?? []).map((r) => {
    if (!r.ok) return { r, dup: false }
    const key = sameKey(r.q)
    const dup = existing.has(key) || seen.has(key)
    seen.add(key)
    return { r, dup }
  })
  const good = checked.filter((c) => c.r.ok && !c.dup).map((c) => (c.r as Extract<ParsedRow, { ok: true }>).q)
  const bad = checked.filter((c) => !c.r.ok).length
  const dups = checked.filter((c) => c.dup).length

  async function run() {
    setBusy(true)
    const err = await insertQuestions(good.map((q) => (status === 'sheet' ? q : { ...q, status })))
    setBusy(false)
    if (err) return toast.error('Could not import', err)
    await qc.invalidateQueries({ queryKey: QUESTIONS_KEY })
    toast.success(`${good.length} question${good.length === 1 ? '' : 's'} imported`)
    setRows(null)
    setFileName('')
    if (pick.current) pick.current.value = ''
  }

  return (
    <div className="fade-up space-y-6">
      <div>
        <h1 className="text-4xl leading-[1.05]">Import questions</h1>
        <p className="mt-2 text-lg text-muted">Fill in a spreadsheet, drop it here, check it, import it.</p>
      </div>

      <Card title="1 · Get the template">
        <p className="text-muted">It has the columns, a short guide, and 5 sample practice questions to copy from. Multiple choice only for now.</p>
        <a href="/templates/jobprep-question-import.xlsx" download className="mt-4 inline-block rounded-full border border-line bg-white px-6 py-3 font-semibold transition hover:bg-chip">Download the template (.xlsx)</a>
      </Card>

      <Card title="2 · Upload your sheet">
        <input ref={pick} type="file" accept=".xlsx,.csv" aria-label="Choose a spreadsheet" onChange={(e) => void onFile(e.target.files?.[0])}
          className="block w-full text-sm file:mr-4 file:rounded-full file:border-0 file:bg-ink file:px-5 file:py-2.5 file:font-semibold file:text-paper" />
        {fileName && !error && rows && <p className="mt-3 text-sm text-muted">{fileName}</p>}
        {error && <p role="alert" className="mt-3 font-semibold text-accent">{error}</p>}
      </Card>

      {rows && (
        <Card title="3 · Check and import">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="good">{good.length} ready</Pill>
            {dups > 0 && <Pill>{dups} already in the bank</Pill>}
            {bad > 0 && <Pill tone="warn">{bad} need fixing</Pill>}
          </div>

          <ul className="mt-4 divide-y divide-line rounded-2xl border border-line">
            {checked.map(({ r, dup }) => (
              <li key={r.row} className="flex items-start gap-3 px-4 py-3 text-sm">
                <span className="w-12 shrink-0 text-muted">Row {r.row}</span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 font-semibold">{r.ok ? r.q.prompt : r.prompt || '(no question)'}</span>
                  {r.ok && <span className="mt-0.5 block text-muted">{trackName(r.q.track)} · {r.q.level} · <Stars level={r.q.difficulty} size={12} />{r.q.topics.length ? ` · ${r.q.topics.join(', ')}` : ''}</span>}
                  {!r.ok && <span className="mt-0.5 block font-semibold text-accent">{r.error}</span>}
                </span>
                {r.ok ? (dup ? <Pill>Skipped, already there</Pill> : <Pill tone="good">{r.q.status}</Pill>) : <Pill tone="warn">Fix</Pill>}
              </li>
            ))}
          </ul>

          <fieldset className="mt-5">
            <legend className="text-sm font-semibold">Save them as</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {([['sheet', 'Whatever the sheet says'], ['draft', 'All drafts'], ['published', 'All published']] as const).map(([v, l]) => (
                <button key={v} type="button" aria-pressed={status === v} onClick={() => setStatus(v)}
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${status === v ? 'bg-ink text-paper' : 'bg-chip text-muted hover:bg-chip-active hover:text-ink'}`}>{l}</button>
              ))}
            </div>
          </fieldset>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button disabled={busy || good.length === 0} onClick={() => void run()}>
              {busy ? 'Importing…' : `Import ${good.length} question${good.length === 1 ? '' : 's'}`}
            </Button>
            {bad > 0 && <p className="text-sm text-muted">Rows that need fixing are left out. Fix them in the sheet and upload again.</p>}
            <Link to="/admin/questions" className="ml-auto text-sm font-semibold underline">Go to questions</Link>
          </div>
        </Card>
      )}
    </div>
  )
}

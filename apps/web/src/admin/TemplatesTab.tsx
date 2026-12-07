import { trackName } from '../../../../packages/shared/src/index'
import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { Card } from '../app/Card'
import { QUESTIONS_KEY, TEMPLATES_KEY, TEMPLATE_DIFFICULTY_KEY, blueprintOf, deleteTemplate, fetchTemplateDifficulties, listQuestions, listTemplates, setTemplatesStatus } from '../lib/admin'
import type { TemplateRow } from '../lib/admin'
import { Pill } from './ui'
import TemplateWizard from './TemplateWizard'
import { emptyTemplate } from './templateDraft'
import type { TemplateDraft } from './templateDraft'
import { input } from './consts'
import TemplateFilters from '../components/TemplateFilters'
import Stars from '../components/Stars'
import { NO_FILTERS, filterTemplates } from '../components/templateFilter'
import type { Filters } from '../components/templateFilter'

const topicsOf = (r: TemplateRow): string[] =>
  [...new Set(blueprintOf(r).sections.flatMap((sec) => sec.slots.flatMap((sl) => sl.topics ?? [])))]

const fromRow = (r: TemplateRow): TemplateDraft => ({
  name: r.name, description: r.description, mode: r.mode, track: r.track, level: r.level,
  duration: r.duration_minutes ? String(r.duration_minutes) : '', passMark: r.pass_mark, status: r.status,
  blueprint: blueprintOf(r),
})

export default function TemplatesTab() {
  const toast = useToast()
  const qc = useQueryClient()
  const templates = useQuery({ queryKey: TEMPLATES_KEY, queryFn: listTemplates })
  const bank = useQuery({ queryKey: QUESTIONS_KEY, queryFn: listQuestions })
  const levels = useQuery({ queryKey: [...TEMPLATE_DIFFICULTY_KEY, templates.dataUpdatedAt], queryFn: fetchTemplateDifficulties }).data
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [deleting, setDeleting] = useState(false)
  const [moveTo, setMoveTo] = useState('')
  const [moving, setMoving] = useState(false)
  const rows = useMemo(() => (templates.data ?? []).map((r) => ({ r, track: r.track, level: r.level, mode: r.mode, difficulty: levels?.[r.id] ?? null, topics: topicsOf(r) })), [templates.data, levels])
  const shown = filterTemplates(rows, filters)
  const [editing, setEditing] = useState<{ id: string | null; draft: TemplateDraft } | null>(null)

  if (editing) {
    return <TemplateWizard key={editing.id ?? 'new'} id={editing.id} initial={editing.draft} bank={bank.data ?? []} onDone={() => setEditing(null)} />
  }

  // Only templates that are on screen can be changed in bulk, so a filter never hides a change.
  const picked = shown.filter(({ r }) => selected.has(r.id))
  const allPicked = shown.length > 0 && picked.length === shown.length

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev)
      if (allPicked) shown.forEach(({ r }) => next.delete(r.id))
      else shown.forEach(({ r }) => next.add(r.id))
      return next
    })
  }

  async function movePicked() {
    if (moveTo !== 'draft' && moveTo !== 'published' && moveTo !== 'archived') return
    const ids = picked.filter(({ r }) => r.status !== moveTo).map(({ r }) => r.id)
    if (ids.length === 0) return toast.error('Nothing to change', `The selected templates are already ${moveTo}.`)
    if (!window.confirm(`Mark ${ids.length} ${ids.length === 1 ? 'template' : 'templates'} as ${moveTo}?`)) return
    setMoving(true)
    const { done, error } = await setTemplatesStatus(ids, moveTo)
    setMoving(false)
    if (done > 0) toast.success(`${done} ${done === 1 ? 'template' : 'templates'} marked ${moveTo}`)
    if (error) return toast.error('Some could not be updated', error)
    setSelected(new Set())
    setMoveTo('')
    await qc.invalidateQueries({ queryKey: TEMPLATES_KEY })
  }

  async function removePicked() {
    const ids = picked.map(({ r }) => r.id)
    if (ids.length === 0) return
    const word = ids.length === 1 ? 'template' : 'templates'
    if (!window.confirm(`Delete ${ids.length} ${word}? Tests already made from them stay. This cannot be undone.`)) return
    setDeleting(true)
    const results: { id: string; err: string | null | undefined }[] = []
    // A few at a time, so a long list does not flood the server.
    for (let n = 0; n < ids.length; n += 10) {
      const batch = await Promise.all(ids.slice(n, n + 10).map(async (id) => ({ id, err: (await deleteTemplate(id)) as string | null | undefined })))
      results.push(...batch)
    }
    setDeleting(false)
    const failed = results.filter((x) => x.err)
    const done = results.length - failed.length
    setSelected(new Set(failed.map((x) => x.id)))
    if (done > 0) toast.success(`${done} ${done === 1 ? 'template' : 'templates'} deleted`)
    if (failed.length > 0) toast.error(`${failed.length} could not be deleted`, failed[0].err ?? '')
    await qc.invalidateQueries({ queryKey: TEMPLATES_KEY })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <p className="text-sm text-muted">Click a template to edit it.</p>
        <Button className="ml-auto" onClick={() => setEditing({ id: null, draft: emptyTemplate() })}>New template</Button>
      </div>
      {templates.isLoading && <p className="text-muted">Loading…</p>}
      {templates.error && <p role="alert" className="font-semibold text-accent">Could not load templates.</p>}
      {templates.data?.length === 0 && <Card><p className="text-muted">No templates yet. A template is the recipe tests are generated from.</p></Card>}
      {rows.length > 0 && <TemplateFilters items={rows} value={filters} onChange={setFilters} showMode />}
      {rows.length > 0 && <p className="text-sm text-muted">{shown.length} of {rows.length} templates</p>}
      {rows.length > 0 && shown.length === 0 && <Card><p className="text-muted">No templates match those filters.</p></Card>}

      {shown.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold">
            <input type="checkbox" className="h-4 w-4 accent-ink" checked={allPicked} onChange={toggleAll} />
            {allPicked ? 'Clear selection' : `Select all ${shown.length}`}
          </label>
          {picked.length > 0 && (
            <>
              <span className="text-sm text-muted">{picked.length} selected</span>
              <select aria-label="Change status of selected" className={`${input} !w-auto`} value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                <option value="">Change status…</option>
                <option value="published">Mark as published</option>
                <option value="draft">Mark as draft</option>
                <option value="archived">Mark as archived</option>
              </select>
              {moveTo && (
                <Button onClick={() => void movePicked()} disabled={moving}>{moving ? 'Updating…' : 'Apply'}</Button>
              )}
              <button type="button" disabled={deleting || moving} onClick={() => void removePicked()}
                className="ml-auto rounded-full border border-accent px-4 py-1.5 text-sm font-semibold text-accent transition hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-40">
                {deleting ? 'Deleting…' : `Delete ${picked.length}`}
              </button>
            </>
          )}
        </div>
      )}

      <ul className="space-y-3">
        {shown.map(({ r, difficulty }) => (
          <li key={r.id} className="flex items-start gap-3">
            <input type="checkbox" aria-label="Select template" className="mt-6 h-4 w-4 shrink-0 accent-ink" checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
            <button type="button" onClick={() => setEditing({ id: r.id, draft: fromRow(r) })} className="block min-w-0 flex-1 rounded-3xl border border-line bg-white p-5 text-left transition hover:border-ink">
              <div className="flex flex-wrap items-center gap-2">
                <Pill>{r.mode === 'real' ? 'Real' : 'Practise'}</Pill><Pill>{trackName(r.track)}</Pill><Pill>{r.level}</Pill>
                <Pill>{r.duration_minutes ? `${r.duration_minutes} min` : 'No timer'}</Pill>
                {difficulty && <Pill><Stars level={difficulty} size={12} /></Pill>}
                <Pill tone={r.status === 'published' ? 'good' : r.status === 'draft' ? 'warn' : 'plain'}>{r.status}</Pill>
              </div>
              <p className="mt-3 font-semibold">{r.name}</p>
              {r.description && <p className="mt-1 text-sm text-muted">{r.description}</p>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

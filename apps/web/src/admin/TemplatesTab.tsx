import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { Card } from '../app/Card'
import { QUESTIONS_KEY, TEMPLATES_KEY, TEMPLATE_DIFFICULTY_KEY, blueprintOf, fetchTemplateDifficulties, listQuestions, listTemplates } from '../lib/admin'
import type { TemplateRow } from '../lib/admin'
import { Pill } from './ui'
import TemplateWizard from './TemplateWizard'
import { emptyTemplate } from './templateDraft'
import type { TemplateDraft } from './templateDraft'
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
  const templates = useQuery({ queryKey: TEMPLATES_KEY, queryFn: listTemplates })
  const bank = useQuery({ queryKey: QUESTIONS_KEY, queryFn: listQuestions })
  const levels = useQuery({ queryKey: [...TEMPLATE_DIFFICULTY_KEY, templates.dataUpdatedAt], queryFn: fetchTemplateDifficulties }).data
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const rows = useMemo(() => (templates.data ?? []).map((r) => ({ r, track: r.track, level: r.level, mode: r.mode, difficulty: levels?.[r.id] ?? null, topics: topicsOf(r) })), [templates.data, levels])
  const shown = filterTemplates(rows, filters)
  const [editing, setEditing] = useState<{ id: string | null; draft: TemplateDraft } | null>(null)

  if (editing) {
    return <TemplateWizard key={editing.id ?? 'new'} id={editing.id} initial={editing.draft} bank={bank.data ?? []} onDone={() => setEditing(null)} />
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
      <ul className="space-y-3">
        {shown.map(({ r, difficulty }) => (
          <li key={r.id}>
            <button type="button" onClick={() => setEditing({ id: r.id, draft: fromRow(r) })} className="block w-full rounded-3xl border border-line bg-white p-5 text-left transition hover:border-ink">
              <div className="flex flex-wrap items-center gap-2">
                <Pill>{r.mode === 'real' ? 'Real' : 'Practise'}</Pill><Pill>{r.track}</Pill><Pill>{r.level}</Pill>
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

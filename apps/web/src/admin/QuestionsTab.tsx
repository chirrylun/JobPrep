import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { Card } from '../app/Card'
import { QUESTIONS_KEY, deleteQuestion, listQuestions, saveQuestion, toQuestionInput } from '../lib/admin'
import type { QuestionRow } from '../lib/admin'
import QuestionEditor from './QuestionEditor'
import QuestionWizard from './QuestionWizard'
import { draftFrom, emptyDraft } from './draft'
import type { Draft } from './draft'
import { Pill } from './ui'
import Stars from '../components/Stars'
import { KIND_LABEL, LEVELS, TRACKS, input } from './consts'

export default function QuestionsTab() {
  const toast = useToast()
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: QUESTIONS_KEY, queryFn: listQuestions })
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null)
  const [track, setTrack] = useState('')
  const [level, setLevel] = useState('')
  const [status, setStatus] = useState('')

  const save = useMutation({
    mutationFn: ({ id, q }: { id: string | null; q: Parameters<typeof saveQuestion>[1] }) => saveQuestion(id, q),
    onSuccess: async (err) => {
      if (err) return toast.error('Could not save', err)
      toast.success('Question saved')
      setEditing(null)
      await qc.invalidateQueries({ queryKey: QUESTIONS_KEY })
    },
  })

  async function remove(id: string) {
    if (!window.confirm('Delete this question? Tests already generated keep their copy.')) return
    const err = await deleteQuestion(id)
    if (err) return toast.error('Could not delete', err)
    toast.success('Question deleted')
    setEditing(null)
    await qc.invalidateQueries({ queryKey: QUESTIONS_KEY })
  }

  function open(r: QuestionRow) {
    const q = toQuestionInput(r)
    if (!q) return toast.error('This question is not in a readable shape', 'Its body does not match its type.')
    setEditing({ id: r.id, draft: draftFrom(q) })
  }

  if (editing) {
    const wizard = editing.draft.kind === 'mcq'
    return wizard ? (
      <QuestionWizard
        key={editing.id ?? 'new'}
        initial={editing.draft}
        editing={editing.id !== null}
        saving={save.isPending}
        onSave={(q) => save.mutate({ id: editing.id, q })}
        onCancel={() => setEditing(null)}
        onDelete={editing.id ? () => void remove(editing.id!) : undefined}
      />
    ) : (
      <Card title="Edit question">
        <QuestionEditor
          key={editing.id ?? 'new'}
          initial={editing.draft}
          saving={save.isPending}
          onSave={(q) => save.mutate({ id: editing.id, q })}
          onCancel={() => setEditing(null)}
          onDelete={editing.id ? () => void remove(editing.id!) : undefined}
        />
      </Card>
    )
  }

  const rows = (data ?? []).filter((r) => (!track || r.track === track) && (!level || r.level === level) && (!status || r.status === status))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Role" className={`${input} !w-auto`} value={track} onChange={(e) => setTrack(e.target.value)}>
          <option value="">All roles</option>
          {TRACKS.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select aria-label="Level" className={`${input} !w-auto`} value={level} onChange={(e) => setLevel(e.target.value)}>
          <option value="">All levels</option>
          {LEVELS.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select aria-label="Status" className={`${input} !w-auto`} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          <option>draft</option><option>published</option><option>archived</option>
        </select>
        <Link to="/admin/import" className="ml-auto text-sm font-semibold underline">Import from a spreadsheet</Link>
        <Button onClick={() => setEditing({ id: null, draft: emptyDraft() })}>New question</Button>
      </div>

      {isLoading && <p className="text-muted">Loading…</p>}
      {error && <p role="alert" className="font-semibold text-accent">Could not load questions.</p>}
      {data && rows.length === 0 && (
        <Card><p className="text-muted">{data.length === 0 ? 'No questions yet. Add the first one.' : 'Nothing matches those filters.'}</p></Card>
      )}

      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => open(r)} className="block w-full rounded-3xl border border-line bg-white p-5 text-left transition hover:border-ink">
              <div className="flex flex-wrap items-center gap-2">
                <Pill>{KIND_LABEL[r.kind]}</Pill>
                <Pill>{r.track}</Pill>
                <Pill>{r.level}</Pill>
                <Pill><Stars level={r.difficulty} size={12} /></Pill>
                <Pill tone={r.status === 'published' ? 'good' : r.status === 'draft' ? 'warn' : 'plain'}>{r.status}</Pill>
              </div>
              <p className="mt-3 line-clamp-2 font-semibold leading-snug">{r.prompt}</p>
              {r.topics.length > 0 && <p className="mt-1 text-sm text-muted">{r.topics.join(' · ')}</p>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

import { trackName } from '../../../../packages/shared/src/index'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { Card } from '../app/Card'
import { QUESTIONS_KEY, deleteQuestion, listQuestions, saveQuestion, setQuestionsStatus, toQuestionInput } from '../lib/admin'
import type { QuestionRow } from '../lib/admin'
import QuestionEditor from './QuestionEditor'
import QuestionWizard from './QuestionWizard'
import { draftFrom, emptyDraft } from './draft'
import type { Draft } from './draft'
import { Pill } from './ui'
import Stars from '../components/Stars'
import { KIND_LABEL, LEVELS, TRACKS, input } from './consts'
import { plain } from '../lib/plainText'

export default function QuestionsTab() {
  const toast = useToast()
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: QUESTIONS_KEY, queryFn: listQuestions })
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null)
  const [track, setTrack] = useState('')
  const [level, setLevel] = useState('')
  const [status, setStatus] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [deleting, setDeleting] = useState(false)
  const [moveTo, setMoveTo] = useState('')
  const [moving, setMoving] = useState(false)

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
  // Only questions that are on screen can be deleted in bulk, so a filter never hides a deletion.
  const picked = rows.filter((r) => selected.has(r.id))
  const allPicked = rows.length > 0 && picked.length === rows.length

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
      if (allPicked) rows.forEach((r) => next.delete(r.id))
      else rows.forEach((r) => next.add(r.id))
      return next
    })
  }

  async function movePicked() {
    if (moveTo !== 'draft' && moveTo !== 'published' && moveTo !== 'archived') return
    const ids = picked.filter((r) => r.status !== moveTo).map((r) => r.id)
    if (ids.length === 0) return toast.error('Nothing to change', `The selected questions are already ${moveTo}.`)
    if (!window.confirm(`Mark ${ids.length} ${ids.length === 1 ? 'question' : 'questions'} as ${moveTo}?`)) return
    setMoving(true)
    const { done, error } = await setQuestionsStatus(ids, moveTo)
    setMoving(false)
    if (done > 0) toast.success(`${done} ${done === 1 ? 'question' : 'questions'} marked ${moveTo}`)
    if (error) return toast.error('Some could not be updated', error)
    setSelected(new Set())
    setMoveTo('')
    await qc.invalidateQueries({ queryKey: QUESTIONS_KEY })
  }

  async function removePicked() {
    const ids = picked.map((r) => r.id)
    if (ids.length === 0) return
    const word = ids.length === 1 ? 'question' : 'questions'
    if (!window.confirm(`Delete ${ids.length} ${word}? Tests already generated keep their copy. This cannot be undone.`)) return
    setDeleting(true)
    const results: { id: string; err: string | null | undefined }[] = []
    // A few at a time, so a long list does not flood the server.
    for (let n = 0; n < ids.length; n += 10) {
      const batch = await Promise.all(ids.slice(n, n + 10).map(async (id) => ({ id, err: (await deleteQuestion(id)) as string | null | undefined })))
      results.push(...batch)
    }
    setDeleting(false)
    const failed = results.filter((r) => r.err)
    const done = results.length - failed.length
    setSelected(new Set(failed.map((r) => r.id)))
    if (done > 0) toast.success(`${done} ${done === 1 ? 'question' : 'questions'} deleted`)
    if (failed.length > 0) toast.error(`${failed.length} could not be deleted`, failed[0].err ?? '')
    await qc.invalidateQueries({ queryKey: QUESTIONS_KEY })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Role" className={`${input} !w-auto`} value={track} onChange={(e) => setTrack(e.target.value)}>
          <option value="">All roles</option>
          {TRACKS.map((t) => <option key={t} value={t}>{trackName(t)}</option>)}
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

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold">
            <input type="checkbox" className="h-4 w-4 accent-ink" checked={allPicked} onChange={toggleAll} />
            {allPicked ? 'Clear selection' : `Select all ${rows.length}`}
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
        {rows.map((r) => (
          <li key={r.id} className="flex items-start gap-3">
            <input type="checkbox" aria-label="Select question" className="mt-6 h-4 w-4 shrink-0 accent-ink" checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
            <button type="button" onClick={() => open(r)} className="block min-w-0 flex-1 rounded-3xl border border-line bg-white p-5 text-left transition hover:border-ink">
              <div className="flex flex-wrap items-center gap-2">
                <Pill>{KIND_LABEL[r.kind]}</Pill>
                <Pill>{trackName(r.track)}</Pill>
                <Pill>{r.level}</Pill>
                <Pill><Stars level={r.difficulty} size={12} /></Pill>
                <Pill tone={r.status === 'published' ? 'good' : r.status === 'draft' ? 'warn' : 'plain'}>{r.status}</Pill>
              </div>
              <p className="mt-3 line-clamp-2 font-semibold leading-snug">{plain(r.prompt)}</p>
              {r.topics.length > 0 && <p className="mt-1 text-sm text-muted">{r.topics.join(' · ')}</p>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
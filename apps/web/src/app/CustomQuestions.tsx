import { useState } from 'react'
import { Button } from '../components/Button'
import type { CustomQuestion } from '../lib/tests'

const MAX = 20
const input = 'w-full rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink'
const blank = (): CustomQuestion => ({ scenario: '', prompt: '', options: [0, 1, 2, 3].map(() => ({ text: '', correct: false })) })

/** What is wrong with a question, in plain words. Empty when it is ready to save. */
function problem(q: CustomQuestion): string {
  const filled = q.options.filter((o) => o.text.trim())
  if (q.prompt.trim().length < 5) return 'Write the question first.'
  if (filled.length < 2) return 'Add at least two answers.'
  if (!filled.some((o) => o.correct)) return 'Tick the answer that is right.'
  return ''
}

/**
 * Write your own multiple-choice questions, the same format as ours: a real-life situation, a question and answers.
 * Each part appears once the one before it is done.
 */
export default function CustomQuestions({ value, onChange, onEditing }: { value: CustomQuestion[]; onChange: (q: CustomQuestion[]) => void; onEditing: (editing: boolean) => void }) {
  const [draft, setDraft] = useState<{ at: number | null; q: CustomQuestion } | null>(value.length === 0 ? { at: null, q: blank() } : null)
  const [situation, setSituation] = useState(false)

  function open(at: number | null) {
    const q = at === null ? blank() : { ...value[at], options: [...value[at].options, ...Array(Math.max(0, 4 - value[at].options.length)).fill(null).map(() => ({ text: '', correct: false }))] }
    setSituation(Boolean(q.scenario))
    setDraft({ at, q })
    onEditing(true)
  }
  function close() { setDraft(null); onEditing(false) }
  function save() {
    if (!draft || problem(draft.q)) return
    const q: CustomQuestion = {
      scenario: draft.q.scenario.trim(), prompt: draft.q.prompt.trim(),
      options: draft.q.options.filter((o) => o.text.trim()).map((o) => ({ text: o.text.trim(), correct: o.correct })),
    }
    onChange(draft.at === null ? [...value, q] : value.map((x, i) => (i === draft.at ? q : x)))
    close()
  }

  const set = (patch: Partial<CustomQuestion>) => draft && setDraft({ ...draft, q: { ...draft.q, ...patch } })
  const setOpt = (i: number, patch: Partial<CustomQuestion['options'][number]>) => draft && set({ options: draft.q.options.map((o, n) => (n === i ? { ...o, ...patch } : o)) })

  return (
    <div className="space-y-4">
      {value.length > 0 && (
        <ol className="space-y-2.5">
          {value.map((q, i) => (
            <li key={i} className="flex items-start gap-3 rounded-2xl border border-line bg-white p-4">
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-chip text-xs font-bold">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 font-semibold leading-snug">{q.prompt}</p>
                <p className="mt-0.5 text-sm text-muted">{q.options.length} answers</p>
              </div>
              <button type="button" onClick={() => open(i)} disabled={draft !== null} className="text-sm font-semibold underline disabled:opacity-40">Edit</button>
              <button type="button" onClick={() => onChange(value.filter((_, n) => n !== i))} disabled={draft !== null} className="text-sm font-semibold text-muted hover:text-ink disabled:opacity-40">Remove</button>
            </li>
          ))}
        </ol>
      )}

      {draft ? (
        <div className="space-y-5 rounded-3xl border border-ink bg-white p-5">
          <div>
            <label htmlFor="cq-prompt" className="font-semibold">What do you want to ask?</label>
            <textarea id="cq-prompt" autoFocus rows={3} maxLength={2000} value={draft.q.prompt} onChange={(e) => set({ prompt: e.target.value })} className={`${input} mt-2`}
              placeholder="A user reports the checkout page freezes on their phone. What do you check first?" />
            {!situation ? (
              <button type="button" onClick={() => setSituation(true)} className="mt-2 text-sm font-semibold underline">Add a real-life situation first (recommended)</button>
            ) : (
              <div className="mt-3">
                <label htmlFor="cq-scenario" className="text-sm font-semibold">The situation <span className="font-normal text-muted">shown above the question</span></label>
                <textarea id="cq-scenario" rows={2} maxLength={1500} value={draft.q.scenario} onChange={(e) => set({ scenario: e.target.value })} className={`${input} mt-1.5`}
                  placeholder="You join a small team that sells tickets online. Last week's release made the page slower." />
              </div>
            )}
          </div>

          {draft.q.prompt.trim().length >= 5 && (
            <fieldset className="fade-up space-y-2.5">
              <legend className="font-semibold">The answers <span className="font-normal text-muted">tick the right one. You can tick more than one.</span></legend>
              {draft.q.options.map((o, i) => (
                <div key={i} className="flex items-center gap-3">
                  <input type="checkbox" aria-label={`Answer ${i + 1} is right`} checked={o.correct} onChange={(e) => setOpt(i, { correct: e.target.checked })} className="h-5 w-5 shrink-0 accent-black" />
                  <input aria-label={`Answer ${i + 1}`} className={input} maxLength={300} placeholder={`Answer ${String.fromCharCode(65 + i)}`} value={o.text} onChange={(e) => setOpt(i, { text: e.target.value })} />
                </div>
              ))}
              {draft.q.options.length < 6 && (
                <button type="button" onClick={() => set({ options: [...draft.q.options, { text: '', correct: false }] })} className="text-sm font-semibold underline">Add another answer</button>
              )}
              <p className="text-sm text-muted">Candidates see the answers in a different order each time.</p>
            </fieldset>
          )}

          {draft.q.prompt.trim().length >= 5 && problem(draft.q) && <p className="text-sm font-semibold text-accent" role="status">{problem(draft.q)}</p>}
          <div className="flex flex-wrap gap-3">
            <Button type="button" disabled={Boolean(problem(draft.q))} onClick={save}>{draft.at === null ? 'Add this question' : 'Save changes'}</Button>
            {(value.length > 0 || draft.at !== null) && <Button type="button" variant="ghost" onClick={close}>Cancel</Button>}
          </div>
        </div>
      ) : value.length < MAX ? (
        <Button type="button" variant="ghost" onClick={() => open(null)}>Add another question</Button>
      ) : (
        <p className="text-sm text-muted">That's the most you can write yourself ({MAX}).</p>
      )}
    </div>
  )
}

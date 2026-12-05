import type { FormEvent, ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import { Button } from '../components/Button'

export type WizardStep = {
  key: string
  title: string
  help?: string
  body: ReactNode
  canContinue: boolean
  /** Shown on the button when the step can be left empty, e.g. "Skip" */
  nextLabel?: string
}

/**
 * One question at a time. The next one only appears once this one is done.
 * The preview on the side shows the thing being built as it grows.
 */
export default function Wizard({
  heading, steps, index, onIndex, preview, lastActions, error, onCancel, quickSave,
}: {
  heading: string
  steps: WizardStep[]
  index: number
  onIndex: (i: number) => void
  preview: ReactNode
  /** Replaces the Continue button on the last step. */
  lastActions: ReactNode
  error?: string
  onCancel: () => void
  /** When set, a save button is shown on every step so one change does not mean walking through the rest. */
  quickSave?: { label: string; busy: boolean; onSave: () => void }
}) {
  const step = steps[Math.min(index, steps.length - 1)]
  const last = index >= steps.length - 1
  const title = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    title.current?.focus({ preventScroll: true })
    window.scrollTo({ top: 0 })
  }, [step.key])

  function next(e: FormEvent) {
    e.preventDefault()
    if (step.canContinue && !last) onIndex(index + 1)
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      <form onSubmit={next} className="min-w-0">
        <p className="text-sm font-semibold text-muted">{heading} · Step {index + 1} of {steps.length}</p>
        <div className="mt-2 h-1.5 rounded-full bg-chip" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={index + 1} aria-label="Progress">
          <div className="h-1.5 rounded-full bg-accent transition-all duration-500" style={{ width: `${((index + 1) / steps.length) * 100}%` }} />
        </div>

        <div key={step.key} className="fade-up mt-8">
          <h2 ref={title} tabIndex={-1} className="text-3xl leading-[1.05] outline-none sm:text-4xl">{step.title}</h2>
          {step.help && <p className="mt-3 text-lg text-muted">{step.help}</p>}
          <div className="mt-6">{step.body}</div>
        </div>

        {error && <p role="alert" className="mt-5 font-semibold text-accent">{error}</p>}

        <div className="mt-8 flex flex-wrap items-center gap-3">
          {last ? (
            lastActions
          ) : (
            <Button type="submit" disabled={!step.canContinue}>{step.nextLabel ?? 'Continue'}</Button>
          )}
          {quickSave && !last && <Button type="button" variant="ghost" disabled={quickSave.busy} onClick={quickSave.onSave}>{quickSave.busy ? 'Saving…' : quickSave.label}</Button>}
          {index > 0 ? (
            <Button type="button" variant="ghost" onClick={() => onIndex(index - 1)}>Back</Button>
          ) : (
            <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
          )}
          {index > 0 && <button type="button" onClick={onCancel} className="ml-auto text-sm font-medium text-muted hover:text-ink">Leave without saving</button>}
        </div>
      </form>

      <aside aria-label="Live preview" className="lg:sticky lg:top-24 lg:self-start">
        <p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted">Live preview</p>
        {preview}
      </aside>
    </div>
  )
}

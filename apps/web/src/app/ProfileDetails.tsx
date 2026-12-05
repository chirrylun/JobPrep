import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { MultiChoice, SalaryInput, SingleChoice } from '../components/StepInputs'
import { useToast } from '../components/toastContext'
import { updateRecruiterAnswers, updateSeekerAnswers } from '../lib/account'
import { ACCOUNT_KEY } from '../lib/useAccount'
import { STEPS, activeSteps, isAnswered, parseSalary, readable } from '../onboarding/steps'
import type { Answers, ChoiceStep, Step } from '../onboarding/steps'
import { Card } from './Card'

type Value = string | string[]

// "path" is how they came in and "visible" has its own switch, so neither is edited here.
const SKIP = new Set(['path', 'visible'])

const RECRUITER_STEPS = ['name', 'company', 'companyType', 'hireFor', 'hireLevel', 'budget', 'hireCount', 'hireWhen', 'pain', 'testInterest']
const LABELS: Record<string, string> = { role: 'Job you want', track: 'Kind of work', name: 'Your name', company: 'Company', companyType: 'Type of company', hireFor: 'Hiring for', hireLevel: 'Experience wanted', budget: 'Budget for the role', hireCount: 'People to hire', hireWhen: 'When', pain: 'Biggest hiring problem', testInterest: 'How you use JobsPrep' }
const label = (s: Step) => LABELS[s.id] ?? s.short

export type DetailsRole = 'seeker' | 'recruiter'

function Editor({ step, answers, role, onSaved, onCancel }: { step: Step; answers: Answers; role: DetailsRole; onSaved: () => void; onCancel: () => void }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [value, setValue] = useState<Value>(answers[step.id] ?? (step.kind === 'multi' ? [] : ''))
  const [busy, setBusy] = useState(false)
  const draft: Answers = { ...answers, [step.id]: value }

  const salary = step.kind === 'salary' ? parseSalary(value) : null
  const badSalary = Boolean(salary && salary.min && salary.max && Number(salary.min) > Number(salary.max))
  const missing = !step.optional && !isAnswered(step, draft)
  const canSave = !busy && !missing && !badSalary

  function toggle(v: string) {
    const cur = Array.isArray(value) ? value : []
    setValue(cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v])
  }

  async function save() {
    setBusy(true)
    const patch: Answers = { [step.id]: typeof value === 'string' ? value.trim() : value }
    // Skills depend on the kind of work. Drop any that do not belong to the new one.
    if (step.id === 'track') {
      const skillsStep = activeSteps(draft).find((s) => s.id === 'skills') as ChoiceStep | undefined
      const keep = skillsStep ? new Set(skillsStep.options(draft).map((o) => o.value)) : null
      const current = answers.skills
      if (keep && Array.isArray(current)) patch.skills = current.filter((x) => keep.has(x))
    }
    const err = await (role === 'recruiter' ? updateRecruiterAnswers : updateSeekerAnswers)(patch)
    setBusy(false)
    if (err) return toast.error('Could not save that', 'Check your connection and try again.')
    await queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY })
    toast.success('Saved')
    onSaved()
  }

  return (
    <div className="mt-3 space-y-4">
      <p className="font-semibold leading-snug">{step.question(draft).replace(/\?$/, '?')}</p>
      {step.kind === 'text' && (
        <input
          autoFocus
          aria-label={label(step)}
          value={typeof value === 'string' ? value : ''}
          maxLength={step.maxLength}
          placeholder={step.placeholder}
          onChange={(e) => setValue(e.target.value)}
          className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink"
        />
      )}
      {step.kind === 'single' && <SingleChoice step={step} answers={draft} onPick={setValue} />}
      {step.kind === 'multi' && <MultiChoice step={step} answers={draft} onPick={toggle} />}
      {step.kind === 'salary' && <SalaryInput value={value} onChange={setValue} invalid={badSalary} />}
      <div className="flex items-center gap-3">
        <Button className="!px-5 !py-2.5 !text-sm" disabled={!canSave} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</Button>
        <Button variant="ghost" className="!px-5 !py-2.5 !text-sm" disabled={busy} onClick={onCancel}>Cancel</Button>
        {missing && <span className="text-sm text-muted">This one is needed.</span>}
      </div>
    </div>
  )
}

/** What the person told us when they signed up, each answer editable on the spot. */
export default function ProfileDetails({ answers, role = 'seeker' }: { answers: Answers; role?: DetailsRole }) {
  const [editing, setEditing] = useState<string | null>(null)
  const steps = role === 'recruiter'
    ? RECRUITER_STEPS.map((id) => STEPS.find((s) => s.id === id)).filter((s): s is Step => Boolean(s))
    : activeSteps(answers).filter((s) => !SKIP.has(s.id))

  return (
    <Card title={role === 'recruiter' ? 'Your answers' : 'Your details'}>
      <ul className="divide-y divide-line">
        {steps.map((s) => {
          const open = editing === s.id
          const value = isAnswered(s, answers) ? readable(s, answers) : ''
          return (
            <li key={s.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wide text-muted">{label(s)}</p>
                  {!open && <p className="mt-0.5 break-words">{value || <span className="text-muted">Not added</span>}</p>}
                </div>
                {!open && (
                  <button
                    type="button"
                    onClick={() => setEditing(s.id)}
                    aria-label={`${value ? 'Edit' : 'Add'} ${label(s).toLowerCase()}`}
                    className="shrink-0 text-sm font-semibold underline-offset-2 hover:underline"
                  >
                    {value ? 'Edit' : 'Add'}
                  </button>
                )}
              </div>
              {open && <Editor step={s} answers={answers} role={role} onSaved={() => setEditing(null)} onCancel={() => setEditing(null)} />}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

import { Fragment } from 'react'
import { PERIODS, SALARY_CURRENCIES, parseSalary } from '../onboarding/steps'
import type { Answers, ChoiceStep, Period } from '../onboarding/steps'

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''))

export function SalaryInput({
  value,
  onChange,
  invalid,
}: {
  value: string | string[] | undefined
  onChange: (v: string[]) => void
  invalid: boolean
}) {
  const { period, min, max, currency } = parseSalary(value)
  const symbol = (SALARY_CURRENCIES.find((c) => c.code === currency)?.label.match(/\(([^)]+)\)/)?.[1]) ?? currency
  const digits = (s: string) => s.replace(/\D/g, '').slice(0, 9)
  const field = (id: string, label: string, v: string, set: (x: string) => void) => (
    <div className="flex-1">
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
      <div className="flex items-center rounded-2xl border border-line bg-white px-4 focus-within:border-ink">
        <span className="text-xl text-muted" aria-hidden="true">{symbol}</span>
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          value={v ? Number(v).toLocaleString('en-US') : ''}
          onChange={(e) => set(digits(e.target.value))}
          placeholder="0"
          className="w-full bg-transparent px-2 py-4 text-xl outline-none"
        />
      </div>
    </div>
  )
  return (
    <div>
      <label htmlFor="salary-currency" className="mb-1.5 block text-sm font-semibold">Currency</label>
      <select id="salary-currency" value={currency} onChange={(e) => onChange([period, min, max, e.target.value])}
        className="mb-5 block w-full max-w-xs rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink">
        {SALARY_CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
      </select>
      <div role="radiogroup" aria-label="How often you are paid" className="mb-5 inline-flex rounded-full bg-chip p-1">
        {PERIODS.map((p) => (
          <button
            key={p.value}
            type="button"
            role="radio"
            aria-checked={period === p.value}
            onClick={() => onChange([p.value as Period, min, max, currency])}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              period === p.value ? 'bg-ink text-paper' : 'text-muted hover:text-ink'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex gap-3">
        {field('salary-min', 'From', min, (x) => onChange([period, x, max, currency]))}
        {field('salary-max', 'To', max, (x) => onChange([period, min, x, currency]))}
      </div>
      {invalid && (
        <p role="alert" className="mt-3 text-sm font-semibold text-accent">
          The first number should be lower than the second.
        </p>
      )}
    </div>
  )
}

export function SingleChoice({ step, answers, onPick }: { step: ChoiceStep; answers: Answers; onPick: (v: string) => void }) {
  const current = one(answers[step.id])
  return (
    <div role="radiogroup" aria-label={step.question(answers)} className="space-y-3">
      {step.options(answers).map((o, i, all) => {
        const on = current === o.value
        const heading = o.group && o.group !== all[i - 1]?.group
        return (
          <Fragment key={o.value}>
          {heading && <p className={`text-xs font-bold uppercase tracking-wide text-muted ${i > 0 ? 'pt-3' : ''}`}>{o.group}</p>}
          <button
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(o.value)}
            className={`flex w-full items-center gap-4 rounded-2xl border px-5 py-4 text-left transition ${
              on ? 'border-ink bg-chip' : 'border-line bg-white hover:border-ink/50'
            }`}
          >
            <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${on ? 'border-ink' : 'border-muted/50'}`}>
              {on && <span className="h-2.5 w-2.5 rounded-full bg-ink" />}
            </span>
            <span>
              <span className="block text-lg font-semibold leading-snug">{o.label}</span>
              {o.hint && <span className="block text-sm text-muted">{o.hint}</span>}
            </span>
          </button>
          </Fragment>
        )
      })}
    </div>
  )
}

export function MultiChoice({ step, answers, onPick }: { step: ChoiceStep; answers: Answers; onPick: (v: string) => void }) {
  const cur = Array.isArray(answers[step.id]) ? (answers[step.id] as string[]) : []
  return (
    <div role="group" aria-label={step.question(answers)} className="flex flex-wrap gap-2.5">
      {step.options(answers).map((o) => {
        const on = cur.includes(o.value)
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(o.value)}
            className={`rounded-full border px-5 py-2.5 text-base font-semibold transition ${
              on ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink/50'
            }`}
          >
            {on && <span aria-hidden="true">✓ </span>}
            {o.label}
            {o.hint && !on && <span className="ml-1.5 font-normal text-muted">· {o.hint}</span>}
          </button>
        )
      })}
    </div>
  )
}

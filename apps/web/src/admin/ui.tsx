import type { ReactNode } from 'react'

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold">{label}</span>
      {hint && <span className="ml-2 text-sm text-muted">{hint}</span>}
      <div className="mt-1.5">{children}</div>
    </label>
  )
}

export function Pill({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'good' | 'warn' }) {
  const c = tone === 'good' ? 'bg-leaf-soft text-leaf' : tone === 'warn' ? 'bg-accent-soft text-accent' : 'bg-chip text-muted'
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${c}`}>{children}</span>
}

/** A big tappable answer, used in the step-by-step builders. */
export function Choice({ selected, onClick, title, hint, badge }: { selected: boolean; onClick: () => void; title: string; hint?: string; badge?: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`w-full rounded-2xl border px-5 py-4 text-left transition ${selected ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`}
    >
      <span className="flex items-center justify-between gap-3 font-semibold">{title}{badge}</span>
      {hint && <span className={`mt-0.5 block text-sm ${selected ? 'text-paper/70' : 'text-muted'}`}>{hint}</span>}
    </button>
  )
}

export function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-3xl border border-line bg-white p-4 sm:p-5">
      <p className="text-sm font-semibold text-muted">{label}</p>
      <p className="mt-2 text-3xl font-extrabold leading-none tracking-tight sm:text-4xl">{value}</p>
      {hint && <p className="mt-2 text-xs text-muted sm:text-sm">{hint}</p>}
    </div>
  )
}
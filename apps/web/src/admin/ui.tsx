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

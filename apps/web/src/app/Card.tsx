import type { ReactNode } from 'react'

export function Kicker({ children }: { children: ReactNode }) {
  return <p className="text-xs font-bold uppercase tracking-wide text-muted">{children}</p>
}

export function Card({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-3xl border border-line bg-white p-6 ${className}`}>
      {title && <Kicker>{title}</Kicker>}
      <div className={title ? 'mt-3' : ''}>{children}</div>
    </section>
  )
}

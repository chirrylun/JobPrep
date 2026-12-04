import type { ReactNode } from 'react'
import { Kicker } from './Card'

export const Head = ({ kicker, title, text }: { kicker: string; title: string; text?: string }) => (
  <div><Kicker>{kicker}</Kicker><h1 className="mt-2 text-4xl sm:text-5xl">{title}</h1>{text && <p className="mt-2 max-w-xl text-lg text-muted">{text}</p>}</div>
)

/** A filter pill. Pressed pills turn dark, like the choices in onboarding. */
export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${on ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`}>
      {children}
    </button>
  )
}

/** A labelled row of pills. */
export function FilterRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-16 shrink-0 text-sm font-semibold text-muted">{label}</span>
      {children}
    </div>
  )
}

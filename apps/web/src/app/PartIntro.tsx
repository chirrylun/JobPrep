import type { ReactNode } from 'react'
import { Button } from '../components/Button'
import { Kicker } from './Card'

/** The screen shown before each part of a test, the same for questions and simulations. */
export type IntroSection = { heading: string; items: ReactNode[] }

export function PartIntro({ kicker, title, text, facts, sections, action, onStart, clock }: {
  kicker: string; title: string; text?: string; facts?: ReactNode[]; sections?: IntroSection[]; action: string; onStart: () => void; clock?: string | null
}) {
  return (
    <div className="mx-auto max-w-2xl fade-up">
      <div className="flex items-center justify-between gap-3">
        <Kicker>{kicker}</Kicker>
        {clock && <span className="font-bold tabular-nums" aria-label="Time left">{clock}</span>}
      </div>
      <h1 className="mt-2 text-3xl font-extrabold leading-tight">{title}</h1>
      {text && <p className="mt-4 whitespace-pre-line text-lg leading-snug">{text}</p>}
      {facts && facts.length > 0 && <ul className="mt-4 space-y-1.5 text-muted">{facts.map((f, i) => <li key={i}>{f}</li>)}</ul>}
      {sections?.map((sec) => (
        <section key={sec.heading} className="mt-6">
          <h2 className="text-base font-extrabold">{sec.heading}</h2>
          <ul className="mt-2 space-y-2 border-l-2 border-line pl-4 leading-snug">{sec.items.map((f, i) => <li key={i}>{f}</li>)}</ul>
        </section>
      ))}
      <Button className="mt-8 w-full py-4 text-lg" onClick={onStart}>{action}</Button>
    </div>
  )
}

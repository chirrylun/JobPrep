import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

/* Small pieces shared by the pitch pages (For recruiters, For job seekers). */

/** Counts up to a number. Shows the number at once if the person asked for less motion. */
export function CountUp({ to, delay = 0, run = true }: { to: number; delay?: number; run?: boolean }) {
  const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const [n, setN] = useState(still ? to : 0)
  useEffect(() => {
    if (still || !run) return
    let raf = 0
    const start = performance.now() + delay * 1000
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 900))
      setN(Math.round(to * (1 - Math.pow(1 - t, 3))))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, delay, run, still])
  return <>{n}</>
}

/** Big two-tone heading: first line ink, second line orange. */
export function Title({ top, bottom, className = '' }: { top: string; bottom: string; className?: string }) {
  return (
    <h2 className={`text-4xl sm:text-5xl ${className}`}>
      {top}<br /><span className="text-accent">{bottom}</span>
    </h2>
  )
}

export const Icon = ({ children }: { children: ReactNode }) => (
  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)

export const Check = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" className="mt-0.5 shrink-0" aria-hidden="true">
    <circle cx="12" cy="12" r="12" fill="#e4572e" /><path d="m7 12.5 3.2 3.2L17 8.8" fill="none" stroke="#fdfcfa" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)


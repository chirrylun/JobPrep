import { useEffect, useRef, useState } from 'react'

/* Style strings and a hook shared by the pitch pages (For recruiters, For job seekers). */

export const eyebrow = 'inline-block rounded-full bg-accent-soft px-4 py-1.5 text-sm font-semibold normal-case tracking-normal'
export const card = 'rounded-[28px] border border-line bg-white p-6 shadow-[0_1px_2px_rgba(35,31,32,0.04),0_12px_32px_-12px_rgba(35,31,32,0.12)] sm:p-7'
export const kicker = 'text-xs font-bold uppercase tracking-wide text-muted'
export const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`

/** True once the element has scrolled into view. Everything shows straight away without IntersectionObserver. */
export function useInView<T extends Element>(threshold = 0.3) {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { threshold })
    io.observe(el)
    return () => io.disconnect()
  }, [threshold])
  return [ref, seen] as const
}

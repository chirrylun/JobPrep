import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

/** Slides its children up and fades them in once they scroll into view. */
export default function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode
  /** Seconds to wait, used to bring things in one after another */
  delay?: number
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  // Browsers without IntersectionObserver just show everything straight away
  const [shown, setShown] = useState(typeof IntersectionObserver === 'undefined')

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShown(true)
          io.disconnect()
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      className={`reveal ${shown ? 'reveal-in' : ''} ${className}`}
      style={{ transitionDelay: shown ? `${delay}s` : '0s' }}
    >
      {children}
    </div>
  )
}

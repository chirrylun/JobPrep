import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ToastContext } from './toastContext'
import type { ToastInput, ToastTone, Toaster } from './toastContext'

type Item = ToastInput & { id: number; tone: ToastTone }

const MAX_VISIBLE = 3
const DEFAULT_MS: Record<ToastTone, number> = { success: 4000, info: 5000, warn: 8000, error: 8000 }

const TONE: Record<ToastTone, { ring: string; chip: string; icon: string }> = {
  success: { ring: 'border-leaf/40', chip: 'bg-leaf-soft text-leaf', icon: 'M5 12.5l4.5 4.5L19 7.5' },
  error: { ring: 'border-accent/50', chip: 'bg-accent-soft text-accent', icon: 'M6 6l12 12M18 6L6 18' },
  warn: { ring: 'border-accent/40', chip: 'bg-accent-soft text-accent', icon: 'M12 8v5M12 16.5v.5M10.3 4.2L2.8 17.5A2 2 0 004.5 20.5h15a2 2 0 001.7-3L13.7 4.2a2 2 0 00-3.4 0z' },
  info: { ring: 'border-line', chip: 'bg-chip text-ink', icon: 'M12 11v6M12 7.5v.5M12 21a9 9 0 100-18 9 9 0 000 18z' },
}

function ToastCard({ item, onClose }: { item: Item; onClose: () => void }) {
  const [paused, setPaused] = useState(false)
  const ms = item.duration ?? DEFAULT_MS[item.tone]
  const left = useRef(ms)
  const started = useRef(0)

  // The timer stops while the pointer or focus is on the toast, so there is time to read it and press the action.
  useEffect(() => {
    if (ms === 0 || paused) return
    started.current = Date.now()
    const t = setTimeout(onClose, left.current)
    return () => {
      clearTimeout(t)
      left.current = Math.max(1500, left.current - (Date.now() - started.current))
    }
  }, [ms, paused, onClose])

  const t = TONE[item.tone]
  return (
    <li
      role={item.tone === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={`toast-in pointer-events-auto flex items-start gap-3 rounded-2xl border bg-white p-3.5 pr-2.5 shadow-[0_10px_30px_-12px_rgba(35,31,32,0.35)] ${t.ring}`}
    >
      <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${t.chip}`} aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={t.icon} /></svg>
      </span>
      <div className="min-w-0 flex-1 py-0.5">
        <p className="text-base font-semibold leading-snug">{item.title}</p>
        {item.body && <p className="mt-0.5 text-sm leading-snug text-muted">{item.body}</p>}
        {item.action && (
          <button
            type="button"
            onClick={() => { item.action?.onClick(); onClose() }}
            className="mt-2 rounded-full bg-ink px-4 py-1.5 text-sm font-semibold text-paper transition hover:bg-black"
          >
            {item.action.label}
          </button>
        )}
      </div>
      <button type="button" onClick={onClose} aria-label="Dismiss" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted transition hover:bg-chip hover:text-ink">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </li>
  )
}

/** Wrap the app once. Messages stack at the bottom, above the phone navigation bar. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([])
  const nextId = useRef(1)

  const dismiss = useCallback((id: number) => setItems((all) => all.filter((i) => i.id !== id)), [])
  const show = useCallback((t: ToastInput) => {
    const id = nextId.current++
    // The same message twice in a row replaces the first one instead of stacking.
    setItems((all) => [...all.filter((i) => !(i.title === t.title && i.body === t.body)), { ...t, id, tone: t.tone ?? 'info' }].slice(-MAX_VISIBLE))
    return id
  }, [])

  const api = useMemo<Toaster>(() => {
    const tone = (tn: ToastTone) => (title: string, body?: string) => show({ tone: tn, title, body })
    return { show, dismiss, success: tone('success'), error: tone('error'), info: tone('info'), warn: tone('warn') }
  }, [show, dismiss])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ol aria-label="Notifications" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 mx-auto flex w-full max-w-md flex-col gap-2 px-4 md:bottom-6">
        {items.map((i) => <ToastCard key={i.id} item={i} onClose={() => dismiss(i.id)} />)}
      </ol>
    </ToastContext.Provider>
  )
}

import { createContext, useContext } from 'react'

export type ToastTone = 'success' | 'error' | 'info' | 'warn'
export type ToastInput = {
  tone?: ToastTone
  /** One short sentence. */
  title: string
  /** Optional second line with more detail. */
  body?: string
  /** One optional action, like "Undo" or "Try again". */
  action?: { label: string; onClick: () => void }
  /** Milliseconds before it goes away. 0 keeps it until dismissed. Errors and warnings stay longer. */
  duration?: number
}

export type Toaster = {
  show: (t: ToastInput) => number
  success: (title: string, body?: string) => number
  error: (title: string, body?: string) => number
  info: (title: string, body?: string) => number
  warn: (title: string, body?: string) => number
  dismiss: (id: number) => void
}

export const ToastContext = createContext<Toaster | null>(null)

/** Show a message from anywhere inside the app: `const toast = useToast(); toast.success('Saved')`. */
export function useToast(): Toaster {
  const t = useContext(ToastContext)
  if (!t) throw new Error('useToast needs <ToastProvider>')
  return t
}

import { useState } from 'react'
import { Button } from './Button'
import { isSupabaseConfigured } from '../lib/supabase'
import { sendEmailLink, signInWithGoogle } from '../lib/auth'

type Props = { emailLabel?: string; onBeforeLeave?: () => void }

export default function AuthForm({ emailLabel = 'Email me a sign-in link', onBeforeLeave }: Props) {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle')
  const [error, setError] = useState('')

  async function onEmail(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setState('busy')
    onBeforeLeave?.()
    const err = await sendEmailLink(email.trim())
    if (err) {
      setError(err)
      setState('idle')
    } else setState('sent')
  }

  async function onGoogle() {
    setError('')
    onBeforeLeave?.()
    const err = await signInWithGoogle()
    if (err) setError(err)
  }

  if (!isSupabaseConfigured) {
    return (
      <p className="rounded-2xl bg-accent-soft px-4 py-3 text-sm">
        Sign-up isn't switched on yet. Your answers are saved on this device.
      </p>
    )
  }

  if (state === 'sent') {
    return (
      <div className="rounded-2xl bg-leaf-soft p-5" role="status">
        <p className="font-semibold">Check your email.</p>
        <p className="mt-1 text-muted">
          We sent a link to <strong className="text-ink">{email}</strong>. Open it and you're in. It may take a minute.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Button type="button" variant="ghost" className="w-full" onClick={onGoogle}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.7-2 5-4.3 6.5v5.4h6.9c4-3.7 6.7-9.2 6.7-15.9z" />
          <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-6.9-5.4c-2 1.3-4.5 2.1-7.6 2.1-5.8 0-10.8-3.9-12.5-9.2H4.4v5.6C8 41.1 15.4 46 24 46z" />
          <path fill="#FBBC05" d="M11.5 28.2c-.4-1.3-.7-2.7-.7-4.2s.3-2.9.7-4.2v-5.6H4.4C2.9 17.2 2 20.5 2 24s.9 6.8 2.4 9.8l7.1-5.6z" />
          <path fill="#EA4335" d="M24 10.6c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.1 29.9 2 24 2 15.4 2 8 6.9 4.4 14.2l7.1 5.6c1.7-5.3 6.7-9.2 12.5-9.2z" />
        </svg>
        Continue with Google
      </Button>
      <div className="flex items-center gap-3 text-sm text-muted">
        <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
      </div>
      <form onSubmit={onEmail} className="space-y-3">
        <label htmlFor="email" className="block text-sm font-semibold">Your email</label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="w-full rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink"
        />
        <Button type="submit" className="w-full" disabled={state === 'busy' || !email.includes('@')}>
          {state === 'busy' ? 'Sending...' : emailLabel}
        </Button>
        <p className="text-sm text-muted">No password to remember. We email you a link, you tap it, you're in.</p>
      </form>
      {error && <p role="alert" className="text-sm font-semibold text-accent">{error}</p>}
    </div>
  )
}

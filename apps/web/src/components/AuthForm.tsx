import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from './Button'
import { isSupabaseConfigured } from '../lib/supabase'
import { sendEmailLink, signInWithProvider } from '../lib/auth'
import { cleanCode, referralExists, storeReferral, storedReferral } from '../lib/referral'

type Props = { emailLabel?: string; onBeforeLeave?: () => void | Promise<void>; referral?: boolean }

/** "Have a referral code?" for people signing up. The code is kept until they are signed in, then attached to the account. */
function ReferralField() {
  const [code, setCode] = useState(storedReferral)
  const [open, setOpen] = useState(() => storedReferral() !== '')
  const [checked, setChecked] = useState<{ code: string; ok: boolean } | null>(null)
  useEffect(() => {
    if (code.length !== 8) return
    let stop = false
    void referralExists(code).then((v) => { if (!stop) setChecked({ code, ok: v }) })
    return () => { stop = true }
  }, [code])
  // An answer only counts for the code it was asked about.
  const ok = checked && checked.code === code ? checked.ok : null
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold underline">Have a referral code?</button>
  }
  return (
    <div>
      <label htmlFor="referral" className="block text-sm font-semibold">Referral code <span className="font-normal text-muted">(optional)</span></label>
      <input
        id="referral" value={code} maxLength={8} autoComplete="off" autoCapitalize="characters" spellCheck={false}
        onChange={(e) => { const c = cleanCode(e.target.value); setCode(c); storeReferral(c) }}
        placeholder="8 letters and numbers"
        className="mt-2 w-full rounded-2xl border border-line bg-white px-4 py-3 font-mono text-base uppercase tracking-widest outline-none focus:border-ink"
      />
      {ok === true && <p role="status" className="mt-1.5 text-sm font-semibold text-leaf">Code accepted. You and your friend both gain when you start.</p>}
      {ok === false && <p role="status" className="mt-1.5 text-sm font-semibold text-accent">We do not recognise that code.</p>}
    </div>
  )
}

export default function AuthForm({ emailLabel = 'Email me a sign-in link', onBeforeLeave, referral = false }: Props) {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle')
  const [error, setError] = useState('')

  async function onEmail(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setState('busy')
    await onBeforeLeave?.()
    const err = await sendEmailLink(email.trim())
    if (err) {
      setError(err)
      setState('idle')
    } else setState('sent')
  }

  async function onProvider(provider: 'google' | 'github') {
    setError('')
    await onBeforeLeave?.()
    const err = await signInWithProvider(provider)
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
      <Button type="button" variant="ghost" className="w-full" onClick={() => onProvider('google')}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.7-2 5-4.3 6.5v5.4h6.9c4-3.7 6.7-9.2 6.7-15.9z" />
          <path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-6.9-5.4c-2 1.3-4.5 2.1-7.6 2.1-5.8 0-10.8-3.9-12.5-9.2H4.4v5.6C8 41.1 15.4 46 24 46z" />
          <path fill="#FBBC05" d="M11.5 28.2c-.4-1.3-.7-2.7-.7-4.2s.3-2.9.7-4.2v-5.6H4.4C2.9 17.2 2 20.5 2 24s.9 6.8 2.4 9.8l7.1-5.6z" />
          <path fill="#EA4335" d="M24 10.6c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.1 29.9 2 24 2 15.4 2 8 6.9 4.4 14.2l7.1 5.6c1.7-5.3 6.7-9.2 12.5-9.2z" />
        </svg>
        Continue with Google
      </Button>
      <Button type="button" variant="ghost" className="w-full" onClick={() => onProvider('github')}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.34.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.25 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
        </svg>
        Continue with GitHub
      </Button>
      {referral && <ReferralField />}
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
      </form>
      <p className="text-xs text-muted">
        By continuing, you agree to our <Link to="/terms" className="underline">Terms</Link> and{' '}
        <Link to="/privacy" className="underline">Privacy Policy</Link>.
      </p>
      {error && <p role="alert" className="text-sm font-semibold text-accent">{error}</p>}
    </div>
  )
}

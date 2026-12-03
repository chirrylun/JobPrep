import { useState } from 'react'
import { subscribeNewsletter } from '../lib/newsletter'

/** Email sign-up for the dark footer. */
export default function NewsletterForm() {
  const [email, setEmail] = useState('')
  const [trap, setTrap] = useState('') // hidden field: people never fill it in, bots often do
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [error, setError] = useState('')

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (trap) {
      setState('done') // quietly pretend, so bots learn nothing
      return
    }
    setState('busy')
    const err = await subscribeNewsletter(email)
    if (err) {
      setError(err)
      setState('idle')
    } else setState('done')
  }

  if (state === 'done') {
    return (
      <p role="status" className="rounded-2xl bg-white/10 px-5 py-4 text-base">
        You're on the list. Watch your inbox.
      </p>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <label htmlFor="newsletter-email" className="block text-lg font-semibold">
        Get interview tips and new tests by email
      </label>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <input
          id="newsletter-email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="min-w-0 flex-1 rounded-full border border-white/20 bg-white/5 px-5 py-3.5 text-base text-paper outline-none placeholder:text-paper/50 focus:border-paper"
        />
        <input
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          value={trap}
          onChange={(e) => setTrap(e.target.value)}
          name="website"
          className="absolute -left-[9999px] h-0 w-0 opacity-0"
        />
        <button
          type="submit"
          disabled={state === 'busy' || !email.includes('@')}
          className="rounded-full bg-paper px-7 py-3.5 text-base font-semibold text-ink transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {state === 'busy' ? 'Adding...' : 'Subscribe'}
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-accent-soft">{error}</p>}
      <p className="mt-3 text-sm text-paper/60">
        One email every now and then. Unsubscribe any time. See our{' '}
        <a href="/privacy" className="underline">Privacy Policy</a>.
      </p>
    </form>
  )
}

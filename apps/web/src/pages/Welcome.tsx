import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Logo from '../components/Logo'
import { ButtonLink } from '../components/Button'
import { supabase } from '../lib/supabase'
import { claimOnServer, clearDraft, loadDraft } from '../lib/onboardingApi'
import { BENEFITS, firstName } from '../onboarding/steps'
import type { Path } from '../../../../packages/shared/src/index'

export default function Welcome() {
  const [state, setState] = useState<'checking' | 'in' | 'out'>(supabase ? 'checking' : 'out')
  const [saved, setSaved] = useState(true)
  const draft = loadDraft()
  const path = (Array.isArray(draft.answers.path) ? draft.answers.path[0] : draft.answers.path) as Path | undefined
  const name = firstName(draft.answers)

  useEffect(() => {
    if (!supabase) return
    let handled = false
    async function finish() {
      if (handled) return
      handled = true
      setState('in')
      if (draft.sessionId && Object.keys(draft.answers).length) {
        const ok = await claimOnServer(draft.sessionId)
        setSaved(ok)
        if (ok) clearDraft()
      }
    }
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) void finish()
    })
    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) void finish()
      else window.setTimeout(() => !handled && setState('out'), 2500)
    })
    return () => data.subscription.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-5 py-12">
      <Logo />
      {state === 'checking' && <p className="mt-10 text-lg text-muted" role="status">Signing you in...</p>}
      {state === 'out' && (
        <>
          <h1 className="mt-10 text-4xl">That link didn't work</h1>
          <p className="mb-6 mt-3 text-lg text-muted">Links can expire. Let's try again.</p>
          <div><ButtonLink to="/login">Log in</ButtonLink></div>
        </>
      )}
      {state === 'in' && (
        <div className="fade-up">
          <h1 className="mt-10 text-4xl sm:text-5xl">{name ? `Welcome, ${name}!` : 'Welcome!'}</h1>
          <p className="mt-4 text-lg text-muted">You're in. Here's what's next:</p>
          {path && (
            <ul className="mt-5 space-y-3">
              {BENEFITS[path].map((b) => (
                <li key={b} className="flex gap-3 text-lg leading-snug">
                  <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-leaf" />
                  {b}
                </li>
              ))}
            </ul>
          )}
          {!saved && (
            <p className="mt-6 rounded-2xl bg-accent-soft px-4 py-3 text-sm">
              We couldn't attach your answers just now. They're still saved on this device.
            </p>
          )}
          <p className="mt-8 text-sm text-muted">
            The next screens are still being built. <Link to="/" className="font-semibold text-ink underline">Back to home</Link>
          </p>
        </div>
      )}
    </main>
  )
}

import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Logo from '../components/Logo'
import { ButtonLink } from '../components/Button'
import { supabase } from '../lib/supabase'
import { claimOnServer, clearDraft, loadDraft } from '../lib/onboardingApi'
import { claimGuestIfAny } from '../lib/guest'
import { takePartnerIntent } from '../lib/partner'

/** The page the sign-in link lands on. It saves their answers, then sends them to their dashboard. */
export default function Welcome() {
  const navigate = useNavigate()
  const [state, setState] = useState<'checking' | 'out' | 'unsaved'>(supabase ? 'checking' : 'out')
  const handled = useRef(false)

  useEffect(() => {
    if (!supabase) return
    const draft = loadDraft()

    async function finish() {
      if (handled.current) return
      handled.current = true
      // Partners signed in from /partners. They have their own dashboard and no onboarding to claim.
      if (takePartnerIntent()) {
        navigate('/partner', { replace: true })
        return
      }
      // Only a finished onboarding is attached. A half-finished one would create an account with missing answers.
      if (draft.done && draft.sessionId && Object.keys(draft.answers).length) {
        const ok = await claimOnServer(draft.sessionId)
        if (ok) clearDraft()
        else {
          setState('unsaved')
          return
        }
      }
      await claimGuestIfAny()
      navigate('/app', { replace: true })
    }

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session && !session.user.is_anonymous) void finish()
    })
    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (session && !session.user.is_anonymous) void finish()
      else window.setTimeout(() => !handled.current && setState('out'), 2500)
    })
    return () => data.subscription.unsubscribe()
  }, [navigate])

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
      {state === 'unsaved' && (
        <>
          <h1 className="mt-10 text-4xl">You're in</h1>
          <p className="mb-6 mt-3 text-lg text-muted">
            We couldn't attach your answers just now. They're still saved on this device, so nothing is lost.
          </p>
          <div><ButtonLink to="/app">Go to my dashboard</ButtonLink></div>
        </>
      )}
    </main>
  )
}

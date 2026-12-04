import { useEffect, useState } from 'react'
import { supabase } from './supabase'

/**
 * Guests take a test without an account. They get a hidden, temporary sign-in (Supabase "anonymous" user) so the
 * server can keep their answers. If they make an account afterwards, their results move across with a claim code.
 */
const CODE_KEY = 'jobprep.guestclaim.v1'

export type SessionKind = 'loading' | 'none' | 'guest' | 'member'

export function useSessionKind(): SessionKind {
  const [kind, setKind] = useState<SessionKind>(supabase ? 'loading' : 'none')
  useEffect(() => {
    if (!supabase) return
    const of = (s: { user: { is_anonymous?: boolean } } | null): SessionKind => (!s ? 'none' : s.user.is_anonymous ? 'guest' : 'member')
    void supabase.auth.getSession().then(({ data }) => setKind(of(data.session)))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setKind(of(s)))
    return () => data.subscription.unsubscribe()
  }, [])
  return kind
}

/** Makes sure there is a session. Signs in as a guest when there is none. */
export async function ensureSession(): Promise<'guest' | 'member'> {
  if (!supabase) throw new Error('GUEST_OFF')
  const { data } = await supabase.auth.getSession()
  if (data.session) return data.session.user.is_anonymous ? 'guest' : 'member'
  const { error } = await supabase.auth.signInAnonymously()
  if (error) throw new Error('GUEST_OFF')
  return 'guest'
}

/** Call right before a guest leaves to sign up or log in, so their results can follow them. */
export async function prepareGuestClaim(): Promise<void> {
  if (!supabase) return
  const { data } = await supabase.auth.getSession()
  if (!data.session?.user.is_anonymous) return
  const { data: code, error } = await supabase.rpc('guest_claim_code')
  if (!error && typeof code === 'string') {
    try { localStorage.setItem(CODE_KEY, code) } catch { /* private mode: results just won't follow */ }
  }
}

/** After signing in: bring across any results the person got as a guest on this device. */
export async function claimGuestIfAny(): Promise<void> {
  if (!supabase) return
  let code: string | null = null
  try { code = localStorage.getItem(CODE_KEY) } catch { /* ignore */ }
  if (!code) return
  const { error } = await supabase.rpc('claim_guest', { p_code: code })
  if (!error) {
    try { localStorage.removeItem(CODE_KEY) } catch { /* ignore */ }
  }
}

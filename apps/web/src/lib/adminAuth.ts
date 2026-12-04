import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

/** The current sign-in. undefined while we are still finding out, null when signed out. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null)
  useEffect(() => {
    if (!supabase) return
    // Fires once straight away with the saved session, then on every change.
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  return session
}

export type Gate =
  | { status: 'loading' }
  | { status: 'out' }
  | { status: 'denied'; email: string }
  | { status: 'ok'; email: string; userId: string }

/** Is this browser signed in as an admin? Asked of the database, never guessed on the page. */
export function useAdminGate(): Gate {
  const session = useSession()
  const userId = session?.user.id
  const check = useQuery({
    queryKey: ['admin', 'gate', userId],
    enabled: Boolean(userId),
    staleTime: 60_000,
    queryFn: async () => {
      if (!supabase) return false
      const { data, error } = await supabase.rpc('is_admin')
      if (error) throw error
      return data === true
    },
  })
  if (session === undefined) return { status: 'loading' }
  if (!session) return { status: 'out' }
  const email = session.user.email ?? ''
  if (check.isPending) return { status: 'loading' }
  if (check.isError || !check.data) return { status: 'denied', email }
  return { status: 'ok', email, userId: session.user.id }
}

export async function signInWithPassword(email: string, password: string): Promise<string | null> {
  if (!supabase) return 'Sign-in is not switched on yet.'
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  if (!error) return null
  return error.message.toLowerCase().includes('invalid') ? 'That email and password do not match.' : error.message
}

/** First time, or forgot it: email a link that opens the set-a-password page. */
export async function sendPasswordLink(email: string): Promise<string | null> {
  if (!supabase) return 'Sign-in is not switched on yet.'
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}/admin/set-password`,
  })
  return error ? error.message : null
}

export async function setNewPassword(password: string): Promise<string | null> {
  if (!supabase) return 'Sign-in is not switched on yet.'
  const { error } = await supabase.auth.updateUser({ password })
  return error ? error.message : null
}

export async function adminSignOut() {
  await supabase?.auth.signOut()
}

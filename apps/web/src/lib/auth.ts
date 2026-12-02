import { supabase } from './supabase'

const back = () => `${window.location.origin}/welcome`

export async function sendEmailLink(email: string) {
  if (!supabase) return 'Sign-up is not switched on yet.'
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: back() },
  })
  return error ? error.message : null
}

export async function signInWithGoogle() {
  if (!supabase) return 'Sign-up is not switched on yet.'
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: back() },
  })
  return error ? error.message : null
}

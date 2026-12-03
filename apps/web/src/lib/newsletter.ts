import { supabase } from './supabase'

/** Returns an error message, or null when the email was saved. */
export async function subscribeNewsletter(email: string, source = 'footer'): Promise<string | null> {
  if (!supabase) return 'Sign-up is not switched on yet.'
  const { error } = await supabase.rpc('subscribe_newsletter', { p_email: email.trim(), p_source: source })
  if (error) return /invalid email/i.test(error.message) ? 'That email does not look right.' : 'Something went wrong. Please try again.'
  return null
}

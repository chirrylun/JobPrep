import { createClient } from '@supabase/supabase-js'

/** Only the site address matters. A pasted "/rest/v1/" (or any path) would break sign-in. */
function cleanUrl(raw: string | undefined) {
  if (!raw) return ''
  try {
    return new URL(raw.trim()).origin
  } catch {
    return ''
  }
}

const url = cleanUrl(import.meta.env.VITE_SUPABASE_URL)
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

/** False until the two VITE_SUPABASE_* values are set in .env */
export const isSupabaseConfigured = Boolean(url && key)

export const supabase = isSupabaseConfigured ? createClient(url, key, {
  // PKCE: the sign-in link carries a one-time code instead of the access token, so a token never sits in the address bar.
  auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
}) : null

import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'

const KEY = 'jp_referral_code'
/** Letters and digits only, the way the server writes them. */
export const cleanCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)

export function storedReferral(): string {
  try { return cleanCode(localStorage.getItem(KEY) ?? '') } catch { return '' }
}
export function storeReferral(code: string) {
  try {
    const c = cleanCode(code)
    if (c) localStorage.setItem(KEY, c)
    else localStorage.removeItem(KEY)
  } catch { /* storage can be unavailable: the code can still be typed after sign-up */ }
}

/** A friend's link looks like jobsprep.online/?r=CODE. Remember it until the person signs up. */
export function rememberReferral() {
  try {
    const c = cleanCode(new URLSearchParams(window.location.search).get('r') ?? '')
    if (c.length === 8) localStorage.setItem(KEY, c)
  } catch { /* skipped */ }
}

/** Is this a real code? Used while someone types it on the sign-up form. */
export async function referralExists(code: string): Promise<boolean> {
  if (!supabase || cleanCode(code).length !== 8) return false
  const { data, error } = await supabase.rpc('referral_preview', { p_code: code })
  return !error && data === true
}

export type ClaimResult = 'ok' | 'invalid' | 'self' | 'already' | 'late' | 'error'

/** After sign-in: attach the remembered code to this account. First code wins on the server. */
export async function claimReferral(): Promise<ClaimResult | null> {
  const code = storedReferral()
  if (!code || !supabase) return null
  const { data, error } = await supabase.rpc('claim_referral', { p_code: code })
  if (error) return 'error'
  // Anything but a temporary failure is final, so the code is not tried again.
  try { localStorage.removeItem(KEY) } catch { /* nothing to clear */ }
  return data as ClaimResult
}

export const CLAIM_MESSAGE: Record<ClaimResult, string> = {
  ok: 'Code added. Finish your first test and you both get a free week.',
  invalid: 'That code does not match anyone. Check it and try again.',
  self: 'That is your own code. Share it with a friend instead.',
  already: 'You already used a referral code.',
  late: 'Codes can only be added in your first 7 days, before you pay for a plan.',
  error: 'Something went wrong. Try again in a moment.',
}

/** A code typed in by hand, after sign-up. */
export async function claimReferralCode(code: string): Promise<ClaimResult> {
  if (!supabase) return 'error'
  const { data, error } = await supabase.rpc('claim_referral', { p_code: code })
  return error ? 'error' : (data as ClaimResult)
}

export type MyReferral = {
  code: string
  invited: number
  seekers_active: number
  recruiters_paid: number
  earned_days: { seeker: number; recruiter: number }
  waiting_days: { seeker: number; recruiter: number }
  active_until: { seeker: string | null; recruiter: string | null }
  referred: boolean
  welcome_pending: boolean
  discount_percent: number
  cap_days: number
}

export const REFERRAL_KEY = ['referral'] as const

export function useMyReferral() {
  return useQuery({
    queryKey: REFERRAL_KEY,
    queryFn: async (): Promise<MyReferral> => {
      if (!supabase) throw new Error('not set up')
      const { data, error } = await supabase.rpc('my_referral')
      if (error) throw new Error(error.message)
      return data as MyReferral
    },
  })
}

export const referralLink = (code: string) => `${window.location.origin}/?r=${code}`

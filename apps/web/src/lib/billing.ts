import { useQuery } from '@tanstack/react-query'
import type { BillingRole, Currency, Interval, PrepaidMonths, RecruiterTier } from '../../../../packages/shared/src/index'
import { supabase } from './supabase'

export type BillingRow = {
  role: BillingRole
  source: 'trial' | 'card' | 'prepaid'
  status: 'trialing' | 'active' | 'past_due' | 'canceled' | 'expired'
  billing_interval: Interval | null
  currency: Currency | null
  trial_ends_at: string | null
  current_period_end: string | null
  cancel_at_period_end: boolean
  entitled: boolean
  /** Recruiters only: 'free', 'pro' or 'business'. */
  tier?: 'free' | RecruiterTier | null
}

export const BILLING_KEY = ['billing'] as const
const API = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/$/, '')

export function useBilling() {
  return useQuery({
    queryKey: BILLING_KEY,
    queryFn: async (): Promise<BillingRow[]> => {
      if (!supabase) return []
      const { data, error } = await supabase.rpc('my_billing')
      if (error) throw new Error(error.message)
      return (data ?? []) as BillingRow[]
    },
  })
}

export function useBillingConfig() {
  return useQuery({
    queryKey: ['billing-config'],
    queryFn: async () => {
      if (!API) return false
      // A slow or sleeping server is not the same as "payments are off", so let a failure throw and be retried.
      const r = await fetch(`${API}/billing/config`)
      if (!r.ok) throw new Error('billing config')
      return Boolean(((await r.json()) as { enabled?: boolean }).enabled)
    },
    staleTime: 5 * 60_000,
    retry: 5,
    retryDelay: 4000,
  })
}

/** 14 days, no card. Job seekers only, once. Returns an error message, or '' when it worked. */
export async function startFreeTrial(): Promise<string> {
  if (!supabase) return 'Sign-in is not set up.'
  const { error } = await supabase.rpc('start_free_trial')
  if (!error) return ''
  return /already/.test(error.message) ? 'You have already used your free trial.' : 'We could not start your trial. Please try again.'
}

async function call(path: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const { data: s } = (await supabase?.auth.getSession()) ?? { data: { session: null } }
  const token = s.session?.access_token
  if (!API || !token) return { ok: false, data: { error: 'Please sign in again.' } }
  const r = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  }).catch(() => null)
  if (!r) return { ok: false, data: { error: 'We could not reach the server. Please try again.' } }
  return { ok: r.ok, data: (await r.json().catch(() => ({}))) as Record<string, unknown> }
}

export type CheckoutChoice =
  | { method: 'card'; role: BillingRole; interval: Interval; tier?: RecruiterTier }
  | { method: 'naira'; role: BillingRole; months: PrepaidMonths; tier?: RecruiterTier }
  | { method: 'prepaid'; role: BillingRole; months: PrepaidMonths; currency: Currency; tier?: RecruiterTier }

/** Returns the payment page address, or an error message. */
export async function startCheckout(choice: CheckoutChoice): Promise<{ url?: string; error?: string }> {
  const { ok, data } = await call('/billing/checkout', choice)
  if (ok && typeof data.url === 'string') return { url: data.url }
  return { error: typeof data.error === 'string' ? data.error : 'We could not start the payment.' }
}

/** Ask the server to check a payment (or refresh the card plan) with Bachs. */
export async function confirmPayment(checkoutId?: string): Promise<'paid' | 'pending' | 'synced' | 'unknown'> {
  const { ok, data } = await call('/billing/confirm', checkoutId ? { checkout_id: checkoutId } : {})
  return ok && typeof data.state === 'string' ? (data.state as 'paid') : 'unknown'
}

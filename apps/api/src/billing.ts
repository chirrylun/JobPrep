import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { BillingRoleSchema, IntervalSchema, PrepaidMonthsSchema } from '@jobprep/shared'
import type { BillingRole } from '@jobprep/shared'

/**
 * Billing with Bachs. See docs/billing-setup.md for the products to create and the settings to add.
 *
 *   card   a USD card subscription that renews by itself (monthly or yearly)
 *   naira  naira paid up front for 1, 3 or 12 months (a one-off payment, it does not renew)
 *
 * A plan is switched on only after we ask Bachs about the payment ourselves (never from the browser, never
 * trusting the redirect). The webhook and the confirm route both work as "a hint, then ask Bachs".
 */
const BodySchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('card'), role: BillingRoleSchema, interval: IntervalSchema }),
  z.object({ method: z.literal('naira'), role: BillingRoleSchema, months: PrepaidMonthsSchema }),
])

const env = (k: string) => process.env[k]?.trim() || ''
const baseUrl = () => (env('BACHS_BASE_URL') || 'https://sandbox-api.bachs.io').replace(/\/$/, '')
const enabled = () => env('BILLING_ENABLED') === 'true' && Boolean(env('BACHS_SECRET_KEY') && env('APP_URL'))

/** BACHS_PRODUCT_SEEKER_MONTH, ..._YEAR, ..._NGN_3 and so on. Returns '' when it is not set. */
function productId(role: BillingRole, part: string) {
  return env(`BACHS_PRODUCT_${role.toUpperCase()}_${part}`)
}


type Json = Record<string, any>
async function bachsGet(path: string): Promise<Json | null> {
  const res = await fetch(`${baseUrl()}${path}`, {
    headers: { authorization: `Bearer ${env('BACHS_SECRET_KEY')}`, accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null)
  return res && res.ok ? ((await res.json()) as Json) : null
}

const isRole = (v: unknown): v is BillingRole => BillingRoleSchema.safeParse(v).success

/** Copy a Bachs card subscription into our table. It carries the user and role we put in metadata. */
async function syncSubscription(supabase: SupabaseClient, sub: Json, fallback?: { user: string; role: BillingRole }) {
  const user = String(sub.metadata?.user_id ?? fallback?.user ?? '')
  const role = sub.metadata?.role ?? fallback?.role
  if (!user || !isRole(role) || !sub.id) return false
  const { error } = await supabase.rpc('sync_card_subscription', {
    p_user: user,
    p_role: role,
    p_status: String(sub.status),
    p_interval: sub.billing_cycle?.interval === 'year' ? 'year' : 'month',
    p_trial_end: sub.trial_end ?? null,
    p_period_end: sub.current_period_end ?? null,
    p_cancel_at_end: Boolean(sub.cancel_at_period_end),
    p_customer: sub.customer?.customer_id ?? null,
    p_sub: sub.id,
  })
  return !error
}

/** Look at a checkout at Bachs and switch the plan on if it was paid. Returns what happened. */
async function settleCheckout(supabase: SupabaseClient, checkoutId: string): Promise<{ state: 'paid' | 'pending' | 'unknown'; user?: string }> {
  const chk = await bachsGet(`/v1/checkout-sessions/${encodeURIComponent(checkoutId)}`)
  if (!chk) return { state: 'unknown' }
  const user = String(chk.metadata?.user_id ?? '')
  const role = chk.metadata?.role
  if (!user || !isRole(role)) return { state: 'unknown' }
  if (chk.status !== 'completed') return { state: 'pending', user }

  if (chk.recurring) {
    // A card plan. With a free trial there may be no charge yet, so find the subscription by customer if needed.
    let sub: Json | null = null
    const subId = chk.charge?.subscription_id
    if (subId) sub = await bachsGet(`/v1/subscriptions/${encodeURIComponent(subId)}`)
    if (!sub && chk.customer?.id) {
      const list = await bachsGet(`/v1/subscriptions?customer_id=${encodeURIComponent(chk.customer.id)}&limit=20`)
      sub = (list?.items as Json[] | undefined)?.find((s) => s.metadata?.user_id === user && s.metadata?.role === role) ?? null
    }
    if (!sub) return { state: 'pending', user }
    return { state: (await syncSubscription(supabase, sub, { user, role })) ? 'paid' : 'unknown', user }
  }

  // Naira, paid once. Only a settled payment counts.
  // status 'completed' already means paid; the charge must also be settled (not under-paid, refunded or failed).
  const ok = ['succeeded', 'accepted', 'overpaid'].includes(chk.charge?.status)
  if (!ok) return { state: 'pending', user }
  const months = Number(String(chk.metadata?.plan ?? '').split(':')[1])
  const { error } = await supabase.rpc('grant_prepaid', {
    p_user: user, p_role: role, p_months: months, p_checkout: checkoutId, p_customer: chk.customer?.id ?? null,
  })
  return { state: error ? 'unknown' : 'paid', user }
}

type User = { id: string; email?: string }

export function registerBillingRoutes(app: FastifyInstance, supabase: SupabaseClient) {
  app.get('/billing/config', async () => ({ enabled: enabled() }))

  app.post('/billing/checkout', async (req, reply) => {
    if (!enabled()) return reply.code(503).send({ error: 'Payments are not open yet.' })
    const body = BodySchema.safeParse(req.body)
    if (!body.success) return reply.code(400).send({ error: 'That plan is not available.' })
    const user = (req as unknown as { user: User }).user
    if (!user.email) return reply.code(400).send({ error: 'Your account has no email address.' })
    const { role } = body.data

    // They can only buy a plan for a role they actually have.
    const { data: hasRole } = await supabase
      .from('account_roles').select('role').eq('user_id', user.id).eq('role', role).maybeSingle()
    if (!hasRole) return reply.code(403).send({ error: 'You do not use JobPrep in that role yet.' })

    const { data: sub } = await supabase
      .from('subscriptions').select('source, status').eq('user_id', user.id).eq('role', role).maybeSingle()

    // One auto-renewing subscription per role, so nobody is billed twice by accident.
    if (sub?.source === 'card' && ['trialing', 'active', 'past_due'].includes(sub.status)) {
      return reply.code(409).send({ error: 'You already have a plan. Manage it from the billing page.' })
    }

    let product = ''
    let plan = ''
    if (body.data.method === 'card') {
      const part = body.data.interval === 'month' ? 'MONTH' : 'YEAR'
      // Seekers get the trial once. Anyone who had a plan or trial before gets the product without a trial.
      const usedTrial = role === 'seeker' && Boolean(sub)
      product = usedTrial ? productId(role, `${part}_NOTRIAL`) : productId(role, part)
      plan = `card:${body.data.interval}`
      if (usedTrial && !product) return reply.code(409).send({ error: 'Your free trial has already been used.' })
    } else {
      product = productId(role, `NGN_${body.data.months}`)
      plan = `naira:${body.data.months}`
    }
    if (!product) return reply.code(503).send({ error: 'That plan is not set up yet.' })

    // Reuse their Bachs customer if we have one, so repeat buyers are not created twice.
    const { data: known } = await supabase
      .from('subscriptions').select('bachs_customer_id').eq('user_id', user.id).not('bachs_customer_id', 'is', null).limit(1)
    const customerId = known?.[0]?.bachs_customer_id as string | undefined

    const app_url = env('APP_URL').replace(/\/$/, '')
    const res = await fetch(`${baseUrl()}/v1/checkout-sessions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env('BACHS_SECRET_KEY')}`, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        product_cart: [{ product_id: product, quantity: 1 }],
        customer: customerId ? { customer_id: customerId } : { email: user.email },
        // Cards only can renew (USD). Naira is one-off by card or bank transfer.
        payment_method_types: body.data.method === 'card' ? ['USD_CARD'] : ['NGN_CARD', 'NGN_BANK_TRANSFER'],
        // Bachs adds ?checkout_id=... itself, so keep this URL free of a query string.
        success_url: `${app_url}/app/billing`,
        cancel_url: `${app_url}/app/billing?checkout=cancelled`,
        ...(body.data.method === 'naira' ? { billing_currency: 'NGN' } : {}),
        // Comes back on the webhook, and is copied onto a subscription, so we know whose payment it is.
        metadata: { user_id: user.id, role, plan },
      }),
      signal: AbortSignal.timeout(20_000),
    }).catch(() => null)

    if (!res || !res.ok) {
      req.log.warn({ status: res?.status }, 'billing: could not start a checkout')
      return reply.code(502).send({ error: 'We could not start the payment. Please try again in a moment.' })
    }
    const data = (await res.json()) as { checkout_url?: string }
    if (!data.checkout_url) return reply.code(502).send({ error: 'We could not start the payment. Please try again in a moment.' })
    return { url: data.checkout_url }
  })

  // The billing page calls this when the person comes back from paying, and when it opens.
  // Body: { checkout_id } to settle a payment, or empty to refresh their card subscription.
  app.post('/billing/confirm', async (req, reply) => {
    if (!enabled()) return reply.code(503).send({ error: 'Payments are not open yet.' })
    const user = (req as unknown as { user: User }).user
    const checkoutId = z.object({ checkout_id: z.string().max(100).optional() }).safeParse(req.body ?? {})
    if (!checkoutId.success) return reply.code(400).send({ error: 'Bad request.' })

    if (checkoutId.data.checkout_id) {
      const r = await settleCheckout(supabase, checkoutId.data.checkout_id)
      // Never reveal or act on somebody else's payment.
      if (r.user && r.user !== user.id) return reply.code(404).send({ error: 'Payment not found.' })
      return { state: r.state }
    }
    const { data } = await supabase.from('subscriptions').select('bachs_subscription_id').eq('user_id', user.id).not('bachs_subscription_id', 'is', null)
    for (const row of data ?? []) {
      const sub = await bachsGet(`/v1/subscriptions/${encodeURIComponent(row.bachs_subscription_id)}`)
      if (sub && sub.metadata?.user_id === user.id) await syncSubscription(supabase, sub)
    }
    return { state: 'synced' }
  })

  // Bachs calls this. We do not trust what it says: we only pick out the ids and ask Bachs for the facts.
  // (If you want to verify the signature too, add it here once the signing scheme is known.)
  app.post('/billing/webhook', async (req) => {
    const ids = new Set<string>()
    const walk = (v: unknown, depth = 0) => {
      if (depth > 6 || v == null) return
      if (typeof v === 'string') { if (/^(chk|sub)_[A-Za-z0-9_-]+$/.test(v)) ids.add(v); return }
      if (typeof v === 'object') for (const x of Object.values(v as object)) walk(x, depth + 1)
    }
    walk(req.body)
    if (enabled()) {
      for (const id of [...ids].slice(0, 5)) {
        if (id.startsWith('chk_')) await settleCheckout(supabase, id)
        else {
          const sub = await bachsGet(`/v1/subscriptions/${encodeURIComponent(id)}`)
          if (sub) await syncSubscription(supabase, sub)
        }
      }
    }
    return { received: true }
  })
}

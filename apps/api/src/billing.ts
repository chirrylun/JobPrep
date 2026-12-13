import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { BillingRoleSchema, CurrencySchema, IntervalSchema, PLANS, PrepaidMonthsSchema, RecruiterTierSchema, prepaidPrice } from '@jobprep/shared'
import type { BillingRole, Currency, Interval, PrepaidMonths, RecruiterTier } from '@jobprep/shared'

/**
 * Billing with Bachs. See docs/billing-setup.md for the settings to add.
 *
 *   card   a USD card subscription that renews by itself (monthly or yearly)
 *   naira  naira paid up front for 1, 3 or 12 months (a one-off payment, it does not renew)
 *
 * A plan is switched on only after we ask Bachs about the payment ourselves (never from the browser, never
 * trusting the redirect or the webhook body). The webhook and the confirm route both work as "a hint, then ask Bachs".
 */
const BodySchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('card'), role: BillingRoleSchema, interval: IntervalSchema, tier: RecruiterTierSchema.optional() }),
  z.object({ method: z.literal('naira'), role: BillingRoleSchema, months: PrepaidMonthsSchema, tier: RecruiterTierSchema.optional() }),
  z.object({ method: z.literal('prepaid'), role: BillingRoleSchema, months: PrepaidMonthsSchema, currency: CurrencySchema, tier: RecruiterTierSchema.optional() }),
])

/** Which Bachs payment methods to offer for a currency. */
const methodsFor = (currency: Currency, recurring: boolean) =>
  currency === 'NGN' ? ['NGN_CARD', 'NGN_BANK_TRANSFER'] : recurring ? ['USD_CARD'] : [`${currency}_CARD`]

const env = (k: string) => process.env[k]?.trim() || ''
const baseUrl = () => (env('BACHS_BASE_URL') || 'https://sandbox-api.bachs.io').replace(/\/$/, '')
const enabled = () => env('BILLING_ENABLED') === 'true' && Boolean(env('BACHS_SECRET_KEY') && env('APP_URL'))

/**
 * BACHS_PRODUCT_SEEKER_MONTH, ..._YEAR, ..._NGN_3 and so on. Returns '' when it is not set.
 * Recruiter products carry the tier in the name: BACHS_PRODUCT_RECRUITER_PRO_MONTH, ..._BUSINESS_YEAR.
 * (The old BACHS_PRODUCT_RECRUITER_MONTH was the $80 plan, which is now Business, so it is never used for Pro.)
 */
function productId(role: BillingRole, part: string, tier?: RecruiterTier) {
  return env(role === 'recruiter' ? `BACHS_PRODUCT_RECRUITER_${(tier ?? 'pro').toUpperCase()}_${part}` : `BACHS_PRODUCT_${role.toUpperCase()}_${part}`)
}

/** The tier on a checkout or subscription. Anything bought before tiers existed was the old Pro, which is now Business. */
const tierOf = (meta: unknown): RecruiterTier => {
  const t = RecruiterTierSchema.safeParse((meta as { tier?: unknown } | null | undefined)?.tier)
  return t.success ? t.data : 'business'
}

type Json = Record<string, any>
/** status 0 means we could not reach Bachs at all. */
type Reply = { status: number; data: Json | null }

async function bachs(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Reply> {
  try {
    const res = await fetch(`${baseUrl()}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${env('BACHS_SECRET_KEY')}`,
        accept: 'application/json',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      // A webhook has 10 seconds to answer, so keep each call short.
      signal: AbortSignal.timeout(8_000),
    })
    return { status: res.status, data: (await res.json().catch(() => null)) as Json | null }
  } catch {
    return { status: 0, data: null }
  }
}

/** Worth trying again later: Bachs was unreachable, busy or broken. A 404 or 403 is not. */
const transient = (r: Reply) => r.status === 0 || r.status === 429 || r.status >= 500

const isRole = (v: unknown): v is BillingRole => BillingRoleSchema.safeParse(v).success

/** Copy a Bachs card subscription into our table. It carries the user and role we put in metadata. */
async function syncSubscription(
  supabase: SupabaseClient, sub: Json, fallback?: { user: string; role: BillingRole },
): Promise<'ok' | 'skip' | 'error'> {
  const user = String(sub.metadata?.user_id ?? fallback?.user ?? '')
  const role = sub.metadata?.role ?? fallback?.role
  // Not one of ours (the same Bachs account may sell other things).
  if (!user || !isRole(role) || !sub.id) return 'skip'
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
    p_tier: role === 'recruiter' ? tierOf(sub.metadata) : null,
  })
  return error ? 'error' : 'ok'
}

type Settled = { state: 'paid' | 'pending' | 'unknown' | 'retry'; user?: string }

/** Look at a checkout at Bachs and switch the plan on if it was paid. Returns what happened. */
async function settleCheckout(supabase: SupabaseClient, checkoutId: string, log?: { warn: (o: object, m: string) => void }): Promise<Settled> {
  const got = await bachs('GET', `/v1/checkout-sessions/${encodeURIComponent(checkoutId)}`)
  if (transient(got)) return { state: 'retry' }
  const chk = got.data
  if (got.status !== 200 || !chk) return { state: 'unknown' }

  const user = String(chk.metadata?.user_id ?? '')
  const role = chk.metadata?.role
  if (!user || !isRole(role)) return { state: 'unknown' }
  if (chk.status !== 'completed') return { state: 'pending', user }

  if (chk.recurring) {
    // A card plan. With a free trial there may be no charge yet, so find the subscription by customer if needed.
    let sub: Json | null = null
    const subId = chk.charge?.subscription_id
    if (subId) {
      const r = await bachs('GET', `/v1/subscriptions/${encodeURIComponent(subId)}`)
      if (transient(r)) return { state: 'retry', user }
      sub = r.status === 200 ? r.data : null
    }
    if (!sub && chk.customer?.id) {
      const r = await bachs('GET', `/v1/subscriptions?customer_id=${encodeURIComponent(chk.customer.id)}&limit=20`)
      if (transient(r)) return { state: 'retry', user }
      sub = (r.data?.items as Json[] | undefined)?.find((s) => s.metadata?.user_id === user && s.metadata?.role === role) ?? null
    }
    if (!sub) return { state: 'pending', user }
    const done = await syncSubscription(supabase, sub, { user, role })
    return { state: done === 'ok' ? 'paid' : done === 'error' ? 'retry' : 'unknown', user }
  }

  // Naira, paid once. Only a settled payment counts.
  // status 'completed' already means paid; the charge must also be settled (not under-paid, refunded or failed).
  const charge = chk.charge
  if (!['succeeded', 'accepted', 'overpaid'].includes(charge?.status)) return { state: 'pending', user }

  // plan looks like naira:1, naira:1:NGN or prepaid:3:USD (older checkouts have no currency, which means naira).
  const [, monthsText, currencyText] = String(chk.metadata?.plan ?? '').split(':')
  const months = Number(monthsText)
  if (!PrepaidMonthsSchema.safeParse(months).success) return { state: 'unknown', user }
  const parsedCurrency = CurrencySchema.safeParse(currencyText ?? 'NGN')
  if (!parsedCurrency.success) return { state: 'unknown', user }
  const currency: Currency = parsedCurrency.data

  // We only switch a plan on for the money it costs. The price we meant is in metadata (set when we made the
  // checkout), so a Bachs product with the wrong naira price cannot hand out a plan for less.
  // 'accepted' means Bachs accepted a short payment as final, which is a decision somebody already made.
  if (charge.status !== 'accepted') {
    const wanted = Number(chk.metadata?.amount)
    const paid = Number(charge.amount_paid ?? charge.amount)
    if (charge.currency !== currency || !Number.isFinite(wanted) || !Number.isFinite(paid) || paid < wanted) {
      log?.warn({ checkoutId, currency: charge.currency, wanted: chk.metadata?.amount, paid: charge.amount_paid ?? charge.amount }, 'billing: payment does not match the plan price, not granting')
      return { state: 'unknown', user }
    }
  }

  const { error } = await supabase.rpc('grant_prepaid', {
    p_user: user, p_role: role, p_months: months, p_checkout: checkoutId, p_customer: chk.customer?.id ?? null, p_currency: currency,
    p_tier: role === 'recruiter' ? tierOf(chk.metadata) : null,
  })
  return { state: error ? 'retry' : 'paid', user }
}

/** Check the X-Bachs-Signature-V2 header (or the older pair) over the raw body. */
function validSignature(raw: string, headers: Record<string, string | string[] | undefined>, secret: string): boolean {
  const one = (n: string) => { const v = headers[n]; return Array.isArray(v) ? v[0] : v }
  let stamp = ''
  let sigs: string[] = []
  const v2 = one('x-bachs-signature-v2')
  if (v2) {
    for (const part of v2.split(',')) {
      const i = part.indexOf('=')
      if (i < 0) continue
      const k = part.slice(0, i).trim()
      const v = part.slice(i + 1).trim()
      if (k === 't') stamp = v
      else if (k === 'v1') sigs.push(v) // one per secret still valid, so a rotation keeps working
    }
  } else {
    stamp = one('x-bachs-timestamp') ?? ''
    const s = one('x-bachs-signature')
    sigs = s ? [s] : []
  }
  const sent = Number(stamp)
  if (!stamp || !Number.isFinite(sent) || sigs.length === 0) return false
  if (Math.abs(Date.now() / 1000 - sent) > 300) return false // too old, could be a replay
  const expected = Buffer.from(createHmac('sha256', secret).update(`${stamp}.${raw}`).digest('hex'))
  return sigs.some((s) => { const b = Buffer.from(s); return b.length === expected.length && timingSafeEqual(b, expected) })
}

/** Events worth looking at. Everything else gets a quick 200. */
const HANDLED = new Set([
  'checkout.completed', 'collection.succeeded',
  'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted',
  'invoice.paid', 'invoice.payment_failed',
])

type User = { id: string; email?: string }

export function registerBillingRoutes(app: FastifyInstance, supabase: SupabaseClient) {
  app.get('/billing/config', async () => ({ enabled: enabled() }))

  app.post('/billing/checkout', async (req, reply) => {
    if (!enabled()) return reply.code(503).send({ error: 'Payments are not open yet.' })
    const body = BodySchema.safeParse(req.body)
    if (!body.success) return reply.code(400).send({ error: 'That plan is not available.' })
    const user = (req as unknown as { user: User }).user
    if (!user.email) return reply.code(400).send({ error: 'Your account has no email address.' })
    const role: BillingRole = body.data.role
    // Recruiters choose a tier. Business is not on sale yet.
    const tier: RecruiterTier | undefined = role === 'recruiter' ? body.data.tier ?? 'pro' : undefined
    if (tier === 'business') return reply.code(409).send({ error: 'Business is coming soon. Pro is available now.' })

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

    // What to sell. A card plan needs a recurring Bachs product. A naira plan is a one-off, so it is priced
    // right here from the shared price list (no product to keep in step), unless a product id is set.
    let items: Json
    let plan: string
    let amount: string
    let discount = ''
    if (body.data.method === 'card') {
      const interval: Interval = body.data.interval
      const part = interval === 'month' ? 'MONTH' : 'YEAR'
      // Seekers get the trial once. Anyone who had a plan or trial before gets the product without a trial.
      const usedTrial = role === 'seeker' && Boolean(sub)
      const product = usedTrial ? productId(role, `${part}_NOTRIAL`, tier) : productId(role, part, tier)
      if (usedTrial && !product) return reply.code(409).send({ error: 'Your free trial has already been used.' })
      if (!product) return reply.code(503).send({ error: 'That plan is not set up yet.' })
      items = { product_cart: [{ product_id: product, quantity: 1 }] }
      plan = `card:${interval}`
      amount = PLANS[role].usd[interval]
    } else {
      // One-off plan in naira, dollars or pounds. Priced right here from the shared price list.
      const months: PrepaidMonths = body.data.months
      const currency: Currency = body.data.method === 'prepaid' ? body.data.currency : 'NGN'
      amount = prepaidPrice(role, currency, months).toFixed(2)
      // A recruiter who joined with a referral code pays half for their first month of Pro. It is priced here,
      // so it is a fixed amount and not a Bachs product (a product cannot be discounted from our side).
      let discounted = false
      if (role === 'recruiter' && months === 1) {
        const { data: off } = await supabase.rpc('referral_discount', { p_user: user.id })
        if (Number(off) === 50) { amount = (Number(amount) / 2).toFixed(2); discount = 'referral'; discounted = true }
      }
      const product = discounted ? undefined : productId(role, `${currency}_${months}`, tier)
      items = product
        ? { product_cart: [{ product_id: product, quantity: 1 }], billing_currency: currency }
        : { pricing: { currency, amount, price_type: 'fixed' } }
      plan = `${currency === 'NGN' ? 'naira' : 'prepaid'}:${months}:${currency}`
    }

    // Reuse their Bachs customer if we have one, so repeat buyers are not created twice.
    const { data: known } = await supabase
      .from('subscriptions').select('bachs_customer_id').eq('user_id', user.id).not('bachs_customer_id', 'is', null).limit(1)
    const customerId = known?.[0]?.bachs_customer_id as string | undefined

    const app_url = env('APP_URL').replace(/\/$/, '')
    const made = await bachs('POST', '/v1/checkout-sessions', {
      ...items,
      customer: customerId ? { customer_id: customerId } : { email: user.email },
      // Only the USD card plan renews. One-off plans are paid by card (or bank transfer, in naira).
      payment_method_types: methodsFor(body.data.method === 'card' ? 'USD' : body.data.method === 'prepaid' ? body.data.currency : 'NGN', body.data.method === 'card'),
      // Bachs adds ?checkout_id=... itself, so keep this URL free of a query string.
      success_url: `${app_url}/app/billing`,
      cancel_url: `${app_url}/app/billing?checkout=cancelled`,
      reference: `jp-${role}-${randomUUID()}`,
      // Comes back on the webhook, and is copied onto a subscription, so we know whose payment it is and what it cost.
      metadata: { user_id: user.id, role, plan, amount, ...(tier ? { tier } : {}), ...(discount ? { discount } : {}) },
    })

    const url = made.status === 201 || made.status === 200 ? (made.data?.checkout_url as string | undefined) : undefined
    if (!url) {
      req.log.warn({ status: made.status, error_code: made.data?.error_code }, 'billing: could not start a checkout')
      return reply.code(502).send({ error: 'We could not start the payment. Please try again in a moment.' })
    }
    return { url }
  })

  // The billing page calls this when the person comes back from paying, and when it opens.
  // Body: { checkout_id } to settle a payment, or empty to refresh their card subscription.
  app.post('/billing/confirm', async (req, reply) => {
    if (!enabled()) return reply.code(503).send({ error: 'Payments are not open yet.' })
    const user = (req as unknown as { user: User }).user
    const checkoutId = z.object({ checkout_id: z.string().max(100).optional() }).safeParse(req.body ?? {})
    if (!checkoutId.success) return reply.code(400).send({ error: 'Bad request.' })

    if (checkoutId.data.checkout_id) {
      const r = await settleCheckout(supabase, checkoutId.data.checkout_id, req.log)
      // Never reveal or act on somebody else's payment.
      if (r.user && r.user !== user.id) return reply.code(404).send({ error: 'Payment not found.' })
      // If Bachs could not be reached, say "still checking" so the page asks again.
      return { state: r.state === 'retry' ? 'pending' : r.state }
    }
    const { data } = await supabase.from('subscriptions').select('bachs_subscription_id').eq('user_id', user.id).not('bachs_subscription_id', 'is', null)
    for (const row of data ?? []) {
      const r = await bachs('GET', `/v1/subscriptions/${encodeURIComponent(row.bachs_subscription_id)}`)
      if (r.status === 200 && r.data && r.data.metadata?.user_id === user.id) await syncSubscription(supabase, r.data)
    }
    return { state: 'synced' }
  })

  // Bachs calls this. It lives in its own scope so we can read the raw body, which the signature is computed over.
  // We still do not trust what the body says: we only pick out the ids and ask Bachs for the facts.
  app.register(async (hook) => {
    hook.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body))

    hook.post('/billing/webhook', async (req, reply) => {
      const raw = typeof req.body === 'string' ? req.body : ''
      const secret = env('BACHS_WEBHOOK_SECRET')
      if (secret) {
        if (!validSignature(raw, req.headers, secret)) return reply.code(400).send({ error: 'Invalid signature' })
      } else {
        req.log.warn('billing: BACHS_WEBHOOK_SECRET is not set, so webhook signatures are not being checked')
      }

      let event: Json
      try { event = JSON.parse(raw) as Json } catch { return reply.code(400).send({ error: 'Bad body' }) }
      if (!enabled() || !HANDLED.has(String(event.type))) return { received: true }

      // Bachs delivers at least once, so the same event can come twice.
      const eventId = typeof event.id === 'string' ? event.id : ''
      if (eventId) {
        const { data: seen } = await supabase.from('billing_events').select('event_id').eq('event_id', eventId).maybeSingle()
        if (seen) return { received: true }
      }

      const ids = new Set<string>()
      const walk = (v: unknown, depth = 0) => {
        if (depth > 6 || v == null) return
        if (typeof v === 'string') { if (/^(chk|sub)_[A-Za-z0-9_-]+$/.test(v)) ids.add(v); return }
        if (typeof v === 'object') for (const x of Object.values(v as object)) walk(x, depth + 1)
      }
      walk(event.data)

      let again = false
      for (const id of [...ids].slice(0, 3)) {
        if (id.startsWith('chk_')) {
          if ((await settleCheckout(supabase, id, req.log)).state === 'retry') again = true
        } else {
          const r = await bachs('GET', `/v1/subscriptions/${encodeURIComponent(id)}`)
          if (transient(r)) again = true
          else if (r.status === 200 && r.data && (await syncSubscription(supabase, r.data)) === 'error') again = true
        }
      }
      // A 5xx makes Bachs send it again later (up to 5 tries). Better than losing a paid-for plan.
      if (again) return reply.code(503).send({ error: 'Try again' })
      if (eventId) await supabase.from('billing_events').insert({ event_id: eventId, kind: String(event.type) })
      return { received: true }
    })
  })
}

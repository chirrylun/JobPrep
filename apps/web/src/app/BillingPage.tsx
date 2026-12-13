import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { BUSINESS_PLAN, CURRENCIES, PLANS, TRIAL_DAYS, formatPrice, prepaidPrice } from '../../../../packages/shared/src/index'
import type { BillingRole, Currency } from '../../../../packages/shared/src/index'
import { Button } from '../components/Button'
import { useAccount } from '../lib/useAccount'
import { Link } from 'react-router-dom'
import { useMyReferral } from '../lib/referral'
import { BILLING_KEY, confirmPayment, startCheckout, startFreeTrial, useBilling, useBillingConfig } from '../lib/billing'
import type { BillingRow } from '../lib/billing'

const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
const daysLeft = (iso: string | null) => (iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000)) : 0)

function Check({ dark = false }: { dark?: boolean }) {
  return (
    <span aria-hidden="true" className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-bold ${dark ? 'bg-leaf text-white' : 'bg-chip text-ink'}`}>✓</span>
  )
}

/** One short line saying where they stand. */
function standing(row: BillingRow | undefined, name: string): string {
  if (!row) return 'You are on the free plan.'
  if (!row.entitled) return `Your ${name} plan has ended. You are on the free plan.`
  if (row.source === 'referral') return `Free ${name} from your referrals until ${date(row.current_period_end)}.`
  if (row.status === 'trialing') return `Free trial: ${daysLeft(row.trial_ends_at)} days left, until ${date(row.trial_ends_at)}.`
  if (row.status === 'past_due') return 'We could not take your last payment. We will try again.'
  if (row.status === 'canceled') return `Cancelled. You keep ${name} until ${date(row.current_period_end)}.`
  return row.source === 'prepaid'
    ? `Paid until ${date(row.current_period_end)}. It does not renew by itself.`
    : `Renews on ${date(row.current_period_end)}.`
}

const CURRENCY_NAME: Record<Currency, string> = { NGN: 'Naira', USD: 'US dollars', GBP: 'Pounds' }

/** A first guess from where the browser says it is. They can change it. */
function guessCurrency(): Currency {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
    if (zone === 'Africa/Lagos') return 'NGN'
    if (zone === 'Europe/London' || zone === 'Europe/Belfast') return 'GBP'
    return 'USD'
  } catch {
    return 'NGN'
  }
}

export default function BillingPage() {
  const account = useAccount()
  const role: BillingRole = account?.active ?? 'seeker'
  const plan = PLANS[role]
  const isRecruiter = role === 'recruiter'
  const billing = useBilling()
  const config = useBillingConfig()
  const enabled = config.data === true
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()

  // Referral time can show as its own line. It is the one to show, and it never counts as a used trial.
  const mine = billing.data?.filter((r) => r.role === role) ?? []
  const row = mine.find((r) => r.source === 'referral') ?? mine[0]
  const referral = useMyReferral().data
  const halfOff = isRecruiter && referral?.discount_percent === 50
  const live = Boolean(row?.entitled)
  // Business is not on sale yet, but an account given it by hand (or bought earlier) should still see it as theirs.
  const onBusiness = live && isRecruiter && row?.tier === 'business'
  const onTrial = live && row?.status === 'trialing'
  const trialAvailable = role === 'seeker' && !mine.some((r) => r.source !== 'referral')
  const cardPlan = row?.source === 'card' && live

  const [currency, setCurrency] = useState<Currency>(() => {
    try {
      const saved = localStorage.getItem('jp-currency')
      return CURRENCIES.find((c) => c === saved) ?? guessCurrency()
    } catch {
      return guessCurrency()
    }
  })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  // Back from paying: ask the server to check with Bachs, then show the result.
  const checkoutId = params.get('checkout_id')
  const cancelled = params.get('checkout') === 'cancelled'
  useEffect(() => {
    if (!checkoutId) return
    let stop = false
    ;(async () => {
      setMessage('Checking your payment…')
      for (let i = 0; i < 6 && !stop; i++) {
        const r = await confirmPayment(checkoutId)
        if (r === 'paid') {
          await queryClient.invalidateQueries({ queryKey: BILLING_KEY })
          setMessage('Thank you. Your plan is on.')
          break
        }
        if (r === 'unknown') { setMessage('We could not check your payment yet. If you were charged, it will show here shortly.'); break }
        await new Promise((res) => setTimeout(res, 2500))
        if (i === 5) setMessage('Your payment is still being confirmed. This page will update when it is done.')
      }
      if (!stop) setParams({}, { replace: true })
    })()
    return () => { stop = true }
  }, [checkoutId, queryClient, setParams])

  // Opening the page refreshes a card plan from Bachs, in case a renewal notice was missed.
  useEffect(() => {
    if (row?.source !== 'card' || checkoutId) return
    void confirmPayment().then(() => queryClient.invalidateQueries({ queryKey: BILLING_KEY }))
  }, [row?.source, checkoutId, queryClient])

  async function pay() {
    setBusy(true); setMessage('')
    const r = await startCheckout(currency === 'NGN' ? { method: 'naira', role, months: 1, ...(isRecruiter ? { tier: 'pro' as const } : {}) } : { method: 'prepaid', role, months: 1, currency, ...(isRecruiter ? { tier: 'pro' as const } : {}) })
    if (r.url) { window.location.assign(r.url); return }
    setMessage(r.error ?? 'We could not start the payment.'); setBusy(false)
  }

  async function freeTrial() {
    setBusy(true); setMessage('')
    const err = await startFreeTrial()
    if (err) setMessage(err)
    else await queryClient.invalidateQueries({ queryKey: BILLING_KEY })
    setBusy(false)
  }

  function pickCurrency(c: Currency) {
    setCurrency(c)
    try { localStorage.setItem('jp-currency', c) } catch { /* private window */ }
  }

  const fullPrice = formatPrice(currency, prepaidPrice(role, currency, 1))
  const price = halfOff ? formatPrice(currency, prepaidPrice(role, currency, 1) / 2) : fullPrice
  const businessPrice = formatPrice(currency, currency === 'NGN' ? BUSINESS_PLAN.ngn[1] : currency === 'USD' ? BUSINESS_PLAN.usdOnce[1] : BUSINESS_PLAN.gbpOnce[1])
  const payLabel = config.isPending ? 'Checking payments…' : config.isError ? 'Payments are unavailable. Refresh in a minute.' : !enabled ? 'Payments open soon' : live && !onTrial ? `Add a month · ${price}` : halfOff ? `Pay ${price} for your first month` : `Pay ${price} for 1 month`

  return (
    <div className="mx-auto max-w-4xl">
      <header>
        <h1 className="text-4xl leading-tight sm:text-5xl">Plans &amp; billing</h1>
        <p className="mt-3 text-lg text-muted">{standing(row, onBusiness ? BUSINESS_PLAN.name : plan.name)}</p>
      </header>

      <div className="mt-6 flex flex-wrap items-center gap-3" role="group" aria-label="Currency">
        <span className="text-sm font-semibold text-muted">Pay in</span>
        {CURRENCIES.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={c === currency}
            onClick={() => pickCurrency(c)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ${c === currency ? 'bg-ink text-paper' : 'bg-chip text-ink hover:bg-chip-active'}`}
          >
            {CURRENCY_NAME[c]}
          </button>
        ))}
      </div>

      {message && <p role="status" className="mt-6 rounded-2xl bg-chip px-5 py-3 font-medium">{message}</p>}
      {cancelled && !message && <p role="status" className="mt-6 rounded-2xl bg-chip px-5 py-3 font-medium">No problem. You were not charged.</p>}

      <div className={`mt-10 grid gap-5 ${isRecruiter ? 'lg:grid-cols-3 md:grid-cols-2' : 'md:grid-cols-2'}`}>
        {/* Free */}
        <section className="flex flex-col rounded-3xl border border-line bg-white p-7">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-extrabold">Free</h2>
            {!live && <span className="rounded-full bg-chip px-3 py-1 text-xs font-bold uppercase tracking-wide">Your plan</span>}
          </div>
          <p className="mt-5 flex items-baseline gap-1.5"><span className="text-5xl font-extrabold tracking-tight">{formatPrice(currency, 0)}</span></p>
          <p className="mt-1 text-sm text-muted">Always free</p>
          <div className="my-6 h-px bg-line" />
          <ul className="flex-1 space-y-3.5">
            {plan.free.map((t) => <li key={t} className="flex gap-3 leading-snug"><Check />{t}</li>)}
          </ul>
        </section>

        {/* Paid */}
        <section className="flex flex-col rounded-3xl bg-ink p-7 text-paper shadow-lg">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-extrabold">{plan.name}</h2>
            {live && !onBusiness
              ? <span className="rounded-full bg-leaf px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">Your plan</span>
              : trialAvailable && <span className="rounded-full bg-paper/15 px-3 py-1 text-xs font-bold uppercase tracking-wide">{TRIAL_DAYS} days free</span>}
          </div>
          <p className="mt-5 flex items-baseline gap-1.5">
            <span className="text-5xl font-extrabold tracking-tight">{price}</span>
            {halfOff && <span className="text-xl text-paper/60 line-through" aria-label={`Usually ${fullPrice}`}>{fullPrice}</span>}
            <span className="text-paper/70">/ month</span>
          </p>
          <p className="mt-1 text-sm text-paper/70">{halfOff ? '50% off your first month with your referral code. After that it is the usual price.' : 'Pay each month. Nothing renews by itself.'}</p>
          <div className="my-6 h-px bg-paper/15" />
          <p className="mb-3 text-sm font-semibold text-paper/70">Everything in Free, plus:</p>
          <ul className="flex-1 space-y-3.5">
            {plan.paid.map((t) => <li key={t} className="flex gap-3 leading-snug"><Check dark />{t}</li>)}
          </ul>

          {!cardPlan && (
            <div className="mt-8 space-y-3">
              {trialAvailable && (
                <>
                  <Button disabled={busy} onClick={() => void freeTrial()} className="w-full !bg-paper !text-ink hover:!bg-white">
                    Start {TRIAL_DAYS}-day free trial
                  </Button>
                  <p className="text-center text-sm text-paper/70">No card needed. If you do nothing, you go back to Free.</p>
                </>
              )}
              <Button
                disabled={busy || !enabled}
                onClick={() => void pay()}
                className={`w-full ${trialAvailable ? '!bg-transparent !text-paper border border-paper/30 hover:!bg-paper/10' : '!bg-paper !text-ink hover:!bg-white'}`}
              >
                {payLabel}
              </Button>
              {!trialAvailable && enabled && (
                <p className="text-center text-sm text-paper/70">Pay with your card or a bank transfer. Secure checkout.</p>
              )}
            </div>
          )}
        </section>

        {/* Business: not on sale yet */}
        {isRecruiter && (
          <section className="flex flex-col rounded-3xl border border-line bg-white p-7" aria-label="Business plan, coming soon">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-extrabold">{BUSINESS_PLAN.name}</h2>
              <span className="rounded-full bg-chip px-3 py-1 text-xs font-bold uppercase tracking-wide">{onBusiness ? 'Your plan' : 'Coming soon'}</span>
            </div>
            <p className="mt-5 flex items-baseline gap-1.5">
              <span className="text-5xl font-extrabold tracking-tight">{businessPrice}</span>
              <span className="text-muted">/ month</span>
            </p>
            <p className="mt-1 text-sm text-muted">For teams that hire all the time</p>
            <div className="my-6 h-px bg-line" />
            <ul className="flex-1 space-y-3.5">
              {BUSINESS_PLAN.paid.map((t) => <li key={t} className="flex gap-3 leading-snug"><Check />{t}</li>)}
            </ul>
            <p className="mt-8 rounded-full bg-chip px-5 py-3 text-center font-semibold text-muted">{onBusiness ? 'You have Business' : 'Not open yet'}</p>
          </section>
        )}
      </div>

      <p className="mt-8 rounded-2xl bg-chip px-5 py-4 text-sm">
        <strong>Know someone who could use JobsPrep?</strong> Invite them and earn free time. <Link to="/app/refer" className="font-semibold underline">Refer &amp; earn</Link>
      </p>

      <p className="mt-4 text-sm text-muted">
        Prices are shown in {CURRENCY_NAME[currency].toLowerCase()}. Need a receipt, a refund or help with a payment? Email support and we will sort it out.
      </p>
    </div>
  )
}

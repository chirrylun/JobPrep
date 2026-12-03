import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  PLANS, PREPAID_MONTHS, TRIAL_DAYS, formatNgn, formatUsd, prepaidSavingPercent, yearlySavingPercent,
} from '../../../../packages/shared/src/index'
import type { BillingRole, Interval, PrepaidMonths } from '../../../../packages/shared/src/index'
import { Button } from '../components/Button'
import { Card, Kicker } from './Card'
import { useAccount } from '../lib/useAccount'
import {
  BILLING_KEY, confirmPayment, startCheckout, startFreeTrial, useBilling, useBillingConfig,
} from '../lib/billing'
import type { BillingRow } from '../lib/billing'

const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
const daysLeft = (iso: string | null) => (iso ? Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000)) : 0)

function statusLine(role: BillingRole, row: BillingRow | undefined, name: string): { title: string; text: string } {
  if (!row) return { title: 'Free plan', text: role === 'seeker' ? `You can try ${name} free for ${TRIAL_DAYS} days.` : `Upgrade to ${name} when you want more.` }
  if (row.status === 'trialing' && row.entitled)
    return { title: `${name}, free trial`, text: `${daysLeft(row.trial_ends_at)} days left. ${row.source === 'card' ? `Your card is charged on ${date(row.trial_ends_at)} unless you cancel first.` : `It ends on ${date(row.trial_ends_at)}.`}` }
  if (row.status === 'active' && row.entitled)
    return { title: name, text: row.source === 'prepaid' ? `Paid until ${date(row.current_period_end)}. It does not renew by itself.` : row.cancel_at_period_end ? `Ends on ${date(row.current_period_end)}.` : `Renews on ${date(row.current_period_end)}.` }
  if (row.status === 'past_due' && row.entitled) return { title: `${name}, payment problem`, text: 'We could not take your last payment. We will try again.' }
  if (row.status === 'canceled' && row.entitled) return { title: `${name}, cancelled`, text: `You keep it until ${date(row.current_period_end)}.` }
  return { title: 'Free plan', text: `Your ${name} plan ended. You can start it again below.` }
}

export default function BillingPage() {
  const account = useAccount()
  const role: BillingRole = account?.active ?? 'seeker'
  const plan = PLANS[role]
  const billing = useBilling()
  const enabled = useBillingConfig().data === true
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()

  const row = billing.data?.find((r) => r.role === role)
  const live = Boolean(row?.entitled)
  const trialUsed = role === 'seeker' && Boolean(row)

  const [way, setWay] = useState<'card' | 'naira'>('card')
  const [interval, setInterval] = useState<Interval>('month')
  const [months, setMonths] = useState<PrepaidMonths>(3)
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

  // Opening the page refreshes a card plan from Bachs, in case a renewal webhook was missed.
  const hasCardPlan = row?.source === 'card'
  useEffect(() => {
    if (!hasCardPlan || checkoutId) return
    void confirmPayment().then(() => queryClient.invalidateQueries({ queryKey: BILLING_KEY }))
  }, [hasCardPlan, checkoutId, queryClient])

  async function pay() {
    setBusy(true); setMessage('')
    const r = await startCheckout(way === 'card' ? { method: 'card', role, interval } : { method: 'naira', role, months })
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

  const status = statusLine(role, row, plan.name)
  const cardTrial = role === 'seeker' && !trialUsed && way === 'card'
  const price = way === 'card' ? formatUsd(plan.usd[interval]) : formatNgn(plan.ngn[months])
  const per = way === 'card' ? (interval === 'month' ? 'a month' : 'a year') : months === 1 ? 'for 1 month' : `for ${months} months`

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-4xl leading-tight">Plans &amp; billing</h1>
        <p className="mt-2 text-lg text-muted">For your {role === 'seeker' ? 'job seeker' : 'recruiter'} account.</p>
      </div>

      {message && <p role="status" className="rounded-2xl bg-chip px-5 py-3 font-medium">{message}</p>}
      {cancelled && !message && <p role="status" className="rounded-2xl bg-chip px-5 py-3 font-medium">No problem. You were not charged.</p>}

      <Card title="Your plan">
        <h2 className="text-2xl font-extrabold">{status.title}</h2>
        <p className="mt-1 text-muted">{status.text}</p>
        {row?.source === 'card' && (
          <p className="mt-3 text-sm text-muted">To cancel or change your card, email support and we will sort it out the same day.</p>
        )}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card title="Free">
          <ul className="space-y-2.5">
            {plan.free.map((t) => <li key={t} className="flex gap-3 leading-snug"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-muted" />{t}</li>)}
          </ul>
        </Card>
        <Card title={plan.name} className="border-ink">
          <ul className="space-y-2.5">
            {plan.paid.map((t) => <li key={t} className="flex gap-3 leading-snug"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-leaf" />{t}</li>)}
          </ul>
        </Card>
      </div>

      {!live && (
        <Card>
          <Kicker>Get {plan.name}</Kicker>
          {role === 'seeker' && !trialUsed && (
            <div className="mt-4 rounded-2xl bg-leaf-soft p-4">
              <p className="font-bold">Try it free for {TRIAL_DAYS} days</p>
              <p className="mt-1 text-sm text-muted">No card needed. When it ends, you go back to the free plan. Nothing is charged.</p>
              <Button className="mt-3" disabled={busy} onClick={() => void freeTrial()}>Start {TRIAL_DAYS}-day free trial</Button>
            </div>
          )}

          <div role="group" aria-label="How you want to pay" className="mt-5 flex rounded-full bg-chip p-1">
            {([['card', 'Card, in dollars'], ['naira', 'Naira']] as const).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={way === k} onClick={() => setWay(k)}
                className={`flex-1 rounded-full px-3 py-2 text-sm font-semibold transition ${way === k ? 'bg-ink text-paper' : 'text-muted hover:text-ink'}`}>{label}</button>
            ))}
          </div>

          {way === 'card' ? (
            <div className="mt-4 grid grid-cols-2 gap-3">
              {(['month', 'year'] as const).map((i) => (
                <button key={i} type="button" aria-pressed={interval === i} onClick={() => setInterval(i)}
                  className={`rounded-2xl border p-4 text-left transition ${interval === i ? 'border-ink bg-chip' : 'border-line hover:bg-chip'}`}>
                  <span className="block text-sm text-muted">{i === 'month' ? 'Monthly' : 'Yearly'}</span>
                  <span className="block text-xl font-extrabold">{formatUsd(plan.usd[i])}</span>
                  {i === 'year' && <span className="text-sm font-semibold text-leaf">Save {yearlySavingPercent(role)}%</span>}
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-3 gap-3">
              {PREPAID_MONTHS.map((m) => (
                <button key={m} type="button" aria-pressed={months === m} onClick={() => setMonths(m)}
                  className={`rounded-2xl border p-4 text-left transition ${months === m ? 'border-ink bg-chip' : 'border-line hover:bg-chip'}`}>
                  <span className="block text-sm text-muted">{m === 1 ? '1 month' : `${m} months`}</span>
                  <span className="block text-lg font-extrabold">{formatNgn(plan.ngn[m])}</span>
                  {m > 1 && <span className="text-sm font-semibold text-leaf">Save {prepaidSavingPercent(role, m)}%</span>}
                </button>
              ))}
            </div>
          )}

          <p className="mt-4 text-sm text-muted">
            {way === 'naira'
              ? 'Pay once with your Nigerian card or a bank transfer. It does not renew by itself, so there is nothing to cancel.'
              : cardTrial
                ? `No charge today. We save your card and only charge on day ${TRIAL_DAYS + 1}. Cancel before then and you pay nothing.`
                : 'Your card is charged now and renews each period. You can cancel any time.'}
          </p>

          <Button className="mt-5 w-full" disabled={busy || !enabled} onClick={() => void pay()}>
            {!enabled ? 'Payments open soon'
              : cardTrial ? `Start free trial, then ${price} ${per}`
              : `Pay ${price} ${per}`}
          </Button>
        </Card>
      )}
    </div>
  )
}

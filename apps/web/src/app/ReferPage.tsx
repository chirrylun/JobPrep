import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useAccount } from '../lib/useAccount'
import { BILLING_KEY } from '../lib/billing'
import { CLAIM_MESSAGE, REFERRAL_KEY, claimReferralCode, cleanCode, referralLink, useMyReferral } from '../lib/referral'
import type { MyReferral } from '../lib/referral'
import { Card, Kicker } from './Card'

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '')

function shareText(role: 'seeker' | 'recruiter', link: string) {
  return role === 'recruiter'
    ? `Hiring? JobsPrep lets candidates prove their skills with a real test before you spend time on them. Join with my link and get 50% off your first month of Pro: ${link}`
    : `I practise real interview tests on JobsPrep. Join with my link and we both get a free week of Plus once you finish your first test: ${link}`
}

function ShareCard({ data, role }: { data: MyReferral; role: 'seeker' | 'recruiter' }) {
  const link = referralLink(data.code)
  const [copied, setCopied] = useState('')
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  async function copy(what: 'link' | 'code') {
    try { await navigator.clipboard.writeText(what === 'link' ? link : data.code); setCopied(what); setTimeout(() => setCopied(''), 2000) } catch { setCopied('') }
  }
  const text = shareText(role, link)
  const btn = 'inline-flex items-center justify-center rounded-full border border-line bg-white px-5 py-2.5 font-semibold transition hover:border-ink'
  return (
    <Card title="Your link">
      <p className="text-sm text-muted">Your code</p>
      <p className="mt-1 font-mono text-3xl font-extrabold tracking-[0.2em]" aria-label={`Your referral code is ${data.code.split('').join(' ')}`}>{data.code}</p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input readOnly aria-label="Your referral link" value={link} onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-2xl border border-line bg-chip px-4 py-3 text-base outline-none" />
        <Button type="button" onClick={() => void copy('link')}>{copied === 'link' ? 'Copied' : 'Copy link'}</Button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <a className={btn} target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(text)}`}>WhatsApp</a>
        <a className={btn} target="_blank" rel="noopener noreferrer" href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`}>X</a>
        <button type="button" className={btn} onClick={() => void copy('code')}>{copied === 'code' ? 'Code copied' : 'Copy code'}</button>
        {canShare && <button type="button" className={btn} onClick={() => void navigator.share({ text }).catch(() => undefined)}>More…</button>}
      </div>
    </Card>
  )
}

function Rewards({ role }: { role: 'seeker' | 'recruiter' }) {
  const row = (who: string, you: string, them: string, mine: boolean) => (
    <div className={`rounded-2xl p-5 ${mine ? 'bg-ink text-paper' : 'bg-chip'}`}>
      <p className="font-extrabold">{who}</p>
      <p className="mt-3 text-sm font-semibold uppercase tracking-wide opacity-70">You get</p>
      <p className="mt-1 leading-snug">{you}</p>
      <p className="mt-3 text-sm font-semibold uppercase tracking-wide opacity-70">Your friend gets</p>
      <p className="mt-1 leading-snug">{them}</p>
    </div>
  )
  return (
    <Card title="How it works">
      <div className="grid gap-3 md:grid-cols-2">
        {row('A friend who is looking for a job', '1 week of Plus when they finish their first test.', '1 week of Plus too, when they finish their first test.', role === 'seeker')}
        {row('A friend who hires', '1 month of Pro free, once they have paid for 2 months.', '50% off their first month of Pro.', role === 'recruiter')}
      </div>
      <ul className="mt-5 space-y-2 text-sm text-muted">
        <li>Your friend uses your link, or types your code when they sign up (or in their first 7 days).</li>
        <li>The first test has to be a real attempt on a confirmed email. Rewards are free time, never cash.</li>
        <li>You can earn up to 180 days of free time. If you are on a card plan, your free time waits and starts when that plan ends.</li>
      </ul>
    </Card>
  )
}

function Stats({ data }: { data: MyReferral }) {
  const earned = data.earned_days.seeker + data.earned_days.recruiter
  const waiting = data.waiting_days.seeker + data.waiting_days.recruiter
  const tile = (label: string, value: string | number, hint?: string) => (
    <div className="rounded-2xl bg-chip p-4">
      <p className="text-3xl font-extrabold">{value}</p>
      <p className="mt-1 text-sm font-semibold">{label}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  )
  return (
    <Card title="Your referrals">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tile('Friends invited', data.invited, 'signed up with your code')}
        {tile('Finished a first test', data.seekers_active)}
        {tile('Hiring friends who paid', data.recruiters_paid)}
        {tile('Free days earned', `${earned} / ${data.cap_days}`, 'for each plan')}
      </div>
      <div className="mt-4 space-y-1 text-sm">
        {data.active_until.seeker && <p>Free Plus running until <strong>{date(data.active_until.seeker)}</strong>.</p>}
        {data.active_until.recruiter && <p>Free Pro running until <strong>{date(data.active_until.recruiter)}</strong>.</p>}
        {waiting > 0 && <p className="text-muted">{waiting} earned {waiting === 1 ? 'day is' : 'days are'} waiting and will start when your card plan ends.</p>}
        {data.invited === 0 && <p className="text-muted">No one has used your code yet. Send it to a friend to get started.</p>}
      </div>
    </Card>
  )
}

function HaveCode() {
  const qc = useQueryClient()
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg('')
    const r = await claimReferralCode(code)
    setMsg(CLAIM_MESSAGE[r]); setBusy(false)
    if (r === 'ok' || r === 'already') { void qc.invalidateQueries({ queryKey: REFERRAL_KEY }); void qc.invalidateQueries({ queryKey: BILLING_KEY }) }
  }
  return (
    <Card title="Did a friend invite you?">
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="have-code" className="sr-only">Referral code</label>
        <input id="have-code" value={code} maxLength={8} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Their 8-character code"
          onChange={(e) => setCode(cleanCode(e.target.value))}
          className="min-w-0 flex-1 rounded-2xl border border-line bg-white px-4 py-3 font-mono uppercase tracking-widest outline-none focus:border-ink" />
        <Button type="submit" disabled={busy || code.length !== 8}>{busy ? 'Adding…' : 'Add code'}</Button>
      </form>
      {msg && <p role="status" className="mt-3 font-semibold">{msg}</p>}
    </Card>
  )
}

export default function ReferPage() {
  const account = useAccount()
  const role = account?.active ?? 'seeker'
  const { data, isLoading, isError } = useMyReferral()
  return (
    <div className="fade-up mx-auto max-w-3xl space-y-5">
      <header>
        <Kicker>Refer &amp; earn</Kicker>
        <h1 className="mt-2 text-4xl leading-tight sm:text-5xl">{role === 'recruiter' ? 'Give 50% off, get a free month' : 'Give a week, get a week'}</h1>
        <p className="mt-3 text-lg text-muted">
          {role === 'recruiter'
            ? 'Tell another team about JobsPrep. They save on their first month, and you earn free Pro when they stay.'
            : 'Invite a friend to practise. When they finish their first test, you both get a free week of Plus.'}
        </p>
      </header>

      {isLoading && <p className="text-muted">Loading…</p>}
      {isError && <p role="alert" className="font-semibold text-accent">We could not load your referral details. Refresh in a minute.</p>}

      {data && (
        <>
          {data.referred && data.welcome_pending && (
            <p role="status" className="rounded-2xl bg-leaf-soft px-5 py-4 font-semibold">
              A friend invited you. Finish your first test and you both get a free week of Plus.
            </p>
          )}
          {data.referred && data.discount_percent === 50 && (
            <p role="status" className="rounded-2xl bg-leaf-soft px-5 py-4 font-semibold">
              Your invite gives you 50% off your first month of Recruiter Pro. It is applied on the Plans &amp; billing page.
            </p>
          )}
          <ShareCard data={data} role={role} />
          <Rewards role={role} />
          <Stats data={data} />
          {!data.referred && <HaveCode />}
        </>
      )}
    </div>
  )
}

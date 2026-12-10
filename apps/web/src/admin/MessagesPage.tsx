import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { EmailBlocksSchema } from '../../../../packages/shared/src/index'
import type { EmailBlock } from '../../../../packages/shared/src/index'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { DELIVERY_KEY, MESSAGES_KEY, fetchEmailDelivery, fetchMessages, saveAutomation, saveCap, sendTest, setAutomation, setEmailDelivery } from '../lib/messages'
import type { AutomationRow } from '../lib/messages'
import { AUDIENCES } from '../lib/messages'
import { Pill } from './ui'
import { fmtDate } from './format'
import { input } from './consts'
import Composer from './Composer'
import { BlocksEditor, EmailPreview } from './EmailEditor'

const WHO: Record<AutomationRow['key'], string> = {
  no_onboarding: 'People who made an account but never finished the onboarding questions.',
  no_cv: 'Job seekers who finished onboarding but have not added a CV, skills or projects.',
}

function Automation({ a, capDays }: { a: AutomationRow; capDays: number }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [subject, setSubject] = useState(a.subject)
  const [preheader, setPreheader] = useState(a.preheader)
  const [blocks, setBlocks] = useState<EmailBlock[]>(() => EmailBlocksSchema.catch([]).parse(a.blocks))
  const [after, setAfter] = useState(a.after_hours)
  const [max, setMax] = useState(a.max_sends)
  const [gap, setGap] = useState(a.gap_days)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setAfter(a.after_hours); setMax(a.max_sends); setGap(a.gap_days) }, [a.after_hours, a.max_sends, a.gap_days])

  const refresh = () => qc.invalidateQueries({ queryKey: MESSAGES_KEY })
  async function guard(fn: () => Promise<void>, ok?: string) {
    setBusy(true)
    try { await fn(); if (ok) toast.success(ok); await refresh() }
    catch (e) { toast.error('That did not work', e instanceof Error ? e.message : undefined) }
    finally { setBusy(false) }
  }

  function toggle() {
    if (!a.enabled) {
      const who = a.include_existing
        ? `${a.fits_now} people qualify right now and will start getting it.`
        : 'Only people who sign up from now on will get it. Turn on "include people who already qualify" to also reach the people waiting now.'
      if (!window.confirm(`Turn on "${a.name}"?\n\n${who}\n\nNobody gets more than ${a.max_sends} emails from this, and never more than one marketing email every ${capDays} days.`)) return
    }
    void guard(() => setAutomation(a.key, !a.enabled), a.enabled ? 'Turned off' : 'Turned on')
  }

  const num = (v: number, set: (n: number) => void, min: number, max_: number) => (
    <input type="number" min={min} max={max_} value={v} onChange={(e) => set(Math.max(min, Math.min(max_, Number(e.target.value) || min)))} className={`${input} !w-20`} />
  )

  return (
    <section className="rounded-3xl border border-line bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-extrabold">{a.name}</h3>
            <Pill tone={a.enabled ? 'good' : 'plain'}>{a.enabled ? 'On' : 'Off'}</Pill>
          </div>
          <p className="mt-1 text-muted">{WHO[a.key]}</p>
        </div>
        <button
          type="button" role="switch" aria-checked={a.enabled} aria-label={`${a.name} on or off`} disabled={busy} onClick={toggle}
          className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${a.enabled ? 'bg-leaf' : 'bg-muted/40'}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${a.enabled ? 'left-6' : 'left-1'}`} />
        </button>
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-3 text-center">
        {[['Fit right now', a.fits_now], ['Waiting to send', a.waiting], ['Sent so far', a.sent]].map(([k, v]) => (
          <div key={k as string} className="rounded-2xl bg-chip px-3 py-3">
            <dd className="text-2xl font-extrabold">{v}</dd>
            <dt className="text-xs font-semibold text-muted">{k}</dt>
          </div>
        ))}
      </dl>

      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <span>Send after</span>{num(after, setAfter, 1, 720)}<span>hours, then every</span>{num(gap, setGap, 1, 60)}<span>days, up to</span>{num(max, setMax, 1, 6)}<span>emails in total.</span>
      </div>
      <label className="mt-4 flex items-start gap-2.5 text-sm">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-ink" checked={a.include_existing} disabled={busy}
          onChange={(e) => void guard(() => saveAutomation(a.key, { include_existing: e.target.checked }))} />
        <span>Include people who already qualify. <span className="text-muted">Off means only people who sign up after you turn this on.</span></span>
      </label>

      <div className="mt-5 flex flex-wrap gap-3">
        <Button variant="ghost" className="!px-5 !py-2 text-sm" onClick={() => setOpen(!open)}>{open ? 'Hide the email' : 'Edit the email'}</Button>
        <Button variant="ghost" className="!px-5 !py-2 text-sm" disabled={busy}
          onClick={() => void guard(() => saveAutomation(a.key, { after_hours: after, max_sends: max, gap_days: gap }), 'Timing saved')}>Save timing</Button>
      </div>

      {open && (
        <div className="mt-6 grid gap-6 border-t border-line pt-6 lg:grid-cols-2">
          <div className="min-w-0 space-y-4">
            <label className="block"><span className="text-sm font-semibold">Subject</span>
              <input className={`${input} mt-1.5`} value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} /></label>
            <label className="block"><span className="text-sm font-semibold">Preview text</span>
              <input className={`${input} mt-1.5`} value={preheader} maxLength={200} onChange={(e) => setPreheader(e.target.value)} /></label>
            <BlocksEditor blocks={blocks} onChange={setBlocks} />
            <div className="flex flex-wrap gap-3">
              <Button className="!px-5 !py-2 text-sm" disabled={busy || !subject.trim() || !blocks.length}
                onClick={() => void guard(() => saveAutomation(a.key, { subject, preheader, blocks }), 'Email saved')}>Save email</Button>
              <Button variant="ghost" className="!px-5 !py-2 text-sm" disabled={busy}
                onClick={() => void guard(() => sendTest(subject, preheader, blocks), 'Test queued. Check your inbox in a minute.')}>Send me a test</Button>
            </div>
          </div>
          <div className="min-w-0"><EmailPreview subject={subject} preheader={preheader} blocks={blocks} /></div>
        </div>
      )}
    </section>
  )
}

function DeliveryCard() {
  const qc = useQueryClient()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const { data } = useQuery({ queryKey: DELIVERY_KEY, queryFn: fetchEmailDelivery, refetchInterval: 15_000 })
  const on = data?.enabled ?? false

  async function flip() {
    if (!data) return
    const next = !on
    const ask = next
      ? 'Turn email sending ON?\n\nNotifications and campaigns will go out by email again. Only turn this on once your sending limit has room, or emails will fail.'
      : 'Turn email sending OFF?\n\nNotifications and campaigns will go to each person\'s JobsPrep inbox (the bell) instead.'
    if (!window.confirm(ask)) return
    setBusy(true)
    try { await setEmailDelivery(next); await qc.invalidateQueries({ queryKey: DELIVERY_KEY }); toast.success(next ? 'Email is on' : 'Email is off, using the inbox') }
    catch (e) { toast.error('That did not work', e instanceof Error ? e.message : undefined) }
    finally { setBusy(false) }
  }

  return (
    <div className={`rounded-3xl border p-6 ${on ? 'border-line bg-white' : 'border-accent/40 bg-accent-soft'}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-extrabold">Send by email</h3>
            <Pill tone={on ? 'good' : 'warn'}>{on ? 'On' : 'Off: using the inbox'}</Pill>
          </div>
          <p className="mt-1 max-w-2xl text-muted">
            {on
              ? 'Notifications and campaigns go to people\'s email. Everything also appears in their JobsPrep inbox.'
              : 'Notifications (new tests, practice, profile views) and campaigns go to each person\'s JobsPrep inbox, shown by the bell. No email is sent. Turn this on when your sending limit is paid for.'}
          </p>
          {data && (
            <p className="mt-2 text-sm text-muted">
              {data.inbox_total} inbox messages so far, {data.inbox_unread} unread.
              {!on && data.waiting_for_email > 0 ? ` ${data.waiting_for_email} newsletter or account-less sends are waiting for email.` : ''}
            </p>
          )}
        </div>
        <button
          type="button" role="switch" aria-checked={on} aria-label="Send by email on or off" disabled={busy || !data} onClick={() => void flip()}
          className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${on ? 'bg-leaf' : 'bg-muted/40'}`}
        >
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${on ? 'left-6' : 'left-1'}`} />
        </button>
      </div>
    </div>
  )
}

function CapCard({ days }: { days: number }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [v, setV] = useState(days)
  useEffect(() => setV(days), [days])
  async function save() {
    try { await saveCap(v); await qc.invalidateQueries({ queryKey: MESSAGES_KEY }); toast.success('Saved') }
    catch (e) { toast.error('Could not save', e instanceof Error ? e.message : undefined) }
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-3xl border border-line bg-white px-6 py-5">
      <p className="font-semibold">Do not overwhelm people</p>
      <p className="text-sm text-muted">Nobody gets more than one marketing email every</p>
      <input type="number" min={0} max={60} value={v} onChange={(e) => setV(Math.max(0, Math.min(60, Number(e.target.value) || 0)))} className={`${input} !w-20`} aria-label="Days between emails" />
      <p className="text-sm text-muted">days. Applies to campaigns and automations. Alerts about tests and profile views are separate.</p>
      <Button variant="ghost" className="!px-5 !py-2 text-sm" disabled={v === days} onClick={() => void save()}>Save</Button>
    </div>
  )
}

export default function MessagesPage() {
  const [tab, setTab] = useState<'campaigns' | 'automations'>('campaigns')
  const [editing, setEditing] = useState<string | null | 'new'>(null)
  const { data, isLoading, error } = useQuery({ queryKey: MESSAGES_KEY, queryFn: fetchMessages, refetchInterval: 15_000 })

  if (editing) return <Composer id={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl sm:text-5xl">Messages</h1>
          <p className="mt-2 text-lg text-muted">Automations, campaigns and the newsletter.</p>
        </div>
        <Button onClick={() => setEditing('new')}>New campaign</Button>
      </div>

      {data?.last_error && (
        <p role="alert" className="mt-6 rounded-2xl bg-accent-soft px-5 py-3 text-sm font-semibold text-accent">
          The last email that failed said: {data.last_error}
        </p>
      )}

      <div className="mt-8"><DeliveryCard /></div>

      <div className="mt-4"><CapCard days={data?.cap_days ?? 3} /></div>

      <div role="tablist" className="mt-8 flex gap-1.5">
        {(['campaigns', 'automations'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`rounded-full px-5 py-2 text-sm font-semibold capitalize ${tab === t ? 'bg-chip-active text-ink' : 'text-muted hover:bg-chip'}`}>{t}</button>
        ))}
      </div>

      {isLoading && <p className="mt-8 text-muted" role="status">Loading…</p>}
      {error && <p role="alert" className="mt-8 font-semibold text-accent">Could not load messages.</p>}

      {data && tab === 'campaigns' && (
        <div className="mt-6">
          {data.broadcasts.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-line px-6 py-12 text-center">
              <p className="text-lg font-semibold">No campaigns yet</p>
              <p className="mt-1 text-muted">Write a newsletter or a promotion, add images, and send it to the people you pick.</p>
            </div>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white">
              {data.broadcasts.map((b) => (
                <li key={b.id}>
                  <button type="button" onClick={() => setEditing(b.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 text-left hover:bg-chip/50">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{b.name}</span>
                      <span className="block truncate text-sm text-muted">{b.subject || 'No subject'} · {AUDIENCES.find((x) => x.value === b.audience)?.label}</span>
                    </span>
                    <Pill tone={b.status === 'sent' ? 'good' : b.status === 'sending' ? 'warn' : 'plain'}>{b.status === 'sending' ? 'Sending' : b.status === 'sent' ? 'Sent' : 'Draft'}</Pill>
                    {b.status !== 'draft' && (
                      <span className="text-sm text-muted">{b.sent} of {b.recipients} sent{b.failed ? ` · ${b.failed} failed` : ''}{b.skipped ? ` · ${b.skipped} skipped` : ''}</span>
                    )}
                    <span className="text-sm text-muted">{fmtDate(b.sent_at ?? b.created_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {data && tab === 'automations' && (
        <div className="mt-6 space-y-5">
          {data.automations.map((a) => <Automation key={a.key} a={a} capDays={data.cap_days} />)}
        </div>
      )}
    </div>
  )
}

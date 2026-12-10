import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { ADMIN_PARTNERS_KEY, fetchAdminPartner, fetchAdminPartners, markPartnerThreadRead, messagePartner, setPartnerStatus } from '../lib/adminPartners'
import type { AdminPartnerRow } from '../lib/adminPartners'
import { KIND_LABEL, VOLUME_LABEL } from '../lib/partner'
import type { PartnerStatus } from '../lib/partner'
import { Pill, Stat } from './ui'
import { fmtDate, timeAgo } from './format'
import { input } from './consts'
import { Thread } from '../partner/Thread'

const STATUS_TONE: Record<PartnerStatus, 'good' | 'warn' | 'plain'> = { active: 'good', pending: 'warn', suspended: 'plain' }
const STATUS_LABEL: Record<PartnerStatus, string> = { active: 'Active', pending: 'Waiting', suspended: 'Paused' }
const FILTERS: { value: '' | PartnerStatus; label: string }[] = [
  { value: '', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Paused' },
]

export function PartnersPage() {
  const [filter, setFilter] = useState<'' | PartnerStatus>('')
  const { data, isLoading, error } = useQuery({ queryKey: ADMIN_PARTNERS_KEY, queryFn: fetchAdminPartners, refetchInterval: 30_000 })
  const rows: AdminPartnerRow[] = (data ?? []).filter((r) => !filter || r.status === filter)

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-4xl sm:text-5xl">Partners</h1>
        <p className="mt-3 text-lg text-muted">Job boards and platforms that send recruiters and candidates to JobsPrep. They sign up on their own and get their key straight away. Message them, pause one if needed, and see what they bring in.</p>
      </header>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${filter === f.value ? 'bg-ink text-paper' : 'bg-chip text-muted hover:text-ink'}`}>{f.label}</button>
        ))}
      </div>
      {error && <p role="alert" className="rounded-2xl bg-accent-soft px-5 py-4">We could not load partners. Refresh to try again.</p>}
      {isLoading && <p className="text-muted" role="status">Loading...</p>}
      {data && !rows.length && <p className="rounded-3xl bg-chip px-6 py-8 text-muted">{data.length ? 'Nobody matches that filter.' : 'No partners yet. They sign up at /partners.'}</p>}
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id}>
            <Link to={`/admin/partners/${r.id}`} className="block rounded-3xl border border-line bg-white p-5 transition hover:border-ink">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-extrabold">{r.name}</span>
                <Pill tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Pill>
                {r.unread > 0 && <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-white">{r.unread} new</span>}
              </div>
              <p className="mt-1 text-sm text-muted">{r.email ?? '—'} · {KIND_LABEL[r.kind]} · joined {timeAgo(r.created_at)}</p>
              <p className="mt-2 text-sm text-muted">{r.recruiters} recruiter{r.recruiters === 1 ? '' : 's'} · {r.candidates} candidate{r.candidates === 1 ? '' : 's'}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function PartnerDetailPage() {
  const { id = '' } = useParams()
  const qc = useQueryClient()
  const toast = useToast()
  const key = [...ADMIN_PARTNERS_KEY, id] as const
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => fetchAdminPartner(id), refetchInterval: 30_000 })
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const marked = useRef(0)

  const waiting = (data?.messages ?? []).filter((m) => !m.from_admin && !m.read_at).length
  useEffect(() => {
    if (!waiting || marked.current === waiting) return
    marked.current = waiting
    void markPartnerThreadRead(id).then(() => qc.invalidateQueries({ queryKey: ADMIN_PARTNERS_KEY }))
  }, [waiting, id, qc])

  async function guard(fn: () => Promise<void>, ok: string) {
    setBusy(true)
    try { await fn(); toast.success(ok); await qc.invalidateQueries({ queryKey: ADMIN_PARTNERS_KEY }) }
    catch (e) { toast.error('That did not work', e instanceof Error ? e.message : undefined) }
    finally { setBusy(false) }
  }

  function setStatus(status: PartnerStatus, ask?: string) {
    if (ask && !window.confirm(ask)) return
    void guard(() => setPartnerStatus(id, status), status === 'active' ? 'Partner is active' : status === 'suspended' ? 'Partner paused' : 'Moved back to waiting')
  }

  async function send(e: React.FormEvent) {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    await guard(async () => { await messagePartner(id, body); setText('') }, 'Sent')
  }

  if (isLoading) return <p className="text-muted" role="status">Loading...</p>
  if (error || !data) return <p role="alert" className="rounded-2xl bg-accent-soft px-5 py-4">We could not load this partner. <Link to="/admin/partners" className="font-semibold underline">Back to partners</Link></p>

  const s = data.stats
  return (
    <div className="space-y-8">
      <div>
        <Link to="/admin/partners" className="text-sm font-semibold text-muted hover:text-ink">← All partners</Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="text-4xl sm:text-5xl">{data.name}</h1>
          <Pill tone={STATUS_TONE[data.status]}>{STATUS_LABEL[data.status]}</Pill>
        </div>
        <p className="mt-2 text-muted">{data.email ?? '—'}{data.contact_name ? ` · ${data.contact_name}` : ''} · joined {fmtDate(data.created_at)}</p>
      </div>

      <div className="flex flex-wrap gap-3">
        {data.status !== 'active' && (
          <Button disabled={busy} onClick={() => setStatus('active', data.status === 'pending' ? `Approve ${data.name}?\n\nThey get a partner code and a secret key, and we send them a welcome message.` : undefined)}>
            {data.status === 'pending' ? 'Approve' : 'Resume'}
          </Button>
        )}
        {data.status === 'active' && (
          <Button variant="ghost" disabled={busy} onClick={() => setStatus('suspended', `Pause ${data.name}?\n\nTheir secret key stops being shown and they will see a notice. Nothing is deleted.`)}>Pause</Button>
        )}
      </div>

      <section aria-label="Numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Recruiters" value={s.recruiters} />
        <Stat label="Tests created" value={s.tests} />
        <Stat label="Candidates" value={s.started} hint={`${s.completed} finished`} />
        <Stat label="Passed" value={s.passed} />
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-line bg-white p-6">
          <h2 className="text-xl font-extrabold">Details</h2>
          <dl className="mt-4 space-y-3 text-[15px]">
            <div><dt className="text-sm text-muted">Partner code</dt><dd className="font-mono font-semibold">{data.slug}</dd></div>
            <div><dt className="text-sm text-muted">Website</dt><dd className="break-all font-semibold">{data.website || '—'}</dd></div>
            <div><dt className="text-sm text-muted">Type</dt><dd className="font-semibold">{KIND_LABEL[data.kind]}</dd></div>
            <div><dt className="text-sm text-muted">Size</dt><dd className="font-semibold">{VOLUME_LABEL[data.volume]}</dd></div>
            <div><dt className="text-sm text-muted">Allowed websites</dt><dd className="break-all font-semibold">{data.return_origins.length ? data.return_origins.join(', ') : '—'}</dd></div>
            <div><dt className="text-sm text-muted">Webhook</dt><dd className="break-all font-semibold">{data.webhook_url || '—'}</dd></div>
            <div><dt className="text-sm text-muted">Secret key</dt><dd className="font-semibold">{data.has_secret ? 'Issued' : 'Not issued yet'}</dd></div>
            {data.note && <div><dt className="text-sm text-muted">Their note</dt><dd className="whitespace-pre-line">{data.note}</dd></div>}
          </dl>
        </div>

        <div className="space-y-4">
          <h2 className="text-xl font-extrabold">Messages</h2>
          <Thread messages={data.messages} mine="admin" />
          <form onSubmit={send} className="space-y-3">
            <label htmlFor="to-partner" className="sr-only">Message to {data.name}</label>
            <textarea id="to-partner" className={`${input} min-h-24`} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} placeholder={`Write to ${data.name}`} />
            <Button type="submit" disabled={busy || !text.trim()}>Send message</Button>
          </form>
        </div>
      </section>
    </div>
  )
}

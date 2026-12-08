import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useToast } from '../components/toastContext'

export type Recipient = { email: string; name: string }

const MAX_URL = 1800 // browsers and mail apps start refusing links much past this

const enc = encodeURIComponent
const list = (rs: Recipient[]) => rs.map((r) => r.email).join(',')

function links(rs: Recipient[], bcc: boolean, subject: string) {
  const addr = list(rs)
  const sub = subject.trim()
  const mailto = `mailto:${bcc ? '' : addr}?${[bcc ? `bcc=${enc(addr)}` : '', sub ? `subject=${enc(sub)}` : ''].filter(Boolean).join('&')}`
  const to = bcc ? '' : `&to=${enc(addr)}`
  const bccQ = bcc ? `&bcc=${enc(addr)}` : ''
  const gmail = `https://mail.google.com/mail/?view=cm&fs=1${to}${bccQ}${sub ? `&su=${enc(sub)}` : ''}`
  const outlook = `https://outlook.office.com/mail/deeplink/compose?${[bcc ? '' : `to=${enc(addr)}`, bcc ? `bcc=${enc(addr)}` : '', sub ? `subject=${enc(sub)}` : ''].filter(Boolean).join('&')}`
  return { mailto, gmail, outlook }
}

/** Opens the recruiter's own email with the chosen candidates already listed. Nothing is sent from here. */
export default function BulkEmail({ recipients, subject: initial, onRemove, onClose }: {
  recipients: Recipient[]; subject: string; onRemove: (email: string) => void; onClose: () => void
}) {
  const toast = useToast()
  const [subject, setSubject] = useState(initial)
  const [bcc, setBcc] = useState(true)
  const l = links(recipients, bcc, subject)
  const tooLong = l.mailto.length > MAX_URL || l.gmail.length > MAX_URL

  async function copy() {
    try { await navigator.clipboard.writeText(list(recipients)); toast.success('Addresses copied', 'Paste them into your email.') }
    catch { toast.error('Could not copy', 'Select the addresses and copy them by hand.') }
  }

  const btn = 'rounded-full px-5 py-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2'
  // Drawn on the page itself, not inside the Candidates page: that page fades in with a transform, which would
  // otherwise make this "full screen" layer as tall as the whole list and push the box out of view.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Email candidates" className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-6" onClick={onClose}>
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-paper p-6 shadow-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold">Email {recipients.length} {recipients.length === 1 ? 'candidate' : 'candidates'}</h2>
            <p className="mt-1 text-sm text-muted">Pick where to write it. Their addresses are filled in, and you send it from your own inbox.</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-full px-2 text-2xl leading-none text-muted hover:text-ink">×</button>
        </div>

        <p className="mb-2 mt-5 text-sm font-semibold text-muted">To</p>
        <ul className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
          {recipients.map((r) => (
            <li key={r.email} className="flex items-center gap-1.5 rounded-full border border-line bg-white py-1 pl-3 pr-1.5 text-sm">
              <span title={r.email}>{r.name || r.email}</span>
              <button type="button" aria-label={`Remove ${r.name || r.email}`} onClick={() => onRemove(r.email)} className="rounded-full px-1.5 text-muted hover:bg-line hover:text-ink">×</button>
            </li>
          ))}
        </ul>

        <label className="mb-2 mt-5 block text-sm font-semibold text-muted" htmlFor="bulk-subject">Subject <span className="font-normal">(optional)</span></label>
        <input id="bulk-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150}
          className="w-full rounded-2xl border border-line bg-white px-4 py-3 outline-none focus:border-ink" />

        <label className="mt-4 flex cursor-pointer items-start gap-3">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-ink" checked={bcc} onChange={(e) => setBcc(e.target.checked)} />
          <span className="text-sm"><span className="font-semibold">Hide addresses from each other (Bcc)</span>
            <span className="block text-muted">Recommended. Candidates will not see who else you wrote to.</span></span>
        </label>

        {tooLong && (
          <p role="alert" className="mt-4 rounded-2xl bg-accent-soft px-4 py-3 text-sm text-accent">
            That is a lot of people for one link, and some email apps may cut it off. Copy the addresses and paste them in, or send in smaller groups.
          </p>
        )}

        <div className="mt-6 grid gap-2 sm:grid-cols-2">
          <a href={l.mailto} className={`${btn} bg-ink text-center text-paper hover:opacity-90 sm:col-span-2`}>Open in my email app</a>
          <a href={l.gmail} target="_blank" rel="noopener noreferrer" className={`${btn} border border-line bg-white text-center hover:border-ink`}>Write in Gmail</a>
          <a href={l.outlook} target="_blank" rel="noopener noreferrer" className={`${btn} border border-line bg-white text-center hover:border-ink`}>Write in Outlook</a>
          <button type="button" onClick={() => void copy()} className={`${btn} border border-line bg-white hover:border-ink sm:col-span-2`}>Copy addresses</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

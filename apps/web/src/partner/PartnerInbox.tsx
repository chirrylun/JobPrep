import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { PARTNER_INBOX_KEY, PARTNER_KEY, fetchPartnerInbox, markPartnerRead, sendPartnerMessage } from '../lib/partner'
import { input } from '../admin/consts'
import { Thread } from './Thread'

export default function PartnerInbox() {
  const qc = useQueryClient()
  const toast = useToast()
  const { data, isLoading, error } = useQuery({ queryKey: PARTNER_INBOX_KEY, queryFn: fetchPartnerInbox, refetchInterval: 30_000 })
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const marked = useRef(0)

  const unread = (data ?? []).filter((m) => m.from_admin && !m.read_at).length
  useEffect(() => {
    // Opening the inbox reads what is in it. Remember how many we have told the server about, to not repeat the call.
    if (!unread || marked.current === unread) return
    marked.current = unread
    void markPartnerRead().then(() => qc.invalidateQueries({ queryKey: PARTNER_KEY }))
  }, [unread, qc])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    setBusy(true)
    try {
      await sendPartnerMessage(text.trim())
      setText('')
      await qc.invalidateQueries({ queryKey: PARTNER_INBOX_KEY })
    } catch (err) { toast.error('Could not send that', err instanceof Error ? err.message : undefined) }
    finally { setBusy(false) }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-4xl sm:text-5xl">Inbox</h1>
        <p className="mt-3 text-lg text-muted">Your conversation with the JobsPrep team. Ask anything about the integration.</p>
      </header>
      {error && <p role="alert" className="rounded-2xl bg-accent-soft px-5 py-4">We could not load your messages. Refresh to try again.</p>}
      {isLoading ? <p className="text-muted" role="status">Loading...</p> : <Thread messages={data ?? []} mine="partner" />}
      <form onSubmit={send} className="space-y-3">
        <label htmlFor="partner-msg" className="text-sm font-semibold">Write to us</label>
        <textarea id="partner-msg" className={`${input} min-h-28`} value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} placeholder="Type your message" />
        <Button type="submit" disabled={busy || !text.trim()}>{busy ? 'Sending...' : 'Send'}</Button>
      </form>
    </div>
  )
}

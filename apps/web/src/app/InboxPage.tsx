import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { INBOX_KEY, UNREAD_KEY, fetchInbox, markRead } from '../lib/inbox'
import type { InboxItem } from '../lib/inbox'
import { safeUrl } from '../lib/safeUrl'
import { useAccount } from '../lib/useAccount'
import { Kicker } from './Card'

const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000))
  if (m < 1) return 'Just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  return d < 7 ? `${d} d ago` : new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function Action({ href, children }: { href: string; children: ReactNode }) {
  const cls = 'mt-3 inline-flex rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white'
  if (href.startsWith('/')) return <Link to={href} className={cls}>{children}</Link>
  const safe = safeUrl(href)
  return safe ? <a href={safe} target="_blank" rel="noopener noreferrer" className={cls}>{children}</a> : null
}

/** A campaign from the admin, drawn from its blocks. Text only, so nothing from the message can run. */
function Blocks({ blocks }: { blocks: NonNullable<InboxItem['blocks']> }) {
  return (
    <div className="mt-3 space-y-3 text-[15px] leading-relaxed">
      {blocks.map((b, i) => {
        if (b.type === 'heading') return <h3 key={i} className="text-lg font-extrabold">{b.text}</h3>
        if (b.type === 'text') return b.text.split(/\n{2,}/).map((p, j) => <p key={`${i}-${j}`} className="whitespace-pre-line text-ink/90">{p}</p>)
        if (b.type === 'button') return b.label && b.url ? <Action key={i} href={b.url}>{b.label}</Action> : null
        if (b.type === 'image') {
          const src = safeUrl(b.url)
          return src ? <img key={i} src={src} alt={b.alt} className="max-h-72 w-full rounded-2xl object-cover" loading="lazy" /> : null
        }
        return <hr key={i} className="border-line" />
      })}
    </div>
  )
}

export default function InboxPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const account = useAccount()
  const role = account?.active ?? 'seeker'
  const { data, isLoading, error } = useQuery({ queryKey: [...INBOX_KEY, role], queryFn: () => fetchInbox(role), refetchInterval: 30_000, enabled: !!account })
  const read = useMutation({
    mutationFn: (ids?: string[]) => markRead(role, ids),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: INBOX_KEY }); void qc.invalidateQueries({ queryKey: UNREAD_KEY }) },
  })

  function open(m: InboxItem) {
    if (!m.read_at) read.mutate([m.id])
    if (m.link) navigate(m.link)
  }

  return (
    <div className="fade-up">
      <Kicker>Inbox</Kicker>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-4xl sm:text-5xl">Inbox</h1>
        {!!data?.unread && <Button variant="ghost" onClick={() => read.mutate(undefined)}>Mark all as read</Button>}
      </div>

      {isLoading && <p className="mt-8 text-muted">Loading…</p>}
      {error && <p className="mt-8 text-muted">Could not load your inbox. Try again in a moment.</p>}
      {data && data.items.length === 0 && (
        <div className="mt-8 rounded-3xl border border-dashed border-line bg-white p-8">
          <p className="max-w-md text-lg leading-snug text-muted">{role === 'recruiter'
              ? 'Nothing here yet. When people take your tests, new results and updates from JobsPrep will show up here.'
              : 'Nothing here yet. New tests that fit you, practice sets, profile views and updates from JobsPrep will show up here.'}</p>
        </div>
      )}

      <ul className="mt-8 space-y-3">
        {data?.items.map((m) => {
          const unread = !m.read_at
          return (
            <li key={m.id} className={`rounded-3xl border p-5 ${unread ? 'border-accent/40 bg-accent-soft' : 'border-line bg-white'}`}>
              <div className="flex items-start gap-3">
                <span aria-hidden="true" className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ${unread ? 'bg-accent' : 'bg-transparent'}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <h2 className="text-lg font-extrabold leading-snug">{m.title}</h2>
                    <span className="text-xs font-semibold text-muted">{ago(m.created_at)}</span>
                  </div>
                  {m.body && <p className="mt-1 text-muted">{m.body}</p>}
                  {m.blocks && <Blocks blocks={m.blocks} />}
                  <div className="mt-3 flex flex-wrap items-center gap-4">
                    {m.link && <button type="button" onClick={() => open(m)} className="text-sm font-bold text-ink underline underline-offset-4">Open</button>}
                    {unread && <button type="button" onClick={() => read.mutate([m.id])} className="text-sm font-semibold text-muted hover:text-ink">Mark as read</button>}
                  </div>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

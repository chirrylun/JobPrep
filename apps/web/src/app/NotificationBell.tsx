import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { UNREAD_KEY, fetchUnread } from '../lib/inbox'
import type { InboxRole } from '../lib/inbox'

/** The bell in the header. Shows how many messages and notifications are waiting in the inbox. */
export default function NotificationBell({ role }: { role: InboxRole }) {
  const { data } = useQuery({ queryKey: [...UNREAD_KEY, role], queryFn: () => fetchUnread(role), refetchInterval: 30_000, refetchOnWindowFocus: true, retry: false })
  const n = data ?? 0
  const label = n > 0 ? `Inbox, ${n} unread` : 'Inbox'
  return (
    <Link
      to="/app/inbox"
      aria-label={label}
      title={label}
      className="relative flex h-10 w-10 items-center justify-center rounded-full text-ink transition hover:bg-chip"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 8a6 6 0 1112 0c0 7 3 8 3 8H3s3-1 3-8" />
        <path d="M10.3 20a1.9 1.9 0 003.4 0" />
      </svg>
      {n > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold leading-5 text-white ring-2 ring-paper">
          {n > 9 ? '9+' : n}
        </span>
      )}
    </Link>
  )
}

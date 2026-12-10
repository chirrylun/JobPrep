import { useEffect, useRef } from 'react'
import type { ThreadMessage } from '../lib/partner'
import { fmtDate } from '../admin/format'

/** A conversation. Their messages sit on one side and ours on the other, whichever side is reading it. */
export function Thread({ messages, mine }: { messages: ThreadMessage[]; mine: 'partner' | 'admin' }) {
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [messages.length])

  if (!messages.length) return <p className="rounded-3xl bg-chip px-6 py-8 text-muted">No messages yet.</p>
  return (
    <div className="max-h-[28rem] space-y-3 overflow-y-auto rounded-3xl bg-chip p-4 sm:p-5" role="log" aria-label="Messages">
      {messages.map((m) => {
        const own = mine === 'admin' ? m.from_admin : !m.from_admin
        return (
          <div key={m.id} className={`flex ${own ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${own ? 'bg-ink text-paper' : 'bg-white'}`}>
              <p className="whitespace-pre-line text-[15px] leading-relaxed">{m.body}</p>
              <p className={`mt-1.5 text-xs ${own ? 'text-paper/60' : 'text-muted'}`}>{m.from_admin ? 'JobsPrep' : 'Partner'} · {fmtDate(m.created_at)}</p>
            </div>
          </div>
        )
      })}
      <div ref={end} />
    </div>
  )
}

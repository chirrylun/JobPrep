import type { ReactNode } from 'react'

/**
 * Question text with code in it. Write a block as three backticks on their own
 * lines, and a short piece of code inline between single backticks. Everything
 * else is plain text: line breaks are kept, nothing is treated as HTML.
 * Only spans are used, so it is safe inside a <p>, <label> or <span>.
 */
const BLOCK = /```[a-z0-9+#-]*[ \t]*\r?\n?([\s\S]*?)```/gi
const INLINE = /`([^`\n]+)`/g

const inline = (s: string, key: string): ReactNode[] => {
  const out: ReactNode[] = []
  let last = 0
  for (const m of s.matchAll(INLINE)) {
    const at = m.index ?? 0
    if (at > last) out.push(s.slice(last, at))
    out.push(<code key={`${key}-${at}`} className="rounded-md bg-ink/10 px-1.5 py-0.5 font-mono text-[0.88em] text-ink">{m[1]}</code>)
    last = at + m[0].length
  }
  if (last < s.length) out.push(s.slice(last))
  return out
}

export function Rich({ text, className = '' }: { text: string; className?: string }) {
  const parts: ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(BLOCK)) {
    const at = m.index ?? 0
    if (at > last) parts.push(<span key={`t${at}`} className="whitespace-pre-line">{inline(text.slice(last, at).replace(/\n+$/, ''), `i${at}`)}</span>)
    parts.push(
      <span key={`c${at}`} className="my-2 block overflow-x-auto whitespace-pre rounded-xl bg-ink px-4 py-3 font-mono text-[13px] leading-relaxed text-paper" role="group" aria-label="Code">
        {m[1].replace(/\s+$/, '')}
      </span>,
    )
    last = at + m[0].length
  }
  if (last < text.length) parts.push(<span key="end" className="whitespace-pre-line">{inline(text.slice(last).replace(/^\n+/, ''), 'e')}</span>)
  return <span className={className}>{parts}</span>
}

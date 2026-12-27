import { Link } from 'react-router-dom'

/** One short quiet line. Says what is waiting, with a plain link to Pro. */
export default function Upsell({ text, cta = 'See Pro' }: { text: string; cta?: string }) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-chip px-4 py-3 text-sm font-semibold">
      <LockIcon /><span className="min-w-0 flex-1">{text}</span>
      <Link to="/app/billing" className="underline">{cta}</Link>
    </p>
  )
}

export const FIT_LABEL: Record<string, string> = { strong: 'Strong match', good: 'Good match', partial: 'Partial match' }

export function LockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

import { Link } from 'react-router-dom'

/** One calm, honest nudge to Pro. Says what is waiting, not what is missing. */
export default function Upsell({ title, text, cta = 'See Pro' }: { title: string; text: string; cta?: string }) {
  return (
    <div className="flex flex-col gap-4 rounded-3xl bg-ink p-6 text-paper sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="text-lg font-extrabold">{title}</p>
        <p className="mt-1 text-paper/75">{text}</p>
      </div>
      <Link to="/app/billing" className="w-fit shrink-0 rounded-full bg-paper px-6 py-2.5 text-sm font-semibold text-ink hover:opacity-90">{cta}</Link>
    </div>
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

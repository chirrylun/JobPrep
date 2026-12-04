import { Link } from 'react-router-dom'
import type { PublicTest } from '../lib/tests'

const LEVEL: Record<string, string> = { entry: 'Entry', junior: 'Junior', mid: 'Mid-level', senior: 'Senior', lead: 'Lead' }
const chip = 'rounded-full bg-chip px-3 py-1 text-xs font-bold uppercase tracking-wide'

/** One recruiter test on a list. */
export default function PublicTestCard({ t }: { t: PublicTest }) {
  return (
    <li>
      <Link to={`/t/${t.slug}`} className="flex h-full flex-col rounded-3xl border border-line bg-white p-5 transition hover:border-ink">
        <p className="text-sm font-semibold text-muted">{t.company ?? 'A company on JobPrep'}</p>
        <h3 className="mt-1 text-xl font-extrabold leading-tight">{t.title}</h3>
        <div className="mt-3 flex flex-wrap gap-2"><span className={chip}>{t.track}</span><span className={chip}>{LEVEL[t.level] ?? t.level}</span></div>
        <p className="mt-auto pt-4 text-sm text-muted">{t.questions} questions · {t.duration_minutes ? `${t.duration_minutes} min` : 'no time limit'}</p>
      </Link>
    </li>
  )
}

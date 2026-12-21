import { trackName } from '../../../../packages/shared/src/index'
import { Link } from 'react-router-dom'
import Stars from './Stars'
import type { PublicTest } from '../lib/tests'

const LEVEL: Record<string, string> = { entry: 'Entry', junior: 'Junior', mid: 'Mid-level', senior: 'Senior', lead: 'Lead' }
const chip = 'rounded-full bg-chip px-3 py-1 text-xs font-bold uppercase tracking-wide'

/** One recruiter test on a list. */
export default function PublicTestCard({ t }: { t: PublicTest }) {
  return (
    <li>
      <Link to={`/t/${t.slug}`} className="flex h-full flex-col rounded-3xl border border-line bg-white p-5 transition hover:border-ink">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold text-muted">{t.company ?? 'A company on JobPrep'}</p>
          {t.mine && (t.mine.status === 'in_progress'
            ? <span className="shrink-0 rounded-full bg-accent-soft px-3 py-1 text-xs font-bold uppercase tracking-wide text-accent">In progress</span>
            : <span className="shrink-0 rounded-full bg-leaf-soft px-3 py-1 text-xs font-bold uppercase tracking-wide text-leaf">✓ Taken{t.mine.percent !== null ? ` · ${t.mine.percent}%` : ''}</span>)}
        </div>
        <h3 className="mt-1 text-xl font-extrabold leading-tight">{t.title}</h3>
        <div className="mt-3 flex flex-wrap gap-2"><span className={chip}>{trackName(t.track)}</span><span className={chip}>{LEVEL[t.level] ?? t.level}</span>{t.difficulty ? <span className={chip}><Stars level={t.difficulty} size={12} /></span> : null}</div>
        <p className="mt-auto pt-4 text-sm text-muted">{t.questions === 0 ? 'Hands-on test' : `${t.questions} questions`} · {t.duration_minutes ? `${t.duration_minutes} min` : t.questions === 0 ? 'a few minutes' : 'no time limit'}</p>
      </Link>
    </li>
  )
}

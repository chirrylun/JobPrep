import { Link } from 'react-router-dom'
import type { RoleRow } from '../lib/account'
import { useCv, useProjects } from '../lib/profile'
import { finished, useMyAttempts } from '../lib/tests'
import { Card } from './Card'
import { profileChecklist } from './facts'

/** The checklist behind "profile strength". The home page and the profile page both read it, so they always agree. */
function useStrength(answers: RoleRow, userId: string) {
  const cvQuery = useCv(userId)
  const projectsQuery = useProjects(userId)
  const attemptsQuery = useMyAttempts()
  const cv = cvQuery.data
  const projects = projectsQuery.data
  const testsTaken = finished(attemptsQuery.data ?? []).length
  const ready = !cvQuery.isLoading && !projectsQuery.isLoading && !attemptsQuery.isLoading
  const items = profileChecklist(answers.answers, { hasCv: Boolean(cv), projects: projects?.length ?? 0, cvLinks: cv?.links.map((l) => l.url), testsTaken })
  return { items, done: items.filter((i) => i.done).length, total: items.length, ready }
}

const TARGET: Record<string, string> = { 'Add your CV': '/app/profile#cv', 'Add a project to your portfolio': '/app/profile#portfolio', 'Take your first test': '/app/practise' }

/** A full ring with a tick-worthy 100%, shown instead of the checklist once everything is done. */
function CompleteRing() {
  const r = 34
  const c = 2 * Math.PI * r
  return (
    <div className="relative grid h-24 w-24 shrink-0 place-items-center" role="img" aria-label="Profile strength 100 percent">
      <svg viewBox="0 0 88 88" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="44" cy="44" r={r} fill="none" strokeWidth="8" className="stroke-chip" />
        <circle cx="44" cy="44" r={r} fill="none" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={0} className="stroke-leaf" />
      </svg>
      <span className="text-xl font-extrabold tracking-tight">100%</span>
    </div>
  )
}

export default function StrengthCard({ answers, userId, showEditLink, compact }: { answers: RoleRow; userId: string; showEditLink?: boolean; compact?: boolean }) {
  const { items, done, total, ready } = useStrength(answers, userId)

  // On the home page a finished profile does not need the checklist any more.
  if (compact && !ready) return <Card title="Profile strength"><p className="text-muted">Checking your profile…</p></Card>
  if (compact && done === total) {
    return (
      <Card title="Profile strength">
        <div className="flex items-center gap-5">
          <CompleteRing />
          <div>
            <p className="text-xl font-extrabold leading-tight tracking-tight">Profile complete</p>
            <p className="mt-1 text-muted">Recruiters see everything you have added.</p>
            <Link to="/app/profile" className="mt-2 inline-block text-sm font-semibold underline">View your profile</Link>
          </div>
        </div>
      </Card>
    )
  }

  return (
    <Card title="Profile strength">
      <p className="text-2xl font-extrabold leading-tight tracking-tight">{done} of {total}</p>
      <div className="mt-3 h-2 rounded-full bg-chip" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Profile strength">
        <div className="h-2 rounded-full bg-leaf transition-all" style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <ul className="mt-4 space-y-2.5">
        {items.map((i) => {
          const to = TARGET[i.label]
          return (
            <li key={i.label} className={`flex items-center gap-3 ${i.done ? 'text-muted' : ''}`}>
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-bold ${i.done ? 'bg-leaf text-white' : 'border border-muted/50'}`} aria-hidden="true">{i.done ? '✓' : ''}</span>
              {!i.done && to ? <Link to={to} className="font-semibold underline">{i.label}</Link> : <span className={i.done ? 'line-through' : ''}>{i.label}</span>}
              <span className="sr-only">{i.done ? '(done)' : '(to do)'}</span>
            </li>
          )
        })}
      </ul>
      {showEditLink && done < total && <p className="mt-4 text-sm text-muted">Finish the steps above to make your profile stand out.</p>}
    </Card>
  )
}

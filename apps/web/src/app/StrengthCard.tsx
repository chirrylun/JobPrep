import { Link } from 'react-router-dom'
import type { RoleRow } from '../lib/account'
import { useCv, useProjects } from '../lib/profile'
import { finished, useMyAttempts } from '../lib/tests'
import { Card } from './Card'
import { profileChecklist } from './facts'

/** The checklist behind "profile strength". The home page and the profile page both read it, so they always agree. */
function useStrength(answers: RoleRow, userId: string) {
  const cv = useCv(userId).data
  const projects = useProjects(userId).data
  const testsTaken = finished(useMyAttempts().data ?? []).length
  const items = profileChecklist(answers.answers, { hasCv: Boolean(cv), projects: projects?.length ?? 0, cvLinks: cv?.links.map((l) => l.url), testsTaken })
  return { items, done: items.filter((i) => i.done).length, total: items.length }
}

const TARGET: Record<string, string> = { 'Add your CV': '/app/profile#cv', 'Add a project to your portfolio': '/app/profile#portfolio', 'Take your first test': '/app/practise' }

export default function StrengthCard({ answers, userId, showEditLink }: { answers: RoleRow; userId: string; showEditLink?: boolean }) {
  const { items, done, total } = useStrength(answers, userId)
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

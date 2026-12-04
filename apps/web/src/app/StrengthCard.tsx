import { Link } from 'react-router-dom'
import type { RoleRow } from '../lib/account'
import { useCv, useProjects } from '../lib/profile'
import { finished, useMyAttempts } from '../lib/tests'
import { Card } from './Card'
import { profileChecklist } from './facts'
import VisibilitySwitch from './VisibilitySwitch'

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

/** Profile strength as a ring. */
function Ring({ percent = 100 }: { percent?: number }) {
  const r = 34
  const c = 2 * Math.PI * r
  return (
    <div className="relative grid h-24 w-24 shrink-0 place-items-center" role="img" aria-label={`Profile strength ${percent} percent`}>
      <svg viewBox="0 0 88 88" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="44" cy="44" r={r} fill="none" strokeWidth="8" className="stroke-chip" />
        <circle cx="44" cy="44" r={r} fill="none" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - percent / 100)} className="stroke-leaf transition-all" />
      </svg>
      <span className="text-xl font-extrabold tracking-tight">{percent}%</span>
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
          <Ring />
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

/**
 * Home page: one card for everything about the profile, so there is a single place to look.
 * The switch sits on top; strength, what's left to do and the way into the profile only show
 * for people who want recruiters to find them.
 */
export function ProfileCard({ answers, userId, visible, showStrength }: { answers: RoleRow; userId: string; visible: boolean; showStrength: boolean }) {
  const { items, done, total, ready } = useStrength(answers, userId)
  const percent = total ? Math.round((done / total) * 100) : 0
  const left = items.filter((i) => !i.done)

  return (
    <Card title="Your profile">
      <VisibilitySwitch visible={visible} />
      {showStrength && (
        <div className="mt-6 border-t border-line pt-6">
          {!ready ? <p className="text-muted">Checking your profile…</p> : (
            <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-5">
                <Ring percent={percent} />
                <div className="min-w-0">
                  <p className="text-xl font-extrabold leading-tight tracking-tight">{left.length ? `${done} of ${total} done` : 'Profile complete'}</p>
                  {left.length ? (
                    <ul className="mt-2 space-y-1.5">
                      {left.slice(0, 3).map((i) => (
                        <li key={i.label} className="flex items-center gap-2.5">
                          <span className="h-4 w-4 shrink-0 rounded-full border border-muted/50" aria-hidden="true" />
                          <Link to={TARGET[i.label] ?? '/app/profile'} className="font-semibold underline underline-offset-2">{i.label}</Link>
                        </li>
                      ))}
                      {left.length > 3 && <li className="pl-[26px] text-sm text-muted">+{left.length - 3} more in your profile</li>}
                    </ul>
                  ) : (
                    <p className="mt-1 text-muted">{visible ? 'Recruiters see everything you have added.' : 'Turn the switch on when you want recruiters to see it.'}</p>
                  )}
                </div>
              </div>
              <div className="sm:w-56 sm:shrink-0">
                <Link to="/app/profile" className="inline-flex w-full items-center justify-center rounded-full bg-ink px-6 py-3 font-semibold text-paper transition hover:opacity-90">Open your profile</Link>
                <p className="mt-2 text-center text-sm text-muted">See what recruiters see. Add your CV and projects.</p>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

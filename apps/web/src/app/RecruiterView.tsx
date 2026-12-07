import { trackName } from '../../../../packages/shared/src/index'
import type { Account } from '../lib/account'
import { firstName } from '../onboarding/steps'
import { useCv, useProjects } from '../lib/profile'
import { Card } from './Card'
import { picked, text, words } from './facts'

/** Locked line: shows that there is more, and how much. */
function Locked({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-2 rounded-xl bg-chip px-3 py-2 text-sm font-semibold text-muted">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></svg>
      {children}
    </p>
  )
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The preview a recruiter sees first, built from the same details as candidate_preview() in the database. */
export default function RecruiterView({ account }: { account: Account }) {
  const row = account.roles.seeker
  const cv = useCv(account.userId).data
  const projects = useProjects(account.userId).data ?? []
  if (!row) return null
  const a = row.answers
  const level = words(a, 'level')
  const track = words(a, 'track')
  const role = text(a, 'role')
  const place = text(a, 'place')
  const skills = cv?.skills.length ? cv.skills : picked(a, 'skills')
  const summary = cv?.summary ?? ''

  return (
    <Card title="What recruiters see">
      <p className="mb-4 text-sm text-muted">A preview of what recruiters see first.</p>
      {!row.visible && <p className="mb-4 rounded-2xl bg-accent-soft p-3 text-sm font-semibold">Nobody sees this yet. Turn on "Let recruiters find you" to show it.</p>}

      <div className="space-y-3 rounded-2xl bg-paper p-5">
        <div>
          <p className="text-xl font-extrabold leading-tight tracking-tight">{firstName(a) || 'You'}</p>
          <p className="mt-1 text-muted">{[cv?.headline || role || (track && (track === 'data-analyst' ? 'Data analyst' : `${trackName(track)} developer`)), level, place].filter(Boolean).join(' · ')}</p>
        </div>

        {summary && <p className="text-sm leading-relaxed">{summary.length <= 140 ? summary : `${summary.slice(0, 140)}…`}</p>}

        {skills.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {skills.slice(0, 4).map((s) => <li key={s} className="rounded-full bg-chip px-3 py-1 text-xs font-semibold">{s}</li>)}
          </ul>
        )}

        <div className="space-y-1.5">
          {skills.length > 4 && <Locked>{`${skills.length - 4} more ${skills.length - 4 === 1 ? 'skill' : 'skills'}`}</Locked>}
          {cv && cv.experience.length > 0 && <Locked>{`Work history, ${plural(cv.experience.length, 'job', 'jobs')}`}</Locked>}
          {cv && cv.education.length > 0 && <Locked>{`Education, ${plural(cv.education.length, 'school', 'schools')}`}</Locked>}
          {projects.length > 0 && <Locked>{`Portfolio, ${plural(projects.length, 'project', 'projects')}`}</Locked>}
        </div>
        {!cv && projects.length === 0 && <p className="text-sm text-muted">Add your CV and a project and they show up here.</p>}
        <p className="text-sm text-muted">Test score: none yet</p>
      </div>
    </Card>
  )
}

import { useState } from 'react'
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

/** Exactly what a recruiter sees, on a free plan or a paid one. Mirrors candidate_preview() in the database. */
export default function RecruiterView({ account }: { account: Account }) {
  const [paid, setPaid] = useState(false)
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
      <div role="tablist" aria-label="Recruiter plan" className="mb-4 inline-flex rounded-full bg-chip p-1">
        {([false, true] as const).map((p) => (
          <button key={String(p)} type="button" role="tab" aria-selected={paid === p} onClick={() => setPaid(p)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${paid === p ? 'bg-ink text-paper' : 'text-muted hover:text-ink'}`}>
            {p ? 'Paid recruiter' : 'Free recruiter'}
          </button>
        ))}
      </div>
      {!row.visible && <p className="mb-4 rounded-2xl bg-accent-soft p-3 text-sm font-semibold">Nobody sees this yet. Turn on "Let recruiters find you" to show it.</p>}

      <div className="space-y-3 rounded-2xl bg-paper p-5">
        <div>
          <p className="text-xl font-extrabold leading-tight tracking-tight">{firstName(a) || 'You'}</p>
          <p className="mt-1 text-muted">{[cv?.headline || role || (track && `${track} developer`), level, place].filter(Boolean).join(' · ')}</p>
        </div>

        {summary && <p className="text-sm leading-relaxed">{paid || summary.length <= 140 ? summary : `${summary.slice(0, 140)}…`}</p>}

        {skills.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {(paid ? skills : skills.slice(0, 4)).map((s) => <li key={s} className="rounded-full bg-chip px-3 py-1 text-xs font-semibold">{s}</li>)}
          </ul>
        )}
        {!paid && skills.length > 4 && <Locked>{`${skills.length - 4} more skills`}</Locked>}

        {paid ? (
          <>
            {cv && cv.experience.length > 0 && (
              <div><p className="text-xs font-bold uppercase tracking-wide text-muted">Experience</p>
                <ul className="mt-1.5 space-y-2">{cv.experience.map((e, i) => <li key={i}><p className="font-semibold">{[e.title, e.company].filter(Boolean).join(' · ')}</p><p className="text-sm text-muted">{e.period}</p>{e.summary && <p className="text-sm">{e.summary}</p>}</li>)}</ul></div>
            )}
            {cv && cv.education.length > 0 && (
              <div><p className="text-xs font-bold uppercase tracking-wide text-muted">Education</p>
                <ul className="mt-1.5 space-y-1">{cv.education.map((e, i) => <li key={i} className="text-sm"><span className="font-semibold">{e.school}</span> {[e.degree, e.period].filter(Boolean).join(' · ')}</li>)}</ul></div>
            )}
            {projects.length > 0 && (
              <div><p className="text-xs font-bold uppercase tracking-wide text-muted">Portfolio</p>
                <ul className="mt-1.5 space-y-2">{projects.map((p) => <li key={p.id}><p className="font-semibold">{p.title}</p>{p.description && <p className="text-sm">{p.description}</p>}<p className="text-sm text-muted">{[p.url, p.repo_url].filter(Boolean).join(' · ')}</p></li>)}</ul></div>
            )}
            {cv && cv.links.length > 0 && <p className="text-sm text-muted">{cv.links.map((l) => l.label || l.url).join(' · ')}</p>}
          </>
        ) : (
          <div className="space-y-1.5">
            {cv && cv.experience.length > 0 && <Locked>{`Work history: ${plural(cv.experience.length, 'job', 'jobs')}`}</Locked>}
            {cv && cv.education.length > 0 && <Locked>{`Education: ${plural(cv.education.length, 'school', 'schools')}`}</Locked>}
            {projects.length > 0 && <Locked>{`Portfolio: ${plural(projects.length, 'project', 'projects')}`}</Locked>}
            {!cv && projects.length === 0 && <p className="text-sm text-muted">Add your CV and projects to give recruiters more to look at.</p>}
          </div>
        )}
        <p className="text-sm text-muted">Test score: none yet</p>
      </div>
      {!paid && <p className="mt-3 text-sm text-muted">Free recruiters see a short preview. Switch to "Paid recruiter" to see what a paying recruiter sees.</p>}
    </Card>
  )
}

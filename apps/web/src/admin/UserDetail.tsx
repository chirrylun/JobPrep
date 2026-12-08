import { safeUrl } from '../lib/safeUrl'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { Card } from '../app/Card'
import { USERS_KEY, fetchUserDetail } from '../lib/admin'
import { Pill } from './ui'
import { ROLE_LABEL, describeEvent, fmtDate, humanKey, humanValue, timeAgo } from './format'

function Answers({ answers }: { answers: Record<string, unknown> }) {
  const entries = Object.entries(answers).filter(([, v]) => v !== '' && v !== null && !(Array.isArray(v) && v.length === 0))
  if (entries.length === 0) return <p className="text-muted">No answers saved.</p>
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {entries.map(([k, v]) => (
        <div key={k}>
          <dt className="text-xs font-bold uppercase tracking-wide text-muted">{humanKey(k)}</dt>
          <dd className="mt-0.5">{humanValue(v)}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function UserDetail() {
  const { id = '' } = useParams()
  const { data, isLoading, error } = useQuery({ queryKey: [...USERS_KEY, id], queryFn: () => fetchUserDetail(id), enabled: Boolean(id) })
  const [eventRole, setEventRole] = useState('')

  if (isLoading) return <p className="text-muted">Loading…</p>
  if (error) return <p role="alert" className="font-semibold text-accent">Could not load this person.</p>
  if (!data) return <p className="text-muted">We could not find that person. <Link to="/admin/users" className="font-semibold underline">Back to users</Link></p>

  const seeker = data.roles.find((r) => r.role === 'seeker')
  const recruiter = data.roles.find((r) => r.role === 'recruiter')
  const events = data.events.filter((e) => !eventRole || e.role === eventRole)

  return (
    <div className="fade-up space-y-6">
      <Link to="/admin/users" className="text-sm font-semibold text-muted hover:text-ink">← All users</Link>
      <div>
        <h1 className="break-all text-4xl leading-[1.05]">{data.email ?? 'No email'}</h1>
        <div className="mt-3 flex flex-wrap gap-2">
          {data.roles.length === 0 && <Pill tone="warn">Not onboarded</Pill>}
          {data.roles.map((r) => <Pill key={r.role}>{ROLE_LABEL[r.role] ?? r.role}</Pill>)}
          {data.active_role && <Pill tone="good">Using: {ROLE_LABEL[data.active_role] ?? data.active_role}</Pill>}
          {data.plan && <Pill>{data.plan} plan</Pill>}
        </div>
        <p className="mt-3 text-sm text-muted">
          Joined {fmtDate(data.created_at)} · Last signed in {timeAgo(data.last_sign_in_at)} · via {data.providers.join(', ') || 'email'}
        </p>
      </div>

      {seeker && (
        <Card title="As a job seeker">
          <div className="mb-4 flex flex-wrap gap-2">
            <Pill tone={seeker.visible ? 'good' : 'plain'}>{seeker.visible ? 'Visible to recruiters' : 'Hidden from recruiters'}</Pill>
            <Pill tone={data.cv ? 'good' : 'warn'}>{data.cv ? 'CV approved' : 'No CV yet'}</Pill>
            <Pill>{data.portfolio.length} project{data.portfolio.length === 1 ? '' : 's'}</Pill>
          </div>
          <Answers answers={seeker.answers} />
          {data.cv && (
            <div className="mt-6 border-t border-line pt-4">
              <p className="text-xs font-bold uppercase tracking-wide text-muted">CV</p>
              <p className="mt-1 font-semibold">{data.cv.headline || 'No headline'}</p>
              <p className="mt-1 text-sm text-muted">{data.cv.experience} experience · {data.cv.education} education · approved {timeAgo(data.cv.approved_at)}</p>
              {data.cv.skills && data.cv.skills.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{data.cv.skills.map((s) => <Pill key={s}>{s}</Pill>)}</div>}
            </div>
          )}
          {data.portfolio.length > 0 && (
            <div className="mt-6 border-t border-line pt-4">
              <p className="text-xs font-bold uppercase tracking-wide text-muted">Portfolio</p>
              <ul className="mt-2 space-y-2">
                {data.portfolio.map((p) => (
                  <li key={p.created_at + p.title} className="text-sm">
                    <span className="font-semibold">{p.title}</span>
                    {safeUrl(p.url) && <> · <a href={safeUrl(p.url)!} target="_blank" rel="noopener noreferrer" className="underline">site</a></>}
                    {safeUrl(p.repo_url) && <> · <a href={safeUrl(p.repo_url)!} target="_blank" rel="noopener noreferrer" className="underline">code</a></>}
                    <span className="text-muted"> · added {timeAgo(p.created_at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}

      {recruiter && (
        <Card title="As a recruiter">
          <div className="mb-4 flex flex-wrap gap-2">
            <Pill>{data.tests.length} test{data.tests.length === 1 ? '' : 's'} created</Pill>
          </div>
          <Answers answers={recruiter.answers} />
          {data.tests.length > 0 && (
            <div className="mt-6 border-t border-line pt-4">
              <p className="text-xs font-bold uppercase tracking-wide text-muted">Tests</p>
              <ul className="mt-2 divide-y divide-line">
                {data.tests.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <span className="font-semibold">{t.title}</span>
                    <Pill>{t.mode === 'real' ? 'Real' : 'Practise'}</Pill>
                    <Pill tone={t.status === 'published' ? 'good' : t.status === 'draft' ? 'warn' : 'plain'}>{t.status}</Pill>
                    <span className="text-muted">{t.questions} questions</span>
                    <span className="ml-auto text-muted">{timeAgo(t.created_at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}

      {data.roles.length === 0 && <Card><p className="text-muted">This person signed up but has not finished onboarding yet.</p></Card>}

      <Card title="Activity">
        {data.roles.length > 1 && (
          <div className="mb-4 flex gap-2">
            {[['', 'Everything'], ['seeker', 'Job seeker'], ['recruiter', 'Recruiter']].map(([v, l]) => (
              <button key={v} type="button" aria-pressed={eventRole === v} onClick={() => setEventRole(v)}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${eventRole === v ? 'bg-ink text-paper' : 'bg-chip text-muted hover:bg-chip-active hover:text-ink'}`}>{l}</button>
            ))}
          </div>
        )}
        {events.length === 0 ? (
          <p className="text-muted">No activity yet.</p>
        ) : (
          <ol className="divide-y divide-line">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <span>{describeEvent(e.kind, e.meta)}</span>
                {e.role && <Pill>{ROLE_LABEL[e.role] ?? e.role}</Pill>}
                <span className="ml-auto text-sm text-muted">{fmtDate(e.created_at)}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  )
}

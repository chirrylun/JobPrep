import { safeUrl } from '../lib/safeUrl'
import { Link } from 'react-router-dom'
import { useCandidateActivity, useCandidateTopics, usePreview } from '../lib/candidates'
import TopicsPanel from './TopicsPanel'
import ActivityPanel from './ActivityPanel'

const resetDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : 'the 1st')

/** The profile a recruiter can open under a candidate. Free plans see a short version. */
export default function CandidateProfile({ id }: { id: string }) {
  const { data, isLoading } = usePreview(id, true)
  const activity = useCandidateActivity(id).data
  const topicData = useCandidateTopics(id).data
  const topics = topicData?.topics
  if (isLoading) return <p className="text-sm text-muted">Loading…</p>
  if (!data) return <p className="text-sm text-muted">This person has hidden their profile.</p>
  const hidden = data.hidden
  const more = hidden ? hidden.experience + hidden.education + hidden.projects + hidden.skills : 0
  return (
    <div className="space-y-4 text-sm">
      {data.headline && <p className="font-semibold">{data.headline}</p>}
      {data.summary && <p className="text-muted">{data.summary}</p>}
      {data.skills && data.skills.length > 0 && (
        <p className="flex flex-wrap gap-1.5">{data.skills.map((s) => <span key={s} className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-semibold">{s}</span>)}</p>
      )}
      {data.full && data.experience?.map((e, i) => <p key={i}><span className="font-semibold">{e.title}</span>{e.company ? ` · ${e.company}` : ''}{e.period ? ` · ${e.period}` : ''}</p>)}
      {data.full && data.projects?.map((p) => <p key={p.title}><span className="font-semibold">{p.title}</span>{p.description ? ` — ${p.description}` : ''}</p>)}
      {data.full && data.links?.map((l, i) => { const url = typeof l === 'string' ? l : l?.url ?? ''; const name = (typeof l === 'string' ? '' : l?.label) || url; const href = safeUrl(url); if (!url) return null; return href ? <a key={i} href={href} target="_blank" rel="noopener noreferrer" className="block truncate underline">{name}</a> : <span key={i} className="block truncate text-muted">{name}</span> })}
      {!data.full && more > 0 && (
        <p className="rounded-xl bg-chip px-3 py-2 font-semibold text-muted">
          {data.capped
            ? <>You have opened all {data.quota?.limit} full CVs for this month. They reset on {resetDate(data.quota?.resets)}. Business has no limit (coming soon).</>
            : <>{more} more detail{more === 1 ? '' : 's'} (experience, projects, all skills) on Pro. <Link to="/app/billing" className="text-ink underline">Upgrade</Link></>}
        </p>
      )}
      {data.full && data.quota && (
        <p className="text-xs text-muted">{data.quota.used} of {data.quota.limit} full CVs opened this month.</p>
      )}
      {topics && topics.length > 0 && <div className="border-t border-line pt-4"><p className="mb-3 text-xs font-bold uppercase tracking-wide text-muted">Strongest and weakest skills</p><TopicsPanel topics={topics} who="This person" /></div>}
      {topicData && !topicData.full && (topicData.count ?? 0) > 0 && (
        <p className="rounded-xl bg-chip px-3 py-2 text-sm font-semibold text-muted">Their strongest and weakest skills are on Pro. <Link to="/app/billing" className="text-ink underline">Upgrade</Link></p>
      )}
      {activity && <div className="border-t border-line pt-4"><ActivityPanel data={activity} who="This person" showTests={false} /></div>}
    </div>
  )
}

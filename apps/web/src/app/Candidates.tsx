import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Card } from './Card'
import Upsell, { FIT_LABEL, LockIcon } from './Upsell'
import { Head } from './filters'
import CandidateProfile from './CandidateProfile'
import BulkEmail from './BulkEmail'
import { BandChip } from '../components/RoleScore'
import { useToast } from '../components/toastContext'
import { LEVEL, TRACK } from '../lib/candidates'
import { MY_JOBS_KEY, PIPELINE_KEY, setApplicationStage, useMyApplicants, useMyJobs } from '../lib/jobs'
import type { PipelineRow, Stage } from '../lib/jobs'

const TABS: { stage: Stage; label: string; empty: string }[] = [
  { stage: 'new', label: 'New', empty: 'No new applicants. Share a job link to get more.' },
  { stage: 'shortlisted', label: 'Shortlisted', empty: 'No one shortlisted yet.' },
  { stage: 'rejected', label: 'Declined', empty: 'No one declined.' },
]
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** Everyone who applied to this recruiter's jobs: New, Shortlisted, Declined. */
export default function Candidates() {
  const qc = useQueryClient()
  const toast = useToast()
  const [stage, setStage] = useState<Stage>('new')
  const [job, setJob] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [composing, setComposing] = useState(false)
  const jobs = useMyJobs().data ?? []
  const { data, isLoading, error } = useMyApplicants(job, stage)
  const counts = data?.counts ?? { new: 0, shortlisted: 0, rejected: 0 }
  const rows = data?.rows ?? []

  const move = async (r: PipelineRow, to: Stage) => {
    setBusy(r.id)
    try {
      await setApplicationStage(r.id, to)
      setPicked((p) => { const n = new Set(p); n.delete(r.id); return n })
      await Promise.all([qc.invalidateQueries({ queryKey: PIPELINE_KEY }), qc.invalidateQueries({ queryKey: MY_JOBS_KEY }), qc.invalidateQueries({ queryKey: ['jobs', 'applicants'] })])
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not update. Try again.') } finally { setBusy(null) }
  }
  const switchTab = (s: Stage) => { setStage(s); setOpen(null); setPicked(new Set()); setComposing(false) }
  const mailable = rows.filter((r) => r.email)
  const chosen = mailable.filter((r) => picked.has(r.id)).map((r) => ({ email: r.email, name: r.name, attempt: r.id }))
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <div className="fade-up space-y-5">
      <Head kicker="Candidates" title="Candidates" text="People who applied to your jobs. Best fit for the job comes first." />

      <div role="tablist" className="flex gap-2 overflow-x-auto">
        {TABS.map((t) => (
          <button key={t.stage} type="button" role="tab" aria-selected={stage === t.stage} onClick={() => switchTab(t.stage)}
            className={`shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold transition ${stage === t.stage ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`}>
            {t.label} <span className={stage === t.stage ? 'text-paper/70' : 'text-muted'}>{counts[t.stage]}</span>
          </button>
        ))}
      </div>

      {jobs.length > 1 && (
        <label className="block">
          <span className="sr-only">Job</span>
          <select value={job} onChange={(e) => { setJob(e.target.value); setOpen(null); setPicked(new Set()) }}
            className="w-full rounded-2xl border border-line bg-white px-4 py-3 font-semibold sm:w-auto">
            <option value="">All jobs</option>
            {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
          </select>
        </label>
      )}

      {isLoading && <p className="text-muted">Loading…</p>}
      {error && <p role="alert" className="font-semibold text-accent">Could not load candidates.</p>}
      {data && rows.length === 0 && (
        <Card><p className="text-lg text-muted">{TABS.find((t) => t.stage === stage)!.empty}</p>
          {jobs.length === 0 && <Link to="/app/jobs/new" className="mt-3 inline-block font-semibold underline">Post your first job</Link>}</Card>
      )}

      {(data?.locked ?? 0) > 0 && (
        <Upsell
          title={`${data!.locked} ${data!.locked === 1 ? 'applicant is' : 'applicants are'} waiting for you`}
          text={`The free plan opens the first ${data!.limit} people to apply to each job. ${(() => { const n = rows.filter((r) => r.locked && r.fit === 'strong').length; return n > 0 ? `${n} on this tab ${n === 1 ? 'is a strong match' : 'are strong matches'}. ` : '' })()}Pro opens everyone, so no one who applied goes unanswered.`}
        />
      )}

      {mailable.length > 0 && stage === 'shortlisted' && (
        <button type="button" className="text-sm font-semibold underline" onClick={() => setPicked(picked.size === mailable.length ? new Set() : new Set(mailable.map((r) => r.id)))}>
          {picked.size === mailable.length ? 'Clear selection' : `Select all ${mailable.length} with an email`}
        </button>
      )}

      <ol className="space-y-3">
        {rows.map((r) => {
          const meta = [r.level && LEVEL[r.level], r.track && TRACK[r.track]].filter(Boolean).join(' ')
          if (r.locked) return (
            <li key={r.id} className="rounded-3xl border border-dashed border-line bg-white/60 p-5">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-extrabold text-muted">
                    <LockIcon /><span>{r.name}</span>
                    {r.fit && <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${r.fit === 'strong' ? 'bg-leaf-soft text-leaf' : 'bg-chip text-muted'}`}>{FIT_LABEL[r.fit]}</span>}
                  </p>
                  <p className="text-sm text-muted">Applied to {r.job_title} · {day(r.created_at)}</p>
                  {meta && <p className="text-sm text-muted">{meta}</p>}
                  {r.skills.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5">{r.skills.slice(0, 3).map((s) => <li key={s} className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-semibold text-muted">{s}</li>)}</ul>}
                </div>
                <Link to="/app/billing" className="shrink-0 rounded-full border border-ink px-5 py-2 text-sm font-semibold hover:bg-ink hover:text-paper">Open with Pro</Link>
              </div>
            </li>
          )
          return (
            <li key={r.id} className={`rounded-3xl border bg-white p-5 ${picked.has(r.id) ? 'border-ink' : 'border-line'}`}>
              <div className="flex items-start gap-3">
                {stage === 'shortlisted' && (
                  <input type="checkbox" aria-label={r.email ? `Select ${r.name}` : `${r.name} has no email`} disabled={!r.email} className="mt-1.5 h-4 w-4 shrink-0 accent-ink disabled:opacity-30"
                    checked={picked.has(r.id)} onChange={() => toggle(r.id)} />
                )}
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-extrabold">
                    <span className="break-words">{r.name}</span>
                    {r.fit && <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${r.fit === 'strong' ? 'bg-leaf-soft text-leaf' : 'bg-chip text-muted'}`}>{r.fit === 'strong' ? 'Strong match' : r.fit === 'good' ? 'Good match' : 'Partial match'}</span>}
                    {r.result && <BandChip band={r.result.band} />}
                  </p>
                  <p className="text-sm text-muted">Applied to {r.job_title} · {day(r.created_at)}</p>
                  {(meta || r.place) && <p className="text-sm text-muted">{[meta, r.place].filter(Boolean).join(' · ')}</p>}
                  {r.skills.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-1.5">{r.skills.slice(0, 3).map((s) => <li key={s} className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-semibold">{s}</li>)}</ul>
                  )}
                  {r.has_cv && <p className="mt-1 text-sm text-muted">CV added</p>}
                  {r.note && <p className="mt-2 line-clamp-2 text-sm">{r.note}</p>}
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    {r.email && <a href={`mailto:${r.email}`} className="break-all underline">{r.email}</a>}
                    {r.phone && <a href={`tel:${r.phone}`} className="underline">{r.phone}</a>}
                    {r.link && <a href={/^https?:/i.test(r.link) ? r.link : `https://${r.link}`} target="_blank" rel="noreferrer" className="break-all underline">{r.link}</a>}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                {stage === 'new' && <button type="button" disabled={busy === r.id} onClick={() => move(r, 'shortlisted')} className="rounded-full bg-ink px-5 py-2 text-sm font-semibold text-paper disabled:opacity-50">Shortlist</button>}
                {stage === 'new' && <button type="button" disabled={busy === r.id} onClick={() => move(r, 'rejected')} className="rounded-full border border-line px-5 py-2 text-sm font-semibold hover:border-ink disabled:opacity-50">Decline</button>}
                {stage === 'shortlisted' && <button type="button" disabled={busy === r.id} onClick={() => move(r, 'rejected')} className="rounded-full border border-line px-5 py-2 text-sm font-semibold hover:border-ink disabled:opacity-50">Decline</button>}
                {stage !== 'new' && <button type="button" disabled={busy === r.id} onClick={() => move(r, 'new')} className="rounded-full border border-line px-5 py-2 text-sm font-semibold hover:border-ink disabled:opacity-50">Move back to new</button>}
                {r.profile && (
                  <button type="button" aria-expanded={open === r.id} className="ml-auto text-sm font-semibold underline" onClick={() => setOpen(open === r.id ? null : r.id)}>
                    {open === r.id ? 'Hide profile' : 'View profile'}
                  </button>
                )}
              </div>
              {open === r.id && r.profile && <div className="mt-3"><CandidateProfile id={r.profile} /></div>}
            </li>
          )
        })}
      </ol>

      {chosen.length > 0 && (
        <div className="sticky bottom-24 z-10 mx-auto flex w-fit max-w-full items-center gap-3 rounded-full bg-ink py-2 pl-5 pr-2 text-paper shadow-lg md:bottom-4">
          <span className="text-sm font-semibold">{chosen.length} selected</span>
          <button type="button" onClick={() => setPicked(new Set())} className="text-sm text-paper/70 underline hover:text-paper">Clear</button>
          <button type="button" onClick={() => setComposing(true)} className="rounded-full bg-paper px-5 py-2 text-sm font-semibold text-ink hover:opacity-90">Email them</button>
        </div>
      )}
      {composing && chosen.length > 0 && (
        <BulkEmail recipients={chosen} subject="" onClose={() => setComposing(false)}
          onRemove={(email) => { const r = mailable.find((x) => x.email === email); if (r) toggle(r.id); if (chosen.length === 1) setComposing(false) }} />
      )}
    </div>
  )
}

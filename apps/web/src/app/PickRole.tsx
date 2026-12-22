import { useState } from 'react'
import { Button } from '../components/Button'
import { Choice } from '../admin/ui'
import { Card } from './Card'
import { Chip } from './filters'
import { requestRole, useRolePreview } from '../lib/tests'
import type { RolePack } from '../lib/tests'

const field = 'w-full rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink'

/** The role a recruiter chose and how long applicants get. */
export type RolePick = { slug: string; minutes: number }

/** Choose the role. Search, filter by area, then set the time limit. The test for the role is attached when the job is saved. */
export function RoleChooser({ packs, loading, pick, onPick, suggested }: {
  packs: RolePack[]; loading: boolean; pick: RolePick | null; onPick: (p: RolePick | null) => void; suggested?: string | null
}) {
  const [q, setQ] = useState('')
  const [area, setArea] = useState('')
  const areas = [...new Set(packs.map((p) => p.area))]
  const shown = packs
    .filter((p) => (!area || p.area === area) && p.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(b.slug === suggested) - Number(a.slug === suggested))
  const chosen = packs.find((p) => p.slug === pick?.slug)
  return (
    <div className="space-y-4">
      {packs.length > 6 && (
        <div className="space-y-3">
          <input aria-label="Search roles" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for a role, like Sales Lead" className={field} />
          {areas.length > 1 && (
            <div role="group" aria-label="Type of role" className="flex flex-wrap gap-2">
              <Chip on={area === ''} onClick={() => setArea('')}>All roles</Chip>
              {areas.map((a) => <Chip key={a} on={area === a} onClick={() => setArea(a)}>{a}</Chip>)}
            </div>
          )}
        </div>
      )}
      {loading && <p className="text-muted">Loading…</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {shown.map((p) => (
          <Choice key={p.slug} selected={pick?.slug === p.slug} onClick={() => onPick({ slug: p.slug, minutes: p.minutes })} title={p.name}
            hint={p.slug === suggested ? 'Matches your job title' : p.area} />
        ))}
      </div>
      {!loading && shown.length === 0 && <p className="text-muted">{q ? `No role matches "${q}".` : 'No role tests are ready yet.'} Tell us the role below and we will add it.</p>}
      {chosen && pick && <TimeAndChecks pack={chosen} minutes={pick.minutes} onMinutes={(m) => onPick({ slug: chosen.slug, minutes: m })} />}
      <RoleRequest initial={!loading && shown.length === 0 ? q.trim() : ''} />
    </div>
  )
}

function TimeAndChecks({ pack, minutes, onMinutes }: { pack: RolePack; minutes: number; onMinutes: (m: number) => void }) {
  const preview = useRolePreview(pack.slug, { minutes })
  const p = preview.data
  const lo = pack.min_minutes, hi = pack.max_minutes
  const choices = [...new Set([lo, 10, 15, 20, 30, 45, 60, hi, pack.minutes].filter((m) => m >= lo && m <= hi))].sort((a, b) => a - b)
  return (
    <Card>
      <p className="font-semibold">How long should applicants get?</p>
      <div role="group" aria-label="Time limit" className="mt-3 flex flex-wrap gap-2">
        {choices.map((m) => (
          <button key={m} type="button" aria-pressed={m === minutes} onClick={() => onMinutes(m)}
            className={`rounded-full px-4 py-2 font-semibold transition ${m === minutes ? 'bg-ink text-paper' : 'bg-chip hover:bg-line'}`}>{m} min</button>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted">Applicants do real tasks from the job. A longer limit means a fuller picture.</p>
      {p && p.checks.length > 0 && <>
        <p className="mt-4 text-sm font-semibold text-muted">What it checks</p>
        <p className="mt-1 flex flex-wrap gap-2">{p.checks.map((c) => <span key={c} className="rounded-full bg-chip px-3 py-1 text-sm">{c}</span>)}</p>
      </>}
    </Card>
  )
}

/** "Not here? Tell us the role." Kept as a request for our team. */
export function RoleRequest({ initial = '' }: { initial?: string }) {
  const [ask, setAsk] = useState(initial)
  const [sent, setSent] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function tell() {
    setErr(''); setBusy(true)
    try { await requestRole(ask); setSent(ask.trim()) } catch (e) { setErr(e instanceof Error && e.message !== 'Something went wrong. Please try again.' ? e.message : 'We could not send that. Please check the role and try again.') }
    setBusy(false)
  }
  return (
    <details className="rounded-2xl border border-line bg-white p-4" open={Boolean(initial)}>
      <summary className="cursor-pointer font-semibold">Can't find your role?</summary>
      {sent ? (
        <div role="status" className="mt-3 rounded-2xl bg-leaf-soft p-4">
          <p className="font-semibold text-leaf">We have your request for "{sent}".</p>
          <p className="mt-1 text-sm">A member of our team will reach out to you within 24 hours, and we will tell you in your inbox when it is done.</p>
        </div>
      ) : (
        <div className="mt-3">
          <p className="mb-2 text-sm text-muted">Tell us the role and we will build the test for it. You can post your job now and add the test when it is ready.</p>
          <div className="flex flex-wrap gap-2">
            <input aria-label="Your role" value={ask} maxLength={80} onChange={(e) => setAsk(e.target.value)} placeholder="Type the role, for example Fleet Manager" className={`${field} min-w-0 flex-1`} />
            <Button type="button" disabled={ask.trim().length < 2 || busy} onClick={() => void tell()}>{busy ? 'Sending…' : 'Tell us'}</Button>
          </div>
        </div>
      )}
      {err && <p role="alert" className="mt-2 font-semibold text-accent">{err}</p>}
    </details>
  )
}

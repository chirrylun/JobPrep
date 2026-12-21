import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { Choice } from '../admin/ui'
import { Card } from './Card'
import LimitNotice from './LimitNotice'
import { Chip } from './filters'
import { afterTestMade, inJobFlow } from '../lib/jobs'
import { LAUNCHED_KEY, TestError, createTestFromPack, requestRole, useRolePreview } from '../lib/tests'
import type { RolePack } from '../lib/tests'
import type { RoleOption } from './roleOptions'

const field = 'w-full rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink'

/** Step one: find the role. Search and group filter, then a plain list of roles. */
export function RoleGrid({ options, onPick, onBuild }: { options: RoleOption[]; onPick: (key: string) => void; onBuild: () => void }) {
  const [q, setQ] = useState('')
  const [area, setArea] = useState('')
  const areas = [...new Set(options.map((o) => o.area))]
  const shown = options.filter((o) => (!area || o.area === area) && o.name.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <input aria-label="Search roles" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for a role, like Sales Lead" className={field} />
        <div role="group" aria-label="Type of role" className="flex flex-wrap gap-2">
          <Chip on={area === ''} onClick={() => setArea('')}>All roles</Chip>
          {areas.map((a) => <Chip key={a} on={area === a} onClick={() => setArea(a)}>{a}</Chip>)}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {shown.map((o) => <Choice key={o.key} selected={false} onClick={() => onPick(o.key)} title={o.name} hint={`${o.area} · ${o.hint}`} />)}
        <Choice selected={false} onClick={onBuild} title="Another role" hint="Write your own questions or pick topics" />
      </div>
      {shown.length === 0 && <p className="text-muted">No role matches "{q}". Tell us below and we will add it, or build your own test.</p>}
      <RoleRequest initial={shown.length === 0 ? q.trim() : ''} />
    </div>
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
          <p className="mb-2 text-sm text-muted">Tell us the role and we will build a ready-made test for it.</p>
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

/** Step two for a ready-made role test: what applicants must have, what we check, then use it. */
export function RoleDetails({ pack, onBuild }: { pack: RolePack; onBuild: () => void }) {
  const preview = useRolePreview(pack.slug, {})
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function use() {
    setBusy(true); setError('')
    try {
      const r = await createTestFromPack(pack.slug, {})
      await qc.invalidateQueries({ queryKey: LAUNCHED_KEY })
      navigate(inJobFlow() ? afterTestMade(r.id) : `/app/tests/${r.id}`, { state: { created: true } })
    } catch (e) { setError(e instanceof TestError ? e.message : 'Could not create the test.'); setBusy(false) }
  }
  const p = preview.data
  return (
    <div className="space-y-4">
      {error === 'FREE_LIMIT' || error === 'PRO_LIMIT' ? <LimitNotice error={error} /> : error ? <p role="alert" className="font-semibold text-accent">{error}</p> : null}
      <Card>
        <h2 className="text-2xl font-extrabold">{pack.name}</h2>
        <p className="mt-1 text-muted">Applicants confirm their experience and answer real scenarios. You see them ranked, with their strengths and gaps.</p>
        {p ? (
          <>
            {p.musts.length > 0 && <>
              <p className="mt-4 text-sm font-semibold text-muted">Applicants must have</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">{p.musts.map((m) => <li key={m}>{m}</li>)}</ul>
            </>}
            <p className="mt-4 text-sm font-semibold text-muted">What it checks</p>
            <p className="mt-1 flex flex-wrap gap-2">{p.checks.map((c) => <span key={c} className="rounded-full bg-chip px-3 py-1 text-sm">{c}</span>)}</p>
          </>
        ) : <p className="mt-4 text-muted">Loading…</p>}
        <div className="mt-5"><Button type="button" disabled={busy || !p} onClick={() => void use()}>{busy ? 'Creating…' : 'Use this test'}</Button></div>
      </Card>
      <button type="button" className="font-semibold underline" onClick={onBuild}>Build my own test instead</button>
    </div>
  )
}

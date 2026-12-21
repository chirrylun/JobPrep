import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { Card } from '../app/Card'
import { ROLE_REQUESTS_KEY, fetchRoleRequests, finishRoleRequest } from '../lib/admin'
import { Pill } from './ui'
import { timeAgo } from './format'

/** Roles recruiters asked us to build a ready-made test for. We reach out within 24 hours, then mark it done. */
export default function RoleRequestsPage() {
  const qc = useQueryClient()
  const list = useQuery({ queryKey: ROLE_REQUESTS_KEY, queryFn: fetchRoleRequests, refetchInterval: 60_000 })
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  async function done(id: string) {
    setBusy(id); setError('')
    try { await finishRoleRequest(id); await qc.invalidateQueries({ queryKey: ROLE_REQUESTS_KEY }) }
    catch { setError('Could not update that request.') }
    setBusy('')
  }
  const open = list.data?.filter((r) => r.status === 'open').length ?? 0
  return (
    <div className="fade-up space-y-5">
      <div>
        <h1 className="text-4xl leading-[1.05]">Role requests</h1>
        <p className="mt-2 text-lg text-muted">Roles recruiters could not find. Each one was promised a reply within 24 hours. Marking one done sends the recruiter a message in their inbox.</p>
      </div>
      {list.isLoading && <p className="text-muted">Loading…</p>}
      {list.error && <p role="alert" className="font-semibold text-accent">Could not load requests.</p>}
      {error && <p role="alert" className="font-semibold text-accent">{error}</p>}
      {list.data && list.data.length === 0 && <Card><p className="text-muted">No requests yet.</p></Card>}
      {list.data && list.data.length > 0 && <p className="text-sm font-semibold text-muted">{open} waiting</p>}
      <ul className="space-y-3">
        {list.data?.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-3xl border border-line bg-white p-5">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold">{r.role} <Pill tone={r.status === 'open' ? 'warn' : 'good'}>{r.status === 'open' ? 'Waiting' : 'Done'}</Pill></p>
              <p className="mt-1 text-sm text-muted">
                <Link to={`/admin/users/${r.user_id}`} className="underline">{r.email || 'recruiter'}</Link> · asked {timeAgo(r.created_at)}{r.done_at && ` · done ${timeAgo(r.done_at)}`}
              </p>
            </div>
            {r.status === 'open' && <Button type="button" variant="ghost" disabled={busy === r.id} onClick={() => void done(r.id)}>{busy === r.id ? 'Saving…' : 'Mark as done'}</Button>}
          </li>
        ))}
      </ul>
    </div>
  )
}

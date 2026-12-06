import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { Card } from '../app/Card'
import { SHARES_KEY, SHARE_STATS_KEY, USER_PAGE, fetchShares, fetchShareStats } from '../lib/admin'
import { Pill, Stat } from './ui'
import { timeAgo } from './format'

const CHANNEL: Record<string, string> = { native: 'Phone share', copy: 'Link copied', whatsapp: 'WhatsApp', x: 'X', linkedin: 'LinkedIn', image: 'Image saved' }
const pct = (a: number, b: number) => (b === 0 ? '0%' : `${Math.round((100 * a) / b)}%`)

/** Who shared a result or challenged a friend, and what came of it. */
export default function SharesPage() {
  const [page, setPage] = useState(0)
  const stats = useQuery({ queryKey: SHARE_STATS_KEY, queryFn: fetchShareStats, refetchInterval: 60_000 })
  const list = useQuery({ queryKey: [...SHARES_KEY, page], queryFn: () => fetchShares(page), placeholderData: (p) => p })
  const s = stats.data
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / USER_PAGE)) : 1
  return (
    <div className="fade-up space-y-5">
      <div>
        <h1 className="text-4xl leading-[1.05]">Shares</h1>
        <p className="mt-2 text-lg text-muted">Results people shared and challenges they sent, and who took them up.</p>
      </div>

      {s && (
        <Card title="Overview">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <Stat label="Shares made" value={s.shares} hint={`${s.shares_7d} in the last 7 days`} />
            <Stat label="Challenges" value={s.challenges} hint={`${s.results} plain result shares`} />
            <Stat label="Sent out" value={s.sent} hint="link copied or posted" />
            <Stat label="Took a challenge" value={s.plays} hint={`${s.finished} finished · ${s.beaten} beat the score`} />
            <Stat label="Came as guests" value={s.plays_guests} hint="no account when they started" />
            <Stat label="Then signed up" value={s.signed_up} hint={`${pct(s.signed_up, s.plays_guests)} of those guests`} />
          </div>
          {Object.keys(s.channels).length > 0 && (
            <p className="mt-4 flex flex-wrap gap-2 text-sm">
              {Object.entries(s.channels).sort((a, b) => b[1] - a[1]).map(([k, n]) => <Pill key={k}>{CHANNEL[k] ?? k} · {n}</Pill>)}
            </p>
          )}
        </Card>
      )}

      {list.isLoading && <p className="text-muted">Loading…</p>}
      {list.error && <p role="alert" className="font-semibold text-accent">Could not load shares.</p>}
      {list.data && list.data.rows.length === 0 && <Card><p className="text-muted">Nothing shared yet.</p></Card>}

      <ul className={`space-y-3 ${list.isFetching ? 'opacity-60' : ''}`}>
        {list.data?.rows.map((r) => (
          <li key={r.code} className="rounded-3xl border border-line bg-white p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{r.name || 'No name'}</span>
              <span className="text-sm text-muted">{r.sharer_guest ? 'Guest' : <Link to={`/admin/users/${r.user_id}`} className="underline">{r.sharer}</Link>}</span>
              <Pill>{r.mode === 'real' ? 'Recruiter test' : 'Practise'}</Pill>
              <span className="ml-auto text-sm text-muted">{timeAgo(r.created_at)}</span>
            </div>
            <p className="mt-1 text-sm text-muted">“{r.title}” · {r.percent}%</p>
            <p className="mt-1 text-sm">
              {r.challenged} challenge{r.challenged === 1 ? '' : 's'} · {r.shown} result share{r.shown === 1 ? '' : 's'} · sent {r.sent} time{r.sent === 1 ? '' : 's'}
              {' · '}<b>{r.plays}</b> took it{r.beaten > 0 ? `, ${r.beaten} beat the score` : ''}
            </p>
          </li>
        ))}
      </ul>

      {list.data && list.data.total > USER_PAGE && (
        <div className="flex items-center gap-3">
          <Button variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="text-sm text-muted">Page {page + 1} of {pages}</span>
          <Button variant="ghost" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </div>
  )
}

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { Card } from '../app/Card'
import { USERS_KEY, USER_PAGE, fetchUsers } from '../lib/admin'
import { Pill } from './ui'
import { input } from './consts'
import { ROLE_LABEL, timeAgo } from './format'

export default function UsersPage() {
  const [text, setText] = useState('')
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [plan, setPlan] = useState('')
  const [page, setPage] = useState(0)
  const { data, isLoading, error, isFetching } = useQuery({
    queryKey: [...USERS_KEY, search, role, plan, page],
    queryFn: () => fetchUsers(search, role, plan, page),
    placeholderData: (prev) => prev,
  })
  const pages = data ? Math.max(1, Math.ceil(data.total / USER_PAGE)) : 1

  return (
    <div className="fade-up space-y-5">
      <div>
        <h1 className="text-4xl leading-[1.05]">Users</h1>
        <p className="mt-2 text-lg text-muted">{data ? `${data.total} ${data.total === 1 ? 'person' : 'people'}` : 'Everyone who has signed up.'}</p>
      </div>

      <form className="flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); setPage(0); setSearch(text.trim()) }}>
        <input className={`${input} !w-72 max-w-full`} type="search" placeholder="Search by email" aria-label="Search by email" value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Role" className={`${input} !w-auto`} value={role} onChange={(e) => { setPage(0); setRole(e.target.value) }}>
          <option value="">All roles</option><option value="seeker">Job seekers</option><option value="recruiter">Recruiters</option>
        </select>
        <select aria-label="Subscription" className={`${input} !w-auto`} value={plan} onChange={(e) => { setPage(0); setPlan(e.target.value) }}>
          <option value="">All plans</option><option value="paid">Paid</option><option value="trial">On a trial</option>
          <option value="free">Free, never subscribed</option><option value="ended">Subscription ended</option>
        </select>
        <Button type="submit" variant="ghost">Search</Button>
      </form>

      {isLoading && <p className="text-muted">Loading…</p>}
      {error && <p role="alert" className="font-semibold text-accent">Could not load users.</p>}
      {data && data.rows.length === 0 && <Card><p className="text-muted">No one matches that.</p></Card>}

      <ul className={`space-y-3 ${isFetching ? 'opacity-60' : ''}`}>
        {data?.rows.map((u) => (
          <li key={u.id}>
            <Link to={`/admin/users/${u.id}`} className="block rounded-3xl border border-line bg-white p-5 transition hover:border-ink">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{u.email ?? 'No email'}</span>
                {u.roles.length === 0 && <Pill tone="warn">Not onboarded</Pill>}
                {u.roles.map((r) => <Pill key={r}>{ROLE_LABEL[r] ?? r}</Pill>)}
                {u.plan === 'paid' && <Pill tone="good">Paid</Pill>}
                {u.plan === 'trial' && <Pill>Trial</Pill>}
                {u.plan === 'ended' && <Pill tone="warn">Subscription ended</Pill>}
                {u.visible && <Pill tone="good">Visible</Pill>}
                <span className="ml-auto text-sm text-muted">Last seen {timeAgo(u.last_sign_in_at)}</span>
              </div>
              <p className="mt-2 text-sm text-muted">
                Joined {timeAgo(u.created_at)} · {u.providers.join(', ') || 'email'}
                {u.has_cv ? ' · CV approved' : ''}{u.portfolio ? ` · ${u.portfolio} project${u.portfolio === 1 ? '' : 's'}` : ''}{u.tests ? ` · ${u.tests} test${u.tests === 1 ? '' : 's'}` : ''}
              </p>
            </Link>
          </li>
        ))}
      </ul>

      {data && data.total > USER_PAGE && (
        <div className="flex items-center gap-3">
          <Button variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="text-sm text-muted">Page {page + 1} of {pages}</span>
          <Button variant="ghost" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </div>
  )
}

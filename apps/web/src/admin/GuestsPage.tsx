import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'
import { Card } from '../app/Card'
import { CONVERSION_KEY, GUESTS_KEY, USER_PAGE, cleanupGuests, fetchGuestActivity, fetchGuests } from '../lib/admin'
import { Pill } from './ui'
import Conversion from './Conversion'
import { input } from './consts'
import { fmtDate, timeAgo } from './format'

function GuestHistory({ id }: { id: string }) {
  const { data, isLoading, error } = useQuery({ queryKey: ['admin', 'guest-activity', id], queryFn: () => fetchGuestActivity(id) })
  if (isLoading) return <p className="mt-3 text-sm text-muted">Loading…</p>
  if (error) return <p role="alert" className="mt-3 text-sm font-semibold text-accent">Could not load their tests.</p>
  if (!data?.length) return <p className="mt-3 text-sm text-muted">No tests listed here. If they signed up, their results moved to their account.</p>
  return (
    <ul className="mt-3 divide-y divide-line rounded-2xl border border-line">
      {data.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
          <span className="font-semibold">{a.title}</span>
          <Pill>{a.mode === 'real' ? 'Recruiter test' : 'Practise'}</Pill>
          {a.sent_by && <span className="text-muted">from {a.sent_by}</span>}
          <span className="ml-auto text-muted">
            {a.status === 'in_progress' ? 'In progress' : a.percent === null ? 'Marking' : `${a.percent}%${a.passed ? ' · passed' : ''}`} · {fmtDate(a.submitted_at ?? a.started_at)}
          </span>
        </li>
      ))}
    </ul>
  )
}

const STATES: [string, string][] = [['all', 'Everyone'], ['open', 'Not signed up'], ['free', 'On free'], ['paid', 'Paying']]

export default function GuestsPage() {
  const qc = useQueryClient()
  const [text, setText] = useState('')
  const [search, setSearch] = useState('')
  const [state, setState] = useState('all')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const { data, isLoading, error, isFetching } = useQuery({
    queryKey: [...GUESTS_KEY, search, state, page],
    queryFn: () => fetchGuests(search, state, page),
    placeholderData: (prev) => prev,
  })
  const clean = useMutation({
    mutationFn: cleanupGuests,
    onSuccess: () => { void qc.invalidateQueries({ queryKey: GUESTS_KEY }); void qc.invalidateQueries({ queryKey: CONVERSION_KEY }) },
  })
  const pages = data ? Math.max(1, Math.ceil(data.total / USER_PAGE)) : 1

  return (
    <div className="fade-up space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl leading-[1.05]">Guests</h1>
          <p className="mt-2 text-lg text-muted">People who took a test without an account. Their details are kept here for good.</p>
        </div>
        <Button variant="ghost" disabled={clean.isPending} onClick={() => clean.mutate()}>{clean.isPending ? 'Cleaning…' : 'Clean up now'}</Button>
      </div>
      {clean.isSuccess && <p role="status" className="text-sm font-semibold text-leaf">Removed {clean.data} unused guest account{clean.data === 1 ? '' : 's'}. Guests with a finished test stay so recruiters keep their results.</p>}
      {clean.isError && <p role="alert" className="text-sm font-semibold text-accent">Could not clean up.</p>}

      <Conversion />

      <form className="flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); setPage(0); setSearch(text.trim()) }}>
        <input className={`${input} !w-72 max-w-full`} type="search" placeholder="Search by name or email" aria-label="Search guests" value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Status" className={`${input} !w-auto`} value={state} onChange={(e) => { setPage(0); setState(e.target.value) }}>
          {STATES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <Button type="submit" variant="ghost">Search</Button>
      </form>

      {isLoading && <p className="text-muted">Loading…</p>}
      {error && <p role="alert" className="font-semibold text-accent">Could not load guests.</p>}
      {data && data.rows.length === 0 && <Card><p className="text-muted">No guests yet.</p></Card>}

      <ul className={`space-y-3 ${isFetching ? 'opacity-60' : ''}`}>
        {data?.rows.map((g) => (
          <li key={g.guest_id} className="rounded-3xl border border-line bg-white p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{g.name || 'No name'}</span>
              {g.state === 'open' && <Pill>Not signed up</Pill>}
              {g.state === 'free' && <Pill tone="good">Signed up · free</Pill>}
              {g.state === 'paid' && <Pill tone="good">Signed up · paying</Pill>}
              {g.cleaned_at && <Pill>Account cleaned</Pill>}
              <span className="ml-auto text-sm text-muted">Last seen {timeAgo(g.last_seen)}</span>
            </div>
            <p className="mt-1 text-sm text-muted">{g.email ? <a className="underline" href={`mailto:${g.email}`}>{g.email}</a> : 'No email given'}</p>
            <p className="mt-1 text-sm text-muted">
              {g.tests} test{g.tests === 1 ? '' : 's'} finished{g.best_percent !== null ? ` · best ${g.best_percent}%` : ''}{g.last_test ? ` · latest “${g.last_test}”` : ''}
              {g.account_id && <> · now <Link to={`/admin/users/${g.account_id}`} className="underline">{g.account_email ?? 'an account'}</Link></>}
            </p>
            <button type="button" aria-expanded={open === g.guest_id} onClick={() => setOpen(open === g.guest_id ? null : g.guest_id)}
              className="mt-2 text-sm font-semibold underline underline-offset-2">{open === g.guest_id ? 'Hide their tests' : 'Show their tests'}</button>
            {open === g.guest_id && <GuestHistory id={g.guest_id} />}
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

import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useAccount } from '../lib/useAccount'
import { Card, Kicker } from './Card'
import {
  LAUNCHED_KEY, launchTest, rpc, slugFrom, startPractice, TestError, useAvailableTests, useLaunchedTests, useMyAttempts,
} from '../lib/tests'
import type { AvailableTest, TestResults } from '../lib/tests'

const LEVEL: Record<string, string> = { entry: 'Entry', junior: 'Junior', mid: 'Mid-level', senior: 'Senior', lead: 'Lead' }
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const Head = ({ kicker, title, text }: { kicker: string; title: string; text?: string }) => (
  <div><Kicker>{kicker}</Kicker><h1 className="mt-2 text-4xl sm:text-5xl">{title}</h1>{text && <p className="mt-2 max-w-xl text-lg text-muted">{text}</p>}</div>
)
const chip = 'rounded-full bg-chip px-3 py-1 text-xs font-bold uppercase tracking-wide'

/** Seekers: practice tests from the admin. */
export function PractisePage() {
  const account = useAccount()
  const navigate = useNavigate()
  const { data, isLoading } = useAvailableTests()
  const attempts = useMyAttempts().data ?? []
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const track = account?.roles.seeker?.answers.track
  const mine = (Array.isArray(track) ? track[0] : track) ?? ''
  const list = (data ?? []).filter((t) => t.mode === 'practice').sort((a, b) => Number(b.track === mine) - Number(a.track === mine))

  async function go(id: string) {
    setBusy(id); setError('')
    try { navigate(`/app/take/${await startPractice(id)}`) } catch (e) { setError(e instanceof TestError ? e.message : 'Could not start.'); setBusy('') }
  }

  return (
    <div className="space-y-6 fade-up">
      <Head kicker="Practise" title="Practise tests" text="Real questions, a score, and the reason behind every answer." />
      {error && <p role="alert" className="font-semibold text-accent">{error}</p>}
      {isLoading && <p className="text-muted">Loading…</p>}
      {!isLoading && list.length === 0 && <Card><p className="text-lg text-muted">No practice tests yet. New ones are on the way.</p></Card>}
      <ul className="grid gap-4 md:grid-cols-2">
        {list.map((t) => {
          const resume = attempts.find((a) => a.status === 'in_progress' && a.title === t.name)
          return (
            <li key={t.id} className="flex flex-col rounded-3xl border border-line bg-white p-6">
              <div className="flex flex-wrap gap-2"><span className={chip}>{t.track}</span><span className={chip}>{LEVEL[t.level] ?? t.level}</span></div>
              <h2 className="mt-4 text-2xl font-extrabold leading-tight">{t.name}</h2>
              {t.description && <p className="mt-2 flex-1 text-muted">{t.description}</p>}
              <p className="mt-4 text-sm text-muted">{t.questions} questions · {t.duration_minutes ? `${t.duration_minutes} min` : 'no time limit'}</p>
              <Button className="mt-4 w-full" disabled={!t.ready || busy === t.id} onClick={() => void go(t.id)}>
                {!t.ready ? 'Coming soon' : busy === t.id ? 'Starting…' : resume ? 'Continue' : 'Start'}
              </Button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function AttemptList() {
  const { data, isLoading } = useMyAttempts()
  if (isLoading) return <p className="text-muted">Loading…</p>
  if (!data?.length) return <Card><p className="text-lg text-muted">No tests taken yet. <Link to="/app/practise" className="font-semibold text-ink underline">Try a practice test</Link></p></Card>
  return (
    <ul className="space-y-3">
      {data.map((a) => (
        <li key={a.id}>
          <Link to={`/app/take/${a.id}`} className="flex items-center gap-4 rounded-3xl border border-line bg-white p-5 transition hover:bg-chip">
            <div className="min-w-0 flex-1"><p className="truncate font-semibold">{a.title}</p><p className="text-sm text-muted">{a.mode === 'real' ? 'From a recruiter' : 'Practice'} · {when(a.submitted_at ?? a.started_at)}</p></div>
            <span className="text-xl font-extrabold">{a.status === 'in_progress' ? 'Continue' : `${a.percent ?? 0}%`}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export function ProgressPage() {
  const { data } = useMyAttempts()
  const done = (data ?? []).filter((a) => a.status !== 'in_progress' && a.percent !== null)
  const avg = done.length ? Math.round(done.reduce((s, a) => s + (a.percent ?? 0), 0) / done.length) : null
  return (
    <div className="space-y-6 fade-up">
      <Head kicker="Progress" title="Your progress" />
      {avg !== null && <Card title="Average score"><p className="text-4xl font-extrabold">{avg}%</p><p className="mt-1 text-muted">across {done.length} test{done.length > 1 ? 's' : ''}</p></Card>}
      <AttemptList />
    </div>
  )
}

/** Seekers open Tests to take one a recruiter sent. Recruiters manage theirs. */
export function MyTestsPage() {
  const account = useAccount()
  if (!account) return null
  return account.active === 'recruiter' ? <RecruiterTests /> : <SeekerTests />
}

function SeekerTests() {
  const navigate = useNavigate()
  const [link, setLink] = useState('')
  return (
    <div className="space-y-6 fade-up">
      <Head kicker="Tests" title="Tests" text="Got a test link from a recruiter? Paste it here." />
      <form className="flex gap-3" onSubmit={(e) => { e.preventDefault(); if (link.trim()) navigate(`/app/t/${slugFrom(link)}`) }}>
        <input aria-label="Test link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a test link"
          className="min-w-0 flex-1 rounded-2xl border border-line bg-white px-4 py-3 outline-none focus:border-ink" />
        <Button type="submit" disabled={!link.trim()}>Open</Button>
      </form>
      <AttemptList />
    </div>
  )
}

const linkFor = (slug: string) => `${window.location.origin}/app/t/${slug}`

function RecruiterTests() {
  const { data, isLoading } = useLaunchedTests()
  const [copied, setCopied] = useState('')
  async function copy(slug: string) { await navigator.clipboard?.writeText(linkFor(slug)).catch(() => undefined); setCopied(slug); setTimeout(() => setCopied(''), 1800) }
  return (
    <div className="space-y-6 fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Head kicker="Tests" title="Your tests" text="Send the link to candidates. Their scores show up here." />
        <Link to="/app/tests/new" className="rounded-full bg-ink px-6 py-3 font-semibold text-paper">Create a test</Link>
      </div>
      {isLoading && <p className="text-muted">Loading…</p>}
      {data?.length === 0 && <Card><p className="text-lg text-muted">No tests yet. Pick one of ours and send the link to candidates.</p></Card>}
      <ul className="space-y-3">
        {data?.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-4 rounded-3xl border border-line bg-white p-5">
            <Link to={`/app/tests/${t.id}`} className="min-w-0 flex-1">
              <p className="truncate text-lg font-extrabold">{t.title}</p>
              <p className="text-sm text-muted">{t.taken} taken{t.average !== null ? ` · average ${t.average}%` : ''} · {when(t.created_at)}</p>
            </Link>
            <Button variant="ghost" onClick={() => void copy(t.slug)}>{copied === t.slug ? 'Copied' : 'Copy link'}</Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function NewTestPage() {
  const account = useAccount()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data, isLoading } = useAvailableTests()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  if (account && account.active !== 'recruiter') return <Navigate to="/app/tests" replace />
  const list = (data ?? []).filter((t) => t.mode === 'real')

  async function go(t: AvailableTest) {
    setBusy(t.id); setError('')
    try {
      const r = await launchTest(t.id, t.name)
      await queryClient.invalidateQueries({ queryKey: LAUNCHED_KEY })
      navigate(`/app/tests/${r.id}`)
    } catch (e) { setError(e instanceof TestError ? e.message : 'Could not create the test.'); setBusy('') }
  }

  return (
    <div className="space-y-6 fade-up">
      <Head kicker="Tests" title="Pick a test" text="Choose one of ours. We make your own copy with a link you can send." />
      {error === 'FREE_LIMIT' && <p role="alert" className="rounded-2xl bg-accent-soft p-4 font-semibold text-accent">The free plan includes 1 test. <Link to="/app/billing" className="underline">See Plans &amp; billing</Link> for unlimited tests.</p>}
      {error && error !== 'FREE_LIMIT' && <p role="alert" className="font-semibold text-accent">{error}</p>}
      {isLoading && <p className="text-muted">Loading…</p>}
      {!isLoading && list.length === 0 && <Card><p className="text-lg text-muted">No tests are ready to send yet. Check back soon.</p></Card>}
      <ul className="grid gap-4 md:grid-cols-2">
        {list.map((t) => (
          <li key={t.id} className="flex flex-col rounded-3xl border border-line bg-white p-6">
            <div className="flex flex-wrap gap-2"><span className={chip}>{t.track}</span><span className={chip}>{LEVEL[t.level] ?? t.level}</span></div>
            <h2 className="mt-4 text-2xl font-extrabold leading-tight">{t.name}</h2>
            {t.description && <p className="mt-2 flex-1 text-muted">{t.description}</p>}
            <p className="mt-4 text-sm text-muted">{t.questions} questions · {t.duration_minutes ? `${t.duration_minutes} min` : 'no time limit'}</p>
            <Button className="mt-4 w-full" disabled={!t.ready || busy === t.id} onClick={() => void go(t)}>{!t.ready ? 'Coming soon' : busy === t.id ? 'Creating…' : 'Use this test'}</Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function TestResultsPage() {
  const { id = '' } = useParams()
  const tests = useLaunchedTests().data
  const test = tests?.find((t) => t.id === id)
  const results = useQuery({ queryKey: ['tests', 'results', id], queryFn: () => rpc<TestResults>('test_results', { p_test: id }) })
  const [copied, setCopied] = useState(false)
  const r = results.data
  return (
    <div className="space-y-6 fade-up">
      <Link to="/app/tests" className="font-medium text-muted hover:text-ink">← Your tests</Link>
      <Head kicker="Test" title={test?.title ?? 'Results'} />
      {test && (
        <Card title="Send this link to candidates">
          <div className="flex flex-wrap items-center gap-3">
            <code className="min-w-0 flex-1 truncate rounded-xl bg-chip px-3 py-2.5 text-sm">{linkFor(test.slug)}</code>
            <Button onClick={() => { void navigator.clipboard?.writeText(linkFor(test.slug)); setCopied(true); setTimeout(() => setCopied(false), 1800) }}>{copied ? 'Copied' : 'Copy link'}</Button>
          </div>
        </Card>
      )}
      {results.isLoading && <p className="text-muted">Loading…</p>}
      {r && r.total === 0 && <Card><p className="text-lg text-muted">No one has finished this test yet.</p></Card>}
      {r && r.rows.length > 0 && (
        <ol className="space-y-3">
          {r.rows.map((x, i) => (
            <li key={x.attempt} className="flex flex-wrap items-center gap-4 rounded-3xl border border-line bg-white p-5">
              <span className="w-6 text-lg font-bold text-muted">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="font-extrabold">{x.name}</p>
                <a href={`mailto:${x.email}`} className="text-sm text-muted underline">{x.email}</a>
                <p className="mt-1 text-xs text-muted">
                  {x.blur > 0 ? `Left the tab ${x.blur}×` : 'Stayed on the test'}{x.paste > 0 ? ` · pasted ${x.paste}×` : ''}{x.needs_review ? ' · has written answers to read' : ''}
                </p>
              </div>
              <span className="text-2xl font-extrabold">{x.percent ?? 0}%</span>
            </li>
          ))}
        </ol>
      )}
      {r && r.locked > 0 && (
        <Card className="border-ink"><p className="text-lg font-semibold">{r.locked} more {r.locked > 1 ? 'people have' : 'person has'} taken this test.</p>
          <p className="mt-1 text-muted">The free plan shows the first 5 results. <Link to="/app/billing" className="font-semibold text-ink underline">Upgrade to see everyone</Link>.</p></Card>
      )}
      <p className="text-xs text-muted">Leaving the tab or pasting text is a signal, not proof. Talk to the person before drawing conclusions.</p>
    </div>
  )
}

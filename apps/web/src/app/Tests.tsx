import { trackName } from '../../../../packages/shared/src/index'
import { useToast } from '../components/toastContext'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useAccount } from '../lib/useAccount'
import { afterTestMade, inJobFlow, loadDraft } from '../lib/jobs'
import { Card, Kicker } from './Card'
import ActivityPanel from './ActivityPanel'
import { useMyActivity, useMyTopics } from '../lib/candidates'
import TopicsPanel from './TopicsPanel'
import PublicTestCard from '../components/PublicTestCard'
import TemplateFilters from '../components/TemplateFilters'
import FilterBar, { Group, Segmented } from '../components/FilterBar'
import Stars from '../components/Stars'
import LimitNotice from './LimitNotice'
import { NO_FILTERS, filterTemplates, guess } from '../components/templateFilter'
import type { Filters } from '../components/templateFilter'
import {
  finished, LAUNCHED_KEY, createTestFromPack, deleteRecruiterTest, refreshTestData, launchTest, rpc, setTestListed, setTestRetakes, setTestSharing, slugFrom, startPractice, takenByTemplate, TestError, useAvailableTests, useLaunchedTests, useMyAttempts, usePublicTests,
} from '../lib/tests'
import type { AvailableTest, TestResults } from '../lib/tests'
import { BandChip, ScoreDetail } from '../components/RoleScore'
import RoleTestPicker from './RoleTestPicker'
import type { PackChoice } from './RoleTestPicker'

const LEVEL: Record<string, string> = { entry: 'Entry', junior: 'Junior', mid: 'Mid-level', senior: 'Senior', lead: 'Lead' }
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const Head = ({ kicker, title, text }: { kicker: string; title: string; text?: string }) => (
  <div><Kicker>{kicker}</Kicker><h1 className="mt-2 text-4xl sm:text-5xl">{title}</h1>{text && <p className="mt-2 max-w-xl text-lg text-muted">{text}</p>}</div>
)
const chip = 'rounded-full bg-chip px-3 py-1 text-xs font-bold uppercase tracking-wide'

/** Seekers: practice tests from the admin, with a tag on the ones already taken. */
export function PractisePage() {
  const account = useAccount()
  const navigate = useNavigate()
  const { data, isLoading } = useAvailableTests()
  const attempts = useMyAttempts().data ?? []
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const track = account?.roles.seeker?.answers.track
  const mine = (Array.isArray(track) ? track[0] : track) ?? ''
  const [role, setRole] = useState<string>('all')
  const [show, setShow] = useState<'all' | 'new' | 'taken'>('all')
  const [hard, setHard] = useState('all')
  const taken = takenByTemplate(attempts)
  const all = (data ?? []).filter((t) => t.mode === 'practice')
  const tracks = [...new Set(all.map((t) => t.track))]
  const list = all
    .filter((t) => role === 'all' || t.track === role)
    .filter((t) => hard === 'all' || String(t.difficulty ?? '') === hard)
    .filter((t) => show === 'all' || (show === 'taken' ? taken.has(t.id) : !taken.has(t.id)))
    // Your role first, then ones you haven't taken.
    .sort((a, b) => Number(b.track === mine) - Number(a.track === mine) || Number(taken.has(a.id)) - Number(taken.has(b.id)))

  async function go(id: string) {
    setBusy(id); setError('')
    try { navigate(`/app/take/${await startPractice(id)}`) } catch (e) { setError(e instanceof TestError ? e.message : 'Could not start.'); setBusy('') }
  }

  return (
    <div className="space-y-6 fade-up">
      <Head kicker="Practise" title="Practise tests" text="Real questions, a score, and the reason behind every answer. Retake them as often as you like." />
      {all.length > 0 && (
        <FilterBar
          active={hard !== 'all' ? [{ key: 'diff', label: { '1': 'Easy', '2': 'Medium', '3': 'Hard' }[hard] ?? hard, onRemove: () => setHard('all') }] : []}
          onClear={() => setHard('all')}
          lead={<>
            {tracks.length > 1 && <Segmented label="Role" value={role} onChange={setRole} options={[['all', 'All roles'], ...tracks.map((t): [string, string] => [t, trackName(t)])]} />}
            <Segmented label="Show" value={show} onChange={setShow} options={[['all', 'All'], ['new', 'Not taken'], ['taken', `Taken (${taken.size})`]]} />
          </>}
          aside={taken.size > 0 ? <Link to="/app/progress" className="text-sm font-semibold underline">See your scores</Link> : undefined}
        >
          <Group label="Difficulty" value={hard} onChange={setHard} options={[['all', 'Any'], ['1', 'Easy'], ['2', 'Medium'], ['3', 'Hard']]} />
        </FilterBar>
      )}
      {error && <p role="alert" className="font-semibold text-accent">{error}</p>}
      {isLoading && <p className="text-muted">Loading…</p>}
      {!isLoading && all.length === 0 && <Card><p className="text-lg text-muted">No practice tests yet. New ones are on the way.</p></Card>}
      {!isLoading && all.length > 0 && list.length === 0 && <Card><p className="text-lg text-muted">{hard !== 'all' ? 'No practice tests at that difficulty yet.' : show === 'taken' ? "You haven't taken any of these yet." : "You've taken them all. Nice work. Retake one to beat your score."}</p></Card>}
      <ul className="grid gap-4 md:grid-cols-2">
        {list.map((t) => {
          const resume = attempts.find((a) => a.status === 'in_progress' && a.template_id === t.id)
          const done = taken.get(t.id)
          return (
            <li key={t.id} className="flex flex-col rounded-3xl border border-line bg-white p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className={chip}>{trackName(t.track)}</span><span className={chip}>{LEVEL[t.level] ?? t.level}</span>{t.difficulty && <span className={chip}><Stars level={t.difficulty} size={12} /></span>}
                {done && <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-leaf-soft px-3 py-1 text-xs font-bold uppercase tracking-wide text-leaf">✓ Taken{done.times > 1 ? ` ${done.times}×` : ''}</span>}
                {!done && resume && <span className="ml-auto rounded-full bg-accent-soft px-3 py-1 text-xs font-bold uppercase tracking-wide text-accent">In progress</span>}
              </div>
              <h2 className="mt-4 text-2xl font-extrabold leading-tight">{t.name}</h2>
              {t.description && <p className="mt-2 flex-1 text-muted">{t.description}</p>}
              <p className="mt-4 text-sm text-muted">
                {t.questions} questions · {t.duration_minutes ? `${t.duration_minutes} min` : 'no time limit'}
                {done && <> · <span className="font-semibold text-ink">best {done.best}%</span> · {when(done.last)}</>}
              </p>
              <Button className="mt-4 w-full" variant={done && !resume ? 'ghost' : 'primary'} disabled={!t.ready || busy === t.id} onClick={() => void go(t.id)}>
                {!t.ready ? 'Coming soon' : busy === t.id ? 'Starting…' : resume ? 'Continue' : done ? 'Retake' : 'Start'}
              </Button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

const PAGE = 8

/** Finished and in-progress tests, filterable so a long list stays easy to scan. */
function AttemptHistory({ mode, empty }: { mode?: 'practice' | 'real'; empty: React.ReactNode }) {
  const { data, isLoading } = useMyAttempts()
  const [kind, setKind] = useState<'all' | 'practice' | 'real'>('all')
  const [result, setResult] = useState<'all' | 'passed' | 'failed' | 'open'>('all')
  const [sort, setSort] = useState<'new' | 'best'>('new')
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(PAGE)
  if (isLoading) return <p className="text-muted">Loading…</p>
  const rows = (data ?? []).filter((a) => !mode || a.mode === mode)
  if (!rows.length) return <Card>{empty}</Card>

  const hasReal = rows.some((a) => a.mode === 'real')
  const hasPractice = rows.some((a) => a.mode === 'practice')
  const needle = q.trim().toLowerCase()
  const list = rows
    .filter((a) => mode || kind === 'all' || a.mode === kind)
    .filter((a) => result === 'all' || (result === 'open' ? a.status === 'in_progress' : a.status !== 'in_progress' && (result === 'passed' ? a.passed : !a.passed)))
    .filter((a) => !needle || a.title.toLowerCase().includes(needle))
    .sort((a, b) => (sort === 'best' ? (b.percent ?? -1) - (a.percent ?? -1) : (b.submitted_at ?? b.started_at).localeCompare(a.submitted_at ?? a.started_at)))
  const shown = list.slice(0, limit)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {!mode && hasReal && hasPractice && <Segmented label="Type" value={kind} onChange={(v) => { setKind(v); setLimit(PAGE) }} options={[['all', 'All'], ['practice', 'Practice'], ['real', 'From recruiters']]} />}
        <Segmented label="Result" value={result} onChange={(v) => { setResult(v); setLimit(PAGE) }} options={[['all', 'Any result'], ['passed', 'Passed'], ['failed', 'Below pass'], ['open', 'Unfinished']]} />
        <div className="ml-auto flex items-center gap-3">
          {rows.length > PAGE && (
            <input type="search" aria-label="Search tests" placeholder="Search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE) }}
              className="w-40 rounded-full border border-line bg-white px-4 py-2 text-sm outline-none focus:border-ink" />
          )}
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as 'new' | 'best')} className="rounded-full border border-line bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-ink">
            <option value="new">Newest</option>
            <option value="best">Highest score</option>
          </select>
        </div>
      </div>

      {list.length === 0 ? <Card><p className="text-muted">Nothing matches those filters.</p></Card> : (
        <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white">
          {shown.map((a) => {
            const open = a.status === 'in_progress'
            return (
              <li key={a.id}>
                <Link to={`/app/take/${a.id}`} className="flex items-center gap-4 px-5 py-4 transition hover:bg-paper">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${open ? 'bg-accent' : a.passed ? 'bg-leaf' : 'bg-line'}`} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{a.title}</p>
                    <p className="text-sm text-muted">{a.mode === 'real' ? 'From a recruiter' : 'Practice'} · {when(a.submitted_at ?? a.started_at)}{!open && a.passed !== null ? ` · ${a.passed ? 'passed' : 'below pass mark'}` : ''}</p>
                  </div>
                  <span className={`shrink-0 text-lg font-extrabold ${open ? 'text-accent' : ''}`}>{open ? 'Continue' : `${a.percent ?? 0}%`}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {list.length > limit && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted">Showing {shown.length} of {list.length}</span>
          <button type="button" onClick={() => setLimit((n) => n + PAGE)} className="font-semibold underline">Show more</button>
        </div>
      )}
    </div>
  )
}

export function ProgressPage() {
  const { data } = useMyAttempts()
  const activity = useMyActivity().data
  const topics = useMyTopics().data
  const done = finished(data ?? [])
  const avg = done.length ? Math.round(done.reduce((s, a) => s + (a.percent ?? 0), 0) / done.length) : null
  const best = done.length ? Math.max(...done.map((a) => a.percent ?? 0)) : null
  const [weekAgo] = useState(() => Date.now() - 7 * 86400_000)
  const week = done.filter((a) => new Date(a.submitted_at ?? a.started_at).getTime() > weekAgo).length
  const recent = [...done].sort((a, b) => (a.submitted_at ?? '').localeCompare(b.submitted_at ?? '')).slice(-12)
  return (
    <div className="space-y-6 fade-up">
      <Head kicker="Progress" title="Your progress" />
      {done.length > 0 && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[['Tests taken', String(done.length)], ['Average', `${avg}%`], ['Best', `${best}%`], ['This week', String(week)]].map(([k, v]) => (
            <div key={k} className="rounded-3xl border border-line bg-white p-5">
              <p className="text-sm font-semibold text-muted">{k}</p>
              <p className="mt-2 text-3xl font-extrabold tracking-tight">{v}</p>
            </div>
          ))}
        </div>
      )}
      {topics && topics.length > 0 && <Card title="Strongest and weakest topics"><TopicsPanel topics={topics} practise /></Card>}
      {activity && <Card title="How often you practise"><ActivityPanel data={activity} /></Card>}
      {recent.length > 1 && (
        <Card title="Last scores">
          <div className="flex h-24 items-end gap-1.5">
            {recent.map((a) => (
              <div key={a.id} className="group relative flex h-full flex-1 items-end" title={`${a.title}: ${a.percent}%`}>
                <span className={`block w-full rounded-t-[4px] ${a.passed ? 'bg-leaf' : 'bg-ink/30'}`} style={{ height: `${Math.max(4, a.percent ?? 0)}%` }} />
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">Oldest on the left. Green means you passed.</p>
        </Card>
      )}
      <AttemptHistory empty={<p className="text-lg text-muted">No tests taken yet. <Link to="/app/practise" className="font-semibold text-ink underline">Try a practice test</Link></p>} />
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
      <form className="flex gap-3" onSubmit={(e) => { e.preventDefault(); if (link.trim()) navigate(`/t/${slugFrom(link)}`) }}>
        <input aria-label="Test link" value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste a test link"
          className="min-w-0 flex-1 rounded-2xl border border-line bg-white px-4 py-3 outline-none focus:border-ink" />
        <Button type="submit" disabled={!link.trim()}>Open</Button>
      </form>
      <CompanyTests />
      <AttemptHistory mode="real" empty={<p className="text-lg text-muted">Tests recruiters send you show up here. Looking to practise? <Link to="/app/practise" className="font-semibold text-ink underline">Open practise tests</Link></p>} />
    </div>
  )
}

/** Tests companies have listed for every job seeker. Your role comes first. */
function CompanyTests() {
  const account = useAccount()
  const { data } = usePublicTests(null, 24)
  const mine = account?.roles.seeker?.answers.track
  const track = (Array.isArray(mine) ? mine[0] : mine) ?? ''
  const list = [...(data ?? [])].sort((a, b) => Number(b.track === track) - Number(a.track === track))
  if (list.length === 0) return null
  return (
    <section aria-label="Tests from companies" className="space-y-3">
      <h2 className="text-2xl">Tests from companies</h2>
      <p className="text-muted">Real tests companies have shared. Ones you have taken show a tag. Tap one to see your result.</p>
      <ul className="grid gap-4 md:grid-cols-2">{list.map((t) => <PublicTestCard key={t.slug} t={t} />)}</ul>
    </section>
  )
}

const linkFor = (slug: string) => `${window.location.origin}/t/${slug}`

/** One tap on the tests list: show an already posted test to every job seeker, or take it off the list again. */
function ListButton({ id, listed }: { id: string; listed: boolean }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  async function flip() {
    setBusy(true)
    try {
      await setTestListed(id, !listed)
      await queryClient.invalidateQueries({ queryKey: LAUNCHED_KEY })
      toast.success(listed ? 'Removed from the public list' : 'Shared with job seekers', listed ? 'Only people with the link can take it now.' : 'It now shows on every job seeker\'s Tests page.')
    } catch { toast.error('Could not change that', 'Try again.') }
    setBusy(false)
  }
  return (
    <button type="button" disabled={busy} onClick={() => void flip()} aria-pressed={listed}
      className={`rounded-full border px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${listed ? 'border-ink bg-ink text-paper' : 'border-line hover:border-ink'}`}>
      {listed ? 'Shared ✓' : 'Share to seekers'}
    </button>
  )
}

/** Shown once, right after a test is made: a gentle one-tap ask to also reach job seekers on JobPrep. */
function ReachSeekers({ id }: { id: string }) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [hidden, setHidden] = useState(false)
  if (hidden) return null
  async function yes() {
    setBusy(true)
    try {
      await setTestListed(id, true)
      await queryClient.invalidateQueries({ queryKey: LAUNCHED_KEY })
      toast.success('Shared with job seekers', 'Matching job seekers will be emailed about it.')
    } catch { toast.error('Could not share it', 'Try again.'); setBusy(false) }
  }
  return (
    <section aria-label="Reach more candidates" className="rounded-3xl border border-line bg-white p-5">
      <p className="text-lg font-extrabold">Want job seekers on JobPrep to find it too?</p>
      <p className="mt-1 text-muted">It shows on the Tests page with your company name, and job seekers whose role or skills match are emailed about it.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button onClick={() => void yes()} disabled={busy}>{busy ? 'Sharing…' : 'Yes, show it to job seekers'}</Button>
        <button type="button" onClick={() => setHidden(true)} className="px-2 font-semibold text-muted hover:text-ink">Not now</button>
      </div>
    </section>
  )
}

/** Switch a test on or off the public list that all job seekers can see. */
function ListSwitch({ id, listed }: { id: string; listed: boolean }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function flip() {
    setBusy(true); setError('')
    try { await setTestListed(id, !listed); await queryClient.invalidateQueries({ queryKey: LAUNCHED_KEY }) } catch { setError('Could not change that. Try again.') }
    setBusy(false)
  }
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" role="switch" checked={listed} disabled={busy} onChange={() => void flip()} className="mt-1 h-5 w-5 accent-black" />
        <span><span className="font-semibold">Show to all job seekers</span><span className="block text-sm text-muted">{listed ? 'Listed on the Tests page, with your company name.' : 'Private. Only people with the link can take it.'}</span></span>
      </label>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-accent">{error}</p>}
    </div>
  )
}

/** Let candidates share their result and challenge others to this test. Off by default. */
function ShareSwitch({ id, on }: { id: string; on: boolean }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function flip() {
    setBusy(true); setError('')
    try { await setTestSharing(id, !on); await queryClient.invalidateQueries({ queryKey: LAUNCHED_KEY }) } catch { setError('Could not change that. Try again.') }
    setBusy(false)
  }
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" role="switch" checked={on} disabled={busy} onChange={() => void flip()} className="mt-1 h-5 w-5 accent-black" />
        <span><span className="font-semibold">Let candidates share their result</span><span className="block text-sm text-muted">{on ? 'After the test, candidates can share their score and challenge friends to beat it. Friends take this same test.' : 'Off. Candidates cannot share their result or invite others to take this test.'}</span></span>
      </label>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-accent">{error}</p>}
    </div>
  )
}

/** How many times each candidate may retake this test. */
function RetakeSetting({ id, max }: { id: string; max: number }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  async function change(n: number) {
    setBusy(true); setMsg('')
    try { await setTestRetakes(id, n); await queryClient.invalidateQueries({ queryKey: LAUNCHED_KEY }); setMsg('Saved') } catch { setMsg('Could not change that. Try again.') }
    setBusy(false)
  }
  return (
    <div>
      <label htmlFor="retakes" className="font-semibold">Retakes allowed</label>
      <div className="mt-1.5 flex items-center gap-3">
        <select id="retakes" value={max - 1} disabled={busy} onChange={(e) => void change(Number(e.target.value))}
          className="rounded-2xl border border-line bg-white px-4 py-2.5 font-semibold outline-none focus:border-ink">
          {Array.from({ length: 10 }, (_, n) => <option key={n} value={n}>{n === 0 ? 'No retakes' : n === 1 ? '1 retake' : `${n} retakes`}</option>)}
        </select>
        {msg && <span role="status" className={`text-sm font-semibold ${msg === 'Saved' ? 'text-leaf' : 'text-accent'}`}>{msg}</span>}
      </div>
      <p className="mt-2 text-sm text-muted">Candidates are asked to confirm before each retake. You see their best score.</p>
    </div>
  )
}

/** Create a test from one of our templates, then open it. */
function useUseTemplate() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  async function go(t: AvailableTest) {
    setBusy(t.id); setError('')
    try {
      const r = await launchTest(t.id, t.name)
      await queryClient.invalidateQueries({ queryKey: LAUNCHED_KEY })
      navigate(inJobFlow() ? afterTestMade(r.id) : `/app/tests/${r.id}`, { state: { created: true } })
    } catch (e) { setError(e instanceof TestError ? e.message : 'Could not create the test.'); setBusy('') }
  }
  return { busy, error, go }
}

function TemplateError({ error }: { error: string }) {
  if (!error) return null
  return error === 'FREE_LIMIT' || error === 'PRO_LIMIT'
    ? <LimitNotice error={error} />
    : <p role="alert" className="font-semibold text-accent">{error}</p>
}

function TemplateCard({ t, busy, onUse, className = '' }: { t: AvailableTest; busy: boolean; onUse: () => void; className?: string }) {
  return (
    <li className={`flex flex-col rounded-3xl border border-line bg-white p-6 ${className}`}>
      <div className="flex flex-wrap gap-2"><span className={chip}>{trackName(t.track)}</span><span className={chip}>{LEVEL[t.level] ?? t.level}</span>{t.difficulty && <span className={chip}><Stars level={t.difficulty} size={12} /></span>}</div>
      <h3 className="mt-4 text-2xl font-extrabold leading-tight">{t.name}</h3>
      {t.description && <p className="mt-2 line-clamp-3 flex-1 text-muted">{t.description}</p>}
      {t.topics.length > 0 && <p className="mt-3 text-sm text-muted">{t.topics.slice(0, 4).join(' · ')}</p>}
      <p className="mt-2 text-sm text-muted">{t.questions} questions · {t.duration_minutes ? `${t.duration_minutes} min` : 'no time limit'}</p>
      <Button className="mt-4 w-full" disabled={!t.ready || busy} onClick={onUse}>{!t.ready ? 'Coming soon' : busy ? 'Creating…' : 'Use this test'}</Button>
    </li>
  )
}

function RecruiterTests() {
  const { data, isLoading } = useLaunchedTests()
  const templates = useAvailableTests()
  const use = useUseTemplate()
  const ours = (templates.data ?? []).filter((t) => t.mode === 'real' && t.ready)
  const [copied, setCopied] = useState('')
  const queryClient = useQueryClient()
  const [delError, setDelError] = useState('')
  async function remove(t: { id: string; title: string; taken: number }) {
    const warn = t.taken > 0 ? ` ${t.taken} candidate${t.taken === 1 ? '' : 's'} already took it and their results here will be lost.` : ''
    if (!window.confirm(`Delete "${t.title}"? The link will stop working.${warn}`)) return
    setDelError('')
    try { await deleteRecruiterTest(t.id); await queryClient.invalidateQueries({ queryKey: LAUNCHED_KEY }) } catch (e) { setDelError(e instanceof TestError ? e.message : 'Could not delete that test. Try again.') }
  }
  async function copy(slug: string) { await navigator.clipboard?.writeText(linkFor(slug)).catch(() => undefined); setCopied(slug); setTimeout(() => setCopied(''), 1800) }
  return (
    <div className="space-y-6 fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Head kicker="Tests" title="Your tests" text="Send the link to candidates. Their scores show up here." />
        <Link to="/app/tests/new" className="rounded-full bg-ink px-6 py-3 font-semibold text-paper">Create a test</Link>
      </div>
      {delError && <p role="alert" className="font-semibold text-accent">{delError}</p>}
      {isLoading && <p className="text-muted">Loading…</p>}
      {data?.length === 0 && (
        <Card>
          <p className="text-lg font-semibold">No tests yet.</p>
          <p className="mt-1 text-muted">Build one in about a minute: pick the role, level and topics, see example questions, then send the link.</p>
          <Link to="/app/tests/new" className="mt-4 inline-block font-semibold underline">Create your first test</Link>
        </Card>
      )}
      <ul className="space-y-3">
        {data?.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl border border-line bg-white p-5">
            <Link to={`/app/tests/${t.id}`} className="min-w-0 basis-full sm:basis-0 sm:flex-1">
              <p className="line-clamp-2 break-words text-lg font-extrabold sm:truncate">{t.title}</p>
              <p className="text-sm text-muted">{t.taken} taken{t.average !== null ? ` · average ${t.average}%` : ''} · {when(t.created_at)}{t.listed ? ' · listed publicly' : ''}</p>
            </Link>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <Link to={`/app/tests/${t.id}/edit`} className="rounded-full border border-line px-5 py-2.5 font-semibold hover:border-ink">Edit</Link>
              <Button variant="ghost" onClick={() => void copy(t.slug)}>{copied === t.slug ? 'Copied' : 'Copy link'}</Button>
              <ListButton id={t.id} listed={t.listed} />
              <button type="button" onClick={() => void remove(t)} className="ml-auto px-2 font-semibold text-muted hover:text-accent sm:ml-0">Delete</button>
            </div>
          </li>
        ))}
      </ul>
      {ours.length > 0 && (
        <section className="space-y-4" aria-labelledby="tpl-h">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <Kicker>Ready-made</Kicker>
              <h2 id="tpl-h" className="mt-1 text-2xl font-extrabold">Start from one of our tests</h2>
              <p className="text-muted">Written by our team from real interviews. Pick one and send the link, or edit it first.</p>
            </div>
            <Link to="/app/tests/pick" className="font-semibold underline">Browse all {ours.length} and filter</Link>
          </div>
          <TemplateError error={use.error} />
          <ul className="grid gap-4 md:grid-cols-3">
            {ours.slice(0, 3).map((t) => <TemplateCard key={t.id} t={t} busy={use.busy === t.id} onUse={() => void use.go(t)} />)}
          </ul>
          <Link to="/app/tests/pick" className="flex items-center justify-between gap-3 rounded-full border border-dashed border-ink px-6 py-3.5 font-semibold transition hover:bg-chip">
            <span>View more{ours.length > 3 ? ` · ${ours.length - 3} more tests` : ' · filter by role, level and skill'}</span>
            <span aria-hidden className="text-xl">→</span>
          </Link>
        </section>
      )}
    </div>
  )
}

export function NewTestPage() {
  const account = useAccount()
  const { data, isLoading } = useAvailableTests()
  const use = useUseTemplate()
  // Coming from "post a job": start on the role that job is for, so a sales job is not shown a frontend test.
  const forJob = inJobFlow() ? loadDraft<{ title?: string }>()?.title?.trim() ?? '' : ''
  const [start] = useState<Filters>(() => (forJob ? guess(forJob, '') : NO_FILTERS))
  const [filters, setFilters] = useState<Filters>(start)
  const [showAny, setShowAny] = useState(false)
  const [pack, setPack] = useState<PackChoice | null>(null)
  const [making, setMaking] = useState(false)
  const [packError, setPackError] = useState('')
  const navigate = useNavigate()
  const qc = useQueryClient()
  if (account && account.active !== 'recruiter') return <Navigate to="/app/tests" replace />

  async function makeFromPack() {
    if (!pack) return
    setMaking(true); setPackError('')
    try {
      const r = await createTestFromPack(pack.slug, pack.vars)
      await refreshTestData(qc)
      navigate(`/app/tests/${r.id}`, { state: { created: true } })
    } catch (e) {
      setPackError(e instanceof TestError && (e.message === 'FREE_LIMIT' || e.message === 'PRO_LIMIT') ? 'You have used all the tests your plan allows. Upgrade to add more.' : e instanceof TestError ? e.message : 'Could not create the test.')
      setMaking(false)
    }
  }
  const all = (data ?? []).filter((t) => t.mode === 'real')
  const noMatchForJob = Boolean(forJob) && !start.track && !showAny && !filters.track
  const list = noMatchForJob ? [] : filterTemplates(all, filters)

  return (
    <div className="space-y-6 fade-up">
      <Link to="/app/tests/new" className="inline-block pb-3 font-medium text-muted hover:text-ink">← Build your own instead</Link>
      <Head kicker="Tests" title="Pick a test" text="Choose one of ours. We make your own copy with a link you can send, and you can edit it afterwards." />
      <TemplateError error={use.error} />
      {!forJob && (
        <section aria-label="Ready-made test for a role" className="space-y-3">
          <h2 className="text-2xl">Hiring for a specific role?</h2>
          <RoleTestPicker jobTitle="" value={pack} onChange={setPack} />
          {pack && <div className="flex items-center gap-3"><Button type="button" disabled={making} onClick={() => void makeFromPack()}>{making ? 'Creating…' : 'Create the test'}</Button></div>}
          {packError && <p role="alert" className="font-semibold text-accent">{packError}</p>}
        </section>
      )}
      {!forJob && <h2 className="pt-2 text-2xl">Or pick a technical test</h2>}
      {isLoading && <p className="text-muted">Loading…</p>}
      {all.length > 0 && <TemplateFilters items={all} value={filters} onChange={setFilters} />}
      {!isLoading && all.length === 0 && <Card><p className="text-lg text-muted">No tests are ready to send yet. Check back soon.</p></Card>}
      {noMatchForJob && (
        <Card>
          <p className="text-lg font-semibold">We do not have a ready-made test for "{forJob}" yet.</p>
          <p className="mt-1 text-muted">Our tests cover frontend, backend and data analyst roles. For anything else, build one with your own questions so applicants are tested on the real job.</p>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Link to="/app/tests/new" className="rounded-full bg-ink px-6 py-3 font-semibold text-white">Build your own test</Link>
            <button type="button" className="font-semibold underline" onClick={() => setShowAny(true)}>Browse all our tests anyway</button>
          </div>
        </Card>
      )}
      {!noMatchForJob && all.length > 0 && list.length === 0 && <Card><p className="text-lg text-muted">No tests match those filters. <button type="button" className="font-semibold underline" onClick={() => setFilters(NO_FILTERS)}>Clear filters</button></p></Card>}
      <ul className="grid gap-4 md:grid-cols-2">
        {list.map((t) => <TemplateCard key={t.id} t={t} busy={use.busy === t.id} onUse={() => void use.go(t)} />)}
      </ul>
    </div>
  )
}

export function TestResultsPage() {
  const { id = '' } = useParams()
  const created = Boolean((useLocation().state as { created?: boolean } | null)?.created)
  const tests = useLaunchedTests().data
  const test = tests?.find((t) => t.id === id)
  const results = useQuery({ queryKey: ['tests', 'results', id], queryFn: () => rpc<TestResults>('test_results', { p_test: id }) })
  const [copied, setCopied] = useState(false)
  const r = results.data
  return (
    <div className="space-y-6 fade-up">
      <Link to="/app/tests" className="inline-block pb-3 font-medium text-muted hover:text-ink">← Your tests</Link>
      <Head kicker="Test" title={test?.title ?? 'Results'} />
      {created && <p role="status" className="rounded-2xl bg-leaf-soft p-4 font-semibold text-leaf">Your test is ready. Copy the link below and send it to candidates.</p>}
      {created && test && !test.listed && <ReachSeekers id={test.id} />}
      {test && (
        <Card title="Send this link to candidates">
          <div className="flex flex-wrap items-center gap-3">
            <code className="min-w-0 flex-1 truncate rounded-xl bg-chip px-3 py-2.5 text-sm">{linkFor(test.slug)}</code>
            <Button onClick={() => { void navigator.clipboard?.writeText(linkFor(test.slug)); setCopied(true); setTimeout(() => setCopied(false), 1800) }}>{copied ? 'Copied' : 'Copy link'}</Button>
          </div>
        </Card>
      )}
      {test && <Card title="Who can find it"><ListSwitch id={test.id} listed={test.listed} /></Card>}
      {test && <Card title="Retakes"><RetakeSetting id={test.id} max={test.max_attempts ?? 1} /></Card>}
      {test && <Card title="Sharing"><ShareSwitch id={test.id} on={Boolean(test.allow_sharing)} /></Card>}
      {results.isLoading && <p className="text-muted">Loading…</p>}
      {r && r.total === 0 && <Card><p className="text-lg text-muted">No one has finished this test yet.</p></Card>}
      {r && r.rows.length > 0 && (
        <ol className="space-y-3">
          {r.rows.map((x, i) => (
            <li key={x.attempt} className="flex flex-wrap items-center gap-4 rounded-3xl border border-line bg-white p-5">
              <span className="w-6 text-lg font-bold text-muted">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-extrabold">{x.name}{x.result && <BandChip band={x.result.band} />}</p>
                {x.email ? <a href={`mailto:${x.email}`} className="text-sm text-muted underline">{x.email}</a> : <p className="text-sm text-muted">No email given</p>}
                {x.guest && <p className="text-xs text-muted">Took it without an account</p>}
                <p className="mt-1 text-xs text-muted">
                  {x.attempts && x.attempts > 1 ? `${x.attempts} attempts, best shown · ` : ''}{x.blur > 0 ? `Left the tab ${x.blur}×` : 'Stayed on the test'}{x.paste > 0 ? ` · pasted ${x.paste}×` : ''}{x.needs_review ? ' · has written answers to read' : ''}
                </p>
                {x.result && <ScoreDetail result={x.result} />}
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

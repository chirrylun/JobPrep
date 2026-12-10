import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import Logo from '../components/Logo'
import { Button } from '../components/Button'
import TemplateFilters from '../components/TemplateFilters'
import { NO_FILTERS, filterTemplates } from '../components/templateFilter'
import type { Filters } from '../components/templateFilter'
import { useAccountState } from '../lib/useAccount'
import { LAUNCHED_KEY, TestError, launchTest, useAvailableTests } from '../lib/tests'
import type { AvailableTest } from '../lib/tests'
import { checkLaunch, linkJob, readLaunch, rememberReturn } from '../lib/partnerLaunch'
import type { Launch, LaunchInfo } from '../lib/partnerLaunch'
import { trackName } from '../../../../packages/shared/src/index'

/** What the role probably is, from the job title and category the partner sent. Only used to pre-fill the filters. */
function guess(title: string, category: string): Filters {
  const t = `${title} ${category}`.toLowerCase()
  const track = /front|react|ui\b|web design/.test(t) ? 'frontend' : /back|api|server|node|django|java\b|\.net/.test(t) ? 'backend' : /data|analyst|analytics|\bbi\b/.test(t) ? 'data-analyst' : ''
  const level = /\blead\b|principal|head of/.test(t) ? 'lead' : /senior|\bsr\b/.test(t) ? 'senior' : /junior|\bjr\b|graduate|intern/.test(t) ? 'junior' : /entry/.test(t) ? 'entry' : /\bmid\b/.test(t) ? 'mid' : ''
  return { ...NO_FILTERS, track, level }
}

function Frame({ partner, children }: { partner?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-5 py-4">
          <Logo />
          {partner && <><span className="text-2xl text-muted" aria-hidden="true">×</span><span className="text-xl font-extrabold">{partner}</span></>}
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-10">{children}</main>
    </div>
  )
}

/** Opened in a popup by a partner's site. The recruiter picks a test for their job, and the link goes back to the job form. */
export default function PartnerConnect() {
  const { slug = '' } = useParams()
  const [q] = useSearchParams()
  const launch = useMemo(() => readLaunch(slug, q), [slug, q])
  const info = useQuery({ queryKey: ['partner-launch', slug, q.toString()], enabled: !!launch, retry: false, queryFn: () => checkLaunch(launch!) })
  const account = useAccountState()

  if (!launch || info.isError) {
    return (
      <Frame>
        <h1 className="text-4xl">This link did not work</h1>
        <p className="mt-3 max-w-xl text-lg text-muted">
          {info.error instanceof Error && !/Something went wrong/.test(info.error.message) ? info.error.message : 'It looks incomplete.'}{' '}
          Go back to the job form and press the button again.
        </p>
      </Frame>
    )
  }
  if (info.isPending || account.isPending) return <Frame><p className="text-lg text-muted" role="status">Getting things ready...</p></Frame>

  const data = info.data
  const state = account.data
  const ready = state?.status === 'ready' && Boolean(state.account.roles.recruiter)
  if (!ready) return <SignIn launch={launch} info={data} hasAccount={state?.status === 'ready'} />
  return <Setup launch={launch} info={data} />
}

function SignIn({ launch, info, hasAccount }: { launch: Launch; info: LaunchInfo; hasAccount: boolean }) {
  const here = `/connect/${launch.slug}?${new URLSearchParams({ job: launch.job, title: launch.title, category: launch.category, email: launch.email, return: launch.ret, ts: String(launch.ts), sig: launch.sig })}`
  return (
    <Frame partner={info.partner}>
      <h1 className="text-4xl sm:text-5xl">Test applicants before they apply</h1>
      <p className="mt-3 max-w-xl text-lg text-muted">
        Set up a short JobsPrep test for <strong className="text-ink">{info.title || 'your job'}</strong>. Applicants take it first, and you see their scores ranked, best first. It takes about two minutes.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link to="/start?path=hire" onClick={() => rememberReturn(here)} className="rounded-full bg-ink px-6 py-3 font-semibold text-paper">
          {hasAccount ? 'Add hiring to my account' : 'Create my free account'}
        </Link>
        {!hasAccount && <Link to="/login" onClick={() => rememberReturn(here)} className="rounded-full border border-line px-6 py-3 font-semibold hover:border-ink">I already have an account</Link>}
      </div>
      {info.email && <p className="mt-4 text-muted">Use {info.email} so your results reach you.</p>}
    </Frame>
  )
}

function Setup({ launch, info }: { launch: Launch; info: LaunchInfo }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const all = useAvailableTests()
  const base = useMemo(() => guess(info.title, info.category), [info.title, info.category])
  const [filters, setFilters] = useState<Filters>(base)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ url: string; title: string } | null>(null)

  const real = (all.data ?? []).filter((t) => t.mode === 'real' && t.ready)
  const list = filterTemplates(real, filters)
  const suggested = Boolean(base.track || base.level)

  async function use(t: AvailableTest) {
    setBusy(t.id); setError('')
    try {
      const made = await launchTest(t.id, info.title ? `${info.title} screening` : t.name)
      const linked = await linkJob(launch, made.id)
      await qc.invalidateQueries({ queryKey: LAUNCHED_KEY })
      setDone({ url: `${window.location.origin}/t/${linked.slug}`, title: linked.title })
    } catch (e) {
      setError(e instanceof TestError && e.message ? e.message : e instanceof Error ? e.message : 'Could not set that up.')
      setBusy('')
    }
  }

  useEffect(() => { if (!done) return; /* tell the page that opened this popup, then close it */
    const origin = (() => { try { return new URL(info.return_url).origin } catch { return '' } })()
    if (window.opener && origin) {
      window.opener.postMessage({ type: 'jobsprep:test', job: info.job_ref, url: done.url }, origin)
      window.setTimeout(() => window.close(), 600)
    }
  }, [done, info.return_url, info.job_ref])

  if (done) {
    const back = (() => { try { const u = new URL(info.return_url); u.searchParams.set('jobsprep_test', done.url); return u.toString() } catch { return info.return_url } })()
    return (
      <Frame partner={info.partner}>
        <h1 className="text-4xl sm:text-5xl">Your test is ready</h1>
        <p className="mt-3 max-w-xl text-lg text-muted">Applicants for <strong className="text-ink">{info.title || 'this job'}</strong> will take it before they can apply. Scores reach you in your JobsPrep dashboard.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href={back} className="rounded-full bg-ink px-6 py-3 font-semibold text-paper">Back to {info.partner}</a>
          <Button variant="ghost" onClick={() => navigate('/app/tests')}>See my tests</Button>
        </div>
        <p className="mt-4 text-sm text-muted">This window closes by itself when it can. If it does not, use the button above.</p>
      </Frame>
    )
  }

  return (
    <Frame partner={info.partner}>
      <h1 className="text-4xl sm:text-5xl">Pick a test for this job</h1>
      <p className="mt-3 max-w-xl text-lg text-muted">
        {suggested ? <>Suggested for <strong className="text-ink">{info.title || 'your role'}</strong>. Change the filters to see more.</> : <>Choose a ready-made test for <strong className="text-ink">{info.title || 'your job'}</strong>.</>}
      </p>
      <div className="mt-6"><TemplateFilters items={real} value={filters} onChange={setFilters} /></div>
      {error && (error === 'FREE_LIMIT'
        ? <p role="alert" className="mt-4 rounded-2xl bg-accent-soft p-4 font-semibold text-accent">The free plan includes 3 tests. <Link to="/app/billing" className="underline">See Plans &amp; billing</Link> for unlimited tests.</p>
        : <p role="alert" className="mt-4 font-semibold text-accent">{error}</p>)}
      {all.isLoading && <p className="mt-6 text-muted">Loading...</p>}
      {!all.isLoading && list.length === 0 && (
        <p className="mt-6 rounded-3xl bg-chip p-6 text-lg text-muted">No ready-made test matches that yet. <button type="button" className="font-semibold underline" onClick={() => setFilters(NO_FILTERS)}>Show all tests</button></p>
      )}
      <ul className="mt-6 grid gap-4">
        {list.map((t) => (
          <li key={t.id} className="rounded-3xl border border-line bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-lg font-extrabold">{t.name}</p>
                <p className="mt-1 text-sm text-muted">{trackName(t.track)} · {t.level} · {t.questions} questions{t.duration_minutes ? ` · ${t.duration_minutes} min` : ''} · pass at {t.pass_mark}%</p>
              </div>
              <Button disabled={!!busy} onClick={() => void use(t)}>{busy === t.id ? 'Setting up…' : 'Use this test'}</Button>
            </div>
          </li>
        ))}
      </ul>
    </Frame>
  )
}

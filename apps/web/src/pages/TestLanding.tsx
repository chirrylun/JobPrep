import { trackName } from '../../../../packages/shared/src/index'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Logo from '../components/Logo'
import PublicTestCard from '../components/PublicTestCard'
import Stars from '../components/Stars'
import { Button, ButtonLink } from '../components/Button'
import { ensureSession, useSessionKind } from '../lib/guest'
import { bindAttempt, readApply } from '../lib/partnerLaunch'
import { rememberedJob } from '../lib/jobs'
import { startFromLink, TestError, usePublicTests, useTestPreview } from '../lib/tests'

const LEVEL: Record<string, string> = { entry: 'Entry', junior: 'Junior', mid: 'Mid-level', senior: 'Senior', lead: 'Lead' }
const chip = 'rounded-full bg-chip px-3 py-1 text-xs font-bold uppercase tracking-wide'
const input = 'w-full rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink'

const REASONS = [
  ['Get seen', 'Turn on visibility and recruiters who are hiring can find your profile and your scores.'],
  ['Practise properly', 'Guided practise tests with the reason behind every answer. No timer, no pressure.'],
  ['See real tests', 'Take tests companies have shared, and keep every score in one place.'],
]

/**
 * What a test link opens. Open to everyone: no account needed to take the test.
 * The page is also how people find JobPrep, so it explains what they get, without getting in the way of starting.
 */
export default function TestLanding() {
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const kind = useSessionKind()
  const preview = useTestPreview(slug)
  const t = preview.data
  const more = usePublicTests(t?.track ?? null, 5)
  const others = (more.data ?? []).filter((x) => x.slug !== slug).slice(0, 3)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [params] = useSearchParams()
  const apply = useMemo(() => readApply(params), [params])
  const member = kind === 'member'
  // Coming back to a test already started or finished from the partner's page: make sure it is tied to that job.
  const existing = t?.attempt?.id
  useEffect(() => { if (apply && existing) void bindAttempt(existing, apply).catch(() => undefined) }, [apply, existing])
  const needsName = !member
  // The test is one step of a job application when it was opened from a job.
  const forJob = Boolean(apply) || Boolean(rememberedJob())

  async function start(retake = false) {
    setBusy(true); setError('')
    try {
      const k = await ensureSession()
      const id = await startFromLink(slug, k === 'guest' ? { name, email } : undefined, retake)
      // Came from a partner's job page: tie this attempt to that job and applicant before the test begins.
      if (apply) { try { await bindAttempt(id, apply) } catch { /* the test still works, it just will not report back */ } }
      navigate(`/take/${id}`)
    } catch (e) {
      setError(
        e instanceof TestError ? e.message
          : e instanceof Error && e.message === 'GUEST_OFF' ? 'Taking a test without an account is not switched on yet. Please create a free account to continue.'
          : 'Could not start. Please try again.',
      )
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3">
          <Logo />
          <nav className="flex items-center gap-2 sm:gap-4">
            {member ? (
              <Link to="/app" className="font-semibold text-muted hover:text-ink">My dashboard</Link>
            ) : (
              <>
                <Link to="/login" className="whitespace-nowrap font-semibold text-muted hover:text-ink">Log in</Link>
                <ButtonLink to="/start?path=prepare" className="whitespace-nowrap !px-5 !py-2.5"><span className="sm:hidden">Sign up</span><span className="hidden sm:inline">Create free account</span></ButtonLink>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-10 sm:py-14">
        {preview.isLoading || kind === 'loading' ? (
          <p className="text-lg text-muted" role="status">Loading…</p>
        ) : !t ? (
          <div className="max-w-xl">
            <h1 className="text-4xl">We could not find that test</h1>
            <p className="mb-6 mt-3 text-lg text-muted">Check the link, or ask the person who sent it. It may have been closed.</p>
            <ButtonLink to="/">Go to JobPrep</ButtonLink>
          </div>
        ) : (
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
            <section className="fade-up">
              <p className="text-xs font-bold uppercase tracking-wide text-muted">{t.company ? `Interview test from ${t.company}` : 'Interview test'}</p>
              <h1 className="mt-3 text-4xl leading-[1.05] sm:text-5xl">{t.title}</h1>
              <div className="mt-4 flex flex-wrap gap-2"><span className={chip}>{trackName(t.track)}</span><span className={chip}>{LEVEL[t.level] ?? t.level}</span>{t.difficulty ? <span className={chip}><Stars level={t.difficulty} size={12} /></span> : null}</div>

              {forJob && (
                <p className="mt-6 max-w-xl rounded-2xl border border-ink px-4 py-3 font-semibold">
                  This test is one step of your application. You are not done after it. If you pass, remember to send your application.
                </p>
              )}

              <div className="mt-8 grid max-w-xl gap-6">
                <Block title="What this test is">
                  {t.questions === 0
                    ? <p>{t.code ? 'A hands-on test. You work through real situations for this job, then write code. There are no trick questions. We look at how you decide and how you solve problems.' : 'A hands-on test. You are put in a real situation for this job and you make a series of decisions, one at a time. There are no trick questions. We look at how you decide.'}</p>
                    : <p>{t.questions} questions about the skills this job needs.</p>}
                </Block>
                <Block title="Before you start">
                  <ul className="space-y-2">
                    <Item>{t.duration_minutes ? (t.questions === 0 ? `It takes about ${t.duration_minutes} minutes. The clock keeps running once you start, so begin when you can finish.` : `You have ${t.duration_minutes} minutes. The timer starts when you press Start and cannot be paused.`) : 'There is no time limit.'}</Item>
                    <Item>{t.max_attempts > 1 ? `You can take it ${t.max_attempts} times (${t.max_attempts - 1} ${t.max_attempts === 2 ? 'retake' : 'retakes'}).` : 'You can take it once, so do it in one sitting.'}{t.pass_mark > 0 && ` The pass mark is ${t.pass_mark}%.`}</Item>
                    <Item>Your answers save as you go. If your connection drops, open the same link and carry on.</Item>
                    <Item>Use a phone or laptop with a steady connection. Find somewhere quiet.</Item>
                  </ul>
                </Block>
                {t.questions > 0 && (
                  <Block title="What we record">
                    <p>If you leave the tab or paste text into an answer, it is noted. Copying the questions is switched off. The person who sent you the test sees your name, your score and these notes.</p>
                  </Block>
                )}
              </div>
              {!member && (
                <p className="mt-6 max-w-xl text-sm text-muted">
                  As a guest, the person who sent the test sees only your name and your result. If you make a profile with your skills and projects, they see that next to your result too.
                </p>
              )}

              <div className="mt-12 hidden border-t border-line pt-8 lg:block">
                <WhyJobPrep member={member} />
              </div>
            </section>

            <aside className="lg:sticky lg:top-8 lg:self-start">
              <div className="rounded-3xl border border-line bg-white p-6">
                {t.own ? (
                  <p role="alert" className="font-semibold text-accent">This is your own test. Share the link with candidates instead.</p>
                ) : t.attempt ? (
                  t.attempt.status === 'in_progress' ? (
                    <>
                      <h2 className="text-2xl leading-tight">Pick up where you left off</h2>
                      <Button className="mt-5 w-full" onClick={() => navigate(`/take/${t.attempt!.id}`)}>Continue the test</Button>
                    </>
                  ) : (
                    <>
                      <h2 className="text-2xl leading-tight">You have taken this test</h2>
                      <p className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-leaf-soft px-3 py-1 text-xs font-bold uppercase tracking-wide text-leaf">✓ Taken</span>
                        {t.attempt.percent !== null && <span className="text-lg font-extrabold">{t.attempt.percent}%</span>}
                        {t.attempt.passed !== null && <span className="text-muted">{t.attempt.passed ? 'Passed' : `Below the ${t.pass_mark}% pass mark`}</span>}
                      </p>
                      <p className="mt-2 text-sm text-muted">
                        {t.attempts_used === 1 ? 'Attempt' : 'Attempts'} used: {t.attempts_used} of {t.max_attempts}
                        {t.attempt.submitted_at ? ` · last on ${new Date(t.attempt.submitted_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                      </p>
                      <Button className="mt-5 w-full" variant="ghost" onClick={() => navigate(`/take/${t.attempt!.id}`)}>See my result</Button>
                      {t.attempts_used < t.max_attempts ? (
                        confirming ? (
                          <div role="alertdialog" aria-label="Confirm retake" className="mt-5 rounded-2xl bg-chip p-4">
                            <p className="font-extrabold">Retake this test?</p>
                            <p className="mt-1 text-sm text-muted">
                              This starts a new attempt{t.duration_minutes ? ` and the ${t.duration_minutes}-minute timer begins straight away` : ''}.
                              You will have {t.max_attempts - t.attempts_used - 1} {t.max_attempts - t.attempts_used - 1 === 1 ? 'retake' : 'retakes'} left afterwards.
                              The person who sent it can see your attempts.
                            </p>
                            {needsName && (
                              <div className="mt-3 space-y-3">
                                <input aria-label="Your name" placeholder="Your name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={input} />
                                <input aria-label="Email (optional)" placeholder="Email (optional)" type="email" maxLength={120} value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
                              </div>
                            )}
                            {error && <p role="alert" className="mt-3 text-sm font-semibold text-accent">{error}</p>}
                            <div className="mt-4 flex gap-3">
                              <Button className="flex-1" disabled={busy || (needsName && !name.trim())} onClick={() => void start(true)}>{busy ? 'Starting…' : 'Yes, retake'}</Button>
                              <Button className="flex-1" variant="ghost" disabled={busy} onClick={() => { setConfirming(false); setError('') }}>Not now</Button>
                            </div>
                          </div>
                        ) : (
                          <Button className="mt-3 w-full" onClick={() => setConfirming(true)}>Retake ({t.max_attempts - t.attempts_used} left)</Button>
                        )
                      ) : (
                        <p className="mt-4 text-sm text-muted">You have used all your attempts on this test.</p>
                      )}
                    </>
                  )
                ) : (
                  <form onSubmit={(e) => { e.preventDefault(); if (!needsName || name.trim()) void start() }}>
                    <h2 className="text-2xl leading-tight">{member ? 'Ready when you are' : 'Take it now. No account needed.'}</h2>
                    {needsName && (
                      <div className="mt-5 space-y-4">
                        <div>
                          <label htmlFor="g-name" className="text-sm font-semibold">Your name</label>
                          <input id="g-name" required maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={`${input} mt-1.5`} />
                        </div>
                        <div>
                          <label htmlFor="g-email" className="text-sm font-semibold">Email <span className="font-normal text-muted">optional, so they can reply to you</span></label>
                          <input id="g-email" type="email" maxLength={120} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${input} mt-1.5`} />
                        </div>
                      </div>
                    )}
                    {error && <p role="alert" className="mt-4 text-sm font-semibold text-accent">{error}</p>}
                    <Button type="submit" className="mt-6 w-full" disabled={busy || (needsName && !name.trim())}>{busy ? 'Starting…' : 'Start the test'}</Button>
                    {!member && <p className="mt-4 text-center text-sm text-muted">You can save your result with a free account afterwards.</p>}
                  </form>
                )}
              </div>
            </aside>

            <div className="lg:hidden"><WhyJobPrep member={member} /></div>

            {others.length > 0 && (
              <section className="lg:col-span-2" aria-label="More tests">
                <h2 className="text-2xl">More tests like this</h2>
                <ul className="mt-4 grid gap-4 md:grid-cols-3">{others.map((o) => <PublicTestCard key={o.slug} t={o} />)}</ul>
              </section>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-muted">
          <p>Hiring? <Link to="/start?path=hire" className="font-semibold text-ink underline">Send candidates your own test</Link>, free.</p>
          <p className="flex gap-4"><Link to="/terms" className="hover:text-ink">Terms</Link><Link to="/privacy" className="hover:text-ink">Privacy</Link></p>
        </div>
      </footer>
    </div>
  )
}

function WhyJobPrep({ member }: { member: boolean }) {
  if (member) return null
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wide text-muted">Why people use JobPrep</p>
      <ul className="mt-4 space-y-4">
        {REASONS.map(([h, p]) => (
          <li key={h}><p className="font-extrabold">{h}</p><p className="mt-0.5 text-muted">{p}</p></li>
        ))}
      </ul>
      <ButtonLink to="/start?path=prepare" variant="ghost" className="mt-6">Create your free account</ButtonLink>
    </div>
  )
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <section><h2 className="text-xs font-bold uppercase tracking-wide text-muted">{title}</h2><div className="mt-2 text-lg leading-snug">{children}</div></section>
}
function Item({ children }: { children: React.ReactNode }) {
  return <li className="flex gap-3"><span className="mt-2.5 h-2 w-2 shrink-0 rounded-full bg-leaf" />{children}</li>
}

import { trackName } from '../../../../packages/shared/src/index'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Logo from '../components/Logo'
import ScoreRing from '../components/ScoreRing'
import Stars from '../components/Stars'
import { Button, ButtonLink } from '../components/Button'
import { ensureSession, useSessionKind } from '../lib/guest'
import { joinChallenge, rememberChallenge, tierOf, useSharePreview } from '../lib/share'
import type { KindOfShare } from '../lib/share'
import { startFromLink, startPractice, TestError } from '../lib/tests'

const LEVEL: Record<string, string> = { entry: 'Entry', junior: 'Junior', mid: 'Mid-level', senior: 'Senior', lead: 'Lead' }
const chip = 'rounded-full bg-chip px-3 py-1 text-xs font-bold uppercase tracking-wide'
const input = 'w-full rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink'

const PULL = [
  ['Know where you stand', 'Every test shows which topics you know well and which ones to work on.'],
  ['Practise without pressure', 'Short practice tests that explain the reason behind every answer.'],
  ['Get found', 'Turn on visibility and recruiters hiring for your role can see your profile and scores.'],
]

/**
 * What a shared score or a challenge link opens. Open to everyone, no account needed.
 * `c` is a dare to beat the score, `r` is someone showing theirs. Both lead to the same test.
 */
export default function ShareLanding({ kind }: { kind: KindOfShare }) {
  const { code = '' } = useParams()
  const navigate = useNavigate()
  const session = useSessionKind()
  const q = useSharePreview(code)
  const s = q.data
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const member = session === 'member'
  const real = s?.mode === 'real'
  const needsName = real && !member
  const who = s?.name.trim() || 'Someone'

  async function start() {
    if (!s) return
    setBusy(true); setError('')
    try {
      const k = await ensureSession()
      const id = real
        ? await startFromLink(s.slug!, k === 'guest' ? { name, email: '' } : undefined, true)
        : await startPractice(s.template_id!)
      rememberChallenge(s.code)
      await joinChallenge(s.code, id)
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
        {q.isLoading || session === 'loading' ? (
          <p className="text-lg text-muted" role="status">Loading…</p>
        ) : !s ? (
          <div className="max-w-xl">
            <h1 className="text-4xl">We could not find that link</h1>
            <p className="mb-6 mt-3 text-lg text-muted">Check it with the person who sent it.</p>
            <ButtonLink to="/">Go to JobPrep</ButtonLink>
          </div>
        ) : (
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
            <section className="fade-up">
              <p className="text-xs font-bold uppercase tracking-wide text-muted">{kind === 'c' ? `${who} challenges you` : `${who} just scored`}</p>
              <div className="mt-5 flex flex-wrap items-center gap-6 sm:gap-8">
                <ScoreRing percent={s.percent} size={150} />
                <div className="min-w-0 flex-1" style={{ minWidth: '14rem' }}>
                  <span className="rounded-full bg-leaf-soft px-3 py-1 text-xs font-bold uppercase tracking-wide text-leaf">{tierOf(s.percent)}</span>
                  <h1 className="mt-3 text-4xl leading-[1.05] sm:text-5xl">{kind === 'c' ? `Think you can beat ${s.percent}%?` : `${s.percent}% on this test.`}</h1>
                </div>
              </div>

              <p className="mt-8 text-xl font-bold leading-snug">{s.title}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className={chip}>{trackName(s.track)}</span><span className={chip}>{LEVEL[s.level] ?? s.level}</span>
                {s.difficulty ? <span className={chip}><Stars level={s.difficulty} size={12} /></span> : null}
              </div>
              <ul className="mt-6 space-y-3 text-lg">
                {s.questions > 0 && <li className="flex gap-3"><span className="mt-2.5 h-2 w-2 shrink-0 rounded-full bg-leaf" />{s.questions} questions.</li>}
                <li className="flex gap-3"><span className="mt-2.5 h-2 w-2 shrink-0 rounded-full bg-leaf" />{s.minutes ? `${s.minutes} minutes, and the timer cannot be paused.` : 'No time limit.'}</li>
                {s.plays > 0 && <li className="flex gap-3"><span className="mt-2.5 h-2 w-2 shrink-0 rounded-full bg-leaf" />{s.plays} {s.plays === 1 ? 'person has' : 'people have'} taken it from this link{s.beaten > 0 ? `, ${s.beaten} scored higher.` : '. No one has beaten it yet.'}</li>}
              </ul>

              <div className="mt-12 hidden border-t border-line pt-8 lg:block"><Pull member={member} /></div>
            </section>

            <aside className="lg:sticky lg:top-8 lg:self-start">
              <div className="rounded-3xl border border-line bg-white p-6">
                {!s.open ? (
                  <>
                    <h2 className="text-2xl leading-tight">This test is closed</h2>
                    <p className="mt-2 text-muted">The score is still real, but you cannot take this one any more.</p>
                    <ButtonLink to="/start?path=prepare" className="mt-5 w-full">Practise something else</ButtonLink>
                  </>
                ) : (
                  <form onSubmit={(e) => { e.preventDefault(); if (!needsName || name.trim()) void start() }}>
                    <h2 className="text-2xl leading-tight">{kind === 'c' ? `Take it and see how you compare` : 'Try it yourself'}</h2>
                    {needsName && (
                      <div className="mt-5">
                        <label htmlFor="c-name" className="text-sm font-semibold">Your name</label>
                        <input id="c-name" required maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={`${input} mt-1.5`} />
                      </div>
                    )}
                    {error && <p role="alert" className="mt-4 text-sm font-semibold text-accent">{error}</p>}
                    <Button type="submit" className="mt-6 w-full" disabled={busy || (needsName && !name.trim())}>{busy ? 'Starting…' : kind === 'c' ? 'Take the challenge' : 'Start the test'}</Button>
                    <p className="mt-4 text-center text-sm text-muted">{member ? 'Your score is saved to your account.' : 'No account needed. You can save your score afterwards.'}</p>
                  </form>
                )}
              </div>
            </aside>

            <div className="lg:hidden"><Pull member={member} /></div>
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

function Pull({ member }: { member: boolean }) {
  if (member) return null
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wide text-muted">More than a score</p>
      <ul className="mt-4 space-y-4">
        {PULL.map(([h, p]) => <li key={h}><p className="font-extrabold">{h}</p><p className="mt-0.5 text-muted">{p}</p></li>)}
      </ul>
      <ButtonLink to="/start?path=prepare" variant="ghost" className="mt-6">Create your free account</ButtonLink>
    </div>
  )
}

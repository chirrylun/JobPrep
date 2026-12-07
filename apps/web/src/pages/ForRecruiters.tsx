import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import SiteHeader from '../components/SiteHeader'
import SiteFooter from '../components/SiteFooter'
import Reveal from '../components/Reveal'
import { ButtonLink } from '../components/Button'
import { BUSINESS_PLAN, PLANS, PRO_CV_OPENS, PRO_TEST_LIMIT, TRIAL_DAYS } from '../../../../packages/shared/src/index'

const HIRE = '/start?path=hire'
const eyebrow = 'inline-block rounded-full bg-accent-soft px-4 py-1.5 text-sm font-semibold normal-case tracking-normal'
const card = 'rounded-[28px] border border-line bg-white p-6 shadow-[0_1px_2px_rgba(35,31,32,0.04),0_12px_32px_-12px_rgba(35,31,32,0.12)] sm:p-7'
const kicker = 'text-xs font-bold uppercase tracking-wide text-muted'
const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`

/** True once the element has scrolled into view. Everything shows straight away without IntersectionObserver. */
function useInView<T extends Element>(threshold = 0.3) {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { threshold })
    io.observe(el)
    return () => io.disconnect()
  }, [threshold])
  return [ref, seen] as const
}

/** Counts up to a number. Shows the number at once if the person asked for less motion. */
function CountUp({ to, delay = 0, run = true }: { to: number; delay?: number; run?: boolean }) {
  const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const [n, setN] = useState(still ? to : 0)
  useEffect(() => {
    if (still || !run) return
    let raf = 0
    const start = performance.now() + delay * 1000
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 900))
      setN(Math.round(to * (1 - Math.pow(1 - t, 3))))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, delay, run, still])
  return <>{n}</>
}

/** Big two-tone heading: first line ink, second line orange. */
function Title({ top, bottom, className = '' }: { top: string; bottom: string; className?: string }) {
  return (
    <h2 className={`text-4xl sm:text-5xl ${className}`}>
      {top}<br /><span className="text-accent">{bottom}</span>
    </h2>
  )
}

const Icon = ({ children }: { children: ReactNode }) => (
  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)

const Check = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" className="mt-0.5 shrink-0" aria-hidden="true">
    <circle cx="12" cy="12" r="12" fill="#e4572e" /><path d="m7 12.5 3.2 3.2L17 8.8" fill="none" stroke="#fdfcfa" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/* ---------- Hero leaderboard ---------- */

const BOARD = [
  { name: 'Amaka O.', pct: 94 },
  { name: 'Tunde A.', pct: 88 },
  { name: 'Chidi E.', pct: 82 },
  { name: 'Zainab M.', pct: 60 },
  { name: 'Seun K.', pct: 37 },
]

function Leaderboard() {
  const row = (r: (typeof BOARD)[number], i: number) => {
    const out = i >= 3
    const delay = 0.5 + i * 0.28
    return (
      <li key={r.name} className={`lb-row flex items-center gap-4 py-3.5 ${out ? 'opacity-55' : ''}`} style={{ animationDelay: `${delay}s` }}>
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${i === 0 ? 'bg-ink text-paper' : 'bg-chip text-muted'}`} aria-label={`Rank ${i + 1}`}>{i + 1}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-[15px] font-semibold">{r.name}</span>
            <span className="text-[15px] font-bold tabular-nums"><CountUp to={r.pct} delay={delay + 0.1} />%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-chip">
            <div className={`bar-grow h-1.5 rounded-full ${i === 0 ? 'bg-leaf' : 'bg-leaf/55'}`} style={{ width: `${r.pct}%`, animationDelay: `${delay + 0.1}s` }} />
          </div>
        </div>
      </li>
    )
  }
  return (
    <div className={card} role="group" aria-label="Sample results for a backend developer test, ranked best first">
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-full bg-chip px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-muted">Top scores</span>
        <span className="rounded-full bg-leaf-soft px-3 py-1 text-xs font-bold text-leaf">Backend test</span>
      </div>
      <ul className="mt-4 divide-y divide-line">
        {BOARD.slice(0, 3).map((r, i) => row(r, i))}
        <li className="lb-row flex items-center gap-3 py-3 text-[11px] font-bold uppercase tracking-wider text-muted" style={{ animationDelay: '1.4s' }}>
          <span className="flex-1 border-t border-dashed border-muted/50" />Not shortlisted<span className="flex-1 border-t border-dashed border-muted/50" />
        </li>
        {BOARD.slice(3).map((r, i) => row(r, i + 3))}
      </ul>
      <p className="mt-4 text-xs text-muted">Names and scores used here are not real.</p>
    </div>
  )
}

/* ---------- Problem ---------- */

const PROBLEMS = [
  {
    title: 'So many applications',
    text: 'Each one has to be read by a person.',
    icon: <Icon><path d="M7 3h8l4 4v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M15 3v4h4M9 12h6M9 16h6" /></Icon>,
  },
  {
    title: 'No first filter',
    text: 'Low quality applicants get through to review.',
    icon: <Icon><path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z" /></Icon>,
  },
  {
    title: 'Valuable time lost',
    text: 'Your best people end up on calls that go nowhere.',
    icon: <Icon><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" /></Icon>,
  },
]

/* ---------- How it works ---------- */

const STEPS = [
  ['Create a test', 'Pick the topics that matter for the role.'],
  ['Share the link', 'Put it in your job post. Applicants take it first.'],
  ['Start from the top', 'Results come back ranked, best first.'],
]

const OPTIONS = ['200 OK', '201 Created', '204 No Content']

/** What an applicant sees: the real test screen, in small. */
function TestMock() {
  const [ref, seen] = useInView<HTMLDivElement>(0.4)
  const [left, setLeft] = useState(18 * 60 + 42)
  useEffect(() => {
    if (!seen) return
    const t = setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000)
    return () => clearInterval(t)
  }, [seen])
  const mmss = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
  return (
    <div ref={ref} className="relative mx-auto w-full max-w-md">
      <div className={card} aria-hidden="true">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className={kicker}>Backend developer test</p>
            <p className="mt-1 text-sm text-muted">Question 2 of 5</p>
          </div>
          <p className="rounded-full bg-chip px-4 py-1.5 text-lg font-extrabold tabular-nums">{mmss}</p>
        </div>
        <div className="mt-3 h-1.5 rounded-full bg-chip">
          <div className="h-1.5 rounded-full bg-ink transition-all duration-700" style={{ width: seen ? '40%' : '20%' }} />
        </div>
        <h3 className="mt-6 text-xl font-extrabold leading-snug tracking-tight">Which status code should an API return when a new record is created?</h3>
        <div className="mt-5 space-y-2.5">
          {OPTIONS.map((o, i) => {
            const on = i === 1 && seen
            return (
              <div key={o} className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 transition-colors duration-500 ${on ? 'border-ink bg-chip' : 'border-line bg-white'}`} style={{ transitionDelay: on ? '1.1s' : '0s' }}>
                <span className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border transition-colors duration-500 ${on ? 'border-ink' : 'border-muted/60'}`} style={{ transitionDelay: on ? '1.1s' : '0s' }}>
                  <span className={`h-2 w-2 rounded-full bg-ink transition-opacity duration-500 ${on ? 'opacity-100' : 'opacity-0'}`} style={{ transitionDelay: on ? '1.1s' : '0s' }} />
                </span>
                <span className="leading-snug">{o}</span>
              </div>
            )
          })}
        </div>
        <div className="mt-6 flex items-center gap-3">
          <span className="inline-flex rounded-full border border-line bg-white px-6 py-3 text-base font-semibold">Back</span>
          <span className="pulse-ring inline-flex rounded-full bg-ink px-6 py-3 text-base font-semibold text-paper">Next</span>
        </div>
      </div>
      <div className="float-slow absolute -bottom-5 -left-3 rounded-2xl bg-ink px-4 py-2.5 text-sm font-semibold text-paper sm:-left-8" aria-hidden="true">
        jobsprep.online/t/backend-dev
      </div>
    </div>
  )
}

/* ---------- Quality ---------- */

const QUALITY = [
  ['Best applicants first', 'You get only the strongest applicants before reading a single cv.', false],
  ['Strengths and weaknesses', 'You see their strengths and weaknesses before the first interview.', true],
  ['The right people hear about it', 'Matching candidates are emailed when you list a test.', false],
] as const

const TOPICS = [
  { name: 'Node.js', pct: 96, weak: false },
  { name: 'SQL', pct: 90, weak: false },
  { name: 'Testing', pct: 52, weak: true },
]

function CandidateMock() {
  const [ref, seen] = useInView<HTMLDivElement>(0.35)
  return (
    <div ref={ref} className={card} role="img" aria-label="Sample candidate. Strongest: Node.js 96 percent, SQL 90 percent. Weakest: Testing 52 percent.">
      <div className="flex items-start justify-between gap-3">
        <div><p className="text-2xl font-extrabold tracking-tight">Amaka O.</p><p className="mt-1 text-muted">Backend developer</p></div>
        <span className="rounded-full bg-accent-soft px-3 py-1 text-xs font-bold uppercase tracking-wide text-accent">Pro</span>
      </div>
      {(['Strongest', 'Weakest'] as const).map((label) => (
        <div key={label} className="mt-6">
          <p className={`mb-2 ${kicker}`}>{label}</p>
          {TOPICS.filter((t) => t.weak === (label === 'Weakest')).map((t, i) => (
            <div key={t.name} className="flex items-center gap-4 py-2">
              <span className="w-20 font-semibold sm:w-24">{t.name}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-chip">
                <span className={`block h-full rounded-full transition-transform duration-1000 ease-out ${t.weak ? 'bg-accent' : 'bg-leaf'}`} style={{ width: `${t.pct}%`, transformOrigin: 'left', transform: seen ? 'scaleX(1)' : 'scaleX(0)', transitionDelay: `${0.15 + i * 0.15}s` }} />
              </span>
              <span className="w-12 text-right font-bold tabular-nums">{t.pct}%</span>
            </div>
          ))}
        </div>
      ))}
      <p className="mt-5 text-sm text-muted">Sample candidate</p>
    </div>
  )
}

/* ---------- Plans ---------- */

const FREE = ['3 tests', 'First 5 results of each', 'Full scores, ranking and contact', 'A short preview in Discover']
const PRO = [
  `Run up to ${PRO_TEST_LIMIT} tests at once`,
  'See every result on every test',
  'See the strengths and weaknesses of each candidate',
  `Open up to ${PRO_CV_OPENS} full CVs a month, with work history and projects`,
]
const BUSINESS = [
  'Everything in Pro',
  'Unlimited tests',
  'Unlimited full CVs',
  'Team seats and priority support',
]

export default function ForRecruiters() {
  const p = PLANS.recruiter.ngn
  return (
    <div className="min-h-screen overflow-x-clip">
      <SiteHeader ctaTo={HIRE} ctaLabel="Start hiring" />

      {/* Side label, like a spine on the deck */}
      <p className="pointer-events-none fixed left-5 top-1/2 z-10 hidden -translate-y-1/2 text-xs font-bold uppercase tracking-[0.3em] text-muted [writing-mode:vertical-rl] rotate-180 2xl:block" aria-hidden="true">
        JobsPrep for recruiters
      </p>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-16 pt-10 sm:pt-14 lg:grid-cols-[1.05fr_1fr] lg:pb-24">
          <div>
            <p className={`${eyebrow} fade-up text-accent`}>For recruiters</p>
            <h1 className="fade-up mt-6 text-5xl sm:text-6xl lg:text-7xl">
              Screen applicants<br /><span className="text-accent">before you read a single CV.</span>
            </h1>
            <p className="fade-up mt-7 max-w-xl text-xl leading-relaxed text-muted" style={{ animationDelay: '0.1s' }}>
              With just one test link in your job post, applicants are ranked by how they do, with the best first, so you only read the CVs worth your time.
            </p>
            <div className="fade-up mt-9 flex flex-wrap items-center gap-3" style={{ animationDelay: '0.2s' }}>
              <ButtonLink to={HIRE} >Start free as a recruiter</ButtonLink>
              <a href="#how" className="rounded-full px-5 py-3 text-base font-semibold hover:bg-chip">See how it works</a>
            </div>
            <p className="fade-up mt-4 text-sm text-muted" style={{ animationDelay: '0.3s' }}>No card needed. {TRIAL_DAYS}-day Pro trial when you want more.</p>
          </div>
          <Leaderboard />
        </section>

        {/* Problem */}
        <section className="bg-chip">
          <div className="mx-auto max-w-6xl px-5 py-16 lg:py-24">
            <Reveal><Title top="The" bottom="Problem" /></Reveal>
            <Reveal delay={0.1}><p className="mt-5 max-w-2xl text-lg leading-relaxed">Every job posting bring in a flood of CVs, and <span className="text-accent">no way to filter out the weak ones</span> before someone has  to read them.</p></Reveal>
            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {PROBLEMS.map((c, i) => (
                <Reveal key={c.title} delay={0.1 + i * 0.12} className="h-full">
                  <div className="h-full rounded-[28px] bg-ink p-7 text-paper transition hover:-translate-y-1">
                    <span className="text-accent">{c.icon}</span>
                    <h3 className="mt-8 text-xl font-extrabold text-paper">{c.title}</h3>
                    <p className="mt-2 text-lg leading-relaxed text-paper/75">{c.text}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Solution */}
        <section id="how" className="scroll-mt-20">
          <div className="mx-auto grid max-w-6xl items-center gap-16 px-5 py-20 lg:grid-cols-2 lg:py-28">
            <div>
              <Reveal><Title top="The" bottom="Solution" /></Reveal>
              <Reveal delay={0.1}><p className="mt-5 max-w-lg text-lg leading-relaxed">Filter applicants with a test for the role as the first screen. <span className="text-accent">Only the people who do well are shortlisted.</span></p></Reveal>
              <ol className="mt-10 space-y-3">
                {STEPS.map(([t, d], i) => (
                  <Reveal key={t} delay={0.15 + i * 0.12}>
                    <li className="flex items-start gap-5 rounded-3xl bg-chip p-5">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-paper">{i + 1}</span>
                      <div><h3 className="text-xl font-extrabold">{t}</h3><p className="mt-1 text-lg text-muted">{d}</p></div>
                    </li>
                  </Reveal>
                ))}
              </ol>
            </div>
            <Reveal delay={0.2}><TestMock /></Reveal>
          </div>
        </section>

        {/* Quality */}
        <section className="bg-chip">
          <div className="mx-auto grid max-w-6xl items-center gap-16 px-5 py-20 lg:grid-cols-[1fr_1fr] lg:py-28">
            <div>
              <Reveal><Title top="Quality" bottom="you can see." /></Reveal>
              <ul className="mt-8">
                {QUALITY.map(([t, d, pro], i) => (
                  <Reveal key={t} delay={0.1 + i * 0.1}>
                    <li className="border-t border-ink/15 py-5">
                      <h3 className="text-xl font-extrabold">{t}</h3>
                      <p className="mt-1.5 text-lg text-muted">{pro && <span className="font-bold text-accent">Pro. </span>}{d}</p>
                    </li>
                  </Reveal>
                ))}
              </ul>
            </div>
            <Reveal delay={0.15}><CandidateMock /></Reveal>
          </div>
        </section>

        {/* Plans */}
        <section className="mx-auto max-w-6xl px-5 py-16 lg:py-24">
          <Reveal><Title top="Start free." bottom="Go Pro when you need more." /></Reveal>
          <div className="mt-12 grid items-start gap-6 lg:grid-cols-[0.8fr_1.2fr_0.8fr]">
            <Reveal delay={0.1}>
              <div className="rounded-[28px] border border-line p-7">
                <h3 className="text-3xl font-extrabold">Free</h3>
                <p className="mt-2 text-lg text-muted">Try it on a real role.</p>
                <ul className="mt-6 space-y-3 text-lg">
                  {FREE.map((f) => <li key={f} className="flex gap-3 text-muted"><Check />{f}</li>)}
                </ul>
                <ButtonLink to={HIRE} variant="ghost" className="mt-8 w-full">Start free</ButtonLink>
              </div>
            </Reveal>
            <Reveal delay={0.2}>
              <div className="rounded-[28px] bg-ink p-7 text-paper sm:p-9">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <h3 className="text-3xl font-extrabold text-paper">Pro</h3>
                  <div className="sm:text-right">
                    <p className="text-2xl font-extrabold tracking-tight text-accent">{naira(p[1])} <span className="text-base font-semibold text-paper/70">a month</span></p>
                    <p className="mt-1 text-paper/70">{TRIAL_DAYS}-day free trial</p>
                  </div>
                </div>
                <ul className="mt-7 space-y-3.5 text-lg">
                  {PRO.map((f) => <li key={f} className="flex gap-3"><Check />{f}</li>)}
                </ul>
                <p className="mt-6 text-sm text-paper/60">{naira(p[3])} for 3 months · {naira(p[12])} for 12 months</p>
                <ButtonLink to={HIRE} className="mt-8 w-full !bg-accent !text-white hover:!bg-[#cf4a24] sm:w-auto">Start {TRIAL_DAYS}-day free trial</ButtonLink>
              </div>
            </Reveal>
            <Reveal delay={0.3}>
              <div className="rounded-[28px] border border-line p-7">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-3xl font-extrabold">{BUSINESS_PLAN.name}</h3>
                  <span className="rounded-full bg-chip px-3 py-1 text-xs font-bold uppercase tracking-wide">Coming soon</span>
                </div>
                <p className="mt-2 text-lg text-muted">For teams that hire all the time. {naira(BUSINESS_PLAN.ngn[1])} a month.</p>
                <ul className="mt-6 space-y-3 text-lg">
                  {BUSINESS.map((f) => <li key={f} className="flex gap-3 text-muted"><Check />{f}</li>)}
                </ul>
              </div>
            </Reveal>
          </div>
        </section>

        {/* Close */}
        <section className="px-3 pb-12 sm:px-5">
          <Reveal>
            <div className="mx-auto max-w-6xl rounded-[28px] bg-accent-soft px-6 py-14 text-center sm:px-12 sm:py-20">
              <p className={`${eyebrow} text-accent`}>Next step</p>
              <h2 className="mx-auto mt-6 max-w-3xl text-balance text-4xl sm:text-5xl">Pick a role. <span className="text-accent">Create the test.</span></h2>
              <p className="mx-auto mt-5 max-w-xl text-lg text-muted">Create your first test free and put the link in your next job post.</p>
              <ButtonLink to={HIRE} className="mt-8">Start hiring</ButtonLink>
              <p className="mt-5 text-sm text-muted">Already have an account? <Link to="/login" className="font-semibold text-ink underline">Log in</Link></p>
            </div>
          </Reveal>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

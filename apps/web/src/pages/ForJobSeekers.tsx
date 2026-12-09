import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import SiteHeader from '../components/SiteHeader'
import SiteFooter from '../components/SiteFooter'
import Reveal from '../components/Reveal'
import { ButtonLink } from '../components/Button'
import { PLANS, TRIAL_DAYS } from '../../../../packages/shared/src/index'

const START = '/start?path=prepare'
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
function CountUp({ to, delay = 0 }: { to: number; delay?: number }) {
  const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const [n, setN] = useState(still ? to : 0)
  useEffect(() => {
    if (still) return
    let raf = 0
    const start = performance.now() + delay * 1000
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 900))
      setN(Math.round(to * (1 - Math.pow(1 - t, 3))))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, delay, still])
  return <>{n}</>
}

/** Big two-tone heading: first line ink, second line orange. */
function Title({ top, bottom }: { top: string; bottom: string }) {
  return (
    <h2 className="text-4xl sm:text-5xl">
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

/* ---------- Hero: your score, and what to fix ---------- */

const FIX = [
  { name: 'Async JavaScript', pct: 48 },
  { name: 'Accessibility', pct: 55 },
  { name: 'Testing', pct: 61 },
]

function ScoreCard() {
  return (
    <div className={card} role="group" aria-label="Sample result for a frontend practise test, with the top 3 things to fix">
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-full bg-chip px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-muted">Your score</span>
        <span className="rounded-full bg-leaf-soft px-3 py-1 text-xs font-bold text-leaf">Frontend practise test</span>
      </div>
      <p className="lb-row mt-5 text-7xl font-extrabold leading-none tracking-tight" style={{ animationDelay: '0.4s' }}>
        <CountUp to={72} delay={0.5} />%
      </p>
      <p className="mt-2 text-muted">Up from 58% on your last try</p>
      <p className={`mt-7 ${kicker}`}>Top 3 things to fix</p>
      <ul className="mt-2 divide-y divide-line">
        {FIX.map((t, i) => (
          <li key={t.name} className="lb-row flex items-center gap-4 py-3.5" style={{ animationDelay: `${0.8 + i * 0.25}s` }}>
            <span className="w-32 shrink-0 text-[15px] font-semibold sm:w-36">{t.name}</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-chip">
              <span className="bar-grow block h-1.5 rounded-full bg-accent" style={{ width: `${t.pct}%`, animationDelay: `${0.9 + i * 0.25}s` }} />
            </span>
            <span className="w-11 text-right text-[15px] font-bold tabular-nums">{t.pct}%</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-muted">Scores used here are not real.</p>
    </div>
  )
}

/* ---------- Problem ---------- */

const PROBLEMS = [
  {
    title: 'Applying and hearing nothing',
    text: 'You send the CV. Nothing comes back, and you never find out why.',
    icon: <Icon><path d="M4 6h16v12H4zM4 7l8 6 8-6" /></Icon>,
  },
  {
    title: 'No idea what to fix',
    text: 'You cannot improve what you cannot see. Nobody tells you which topics are letting you down.',
    icon: <Icon><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4M11 8v3.5M11 14h.01" /></Icon>,
  },
  {
    title: 'A CV that looks like everyone else\'s',
    text: 'Anyone can write "strong skills" on a CV. A score is harder to fake.',
    icon: <Icon><path d="M7 3h8l4 4v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M15 3v4h4M9 12h6M9 16h6" /></Icon>,
  },
]

/* ---------- How it works ---------- */

const STEPS = [
  ['Tell us the job you want', 'Pick your role and level. We set up your practise around it.'],
  ['Practise for it', 'Answer real interview questions and take practise tests. Learn what you missed.'],
  ['Take real tests, get seen', 'Take tests from recruiters. Share your score if you choose. Recruiters reach out.'],
]

const OPTIONS = [
  { t: 'A <div> with a click on it', ok: false },
  { t: 'A <button> element', ok: true },
  { t: 'A <span> with a pointer cursor', ok: false },
]

/** A question with the reason shown after you answer. */
function QuestionMock() {
  const [ref, seen] = useInView<HTMLDivElement>(0.4)
  return (
    <div ref={ref} className="relative mx-auto w-full max-w-md">
      <div className={card} aria-hidden="true">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className={kicker}>Frontend practise test</p>
            <p className="mt-1 text-sm text-muted">Question 2 of 5</p>
          </div>
          <span className="rounded-full bg-chip px-3 py-1 text-xs font-bold uppercase tracking-wide text-muted">Practise</span>
        </div>
        <div className="mt-3 h-1.5 rounded-full bg-chip">
          <div className="h-1.5 rounded-full bg-ink transition-all duration-700" style={{ width: seen ? '40%' : '20%' }} />
        </div>
        <h3 className="mt-6 text-xl font-extrabold leading-snug tracking-tight">Which element should you use for something that is clicked to do an action?</h3>
        <div className="mt-5 space-y-2.5">
          {OPTIONS.map((o) => {
            const on = o.ok && seen
            return (
              <div key={o.t} className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 transition-colors duration-500 ${on ? 'border-leaf bg-leaf-soft' : 'border-line bg-white'}`} style={{ transitionDelay: on ? '1s' : '0s' }}>
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold transition-colors duration-500 ${on ? 'bg-leaf text-white' : 'border border-muted/60 text-transparent'}`} style={{ transitionDelay: on ? '1s' : '0s' }}>✓</span>
                <span className="leading-snug">{o.t}</span>
              </div>
            )
          })}
        </div>
        <div className={`mt-5 flex gap-3 rounded-2xl bg-chip px-4 py-3.5 text-sm leading-relaxed transition-all duration-700 ${seen ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'}`} style={{ transitionDelay: seen ? '1.5s' : '0s' }}>
          <p className="text-muted"><strong className="text-ink">Why:</strong> a real button works with the keyboard and screen readers without extra work.</p>
        </div>
      </div>
      <div className="float-slow absolute -bottom-5 -left-3 rounded-2xl bg-ink px-4 py-2.5 text-sm font-semibold text-paper sm:-left-8" aria-hidden="true">
        Learn what you missed
      </div>
    </div>
  )
}

/* ---------- Advantages ---------- */

const ADVANTAGES = [
  ['Real interview questions', 'Questions from real interviews, for the job you want, from entry level to lead.', false],
  ['A score at the end of every test', 'A number you can build on, and one you can retake to beat.', false],
  ['Tips on what to expect, what to fix and what to avoid', 'Every answer comes with the reason behind it.', false],
  ['Real tests from recruiters', 'Take the same tests companies use, when they post a role.', false],
  ['You choose who sees your score', 'Only you, until you decide to share it. Switch it off anytime.', false],
  ['Reply to recruiters', 'When someone reaches out, you answer them from your account.', false],
] as const

const VISIBLE = [
  { name: 'Frontend developer', pct: 72 },
  { name: 'React', pct: 88 },
  { name: 'Accessibility', pct: 55 },
]

function ProfileMock() {
  const [ref, seen] = useInView<HTMLDivElement>(0.35)
  return (
    <div ref={ref} className={card} role="img" aria-label="Sample profile. Visible to recruiters. Frontend developer score 72 percent. Strongest topic React 88 percent.">
      <div className="flex items-start justify-between gap-3">
        <div><p className="text-2xl font-extrabold tracking-tight">Your profile</p><p className="mt-1 text-muted">Frontend developer · Mid level</p></div>
        <span className="flex items-center gap-2 rounded-full bg-leaf-soft px-3 py-1.5 text-xs font-bold text-leaf">
          <span className="h-2 w-2 rounded-full bg-leaf" />Visible to recruiters
        </span>
      </div>
      <p className={`mt-6 ${kicker}`}>Your scores</p>
      {VISIBLE.map((t, i) => (
        <div key={t.name} className="flex items-center gap-4 py-2">
          <span className="w-32 shrink-0 font-semibold sm:w-36">{t.name}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-chip">
            <span className={`block h-full rounded-full transition-transform duration-1000 ease-out ${t.pct < 60 ? 'bg-accent' : 'bg-leaf'}`} style={{ width: `${t.pct}%`, transformOrigin: 'left', transform: seen ? 'scaleX(1)' : 'scaleX(0)', transitionDelay: `${0.15 + i * 0.15}s` }} />
          </span>
          <span className="w-12 text-right font-bold tabular-nums">{t.pct}%</span>
        </div>
      ))}
      <div className="mt-5 rounded-2xl bg-chip px-4 py-3.5 text-sm text-muted">
        <strong className="text-ink">A recruiter wants to talk.</strong> Reply from your account when you are ready.
      </div>
      <p className="mt-4 text-sm text-muted">Sample profile</p>
    </div>
  )
}

/* ---------- Plans ---------- */

const FREE_LIST = PLANS.seeker.free
const PLUS_LIST = PLANS.seeker.paid

export default function ForJobSeekers() {
  const p = PLANS.seeker.ngn
  const name = PLANS.seeker.name
  return (
    <div className="min-h-screen overflow-x-clip">
      <SiteHeader ctaTo={START} ctaLabel="Start practising" />

      <p className="pointer-events-none fixed left-5 top-1/2 z-10 hidden -translate-y-1/2 text-xs font-bold uppercase tracking-[0.3em] text-muted [writing-mode:vertical-rl] rotate-180 2xl:block" aria-hidden="true">
        JobsPrep for job seekers
      </p>

      <main>
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-16 pt-10 sm:pt-14 lg:grid-cols-[1.05fr_1fr] lg:pb-24">
          <div>
            <p className={`${eyebrow} fade-up text-accent`}>For job seekers</p>
            <h1 className="fade-up mt-6 text-5xl sm:text-6xl lg:text-7xl">
              Practise for the job.<br /><span className="text-accent">Let your skills do the talking.</span>
            </h1>
            <p className="fade-up mt-7 max-w-xl text-xl leading-relaxed text-muted" style={{ animationDelay: '0.1s' }}>
              Try real interview questions and tests from real recruiters. Get a score, learn what you missed, and get better each time. Share your score when you are ready and recruiters reach out.
            </p>
            <div className="fade-up mt-9 flex flex-wrap items-center gap-3" style={{ animationDelay: '0.2s' }}>
              <ButtonLink to={START}>Start free as a job seeker</ButtonLink>
              <a href="#how" className="rounded-full px-5 py-3 text-base font-semibold hover:bg-chip">See how it works</a>
            </div>
            <p className="fade-up mt-4 text-sm text-muted" style={{ animationDelay: '0.3s' }}>No card needed. {TRIAL_DAYS}-day {name} trial when you want more.</p>
          </div>
          <ScoreCard />
        </section>

        {/* Problem */}
        <section className="bg-chip">
          <div className="mx-auto max-w-6xl px-5 py-16 lg:py-24">
            <Reveal><Title top="The" bottom="Problem" /></Reveal>
            <Reveal delay={0.1}><p className="mt-5 max-w-2xl text-lg leading-relaxed">Job hunting can feel like shouting into the dark. You apply, you wait, and <span className="text-accent">you never learn what to do better.</span></p></Reveal>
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
              <Reveal delay={0.1}><p className="mt-5 max-w-lg text-lg leading-relaxed">Practise the questions for your role, see your score, and fix what is weak. <span className="text-accent">Then take the real thing.</span></p></Reveal>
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
            <Reveal delay={0.2}><QuestionMock /></Reveal>
          </div>
        </section>

        {/* Advantages */}
        <section className="bg-chip">
          <div className="mx-auto grid max-w-6xl items-center gap-16 px-5 py-20 lg:grid-cols-[1fr_1fr] lg:py-28">
            <div>
              <Reveal><Title top="Progress" bottom="you can see." /></Reveal>
              <ul className="mt-8">
                {ADVANTAGES.map(([t, d], i) => (
                  <Reveal key={t} delay={0.08 + i * 0.07}>
                    <li className="border-t border-ink/15 py-5">
                      <h3 className="text-xl font-extrabold">{t}</h3>
                      <p className="mt-1.5 text-lg text-muted">{d}</p>
                    </li>
                  </Reveal>
                ))}
              </ul>
            </div>
            <Reveal delay={0.15}><ProfileMock /></Reveal>
          </div>
        </section>

        {/* Plans */}
        <section className="mx-auto max-w-6xl px-5 py-16 lg:py-24">
          <Reveal><Title top="Start free." bottom={`Go ${name} when you need more.`} /></Reveal>
          <div className="mt-12 grid items-start gap-6 lg:grid-cols-[0.8fr_1.2fr]">
            <Reveal delay={0.1}>
              <div className="rounded-[28px] border border-line p-7">
                <h3 className="text-3xl font-extrabold">Free</h3>
                <p className="mt-2 text-lg text-muted">Start today. No card.</p>
                <ul className="mt-6 space-y-3 text-lg">
                  {FREE_LIST.map((f) => <li key={f} className="flex gap-3 text-muted"><Check />{f}</li>)}
                </ul>
                <ButtonLink to={START} variant="ghost" className="mt-8 w-full">Start free</ButtonLink>
              </div>
            </Reveal>
            <Reveal delay={0.2}>
              <div className="rounded-[28px] bg-ink p-7 text-paper sm:p-9">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <h3 className="text-3xl font-extrabold text-paper">{name}</h3>
                  <div className="sm:text-right">
                    <p className="text-2xl font-extrabold tracking-tight text-accent">{naira(p[1])} <span className="text-base font-semibold text-paper/70">a month</span></p>
                    <p className="mt-1 text-paper/70">{TRIAL_DAYS}-day free trial</p>
                  </div>
                </div>
                <p className="mt-6 text-sm font-semibold text-paper/70">Everything in Free, plus:</p>
                <ul className="mt-3 space-y-3.5 text-lg">
                  {PLUS_LIST.map((f) => <li key={f} className="flex gap-3"><Check />{f}</li>)}
                </ul>
                <p className="mt-6 text-sm text-paper/60">{naira(p[3])} for 3 months · {naira(p[12])} for 12 months. Nothing renews by itself.</p>
                <ButtonLink to={START} className="mt-8 w-full !bg-accent !text-white hover:!bg-[#cf4a24] sm:w-auto">Start {TRIAL_DAYS}-day free trial</ButtonLink>
              </div>
            </Reveal>
          </div>
        </section>

        {/* Close */}
        <section className="px-3 pb-12 sm:px-5">
          <Reveal>
            <div className="mx-auto max-w-6xl rounded-[28px] bg-accent-soft px-6 py-14 text-center sm:px-12 sm:py-20">
              <p className={`${eyebrow} text-accent`}>Next step</p>
              <h2 className="mx-auto mt-6 max-w-3xl text-balance text-4xl sm:text-5xl">Tell us the job. <span className="text-accent">Take your first test.</span></h2>
              <p className="mx-auto mt-5 max-w-xl text-lg text-muted">Answer a few questions about the role you want, and see your first score in minutes.</p>
              <ButtonLink to={START} className="mt-8">Start practising</ButtonLink>
              <p className="mt-5 text-sm text-muted">Already have an account? <Link to="/login" className="font-semibold text-ink underline">Log in</Link> · Hiring? <Link to="/for-recruiters" className="font-semibold text-ink underline">For recruiters</Link></p>
            </div>
          </Reveal>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

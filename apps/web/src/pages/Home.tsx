import { Link } from 'react-router-dom'
import SiteHeader from '../components/SiteHeader'
import SiteFooter from '../components/SiteFooter'
import Reveal from '../components/Reveal'
import HeroTestCard from '../components/HeroTestCard'

const AUDIENCES = [
  {
    to: '/start?path=hire',
    tag: "I'm hiring",
    title: 'Find great talent, fast',
    text: 'Send a test to prospective candidates. See who did best. Talk to the ones who stand out.',
    cta: 'Start hiring',
  },
  {
    to: '/start?path=prepare',
    tag: "I'm getting ready",
    title: 'Practise for an interview',
    text: 'Try real interview questions and tests from real recruiters. Learn what you missed. Get better each time. Share your own interview questions.',
    cta: 'Start practising',
  },
  {
    to: '/start?path=seen',
    tag: 'I want to be seen',
    title: 'Let your skills do the talking',
    text: "Take tests from real recruiters. Score high and stand out.",
    cta: 'Get noticed',
  },
]

const STEPS = [
  {
    who: 'If you are hiring for a role',
    items: ['Pick a template or create your test for the job', 'People take it', 'You shortlist only the best candidates'],
  },
  {
    who: 'If you are getting ready for a role',
    items: ['Tell us the job you want', 'Practise questions and take practise tests for it', 'Take real tests from recruiters when they post'],
  },
  {
    who: 'If you want to be seen for a role',
    items: ['Take real tests for your role', 'Choose to share your score', 'Recruiters see you and reach out'],
  },
]

const FAQ = [
  {
    q: 'What is a test?',
    a: 'A set of real job questions. You answer them, and you get a score. Companies use the same kind of test to see who is a good fit.',
  },
  {
    q: 'Who can see my score?',
    a: 'Only you, until you choose to share it. You decide whether recruiters can find you, and you can change it anytime.',
  },
  {
    q: 'What jobs can I practise for?',
    a: 'We are starting with frontend and backend developer jobs for now, from entry level to lead roles. More roles are on the way.',
  },
  {
    q: 'Do I need an account to look around?',
    a: 'No. You can answer a few questions first and see what you will get. You only sign up at the end.',
  },
]

function ExampleCard() {
  const options = [
    ['A', 'A <div> with a click on it', false],
    ['B', 'A <button> element', true],
    ['C', 'A <span> with a pointer cursor', false],
  ] as const
  return (
    <div className="rounded-[28px] border border-line bg-white p-6 shadow-[0_1px_2px_rgba(35,31,32,0.04),0_12px_32px_-12px_rgba(35,31,32,0.12)] sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-full bg-chip px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-muted">Example test</span>
        <span className="text-sm font-semibold text-muted">Question 2 of 5</span>
      </div>
      <div className="mt-4 flex gap-1.5" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i < 2 ? 'bg-ink' : 'bg-chip-active/70'}`} />
        ))}
      </div>
      <p className="mt-6 text-xl font-bold leading-snug tracking-tight sm:text-[22px]">
        A button needs to work with a keyboard, not just a mouse. What should you use?
      </p>
      <div className="mt-6 space-y-2.5">
        {options.map(([k, t, ok]) => (
          <div
            key={k}
            className={`flex items-center gap-3.5 rounded-2xl border px-4 py-3.5 ${
              ok ? 'border-leaf bg-leaf-soft' : 'border-line bg-paper'
            }`}
          >
            <span
              className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                ok ? 'bg-leaf text-white' : 'bg-chip text-muted'
              }`}
            >
              {ok ? '✓' : k}
            </span>
            <span className={`flex-1 text-[15px] ${ok ? 'font-semibold' : ''}`}>{t}</span>
          </div>
        ))}
      </div>
      <div className="mt-5 flex gap-3 rounded-2xl bg-chip px-4 py-3.5 text-sm leading-relaxed">
        <span className="w-1 shrink-0 rounded-full bg-leaf" aria-hidden="true" />
        <p className="text-muted">
          <strong className="text-ink">Why:</strong> a real button works with the keyboard and screen readers without extra work.
        </p>
      </div>
    </div>
  )
}

function ExampleBoard() {
  const rows = [
    ['1', 'Candidate A', 94],
    ['2', 'Candidate B', 89],
    ['3', 'Candidate C', 85],
    ['4', 'Candidate D', 78],
  ] as const
  return (
    <div className="rounded-[28px] border border-line bg-white p-6 shadow-[0_1px_2px_rgba(35,31,32,0.04),0_12px_32px_-12px_rgba(35,31,32,0.12)] sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-full bg-chip px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-muted">Top scores</span>
        <span className="rounded-full bg-leaf-soft px-3 py-1 text-xs font-bold text-leaf">Frontend test</span>
      </div>
      <ul className="mt-5 divide-y divide-line">
        {rows.map(([n, name, score]) => (
          <li key={n} className="flex items-center gap-4 py-3.5 first:pt-0 last:pb-0">
            <span
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${
                n === '1' ? 'bg-ink text-paper' : 'bg-chip text-muted'
              }`}
              aria-label={`Rank ${n}`}
            >
              {n}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-[15px] font-semibold">{name}</span>
                <span className="text-[15px] font-bold tabular-nums">{score}%</span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-chip">
                <div
                  className={`h-1.5 rounded-full ${n === '1' ? 'bg-leaf' : 'bg-leaf/55'}`}
                  style={{ width: `${score}%` }}
                />
              </div>
            </div>
                      </li>
        ))}
      </ul>
      <p className="mt-5 text-xs text-muted">Names and scores used here are not real.</p>
    </div>
  )
}

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        {/* Hero */}
<section className="mx-auto max-w-6xl px-5 pb-16 pt-14 sm:pt-20">
  <div className="grid items-center gap-12 lg:grid-cols-2">
    {/* Left text */}
    <div>
      <Reveal>
        <p className="inline-block rounded-full bg-accent-soft px-4 py-1.5 text-sm font-semibold text-accent">
          Find talent. Practise. Get hired.
        </p>
      </Reveal>
      <Reveal delay={0.12}>
        <h1 className="mt-6 text-5xl sm:text-6xl lg:text-7xl">
          Get ready for the job. Or hire the talent for it.
        </h1>
      </Reveal>
      <Reveal delay={0.26}>
        <p className="mt-7 max-w-xl text-xl leading-relaxed text-muted">
          JobsPrep lets you practise real interviews and take tests posted by real recruiters.
          Companies see your scores and shortlist the best candidates.
        </p>
      </Reveal>
    </div>

    {/* Right animated card */}
    <Reveal delay={0.35} className="flex justify-center lg:justify-end">
      <HeroTestCard />
    </Reveal>
  </div>

  {/* Keep the three audience cards below */}
  <Reveal delay={0.5}>
    <h2 className="mb-4 mt-16 text-base font-semibold tracking-normal text-muted">
      Which one sounds like you?
    </h2>
  </Reveal>
          <div className="grid gap-4 md:grid-cols-3">
            {AUDIENCES.map((a, i) => (
              <Reveal key={a.to} delay={0.5 + i * 0.12} className="h-full">
              <Link
                to={a.to}
                className="group flex h-full flex-col rounded-3xl border border-line bg-white p-6 transition hover:-translate-y-0.5 hover:border-ink hover:shadow-md"
              >
                <span className="w-fit rounded-full bg-chip px-3 py-1 text-xs font-bold uppercase tracking-wide">{a.tag}</span>
                <h3 className="mt-4 text-2xl font-extrabold">{a.title}</h3>
                <p className="mt-3 flex-1 leading-relaxed text-muted">{a.text}</p>
                <span className="mt-6 font-semibold">
                  {a.cta} <span className="inline-block transition group-hover:translate-x-1">→</span>
                </span>
              </Link>
              </Reveal>
            ))}
          </div>
        </section>

        {/* See it */}
        <section className="border-y border-line bg-chip/50">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 lg:grid-cols-[5fr_6fr] lg:gap-16">
            <Reveal>
            <div>
              <h2 className="text-4xl sm:text-5xl">Real interviews, and a score you can trust.</h2>
              <p className="mt-6 text-lg leading-relaxed text-muted">
                You answer real interview  questions and get a score. Recruiters see who did best, and you see exactly what to practise next.
              </p>
              <ul className="mt-6 space-y-3 text-lg">
                {[
                  'Real questions, from real interviews',
                  'A score at the end of every test',
                  'Tips on what to expect, what to fix, and what to avoid',
                ].map((t) => (
                  <li key={t} className="flex gap-3">
                    <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-leaf" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            </Reveal>
            <div className="mx-auto flex w-full max-w-xl flex-col gap-5 lg:max-w-none">
              <Reveal delay={0.15}><ExampleCard /></Reveal>
              <Reveal delay={0.3} className="sm:ml-10 lg:ml-12"><ExampleBoard /></Reveal>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto max-w-6xl scroll-mt-16 px-5 py-20">
          <Reveal>
            <h2 className="text-4xl sm:text-5xl">How it works</h2>
            <p className="mt-4 text-lg text-muted">Three easy steps, whichever one you are.</p>
          </Reveal>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {STEPS.map((s, n) => (
              <Reveal key={s.who} delay={n * 0.14} className="h-full">
              <div className="h-full rounded-3xl border border-line bg-white p-6">
                <h3 className="text-xl font-extrabold">{s.who}</h3>
                <ol className="mt-5 space-y-4">
                  {s.items.map((t, i) => (
                    <li key={t} className="flex gap-3">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-paper">{i + 1}</span>
                      <span className="pt-0.5 leading-snug">{t}</span>
                    </li>
                  ))}
                </ol>
              </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="mx-auto max-w-3xl scroll-mt-16 px-5 pb-20">
          <Reveal>
            <h2 className="text-4xl sm:text-5xl">Questions people ask</h2>
          </Reveal>
          <Reveal delay={0.12}>
          <div className="mt-8 divide-y divide-line border-y border-line">
            {FAQ.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between text-lg font-semibold">
                  {f.q}
                  <span className="ml-4 text-2xl text-muted transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </div>
          </Reveal>
        </section>

       
      </main>

      <SiteFooter />
    </>
  )
}

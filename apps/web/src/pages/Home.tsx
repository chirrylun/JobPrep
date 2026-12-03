import { Link } from 'react-router-dom'
import SiteHeader from '../components/SiteHeader'
import Logo from '../components/Logo'
import Reveal from '../components/Reveal'
import { ButtonLink } from '../components/Button'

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
    text: 'Try real interview questions and take tests. Learn what you missed. Get better each time. Share your own interview questions',
    cta: 'Start practising',
  },
  {
    to: '/start?path=seen',
    tag: 'I want to be seen',
    title: 'Let your skills do the talking',
    text: "Share your resume and get exposure to recruiters. Show what you've done to stand out.",
    cta: 'Get noticed',
  },
]

const STEPS = [
  {
    who: 'If you are hiring for a role',
    items: ['Pick or send a test for the job', 'People take it', 'Shortlist the best candidates'],
  },
  {
    who: 'If you are getting ready for a role',
    items: ['Tell us the job you want', 'Practise questions and take tests', 'See what to fix, then try again'],
  },
  {
    who: 'If you want to be seen for a role',
    items: ['Take real tests for your role', 'Choose to share your score', 'Recruiters see you and get in touch'],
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
  return (
    <div className="rounded-3xl border border-line bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted">
        <span>Example test</span>
        <span>Question 2 of 5</span>
      </div>
      <p className="mt-5 text-lg font-semibold leading-snug">
        A button needs to work with a keyboard, not just a mouse. What should you use?
      </p>
      <div className="mt-5 space-y-2.5 text-sm">
        {[
          ['A', 'A <div> with a click on it', false],
          ['B', 'A <button> element', true],
          ['C', 'A <span> with a pointer cursor', false],
        ].map(([k, t, ok]) => (
          <div
            key={k as string}
            className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${
              ok ? 'border-leaf bg-leaf-soft font-semibold' : 'border-line'
            }`}
          >
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-chip text-xs font-bold">{k as string}</span>
            <code className="font-sans">{t as string}</code>
          </div>
        ))}
      </div>
      <p className="mt-4 rounded-xl bg-chip px-4 py-3 text-sm text-muted">
        <strong className="text-ink">Why:</strong> a real button works with the keyboard and screen readers without extra work.
      </p>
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
    <div className="rounded-3xl border border-line bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted">
        <span>Example: top scores</span>
        <span>Frontend test</span>
      </div>
      <ul className="mt-5 space-y-3">
        {rows.map(([n, name, score]) => (
          <li key={n} className="flex items-center gap-3">
            <span className="w-5 text-sm font-bold text-muted">{n}</span>
            <div className="flex-1">
              <div className="flex justify-between text-sm font-semibold">
                <span>{name}</span>
                <span>{score}%</span>
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-chip">
                <div className="h-2 rounded-full bg-leaf" style={{ width: `${score}%` }} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-sm text-muted">Names and scores used here are not real.</p>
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
          <Reveal>
            <p className="inline-block rounded-full bg-accent-soft px-4 py-1.5 text-sm font-semibold text-accent">
              Practise. Find talent. Get hired.
            </p>
          </Reveal>
          <Reveal delay={0.12}>
            <h1 className="mt-6 max-w-4xl text-5xl sm:text-7xl">
              Get ready for the job. Or find the person for it.
            </h1>
          </Reveal>
          <Reveal delay={0.26}>
          <p className="mt-7 max-w-2xl text-xl leading-relaxed text-muted">
            JobPrep lets you practise with real interviews and take real technical tests. Companies see your scores and shortlist the best candidates or post their own tests.
          </p>
          </Reveal>

          <Reveal delay={0.4}>
            <h2 className="mb-4 mt-14 text-base font-semibold tracking-normal text-muted" style={{ lineHeight: 1.2 }}>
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
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-20 lg:grid-cols-2">
            <Reveal>
            <div>
              <h2 className="text-4xl sm:text-5xl">Real interviews, and a score you can trust.</h2>
              <p className="mt-6 text-lg leading-relaxed text-muted">
                People answer real intervi  questions and get a score. Recruiters see who did best, and people see exactly what to practise next.
              </p>
              <ul className="mt-6 space-y-3 text-lg">
                {[
                  'Real questions, like the ones in real interviews',
                  'A score at the end of every test',
                  'Tips on what to fix, so you improve',
                ].map((t) => (
                  <li key={t} className="flex gap-3">
                    <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-leaf" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            </Reveal>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <Reveal delay={0.15}><ExampleCard /></Reveal>
              <Reveal delay={0.3}><ExampleBoard /></Reveal>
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

        {/* Final call */}
        <section className="mx-auto max-w-6xl px-5 pb-20">
          <Reveal>
          <div className="rounded-[2rem] bg-ink px-6 py-14 text-center text-paper sm:px-12">
            <h2 className="mx-auto max-w-2xl text-4xl sm:text-5xl">Ready? It takes about two minutes.</h2>
            <p className="mx-auto mt-5 max-w-xl text-lg text-paper/70">
              Answer a few easy questions and see what JobPrep will do for you. You sign up at the end.
            </p>
            <div className="mt-8">
              <ButtonLink to="/start" className="!bg-paper !text-ink hover:!bg-white">Get started</ButtonLink>
            </div>
          </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-8 text-sm text-muted">
          <Logo />
          <nav className="flex gap-5" aria-label="Legal">
            <Link to="/privacy" className="hover:text-ink">Privacy</Link>
            <Link to="/terms" className="hover:text-ink">Terms</Link>
          </nav>
        </div>
      </footer>
    </>
  )
}

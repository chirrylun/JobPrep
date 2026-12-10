import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import SiteFooter from '../components/SiteFooter'
import Logo from '../components/Logo'
import AuthForm from '../components/AuthForm'
import { ButtonLink } from '../components/Button'
import { useSession } from '../lib/adminAuth'
import { markPartnerIntent } from '../lib/partner'

const eyebrow = 'inline-block rounded-full bg-accent-soft px-4 py-1.5 text-sm font-semibold normal-case tracking-normal text-accent'

const POINTS = [
  ['Recruiters shortlist with a test', 'A recruiter on your site turns on a JobsPrep test for their job and sets it up in a couple of minutes.'],
  ['Applicants prove their skills', 'People pass a short test before the Apply button opens, so recruiters read fewer, better applications.'],
  ['You see what it brings', 'Your dashboard shows how many recruiters and candidates came through you.'],
]

const STEPS = [
  ['Sign up', 'Tell us about your company. It takes about two minutes.'],
  ['Get your key', 'Your partner code and secret key are ready as soon as you finish.'],
  ['Connect', 'Check your website address and your recruiters can start using tests.'],
]

/** A quiet page for partners such as job boards. It is not linked from the public menus. */
export default function ForPartners() {
  const session = useSession()
  const signedIn = Boolean(session && !session.user.is_anonymous)

  useEffect(() => {
    const m = document.createElement('meta')
    m.name = 'robots'
    m.content = 'noindex'
    document.head.appendChild(m)
    return () => { m.remove() }
  }, [])

  return (
    <div className="min-h-screen overflow-x-clip">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5">
        <Logo />
        <span className="rounded-full bg-ink px-3 py-1 text-xs font-bold uppercase tracking-wide text-paper">Partners</span>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-start gap-12 px-5 pb-16 pt-8 sm:pt-12 lg:grid-cols-[1.1fr_0.9fr] lg:pb-24">
          <div>
            <p className={`${eyebrow} fade-up`}>For job boards and hiring platforms</p>
            <h1 className="fade-up mt-6 text-5xl sm:text-6xl">
              Skills-checked applicants,<br /><span className="text-accent">on your platform.</span>
            </h1>
            <p className="fade-up mt-7 max-w-xl text-xl leading-relaxed text-muted" style={{ animationDelay: '0.1s' }}>
              Let your recruiters ask for a short JobsPrep test before the Apply button opens. We handle the test, the scoring and the ranking. You keep the applicants.
            </p>
            <ul className="mt-10 space-y-3">
              {POINTS.map(([t, d]) => (
                <li key={t} className="rounded-3xl bg-chip p-5">
                  <h3 className="text-xl font-extrabold">{t}</h3>
                  <p className="mt-1 text-lg text-muted">{d}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[28px] border border-line bg-white p-6 shadow-[0_1px_2px_rgba(35,31,32,0.04),0_12px_32px_-12px_rgba(35,31,32,0.12)] sm:p-8 lg:sticky lg:top-8">
            {signedIn ? (
              <>
                <h2 className="text-3xl">You are signed in</h2>
                <p className="mb-6 mt-3 text-lg text-muted">Open your partner dashboard to set up your account or pick up where you left off.</p>
                <ButtonLink to="/partner" className="w-full">Open partner dashboard</ButtonLink>
              </>
            ) : (
              <>
                <h2 className="text-3xl">Become a partner</h2>
                <p className="mb-6 mt-3 text-muted">Create your account and get your secret key straight away. Already a partner? Sign in the same way as before.</p>
                <AuthForm emailLabel="Email me a sign-in link" onBeforeLeave={markPartnerIntent} />
              </>
            )}
          </div>
        </section>

        <section className="bg-chip">
          <div className="mx-auto max-w-6xl px-5 py-16 lg:py-20">
            <h2 className="text-4xl sm:text-5xl">How it works</h2>
            <ol className="mt-10 grid gap-5 md:grid-cols-3">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="rounded-[28px] bg-white p-7">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-ink text-sm font-bold text-paper">{i + 1}</span>
                  <h3 className="mt-6 text-xl font-extrabold">{t}</h3>
                  <p className="mt-2 text-lg text-muted">{d}</p>
                </li>
              ))}
            </ol>
            <p className="mt-10 text-muted">Looking for tests for your own hiring? <Link to="/for-recruiters" className="font-semibold text-ink underline">See JobsPrep for recruiters</Link>.</p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

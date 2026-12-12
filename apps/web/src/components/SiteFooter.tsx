import { Link } from 'react-router-dom'
import NewsletterForm from './NewsletterForm'

const chip =
  'inline-block whitespace-nowrap rounded-2xl bg-white/10 px-4 py-2.5 text-base font-medium transition hover:bg-white/20'

const GROUPS: { title: string; links: { label: string; to: string; hash?: boolean }[] }[] = [
  {
    title: 'JobsPrep',
    links: [
      { label: 'How it works', to: '/#how', hash: true },
      { label: 'Questions', to: '/#faq', hash: true },
      { label: 'Log in', to: '/login' },
    ],
  },
  {
    title: 'Start as',
    links: [
      { label: 'Hire talent', to: '/start?path=hire' },
      { label: 'For recruiters', to: '/for-recruiters' },
      { label: 'For job seekers', to: '/for-job-seekers' },
      { label: 'Browse jobs', to: '/jobs' },
      { label: 'Get ready', to: '/start?path=prepare' },
      { label: 'Get seen', to: '/start?path=seen' },
    ],
  },
  {
    title: 'The rules',
    links: [
      { label: 'Terms', to: '/terms' },
      { label: 'Privacy', to: '/privacy' },
    ],
  },
]

export default function SiteFooter() {
  return (
    <footer className="px-3 pb-3 sm:px-5 sm:pb-5">
      <div className="mx-auto max-w-6xl rounded-[2rem] bg-ink px-6 py-12 text-paper sm:px-12 sm:py-16">
        <div className="grid gap-12 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="max-w-md text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              Job hunting and hiring, without the guesswork.
            </p>
            <div className="relative mt-10 max-w-md">
              <NewsletterForm />
            </div>
          </div>

          <nav aria-label="Footer" className="grid gap-8 sm:grid-cols-3">
            {GROUPS.map((g) => (
              <div key={g.title}>
                <h2 className="text-base font-semibold tracking-normal text-paper/60" style={{ lineHeight: 1.2 }}>{g.title}</h2>
                <ul className="mt-4 space-y-2.5">
                  {g.links.map((l) => (
                    <li key={l.label}>
                      {l.hash ? (
                        <a href={l.to} className={chip}>{l.label}</a>
                      ) : (
                        <Link to={l.to} className={chip}>{l.label}</Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <div className="mt-14 flex items-center justify-between gap-4 border-t border-white/10 pt-6 text-sm text-paper/60">
          <span>© {new Date().getFullYear()} JobsPrep</span>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="font-medium hover:text-paper"
          >
            Back to top ↑
          </button>
        </div>
      </div>
    </footer>
  )
}

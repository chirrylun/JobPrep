import { Link } from 'react-router-dom'
import SiteHeader from './SiteHeader'
import Logo from './Logo'
import { LEGAL_UPDATED } from '../lib/site'

export type Section = { h: string; p?: string[]; ul?: string[]; after?: string[] }

export default function LegalPage({ title, intro, sections }: { title: string; intro: string; sections: Section[] }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-5 py-14">
        <h1 className="text-4xl sm:text-5xl">{title}</h1>
        <p className="mt-3 text-sm text-muted">Last updated {LEGAL_UPDATED}</p>
        <p className="mt-8 text-lg leading-relaxed">{intro}</p>

        {sections.map((s, i) => (
          <section key={s.h} className="mt-10">
            <h2 className="text-2xl leading-tight">{i + 1}. {s.h}</h2>
            {s.p?.map((t) => (
              <p key={t} className="mt-3 leading-relaxed text-muted">{t}</p>
            ))}
            {s.ul && (
              <ul className="mt-3 list-disc space-y-1.5 pl-6 leading-relaxed text-muted">
                {s.ul.map((t) => <li key={t}>{t}</li>)}
              </ul>
            )}
            {s.after?.map((t) => (
              <p key={t} className="mt-3 leading-relaxed text-muted">{t}</p>
            ))}
          </section>
        ))}

        <p className="mt-14 text-sm text-muted">
          <Link to="/privacy" className="underline">Privacy Policy</Link> · <Link to="/terms" className="underline">Terms of Service</Link>
        </p>
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-8 text-sm text-muted">
          <Logo />
          <Link to="/" className="hover:text-ink">Back to home</Link>
        </div>
      </footer>
    </>
  )
}

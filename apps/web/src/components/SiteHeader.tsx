import { Link } from 'react-router-dom'
import Logo from './Logo'
import { ButtonLink } from './Button'

const pill =
  'hidden rounded-2xl bg-chip px-5 py-2.5 text-base font-medium transition hover:bg-chip-active md:block'

export default function SiteHeader({ ctaTo = '/start', ctaLabel = 'Get started' }: { ctaTo?: string; ctaLabel?: string } = {}) {
  return (
    <header className="sticky top-0 z-20 bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:py-5">
        <Logo />
        <nav className="flex items-center gap-2" aria-label="Main">
          <a href="/#how" className={pill}>How it works</a>
          <a href="/#faq" className={pill}>Questions</a>
          <Link to="/start?path=hire" className={pill}>I'm hiring</Link>
        </nav>
        <div className="flex items-center gap-3 sm:gap-5">
          <Link to="/login" className="whitespace-nowrap text-base font-medium hover:underline">Log in</Link>
          <ButtonLink to={ctaTo} className="whitespace-nowrap !px-4 !py-2.5 sm:!px-6 sm:!py-3">{ctaLabel}</ButtonLink>
        </div>
      </div>
    </header>
  )
}

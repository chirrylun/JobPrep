import Logo from './Logo'
import { ButtonLink } from './Button'
import { Link } from 'react-router-dom'

export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3">
        <Logo />
        <nav className="flex items-center gap-1 sm:gap-5">
          <a href="/#how" className="hidden px-2 text-sm font-medium text-muted hover:text-ink sm:block">How it works</a>
          <a href="/#faq" className="hidden px-2 text-sm font-medium text-muted hover:text-ink sm:block">Questions</a>
          <Link to="/login" className="px-3 text-sm font-medium text-muted hover:text-ink">Log in</Link>
          <ButtonLink to="/start" className="!px-5 !py-2 !text-sm">Get started</ButtonLink>
        </nav>
      </div>
    </header>
  )
}

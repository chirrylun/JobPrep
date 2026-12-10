import { NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import Logo from '../components/Logo'
import { Button } from '../components/Button'
import { useSession, adminSignOut } from '../lib/adminAuth'
import { usePartner } from '../lib/partner'
import PartnerOnboarding from './PartnerOnboarding'

const shell = 'mx-auto flex min-h-screen max-w-xl flex-col justify-center px-5 py-12'

/** Signed in, and approved or waiting: the partner's own space. Not signed in goes to the partner sign-up page. */
export default function PartnerLayout() {
  const session = useSession()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const signedIn = Boolean(session && !session.user.is_anonymous)
  const partner = usePartner(signedIn)

  if (session === undefined || (signedIn && partner.isPending)) {
    return <main className={shell}><Logo /><p className="mt-10 text-lg text-muted" role="status">One moment...</p></main>
  }
  if (!signedIn) return <Navigate to="/partners" replace />
  if (partner.isError) {
    return (
      <main className={shell}>
        <Logo />
        <h1 className="mt-10 text-4xl">That didn't load</h1>
        <p className="mb-6 mt-3 text-lg text-muted">Check your connection and try again.</p>
        <div><Button onClick={() => void partner.refetch()}>Try again</Button></div>
      </main>
    )
  }
  if (!partner.data) return <PartnerOnboarding />

  const p = partner.data
  const NAV = [
    { to: '/partner', label: 'Overview', end: true },
    { to: '/partner/integration', label: 'Integration' },
    { to: '/partner/inbox', label: 'Inbox', badge: p.unread },
    { to: '/partner/details', label: 'Details' },
  ]

  async function logOut() {
    await adminSignOut()
    qc.clear()
    navigate('/partners', { replace: true })
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-5 pb-4 pt-5 sm:gap-4">
          <Logo />
          <span className="rounded-full bg-ink px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-paper">Partner</span>
          <span className="ml-auto hidden max-w-[16rem] truncate text-sm font-semibold sm:block">{p.name}</span>
          <button type="button" onClick={() => void logOut()} className="ml-auto text-sm font-semibold text-muted hover:text-ink sm:ml-0">Log out</button>
        </div>
        <nav aria-label="Partner" className="mx-auto max-w-5xl overflow-x-auto px-5 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <ul className="flex w-max gap-1.5">
            {NAV.map((n) => (
              <li key={n.to}>
                <NavLink to={n.to} end={n.end} className={({ isActive }) => `flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${isActive ? 'bg-chip-active text-ink' : 'text-muted hover:bg-chip hover:text-ink'}`}>
                  {n.label}
                  {n.badge ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1.5 text-xs font-bold text-white" aria-label={`${n.badge} unread`}>{n.badge}</span> : null}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-5 pb-20 pt-10 sm:pt-12">
        {p.status === 'pending' && (
          <p role="status" className="mb-8 rounded-2xl bg-accent-soft px-5 py-4 text-[15px]">
            <strong>We are reviewing your application.</strong> We will reply in your inbox, usually within a day. Your partner code and secret key appear here once you are approved.
          </p>
        )}
        {p.status === 'suspended' && (
          <p role="alert" className="mb-8 rounded-2xl bg-accent-soft px-5 py-4 text-[15px]">
            <strong>Your partner account is paused.</strong> Your secret key is switched off. Write to us in your inbox to sort it out.
          </p>
        )}
        <Outlet context={p} />
      </main>
    </div>
  )
}

import { useEffect } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { claimPartnerRef } from '../lib/partnerRef'
import { REFERRAL_KEY, claimReferral } from '../lib/referral'
import { useQueryClient } from '@tanstack/react-query'
import { takeReturn } from '../lib/partnerLaunch'
import { setJobFlow } from '../lib/jobs'
import Logo from '../components/Logo'
import AccountGate from './AccountGate'
import AccountMenu from './AccountMenu'
import NotificationBell from './NotificationBell'
import Icon from './Icon'
import { navFor } from './nav'
import type { Account } from '../lib/account'

function Shell({ account }: { account: Account }) {
  const items = navFor(account)
  const navigate = useNavigate()
  const qc = useQueryClient()
  useEffect(() => { if (account.active === 'recruiter') void claimPartnerRef() }, [account.active])
  // A referral code from a friend's link or the sign-up form is attached once, right after sign-in.
  useEffect(() => { void claimReferral().then((r) => { if (r) void qc.invalidateQueries({ queryKey: REFERRAL_KEY }) }) }, [qc])
  // A recruiter who signed in from a partner's setup window goes straight back to it.
  useEffect(() => { const back = takeReturn(); if (back) navigate(back, { replace: true }) }, [navigate])
  const { pathname } = useLocation()
  // Walking away from the job steps ends the job flow, so a later test is not sent back to a job by mistake.
  useEffect(() => {
    if (!['/app/jobs/new', '/app/tests/new', '/app/tests/pick'].includes(pathname)) setJobFlow(false)
  }, [pathname])
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <Logo />
          <div className="flex items-center gap-1.5">
            <NotificationBell role={account.active} />
            <AccountMenu account={account} />
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl gap-10 px-5 pb-28 pt-8 md:pb-12">
        <nav aria-label="Main" className="hidden w-52 shrink-0 md:block">
          <ul className="sticky top-24 space-y-1.5">
            {items.map((i) => (
              <li key={i.to}>
                <NavLink
                  to={i.to}
                  end={i.end}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-2xl px-4 py-3 text-base font-semibold transition ${
                      isActive ? 'bg-chip-active text-ink' : 'text-muted hover:bg-chip hover:text-ink'
                    }`
                  }
                >
                  <Icon name={i.icon} />
                  {i.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <main className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 backdrop-blur-md md:hidden">
        <ul className="mx-auto grid max-w-md" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
          {items.map((i) => (
            <li key={i.to}>
              <NavLink
                to={i.to}
                end={i.end}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-1 px-2 py-2.5 text-xs font-semibold ${isActive ? 'text-ink' : 'text-muted'}`
                }
              >
                <Icon name={i.icon} />
                {i.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}

export default function AppLayout() {
  return <AccountGate>{(account) => <Shell account={account} />}</AccountGate>
}

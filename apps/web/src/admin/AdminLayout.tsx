import { NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import Logo from '../components/Logo'
import { adminSignOut, useAdminGate } from '../lib/adminAuth'

const NAV = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/guests', label: 'Guests' },
  { to: '/admin/shares', label: 'Shares' },
  { to: '/admin/jobs', label: 'Jobs' },
  { to: '/admin/requests', label: 'Role requests' },
  { to: '/admin/simulations', label: 'Simulations' },
  { to: '/admin/projects', label: 'Projects' },
  { to: '/admin/questions', label: 'Questions' },
  { to: '/admin/templates', label: 'Templates' },
  { to: '/admin/messages', label: 'Messages' },
  { to: '/admin/partners', label: 'Partners' },
  { to: '/admin/import', label: 'Import' },
]

export default function AdminLayout() {
  const gate = useAdminGate()
  const navigate = useNavigate()
  const qc = useQueryClient()

  if (gate.status === 'loading') {
    return <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-5"><p className="text-lg text-muted" role="status">One moment…</p></main>
  }
  if (gate.status !== 'ok') return <Navigate to="/admin/login" replace />

  async function logOut() {
    await adminSignOut()
    qc.clear()
    navigate('/admin/login', { replace: true })
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur-md">
  <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 pb-5 pt-5 sm:gap-4 sm:pb-6 sm:pt-6">
    <Logo />
    <span className="rounded-full bg-ink px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-paper">Admin</span>
    <span className="ml-auto hidden text-sm text-muted sm:block">{gate.email}</span>
    <button type="button" onClick={() => void logOut()} className="ml-auto text-sm font-semibold text-muted hover:text-ink sm:ml-0">Log out</button>
  </div>
  <nav aria-label="Admin" className="mx-auto max-w-6xl overflow-x-auto px-5 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    <ul className="flex w-max gap-1.5">
            {NAV.map((n) => (
              <li key={n.to}>
                <NavLink
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) =>
                    `block whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${isActive ? 'bg-chip-active text-ink' : 'text-muted hover:bg-chip hover:text-ink'}`
                  }
                >
                  {n.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-20 pt-10 sm:pt-14">
        <Outlet />
      </main>
    </div>
  )
}
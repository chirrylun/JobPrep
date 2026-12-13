import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { setActiveRole, signOut } from '../lib/account'
import type { Account, Role } from '../lib/account'
import { ACCOUNT_KEY } from '../lib/useAccount'
import { firstName } from '../onboarding/steps'

const ROLE_NAME: Record<Role, string> = { seeker: 'Job seeker', recruiter: 'Recruiter' }
const ROLE_ACTION: Record<Role, string> = {
  seeker: 'Use JobsPrep to find a job',
  recruiter: 'Use JobsPrep to hire',
}
const ROLES: Role[] = ['seeker', 'recruiter']

export default function AccountMenu({ account }: { account: Account }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const row = account.roles[account.active]
  const name = row ? firstName(row.answers) : ''
  const shown = name || account.email.split('@')[0] || 'You'
  const other: Role = account.active === 'seeker' ? 'recruiter' : 'seeker'
  const hasOther = Boolean(account.roles[other])
  const showVisibleLinks = account.active === 'seeker' && Boolean(account.roles.seeker?.visible)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  async function switchTo(role: Role) {
    setError('')
    if (role === account.active) return
    if (!account.roles[role]) {
      // First time: ask that role's own questions.
      setOpen(false)
      navigate(`/app/switch/${role}`)
      return
    }
    const err = await setActiveRole(role)
    if (err) {
      setError('Could not switch. Try again.')
      return
    }
    await queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY })
    setOpen(false)
    navigate('/app')
  }

  async function logOut() {
    await signOut()
    queryClient.clear()
    navigate('/')
  }

  const item = 'block w-full rounded-xl px-3 py-2.5 text-left text-base font-medium hover:bg-chip'

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2.5 rounded-full border border-line bg-white py-1.5 pl-1.5 pr-4 transition hover:bg-chip"
      >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-ink text-sm font-bold uppercase text-paper" aria-hidden="true">
          {shown.charAt(0)}
        </span>
        <span className="text-left leading-tight">
          <span className="block max-w-28 truncate text-sm font-semibold">{shown}</span>
          <span className="block text-xs text-muted">{ROLE_NAME[account.active]}</span>
        </span>
      </button>

      {open && (
        <div role="menu" className="fade-up absolute right-0 mt-2 w-72 rounded-3xl border border-line bg-white p-3 shadow-lg">
          <p className="px-3 pb-1 pt-2 text-xs font-bold uppercase tracking-wide text-muted">Using JobsPrep as</p>
          <div role="group" aria-label="Switch role" className="mb-2 flex rounded-full bg-chip p-1">
            {ROLES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={account.active === r}
                onClick={() => void switchTo(r)}
                className={`flex-1 rounded-full px-3 py-2 text-sm font-semibold transition ${
                  account.active === r ? 'bg-ink text-paper' : 'text-muted hover:text-ink'
                }`}
              >
                {ROLE_NAME[r]}
              </button>
            ))}
          </div>
          {!hasOther && (
            <p className="px-3 pb-2 text-sm text-muted">
              {ROLE_ACTION[other]}? Tap {ROLE_NAME[other]}. We'll ask a few quick questions to get you started.
            </p>
          )}
          {error && <p role="alert" className="px-3 pb-2 text-sm font-semibold text-accent">{error}</p>}

          {showVisibleLinks && (
            <div className="border-t border-line py-2">
              <Link role="menuitem" to="/app/profile" onClick={() => setOpen(false)} className={item}>My profile</Link>
              <Link role="menuitem" to="/app/inbox" onClick={() => setOpen(false)} className={item}>Inbox</Link>
            </div>
          )}

          {account.active === 'recruiter' && (
            <div className="border-t border-line py-2">
              <Link role="menuitem" to="/app/discover" onClick={() => setOpen(false)} className={item}>Discover job seekers</Link>
            </div>
          )}

          {account.active === 'seeker' && (
            <div className="border-t border-line py-2">
              <Link role="menuitem" to="/app/progress" onClick={() => setOpen(false)} className={item}>My progress</Link>
            </div>
          )}

          <div className="border-t border-line py-2">
            <Link role="menuitem" to="/app/refer" onClick={() => setOpen(false)} className={item}>Refer &amp; earn</Link>
            <Link role="menuitem" to="/app/billing" onClick={() => setOpen(false)} className={item}>Plans &amp; billing</Link>
          </div>

          <div className="border-t border-line pt-2">
            <p className="truncate px-3 pb-1 text-sm text-muted">{account.email}</p>
            <button type="button" role="menuitem" onClick={() => void logOut()} className={item}>Log out</button>
          </div>
        </div>
      )}
    </div>
  )
}

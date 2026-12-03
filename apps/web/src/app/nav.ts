import type { Account } from '../lib/account'
import type { IconName } from './Icon'

export type NavItem = { to: string; label: string; icon: IconName; end?: boolean }

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''))

/** Five items at most. Anything else lives in the account menu. */
export function navFor(account: Account): NavItem[] {
  if (account.active === 'seeker') {
    return [
      { to: '/app', label: 'Home', icon: 'home', end: true },
      { to: '/app/practise', label: 'Practise', icon: 'practise' },
      { to: '/app/tests', label: 'Tests', icon: 'tests' },
      { to: '/app/progress', label: 'Progress', icon: 'progress' },
      { to: '/app/profile', label: 'Profile', icon: 'profile' },
    ]
  }
  const interest = one(account.roles.recruiter?.answers.testInterest)
  const items: NavItem[] = [
    { to: '/app', label: 'Home', icon: 'home', end: true },
    { to: '/app/tests', label: 'Tests', icon: 'tests' },
    { to: '/app/candidates', label: 'Candidates', icon: 'candidates' },
  ]
  // Discover only shows for recruiters who said they want to browse top scorers.
  if (interest === 'browse' || interest === 'both') {
    items.push({ to: '/app/discover', label: 'Discover', icon: 'discover' })
  }
  return items
}

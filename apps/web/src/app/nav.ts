import type { Account } from '../lib/account'
import type { IconName } from './Icon'

export type NavItem = { to: string; label: string; icon: IconName; end?: boolean }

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
  return [
    { to: '/app', label: 'Home', icon: 'home', end: true },
    { to: '/app/tests', label: 'Tests', icon: 'tests' },
    { to: '/app/candidates', label: 'Candidates', icon: 'candidates' },
    // Every recruiter can browse job seekers. What they said at sign-up should not hide it.
    { to: '/app/discover', label: 'Discover', icon: 'discover' },
    { to: '/app/profile', label: 'Profile', icon: 'profile' },
  ]
}

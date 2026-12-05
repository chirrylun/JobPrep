import { Card, Kicker } from './Card'
import ProfileDetails from './ProfileDetails'
import type { Account } from '../lib/account'

/** The recruiter's own page: the answers they gave when they signed up, each one editable. */
export default function RecruiterProfile({ account }: { account: Account }) {
  const row = account.roles.recruiter
  if (!row) return null
  return (
    <div className="fade-up space-y-5">
      <div>
        <Kicker>Profile</Kicker>
        <h1 className="mt-2 text-4xl sm:text-5xl">My profile</h1>
        <p className="mt-2 max-w-xl text-lg text-muted">What you told us when you signed up. Change anything here when your hiring changes.</p>
      </div>
      <Card title="Account"><p className="break-words text-lg">{account.email || 'No email on this account'}</p></Card>
      <ProfileDetails answers={row.answers} role="recruiter" />
    </div>
  )
}

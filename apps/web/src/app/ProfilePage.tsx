import { Navigate } from 'react-router-dom'
import { useAccount } from '../lib/useAccount'
import { Kicker } from './Card'
import CvSection from './CvSection'
import PortfolioSection from './PortfolioSection'

/** Where a job seeker builds the profile that recruiters see. */
export default function ProfilePage() {
  const account = useAccount()
  if (!account) return null
  if (!account.roles.seeker) return <Navigate to="/app" replace />
  return (
    <div className="fade-up space-y-5">
      <div>
        <Kicker>Profile</Kicker>
        <h1 className="mt-2 text-4xl sm:text-5xl">Your profile</h1>
        <p className="mt-2 max-w-xl text-lg text-muted">This is what recruiters can find about you. Free recruiters see a short preview. Paying recruiters see all of it.</p>
      </div>
      <CvSection userId={account.userId} />
      <PortfolioSection userId={account.userId} />
    </div>
  )
}

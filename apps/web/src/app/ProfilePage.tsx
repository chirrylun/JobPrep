import { useEffect } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAccount } from '../lib/useAccount'
import { isTechSeeker } from '../lib/seekerKind'
import { Card, Kicker } from './Card'
import CvSection from './CvSection'
import GithubImport from './GithubImport'
import PortfolioSection from './PortfolioSection'
import RecruiterView from './RecruiterView'
import NotificationsCard from './NotificationsCard'
import ProfileDetails from './ProfileDetails'
import RecruiterProfile from './RecruiterProfile'
import StrengthCard from './StrengthCard'
import VisibilitySwitch from './VisibilitySwitch'

/** The seeker's own page: what recruiters see, what to add, and the switch that controls it. */
export default function ProfilePage() {
  const account = useAccount()
  const { hash } = useLocation()
  // Links from the home checklist land on #cv or #portfolio.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [hash])

  if (!account) return null
  if (account.active === 'recruiter') return <RecruiterProfile account={account} />
  const row = account.roles.seeker
  if (!row) return <Navigate to="/app" replace />
  const a = row.answers
  const tech = isTechSeeker(a)

  return (
    <div className="fade-up space-y-5">
      <div>
        <Kicker>Profile</Kicker>
        <h1 className="mt-2 text-4xl sm:text-5xl">Your profile</h1>
        <p className="mt-2 max-w-xl text-lg text-muted">Everything recruiters can learn about you. Make sure to keep it up to date to improve your chances of being discovered.</p>
      </div>

      <Card><VisibilitySwitch visible={row.visible} /></Card>

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="space-y-5">
          <RecruiterView account={account} />
          <div id="cv" className="scroll-mt-24"><CvSection userId={account.userId} /></div>
          {tech && <GithubImport userId={account.userId} answersLink={typeof a.link === 'string' ? a.link : ''} />}
          <div id="portfolio" className="scroll-mt-24"><PortfolioSection userId={account.userId} tech={tech} /></div>
        </div>
        <div className="space-y-5 lg:sticky lg:top-24">
          <StrengthCard answers={row} userId={account.userId} showEditLink />
          <ProfileDetails answers={a} />
          <NotificationsCard />
        </div>
      </div>
    </div>
  )
}

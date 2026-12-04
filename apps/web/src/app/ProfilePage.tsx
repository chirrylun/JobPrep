import { useEffect } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAccount } from '../lib/useAccount'
import { Card, Kicker } from './Card'
import CvSection from './CvSection'
import GithubImport from './GithubImport'
import PortfolioSection from './PortfolioSection'
import RecruiterView from './RecruiterView'
import StrengthCard from './StrengthCard'
import VisibilitySwitch from './VisibilitySwitch'
import { picked, text, words } from './facts'
import { firstName } from '../onboarding/steps'

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-bold uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 text-base">{value || <span className="text-muted">Not added</span>}</dd>
    </div>
  )
}

/** The seeker's own page: what recruiters see, what to add, and the switch that controls it. */
export default function ProfilePage() {
  const account = useAccount()
  const { hash } = useLocation()
  // Links from the home checklist land on #cv or #portfolio.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [hash])

  if (!account) return null
  const row = account.roles.seeker
  if (!row) return <Navigate to="/app" replace />
  const a = row.answers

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
          <GithubImport userId={account.userId} answersLink={text(a, 'link')} />
          <div id="portfolio" className="scroll-mt-24"><PortfolioSection userId={account.userId} /></div>
        </div>
        <div className="space-y-5 lg:sticky lg:top-24">
          <StrengthCard answers={row} userId={account.userId} showEditLink />
          <Card title="From your answers when you signed up">
            <dl className="space-y-3">
              <Detail label="Name" value={firstName(a)} />
              <Detail label="Job you want" value={text(a, 'role') || words(a, 'track')} />
              <Detail label="Level" value={words(a, 'level')} />
              <Detail label="Based in" value={text(a, 'place')} />
              <Detail label="Skills" value={picked(a, 'skills').join(', ')} />
              <Detail label="Link" value={text(a, 'link')} />
            </dl>
          </Card>
        </div>
      </div>
    </div>
  )
}

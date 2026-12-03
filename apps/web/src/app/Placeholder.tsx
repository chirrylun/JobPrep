import { Navigate } from 'react-router-dom'
import { ButtonLink } from '../components/Button'
import type { Role } from '../lib/account'
import { useAccount } from '../lib/useAccount'
import { Kicker } from './Card'

type Page = {
  title: string
  roles: Role[]
  /** Short sentence per role. One action only. */
  text: Partial<Record<Role, string>>
  action: { to: string; label: string }
}

const PAGES = {
  practise: {
    title: 'Practise',
    roles: ['seeker'],
    text: { seeker: 'Practice questions for your track and level will show up here.' },
    action: { to: '/app', label: 'Back to home' },
  },
  tests: {
    title: 'Tests',
    roles: ['seeker', 'recruiter'],
    text: {
      seeker: 'Your starting test is being prepared. It will be here as soon as it is ready.',
      recruiter: 'The tests you send will show up here, with how many people took each one.',
    },
    action: { to: '/app', label: 'Back to home' },
  },
  progress: {
    title: 'Progress',
    roles: ['seeker'],
    text: { seeker: 'Your scores and progress will show up here after your first test.' },
    action: { to: '/app', label: 'Back to home' },
  },
  candidates: {
    title: 'Candidates',
    roles: ['recruiter'],
    text: { recruiter: 'Once people take your test, you will see them here, ranked by score.' },
    action: { to: '/app', label: 'Back to home' },
  },
  discover: {
    title: 'Discover',
    roles: ['recruiter'],
    text: { recruiter: 'People who chose to be seen will show up here, best scores first.' },
    action: { to: '/app', label: 'Back to home' },
  },
  profile: {
    title: 'Your public profile',
    roles: ['seeker'],
    text: { seeker: 'This is where you will see and edit what recruiters see about you.' },
    action: { to: '/app', label: 'Back to home' },
  },
  inbox: {
    title: 'Inbox',
    roles: ['seeker'],
    text: { seeker: 'Messages from recruiters will show up here.' },
    action: { to: '/app', label: 'Back to home' },
  },
  'new-test': {
    title: 'Create a test',
    roles: ['recruiter'],
    text: { recruiter: 'The test builder is the next thing we are building.' },
    action: { to: '/app', label: 'Back to home' },
  },
} satisfies Record<string, Page>

export type PlaceholderSlug = keyof typeof PAGES

export default function Placeholder({ slug }: { slug: PlaceholderSlug }) {
  const account = useAccount()
  if (!account) return null
  const page: Page = PAGES[slug]
  if (!page.roles.includes(account.active)) return <Navigate to="/app" replace />

  return (
    <div className="fade-up">
      <Kicker>{page.title}</Kicker>
      <h1 className="mt-2 text-4xl sm:text-5xl">{page.title}</h1>
      <div className="mt-8 rounded-3xl border border-dashed border-line bg-white p-8">
        <p className="max-w-md text-lg leading-snug text-muted">{page.text[account.active]}</p>
        <ButtonLink to={page.action.to} variant="ghost" className="mt-6">{page.action.label}</ButtonLink>
      </div>
    </div>
  )
}

import { useAccount } from '../lib/useAccount'
import RecruiterHome from './RecruiterHome'
import SeekerHome from './SeekerHome'

/** One door, two homes. Which one you see depends on the role you are using. */
export default function Home() {
  const account = useAccount()
  if (!account) return null
  return account.active === 'seeker' ? <SeekerHome account={account} /> : <RecruiterHome account={account} />
}

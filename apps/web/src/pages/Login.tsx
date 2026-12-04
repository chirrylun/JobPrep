import { Link } from 'react-router-dom'
import Logo from '../components/Logo'
import AuthForm from '../components/AuthForm'
import { prepareGuestClaim } from '../lib/guest'

export default function Login() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-12">
      <Logo />
      <h1 className="mt-10 text-4xl">Welcome back</h1>
      <p className="mb-8 mt-3 text-muted">Log in to pick up where you left off.</p>
      <AuthForm emailLabel="Email me a log-in link" onBeforeLeave={prepareGuestClaim} />
      <p className="mt-8 text-sm text-muted">
        New here? <Link to="/start" className="font-semibold text-ink underline">Get started</Link>
      </p>
    </main>
  )
}

import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import Logo from '../components/Logo'
import { Button } from '../components/Button'
import { adminSignOut, sendPasswordLink, signInWithPassword, useAdminGate } from '../lib/adminAuth'
import { Field } from './ui'
import { input } from './consts'

/** The only way into the admin area: its own page, with an email and password. */
export default function AdminLogin() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const gate = useAdminGate()
  const [mode, setMode] = useState<'login' | 'link' | 'sent'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (gate.status === 'ok') return <Navigate to="/admin" replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const err = mode === 'login' ? await signInWithPassword(email, password) : await sendPasswordLink(email)
    setBusy(false)
    if (err) return setError(err)
    if (mode === 'link') return setMode('sent')
    await qc.invalidateQueries({ queryKey: ['admin', 'gate'] })
    navigate('/admin', { replace: true })
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-12">
      <Logo />
      <p className="mt-10 text-xs font-bold uppercase tracking-wide text-muted">Admin</p>

      {gate.status === 'denied' ? (
        <>
          <h1 className="mt-2 text-4xl">Not an admin account</h1>
          <p className="mb-6 mt-3 text-lg text-muted">
            {gate.email ? <><strong className="text-ink">{gate.email}</strong> does not have admin access.</> : 'This account does not have admin access.'} Sign out to use a different one.
          </p>
          <div><Button onClick={() => void adminSignOut()}>Sign out</Button></div>
        </>
      ) : mode === 'sent' ? (
        <>
          <h1 className="mt-2 text-4xl">Check your email</h1>
          <p className="mt-3 text-lg text-muted">If <strong className="text-ink">{email}</strong> is an admin account, a link to set your password is on its way.</p>
        </>
      ) : (
        <>
          <h1 className="mt-2 text-4xl">{mode === 'login' ? 'Admin log in' : 'Set your password'}</h1>
          <p className="mb-8 mt-3 text-lg text-muted">
            {mode === 'login' ? 'For the JobsPrep team only.' : 'We will email you a link to choose a password.'}
          </p>
          <form onSubmit={(e) => void submit(e)} className="space-y-4">
            <Field label="Email">
              <input className={input} type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {mode === 'login' && (
              <Field label="Password">
                <input className={input} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
            )}
            {error && <p role="alert" className="text-sm font-semibold text-accent">{error}</p>}
            <Button type="submit" disabled={busy || gate.status === 'loading'} className="w-full">
              {busy ? 'One moment…' : mode === 'login' ? 'Log in' : 'Email me the link'}
            </Button>
          </form>
          <button type="button" onClick={() => { setMode(mode === 'login' ? 'link' : 'login'); setError('') }} className="mt-6 text-sm font-semibold text-muted underline hover:text-ink">
            {mode === 'login' ? 'First time here, or forgot your password?' : 'Back to log in'}
          </button>
        </>
      )}
    </main>
  )
}

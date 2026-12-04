import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import Logo from '../components/Logo'
import { Button, ButtonLink } from '../components/Button'
import { setNewPassword, useSession } from '../lib/adminAuth'
import { Field } from './ui'
import { input } from './consts'

/** Where the "set your password" email link lands. */
export default function SetPassword() {
  const navigate = useNavigate()
  const session = useSession()
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password.length < 10) return setError('Use at least 10 characters.')
    if (password !== again) return setError('The two passwords do not match.')
    setBusy(true)
    setError('')
    const err = await setNewPassword(password)
    setBusy(false)
    if (err) return setError(err)
    navigate('/admin', { replace: true })
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-12">
      <Logo />
      <p className="mt-10 text-xs font-bold uppercase tracking-wide text-muted">Admin</p>
      {session === undefined ? (
        <p className="mt-3 text-lg text-muted" role="status">One moment…</p>
      ) : session === null ? (
        <>
          <h1 className="mt-2 text-4xl">That link did not work</h1>
          <p className="mb-6 mt-3 text-lg text-muted">Links expire. Ask for a new one.</p>
          <div><ButtonLink to="/admin/login">Back to log in</ButtonLink></div>
        </>
      ) : (
        <>
          <h1 className="mt-2 text-4xl">Choose a password</h1>
          <p className="mb-8 mt-3 text-lg text-muted">You will use it with {session.user.email} to log in.</p>
          <form onSubmit={(e) => void submit(e)} className="space-y-4">
            <Field label="New password" hint="10 or more characters">
              <input className={input} type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Field label="Type it again">
              <input className={input} type="password" required autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
            </Field>
            {error && <p role="alert" className="text-sm font-semibold text-accent">{error}</p>}
            <Button type="submit" disabled={busy} className="w-full">{busy ? 'Saving…' : 'Save password'}</Button>
          </form>
        </>
      )}
    </main>
  )
}

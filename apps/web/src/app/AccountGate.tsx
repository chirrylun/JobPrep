import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { ACCOUNT_KEY, useAccountState } from '../lib/useAccount'
import type { Account } from '../lib/account'
import Logo from '../components/Logo'
import { Button } from '../components/Button'

/** Everything inside the app needs a signed-in person who has finished onboarding. */
export default function AccountGate({ children }: { children: (account: Account) => ReactNode }) {
  const queryClient = useQueryClient()
  const { data, isPending, isError, refetch } = useAccountState()

  useEffect(() => {
    if (!supabase) return
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
        void queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY })
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [queryClient])

  if (isPending) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-5 py-12">
        <Logo />
        <p className="mt-10 text-lg text-muted" role="status">Getting your dashboard ready...</p>
      </main>
    )
  }
  if (isError || !data) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-5 py-12">
        <Logo />
        <h1 className="mt-10 text-4xl">That didn't load</h1>
        <p className="mb-6 mt-3 text-lg text-muted">Check your connection and try again.</p>
        <div><Button onClick={() => void refetch()}>Try again</Button></div>
      </main>
    )
  }
  if (data.status === 'signed-out') return <Navigate to="/login" replace />
  if (data.status === 'no-roles') return <Navigate to="/start" replace />
  return <>{children(data.account)}</>
}

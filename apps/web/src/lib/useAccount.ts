import { useQuery } from '@tanstack/react-query'
import { fetchAccount } from './account'
import type { Account } from './account'

export const ACCOUNT_KEY = ['account'] as const

export function useAccountState() {
  return useQuery({ queryKey: ACCOUNT_KEY, queryFn: fetchAccount, staleTime: 60_000, retry: 1 })
}

/** For screens that sit inside the sign-in gate. Null only for a moment while signing out. */
export function useAccount(): Account | null {
  const { data } = useAccountState()
  return data?.status === 'ready' ? data.account : null
}

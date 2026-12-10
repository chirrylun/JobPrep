import { supabase } from './supabase'
import type { EmailBlock } from '../../../../packages/shared/src/index'

function db() {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}

export type InboxItem = {
  id: string
  kind: 'new_test' | 'new_practice' | 'profile_view' | 'campaign'
  title: string
  body: string | null
  link: string | null
  blocks: EmailBlock[] | null
  created_at: string
  read_at: string | null
}
export type Inbox = { unread: number; items: InboxItem[] }

export const INBOX_KEY = ['inbox'] as const
export const UNREAD_KEY = ['inbox', 'unread'] as const

export async function fetchUnread(): Promise<number> {
  const { data, error } = await db().rpc('my_unread_count')
  if (error) throw new Error(error.message)
  return Number(data ?? 0)
}

export async function fetchInbox(): Promise<Inbox> {
  const { data, error } = await db().rpc('my_inbox', { p_limit: 50 })
  if (error) throw new Error(error.message)
  return data as Inbox
}

/** No ids means everything. */
export async function markRead(ids?: string[]): Promise<void> {
  const { error } = await db().rpc('mark_inbox_read', { p_ids: ids ?? null })
  if (error) throw new Error(error.message)
}

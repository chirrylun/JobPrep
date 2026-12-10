import { supabase } from './supabase'
import type { PartnerKind, PartnerStats, PartnerStatus, PartnerVolume, ThreadMessage } from './partner'

function db() {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}

export const ADMIN_PARTNERS_KEY = ['admin', 'partners'] as const

export type AdminPartnerRow = {
  id: string; name: string; slug: string; status: PartnerStatus; kind: PartnerKind; volume: PartnerVolume
  contact_name: string; website: string; email: string | null; created_at: string; approved_at: string | null
  recruiters: number; candidates: number; unread: number; last_message_at: string | null
}

export type AdminPartnerDetail = Omit<AdminPartnerRow, 'recruiters' | 'candidates' | 'unread' | 'last_message_at'> & {
  note: string; return_origins: string[]; webhook_url: string; has_secret: boolean
  stats: PartnerStats; messages: ThreadMessage[]
}

export async function fetchAdminPartners(): Promise<AdminPartnerRow[]> {
  const { data, error } = await db().rpc('admin_affiliates')
  if (error) throw new Error(error.message)
  return data as AdminPartnerRow[]
}

export async function fetchAdminPartner(id: string): Promise<AdminPartnerDetail> {
  const { data, error } = await db().rpc('admin_affiliate_detail', { p_id: id })
  if (error) throw new Error(error.message)
  return data as AdminPartnerDetail
}

export async function setPartnerStatus(id: string, status: PartnerStatus): Promise<void> {
  const { error } = await db().rpc('admin_set_affiliate_status', { p_id: id, p_status: status })
  if (error) throw new Error(error.message)
}

export async function messagePartner(id: string, body: string): Promise<void> {
  const { error } = await db().rpc('admin_send_affiliate_message', { p_id: id, p_body: body })
  if (error) throw new Error(error.message)
}

export async function markPartnerThreadRead(id: string): Promise<void> {
  const { error } = await db().rpc('admin_mark_affiliate_read', { p_id: id })
  if (error) throw new Error(error.message)
}

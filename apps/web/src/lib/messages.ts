import { supabase } from './supabase'
import type { EmailBlock } from '../../../../packages/shared/src/index'

function db() {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}

export const MESSAGES_KEY = ['admin', 'messages'] as const

export type Audience = 'newsletter' | 'everyone' | 'seekers' | 'recruiters' | 'not_onboarded' | 'no_cv'

export const AUDIENCES: { value: Audience; label: string; hint: string }[] = [
  { value: 'newsletter', label: 'Newsletter subscribers', hint: 'People who joined from the website footer.' },
  { value: 'seekers', label: 'Job seekers', hint: 'Everyone with a job seeker profile.' },
  { value: 'recruiters', label: 'Recruiters', hint: 'Everyone with a recruiter profile.' },
  { value: 'not_onboarded', label: 'Signed up, not onboarded', hint: 'Made an account but never finished the questions.' },
  { value: 'no_cv', label: 'Onboarded, no CV', hint: 'Job seekers who have not added a CV yet.' },
  { value: 'everyone', label: 'Everyone', hint: 'All accounts and newsletter subscribers.' },
]

export type BroadcastRow = {
  id: string; name: string; audience: Audience; status: 'draft' | 'sending' | 'sent'; subject: string
  recipients: number; skipped: number; created_at: string; sent_at: string | null; sent: number; failed: number
}
export type AutomationRow = {
  key: 'no_onboarding' | 'no_cv'; name: string; enabled: boolean; include_existing: boolean; after_hours: number
  max_sends: number; gap_days: number; subject: string; preheader: string; blocks: EmailBlock[]; since: string | null
  fits_now: number; fits_all: number; sent: number; waiting: number
}
export type MessagesOverview = { cap_days: number; broadcasts: BroadcastRow[]; automations: AutomationRow[]; last_error: string | null }

export async function fetchMessages(): Promise<MessagesOverview> {
  const { data, error } = await db().rpc('admin_messages_overview')
  if (error) throw new Error(error.message)
  return data as MessagesOverview
}

export type Broadcast = {
  id: string; name: string; audience: Audience; track: string | null; level: string | null; subject: string; preheader: string
  blocks: EmailBlock[]; ignore_cap: boolean; status: 'draft' | 'sending' | 'sent'
}

export async function getBroadcast(id: string): Promise<Broadcast> {
  const { data, error } = await db().from('broadcasts').select('id,name,audience,track,level,subject,preheader,blocks,ignore_cap,status').eq('id', id).single()
  if (error) throw new Error(error.message)
  return data as Broadcast
}

export async function saveBroadcast(b: Omit<Broadcast, 'id' | 'status'> & { id?: string }): Promise<string> {
  const row = { name: b.name.trim() || 'Untitled campaign', audience: b.audience, track: b.track || null, level: b.level || null, subject: b.subject, preheader: b.preheader, blocks: b.blocks, ignore_cap: b.ignore_cap }
  if (b.id) {
    const { error } = await db().from('broadcasts').update(row).eq('id', b.id).eq('status', 'draft')
    if (error) throw new Error(error.message)
    return b.id
  }
  const { data: u } = await db().auth.getUser()
  const { data, error } = await db().from('broadcasts').insert({ ...row, created_by: u.user?.id }).select('id').single()
  if (error) throw new Error(error.message)
  return data.id as string
}

export async function deleteBroadcast(id: string) {
  const { error } = await db().from('broadcasts').delete().eq('id', id).eq('status', 'draft')
  if (error) throw new Error(error.message)
}

export type AudienceCount = { total: number; capped: number; cap_days: number }
export async function countAudience(audience: Audience, track: string | null, level: string | null): Promise<AudienceCount> {
  const { data, error } = await db().rpc('admin_audience_count', { p_audience: audience, p_track: track, p_level: level })
  if (error) throw new Error(error.message)
  return data as AudienceCount
}

export async function sendBroadcast(id: string): Promise<{ queued: number; skipped: number }> {
  const { data, error } = await db().rpc('admin_send_broadcast', { p_id: id })
  if (error) throw new Error(error.message)
  return data as { queued: number; skipped: number }
}

export async function sendTest(subject: string, preheader: string, blocks: EmailBlock[]) {
  const { error } = await db().rpc('admin_queue_test', { p_subject: subject, p_preheader: preheader, p_blocks: blocks })
  if (error) throw new Error(error.message)
}

export async function saveAutomation(key: string, patch: Partial<Pick<AutomationRow, 'include_existing' | 'after_hours' | 'max_sends' | 'gap_days' | 'subject' | 'preheader' | 'blocks'>>) {
  const { error } = await db().from('automations').update({ ...patch, updated_at: new Date().toISOString() }).eq('key', key)
  if (error) throw new Error(error.message)
}

export async function setAutomation(key: string, enabled: boolean) {
  const { error } = await db().rpc('admin_set_automation', { p_key: key, p_enabled: enabled })
  if (error) throw new Error(error.message)
}

export async function saveCap(days: number) {
  const { error } = await db().from('marketing_settings').update({ cap_days: days, updated_at: new Date().toISOString() }).eq('id', true)
  if (error) throw new Error(error.message)
}

export type EmailDelivery = { enabled: boolean; inbox_total: number; inbox_unread: number; waiting_for_email: number }

export const DELIVERY_KEY = ['admin', 'email-delivery'] as const

export async function fetchEmailDelivery(): Promise<EmailDelivery> {
  const { data, error } = await db().rpc('admin_email_delivery')
  if (error) throw new Error(error.message)
  return data as EmailDelivery
}

export async function setEmailDelivery(enabled: boolean) {
  const { error } = await db().rpc('admin_set_email_delivery', { p_enabled: enabled })
  if (error) throw new Error(error.message)
}

/** Upload an image for an email and return its public https address. */
export async function uploadEmailImage(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('Use a PNG, JPG, WebP or GIF image.')
  if (file.size > 2 * 1024 * 1024) throw new Error('Images must be under 2 MB. Email clients load big images slowly.')
  const ext = file.type.split('/')[1].replace('jpeg', 'jpg')
  const path = `${new Date().getFullYear()}/${crypto.randomUUID()}.${ext}`
  const { error } = await db().storage.from('email-images').upload(path, file, { contentType: file.type, cacheControl: '31536000' })
  if (error) throw new Error(error.message)
  return db().storage.from('email-images').getPublicUrl(path).data.publicUrl
}

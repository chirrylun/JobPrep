import { useOutletContext } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'

function db() {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}

/* ---- Remembering that someone signed in to reach the partner area ---- */

const INTENT = 'jp_partner_intent'

/** Sign-in links bring people back to /welcome. This note tells that page to send partners to their own dashboard. */
export function markPartnerIntent() {
  try { localStorage.setItem(INTENT, String(Date.now())) } catch { /* private mode: they land in the app and can open /partner themselves */ }
}
export function takePartnerIntent(): boolean {
  try {
    const at = Number(localStorage.getItem(INTENT))
    if (!at) return false
    localStorage.removeItem(INTENT)
    // A sign-in link is used within minutes. An old note is from a sign-in that was never finished.
    return Date.now() - at < 30 * 60_000
  } catch { return false }
}

/* ---- Types ---- */

export type PartnerStatus = 'pending' | 'active' | 'suspended'
export type PartnerKind = 'job_board' | 'ats' | 'community' | 'other'
export type PartnerVolume = 'small' | 'medium' | 'large'

export const KIND_LABEL: Record<PartnerKind, string> = { job_board: 'Job board', ats: 'Hiring software', community: 'Community or network', other: 'Something else' }
export const VOLUME_LABEL: Record<PartnerVolume, string> = { small: 'Under 100 jobs a month', medium: '100 to 1,000 jobs a month', large: 'Over 1,000 jobs a month' }

export type Partner = {
  id: string; status: PartnerStatus; name: string; slug: string; website: string; contact_name: string
  kind: PartnerKind; volume: PartnerVolume; return_origins: string[]; webhook_url: string
  created_at: string; approved_at: string | null; email: string | null; unread: number
}

export type PartnerStats = {
  recruiters: number; tests: number; started: number; completed: number; passed: number
  days: { day: string; recruiters: number; candidates: number }[]
  recent: { kind: string; score: number | null; created_at: string }[]
}

export type ThreadMessage = { id: string; from_admin: boolean; body: string; created_at: string; read_at: string | null }

export type PartnerApplication = {
  name: string; website: string; contact: string; kind: PartnerKind; volume: PartnerVolume; origins: string[]; note: string
}

/* ---- Calls ---- */

export const PARTNER_KEY = ['partner', 'me'] as const
export const PARTNER_STATS_KEY = ['partner', 'stats'] as const
export const PARTNER_INBOX_KEY = ['partner', 'inbox'] as const

export async function fetchPartner(): Promise<Partner | null> {
  const { data, error } = await db().rpc('partner_me')
  if (error) throw new Error(error.message)
  return (data as Partner | null) ?? null
}

export async function applyAsPartner(a: PartnerApplication): Promise<Partner> {
  const { data, error } = await db().rpc('partner_apply', {
    p_name: a.name, p_website: a.website, p_contact: a.contact, p_kind: a.kind, p_volume: a.volume, p_origins: a.origins, p_note: a.note,
  })
  if (error) throw new Error(error.message)
  return data as Partner
}

export async function updatePartner(v: { name: string; website: string; contact: string; origins: string[]; webhook: string }): Promise<Partner> {
  const { data, error } = await db().rpc('partner_update', { p_name: v.name, p_website: v.website, p_contact: v.contact, p_origins: v.origins, p_webhook: v.webhook })
  if (error) throw new Error(error.message)
  return data as Partner
}

export async function fetchPartnerStats(): Promise<PartnerStats> {
  const { data, error } = await db().rpc('partner_stats')
  if (error) throw new Error(error.message)
  return data as PartnerStats
}

export async function revealSecret(): Promise<string | null> {
  const { data, error } = await db().rpc('partner_secret')
  if (error) throw new Error(error.message)
  return (data as string | null) ?? null
}

export async function rollSecret(): Promise<string> {
  const { data, error } = await db().rpc('partner_roll_secret')
  if (error) throw new Error(error.message)
  return data as string
}

export async function fetchPartnerInbox(): Promise<ThreadMessage[]> {
  const { data, error } = await db().rpc('partner_inbox')
  if (error) throw new Error(error.message)
  return data as ThreadMessage[]
}

export async function sendPartnerMessage(body: string): Promise<void> {
  const { error } = await db().rpc('partner_send', { p_body: body })
  if (error) throw new Error(error.message)
}

export async function markPartnerRead(): Promise<void> {
  const { error } = await db().rpc('partner_mark_read')
  if (error) throw new Error(error.message)
}

export function usePartner(enabled = true) {
  return useQuery({ queryKey: PARTNER_KEY, queryFn: fetchPartner, enabled, staleTime: 30_000 })
}

/* ---- Small helpers ---- */

/** Turn what someone typed into a web address. Empty stays empty. */
export function asWebAddress(v: string): string {
  const t = v.trim()
  if (!t) return ''
  return /^https?:\/\//i.test(t) ? t : `https://${t}`
}

/** The site part of a web address ("https://www.example.com/jobs" becomes "https://www.example.com"), or '' if it is not one. */
export function originOf(v: string): string {
  const t = asWebAddress(v)
  if (!t) return ''
  try { const u = new URL(t); return u.protocol === 'https:' ? u.origin : '' } catch { return '' }
}

/** One address per line or comma. Returns clean origins (https://host), or an error to show. */
export function parseOrigins(raw: string): { origins: string[]; error: string } {
  const parts = raw.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean)
  const origins: string[] = []
  for (const p of parts) {
    let u: URL
    try { u = new URL(/^https?:\/\//i.test(p) ? p : `https://${p}`) } catch { return { origins: [], error: `"${p}" does not look like a web address.` } }
    if (u.protocol !== 'https:') return { origins: [], error: 'Return addresses must start with https://' }
    if (!origins.includes(u.origin)) origins.push(u.origin)
  }
  if (origins.length > 5) return { origins: [], error: 'You can add up to 5 return addresses.' }
  return { origins, error: '' }
}

/** The partner the dashboard is showing. Pages inside the dashboard read it from here. */
export function useThisPartner(): Partner {
  return useOutletContext<Partner>()
}

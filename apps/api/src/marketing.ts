import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'
import { EmailBlocksSchema, renderMarketing } from '@jobprep/shared'
import type { MarketingContent } from '@jobprep/shared'
import { emailConfigured, send } from './notifications'

// Sends the admin's automations, campaigns and newsletters from marketing_outbox
// (see supabase/migrations/20261206100000_marketing_messages.sql).

type Row = { id: string; kind: 'broadcast' | 'automation' | 'test'; ref: string | null; email: string; name: string | null; token: string; content: MarketingContent | null }

const APP_URL = () => (process.env.APP_URL ?? 'http://localhost:5173').replace(/\/$/, '')
const API_URL = () => (process.env.API_PUBLIC_URL ?? '').replace(/\/$/, '')
const REASON: Record<Row['kind'], string> = {
  broadcast: 'You are getting this because you have a JobsPrep account or joined our newsletter.',
  automation: 'You are getting this because you made a JobsPrep account.',
  test: 'This is a test of an email from the admin.',
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function contentFor(supabase: SupabaseClient, rows: Row[]): Promise<Map<string, MarketingContent>> {
  const found = new Map<string, MarketingContent>()
  const ids = [...new Set(rows.filter((r) => r.kind === 'broadcast' && r.ref).map((r) => r.ref!))]
  const keys = [...new Set(rows.filter((r) => r.kind === 'automation' && r.ref).map((r) => r.ref!))]
  if (ids.length) {
    const { data } = await supabase.from('broadcasts').select('id,subject,preheader,blocks').in('id', ids)
    for (const b of data ?? []) found.set(`broadcast:${b.id}`, { subject: b.subject, preheader: b.preheader, blocks: EmailBlocksSchema.catch([]).parse(b.blocks) })
  }
  if (keys.length) {
    const { data } = await supabase.from('automations').select('key,subject,preheader,blocks').in('key', keys)
    for (const a of data ?? []) found.set(`automation:${a.key}`, { subject: a.subject, preheader: a.preheader, blocks: EmailBlocksSchema.catch([]).parse(a.blocks) })
  }
  return found
}

/** One pass: queue automations, then send a small batch. Kept slow on purpose, to stay under Resend's rate limit. */
export async function runMarketing(supabase: SupabaseClient, log: { error: (...a: any[]) => void }) {
  const q = await supabase.rpc('enqueue_automations')
  if (q.error) log.error(q.error, 'enqueue_automations')
  if (!emailConfigured()) return { sent: 0, skipped: 'EMAIL_API_KEY / EMAIL_FROM not set' }

  const claimed = await supabase.rpc('claim_marketing', { p_limit: 30 })
  if (claimed.error) { log.error(claimed.error, 'claim_marketing'); return { sent: 0 } }
  const rows = (claimed.data ?? []) as Row[]
  if (!rows.length) return { sent: 0 }
  const content = await contentFor(supabase, rows)

  let sent = 0
  for (const r of rows) {
    const c = r.content ? { ...r.content, blocks: EmailBlocksSchema.catch([]).parse(r.content.blocks) } : content.get(`${r.kind}:${r.ref}`)
    if (!c || !c.subject || !c.blocks.length) { await supabase.rpc('finish_marketing', { p_ids: [r.id], p_error: 'campaign has no content' }); continue }
    const unsub = `${API_URL()}/notifications/unsubscribe?token=${r.token}&kind=promos`
    const first = r.name?.split(' ')[0] || 'there'
    const mail = renderMarketing(c, { first_name: first, app_url: APP_URL() }, unsub, REASON[r.kind])
    try {
      await send(r.email, { ...mail, unsub })
      await supabase.rpc('finish_marketing', { p_ids: [r.id] })
      sent++
    } catch (e: any) {
      log.error(e, 'marketing send failed')
      await supabase.rpc('finish_marketing', { p_ids: [r.id], p_error: String(e.message).slice(0, 300) })
    }
    await sleep(700)
  }
  return { sent }
}

export function registerMarketing(app: FastifyInstance, supabase: SupabaseClient) {
  let busy = false
  setInterval(async () => {
    if (busy) return
    busy = true
    try { await runMarketing(supabase, app.log) } catch (e) { app.log.error(e, 'marketing run') } finally { busy = false }
  }, 60_000).unref()
}

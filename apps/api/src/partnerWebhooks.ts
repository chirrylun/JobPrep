import { createHmac } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'

// Sends each finished applicant's result to the partner's webhook address (see 20261211140000_partner_launch_and_results.sql).
// The body is signed with the partner's secret so they can check it came from us:
//   JobsPrep-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">
// A failed delivery is tried again later (the database spaces the tries out and stops after 8).

type Job = { id: number; payload: Record<string, unknown>; url: string; secret: string }

/** A partner types their own address, so never let it point at our own network. */
function privateAddress(ip: string): boolean {
  if (ip.includes(':')) {
    const v = ip.toLowerCase()
    return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:')
  }
  const [a, b] = ip.split('.').map(Number)
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
}

async function safeUrl(raw: string): Promise<URL> {
  const u = new URL(raw)
  if (u.protocol !== 'https:') throw new Error('Webhook address must be https')
  const addrs = isIP(u.hostname) ? [{ address: u.hostname }] : await lookup(u.hostname, { all: true })
  if (addrs.length === 0 || addrs.some((a) => privateAddress(a.address))) throw new Error('Webhook address is not allowed')
  return u
}

export async function sendOne(job: Job): Promise<void> {
  const url = await safeUrl(job.url)
  const body = JSON.stringify(job.payload)
  const t = Math.floor(Date.now() / 1000)
  const v1 = createHmac('sha256', job.secret).update(`${t}.${body}`).digest('hex')
  const res = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'JobsPrep-Webhooks/1', 'JobsPrep-Signature': `t=${t},v1=${v1}` },
    body,
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error(`Your server answered ${res.status}`)
}

export async function runPartnerWebhooks(supabase: SupabaseClient, log: { error: (...a: any[]) => void }) {
  const { data, error } = await supabase.rpc('claim_partner_webhooks', { p_limit: 20 })
  if (error) { log.error(error, 'claim webhooks'); return 0 }
  const jobs = (data ?? []) as Job[]
  for (const job of jobs) {
    try {
      await sendOne(job)
      await supabase.rpc('finish_partner_webhook', { p_id: job.id, p_ok: true })
    } catch (e) {
      await supabase.rpc('finish_partner_webhook', { p_id: job.id, p_ok: false, p_error: e instanceof Error ? e.message : 'Failed' })
    }
  }
  return jobs.length
}

export function registerPartnerWebhooks(app: FastifyInstance, supabase: SupabaseClient) {
  let busy = false
  setInterval(async () => {
    if (busy) return
    busy = true
    try { await runPartnerWebhooks(supabase, app.log) } catch (e) { app.log.error(e, 'partner webhooks') } finally { busy = false }
  }, 30_000).unref()
}

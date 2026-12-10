import { timingSafeEqual } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'
import { emailHeader } from '@jobprep/shared'

// Sends the emails queued by the database (see supabase/migrations/20261205220000_notifications.sql).
// Provider: Resend (https://resend.com). Nothing is sent until EMAIL_API_KEY and EMAIL_FROM are set.

type Row = { id: string; user_id: string; kind: 'new_test' | 'new_practice' | 'profile_view'; payload: Record<string, any> }
type Target = { user_id: string; email: string; name: string | null; token: string }

const APP_URL = () => (process.env.APP_URL ?? 'http://localhost:5173').replace(/\/$/, '')
const API_URL = () => (process.env.API_PUBLIC_URL ?? '').replace(/\/$/, '')
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const LEVEL: Record<string, string> = { entry: 'Entry', junior: 'Junior', mid: 'Mid-level', senior: 'Senior', lead: 'Lead' }
const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n)
const WORD = ['', 'Easy', 'Medium', 'Hard']

const unsubLink = (token: string, kind: string) => `${API_URL()}/notifications/unsubscribe?token=${token}&kind=${kind}`

function shell(body: string, footer: string) {
  return `<!doctype html><html><body style="margin:0;background:#f6f2ea;font-family:Geist,-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1a1a1a">
<div style="max-width:520px;margin:0 auto;padding:32px 20px">
${emailHeader(APP_URL())}
${body}
<p style="margin-top:32px;font-size:12px;color:#777;line-height:1.5">${footer}</p></div></body></html>`
}
const button = (href: string, label: string) =>
  `<p style="margin:24px 0"><a href="${esc(href)}" style="background:#1a1a1a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600;display:inline-block">${esc(label)}</a></p>`

function card(r: Row) {
  const p = r.payload
  const d = Number(p.difficulty) || 1
  const link = r.kind === 'new_test' && p.slug ? `${APP_URL()}/t/${p.slug}` : `${APP_URL()}/app/practise`
  return `<div style="border:1px solid #e3ddd0;border-radius:12px;padding:14px 16px;margin:10px 0;background:#fff">
<a href="${esc(link)}" style="color:#1a1a1a;font-weight:600;text-decoration:none">${esc(p.title)}</a>
<div style="font-size:13px;color:#666;margin-top:4px">${esc(p.track)} · ${esc(LEVEL[p.level] ?? p.level)} · <span style="color:#c2410c">${stars(d)}</span> ${WORD[d]}${p.minutes ? ` · ${esc(p.minutes)} min` : ''}</div></div>`
}

export function buildEmail(rows: Row[], to: Target): { subject: string; html: string; text: string; unsub: string } {
  const first = to.name?.split(' ')[0] || 'there'
  const hi = `<p style="font-size:16px">Hi ${esc(first)},</p>`
  const view = rows.find((r) => r.kind === 'profile_view')
  if (view && rows.length === 1) {
    const pro = !!view.payload.pro
    const who = pro ? `${view.payload.name}${view.payload.company ? ` from ${view.payload.company}` : ''}` : 'A recruiter'
    const body = pro
      ? `${hi}<p style="font-size:16px;line-height:1.5"><b>${esc(who)}</b> just looked at your profile.</p>${button(`${APP_URL()}/app/profile#views`, 'See who is looking')}`
      : `${hi}<p style="font-size:16px;line-height:1.5">A recruiter just looked at your profile.</p><p style="font-size:14px;color:#555;line-height:1.5">With Pro you can see who it was and which company they are with.</p>${button(`${APP_URL()}/app/billing`, 'See Pro')}`
    const unsub = unsubLink(to.token, 'profile_view')
    return {
      subject: pro ? `${view.payload.name} viewed your profile` : 'A recruiter viewed your profile',
      html: shell(body, `You get this the first time each recruiter views your profile. <a href="${esc(unsub)}">Turn these off</a>.`),
      text: `Hi ${first},\n\n${pro ? `${who} just looked at your profile.` : 'A recruiter just looked at your profile. Upgrade to Pro to see who.'}\n\n${APP_URL()}/app\n\nTurn these off: ${unsub}`,
      unsub,
    }
  }
  const items = rows.filter((r) => r.kind !== 'profile_view')
  const tests = items.filter((r) => r.kind === 'new_test')
  const practice = items.filter((r) => r.kind === 'new_practice')
  const section = (title: string, list: Row[]) => (list.length ? `<h3 style="margin:20px 0 4px;font-size:15px">${title}</h3>${list.map(card).join('')}` : '')
  const body = `${hi}<p style="font-size:16px;line-height:1.5">${items.length === 1 ? 'There is something new that fits your role and skills.' : 'There are new things that fit your role and skills.'}</p>${section('Tests from recruiters', tests)}${section('New practice', practice)}${button(`${APP_URL()}/app`, 'Open JobPrep')}`
  const unsub = unsubLink(to.token, 'all')
  return {
    subject: items.length === 1 ? `New for you: ${items[0].payload.title}` : `${items.length} new tests and practice sets for you`,
    html: shell(body, `You get this because it matches your role or skills. <a href="${esc(unsub)}">Unsubscribe</a> from all of these.`),
    text: `Hi ${first},\n\n${items.map((r) => `- ${r.payload.title} (${LEVEL[r.payload.level] ?? r.payload.level}, ${WORD[Number(r.payload.difficulty) || 1]})`).join('\n')}\n\n${APP_URL()}/app\n\nUnsubscribe: ${unsub}`,
    unsub,
  }
}

export async function send(to: string, mail: ReturnType<typeof buildEmail>) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.EMAIL_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM, to, subject: mail.subject, html: mail.html, text: mail.text,
      headers: { 'List-Unsubscribe': `<${mail.unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    }),
  })
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`)
}

/** The admin's switch (Admin > Messages). Off means everything goes to the in-app inbox instead of email. */
export async function emailEnabled(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.rpc('email_delivery_enabled')
  return !error && data === true
}

export const emailConfigured = () => !!process.env.EMAIL_API_KEY && !!process.env.EMAIL_FROM

/** One pass: turn events into outbox rows, then send what is waiting. Matches go out as one email per person. */
export async function runNotifications(supabase: SupabaseClient, log: { info: (...a: any[]) => void; error: (...a: any[]) => void }) {
  const fan = await supabase.rpc('process_notification_events')
  if (fan.error) { log.error(fan.error, 'process_notification_events'); return { queued: 0, sent: 0 } }
  // Email is switched off in Admin > Messages (or not set up yet): the inbox copy already exists, so just mark these as handled.
  const emailOn = await emailEnabled(supabase)
  if (!emailOn || !emailConfigured()) {
    const routed = await supabase.rpc('route_notifications_to_inbox')
    if (routed.error) log.error(routed.error, 'route_notifications_to_inbox')
    return { queued: fan.data as number, sent: 0, inbox: (routed.data as number) ?? 0, skipped: emailOn ? 'EMAIL_API_KEY / EMAIL_FROM not set' : 'email is off, notifications go to the inbox' }
  }

  const claimed = await supabase.rpc('claim_notifications', { p_limit: 200 })
  if (claimed.error) { log.error(claimed.error, 'claim_notifications'); return { queued: fan.data as number, sent: 0 } }
  const rows = (claimed.data ?? []) as Row[]
  const byUser = new Map<string, Row[]>()
  for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r])
  const targets = await supabase.rpc('notification_targets', { p_users: [...byUser.keys()] })
  const info = new Map<string, Target>(((targets.data ?? []) as Target[]).map((t) => [t.user_id, t]))

  let sent = 0
  for (const [uid, list] of byUser) {
    const t = info.get(uid)
    if (!t) { await supabase.rpc('finish_notifications', { p_ids: list.map((r) => r.id), p_error: 'no email address' }); continue }
    // Profile-view mails go on their own; the rest are bundled.
    const groups: Row[][] = [...list.filter((r) => r.kind === 'profile_view').map((r) => [r]), list.filter((r) => r.kind !== 'profile_view')].filter((g) => g.length)
    for (const g of groups) {
      try {
        await send(t.email, buildEmail(g, t))
        await supabase.rpc('finish_notifications', { p_ids: g.map((r) => r.id) })
        sent++
      } catch (e: any) {
        log.error(e, 'send failed')
        await supabase.rpc('finish_notifications', { p_ids: g.map((r) => r.id), p_error: String(e.message).slice(0, 300) })
      }
    }
  }
  return { queued: fan.data as number, sent }
}

export function registerNotificationRoutes(app: FastifyInstance, supabase: SupabaseClient) {
  // The one-click link in every email. No sign-in needed; the token is the proof.
  app.get('/notifications/unsubscribe', async (req, reply) => {
    const { token, kind } = req.query as { token?: string; kind?: string }
    const ok = token && /^[0-9a-f-]{36}$/i.test(token) && ['new_test', 'new_practice', 'profile_view', 'all', 'promos'].includes(kind ?? 'all')
      ? (kind === 'promos'
          ? (await supabase.rpc('unsubscribe_marketing', { p_token: token })).data
          : (await supabase.rpc('unsubscribe_by_token', { p_token: token, p_kind: kind ?? 'all' })).data)
      : false
    reply.type('text/html').send(shell(
      `<h2 style="margin:0 0 8px">${ok ? 'You are unsubscribed' : 'That link did not work'}</h2><p style="font-size:16px;line-height:1.5">${ok ? 'We will not send you these emails any more. You can turn them back on in your settings.' : 'It may be out of date. You can change your emails in your JobPrep settings.'}</p>${button(`${APP_URL()}/app`, 'Open JobPrep')}`, ''))
  })
  app.post('/notifications/unsubscribe', async (req, reply) => { // one-click POST from mail clients
    const { token, kind } = req.query as { token?: string; kind?: string }
    if (token && /^[0-9a-f-]{36}$/i.test(token)) {
      if (kind === 'promos') await supabase.rpc('unsubscribe_marketing', { p_token: token })
      else await supabase.rpc('unsubscribe_by_token', { p_token: token, p_kind: kind ?? 'all' })
    }
    return reply.send({ ok: true })
  })
  // Manual or scheduled trigger (Render cron, a ping, etc.).
  app.post('/notifications/run', async (req, reply) => {
    const secret = process.env.NOTIFY_RUN_SECRET
    const given = String(req.headers['x-run-secret'] ?? '')
    if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) return reply.code(401).send({ error: 'No' })
    return runNotifications(supabase, app.log)
  })

  // Also run by itself every minute, so no extra scheduler is needed.
  let busy = false
  setInterval(async () => {
    if (busy) return
    busy = true
    try { await runNotifications(supabase, app.log) } catch (e) { app.log.error(e, 'notifications run') } finally { busy = false }
  }, 60_000).unref()
}

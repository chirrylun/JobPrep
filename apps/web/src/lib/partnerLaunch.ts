import { supabase } from './supabase'

/* A partner's signed links. See supabase/migrations/20261211140000_partner_launch_and_results.sql for what is signed. */

export type Launch = { slug: string; job: string; title: string; category: string; email: string; ret: string; ts: number; sig: string }
export type LaunchInfo = { partner: string; slug: string; job_ref: string; title: string; category: string; email: string; return_url: string }
export type Apply = { slug: string; job: string; applicant: string; ret: string; ts: number; sig: string }
export type PartnerResult = { partner: string; return_url: string; passed: boolean | null; score: number | null; token: string }

const RETURN_KEY = 'jp_return_to'

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('Sign-in is not set up.')
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw new Error(/not valid|expired|Sign in|not found|not for that/i.test(error.message) ? error.message : 'Something went wrong. Please try again.')
  return data as T
}

export function readLaunch(slug: string, q: URLSearchParams): Launch | null {
  const ts = Number(q.get('ts'))
  const job = q.get('job'), ret = q.get('return'), sig = q.get('sig')
  if (!job || !ret || !sig || !Number.isFinite(ts) || !ts) return null
  return { slug, job, title: q.get('title') ?? '', category: q.get('category') ?? '', email: q.get('email') ?? '', ret, ts, sig }
}
export const checkLaunch = (l: Launch) =>
  call<LaunchInfo>('partner_launch_check', { p_slug: l.slug, p_job_ref: l.job, p_title: l.title, p_category: l.category, p_email: l.email, p_return: l.ret, p_ts: l.ts, p_sig: l.sig })
export const linkJob = (l: Launch, test: string) =>
  call<{ slug: string; test: string; title: string }>('partner_link_job', { p_slug: l.slug, p_job_ref: l.job, p_title: l.title, p_category: l.category, p_email: l.email, p_return: l.ret, p_ts: l.ts, p_sig: l.sig, p_test: test })

/** The applicant's link carries pp (partner code), pj (job), pa (applicant), pr (return page), pts (time) and psig. */
export function readApply(q: URLSearchParams): Apply | null {
  const slug = q.get('pp'), job = q.get('pj'), applicant = q.get('pa'), ret = q.get('pr'), sig = q.get('psig'), ts = Number(q.get('pts'))
  if (!slug || !job || !applicant || !ret || !sig || !ts) return null
  return { slug, job, applicant, ret, ts, sig }
}
export const bindAttempt = (attempt: string, a: Apply) =>
  call<void>('partner_bind_attempt', { p_attempt: attempt, p_slug: a.slug, p_job_ref: a.job, p_applicant: a.applicant, p_return: a.ret, p_ts: a.ts, p_sig: a.sig })
export const fetchPartnerResult = (attempt: string) => call<PartnerResult | null>('partner_result', { p_attempt: attempt })

/** Where to send the applicant back, carrying the signed result. */
export function backToPartner(r: PartnerResult): string {
  try { const u = new URL(r.return_url); u.searchParams.set('jobsprep_result', r.token); return u.toString() } catch { return r.return_url }
}

/* Sign-in takes people away from the setup page. This note brings them back, once, within half an hour. */
export function rememberReturn(path: string) { try { localStorage.setItem(RETURN_KEY, JSON.stringify({ path, at: Date.now() })) } catch { /* then they simply land in the app */ } }
export function takeReturn(): string | null {
  try {
    const raw = localStorage.getItem(RETURN_KEY)
    if (!raw) return null
    localStorage.removeItem(RETURN_KEY)
    const { path, at } = JSON.parse(raw) as { path: string; at: number }
    return Date.now() - at < 30 * 60_000 && /^\/connect\/[a-z0-9-]+\?/.test(path) ? path : null
  } catch { return null }
}

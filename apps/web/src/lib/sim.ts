import { supabase } from './supabase'
import { API_BASE } from './apiBase'

/** What the server lets the phone see. Matches PlayerView in @jobprep/sim. */
export type SimView = {
  title: string
  brief: string
  done: boolean
  progress: { turn: number; of: number; stage?: { label: string; index: number; of: number } }
  messages: string[]
  things: { id: string; name: string; note?: string; stats: { label: string; value: string }[]; actions: string[] }[]
  actions: { id: string; label: string; hint?: string; applies: 'thing' | 'world' }[]
  worldStats: { label: string; value: string }[]
}
export type SimModule = { index: number; of: number; title: string }
/** One screen: the view, which part of the test it belongs to and the seconds left on the test's clock. */
export type SimScreen = { done?: boolean; view?: SimView; module?: SimModule; secondsLeft: number | null }
export type SimScore = { score: number; band: string; strongest?: string; weakest?: string }

export class SimError extends Error {
  code: number
  view?: SimView
  constructor(message: string, code: number, view?: SimView) { super(message); this.code = code; this.view = view }
}

export async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const { data: s } = (await supabase?.auth.getSession()) ?? { data: { session: null } }
  const token = s.session?.access_token
  if (!token) throw new SimError('Please sign in again.', 401)
  const r = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null)
  if (!r) throw new SimError('We could not reach the server. Check your connection and try again.', 0)
  const data = (await r.json().catch(() => ({}))) as T & { error?: string; view?: SimView }
  if (!r.ok) throw new SimError(r.status === 410 ? 'Time is up.' : r.status === 429 && data.error ? data.error : `Something went wrong. Please try again. (Code ${r.status}${data.error ? `: ${data.error}` : ''})`, r.status, data.view)
  return data
}

export const simStart = (ta: string) => call<SimScreen>('POST', `/sim/${ta}/start`)
export const simAct = (ta: string, seq: number, actionId: string, thingId?: string) =>
  call<SimScreen>('POST', `/sim/${ta}/act`, { seq, actionId, ...(thingId ? { thingId } : {}) })
export const simFinish = (ta: string) => call<SimScore>('POST', `/sim/${ta}/finish`)

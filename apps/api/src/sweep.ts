import type { SupabaseClient } from '@supabase/supabase-js'
import { markAllCode } from './code'
import type { CodeMod } from './code'

const GRACE_MS = 2 * 60_000   // the browser gets two minutes to close the test itself
const EVERY_MS = 5 * 60_000
const BATCH = 50

/**
 * Closes hands-on tests (simulations, coding) that ran out of time while nobody was looking, for example a closed tab or a dead phone.
 * Anything that was done counts, anything that was not scores 0, the same as when the person is there at the end.
 * It is safe to run more than once, or from two servers at the same time: closing an attempt that is already closed does nothing.
 */
export async function closeExpired(db: SupabaseClient, finalize: (taId: string, uid: string) => Promise<void>, log: { info: (o: object, m: string) => void; error: (o: object, m: string) => void }) {
  const { data: late, error } = await db.rpc('expired_hands_on', { p_grace_seconds: GRACE_MS / 1000, p_limit: BATCH })
  if (error) throw new Error(error.message)
  if (!late?.length) return 0
  let closed = 0
  for (const a of late as { attempt_id: string; user_id: string; settings: { sim?: unknown[]; code?: CodeMod[] } | null }[]) {
    const s = a.settings ?? {}
    try {
      if (Array.isArray(s.code) && s.code.length > 0) await markAllCode(db, a.attempt_id, a.user_id, s.code)
      await finalize(a.attempt_id, a.user_id)
      closed++
    } catch (e) {
      log.error({ attempt: a.attempt_id, err: (e as Error).message }, 'sweep: could not close an expired attempt')
    }
  }
  if (closed > 0) log.info({ closed }, 'sweep: closed expired hands-on attempts')
  return closed
}

/** Runs closeExpired now and every few minutes. */
export function startSweep(db: SupabaseClient, finalize: (taId: string, uid: string) => Promise<void>, log: Parameters<typeof closeExpired>[2]) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try { await closeExpired(db, finalize, log) } catch (e) { log.error({ err: (e as Error).message }, 'sweep failed') }
    running = false
  }
  setTimeout(() => void tick(), 30_000)
  setInterval(() => void tick(), EVERY_MS).unref()
}

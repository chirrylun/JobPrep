import { supabase } from './supabase'

const KEY = 'jp_partner_ref'

/** A partner's link looks like jobsprep.online/anything?ref=their-code. Remember the code until the person signs in. */
export function rememberPartnerRef() {
  try {
    const code = new URLSearchParams(window.location.search).get('ref')?.trim().toLowerCase()
    if (code && /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(code)) localStorage.setItem(KEY, code)
  } catch { /* storage can be unavailable: attribution is then skipped, nothing else changes */ }
}

/** Tell the server which partner sent this recruiter. First touch wins on the server, so repeating it is safe. */
export async function claimPartnerRef() {
  try {
    const code = localStorage.getItem(KEY)
    if (!code || !supabase) return
    const { error } = await supabase.rpc('claim_partner_ref', { p_slug: code })
    if (!error) localStorage.removeItem(KEY)
  } catch { /* try again next visit */ }
}

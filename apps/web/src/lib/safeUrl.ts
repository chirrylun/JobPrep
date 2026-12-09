/**
 * Links people type into their profile are shown to recruiters and admins, so only plain web addresses are allowed.
 * "javascript:" and similar would run code when clicked. Returns null when the link is not safe to open.
 */
export function safeUrl(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim()
  if (!v) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`
  try {
    const u = new URL(withScheme)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null
  } catch {
    return null
  }
}

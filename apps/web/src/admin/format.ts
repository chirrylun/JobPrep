export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return 'Never'
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'Just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export const ROLE_LABEL: Record<string, string> = { seeker: 'Job seeker', recruiter: 'Recruiter' }

/** A plain sentence for one activity event. */
export function describeEvent(kind: string, meta: Record<string, unknown>): string {
  const title = typeof meta.title === 'string' ? `“${meta.title}”` : ''
  switch (kind) {
    case 'role_added': return `Started as a ${(ROLE_LABEL[String(meta.role)] ?? String(meta.role)).toLowerCase()}`
    case 'visibility_changed': return meta.visible ? 'Became visible to recruiters' : 'Hid their profile from recruiters'
    case 'cv_approved': return 'Approved their CV'
    case 'cv_updated': return 'Updated their CV'
    case 'portfolio_added': return `Added a project ${title}`.trim()
    case 'portfolio_removed': return `Removed a project ${title}`.trim()
    case 'test_created': return `Created a ${meta.mode === 'real' ? 'real' : 'practice'} test ${title}`.trim()
    case 'test_published': return `Published a test ${title}`.trim()
    case 'test_draft': return `Moved a test back to draft ${title}`.trim()
    case 'test_archived': return `Archived a test ${title}`.trim()
    case 'test_listed': return `Listed a test publicly ${title}`.trim()
    case 'test_unlisted': return `Removed a test from the public list ${title}`.trim()
    case 'ai_training_on': return `Let us train AI on their questions ${title}`.trim()
    case 'ai_training_off': return `Stopped AI training on their questions ${title}`.trim()
    case 'guest_results_saved': return `Created an account and kept ${typeof meta.attempts === 'number' ? meta.attempts : 'their'} test result${meta.attempts === 1 ? '' : 's'} from before sign-up`
    case 'attempt_started': return `Started a test ${title}`.trim()
    case 'attempt_submitted': return `Finished a test ${title}${typeof meta.percent === 'number' ? ` (${meta.percent}%)` : ''}`.trim()
    default: return kind.replace(/_/g, ' ')
  }
}

/** "testInterest" -> "Test interest" */
export function humanKey(k: string): string {
  const s = k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').toLowerCase()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function humanValue(v: unknown): string {
  if (Array.isArray(v)) return v.map(humanValue).join(', ')
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

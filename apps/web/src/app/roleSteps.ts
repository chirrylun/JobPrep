import { STEPS } from '../onboarding/steps'
import type { Step } from '../onboarding/steps'
import type { Role } from '../lib/account'

/**
 * The questions for one role, without the two we already know (who they are and their name).
 * Job seekers get every seeker question, including "should recruiters see you".
 */
export function roleSteps(role: Role): Step[] {
  return STEPS.filter(
    (s) => s.id !== 'path' && s.id !== 'name' && s.paths.some((p) => (role === 'recruiter' ? p === 'hire' : p !== 'hire')),
  )
}

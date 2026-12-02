import type { OnboardingAnswers } from '../../../../packages/shared/src/index'
import { supabase } from './supabase'

const KEY = 'jobprep.onboarding.v1'

export type Draft = {
  sessionId: string
  answers: OnboardingAnswers
  stepId: string
  done: boolean
}

function newSessionId() {
  return crypto.randomUUID()
}

export function loadDraft(): Draft {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const d = JSON.parse(raw) as Draft
      if (d && typeof d.sessionId === 'string' && d.answers) return d
    }
  } catch {
    /* private mode or bad data: start fresh */
  }
  return { sessionId: newSessionId(), answers: {}, stepId: 'path', done: false }
}

export function storeDraft(d: Draft) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d))
  } catch {
    /* ignore */
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

/** Save to Supabase. Never throws: the device copy is the safety net. */
export async function saveToServer(d: Draft) {
  if (!supabase) return
  const { error } = await supabase.rpc('save_onboarding', {
    p_session_id: d.sessionId,
    p_answers: d.answers,
    p_last_step: d.stepId,
    p_completed: d.done,
  })
  if (error) console.warn('Could not save onboarding answers', error.message)
}

/** After sign-up: attach the saved answers to the new account. */
export async function claimOnServer(sessionId: string) {
  if (!supabase) return false
  const { error } = await supabase.rpc('claim_onboarding', { p_session_id: sessionId })
  if (error) {
    console.warn('Could not attach onboarding answers', error.message)
    return false
  }
  return true
}

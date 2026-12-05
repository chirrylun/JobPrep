import { OnboardingAnswersSchema, RoleSchema } from '../../../../packages/shared/src/index'
import type { OnboardingAnswers, Role } from '../../../../packages/shared/src/index'
import { supabase } from './supabase'

export type { Role }
export type RoleRow = { role: Role; answers: OnboardingAnswers; visible: boolean }
export type Account = {
  userId: string
  email: string
  roles: Partial<Record<Role, RoleRow>>
  /** The role they are using right now */
  active: Role
}
export type AccountState =
  | { status: 'signed-out' }
  | { status: 'no-roles' }
  | { status: 'ready'; account: Account }

type Db = NonNullable<typeof supabase>

async function loadRoles(db: Db, userId: string) {
  const [rolesRes, settingsRes] = await Promise.all([
    db.from('account_roles').select('role, answers, visible').eq('user_id', userId),
    db.from('account_settings').select('active_role').eq('user_id', userId).maybeSingle(),
  ])
  if (rolesRes.error) throw new Error(rolesRes.error.message)

  const roles: Partial<Record<Role, RoleRow>> = {}
  for (const r of rolesRes.data ?? []) {
    const role = RoleSchema.safeParse(r.role)
    if (!role.success) continue
    const answers = OnboardingAnswersSchema.safeParse(r.answers)
    roles[role.data] = { role: role.data, answers: answers.success ? answers.data : {}, visible: Boolean(r.visible) }
  }
  const saved = RoleSchema.safeParse(settingsRes.data?.active_role)
  const active = saved.success && roles[saved.data] ? saved.data : (Object.keys(roles)[0] as Role | undefined)
  return { roles, active }
}

/**
 * Who is signed in, which roles they have, and which one is active.
 * First visit after sign-up: turns their saved onboarding answers into their first role.
 */
export async function fetchAccount(): Promise<AccountState> {
  if (!supabase) return { status: 'signed-out' }
  const { data } = await supabase.auth.getSession()
  const user = data.session?.user
  // Guests (people taking a test without an account) are not signed in to the app.
  if (!user || user.is_anonymous) return { status: 'signed-out' }

  let { roles, active } = await loadRoles(supabase, user.id)
  if (!active) {
    const { error } = await supabase.rpc('bootstrap_account')
    if (error) throw new Error(error.message)
    ;({ roles, active } = await loadRoles(supabase, user.id))
  }
  if (!active) return { status: 'no-roles' }
  return { status: 'ready', account: { userId: user.id, email: user.email ?? '', roles, active } }
}

async function rpc(name: string, args?: Record<string, unknown>) {
  if (!supabase) return 'Sign-in is not switched on yet.'
  const { error } = await supabase.rpc(name, args)
  return error ? error.message : null
}

export const addRole = (role: Role, answers: OnboardingAnswers) => rpc('add_role', { p_role: role, p_answers: answers })
export const setActiveRole = (role: Role) => rpc('set_active_role', { p_role: role })
export const updateSeekerAnswers = (answers: OnboardingAnswers) => rpc('update_seeker_answers', { p_answers: answers })
export const updateRecruiterAnswers = (answers: OnboardingAnswers) => rpc('update_recruiter_answers', { p_answers: answers })
export const setVisibility = (visible: boolean) => rpc('set_visibility', { p_visible: visible })

export async function signOut() {
  await supabase?.auth.signOut()
}

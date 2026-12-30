import { useState } from 'react'
import { Button } from '../components/Button'
import { Choice } from '../admin/ui'
import { Card } from './Card'
import { Chip } from './filters'
import { requestRole } from '../lib/tests'
import { useRolePreview } from '../lib/tests'
import type { RolePack } from '../lib/tests'
import { SkillPicker } from '../components/FilterBar'
import { pill } from '../components/pill'
import { CATEGORIES, categoryOf, findRole, suggestRole } from '../lib/categories'
import type { RoleDef } from '../lib/categories'

const field = 'w-full rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink'

/** The test a recruiter chose: the ready-made role test and the skills it should check. The time belongs to the test, so recruiters do not set it. */
export type RolePick = { slug: string; skills: string[] }

/** Everything this step decides: the role, the test skills, the skills to find people by, or no test. */
export type Focus = { roleId: string; pick: RolePick | null; skills: string[]; open: boolean }

/**
 * One step for "what should this job check?". Choose the kind of work, then the role, then the skills that matter.
 * Roles with a ready-made test get that test; the recruiter only chooses skills and never sees how the test is built.
 */
export function RoleChooser({ packs, loading, title, level, value, onChange }: {
  packs: RolePack[]; loading: boolean; title: string; level: string; value: Focus; onChange: (f: Focus) => void
}) {
  const suggested = suggestRole(title)
  const [cat, setCat] = useState(() => categoryOf(value.roleId)?.id ?? (suggested ? categoryOf(suggested.id)?.id ?? '' : ''))
  const category = CATEGORIES.find((c) => c.id === cat) ?? null
  const role = findRole(value.roleId)
  const pack = role?.pack ? packs.find((p) => p.slug === role.pack) ?? null : null
  const picked = value.pick?.skills ?? []
  const preview = useRolePreview(pack && picked.length > 0 ? pack.slug : null, { skills: picked, level })

  function chooseRole(r: RoleDef) {
    const p = r.pack ? packs.find((x) => x.slug === r.pack) : null
    onChange({ roleId: r.id, pick: p ? { slug: p.slug, skills: [] } : null, skills: [], open: !p })
  }
  const toggleTest = (id: string) => {
    if (!value.pick) return
    const has = value.pick.skills.includes(id)
    onChange({ ...value, pick: { ...value.pick, skills: has ? value.pick.skills.filter((k) => k !== id) : [...value.pick.skills, id] } })
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-2 text-sm font-semibold">Kind of work</p>
        <div role="group" aria-label="Kind of work" className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => <Chip key={c.id} on={cat === c.id} onClick={() => setCat(c.id)}>{c.label}</Chip>)}
        </div>
        {suggested && !category && <p className="mt-2 text-sm text-muted">Your title looks like <button type="button" className="font-semibold text-ink underline" onClick={() => { setCat(categoryOf(suggested.id)?.id ?? ''); chooseRole(suggested) }}>{suggested.label}</button>.</p>}
      </div>

      {category && (
        <div>
          <p className="mb-2 text-sm font-semibold">Which role?</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {category.roles.map((r) => (
              <Choice key={r.id} selected={value.roleId === r.id} onClick={() => chooseRole(r)} title={r.label} hint={suggested?.id === r.id ? 'Matches your job title' : undefined} />
            ))}
          </div>
        </div>
      )}

      {role && (
        <Card>
          <p className="font-semibold">What should we check?</p>
          <p className="mt-1 text-sm text-muted">Pick the skills that matter most for this job.</p>
          {pack && value.pick ? (
            <>
              <div role="group" aria-label="Skills to check" className="mt-3 flex flex-wrap gap-2">
                {pack.skills.map((k) => {
                  const on = value.pick?.skills.includes(k.id) ?? false
                  return <button key={k.id} type="button" aria-pressed={on} onClick={() => toggleTest(k.id)} className={pill(on)}>{k.label}</button>
                })}
              </div>
              {value.pick.skills.length === 0 && <p className="mt-3 text-sm font-semibold text-accent">Pick at least one skill to continue.</p>}
              {value.pick.skills.length > 0 && preview.data && preview.data.uncovered.length > 0 && (
                <p role="alert" className="mt-3 text-sm font-semibold text-accent">
                  {preview.data.checks.length === 0 ? 'We do not have a test for these skills at this level yet.' : `We do not have a test for ${preview.data.uncovered.join(', ')} at this level yet, so ${preview.data.uncovered.length === 1 ? 'it' : 'they'} will not be checked.`}
                </p>
              )}
              {value.pick.skills.length > 0 && preview.data && preview.data.checks.length > 0 && (
                <p className={`mt-3 text-sm ${preview.data.minutes > 90 ? 'font-semibold text-accent' : 'text-muted'}`}>
                  Applicants will spend about {preview.data.minutes} minutes on this.{preview.data.minutes > 90 ? ' That is long. Fewer skills make it shorter.' : ''}
                </p>
              )}
              <details className="mt-4 border-t border-line pt-3">
                <summary className="cursor-pointer text-sm font-semibold">Also look for people with these skills <span className="font-normal text-muted">(optional)</span></summary>
                <div className="mt-3">
                  <SkillPicker skills={role.skills} value={value.skills} onChange={(v) => onChange({ ...value, skills: v.slice(0, 8) })} />
                  <p className="mt-2 text-sm text-muted">We use them to suggest people for this job. Pick up to 8.</p>
                </div>
              </details>
            </>
          ) : (
            <div className="mt-3 space-y-3">
              <SkillPicker skills={role.skills} value={value.skills} onChange={(v) => onChange({ ...value, skills: v.slice(0, 8) })} />
              <p className="text-sm text-muted">Pick up to 8. We use them to suggest people for this job.</p>
              {!loading && !pack && <p className="rounded-2xl bg-chip p-3 text-sm">We do not have a test for this role yet, so people can apply straight away. Tell us below and we will build one.</p>}
            </div>
          )}
        </Card>
      )}

      {loading && <p className="text-muted">Loading…</p>}
      {pack && (
        <Choice selected={value.open && !!value.roleId} onClick={() => onChange({ ...value, pick: value.open ? { slug: pack.slug, skills: [] } : null, open: !value.open })}
          title="Skip the test for now" hint="Anyone can apply straight away, with no test." />
      )}
      {!role && (
        <Choice selected={value.open} onClick={() => onChange({ roleId: '', pick: null, skills: [], open: !value.open })} title="Skip the test and the skills" hint="Post the job without choosing a role. Anyone can apply straight away." />
      )}
      <RoleRequest initial={role && !pack ? role.label : ''} />
    </div>
  )
}

/** "Not here? Tell us the role." Kept as a request for our team. */
export function RoleRequest({ initial = '' }: { initial?: string }) {
  const [ask, setAsk] = useState(initial)
  const [sent, setSent] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function tell() {
    setErr(''); setBusy(true)
    try { await requestRole(ask); setSent(ask.trim()) } catch (e) { setErr(e instanceof Error && e.message !== 'Something went wrong. Please try again.' ? e.message : 'We could not send that. Please check the role and try again.') }
    setBusy(false)
  }
  return (
    <details className="rounded-2xl border border-line bg-white p-4" open={Boolean(initial)}>
      <summary className="cursor-pointer font-semibold">Can't find your role?</summary>
      {sent ? (
        <div role="status" className="mt-3 rounded-2xl bg-leaf-soft p-4">
          <p className="font-semibold text-leaf">We have your request for "{sent}".</p>
          <p className="mt-1 text-sm">A member of our team will reach out to you within 24 hours, and we will tell you in your inbox when it is done.</p>
        </div>
      ) : (
        <div className="mt-3">
          <p className="mb-2 text-sm text-muted">Tell us the role and we will build the test for it.</p>
          <div className="flex flex-wrap gap-2">
            <input aria-label="Your role" value={ask} maxLength={80} onChange={(e) => setAsk(e.target.value)} placeholder="Type the role, for example Fleet Manager" className={`${field} min-w-0 flex-1`} />
            <Button type="button" disabled={ask.trim().length < 2 || busy} onClick={() => void tell()}>{busy ? 'Sending…' : 'Tell us'}</Button>
          </div>
        </div>
      )}
      {err && <p role="alert" className="mt-2 font-semibold text-accent">{err}</p>}
    </details>
  )
}

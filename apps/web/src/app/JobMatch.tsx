import { SkillPicker } from '../components/FilterBar'
import { useCategories } from '../lib/candidates'
import { CATEGORIES, findRole, roleLabel } from '../lib/categories'

const selectClass = 'block w-full max-w-xs rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink'

/** A list of roles grouped by kind of work. `only` limits it to roles people actually have (Discover); without it every role shows. */
export function RoleSelect({ value, onChange, only, empty, className = selectClass }: { value: string; onChange: (v: string) => void; only?: string[]; empty: string; className?: string }) {
  const known = new Set(CATEGORIES.flatMap((c) => c.roles.map((r) => r.id)))
  const extra = (only ?? []).filter((t) => !known.has(t))
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={className} aria-label="Category">
      <option value="">{empty}</option>
      {CATEGORIES.map((c) => {
        const roles = c.roles.filter((r) => !only || only.includes(r.id))
        return roles.length ? <optgroup key={c.id} label={c.label}>{roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</optgroup> : null
      })}
      {extra.length > 0 && <optgroup label="Other">{extra.map((t) => <option key={t} value={t}>{roleLabel(t)}</option>)}</optgroup>}
    </select>
  )
}

/** Pick the role of a job and the few skills that matter most. Used when changing a job's match in Discover. */
export default function JobMatch({ track, skills, onTrack, onSkills }: { track: string; skills: string[]; onTrack: (t: string) => void; onSkills: (s: string[]) => void }) {
  const cats = useCategories(track).data
  const role = findRole(track)
  const options = [...new Set([...(role?.skills ?? []), ...(cats?.skills ?? []).map((s) => s.name)])]
  return (
    <div className="space-y-5">
      <label className="block text-sm font-semibold">Role
        <span className="mt-1.5 block"><RoleSelect value={track} onChange={(v) => { onTrack(v); onSkills([]) }} empty="Choose a role" /></span>
      </label>
      <SkillPicker skills={options} value={skills} onChange={(v) => onSkills(v.slice(0, 8))} empty="Choose a role to see skills." />
      <p className="text-sm text-muted">Pick up to 8. We use them to suggest the best people for this job.</p>
    </div>
  )
}

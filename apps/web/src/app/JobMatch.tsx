import { SkillPicker } from '../components/FilterBar'
import { trackLabel, useCategories } from '../lib/candidates'

const BASE = ['frontend', 'backend', 'data-analyst']

/** Pick the category of a job and the few skills that matter most. Used when posting a job and in Discover. */
export default function JobMatch({ track, skills, onTrack, onSkills }: { track: string; skills: string[]; onTrack: (t: string) => void; onSkills: (s: string[]) => void }) {
  const cats = useCategories(track).data
  const tracks = [...new Set([...BASE, ...(cats?.tracks ?? []).map((t) => t.name)])]
  return (
    <div className="space-y-5">
      <label className="block text-sm font-semibold">Category
        <select value={track} onChange={(e) => { onTrack(e.target.value); onSkills([]) }}
          className="mt-1.5 block w-full max-w-xs rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink">
          <option value="">Choose a category</option>
          {tracks.map((t) => <option key={t} value={t}>{trackLabel(t)}</option>)}
        </select>
      </label>
      <SkillPicker skills={(cats?.skills ?? []).map((s) => s.name)} value={skills} onChange={(v) => onSkills(v.slice(0, 8))} empty="Skills show up here as people add them." />
      <p className="text-sm text-muted">Pick up to 8. We use them to suggest the best people for this job.</p>
    </div>
  )
}

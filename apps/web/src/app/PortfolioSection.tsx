import { safeUrl } from '../lib/safeUrl'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { cleanUrl } from '../../../../packages/shared/src/index'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { MAX_PROJECTS, PROJECTS_KEY, removeProject, saveProject, useProjects } from '../lib/profile'
import type { Project } from '../lib/profile'
import { Card } from './Card'

const field = 'w-full rounded-xl border border-line bg-white px-3 py-2.5 text-base outline-none focus:border-ink'
const label = 'mb-1 block text-sm font-semibold'
type Draft = { id?: string; title: string; description: string; url: string; repo_url: string; tags: string }
const blank: Draft = { title: '', description: '', url: '', repo_url: '', tags: '' }

function ProjectForm({ draft, busy, tech, onSave, onCancel }: { draft: Draft; busy: boolean; tech: boolean; onSave: (d: Draft) => void; onCancel: () => void }) {
  const [d, setD] = useState(draft)
  const bad = (v: string) => v.trim() !== '' && !cleanUrl(v)
  const invalid = bad(d.url) || bad(d.repo_url)
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave(d) }}>
      <div><label className={label} htmlFor="p-title">Project name</label><input id="p-title" required className={field} maxLength={100} value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} /></div>
      <div><label className={label} htmlFor="p-desc">What is it? What did you do?</label><textarea id="p-desc" rows={3} className={field} maxLength={600} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></div>
      <div><label className={label} htmlFor="p-url">Live link (optional)</label><input id="p-url" inputMode="url" className={field} maxLength={300} value={d.url} onChange={(e) => setD({ ...d, url: e.target.value })} aria-invalid={bad(d.url)} /></div>
      {tech && <div><label className={label} htmlFor="p-repo">Code link, for example GitHub (optional)</label><input id="p-repo" inputMode="url" className={field} maxLength={300} value={d.repo_url} onChange={(e) => setD({ ...d, repo_url: e.target.value })} aria-invalid={bad(d.repo_url)} /></div>}
      {invalid && <p role="alert" className="text-sm font-semibold text-accent">Use a full web link, like {tech ? 'https://github.com/you/project' : 'https://example.com/my-work'}.</p>}
      <div><label className={label} htmlFor="p-tags">Built with (separate with commas)</label><input id="p-tags" className={field} value={d.tags} onChange={(e) => setD({ ...d, tags: e.target.value })} /></div>
      <div className="flex gap-3">
        <Button type="submit" disabled={busy || invalid || !d.title.trim()}>{busy ? 'Saving…' : 'Save project'}</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}

export default function PortfolioSection({ userId, tech = true }: { userId: string; tech?: boolean }) {
  const queryClient = useQueryClient()
  const { data: projects = [] } = useProjects(userId)
  const [editing, setEditing] = useState<Draft | null>(null)
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  const refresh = () => queryClient.invalidateQueries({ queryKey: [...PROJECTS_KEY, userId] })
  const edit = (p: Project) => setEditing({ id: p.id, title: p.title, description: p.description, url: p.url, repo_url: p.repo_url, tags: p.tags.join(', ') })

  async function save(d: Draft) {
    setBusy(true)
    const err = await saveProject(userId, { title: d.title, description: d.description, url: d.url, repo_url: d.repo_url, tags: d.tags.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 10) }, d.id)
    if (err) toast.error(err)
    else { await refresh(); toast.success(d.id ? 'Project updated' : 'Project added', 'It now shows on your profile.'); setEditing(null) }
    setBusy(false)
  }
  async function remove(id: string) {
    setBusy(true)
    const err = await removeProject(userId, id)
    if (err) toast.error(err)
    else { await refresh(); toast.info('Project removed') }
    setBusy(false)
  }

  return (
    <Card title="Your portfolio">
      {projects.length === 0 && !editing && <p className="text-lg leading-snug">Show your work. Add the projects you are proudest of, with a link to each one so recruiters can open it.</p>}
      <ul className="space-y-3">
        {projects.map((p) => (
          <li key={p.id} className="rounded-2xl bg-paper p-4">
            <p className="text-lg font-extrabold leading-tight">{p.title}</p>
            {p.description && <p className="mt-1 text-muted">{p.description}</p>}
            {p.tags.length > 0 && <ul className="mt-2 flex flex-wrap gap-1.5">{p.tags.map((t) => <li key={t} className="rounded-full bg-chip px-3 py-1 text-xs font-semibold">{t}</li>)}</ul>}
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold">
              {safeUrl(p.url) && <a className="underline" href={safeUrl(p.url)!} target="_blank" rel="noopener noreferrer">Open project</a>}
              {safeUrl(p.repo_url) && <a className="underline" href={safeUrl(p.repo_url)!} target="_blank" rel="noopener noreferrer">See the code</a>}
              <button type="button" className="underline" onClick={() => edit(p)}>Edit</button>
              <button type="button" className="text-accent" disabled={busy} onClick={() => void remove(p.id)}>Remove</button>
            </div>
          </li>
        ))}
      </ul>
      {editing ? (
        <div className="mt-5"><ProjectForm draft={editing} busy={busy} tech={tech} onSave={(d) => void save(d)} onCancel={() => setEditing(null)} /></div>
      ) : projects.length < MAX_PROJECTS ? (
        <Button type="button" className="mt-5" onClick={() => setEditing(blank)}>Add a project</Button>
      ) : (
        <p className="mt-4 text-sm text-muted">You have added the most you can ({MAX_PROJECTS}). Remove one to add another.</p>
      )}
    </Card>
  )
}

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { emptyCv } from '../../../../packages/shared/src/index'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { githubUser, readGithub } from '../lib/github'
import type { GithubSummary } from '../lib/github'
import { CV_KEY, MAX_PROJECTS, PROJECTS_KEY, saveCv, saveProject, useCv, useProjects } from '../lib/profile'
import { Card } from './Card'

/** Pulls public repositories and languages from GitHub. The person ticks what to keep. Nothing is saved until they confirm. */
export default function GithubImport({ userId, answersLink }: { userId: string; answersLink: string }) {
  const cv = useCv(userId).data
  const projects = useProjects(userId).data ?? []
  const queryClient = useQueryClient()
  const toast = useToast()
  const username = [...(cv?.links.map((l) => l.url) ?? []), answersLink].map(githubUser).find(Boolean) ?? null
  const [data, setData] = useState<GithubSummary | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [skills, setSkills] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)

  if (!username) return null
  const room = MAX_PROJECTS - projects.length
  const known = new Set(projects.map((p) => p.repo_url))

  async function load() {
    setBusy(true)
    try {
      const d = await readGithub(username!)
      setData(d)
      setPicked(new Set(d.repos.filter((r) => !known.has(r.url)).slice(0, Math.max(room, 0)).map((r) => r.url)))
      setSkills(new Set(d.skills.filter((s) => !cv?.skills.includes(s))))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not read GitHub.')
    }
    setBusy(false)
  }

  async function add() {
    if (!data) return
    setBusy(true)
    const chosen = data.repos.filter((r) => picked.has(r.url)).slice(0, Math.max(room, 0))
    for (const r of chosen) {
      await saveProject(userId, { title: r.name, description: r.description, url: '', repo_url: r.url, tags: [r.language, ...r.topics].filter(Boolean).slice(0, 6) as string[] })
    }
    if (skills.size) {
      const base = cv ?? emptyCv()
      await saveCv(userId, { ...base, skills: [...new Set([...base.skills, ...skills])].slice(0, 40) })
    }
    await Promise.all([queryClient.invalidateQueries({ queryKey: PROJECTS_KEY }), queryClient.invalidateQueries({ queryKey: [...CV_KEY, userId] })])
    toast.info('Added from GitHub')
    setData(null)
    setBusy(false)
  }

  const toggle = (set: Set<string>, v: string, put: (s: Set<string>) => void) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); put(n) }

  return (
    <Card title="Import from GitHub">
      {!data ? (
        <>
          <p className="text-lg leading-snug">We found your GitHub (<strong>{username}</strong>). Pull in your projects and the skills your code shows. You choose what to keep.</p>
          <Button className="mt-4" disabled={busy} onClick={() => void load()}>{busy ? 'Reading…' : 'Read my GitHub'}</Button>
        </>
      ) : (
        <div className="space-y-5">
          {data.skills.length > 0 && (
            <div>
              <p className="text-sm font-semibold">Skills your code shows</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {data.skills.map((s) => (
                  <button key={s} type="button" aria-pressed={skills.has(s)} onClick={() => toggle(skills, s, setSkills)}
                    className={`rounded-full border px-3 py-1.5 text-sm font-medium ${skills.has(s) ? 'border-ink bg-ink text-paper' : 'border-line bg-white'}`}>{s}</button>
                ))}
              </div>
            </div>
          )}
          <div>
            <p className="text-sm font-semibold">Projects {room <= 0 && '(your portfolio is full)'}</p>
            <ul className="mt-2 space-y-2">
              {data.repos.length === 0 && <li className="text-muted">No public projects found.</li>}
              {data.repos.map((r) => (
                <li key={r.url}>
                  <label className="flex cursor-pointer gap-3 rounded-2xl border border-line p-3">
                    <input type="checkbox" className="mt-1" disabled={known.has(r.url) || (!picked.has(r.url) && picked.size >= room)} checked={picked.has(r.url)} onChange={() => toggle(picked, r.url, setPicked)} />
                    <span className="min-w-0"><span className="block font-semibold">{r.name}{known.has(r.url) && ' · already added'}</span>
                      <span className="block text-sm text-muted">{r.description || 'No description'}{r.language ? ` · ${r.language}` : ''}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex gap-3">
            <Button disabled={busy || (picked.size === 0 && skills.size === 0)} onClick={() => void add()}>{busy ? 'Adding…' : 'Add selected'}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => setData(null)}>Cancel</Button>
          </div>
        </div>
      )}
      <p className="mt-4 text-xs text-muted">We only read what is public on GitHub. LinkedIn does not let other sites read profiles, so for LinkedIn, add the link and your CV.</p>
    </Card>
  )
}

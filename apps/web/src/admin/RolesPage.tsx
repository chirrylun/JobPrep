import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { Card } from '../app/Card'
import { SimError } from '../lib/sim'
import { Pill } from './ui'
import ProjectUploader from './ProjectUploader'
import { KITS_KEY, downloadJson, getKit } from '../lib/kitAdmin'
import { PACKS_KEY, addProject, createRole, listPacks, pickStages, removeProject } from '../lib/packsAdmin'
import { STAGE_LEVELS } from '../lib/packsAdmin'
import type { Available, PackRow, StageLevel } from '../lib/packsAdmin'

const KIND: Record<string, string> = { read: 'Read', review: 'Spot the bugs', fix: 'Fix', build: 'Build', test: 'Write tests', component: 'React component' }
const levelName = (l: string) => STAGE_LEVELS.find((x) => x.id === l)?.label ?? l
const why = (e: unknown) => (e instanceof SimError ? e.message.match(/Code \d+: (.+)\)$/)?.[1] ?? e.message : 'Something went wrong. Please try again.')

/** Roles and the tests they are made of. A role's pool is every project added to it; recruiters pick skills and the stages follow. */
export default function RolesPage() {
  const { slug } = useParams()
  const q = useQuery({ queryKey: PACKS_KEY, queryFn: listPacks })
  if (q.isLoading) return <p className="text-muted">Loading…</p>
  if (q.error || !q.data) return <p role="alert" className="font-semibold text-accent">Could not load roles.</p>
  const pack = slug ? q.data.packs.find((p) => p.slug === slug) : null
  if (slug && !pack) return <div className="space-y-3"><Link to="/admin/roles" className="text-sm font-semibold text-muted hover:text-ink">← All roles</Link><p>That role does not exist.</p></div>
  return pack ? <RoleView pack={pack} available={q.data.available} /> : <RoleList packs={q.data.packs} />
}

function RoleList({ packs }: { packs: PackRow[] }) {
  return (
    <div className="fade-up space-y-5">
      <div>
        <h1 className="text-4xl leading-[1.05]">Roles</h1>
        <p className="mt-2 text-lg text-muted">Each role has a pool of tests. Open a role to add a test, see what a candidate gets and preview it.</p>
      </div>
      <NewRole areas={[...new Set(packs.map((p) => p.area))]} />
      <ul className="grid gap-3 sm:grid-cols-2">
        {packs.map((p) => (
          <li key={p.slug}>
            <Link to={`/admin/roles/${p.slug}`} className="block h-full rounded-3xl border border-line bg-white p-5 transition hover:border-ink">
              <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">{p.name}{p.status !== 'published' && <Pill tone="warn">{p.status}</Pill>}</p>
              <p className="text-sm text-muted">{p.area}</p>
              <p className="mt-3 text-sm">
                {p.projects.length > 0
                  ? <>{p.projects.length} {p.projects.length === 1 ? 'test' : 'tests'}{p.minutes > 0 && <> · up to {p.minutes} min</>}</>
                  : p.simParts > 0 ? <span className="text-muted">Made of simulations</span> : <span className="text-accent">No tests yet</span>}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The "+" on the roles list. A new role is empty; open it and upload its first test. */
function NewRole({ areas }: { areas: string[] }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [area, setArea] = useState('')
  const [aliases, setAliases] = useState('')
  const [error, setError] = useState('')
  const go = useNavigate()
  const qc = useQueryClient()
  const make = useMutation({
    mutationFn: () => createRole({ name: name.trim(), area: area.trim(), aliases: aliases.split(',').map((a) => a.trim()).filter(Boolean) }),
    onSuccess: async (r) => { await qc.invalidateQueries({ queryKey: PACKS_KEY }); go(`/admin/roles/${r.slug}`) },
    onError: (e) => setError(why(e)),
  })
  if (!open) return <Button type="button" onClick={() => setOpen(true)}>+ Add a role</Button>
  const field = 'mt-1 w-full rounded-xl border border-line px-3 py-2 font-normal outline-none focus:border-ink'
  return (
    <form className="max-w-xl space-y-3 rounded-3xl border border-line bg-white p-5" onSubmit={(e) => { e.preventDefault(); setError(''); make.mutate() }}>
      <h2 className="text-xl">New role</h2>
      <label className="block text-sm font-semibold">Role name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Frontend developer" maxLength={60} required className={field} /></label>
      <label className="block text-sm font-semibold">Area<input value={area} onChange={(e) => setArea(e.target.value)} list="role-areas" placeholder="Tech" maxLength={40} required className={field} /></label>
      <datalist id="role-areas">{areas.map((a) => <option key={a} value={a} />)}</datalist>
      <label className="block text-sm font-semibold">Other names for this role <span className="font-normal text-muted">(optional, separated by commas)</span>
        <input value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="front-end engineer, react developer, ui developer" className={field} />
      </label>
      <p className="text-sm text-muted">Jobs with these titles are matched to this role. The role stays hidden from recruiters until you add its first test.</p>
      {error && <p role="alert" className="font-semibold text-accent">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={make.isPending || name.trim().length < 2 || area.trim().length < 2}>{make.isPending ? 'Creating…' : 'Create role'}</Button>
        <Button type="button" variant="ghost" onClick={() => { setOpen(false); setError('') }}>Cancel</Button>
      </div>
    </form>
  )
}

function RoleView({ pack, available }: { pack: PackRow; available: Available[] }) {
  const qc = useQueryClient()
  const [error, setError] = useState('')
  const refresh = () => qc.invalidateQueries({ queryKey: PACKS_KEY })
  const add = useMutation({ mutationFn: (kit: string) => addProject(pack.slug, kit), onSuccess: () => { setError(''); void refresh() }, onError: (e) => setError(why(e)) })
  const remove = useMutation({ mutationFn: (kit: string) => removeProject(pack.slug, kit), onSuccess: () => { setError(''); void refresh() }, onError: (e) => setError(why(e)) })

  const inPool = new Set(pack.projects.map((p) => p.slug))
  const poolSkills = new Set(pack.projects.flatMap((p) => p.skills.map((s) => s.id)))
  const addable = available.filter((a) => !inPool.has(a.slug))
  const techRole = pack.projects.length > 0 || pack.simParts === 0

  return (
    <div className="fade-up space-y-8">
      <div>
        <Link to="/admin/roles" className="text-sm font-semibold text-muted hover:text-ink">← All roles</Link>
        <h1 className="mt-2 text-4xl leading-[1.05]">{pack.name}</h1>
        <p className="mt-1 text-muted">{pack.area}</p>
      </div>
      {error && <p role="alert" className="font-semibold text-accent">{error}</p>}

      <section aria-labelledby="pool" className="space-y-3">
        <h2 id="pool" className="text-2xl">Tests in this role</h2>
        {pack.projects.length === 0 && <Card><p className="text-muted">{pack.simParts > 0 ? 'This role is made of simulations, not hands-on tests.' : 'No tests yet. Add one below.'}</p></Card>}
        {pack.projects.length > 0 && <Pool pack={pack} />}
        <ul className="space-y-3">
          {pack.projects.map((p) => (
            <li key={p.slug} className="rounded-3xl border border-line bg-white p-5">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{p.title}</p>
                  <p className="text-sm text-muted">{p.stages} stages · about {p.minutes} min · version {p.version}</p>
                  <LevelCounts levels={p.levels} noLevel={p.noLevel} />
                </div>
                <Button type="button" variant="ghost" onClick={() => void getKit(p.slug).then((r) => downloadJson(`${p.slug}.json`, r.content)).catch(() => setError('Could not download the file.'))}>Download file</Button>
                <Button type="button" variant="ghost" disabled={remove.isPending || pack.projects.length < 2} onClick={() => { if (window.confirm(`Take “${p.title}” out of ${pack.name}? Tests already made keep working.`)) remove.mutate(p.slug) }}>Remove</Button>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">{p.skills.map((s) => <Pill key={s.id}>{s.label}</Pill>)}</div>
            </li>
          ))}
        </ul>
        {pack.missing.length > 0 && <p role="alert" className="text-sm font-semibold text-accent">Not published, so not used: {pack.missing.join(', ')}.</p>}
      </section>

      {techRole && (
        <section aria-labelledby="add" className="space-y-3">
          <h2 id="add" className="text-2xl">Add a test</h2>
          {addable.length === 0 ? <p className="text-muted">Every published test is already in this role.</p> : (
            <ul className="space-y-3">
              {addable.map((a) => {
                const shared = a.skills.filter((s) => poolSkills.has(s.id)).length
                return (
                  <li key={a.slug} className="flex flex-wrap items-center gap-3 rounded-3xl border border-dashed border-line bg-white p-5">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">{a.title}{a.used && <Pill>In another role</Pill>}{poolSkills.size > 0 && shared === 0 && <Pill tone="warn">No skills in common</Pill>}</p>
                      <p className="text-sm text-muted">{a.stages} stages · about {a.minutes} min</p>
                      <LevelCounts levels={a.levels} noLevel={a.noLevel} />
                      <div className="mt-2 flex flex-wrap gap-1.5">{a.skills.map((s) => <Pill key={s.id} tone={poolSkills.has(s.id) ? 'good' : 'plain'}>{s.label}</Pill>)}</div>
                    </div>
                    <Button type="button" disabled={add.isPending} onClick={() => add.mutate(a.slug)}>Add to {pack.name}</Button>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="pt-2">
            <h3 className="text-xl">Upload a new test</h3>
            <p className="mb-3 mt-1 text-sm text-muted">Upload the file, read the automatic check, then publish. It is added to {pack.name} straight away. A file with the same id as an existing test makes a new version of it.</p>
            <ProjectUploader onPublished={async (kit) => { await addProject(pack.slug, kit); await qc.invalidateQueries({ queryKey: KITS_KEY }); await refresh() }} />
          </div>
          {poolSkills.size > 0 && addable.length > 0 && <p className="text-sm text-muted">Green skills match the ones already in this role, so recruiters see them once and the stages from both tests are used together.</p>}
        </section>
      )}

      {pack.projects.length > 0 && <Candidate pack={pack} />}
    </div>
  )
}

/** What a recruiter's skill choice turns into, and the candidate's own screens for it. */
function Candidate({ pack }: { pack: PackRow }) {
  const all = [...new Map(pack.projects.flatMap((p) => p.skills).map((s) => [s.id, s.label])).entries()].map(([id, label]) => ({ id, label }))
  const [skills, setSkills] = useState<string[]>([])
  const [level, setLevel] = useState<StageLevel>('mid')
  const [width, setWidth] = useState<'phone' | 'desktop'>('phone')
  const picked = useQuery({ queryKey: ['admin', 'pick', pack.slug, skills, level, pack.projects.map((p) => `${p.slug}${p.version}`).join()], queryFn: () => pickStages(pack.slug, skills, level), placeholderData: (x) => x })
  const toggle = (id: string) => setSkills((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const src = `/admin/preview/${pack.slug}?name=${encodeURIComponent(pack.name)}&skills=${skills.join(',')}&level=${level}`
  const label = Object.fromEntries(all.map((s) => [s.id, s.label]))

  return (
    <section aria-labelledby="cand" className="space-y-4">
      <div>
        <h2 id="cand" className="text-2xl">What a candidate gets</h2>
        <p className="mt-1 text-muted">Choose the level of the job and the skills a recruiter would pick. With no skills ticked, every skill is included.</p>
      </div>
      <div role="group" aria-label="Job level" className="flex flex-wrap gap-2">
        {STAGE_LEVELS.map((l) => (
          <button key={l.id} type="button" aria-pressed={level === l.id} onClick={() => setLevel(l.id)}
            className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${level === l.id ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`}>{l.label}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {all.map((s) => (
          <button key={s.id} type="button" aria-pressed={skills.includes(s.id)} onClick={() => toggle(s.id)}
            className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${skills.includes(s.id) ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`}>{s.label}</button>
        ))}
      </div>
      {picked.data && (
        <Card>
          <p className="font-semibold">{picked.data.stages.length} {picked.data.stages.length === 1 ? 'stage' : 'stages'} · about {picked.data.minutes} minutes</p>
          <ol className="mt-3 space-y-2 text-sm">
            {picked.data.stages.map((s, i) => (
              <li key={`${s.kit}${s.id}`} className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold">{i + 1}. {s.title}</span><Pill>{KIND[s.kind] ?? s.kind}</Pill>{s.level && <Pill tone={s.level === level ? 'good' : 'plain'}>{levelName(s.level)}</Pill>}<span className="text-muted">{s.minutes} min · {s.skills.map((k) => label[k] ?? k).join(', ')}</span>
                {pack.projects.length > 1 && <span className="text-muted">· {s.kitTitle}</span>}
              </li>
            ))}
          </ol>
        </Card>
      )}
      {picked.data && picked.data.uncovered.length > 0 && <p role="alert" className="text-sm font-semibold text-accent">No {levelName(level).toLowerCase()} stage checks {picked.data.uncovered.map((u) => u.label).join(', ')} yet. Add a test with stages for it.</p>}
      {picked.isError && <p role="alert" className="font-semibold text-accent">Could not work out the stages.</p>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl">Preview</h3>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Screen size" className="flex rounded-full border border-line bg-white p-1">
            {(['phone', 'desktop'] as const).map((w) => (
              <button key={w} type="button" aria-pressed={width === w} onClick={() => setWidth(w)} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${width === w ? 'bg-ink text-paper' : 'text-muted'}`}>{w === 'phone' ? 'Phone' : 'Desktop'}</button>
            ))}
          </div>
          <a href={src} target="_blank" rel="noreferrer" className="text-sm font-semibold underline">Open in a new tab</a>
        </div>
      </div>
      <div className={`mx-auto overflow-hidden rounded-[2rem] border border-line bg-paper shadow-sm ${width === 'phone' ? 'w-[390px] max-w-full' : 'w-full'}`}>
        <iframe key={src} title="Candidate preview" src={src} className={`block w-full ${width === 'phone' ? 'h-[760px]' : 'h-[820px]'}`} />
      </div>
      <p className="text-sm text-muted">Nothing here is saved. Run works, and the marking screen is not shown.</p>
    </section>
  )
}

/** How many stages of a project sit at each level. */
function LevelCounts({ levels, noLevel }: { levels: Record<StageLevel, number>; noLevel: number }) {
  return (
    <p className="mt-2 flex flex-wrap gap-1.5 text-xs">
      {STAGE_LEVELS.map((l) => <Pill key={l.id} tone={levels[l.id] > 0 ? 'good' : 'plain'}>{l.label} {levels[l.id]}</Pill>)}
      {noLevel > 0 && <Pill tone="warn">{noLevel} without a level</Pill>}
    </p>
  )
}

/** The role's difficulty pool: stages at each level, across all its tests. A level with nothing in it has to borrow from the next one. */
function Pool({ pack }: { pack: PackRow }) {
  const total = Object.fromEntries(STAGE_LEVELS.map((l) => [l.id, pack.projects.reduce((n, p) => n + p.levels[l.id], 0)])) as Record<StageLevel, number>
  return (
    <div className="grid grid-cols-4 gap-2" aria-label="Stages at each level">
      {STAGE_LEVELS.map((l) => (
        <div key={l.id} className={`rounded-2xl border p-3 text-center ${total[l.id] === 0 ? 'border-accent/40 bg-accent-soft' : 'border-line bg-white'}`}>
          <p className="text-2xl font-extrabold leading-none">{total[l.id]}</p>
          <p className="mt-1 text-xs font-semibold text-muted">{l.label}</p>
        </div>
      ))}
    </div>
  )
}

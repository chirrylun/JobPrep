import { useEffect, useMemo, useState } from 'react'
import { Button } from '../components/Button'
import { Choice } from '../admin/ui'
import { matchRolePack, requestRole, useRolePacks, useRolePreview } from '../lib/tests'
import type { RolePack } from '../lib/tests'

export type PackChoice = { slug: string; name: string; vars: Record<string, number> }
type Stage = 'suggest' | 'list' | 'numbers' | 'done'

const fmt = (n: number | undefined) => (typeof n === 'number' ? n.toLocaleString('en-NG') : '')
const defaults = (p: RolePack) => Object.fromEntries(p.variables.map((v) => [v.key, v.default])) as Record<string, number>

/**
 * A ready-made test for a role, offered inside the flow. The recruiter types a job title; we match it,
 * ask at most one short question about the numbers, and show the role details before anything is published.
 */
export default function RoleTestPicker({ jobTitle, value, onChange }: { jobTitle: string; value: PackChoice | null; onChange: (v: PackChoice | null) => void }) {
  const packs = useRolePacks()
  const all = useMemo(() => packs.data ?? [], [packs.data])
  const match = useMemo(() => matchRolePack(jobTitle, all), [jobTitle, all])
  const [stage, setStage] = useState<Stage | null>(null)
  const [pack, setPack] = useState<RolePack | null>(null)
  const [vars, setVars] = useState<Record<string, number>>(value?.vars ?? {})
  const [ask, setAsk] = useState('')
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState('')

  const fromValue = value ? all.find((p) => p.slug === value.slug) : undefined
  const chosenPack: RolePack | null = pack ?? fromValue ?? match
  const now: Stage = stage ?? (value ? 'done' : match ? 'suggest' : 'list')
  const merged = chosenPack ? { ...defaults(chosenPack), ...vars } : {}
  const preview = useRolePreview(now === 'done' ? chosenPack?.slug ?? null : null, merged)

  useEffect(() => { /* keep the parent in step when the numbers change on the done screen */
    if (now === 'done' && chosenPack) onChange({ slug: chosenPack.slug, name: chosenPack.name, vars: merged })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, chosenPack?.slug, JSON.stringify(merged)])

  if (packs.isLoading) return <p className="text-muted">Loading…</p>

  function use(p: RolePack) {
    setPack(p); setVars(defaults(p))
    setStage(p.variables.length ? 'numbers' : 'done')
  }
  async function tell() {
    setErr('')
    try { await requestRole(ask); setSent(true) } catch { setErr('Please type the role in a few words.') }
  }

  if (now === 'suggest' && chosenPack) {
    return (
      <div className="rounded-3xl border border-ink bg-white p-5">
        <p className="text-lg font-extrabold">We have a ready-made test for {chosenPack.name}</p>
        <p className="mt-1 text-muted">It checks the experience and numbers that matter for the role, and ranks your applicants for you.</p>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <Button type="button" onClick={() => use(chosenPack)}>Use it</Button>
          <button type="button" className="font-semibold underline" onClick={() => setStage('list')}>Choose another role</button>
        </div>
      </div>
    )
  }

  if (now === 'list') {
    const areas = [...new Set(all.map((p) => p.area))]
    return (
      <div className="space-y-4">
        {areas.map((a) => (
          <div key={a}>
            <p className="mb-2 text-sm font-semibold text-muted">{a}</p>
            <div className="grid gap-2">
              {all.filter((p) => p.area === a).map((p) => <Choice key={p.slug} selected={chosenPack?.slug === p.slug && Boolean(value)} onClick={() => use(p)} title={p.name} hint={`About ${p.minutes} minutes for the applicant`} />)}
            </div>
          </div>
        ))}
        <details className="rounded-2xl border border-line bg-white p-4">
          <summary className="cursor-pointer font-semibold">Can't find your role?</summary>
          {sent ? <p className="mt-3 text-muted">Thank you. We have noted it and will build it. You can use your own questions in the meantime.</p> : (
            <div className="mt-3 flex flex-wrap gap-2">
              <input aria-label="Your role" value={ask} maxLength={80} onChange={(e) => setAsk(e.target.value)} placeholder="Type the role, for example Fleet Manager"
                className="min-w-0 flex-1 rounded-2xl border border-line bg-white px-4 py-3 outline-none focus:border-ink" />
              <Button type="button" disabled={ask.trim().length < 2} onClick={() => void tell()}>Tell us</Button>
            </div>
          )}
          {err && <p role="alert" className="mt-2 font-semibold text-accent">{err}</p>}
        </details>
      </div>
    )
  }

  if (now === 'numbers' && chosenPack) {
    return (
      <div className="rounded-3xl border border-line bg-white p-5">
        <p className="text-lg font-extrabold">Two quick details</p>
        <p className="mt-1 text-sm text-muted">We use these to set the right bar. You can leave them as they are.</p>
        <div className="mt-4 space-y-4">
          {chosenPack.variables.map((v) => (
            <div key={v.key}>
              <label htmlFor={`rv-${v.key}`} className="mb-1.5 block text-sm font-semibold">{v.label}</label>
              <input id={`rv-${v.key}`} inputMode="numeric" value={fmt(vars[v.key] ?? v.default)}
                onChange={(e) => { const n = Number(e.target.value.replace(/[^0-9]/g, '').slice(0, 11)); setVars((c) => ({ ...c, [v.key]: n })) }}
                className="w-full max-w-xs rounded-2xl border border-line bg-white px-4 py-3 text-lg font-semibold outline-none focus:border-ink" />
            </div>
          ))}
        </div>
        <div className="mt-5"><Button type="button" onClick={() => setStage('done')}>Continue</Button></div>
      </div>
    )
  }

  if (now === 'done' && chosenPack) {
    const p = preview.data
    return (
      <div className="rounded-3xl border border-ink bg-white p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-lg font-extrabold">Role details: {chosenPack.name}</p>
          <button type="button" className="shrink-0 font-semibold underline" onClick={() => setStage(chosenPack.variables.length ? 'numbers' : 'list')}>Edit</button>
        </div>
        {p ? (
          <>
            <p className="mt-3 text-sm font-semibold text-muted">Applicants must have</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">{p.musts.map((m) => <li key={m}>{m}</li>)}</ul>
            <p className="mt-3 text-sm font-semibold text-muted">We also check</p>
            <p className="mt-1 flex flex-wrap gap-2">{p.checks.map((c) => <span key={c} className="rounded-full bg-chip px-3 py-1 text-sm">{c}</span>)}</p>
          </>
        ) : <p className="mt-3 text-muted">Loading…</p>}
        <button type="button" className="mt-4 text-sm font-semibold underline" onClick={() => { onChange(null); setStage('list') }}>Choose another role</button>
      </div>
    )
  }
  return null
}

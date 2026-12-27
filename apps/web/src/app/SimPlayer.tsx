import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { Card, Kicker } from './Card'
import { refreshTestData } from '../lib/tests'
import { SimError, simAct, simFinish, simStart } from '../lib/sim'
import type { SimModule, SimScreen, SimView } from '../lib/sim'

/**
 * The player for tests that are simulations. One decision per screen: choose who or what to deal with,
 * then press one big button. The server keeps the state; this screen only sends which button was pressed.
 * Everything on screen comes from the test itself, so the same player works for every role.
 */
export function SimRunner({ id, title }: { id: string; title: string }) {
  const queryClient = useQueryClient()
  const [view, setView] = useState<SimView | null>(null)
  const [mod, setMod] = useState<SimModule | null>(null)
  const [allDone, setAllDone] = useState(false)
  const [introFor, setIntroFor] = useState<number | null>(null)
  const [deadline, setDeadline] = useState<number | null>(null)
  const [left, setLeft] = useState<number | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fatal, setFatal] = useState('')
  const finishing = useRef(false)

  // Take a screen from the server. Keeps the clock in step with the server's and shows a module's brief when a new one begins.
  const take = useCallback((r: SimScreen, first: boolean) => {
    if (r.secondsLeft !== null) setDeadline(Date.now() + r.secondsLeft * 1000)
    if (r.view) setView(r.view)
    if (r.done) { setAllDone(true); return }
    if (r.module) {
      setMod((prev) => {
        if (r.module && (prev === null ? !first || (r.view?.progress.turn ?? 0) === 0 : prev.index !== r.module.index)) setIntroFor(r.module.index)
        return r.module ?? prev
      })
    }
  }, [])

  const load = useCallback(async () => {
    setError(''); setFatal('')
    try { take(await simStart(id), true) }
    catch (e) { setFatal(e instanceof SimError ? e.message : 'We could not open this test.') }
  }, [id, take])
  useEffect(() => { void load() }, [load])

  const finish = useCallback(async () => {
    if (finishing.current) return
    finishing.current = true
    setBusy(true); setError('')
    try {
      // Just after time runs out the server may be a second behind: try a few times.
      for (let n = 0; ; n++) {
        try { await simFinish(id); break }
        catch (e) { if (n < 3 && e instanceof SimError && e.code === 409) { await new Promise((ok) => setTimeout(ok, 1200)); continue } throw e }
      }
      // The score is now saved like any other test's. Reload the attempt and the screens that show scores.
      await refreshTestData(queryClient)
      await queryClient.invalidateQueries({ queryKey: ['tests', 'attempt', id] })
    } catch (e) {
      finishing.current = false
      setError(e instanceof SimError ? e.message : 'We could not send your result. Please try again.')
    }
    setBusy(false)
  }, [id, queryClient])

  // All decisions made: send the result without pressing anything.
  useEffect(() => { if (allDone) void finish() }, [allDone, finish])

  // The clock. When it reaches zero the decisions made so far are scored.
  useEffect(() => {
    if (deadline === null || allDone) return
    const tick = () => {
      const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setLeft(s)
      if (s === 0) setAllDone(true)
    }
    tick()
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [deadline, allDone])

  async function choose(actionId: string, thingId?: string) {
    if (!view || busy) return
    setBusy(true); setError('')
    try {
      const r = await simAct(id, view.progress.turn, actionId, thingId)
      take(r, false); setPicked(null)
    } catch (e) {
      if (e instanceof SimError && e.code === 410) { setAllDone(true); setBusy(false); return }
      if (e instanceof SimError && e.view) setView(e.view) // out of step: show where things really stand
      setPicked(null)
      setError(e instanceof SimError ? e.message : 'Something went wrong. Please try again.')
    }
    setBusy(false)
  }

  if (fatal) return (
    <Card>
      <p>{fatal}</p>
      <div className="mt-4 flex gap-3"><Button onClick={() => void load()}>Try again</Button><Link className="inline-flex items-center font-semibold underline" to="/">Back to JobPrep</Link></div>
    </Card>
  )
  if (!view) return <p className="text-muted">Loading your test…</p>

  if (allDone) return (
    <div className="mx-auto max-w-xl text-center fade-up" role="status">
      <p className="text-xl font-extrabold">{busy ? 'Sending your result…' : error ? 'We could not send your result.' : 'Done'}</p>
      {error && <><p role="alert" className="mt-2 font-semibold text-accent">{error}</p><Button className="mt-4" onClick={() => void finish()}>Send again</Button></>}
    </div>
  )

  const clock = left === null ? null : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`

  if (introFor !== null && mod) return (
    <div className="mx-auto max-w-xl fade-up">
      <div className="flex items-center justify-between gap-3">
        <Kicker>{mod.of > 1 ? `${title} · Part ${mod.index + 1} of ${mod.of}` : title}</Kicker>
        {clock && <span className="font-bold tabular-nums" aria-label="Time left">{clock}</span>}
      </div>
      <h1 className="mt-2 text-3xl font-extrabold leading-tight">{view.title}</h1>
      <p className="mt-4 text-lg leading-snug">{view.brief}</p>
      <ul className="mt-4 space-y-1.5 text-muted">
        <li>{view.progress.of} decisions in all, one at a time.</li>
        <li>There is no single right answer. Think about what you would really do.</li>
        <li>The clock keeps running once you start. Your progress is saved if your connection drops.</li>
      </ul>
      <Button className="mt-8 w-full py-4 text-lg" onClick={() => setIntroFor(null)}>{view.progress.turn > 0 && introFor === 0 ? 'Carry on' : 'Start'}</Button>
    </div>
  )

  const { progress } = view
  const stage = progress.stage
  const pickedThing = view.things.find((t) => t.id === picked) ?? null
  const worldActions = view.actions.filter((a) => a.applies === 'world')
  const label = (aid: string) => view.actions.find((a) => a.id === aid)
  return (
    <div className="mx-auto max-w-xl fade-up">
      <div className="flex items-center justify-between gap-3 text-sm font-semibold text-muted">
        <span>{stage ? `${stage.label} ${stage.index} of ${stage.of}` : `Decision ${progress.turn + 1} of ${progress.of}`}</span>
        {clock && <span className={`tabular-nums ${left !== null && left <= 60 ? 'text-accent' : ''}`} aria-label="Time left">{clock}</span>}
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-chip" role="progressbar" aria-valuemin={0} aria-valuemax={progress.of} aria-valuenow={progress.turn}>
        <div className="h-1.5 rounded-full bg-ink transition-all" style={{ width: `${(progress.turn / progress.of) * 100}%` }} />
      </div>

      {view.worldStats.length > 0 && (
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">{view.worldStats.map((s) => <span key={s.label}><span className="text-muted">{s.label}</span> <span className="font-bold">{s.value}</span></span>)}</p>
      )}
      {view.messages.length > 0 && (
        <div role="status" className="mt-4 rounded-2xl bg-chip px-4 py-3 leading-snug">{view.messages.map((m, i) => <p key={i}>{m}</p>)}</div>
      )}

      <h2 className="mt-6 text-2xl font-extrabold leading-snug">{pickedThing ? `What do you do about ${pickedThing.name}?` : view.things.length > 0 ? 'Who do you deal with?' : 'What do you do?'}</h2>

      {!pickedThing && view.things.length > 0 && (
        <ul className="mt-4 space-y-3">
          {view.things.filter((t) => t.actions.length > 0).map((t) => (
            <li key={t.id}>
              <button type="button" disabled={busy} onClick={() => setPicked(t.id)}
                className="w-full rounded-2xl border border-line bg-white px-4 py-4 text-left transition hover:bg-chip active:scale-[0.99] disabled:opacity-60">
                <span className="block text-lg font-extrabold leading-snug">{t.name}</span>
                {t.note && <span className="mt-0.5 block text-muted">{t.note}</span>}
                {t.stats.length > 0 && <span className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-sm">{t.stats.map((s) => <span key={s.label}><span className="text-muted">{s.label}</span> <span className="font-semibold">{s.value}</span></span>)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {pickedThing && (
        <div className="mt-4">
          <div className="rounded-2xl border border-ink bg-white px-4 py-4">
            <p className="text-lg font-extrabold leading-snug">{pickedThing.name}</p>
            {pickedThing.note && <p className="mt-0.5 text-muted">{pickedThing.note}</p>}
            {pickedThing.stats.length > 0 && <p className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-sm">{pickedThing.stats.map((s) => <span key={s.label}><span className="text-muted">{s.label}</span> <span className="font-semibold">{s.value}</span></span>)}</p>}
          </div>
          <div className="mt-3 grid gap-3">
            {pickedThing.actions.map((aid) => (
              <button key={aid} type="button" disabled={busy} onClick={() => void choose(aid, pickedThing.id)}
                className="rounded-2xl bg-ink px-5 py-4 text-left text-paper transition active:scale-[0.99] disabled:opacity-60">
                <span className="block text-lg font-bold">{label(aid)?.label ?? aid}</span>
                {label(aid)?.hint && <span className="block text-sm opacity-80">{label(aid)?.hint}</span>}
              </button>
            ))}
          </div>
          <Button variant="ghost" className="mt-3" disabled={busy} onClick={() => setPicked(null)}>Back</Button>
        </div>
      )}

      {!pickedThing && worldActions.length > 0 && (
        <div className="mt-4 grid gap-3">
          {view.things.length > 0 && <p className="text-sm font-semibold text-muted">Or</p>}
          {worldActions.map((a) => (
            <button key={a.id} type="button" disabled={busy} onClick={() => void choose(a.id)}
              className="rounded-2xl bg-ink px-5 py-4 text-left text-paper transition active:scale-[0.99] disabled:opacity-60">
              <span className="block text-lg font-bold">{a.label}</span>
              {a.hint && <span className="block text-sm opacity-80">{a.hint}</span>}
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert" className="mt-4 font-semibold text-accent">{error}</p>}
    </div>
  )
}

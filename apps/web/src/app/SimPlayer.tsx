import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { Card, Kicker } from './Card'
import { refreshTestData } from '../lib/tests'
import { SimError, simAct, simFinish, simStart } from '../lib/sim'
import type { SimView } from '../lib/sim'

/**
 * The player for tests that are simulations. One decision per screen: choose who or what to deal with,
 * then press one big button. The server keeps the state; this screen only sends which button was pressed.
 * Everything on screen comes from the test itself, so the same player works for every role.
 */
export function SimRunner({ id, title }: { id: string; title: string }) {
  const queryClient = useQueryClient()
  const [attemptId, setAttemptId] = useState<string | null>(null)
  const [view, setView] = useState<SimView | null>(null)
  const [intro, setIntro] = useState(true)
  const [picked, setPicked] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fatal, setFatal] = useState('')
  const finishing = useRef(false)

  const load = useCallback(async () => {
    setError(''); setFatal('')
    try {
      const s = await simStart(id)
      setAttemptId(s.attemptId); setView(s.view)
      if (s.view.progress.turn > 0) setIntro(false)
    } catch (e) {
      setFatal(e instanceof SimError ? e.message : 'We could not open this test.')
    }
  }, [id])
  useEffect(() => { void load() }, [load])

  const finish = useCallback(async (aid: string) => {
    if (finishing.current) return
    finishing.current = true
    setBusy(true); setError('')
    try {
      await simFinish(aid)
      // The score is now saved like any other test's. Reload the attempt and the screens that show scores.
      await refreshTestData(queryClient)
      await queryClient.invalidateQueries({ queryKey: ['tests', 'attempt', id] })
    } catch (e) {
      finishing.current = false
      setError(e instanceof SimError ? e.message : 'We could not send your result. Please try again.')
    }
    setBusy(false)
  }, [id, queryClient])

  // A person who comes back to a test they had finished deciding gets their result without pressing anything.
  useEffect(() => { if (view?.done && attemptId) void finish(attemptId) }, [view?.done, attemptId, finish])

  async function choose(actionId: string, thingId?: string) {
    if (!attemptId || !view || busy) return
    setBusy(true); setError('')
    try {
      const r = await simAct(attemptId, view.progress.turn, actionId, thingId)
      setView(r.view); setPicked(null)
    } catch (e) {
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

  if (view.done) return (
    <div className="mx-auto max-w-xl text-center fade-up" role="status">
      <p className="text-xl font-extrabold">{busy ? 'Sending your result…' : error ? 'We could not send your result.' : 'Done'}</p>
      {error && <><p role="alert" className="mt-2 font-semibold text-accent">{error}</p><Button className="mt-4" onClick={() => attemptId && void finish(attemptId)}>Send again</Button></>}
    </div>
  )

  if (intro) return (
    <div className="mx-auto max-w-xl fade-up">
      <Kicker>{title}</Kicker>
      <h1 className="mt-2 text-3xl font-extrabold leading-tight">{view.title}</h1>
      <p className="mt-4 text-lg leading-snug">{view.brief}</p>
      <p className="mt-3 text-muted">{view.progress.of} decisions. Your progress is saved.</p>
      <Button className="mt-8 w-full py-4 text-lg" onClick={() => setIntro(false)}>Start</Button>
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
        <span>{progress.turn + 1} / {progress.of}</span>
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

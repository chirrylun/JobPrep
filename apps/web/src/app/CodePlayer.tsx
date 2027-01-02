import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../components/Button'
import { Card } from './Card'
import { PartIntro } from './PartIntro'
import { SimError } from '../lib/sim'
import { codeFinish, codeRun, codeSave, codeSubmit, codeView } from '../lib/code'
import type { CodeRun as KitRun, CodeView as KitView, Stage as KitStage } from '../lib/code'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const show = (v: unknown) => JSON.stringify(v) ?? 'undefined'
const msg = (e: unknown) => (e instanceof SimError ? e.message : 'We could not reach the server. Check your connection and try again.')
const TASK_SHORT: Record<KitStage['kind'], string> = {
  read: 'Read some code and say what it returns.',
  review: 'Find the lines that contain a mistake.',
  fix: 'Correct code that gives wrong results.',
  build: 'Write a function from a description.',
  test: 'Write test cases for code that works.',
  component: 'Build or fix a screen piece in React.',
}
/** The instruction shown at the top of each stage, so nobody has to guess what is expected. */
const TASK: Record<KitStage['kind'], string> = {
  read: 'Read the code below. For each call listed, write the result it returns. You do not need to run anything.',
  review: 'Read the code below. Click each line that contains a mistake. Click a line again to remove the mark.',
  fix: 'The code below gives wrong results for some inputs. Find the mistake and correct it in the box. Press Run to test your fix on the examples shown.',
  build: 'Write the function described below, in the box provided. Press Run to test it on the examples shown.',
  component: 'Write the React component described below, in the box provided. The preview on the right shows what it looks like as you type. Press Run to check it against the checks listed.',
  test: 'The code below works correctly. Write test cases for it. Each case has the inputs you give and the result you expect. Choose cases that would catch a mistake if someone changed the code later.',
}
const LABEL: Record<KitStage['kind'], string> = { read: 'Read the code', review: 'Find the bugs', fix: 'Fix the code', build: 'Build it', test: 'Write test cases', component: 'Build a component' }

type TestRow = { args: string; expected: string }
/** What each stage keeps while the person works on it. */
type Draft = { answers: string[] } | { lines: number[] } | { code: string } | { rows: TestRow[] }

function startDraft(s: KitStage): Draft {
  switch (s.kind) {
    case 'read': return { answers: s.calls.map((_, i) => s.saved?.answers?.[i] ?? '') }
    case 'review': return { lines: s.saved?.lines ?? [] }
    case 'fix': case 'build': case 'component': return { code: s.starter }
    case 'test': {
      const rows = (s.saved?.cases ?? []).map((c) => ({ args: c.args.map(show).join(', '), expected: show(c.expected) }))
      while (rows.length < 3) rows.push({ args: '', expected: '' })
      return { rows }
    }
  }
}
const parseJson = (t: string): { ok: true; v: unknown } | { ok: false } => { try { return { ok: true, v: JSON.parse(t) } } catch { return { ok: false } } }
/** The answer in the shape the server keeps. Test rows that are not valid yet are left out. */
function toAnswer(d: Draft) {
  if ('rows' in d) {
    const cases = d.rows.flatMap((r) => { const a = parseJson(`[${r.args}]`), e = parseJson(r.expected); return a.ok && e.ok && r.expected.trim() ? [{ args: a.v, expected: e.v }] : [] })
    return { cases }
  }
  return d
}

/**
 * A project for one role: several short stages, done in any order on one clock. Every stage is marked on the server
 * by fixed checks. The candidate only ever sees the visible examples. `api` is the real server or the admin preview.
 */
export type PlayerApi = {
  view: () => Promise<KitView>
  save: (stage: string, answer: unknown) => Promise<unknown>
  run: (stage: string, code: string) => Promise<KitRun>
  submit: (stage: string, answer: unknown) => Promise<unknown>
  finish: () => Promise<unknown>
}

export function CodePlayer({ ta, module, title, kicker, onDone, api: custom, preview = false }: { ta: string; module: number; title: string; kicker: string; onDone: () => void | Promise<void>; api?: PlayerApi; preview?: boolean }) {
  const api = useMemo<PlayerApi>(() => custom ?? {
    view: () => codeView(ta, module),
    save: (stage, answer) => codeSave(ta, module, stage, answer),
    run: (stage, code) => codeRun(ta, module, stage, code),
    submit: (stage, answer) => codeSubmit(ta, module, stage, answer),
    finish: () => codeFinish(ta, module),
  }, [ta, module, custom])
  const [view, setView] = useState<KitView | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [handed, setHanded] = useState<Record<string, boolean>>({})
  const [runsLeft, setRunsLeft] = useState<Record<string, number>>({})
  const [runs, setRuns] = useState<Record<string, KitRun | null>>({})
  const [at, setAt] = useState(0)
  const [started, setStarted] = useState(false)
  const [confirm, setConfirm] = useState<'stage' | 'finish' | null>(null)
  const [busy, setBusy] = useState<'run' | 'submit' | 'finish' | null>(null)
  const [error, setError] = useState('')
  const [fatal, setFatal] = useState('')
  const [failed, setFailed] = useState(false)
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [deadline, setDeadline] = useState<number | null>(null)
  const [left, setLeft] = useState<number | null>(null)
  const finishing = useRef(false)
  const dirty = useRef<Set<string>>(new Set())
  const draftsRef = useRef<Record<string, Draft>>({})
  const editor = useRef<HTMLTextAreaElement>(null)
  const caret = useRef<number | null>(null)
  useEffect(() => { draftsRef.current = drafts }, [drafts])

  const load = useCallback(async () => {
    setFatal('')
    try {
      const v = await api.view()
      setView(v)
      setDrafts(Object.fromEntries(v.stages.map((s) => [s.id, startDraft(s)])))
      setHanded(Object.fromEntries(v.stages.map((s) => [s.id, s.submitted])))
      setRunsLeft(Object.fromEntries(v.stages.map((s) => [s.id, s.runsLeft])))
      if (v.secondsLeft !== null) setDeadline(Date.now() + v.secondsLeft * 1000)
      // Coming back to a project that is under way: skip the intro.
      if (v.stages.some((s) => s.submitted || ('saved' in s && s.saved !== null))) setStarted(true)
    } catch (e) { setFatal(msg(e)) }
  }, [api])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the project from the server when the screen opens
  useEffect(() => { void load() }, [load])
  useLayoutEffect(() => { if (caret.current !== null && editor.current) { editor.current.selectionStart = editor.current.selectionEnd = caret.current; caret.current = null } })

  const finish = useCallback(async () => {
    if (finishing.current) return
    finishing.current = true; setBusy('finish'); setError(''); setFailed(false)
    try {
      for (const id of [...dirty.current]) { try { await api.save(id, toAnswer(draftsRef.current[id])) } catch { /* time may be up: the last saved answer is marked */ } }
      dirty.current.clear()
      await api.finish()
      await onDone()
    } catch (e) { finishing.current = false; setError(msg(e)); setBusy(null); setFailed(true) }
  }, [api, onDone])

  useEffect(() => {
    if (deadline === null) return
    const tick = () => { const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000)); setLeft(s); if (s === 0) void finish() }
    tick(); const t = setInterval(tick, 1000); return () => clearInterval(t)
  }, [deadline, finish])

  const stage = view?.stages[at]
  const sid = stage?.id
  // Autosave two seconds after typing stops.
  useEffect(() => {
    if (!sid || !dirty.current.has(sid) || handed[sid]) return
    const t = setTimeout(async () => {
      setSaved('saving')
      try { await api.save(sid, toAnswer(draftsRef.current[sid])); dirty.current.delete(sid); setSaved('saved') } catch { setSaved('idle') }
    }, 2000)
    return () => clearTimeout(t)
  }, [drafts, sid, handed, api])

  if (fatal) return <Card className="mx-auto mt-10 max-w-xl"><p role="alert" className="font-semibold text-accent">{fatal}</p><Button className="mt-4" onClick={() => void load()}>Try again</Button></Card>
  if (!view || !stage || !sid) return <p className="mt-10 text-center text-muted">Opening your test…</p>

  const stages = view.stages
  const clock = left === null ? null : mmss(left)
  if (busy === 'finish' || failed) return (
    <div className="mx-auto mt-16 max-w-md text-center">
      {failed ? (
        <>
          <h1 className="text-2xl font-extrabold">We could not finish</h1>
          <p role="alert" className="mt-2 text-muted">{error}</p>
          <Button className="mt-6" onClick={() => void finish()}>Try again</Button>
        </>
      ) : (
        <>
          <span aria-hidden className="mx-auto block h-9 w-9 animate-spin rounded-full border-4 border-line border-t-ink motion-reduce:animate-none" />
          <h1 className="mt-5 text-2xl font-extrabold" role="status">Marking your work</h1>
          <p className="mt-2 text-muted">This takes a few seconds. Please keep this page open.</p>
        </>
      )}
    </div>
  )
  if (!started) return (
    <PartIntro kicker={kicker} title={title} clock={clock}
      text="This test checks the practical skills you need for this role. You will work on a small piece of real code, the way you would on the job."
      sections={[
        { heading: `What you will do (${stages.length} ${stages.length === 1 ? 'stage' : 'stages'})`, items: stages.map((q) => <span key={q.id}><b>{q.title}</b>. {TASK_SHORT[q.kind]}</span>) },
        { heading: 'How it works', items: [
          view.secondsLeft !== null ? `You have ${Math.round(view.secondsLeft / 60)} minutes for all the stages together.` : 'There is one time limit for all the stages together.',
          'You can start with any stage and move between stages at any time, until you hand them in.',
          'Write your code in the box provided. Press Run to check it against the examples shown.',
          'Hand in each stage when you are done. After you hand it in, you cannot change it.',
          'Your work saves automatically. If your connection drops, open this page again and continue where you stopped. The timer keeps running.',
        ] },
        { heading: 'Before you start', items: [
          'Do the test on your own. It is meant to show your own work.',
          'Use a laptop or desktop computer if you can. Writing code on a phone is difficult.',
        ] },
      ]}
      action="Start test" onStart={() => setStarted(true)} />
  )

  const draft = drafts[sid]
  const done = handed[sid]
  const locked = done
  const change = (d: Draft) => { dirty.current.add(sid); setSaved('idle'); setDrafts((x) => ({ ...x, [sid]: d })) }
  const doRun = async () => {
    if (!('code' in draft)) return
    setBusy('run'); setError('')
    try { const r = await api.run(sid, draft.code); dirty.current.delete(sid); setRuns((x) => ({ ...x, [sid]: r })); setRunsLeft((x) => ({ ...x, [sid]: Math.max(0, (x[sid] ?? 1) - 1) })) }
    catch (e) { setError(msg(e)) }
    setBusy(null)
  }
  const doSubmit = async () => {
    setBusy('submit'); setError('')
    try { await api.submit(sid, toAnswer(draft)); dirty.current.delete(sid); setHanded((h) => ({ ...h, [sid]: true })); setConfirm(null) }
    catch (e) { setError(msg(e)) }
    setBusy(null)
  }
  const doneCount = stages.filter((x) => handed[x.id]).length
  const allHanded = doneCount === stages.length
  const go = (i: number) => { setAt(i); setConfirm(null); setError('') }

  return (
    <div className="mx-auto max-w-6xl print:hidden">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-extrabold sm:text-2xl">{title}</h1>
          <p className="text-sm text-muted">{preview ? 'Preview · ' : ''}{doneCount} of {stages.length} handed in</p>
        </div>
        {clock && <p className={`rounded-full px-4 py-1.5 text-lg font-extrabold tabular-nums ${left !== null && left < 60 ? 'bg-accent-soft text-accent' : 'bg-chip'}`} role="timer" aria-label="Time left">{clock}</p>}
      </header>

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
        <nav aria-label="Stages" className="lg:sticky lg:top-24">
          <ol className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:block lg:space-y-1.5 lg:overflow-visible lg:pb-0">
            {stages.map((q, i) => {
              const cur = i === at, ok = handed[q.id]
              return (
                <li key={q.id} className="shrink-0 lg:shrink">
                  <button type="button" aria-current={cur ? 'step' : undefined} onClick={() => go(i)}
                    className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition ${cur ? 'border-ink bg-white' : 'border-transparent hover:bg-chip'}`}>
                    <span aria-hidden className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-extrabold ${ok ? 'bg-leaf text-paper' : cur ? 'bg-ink text-paper' : 'border border-line text-muted'}`}>{ok ? '✓' : i + 1}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold lg:whitespace-normal">{q.title}</span>
                      <span className="block text-xs text-muted">{ok ? 'Handed in' : LABEL[q.kind]}</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
          <div className="mt-4 hidden lg:block">
            {confirm === 'finish' ? <FinishConfirm allHanded={allHanded} onYes={() => void finish()} onNo={() => setConfirm(null)} /> : <Button className="w-full" variant={allHanded ? 'primary' : 'ghost'} onClick={() => setConfirm('finish')}>Finish test</Button>}
          </div>
        </nav>

        <section className="min-w-0 rounded-3xl border border-line bg-white" aria-labelledby="stage-title">
          <div className="p-5 sm:p-7">
            <h2 id="stage-title" className="text-2xl font-extrabold leading-tight">{stage.title}</h2>
            <div className="mt-3 max-w-prose rounded-2xl bg-chip px-4 py-3">
              <p className="text-sm font-bold">What to do</p>
              <p className="mt-0.5 leading-snug">{TASK[stage.kind]}</p>
            </div>
            {stage.kind !== 'read' && stage.intro && <p className="mt-3 max-w-prose whitespace-pre-line leading-snug text-muted">{stage.intro}</p>}

            {stage.kind === 'read' && 'answers' in draft && <ReadStage s={stage} d={draft} locked={locked} onChange={change} />}
            {stage.kind === 'review' && 'lines' in draft && <ReviewStage s={stage} d={draft} locked={locked} onChange={change} />}
            {(stage.kind === 'fix' || stage.kind === 'build' || stage.kind === 'component') && 'code' in draft && (
              <WorkStage s={stage} d={draft} locked={locked} run={runs[sid] ?? null} busy={busy === 'run'} runsLeft={runsLeft[sid] ?? 0} onChange={change} onRun={() => void doRun()}
                editorRef={editor} caretRef={caret} />
            )}
            {stage.kind === 'test' && 'rows' in draft && <TestStage s={stage} d={draft} locked={locked} onChange={change} />}
            {error && <p role="alert" className="mt-4 font-semibold text-accent">{error}</p>}
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-3 rounded-b-3xl border-t border-line bg-chip/50 px-5 py-3.5 sm:px-7">
            <span className="text-sm text-muted" aria-live="polite">{done ? 'Handed in' : saved === 'saving' ? 'Saving…' : saved === 'saved' ? 'Saved' : ''}</span>
            {done ? (
              hasNext(at, stages.length) && <Button variant="ghost" onClick={() => go(at + 1)}>Next stage</Button>
            ) : confirm === 'stage' ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-semibold">Hand in? You can’t change it after.</span>
                <Button disabled={busy !== null} onClick={() => void doSubmit()}>{busy === 'submit' ? 'Handing in…' : 'Hand in'}</Button>
                <Button variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
              </div>
            ) : (
              <Button disabled={busy !== null} onClick={() => setConfirm('stage')}>Hand in this stage</Button>
            )}
          </footer>
        </section>

        <div className="lg:hidden">
          {confirm === 'finish' ? <FinishConfirm allHanded={allHanded} onYes={() => void finish()} onNo={() => setConfirm(null)} /> : <Button className="w-full" variant={allHanded ? 'primary' : 'ghost'} onClick={() => setConfirm('finish')}>Finish test</Button>}
        </div>
      </div>
    </div>
  )
}

const hasNext = (at: number, n: number) => at < n - 1

function FinishConfirm({ allHanded, onYes, onNo }: { allHanded: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <Card className="border-ink">
      <p className="font-semibold">{allHanded ? 'Finish the test?' : 'Some stages are not handed in. What you saved in them is still marked. Finish?'}</p>
      <div className="mt-3 flex gap-3"><Button onClick={onYes}>Finish</Button><Button variant="ghost" onClick={onNo}>Keep working</Button></div>
    </Card>
  )
}

function CodeBlock({ code }: { code: string }) {
  return (
    <pre className="mt-5 overflow-x-auto rounded-2xl bg-ink p-4 font-mono text-[13px] leading-relaxed text-paper">
      {code.split('\n').map((l, i) => <div key={i} className="flex gap-3"><span className="w-6 shrink-0 select-none text-right text-paper/40">{i + 1}</span><span className="whitespace-pre">{l || ' '}</span></div>)}
    </pre>
  )
}

function ReadStage({ s, d, locked, onChange }: { s: Extract<KitStage, { kind: 'read' }>; d: { answers: string[] }; locked: boolean; onChange: (d: Draft) => void }) {
  return (
    <div>
      <CodeBlock code={s.code} />
      <p className="mt-5 font-semibold">What does each call return?</p>
      <p className="text-sm text-muted">Write numbers as they are, like <span className="font-mono">42</span>. Put text in quotes, like <span className="font-mono">"abc"</span>. Write lists in square brackets, like <span className="font-mono">["a", "b"]</span>.</p>
      <ol className="mt-3 space-y-3">
        {s.calls.map((args, i) => (
          <li key={i}>
            <label className="block whitespace-pre-wrap break-words font-mono text-[13px]">{s.entry}({args.map(show).join(', ')})</label>
            <input value={d.answers[i] ?? ''} readOnly={locked} spellCheck={false} onChange={(e) => onChange({ answers: d.answers.map((a, k) => (k === i ? e.target.value : a)) })}
              className="mt-1 w-full rounded-2xl border border-line bg-white px-4 py-3 font-mono text-base outline-none focus:border-ink read-only:bg-chip" />
          </li>
        ))}
      </ol>
    </div>
  )
}

function ReviewStage({ s, d, locked, onChange }: { s: Extract<KitStage, { kind: 'review' }>; d: { lines: number[] }; locked: boolean; onChange: (d: Draft) => void }) {
  const on = new Set(d.lines)
  const toggle = (n: number) => { if (!locked) onChange({ lines: on.has(n) ? d.lines.filter((x) => x !== n) : [...d.lines, n] }) }
  return (
    <div>
      <div className="mt-5 max-w-prose"><p className="text-sm font-bold">The problem</p><p className="mt-0.5 whitespace-pre-line leading-relaxed">{s.prompt}</p></div>
      <pre className="mt-3 overflow-x-auto rounded-2xl bg-ink py-2 font-mono text-[13px] leading-relaxed text-paper">
        {s.code.split('\n').map((l, i) => (
          <button key={i} type="button" aria-pressed={on.has(i + 1)} aria-label={`Line ${i + 1}: ${l}`} onClick={() => toggle(i + 1)}
            className={`flex w-full gap-3 px-4 py-0.5 text-left ${on.has(i + 1) ? 'bg-accent/70' : 'hover:bg-paper/10'}`}>
            <span className="w-6 shrink-0 select-none text-right text-paper/50">{i + 1}</span><span className="whitespace-pre">{l || ' '}</span>
          </button>
        ))}
      </pre>
      <p className="mt-2 text-sm text-muted">{d.lines.length === 0 ? 'Tap a line to mark it.' : `${d.lines.length} ${d.lines.length === 1 ? 'line' : 'lines'} marked`}</p>
    </div>
  )
}

function WorkStage({ s, d, locked, run, busy, runsLeft, onChange, onRun, editorRef, caretRef }: {
  s: Extract<KitStage, { kind: 'fix' | 'build' | 'component' }>; d: { code: string }; locked: boolean; run: KitRun | null; busy: boolean; runsLeft: number
  onChange: (d: Draft) => void; onRun: () => void; editorRef: React.RefObject<HTMLTextAreaElement | null>; caretRef: React.RefObject<number | null>
}) {
  return (
    <div>
      <div className="mt-5 max-w-prose"><p className="text-sm font-bold">The problem</p><p className="mt-0.5 whitespace-pre-line leading-relaxed">{s.prompt}</p></div>
      {s.kind === 'component' && s.checks.length > 0 && (
        <div className="mt-4 rounded-2xl bg-chip px-4 py-3 text-sm">
          <p className="font-bold">Your component will be checked on these things</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">{s.checks.map((c, k) => <li key={k}>{c}</li>)}</ul>
          <p className="mt-2 text-muted">There are more checks you cannot see. They test the same idea with other inputs.</p>
        </div>
      )}
      {s.kind !== 'component' && s.examples.length > 0 && (
        <div className="mt-4 rounded-2xl bg-chip px-4 py-3 text-sm">
          <p className="font-bold">Examples</p>
          <ul className="mt-1 space-y-1.5 whitespace-pre-wrap break-words font-mono text-[13px]">{s.examples.map((x, k) => <li key={k}>{s.entry}({x.args.map(show).join(', ')}) → {show(x.expected)}</li>)}</ul>
        </div>
      )}
      <div className={s.kind === 'component' ? 'mt-5 grid items-start gap-5 lg:grid-cols-2' : ''}>
      <div className="min-w-0">
      <label htmlFor="kit-editor" className="block text-sm font-bold">Your code</label>
      <textarea id="kit-editor" ref={editorRef} value={d.code} readOnly={locked} spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off" wrap="off"
        onChange={(e) => onChange({ code: e.target.value })}
        onKeyDown={(e) => {
          if (e.key !== 'Tab' || e.shiftKey || locked) return
          e.preventDefault()
          const t = e.currentTarget, a = t.selectionStart, b = t.selectionEnd
          caretRef.current = a + 2
          onChange({ code: `${t.value.slice(0, a)}  ${t.value.slice(b)}` })
        }}
        className={`mt-1.5 block w-full resize-y ${s.kind === 'component' ? 'h-[28rem]' : 'h-80'}`.concat(' rounded-2xl border border-line bg-white p-4 font-mono text-base leading-relaxed outline-none focus:border-ink read-only:bg-chip')} />
      </div>
      {s.kind === 'component' && <LivePreview code={d.code} entry={s.entry} preview={s.preview} />}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="ghost" disabled={locked || busy || runsLeft === 0} onClick={onRun}>{busy ? 'Running…' : 'Run'}</Button>
        {!locked && runsLeft < 10 && <span className="text-sm text-muted">{runsLeft} {runsLeft === 1 ? 'run' : 'runs'} left</span>}
      </div>
      {run && !locked && <RunResult run={run} />}
    </div>
  )
}

/**
 * Shows the component as the candidate types. It runs real React inside a frame that has no access to this page or the network
 * (see vercel.json), and it is only a help: the server marks the work. The frame loads only on these stages.
 */
function LivePreview({ code, entry, preview }: { code: string; entry: string; preview: Extract<KitStage, { kind: 'component' }>['preview'] }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const ready = useRef(false)
  const latest = useRef({ code, entry, preview })
  useLayoutEffect(() => { latest.current = { code, entry, preview } })
  const send = useCallback(() => {
    if (ready.current) frame.current?.contentWindow?.postMessage({ type: 'render', ...latest.current, props: latest.current.preview.props, net: latest.current.preview.net }, '*')
  }, [])
  useEffect(() => {
    const on = (e: MessageEvent) => { if (e.source === frame.current?.contentWindow && (e.data as { type?: string } | null)?.type === 'ready') { ready.current = true; send() } }
    window.addEventListener('message', on)
    return () => window.removeEventListener('message', on)
  }, [send])
  useEffect(() => { const t = setTimeout(send, 500); return () => clearTimeout(t) }, [code, entry, send])
  return (
    <div className="min-w-0">
      <p className="text-sm font-bold">Preview</p>
      <iframe ref={frame} src="/preview/frame.html" title="Live preview of your component" sandbox="allow-scripts" loading="lazy"
        className="mt-1.5 block h-[28rem] w-full rounded-2xl border border-line bg-white" />
      <p className="mt-1.5 text-sm text-muted">Try it here as you type. This is only a help. Your work is marked when you press Run and when you hand it in.</p>
    </div>
  )
}

function TestStage({ s, d, locked, onChange }: { s: Extract<KitStage, { kind: 'test' }>; d: { rows: TestRow[] }; locked: boolean; onChange: (d: Draft) => void }) {
  const set = (i: number, patch: Partial<TestRow>) => onChange({ rows: d.rows.map((r, k) => (k === i ? { ...r, ...patch } : r)) })
  const bad = (r: TestRow) => r.args.trim() !== '' && (!parseJson(`[${r.args}]`).ok || !r.expected.trim() || !parseJson(r.expected).ok)
  return (
    <div>
      <div className="mt-5 max-w-prose"><p className="text-sm font-bold">The problem</p><p className="mt-0.5 whitespace-pre-line leading-relaxed">{s.prompt}</p></div>
      <CodeBlock code={s.code} />
      <p className="mt-5 font-semibold">Your test cases <span className="font-normal text-muted">({d.rows.length} of {s.maxCases})</span></p>
      <p className="text-sm text-muted">Write the inputs separated by commas, then the result you expect.</p>
      <ol className="mt-3 space-y-3">
        {d.rows.map((r, i) => (
          <li key={i} className="rounded-2xl border border-line bg-white p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-sm font-semibold">Inputs<input value={r.args} placeholder="10, 3" readOnly={locked} spellCheck={false} onChange={(e) => set(i, { args: e.target.value })} className="mt-1 w-full rounded-xl border border-line px-3 py-2 font-mono font-normal outline-none focus:border-ink read-only:bg-chip" /></label>
              <label className="block text-sm font-semibold">Expected result<input value={r.expected} placeholder="[4, 3, 3]" readOnly={locked} spellCheck={false} onChange={(e) => set(i, { expected: e.target.value })} className="mt-1 w-full rounded-xl border border-line px-3 py-2 font-mono font-normal outline-none focus:border-ink read-only:bg-chip" /></label>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-sm font-semibold text-accent">{bad(r) ? 'Not readable yet. It will be left out.' : ''}</span>
              {!locked && <button type="button" className="text-sm font-semibold text-muted underline" onClick={() => onChange({ rows: d.rows.filter((_, k) => k !== i) })}>Remove</button>}
            </div>
          </li>
        ))}
      </ol>
      {!locked && d.rows.length < s.maxCases && <Button className="mt-3" variant="ghost" onClick={() => onChange({ rows: [...d.rows, { args: '', expected: '' }] })}>Add a case</Button>}
    </div>
  )
}

function RunResult({ run }: { run: KitRun }) {
  const passed = run.checks.filter((c) => c.status === 'pass').length
  return (
    <section className="mt-5" aria-live="polite">
      <p className="font-bold">{run.message ? 'Your code has a problem' : `${passed} of ${run.checks.length} examples passed`}</p>
      {run.message && <p className="mt-1 rounded-xl bg-accent-soft px-3 py-2 font-mono text-sm text-accent">{run.message}</p>}
      <ul className="mt-2 space-y-2">
        {run.checks.map((c) => (
          <li key={c.index} className="rounded-xl border border-line bg-white px-3 py-2 text-sm">
            <span className={`font-bold ${c.status === 'pass' ? 'text-leaf' : 'text-accent'}`}>{c.status === 'pass' ? '✓ Passed' : c.status === 'timeout' ? '✗ Took too long' : c.status === 'error' ? '✗ Error' : '✗ Not right'}</span> <span className="text-muted">{c.name}</span>
            {c.status !== 'pass' && c.detail && (
              <div className="mt-1 space-y-0.5 font-mono text-[13px]">
                {c.detail.input !== undefined && <p>Input: {show(c.detail.input)}</p>}
                {c.detail.expected !== undefined && <p>Expected: {show(c.detail.expected)}</p>}
                {c.detail.got !== undefined && <p>You got: {show(c.detail.got)}</p>}
                {c.detail.message && <p>{c.detail.message}</p>}
              </div>
            )}
          </li>
        ))}
      </ul>
      {run.output.length > 0 && <pre className="mt-3 max-h-40 overflow-auto rounded-xl bg-chip px-3 py-2 font-mono text-[13px]"><span className="font-bold">Printed:</span>{'\n'}{run.output.join('\n')}</pre>}
    </section>
  )
}

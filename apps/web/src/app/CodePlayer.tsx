import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../components/Button'
import { Card } from './Card'
import { PartIntro } from './PartIntro'
import { SimError } from '../lib/sim'
import { codeFinish, codeRun, codeSave, codeSubmit, codeView } from '../lib/code'
import type { CodeProblem, CodeRun, CodeView } from '../lib/code'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const show = (v: unknown) => (typeof v === 'string' ? JSON.stringify(v) : JSON.stringify(v) ?? 'undefined')
const msg = (e: unknown) => (e instanceof SimError ? e.message : 'We could not reach the server. Check your connection and try again.')

/**
 * The coding part of a test: a few problems, one at a time. The candidate writes code, runs it against the
 * examples they can see, and hands each problem in. The hidden checks run only on the server, when they hand in.
 * `ta` is the test attempt and `module` the position of this part in the test. `onDone` is called once the part is marked.
 */
export function CodePlayer({ ta, module, title, kicker, onDone }: { ta: string; module: number; title: string; kicker: string; onDone: (score: number) => void }) {
  const [view, setView] = useState<CodeView | null>(null)
  const [codes, setCodes] = useState<string[]>([])
  const [handed, setHanded] = useState<boolean[]>([])
  const [runsLeft, setRunsLeft] = useState<number[]>([])
  const [results, setResults] = useState<(CodeRun | null)[]>([])
  const [at, setAt] = useState(0)
  const [started, setStarted] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState<'run' | 'submit' | 'finish' | null>(null)
  const [error, setError] = useState('')
  const [fatal, setFatal] = useState('')
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [deadline, setDeadline] = useState<number | null>(null)
  const [left, setLeft] = useState<number | null>(null)
  const finishing = useRef(false)
  const dirty = useRef<Set<number>>(new Set())
  const codesRef = useRef<string[]>([])
  const editor = useRef<HTMLTextAreaElement>(null)
  const caret = useRef<number | null>(null) // where the cursor goes after a Tab is typed
  useEffect(() => { codesRef.current = codes }, [codes])

  const load = useCallback(async () => {
    setFatal('')
    try {
      const v = await codeView(ta, module)
      setView(v); setCodes(v.problems.map((p) => p.code)); setHanded(v.problems.map((p) => p.submitted)); setRunsLeft(v.problems.map((p) => p.runsLeft))
      setResults(v.problems.map(() => null))
      if (v.secondsLeft !== null) setDeadline(Date.now() + v.secondsLeft * 1000)
      // Coming back to a part that is under way: skip the intro.
      if (v.problems.some((p, i) => p.submitted || p.code !== v.problems[i].starter)) setStarted(true)
    } catch (e) { setFatal(msg(e)) }
  }, [ta, module])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the part from the server when the screen opens
  useEffect(() => { void load() }, [load])

  // Put the cursor back right after the new text is drawn, so fast typing after a Tab lands in the right place.
  useLayoutEffect(() => { if (caret.current !== null && editor.current) { editor.current.selectionStart = editor.current.selectionEnd = caret.current; caret.current = null } })

  const finish = useCallback(async () => {
    if (finishing.current) return
    finishing.current = true; setBusy('finish'); setError('')
    try {
      // Typed code that was not saved yet goes first, so it is marked too.
      for (const i of [...dirty.current]) { try { await codeSave(ta, module, i, codesRef.current[i]) } catch { /* time may be up: the last saved code is marked */ } }
      dirty.current.clear()
      const r = await codeFinish(ta, module)
      onDone(r.score)
    } catch (e) { finishing.current = false; setError(msg(e)); setBusy(null) }
  }, [ta, module, onDone])

  // The test's clock. When it reaches zero the part is marked from what is saved.
  useEffect(() => {
    if (deadline === null) return
    const tick = () => { const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000)); setLeft(s); if (s === 0) void finish() }
    tick(); const t = setInterval(tick, 1000); return () => clearInterval(t)
  }, [deadline, finish])

  // Autosave two seconds after typing stops.
  useEffect(() => {
    if (dirty.current.size === 0) return
    const t = setTimeout(async () => {
      const i = at
      if (!dirty.current.has(i) || handed[i]) return
      setSaved('saving')
      try { await codeSave(ta, module, i, codes[i]); dirty.current.delete(i); setSaved('saved') } catch { setSaved('idle') }
    }, 2000)
    return () => clearTimeout(t)
  }, [codes, at, handed, ta, module])

  if (fatal) return <Card className="mx-auto mt-10 max-w-xl"><p role="alert" className="font-semibold text-accent">{fatal}</p><Button className="mt-4" onClick={() => void load()}>Try again</Button></Card>
  if (!view) return <p className="mt-10 text-center text-muted">Opening your coding part…</p>

  const problems = view.problems
  const clock = left === null ? null : mmss(left)
  if (!started) return (
    <PartIntro kicker={kicker} title={title} clock={clock}
      facts={[`${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}. Write code that solves each one.`,
        'Press Run to try your code on the examples you can see. More checks you cannot see are used when you hand in.',
        'Hand in each problem when you are happy with it. After that you cannot change it.',
        'The clock keeps running. Your code is saved as you type.']}
      action="Start" onStart={() => setStarted(true)} />
  )

  const p: CodeProblem = problems[at]
  const run = results[at]
  const locked = handed[at] || busy === 'finish'
  const allHanded = handed.every(Boolean)

  const edit = (value: string) => { dirty.current.add(at); setSaved('idle'); setCodes((c) => c.map((x, i) => (i === at ? value : x))) }
  const doRun = async () => {
    setBusy('run'); setError('')
    try {
      const r = await codeRun(ta, module, at, codes[at]); dirty.current.delete(at)
      setResults((x) => x.map((y, i) => (i === at ? r : y))); setRunsLeft((x) => x.map((y, i) => (i === at ? Math.max(0, y - 1) : y)))
    } catch (e) { setError(msg(e)) }
    setBusy(null)
  }
  const doSubmit = async () => {
    setBusy('submit'); setError('')
    try { await codeSubmit(ta, module, at, codes[at]); dirty.current.delete(at); setHanded((h) => h.map((y, i) => (i === at ? true : y))); setConfirm(false) }
    catch (e) { setError(msg(e)) }
    setBusy(null)
  }

  return (
    <div className="mx-auto max-w-3xl fade-up print:hidden">
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">{kicker}</p>
        {clock && <p className={`rounded-full px-4 py-1.5 text-lg font-extrabold tabular-nums ${left !== null && left < 60 ? 'bg-accent-soft text-accent' : 'bg-chip'}`} role="timer" aria-label="Time left">{clock}</p>}
      </div>

      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Problems">
        {problems.map((q, i) => (
          <button key={q.id} type="button" role="tab" aria-selected={i === at} onClick={() => { setAt(i); setConfirm(false); setError('') }}
            className={`rounded-full px-4 py-2 text-sm font-bold ${i === at ? 'bg-ink text-paper' : handed[i] ? 'bg-leaf-soft' : 'border border-line'}`}>
            {i + 1}. {q.title}{handed[i] ? ' ✓' : ''}
          </button>
        ))}
      </div>

      <h1 className="mt-5 text-2xl font-extrabold leading-tight">{p.title}</h1>
      <p className="mt-2 whitespace-pre-line text-lg leading-snug">{p.prompt}</p>

      {p.language === 'javascript' && p.examples && p.examples.length > 0 && (
        <div className="mt-4 rounded-2xl bg-chip px-4 py-3 text-sm">
          <p className="font-bold">Examples</p>
          <ul className="mt-1 space-y-1 font-mono">{p.examples.map((x, k) => <li key={k}>{p.entry}({x.args.map(show).join(', ')}) → {show(x.expected)}</li>)}</ul>
        </div>
      )}
      {p.language === 'sql' && p.setup && (
        <details className="mt-4 rounded-2xl bg-chip px-4 py-3 text-sm" open>
          <summary className="cursor-pointer font-bold">The tables you can use</summary>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono text-[13px]">{p.setup}</pre>
        </details>
      )}

      <label htmlFor="code-editor" className="mt-5 flex items-center justify-between text-sm font-bold">
        <span>{p.language === 'sql' ? 'Your SQL query' : 'Your code'}</span>
        <span className="font-normal text-muted">{handed[at] ? 'Handed in' : saved === 'saving' ? 'Saving…' : saved === 'saved' ? 'Saved' : ''}</span>
      </label>
      <textarea id="code-editor" ref={editor} value={codes[at]} readOnly={locked} spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off" wrap="off"
        onChange={(e) => edit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Tab' || e.shiftKey || locked) return // Shift+Tab and, after Escape, Tab still move focus.
          e.preventDefault()
          const t = e.currentTarget, a = t.selectionStart, b = t.selectionEnd
          caret.current = a + 2
          edit(`${t.value.slice(0, a)}  ${t.value.slice(b)}`)
        }}
        className="mt-1.5 block h-72 w-full resize-y rounded-2xl border border-line bg-white p-4 font-mono text-base leading-relaxed outline-none focus:border-ink read-only:bg-chip" />

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant="ghost" disabled={locked || busy !== null || runsLeft[at] === 0} onClick={() => void doRun()}>{busy === 'run' ? 'Running…' : 'Run'}</Button>
        {!handed[at] && !confirm && <Button disabled={busy !== null} onClick={() => setConfirm(true)}>Hand in</Button>}
        {!locked && <span className="text-sm text-muted">{runsLeft[at]} {runsLeft[at] === 1 ? 'run' : 'runs'} left</span>}
      </div>
      {confirm && !handed[at] && (
        <Card className="mt-4 border-ink">
          <p className="font-semibold">Hand in this problem? You cannot change it after.</p>
          <div className="mt-3 flex gap-3"><Button disabled={busy !== null} onClick={() => void doSubmit()}>{busy === 'submit' ? 'Handing in…' : 'Yes, hand in'}</Button><Button variant="ghost" onClick={() => setConfirm(false)}>Keep working</Button></div>
        </Card>
      )}
      {error && <p role="alert" className="mt-4 font-semibold text-accent">{error}</p>}

      {run && !handed[at] && <RunResult run={run} />}
      {handed[at] && <p className="mt-5 rounded-2xl bg-leaf-soft px-4 py-3 font-semibold">Handed in. Your answer is saved and will be marked.</p>}

      <div className="mt-8 border-t border-line pt-6">
        <Button className="w-full py-4 text-lg" disabled={busy !== null || !allHanded} onClick={() => void finish()}>{busy === 'finish' ? 'Finishing…' : 'Finish this part'}</Button>
        {!allHanded && <p className="mt-2 text-center text-sm text-muted">Hand in every problem to finish. If time runs out, what you have saved is marked.</p>}
      </div>
    </div>
  )
}

function RunResult({ run }: { run: CodeRun }) {
  return (
    <section className="mt-5" aria-live="polite">
      <p className="font-bold">{run.message ? 'Your code has a problem' : `${run.passed} of ${run.total} checks passed`}<span className="font-normal text-muted"> (the examples you can see)</span></p>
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

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../components/Button'
import { Card } from './Card'
import { PartIntro } from './PartIntro'
import { SimError } from '../lib/sim'
import { codeFinish, codeRun, codeSave, codeSubmit, codeView } from '../lib/code'
import type { CodeRun, CodeView, Stage } from '../lib/code'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const show = (v: unknown) => JSON.stringify(v) ?? 'undefined'
const msg = (e: unknown) => (e instanceof SimError ? e.message : 'We could not reach the server. Check your connection and try again.')
const KIND: Record<Stage['kind'], string> = { read: 'Read', review: 'Spot the bugs', fix: 'Fix', build: 'Build', test: 'Write tests' }

/** What the person has typed for one stage, in the form the screen edits. Turned into the server's shape by `toAnswer`. */
type Draft = { answers: string[] } | { lines: number[] } | { code: string } | { cases: { args: string; expected: string }[] }
const asText = (v: unknown) => JSON.stringify(v) ?? ''

function startDraft(s: Stage): Draft {
  switch (s.kind) {
    case 'read': return { answers: s.calls.map((_, i) => s.saved?.answers?.[i] ?? '') }
    case 'review': return { lines: s.saved?.lines ?? [] }
    case 'fix': case 'build': return { code: s.starter }
    case 'test': {
      const rows = (s.saved?.cases ?? []).map((c) => ({ args: c.args.map(asText).join(', '), expected: asText(c.expected) }))
      while (rows.length < 3) rows.push({ args: '', expected: '' })
      return { cases: rows }
    }
  }
}
const parseValue = (t: string): { ok: true; v: unknown } | { ok: false } => { try { return { ok: true, v: JSON.parse(t) } } catch { return { ok: false } } }
/** A test case row is usable when the inputs and the expected answer are both written as values. Empty rows are skipped. */
function parseCase(c: { args: string; expected: string }): { args: unknown[]; expected: unknown } | 'empty' | 'bad' {
  if (!c.args.trim() && !c.expected.trim()) return 'empty'
  const a = parseValue(`[${c.args}]`), e = parseValue(c.expected)
  return a.ok && e.ok ? { args: a.v as unknown[], expected: e.v } : 'bad'
}
function toAnswer(d: Draft): unknown {
  if ('cases' in d) return { cases: d.cases.map(parseCase).filter((x): x is { args: unknown[]; expected: unknown } => typeof x === 'object') }
  return d
}

/**
 * The project part of a test: a few stages (read, spot the bugs, fix, build, write tests), done in any order against one clock.
 * Work is saved as it is typed. Hidden checks run only on the server. `ta` is the test attempt and `module` the position of this part in the test.
 */
export function CodePlayer({ ta, module, title, kicker, onDone }: { ta: string; module: number; title: string; kicker: string; onDone: () => void }) {
  const [view, setView] = useState<CodeView | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [handed, setHanded] = useState<Record<string, boolean>>({})
  const [runsLeft, setRunsLeft] = useState<Record<string, number>>({})
  const [results, setResults] = useState<Record<string, CodeRun>>({})
  const [at, setAt] = useState(0)
  const [started, setStarted] = useState(false)
  const [confirm, setConfirm] = useState<'stage' | 'finish' | null>(null)
  const [busy, setBusy] = useState<'run' | 'submit' | 'finish' | null>(null)
  const [error, setError] = useState('')
  const [fatal, setFatal] = useState('')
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
      const v = await codeView(ta, module)
      setView(v)
      setDrafts(Object.fromEntries(v.stages.map((s) => [s.id, startDraft(s)])))
      setHanded(Object.fromEntries(v.stages.map((s) => [s.id, s.submitted])))
      setRunsLeft(Object.fromEntries(v.stages.map((s) => [s.id, s.runsLeft])))
      if (v.secondsLeft !== null) setDeadline(Date.now() + v.secondsLeft * 1000)
      // Coming back to a part that is under way: skip the intro.
      if (v.stages.some((s) => s.submitted || ('saved' in s && s.saved !== null))) setStarted(true)
    } catch (e) { setFatal(msg(e)) }
  }, [ta, module])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the part from the server when the screen opens
  useEffect(() => { void load() }, [load])

  useLayoutEffect(() => { if (caret.current !== null && editor.current) { editor.current.selectionStart = editor.current.selectionEnd = caret.current; caret.current = null } })

  const finish = useCallback(async () => {
    if (finishing.current) return
    finishing.current = true; setBusy('finish'); setError('')
    try {
      // Work that was not saved yet goes first, so it is marked too.
      for (const id of [...dirty.current]) { try { await codeSave(ta, module, id, toAnswer(draftsRef.current[id])) } catch { /* time may be up: the last saved work is marked */ } }
      dirty.current.clear()
      await codeFinish(ta, module)
      onDone()
    } catch (e) { finishing.current = false; setError(msg(e)); setBusy(null) }
  }, [ta, module, onDone])

  useEffect(() => {
    if (deadline === null) return
    const tick = () => { const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000)); setLeft(s); if (s === 0) void finish() }
    tick(); const t = setInterval(tick, 1000); return () => clearInterval(t)
  }, [deadline, finish])

  // Autosave two seconds after typing stops.
  const stageId = view?.stages[at]?.id
  useEffect(() => {
    if (!stageId || dirty.current.size === 0) return
    const t = setTimeout(async () => {
      if (!dirty.current.has(stageId) || handed[stageId]) return
      setSaved('saving')
      try { await codeSave(ta, module, stageId, toAnswer(draftsRef.current[stageId])); dirty.current.delete(stageId); setSaved('saved') } catch { setSaved('idle') }
    }, 2000)
    return () => clearTimeout(t)
  }, [drafts, stageId, handed, ta, module])

  if (fatal) return <Card className="mx-auto mt-10 max-w-xl"><p role="alert" className="font-semibold text-accent">{fatal}</p><Button className="mt-4" onClick={() => void load()}>Try again</Button></Card>
  if (!view) return <p className="mt-10 text-center text-muted">Opening your project…</p>

  const stages = view.stages
  const clock = left === null ? null : mmss(left)
  if (!started) return (
    <PartIntro kicker={kicker} title={title} clock={clock}
      facts={[`${stages.length} ${stages.length === 1 ? 'step' : 'steps'}. Do them in any order and come back to any of them.`,
        'In code steps, press Run to try your code on the examples you can see. More checks you cannot see are used when you hand in.',
        'Hand in each step when you are happy with it. After that you cannot change it.',
        'The clock keeps running. Your work is saved as you go.']}
      action="Start" onStart={() => setStarted(true)} />
  )

  const s = stages[at]
  const draft = drafts[s.id]
  const run = results[s.id]
  const locked = handed[s.id] || busy === 'finish'
  const left0 = stages.filter((x) => !handed[x.id]).length

  const edit = (d: Draft) => { dirty.current.add(s.id); setSaved('idle'); setDrafts((x) => ({ ...x, [s.id]: d })) }
  const doRun = async () => {
    if (!('code' in draft)) return
    setBusy('run'); setError('')
    try {
      const r = await codeRun(ta, module, s.id, draft.code); dirty.current.delete(s.id)
      setResults((x) => ({ ...x, [s.id]: r })); setRunsLeft((x) => ({ ...x, [s.id]: Math.max(0, (x[s.id] ?? 0) - 1) }))
    } catch (e) { setError(msg(e)) }
    setBusy(null)
  }
  const doSubmit = async () => {
    setBusy('submit'); setError('')
    try { await codeSubmit(ta, module, s.id, toAnswer(draft)); dirty.current.delete(s.id); setHanded((h) => ({ ...h, [s.id]: true })); setConfirm(null) }
    catch (e) { setError(msg(e)) }
    setBusy(null)
  }

  return (
    <div className="mx-auto max-w-3xl fade-up print:hidden">
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">{kicker}</p>
        {clock && <p className={`rounded-full px-4 py-1.5 text-lg font-extrabold tabular-nums ${left !== null && left < 60 ? 'bg-accent-soft text-accent' : 'bg-chip'}`} role="timer" aria-label="Time left">{clock}</p>}
      </div>

      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Steps">
        {stages.map((q, i) => (
          <button key={q.id} type="button" role="tab" aria-selected={i === at} onClick={() => { setAt(i); setConfirm(null); setError('') }}
            className={`rounded-full px-4 py-2 text-sm font-bold ${i === at ? 'bg-ink text-paper' : handed[q.id] ? 'bg-leaf-soft' : 'border border-line'}`}>
            {i + 1}. {q.title}{handed[q.id] ? ' ✓' : ''}
          </button>
        ))}
      </div>

      <p className="mt-5 text-xs font-bold uppercase tracking-wide text-muted">{KIND[s.kind]}</p>
      <h1 className="text-2xl font-extrabold leading-tight">{s.title}</h1>
      {s.intro && <p className="mt-2 whitespace-pre-line text-lg leading-snug">{s.intro}</p>}
      {'prompt' in s && s.prompt && <p className="mt-2 whitespace-pre-line text-lg leading-snug">{s.prompt}</p>}

      <div key={s.id}>
        {s.kind === 'read' && 'answers' in draft && <ReadStage s={s} d={draft} locked={locked} onChange={edit} />}
        {s.kind === 'review' && 'lines' in draft && <ReviewStage s={s} d={draft} locked={locked} onChange={edit} />}
        {(s.kind === 'fix' || s.kind === 'build') && 'code' in draft && (
          <>
            {s.examples.length > 0 && (
              <div className="mt-4 rounded-2xl bg-chip px-4 py-3 text-sm">
                <p className="font-bold">Examples</p>
                <ul className="mt-1 space-y-1 font-mono">{s.examples.map((x, k) => <li key={k}>{s.entry}({x.args.map(show).join(', ')}) → {show(x.expected)}</li>)}</ul>
              </div>
            )}
            <label htmlFor="code-editor" className="mt-5 flex items-center justify-between text-sm font-bold"><span>Your code</span><span className="font-normal text-muted">{handed[s.id] ? 'Handed in' : saved === 'saving' ? 'Saving…' : saved === 'saved' ? 'Saved' : ''}</span></label>
            <textarea id="code-editor" ref={editor} value={draft.code} readOnly={locked} spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off" wrap="off"
              onChange={(e) => edit({ code: e.target.value })}
              onKeyDown={(e) => {
                if (e.key !== 'Tab' || e.shiftKey || locked) return
                e.preventDefault()
                const t = e.currentTarget, a = t.selectionStart, b = t.selectionEnd
                caret.current = a + 2
                edit({ code: `${t.value.slice(0, a)}  ${t.value.slice(b)}` })
              }}
              className="mt-1.5 block h-80 w-full resize-y rounded-2xl border border-line bg-white p-4 font-mono text-base leading-relaxed outline-none focus:border-ink read-only:bg-chip" />
          </>
        )}
        {s.kind === 'test' && 'cases' in draft && <TestStage s={s} d={draft} locked={locked} onChange={edit} />}
      </div>

      {s.kind !== 'fix' && s.kind !== 'build' && <p className="mt-2 text-sm text-muted">{handed[s.id] ? 'Handed in' : saved === 'saving' ? 'Saving…' : saved === 'saved' ? 'Saved' : ''}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {(s.kind === 'fix' || s.kind === 'build') && <Button variant="ghost" disabled={locked || busy !== null || (runsLeft[s.id] ?? 0) === 0} onClick={() => void doRun()}>{busy === 'run' ? 'Running…' : 'Run'}</Button>}
        {!handed[s.id] && confirm !== 'stage' && <Button disabled={busy !== null} onClick={() => setConfirm('stage')}>Hand in</Button>}
        {(s.kind === 'fix' || s.kind === 'build') && !locked && <span className="text-sm text-muted">{runsLeft[s.id]} {runsLeft[s.id] === 1 ? 'run' : 'runs'} left</span>}
      </div>
      {confirm === 'stage' && !handed[s.id] && (
        <Card className="mt-4 border-ink">
          <p className="font-semibold">Hand in this step? You cannot change it after.</p>
          <div className="mt-3 flex gap-3"><Button disabled={busy !== null} onClick={() => void doSubmit()}>{busy === 'submit' ? 'Handing in…' : 'Yes, hand in'}</Button><Button variant="ghost" onClick={() => setConfirm(null)}>Keep working</Button></div>
        </Card>
      )}
      {error && <p role="alert" className="mt-4 font-semibold text-accent">{error}</p>}
      {run && !handed[s.id] && <RunResult run={run} />}
      {handed[s.id] && <p className="mt-5 rounded-2xl bg-leaf-soft px-4 py-3 font-semibold">Handed in. Your answer is saved and will be marked.</p>}

      <div className="mt-8 border-t border-line pt-6">
        {confirm !== 'finish'
          ? <Button className="w-full py-4 text-lg" disabled={busy !== null} onClick={() => setConfirm('finish')}>Finish</Button>
          : (
            <Card className="border-ink">
              <p className="font-semibold">{left0 > 0 ? `${left0} ${left0 === 1 ? 'step is' : 'steps are'} not handed in. They are marked from what you have saved.` : 'Finish and see your result?'} You cannot come back after.</p>
              <div className="mt-3 flex gap-3"><Button disabled={busy !== null} onClick={() => void finish()}>{busy === 'finish' ? 'Finishing…' : 'Yes, finish'}</Button><Button variant="ghost" onClick={() => setConfirm(null)}>Keep working</Button></div>
            </Card>
          )}
        <p className="mt-2 text-center text-sm text-muted">If time runs out, what you have saved is marked.</p>
      </div>
    </div>
  )
}

const input = 'w-full rounded-xl border border-line bg-white px-3 py-2 font-mono text-sm outline-none focus:border-ink read-only:bg-chip'

function Code({ text, marks }: { text: string; marks?: { on: Set<number>; toggle: (n: number) => void; locked: boolean } }) {
  return (
    <pre className="mt-4 overflow-x-auto rounded-2xl bg-ink py-3 font-mono text-[13px] leading-relaxed text-paper" aria-label="Code">
      {text.split('\n').map((line, i) => {
        const n = i + 1, picked = marks?.on.has(n)
        return marks
          ? <button key={n} type="button" disabled={marks.locked} aria-pressed={picked} onClick={() => marks.toggle(n)} className={`flex w-full text-left ${picked ? 'bg-accent/40' : 'hover:bg-white/10'}`}><span className="w-10 shrink-0 select-none pr-3 text-right opacity-60">{n}</span><span className="whitespace-pre">{line || ' '}</span></button>
          : <div key={n} className="flex"><span className="w-10 shrink-0 select-none pr-3 text-right opacity-60">{n}</span><span className="whitespace-pre">{line || ' '}</span></div>
      })}
    </pre>
  )
}

function ReadStage({ s, d, locked, onChange }: { s: Extract<Stage, { kind: 'read' }>; d: { answers: string[] }; locked: boolean; onChange: (d: Draft) => void }) {
  return (
    <div>
      <Code text={s.code} />
      <ul className="mt-4 space-y-3">
        {s.calls.map((args, i) => (
          <li key={i}>
            <label className="block text-sm font-bold">What does <span className="font-mono">{s.entry}({args.map(show).join(', ')})</span> give back?
              <input className={`${input} mt-1`} value={d.answers[i] ?? ''} readOnly={locked} spellCheck={false} autoCapitalize="off" onChange={(e) => onChange({ answers: d.answers.map((x, k) => (k === i ? e.target.value : x)) })} />
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-muted">Write it as it would look, for example 12, "abc", true, [1, 2] or {'{"a": 1}'}.</p>
    </div>
  )
}

function ReviewStage({ s, d, locked, onChange }: { s: Extract<Stage, { kind: 'review' }>; d: { lines: number[] }; locked: boolean; onChange: (d: Draft) => void }) {
  const on = new Set(d.lines)
  const toggle = (n: number) => onChange({ lines: on.has(n) ? d.lines.filter((x) => x !== n) : [...d.lines, n].sort((a, b) => a - b) })
  return (
    <div>
      <Code text={s.code} marks={{ on, toggle, locked }} />
      <p className="mt-2 text-sm text-muted">{d.lines.length === 0 ? 'Tap a line to mark it. Tap again to take it off.' : `Marked: line ${d.lines.join(', ')}. A wrong tap costs you, so only mark lines you are sure about.`}</p>
    </div>
  )
}

function TestStage({ s, d, locked, onChange }: { s: Extract<Stage, { kind: 'test' }>; d: { cases: { args: string; expected: string }[] }; locked: boolean; onChange: (d: Draft) => void }) {
  const set = (i: number, k: 'args' | 'expected', v: string) => onChange({ cases: d.cases.map((c, j) => (j === i ? { ...c, [k]: v } : c)) })
  return (
    <div>
      <Code text={s.code} />
      <p className="mt-4 text-sm font-bold">Your test cases for <span className="font-mono">{s.entry}</span></p>
      <p className="text-sm text-muted">Write the inputs, separated by commas, and the answer you expect. Use values like 12, "abc", true, [1, 2] or {'{"a": 1}'}. Up to {s.maxCases} cases.</p>
      <ul className="mt-3 space-y-3">
        {d.cases.map((c, i) => {
          const p = parseCase(c)
          return (
            <li key={i} className="rounded-2xl border border-line bg-white p-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-xs font-bold">Inputs<input className={`${input} mt-1`} value={c.args} readOnly={locked} spellCheck={false} onChange={(e) => set(i, 'args', e.target.value)} /></label>
                <label className="text-xs font-bold">Expected answer<input className={`${input} mt-1`} value={c.expected} readOnly={locked} spellCheck={false} onChange={(e) => set(i, 'expected', e.target.value)} /></label>
              </div>
              {p === 'bad' && <p className="mt-1 text-sm font-semibold text-accent">This case is not written as values, so it is not counted. Put text in quotes, like "abc".</p>}
            </li>
          )
        })}
      </ul>
      {!locked && d.cases.length < s.maxCases && <Button variant="ghost" className="mt-3" onClick={() => onChange({ cases: [...d.cases, { args: '', expected: '' }] })}>Add a case</Button>}
    </div>
  )
}

function RunResult({ run }: { run: CodeRun }) {
  const passed = run.checks.filter((c) => c.status === 'pass').length
  return (
    <section className="mt-5" aria-live="polite">
      <p className="font-bold">{run.message ? 'Your code has a problem' : `${passed} of ${run.checks.length} checks passed`}<span className="font-normal text-muted"> (the examples you can see)</span></p>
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

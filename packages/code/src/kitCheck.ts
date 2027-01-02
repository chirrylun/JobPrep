import { evaluate, runComponent, runJs } from './exec'
import { componentProblem } from './kitMark'
import { same } from './compare'
import { Kit, evidenceOf } from './kit'
import type { Stage } from './kit'
import { JsProblem } from './problem'

export type Finding = { stage?: string; message: string }
export type KitReport = {
  ok: boolean
  /** These stop a project being published. */
  problems: Finding[]
  /** These are worth a look but do not stop it. */
  warnings: Finding[]
  /** How many pieces of evidence there are for each skill. */
  skillUnits: Record<string, number>
  /** How long the model solution took on each fix or build stage, in milliseconds. */
  timings: Record<string, number>
}

const MIN_UNITS = 3
const exact = { tolerance: 0, unordered: false }
const lineCount = (code: string) => code.split('\n').length

/** Proves a project is sound before anyone sits it: the model solution passes, the starter does not, every planted bug can be caught. */
export async function checkKit(input: unknown): Promise<KitReport> {
  const problems: Finding[] = [], warnings: Finding[] = [], timings: Record<string, number> = {}
  const parsed = Kit.safeParse(input)
  if (!parsed.success) {
    for (const i of parsed.error.issues.slice(0, 12)) problems.push({ message: `${i.path.join(' › ') || 'project'}: ${i.message}` })
    return { ok: false, problems, warnings, skillUnits: {}, timings }
  }
  const kit = parsed.data
  const declared = new Set(kit.skills.map((s) => s.id))
  const ids = new Set<string>()
  const skillUnits: Record<string, number> = Object.fromEntries(kit.skills.map((s) => [s.id, 0]))

  for (const s of kit.stages) {
    if (ids.has(s.id)) problems.push({ stage: s.id, message: 'Two stages have the same id.' })
    if (!s.level) problems.push({ stage: s.id, message: 'Choose a level for this stage: entry, junior, mid or senior.' })
    ids.add(s.id)
    for (const e of evidenceOf(s)) {
      if (!declared.has(e.skill)) problems.push({ stage: s.id, message: `"${e.skill}" is not in the project's skill list.` })
      else skillUnits[e.skill]++
    }
    await checkStage(s, problems, warnings, timings)
  }
  for (const [k, n] of Object.entries(skillUnits)) {
    if (n === 0) problems.push({ message: `No stage checks "${k}".` })
    else if (n < MIN_UNITS) problems.push({ message: `"${k}" has only ${n} checks. It needs at least ${MIN_UNITS} to give a fair score.` })
  }
  return { ok: problems.length === 0, problems, warnings, skillUnits, timings }
}

async function checkStage(s: Stage, problems: Finding[], warnings: Finding[], timings: Record<string, number>) {
  const bad = (message: string) => problems.push({ stage: s.id, message })
  const warn = (message: string) => warnings.push({ stage: s.id, message })
  switch (s.kind) {
    case 'read': {
      const r = await evaluate(s.code, s.entry, s.items.map((i) => i.args), s.limits)
      r.forEach((x, i) => { if (x.kind !== 'ok') bad(`Item ${i + 1}: the code ${x.kind === 'timeout' ? 'took too long' : 'failed'} (${x.message}).`) })
      return
    }
    case 'review': {
      const n = lineCount(s.code)
      for (const l of s.badLines) if (l > n) bad(`Line ${l} does not exist. The code has ${n} lines.`)
      if (new Set(s.badLines).size !== s.badLines.length) bad('A line is listed twice.')
      if (s.badLines.length > n / 2) warn('More than half the lines are marked wrong. It may be too easy to guess.')
      return
    }
    case 'fix': case 'build': {
      const p = JsProblem.parse({ id: `kit_${s.id}`, language: 'javascript', title: s.title, prompt: s.prompt, starter: s.starter, entry: s.entry, tests: s.tests, limits: s.limits, compare: s.compare })
      const t0 = Date.now()
      const ref = await runJs(s.reference, p)
      timings[s.id] = Date.now() - t0
      if (ref.score < 100 || ref.message) {
        const fails = ref.checks.filter((c) => c.status !== 'pass').map((c) => c.index + 1)
        bad(ref.message ? `The model solution does not run: ${ref.message}` : `The model solution fails check${fails.length > 1 ? 's' : ''} ${fails.join(', ')}.`)
      }
      const start = await runJs(s.starter, p)
      if (start.score >= 100) bad('The starter already passes every check, so there is nothing to do.')
      else if (s.kind === 'build' && start.score > 40) warn(`The starter already passes ${start.score}% of the checks.`)
      if (s.kind === 'fix' && s.tests.filter((t) => !t.hidden).every((_, i) => start.checks[i]?.status === 'pass')) warn('The visible checks all pass on the broken starter, so the candidate cannot see the bug.')
      if (!s.tests.some((t) => t.hidden)) warn('There are no hidden checks, so hard-coding the visible answers would pass.')
      return
    }
    case 'component': {
      const p = componentProblem(s)
      const t0 = Date.now()
      const ref = await runComponent(s.reference, p)
      timings[s.id] = Date.now() - t0
      if (ref.score < 100 || ref.message) {
        const fails = ref.checks.filter((c) => c.status !== 'pass').map((c) => `${c.index + 1} (${c.status})`)
        bad(ref.message ? `The model solution does not run: ${ref.message}` : `The model solution fails check${fails.length > 1 ? 's' : ''} ${fails.join(', ')}.`)
      }
      const start = await runComponent(s.starter, p)
      if (start.score >= 100) bad('The starter already passes every check, so there is nothing to do.')
      for (const t of s.traps) {
        const r = await runComponent(t.code, p)
        if (r.score >= 100) bad(`The wrong version "${t.id}" passes every check, so the checks cannot tell it from a good one.`)
      }
      if (s.tests.some((t) => !t.hidden && !t.name)) warn('A visible check has no name, so the candidate cannot tell what it tests.')
      if (!s.tests.some((t) => t.hidden)) warn('There are no hidden checks, so making the visible ones pass would be enough.')
      return
    }
    case 'test': {
      const right = await evaluate(s.code, s.entry, s.bugs.map((b) => b.catchWith), s.limits)
      right.forEach((x, i) => { if (x.kind !== 'ok') bad(`Bug "${s.bugs[i].id}": the correct code fails on its example input (${x.message}).`) })
      for (const [i, b] of s.bugs.entries()) {
        const got = await evaluate(b.code, s.entry, [b.catchWith], s.limits)
        const r = right[i]
        if (r?.kind === 'ok' && got[0].kind === 'ok' && same(got[0].value, r.value, exact)) bad(`Bug "${b.id}" gives the right answer on its example input, so no test can catch it.`)
      }
      return
    }
  }
}

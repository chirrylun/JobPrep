import { draw } from './rng'
import type { Cond, Effect, Expr, Scenario } from './schema'

export type ThingState = { id: string; stats: Record<string, number> }

export type SimState = {
  seed: number
  /** How many decisions this run has. Worked out from the minutes the recruiter set. */
  total: number
  turn: number // decisions made so far
  draws: number // random numbers used so far
  world: Record<string, number>
  things: ThingState[]
  firedEvents: string[]
  /** What the player was told after their last decision, and what happens at the start of the next one. */
  messages: string[]
  /** Per-skill points collected from behaviours. */
  points: Record<string, number>
  done: boolean
}

export type PlayerAction = { actionId: string; thingId?: string }
export type LogEntry = PlayerAction & { seq: number }

type Ctx = { state: SimState; scenario: Scenario; self?: ThingState; chosenId?: string; actionId?: string }

const thingDef = (sc: Scenario, id: string) => sc.things.find((t) => t.id === id)!

function rand(ctx: Ctx): number {
  return draw(ctx.state.seed, ctx.state.draws++)
}

export function evalExpr(e: Expr, ctx: Ctx): number {
  if (typeof e === 'number') return e
  if ('ref' in e) {
    const r = e.ref
    if (r === 'turn') return ctx.state.turn
    if (r === 'turnsLeft') return ctx.state.total - ctx.state.turn
    const [scope, key] = r.split('.')
    if (scope === 'world') return ctx.state.world[key] ?? 0
    if (scope === 'self') {
      if (!ctx.self) return 0
      if (key === 'chosen') return ctx.self.id === ctx.chosenId ? 1 : 0
      return ctx.self.stats[key] ?? 0
    }
    return 0
  }
  if ('op' in e) {
    const v = e.args.map((a) => evalExpr(a, ctx))
    switch (e.op) {
      case 'add': return v.reduce((a, b) => a + b, 0)
      case 'sub': return v.slice(1).reduce((a, b) => a - b, v[0])
      case 'mul': return v.reduce((a, b) => a * b, 1)
      case 'div': return v.slice(1).reduce((a, b) => (b === 0 ? 0 : a / b), v[0])
      case 'min': return Math.min(...v)
      case 'max': return Math.max(...v)
    }
  }
  if ('sum' in e) {
    let t = 0
    for (const th of ctx.state.things) {
      const c2 = { ...ctx, self: th }
      if (!e.sum.where || evalCond(e.sum.where, c2)) t += th.stats[e.sum.stat] ?? 0
    }
    return t
  }
  if ('count' in e) {
    let n = 0
    for (const th of ctx.state.things) if (!e.count.where || evalCond(e.count.where, { ...ctx, self: th })) n++
    return n
  }
  if ('random' in e) return e.random[0] + rand(ctx) * (e.random[1] - e.random[0])
  if ('if' in e) return evalCond(e.if, ctx) ? evalExpr(e.then, ctx) : evalExpr(e.else, ctx)
  return 0
}

export function evalCond(c: Cond, ctx: Ctx): boolean {
  if ('cmp' in c) {
    const a = evalExpr(c.a, ctx)
    const b = evalExpr(c.b, ctx)
    switch (c.cmp) {
      case 'gt': return a > b
      case 'gte': return a >= b
      case 'lt': return a < b
      case 'lte': return a <= b
      case 'eq': return a === b
      case 'neq': return a !== b
    }
  }
  if ('all' in c) return c.all.every((x) => evalCond(x, ctx))
  if ('any' in c) return c.any.some((x) => evalCond(x, ctx))
  if ('not' in c) return !evalCond(c.not, ctx)
  if ('hasTag' in c) return !!ctx.self && thingDef(ctx.scenario, ctx.self.id).tags.includes(c.hasTag)
  if ('action' in c) return ctx.actionId === c.action
  return false
}

const round = (n: number) => Math.round(n * 1000) / 1000

function fmt(sc: Scenario, key: string, v: number): string {
  const def = sc.stats.find((s) => s.key === key)
  if (def?.format === 'money') {
    if (Math.abs(v) >= 1_000_000) return `₦${round(v / 1_000_000)}M`
    if (Math.abs(v) >= 1_000) return `₦${round(v / 1_000)}K`
    return `₦${Math.round(v)}`
  }
  if (def?.format === 'percent') return `${Math.round(v * 100)}%`
  return String(Math.round(v * 10) / 10)
}

function say(text: string, ctx: Ctx): string {
  // The name is not a stat, so it is filled in first. Otherwise the general pattern below turns it into "0".
  const named = text.replace(/\{self\.name\}/g, ctx.self ? thingDef(ctx.scenario, ctx.self.id).name : '')
  return named.replace(/\{(self|world)\.([a-zA-Z0-9]+)\}/g, (_m, scope: string, key: string) => {
    if (scope === 'world') return fmt(ctx.scenario, key, ctx.state.world[key] ?? 0)
    if (!ctx.self) return ''
    return fmt(ctx.scenario, key, ctx.self.stats[key] ?? 0)
  })
}

type On = 'self' | 'world' | 'all' | 'others' | { tag: string } | undefined

function targets(on: On, ctx: Ctx): ThingState[] {
  const o = on ?? 'self'
  if (o === 'self') return ctx.self ? [ctx.self] : []
  if (o === 'all') return ctx.state.things
  if (o === 'others') return ctx.state.things.filter((t) => t.id !== ctx.self?.id)
  if (typeof o === 'object') return ctx.state.things.filter((t) => thingDef(ctx.scenario, t.id).tags.includes(o.tag))
  return []
}

export function applyEffects(effects: Effect[], ctx: Ctx, out: string[]): void {
  for (const ef of effects) {
    if ('say' in ef) {
      out.push(say(ef.say, ctx))
    } else if ('chance' in ef) {
      const p = evalExpr(ef.chance, ctx)
      const branch = rand(ctx) < p ? ef.then : ef.else ?? []
      applyEffects(branch, ctx, out)
    } else {
      const apply = (cur: number, v: number) => {
        let n = ef.do === 'set' ? v : ef.do === 'add' ? cur + v : cur * v
        if (ef.min !== undefined) n = Math.max(ef.min, n)
        if (ef.max !== undefined) n = Math.min(ef.max, n)
        return round(n)
      }
      if (ef.on === 'world') {
        ctx.state.world[ef.stat] = apply(ctx.state.world[ef.stat] ?? 0, evalExpr(ef.value, ctx))
      } else {
        for (const t of targets(ef.on, ctx)) {
          // The value is worked out per thing, so "its own value times 0.9" does what it says.
          const v = evalExpr(ef.value, { ...ctx, self: t })
          t.stats[ef.stat] = apply(t.stats[ef.stat] ?? 0, v)
        }
      }
    }
  }
}

function pickValue(r: number, v: number | { min: number; max: number; step?: number }): number {
  if (typeof v === 'number') return v
  const raw = v.min + r * (v.max - v.min)
  if (!v.step) return round(raw)
  return Math.min(v.max, Math.max(v.min, v.min + Math.round((raw - v.min) / v.step) * v.step))
}

/** The turns an event may happen on, from its window as a share of the run. */
function windowTurns(total: number, during?: { from: number; to: number }): [number, number] {
  if (!during) return [0, total - 1]
  const first = Math.ceil(during.from * total - 1e-9)
  const last = Math.max(first, Math.ceil(during.to * total - 1e-9) - 1)
  return [Math.min(first, total - 1), Math.min(last, total - 1)]
}

/** Start of a turn: events that are due happen now. */
function runEvents(sc: Scenario, state: SimState): void {
  const out: string[] = []
  for (const ev of sc.events) {
    if (state.firedEvents.includes(ev.id)) continue
    const [first, last] = windowTurns(state.total, ev.during)
    if (state.turn < first || state.turn > last) continue
    let self: ThingState | undefined
    const target = ev.target
    if (typeof target === 'object' && 'thing' in target) self = state.things.find((t) => t.id === target.thing)
    else if (typeof target === 'object' && 'tag' in target) {
      const tag = target.tag
      const pool = state.things.filter((t) => thingDef(sc, t.id).tags.includes(tag))
      if (pool.length) self = pool[Math.floor(draw(state.seed, state.draws++) * pool.length)]
    } else if (target === 'random') {
      self = state.things[Math.floor(draw(state.seed, state.draws++) * state.things.length)]
    }
    const ctx: Ctx = { state, scenario: sc, self }
    if (ev.when && !evalCond(ev.when, ctx)) continue
    // Spread the chance over the window so the event lands somewhere inside it, once.
    // A sure event (chance 1) is guaranteed by the last turn of its window.
    const remaining = last - state.turn + 1
    const roll = draw(state.seed, state.draws++)
    const hit = ev.chance >= 1 ? roll < 1 / remaining : roll < ev.chance / remaining
    if (!hit) continue
    state.firedEvents.push(ev.id)
    if (ev.text) out.push(say(ev.text, ctx))
    applyEffects(ev.effects, ctx, out)
  }
  state.messages.push(...out)
}

/** How many decisions a run of this many minutes has: the pace sets it, within the scenario's own limits. */
export function decisionsFor(sc: Scenario, minutes: number): number {
  const L = sc.length
  return Math.min(L.max, Math.max(L.min, Math.round((minutes * 60) / L.secondsPerDecision)))
}

/** The shortest and longest test, in whole minutes, this scenario makes sense for. */
export function minutesRange(sc: Scenario): { min: number; max: number } {
  const L = sc.length
  return { min: Math.ceil((L.min * L.secondsPerDecision) / 60), max: Math.ceil((L.max * L.secondsPerDecision) / 60) }
}

/** Starts a run. `total` is the number of decisions; it defaults to the scenario's reference length. */
export function start(sc: Scenario, seed: number, total = sc.length.reference): SimState {
  const len = Math.min(sc.length.max, Math.max(sc.length.min, Math.round(total)))
  const state: SimState = { seed: seed >>> 0, total: len, turn: 0, draws: 0, world: {}, things: [], firedEvents: [], messages: [], points: {}, done: false }
  for (const [k, v] of Object.entries(sc.world)) state.world[k] = pickValue(draw(state.seed, state.draws++), v)
  for (const t of sc.things) {
    const stats: Record<string, number> = {}
    for (const [k, v] of Object.entries(t.stats)) stats[k] = pickValue(draw(state.seed, state.draws++), v)
    state.things.push({ id: t.id, stats })
  }
  for (const s of sc.scoring.skills) state.points[s.id] = 0
  runEvents(sc, state)
  if (legalOptions(sc, state).length === 0) state.done = true
  return state
}

export type Option = { actionId: string; thingId?: string }

/** Every decision the player could make right now. */
export function legalOptions(sc: Scenario, state: SimState): Option[] {
  if (state.done) return []
  const opts: Option[] = []
  for (const a of sc.actions) {
    if (a.applies === 'world') {
      if (!a.when || evalCond(a.when, { state, scenario: sc, actionId: a.id })) opts.push({ actionId: a.id })
    } else {
      for (const t of state.things) {
        if (!a.when || evalCond(a.when, { state, scenario: sc, self: t, chosenId: t.id, actionId: a.id })) opts.push({ actionId: a.id, thingId: t.id })
      }
    }
  }
  return opts
}

export class IllegalAction extends Error {}

/** Applies one decision. Returns the new state; the old one is left untouched. */
export function act(sc: Scenario, prev: SimState, a: PlayerAction): SimState {
  if (prev.done) throw new IllegalAction('The test is already finished.')
  const action = sc.actions.find((x) => x.id === a.actionId)
  if (!action) throw new IllegalAction('Unknown action.')
  if (!legalOptions(sc, prev).some((o) => o.actionId === a.actionId && o.thingId === a.thingId)) throw new IllegalAction('That choice is not available right now.')

  const state: SimState = structuredClone(prev)
  state.messages = []
  const self = a.thingId ? state.things.find((t) => t.id === a.thingId) : undefined
  const ctx: Ctx = { state, scenario: sc, self, chosenId: a.thingId, actionId: a.actionId }

  // Behaviour points are judged on the state before the decision.
  for (const b of sc.scoring.behaviours) {
    if (evalCond(b.when, { state: prev, scenario: sc, self: a.thingId ? prev.things.find((t) => t.id === a.thingId) : undefined, chosenId: a.thingId, actionId: a.actionId })) {
      state.points[b.skill] = round((state.points[b.skill] ?? 0) + b.points)
    }
  }

  applyEffects(action.effects, ctx, state.messages)
  for (const rule of sc.rules) {
    for (const t of state.things) {
      const c2: Ctx = { ...ctx, self: t }
      if (!rule.when || evalCond(rule.when, c2)) applyEffects(rule.effects, c2, [])
    }
  }
  state.turn += 1
  if (state.turn >= state.total) state.done = true
  else {
    runEvents(sc, state)
    // Nothing left to do (for example everything is solved): the run ends here rather than stalling.
    if (legalOptions(sc, state).length === 0) state.done = true
  }
  return state
}

/** Rebuilds a finished or half-finished attempt from its seed and its action log. */
export function replay(sc: Scenario, seed: number, log: PlayerAction[], total?: number): SimState {
  let s = start(sc, seed, total)
  for (const a of log) s = act(sc, s, a)
  return s
}

export type PlayerView = {
  title: string
  brief: string
  done: boolean
  progress: { turn: number; of: number; stage?: { label: string; index: number; of: number } }
  messages: string[]
  things: { id: string; name: string; note?: string; stats: { label: string; value: string }[]; actions: string[] }[]
  actions: { id: string; label: string; hint?: string; applies: 'thing' | 'world' }[]
  worldStats: { label: string; value: string }[]
}

/** What the browser is allowed to see. Hidden stats, rules, events still to come and scoring never leave the server. */
export function view(sc: Scenario, state: SimState): PlayerView {
  const opts = legalOptions(sc, state)
  const visible = (scope: 'thing' | 'world') => sc.stats.filter((s) => s.scope === scope && s.visible)
  const parts = sc.length.stages ? Math.min(sc.length.stages.parts, state.total) : 0
  const shown = Math.min(state.turn, state.total - 1)
  return {
    title: sc.title,
    brief: sc.brief,
    done: state.done,
    progress: {
      turn: state.turn,
      of: state.total,
      ...(parts ? { stage: { label: sc.length.stages!.label, index: Math.floor((shown * parts) / state.total) + 1, of: parts } } : {}),
    },
    messages: state.messages,
    things: state.things.map((t) => {
      const def = thingDef(sc, t.id)
      return {
        id: t.id,
        name: def.name,
        note: def.note,
        stats: visible('thing').map((s) => ({ label: s.label, value: fmt(sc, s.key, t.stats[s.key] ?? 0) })),
        actions: opts.filter((o) => o.thingId === t.id).map((o) => o.actionId),
      }
    }),
    actions: sc.actions
      .filter((a) => opts.some((o) => o.actionId === a.id))
      .map((a) => ({ id: a.id, label: a.label, hint: a.hint, applies: a.applies })),
    worldStats: visible('world').map((s) => ({ label: s.label, value: fmt(sc, s.key, state.world[s.key] ?? 0) })),
  }
}

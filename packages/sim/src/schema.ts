import { z } from 'zod'

// A scenario is plain data. It can only use the small set of building blocks below,
// so there is no code to run and nothing a scenario author can use to break the server.

export type Expr =
  | number
  | { ref: string } // 'turn', 'turnsLeft', 'world.cash', 'self.value', 'self.chosen'
  | { op: 'add' | 'sub' | 'mul' | 'div' | 'min' | 'max'; args: Expr[] }
  | { sum: { stat: string; where?: Cond } }
  | { count: { where?: Cond } }
  | { random: [number, number] }
  | { if: Cond; then: Expr; else: Expr }

export type Cond =
  | { cmp: 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq'; a: Expr; b: Expr }
  | { all: Cond[] }
  | { any: Cond[] }
  | { not: Cond }
  | { hasTag: string }
  | { action: string } // only meaningful inside behaviours

export type Effect =
  | { do: 'set' | 'add' | 'mul'; stat: string; on?: 'self' | 'world' | 'all' | 'others' | { tag: string }; value: Expr; min?: number; max?: number }
  | { chance: Expr; then: Effect[]; else?: Effect[] }
  | { say: string }

const MAX_DEPTH = 8

const expr: z.ZodType<Expr> = z.lazy(() =>
  z.union([
    z.number().finite(),
    z.strictObject({ ref: z.string().min(1).max(60) }),
    z.strictObject({ op: z.enum(['add', 'sub', 'mul', 'div', 'min', 'max']), args: z.array(expr).min(1).max(6) }),
    z.strictObject({ sum: z.strictObject({ stat: z.string().min(1).max(40), where: cond.optional() }) }),
    z.strictObject({ count: z.strictObject({ where: cond.optional() }) }),
    z.strictObject({ random: z.tuple([z.number().finite(), z.number().finite()]) }),
    z.strictObject({ if: cond, then: expr, else: expr }),
  ]),
)

const cond: z.ZodType<Cond> = z.lazy(() =>
  z.union([
    z.strictObject({ cmp: z.enum(['gt', 'gte', 'lt', 'lte', 'eq', 'neq']), a: expr, b: expr }),
    z.strictObject({ all: z.array(cond).min(1).max(6) }),
    z.strictObject({ any: z.array(cond).min(1).max(6) }),
    z.strictObject({ not: cond }),
    z.strictObject({ hasTag: z.string().min(1).max(40) }),
    z.strictObject({ action: z.string().min(1).max(40) }),
  ]),
)

const effect: z.ZodType<Effect> = z.lazy(() =>
  z.union([
    z.strictObject({
      do: z.enum(['set', 'add', 'mul']),
      stat: z.string().min(1).max(40),
      on: z.union([z.enum(['self', 'world', 'all', 'others']), z.strictObject({ tag: z.string().min(1).max(40) })]).optional(),
      value: expr,
      min: z.number().finite().optional(),
      max: z.number().finite().optional(),
    }),
    z.strictObject({ chance: expr, then: z.array(effect).max(12), else: z.array(effect).max(12).optional() }),
    z.strictObject({ say: z.string().min(1).max(200) }),
  ]),
)

const id = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'lowercase letters, digits and underscores')
const text = (max: number) => z.string().min(1).max(max)
const range = z.union([z.number().finite(), z.strictObject({ min: z.number().finite(), max: z.number().finite(), step: z.number().positive().optional() })])
const statMap = z.record(z.string().min(1).max(40), range)

export const scenarioSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id,
  version: z.number().int().min(1),
  title: text(80),
  /** Plain-words intro shown once before the first decision. */
  brief: text(600),
  /**
   * How long a run is. The recruiter sets the minutes for the whole test, and the number of decisions follows
   * from the pace: minutes x 60 / secondsPerDecision, kept between min and max.
   */
  length: z.strictObject({
    secondsPerDecision: z.number().int().min(10).max(300),
    min: z.number().int().min(1).max(60),
    max: z.number().int().min(1).max(60),
    /** The number of decisions the score ranges were calibrated at. Other lengths scale from it. */
    reference: z.number().int().min(1).max(60),
    /** Group decisions into stages like "Day 2 of 3". */
    stages: z.strictObject({ parts: z.number().int().min(1).max(10), label: text(20) }).optional(),
  }),
  stats: z
    .array(
      z.strictObject({
        key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/),
        label: text(40),
        scope: z.enum(['thing', 'world']),
        format: z.enum(['money', 'number', 'percent', 'text']).default('number'),
        /** Visible stats are sent to the browser. Hidden ones stay on the server. */
        visible: z.boolean().default(false),
      }),
    )
    .max(30),
  world: statMap.default({}),
  things: z
    .array(
      z.strictObject({
        id,
        name: text(60),
        note: text(160).optional(),
        tags: z.array(id).max(8).default([]),
        stats: statMap,
      }),
    )
    .min(1)
    .max(20),
  actions: z
    .array(
      z.strictObject({
        id,
        label: text(40),
        hint: text(100).optional(),
        /** 'thing' actions are done to one thing. 'world' actions need no target. */
        applies: z.enum(['thing', 'world']),
        when: cond.optional(),
        effects: z.array(effect).max(16),
      }),
    )
    .min(2)
    .max(12),
  events: z
    .array(
      z.strictObject({
        id,
        /** When it can happen, as a share of the run: {from: 0.3, to: 0.7} is the middle 40%. Scales with the length. */
        during: z.strictObject({ from: z.number().min(0).max(1), to: z.number().min(0).max(1) }).optional(),
        chance: z.number().min(0).max(1).default(1),
        when: cond.optional(),
        /** Which thing the event is about. 'none' = world only. */
        target: z.union([z.enum(['none', 'random']), z.strictObject({ thing: id }), z.strictObject({ tag: id })]).default('none'),
        text: text(200).optional(),
        effects: z.array(effect).max(12).default([]),
      }),
    )
    .max(12)
    .default([]),
  /** Passive changes after every decision, applied to each thing in turn (e.g. quiet customers go cold). */
  rules: z
    .array(z.strictObject({ id, when: cond.optional(), effects: z.array(effect).min(1).max(8) }))
    .max(8)
    .default([]),
  scoring: z.strictObject({
    /** Floors and ceilings are for the reference length. A longer or shorter run scales them in proportion. */
    scaleWithLength: z.boolean().default(true),
    /** Share of the final score that comes from results. The rest comes from how the player played. */
    outcomeWeight: z.number().min(0).max(1).default(0.6),
    outcomes: z
      .array(
        z.strictObject({
          id,
          label: text(40),
          value: expr,
          weight: z.number().positive().default(1),
          floor: z.number().finite().default(0),
          ceiling: z.number().finite().default(1),
        }),
      )
      .min(1)
      .max(8),
    skills: z
      .array(z.strictObject({ id, label: text(40), weight: z.number().positive().default(1), floor: z.number().finite().default(0), ceiling: z.number().finite().default(1) }))
      .max(8)
      .default([]),
    behaviours: z
      .array(
        z.strictObject({
          skill: id,
          /** Judged at the moment of the decision, on the state before it. */
          when: cond,
          points: z.number().finite(),
        }),
      )
      .max(40)
      .default([]),
    bands: z
      .array(z.strictObject({ min: z.number().min(0).max(100), label: text(20) }))
      .min(1)
      .default([
        { min: 75, label: 'Strong' },
        { min: 55, label: 'Consider' },
        { min: 0, label: 'Reserve' },
      ]),
    /** Text for the seeker's one-line summary. Falls back to the skill label. */
    strongestText: text(60).default('Strongest: {skill}'),
    weakestText: text(60).default('To improve: {skill}'),
  }),
})

export type Scenario = z.infer<typeof scenarioSchema>
export type ScenarioInput = z.input<typeof scenarioSchema>

function depth(x: unknown, d = 0): number {
  if (d > MAX_DEPTH * 4) return d
  if (Array.isArray(x)) return Math.max(d, ...x.map((v) => depth(v, d + 1)))
  if (x && typeof x === 'object') return Math.max(d, ...Object.values(x).map((v) => depth(v, d + 1)))
  return d
}

/** Everything the format cannot say by shape alone: names that must exist, and sizes. */
export function validateScenario(raw: unknown): { ok: true; scenario: Scenario } | { ok: false; errors: string[] } {
  const parsed = scenarioSchema.safeParse(raw)
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join('.') || '(scenario)'}: ${i.message}`) }
  }
  const s = parsed.data
  const errors: string[] = []
  if (depth(raw) > MAX_DEPTH * 4) errors.push('The scenario is nested too deeply.')

  const thingStats = new Set(s.stats.filter((x) => x.scope === 'thing').map((x) => x.key))
  const worldStats = new Set(s.stats.filter((x) => x.scope === 'world').map((x) => x.key))
  const dupe = (arr: string[], what: string) => {
    const seen = new Set<string>()
    for (const a of arr) {
      if (seen.has(a)) errors.push(`Duplicate ${what} "${a}".`)
      seen.add(a)
    }
  }
  dupe(s.stats.map((x) => x.key), 'stat')
  dupe(s.things.map((x) => x.id), 'thing')
  dupe(s.actions.map((x) => x.id), 'action')
  dupe(s.events.map((x) => x.id), 'event')
  dupe(s.scoring.skills.map((x) => x.id), 'skill')

  for (const t of s.things) {
    for (const k of Object.keys(t.stats)) if (!thingStats.has(k)) errors.push(`Thing "${t.id}" has stat "${k}" that is not declared as a thing stat.`)
    for (const k of thingStats) if (!(k in t.stats)) errors.push(`Thing "${t.id}" is missing stat "${k}".`)
  }
  for (const k of Object.keys(s.world)) if (!worldStats.has(k)) errors.push(`World stat "${k}" is not declared.`)
  for (const k of worldStats) if (!(k in s.world)) errors.push(`World stat "${k}" has no starting value.`)

  const checkRef = (ref: string, where: string) => {
    if (ref === 'turn' || ref === 'turnsLeft') return
    const [scope, key] = ref.split('.')
    if (scope === 'world' && worldStats.has(key)) return
    if (scope === 'self' && (thingStats.has(key) || key === 'chosen')) return
    errors.push(`${where}: unknown reference "${ref}".`)
  }
  const walk = (x: unknown, where: string) => {
    if (Array.isArray(x)) return x.forEach((v) => walk(v, where))
    if (!x || typeof x !== 'object') return
    const o = x as Record<string, unknown>
    if (typeof o.ref === 'string') checkRef(o.ref, where)
    if (typeof o.stat === 'string' && 'do' in o) {
      const on = (o.on ?? 'self') as unknown
      const isWorld = on === 'world'
      if (isWorld && !worldStats.has(o.stat)) errors.push(`${where}: "${o.stat}" is not a world stat.`)
      if (!isWorld && !thingStats.has(o.stat)) errors.push(`${where}: "${o.stat}" is not a thing stat.`)
    }
    if (o.sum && typeof (o.sum as { stat?: string }).stat === 'string' && !thingStats.has((o.sum as { stat: string }).stat)) {
      errors.push(`${where}: sum of unknown thing stat "${(o.sum as { stat: string }).stat}".`)
    }
    Object.values(o).forEach((v) => walk(v, where))
  }
  s.actions.forEach((a) => walk(a, `action ${a.id}`))
  s.events.forEach((e) => walk(e, `event ${e.id}`))
  s.rules.forEach((r) => walk(r, `rule ${r.id}`))
  s.scoring.outcomes.forEach((o) => walk(o.value, `outcome ${o.id}`))
  s.scoring.behaviours.forEach((b) => walk(b.when, `behaviour for ${b.skill}`))

  const skillIds = new Set(s.scoring.skills.map((x) => x.id))
  for (const b of s.scoring.behaviours) if (!skillIds.has(b.skill)) errors.push(`A behaviour points at unknown skill "${b.skill}".`)
  const thingIds = new Set(s.things.map((t) => t.id))
  for (const e of s.events) {
    if (typeof e.target === 'object' && 'thing' in e.target && !thingIds.has(e.target.thing)) errors.push(`Event "${e.id}" is about unknown thing "${e.target.thing}".`)
    if (e.during && e.during.to <= e.during.from) errors.push(`Event "${e.id}" ends before it starts.`)
  }
  for (const o of s.scoring.outcomes) if (o.ceiling === o.floor) errors.push(`Outcome "${o.id}" has the same floor and ceiling.`)
  const L = s.length
  if (L.min > L.max) errors.push('The shortest run is longer than the longest run.')
  if (L.reference < L.min || L.reference > L.max) errors.push('The reference length must be between the shortest and longest run.')
  if (L.stages && L.stages.parts > L.min) errors.push('There are more stages than decisions in the shortest run.')
  if (s.scoring.bands.every((b) => b.min > 0)) errors.push('Bands need one that starts at 0.')

  return errors.length ? { ok: false, errors } : { ok: true, scenario: s }
}

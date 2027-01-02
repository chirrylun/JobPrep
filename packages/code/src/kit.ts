import { z } from 'zod'

/**
 * A project for one role: a few stages, each marked by fixed checks. Every check or answer carries one skill,
 * so the skills a recruiter picks decide which stages appear and what counts. No judgement, no AI: only answers and hidden checks.
 */
const id = z.string().regex(/^[a-z0-9_]{2,40}$/)
const Skill = z.string().regex(/^[a-z0-9_]{2,40}$/)
const Limits = z.object({ timeMs: z.number().int().min(50).max(5000).default(1000), memoryMb: z.number().int().min(4).max(128).default(32) }).default({ timeMs: 1000, memoryMb: 32 })
const Json = z.json()

export const STAGE_LEVELS = ['entry', 'junior', 'mid', 'senior'] as const
const Common = {
  id, title: z.string().min(3).max(100), intro: z.string().max(1500).default(''),
  /** Time for this stage. Left out, it is estimated from the kind of stage. */
  minutes: z.number().int().min(2).max(60).optional(),
  /** Stages with the same slot test the same thing in different words, so a test uses only one of them. */
  slot: id.optional(),
  /** How hard the stage is. A role at this level gets stages of this level first, then the next one up or down. */
  level: z.enum(STAGE_LEVELS).optional(),
}

/** Show some code and ask what a call returns. The answer is worked out by running the code, never typed in by an author. */
export const ReadStage = z.object({
  ...Common, kind: z.literal('read'),
  code: z.string().min(10).max(4000), entry: z.string().regex(/^[A-Za-z_$][\w$]*$/),
  items: z.array(z.object({ args: z.array(Json), skill: Skill, weight: z.number().positive().max(10).default(1) })).min(1).max(8),
  limits: Limits,
})

/** Show some code with a few wrong lines. The candidate taps the wrong ones. */
export const ReviewStage = z.object({
  ...Common, kind: z.literal('review'),
  code: z.string().min(10).max(4000), skill: Skill,
  prompt: z.string().max(600).default('Tap the lines that have a bug.'),
  /** 1-based line numbers. */
  badLines: z.array(z.number().int().min(1).max(200)).min(1).max(6),
})

const Check = z.object({
  name: z.string().max(80).optional(), args: z.array(Json), expected: Json,
  skill: Skill, hidden: z.boolean().default(false), weight: z.number().positive().max(10).default(1),
})
const Work = {
  ...Common,
  prompt: z.string().min(10).max(3000),
  entry: z.string().regex(/^[A-Za-z_$][\w$]*$/),
  /** What the candidate starts with: broken code for a fix, a signature for a build. */
  starter: z.string().max(4000),
  /** A correct solution. Used only to check the project itself. */
  reference: z.string().min(10).max(4000),
  tests: z.array(Check).min(1).max(40),
  limits: Limits,
  compare: z.object({ tolerance: z.number().min(0).max(1).default(0), unordered: z.boolean().default(false) }).default({ tolerance: 0, unordered: false }),
}
export const FixStage = z.object({ ...Work, kind: z.literal('fix') })
export const BuildStage = z.object({ ...Work, kind: z.literal('build') })

/** Give working code and ask for test cases. The cases are run against the right version and several planted-bug versions. */
export const TestStage = z.object({
  ...Common, kind: z.literal('test'),
  prompt: z.string().max(1500).default('Write test cases for this function. Each case is the input and the answer you expect.'),
  code: z.string().min(10).max(4000), entry: z.string().regex(/^[A-Za-z_$][\w$]*$/), skill: Skill,
  /** Wrong versions of the function. `catchWith` is one input that shows the bug, so the project can prove each bug can be caught. */
  bugs: z.array(z.object({ id, code: z.string().min(10).max(4000), catchWith: z.array(Json) })).min(2).max(8),
  maxCases: z.number().int().min(3).max(20).default(10),
  limits: Limits,
})

/** The steps a component check may use, and the questions it may ask. The harness that runs them is `component/harness.js`. */
export const STEP_KEYS = ['render', 'rerender', 'unmount', 'click', 'type', 'set', 'select', 'press', 'tab', 'focus', 'submit', 'wait', 'mark', 'nothing', 'q'] as const
export const QUESTIONS = ['text', 'count', 'names', 'texts', 'prop', 'value', 'role', 'name', 'focused', 'calls', 'fetches', 'renders', 'timers', 'storage', 'title'] as const
const Step = z.record(z.string(), Json).refine((st) => {
  const acts = STEP_KEYS.filter((k) => k in st)
  if (acts.length !== 1) return false
  if (acts[0] !== 'q') return !('is' in st || 'atMost' in st || 'atLeast' in st)
  return (QUESTIONS as readonly string[]).includes(String(st.q)) && ['is', 'atMost', 'atLeast'].some((k) => k in st)
}, 'A step needs exactly one action, or one question with an expected answer (is, atMost or atLeast).')
const ComponentCheck = z.object({
  /** Shown to the candidate when the check is visible, so say what should happen in plain words. */
  name: z.string().max(100).optional(),
  skill: Skill, hidden: z.boolean().default(false), weight: z.number().positive().max(10).default(1),
  /** What the component starts with. A string like "$spy:onSave" becomes a function that records its calls. */
  props: z.record(z.string(), Json).optional(),
  /** Answers the fake network gives, in order for the same address and method. */
  net: z.array(z.object({ url: z.string().max(300), method: z.string().max(8).optional(), json: Json.optional(), status: z.number().int().min(100).max(599).optional(), delay: z.number().int().min(0).max(60_000).optional(), fail: z.boolean().optional() })).max(12).optional(),
  storage: z.record(z.string(), z.string()).optional(),
  steps: z.array(Step).min(1).max(60),
}).refine((c) => c.steps.some((st) => 'q' in st), 'A check must ask at least one question.')

/** A real React component, run without a browser. Checks are plain data: steps like click, type and wait, and questions about what is on the screen. */
export const ComponentStage = z.object({
  ...Common, kind: z.literal('component'),
  prompt: z.string().min(10).max(3000),
  /** The name of the component the candidate must export. */
  entry: z.string().regex(/^[A-Za-z_$][\w$]*$/).default('App'),
  starter: z.string().max(6000), reference: z.string().min(10).max(6000),
  /** Plausible wrong versions. Each one must fail at least one check, which proves the checks can tell good from bad. */
  traps: z.array(z.object({ id, code: z.string().min(10).max(6000) })).max(6).default([]),
  tests: z.array(ComponentCheck).min(1).max(30),
  limits: Limits,
})

export const Stage = z.discriminatedUnion('kind', [ReadStage, ReviewStage, FixStage, BuildStage, TestStage, ComponentStage])
export const Kit = z.object({
  schemaVersion: z.literal(1),
  id, title: z.string().min(3).max(100),
  /** The role this project is for, such as "backend". */
  track: z.string().regex(/^[a-z0-9-]{2,40}$/),
  skills: z.array(z.object({ id: Skill, label: z.string().min(2).max(60) })).min(2).max(12),
  stages: z.array(Stage).min(1).max(10),
})
export type Kit = z.infer<typeof Kit>
export type Stage = z.infer<typeof Stage>

/** Every piece of evidence in a stage: what skill it is for and how much it counts. */
export function evidenceOf(s: Stage): { skill: string; weight: number }[] {
  switch (s.kind) {
    case 'read': return s.items.map((i) => ({ skill: i.skill, weight: i.weight }))
    case 'review': return [{ skill: s.skill, weight: 1 }]
    case 'fix': case 'build': case 'component': return s.tests.map((t) => ({ skill: t.skill, weight: t.weight }))
    case 'test': return s.bugs.map(() => ({ skill: s.skill, weight: 1 }))
  }
}
export const stageSkills = (s: Stage) => [...new Set(evidenceOf(s).map((e) => e.skill))]

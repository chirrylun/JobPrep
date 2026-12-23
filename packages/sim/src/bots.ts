import { act, evalExpr, legalOptions, start, type Option, type SimState } from './engine'
import { draw } from './rng'
import { scoreState } from './score'
import type { Scenario } from './schema'

// Bots play a scenario so we can check it before real candidates see it:
// a random player should score low, a careful one high, and no single repeated trick should win.

export type Bot = (sc: Scenario, state: SimState, rng: () => number) => Option

const rngFor = (seed: number) => {
  let n = 0
  return () => draw(seed ^ 0x5bd1e995, n++)
}
const pick = <T,>(xs: T[], rng: () => number) => xs[Math.floor(rng() * xs.length)]

export const randomBot: Bot = (sc, st, rng) => pick(legalOptions(sc, st), rng)

/** Raw outcome total (before 0-100 scaling), so bots can compare states. */
function value(sc: Scenario, st: SimState): number {
  const r = scoreState(sc, st)
  return r.overall
}

export function playout(sc: Scenario, from: SimState, bot: Bot, rng: () => number): SimState {
  let s = from
  while (!s.done) {
    const o = bot(sc, s, rng)
    s = act(sc, s, o)
  }
  return s
}

/** Looks one decision ahead and takes the best immediate gain. */
export const greedyBot: Bot = (sc, st, rng) => {
  const opts = legalOptions(sc, st)
  let best = opts[0]
  let bestV = -Infinity
  for (const o of opts) {
    const probe = playout(sc, act(sc, st, o), randomBot, rngFor(Math.floor(rng() * 1e9)))
    const v = value(sc, probe) + rng() * 1e-6
    if (v > bestV) { bestV = v; best = o }
  }
  return best
}

/** Tries every option a few times to the end of the week and picks the one that does best on average. */
export function makeStrongBot(rollouts = 12): Bot {
  return (sc, st, rng) => {
    const opts = legalOptions(sc, st)
    let best = opts[0]
    let bestV = -Infinity
    for (const o of opts) {
      let total = 0
      for (let i = 0; i < rollouts; i++) {
        total += value(sc, playout(sc, act(sc, st, o), randomBot, rngFor(Math.floor(rng() * 1e9))))
      }
      const v = total / rollouts + rng() * 1e-6
      if (v > bestV) { bestV = v; best = o }
    }
    return best
  }
}

/** Always uses the same action (on the first thing that allows it). The "one trick" player. */
export const spamBot = (actionId: string): Bot => (sc, st, rng) => {
  const opts = legalOptions(sc, st)
  return opts.find((o) => o.actionId === actionId) ?? pick(opts, rng)
}

export function playGame(sc: Scenario, seed: number, bot: Bot, total = sc.length.reference) {
  const rng = rngFor(seed)
  const end = playout(sc, start(sc, seed, total), bot, rng)
  return { state: end, result: scoreState(sc, end) }
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1)
const sd = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))) }

export type Check = {
  random: number
  greedy: number
  strong: number
  bestTrick: { action: string; score: number }
  spread: number
  warnings: string[]
}

/** Runs the bots over many seeds and says whether the scenario separates good play from bad. */
export function checkScenario(sc: Scenario, opts: { seeds?: number; rollouts?: number; total?: number; strongSeeds?: number } = {}): Check {
  const seeds = Array.from({ length: opts.seeds ?? 20 }, (_, i) => 1000 + i)
  const strongBot = makeStrongBot(opts.rollouts ?? 8)
  const avg = (bot: Bot) => seeds.map((s) => playGame(sc, s, bot, opts.total).result.overall)
  const random = avg(randomBot)
  const greedy = avg(greedyBot)
  // The careful bot is by far the slowest, so it can be run on fewer games than the others.
  const strong = seeds.slice(0, opts.strongSeeds ?? seeds.length).map((s) => playGame(sc, s, strongBot, opts.total).result.overall)
  const tricks = sc.actions.map((a) => ({ action: a.id, score: mean(avg(spamBot(a.id))) }))
  const bestTrick = tricks.sort((a, b) => b.score - a.score)[0]
  const warnings: string[] = []
  const r = mean(random), g = mean(greedy), s = mean(strong)
  if (s - r < 20) warnings.push(`Careful play only beats random play by ${Math.round(s - r)} points. Choices matter too little.`)
  if (r > 60) warnings.push(`Random play averages ${Math.round(r)}. The test is too easy.`)
  if (s < 60) warnings.push(`Careful play only reaches ${Math.round(s)}. The best plan may be out of reach, or the scoring range is off.`)
  if (bestTrick.score >= s - 5) warnings.push(`Always choosing "${bestTrick.action}" scores ${Math.round(bestTrick.score)}, about as high as careful play. There is a trick.`)
  if (sd(random) < 3) warnings.push('Random play gives almost the same score every time. Luck and variety are too small.')
  return { random: r, greedy: g, strong: s, bestTrick, spread: sd(strong), warnings }
}

/**
 * Suggests the 0-100 ranges: the floor is what random play gets, the ceiling is what careful play gets.
 * The scenario author pastes these in, so "74" means the same thing next month.
 */
export function calibrate(sc: Scenario, opts: { seeds?: number; rollouts?: number } = {}): Scenario['scoring'] {
  // Always at the reference length. Other lengths stretch from it.
  const seeds = Array.from({ length: opts.seeds ?? 30 }, (_, i) => 5000 + i)
  const strongBot = makeStrongBot(opts.rollouts ?? 8)
  const collect = (bot: Bot) => seeds.map((s) => playGame(sc, s, bot).state)
  const lo = collect(randomBot)
  const hi = collect(strongBot)
  const dummy = (sel: (st: SimState) => number, states: SimState[]) => mean(states.map(sel))
  const outcomes = sc.scoring.outcomes.map((o) => {
    const f = dummy((st) => evalExpr(o.value, { state: st, scenario: sc }), lo)
    const c = dummy((st) => evalExpr(o.value, { state: st, scenario: sc }), hi)
    return { ...o, floor: round(f), ceiling: round(c === f ? f + 1 : c) }
  })
  const skills = sc.scoring.skills.map((s) => {
    const f = dummy((st) => st.points[s.id] ?? 0, lo)
    const c = dummy((st) => st.points[s.id] ?? 0, hi)
    return { ...s, floor: round(f), ceiling: round(c === f ? f + 1 : c) }
  })
  return { ...sc.scoring, outcomes, skills }
}
const round = (n: number) => Math.round(n * 100) / 100

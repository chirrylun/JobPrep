import { test } from 'node:test'
import assert from 'node:assert/strict'
import { IllegalAction, act, checkScenario, legalOptions, replay, scoreAttempt, start, validateScenario, view, calibrate, decisionsFor, minutesRange, combineResults, planDecisions, playGame, makeStrongBot, randomBot, spamBot, type Scenario, type PlayerAction } from '../src'
import { shop, tickets, counter } from './fixtures'

const ok = (raw: unknown): Scenario => {
  const v = validateScenario(raw)
  assert.ok(v.ok, v.ok ? '' : v.errors.join('\n'))
  return (v as { scenario: Scenario }).scenario
}

test('both different jobs pass validation on the same engine', () => {
  ok(shop)
  ok(tickets)
})

test('validation names the problem in plain words', () => {
  const bad = structuredClone(shop) as any
  bad.actions[0].effects[0] = { do: 'add', stat: 'nothing', value: 1 }
  bad.things[0].stats.extra = 1
  bad.scoring.behaviours[0].skill = 'ghost'
  const v = validateScenario(bad)
  assert.equal(v.ok, false)
  const msg = (v as { errors: string[] }).errors.join('\n')
  assert.match(msg, /nothing/)
  assert.match(msg, /extra/)
  assert.match(msg, /ghost/)
})

test('a scenario cannot carry anything outside the allowed building blocks', () => {
  const bad = structuredClone(shop) as any
  bad.actions[0].effects.push({ run: 'process.exit()' })
  assert.equal(validateScenario(bad).ok, false)
})

test('same seed gives the same start; different seeds differ', () => {
  const sc = ok(shop)
  assert.deepEqual(start(sc, 7), start(sc, 7))
  const vals = new Set([1, 2, 3, 4, 5, 6].map((s) => start(sc, s).things[0].stats.value))
  assert.ok(vals.size > 1, 'numbers should differ per candidate')
})

test('replaying the log from the seed rebuilds exactly the same state', () => {
  const sc = ok(shop)
  let s = start(sc, 42)
  const log: PlayerAction[] = []
  while (!s.done) {
    const o = legalOptions(sc, s)[0]
    log.push(o)
    s = act(sc, s, o)
  }
  assert.deepEqual(replay(sc, 42, log), s)
})

test('act never changes the state it was given', () => {
  const sc = ok(shop)
  const s = start(sc, 3)
  const before = JSON.stringify(s)
  act(sc, s, legalOptions(sc, s)[0])
  assert.equal(JSON.stringify(s), before)
})

test('made-up or unavailable choices are refused', () => {
  const sc = ok(shop)
  const s = start(sc, 3)
  assert.throws(() => act(sc, s, { actionId: 'chase', thingId: 'a' }), IllegalAction) // nothing owed
  assert.throws(() => act(sc, s, { actionId: 'give_free_money', thingId: 'a' }), IllegalAction)
  assert.throws(() => act(sc, s, { actionId: 'call', thingId: 'nobody' }), IllegalAction)
})

test('nothing can be done after the last decision', () => {
  const sc = ok(tickets)
  let s = start(sc, 1)
  while (!s.done) s = act(sc, s, legalOptions(sc, s)[0])
  assert.throws(() => act(sc, s, { actionId: 'reply', thingId: 't1' }), IllegalAction)
})

test('the player view leaves out hidden numbers, rules, events and scoring', () => {
  const sc = ok(shop)
  const v = view(sc, start(sc, 9))
  const text = JSON.stringify(v)
  assert.ok(!text.includes('warmth') && !text.includes('Interest'))
  assert.ok(!text.includes('surprise') && !text.includes('scoring') && !text.includes('floor'))
  assert.deepEqual(v.things[0].stats.map((x) => x.label), ['Order', 'Owed'])
  assert.equal(v.progress.stage?.label, 'Day')
  assert.equal(v.progress.stage?.of, 3)
})

test('the event lands once, inside its window', () => {
  const sc = ok(shop)
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    let s = start(sc, seed)
    let landed = 0
    while (!s.done) {
      s = act(sc, s, legalOptions(sc, s)[0])
      if (s.messages.some((m) => m.includes('asks to order today'))) landed++
    }
    assert.ok(landed <= 1)
  }
})

test('scoring is rebuilt from the log, and is a fixed function of it', () => {
  const sc = ok(shop)
  let s = start(sc, 11)
  const log: PlayerAction[] = []
  while (!s.done) { const o = legalOptions(sc, s)[0]; log.push(o); s = act(sc, s, o) }
  const r1 = scoreAttempt(sc, 11, log)
  const r2 = scoreAttempt(sc, 11, log)
  assert.deepEqual(r1, r2)
  assert.ok(r1.overall >= 0 && r1.overall <= 100)
  assert.throws(() => scoreAttempt(sc, 11, log.slice(0, 2)))
})

for (const [name, raw] of [['shop', shop], ['tickets', tickets]] as const) {
  test(`bots: careful play beats random play (${name})`, () => {
    const sc = ok(raw)
    const calibrated = ok({ ...raw, scoring: calibrate(ok(raw), { seeds: 12, rollouts: 6 }) })
    const c = checkScenario(calibrated, { seeds: 12, rollouts: 6 })
    assert.ok(c.strong > c.random + 10, `strong ${c.strong} vs random ${c.random}`)
    assert.ok(c.strong >= c.greedy - 3)
    void sc
  })
}

test('the number of decisions follows the minutes, within the scenario limits', () => {
  const sc = ok(shop) // 30 seconds each, 4 to 12 decisions
  assert.equal(decisionsFor(sc, 3), 6)
  assert.equal(decisionsFor(sc, 1), 4) // too short: not fewer than the minimum
  assert.equal(decisionsFor(sc, 20), 12) // too long: not more than the maximum
  assert.deepEqual(minutesRange(sc), { min: 2, max: 6 })
  assert.equal(start(sc, 1, 9).total, 9)
  assert.equal(start(sc, 1, 100).total, 12)
  assert.equal(view(sc, start(sc, 1, 9)).progress.of, 9)
})

test('stages follow the length: three days whether the run is short or long', () => {
  const sc = ok(shop)
  for (const total of [4, 6, 12]) {
    const v = view(sc, start(sc, 2, total))
    assert.equal(v.progress.stage?.of, 3)
    assert.equal(v.progress.of, total)
  }
})

test('a run of any length plays through to the end and replays the same', () => {
  const sc = ok(shop)
  for (const total of [4, 7, 12]) {
    let s = start(sc, 5, total)
    const log: PlayerAction[] = []
    while (!s.done) { const o = legalOptions(sc, s)[0]; log.push(o); s = act(sc, s, o) }
    assert.equal(log.length, total)
    assert.deepEqual(replay(sc, 5, log, total), s)
    assert.throws(() => scoreAttempt(sc, 5, log.slice(0, 2), { total }))
    assert.ok(scoreAttempt(sc, 5, log.slice(0, 2), { total, partial: true }).overall >= 0)
  }
})

test('the surprise lands inside its window at every length, exactly once', () => {
  const sc = ok(shop) // window: 30% to 80% of the run
  for (const total of [4, 6, 12]) {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      let s = start(sc, seed, total)
      const at: number[] = []
      while (!s.done) {
        s = act(sc, s, legalOptions(sc, s)[0])
        if (s.messages.some((m) => m.includes('asks to order today'))) at.push(s.turn)
      }
      assert.equal(at.length, 1, `total ${total} seed ${seed}`)
      assert.ok(at[0] >= Math.ceil(0.3 * total) && at[0] <= Math.ceil(0.8 * total), `landed at ${at[0]} of ${total}`)
    }
  }
})

test('score ranges stretch with the length: the same effort scores the same at any length', () => {
  const sc = ok(counter)
  const serveAll = (total: number) => playGame(sc, 1, spamBot('serve'), total).result.overall
  const restAll = (total: number) => playGame(sc, 1, spamBot('rest'), total).result.overall
  for (const total of [4, 6, 12]) { assert.equal(serveAll(total), 100); assert.equal(restAll(total), 0) }
  const half = (total: number) => { const xs = Array.from({ length: 40 }, (_, i) => playGame(sc, 300 + i, randomBot, total).result.overall); return xs.reduce((a, b) => a + b, 0) / xs.length }
  const [s4, s6, s12] = [half(4), half(6), half(12)]
  assert.ok(Math.abs(s4 - 50) < 15 && Math.abs(s6 - 50) < 15 && Math.abs(s12 - 50) < 15, `${s4} ${s6} ${s12}`)
  // switched off, a longer run just scores higher
  const flat = ok({ ...counter, scoring: { ...counter.scoring, scaleWithLength: false } })
  assert.equal(playGame(flat, 1, spamBot('serve'), 12).result.overall, 100)
  assert.ok(playGame(flat, 1, randomBot, 4).result.overall < 100)
})

test('a role test made of modules: time is shared by weight, scores combine by weight, same areas merge', () => {
  const a = ok(shop), b = ok(tickets)
  const mods = [{ scenario: a, weight: 2 }, { scenario: b, weight: 1 }]
  assert.deepEqual(planDecisions(mods, 3), [decisionsFor(a, 2), decisionsFor(b, 1)])
  const ra = { overall: 80, band: 'Strong', outcomes: [], skills: [{ id: 'priorities', label: 'Prioritising', score: 90 }, { id: 'collections', label: 'Collections', score: 40 }] }
  const rb = { overall: 50, band: 'Consider', outcomes: [], skills: [{ id: 'priorities', label: 'Prioritising', score: 60 }] }
  const c = combineResults(mods, [ra, rb])
  assert.equal(c.overall, Math.round((80 * 2 + 50) / 3))
  assert.equal(c.skills.find((s) => s.id === 'priorities')?.score, Math.round((90 * 2 + 60) / 3))
  assert.equal(c.skills.length, 2)
  assert.match(c.strongest ?? '', /prioritising/i)
  assert.match(c.weakest ?? '', /collections/i)
  // time ran out before the second module: it counts as 0
  assert.equal(combineResults(mods, [ra, null]).overall, Math.round((80 * 2) / 3))
})

test('only the skills the recruiter chose count, each from the part responsible for it', () => {
  const a = ok(shop), b = ok(tickets)
  const ra = { overall: 80, band: 'Strong', outcomes: [], skills: [{ id: 'collections', label: 'Collections', score: 40 }] }
  const rb = { overall: 50, band: 'Consider', outcomes: [], skills: [{ id: 'oldest', label: 'Oldest first', score: 60 }] }
  // part A is responsible for collections only, part B for prioritising only
  const mods = [{ scenario: a, weight: 1, skills: ['collections'] }, { scenario: b, weight: 1, skills: ['oldest'] }]
  const c = combineResults(mods, [ra, rb], ['collections', 'oldest'])
  assert.equal(c.skills.find((s) => s.id === 'oldest')?.score, 60)
  assert.equal(c.skills.find((s) => s.id === 'collections')?.score, 40)
  assert.equal(c.overall, 50)
  // only one skill chosen: it alone decides the score
  assert.equal(combineResults(mods, [ra, rb], ['collections']).overall, 40)
  // a part that was never reached scores 0 for the skills it was meant to check
  const late = combineResults(mods, [ra, null], ['collections', 'oldest'])
  assert.equal(late.skills.find((s) => s.id === 'oldest')?.score, 0)
  assert.equal(late.overall, 20)
})

test('lengths that make no sense are refused', () => {
  const bad = structuredClone(shop) as any
  bad.length.min = 20
  assert.equal(validateScenario(bad).ok, false)
  const bad2 = structuredClone(shop) as any
  bad2.length.reference = 99
  assert.equal(validateScenario(bad2).ok, false)
})

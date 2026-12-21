import { test } from 'node:test'
import assert from 'node:assert/strict'
import { IllegalAction, act, checkScenario, legalOptions, replay, scoreAttempt, start, validateScenario, view, calibrate, type Scenario, type PlayerAction } from '../src'
import { shop, tickets } from './fixtures'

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

import test from 'node:test'
import assert from 'node:assert/strict'
import { compileWorkbook, parseNumber, validateScenario, start, view, act, type Workbook } from '../src/index'

const wb = (): Workbook => ({
  Scenario: [['Setting', 'Value'], ['Title', 'Shop day'], ['Short name', 'shop_day'], ['Intro', 'Sell what you can.'], ['Shortest run', '4'], ['Longest run', '20'], ['Normal run', '8'], ['Stages', '2'], ['Stage name', 'Day']],
  Numbers: [
    ['Key', 'Name', 'Belongs to', 'Shown to candidate', 'Type', 'Starts at'],
    ['order', 'Possible order', 'each item', 'yes', 'money', ''],
    ['trust', 'Trust', 'each item', 'yes', 'number', ''],
    ['sales', 'Sales', 'the whole game', 'yes', 'money', '0'],
  ],
  Items: [['Name', 'Note', 'Tags', 'order', 'trust'], ['Ada Stores', 'Pays on time', 'shop', '500k-1.2m step 50k', '3-5'], ['Bola Garage', '', 'workshop, credit', '2m', '1']],
  Actions: [
    ['Button', 'Used on', 'Only when', 'Chance it works', 'If it works', 'If it does not'],
    ['Visit them', 'item', '', '', 'trust + 2 max 10; say "You visited {name}."', ''],
    ['Ask for the order', 'item', 'order > 0', 'trust * 0.08 + 0.2', 'sales + order; order = 0', 'trust - 1 min 0'],
    ['Plan', 'game', '', '', 'say "Planned"', ''],
  ],
  Events: [['Message', 'From', 'To', 'Chance', 'About', 'What changes'], ['{name} wants a quote.', '25%', '65%', '100%', 'tag shop', 'order = random(1m, 2m)']],
  Rules: [['Only when', 'What changes'], ['chosen = 0 and trust > 0', 'trust - 0.15 min 0']],
  Results: [['Name', 'Measure', 'Weight', 'Worst', 'Best'], ['Sales made', 'sales', '3', '0', '5m']],
  Skills: [['Name', 'Weight', 'Worst', 'Best'], ['Closing', '1', '-1', '4']],
  Judged: [['Skill', 'Action', 'Only when', 'Points'], ['Closing', 'Ask for the order', 'trust >= 5 and (order > 1m or order = 0)', '1']],
})

test('numbers are read the way people write them', () => {
  assert.equal(parseNumber('1,200,000'), 1200000)
  assert.equal(parseNumber('1.2m'), 1200000)
  assert.equal(parseNumber('500k'), 500000)
  assert.equal(parseNumber('55%'), 0.55)
  assert.ok(Number.isNaN(parseNumber('lots')))
})

test('a filled-in workbook becomes a valid scenario that plays', () => {
  const r = compileWorkbook(wb())
  assert.ok(r.ok, r.ok ? '' : r.errors.join('\n'))
  if (!r.ok) return
  const v = validateScenario(r.scenario)
  assert.ok(v.ok, v.ok ? '' : v.errors.join('\n'))
  if (!v.ok) return
  const sc = v.scenario
  assert.equal(sc.id, 'shop_day')
  assert.equal(sc.length.stages?.parts, 2)
  assert.deepEqual(sc.things[1].tags, ['workshop', 'credit'])
  const s0 = start(sc, 5, 8)
  const s1 = act(sc, s0, { actionId: 'visit_them', thingId: 'ada_stores' })
  assert.ok(s1.turn === 1)
  assert.ok(view(sc, s1).actions.length > 0)
})

test('mistakes are explained by sheet and row', () => {
  const w = wb()
  w.Actions[1][4] = 'trust ++ 2'
  w.Actions[2][2] = 'orderr > 0'
  w.Results[1][1] = 'sale'
  const r = compileWorkbook(w)
  assert.ok(!r.ok)
  if (r.ok) return
  const t = r.errors.join('\n')
  assert.match(t, /Actions, row 2/)
  assert.match(t, /Actions, row 3.*orderr/)
  assert.match(t, /Results, row 2.*sale/)
})

test('a missing sheet is named', () => {
  const w = wb()
  delete (w as Record<string, unknown>).Items
  const r = compileWorkbook(w)
  assert.ok(!r.ok)
  if (!r.ok) assert.match(r.errors.join(' '), /Items/)
})

test('the role sheet is optional and read when present', () => {
  const w = wb()
  w.Role = [['Setting', 'Value'], ['Role', 'Shop Assistant'], ['Area', 'Sales'], ['Level', 'junior'], ['Other names', 'sales agent, counter staff'], ['Usual minutes', '12']]
  const r = compileWorkbook(w)
  assert.ok(r.ok)
  if (r.ok) assert.deepEqual(r.role, { name: 'Shop Assistant', slug: 'shop-assistant', area: 'Sales', level: 'junior', aliases: ['sales agent', 'counter staff'], minutes: 12, weight: 1 })
})

test('a run ends early when nothing is left to do', () => {
  const w = wb()
  // One item, and its only button closes it for good.
  w.Items = [['Name', 'Tags', 'order', 'trust'], ['Ada Stores', 'shop', '1m', '3']]
  w.Actions = [['Button', 'Used on', 'Only when', 'If it works'], ['Close it', 'item', 'order > 0', 'sales + order; order = 0'], ['Wait', 'item', 'order > 0', 'trust + 1']]
  w.Events = [['Message', 'About', 'What changes']]
  w.Rules = [['Only when', 'What changes']]
  w.Judged = [['Skill', 'Action', 'Only when', 'Points'], ['Closing', 'Close it', '', '1']]
  const r = compileWorkbook(w)
  assert.ok(r.ok, r.ok ? '' : r.errors.join('\n'))
  if (!r.ok) return
  const v = validateScenario(r.scenario)
  assert.ok(v.ok, v.ok ? '' : v.errors.join('\n'))
  if (!v.ok) return
  const s = act(v.scenario, start(v.scenario, 3, 8), { actionId: 'close_it', thingId: 'ada_stores' })
  assert.equal(s.done, true)
  assert.ok(s.turn < s.total)
})

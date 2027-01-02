import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkKit } from '../src/kitCheck'
import { markKit } from '../src/kitMark'
import { runComponent } from '../src/component'
import { Kit } from '../src/kit'

const shop = JSON.parse(readFileSync(new URL('../kits/frontend-entry.json', import.meta.url), 'utf8'))
const kit = Kit.parse(shop)
const stage = (id: string) => kit.stages.find((s) => s.id === id) as Extract<(typeof kit.stages)[number], { kind: 'component' }>

test('the entry frontend project passes its own check and stays small', async () => {
  const r = await checkKit(shop)
  assert.deepEqual(r.problems, [])
  assert.ok(readFileSync(new URL('../kits/frontend-entry.json', import.meta.url)).length < 60_000)
})

test('model solutions score 100 and starters score low', async () => {
  const ref: Record<string, unknown> = Object.fromEntries(kit.stages.filter((s) => s.kind === 'component' || s.kind === 'fix' || s.kind === 'build').map((s) => [s.id, { code: (s as { reference: string }).reference }]))
  ref.read_todos = { answers: ['["Buy rice","[x] Pay NEPA"]', '["[x] Pay NEPA"]', '["Buy rice"]', '[]', '[]'] }
  ref.review_notes = { lines: [5, 11, 12, 13] }
  ref.test_plural = { cases: [{ args: [0, 'item'], expected: '0 items' }, { args: [1, 'item'], expected: '1 item' }, { args: [2, 'item'], expected: '2 items' }, { args: [-1, 'item'], expected: '-1 items' }, { args: [11, 'item'], expected: '11 items' }, { args: [1500, 'item'], expected: '1500 items' }] }
  const start = Object.fromEntries(kit.stages.filter((s) => s.kind === 'component').map((s) => [s.id, { code: (s as { starter: string }).starter }]))
  const good = await markKit(kit, ref)
  assert.equal(good.overall, 100)
  const bad = await markKit(kit, start)
  assert.ok(bad.overall < 40, `starters scored ${bad.overall}`)
})

test('a regex search keeps building marks and loses edge cases', async () => {
  const s = stage('build_search')
  const r = await markKit(kit, { build_search: { code: s.traps[0].code } }, { stages: ['build_search'] })
  assert.equal(r.skills.building_features.score, 100)
  assert.ok(r.skills.edge_cases.score < 100)
})

test('a loop, a crash or a bad file cannot hang or pass marking', async () => {
  const p = { entry: 'App', limits: { timeMs: 500, memoryMb: 48 }, tests: [{ skill: 'a', hidden: false, weight: 1, name: 'x', steps: [{ q: 'text', is: 'hi' }] }] }
  assert.equal((await runComponent(`export function App() { return <p>hi</p> }`, p)).score, 100)
  assert.equal((await runComponent(`export function App() { while (true) {} }`, p)).checks[0].status, 'timeout')
  assert.equal((await runComponent(`export function App() { throw new Error('boom') }`, p)).checks[0].status, 'error')
  assert.ok((await runComponent(`export function App( {`, p)).message)
  assert.notEqual((await runComponent(`import { useEffect, useState } from 'react'\nexport function App() { const [n, s] = useState(0); useEffect(() => { s(n + 1) }); return <p>{n}</p> }`, p)).checks[0].status, 'pass')
})

test('hidden checks show nothing to the candidate', async () => {
  const s = stage('fix_stepper')
  const r = await runComponent(s.starter, { entry: s.entry, tests: s.tests, limits: s.limits })
  for (const c of r.checks.filter((c) => c.hidden)) assert.equal(c.detail, undefined)
})

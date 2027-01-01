import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Kit, checkKit, kitView, markKit, includedStages } from '../src/index'

const raw = JSON.parse(fs.readFileSync(new URL('../kits/backend-orders.json', import.meta.url), 'utf8'))
const kit = Kit.parse(raw)
const stage = (id: string) => kit.stages.find((s) => s.id === id)!
const ref = (id: string) => (stage(id) as { reference: string }).reference

const perfect = {
  read_summary: { answers: ['["ada:1000","bola:300"]', '["ada:200","chidi:200"]', '[]', '["dayo:400"]'] },
  review_paginate: { lines: [3, 4, 6] },
  fix_total: { code: ref('fix_total') },
  build_limiter: { code: ref('build_limiter') },
  build_parcels: { code: ref('build_parcels') },
  test_split: { cases: [{ args: [10, 3], expected: [4, 3, 3] }, { args: [100, 1], expected: [100] }, { args: [11, 2], expected: [6, 5] }, { args: [0, 3], expected: [0, 0, 0] }] },
}

test('the example project passes its own check', async () => {
  const r = await checkKit(raw)
  assert.deepEqual(r.problems, []); assert.ok(r.ok)
})

test('a perfect set of answers scores 100 in every skill', async () => {
  const r = await markKit(kit, perfect)
  assert.equal(r.overall, 100)
  for (const s of Object.values(r.skills)) assert.equal(s.score, 100)
})

test('nothing handed in scores 0', async () => {
  assert.equal((await markKit(kit, {})).overall, 0)
})

test('a slow solution loses only the performance skill', async () => {
  const slow = `function fewestParcels(c, n) { if (n === 0) return 0; let best = Infinity; for (const x of c) if (x <= n) { const r = fewestParcels(c, n - x); if (r >= 0 && r + 1 < best) best = r + 1 } return best === Infinity ? -1 : best }`
  const r = await markKit(kit, { ...perfect, build_parcels: { code: slow } })
  assert.equal(r.skills.performance.score, 0)
  assert.equal(r.skills.reading_code.score, 100)
  assert.equal(r.skills.building_features.score, 100) // it is correct, just slow
})

test('picking skills decides which stages appear and what counts', async () => {
  const picked = ['writing_tests', 'reading_code']
  assert.deepEqual(includedStages(kit, picked).map((s) => s.id), ['read_summary', 'review_paginate', 'test_split'])
  const r = await markKit(kit, { ...perfect, fix_total: { code: '' } }, picked)
  assert.deepEqual(Object.keys(r.skills).sort(), ['reading_code', 'writing_tests'])
  assert.equal(r.skills.reading_code.units, 4) // the edge-case item in the same stage is not picked, so it does not count
})

test('review: a wrong tap costs half a hit', async () => {
  const r = await markKit(kit, { review_paginate: { lines: [3, 4, 2] } }, ['reading_code'])
  assert.equal(r.stages.find((s) => s.id === 'review_paginate')?.score, Math.round(((2 - 0.5) / 3) * 100))
})

test('test stage: a wrong expectation catches nothing, and weak cases catch some bugs', async () => {
  const wrong = await markKit(kit, { test_split: { cases: [{ args: [10, 3], expected: [3, 3, 4] }] } }, ['writing_tests'])
  assert.equal(wrong.overall, 0)
  const weak = await markKit(kit, { test_split: { cases: [{ args: [10, 3], expected: [4, 3, 3] }] } }, ['writing_tests'])
  assert.equal(weak.overall, 40) // catches the dropped extra and the extra-to-last bugs only
})

test('typed answers are read leniently but wrong shapes score nothing', async () => {
  const r = await markKit(kit, { read_summary: { answers: [' ["ada:1000", "bola:300"] ', 'nope', 7, null] } }, ['reading_code'])
  assert.equal(r.skills.reading_code.score, Math.round((1 / 4) * 100)) // 4 units: 3 items + the review stage (not handed in)
})

test('the candidate view never carries the model solution, hidden checks, bugs or answers', () => {
  const view = JSON.stringify(kitView(kit))
  for (const leak of ['Math.round(subtotal', 'best[n - c]', 'drops_the_extra', 'catchWith', 'badLines', '"reference"', '"hidden"', 'skill']) assert.ok(!view.includes(leak), leak)
  assert.ok(view.includes('orderTotal'))
})

test('the check catches a broken project', async () => {
  const bad = structuredClone(raw)
  bad.stages[2].reference = bad.stages[2].starter // model solution that is wrong
  bad.stages[1].badLines = [3, 99]
  bad.stages[5].bugs[0].catchWith = [0, 3]
  const r = await checkKit(bad)
  const msg = r.problems.map((p) => `${p.stage}: ${p.message}`).join('\n')
  assert.match(msg, /fix_total: The model solution fails/); assert.match(msg, /review_paginate: Line 99/); assert.match(msg, /test_split: Bug "drops_the_extra"/)
  assert.equal(r.ok, false)
})

test('a skill with too few checks stops the project', async () => {
  const thin = structuredClone(raw)
  thin.skills.push({ id: 'security', label: 'Security' })
  assert.match((await checkKit(thin)).problems.map((p) => p.message).join(), /"security"/)
})

const ledger = JSON.parse(fs.readFileSync(new URL('../kits/backend-ledger.json', import.meta.url), 'utf8'))
test('the senior backend project passes its own check and every stage is senior', async () => {
  const r = await checkKit(ledger)
  assert.deepEqual(r.problems, []); assert.ok(r.ok)
  assert.ok(Kit.parse(ledger).stages.every((s) => s.level === 'senior'))
})

for (const file of ['backend-stock', 'backend-cart', 'backend-webhooks']) {
  test(`${file}: the project passes its own check and every stage has the right level`, async () => {
    const k = JSON.parse(fs.readFileSync(new URL(`../kits/${file}.json`, import.meta.url), 'utf8'))
    const r = await checkKit(k)
    assert.deepEqual(r.problems, []); assert.ok(r.ok)
    const level = ({ 'backend-stock': 'entry', 'backend-cart': 'junior', 'backend-webhooks': 'mid' } as Record<string, string>)[file]
    for (const s of k.stages) assert.equal(s.level, level)
    assert.ok(fs.statSync(new URL(`../kits/${file}.json`, import.meta.url)).size < 60_000, 'the file stays small enough to upload')
  })
}

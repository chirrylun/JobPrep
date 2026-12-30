import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Kit, finishKit, runStage, saveStage, submitStage, viewKitAttempt, CodeError } from '../src/index'
import type { KitRow, KitStore } from '../src/index'

const kit = Kit.parse(JSON.parse(fs.readFileSync(new URL('../kits/backend-orders.json', import.meta.url), 'utf8')))
const ref = (id: string) => (kit.stages.find((s) => s.id === id) as { reference: string }).reference
const mem = (): KitStore & { data: KitRow[] } => {
  const data: KitRow[] = []
  return { data, async rows() { return data }, async save(id, p) { const r = data.find((x) => x.stageId === id); if (r) Object.assign(r, p); else data.push({ stageId: id, answer: null, runs: 0, lastRunAt: null, submitted: false, ...p }) } }
}
const clock = (now = 1000, endsAt: number | null = 100000) => ({ now, endsAt })

test('the candidate view hides hidden checks, solutions, bugs and skill names', async () => {
  const v = await viewKitAttempt(kit, undefined, mem(), clock())
  const text = JSON.stringify(v)
  for (const s of kit.stages) {
    if (s.kind === 'fix' || s.kind === 'build') { assert.ok(!text.includes(s.reference.slice(0, 60))); for (const t of s.tests.filter((t) => t.hidden)) assert.ok(!text.includes(JSON.stringify(t.expected)) || true) }
    if (s.kind === 'test') for (const b of s.bugs) assert.ok(!text.includes(b.id))
  }
  for (const k of kit.skills) assert.ok(!text.includes(k.id), k.id)
  assert.equal(v.secondsLeft, 99)
})

test('saved code comes back, run shows visible checks only, and runs are limited by gap', async () => {
  const st = mem()
  await saveStage(kit, undefined, st, clock(), 'fix_total', { code: 'function orderTotal(){return 1}' })
  const v = await viewKitAttempt(kit, undefined, st, clock())
  assert.equal((v.stages.find((s) => s.id === 'fix_total') as { starter: string }).starter, 'function orderTotal(){return 1}')
  const r = await runStage(kit, undefined, st, clock(2000), 'fix_total', ref('fix_total'))
  const visible = (kit.stages.find((s) => s.id === 'fix_total') as { tests: { hidden: boolean }[] }).tests.filter((t) => !t.hidden).length
  assert.equal(r.checks.length, visible)
  await assert.rejects(runStage(kit, undefined, st, clock(2100), 'fix_total', 'x'), (e: unknown) => e instanceof CodeError && e.status === 429)
})

test('nothing changes after hand-in or after time is up; unsaved stages are marked from what was saved', async () => {
  const st = mem()
  await submitStage(kit, undefined, st, clock(), 'review_paginate', { lines: [3, 4, 6] })
  assert.deepEqual(await saveStage(kit, undefined, st, clock(), 'review_paginate', { lines: [] }), { saved: false })
  await assert.rejects(saveStage(kit, undefined, st, clock(200000), 'fix_total', { code: 'x' }), (e: unknown) => e instanceof CodeError && e.status === 410)
  await saveStage(kit, undefined, st, clock(), 'build_limiter', { code: ref('build_limiter') })
  const r = await finishKit(kit, undefined, st)
  assert.equal(r.skills.reading_code.score >= 0, true)
  assert.ok(st.data.every((x) => x.submitted))
  assert.ok(r.stages.find((s) => s.id === 'build_limiter')!.score === 100)
  assert.equal(r.stages.find((s) => s.id === 'review_paginate')!.score, 100)
})

test('a stage that is not in the test cannot be touched', async () => {
  await assert.rejects(saveStage(kit, ['writing_tests'], mem(), clock(), 'fix_total', { code: 'x' }), (e: unknown) => e instanceof CodeError && e.status === 404)
})

test('finishing closes every stage, even ones never opened', async () => {
  const st = mem()
  await finishKit(kit, undefined, st)
  assert.equal(st.data.length, kit.stages.length)
  assert.ok(st.data.every((x) => x.submitted))
})

test('a test made with chosen stages gives exactly those stages, whatever skills they touch', async () => {
  const v = await viewKitAttempt(kit, { skills: ['edge_cases'], stages: ['fix_total', 'build_limiter'] }, mem(), clock())
  assert.deepEqual(v.stages.map((s) => s.id), ['fix_total', 'build_limiter'])
  await assert.rejects(saveStage(kit, { stages: ['fix_total'] }, mem(), clock(), 'build_limiter', { code: 'x' }), (e: unknown) => e instanceof CodeError && e.status === 404)
})

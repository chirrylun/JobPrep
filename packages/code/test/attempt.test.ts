import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Problem, runProblem, saveDraft, viewPart, runVisible, submitOne, finishPart, CodeError, MAX_RUNS } from '../src/index'
import type { Row, Store, Clock } from '../src/index'

const js = Problem.parse({ id: 'double', language: 'javascript', title: 'Double it', prompt: 'Return the number doubled.', starter: 'function double(n){\n}', entry: 'double',
  tests: [{ args: [2], expected: 4 }, { args: [5], expected: 10, hidden: true }] })
const problems = [js]
const fake = (): Store & { data: Map<number, Row> } => {
  const data = new Map<number, Row>()
  return { data, rows: async () => [...data.values()], save: async (i, patch) => { data.set(i, { problemIndex: i, code: '', runs: 0, lastRunAt: null, submitted: false, score: null, result: null, ...data.get(i), ...patch }) } }
}
const at = (now: number, endsAt: number | null = null): Clock => ({ now, endsAt })
const good = 'function double(n){ return n*2 }'

test('the view shows starter code and no hidden checks', async () => {
  const v = await viewPart(problems, fake(), at(0, 60_000))
  assert.equal(v.problems[0].code, js.starter); assert.equal(v.secondsLeft, 60)
  assert.ok(!JSON.stringify(v).includes('10'))
})

test('Run shows visible checks only, saves the code, and spaces runs out', async () => {
  const s = fake()
  const r = await runVisible(problems, s, runProblem, at(10_000), 0, good)
  assert.equal(r.checks.length, 1); assert.equal(s.data.get(0)?.code, good); assert.equal(s.data.get(0)?.runs, 1)
  await assert.rejects(runVisible(problems, s, runProblem, at(10_500), 0, good), (e: CodeError) => e.status === 429)
  await runVisible(problems, s, runProblem, at(12_000), 0, good)
})

test('runs are limited', async () => {
  const s = fake(); await s.save(0, { runs: MAX_RUNS })
  await assert.rejects(runVisible(problems, s, runProblem, at(1e6), 0, good), (e: CodeError) => e.status === 429)
})

test('Hand in marks every check, tells the candidate nothing more, and is final', async () => {
  const s = fake()
  assert.deepEqual(await submitOne(problems, s, runProblem, at(0), 0, 'function double(n){ return 4 }'), { submitted: true })
  assert.equal(s.data.get(0)?.score, 50)
  await submitOne(problems, s, runProblem, at(1), 0, good) // a second hand-in does nothing
  assert.equal(s.data.get(0)?.score, 50)
  await assert.rejects(runVisible(problems, s, runProblem, at(5000), 0, good), (e: CodeError) => e.status === 409)
})

test('after the time is up nothing more is accepted, but a short grace covers a slow click', async () => {
  const s = fake()
  await assert.rejects(submitOne(problems, s, runProblem, at(70_000, 60_000), 0, good), (e: CodeError) => e.status === 410)
  await submitOne(problems, s, runProblem, at(62_000, 60_000), 0, good)
})

test('finishing marks saved code that was never handed in, and a blank one scores 0', async () => {
  const s = fake()
  await runVisible(problems, s, runProblem, at(0), 0, good)
  const f = await finishPart(problems, s, runProblem)
  assert.equal(f.score, 100)
  const blank = await finishPart(problems, fake(), runProblem)
  assert.equal(blank.score, 0)
  assert.equal((await finishPart(problems, s, runProblem)).score, 100) // again: same answer
})

test('bad input is refused', async () => {
  await assert.rejects(submitOne(problems, fake(), runProblem, at(0), 3, good), (e: CodeError) => e.status === 404)
  await assert.rejects(submitOne(problems, fake(), runProblem, at(0), 0, 'x'.repeat(30_000)), (e: CodeError) => e.status === 400)
})

test('autosave keeps typed code without using a run, and stops once handed in or after time', async () => {
  const s = fake()
  assert.deepEqual(await saveDraft(problems, s, at(0, 60_000), 0, 'function double(n){'), { saved: true })
  assert.equal(s.data.get(0)?.code, 'function double(n){'); assert.equal(s.data.get(0)?.runs ?? 0, 0)
  assert.equal((await viewPart(problems, s, at(1))).problems[0].code, 'function double(n){')
  await assert.rejects(saveDraft(problems, s, at(70_000, 60_000), 0, 'x'), (e: CodeError) => e.status === 410)
  await submitOne(problems, s, runProblem, at(2), 0, good)
  assert.deepEqual(await saveDraft(problems, s, at(3), 0, 'changed'), { saved: false })
  assert.equal(s.data.get(0)?.code, good)
})

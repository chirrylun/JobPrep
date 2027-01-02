import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Busy, Problem, pooledExecutor, setExecutor } from '../src/index'
import { evaluate } from '../src/exec'

const js = Problem.parse({ id: 'double', language: 'javascript', title: 'Double it', prompt: 'Return the number doubled.', entry: 'double', tests: [{ args: [2], expected: 4 }] })
if (js.language !== 'javascript') throw new Error('expected a JavaScript problem')

test('the pooled executor gives the same answers as running in this thread', async () => {
  const ex = pooledExecutor({ hardMs: 5000 })
  const a = await ex.runJs('function double(n){ return n*2 }', js)
  assert.equal(a.score, 100)
  const b = await ex.evaluate('function double(n){ return n*2 }', 'double', [[1], [5]])
  assert.deepEqual(b.map((x) => (x.kind === 'ok' ? x.value : null)), [2, 10])
})

test('a hung run is stopped and reported as too slow', async () => {
  const slow = { ...js, limits: { timeMs: 60_000, memoryMb: 32 } }
  const t = Date.now()
  const r = await pooledExecutor({ hardMs: 1000 }).runJs('function double(n){ while(true){} }', slow)
  assert.ok(Date.now() - t < 4000); assert.match(r.message ?? '', /too long/)
})

test('a never-ending test case from a candidate is cut off inside the worker', async () => {
  const t = Date.now()
  const r = await pooledExecutor({ hardMs: 5000 }).evaluate('function f(){ while(true){} }', 'f', [[1], [2]], { timeMs: 300, memoryMb: 32 })
  assert.deepEqual(r.map((x) => x.kind), ['timeout', 'timeout'])
  assert.ok(Date.now() - t < 4000)
})

test('a candidate pressing Run can be refused when the line is long, marking is not', async () => {
  const ex = pooledExecutor({ maxParallel: 1, maxQueue: 1, hardMs: 5000 })
  const code = 'function double(n){ return n*2 }'
  const runs = await Promise.allSettled(Array.from({ length: 6 }, () => ex.runJs(code, js, 'visible')))
  assert.ok(runs.some((m) => m.status === 'rejected' && m.reason instanceof Busy))
  assert.ok(runs.some((m) => m.status === 'fulfilled'))
  const marks = await Promise.all(Array.from({ length: 4 }, () => ex.runJs(code, js)))
  assert.ok(marks.every((m) => m.score === 100))
})

test('the rest of the package follows whichever executor is installed', async () => {
  let calls = 0
  const ex = pooledExecutor({ hardMs: 5000 })
  setExecutor({ runJs: (...a) => { calls++; return ex.runJs(...a) }, evaluate: (...a) => { calls++; return ex.evaluate(...a) }, runComponent: ex.runComponent })
  try {
    await evaluate('function f(n){ return n }', 'f', [[1]])
    assert.equal(calls, 1)
  } finally {
    setExecutor({ runJs: (await import('../src/js')).runJs, evaluate: (await import('../src/js')).evaluate, runComponent: (await import('../src/component')).runComponent })
  }
})

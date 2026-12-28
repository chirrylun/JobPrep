import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JsProblem } from '../src/problem'
import { runJs } from '../src/js'

const problem = JsProblem.parse({
  id: 'sum_even', language: 'javascript', title: 'Sum of even numbers', prompt: 'Return the sum of the even numbers in the list.', entry: 'sumEven',
  tests: [
    { args: [[1, 2, 3, 4]], expected: 6 },
    { args: [[]], expected: 0 },
    { args: [[7, 9]], expected: 0, hidden: true },
    { args: [[2, 2, 2]], expected: 6, hidden: true, weight: 2 },
  ],
})

test('a correct answer scores 100', async () => {
  const r = await runJs('function sumEven(a){ return a.filter(x=>x%2===0).reduce((s,x)=>s+x,0) }', problem)
  assert.equal(r.score, 100); assert.equal(r.passed, 4)
})

test('a wrong answer gets partial credit and hides the hidden checks', async () => {
  const r = await runJs('function sumEven(a){ return a.reduce((s,x)=>s+x,0) }', problem)
  assert.equal(r.checks[0].status, 'fail'); assert.deepEqual(r.checks[0].detail?.got, 10)
  assert.equal(r.checks[1].status, 'pass')
  assert.equal(r.checks[2].status, 'fail'); assert.equal(r.checks[2].detail, undefined)
  assert.equal(r.score, 60) // weights 1+1+1+2: the empty list and [2,2,2] pass
})

test('a syntax error is reported, not thrown', async () => {
  const r = await runJs('function sumEven(a){ return ', problem)
  assert.equal(r.score, 0); assert.match(r.message ?? '', /SyntaxError/)
})

test('missing function, thrown error and async are all plain errors', async () => {
  assert.match((await runJs('const x = 1', problem)).checks[0].detail?.message ?? '', /no function called sumEven/)
  assert.match((await runJs('function sumEven(){ throw new Error("boom") }', problem)).checks[0].detail?.message ?? '', /boom/)
  assert.match((await runJs('async function sumEven(){ return 1 }', problem)).checks[0].detail?.message ?? '', /normal function/)
})

test('an endless loop times out and the other checks still run', async () => {
  const p = JsProblem.parse({ ...problem, limits: { timeMs: 200, memoryMb: 32 } })
  const t = Date.now()
  const r = await runJs('function sumEven(a){ if (a.length === 0) { while(true){} } return 0 }', p)
  assert.ok(Date.now() - t < 2500)
  assert.equal(r.checks[1].status, 'timeout'); assert.equal(r.checks[2].status, 'pass')
})

test('a top-level endless loop times out too', async () => {
  const p = JsProblem.parse({ ...problem, limits: { timeMs: 150, memoryMb: 32 } })
  const r = await runJs('while(true){}', p)
  assert.ok(r.checks.every((c) => c.status === 'timeout'))
})

test('a memory bomb is stopped', async () => {
  const r = await runJs('function sumEven(){ const a=[]; while(true){ a.push(new Array(100000).fill(1)) } }', problem)
  assert.ok(r.checks.every((c) => c.status === 'error' || c.status === 'timeout'))
})

test('deep recursion is an error, not a crash', async () => {
  const r = await runJs('function sumEven(a){ return sumEven(a) }', problem)
  assert.ok(r.checks.every((c) => c.status === 'error'))
})

test('the sandbox has no way out', async () => {
  const code = `function sumEven(a){
    const seen = [typeof process, typeof require, typeof fetch, typeof globalThis.Deno, typeof setTimeout, typeof XMLHttpRequest, typeof module];
    console.log(seen.join(','));
    return seen.every(s => s === 'undefined') ? 6 : -1
  }`
  const r = await runJs(code, problem)
  assert.equal(r.checks[0].status, 'pass')
  assert.equal(r.output[0], 'undefined,undefined,undefined,undefined,undefined,undefined,undefined')
})

test('changing built-ins in one check does not leak into the next', async () => {
  const code = `function sumEven(a){ if (a.length===4) { Array.prototype.filter = function(){ return [] } } return a.filter(x=>x%2===0).reduce((s,x)=>s+x,0) }`
  const r = await runJs(code, problem)
  assert.equal(r.checks[0].status, 'fail'); assert.equal(r.checks[3].status, 'pass')
})

test('output is capped', async () => {
  const r = await runJs('function sumEven(){ for (let i=0;i<500;i++) console.log("x".repeat(5000)); return 0 }', problem)
  assert.ok(r.output.length <= 20 && r.output.every((l) => l.length <= 300))
})

test('visible-only run skips hidden checks', async () => {
  const r = await runJs('function sumEven(a){ return 6 }', problem, 'visible')
  assert.equal(r.total, 2)
})

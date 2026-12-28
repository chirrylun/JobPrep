import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Problem, SqlProblem, JsProblem, publicView, runInWorker } from '../src/index'
import { runSql } from '../src/sql'

const setup = `CREATE TABLE sales (id INTEGER, rep TEXT, amount REAL);
INSERT INTO sales VALUES (1,'Ada',100),(2,'Ada',250),(3,'Bola',400),(4,'Chidi',50);`
const problem = SqlProblem.parse({
  id: 'top_rep', language: 'sql', title: 'Top rep', prompt: 'Return the rep with the most total sales, and the total.',
  setup, solution: 'SELECT rep, SUM(amount) AS total FROM sales GROUP BY rep ORDER BY total DESC LIMIT 1',
  tests: [{}, { hidden: true, extra: "INSERT INTO sales VALUES (5,'Chidi',900);" }, { hidden: true, extra: "INSERT INTO sales VALUES (6,'Dayo',2000);" }],
})

test('a correct query scores 100, whatever the column names', async () => {
  const r = await runSql('select rep, sum(amount) from sales group by rep order by 2 desc limit 1', problem)
  assert.equal(r.score, 100)
})

test('a query that hard-codes the visible answer fails the hidden checks', async () => {
  const r = await runSql("SELECT 'Bola', 400.0", problem)
  assert.equal(r.checks[0].status, 'pass'); assert.equal(r.checks[1].status, 'fail'); assert.equal(r.score, 33)
})

test('an error in the query is a plain error', async () => {
  const r = await runSql('SELECT nope FROM sales', problem)
  assert.equal(r.checks[0].status, 'error'); assert.match(r.checks[0].detail?.message ?? '', /nope/)
})

test('only one reading query is allowed', async () => {
  for (const q of ['DROP TABLE sales', 'SELECT 1; DROP TABLE sales', 'PRAGMA table_info(sales)', "ATTACH DATABASE ':memory:' AS x", "WITH x AS (SELECT 1) DELETE FROM sales", '']) {
    const r = await runSql(q, problem)
    assert.equal(r.score, 0); assert.ok(r.message, q)
  }
})

test('a never-ending query is stopped by the worker', async () => {
  const t = Date.now()
  const r = await runInWorker(problem, 'WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM r) SELECT count(*) FROM r', undefined, { hardMs: 1500 })
  assert.ok(Date.now() - t < 4000); assert.match(r.message ?? '', /too long/)
})

test('workers run JavaScript too, and the queue refuses a flood', async () => {
  const js = Problem.parse({ id: 'double', language: 'javascript', title: 'Double it', prompt: 'Return the number doubled.', entry: 'double', tests: [{ args: [2], expected: 4 }] })
  const r = await runInWorker(js, 'function double(n){ return n*2 }')
  assert.equal(r.score, 100)
  const many = await Promise.allSettled(Array.from({ length: 8 }, () => runInWorker(js, 'function double(n){ return n*2 }', undefined, { maxParallel: 1, maxQueue: 2 })))
  assert.ok(many.some((m) => m.status === 'rejected'))
  assert.ok(many.some((m) => m.status === 'fulfilled'))
})

test('the candidate view never carries hidden checks or the reference answer', () => {
  const view = JSON.stringify(publicView(problem))
  assert.ok(!view.includes('Dayo') && !view.includes('SUM(amount) AS total'))
  const js = JsProblem.parse({ id: 'abc', language: 'javascript', title: 'abc', prompt: 'abcdefghij', entry: 'f', tests: [{ args: [1], expected: 1 }, { args: [99], expected: 99, hidden: true }] })
  assert.ok(!JSON.stringify(publicView(js)).includes('99'))
})

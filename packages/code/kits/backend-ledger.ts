// Builds backend-ledger.json: a second backend project, every stage at senior level.
// Every expected answer is worked out by running the model solution, never typed in.
// Run:  node --import tsx kits/backend-ledger.ts   (from packages/code)
import fs from 'node:fs'
import { evaluate } from '../src/js'

type A = unknown[]
const expect = async (code: string, entry: string, argsList: A[]) => (await evaluate(code, entry, argsList)).map((r) => { if (r.kind !== 'ok') throw new Error(r.message); return r.value })
const checks = async (code: string, entry: string, rows: { args: A; skill: string; hidden?: boolean; name?: string }[]) => {
  const want = await expect(code, entry, rows.map((r) => r.args))
  return rows.map((r, i) => ({ name: r.name, args: r.args, expected: want[i], skill: r.skill, hidden: r.hidden ?? false, weight: 1 }))
}
const bug = (id: string, code: string, catchWith: A) => ({ id, code, catchWith })

// ---- read: a ledger replay ----
const balances = `function balances(events) {
  const seen = new Set()
  const out = {}
  for (const e of events) {
    if (seen.has(e.key)) continue
    seen.add(e.key)
    if (e.type === 'credit') {
      out[e.account] = (out[e.account] || 0) + e.amount
    } else if (e.type === 'debit') {
      const have = out[e.account] || 0
      if (have < e.amount) continue
      out[e.account] = have - e.amount
    } else if (e.type === 'transfer') {
      const have = out[e.from] || 0
      if (have < e.amount) continue
      out[e.from] = have - e.amount
      out[e.to] = (out[e.to] || 0) + e.amount
    }
  }
  return Object.keys(out).sort().map((a) => a + '=' + out[a])
}`
const cr = (key: string, account: string, amount: number) => ({ key, type: 'credit', account, amount })
const db = (key: string, account: string, amount: number) => ({ key, type: 'debit', account, amount })
const tr = (key: string, from: string, to: string, amount: number) => ({ key, type: 'transfer', from, to, amount })

// ---- review: merging ranges ----
const mergeBroken = `function mergeRanges(ranges) {
  const sorted = ranges.sort((a, b) => b[0] - a[0])
  const out = []
  for (const r of sorted) {
    const last = out[out.length - 1]
    if (last && r[0] < last[1]) last[1] = Math.max(last[1], r[1])
    else out.push(r)
  }
  return out
}`

// ---- fix: a cache that forgets the wrong things ----
const lruRef = `function lruHits(keys, capacity) {
  const cache = new Map()
  return keys.map((k) => {
    if (cache.has(k)) { cache.delete(k); cache.set(k, true); return true }
    if (capacity > 0) {
      if (cache.size >= capacity) cache.delete(cache.keys().next().value)
      cache.set(k, true)
    }
    return false
  })
}`
const lruBroken = `function lruHits(keys, capacity) {
  const cache = new Map()
  return keys.map((k) => {
    if (cache.has(k)) return true
    if (cache.size > capacity) cache.delete(cache.keys().next().value)
    cache.set(k, true)
    return false
  })
}`

// ---- build: job order with dependencies ----
const topoRef = `function jobOrder(jobs) {
  const names = Object.keys(jobs)
  const waiting = {}
  const next = {}
  for (const n of names) { waiting[n] = 0; next[n] = [] }
  for (const n of names) for (const d of jobs[n]) {
    if (!(d in jobs)) return null
    waiting[n]++
    next[d].push(n)
  }
  const heap = []
  const push = (v) => {
    heap.push(v)
    let i = heap.length - 1
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p] <= heap[i]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p }
  }
  const pop = () => {
    const top = heap[0], last = heap.pop()
    if (heap.length) {
      heap[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1
        let m = i
        if (l < heap.length && heap[l] < heap[m]) m = l
        if (r < heap.length && heap[r] < heap[m]) m = r
        if (m === i) break
        [heap[m], heap[i]] = [heap[i], heap[m]]; i = m
      }
    }
    return top
  }
  for (const n of names) if (waiting[n] === 0) push(n)
  const order = []
  while (heap.length) {
    const n = pop()
    order.push(n)
    for (const m of next[n]) if (--waiting[m] === 0) push(m)
  }
  return order.length === names.length ? order : null
}`

// ---- build: batching jobs ----
const batchRef = `function batchJobs(jobs, maxBatch, maxWaitMs) {
  const open = new Map()
  const out = []
  const expire = (now) => {
    for (const [key, b] of open) if (b.start + maxWaitMs <= now) { out.push([key, b.count, b.start + maxWaitMs]); open.delete(key) }
  }
  for (const j of jobs) {
    expire(j.t)
    const b = open.get(j.key) || { start: j.t, count: 0 }
    b.count++
    open.set(j.key, b)
    if (b.count === maxBatch) { out.push([j.key, b.count, j.t]); open.delete(j.key) }
  }
  expire(Infinity)
  return out.sort((a, b) => a[2] - b[2] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
}`

// ---- test: parsing a duration ----
const durRef = `function parseDuration(text) {
  const t = text.trim()
  const m = /^(?:(\\d+)h)?(?:(\\d+)m)?(?:(\\d+)s)?$/.exec(t)
  if (!m || t === '') return null
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)
}`

const chain = (n: number) => { const j: Record<string, string[]> = {}; for (let i = 0; i < n; i++) j['j' + i] = i ? ['j' + (i - 1)] : []; return j }
const star = (n: number) => { const j: Record<string, string[]> = { root: [] }; for (let i = n; i > 0; i--) j['k' + i] = ['root']; return j }
const many = (n: number) => Array.from({ length: n }, (_, i) => ({ t: i * 3, key: 'k' + ((i * 7) % 40) }))

const kit = {
  schemaVersion: 1, id: 'backend_ledger', title: 'Senior backend project: payments and jobs', track: 'backend',
  skills: [
    { id: 'reading_code', label: 'Reading code' }, { id: 'debugging', label: 'Debugging' }, { id: 'edge_cases', label: 'Handling edge cases' },
    { id: 'building_features', label: 'Building features' }, { id: 'performance', label: 'Writing fast code' }, { id: 'writing_tests', label: 'Writing tests' },
  ],
  stages: [
    { id: 'read_ledger', level: 'senior', kind: 'read', minutes: 7, title: 'What does this ledger end up with?',
      intro: 'This code replays payment events. Read it carefully, then type what each call returns. Write the answer the way JavaScript would show it, for example ["a=1"] or 5 or "text".',
      code: balances, entry: 'balances',
      items: [
        { args: [[cr('e1', 'ada', 500), db('e2', 'ada', 200), cr('e3', 'bola', 100)]], skill: 'reading_code' },
        { args: [[cr('e1', 'ada', 500), cr('e1', 'ada', 500), db('e2', 'ada', 100)]], skill: 'reading_code' },
        { args: [[db('d1', 'ada', 50), cr('c1', 'ada', 100), db('d1', 'ada', 50)]], skill: 'reading_code' },
        { args: [[cr('e1', 'ada', 300), tr('t1', 'ada', 'bola', 200), tr('t2', 'ada', 'chidi', 200)]], skill: 'reading_code' },
        { args: [[]], skill: 'edge_cases' },
        { args: [[cr('e1', 'ada', 100), tr('t1', 'ada', 'ada', 60), db('d1', 'ada', 100)]], skill: 'edge_cases' },
      ] },
    { id: 'review_ranges', level: 'senior', kind: 'review', minutes: 6, title: 'Spot the bugs', skill: 'reading_code', code: mergeBroken,
      prompt: 'mergeRanges(ranges) should return the ranges joined together, sorted by start. Ranges that touch (one ends where the next starts) are joined. The list passed in must not be changed. Tap the lines that have a bug.',
      badLines: [2, 6, 7] },
    { id: 'fix_cache', level: 'senior', kind: 'fix', minutes: 12, title: 'The cache keeps the wrong things', entry: 'lruHits',
      prompt: 'lruHits(keys, capacity) pretends a cache is asked for each key in turn. It returns true or false for each one: true if the key was already in the cache.\n\n- The cache holds at most "capacity" keys.\n- When it is full, the key that was used longest ago is dropped. Asking for a key counts as using it.\n- A capacity of 0 means nothing is ever kept.\n\nSome answers come out wrong. Find out why and fix it.',
      starter: lruBroken, reference: lruRef,
      tests: await checks(lruRef, 'lruHits', [
        { args: [['a', 'b', 'a'], 2], skill: 'debugging', name: 'Repeat is a hit' },
        { args: [['a', 'b', 'c', 'a'], 2], skill: 'debugging', name: 'Oldest is dropped' },
        { args: [['a', 'b', 'a', 'c', 'a'], 2], skill: 'debugging', name: 'Using a key keeps it' },
        { args: [['a', 'b', 'c', 'd', 'a', 'b'], 3], skill: 'debugging', hidden: true },
        { args: [['x', 'y', 'x', 'z', 'y', 'x'], 2], skill: 'debugging', hidden: true },
        { args: [['a', 'b', 'c'], 1], skill: 'debugging', hidden: true },
        { args: [['a', 'a', 'a'], 0], skill: 'edge_cases', hidden: true },
        { args: [['a', 'a', 'a'], 1], skill: 'edge_cases', hidden: true },
        { args: [[], 3], skill: 'edge_cases', hidden: true },
        { args: [['a', 'b', 'a', 'b', 'a', 'b'], 2], skill: 'edge_cases', hidden: true },
      ]) },
    { id: 'build_job_order', level: 'senior', kind: 'build', minutes: 18, title: 'Work out the order of the jobs', entry: 'jobOrder',
      prompt: 'jobOrder(jobs) gets an object. Each key is a job name and each value is the list of jobs that must finish before it can start. Return the order to run them in, as a list of names.\n\n- A job can only appear after all the jobs it needs.\n- When more than one job is ready, run the one that comes first alphabetically.\n- If the jobs can never all run (they wait on each other in a circle, or one needs a job that does not exist), return null.\n\nSome inputs are large, so it has to be fast.',
      starter: 'function jobOrder(jobs) {\n  // return the order, or null\n}', reference: topoRef,
      limits: { timeMs: 2000, memoryMb: 64 },
      tests: await checks(topoRef, 'jobOrder', [
        { args: [{ build: ['install'], install: [], test: ['build'] }], skill: 'building_features', name: 'A simple chain' },
        { args: [{ b: ['a'], c: ['a'], a: [] }], skill: 'building_features', name: 'Two jobs ready at once' },
        { args: [{ a: ['b'], b: ['a'] }], skill: 'edge_cases', name: 'Waiting on each other' },
        { args: [{ d: ['b', 'c'], c: ['a'], b: ['a'], a: [], e: [] }], skill: 'building_features', hidden: true },
        { args: [{ z: [], y: [], x: ['z'], w: ['y', 'x'] }], skill: 'building_features', hidden: true },
        { args: [{}], skill: 'edge_cases', hidden: true },
        { args: [{ a: ['ghost'] }], skill: 'edge_cases', hidden: true },
        { args: [{ a: ['a'] }], skill: 'edge_cases', hidden: true },
        { args: [{ a: [], b: ['a', 'c'], c: ['b'] }], skill: 'edge_cases', hidden: true },
        { args: [chain(2000)], skill: 'performance', hidden: true },
        { args: [star(2000)], skill: 'performance', hidden: true },
      ]) },
    { id: 'build_batches', level: 'senior', kind: 'build', minutes: 18, title: 'Group jobs into batches', entry: 'batchJobs',
      prompt: 'batchJobs(jobs, maxBatch, maxWaitMs) gets jobs in the order they arrived. Each job is { t, key }: the time it arrived in milliseconds, and a key. Jobs with the same key are grouped into a batch.\n\nA batch is sent as soon as either happens:\n- it holds maxBatch jobs (it is sent at the time the last one arrived), or\n- maxWaitMs have passed since its first job arrived (it is sent at exactly that moment, even if no new job has arrived).\n\nAfter a batch is sent, the next job with that key starts a new one. Return the batches as [key, jobs in the batch, time sent], ordered by time sent and then by key.',
      starter: 'function batchJobs(jobs, maxBatch, maxWaitMs) {\n  // return [key, count, sentAt] for each batch\n}', reference: batchRef,
      limits: { timeMs: 2000, memoryMb: 64 },
      tests: await checks(batchRef, 'batchJobs', [
        { args: [[{ t: 0, key: 'a' }, { t: 1, key: 'a' }, { t: 2, key: 'a' }], 3, 100], skill: 'building_features', name: 'Full batch' },
        { args: [[{ t: 0, key: 'a' }, { t: 5, key: 'b' }], 5, 10], skill: 'building_features', name: 'Waiting too long' },
        { args: [[{ t: 0, key: 'a' }, { t: 10, key: 'a' }], 5, 10], skill: 'edge_cases', name: 'Arrives exactly at the deadline' },
        { args: [[{ t: 0, key: 'a' }, { t: 3, key: 'b' }, { t: 4, key: 'a' }, { t: 6, key: 'b' }], 2, 50], skill: 'building_features', hidden: true },
        { args: [[{ t: 0, key: 'a' }, { t: 4, key: 'a' }, { t: 9, key: 'a' }, { t: 20, key: 'a' }], 2, 8], skill: 'building_features', hidden: true },
        { args: [[], 3, 10], skill: 'edge_cases', hidden: true },
        { args: [[{ t: 5, key: 'z' }], 1, 10], skill: 'edge_cases', hidden: true },
        { args: [[{ t: 0, key: 'b' }, { t: 0, key: 'a' }], 5, 10], skill: 'edge_cases', hidden: true },
        { args: [[{ t: 0, key: 'a' }, { t: 9, key: 'a' }, { t: 10, key: 'a' }, { t: 11, key: 'a' }], 3, 10], skill: 'edge_cases', hidden: true },
        { args: [many(4000), 25, 400], skill: 'performance', hidden: true },
      ]) },
    { id: 'test_duration', level: 'senior', kind: 'test', minutes: 10, title: 'Write the tests', skill: 'writing_tests', code: durRef, entry: 'parseDuration',
      prompt: 'parseDuration(text) turns text like "1h30m" or "45s" into a number of seconds. Hours, minutes and seconds are each optional but must come in that order. It returns null for anything else, including empty text. Spaces around the text are ignored. This code is correct. Write test cases that would catch a mistake if someone changed it. Each case is the input and the answer you expect.',
      bugs: [
        bug('ignores_seconds', `function parseDuration(text) {\n  const t = text.trim()\n  const m = /^(?:(\\d+)h)?(?:(\\d+)m)?(?:(\\d+)s)?$/.exec(t)\n  if (!m || t === '') return null\n  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60\n}`, ['45s']),
        bug('no_trim', `function parseDuration(text) {\n  const t = text\n  const m = /^(?:(\\d+)h)?(?:(\\d+)m)?(?:(\\d+)s)?$/.exec(t)\n  if (!m || t === '') return null\n  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)\n}`, [' 5m ']),
        bug('empty_is_zero', `function parseDuration(text) {\n  const t = text.trim()\n  const m = /^(?:(\\d+)h)?(?:(\\d+)m)?(?:(\\d+)s)?$/.exec(t)\n  if (!m) return null\n  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)\n}`, ['']),
        bug('minutes_as_hours', `function parseDuration(text) {\n  const t = text.trim()\n  const m = /^(?:(\\d+)h)?(?:(\\d+)m)?(?:(\\d+)s)?$/.exec(t)\n  if (!m || t === '') return null\n  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 3600 + Number(m[3] || 0)\n}`, ['2m']),
        bug('accepts_trailing_text', `function parseDuration(text) {\n  const t = text.trim()\n  const m = /^(?:(\\d+)h)?(?:(\\d+)m)?(?:(\\d+)s)?/.exec(t)\n  if (!m || t === '') return null\n  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)\n}`, ['5mx']),
        bug('any_order', `function parseDuration(text) {\n  const t = text.trim()\n  if (t === '') return null\n  let total = 0, left = t\n  const re = /^(\\d+)([hms])/\n  for (let m = re.exec(left); m; m = re.exec(left)) { total += Number(m[1]) * { h: 3600, m: 60, s: 1 }[m[2]]; left = left.slice(m[0].length) }\n  return left === '' ? total : null\n}`, ['30s1h']),
      ] },
  ],
}
fs.writeFileSync(new URL('./backend-ledger.json', import.meta.url), JSON.stringify(kit, null, 2))
console.log('written', JSON.stringify(kit).length, 'bytes')

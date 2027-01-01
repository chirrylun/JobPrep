// Builds backend-webhooks.json: a mid-level backend project, every stage at mid level.
// Every expected answer is worked out by running the model solution, never typed in.
// Run:  node --import tsx kits/backend-webhooks.ts   (from packages/code)
import fs from 'node:fs'
import { evaluate } from '../src/js'

type A = unknown[]
const expect = async (code: string, entry: string, argsList: A[]) => (await evaluate(code, entry, argsList)).map((r) => { if (r.kind !== 'ok') throw new Error(r.message); return r.value })
const checks = async (code: string, entry: string, rows: { args: A; skill: string; hidden?: boolean; name?: string }[]) => {
  const want = await expect(code, entry, rows.map((r) => r.args))
  return rows.map((r, i) => ({ name: r.name, args: r.args, expected: want[i], skill: r.skill, hidden: r.hidden ?? false, weight: 1 }))
}
const bug = (id: string, code: string, catchWith: A) => ({ id, code, catchWith })

// ---- read: payment webhooks that arrive late, twice, or out of order ----
const webhookRef = `function finalStatus(events) {
  const seen = new Set()
  const state = {}
  for (const e of events) {
    if (seen.has(e.id)) continue
    seen.add(e.id)
    const cur = state[e.order]
    if (cur && (cur.status === 'refunded' || e.version <= cur.version)) continue
    state[e.order] = { status: e.status, version: e.version }
  }
  return Object.keys(state).sort().map((o) => o + ':' + state[o].status)
}`
const ev = (id: string, order: string, version: number, status: string) => ({ id, order, version, status })

// ---- review: who may open a document ----
const viewBroken = `function canView(user, doc) {
  if (!user) return false
  if (user.role === 'admin') return true
  if (doc.ownerId = user.id) return true
  if (doc.public && user.verified) return true
  return doc.sharedWith.includes(user.id)
}`

// ---- fix: a cache whose values run out ----
const ttlRef = `function ttlCache(ops, ttl) {
  const store = new Map()
  const out = []
  for (const o of ops) {
    if (o.op === 'set') {
      store.set(o.key, { value: o.value, until: o.t + ttl })
    } else {
      const e = store.get(o.key)
      if (e && o.t < e.until) out.push(e.value)
      else { store.delete(o.key); out.push(null) }
    }
  }
  return out
}`
const ttlBroken = `function ttlCache(ops, ttl) {
  const store = new Map()
  const out = []
  for (const o of ops) {
    if (o.op === 'set') {
      if (!store.has(o.key)) store.set(o.key, { value: o.value, until: o.t + ttl })
    } else {
      const e = store.get(o.key)
      if (e && o.t <= e.until) out.push(e.value)
      else out.push(null)
    }
  }
  return out
}`
const set = (t: number, key: string, value: unknown) => ({ t, op: 'set', key, value })
const get = (t: number, key: string) => ({ t, op: 'get', key })

// ---- build: the next page after a cursor ----
const cursorRef = `function pageAfter(items, cursor, limit) {
  let n = Number(limit)
  if (!Number.isInteger(n) || n < 1) n = 10
  if (n > 50) n = 50
  const sorted = [...items].sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  let start = 0
  const m = typeof cursor === 'string' ? /^(\\d+):(.+)$/.exec(cursor) : null
  if (m) {
    const created = Number(m[1])
    const id = m[2]
    start = sorted.findIndex((x) => x.created > created || (x.created === created && x.id > id))
    if (start === -1) start = sorted.length
  }
  const page = sorted.slice(start, start + n)
  const last = page[page.length - 1]
  const more = start + n < sorted.length
  return { ids: page.map((x) => x.id), next: more && last ? last.created + ':' + last.id : null }
}`
const it = (id: string, created: number) => ({ id, created })
const F = [it('c', 30), it('a', 10), it('b', 10), it('d', 20), it('e', 40)]
const many = Array.from({ length: 60 }, (_, i) => it('i' + String(i).padStart(2, '0'), 1000 + ((i * 7) % 60)))

// ---- build: does a bank deposit match some invoices ----
const settleRef = `function canSettle(invoices, deposit) {
  if (!Number.isInteger(deposit) || deposit < 1) return false
  const reach = new Uint8Array(deposit + 1)
  reach[0] = 1
  for (const a of invoices) {
    if (a > deposit) continue
    for (let s = deposit; s >= a; s--) if (reach[s - a]) reach[s] = 1
    if (reach[deposit]) return true
  }
  return reach[deposit] === 1
}`
const evens = Array.from({ length: 40 }, (_, i) => 2 * (i + 1))
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const sevens = Array.from({ length: 50 }, (_, i) => 7 * (i + 1))
const twos = [...Array.from({ length: 44 }, () => 2), 5]

// ---- test: reading an Authorization header ----
const bearerRef = `function parseBearer(header) {
  if (typeof header !== 'string') return null
  const m = /^Bearer\\s+(\\S+)$/i.exec(header.trim())
  return m ? m[1] : null
}`
const bearerWith = (body: string) => `function parseBearer(header) {\n${body}\n}`

const kit = {
  schemaVersion: 1, id: 'backend_webhooks', title: 'Mid-level backend project: webhooks, access and payments', track: 'backend',
  skills: [
    { id: 'reading_code', label: 'Reading code' }, { id: 'debugging', label: 'Debugging' }, { id: 'edge_cases', label: 'Handling edge cases' },
    { id: 'building_features', label: 'Building features' }, { id: 'performance', label: 'Writing fast code' }, { id: 'writing_tests', label: 'Writing tests' },
  ],
  stages: [
    { id: 'read_webhooks', level: 'mid', kind: 'read', minutes: 7, title: 'What is the status of each order?',
      intro: 'A payment company sends your server messages about orders. Some arrive twice and some arrive late. This code works out the final status of each order. Read it carefully, then type what each call returns. Write the answer the way JavaScript would show it, for example ["a=1"] or 5 or "text".',
      code: webhookRef, entry: 'finalStatus',
      items: [
        { args: [[ev('w1', 'A', 1, 'paid'), ev('w2', 'A', 2, 'shipped')]], skill: 'reading_code' },
        { args: [[ev('w2', 'A', 2, 'shipped'), ev('w1', 'A', 1, 'paid')]], skill: 'reading_code' },
        { args: [[ev('w1', 'A', 1, 'paid'), ev('w1', 'A', 5, 'refunded')]], skill: 'reading_code' },
        { args: [[ev('w1', 'A', 1, 'refunded'), ev('w2', 'A', 2, 'shipped'), ev('w3', 'B', 1, 'paid')]], skill: 'reading_code' },
        { args: [[]], skill: 'edge_cases' },
        { args: [[ev('w1', 'A', 3, 'paid'), ev('w2', 'A', 3, 'shipped')]], skill: 'edge_cases' },
      ] },
    { id: 'review_access', level: 'mid', kind: 'review', minutes: 5, title: 'Spot the bugs', skill: 'reading_code', code: viewBroken,
      prompt: 'canView(user, doc) says whether a person may open a document.\n\n- Someone who is not signed in (user is null) can open nothing.\n- Admins can open everything.\n- The owner (doc.ownerId) can open their own documents.\n- Any signed-in person can open a public document (doc.public is true).\n- A document can also be shared with a list of user ids (doc.sharedWith). The list may be missing.\n\nTap the lines that have a bug.',
      badLines: [4, 5, 6] },
    { id: 'fix_ttl', level: 'mid', kind: 'fix', minutes: 12, title: 'The cache keeps old values', entry: 'ttlCache',
      prompt: 'ttlCache(ops, ttl) pretends to run a cache and returns what every "get" would give. Each op is { t, op, key, value }. op is "set" or "get", t is the time in milliseconds, and the ops come in time order.\n\n- A "set" stores the value for that key until t + ttl. It replaces any older value for the key.\n- A "get" at time t gives the value if t is before the time it runs out. Otherwise it gives null.\n- Return the answer of every "get", in order.\n\nSome answers come out wrong. Find out why and fix it.',
      starter: ttlBroken, reference: ttlRef,
      tests: await checks(ttlRef, 'ttlCache', [
        { args: [[set(0, 'a', 1), get(5, 'a')], 10], skill: 'debugging', name: 'Still fresh' },
        { args: [[set(0, 'a', 1), set(5, 'a', 2), get(6, 'a')], 10], skill: 'debugging', name: 'A new value replaces the old one' },
        { args: [[set(0, 'a', 1), get(10, 'a')], 10], skill: 'debugging', name: 'Runs out exactly at t + ttl' },
        { args: [[set(0, 'a', 1), get(20, 'a'), set(21, 'a', 3), get(22, 'a')], 10], skill: 'debugging', hidden: true },
        { args: [[set(0, 'a', 1), set(8, 'a', 1), get(15, 'a')], 10], skill: 'debugging', hidden: true },
        { args: [[set(0, 'a', 1), set(1, 'b', 2), get(9, 'a'), get(10, 'a'), get(10, 'b'), get(11, 'b')], 10], skill: 'debugging', hidden: true },
        { args: [[set(0, 'a', 'x'), set(3, 'a', 'y'), set(6, 'a', 'z'), get(12, 'a'), get(16, 'a')], 10], skill: 'debugging', hidden: true },
        { args: [[get(1, 'nope')], 10], skill: 'edge_cases', hidden: true },
        { args: [[set(0, 'a', 1), get(0, 'a')], 0], skill: 'edge_cases', hidden: true },
        { args: [[], 10], skill: 'edge_cases', hidden: true },
        { args: [[set(0, 'a', null), get(1, 'a'), set(0, 'b', 0), get(1, 'b')], 10], skill: 'edge_cases', hidden: true },
      ]) },
    { id: 'build_cursor', level: 'mid', kind: 'build', minutes: 14, title: 'Next page after a cursor', entry: 'pageAfter',
      prompt: 'pageAfter(items, cursor, limit) returns the next page of a list for a mobile app that scrolls. Each item is { id, created }. It returns { ids, next }.\n\n- Order the items by created (smallest first). Items with the same created go by id, in alphabetical order. The list you get is not in order.\n- cursor is null for the first page. Otherwise it is the text "created:id" of the last item of the page before. The page starts with the first item that comes after it in the order. The item named in the cursor may have been deleted since, so go by its place in the order, not by finding it.\n- A cursor that is not in the form "created:id" is ignored and the first page is returned.\n- ids are the ids on this page, in order. next is the cursor for the last item on this page, or null if there are no more items after it.\n- limit can be a number or text like "3". If it is not a whole number of 1 or more it becomes 10. The biggest limit is 50.',
      starter: 'function pageAfter(items, cursor, limit) {\n  // return { ids, next }\n}', reference: cursorRef,
      tests: await checks(cursorRef, 'pageAfter', [
        { args: [F, null, 2], skill: 'building_features', name: 'First page' },
        { args: [F, '10:b', 2], skill: 'building_features', name: 'Second page' },
        { args: [F, '30:c', 2], skill: 'building_features', name: 'Last page' },
        { args: [F, '25:zzz', 1], skill: 'edge_cases', name: 'The cursor item was deleted' },
        { args: [F, null, 10], skill: 'building_features', hidden: true },
        { args: [F, '10:a', 1], skill: 'building_features', hidden: true },
        { args: [F, '20:d', 3], skill: 'building_features', hidden: true },
        { args: [F, null, 5], skill: 'edge_cases', hidden: true },
        { args: [F, '99:x', 2], skill: 'edge_cases', hidden: true },
        { args: [F, 'abc', 2], skill: 'edge_cases', hidden: true },
        { args: [F, null, 0], skill: 'edge_cases', hidden: true },
        { args: [F, null, '3'], skill: 'edge_cases', hidden: true },
        { args: [many, null, 500], skill: 'edge_cases', hidden: true },
        { args: [[], null, 5], skill: 'edge_cases', hidden: true },
      ]) },
    { id: 'build_settle', level: 'mid', kind: 'build', minutes: 14, title: 'Match a deposit to invoices', entry: 'canSettle',
      prompt: 'A customer paid one amount into the bank. canSettle(invoices, deposit) says whether some of their invoices add up to exactly that amount. It returns true or false.\n\n- invoices is a list of whole numbers of 1 or more. Each invoice can be used once.\n- You do not have to use every invoice.\n- A deposit that is not a whole number of 1 or more returns false.\n\nThe list can have dozens of invoices, so it has to be fast.',
      starter: 'function canSettle(invoices, deposit) {\n  // return true or false\n}', reference: settleRef,
      limits: { timeMs: 1000, memoryMb: 64 },
      tests: await checks(settleRef, 'canSettle', [
        { args: [[500, 300, 200], 700], skill: 'building_features', name: 'Two invoices match' },
        { args: [[500, 300, 200], 600], skill: 'building_features', name: 'No match' },
        { args: [[100, 250, 50], 400], skill: 'building_features', name: 'Three invoices match' },
        { args: [[900], 900], skill: 'building_features', hidden: true },
        { args: [[7, 6, 5, 5], 10], skill: 'building_features', hidden: true },
        { args: [[6, 5, 5], 10], skill: 'building_features', hidden: true },
        { args: [[30, 25, 20, 15, 10], 45], skill: 'building_features', hidden: true },
        { args: [[10, 20, 30, 40], 60], skill: 'building_features', hidden: true },
        { args: [[50], 100], skill: 'edge_cases', hidden: true },
        { args: [[50, 50], 100], skill: 'edge_cases', hidden: true },
        { args: [[1000, 5], 5], skill: 'edge_cases', hidden: true },
        { args: [[100, 200], 50], skill: 'edge_cases', hidden: true },
        { args: [[], 10], skill: 'edge_cases', hidden: true },
        { args: [[5, 10], 0], skill: 'edge_cases', hidden: true },
        { args: [[5, 10], -15], skill: 'edge_cases', hidden: true },
        { args: [evens, 1001], skill: 'performance', hidden: true },
        { args: [upTo(38), 742], skill: 'performance', hidden: true },
        { args: [sevens, 5000], skill: 'performance', hidden: true },
        { args: [twos, 92], skill: 'performance', hidden: true },
      ]) },
    { id: 'test_bearer', level: 'mid', kind: 'test', minutes: 8, title: 'Write the tests', skill: 'writing_tests', code: bearerRef, entry: 'parseBearer',
      prompt: 'parseBearer(header) gets the value of an Authorization header from a request and returns the token.\n\n- The format is the word Bearer (in any mix of capital and small letters), then one or more spaces, then the token.\n- The token has no spaces inside.\n- Spaces around the whole header are ignored.\n- Anything else returns null, including a missing header.\n\nThis code is correct. Write test cases that would catch a mistake if someone changed it. Each case is the input and the answer you expect.',
      bugs: [
        bug('scheme_case_matters', bearerWith(`  if (typeof header !== 'string') return null\n  const m = /^Bearer\\s+(\\S+)$/.exec(header.trim())\n  return m ? m[1] : null`), ['bearer abc']),
        bug('any_scheme_accepted', bearerWith(`  if (typeof header !== 'string') return null\n  const m = /^\\w+\\s+(\\S+)$/.exec(header.trim())\n  return m ? m[1] : null`), ['Basic dXNlcg==']),
        bug('empty_token_accepted', bearerWith(`  if (typeof header !== 'string') return null\n  const m = /^Bearer\\s*(\\S*)$/i.exec(header.trim())\n  return m ? m[1] : null`), ['Bearer']),
        bug('extra_words_ignored', bearerWith(`  if (typeof header !== 'string') return null\n  const m = /^Bearer\\s+(\\S+)/i.exec(header.trim())\n  return m ? m[1] : null`), ['Bearer abc def']),
        bug('outer_spaces_not_removed', bearerWith(`  if (typeof header !== 'string') return null\n  const m = /^Bearer\\s+(\\S+)$/i.exec(header)\n  return m ? m[1] : null`), ['  Bearer abc ']),
        bug('needs_exactly_one_space', bearerWith(`  if (typeof header !== 'string') return null\n  const m = /^Bearer (\\S+)$/i.exec(header.trim())\n  return m ? m[1] : null`), ['Bearer   abc']),
        bug('crashes_on_missing_header', bearerWith(`  const m = /^Bearer\\s+(\\S+)$/i.exec(header.trim())\n  return m ? m[1] : null`), [null]),
      ] },
  ],
}
fs.writeFileSync(new URL('./backend-webhooks.json', import.meta.url), JSON.stringify(kit))
console.log('written', JSON.stringify(kit).length, 'bytes')

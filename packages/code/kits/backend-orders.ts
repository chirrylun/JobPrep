// Builds backend-orders.json. Every expected answer is worked out by running the model solution, never typed in.
// Run:  node --import tsx kits/backend-orders.ts   (from packages/code)
import fs from 'node:fs'
import { evaluate } from '../src/js'

type A = unknown[]
const expect = async (code: string, entry: string, argsList: A[]) => (await evaluate(code, entry, argsList)).map((r) => { if (r.kind !== 'ok') throw new Error(r.message); return r.value })
const checks = async (code: string, entry: string, rows: { args: A; skill: string; hidden?: boolean; name?: string }[]) => {
  const want = await expect(code, entry, rows.map((r) => r.args))
  return rows.map((r, i) => ({ name: r.name, args: r.args, expected: want[i], skill: r.skill, hidden: r.hidden ?? false, weight: 1 }))
}

const summarise = `function summarise(orders) {
  const byCustomer = {}
  for (const o of orders) {
    if (o.status === 'cancelled') continue
    byCustomer[o.customer] = (byCustomer[o.customer] || 0) + o.total * (o.qty || 1)
  }
  return Object.entries(byCustomer)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([c, t]) => c + ':' + t)
}`

const paginate = `function paginate(items, page, size) {
  if (size <= 0) return []
  const start = page * size
  const end = start + size - 1
  const slice = items.slice(start, end)
  const pages = Math.floor(items.length / size)
  return { items: slice, page: page, pages: pages, hasNext: page < pages }
}`

const orderTotalRef = `function orderTotal(items, coupon) {
  let subtotal = 0
  for (const it of items) subtotal += it.price * it.qty
  let discount = 0
  if (coupon === 'SAVE10') discount = Math.round(subtotal * 0.1)
  const after = subtotal - discount
  const shipping = coupon === 'FREESHIP' || after >= 5000 ? 0 : 500
  return after + shipping
}`
const orderTotalBroken = `function orderTotal(items, coupon) {
  let subtotal = 0
  for (const it of items) subtotal += it.price
  let discount = 0
  if (coupon == 'SAVE10') discount = subtotal * 0.1
  const shipping = subtotal > 5000 ? 0 : 500
  return subtotal - discount + shipping
}`

const allowRef = `function allowRequests(times, limit, windowSecs) {
  const allowed = []
  let start = 0
  return times.map((t) => {
    while (start < allowed.length && allowed[start] <= t - windowSecs) start++
    if (allowed.length - start < limit) { allowed.push(t); return true }
    return false
  })
}`
const parcelsRef = `function fewestParcels(capacities, items) {
  const best = new Array(items + 1).fill(Infinity)
  best[0] = 0
  for (let n = 1; n <= items; n++) for (const c of capacities) if (c <= n && best[n - c] + 1 < best[n]) best[n] = best[n - c] + 1
  return best[items] === Infinity ? -1 : best[items]
}`

const splitRef = `function splitBill(total, people) {
  const base = Math.floor(total / people)
  const extra = total % people
  return Array.from({ length: people }, (_, i) => base + (i < extra ? 1 : 0))
}`
const bug = (id: string, code: string, catchWith: A) => ({ id, code, catchWith })

const o = (customer: string, total: number, status: string, qty?: number) => (qty === undefined ? { customer, total, status } : { customer, total, qty, status })

const kit = {
  schemaVersion: 1, id: 'backend_orders', title: 'Backend project: shop orders', track: 'backend',
  skills: [
    { id: 'reading_code', label: 'Reading code' }, { id: 'debugging', label: 'Debugging' }, { id: 'edge_cases', label: 'Handling edge cases' },
    { id: 'building_features', label: 'Building features' }, { id: 'performance', label: 'Writing fast code' }, { id: 'writing_tests', label: 'Writing tests' },
  ],
  stages: [
    { id: 'read_summary', kind: 'read', title: 'What does this code return?', intro: 'Read the code, then type what each call returns. Write the answer the way JavaScript would show it, for example ["a:1"] or 5 or "text".',
      code: summarise, entry: 'summarise',
      items: [
        { args: [[o('ada', 500, 'paid', 2), o('bola', 300, 'paid'), o('ada', 100, 'cancelled')]], skill: 'reading_code' },
        { args: [[o('chidi', 200, 'paid', 1), o('ada', 200, 'paid', 1)]], skill: 'reading_code' },
        { args: [[]], skill: 'reading_code' },
        { args: [[o('dayo', 400, 'paid', 0)]], skill: 'edge_cases' },
      ] },
    { id: 'review_paginate', kind: 'review', title: 'Spot the bugs', skill: 'reading_code', code: paginate,
      prompt: 'This function should return one page of items. Pages start at 1. "pages" is how many pages there are, and a partly full last page counts. Tap the lines that have a bug.', badLines: [3, 4, 6] },
    { id: 'fix_total', kind: 'fix', title: 'The order total is wrong', entry: 'orderTotal',
      prompt: 'orderTotal(items, coupon) should return the total in cents.\n\n- Each item has a price in cents and a quantity.\n- The coupon SAVE10 takes 10% off the subtotal, rounded to the nearest cent (half rounds up).\n- Shipping is 500 cents, unless the total after any discount is 5000 or more, or the coupon is FREESHIP.\n\nSome orders come out wrong. Find out why and fix it.',
      starter: orderTotalBroken, reference: orderTotalRef,
      tests: await checks(orderTotalRef, 'orderTotal', [
        { args: [[{ price: 1000, qty: 2 }], null], skill: 'debugging', name: 'Two of one item' },
        { args: [[{ price: 2500, qty: 2 }], 'SAVE10'], skill: 'debugging', name: 'With a discount' },
        { args: [[{ price: 6000, qty: 1 }], null], skill: 'debugging', name: 'Big order' },
        { args: [[{ price: 300, qty: 3 }, { price: 150, qty: 4 }], null], skill: 'debugging', hidden: true },
        { args: [[{ price: 400, qty: 2 }], 'FREESHIP'], skill: 'debugging', hidden: true },
        { args: [[{ price: 333, qty: 1 }], 'SAVE10'], skill: 'debugging', hidden: true },
        { args: [[{ price: 5000, qty: 1 }], null], skill: 'edge_cases', hidden: true },
        { args: [[], 'FREESHIP'], skill: 'edge_cases', hidden: true },
        { args: [[{ price: 5200, qty: 1 }], 'SAVE10'], skill: 'edge_cases', hidden: true },
      ]) },
    { id: 'build_limiter', kind: 'build', title: 'Build a rate limiter', entry: 'allowRequests',
      prompt: 'allowRequests(times, limit, windowSecs) gets the times, in seconds and in order, of requests from one user. Return a list with true or false for each request.\n\nA request is allowed if fewer than "limit" requests were allowed in the last windowSecs seconds. A request exactly windowSecs seconds ago no longer counts. Requests that were turned away do not count.',
      starter: 'function allowRequests(times, limit, windowSecs) {\n  // return true or false for each request\n}', reference: allowRef,
      tests: await checks(allowRef, 'allowRequests', [
        { args: [[1, 2, 3], 2, 10], skill: 'building_features', name: 'Third request is refused' },
        { args: [[1, 12], 1, 10], skill: 'building_features', name: 'Window has passed' },
        { args: [[0, 1, 2, 3, 4, 20, 21], 3, 10], skill: 'building_features', hidden: true },
        { args: [[], 3, 10], skill: 'building_features', hidden: true },
        { args: [[0, 10], 1, 10], skill: 'edge_cases', hidden: true },
        { args: [[0, 9], 1, 10], skill: 'edge_cases', hidden: true },
        { args: [[0, 5, 6, 12], 2, 10], skill: 'edge_cases', hidden: true },
      ]) },
    { id: 'build_parcels', kind: 'build', title: 'Pack the parcels', entry: 'fewestParcels',
      prompt: 'fewestParcels(capacities, items) packs "items" into parcels. Each parcel must be full and holds exactly one of the sizes in "capacities" (you can use a size as many times as you like). Return the fewest parcels needed, or -1 if it cannot be done.',
      starter: 'function fewestParcels(capacities, items) {\n  // return the fewest parcels, or -1\n}', reference: parcelsRef,
      limits: { timeMs: 1000, memoryMb: 32 },
      tests: await checks(parcelsRef, 'fewestParcels', [
        { args: [[1, 5, 10], 12], skill: 'building_features', name: 'Small example' },
        { args: [[5], 3], skill: 'building_features', name: 'Cannot be done' },
        { args: [[1, 5, 12], 15], skill: 'building_features', hidden: true },
        { args: [[4, 6], 11], skill: 'building_features', hidden: true },
        { args: [[1, 5, 12], 99], skill: 'performance', hidden: true },
        { args: [[2, 7, 13, 31], 250], skill: 'performance', hidden: true },
        { args: [[1, 3, 4], 400], skill: 'performance', hidden: true },
      ]) },
    { id: 'test_split', kind: 'test', title: 'Write the tests', skill: 'writing_tests', code: splitRef, entry: 'splitBill',
      prompt: 'splitBill(total, people) splits a bill in cents between people. The shares add up to the total, and any extra cents go one each to the first people. This code is correct. Write test cases that would catch a mistake if someone changed it. Each case is the input and the answer you expect.',
      bugs: [
        bug('drops_the_extra', `function splitBill(total, people) {\n  return new Array(people).fill(Math.floor(total / people))\n}`, [10, 3]),
        bug('extra_to_last', `function splitBill(total, people) {\n  const base = Math.floor(total / people)\n  const extra = total % people\n  return Array.from({ length: people }, (_, i) => base + (i >= people - extra ? 1 : 0))\n}`, [10, 3]),
        bug('one_person', `function splitBill(total, people) {\n  if (people <= 1) return []\n  const base = Math.floor(total / people)\n  const extra = total % people\n  return Array.from({ length: people }, (_, i) => base + (i < extra ? 1 : 0))\n}`, [100, 1]),
        bug('rounds_up_the_base', `function splitBill(total, people) {\n  const base = Math.round(total / people)\n  const extra = total % people\n  return Array.from({ length: people }, (_, i) => base + (i < extra ? 1 : 0))\n}`, [11, 2]),
        bug('zero_total', `function splitBill(total, people) {\n  if (!total) return [0]\n  const base = Math.floor(total / people)\n  const extra = total % people\n  return Array.from({ length: people }, (_, i) => base + (i < extra ? 1 : 0))\n}`, [0, 3]),
      ] },
  ],
}
fs.writeFileSync(new URL('./backend-orders.json', import.meta.url), JSON.stringify(kit, null, 2))
console.log('written', JSON.stringify(kit).length, 'bytes')

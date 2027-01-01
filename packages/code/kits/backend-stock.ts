// Builds backend-stock.json: an entry-level backend project, every stage at entry level.
// Every expected answer is worked out by running the model solution, never typed in.
// Run:  node --import tsx kits/backend-stock.ts   (from packages/code)
import fs from 'node:fs'
import { evaluate } from '../src/js'

type A = unknown[]
const expect = async (code: string, entry: string, argsList: A[]) => (await evaluate(code, entry, argsList)).map((r) => { if (r.kind !== 'ok') throw new Error(r.message); return r.value })
const checks = async (code: string, entry: string, rows: { args: A; skill: string; hidden?: boolean; name?: string }[]) => {
  const want = await expect(code, entry, rows.map((r) => r.args))
  return rows.map((r, i) => ({ name: r.name, args: r.args, expected: want[i], skill: r.skill, hidden: r.hidden ?? false, weight: 1 }))
}
const bug = (id: string, code: string, catchWith: A) => ({ id, code, catchWith })
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1)

// ---- read: stock left after orders ----
const stockRef = `function stockLeft(stock, orders) {
  const left = { ...stock }
  for (const o of orders) {
    if (!(o.sku in left)) continue
    if (left[o.sku] < o.qty) continue
    left[o.sku] -= o.qty
  }
  return Object.keys(left).sort().map((k) => k + '=' + left[k])
}`
const o = (sku: string, qty: number) => ({ sku, qty })

// ---- review: checking a sign-up form ----
const signupBroken = `function validateSignup(body) {
  const errors = []
  if (!body.email || !body.email.includes('@')) errors.push('email')
  if (!body.password || body.password.length > 8) errors.push('password')
  if (body.age < 18) errors.push('age')
  if (body.name.trim() === '') errors.push('name')
  return errors
}`

// ---- fix: the middle order value ----
const medianRef = `function medianAmount(amounts) {
  if (amounts.length === 0) return 0
  const sorted = [...amounts].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 0) return (sorted[mid - 1] + sorted[mid]) / 2
  return sorted[mid]
}`
const medianBroken = `function medianAmount(amounts) {
  const sorted = amounts.sort()
  const mid = Math.floor(sorted.length / 2)
  return sorted[mid]
}`

// ---- build: pages of a list ----
const pageRef = `function paginate(items, page, pageSize) {
  let size = Number(pageSize)
  if (!Number.isInteger(size) || size < 1) size = 10
  if (size > 100) size = 100
  const totalPages = Math.max(1, Math.ceil(items.length / size))
  let p = Number(page)
  if (!Number.isInteger(p) || p < 1) p = 1
  if (p > totalPages) p = totalPages
  return { items: items.slice((p - 1) * size, p * size), page: p, totalPages }
}`

// ---- build: clean a list of ids ----
const idsRef = `function cleanIds(list) {
  const seen = new Set()
  const out = []
  for (const raw of list) {
    let id
    if (typeof raw === 'number') id = raw
    else if (typeof raw === 'string' && /^\\d+$/.test(raw.trim())) id = Number(raw.trim())
    else continue
    if (!Number.isInteger(id) || id < 1) continue
    if (seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}`

// ---- build: ways to pay an amount ----
const waysRef = `function waysToPay(amount, notes) {
  if (amount < 0) return 0
  const ways = new Array(amount + 1).fill(0)
  ways[0] = 1
  for (const n of new Set(notes)) {
    for (let a = n; a <= amount; a++) ways[a] += ways[a - n]
  }
  return ways[amount]
}`

// ---- test: a web address from a title ----
const slugRef = `function makeSlug(title) {
  const s = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return s === '' ? 'untitled' : s
}`
const slugWith = (body: string) => `function makeSlug(title) {\n${body}\n}`

const kit = {
  schemaVersion: 1, id: 'backend_stock', title: 'Entry backend project: shop stock and sign-ups', track: 'backend',
  skills: [
    { id: 'reading_code', label: 'Reading code' }, { id: 'debugging', label: 'Debugging' }, { id: 'edge_cases', label: 'Handling edge cases' },
    { id: 'building_features', label: 'Building features' }, { id: 'performance', label: 'Writing fast code' }, { id: 'writing_tests', label: 'Writing tests' },
  ],
  stages: [
    { id: 'read_stock', level: 'entry', kind: 'read', minutes: 6, title: 'How much stock is left?',
      intro: 'This code takes the stock of a shop and a list of orders. Read it carefully, then type what each call returns. Write the answer the way JavaScript would show it, for example ["a=1"] or 5 or "text".',
      code: stockRef, entry: 'stockLeft',
      items: [
        { args: [{ a: 5, b: 2 }, [o('a', 2), o('b', 1)]], skill: 'reading_code' },
        { args: [{ a: 5 }, [o('a', 4), o('a', 3), o('a', 1)]], skill: 'reading_code' },
        { args: [{ a: 1, b: 1 }, [o('z', 1), o('a', 1)]], skill: 'reading_code' },
        { args: [{ b: 3, a: 3 }, [o('b', 3), o('a', 0)]], skill: 'reading_code' },
        { args: [{ a: 2 }, []], skill: 'edge_cases' },
        { args: [{}, [o('a', 1)]], skill: 'edge_cases' },
      ] },
    { id: 'review_signup', level: 'entry', kind: 'review', minutes: 4, title: 'Spot the bugs', skill: 'reading_code', code: signupBroken,
      prompt: 'validateSignup(body) returns the names of the fields that are wrong, in the order email, password, age, name.\n\n- The email must contain @.\n- The password must have at least 8 characters.\n- The age must be a number that is 18 or more.\n- The name must not be empty or only spaces.\n- A field that is missing is wrong.\n\nTap the lines that have a bug.',
      badLines: [4, 5, 6] },
    { id: 'fix_median', level: 'entry', kind: 'fix', minutes: 10, title: 'The middle order value is wrong', entry: 'medianAmount',
      prompt: 'medianAmount(amounts) gives the middle value of a list of order amounts. The amounts are whole numbers and can be negative (refunds).\n\n- Sort them from smallest to biggest and take the one in the middle.\n- If the list has an even number of values, the answer is the average of the two in the middle.\n- An empty list gives 0.\n\nSome answers come out wrong. Find out why and fix it.',
      starter: medianBroken, reference: medianRef,
      tests: await checks(medianRef, 'medianAmount', [
        { args: [[10, 9, 100]], skill: 'debugging', name: 'Three amounts' },
        { args: [[1, 2, 3, 4]], skill: 'debugging', name: 'An even number of amounts' },
        { args: [[5]], skill: 'edge_cases', name: 'One amount' },
        { args: [[-5, -1, -10]], skill: 'debugging', hidden: true },
        { args: [[100, 20, 3, 4000]], skill: 'debugging', hidden: true },
        { args: [[2, 1]], skill: 'debugging', hidden: true },
        { args: [[9, 8, 7, 6, 5, 4, 3, 2, 1, 10, 11]], skill: 'debugging', hidden: true },
        { args: [[]], skill: 'edge_cases', hidden: true },
        { args: [[7, 7, 7, 7]], skill: 'edge_cases', hidden: true },
        { args: [[0]], skill: 'edge_cases', hidden: true },
      ]) },
    { id: 'build_paginate', level: 'entry', kind: 'build', minutes: 12, title: 'Split a list into pages', entry: 'paginate',
      prompt: 'paginate(items, page, pageSize) returns one page of a list, for an API that shows results a page at a time. It returns { items, page, totalPages }.\n\n- Page 1 is the first page.\n- pageSize and page can be numbers or text like "2", because they come from the web address.\n- A pageSize that is not a whole number of 1 or more becomes 10. The biggest pageSize is 100.\n- A page that is not a whole number of 1 or more becomes 1. A page after the last one becomes the last page.\n- totalPages is never less than 1, even for an empty list.',
      starter: 'function paginate(items, page, pageSize) {\n  // return { items, page, totalPages }\n}', reference: pageRef,
      tests: await checks(pageRef, 'paginate', [
        { args: [range(25), 1, 10], skill: 'building_features', name: 'First page' },
        { args: [range(25), 3, 10], skill: 'building_features', name: 'Last page has what is left' },
        { args: [range(25), 2, 5], skill: 'building_features', name: 'Smaller pages' },
        { args: [range(25), 99, 10], skill: 'edge_cases', name: 'A page that does not exist' },
        { args: [range(25), 2, 10], skill: 'building_features', hidden: true },
        { args: [['a', 'b', 'c'], 1, 2], skill: 'building_features', hidden: true },
        { args: [range(20), 2, 10], skill: 'building_features', hidden: true },
        { args: [range(25), '2', '5'], skill: 'edge_cases', hidden: true },
        { args: [range(25), 0, 10], skill: 'edge_cases', hidden: true },
        { args: [range(25), -4, 10], skill: 'edge_cases', hidden: true },
        { args: [range(25), 'abc', 10], skill: 'edge_cases', hidden: true },
        { args: [range(25), null, 10], skill: 'edge_cases', hidden: true },
        { args: [range(25), 1, 0], skill: 'edge_cases', hidden: true },
        { args: [range(25), 1, -3], skill: 'edge_cases', hidden: true },
        { args: [range(25), 1, 2.5], skill: 'edge_cases', hidden: true },
        { args: [range(250), 1, 500], skill: 'edge_cases', hidden: true },
        { args: [[], 1, 10], skill: 'edge_cases', hidden: true },
        { args: [[], 5, 10], skill: 'edge_cases', hidden: true },
      ]) },
    { id: 'build_ids', level: 'entry', kind: 'build', minutes: 12, title: 'Clean a list of ids', entry: 'cleanIds',
      prompt: 'cleanIds(list) gets ids that came from a file or a web address, and returns a clean list. Each item can be a number or text.\n\n- A good id is a whole number of 1 or more. Text is good only if it is just digits, with spaces around it allowed (" 42 " and "007" are good, "1e3" and "7.5" are not).\n- 7, "7" and " 7 " are the same id. Keep it once, at the place it first appeared.\n- Everything else is left out.\n\nLists can be long, so it has to be fast.',
      starter: 'function cleanIds(list) {\n  // return the clean list of numbers\n}', reference: idsRef,
      tests: await checks(idsRef, 'cleanIds', [
        { args: [[1, 2, 2, 3]], skill: 'building_features', name: 'Repeated ids' },
        { args: [['7', 7, ' 7 ']], skill: 'building_features', name: 'The same id in different forms' },
        { args: [[3, '2', 1, '2', 3]], skill: 'building_features', name: 'The first place counts' },
        { args: [['007', 7, '12']], skill: 'building_features', hidden: true },
        { args: [[]], skill: 'edge_cases', hidden: true },
        { args: [['abc', '1e3', '0x10', '7.5', '-3', 0, null, true, '', ' ', 2.5, -1]], skill: 'edge_cases', hidden: true },
        { args: [[5, 'x', ' 6', null, 5, '6 ']], skill: 'edge_cases', hidden: true },
        { args: [[9, 8, 9, '8', ' 7', 7, '', 0]], skill: 'building_features', hidden: true },
        { args: [[2.0, '2', 2.5, 3]], skill: 'edge_cases', hidden: true },
      ]) },
    { id: 'build_change', level: 'entry', kind: 'build', minutes: 12, title: 'Ways to pay an amount', entry: 'waysToPay',
      prompt: 'waysToPay(amount, notes) says how many different ways an amount can be paid using the notes given. Each kind of note can be used as many times as you like, and the order does not matter (5 + 10 and 10 + 5 are the same way).\n\n- notes is a list of whole numbers, for example [5, 10, 20]. If the same value is listed twice it is still one kind of note.\n- An amount of 0 can be paid in 1 way (pay nothing).\n- An amount that cannot be paid gives 0.\n\nSome amounts are big, so it has to be fast.',
      starter: 'function waysToPay(amount, notes) {\n  // return the number of ways\n}', reference: waysRef,
      limits: { timeMs: 300, memoryMb: 64 },
      tests: await checks(waysRef, 'waysToPay', [
        { args: [20, [5, 10, 20]], skill: 'building_features', name: 'A small amount' },
        { args: [10, [2, 5]], skill: 'building_features', name: 'Two kinds of note' },
        { args: [7, [2, 4]], skill: 'edge_cases', name: 'Cannot be paid' },
        { args: [0, [5, 10]], skill: 'edge_cases', hidden: true },
        { args: [5, []], skill: 'edge_cases', hidden: true },
        { args: [0, []], skill: 'edge_cases', hidden: true },
        { args: [-5, [5]], skill: 'edge_cases', hidden: true },
        { args: [30, [10, 10, 5]], skill: 'edge_cases', hidden: true },
        { args: [12, [1, 2, 5]], skill: 'building_features', hidden: true },
        { args: [1000, [5, 10, 20, 50, 100, 200, 500]], skill: 'performance', hidden: true },
        { args: [200, [1, 2, 5, 10, 20, 50, 100]], skill: 'performance', hidden: true },
        { args: [2000, [1, 2, 5, 10, 20, 50, 100, 200]], skill: 'performance', hidden: true },
      ]) },
    { id: 'test_slug', level: 'entry', kind: 'test', minutes: 8, title: 'Write the tests', skill: 'writing_tests', code: slugRef, entry: 'makeSlug',
      prompt: 'makeSlug(title) turns a title into text for a web address, like "my-first-post".\n\n- It uses lowercase letters and digits.\n- Every run of other characters (spaces, punctuation, symbols) becomes one dash.\n- There is no dash at the start or the end.\n- If nothing is left, it returns "untitled".\n\nThis code is correct. Write test cases that would catch a mistake if someone changed it. Each case is the input and the answer you expect.',
      bugs: [
        bug('keeps_capitals', slugWith(`  const s = title.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '')\n  return s === '' ? 'untitled' : s`), ['Hello World']),
        bug('keeps_edge_dashes', slugWith(`  const s = title.toLowerCase().replace(/[^a-z0-9]+/g, '-')\n  return s === '' ? 'untitled' : s`), [' Hello! ']),
        bug('dash_for_every_character', slugWith(`  const s = title.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/^-+|-+$/g, '')\n  return s === '' ? 'untitled' : s`), ['a  b']),
        bug('drops_digits', slugWith(`  const s = title.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-+|-+$/g, '')\n  return s === '' ? 'untitled' : s`), ['top 10 tips']),
        bug('empty_stays_empty', slugWith(`  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')`), ['!!!']),
        bug('only_first_gap', slugWith(`  const s = title.toLowerCase().replace(/[^a-z0-9]+/, '-').replace(/^-+|-+$/g, '')\n  return s === '' ? 'untitled' : s`), ['a b c']),
      ] },
  ],
}
fs.writeFileSync(new URL('./backend-stock.json', import.meta.url), JSON.stringify(kit))
console.log('written', JSON.stringify(kit).length, 'bytes')

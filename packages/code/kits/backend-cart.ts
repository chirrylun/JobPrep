// Builds backend-cart.json: a junior-level backend project, every stage at junior level.
// Every expected answer is worked out by running the model solution, never typed in.
// Run:  node --import tsx kits/backend-cart.ts   (from packages/code)
import fs from 'node:fs'
import { evaluate } from '../src/js'

type A = unknown[]
const expect = async (code: string, entry: string, argsList: A[]) => (await evaluate(code, entry, argsList)).map((r) => { if (r.kind !== 'ok') throw new Error(r.message); return r.value })
const checks = async (code: string, entry: string, rows: { args: A; skill: string; hidden?: boolean; name?: string }[]) => {
  const want = await expect(code, entry, rows.map((r) => r.args))
  return rows.map((r, i) => ({ name: r.name, args: r.args, expected: want[i], skill: r.skill, hidden: r.hidden ?? false, weight: 1 }))
}
const bug = (id: string, code: string, catchWith: A) => ({ id, code, catchWith })

// ---- read: the total of a cart with a coupon ----
const cartRef = `function cartTotal(items, coupon) {
  let total = 0
  for (const i of items) total += i.price * i.qty
  if (coupon && total >= coupon.min) {
    const off = Math.floor(total * coupon.percent / 100)
    total -= Math.min(off, coupon.cap)
  }
  return total
}`
const line = (price: number, qty: number) => ({ price, qty })

// ---- review: totals for each customer ----
const totalsBroken = `function totalsByCustomer(orders) {
  const totals = []
  for (const o of orders) {
    if (o.status === 'cancelled' || !o.amount) continue
    const sign = o.status === 'refunded' ? 1 : -1
    totals[o.customer] = (totals[o.customer] || 0) + sign * o.amount
  }
  return totals
}`

// ---- fix: waiting longer after each failed try ----
const retryRef = `function retryDelays(retries, baseMs, capMs) {
  const out = []
  for (let i = 0; i < retries; i++) out.push(Math.min(capMs, baseMs * 2 ** i))
  return out
}`
const retryBroken = `function retryDelays(retries, baseMs, capMs) {
  const out = []
  for (let i = 1; i <= retries; i++) out.push(Math.max(capMs, baseMs * 2 * i))
  return out
}`

// ---- build: reading a web address query ----
const queryRef = `function parseQuery(qs) {
  const out = {}
  const text = qs.startsWith('?') ? qs.slice(1) : qs
  const dec = (s) => {
    const t = s.replace(/\\+/g, ' ')
    try { return decodeURIComponent(t) } catch { return t }
  }
  for (const part of text.split('&')) {
    if (part === '') continue
    const i = part.indexOf('=')
    const key = dec(i === -1 ? part : part.slice(0, i))
    const val = i === -1 ? '' : dec(part.slice(i + 1))
    if (key === '') continue
    if (Object.prototype.hasOwnProperty.call(out, key)) out[key] = [].concat(out[key], val)
    else out[key] = val
  }
  return out
}`

// ---- build: is a voucher code made of the allowed blocks ----
const codeRef = `function isValidCode(code, blocks) {
  if (code === '') return false
  const ok = new Array(code.length + 1).fill(false)
  ok[0] = true
  for (let i = 1; i <= code.length; i++) {
    for (const b of blocks) {
      if (b.length > 0 && b.length <= i && ok[i - b.length] && code.startsWith(b, i - b.length)) { ok[i] = true; break }
    }
  }
  return ok[code.length]
}`
const rep = (s: string, n: number) => s.repeat(n)

// ---- test: money as text ----
const nairaRef = `function formatNaira(kobo) {
  const sign = kobo < 0 ? '-' : ''
  const abs = Math.abs(kobo)
  const naira = Math.floor(abs / 100)
  const rest = String(abs % 100).padStart(2, '0')
  return sign + '₦' + String(naira).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',') + '.' + rest
}`
const nairaWith = (body: string) => `function formatNaira(kobo) {\n${body}\n}`
const nairaHead = `  const sign = kobo < 0 ? '-' : ''\n  const abs = Math.abs(kobo)\n`
const commas = `.replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',')`

const kit = {
  schemaVersion: 1, id: 'backend_cart', title: 'Junior backend project: carts, retries and web addresses', track: 'backend',
  skills: [
    { id: 'reading_code', label: 'Reading code' }, { id: 'debugging', label: 'Debugging' }, { id: 'edge_cases', label: 'Handling edge cases' },
    { id: 'building_features', label: 'Building features' }, { id: 'performance', label: 'Writing fast code' }, { id: 'writing_tests', label: 'Writing tests' },
  ],
  stages: [
    { id: 'read_cart', level: 'junior', kind: 'read', minutes: 6, title: 'What does the customer pay?',
      intro: 'This code works out the total of a shopping cart, with a coupon. Amounts are in kobo. Read it carefully, then type what each call returns. Write the answer the way JavaScript would show it, for example ["a=1"] or 5 or "text".',
      code: cartRef, entry: 'cartTotal',
      items: [
        { args: [[line(1000, 2), line(500, 1)], null], skill: 'reading_code' },
        { args: [[line(1000, 2), line(500, 1)], { min: 2000, percent: 10, cap: 1000 }], skill: 'reading_code' },
        { args: [[line(1000, 1)], { min: 2000, percent: 10, cap: 1000 }], skill: 'reading_code' },
        { args: [[line(9000, 1)], { min: 1000, percent: 50, cap: 2000 }], skill: 'reading_code' },
        { args: [[], { min: 0, percent: 10, cap: 500 }], skill: 'edge_cases' },
        { args: [[line(999, 1)], { min: 0, percent: 10, cap: 500 }], skill: 'edge_cases' },
      ] },
    { id: 'review_totals', level: 'junior', kind: 'review', minutes: 4, title: 'Spot the bugs', skill: 'reading_code', code: totalsBroken,
      prompt: 'totalsByCustomer(orders) returns an object with the total amount for each customer, like { ada: 5000 }.\n\n- Cancelled orders do not count.\n- A refunded order takes its amount away from the customer\'s total.\n- A customer whose orders add up to 0, or who only has an order of amount 0, is still in the result.\n\nTap the lines that have a bug.',
      badLines: [2, 4, 5] },
    { id: 'fix_retry', level: 'junior', kind: 'fix', minutes: 10, title: 'The waiting times are wrong', entry: 'retryDelays',
      prompt: 'When a call to another service fails, the code tries again, waiting longer each time. retryDelays(retries, baseMs, capMs) returns how long to wait before each retry, in milliseconds.\n\n- The first wait is baseMs. Each wait after that is double the one before.\n- No wait is ever longer than capMs.\n- retries is how many waits to return. 0 retries gives an empty list.\n\nSome answers come out wrong. Find out why and fix it.',
      starter: retryBroken, reference: retryRef,
      tests: await checks(retryRef, 'retryDelays', [
        { args: [3, 100, 1000], skill: 'debugging', name: 'Doubling each time' },
        { args: [4, 100, 250], skill: 'debugging', name: 'Stops growing at the cap' },
        { args: [1, 500, 1000], skill: 'debugging', name: 'One retry' },
        { args: [5, 100, 10000], skill: 'debugging', hidden: true },
        { args: [3, 1000, 1500], skill: 'debugging', hidden: true },
        { args: [6, 250, 4000], skill: 'debugging', hidden: true },
        { args: [0, 100, 1000], skill: 'edge_cases', hidden: true },
        { args: [-2, 100, 1000], skill: 'edge_cases', hidden: true },
        { args: [2, 100, 50], skill: 'edge_cases', hidden: true },
        { args: [2, 0, 1000], skill: 'edge_cases', hidden: true },
      ]) },
    { id: 'build_query', level: 'junior', kind: 'build', minutes: 12, title: 'Read a web address query', entry: 'parseQuery',
      prompt: 'parseQuery(qs) turns the part of a web address after the ? into an object. For example "page=2&sort=name" becomes { page: "2", sort: "name" }.\n\n- A ? at the very start is ignored.\n- Pieces are split by &. A piece is key=value. A piece with no = has the value "" (empty text).\n- A + means a space, and %20 style codes are turned back into characters. If a piece cannot be decoded, keep it as it is.\n- If a key appears more than once, its value is a list of all the values, in order.\n- Empty pieces and pieces with an empty key are skipped.\n- Everything stays as text.',
      starter: 'function parseQuery(qs) {\n  // return an object\n}', reference: queryRef,
      tests: await checks(queryRef, 'parseQuery', [
        { args: ['page=2&sort=name'], skill: 'building_features', name: 'Two keys' },
        { args: ['?q=shoes'], skill: 'building_features', name: 'Starts with ?' },
        { args: ['tag=a&tag=b&tag=c'], skill: 'building_features', name: 'Same key many times' },
        { args: ['q=red+shoes&city=Port%20Harcourt'], skill: 'building_features', hidden: true },
        { args: ['a=b=c'], skill: 'building_features', hidden: true },
        { args: ['x=1&y=2&x=3&y=4&x=5'], skill: 'building_features', hidden: true },
        { args: [''], skill: 'edge_cases', hidden: true },
        { args: ['?'], skill: 'edge_cases', hidden: true },
        { args: ['flag'], skill: 'edge_cases', hidden: true },
        { args: ['a=&b=2'], skill: 'edge_cases', hidden: true },
        { args: ['&&a=1&&'], skill: 'edge_cases', hidden: true },
        { args: ['=1&b=2'], skill: 'edge_cases', hidden: true },
        { args: ['name=%E0%A4%A&ok=1'], skill: 'edge_cases', hidden: true },
        { args: ['n=%C3%A9cole'], skill: 'edge_cases', hidden: true },
      ]) },
    { id: 'build_codes', level: 'junior', kind: 'build', minutes: 12, title: 'Check a voucher code', entry: 'isValidCode',
      prompt: 'A voucher code is made by joining blocks one after another, for example "PROMO" + "NG" + "2027". isValidCode(code, blocks) says whether a code can be made from the blocks you are given. It returns true or false.\n\n- Each block can be used as many times as you like, in any order.\n- The whole code must be used, with nothing left over.\n- An empty code is not valid.\n- Empty blocks are ignored.\n\nCodes can be long and blocks can look alike, so it has to be fast.',
      starter: 'function isValidCode(code, blocks) {\n  // return true or false\n}', reference: codeRef,
      limits: { timeMs: 300, memoryMb: 64 },
      tests: await checks(codeRef, 'isValidCode', [
        { args: ['PROMONG2027', ['PROMO', 'NG', '2027']], skill: 'building_features', name: 'Three blocks' },
        { args: ['PROMONG2028', ['PROMO', 'NG', '2027']], skill: 'building_features', name: 'Does not match' },
        { args: ['NGNG', ['NG']], skill: 'building_features', name: 'Same block twice' },
        { args: ['ABAB', ['AB', 'ABA', 'B']], skill: 'building_features', hidden: true },
        { args: ['ABABA', ['AB', 'ABA']], skill: 'building_features', hidden: true },
        { args: ['', ['A']], skill: 'edge_cases', hidden: true },
        { args: ['A', []], skill: 'edge_cases', hidden: true },
        { args: ['AB', ['', 'A', 'B']], skill: 'edge_cases', hidden: true },
        { args: ['ABC', ['ABCD', 'AB']], skill: 'edge_cases', hidden: true },
        { args: [rep('A', 40) + 'B', ['A', 'AA', 'AAA', 'AAAA']], skill: 'performance', hidden: true },
        { args: [rep('A', 49), ['AA', 'AAAA']], skill: 'performance', hidden: true },
        { args: [rep('A', 36) + 'C', ['A', 'AA', 'AAA', 'AAAAA']], skill: 'performance', hidden: true },
      ]) },
    { id: 'test_naira', level: 'junior', kind: 'test', minutes: 8, title: 'Write the tests', skill: 'writing_tests', code: nairaRef, entry: 'formatNaira',
      prompt: 'formatNaira(kobo) turns an amount in kobo (a whole number) into text for a receipt, like "₦1,234.50".\n\n- 100 kobo is ₦1.\n- The kobo part always has two digits.\n- Thousands are separated by commas.\n- A negative amount has the minus sign first, like "-₦5.00".\n\nThis code is correct. Write test cases that would catch a mistake if someone changed it. Each case is the input and the answer you expect.',
      bugs: [
        bug('no_commas', nairaWith(`${nairaHead}  const naira = Math.floor(abs / 100)\n  const rest = String(abs % 100).padStart(2, '0')\n  return sign + '₦' + String(naira) + '.' + rest`), [123456789]),
        bug('kobo_not_padded', nairaWith(`${nairaHead}  const naira = Math.floor(abs / 100)\n  const rest = String(abs % 100)\n  return sign + '₦' + String(naira)${commas} + '.' + rest`), [1005]),
        bug('sign_after_symbol', nairaWith(`${nairaHead}  const naira = Math.floor(abs / 100)\n  const rest = String(abs % 100).padStart(2, '0')\n  return '₦' + sign + String(naira)${commas} + '.' + rest`), [-250]),
        bug('loses_kobo', nairaWith(`${nairaHead}  const naira = Math.floor(abs / 100)\n  return sign + '₦' + String(naira)${commas}`), [150]),
        bug('negative_shown_as_positive', nairaWith(`  const abs = Math.abs(kobo)\n  const naira = Math.floor(abs / 100)\n  const rest = String(abs % 100).padStart(2, '0')\n  return '₦' + String(naira)${commas} + '.' + rest`), [-100]),
        bug('rounds_naira_up', nairaWith(`${nairaHead}  const naira = Math.round(abs / 100)\n  const rest = String(abs % 100).padStart(2, '0')\n  return sign + '₦' + String(naira)${commas} + '.' + rest`), [199]),
      ] },
  ],
}
fs.writeFileSync(new URL('./backend-cart.json', import.meta.url), JSON.stringify(kit))
console.log('written', JSON.stringify(kit).length, 'bytes')

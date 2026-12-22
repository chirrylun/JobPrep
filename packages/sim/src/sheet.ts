// Turns a filled-in workbook into a scenario. Pure: it only reads rows of text.
// The workbook is for people who are not programmers, so everything is written the way they would say it:
//   "trust + 2 max 10"        a number goes up by 2, but not above 10
//   "order > 0 and owed = 0"  a condition
// The result is still checked by validateScenario before anything is saved, so a mistake here can never put a bad scenario live.

export type Workbook = Record<string, string[][]>

export type RoleInfo = { name: string; slug: string; area: string; level: string; aliases: string[]; minutes: number; weight: number }
export type Imported = { ok: true; scenario: Record<string, unknown>; role?: RoleInfo; notes: string[] } | { ok: false; errors: string[] }

type Json = Record<string, unknown>
type StatDef = { key: string; label: string; scope: 'thing' | 'world'; format: string; visible: boolean }

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim()
const fix = (s: string) => s.replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/[\u2013\u2014]/g, '-').replace(/\u00A0/g, ' ').trim()
const slug = (s: string) => {
  const x = s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 38)
  return /^[a-z]/.test(x) ? x : `x_${x}`.slice(0, 40)
}

class Problem extends Error {}

/** A number as people write it: 1,200,000  5k  1.2m  55%  */
export function parseNumber(raw: string): number {
  const s = fix(raw).replace(/[,\s₦$£€]/g, '').toLowerCase()
  const m = /^(-?\d*\.?\d+)(k|m|b|%)?$/.exec(s)
  if (!m) return NaN
  const n = Number(m[1])
  const mult = { k: 1e3, m: 1e6, b: 1e9, '%': 0.01 }[m[2] as 'k'] ?? 1
  return Math.round(n * mult * 1e6) / 1e6
}

// ---------- expressions and conditions ----------

type Tok = { t: 'num' | 'id' | 'op'; v: string }
function lex(src: string): Tok[] {
  const out: Tok[] = []
  const s = fix(src)
  for (let i = 0; i < s.length; ) {
    const ch = s[i]
    if (/\s/.test(ch)) { i++; continue }
    const num = /^\d*\.?\d+(?:k|m|b|%)?(?![a-zA-Z0-9])/i.exec(s.slice(i))
    if (num && (/\d/.test(ch) || ch === '.')) { out.push({ t: 'num', v: num[0] }); i += num[0].length; continue }
    const id = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(s.slice(i))
    if (id) { out.push({ t: 'id', v: id[0] }); i += id[0].length; continue }
    const op = /^(>=|<=|==|!=|<>|[-+*/(),<>=])/.exec(s.slice(i))
    if (op) { out.push({ t: 'op', v: op[0] }); i += op[0].length; continue }
    throw new Problem(`I don't understand the "${ch}" in "${src}".`)
  }
  return out
}

class Ctx {
  stats: Map<string, StatDef>
  actions: Map<string, string> // any spelling -> id
  items: Map<string, string>
  constructor(stats: Map<string, StatDef>, actions: Map<string, string>, items: Map<string, string>) {
    this.stats = stats
    this.actions = actions
    this.items = items
  }
}

class Parser {
  pos = 0
  toks: Tok[]
  src: string
  cx: Ctx
  constructor(src: string, cx: Ctx) { this.src = src; this.cx = cx; this.toks = lex(src) }
  peek(): Tok | undefined { return this.toks[this.pos] }
  next(): Tok { const t = this.toks[this.pos++]; if (!t) throw new Problem(`"${this.src}" stops too early.`); return t }
  isOp(v: string) { const t = this.peek(); return !!t && t.t === 'op' && t.v === v }
  eat(v: string) { if (this.isOp(v)) { this.pos++; return true } return false }
  need(v: string) { if (!this.eat(v)) throw new Problem(`Expected "${v}" in "${this.src}".`) }
  done() { return this.pos >= this.toks.length }

  expr(): unknown {
    let left = this.term()
    while (this.isOp('+') || this.isOp('-')) {
      const op = this.next().v === '+' ? 'add' : 'sub'
      const right = this.term()
      const l = left as { op?: string; args?: unknown[] }
      if (l && typeof l === 'object' && l.op === op && l.args && l.args.length < 6 && (left as Json).__chain) l.args.push(right)
      else left = Object.defineProperty({ op, args: [left, right] }, '__chain', { value: true, enumerable: false })
    }
    return left
  }
  term(): unknown {
    let left = this.unary()
    while (this.isOp('*') || this.isOp('/')) {
      const op = this.next().v === '*' ? 'mul' : 'div'
      const right = this.unary()
      const l = left as { op?: string; args?: unknown[] }
      if (l && typeof l === 'object' && l.op === op && l.args && l.args.length < 6 && (left as Json).__chain) l.args.push(right)
      else left = Object.defineProperty({ op, args: [left, right] }, '__chain', { value: true, enumerable: false })
    }
    return left
  }
  unary(): unknown {
    if (this.eat('-')) {
      const x = this.unary()
      return typeof x === 'number' ? -x : { op: 'sub', args: [0, x] }
    }
    return this.primary()
  }
  numberArg(): number {
    const t = this.next()
    let sign = 1
    let tok = t
    if (t.t === 'op' && t.v === '-') { sign = -1; tok = this.next() }
    const n = tok.t === 'num' ? parseNumber(tok.v) : NaN
    if (Number.isNaN(n)) throw new Problem(`"${this.src}": random() needs plain numbers, like random(500k, 2m).`)
    return sign * n
  }
  primary(): unknown {
    const t = this.next()
    if (t.t === 'num') return parseNumber(t.v)
    if (t.t === 'op' && t.v === '(') { const x = this.expr(); this.need(')'); return x }
    if (t.t !== 'id') throw new Problem(`I don't understand "${t.v}" in "${this.src}".`)
    const name = t.v
    const lower = name.toLowerCase()
    if (this.isOp('(')) {
      this.pos++
      if (lower === 'min' || lower === 'max') {
        const args = [this.expr()]
        while (this.eat(',')) args.push(this.expr())
        this.need(')')
        return { op: lower, args }
      }
      if (lower === 'random') { const a = this.numberArg(); this.need(','); const b = this.numberArg(); this.need(')'); return { random: [a, b] } }
      if (lower === 'if') { const c = this.cond(); this.need(','); const a = this.expr(); this.need(','); const b = this.expr(); this.need(')'); return { if: c, then: a, else: b } }
      if (lower === 'total') {
        const k = this.next()
        const def = k.t === 'id' ? this.cx.stats.get(k.v.toLowerCase()) : undefined
        if (!def || def.scope !== 'thing') throw new Problem(`total() needs the name of a number that belongs to each item, but "${k.v}" is not one.`)
        const sum: Json = { stat: def.key }
        if (this.eat(',')) sum.where = this.cond()
        this.need(')')
        return { sum }
      }
      if (lower === 'count') {
        const o: Json = {}
        if (!this.isOp(')')) o.where = this.cond()
        this.need(')')
        return { count: o }
      }
      throw new Problem(`I don't know the word "${name}(...)". You can use min, max, random, if, total and count.`)
    }
    if (lower === 'turn' || lower === 'turnsleft') return { ref: lower === 'turn' ? 'turn' : 'turnsLeft' }
    if (lower === 'chosen') return { ref: 'self.chosen' }
    const def = this.cx.stats.get(lower)
    if (!def) throw new Problem(`I don't know "${name}". Add it to the Numbers sheet first. Known: ${[...this.cx.stats.values()].map((s) => s.key).join(', ') || 'none yet'}.`)
    return { ref: `${def.scope === 'world' ? 'world' : 'self'}.${def.key}` }
  }

  cond(): unknown { return this.orC() }
  orC(): unknown {
    const parts = [this.andC()]
    while (this.peekWord('or')) { this.pos++; parts.push(this.andC()) }
    return parts.length === 1 ? parts[0] : { any: parts }
  }
  andC(): unknown {
    const parts = [this.notC()]
    while (this.peekWord('and')) { this.pos++; parts.push(this.notC()) }
    return parts.length === 1 ? parts[0] : { all: parts }
  }
  notC(): unknown {
    if (this.peekWord('not')) { this.pos++; return { not: this.notC() } }
    return this.atom()
  }
  peekWord(w: string) { const t = this.peek(); return !!t && t.t === 'id' && t.v.toLowerCase() === w }
  atom(): unknown {
    const t = this.peek()
    if (t && t.t === 'id' && (t.v.toLowerCase() === 'tag' || t.v.toLowerCase() === 'has') && this.toks[this.pos + 1]?.t === 'id') {
      this.pos++
      return { hasTag: slug(this.next().v) }
    }
    if (t && t.t === 'id' && t.v.toLowerCase() === 'did' && this.toks[this.pos + 1]?.t === 'id') {
      this.pos++
      const w = this.next().v
      const id = this.cx.actions.get(norm(w))
      if (!id) throw new Problem(`"did ${w}": there is no button called "${w}".`)
      return { action: id }
    }
    const start = this.pos
    try {
      const a = this.expr()
      const c = this.peek()
      const map: Record<string, string> = { '>': 'gt', '>=': 'gte', '<': 'lt', '<=': 'lte', '=': 'eq', '==': 'eq', '!=': 'neq', '<>': 'neq' }
      if (c && c.t === 'op' && map[c.v]) { this.pos++; const b = this.expr(); return { cmp: map[c.v], a, b } }
      throw new Problem(`Say what to compare in "${this.src}", for example: order > 0`)
    } catch (e) {
      // A bracket that holds a whole condition: (a > 1 or b > 2)
      this.pos = start
      if (this.isOp('(')) {
        this.pos++
        const c = this.cond()
        this.need(')')
        return c
      }
      throw e
    }
  }
}

function parseExpr(src: string, cx: Ctx): unknown {
  const p = new Parser(src, cx)
  const e = p.expr()
  if (!p.done()) throw new Problem(`I could not read all of "${src}". Stuck at "${p.peek()?.v}".`)
  return e
}
function parseCond(src: string, cx: Ctx): unknown {
  const p = new Parser(src, cx)
  const e = p.cond()
  if (!p.done()) throw new Problem(`I could not read all of "${src}". Stuck at "${p.peek()?.v}".`)
  return e
}

/** Splits on ; or a new line, but not inside quotes or brackets. */
function splitList(src: string): string[] {
  const out: string[] = []
  let cur = ''
  let q = false
  let depth = 0
  for (const ch of fix(src)) {
    if (ch === '"') q = !q
    if (!q) {
      if (ch === '(') depth++
      if (ch === ')') depth--
      if ((ch === ';' || ch === '\n' || ch === '\r') && depth <= 0) { out.push(cur); cur = ''; continue }
    }
    cur += ch
  }
  out.push(cur)
  return out.map((x) => x.trim()).filter(Boolean)
}

const FORM = 'Write it like: trust + 2 max 10   or   sales + order   or   owed = 0   or   say "Text"'

function sayText(text: string, cx: Ctx): string {
  return text.replace(/\{([a-zA-Z0-9_.]+)\}/g, (_m, k: string) => {
    const key = k.replace(/^(self|world)\./, '').toLowerCase()
    if (key === 'name') return '{self.name}'
    const def = cx.stats.get(key)
    if (!def) throw new Problem(`In the message "${text}", {${k}} is not a number in your Numbers sheet.`)
    return `{${def.scope === 'world' ? 'world' : 'self'}.${def.key}}`
  })
}

function parseEffects(src: string, cx: Ctx): unknown[] {
  const out: unknown[] = []
  for (const piece of splitList(src)) {
    const say = /^say\s*:?\s*(.+)$/is.exec(piece)
    if (say) {
      const text = say[1].trim().replace(/^"(.*)"$/s, '$1')
      out.push({ say: sayText(text, cx) })
      continue
    }
    let rest = piece
    let on: unknown
    let who = /^(all|others)\s+/i.exec(rest)
    if (who) { on = who[1].toLowerCase(); rest = rest.slice(who[0].length) }
    else if ((who = /^tag\s+([a-zA-Z0-9_ -]+?)\s+(?=[a-zA-Z][a-zA-Z0-9_]*\s*(?:\+=|-=|\*=|=))/i.exec(rest))) { on = { tag: slug(who[1]) }; rest = rest.slice(who[0].length) }

    let min: number | undefined
    let max: number | undefined
    for (let i = 0; i < 2; i++) {
      const m = /\s+(min|max)\s+(-?[\d.,]+[kmb%]?)\s*$/i.exec(rest)
      if (!m) break
      const n = parseNumber(m[2])
      if (Number.isNaN(n)) break
      if (m[1].toLowerCase() === 'min') min = n; else max = n
      rest = rest.slice(0, m.index)
    }
    // "trust + 2" is the same as "trust += 2"
    const m = /^([a-zA-Z][a-zA-Z0-9_]*)\s*(\+=|-=|\*=|=|\+|-|\*)\s*(.+)$/s.exec(rest)
    if (!m) throw new Problem(`I don't understand "${piece}". ${FORM}`)
    const def = cx.stats.get(m[1].toLowerCase())
    if (!def) throw new Problem(`I don't know "${m[1]}" in "${piece}". Add it to the Numbers sheet first.`)
    if (on && def.scope === 'world') throw new Problem(`"${piece}": "${def.key}" belongs to the whole game, so it cannot be changed for "${typeof on === 'string' ? on : 'a tag'}" items.`)
    const sym = m[2]
    const value = parseExpr(m[3], cx)
    const eff: Json = { do: sym === '=' ? 'set' : sym === '*' || sym === '*=' ? 'mul' : 'add', stat: def.key }
    if (def.scope === 'world') eff.on = 'world'
    else if (on) eff.on = on
    eff.value = sym === '-' || sym === '-=' ? (typeof value === 'number' ? -value : { op: 'sub', args: [0, value] }) : value
    if (min !== undefined) eff.min = min
    if (max !== undefined) eff.max = max
    out.push(eff)
  }
  return out
}

// ---------- reading the sheets ----------

type Row = { n: number; get: (f: string) => string }
const SHEETS: Record<string, string[]> = {
  scenario: ['scenario', 'about', 'setup'],
  numbers: ['numbers', 'stats'],
  items: ['items', 'customers', 'things', 'people'],
  actions: ['actions', 'buttons', 'choices'],
  events: ['events', 'surprises'],
  rules: ['rules', 'over time'],
  results: ['results', 'outcomes'],
  skills: ['skills'],
  judged: ['judged', 'how they play', 'habits'],
  bands: ['bands', 'labels'],
  role: ['role', 'role test'],
}

function findSheet(wb: Workbook, key: string): string[][] | undefined {
  const want = SHEETS[key]
  for (const name of Object.keys(wb)) if (want.includes(norm(name))) return wb[name]
  return undefined
}

function table(rows: string[][] | undefined, cols: Record<string, string[]>, extra = false): { rows: Row[]; header: string[] } {
  if (!rows) return { rows: [], header: [] }
  const at = rows.findIndex((r) => r.filter((c) => (c ?? '').trim()).length >= 1)
  if (at < 0) return { rows: [], header: [] }
  const header = rows[at].map((h) => norm(h))
  const idx = new Map<string, number>()
  for (const [f, names] of Object.entries(cols)) {
    const i = header.findIndex((h) => names.includes(h))
    if (i >= 0) idx.set(f, i)
  }
  const out: Row[] = []
  for (let i = at + 1; i < rows.length; i++) {
    const r = rows[i] ?? []
    if (!r.some((c) => (c ?? '').trim())) continue
    if ((r[0] ?? '').trim().startsWith('#')) continue
    out.push({
      n: i + 1,
      get: (f) => {
        const j = idx.get(f) ?? (extra ? header.indexOf(norm(f)) : -1)
        return j >= 0 ? fix(r[j] ?? '') : ''
      },
    })
  }
  return { rows: out, header: rows[at].map((h) => fix(h ?? '')) }
}

const yes = (s: string, d = false) => (s === '' ? d : /^(y|yes|true|1|show|shown)/i.test(s.trim()))

function keyValues(rows: string[][] | undefined): Map<string, string> {
  const m = new Map<string, string>()
  for (const r of rows ?? []) {
    const k = norm(r[0])
    if (k && !k.startsWith('#') && r[1] !== undefined && fix(r[1])) m.set(k, fix(r[1]))
  }
  return m
}

export function compileWorkbook(wb: Workbook): Imported {
  const errors: string[] = []
  const notes: string[] = []
  const fail = (where: string, e: unknown) => errors.push(`${where}: ${e instanceof Problem ? e.message : 'Something is wrong here.'}`)

  // Scenario
  const setting = keyValues(findSheet(wb, 'scenario'))
  const pick = (...names: string[]) => { for (const n of names) { const v = setting.get(n); if (v !== undefined) return v } return undefined }
  const title = pick('title', 'name')
  const idRaw = pick('short name', 'id') ?? title
  if (!findSheet(wb, 'scenario')) errors.push('There is no "Scenario" sheet. Start from the template.')
  if (!title) errors.push('Scenario sheet: add a Title.')
  const brief = pick('intro', 'brief', 'what they read first')
  if (!brief) errors.push('Scenario sheet: add an Intro. It is what the person reads before the first decision.')
  const num = (v: string | undefined, d: number, what: string) => {
    if (v === undefined) return d
    const n = parseNumber(v)
    if (Number.isNaN(n)) { errors.push(`Scenario sheet: ${what} should be a number.`); return d }
    return n
  }
  const length: Json = {
    secondsPerDecision: num(pick('seconds per decision', 'seconds each'), 30, 'Seconds per decision'),
    min: num(pick('shortest run', 'shortest', 'fewest decisions'), 6, 'Shortest run'),
    max: num(pick('longest run', 'longest', 'most decisions'), 30, 'Longest run'),
    reference: num(pick('normal run', 'normal', 'usual decisions'), 12, 'Normal run'),
  }
  const parts = pick('stages', 'number of stages')
  if (parts !== undefined && parseNumber(parts) > 1) length.stages = { parts: parseNumber(parts), label: (pick('stage name') ?? 'Part').slice(0, 20) }

  // Numbers
  const stats: StatDef[] = []
  const world: Record<string, number> = {}
  const numbers = table(findSheet(wb, 'numbers'), {
    key: ['key', 'short name', 'id'], label: ['name', 'label'], scope: ['belongs to', 'scope'],
    shown: ['shown to candidate', 'shown', 'visible', 'shows to candidate', 'candidate sees it'], format: ['type', 'format', 'shown as'], start: ['starts at', 'start', 'starting value'],
  })
  if (!findSheet(wb, 'numbers')) errors.push('There is no "Numbers" sheet.')
  for (const r of numbers.rows) {
    const where = `Numbers, row ${r.n}`
    const key = r.get('key').replace(/[^a-zA-Z0-9]/g, '')
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,39}$/.test(key)) { errors.push(`${where}: the short name "${r.get('key')}" should be letters and digits only, starting with a letter.`); continue }
    if (stats.some((s) => s.key.toLowerCase() === key.toLowerCase())) { errors.push(`${where}: "${key}" is used twice.`); continue }
    const sc = norm(r.get('scope'))
    const scope = /\b(game|world|whole|overall)\b/.test(sc) ? 'world' : /\b(item|each|thing|customer|person|one)\b/.test(sc) ? 'thing' : null
    if (!scope) { errors.push(`${where}: "Belongs to" should say "each item" or "the whole game".`); continue }
    const fmt = norm(r.get('format')) || 'number'
    if (!['money', 'number', 'percent', 'text'].includes(fmt)) { errors.push(`${where}: Type should be money, number or percent.`); continue }
    stats.push({ key, label: r.get('label') || key, scope, format: fmt, visible: yes(r.get('shown')) })
    if (scope === 'world') {
      const v = r.get('start') === '' ? 0 : parseNumber(r.get('start'))
      if (Number.isNaN(v)) errors.push(`${where}: "Starts at" should be a number.`); else world[key] = v
    }
  }
  const statMap = new Map(stats.map((s) => [s.key.toLowerCase(), s]))

  // Names of actions and items, so other sheets can refer to them by their button or name.
  const actionRows = table(findSheet(wb, 'actions'), {
    id: ['id', 'short name'], label: ['button', 'name', 'label'], hint: ['hint', 'help'], applies: ['used on', 'applies to'],
    when: ['only when', 'when'], chance: ['chance it works', 'chance'], ok: ['if it works', 'works', 'what changes'], bad: ['if it does not', 'if it doesn t', 'if it doesnt', 'if it fails', 'otherwise'],
  })
  const actionIds = new Map<string, string>()
  const aid = (r: Row) => slug(r.get('id') || r.get('label'))
  for (const r of actionRows.rows) { const id = aid(r); actionIds.set(norm(id), id); actionIds.set(norm(r.get('label')), id); actionIds.set(norm(id.replace(/_/g, ' ')), id) }
  const itemRows = table(findSheet(wb, 'items'), { id: ['id', 'short name'], name: ['name'], note: ['note', 'about'], tags: ['tags', 'kind'] }, true)
  const itemIds = new Map<string, string>()
  const iid = (r: Row) => slug(r.get('id') || r.get('name'))
  for (const r of itemRows.rows) { itemIds.set(norm(iid(r)), iid(r)); itemIds.set(norm(r.get('name')), iid(r)) }
  const cx = new Ctx(statMap, actionIds, itemIds)

  // Items
  const things: Json[] = []
  const thingStats = stats.filter((s) => s.scope === 'thing')
  if (!findSheet(wb, 'items')) errors.push('There is no "Items" sheet. It lists the customers, tickets or tasks the person deals with.')
  for (const r of itemRows.rows) {
    const where = `Items, row ${r.n}`
    if (!r.get('name')) { errors.push(`${where}: add a Name.`); continue }
    const st: Json = {}
    for (const s of thingStats) {
      const raw = r.get(s.key) || r.get(s.label)
      if (raw === '') { st[s.key] = 0; continue }
      const range = /^(-?[\d.,]+[kmb%]?)\s*(?:to|-)\s*(-?[\d.,]+[kmb%]?)(?:\s*step\s*([\d.,]+[kmb%]?))?$/i.exec(raw)
      if (range) {
        const lo = parseNumber(range[1]); const hi = parseNumber(range[2]); const step = range[3] ? parseNumber(range[3]) : undefined
        if (Number.isNaN(lo) || Number.isNaN(hi) || hi < lo || (step !== undefined && !(step > 0))) { errors.push(`${where}, ${s.key}: "${raw}" is not a good range. Write it like 5-8 or 700k-1.2m step 50k.`); continue }
        st[s.key] = lo === hi ? lo : { min: lo, max: hi, ...(step ? { step } : {}) }
      } else {
        const n = parseNumber(raw)
        if (Number.isNaN(n)) { errors.push(`${where}, ${s.key}: "${raw}" should be a number or a range like 5-8.`); continue }
        st[s.key] = n
      }
    }
    const tags = r.get('tags').split(/[,;]/).map((t) => slug(t)).filter((t) => t && t !== 'x_')
    things.push({ id: iid(r), name: r.get('name'), ...(r.get('note') ? { note: r.get('note') } : {}), tags, stats: st })
  }

  // Actions
  const actions: Json[] = []
  if (!findSheet(wb, 'actions')) errors.push('There is no "Actions" sheet. It lists the buttons the person can press.')
  for (const r of actionRows.rows) {
    const where = `Actions, row ${r.n}`
    try {
      if (!r.get('label')) throw new Problem('add the Button text.')
      const used = norm(r.get('applies'))
      const applies = /\b(game|world|whole|overall|no one|none)\b/.test(used) ? 'world' : /\b(item|each|thing|customer|person|one|a)\b/.test(used) || used === '' ? 'thing' : null
      if (!applies) throw new Problem('"Used on" should say "item" or "game".')
      const a: Json = { id: aid(r), label: r.get('label'), applies }
      if (r.get('hint')) a.hint = r.get('hint')
      if (r.get('when')) a.when = parseCond(r.get('when'), cx)
      const ok = parseEffects(r.get('ok'), cx)
      const bad = parseEffects(r.get('bad'), cx)
      if (r.get('chance')) {
        const c = parseExpr(r.get('chance'), cx)
        a.effects = [{ chance: c, then: ok, ...(bad.length ? { else: bad } : {}) }]
      } else {
        if (bad.length) throw new Problem('you filled "If it does not" but left "Chance it works" empty.')
        a.effects = ok
      }
      actions.push(a)
    } catch (e) { fail(where, e) }
  }

  // Events
  const events: Json[] = []
  const evTable = table(findSheet(wb, 'events'), {
    id: ['id', 'short name'], from: ['from', 'from %', 'earliest', 'from % of the run'], to: ['to', 'to %', 'latest', 'to % of the run'], chance: ['chance', 'chance %'],
    about: ['about', 'happens to'], when: ['only when', 'when'], text: ['message', 'what they read', 'text'], ef: ['what changes', 'effects'],
  })
  for (const r of evTable.rows) {
    const where = `Events, row ${r.n}`
    try {
      const e: Json = { id: slug(r.get('id') || r.get('text') || `event${r.n}`) }
      const frac = (v: string, what: string) => {
        const n = parseNumber(v)
        if (Number.isNaN(n)) throw new Problem(`${what} should be a number like 25%.`)
        return n > 1 ? n / 100 : n
      }
      if (r.get('from') || r.get('to')) e.during = { from: r.get('from') ? frac(r.get('from'), 'From') : 0, to: r.get('to') ? frac(r.get('to'), 'To') : 1 }
      e.chance = r.get('chance') ? frac(r.get('chance'), 'Chance') : 1
      const about = fix(r.get('about'))
      const an = norm(about)
      if (!an || an === 'none' || an === 'the game' || an === 'game') e.target = 'none'
      else if (an === 'random' || an === 'anyone' || an === 'any') e.target = 'random'
      else if (/^tag\b/.test(an)) e.target = { tag: slug(about.replace(/^tag[: ]*/i, '')) }
      else if (itemIds.has(an)) e.target = { thing: itemIds.get(an) }
      else throw new Problem(`"About" says "${about}". Use "none", "random", "tag fleet" or the name of one item.`)
      if (r.get('when')) e.when = parseCond(r.get('when'), cx)
      if (r.get('text')) e.text = sayText(r.get('text'), cx)
      e.effects = parseEffects(r.get('ef'), cx)
      events.push(e)
    } catch (err) { fail(where, err) }
  }

  // Rules
  const rules: Json[] = []
  for (const r of table(findSheet(wb, 'rules'), { id: ['id', 'short name'], when: ['only when', 'when'], ef: ['what changes', 'effects'] }).rows) {
    const where = `Rules, row ${r.n}`
    try {
      const rule: Json = { id: slug(r.get('id') || `rule${r.n}`) }
      if (r.get('when')) rule.when = parseCond(r.get('when'), cx)
      rule.effects = parseEffects(r.get('ef'), cx)
      rules.push(rule)
    } catch (err) { fail(where, err) }
  }

  // Results (what counts at the end)
  const outcomes: Json[] = []
  if (!findSheet(wb, 'results')) errors.push('There is no "Results" sheet. It says what counts at the end, like sales made.')
  for (const r of table(findSheet(wb, 'results'), { id: ['id', 'short name'], name: ['name', 'label'], measure: ['measure', 'value', 'what is counted'], weight: ['weight'], worst: ['worst', 'floor', 'lowest', 'zero points at'], best: ['best', 'ceiling', 'highest', 'full marks at'] }).rows) {
    const where = `Results, row ${r.n}`
    try {
      const f = parseNumber(r.get('worst') || '0'); const c = parseNumber(r.get('best'))
      if (Number.isNaN(f) || Number.isNaN(c)) throw new Problem('"Worst" and "Best" should be numbers.')
      const w = r.get('weight') ? parseNumber(r.get('weight')) : 1
      outcomes.push({ id: slug(r.get('id') || r.get('name')), label: r.get('name'), value: parseExpr(r.get('measure'), cx), weight: w > 0 ? w : 1, floor: f, ceiling: c })
    } catch (err) { fail(where, err) }
  }

  // Skills and how they are judged
  const skills: Json[] = []
  const skillIds = new Map<string, string>()
  for (const r of table(findSheet(wb, 'skills'), { id: ['id', 'short name'], name: ['name', 'label'], weight: ['weight'], worst: ['worst', 'floor', 'lowest'], best: ['best', 'ceiling', 'highest'] }).rows) {
    const where = `Skills, row ${r.n}`
    const f = parseNumber(r.get('worst') || '0'); const c = parseNumber(r.get('best'))
    if (!r.get('name')) { errors.push(`${where}: add a Name.`); continue }
    if (Number.isNaN(f) || Number.isNaN(c)) { errors.push(`${where}: "Worst" and "Best" should be numbers (points).`); continue }
    const id = slug(r.get('id') || r.get('name'))
    skillIds.set(norm(id), id); skillIds.set(norm(r.get('name')), id)
    const w = r.get('weight') ? parseNumber(r.get('weight')) : 1
    skills.push({ id, label: r.get('name'), weight: w > 0 ? w : 1, floor: f, ceiling: c })
  }
  const behaviours: Json[] = []
  for (const r of table(findSheet(wb, 'judged'), { skill: ['skill'], action: ['action', 'button', 'when they press'], when: ['only when', 'when'], points: ['points'] }).rows) {
    const where = `Judged, row ${r.n}`
    try {
      const sid = skillIds.get(norm(r.get('skill')))
      if (!sid) throw new Problem(`there is no skill called "${r.get('skill')}" in the Skills sheet.`)
      const parts: unknown[] = []
      if (r.get('action')) { const id = actionIds.get(norm(r.get('action'))); if (!id) throw new Problem(`there is no button called "${r.get('action')}".`); parts.push({ action: id }) }
      if (r.get('when')) parts.push(parseCond(r.get('when'), cx))
      if (!parts.length) throw new Problem('say which button, or a condition, or both.')
      const pts = parseNumber(r.get('points'))
      if (Number.isNaN(pts)) throw new Problem('"Points" should be a number, like 1 or -1.')
      behaviours.push({ skill: sid, when: parts.length === 1 ? parts[0] : { all: parts }, points: pts })
    } catch (err) { fail(where, err) }
  }

  const bands = table(findSheet(wb, 'bands'), { label: ['label', 'name'], min: ['from', 'from score', 'min'] }).rows
    .map((r) => ({ min: parseNumber(r.get('min')), label: r.get('label') }))
    .filter((b) => b.label && !Number.isNaN(b.min))

  const scoring: Json = { outcomeWeight: 0.6, outcomes, skills, behaviours }
  const rs = pick('results share', 'share from results', 'results count for')
  if (rs !== undefined) { const n = parseNumber(rs); if (Number.isNaN(n)) errors.push('Scenario sheet: "Results share" should be a number like 60%.'); else scoring.outcomeWeight = n > 1 ? n / 100 : n }
  if (pick('scale with length') !== undefined) scoring.scaleWithLength = yes(pick('scale with length')!, true)
  if (bands.length) scoring.bands = bands
  const sT = pick('strongest line'); const wT = pick('weakest line')
  if (sT) scoring.strongestText = sT
  if (wT) scoring.weakestText = wT

  const scenario: Json = {
    schemaVersion: 1, id: slug(idRaw ?? 'scenario'), version: 1, title: title ?? '', brief: brief ?? '', length,
    stats: stats.map((s) => ({ key: s.key, label: s.label, scope: s.scope, format: s.format, visible: s.visible })),
    world, things, actions, events, rules, scoring,
  }

  // Role (optional): lets the same file set up the role test.
  let role: RoleInfo | undefined
  const rsheet = findSheet(wb, 'role')
  if (rsheet) {
    const k = keyValues(rsheet)
    const g = (...n: string[]) => { for (const x of n) { const v = k.get(x); if (v) return v } return '' }
    const name = g('role', 'role name', 'name')
    if (!name) errors.push('Role sheet: add the Role name.')
    const lv = norm(g('level')) || 'mid'
    const minutes = g('usual minutes', 'minutes') ? parseNumber(g('usual minutes', 'minutes')) : 15
    if (Number.isNaN(minutes)) errors.push('Role sheet: Usual minutes should be a number.')
    role = {
      name, slug: (g('role short name', 'short name') || name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60),
      area: g('area') || 'General', level: ['junior', 'mid', 'senior'].includes(lv) ? lv : 'mid',
      aliases: g('other names', 'aliases').split(/[,;]/).map((a) => a.trim()).filter(Boolean),
      minutes: Number.isNaN(minutes) ? 15 : minutes, weight: g('weight') ? Math.max(1, parseNumber(g('weight')) || 1) : 1,
    }
  }

  if (errors.length) return { ok: false, errors }
  return { ok: true, scenario, role, notes }
}

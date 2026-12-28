import initSqlJs from 'sql.js'
import type { Database } from 'sql.js'
import { brief } from './compare'
import { tally } from './js'
import type { CheckResult, RunResult, SqlProblem } from './problem'

type Rows = { columns: string[]; values: unknown[][] }
const MAX_ROWS = 500

/** One SELECT only. Writes, PRAGMA, ATTACH and extra statements are refused before anything runs. */
export function checkQuery(sql: string): string | null {
  const s = sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/;+\s*$/, '')
  if (!s) return 'Write a query first.'
  if (s.includes(';')) return 'Use one query only.'
  if (!/^(select|with)\b/i.test(s)) return 'Start with SELECT.'
  if (/\b(attach|detach|pragma|insert|update|delete|drop|create|alter|replace|vacuum|load_extension)\b/i.test(s)) return 'Only reading is allowed: no changes to the data.'
  return null
}

function ask(db: Database, sql: string): Rows {
  const r = db.exec(sql)
  return r.length ? { columns: r[0].columns, values: r[0].values.slice(0, MAX_ROWS) as unknown[][] } : { columns: [], values: [] }
}
const norm = (v: unknown) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)
const key = (r: unknown[]) => JSON.stringify(r.map(norm))

function sameRows(a: Rows, b: Rows, ordered: boolean): boolean {
  if (a.columns.length !== b.columns.length || a.values.length !== b.values.length) return false
  const x = a.values.map(key), y = b.values.map(key)
  if (ordered) return x.every((k, i) => k === y[i])
  return JSON.stringify([...x].sort()) === JSON.stringify([...y].sort())
}

/**
 * Runs a candidate's query on an in-memory SQLite database (WebAssembly, no files or network).
 * Each check builds a fresh database from the setup plus its own extra rows, runs the reference query for the
 * expected answer, and compares rows. The caller must run this in a worker it can stop, since SQLite cannot be interrupted.
 */
export async function runSql(query: string, p: SqlProblem, only?: 'visible'): Promise<RunResult> {
  const bad = checkQuery(query)
  if (bad) return tally([], [], bad)
  const SQL = await initSqlJs()
  const checks: CheckResult[] = []
  for (const [index, t] of p.tests.entries()) {
    if (only === 'visible' && t.hidden) continue
    const base = { index, name: t.name ?? `Check ${index + 1}`, hidden: t.hidden, weight: t.weight }
    const db = new SQL.Database()
    try {
      db.exec(p.setup + ';\n' + t.extra)
      db.exec('PRAGMA query_only = ON; PRAGMA max_page_count = 4000;')
      const want = ask(db, p.solution)
      let got: Rows
      try { got = ask(db, query) } catch (e) {
        checks.push({ ...base, status: 'error', detail: t.hidden ? undefined : { message: String((e as Error).message).slice(0, 200) } })
        continue
      }
      const ok = sameRows(got, want, p.ordered)
      checks.push({ ...base, status: ok ? 'pass' : 'fail', detail: ok || t.hidden ? undefined : { expected: brief({ columns: want.columns, rows: want.values.slice(0, 10) }), got: brief({ columns: got.columns, rows: got.values.slice(0, 10) }) } })
    } finally { db.close() }
  }
  return tally(checks, [])
}

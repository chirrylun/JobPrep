/** Compares two JSON values. Numbers can differ by `tolerance`; lists can be unordered. */
export function same(a: unknown, b: unknown, o: { tolerance: number; unordered: boolean }): boolean {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= o.tolerance
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false
    if (!o.unordered) return a.every((x, i) => same(x, b[i], o))
    const rest = [...b]
    for (const x of a) {
      const i = rest.findIndex((y) => same(x, y, o))
      if (i < 0) return false
      rest.splice(i, 1)
    }
    return true
  }
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const ka = Object.keys(a), kb = Object.keys(b)
    return ka.length === kb.length && ka.every((k) => k in b && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], o))
  }
  return a === b
}

/** Cuts a value down so a wrong answer can be shown without sending a huge result. */
export function brief(v: unknown, max = 300): unknown {
  const s = JSON.stringify(v)
  return s !== undefined && s.length > max ? s.slice(0, max) + '…' : v
}

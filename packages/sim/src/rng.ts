// Seeded random numbers. Every draw is a pure function of (seed, draw number),
// so an attempt can be replayed exactly from its seed and its list of actions.

function mix(a: number): number {
  a = (a + 0x6d2b79f5) | 0
  let t = Math.imul(a ^ (a >>> 15), 1 | a)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** The n-th random number (0 up to but not including 1) for this seed. */
export function draw(seed: number, n: number): number {
  return mix((seed ^ Math.imul(n + 1, 0x9e3779b1)) | 0)
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 0xffffffff) >>> 0
}

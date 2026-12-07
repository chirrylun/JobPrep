export const input =
  'w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-base outline-none focus:border-ink'

export const KIND_LABEL = { mcq: 'Multiple choice', code: 'Code', written: 'Written' } as const
export const LEVELS = ['entry', 'junior', 'mid', 'senior', 'lead'] as const
export const TRACKS = ['frontend', 'backend', 'data-analyst'] as const
export const STATUSES = ['draft', 'published', 'archived'] as const

export const csv = (s: string) =>
  s.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 8)

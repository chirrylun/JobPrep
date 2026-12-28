/** One size and style for every skill pill, so lists look the same everywhere. */
export const pill = (on: boolean) =>
  `rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${on ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`

const WORD = ['', 'Easy', 'Medium', 'Hard']

/** Plain-text version for places that cannot hold markup, such as a select option. */
export const starText = (level: number) => {
  const n = Math.min(3, Math.max(1, Math.round(level) || 1))
  return `${'★'.repeat(n)}${'☆'.repeat(3 - n)} ${WORD[n]}`
}

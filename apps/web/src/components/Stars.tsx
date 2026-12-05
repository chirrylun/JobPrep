const WORD = ['', 'Easy', 'Medium', 'Hard']
const PATH = 'M10 1.6l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.2l-4.94 2.6.94-5.5-4-3.9 5.53-.8z'

/** Difficulty as 1-3 stars, with the word beside them. Used wherever a question's difficulty shows. */
export default function Stars({ level, word = true, size = 14, className = '' }: { level: number; word?: boolean; size?: number; className?: string }) {
  const n = Math.min(3, Math.max(1, Math.round(level) || 1))
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${className}`} role="img" aria-label={`${WORD[n]}, ${n} of 3 stars`}>
      <span className="inline-flex gap-px" aria-hidden="true">
        {[1, 2, 3].map((k) => (
          <svg key={k} width={size} height={size} viewBox="0 0 20 20">
            <path d={PATH} className={k <= n ? 'fill-star' : 'fill-current opacity-20'} />
          </svg>
        ))}
      </span>
      {word && <span aria-hidden="true">{WORD[n]}</span>}
    </span>
  )
}

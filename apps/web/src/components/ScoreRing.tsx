/** A score as a ring that fills up. Green when it is good, orange while there is room to grow. */
export default function ScoreRing({ percent, size = 140 }: { percent: number; size?: number }) {
  const stroke = Math.max(10, Math.round(size * 0.09))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const color = percent >= 60 ? 'var(--color-leaf)' : 'var(--color-accent)'
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${percent} percent`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-chip)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${(c * Math.max(percent, 2)) / 100} ${c}`} style={{ transition: 'stroke-dasharray .8s ease-out' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <span className="font-extrabold leading-none tracking-tight" style={{ fontSize: size * 0.3 }}>{percent}<span className="text-muted" style={{ fontSize: size * 0.14 }}>%</span></span>
      </div>
    </div>
  )
}

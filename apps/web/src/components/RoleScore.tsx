import type { ScoreResult } from '../lib/tests'
import { MISSING_BAND } from '../lib/tests'

const tone = (band: string) =>
  band === 'Strong' ? 'bg-leaf-soft text-leaf'
  : band === MISSING_BAND ? 'bg-accent-soft text-accent'
  : band === 'Consider' ? 'bg-chip text-ink'
  : 'bg-chip text-muted'

export function BandChip({ band }: { band: string }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${tone(band)}`}>{band}</span>
}

const shown = (v: number | null, unit: string) =>
  v === null ? 'no answer' : unit === '₦' ? `₦${v.toLocaleString('en-NG')}` : `${v.toLocaleString('en-NG')} ${unit}`

/** How a person did on a ready-made role test: what is missing, what they said, and each area. Opens on tap. */
export function ScoreDetail({ result }: { result: ScoreResult }) {
  if (result.sim) return <SimDetail result={result} />
  return (
    <details className="mt-3 rounded-2xl bg-chip px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold">See the breakdown</summary>
      {result.missing.length > 0 && (
        <div className="mt-3">
          <p className="text-sm font-bold text-accent">Missing a must-have</p>
          <ul className="mt-1 list-disc pl-5 text-sm">{result.missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      <ul className="mt-3 space-y-2">
        {[...result.competencies].sort((a, b) => b.weight - a.weight).map((c) => (
          <li key={c.key}>
            <div className="flex justify-between gap-3 text-sm"><span className="font-semibold">{c.name}</span><span className="text-muted">{Math.round(c.ratio * 100)}%</span></div>
            <div className="mt-1 h-1.5 rounded-full bg-white"><div className="h-1.5 rounded-full bg-ink" style={{ width: `${Math.round(c.ratio * 100)}%` }} /></div>
          </li>
        ))}
      </ul>
      {result.claims.length > 0 && (
        <div className="mt-3 text-sm">
          <p className="font-semibold">What they said about themselves</p>
          <ul className="mt-1 space-y-0.5">
            {result.claims.map((c) => <li key={c.label}>{c.label}: <span className="font-semibold">{shown(c.value, c.unit)}</span>{c.needed ? <span className="text-muted"> (you need {shown(c.needed, c.unit)})</span> : null}</li>)}
          </ul>
          <p className="mt-1 text-xs text-muted">These are claimed by the applicant. Verify them at the interview.</p>
        </div>
      )}
    </details>
  )
}

const mins = (sec: number) => (sec < 90 ? `${sec} seconds` : `${Math.round(sec / 60)} minutes`)

/** A simulation result for the recruiter: the score, each skill, and how the test was handled. */
function SimDetail({ result }: { result: ScoreResult }) {
  const h = result.handling
  const skills = [...result.competencies].sort((a, b) => b.ratio - a.ratio)
  return (
    <details className="mt-3 rounded-2xl bg-chip px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold">See the result · {Math.round(result.overall)} out of 100</summary>
      <p className="mt-3 text-sm text-muted">Strong is 75 and above. Consider is 55 to 74. Reserve is below 55.</p>
      <ul className="mt-3 space-y-2">
        {skills.map((c) => (
          <li key={c.key}>
            <div className="flex justify-between gap-3 text-sm"><span className="font-semibold">{c.name}</span><span className="text-muted">{Math.round(c.ratio * 100)}</span></div>
            <div className="mt-1 h-1.5 rounded-full bg-white"><div className="h-1.5 rounded-full bg-ink" style={{ width: `${Math.round(c.ratio * 100)}%` }} /></div>
          </li>
        ))}
      </ul>
      {h && h.used_seconds !== null && (
        <div className="mt-4 text-sm">
          <p className="font-semibold">How the test was handled</p>
          <p className="mt-1 text-muted">
            {h.finished ? 'Made every decision' : 'Time ran out before every decision was made'}
            {h.allowed_seconds ? `, using ${mins(h.used_seconds)} of ${mins(h.allowed_seconds)}.` : '.'}
          </p>
        </div>
      )}
    </details>
  )
}

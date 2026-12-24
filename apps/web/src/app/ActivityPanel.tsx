import { useEffect, useMemo, useRef, useState } from 'react'
import type { Activity } from '../lib/candidates'

const WEEKS = 53
const DAY = 86_400_000
const key = (t: number) => new Date(t).toISOString().slice(0, 10)
const SHADE = ['bg-chip', 'bg-leaf/25', 'bg-leaf/50', 'bg-leaf/75', 'bg-leaf']
const level = (n: number) => (n <= 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : n <= 4 ? 3 : 4)

/** Practice days laid out like GitHub's contribution graph: one column per week, one square per day. */
function Heatmap({ days }: { days: Activity['days'] }) {
  const scroller = useRef<HTMLDivElement>(null)
  const [now] = useState(() => Date.now())
  const { cols, months, current, longest } = useMemo(() => {
    const counts = new Map(days.map((x) => [x.d, x.n]))
    const today = Date.parse(key(now))
    const start = today - ((today / DAY + 4) % 7) * DAY - (WEEKS - 1) * 7 * DAY // back to a Sunday
    const cols: { date: string; n: number; future: boolean }[][] = []
    const months: { at: number; label: string }[] = []
    let last = -1
    for (let w = 0; w < WEEKS; w++) {
      const col = []
      for (let d = 0; d < 7; d++) {
        const t = start + (w * 7 + d) * DAY
        col.push({ date: key(t), n: counts.get(key(t)) ?? 0, future: t > today })
      }
      const m = new Date(start + w * 7 * DAY).getUTCMonth()
      if (m !== last && w < WEEKS - 2) {
        // The first column is often the last week of a month, so its label would sit on top of the next one. Keep the later label.
        if (months.length && w - months[months.length - 1].at < 3) months.pop()
        months.push({ at: w, label: new Date(start + w * 7 * DAY).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }) })
      }
      last = m
      cols.push(col)
    }
    // Streaks count back from today (yesterday still counts if today is empty).
    let current = 0, longest = 0, run = 0
    const flat = cols.flat().filter((c) => !c.future)
    flat.forEach((c) => { run = c.n > 0 ? run + 1 : 0; longest = Math.max(longest, run) })
    let i = flat.length - 1
    if (flat[i] && flat[i].n === 0) i--
    while (i >= 0 && flat[i].n > 0) { current++; i-- }
    return { cols, months, current, longest }
  }, [days, now])
  useEffect(() => { scroller.current?.scrollTo({ left: scroller.current.scrollWidth }) }, [])

  return (
    <div>
      <div ref={scroller} className="overflow-x-auto pb-1">
        <div className="inline-block min-w-max">
          <div className="relative mb-1 h-4 text-xs text-muted" aria-hidden="true">
            {months.map((m) => <span key={m.at} className="absolute" style={{ left: m.at * 14 }}>{m.label}</span>)}
          </div>
          <div className="flex gap-[3px]" role="img" aria-label={`Practice sessions over the last year. Current streak ${current} days.`}>
            {cols.map((col, i) => (
              <div key={i} className="flex flex-col gap-[3px]">
                {col.map((c) => (
                  <span key={c.date} title={c.future ? undefined : `${c.n === 0 ? 'No practice' : `${c.n} practice${c.n === 1 ? '' : 's'}`} on ${new Date(c.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}`}
                    className={`block h-[11px] w-[11px] rounded-[3px] ${c.future ? 'opacity-0' : SHADE[level(c.n)]}`} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span><span className="font-bold text-ink">{current}</span> day streak · longest <span className="font-bold text-ink">{longest}</span></span>
        <span className="flex items-center gap-1" aria-hidden="true">Less {SHADE.map((s) => <span key={s} className={`block h-[11px] w-[11px] rounded-[3px] ${s}`} />)} More</span>
      </div>
    </div>
  )
}

const when = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** Practice calendar and the real tests taken. Used on a seeker's own progress page and on a recruiter's candidate view. */
export default function ActivityPanel({ data, who = 'You', showTests = true }: { data: Activity; who?: string; showTests?: boolean }) {
  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm text-muted"><span className="font-bold text-ink">{data.total}</span> practice test{data.total === 1 ? '' : 's'} finished on <span className="font-bold text-ink">{data.active_days}</span> day{data.active_days === 1 ? '' : 's'} in the last year</p>
        <div className="mt-3"><Heatmap days={data.days} /></div>
      </div>
      {showTests && <div>
        <p className="text-xs font-bold uppercase tracking-wide text-muted">Real recruiter tests taken</p>
        {data.tests.length === 0 ? <p className="mt-2 text-sm text-muted">{who === 'You' ? 'No real tests yet. Tests from recruiters show up here.' : `${who} has not taken a real test yet.`}</p> : (
          <ul className="mt-2 divide-y divide-line">
            {data.tests.slice(0, 10).map((t, i) => (
              <li key={i} className="flex items-center gap-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{t.title}</p>
                  <p className="text-xs text-muted">{t.recruiter ? 'Recruiter test' : 'Timed test'} · {when(t.at)}</p>
                </div>
                <span className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-chip sm:block"><span className={`block h-full ${t.passed ? 'bg-leaf' : 'bg-ink/30'}`} style={{ width: `${t.percent ?? 0}%` }} /></span>
                <span className="w-10 text-right font-extrabold">{t.percent ?? 0}%</span>
              </li>
            ))}
          </ul>
        )}
      </div>}
    </div>
  )
}

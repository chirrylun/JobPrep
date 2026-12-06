import { Link } from 'react-router-dom'
import { splitTopics } from '../lib/candidates'
import type { TopicStat } from '../lib/candidates'

function Bars({ list, tone }: { list: TopicStat[]; tone: 'good' | 'weak' }) {
  return (
    <ul className="space-y-3">
      {list.map((t) => (
        <li key={t.topic}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-semibold capitalize">{t.topic}</span>
            <span className="text-muted">{t.percent}% · {t.right}/{t.asked}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-chip" role="img" aria-label={`${t.topic}: ${t.percent}% correct`}>
            <div className={`h-2 rounded-full ${tone === 'good' ? 'bg-leaf' : 'bg-accent'}`} style={{ width: `${Math.max(4, t.percent)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Which topics someone answers best, and which need work. Needs 3 answered questions on a topic to count. */
export default function TopicsPanel({ topics, who = 'You', practise = false }: { topics: TopicStat[]; who?: string; practise?: boolean }) {
  if (topics.length === 0) {
    return <p className="text-sm text-muted">{who === 'You' ? 'Finish a test and the topics you know best, and the ones that need work, show up here. A topic needs three answered questions to count.' : 'Not enough finished tests to tell yet.'}</p>
  }
  const { strong, weak } = splitTopics(topics)
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <div>
        <p className="mb-3 text-xs font-bold uppercase tracking-wide text-leaf">Strongest</p>
        <Bars list={strong} tone="good" />
      </div>
      <div>
        <p className="mb-3 text-xs font-bold uppercase tracking-wide text-accent">Needs work</p>
        {weak.length > 0 ? <Bars list={weak} tone="weak" /> : <p className="text-sm text-muted">{who === 'You' ? 'Nothing stands out as weak yet. Nice.' : 'Nothing stands out as weak.'}</p>}
        {practise && weak.length > 0 && <p className="mt-3 text-sm"><Link to="/app/practise" className="font-semibold underline">Practise these</Link></p>}
      </div>
    </div>
  )
}

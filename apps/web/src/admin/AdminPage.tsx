import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useIsAdmin } from '../lib/admin'
import QuestionsTab from './QuestionsTab'
import TemplatesTab from './TemplatesTab'
import TestsTab from './TestsTab'

const TABS = [
  { id: 'questions', label: 'Questions' },
  { id: 'templates', label: 'Templates' },
  { id: 'tests', label: 'Tests' },
] as const

export default function AdminPage() {
  const admin = useIsAdmin()
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('questions')

  if (admin.isLoading) return <p className="text-muted">Loading…</p>
  if (!admin.data) return <Navigate to="/app" replace />

  return (
    <div className="fade-up">
      <h1 className="text-4xl leading-[1.05]">Question bank</h1>
      <p className="mt-2 text-lg text-muted">Write questions, shape templates, generate tests.</p>
      <div role="tablist" aria-label="Admin sections" className="mt-6 inline-flex rounded-full bg-chip p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-full px-5 py-2 text-sm font-semibold transition ${tab === t.id ? 'bg-ink text-paper' : 'text-muted hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-6">
        {tab === 'questions' ? <QuestionsTab /> : tab === 'templates' ? <TemplatesTab /> : <TestsTab />}
      </div>
    </div>
  )
}

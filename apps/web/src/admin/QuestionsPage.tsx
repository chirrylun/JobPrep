import type { ReactNode } from 'react'
import QuestionsTab from './QuestionsTab'
import TemplatesTab from './TemplatesTab'
import TestsTab from './TestsTab'

const wrap = (title: string, sub: string, body: ReactNode) => (
  <div className="fade-up">
    <h1 className="text-4xl leading-[1.05]">{title}</h1>
    <p className="mt-2 text-lg text-muted">{sub}</p>
    <div className="mt-6">{body}</div>
  </div>
)

export const QuestionsPage = () => wrap('Questions', 'The bank every test is made from.', <QuestionsTab />)
export const TemplatesPage = () => wrap('Templates', 'Recipes for building tests, one step at a time.', <TemplatesTab />)
export const TestsPage = () => wrap('Tests', 'Tests made from templates.', <TestsTab />)

import { SKILLS } from './skillLists'

/** One role inside a category. `pack` is the ready-made test for it, when we have one. `skills` are what people list on their profile. */
export type RoleDef = { id: string; label: string; pack?: string; aliases?: string[]; skills: string[] }
export type Category = { id: string; label: string; hint: string; roles: RoleDef[] }

const uniq = (a: string[]) => [...new Set(a)]

/** The groups of work recruiters hire for. Frontend and backend sit under software engineering. */
export const CATEGORIES: Category[] = [
  { id: 'software', label: 'Software engineering', hint: 'Frontend, backend, mobile and more', roles: [
    { id: 'frontend', label: 'Frontend developer', aliases: ['frontend', 'front end', 'react developer', 'ui developer'], skills: SKILLS.frontend },
    { id: 'backend', label: 'Backend developer', pack: 'backend-developer', aliases: ['backend', 'back end', 'api developer', 'node developer'], skills: SKILLS.backend },
    { id: 'fullstack', label: 'Full-stack developer', aliases: ['full stack', 'fullstack', 'software engineer', 'web developer'], skills: uniq([...SKILLS.frontend, ...SKILLS.backend]) },
    { id: 'mobile', label: 'Mobile developer', aliases: ['android', 'ios', 'flutter', 'react native'], skills: ['React Native', 'Flutter', 'Swift', 'Kotlin', 'Android', 'iOS', 'TypeScript', 'REST APIs', 'Firebase', 'App store publishing', 'Testing', 'Git & GitHub'] },
    { id: 'devops', label: 'DevOps engineer', aliases: ['devops', 'cloud engineer', 'site reliability'], skills: ['Linux', 'Docker', 'Kubernetes', 'CI/CD', 'Cloud (AWS, GCP...)', 'Terraform', 'Monitoring', 'Networking', 'Security', 'Scripting', 'Git & GitHub'] },
    { id: 'qa', label: 'QA tester', aliases: ['qa', 'quality assurance', 'software tester'], skills: ['Manual testing', 'Test cases', 'Bug reports', 'API testing', 'Cypress', 'Playwright', 'Selenium', 'SQL', 'Git & GitHub'] },
  ] },
  { id: 'data', label: 'Data and analytics', hint: 'Analysis, reports and machine learning', roles: [
    { id: 'data-analyst', label: 'Data analyst', aliases: ['data analyst', 'business analyst', 'bi analyst'], skills: SKILLS['data-analyst'] },
    { id: 'data-scientist', label: 'Data scientist', aliases: ['data scientist', 'machine learning'], skills: ['Python (pandas)', 'Statistics', 'Machine learning', 'SQL', 'Data cleaning', 'Data storytelling', 'R', 'A/B testing', 'Git & GitHub'] },
    { id: 'data-engineer', label: 'Data engineer', aliases: ['data engineer'], skills: ['SQL', 'Python', 'Data pipelines', 'Airflow', 'Spark', 'Data warehouses', 'Cloud (AWS, GCP...)', 'Docker', 'Git & GitHub'] },
  ] },
  { id: 'sales', label: 'Sales and business development', hint: 'Winning and keeping customers', roles: [
    { id: 'sales-lead', label: 'Sales Lead', pack: 'sales-lead', aliases: ['sales lead', 'sales manager', 'head of sales'], skills: ['Prospecting', 'Closing deals', 'Negotiation', 'Pipeline management', 'Collecting payments', 'Sales targets', 'CRM tools', 'Team leadership'] },
    { id: 'sales-rep', label: 'Sales representative', aliases: ['sales rep', 'sales executive', 'sales agent', 'sales associate'], skills: ['Prospecting', 'Cold calling', 'Closing deals', 'Negotiation', 'Customer relationships', 'CRM tools', 'Product knowledge', 'Follow-ups'] },
    { id: 'business-development', label: 'Business development', aliases: ['business development', 'bd manager', 'partnerships'], skills: ['Finding partners', 'Negotiation', 'Presentations', 'Market research', 'Proposals', 'Relationship building', 'CRM tools'] },
    { id: 'account-manager', label: 'Account manager', aliases: ['account manager', 'key account', 'customer success'], skills: ['Customer relationships', 'Upselling', 'Renewals', 'Problem solving', 'Reporting', 'CRM tools', 'Communication'] },
  ] },
  { id: 'marketing', label: 'Marketing and content', hint: 'Getting people to notice and buy', roles: [
    { id: 'digital-marketer', label: 'Digital marketer', aliases: ['digital marketing', 'marketing manager', 'growth'], skills: ['Social media ads', 'Google Ads', 'Email marketing', 'SEO', 'Analytics', 'Campaign planning', 'Copywriting', 'Budgeting'] },
    { id: 'content-writer', label: 'Content writer', aliases: ['content writer', 'copywriter', 'content creator'], skills: ['Writing', 'Editing', 'SEO writing', 'Research', 'Storytelling', 'Social media posts', 'Brand voice'] },
    { id: 'social-media-manager', label: 'Social media manager', aliases: ['social media', 'community manager'], skills: ['Content calendars', 'Instagram', 'TikTok', 'X (Twitter)', 'LinkedIn', 'Community replies', 'Analytics', 'Video editing'] },
  ] },
  { id: 'operations', label: 'Management and operations', hint: 'Running teams, projects and daily work', roles: [
    { id: 'general-manager', label: 'General Manager', pack: 'general-manager', aliases: ['general manager', 'managing director', 'branch manager', 'store manager', 'business manager'], skills: ['Setting priorities', 'Delegating', 'Managing money', 'Leading people', 'Problem solving', 'Reporting', 'Hiring', 'Customer care'] },
    { id: 'operations-manager', label: 'Operations manager', aliases: ['operations manager', 'operations'], skills: ['Process improvement', 'Planning', 'Managing suppliers', 'Stock control', 'Leading people', 'Budgeting', 'Reporting'] },
    { id: 'project-manager', label: 'Project manager', aliases: ['project manager', 'product manager', 'scrum master'], skills: ['Planning', 'Timelines', 'Budgeting', 'Managing risks', 'Stakeholder updates', 'Agile', 'Communication', 'Tools like Trello or Jira'] },
    { id: 'logistics', label: 'Logistics coordinator', aliases: ['logistics', 'dispatch', 'supply chain', 'warehouse'], skills: ['Route planning', 'Stock control', 'Dispatch', 'Supplier follow-up', 'Record keeping', 'Problem solving'] },
  ] },
  { id: 'finance', label: 'Finance and accounting', hint: 'Money, books and reports', roles: [
    { id: 'accountant', label: 'Accountant', aliases: ['accountant', 'finance officer', 'finance manager'], skills: ['Bookkeeping', 'Financial reports', 'Tax filing', 'Budgeting', 'Payroll', 'Excel or Google Sheets', 'QuickBooks or Zoho Books', 'Reconciliation'] },
    { id: 'financial-analyst', label: 'Financial analyst', aliases: ['financial analyst', 'finance analyst'], skills: ['Financial modelling', 'Forecasting', 'Excel or Google Sheets', 'Reporting', 'Budgeting', 'Data analysis', 'Presenting numbers'] },
    { id: 'auditor', label: 'Auditor', aliases: ['auditor', 'compliance'], skills: ['Audit planning', 'Risk checks', 'Reconciliation', 'Compliance', 'Report writing', 'Excel or Google Sheets'] },
  ] },
  { id: 'design', label: 'Design', hint: 'Products, brands and visuals', roles: [
    { id: 'product-designer', label: 'Product designer', aliases: ['product designer', 'ui designer', 'ux designer', 'ui/ux'], skills: ['Figma', 'User research', 'Wireframes', 'Prototyping', 'Design systems', 'Usability testing', 'Accessibility'] },
    { id: 'graphic-designer', label: 'Graphic designer', aliases: ['graphic designer', 'brand designer'], skills: ['Photoshop', 'Illustrator', 'Canva', 'Branding', 'Layout', 'Typography', 'Social media graphics'] },
  ] },
  { id: 'support', label: 'Customer support', hint: 'Helping customers and solving problems', roles: [
    { id: 'customer-support', label: 'Customer support agent', aliases: ['customer support', 'customer service', 'support agent', 'call centre'], skills: ['Listening', 'Clear writing', 'Handling complaints', 'Phone support', 'Live chat', 'Ticket tools', 'Product knowledge', 'Staying calm'] },
  ] },
  { id: 'people', label: 'People and admin', hint: 'Hiring, HR and office work', roles: [
    { id: 'hr-officer', label: 'HR officer', aliases: ['hr', 'human resources', 'people operations'], skills: ['Hiring', 'Onboarding', 'Payroll support', 'Staff records', 'Policies', 'Staff welfare', 'Interviewing'] },
    { id: 'admin-assistant', label: 'Admin assistant', aliases: ['admin', 'office assistant', 'executive assistant', 'receptionist'], skills: ['Scheduling', 'Email', 'Record keeping', 'Documents', 'Excel or Google Sheets', 'Phone etiquette', 'Organising events'] },
  ] },
]

export const ALL_ROLES: (RoleDef & { category: string })[] = CATEGORIES.flatMap((c) => c.roles.map((r) => ({ ...r, category: c.id })))
export const findRole = (id: string) => ALL_ROLES.find((r) => r.id === id) ?? null
export const categoryOf = (roleId: string) => CATEGORIES.find((c) => c.roles.some((r) => r.id === roleId)) ?? null

/** The name shown for a role track: "Frontend developer", or a readable version of an older value. */
export const roleLabel = (id: string) => findRole(id)?.label ?? (id.charAt(0).toUpperCase() + id.slice(1).replace(/[-_]/g, ' '))

const norm = (t: string) => ` ${t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()} `
/** The role that fits a job title best, if any. */
export function suggestRole(title: string): RoleDef | null {
  const t = norm(title)
  if (t.trim().length < 3) return null
  let best: { r: RoleDef; n: number } | null = null
  for (const r of ALL_ROLES) for (const a of [r.label, ...(r.aliases ?? [])]) {
    const k = norm(a)
    if (t.includes(k) && (!best || k.length > best.n)) best = { r, n: k.length }
  }
  return best?.r ?? null
}

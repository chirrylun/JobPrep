import type { OnboardingAnswers, Path } from '../../../../packages/shared/src/index'
import { isTechSeeker } from '../lib/seekerKind'

export type Answers = OnboardingAnswers
type Value = string | string[]
export type Option = { value: string; label: string; hint?: string }

type Base = {
  id: string
  /** Which kinds of visitors see this question */
  paths: Path[]
  /** Short name shown in the "your profile so far" card */
  short: string
  question: (a: Answers) => string
  help?: string
  optional?: boolean
  /** Hide the question for some answers, e.g. skip the code questions for a sales job. */
  when?: (a: Answers) => boolean
  /** What JobsPrep says back after an answer. Return null for no reply. */
  reply: (v: Value, a: Answers) => string | null
}
export type ChoiceStep = Base & {
  kind: 'single' | 'multi'
  options: (a: Answers) => Option[]
}
export type TextStep = Base & {
  kind: 'text'
  placeholder: string
  maxLength: number
}
export type SalaryStep = Base & { kind: 'salary' }
export type Step = ChoiceStep | TextStep | SalaryStep

/**
 * Salary answers are stored as [period, min, max, currency].
 * Answers saved before currencies existed have no fourth item and were in US dollars.
 */
export type Period = 'hourly' | 'monthly' | 'annually'
export const PERIODS: { value: Period; label: string; per: string }[] = [
  { value: 'hourly', label: 'Per hour', per: 'an hour' },
  { value: 'monthly', label: 'Per month', per: 'a month' },
  { value: 'annually', label: 'Per year', per: 'a year' },
]
export const SALARY_CURRENCIES: { code: string; label: string }[] = [
  { code: 'NGN', label: 'Naira (₦)' },
  { code: 'USD', label: 'US dollar ($)' },
  { code: 'GBP', label: 'British pound (£)' },
  { code: 'EUR', label: 'Euro (€)' },
  { code: 'CAD', label: 'Canadian dollar (CA$)' },
  { code: 'GHS', label: 'Ghana cedi (GH₵)' },
  { code: 'KES', label: 'Kenyan shilling (KSh)' },
  { code: 'ZAR', label: 'South African rand (R)' },
]
export const parseSalary = (v: Value | undefined) => {
  const a = Array.isArray(v) ? v : []
  const period = (PERIODS.some((p) => p.value === a[0]) ? a[0] : 'annually') as Period
  const known = SALARY_CURRENCIES.some((c) => c.code === a[3])
  // A brand new answer starts in naira. An older answer with no currency was in dollars.
  const currency = known ? (a[3] as string) : a.length > 0 ? 'USD' : 'NGN'
  return { period, min: a[1] ?? '', max: a[2] ?? '', currency }
}
export const money = (n: string, currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(Number(n))
const salaryText = (v: Value | undefined) => {
  const { period, min, max, currency } = parseSalary(v)
  const per = PERIODS.find((p) => p.value === period)!.per
  if (min && max) return `${money(min, currency)} to ${money(max, currency)} ${per}`
  if (min) return `${money(min, currency)}+ ${per}`
  return `Up to ${money(max, currency)} ${per}`
}

const ALL: Path[] = ['hire', 'prepare', 'seen']
const SEEKERS: Path[] = ['prepare', 'seen']
const HIRE: Path[] = ['hire']

const one = (v: Value) => (Array.isArray(v) ? (v[0] ?? '') : v)
const many = (v: Value) => (Array.isArray(v) ? v : v ? [v] : [])
const label = (opts: Option[], v: string) => opts.find((o) => o.value === v)?.label ?? v
export const firstName = (a: Answers) => {
  const n = one(a.name ?? '').trim().split(/\s+/)[0]
  return n || ''
}
const you = (a: Answers) => (firstName(a) ? `, ${firstName(a)}` : '')

// ---------- options ----------

const PATHS: Option[] = [
  { value: 'prepare', label: "I'm getting ready for a job", hint: 'Practise interview questions and take tests' },
  { value: 'seen', label: 'I want companies to notice me', hint: 'Do well on tests so recruiters can find you' },
  { value: 'hire', label: "I'm hiring", hint: 'Send tests and shortlist the best' },
]

const TRACKS: Option[] = [
  { value: 'frontend', label: 'Frontend', hint: 'The parts of an app people see and tap' },
  { value: 'backend', label: 'Backend', hint: 'The engine that works behind the scenes' },
  { value: 'data-analyst', label: 'Data analyst', hint: 'Finding answers in numbers, with SQL, spreadsheets and charts' },
  { value: 'other', label: 'Something else', hint: 'Sales, operations, marketing, finance, management and more' },
]

const LEVELS: Option[] = [
  { value: 'entry', label: 'Just starting out', hint: 'Looking for a first job' },
  { value: 'junior', label: 'Junior', hint: 'Up to about 2 years of work' },
  { value: 'mid', label: 'Mid-level', hint: 'About 2 to 5 years of work' },
  { value: 'senior', label: 'Senior', hint: '5 or more years of work' },
  { value: 'lead', label: 'Lead', hint: 'I guide other people too' },
]

const STATUS: Option[] = [
  { value: 'student', label: "I'm still studying" },
  { value: 'self-taught', label: "I'm teaching myself" },
  { value: 'switching', label: "I'm switching from another career" },
  { value: 'employed', label: "I have a job, but I'm looking" },
  { value: 'between', label: "I'm between jobs" },
]

export const SKILLS: Record<string, string[]> = {
  frontend: [
    'HTML & CSS', 'JavaScript', 'TypeScript', 'React', 'Next.js', 'Vue', 'Svelte', 'Angular', 'Tailwind CSS',
    'State management (Redux, Zustand)', 'React Native', 'Responsive design', 'Accessibility', 'Testing',
    'Speed & performance', 'Design systems', 'Vite & build tools', 'Git & GitHub', 'REST & GraphQL APIs',
    'Supabase', 'Firebase', 'MongoDB', 'AI coding tools (Cursor, Copilot, Claude Code)', 'Prompting AI to build features',
  ],
  'data-analyst': [
    'Excel or Google Sheets', 'Formulas (XLOOKUP, SUMIFS)', 'Pivot tables', 'Power Query', 'SQL', 'PostgreSQL or MySQL',
    'Power BI', 'Tableau', 'Looker Studio', 'Python (pandas)', 'R', 'Data cleaning', 'Statistics', 'A/B testing',
    'Dashboards', 'Data storytelling', 'Google Analytics', 'Git & GitHub', 'AI tools for analysis',
  ],
  backend: [
    'Node.js', 'Express or Fastify', 'NestJS', 'Python', 'Django or FastAPI', 'Java', 'Spring Boot', 'Go', 'PHP & Laravel', 'C# & .NET',
    'SQL & databases', 'PostgreSQL', 'MongoDB', 'Supabase', 'Firebase', 'Redis & caching', 'REST APIs', 'GraphQL',
    'Authentication & security', 'Docker', 'Cloud (AWS, GCP...)', 'CI/CD', 'System design', 'Testing', 'Message queues',
    'Git & GitHub', 'AI coding tools (Cursor, Copilot, Claude Code)', 'Working with AI (LLM) APIs',
  ],
}

const GOALS: Option[] = [
  { value: 'first-job', label: 'Get my first job' },
  { value: 'interview', label: 'Do well in an interview I have coming up' },
  { value: 'better-job', label: 'Move to a better job' },
  { value: 'step-up', label: 'Move up to a higher level' },
  { value: 'sharp', label: 'Keep my skills sharp' },
]

const WHEN: Option[] = [
  { value: 'asap', label: 'As soon as I can' },
  { value: '1-3m', label: 'In the next 1 to 3 months' },
  { value: '3-6m', label: 'In 3 to 6 months' },
  { value: 'exploring', label: "I'm just looking around" },
]

const WORK: Option[] = [
  { value: 'remote', label: 'Remote', hint: 'From home' },
  { value: 'hybrid', label: 'Hybrid', hint: 'Some days at the office' },
  { value: 'onsite', label: 'In the office' },
]

const TIME: Option[] = [
  { value: 'lt1', label: 'Less than 1 hour' },
  { value: '1-3', label: '1 to 3 hours' },
  { value: '3-6', label: '3 to 6 hours' },
  { value: '6+', label: 'More than 6 hours' },
]

const VISIBLE: Option[] = [
  { value: 'yes', label: 'Yes, let recruiters find me', hint: 'They can see how well you did' },
  { value: 'ask', label: 'Only when I say so', hint: 'You choose, every time' },
  { value: 'later', label: "I'm not sure yet", hint: 'You can decide later' },
]

const COMPANY: Option[] = [
  { value: 'startup', label: 'A startup' },
  { value: 'company', label: 'An established company' },
  { value: 'agency', label: 'An agency' },
  { value: 'recruiter', label: 'A recruiting firm' },
  { value: 'solo', label: 'Just me' },
]

const HIRE_FOR: Option[] = [
  { value: 'frontend', label: 'Frontend developers' },
  { value: 'backend', label: 'Backend developers' },
  { value: 'data-analyst', label: 'Data analysts' },
  { value: 'other', label: 'Something else' },
]

const HOW_MANY: Option[] = [
  { value: '1', label: 'Just 1' },
  { value: '2-5', label: '2 to 5' },
  { value: '6-15', label: '6 to 15' },
  { value: '15+', label: 'More than 15' },
]

const PAIN: Option[] = [
  { value: 'too-many', label: 'Too many applications to read' },
  { value: 'cant-tell', label: "Hard to tell who's really good" },
  { value: 'slow', label: 'Interviews take too much time' },
  { value: 'find', label: "It's hard to find people" },
]

const TEST_INTEREST: Option[] = [
  { value: 'send', label: 'I want to send tests to hire talent' },
  { value: 'browse', label: 'I want to see top scorers' },
  { value: 'both', label: 'Both' },
  { value: 'unsure', label: "I'm not sure yet" },
]

// ---------- the questions, in order ----------

export const STEPS: Step[] = [
  {
    id: 'path',
    kind: 'single',
    paths: ALL,
    short: 'I am',
    question: () => 'Hi! What brings you to JobsPrep?',
    help: 'Pick the closest one. You can change it later.',
    options: () => PATHS,
    reply: (v) =>
      ({
        prepare: "Okay, let's get you practising real questions.",
        seen: "Got it. Let's get your work in front of recruiters.",
        hire: "Okay, let's get you set up to find great talent.",
      })[one(v)] ?? null,
  },
  {
    id: 'name',
    kind: 'text',
    paths: ALL,
    short: 'Name',
    question: () => 'What should we call you?',
    placeholder: 'Your first name',
    maxLength: 60,
    reply: (v) => (one(v).trim() ? `Good to meet you, ${one(v).trim().split(/\s+/)[0]}.` : null),
  },

  // ----- job seekers -----
  {
    id: 'track',
    kind: 'single',
    paths: SEEKERS,
    short: 'Track',
    question: (a) => `What kind of work do you want to do${you(a)}?`,
    help: 'You can try the other one later.',
    options: () => TRACKS,
    reply: (v) =>
      one(v) === 'frontend'
        ? 'Frontend, so everything people see and click.'
        : one(v) === 'backend'
          ? 'Backend, so the part that runs behind the scenes.'
          : one(v) === 'other'
            ? "Okay. Tell us the job title in a moment and we'll look for jobs like it."
            : 'Data analyst, so finding answers in numbers.',
  },
  {
    id: 'level',
    kind: 'single',
    paths: SEEKERS,
    short: 'Level',
    question: () => 'How experienced are you?',
    options: () => LEVELS,
    reply: (v) =>
      ({
        entry: "Everyone starts somewhere. We'll begin with the basics.",
        junior: "Okay, so you've already done some real work. We'll build on that.",
        mid: "Okay, we'll skip the beginner stuff.",
        senior: 'Then expect harder questions, the kind that ask why you chose something, not just how.',
        lead: "Expect a few questions about running a team too.",
      })[one(v)] ?? null,
  },
  {
    id: 'status',
    kind: 'single',
    paths: SEEKERS,
    short: 'Right now',
    question: () => "What's your situation right now?",
    options: () => STATUS,
    reply: (v) =>
      ({
        student: "Okay, starting to prepare early helps.",
        'self-taught': "A good test score is a fair way to show what you've taught yourself.",
        switching: 'Plenty of people move into this from other work. What you did before still counts.',
        employed: "Okay. We'll keep practice short enough to fit around work.",
        between: "Okay, so you've got time to put in. Let's use it.",
      })[one(v)] ?? null,
  },
  {
    id: 'skills',
    kind: 'multi',
    paths: SEEKERS,
    short: 'Skills',
    optional: true,
    when: isTechSeeker,
    question: () => 'What are you already good at?',
    help: 'Pick whatever applies. Skipping is fine.',
    options: (a) => (SKILLS[one(a.track ?? 'frontend')] ?? SKILLS.frontend).map((s) => ({ value: s, label: s })),
    reply: (v) => {
      const n = many(v).length
      if (n === 0) return "No problem. The tests will show where you stand."
      if (n < 4) return `Okay, we'll start from ${many(v)[0]}.`
      return "That's a solid list."
    },
  },
  {
    id: 'role',
    kind: 'text',
    paths: SEEKERS,
    short: 'Target job',
    optional: true,
    question: () => 'What job title are you going for?',
    placeholder: 'For example: Sales Lead or Frontend Developer',
    maxLength: 80,
    reply: (v) => (one(v).trim() ? `${one(v).trim()}, noted. We'll aim your practice at that.` : null),
  },
  {
    id: 'goal',
    kind: 'single',
    paths: SEEKERS,
    short: 'Main goal',
    question: () => "What's the main thing you want out of this?",
    options: () => GOALS,
    reply: (v, a) => {
      const base =
        {
          'first-job': "The first one is the hardest to land, so let's get you ready.",
          interview: "Okay, an interview's coming up. Let's use the time you have.",
          'better-job': "Fair enough. Let's get you ready to move.",
          'step-up': "Moving up usually means proving you can handle harder work. Tests are one way to do that.",
          sharp: "Good habit. Skills fade if you don't use them.",
        }[one(v)] ?? ''
      return a.path === 'seen' && base ? `${base} A good score also helps recruiters notice you.` : base
    },
  },
  {
    id: 'when',
    kind: 'single',
    paths: SEEKERS,
    short: 'Start a job',
    question: () => 'When would you like to start a new job?',
    options: () => WHEN,
    reply: (v, a) => {
      if (one(v) === 'asap')
        return one(a.goal ?? '') === 'interview'
          ? 'Then keep practice short and focused.'
          : "Okay, let's move quickly."
      if (one(v) === 'exploring') return "That's fine, no pressure."
      return "That's enough time to get a lot better."
    },
  },
  {
    id: 'salary',
    kind: 'salary',
    paths: SEEKERS,
    short: 'Pay you want',
    optional: true,
    question: () => 'What pay are you hoping for in this role?',
    help: 'In US dollars. Give a range if you can. Skip it if you are not sure yet.',
    reply: () => "Okay, noted. You can change it later.",
  },
  {
    id: 'work',
    kind: 'multi',
    paths: SEEKERS,
    short: 'Where',
    question: () => 'Where would you like to work?',
    help: "Pick any you'd be fine with.",
    options: () => WORK,
    reply: (v) => (many(v).length > 1 ? "Being flexible helps." : 'Okay, noted.'),
  },
  {
    id: 'place',
    kind: 'text',
    paths: SEEKERS,
    short: 'Based in',
    optional: true,
    question: () => 'Which city or country are you in?',
    placeholder: 'For example: Lagos, Nigeria',
    maxLength: 80,
    reply: (v) => (one(v).trim() ? `${one(v).trim()}, got it.` : null),
  },
  {
    id: 'time',
    kind: 'single',
    paths: SEEKERS,
    short: 'Practice time',
    question: () => 'How much time can you practise each week?',
    help: 'Be honest. A small plan you stick to beats a big one you drop.',
    options: () => TIME,
    reply: (v) =>
      ({
        lt1: "Even a little each week adds up.",
        '1-3': "That's a steady pace.",
        '3-6': "That's a solid amount of practice.",
        '6+': "That's a lot. We'll make sure you don't run out of things to try.",
      })[one(v)] ?? null,
  },
  {
    id: 'visible',
    kind: 'single',
    paths: ['seen'],
    short: 'Recruiters',
    question: () => 'When you do well, should recruiters be able to see it?',
    help: 'You can change this any time.',
    options: () => VISIBLE,
    reply: (v) =>
      ({
        yes: "Then it's worth earning a good score.",
        ask: "Fine. Nothing is shown unless you say so.",
        later: "That's fine. You can decide later.",
      })[one(v)] ?? null,
  },
  {
    id: 'link',
    kind: 'text',
    paths: ['seen'],
    short: 'Link',
    optional: true,
    question: (a) => (isTechSeeker(a) ? 'Do you have a GitHub or LinkedIn link?' : 'Do you have a LinkedIn or portfolio link?'),
    help: "Gives recruiters more to look at. Skip it if you'd rather not.",
    placeholder: 'Paste a link',
    maxLength: 200,
    reply: (v) => (one(v).trim() ? 'Thanks, that gives recruiters more to go on.' : null),
  },

  // ----- recruiters -----
  {
    id: 'company',
    kind: 'text',
    paths: HIRE,
    short: 'Company',
    question: (a) => `What's your company called${you(a)}?`,
    placeholder: 'Company name',
    maxLength: 80,
    reply: (v) => (one(v).trim() ? `${one(v).trim()}, got it.` : null),
  },
  {
    id: 'companyType',
    kind: 'single',
    paths: HIRE,
    short: 'Company type',
    question: () => 'What kind of place is it?',
    options: () => COMPANY,
    reply: (v) =>
      ({
        startup: 'Startups usually have to hire fast, so tests can save you time.',
        company: 'With lots of applications coming in, tests help you sort them.',
        agency: "Okay. Then you'll want people who can deliver quickly.",
        recruiter: 'Then you can send the same test to lots of candidates at once.',
        solo: 'Hiring on your own is a lot. Tests do some of the screening for you.',
      })[one(v)] ?? null,
  },
  {
    id: 'hireFor',
    kind: 'multi',
    paths: HIRE,
    short: 'Hiring',
    question: () => 'Who are you looking for?',
    help: 'Pick all that apply.',
    options: () => HIRE_FOR,
    reply: (v) =>
      many(v).includes('other')
        ? "For other roles you can name the role and write your own questions, and we'll build the test around them."
        : 'Okay, we have tests for those.',
  },
  {
    id: 'hireLevel',
    kind: 'multi',
    paths: HIRE,
    short: 'Levels',
    question: () => 'How experienced should they be?',
    options: () => LEVELS.map((l) => ({ value: l.value, label: l.label })),
    reply: () => "Okay, we'll keep that in mind.",
  },
  {
    id: 'budget',
    kind: 'salary',
    paths: HIRE,
    short: 'Pay for the role',
    optional: true,
    question: () => 'What are you planning to pay for the role?',
    help: 'In US dollars. A range is fine. Skip it if it is not set yet.',
    reply: () => "Okay, noted. You can change it later.",
  },
  {
    id: 'hireCount',
    kind: 'single',
    paths: HIRE,
    short: 'How many',
    question: () => 'How many people do you want to hire soon?',
    options: () => HOW_MANY,
    reply: (v) =>
      one(v) === '1'
        ? "Okay, just one. Let's make it a good one."
        : 'For more than one, sending everyone the same test saves a lot of time.',
  },
  {
    id: 'hireWhen',
    kind: 'single',
    paths: HIRE,
    short: 'Hire by',
    question: () => 'How soon do you need them?',
    options: () => WHEN.map((w) => (w.value === 'exploring' ? { value: 'exploring', label: 'No rush. Just looking' } : w)),
    reply: (v) => (one(v) === 'asap' ? "Then speed matters. You'll see scores as soon as people finish." : 'Okay, so there is time to find the right person.'),
  },
  {
    id: 'pain',
    kind: 'multi',
    paths: HIRE,
    short: 'Hardest part',
    question: () => "What's hardest about hiring right now?",
    help: 'Pick all that feel true.',
    options: () => PAIN,
    reply: (v) =>
      ({
        'too-many': 'A test cuts a big pile of applications down to the ones worth reading.',
        'cant-tell': "That's what a score is for. A CV can't show you that.",
        slow: 'Tests handle the first round, so you only talk to people who did well.',
        find: "People who score well can show up in your list, so you don't have to hunt for them.",
      })[many(v)[0] ?? ''] ?? null,
  },
  {
    id: 'testInterest',
    kind: 'single',
    paths: HIRE,
    short: 'Tests',
    question: () => 'How would you like to use JobsPrep?',
    options: () => TEST_INTEREST,
    reply: (v) =>
      ({
        send: 'You send a test, people take it, and you see how they scored.',
        browse: "You'll see who's scoring well and can reach out to them.",
        both: 'Okay, both then.',
        unsure: "That's fine. You can look around first.",
      })[one(v)] ?? null,
  },
]

// ---------- helpers used by the screens ----------

export function activeSteps(a: Answers): Step[] {
  const p = one(a.path ?? '')
  if (!p) return STEPS.filter((s) => s.id === 'path')
  return STEPS.filter((s) => s.paths.includes(p as Path) && (!s.when || s.when(a)))
}

export function isAnswered(s: Step, a: Answers) {
  const v = a[s.id]
  if (s.kind === 'salary') {
    const { min, max } = parseSalary(v)
    return Boolean(min || max)
  }
  return Array.isArray(v) ? v.length > 0 : Boolean(v && v.trim())
}

/** The words shown for an answer, e.g. "junior" -> "Junior" */
export function readable(s: Step, a: Answers): string {
  const v = a[s.id]
  if (v === undefined) return ''
  if (s.kind === 'text') return one(v)
  if (s.kind === 'salary') return salaryText(v)
  const opts = s.options(a)
  return many(v)
    .map((x) => label(opts, x))
    .join(', ')
}

export const BENEFITS: Record<Path, string[]> = {
  prepare: [
    'Practice questions for the job you want',
    'Tests that score you, so you know where you stand',
    'Tips after each attempt on what to fix',
  ],
  seen: [
    'Tests based on real interviews',
    'A score recruiters can see when you say yes',
    'A way to stand out without a long CV',
  ],
  hire: [
    'Send one test to many people',
    'See who did best, ranked in one list',
    'Talk only to the people who stand out',
  ],
}

/** The "here is what you will get" list on the last screen */
export function summaryItems(a: Answers): string[] {
  const p = one(a.path ?? '') as Path
  const get = (id: string) => {
    const s = STEPS.find((x) => x.id === id)
    return s && isAnswered(s, a) ? readable(s, a) : ''
  }
  const out: string[] = []
  if (p === 'hire') {
    const hireFor = get('hireFor')
    if (hireFor) out.push(`Tests for ${hireFor.toLowerCase()}`)
    const n = get('hireCount')
    if (n) out.push('A ranked list of who scored best, for your hires')
    out.push('Less time reading applications, more time talking to people who did well')
    return out
  }
  const track = get('track')
  const level = get('level')
  if (track) out.push(`A ${track.toLowerCase()} practice plan`)
  if (level) out.push(`Questions pitched at the ${level.toLowerCase()} level`)
  const time = get('time')
  if (time) out.push(`A practice plan for ${time.toLowerCase()} a week`)
  const role = get('role')
  if (role) out.push(`Practice for ${role} interviews`)
  if (p === 'seen') out.push('A score recruiters can see once you say yes')
  else out.push('Tests that show where you stand')
  return out
}

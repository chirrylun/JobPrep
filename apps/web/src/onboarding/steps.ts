import type { OnboardingAnswers, Path } from '../../../../packages/shared/src/index'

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
  /** What JobPrep says back after an answer. Return null for no reply. */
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
export type Step = ChoiceStep | TextStep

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
  { value: 'hire', label: "I'm hiring", hint: 'Send tests and see who does best' },
]

const TRACKS: Option[] = [
  { value: 'frontend', label: 'Frontend', hint: 'The parts of an app people see and tap' },
  { value: 'backend', label: 'Backend', hint: 'The engine that works behind the scenes' },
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

const SKILLS: Record<string, string[]> = {
  frontend: ['HTML & CSS', 'JavaScript', 'TypeScript', 'React', 'Next.js', 'Vue', 'Accessibility', 'Testing', 'Speed & performance', 'Design systems'],
  backend: ['Node.js', 'Python', 'Java', 'Go', 'SQL & databases', 'REST APIs', 'Docker', 'Cloud (AWS, GCP...)', 'System design', 'Testing'],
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
  { value: 'send', label: 'Yes, I want to send tests' },
  { value: 'browse', label: 'I mostly want to see top scorers' },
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
    question: () => 'Hi! What brings you to JobPrep?',
    help: 'Pick the one that fits best. You can do more later.',
    options: () => PATHS,
    reply: (v) =>
      ({
        prepare: "Great. We'll help you practise until the real thing feels easy.",
        seen: 'Nice. Do well on a test and companies can see it. Good work gets noticed.',
        hire: "Welcome. We'll help you find people who can really do the job.",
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
    reply: (v) => (one(v).trim() ? `Nice to meet you, ${one(v).trim().split(/\s+/)[0]}!` : null),
  },

  // ----- job seekers -----
  {
    id: 'track',
    kind: 'single',
    paths: SEEKERS,
    short: 'Track',
    question: (a) => `Which kind of work are you aiming for${you(a)}?`,
    help: "Don't worry, you can try the other one later.",
    options: () => TRACKS,
    reply: (v) =>
      one(v) === 'frontend'
        ? "Frontend. That's where things look good and feel good to use."
        : "Backend. That's the engine that keeps everything running.",
  },
  {
    id: 'level',
    kind: 'single',
    paths: SEEKERS,
    short: 'Level',
    question: () => 'How would you describe where you are now?',
    options: () => LEVELS,
    reply: (v) =>
      ({
        entry: "Everyone starts somewhere. We'll begin with the basics and build up.",
        junior: "Good. You've got a start. Let's make it stronger.",
        mid: "Solid. We'll focus on the harder questions.",
        senior: "Great. We'll aim at the deeper questions people ask senior folks.",
        lead: 'Got it. Expect questions about guiding a team, too.',
      })[one(v)] ?? null,
  },
  {
    id: 'status',
    kind: 'single',
    paths: SEEKERS,
    short: 'Right now',
    question: () => 'And what are you doing right now?',
    options: () => STATUS,
    reply: (v) =>
      ({
        student: 'Studying and getting ready at the same time. Smart.',
        'self-taught': 'Teaching yourself takes real effort. Tests are a great way to show it.',
        switching: 'Switching careers is brave. Your past work still counts.',
        employed: "Looking while you work is sensible. We'll fit around your day.",
        between: "Okay. Let's use this time well.",
      })[one(v)] ?? null,
  },
  {
    id: 'skills',
    kind: 'multi',
    paths: SEEKERS,
    short: 'Skills',
    optional: true,
    question: () => 'What are you already good at?',
    help: 'Pick as many as you like. It is fine to pick none.',
    options: (a) => (SKILLS[one(a.track ?? 'frontend')] ?? SKILLS.frontend).map((s) => ({ value: s, label: s })),
    reply: (v) => {
      const n = many(v).length
      if (n === 0) return "No problem. We'll find out together."
      if (n < 4) return `Good start. We'll build on ${many(v)[0]}.`
      return `That's a lot of skills. We'll make sure your tests show them off.`
    },
  },
  {
    id: 'role',
    kind: 'text',
    paths: SEEKERS,
    short: 'Target job',
    optional: true,
    question: () => 'What job title are you going for?',
    placeholder: 'For example: Frontend Developer',
    maxLength: 80,
    reply: (v) => (one(v).trim() ? `${one(v).trim()}. We'll aim your practice right at it.` : null),
  },
  {
    id: 'goal',
    kind: 'single',
    paths: SEEKERS,
    short: 'Main goal',
    question: () => 'What is the biggest thing you want right now?',
    options: () => GOALS,
    reply: (v, a) => {
      const base =
        {
          'first-job': "A first job is a big step. Let's get you ready for it.",
          interview: "An interview is coming. Let's get you ready.",
          'better-job': 'A better job is worth working for.',
          'step-up': "Moving up means showing you're ready. Tests can show that.",
          sharp: 'Staying sharp is a great habit.',
        }[one(v)] ?? ''
      return a.path === 'seen' && base ? `${base} A good score helps companies see you.` : base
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
          ? "Then let's move fast. Short, focused practice works best."
          : "Okay, let's move quickly."
      if (one(v) === 'exploring') return "That's fine. No rush at all."
      return "That's enough time to improve a lot."
    },
  },
  {
    id: 'work',
    kind: 'multi',
    paths: SEEKERS,
    short: 'Where',
    question: () => 'Where would you like to work?',
    help: 'Pick all that you would be happy with.',
    options: () => WORK,
    reply: (v) => (many(v).length > 1 ? 'Being open to more than one way will help you.' : 'Noted.'),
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
    reply: (v) => (one(v).trim() ? `${one(v).trim()}. Thanks!` : null),
  },
  {
    id: 'time',
    kind: 'single',
    paths: SEEKERS,
    short: 'Practice time',
    question: () => 'How much time can you practise each week?',
    help: 'Be honest. A small plan you keep is better than a big one you drop.',
    options: () => TIME,
    reply: (v) =>
      ({
        lt1: 'A little each week adds up. We will keep it light.',
        '1-3': 'That is a good rhythm for steady progress.',
        '3-6': "That's a lot of practice. You will see the difference.",
        '6+': "Wow. We'll make sure you always have something to try.",
      })[one(v)] ?? null,
  },
  {
    id: 'visible',
    kind: 'single',
    paths: ['seen'],
    short: 'Recruiters',
    question: () => 'When you do well, should recruiters be able to see it?',
    help: 'You are always in charge of this.',
    options: () => VISIBLE,
    reply: (v) =>
      ({
        yes: "Great. Strong scores help you stand out, so let's earn some.",
        ask: "Perfect. Nothing is shown unless you say so.",
        later: 'No problem. You can change this whenever you like.',
      })[one(v)] ?? null,
  },
  {
    id: 'link',
    kind: 'text',
    paths: ['seen'],
    short: 'Link',
    optional: true,
    question: () => 'Do you have a GitHub or LinkedIn link?',
    help: 'It helps recruiters know more about you. Skip it if you like.',
    placeholder: 'Paste a link',
    maxLength: 200,
    reply: (v) => (one(v).trim() ? 'Thanks. That helps people trust your work.' : null),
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
    reply: (v) => (one(v).trim() ? `${one(v).trim()}. Nice.` : null),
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
        startup: 'Startups need great people fast. We get that.',
        company: 'Good. Lots of applications come in, so we help you sort them.',
        agency: "Got it. You'll want people who are quick and reliable.",
        recruiter: "Great. You can send the same test to many people.",
        solo: 'Hiring alone is a lot. Tests save you time.',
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
        ? "We start with frontend and backend. Tell us more later and we'll keep it in mind."
        : "Good. Those are the kinds of tests you can send.",
  },
  {
    id: 'hireLevel',
    kind: 'multi',
    paths: HIRE,
    short: 'Levels',
    question: () => 'How experienced should they be?',
    options: () => LEVELS.map((l) => ({ value: l.value, label: l.label })),
    reply: () => 'Got it. Tests can fit each level.',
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
        ? 'One great hire can change a team.'
        : 'More than one is where tests help most. You send one test to everyone.',
  },
  {
    id: 'hireWhen',
    kind: 'single',
    paths: HIRE,
    short: 'Hire by',
    question: () => 'How soon do you need them?',
    options: () => WHEN.map((w) => (w.value === 'exploring' ? { value: 'exploring', label: 'No rush. Just looking' } : w)),
    reply: (v) => (one(v) === 'asap' ? "Then speed matters. You'll see top scorers right away." : 'Good. Plenty of time to find the right person.'),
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
        'too-many': 'A test turns a pile of applications into a short list of the best.',
        'cant-tell': "That's exactly what tests are for. A score shows what a CV can't.",
        slow: 'Tests do the first round for you. You only talk to the people who stand out.',
        find: "Good people who do well on tests can be found here. You won't have to search alone.",
      })[many(v)[0] ?? ''] ?? null,
  },
  {
    id: 'testInterest',
    kind: 'single',
    paths: HIRE,
    short: 'Tests',
    question: () => 'How would you like to use JobPrep?',
    options: () => TEST_INTEREST,
    reply: (v) =>
      ({
        send: 'You send a test, people take it, and you see the best scores.',
        browse: "You'll see who is doing best. Then you can reach out.",
        both: 'Perfect. Send tests, and also look at the top scorers.',
        unsure: "That's okay. You can look around first.",
      })[one(v)] ?? null,
  },
]

// ---------- helpers used by the screens ----------

export function activeSteps(a: Answers): Step[] {
  const p = one(a.path ?? '')
  if (!p) return STEPS.filter((s) => s.id === 'path')
  return STEPS.filter((s) => s.paths.includes(p as Path))
}

export function isAnswered(s: Step, a: Answers) {
  const v = a[s.id]
  return Array.isArray(v) ? v.length > 0 : Boolean(v && v.trim())
}

/** The words shown for an answer, e.g. "junior" -> "Junior" */
export function readable(s: Step, a: Answers): string {
  const v = a[s.id]
  if (v === undefined) return ''
  if (s.kind === 'text') return one(v)
  const opts = s.options(a)
  return many(v)
    .map((x) => label(opts, x))
    .join(', ')
}

export const BENEFITS: Record<Path, string[]> = {
  prepare: [
    'Practice questions for the job you want',
    'Tests that score you, so you know where you stand',
    'Tips after every try, so you get better each time',
  ],
  seen: [
    'Tests that show what you can really do',
    'A score recruiters can see when you say yes',
    'A way to stand out, even without a long CV',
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
    if (n) out.push(`A ranked list of top scorers, ready for your ${n.toLowerCase()} ${n === 'Just 1' ? 'hire' : 'hires'}`)
    out.push('Less reading of applications, more talking to people who are good')
    return out
  }
  const track = get('track')
  const level = get('level')
  if (track) out.push(`A ${track.toLowerCase()} practice plan`)
  if (level) out.push(`Questions that fit where you are: ${level.toLowerCase()}`)
  const time = get('time')
  if (time) out.push(`A plan that fits ${time.toLowerCase()} a week`)
  const role = get('role')
  if (role) out.push(`Practice aimed at ${role}`)
  if (p === 'seen') out.push('A score recruiters can see, when you allow it')
  else out.push('Tests that tell you how ready you are')
  return out
}

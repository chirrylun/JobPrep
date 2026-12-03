import { z } from 'zod'

/** What we read out of a CV. Everything is short text so it is easy to review and edit. */
const str = (n: number) => z.string().trim().max(n)

export const CvExperienceSchema = z.object({
  title: str(120),
  company: str(120),
  period: str(60).default(''),
  summary: str(500).default(''),
})
export const CvEducationSchema = z.object({
  school: str(140),
  degree: str(140).default(''),
  period: str(60).default(''),
})
export const CvLinkSchema = z.object({ label: str(40).default(''), url: str(300) })

export const CvDetailsSchema = z.object({
  headline: str(160).default(''),
  summary: str(1500).default(''),
  skills: z.array(str(40)).max(40).default([]),
  experience: z.array(CvExperienceSchema).max(20).default([]),
  education: z.array(CvEducationSchema).max(10).default([]),
  links: z.array(CvLinkSchema).max(10).default([]),
})
export type CvDetails = z.infer<typeof CvDetailsSchema>

export const emptyCv = (): CvDetails => ({ headline: '', summary: '', skills: [], experience: [], education: [], links: [] })

/** Portfolio projects: a title, what it is, and where to see it. */
export const ProjectSchema = z.object({
  title: str(100).min(1),
  description: str(600).default(''),
  url: str(300).default(''),
  repo_url: str(300).default(''),
  tags: z.array(str(30)).max(10).default([]),
})
export type ProjectInput = z.infer<typeof ProjectSchema>

/** Only http(s) links. Anything else (javascript:, data:) is dropped. Adds https:// when it is missing. */
export function cleanUrl(raw: string): string {
  const s = raw.trim()
  if (!s) return ''
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`)
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.') ? u.toString() : ''
  } catch {
    return ''
  }
}

const SECTION = /^(summary|profile|about( me)?|objective|skills?|technical skills|tech stack|experience|work experience|employment( history)?|education|projects?|certifications?|links?|languages?|interests?|references?)\s*:?$/i
const SKILL_WORDS = [
  'javascript', 'typescript', 'react', 'next.js', 'vue', 'angular', 'svelte', 'html', 'css', 'tailwind', 'node.js', 'node', 'express', 'nestjs', 'fastify',
  'python', 'django', 'flask', 'fastapi', 'java', 'spring', 'kotlin', 'swift', 'go', 'rust', 'c#', '.net', 'c++', 'php', 'laravel', 'ruby', 'rails',
  'sql', 'postgresql', 'postgres', 'mysql', 'mongodb', 'redis', 'supabase', 'firebase', 'graphql', 'rest', 'docker', 'kubernetes', 'aws', 'azure', 'gcp',
  'git', 'linux', 'ci/cd', 'jest', 'vitest', 'cypress', 'figma', 'react native', 'flutter', 'redux', 'prisma',
]

/**
 * The no-AI route: finds contact links, skills and the main sections with plain rules.
 * It is the fallback when the AI is off or out of quota, so it only fills what it is sure about.
 */
export function parseCvBasic(raw: string): CvDetails {
  const lines = raw.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean)
  const out = emptyCv()

  const links = new Map<string, string>()
  for (const m of raw.matchAll(/\b(?:https?:\/\/)?(?:www\.)?((?:github\.com|linkedin\.com\/in|gitlab\.com|behance\.net|dribbble\.com|medium\.com)\/[\w\-./%]+)/gi)) {
    const url = cleanUrl(m[0])
    if (url) links.set(url, /github/i.test(url) ? 'GitHub' : /linkedin/i.test(url) ? 'LinkedIn' : new URL(url).hostname.replace(/^www\./, ''))
  }
  out.links = [...links].slice(0, 10).map(([url, label]) => ({ url, label }))

  const lower = raw.toLowerCase()
  const found = SKILL_WORDS.filter((w) => new RegExp(`(^|[^a-z0-9+#.])${w.replace(/[.+*?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9+#])`, 'i').test(lower))
  const NAMES: Record<string, string> = { javascript: 'JavaScript', typescript: 'TypeScript', 'next.js': 'Next.js', 'node.js': 'Node.js', nestjs: 'NestJS', graphql: 'GraphQL', postgresql: 'PostgreSQL', mysql: 'MySQL', mongodb: 'MongoDB', 'ci/cd': 'CI/CD', aws: 'AWS', gcp: 'GCP', sql: 'SQL', html: 'HTML', css: 'CSS', php: 'PHP', rest: 'REST', 'c#': 'C#', '.net': '.NET', 'c++': 'C++', fastapi: 'FastAPI', 'react native': 'React Native' }
  out.skills = found
    .filter((w) => !(w === 'node' && found.includes('node.js')) && !(w === 'postgres' && found.includes('postgresql')))
    .map((w) => NAMES[w] ?? w.replace(/\b[a-z]/g, (c) => c.toUpperCase()))

  const blocks: Record<string, string[]> = {}
  let current = ''
  for (const l of lines) {
    if (SECTION.test(l)) { current = l.toLowerCase().replace(/:$/, ''); blocks[current] = []; continue }
    if (current) blocks[current].push(l)
  }
  const pick = (re: RegExp) => Object.entries(blocks).find(([k]) => re.test(k))?.[1] ?? []

  const summary = pick(/summary|profile|about|objective/).join(' ')
  out.summary = summary.slice(0, 1500)
  out.headline = lines.slice(1, 4).find((l) => l.length < 80 && !/@|\d{5,}|http/i.test(l) && !SECTION.test(l)) ?? ''

  const dateRe = /((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+)?(19|20)\d{2}\s*[-–—to]+\s*(((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+)?(19|20)\d{2}|present|current|now)/i
  for (const l of pick(/experience|employment/)) {
    const d = l.match(dateRe)
    if (d) {
      const head = l.replace(dateRe, '').replace(/[|,·–—-]\s*$/, '').trim()
      const [title, company] = head.split(/\s+(?:at|@|[|·–—-])\s+/)
      out.experience.push({ title: (title ?? head).slice(0, 120), company: (company ?? '').slice(0, 120), period: d[0].slice(0, 60), summary: '' })
    } else if (out.experience.length) {
      const last = out.experience[out.experience.length - 1]
      if (last.summary.length < 400) last.summary = `${last.summary} ${l.replace(/^[•\-*]\s*/, '')}`.trim()
    }
  }
  for (const l of pick(/education/)) {
    const d = l.match(/(19|20)\d{2}(\s*[-–—]\s*((19|20)\d{2}|present))?/i)
    const text = l.replace(/(19|20)\d{2}(\s*[-–—]\s*((19|20)\d{2}|present))?/i, '').replace(/[|,·–—-]\s*$/, '').trim()
    if (/universit|college|polytechnic|school|institute|b\.?sc|m\.?sc|bachelor|master|diploma|hnd|ond/i.test(l)) {
      out.education.push({ school: text.slice(0, 140), degree: '', period: d?.[0] ?? '' })
    }
  }
  out.experience = out.experience.slice(0, 20)
  out.education = out.education.slice(0, 10)
  return out
}

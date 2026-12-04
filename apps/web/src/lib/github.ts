/** Reads a person's PUBLIC GitHub repositories. No sign-in and no token: GitHub allows this from the browser. */

export type GithubRepo = { name: string; description: string; url: string; language: string | null; topics: string[]; stars: number }
export type GithubSummary = { username: string; repos: GithubRepo[]; skills: string[] }

/** github.com/name or github.com/name/anything gives "name". Anything else gives null. */
export function githubUser(url: string): string | null {
  const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))(?:[/?#].*)?$/i.exec(url.trim())
  return m && !['orgs', 'sponsors', 'settings', 'marketplace'].includes(m[1].toLowerCase()) ? m[1] : null
}

const LANGUAGE_SKILL: Record<string, string> = {
  JavaScript: 'JavaScript', TypeScript: 'TypeScript', Python: 'Python', Java: 'Java', Go: 'Go', PHP: 'PHP & Laravel',
  'C#': 'C# & .NET', HTML: 'HTML & CSS', CSS: 'HTML & CSS', Vue: 'Vue', Svelte: 'Svelte', Dart: 'Flutter & Dart', Kotlin: 'Kotlin', Swift: 'Swift', Rust: 'Rust', Ruby: 'Ruby',
}
const TOPIC_SKILL: Record<string, string> = {
  react: 'React', nextjs: 'Next.js', 'next-js': 'Next.js', vue: 'Vue', tailwindcss: 'Tailwind CSS', supabase: 'Supabase', mongodb: 'MongoDB',
  firebase: 'Firebase', postgresql: 'PostgreSQL', docker: 'Docker', nodejs: 'Node.js', express: 'Express or Fastify', graphql: 'GraphQL',
  'react-native': 'React Native', angular: 'Angular', svelte: 'Svelte', redis: 'Redis & caching',
}

export async function readGithub(username: string): Promise<GithubSummary> {
  const res = await fetch(`https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&sort=pushed&type=owner`, {
    headers: { accept: 'application/vnd.github+json' },
  })
  if (res.status === 404) throw new Error('We could not find that GitHub account.')
  if (!res.ok) throw new Error('GitHub did not answer. Please try again in a few minutes.')
  const data = (await res.json()) as Array<Record<string, unknown>>
  const own = data.filter((r) => !r.fork && !r.archived)
  const repos: GithubRepo[] = own
    .map((r) => ({
      name: String(r.name), description: String(r.description ?? ''), url: String(r.html_url), language: (r.language as string | null) ?? null,
      topics: Array.isArray(r.topics) ? (r.topics as string[]) : [], stars: Number(r.stargazers_count ?? 0),
    }))
    .sort((a, b) => b.stars - a.stars)
    .slice(0, 12)

  const skills = new Set<string>()
  for (const r of own) {
    if (r.language && LANGUAGE_SKILL[r.language as string]) skills.add(LANGUAGE_SKILL[r.language as string])
    for (const t of (r.topics as string[] | undefined) ?? []) if (TOPIC_SKILL[t]) skills.add(TOPIC_SKILL[t])
  }
  return { username, repos, skills: [...skills] }
}

import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'

// Sitemaps for search engines, served from the main site address (the web host forwards these paths here).
//   /sitemap.xml        the index: points at the two lists below
//   /sitemap-pages.xml  the public pages that rarely change
//   /sitemap-jobs.xml   every job that is open now, so a new job is listed within the hour and a closed one drops out
// Nothing private is listed. Signed-in pages, test links, results and admin are also blocked in robots.txt.

const SITE = () => (process.env.APP_URL ?? 'https://jobsprep.online').replace(/\/$/, '')
const MAX_URLS = 50_000 // the limit for one sitemap file

const PAGES = ['/', '/jobs', '/for-recruiters', '/for-job-seekers', '/partners', '/privacy', '/terms']

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
const XML = '<?xml version="1.0" encoding="UTF-8"?>\n'
const day = (iso: string) => iso.slice(0, 10)

const urlset = (rows: { loc: string; lastmod?: string }[]) =>
  `${XML}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows
    .map((r) => `  <url><loc>${esc(r.loc)}</loc>${r.lastmod ? `<lastmod>${day(r.lastmod)}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>\n`

export function registerSitemaps(app: FastifyInstance, supabase: SupabaseClient) {
  const send = (reply: import('fastify').FastifyReply, body: string) =>
    reply.header('Content-Type', 'application/xml; charset=utf-8').header('Cache-Control', 'public, max-age=3600').send(body)

  async function openJobs(): Promise<{ slug: string; created_at: string }[]> {
    const { data, error } = await supabase
      .from('jobs').select('slug, created_at').eq('status', 'open').order('created_at', { ascending: false }).limit(MAX_URLS)
    if (error) throw error
    return data ?? []
  }

  app.get('/sitemap.xml', async (_req, reply) => {
    const newest = (await openJobs().catch(() => []))[0]?.created_at
    const files = [{ loc: `${SITE()}/sitemap-pages.xml` }, { loc: `${SITE()}/sitemap-jobs.xml`, lastmod: newest }]
    return send(reply, `${XML}<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files
      .map((f) => `  <sitemap><loc>${esc(f.loc)}</loc>${f.lastmod ? `<lastmod>${day(f.lastmod)}</lastmod>` : ''}</sitemap>`)
      .join('\n')}\n</sitemapindex>\n`)
  })

  app.get('/sitemap-pages.xml', async (_req, reply) => send(reply, urlset(PAGES.map((p) => ({ loc: SITE() + p })))))

  app.get('/sitemap-jobs.xml', async (_req, reply) => {
    let jobs: { slug: string; created_at: string }[]
    try { jobs = await openJobs() } catch { return reply.code(503).send('Try again later') }
    return send(reply, urlset(jobs.map((j) => ({ loc: `${SITE()}/j/${encodeURIComponent(j.slug)}`, lastmod: j.created_at }))))
  })
}

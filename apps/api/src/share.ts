import type { FastifyInstance } from 'fastify'
import type { SupabaseClient } from '@supabase/supabase-js'
import satori from 'satori'
import { Resvg } from '@resvg/resvg-js'
import { FONT_BOLD, FONT_REGULAR, FONT_XBOLD, MARK_PNG, MARK_RATIO } from './shareAssets'

// Link previews and the share picture for "share your result" and "challenge a friend".
//   GET /s/:code?k=c|r          small web page with the preview tags, then sends people on to the real page
//   GET /share/:code/image.png  the picture (?k=c|r, ?size=og|square)

export type Share = {
  code: string; name: string; percent: number; title: string; mode: string; track: string; level: string
  minutes: number | null; difficulty: number | null; questions: number; company: string | null; open: boolean
}
type Kind = 'c' | 'r'

const INK = '#231f20', PAPER = '#fdfcfa', CHIP = '#f3eee9', LINE = '#e8e2db', MUTED = '#6b6560'
const ACCENT = '#e4572e', ACCENT_SOFT = '#fdece6', LEAF = '#2f7d5b', LEAF_SOFT = '#e6f3ec'
const LEVEL: Record<string, string> = { entry: 'Entry', junior: 'Junior', mid: 'Mid-level', senior: 'Senior', lead: 'Lead' }

export function tier(p: number): { label: string; color: string; soft: string } {
  if (p >= 90) return { label: 'Interview ready', color: LEAF, soft: LEAF_SOFT }
  if (p >= 75) return { label: 'Sharp', color: LEAF, soft: LEAF_SOFT }
  if (p >= 60) return { label: 'Solid', color: INK, soft: CHIP }
  if (p >= 40) return { label: 'Warming up', color: ACCENT, soft: ACCENT_SOFT }
  return { label: 'Just getting started', color: ACCENT, soft: ACCENT_SOFT }
}
const who = (s: Share) => s.name.trim() || 'Someone'
const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t)

// satori wants plain element objects
type El = { type: string; props: Record<string, any> }
const h = (type: string, style: Record<string, any>, children?: any, extra: Record<string, any> = {}): El => ({ type, props: { style, children, ...extra } })
const row = (style: Record<string, any>, children: any) => h('div', { display: 'flex', ...style }, children)
const col = (style: Record<string, any>, children: any) => h('div', { display: 'flex', flexDirection: 'column', ...style }, children)
const text = (style: Record<string, any>, t: string) => h('div', { display: 'flex', ...style }, t)

function star(size: number, on: boolean): El {
  return h('svg', {}, [h('path', {}, undefined, { d: 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z', fill: on ? ACCENT : LINE })], { width: size, height: size, viewBox: '0 0 24 24' })
}
const stars = (n: number, size = 26) => row({ gap: 4, alignItems: 'center' }, [1, 2, 3].map((i) => star(size, i <= n)))
const chip = (children: any, bg = CHIP, color = INK) => row({ background: bg, color, borderRadius: 999, padding: '8px 18px', fontSize: 22, fontWeight: 700, alignItems: 'center', gap: 10 }, children)

/** Score ring: grows with the score, tier colour, number in the middle. */
function ring(size: number, p: number): El {
  const r = size / 2 - 22, c = 2 * Math.PI * r, t = tier(p)
  const ringEl = h('svg', { position: 'absolute', left: 0, top: 0 }, [
    h('circle', {}, undefined, { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: CHIP, strokeWidth: 30 }),
    h('circle', {}, undefined, { cx: size / 2, cy: size / 2, r, fill: 'none', stroke: t.color === INK ? LEAF : t.color, strokeWidth: 30, strokeLinecap: 'round', strokeDasharray: `${(c * Math.max(p, 2)) / 100} ${c}`, transform: `rotate(-90 ${size / 2} ${size / 2})` }),
  ], { width: size, height: size, viewBox: `0 0 ${size} ${size}` })
  return h('div', { display: 'flex', position: 'relative', width: size, height: size, alignItems: 'center', justifyContent: 'center' }, [
    ringEl,
    row({ alignItems: 'flex-start' }, [text({ fontSize: size * 0.36, fontWeight: 800, letterSpacing: -4, color: INK, lineHeight: 1 }, String(p)), text({ fontSize: size * 0.16, fontWeight: 800, color: MUTED, marginTop: size * 0.03 }, '%')]),
  ])
}

/** Staggered pills, the same shape as the logo, as a quiet decoration. */
const bars = (w: number, hgt: number, on: boolean) => h('svg', {}, [
  h('rect', {}, undefined, { x: 0, y: 0, width: w * 0.72, height: hgt, rx: hgt / 2, fill: CHIP }),
  h('rect', {}, undefined, { x: w * 0.28, y: hgt * 1.5, width: w * 0.72, height: hgt, rx: hgt / 2, fill: on ? LEAF_SOFT : CHIP }),
], { width: w, height: hgt * 2.5, viewBox: `0 0 ${w} ${hgt * 2.5}` })

function dots(list: [number, number, number, string, number?][]) {
  return list.map(([x, y, s, color, round]) => h('div', { position: 'absolute', left: x, top: y, width: s, height: s, background: color, borderRadius: round ?? s / 2, transform: round ? 'rotate(18deg)' : undefined }))
}

function brand(scale = 1) {
  return row({ alignItems: 'center', gap: 12 * scale }, [
    h('img', { height: 40 * scale, width: 40 * scale * MARK_RATIO }, undefined, { src: MARK_PNG, width: 40 * scale * MARK_RATIO, height: 40 * scale }),
    text({ fontSize: 34 * scale, fontWeight: 800, letterSpacing: -1.5, color: INK }, 'jobsprep'),
  ])
}

function kicker(s: Share, kind: Kind) {
  return kind === 'c' ? `${who(s)} challenges you` : `${who(s)} just scored`
}
function cta(kind: Kind, big = false) {
  return row({ background: INK, color: PAPER, borderRadius: 999, padding: big ? '22px 42px' : '18px 34px', fontSize: big ? 34 : 28, fontWeight: 700, alignItems: 'center', gap: 12 }, kind === 'c' ? 'Take the challenge' : 'Try it yourself')
}

export function tree(s: Share, kind: Kind, size: 'og' | 'square'): { el: El; w: number; h: number } {
  const t = tier(s.percent)
  const meta = row({ gap: 12, flexWrap: 'wrap', alignItems: 'center' }, [
    chip(`${s.track.charAt(0).toUpperCase()}${s.track.slice(1)} · ${LEVEL[s.level] ?? s.level}`),
    ...(s.difficulty ? [chip(stars(s.difficulty, 22))] : []),
    ...(s.minutes ? [chip(`${s.minutes} min`)] : []),
  ])
  const badge = row({ background: t.soft, color: t.color, borderRadius: 999, padding: '10px 24px', fontSize: 28, fontWeight: 800, alignItems: 'center' }, t.label)

  if (size === 'square') {
    const W = 1080
    return { w: W, h: W, el: col({ width: W, height: W, background: PAPER, position: 'relative', padding: 72, boxSizing: 'border-box', fontFamily: 'Geist', color: INK }, [
      ...dots([[880, 120, 26, ACCENT, 7], [140, 800, 20, LEAF], [930, 700, 18, INK, 5], [90, 330, 16, ACCENT], [960, 330, 22, LEAF, 6]]),
      row({ justifyContent: 'space-between', alignItems: 'center' }, [brand(1.2), text({ fontSize: 26, fontWeight: 700, color: MUTED }, kicker(s, kind).toUpperCase())]),
      col({ alignItems: 'center', marginTop: 54, gap: 30 }, [
        ring(440, s.percent),
        badge,
        text({ fontSize: 56, fontWeight: 800, letterSpacing: -2, textAlign: 'center', lineHeight: 1.08, justifyContent: 'center' }, kind === 'c' ? `Can you beat ${s.percent}%?` : clip(s.title, 40)),
        kind === 'c' ? text({ fontSize: 30, fontWeight: 700, color: MUTED, textAlign: 'center', justifyContent: 'center' }, clip(s.title, 52)) : meta,
      ]),
      row({ position: 'absolute', left: 72, right: 72, bottom: 64, justifyContent: 'center' }, cta(kind, true)),
    ]) }
  }
  const W = 1200, H = 630
  return { w: W, h: H, el: row({ width: W, height: H, background: PAPER, position: 'relative', padding: '56px 72px', boxSizing: 'border-box', fontFamily: 'Geist', color: INK }, [
    ...dots([[1090, 52, 24, ACCENT, 7], [690, 70, 16, LEAF], [1140, 560, 18, INK, 5], [640, 540, 14, ACCENT], [1000, 36, 12, LEAF, 4]]),
    h('div', { position: 'absolute', right: 0, top: 150, display: 'flex', opacity: 0.9 }, bars(150, 36, true)),
    col({ flex: 1, justifyContent: 'space-between' }, [
      brand(),
      col({ gap: 20 }, [
        text({ fontSize: 26, fontWeight: 700, color: MUTED, letterSpacing: 1.5, textTransform: 'uppercase' }, kicker(s, kind)),
        text({ fontSize: kind === 'c' ? 92 : 80, fontWeight: 800, letterSpacing: -4, lineHeight: 1.02 }, kind === 'c' ? `Beat my ${s.percent}%` : t.label),
        text({ fontSize: 34, fontWeight: 700, lineHeight: 1.2, color: INK, maxWidth: 560 }, clip(s.title, 56)),
        meta,
      ]),
      row({}, cta(kind)),
    ]),
    col({ width: 400, alignItems: 'center', justifyContent: 'center', gap: 26 }, [ring(340, s.percent), kind === 'c' ? badge : text({ fontSize: 26, fontWeight: 700, color: MUTED }, s.company ? `A test from ${s.company}` : 'Practice test')]),
  ]) }
}

const cache = new Map<string, Buffer>()
export async function renderShare(s: Share, kind: Kind, size: 'og' | 'square'): Promise<Buffer> {
  const key = `${s.code}|${s.name}|${s.percent}|${s.title}|${kind}|${size}`
  const hit = cache.get(key)
  if (hit) return hit
  const { el, w, h: hh } = tree(s, kind, size)
  const svg = await satori(el as any, {
    width: w, height: hh,
    fonts: [
      { name: 'Geist', data: Buffer.from(FONT_REGULAR, 'base64'), weight: 400, style: 'normal' },
      { name: 'Geist', data: Buffer.from(FONT_BOLD, 'base64'), weight: 700, style: 'normal' },
      { name: 'Geist', data: Buffer.from(FONT_XBOLD, 'base64'), weight: 800, style: 'normal' },
    ],
  })
  const png = Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: w } }).render().asPng())
  if (cache.size > 200) cache.delete(cache.keys().next().value!)
  cache.set(key, png)
  return png
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const kindOf = (v: unknown): Kind => (v === 'r' ? 'r' : 'c')

export function registerShareRoutes(app: FastifyInstance, supabase: SupabaseClient) {
  const appUrl = () => (process.env.APP_URL ?? 'http://localhost:5173').replace(/\/$/, '')
  const apiUrl = (req: { headers: Record<string, any>; protocol: string }) =>
    (process.env.API_PUBLIC_URL ?? `${req.protocol}://${req.headers.host}`).replace(/\/$/, '')
  const load = async (code: string) => {
    if (!/^[0-9a-f]{8}$/i.test(code)) return null
    const { data } = await supabase.rpc('share_preview', { p_code: code })
    return (data as Share | null) ?? null
  }

  app.get('/s/:code', async (req, reply) => {
    const { code } = req.params as { code: string }
    const k = kindOf((req.query as any).k)
    const s = await load(code)
    const dest = `${appUrl()}/${k}/${esc(code.toLowerCase())}`
    const title = !s ? 'JobPrep' : k === 'c' ? `${who(s)} scored ${s.percent}%. Can you beat it?` : `${who(s)} scored ${s.percent}% on ${s.title}`
    const desc = !s ? 'Practise real interview tests.' : k === 'c' ? `${s.title}. Take the test and see how you compare.` : `${s.title} on JobPrep. Try it yourself and see where you land.`
    const img = s ? `${apiUrl(req as any)}/share/${esc(code.toLowerCase())}/image.png?k=${k}` : ''
    reply.type('text/html; charset=utf-8').header('Cache-Control', 'public, max-age=300').send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="JobPrep"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${dest}">
${img ? `<meta property="og:image" content="${img}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${img}">` : ''}
<meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}">
<meta http-equiv="refresh" content="0;url=${dest}"><link rel="canonical" href="${dest}"></head>
<body><script>location.replace(${JSON.stringify(dest)})</script><p><a href="${dest}">Continue</a></p></body></html>`)
  })

  app.get('/share/:code/image.png', async (req, reply) => {
    const { code } = req.params as { code: string }
    const q = req.query as { k?: string; size?: string }
    const s = await load(code)
    if (!s) return reply.code(404).send({ error: 'Not found' })
    const png = await renderShare(s, kindOf(q.k), q.size === 'square' ? 'square' : 'og')
    const dl = (q as any).download ? { 'Content-Disposition': 'attachment; filename="jobprep-score.png"' } : {}
    reply.type('image/png').header('Cache-Control', 'public, max-age=3600').headers(dl).send(png)
  })
}

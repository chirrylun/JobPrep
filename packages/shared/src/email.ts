import { z } from 'zod'

/**
 * Marketing and lifecycle emails are built from a short list of blocks. The same code draws the preview in the admin
 * and the real email in the API, so what you see is what gets sent.
 */

const safeUrl = z
  .string()
  .max(600)
  .refine((u) => u === '' || /^(https:\/\/|http:\/\/|\{\{app_url\}\}|mailto:)/i.test(u), 'Links must start with https://')

export const EmailBlockSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('heading'), text: z.string().max(200) }),
  z.object({ type: z.literal('text'), text: z.string().max(4000) }),
  z.object({
    type: z.literal('image'),
    url: z.string().max(600).refine((u) => u === '' || /^https:\/\//i.test(u), 'Images must be https'),
    alt: z.string().max(200).default(''),
    link: safeUrl.default(''),
  }),
  z.object({ type: z.literal('button'), label: z.string().max(60), url: safeUrl }),
  z.object({ type: z.literal('divider') }),
])
export type EmailBlock = z.infer<typeof EmailBlockSchema>
export const EmailBlocksSchema = z.array(EmailBlockSchema).max(40)

export type EmailVars = { first_name: string; app_url: string }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const fill = (s: string, v: EmailVars) => s.replace(/\{\{app_url\}\}/g, v.app_url).replace(/\{\{first_name\}\}/g, v.first_name)

/** Paragraphs from blank lines, line breaks from single ones, **bold** and plain links. Everything else is escaped. */
function richText(raw: string, v: EmailVars): string {
  const safe = esc(fill(raw, v))
  return safe
    .split(/\n{2,}/)
    .map((para) => {
      const html = para
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" style="color:#e4572e">$1</a>')
        .replace(/\n/g, '<br>')
      return `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#231f20">${html}</p>`
    })
    .join('')
}

const INK = '#231f20'

/** Logo and name at the top of every email. The mark is hosted on the site, so it needs the site's address. */
export function emailHeader(appUrl: string, indent = 0): string {
  const base = appUrl.replace(/\/$/, '')
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px ${indent}px"><tr>`
    + `<td style="padding:0 10px 0 0;vertical-align:middle"><a href="${esc(base)}" style="text-decoration:none"><img src="${esc(base)}/images/jobsprep-mark.png" alt="" width="34" height="33" style="display:block;width:34px;height:auto;border:0"></a></td>`
    + `<td style="vertical-align:middle"><a href="${esc(base)}" style="text-decoration:none;color:${INK};font-weight:800;font-size:24px;line-height:1;letter-spacing:-0.045em">jobsprep</a></td>`
    + `</tr></table>`
}

function blockHtml(b: EmailBlock, v: EmailVars): string {
  switch (b.type) {
    case 'heading':
      return `<h1 style="margin:0 0 16px;font-size:26px;line-height:1.2;font-weight:800;letter-spacing:-0.02em;color:${INK}">${esc(fill(b.text, v))}</h1>`
    case 'text':
      return richText(b.text, v)
    case 'image': {
      if (!b.url) return ''
      const img = `<img src="${esc(b.url)}" alt="${esc(b.alt)}" width="520" style="display:block;width:100%;max-width:520px;height:auto;border:0;border-radius:16px">`
      const link = fill(b.link, v)
      return `<div style="margin:0 0 20px">${link ? `<a href="${esc(link)}">${img}</a>` : img}</div>`
    }
    case 'button':
      if (!b.label || !b.url) return ''
      return `<p style="margin:8px 0 24px"><a href="${esc(fill(b.url, v))}" style="background:${INK};color:#fff;text-decoration:none;padding:14px 26px;border-radius:999px;font-weight:700;font-size:16px;display:inline-block">${esc(fill(b.label, v))}</a></p>`
    case 'divider':
      return '<hr style="border:0;border-top:1px solid #e8e2db;margin:24px 0">'
  }
}

function blockText(b: EmailBlock, v: EmailVars): string {
  switch (b.type) {
    case 'heading': return fill(b.text, v).toUpperCase()
    case 'text': return fill(b.text, v)
    case 'image': return b.alt ? `[${b.alt}]` : ''
    case 'button': return b.label && b.url ? `${fill(b.label, v)}: ${fill(b.url, v)}` : ''
    case 'divider': return '-----'
  }
}

/** The blocks with {{first_name}} and {{app_url}} filled in. Used for the in-app inbox, which shows blocks instead of email HTML. */
export function fillBlocks(blocks: EmailBlock[], v: EmailVars): EmailBlock[] {
  return blocks.map((b) => Object.fromEntries(Object.entries(b).map(([k, val]) => [k, typeof val === 'string' && k !== 'type' ? fill(val, v) : val])) as EmailBlock)
}

export type MarketingContent = { subject: string; preheader?: string; blocks: EmailBlock[] }

export function renderMarketing(
  content: MarketingContent,
  vars: EmailVars,
  unsubUrl: string,
  reason: string,
): { subject: string; html: string; text: string } {
  const body = content.blocks.map((b) => blockHtml(b, vars)).join('')
  const pre = content.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(fill(content.preheader, vars))}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>`
    : ''
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f3eee9;font-family:Geist,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:${INK}">${pre}
<div style="max-width:600px;margin:0 auto;padding:28px 16px">
${emailHeader(vars.app_url, 8)}
<div style="background:#ffffff;border:1px solid #e8e2db;border-radius:24px;padding:32px 28px">${body}</div>
<p style="margin:20px 8px 0;font-size:12px;line-height:1.6;color:#6b6560">${esc(reason)} <a href="${esc(unsubUrl)}" style="color:#6b6560">Unsubscribe</a>.</p>
</div></body></html>`
  const text = `${content.blocks.map((b) => blockText(b, vars)).filter(Boolean).join('\n\n')}\n\n${reason} Unsubscribe: ${unsubUrl}`
  return { subject: fill(content.subject, vars), html, text }
}

import { useMemo, useRef, useState } from 'react'
import { renderMarketing } from '../../../../packages/shared/src/index'
import type { EmailBlock } from '../../../../packages/shared/src/index'
import { uploadEmailImage } from '../lib/messages'
import { input } from './consts'

const SAMPLE = { first_name: 'Ada', app_url: 'https://jobsprep.online' }

/** Draws the email the same way the API does, so the preview is what people get. */
export function EmailPreview({ subject, preheader, blocks }: { subject: string; preheader: string; blocks: EmailBlock[] }) {
  const html = useMemo(
    () => renderMarketing({ subject, preheader, blocks }, SAMPLE, '#', 'You are getting this because you have a JobsPrep account.').html,
    [subject, preheader, blocks],
  )
  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-white">
      <div className="border-b border-line px-5 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Subject</p>
        <p className="truncate font-semibold">{subject || 'No subject yet'}</p>
        {preheader && <p className="truncate text-sm text-muted">{preheader}</p>}
      </div>
      <iframe title="Email preview" sandbox="" srcDoc={html} className="h-[560px] w-full bg-chip" />
    </div>
  )
}

const NEW: Record<EmailBlock['type'], EmailBlock> = {
  heading: { type: 'heading', text: '' },
  text: { type: 'text', text: '' },
  image: { type: 'image', url: '', alt: '', link: '' },
  button: { type: 'button', label: '', url: '' },
  divider: { type: 'divider' },
}
const ADD: [EmailBlock['type'], string][] = [['heading', 'Heading'], ['text', 'Text'], ['image', 'Image'], ['button', 'Button'], ['divider', 'Divider']]

function ImageField({ block, onChange }: { block: Extract<EmailBlock, { type: 'image' }>; onChange: (b: EmailBlock) => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function pick(f: File | undefined) {
    if (!f) return
    setBusy(true); setError('')
    try { onChange({ ...block, url: await uploadEmailImage(f) }) }
    catch (e) { setError(e instanceof Error ? e.message : 'Upload failed.') }
    finally { setBusy(false); if (file.current) file.current.value = '' }
  }
  return (
    <div className="space-y-3">
      {block.url
        ? <img src={block.url} alt={block.alt} className="max-h-48 w-full rounded-2xl border border-line object-cover" />
        : <div className="grid h-28 place-items-center rounded-2xl border border-dashed border-line bg-chip text-sm text-muted">No image yet</div>}
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" aria-label="Choose an image" onChange={(e) => void pick(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} onClick={() => file.current?.click()} className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold hover:bg-chip disabled:opacity-50">
          {busy ? 'Uploading…' : block.url ? 'Replace image' : 'Upload image'}
        </button>
        <span className="text-xs text-muted">PNG, JPG, WebP or GIF, up to 2 MB. About 1040 px wide looks sharp on phones.</span>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-accent">{error}</p>}
      <input className={input} value={block.alt} maxLength={200} placeholder="Describe the image (shown if it does not load)" aria-label="Image description" onChange={(e) => onChange({ ...block, alt: e.target.value })} />
      <input className={input} value={block.link} maxLength={600} placeholder="Link when clicked (optional, starts with https://)" aria-label="Image link" onChange={(e) => onChange({ ...block, link: e.target.value })} />
    </div>
  )
}

const LABEL: Record<EmailBlock['type'], string> = { heading: 'Heading', text: 'Text', image: 'Image', button: 'Button', divider: 'Divider' }

export function BlocksEditor({ blocks, onChange }: { blocks: EmailBlock[]; onChange: (b: EmailBlock[]) => void }) {
  const set = (i: number, b: EmailBlock) => onChange(blocks.map((x, n) => (n === i ? b : x)))
  const move = (i: number, d: number) => {
    const j = i + d
    if (j < 0 || j >= blocks.length) return
    const next = [...blocks]; [next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  return (
    <div className="space-y-3">
      {blocks.map((b, i) => (
        <div key={i} className="rounded-2xl border border-line bg-white p-4">
          <div className="mb-3 flex items-center gap-2">
            <span className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-muted">{LABEL[b.type]}</span>
            <span className="ml-auto flex gap-1">
              <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="rounded-full px-2.5 py-1 text-sm font-semibold text-muted hover:bg-chip disabled:opacity-30">↑</button>
              <button type="button" aria-label="Move down" disabled={i === blocks.length - 1} onClick={() => move(i, 1)} className="rounded-full px-2.5 py-1 text-sm font-semibold text-muted hover:bg-chip disabled:opacity-30">↓</button>
              <button type="button" aria-label={`Remove ${LABEL[b.type]}`} onClick={() => onChange(blocks.filter((_, n) => n !== i))} className="rounded-full px-2.5 py-1 text-sm font-semibold text-accent hover:bg-accent-soft">Remove</button>
            </span>
          </div>
          {b.type === 'heading' && <input className={input} value={b.text} maxLength={200} placeholder="Heading" aria-label="Heading" onChange={(e) => set(i, { ...b, text: e.target.value })} />}
          {b.type === 'text' && (
            <>
              <textarea className={`${input} min-h-[120px]`} value={b.text} maxLength={4000} placeholder="Write here. Leave a blank line between paragraphs." aria-label="Text" onChange={(e) => set(i, { ...b, text: e.target.value })} />
              <p className="mt-1.5 text-xs text-muted">Use {'{{first_name}}'} for their first name and **double stars** for bold. Links starting with https:// become clickable.</p>
            </>
          )}
          {b.type === 'image' && <ImageField block={b} onChange={(nb) => set(i, nb)} />}
          {b.type === 'button' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <input className={input} value={b.label} maxLength={60} placeholder="Button text" aria-label="Button text" onChange={(e) => set(i, { ...b, label: e.target.value })} />
              <input className={input} value={b.url} maxLength={600} placeholder="https://… or {{app_url}}/app" aria-label="Button link" onChange={(e) => set(i, { ...b, url: e.target.value })} />
            </div>
          )}
          {b.type === 'divider' && <hr className="border-line" />}
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <span className="text-sm font-semibold text-muted">Add</span>
        {ADD.map(([t, label]) => (
          <button key={t} type="button" disabled={blocks.length >= 40} onClick={() => onChange([...blocks, NEW[t]])} className="rounded-full border border-line bg-white px-3.5 py-1.5 text-sm font-semibold hover:bg-chip disabled:opacity-40">+ {label}</button>
        ))}
      </div>
    </div>
  )
}

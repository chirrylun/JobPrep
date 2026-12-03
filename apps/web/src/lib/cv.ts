import { CvDetailsSchema, parseCvBasic } from '../../../../packages/shared/src/index'
import type { CvDetails } from '../../../../packages/shared/src/index'
import { supabase } from './supabase'

export const MAX_CV_BYTES = 5 * 1024 * 1024

const MAX_OCR_PAGES = 3

/** Reads text out of pictures (a scanned CV) on the person's device, using Tesseract. Nothing is uploaded. */
async function ocr(images: (HTMLCanvasElement | Blob)[], onStatus?: (s: string) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker('eng')
  try {
    const out: string[] = []
    for (let i = 0; i < images.length; i++) {
      onStatus?.(images.length > 1 ? `Reading scanned page ${i + 1} of ${images.length}…` : 'Reading the scanned page…')
      out.push((await worker.recognize(images[i])).data.text)
    }
    return out.join('\n')
  } finally {
    await worker.terminate()
  }
}

/** Reads the text of a CV on the person's own device. The file is never uploaded anywhere. */
export async function readCvFile(file: File, onStatus?: (s: string) => void): Promise<string> {
  if (file.size > MAX_CV_BYTES) throw new Error('That file is over 5 MB. Try a smaller one.')
  const name = file.name.toLowerCase()
  let text: string
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) {
    const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
    const pages: string[] = []
    for (let i = 1; i <= Math.min(doc.numPages, 8); i++) {
      const content = await (await doc.getPage(i)).getTextContent()
      // Rebuild lines: pdf.js marks the end of each line on the item.
      pages.push(content.items.map((it) => ('str' in it ? it.str + ('hasEOL' in it && it.hasEOL ? '\n' : ' ') : '')).join(''))
    }
    text = pages.join('\n')
    if (text.replace(/\s/g, '').length < 40) {
      // No text layer: it is a scan. Draw the first pages as pictures and read them.
      const canvases: HTMLCanvasElement[] = []
      for (let i = 1; i <= Math.min(doc.numPages, MAX_OCR_PAGES); i++) {
        const page = await doc.getPage(i)
        const viewport = page.getViewport({ scale: 2 })
        const canvas = document.createElement('canvas')
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        await page.render({ canvas, viewport }).promise
        canvases.push(canvas)
      }
      text = await ocr(canvases, onStatus)
    }
  } else if (name.endsWith('.docx')) {
    const mammoth = await import('mammoth/mammoth.browser')
    text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value
  } else if (/^image\/(png|jpe?g|webp|bmp)$/.test(file.type) || /\.(png|jpe?g|webp|bmp)$/.test(name)) {
    text = await ocr([file], onStatus)
  } else if (file.type.startsWith('text/') || name.endsWith('.txt') || name.endsWith('.md')) {
    text = await file.text()
  } else {
    throw new Error('Use a PDF, a Word (.docx) file, a photo of your CV, or a text file.')
  }
  text = text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
  if (text.length < 40) {
    throw new Error('We could not find readable text in that file. Try a clearer photo or scan, or paste the text instead.')
  }
  return text.slice(0, 30_000)
}

export type CvResult = { cv: CvDetails; source: 'ai' | 'basic'; note?: 'limit' | 'ai-failed' | 'ai-off' | 'offline' }

/** Sends the text (not the file) for reading. If the API is unreachable, the plain reader runs right here. */
export async function parseCvText(text: string): Promise<CvResult> {
  const api = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/$/, '')
  const token = supabase ? (await supabase.auth.getSession()).data.session?.access_token : undefined
  if (api && token) {
    try {
      const res = await fetch(`${api}/cv/parse`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ text }),
      })
      if (res.ok) {
        const data = (await res.json()) as { source: 'ai' | 'basic'; cv: unknown; note?: CvResult['note'] }
        const cv = CvDetailsSchema.safeParse(data.cv)
        if (cv.success) return { cv: cv.data, source: data.source, note: data.note }
      }
    } catch {
      /* fall through to the plain reader */
    }
  }
  return { cv: parseCvBasic(text), source: 'basic', note: 'offline' }
}

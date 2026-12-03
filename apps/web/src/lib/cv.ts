import { CvDetailsSchema, parseCvBasic } from '../../../../packages/shared/src/index'
import type { CvDetails } from '../../../../packages/shared/src/index'
import { supabase } from './supabase'

export const MAX_CV_BYTES = 5 * 1024 * 1024

/** Reads the text of a CV on the person's own device. The file is never uploaded anywhere. */
export async function readCvFile(file: File): Promise<string> {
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
  } else if (name.endsWith('.docx')) {
    const mammoth = await import('mammoth/mammoth.browser')
    text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value
  } else if (file.type.startsWith('text/') || name.endsWith('.txt') || name.endsWith('.md')) {
    text = await file.text()
  } else {
    throw new Error('Use a PDF, a Word (.docx) file or a text file.')
  }
  text = text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
  if (text.length < 40) {
    throw new Error('We could not find any text in that file. It may be a scan or a picture. Paste the text instead, or try a PDF or Word version.')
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

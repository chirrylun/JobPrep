/**
 * Reads the first sheet of an .xlsx or .csv file into rows of text.
 * No extra packages: an .xlsx is a zip of XML files, and browsers can unzip those natively.
 */

const dec = new TextDecoder()

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

type ZipEntry = { name: string; method: number; size: number; offset: number }

function listZip(b: Uint8Array): ZipEntry[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let eocd = -1
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('That does not look like an Excel file.')
  const count = v.getUint16(eocd + 10, true)
  let p = v.getUint32(eocd + 16, true)
  const out: ZipEntry[] = []
  for (let n = 0; n < count; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break
    const method = v.getUint16(p + 10, true)
    const size = v.getUint32(p + 20, true)
    const nameLen = v.getUint16(p + 28, true)
    const extraLen = v.getUint16(p + 30, true)
    const commentLen = v.getUint16(p + 32, true)
    const offset = v.getUint32(p + 42, true)
    out.push({ name: dec.decode(b.subarray(p + 46, p + 46 + nameLen)), method, size, offset })
    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}

async function readEntry(b: Uint8Array, e: ZipEntry): Promise<string> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const start = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true)
  const raw = b.subarray(start, start + e.size)
  return dec.decode(e.method === 0 ? raw : await inflate(raw))
}

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml')
const colIndex = (ref: string) => {
  let n = 0
  for (const ch of ref.replace(/[^A-Z]/gi, '').toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64
  return n - 1
}

export async function readXlsx(file: File): Promise<string[][]> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const entries = listZip(bytes)
  const get = async (name: string) => {
    const e = entries.find((x) => x.name === name)
    return e ? readEntry(bytes, e) : null
  }

  // Which file is the first sheet?
  const wb = await get('xl/workbook.xml')
  const rels = await get('xl/_rels/workbook.xml.rels')
  let sheetPath = 'xl/worksheets/sheet1.xml'
  if (wb && rels) {
    const first = xml(wb).getElementsByTagName('sheet')[0]
    const rid = first?.getAttribute('r:id') ?? first?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
    const rel = Array.from(xml(rels).getElementsByTagName('Relationship')).find((r) => r.getAttribute('Id') === rid)
    const target = rel?.getAttribute('Target')
    if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target}`
  }
  const sheet = await get(sheetPath)
  if (!sheet) throw new Error('Could not find a sheet in that file.')

  const sharedXml = await get('xl/sharedStrings.xml')
  const shared = sharedXml
    ? Array.from(xml(sharedXml).getElementsByTagName('si')).map((si) =>
        Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''))
    : []

  const rows: string[][] = []
  for (const row of Array.from(xml(sheet).getElementsByTagName('row'))) {
    const r = Number(row.getAttribute('r')) - 1
    const cells: string[] = []
    for (const c of Array.from(row.getElementsByTagName('c'))) {
      const at = colIndex(c.getAttribute('r') ?? '')
      const type = c.getAttribute('t')
      let text: string
      if (type === 'inlineStr') text = Array.from(c.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('')
      else {
        const val = c.getElementsByTagName('v')[0]?.textContent ?? ''
        text = type === 's' ? (shared[Number(val)] ?? '') : val
      }
      cells[at] = text
    }
    rows[Number.isFinite(r) && r >= 0 ? r : rows.length] = Array.from(cells, (x) => x ?? '')
  }
  return Array.from(rows, (r) => r ?? [])
}

/** Small CSV reader: quotes, commas and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const src = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell); cell = ''
      rows.push(row); row = []
    } else cell += ch
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}

export async function readSheet(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv')) return parseCsv(await file.text())
  if (name.endsWith('.xlsx')) return readXlsx(file)
  throw new Error('Choose an .xlsx or .csv file.')
}

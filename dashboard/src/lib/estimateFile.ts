/* The estimate's fingerprint and its Excel file.
   The fingerprint is a SHA-256 of every line and the total, built the same way in the database
   (public.estimate_fingerprint), so a printed or downloaded copy can be checked against the current version. */
import type { Invoice, LineItem, PublicCompany } from './types'
import { activityLabel } from './measure'
import { lineTotal } from './calc'

/** One line of text per item, then the total: the exact text that is hashed. */
export function fingerprintText(inv: Pick<Invoice, 'number' | 'items' | 'total'>) {
  const s = (v: unknown) => (v === null || v === undefined ? '' : String(v))
  const lines = (inv.items ?? []).map((it) => [s(it.code), s(it.activity), s(it.room), s(it.description), s(Number(it.qty) || 0), s(it.unit), s(Number(it.rate) || 0)].join('|'))
  return [inv.number, ...lines, (Number(inv.total) || 0).toFixed(2)].join('\n')
}

/** First 16 hex characters of the SHA-256, grouped in fours: 3F9A-21C0-77B2-0D4E */
export async function fingerprint(inv: Pick<Invoice, 'number' | 'items' | 'total'>): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fingerprintText(inv)))
  const hex = Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()
  return hex.slice(0, 16).match(/.{4}/g)!.join('-')
}

/* ── Excel (.xlsx) without a library: a few XML files in an uncompressed zip ── */
const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
const crc32 = (d: Uint8Array) => {
  let c = 0xffffffff
  for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function zip(files: { name: string; text: string }[]): Blob {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const f of files) {
    const name = enc.encode(f.name)
    const data = enc.encode(f.text)
    const crc = crc32(data)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(8, 0, true) // stored
    local.setUint32(14, crc, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, name.length, true)
    parts.push(new Uint8Array(local.buffer), name, data)
    const cen = new DataView(new ArrayBuffer(46))
    cen.setUint32(0, 0x02014b50, true)
    cen.setUint16(4, 20, true)
    cen.setUint16(6, 20, true)
    cen.setUint32(16, crc, true)
    cen.setUint32(20, data.length, true)
    cen.setUint32(24, data.length, true)
    cen.setUint16(28, name.length, true)
    cen.setUint32(42, offset, true)
    central.push(new Uint8Array(cen.buffer), name)
    offset += 30 + name.length + data.length
  }
  const size = central.reduce((a, c) => a + c.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const col = (i: number) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26) } return s }
type Cell = string | number | null | { f: string; v: number; s?: number } | { t: string; s: number } | { n: number; s: number }
/** Styles: 0 plain, 1 bold, 2 money, 3 bold money, 4 header (bold, shaded), 5 title, 6 small grey, 7 number */
function sheet(rows: Cell[][], widths: number[]) {
  const body = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((c, ci) => {
    const ref = `${col(ci)}${ri + 1}`
    if (c === null || c === '') return ''
    if (typeof c === 'number') return `<c r="${ref}" s="7"><v>${c}</v></c>`
    if (typeof c === 'string') return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(c)}</t></is></c>`
    if ('f' in c) return `<c r="${ref}" s="${c.s ?? 2}"><f>${esc(c.f)}</f><v>${c.v}</v></c>`
    if ('t' in c) return `<c r="${ref}" s="${c.s}" t="inlineStr"><is><t xml:space="preserve">${esc(c.t)}</t></is></c>`
    return `<c r="${ref}" s="${c.s}"><v>${c.n}</v></c>`
  }).join('')}</row>`).join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData></worksheet>`
}

/** The estimate as an Excel workbook: every line with its measurements and price split, and a Rooms sheet. */
export async function estimateXlsx(inv: Invoice, company?: Partial<PublicCompany> | null, verifyLink?: string): Promise<Blob> {
  const fp = await fingerprint(inv)
  const co = company?.legal_name || company?.company_name || 'Arctiv'
  const head: Cell[][] = [
    [{ t: `${co} · Estimate ${inv.number}`, s: 5 }],
    [{ t: `${inv.bill_to?.name ?? ''}${inv.issue_date ? ` · issued ${inv.issue_date}` : ''}`, s: 6 }],
    [{ t: `Fingerprint ${fp}${verifyLink ? ` · check the current version at ${verifyLink}` : ''}`, s: 6 }],
    [{ t: 'Amounts are quantity × unit price. Changing any figure here does not change the estimate; send changes through the online estimate link.', s: 6 }],
    [],
  ]
  const H = ['Room', '#', 'Code', 'Activity', 'Description', 'How the quantity was measured', 'Qty', 'Unit', 'Material / unit', 'Labour / unit', 'Equipment / unit', 'Unit price', 'Amount', 'Insurer code']
  const rows: Cell[][] = [...head, H.map((h) => ({ t: h, s: 4 }))]
  const first = rows.length + 1
  inv.items.forEach((it: LineItem, i) => {
    const r = rows.length + 1
    rows.push([
      it.room ?? '', i + 1, it.code ?? '', it.activity ? `${it.activity} ${activityLabel(it.activity)}` : '', it.description,
      it.calc?.formula ?? (it.details ?? ''), Number(it.qty) || 0, it.unit ?? '',
      it.parts ? { n: it.parts.material, s: 2 } : null, it.parts ? { n: it.parts.labour, s: 2 } : null, it.parts ? { n: it.parts.equipment, s: 2 } : null,
      { n: Number(it.rate) || 0, s: 2 }, { f: `G${r}*L${r}`, v: lineTotal(it) }, it.xact_code ?? '',
    ])
  })
  const last = rows.length
  const tot = (label: string, f: string, v: number, s = 2): Cell[] => [null, null, null, null, null, null, null, null, null, null, null, { t: label, s: s === 3 ? 1 : 0 }, { f, v, s }]
  rows.push([])
  rows.push(tot('Line items', `SUM(M${first}:M${last})`, inv.subtotal))
  if (Number(inv.discount_total) > 0) rows.push(tot('Discount', `-${inv.discount_total}`, -inv.discount_total))
  if (Number(inv.overhead_total) > 0) rows.push(tot(`Overhead (${inv.overhead_pct}%)`, `${inv.overhead_total}`, inv.overhead_total))
  if (Number(inv.profit_total) > 0) rows.push(tot(`Profit (${inv.profit_pct}%)`, `${inv.profit_total}`, inv.profit_total))
  rows.push(tot(`HST (${inv.tax_rate}%)`, `${inv.tax_total}`, inv.tax_total))
  rows.push(tot('Total (CAD)', `${inv.total}`, inv.total, 3))

  // Rooms sheet: the measurements each quantity came from
  const rooms = new Map<string, NonNullable<LineItem['calc']>['room']>()
  for (const it of inv.items) if (it.calc && !rooms.has(it.calc.room.name)) rooms.set(it.calc.room.name, it.calc.room)
  const R: Cell[][] = [[{ t: `Room measurements · Estimate ${inv.number}`, s: 5 }], [], ['Room', 'Level', 'Length (ft)', 'Width (ft)', 'Height (ft)', 'Floor (sf)', 'Perimeter (lf)', 'Walls gross (sf)', 'Doors', 'Windows', 'Openings (sf)', 'Walls net (sf)', 'Flood cut (ft)'].map((h) => ({ t: h, s: 4 }))]
  for (const r of rooms.values()) R.push([r.name, r.level ?? '', r.length_ft, r.width_ft, r.height_ft, r.floor_sf, r.perimeter_lf, r.wall_gross_sf, r.doors, r.windows, r.openings_sf, Math.max(0, Math.round((r.wall_gross_sf - r.openings_sf) * 100) / 100), r.flood_cut_ft])

  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="#,##0.##"/></numFmts><fonts count="4"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="13"/><color rgb="FF0B1F3A"/><name val="Arial"/></font><font><sz val="9"/><color rgb="FF6B7280"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F4F8"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
  return zip([
    { name: '[Content_Types].xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
    { name: '_rels/.rels', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Estimate" sheetId="1" r:id="rId1"/><sheet name="Rooms" sheetId="2" r:id="rId2"/></sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', text: styles },
    { name: 'xl/worksheets/sheet1.xml', text: sheet(rows, [16, 5, 11, 18, 34, 60, 10, 8, 13, 13, 14, 12, 14, 12]) },
    { name: 'xl/worksheets/sheet2.xml', text: sheet(R, [18, 12, 11, 11, 11, 11, 13, 15, 8, 9, 13, 13, 13]) },
  ])
}

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

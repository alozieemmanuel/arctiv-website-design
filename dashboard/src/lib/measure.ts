/* Room measurements, the price book and estimates built from them.
   Every number is quantity x Arctiv's own unit price, so the estimate can be explained line by line. */
import type { Invoice, LineActivity, LineCalc, LineItem, PriceBasis, PriceItem, Room } from './types'
import { uid } from './calc'

const r2 = (n: number) => Math.round(n * 100) / 100

export interface RoomCalc {
  floor_sf: number
  ceiling_sf: number
  perimeter_lf: number
  wall_sf: number
  flood_cut_sf: number
}

/** Areas for one room. Walls are perimeter x height, less doors and windows. */
export function roomCalc(r: Pick<Room, 'length_ft' | 'width_ft' | 'height_ft' | 'area_sf' | 'openings_sf' | 'doors' | 'windows' | 'flood_cut_ft'>): RoomCalc {
  const L = Number(r.length_ft) || 0
  const W = Number(r.width_ft) || 0
  const H = Number(r.height_ft) || 0
  const floor = Number(r.area_sf) > 0 ? Number(r.area_sf) : L * W
  // Irregular rooms: perimeter from the rectangle when given, else from a square of the same area
  const perimeter = L > 0 && W > 0 ? 2 * (L + W) : floor > 0 ? 4 * Math.sqrt(floor) : 0
  const openings = Number(r.openings_sf) > 0 ? Number(r.openings_sf) : (Number(r.doors) || 0) * 21 + (Number(r.windows) || 0) * 15
  const wall = Math.max(0, perimeter * H - openings)
  const cut = Math.min(Number(r.flood_cut_ft) || 0, H || Infinity)
  return { floor_sf: r2(floor), ceiling_sf: r2(floor), perimeter_lf: r2(perimeter), wall_sf: r2(wall), flood_cut_sf: r2(perimeter * cut) }
}

export function totals(rooms: Room[]) {
  const t: RoomCalc = { floor_sf: 0, ceiling_sf: 0, perimeter_lf: 0, wall_sf: 0, flood_cut_sf: 0 }
  for (const r of rooms) {
    const c = roomCalc(r)
    for (const k of Object.keys(t) as (keyof RoomCalc)[]) t[k] = r2(t[k] + c[k])
  }
  return t
}

export const BASIS: { value: PriceBasis; label: string; unit: string; hint: string }[] = [
  { value: 'floor_sf', label: 'Floor area', unit: 'sq ft', hint: 'Flooring, subfloor, cleaning, antimicrobial' },
  { value: 'wall_sf', label: 'Wall area', unit: 'sq ft', hint: 'Drywall, paint, insulation' },
  { value: 'ceiling_sf', label: 'Ceiling area', unit: 'sq ft', hint: 'Ceiling drywall and paint' },
  { value: 'perimeter_lf', label: 'Perimeter', unit: 'lin ft', hint: 'Baseboard, trim, quarter round' },
  { value: 'flood_cut_sf', label: 'Flood cut area', unit: 'sq ft', hint: 'Drywall removed up to the cut line' },
  { value: 'room', label: 'Per room', unit: 'ea', hint: 'Set-up, containment, contents per room' },
  { value: 'days', label: 'Per day', unit: 'days', hint: 'Equipment rental, monitoring' },
  { value: 'manual', label: 'Enter quantity', unit: 'ea', hint: 'Anything you count yourself' },
]
export const basisLabel = (b: PriceBasis) => BASIS.find((x) => x.value === b)?.label ?? b

/** Quantity of a price item for one room (null when it isn't measured per room). */
export function roomQty(item: Pick<PriceItem, 'basis' | 'waste_pct'>, room: Room): number | null {
  const c = roomCalc(room)
  const base = item.basis === 'room' ? 1 : item.basis in c ? c[item.basis as keyof RoomCalc] : null
  if (base === null) return null
  return r2(base * (1 + (Number(item.waste_pct) || 0) / 100))
}

/** What each activity code means, shown on the estimate and its breakdown. */
export const ACTIVITY: { value: LineActivity; label: string; hint: string }[] = [
  { value: '+', label: 'Replace', hint: 'New material and installation' },
  { value: '-', label: 'Remove', hint: 'Removal labour only' },
  { value: '&', label: 'Remove & replace', hint: 'Remove the old, install new' },
  { value: 'R', label: 'Detach & reset', hint: 'Take out and put the same item back' },
  { value: 'I', label: 'Install only', hint: 'Labour to install, material supplied' },
  { value: 'M', label: 'Material only', hint: 'Material without installation' },
]
export const activityLabel = (a?: LineActivity | null) => ACTIVITY.find((x) => x.value === a)?.label ?? ''

/** Standard openings used when a room has no measured openings: a door 3 × 7 ft, a window 3 × 5 ft. */
export const DOOR_SF = 21
export const WINDOW_SF = 15
export const DOOR_WIDTH_FT = 3

const f = (n: number) => n.toLocaleString('en-CA', { maximumFractionDigits: 2 })

/**
 * How one price item's quantity is measured in one room, every step written out.
 * Doors and windows are always taken off wall areas; door widths come off baseboard and flood cuts.
 */
export function measureLine(item: Pick<PriceItem, 'basis' | 'waste_pct' | 'unit'>, r: Room): LineCalc | null {
  const L = Number(r.length_ft) || 0
  const W = Number(r.width_ft) || 0
  const H = Number(r.height_ft) || 0
  const c = roomCalc(r)
  const irregular = Number(r.area_sf) > 0
  const perimText = L > 0 && W > 0 && !irregular ? `2 × (${f(L)} + ${f(W)})` : `perimeter ${f(c.perimeter_lf)}`
  const doors = Number(r.doors) || 0
  const windows = Number(r.windows) || 0
  const measuredOpenings = Number(r.openings_sf) > 0
  const openings = measuredOpenings ? Number(r.openings_sf) : doors * DOOR_SF + windows * WINDOW_SF
  const cut = Math.min(Number(r.flood_cut_ft) || 0, H || Infinity)
  const room: LineCalc['room'] = { name: r.name, level: r.level, length_ft: L, width_ft: W, height_ft: H, floor_sf: c.floor_sf, perimeter_lf: c.perimeter_lf, wall_gross_sf: r2(c.perimeter_lf * H), openings_sf: r2(openings), doors, windows, flood_cut_ft: cut }
  const openText = measuredOpenings ? `openings ${f(openings)} sf (measured)` : [doors && `${doors} door${doors > 1 ? 's' : ''} × ${DOOR_SF}`, windows && `${windows} window${windows > 1 ? 's' : ''} × ${WINDOW_SF}`].filter(Boolean).join(' + ')
  let gross = 0
  let deduct = 0
  let formula = ''
  switch (item.basis) {
    case 'floor_sf':
    case 'ceiling_sf':
      gross = c.floor_sf
      formula = irregular ? `${item.basis === 'floor_sf' ? 'Floor' : 'Ceiling'} area measured ${f(gross)} sf` : `${item.basis === 'floor_sf' ? 'Floor' : 'Ceiling'} ${f(L)} × ${f(W)} = ${f(gross)} sf`
      break
    case 'wall_sf':
      gross = r2(c.perimeter_lf * H)
      deduct = Math.min(r2(openings), gross)
      formula = `Walls ${perimText} × ${f(H)} = ${f(gross)} sf` + (deduct ? `, less ${openText} = ${f(deduct)} sf` : '')
      break
    case 'perimeter_lf':
      gross = c.perimeter_lf
      deduct = Math.min(r2(doors * DOOR_WIDTH_FT), gross)
      formula = `Perimeter ${perimText} = ${f(gross)} lf` + (deduct ? `, less ${doors} door opening${doors > 1 ? 's' : ''} × ${DOOR_WIDTH_FT} = ${f(deduct)} lf` : '')
      break
    case 'flood_cut_sf':
      if (!cut) return null
      gross = r2(c.perimeter_lf * cut)
      deduct = Math.min(r2(doors * DOOR_WIDTH_FT * cut), gross)
      formula = `Flood cut ${perimText} × ${f(cut)} ft high = ${f(gross)} sf` + (deduct ? `, less ${doors} door${doors > 1 ? 's' : ''} × ${DOOR_WIDTH_FT} × ${f(cut)} = ${f(deduct)} sf` : '')
      break
    case 'room':
      gross = 1
      formula = '1 room'
      break
    default:
      return null
  }
  const net = r2(Math.max(0, gross - deduct))
  if (net <= 0) return null
  const waste = Number(item.waste_pct) || 0
  const qty = r2(net * (1 + waste / 100))
  if (deduct) formula += `. Net ${f(net)} ${item.unit}`
  if (waste) formula += `, plus ${f(waste)}% waste = ${f(qty)} ${item.unit}`
  return { basis: item.basis, room, formula, gross: r2(gross), deduct: r2(deduct), net, waste_pct: waste, qty }
}

export interface EstimateLine {
  item: PriceItem
  qty: number
  /** How the quantity was measured, room by room */
  breakdown: string
  /** One entry per room the item was measured in */
  rooms: LineCalc[]
}

/** Build estimate lines: per-room quantities (summed here for the picker; split per room on the estimate). */
export function buildLines(items: PriceItem[], rooms: Room[], extraQty: Record<string, number> = {}): EstimateLine[] {
  const out: EstimateLine[] = []
  for (const it of items) {
    if (it.basis === 'manual' || it.basis === 'days') {
      const q = Number(extraQty[it.id]) || 0
      if (q > 0) out.push({ item: it, qty: q, breakdown: it.basis === 'days' ? `${q} days` : '', rooms: [] })
      continue
    }
    const parts = rooms.map((r) => measureLine(it, r)).filter((c): c is LineCalc => !!c && c.qty > 0)
    const qty = r2(parts.reduce((a, p) => a + p.qty, 0))
    if (qty <= 0) continue
    out.push({ item: it, qty, breakdown: parts.map((p) => `${p.room.name} ${f(p.qty)} ${it.unit}`).join(' · '), rooms: parts })
  }
  return out
}

/** The unit price split, when the price book has one. */
export function priceParts(it: Pick<PriceItem, 'material_rate' | 'labour_rate' | 'equipment_rate'>) {
  const m = Number(it.material_rate) || 0
  const l = Number(it.labour_rate) || 0
  const e = Number(it.equipment_rate) || 0
  return m + l + e > 0 ? { material: m, labour: l, equipment: e } : undefined
}

/** Estimate lines, one per item per room, each carrying its code, activity, price split and measurements. */
export const toLineItems = (lines: EstimateLine[]): LineItem[] => {
  const base = (it: PriceItem) => ({
    description: it.name,
    unit: it.unit,
    rate: Number(it.rate),
    taxable: it.taxable,
    code: it.code ?? undefined,
    activity: it.activity ?? undefined,
    parts: priceParts(it),
    xact_code: it.xact_code ?? undefined,
  })
  const out: LineItem[] = []
  // Room by room, in the order the rooms were measured; then items not measured per room
  const roomOrder = [...new Set(lines.flatMap((l) => l.rooms.map((r) => r.room.name)))]
  for (const name of roomOrder) {
    for (const l of lines) {
      const c = l.rooms.find((r) => r.room.name === name)
      if (c) out.push({ id: uid(), ...base(l.item), qty: c.qty, room: name, calc: c, details: [l.item.description, c.formula].filter(Boolean).join('\n') })
    }
  }
  for (const l of lines.filter((x) => !x.rooms.length)) out.push({ id: uid(), ...base(l.item), qty: l.qty, details: [l.item.description, l.breakdown].filter(Boolean).join('\n') })
  return out
}

/** Hand generated line items to the estimate editor */
export const DRAFT_KEY = 'arctiv-estimate-draft'

/* ── Price book from history ─────────────────────────────────────── */
const norm = (s: string) => s.toLowerCase().replace(/[—–-]/g, ' ').replace(/[^a-z0-9 &/]/g, '').replace(/\s+/g, ' ').trim()
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
function guessBasis(name: string, unit: string): PriceBasis {
  const n = name.toLowerCase()
  if (unit === 'lin ft') return 'perimeter_lf'
  if (unit === 'days') return 'days'
  if (unit !== 'sq ft') return 'manual'
  if (/ceiling/.test(n)) return 'ceiling_sf'
  if (/drywall|paint|wall|insulation/.test(n)) return 'wall_sf'
  return 'floor_sf'
}
function guessCategory(name: string): string {
  const n = name.toLowerCase()
  if (/extract|dry|dehu|moisture|antimicrob|equipment/.test(n)) return 'Water mitigation'
  if (/smoke|soot|odour|odor|fog/.test(n)) return 'Fire & smoke'
  if (/mould|mold|remediat/.test(n)) return 'Mould'
  if (/drywall|tap|mud|plaster/.test(n)) return 'Drywall'
  if (/paint|primer/.test(n)) return 'Painting'
  if (/floor|carpet|vinyl|tile|hardwood|laminate/.test(n)) return 'Flooring'
  if (/base|trim|casing/.test(n)) return 'Finish carpentry'
  if (/demo|tear|disposal|debris/.test(n)) return 'Demolition & disposal'
  if (/electric|plumb/.test(n)) return 'Trades'
  return 'General'
}

export interface HistoryPrice {
  name: string
  unit: string
  rate: number
  count: number
  min: number
  max: number
  last: string
  basis: PriceBasis
  category: string
}

/** Typical unit prices from past estimates and invoices (deposits and progress billings left out). */
export function priceHistory(invoices: Invoice[]): HistoryPrice[] {
  const groups = new Map<string, { name: string; unit: string; rates: number[]; last: string }>()
  for (const inv of invoices) {
    if (['void', 'draft'].includes(inv.status) || inv.billing_stage) continue
    for (const it of inv.items ?? []) {
      const rate = Number(it.rate)
      if (!it.description?.trim() || !(rate > 0)) continue
      const unit = it.unit || 'ea'
      const key = `${norm(it.description)}|${unit}`
      const g = groups.get(key) ?? { name: it.description.trim(), unit, rates: [], last: inv.issue_date }
      g.rates.push(rate)
      if (inv.issue_date > g.last) g.last = inv.issue_date
      groups.set(key, g)
    }
  }
  return [...groups.values()]
    .map((g) => ({ name: g.name, unit: g.unit, rate: r2(median(g.rates)), count: g.rates.length, min: Math.min(...g.rates), max: Math.max(...g.rates), last: g.last, basis: guessBasis(g.name, g.unit), category: guessCategory(g.name) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/** Common restoration items to start a price book. Rates are left at $0 for Arctiv to fill in. */
export const STARTER_ITEMS: Pick<PriceItem, 'category' | 'name' | 'unit' | 'basis' | 'waste_pct'>[] = [
  { category: 'Water mitigation', name: 'Water extraction', unit: 'sq ft', basis: 'floor_sf', waste_pct: 0 },
  { category: 'Water mitigation', name: 'Antimicrobial application', unit: 'sq ft', basis: 'floor_sf', waste_pct: 0 },
  { category: 'Water mitigation', name: 'Dehumidifier', unit: 'days', basis: 'days', waste_pct: 0 },
  { category: 'Water mitigation', name: 'Air mover', unit: 'days', basis: 'days', waste_pct: 0 },
  { category: 'Water mitigation', name: 'Moisture monitoring visit', unit: 'ea', basis: 'manual', waste_pct: 0 },
  { category: 'Water mitigation', name: 'Containment set-up', unit: 'ea', basis: 'room', waste_pct: 0 },
  { category: 'Demolition & disposal', name: 'Flood cut & remove drywall', unit: 'sq ft', basis: 'flood_cut_sf', waste_pct: 0 },
  { category: 'Demolition & disposal', name: 'Remove baseboard', unit: 'lin ft', basis: 'perimeter_lf', waste_pct: 0 },
  { category: 'Demolition & disposal', name: 'Remove flooring', unit: 'sq ft', basis: 'floor_sf', waste_pct: 0 },
  { category: 'Demolition & disposal', name: 'Debris removal & disposal', unit: 'loads', basis: 'manual', waste_pct: 0 },
  { category: 'Drywall', name: 'Install drywall, tape & finish', unit: 'sq ft', basis: 'flood_cut_sf', waste_pct: 10 },
  { category: 'Drywall', name: 'Insulation', unit: 'sq ft', basis: 'flood_cut_sf', waste_pct: 5 },
  { category: 'Painting', name: 'Paint walls (2 coats)', unit: 'sq ft', basis: 'wall_sf', waste_pct: 0 },
  { category: 'Painting', name: 'Paint ceiling', unit: 'sq ft', basis: 'ceiling_sf', waste_pct: 0 },
  { category: 'Flooring', name: 'Luxury vinyl plank, supply & install', unit: 'sq ft', basis: 'floor_sf', waste_pct: 10 },
  { category: 'Flooring', name: 'Carpet & pad, supply & install', unit: 'sq ft', basis: 'floor_sf', waste_pct: 10 },
  { category: 'Finish carpentry', name: 'Baseboard, supply & install', unit: 'lin ft', basis: 'perimeter_lf', waste_pct: 10 },
  { category: 'Fire & smoke', name: 'Smoke & soot cleaning, walls', unit: 'sq ft', basis: 'wall_sf', waste_pct: 0 },
  { category: 'Fire & smoke', name: 'Odour control, thermal fogging', unit: 'ea', basis: 'room', waste_pct: 0 },
  { category: 'Mould', name: 'Mould remediation, HEPA & antimicrobial', unit: 'sq ft', basis: 'wall_sf', waste_pct: 0 },
]

/* ── Scans from the iPhone app (Apple RoomPlan) ──────────────────── */
type V3 = [number, number, number]
interface Surface { dimensions?: V3 | number[]; transform?: number[] }
interface CapturedRoomJson { walls?: Surface[]; doors?: Surface[]; windows?: Surface[]; openings?: Surface[]; floors?: Surface[]; name?: string }
const M_TO_FT = 3.28084

/**
 * Read an Apple RoomPlan export (CapturedRoom encoded as JSON, one room or a list of rooms).
 * The footprint is the bounding box of the wall ends; height is the tallest wall.
 */
export function parseRoomPlan(json: unknown): Omit<Room, 'id' | 'project_id' | 'created_at'>[] {
  const list: CapturedRoomJson[] = Array.isArray(json) ? json : (json as { rooms?: CapturedRoomJson[] })?.rooms ?? [json as CapturedRoomJson]
  const rooms: Omit<Room, 'id' | 'project_id' | 'created_at'>[] = []
  list.forEach((cr, i) => {
    const walls = (cr.walls ?? []).filter((w) => w.dimensions && w.transform && w.transform.length === 16)
    if (!walls.length) return
    const xs: number[] = []
    const zs: number[] = []
    let height = 0
    for (const w of walls) {
      const t = w.transform!
      const len = Number(w.dimensions![0])
      height = Math.max(height, Number(w.dimensions![1]) || 0)
      // Column-major 4x4: column 0 is the wall's x axis, column 3 its centre
      const ax = t[0], az = t[2], cx = t[12], cz = t[14]
      for (const s of [-0.5, 0.5]) {
        xs.push(cx + ax * len * s)
        zs.push(cz + az * len * s)
      }
    }
    const L = (Math.max(...xs) - Math.min(...xs)) * M_TO_FT
    const W = (Math.max(...zs) - Math.min(...zs)) * M_TO_FT
    const area = (o?: Surface[]) => (o ?? []).reduce((a, s) => a + (Number(s.dimensions?.[0]) || 0) * (Number(s.dimensions?.[1]) || 0), 0) * M_TO_FT * M_TO_FT
    rooms.push({
      name: cr.name || `Scanned room ${i + 1}`,
      level: 'Main floor',
      length_ft: r2(Math.max(L, W)),
      width_ft: r2(Math.min(L, W)),
      height_ft: r2(height * M_TO_FT || 8),
      area_sf: null,
      openings_sf: r2(area(cr.doors) + area(cr.windows) + area(cr.openings)),
      doors: (cr.doors ?? []).length,
      windows: (cr.windows ?? []).length,
      flood_cut_ft: 0,
      affected: true,
      x_ft: 0,
      y_ft: 0,
      source: 'scan',
      notes: 'Imported from an iPhone LiDAR scan',
    })
  })
  return rooms
}

/** Place new rooms side by side to the right of what is already on the sketch */
export function nextSpot(rooms: Pick<Room, 'x_ft' | 'y_ft' | 'length_ft' | 'width_ft' | 'level'>[], level: string) {
  const same = rooms.filter((r) => r.level === level)
  if (!same.length) return { x_ft: 0, y_ft: 0 }
  const right = Math.max(...same.map((r) => Number(r.x_ft) + Number(r.length_ft)))
  return { x_ft: r2(right + 1), y_ft: 0 }
}

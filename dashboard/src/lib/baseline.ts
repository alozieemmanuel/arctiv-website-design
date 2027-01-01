// Price baselines: where each price in the price book comes from.
// 1) Prices insurers approved or paid, and prices clients accepted or paid (recorded automatically)
// 2) Supplier quotes (entered by hand)
// 3) Statistics Canada's building construction price index for Toronto, residential, by trade
import type { Invoice, PriceIndex, PriceItem, PriceObservation, Project } from './types'

export const DIVISIONS: { value: string; label: string }[] = [
  { value: 'composite', label: 'All trades (composite)' },
  { value: 'general', label: 'General requirements' },
  { value: 'demolition', label: 'Demolition' },
  { value: 'concrete', label: 'Concrete' },
  { value: 'masonry', label: 'Masonry' },
  { value: 'wood', label: 'Wood, framing and carpentry' },
  { value: 'thermal', label: 'Insulation, roofing and waterproofing' },
  { value: 'openings', label: 'Doors and windows' },
  { value: 'finishes', label: 'Finishes (drywall, paint, flooring, tile)' },
  { value: 'plumbing', label: 'Plumbing' },
  { value: 'hvac', label: 'Heating and air conditioning' },
  { value: 'electrical', label: 'Electrical' },
]
export const divisionLabel = (d?: string | null) => DIVISIONS.find((x) => x.value === d)?.label ?? 'All trades (composite)'

/** The trade index a price follows when none is chosen */
export function guessDivision(item: Pick<PriceItem, 'category' | 'name'>): string {
  const t = `${item.category} ${item.name}`.toLowerCase()
  if (/demoli|remove|flood cut|tear|debris|disposal|haul/.test(t)) return 'demolition'
  if (/drywall|paint|floor|tile|carpet|vinyl|laminate|hardwood|ceiling|plaster|texture|grout|backsplash/.test(t)) return 'finishes'
  if (/insulat|roof|shingle|vapour|vapor|waterproof|membrane|eaves|siding/.test(t)) return 'thermal'
  if (/door|window|glass|shower enclosure|skylight/.test(t)) return 'openings'
  if (/plumb|toilet|sink|faucet|vanity|tub|shower|water heater|pipe/.test(t)) return 'plumbing'
  if (/electric|outlet|switch|light|panel|wiring|fixture/.test(t)) return 'electrical'
  if (/hvac|furnace|duct|air condition|heat pump/.test(t)) return 'hvac'
  if (/frame|framing|stud|joist|baseboard|trim|carpentr|cabinet|casing|stair|subfloor/.test(t)) return 'wood'
  if (/concrete|slab|foundation/.test(t)) return 'concrete'
  if (/brick|masonry|block|stone/.test(t)) return 'masonry'
  if (/containment|equipment|air mover|dehumid|monitor|permit|supervision|clean/.test(t)) return 'general'
  return 'composite'
}

export const quarterLabel = (iso?: string | null) => {
  if (!iso) return ''
  const [y, m] = iso.split('-').map(Number)
  return `Q${Math.floor((m - 1) / 3) + 1} ${y}`
}

const r2 = (n: number) => Math.round(n * 100) / 100
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Latest quarter Statistics Canada has published, across all divisions */
export const latestPeriod = (indexes: PriceIndex[]) => indexes.reduce<string | null>((a, x) => (!a || x.ref_period > a ? x.ref_period : a), null)

export const indexValue = (indexes: PriceIndex[], division: string, period: string) =>
  indexes.find((x) => x.division === division && x.ref_period === period)?.value ?? null

/** Change of one division between two quarters, in percent */
export function indexChange(indexes: PriceIndex[], division: string, from: string, to: string) {
  const a = indexValue(indexes, division, from)
  const b = indexValue(indexes, division, to)
  return a && b ? ((Number(b) / Number(a)) - 1) * 100 : null
}

/** Quarter n quarters before iso */
export function quarterBefore(iso: string, n: number) {
  const d = new Date(iso + 'T12:00:00Z')
  d.setUTCMonth(d.getUTCMonth() - 3 * n)
  return d.toISOString().slice(0, 10)
}

export interface IndexSuggestion { division: string; from: string; to: string; pct: number; rate: number; suggested: number }

/** What the price would be if it moved with its trade's index since it was last set */
export function indexSuggestion(item: PriceItem, indexes: PriceIndex[]): IndexSuggestion | null {
  const to = latestPeriod(indexes)
  const from = item.index_period
  if (!to || !from || from >= to || !(Number(item.rate) > 0)) return null
  const division = item.index_division || guessDivision(item)
  const pct = indexChange(indexes, division, from, to)
  if (pct === null || Math.abs(pct) < 0.05) return null
  const rate = Number(item.rate)
  return { division, from, to, pct, rate, suggested: r2(rate * (1 + pct / 100)) }
}

/** Scales the material / labour / equipment split with the price */
export function scaleItem(item: PriceItem, rate: number): Partial<PriceItem> {
  const f = Number(item.rate) > 0 ? rate / Number(item.rate) : 1
  const parts = (['material_rate', 'labour_rate', 'equipment_rate'] as const).map((k) => r2(Number(item[k] ?? 0) * f))
  const sum = r2(parts[0] + parts[1] + parts[2])
  if (sum > 0) parts[1] = r2(parts[1] + (rate - sum)) // keep the parts adding up to the price
  return { rate, material_rate: parts[0], labour_rate: parts[1], equipment_rate: parts[2] }
}

const norm = (s?: string | null) => (s ?? '').trim().toLowerCase()

export function matchesItem(o: PriceObservation, item: PriceItem) {
  if (o.price_item_id) return o.price_item_id === item.id
  if (o.code && item.code) return o.code === item.code
  return norm(o.name) === norm(item.name) && norm(o.unit) === norm(item.unit)
}

export interface EvidenceGroup { count: number; median: number; min: number; max: number; last: string; parties: string[]; list: PriceObservation[] }
export interface Evidence { insurer?: EvidenceGroup; client?: EvidenceGroup; supplier?: EvidenceGroup }

export function evidenceFor(item: PriceItem, observations: PriceObservation[]): Evidence {
  const out: Evidence = {}
  for (const src of ['insurer', 'client', 'supplier'] as const) {
    const list = observations.filter((o) => o.source === src && matchesItem(o, item)).sort((a, b) => b.observed_on.localeCompare(a.observed_on))
    if (!list.length) continue
    const rates = list.map((o) => Number(o.rate))
    out[src] = { count: list.length, median: r2(median(rates)), min: Math.min(...rates), max: Math.max(...rates), last: list[0].observed_on, parties: [...new Set(list.map((o) => o.party).filter(Boolean) as string[])], list }
  }
  return out
}

/** Sample mode only: what the database trigger records when an estimate is accepted or an invoice is paid */
export function observationsFor(inv: Invoice, project: Project | undefined, items: PriceItem[], have: PriceObservation[]): Omit<PriceObservation, 'id' | 'created_at'>[] {
  if (inv.billing_stage) return []
  const event = inv.kind === 'estimate' && ['accepted', 'converted'].includes(inv.status) ? 'accepted' : inv.kind === 'invoice' && inv.status === 'paid' ? 'paid' : null
  if (!event) return []
  const insurer = project?.payer_type === 'insurance' || (!project?.payer_type && !!(project?.insurer?.trim() || project?.claim_number?.trim()))
  const party = insurer ? project?.insurer?.trim() || 'Insurer' : inv.bill_to?.name?.trim() || 'Client'
  const on = (event === 'paid' ? inv.paid_at : inv.accepted_at)?.slice(0, 10) || inv.issue_date
  return (inv.items ?? [])
    .filter((it) => it.description?.trim() && Number(it.rate) > 0 && !have.some((o) => o.invoice_id === inv.id && o.line_id === it.id && o.event === event))
    .map((it) => {
      const pi = items.find((p) => it.code && p.code === it.code) ?? items.find((p) => norm(p.name) === norm(it.description) && norm(p.unit) === norm(it.unit))
      return { price_item_id: pi?.id ?? null, code: it.code ?? null, name: it.description.trim(), unit: it.unit ?? null, rate: r2(Number(it.rate)), source: insurer ? 'insurer' : 'client', event, party, invoice_id: inv.id, line_id: it.id, observed_on: on }
    })
}

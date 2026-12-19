import type { Company, Crew, DryingLog, Expense, ExpenseCategory, Invoice, MoistureReading, TimeEntry, Visit, VisitStatus, VisitType } from './types'
import { preTax } from './billing'

export const VISIT_TYPES: { value: VisitType; label: string; tone: string; dot: string }[] = [
  { value: 'emergency', label: 'Emergency response', tone: 'bg-red-50 border-red-200 text-red-800', dot: 'bg-red-500' },
  { value: 'mitigation', label: 'Mitigation', tone: 'bg-sky-50 border-sky-200 text-sky-800', dot: 'bg-sky-500' },
  { value: 'monitoring', label: 'Drying check', tone: 'bg-teal-50 border-teal-200 text-teal-800', dot: 'bg-teal-500' },
  { value: 'repairs', label: 'Repairs / rebuild', tone: 'bg-amber-50 border-amber-200 text-amber-900', dot: 'bg-amber-500' },
  { value: 'inspection', label: 'Inspection / estimate', tone: 'bg-violet-50 border-violet-200 text-violet-800', dot: 'bg-violet-500' },
  { value: 'other', label: 'Other', tone: 'bg-ink-50 border-ink-200 text-ink-700', dot: 'bg-ink-400' },
]
export const visitType = (t?: VisitType | null) => VISIT_TYPES.find((v) => v.value === t) ?? VISIT_TYPES[VISIT_TYPES.length - 1]

export const VISIT_STATUS: Record<VisitStatus, string> = { scheduled: 'Scheduled', in_progress: 'On site', done: 'Done', cancelled: 'Cancelled' }

export const CREW_COLORS = ['#0B1F3A', '#C77B30', '#0F766E', '#7C3AED', '#B91C1C', '#2563EB', '#65A30D', '#DB2777']

export const EXPENSE_CATEGORIES: { value: ExpenseCategory; label: string }[] = [
  { value: 'materials', label: 'Materials' },
  { value: 'labour', label: 'Labour' },
  { value: 'subcontractor', label: 'Subcontractor' },
  { value: 'equipment', label: 'Equipment rental' },
  { value: 'disposal', label: 'Disposal / dump fees' },
  { value: 'permits', label: 'Permits & fees' },
  { value: 'travel', label: 'Fuel & travel' },
  { value: 'other', label: 'Other' },
]
export const expenseCategory = (c: ExpenseCategory) => EXPENSE_CATEGORIES.find((x) => x.value === c)?.label ?? c

export const PAID_WITH = ['Company card', 'Company account', 'Cash', 'Cheque', 'e-Transfer', 'Employee (reimburse)']

export const MATERIALS = ['Drywall', 'Baseboard', 'Wood framing / studs', 'Subfloor', 'Hardwood', 'Laminate', 'Carpet pad', 'Concrete', 'Plaster', 'OSB / plywood', 'Insulation', 'Cabinetry', 'Trim']
export const ROOMS = ['Basement', 'Kitchen', 'Living room', 'Dining room', 'Hallway', 'Bathroom', 'Primary bedroom', 'Bedroom 2', 'Bedroom 3', 'Laundry', 'Garage', 'Utility room', 'Stairwell', 'Corridor', 'Unit']

/** Grains per pound, from temperature and relative humidity (sea level). */
export function gpp(temp?: number | null, rh?: number | null, unit: 'C' | 'F' = 'F') {
  if (temp === null || temp === undefined || rh === null || rh === undefined || Number.isNaN(Number(temp)) || Number.isNaN(Number(rh))) return null
  const c = unit === 'F' ? ((Number(temp) - 32) * 5) / 9 : Number(temp)
  const es = 6.112 * Math.exp((17.67 * c) / (c + 243.5)) // hPa
  const e = (Number(rh) / 100) * es
  const w = (622 * e) / (1013.25 - e) // g/kg
  return Math.round(w * 7 * 10) / 10
}

export const isDry = (r: MoistureReading) => r.value !== null && r.goal !== null && r.value !== undefined && r.goal !== undefined && Number(r.value) <= Number(r.goal)

/** Equipment-days on site (each log row is one room on one day). */
export function equipmentDays(logs: DryingLog[]) {
  return logs.reduce(
    (a, l) => ({
      dehumidifiers: a.dehumidifiers + (Number(l.dehumidifiers) || 0),
      air_movers: a.air_movers + (Number(l.air_movers) || 0),
      air_scrubbers: a.air_scrubbers + (Number(l.air_scrubbers) || 0),
      heaters: a.heaters + (Number(l.heaters) || 0),
    }),
    { dehumidifiers: 0, air_movers: 0, air_scrubbers: 0, heaters: 0 },
  )
}
export const EQUIPMENT: { key: 'dehumidifiers' | 'air_movers' | 'air_scrubbers' | 'heaters'; label: string; short: string }[] = [
  { key: 'dehumidifiers', label: 'Dehumidifiers', short: 'Dehus' },
  { key: 'air_movers', label: 'Air movers', short: 'Air movers' },
  { key: 'air_scrubbers', label: 'Air scrubbers / HEPA', short: 'Scrubbers' },
  { key: 'heaters', label: 'Heaters / drying mats', short: 'Heat' },
]

/** Hours booked on a visit (defaults to 2 hours when no end time). */
export const visitHours = (v: Pick<Visit, 'start_at' | 'end_at'>) => {
  const s = new Date(v.start_at).getTime()
  const e = v.end_at ? new Date(v.end_at).getTime() : s + 2 * 3600000
  return Math.max(0, Math.round(((e - s) / 3600000) * 4) / 4)
}

const r2 = (n: number) => Math.round(n * 100) / 100

export interface Costing {
  revenue: number
  costs: number
  byCategory: { category: ExpenseCategory; amount: number }[]
  crewHours: number
  crewLabour: number
  labourSource: 'schedule' | 'time_clock'
  profit: number
  margin: number | null
}

/** Revenue (billed before HST) against costs (expenses before HST + crew time from the schedule). */
/** Paid hours on a time entry (an open entry counts up to now), less breaks. */
export const entryHours = (t: Pick<TimeEntry, 'clock_in' | 'clock_out' | 'break_min'>) => {
  const s = new Date(t.clock_in).getTime()
  const e = t.clock_out ? new Date(t.clock_out).getTime() : Date.now()
  return Math.max(0, Math.round(((e - s) / 3600000 - Number(t.break_min || 0) / 60) * 100) / 100)
}

export function projectCosting(projectId: string, invoices: Invoice[], expenses: Expense[], visits: Visit[], company?: Pick<Company, 'labour_cost_rate'> | null, time?: { entries: TimeEntry[]; crew: Crew[] }): Costing {
  const revenue = r2(invoices.filter((i) => i.project_id === projectId && i.kind === 'invoice' && !['void', 'draft'].includes(i.status)).reduce((a, i) => a + preTax(i), 0))
  const ex = expenses.filter((e) => e.project_id === projectId)
  const cats = new Map<ExpenseCategory, number>()
  for (const e of ex) cats.set(e.category, (cats.get(e.category) ?? 0) + Number(e.amount || 0))
  const rate = Number(company?.labour_cost_rate) || 0
  const clocked = (time?.entries ?? []).filter((t) => t.project_id === projectId)
  let crewHours: number
  let crewLabour: number
  let source: Costing['labourSource'] = 'schedule'
  if (clocked.length) {
    // Real clocked hours beat scheduled hours; each worker's own cost rate when set.
    source = 'time_clock'
    crewHours = r2(clocked.reduce((a, t) => a + entryHours(t), 0))
    crewLabour = r2(clocked.reduce((a, t) => a + entryHours(t) * (Number(time!.crew.find((c) => c.id === t.crew_id)?.hourly_cost) || rate), 0))
  } else {
    crewHours = visits.filter((v) => v.project_id === projectId && v.status === 'done').reduce((a, v) => a + visitHours(v) * Math.max(v.crew_ids?.length ?? 0, 1), 0)
    crewLabour = r2(crewHours * rate)
  }
  const costs = r2(ex.reduce((a, e) => a + Number(e.amount || 0), 0) + crewLabour)
  const profit = r2(revenue - costs)
  return {
    revenue,
    costs,
    byCategory: [...cats.entries()].map(([category, amount]) => ({ category, amount: r2(amount) })).sort((a, b) => b.amount - a.amount),
    crewHours,
    crewLabour,
    labourSource: source,
    profit,
    margin: revenue > 0 ? Math.round((profit / revenue) * 1000) / 10 : null,
  }
}

/** Local date/time helpers for the schedule (the browser's time zone). */
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
export const addDaysTo = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
export const startOfWeek = (d: Date) => addDaysTo(startOfDay(d), -((d.getDay() + 6) % 7)) // Monday
export const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const localInput = (iso?: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  return `${ymd(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
export const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })
export const mapsLink = (address?: string | null) => (address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : '')

/** CSV for accounting imports (QuickBooks-friendly column names). */
export function toCsv(rows: (string | number | null | undefined)[][]) {
  return rows.map((r) => r.map((c) => {
    const s = c === null || c === undefined ? '' : String(c)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }).join(',')).join('\r\n')
}
export function downloadFile(name: string, content: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['\ufeff' + content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

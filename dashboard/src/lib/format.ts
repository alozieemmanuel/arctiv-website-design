import { format, formatDistanceToNowStrict, parseISO, differenceInCalendarDays } from 'date-fns'
import type { Invoice } from './types'

export const money = (n: number | string | null | undefined, opts: { cents?: boolean } = {}) =>
  new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency: 'CAD',
    minimumFractionDigits: opts.cents === false ? 0 : 2,
    maximumFractionDigits: opts.cents === false ? 0 : 2,
  }).format(Number(n ?? 0))

export const compactMoney = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)}M` : n >= 10_000 ? `$${Math.round(n / 1000)}k` : n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : `$${Math.round(n)}`

const toDate = (d: string | Date) => (typeof d === 'string' ? parseISO(d.length === 10 ? d + 'T12:00:00' : d) : d)

export const fmtDate = (d?: string | Date | null, f = 'MMM d, yyyy') => (d ? format(toDate(d), f) : '—')
export const isoDate = (d?: string | Date | null) => (d ? format(toDate(d), 'yyyy-MM-dd') : '')
export const ago = (d?: string | null) => (d ? formatDistanceToNowStrict(toDate(d), { addSuffix: true }) : '')
export const today = () => format(new Date(), 'yyyy-MM-dd')
export const addDays = (days: number, from = new Date()) => format(new Date(from.getTime() + days * 86400000), 'yyyy-MM-dd')

export function daysOverdue(inv: Pick<Invoice, 'due_date'>) {
  if (!inv.due_date) return 0
  return differenceInCalendarDays(new Date(), toDate(inv.due_date))
}

/** Display status: adds a virtual "overdue" on top of stored status. */
export function invoiceDisplayStatus(inv: Invoice): string {
  if (inv.kind === 'invoice' && ['sent', 'viewed', 'partial'].includes(inv.status) && inv.balance > 0 && daysOverdue(inv) > 0) return 'overdue'
  return inv.status
}

export const initials = (name?: string | null) =>
  (name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('') || '?'

export const titleCase = (s?: string | null) => (s ?? '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

export const CLIENT_TYPES: Record<string, string> = {
  private_owner: 'Homeowner',
  condo_unit_owner: 'Condo unit owner',
  condo_corporation: 'Condo corporation',
  landlord: 'Landlord / rental owner',
  tenant: 'Tenant / renter',
  commercial: 'Commercial / business',
  property_manager: 'Property manager',
  coop: 'Housing co-operative',
  institutional: 'Institutional / public',
  insurer: 'Insurer / adjuster',
  other: 'Other',
}

export const PAYMENT_METHODS: Record<string, string> = {
  card: 'Card (online)',
  etransfer: 'Interac e-Transfer',
  cheque: 'Cheque',
  cash: 'Cash',
  insurer: 'Insurer payment',
  bank_transfer: 'Bank transfer / EFT',
  other: 'Other',
}

export const LOSS_TYPES = ['Water damage', 'Burst / frozen pipe', 'Sewer backup', 'Flood / groundwater', 'Roof leak', 'Fire & smoke damage', 'Mould', 'Storm / wind damage', 'Ice damming', 'Vandalism / break-in', 'Vehicle or impact damage', 'Asbestos / hazardous materials', 'Renovation (no loss)', 'Other']

export const PROVINCES: [string, string][] = [['ON', 'Ontario'], ['QC', 'Quebec'], ['BC', 'British Columbia'], ['AB', 'Alberta'], ['MB', 'Manitoba'], ['SK', 'Saskatchewan'], ['NS', 'Nova Scotia'], ['NB', 'New Brunswick'], ['NL', 'Newfoundland and Labrador'], ['PE', 'Prince Edward Island'], ['YT', 'Yukon'], ['NT', 'Northwest Territories'], ['NU', 'Nunavut']]

export const GTA_CITIES = ['Toronto', 'North York', 'Scarborough', 'Etobicoke', 'East York', 'York', 'Mississauga', 'Brampton', 'Vaughan', 'Markham', 'Richmond Hill', 'Oakville', 'Burlington', 'Milton', 'Pickering', 'Ajax', 'Whitby', 'Oshawa', 'Newmarket', 'Aurora', 'King City', 'Stouffville', 'Caledon', 'Georgina', 'Halton Hills', 'Hamilton']

/** Common Canadian property insurers (type to search, or enter any other). */
export const INSURERS = ['Intact Insurance', 'Aviva Canada', 'Desjardins Insurance', 'TD Insurance', 'The Co-operators', 'Economical Insurance', 'Definity Insurance', 'Wawanesa Insurance', 'RSA Canada', 'Gore Mutual', 'Allstate Canada', 'Belairdirect', 'CAA Insurance', 'Sonnet Insurance', 'Travelers Canada', 'Northbridge Insurance', 'Chubb Insurance', 'Zurich Canada', 'Pembridge Insurance', 'Unica Insurance', 'Portage Mutual', 'SGI Canada', 'Peel Mutual', 'Optimum Insurance', 'Square One Insurance', 'Lloyd’s (via broker)']

export const UNITS = ['ea', 'hrs', 'days', 'sq ft', 'lin ft', 'cu yd', 'loads', 'lump sum', 'm²', 'week', 'month']

export const SERVICES = ['Water Damage', 'Fire & Smoke Damage', 'Mould Remediation', 'Structural Drying', 'Storm Damage', 'Sewage Cleanup', 'Reconstruction', 'General Contracting', 'Renovation']

export const DOC_LABEL: Record<string, string> = {
  work_authorization: 'Work Authorization',
  certificate: 'Certificate of Satisfaction',
}

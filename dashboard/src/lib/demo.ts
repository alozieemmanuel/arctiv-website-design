/* Demo backend: the whole Hub runs in the browser with sample data stored in
   localStorage. It mirrors the database triggers and public functions so the
   experience matches production. */
import type { Backend } from './db'
import { clientRoles } from './propertyTypes'
import type { Company, Doc, Invoice, LineItem, Payment, PortalData, Staff, Tables, TableName } from './types'
import { computeTotals, uid } from './calc'
import { buildLines, toLineItems } from './measure'
import { fingerprint } from './estimateFile'
import { observationsFor } from './baseline'

const KEY = 'arctiv-hub-demo-v9'

// Statistics Canada table 18-10-0289-01, Toronto, residential buildings (published figures)
const BCPI: [string, string, number, string][] = [
  ['composite','2025-07-01',105.9,'2026-01-27'],
  ['composite','2025-10-01',106.4,'2026-04-28'],
  ['composite','2026-01-01',106.5,'2026-10-29'],
  ['composite','2026-04-01',105.8,'2026-10-29'],
  ['composite','2026-07-01',106.2,'2026-10-29'],
  ['openings','2025-07-01',105.5,'2026-01-27'],
  ['openings','2025-10-01',106.3,'2026-04-28'],
  ['openings','2026-01-01',106.7,'2026-10-29'],
  ['openings','2026-04-01',107.1,'2026-10-29'],
  ['openings','2026-07-01',107.7,'2026-10-29'],
  ['finishes','2025-07-01',111.3,'2026-01-27'],
  ['finishes','2025-10-01',114.3,'2026-04-28'],
  ['finishes','2026-01-01',113.2,'2026-10-29'],
  ['finishes','2026-04-01',111.6,'2026-10-29'],
  ['finishes','2026-07-01',112.8,'2026-10-29'],
  ['plumbing','2025-07-01',113.1,'2026-01-27'],
  ['plumbing','2025-10-01',114.5,'2026-04-28'],
  ['plumbing','2026-01-01',118.5,'2026-10-29'],
  ['plumbing','2026-04-01',120.1,'2026-10-29'],
  ['plumbing','2026-07-01',120.7,'2026-10-29'],
  ['hvac','2025-07-01',110.2,'2026-01-27'],
  ['hvac','2025-10-01',111.8,'2026-04-28'],
  ['hvac','2026-01-01',114.5,'2026-10-29'],
  ['hvac','2026-04-01',115.8,'2026-10-29'],
  ['hvac','2026-07-01',116.7,'2026-10-29'],
  ['electrical','2025-07-01',106.4,'2026-01-27'],
  ['electrical','2025-10-01',105.4,'2026-04-28'],
  ['electrical','2026-01-01',106.5,'2026-10-29'],
  ['electrical','2026-04-01',108.3,'2026-10-29'],
  ['electrical','2026-07-01',109.3,'2026-10-29'],
  ['general','2025-07-01',117.9,'2026-01-27'],
  ['general','2025-10-01',118.3,'2026-04-28'],
  ['general','2026-01-01',118.9,'2026-10-29'],
  ['general','2026-04-01',119.6,'2026-10-29'],
  ['general','2026-07-01',120.1,'2026-10-29'],
  ['demolition','2025-07-01',104.1,'2026-01-27'],
  ['demolition','2025-10-01',104.1,'2026-04-28'],
  ['demolition','2026-01-01',104.1,'2026-10-29'],
  ['demolition','2026-04-01',104.1,'2026-10-29'],
  ['demolition','2026-07-01',106.6,'2026-10-29'],
  ['wood','2025-07-01',101.2,'2026-01-27'],
  ['wood','2025-10-01',100.2,'2026-04-28'],
  ['wood','2026-01-01',101.4,'2026-10-29'],
  ['wood','2026-04-01',98.9,'2026-10-29'],
  ['wood','2026-07-01',98.3,'2026-10-29'],
  ['thermal','2025-07-01',109.0,'2026-01-27'],
  ['thermal','2025-10-01',111.2,'2026-04-28'],
  ['thermal','2026-01-01',112.7,'2026-10-29'],
  ['thermal','2026-04-01',113.3,'2026-10-29'],
  ['thermal','2026-07-01',113.6,'2026-10-29'],
]

type DB = { [K in TableName]: Tables[K][] }

/** Sample codes and price splits for the demo price book (material, labour, equipment add up to the unit price) */
const PB_META: Record<string, { code: string; act: '+' | '-' | '&' | 'R' | 'I' | 'M'; split: [number, number, number]; xact?: string }> = {
  pb1: { code: 'WTR-EXT', act: '-', split: [0, 0.85, 0.5] },
  pb2: { code: 'WTR-AMB', act: '+', split: [0.18, 0.24, 0] },
  pb3: { code: 'DEM-FCUT', act: '-', split: [0, 2.15, 0] },
  pb4: { code: 'DEM-BASE', act: '-', split: [0, 1.1, 0] },
  pb5: { code: 'DEM-CPT', act: '-', split: [0, 0.95, 0] },
  pb6: { code: 'EQP-DEHU', act: '+', split: [0, 0, 95] },
  pb7: { code: 'EQP-AIRM', act: '+', split: [0, 0, 32] },
  pb8: { code: 'WTR-MON', act: '+', split: [0, 160, 25] },
  pb9: { code: 'DRY-HANG', act: '+', split: [3.1, 6.4, 0], xact: 'DRY 1/2' },
  pb10: { code: 'INS-BATT', act: '+', split: [1.05, 1.35, 0] },
  pb11: { code: 'PNT-WALL', act: '+', split: [0.45, 1.4, 0] },
  pb12: { code: 'PNT-CEIL', act: '+', split: [0.4, 1.25, 0] },
  pb13: { code: 'FLR-LVP', act: '+', split: [4.35, 3.5, 0] },
  pb14: { code: 'FLR-ENG', act: '+', split: [9.25, 5.5, 0] },
  pb15: { code: 'TRM-BASE', act: '+', split: [3.15, 5.1, 0] },
  pb16: { code: 'CLN-SOOT', act: '+', split: [0.1, 0.8, 0] },
  pb17: { code: 'CLN-HEPA', act: '+', split: [0.05, 0.35, 0.15] },
  pb18: { code: 'GEN-DUMP', act: '+', split: [0, 250, 400] },
  pb19: { code: 'GEN-CONT', act: 'R', split: [0, 85, 0] },
}


const iso = (daysAgo: number, hour = 10) => {
  const d = new Date(Date.now() - daysAgo * 86400000)
  d.setHours(hour, 15, 0, 0)
  return d.toISOString()
}
const day = (daysAgo: number) => iso(daysAgo).slice(0, 10)

const company: Company = {
  id: 1,
  company_name: 'Arctiv',
  legal_name: 'Arctiv',
  tagline: 'Emergency Restoration · Reconstruction · Renovation',
  email: 'contact@arctiv.ca',
  phone: '+1 (437) 476 2407',
  website: 'www.arctiv.ca',
  address_line: '',
  city: 'Toronto',
  province: 'ON',
  postal_code: '',
  hst_number: '',
  logo_url: `${import.meta.env.BASE_URL}arctiv_logo.png`,
  app_url: '',
  invoice_prefix: 'INV-',
  estimate_prefix: 'EST-',
  wa_prefix: 'WA-',
  cos_prefix: 'COS-',
  job_prefix: 'AR-',
  next_invoice: 1013,
  next_estimate: 1006,
  next_wa: 1005,
  next_cos: 1003,
  next_job: 109,
  default_tax_rate: 13,
  default_overhead_pct: 10,
  default_profit_pct: 5,
  deposit_threshold: 50000,
  large_deposit_pct: 25,
  private_deposit_pct: 50,
  private_progress_pct: 40,
  private_final_pct: 10,
  default_terms_days: 15,
  default_invoice_notes: 'Thank you for trusting Arctiv Services with your property.',
  default_invoice_terms: 'Payment is due by the date shown. Overdue balances may be subject to interest of 1.5% per month (18% per annum).',
  default_estimate_terms: 'This estimate is valid for 30 days. Pricing may change if hidden damage is discovered once work begins; any change will be approved in writing before work proceeds.',
  card_payments_enabled: true,
  etransfer_enabled: true,
  bank_transfer_enabled: true,
  bank_account_name: 'Arctiv Restoration Inc.',
  bank_name: 'Sample Bank',
  bank_institution_number: '000',
  bank_transit_number: '00000',
  bank_account_number: '0000000',
  bank_swift: 'SAMPCATT',
  bank_instructions: 'Send a bank transfer or wire and put the invoice number in the payment reference.',
  etransfer_email: 'contact@arctiv.ca',
  etransfer_instructions: 'Send an Interac e-Transfer to contact@arctiv.ca and include the invoice number in the message. Auto-deposit is enabled.',
  cheque_enabled: true,
  cheque_payable_to: 'Arctiv Services Inc.',
  consumer_notice:
    'You may cancel this agreement at any time during the period that ends ten (10) days after the day you receive a written copy of the agreement. You do not need a reason to cancel. If work begins during this period, you may be responsible for reasonable compensation for work and materials provided. To cancel, notify Arctiv in writing at contact@arctiv.ca.',
  emergency_notice:
    'You asked Arctiv to begin work immediately to protect your property from further damage. Emergency work is usually completed within 3 to 7 days, so it may be finished before any cancellation period ends. If you cancel, you remain responsible for the emergency work already performed and the materials and equipment already supplied, at the rates set out in this authorization. Repairs or rebuilding after the emergency phase are covered by a separate written estimate.',
  reminders_enabled: true,
  reminder_days_before: 3,
  reminder_days_after: [1, 7, 14],
  temp_unit: 'F',
  labour_cost_rate: 45,
  automations: { since: new Date(Date.now() - 30 * 86400000).toISOString(), welcome: { on: true }, status: { on: true }, review: { on: true, days: 3 }, estimate48: { on: true }, digest: { on: true } },
  google_review_url: 'https://g.page/r/arctiv-demo/review',
  quo_phone_number: '+14374762407',
  quo_connected_at: new Date(Date.now() - 20 * 86400000).toISOString(),
  email_signature: 'The Arctiv Team\n+1 (437) 476 2407 · contact@arctiv.ca · arctiv.ca',
}

function item(description: string, qty: number, rate: number, details = '', unit = ''): LineItem {
  return { id: uid(), description, details, qty, rate, unit, taxable: true }
}

function seed(): DB {
  const clients: Tables['clients'][] = [
    { id: 'c1', type: 'condo_corporation', name: 'TSCC 2417', corporation_number: 'TSCC No. 2417', management_company: 'Brookfield Residential Management', contact_name: 'Amanda Liu', contact_title: 'Property Manager', email: 'amanda.liu@example.com', phone: '(416) 555-0142', address_line: '88 Harbour St', city: 'Toronto', province: 'ON', postal_code: 'M5J 0C3', tags: ['condo', 'repeat'], created_at: iso(170) },
    { id: 'c2', type: 'private_owner', name: 'Daniel & Priya Mensah', contact_name: 'Daniel Mensah', email: 'daniel.mensah@example.com', phone: '(905) 555-0187', address_line: '14 Maple Grove Dr', city: 'Mississauga', province: 'ON', postal_code: 'L5M 4T2', tags: [], created_at: iso(120) },
    { id: 'c3', type: 'property_manager', name: 'Crossbridge Condominium Services', contact_name: 'Robert Hale', contact_title: 'Senior PM', email: 'rhale@example.com', phone: '(416) 555-0110', address_line: '2 Bloor St W', city: 'Toronto', province: 'ON', tags: ['pm'], created_at: iso(150) },
    { id: 'c4', type: 'private_owner', name: 'Sarah Thompson', email: 'sarah.t@example.com', phone: '(647) 555-0123', address_line: '301 Kingsway Cres', city: 'Etobicoke', province: 'ON', postal_code: 'M8X 2S2', tags: [], created_at: iso(60) },
    { id: 'c5', type: 'condo_corporation', name: 'YRSCC 1188', corporation_number: 'YRSCC No. 1188', management_company: 'Del Property Management', contact_name: 'Kevin Osei', contact_title: 'Property Manager', email: 'kosei@example.com', phone: '(905) 555-0199', address_line: '9255 Jane St', city: 'Vaughan', province: 'ON', tags: ['condo'], created_at: iso(90) },
    { id: 'c6', type: 'commercial', name: 'Lakeshore Dental Group', contact_name: 'Dr. Elena Ruiz', email: 'office@example.com', phone: '(905) 555-0170', address_line: '1200 Lakeshore Rd E', city: 'Oakville', province: 'ON', tags: [], created_at: iso(40) },
  ]
  for (const c of clients) c.portal_token = uid()
  clients[0].portal_sent_at = iso(160); clients[0].portal_viewed_at = iso(30)
  clients[1].portal_sent_at = iso(44); clients[1].portal_viewed_at = iso(1, 19)
  clients[3].portal_sent_at = iso(19); clients[3].portal_viewed_at = iso(0, 8)
  clients[4].portal_sent_at = iso(12)
  const projects: Tables['projects'][] = [
    { id: 'p1', referral_source: 'Property manager', referred_by: 'Brookfield Residential Management', job_number: 'AR-26-101', name: 'Unit 1704 & 1604 water escape', client_id: 'c1', status: 'completed', service_type: 'Water Damage', loss_address: '88 Harbour St, Units 1704 & 1604, Toronto', loss_type: 'Water damage', date_of_loss: day(160), start_date: day(160), completion_date: day(110), claim_number: 'CLM-88-44120', insurer: 'Intact Insurance', adjuster_name: 'Mark Chen', adjuster_email: 'mchen@example.com', deductible: 25000, po_number: 'PO-2417-0912', contract_value: 48600, job_type: 'repairs', xactimate_ref: 'TSCC2417-1704', created_at: iso(160) },
    { id: 'p2', referral_source: 'Insurance adjuster', referred_by: 'Julie Park, Aviva', job_number: 'AR-26-102', name: 'Basement flood & rebuild', client_id: 'c2', status: 'active', service_type: 'Reconstruction', loss_address: '14 Maple Grove Dr, Mississauga', loss_type: 'Water damage', date_of_loss: day(45), start_date: day(44), claim_number: 'AV-2026-77812', insurer: 'Aviva Canada', adjuster_name: 'Julie Park', deductible: 1000, contract_value: 38250, job_type: 'repairs', xactimate_ref: 'MENSAH-AV77812', created_at: iso(45) },
    { id: 'p3', referral_source: 'Google search', job_number: 'AR-26-103', name: 'Kitchen fire — smoke & soot', client_id: 'c4', status: 'active', service_type: 'Fire & Smoke Damage', loss_address: '301 Kingsway Cres, Etobicoke', loss_type: 'Fire & smoke damage', date_of_loss: day(20), start_date: day(19), claim_number: 'TD-55102-F', insurer: 'TD Insurance', adjuster_name: 'Omar Haddad', deductible: 2500, contract_value: 22400, job_type: 'repairs', payer_type: 'private', created_at: iso(20) },
    { id: 'p4', referral_source: 'Repeat customer', referred_by: 'Del Property Management', job_number: 'AR-26-104', name: 'Parking garage sewer backup', client_id: 'c5', status: 'active', service_type: 'Sewage Cleanup', loss_address: '9255 Jane St, P2 Level, Vaughan', loss_type: 'Sewage backup', date_of_loss: day(12), start_date: day(12), claim_number: 'WAW-90311', insurer: 'Wawanesa', deductible: 10000, po_number: 'YR-1188-221', job_type: 'emergency', created_at: iso(12) },
    { id: 'p5', referral_source: 'Past client', referred_by: 'Referred by TSCC 2417', job_number: 'AR-26-105', name: 'Clinic renovation — phase 1', client_id: 'c6', status: 'lead', service_type: 'Renovation', loss_address: '1200 Lakeshore Rd E, Oakville', job_type: 'renovation', created_at: iso(6) },
  ]
  const inv = (o: Partial<Invoice> & Pick<Invoice, 'id' | 'number' | 'items'>): Invoice => {
    const base: Invoice = {
      kind: 'invoice', status: 'sent', bill_to: {}, issue_date: day(10), due_date: day(-5), discount_type: 'amount', discount_value: 0,
      tax_rate: 13, holdback_pct: 0, deposit_pct: 0, subtotal: 0, discount_total: 0, tax_total: 0, total: 0, holdback_total: 0,
      overhead_pct: 10, profit_pct: 5, overhead_total: 0, profit_total: 0, payment_schedule: [], billing_stage: null, stage_pct: null,
      amount_paid: 0, balance: 0, allow_card: true, allow_etransfer: true, public_token: uid(), reminders_enabled: true,
      notes: company.default_invoice_notes, terms: company.default_invoice_terms, created_at: iso(10), ...o,
    } as Invoice
    return { ...base, ...computeTotals(base) }
  }
  const bt = (cid: string) => {
    const c = clients.find((x) => x.id === cid)!
    return { name: c.name, contact: c.contact_name ?? '', email: c.email ?? '', phone: c.phone ?? '', address: [c.address_line, c.city, c.province, c.postal_code].filter(Boolean).join(', ') }
  }
  const invoices: Invoice[] = [
    inv({ id: 'i1', number: 'INV-1001', client_id: 'c1', project_id: 'p1', bill_to: bt('c1'), issue_date: day(150), due_date: day(135), created_at: iso(150), sent_at: iso(150), viewed_at: iso(149), status: 'paid', paid_at: iso(138), amount_paid: 0, items: [item('Emergency water extraction', 1, 4850, 'Units 1704 & 1604, corridor'), item('Structural drying — equipment rental', 6, 1250, 'Dehumidifiers & air movers', 'days'), item('Moisture mapping & monitoring', 6, 185, '', 'visits')] }),
    inv({ id: 'i2', number: 'INV-1002', client_id: 'c1', project_id: 'p1', bill_to: bt('c1'), issue_date: day(112), due_date: day(97), created_at: iso(112), sent_at: iso(112), viewed_at: iso(111), status: 'paid', items: [item('Drywall replacement & taping', 420, 9.5, '', 'sq ft'), item('Paint — walls & ceilings', 1, 3650), item('Flooring — engineered hardwood', 380, 14.75, '', 'sq ft'), item('Baseboards & trim', 210, 8.25, '', 'lin ft')] }),
    inv({ id: 'i3', number: 'INV-1003', client_id: 'c2', project_id: 'p2', bill_to: bt('c2'), issue_date: day(42), due_date: day(27), created_at: iso(42), sent_at: iso(42), viewed_at: iso(40), status: 'paid', items: [item('Emergency response & water extraction', 1, 2650), item('Antimicrobial treatment', 1, 780), item('Drying equipment', 5, 420, '', 'days')] }),
    inv({ id: 'i4', number: 'INV-1004', client_id: 'c2', project_id: 'p2', bill_to: bt('c2'), issue_date: day(18), due_date: day(3), created_at: iso(18), sent_at: iso(18), viewed_at: iso(16), status: 'partial', items: [item('Basement rebuild — framing & insulation', 1, 8400), item('Drywall & finishing', 1, 6200), item('Luxury vinyl plank flooring', 720, 7.85, '', 'sq ft')] }),
    inv({ id: 'i5', number: 'INV-1005', client_id: 'c4', project_id: 'p3', bill_to: bt('c4'), issue_date: day(16), due_date: day(1), created_at: iso(16), sent_at: iso(16), status: 'sent', items: [item('Smoke & soot cleaning — kitchen and main floor', 1, 5200), item('Odour control — thermal fogging', 1, 1450), item('Contents pack-out & cleaning', 1, 2300)] }),
    inv({ id: 'i6', number: 'INV-1006', client_id: 'c5', project_id: 'p4', bill_to: bt('c5'), issue_date: day(9), due_date: day(-21), created_at: iso(9), sent_at: iso(9), viewed_at: iso(8), status: 'viewed', holdback_pct: 10, items: [item('Category 3 sewage extraction — P2 level', 1, 9800), item('Disinfection & HEPA cleaning', 1, 4200), item('Debris removal & disposal', 3, 650, '', 'loads')] }),
    inv({ id: 'i7', number: 'INV-1007', client_id: 'c3', bill_to: bt('c3'), issue_date: day(75), due_date: day(60), created_at: iso(75), sent_at: iso(75), status: 'paid', items: [item('Mould remediation — suite 402', 1, 6800), item('Air quality testing', 2, 450)] }),
    inv({ id: 'i8', number: 'INV-1008', client_id: 'c3', bill_to: bt('c3'), issue_date: day(2), due_date: day(-13), created_at: iso(2), status: 'draft', items: [item('Storm damage — roof tarp & board-up', 1, 1850)] }),
    inv({ id: 'e1', kind: 'estimate', number: 'EST-1003', client_id: 'c6', project_id: 'p5', bill_to: bt('c6'), issue_date: day(5), due_date: day(-25), created_at: iso(5), sent_at: iso(5), viewed_at: iso(4), status: 'viewed', terms: company.default_estimate_terms, deposit_pct: 25, payment_schedule: [{ stage: 'deposit', label: 'Deposit before work begins', pct: 25 }, { stage: 'progress', label: 'As work progresses', pct: 65 }, { stage: 'final', label: 'On completion and sign-off', pct: 10 }], items: [item('Demolition & site protection', 1, 4800), item('Framing & drywall — 3 operatories', 1, 18500), item('Electrical & lighting', 1, 9600), item('Flooring — sheet vinyl', 1200, 9.25, '', 'sq ft')] }),
    inv({ id: 'e2', kind: 'estimate', number: 'EST-1004', client_id: 'c4', project_id: 'p3', bill_to: bt('c4'), issue_date: day(14), due_date: day(-16), created_at: iso(14), sent_at: iso(14), status: 'accepted', accepted_at: iso(13), accepted_by: 'Sarah Thompson', terms: company.default_estimate_terms, deposit_pct: 50, payment_schedule: [{ stage: 'deposit', label: 'Deposit before work begins', pct: 50 }, { stage: 'progress', label: 'As work progresses', pct: 40 }, { stage: 'final', label: 'On completion and sign-off', pct: 10 }], items: [item('Kitchen rebuild — cabinets & counters', 1, 14200), item('Paint — main floor', 1, 3800)] }),
  ]
  // 50% deposit billed against the approved kitchen rebuild estimate
  const e2 = invoices.find((x) => x.id === 'e2')!
  invoices.push(inv({ id: 'i9', number: 'INV-1009', client_id: 'c4', project_id: 'p3', bill_to: bt('c4'), issue_date: day(12), due_date: day(12), created_at: iso(12), sent_at: iso(12), viewed_at: iso(12), status: 'paid', source_estimate_id: 'e2', billing_stage: 'deposit', stage_pct: 50, overhead_pct: 0, profit_pct: 0,
    items: [{ ...item('Deposit — 50% of estimate EST-1004', 1, Math.round((e2.subtotal + e2.overhead_total + e2.profit_total) * 50) / 100, 'Deposit before work begins.'), taxable: true }] }))
  const pay = (id: string, invoice_id: string, amount: number, method: Payment['method'], daysAgo: number, reference = ''): Payment => ({ id, invoice_id, amount, method, reference, paid_at: day(daysAgo), created_at: iso(daysAgo) })
  const payments: Payment[] = [
    pay('y1', 'i1', invoices[0].total, 'insurer', 138, 'Intact EFT 99120'),
    pay('y2', 'i2', invoices[1].total, 'cheque', 96, 'Cheque #4471'),
    pay('y3', 'i3', invoices[2].total, 'card', 33, 'pi_3Qx…'),
    pay('y4', 'i4', 10000, 'etransfer', 8, 'e-Transfer CA9ZhT'),
    pay('y5', 'i7', invoices[6].total, 'bank_transfer', 58, 'EFT'),
    pay('y6', 'i9', invoices.find((x) => x.id === 'i9')!.total, 'etransfer', 11, 'e-Transfer CA4KpQ'),
  ]
  for (const p of payments) {
    const i = invoices.find((x) => x.id === p.invoice_id)!
    i.amount_paid += p.amount
    Object.assign(i, computeTotals(i))
  }
  const documents: Doc[] = [
    { id: 'd1', kind: 'work_authorization', variant: 'condo', number: 'WA-1001', status: 'signed', client_id: 'c1', project_id: 'p1', public_token: uid(), sent_at: iso(160), viewed_at: iso(160), signed_at: iso(160), created_at: iso(160), signer_email: 'amanda.liu@example.com',
      data: { corporation_name: 'TSCC No. 2417', management_company: 'Brookfield Residential Management', pm_contact: '(416) 555-0142 · amanda.liu@example.com', signer_title: 'Property Manager', po_reference: 'PO-2417-0912', loss_address: '88 Harbour St, Units 1704 & 1604, Toronto', job_number: 'AR-26-101', date_of_loss: day(160), type_of_loss: 'Water damage', emergency_mitigation: true, permanent_repairs: true, scope: 'Emergency extraction, drying and rebuild per estimate EST-1001', price_limit: 'Per Arctiv 2026 rate sheet; rebuild per approved estimate', insurer: 'Intact Insurance — Mark Chen', claim_number: 'CLM-88-44120', deductible: '25,000.00', request_direct_payment: true } },
    { id: 'd2', kind: 'work_authorization', variant: 'private', number: 'WA-1002', status: 'signed', client_id: 'c2', project_id: 'p2', public_token: uid(), sent_at: iso(44), viewed_at: iso(44), signed_at: iso(44), created_at: iso(44), signer_email: 'daniel.mensah@example.com',
      data: { owner_names: 'Daniel Mensah, Priya Mensah', owner_contact: '(905) 555-0187 · daniel.mensah@example.com', owner2_required: true, loss_address: '14 Maple Grove Dr, Mississauga', job_number: 'AR-26-102', date_of_loss: day(45), type_of_loss: 'Water damage', emergency_mitigation: true, permanent_repairs: false, scope: 'Emergency water extraction, removal of affected materials and structural drying', price_limit: 'Per Arctiv 2026 rate sheet', insurer: 'Aviva Canada — Julie Park', claim_number: 'AV-2026-77812', deductible: '1,000.00', request_direct_payment: true, include_consumer_notice: true } },
    { id: 'd3', kind: 'work_authorization', variant: 'condo', number: 'WA-1004', status: 'viewed', client_id: 'c5', project_id: 'p4', public_token: uid(), sent_at: iso(12), viewed_at: iso(11), created_at: iso(12), signer_email: 'kosei@example.com',
      data: { corporation_name: 'YRSCC No. 1188', management_company: 'Del Property Management', pm_contact: '(905) 555-0199 · kosei@example.com', signer_title: 'Property Manager', po_reference: 'YR-1188-221', loss_address: '9255 Jane St, P2 Level, Vaughan', job_number: 'AR-26-104', date_of_loss: day(12), type_of_loss: 'Sewage backup', emergency_mitigation: true, permanent_repairs: false, scope: 'Category 3 extraction, disinfection, debris removal', price_limit: 'Not to exceed $25,000 incl. HST without written approval', insurer: 'Wawanesa', claim_number: 'WAW-90311', deductible: '10,000.00', request_direct_payment: false } },
    { id: 'd4', kind: 'certificate', variant: 'condo', number: 'COS-1001', status: 'signed', client_id: 'c1', project_id: 'p1', public_token: uid(), sent_at: iso(110), viewed_at: iso(110), signed_at: iso(109), created_at: iso(110),
      data: { corporation_name: 'TSCC No. 2417', management_company: 'Brookfield Residential Management', service_address: '88 Harbour St, Units 1704 & 1604, Toronto', claim_number: 'CLM-88-44120', po_number: 'PO-2417-0912', deductible: '25,000.00', type_of_loss: 'Water damage', date_of_loss: day(160), date_completed: day(110), insurer: 'Intact Insurance — Mark Chen', direction_type: 'direct', job_number: 'AR-26-101' } },
    { id: 'd5', kind: 'certificate', variant: 'private', number: 'COS-1002', status: 'draft', client_id: 'c2', project_id: 'p2', public_token: uid(), created_at: iso(1),
      data: { owner_names: 'Daniel Mensah, Priya Mensah', owner_contact: '(905) 555-0187', owner2_required: true, service_address: '14 Maple Grove Dr, Mississauga', claim_number: 'AV-2026-77812', deductible: '1,000.00', type_of_loss: 'Water damage', date_of_loss: day(45), date_completed: day(1), insurer: 'Aviva Canada — Julie Park', direction_type: 'joint', job_number: 'AR-26-102' } },
  ]
  const inquiries: Tables['inquiries'][] = [
    { id: 'q1', name: 'Michael Brennan', email: 'm.brennan@example.com', phone: '(416) 555-0133', service: 'Water Damage', urgency: 'Emergency', message: 'Pipe burst in the upstairs bathroom, water coming through the kitchen ceiling. Need someone ASAP.', source: 'website', status: 'new', created_at: iso(0, 8) },
    { id: 'q2', name: 'Fatima Al-Sayed', email: 'fatima.as@example.com', phone: '(905) 555-0161', service: 'Mould Remediation', urgency: 'Quote', message: 'Noticed mould in the basement cold cellar. Looking for an inspection and quote.', source: 'website', status: 'new', created_at: iso(1, 14) },
    { id: 'q3', name: 'Greg Patterson', email: 'gpatterson@example.com', phone: '(647) 555-0199', service: 'Reconstruction', urgency: 'Urgent', message: 'Insurance approved rebuild after a fire in our garage. Need a contractor that works with adjusters.', source: 'website', status: 'contacted', created_at: iso(3, 11) },
    { id: 'q4', name: 'Elena Ruiz', email: 'office@example.com', phone: '(905) 555-0170', service: 'General Contracting', urgency: 'Quote', message: 'Renovating 3 operatories in our dental clinic.', source: 'website', status: 'quoted', client_id: 'c6', project_id: 'p5', created_at: iso(8, 9) },
    { id: 'q5', name: 'Kevin Osei', email: 'kosei@example.com', phone: '(905) 555-0199', service: 'Sewage Cleanup', urgency: 'Emergency', message: 'Sewer backup in P2 parking level of our condo building.', source: 'website', status: 'won', client_id: 'c5', project_id: 'p4', created_at: iso(12, 6) },
    { id: 'q7', name: 'SellAgentAI.com', email: 'rep@sellagentai.example', phone: '', service: 'General Contracting', urgency: 'Quote', message: 'Hi there, I came across your website. SellAgentAI is an AI sales agent that answers every lead in seconds and books appointments 24/7. Contractors get 3x more leads booked. Start your free trial today, no credit card required: https://sellagentai.example/start\n\nNot interested? Reply "stop" to unsubscribe.', source: 'website', status: 'spam', created_at: iso(0, 3),
      metadata: { spam: { score: 17, reasons: ['Sells chatbots or AI agents', 'Promises more leads or sales', 'Free trial, demo or "no credit card"', 'Has an unsubscribe line', 'Name is a website address'], filtered_by: 'filter' } } },
    { id: 'q8', name: 'Ryan from RankBoost', email: 'ryan@rankboost.example', phone: '', service: 'Water Damage', urgency: 'Quote', message: 'Your website is not showing on the first page of Google for "water damage Toronto". Our SEO team can get you ranking #1 with high-authority backlinks. Would you like a free SEO audit?', source: 'website', status: 'spam', created_at: iso(2, 10),
      metadata: { spam: { score: 5, reasons: ['Offers SEO or backlinks', 'Free trial, demo or "no credit card"', 'Sales-pitch wording'], filtered_by: 'filter' } } },
    { id: 'q6', name: 'Linda Chow', email: 'lchow@example.com', phone: '(416) 555-0102', service: 'Storm Damage', urgency: 'Urgent', message: 'Tree branch through the roof after last night\'s storm.', source: 'website', status: 'new', created_at: iso(0, 6) },
  ]
  const activity: Tables['activity'][] = [
    { id: uid(), entity_type: 'inquiry', entity_id: 'q1', action: 'created', message: 'New Emergency inquiry from Michael Brennan', actor: 'website', created_at: iso(0, 8) },
    { id: uid(), entity_type: 'inquiry', entity_id: 'q6', action: 'created', message: 'New Urgent inquiry from Linda Chow', actor: 'website', created_at: iso(0, 6) },
    { id: uid(), entity_type: 'invoice', entity_id: 'i6', action: 'viewed', message: 'Invoice INV-1006 was viewed by the client', actor: 'client', created_at: iso(8) },
    { id: uid(), entity_type: 'invoice', entity_id: 'i4', action: 'paid', message: '$10,000.00 e-Transfer recorded for INV-1004', actor: 'staff', created_at: iso(8) },
    { id: uid(), entity_type: 'estimate', entity_id: 'e1', action: 'viewed', message: 'Estimate EST-1003 was viewed by the client', actor: 'client', created_at: iso(4) },
    { id: uid(), entity_type: 'work_authorization', entity_id: 'd3', action: 'viewed', message: 'WA-1004 was opened by the client', actor: 'client', created_at: iso(11) },
    { id: uid(), entity_type: 'estimate', entity_id: 'e2', action: 'accepted', message: 'Estimate EST-1004 was accepted by Sarah Thompson', actor: 'client', created_at: iso(13) },
  ]
  // Crew and this week's schedule
  const crew: Tables['crew'][] = [
    { id: 'w1', hourly_cost: 42, name: 'Marcus Reid', trade: 'Lead technician', phone: '(416) 555-0191', color: '#0B1F3A', active: true, created_at: iso(200) },
    { id: 'w2', hourly_cost: 34, name: 'Jasmine Lee', trade: 'Water damage tech', phone: '(647) 555-0172', color: '#C77B30', active: true, created_at: iso(150) },
    { id: 'w3', hourly_cost: 38, name: 'Tomás García', trade: 'Carpenter', phone: '(905) 555-0156', color: '#0F766E', active: true, created_at: iso(120) },
    { id: 'w4', hourly_cost: 30, name: 'Kwame Asante', trade: 'Technician', phone: '(416) 555-0148', color: '#7C3AED', active: true, created_at: iso(60) },
  ]
  const at = (daysFromToday: number, h: number, m = 0) => {
    const d = new Date()
    d.setDate(d.getDate() + daysFromToday)
    d.setHours(h, m, 0, 0)
    return d.toISOString()
  }
  const visit = (id: string, project_id: string, title: string, visit_type: Tables['visits']['visit_type'], day: number, h: number, hours: number, crew_ids: string[], status: Tables['visits']['status'] = day < 0 ? 'done' : 'scheduled'): Tables['visits'] => ({
    id, project_id, title, visit_type, start_at: at(day, h), end_at: at(day, h + hours), crew_ids, status,
    address: projects.find((p) => p.id === project_id)?.loss_address ?? '', created_at: iso(Math.max(-day, 0) + 1),
  })
  const visits: Tables['visits'][] = [
    visit('v1', 'p4', 'Category 3 extraction & disinfection', 'emergency', -12, 7, 9, ['w1', 'w2', 'w4']),
    visit('v2', 'p4', 'Drying check & readings', 'monitoring', -11, 9, 2, ['w2']),
    visit('v3', 'p4', 'Drying check & readings', 'monitoring', -10, 9, 2, ['w2']),
    visit('v4', 'p4', 'Drying check, remove 2 air movers', 'monitoring', -9, 9, 2, ['w4']),
    visit('v5', 'p4', 'Final readings & equipment pickup', 'monitoring', -8, 10, 3, ['w2', 'w4']),
    visit('v6', 'p3', 'Cabinet & counter install', 'repairs', -1, 8, 8, ['w3', 'w1']),
    visit('v7', 'p3', 'Paint main floor', 'repairs', 0, 8, 7, ['w3', 'w4'], 'in_progress'),
    visit('v8', 'p5', 'Site walk with Dr. Ruiz', 'inspection', 0, 14, 1, ['w1']),
    visit('v9', 'p2', 'Flooring install', 'repairs', 1, 8, 8, ['w3']),
    visit('v10', 'p3', 'Final walkthrough & sign-off', 'repairs', 2, 15, 1, ['w1']),
    visit('v11', 'p2', 'Baseboards & trim', 'repairs', 3, 8, 6, ['w3', 'w4']),
  ]
  // Drying logs for the P2 sewage backup
  const log = (id: string, d: number, room: string, temp: number, rh: number, dehu: number, am: number, scrub: number, readings: [string, string, number, number][], technician: string): Tables['drying_logs'] => ({
    id, project_id: 'p4', log_date: day(12 - d), room, temp, rh, dehumidifiers: dehu, air_movers: am, air_scrubbers: scrub, heaters: 0,
    readings: readings.map(([material, location, value, goal]) => ({ material, location, value, goal })), technician, created_at: iso(12 - d),
  })
  const drying_logs: Tables['drying_logs'][] = [
    log('l1', 0, 'P2 storage rooms', 66, 78, 3, 8, 2, [['Drywall', 'Room 3 east wall, 12in', 38, 12], ['Wood framing / studs', 'Room 3 bottom plate', 31, 15], ['Concrete', 'Slab at drain', 6.8, 4]], 'Jasmine Lee'),
    log('l2', 0, 'P2 corridor', 66, 74, 1, 4, 1, [['Drywall', 'South wall, 12in', 29, 12]], 'Jasmine Lee'),
    log('l3', 1, 'P2 storage rooms', 72, 52, 3, 8, 2, [['Drywall', 'Room 3 east wall, 12in', 24, 12], ['Wood framing / studs', 'Room 3 bottom plate', 22, 15], ['Concrete', 'Slab at drain', 5.6, 4]], 'Jasmine Lee'),
    log('l4', 1, 'P2 corridor', 72, 50, 1, 4, 1, [['Drywall', 'South wall, 12in', 18, 12]], 'Jasmine Lee'),
    log('l5', 2, 'P2 storage rooms', 74, 41, 3, 6, 2, [['Drywall', 'Room 3 east wall, 12in', 16, 12], ['Wood framing / studs', 'Room 3 bottom plate', 17, 15], ['Concrete', 'Slab at drain', 4.6, 4]], 'Kwame Asante'),
    log('l6', 2, 'P2 corridor', 74, 40, 1, 2, 1, [['Drywall', 'South wall, 12in', 11, 12]], 'Kwame Asante'),
    log('l7', 3, 'P2 storage rooms', 73, 36, 2, 4, 1, [['Drywall', 'Room 3 east wall, 12in', 11, 12], ['Wood framing / studs', 'Room 3 bottom plate', 14, 15], ['Concrete', 'Slab at drain', 3.9, 4]], 'Jasmine Lee'),
  ]
  // Job costs
  const exp = (id: string, project_id: string, daysAgo: number, category: Tables['expenses']['category'], vendor: string, description: string, amount: number, paid_with = 'Company card'): Tables['expenses'] => ({
    id, project_id, spent_on: day(daysAgo), category, vendor, description, amount, tax: Math.round(amount * 13) / 100, paid_with, created_at: iso(daysAgo),
  })
  const expenses: Tables['expenses'][] = [
    exp('x1', 'p4', 12, 'materials', 'Home Depot', 'Antimicrobial, poly sheeting, PPE', 642.18),
    exp('x2', 'p4', 11, 'disposal', 'GFL Environmental', 'Bin rental & Category 3 disposal', 1180),
    exp('x3', 'p4', 12, 'equipment', 'Sunbelt Rentals', 'Extra truck-mount hoses', 215, 'Company account'),
    exp('x4', 'p3', 9, 'materials', 'IKEA Business', 'Kitchen cabinets & hardware', 6240.5, 'Company account'),
    exp('x5', 'p3', 8, 'subcontractor', 'Precision Countertops', 'Quartz counters, template & install', 3850, 'Cheque'),
    exp('x6', 'p3', 3, 'materials', 'Sherwin-Williams', 'Paint & primer', 486.9),
    exp('x7', 'p2', 30, 'materials', 'Home Depot', 'Framing lumber, insulation, vapour barrier', 2210.44),
    exp('x8', 'p2', 20, 'materials', 'Floor & Decor', 'Luxury vinyl plank (760 sq ft)', 3420, 'Company account'),
    exp('x9', 'p2', 25, 'subcontractor', 'Brightline Electric', 'Basement outlets & lighting', 1650, 'Cheque'),
    exp('x10', 'p1', 150, 'disposal', 'GFL Environmental', 'Drywall & flooring disposal', 890),
    exp('x11', 'p1', 115, 'materials', 'Rona', 'Drywall, mud, trim', 2875.3),
  ]
  const sig = (document_id: string, role: string, name: string, title = ''): Tables['signatures'] => ({ id: uid(), document_id, role, name, title, method: 'typed', image: `typed:${name}`, signed_at: documents.find((d) => d.id === document_id)?.signed_at ?? iso(1), ip: '99.230.14.2' })
  // Progress notes written for clients
  const upd = (id: string, project_id: string, daysAgo: number, hour: number, message: string, author_name: string, emailed = true): Tables['client_updates'] => ({
    id, project_id, message, author_name, emailed_at: emailed ? iso(daysAgo, hour) : null, created_at: iso(daysAgo, hour),
  })
  const client_updates: Tables['client_updates'][] = [
    upd('u1', 'p3', 19, 16, 'Our crew finished the emergency cleaning today. The smoke smell will fade over the next few days while the air scrubbers keep running.', 'Daniel Okafor'),
    upd('u2', 'p3', 9, 11, 'Your new kitchen cabinets have arrived and are stored safely in the garage. Installation is booked for the week ahead.', 'Daniel Okafor'),
    upd('u3', 'p3', 1, 17, 'Cabinets and counters are in. Painting of the main floor starts tomorrow at 8 am, and we expect to finish the same day.', 'Daniel Okafor'),
    upd('u4', 'p2', 30, 15, 'The basement is fully dry and the moisture readings have reached the target. Rebuilding starts with framing and insulation this week.', 'Priya Shah'),
    upd('u5', 'p2', 6, 10, 'Drywall and painting are complete. The flooring is booked for tomorrow, followed by baseboards and trim.', 'Priya Shah'),
    upd('u6', 'p4', 11, 18, 'Extraction and disinfection of the P2 level are complete. Drying equipment is running and a technician will take readings every morning.', 'Daniel Okafor'),
  ]

  // Price book: learned from past invoices plus common restoration items
  const pi = (id: string, category: string, name: string, unit: string, rate: number, basis: Tables['price_items']['basis'], source: Tables['price_items']['source'] = 'history', waste_pct = 0, description = ''): Tables['price_items'] => {
    // Arctiv code, usual activity and the split of the unit price into material / labour / equipment (sample figures)
    const meta = PB_META[id]
    const [m, l, e] = meta?.split ?? [0, rate, 0]
    return { id, category, name, unit, rate, basis, source, waste_pct, description, taxable: true, active: true, times_used: source === 'history' ? 3 : 0, created_at: iso(30), code: meta?.code ?? null, activity: meta?.act ?? null, material_rate: m, labour_rate: l, equipment_rate: e, xact_code: meta?.xact ?? null }
  }
  const price_items: Tables['price_items'][] = [
    pi('pb1', 'Water mitigation', 'Emergency service call & water extraction', 'sq ft', 1.35, 'floor_sf', 'history', 0, 'Truck-mounted extraction of standing water'),
    pi('pb2', 'Water mitigation', 'Antimicrobial treatment', 'sq ft', 0.42, 'floor_sf', 'history'),
    pi('pb3', 'Water mitigation', 'Flood cut & remove wet drywall', 'sq ft', 2.15, 'flood_cut_sf', 'starter', 0, 'Cut drywall from the floor up and bag debris'),
    pi('pb4', 'Water mitigation', 'Remove wet baseboard', 'lin ft', 1.1, 'perimeter_lf', 'starter'),
    pi('pb5', 'Water mitigation', 'Remove wet carpet & pad', 'sq ft', 0.95, 'floor_sf', 'starter'),
    pi('pb6', 'Drying equipment', 'Dehumidifier (LGR) per day', 'days', 95, 'days', 'history'),
    pi('pb7', 'Drying equipment', 'Air mover per day', 'days', 32, 'days', 'history'),
    pi('pb8', 'Drying equipment', 'Moisture monitoring visit', 'visits', 185, 'manual', 'history'),
    pi('pb9', 'Rebuild', 'Drywall replacement & taping', 'sq ft', 9.5, 'flood_cut_sf', 'history', 10),
    pi('pb10', 'Rebuild', 'Insulation, batt R-14', 'sq ft', 2.4, 'flood_cut_sf', 'starter', 5),
    pi('pb11', 'Rebuild', 'Paint walls, 2 coats', 'sq ft', 1.85, 'wall_sf', 'history'),
    pi('pb12', 'Rebuild', 'Paint ceiling', 'sq ft', 1.65, 'ceiling_sf', 'starter'),
    pi('pb13', 'Rebuild', 'Luxury vinyl plank flooring', 'sq ft', 7.85, 'floor_sf', 'history', 8),
    pi('pb14', 'Rebuild', 'Engineered hardwood flooring', 'sq ft', 14.75, 'floor_sf', 'history', 8),
    pi('pb15', 'Rebuild', 'Baseboards & trim', 'lin ft', 8.25, 'perimeter_lf', 'history', 5),
    pi('pb16', 'Cleaning', 'Smoke & soot cleaning, walls and ceiling', 'sq ft', 0.9, 'wall_sf', 'starter'),
    pi('pb17', 'Cleaning', 'HEPA vacuum & wipe down', 'sq ft', 0.55, 'floor_sf', 'starter'),
    pi('pb18', 'General', 'Debris removal & disposal', 'loads', 650, 'manual', 'history'),
    pi('pb19', 'General', 'Content manipulation (move & block)', 'room', 85, 'room', 'starter'),
  ]
  // Floor plan of the Mensah basement
  const rm = (id: string, name: string, l: number, w: number, x: number, y: number, extra: Partial<Tables['rooms']> = {}): Tables['rooms'] => ({ id, project_id: 'p2', name, level: 'Basement', length_ft: l, width_ft: w, height_ft: 7.5, area_sf: null, openings_sf: 0, doors: 1, windows: 1, flood_cut_ft: 2, affected: true, x_ft: x, y_ft: y, source: 'manual', created_at: iso(44), ...extra })
  const rooms: Tables['rooms'][] = [
    rm('r1', 'Rec room', 22, 16, 0, 0, { doors: 2, windows: 2, source: 'scan' }),
    rm('r2', 'Bedroom', 12, 11, 22, 0, { source: 'scan' }),
    rm('r3', 'Bathroom', 8, 6, 22, 11, { windows: 0, flood_cut_ft: 4 }),
    rm('r4', 'Laundry', 10, 7, 30, 11, { windows: 0 }),
    rm('r5', 'Hallway', 14, 4, 0, 16, { windows: 0, doors: 0 }),
    rm('r6', 'Utility room', 9, 8, 14, 16, { affected: false, windows: 0, flood_cut_ft: 0 }),
  ]
  // A room-by-room estimate for the Mensah basement, built from the floor plan and the price book
  {
    const pick = (ids: string[]) => ids.map((id) => price_items.find((x) => x.id === id)!)
    const affected = rooms.filter((r) => r.affected)
    const lines = buildLines(pick(['pb2', 'pb3', 'pb4', 'pb5', 'pb9', 'pb10', 'pb11', 'pb12', 'pb13', 'pb15', 'pb6', 'pb7', 'pb18']), affected, { pb6: 12, pb7: 30, pb18: 2 })
    invoices.push(inv({ id: 'e3', kind: 'estimate', number: 'EST-1005', client_id: 'c2', project_id: 'p2', bill_to: bt('c2'), issue_date: day(2), due_date: day(-28), created_at: iso(2), status: 'draft', terms: company.default_estimate_terms, deposit_pct: 0,
      notes: 'Quantities are measured room by room from the site measurements; each line shows how its quantity was worked out.',
      items: toLineItems(lines).map((it, i) => ({ ...it, id: `e3-${i + 1}` })) }))
  }
  // Time clock: this week's hours, plus two crew on the clock now
  const te = (id: string, crew_id: string, project_id: string | null, d: number, h: number, hours: number, brk = 30, notes = ''): Tables['time_entries'] => ({ id, crew_id, project_id, clock_in: at(d, h), clock_out: at(d, h + hours), break_min: brk, notes, in_lat: 43.64, in_lng: -79.51, created_at: at(d, h) })
  const dow = (new Date().getDay() + 6) % 7 // 0 = Monday
  const time_entries: Tables['time_entries'][] = []
  for (let d = -dow - 7; d < 0; d++) {
    const wd = new Date(Date.now() + d * 86400000).getDay()
    if (wd === 0 || wd === 6) continue
    time_entries.push(te(`t${d}a`, 'w3', d < -3 ? 'p2' : 'p3', d, 8, 8.5, 30, d < -3 ? 'Drywall and finishing' : 'Cabinets and counters'))
    time_entries.push(te(`t${d}b`, 'w4', d % 2 ? 'p3' : 'p2', d, 8, 8, 30))
    time_entries.push(te(`t${d}c`, 'w1', 'p3', d, 7, 9, 45, 'Site lead'))
    if (d % 3 === 0) time_entries.push(te(`t${d}d`, 'w2', 'p4', d, 9, 3, 0, 'Drying readings'))
  }
  const openAt = new Date(Date.now() - 3.2 * 3600000).toISOString()
  time_entries.push({ id: 'topen1', crew_id: 'w3', project_id: 'p3', clock_in: openAt, clock_out: null, break_min: 0, notes: null, in_lat: 43.6421, in_lng: -79.5198, created_at: openAt })
  time_entries.push({ id: 'topen2', crew_id: 'w4', project_id: 'p3', clock_in: openAt, clock_out: null, break_min: 0, notes: null, in_lat: 43.6422, in_lng: -79.5197, created_at: openAt })
  // Equipment and where it has been
  const eq = (id: string, name: string, kind: Tables['equipment']['kind'], asset_tag: string, daily_rate: number, project_id: string | null = null, placedDaysAgo?: number): Tables['equipment'] => ({ id, name, kind, asset_tag, serial: `SN${asset_tag.replace('-', '')}7731`, daily_rate, status: project_id ? 'on_job' : 'available', project_id, placed_at: project_id ? iso(placedDaysAgo ?? 1, 9) : null, created_at: iso(300) })
  const equipment: Tables['equipment'][] = [
    eq('eq1', 'LGR 7000XLi dehumidifier', 'dehumidifier', 'DH-01', 95),
    eq('eq2', 'LGR 7000XLi dehumidifier', 'dehumidifier', 'DH-02', 95),
    eq('eq3', 'LGR 3500i dehumidifier', 'dehumidifier', 'DH-03', 85, 'p4', 12),
    eq('eq4', 'Velo Pro air mover', 'air_mover', 'AM-01', 32),
    eq('eq5', 'Velo Pro air mover', 'air_mover', 'AM-02', 32),
    eq('eq6', 'Velo Pro air mover', 'air_mover', 'AM-03', 32),
    eq('eq7', 'Velo Pro air mover', 'air_mover', 'AM-04', 32),
    eq('eq8', 'HEPA 500 air scrubber', 'air_scrubber', 'AS-01', 110, 'p3', 19),
    eq('eq9', 'HEPA 500 air scrubber', 'air_scrubber', 'AS-02', 110, 'p3', 19),
    eq('eq10', 'Protimeter MMS3 moisture meter', 'moisture_meter', 'MM-01', 0),
    { ...eq('eq11', 'Electric heater 5 kW', 'heater', 'HT-01', 45), status: 'maintenance', notes: 'Fan bearing noisy, sent for repair' },
  ]
  const mv = (id: string, equipment_id: string, project_id: string, placed: number, removed?: number): Tables['equipment_moves'] => ({ id, equipment_id, project_id, placed_at: iso(placed, 9), removed_at: removed === undefined ? null : iso(removed, 16), created_at: iso(placed, 9) })
  const equipment_moves: Tables['equipment_moves'][] = [
    mv('m1', 'eq1', 'p4', 12, 8), mv('m2', 'eq2', 'p4', 12, 8), mv('m3', 'eq4', 'p4', 12, 9), mv('m4', 'eq5', 'p4', 12, 9), mv('m5', 'eq6', 'p4', 12, 8), mv('m6', 'eq7', 'p4', 12, 8),
    mv('m7', 'eq3', 'p4', 12), mv('m8', 'eq8', 'p3', 19), mv('m9', 'eq9', 'p3', 19),
    mv('m10', 'eq1', 'p2', 44, 38), mv('m11', 'eq2', 'p2', 44, 38), mv('m12', 'eq4', 'p2', 44, 39), mv('m13', 'eq5', 'p2', 44, 39),
  ]
  // Calls and texts from the Quo line
  const call = (o: Partial<Tables['calls']> & Pick<Tables['calls'], 'id' | 'direction' | 'status' | 'started_at'>): Tables['calls'] => ({ quo_id: 'AC' + o.id, quo_number: '+14374762407', created_at: o.started_at, ...o })
  const calls: Tables['calls'][] = [
    call({ id: 'k1', direction: 'incoming', status: 'missed', external_number: '+14165550177', started_at: new Date(Date.now() - 42 * 60000).toISOString(), voicemail_url: 'https://example.com/vm.mp3', voicemail_transcript: 'Hi, this is Paul at 52 Elm Avenue in North York. Our hot water tank burst this morning and the basement has about an inch of water. Please call me back as soon as you can.' }),
    call({ id: 'k2', direction: 'incoming', status: 'completed', external_number: '+16475550123', client_id: 'c4', project_id: 'p3', started_at: iso(1, 16), answered_at: iso(1, 16), duration_sec: 312, recording_url: 'https://example.com/rec.mp3',
      summary: ['Sarah asked when painting of the main floor will be finished.', 'Confirmed painting starts tomorrow at 8 am and should finish the same day.', 'She wants the final walkthrough on Thursday afternoon.'],
      next_steps: ['Book the final walkthrough for Thursday at 3 pm', 'Send the certificate of satisfaction before the walkthrough'],
      transcript: [
        { identifier: '+16475550123', userId: null, content: 'Hi, it\'s Sarah Thompson on Kingsway. I wanted to check when the painting will be done.', start: 0, end: 6 },
        { identifier: '+14374762407', userId: 'US1', content: 'Hi Sarah. The crew starts painting the main floor tomorrow at 8 and should be finished by the end of the day.', start: 6, end: 13 },
        { identifier: '+16475550123', userId: null, content: 'Perfect. Could we do the final walkthrough on Thursday afternoon?', start: 13, end: 18 },
        { identifier: '+14374762407', userId: 'US1', content: 'Thursday at 3 works. I\'ll send the certificate so you can look it over first.', start: 18, end: 24 },
      ] }),
    call({ id: 'k3', direction: 'outgoing', status: 'completed', external_number: '+14165550142', client_id: 'c1', started_at: iso(2, 10), answered_at: iso(2, 10), duration_sec: 148 }),
    call({ id: 'k4', direction: 'incoming', status: 'completed', external_number: '+19055550199', client_id: 'c5', project_id: 'p4', started_at: iso(3, 9), answered_at: iso(3, 9), duration_sec: 425, recording_url: 'https://example.com/rec2.mp3',
      summary: ['Kevin reported the P2 drain is clear and the smell is gone.', 'The board wants the invoice split between the reserve fund and the claim.'], next_steps: ['Ask the adjuster about splitting INV-1006'] }),
    call({ id: 'k5', direction: 'incoming', status: 'completed', external_number: '+19055550187', client_id: 'c2', project_id: 'p2', started_at: iso(6, 14), answered_at: iso(6, 14), duration_sec: 96 }),
    call({ id: 'k6', direction: 'incoming', status: 'missed', external_number: '+14165550133', inquiry_id: 'q1', started_at: iso(0, 8), notes: 'Called back at 8:20. Booked for 10 am.' }),
  ]
  const tx = (id: string, direction: Tables['text_messages']['direction'], external_number: string, body: string, created_at: string, client_id: string | null = null, project_id: string | null = null): Tables['text_messages'] => ({ id, quo_id: 'MS' + id, direction, status: direction === 'outgoing' ? 'delivered' : 'received', external_number, quo_number: '+14374762407', body, client_id, project_id, created_at })
  const text_messages: Tables['text_messages'][] = [
    tx('s1', 'outgoing', '+19055550187', 'Hi Daniel, it\'s Arctiv. The flooring crew will be at your place tomorrow at 8 am. Please clear the stairs if you can.', iso(1, 15), 'c2', 'p2'),
    tx('s2', 'incoming', '+19055550187', 'Great, thank you! Side door will be unlocked.', iso(1, 16), 'c2', 'p2'),
    tx('s3', 'outgoing', '+19055550187', 'Perfect. See you then.', iso(1, 16), 'c2', 'p2'),
    tx('s4', 'incoming', '+16475550123', 'Is it ok if the dog is home during painting?', iso(0, 7), 'c4', 'p3'),
  ]
  const al = (id: string, automation: string, entity_id: string, status: Tables['automation_log']['status'], detail: string, daysAgo: number, hour: number): Tables['automation_log'] => ({ id, automation, key: `${automation}:${entity_id}:${id}`, entity_type: 'project', entity_id, status, detail, created_at: iso(daysAgo, hour) })
  const automation_log: Tables['automation_log'][] = [
    al('a1', 'digest', 'all', 'sent', 'Daily job file check: 3 jobs need attention', 0, 7),
    al('a2', 'status', 'p3', 'sent', 'Job started email to sarah.t@example.com (AR-26-103)', 19, 9),
    al('a3', 'welcome', 'p4', 'sent', 'Welcome email with project page to kosei@example.com (AR-26-104)', 12, 7),
    al('a4', 'estimate48', 'p5', 'skipped', 'AR-26-105 already has an estimate', 4, 10),
    al('a5', 'digest', 'all', 'sent', 'Daily job file check: 3 jobs need attention', 1, 7),
  ]
  // Price baselines: Statistics Canada's Toronto index, prices approved on past jobs, supplier quotes
  const price_indexes: Tables['price_indexes'][] = BCPI.map(([division, ref_period, value, released_on]) => ({ division, ref_period, value, released_on }))
  // Most prices were set against the index a year ago, so the price book has index updates to suggest
  for (const p of price_items) p.index_period = ['pb1', 'pb2', 'pb3'].includes(p.id) ? '2026-07-01' : '2025-07-01'
  const price_observations: Tables['price_observations'][] = []
  for (const inv of invoices) for (const o of observationsFor(inv, projects.find((p) => p.id === inv.project_id), price_items, price_observations)) price_observations.push({ ...o, id: uid(), created_at: iso(5) })
  const ob = (item: string, source: 'insurer' | 'supplier', event: 'accepted' | 'paid' | 'quote', rate: number, party: string, ago: number, notes?: string) => {
    const p = price_items.find((x) => x.id === item)!
    price_observations.push({ id: uid(), price_item_id: p.id, code: p.code, name: p.name, unit: p.unit, rate, source, event, party, observed_on: day(ago), notes: notes ?? null, created_at: iso(ago) })
  }
  ob('pb1', 'insurer', 'accepted', 1.3, 'Aviva Canada', 80); ob('pb1', 'insurer', 'paid', 1.4, 'Intact Insurance', 120); ob('pb1', 'insurer', 'paid', 1.25, 'Wawanesa', 200)
  ob('pb2', 'insurer', 'accepted', 0.45, 'Intact Insurance', 120)
  ob('pb3', 'insurer', 'accepted', 2.05, 'Aviva Canada', 80); ob('pb3', 'insurer', 'paid', 2.2, 'TD Insurance', 150)
  ob('pb9', 'supplier', 'quote', 3.05, 'GTA Building Supply (sample)', 14, 'Drywall 1/2" sheets, tape and compound, per sq ft, material only')
  return {
    company_settings: [company],
    clients, projects, invoices, payments, documents, inquiries, activity,
    crew, visits, job_photos: [], drying_logs, expenses, client_updates,
    price_items, rooms, plan_files: [], estimate_changes: [], price_indexes, price_observations, time_entries, equipment, equipment_moves, automation_log, calls, text_messages,
    signatures: [sig('d1', 'corporation_rep', 'Amanda Liu', 'Property Manager'), sig('d1', 'arctiv_rep', 'Arctiv Representative'), sig('d2', 'owner1', 'Daniel Mensah'), sig('d2', 'owner2', 'Priya Mensah'), sig('d2', 'arctiv_rep', 'Arctiv Representative'), sig('d4', 'property_manager', 'Amanda Liu'), sig('d4', 'arctiv_rep', 'Arctiv Representative')],
    staff: [
      { id: 'demo-user', email: 'contact@arctiv.ca', full_name: 'Arctiv Admin', role: 'owner', active: true, created_at: iso(200), joined_at: iso(200) },
      { id: 'demo-staff-2', email: 'daniel.okafor@arctiv.ca', full_name: 'Daniel Okafor', role: 'admin', active: true, created_at: iso(150), joined_at: iso(150) },
      { id: 'demo-staff-3', email: 'priya.shah@arctiv.ca', full_name: 'Priya Shah', role: 'member', active: true, created_at: iso(90), joined_at: iso(90) },
    ],
  }
}

let state: DB = (() => {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as DB
  } catch {
    /* reseed */
  }
  return seed()
})()
const save = () => localStorage.setItem(KEY, JSON.stringify(state))
save()

export function resetDemo() {
  state = seed()
  save()
}

const sleep = (ms = 120) => new Promise((r) => setTimeout(r, ms))
const now = () => new Date().toISOString()
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))

function nextNumber(kind: 'invoice' | 'estimate' | 'work_authorization' | 'certificate' | 'job') {
  const c = state.company_settings[0]
  switch (kind) {
    case 'invoice': return c.invoice_prefix + c.next_invoice++
    case 'estimate': return c.estimate_prefix + c.next_estimate++
    case 'work_authorization': return c.wa_prefix + c.next_wa++
    case 'certificate': return c.cos_prefix + c.next_cos++
    case 'job': return `${c.job_prefix}${String(new Date().getFullYear()).slice(2)}-${String(c.next_job++).padStart(3, '0')}`
  }
}

function rollup(invoiceId: string) {
  const inv = state.invoices.find((i) => i.id === invoiceId)
  if (!inv) return
  const paid = state.payments.filter((p) => p.invoice_id === invoiceId).reduce((s, p) => s + Number(p.amount), 0)
  inv.amount_paid = Math.round(paid * 100) / 100
  Object.assign(inv, computeTotals(inv))
  const due = inv.total - inv.holdback_total
  if (paid >= due && inv.total > 0) { inv.status = 'paid'; inv.paid_at ??= now(); recordPrices(inv) }
  else if (paid > 0) { inv.status = 'partial'; inv.paid_at = null }
  else if (!['void', 'draft'].includes(inv.status)) inv.status = inv.viewed_at ? 'viewed' : 'sent'
}

/** What the database trigger does: keeps the prices of an accepted estimate or a paid invoice */
function recordPrices(inv: Invoice) {
  for (const o of observationsFor(inv, state.projects.find((p) => p.id === inv.project_id), state.price_items, state.price_observations)) state.price_observations.push({ ...o, id: uid(), created_at: now() })
}

/** Sample mode only: a checksum standing in for the server's seal */
function demoSeal(body: string) {
  let h = 2166136261
  for (let i = 0; i < body.length; i++) h = Math.imul(h ^ body.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

function act(entity_type: string, entity_id: string, action: string, message: string, actor = 'client') {
  state.activity.unshift({ id: uid(), entity_type, entity_id, action, message, actor, created_at: now() })
}

const publicCompany = () => {
  const c = state.company_settings[0]
  return { ...c }
}

function requiredRoles(d: Doc) {
  return clientRoles(d.kind, d.variant, d.data)
}

function verifyDocument(kind: string, id: string) {
  const c = publicCompany()
  const tail = { issuer: c.legal_name || c.company_name, company: { company_name: c.company_name, phone: c.phone, email: c.email, website: c.website, logo_url: c.logo_url } }
  const proj = (pid?: string | null) => state.projects.find((x) => x.id === pid)
  const client = (cid?: string | null) => state.clients.find((x) => x.id === cid)?.name
  if (kind === 'i') {
    const i = state.invoices.find((x) => x.id === id)
    if (!i) return null
    const p = proj(i.project_id)
    return clone({ type: i.kind === 'estimate' ? 'Estimate' : 'Invoice', number: i.number, issued: i.issue_date, due: i.due_date, client: i.bill_to?.name, location: p?.loss_address, job: p?.job_number, total: i.total, paid: i.amount_paid, balance: i.balance, status: i.status, kind: i.kind, ...tail })
  }
  if (kind === 'd') {
    const d = state.documents.find((x) => x.id === id)
    if (!d) return null
    const p = proj(d.project_id)
    return clone({ type: d.kind === 'certificate' ? 'Certificate of Satisfaction' : 'Work Authorization', number: d.number, issued: d.created_at?.slice(0, 10), signed: d.signed_at, client: client(d.client_id), location: p?.loss_address, job: p?.job_number, status: d.status, kind: d.kind, ...tail })
  }
  if (kind === 'r') {
    const p = proj(id)
    if (!p) return null
    return clone({ type: 'Drying Report', number: p.job_number, issued: p.date_of_loss, client: client(p.client_id), location: p.loss_address, job: p.job_number, status: p.status, kind: 'drying_report', ...tail })
  }
  return null
}

function publicInvoice(token: string) {
  const inv = state.invoices.find((i) => i.public_token === token)
  if (!inv) return null
  if (!inv.viewed_at && inv.status !== 'draft') {
    inv.viewed_at = now()
    if (inv.status === 'sent') inv.status = 'viewed'
    act(inv.kind, inv.id, 'viewed', `${inv.kind === 'invoice' ? 'Invoice' : 'Estimate'} ${inv.number} was viewed by the client`)
    save()
  }
  const p = state.projects.find((x) => x.id === inv.project_id)
  return clone({
    invoice: inv,
    company: publicCompany(),
    project: p ? { job_number: p.job_number, name: p.name, loss_address: p.loss_address, claim_number: p.claim_number, insurer: p.insurer, job_type: p.job_type, xactimate_ref: p.xactimate_ref } : null,
    authorization: (() => {
      const wa = state.documents.filter((d) => inv.project_id && d.project_id === inv.project_id && d.kind === 'work_authorization' && d.status === 'signed').sort((a, b) => String(b.signed_at).localeCompare(String(a.signed_at)))[0]
      return wa ? { number: wa.number, signed_at: wa.signed_at } : null
    })(),
    payments: state.payments.filter((x) => x.invoice_id === inv.id).map((x) => ({ amount: x.amount, method: x.method, paid_at: x.paid_at })),
  })
}

function publicDocument(token: string) {
  const d = state.documents.find((x) => x.public_token === token)
  if (!d) return null
  if (!d.viewed_at && d.status !== 'draft') {
    d.viewed_at = now()
    if (d.status === 'sent') d.status = 'viewed'
    act(d.kind, d.id, 'viewed', `${d.number} was opened by the client`)
    save()
  }
  return clone({ document: d, company: publicCompany(), required_roles: requiredRoles(d), signatures: state.signatures.filter((s) => s.document_id === d.id) })
}

function clientPortal(token: string): PortalData | null {
  const c = state.clients.find((x) => x.portal_token === token)
  if (!c) return null
  if (!c.portal_viewed_at || Date.now() - new Date(c.portal_viewed_at).getTime() > 6 * 3600000) act('client', c.id, 'viewed', `${c.name} opened their client portal`)
  c.portal_viewed_at = now()
  save()
  const first = (n: string) => n.split(' ')[0]
  const projects = state.projects
    .filter((p) => p.client_id === c.id)
    .sort((a, b) => Number(['completed', 'closed'].includes(a.status)) - Number(['completed', 'closed'].includes(b.status)) || b.created_at.localeCompare(a.created_at))
    .map((p) => {
      const logs = state.drying_logs.filter((l) => l.project_id === p.id)
      const dates = [...new Set(logs.map((l) => l.log_date))].sort()
      return {
        id: p.id, job_number: p.job_number, name: p.name, status: p.status, job_type: p.job_type, service_type: p.service_type,
        loss_address: p.loss_address, loss_type: p.loss_type, date_of_loss: p.date_of_loss, start_date: p.start_date,
        completion_date: p.completion_date, insurer: p.insurer, claim_number: p.claim_number, created_at: p.created_at,
        documents: state.documents.filter((d) => d.project_id === p.id && !['draft', 'void'].includes(d.status)).sort((a, b) => a.created_at.localeCompare(b.created_at))
          .map((d) => ({ kind: d.kind, number: d.number, status: d.status, sent_at: d.sent_at, signed_at: d.signed_at, token: d.public_token })),
        invoices: state.invoices.filter((i) => i.project_id === p.id && !['draft', 'void'].includes(i.status)).sort((a, b) => a.issue_date.localeCompare(b.issue_date) || a.created_at.localeCompare(b.created_at))
          .map((i) => ({ kind: i.kind, number: i.number, status: i.status, issue_date: i.issue_date, due_date: i.due_date, total: i.total, balance: i.balance, billing_stage: i.billing_stage, token: i.public_token })),
        visits: state.visits.filter((v) => v.project_id === p.id && v.status !== 'cancelled').sort((a, b) => a.start_at.localeCompare(b.start_at))
          .map((v) => ({ title: v.title, visit_type: v.visit_type, start_at: v.start_at, end_at: v.end_at, status: v.status, crew: state.crew.filter((w) => v.crew_ids.includes(w.id)).map((w) => first(w.name)).sort() })),
        photos: state.job_photos.filter((ph) => ph.project_id === p.id && ph.client_visible !== false).sort((a, b) => b.taken_at.localeCompare(a.taken_at))
          .map((ph) => ({ id: ph.id, path: ph.path, room: ph.room, caption: ph.caption, taken_at: ph.taken_at })),
        updates: state.client_updates.filter((u) => u.project_id === p.id).sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map((u) => ({ message: u.message, author: u.author_name, created_at: u.created_at })),
        drying: { days: dates.length, areas: new Set(logs.map((l) => l.room)).size, first: dates[0] ?? null, last: dates[dates.length - 1] ?? null },
      }
    })
  return clone({ company: publicCompany(), client: { name: c.name, contact_name: c.contact_name, type: c.type }, projects })
}

export const demoBackend: Backend = {
  async list(table) {
    await sleep()
    const rows = clone(state[table] ?? []) as never[]
    return rows.sort((a: { created_at?: string; paid_at?: string }, b: { created_at?: string; paid_at?: string }) =>
      String(b.paid_at ?? b.created_at ?? '').localeCompare(String(a.paid_at ?? a.created_at ?? '')))
  },
  async get(table, id) {
    await sleep(40)
    return clone((state[table] as { id: unknown }[]).find((r) => String(r.id) === String(id)) ?? null) as never
  },
  async insert(table, row) {
    await sleep()
    const r = { id: uid(), created_at: now(), ...clone(row) } as Record<string, unknown>
    if (table === 'invoices') {
      Object.assign(r, { public_token: uid(), amount_paid: 0, reminders_enabled: true, allow_card: true, allow_etransfer: true, holdback_pct: 0, deposit_pct: 0, overhead_pct: 0, profit_pct: 0, payment_schedule: [], discount_type: 'amount', discount_value: 0, bill_to: {}, ...r })
      r.number ||= nextNumber(r.kind as 'invoice')
      Object.assign(r, computeTotals(r as unknown as Invoice))
    }
    if (table === 'documents') { r.public_token = uid(); r.number ||= nextNumber(r.kind as 'certificate') }
    if (table === 'projects') {
      if (r.job_number && state.projects.some((p) => p.job_number === r.job_number)) throw new Error('duplicate key value violates unique constraint "projects_job_number_key"')
      r.job_number ||= nextNumber('job')
    }
    if (table === 'clients') { r.tags ??= []; r.portal_token ??= uid() }
    if (table === 'job_photos') r.client_visible ??= true
    if (table === 'time_entries' && !r.clock_out && state.time_entries.some((t) => t.crew_id === r.crew_id && !t.clock_out)) throw new Error('duplicate key value violates unique constraint "time_entries_one_open"')
    ;(state[table] as unknown[]).unshift(r)
    if (table === 'payments') rollup(r.invoice_id as string)
    save()
    return clone(r) as never
  },
  async update(table, id, patch) {
    await sleep()
    const rows = state[table] as unknown as Record<string, unknown>[]
    const r = rows.find((x) => String(x.id) === String(id))
    if (!r) throw new Error('Not found')
    if (table === 'projects' && (patch as { job_number?: string }).job_number && rows.some((x) => x.id !== r.id && x.job_number === (patch as { job_number?: string }).job_number)) throw new Error('duplicate key value violates unique constraint "projects_job_number_key"')
    const before = r.status
    Object.assign(r, clone(patch), { updated_at: now() })
    if (table === 'invoices') Object.assign(r, computeTotals(r as unknown as Invoice))
    if (table === 'invoices' && r.status !== before) recordPrices(r as unknown as Invoice)
    if (table === 'payments') rollup(r.invoice_id as string)
    save()
    return clone(r) as never
  },
  async remove(table, id) {
    await sleep()
    const rows = state[table] as unknown as Record<string, unknown>[]
    const r = rows.find((x) => String(x.id) === String(id))
    ;(state as Record<string, unknown[]>)[table] = rows.filter((x) => String(x.id) !== String(id))
    if (table === 'payments' && r) rollup(r.invoice_id as string)
    if (table === 'invoices') state.payments = state.payments.filter((p) => p.invoice_id !== id)
    if (table === 'documents') state.signatures = state.signatures.filter((s) => s.document_id !== id)
    save()
  },
  async rpc(fn, a) {
    await sleep(200)
    const args = a as Record<string, string & boolean>
    if (fn === 'get_public_invoice') return publicInvoice(args.p_token) as never
    if (fn === 'get_public_document') return publicDocument(args.p_token) as never
    if (fn === 'verify_document') return verifyDocument(args.p_kind, args.p_id) as never
    if (fn === 'estimate_fingerprint') {
      const i = state.invoices.find((x) => x.id === args.p_id && x.kind === 'estimate')
      return (i ? await fingerprint(i) : null) as never
    }
    if (fn === 'export_arctiv_file') {
      // Sample mode: the real hub seals the file with AES-256 and a key only the server holds
      const i = state.invoices.find((x) => x.id === args.p_id && x.kind === 'estimate')
      if (!i) throw new Error('Estimate not found')
      const c = state.clients.find((x) => x.id === i.client_id)
      const p = state.projects.find((x) => x.id === i.project_id)
      const { public_token: _t, acceptance_signature: _s, ...estimate } = clone(i)
      const payload = JSON.stringify({ format: 'arctiv-estimate', version: 1, exported_at: now(), exported_by: 'contact@arctiv.ca', company: state.company_settings[0].company_name, fingerprint: await fingerprint(i), estimate, client: c ? { id: c.id, name: c.name } : null, project: p ? { id: p.id, name: p.name, job_number: p.job_number, claim_number: p.claim_number, insurer: p.insurer } : null })
      act('estimate', i.id, 'arctiv_file', `Arctiv file exported for ${i.number}`, 'staff')
      save()
      const body = btoa(unescape(encodeURIComponent(payload)))
      return `ARCTIV-ESTIMATE/1\n${body}.${demoSeal(body)}` as never
    }
    if (fn === 'read_arctiv_file') {
      const data = String(args.p_data ?? '')
      if (!data.startsWith('ARCTIV-ESTIMATE/1')) throw new Error('not_arctiv_file')
      const [body, seal] = data.slice(17).replace(/\s/g, '').split('.')
      if (!body || seal !== demoSeal(body)) throw new Error('not_genuine')
      try { return JSON.parse(decodeURIComponent(escape(atob(body)))) as never } catch { throw new Error('not_genuine') }
    }
    if (fn === 'get_estimate_changes') {
      const i = state.invoices.find((x) => x.public_token === args.p_token && x.kind === 'estimate')
      return clone(i ? state.estimate_changes.filter((c) => c.invoice_id === i.id).sort((a, b) => a.created_at.localeCompare(b.created_at)) : []) as never
    }
    if (fn === 'propose_estimate_change') {
      const a2 = a as Record<string, unknown>
      const i = state.invoices.find((x) => x.public_token === a2.p_token && x.kind === 'estimate')
      if (!i || !['draft', 'sent', 'viewed'].includes(i.status)) throw new Error('This estimate is no longer open for changes')
      const comment = String(a2.p_comment ?? '').trim()
      const name = String(a2.p_name ?? '').trim()
      if (!comment || !name) throw new Error('Your name and a comment are needed')
      const line = a2.p_item_id ? i.items.find((x) => x.id === a2.p_item_id) : null
      if (a2.p_item_id && !line) throw new Error('That line is no longer on the estimate')
      const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))
      const c: Tables['estimate_changes'] = { id: uid(), invoice_id: i.id, item_id: line?.id ?? null, item_label: line ? [line.room, line.description].filter(Boolean).join(' · ') : null, current_qty: line ? Number(line.qty) : null, current_rate: line ? Number(line.rate) : null, proposed_qty: num(a2.p_qty), proposed_rate: num(a2.p_rate), remove_line: !!a2.p_remove, comment: comment.slice(0, 2000), author_name: name.slice(0, 120), author_role: String(a2.p_role ?? '').slice(0, 60) || null, status: 'open', created_at: now() }
      state.estimate_changes.push(c)
      act('estimate', i.id, 'change_requested', `${c.author_name}${c.author_role ? ` (${c.author_role})` : ''} asked for a change on ${i.number}${line ? `: ${line.description}` : ''}`, 'client')
      save()
      return clone(c) as never
    }
    if (fn === 'respond_to_estimate') {
      const inv = state.invoices.find((i) => i.public_token === args.p_token && i.kind === 'estimate')
      if (!inv || !['draft', 'sent', 'viewed'].includes(inv.status)) throw new Error('This estimate can no longer be updated')
      inv.status = args.p_accept ? 'accepted' : 'declined'
      inv.accepted_at = now()
      inv.accepted_by = args.p_name
      inv.acceptance_signature = args.p_accept ? args.p_signature : null
      act('estimate', inv.id, inv.status, `Estimate ${inv.number} was ${inv.status} by ${args.p_name || 'the client'}`)
      recordPrices(inv)
      save()
      return publicInvoice(args.p_token) as never
    }
    if (fn === 'sign_public_document') {
      const d = state.documents.find((x) => x.public_token === args.p_token && ['draft', 'sent', 'viewed'].includes(x.status))
      if (!d) throw new Error('This document is not open for signing')
      const req = requiredRoles(d)
      if (!req.includes(args.p_role)) throw new Error('Invalid signer role')
      if (!state.signatures.some((s) => s.document_id === d.id && s.role === args.p_role)) {
        state.signatures.push({ id: uid(), document_id: d.id, role: args.p_role, name: args.p_name, title: args.p_title, method: args.p_method as 'drawn', image: args.p_image, signed_at: now(), ip: '127.0.0.1' })
        act(d.kind, d.id, 'signed', `${d.number} was signed by ${args.p_name}`)
      }
      if (req.every((r) => state.signatures.some((s) => s.document_id === d.id && s.role === r))) {
        d.status = 'signed'
        d.signed_at = now()
      }
      save()
      return publicDocument(args.p_token) as never
    }
    if (fn === 'get_client_portal') return clientPortal(args.p_token) as never
    if (fn === 'is_staff') return true as never
    if (fn === 'mark_inquiry_spam' || fn === 'mark_inquiry_not_spam') {
      const q = state.inquiries.find((x) => x.id === args.p_id)
      if (!q) throw new Error('Inquiry not found')
      const spam = fn === 'mark_inquiry_spam'
      const email = q.email?.toLowerCase() || null
      const dom = email?.split('@')[1] ?? null
      const shared = !dom || /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|proton|protonmail|gmx|rogers|bell|sympatico|shaw|telus)\./.test(dom) || dom === 'arctiv.ca'
      const prev = (q.metadata?.spam ?? {}) as Record<string, unknown>
      q.metadata = { ...(q.metadata ?? {}), spam: spam ? { ...prev, reasons: ['Marked as spam by Arctiv Admin'], filtered_by: 'staff', previous_status: q.status } : { ...prev, cleared_at: now() } }
      q.status = spam ? 'spam' : 'new'
      act('inquiry', q.id, spam ? 'marked_spam' : 'not_spam', `${q.name}'s inquiry was ${spam ? 'moved to spam' : 'marked as not spam'} by Arctiv Admin`, 'staff')
      save()
      return (spam ? { email, domain: shared ? null : dom } : { email }) as never
    }
    throw new Error(`Unknown function ${fn}`)
  },
  async invoke(fn, body) {
    await sleep(500)
    if (fn === 'price-index') {
      const latest = state.price_indexes.reduce((a, x) => (x.ref_period > a ? x.ref_period : a), '')
      return { latest, new_quarter: false, rows: state.price_indexes.length } as never
    }
    if (fn === 'team') {
      const b = body as { action: string; id?: string; email?: string; full_name?: string; role?: Staff['role'] }
      if (b.action === 'invite') {
        const email = String(b.email).trim().toLowerCase()
        if (state.staff.some((x) => x.email.toLowerCase() === email)) throw new Error(`${email} is already on the team`)
        state.staff.push({ id: uid(), email, full_name: b.full_name || email.split('@')[0], role: b.role ?? 'member', active: true, created_at: now(), invited_at: now(), joined_at: null })
      } else if (b.action === 'resend') {
        const m = state.staff.find((x) => x.id === b.id)
        if (m) m.invited_at = now()
      } else if (b.action === 'remove') {
        state.staff = state.staff.filter((x) => x.id !== b.id)
      }
      save()
      return { ok: true } as never
    }
    if (fn === 'integrations') {
      if ((body as { action?: string }).action === 'test-email') return { ok: true, to: 'contact@arctiv.ca' } as never
      return {
        email: { configured: true, ok: true, account: 'contact@arctiv.ca', error: null, last_sent: null },
        stripe: { configured: false, ok: false, mode: null, webhook: false, account: null, error: null },
        website: { ok: true, last_inquiry: state.inquiries[0]?.created_at ?? null },
        app_url: location.origin,
        checked_at: now(),
      } as never
    }
    if (fn === 'send-email') {
      const b = body as { type: string; id: string; to: string }
      if (b.type === 'invoice' || b.type === 'reminder') {
        const inv = state.invoices.find((i) => i.id === b.id)!
        if (b.type === 'invoice') { inv.sent_at = now(); if (inv.status === 'draft') inv.status = 'sent' }
        else inv.last_reminder_at = now()
        act(inv.kind, inv.id, b.type === 'reminder' ? 'reminder' : 'sent', `${inv.number} ${b.type === 'reminder' ? 'reminder ' : ''}emailed to ${b.to}`, 'staff')
      } else if (b.type === 'document') {
        const d = state.documents.find((x) => x.id === b.id)!
        d.sent_at = now()
        d.signer_email = String(b.to)
        if (d.status === 'draft') d.status = 'sent'
        act(d.kind, d.id, 'sent', `${d.number} sent for signature to ${b.to}`, 'staff')
      } else if (b.type === 'portal') {
        const c = state.clients.find((x) => x.id === b.id)!
        c.portal_sent_at = now()
        act('client', c.id, 'sent', `Client portal link emailed to ${b.to}`, 'staff')
      } else if (b.type === 'update') {
        const u = state.client_updates.find((x) => x.id === b.id)!
        u.emailed_at = now()
        act('project', u.project_id, 'emailed', `Project update emailed to ${b.to}`, 'staff')
      }
      save()
      return { ok: true, demo: true } as never
    }
    if (fn === 'phone') {
      const b = body as { action: string; api_key?: string; phone_number?: string; to?: string; body?: string; client_id?: string | null; project_id?: string | null }
      const c = state.company_settings[0]
      const numbers = [{ id: 'PN1', number: '+14374762407', name: 'Arctiv main line' }, { id: 'PN2', number: '+16475550100', name: 'After-hours emergency' }]
      if (b.action === 'connect') {
        if (!b.api_key || b.api_key.length < 8) throw new Error('Quo did not accept that API key. Copy it again from Quo → Settings → API.')
        c.quo_connected_at = now(); c.quo_phone_number = numbers[0].number
      } else if (b.action === 'disconnect') {
        c.quo_connected_at = null; c.quo_phone_number = null
      } else if (b.action === 'set-number') {
        c.quo_phone_number = b.phone_number ?? null
      } else if (b.action === 'send-text') {
        if (!c.quo_connected_at) throw new Error('Connect Quo first')
        state.text_messages.unshift({ id: uid(), quo_id: null, direction: 'outgoing', status: 'sent', external_number: b.to, quo_number: c.quo_phone_number, body: String(b.body), client_id: b.client_id ?? null, project_id: b.project_id ?? null, sent_by: 'demo-user', created_at: now() })
      }
      save()
      return { connected: !!c.quo_connected_at, phone_number: c.quo_phone_number ?? null, connected_at: c.quo_connected_at ?? null, numbers: c.quo_connected_at ? numbers : [], last_event: state.calls[0]?.started_at ?? null } as never
    }
    if (fn === 'portal-files') {
      // Demo photos are stored as data URLs, so the path is already viewable
      const paths = (body as { paths: string[] }).paths ?? []
      return { urls: Object.fromEntries(paths.map((p) => [p, p])) } as never
    }
    if (fn === 'create-checkout') {
      const inv = state.invoices.find((i) => i.public_token === (body as { token: string }).token)!
      state.payments.unshift({ id: uid(), invoice_id: inv.id, amount: inv.balance, method: 'card', reference: 'demo_' + uid().slice(0, 8), paid_at: now().slice(0, 10), created_at: now(), notes: 'Demo card payment' })
      act('invoice', inv.id, 'paid', `Card payment received for ${inv.number}`)
      rollup(inv.id)
      save()
      return { url: `${location.pathname}?paid=1` } as never
    }
    return { ok: true } as never
  },
}

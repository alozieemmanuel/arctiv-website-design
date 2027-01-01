export type ClientType = 'private_owner' | 'condo_unit_owner' | 'condo_corporation' | 'landlord' | 'tenant' | 'commercial' | 'property_manager' | 'coop' | 'institutional' | 'insurer' | 'other'

export interface Client {
  id: string
  type: ClientType
  name: string
  corporation_number?: string | null
  management_company?: string | null
  contact_name?: string | null
  contact_title?: string | null
  email?: string | null
  phone?: string | null
  address_line?: string | null
  city?: string | null
  province?: string | null
  postal_code?: string | null
  notes?: string | null
  tags: string[]
  /** Private link key for the client's project page (/portal/<token>) */
  portal_token?: string
  portal_sent_at?: string | null
  portal_viewed_at?: string | null
  created_at: string
  updated_at?: string
}

export type InquiryStatus = 'new' | 'viewed' | 'contacted' | 'scheduled' | 'quoted' | 'won' | 'lost' | 'spam'
export interface Inquiry {
  id: string
  name: string
  email?: string | null
  phone?: string | null
  service?: string | null
  urgency?: string | null
  message?: string | null
  address?: string | null
  source: string
  status: InquiryStatus
  notes?: string | null
  client_id?: string | null
  project_id?: string | null
  metadata?: Record<string, unknown>
  created_at: string
}

export type ProjectStatus = 'lead' | 'active' | 'on_hold' | 'completed' | 'closed'
export interface Project {
  id: string
  job_number?: string | null
  name: string
  client_id?: string | null
  status: ProjectStatus
  service_type?: string | null
  loss_address?: string | null
  loss_type?: string | null
  date_of_loss?: string | null
  start_date?: string | null
  completion_date?: string | null
  claim_number?: string | null
  policy_number?: string | null
  insurer?: string | null
  adjuster_name?: string | null
  adjuster_email?: string | null
  adjuster_phone?: string | null
  deductible?: number | null
  po_number?: string | null
  contract_value?: number | null
  notes?: string | null
  inquiry_id?: string | null
  /** Emergency mitigation, repairs after the emergency, or renovation */
  job_type?: JobType | null
  /** Who pays: decides the deposit rule (null = worked out from the client and claim) */
  payer_type?: PayerType | null
  /** Xactimate estimate / XactAnalysis assignment this job relates to */
  xactimate_ref?: string | null
  referral_source?: string | null
  referred_by?: string | null
  created_at: string
}

export type JobType = 'emergency' | 'repairs' | 'renovation'
export type PayerType = 'private' | 'corporate' | 'insurance'
export type BillingStage = 'deposit' | 'progress' | 'final'
export interface ScheduleStage {
  stage: BillingStage
  label: string
  pct: number
}

/** What a line does to the item, the same idea as an insurer's estimating system. */
export type LineActivity = '+' | '-' | '&' | 'R' | 'I' | 'M'
/** How a measured quantity was worked out, kept on the line so the adjuster sees every step. */
export interface LineCalc {
  basis: PriceBasis
  /** The room the quantity was measured in, at the time of the estimate */
  room: { name: string; level?: string; length_ft: number; width_ft: number; height_ft: number; floor_sf: number; perimeter_lf: number; wall_gross_sf: number; openings_sf: number; doors: number; windows: number; flood_cut_ft: number }
  /** The formula in words and numbers, e.g. "2 × (12 + 10) × 8 = 352 sf" */
  formula: string
  /** Measured quantity before deductions */
  gross: number
  /** Doors, windows and openings taken off */
  deduct: number
  net: number
  waste_pct: number
  qty: number
}
export interface LineItem {
  id: string
  description: string
  details?: string
  qty: number
  unit?: string
  rate: number
  taxable: boolean
  /** Arctiv item code, e.g. DRY-HANG */
  code?: string
  activity?: LineActivity
  /** Room or area the line belongs to (estimates built from the floor plan) */
  room?: string
  /** Unit price split into material, labour and equipment; they add up to the rate */
  parts?: { material: number; labour: number; equipment: number }
  calc?: LineCalc
  /** The insurer's estimating code for the same work, for the adjuster's reference */
  xact_code?: string
}

export type InvoiceStatus = 'draft' | 'sent' | 'viewed' | 'partial' | 'paid' | 'void' | 'accepted' | 'declined' | 'converted'
export interface BillTo {
  name?: string
  contact?: string
  email?: string
  phone?: string
  address?: string
}
export interface Invoice {
  id: string
  kind: 'invoice' | 'estimate'
  number: string
  status: InvoiceStatus
  client_id?: string | null
  project_id?: string | null
  bill_to: BillTo
  issue_date: string
  due_date?: string | null
  po_number?: string | null
  items: LineItem[]
  discount_type: 'amount' | 'percent'
  discount_value: number
  tax_rate: number
  holdback_pct: number
  deposit_pct: number
  subtotal: number
  discount_total: number
  overhead_pct: number
  profit_pct: number
  overhead_total: number
  profit_total: number
  tax_total: number
  total: number
  holdback_total: number
  amount_paid: number
  balance: number
  notes?: string | null
  terms?: string | null
  allow_card: boolean
  allow_etransfer: boolean
  public_token: string
  source_estimate_id?: string | null
  /** Estimates: how the approved amount is billed */
  payment_schedule?: ScheduleStage[]
  /** Invoices: which stage of the estimate's schedule this invoice bills */
  billing_stage?: BillingStage | null
  stage_pct?: number | null
  sent_at?: string | null
  viewed_at?: string | null
  paid_at?: string | null
  accepted_at?: string | null
  accepted_by?: string | null
  acceptance_signature?: string | null
  last_reminder_at?: string | null
  reminders_enabled: boolean
  /** Paid to someone other than the company: their details replace the company's on the invoice and the Pay Now page */
  payee?: InvoicePayee | null
  created_at: string
}

/** The person an invoice is paid to directly, when it isn't the company. Card payment is off for these invoices. */
export interface InvoicePayee {
  name: string
  /** Why, shown under "How to pay", e.g. "Reimbursement for appliances and materials he purchased" */
  note?: string | null
  etransfer_email?: string | null
  bank_name?: string | null
  institution_number?: string | null
  transit_number?: string | null
  account_number?: string | null
  swift?: string | null
  bank_address?: string | null
  /** Accept a cheque made out to this person */
  cheque?: boolean
}

export type PaymentMethod = 'card' | 'etransfer' | 'cheque' | 'cash' | 'insurer' | 'bank_transfer' | 'other'
export interface Payment {
  id: string
  invoice_id: string
  amount: number
  method: PaymentMethod
  reference?: string | null
  paid_at: string
  notes?: string | null
  created_at: string
}

export type DocKind = 'work_authorization' | 'certificate'
export type DocVariant = 'private' | 'condo_unit' | 'condo' | 'landlord' | 'tenant' | 'commercial' | 'managed' | 'coop' | 'institutional'
export type DocStatus = 'draft' | 'sent' | 'viewed' | 'signed' | 'void'
export interface DocData {
  // shared
  job_number?: string
  claim_number?: string
  insurer?: string
  deductible?: string
  type_of_loss?: string
  date_of_loss?: string
  notes?: string
  // condo
  corporation_name?: string
  management_company?: string
  pm_contact?: string
  signer_title?: string
  po_reference?: string
  // private
  owner_names?: string
  owner_contact?: string
  owner2_required?: boolean
  signing_capacity?: string
  // other property types
  unit_number?: string
  landlord_name?: string
  landlord_contact?: string
  landlord_consent?: boolean
  occupants?: string
  // work authorization
  loss_address?: string
  emergency_mitigation?: boolean
  permanent_repairs?: boolean
  scope?: string
  price_limit?: string
  request_direct_payment?: boolean
  include_consumer_notice?: boolean
  /** Client asked for emergency work to begin immediately */
  emergency_start?: boolean
  xactimate_ref?: string
  // certificate
  service_address?: string
  po_number?: string
  date_completed?: string
  direction_type?: 'direct' | 'joint'
}
export interface Doc {
  id: string
  kind: DocKind
  variant: DocVariant
  number: string
  status: DocStatus
  client_id?: string | null
  project_id?: string | null
  data: DocData
  signer_email?: string | null
  public_token: string
  sent_at?: string | null
  viewed_at?: string | null
  signed_at?: string | null
  created_at: string
}

export interface Signature {
  id: string
  document_id?: string | null
  invoice_id?: string | null
  role: string
  name: string
  title?: string | null
  method: 'drawn' | 'typed'
  image: string
  signed_at: string
  ip?: string | null
}

export interface Activity {
  id: string
  entity_type: string
  entity_id?: string | null
  action: string
  message: string
  actor?: string | null
  created_at: string
}

export interface Staff {
  id: string
  email: string
  full_name?: string | null
  role: 'owner' | 'super_admin' | 'admin' | 'member'
  active: boolean
  created_at: string
  /** Set when the person was invited by email */
  invited_at?: string | null
  invited_by?: string | null
  /** Set once they have finished joining (null while an invitation is pending) */
  joined_at?: string | null
}

export interface Company {
  id: number
  company_name: string
  legal_name?: string
  tagline?: string
  email?: string
  phone?: string
  website?: string
  address_line?: string
  city?: string
  province?: string
  postal_code?: string
  hst_number?: string
  logo_url?: string
  app_url?: string
  invoice_prefix: string
  estimate_prefix: string
  wa_prefix: string
  cos_prefix: string
  job_prefix: string
  next_invoice: number
  next_estimate: number
  next_wa: number
  next_cos: number
  next_job: number
  default_tax_rate: number
  default_overhead_pct: number
  default_profit_pct: number
  /** Corporate / insurance jobs above this need a deposit */
  deposit_threshold: number
  large_deposit_pct: number
  private_deposit_pct: number
  private_progress_pct: number
  private_final_pct: number
  default_terms_days: number
  default_invoice_notes?: string
  default_invoice_terms?: string
  default_estimate_terms?: string
  card_payments_enabled: boolean
  etransfer_enabled: boolean
  etransfer_email?: string
  etransfer_instructions?: string
  cheque_enabled: boolean
  cheque_payable_to?: string
  /** Bank transfer / wire details, shown on unpaid invoices while switched on */
  bank_transfer_enabled?: boolean
  bank_account_name?: string | null
  bank_name?: string | null
  bank_institution_number?: string | null
  bank_transit_number?: string | null
  bank_account_number?: string | null
  bank_swift?: string | null
  bank_address?: string | null
  bank_branch_phone?: string | null
  bank_instructions?: string | null
  consumer_notice?: string
  emergency_notice?: string
  reminders_enabled: boolean
  reminder_days_before: number
  reminder_days_after: number[]
  email_signature?: string
  /** Temperature unit for drying logs */
  temp_unit: 'C' | 'F'
  /** Internal hourly cost of a crew member, for job costing (0 = not used) */
  labour_cost_rate: number
  automations?: AutomationSettings
  google_review_url?: string | null
  quo_phone_number?: string | null
  quo_connected_at?: string | null
}

export type PublicCompany = Pick<Company, 'company_name' | 'legal_name' | 'tagline' | 'email' | 'phone' | 'website' | 'address_line' | 'city' | 'province' | 'postal_code' | 'hst_number' | 'logo_url' | 'card_payments_enabled' | 'etransfer_enabled' | 'etransfer_email' | 'etransfer_instructions' | 'cheque_enabled' | 'cheque_payable_to' | 'consumer_notice' | 'emergency_notice' | 'bank_transfer_enabled' | 'bank_account_name' | 'bank_name' | 'bank_institution_number' | 'bank_transit_number' | 'bank_account_number' | 'bank_swift' | 'bank_address' | 'bank_branch_phone' | 'bank_instructions'>

export type VisitType = 'emergency' | 'mitigation' | 'monitoring' | 'repairs' | 'inspection' | 'other'
export type VisitStatus = 'scheduled' | 'in_progress' | 'done' | 'cancelled'

export interface Crew {
  id: string
  name: string
  trade?: string | null
  phone?: string | null
  email?: string | null
  staff_id?: string | null
  color?: string | null
  hourly_cost?: number | null
  active: boolean
  created_at: string
}

export interface Visit {
  id: string
  project_id?: string | null
  title: string
  visit_type: VisitType
  start_at: string
  end_at?: string | null
  crew_ids: string[]
  status: VisitStatus
  address?: string | null
  notes?: string | null
  created_at: string
}

export interface JobPhoto {
  id: string
  project_id: string
  /** Storage path in the job-files bucket (a data URL in demo mode) */
  path: string
  room?: string | null
  caption?: string | null
  /** Shown on the client's project page */
  client_visible?: boolean
  taken_at: string
  created_at: string
}

/** A short progress note written for the client, shown on their project page */
export interface ClientUpdate {
  id: string
  project_id: string
  message: string
  author_name?: string | null
  emailed_at?: string | null
  created_at: string
}

export interface MoistureReading {
  material: string
  location?: string
  value: number | null
  /** Dry standard / goal for this material */
  goal: number | null
}

export interface DryingLog {
  id: string
  project_id: string
  log_date: string
  room: string
  temp?: number | null
  rh?: number | null
  dehumidifiers: number
  air_movers: number
  air_scrubbers: number
  heaters: number
  readings: MoistureReading[]
  technician?: string | null
  notes?: string | null
  created_at: string
}

export type ExpenseCategory = 'materials' | 'labour' | 'subcontractor' | 'equipment' | 'disposal' | 'permits' | 'travel' | 'other'
export interface Expense {
  id: string
  project_id?: string | null
  spent_on: string
  category: ExpenseCategory
  vendor?: string | null
  description?: string | null
  /** Before tax */
  amount: number
  tax: number
  paid_with?: string | null
  receipt_path?: string | null
  notes?: string | null
  created_at: string
}

export interface Tables {
  clients: Client
  inquiries: Inquiry
  projects: Project
  invoices: Invoice
  payments: Payment
  documents: Doc
  signatures: Signature
  activity: Activity
  staff: Staff
  company_settings: Company
  crew: Crew
  visits: Visit
  job_photos: JobPhoto
  drying_logs: DryingLog
  expenses: Expense
  client_updates: ClientUpdate
  price_items: PriceItem
  rooms: Room
  plan_files: PlanFile
  time_entries: TimeEntry
  equipment: Equipment
  equipment_moves: EquipmentMove
  automation_log: AutomationLog
  calls: Call
  text_messages: TextMessage
  estimate_changes: EstimateChange
  price_observations: PriceObservation
  price_indexes: PriceIndex
}
export type TableName = keyof Tables

/** One piece of price evidence: a price an insurer approved or paid, a client accepted or paid, or a supplier quoted */
export interface PriceObservation {
  id: string
  price_item_id?: string | null
  code?: string | null
  name: string
  unit?: string | null
  rate: number
  source: 'insurer' | 'client' | 'supplier'
  event: 'accepted' | 'paid' | 'change' | 'quote'
  /** Insurer, client or supplier name */
  party?: string | null
  invoice_id?: string | null
  line_id?: string | null
  observed_on: string
  notes?: string | null
  created_at: string
}

/** Statistics Canada building construction price index, Toronto, residential: one trade division, one quarter */
export interface PriceIndex {
  id?: string
  division: string
  ref_period: string
  value: number
  released_on?: string | null
  vector_id?: string | null
  fetched_at?: string
}

/** A change an adjuster or client asks for on one line of an estimate, through its secure link */
export interface EstimateChange {
  id: string
  invoice_id: string
  /** The line it is about; null for a general comment or a line they want added */
  item_id?: string | null
  /** Snapshot of the line when the change was asked for */
  item_label?: string | null
  current_qty?: number | null
  current_rate?: number | null
  proposed_qty?: number | null
  proposed_rate?: number | null
  /** Asking for the line to be removed */
  remove_line?: boolean
  comment: string
  author_name: string
  author_role?: string | null
  status: 'open' | 'accepted' | 'declined'
  reply?: string | null
  resolved_at?: string | null
  created_at: string
}

/** What get_client_portal returns for one portal link */
export interface PortalProject {
  id: string
  job_number?: string | null
  name: string
  status: ProjectStatus
  job_type?: JobType | null
  service_type?: string | null
  loss_address?: string | null
  loss_type?: string | null
  date_of_loss?: string | null
  start_date?: string | null
  completion_date?: string | null
  insurer?: string | null
  claim_number?: string | null
  created_at: string
  documents: { kind: DocKind; number: string; status: DocStatus; sent_at?: string | null; signed_at?: string | null; token: string }[]
  invoices: { kind: 'invoice' | 'estimate'; number: string; status: InvoiceStatus; issue_date: string; due_date?: string | null; total: number; balance: number; billing_stage?: string | null; token: string }[]
  visits: { title: string; visit_type: VisitType; start_at: string; end_at?: string | null; status: VisitStatus; crew: string[] }[]
  photos: { id: string; path: string; room?: string | null; caption?: string | null; taken_at: string }[]
  updates: { message: string; author?: string | null; created_at: string }[]
  drying: { days: number; areas: number; first?: string | null; last?: string | null } | null
}
export interface PortalData {
  company: PublicCompany
  client: { name: string; contact_name?: string | null; type: ClientType }
  projects: PortalProject[]
}

/* ── Price book & measurements ─────────────────────────────────── */
export type PriceBasis = 'manual' | 'floor_sf' | 'wall_sf' | 'ceiling_sf' | 'perimeter_lf' | 'flood_cut_sf' | 'room' | 'days'
export interface PriceItem {
  id: string
  category: string
  name: string
  description?: string | null
  unit: string
  rate: number
  basis: PriceBasis
  waste_pct: number
  taxable: boolean
  active: boolean
  /** Arctiv item code, e.g. DRY-HANG */
  code?: string | null
  /** Usual activity: + replace, - remove, & remove and replace, R detach and reset, I install only, M material only */
  activity?: LineActivity | null
  material_rate?: number | null
  labour_rate?: number | null
  equipment_rate?: number | null
  /** The matching insurer estimating code, for the adjuster's reference */
  xact_code?: string | null
  source: 'manual' | 'history' | 'starter'
  times_used: number
  last_used?: string | null
  notes?: string | null
  created_at: string
  /** Statistics Canada trade division this price follows (see baseline.ts) */
  index_division?: string | null
  /** The index quarter the price was last set against */
  index_period?: string | null
}

export interface Room {
  id: string
  project_id: string
  name: string
  level: string
  length_ft: number
  width_ft: number
  height_ft: number
  /** For irregular rooms; otherwise length x width */
  area_sf?: number | null
  openings_sf: number
  doors: number
  windows: number
  /** Height of the flood cut (drywall removed from the floor up), 0 when none */
  flood_cut_ft: number
  affected: boolean
  x_ft: number
  y_ft: number
  source: 'manual' | 'scan'
  notes?: string | null
  created_at: string
}

export interface PlanFile {
  id: string
  project_id: string
  path: string
  name: string
  source?: string | null
  created_at: string
}

/* ── Time clock & equipment ────────────────────────────────────── */
export interface TimeEntry {
  id: string
  crew_id: string
  project_id?: string | null
  clock_in: string
  clock_out?: string | null
  break_min: number
  notes?: string | null
  in_lat?: number | null
  in_lng?: number | null
  out_lat?: number | null
  out_lng?: number | null
  created_at: string
}

export type EquipmentKind = 'dehumidifier' | 'air_mover' | 'air_scrubber' | 'heater' | 'moisture_meter' | 'generator' | 'other'
export interface Equipment {
  id: string
  name: string
  kind: EquipmentKind
  asset_tag?: string | null
  serial?: string | null
  status: 'available' | 'on_job' | 'maintenance' | 'retired'
  daily_rate: number
  project_id?: string | null
  placed_at?: string | null
  notes?: string | null
  created_at: string
}
export interface EquipmentMove {
  id: string
  equipment_id: string
  project_id: string
  placed_at: string
  removed_at?: string | null
  created_at: string
}

/* ── Automations ───────────────────────────────────────────────── */
export interface AutomationSettings {
  since?: string
  welcome?: { on: boolean; since?: string }
  status?: { on: boolean; since?: string }
  review?: { on: boolean; days?: number; since?: string }
  estimate48?: { on: boolean; since?: string }
  digest?: { on: boolean; since?: string }
  [k: string]: unknown
}
export interface AutomationLog {
  id: string
  automation: string
  key: string
  entity_type?: string | null
  entity_id?: string | null
  status: 'sent' | 'skipped' | 'failed'
  detail?: string | null
  created_at: string
}

/* ── Phone (Quo) ───────────────────────────────────────────────── */
export interface Call {
  id: string
  quo_id?: string | null
  direction: 'incoming' | 'outgoing'
  status: string
  external_number?: string | null
  quo_number?: string | null
  client_id?: string | null
  project_id?: string | null
  inquiry_id?: string | null
  started_at: string
  answered_at?: string | null
  completed_at?: string | null
  duration_sec?: number | null
  recording_url?: string | null
  voicemail_url?: string | null
  voicemail_transcript?: string | null
  transcript?: { identifier?: string | null; userId?: string | null; content: string; start: number; end: number }[] | null
  summary?: string[] | null
  next_steps?: string[] | null
  quo_link?: string | null
  notes?: string | null
  created_at: string
}
export interface TextMessage {
  id: string
  quo_id?: string | null
  direction: 'incoming' | 'outgoing'
  status?: string | null
  external_number?: string | null
  quo_number?: string | null
  body: string
  client_id?: string | null
  project_id?: string | null
  sent_by?: string | null
  created_at: string
}

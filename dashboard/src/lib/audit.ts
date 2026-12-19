import type { Client, Doc as Document, Equipment, Invoice, JobPhoto, Project } from './types'

// Rule-based job file check. No AI: each rule is a plain business check
// that an office manager would otherwise do by hand.

export type Severity = 'high' | 'medium' | 'low'
export interface Finding {
  rule: string
  severity: Severity
  title: string
  detail: string
  fix?: { label: string; to: string }
}

export interface AuditData {
  clients: Client[]
  documents: Document[]
  photos: JobPhoto[]
  invoices: Invoice[]
  equipment: Equipment[]
}

const DAY = 86400000
const hoursSince = (iso?: string | null) => (iso ? (Date.now() - new Date(iso).getTime()) / 3600000 : 0)

export function auditProject(p: Project, d: AuditData): Finding[] {
  if (p.status === 'lead' || p.status === 'closed') return []
  const out: Finding[] = []
  const q = `project=${p.id}`
  const docs = d.documents.filter((x) => x.project_id === p.id)
  const inv = d.invoices.filter((x) => x.project_id === p.id && x.status !== 'void')
  const photos = d.photos.filter((x) => x.project_id === p.id)
  const client = d.clients.find((c) => c.id === p.client_id)
  const emergency = p.job_type === 'emergency'
  const signedWA = docs.some((x) => x.kind === 'work_authorization' && x.status === 'signed')
  const signedCOS = docs.some((x) => x.kind === 'certificate' && x.status === 'signed')
  const invoices = inv.filter((x) => x.kind === 'invoice')
  const estimates = inv.filter((x) => x.kind === 'estimate')

  if (!signedWA) out.push({ rule: 'wa', severity: 'high', title: 'No signed work authorization', detail: emergency ? 'Emergency work without a signed authorization is hard to collect on.' : 'Get the authorization signed before work starts.', fix: { label: 'Create', to: `/authorizations/new?${q}` } })
  if (photos.length === 0) out.push({ rule: 'photos', severity: p.status === 'completed' ? 'high' : 'medium', title: 'No photos on file', detail: 'Insurers ask for before, during and after photos.', fix: { label: 'Add photos', to: `/projects/${p.id}?tab=photos` } })
  if (!emergency && p.status === 'active' && estimates.length === 0 && hoursSince(p.created_at) > 48) out.push({ rule: 'estimate48', severity: 'medium', title: 'No estimate after 48 hours', detail: 'Non-emergency jobs should have an estimate within two days.', fix: { label: 'Create estimate', to: `/estimates/new?${q}` } })
  if (p.status === 'completed') {
    if (!signedCOS) out.push({ rule: 'cos', severity: 'high', title: 'Completed without a certificate of satisfaction', detail: 'The signed certificate releases the final payment.', fix: { label: 'Create', to: `/certificates/new?${q}` } })
    if (!invoices.some((x) => x.status !== 'draft')) out.push({ rule: 'invoice', severity: 'high', title: 'Completed but not invoiced', detail: 'Send the final invoice while the job is fresh.', fix: { label: 'Create invoice', to: `/invoices/new?${q}` } })
    const left = d.equipment.filter((e) => e.project_id === p.id && e.status === 'on_job')
    if (left.length) out.push({ rule: 'equipment', severity: 'medium', title: `${left.length} piece${left.length === 1 ? '' : 's'} of equipment still on site`, detail: left.map((e) => e.name).join(', '), fix: { label: 'Equipment', to: '/equipment' } })
  }
  const overdue = invoices.filter((x) => x.balance > 0 && x.due_date && new Date(x.due_date).getTime() + DAY < Date.now() && !['draft', 'paid'].includes(x.status))
  if (overdue.length) out.push({ rule: 'overdue', severity: 'medium', title: `${overdue.length} overdue invoice${overdue.length === 1 ? '' : 's'}`, detail: overdue.map((x) => x.number).join(', '), fix: { label: 'Open', to: `/invoices/${overdue[0].id}` } })
  if (client && !client.email) out.push({ rule: 'email', severity: 'low', title: 'Client has no email', detail: 'Without it the client gets no portal link, updates or receipts.', fix: { label: 'Edit client', to: `/clients/${client.id}` } })
  if (p.payer_type === 'insurance' || p.insurer) {
    if (!p.claim_number) out.push({ rule: 'claim', severity: 'medium', title: 'Insurance job without a claim number', detail: 'The insurer needs it on every invoice.' })
  }
  return out
}

export const SEVERITY: Record<Severity, { label: string; tone: 'red' | 'amber' | 'gray'; rank: number }> = {
  high: { label: 'Fix now', tone: 'red', rank: 0 },
  medium: { label: 'Soon', tone: 'amber', rank: 1 },
  low: { label: 'Nice to have', tone: 'gray', rank: 2 },
}

export function auditAll(projects: Project[], d: AuditData) {
  return projects
    .map((p) => ({ project: p, findings: auditProject(p, d).sort((a, b) => SEVERITY[a.severity].rank - SEVERITY[b.severity].rank) }))
    .filter((x) => x.findings.length)
    .sort((a, b) => b.findings.filter((f) => f.severity === 'high').length - a.findings.filter((f) => f.severity === 'high').length || b.findings.length - a.findings.length)
}

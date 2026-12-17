import type { BillingStage, Client, ClientType, Company, Invoice, JobType, PayerType, Project, ScheduleStage } from './types'

export const JOB_TYPES: { value: JobType; label: string; hint: string }[] = [
  { value: 'emergency', label: 'Emergency mitigation', hint: 'Work starts right away under the signed work authorization. No estimate needed first.' },
  { value: 'repairs', label: 'Repairs / rebuild', hint: 'Permanent repairs after the emergency phase. Estimate approved before work, then progress billing.' },
  { value: 'renovation', label: 'Renovation', hint: 'Approved renovation work. Estimate approved before work, then progress billing.' },
]
export const jobTypeLabel = (t?: JobType | null) => JOB_TYPES.find((j) => j.value === t)?.label ?? ''

export const PAYER_TYPES: { value: PayerType; label: string }[] = [
  { value: 'private', label: 'Private owner' },
  { value: 'corporate', label: 'Corporation' },
  { value: 'insurance', label: 'Insurance' },
]
export const payerLabel = (t: PayerType) => PAYER_TYPES.find((p) => p.value === t)?.label ?? t

export const STAGE_LABEL: Record<BillingStage, string> = { deposit: 'Deposit', progress: 'Progress billing', final: 'Final billing' }

const PRIVATE_TYPES: ClientType[] = ['private_owner', 'condo_unit_owner', 'landlord', 'tenant']

/** Who pays for the job: set on the project, or worked out from the claim and the client. */
export function payerFor(project?: Pick<Project, 'payer_type' | 'insurer' | 'claim_number'> | null, client?: Pick<Client, 'type'> | null): PayerType {
  if (project?.payer_type) return project.payer_type
  if (project?.insurer || project?.claim_number) return 'insurance'
  if (client?.type === 'insurer') return 'insurance'
  if (!client || PRIVATE_TYPES.includes(client.type)) return 'private'
  return 'corporate'
}

type Policy = Pick<Company, 'deposit_threshold' | 'large_deposit_pct' | 'private_deposit_pct' | 'private_progress_pct' | 'private_final_pct'>
const num = (n: unknown, d: number) => (n === null || n === undefined || Number.isNaN(Number(n)) ? d : Number(n))

/** Company policy: private owners pay a deposit before work begins; corporations and insurers only above the threshold. */
export function requiredDepositPct(company: Partial<Policy> | null | undefined, payer: PayerType, total: number) {
  if (payer === 'private') return num(company?.private_deposit_pct, 50)
  return total > num(company?.deposit_threshold, 50000) ? num(company?.large_deposit_pct, 25) : 0
}

/** The schedule an estimate is billed on, following company policy. */
export function policySchedule(company: Partial<Policy> | null | undefined, payer: PayerType, total: number): ScheduleStage[] {
  if (payer === 'private') {
    return [
      { stage: 'deposit', label: 'Deposit before work begins', pct: num(company?.private_deposit_pct, 50) },
      { stage: 'progress', label: 'As work progresses', pct: num(company?.private_progress_pct, 40) },
      { stage: 'final', label: 'On completion and sign-off', pct: num(company?.private_final_pct, 10) },
    ]
  }
  const dep = requiredDepositPct(company, payer, total)
  if (!dep) {
    return [
      { stage: 'progress', label: 'As work progresses', pct: 90 },
      { stage: 'final', label: 'On completion and sign-off', pct: 10 },
    ]
  }
  return [
    { stage: 'deposit', label: 'Deposit before work begins', pct: dep },
    { stage: 'progress', label: 'As work progresses', pct: Math.max(90 - dep, 0) },
    { stage: 'final', label: 'On completion and sign-off', pct: 10 },
  ]
}

export const scheduleTotal = (s?: ScheduleStage[] | null) => (s ?? []).reduce((a, x) => a + (Number(x.pct) || 0), 0)

const r2 = (n: number) => Math.round(n * 100) / 100

/** The amount before HST, so a stage invoice charges the right tax on top. */
export const preTax = (inv: Pick<Invoice, 'subtotal' | 'discount_total' | 'overhead_total' | 'profit_total'>) =>
  r2((Number(inv.subtotal) || 0) - (Number(inv.discount_total) || 0) + (Number(inv.overhead_total) || 0) + (Number(inv.profit_total) || 0))

export interface StageStatus {
  stage: ScheduleStage
  amount: number
  invoices: Invoice[]
  billedPct: number
  billed: number
  paid: number
  /** What's left of this stage's share to bill */
  remainingPct: number
}

/** How far through its payment schedule an estimate has been billed. */
export function scheduleStatus(estimate: Invoice, invoices: Invoice[]): StageStatus[] {
  const linked = invoices.filter((i) => i.kind === 'invoice' && i.source_estimate_id === estimate.id && i.status !== 'void')
  return (estimate.payment_schedule ?? []).map((stage) => {
    const inv = linked.filter((i) => i.billing_stage === stage.stage)
    const billedPct = inv.reduce((a, i) => a + (Number(i.stage_pct) || 0), 0)
    return {
      stage,
      amount: r2((estimate.total * stage.pct) / 100),
      invoices: inv,
      billedPct,
      billed: r2(inv.reduce((a, i) => a + i.total, 0)),
      paid: r2(inv.reduce((a, i) => a + i.amount_paid, 0)),
      remainingPct: Math.max(r2(stage.pct - billedPct), 0),
    }
  })
}

/** True once the deposit stage (if any) is fully paid. */
export function depositPaid(estimate: Invoice, invoices: Invoice[]) {
  const dep = scheduleStatus(estimate, invoices).find((s) => s.stage.stage === 'deposit')
  if (!dep || !dep.stage.pct) return true
  return dep.billedPct >= dep.stage.pct && dep.invoices.every((i) => i.status === 'paid')
}

/** The next job / file number the database will assign. */
export function nextJobNumber(company?: Pick<Company, 'job_prefix' | 'next_job'> | null) {
  if (!company) return ''
  const yy = String(new Date().getFullYear()).slice(-2)
  return `${company.job_prefix ?? ''}${yy}-${String(company.next_job ?? 1).padStart(3, '0')}`
}

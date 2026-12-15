import type { ReactNode } from 'react'
import { CreditCard, Lock } from 'lucide-react'
import type { Invoice, PublicCompany } from '@/lib/types'
import { fmtDate, money } from '@/lib/format'
import { lineTotal } from '@/lib/calc'
import { DocShell, SignatureMark } from './DocShell'

interface ProjectInfo {
  job_number?: string | null
  name?: string | null
  loss_address?: string | null
  claim_number?: string | null
  insurer?: string | null
}

export function InvoiceDocument({
  invoice: inv,
  company,
  project,
  payUrl,
  payAction,
  acceptAction,
}: {
  invoice: Invoice
  company?: Partial<PublicCompany> | null
  project?: ProjectInfo | null
  payUrl?: string
  payAction?: ReactNode
  acceptAction?: ReactNode
}) {
  const isEst = inv.kind === 'estimate'
  const b = inv.bill_to ?? {}
  const due = inv.total - inv.holdback_total
  const paid = inv.status === 'paid'
  const deposit = inv.deposit_pct > 0 ? Math.round(inv.total * inv.deposit_pct) / 100 : 0

  return (
    <DocShell
      company={company}
      title={isEst ? 'Estimate' : 'Invoice'}
      meta={[
        { label: isEst ? 'Estimate #' : 'Invoice #', value: inv.number || 'Draft' },
        { label: 'Issue date', value: fmtDate(inv.issue_date) },
        { label: isEst ? 'Valid until' : 'Due date', value: fmtDate(inv.due_date) },
        ...(project?.job_number ? [{ label: 'Job #', value: project.job_number }] : []),
        ...(inv.po_number ? [{ label: 'PO #', value: inv.po_number }] : []),
      ]}
    >
      {paid && !isEst && (
        <div className="absolute right-[0.6in] top-0 rotate-[-10deg] border-[3px] border-emerald-600/70 text-emerald-700/80 rounded-lg px-4 py-1 text-[22px] font-extrabold tracking-[0.2em]" aria-hidden>
          PAID
        </div>
      )}

      {/* parties */}
      <div className="grid grid-cols-2 gap-4 mt-1">
        <div className="rounded-[7px] bg-[#F5F7FA] border border-ink-150 px-3.5 py-3">
          <div className="doc-label text-copper-600">{isEst ? 'Prepared for' : 'Bill to'}</div>
          <div className="text-[12px] font-bold text-navy-900 mt-0.5">{b.name || '—'}</div>
          <div className="text-[10px] text-ink-600 leading-[1.6] mt-0.5 whitespace-pre-line">
            {b.contact && b.contact !== b.name ? <>Attn: {b.contact}<br /></> : null}
            {b.address}
            {b.address ? <br /> : null}
            {[b.email, b.phone].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div className="rounded-[7px] bg-[#F5F7FA] border border-ink-150 px-3.5 py-3">
          <div className="doc-label text-copper-600">Project / service address</div>
          <div className="text-[12px] font-bold text-navy-900 mt-0.5">{project?.name || '—'}</div>
          <div className="text-[10px] text-ink-600 leading-[1.6] mt-0.5">
            {project?.loss_address}
            {project?.loss_address ? <br /> : null}
            {project?.insurer ? <>Insurer: {project.insurer}</> : null}
            {project?.claim_number ? <> · Claim # {project.claim_number}</> : null}
          </div>
        </div>
      </div>

      {/* items */}
      <table className="w-full mt-5 text-[10.5px]">
        <thead>
          <tr className="bg-navy-900 text-white">
            <th className="text-left font-semibold py-2 px-3 rounded-l-[5px] text-[9px] uppercase tracking-[0.08em]">Description</th>
            <th className="text-right font-semibold py-2 px-2 w-[80px] text-[9px] uppercase tracking-[0.08em]">Qty</th>
            <th className="text-right font-semibold py-2 px-2 w-[86px] text-[9px] uppercase tracking-[0.08em]">Rate</th>
            <th className="text-right font-semibold py-2 px-3 w-[96px] rounded-r-[5px] text-[9px] uppercase tracking-[0.08em]">Amount</th>
          </tr>
        </thead>
        <tbody>
          {inv.items.map((it, i) => (
            <tr key={it.id} className={i % 2 ? 'bg-[#F8FAFC]' : ''}>
              <td className="py-2 px-3 align-top border-b border-ink-100">
                <div className="font-semibold text-navy-900">{it.description || '—'}</div>
                {it.details && <div className="text-[9.5px] text-ink-500 mt-0.5 whitespace-pre-line">{it.details}</div>}
                {it.taxable === false && <div className="text-[8.5px] text-ink-400 mt-0.5">Tax exempt</div>}
              </td>
              <td className="py-2 px-2 text-right align-top border-b border-ink-100 num text-ink-700 whitespace-nowrap">
                {Number(it.qty).toLocaleString('en-CA')}
                {it.unit ? <span className="text-ink-400"> {it.unit}</span> : null}
              </td>
              <td className="py-2 px-2 text-right align-top border-b border-ink-100 num text-ink-700">{money(it.rate)}</td>
              <td className="py-2 px-3 text-right align-top border-b border-ink-100 num font-semibold text-navy-900">{money(lineTotal(it))}</td>
            </tr>
          ))}
          {inv.items.length === 0 && (
            <tr>
              <td colSpan={4} className="py-6 text-center text-ink-400 border-b border-ink-100">No line items</td>
            </tr>
          )}
        </tbody>
      </table>

      {/* totals + payment */}
      <div className="grid grid-cols-[1fr_250px] gap-6 mt-4">
        <div className="space-y-3">
          {!isEst && (inv.allow_etransfer || inv.allow_card) && !paid && (
            <div className="rounded-[7px] border border-ink-150 px-3.5 py-3">
              <div className="doc-label text-copper-600">How to pay</div>
              <ul className="text-[9.5px] text-ink-700 leading-[1.65] mt-1 space-y-0.5">
                {inv.allow_card && company?.card_payments_enabled !== false && <li><b className="text-navy-900">Online:</b> card payment via the secure Pay Now link{payUrl ? <> — <span className="text-copper-600 break-all">{payUrl}</span></> : null}</li>}
                {inv.allow_etransfer && company?.etransfer_enabled !== false && <li><b className="text-navy-900">Interac e-Transfer:</b> {company?.etransfer_email} — include {inv.number} in the message</li>}
                {company?.cheque_enabled !== false && <li><b className="text-navy-900">Cheque:</b> payable to {company?.cheque_payable_to || company?.company_name}</li>}
              </ul>
            </div>
          )}
          {inv.notes && (
            <div>
              <div className="doc-label">Notes</div>
              <p className="text-[10px] text-ink-700 whitespace-pre-line leading-[1.6]">{inv.notes}</p>
            </div>
          )}
          {inv.terms && (
            <div>
              <div className="doc-label">Terms</div>
              <p className="text-[9.5px] text-ink-500 whitespace-pre-line leading-[1.6]">{inv.terms}</p>
            </div>
          )}
        </div>

        <div>
          <div className="text-[10.5px] space-y-1.5 px-1">
            <Row label="Subtotal" value={money(inv.subtotal)} />
            {inv.discount_total > 0 && <Row label={`Discount${inv.discount_type === 'percent' ? ` (${inv.discount_value}%)` : ''}`} value={`−${money(inv.discount_total)}`} />}
            <Row label={`HST (${Number(inv.tax_rate)}%)`} value={money(inv.tax_total)} />
            <div className="h-px bg-ink-200 !my-2" />
            <Row label="Total" value={money(inv.total)} bold />
            {inv.holdback_total > 0 && <Row label={`Holdback (${Number(inv.holdback_pct)}%)`} value={`−${money(inv.holdback_total)}`} muted />}
            {!isEst && inv.amount_paid > 0 && <Row label="Amount paid" value={`−${money(inv.amount_paid)}`} muted />}
            {isEst && deposit > 0 && <Row label={`Deposit required (${Number(inv.deposit_pct)}%)`} value={money(deposit)} muted />}
          </div>
          {!isEst && (
            <div className="mt-3 rounded-[8px] px-3.5 py-3 text-white" style={{ background: paid ? '#047857' : 'linear-gradient(135deg,#C77B30,#B06A27)' }}>
              <div className="text-[9px] uppercase tracking-[0.12em] opacity-85 font-semibold">{paid ? 'Paid in full' : 'Balance due (CAD)'}</div>
              <div className="text-[22px] font-extrabold num leading-tight mt-0.5">{money(paid ? due : inv.balance)}</div>
              {!paid && inv.due_date && <div className="text-[9px] opacity-85 mt-0.5">Due {fmtDate(inv.due_date)}</div>}
            </div>
          )}
          {payAction && !paid && <div className="mt-3 no-print">{payAction}</div>}
          {!isEst && !paid && !payAction && payUrl && inv.allow_card && (
            <a href={payUrl} className="mt-3 flex items-center justify-center gap-2 h-9 rounded-[7px] bg-navy-900 text-white text-[11px] font-bold tracking-wide">
              <CreditCard className="w-3.5 h-3.5" /> PAY NOW
            </a>
          )}
          {!isEst && !paid && (
            <div className="flex items-center justify-center gap-1 text-[8.5px] text-ink-400 mt-1.5">
              <Lock className="w-2.5 h-2.5" /> Secure payments powered by Stripe
            </div>
          )}
          {isEst && hstNote(company)}
        </div>
      </div>

      {isEst && (
        <div className="mt-6 grid grid-cols-2 gap-6 items-end">
          <div>
            <div className="text-[10px] font-bold text-navy-900 mb-1">Client approval</div>
            <p className="text-[9.5px] text-ink-500 mb-2">By signing, I approve this estimate and authorize {company?.company_name || 'Arctiv'} to proceed with the work described, subject to the terms above.</p>
            <div className="h-[52px] border-b border-ink-400 flex items-end pb-1">
              {inv.acceptance_signature ? <SignatureMark sig={{ image: inv.acceptance_signature, name: inv.accepted_by ?? '' }} /> : acceptAction ?? null}
            </div>
            <div className="text-[8.5px] text-ink-500 mt-1">
              {inv.accepted_by ? `${inv.accepted_by} · ${inv.status === 'accepted' ? 'approved' : inv.status} ${fmtDate(inv.accepted_at, 'yyyy-MM-dd HH:mm')}` : 'Signature · Print name · Date'}
            </div>
          </div>
        </div>
      )}
    </DocShell>
  )
}

function hstNote(company?: Partial<PublicCompany> | null) {
  return company?.hst_number ? <p className="text-[8.5px] text-ink-400 mt-2 text-right">HST registration # {company.hst_number}</p> : null
}

function Row({ label, value, bold, muted }: { label: string; value: string; bold?: boolean; muted?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <span className={bold ? 'font-bold text-navy-900' : muted ? 'text-ink-500' : 'text-ink-600'}>{label}</span>
      <span className={`num ${bold ? 'font-bold text-navy-900 text-[12px]' : muted ? 'text-ink-500' : 'text-navy-900 font-medium'}`}>{value}</span>
    </div>
  )
}

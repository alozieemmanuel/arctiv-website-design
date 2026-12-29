import type { ReactNode } from 'react'
import { CreditCard, Lock, Landmark, Mail, Smartphone } from 'lucide-react'
import type { Invoice, PublicCompany } from '@/lib/types'
import { fmtDate, money } from '@/lib/format'
import { lineTotal } from '@/lib/calc'
import { Clause, DocShell, QrCode, SignatureMark } from './DocShell'

const NAVY = '#0B1F3A'
const COPPER = '#C77B30'

interface ProjectInfo {
  job_number?: string | null
  name?: string | null
  loss_address?: string | null
  claim_number?: string | null
  insurer?: string | null
  xactimate_ref?: string | null
}

export interface AuthorizationInfo {
  number?: string | null
  signed_at?: string | null
}

export function InvoiceDocument({
  invoice: inv,
  company,
  project,
  payUrl,
  payAction,
  acceptAction,
  authorization,
}: {
  invoice: Invoice
  company?: Partial<PublicCompany> | null
  project?: ProjectInfo | null
  payUrl?: string
  payAction?: ReactNode
  acceptAction?: ReactNode
  /** The signed work authorization this job's work was done under */
  authorization?: AuthorizationInfo | null
}) {
  const isEst = inv.kind === 'estimate'
  const b = inv.bill_to ?? {}
  const paid = inv.status === 'paid'
  const schedule = isEst ? (inv.payment_schedule ?? []).filter((s) => Number(s.pct) > 0) : []
  const deposit = !schedule.length && inv.deposit_pct > 0 ? Math.round(inv.total * inv.deposit_pct) / 100 : 0
  const op = Number(inv.overhead_total) > 0 || Number(inv.profit_total) > 0
  const cardOn = inv.allow_card && company?.card_payments_enabled !== false
  const etOn = inv.allow_etransfer && company?.etransfer_enabled !== false
  const chequeOn = company?.cheque_enabled !== false
  const bankOn = !!company?.bank_transfer_enabled && !!company?.bank_account_number
  const co = company?.company_name || 'Arctiv'

  return (
    <DocShell
      company={company}
      eyebrow={isEst ? 'Proposal & scope of work' : 'Tax invoice'}
      title={isEst ? 'Estimate' : 'Invoice'}
      meta={[
        { label: isEst ? 'Estimate #' : 'Invoice #', value: inv.number || 'Draft' },
        { label: 'Issue date', value: fmtDate(inv.issue_date) },
        { label: isEst ? 'Valid until' : 'Due date', value: fmtDate(inv.due_date) },
        ...(project?.job_number ? [{ label: 'Job #', value: project.job_number }] : []),
        ...(inv.po_number ? [{ label: 'PO #', value: inv.po_number }] : []),
        ...(!inv.po_number && project?.xactimate_ref ? [{ label: 'Xactimate', value: project.xactimate_ref }] : []),
      ]}
      highlight={
        isEst
          ? { label: 'Estimate total', value: money(inv.total) }
          : paid
            ? { label: 'Paid in full', value: money(inv.total - inv.holdback_total), tone: 'green' }
            : { label: 'Amount due', value: money(inv.balance) }
      }
      footerNote={company?.hst_number ? `HST # ${company.hst_number}` : 'Page 1 of 1'}
    >
      {paid && !isEst && (
        <div className="absolute right-[0.75in] top-[30px] rotate-[-12deg] border-[3px] border-emerald-600/60 text-emerald-700/70 rounded-[10px] px-5 py-1 text-[26px] font-black tracking-[0.25em] pointer-events-none" aria-hidden>
          PAID
        </div>
      )}

      {/* parties */}
      <div className="grid grid-cols-3 gap-0 rounded-[10px] border border-ink-200 overflow-hidden">
        <Party label={isEst ? 'Prepared for' : 'Billed to'}>
          <div className="text-[11.5px] font-bold" style={{ color: NAVY }}>{b.name || '—'}</div>
          {b.contact && b.contact !== b.name && <div>Attn: {b.contact}</div>}
          {b.address && <div className="whitespace-pre-line">{b.address}</div>}
          {b.email && <div>{b.email}</div>}
          {b.phone && <div>{b.phone}</div>}
        </Party>
        <Party label="Service location" className="border-l border-ink-200">
          <div className="text-[11.5px] font-bold" style={{ color: NAVY }}>{project?.name || '—'}</div>
          {project?.loss_address && <div>{project.loss_address}</div>}
        </Party>
        <Party label="Insurance claim" className="border-l border-ink-200">
          {project?.insurer || project?.claim_number ? (
            <>
              <div className="text-[11.5px] font-bold" style={{ color: NAVY }}>{project?.insurer || '—'}</div>
              {project?.claim_number && <div>Claim # {project.claim_number}</div>}
            </>
          ) : (
            <div className="text-ink-400">Not an insurance claim</div>
          )}
        </Party>
      </div>

      {/* items */}
      <table className="w-full mt-5 text-[10.5px] border-collapse">
        <thead>
          <tr style={{ borderBottom: `1.5px solid ${NAVY}` }}>
            <th className="text-left font-bold py-2 pr-2 w-[22px] text-[8px] uppercase tracking-[0.12em] text-ink-500">#</th>
            <th className="text-left font-bold py-2 px-2 text-[8px] uppercase tracking-[0.12em] text-ink-500">Description</th>
            <th className="text-right font-bold py-2 px-2 w-[82px] text-[8px] uppercase tracking-[0.12em] text-ink-500">Qty</th>
            <th className="text-right font-bold py-2 px-2 w-[88px] text-[8px] uppercase tracking-[0.12em] text-ink-500">Rate</th>
            <th className="text-right font-bold py-2 pl-2 w-[100px] text-[8px] uppercase tracking-[0.12em] text-ink-500">Amount</th>
          </tr>
        </thead>
        <tbody>
          {inv.items.map((it, i) => (
            <tr key={it.id} className="border-b border-ink-150 align-top">
              <td className="py-2.5 pr-2 text-ink-400 num text-[9px]">{String(i + 1).padStart(2, '0')}</td>
              <td className="py-2.5 px-2">
                <div className="font-semibold" style={{ color: NAVY }}>{it.description || '—'}</div>
                {it.details && <div className="text-[9.3px] text-ink-500 mt-0.5 whitespace-pre-line leading-[1.5]">{it.details}</div>}
                {it.taxable === false && <div className="text-[8px] text-ink-400 mt-0.5 uppercase tracking-wider">Tax exempt</div>}
              </td>
              <td className="py-2.5 px-2 text-right num text-ink-700 whitespace-nowrap">
                {Number(it.qty).toLocaleString('en-CA')}
                {it.unit ? <span className="text-ink-400"> {it.unit}</span> : null}
              </td>
              <td className="py-2.5 px-2 text-right num text-ink-700">{money(it.rate)}</td>
              <td className="py-2.5 pl-2 text-right num font-semibold" style={{ color: NAVY }}>{money(lineTotal(it))}</td>
            </tr>
          ))}
          {inv.items.length === 0 && (
            <tr>
              <td colSpan={5} className="py-6 text-center text-ink-400 border-b border-ink-150">No line items</td>
            </tr>
          )}
        </tbody>
      </table>

      {/* totals + payment */}
      <div className="grid grid-cols-[1fr_2.55in] gap-7 mt-5">
        <div className="space-y-3.5 min-w-0">
          {!isEst && authorization?.number && (
            <div className="text-[9.3px] text-ink-600 leading-[1.5]">
              Work performed under signed work authorization <b style={{ color: NAVY }}>{authorization.number}</b>{authorization.signed_at ? `, signed ${fmtDate(authorization.signed_at)}` : ''}.
            </div>
          )}
          {schedule.length > 0 && (
            <div>
              <div className="doc-label">Payment schedule</div>
              <table className="w-full text-[9.5px] mt-1">
                <tbody>
                  {schedule.map((s) => (
                    <tr key={s.stage} className="border-b border-ink-150">
                      <td className="py-1 pr-2 font-semibold whitespace-nowrap" style={{ color: NAVY }}>{Number(s.pct)}%</td>
                      <td className="py-1 px-2 text-ink-600">{s.label}</td>
                      <td className="py-1 pl-2 text-right num font-semibold" style={{ color: NAVY }}>{money(Math.round(inv.total * Number(s.pct)) / 100)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!isEst && !paid && (cardOn || etOn || bankOn || chequeOn) && (
            <div>
              <div className="doc-label">How to pay</div>
              <div className="flex gap-3 mt-1">
                {cardOn && payUrl && (
                  <div className="shrink-0 self-start rounded-[8px] border border-ink-200 p-1.5 bg-white">
                    <QrCode value={payUrl} size={70} />
                    <div className="text-[7px] text-center font-bold uppercase tracking-[0.12em] mt-0.5" style={{ color: COPPER }}>Scan to pay</div>
                  </div>
                )}
                <div className="space-y-1.5 text-[9.3px] text-ink-700 min-w-0">
                  {cardOn && <PayRow icon={<CreditCard className="w-3 h-3" />} title="Card, online">Use the secure Pay Now link{payUrl ? ' or scan the code' : ''}.</PayRow>}
                  {etOn && <PayRow icon={<Smartphone className="w-3 h-3" />} title="Interac e-Transfer">{company?.etransfer_email} · put {inv.number || 'the invoice number'} in the message.</PayRow>}
                  {bankOn && (
                    <PayRow icon={<Landmark className="w-3 h-3" />} title="Bank transfer / wire">
                      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-[2px]">
                        {([
                          ['Bank name', company?.bank_name],
                          ['Account name', company?.bank_account_name],
                          ['Institution #', company?.bank_institution_number],
                          ['Transit #', company?.bank_transit_number],
                          ['Account #', company?.bank_account_number],
                          ['SWIFT / BIC', company?.bank_swift],
                          ['Bank address', company?.bank_address],
                          ['Reference', inv.number || 'the invoice number'],
                        ] as const).filter(([, v]) => v).map(([k, v]) => (
                          <div key={k} className="contents">
                            <dt className="text-ink-500">{k}</dt>
                            <dd className="font-semibold num break-words" style={{ color: NAVY }}>{v}</dd>
                          </div>
                        ))}
                      </dl>
                      {company?.bank_instructions && <p className="mt-1 text-ink-500 leading-[1.45]">{company.bank_instructions}</p>}
                    </PayRow>
                  )}
                  {chequeOn && <PayRow icon={<Landmark className="w-3 h-3" />} title="Cheque">Payable to {company?.cheque_payable_to || co}.</PayRow>}
                  {company?.email && <PayRow icon={<Mail className="w-3 h-3" />} title="Questions">{company.email}</PayRow>}
                </div>
              </div>
            </div>
          )}
          {inv.notes && (
            <div>
              <div className="doc-label">Notes</div>
              <Clause className="whitespace-pre-line">{inv.notes}</Clause>
            </div>
          )}
          {inv.terms && (
            <div>
              <div className="doc-label">Terms</div>
              <p className="text-[8.8px] text-ink-500 whitespace-pre-line leading-[1.6]">{inv.terms}</p>
            </div>
          )}
        </div>

        <div>
          <div className="text-[10.5px] space-y-[7px]">
            <Row label={op ? 'Line item total' : 'Subtotal'} value={money(inv.subtotal)} />
            {inv.discount_total > 0 && <Row label={`Discount${inv.discount_type === 'percent' ? ` (${inv.discount_value}%)` : ''}`} value={`−${money(inv.discount_total)}`} />}
            {Number(inv.overhead_total) > 0 && <Row label={`Overhead (${Number(inv.overhead_pct)}%)`} value={money(inv.overhead_total)} />}
            {Number(inv.profit_total) > 0 && <Row label={`Profit (${Number(inv.profit_pct)}%)`} value={money(inv.profit_total)} />}
            <Row label={`HST (${Number(inv.tax_rate)}%)`} value={money(inv.tax_total)} />
          </div>
          <div className="mt-2.5 rounded-[8px] px-3 py-2.5 flex items-center justify-between text-white" style={{ background: NAVY }}>
            <span className="text-[9px] font-bold uppercase tracking-[0.14em]">Total (CAD)</span>
            <span className="text-[15px] font-extrabold num">{money(inv.total)}</span>
          </div>
          <div className="text-[10px] space-y-[6px] mt-2.5 px-0.5">
            {inv.holdback_total > 0 && <Row label={`Holdback retained (${Number(inv.holdback_pct)}%)`} value={`−${money(inv.holdback_total)}`} muted />}
            {!isEst && inv.amount_paid > 0 && <Row label="Payments received" value={`−${money(inv.amount_paid)}`} muted />}
            {isEst && deposit > 0 && <Row label={`Deposit on approval (${Number(inv.deposit_pct)}%)`} value={money(deposit)} muted />}
          </div>
          {!isEst && (
            <div className="mt-2.5 flex items-center justify-between border-t-2 pt-2" style={{ borderColor: paid ? '#047857' : COPPER }}>
              <span className="text-[9px] font-bold uppercase tracking-[0.14em]" style={{ color: paid ? '#047857' : COPPER }}>{paid ? 'Paid in full' : 'Balance due'}</span>
              <span className="text-[19px] font-extrabold num" style={{ color: paid ? '#047857' : COPPER }}>{money(paid ? 0 : inv.balance)}</span>
            </div>
          )}
          {payAction && !paid && <div className="mt-3 no-print">{payAction}</div>}
          {!isEst && !paid && !payAction && payUrl && cardOn && (
            <a href={payUrl} className="mt-3 flex items-center justify-center gap-2 h-9 rounded-[8px] text-white text-[11px] font-bold tracking-[0.1em]" style={{ background: COPPER }}>
              <CreditCard className="w-3.5 h-3.5" /> PAY NOW
            </a>
          )}
          {!isEst && !paid && cardOn && (
            <div className="flex items-center justify-center gap-1 text-[8px] text-ink-400 mt-1.5">
              <Lock className="w-2.5 h-2.5" /> Secure card payments by Stripe
            </div>
          )}
        </div>
      </div>

      {isEst && (
        <div className="mt-6 grid grid-cols-[1.2fr_1fr] gap-6 items-stretch">
          <div className="rounded-[8px] border border-ink-200 bg-[#F8FAFC] px-3.5 pt-2.5 pb-2">
            <div className="text-[8.5px] font-extrabold uppercase tracking-[0.12em]" style={{ color: NAVY }}>Client approval</div>
            <p className="text-[9px] text-ink-500 mt-1 leading-[1.5]">By signing, I approve this estimate and authorize {co} to proceed with the work described, subject to the terms above.</p>
            <div className="h-[46px] border-b border-ink-400 flex items-end pb-1">
              {inv.acceptance_signature ? <SignatureMark sig={{ image: inv.acceptance_signature, name: inv.accepted_by ?? '' }} /> : acceptAction ?? null}
            </div>
            <div className="text-[8px] text-ink-500 mt-1">
              {inv.accepted_by ? `${inv.accepted_by} · ${inv.status === 'accepted' ? 'approved' : inv.status} ${fmtDate(inv.accepted_at, 'yyyy-MM-dd HH:mm')}` : 'Signature · Print name · Date'}
            </div>
          </div>
          <div className="text-[9px] text-ink-500 leading-[1.6] self-end">
            Prices are in Canadian dollars{Number(inv.tax_rate) ? ' and include HST where shown' : ''}. This estimate is valid until {fmtDate(inv.due_date)}. Hidden damage found once work begins may require a change order, approved in writing before that work proceeds.{schedule.some((s) => s.stage === 'deposit') ? ' Work begins once the deposit is received.' : ''}
          </div>
        </div>
      )}
    </DocShell>
  )
}

function Party({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={`px-3.5 py-3 bg-white/80 ${className ?? ''}`}>
      <div className="text-[7.5px] font-bold uppercase tracking-[0.16em] mb-1" style={{ color: COPPER }}>{label}</div>
      <div className="text-[9.5px] text-ink-600 leading-[1.6]">{children}</div>
    </div>
  )
}

function PayRow({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <span className="w-[18px] h-[18px] rounded-[5px] flex items-center justify-center shrink-0 text-white mt-[1px]" style={{ background: NAVY }}>{icon}</span>
      <div className="min-w-0 leading-[1.5]">
        <b style={{ color: NAVY }}>{title}</b> <span className="break-words">{children}</span>
      </div>
    </div>
  )
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <span className={muted ? 'text-ink-500' : 'text-ink-600'}>{label}</span>
      <span className={`num ${muted ? 'text-ink-500' : 'font-semibold'}`} style={muted ? undefined : { color: NAVY }}>{value}</span>
    </div>
  )
}

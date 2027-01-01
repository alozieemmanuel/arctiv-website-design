import { useEffect, useState, type ReactNode } from 'react'
import { Lock, Landmark, Mail, Smartphone, Wallet } from 'lucide-react'
import type { Invoice, LineItem, PublicCompany } from '@/lib/types'
import { fmtDate, money } from '@/lib/format'
import { lineTotal } from '@/lib/calc'
import { ACTIVITY, activityLabel } from '@/lib/measure'
import { fingerprint } from '@/lib/estimateFile'
import { Clause, DocShell, QrCode, SignatureMark } from './DocShell'
import { verifyUrl } from '@/lib/verify'
import { payDetails } from '@/lib/payee'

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
  // Payment details: the company's, or the person this invoice is paid to directly
  const pay = payDetails(company, inv)
  const cardOn = inv.allow_card && pay?.card_payments_enabled !== false
  const etOn = inv.allow_etransfer && pay?.etransfer_enabled !== false && !!pay?.etransfer_email
  const chequeOn = pay?.cheque_enabled !== false
  const bankOn = !!pay?.bank_transfer_enabled && !!pay?.bank_account_number
  const co = company?.company_name || 'Arctiv'
  const canPay = !isEst && !paid && inv.balance > 0 && (cardOn || etOn || bankOn || chequeOn)

  return (
    <DocShell
      company={company}
      verifyUrl={verifyUrl('i', inv.id)}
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
      footerNote={company?.hst_number ? `HST # ${company.hst_number}` : inv.items.some((it) => it.room || it.code) ? `${inv.number} · end of document` : 'Page 1 of 1'}
    >
      {paid && !isEst && (
        <div className="absolute right-[0.75in] top-[30px] rotate-[-12deg] border-[3px] border-emerald-600/60 text-emerald-700/70 rounded-[10px] px-5 py-1 text-[26px] font-black tracking-[0.25em] pointer-events-none" aria-hidden>
          PAID
        </div>
      )}

      {/* parties */}
      <div className="grid grid-cols-3 gap-0 rounded-[10px] border border-ink-200 overflow-hidden">
        <Party label={isEst ? 'Prepared for' : 'Billed to'}>
          <div className="text-[12.5px] font-bold" style={{ color: NAVY }}>{b.name || '—'}</div>
          {b.contact && b.contact !== b.name && <div>Attn: {b.contact}</div>}
          {b.address && <div className="whitespace-pre-line">{b.address}</div>}
          {b.email && <div>{b.email}</div>}
          {b.phone && <div>{b.phone}</div>}
        </Party>
        <Party label="Service location" className="border-l border-ink-200">
          <div className="text-[12.5px] font-bold" style={{ color: NAVY }}>{project?.name || '—'}</div>
          {project?.loss_address && <div>{project.loss_address}</div>}
        </Party>
        <Party label="Insurance claim" className="border-l border-ink-200">
          {project?.insurer || project?.claim_number ? (
            <>
              <div className="text-[12.5px] font-bold" style={{ color: NAVY }}>{project?.insurer || '—'}</div>
              {project?.claim_number && <div>Claim # {project.claim_number}</div>}
            </>
          ) : (
            <div className="text-ink-400">Not an insurance claim</div>
          )}
        </Party>
      </div>

      {/* items */}
      {inv.items.some((it) => it.room || it.code) ? <RoomLines inv={inv} /> : (
      <table className="w-full mt-5 text-[12px] border-collapse">
        <thead>
          <tr style={{ borderBottom: `1.5px solid ${NAVY}` }}>
            <th className="text-left font-bold py-2 pr-2 w-[22px] text-[9px] uppercase tracking-[0.12em] text-ink-500">#</th>
            <th className="text-left font-bold py-2 px-2 text-[9px] uppercase tracking-[0.12em] text-ink-500">Description</th>
            <th className="text-right font-bold py-2 px-2 w-[82px] text-[9px] uppercase tracking-[0.12em] text-ink-500">Qty</th>
            <th className="text-right font-bold py-2 px-2 w-[88px] text-[9px] uppercase tracking-[0.12em] text-ink-500">Rate</th>
            <th className="text-right font-bold py-2 pl-2 w-[100px] text-[9px] uppercase tracking-[0.12em] text-ink-500">Amount</th>
          </tr>
        </thead>
        <tbody>
          {inv.items.map((it, i) => (
            <tr key={it.id} className="border-b border-ink-150 align-top">
              <td className="py-2.5 pr-2 text-ink-400 num text-[10px]">{String(i + 1).padStart(2, '0')}</td>
              <td className="py-2.5 px-2">
                <div className="font-semibold" style={{ color: NAVY }}>{it.description || '—'}</div>
                {it.details && <div className="text-[10.5px] text-ink-500 mt-0.5 whitespace-pre-line leading-[1.5]">{it.details}</div>}
                {it.taxable === false && <div className="text-[9px] text-ink-400 mt-0.5 uppercase tracking-wider">Tax exempt</div>}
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
      )}

      {/* totals + payment */}
      <div className="grid grid-cols-[1fr_2.55in] gap-7 mt-5">
        <div className="space-y-3.5 min-w-0">
          {!isEst && authorization?.number && (
            <div className="text-[10.5px] text-ink-600 leading-[1.5]">
              Work performed under signed work authorization <b style={{ color: NAVY }}>{authorization.number}</b>{authorization.signed_at ? `, signed ${fmtDate(authorization.signed_at)}` : ''}.
            </div>
          )}
          {schedule.length > 0 && (
            <div>
              <div className="doc-label">Payment schedule</div>
              <table className="w-full text-[10.5px] mt-1">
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
          {!isEst && !paid && (!!inv.payee?.name || cardOn || etOn || bankOn || chequeOn) && (
            <div>
              <div className="doc-label">How to pay</div>
              <div className="flex gap-3 mt-1">
                {payUrl && (
                  <div className="shrink-0 self-start rounded-[8px] border border-ink-200 p-1.5 bg-white">
                    <QrCode value={payUrl} size={70} />
                    <div className="text-[8px] text-center font-bold uppercase tracking-[0.12em] mt-0.5" style={{ color: COPPER }}>Scan to pay</div>
                  </div>
                )}
                <div className="space-y-1.5 text-[10.5px] text-ink-700 min-w-0">
                  {inv.payee?.name && <div className="font-semibold leading-[1.45]" style={{ color: NAVY }}>Pay this invoice directly to {inv.payee.name}, not to {co.replace(/\.$/, '')}.{inv.payee.note ? <span className="font-normal text-ink-600"> {inv.payee.note}</span> : null}</div>}
                  {payUrl && (cardOn || etOn || bankOn || chequeOn) && <PayRow icon={<Wallet className="w-3 h-3" />} title="Pay Now">Scan the code or use the Pay Now button, then choose {[cardOn && 'card', etOn && 'e-Transfer', bankOn && 'bank transfer', chequeOn && 'cheque'].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' or $1')}.</PayRow>}
                  {etOn && <PayRow icon={<Smartphone className="w-3 h-3" />} title="Interac e-Transfer">{pay?.etransfer_email} · put {inv.number || 'the invoice number'} in the message.</PayRow>}
                  {bankOn && <PayRow icon={<Landmark className="w-3 h-3" />} title="Bank transfer / wire">Choose bank transfer on the Pay Now page to see {inv.payee?.name ? `${inv.payee.name}'s` : 'our'} account details.</PayRow>}
                  {chequeOn && <PayRow icon={<Landmark className="w-3 h-3" />} title="Cheque">Payable to {(pay?.cheque_payable_to || co || '').trim().replace(/\.$/, '')}.</PayRow>}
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
              <p className="text-[10px] text-ink-500 whitespace-pre-line leading-[1.6]">{inv.terms}</p>
            </div>
          )}
        </div>

        <div>
          <div className="text-[12px] space-y-[7px]">
            <Row label={op ? 'Line item total' : 'Subtotal'} value={money(inv.subtotal)} />
            {inv.discount_total > 0 && <Row label={`Discount${inv.discount_type === 'percent' ? ` (${inv.discount_value}%)` : ''}`} value={`−${money(inv.discount_total)}`} />}
            {Number(inv.overhead_total) > 0 && <Row label={`Overhead (${Number(inv.overhead_pct)}%)`} value={money(inv.overhead_total)} />}
            {Number(inv.profit_total) > 0 && <Row label={`Profit (${Number(inv.profit_pct)}%)`} value={money(inv.profit_total)} />}
            <Row label={`HST (${Number(inv.tax_rate)}%)`} value={money(inv.tax_total)} />
          </div>
          <div className="mt-2.5 rounded-[8px] px-3 py-2.5 flex items-center justify-between text-white" style={{ background: NAVY }}>
            <span className="text-[10px] font-bold uppercase tracking-[0.14em]">Total (CAD)</span>
            <span className="text-[15px] font-extrabold num">{money(inv.total)}</span>
          </div>
          <div className="text-[11px] space-y-[6px] mt-2.5 px-0.5">
            {inv.holdback_total > 0 && <Row label={`Holdback retained (${Number(inv.holdback_pct)}%)`} value={`−${money(inv.holdback_total)}`} muted />}
            {!isEst && inv.amount_paid > 0 && <Row label="Payments received" value={`−${money(inv.amount_paid)}`} muted />}
            {isEst && deposit > 0 && <Row label={`Deposit on approval (${Number(inv.deposit_pct)}%)`} value={money(deposit)} muted />}
          </div>
          {!isEst && (
            <div className="mt-2.5 flex items-center justify-between border-t-2 pt-2" style={{ borderColor: paid ? '#047857' : COPPER }}>
              <span className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: paid ? '#047857' : COPPER }}>{paid ? 'Paid in full' : 'Balance due'}</span>
              <span className="text-[19px] font-extrabold num" style={{ color: paid ? '#047857' : COPPER }}>{money(paid ? 0 : inv.balance)}</span>
            </div>
          )}
          {payAction && !paid && <div className="mt-3 no-print">{payAction}</div>}
          {canPay && !payAction && payUrl && (
            <a href={payUrl} className="mt-3 flex items-center justify-center gap-2 h-9 rounded-[8px] text-white text-[12px] font-bold tracking-[0.1em]" style={{ background: COPPER }}>
              <Wallet className="w-3.5 h-3.5" /> PAY NOW
            </a>
          )}
          {!isEst && !paid && cardOn && (
            <div className="flex items-center justify-center gap-1 text-[9px] text-ink-400 mt-1.5">
              <Lock className="w-2.5 h-2.5" /> Secure card payments by Stripe
            </div>
          )}
        </div>
      </div>

      {isEst && (
        <div className="mt-6 grid grid-cols-[1.2fr_1fr] gap-6 items-stretch">
          <div className="rounded-[8px] border border-ink-200 bg-[#F8FAFC] px-3.5 pt-2.5 pb-2">
            <div className="text-[9.5px] font-extrabold uppercase tracking-[0.12em]" style={{ color: NAVY }}>Client approval</div>
            <p className="text-[10px] text-ink-500 mt-1 leading-[1.5]">By signing, I approve this estimate and authorize {co} to proceed with the work described, subject to the terms above.</p>
            <div className="h-[46px] border-b border-ink-400 flex items-end pb-1">
              {inv.acceptance_signature ? <SignatureMark sig={{ image: inv.acceptance_signature, name: inv.accepted_by ?? '' }} /> : acceptAction ?? null}
            </div>
            <div className="text-[9px] text-ink-500 mt-1">
              {inv.accepted_by ? `${inv.accepted_by} · ${inv.status === 'accepted' ? 'approved' : inv.status} ${fmtDate(inv.accepted_at, 'yyyy-MM-dd HH:mm')}` : 'Signature · Print name · Date'}
            </div>
          </div>
          <div className="text-[10px] text-ink-500 leading-[1.6] self-end">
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
      <div className="text-[8.5px] font-bold uppercase tracking-[0.16em] mb-1" style={{ color: COPPER }}>{label}</div>
      <div className="text-[10.5px] text-ink-600 leading-[1.6]">{children}</div>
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

const nf = (n: number) => Number(n).toLocaleString('en-CA', { maximumFractionDigits: 2 })

/** Room by room: each room's measurements, then its lines with code, activity, how the quantity was measured and the price split. */
export function RoomLines({ inv }: { inv: Invoice }) {
  const items = inv.items
  const [fp, setFp] = useState('')
  useEffect(() => { let on = true; fingerprint(inv).then((f) => on && setFp(f)).catch(() => {}); return () => { on = false } }, [inv])
  const groups: { room: string; lines: LineItem[] }[] = []
  for (const it of items) {
    const key = it.room || 'General'
    const g = groups.find((x) => x.room === key) ?? (groups.push({ room: key, lines: [] }), groups[groups.length - 1])
    g.lines.push(it)
  }
  const used = ACTIVITY.filter((a) => items.some((it) => it.activity === a.value))
  let n = 0
  return (
    <>
      <table className="w-full mt-5 text-[12px] border-collapse">
        <thead>
          <tr style={{ borderBottom: `1.5px solid ${NAVY}` }}>
            <th className="text-left font-bold py-2 pr-2 w-[22px] text-[9px] uppercase tracking-[0.12em] text-ink-500">#</th>
            <th className="text-left font-bold py-2 px-2 w-[86px] text-[9px] uppercase tracking-[0.12em] text-ink-500">Code</th>
            <th className="text-left font-bold py-2 px-2 text-[9px] uppercase tracking-[0.12em] text-ink-500">Description</th>
            <th className="text-right font-bold py-2 px-2 w-[82px] text-[9px] uppercase tracking-[0.12em] text-ink-500">Qty</th>
            <th className="text-right font-bold py-2 px-2 w-[74px] text-[9px] uppercase tracking-[0.12em] text-ink-500">Unit price</th>
            <th className="text-right font-bold py-2 pl-2 w-[92px] text-[9px] uppercase tracking-[0.12em] text-ink-500">Amount</th>
          </tr>
        </thead>
        {groups.map((g) => {
          const r = g.lines.find((l) => l.calc)?.calc?.room
          const sub = g.lines.reduce((a, l) => a + lineTotal(l), 0)
          return (
            <tbody key={g.room}>
              <tr className="break-after-avoid">
                <td colSpan={6} className="pt-3 pb-0">
                  <div className="flex items-baseline justify-between gap-3 rounded-[6px] px-2.5 py-1.5" style={{ background: '#F1F4F8' }}>
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-[0.1em]" style={{ color: NAVY }}>{g.room}</span>
                      {r && (
                        <span className="text-[10px] text-ink-500 ml-2 num">
                          {r.length_ft > 0 && r.width_ft > 0 ? `${nf(r.length_ft)} × ${nf(r.width_ft)} ft` : `${nf(r.floor_sf)} sf`}{r.height_ft ? `, ${nf(r.height_ft)} ft high` : ''}
                          {' · '}floor {nf(r.floor_sf)} sf · walls {nf(Math.max(0, r.wall_gross_sf - r.openings_sf))} sf · perimeter {nf(r.perimeter_lf)} lf
                          {r.doors || r.windows ? ` · ${r.doors} door${r.doors === 1 ? '' : 's'}, ${r.windows} window${r.windows === 1 ? '' : 's'}` : ''}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-semibold num whitespace-nowrap" style={{ color: NAVY }}>{money(sub)}</span>
                  </div>
                </td>
              </tr>
              {g.lines.map((it) => {
                n++
                const desc = it.calc ? (it.details ?? '').split('\n').filter((x) => x !== it.calc!.formula).join('\n') : it.details
                return (
                  <tr key={it.id} className="border-b border-ink-150 align-top">
                    <td className="py-2 pr-2 text-ink-400 num text-[10px]">{String(n).padStart(2, '0')}</td>
                    <td className="py-2 px-2 whitespace-nowrap">
                      {it.code && <span className="font-mono text-[10px] font-semibold tracking-tight" style={{ color: NAVY }}>{it.code}</span>}
                      {it.activity && <span title={activityLabel(it.activity)} className="ml-1 inline-flex items-center justify-center min-w-[15px] h-[15px] px-[3px] rounded-[4px] text-[10px] font-bold text-white align-[1px]" style={{ background: COPPER }}>{it.activity === '-' ? '−' : it.activity}</span>}
                    </td>
                    <td className="py-2 px-2">
                      <div className="font-semibold" style={{ color: NAVY }}>{it.description || '—'}</div>
                      {desc && <div className="text-[10.5px] text-ink-500 mt-0.5 whitespace-pre-line leading-[1.45]">{desc}</div>}
                      {it.calc && <div className="text-[10.5px] text-ink-600 mt-0.5 leading-[1.45] num">{it.calc.formula}</div>}
                      {(it.parts || it.xact_code) && (
                        <div className="text-[9.5px] text-ink-400 mt-0.5 num">
                          {it.parts && `${[['Material', it.parts.material], ['Labour', it.parts.labour], ['Equipment', it.parts.equipment]].filter(([, v]) => Number(v) > 0).map(([k, v]) => `${k} ${money(Number(v))}`).join(' · ')} per ${it.unit || 'unit'}`}
                          {it.parts && it.xact_code && ' · '}
                          {it.xact_code && `Insurer code ${it.xact_code}`}
                        </div>
                      )}
                      {it.taxable === false && <div className="text-[9px] text-ink-400 mt-0.5 uppercase tracking-wider">Tax exempt</div>}
                    </td>
                    <td className="py-2 px-2 text-right num text-ink-700 whitespace-nowrap">
                      {nf(Number(it.qty))}
                      {it.unit ? <span className="text-ink-400"> {it.unit}</span> : null}
                    </td>
                    <td className="py-2 px-2 text-right num text-ink-700">{money(it.rate)}</td>
                    <td className="py-2 pl-2 text-right num font-semibold" style={{ color: NAVY }}>{money(lineTotal(it))}</td>
                  </tr>
                )
              })}
            </tbody>
          )
        })}
      </table>
      <p className="mt-1.5 text-[9.5px] text-ink-400 leading-[1.5]">
        {used.length > 0 && <>Activity: {used.map((a) => `${a.value === '-' ? '−' : a.value} ${a.label.toLowerCase()}`).join(' · ')}. Doors (3 × 7 ft) and windows (3 × 5 ft) are taken off wall areas unless openings were measured. </>}
        {fp && <>Fingerprint <b className="font-mono text-ink-600 tracking-tight">{fp}</b>: scan the code at the top to check this copy matches the current version.</>}
      </p>
    </>
  )
}

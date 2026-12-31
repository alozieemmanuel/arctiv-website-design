import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { PdfButton } from '@/components/PdfButton'
import { pdfName } from '@/lib/pdf'
import { CreditCard, Lock, CheckCircle2, Copy, Landmark, FileSignature, XCircle, ShieldCheck, Loader2, Smartphone, Mail, Wallet } from 'lucide-react'
import { Button, Card, Modal, Select, Spinner } from '@/components/ui'
import { InvoiceDocument } from '@/components/docs/InvoiceDocument'
import { SignDialog } from '@/components/SignaturePad'
import { FitWidth } from '@/components/FitWidth'
import { PublicShell, PublicState } from './PublicShell'
import { EstimateReview } from './EstimateReview'
import { estimateXlsx, saveBlob } from '@/lib/estimateFile'
import { verifyUrl } from '@/lib/verify'
import { payDetails } from '@/lib/payee'
import { db } from '@/lib/db'
import { fmtDate, money } from '@/lib/format'
import { companyAddress } from '@/components/docs/DocShell'
import type { Invoice, PublicCompany } from '@/lib/types'

interface Data {
  invoice: Invoice
  company: PublicCompany
  project: { job_number?: string; name?: string; loss_address?: string; claim_number?: string; insurer?: string; xactimate_ref?: string } | null
  authorization?: { number?: string; signed_at?: string } | null
  payments: { amount: number; method: string; paid_at: string }[]
}

export function PayPage() {
  const { token } = useParams()
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<Data | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading')
  const [paying, setPaying] = useState(false)
  const [approve, setApprove] = useState(false)
  const [declining, setDeclining] = useState(false)
  const [method, setMethod] = useState<PayMethod | null>(null)
  const [shown, setShown] = useState<PayMethod | null>(null)
  const justPaid = params.get('paid') === '1'

  const load = useCallback(async () => {
    try {
      const d = await db.rpc<Data | null>('get_public_invoice', { p_token: token })
      if (!d) return setState('missing')
      setData(d)
      setState('ready')
      return d
    } catch {
      setState('missing')
    }
  }, [token])

  useEffect(() => {
    load()
  }, [load])

  // After Stripe redirects back, the webhook may take a few seconds to record the payment
  useEffect(() => {
    if (!justPaid) return
    let n = 0
    const t = setInterval(async () => {
      const d = await load()
      if (++n > 8 || d?.invoice.status === 'paid') clearInterval(t)
    }, 2500)
    return () => clearInterval(t)
  }, [justPaid, load])

  useEffect(() => {
    if (params.get('canceled')) {
      toast('Payment canceled', { description: 'No charge was made.' })
      setParams({}, { replace: true })
    }
  }, [params, setParams])

  if (state === 'loading') return <div className="min-h-screen flex items-center justify-center"><Spinner className="w-6 h-6" /></div>
  if (state === 'missing' || !data) return <PublicState title="Link not available" body="This document link is invalid or no longer active. Please contact Arctiv for a new link." />

  const { invoice: inv, company } = data
  // Payment details: the company's, or those of the person this invoice is paid to directly
  const pay = payDetails(company, inv)
  const isEst = inv.kind === 'estimate'
  const isVoid = inv.status === 'void'
  const paid = inv.status === 'paid'
  const cardOk = !isEst && !isVoid && !paid && inv.allow_card && pay.card_payments_enabled && inv.balance > 0
  const open = !isEst && !isVoid && !paid && inv.balance > 0
  const methods: { id: PayMethod; label: string; note: string; icon: ReactNode }[] = open
    ? [
        ...(cardOk ? [{ id: 'card' as const, label: 'Credit or debit card', note: 'Visa, Mastercard, Amex · secure checkout by Stripe', icon: <CreditCard className="w-4 h-4" /> }] : []),
        ...(inv.allow_etransfer && pay.etransfer_enabled && pay.etransfer_email ? [{ id: 'etransfer' as const, label: 'Interac e-Transfer', note: 'From your bank app', icon: <Smartphone className="w-4 h-4" /> }] : []),
        ...(pay.bank_transfer_enabled && pay.bank_account_number ? [{ id: 'bank' as const, label: 'Bank transfer / wire', note: 'Our account details appear when you continue', icon: <Landmark className="w-4 h-4" /> }] : []),
        ...(pay.cheque_enabled ? [{ id: 'cheque' as const, label: 'Cheque', note: `Payable to ${(pay.cheque_payable_to || pay.company_name || '').trim()}`, icon: <Mail className="w-4 h-4" /> }] : []),
      ]
    : []
  // Nothing is chosen until the client picks: no method is assumed
  const chosen = methods.find((m) => m.id === method)
  const deposit = isEst && inv.deposit_pct > 0 ? Math.round(inv.total * inv.deposit_pct) / 100 : 0
  const canRespond = isEst && ['draft', 'sent', 'viewed'].includes(inv.status)

  const payNow = async () => {
    setPaying(true)
    try {
      const r = await db.invoke<{ url: string }>('create-checkout', { token })
      location.href = r.url
    } catch (e) {
      toast.error((e as Error).message)
      setPaying(false)
    }
  }
  const respond = async (accept: boolean, name = '', signature = '') => {
    const d = await db.rpc<Data>('respond_to_estimate', { p_token: token, p_accept: accept, p_name: name, p_signature: signature })
    setData(d)
    db.invoke('public-notify', { token, kind: 'estimate' }).catch(() => {})
  }

  const goPay = () => {
    if (!chosen) return
    if (chosen.id === 'card') return payNow()
    setShown(chosen.id)
  }
  // A dropdown of the ways this invoice can be paid, then Pay now: card goes to Stripe, the others show their details.
  const chooser = methods.length ? (
    <div className="space-y-2">
      <label className="block">
        <span className="block text-[10.5px] font-semibold text-ink-600 mb-1">Choose how to pay</span>
        <Select aria-label="Payment method" value={chosen?.id ?? ''} onChange={(e) => setMethod(e.target.value as PayMethod)} className="h-10 text-[13px] bg-white">
          <option value="" disabled>Select a payment method</option>
          {methods.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </Select>
      </label>
      <button onClick={goPay} disabled={paying || !chosen} className="w-full flex items-center justify-center gap-2 h-10 rounded-[8px] bg-navy-900 hover:bg-navy-800 text-white text-[12px] font-bold tracking-[0.08em] transition shadow-[0_6px_16px_-6px_rgba(11,31,58,.5)] disabled:opacity-50 disabled:cursor-not-allowed">
        {paying ? <Loader2 className="w-4 h-4 animate-spin" /> : chosen?.icon ?? <Wallet className="w-4 h-4" />} PAY NOW · {money(inv.balance)}
      </button>
      {chosen?.id === 'card' && <p className="flex items-center justify-center gap-1.5 text-2xs text-ink-400"><Lock className="w-3 h-3" />Secure checkout by Stripe</p>}
    </div>
  ) : undefined

  const acceptAction = canRespond ? (
    <button onClick={() => setApprove(true)} className="no-print mb-1 inline-flex items-center gap-1.5 h-7 px-3 rounded-md bg-copper-500 text-white text-[11px] font-semibold hover:bg-copper-600">✍ Click to approve & sign</button>
  ) : undefined

  return (
    <PublicShell company={company}>
      {justPaid && (
        <div className="no-print mb-5 flex items-center gap-3 rounded-xl bg-emerald-50 ring-1 ring-emerald-200 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <div><b>Thank you, your payment was received.</b> {paid ? 'This invoice is now paid in full.' : 'Your receipt will arrive by email shortly.'}</div>
        </div>
      )}
      {isVoid && <div className="no-print mb-5 rounded-xl bg-ink-100 px-4 py-3 text-sm text-ink-700">This {isEst ? 'estimate' : 'invoice'} has been voided and is no longer payable.</div>}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 items-start">
        <div className="print-area">
          <FitWidth>
            <InvoiceDocument invoice={inv} company={company} project={data.project} authorization={data.authorization} payAction={chooser} acceptAction={acceptAction} />
          </FitWidth>
          {isEst && inv.items.some((it) => it.room || it.code) && (
            <EstimateReview inv={inv} token={token!} open={canRespond} onExcel={async () => saveBlob(await estimateXlsx(inv, company, verifyUrl('i', inv.id)), `${inv.number} ${company.company_name || 'Arctiv'}.xlsx`)} />
          )}
        </div>

        <aside className="no-print space-y-4 order-first lg:order-none lg:sticky lg:top-6">
          <Card className="p-5">
            {isEst ? (
              <>
                <p className="text-xs text-ink-500">Estimate {inv.number}</p>
                <p className="h-display text-[26px] font-bold num text-ink-900 mt-0.5">{money(inv.total)}</p>
                <p className="text-xs text-ink-500">Valid until {fmtDate(inv.due_date)}</p>
                {deposit > 0 && <p className="text-xs text-copper-700 bg-copper-50 rounded-lg px-2.5 py-1.5 mt-3">A {inv.deposit_pct}% deposit ({money(deposit)}) is requested on approval.</p>}
                {canRespond ? (
                  <div className="mt-4 space-y-2">
                    <Button variant="accent" size="md" className="w-full h-10" icon={<FileSignature className="w-4 h-4" />} onClick={() => setApprove(true)}>Approve & sign</Button>
                    <Button variant="ghost" className="w-full" loading={declining} onClick={async () => { setDeclining(true); try { await respond(false) } finally { setDeclining(false) } }}>Decline</Button>
                  </div>
                ) : inv.status === 'accepted' || inv.status === 'converted' ? (
                  <p className="mt-4 flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="w-4 h-4" />Approved by {inv.accepted_by}</p>
                ) : inv.status === 'declined' ? (
                  <p className="mt-4 flex items-center gap-2 text-sm text-ink-600"><XCircle className="w-4 h-4" />Declined. Contact us if you have questions.</p>
                ) : null}
              </>
            ) : (
              <>
                <p className="text-xs text-ink-500">{paid ? 'Paid in full' : `Amount due${inv.due_date ? ` by ${fmtDate(inv.due_date)}` : ''}`}</p>
                <p className={`h-display text-[28px] font-bold num mt-0.5 ${paid ? 'text-emerald-600' : 'text-ink-900'}`}>{money(paid ? inv.total - inv.holdback_total : inv.balance)}</p>
                <p className="text-xs text-ink-500">Invoice {inv.number}</p>
                {inv.payee?.name && !paid && <p className="mt-3 text-xs text-navy-900 bg-ink-50 rounded-lg px-2.5 py-2 leading-relaxed"><b>This invoice is paid directly to {inv.payee.name}</b>, not to {(company.company_name || 'Arctiv').replace(/\.$/, '')}.{inv.payee.note ? ` ${inv.payee.note}` : ''}</p>}
                {chooser && <div className="mt-4">{chooser}</div>}
                {paid && <p className="mt-4 flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="w-4 h-4" />Thank you for your payment!</p>}
              </>
            )}
            <PdfButton variant="secondary" className="w-full mt-3" filename={pdfName(company.company_name, inv.number)} />
          </Card>

          {data.payments.length > 0 && (
            <Card className="p-5">
              <p className="text-sm font-semibold mb-2">Payment history</p>
              {data.payments.map((p, i) => (
                <div key={i} className="flex justify-between py-1.5 text-xs border-t border-ink-100 first:border-0"><span className="text-ink-600">{fmtDate(p.paid_at)}</span><span className="num font-semibold text-emerald-700">{money(p.amount)}</span></div>
              ))}
            </Card>
          )}
          <p className="flex items-center justify-center gap-1.5 text-2xs text-ink-400"><ShieldCheck className="w-3 h-3" />Questions? Call {company.phone} or reply to our email.</p>
        </aside>
      </div>

      <Modal open={!!shown} onClose={() => setShown(null)} width="max-w-md"
        title={shown === 'bank' ? 'Wire transfer details' : shown === 'etransfer' ? 'Pay by Interac e-Transfer' : 'Pay by cheque'}
        subtitle={`Invoice ${inv.number} · ${money(inv.balance)} due`}>
            {open && shown === 'etransfer' && (
              <div>
                {pay.etransfer_instructions && <p className="text-xs text-ink-500 mt-1.5 leading-relaxed">{pay.etransfer_instructions}</p>}
                <div className="space-y-1.5">
                  <CopyRow label="Send to" value={pay.etransfer_email ?? ''} />
                  <CopyRow label="Amount" value={inv.balance.toFixed(2)} display={money(inv.balance)} />
                  <CopyRow label="Message" value={inv.number} />
                </div>
              </div>
            )}

            {open && shown === 'bank' && (
              <div>
                <div className="space-y-1.5">
                  {([
                    ['Account name', pay.bank_account_name],
                    // The company's address belongs to the company's account only, not to a person paid directly
                    ['Address', !inv.payee && company.address_line ? companyAddress(company) : ''],
                    ['Bank name', pay.bank_name],
                    ...(inv.payee ? [['Institution number', pay.bank_institution_number] as const] : []),
                    [inv.payee ? 'Transit and account' : 'Account number', [pay.bank_transit_number, pay.bank_account_number].filter(Boolean).join(' ')],
                    ['Branch address', pay.bank_address],
                    ['Branch phone', pay.bank_branch_phone],
                    ['SWIFT BIC', pay.bank_swift],
                  ] as const).filter(([, v]) => v).map(([k, v]) => <CopyRow key={k} label={k} value={v ?? ''} />)}
                  <CopyRow label="Amount" value={inv.balance.toFixed(2)} display={money(inv.balance)} />
                  <CopyRow label="Reference" value={inv.number} />
                </div>
                <p className="text-2xs text-ink-500 mt-2.5 leading-relaxed">Please put {inv.number} in the payment reference so we can match your payment.</p>
              </div>
            )}

            {open && shown === 'cheque' && (
              <div>
                <div className="space-y-1.5">
                  <CopyRow label="Payable to" value={(pay.cheque_payable_to || pay.company_name || '').trim()} />
                  {company.address_line && <CopyRow label="Mail to" value={companyAddress(company)} />}
                  <CopyRow label="Amount" value={inv.balance.toFixed(2)} display={money(inv.balance)} />
                  <CopyRow label="Memo" value={inv.number} />
                </div>
              </div>
            )}
      </Modal>

      <SignDialog
        open={approve}
        onClose={() => setApprove(false)}
        heading={`Approve estimate ${inv.number} · ${money(inv.total)}`}
        defaultName={inv.bill_to?.contact || inv.bill_to?.name || ''}
        submitLabel="Approve estimate"
        consentText={`I approve this estimate and authorize ${company.company_name} to proceed with the work described. I agree that my electronic signature is the legal equivalent of my handwritten signature.`}
        onSubmit={async (r) => {
          try {
            await respond(true, r.name, r.image)
            setApprove(false)
            toast.success('Estimate approved. Thank you!')
          } catch (e) {
            toast.error((e as Error).message)
          }
        }}
      />
    </PublicShell>
  )
}

type PayMethod = 'card' | 'etransfer' | 'bank' | 'cheque'

function CopyRow({ label, value, display }: { label: string; value: string; display?: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-ink-50 border border-ink-150 px-2.5 py-1.5">
      <span className="text-2xs text-ink-500 w-24 shrink-0">{label}</span>
      <span className="text-xs font-medium text-ink-900 break-words min-w-0 flex-1">{display ?? value}</span>
      <button onClick={() => { navigator.clipboard.writeText(value); toast.success('Copied') }} className="text-ink-400 hover:text-copper-600"><Copy className="w-3.5 h-3.5" /></button>
    </div>
  )
}

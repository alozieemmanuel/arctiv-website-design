import { useCallback, useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { PdfButton } from '@/components/PdfButton'
import { pdfName } from '@/lib/pdf'
import { CreditCard, Lock, CheckCircle2, Copy, Landmark, FileSignature, XCircle, ShieldCheck, Loader2 } from 'lucide-react'
import { Button, Card, Spinner } from '@/components/ui'
import { InvoiceDocument } from '@/components/docs/InvoiceDocument'
import { SignDialog } from '@/components/SignaturePad'
import { FitWidth } from '@/components/FitWidth'
import { PublicShell, PublicState } from './PublicShell'
import { db } from '@/lib/db'
import { fmtDate, money } from '@/lib/format'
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
  const isEst = inv.kind === 'estimate'
  const isVoid = inv.status === 'void'
  const paid = inv.status === 'paid'
  const cardOk = !isEst && !isVoid && !paid && inv.allow_card && company.card_payments_enabled && inv.balance > 0
  const deposit = isEst && inv.deposit_pct > 0 ? Math.round(inv.total * inv.deposit_pct) / 100 : 0
  const canRespond = isEst && ['sent', 'viewed'].includes(inv.status)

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

  const payButton = cardOk ? (
    <button onClick={payNow} disabled={paying} className="w-full flex items-center justify-center gap-2 h-10 rounded-[8px] bg-navy-900 hover:bg-navy-800 text-white text-[12px] font-bold tracking-[0.08em] transition shadow-[0_6px_16px_-6px_rgba(11,31,58,.5)] disabled:opacity-70">
      {paying ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />} PAY NOW · {money(inv.balance)}
    </button>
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
            <InvoiceDocument invoice={inv} company={company} project={data.project} authorization={data.authorization} payAction={payButton} acceptAction={acceptAction} />
          </FitWidth>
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
                {cardOk && (
                  <div className="mt-4">
                    {payButton}
                    <p className="flex items-center justify-center gap-1.5 text-2xs text-ink-400 mt-2"><Lock className="w-3 h-3" />Secure checkout by Stripe · Visa, Mastercard, Amex</p>
                  </div>
                )}
                {paid && <p className="mt-4 flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="w-4 h-4" />Thank you for your payment!</p>}
              </>
            )}
            <PdfButton variant="secondary" className="w-full mt-3" filename={pdfName(company.company_name, inv.number)} />
          </Card>

          {!isEst && !paid && !isVoid && inv.allow_etransfer && company.etransfer_enabled && (
            <Card className="p-5">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink-900"><Landmark className="w-4 h-4 text-copper-500" />Pay by Interac e-Transfer</p>
              <p className="text-xs text-ink-500 mt-1.5 leading-relaxed">{company.etransfer_instructions}</p>
              <div className="mt-3 space-y-1.5">
                <CopyRow label="Send to" value={company.etransfer_email ?? ''} />
                <CopyRow label="Amount" value={inv.balance.toFixed(2)} display={money(inv.balance)} />
                <CopyRow label="Message" value={inv.number} />
              </div>
            </Card>
          )}

          {!isEst && !paid && !isVoid && company.bank_transfer_enabled && company.bank_account_number && (
            <Card className="p-5">
              <p className="flex items-center gap-2 text-sm font-semibold text-ink-900"><Landmark className="w-4 h-4 text-copper-500" />Pay by bank transfer / wire</p>
              <p className="text-xs text-ink-500 mt-1.5 leading-relaxed">{company.bank_instructions || `Send a bank transfer or wire and put ${inv.number} in the payment reference.`}</p>
              <div className="mt-3 space-y-1.5">
                <CopyRow label="Name" value={company.bank_account_name ?? ''} />
                {company.bank_name && <CopyRow label="Bank" value={company.bank_name} />}
                <CopyRow label="Institution" value={company.bank_institution_number ?? ''} />
                <CopyRow label="Transit" value={company.bank_transit_number ?? ''} />
                <CopyRow label="Account" value={company.bank_account_number ?? ''} />
                {company.bank_swift && <CopyRow label="SWIFT" value={company.bank_swift} />}
                {company.bank_address && <CopyRow label="Bank address" value={company.bank_address} />}
                <CopyRow label="Amount" value={inv.balance.toFixed(2)} display={money(inv.balance)} />
                <CopyRow label="Reference" value={inv.number} />
              </div>
            </Card>
          )}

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

function CopyRow({ label, value, display }: { label: string; value: string; display?: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-ink-50 border border-ink-150 px-2.5 py-1.5">
      <span className="text-2xs text-ink-500 w-20 shrink-0">{label}</span>
      <span className="text-xs font-medium text-ink-900 truncate flex-1">{display ?? value}</span>
      <button onClick={() => { navigator.clipboard.writeText(value); toast.success('Copied') }} className="text-ink-400 hover:text-copper-600"><Copy className="w-3.5 h-3.5" /></button>
    </div>
  )
}

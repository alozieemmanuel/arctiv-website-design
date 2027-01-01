import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { PdfButton } from '@/components/PdfButton'
import { FitWidth } from '@/components/FitWidth'
import { pdfName } from '@/lib/pdf'
import { FileSpreadsheet, ArrowLeft, Send, Link2, Pencil, MoreHorizontal, Copy, Ban, Trash2, BellRing, Wallet, ArrowRightLeft, ExternalLink, CreditCard, CheckCircle2, Eye } from 'lucide-react'
import { Button, Card, Dropdown, Empty, MenuItem } from '@/components/ui'
import { StatusBadge } from '@/components/StatusBadge'
import { Confirm, PaymentDialog, SendDialog } from '@/components/dialogs'
import { InvoiceDocument } from '@/components/docs/InvoiceDocument'
import { db, logActivity } from '@/lib/db'
import { invalidate, useCompany, useTable } from '@/lib/store'
import { ago, daysOverdue, fmtDate, invoiceDisplayStatus, money, PAYMENT_METHODS } from '@/lib/format'
import { cn } from '@/lib/cn'
import { appUrl } from '@/lib/supabase'
import { ProgressBilling } from '@/components/ProgressBilling'
import { EstimateChanges } from '@/components/EstimateChanges'
import { estimateXlsx, saveBlob } from '@/lib/estimateFile'
import { ArctivFileButton } from '@/components/ArctivFile'
import { verifyUrl } from '@/lib/verify'
import { STAGE_LABEL } from '@/lib/billing'

export const publicUrl = (path: string) => appUrl(path)

export function InvoiceView() {
  const { id } = useParams()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const { company } = useCompany()
  const { data: invoices, loading } = useTable('invoices')
  const { data: payments } = useTable('payments')
  const { data: projects } = useTable('projects')
  const { data: activity } = useTable('activity')
  const { data: documents } = useTable('documents')
  const inv = invoices.find((i) => i.id === id)
  const [send, setSend] = useState<null | 'invoice' | 'reminder'>(null)
  const [pay, setPay] = useState(false)
  const [confirm, setConfirm] = useState<null | 'void' | 'delete'>(null)

  useEffect(() => {
    if (params.get('send') && inv) {
      setSend('invoice')
      setParams({}, { replace: true })
    }
  }, [params, inv, setParams])

  if (!inv) return loading ? null : <Empty title="Not found" description="This invoice may have been deleted." />
  const isEst = inv.kind === 'estimate'
  const label = isEst ? 'Estimate' : 'Invoice'
  const status = invoiceDisplayStatus(inv)
  const project = projects.find((p) => p.id === inv.project_id)
  const pays = payments.filter((p) => p.invoice_id === inv.id)
  const events = activity.filter((a) => a.entity_id === inv.id)
  const link = publicUrl(`/pay/${inv.public_token}`)
  const canSend = inv.status !== 'void'
  const wa = documents.filter((d) => inv.project_id && d.project_id === inv.project_id && d.kind === 'work_authorization' && d.status === 'signed').sort((a, b) => String(b.signed_at).localeCompare(String(a.signed_at)))[0]
  const hasSchedule = isEst && (inv.payment_schedule ?? []).some((s) => Number(s.pct) > 0)
  const srcEst = inv.source_estimate_id ? invoices.find((i) => i.id === inv.source_estimate_id) : undefined

  const copyLink = async () => {
    await navigator.clipboard.writeText(link)
    toast.success('Client link copied', { description: inv.status === 'draft' ? 'Still a draft, so opening it is not recorded as a client view. Use Mark as sent once the client has it.' : undefined })
  }
  /** For documents shared outside the hub (PDF, WhatsApp, own email): from now on, the client's first view is recorded. */
  const markSent = async () => {
    await db.update('invoices', inv.id, { status: 'sent', sent_at: new Date().toISOString() })
    invalidate('invoices')
    toast.success(`${label} marked as sent`, { description: 'The client’s first view will now be recorded.' })
  }
  const duplicate = async () => {
    const { id: _i, number: _n, public_token: _p, created_at: _c, sent_at: _s, viewed_at: _v, paid_at: _pa, accepted_at: _a, accepted_by: _ab, acceptance_signature: _as, ...rest } = inv
    const row = await db.insert('invoices', { ...rest, status: 'draft', amount_paid: 0, billing_stage: null, stage_pct: null, source_estimate_id: null, issue_date: new Date().toISOString().slice(0, 10) })
    invalidate('invoices')
    toast.success(`Duplicated as ${row.number}`)
    nav(`/invoices/${row.id}/edit`)
  }

  return (
    <>
      <div className="no-print flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <Link to={isEst ? '/estimates' : '/invoices'} className="inline-flex items-center gap-1 text-xs text-ink-500 hover:text-ink-800 mb-2"><ArrowLeft className="w-3 h-3" /> {isEst ? 'Estimates' : 'Invoices'}</Link>
          <h1 className="h-display text-[19px] font-bold text-ink-900 flex items-center gap-2.5">{label} {inv.number} <StatusBadge status={status} /></h1>
          <p className="text-sm text-ink-500 mt-1">{inv.bill_to?.name}{project ? ` · ${project.job_number}` : ''}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PdfButton filename={pdfName(inv.number, inv.bill_to?.name)}>PDF</PdfButton>
          {isEst && <ArctivFileButton inv={inv} />}
          {isEst && inv.items.some((it) => it.room || it.code) && <Button icon={<FileSpreadsheet className="w-3.5 h-3.5" />} onClick={async () => saveBlob(await estimateXlsx(inv, company, verifyUrl('i', inv.id)), `${inv.number} ${inv.bill_to?.name ?? ''}.xlsx`.replace(' .', '.'))}>Excel</Button>}
          <Button icon={<Pencil className="w-3.5 h-3.5" />} onClick={() => nav(`/invoices/${inv.id}/edit`)} disabled={inv.status === 'void'}>Edit</Button>
          <div className="sm:order-last">
            <Dropdown className="max-sm:-right-20" trigger={<Button variant="secondary" className="px-2"><MoreHorizontal className="w-4 h-4" /></Button>}>
              {inv.status === 'draft' && <MenuItem icon={<CheckCircle2 className="w-4 h-4" />} onClick={markSent}>Mark as sent</MenuItem>}
            <MenuItem icon={<Link2 className="w-4 h-4" />} onClick={copyLink}>Copy client link</MenuItem>
              <MenuItem icon={<ExternalLink className="w-4 h-4" />} onClick={() => window.open(link, '_blank')}>Open client view</MenuItem>
              {!isEst && inv.balance > 0 && inv.sent_at && <MenuItem icon={<BellRing className="w-4 h-4" />} onClick={() => setSend('reminder')}>Send reminder</MenuItem>}
              <MenuItem icon={<Copy className="w-4 h-4" />} onClick={duplicate}>Duplicate</MenuItem>
              {inv.status !== 'void' && <MenuItem icon={<Ban className="w-4 h-4" />} onClick={() => setConfirm('void')}>Void</MenuItem>}
              <MenuItem icon={<Trash2 className="w-4 h-4" />} danger onClick={() => setConfirm('delete')}>Delete</MenuItem>
            </Dropdown>
          </div>
          <div className="basis-full h-0 sm:hidden" aria-hidden />
          {isEst && ['accepted', 'sent', 'viewed'].includes(inv.status) && (
            <Button className="max-sm:flex-1" variant={hasSchedule ? 'secondary' : 'primary'} icon={<ArrowRightLeft className="w-3.5 h-3.5" />} onClick={() => nav(`/invoices/new?from=${inv.id}`)}>{hasSchedule ? 'Bill in full' : 'Convert to invoice'}</Button>
          )}
          {!isEst && inv.balance > 0 && inv.status !== 'void' && <Button className="max-sm:flex-1" variant="primary" icon={<Wallet className="w-3.5 h-3.5" />} onClick={() => setPay(true)}>Record payment</Button>}
          {canSend && <Button className="max-sm:flex-1" variant="accent" icon={<Send className="w-3.5 h-3.5" />} onClick={() => setSend('invoice')}>{inv.sent_at ? 'Resend' : 'Send'}</Button>}

        </div>
      </div>

      <div className="grid grid-cols-1 2xl:grid-cols-[auto_340px] xl:grid-cols-[1fr_320px] gap-5 items-start">
        <div className="print-area bg-ink-50 border border-ink-150 rounded-2xl p-2.5 sm:p-6 overflow-x-auto flex justify-center">
          <FitWidth>
            <InvoiceDocument invoice={inv} company={company} project={project} payUrl={link} authorization={wa ? { number: wa.number, signed_at: wa.signed_at } : null} />
          </FitWidth>
        </div>

        <div className="no-print space-y-4 xl:sticky xl:top-[72px]">
          <Card className="p-4">
            {isEst ? (
              <>
                <p className="text-xs text-ink-500">Estimate total</p>
                <p className="h-display text-[24px] font-bold num mt-0.5">{money(inv.total)}</p>
                {inv.status === 'accepted' && <p className="mt-2 text-xs text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" />Approved by {inv.accepted_by} · {fmtDate(inv.accepted_at)}</p>}
                {inv.status === 'declined' && <p className="mt-2 text-xs text-red-600">Declined {fmtDate(inv.accepted_at)}</p>}
              </>
            ) : (
              <>
                <p className="text-xs text-ink-500">{inv.status === 'paid' ? 'Paid in full' : 'Balance due'}</p>
                <p className={cn('h-display text-[24px] font-bold num mt-0.5', status === 'overdue' ? 'text-red-600' : inv.status === 'paid' ? 'text-emerald-600' : 'text-ink-900')}>{money(inv.status === 'paid' ? inv.total : inv.balance)}</p>
                <div className="h-1.5 bg-ink-100 rounded-full overflow-hidden mt-3">
                  <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${Math.min(100, (inv.amount_paid / Math.max(inv.total - inv.holdback_total, 0.01)) * 100)}%` }} />
                </div>
                <div className="flex justify-between text-2xs text-ink-500 mt-1.5"><span>{money(inv.amount_paid)} paid</span><span>of {money(inv.total - inv.holdback_total)}</span></div>
                {status === 'overdue' && <p className="mt-3 text-xs text-red-600 bg-red-50 rounded-lg px-2.5 py-1.5">{daysOverdue(inv)} days overdue · due {fmtDate(inv.due_date)}</p>}
              </>
            )}
            <div className="h-px bg-ink-100 my-3" />
            <Timeline
              items={[
                { label: 'Created', at: inv.created_at, done: true },
                { label: 'Sent', at: inv.sent_at, done: !!inv.sent_at, icon: <Send className="w-3 h-3" /> },
                { label: 'Viewed by client', at: inv.viewed_at, done: !!inv.viewed_at, icon: <Eye className="w-3 h-3" /> },
                isEst ? { label: inv.status === 'declined' ? 'Declined' : 'Approved', at: inv.accepted_at, done: !!inv.accepted_at } : { label: 'Paid', at: inv.paid_at, done: !!inv.paid_at, icon: <CreditCard className="w-3 h-3" /> },
              ]}
            />
          </Card>

          {isEst && <EstimateChanges estimate={inv} />}
          {hasSchedule && <ProgressBilling estimate={inv} invoices={invoices} />}
          {!isEst && inv.billing_stage && srcEst && (
            <Card className="p-4">
              <p className="text-xs text-ink-500">{STAGE_LABEL[inv.billing_stage]} · {inv.stage_pct}% of approved estimate</p>
              <Link to={`/invoices/${srcEst.id}`} className="text-sm font-semibold text-copper-600 hover:underline">{srcEst.number} · {money(srcEst.total)}</Link>
            </Card>
          )}
          {!isEst && (
            <Card className="p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold">Payments</h3>
                {inv.balance > 0 && inv.status !== 'void' && <button className="text-xs font-medium text-copper-600 hover:text-copper-700" onClick={() => setPay(true)}>+ Record</button>}
              </div>
              {pays.length === 0 && <p className="text-xs text-ink-400 py-1">No payments yet.</p>}
              {pays.map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2 border-t border-ink-100 first:border-0 group">
                  <div>
                    <p className="text-sm font-medium num">{money(p.amount)}</p>
                    <p className="text-2xs text-ink-500">{PAYMENT_METHODS[p.method]} · {fmtDate(p.paid_at)}{p.reference ? ` · ${p.reference}` : ''}</p>
                  </div>
                  <button className="opacity-0 group-hover:opacity-100 text-ink-400 hover:text-red-600" title="Delete payment" onClick={async () => { await db.remove('payments', p.id); invalidate('payments', 'invoices'); toast.success('Payment removed') }}><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </Card>
          )}

          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-2">Client link</h3>
            <div className="flex items-center gap-1.5">
              <input readOnly value={link} className="input text-xs text-ink-500 h-7" onFocus={(e) => e.target.select()} />
              <Button size="xs" onClick={copyLink}><Copy className="w-3 h-3" /></Button>
            </div>
            <p className="text-2xs text-ink-400 mt-1.5">{isEst ? 'Clients can review and approve with an e-signature.' : 'Clients can view, download and pay online.'}</p>
          </Card>

          {events.length > 0 && (
            <Card className="p-4">
              <h3 className="text-sm font-semibold mb-2">History</h3>
              {events.slice(0, 8).map((a) => (
                <div key={a.id} className="py-1.5"><p className="text-xs text-ink-700">{a.message}</p><p className="text-2xs text-ink-400">{ago(a.created_at)}</p></div>
              ))}
            </Card>
          )}
        </div>
      </div>

      <SendDialog
        open={!!send}
        onClose={() => setSend(null)}
        type={send ?? 'invoice'}
        id={inv.id}
        defaultTo={inv.bill_to?.email}
        title={send === 'reminder' ? `Send reminder for ${inv.number}` : `Send ${label.toLowerCase()} ${inv.number}`}
        description={send === 'reminder' ? `Balance ${money(inv.balance)}` : `${money(inv.total)} to ${inv.bill_to?.name}`}
      />
      <PaymentDialog open={pay} onClose={() => setPay(false)} invoice={inv} />
      <Confirm
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm === 'void' ? `Void ${inv.number}?` : `Delete ${inv.number}?`}
        message={confirm === 'void' ? 'The client link will show the document as void and payments will be disabled.' : 'This permanently deletes the document and its payments.'}
        confirmLabel={confirm === 'void' ? 'Void' : 'Delete'}
        onConfirm={async () => {
          if (confirm === 'void') {
            await db.update('invoices', inv.id, { status: 'void' })
            await logActivity(inv.kind, inv.id, 'void', `${label} ${inv.number} voided`)
            invalidate('invoices', 'activity')
          } else {
            await db.remove('invoices', inv.id)
            invalidate('invoices', 'payments')
            nav(isEst ? '/estimates' : '/invoices')
          }
        }}
      />
    </>
  )
}

export function Timeline({ items }: { items: { label: string; at?: string | null; done: boolean; icon?: React.ReactNode }[] }) {
  return (
    <ol className="space-y-2">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-2.5">
          <span className={cn('w-5 h-5 rounded-full flex items-center justify-center text-white shrink-0', it.done ? 'bg-copper-500' : 'bg-ink-150')}>
            {it.done ? <svg viewBox="0 0 12 12" className="w-2.5 h-2.5"><path d="M2.5 6.2 5 8.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg> : null}
          </span>
          <span className={cn('text-xs flex-1', it.done ? 'text-ink-800 font-medium' : 'text-ink-400')}>{it.label}</span>
          {it.at && <span className="text-2xs text-ink-400">{fmtDate(it.at, 'MMM d, h:mm a')}</span>}
        </li>
      ))}
    </ol>
  )
}

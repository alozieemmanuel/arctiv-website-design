import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, Plus, Trash2, Copy, Eye, Send, Save, GripVertical, UserPlus, ChevronDown, ChevronUp, ClipboardPaste, AlertTriangle, RotateCcw } from 'lucide-react'
import { AmountInput, Button, Card, Checkbox, ComboInput, Field, IconButton, Input, Modal, PhoneInput, Select, Switch, Textarea } from '@/components/ui'
import { ClientDialog } from '@/components/dialogs'
import { InvoiceDocument } from '@/components/docs/InvoiceDocument'
import { db, logActivity } from '@/lib/db'
import { invalidate, useCompany, useTable } from '@/lib/store'
import { blankItem, computeTotals, lineTotal, uid } from '@/lib/calc'
import { UNITS, addDays, money, today } from '@/lib/format'
import type { BillingStage, Client, Invoice, InvoicePayee, LineItem, ScheduleStage } from '@/lib/types'
import { STAGE_LABEL, payerFor, payerLabel, policySchedule, preTax, requiredDepositPct, scheduleTotal } from '@/lib/billing'
import { cn } from '@/lib/cn'
import { DRAFT_KEY } from '@/lib/measure'

type Draft = Omit<Invoice, 'id' | 'created_at' | 'public_token'> & { id?: string }

type Preset = { description: string; unit?: string; rate: number; details?: string }
const PRESETS: Preset[] = [
  { description: 'Emergency response & site assessment', rate: 495 },
  { description: 'Water extraction', unit: 'hrs', rate: 145 },
  { description: 'Structural drying — equipment', unit: 'days', rate: 85 },
  { description: 'Antimicrobial application', unit: 'sq ft', rate: 0.75 },
  { description: 'Mould remediation', unit: 'sq ft', rate: 9.5 },
  { description: 'Contents pack-out', unit: 'hrs', rate: 75 },
  { description: 'Debris removal & disposal', unit: 'loads', rate: 650 },
  { description: 'General labour', unit: 'hrs', rate: 75 },
  { description: 'Drywall supply & install', unit: 'sq ft', rate: 6.25 },
  { description: 'Painting', unit: 'sq ft', rate: 3.5 },
]

export function InvoiceEditor({ kind: routeKind }: { kind?: 'invoice' | 'estimate' }) {
  const { id } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const { company } = useCompany()
  const { data: clients, loading: loadingClients } = useTable('clients')
  const { data: projects, loading: loadingProjects } = useTable('projects')
  const { data: invoices, loading: loadingInvoices } = useTable('invoices')
  const { data: priceItems } = useTable('price_items')
  // The company price book when it has prices, otherwise a few common services
  const book = priceItems.filter((p) => p.active && Number(p.rate) > 0).sort((a, b) => a.name.localeCompare(b.name))
  const presets: Preset[] = book.length ? book.map((p) => ({ description: p.name, unit: p.unit, rate: Number(p.rate), details: p.description ?? undefined })) : PRESETS
  const existing = id ? invoices.find((i) => i.id === id) : undefined
  const fromEstimate = params.get('from') ? invoices.find((i) => i.id === params.get('from')) : undefined
  const kind: 'invoice' | 'estimate' = existing?.kind ?? routeKind ?? 'invoice'
  const isEst = kind === 'estimate'

  const [f, setF] = useState<Draft | null>(null)
  const [busy, setBusy] = useState<'save' | 'send' | null>(null)
  const [preview, setPreview] = useState(false)
  const [newClient, setNewClient] = useState(false)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [showErr, setShowErr] = useState(false)
  const [pasting, setPasting] = useState(false)
  // A new estimate follows the company's payment policy until someone edits the schedule
  const [autoSchedule, setAutoSchedule] = useState(!id)
  const stage = params.get('stage') as BillingStage | null
  const stagePct = Number(params.get('pct')) || 0

  // initialise once data is ready
  useEffect(() => {
    if (f || !company) return
    // Wait for the lists, so a converted estimate or a preselected client fills in the bill-to
    if (loadingClients || loadingProjects || loadingInvoices) return
    if (id && !existing) return
    if (existing) return setF({ ...existing, items: existing.items.map((i) => ({ ...i, id: i.id || uid() })) })
    const projectId = params.get('project') ?? fromEstimate?.project_id ?? null
    const project = projects.find((p) => p.id === projectId)
    const clientId = params.get('client') ?? fromEstimate?.client_id ?? project?.client_id ?? null
    const base: Draft = {
      kind,
      number: '',
      status: 'draft',
      client_id: clientId,
      project_id: projectId,
      bill_to: {},
      issue_date: today(),
      due_date: addDays(isEst ? 30 : company.default_terms_days),
      po_number: project?.po_number ?? null,
      items: fromEstimate ? fromEstimate.items.map((i) => ({ ...i, id: uid() })) : planDraft() ?? [blankItem()],
      discount_type: fromEstimate?.discount_type ?? 'amount',
      discount_value: fromEstimate?.discount_value ?? 0,
      tax_rate: fromEstimate?.tax_rate ?? company.default_tax_rate,
      holdback_pct: 0,
      deposit_pct: 0,
      overhead_pct: company.default_overhead_pct ?? 10,
      profit_pct: company.default_profit_pct ?? 5,
      overhead_total: 0, profit_total: 0,
      payment_schedule: [],
      billing_stage: null,
      stage_pct: null,
      subtotal: 0, discount_total: 0, tax_total: 0, total: 0, holdback_total: 0, amount_paid: 0, balance: 0,
      notes: company.default_invoice_notes ?? '',
      terms: isEst ? company.default_estimate_terms ?? '' : company.default_invoice_terms ?? '',
      allow_card: true,
      allow_etransfer: true,
      reminders_enabled: true,
      source_estimate_id: fromEstimate?.id ?? null,
    }
    if (fromEstimate) {
      base.overhead_pct = fromEstimate.overhead_pct ?? 0
      base.profit_pct = fromEstimate.profit_pct ?? 0
    }
    // A stage of an approved estimate's payment schedule (deposit, progress or final billing)
    if (fromEstimate && stage && stagePct > 0) {
      const amount = Math.round(preTax(fromEstimate) * stagePct) / 100
      const sched = fromEstimate.payment_schedule?.find((x) => x.stage === stage)
      base.items = [{
        ...blankItem(),
        description: `${STAGE_LABEL[stage]} — ${stagePct}% of estimate ${fromEstimate.number}`,
        details: `${sched?.label ?? ''}${sched?.label ? '. ' : ''}Approved estimate total ${money(fromEstimate.total)} incl. HST.`,
        qty: 1,
        rate: amount,
        taxable: fromEstimate.tax_total > 0,
      }]
      base.overhead_pct = 0
      base.profit_pct = 0
      base.discount_value = 0
      base.billing_stage = stage
      base.stage_pct = stagePct
      if (stage === 'deposit') base.due_date = today()
    }
    const c = clients.find((x) => x.id === clientId)
    if (isEst) base.payment_schedule = policySchedule(company, payerFor(project, c), 0)
    if (fromEstimate && Object.values(fromEstimate.bill_to ?? {}).some(Boolean)) base.bill_to = { ...fromEstimate.bill_to }
    else if (c) base.bill_to = billTo(c)
    setF(base)
  }, [company, existing, id, clients, projects, fromEstimate, params, kind, isEst, f, loadingClients, loadingProjects, loadingInvoices, stage, stagePct])

  const totals = useMemo(() => (f ? computeTotals(f) : null), [f])
  const project = f ? projects.find((p) => p.id === f.project_id) : undefined
  const client = f ? clients.find((c) => c.id === f.client_id) : undefined
  const payer = payerFor(project, client)
  const policy = useMemo(() => (isEst && totals ? policySchedule(company, payer, totals.total) : []), [isEst, totals, company, payer])
  // Keep an untouched schedule in line with policy as the total changes
  useEffect(() => {
    if (!isEst || !autoSchedule || !f) return
    if (JSON.stringify(f.payment_schedule ?? []) !== JSON.stringify(policy)) setF((p) => (p ? { ...p, payment_schedule: policy } : p))
  }, [policy, autoSchedule, isEst, f])
  if (!f || !totals) return null

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF((p) => (p ? { ...p, [k]: v } : p))
  const setItem = (idx: number, patch: Partial<LineItem>) => set('items', f.items.map((it, i) => {
    if (i !== idx) return it
    const next = { ...it, ...patch }
    // A measured quantity changed by hand no longer matches its formula: say so instead of showing the old working
    if ('qty' in patch && it.calc && Number(patch.qty) !== it.calc.qty) {
      next.details = (it.details ?? '').split('\n').filter((x) => x !== it.calc!.formula).concat(`Quantity set by hand (measured ${it.calc.qty} ${it.unit ?? ''})`.trim()).join('\n')
      delete next.calc
    }
    // A unit price changed by hand no longer matches the material / labour / equipment split
    if ('rate' in patch && it.parts && Number(patch.rate) !== it.rate) delete next.parts
    return next
  }))
  const clientProjects = projects.filter((p) => !f.client_id || p.client_id === f.client_id)

  const pickClient = (cid: string) => {
    const c = clients.find((x) => x.id === cid)
    setF((p) => (p ? { ...p, client_id: cid || null, bill_to: c ? billTo(c) : p.bill_to, project_id: projects.find((x) => x.id === p.project_id)?.client_id === cid ? p.project_id : null } : p))
  }
  const pickProject = (pid: string) => {
    const pr = projects.find((x) => x.id === pid)
    setF((p) => (p ? { ...p, project_id: pid || null, po_number: p.po_number || pr?.po_number || null } : p))
    if (pr?.client_id && !f.client_id) pickClient(pr.client_id)
  }

  const emailOk = !f.bill_to.email || f.bill_to.email.split(',').every((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()))
  const missing = [
    !f.bill_to?.name?.trim() && 'Bill-to name',
    andSendNeedsEmail(f) && 'Email',
    !f.issue_date && 'Issue date',
    !f.due_date && (isEst ? 'Valid until' : 'Due date'),
    !f.items.some((i) => i.description.trim()) && 'At least one line item',
    !!f.payee && !f.payee.name.trim() && 'Pay to (full name)',
    !!f.payee && !f.payee.account_number && !f.payee.etransfer_email && !f.payee.cheque && 'A way to pay the payee (bank account, e-Transfer or cheque)',
  ].filter(Boolean) as string[]
  const save = async (andSend: boolean) => {
    const miss = missing.filter((m) => m !== 'Email' || andSend)
    if (miss.length || !emailOk) {
      setShowErr(true)
      return toast.error(!emailOk && !miss.length ? 'Check the email address' : `Please fill in: ${miss.join(', ')}`)
    }
    setBusy(andSend ? 'send' : 'save')
    try {
      if (isEst && f.payment_schedule?.length && Math.abs(scheduleTotal(f.payment_schedule) - 100) > 0.01) {
        setBusy(null)
        return toast.error(`The payment schedule adds up to ${scheduleTotal(f.payment_schedule)}%. It should add up to 100%.`)
      }
      const { id: _id, subtotal: _s, discount_total: _d, tax_total: _t, total: _tt, holdback_total: _h, balance: _b, amount_paid: _a, overhead_total: _o, profit_total: _p, ...rest } = f as Invoice
      const depositPct = isEst ? Number(f.payment_schedule?.find((x) => x.stage === 'deposit')?.pct ?? 0) : 0
      const payload = { ...rest, ...totals, deposit_pct: depositPct, items: f.items.filter((i) => i.description.trim() || i.rate), number: f.number || undefined } as Partial<Invoice>
      delete (payload as Record<string, unknown>).created_at
      delete (payload as Record<string, unknown>).public_token
      let row: Invoice
      if (existing) {
        delete (payload as Record<string, unknown>).amount_paid
        row = await db.update('invoices', existing.id, payload)
      } else {
        row = await db.insert('invoices', payload)
        await logActivity(kind, row.id, 'created', `${isEst ? 'Estimate' : 'Invoice'} ${row.number} created for ${row.bill_to?.name}`)
        if (fromEstimate && !f.billing_stage) {
          await db.update('invoices', fromEstimate.id, { status: 'converted' })
          await logActivity('estimate', fromEstimate.id, 'converted', `Estimate ${fromEstimate.number} converted to invoice ${row.number}`)
        } else if (fromEstimate && f.billing_stage) {
          await logActivity('estimate', fromEstimate.id, 'billed', `${STAGE_LABEL[f.billing_stage]} (${f.stage_pct}%) of estimate ${fromEstimate.number} billed on invoice ${row.number}`)
        }
      }
      invalidate('invoices', 'activity')
      toast.success(existing ? 'Saved' : `${isEst ? 'Estimate' : 'Invoice'} ${row.number} created`)
      nav(`/invoices/${row.id}${andSend ? '?send=1' : ''}`, { replace: true })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const label = isEst ? 'Estimate' : 'Invoice'
  const schedule = f.payment_schedule ?? []
  const setSchedule = (s: ScheduleStage[]) => {
    setAutoSchedule(false)
    set('payment_schedule', s)
  }
  const srcEst = fromEstimate ?? (f.source_estimate_id ? invoices.find((i) => i.id === f.source_estimate_id) : undefined)
  const setStagePct = (pct: number) => {
    if (!srcEst || !f.billing_stage) return
    const rate = Math.round(preTax(srcEst) * pct) / 100
    setF((p) => (p ? { ...p, stage_pct: pct, items: p.items.map((it, i) => (i === 0 ? { ...it, rate, description: `${STAGE_LABEL[p.billing_stage!]} — ${pct}% of estimate ${srcEst.number}` } : it)) } : p))
  }
  const needDeposit = isEst ? requiredDepositPct(company, payer, totals.total) : 0
  const haveDeposit = Number(schedule.find((x) => x.stage === 'deposit')?.pct ?? 0)

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <Link to={existing ? `/invoices/${existing.id}` : isEst ? '/estimates' : '/invoices'} className="inline-flex items-center gap-1 text-xs text-ink-500 hover:text-ink-800 mb-2"><ArrowLeft className="w-3 h-3" /> Back</Link>
          <h1 className="h-display text-[19px] font-bold text-ink-900">{existing ? `Edit ${existing.number}` : fromEstimate && f.billing_stage ? `${STAGE_LABEL[f.billing_stage]} invoice for ${fromEstimate.number}` : fromEstimate ? `Invoice from ${fromEstimate.number}` : `New ${label.toLowerCase()}`}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button icon={<Eye className="w-3.5 h-3.5" />} onClick={() => setPreview(true)}>Preview</Button>
          <Button icon={<Save className="w-3.5 h-3.5" />} loading={busy === 'save'} onClick={() => save(false)}>{existing ? 'Save' : 'Save draft'}</Button>
          <Button variant="accent" icon={<Send className="w-3.5 h-3.5" />} loading={busy === 'send'} onClick={() => save(true)}>Save & send</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 items-start">
        <div className="space-y-4 min-w-0">
          {/* Client */}
          <Card className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold">{isEst ? 'Prepared for' : 'Bill to'}</h3>
              <Button size="xs" variant="ghost" icon={<UserPlus className="w-3 h-3" />} onClick={() => setNewClient(true)}>New client</Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Client">
                <Select value={f.client_id ?? ''} onChange={(e) => pickClient(e.target.value)}>
                  <option value="">— Select a client —</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
              <Field label="Project / job">
                <Select value={f.project_id ?? ''} onChange={(e) => pickProject(e.target.value)}>
                  <option value="">— No project —</option>
                  {clientProjects.map((p) => <option key={p.id} value={p.id}>{p.job_number} · {p.name}</option>)}
                </Select>
              </Field>
              <Field label="Bill-to name" required error={showErr && !f.bill_to.name?.trim()}><Input value={f.bill_to.name ?? ''} onChange={(e) => set('bill_to', { ...f.bill_to, name: e.target.value })} placeholder="Person or company being billed" /></Field>
              <Field label="Attention / contact"><Input value={f.bill_to.contact ?? ''} onChange={(e) => set('bill_to', { ...f.bill_to, contact: e.target.value })} /></Field>
              <Field label="Email" required hint="Needed to send. Separate several with commas." error={showErr && (!emailOk ? 'Enter a valid email address' : !f.bill_to.email?.trim() ? 'Needed to send the invoice' : false)}><Input type="email" inputMode="email" value={f.bill_to.email ?? ''} onChange={(e) => set('bill_to', { ...f.bill_to, email: e.target.value })} placeholder="client@email.com" /></Field>
              <Field label="Phone"><PhoneInput value={f.bill_to.phone ?? ''} onValue={(v) => set('bill_to', { ...f.bill_to, phone: v })} /></Field>
              <Field label="Billing address" className="sm:col-span-2"><Input value={f.bill_to.address ?? ''} onChange={(e) => set('bill_to', { ...f.bill_to, address: e.target.value })} /></Field>
            </div>
          </Card>

          {/* Details */}
          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-3">Details</h3>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Field label={`${label} #`} hint={!existing ? 'Assigned automatically' : undefined}><Input value={f.number} onChange={(e) => set('number', e.target.value)} placeholder="Auto" /></Field>
              <Field label="Issue date" required error={showErr && !f.issue_date}><Input type="date" value={f.issue_date} onChange={(e) => set('issue_date', e.target.value)} /></Field>
              <Field label={isEst ? 'Valid until' : 'Due date'} required error={showErr && !f.due_date}><Input type="date" value={f.due_date ?? ''} min={f.issue_date} onChange={(e) => set('due_date', e.target.value)} /></Field>
              <Field label="PO / reference #"><Input value={f.po_number ?? ''} onChange={(e) => set('po_number', e.target.value)} /></Field>
            </div>
            {(
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {(isEst ? [['14 days', 14], ['30 days', 30], ['60 days', 60], ['90 days', 90]] : [['On receipt', 0], ['Net 7', 7], ['Net 15', 15], ['Net 30', 30], ['Net 45', 45]]).map(([l, d]) => (
                  <button key={l} onClick={() => set('due_date', addDays(Number(d), new Date(f.issue_date + 'T12:00:00')))} className="h-6 px-2 rounded-md text-2xs font-medium bg-ink-100 text-ink-600 hover:bg-ink-150">{l}</button>
                ))}
              </div>
            )}
          </Card>

          {/* Items */}
          <Card>
            <div className="flex items-center justify-between px-4 pt-4 pb-2">
              <h3 className="text-sm font-semibold">Line items</h3>
              <div className="flex items-center gap-1">
              <Button size="xs" variant="ghost" icon={<ClipboardPaste className="w-3 h-3" />} onClick={() => setPasting(true)}>Paste lines</Button>
              <PresetMenu presets={presets} onPick={(p) => set('items', [...f.items.filter((i) => i.description || i.rate), { ...blankItem(), description: p.description, details: p.details ?? '', unit: p.unit ?? '', rate: p.rate }])} />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="items-stack w-full min-w-[640px]">
                <thead>
                  <tr>
                    <th className="th w-6 pl-3 pr-0" />
                    <th className="th pl-2">Description <span className="text-red-500">*</span></th>
                    <th className="th w-[90px] text-right">Qty</th>
                    <th className="th w-[78px]">Unit</th>
                    <th className="th w-[120px] text-right">Rate</th>
                    <th className="th w-[56px] text-center">Tax</th>
                    <th className="th w-[110px] text-right">Amount</th>
                    <th className="th w-[64px]" />
                  </tr>
                </thead>
                <tbody>
                  {f.items.map((it, idx) => (
                    <tr key={it.id} className="group align-top">
                      <td className="pl-3 pt-3.5 text-ink-300"><GripVertical className="w-3.5 h-3.5" /></td>
                      <td className="px-2 py-2">
                        <ComboInput listId="item-presets" options={presets.map((p) => p.description)} value={it.description} onChange={(e) => {
                          const v = e.target.value
                          const preset = presets.find((p) => p.description === v)
                          setItem(idx, preset && !Number(it.rate) ? { description: v, unit: preset.unit ?? '', rate: preset.rate } : { description: v })
                        }} placeholder="Type or pick a service" className={cn('font-medium', showErr && idx === 0 && !f.items.some((i) => i.description.trim()) && 'border-red-300 bg-red-50/30')} />
                        {(it.code || it.room) && <p className="mt-1 text-2xs text-ink-500">{it.room && <b className="text-ink-700">{it.room}</b>}{it.room && it.code && ' · '}{it.code && <span className="font-mono">{it.code}{it.activity ? ` ${it.activity}` : ''}</span>}</p>}
                        {(expanded[it.id] || it.details) && <Textarea rows={2} value={it.details ?? ''} onChange={(e) => setItem(idx, { details: e.target.value })} placeholder="Additional details (shown under the item)" className="mt-1.5 text-xs" />}
                      </td>
                      <td data-label="Qty" className="px-1 py-2"><AmountInput prefix="" fixed={false} value={it.qty} onValue={(n) => setItem(idx, { qty: n ?? 0 })} /></td>
                      <td data-label="Unit" className="px-1 py-2"><ComboInput listId="units" options={UNITS} value={it.unit ?? ''} onChange={(e) => setItem(idx, { unit: e.target.value })} placeholder="ea" /></td>
                      <td data-label="Rate" className="px-1 py-2"><AmountInput value={it.rate} onValue={(n) => setItem(idx, { rate: n ?? 0 })} /></td>
                      <td data-label="Tax" className="px-1 py-2 text-center pt-3.5"><div className="inline-block"><Checkbox checked={it.taxable !== false} onChange={(v) => setItem(idx, { taxable: v })} label="" /></div></td>
                      <td data-label="Amount" className="px-3 py-2 pt-[15px] text-right text-sm num font-semibold text-ink-900">{money(lineTotal(it))}</td>
                      <td className="pr-2 py-2">
                        <div className="flex opacity-40 group-hover:opacity-100 transition">
                          <IconButton label="Details" className="w-7 h-7" onClick={() => setExpanded((e) => ({ ...e, [it.id]: !e[it.id] }))}>{expanded[it.id] ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}</IconButton>
                          <IconButton label="Duplicate" className="w-7 h-7" onClick={() => set('items', [...f.items.slice(0, idx + 1), { ...it, id: uid() }, ...f.items.slice(idx + 1)])}><Copy className="w-3.5 h-3.5" /></IconButton>
                          <IconButton label="Remove" className="w-7 h-7 hover:text-red-600" onClick={() => set('items', f.items.length > 1 ? f.items.filter((_, i) => i !== idx) : [blankItem()])}><Trash2 className="w-3.5 h-3.5" /></IconButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3">
              <Button size="xs" variant="subtle" icon={<Plus className="w-3 h-3" />} onClick={() => set('items', [...f.items, blankItem()])}>Add line item</Button>
            </div>
          </Card>

          {/* Notes */}
          <Card className="p-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <Field label="Notes to client"><Textarea rows={4} value={f.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></Field>
              <Field label="Terms & conditions"><Textarea rows={4} value={f.terms ?? ''} onChange={(e) => set('terms', e.target.value)} /></Field>
            </div>
          </Card>
        </div>

        {/* Summary */}
        <div className="space-y-4 xl:sticky xl:top-[72px]">
          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-3">Summary</h3>
            <div className="space-y-2 text-sm">
              <Row label="Line item total" value={money(totals.subtotal)} />
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-600">Discount</span>
                <div className="flex items-center gap-1">
                  <div className="w-[96px]"><AmountInput prefix={f.discount_type === 'amount' ? '$' : ''} suffix={f.discount_type === 'percent' ? '%' : undefined} value={f.discount_value} onValue={(n) => set('discount_value', n ?? 0)} className="h-7" /></div>
                  <Select value={f.discount_type} onChange={(e) => set('discount_type', e.target.value as 'amount')} className="h-7 w-[58px] text-xs"><option value="amount">$</option><option value="percent">%</option></Select>
                </div>
              </div>
              {totals.discount_total > 0 && <Row label="" value={`−${money(totals.discount_total)}`} muted />}
              <PctRow label="Overhead" pct={f.overhead_pct} onPct={(n) => set('overhead_pct', n)} amount={totals.overhead_total} />
              <PctRow label="Profit" pct={f.profit_pct} onPct={(n) => set('profit_pct', n)} amount={totals.profit_total} />
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-600 flex items-center gap-1.5"><span className="w-[60px]">Tax</span>
                <Select value={String(Number(f.tax_rate))} onChange={(e) => set('tax_rate', Number(e.target.value))} className="h-7 w-[120px] text-xs">
                  <option value="13">HST 13% (ON)</option>
                  <option value="15">HST 15%</option>
                  <option value="5">GST 5%</option>
                  <option value="0">No tax</option>
                </Select></span>
                <span className="num text-ink-900">{money(totals.tax_total)}</span>
              </div>
              <div className="h-px bg-ink-150" />
              <Row label="Total" value={money(totals.total)} bold />
              {totals.holdback_total > 0 && <Row label={`Holdback ${f.holdback_pct}%`} value={`−${money(totals.holdback_total)}`} muted />}
              {!isEst && <Row label="Balance due" value={money(Math.max(totals.total - totals.holdback_total - (existing?.amount_paid ?? 0), 0))} accent />}
              {isEst && haveDeposit > 0 && <Row label={`Deposit (${haveDeposit}%)`} value={money(Math.round(totals.total * haveDeposit) / 100)} accent />}
              {!isEst && f.billing_stage && (
                <div className="pt-2 border-t border-ink-100 mt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink-600">{STAGE_LABEL[f.billing_stage]} of {srcEst?.number ?? 'estimate'}</span>
                    <div className="w-[70px]"><AmountInput prefix="" suffix="%" fixed={false} value={f.stage_pct ?? 0} onValue={(n) => setStagePct(n ?? 0)} className="h-7" /></div>
                  </div>
                  <p className="text-2xs text-ink-500 mt-1">Overhead and profit are already in the estimate price, so they're set to 0% here.</p>
                </div>
              )}
            </div>
          </Card>
          {isEst && (
            <Card className="p-4">
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-sm font-semibold">Payment schedule</h3>
                {!autoSchedule && <Button size="xs" variant="ghost" icon={<RotateCcw className="w-3 h-3" />} onClick={() => { setAutoSchedule(true); set('payment_schedule', policy) }}>Company policy</Button>}
              </div>
              <p className="text-2xs text-ink-500 mb-3">{payerLabel(payer)} · {autoSchedule ? 'following company policy' : 'custom'}. Shown on the estimate the client approves.</p>
              <div className="space-y-1.5">
                {schedule.map((st, i) => (
                  <div key={st.stage + i} className="flex items-center gap-2 text-sm">
                    <div className="flex-1 min-w-0">
                      <p className="text-ink-800 font-medium leading-tight">{STAGE_LABEL[st.stage]}</p>
                      <p className="text-2xs text-ink-500 truncate">{st.label}</p>
                    </div>
                    <div className="w-[64px]"><AmountInput prefix="" suffix="%" fixed={false} value={st.pct} onValue={(n) => setSchedule(schedule.map((x, j) => (j === i ? { ...x, pct: n ?? 0 } : x)))} className="h-7" /></div>
                    <span className="w-[84px] text-right num text-xs text-ink-600">{money(Math.round(totals.total * st.pct) / 100)}</span>
                  </div>
                ))}
                {schedule.length === 0 && <p className="text-xs text-ink-400">Billed in full on completion.</p>}
              </div>
              {schedule.length > 0 && Math.abs(scheduleTotal(schedule) - 100) > 0.01 && <p className="text-2xs text-red-600 mt-2">Adds up to {scheduleTotal(schedule)}%. It should be 100%.</p>}
              {needDeposit > haveDeposit && (
                <div className="mt-3 flex gap-2 rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-2xs text-amber-800">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
                  <span>Company policy: {payer === 'private' ? `private owners pay at least ${needDeposit}% before work begins` : `${payerLabel(payer).toLowerCase()} jobs over ${money(company?.deposit_threshold ?? 50000)} need a ${needDeposit}% deposit`}. <button className="font-semibold underline" onClick={() => { setAutoSchedule(true); set('payment_schedule', policy) }}>Apply</button></span>
                </div>
              )}
              <div className="flex gap-1.5 mt-3">
                <button className="h-6 px-2 rounded-md text-2xs font-medium bg-ink-100 text-ink-600 hover:bg-ink-150" onClick={() => setSchedule([{ stage: 'deposit', label: 'Deposit before work begins', pct: 50 }, { stage: 'progress', label: 'As work progresses', pct: 40 }, { stage: 'final', label: 'On completion and sign-off', pct: 10 }])}>50 / 40 / 10</button>
                <button className="h-6 px-2 rounded-md text-2xs font-medium bg-ink-100 text-ink-600 hover:bg-ink-150" onClick={() => setSchedule([])}>In full on completion</button>
              </div>
            </Card>
          )}
          <Card className="p-4 space-y-3.5">
            <h3 className="text-sm font-semibold">Options</h3>
            {!isEst && (
              <>
                <Switch checked={f.allow_card} onChange={(v) => set('allow_card', v)} label="Card payments (Pay Now)" description="Secure Stripe checkout from the invoice" />
                <Switch checked={f.allow_etransfer} onChange={(v) => set('allow_etransfer', v)} label="Interac e-Transfer" description={company?.etransfer_email} />
                <Switch checked={f.reminders_enabled} onChange={(v) => set('reminders_enabled', v)} label="Automatic reminders" description="Before and after the due date" />
                <Switch checked={!!f.payee} onChange={(v) => set('payee', v ? { name: '', cheque: true } : null)} label="Paid to someone else" description="The client pays a person directly instead of the company; card payment is off" />
                {f.payee && <PayeeFields payee={f.payee} onChange={(p) => set('payee', p)} error={showErr && !f.payee.name.trim()} />}
              </>
            )}
            <div className="grid grid-cols-1 gap-2 pt-1">
              <Field label="Holdback" hint="Ontario Construction Act"><Select value={String(Number(f.holdback_pct))} onChange={(e) => set('holdback_pct', Number(e.target.value))}><option value="0">None</option><option value="10">10% holdback</option><option value="5">5%</option></Select></Field>
            </div>
          </Card>
        </div>
      </div>

      <Modal open={preview} onClose={() => setPreview(false)} title="Preview" width="max-w-[900px]">
        <div className="overflow-auto bg-ink-100 rounded-xl p-4 flex justify-center">
          <div className="origin-top scale-[0.9]">
            <InvoiceDocument invoice={{ ...(f as Invoice), ...totals, amount_paid: existing?.amount_paid ?? 0, public_token: '', id: '', created_at: '' }} company={company} project={projects.find((p) => p.id === f.project_id)} />
          </div>
        </div>
      </Modal>
      <PasteLines open={pasting} onClose={() => setPasting(false)} onAdd={(items) => set('items', [...f.items.filter((i) => i.description || i.rate), ...items])} />
      <ClientDialog open={newClient} onClose={() => setNewClient(false)} onSaved={(c) => setF((p) => (p ? { ...p, client_id: c.id, bill_to: billTo(c) } : p))} />
    </>
  )
}

/** Sending needs somewhere to send to. */
function andSendNeedsEmail(f: { bill_to: { email?: string } }) {
  return !f.bill_to.email?.trim()
}

function billTo(c: Client) {
  return {
    name: c.name,
    contact: c.contact_name ?? '',
    email: c.email ?? '',
    phone: c.phone ?? '',
    address: [c.address_line, c.city, [c.province, c.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', '),
  }
}

function Row({ label, value, bold, muted, accent }: { label: string; value: string; bold?: boolean; muted?: boolean; accent?: boolean }) {
  return (
    <div className={cn('flex items-center justify-between', accent && 'bg-copper-50 -mx-2 px-2 py-1.5 rounded-lg')}>
      <span className={cn(bold ? 'font-semibold text-ink-900' : accent ? 'font-semibold text-copper-700' : 'text-ink-600')}>{label}</span>
      <span className={cn('num', bold ? 'font-bold text-ink-900 text-base' : muted ? 'text-ink-500 text-xs' : accent ? 'font-bold text-copper-700' : 'text-ink-900')}>{value}</span>
    </div>
  )
}

/** Line items handed over by "Estimate from measurements" on a project's floor plan */
function planDraft(): LineItem[] | null {
  if (!new URLSearchParams(location.search).has('draft')) return null
  try {
    const items = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? 'null') as LineItem[] | null
    return Array.isArray(items) && items.length ? items : null
  } catch {
    return null
  }
}

function PresetMenu({ presets, onPick }: { presets: Preset[]; onPick: (p: Preset) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <Button size="xs" variant="ghost" icon={<Plus className="w-3 h-3" />} onClick={() => setOpen((o) => !o)}>Quick add</Button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-1 z-40 w-80 max-h-80 overflow-auto bg-white rounded-xl shadow-pop border border-ink-150 p-1 animate-scale-in">
            {presets.map((p) => (
              <button key={p.description} onClick={() => { onPick(p); setOpen(false) }} className="w-full flex items-center justify-between gap-2 px-2.5 h-8 rounded-lg text-sm hover:bg-ink-50 text-left">
                <span className="truncate text-ink-700">{p.description}</span>
                <span className="text-xs text-ink-400 num shrink-0">{money(p.rate)}{p.unit ? `/${p.unit}` : ''}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function PctRow({ label, pct, onPct, amount }: { label: string; pct: number; onPct: (n: number) => void; amount: number }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-ink-600 flex items-center gap-1.5"><span className="w-[60px]">{label}</span><span className="w-[62px]"><AmountInput prefix="" suffix="%" fixed={false} value={pct} onValue={(n) => onPct(n ?? 0)} className="h-7" /></span></span>
      <span className="num text-ink-900">{money(amount)}</span>
    </div>
  )
}

/** Turn pasted rows (from Xactimate, Excel or Google Sheets) into line items.
 *  Expects Description, then Qty, Unit, Unit price; any trailing total is ignored. */
export function parseLines(text: string): LineItem[] {
  const out: LineItem[] = []
  const isNum = (v: string) => /^-?\$?[\d,]*\.?\d+$/.test(v.trim())
  const n = (v: string) => Number(v.replace(/[$,\s]/g, '')) || 0
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const cells = (line.includes('\t') ? line.split('\t') : line.split(/\s{2,}/)).map((c) => c.trim()).filter(Boolean)
    // Drop a leading line number ("1." or "12")
    if (cells.length > 2 && /^\d+\.?$/.test(cells[0])) cells.shift()
    const desc: string[] = []
    const rest: string[] = []
    for (const c of cells) (rest.length || (desc.length && isNum(c)) ? rest : desc).push(c)
    const description = desc.join(' ')
    if (!description || /^(description|line item|total|subtotal)/i.test(description)) continue
    const nums = rest.filter(isNum)
    const unit = rest.find((c) => !isNum(c)) ?? ''
    let qty = 1
    let rate = 0
    if (nums.length >= 2) { qty = n(nums[0]); rate = n(nums[1]) }
    else if (nums.length === 1) rate = n(nums[0])
    else continue
    out.push({ ...blankItem(), description, qty, unit, rate })
  }
  return out
}

function PasteLines({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (items: LineItem[]) => void }) {
  const [text, setText] = useState('')
  useEffect(() => { if (open) setText('') }, [open])
  const items = useMemo(() => parseLines(text), [text])
  return (
    <Modal open={open} onClose={onClose} title="Paste line items" subtitle="Copy rows from an Xactimate export, Excel or Google Sheets: Description, Qty, Unit, Unit price." width="max-w-2xl"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!items.length} onClick={() => { onAdd(items); onClose(); toast.success(`${items.length} line item${items.length === 1 ? '' : 's'} added`) }}>Add {items.length || ''} line{items.length === 1 ? '' : 's'}</Button></>}>
      <Textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Remove wet drywall\t120\tSF\t1.85\nDehumidifier (per 24 hr period)\t4\tDAY\t95.00'} className="font-mono text-xs" />
      {items.length > 0 && (
        <div className="mt-3 max-h-56 overflow-auto rounded-lg border border-ink-150">
          <table className="w-full text-xs">
            <thead><tr><th className="th">Description</th><th className="th text-right">Qty</th><th className="th">Unit</th><th className="th text-right">Price</th><th className="th text-right">Amount</th></tr></thead>
            <tbody>{items.map((it) => <tr key={it.id}><td className="td">{it.description}</td><td className="td text-right num">{it.qty}</td><td className="td">{it.unit}</td><td className="td text-right num">{money(it.rate)}</td><td className="td text-right num">{money(lineTotal(it))}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      <p className="text-2xs text-ink-500 mt-2">Overhead, profit and HST are added in the summary, the same way Xactimate does.</p>
    </Modal>
  )
}

/** Who the client pays directly, when it isn't the company. These details replace the company's on this invoice only. */
function PayeeFields({ payee, onChange, error }: { payee: InvoicePayee; onChange: (p: InvoicePayee) => void; error?: boolean }) {
  const set = <K extends keyof InvoicePayee>(k: K, v: InvoicePayee[K]) => onChange({ ...payee, [k]: v })
  const digits = (v: string, n: number) => v.replace(/\D/g, '').slice(0, n)
  return (
    <div className="rounded-xl border border-ink-150 bg-ink-50/50 p-3 space-y-2.5">
      <Field label="Pay to (full name)" required error={error}><Input value={payee.name} onChange={(e) => set('name', e.target.value)} placeholder="Name on the bank account" /></Field>
      <Field label="Reason shown to the client" hint="Optional"><Input value={payee.note ?? ''} onChange={(e) => set('note', e.target.value)} placeholder="e.g. Reimbursement for appliances and materials" /></Field>
      <Field label="Interac e-Transfer email" hint="Optional"><Input type="email" value={payee.etransfer_email ?? ''} onChange={(e) => set('etransfer_email', e.target.value.trim())} /></Field>
      <Field label="Bank name"><Input value={payee.bank_name ?? ''} onChange={(e) => set('bank_name', e.target.value)} /></Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Institution"><Input inputMode="numeric" value={payee.institution_number ?? ''} onChange={(e) => set('institution_number', digits(e.target.value, 3))} placeholder="003" /></Field>
        <Field label="Transit"><Input inputMode="numeric" value={payee.transit_number ?? ''} onChange={(e) => set('transit_number', digits(e.target.value, 5))} placeholder="12345" /></Field>
        <Field label="Account"><Input inputMode="numeric" value={payee.account_number ?? ''} onChange={(e) => set('account_number', digits(e.target.value, 12))} /></Field>
      </div>
      <Field label="SWIFT / BIC" hint="Only for international wires"><Input value={payee.swift ?? ''} onChange={(e) => set('swift', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11))} /></Field>
      <Checkbox checked={!!payee.cheque} onChange={(v) => set('cheque', v)} label={`Accept a cheque made out to ${payee.name.trim() || 'this person'}`} />
      <p className="text-2xs text-ink-500 leading-relaxed">The letterhead stays Arctiv's. On this invoice and its Pay Now page, these details replace the company's account, e-Transfer and cheque details.</p>
    </div>
  )
}

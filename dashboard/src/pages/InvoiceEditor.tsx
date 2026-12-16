import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowLeft, Plus, Trash2, Copy, Eye, Send, Save, GripVertical, UserPlus, ChevronDown, ChevronUp } from 'lucide-react'
import { AmountInput, Button, Card, Checkbox, ComboInput, Field, IconButton, Input, Modal, PhoneInput, Select, Switch, Textarea } from '@/components/ui'
import { ClientDialog } from '@/components/dialogs'
import { InvoiceDocument } from '@/components/docs/InvoiceDocument'
import { db, logActivity } from '@/lib/db'
import { invalidate, useCompany, useTable } from '@/lib/store'
import { blankItem, computeTotals, lineTotal, uid } from '@/lib/calc'
import { UNITS, addDays, money, today } from '@/lib/format'
import type { Client, Invoice, LineItem } from '@/lib/types'
import { cn } from '@/lib/cn'

type Draft = Omit<Invoice, 'id' | 'created_at' | 'public_token'> & { id?: string }

const PRESETS: { description: string; unit?: string; rate: number }[] = [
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
      items: fromEstimate ? fromEstimate.items.map((i) => ({ ...i, id: uid() })) : [blankItem()],
      discount_type: fromEstimate?.discount_type ?? 'amount',
      discount_value: fromEstimate?.discount_value ?? 0,
      tax_rate: fromEstimate?.tax_rate ?? company.default_tax_rate,
      holdback_pct: 0,
      deposit_pct: 0,
      subtotal: 0, discount_total: 0, tax_total: 0, total: 0, holdback_total: 0, amount_paid: 0, balance: 0,
      notes: company.default_invoice_notes ?? '',
      terms: isEst ? company.default_estimate_terms ?? '' : company.default_invoice_terms ?? '',
      allow_card: true,
      allow_etransfer: true,
      reminders_enabled: true,
      source_estimate_id: fromEstimate?.id ?? null,
    }
    const c = clients.find((x) => x.id === clientId)
    if (fromEstimate && Object.values(fromEstimate.bill_to ?? {}).some(Boolean)) base.bill_to = { ...fromEstimate.bill_to }
    else if (c) base.bill_to = billTo(c)
    setF(base)
  }, [company, existing, id, clients, projects, fromEstimate, params, kind, isEst, f, loadingClients, loadingProjects, loadingInvoices])

  const totals = useMemo(() => (f ? computeTotals(f) : null), [f])
  if (!f || !totals) return null

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF((p) => (p ? { ...p, [k]: v } : p))
  const setItem = (idx: number, patch: Partial<LineItem>) => set('items', f.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)))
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
  ].filter(Boolean) as string[]
  const save = async (andSend: boolean) => {
    const miss = missing.filter((m) => m !== 'Email' || andSend)
    if (miss.length || !emailOk) {
      setShowErr(true)
      return toast.error(!emailOk && !miss.length ? 'Check the email address' : `Please fill in: ${miss.join(', ')}`)
    }
    setBusy(andSend ? 'send' : 'save')
    try {
      const { id: _id, subtotal: _s, discount_total: _d, tax_total: _t, total: _tt, holdback_total: _h, balance: _b, amount_paid: _a, ...rest } = f as Invoice
      const payload = { ...rest, ...totals, items: f.items.filter((i) => i.description.trim() || i.rate), number: f.number || undefined } as Partial<Invoice>
      delete (payload as Record<string, unknown>).created_at
      delete (payload as Record<string, unknown>).public_token
      let row: Invoice
      if (existing) {
        delete (payload as Record<string, unknown>).amount_paid
        row = await db.update('invoices', existing.id, payload)
      } else {
        row = await db.insert('invoices', payload)
        await logActivity(kind, row.id, 'created', `${isEst ? 'Estimate' : 'Invoice'} ${row.number} created for ${row.bill_to?.name}`)
        if (fromEstimate) {
          await db.update('invoices', fromEstimate.id, { status: 'converted' })
          await logActivity('estimate', fromEstimate.id, 'converted', `Estimate ${fromEstimate.number} converted to invoice ${row.number}`)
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
  const deposit = f.deposit_pct > 0 ? Math.round(totals.total * f.deposit_pct) / 100 : 0

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <Link to={existing ? `/invoices/${existing.id}` : isEst ? '/estimates' : '/invoices'} className="inline-flex items-center gap-1 text-xs text-ink-500 hover:text-ink-800 mb-2"><ArrowLeft className="w-3 h-3" /> Back</Link>
          <h1 className="h-display text-[19px] font-bold text-ink-900">{existing ? `Edit ${existing.number}` : fromEstimate ? `Invoice from ${fromEstimate.number}` : `New ${label.toLowerCase()}`}</h1>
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
              <PresetMenu onPick={(p) => set('items', [...f.items.filter((i) => i.description || i.rate), { ...blankItem(), description: p.description, unit: p.unit ?? '', rate: p.rate }])} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px]">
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
                        <ComboInput listId="item-presets" options={PRESETS.map((p) => p.description)} value={it.description} onChange={(e) => {
                          const v = e.target.value
                          const preset = PRESETS.find((p) => p.description === v)
                          setItem(idx, preset && !Number(it.rate) ? { description: v, unit: preset.unit ?? '', rate: preset.rate } : { description: v })
                        }} placeholder="Type or pick a service" className={cn('font-medium', showErr && idx === 0 && !f.items.some((i) => i.description.trim()) && 'border-red-300 bg-red-50/30')} />
                        {(expanded[it.id] || it.details) && <Textarea rows={2} value={it.details ?? ''} onChange={(e) => setItem(idx, { details: e.target.value })} placeholder="Additional details (shown under the item)" className="mt-1.5 text-xs" />}
                      </td>
                      <td className="px-1 py-2"><AmountInput prefix="" fixed={false} value={it.qty} onValue={(n) => setItem(idx, { qty: n ?? 0 })} /></td>
                      <td className="px-1 py-2"><ComboInput listId="units" options={UNITS} value={it.unit ?? ''} onChange={(e) => setItem(idx, { unit: e.target.value })} placeholder="ea" /></td>
                      <td className="px-1 py-2"><AmountInput value={it.rate} onValue={(n) => setItem(idx, { rate: n ?? 0 })} /></td>
                      <td className="px-1 py-2 text-center pt-3.5"><div className="inline-block"><Checkbox checked={it.taxable !== false} onChange={(v) => setItem(idx, { taxable: v })} label="" /></div></td>
                      <td className="px-3 py-2 pt-[15px] text-right text-sm num font-semibold text-ink-900">{money(lineTotal(it))}</td>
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
              <Row label="Subtotal" value={money(totals.subtotal)} />
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-600">Discount</span>
                <div className="flex items-center gap-1">
                  <div className="w-[96px]"><AmountInput prefix={f.discount_type === 'amount' ? '$' : ''} suffix={f.discount_type === 'percent' ? '%' : undefined} value={f.discount_value} onValue={(n) => set('discount_value', n ?? 0)} className="h-7" /></div>
                  <Select value={f.discount_type} onChange={(e) => set('discount_type', e.target.value as 'amount')} className="h-7 w-[58px] text-xs"><option value="amount">$</option><option value="percent">%</option></Select>
                </div>
              </div>
              {totals.discount_total > 0 && <Row label="" value={`−${money(totals.discount_total)}`} muted />}
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-600">Tax</span>
                <Select value={String(Number(f.tax_rate))} onChange={(e) => set('tax_rate', Number(e.target.value))} className="h-7 w-[136px] text-xs">
                  <option value="13">HST 13% (ON)</option>
                  <option value="15">HST 15%</option>
                  <option value="5">GST 5%</option>
                  <option value="0">No tax</option>
                </Select>
              </div>
              <Row label="" value={money(totals.tax_total)} muted />
              <div className="h-px bg-ink-150" />
              <Row label="Total" value={money(totals.total)} bold />
              {totals.holdback_total > 0 && <Row label={`Holdback ${f.holdback_pct}%`} value={`−${money(totals.holdback_total)}`} muted />}
              {!isEst && <Row label="Balance due" value={money(Math.max(totals.total - totals.holdback_total - (existing?.amount_paid ?? 0), 0))} accent />}
              {isEst && deposit > 0 && <Row label={`Deposit (${f.deposit_pct}%)`} value={money(deposit)} accent />}
            </div>
          </Card>
          <Card className="p-4 space-y-3.5">
            <h3 className="text-sm font-semibold">Options</h3>
            {!isEst && (
              <>
                <Switch checked={f.allow_card} onChange={(v) => set('allow_card', v)} label="Card payments (Pay Now)" description="Secure Stripe checkout from the invoice" />
                <Switch checked={f.allow_etransfer} onChange={(v) => set('allow_etransfer', v)} label="Interac e-Transfer" description={company?.etransfer_email} />
                <Switch checked={f.reminders_enabled} onChange={(v) => set('reminders_enabled', v)} label="Automatic reminders" description="Before and after the due date" />
              </>
            )}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Field label="Holdback" hint="Ontario Construction Act"><Select value={String(Number(f.holdback_pct))} onChange={(e) => set('holdback_pct', Number(e.target.value))}><option value="0">None</option><option value="10">10% holdback</option><option value="5">5%</option></Select></Field>
              <Field label="Deposit" hint={isEst ? 'Requested on approval' : 'Shown on estimate'}><Select value={String(Number(f.deposit_pct))} onChange={(e) => set('deposit_pct', Number(e.target.value))}>{[0, 10, 20, 25, 30, 40, 50].map((n) => <option key={n} value={n}>{n ? `${n}%` : 'None'}</option>)}{![0, 10, 20, 25, 30, 40, 50].includes(Number(f.deposit_pct)) && <option value={f.deposit_pct}>{f.deposit_pct}%</option>}</Select></Field>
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

function PresetMenu({ onPick }: { onPick: (p: (typeof PRESETS)[number]) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <Button size="xs" variant="ghost" icon={<Plus className="w-3 h-3" />} onClick={() => setOpen((o) => !o)}>Quick add</Button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-1 z-40 w-72 bg-white rounded-xl shadow-pop border border-ink-150 p-1 animate-scale-in">
            {PRESETS.map((p) => (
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

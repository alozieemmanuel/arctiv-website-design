import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Mail, Info } from 'lucide-react'
import { Button, Field, Input, Modal, Select, Textarea } from './ui'
import { db, logActivity } from '@/lib/db'
import { invalidate, useTable } from '@/lib/store'
import { isDemo } from '@/lib/supabase'
import type { Client, Invoice, PaymentMethod, Project } from '@/lib/types'
import { CLIENT_TYPES, LOSS_TYPES, PAYMENT_METHODS, SERVICES, money, today } from '@/lib/format'

/* ── Client form ────────────────────────────────────────────────── */
export function ClientDialog({ open, onClose, client, initial, onSaved }: { open: boolean; onClose: () => void; client?: Client | null; initial?: Partial<Client>; onSaved?: (c: Client) => void }) {
  const [f, setF] = useState<Partial<Client>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) setF(client ?? { type: 'private_owner', province: 'ON', ...initial })
  }, [open, client, initial])
  const set = (k: keyof Client) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }))
  const corp = f.type === 'condo_corporation'
  const save = async () => {
    if (!f.name?.trim()) return toast.error('Name is required')
    setBusy(true)
    try {
      const { id: _i, created_at: _c, updated_at: _u, ...rest } = f as Client
      const row = client ? await db.update('clients', client.id, rest) : await db.insert('clients', rest)
      invalidate('clients')
      toast.success(client ? 'Client updated' : 'Client added')
      onSaved?.(row)
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={client ? 'Edit client' : 'New client'} width="max-w-xl" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save client</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Client type" className="col-span-2 sm:col-span-1">
          <Select value={f.type} onChange={set('type')}>
            {Object.entries(CLIENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label={corp ? 'Corporation name' : 'Name'} required className="col-span-2 sm:col-span-1">
          <Input value={f.name ?? ''} onChange={set('name')} placeholder={corp ? 'e.g. TSCC 2417' : 'Full name or company'} />
        </Field>
        {corp && (
          <>
            <Field label="Corporation number"><Input value={f.corporation_number ?? ''} onChange={set('corporation_number')} placeholder="TSCC No. 2417" /></Field>
            <Field label="Management company"><Input value={f.management_company ?? ''} onChange={set('management_company')} /></Field>
          </>
        )}
        <Field label="Contact person"><Input value={f.contact_name ?? ''} onChange={set('contact_name')} /></Field>
        <Field label="Contact title"><Input value={f.contact_title ?? ''} onChange={set('contact_title')} placeholder={corp ? 'Property Manager' : ''} /></Field>
        <Field label="Email"><Input type="email" value={f.email ?? ''} onChange={set('email')} /></Field>
        <Field label="Phone"><Input value={f.phone ?? ''} onChange={set('phone')} /></Field>
        <Field label="Street address" className="col-span-2"><Input value={f.address_line ?? ''} onChange={set('address_line')} /></Field>
        <div className="col-span-2 grid grid-cols-3 gap-3">
          <Field label="City"><Input value={f.city ?? ''} onChange={set('city')} /></Field>
          <Field label="Province"><Input value={f.province ?? ''} onChange={set('province')} /></Field>
          <Field label="Postal code"><Input value={f.postal_code ?? ''} onChange={set('postal_code')} /></Field>
        </div>
        <Field label="Notes" className="col-span-2"><Textarea rows={2} value={f.notes ?? ''} onChange={set('notes')} /></Field>
      </div>
    </Modal>
  )
}

/* ── Project form ───────────────────────────────────────────────── */
export function ProjectDialog({ open, onClose, project, initial, onSaved }: { open: boolean; onClose: () => void; project?: Project | null; initial?: Partial<Project>; onSaved?: (p: Project) => void }) {
  const { data: clients } = useTable('clients')
  const [f, setF] = useState<Partial<Project>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) setF(project ?? { status: 'active', start_date: today(), ...initial })
  }, [open, project, initial])
  const set = (k: keyof Project) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF((p) => ({ ...p, [k]: e.target.value === '' ? null : e.target.value }))
  const save = async () => {
    if (!f.name?.trim()) return toast.error('Project name is required')
    setBusy(true)
    try {
      const { id: _i, created_at: _c, ...rest } = f as Project
      const row = project ? await db.update('projects', project.id, rest) : await db.insert('projects', rest)
      invalidate('projects')
      toast.success(project ? 'Project updated' : `Project ${row.job_number ?? ''} created`)
      onSaved?.(row)
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={project ? `Edit ${project.job_number}` : 'New project'} subtitle="Jobs tie together the client, claim, documents and invoices." width="max-w-2xl" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save project</Button></>}>
      <div className="grid grid-cols-6 gap-3">
        <Field label="Project name" required className="col-span-6 sm:col-span-4"><Input value={f.name ?? ''} onChange={set('name')} placeholder="e.g. Basement flood & rebuild" /></Field>
        <Field label="Status" className="col-span-6 sm:col-span-2">
          <Select value={f.status} onChange={set('status')}>
            {['lead', 'active', 'on_hold', 'completed', 'closed'].map((s) => <option key={s} value={s}>{s.replace('_', ' ').replace(/^\w/, (c) => c.toUpperCase())}</option>)}
          </Select>
        </Field>
        <Field label="Client" className="col-span-6 sm:col-span-3">
          <Select value={f.client_id ?? ''} onChange={set('client_id')}>
            <option value="">— Select client —</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Service" className="col-span-6 sm:col-span-3">
          <Select value={f.service_type ?? ''} onChange={set('service_type')}>
            <option value="">—</option>
            {SERVICES.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </Field>
        <Field label="Loss / service address" className="col-span-6"><Input value={f.loss_address ?? ''} onChange={set('loss_address')} placeholder="Street, unit, city" /></Field>
        <Field label="Type of loss" className="col-span-6 sm:col-span-2">
          <Select value={f.loss_type ?? ''} onChange={set('loss_type')}>
            <option value="">—</option>
            {LOSS_TYPES.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </Field>
        <Field label="Date of loss" className="col-span-3 sm:col-span-2"><Input type="date" value={f.date_of_loss ?? ''} onChange={set('date_of_loss')} /></Field>
        <Field label="Start date" className="col-span-3 sm:col-span-2"><Input type="date" value={f.start_date ?? ''} onChange={set('start_date')} /></Field>
        <div className="col-span-6 pt-1 text-2xs font-semibold uppercase tracking-wider text-ink-400">Insurance claim</div>
        <Field label="Insurer" className="col-span-6 sm:col-span-2"><Input value={f.insurer ?? ''} onChange={set('insurer')} /></Field>
        <Field label="Claim #" className="col-span-3 sm:col-span-2"><Input value={f.claim_number ?? ''} onChange={set('claim_number')} /></Field>
        <Field label="Policy #" className="col-span-3 sm:col-span-2"><Input value={f.policy_number ?? ''} onChange={set('policy_number')} /></Field>
        <Field label="Adjuster" className="col-span-6 sm:col-span-2"><Input value={f.adjuster_name ?? ''} onChange={set('adjuster_name')} /></Field>
        <Field label="Adjuster email" className="col-span-3 sm:col-span-2"><Input value={f.adjuster_email ?? ''} onChange={set('adjuster_email')} /></Field>
        <Field label="Adjuster phone" className="col-span-3 sm:col-span-2"><Input value={f.adjuster_phone ?? ''} onChange={set('adjuster_phone')} /></Field>
        <Field label="Deductible (CAD)" className="col-span-2"><Input type="number" value={f.deductible ?? ''} onChange={set('deductible')} /></Field>
        <Field label="PO / approval #" className="col-span-2"><Input value={f.po_number ?? ''} onChange={set('po_number')} /></Field>
        <Field label="Contract value" className="col-span-2"><Input type="number" value={f.contract_value ?? ''} onChange={set('contract_value')} /></Field>
        <Field label="Notes" className="col-span-6"><Textarea rows={2} value={f.notes ?? ''} onChange={set('notes')} /></Field>
      </div>
    </Modal>
  )
}

/* ── Email / send ───────────────────────────────────────────────── */
export function SendDialog({
  open,
  onClose,
  type,
  id,
  defaultTo,
  title,
  subject,
  description,
  onSent,
  entity,
}: {
  open: boolean
  onClose: () => void
  type: 'invoice' | 'document' | 'reminder' | 'custom'
  id?: string
  defaultTo?: string | null
  title: string
  subject?: string
  description?: string
  onSent?: () => void
  entity?: { type: string; id: string }
}) {
  const [to, setTo] = useState('')
  const [cc, setCc] = useState('')
  const [subj, setSubj] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) {
      setTo(defaultTo ?? '')
      setCc('')
      setSubj(subject ?? '')
      setMsg('')
    }
  }, [open, defaultTo, subject])
  const send = async () => {
    if (!to.trim()) return toast.error('Add at least one recipient')
    if (type === 'custom' && !subj.trim()) return toast.error('Subject is required')
    setBusy(true)
    try {
      await db.invoke('send-email', { type, id, to, cc, subject: subj || undefined, message: msg || undefined, entity_type: entity?.type, entity_id: entity?.id })
      invalidate('invoices', 'documents', 'activity')
      toast.success(isDemo ? 'Demo: email marked as sent' : `Sent to ${to}`)
      onSent?.()
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={title} subtitle={description} width="max-w-xl" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="accent" icon={<Mail className="w-3.5 h-3.5" />} loading={busy} onClick={send}>Send email</Button></>}>
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs text-ink-500 bg-ink-50 rounded-lg px-3 py-2 border border-ink-150">
          <Info className="w-3.5 h-3.5 shrink-0" /> Sent from <b className="text-ink-700">contact@arctiv.ca</b> with your Arctiv branding and a secure link.
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="To" hint="Separate multiple emails with commas"><Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@email.com" /></Field>
          <Field label="CC"><Input value={cc} onChange={(e) => setCc(e.target.value)} placeholder="adjuster@insurer.ca" /></Field>
        </div>
        <Field label="Subject" hint={type !== 'custom' ? 'Leave blank to use the default subject' : undefined}><Input value={subj} onChange={(e) => setSubj(e.target.value)} /></Field>
        <Field label="Message" hint={type !== 'custom' ? 'Optional. A friendly default message is used if left blank.' : undefined}>
          <Textarea rows={6} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={type === 'custom' ? 'Write your message…' : 'Hi …'} />
        </Field>
      </div>
    </Modal>
  )
}

/* ── Record payment ─────────────────────────────────────────────── */
export function PaymentDialog({ open, onClose, invoice }: { open: boolean; onClose: () => void; invoice: Invoice }) {
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<PaymentMethod>('etransfer')
  const [date, setDate] = useState(today())
  const [ref, setRef] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) {
      setAmount(String(invoice.balance))
      setMethod('etransfer')
      setDate(today())
      setRef('')
      setNotes('')
    }
  }, [open, invoice.balance])
  const save = async () => {
    const amt = Number(amount)
    if (!amt) return toast.error('Enter an amount')
    setBusy(true)
    try {
      await db.insert('payments', { invoice_id: invoice.id, amount: amt, method, paid_at: date, reference: ref || null, notes: notes || null })
      await logActivity('invoice', invoice.id, 'paid', `${money(amt)} ${PAYMENT_METHODS[method].toLowerCase()} recorded for ${invoice.number}`)
      invalidate('payments', 'invoices', 'activity')
      toast.success('Payment recorded')
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Record a payment" subtitle={`${invoice.number} · balance ${money(invoice.balance)}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Record payment</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (CAD)"><Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Date received"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Method">
          <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {Object.entries(PAYMENT_METHODS).filter(([k]) => k !== 'card').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Reference"><Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e-Transfer ref, cheque #…" /></Field>
        <Field label="Notes" className="col-span-2"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  )
}

export function Confirm({ open, onClose, onConfirm, title, message, confirmLabel = 'Delete', danger = true }: { open: boolean; onClose: () => void; onConfirm: () => void | Promise<void>; title: string; message: string; confirmLabel?: string; danger?: boolean }) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal open={open} onClose={onClose} title={title} width="max-w-sm" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={async () => { setBusy(true); try { await onConfirm(); onClose() } finally { setBusy(false) } }}>{confirmLabel}</Button></>}>
      <p className="text-sm text-ink-600">{message}</p>
    </Modal>
  )
}

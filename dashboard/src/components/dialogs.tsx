import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Mail, Info } from 'lucide-react'
import { AmountInput, Button, Checkbox, ComboInput, Field, Input, Modal, PhoneInput, Select, Textarea, formatPostal } from './ui'
import { db, logActivity } from '@/lib/db'
import { invalidate, useCompany, useTable } from '@/lib/store'
import { isDemo } from '@/lib/supabase'
import type { Client, Invoice, PaymentMethod, Project } from '@/lib/types'
import { CLIENT_TYPES, GTA_CITIES, INSURERS, LOSS_TYPES, PAYMENT_METHODS, PROVINCES, SERVICES, money, today } from '@/lib/format'
import { JOB_TYPES, PAYER_TYPES, nextJobNumber, payerFor, payerLabel } from '@/lib/billing'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const emailsOk = (v?: string | null) => !v || v.split(',').every((e) => EMAIL_RE.test(e.trim()))

/* ── Client form ────────────────────────────────────────────────── */
export function ClientDialog({ open, onClose, client, initial, onSaved }: { open: boolean; onClose: () => void; client?: Client | null; initial?: Partial<Client>; onSaved?: (c: Client) => void }) {
  const [f, setF] = useState<Partial<Client>>({})
  const [busy, setBusy] = useState(false)
  const [showErr, setShowErr] = useState(false)
  const [sendPortal, setSendPortal] = useState(true)
  useEffect(() => {
    if (open) {
      setF(client ?? { type: 'private_owner', province: 'ON', city: 'Toronto', ...initial })
      setShowErr(false)
      setSendPortal(true)
    }
  }, [open, client, initial])
  const set = (k: keyof Client) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }))
  const val = (k: keyof Client) => (v: string) => setF((p) => ({ ...p, [k]: v }))
  const org = ['condo_corporation', 'coop', 'property_manager', 'commercial', 'institutional', 'insurer'].includes(f.type ?? '')
  const corp = f.type === 'condo_corporation' || f.type === 'coop'
  const managed = corp || f.type === 'property_manager' || f.type === 'condo_unit_owner'
  const nameLabel = f.type === 'condo_corporation' ? 'Corporation name' : f.type === 'coop' ? 'Co-operative name' : org ? 'Company / organization name' : 'Full name(s)'
  const contactMissing = !f.email?.trim() && !f.phone?.trim()
  const errs = { name: !f.name?.trim(), contact: contactMissing, email: !emailsOk(f.email) }
  const save = async () => {
    if (errs.name || errs.contact || errs.email) {
      setShowErr(true)
      return toast.error(errs.email && !errs.name && !errs.contact ? 'Check the email address' : 'Please fill in the required fields')
    }
    setBusy(true)
    try {
      const { id: _i, created_at: _c, updated_at: _u, portal_token: _t, portal_sent_at: _s, portal_viewed_at: _v, ...rest } = f as Client
      const row = client ? await db.update('clients', client.id, rest) : await db.insert('clients', rest)
      const email = row.email?.split(',')[0]?.trim()
      if (!client && sendPortal && email) {
        try {
          await db.invoke('send-email', { type: 'portal', id: row.id, to: email })
          toast.success('Client added', { description: `Their project page link was emailed to ${email}` })
        } catch (e) {
          toast.success('Client added')
          toast.error(`The project page link was not sent: ${(e as Error).message}`)
        }
      } else toast.success(client ? 'Client updated' : 'Client added')
      invalidate('clients')
      onSaved?.(row)
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={client ? 'Edit client' : 'New client'} subtitle={<>Fields marked <span className="text-red-500 font-semibold">*</span> are required.</>} width="max-w-xl" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save client</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Client type" required className="col-span-2 sm:col-span-1">
          <Select value={f.type} onChange={set('type')}>
            {Object.entries(CLIENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label={nameLabel} required error={showErr && errs.name} className="col-span-2 sm:col-span-1">
          <Input value={f.name ?? ''} onChange={set('name')} placeholder={f.type === 'condo_corporation' ? 'e.g. TSCC 2417' : org ? 'e.g. Acme Holdings Inc.' : 'e.g. Jane Smith'} autoFocus />
        </Field>
        {corp && <Field label={f.type === 'coop' ? 'Co-op registration #' : 'Corporation number'}><Input value={f.corporation_number ?? ''} onChange={set('corporation_number')} placeholder={f.type === 'coop' ? '' : 'TSCC No. 2417'} /></Field>}
        {managed && <Field label="Management company" className={corp ? '' : 'col-span-2'}><Input value={f.management_company ?? ''} onChange={set('management_company')} placeholder="e.g. FirstService Residential" /></Field>}
        <Field label="Contact person"><Input value={f.contact_name ?? ''} onChange={set('contact_name')} /></Field>
        <Field label="Contact title"><ComboInput listId="contact-titles" options={['Property Manager', 'Condominium Manager', 'Board President', 'Owner', 'Director', 'Facilities Manager', 'Adjuster', 'Office Manager']} value={f.contact_title ?? ''} onChange={set('contact_title')} placeholder={corp ? 'Property Manager' : ''} /></Field>
        <Field label="Email" required error={showErr && (errs.email ? 'Enter a valid email address' : errs.contact ? 'Add an email or a phone number' : false)}><Input type="email" inputMode="email" value={f.email ?? ''} onChange={set('email')} placeholder="name@email.com" /></Field>
        <Field label="Phone" required error={showErr && errs.contact && !errs.email ? 'Add an email or a phone number' : false} hint="Email or phone is required"><PhoneInput value={f.phone ?? ''} onValue={val('phone')} /></Field>
        <Field label="Street address" className="col-span-2"><Input value={f.address_line ?? ''} onChange={set('address_line')} placeholder="123 Main St, Unit 4" autoComplete="street-address" /></Field>
        <div className="col-span-2 grid grid-cols-3 gap-3">
          <Field label="City"><ComboInput listId="gta-cities" options={GTA_CITIES} value={f.city ?? ''} onChange={set('city')} /></Field>
          <Field label="Province">
            <Select value={f.province ?? 'ON'} onChange={set('province')}>
              {PROVINCES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label="Postal code"><Input value={f.postal_code ?? ''} onChange={(e) => val('postal_code')(formatPostal(e.target.value))} placeholder="M5V 2T6" /></Field>
        </div>
        <Field label="Notes" className="col-span-2"><Textarea rows={2} value={f.notes ?? ''} onChange={set('notes')} placeholder="Gate code, best time to call, insurer preferences…" /></Field>
        {!client && (
          <div className="col-span-2 rounded-lg border border-ink-150 bg-ink-50/60 px-3 py-2.5">
            <Checkbox
              checked={sendPortal && !!f.email?.trim()}
              onChange={setSendPortal}
              label="Email the client their project page link"
              description={f.email?.trim() ? 'A private page where they can follow progress, visits, photos, documents and invoices.' : 'Add an email address to send it.'}
            />
          </div>
        )}
      </div>
    </Modal>
  )
}

/* ── Project form ───────────────────────────────────────────────── */
export function ProjectDialog({ open, onClose, project, initial, onSaved }: { open: boolean; onClose: () => void; project?: Project | null; initial?: Partial<Project>; onSaved?: (p: Project) => void }) {
  const { data: clients } = useTable('clients')
  const { data: projects } = useTable('projects')
  const { company } = useCompany()
  const [f, setF] = useState<Partial<Project>>({})
  const [busy, setBusy] = useState(false)
  const [showErr, setShowErr] = useState(false)
  useEffect(() => {
    if (open) {
      setF(project ?? { status: 'active', start_date: today(), job_type: 'emergency', ...initial })
      setShowErr(false)
    }
  }, [open, project, initial])
  const num = (k: keyof Project) => (n: number | null) => setF((p) => ({ ...p, [k]: n }))
  const jobNo = f.job_number?.trim() ?? ''
  const dupJob = !!jobNo && projects.some((x) => x.id !== project?.id && x.job_number?.toLowerCase() === jobNo.toLowerCase())
  const errs = { name: !f.name?.trim(), client: !f.client_id, address: !f.loss_address?.trim(), adjEmail: !emailsOk(f.adjuster_email), job: dupJob || (!!project && !jobNo) }
  const suggestedPayer = payerFor({ ...f, payer_type: null }, clients.find((c) => c.id === f.client_id))
  const set = (k: keyof Project) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF((p) => ({ ...p, [k]: e.target.value === '' ? null : e.target.value }))
  const save = async () => {
    if (errs.name || errs.client || errs.address || errs.adjEmail || errs.job) {
      setShowErr(true)
      if (dupJob) return toast.error(`Job / file # ${jobNo} is already used by another project`)
      return toast.error(errs.adjEmail && !errs.name && !errs.client && !errs.address ? 'Check the adjuster email' : 'Please fill in the required fields')
    }
    setBusy(true)
    try {
      const { id: _i, created_at: _c, ...rest } = f as Project
      rest.job_number = jobNo || null
      const row = project ? await db.update('projects', project.id, rest) : await db.insert('projects', rest)
      invalidate('projects')
      toast.success(project ? 'Project updated' : `Project ${row.job_number ?? ''} created`)
      onSaved?.(row)
      onClose()
    } catch (e) {
      const msg = (e as Error).message
      toast.error(/job_number|duplicate key/i.test(msg) ? `Job / file # ${jobNo} is already used by another project` : msg)
    } finally {
      setBusy(false)
    }
  }
  const jt = JOB_TYPES.find((j) => j.value === f.job_type)
  return (
    <Modal open={open} onClose={onClose} title={project ? `Edit ${project.job_number}` : 'New project'} subtitle={<>Jobs tie together the client, claim, documents and invoices. <span className="text-red-500 font-semibold">*</span> required.</>} width="max-w-2xl" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save project</Button></>}>
      <div className="grid grid-cols-6 gap-3">
        <Field label="Job / file #" required={!!project} hint={project ? 'Unique to this project' : `Leave blank to use ${nextJobNumber(company)}`} error={showErr && errs.job ? (dupJob ? 'Already used by another project' : 'Required') : false} className="col-span-6 sm:col-span-2"><Input value={f.job_number ?? ''} onChange={set('job_number')} placeholder={nextJobNumber(company) || 'Auto'} className="font-mono" /></Field>
        <Field label="Project name" required error={showErr && errs.name} className="col-span-6 sm:col-span-4"><Input autoFocus value={f.name ?? ''} onChange={set('name')} placeholder="e.g. Basement flood & rebuild" /></Field>
        <Field label="Type of work" hint={jt?.hint} className="col-span-6 sm:col-span-4">
          <Select value={f.job_type ?? ''} onChange={set('job_type')}>
            <option value="">— Select —</option>
            {JOB_TYPES.map((j) => <option key={j.value} value={j.value}>{j.label}</option>)}
          </Select>
        </Field>
        <Field label="Status" className="col-span-6 sm:col-span-2">
          <Select value={f.status} onChange={set('status')}>
            {['lead', 'active', 'on_hold', 'completed', 'closed'].map((s) => <option key={s} value={s}>{s.replace('_', ' ').replace(/^\w/, (c) => c.toUpperCase())}</option>)}
          </Select>
        </Field>
        <Field label="Client" required error={showErr && errs.client} className="col-span-6 sm:col-span-3">
          <Select value={f.client_id ?? ''} onChange={set('client_id')}>
            <option value="">— Select client —</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Service" className="col-span-6 sm:col-span-3">
          <Select value={f.service_type ?? ''} onChange={set('service_type')}>
            <option value="">— Select —</option>
            {SERVICES.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </Field>
        <Field label="Loss / service address" required error={showErr && errs.address} className="col-span-6"><Input value={f.loss_address ?? ''} onChange={set('loss_address')} placeholder="Street, unit, city" /></Field>
        <Field label="Type of loss" className="col-span-6 sm:col-span-2">
          <Select value={f.loss_type ?? ''} onChange={set('loss_type')}>
            <option value="">— Select —</option>
            {LOSS_TYPES.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </Field>
        <Field label="Date of loss" className="col-span-3 sm:col-span-2"><Input type="date" value={f.date_of_loss ?? ''} max={today()} onChange={set('date_of_loss')} /></Field>
        <Field label="Start date" className="col-span-3 sm:col-span-2"><Input type="date" value={f.start_date ?? ''} onChange={set('start_date')} /></Field>
        <div className="col-span-6 pt-1 text-2xs font-semibold uppercase tracking-wider text-ink-400">Insurance claim</div>
        <Field label="Insurer" className="col-span-6 sm:col-span-2"><ComboInput listId="insurers-p" options={INSURERS} value={f.insurer ?? ''} onChange={set('insurer')} placeholder="Type or pick" /></Field>
        <Field label="Claim #" className="col-span-3 sm:col-span-2"><Input value={f.claim_number ?? ''} onChange={set('claim_number')} /></Field>
        <Field label="Policy #" className="col-span-3 sm:col-span-2"><Input value={f.policy_number ?? ''} onChange={set('policy_number')} /></Field>
        <Field label="Adjuster" className="col-span-6 sm:col-span-2"><Input value={f.adjuster_name ?? ''} onChange={set('adjuster_name')} /></Field>
        <Field label="Adjuster email" error={showErr && errs.adjEmail ? 'Enter a valid email address' : false} className="col-span-3 sm:col-span-2"><Input type="email" inputMode="email" value={f.adjuster_email ?? ''} onChange={set('adjuster_email')} /></Field>
        <Field label="Adjuster phone" className="col-span-3 sm:col-span-2"><PhoneInput value={f.adjuster_phone ?? ''} onValue={(v) => setF((p) => ({ ...p, adjuster_phone: v }))} /></Field>
        <Field label="Deductible (CAD)" className="col-span-2"><AmountInput value={f.deductible} onValue={num('deductible')} placeholder="1,000.00" /></Field>
        <Field label="PO / approval #" className="col-span-2"><Input value={f.po_number ?? ''} onChange={set('po_number')} /></Field>
        <Field label="Contract value (CAD)" className="col-span-2"><AmountInput value={f.contract_value} onValue={num('contract_value')} placeholder="25,000.00" /></Field>
        <div className="col-span-6 pt-1 text-2xs font-semibold uppercase tracking-wider text-ink-400">Billing</div>
        <Field label="Who pays" hint={`Sets the deposit rule. Auto: ${payerLabel(suggestedPayer)}`} className="col-span-6 sm:col-span-3">
          <Select value={f.payer_type ?? ''} onChange={set('payer_type')}>
            <option value="">Auto ({payerLabel(suggestedPayer)})</option>
            {PAYER_TYPES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </Select>
        </Field>
        <Field label="Xactimate estimate / file" hint="As named in Xactimate or XactAnalysis" className="col-span-6 sm:col-span-3"><Input value={f.xactimate_ref ?? ''} onChange={set('xactimate_ref')} /></Field>
        <div className="col-span-6 pt-1 text-2xs font-semibold uppercase tracking-wider text-ink-400">Where the job came from</div>
        <Field label="Referral source" hint="Shows up in Reports, so you can see which sources bring the most work" className="col-span-6 sm:col-span-3"><ComboInput listId="referral-sources" options={REFERRAL_SOURCES} value={f.referral_source ?? ''} onChange={set('referral_source')} placeholder="Type or pick" /></Field>
        <Field label="Referred by" hint="Name of the adjuster, broker, plumber or past client" className="col-span-6 sm:col-span-3"><Input value={f.referred_by ?? ''} onChange={set('referred_by')} /></Field>
        <Field label="Notes" className="col-span-6"><Textarea rows={2} value={f.notes ?? ''} onChange={set('notes')} /></Field>
      </div>
    </Modal>
  )
}

export const REFERRAL_SOURCES = ['Insurance adjuster', 'Insurance company program', 'Broker', 'Property manager', 'Plumber', 'Past client', 'Friend or family referral', 'Google search', 'Google Maps / reviews', 'Website', 'Social media', 'Realtor', 'Contractor', 'Repeat customer', 'Signage / truck', 'Other']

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
    if (!emailsOk(to) || !emailsOk(cc)) return toast.error('Check the email addresses')
    if (type === 'custom' && !subj.trim()) return toast.error('Subject is required')
    if (type === 'custom' && !msg.trim()) return toast.error('Write a message')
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
          <Field label="To" required hint="Separate several with commas" error={!emailsOk(to) ? 'Check the email address' : false}><Input type="email" inputMode="email" multiple value={to} onChange={(e) => setTo(e.target.value)} placeholder="client@email.com" /></Field>
          <Field label="CC" error={!emailsOk(cc) ? 'Check the email address' : false}><Input type="email" inputMode="email" multiple value={cc} onChange={(e) => setCc(e.target.value)} placeholder="adjuster@insurer.ca" /></Field>
        </div>
        <Field label="Subject" required={type === 'custom'} hint={type !== 'custom' ? 'Leave blank to use the default subject' : undefined}><Input value={subj} onChange={(e) => setSubj(e.target.value)} /></Field>
        <Field label="Message" required={type === 'custom'} hint={type !== 'custom' ? 'Optional. A friendly default message is used if left blank.' : undefined}>
          <Textarea rows={6} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={type === 'custom' ? 'Write your message…' : 'Hi …'} />
        </Field>
      </div>
    </Modal>
  )
}

/* ── Record payment ─────────────────────────────────────────────── */
export function PaymentDialog({ open, onClose, invoice }: { open: boolean; onClose: () => void; invoice: Invoice }) {
  const [amount, setAmount] = useState<number | null>(null)
  const [method, setMethod] = useState<PaymentMethod>('etransfer')
  const [date, setDate] = useState(today())
  const [ref, setRef] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) {
      setAmount(invoice.balance)
      setMethod('etransfer')
      setDate(today())
      setRef('')
      setNotes('')
    }
  }, [open, invoice.balance])
  const save = async () => {
    const amt = Number(amount)
    if (!amt) return toast.error('Enter an amount')
    if (!date) return toast.error('Enter the date received')
    if (amt > invoice.balance + 0.005) return toast.error(`That is more than the balance of ${money(invoice.balance)}`)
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
        <Field label="Amount (CAD)" required hint={<span className="flex gap-2">{[1, 0.5].map((r) => <button key={r} type="button" onClick={() => setAmount(Math.round(invoice.balance * r * 100) / 100)} className="text-copper-600 hover:underline">{r === 1 ? 'Full balance' : 'Half'}</button>)}</span>}><AmountInput value={amount} onValue={setAmount} /></Field>
        <Field label="Date received" required><Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Method" required>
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

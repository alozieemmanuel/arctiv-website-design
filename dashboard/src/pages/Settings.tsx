import { useEffect, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Building2, CreditCard, FileSignature, Mail, Users, Plug, CheckCircle2, CircleDashed, Save, Send, RefreshCw, Zap, AlertTriangle, Bell, UserPlus, ShieldCheck, Check } from 'lucide-react'
import { AmountInput, Avatar, Badge, Button, Card, ComboInput, Field, Input, Modal, PageHeader, PhoneInput, Select, Switch, Textarea, formatPostal } from '@/components/ui'
import { Confirm } from '@/components/dialogs'
import { ROLES, RANK, canManage, grantableRoles, isAdminRole, roleLabel, type Role } from '@/lib/roles'
import { db } from '@/lib/db'
import { invalidate, useCompany, useTable } from '@/lib/store'
import { isDemo } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import type { Company, Staff } from '@/lib/types'
import { cn } from '@/lib/cn'
import { AutomationSettings } from '@/components/AutomationSettings'
import { PhoneIntegration } from '@/components/PhoneIntegration'
import { NotificationSettings } from '@/components/NotificationSettings'
import { GTA_CITIES, PROVINCES, ago } from '@/lib/format'

const TABS = [
  { id: 'company', label: 'Company', icon: Building2 },
  { id: 'billing', label: 'Billing & payments', icon: CreditCard },
  { id: 'documents', label: 'Documents', icon: FileSignature },
  { id: 'email', label: 'Email & reminders', icon: Mail },
  { id: 'automations', label: 'Automations', icon: Zap },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'team', label: 'Team', icon: Users },
  { id: 'integrations', label: 'Integrations', icon: Plug },
] as const

export function Settings() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'company'
  const { company } = useCompany()
  const { staff } = useAuth()
  const [f, setF] = useState<Company | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (company && !f) setF(company)
  }, [company, f])
  if (!f) return null
  const isAdmin = isAdminRole(staff?.role)
  const set = (k: keyof Company) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((p) => (p ? { ...p, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value } : p))
  const flag = (k: keyof Company) => (v: boolean) => setF((p) => (p ? { ...p, [k]: v } : p))
  const val = (k: keyof Company) => (v: string) => setF((p) => (p ? { ...p, [k]: v } : p))
  const save = async () => {
    if (!f.company_name?.trim()) return toast.error('Company name is required')
    if (!f.email?.trim() || !f.phone?.trim()) return toast.error('Company email and phone are required')
    if (f.etransfer_enabled && !f.etransfer_email?.trim()) return toast.error('Add the e-Transfer email or turn e-Transfer off')
    if (f.bank_transfer_enabled && !(f.bank_account_name?.trim() && f.bank_institution_number?.trim() && f.bank_transit_number?.trim() && f.bank_account_number?.trim()))
      return toast.error('Add the account name, institution, transit and account numbers, or turn bank transfer off')
    setBusy(true)
    try {
      const { id: _id, ...rest } = f
      await db.update('company_settings', 1, rest)
      invalidate('company_settings')
      toast.success('Settings saved')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const personal = tab === 'notifications'
  const saveBtn = tab !== 'team' && tab !== 'integrations' && !personal && <Button variant="primary" icon={<Save className="w-3.5 h-3.5" />} loading={busy} onClick={save} disabled={!isAdmin}>Save changes</Button>

  return (
    <>
      <PageHeader title="Settings" subtitle="Company profile, payments, documents and team." actions={saveBtn} />
      <div className="grid grid-cols-1 lg:grid-cols-[200px_1fr] gap-6 items-start">
        {/* Phones: a row of icons; only the open section is named. Desktop: the full list. */}
        <div className="lg:sticky lg:top-20">
          <nav aria-label="Settings sections" className="grid grid-cols-8 gap-1 p-1 rounded-xl bg-ink-50 border border-ink-150 sm:flex sm:w-fit lg:flex-col lg:w-auto lg:p-0 lg:gap-0.5 lg:bg-transparent lg:border-0">
            {TABS.map((t) => {
              const on = tab === t.id
              return (
                <button
                  key={t.id}
                  onClick={() => setParams({ tab: t.id })}
                  aria-label={t.label}
                  aria-current={on ? 'page' : undefined}
                  title={t.label}
                  className={cn(
                    'h-10 flex items-center justify-center gap-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all duration-200 lg:h-9 lg:justify-start lg:px-3',
                    on
                      ? 'bg-white text-copper-600 shadow-sm ring-1 ring-ink-150 sm:px-3.5 lg:ring-0 lg:shadow-none lg:bg-copper-50/70'
                      : 'text-ink-500 hover:text-ink-900 hover:bg-white sm:w-10 lg:w-auto lg:hover:bg-ink-50',
                  )}
                >
                  <t.icon className={cn('w-[18px] h-[18px] lg:w-4 lg:h-4 shrink-0', on ? 'text-copper-600' : 'text-ink-400')} />
                  <span className={on ? 'hidden sm:inline' : 'hidden lg:inline'}>{t.label}</span>
                </button>
              )
            })}
          </nav>
          {(() => {
            const cur = TABS.find((t) => t.id === tab) ?? TABS[0]
            return <p className="sm:hidden mt-3 text-sm font-semibold text-ink-900 flex items-center gap-2"><cur.icon className="w-4 h-4 text-copper-600" />{cur.label}</p>
          })()}
        </div>
        <div className="space-y-4 max-w-3xl min-w-0">
          {tab === 'notifications' && <NotificationSettings />}
          {!isAdmin && !personal && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">Only owners, super admins and admins can change settings.</p>}
          {tab === 'company' && (
            <Card className="p-5">
              <h3 className="text-sm font-semibold">Company profile</h3>
              <p className="text-xs text-ink-500 mt-0.5 mb-4">Shown on every invoice, document and email. <span className="text-red-500 font-semibold">*</span> required.</p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Company name" required error={!f.company_name?.trim()}><Input value={f.company_name} onChange={set('company_name')} /></Field>
                <Field label="Legal name"><Input value={f.legal_name ?? ''} onChange={set('legal_name')} /></Field>
                <Field label="Tagline" className="col-span-2"><Input value={f.tagline ?? ''} onChange={set('tagline')} /></Field>
                <Field label="Email" required><Input type="email" value={f.email ?? ''} onChange={set('email')} /></Field>
                <Field label="Phone" required><PhoneInput value={f.phone ?? ''} onValue={val('phone')} /></Field>
                <Field label="Website"><Input value={f.website ?? ''} onChange={set('website')} /></Field>
                <Field label="HST registration #" hint="Required on invoices over $100 (CRA)"><Input value={f.hst_number ?? ''} onChange={set('hst_number')} placeholder="123456789 RT0001" /></Field>
                <Field label="Street address" className="col-span-2"><Input value={f.address_line ?? ''} onChange={set('address_line')} /></Field>
                <div className="col-span-2 grid grid-cols-3 gap-3">
                  <Field label="City"><ComboInput listId="company-city" options={GTA_CITIES} value={f.city ?? ''} onChange={set('city')} /></Field>
                  <Field label="Province"><Select value={f.province ?? 'ON'} onChange={set('province')}>{PROVINCES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                  <Field label="Postal code"><Input value={f.postal_code ?? ''} onChange={(e) => val('postal_code')(formatPostal(e.target.value))} placeholder="M5V 2T6" /></Field>
                </div>
                <Field label="Dashboard URL" hint="Public address of this dashboard, used in email links" className="col-span-2"><Input value={f.app_url ?? ''} onChange={set('app_url')} placeholder="https://arctiv.ca/dashboard" /></Field>
              </div>
            </Card>
          )}
          {tab === 'billing' && (
            <>
              <Card className="p-5">
                <h3 className="text-sm font-semibold mb-4">Numbering & defaults</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Field label="Invoice prefix"><Input value={f.invoice_prefix} onChange={set('invoice_prefix')} /></Field>
                  <Field label="Next invoice #"><Input type="number" value={f.next_invoice} onChange={set('next_invoice')} /></Field>
                  <Field label="Estimate prefix"><Input value={f.estimate_prefix} onChange={set('estimate_prefix')} /></Field>
                  <Field label="Next estimate #"><Input type="number" value={f.next_estimate} onChange={set('next_estimate')} /></Field>
                  <Field label="Default tax"><Select value={String(Number(f.default_tax_rate))} onChange={(e) => setF({ ...f, default_tax_rate: Number(e.target.value) })}><option value="13">HST 13% (ON)</option><option value="15">HST 15%</option><option value="5">GST 5%</option><option value="0">No tax</option></Select></Field>
                  <Field label="Payment terms"><Select value={String(f.default_terms_days)} onChange={(e) => setF({ ...f, default_terms_days: Number(e.target.value) })}>{[0, 7, 15, 30, 45, 60].map((n) => <option key={n} value={n}>{n ? `Net ${n}` : 'Due on receipt'}</option>)}</Select></Field>
                  <Field label="Job # prefix"><Input value={f.job_prefix} onChange={set('job_prefix')} /></Field>
                  <Field label="Next job #"><Input type="number" value={f.next_job} onChange={set('next_job')} /></Field>
                </div>
                <div className="grid grid-cols-1 gap-3 mt-3">
                  <Field label="Default invoice notes"><Textarea rows={2} value={f.default_invoice_notes ?? ''} onChange={set('default_invoice_notes')} /></Field>
                  <Field label="Default invoice terms"><Textarea rows={3} value={f.default_invoice_terms ?? ''} onChange={set('default_invoice_terms')} /></Field>
                  <Field label="Default estimate terms"><Textarea rows={3} value={f.default_estimate_terms ?? ''} onChange={set('default_estimate_terms')} /></Field>
                </div>
              </Card>
              <Card className="p-5">
                <h3 className="text-sm font-semibold">Overhead & profit</h3>
                <p className="text-xs text-ink-500 mt-0.5 mb-4">Added to the line-items subtotal before HST on new invoices and estimates, the same way Xactimate does. Each invoice can change them.</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Field label="Overhead %"><Input type="number" step="0.5" min="0" value={f.default_overhead_pct} onChange={set('default_overhead_pct')} /></Field>
                  <Field label="Profit %"><Input type="number" step="0.5" min="0" value={f.default_profit_pct} onChange={set('default_profit_pct')} /></Field>
                </div>
                <h3 className="text-sm font-semibold mt-6">Deposits & progress billing</h3>
                <p className="text-xs text-ink-500 mt-0.5 mb-4">Used for repairs and renovation estimates. Emergency work is billed on the signed work authorization instead.</p>
                <div className="grid grid-cols-3 gap-3">
                  <Field label="Private owner deposit %" hint="Before work begins"><Input type="number" min="0" max="100" value={f.private_deposit_pct} onChange={set('private_deposit_pct')} /></Field>
                  <Field label="Progress %" hint="As work progresses"><Input type="number" min="0" max="100" value={f.private_progress_pct} onChange={set('private_progress_pct')} /></Field>
                  <Field label="Final %" hint="After completion & sign-off"><Input type="number" min="0" max="100" value={f.private_final_pct} onChange={set('private_final_pct')} /></Field>
                  <Field label="Corporate / insurance jobs over" hint="Need a deposit above this"><AmountInput value={f.deposit_threshold} onValue={(n) => setF({ ...f, deposit_threshold: n ?? 0 })} /></Field>
                  <Field label="Their deposit %" hint="Confirm with management"><Input type="number" min="0" max="100" value={f.large_deposit_pct} onChange={set('large_deposit_pct')} /></Field>
                </div>
                <h3 className="text-sm font-semibold mt-6">Job costing & field</h3>
                <p className="text-xs text-ink-500 mt-0.5 mb-4">Crew hours on completed visits count as a job cost at this hourly rate (leave 0 to skip).</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <Field label="Crew labour cost / hour" hint="Wages + burden, not the billing rate"><AmountInput value={f.labour_cost_rate} onValue={(n) => setF({ ...f, labour_cost_rate: n ?? 0 })} /></Field>
                  <Field label="Drying log temperature"><Select value={f.temp_unit ?? 'F'} onChange={(e) => setF({ ...f, temp_unit: e.target.value as 'C' | 'F' })}><option value="F">°F</option><option value="C">°C</option></Select></Field>
                </div>
                {Number(f.private_deposit_pct) + Number(f.private_progress_pct) + Number(f.private_final_pct) !== 100 && <p className="text-2xs text-red-600 mt-2">Private-owner stages add up to {Number(f.private_deposit_pct) + Number(f.private_progress_pct) + Number(f.private_final_pct)}%. They should add up to 100%.</p>}
              </Card>
              <Card className="p-5 space-y-4">
                <h3 className="text-sm font-semibold">Payment methods</h3>
                <Switch checked={f.card_payments_enabled} onChange={flag('card_payments_enabled')} label="Card payments (Stripe)" description="Adds a Pay Now button to every invoice. Requires the Stripe keys in Supabase." />
                <Switch checked={f.etransfer_enabled} onChange={flag('etransfer_enabled')} label="Interac e-Transfer" description="Shows e-Transfer instructions on invoices" />
                {f.etransfer_enabled && (
                  <div className="grid grid-cols-1 gap-3 pl-0">
                    <Field label="e-Transfer email" required><Input type="email" value={f.etransfer_email ?? ''} onChange={set('etransfer_email')} /></Field>
                    <Field label="Instructions"><Textarea rows={2} value={f.etransfer_instructions ?? ''} onChange={set('etransfer_instructions')} /></Field>
                  </div>
                )}
                <Switch checked={!!f.bank_transfer_enabled} onChange={flag('bank_transfer_enabled')} label="Bank transfer / wire" description="Adds a wire transfer details page to unpaid invoices and shows the details on the Pay Now page" />
                {f.bank_transfer_enabled && (
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                    <Field label="Account name" required className="col-span-2 sm:col-span-3"><Input value={f.bank_account_name ?? ''} onChange={set('bank_account_name')} placeholder="Legal name on the account" /></Field>
                    <Field label="Bank" className="col-span-2 sm:col-span-3"><Input value={f.bank_name ?? ''} onChange={set('bank_name')} placeholder="e.g. TD Canada Trust" /></Field>
                    <Field label="Institution #" required className="col-span-1 sm:col-span-1"><Input inputMode="numeric" value={f.bank_institution_number ?? ''} onChange={set('bank_institution_number')} placeholder="004" className="font-mono" /></Field>
                    <Field label="Transit #" required className="col-span-1 sm:col-span-2"><Input inputMode="numeric" value={f.bank_transit_number ?? ''} onChange={set('bank_transit_number')} placeholder="12345" className="font-mono" /></Field>
                    <Field label="Account #" required className="col-span-2 sm:col-span-3"><Input inputMode="numeric" value={f.bank_account_number ?? ''} onChange={set('bank_account_number')} className="font-mono" /></Field>
                    <Field label="SWIFT / BIC" hint="For wires" className="col-span-2 sm:col-span-2"><Input value={f.bank_swift ?? ''} onChange={set('bank_swift')} className="font-mono uppercase" /></Field>
                    <Field label="Branch phone" className="col-span-2 sm:col-span-4"><Input type="tel" value={f.bank_branch_phone ?? ''} onChange={set('bank_branch_phone')} /></Field>
                    <Field label="Branch address" className="col-span-2 sm:col-span-6"><Input value={f.bank_address ?? ''} onChange={set('bank_address')} /></Field>
                    <Field label="Instructions" className="col-span-2 sm:col-span-6"><Textarea rows={2} value={f.bank_instructions ?? ''} onChange={set('bank_instructions')} placeholder="Please put the invoice number in the payment reference." /></Field>
                  </div>
                )}
                <Switch checked={f.cheque_enabled} onChange={flag('cheque_enabled')} label="Cheque" />
                {f.cheque_enabled && <Field label="Cheques payable to"><Input value={f.cheque_payable_to ?? ''} onChange={set('cheque_payable_to')} /></Field>}
              </Card>
            </>
          )}
          {tab === 'documents' && (
            <Card className="p-5">
              <h3 className="text-sm font-semibold mb-4">Work authorizations & certificates</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Field label="WA prefix"><Input value={f.wa_prefix} onChange={set('wa_prefix')} /></Field>
                <Field label="Next WA #"><Input type="number" value={f.next_wa} onChange={set('next_wa')} /></Field>
                <Field label="Certificate prefix"><Input value={f.cos_prefix} onChange={set('cos_prefix')} /></Field>
                <Field label="Next certificate #"><Input type="number" value={f.next_cos} onChange={set('next_cos')} /></Field>
              </div>
              <Field label="Consumer cancellation notice (homeowners, unit owners, landlords, tenants)" className="mt-3" hint="Printed on private-owner work authorizations when enabled. Based on Ontario's 10-day cooling-off rule for agreements signed at the consumer's home. Have your lawyer review this wording.">
                <Textarea rows={5} value={f.consumer_notice ?? ''} onChange={set('consumer_notice')} />
              </Field>
              <Field label="Emergency work notice" className="mt-3" hint="Printed on work authorizations marked “Start immediately”. Explains that emergency work already done must be paid for, even if the client cancels. Have your lawyer review this wording.">
                <Textarea rows={5} value={f.emergency_notice ?? ''} onChange={set('emergency_notice')} />
              </Field>
            </Card>
          )}
          {tab === 'email' && (
            <Card className="p-5 space-y-4">
              <h3 className="text-sm font-semibold">Email</h3>
              <p className="text-xs text-ink-500 -mt-2">Emails are sent from contact@arctiv.ca through Google Workspace. See Integrations for setup.</p>
              <Field label="Email signature"><Textarea rows={3} value={f.email_signature ?? ''} onChange={set('email_signature')} /></Field>
              <div className="h-px bg-ink-100" />
              <Switch checked={f.reminders_enabled} onChange={flag('reminders_enabled')} label="Automatic payment reminders" description="Emails clients before and after the due date (per invoice toggle available)" />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Days before due date"><Select value={String(f.reminder_days_before)} onChange={(e) => setF({ ...f, reminder_days_before: Number(e.target.value) })}>{[0, 1, 2, 3, 5, 7].map((n) => <option key={n} value={n}>{n ? `${n} day${n > 1 ? 's' : ''} before` : 'No reminder before'}</option>)}</Select></Field>
                <Field label="Days after due date" hint="Comma separated, e.g. 1, 7, 14">
                  <Input value={(f.reminder_days_after ?? []).join(', ')} onChange={(e) => setF({ ...f, reminder_days_after: e.target.value.split(',').map((x) => parseInt(x.trim())).filter((n) => !isNaN(n)) })} />
                </Field>
              </div>
            </Card>
          )}
          {tab === 'automations' && <AutomationSettings f={f} setF={setF} />}
          {tab === 'team' && <Team />}
          {tab === 'integrations' && <><Integrations /><PhoneIntegration /></>}
        </div>
      </div>
    </>
  )
}

function Team() {
  const { data: staff } = useTable('staff')
  const { staff: me } = useAuth()
  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState<Staff | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const canInvite = isAdminRole(me?.role)
  const sorted = [...staff].sort((a, b) => RANK[b.role] - RANK[a.role] || (a.full_name || a.email).localeCompare(b.full_name || b.email))

  const update = async (s: Staff, patch: Partial<Staff>, msg: string) => {
    try {
      await db.update('staff', s.id, patch)
      invalidate('staff')
      toast.success(msg)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const call = async (s: Staff, action: 'resend' | 'remove', msg: string) => {
    setBusyId(s.id)
    try {
      await db.invoke('team', { action, id: s.id })
      invalidate('staff')
      toast.success(msg)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <Card>
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
          <div>
            <h3 className="text-sm font-semibold">Team</h3>
            <p className="text-xs text-ink-500 mt-0.5">Invite people by email. They get a link from contact@arctiv.ca, verify their email and choose their own password.</p>
          </div>
          {canInvite && <Button variant="primary" size="sm" icon={<UserPlus className="w-3.5 h-3.5" />} onClick={() => setInviting(true)}>Invite member</Button>}
        </div>
        <div className="overflow-x-auto">
          <table className="table-cards w-full">
            <thead><tr><th className="th">Member</th><th className="th">Role</th><th className="th">Status</th><th className="th text-right">Actions</th></tr></thead>
            <tbody>
              {sorted.map((s) => {
                const manage = canManage(me, s)
                const invited = !s.joined_at && !!s.invited_at
                return (
                  <tr key={s.id}>
                    <td className="td"><div className="flex items-center gap-2.5"><Avatar name={s.full_name || s.email} /><div className="min-w-0"><div className="font-medium truncate">{s.full_name || s.email}{s.id === me?.id && <span className="text-ink-400 font-normal"> (you)</span>}</div><div className="text-xs text-ink-500 truncate">{s.email}</div></div></div></td>
                    <td className="td w-44">
                      {manage ? (
                        <Select value={s.role} onChange={(e) => update(s, { role: e.target.value as Role }, `${s.full_name || s.email} is now ${roleLabel(e.target.value)}`)} className="h-7 text-xs" aria-label={`Role for ${s.email}`}>
                          {grantableRoles(me?.role).map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                        </Select>
                      ) : (
                        <span className={cn('text-xs font-medium', s.role === 'owner' ? 'text-copper-700' : 'text-ink-700')}>{roleLabel(s.role)}</span>
                      )}
                    </td>
                    <td className="td w-40">
                      {invited ? (
                        <div><Badge tone="blue" dot>Invited</Badge><div className="text-2xs text-ink-400 mt-1">Sent {ago(s.invited_at!)}</div></div>
                      ) : s.active ? <Badge tone="green" dot>Active</Badge> : <Badge tone="amber" dot>{s.joined_at && s.role !== 'member' ? 'No access' : 'Waiting for approval'}</Badge>}
                    </td>
                    <td className="td text-right whitespace-nowrap">
                      {manage && (
                        <div className="inline-flex items-center gap-3 text-xs">
                          {invited ? (
                            <>
                              <button className="text-copper-600 hover:underline disabled:opacity-50" disabled={busyId === s.id} onClick={() => call(s, 'resend', `Invitation sent again to ${s.email}`)}>Resend</button>
                              <button className="text-red-600 hover:underline disabled:opacity-50" disabled={busyId === s.id} onClick={() => setRemoving(s)}>Cancel invite</button>
                            </>
                          ) : (
                            <>
                              <button className="text-copper-600 hover:underline" onClick={() => update(s, { active: !s.active }, s.active ? `Access paused for ${s.email}` : `${s.email} can now sign in`)}>{s.active ? 'Pause access' : 'Approve'}</button>
                              <button className="text-red-600 hover:underline disabled:opacity-50" disabled={busyId === s.id} onClick={() => setRemoving(s)}>Remove</button>
                            </>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-5">
        <h3 className="text-sm font-semibold">Access levels</h3>
        <p className="text-xs text-ink-500 mt-0.5 mb-4">Nobody can give a level above their own or change someone above them, and Arctiv Hub always keeps at least one owner.</p>
        <div className="grid sm:grid-cols-2 gap-3">
          {ROLES.map((r) => (
            <div key={r.value} className={cn('rounded-xl border p-3.5', r.value === me?.role ? 'border-copper-300 bg-copper-50/40' : 'border-ink-150')}>
              <div className="flex items-center gap-2"><ShieldCheck className={cn('w-4 h-4', r.value === 'owner' ? 'text-copper-500' : 'text-ink-400')} /><span className="text-sm font-semibold text-ink-900">{r.label}</span>{r.value === me?.role && <span className="text-2xs text-copper-700 font-medium">You</span>}</div>
              <p className="text-xs text-ink-600 mt-1.5">{r.summary}</p>
              <ul className="mt-2 space-y-1">{r.can.map((c) => <li key={c} className="flex gap-1.5 text-2xs text-ink-500"><Check className="w-3 h-3 mt-0.5 text-emerald-500 shrink-0" />{c}</li>)}</ul>
            </div>
          ))}
        </div>
      </Card>

      <InviteDialog open={inviting} onClose={() => setInviting(false)} />
      <Confirm
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={removing?.joined_at ? `Remove ${removing.full_name || removing.email}?` : `Cancel the invitation for ${removing?.email}?`}
        message={removing?.joined_at ? 'They will no longer be able to sign in. Clients, documents and invoices they created stay in Arctiv Hub.' : 'The link in their email will stop working. You can invite them again later.'}
        confirmLabel={removing?.joined_at ? 'Remove' : 'Cancel invite'}
        onConfirm={async () => { if (removing) await call(removing, 'remove', removing.joined_at ? `${removing.email} was removed` : 'Invitation cancelled') }}
      />
    </>
  )
}

function InviteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { staff: me } = useAuth()
  const roles = grantableRoles(me?.role)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('member')
  const [busy, setBusy] = useState(false)
  const [tried, setTried] = useState(false)
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  const close = () => { setName(''); setEmail(''); setRole('member'); setTried(false); onClose() }
  const send = async () => {
    setTried(true)
    if (!emailOk) return
    setBusy(true)
    try {
      await db.invoke('team', { action: 'invite', email: email.trim(), full_name: name.trim(), role })
      invalidate('staff')
      toast.success(`Invitation sent to ${email.trim()}`)
      close()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const picked = ROLES.find((r) => r.value === role)
  return (
    <Modal
      open={open}
      onClose={close}
      title="Invite a team member"
      subtitle="They'll get an email from contact@arctiv.ca to verify their address and finish signing up."
      footer={<><Button variant="ghost" onClick={close}>Cancel</Button><Button variant="primary" icon={<Send className="w-3.5 h-3.5" />} loading={busy} onClick={send}>Send invitation</Button></>}
    >
      <div className="space-y-3">
        <Field label="Full name" hint="Optional. They can change it when they join."><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Arctiv Services" autoFocus /></Field>
        <Field label="Email" required error={tried && !emailOk ? 'Enter a valid email address' : undefined}><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@arctiv.ca" onKeyDown={(e) => e.key === 'Enter' && send()} /></Field>
        <Field label="Access level" required>
          <Select value={role} onChange={(e) => setRole(e.target.value as Role)}>{roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select>
        </Field>
        {picked && <p className="text-xs text-ink-600 bg-ink-50 rounded-lg px-3 py-2">{picked.summary}</p>}
      </div>
    </Modal>
  )
}

type Status = 'ok' | 'off' | 'error' | 'checking'
interface IntegrationStatus {
  email: { configured: boolean; ok: boolean; account: string | null; error: string | null; last_sent: { created_at: string; status: string } | null }
  stripe: { configured: boolean; ok: boolean; mode: 'live' | 'test' | null; webhook: boolean; account: string | null; error: string | null }
  website: { ok: boolean; last_inquiry: string | null }
  app_url: string
  checked_at: string
}

const STATUS_BADGE: Record<Status, { tone: 'green' | 'gray' | 'red' | 'blue'; label: string }> = {
  ok: { tone: 'green', label: 'Connected' },
  off: { tone: 'gray', label: 'Not set up' },
  error: { tone: 'red', label: 'Needs attention' },
  checking: { tone: 'blue', label: 'Checking…' },
}

function Integrations() {
  const { session } = useAuth()
  const [data, setData] = useState<IntegrationStatus | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)

  const check = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      setData(await db.invoke<IntegrationStatus>('integrations', { action: 'status' }))
    } catch (e) {
      setLoadError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    check()
  }, [])

  const sendTest = async () => {
    setSending(true)
    try {
      const r = await db.invoke<{ to: string }>('integrations', { action: 'test-email' })
      toast.success(`Test email sent to ${r.to}`)
      check()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  const st = (ok?: boolean, configured?: boolean): Status => (loading && !data ? 'checking' : ok ? 'ok' : configured ? 'error' : 'off')
  const e = data?.email
  const s = data?.stripe
  const me = session?.user?.email

  const items: { k: string; title: string; status: Status; detail: ReactNode; setup?: ReactNode; action?: ReactNode }[] = [
    {
      k: 'supabase',
      title: 'Supabase database',
      status: isDemo ? 'off' : 'ok',
      detail: isDemo ? 'Demo mode: data is stored in this browser only.' : 'Project ujsyjjfpqpacqeqfgpgo. Data is protected with row-level security, so only active staff can read it.',
    },
    {
      k: 'email',
      title: 'Google Workspace email',
      status: st(e?.ok, e?.configured),
      detail: e?.ok ? (
        <>
          Sending as <span className="font-medium text-ink-700">{e.account}</span>. Gmail accepted the login.
          {e.last_sent && <> Last email {ago(e.last_sent.created_at)}{e.last_sent.status !== 'sent' && ' (failed)'}.</>}
        </>
      ) : e?.configured ? (
        <span className="text-red-600">{e.error}</span>
      ) : (
        'Invoices, documents and reminders are emailed from contact@arctiv.ca.'
      ),
      setup: !e?.configured && (
        <>Create an App Password for contact@arctiv.ca (Google Account → Security → 2-Step Verification → App passwords), then add Supabase Edge Function secrets <code>SMTP_USER</code> and <code>SMTP_PASS</code>.</>
      ),
      action: e?.ok && (
        <Button size="xs" icon={<Send className="w-3.5 h-3.5" />} loading={sending} onClick={sendTest} title={me ? `Sends to ${me}` : undefined}>
          Send test email
        </Button>
      ),
    },
    {
      k: 'stripe',
      title: 'Stripe card payments',
      status: st(s?.ok && s.webhook, s?.configured),
      detail: s?.ok ? (
        <>
          {s.account ? <>Account <span className="font-medium text-ink-700">{s.account}</span>, </> : null}
          {s.mode === 'live' ? 'live mode' : 'test mode (no real charges)'}.
          {s.webhook ? ' Payments are recorded automatically.' : <span className="text-red-600"> Webhook secret missing, so paid invoices won’t update. Add STRIPE_WEBHOOK_SECRET.</span>}
        </>
      ) : s?.configured ? (
        <span className="text-red-600">{s.error}</span>
      ) : (
        'Clients pay invoices by card from the Pay Now button. Until this is set up, invoices show your e-Transfer and cheque details instead.'
      ),
      setup: !s?.configured && (
        <>Add Supabase secrets <code>STRIPE_SECRET_KEY</code> and <code>STRIPE_WEBHOOK_SECRET</code>, and point a Stripe webhook (checkout.session.completed) to <code>/functions/v1/stripe-webhook</code>.</>
      ),
    },
    {
      k: 'website',
      title: 'Website contact form',
      status: isDemo ? 'off' : loading && !data ? 'checking' : 'ok',
      detail: (
        <>
          Inquiries from arctiv.ca/contact arrive in Inquiries and notify contact@arctiv.ca.
          {data && (data.website.last_inquiry ? <> Last inquiry {ago(data.website.last_inquiry)}.</> : ' No inquiries yet.')}
        </>
      ),
    },
  ]

  return (
    <Card>
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-ink-100">
        <p className="text-xs text-ink-500">
          {loadError ? <span className="text-red-600">Couldn’t check: {loadError}</span> : data ? <>Checked {Date.now() - new Date(data.checked_at).getTime() < 60000 ? 'just now' : ago(data.checked_at)}</> : 'Checking connections…'}
        </p>
        <Button size="xs" variant="ghost" icon={<RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />} onClick={check} disabled={loading}>
          Re-check
        </Button>
      </div>
      <div className="divide-y divide-ink-100">
        {items.map((it) => {
          const b = STATUS_BADGE[it.status]
          return (
            <div key={it.k} className="flex gap-3 p-4">
              {it.status === 'ok' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
              ) : it.status === 'error' ? (
                <AlertTriangle className="w-5 h-5 text-red-500 shrink-0" />
              ) : (
                <CircleDashed className={cn('w-5 h-5 text-ink-300 shrink-0', it.status === 'checking' && 'animate-spin')} />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink-900 flex items-center gap-2 flex-wrap">
                  {it.title}
                  <Badge tone={b.tone}>{b.label}</Badge>
                  {it.k === 'stripe' && s?.ok && <Badge tone={s.mode === 'live' ? 'navy' : 'amber'}>{s.mode === 'live' ? 'Live' : 'Test mode'}</Badge>}
                </p>
                <p className="text-xs text-ink-500 mt-1 leading-relaxed">{it.detail}</p>
                {it.setup && <p className="text-xs text-ink-500 mt-1.5 leading-relaxed [&_code]:text-ink-700 [&_code]:bg-ink-50 [&_code]:px-1 [&_code]:rounded">{it.setup}</p>}
              </div>
              {it.action && <div className="shrink-0 self-center">{it.action}</div>}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Building2, CreditCard, FileSignature, Mail, Users, Plug, CheckCircle2, CircleDashed, Save } from 'lucide-react'
import { Avatar, Badge, Button, Card, Field, Input, PageHeader, Select, Switch, Textarea } from '@/components/ui'
import { db } from '@/lib/db'
import { invalidate, useCompany, useTable } from '@/lib/store'
import { isDemo, supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import type { Company } from '@/lib/types'
import { cn } from '@/lib/cn'

const TABS = [
  { id: 'company', label: 'Company', icon: Building2 },
  { id: 'billing', label: 'Billing & payments', icon: CreditCard },
  { id: 'documents', label: 'Documents', icon: FileSignature },
  { id: 'email', label: 'Email & reminders', icon: Mail },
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
  const isAdmin = staff?.role === 'owner' || staff?.role === 'admin'
  const set = (k: keyof Company) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((p) => (p ? { ...p, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value } : p))
  const flag = (k: keyof Company) => (v: boolean) => setF((p) => (p ? { ...p, [k]: v } : p))
  const save = async () => {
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
  const saveBtn = tab !== 'team' && tab !== 'integrations' && <Button variant="primary" icon={<Save className="w-3.5 h-3.5" />} loading={busy} onClick={save} disabled={!isAdmin}>Save changes</Button>

  return (
    <>
      <PageHeader title="Settings" subtitle="Company profile, payments, documents and team." actions={saveBtn} />
      <div className="grid grid-cols-1 lg:grid-cols-[200px_1fr] gap-6 items-start">
        <nav className="flex lg:flex-col gap-0.5 overflow-x-auto">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setParams({ tab: t.id })} className={cn('nav-link whitespace-nowrap', tab === t.id && 'active')}>
              <t.icon className="w-4 h-4 text-ink-400" />
              {t.label}
            </button>
          ))}
        </nav>
        <div className="space-y-4 max-w-3xl">
          {!isAdmin && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">Only owners and admins can change settings.</p>}
          {tab === 'company' && (
            <Card className="p-5">
              <h3 className="text-sm font-semibold mb-4">Company profile</h3>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Company name"><Input value={f.company_name} onChange={set('company_name')} /></Field>
                <Field label="Legal name"><Input value={f.legal_name ?? ''} onChange={set('legal_name')} /></Field>
                <Field label="Tagline" className="col-span-2"><Input value={f.tagline ?? ''} onChange={set('tagline')} /></Field>
                <Field label="Email"><Input value={f.email ?? ''} onChange={set('email')} /></Field>
                <Field label="Phone"><Input value={f.phone ?? ''} onChange={set('phone')} /></Field>
                <Field label="Website"><Input value={f.website ?? ''} onChange={set('website')} /></Field>
                <Field label="HST registration #" hint="Required on invoices over $100 (CRA)"><Input value={f.hst_number ?? ''} onChange={set('hst_number')} placeholder="123456789 RT0001" /></Field>
                <Field label="Street address" className="col-span-2"><Input value={f.address_line ?? ''} onChange={set('address_line')} /></Field>
                <div className="col-span-2 grid grid-cols-3 gap-3">
                  <Field label="City"><Input value={f.city ?? ''} onChange={set('city')} /></Field>
                  <Field label="Province"><Input value={f.province ?? ''} onChange={set('province')} /></Field>
                  <Field label="Postal code"><Input value={f.postal_code ?? ''} onChange={set('postal_code')} /></Field>
                </div>
                <Field label="Hub URL" hint="Public address of this app, used in email links (e.g. https://hub.arctiv.ca)" className="col-span-2"><Input value={f.app_url ?? ''} onChange={set('app_url')} placeholder="https://hub.arctiv.ca" /></Field>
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
                  <Field label="Default tax %"><Input type="number" value={f.default_tax_rate} onChange={set('default_tax_rate')} /></Field>
                  <Field label="Payment terms (days)"><Input type="number" value={f.default_terms_days} onChange={set('default_terms_days')} /></Field>
                  <Field label="Job # prefix"><Input value={f.job_prefix} onChange={set('job_prefix')} /></Field>
                  <Field label="Next job #"><Input type="number" value={f.next_job} onChange={set('next_job')} /></Field>
                </div>
                <div className="grid grid-cols-1 gap-3 mt-3">
                  <Field label="Default invoice notes"><Textarea rows={2} value={f.default_invoice_notes ?? ''} onChange={set('default_invoice_notes')} /></Field>
                  <Field label="Default invoice terms"><Textarea rows={3} value={f.default_invoice_terms ?? ''} onChange={set('default_invoice_terms')} /></Field>
                  <Field label="Default estimate terms"><Textarea rows={3} value={f.default_estimate_terms ?? ''} onChange={set('default_estimate_terms')} /></Field>
                </div>
              </Card>
              <Card className="p-5 space-y-4">
                <h3 className="text-sm font-semibold">Payment methods</h3>
                <Switch checked={f.card_payments_enabled} onChange={flag('card_payments_enabled')} label="Card payments (Stripe)" description="Adds a Pay Now button to every invoice. Requires the Stripe keys in Supabase." />
                <Switch checked={f.etransfer_enabled} onChange={flag('etransfer_enabled')} label="Interac e-Transfer" description="Shows e-Transfer instructions on invoices" />
                {f.etransfer_enabled && (
                  <div className="grid grid-cols-1 gap-3 pl-0">
                    <Field label="e-Transfer email"><Input value={f.etransfer_email ?? ''} onChange={set('etransfer_email')} /></Field>
                    <Field label="Instructions"><Textarea rows={2} value={f.etransfer_instructions ?? ''} onChange={set('etransfer_instructions')} /></Field>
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
              <Field label="Consumer cancellation notice (private owners)" className="mt-3" hint="Printed on private-owner work authorizations when enabled. Based on Ontario's 10-day cooling-off rule for agreements signed at the consumer's home. Have your lawyer review this wording.">
                <Textarea rows={5} value={f.consumer_notice ?? ''} onChange={set('consumer_notice')} />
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
                <Field label="Days before due date"><Input type="number" value={f.reminder_days_before} onChange={set('reminder_days_before')} /></Field>
                <Field label="Days after due date" hint="Comma separated, e.g. 1, 7, 14">
                  <Input value={(f.reminder_days_after ?? []).join(', ')} onChange={(e) => setF({ ...f, reminder_days_after: e.target.value.split(',').map((x) => parseInt(x.trim())).filter((n) => !isNaN(n)) })} />
                </Field>
              </div>
            </Card>
          )}
          {tab === 'team' && <Team isAdmin={isAdmin} />}
          {tab === 'integrations' && <Integrations />}
        </div>
      </div>
    </>
  )
}

function Team({ isAdmin }: { isAdmin: boolean }) {
  const { data: staff } = useTable('staff')
  const { staff: me } = useAuth()
  const update = async (id: string, patch: Record<string, unknown>) => {
    try {
      await db.update('staff', id, patch)
      invalidate('staff')
      toast.success('Team member updated')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  return (
    <Card>
      <div className="px-5 pt-4 pb-3">
        <h3 className="text-sm font-semibold">Team</h3>
        <p className="text-xs text-ink-500 mt-0.5">People sign up from the login page. Anyone with an @arctiv.ca email is approved automatically; approve everyone else here.</p>
      </div>
      <table className="w-full">
        <thead><tr><th className="th">Member</th><th className="th">Role</th><th className="th">Access</th></tr></thead>
        <tbody>
          {staff.map((s) => (
            <tr key={s.id}>
              <td className="td"><div className="flex items-center gap-2.5"><Avatar name={s.full_name || s.email} /><div><div className="font-medium">{s.full_name}{s.id === me?.id && <span className="text-ink-400 font-normal"> (you)</span>}</div><div className="text-xs text-ink-500">{s.email}</div></div></div></td>
              <td className="td w-40">
                <Select value={s.role} disabled={!isAdmin || s.id === me?.id} onChange={(e) => update(s.id, { role: e.target.value })} className="h-7 text-xs">
                  <option value="owner">Owner</option><option value="admin">Admin</option><option value="member">Member</option>
                </Select>
              </td>
              <td className="td w-40">
                {s.active ? <Badge tone="green" dot>Active</Badge> : <Badge tone="amber" dot>Pending</Badge>}
                {isAdmin && s.id !== me?.id && <button className="ml-2 text-xs text-copper-600 hover:underline" onClick={() => update(s.id, { active: !s.active })}>{s.active ? 'Revoke' : 'Approve'}</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

function Integrations() {
  const [checks, setChecks] = useState<Record<string, boolean | null>>({ supabase: !isDemo, email: null, stripe: null })
  useEffect(() => {
    if (!supabase) return
    supabase.from('email_log').select('status').order('created_at', { ascending: false }).limit(1).then(({ data }) => setChecks((c) => ({ ...c, email: data?.length ? data[0].status === 'sent' : null })))
    supabase.from('payments').select('id').eq('method', 'card').limit(1).then(({ data }) => setChecks((c) => ({ ...c, stripe: data?.length ? true : null })))
  }, [])
  const items = [
    { k: 'supabase', title: 'Supabase database', body: 'Stores everything securely with row-level security. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your hosting environment.' },
    { k: 'email', title: 'Google Workspace email (contact@arctiv.ca)', body: 'Create an App Password for contact@arctiv.ca (Google Account → Security → 2-Step Verification → App passwords), then add Supabase secrets SMTP_USER=contact@arctiv.ca and SMTP_PASS=<app password>.' },
    { k: 'stripe', title: 'Stripe card payments', body: 'Add Supabase secrets STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET, and point a Stripe webhook (checkout.session.completed) to /functions/v1/stripe-webhook.' },
    { k: 'website', title: 'Website contact form', body: 'arctiv.ca posts inquiries to the submit-inquiry function. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY on the website deployment too.' },
  ]
  return (
    <Card className="divide-y divide-ink-100">
      {items.map((it) => {
        const ok = checks[it.k]
        return (
          <div key={it.k} className="flex gap-3 p-4">
            {ok ? <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" /> : <CircleDashed className="w-5 h-5 text-ink-300 shrink-0" />}
            <div>
              <p className="text-sm font-semibold text-ink-900 flex items-center gap-2">{it.title}{ok ? <Badge tone="green">Connected</Badge> : ok === false ? <Badge tone="red">Error</Badge> : null}</p>
              <p className="text-xs text-ink-500 mt-1 leading-relaxed">{it.body}</p>
            </div>
          </div>
        )
      })}
      <div className="p-4 text-xs text-ink-500">Full setup steps are in <code className="text-ink-700">dashboard/README.md</code> in the repository.</div>
    </Card>
  )
}

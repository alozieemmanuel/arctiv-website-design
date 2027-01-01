import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { PdfButton } from '@/components/PdfButton'
import { FitWidth } from '@/components/FitWidth'
import { pdfName } from '@/lib/pdf'
import { Plus, ClipboardSignature, BadgeCheck, ArrowLeft, Save, Send, Pencil, Link2, ExternalLink, MoreHorizontal, Trash2, Ban, Copy, ShieldCheck, CheckCircle2 } from 'lucide-react'
import { AmountInput, Button, Card, Checkbox, ComboInput, Dropdown, Empty, Field, Input, MenuItem, PageHeader, SearchInput, Select, Tabs, Textarea } from '@/components/ui'
import { StatusBadge } from '@/components/StatusBadge'
import { Confirm, SendDialog } from '@/components/dialogs'
import { SignDialog } from '@/components/SignaturePad'
import { SignedDocument, docRoles } from '@/components/docs/SignedDocument'
import { FIELD_LABEL, PROPERTY_TYPES, PT, SIGNER_TITLES, SIGNING_CAPACITY, VARIANT_FOR_CLIENT, clientRoles, docPartyName, propertyType, roleLabel, type PartyField } from '@/lib/propertyTypes'
import { Timeline, publicUrl } from './InvoiceView'
import { db, logActivity } from '@/lib/db'
import { invalidate, useCompany, useTable } from '@/lib/store'
import { INSURERS, LOSS_TYPES, ago, fmtDate, today } from '@/lib/format'
import type { Doc, DocData, DocKind, DocVariant } from '@/lib/types'
import { cn } from '@/lib/cn'

const META: Record<DocKind, { title: string; plural: string; path: string; icon: typeof BadgeCheck; blurb: string }> = {
  work_authorization: { title: 'Work Authorization', plural: 'Work Authorizations', path: 'authorizations', icon: ClipboardSignature, blurb: 'Authorization to start mitigation or repairs, with optional insurer direction.' },
  certificate: { title: 'Certificate of Satisfaction', plural: 'Certificates of Satisfaction', path: 'certificates', icon: BadgeCheck, blurb: 'Completion sign-off and direction of payment to the insurer.' },
}

const docName = (d: Doc) => docPartyName(d)

/* ── List ──────────────────────────────────────────────────────── */
export function DocumentList({ kind }: { kind: DocKind }) {
  const nav = useNavigate()
  const m = META[kind]
  const { data, loading } = useTable('documents')
  const [tab, setTab] = useState('all')
  const [q, setQ] = useState('')
  const all = data.filter((d) => d.kind === kind)
  const rows = all
    .filter((d) => tab === 'all' || (tab === 'pending' ? ['sent', 'viewed'].includes(d.status) : d.status === tab))
    .filter((d) => !q || [d.number, docName(d), d.data.loss_address, d.data.service_address, d.data.claim_number].some((v) => v?.toLowerCase().includes(q.toLowerCase())))

  return (
    <>
      <PageHeader title={m.plural} subtitle={m.blurb} actions={<Button variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => nav(`/${m.path}/new`)}>New {m.title.toLowerCase()}</Button>} />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-ink-100">
          <Tabs value={tab} onChange={setTab} items={[{ value: 'all', label: 'All', count: all.length }, { value: 'draft', label: 'Draft' }, { value: 'pending', label: 'Awaiting signature', count: all.filter((d) => ['sent', 'viewed'].includes(d.status)).length }, { value: 'signed', label: 'Signed' }]} />
          <SearchInput value={q} onChange={setQ} placeholder="Number, name, address, claim…" className="w-full sm:w-64" />
        </div>
        {!loading && rows.length === 0 ? (
          <Empty icon={<m.icon className="w-5 h-5" />} title={`No ${m.plural.toLowerCase()} here`} action={<Button variant="primary" onClick={() => nav(`/${m.path}/new`)}>Create one</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-cards w-full">
              <thead><tr><th className="th">Number</th><th className="th">Client</th><th className="th">Type</th><th className="th hidden lg:table-cell">Address</th><th className="th hidden md:table-cell">Claim #</th><th className="th">Status</th><th className="th text-right">Updated</th></tr></thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id} className="tr-link" onClick={() => nav(`/${m.path}/${d.id}`)}>
                    <td className="td font-medium text-ink-900">{d.number}</td>
                    <td className="td text-ink-800">{docName(d)}</td>
                    <td className="td"><TypeTag variant={d.variant} /></td>
                    <td className="td hidden lg:table-cell text-ink-500 max-w-[240px] truncate">{d.data.loss_address || d.data.service_address}</td>
                    <td className="td hidden md:table-cell text-ink-500">{d.data.claim_number || '—'}</td>
                    <td className="td"><StatusBadge status={d.status} /></td>
                    <td className="td text-right text-xs text-ink-500">{ago(d.signed_at || d.viewed_at || d.sent_at || d.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}

/* ── Editor ────────────────────────────────────────────────────── */
type ErrKey = string
const PARTY_PH: Partial<Record<PartyField, string>> = {
  owner_contact: '(416) 555-0199 · name@email.com',
  pm_contact: '(416) 555-0199 · manager@company.ca',
  landlord_contact: '(416) 555-0199 · landlord@email.com',
  unit_number: 'Unit 1204',
  corporation_name: 'TSCC No. 2417',
  po_reference: 'PO-48213',
  occupants: 'Units 2 and 3 (tenants notified)',
}

export function DocumentEditor({ kind: routeKind }: { kind?: DocKind }) {
  const { id } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const { company } = useCompany()
  const { data: docs } = useTable('documents')
  const { data: clients, loading: loadingClients } = useTable('clients')
  const { data: projects, loading: loadingProjects } = useTable('projects')
  const existing = id ? docs.find((d) => d.id === id) : undefined
  const kind = existing?.kind ?? routeKind ?? 'work_authorization'
  const m = META[kind]
  const [variant, setVariant] = useState<DocVariant>('private')
  const [clientId, setClientId] = useState<string | null>(null)
  const [projectId, setProjectId] = useState<string | null>(null)
  const [d, setD] = useState<DocData>({})
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState<'save' | 'send' | null>(null)
  const [showErr, setShowErr] = useState(false)

  useEffect(() => {
    if (ready) return
    if (id && !existing) return
    if (existing) {
      setVariant(existing.variant)
      setClientId(existing.client_id ?? null)
      setProjectId(existing.project_id ?? null)
      setD(existing.data)
      return setReady(true)
    }
    const pid = params.get('project')
    if (pid && (loadingProjects || loadingClients)) return
    if (pid) applyProject(pid)
    else setD(kind === 'work_authorization' ? { emergency_mitigation: true, emergency_start: true, price_limit: emergencyPricing(), include_consumer_notice: true, request_direct_payment: true } : { date_completed: today(), direction_type: 'direct' })
    setReady(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing, id, projects, ready, loadingProjects, loadingClients])

  const applyClient = (cid: string | null, base: DocData = d) => {
    setClientId(cid)
    const c = clients.find((x) => x.id === cid)
    if (!c) return
    const v = VARIANT_FOR_CLIENT[c.type] ?? 'private'
    setVariant(v)
    const contact = [c.phone, c.email].filter(Boolean).join(' · ')
    const pt = PT[v]
    setD({
      ...base,
      ...(pt.partyKey === 'corporation_name' ? { corporation_name: c.corporation_number || c.name } : { owner_names: c.name }),
      ...(pt.fields.includes('pm_contact') ? { pm_contact: contact, management_company: c.management_company ?? base.management_company ?? '' } : { owner_contact: contact }),
      ...(pt.fields.includes('signer_title') ? { signer_title: c.contact_title ?? base.signer_title ?? '' } : {}),
      ...(v === 'condo_unit' && c.management_company ? { management_company: c.management_company } : {}),
    })
  }
  const applyProject = (pid: string | null) => {
    setProjectId(pid)
    const p = projects.find((x) => x.id === pid)
    if (!p) return
    const base: DocData = {
      ...d,
      job_number: p.job_number ?? '',
      claim_number: p.claim_number ?? '',
      insurer: [p.insurer, p.adjuster_name].filter(Boolean).join(' — '),
      deductible: p.deductible ? Number(p.deductible).toLocaleString('en-CA', { minimumFractionDigits: 2 }) : '',
      type_of_loss: p.loss_type ?? '',
      date_of_loss: p.date_of_loss ?? '',
      ...(kind === 'work_authorization'
        ? {
            loss_address: p.loss_address ?? '', po_reference: p.po_number ?? d.po_reference ?? '', include_consumer_notice: true, request_direct_payment: true, xactimate_ref: p.xactimate_ref ?? '',
            // Repairs and renovations go ahead on an approved estimate; emergencies start right away
            ...(p.job_type && p.job_type !== 'emergency'
              ? { emergency_mitigation: false, emergency_start: false, permanent_repairs: true, price_limit: d.price_limit === emergencyPricing() ? '' : d.price_limit }
              : { emergency_mitigation: true, emergency_start: true, price_limit: d.price_limit || emergencyPricing() }),
          }
        : { service_address: p.loss_address ?? '', po_number: p.po_number ?? '', date_completed: p.completion_date ?? today(), direction_type: 'direct' as const }),
    }
    if (p.client_id) applyClient(p.client_id, base)
    else setD(base)
  }

  const set = (k: keyof DocData) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setD((p) => ({ ...p, [k]: e.target.value }))
  function emergencyPricing() {
    const oh = company?.default_overhead_pct ?? 10
    const pr = company?.default_profit_pct ?? 5
    return `Time, materials and equipment at Arctiv's current rates (Xactimate price list for the area), plus ${oh}% overhead, ${pr}% profit and HST`
  }
  const val = (k: keyof DocData) => (v: string) => setD((p) => ({ ...p, [k]: v }))
  const flag = (k: keyof DocData) => (v: boolean) => setD((p) => ({ ...p, [k]: v }))

  const pt = PT[variant]
  const isWA = kind === 'work_authorization'
  const emergencyWA = isWA && !!d.emergency_mitigation && d.emergency_start === true
  const missing = useMemo(() => {
    const req: [ErrKey, string, unknown][] = [
      [pt.partyKey, pt.partyLabel, d[pt.partyKey]],
      ...pt.required.map((f) => [f, FIELD_LABEL[f], d[f]] as [ErrKey, string, unknown]),
      ...(isWA
        ? ([
            ['loss_address', 'Loss address', d.loss_address],
            ['type_of_loss', 'Type of loss', d.type_of_loss],
            ['date_of_loss', 'Date of loss', d.date_of_loss],
            ['work_type', 'Work authorized', d.emergency_mitigation || d.permanent_repairs],
            ['scope', 'Work to be done', d.scope],
          ] as [ErrKey, string, unknown][])
        : ([
            ['service_address', 'Service address', d.service_address],
            ['type_of_loss', 'Type of loss', d.type_of_loss],
            ['date_completed', 'Date work completed', d.date_completed],
          ] as [ErrKey, string, unknown][])),
    ]
    return req.filter(([, , v]) => !(typeof v === 'string' ? v.trim() : v)).map(([k, label]) => ({ k, label }))
  }, [d, pt, isWA])
  const err = (k: ErrKey) => showErr && missing.some((x) => x.k === k)
  const req = (k: ErrKey) => pt.required.includes(k as PartyField) || k === pt.partyKey

  const save = async (andSend: boolean) => {
    if (missing.length) {
      setShowErr(true)
      toast.error(`Please fill in: ${missing.map((x) => x.label).join(', ')}`)
      return
    }
    setBusy(andSend ? 'send' : 'save')
    try {
      const payload = { kind, variant, client_id: clientId, project_id: projectId, data: d }
      const row = existing ? await db.update('documents', existing.id, payload) : await db.insert('documents', { ...payload, status: 'draft' })
      if (!existing) await logActivity(kind, row.id, 'created', `${m.title} ${row.number} created`)
      invalidate('documents', 'activity')
      toast.success(existing ? 'Saved' : `${row.number} created`)
      nav(`/${m.path}/${row.id}${andSend ? '?send=1' : ''}`, { replace: true })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  if (!ready) return null
  const preview: Doc = { id: '', number: existing?.number ?? '', status: 'draft', kind, variant, data: d, public_token: '', created_at: new Date().toISOString() }
  const signable = existing && existing.status !== 'draft'

  const partyInput = (f: PartyField) => {
    const common = { value: (d[f] as string) ?? '', placeholder: PARTY_PH[f] }
    if (f === 'signing_capacity')
      return <Select value={d.signing_capacity ?? ''} onChange={set('signing_capacity')}><option value="">Owner (default)</option>{SIGNING_CAPACITY.slice(1).map((s) => <option key={s}>{s}</option>)}</Select>
    if (f === 'signer_title') return <ComboInput listId="signer-titles" options={SIGNER_TITLES} {...common} onChange={set(f)} placeholder="Property Manager" />
    return <Input {...common} onChange={set(f)} />
  }
  const fieldLabel = (f: PartyField) => (f === 'corporation_name' && pt.partyKey === 'owner_names' ? 'Condominium corporation' : FIELD_LABEL[f])

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <Link to={existing ? `/${m.path}/${existing.id}` : `/${m.path}`} className="inline-flex items-center gap-1 text-xs text-ink-500 hover:text-ink-800 mb-2"><ArrowLeft className="w-3 h-3" /> Back</Link>
          <h1 className="h-display text-[19px] font-bold">{existing ? `Edit ${existing.number}` : `New ${m.title.toLowerCase()}`}</h1>
          {signable ? <p className="text-xs text-amber-700 mt-1">This document was already sent. Edits will be visible on the client link.</p> : <p className="text-xs text-ink-500 mt-1">Fields marked <span className="text-red-500 font-semibold">*</span> are required.</p>}
        </div>
        <div className="flex gap-2">
          <Button icon={<Save className="w-3.5 h-3.5" />} loading={busy === 'save'} onClick={() => save(false)}>{existing ? 'Save' : 'Save draft'}</Button>
          <Button variant="accent" icon={<Send className="w-3.5 h-3.5" />} loading={busy === 'send'} onClick={() => save(true)}>Save & send for signature</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 2xl:grid-cols-[540px_1fr] xl:grid-cols-[500px_1fr] gap-5 items-start">
        <div className="space-y-4">
          <Card className="p-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Client" hint="Fills in the names and contacts"><Select value={clientId ?? ''} onChange={(e) => applyClient(e.target.value || null)}><option value="">— Select a client —</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
              <Field label="Project" hint="Fills in the claim and loss details"><Select value={projectId ?? ''} onChange={(e) => applyProject(e.target.value || null)}><option value="">— Select a project —</option>{projects.filter((p) => !clientId || p.client_id === clientId).map((p) => <option key={p.id} value={p.id}>{p.job_number} · {p.name}</option>)}</Select></Field>
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-baseline justify-between mb-2.5">
              <h3 className="text-sm font-semibold">Property type <span className="text-red-500">*</span></h3>
              <span className="text-2xs text-ink-400">Sets who signs and the wording</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {PROPERTY_TYPES.map((t) => {
                const on = variant === t.id
                return (
                  <button key={t.id} type="button" onClick={() => setVariant(t.id)} title={t.description} className={cn('flex flex-col items-start gap-1.5 p-2.5 rounded-xl border text-left transition', on ? 'border-copper-400 bg-copper-50/70 ring-[3px] ring-copper-500/10' : 'border-ink-200 hover:border-ink-300 hover:bg-ink-50/60')}>
                    <span className={cn('w-7 h-7 rounded-lg flex items-center justify-center', on ? 'bg-copper-500 text-white' : 'bg-ink-100 text-ink-500')}><t.icon className="w-3.5 h-3.5" /></span>
                    <span className="text-xs font-semibold text-ink-900 leading-tight">{t.label}</span>
                  </button>
                )
              })}
            </div>
            <p className="text-2xs text-ink-500 mt-2.5 leading-relaxed bg-ink-50 rounded-lg px-2.5 py-2"><b className="text-ink-700">{pt.label}:</b> {pt.description}. Signed by {clientRoles(kind, variant, d).map((r) => roleLabel(r, variant).toLowerCase()).join(' and ')}, then countersigned by Arctiv.</p>
          </Card>

          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-3">Property & parties</h3>
            <div className="grid grid-cols-2 gap-3">
              <Field label={pt.partyLabel} required error={err(pt.partyKey)} className="col-span-2"><Input value={(d[pt.partyKey] as string) ?? ''} onChange={set(pt.partyKey)} placeholder={pt.partyPlaceholder} /></Field>
              {pt.fields.map((f) => (
                <Field key={f} label={fieldLabel(f)} required={req(f)} error={err(f)} className={['owner_contact', 'pm_contact', 'landlord_contact', 'occupants', 'management_company'].includes(f) ? 'col-span-2' : ''}>
                  {partyInput(f)}
                </Field>
              ))}
              {['private', 'condo_unit', 'landlord'].includes(variant) && <div className="col-span-2"><Checkbox checked={!!d.owner2_required} onChange={flag('owner2_required')} label="A second owner must also sign" description="Adds a second owner signature line" /></div>}
              {variant === 'tenant' && <div className="col-span-2"><Checkbox checked={!!d.landlord_consent} onChange={flag('landlord_consent')} label="Landlord signs to consent" description="Needed when the work touches the building or landlord-owned items" /></div>}
              {isWA ? (
                <Field label="Loss address (include unit or area)" required error={err('loss_address')} className="col-span-2"><Input value={d.loss_address ?? ''} onChange={set('loss_address')} placeholder="123 Main St, Unit 4, Toronto ON" /></Field>
              ) : (
                <Field label="Service address (include unit or area)" required error={err('service_address')} className="col-span-2"><Input value={d.service_address ?? ''} onChange={set('service_address')} placeholder="123 Main St, Unit 4, Toronto ON" /></Field>
              )}
              <Field label="Arctiv job #"><Input value={d.job_number ?? ''} onChange={set('job_number')} placeholder="AR-26-101" /></Field>
              <Field label="Type of loss" required error={err('type_of_loss')}><Select value={d.type_of_loss ?? ''} onChange={set('type_of_loss')}><option value="">— Select —</option>{LOSS_TYPES.map((t) => <option key={t}>{t}</option>)}</Select></Field>
              <Field label="Date of loss" required={isWA} error={err('date_of_loss')}><Input type="date" value={d.date_of_loss ?? ''} max={today()} onChange={set('date_of_loss')} /></Field>
              {!isWA && <Field label="Date work completed" required error={err('date_completed')}><Input type="date" value={d.date_completed ?? ''} onChange={set('date_completed')} /></Field>}
              {!isWA && <Field label="PO number"><Input value={d.po_number ?? ''} onChange={set('po_number')} /></Field>}
            </div>
          </Card>

          {isWA && (
            <Card className="p-4">
              <h3 className="text-sm font-semibold mb-3">Work authorized</h3>
              <div className={cn('flex flex-wrap gap-6 mb-3 rounded-lg', err('work_type') && 'ring-1 ring-red-300 bg-red-50/40 p-2 -m-2 mb-1')}>
                <Checkbox checked={!!d.emergency_mitigation} onChange={(v) => setD((p) => ({ ...p, emergency_mitigation: v, emergency_start: v ? p.emergency_start ?? true : false, price_limit: v && !p.price_limit ? emergencyPricing() : p.price_limit }))} label="Emergency mitigation" />
                <Checkbox checked={!!d.permanent_repairs} onChange={flag('permanent_repairs')} label="Permanent repairs / rebuild" />
              </div>
              {err('work_type') && <p className="text-2xs text-red-600 -mt-1 mb-2">Choose at least one</p>}
              {d.emergency_mitigation && (
                <div className="mb-3 rounded-lg bg-ink-50 border border-ink-150 p-3">
                  <Checkbox checked={d.emergency_start === true} onChange={flag('emergency_start')} label="Start immediately. Scope is found on site" description="The authorization becomes the binding agreement to pay for the emergency work performed, with no estimate needed first. Adds the emergency-work notice." />
                </div>
              )}
              <div className="space-y-3">
                <Field label={emergencyWA ? 'Emergency work / scope found on site' : 'Work to be done or estimate reference'} required error={err('scope')}><Textarea rows={2} value={d.scope ?? ''} onChange={set('scope')} placeholder={emergencyWA ? 'e.g. Emergency water mitigation: extraction, removal of wet materials, containment and structural drying. Full scope documented on site.' : 'e.g. Rebuild per approved estimate EST-1002.'} /></Field>
                <Field label={emergencyWA ? 'Pricing basis' : 'Agreed price or limit (CAD incl. HST) / rate sheet'} hint={emergencyWA ? 'How the emergency work will be priced' : 'An amount, a not-to-exceed limit, or “as per approved estimate”'}><Textarea rows={2} value={d.price_limit ?? ''} onChange={set('price_limit')} placeholder={emergencyWA ? emergencyPricing() : 'As per approved estimate EST-1002'} /></Field>
                <Field label="Xactimate estimate / file" hint="Optional"><Input value={d.xactimate_ref ?? ''} onChange={set('xactimate_ref')} /></Field>
              </div>
            </Card>
          )}

          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-3">Insurance & payment</h3>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Insurer / adjuster" className="col-span-2"><ComboInput listId="insurers" options={INSURERS} value={d.insurer ?? ''} onChange={set('insurer')} placeholder="Type or pick an insurer" /></Field>
              <Field label="Claim number"><Input value={d.claim_number ?? ''} onChange={set('claim_number')} /></Field>
              <Field label="Deductible (CAD)"><AmountInput value={d.deductible ? Number(String(d.deductible).replace(/[^\d.]/g, '')) : null} onValue={(n) => val('deductible')(n === null ? '' : n.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} placeholder="1,000.00" /></Field>
              {isWA ? (
                <div className="col-span-2 space-y-2.5 pt-1">
                  <Checkbox checked={!!d.request_direct_payment} onChange={flag('request_direct_payment')} label="Direct the insurer to pay Arctiv directly or as a joint payee" />
                  {pt.consumer && <Checkbox checked={!!d.include_consumer_notice} onChange={flag('include_consumer_notice')} label="Include the 10-day cancellation notice" description={emergencyWA ? "Ontario Consumer Protection Act. The emergency-work notice is added too: cancelling doesn't cancel payment for emergency work already done." : "Ontario Consumer Protection Act, for agreements signed at the consumer's home"} />}
                </div>
              ) : (
                <Field label="Direction of payment" className="col-span-2">
                  <Select value={d.direction_type ?? ''} onChange={set('direction_type')}>
                    <option value="direct">Pay Arctiv directly</option>
                    <option value="joint">Name Arctiv as a joint payee</option>
                    <option value="">Either: directly or as joint payee</option>
                  </Select>
                </Field>
              )}
              <Field label="Additional notes" className="col-span-2"><Textarea rows={2} value={d.notes ?? ''} onChange={set('notes')} /></Field>
            </div>
          </Card>
        </div>

        <div className="xl:sticky xl:top-[72px] min-w-0">
          <div className="flex items-center justify-between mb-2"><p className="text-xs font-medium text-ink-500">Live preview</p></div>
          <div className="bg-ink-50 border border-ink-150 rounded-2xl p-4 overflow-auto max-h-[calc(100vh-120px)] scroll-thin">
            <div className="mx-auto overflow-hidden" style={{ width: 'calc(210mm * 0.78)' }}>
              <div className="origin-top-left scale-[0.78] w-[210mm] -mb-[65mm]">
                <SignedDocument doc={preview} company={company} signatures={[]} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

/* ── View ──────────────────────────────────────────────────────── */
export function DocumentView() {
  const { id } = useParams()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const { company } = useCompany()
  const { data: docs, loading } = useTable('documents')
  const { data: sigsAll } = useTable('signatures')
  const { data: activity } = useTable('activity')
  const { data: clients } = useTable('clients')
  const doc = docs.find((x) => x.id === id)
  const [send, setSend] = useState(false)
  const [signRole, setSignRole] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<null | 'void' | 'delete'>(null)
  const sigs = useMemo(() => sigsAll.filter((s) => s.document_id === id), [sigsAll, id])

  useEffect(() => {
    if (params.get('send') && doc) {
      setSend(true)
      setParams({}, { replace: true })
    }
  }, [params, doc, setParams])

  if (!doc) return loading ? null : <Empty title="Not found" />
  const m = META[doc.kind]
  const link = publicUrl(`/sign/${doc.public_token}`)
  const roles = docRoles(doc)
  const client = clients.find((c) => c.id === doc.client_id)
  const events = activity.filter((a) => a.entity_id === doc.id)

  const copyLink = async () => {
    await navigator.clipboard.writeText(link)
    toast.success('Signing link copied', { description: doc.status === 'draft' ? 'Still a draft, so opening it is not recorded as a client view. Use Mark as sent once the client has it.' : undefined })
  }
  /** For documents shared outside the hub: from now on, the client's first view is recorded. */
  const markSent = async () => {
    await db.update('documents', doc.id, { status: 'sent', sent_at: new Date().toISOString() })
    invalidate('documents')
    toast.success(`${doc.number} marked as sent`, { description: 'The client’s first view will now be recorded.' })
  }

  return (
    <>
      <div className="no-print flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <Link to={`/${m.path}`} className="inline-flex items-center gap-1 text-xs text-ink-500 hover:text-ink-800 mb-2"><ArrowLeft className="w-3 h-3" /> {m.plural}</Link>
          <h1 className="h-display text-[19px] font-bold flex items-center gap-2.5">{doc.number} <StatusBadge status={doc.status} /></h1>
          <p className="text-sm text-ink-500 mt-1">{m.title} · {propertyType(doc.variant).label} · {docName(doc)}</p>
        </div>
        <div className="flex gap-2">
          <PdfButton filename={pdfName(doc.number, docName(doc))}>PDF</PdfButton>
          <Button icon={<Pencil className="w-3.5 h-3.5" />} onClick={() => nav(`/${m.path}/${doc.id}/edit`)} disabled={doc.status === 'signed' || doc.status === 'void'}>Edit</Button>
          {doc.status !== 'signed' && doc.status !== 'void' && <Button variant="accent" icon={<Send className="w-3.5 h-3.5" />} onClick={() => setSend(true)}>{doc.sent_at ? 'Resend' : 'Send for signature'}</Button>}
          <Dropdown trigger={<Button className="px-2"><MoreHorizontal className="w-4 h-4" /></Button>}>
            {doc.status === 'draft' && <MenuItem icon={<CheckCircle2 className="w-4 h-4" />} onClick={markSent}>Mark as sent</MenuItem>}
            <MenuItem icon={<Link2 className="w-4 h-4" />} onClick={copyLink}>Copy signing link</MenuItem>
            <MenuItem icon={<ExternalLink className="w-4 h-4" />} onClick={() => window.open(link, '_blank')}>Open client view</MenuItem>
            <MenuItem icon={<Copy className="w-4 h-4" />} onClick={async () => { const row = await db.insert('documents', { kind: doc.kind, variant: doc.variant, client_id: doc.client_id, project_id: doc.project_id, data: doc.data, status: 'draft' }); invalidate('documents'); nav(`/${m.path}/${row.id}/edit`) }}>Duplicate</MenuItem>
            {doc.kind === 'work_authorization' && <MenuItem icon={<BadgeCheck className="w-4 h-4" />} onClick={() => nav(`/certificates/new${doc.project_id ? `?project=${doc.project_id}` : ''}`)}>Create certificate</MenuItem>}
            {doc.status !== 'void' && <MenuItem icon={<Ban className="w-4 h-4" />} onClick={() => setConfirm('void')}>Void</MenuItem>}
            <MenuItem icon={<Trash2 className="w-4 h-4" />} danger onClick={() => setConfirm('delete')}>Delete</MenuItem>
          </Dropdown>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-5 items-start">
        <div className="print-area bg-ink-50 border border-ink-150 rounded-2xl p-4 sm:p-6 overflow-x-auto flex justify-center">
          <FitWidth>
            <SignedDocument doc={doc} company={company} signatures={sigs} onSign={setSignRole} signableRoles={doc.status === 'void' ? [] : ['arctiv_rep']} />
          </FitWidth>
        </div>
        <div className="no-print space-y-4 xl:sticky xl:top-[72px]">
          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-3">Signatures</h3>
            <div className="space-y-2">
              {roles.map((r) => {
                const s = sigs.find((x) => x.role === r)
                return (
                  <div key={r} className={cn('flex items-center gap-2.5 p-2.5 rounded-lg border', s ? 'border-emerald-200 bg-emerald-50/50' : 'border-ink-150')}>
                    <span className={cn('w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] shrink-0', s ? 'bg-emerald-500' : 'bg-ink-200')}>{s ? '✓' : ''}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-ink-800 truncate">{roleLabel(r, doc.variant)}</p>
                      <p className="text-2xs text-ink-500 truncate">{s ? `${s.name} · ${fmtDate(s.signed_at, 'MMM d, h:mm a')}` : r === 'arctiv_rep' ? 'Sign here in the Hub' : doc.status === 'draft' ? 'Send to request' : 'Waiting for client'}</p>
                    </div>
                    {!s && r === 'arctiv_rep' && doc.status !== 'void' && <Button size="xs" variant="primary" onClick={() => setSignRole(r)}>Sign</Button>}
                  </div>
                )
              })}
            </div>
            <div className="h-px bg-ink-100 my-3" />
            <Timeline items={[{ label: 'Created', at: doc.created_at, done: true }, { label: 'Sent', at: doc.sent_at, done: !!doc.sent_at }, { label: 'Opened by client', at: doc.viewed_at, done: !!doc.viewed_at }, { label: 'Fully signed', at: doc.signed_at, done: !!doc.signed_at }]} />
          </Card>
          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-2">Signing link</h3>
            <div className="flex items-center gap-1.5"><input readOnly value={link} className="input text-xs text-ink-500 h-7" onFocus={(e) => e.target.select()} /><Button size="xs" onClick={copyLink}><Copy className="w-3 h-3" /></Button></div>
            <p className="text-2xs text-ink-400 mt-1.5 flex items-start gap-1"><ShieldCheck className="w-3 h-3 mt-px shrink-0" />Each signature records name, time, IP address and device for the audit trail.</p>
          </Card>
          {sigs.length > 0 && (
            <Card className="p-4">
              <h3 className="text-sm font-semibold mb-2">Audit trail</h3>
              {sigs.map((s) => (
                <div key={s.id} className="py-1.5 text-2xs text-ink-500 border-t border-ink-100 first:border-0">
                  <p className="text-xs text-ink-800 font-medium">{s.name} <span className="font-normal text-ink-500">· {roleLabel(s.role, doc.variant)}</span></p>
                  <p>{fmtDate(s.signed_at, 'yyyy-MM-dd HH:mm:ss')} · {s.method} signature{s.ip ? ` · IP ${s.ip}` : ''}</p>
                </div>
              ))}
            </Card>
          )}
          {events.length > 0 && (
            <Card className="p-4">
              <h3 className="text-sm font-semibold mb-2">History</h3>
              {events.slice(0, 8).map((a) => <div key={a.id} className="py-1.5"><p className="text-xs text-ink-700">{a.message}</p><p className="text-2xs text-ink-400">{ago(a.created_at)}</p></div>)}
            </Card>
          )}
        </div>
      </div>

      <SendDialog open={send} onClose={() => setSend(false)} type="document" id={doc.id} defaultTo={doc.signer_email || client?.email} title={`Send ${doc.number} for signature`} description={docName(doc)} />
      <SignDialog
        open={!!signRole}
        onClose={() => setSignRole(null)}
        heading={`${doc.number} · ${signRole ? roleLabel(signRole, doc.variant) : ''}`}
        consentText={`I am authorized to sign on behalf of ${company?.company_name ?? 'Arctiv'} and agree that this electronic signature is the legal equivalent of my handwritten signature.`}
        onSubmit={async (r) => {
          try {
            await db.insert('signatures', { document_id: doc.id, role: signRole!, name: r.name, title: r.title || null, method: r.method, image: r.image, signed_at: new Date().toISOString() })
            await logActivity(doc.kind, doc.id, 'signed', `${doc.number} signed by ${r.name} for Arctiv`)
            invalidate('signatures', 'activity')
            toast.success('Signed')
            setSignRole(null)
          } catch (e) {
            toast.error((e as Error).message)
          }
        }}
      />
      <Confirm
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm === 'void' ? `Void ${doc.number}?` : `Delete ${doc.number}?`}
        message={confirm === 'void' ? 'The signing link will stop accepting signatures.' : 'This permanently deletes the document and its signatures.'}
        confirmLabel={confirm === 'void' ? 'Void' : 'Delete'}
        onConfirm={async () => {
          if (confirm === 'void') {
            await db.update('documents', doc.id, { status: 'void' })
            invalidate('documents')
          } else {
            await db.remove('documents', doc.id)
            invalidate('documents', 'signatures')
            nav(`/${m.path}`)
          }
        }}
      />
    </>
  )
}

function TypeTag({ variant }: { variant: DocVariant }) {
  const t = propertyType(variant)
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-600 whitespace-nowrap">
      <t.icon className="w-3.5 h-3.5 text-ink-400" />
      {t.short}
    </span>
  )
}

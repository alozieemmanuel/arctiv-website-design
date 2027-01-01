import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { HardHat, Plus, Pencil, ArrowLeft, Receipt, FileText, ClipboardSignature, BadgeCheck, Trash2, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button, Card, CardHeader, Empty, KV, PageHeader, SearchInput, Tabs } from '@/components/ui'
import { StatusBadge } from '@/components/StatusBadge'
import { Confirm, ProjectDialog } from '@/components/dialogs'
import { invalidate, useRow, useTable } from '@/lib/store'
import { db } from '@/lib/db'
import { DOC_LABEL, fmtDate, invoiceDisplayStatus, money } from '@/lib/format'
import { ProgressBilling } from '@/components/ProgressBilling'
import { ProjectCosts, ProjectDrying, ProjectPhotos, ProjectSchedule } from './ProjectField'
import { ProjectPlan } from './ProjectPlan'
import { JobFileCheck } from '@/components/JobFileCheck'
import { ProjectEquipmentCard } from './Equipment'
import { CallLogCard } from './Calls'
import { ClientUpdatesCard } from '@/components/ClientPortal'
import { jobTypeLabel, payerFor, payerLabel } from '@/lib/billing'

export function Projects() {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const { data: projects, loading } = useTable('projects')
  const { data: clients } = useTable('clients')
  const { data: invoices } = useTable('invoices')
  const [tab, setTab] = useState('active')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (params.get('new')) {
      setOpen(true)
      setParams({})
    }
  }, [params, setParams])
  const client = (id?: string | null) => clients.find((c) => c.id === id)
  const billed = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of invoices) if (i.kind === 'invoice' && i.project_id && !['void', 'draft'].includes(i.status)) m.set(i.project_id, (m.get(i.project_id) ?? 0) + i.total)
    return m
  }, [invoices])
  const rows = projects.filter((p) => (tab === 'all' || p.status === tab) && (!q || [p.name, p.job_number, p.loss_address, p.claim_number, client(p.client_id)?.name].some((v) => v?.toLowerCase().includes(q.toLowerCase()))))

  return (
    <>
      <PageHeader title="Projects" subtitle="Jobs, claims and everything billed against them." actions={<Button variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setOpen(true)}>New project</Button>} />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-ink-100">
          <Tabs value={tab} onChange={setTab} items={[{ value: 'active', label: 'Active', count: projects.filter((p) => p.status === 'active').length }, { value: 'lead', label: 'Leads' }, { value: 'on_hold', label: 'On hold' }, { value: 'completed', label: 'Completed' }, { value: 'all', label: 'All' }]} />
          <SearchInput value={q} onChange={setQ} placeholder="Job #, address, claim…" className="w-full sm:w-64" />
        </div>
        {!loading && rows.length === 0 ? (
          <Empty icon={<HardHat className="w-5 h-5" />} title="No projects" description="Create a project to group the claim, documents and invoices for a job." />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-cards w-full">
              <thead><tr><th className="th">Job</th><th className="th">Client</th><th className="th hidden lg:table-cell">Loss</th><th className="th hidden md:table-cell">Claim</th><th className="th">Status</th><th className="th text-right">Billed</th></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="tr-link" onClick={() => nav(`/projects/${p.id}`)}>
                    <td className="td"><div className="font-medium text-ink-900">{p.name}</div><div className="text-xs text-ink-500"><span className="font-mono">{p.job_number}</span>{p.job_type ? ` · ${jobTypeLabel(p.job_type)}` : ''} · {p.loss_address}</div></td>
                    <td className="td text-ink-700">{client(p.client_id)?.name ?? '—'}</td>
                    <td className="td hidden lg:table-cell text-ink-600"><div>{p.loss_type || '—'}</div><div className="text-xs text-ink-400">{p.date_of_loss ? fmtDate(p.date_of_loss) : ''}</div></td>
                    <td className="td hidden md:table-cell text-ink-600"><div>{p.insurer || '—'}</div><div className="text-xs text-ink-400">{p.claim_number}</div></td>
                    <td className="td"><StatusBadge status={p.status} /></td>
                    <td className="td text-right num">{money(billed.get(p.id) ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <ProjectDialog open={open} onClose={() => setOpen(false)} onSaved={(p) => nav(`/projects/${p.id}`)} />
    </>
  )
}

type ProjectTab = 'overview' | 'schedule' | 'photos' | 'plan' | 'drying' | 'costs'

export function ProjectDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const [sp, setSp] = useSearchParams()
  const tab = (sp.get('tab') as ProjectTab) || 'overview'
  const setTab = (t: ProjectTab) => setSp(t === 'overview' ? {} : { tab: t }, { replace: true })
  const { data: visitsAll } = useTable('visits')
  const { data: photosAll } = useTable('job_photos')
  const { data: logsAll } = useTable('drying_logs')
  const { data: expensesAll } = useTable('expenses')
  const { data: roomsAll } = useTable('rooms')
  const { row: p, loading } = useRow('projects', id)
  const { data: clients } = useTable('clients')
  const { data: invoices } = useTable('invoices')
  const { data: documents } = useTable('documents')
  const [edit, setEdit] = useState(false)
  const [del, setDel] = useState(false)
  if (!p) return loading ? null : <Empty title="Project not found" />
  const c = clients.find((x) => x.id === p.client_id)
  const inv = invoices.filter((i) => i.project_id === p.id)
  const docs = documents.filter((d) => d.project_id === p.id)
  const real = inv.filter((i) => i.kind === 'invoice' && !['void', 'draft'].includes(i.status))
  const billed = real.reduce((a, i) => a + i.total, 0)
  const paid = real.reduce((a, i) => a + i.amount_paid, 0)
  const hasWA = docs.some((d) => d.kind === 'work_authorization' && d.status === 'signed')
  const hasCOS = docs.some((d) => d.kind === 'certificate' && d.status === 'signed')
  const emergency = p.job_type === 'emergency'
  const estimates = inv.filter((i) => i.kind === 'estimate' && i.status !== 'void' && (i.payment_schedule ?? []).some((s) => Number(s.pct) > 0))
  const approvedEst = inv.some((i) => i.kind === 'estimate' && ['accepted', 'converted'].includes(i.status))
  const q = `project=${p.id}`

  return (
    <>
      <PageHeader
        back={<Link to="/projects" className="inline-flex items-center gap-1 text-xs text-ink-500 hover:text-ink-800 mb-2"><ArrowLeft className="w-3 h-3" /> Projects</Link>}
        title={p.name}
        subtitle={<span className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs font-semibold text-navy-900 bg-navy-50 rounded-md px-1.5 py-0.5" title="Job / file number">{p.job_number}</span>{p.job_type && <span className="text-xs rounded-md bg-ink-100 px-1.5 py-0.5 text-ink-600">{jobTypeLabel(p.job_type)}</span>}<StatusBadge status={p.status} /></span>}
        actions={
          <>
            <Button variant="ghost" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setDel(true)}>Delete</Button>
            <Button icon={<Pencil className="w-3.5 h-3.5" />} onClick={() => setEdit(true)}>Edit</Button>
          </>
        }
      />

      <div className="mb-4 overflow-x-auto">
        <Tabs value={tab} onChange={setTab} items={[
          { value: 'overview', label: 'Overview' },
          { value: 'schedule', label: 'Schedule', count: visitsAll.filter((v) => v.project_id === p.id).length },
          { value: 'photos', label: 'Photos', count: photosAll.filter((x) => x.project_id === p.id).length },
          { value: 'plan', label: 'Floor plan', count: roomsAll.filter((r) => r.project_id === p.id).length },
          { value: 'drying', label: 'Drying', count: new Set(logsAll.filter((l) => l.project_id === p.id).map((l) => l.log_date)).size },
          { value: 'costs', label: 'Costs', count: expensesAll.filter((e) => e.project_id === p.id).length },
        ]} />
      </div>
      {tab === 'schedule' && <ProjectSchedule project={p} />}
      {tab === 'photos' && <ProjectPhotos project={p} />}
      {tab === 'plan' && <ProjectPlan project={p} />}
      {tab === 'drying' && <ProjectDrying project={p} />}
      {tab === 'costs' && <ProjectCosts project={p} />}
      {tab === 'overview' && <>
      {/* Job lifecycle */}
      <Card className="p-4 mb-4">
        <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 mb-3">Job paperwork</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <Step done={hasWA} icon={<ClipboardSignature className="w-4 h-4" />} title="Work authorization" sub={hasWA ? (emergency ? 'Signed · binding agreement to pay' : 'Signed') : emergency ? 'Binding document. Sign before work starts' : 'Get signed before work starts'} onClick={() => nav(`/authorizations/new?${q}`)} />
          <Step done={emergency ? approvedEst : inv.some((i) => i.kind === 'estimate')} optional={emergency && !inv.some((i) => i.kind === 'estimate')} icon={<FileText className="w-4 h-4" />} title={emergency ? 'Estimate (optional)' : 'Estimate'} sub={approvedEst ? 'Approved' : emergency ? 'Not needed for emergency work. Bill on the signed authorization' : 'Approve scope, price & deposit before work'} onClick={() => nav(`/estimates/new?${q}`)} />
          <Step done={hasCOS} icon={<BadgeCheck className="w-4 h-4" />} title="Certificate of satisfaction" sub={hasCOS ? 'Signed' : 'When work is complete'} onClick={() => nav(`/certificates/new?${q}`)} />
          <Step done={billed > 0 && paid >= billed} icon={<Receipt className="w-4 h-4" />} title="Invoice & payment" sub={billed ? `${money(paid)} of ${money(billed)} paid` : 'Bill the client or insurer'} onClick={() => nav(`/invoices/new?${q}`)} />
        </div>
      </Card>

      <JobFileCheck project={p} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="space-y-4">
          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-2">Job details</h3>
            <KV label="Client">{c ? <Link to={`/clients/${c.id}`} className="text-copper-600 hover:underline">{c.name}</Link> : null}</KV>
            <KV label="Address">{p.loss_address}</KV>
            <KV label="Service">{p.service_type}</KV>
            <KV label="Type of loss">{p.loss_type}</KV>
            <KV label="Date of loss">{p.date_of_loss ? fmtDate(p.date_of_loss) : ''}</KV>
            <KV label="Started">{p.start_date ? fmtDate(p.start_date) : ''}</KV>
            <KV label="Completed">{p.completion_date ? fmtDate(p.completion_date) : ''}</KV>
            <KV label="Contract value">{p.contract_value ? money(p.contract_value) : ''}</KV>
            <KV label="Type of work">{jobTypeLabel(p.job_type)}</KV>
            <KV label="Who pays">{payerLabel(payerFor(p, c))}{p.payer_type ? '' : ' (auto)'}</KV>
            <KV label="Xactimate file">{p.xactimate_ref}</KV>
            <KV label="Referral source">{[p.referral_source, p.referred_by].filter(Boolean).join(' · ')}</KV>
          </Card>
          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-2 flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-copper-500" />Insurance claim</h3>
            <KV label="Insurer">{p.insurer}</KV>
            <KV label="Claim #">{p.claim_number}</KV>
            <KV label="Policy #">{p.policy_number}</KV>
            <KV label="Adjuster">{p.adjuster_name}</KV>
            <KV label="Adjuster contact">{[p.adjuster_email, p.adjuster_phone].filter(Boolean).join(' · ')}</KV>
            <KV label="Deductible">{p.deductible ? money(p.deductible) : ''}</KV>
            <KV label="PO #">{p.po_number}</KV>
          </Card>
        </div>
        <div className="lg:col-span-2 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <Card className="p-3.5"><p className="text-2xs text-ink-500">Billed</p><p className="text-base font-bold num mt-0.5">{money(billed)}</p></Card>
            <Card className="p-3.5"><p className="text-2xs text-ink-500">Collected</p><p className="text-base font-bold num mt-0.5 text-emerald-600">{money(paid)}</p></Card>
            <Card className="p-3.5"><p className="text-2xs text-ink-500">Outstanding</p><p className="text-base font-bold num mt-0.5 text-copper-600">{money(real.reduce((a, i) => a + i.balance, 0))}</p></Card>
          </div>
          {estimates.map((e) => <ProgressBilling key={e.id} estimate={e} invoices={invoices} compact />)}
          <ClientUpdatesCard project={p} />
          <ProjectEquipmentCard project={p} />
          <CallLogCard projectId={p.id} phone={c?.phone} />
          <Card>
            <CardHeader title="Invoices & estimates" action={<div className="flex gap-1.5"><Button size="xs" onClick={() => nav(`/estimates/new?${q}`)}>New estimate</Button><Button size="xs" variant="primary" onClick={() => nav(`/invoices/new?${q}`)}>New invoice</Button></div>} />
            {inv.length === 0 ? <p className="px-4 pb-4 text-xs text-ink-400">Nothing yet.</p> : (
              <table className="w-full"><tbody>
                {inv.map((i) => (
                  <tr key={i.id} className="tr-link" onClick={() => nav(`/invoices/${i.id}`)}>
                    <td className="td font-medium">{i.number}<span className="ml-2 text-xs font-normal text-ink-400">{i.kind === 'estimate' ? 'Estimate' : 'Invoice'}</span></td>
                    <td className="td text-ink-500">{fmtDate(i.issue_date)}</td>
                    <td className="td"><StatusBadge status={invoiceDisplayStatus(i)} /></td>
                    <td className="td text-right num">{money(i.total)}</td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </Card>
          <Card>
            <CardHeader title="Documents" />
            {docs.length === 0 ? <p className="px-4 pb-4 text-xs text-ink-400">No documents yet.</p> : (
              <table className="w-full"><tbody>
                {docs.map((d) => (
                  <tr key={d.id} className="tr-link" onClick={() => nav(`/${d.kind === 'certificate' ? 'certificates' : 'authorizations'}/${d.id}`)}>
                    <td className="td font-medium">{d.number}<span className="ml-2 text-xs font-normal text-ink-500">{DOC_LABEL[d.kind]}</span></td>
                    <td className="td text-ink-500">{fmtDate(d.created_at)}</td>
                    <td className="td text-right"><StatusBadge status={d.status} /></td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </Card>
          {p.notes && <Card className="p-4"><h3 className="text-sm font-semibold mb-1.5">Notes</h3><p className="text-sm text-ink-600 whitespace-pre-line">{p.notes}</p></Card>}
        </div>
      </div>
      </>}
      <ProjectDialog open={edit} onClose={() => setEdit(false)} project={p} />
      <Confirm open={del} onClose={() => setDel(false)} title="Delete project?" message="Linked invoices and documents are kept but unlinked." onConfirm={async () => { await db.remove('projects', p.id); invalidate('projects'); toast.success('Project deleted'); nav('/projects') }} />
    </>
  )
}

function Step({ done, optional, icon, title, sub, onClick }: { done: boolean; optional?: boolean; icon: React.ReactNode; title: string; sub: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`text-left rounded-xl border p-3 transition hover:shadow-card ${done ? 'border-emerald-200 bg-emerald-50/50' : optional ? 'border-dashed border-ink-200 hover:border-copper-300' : 'border-ink-150 hover:border-copper-300'}`}>
      <div className="flex items-center justify-between">
        <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${done ? 'bg-emerald-100 text-emerald-700' : 'bg-ink-100 text-ink-500'}`}>{icon}</span>
        {done ? <span className="text-2xs font-semibold text-emerald-700">✓ Done</span> : <Plus className="w-3.5 h-3.5 text-ink-400" />}
      </div>
      <p className="text-sm font-semibold text-ink-900 mt-2">{title}</p>
      <p className="text-xs text-ink-500 mt-0.5">{sub}</p>
    </button>
  )
}

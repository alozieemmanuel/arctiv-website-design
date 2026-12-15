import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Users, Plus, Pencil, Mail, Phone, MapPin, ArrowLeft, Receipt, HardHat, ClipboardSignature, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar, Badge, Button, Card, CardHeader, Empty, KV, PageHeader, SearchInput, Tabs } from '@/components/ui'
import { StatusBadge } from '@/components/StatusBadge'
import { ClientDialog, Confirm, ProjectDialog } from '@/components/dialogs'
import { invalidate, useRow, useTable } from '@/lib/store'
import { db } from '@/lib/db'
import { CLIENT_TYPES, DOC_LABEL, fmtDate, invoiceDisplayStatus, money } from '@/lib/format'

export function Clients() {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const { data: clients, loading } = useTable('clients')
  const { data: invoices } = useTable('invoices')
  const { data: projects } = useTable('projects')
  const [q, setQ] = useState('')
  const [type, setType] = useState('all')
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (params.get('new')) {
      setOpen(true)
      setParams({})
    }
  }, [params, setParams])

  const stats = useMemo(() => {
    const m = new Map<string, { billed: number; balance: number; jobs: number }>()
    for (const c of clients) m.set(c.id, { billed: 0, balance: 0, jobs: 0 })
    for (const i of invoices) if (i.kind === 'invoice' && i.client_id && i.status !== 'void' && i.status !== 'draft' && m.has(i.client_id)) {
      const s = m.get(i.client_id)!
      s.billed += i.total
      s.balance += i.balance
    }
    for (const p of projects) if (p.client_id && m.has(p.client_id)) m.get(p.client_id)!.jobs++
    return m
  }, [clients, invoices, projects])

  const rows = clients.filter((c) => (type === 'all' || c.type === type) && (!q || [c.name, c.email, c.phone, c.contact_name, c.management_company].some((v) => v?.toLowerCase().includes(q.toLowerCase()))))

  return (
    <>
      <PageHeader title="Clients" subtitle="Homeowners, condo corporations, property managers and insurers." actions={<Button variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setOpen(true)}>New client</Button>} />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-ink-100">
          <Tabs value={type} onChange={setType} items={[{ value: 'all', label: 'All', count: clients.length }, { value: 'private_owner', label: 'Owners' }, { value: 'condo_corporation', label: 'Condo corps' }, { value: 'property_manager', label: 'Property mgrs' }, { value: 'insurer', label: 'Insurers' }, { value: 'commercial', label: 'Commercial' }]} />
          <SearchInput value={q} onChange={setQ} placeholder="Search clients…" className="w-full sm:w-64" />
        </div>
        {!loading && rows.length === 0 ? (
          <Empty icon={<Users className="w-5 h-5" />} title="No clients yet" description="Add a client or convert a website inquiry." action={<Button variant="primary" onClick={() => setOpen(true)}>New client</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr><th className="th">Client</th><th className="th">Type</th><th className="th hidden md:table-cell">Contact</th><th className="th text-right">Jobs</th><th className="th text-right">Billed</th><th className="th text-right">Balance</th></tr></thead>
              <tbody>
                {rows.map((c) => {
                  const s = stats.get(c.id)!
                  return (
                    <tr key={c.id} className="tr-link" onClick={() => nav(`/clients/${c.id}`)}>
                      <td className="td"><div className="flex items-center gap-2.5"><Avatar name={c.name} /><div className="min-w-0"><div className="font-medium text-ink-900">{c.name}</div><div className="text-xs text-ink-500 truncate">{[c.city, c.province].filter(Boolean).join(', ')}</div></div></div></td>
                      <td className="td"><Badge tone={c.type === 'condo_corporation' ? 'navy' : c.type === 'insurer' ? 'violet' : c.type === 'property_manager' ? 'blue' : 'gray'}>{CLIENT_TYPES[c.type]}</Badge></td>
                      <td className="td hidden md:table-cell text-ink-600"><div>{c.contact_name || '—'}</div><div className="text-xs text-ink-400">{c.email}</div></td>
                      <td className="td text-right num">{s.jobs}</td>
                      <td className="td text-right num">{money(s.billed)}</td>
                      <td className="td text-right num font-semibold">{s.balance > 0 ? <span className="text-copper-600">{money(s.balance)}</span> : <span className="text-ink-400">{money(0)}</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <ClientDialog open={open} onClose={() => setOpen(false)} onSaved={(c) => nav(`/clients/${c.id}`)} />
    </>
  )
}

export function ClientDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const { row: c, loading } = useRow('clients', id)
  const { data: invoices } = useTable('invoices')
  const { data: projects } = useTable('projects')
  const { data: documents } = useTable('documents')
  const [edit, setEdit] = useState(false)
  const [newProject, setNewProject] = useState(false)
  const [del, setDel] = useState(false)
  if (!c) return loading ? null : <Empty title="Client not found" />
  const inv = invoices.filter((i) => i.client_id === c.id)
  const jobs = projects.filter((p) => p.client_id === c.id)
  const docs = documents.filter((d) => d.client_id === c.id)
  const billed = inv.filter((i) => i.kind === 'invoice' && !['void', 'draft'].includes(i.status)).reduce((a, i) => a + i.total, 0)
  const balance = inv.filter((i) => i.kind === 'invoice' && !['void', 'draft'].includes(i.status)).reduce((a, i) => a + i.balance, 0)

  return (
    <>
      <PageHeader
        back={<Link to="/clients" className="inline-flex items-center gap-1 text-xs text-ink-500 hover:text-ink-800 mb-2"><ArrowLeft className="w-3 h-3" /> Clients</Link>}
        title={<span className="flex items-center gap-3"><Avatar name={c.name} className="w-9 h-9 text-xs" />{c.name}</span>}
        subtitle={CLIENT_TYPES[c.type]}
        actions={
          <>
            <Button variant="ghost" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setDel(true)}>Delete</Button>
            <Button icon={<Pencil className="w-3.5 h-3.5" />} onClick={() => setEdit(true)}>Edit</Button>
            <Button variant="primary" icon={<Receipt className="w-3.5 h-3.5" />} onClick={() => nav(`/invoices/new?client=${c.id}`)}>New invoice</Button>
          </>
        }
      />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="space-y-4">
          <Card className="p-4">
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div className="rounded-lg bg-ink-50 p-3"><p className="text-2xs text-ink-500">Total billed</p><p className="text-base font-bold num mt-0.5">{money(billed)}</p></div>
              <div className="rounded-lg bg-copper-50 p-3"><p className="text-2xs text-copper-700">Balance due</p><p className="text-base font-bold num mt-0.5 text-copper-700">{money(balance)}</p></div>
            </div>
            {c.email && <a href={`mailto:${c.email}`} className="flex items-center gap-2 py-1.5 text-sm text-ink-700 hover:text-copper-600"><Mail className="w-3.5 h-3.5 text-ink-400" />{c.email}</a>}
            {c.phone && <a href={`tel:${c.phone}`} className="flex items-center gap-2 py-1.5 text-sm text-ink-700 hover:text-copper-600"><Phone className="w-3.5 h-3.5 text-ink-400" />{c.phone}</a>}
            {c.address_line && <p className="flex items-start gap-2 py-1.5 text-sm text-ink-700"><MapPin className="w-3.5 h-3.5 text-ink-400 mt-0.5" />{[c.address_line, c.city, c.province, c.postal_code].filter(Boolean).join(', ')}</p>}
            <div className="h-px bg-ink-100 my-2" />
            <KV label="Contact">{c.contact_name}{c.contact_title ? ` · ${c.contact_title}` : ''}</KV>
            {c.type === 'condo_corporation' && <KV label="Corporation #">{c.corporation_number}</KV>}
            {c.management_company && <KV label="Management">{c.management_company}</KV>}
            <KV label="Client since">{fmtDate(c.created_at)}</KV>
            {c.notes && <p className="text-xs text-ink-500 mt-2 whitespace-pre-line bg-ink-50 rounded-lg p-2.5">{c.notes}</p>}
          </Card>
        </div>
        <div className="lg:col-span-2 space-y-4">
          <Card>
            <CardHeader title="Projects" action={<Button size="xs" icon={<Plus className="w-3 h-3" />} onClick={() => setNewProject(true)}>New project</Button>} />
            {jobs.length === 0 ? <p className="px-4 pb-4 text-xs text-ink-400">No projects yet.</p> : (
              <table className="w-full"><tbody>
                {jobs.map((p) => (
                  <tr key={p.id} className="tr-link" onClick={() => nav(`/projects/${p.id}`)}>
                    <td className="td"><span className="inline-flex items-center gap-2"><HardHat className="w-3.5 h-3.5 text-ink-400" /><span className="font-medium">{p.name}</span></span><div className="text-xs text-ink-500 ml-5.5 pl-[22px]">{p.job_number} · {p.loss_address}</div></td>
                    <td className="td text-right"><StatusBadge status={p.status} /></td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </Card>
          <Card>
            <CardHeader title="Invoices & estimates" />
            {inv.length === 0 ? <p className="px-4 pb-4 text-xs text-ink-400">Nothing billed yet.</p> : (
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
            {docs.length === 0 ? <p className="px-4 pb-4 text-xs text-ink-400">No signed documents yet.</p> : (
              <table className="w-full"><tbody>
                {docs.map((d) => (
                  <tr key={d.id} className="tr-link" onClick={() => nav(`/${d.kind === 'certificate' ? 'certificates' : 'authorizations'}/${d.id}`)}>
                    <td className="td"><span className="inline-flex items-center gap-2"><ClipboardSignature className="w-3.5 h-3.5 text-ink-400" /><span className="font-medium">{d.number}</span><span className="text-xs text-ink-500">{DOC_LABEL[d.kind]}</span></span></td>
                    <td className="td text-right"><StatusBadge status={d.status} /></td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </Card>
        </div>
      </div>
      <ClientDialog open={edit} onClose={() => setEdit(false)} client={c} />
      <ProjectDialog open={newProject} onClose={() => setNewProject(false)} initial={{ client_id: c.id, loss_address: [c.address_line, c.city].filter(Boolean).join(', ') }} onSaved={(p) => nav(`/projects/${p.id}`)} />
      <Confirm open={del} onClose={() => setDel(false)} title="Delete client?" message="Invoices and documents stay, but will no longer be linked to this client." onConfirm={async () => { await db.remove('clients', c.id); invalidate('clients'); toast.success('Client deleted'); nav('/clients') }} />
    </>
  )
}

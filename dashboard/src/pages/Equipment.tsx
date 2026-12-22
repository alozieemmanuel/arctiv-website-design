import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { ArrowRightLeft, Fan, Plus, Trash2, Undo2 } from 'lucide-react'
import { AmountInput, Badge, Button, Card, CardHeader, Empty, Field, Input, Modal, PageHeader, SearchInput, Select, Tabs, Textarea } from '@/components/ui'
import { Confirm } from '@/components/dialogs'
import { db } from '@/lib/db'
import { invalidate, useTable } from '@/lib/store'
import { fmtDate, money } from '@/lib/format'
import type { Equipment, EquipmentKind, EquipmentMove, Project } from '@/lib/types'

export const EQUIPMENT_KINDS: { value: EquipmentKind; label: string }[] = [
  { value: 'dehumidifier', label: 'Dehumidifier' },
  { value: 'air_mover', label: 'Air mover' },
  { value: 'air_scrubber', label: 'Air scrubber / HEPA' },
  { value: 'heater', label: 'Heater' },
  { value: 'moisture_meter', label: 'Moisture meter' },
  { value: 'generator', label: 'Generator' },
  { value: 'other', label: 'Other' },
]
const kindLabel = (k: EquipmentKind) => EQUIPMENT_KINDS.find((x) => x.value === k)?.label ?? k
const STATUS: Record<Equipment['status'], { label: string; tone: 'green' | 'copper' | 'amber' | 'gray' }> = {
  available: { label: 'In the shop', tone: 'green' },
  on_job: { label: 'On a job', tone: 'copper' },
  maintenance: { label: 'Maintenance', tone: 'amber' },
  retired: { label: 'Retired', tone: 'gray' },
}
export const daysOut = (from?: string | null, to?: string | null) => (from ? Math.max(1, Math.ceil(((to ? new Date(to) : new Date()).getTime() - new Date(from).getTime()) / 86400000)) : 0)

async function place(e: Equipment, projectId: string) {
  const now = new Date().toISOString()
  if (e.project_id) await takeBack(e, true)
  await db.update('equipment', e.id, { status: 'on_job', project_id: projectId, placed_at: now })
  await db.insert('equipment_moves', { equipment_id: e.id, project_id: projectId, placed_at: now })
}
async function takeBack(e: Equipment, quiet = false) {
  const now = new Date().toISOString()
  const moves = (await db.list('equipment_moves')) as EquipmentMove[]
  for (const m of moves.filter((m) => m.equipment_id === e.id && !m.removed_at)) await db.update('equipment_moves', m.id, { removed_at: now })
  if (!quiet) await db.update('equipment', e.id, { status: 'available', project_id: null, placed_at: null })
}

export function EquipmentPage() {
  const { data: items } = useTable('equipment')
  const { data: projects } = useTable('projects')
  const [tab, setTab] = useState<'all' | Equipment['status']>('all')
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Partial<Equipment> | null>(null)
  const [move, setMove] = useState<Equipment | null>(null)
  const proj = (id?: string | null) => projects.find((p) => p.id === id)
  const rows = items
    .filter((e) => (tab === 'all' ? e.status !== 'retired' : e.status === tab) && (!q || [e.name, e.asset_tag, e.serial, kindLabel(e.kind), proj(e.project_id)?.name].some((v) => v?.toLowerCase().includes(q.toLowerCase()))))
    .sort((a, b) => a.kind.localeCompare(b.kind) || (a.asset_tag ?? a.name).localeCompare(b.asset_tag ?? b.name))
  const out = items.filter((e) => e.status === 'on_job')
  const accruing = out.reduce((a, e) => a + daysOut(e.placed_at) * Number(e.daily_rate || 0), 0)

  return (
    <>
      <PageHeader title="Equipment" subtitle="Know where every dehumidifier and air mover is, and for how long." actions={<Button variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setEdit({ kind: 'dehumidifier', status: 'available', daily_rate: 0 })}>Add equipment</Button>} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Card className="p-3.5"><p className="text-2xs text-ink-500">Owned</p><p className="text-base font-bold num mt-0.5">{items.filter((e) => e.status !== 'retired').length}</p></Card>
        <Card className="p-3.5"><p className="text-2xs text-ink-500">On jobs now</p><p className="text-base font-bold num mt-0.5 text-copper-600">{out.length}</p></Card>
        <Card className="p-3.5"><p className="text-2xs text-ink-500">In the shop</p><p className="text-base font-bold num mt-0.5">{items.filter((e) => e.status === 'available').length}</p></Card>
        <Card className="p-3.5"><p className="text-2xs text-ink-500">Billable so far (on jobs now)</p><p className="text-base font-bold num mt-0.5">{money(accruing)}</p></Card>
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-3 px-4 pt-3.5 pb-3">
          <Tabs value={tab} onChange={setTab} items={[{ value: 'all', label: 'All' }, { value: 'on_job', label: 'On a job', count: out.length }, { value: 'available', label: 'In the shop' }, { value: 'maintenance', label: 'Maintenance' }, { value: 'retired', label: 'Retired' }]} />
          <SearchInput value={q} onChange={setQ} placeholder="Search tag, serial or job" className="ml-auto w-full sm:w-64" />
        </div>
        {rows.length === 0 ? (
          <Empty icon={<Fan className="w-5 h-5" />} title={items.length ? 'Nothing here' : 'No equipment yet'} description="Add each unit with its asset tag so the crew can log where it goes." />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-cards w-full min-w-[760px]">
              <thead><tr><th className="th">Unit</th><th className="th">Status</th><th className="th">Where</th><th className="th text-right">Days</th><th className="th text-right">Day rate</th><th className="th"></th></tr></thead>
              <tbody>
                {rows.map((e) => {
                  const p = proj(e.project_id)
                  const d = e.status === 'on_job' ? daysOut(e.placed_at) : 0
                  return (
                    <tr key={e.id} className="tr-link" onClick={() => setEdit(e)}>
                      <td className="td"><span className="font-medium">{e.name}</span>{e.asset_tag && <span className="ml-2 font-mono text-xs text-ink-500">{e.asset_tag}</span>}<p className="text-xs text-ink-400">{kindLabel(e.kind)}</p></td>
                      <td className="td"><Badge tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Badge></td>
                      <td className="td text-sm">{p ? <Link onClick={(ev) => ev.stopPropagation()} to={`/projects/${p.id}`} className="text-copper-600 hover:underline">{p.job_number} · {p.name}</Link> : <span className="text-ink-400">—</span>}{e.placed_at && <p className="text-xs text-ink-400">Since {fmtDate(e.placed_at)}</p>}</td>
                      <td className="td text-right num">{d || ''}</td>
                      <td className="td text-right num">{Number(e.daily_rate) ? money(e.daily_rate) : ''}</td>
                      <td className="td text-right whitespace-nowrap" onClick={(ev) => ev.stopPropagation()}>
                        {e.status === 'on_job' && <Button size="xs" variant="ghost" icon={<Undo2 className="w-3 h-3" />} onClick={async () => { await takeBack(e); invalidate('equipment', 'equipment_moves'); toast.success(`${e.name} is back in the shop`) }}>Back to shop</Button>}
                        {e.status !== 'retired' && <Button size="xs" icon={<ArrowRightLeft className="w-3 h-3" />} onClick={() => setMove(e)}>{e.status === 'on_job' ? 'Move' : 'Send to job'}</Button>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <EquipmentDialog item={edit} onClose={() => setEdit(null)} />
      <PlaceDialog item={move} projects={projects} onClose={() => setMove(null)} />
    </>
  )
}

function EquipmentDialog({ item, onClose }: { item: Partial<Equipment> | null; onClose: () => void }) {
  const { data: moves } = useTable('equipment_moves')
  const { data: projects } = useTable('projects')
  const [f, setF] = useState<Partial<Equipment>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(false)
  const [del, setDel] = useState(false)
  useEffect(() => { if (item) { setF(item); setErr(false) } }, [item])
  if (!item) return null
  const set = <K extends keyof Equipment>(k: K, v: Equipment[K]) => setF((p) => ({ ...p, [k]: v }))
  const history = moves.filter((m) => m.equipment_id === item.id).sort((a, b) => b.placed_at.localeCompare(a.placed_at))
  const save = async () => {
    if (!f.name?.trim()) return setErr(true)
    setBusy(true)
    try {
      const { id: _i, created_at: _c, ...row } = f as Equipment
      if (item.id) await db.update('equipment', item.id, row)
      else await db.insert('equipment', row)
      invalidate('equipment')
      toast.success('Saved')
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Modal open onClose={onClose} title={item.id ? f.name || 'Equipment' : 'Add equipment'} width="max-w-xl"
        footer={<>{item.id && <Button variant="ghost" className="mr-auto text-red-600" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setDel(true)}>Delete</Button>}<Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save</Button></>}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name" required error={err && !f.name?.trim()} className="col-span-2"><Input autoFocus={!item.id} value={f.name ?? ''} onChange={(e) => set('name', e.target.value)} placeholder="e.g. LGR 7000XLi dehumidifier" /></Field>
          <Field label="Type"><Select value={f.kind} onChange={(e) => set('kind', e.target.value as EquipmentKind)}>{EQUIPMENT_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select></Field>
          <Field label="Status"><Select value={f.status} onChange={(e) => set('status', e.target.value as Equipment['status'])}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k} disabled={k === 'on_job' && !f.project_id}>{v.label}</option>)}</Select></Field>
          <Field label="Asset tag" hint="The number on the sticker"><Input value={f.asset_tag ?? ''} onChange={(e) => set('asset_tag', e.target.value || null)} className="font-mono" placeholder="DH-01" /></Field>
          <Field label="Serial #"><Input value={f.serial ?? ''} onChange={(e) => set('serial', e.target.value || null)} /></Field>
          <Field label="Day rate charged" hint="For billing and job costing"><AmountInput value={f.daily_rate ?? 0} onValue={(v) => set('daily_rate', v ?? 0)} /></Field>
          <Field label="Notes" className="col-span-2"><Textarea rows={2} value={f.notes ?? ''} onChange={(e) => set('notes', e.target.value || null)} placeholder="Filter changed, last service date…" /></Field>
        </div>
        {history.length > 0 && (
          <div className="mt-4">
            <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 mb-1.5">History</p>
            <ul className="divide-y divide-ink-100 rounded-lg border border-ink-150">
              {history.map((m) => {
                const p = projects.find((x) => x.id === m.project_id)
                return <li key={m.id} className="flex items-center gap-3 px-3 py-2 text-sm"><span className="flex-1 truncate">{p ? `${p.job_number} · ${p.name}` : 'Deleted job'}</span><span className="text-xs text-ink-500">{fmtDate(m.placed_at)} – {m.removed_at ? fmtDate(m.removed_at) : 'now'}</span><span className="text-xs font-semibold num w-14 text-right">{daysOut(m.placed_at, m.removed_at)} d</span></li>
              })}
            </ul>
          </div>
        )}
      </Modal>
      <Confirm open={del} onClose={() => setDel(false)} title="Delete this equipment?" message="Its history is deleted too. Use Retired to keep the history." onConfirm={async () => { await db.remove('equipment', item.id!); invalidate('equipment', 'equipment_moves'); toast.success('Deleted'); onClose() }} />
    </>
  )
}

function PlaceDialog({ item, projects, onClose, fixedProject }: { item: Equipment | null; projects: Project[]; onClose: () => void; fixedProject?: string }) {
  const [pid, setPid] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => setPid(fixedProject ?? ''), [item, fixedProject])
  if (!item) return null
  const active = projects.filter((p) => p.status === 'active' && p.id !== item.project_id)
  return (
    <Modal open onClose={onClose} title={`Send ${item.name} to a job`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!pid} onClick={async () => { setBusy(true); await place(item, pid); invalidate('equipment', 'equipment_moves'); setBusy(false); toast.success('Equipment placed'); onClose() }}>Place on job</Button></>}>
      <Field label="Job"><Select value={pid} onChange={(e) => setPid(e.target.value)}><option value="">— Select an active job —</option>{active.map((p) => <option key={p.id} value={p.id}>{p.job_number} · {p.name}</option>)}</Select></Field>
      <p className="text-xs text-ink-500 mt-2">Days on site start counting today.{item.project_id ? ' It is taken off its current job first.' : ''}</p>
    </Modal>
  )
}

/** Equipment section on the project page */
export function ProjectEquipmentCard({ project }: { project: Project }) {
  const { data: items } = useTable('equipment')
  const { data: moves } = useTable('equipment_moves')
  const [add, setAdd] = useState(false)
  const [pick, setPick] = useState('')
  const here = items.filter((e) => e.project_id === project.id && e.status === 'on_job')
  const past = moves.filter((m) => m.project_id === project.id && m.removed_at)
  if (!here.length && !past.length && project.status !== 'active') return null
  const free = items.filter((e) => e.status === 'available')
  const days = moves.filter((m) => m.project_id === project.id).reduce((a, m) => a + daysOut(m.placed_at, m.removed_at) * Number(items.find((e) => e.id === m.equipment_id)?.daily_rate ?? 0), 0)
  return (
    <Card>
      <CardHeader title="Equipment on site" subtitle={days ? `${money(days)} billable at day rates` : 'Tracked by asset tag'} action={<Button size="xs" icon={<Plus className="w-3 h-3" />} onClick={() => setAdd(true)} disabled={!free.length}>Place equipment</Button>} />
      {here.length === 0 ? <p className="px-4 pb-4 text-xs text-ink-400">{past.length ? `Nothing on site now. ${past.length} placement${past.length === 1 ? '' : 's'} in the history.` : 'No equipment on site.'}</p> : (
        <ul className="divide-y divide-ink-100 border-t border-ink-100">
          {here.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-4 py-2">
              <Fan className="w-4 h-4 text-ink-400" />
              <span className="text-sm font-medium flex-1 truncate">{e.name} {e.asset_tag && <span className="font-mono text-xs text-ink-500">{e.asset_tag}</span>}</span>
              <span className="text-xs text-ink-500 num">{daysOut(e.placed_at)} day{daysOut(e.placed_at) === 1 ? '' : 's'}</span>
              <Button size="xs" variant="ghost" onClick={async () => { await takeBack(e); invalidate('equipment', 'equipment_moves'); toast.success(`${e.name} taken off the job`) }}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
      <Modal open={add} onClose={() => setAdd(false)} title="Place equipment on this job" footer={<><Button variant="ghost" onClick={() => setAdd(false)}>Cancel</Button><Button variant="primary" disabled={!pick} onClick={async () => { const e = items.find((x) => x.id === pick)!; await place(e, project.id); invalidate('equipment', 'equipment_moves'); setPick(''); setAdd(false); toast.success('Equipment placed') }}>Place</Button></>}>
        <Field label="Unit (in the shop)"><Select value={pick} onChange={(e) => setPick(e.target.value)}><option value="">— Select —</option>{free.map((e) => <option key={e.id} value={e.id}>{e.asset_tag ? `${e.asset_tag} · ` : ''}{e.name}</option>)}</Select></Field>
      </Modal>
    </Card>
  )
}

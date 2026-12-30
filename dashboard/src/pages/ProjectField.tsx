import { useEffect, useMemo, useRef, useState } from 'react'
import { verifyUrl } from '@/lib/verify'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { PdfButton } from '@/components/PdfButton'
import { FitWidth } from '@/components/FitWidth'
import { pdfName } from '@/lib/pdf'
import { ArrowLeft, Camera, CalendarDays, ChevronLeft, ChevronRight, Droplets, EyeOff, FileText, Pencil, Plus, Trash2, Wallet, X } from 'lucide-react'
import { Button, Card, CardHeader, ComboInput, Empty, Field, IconButton, Input, Modal, Select, Switch, Textarea } from '@/components/ui'
import { Confirm } from '@/components/dialogs'
import { DocShell, Section } from '@/components/docs/DocShell'
import { db, logActivity } from '@/lib/db'
import { invalidate, useCompany, useTable } from '@/lib/store'
import { EQUIPMENT, MATERIALS, ROOMS, equipmentDays, expenseCategory, gpp, isDry, projectCosting, timeLabel, visitHours, visitType, VISIT_STATUS } from '@/lib/field'
import { removeJobFile, uploadJobFile, useFileUrls } from '@/lib/files'
import { fmtDate, money, today } from '@/lib/format'
import type { DryingLog, JobPhoto, MoistureReading, Project, Visit } from '@/lib/types'
import { CrewChips, VisitDialog } from './Schedule'
import { ExpenseDialog } from './Expenses'
import { cn } from '@/lib/cn'

/* ── Schedule ───────────────────────────────────────────────────── */
export function ProjectSchedule({ project }: { project: Project }) {
  const { data: visits } = useTable('visits')
  const { data: crew } = useTable('crew')
  const [edit, setEdit] = useState<Visit | null>(null)
  const [create, setCreate] = useState<Partial<Visit> | null>(null)
  const list = visits.filter((v) => v.project_id === project.id).sort((a, b) => a.start_at.localeCompare(b.start_at))
  const now = Date.now()
  const upcoming = list.filter((v) => new Date(v.start_at).getTime() >= now - 12 * 3600000 && v.status !== 'done' && v.status !== 'cancelled')
  const past = list.filter((v) => !upcoming.includes(v)).reverse()
  const hours = list.filter((v) => v.status === 'done').reduce((a, v) => a + visitHours(v) * Math.max(v.crew_ids?.length ?? 0, 1), 0)
  const row = (v: Visit) => (
    <button key={v.id} onClick={() => setEdit(v)} className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-ink-50 text-left">
      <span className={cn('w-2 h-2 rounded-full shrink-0', visitType(v.visit_type).dot)} />
      <span className="w-[130px] shrink-0 text-xs text-ink-500 num">{new Date(v.start_at).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' })} · {timeLabel(v.start_at)}</span>
      <span className="flex-1 min-w-0 text-sm font-medium text-ink-900 truncate">{v.title}</span>
      <span className={cn('text-2xs font-semibold hidden sm:inline', v.status === 'done' ? 'text-emerald-700' : v.status === 'cancelled' ? 'text-ink-400' : 'text-ink-500')}>{VISIT_STATUS[v.status]}</span>
      <CrewChips ids={v.crew_ids ?? []} crew={crew} />
    </button>
  )
  return (
    <>
      <Card>
        <CardHeader title="Site visits" subtitle={`${list.length} visit${list.length === 1 ? '' : 's'} · ${hours} crew hours completed`} action={<Button size="xs" variant="primary" icon={<Plus className="w-3 h-3" />} onClick={() => setCreate({ project_id: project.id })}>Schedule visit</Button>} />
        {list.length === 0 ? <Empty icon={<CalendarDays className="w-5 h-5" />} title="No visits yet" description="Schedule the crew for this job." /> : (
          <>
            {upcoming.length > 0 && <><p className="px-4 pt-1 text-2xs font-semibold uppercase tracking-wider text-ink-400">Upcoming</p><div className="divide-y divide-ink-100">{upcoming.map(row)}</div></>}
            {past.length > 0 && <><p className="px-4 pt-3 text-2xs font-semibold uppercase tracking-wider text-ink-400">Past</p><div className="divide-y divide-ink-100 pb-1">{past.map(row)}</div></>}
          </>
        )}
      </Card>
      <VisitDialog open={!!edit || !!create} visit={edit} initial={create ?? undefined} onClose={() => { setEdit(null); setCreate(null) }} />
    </>
  )
}

/* ── Photos ─────────────────────────────────────────────────────── */
export function ProjectPhotos({ project }: { project: Project }) {
  const { data: photos } = useTable('job_photos')
  const { data: logs } = useTable('drying_logs')
  const list = photos.filter((p) => p.project_id === project.id).sort((a, b) => b.taken_at.localeCompare(a.taken_at))
  const urls = useFileUrls(list.map((p) => p.path))
  const [room, setRoom] = useState('')
  const [filter, setFilter] = useState('')
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null)
  const [view, setView] = useState<number | null>(null)
  const [edit, setEdit] = useState<JobPhoto | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const rooms = useMemo(() => [...new Set([...list.map((p) => p.room), ...logs.filter((l) => l.project_id === project.id).map((l) => l.room)].filter(Boolean) as string[])].sort(), [list, logs, project.id])
  const shown = list.filter((p) => !filter || (p.room ?? '') === filter)
  const upload = async (files: FileList | null) => {
    if (!files?.length) return
    const arr = [...files]
    setBusy({ done: 0, total: arr.length })
    let ok = 0
    for (const file of arr) {
      try {
        const path = await uploadJobFile(`${project.id}/photos`, file)
        await db.insert('job_photos', { project_id: project.id, path, room: room || null, taken_at: new Date(file.lastModified || Date.now()).toISOString() })
        ok++
      } catch (e) {
        toast.error(`${file.name}: ${(e as Error).message}`)
      }
      setBusy({ done: ok, total: arr.length })
    }
    if (ok) await logActivity('project', project.id, 'photos', `${ok} photo${ok === 1 ? '' : 's'} added${room ? ` (${room})` : ''}`)
    invalidate('job_photos', 'activity')
    setBusy(null)
    if (fileRef.current) fileRef.current.value = ''
    if (ok) toast.success(`${ok} photo${ok === 1 ? '' : 's'} uploaded`)
  }
  const groups = useMemo(() => {
    const m = new Map<string, JobPhoto[]>()
    for (const p of shown) m.set(p.room || 'General', [...(m.get(p.room || 'General') ?? []), p])
    return [...m.entries()]
  }, [shown])
  return (
    <>
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Room / area for these photos" className="w-full sm:w-60"><ComboInput listId="photo-rooms" options={[...new Set([...rooms, ...ROOMS])]} value={room} onChange={(e) => setRoom(e.target.value)} placeholder="e.g. Basement" /></Field>
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
          <Button variant="primary" icon={<Camera className="w-3.5 h-3.5" />} loading={!!busy} onClick={() => fileRef.current?.click()}>{busy ? `Uploading ${busy.done}/${busy.total}` : 'Take or upload photos'}</Button>
          {rooms.length > 0 && (
            <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="h-9 w-44 text-xs sm:ml-auto">
              <option value="">All rooms ({list.length})</option>
              {rooms.map((r) => <option key={r} value={r}>{r} ({list.filter((p) => p.room === r).length})</option>)}
            </Select>
          )}
        </div>
        <p className="text-2xs text-ink-500 mt-2">On a phone this opens the camera. Photos are resized and stored privately. They also show on the client's project page unless you hide them (open a photo, then edit).</p>
      </Card>
      {list.length === 0 ? <Card className="mt-4"><Empty icon={<Camera className="w-5 h-5" />} title="No photos yet" description="Document the damage on arrival, during the work and at completion." /></Card> : groups.map(([g, ps]) => (
        <Card key={g} className="mt-4 p-4">
          <h3 className="text-sm font-semibold mb-3">{g} <span className="text-ink-400 font-normal">{ps.length}</span></h3>
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
            {ps.map((p) => (
              <button key={p.id} onClick={() => setView(shown.indexOf(p))} className="group relative aspect-square rounded-lg overflow-hidden bg-ink-100">
                {urls[p.path] ? <img src={urls[p.path]} alt={p.caption ?? ''} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition" /> : null}
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-4 text-[10px] text-white text-left truncate">{p.caption || fmtDate(p.taken_at, 'MMM d, h:mm a')}</span>
                {p.client_visible === false && <span title="Hidden from the client" className="absolute top-1 right-1 w-5 h-5 rounded-md bg-black/60 text-white flex items-center justify-center"><EyeOff className="w-3 h-3" /></span>}
              </button>
            ))}
          </div>
        </Card>
      ))}
      {view !== null && shown[view] && (
        <div className="fixed inset-0 z-50 bg-black/90 flex flex-col" onClick={() => setView(null)}>
          <div className="flex items-center justify-between px-4 py-3 text-white" onClick={(e) => e.stopPropagation()}>
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{shown[view].caption || shown[view].room || 'Photo'}</p>
              <p className="text-xs text-white/60">{shown[view].room ? `${shown[view].room} · ` : ''}{fmtDate(shown[view].taken_at, 'MMM d, yyyy h:mm a')}</p>
            </div>
            <div className="flex gap-1">
              <button className="w-9 h-9 rounded-lg hover:bg-white/10 flex items-center justify-center" aria-label="Edit" onClick={() => setEdit(shown[view])}><Pencil className="w-4 h-4" /></button>
              <button className="w-9 h-9 rounded-lg hover:bg-white/10 flex items-center justify-center" aria-label="Close" onClick={() => setView(null)}><X className="w-5 h-5" /></button>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center gap-2 px-2 min-h-0" onClick={(e) => e.stopPropagation()}>
            <button aria-label="Previous" disabled={view === 0} onClick={() => setView(view - 1)} className="w-10 h-10 rounded-full text-white hover:bg-white/10 disabled:opacity-20 flex items-center justify-center shrink-0"><ChevronLeft className="w-6 h-6" /></button>
            <img src={urls[shown[view].path]} alt="" className="max-h-full max-w-full object-contain rounded" />
            <button aria-label="Next" disabled={view === shown.length - 1} onClick={() => setView(view + 1)} className="w-10 h-10 rounded-full text-white hover:bg-white/10 disabled:opacity-20 flex items-center justify-center shrink-0"><ChevronRight className="w-6 h-6" /></button>
          </div>
        </div>
      )}
      <PhotoDialog photo={edit} rooms={rooms} onClose={() => setEdit(null)} onDeleted={() => setView(null)} />
    </>
  )
}

function PhotoDialog({ photo, rooms, onClose, onDeleted }: { photo: JobPhoto | null; rooms: string[]; onClose: () => void; onDeleted: () => void }) {
  const [f, setF] = useState<Partial<JobPhoto>>({})
  const [del, setDel] = useState(false)
  useEffect(() => { if (photo) setF(photo) }, [photo])
  if (!photo) return null
  return (
    <>
      <Modal open onClose={onClose} title="Photo details" footer={<><Button variant="ghost" className="mr-auto text-red-600" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setDel(true)}>Delete</Button><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={async () => { await db.update('job_photos', photo.id, { room: f.room || null, caption: f.caption || null, client_visible: f.client_visible !== false }); invalidate('job_photos'); toast.success('Saved'); onClose() }}>Save</Button></>}>
        <div className="space-y-3">
          <Field label="Room / area"><ComboInput listId="photo-rooms-2" options={[...new Set([...rooms, ...ROOMS])]} value={f.room ?? ''} onChange={(e) => setF({ ...f, room: e.target.value })} /></Field>
          <Field label="Caption"><Input value={f.caption ?? ''} onChange={(e) => setF({ ...f, caption: e.target.value })} placeholder="e.g. Water line 14in on drywall" /></Field>
          <Switch checked={f.client_visible !== false} onChange={(v) => setF({ ...f, client_visible: v })} label="Show on the client's project page" description="Turn off for photos meant only for the team or the adjuster." />
        </div>
      </Modal>
      <Confirm open={del} onClose={() => setDel(false)} title="Delete this photo?" message="It can't be recovered." onConfirm={async () => { await db.remove('job_photos', photo.id); await removeJobFile(photo.path); invalidate('job_photos'); toast.success('Photo deleted'); onDeleted(); onClose() }} />
    </>
  )
}

/* ── Drying ─────────────────────────────────────────────────────── */
export function ProjectDrying({ project }: { project: Project }) {
  const nav = useNavigate()
  const { company } = useCompany()
  const { data: logs } = useTable('drying_logs')
  const [edit, setEdit] = useState<Partial<DryingLog> | null>(null)
  const unit = company?.temp_unit ?? 'F'
  const list = logs.filter((l) => l.project_id === project.id)
  const rooms = [...new Set(list.map((l) => l.room))].sort()
  const dates = [...new Set(list.map((l) => l.log_date))].sort()
  const eq = equipmentDays(list)
  const lastByRoom = (room: string) => list.filter((l) => l.room === room).sort((a, b) => b.log_date.localeCompare(a.log_date))[0]
  const allDry = rooms.length > 0 && rooms.every((r) => (lastByRoom(r)?.readings ?? []).every(isDry))
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="text-sm text-ink-600">{dates.length ? <>Day {dates.length} of drying · {rooms.length} area{rooms.length === 1 ? '' : 's'} · {allDry ? <span className="text-emerald-700 font-semibold">all readings at goal</span> : <span className="text-copper-700 font-semibold">still drying</span>}</> : 'No readings yet'}</div>
        <div className="flex gap-2">
          {list.length > 0 && <Button icon={<FileText className="w-3.5 h-3.5" />} onClick={() => nav(`/projects/${project.id}/drying-report`)}>Drying report</Button>}
          <Button variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setEdit({ log_date: today(), room: rooms[0] ?? '' })}>Log readings</Button>
        </div>
      </div>
      {list.length === 0 ? <Card><Empty icon={<Droplets className="w-5 h-5" />} title="No drying logs" description="Record atmospheric readings, equipment and moisture readings at each visit." /></Card> : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            {EQUIPMENT.map((e) => <Card key={e.key} className="p-3.5"><p className="text-2xs text-ink-500">{e.label}</p><p className="text-base font-bold num mt-0.5">{eq[e.key]} <span className="text-xs font-medium text-ink-500">unit-days</span></p></Card>)}
          </div>
          {rooms.map((room) => <RoomTable key={room} room={room} logs={list.filter((l) => l.room === room)} unit={unit} onEdit={setEdit} />)}
        </>
      )}
      <DryingLogDialog log={edit} project={project} rooms={rooms} onClose={() => setEdit(null)} />
    </>
  )
}

function RoomTable({ room, logs, unit, onEdit }: { room: string; logs: DryingLog[]; unit: 'C' | 'F'; onEdit: (l: DryingLog) => void }) {
  const sorted = [...logs].sort((a, b) => a.log_date.localeCompare(b.log_date))
  const points = [...new Map(sorted.flatMap((l) => l.readings.map((r) => [`${r.material}|${r.location ?? ''}`, r] as const))).values()]
  const cell = (l: DryingLog, key: string) => l.readings.find((r) => `${r.material}|${r.location ?? ''}` === key)
  return (
    <Card className="mb-4">
      <CardHeader title={room} subtitle={`${sorted.length} day${sorted.length === 1 ? '' : 's'} logged`} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="th">Reading</th>
              <th className="th text-right">Goal</th>
              {sorted.map((l) => <th key={l.id} className="th text-right whitespace-nowrap"><button onClick={() => onEdit(l)} className="hover:text-copper-600">{fmtDate(l.log_date, 'MMM d')}</button></th>)}
            </tr>
          </thead>
          <tbody>
            <tr className="bg-ink-50/60">
              <td className="td text-xs text-ink-600">Temp / RH / GPP</td><td className="td" />
              {sorted.map((l) => <td key={l.id} className="td text-right text-xs num text-ink-600 whitespace-nowrap">{l.temp ?? '—'}°{unit} · {l.rh ?? '—'}% · {gpp(l.temp, l.rh, unit) ?? '—'}</td>)}
            </tr>
            <tr className="bg-ink-50/60">
              <td className="td text-xs text-ink-600">Equipment</td><td className="td" />
              {sorted.map((l) => <td key={l.id} className="td text-right text-xs num text-ink-600 whitespace-nowrap">{[l.dehumidifiers && `${l.dehumidifiers} dehu`, l.air_movers && `${l.air_movers} AM`, l.air_scrubbers && `${l.air_scrubbers} AS`, l.heaters && `${l.heaters} heat`].filter(Boolean).join(' · ') || '—'}</td>)}
            </tr>
            {points.map((p) => {
              const key = `${p.material}|${p.location ?? ''}`
              return (
                <tr key={key} className="border-t border-ink-100">
                  <td className="td"><div className="font-medium text-ink-900">{p.material}</div>{p.location && <div className="text-xs text-ink-500">{p.location}</div>}</td>
                  <td className="td text-right num text-ink-500">{p.goal ?? '—'}</td>
                  {sorted.map((l) => {
                    const r = cell(l, key)
                    return <td key={l.id} className={cn('td text-right num font-semibold', !r ? 'text-ink-300' : isDry(r) ? 'text-emerald-700' : 'text-copper-700')}>{r?.value ?? '—'}</td>
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function DryingLogDialog({ log, project, rooms, onClose }: { log: Partial<DryingLog> | null; project: Project; rooms: string[]; onClose: () => void }) {
  const { company } = useCompany()
  const { data: logs } = useTable('drying_logs')
  const unit = company?.temp_unit ?? 'F'
  const [f, setF] = useState<Partial<DryingLog>>({})
  const [busy, setBusy] = useState(false)
  const [del, setDel] = useState(false)
  useEffect(() => {
    if (!log) return
    if (log.id) return setF(log)
    setF(prefill(log.room ?? '', log.log_date ?? today()))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log])
  // A new day starts from the last log for the room: same equipment and reading points
  function prefill(room: string, date: string): Partial<DryingLog> {
    const prev = logs.filter((l) => l.project_id === project.id && l.room === room && l.log_date < date).sort((a, b) => b.log_date.localeCompare(a.log_date))[0]
    return {
      room, log_date: date,
      dehumidifiers: prev?.dehumidifiers ?? 0, air_movers: prev?.air_movers ?? 0, air_scrubbers: prev?.air_scrubbers ?? 0, heaters: prev?.heaters ?? 0,
      readings: prev ? prev.readings.map((r) => ({ ...r, value: null })) : [{ material: 'Drywall', location: '', value: null, goal: null }],
      technician: prev?.technician ?? '',
    }
  }
  if (!log) return null
  const setR = (i: number, patch: Partial<MoistureReading>) => setF((x) => ({ ...x, readings: (x.readings ?? []).map((r, j) => (j === i ? { ...r, ...patch } : r)) }))
  const num = (v: string) => (v === '' ? null : Number(v))
  const save = async () => {
    if (!f.room?.trim() || !f.log_date) return toast.error('Add the room and date')
    setBusy(true)
    try {
      const row = {
        project_id: project.id, log_date: f.log_date, room: f.room.trim(), temp: f.temp ?? null, rh: f.rh ?? null,
        dehumidifiers: Number(f.dehumidifiers) || 0, air_movers: Number(f.air_movers) || 0, air_scrubbers: Number(f.air_scrubbers) || 0, heaters: Number(f.heaters) || 0,
        readings: (f.readings ?? []).filter((r) => r.material?.trim()), technician: f.technician || null, notes: f.notes || null,
      }
      if (log.id) await db.update('drying_logs', log.id, row)
      else {
        await db.insert('drying_logs', row)
        await logActivity('project', project.id, 'drying', `Drying readings logged for ${row.room} (${fmtDate(row.log_date)})`)
      }
      invalidate('drying_logs', 'activity')
      toast.success('Readings saved')
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const g = gpp(f.temp, f.rh, unit)
  return (
    <>
      <Modal open onClose={onClose} title={log.id ? 'Edit readings' : 'Log readings'} subtitle={`${project.job_number} · ${project.name}`} width="max-w-2xl"
        footer={<>{log.id && <Button variant="ghost" className="mr-auto text-red-600" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setDel(true)}>Delete</Button>}<Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save readings</Button></>}>
        <div className="grid grid-cols-6 gap-3">
          <Field label="Room / area" required className="col-span-6 sm:col-span-2"><ComboInput listId="dry-rooms" options={[...new Set([...rooms, ...ROOMS])]} value={f.room ?? ''} onChange={(e) => setF(log.id ? { ...f, room: e.target.value } : { ...prefill(e.target.value, f.log_date ?? today()), temp: f.temp, rh: f.rh })} /></Field>
          <Field label="Date" required className="col-span-3 sm:col-span-2"><Input type="date" value={f.log_date ?? ''} max={today()} onChange={(e) => setF({ ...f, log_date: e.target.value })} /></Field>
          <Field label="Technician" className="col-span-3 sm:col-span-2"><Input value={f.technician ?? ''} onChange={(e) => setF({ ...f, technician: e.target.value })} /></Field>
          <div className="col-span-6 pt-1 text-2xs font-semibold uppercase tracking-wider text-ink-400">Atmosphere (inside the affected area)</div>
          <Field label={`Temperature °${unit}`} className="col-span-2"><Input type="number" step="0.1" value={f.temp ?? ''} onChange={(e) => setF({ ...f, temp: num(e.target.value) })} /></Field>
          <Field label="Relative humidity %" className="col-span-2"><Input type="number" step="0.1" min="0" max="100" value={f.rh ?? ''} onChange={(e) => setF({ ...f, rh: num(e.target.value) })} /></Field>
          <Field label="GPP" hint="Calculated" className="col-span-2"><Input readOnly value={g ?? ''} className="bg-ink-50" /></Field>
          <div className="col-span-6 pt-1 text-2xs font-semibold uppercase tracking-wider text-ink-400">Equipment running</div>
          {EQUIPMENT.map((e) => <Field key={e.key} label={e.label} className="col-span-3 sm:col-span-3 md:col-span-3 lg:col-span-3"><Input type="number" min="0" value={f[e.key] ?? 0} onChange={(ev) => setF({ ...f, [e.key]: Number(ev.target.value) })} /></Field>)}
          <div className="col-span-6 pt-1 flex items-center justify-between">
            <span className="text-2xs font-semibold uppercase tracking-wider text-ink-400">Moisture readings</span>
            <Button size="xs" variant="ghost" icon={<Plus className="w-3 h-3" />} onClick={() => setF({ ...f, readings: [...(f.readings ?? []), { material: '', location: '', value: null, goal: null }] })}>Add point</Button>
          </div>
          <div className="col-span-6 space-y-2">
            {(f.readings ?? []).map((r, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-12 sm:col-span-3"><ComboInput listId="materials" options={MATERIALS} value={r.material} onChange={(e) => setR(i, { material: e.target.value })} placeholder="Material" /></div>
                <div className="col-span-12 sm:col-span-4"><Input value={r.location ?? ''} onChange={(e) => setR(i, { location: e.target.value })} placeholder="Where (e.g. north wall, 12in)" /></div>
                <div className="col-span-5 sm:col-span-2"><Input type="number" step="0.1" value={r.value ?? ''} onChange={(e) => setR(i, { value: num(e.target.value) })} placeholder="Reading" className={cn(r.value !== null && r.goal !== null && (isDry(r) ? 'border-emerald-300' : 'border-copper-300'))} /></div>
                <div className="col-span-5 sm:col-span-2"><Input type="number" step="0.1" value={r.goal ?? ''} onChange={(e) => setR(i, { goal: num(e.target.value) })} placeholder="Goal" /></div>
                <div className="col-span-2 sm:col-span-1 flex justify-end"><IconButton label="Remove" onClick={() => setF({ ...f, readings: (f.readings ?? []).filter((_, j) => j !== i) })}><X className="w-3.5 h-3.5" /></IconButton></div>
              </div>
            ))}
            <p className="text-2xs text-ink-500">Goal: the reading from an unaffected area of the same material (the dry standard). Readings at or below the goal show green.</p>
          </div>
          <Field label="Notes" className="col-span-6"><Textarea rows={2} value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="e.g. Removed 2 air movers; baseboards pulled in hallway" /></Field>
        </div>
      </Modal>
      <Confirm open={del} onClose={() => setDel(false)} title="Delete these readings?" message="This day's log for the room is removed." onConfirm={async () => { await db.remove('drying_logs', log.id!); invalidate('drying_logs'); toast.success('Deleted'); onClose() }} />
    </>
  )
}

/* ── Costs ──────────────────────────────────────────────────────── */
export function ProjectCosts({ project }: { project: Project }) {
  const { company } = useCompany()
  const { data: invoices } = useTable('invoices')
  const { data: expenses } = useTable('expenses')
  const { data: visits } = useTable('visits')
  const { data: entries } = useTable('time_entries')
  const { data: crew } = useTable('crew')
  const [edit, setEdit] = useState<Partial<import('@/lib/types').Expense> | null>(null)
  const c = projectCosting(project.id, invoices, expenses, visits, company, { entries, crew })
  const list = expenses.filter((e) => e.project_id === project.id).sort((a, b) => b.spent_on.localeCompare(a.spent_on))
  const estimate = invoices.filter((i) => i.project_id === project.id && i.kind === 'estimate' && ['accepted', 'converted'].includes(i.status)).reduce((a, i) => a + i.total, 0)
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Card className="p-3.5"><p className="text-2xs text-ink-500">Billed (before HST)</p><p className="text-base font-bold num mt-0.5">{money(c.revenue)}</p></Card>
        <Card className="p-3.5"><p className="text-2xs text-ink-500">Job costs</p><p className="text-base font-bold num mt-0.5">{money(c.costs)}</p></Card>
        <Card className="p-3.5"><p className="text-2xs text-ink-500">Gross profit</p><p className={cn('text-base font-bold num mt-0.5', c.profit < 0 ? 'text-red-600' : 'text-emerald-600')}>{money(c.profit)}</p></Card>
        <Card className="p-3.5"><p className="text-2xs text-ink-500">Margin</p><p className={cn('text-base font-bold num mt-0.5', (c.margin ?? 0) < 0 ? 'text-red-600' : 'text-ink-900')}>{c.margin === null ? '—' : `${c.margin}%`}</p></Card>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-4 lg:order-2 self-start">
          <h3 className="text-sm font-semibold mb-2">Cost breakdown</h3>
          {c.byCategory.map((x) => (
            <div key={x.category} className="py-1.5">
              <div className="flex justify-between text-sm"><span className="text-ink-600">{expenseCategory(x.category)}</span><span className="num font-medium">{money(x.amount)}</span></div>
              <div className="h-1.5 bg-ink-100 rounded-full mt-1 overflow-hidden"><div className="h-full bg-copper-400 rounded-full" style={{ width: `${(x.amount / Math.max(c.costs, 0.01)) * 100}%` }} /></div>
            </div>
          ))}
          {c.crewLabour > 0 && (
            <div className="py-1.5">
              <div className="flex justify-between text-sm"><span className="text-ink-600">Crew time ({c.crewHours} h)</span><span className="num font-medium">{money(c.crewLabour)}</span></div>
              <div className="h-1.5 bg-ink-100 rounded-full mt-1 overflow-hidden"><div className="h-full bg-navy-700 rounded-full" style={{ width: `${(c.crewLabour / Math.max(c.costs, 0.01)) * 100}%` }} /></div>
            </div>
          )}
          {!c.byCategory.length && !c.crewLabour && <p className="text-xs text-ink-400">No costs recorded yet.</p>}
          <div className="text-2xs text-ink-500 mt-3 space-y-1">
            {c.crewHours > 0 && !c.crewLabour && <p>{c.crewHours} crew hours {c.labourSource === 'time_clock' ? 'clocked' : 'on completed visits'}. Set an hourly labour cost in Settings → Billing to include them.</p>}
            {c.crewLabour > 0 && (c.labourSource === 'time_clock' ? <p>Crew time = hours clocked on this job × each worker's cost rate (Time clock), or {money(company?.labour_cost_rate ?? 0)}/h when none is set.</p> : <p>Crew time = hours on completed visits × {money(company?.labour_cost_rate ?? 0)}/h (Settings). Once the crew clocks in on this job, real hours are used instead.</p>)}
            {estimate > 0 && <p>Approved estimates: {money(estimate)} incl. HST.</p>}
            <p>Costs and revenue are before HST.</p>
          </div>
        </Card>
        <Card className="lg:col-span-2 lg:order-1">
          <CardHeader title="Expenses" action={<Button size="xs" variant="primary" icon={<Plus className="w-3 h-3" />} onClick={() => setEdit({ project_id: project.id })}>Add expense</Button>} />
          {list.length === 0 ? <Empty icon={<Wallet className="w-5 h-5" />} title="No expenses yet" description="Materials, subcontractors, disposal and rentals for this job." /> : (
            <table className="w-full"><tbody>
              {list.map((e) => (
                <tr key={e.id} className="tr-link" onClick={() => setEdit(e)}>
                  <td className="td text-ink-500 whitespace-nowrap w-[96px]">{fmtDate(e.spent_on, 'MMM d')}</td>
                  <td className="td"><div className="font-medium text-ink-900">{e.vendor}</div><div className="text-xs text-ink-500">{expenseCategory(e.category)}{e.description ? ` · ${e.description}` : ''}</div></td>
                  <td className="td text-right num font-medium">{money(e.amount)}</td>
                </tr>
              ))}
            </tbody></table>
          )}
        </Card>
      </div>
      <ExpenseDialog open={!!edit} expense={edit} onClose={() => setEdit(null)} />
    </>
  )
}

/* ── Printable drying report ────────────────────────────────────── */
export function DryingReport() {
  const { id } = useParams()
  const { company } = useCompany()
  const { data: projects, loading } = useTable('projects')
  const { data: clients } = useTable('clients')
  const { data: logs } = useTable('drying_logs')
  const { data: photos } = useTable('job_photos')
  const p = projects.find((x) => x.id === id)
  const list = logs.filter((l) => l.project_id === id).sort((a, b) => a.log_date.localeCompare(b.log_date))
  const pics = photos.filter((x) => x.project_id === id).sort((a, b) => a.taken_at.localeCompare(b.taken_at)).slice(0, 12)
  const urls = useFileUrls(pics.map((x) => x.path))
  if (!p) return loading ? null : <Empty title="Project not found" />
  const unit = company?.temp_unit ?? 'F'
  const c = clients.find((x) => x.id === p.client_id)
  const rooms = [...new Set(list.map((l) => l.room))]
  const dates = [...new Set(list.map((l) => l.log_date))]
  const eq = equipmentDays(list)
  const allDry = rooms.length > 0 && rooms.every((r) => (list.filter((l) => l.room === r).at(-1)?.readings ?? []).every(isDry))
  return (
    <>
      <div className="no-print flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <Link to={`/projects/${p.id}?tab=drying`} className="inline-flex items-center gap-1 text-xs text-ink-500 hover:text-ink-800 mb-2"><ArrowLeft className="w-3 h-3" /> {p.job_number}</Link>
          <h1 className="h-display text-[19px] font-bold text-ink-900">Drying report</h1>
          <p className="text-sm text-ink-500 mt-1">Download the PDF to send to the adjuster.</p>
        </div>
        <PdfButton variant="primary" filename={pdfName(p.job_number, 'Drying report')} />
      </div>
      <div className="print-area bg-ink-50 border border-ink-150 rounded-2xl p-2.5 sm:p-6 overflow-x-auto flex justify-center">
        <FitWidth>
        <DocShell
          company={company}
          verifyUrl={verifyUrl('r', p.id)}
          eyebrow="Water mitigation"
          title="Drying Report"
          subtitle={p.name}
          meta={[
            { label: 'Job #', value: p.job_number ?? '' },
            ...(p.claim_number ? [{ label: 'Claim #', value: p.claim_number }] : []),
            { label: 'Drying days', value: String(dates.length) },
            { label: 'Report date', value: fmtDate(today()) },
          ]}
          highlight={{ label: 'Status', value: allDry ? 'Dry standard met' : 'Drying in progress', tone: allDry ? 'green' : 'copper' }}
          footerNote="Calibrated moisture meter & thermo-hygrometer"
        >
          <Section n={1} title="Job">
            <div className="grid grid-cols-3 gap-x-5 text-[10px] leading-[1.6]">
              <div><div className="doc-label">Property</div>{p.loss_address}</div>
              <div><div className="doc-label">Client</div>{c?.name ?? '—'}</div>
              <div><div className="doc-label">Insurer / adjuster</div>{[p.insurer, p.adjuster_name].filter(Boolean).join(' · ') || '—'}</div>
              <div className="mt-1.5"><div className="doc-label">Type of loss</div>{p.loss_type ?? '—'}</div>
              <div className="mt-1.5"><div className="doc-label">Date of loss</div>{p.date_of_loss ? fmtDate(p.date_of_loss) : '—'}</div>
              <div className="mt-1.5"><div className="doc-label">Drying period</div>{dates.length ? `${fmtDate(dates[0])} – ${fmtDate(dates[dates.length - 1])}` : '—'}</div>
            </div>
          </Section>
          <Section n={2} title="Equipment on site" aside="unit-days">
            <div className="grid grid-cols-4 gap-3 text-[10px]">
              {EQUIPMENT.map((e) => <div key={e.key} className="rounded-[6px] border border-ink-200 px-2.5 py-1.5"><div className="doc-label">{e.label}</div><div className="text-[13px] font-bold num">{eq[e.key]}</div></div>)}
            </div>
          </Section>
          <Section n={3} title="Moisture & atmospheric readings" aside={`Temperature °${unit} · RH % · GPP`}>
            {rooms.map((room) => {
              const rl = list.filter((l) => l.room === room)
              const pts = [...new Map(rl.flatMap((l) => l.readings.map((r) => [`${r.material}|${r.location ?? ''}`, r] as const))).values()]
              return (
                <div key={room} className="mb-3 break-inside-avoid">
                  <div className="text-[10.5px] font-bold mb-1">{room}</div>
                  <table className="w-full text-[9px] border-collapse">
                    <thead>
                      <tr className="border-b border-ink-300">
                        <th className="text-left py-1 pr-2 font-semibold text-ink-500">Reading</th>
                        <th className="text-right py-1 px-1 font-semibold text-ink-500">Goal</th>
                        {rl.map((l) => <th key={l.id} className="text-right py-1 px-1 font-semibold text-ink-500 whitespace-nowrap">{fmtDate(l.log_date, 'MMM d')}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-ink-150 text-ink-600"><td className="py-1 pr-2">Temp / RH / GPP</td><td />{rl.map((l) => <td key={l.id} className="text-right px-1 num whitespace-nowrap">{l.temp ?? '—'} / {l.rh ?? '—'} / {gpp(l.temp, l.rh, unit) ?? '—'}</td>)}</tr>
                      <tr className="border-b border-ink-150 text-ink-600"><td className="py-1 pr-2">Dehu / AM / AS</td><td />{rl.map((l) => <td key={l.id} className="text-right px-1 num">{l.dehumidifiers} / {l.air_movers} / {l.air_scrubbers}</td>)}</tr>
                      {pts.map((pt) => {
                        const key = `${pt.material}|${pt.location ?? ''}`
                        return (
                          <tr key={key} className="border-b border-ink-150">
                            <td className="py-1 pr-2"><b>{pt.material}</b>{pt.location ? ` · ${pt.location}` : ''}</td>
                            <td className="text-right px-1 num text-ink-500">{pt.goal ?? '—'}</td>
                            {rl.map((l) => {
                              const r = l.readings.find((x) => `${x.material}|${x.location ?? ''}` === key)
                              return <td key={l.id} className="text-right px-1 num font-semibold" style={{ color: !r ? '#CBD5E1' : isDry(r) ? '#047857' : '#B45309' }}>{r?.value ?? '—'}</td>
                            })}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                  {rl.some((l) => l.notes) && <div className="text-[8.8px] text-ink-600 mt-1">{rl.filter((l) => l.notes).map((l) => <div key={l.id}><b>{fmtDate(l.log_date, 'MMM d')}:</b> {l.notes}</div>)}</div>}
                </div>
              )
            })}
            <p className="text-[8.5px] text-ink-500">Green: at or below the dry standard (goal) taken from unaffected material. Amber: above goal.</p>
          </Section>
          {pics.length > 0 && (
            <Section n={4} title="Photos" aside={`${pics.length} of ${photos.filter((x) => x.project_id === id).length}`}>
              <div className="grid grid-cols-4 gap-2">
                {pics.map((x) => (
                  <figure key={x.id} className="break-inside-avoid">
                    {urls[x.path] && <img src={urls[x.path]} alt="" className="w-full aspect-[4/3] object-cover rounded-[4px]" />}
                    <figcaption className="text-[8px] text-ink-500 mt-0.5 truncate">{[x.room, x.caption].filter(Boolean).join(' · ') || fmtDate(x.taken_at)}</figcaption>
                  </figure>
                ))}
              </div>
            </Section>
          )}
        </DocShell>
        </FitWidth>
      </div>
    </>
  )
}


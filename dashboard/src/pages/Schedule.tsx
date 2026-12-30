import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { CalendarDays, ChevronLeft, ChevronRight, Clock, MapPin, Navigation, Pencil, Phone, Plus, Trash2, Users, CheckCircle2, PlayCircle, Droplets, Camera } from 'lucide-react'
import { AmountInput, Button, Card, Empty, Field, IconButton, Input, Modal, PageHeader, PhoneInput, Select, Tabs, Textarea } from '@/components/ui'
import { Confirm } from '@/components/dialogs'
import { db, logActivity } from '@/lib/db'
import { invalidate, useTable } from '@/lib/store'
import { CREW_COLORS, VISIT_STATUS, VISIT_TYPES, addDaysTo, localInput, mapsLink, sameDay, startOfDay, startOfWeek, timeLabel, visitHours, visitType } from '@/lib/field'
import type { Crew, Visit, VisitStatus } from '@/lib/types'
import { cn } from '@/lib/cn'

const initials = (n: string) => n.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase()

export function CrewChips({ ids, crew, size = 'sm' }: { ids: string[]; crew: Crew[]; size?: 'sm' | 'md' }) {
  const list = ids.map((id) => crew.find((c) => c.id === id)).filter(Boolean) as Crew[]
  if (!list.length) return <span className="text-2xs text-ink-400">No crew assigned</span>
  return (
    <span className="inline-flex items-center -space-x-1">
      {list.map((c) => (
        <span key={c.id} title={`${c.name}${c.trade ? ` · ${c.trade}` : ''}`} className={cn('rounded-full ring-2 ring-white text-white font-semibold flex items-center justify-center', size === 'sm' ? 'w-5 h-5 text-[9px]' : 'w-7 h-7 text-[10px]')} style={{ background: c.color || '#64748B' }}>
          {initials(c.name)}
        </span>
      ))}
    </span>
  )
}

export function Schedule() {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const { data: visits, loading } = useTable('visits')
  const { data: crew } = useTable('crew')
  const { data: projects } = useTable('projects')
  const { data: clients } = useTable('clients')
  const [view, setView] = useState<'week' | 'day' | 'list'>(() => (window.innerWidth < 768 ? 'day' : 'week'))
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()))
  const [who, setWho] = useState('')
  const [edit, setEdit] = useState<Visit | null>(null)
  const [create, setCreate] = useState<Partial<Visit> | null>(null)
  const [crewOpen, setCrewOpen] = useState(false)
  useEffect(() => {
    if (params.get('new')) {
      setCreate({ project_id: params.get('project') })
      setParams({}, { replace: true })
    }
  }, [params, setParams])

  const shown = useMemo(() => visits.filter((v) => !who || v.crew_ids?.includes(who)).sort((a, b) => a.start_at.localeCompare(b.start_at)), [visits, who])
  const week = startOfWeek(anchor)
  const days = Array.from({ length: 7 }, (_, i) => addDaysTo(week, i))
  const step = (n: number) => setAnchor((a) => addDaysTo(a, view === 'week' ? n * 7 : n))
  const on = (d: Date) => shown.filter((v) => sameDay(new Date(v.start_at), d))
  const project = (id?: string | null) => projects.find((p) => p.id === id)
  const range =
    view === 'week'
      ? `${week.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })} – ${addDaysTo(week, 6).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}`
      : view === 'day'
        ? anchor.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })
        : 'Next 30 days'
  const today = startOfDay(new Date())
  const upcoming = shown.filter((v) => new Date(v.start_at) >= today && new Date(v.start_at) < addDaysTo(today, 30) && v.status !== 'cancelled')
  const setStatus = async (v: Visit, status: VisitStatus) => {
    await db.update('visits', v.id, { status })
    invalidate('visits')
    toast.success(status === 'done' ? 'Marked done' : status === 'in_progress' ? 'Marked on site' : 'Updated')
  }

  return (
    <>
      <PageHeader
        title="Schedule"
        subtitle="Site visits and crew assignments."
        actions={
          <>
            <Button icon={<Users className="w-3.5 h-3.5" />} onClick={() => setCrewOpen(true)}>Crew</Button>
            <Button variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setCreate({ start_at: atHour(view === 'day' ? anchor : today, 8) })}>Schedule visit</Button>
          </>
        }
      />
      <Card className="mb-4">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2">
            {view !== 'list' && (
              <>
                <IconButton label="Previous" onClick={() => step(-1)}><ChevronLeft className="w-4 h-4" /></IconButton>
                <Button size="xs" onClick={() => setAnchor(startOfDay(new Date()))}>Today</Button>
                <IconButton label="Next" onClick={() => step(1)}><ChevronRight className="w-4 h-4" /></IconButton>
              </>
            )}
            <span className="text-sm font-semibold text-ink-900 ml-1">{range}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={who} onChange={(e) => setWho(e.target.value)} className="h-8 w-44 text-xs">
              <option value="">All crew</option>
              {crew.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Tabs value={view} onChange={setView} items={[{ value: 'week', label: 'Week' }, { value: 'day', label: 'Day' }, { value: 'list', label: 'List' }]} />
          </div>
        </div>
      </Card>

      {view === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-2">
          {days.map((d) => {
            const items = on(d)
            const isToday = sameDay(d, new Date())
            return (
              <div key={d.toISOString()} className={cn('rounded-xl border bg-white min-h-[180px] flex flex-col', isToday ? 'border-copper-300 ring-1 ring-copper-200' : 'border-ink-150')}>
                <div className="flex items-center justify-between px-2.5 py-2 border-b border-ink-100">
                  <button onClick={() => { setAnchor(d); setView('day') }} className="text-left">
                    <span className="text-2xs uppercase tracking-wider text-ink-400">{d.toLocaleDateString('en-CA', { weekday: 'short' })}</span>
                    <span className={cn('ml-1.5 text-sm font-bold', isToday ? 'text-copper-600' : 'text-ink-800')}>{d.getDate()}</span>
                  </button>
                  <button aria-label="Add visit" onClick={() => setCreate({ start_at: atHour(d, 8) })} className="w-6 h-6 rounded-md text-ink-400 hover:bg-ink-100 hover:text-ink-700 flex items-center justify-center"><Plus className="w-3.5 h-3.5" /></button>
                </div>
                <div className="p-1.5 space-y-1.5 flex-1">
                  {items.map((v) => {
                    const t = visitType(v.visit_type)
                    const p = project(v.project_id)
                    return (
                      <button key={v.id} onClick={() => setEdit(v)} className={cn('w-full text-left rounded-lg border px-2 py-1.5 transition hover:shadow-card', t.tone, v.status === 'cancelled' && 'opacity-50 line-through', v.status === 'done' && 'opacity-70')}>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10.5px] font-semibold num">{timeLabel(v.start_at)}</span>
                          {v.status === 'done' ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : v.status === 'in_progress' ? <PlayCircle className="w-3 h-3 text-copper-600" /> : null}
                        </div>
                        <p className="text-xs font-semibold leading-snug mt-0.5 line-clamp-2">{v.title}</p>
                        {p && <p className="text-[10.5px] opacity-80 truncate">{p.job_number} · {p.name}</p>}
                        <div className="mt-1"><CrewChips ids={v.crew_ids ?? []} crew={crew} /></div>
                      </button>
                    )
                  })}
                  {!items.length && <p className="text-2xs text-ink-300 text-center pt-6 hidden md:block">—</p>}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {view === 'day' && (
        <div className="space-y-3">
          {on(anchor).length === 0 && !loading && <Card><Empty icon={<CalendarDays className="w-5 h-5" />} title="Nothing scheduled" description="No site visits on this day." action={<Button size="sm" variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setCreate({ start_at: atHour(anchor, 8) })}>Schedule visit</Button>} /></Card>}
          {on(anchor).map((v) => (
            <VisitCard key={v.id} v={v} crew={crew} project={project(v.project_id)} phone={clients.find((c) => c.id === project(v.project_id)?.client_id)?.phone} onEdit={() => setEdit(v)} onStatus={(s) => setStatus(v, s)} onOpen={(tab) => nav(`/projects/${v.project_id}?tab=${tab}`)} />
          ))}
        </div>
      )}

      {view === 'list' && (
        <Card>
          {upcoming.length === 0 ? <Empty icon={<CalendarDays className="w-5 h-5" />} title="No upcoming visits" /> : (
            <div className="divide-y divide-ink-100">
              {upcoming.map((v, i) => {
                const d = new Date(v.start_at)
                const newDay = i === 0 || !sameDay(d, new Date(upcoming[i - 1].start_at))
                const p = project(v.project_id)
                return (
                  <div key={v.id}>
                    {newDay && <div className="px-4 pt-3 pb-1 text-2xs font-semibold uppercase tracking-wider text-ink-400">{d.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })}</div>}
                    <button onClick={() => setEdit(v)} className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-ink-50 text-left">
                      <span className={cn('w-2 h-2 rounded-full shrink-0', visitType(v.visit_type).dot)} />
                      <span className="w-[72px] text-xs num text-ink-500 shrink-0">{timeLabel(v.start_at)}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium text-ink-900 truncate">{v.title}</span>
                        <span className="block text-xs text-ink-500 truncate">{p ? `${p.job_number} · ${p.name}` : v.address}</span>
                      </span>
                      <CrewChips ids={v.crew_ids ?? []} crew={crew} />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </Card>
      )}

      <VisitDialog open={!!create || !!edit} visit={edit} initial={create ?? undefined} onClose={() => { setEdit(null); setCreate(null) }} />
      <CrewDialog open={crewOpen} onClose={() => setCrewOpen(false)} />
    </>
  )
}

function atHour(d: Date, h: number) {
  const x = new Date(d)
  x.setHours(h, 0, 0, 0)
  return x.toISOString()
}

export function VisitCard({ v, crew, project, phone, onEdit, onStatus, onOpen }: { v: Visit; crew: Crew[]; project?: { id: string; name: string; job_number?: string | null } | null; phone?: string | null; onEdit: () => void; onStatus: (s: VisitStatus) => void; onOpen?: (tab: string) => void }) {
  const t = visitType(v.visit_type)
  const names = (v.crew_ids ?? []).map((id) => crew.find((c) => c.id === id)?.name).filter(Boolean)
  return (
    <Card className={cn('p-4', v.status === 'cancelled' && 'opacity-60')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-500">
            <span className="flex items-center gap-1.5 whitespace-nowrap"><span className={cn('w-2 h-2 rounded-full', t.dot)} />{t.label}</span>
            <span className="flex items-center gap-1 whitespace-nowrap"><Clock className="w-3 h-3" />{timeLabel(v.start_at)}{v.end_at ? ` – ${timeLabel(v.end_at)}` : ''} · {visitHours(v)} h</span>
            <span className={cn('rounded px-1.5 py-0.5 text-2xs font-semibold', v.status === 'done' ? 'bg-emerald-50 text-emerald-700' : v.status === 'in_progress' ? 'bg-copper-50 text-copper-700' : v.status === 'cancelled' ? 'bg-ink-100 text-ink-500' : 'bg-sky-50 text-sky-700')}>{VISIT_STATUS[v.status]}</span>
          </div>
          <h3 className="text-base font-semibold text-ink-900 mt-1">{v.title}</h3>
          {project && <Link to={`/projects/${project.id}`} className="text-sm text-copper-600 hover:underline">{project.job_number} · {project.name}</Link>}
          {v.address && <p className="text-sm text-ink-600 mt-1 flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-ink-400" />{v.address}</p>}
          <p className="text-sm text-ink-600 mt-1 flex items-center gap-1.5"><Users className="w-3.5 h-3.5 text-ink-400" />{names.length ? names.join(', ') : 'No crew assigned'}</p>
          {v.notes && <p className="text-sm text-ink-600 mt-2 whitespace-pre-line bg-ink-50 rounded-lg px-3 py-2">{v.notes}</p>}
        </div>
        <IconButton label="Edit visit" onClick={onEdit}><Pencil className="w-4 h-4" /></IconButton>
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        {v.address && <a href={mapsLink(v.address)} target="_blank" rel="noreferrer"><Button size="sm" icon={<Navigation className="w-3.5 h-3.5" />}>Directions</Button></a>}
        {phone && <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}><Button size="sm" icon={<Phone className="w-3.5 h-3.5" />}>Call client</Button></a>}
        {onOpen && project && <Button size="sm" icon={<Camera className="w-3.5 h-3.5" />} onClick={() => onOpen('photos')}>Photos</Button>}
        {onOpen && project && <Button size="sm" icon={<Droplets className="w-3.5 h-3.5" />} onClick={() => onOpen('drying')}>Readings</Button>}
        {v.status === 'scheduled' && <Button size="sm" variant="accent" icon={<PlayCircle className="w-3.5 h-3.5" />} onClick={() => onStatus('in_progress')}>Arrived on site</Button>}
        {(v.status === 'scheduled' || v.status === 'in_progress') && <Button size="sm" variant="primary" icon={<CheckCircle2 className="w-3.5 h-3.5" />} onClick={() => onStatus('done')}>Mark done</Button>}
      </div>
    </Card>
  )
}

export function VisitDialog({ open, onClose, visit, initial }: { open: boolean; onClose: () => void; visit?: Visit | null; initial?: Partial<Visit> }) {
  const { data: projects } = useTable('projects')
  const { data: crew } = useTable('crew')
  const [f, setF] = useState<Partial<Visit>>({})
  const [hours, setHours] = useState(2)
  const [busy, setBusy] = useState(false)
  const [del, setDel] = useState(false)
  const [showErr, setShowErr] = useState(false)
  useEffect(() => {
    if (!open) return
    setShowErr(false)
    if (visit) {
      setF(visit)
      setHours(visitHours(visit))
    } else {
      const p = projects.find((x) => x.id === initial?.project_id)
      const start = initial?.start_at ?? (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.toISOString() })()
      setF({ visit_type: p?.job_type === 'emergency' ? 'mitigation' : p?.job_type ? 'repairs' : 'mitigation', status: 'scheduled', crew_ids: [], ...initial, start_at: start, address: p?.loss_address ?? initial?.address ?? '' })
      setHours(initial?.visit_type === 'monitoring' ? 1 : 2)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, visit])
  const pickProject = (id: string) => {
    const p = projects.find((x) => x.id === id)
    setF((x) => ({ ...x, project_id: id || null, address: p?.loss_address ?? x.address, title: x.title || (p ? '' : x.title) }))
  }
  const toggle = (id: string) => setF((x) => ({ ...x, crew_ids: x.crew_ids?.includes(id) ? x.crew_ids.filter((c) => c !== id) : [...(x.crew_ids ?? []), id] }))
  const startLocal = localInput(f.start_at)
  const save = async () => {
    if (!f.title?.trim() || !f.start_at) {
      setShowErr(true)
      return toast.error('Add a title and a start time')
    }
    setBusy(true)
    try {
      const start = new Date(f.start_at)
      const row = {
        project_id: f.project_id || null,
        title: f.title.trim(),
        visit_type: f.visit_type ?? 'other',
        start_at: start.toISOString(),
        end_at: new Date(start.getTime() + Math.max(hours, 0.25) * 3600000).toISOString(),
        crew_ids: f.crew_ids ?? [],
        status: f.status ?? 'scheduled',
        address: f.address || null,
        notes: f.notes || null,
      }
      if (visit) await db.update('visits', visit.id, row)
      else {
        const v = await db.insert('visits', row)
        if (row.project_id) await logActivity('project', row.project_id, 'scheduled', `Visit scheduled: ${v.title} on ${start.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}`)
      }
      invalidate('visits', 'activity')
      toast.success(visit ? 'Visit updated' : 'Visit scheduled')
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  // Warn when someone is already booked at the same time
  const clashes = useClash(f, hours)
  return (
    <>
      <Modal open={open} onClose={onClose} title={visit ? 'Edit visit' : 'Schedule a visit'} width="max-w-xl"
        footer={<>{visit && <Button variant="ghost" className="mr-auto text-red-600" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setDel(true)}>Delete</Button>}<Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>{visit ? 'Save' : 'Schedule'}</Button></>}>
        <div className="grid grid-cols-6 gap-3">
          <Field label="Project / job" className="col-span-6">
            <Select value={f.project_id ?? ''} onChange={(e) => pickProject(e.target.value)}>
              <option value="">— No project —</option>
              {projects.filter((p) => p.status !== 'closed' || p.id === f.project_id).map((p) => <option key={p.id} value={p.id}>{p.job_number} · {p.name}</option>)}
            </Select>
          </Field>
          <Field label="What's happening" required error={showErr && !f.title?.trim()} className="col-span-6 sm:col-span-4"><Input value={f.title ?? ''} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Drying check & readings" /></Field>
          <Field label="Type" className="col-span-6 sm:col-span-2">
            <Select value={f.visit_type ?? 'other'} onChange={(e) => setF({ ...f, visit_type: e.target.value as Visit['visit_type'] })}>
              {VISIT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </Select>
          </Field>
          <Field label="Start" required className="col-span-4 sm:col-span-3"><Input type="datetime-local" value={startLocal} onChange={(e) => setF({ ...f, start_at: e.target.value ? new Date(e.target.value).toISOString() : '' })} /></Field>
          <Field label="Hours on site" className="col-span-2 sm:col-span-1"><Input type="number" min="0.25" step="0.25" value={hours} onChange={(e) => setHours(Number(e.target.value))} /></Field>
          <Field label="Status" className="col-span-6 sm:col-span-2">
            <Select value={f.status ?? 'scheduled'} onChange={(e) => setF({ ...f, status: e.target.value as VisitStatus })}>
              {(Object.keys(VISIT_STATUS) as VisitStatus[]).map((s) => <option key={s} value={s}>{VISIT_STATUS[s]}</option>)}
            </Select>
          </Field>
          <div className="col-span-6">
            <p className="label">Crew</p>
            <div className="flex flex-wrap gap-1.5">
              {crew.filter((c) => c.active || f.crew_ids?.includes(c.id)).map((c) => {
                const on = f.crew_ids?.includes(c.id)
                return (
                  <button key={c.id} type="button" onClick={() => toggle(c.id)} className={cn('h-8 pl-1 pr-2.5 rounded-full border text-xs font-medium flex items-center gap-1.5 transition', on ? 'border-ink-800 bg-ink-900 text-white' : 'border-ink-200 text-ink-700 hover:border-ink-400')}>
                    <span className="w-6 h-6 rounded-full text-[9px] text-white flex items-center justify-center font-semibold" style={{ background: c.color || '#64748B' }}>{initials(c.name)}</span>
                    {c.name}
                  </button>
                )
              })}
              {!crew.length && <p className="text-xs text-ink-500">No crew yet. Add them with the Crew button on the Schedule page.</p>}
            </div>
            {clashes.length > 0 && <p className="text-2xs text-amber-700 mt-1.5">Already booked at this time: {clashes.join(', ')}</p>}
          </div>
          <Field label="Address" className="col-span-6"><Input value={f.address ?? ''} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
          <Field label="Notes for the crew" className="col-span-6"><Textarea rows={2} value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Access, lockbox code, equipment to bring…" /></Field>
        </div>
      </Modal>
      <Confirm open={del} onClose={() => setDel(false)} title="Delete this visit?" message="It's removed from the schedule." onConfirm={async () => { await db.remove('visits', visit!.id); invalidate('visits'); toast.success('Visit deleted'); onClose() }} />
    </>
  )
}

function useClash(f: Partial<Visit>, hours: number) {
  const { data: visits } = useTable('visits')
  const { data: crew } = useTable('crew')
  if (!f.start_at || !f.crew_ids?.length) return []
  const s = new Date(f.start_at).getTime()
  const e = s + hours * 3600000
  const names = new Set<string>()
  for (const v of visits) {
    if (v.id === f.id || v.status === 'cancelled') continue
    const vs = new Date(v.start_at).getTime()
    const ve = v.end_at ? new Date(v.end_at).getTime() : vs + 2 * 3600000
    if (vs < e && s < ve) for (const id of v.crew_ids ?? []) if (f.crew_ids.includes(id)) names.add(crew.find((c) => c.id === id)?.name ?? '')
  }
  return [...names].filter(Boolean)
}

export function CrewDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: crew } = useTable('crew')
  const [f, setF] = useState<Partial<Crew> | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!open) setF(null) }, [open])
  const save = async () => {
    if (!f?.name?.trim()) return toast.error('Name is required')
    setBusy(true)
    try {
      const row = { name: f.name.trim(), trade: f.trade || null, phone: f.phone || null, email: f.email || null, color: f.color || CREW_COLORS[crew.length % CREW_COLORS.length], hourly_cost: f.hourly_cost ?? null, active: f.active ?? true }
      if (f.id) await db.update('crew', f.id, row)
      else await db.insert('crew', row)
      invalidate('crew')
      toast.success(f.id ? 'Saved' : `${row.name} added`)
      setF(null)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const sorted = [...crew].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
  return (
    <Modal open={open} onClose={onClose} title="Crew" subtitle="The people you send to job sites. They don't need a Hub login." width="max-w-xl"
      footer={f ? <><Button variant="ghost" onClick={() => setF(null)}>Back</Button><Button variant="primary" loading={busy} onClick={save}>{f.id ? 'Save' : 'Add to crew'}</Button></> : <><Button variant="ghost" onClick={onClose}>Done</Button><Button variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setF({ active: true, color: CREW_COLORS[crew.length % CREW_COLORS.length] })}>Add person</Button></>}>
      {f ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name" required className="col-span-2 sm:col-span-1"><Input autoFocus value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Role / trade" className="col-span-2 sm:col-span-1"><Input value={f.trade ?? ''} onChange={(e) => setF({ ...f, trade: e.target.value })} placeholder="e.g. Lead technician" /></Field>
          <Field label="Phone"><PhoneInput value={f.phone ?? ''} onValue={(v) => setF({ ...f, phone: v })} /></Field>
          <Field label="Email"><Input type="email" value={f.email ?? ''} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Hourly cost to the company" hint="Wage plus burden. Used for job costing from the time clock; blank uses the company rate" className="col-span-2"><AmountInput value={f.hourly_cost ?? null} onValue={(v) => setF({ ...f, hourly_cost: v })} placeholder="38.00" /></Field>
          <div className="col-span-2">
            <p className="label">Colour on the schedule</p>
            <div className="flex gap-2">{CREW_COLORS.map((c) => <button key={c} type="button" aria-label={c} onClick={() => setF({ ...f, color: c })} className={cn('w-7 h-7 rounded-full ring-offset-2', f.color === c && 'ring-2 ring-ink-800')} style={{ background: c }} />)}</div>
          </div>
          {f.id && <label className="col-span-2 flex items-center gap-2 text-sm text-ink-700"><input type="checkbox" checked={f.active !== false} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active (shown when scheduling)</label>}
        </div>
      ) : (
        <div className="divide-y divide-ink-100 -my-1">
          {sorted.length === 0 && <p className="text-sm text-ink-500 py-4">No crew yet.</p>}
          {sorted.map((c) => (
            <button key={c.id} onClick={() => setF(c)} className={cn('w-full flex items-center gap-3 py-2.5 text-left hover:bg-ink-50 px-1 rounded-lg', !c.active && 'opacity-50')}>
              <span className="w-8 h-8 rounded-full text-white text-[11px] font-semibold flex items-center justify-center" style={{ background: c.color || '#64748B' }}>{initials(c.name)}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium text-ink-900">{c.name}{!c.active && ' (inactive)'}</span>
                <span className="block text-xs text-ink-500">{[c.trade, c.phone].filter(Boolean).join(' · ')}</span>
              </span>
              <Pencil className="w-3.5 h-3.5 text-ink-400" />
            </button>
          ))}
        </div>
      )}
    </Modal>
  )
}

/** Today's visits, for the overview page. */
export function TodaySchedule() {
  const { data: visits } = useTable('visits')
  const { data: crew } = useTable('crew')
  const { data: projects } = useTable('projects')
  const today = new Date()
  const list = visits.filter((v) => sameDay(new Date(v.start_at), today) && v.status !== 'cancelled').sort((a, b) => a.start_at.localeCompare(b.start_at))
  return (
    <Card>
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <h3 className="text-sm font-semibold">Today on site</h3>
        <Link to="/schedule" className="text-xs font-medium text-copper-600 hover:text-copper-700">Schedule →</Link>
      </div>
      {list.length === 0 ? <p className="px-4 pb-4 text-xs text-ink-400">No visits scheduled today.</p> : (
        <div className="divide-y divide-ink-100">
          {list.map((v) => {
            const p = projects.find((x) => x.id === v.project_id)
            return (
              <Link key={v.id} to={p ? `/projects/${p.id}?tab=schedule` : '/schedule'} className="flex items-center gap-3 px-4 py-2.5 hover:bg-ink-50">
                <span className={cn('w-2 h-2 rounded-full shrink-0', visitType(v.visit_type).dot)} />
                <span className="w-16 text-xs num text-ink-500 shrink-0">{timeLabel(v.start_at)}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium text-ink-900 truncate">{v.title}</span>
                  <span className="block text-xs text-ink-500 truncate">{p ? `${p.job_number} · ${p.loss_address ?? p.name}` : v.address}</span>
                </span>
                {v.status === 'done' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <CrewChips ids={v.crew_ids ?? []} crew={crew} />}
              </Link>
            )
          })}
        </div>
      )}
    </Card>
  )
}


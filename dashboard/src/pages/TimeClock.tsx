import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { ChevronLeft, ChevronRight, Download, LogIn, LogOut, MapPin, Plus, Timer, Trash2 } from 'lucide-react'
import { Button, Card, CardHeader, Checkbox, Empty, Field, IconButton, Input, Modal, PageHeader, Select, Textarea } from '@/components/ui'
import { Confirm } from '@/components/dialogs'
import { db } from '@/lib/db'
import { invalidate, useCompany, useTable } from '@/lib/store'
import { addDaysTo, entryHours, localInput, sameDay, startOfWeek, timeLabel, ymd } from '@/lib/field'
import { initials, money } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { Crew, Project, TimeEntry } from '@/lib/types'

const hm = (h: number) => `${Math.floor(h)}h ${String(Math.round((h % 1) * 60)).padStart(2, '0')}m`
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function where(): Promise<{ lat: number; lng: number } | null> {
  if (!navigator.geolocation) return Promise.resolve(null)
  return new Promise((res) => navigator.geolocation.getCurrentPosition((p) => res({ lat: Math.round(p.coords.latitude * 1e5) / 1e5, lng: Math.round(p.coords.longitude * 1e5) / 1e5 }), () => res(null), { timeout: 8000, maximumAge: 60000 }))
}

export function TimeClock() {
  const { company } = useCompany()
  const { data: crew } = useTable('crew')
  const { data: entries } = useTable('time_entries')
  const { data: projects } = useTable('projects')
  const [week, setWeek] = useState(() => startOfWeek(new Date()))
  const [clockIn, setClockIn] = useState<Crew | null>(null)
  const [clockOut, setClockOut] = useState<TimeEntry | null>(null)
  const [edit, setEdit] = useState<Partial<TimeEntry> | null>(null)
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t) }, [])

  const active = crew.filter((c) => c.active).sort((a, b) => a.name.localeCompare(b.name))
  const open = (id: string) => entries.find((t) => t.crew_id === id && !t.clock_out)
  const proj = (id?: string | null) => projects.find((p) => p.id === id)
  const end = addDaysTo(week, 7)
  const inWeek = entries.filter((t) => new Date(t.clock_in) >= week && new Date(t.clock_in) < end).sort((a, b) => b.clock_in.localeCompare(a.clock_in))
  const rate = (c?: Crew) => Number(c?.hourly_cost) || Number(company?.labour_cost_rate) || 0
  const grid = active
    .map((c) => {
      const mine = inWeek.filter((t) => t.crew_id === c.id)
      const days = DAYS.map((_, i) => mine.filter((t) => sameDay(new Date(t.clock_in), addDaysTo(week, i))).reduce((a, t) => a + entryHours(t), 0))
      const total = days.reduce((a, b) => a + b, 0)
      return { c, days, total, cost: total * rate(c) }
    })
    .filter((r) => r.total > 0 || open(r.c.id))
  const onClock = active.filter((c) => open(c.id)).length

  const exportCsv = () => {
    const rows = [['Date', 'Crew', 'Job #', 'Job', 'Clock in', 'Clock out', 'Break (min)', 'Hours', 'Cost', 'Notes']]
    for (const t of [...inWeek].reverse()) {
      const c = crew.find((x) => x.id === t.crew_id)
      const p = proj(t.project_id)
      const h = entryHours(t)
      rows.push([ymd(new Date(t.clock_in)), c?.name ?? '', p?.job_number ?? '', p?.name ?? '', timeLabel(t.clock_in), t.clock_out ? timeLabel(t.clock_out) : 'open', String(t.break_min ?? 0), h.toFixed(2), (h * rate(c)).toFixed(2), t.notes ?? ''])
    }
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `timesheet-${ymd(week)}.csv`
    a.click()
  }

  return (
    <>
      <PageHeader title="Time clock" subtitle="Crew clock in and out on the job from their phone. Hours flow into payroll and job costing." actions={<Button icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setEdit({ clock_in: new Date(new Date().setHours(8, 0, 0, 0)).toISOString(), clock_out: new Date(new Date().setHours(16, 0, 0, 0)).toISOString(), break_min: 30 })}>Add time manually</Button>} />

      <Card className="mb-4">
        <CardHeader title="Who's on the clock" subtitle={`${onClock} of ${active.length} crew on the clock now`} />
        {active.length === 0 ? <Empty icon={<Timer className="w-5 h-5" />} title="No crew yet" description="Add your crew on the Schedule page (Crew button), then they can clock in here." /> : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 px-4 pb-4">
            {active.map((c) => {
              const t = open(c.id)
              const p = proj(t?.project_id)
              return (
                <div key={c.id} className={cn('min-w-0 flex items-center gap-3 rounded-xl border p-3', t ? 'border-emerald-200 bg-emerald-50/50' : 'border-ink-150')}>
                  <span className="w-9 h-9 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0" style={{ background: c.color || '#64748B' }}>{initials(c.name)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink-900 truncate">{c.name}</p>
                    {t ? (
                      <p className="text-xs text-emerald-800 truncate">{hm(entryHours(t))} · {p ? `${p.job_number} ${p.name}` : 'Shop / no job'}{t.in_lat ? ' · 📍' : ''}</p>
                    ) : (
                      <p className="text-xs text-ink-500 truncate">{c.trade || 'Off the clock'}</p>
                    )}
                  </div>
                  {t ? <Button size="sm" icon={<LogOut className="w-3.5 h-3.5" />} onClick={() => setClockOut(t)}>Clock out</Button> : <Button size="sm" variant="primary" icon={<LogIn className="w-3.5 h-3.5" />} onClick={() => setClockIn(c)}>Clock in</Button>}
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <Card className="mb-4">
        <CardHeader
          title="Weekly timesheet"
          subtitle={`${week.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })} – ${addDaysTo(week, 6).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' })}`}
          action={
            <div className="flex items-center gap-1">
              <IconButton label="Previous week" onClick={() => setWeek(addDaysTo(week, -7))}><ChevronLeft className="w-4 h-4" /></IconButton>
              <Button size="xs" variant="ghost" onClick={() => setWeek(startOfWeek(new Date()))}>This week</Button>
              <IconButton label="Next week" onClick={() => setWeek(addDaysTo(week, 7))}><ChevronRight className="w-4 h-4" /></IconButton>
              <Button size="xs" icon={<Download className="w-3 h-3" />} disabled={!inWeek.length} onClick={exportCsv}>CSV for payroll</Button>
            </div>
          }
        />
        {grid.length === 0 ? <p className="px-4 pb-4 text-sm text-ink-500">No hours this week.</p> : (
          <div className="overflow-x-auto">
            <table className="table-cards w-full min-w-[720px]">
              <thead><tr><th className="th">Crew</th>{DAYS.map((d, i) => <th key={d} className={cn('th text-right', sameDay(addDaysTo(week, i), new Date()) && 'text-copper-600')}>{d} {addDaysTo(week, i).getDate()}</th>)}<th className="th text-right">Total</th><th className="th text-right">Cost</th></tr></thead>
              <tbody>
                {grid.map(({ c, days, total, cost }) => (
                  <tr key={c.id}>
                    <td className="td font-medium">{c.name}</td>
                    {days.map((h, i) => <td key={i} data-label={DAYS[i]} className={cn('td text-right num', h ? 'text-ink-800' : 'text-ink-300 cards-hide')}>{h ? h.toFixed(1) : '–'}</td>)}
                    <td data-label="Total hrs" className={cn('td text-right num font-semibold', total > 44 && 'text-amber-700')} title={total > 44 ? 'Over 44 hours: Ontario overtime applies' : undefined}>{total.toFixed(1)}</td>
                    <td className="td text-right num">{cost ? money(cost) : '–'}</td>
                  </tr>
                ))}
                <tr className="bg-ink-50/60">
                  <td className="td font-semibold">Total</td>
                  {DAYS.map((d, i) => <td key={i} data-label={d} className={cn('td text-right num font-medium', !grid.reduce((a, r) => a + r.days[i], 0) && 'cards-hide')}>{grid.reduce((a, r) => a + r.days[i], 0).toFixed(1) || '–'}</td>)}
                  <td data-label="Total hrs" className="td text-right num font-bold">{grid.reduce((a, r) => a + r.total, 0).toFixed(1)}</td>
                  <td className="td text-right num font-bold">{money(grid.reduce((a, r) => a + r.cost, 0))}</td>
                </tr>
              </tbody>
            </table>
            <p className="px-4 py-2 text-2xs text-ink-400">Amber totals are over 44 hours, where Ontario overtime starts.</p>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Entries" subtitle="Tap an entry to fix a missed clock-out or the wrong job" />
        {inWeek.length === 0 ? <p className="px-4 pb-4 text-sm text-ink-500">No entries this week.</p> : (
          <div className="overflow-x-auto">
            <table className="table-cards w-full min-w-[640px]">
              <thead><tr><th className="th">Day</th><th className="th">Crew</th><th className="th">Job</th><th className="th">In – out</th><th className="th text-right">Hours</th></tr></thead>
              <tbody>
                {inWeek.map((t) => {
                  const p = proj(t.project_id)
                  return (
                    <tr key={t.id} className="tr-link" onClick={() => setEdit(t)}>
                      <td className="td text-ink-600">{new Date(t.clock_in).toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric' })}</td>
                      <td className="td font-medium">{crew.find((c) => c.id === t.crew_id)?.name ?? '—'}</td>
                      <td className="td text-sm">{p ? <Link onClick={(e) => e.stopPropagation()} className="text-copper-600 hover:underline" to={`/projects/${p.id}`}>{p.job_number} · {p.name}</Link> : <span className="text-ink-400">Shop / no job</span>}</td>
                      <td className="td num text-ink-600">{timeLabel(t.clock_in)} – {t.clock_out ? timeLabel(t.clock_out) : <span className="text-emerald-700 font-medium">on the clock</span>}{t.break_min ? <span className="text-ink-400"> · {t.break_min} min break</span> : ''}{t.in_lat ? <MapPin className="inline w-3 h-3 ml-1 text-ink-400" /> : null}</td>
                      <td className="td text-right num font-medium">{entryHours(t).toFixed(2)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ClockInDialog crew={clockIn} projects={projects} onClose={() => setClockIn(null)} />
      <ClockOutDialog entry={clockOut} onClose={() => setClockOut(null)} />
      <EntryDialog entry={edit} crew={active} projects={projects} onClose={() => setEdit(null)} />
    </>
  )
}

function ClockInDialog({ crew, projects, onClose }: { crew: Crew | null; projects: Project[]; onClose: () => void }) {
  const { data: visits } = useTable('visits')
  const [pid, setPid] = useState('')
  const [gps, setGps] = useState(true)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!crew) return
    // Pre-pick the job they're scheduled on today
    const today = visits.find((v) => v.crew_ids?.includes(crew.id) && sameDay(new Date(v.start_at), new Date()) && v.project_id)
    setPid(today?.project_id ?? '')
  }, [crew, visits])
  if (!crew) return null
  const active = projects.filter((p) => p.status === 'active')
  return (
    <Modal open onClose={onClose} title={`Clock in ${crew.name}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} icon={<LogIn className="w-3.5 h-3.5" />} onClick={async () => {
      setBusy(true)
      try {
        const loc = gps ? await where() : null
        await db.insert('time_entries', { crew_id: crew.id, project_id: pid || null, clock_in: new Date().toISOString(), break_min: 0, in_lat: loc?.lat ?? null, in_lng: loc?.lng ?? null })
        invalidate('time_entries')
        toast.success(`${crew.name} is on the clock`)
        onClose()
      } catch (e) {
        toast.error(/unique|duplicate/i.test((e as Error).message) ? `${crew.name} is already on the clock` : (e as Error).message)
      } finally {
        setBusy(false)
      }
    }}>Clock in now</Button></>}>
      <Field label="Job" hint="Hours on a job count toward its cost"><Select value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Shop / no job</option>{active.map((p) => <option key={p.id} value={p.id}>{p.job_number} · {p.name}</option>)}</Select></Field>
      <div className="mt-3"><Checkbox checked={gps} onChange={setGps} label="Record location" description="Saves where they clocked in, so you can confirm they were on site." /></div>
    </Modal>
  )
}

function ClockOutDialog({ entry, onClose }: { entry: TimeEntry | null; onClose: () => void }) {
  const [brk, setBrk] = useState(30)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (entry) { setBrk(entryHours(entry) > 5 ? 30 : 0); setNotes(entry.notes ?? '') } }, [entry])
  if (!entry) return null
  return (
    <Modal open onClose={onClose} title="Clock out" subtitle={`On the clock since ${timeLabel(entry.clock_in)} (${hm(entryHours(entry))})`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} icon={<LogOut className="w-3.5 h-3.5" />} onClick={async () => {
      setBusy(true)
      const loc = await where()
      await db.update('time_entries', entry.id, { clock_out: new Date().toISOString(), break_min: brk, notes: notes || null, out_lat: loc?.lat ?? null, out_lng: loc?.lng ?? null })
      invalidate('time_entries')
      setBusy(false)
      toast.success('Clocked out')
      onClose()
    }}>Clock out now</Button></>}>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Unpaid break (min)"><Input type="number" min={0} step={5} value={brk} onChange={(e) => setBrk(Number(e.target.value))} /></Field>
        <Field label="What got done" className="col-span-2"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Removed drywall in basement" /></Field>
      </div>
    </Modal>
  )
}

function EntryDialog({ entry, crew, projects, onClose }: { entry: Partial<TimeEntry> | null; crew: Crew[]; projects: Project[]; onClose: () => void }) {
  const [f, setF] = useState<Partial<TimeEntry>>({})
  const [busy, setBusy] = useState(false)
  const [del, setDel] = useState(false)
  useEffect(() => { if (entry) setF(entry) }, [entry])
  if (!entry) return null
  const save = async () => {
    if (!f.crew_id || !f.clock_in) return toast.error('Pick the crew member and the start time')
    if (f.clock_out && f.clock_out <= f.clock_in) return toast.error('Clock out must be after clock in')
    setBusy(true)
    try {
      const row = { crew_id: f.crew_id, project_id: f.project_id || null, clock_in: f.clock_in, clock_out: f.clock_out || null, break_min: Number(f.break_min) || 0, notes: f.notes || null }
      if (entry.id) await db.update('time_entries', entry.id, row)
      else await db.insert('time_entries', row)
      invalidate('time_entries')
      toast.success('Time saved')
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const toIso = (v: string) => (v ? new Date(v).toISOString() : null)
  return (
    <>
      <Modal open onClose={onClose} title={entry.id ? 'Edit time' : 'Add time'} footer={<>{entry.id && <Button variant="ghost" className="mr-auto text-red-600" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setDel(true)}>Delete</Button>}<Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save</Button></>}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Crew" required><Select value={f.crew_id ?? ''} onChange={(e) => setF({ ...f, crew_id: e.target.value })}><option value="">— Select —</option>{crew.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Job"><Select value={f.project_id ?? ''} onChange={(e) => setF({ ...f, project_id: e.target.value || null })}><option value="">Shop / no job</option>{projects.filter((p) => p.status !== 'lead').map((p) => <option key={p.id} value={p.id}>{p.job_number} · {p.name}</option>)}</Select></Field>
          <Field label="Clock in" required><Input type="datetime-local" value={localInput(f.clock_in)} onChange={(e) => setF({ ...f, clock_in: toIso(e.target.value) ?? undefined })} /></Field>
          <Field label="Clock out" hint="Blank = still on the clock"><Input type="datetime-local" value={localInput(f.clock_out)} onChange={(e) => setF({ ...f, clock_out: toIso(e.target.value) })} /></Field>
          <Field label="Unpaid break (min)"><Input type="number" min={0} step={5} value={f.break_min ?? 0} onChange={(e) => setF({ ...f, break_min: Number(e.target.value) })} /></Field>
          <Field label="Hours"><Input readOnly value={f.clock_in ? entryHours({ clock_in: f.clock_in, clock_out: f.clock_out, break_min: f.break_min ?? 0 }).toFixed(2) : ''} /></Field>
          <Field label="Notes" className="col-span-2"><Textarea rows={2} value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        </div>
      </Modal>
      <Confirm open={del} onClose={() => setDel(false)} title="Delete this time entry?" message="The hours are removed from the timesheet and job costing." onConfirm={async () => { await db.remove('time_entries', entry.id!); invalidate('time_entries'); toast.success('Deleted'); onClose() }} />
    </>
  )
}

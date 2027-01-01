import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Calculator, FileUp, Paperclip, Plus, Ruler, ScanLine, Trash2 } from 'lucide-react'
import { AmountInput, Badge, Button, Card, CardHeader, Checkbox, ComboInput, Empty, Field, Input, Modal, Switch, Textarea } from '@/components/ui'
import { Confirm } from '@/components/dialogs'
import { db } from '@/lib/db'
import { invalidate, useTable } from '@/lib/store'
import { removeJobFile, uploadPlanFile, useFileUrls } from '@/lib/files'
import { DRAFT_KEY, basisLabel, buildLines, nextSpot, parseRoomPlan, roomCalc, toLineItems, totals } from '@/lib/measure'
import { ROOMS } from '@/lib/field'
import { fmtDate, money } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { PriceItem, Project, Room } from '@/lib/types'

const LEVELS = ['Basement', 'Main floor', 'Second floor', 'Third floor', 'Unit', 'Garage', 'Exterior']
const n = (v: number) => v.toLocaleString('en-CA', { maximumFractionDigits: 1 })

export function ProjectPlan({ project }: { project: Project }) {
  const nav = useNavigate()
  const { data: all } = useTable('rooms')
  const { data: files } = useTable('plan_files')
  const rooms = all.filter((r) => r.project_id === project.id).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const levels = [...new Set(rooms.map((r) => r.level))].sort((a, b) => LEVELS.indexOf(a) - LEVELS.indexOf(b))
  const [level, setLevel] = useState<string>('')
  const [edit, setEdit] = useState<Partial<Room> | null>(null)
  const [estimate, setEstimate] = useState(false)
  const [importing, setImporting] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const current = levels.includes(level) ? level : levels[0] ?? 'Main floor'
  const onLevel = rooms.filter((r) => r.level === current)
  const t = totals(rooms.filter((r) => r.affected))
  const planFiles = files.filter((f) => f.project_id === project.id)

  const importFiles = async (list: FileList | null) => {
    if (!list?.length) return
    setImporting(true)
    let added = 0
    try {
      for (const file of Array.from(list)) {
        const ext = file.name.split('.').pop()?.toLowerCase()
        let source = ext === 'esx' ? 'Xactimate (ESX)' : ext === 'usdz' ? '3D scan (USDZ)' : ext === 'pdf' ? 'Plan (PDF)' : file.type.startsWith('image/') ? 'Plan image' : 'Scan file'
        if (ext === 'json') {
          const parsed = parseRoomPlan(JSON.parse(await file.text()))
          if (!parsed.length) throw new Error(`${file.name} is not a RoomPlan scan (no walls found)`)
          const placed: Pick<Room, 'x_ft' | 'y_ft' | 'length_ft' | 'width_ft' | 'level'>[] = [...rooms]
          for (const r of parsed) {
            const spot = nextSpot(placed, current)
            const row = { ...r, ...spot, level: current, project_id: project.id }
            placed.push(row)
            await db.insert('rooms', row)
            added++
          }
          source = 'iPhone LiDAR scan (RoomPlan)'
        }
        const path = await uploadPlanFile(`${project.id}/plans`, file)
        await db.insert('plan_files', { project_id: project.id, path, name: file.name, source })
      }
      invalidate('rooms', 'plan_files')
      toast.success(added ? `${added} room${added === 1 ? '' : 's'} imported from the scan` : 'Plan file attached')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setImporting(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <>
      <Card className="mb-4 px-4 py-3">
        <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 mb-2">Affected rooms</p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-y-3 sm:divide-x divide-ink-100">
          {[['Floor', t.floor_sf, 'sq ft'], ['Walls', t.wall_sf, 'sq ft'], ['Ceiling', t.ceiling_sf, 'sq ft'], ['Perimeter', t.perimeter_lf, 'lin ft'], ['Flood cut', t.flood_cut_sf, 'sq ft']].map(([k, v, u], i) => (
            <div key={k as string} className={i ? 'sm:pl-4' : ''}>
              <p className="text-xs text-ink-500">{k}</p>
              <p className="text-base font-bold num">{n(v as number)} <span className="text-xs font-medium text-ink-400">{u}</span></p>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Floor plan"
          subtitle="Add each room with its measurements, or import a LiDAR scan. Drag rooms to arrange the sketch."
          action={
            <div className="flex flex-wrap gap-1.5 justify-end">
              <input ref={fileRef} type="file" className="hidden" multiple accept=".json,.usdz,.esx,.pdf,.dxf,.zip,image/*" onChange={(e) => importFiles(e.target.files)} />
              <Button size="sm" icon={<ScanLine className="w-3.5 h-3.5" />} loading={importing} onClick={() => fileRef.current?.click()}>Import scan</Button>
              <Button size="sm" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setEdit({ level: current, height_ft: 8, affected: true, doors: 1, windows: 0, flood_cut_ft: 0, openings_sf: 0 })}>Add room</Button>
              <Button size="sm" variant="primary" icon={<Calculator className="w-3.5 h-3.5" />} disabled={!rooms.length} onClick={() => setEstimate(true)}>Estimate from measurements</Button>
            </div>
          }
        />
        {rooms.length === 0 ? (
          <Empty icon={<Ruler className="w-5 h-5" />} title="No rooms yet" description="Measure each room with a tape or laser measure, or scan it with an iPhone Pro and import the file." action={<Button variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setEdit({ level: current, height_ft: 8, affected: true, doors: 1, windows: 0, flood_cut_ft: 0, openings_sf: 0 })}>Add the first room</Button>} />
        ) : (
          <>
            <div className="flex gap-1 px-4 pb-2 overflow-x-auto">
              {levels.map((l) => (
                <button key={l} onClick={() => setLevel(l)} className={cn('h-7 px-3 rounded-full text-xs font-medium border shrink-0', l === current ? 'bg-navy-900 text-white border-navy-900' : 'bg-white text-ink-600 border-ink-200 hover:border-ink-300')}>{l}</button>
              ))}
            </div>
            <Sketch rooms={onLevel} onOpen={(r) => setEdit(r)} />
            <div className="overflow-x-auto border-t border-ink-100">
              <table className="w-full min-w-[760px]">
                <thead><tr><th className="th">Room</th><th className="th text-right">Size (ft)</th><th className="th text-right">Floor</th><th className="th text-right">Walls</th><th className="th text-right">Perimeter</th><th className="th text-right">Flood cut</th></tr></thead>
                <tbody>
                  {rooms.map((r) => {
                    const c = roomCalc(r)
                    return (
                      <tr key={r.id} className="tr-link" onClick={() => setEdit(r)}>
                        <td className="td"><span className="font-medium">{r.name}</span> <span className="text-xs text-ink-400">{r.level}</span>{r.source === 'scan' && <Badge tone="blue" className="ml-2">Scan</Badge>}{!r.affected && <Badge className="ml-2">Not affected</Badge>}</td>
                        <td className="td text-right num text-ink-600">{Number(r.area_sf) > 0 ? 'Irregular' : `${n(r.length_ft)} × ${n(r.width_ft)}`} × {n(r.height_ft)}</td>
                        <td className="td text-right num">{n(c.floor_sf)} sf</td>
                        <td className="td text-right num">{n(c.wall_sf)} sf</td>
                        <td className="td text-right num">{n(c.perimeter_lf)} lf</td>
                        <td className="td text-right num">{c.flood_cut_sf ? `${n(c.flood_cut_sf)} sf` : ''}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      <PlanFiles files={planFiles} />
      <RoomDialog room={edit} projectId={project.id} rooms={rooms} onClose={() => setEdit(null)} />
      <EstimateDialog open={estimate} onClose={() => setEstimate(false)} rooms={rooms} onDone={(items) => { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(items)); nav(`/estimates/new?project=${project.id}&draft=plan`) }} />
    </>
  )
}

/* ── Sketch: rooms to scale, drag to arrange ─────────────────────── */
function Sketch({ rooms, onOpen }: { rooms: Room[]; onOpen: (r: Room) => void }) {
  const [pos, setPos] = useState<Record<string, { x: number; y: number }>>({})
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  useEffect(() => setPos({}), [rooms.map((r) => `${r.id}:${r.x_ft}:${r.y_ft}`).join()])
  const at = (r: Room) => pos[r.id] ?? { x: Number(r.x_ft), y: Number(r.y_ft) }
  const maxX = Math.max(20, ...rooms.map((r) => at(r).x + Number(r.length_ft || Math.sqrt(Number(r.area_sf) || 100))))
  const maxY = Math.max(12, ...rooms.map((r) => at(r).y + Number(r.width_ft || Math.sqrt(Number(r.area_sf) || 100))))
  const pad = 2
  const vbW = maxX + pad * 2
  const vbH = maxY + pad * 2

  const toFt = (e: React.PointerEvent) => {
    const svg = svgRef.current!
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse())
    return { x: p.x - pad, y: p.y - pad }
  }
  const down = (e: React.PointerEvent, r: Room) => {
    const p = toFt(e)
    const a = at(r)
    drag.current = { id: r.id, dx: p.x - a.x, dy: p.y - a.y, moved: false }
    ;(e.target as Element).setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const p = toFt(e)
    const x = Math.max(0, Math.round((p.x - d.dx) * 2) / 2)
    const y = Math.max(0, Math.round((p.y - d.dy) * 2) / 2)
    d.moved = true
    setPos((s) => ({ ...s, [d.id]: { x, y } }))
  }
  const up = async (r: Room) => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (!d.moved) return onOpen(r)
    const p = pos[r.id]
    if (p) {
      await db.update('rooms', r.id, { x_ft: p.x, y_ft: p.y })
      invalidate('rooms')
    }
  }

  return (
    <div className="px-4 pb-4">
      <div className="rounded-xl border border-ink-150 bg-[#FBFCFD] overflow-hidden">
        <svg ref={svgRef} viewBox={`0 0 ${vbW} ${vbH}`} className="w-full touch-none select-none" style={{ maxHeight: 440, minHeight: 220 }} onPointerMove={move}>
          <defs>
            <pattern id="ft" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#EEF2F6" strokeWidth="0.04" /></pattern>
            <pattern id="ft5" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="url(#ft)" /><path d="M5 0H0V5" fill="none" stroke="#E2E8F0" strokeWidth="0.06" /></pattern>
          </defs>
          <rect width={vbW} height={vbH} fill="url(#ft5)" />
          {rooms.map((r) => {
            const a = at(r)
            const irregular = Number(r.area_sf) > 0 && !(Number(r.length_ft) > 0 && Number(r.width_ft) > 0)
            const w = irregular ? Math.sqrt(Number(r.area_sf)) : Number(r.length_ft) || 1
            const h = irregular ? Math.sqrt(Number(r.area_sf)) : Number(r.width_ft) || 1
            const c = roomCalc(r)
            const fs = Math.max(0.5, Math.min(1.1, Math.min(w, h) / 6))
            return (
              <g key={r.id} transform={`translate(${a.x + pad} ${a.y + pad})`} className="cursor-move" onPointerDown={(e) => down(e, r)} onPointerUp={() => up(r)}>
                <rect width={w} height={h} rx={0.15} fill={r.affected ? '#FBF1E6' : '#F1F5F9'} stroke={r.affected ? '#C77B30' : '#94A3B8'} strokeWidth={0.12} strokeDasharray={irregular ? '0.4 0.25' : undefined} />
                {Number(r.flood_cut_ft) > 0 && <rect x={0.06} y={0.06} width={w - 0.12} height={h - 0.12} fill="none" stroke="#2563EB" strokeWidth={0.08} strokeDasharray="0.3 0.2" opacity={0.6} />}
                <text x={w / 2} y={h / 2 - fs * 0.35} textAnchor="middle" fontSize={fs} fontWeight={700} fill="#0B1F3A">{r.name}</text>
                <text x={w / 2} y={h / 2 + fs * 0.9} textAnchor="middle" fontSize={fs * 0.72} fill="#475569">{irregular ? 'Irregular' : `${n(r.length_ft)}′ × ${n(r.width_ft)}′`} · {n(c.floor_sf)} sf</text>
              </g>
            )
          })}
        </svg>
      </div>
      <p className="text-2xs text-ink-400 mt-1.5">Grid squares are 1 ft; darker lines every 5 ft. Dashed blue: flood cut. Tap a room to edit it.</p>
    </div>
  )
}

/* ── Room form ───────────────────────────────────────────────────── */
function RoomDialog({ room, projectId, rooms, onClose }: { room: Partial<Room> | null; projectId: string; rooms: Room[]; onClose: () => void }) {
  const [f, setF] = useState<Partial<Room>>({})
  const [busy, setBusy] = useState(false)
  const [del, setDel] = useState(false)
  const [err, setErr] = useState(false)
  const [irregular, setIrregular] = useState(false)
  useEffect(() => {
    if (room) {
      setF(room)
      setErr(false)
      setIrregular(Number(room.area_sf) > 0)
    }
  }, [room])
  if (!room) return null
  const set = <K extends keyof Room>(k: K, v: Room[K]) => setF((p) => ({ ...p, [k]: v }))
  const num = (k: keyof Room, v: number | null) => set(k, (v ?? 0) as never)
  const c = roomCalc({ length_ft: f.length_ft ?? 0, width_ft: f.width_ft ?? 0, height_ft: f.height_ft ?? 0, area_sf: irregular ? f.area_sf : null, openings_sf: f.openings_sf ?? 0, doors: f.doors ?? 0, windows: f.windows ?? 0, flood_cut_ft: f.flood_cut_ft ?? 0 })
  const save = async () => {
    if (!f.name?.trim() || (!irregular && !(Number(f.length_ft) > 0 && Number(f.width_ft) > 0)) || (irregular && !(Number(f.area_sf) > 0))) return setErr(true)
    setBusy(true)
    try {
      const { id: _i, created_at: _c, ...row } = f as Room
      const data = { ...row, area_sf: irregular ? Number(f.area_sf) : null, level: f.level || 'Main floor' }
      if (room.id) await db.update('rooms', room.id, data)
      else await db.insert('rooms', { ...data, ...nextSpot(rooms, data.level), project_id: projectId, source: 'manual' })
      invalidate('rooms')
      toast.success('Room saved')
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Modal open onClose={onClose} width="max-w-xl" title={room.id ? f.name || 'Room' : 'Add room'} subtitle="Measurements in feet. Decimals are fine (12.5 = 12 ft 6 in)."
        footer={<>{room.id && <Button variant="ghost" className="mr-auto text-red-600" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setDel(true)}>Delete</Button>}<Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save room</Button></>}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label="Room" required error={err && !f.name?.trim()} className="col-span-2"><ComboInput listId="room-names" options={ROOMS} value={f.name ?? ''} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Kitchen" autoFocus={!room.id} /></Field>
          <Field label="Level" className="col-span-2"><ComboInput listId="room-levels" options={LEVELS} value={f.level ?? ''} onChange={(e) => set('level', e.target.value)} /></Field>
          <div className="col-span-2 sm:col-span-4"><Switch checked={irregular} onChange={setIrregular} label="Irregular shape (enter the floor area instead)" /></div>
          {irregular ? (
            <Field label="Floor area (sq ft)" required error={err && !(Number(f.area_sf) > 0)} className="col-span-2"><AmountInput prefix="" decimals={1} value={f.area_sf ?? null} onValue={(v) => num('area_sf', v)} /></Field>
          ) : (
            <>
              <Field label="Length (ft)" required error={err && !(Number(f.length_ft) > 0)}><AmountInput prefix="" decimals={2} value={f.length_ft ?? null} onValue={(v) => num('length_ft', v)} /></Field>
              <Field label="Width (ft)" required error={err && !(Number(f.width_ft) > 0)}><AmountInput prefix="" decimals={2} value={f.width_ft ?? null} onValue={(v) => num('width_ft', v)} /></Field>
            </>
          )}
          <Field label="Ceiling height (ft)"><AmountInput prefix="" decimals={2} value={f.height_ft ?? 8} onValue={(v) => num('height_ft', v)} /></Field>
          <Field label="Flood cut (ft)" hint="0 if none"><AmountInput prefix="" decimals={1} value={f.flood_cut_ft ?? 0} onValue={(v) => num('flood_cut_ft', v)} /></Field>
          <Field label="Doors"><Input type="number" min={0} value={f.doors ?? 0} onChange={(e) => num('doors', Number(e.target.value))} /></Field>
          <Field label="Windows"><Input type="number" min={0} value={f.windows ?? 0} onChange={(e) => num('windows', Number(e.target.value))} /></Field>
          <Field label="Openings (sq ft)" hint="Leave 0 to estimate from doors and windows" className="col-span-2"><AmountInput prefix="" decimals={1} value={f.openings_sf ?? 0} onValue={(v) => num('openings_sf', v)} /></Field>
          <div className="col-span-2 sm:col-span-4"><Checkbox checked={f.affected !== false} onChange={(v) => set('affected', v)} label="Affected by the loss" description="Only affected rooms count in the totals and the estimate." /></div>
          <Field label="Notes" className="col-span-2 sm:col-span-4"><Textarea rows={2} value={f.notes ?? ''} onChange={(e) => set('notes', e.target.value)} placeholder="e.g. Hardwood cupping by the patio door" /></Field>
        </div>
        <div className="mt-4 grid grid-cols-5 gap-2 rounded-xl bg-ink-50 p-3 text-center">
          {[['Floor', c.floor_sf, 'sf'], ['Walls', c.wall_sf, 'sf'], ['Ceiling', c.ceiling_sf, 'sf'], ['Perimeter', c.perimeter_lf, 'lf'], ['Flood cut', c.flood_cut_sf, 'sf']].map(([k, v, u]) => (
            <div key={k as string}><p className="text-2xs text-ink-500">{k}</p><p className="text-sm font-bold num">{n(v as number)} <span className="text-2xs font-normal text-ink-400">{u}</span></p></div>
          ))}
        </div>
      </Modal>
      <Confirm open={del} onClose={() => setDel(false)} title="Delete this room?" message="Its measurements are removed from the floor plan." onConfirm={async () => { await db.remove('rooms', room.id!); invalidate('rooms'); toast.success('Room deleted'); onClose() }} />
    </>
  )
}

/* ── Plan files from other apps ──────────────────────────────────── */
function PlanFiles({ files }: { files: { id: string; path: string; name: string; source?: string | null; created_at: string }[] }) {
  const urls = useFileUrls(files.map((f) => f.path))
  const [del, setDel] = useState<(typeof files)[number] | null>(null)
  if (!files.length) return null
  return (
    <Card className="mt-4">
      <CardHeader title="Plan & scan files" subtitle="Scans and sketches from any app, kept with the job" />
      <ul className="divide-y divide-ink-100 border-t border-ink-100">
        {files.map((f) => (
          <li key={f.id} className="flex items-center gap-3 px-4 py-2.5 group">
            <Paperclip className="w-4 h-4 text-ink-400" />
            <a href={urls[f.path]} target="_blank" rel="noreferrer" download={f.name} className="min-w-0 flex-1 text-sm font-medium text-ink-800 hover:text-copper-600 truncate">{f.name}</a>
            <span className="text-xs text-ink-500 hidden sm:inline">{f.source}</span>
            <span className="text-xs text-ink-400">{fmtDate(f.created_at)}</span>
            <button aria-label="Remove file" className="opacity-0 group-hover:opacity-100 text-ink-400 hover:text-red-600" onClick={() => setDel(f)}><Trash2 className="w-3.5 h-3.5" /></button>
          </li>
        ))}
      </ul>
      <Confirm open={!!del} onClose={() => setDel(null)} title="Remove this file?" message="The file is deleted. Rooms already imported from it stay." onConfirm={async () => { await db.remove('plan_files', del!.id); await removeJobFile(del!.path); invalidate('plan_files'); toast.success('File removed') }} />
    </Card>
  )
}

/* ── Estimate from measurements ──────────────────────────────────── */
function EstimateDialog({ open, onClose, rooms, onDone }: { open: boolean; onClose: () => void; rooms: Room[]; onDone: (items: ReturnType<typeof toLineItems>) => void }) {
  const { data: book } = useTable('price_items')
  const [roomIds, setRoomIds] = useState<Set<string>>(new Set())
  const [itemIds, setItemIds] = useState<Set<string>>(new Set())
  const [extra, setExtra] = useState<Record<string, number>>({})
  useEffect(() => {
    if (open) {
      setRoomIds(new Set(rooms.filter((r) => r.affected).map((r) => r.id)))
      setItemIds(new Set())
      setExtra({})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const priced = book.filter((i) => i.active && Number(i.rate) > 0)
  const cats = useMemo(() => {
    const m = new Map<string, PriceItem[]>()
    for (const i of [...priced].sort((a, b) => a.name.localeCompare(b.name))) m.set(i.category, [...(m.get(i.category) ?? []), i])
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [priced])
  const chosenRooms = rooms.filter((r) => roomIds.has(r.id))
  const lines = buildLines(priced.filter((i) => itemIds.has(i.id)), chosenRooms, extra)
  const subtotal = lines.reduce((a, l) => a + l.qty * Number(l.item.rate), 0)
  const toggle = (set: Set<string>, id: string, on: boolean) => { const s = new Set(set); if (on) s.add(id); else s.delete(id); return s }

  return (
    <Modal open={open} onClose={onClose} width="max-w-3xl" title="Estimate from measurements" subtitle="Pick the rooms and the work. Quantities come from the measurements and prices from your price book."
      footer={<><span className="mr-auto text-sm text-ink-600">{lines.length} line{lines.length === 1 ? '' : 's'} · <b className="text-ink-900 num">{money(subtotal)}</b> before overhead, profit and HST</span><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!lines.length} onClick={() => onDone(toLineItems(lines))}>Create estimate</Button></>}>
      {priced.length === 0 ? (
        <Empty icon={<FileUp className="w-5 h-5" />} title="Your price book has no prices yet" description="Open Price book in the menu, learn prices from past jobs or add your own, then come back." />
      ) : (
        <div className="grid md:grid-cols-[220px_1fr] gap-5">
          <div>
            <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 mb-2">Rooms</p>
            <div className="space-y-2">
              {rooms.map((r) => <Checkbox key={r.id} checked={roomIds.has(r.id)} onChange={(v) => setRoomIds((s) => toggle(s, r.id, v))} label={r.name} description={`${r.level} · ${n(roomCalc(r).floor_sf)} sf`} />)}
            </div>
          </div>
          <div className="max-h-[55vh] overflow-auto pr-1">
            {cats.map(([cat, list]) => (
              <div key={cat} className="mb-3">
                <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 mb-1.5">{cat}</p>
                {list.map((i) => {
                  const line = lines.find((l) => l.item.id === i.id)
                  const needsQty = i.basis === 'manual' || i.basis === 'days'
                  return (
                    <div key={i.id} className={cn('rounded-lg border px-3 py-2 mb-1.5', itemIds.has(i.id) ? 'border-copper-200 bg-copper-50/40' : 'border-ink-150')}>
                      <div className="flex items-center gap-3">
                        <Checkbox checked={itemIds.has(i.id)} onChange={(v) => setItemIds((s) => toggle(s, i.id, v))} label={<span className="font-medium">{i.name}</span>} description={`${money(i.rate)} / ${i.unit} · ${basisLabel(i.basis)}`} />
                        {needsQty && itemIds.has(i.id) && (
                          <div className="ml-auto w-24"><AmountInput prefix="" decimals={1} placeholder={i.unit} value={extra[i.id] ?? null} onValue={(v) => setExtra((x) => ({ ...x, [i.id]: v ?? 0 }))} /></div>
                        )}
                        {line && <span className="ml-auto text-sm font-semibold num whitespace-nowrap">{money(line.qty * Number(i.rate))}</span>}
                      </div>
                      {line && line.breakdown && <p className="text-2xs text-ink-500 mt-1 pl-6.5 pl-[26px]">{n(line.qty)} {i.unit}: {line.breakdown}</p>}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ChevronDown, FileSpreadsheet, MessageSquarePlus, Ruler, CheckCircle2, XCircle, Clock } from 'lucide-react'
import { AmountInput, Button, Card, Checkbox, Field, Input, Modal, Select, Textarea } from '@/components/ui'
import { db } from '@/lib/db'
import { money } from '@/lib/format'
import { lineTotal } from '@/lib/calc'
import { activityLabel } from '@/lib/measure'
import { cn } from '@/lib/cn'
import type { EstimateChange, Invoice, LineItem } from '@/lib/types'

const ROLES = ['Insurance adjuster', 'Property owner', 'Property manager', 'Other']
const nf = (n: number) => Number(n).toLocaleString('en-CA', { maximumFractionDigits: 2 })

/**
 * The estimate line by line, readable on a phone: how each quantity was measured, the price split,
 * and a way for the adjuster or client to ask for a change on any line. Arctiv accepts or declines each request.
 */
export function EstimateReview({ inv, token, open, onExcel }: { inv: Invoice; token: string; open: boolean; onExcel?: () => void }) {
  const [changes, setChanges] = useState<EstimateChange[]>([])
  const [ask, setAsk] = useState<LineItem | 'general' | null>(null)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const load = useCallback(() => db.rpc<EstimateChange[]>('get_estimate_changes', { p_token: token }).then((c) => setChanges(c ?? [])).catch(() => {}), [token])
  useEffect(() => { load() }, [load])

  const groups: { room: string; lines: LineItem[] }[] = []
  for (const it of inv.items) {
    const key = it.room || 'General'
    const g = groups.find((x) => x.room === key) ?? (groups.push({ room: key, lines: [] }), groups[groups.length - 1])
    g.lines.push(it)
  }
  const general = changes.filter((c) => !c.item_id)
  const openCount = changes.filter((c) => c.status === 'open').length

  return (
    <Card className="no-print mt-5 overflow-hidden">
      <div className="px-4 sm:px-5 py-4 border-b border-ink-100 flex flex-wrap items-center gap-3">
        <div className="min-w-0 mr-auto">
          <h2 className="text-[15px] font-semibold text-ink-900">Review line by line</h2>
          <p className="text-xs text-ink-500 mt-0.5">Tap a line to see how its quantity was measured. {open ? 'Ask for a change on any line and Arctiv will reply.' : 'This estimate is closed for changes.'}</p>
        </div>
        {onExcel && <Button size="sm" variant="secondary" icon={<FileSpreadsheet className="w-3.5 h-3.5" />} onClick={onExcel}>Excel</Button>}
        {open && <Button size="sm" variant="primary" icon={<MessageSquarePlus className="w-3.5 h-3.5" />} onClick={() => setAsk('general')}>General comment</Button>}
      </div>
      {openCount > 0 && <p className="px-5 py-2 text-xs bg-amber-50 text-amber-800 border-b border-amber-100">{openCount} change request{openCount === 1 ? '' : 's'} waiting for Arctiv's reply.</p>}

      {groups.map((g) => {
        const sub = g.lines.reduce((a, l) => a + lineTotal(l), 0)
        const r = g.lines.find((l) => l.calc)?.calc?.room
        return (
          <section key={g.room}>
            <div className="px-4 sm:px-5 py-2 bg-ink-50 flex items-baseline justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[12px] font-bold uppercase tracking-wider text-navy-900">{g.room}</span>
                {r && <span className="block sm:inline sm:ml-2 text-[11px] text-ink-500 num">{r.length_ft > 0 && r.width_ft > 0 ? `${nf(r.length_ft)} × ${nf(r.width_ft)} ft` : `${nf(r.floor_sf)} sf`}{r.height_ft ? ` × ${nf(r.height_ft)} ft high` : ''}</span>}
              </div>
              <span className="text-[13px] font-semibold num text-ink-900">{money(sub)}</span>
            </div>
            {g.lines.map((it) => {
              const mine = changes.filter((c) => c.item_id === it.id)
              const isOpen = expanded[it.id]
              return (
                <div key={it.id} className="border-t border-ink-100">
                  <button className="w-full text-left px-4 sm:px-5 py-3 flex items-start gap-3 hover:bg-ink-50/60" onClick={() => setExpanded((x) => ({ ...x, [it.id]: !x[it.id] }))} aria-expanded={!!isOpen}>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {it.code && <span className="font-mono text-[11px] font-semibold text-navy-900">{it.code}</span>}
                        {it.activity && <span className="text-[10.5px] font-semibold text-copper-700 bg-copper-50 rounded px-1.5">{activityLabel(it.activity)}</span>}
                        {mine.some((c) => c.status === 'open') && <span className="text-[10.5px] font-semibold text-amber-700 bg-amber-50 rounded px-1.5">Change requested</span>}
                      </div>
                      <p className="text-[14px] font-medium text-ink-900 mt-0.5">{it.description}</p>
                      <p className="text-[12.5px] text-ink-500 num mt-0.5">{nf(Number(it.qty))} {it.unit} × {money(it.rate)}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[14px] font-semibold num text-ink-900">{money(lineTotal(it))}</p>
                      <ChevronDown className={cn('w-4 h-4 text-ink-400 ml-auto mt-1 transition', isOpen && 'rotate-180')} />
                    </div>
                  </button>
                  {isOpen && (
                    <div className="px-4 sm:px-5 pb-3 -mt-1 space-y-2">
                      {it.calc ? (
                        <div className="rounded-lg bg-ink-50 px-3 py-2 text-[12.5px] text-ink-700 leading-relaxed">
                          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-500 mb-0.5"><Ruler className="w-3 h-3" />How the quantity was measured</p>
                          <p className="num">{it.calc.formula}</p>
                          {it.calc.deduct > 0 && <p className="text-[11.5px] text-ink-500 mt-0.5">Openings are taken off: a door counts 3 × 7 ft, a window 3 × 5 ft, unless measured.</p>}
                        </div>
                      ) : it.details ? <p className="text-[12.5px] text-ink-600 whitespace-pre-line">{it.details}</p> : null}
                      {it.parts && (
                        <div className="grid grid-cols-3 gap-2 text-center">
                          {(['material', 'labour', 'equipment'] as const).map((k) => (
                            <div key={k} className="rounded-lg border border-ink-150 px-2 py-1.5">
                              <p className="text-[10.5px] uppercase tracking-wider text-ink-400">{k}</p>
                              <p className="text-[13px] font-semibold num text-ink-800">{money(it.parts![k])}</p>
                            </div>
                          ))}
                        </div>
                      )}
                      {it.xact_code && <p className="text-[12px] text-ink-500">Insurer code: <b className="font-mono text-ink-700">{it.xact_code}</b></p>}
                      {mine.map((c) => <ChangeNote key={c.id} c={c} unit={it.unit} />)}
                      {open && <Button size="sm" variant="secondary" icon={<MessageSquarePlus className="w-3.5 h-3.5" />} onClick={() => setAsk(it)}>Ask for a change</Button>}
                    </div>
                  )}
                </div>
              )
            })}
          </section>
        )
      })}
      {general.length > 0 && (
        <div className="border-t border-ink-100 px-4 sm:px-5 py-3 space-y-2">
          <p className="text-[12px] font-bold uppercase tracking-wider text-navy-900">General comments</p>
          {general.map((c) => <ChangeNote key={c.id} c={c} />)}
        </div>
      )}
      <AskDialog target={ask} token={token} onClose={() => setAsk(null)} onSent={() => { setAsk(null); load() }} />
    </Card>
  )
}

function ChangeNote({ c, unit }: { c: EstimateChange; unit?: string }) {
  const icon = c.status === 'accepted' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : c.status === 'declined' ? <XCircle className="w-3.5 h-3.5 text-ink-500" /> : <Clock className="w-3.5 h-3.5 text-amber-600" />
  const ask = [
    c.remove_line && 'remove this line',
    c.proposed_qty != null && `quantity ${nf(c.proposed_qty)}${unit ? ` ${unit}` : ''}${c.current_qty != null ? ` (was ${nf(c.current_qty)})` : ''}`,
    c.proposed_rate != null && `unit price ${money(c.proposed_rate)}${c.current_rate != null ? ` (was ${money(c.current_rate)})` : ''}`,
  ].filter(Boolean).join(', ')
  return (
    <div className="rounded-lg border border-ink-150 px-3 py-2 text-[12.5px]">
      <p className="flex items-center gap-1.5 font-semibold text-ink-800">{icon}{c.author_name}{c.author_role ? <span className="font-normal text-ink-500">· {c.author_role}</span> : null}<span className="ml-auto text-[11px] font-normal text-ink-400">{c.status === 'open' ? 'Waiting for Arctiv' : c.status === 'accepted' ? 'Accepted' : 'Declined'}</span></p>
      {ask && <p className="text-ink-700 mt-0.5">Asked for: {ask}</p>}
      <p className="text-ink-600 mt-0.5 whitespace-pre-line">{c.comment}</p>
      {c.reply && <p className="mt-1 pl-2 border-l-2 border-copper-300 text-ink-700"><b>Arctiv:</b> {c.reply}</p>}
    </div>
  )
}

function AskDialog({ target, token, onClose, onSent }: { target: LineItem | 'general' | null; token: string; onClose: () => void; onSent: () => void }) {
  const line = target && target !== 'general' ? target : null
  const [qty, setQty] = useState<number | null>(null)
  const [rate, setRate] = useState<number | null>(null)
  const [remove, setRemove] = useState(false)
  const [comment, setComment] = useState('')
  const [name, setName] = useState(() => localStorage.getItem('arctiv-reviewer-name') ?? '')
  const [role, setRole] = useState(() => localStorage.getItem('arctiv-reviewer-role') ?? ROLES[0])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(false)
  useEffect(() => { if (target) { setQty(null); setRate(null); setRemove(false); setComment(''); setErr(false) } }, [target])

  const send = async () => {
    if (!comment.trim() || !name.trim()) return setErr(true)
    setBusy(true)
    try {
      await db.rpc('propose_estimate_change', { p_token: token, p_item_id: line?.id ?? null, p_qty: remove ? null : qty, p_rate: remove ? null : rate, p_remove: remove, p_comment: comment.trim(), p_name: name.trim(), p_role: role })
      localStorage.setItem('arctiv-reviewer-name', name.trim())
      localStorage.setItem('arctiv-reviewer-role', role)
      toast.success('Sent to Arctiv', { description: 'You will see their reply on this page.' })
      onSent()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={!!target} onClose={onClose} width="max-w-md" title={line ? 'Ask for a change' : 'General comment'} subtitle={line ? `${line.room ? `${line.room} · ` : ''}${line.description}: ${nf(Number(line.qty))} ${line.unit ?? ''} × ${money(line.rate)}` : 'For anything not tied to one line, such as a missing item.'}
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={send}>Send to Arctiv</Button></>}>
      <div className="grid grid-cols-2 gap-3">
        {line && (
          <>
            <div className="col-span-2"><Checkbox checked={remove} onChange={setRemove} label="Remove this line" description="The work is not covered or not needed." /></div>
            {!remove && (
              <>
                <Field label={`Quantity${line.unit ? ` (${line.unit})` : ''}`} hint={`Now ${nf(Number(line.qty))}`}><AmountInput prefix="" decimals={2} value={qty} onValue={setQty} placeholder={nf(Number(line.qty))} /></Field>
                <Field label="Unit price" hint={`Now ${money(line.rate)}`}><AmountInput value={rate} onValue={setRate} placeholder={String(line.rate)} /></Field>
              </>
            )}
          </>
        )}
        <Field label="Comment" required error={err && !comment.trim()} className="col-span-2"><Textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={line ? 'e.g. Flood cut at 2 ft, not 4 ft, per moisture readings' : 'e.g. Please add the closet in the bedroom'} /></Field>
        <Field label="Your name" required error={err && !name.trim()}><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field>
        <Field label="You are the"><Select value={role} onChange={(e) => setRole(e.target.value)}>{ROLES.map((r) => <option key={r}>{r}</option>)}</Select></Field>
      </div>
    </Modal>
  )
}

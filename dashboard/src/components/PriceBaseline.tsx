// Price baselines in the price book: the Toronto index card, the review of suggested updates,
// and "Where this price comes from" inside a price item.
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ChevronDown, Landmark, Plus, RefreshCw, ShieldCheck, Store, Users } from 'lucide-react'
import { AmountInput, Button, Card, Checkbox, Field, Input, Modal } from '@/components/ui'
import { db } from '@/lib/db'
import { invalidate } from '@/lib/store'
import { money, fmtDate } from '@/lib/format'
import { DIVISIONS, divisionLabel, evidenceFor, guessDivision, indexChange, indexSuggestion, latestPeriod, quarterBefore, quarterLabel, scaleItem, type EvidenceGroup, type IndexSuggestion } from '@/lib/baseline'
import type { PriceIndex, PriceItem, PriceObservation } from '@/lib/types'

const SHOWN = ['finishes', 'demolition', 'wood', 'thermal', 'openings', 'plumbing', 'electrical', 'hvac']
const SHORT: Record<string, string> = { finishes: 'Finishes', demolition: 'Demolition', wood: 'Framing', thermal: 'Insulation & roofing', openings: 'Doors & windows', plumbing: 'Plumbing', electrical: 'Electrical', hvac: 'HVAC' }
const pct = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}%`

export function IndexCard({ indexes, suggestions, onReview }: { indexes: PriceIndex[]; suggestions: number; onReview: () => void }) {
  const [busy, setBusy] = useState(false)
  const latest = latestPeriod(indexes)
  const check = async () => {
    setBusy(true)
    try {
      const r = await db.invoke<{ latest: string; new_quarter: boolean }>('price-index', {})
      invalidate('price_indexes')
      toast.success(r.new_quarter ? `New figures: ${quarterLabel(r.latest)}` : `Up to date: ${quarterLabel(r.latest)} is the latest published quarter`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const yearAgo = latest ? quarterBefore(latest, 4) : null
  return (
    <Card className="mb-4 p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-navy-50 text-navy-800 grid place-items-center shrink-0"><Landmark className="w-4.5 h-4.5" /></div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-navy-900 text-sm">Toronto construction prices</div>
          <p className="text-xs text-ink-500 mt-0.5">
            {latest
              ? <>Statistics Canada · {quarterLabel(latest)} · change over the past year</>
              : <>Statistics Canada · not loaded yet</>}
          </p>
        </div>
        <div className="flex gap-2 ml-auto">
          <Button size="sm" variant="ghost" loading={busy} icon={<RefreshCw className="w-3.5 h-3.5" />} onClick={check}>Check now</Button>
          {suggestions > 0 && <Button size="sm" variant="primary" onClick={onReview}>Review {suggestions} price update{suggestions === 1 ? '' : 's'}</Button>}
        </div>
      </div>
      {latest && yearAgo && (
        <div className="mt-3 pt-3 border-t border-ink-100 flex flex-wrap gap-x-5 gap-y-1.5">
          {SHOWN.map((d) => {
            const c = indexChange(indexes, d, yearAgo, latest)
            if (c === null) return null
            return (
              <span key={d} className="inline-flex items-center gap-1.5 text-xs text-ink-600" title={divisionLabel(d)}>
                {SHORT[d] ?? divisionLabel(d)}
                <span className={`num font-semibold ${c >= 0 ? 'text-copper-700' : 'text-emerald-700'}`}>{pct(c)}</span>
              </span>
            )
          })}
        </div>
      )}
    </Card>
  )
}

export function IndexReviewDialog({ open, onClose, rows, latest }: { open: boolean; onClose: () => void; rows: [PriceItem, IndexSuggestion][]; latest: string | null }) {
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) setPicked(new Set(rows.map(([i]) => i.id)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const apply = async () => {
    setBusy(true)
    try {
      for (const [i, s] of rows.filter(([x]) => picked.has(x.id))) await db.update('price_items', i.id, { ...scaleItem(i, s.suggested), index_period: latest })
      // Prices left as they are are marked as reviewed for this quarter, so they aren't suggested again
      for (const [i] of rows.filter(([x]) => !picked.has(x.id))) await db.update('price_items', i.id, { index_period: latest })
      invalidate('price_items')
      toast.success(`${picked.size} price${picked.size === 1 ? '' : 's'} updated to ${quarterLabel(latest)}`)
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={onClose} width="max-w-3xl" title={`Price updates from the ${quarterLabel(latest)} index`}
      subtitle="Each price moved by its trade's change in Statistics Canada's Toronto index since you last set it. Untick any you want to keep; they won't be suggested again until the next quarter."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={apply}>Update {picked.size || ''} price{picked.size === 1 ? '' : 's'}</Button></>}>
      <div className="max-h-[55vh] overflow-auto -mx-1">
        <table className="w-full">
          <thead><tr className="text-left"><th className="th w-8" /><th className="th">Item</th><th className="th">Trade index</th><th className="th text-right">Change</th><th className="th text-right">Now</th><th className="th text-right">Suggested</th></tr></thead>
          <tbody>
            {rows.map(([i, s]) => (
              <tr key={i.id}>
                <td className="td"><Checkbox checked={picked.has(i.id)} onChange={(v) => setPicked((p) => { const n = new Set(p); if (v) n.add(i.id); else n.delete(i.id); return n })} label="" /></td>
                <td className="td"><span className="font-medium text-sm">{i.name}</span><div className="text-xs text-ink-500">{i.code ? `${i.code} · ` : ''}set against {quarterLabel(s.from)}</div></td>
                <td className="td text-xs text-ink-600">{divisionLabel(s.division).split(' (')[0]}</td>
                <td className={`td text-right num text-xs font-semibold ${s.pct >= 0 ? 'text-copper-700' : 'text-emerald-700'}`}>{pct(s.pct)}</td>
                <td className="td text-right num text-ink-500">{money(s.rate)}</td>
                <td className="td text-right num font-semibold">{money(s.suggested)}<span className="text-ink-400 font-normal">/{i.unit}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  )
}

/** Inside a price item: the evidence behind the price */
export function PriceSources({ item, draft, observations, indexes, onRate, onDivision }: {
  item: PriceItem
  draft: Partial<PriceItem>
  observations: PriceObservation[]
  indexes: PriceIndex[]
  onRate: (rate: number) => void
  onDivision: (d: string) => void
}) {
  const ev = evidenceFor(item, observations)
  const division = draft.index_division || guessDivision({ category: draft.category ?? item.category, name: draft.name ?? item.name })
  const sug = indexSuggestion({ ...item, index_division: division }, indexes)
  const latest = latestPeriod(indexes)
  const [quote, setQuote] = useState<{ party: string; rate: number | null; notes: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const addQuote = async () => {
    if (!quote?.party.trim() || !(Number(quote.rate) > 0)) return toast.error('Enter the supplier and the price')
    setBusy(true)
    try {
      await db.insert('price_observations', { price_item_id: item.id, code: item.code ?? null, name: item.name, unit: item.unit, rate: Number(quote.rate), source: 'supplier', event: 'quote', party: quote.party.trim(), notes: quote.notes.trim() || null, observed_on: new Date().toISOString().slice(0, 10) })
      invalidate('price_observations')
      setQuote(null)
      toast.success('Supplier quote saved')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const [more, setMore] = useState(false)
  const quotes = ev.supplier?.list ?? []
  const spread = (g?: EvidenceGroup) => (g && g.count > 1 && g.min !== g.max ? `${money(g.min)} – ${money(g.max)}` : undefined)
  const who = (g?: EvidenceGroup) => (g ? g.parties.slice(0, 2).join(', ') + (g.parties.length > 2 ? ` +${g.parties.length - 2}` : '') : 'None yet')
  const since = item.index_period ? quarterLabel(item.index_period) : null
  return (
    <div className="col-span-2 rounded-xl border border-ink-150 bg-white overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 bg-ink-50/60 border-b border-ink-100">
        <span className="text-2xs font-semibold uppercase tracking-wider text-ink-500">Where this price comes from</span>
        <span className="text-2xs text-ink-400">Only staff see this</span>
      </div>
      <div className="divide-y divide-ink-100">
        <Row icon={<ShieldCheck className="w-4 h-4" />} label="Insurers" meta={who(ev.insurer)} title={ev.insurer ? `${ev.insurer.count} approved or paid · last ${fmtDate(ev.insurer.last)}` : 'Recorded when an insurance estimate is accepted or an insurance invoice is paid'}>
          {ev.insurer && <><Price value={ev.insurer.median} unit={item.unit} sub={spread(ev.insurer)} /><UseButton onClick={() => onRate(ev.insurer!.median)} /></>}
        </Row>
        <Row icon={<Users className="w-4 h-4" />} label="Clients" meta={who(ev.client)} title={ev.client ? `${ev.client.count} accepted or paid · last ${fmtDate(ev.client.last)}` : 'Recorded when a client accepts an estimate or pays an invoice'}>
          {ev.client && <><Price value={ev.client.median} unit={item.unit} sub={spread(ev.client)} /><UseButton onClick={() => onRate(ev.client!.median)} /></>}
        </Row>
        <div>
          <Row icon={<Store className="w-4 h-4" />} label="Suppliers" meta={quotes[0] ? `${quotes[0].party} · ${fmtDate(quotes[0].observed_on)}` : 'None yet'} title={quotes[0]?.notes ?? undefined}>
            {quotes[0] && <Price value={quotes[0].rate} unit={quotes[0].unit ?? item.unit} />}
            {!quote && <button type="button" title="Add supplier quote" aria-label="Add supplier quote" className="h-7 px-2 rounded-md text-xs font-medium text-ink-600 hover:bg-ink-100 inline-flex items-center gap-1" onClick={() => setQuote({ party: '', rate: null, notes: '' })}><Plus className="w-3.5 h-3.5" />Add</button>}
          </Row>
          {quotes.length > 1 && (
            <div className="pl-[60px] pr-4 -mt-1 pb-2.5">
              {more && (
                <ul className="mb-1.5 space-y-1">
                  {quotes.slice(1, 6).map((o) => <li key={o.id} className="flex justify-between gap-3 text-xs text-ink-500" title={o.notes ?? undefined}><span className="truncate">{o.party} · {fmtDate(o.observed_on)}</span><span className="num text-ink-700">{money(o.rate)}</span></li>)}
                </ul>
              )}
              <button type="button" className="text-xs font-medium text-ink-500 hover:text-ink-800" onClick={() => setMore(!more)}>{more ? 'Show less' : `${quotes.length - 1} earlier quote${quotes.length === 2 ? '' : 's'}`}</button>
            </div>
          )}
          {quote && (
            <div className="mx-4 mb-3 rounded-lg bg-ink-50 p-3 space-y-2">
              <div className="grid grid-cols-[1fr_110px] gap-2">
                <Field label="Supplier"><Input value={quote.party} onChange={(e) => setQuote({ ...quote, party: e.target.value })} placeholder="e.g. Home Depot Pro" autoFocus /></Field>
                <Field label={`Price / ${item.unit}`}><AmountInput value={quote.rate} onValue={(v) => setQuote({ ...quote, rate: v })} /></Field>
              </div>
              <Field label="What it covers (optional)"><Input value={quote.notes} onChange={(e) => setQuote({ ...quote, notes: e.target.value })} placeholder="e.g. material only, 1/2 in. drywall" /></Field>
              <div className="flex gap-2 justify-end"><Button size="xs" variant="ghost" onClick={() => setQuote(null)}>Cancel</Button><Button size="xs" variant="primary" loading={busy} onClick={addQuote}>Save quote</Button></div>
            </div>
          )}
        </div>
        <Row icon={<Landmark className="w-4 h-4" />} label="Toronto index"
          meta={
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span className="relative inline-flex items-center gap-1 font-medium text-ink-700 hover:text-ink-900 cursor-pointer">
                {divisionLabel(division).replace(/ \(.*\)$/, '')}<ChevronDown className="w-3 h-3 text-ink-400" />
                <select value={division} onChange={(e) => onDivision(e.target.value)} aria-label="Trade index this price follows" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" style={{ padding: 0, minHeight: 0 }}>
                  {DIVISIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                </select>
              </span>
            </span>
          }
          title={divisionLabel(division)}>
          {!latest ? <span className="text-xs text-ink-400">Not loaded</span>
            : !item.index_period ? <span className="text-xs text-ink-400">Set on save</span>
            : sug ? <><span title={since ? `Change in ${divisionLabel(division).toLowerCase()} prices since ${since}` : undefined} className={`text-2xs font-semibold num rounded-full px-1.5 py-0.5 ${sug.pct >= 0 ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>{pct(sug.pct)}</span><Price value={sug.suggested} unit={item.unit} /><UseButton onClick={() => onRate(sug.suggested)} /></>
            : <span className="text-xs text-emerald-700 font-medium">Up to date</span>}
        </Row>
      </div>
    </div>
  )
}

function Row({ icon, label, meta, title, children }: { icon: React.ReactNode; label: string; meta: React.ReactNode; title?: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3" title={title}>
      <span className="w-8 h-8 shrink-0 rounded-lg bg-ink-50 text-ink-500 flex items-center justify-center">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold text-navy-900 leading-tight">{label}</div>
        <div className="text-xs text-ink-500 truncate mt-0.5">{meta}</div>
      </div>
      {children && <div className="flex items-center gap-2.5 shrink-0">{children}</div>}
    </div>
  )
}

function Price({ value, unit, sub }: { value: number; unit: string; sub?: string }) {
  return (
    <div className="text-right leading-tight">
      <div className="num text-sm font-semibold text-ink-900">{money(value)}<span className="text-2xs font-normal text-ink-400">/{unit}</span></div>
      {sub && <div className="num text-2xs text-ink-400 mt-0.5">{sub}</div>}
    </div>
  )
}

function UseButton({ onClick }: { onClick: () => void }) {
  return <button type="button" title="Use this price" className="h-7 px-2.5 rounded-md border border-copper-200 bg-copper-50 text-copper-700 text-xs font-semibold hover:bg-copper-100 transition" onClick={onClick}>Use</button>
}

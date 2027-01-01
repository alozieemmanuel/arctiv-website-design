// Price baselines in the price book: the Toronto index card, the review of suggested updates,
// and "Where this price comes from" inside a price item.
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ArrowRight, Landmark, Plus, RefreshCw, ShieldCheck, Store, TrendingDown, TrendingUp, Users } from 'lucide-react'
import { AmountInput, Button, Card, Checkbox, Field, Input, Modal, Select } from '@/components/ui'
import { db } from '@/lib/db'
import { invalidate } from '@/lib/store'
import { money, fmtDate } from '@/lib/format'
import { DIVISIONS, divisionLabel, evidenceFor, guessDivision, indexChange, indexSuggestion, latestPeriod, quarterBefore, quarterLabel, scaleItem, type EvidenceGroup, type IndexSuggestion } from '@/lib/baseline'
import type { PriceIndex, PriceItem, PriceObservation } from '@/lib/types'

const SHOWN = ['finishes', 'demolition', 'wood', 'thermal', 'openings', 'plumbing', 'electrical', 'hvac']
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
              ? <>Statistics Canada building construction price index, residential, {quarterLabel(latest)}. Change over the past year by trade. Checked every Monday.</>
              : <>Statistics Canada's official index for Toronto, published every quarter. Not loaded yet.</>}
          </p>
        </div>
        <div className="flex gap-2 ml-auto">
          <Button size="sm" variant="ghost" loading={busy} icon={<RefreshCw className="w-3.5 h-3.5" />} onClick={check}>Check now</Button>
          {suggestions > 0 && <Button size="sm" variant="primary" onClick={onReview}>Review {suggestions} price update{suggestions === 1 ? '' : 's'}</Button>}
        </div>
      </div>
      {latest && yearAgo && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {SHOWN.map((d) => {
            const c = indexChange(indexes, d, yearAgo, latest)
            if (c === null) return null
            return (
              <span key={d} className="inline-flex items-center gap-1 rounded-full border border-ink-100 bg-ink-50/60 px-2.5 py-1 text-2xs text-ink-700">
                {c >= 0 ? <TrendingUp className="w-3 h-3 text-copper-600" /> : <TrendingDown className="w-3 h-3 text-emerald-600" />}
                {divisionLabel(d).split(' (')[0]} <span className="num font-semibold">{pct(c)}</span>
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
  return (
    <div className="col-span-2 rounded-xl border border-ink-100 bg-ink-50/40 p-3 space-y-3">
      <div className="text-2xs font-semibold uppercase tracking-wider text-ink-500">Where this price comes from</div>
      <Source icon={<ShieldCheck className="w-3.5 h-3.5" />} title="Insurers approved or paid" g={ev.insurer} unit={item.unit} onUse={onRate} empty="No insurer has approved or paid this item yet. Prices are recorded when an insurance estimate is accepted or an insurance invoice is paid." />
      <Source icon={<Users className="w-3.5 h-3.5" />} title="Clients accepted or paid" g={ev.client} unit={item.unit} onUse={onRate} empty="None yet." />
      <div>
        <div className="flex items-center gap-1.5 text-xs font-semibold text-navy-900"><Store className="w-3.5 h-3.5 text-ink-500" />Supplier quotes</div>
        {ev.supplier ? (
          <ul className="mt-1 space-y-0.5">
            {ev.supplier.list.slice(0, 4).map((o) => <li key={o.id} className="text-xs text-ink-600"><span className="num font-semibold text-ink-800">{money(o.rate)}</span>/{o.unit ?? item.unit} · {o.party} · {fmtDate(o.observed_on)}{o.notes ? ` · ${o.notes}` : ''}</li>)}
          </ul>
        ) : !quote && <p className="text-xs text-ink-500 mt-0.5">Enter real prices from your suppliers to compare with your own.</p>}
        {quote ? (
          <div className="mt-2 grid grid-cols-6 gap-2 items-end">
            <Field label="Supplier" className="col-span-2"><Input value={quote.party} onChange={(e) => setQuote({ ...quote, party: e.target.value })} placeholder="e.g. Home Depot Pro" autoFocus /></Field>
            <Field label={`Price / ${item.unit}`} className="col-span-1"><AmountInput value={quote.rate} onValue={(v) => setQuote({ ...quote, rate: v })} /></Field>
            <Field label="What it covers" className="col-span-3"><Input value={quote.notes} onChange={(e) => setQuote({ ...quote, notes: e.target.value })} placeholder="e.g. material only, 1/2 in. drywall" /></Field>
            <div className="col-span-6 flex gap-2 justify-end"><Button size="xs" variant="ghost" onClick={() => setQuote(null)}>Cancel</Button><Button size="xs" variant="primary" loading={busy} onClick={addQuote}>Save quote</Button></div>
          </div>
        ) : <Button size="xs" variant="ghost" className="mt-1 -ml-2" icon={<Plus className="w-3 h-3" />} onClick={() => setQuote({ party: '', rate: null, notes: '' })}>Add supplier quote</Button>}
      </div>
      <div>
        <div className="flex items-center gap-1.5 text-xs font-semibold text-navy-900"><Landmark className="w-3.5 h-3.5 text-ink-500" />Toronto price index</div>
        <div className="mt-1 grid sm:grid-cols-2 gap-2 items-center">
          <Select value={division} onChange={(e) => onDivision(e.target.value)} aria-label="Trade index this price follows">
            {DIVISIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </Select>
          <p className="text-xs text-ink-600">
            {!latest ? 'Index not loaded yet.'
              : !item.index_period ? `Saving a price marks it as set against ${quarterLabel(latest)}.`
              : sug ? <>Set against {quarterLabel(sug.from)}. Since then {pct(sug.pct)}, which gives <button type="button" className="font-semibold text-copper-700 hover:underline num" onClick={() => onRate(sug.suggested)}>{money(sug.suggested)}</button>.</>
              : <>Set against {quarterLabel(item.index_period)}, the latest quarter.</>}
          </p>
        </div>
      </div>
    </div>
  )
}

function Source({ icon, title, g, unit, onUse, empty }: { icon: React.ReactNode; title: string; g?: EvidenceGroup; unit: string; onUse: (r: number) => void; empty: string }) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-xs font-semibold text-navy-900"><span className="text-ink-500">{icon}</span>{title}</div>
      {g ? (
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-600">
          <span>Typical <span className="num font-semibold text-ink-800">{money(g.median)}</span>/{unit}</span>
          {g.count > 1 && <span className="num">range {money(g.min)} to {money(g.max)}</span>}
          <span>{g.count} line{g.count === 1 ? '' : 's'} · {g.parties.slice(0, 3).join(', ')}{g.parties.length > 3 ? ` +${g.parties.length - 3}` : ''} · last {fmtDate(g.last)}</span>
          <button type="button" className="inline-flex items-center gap-0.5 font-semibold text-copper-700 hover:underline" onClick={() => onUse(g.median)}>Use <ArrowRight className="w-3 h-3" /></button>
        </div>
      ) : <p className="text-xs text-ink-500 mt-0.5">{empty}</p>}
    </div>
  )
}

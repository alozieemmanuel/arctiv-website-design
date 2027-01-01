import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { BookOpen, History, Plus, Sparkles, Trash2 } from 'lucide-react'
import { AmountInput, Badge, Button, Card, Checkbox, ComboInput, Empty, Field, Input, Modal, PageHeader, SearchInput, Select, Switch, Textarea } from '@/components/ui'
import { Confirm } from '@/components/dialogs'
import { db } from '@/lib/db'
import { invalidate, useTable } from '@/lib/store'
import { ACTIVITY, BASIS, STARTER_ITEMS, basisLabel, priceHistory, type HistoryPrice } from '@/lib/measure'
import { UNITS, fmtDate, money } from '@/lib/format'
import type { PriceIndex, PriceItem, PriceObservation } from '@/lib/types'
import { IndexCard, IndexReviewDialog, PriceSources } from '@/components/PriceBaseline'
import { evidenceFor, indexSuggestion, latestPeriod, scaleItem, type IndexSuggestion } from '@/lib/baseline'

export function PriceBook() {
  const { data: items, loading } = useTable('price_items')
  const { data: invoices } = useTable('invoices')
  const { data: observations } = useTable('price_observations')
  const { data: indexes } = useTable('price_indexes')
  const [review, setReview] = useState(false)
  const latest = latestPeriod(indexes)
  const suggestions = useMemo(() => items.filter((i) => i.active).map((i) => [i, indexSuggestion(i, indexes)] as [PriceItem, IndexSuggestion | null]).filter((x): x is [PriceItem, IndexSuggestion] => !!x[1]), [items, indexes])
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState<Partial<PriceItem> | null>(null)
  const [learn, setLearn] = useState(false)
  const [busy, setBusy] = useState(false)

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = items.filter((i) => !needle || `${i.code ?? ''} ${i.name} ${i.category} ${i.description ?? ''}`.toLowerCase().includes(needle))
    const map = new Map<string, PriceItem[]>()
    for (const i of list.sort((a, b) => a.name.localeCompare(b.name))) map.set(i.category, [...(map.get(i.category) ?? []), i])
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [items, q])
  const categories = [...new Set([...items.map((i) => i.category), ...STARTER_ITEMS.map((s) => s.category)])].sort()
  const unpriced = items.filter((i) => i.active && !(Number(i.rate) > 0)).length

  const addStarter = async () => {
    setBusy(true)
    try {
      const have = new Set(items.map((i) => i.name.toLowerCase()))
      const add = STARTER_ITEMS.filter((s) => !have.has(s.name.toLowerCase()))
      for (const s of add) await db.insert('price_items', { ...s, rate: 0, source: 'starter', taxable: true, active: true })
      invalidate('price_items')
      toast.success(add.length ? `${add.length} common items added` : 'The common items are already in your price book', { description: add.length ? 'Set your unit price on each one.' : undefined })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Price book"
        subtitle="Arctiv's own unit prices. Estimates built from room measurements use these, so every number shows its quantity and price."
        actions={
          <>
            <Button icon={<History className="w-3.5 h-3.5" />} onClick={() => setLearn(true)}>Learn from past jobs</Button>
            <Button variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setEdit({ category: 'General', unit: 'sq ft', basis: 'floor_sf', rate: 0, waste_pct: 0, taxable: true, active: true })}>New item</Button>
          </>
        }
      />
      <IndexCard indexes={indexes} suggestions={suggestions.length} onReview={() => setReview(true)} />
      {unpriced > 0 && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          {unpriced} item{unpriced === 1 ? ' has' : 's have'} no price yet. Items at $0 are skipped when an estimate is built.
        </div>
      )}
      <Card>
        <div className="flex flex-wrap items-center gap-2 p-3 border-b border-ink-100">
          <SearchInput value={q} onChange={setQ} placeholder="Search items…" className="w-full sm:w-72" />
          <span className="text-xs text-ink-500 ml-auto">{items.length} items</span>
        </div>
        {!loading && items.length === 0 ? (
          <Empty
            icon={<BookOpen className="w-5 h-5" />}
            title="Start your price book"
            description="Learn prices from past estimates and invoices, or add the common restoration items and set your own prices."
            action={<div className="flex gap-2"><Button icon={<History className="w-3.5 h-3.5" />} onClick={() => setLearn(true)}>Learn from past jobs</Button><Button variant="primary" loading={busy} icon={<Sparkles className="w-3.5 h-3.5" />} onClick={addStarter}>Add common items</Button></div>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-cards w-full min-w-[720px]">
              <thead>
                <tr className="text-left">
                  <th className="th">Item</th>
                  <th className="th">Measured by</th>
                  <th className="th text-right">Waste</th>
                  <th className="th text-right">Unit price</th>
                  <th className="th text-right">Used</th>
                </tr>
              </thead>
              <tbody>
                {groups.map(([cat, list]) => (
                  <Group key={cat} cat={cat} list={list} onEdit={setEdit} observations={observations} indexes={indexes} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {items.length > 0 && <div className="p-3 border-t border-ink-100"><Button size="xs" variant="ghost" loading={busy} icon={<Sparkles className="w-3 h-3" />} onClick={addStarter}>Add common restoration items</Button></div>}
      </Card>
      <ItemDialog item={edit} categories={categories} onClose={() => setEdit(null)} observations={observations} indexes={indexes} latest={latest} />
      <LearnDialog open={learn} onClose={() => setLearn(false)} history={priceHistory(invoices)} items={items} latest={latest} />
      <IndexReviewDialog open={review} onClose={() => setReview(false)} rows={suggestions} latest={latest} />
    </>
  )
}

function Group({ cat, list, onEdit, observations, indexes }: { cat: string; list: PriceItem[]; onEdit: (p: PriceItem) => void; observations: PriceObservation[]; indexes: PriceIndex[] }) {
  return (
    <>
      <tr><td colSpan={5} className="px-4 pt-4 pb-1.5 text-2xs font-semibold uppercase tracking-wider text-ink-400">{cat}</td></tr>
      {list.map((i) => (
        <tr key={i.id} className="tr-link" onClick={() => onEdit(i)}>
          <td className="td">
            {i.code && <span className="font-mono text-[11px] font-semibold text-navy-900 mr-2">{i.code}{i.activity ? ` ${i.activity === '-' ? '−' : i.activity}` : ''}</span>}
            <span className={`font-medium ${i.active ? '' : 'text-ink-400 line-through'}`}>{i.name}</span>
            {i.source === 'history' && <Badge tone="blue" className="ml-2">From past jobs</Badge>}
            {i.description && <div className="text-xs text-ink-500 truncate max-w-md">{i.description}</div>}
          </td>
          <td className="td text-ink-600 text-sm">{basisLabel(i.basis)}</td>
          <td className="td text-right num text-ink-500">{Number(i.waste_pct) ? `${i.waste_pct}%` : ''}</td>
          <td className="td text-right num font-semibold">
            {Number(i.rate) > 0 ? <>{money(i.rate)}<span className="text-ink-400 font-normal"> / {i.unit}</span></> : <Badge tone="amber">Set price</Badge>}
            <Hints item={i} observations={observations} indexes={indexes} />
          </td>
          <td className="td text-right text-xs text-ink-500">{i.times_used ? `${i.times_used}×` : ''}{i.last_used ? ` · ${fmtDate(i.last_used, 'MMM yyyy')}` : ''}</td>
        </tr>
      ))}
    </>
  )
}

function Hints({ item, observations, indexes }: { item: PriceItem; observations: PriceObservation[]; indexes: PriceIndex[] }) {
  const ins = evidenceFor(item, observations).insurer
  const sug = indexSuggestion(item, indexes)
  if (!ins && !sug) return null
  return (
    <div className="text-2xs font-normal text-ink-500 mt-0.5 space-y-px">
      {ins && <div>Insurers {money(ins.median)} · {ins.count}×</div>}
      {sug && <div className={sug.pct >= 0 ? 'text-copper-700' : 'text-emerald-700'}>Index {sug.pct > 0 ? '+' : ''}{sug.pct.toFixed(1)}% → {money(sug.suggested)}</div>}
    </div>
  )
}

function ItemDialog({ item, categories, onClose, observations, indexes, latest }: { item: Partial<PriceItem> | null; categories: string[]; onClose: () => void; observations: PriceObservation[]; indexes: PriceIndex[]; latest: string | null }) {
  const [f, setF] = useState<Partial<PriceItem>>({})
  const [busy, setBusy] = useState(false)
  const [del, setDel] = useState(false)
  const [err, setErr] = useState(false)
  useEffect(() => {
    if (item) {
      setF(item)
      setErr(false)
    }
  }, [item])
  if (!item) return null
  const set = <K extends keyof PriceItem>(k: K, v: PriceItem[K]) => setF((p) => ({ ...p, [k]: v }))
  const save = async () => {
    if (!f.name?.trim()) return setErr(true)
    setBusy(true)
    try {
      const { id: _i, created_at: _c, ...row } = f as PriceItem
      // A new or changed price is set against the latest published index quarter
      if (latest && (!item.id || Number(row.rate) !== Number(item.rate) || !item.index_period)) row.index_period = latest
      if (item.id) await db.update('price_items', item.id, row)
      else await db.insert('price_items', { ...row, source: row.source ?? 'manual' })
      invalidate('price_items')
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
      <Modal
        open
        onClose={onClose}
        title={item.id ? 'Edit price item' : 'New price item'}
        width="max-w-lg"
        footer={<>{item.id && <Button variant="ghost" className="mr-auto text-red-600" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setDel(true)}>Delete</Button>}<Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save</Button></>}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="Item name" required error={err && !f.name?.trim()} className="col-span-2"><Input value={f.name ?? ''} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Install drywall, tape & finish" autoFocus /></Field>
          <Field label="Category"><ComboInput listId="price-cats" options={categories} value={f.category ?? ''} onChange={(e) => set('category', e.target.value)} /></Field>
          <Field label="Unit"><ComboInput listId="price-units" options={UNITS} value={f.unit ?? ''} onChange={(e) => set('unit', e.target.value)} /></Field>
          <Field label="Arctiv code" hint="Short and unique, e.g. DRY-HANG"><Input value={f.code ?? ''} onChange={(e) => set('code', e.target.value.toUpperCase().replace(/[^A-Z0-9/-]/g, '').slice(0, 12))} placeholder="DRY-HANG" className="font-mono" /></Field>
          <Field label="Activity"><Select value={f.activity ?? ''} onChange={(e) => set('activity', (e.target.value || null) as PriceItem['activity'])}><option value="">Not set</option>{ACTIVITY.map((a) => <option key={a.value} value={a.value}>{a.value === '-' ? '−' : a.value} {a.label}</option>)}</Select></Field>
          <div className="col-span-2 grid grid-cols-3 gap-3">
            {(['material_rate', 'labour_rate', 'equipment_rate'] as const).map((k) => (
              <Field key={k} label={k === 'material_rate' ? 'Material' : k === 'labour_rate' ? 'Labour' : 'Equipment'}>
                <AmountInput value={f[k] ?? null} onValue={(v) => setF((p) => { const n = { ...p, [k]: v ?? 0 }; const sum = (Number(n.material_rate) || 0) + (Number(n.labour_rate) || 0) + (Number(n.equipment_rate) || 0); return { ...n, rate: sum > 0 ? Math.round(sum * 100) / 100 : p.rate } })} />
              </Field>
            ))}
            <p className="col-span-3 -mt-1.5 text-2xs text-ink-500">Per unit. When you fill these in, the unit price is their total. Adjusters see the split on the estimate.</p>
          </div>
          <Field label="Unit price" required><AmountInput value={Number(f.rate ?? 0)} onValue={(v) => setF((p) => ({ ...p, rate: v ?? 0, material_rate: 0, labour_rate: 0, equipment_rate: 0 }))} /></Field>
          <Field label="Waste / overage %" hint="Added to measured quantities"><AmountInput value={Number(f.waste_pct ?? 0)} onValue={(v) => set('waste_pct', v ?? 0)} decimals={0} /></Field>
          <Field label="Quantity measured by" className="col-span-2" hint={BASIS.find((b) => b.value === f.basis)?.hint}>
            <Select value={f.basis} onChange={(e) => { const b = BASIS.find((x) => x.value === e.target.value)!; setF((p) => ({ ...p, basis: b.value, unit: b.value === 'manual' ? p.unit : b.unit })) }}>
              {BASIS.map((b) => <option key={b.value} value={b.value}>{b.label}{b.value !== 'manual' ? ` (${b.unit})` : ''}</option>)}
            </Select>
          </Field>
          <Field label="Insurer code" className="col-span-2" hint="Optional: the code the adjuster's estimating system uses for the same work, copied from one of their estimates"><Input value={f.xact_code ?? ''} onChange={(e) => set('xact_code', e.target.value.slice(0, 20))} placeholder="e.g. DRY 1/2" className="font-mono" /></Field>
          <Field label="Description on the estimate" className="col-span-2"><Textarea rows={2} value={f.description ?? ''} onChange={(e) => set('description', e.target.value)} placeholder="Shown under the item on the estimate" /></Field>
          {item.id && <PriceSources item={item as PriceItem} draft={f} observations={observations} indexes={indexes} onRate={(r) => setF((p) => ({ ...p, ...scaleItemDraft(p, r) }))} onDivision={(d) => set('index_division', d)} />}
          <div className="col-span-2 flex flex-wrap gap-5">
            <Switch checked={f.taxable !== false} onChange={(v) => set('taxable', v)} label="HST applies" />
            <Switch checked={f.active !== false} onChange={(v) => set('active', v)} label="Active" />
          </div>
        </div>
      </Modal>
      <Confirm open={del} onClose={() => setDel(false)} title="Delete this item?" message="Estimates already written keep their lines." onConfirm={async () => { await db.remove('price_items', item.id!); invalidate('price_items'); toast.success('Deleted'); onClose() }} />
    </>
  )
}

function LearnDialog({ open, onClose, history, items, latest }: { open: boolean; onClose: () => void; history: HistoryPrice[]; items: PriceItem[]; latest: string | null }) {
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const byName = new Map(items.map((i) => [`${i.name.toLowerCase()}|${i.unit}`, i]))
  const key = (h: HistoryPrice) => `${h.name.toLowerCase()}|${h.unit}`
  useEffect(() => {
    if (open) setPicked(new Set(history.filter((h) => !byName.has(key(h))).map(key)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  const apply = async () => {
    setBusy(true)
    try {
      let added = 0
      let updated = 0
      for (const h of history.filter((x) => picked.has(key(x)))) {
        const row = { rate: h.rate, times_used: h.count, last_used: h.last, ...(latest ? { index_period: latest } : {}) }
        const have = byName.get(key(h))
        if (have) { await db.update('price_items', have.id, row); updated++ }
        else { await db.insert('price_items', { ...row, name: h.name, unit: h.unit, basis: h.basis, category: h.category, source: 'history', waste_pct: 0, taxable: true, active: true }); added++ }
      }
      invalidate('price_items')
      toast.success(`Price book updated: ${added} added, ${updated} updated`)
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={onClose} width="max-w-2xl" title="Learn prices from past jobs" subtitle="The typical (median) unit price of each item on your sent estimates and invoices. Deposits and progress billings are left out."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!picked.size} onClick={apply}>Add {picked.size || ''} to price book</Button></>}>
      {history.length === 0 ? <p className="text-sm text-ink-500">No priced line items yet. Send a few estimates or invoices first.</p> : (
        <div className="max-h-[55vh] overflow-auto -mx-1">
          <table className="w-full">
            <thead><tr className="text-left"><th className="th w-8" /><th className="th">Item</th><th className="th text-right">Typical price</th><th className="th text-right">Range</th><th className="th text-right">Times</th></tr></thead>
            <tbody>
              {history.map((h) => {
                const have = byName.get(key(h))
                return (
                  <tr key={key(h)}>
                    <td className="td"><Checkbox checked={picked.has(key(h))} onChange={(v) => setPicked((s) => { const n = new Set(s); if (v) n.add(key(h)); else n.delete(key(h)); return n })} label="" /></td>
                    <td className="td"><span className="font-medium text-sm">{h.name}</span><div className="text-xs text-ink-500">{h.category} · {basisLabel(h.basis)}{have ? ` · now ${money(have.rate)}` : ''}</div></td>
                    <td className="td text-right num font-semibold">{money(h.rate)}<span className="text-ink-400 font-normal">/{h.unit}</span></td>
                    <td className="td text-right num text-xs text-ink-500">{h.count > 1 ? `${money(h.min)} to ${money(h.max)}` : ''}</td>
                    <td className="td text-right num text-ink-500">{h.count}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}

/** Moves the price and keeps the material / labour / equipment split in proportion */
function scaleItemDraft(p: Partial<PriceItem>, rate: number): Partial<PriceItem> {
  return scaleItem({ ...(p as PriceItem), rate: Number(p.rate) || 0 }, rate)
}

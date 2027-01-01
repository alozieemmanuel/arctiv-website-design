import { useState } from 'react'
import { toast } from 'sonner'
import { Check, MessageSquareText, X } from 'lucide-react'
import { Button, Card, Modal, Textarea } from '@/components/ui'
import { db, logActivity } from '@/lib/db'
import { invalidate, useTable } from '@/lib/store'
import { computeTotals } from '@/lib/calc'
import { payerFor } from '@/lib/billing'
import { ago, money } from '@/lib/format'
import type { EstimateChange, Invoice } from '@/lib/types'

const nf = (n: number) => Number(n).toLocaleString('en-CA', { maximumFractionDigits: 2 })

/** Changes the adjuster or client asked for through the estimate link. Accepting one updates that line and the totals. */
export function EstimateChanges({ estimate: inv }: { estimate: Invoice }) {
  const { data } = useTable('estimate_changes')
  const { data: projects } = useTable('projects')
  const { data: clients } = useTable('clients')
  const list = data.filter((c) => c.invoice_id === inv.id).sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || b.created_at.localeCompare(a.created_at))
  const [answer, setAnswer] = useState<{ c: EstimateChange; accept: boolean } | null>(null)
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  if (!list.length) return null
  const editable = ['draft', 'sent', 'viewed'].includes(inv.status)

  const resolve = async () => {
    if (!answer) return
    const { c, accept } = answer
    setBusy(true)
    try {
      if (accept && c.item_id) {
        const line = inv.items.find((x) => x.id === c.item_id)
        if (!line) throw new Error('That line is no longer on the estimate')
        const items = c.remove_line
          ? inv.items.filter((x) => x.id !== c.item_id)
          : inv.items.map((x) => {
              if (x.id !== c.item_id) return x
              const qtyChanged = c.proposed_qty != null && Number(c.proposed_qty) !== Number(x.qty)
              // The measured working no longer gives the agreed quantity: keep it as a note, with what was agreed
              const kept = (x.details ?? '').split('\n').filter((l) => !(qtyChanged && x.calc && l === x.calc.formula))
              const note = [qtyChanged && `Measured ${Number(x.qty).toLocaleString('en-CA')} ${x.unit ?? ''}`.trim(), `changed at ${c.author_name}'s request: ${c.comment}`].filter(Boolean).join('; ')
              const { calc, ...rest } = x
              return { ...rest, ...(qtyChanged ? {} : { calc }), qty: c.proposed_qty ?? x.qty, rate: c.proposed_rate ?? x.rate, parts: c.proposed_rate != null ? undefined : x.parts, details: [...kept, note.charAt(0).toUpperCase() + note.slice(1)].filter(Boolean).join('\n') }
            })
        await db.update('invoices', inv.id, { items, ...computeTotals({ ...inv, items }) })
        // An agreed price goes into the price evidence, as an insurer's or client's price
        if (!c.remove_line && c.proposed_rate != null && Number(c.proposed_rate) > 0) {
          const project = projects.find((p) => p.id === inv.project_id)
          const insurer = payerFor(project, clients.find((x) => x.id === inv.client_id)) === 'insurance'
          try {
            await db.insert('price_observations', { code: line.code ?? null, name: line.description, unit: line.unit ?? null, rate: Number(c.proposed_rate), source: insurer ? 'insurer' : 'client', event: 'change', party: insurer ? project?.insurer || c.author_name : c.author_name, invoice_id: inv.id, line_id: line.id, observed_on: new Date().toISOString().slice(0, 10), notes: `Agreed with ${c.author_name}${c.author_role ? ` (${c.author_role})` : ''}` })
            invalidate('price_observations')
          } catch { /* the estimate change is what matters here */ }
        }
      }
      await db.update('estimate_changes', c.id, { status: accept ? 'accepted' : 'declined', reply: reply.trim() || null, resolved_at: new Date().toISOString() })
      await logActivity('estimate', inv.id, accept ? 'change_accepted' : 'change_declined', `${accept ? 'Accepted' : 'Declined'} ${c.author_name}'s change on ${inv.number}${c.item_label ? `: ${c.item_label}` : ''}`)
      invalidate('estimate_changes', 'invoices', 'activity')
      toast.success(accept ? (c.item_id ? 'Change made to the estimate' : 'Marked as accepted') : 'Declined', { description: reply.trim() ? 'Your reply shows on their link.' : undefined })
      setAnswer(null)
      setReply('')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const open = list.filter((c) => c.status === 'open').length
  return (
    <Card className="p-4">
      <p className="text-sm font-semibold flex items-center gap-2"><MessageSquareText className="w-4 h-4 text-copper-600" />Change requests{open > 0 && <span className="ml-auto text-2xs font-semibold bg-amber-100 text-amber-800 rounded-full px-2 py-0.5">{open} open</span>}</p>
      <div className="mt-2 space-y-2.5">
        {list.map((c) => (
          <div key={c.id} className="rounded-lg border border-ink-150 px-3 py-2 text-xs">
            <p className="font-semibold text-ink-800">{c.author_name}{c.author_role && <span className="font-normal text-ink-500"> · {c.author_role}</span>}<span className="float-right font-normal text-ink-400">{ago(c.created_at)}</span></p>
            <p className="text-ink-500 mt-0.5">{c.item_label ?? 'General comment'}</p>
            {c.remove_line && <p className="text-ink-800 mt-0.5">Remove this line</p>}
            {c.proposed_qty != null && <p className="text-ink-800 mt-0.5 num">Quantity {nf(c.current_qty ?? 0)} → <b>{nf(c.proposed_qty)}</b></p>}
            {c.proposed_rate != null && <p className="text-ink-800 mt-0.5 num">Unit price {money(c.current_rate ?? 0)} → <b>{money(c.proposed_rate)}</b></p>}
            <p className="text-ink-600 mt-1 whitespace-pre-line">{c.comment}</p>
            {c.reply && <p className="mt-1 text-ink-700"><b>Reply:</b> {c.reply}</p>}
            {c.status === 'open' ? (
              editable ? (
                <div className="flex gap-2 mt-2">
                  <Button size="xs" variant="primary" icon={<Check className="w-3 h-3" />} onClick={() => setAnswer({ c, accept: true })}>Accept</Button>
                  <Button size="xs" variant="secondary" icon={<X className="w-3 h-3" />} onClick={() => setAnswer({ c, accept: false })}>Decline</Button>
                </div>
              ) : <p className="mt-1.5 text-ink-400">The estimate is {inv.status}; changes can't be made now.</p>
            ) : <p className={`mt-1.5 font-semibold ${c.status === 'accepted' ? 'text-emerald-700' : 'text-ink-500'}`}>{c.status === 'accepted' ? 'Accepted' : 'Declined'}</p>}
          </div>
        ))}
      </div>
      <Modal open={!!answer} onClose={() => setAnswer(null)} width="max-w-md" title={answer?.accept ? 'Accept this change?' : 'Decline this change?'}
        subtitle={answer?.accept && answer.c.item_id ? 'The line and the totals update now; the reviewer sees the new figures on their link.' : 'Your reply shows on their link.'}
        footer={<><Button variant="ghost" onClick={() => setAnswer(null)}>Cancel</Button><Button variant={answer?.accept ? 'primary' : 'secondary'} loading={busy} onClick={resolve}>{answer?.accept ? 'Accept' : 'Decline'}</Button></>}>
        <Textarea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={answer?.accept ? 'Optional reply' : 'Why, e.g. the moisture readings show 4 ft wicking'} />
      </Modal>
    </Card>
  )
}

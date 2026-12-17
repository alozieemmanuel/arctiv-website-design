import { useNavigate } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Plus } from 'lucide-react'
import { Button, Card } from './ui'
import { StatusBadge } from './StatusBadge'
import { STAGE_LABEL, depositPaid, scheduleStatus } from '@/lib/billing'
import { invoiceDisplayStatus, money } from '@/lib/format'
import type { Invoice } from '@/lib/types'
import { cn } from '@/lib/cn'

/** Deposit → progress → final billing against an approved estimate. */
export function ProgressBilling({ estimate, invoices, compact }: { estimate: Invoice; invoices: Invoice[]; compact?: boolean }) {
  const nav = useNavigate()
  const rows = scheduleStatus(estimate, invoices)
  if (!rows.length) return null
  const approved = estimate.status === 'accepted' || estimate.status === 'converted'
  const billed = rows.reduce((a, r) => a + r.billed, 0)
  const paid = rows.reduce((a, r) => a + r.paid, 0)
  const depOk = depositPaid(estimate, invoices)
  const hasDeposit = rows.some((r) => r.stage.stage === 'deposit' && r.stage.pct > 0)
  const bill = (stage: string, pct: number) => nav(`/invoices/new?from=${estimate.id}&stage=${stage}&pct=${pct}`)

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between mb-1">
        <h3 className="text-sm font-semibold">Progress billing{compact ? ` · ${estimate.number}` : ''}</h3>
        <span className="text-2xs text-ink-500 num">{money(billed)} of {money(estimate.total)} billed</span>
      </div>
      <div className="h-1.5 bg-ink-100 rounded-full overflow-hidden my-2 flex">
        <div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, (paid / Math.max(estimate.total, 0.01)) * 100)}%` }} />
        <div className="h-full bg-copper-300" style={{ width: `${Math.min(100, (Math.max(billed - paid, 0) / Math.max(estimate.total, 0.01)) * 100)}%` }} />
      </div>
      {!approved && <p className="text-2xs text-ink-500 mb-2">Bill these stages once the client approves the estimate.</p>}
      {approved && hasDeposit && !depOk && (
        <div className="flex gap-2 rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-2xs text-amber-800 mb-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />
          <span>Deposit not yet received. Work shouldn't begin until it's paid.</span>
        </div>
      )}
      {approved && hasDeposit && depOk && (
        <p className="flex items-center gap-1.5 text-2xs text-emerald-700 mb-2"><CheckCircle2 className="w-3.5 h-3.5" />Deposit received. Work can begin.</p>
      )}
      <div className="divide-y divide-ink-100">
        {rows.map((r) => (
          <div key={r.stage.stage} className="py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink-900">{STAGE_LABEL[r.stage.stage]} <span className="text-ink-500 font-normal">{r.stage.pct}%</span></p>
                <p className="text-2xs text-ink-500 truncate">{r.stage.label} · {money(r.amount)}</p>
              </div>
              {r.remainingPct > 0 ? (
                <Button size="xs" variant={approved ? 'primary' : 'secondary'} disabled={!approved} icon={<Plus className="w-3 h-3" />} onClick={() => bill(r.stage.stage, r.remainingPct)}>
                  Bill {r.remainingPct}%
                </Button>
              ) : (
                <span className="text-2xs font-semibold text-emerald-700">Billed</span>
              )}
            </div>
            {r.invoices.map((i) => (
              <button key={i.id} onClick={() => nav(`/invoices/${i.id}`)} className={cn('mt-1.5 w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs hover:bg-ink-50')}>
                <span className="font-medium text-ink-700">{i.number} <span className="text-ink-400 font-normal">{i.stage_pct}%</span></span>
                <span className="flex items-center gap-2"><span className="num text-ink-600">{money(i.total)}</span><StatusBadge status={invoiceDisplayStatus(i)} /></span>
              </button>
            ))}
          </div>
        ))}
      </div>
      {approved && <p className="text-2xs text-ink-400 mt-2">Progress can be billed in several invoices. Change the percentage on each invoice as work moves along.</p>}
    </Card>
  )
}

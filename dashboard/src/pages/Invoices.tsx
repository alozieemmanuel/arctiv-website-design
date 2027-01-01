import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Receipt, FileText } from 'lucide-react'
import { Button, Card, Empty, PageHeader, SearchInput, Tabs } from '@/components/ui'
import { StatusBadge } from '@/components/StatusBadge'
import { useTable } from '@/lib/store'
import { daysOverdue, fmtDate, invoiceDisplayStatus, money } from '@/lib/format'
import { cn } from '@/lib/cn'
import { OpenArctivFile } from '@/components/ArctivFile'

export function InvoiceList({ kind }: { kind: 'invoice' | 'estimate' }) {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { data, loading } = useTable('invoices')
  const { data: projects } = useTable('projects')
  const isEst = kind === 'estimate'
  const [tab, setTab] = useState(params.get('status') ?? 'all')
  const [q, setQ] = useState('')

  const all = useMemo(() => data.filter((i) => i.kind === kind), [data, kind])
  const match = (t: string) => (i: (typeof all)[number]) => {
    const s = invoiceDisplayStatus(i)
    if (t === 'all') return true
    if (t === 'open') return ['sent', 'viewed', 'partial', 'overdue'].includes(s)
    if (t === 'pending') return ['sent', 'viewed'].includes(s)
    return s === t
  }
  const rows = all.filter(match(tab)).filter((i) => !q || [i.number, i.bill_to?.name, i.bill_to?.email, i.po_number].some((v) => v?.toLowerCase().includes(q.toLowerCase())))
  const job = (id?: string | null) => projects.find((p) => p.id === id)

  const sum = (fn: (i: (typeof all)[number]) => boolean, field: 'balance' | 'total' = 'balance') => all.filter(fn).reduce((a, i) => a + i[field], 0)
  const summary = isEst
    ? [
        { label: 'Awaiting response', value: money(sum(match('pending'), 'total')), n: all.filter(match('pending')).length },
        { label: 'Approved', value: money(sum(match('accepted'), 'total')), n: all.filter(match('accepted')).length, tone: 'green' },
        { label: 'Drafts', value: money(sum(match('draft'), 'total')), n: all.filter(match('draft')).length },
      ]
    : [
        { label: 'Outstanding', value: money(sum(match('open'))), n: all.filter(match('open')).length },
        { label: 'Overdue', value: money(sum(match('overdue'))), n: all.filter(match('overdue')).length, tone: 'red' },
        { label: 'Paid (all time)', value: money(all.filter((i) => i.status !== 'void').reduce((a, i) => a + i.amount_paid, 0)), n: all.filter(match('paid')).length, tone: 'green' },
        { label: 'Drafts', value: money(sum(match('draft'), 'total')), n: all.filter(match('draft')).length },
      ]

  const tabs = isEst
    ? [{ value: 'all', label: 'All', count: all.length }, { value: 'draft', label: 'Draft' }, { value: 'pending', label: 'Pending' }, { value: 'accepted', label: 'Approved' }, { value: 'declined', label: 'Declined' }, { value: 'converted', label: 'Invoiced' }]
    : [{ value: 'all', label: 'All', count: all.length }, { value: 'draft', label: 'Draft' }, { value: 'open', label: 'Unpaid', count: all.filter(match('open')).length }, { value: 'overdue', label: 'Overdue' }, { value: 'paid', label: 'Paid' }, { value: 'void', label: 'Void' }]

  return (
    <>
      <PageHeader
        title={isEst ? 'Estimates' : 'Invoices'}
        subtitle={isEst ? 'Send quotes clients can approve and e-sign online.' : 'Create, send and get paid online. Clients pay by card or e-Transfer.'}
        actions={<>{isEst && <OpenArctivFile />}<Button variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => nav(isEst ? '/estimates/new' : '/invoices/new')}>{isEst ? 'New estimate' : 'New invoice'}</Button></>}
      />
      <div className={cn('grid gap-3 mb-4', isEst ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 lg:grid-cols-4')}>
        {summary.map((s) => (
          <Card key={s.label} className="px-4 py-3">
            <p className="text-xs text-ink-500">{s.label}</p>
            <p className={cn('text-[17px] font-bold num mt-0.5', s.tone === 'red' ? 'text-red-600' : s.tone === 'green' ? 'text-emerald-600' : 'text-ink-900')}>{s.value}</p>
            <p className="text-2xs text-ink-400">{s.n} {isEst ? 'estimate' : 'invoice'}{s.n === 1 ? '' : 's'}</p>
          </Card>
        ))}
      </div>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-ink-100">
          <Tabs value={tab} onChange={setTab} items={tabs} />
          <SearchInput value={q} onChange={setQ} placeholder="Number, client, PO…" className="w-full sm:w-64" />
        </div>
        {!loading && rows.length === 0 ? (
          <Empty icon={isEst ? <FileText className="w-5 h-5" /> : <Receipt className="w-5 h-5" />} title={`No ${isEst ? 'estimates' : 'invoices'} here`} action={<Button variant="primary" onClick={() => nav(isEst ? '/estimates/new' : '/invoices/new')}>Create one</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-cards w-full">
              <thead>
                <tr>
                  <th className="th">Number</th>
                  <th className="th">Client</th>
                  <th className="th hidden lg:table-cell">Job</th>
                  <th className="th">{isEst ? 'Date' : 'Issued'}</th>
                  <th className="th">{isEst ? 'Valid until' : 'Due'}</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Total</th>
                  {!isEst && <th className="th text-right">Balance</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((i) => {
                  const st = invoiceDisplayStatus(i)
                  return (
                    <tr key={i.id} className="tr-link" onClick={() => nav(`/invoices/${i.id}`)}>
                      <td className="td font-medium text-ink-900">{i.number}</td>
                      <td className="td"><div className="text-ink-800">{i.bill_to?.name || '—'}</div><div className="text-xs text-ink-400">{i.bill_to?.email}</div></td>
                      <td className="td hidden lg:table-cell text-ink-500 text-xs">{job(i.project_id)?.job_number ?? '—'}</td>
                      <td data-label={isEst ? 'Date' : 'Issued'} className="td text-ink-500 whitespace-nowrap">{fmtDate(i.issue_date)}</td>
                      <td data-label={isEst ? 'Valid until' : 'Due'} className={cn('td whitespace-nowrap', st === 'overdue' ? 'text-red-600 font-medium' : 'text-ink-500')}>
                        {fmtDate(i.due_date)}
                        {st === 'overdue' && <span className="block text-2xs">{daysOverdue(i)}d late</span>}
                      </td>
                      <td className="td"><StatusBadge status={st} /></td>
                      <td data-label={isEst ? undefined : 'Total'} className="td text-right num">{money(i.total)}</td>
                      {!isEst && <td className="td text-right num font-semibold text-ink-900">{money(i.balance)}</td>}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}

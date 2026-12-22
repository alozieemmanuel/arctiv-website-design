import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CreditCard, Download } from 'lucide-react'
import { Badge, Button, Card, Empty, PageHeader, SearchInput, Tabs } from '@/components/ui'
import { useTable } from '@/lib/store'
import { fmtDate, money, PAYMENT_METHODS } from '@/lib/format'

export function Payments() {
  const nav = useNavigate()
  const { data: payments, loading } = useTable('payments')
  const { data: invoices } = useTable('invoices')
  const [method, setMethod] = useState('all')
  const [q, setQ] = useState('')
  const inv = (id: string) => invoices.find((i) => i.id === id)
  const rows = useMemo(
    () => payments.filter((p) => (method === 'all' || p.method === method) && (!q || [inv(p.invoice_id)?.number, inv(p.invoice_id)?.bill_to?.name, p.reference].some((v) => v?.toLowerCase().includes(q.toLowerCase())))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [payments, method, q, invoices],
  )
  const total = rows.reduce((a, p) => a + Number(p.amount), 0)
  const byMethod = Object.keys(PAYMENT_METHODS).map((m) => ({ m, v: payments.filter((p) => p.method === m).reduce((a, p) => a + Number(p.amount), 0) })).filter((x) => x.v > 0)

  const exportCsv = () => {
    const lines = [['Date', 'Invoice', 'Client', 'Method', 'Reference', 'Amount'], ...rows.map((p) => [p.paid_at, inv(p.invoice_id)?.number ?? '', inv(p.invoice_id)?.bill_to?.name ?? '', PAYMENT_METHODS[p.method], p.reference ?? '', String(p.amount)])]
    const csv = lines.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `arctiv-payments-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  return (
    <>
      <PageHeader title="Payments" subtitle="Card, e-Transfer, cheque and insurer payments in one ledger." actions={<Button icon={<Download className="w-3.5 h-3.5" />} onClick={exportCsv}>Export CSV</Button>} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Card className="px-4 py-3"><p className="text-xs text-ink-500">Total received</p><p className="text-[17px] font-bold num mt-0.5 text-emerald-600">{money(payments.reduce((a, p) => a + Number(p.amount), 0))}</p><p className="text-2xs text-ink-400">{payments.length} payments</p></Card>
        {byMethod.slice(0, 3).map((x) => (
          <Card key={x.m} className="px-4 py-3"><p className="text-xs text-ink-500">{PAYMENT_METHODS[x.m]}</p><p className="text-[17px] font-bold num mt-0.5">{money(x.v)}</p></Card>
        ))}
      </div>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-ink-100">
          <Tabs value={method} onChange={setMethod} items={[{ value: 'all', label: 'All' }, { value: 'card', label: 'Card' }, { value: 'etransfer', label: 'e-Transfer' }, { value: 'cheque', label: 'Cheque' }, { value: 'insurer', label: 'Insurer' }, { value: 'bank_transfer', label: 'EFT' }]} />
          <SearchInput value={q} onChange={setQ} placeholder="Invoice, client, reference…" className="w-full sm:w-64" />
        </div>
        {!loading && rows.length === 0 ? (
          <Empty icon={<CreditCard className="w-5 h-5" />} title="No payments yet" description="Online card payments are recorded automatically. Record e-Transfers and cheques from an invoice." />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-cards w-full">
              <thead><tr><th className="th">Date</th><th className="th">Invoice</th><th className="th">Client</th><th className="th">Method</th><th className="th hidden md:table-cell">Reference</th><th className="th text-right">Amount</th></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const i = inv(p.invoice_id)
                  return (
                    <tr key={p.id} className="tr-link" onClick={() => nav(`/invoices/${p.invoice_id}`)}>
                      <td className="td text-ink-600 whitespace-nowrap">{fmtDate(p.paid_at)}</td>
                      <td className="td font-medium">{i?.number ?? '—'}</td>
                      <td className="td text-ink-700">{i?.bill_to?.name}</td>
                      <td className="td"><Badge tone={p.method === 'card' ? 'violet' : p.method === 'etransfer' ? 'blue' : p.method === 'insurer' ? 'navy' : 'gray'}>{PAYMENT_METHODS[p.method]}</Badge></td>
                      <td className="td hidden md:table-cell text-ink-500 text-xs">{p.reference}</td>
                      <td className="td text-right num font-semibold text-emerald-700">{money(p.amount)}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot><tr><td colSpan={5} className="td text-right text-xs text-ink-500 border-0">Total shown</td><td className="td text-right num font-bold border-0">{money(total)}</td></tr></tfoot>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}

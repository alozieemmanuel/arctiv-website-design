import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardHeader, PageHeader, Tabs } from '@/components/ui'
import { JobFileAudit } from '@/components/JobFileCheck'
import { useCompany, useTable } from '@/lib/store'
import { projectCosting } from '@/lib/field'
import { JOB_TYPES, jobTypeLabel, preTax } from '@/lib/billing'
import { compactMoney, money } from '@/lib/format'
import { cn } from '@/lib/cn'

type Period = '90' | 'year' | 'all'
const DAY = 86400000

/** One horizontal bar, single hue; the value text stays in ink. */
function Bar({ value, max, tone = 'bg-navy-700', title }: { value: number; max: number; tone?: string; title?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0
  return (
    <div className="h-2.5 bg-ink-100 rounded-full overflow-hidden" title={title}>
      <div className={cn('h-full rounded-full', tone)} style={{ width: `${pct}%`, minWidth: value > 0 ? 4 : 0 }} />
    </div>
  )
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-ink-500">{label}</p>
      <p className="text-xl font-bold num mt-1 text-ink-900">{value}</p>
      {sub && <p className="text-2xs text-ink-400 mt-0.5">{sub}</p>}
    </Card>
  )
}

export function Reports() {
  const { company } = useCompany()
  const { data: projects } = useTable('projects')
  const { data: invoices } = useTable('invoices')
  const { data: expenses } = useTable('expenses')
  const { data: visits } = useTable('visits')
  const { data: entries } = useTable('time_entries')
  const { data: crew } = useTable('crew')
  const [period, setPeriod] = useState<Period>('year')

  const from = period === '90' ? Date.now() - 90 * DAY : period === 'year' ? new Date(new Date().getFullYear(), 0, 1).getTime() : 0
  const inPeriod = (iso?: string | null) => !!iso && new Date(iso).getTime() >= from
  const jobs = projects.filter((p) => inPeriod(p.created_at))
  const real = invoices.filter((i) => i.kind === 'invoice' && !['void', 'draft'].includes(i.status))
  const cost = (id: string) => projectCosting(id, invoices, expenses, visits, company, { entries, crew })

  // Work in progress: active jobs, what's billed and what's still open on them
  const active = projects.filter((p) => p.status === 'active')
  const wipBilled = real.filter((i) => active.some((p) => p.id === i.project_id)).reduce((a, i) => a + preTax(i), 0)
  const contract = active.reduce((a, p) => a + Number(p.contract_value || 0), 0)

  // Days from completion to first invoice
  const lags = projects
    .filter((p) => p.completion_date && inPeriod(p.completion_date))
    .map((p) => {
      const first = real.filter((i) => i.project_id === p.id && i.billing_stage !== 'deposit').map((i) => i.issue_date).sort().pop()
      return first ? Math.max(0, Math.round((new Date(first).getTime() - new Date(p.completion_date!).getTime()) / DAY)) : null
    })
    .filter((x): x is number => x !== null)
  const avgLag = lags.length ? Math.round(lags.reduce((a, b) => a + b, 0) / lags.length) : null

  // Estimate win rate
  const est = invoices.filter((i) => i.kind === 'estimate' && i.status !== 'draft' && i.status !== 'void' && inPeriod(i.issue_date))
  const won = est.filter((i) => ['accepted', 'converted'].includes(i.status))
  const decided = est.filter((i) => ['accepted', 'converted', 'declined'].includes(i.status))
  const winRate = decided.length ? Math.round((won.length / decided.length) * 100) : null

  // AR aging (all open invoices, not period-bound)
  const open = real.filter((i) => i.balance > 0)
  const aging = [
    { label: 'Not due yet', test: (d: number) => d <= 0 },
    { label: '1–30 days late', test: (d: number) => d > 0 && d <= 30 },
    { label: '31–60 days late', test: (d: number) => d > 30 && d <= 60 },
    { label: '61–90 days late', test: (d: number) => d > 60 && d <= 90 },
    { label: 'Over 90 days', test: (d: number) => d > 90 },
  ].map((b) => {
    const list = open.filter((i) => b.test(i.due_date ? Math.floor((Date.now() - new Date(i.due_date).getTime()) / DAY) : 0))
    return { ...b, count: list.length, amount: list.reduce((a, i) => a + i.balance, 0) }
  })
  const agingMax = Math.max(...aging.map((b) => b.amount))
  const arTotal = open.reduce((a, i) => a + i.balance, 0)

  // Revenue and profit by type of work
  const byType = [...JOB_TYPES.map((j) => j.value), null].map((t) => {
    const list = jobs.filter((p) => (p.job_type ?? null) === t)
    const c = list.map((p) => cost(p.id))
    const revenue = c.reduce((a, x) => a + x.revenue, 0)
    const costs = c.reduce((a, x) => a + x.costs, 0)
    return { label: t ? jobTypeLabel(t) : 'Not set', jobs: list.length, revenue, costs, profit: revenue - costs }
  }).filter((r) => r.jobs > 0)
  const typeMax = Math.max(1, ...byType.map((r) => r.revenue))

  // Referral sources
  const srcMap = new Map<string, { jobs: number; won: number; revenue: number }>()
  for (const p of jobs) {
    const k = p.referral_source || 'Not recorded'
    const s = srcMap.get(k) ?? { jobs: 0, won: 0, revenue: 0 }
    s.jobs++
    if (p.status !== 'lead') s.won++
    s.revenue += cost(p.id).revenue
    srcMap.set(k, s)
  }
  const sources = [...srcMap.entries()].map(([label, s]) => ({ label, ...s })).sort((a, b) => b.revenue - a.revenue || b.jobs - a.jobs)
  const srcMax = Math.max(1, ...sources.map((s) => s.revenue))

  return (
    <>
      <PageHeader title="Reports" subtitle="How the business is doing, from the numbers already in the Hub." actions={<Tabs value={period} onChange={setPeriod} items={[{ value: '90', label: 'Last 90 days' }, { value: 'year', label: 'This year' }, { value: 'all', label: 'All time' }]} />} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Tile label="Work in progress" value={`${active.length} job${active.length === 1 ? '' : 's'}`} sub={contract ? `${compactMoney(wipBilled)} billed of ${compactMoney(contract)} contracted` : `${compactMoney(wipBilled)} billed so far`} />
        <Tile label="Owed to you" value={money(arTotal)} sub={`${open.length} open invoice${open.length === 1 ? '' : 's'}`} />
        <Tile label="Completion to invoice" value={avgLag === null ? '—' : `${avgLag} day${avgLag === 1 ? '' : 's'}`} sub={lags.length ? `Average over ${lags.length} completed job${lags.length === 1 ? '' : 's'}` : 'No completed jobs in this period'} />
        <Tile label="Estimate win rate" value={winRate === null ? '—' : `${winRate}%`} sub={decided.length ? `${won.length} won of ${decided.length} decided` : 'No decided estimates yet'} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4 mb-4">
        <Card>
          <CardHeader title="Money owed, by age" subtitle="All open invoices. Chase the bottom rows first." />
          <div className="px-4 pb-4 space-y-3">
            {aging.map((b, i) => (
              <div key={b.label}>
                <div className="flex justify-between text-sm mb-1"><span className="text-ink-700">{b.label} <span className="text-xs text-ink-400">({b.count})</span></span><span className="num font-semibold">{money(b.amount)}</span></div>
                <Bar value={b.amount} max={agingMax} tone={i >= 3 ? 'bg-red-600' : i >= 1 ? 'bg-copper-500' : 'bg-navy-700'} title={`${b.label}: ${money(b.amount)}`} />
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Where jobs come from" subtitle="Revenue billed by referral source, for jobs opened in this period" />
          {sources.length === 0 ? <p className="px-4 pb-4 text-sm text-ink-500">No jobs in this period.</p> : (
            <div className="px-4 pb-4 space-y-3">
              {sources.map((s) => (
                <div key={s.label}>
                  <div className="flex justify-between text-sm mb-1"><span className={cn('text-ink-700', s.label === 'Not recorded' && 'text-ink-400 italic')}>{s.label} <span className="text-xs text-ink-400 not-italic">{s.jobs} job{s.jobs === 1 ? '' : 's'}</span></span><span className="num font-semibold">{money(s.revenue)}</span></div>
                  <Bar value={s.revenue} max={srcMax} title={`${s.label}: ${money(s.revenue)} from ${s.jobs} jobs`} />
                </div>
              ))}
              <p className="text-2xs text-ink-400">Set the source on each project (Edit → Where the job came from).</p>
            </div>
          )}
        </Card>
      </div>

      <Card className="mb-4">
        <CardHeader title="Profit by type of work" subtitle="Revenue before HST, less expenses and crew time, for jobs opened in this period" />
        {byType.length === 0 ? <p className="px-4 pb-4 text-sm text-ink-500">No jobs in this period.</p> : (
          <div className="overflow-x-auto">
            <table className="table-cards w-full min-w-[640px]">
              <thead><tr><th className="th">Type of work</th><th className="th text-right">Jobs</th><th className="th w-[30%]">Revenue</th><th className="th text-right">Costs</th><th className="th text-right">Profit</th><th className="th text-right">Margin</th></tr></thead>
              <tbody>
                {byType.map((r) => (
                  <tr key={r.label}>
                    <td className="td font-medium">{r.label}</td>
                    <td className="td text-right num">{r.jobs}</td>
                    <td className="td"><div className="flex items-center gap-2"><div className="flex-1"><Bar value={r.revenue} max={typeMax} /></div><span className="num text-sm w-24 text-right">{money(r.revenue)}</span></div></td>
                    <td className="td text-right num text-ink-600">{money(r.costs)}</td>
                    <td className={cn('td text-right num font-semibold', r.profit < 0 && 'text-red-600')}>{money(r.profit)}</td>
                    <td className="td text-right num">{r.revenue > 0 ? `${Math.round((r.profit / r.revenue) * 100)}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card id="audit">
        <CardHeader title="Job file check" subtitle="Missing paperwork, photos and billing across all open jobs. Checked by rules, so it's always on." action={<Link to="/settings?tab=automations" className="text-xs font-semibold text-copper-600 hover:underline">Daily email digest →</Link>} />
        <JobFileAudit />
      </Card>
    </>
  )
}

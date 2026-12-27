import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { format, startOfMonth, subMonths } from 'date-fns'
import { AlertTriangle, ArrowUpRight, Inbox, Wallet, TrendingUp, ClipboardSignature, Receipt, FileText, ChevronRight, Table2, BarChart3 } from 'lucide-react'
import { Card, CardHeader, Avatar, Empty } from '@/components/ui'
import { TodaySchedule } from './Schedule'
import { JobFileAudit } from '@/components/JobFileCheck'
import { StatusBadge, UrgencyBadge } from '@/components/StatusBadge'
import { useTable } from '@/lib/store'
import { useAuth } from '@/lib/auth'
import { ago, compactMoney, daysOverdue, fmtDate, invoiceDisplayStatus, money, DOC_LABEL } from '@/lib/format'
import { cn } from '@/lib/cn'

const C_INVOICED = '#2563a8'
const C_COLLECTED = '#C77B30'

export function Overview() {
  const nav = useNavigate()
  const { staff } = useAuth()
  const { data: invoices } = useTable('invoices')
  const { data: payments } = useTable('payments')
  const { data: inquiries } = useTable('inquiries')
  const { data: documents } = useTable('documents')
  const { data: projects } = useTable('projects')
  const { data: activity } = useTable('activity')
  const [chartView, setChartView] = useState<'chart' | 'table'>('chart')

  const s = useMemo(() => {
    const inv = invoices.filter((i) => i.kind === 'invoice' && i.status !== 'void' && i.status !== 'draft')
    const open = inv.filter((i) => i.balance > 0)
    const overdue = open.filter((i) => daysOverdue(i) > 0)
    const monthStart = startOfMonth(new Date())
    const lastStart = subMonths(monthStart, 1)
    const thisMonth = payments.filter((p) => new Date(p.paid_at) >= monthStart).reduce((a, p) => a + Number(p.amount), 0)
    const lastMonth = payments.filter((p) => new Date(p.paid_at) >= lastStart && new Date(p.paid_at) < monthStart).reduce((a, p) => a + Number(p.amount), 0)
    const months = Array.from({ length: 6 }, (_, k) => {
      const start = subMonths(monthStart, 5 - k)
      const end = subMonths(monthStart, 4 - k)
      return {
        month: format(start, 'MMM'),
        Invoiced: inv.filter((i) => new Date(i.issue_date) >= start && new Date(i.issue_date) < end).reduce((a, i) => a + i.total, 0),
        Collected: payments.filter((p) => new Date(p.paid_at) >= start && new Date(p.paid_at) < end).reduce((a, p) => a + Number(p.amount), 0),
      }
    })
    const aging = [
      { label: 'Current', v: open.filter((i) => daysOverdue(i) <= 0).reduce((a, i) => a + i.balance, 0), c: '#ECC89D' },
      { label: '1–30 days', v: open.filter((i) => daysOverdue(i) > 0 && daysOverdue(i) <= 30).reduce((a, i) => a + i.balance, 0), c: '#D4914D' },
      { label: '31–60 days', v: open.filter((i) => daysOverdue(i) > 30 && daysOverdue(i) <= 60).reduce((a, i) => a + i.balance, 0), c: '#B06A27' },
      { label: '60+ days', v: open.filter((i) => daysOverdue(i) > 60).reduce((a, i) => a + i.balance, 0), c: '#7A4519' },
    ]
    const ytd = payments.filter((p) => new Date(p.paid_at).getFullYear() === new Date().getFullYear()).reduce((a, p) => a + Number(p.amount), 0)
    return {
      outstanding: open.reduce((a, i) => a + i.balance, 0),
      openCount: open.length,
      overdue: overdue.reduce((a, i) => a + i.balance, 0),
      overdueList: overdue.sort((a, b) => daysOverdue(b) - daysOverdue(a)),
      thisMonth,
      delta: lastMonth > 0 ? ((thisMonth - lastMonth) / lastMonth) * 100 : null,
      months,
      aging,
      ytd,
      newInq: inquiries.filter((i) => i.status === 'new'),
      emergencies: inquiries.filter((i) => ['new', 'viewed'].includes(i.status) && /emerg/i.test(i.urgency ?? '')).length,
      awaitingSig: documents.filter((d) => ['sent', 'viewed'].includes(d.status)),
      pendingEst: invoices.filter((i) => i.kind === 'estimate' && ['sent', 'viewed'].includes(i.status)),
      activeJobs: projects.filter((p) => p.status === 'active').length,
    }
  }, [invoices, payments, inquiries, documents, projects])

  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const agingTotal = s.aging.reduce((a, b) => a + b.v, 0)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-copper-600">{format(new Date(), 'EEEE, MMMM d')}</p>
          <h1 className="h-display text-[21px] font-bold text-ink-900 mt-0.5">
            {greet}, {(staff?.full_name || 'there').split(' ')[0]}
          </h1>
          <p className="text-sm text-ink-500 mt-0.5">
            {s.activeJobs} active job{s.activeJobs === 1 ? '' : 's'} · {money(s.ytd, { cents: false })} collected this year
          </p>
        </div>
        {s.emergencies > 0 && (
          <Link to="/inquiries" className="flex items-center gap-2 h-9 px-3 rounded-lg bg-red-50 ring-1 ring-red-200 text-sm text-red-700 font-medium hover:bg-red-100 transition">
            <span className="relative flex w-2 h-2"><span className="absolute inline-flex w-full h-full rounded-full bg-red-500 opacity-60 animate-ping" /><span className="relative inline-flex w-2 h-2 rounded-full bg-red-500" /></span>
            {s.emergencies} emergency inquir{s.emergencies === 1 ? 'y' : 'ies'} waiting
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <Stat icon={<Wallet className="w-4 h-4" />} label="Outstanding" value={money(s.outstanding)} sub={`${s.openCount} open invoice${s.openCount === 1 ? '' : 's'}`} to="/invoices?status=open" />
        <Stat icon={<AlertTriangle className="w-4 h-4" />} label="Overdue" value={money(s.overdue)} sub={`${s.overdueList.length} invoice${s.overdueList.length === 1 ? '' : 's'} past due`} tone={s.overdue > 0 ? 'red' : undefined} to="/invoices?status=overdue" />
        <Stat
          icon={<TrendingUp className="w-4 h-4" />}
          label="Collected this month"
          value={money(s.thisMonth)}
          sub={s.delta === null ? 'No payments last month' : <span className={s.delta >= 0 ? 'text-emerald-600' : 'text-red-600'}>{s.delta >= 0 ? '▲' : '▼'} {Math.abs(s.delta).toFixed(0)}% vs last month</span>}
          to="/payments"
        />
        <Stat icon={<Inbox className="w-4 h-4" />} label="New inquiries" value={String(s.newInq.length)} sub={s.emergencies ? `${s.emergencies} emergency` : 'From arctiv.ca'} to="/inquiries" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <TodaySchedule />
        <Card>
          <CardHeader title="Job file check" subtitle="Jobs missing paperwork, photos or billing" action={<Link to="/reports#audit" className="text-xs font-medium text-copper-600 hover:text-copper-700 flex items-center gap-0.5">All jobs<ArrowUpRight className="w-3 h-3" /></Link>} />
          <JobFileAudit limit={4} />
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Revenue chart */}
        <Card className="xl:col-span-2">
          <CardHeader
            title="Invoiced vs collected"
            subtitle="Last 6 months, CAD"
            action={
              <div className="flex items-center gap-3">
                <div className="hidden sm:flex items-center gap-3 text-xs text-ink-600">
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: C_INVOICED }} />Invoiced</span>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-[3px]" style={{ background: C_COLLECTED }} />Collected</span>
                </div>
                <div className="flex rounded-md ring-1 ring-ink-200 overflow-hidden">
                  <button aria-label="Chart view" onClick={() => setChartView('chart')} className={cn('w-7 h-6 flex items-center justify-center', chartView === 'chart' ? 'bg-ink-100 text-ink-900' : 'text-ink-400')}><BarChart3 className="w-3.5 h-3.5" /></button>
                  <button aria-label="Table view" onClick={() => setChartView('table')} className={cn('w-7 h-6 flex items-center justify-center', chartView === 'table' ? 'bg-ink-100 text-ink-900' : 'text-ink-400')}><Table2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            }
          />
          <div className="px-2 pb-3 h-[250px]">
            {chartView === 'chart' ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={s.months} barGap={2} barCategoryGap="28%" margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#EBEFF4" />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tickLine={false} axisLine={false} width={48} tick={{ fontSize: 11, fill: '#94A3B8' }} tickFormatter={(v) => compactMoney(v)} />
                  <Tooltip cursor={{ fill: 'rgba(11,31,58,0.04)' }} content={<ChartTip />} />
                  <Bar dataKey="Invoiced" fill={C_INVOICED} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="Collected" fill={C_COLLECTED} radius={[4, 4, 0, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <table className="w-full mx-2">
                <thead><tr><th className="th">Month</th><th className="th text-right">Invoiced</th><th className="th text-right">Collected</th></tr></thead>
                <tbody>{s.months.map((m) => <tr key={m.month}><td className="td">{m.month}</td><td className="td text-right num">{money(m.Invoiced)}</td><td className="td text-right num">{money(m.Collected)}</td></tr>)}</tbody>
              </table>
            )}
          </div>
        </Card>

        {/* Aging */}
        <Card>
          <CardHeader title="Receivables aging" subtitle={`${money(agingTotal)} open`} />
          <div className="px-4 pb-4">
            <div className="flex h-2.5 rounded-full overflow-hidden bg-ink-100 gap-[2px]">
              {s.aging.filter((a) => a.v > 0).map((a) => (
                <div key={a.label} title={`${a.label}: ${money(a.v)}`} style={{ width: `${(a.v / (agingTotal || 1)) * 100}%`, background: a.c }} />
              ))}
            </div>
            <div className="mt-3 space-y-1">
              {s.aging.map((a) => (
                <div key={a.label} className="flex items-center justify-between py-1">
                  <span className="flex items-center gap-2 text-sm text-ink-700"><span className="w-2 h-2 rounded-full" style={{ background: a.c }} />{a.label}</span>
                  <span className="text-sm num font-medium text-ink-900">{money(a.v)}</span>
                </div>
              ))}
            </div>
            <div className="h-px bg-ink-100 my-3" />
            <p className="text-2xs font-semibold uppercase tracking-wider text-ink-400 mb-1.5">Most overdue</p>
            {s.overdueList.length === 0 && <p className="text-xs text-ink-400 py-2">Nothing overdue. Nice work.</p>}
            {s.overdueList.slice(0, 3).map((i) => (
              <button key={i.id} onClick={() => nav(`/invoices/${i.id}`)} className="w-full flex items-center justify-between py-1.5 px-1.5 -mx-1.5 rounded-md hover:bg-ink-50 text-left">
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink-900 truncate">{i.bill_to?.name}</span>
                  <span className="block text-2xs text-ink-500">{i.number} · {daysOverdue(i)} days late</span>
                </span>
                <span className="text-sm num font-semibold text-red-600">{money(i.balance)}</span>
              </button>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Inquiries */}
        <Card>
          <CardHeader title="Latest inquiries" subtitle="From the website contact form" action={<Link to="/inquiries" className="text-xs font-medium text-copper-600 hover:text-copper-700 flex items-center gap-0.5">View all<ArrowUpRight className="w-3 h-3" /></Link>} />
          <div className="px-2 pb-2">
            {inquiries.every((q) => q.status === 'spam') && <Empty title="No inquiries yet" description="Website form submissions appear here instantly." />}
            {inquiries.filter((q) => q.status !== 'spam').slice(0, 5).map((q) => (
              <button key={q.id} onClick={() => nav(`/inquiries?open=${q.id}`)} className="w-full flex items-start gap-2.5 px-2 py-2 rounded-lg hover:bg-ink-50 text-left">
                <Avatar name={q.name} />
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span className="text-sm font-medium text-ink-900 truncate">{q.name}</span>
                    {q.status === 'new' && <span className="w-1.5 h-1.5 rounded-full bg-copper-500 shrink-0" />}
                  </span>
                  <span className="block text-xs text-ink-500 truncate">{q.service} · {q.message}</span>
                </span>
                <span className="flex flex-col items-end gap-1 shrink-0">
                  <UrgencyBadge urgency={q.urgency} />
                  <span className="text-2xs text-ink-400">{ago(q.created_at)}</span>
                </span>
              </button>
            ))}
          </div>
        </Card>

        {/* Awaiting action */}
        <Card>
          <CardHeader title="Awaiting client action" subtitle="Signatures and estimate approvals" />
          <div className="px-2 pb-2">
            {s.awaitingSig.length + s.pendingEst.length === 0 && <Empty title="Nothing pending" description="Sent documents waiting on clients show up here." />}
            {s.awaitingSig.slice(0, 4).map((d) => (
              <button key={d.id} onClick={() => nav(`/${d.kind === 'certificate' ? 'certificates' : 'authorizations'}/${d.id}`)} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-ink-50 text-left">
                <span className="w-7 h-7 rounded-lg bg-navy-50 text-navy-800 flex items-center justify-center shrink-0"><ClipboardSignature className="w-3.5 h-3.5" /></span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium text-ink-900 truncate">{d.data.corporation_name || d.data.owner_names || d.number}</span>
                  <span className="block text-xs text-ink-500 truncate">{DOC_LABEL[d.kind]} · {d.number}</span>
                </span>
                <StatusBadge status={d.status} />
              </button>
            ))}
            {s.pendingEst.slice(0, 3).map((e) => (
              <button key={e.id} onClick={() => nav(`/invoices/${e.id}`)} className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-ink-50 text-left">
                <span className="w-7 h-7 rounded-lg bg-copper-50 text-copper-700 flex items-center justify-center shrink-0"><FileText className="w-3.5 h-3.5" /></span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium text-ink-900 truncate">{e.bill_to?.name}</span>
                  <span className="block text-xs text-ink-500 truncate">Estimate {e.number} · {money(e.total)}</span>
                </span>
                <StatusBadge status={e.status} />
              </button>
            ))}
          </div>
        </Card>

        {/* Activity */}
        <Card>
          <CardHeader title="Recent activity" />
          <div className="px-4 pb-3">
            {activity.length === 0 && <Empty title="No activity yet" />}
            <ol className="relative">
              {activity.slice(0, 7).map((a, idx, arr) => (
                <li key={a.id} className="relative pl-6 pb-3">
                  {idx < arr.length - 1 && <span className="absolute left-[7px] top-4 bottom-0 w-px bg-ink-150" />}
                  <span className={cn('absolute left-0 top-1 w-[15px] h-[15px] rounded-full border-2 border-white ring-1', a.action === 'paid' ? 'bg-emerald-500 ring-emerald-200' : a.action === 'signed' || a.action === 'accepted' ? 'bg-copper-500 ring-copper-200' : a.entity_type === 'inquiry' ? 'bg-navy-700 ring-navy-100' : 'bg-ink-300 ring-ink-200')} />
                  <p className="text-xs text-ink-800 leading-snug">{a.message}</p>
                  <p className="text-2xs text-ink-400 mt-0.5">{ago(a.created_at)}</p>
                </li>
              ))}
            </ol>
          </div>
        </Card>
      </div>

      {/* Recent invoices */}
      <Card>
        <CardHeader title="Recent invoices" action={<Link to="/invoices" className="text-xs font-medium text-copper-600 hover:text-copper-700 flex items-center gap-0.5">View all<ArrowUpRight className="w-3 h-3" /></Link>} />
        <div className="overflow-x-auto">
          <table className="table-cards w-full">
            <thead>
              <tr><th className="th">Number</th><th className="th">Client</th><th className="th">Issued</th><th className="th">Due</th><th className="th">Status</th><th className="th text-right">Total</th><th className="th text-right">Balance</th></tr>
            </thead>
            <tbody>
              {invoices.filter((i) => i.kind === 'invoice').slice(0, 6).map((i) => (
                <tr key={i.id} className="tr-link" onClick={() => nav(`/invoices/${i.id}`)}>
                  <td className="td font-medium text-ink-900"><span className="inline-flex items-center gap-2"><Receipt className="w-3.5 h-3.5 text-ink-400" />{i.number}</span></td>
                  <td className="td text-ink-700">{i.bill_to?.name}</td>
                  <td className="td text-ink-500">{fmtDate(i.issue_date)}</td>
                  <td className="td text-ink-500">{fmtDate(i.due_date)}</td>
                  <td className="td"><StatusBadge status={invoiceDisplayStatus(i)} /></td>
                  <td className="td text-right num">{money(i.total)}</td>
                  <td className="td text-right num font-semibold text-ink-900">{money(i.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

function Stat({ icon, label, value, sub, tone, to }: { icon: React.ReactNode; label: string; value: string; sub?: React.ReactNode; tone?: 'red'; to: string }) {
  return (
    <Link to={to} className="card p-4 hover:shadow-pop hover:border-ink-200 transition group">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-ink-500">{label}</span>
        <span className={cn('w-7 h-7 rounded-lg flex items-center justify-center', tone === 'red' ? 'bg-red-50 text-red-500' : 'bg-copper-50 text-copper-600')}>{icon}</span>
      </div>
      <div className={cn('h-display text-[22px] font-bold num mt-1.5 tracking-tight', tone === 'red' ? 'text-red-600' : 'text-ink-900')}>{value}</div>
      <div className="text-xs text-ink-500 mt-0.5 flex items-center gap-1">{sub}</div>
    </Link>
  )
}

function ChartTip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-white rounded-lg shadow-pop border border-ink-150 px-3 py-2 text-xs">
      <p className="font-semibold text-ink-900 mb-1">{label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-ink-600">
          <span className="w-2 h-2 rounded-[2px]" style={{ background: p.color }} />
          {p.name}
          <span className="ml-auto pl-4 num font-semibold text-ink-900">{money(p.value)}</span>
        </p>
      ))}
    </div>
  )
}


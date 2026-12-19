import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight } from 'lucide-react'
import { Badge, Card } from './ui'
import { useTable } from '@/lib/store'
import { SEVERITY, auditAll, auditProject, type AuditData } from '@/lib/audit'
import type { Project } from '@/lib/types'

export function useAuditData(): AuditData {
  const { data: clients } = useTable('clients')
  const { data: documents } = useTable('documents')
  const { data: photos } = useTable('job_photos')
  const { data: invoices } = useTable('invoices')
  const { data: equipment } = useTable('equipment')
  return { clients, documents, photos, invoices, equipment }
}

/** Job file check on the project page */
export function JobFileCheck({ project }: { project: Project }) {
  const data = useAuditData()
  const [open, setOpen] = useState(false)
  const findings = auditProject(project, data).sort((a, b) => SEVERITY[a.severity].rank - SEVERITY[b.severity].rank)
  if (project.status === 'lead') return null
  if (!findings.length)
    return (
      <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-2.5 text-sm text-emerald-800">
        <CheckCircle2 className="w-4 h-4" /> Job file check: everything is in order.
      </div>
    )
  const high = findings.filter((f) => f.severity === 'high').length
  return (
    <Card className="mb-4 overflow-hidden">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center gap-2.5 px-4 py-3 text-left hover:bg-ink-50/60">
        <AlertTriangle className={high ? 'w-4 h-4 text-red-600' : 'w-4 h-4 text-amber-600'} />
        <span className="text-sm font-semibold text-ink-900">Job file check</span>
        <span className="text-sm text-ink-600">{findings.length} thing{findings.length === 1 ? '' : 's'} to fix{high ? `, ${high} urgent` : ''}</span>
        <span className="ml-auto hidden sm:flex gap-1.5 text-xs text-ink-500 truncate">{!open && findings.slice(0, 2).map((f) => f.title).join(' · ')}</span>
        {open ? <ChevronDown className="w-4 h-4 text-ink-400" /> : <ChevronRight className="w-4 h-4 text-ink-400" />}
      </button>
      {open && (
        <ul className="divide-y divide-ink-100 border-t border-ink-100">
          {findings.map((f) => (
            <li key={f.rule} className="flex items-center gap-3 px-4 py-2.5">
              <Badge tone={SEVERITY[f.severity].tone}>{SEVERITY[f.severity].label}</Badge>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink-900">{f.title}</p>
                <p className="text-xs text-ink-500 truncate">{f.detail}</p>
              </div>
              {f.fix && <Link to={f.fix.to} className="text-xs font-semibold text-copper-600 hover:underline whitespace-nowrap">{f.fix.label} →</Link>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/** Company-wide list, used on Reports and the overview */
export function JobFileAudit({ limit }: { limit?: number }) {
  const data = useAuditData()
  const { data: projects } = useTable('projects')
  const rows = auditAll(projects, data)
  const shown = limit ? rows.slice(0, limit) : rows
  if (!rows.length) return <p className="px-4 pb-4 text-sm text-ink-500">Every job file is complete.</p>
  return (
    <ul className="divide-y divide-ink-100 border-t border-ink-100">
      {shown.map(({ project: p, findings }) => (
        <li key={p.id} className="px-4 py-2.5">
          <Link to={`/projects/${p.id}`} className="flex items-center gap-2 group">
            <span className="font-mono text-xs text-ink-500">{p.job_number}</span>
            <span className="text-sm font-medium text-ink-900 group-hover:text-copper-600 truncate">{p.name}</span>
            <span className="ml-auto flex gap-1">
              {(['high', 'medium', 'low'] as const).map((s) => {
                const n = findings.filter((f) => f.severity === s).length
                return n ? <Badge key={s} tone={SEVERITY[s].tone}>{n} {SEVERITY[s].label.toLowerCase()}</Badge> : null
              })}
            </span>
          </Link>
          <p className="text-xs text-ink-500 mt-0.5 truncate">{findings.map((f) => f.title).join(' · ')}</p>
        </li>
      ))}
      {limit && rows.length > limit && <li className="px-4 py-2 text-xs"><Link to="/reports#audit" className="text-copper-600 font-semibold hover:underline">See all {rows.length} jobs →</Link></li>}
    </ul>
  )
}

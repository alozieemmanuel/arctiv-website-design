// The .arctiv file: a sealed copy of an estimate that only Arctiv's hub can open.
// The server encrypts it with a key it alone holds, so it can't be read, edited or faked elsewhere.
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { FileLock2, FolderOpen, ShieldCheck } from 'lucide-react'
import { Button, Modal } from '@/components/ui'
import { db, logActivity } from '@/lib/db'
import { invalidate, useTable } from '@/lib/store'
import { saveBlob } from '@/lib/estimateFile'
import { fmtDate, money } from '@/lib/format'
import type { Invoice } from '@/lib/types'

export function ArctivFileButton({ inv }: { inv: Invoice }) {
  const [busy, setBusy] = useState(false)
  const download = async () => {
    setBusy(true)
    try {
      const text = await db.rpc<string>('export_arctiv_file', { p_id: inv.id })
      saveBlob(new Blob([text], { type: 'application/octet-stream' }), `${inv.number} ${inv.bill_to?.name ?? ''}.arctiv`.replace(' .', '.'))
      invalidate('activity')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return <Button loading={busy} icon={<FileLock2 className="w-3.5 h-3.5" />} onClick={download} title="A sealed copy only Arctiv's hub can open">Arctiv file</Button>
}

interface FileData {
  exported_at: string
  exported_by?: string | null
  company?: string
  fingerprint?: string | null
  estimate: Invoice
  client?: { id: string; name: string } | null
  project?: { id: string; name: string; job_number?: string | null } | null
}

const MESSAGES: Record<string, string> = {
  not_arctiv_file: "This isn't an Arctiv estimate file.",
  not_genuine: "This file was changed after Arctiv's hub made it, or it wasn't made by Arctiv's hub. It can't be opened.",
}

export function OpenArctivFile() {
  const nav = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const { data: invoices } = useTable('invoices')
  const { data: clients } = useTable('clients')
  const { data: projects } = useTable('projects')
  const [file, setFile] = useState<FileData | null>(null)
  const [busy, setBusy] = useState(false)

  const open = async (f?: File | null) => {
    if (!f) return
    setBusy(true)
    try {
      const data = await db.rpc<FileData>('read_arctiv_file', { p_data: await f.text() })
      setFile(data)
    } catch (e) {
      const m = (e as Error).message
      toast.error(Object.entries(MESSAGES).find(([k]) => m.includes(k))?.[1] ?? m)
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  const original = file ? invoices.find((i) => i.id === file.estimate.id) : undefined
  const revise = async () => {
    if (!file) return
    setBusy(true)
    try {
      const e = file.estimate
      const today = new Date().toISOString().slice(0, 10)
      const row = await db.insert('invoices', {
        kind: 'estimate', status: 'draft',
        client_id: clients.some((c) => c.id === e.client_id) ? e.client_id : null,
        project_id: projects.some((p) => p.id === e.project_id) ? e.project_id : null,
        bill_to: e.bill_to, items: e.items, issue_date: today, due_date: e.due_date && e.due_date > today ? e.due_date : null,
        discount_type: e.discount_type, discount_value: e.discount_value, tax_rate: e.tax_rate, holdback_pct: e.holdback_pct, deposit_pct: e.deposit_pct,
        overhead_pct: e.overhead_pct, profit_pct: e.profit_pct, notes: e.notes, terms: e.terms, po_number: e.po_number,
      } as Partial<Invoice>)
      await logActivity('estimate', row.id, 'created', `Estimate ${row.number} created from the Arctiv file of ${e.number} (exported ${fmtDate(file.exported_at)})`)
      invalidate('invoices', 'activity')
      toast.success(`Estimate ${row.number} created as a draft`)
      setFile(null)
      nav(`/invoices/${row.id}/edit`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const e = file?.estimate
  return (
    <>
      <input ref={input} type="file" accept=".arctiv" className="hidden" onChange={(ev) => open(ev.target.files?.[0])} />
      <Button loading={busy && !file} icon={<FolderOpen className="w-3.5 h-3.5" />} onClick={() => input.current?.click()}>Open Arctiv file</Button>
      <Modal open={!!file} onClose={() => setFile(null)} width="max-w-lg" title={e ? `${e.number} · ${e.bill_to?.name ?? ''}` : ''}
        footer={<>{original && <Button variant="ghost" className="mr-auto" onClick={() => { setFile(null); nav(`/invoices/${original.id}`) }}>Open the original</Button>}<Button variant="ghost" onClick={() => setFile(null)}>Close</Button><Button variant="primary" loading={busy} onClick={revise}>Create a new draft from it</Button></>}>
        {file && e && (
          <div className="space-y-3">
            <div className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-sm text-emerald-800">
              <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
              <div>Genuine. Made by {file.company ?? "Arctiv's hub"} on {fmtDate(file.exported_at)}{file.exported_by ? ` by ${file.exported_by}` : ''}, and unchanged since.{file.fingerprint ? <> Fingerprint <span className="font-mono">{file.fingerprint}</span>.</> : null}</div>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-ink-500">Total</dt><dd className="num font-semibold text-right">{money(e.total)}</dd>
              <dt className="text-ink-500">Lines</dt><dd className="num text-right">{e.items?.length ?? 0}</dd>
              <dt className="text-ink-500">Issued</dt><dd className="text-right">{fmtDate(e.issue_date)}</dd>
              {file.project && <><dt className="text-ink-500">Job</dt><dd className="text-right">{[file.project.job_number, file.project.name].filter(Boolean).join(' · ')}</dd></>}
              <dt className="text-ink-500">Status when saved</dt><dd className="text-right capitalize">{e.status}</dd>
            </dl>
            <div className="max-h-48 overflow-auto rounded-lg border border-ink-100">
              {(e.items ?? []).map((it) => (
                <div key={it.id} className="flex justify-between gap-3 px-3 py-1.5 text-xs border-b border-ink-50 last:border-0">
                  <span className="truncate">{it.code && <span className="font-mono font-semibold text-navy-900 mr-1.5">{it.code}</span>}{it.room ? `${it.room} · ` : ''}{it.description}</span>
                  <span className="num text-ink-600 shrink-0">{Number(it.qty).toLocaleString('en-CA')} {it.unit} × {money(it.rate)}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-ink-500">A new draft keeps every line, room and measurement, with a new estimate number. The original isn't changed.</p>
          </div>
        )}
      </Modal>
    </>
  )
}

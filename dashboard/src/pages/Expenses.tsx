import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Download, FileText, Paperclip, Plus, Receipt, Trash2, Wallet } from 'lucide-react'
import { AmountInput, Button, Card, ComboInput, Empty, Field, Input, Modal, PageHeader, SearchInput, Select, Textarea } from '@/components/ui'
import { Confirm } from '@/components/dialogs'
import { db, logActivity } from '@/lib/db'
import { invalidate, useTable } from '@/lib/store'
import { EXPENSE_CATEGORIES, PAID_WITH, downloadFile, expenseCategory, toCsv } from '@/lib/field'
import { isPdfPath, removeJobFile, uploadJobFile, useFileUrls } from '@/lib/files'
import { fmtDate, money, today } from '@/lib/format'
import type { Expense, ExpenseCategory } from '@/lib/types'

export function Expenses() {
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const { data: expenses, loading } = useTable('expenses')
  const { data: projects } = useTable('projects')
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [proj, setProj] = useState('')
  const [month, setMonth] = useState('')
  const [edit, setEdit] = useState<Partial<Expense> | null>(null)
  useEffect(() => {
    if (params.get('new')) {
      setEdit({ project_id: params.get('project') })
      setParams({}, { replace: true })
    }
  }, [params, setParams])
  const project = (id?: string | null) => projects.find((p) => p.id === id)
  const months = useMemo(() => [...new Set(expenses.map((e) => e.spent_on.slice(0, 7)))].sort().reverse(), [expenses])
  const rows = expenses
    .filter((e) => (!cat || e.category === cat) && (!proj || (proj === 'none' ? !e.project_id : e.project_id === proj)) && (!month || e.spent_on.startsWith(month)))
    .filter((e) => !q || [e.vendor, e.description, project(e.project_id)?.job_number, project(e.project_id)?.name].some((v) => v?.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.spent_on.localeCompare(a.spent_on))
  const total = rows.reduce((a, e) => a + Number(e.amount), 0)
  const tax = rows.reduce((a, e) => a + Number(e.tax), 0)

  const exportCsv = () => {
    const csv = toCsv([
      ['Date', 'Vendor', 'Category', 'Description', 'Job #', 'Project', 'Amount (before tax)', 'HST', 'Total', 'Paid with', 'Notes'],
      ...rows.map((e) => [e.spent_on, e.vendor, expenseCategory(e.category), e.description, project(e.project_id)?.job_number, project(e.project_id)?.name, Number(e.amount).toFixed(2), Number(e.tax).toFixed(2), (Number(e.amount) + Number(e.tax)).toFixed(2), e.paid_with, e.notes]),
    ])
    downloadFile(`arctiv-expenses${month ? `-${month}` : ''}.csv`, csv)
  }

  return (
    <>
      <PageHeader
        title="Expenses"
        subtitle="Job costs: materials, subcontractors, disposal and more."
        actions={
          <>
            <Button icon={<Download className="w-3.5 h-3.5" />} onClick={exportCsv} disabled={!rows.length}>Export CSV</Button>
            <Button variant="primary" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setEdit({})}>Add expense</Button>
          </>
        }
      />
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
        <Card className="p-3.5"><p className="text-2xs text-ink-500">Spent (before tax)</p><p className="text-lg font-bold num mt-0.5">{money(total)}</p></Card>
        <Card className="p-3.5"><p className="text-2xs text-ink-500">HST paid (input tax credits)</p><p className="text-lg font-bold num mt-0.5">{money(tax)}</p></Card>
        <Card className="p-3.5 hidden lg:block"><p className="text-2xs text-ink-500">Receipts attached</p><p className="text-lg font-bold num mt-0.5">{rows.filter((e) => e.receipt_path).length} of {rows.length}</p></Card>
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-ink-100">
          <SearchInput value={q} onChange={setQ} placeholder="Vendor, description, job…" className="w-full sm:w-60" />
          <Select value={proj} onChange={(e) => setProj(e.target.value)} className="h-8 w-48 text-xs">
            <option value="">All projects</option>
            <option value="none">Overhead (no project)</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.job_number} · {p.name}</option>)}
          </Select>
          <Select value={cat} onChange={(e) => setCat(e.target.value)} className="h-8 w-40 text-xs">
            <option value="">All categories</option>
            {EXPENSE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </Select>
          <Select value={month} onChange={(e) => setMonth(e.target.value)} className="h-8 w-36 text-xs">
            <option value="">All months</option>
            {months.map((m) => <option key={m} value={m}>{new Date(m + '-15').toLocaleDateString('en-CA', { month: 'long', year: 'numeric' })}</option>)}
          </Select>
        </div>
        {!loading && rows.length === 0 ? (
          <Empty icon={<Wallet className="w-5 h-5" />} title="No expenses" description="Record what each job costs to see its profit." />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-cards w-full">
              <thead><tr><th className="th">Date</th><th className="th">Vendor</th><th className="th hidden md:table-cell">Category</th><th className="th hidden lg:table-cell">Project</th><th className="th text-right">Amount</th><th className="th text-right hidden sm:table-cell">HST</th><th className="th w-8" /></tr></thead>
              <tbody>
                {rows.map((e) => {
                  const p = project(e.project_id)
                  return (
                    <tr key={e.id} className="tr-link" onClick={() => setEdit(e)}>
                      <td className="td text-ink-600 whitespace-nowrap">{fmtDate(e.spent_on)}</td>
                      <td className="td"><div className="font-medium text-ink-900">{e.vendor || '—'}</div><div className="text-xs text-ink-500 truncate max-w-[280px]">{e.description}</div></td>
                      <td className="td hidden md:table-cell text-ink-600">{expenseCategory(e.category)}</td>
                      <td className="td hidden lg:table-cell">{p ? <button className="text-copper-600 hover:underline text-left" onClick={(ev) => { ev.stopPropagation(); nav(`/projects/${p.id}?tab=costs`) }}>{p.job_number}</button> : <span className="text-ink-400">Overhead</span>}</td>
                      <td className="td text-right num font-medium">{money(e.amount)}</td>
                      <td className="td text-right num text-ink-500 hidden sm:table-cell">{money(e.tax)}</td>
                      <td className="td">{e.receipt_path && <Paperclip className="w-3.5 h-3.5 text-ink-400" />}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <ExpenseDialog open={!!edit} expense={edit} onClose={() => setEdit(null)} />
    </>
  )
}

export function ExpenseDialog({ open, onClose, expense }: { open: boolean; onClose: () => void; expense: Partial<Expense> | null }) {
  const { data: projects } = useTable('projects')
  const { data: expenses } = useTable('expenses')
  const [f, setF] = useState<Partial<Expense>>({})
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [del, setDel] = useState(false)
  const [showErr, setShowErr] = useState(false)
  const [taxAuto, setTaxAuto] = useState(true)
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (open) {
      setF({ spent_on: today(), category: 'materials', amount: 0, tax: 0, paid_with: 'Company card', ...expense })
      setTaxAuto(!expense?.id)
      setShowErr(false)
    }
  }, [open, expense])
  const urls = useFileUrls([f.receipt_path])
  const vendors = useMemo(() => [...new Set(expenses.map((e) => e.vendor).filter(Boolean) as string[])].sort(), [expenses])
  const setAmount = (n: number | null) => setF((x) => ({ ...x, amount: n ?? 0, tax: taxAuto ? Math.round((n ?? 0) * 13) / 100 : x.tax }))
  const upload = async (file?: File) => {
    if (!file) return
    setUploading(true)
    try {
      const path = await uploadJobFile(`${f.project_id || 'overhead'}/receipts`, file)
      setF((x) => ({ ...x, receipt_path: path }))
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }
  const save = async () => {
    if (!f.vendor?.trim() || !f.spent_on || !(Number(f.amount) > 0)) {
      setShowErr(true)
      return toast.error('Add the vendor, date and amount')
    }
    setBusy(true)
    try {
      const row = { project_id: f.project_id || null, spent_on: f.spent_on, category: f.category as ExpenseCategory, vendor: f.vendor.trim(), description: f.description || null, amount: Number(f.amount), tax: Number(f.tax) || 0, paid_with: f.paid_with || null, receipt_path: f.receipt_path || null, notes: f.notes || null }
      if (expense?.id) await db.update('expenses', expense.id, row)
      else {
        await db.insert('expenses', row)
        if (row.project_id) await logActivity('project', row.project_id, 'expense', `${money(row.amount)} expense from ${row.vendor} recorded`)
      }
      if (expense?.receipt_path && expense.receipt_path !== row.receipt_path) await removeJobFile(expense.receipt_path)
      invalidate('expenses', 'activity')
      toast.success(expense?.id ? 'Expense saved' : 'Expense added')
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const receiptUrl = f.receipt_path ? urls[f.receipt_path] : ''
  return (
    <>
      <Modal open={open} onClose={onClose} title={expense?.id ? 'Edit expense' : 'Add expense'} width="max-w-xl"
        footer={<>{expense?.id && <Button variant="ghost" className="mr-auto text-red-600" icon={<Trash2 className="w-3.5 h-3.5" />} onClick={() => setDel(true)}>Delete</Button>}<Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={uploading} onClick={save}>Save expense</Button></>}>
        <div className="grid grid-cols-6 gap-3">
          <Field label="Vendor" required error={showErr && !f.vendor?.trim()} className="col-span-6 sm:col-span-4"><ComboInput listId="vendors" options={vendors} value={f.vendor ?? ''} onChange={(e) => setF({ ...f, vendor: e.target.value })} placeholder="e.g. Home Depot" /></Field>
          <Field label="Date" required className="col-span-6 sm:col-span-2"><Input type="date" value={f.spent_on ?? ''} max={today()} onChange={(e) => setF({ ...f, spent_on: e.target.value })} /></Field>
          <Field label="Project / job" hint="Leave empty for company overhead" className="col-span-6 sm:col-span-4">
            <Select value={f.project_id ?? ''} onChange={(e) => setF({ ...f, project_id: e.target.value || null })}>
              <option value="">— Overhead (no project) —</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.job_number} · {p.name}</option>)}
            </Select>
          </Field>
          <Field label="Category" className="col-span-6 sm:col-span-2">
            <Select value={f.category ?? 'materials'} onChange={(e) => setF({ ...f, category: e.target.value as ExpenseCategory })}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
          </Field>
          <Field label="What was it for" className="col-span-6"><Input value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="e.g. Drywall, mud and corner bead" /></Field>
          <Field label="Amount before tax" required error={showErr && !(Number(f.amount) > 0)} className="col-span-3 sm:col-span-2"><AmountInput value={f.amount} onValue={setAmount} /></Field>
          <Field label="HST" hint={taxAuto ? '13% (edit if different)' : undefined} className="col-span-3 sm:col-span-2"><AmountInput value={f.tax} onValue={(n) => { setTaxAuto(false); setF({ ...f, tax: n ?? 0 }) }} /></Field>
          <Field label="Paid with" className="col-span-6 sm:col-span-2">
            <Select value={f.paid_with ?? ''} onChange={(e) => setF({ ...f, paid_with: e.target.value })}>
              {PAID_WITH.map((p) => <option key={p}>{p}</option>)}
            </Select>
          </Field>
          <div className="col-span-6">
            <p className="label">Receipt</p>
            <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
            {f.receipt_path ? (
              <div className="flex items-center gap-3 rounded-lg border border-ink-150 p-2">
                {isPdfPath(f.receipt_path) ? <FileText className="w-10 h-10 text-ink-400" /> : receiptUrl ? <img src={receiptUrl} alt="Receipt" className="w-14 h-14 object-cover rounded-md" /> : <Receipt className="w-10 h-10 text-ink-300" />}
                <div className="flex-1 text-xs text-ink-600">Receipt attached{receiptUrl && <> · <a href={receiptUrl} target="_blank" rel="noreferrer" className="text-copper-600 hover:underline">Open</a></>}</div>
                <Button size="xs" variant="ghost" onClick={() => setF({ ...f, receipt_path: null })}>Remove</Button>
              </div>
            ) : (
              <Button size="sm" loading={uploading} icon={<Paperclip className="w-3.5 h-3.5" />} onClick={() => fileRef.current?.click()}>Attach photo or PDF</Button>
            )}
          </div>
          <Field label="Notes" className="col-span-6"><Textarea rows={2} value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        </div>
      </Modal>
      <Confirm open={del} onClose={() => setDel(false)} title="Delete this expense?" message="The receipt is deleted too." onConfirm={async () => { await db.remove('expenses', expense!.id!); await removeJobFile(expense?.receipt_path); invalidate('expenses'); toast.success('Expense deleted'); onClose() }} />
    </>
  )
}

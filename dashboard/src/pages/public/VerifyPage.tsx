import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ShieldCheck, ShieldAlert, Ban } from 'lucide-react'
import { Spinner } from '@/components/ui'
import { PublicShell } from './PublicShell'
import { db } from '@/lib/db'
import { fmtDate, money } from '@/lib/format'
import { parseVerifyCode } from '@/lib/verify'
import type { PublicCompany } from '@/lib/types'

interface Verified {
  type: string
  number?: string | null
  issued?: string | null
  due?: string | null
  signed?: string | null
  client?: string | null
  location?: string | null
  job?: string | null
  total?: number | null
  paid?: number | null
  balance?: number | null
  status?: string | null
  kind: string
  issuer: string
  company?: Partial<PublicCompany>
}

/** Opened by the small "Verify" QR code on every document: confirms the document is genuine and shows what Arctiv has on record. */
export function VerifyPage() {
  const { code = '' } = useParams()
  const [v, setV] = useState<Verified | null>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'missing'>('loading')
  const [fp, setFp] = useState<string | null>(null)

  const ref = parseVerifyCode(code)
  const refKey = ref ? ref.kind + ref.id : ''
  useEffect(() => {
    const r = parseVerifyCode(code)
    if (!r) return
    db.rpc<Verified | null>('verify_document', { p_kind: r.kind, p_id: r.id })
      .then((d) => {
        setV(d)
        setState(d ? 'ok' : 'missing')
      })
      .catch(() => setState('missing'))
    // Estimates: the fingerprint of the current version, to compare with the one printed on the copy
    if (r.kind === 'i') db.rpc<string | null>('estimate_fingerprint', { p_id: r.id }).then(setFp).catch(() => setFp(null))
  }, [code, refKey])

  if (ref && state === 'loading') return <div className="min-h-screen flex items-center justify-center"><Spinner className="w-6 h-6" /></div>

  const company = v?.company
  const isVoid = v?.status === 'void'
  const rows: [string, string | null | undefined][] = v
    ? [
        ['Document', v.type],
        ['Number', v.number],
        ['Issued by', v.issuer],
        [v.kind === 'drying_report' ? 'Date of loss' : 'Issue date', v.issued ? fmtDate(v.issued) : null],
        ...(v.kind === 'invoice' ? [['Due date', v.due ? fmtDate(v.due) : null] as [string, string | null]] : []),
        [v.kind === 'invoice' ? 'Billed to' : 'Client', v.client],
        ['Service location', v.location],
        ...(v.job && v.job !== v.number ? [['Job #', v.job] as [string, string]] : []),
        ...(v.total != null ? [[v.kind === 'estimate' ? 'Estimate total' : 'Invoice total', money(Number(v.total))] as [string, string]] : []),
        ...(v.kind === 'invoice' && !isVoid ? [['Status', v.status === 'paid' || Number(v.balance) <= 0 ? 'Paid in full' : Number(v.paid) > 0 ? `${money(Number(v.paid))} paid · ${money(Number(v.balance))} due` : `${money(Number(v.balance))} due`] as [string, string]] : []),
        ...(v.kind === 'estimate' && ['accepted', 'converted'].includes(v.status ?? '') ? [['Status', 'Approved by the client'] as [string, string]] : []),
        ...(v.signed ? [['Signed', fmtDate(v.signed)] as [string, string]] : []),
        ...(v.kind === 'estimate' && fp ? [['Fingerprint', fp] as [string, string]] : []),
      ]
    : []

  return (
    <PublicShell company={company}>
      <div className="max-w-md mx-auto">
        {!ref || state === 'missing' || !v ? (
          <div className="bg-white rounded-2xl border border-ink-150 shadow-card p-6 text-center">
            <ShieldAlert className="w-10 h-10 text-red-600 mx-auto" />
            <h1 className="text-lg font-bold text-ink-900 mt-3">We could not verify this document</h1>
            <p className="text-sm text-ink-500 mt-2 leading-relaxed">There is no matching document in our records. Do not rely on it, and contact Arctiv to confirm before paying or signing anything.</p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-ink-150 shadow-card overflow-hidden">
            <div className={`px-6 py-5 flex items-center gap-3 ${isVoid ? 'bg-amber-50' : 'bg-emerald-50'}`}>
              {isVoid ? <Ban className="w-9 h-9 text-amber-600 shrink-0" /> : <ShieldCheck className="w-9 h-9 text-emerald-600 shrink-0" />}
              <div>
                <h1 className={`text-lg font-bold ${isVoid ? 'text-amber-800' : 'text-emerald-800'}`}>{isVoid ? 'Genuine, but voided' : 'Verified document'}</h1>
                <p className={`text-sm ${isVoid ? 'text-amber-700' : 'text-emerald-700'}`}>{isVoid ? `This ${v.type.toLowerCase()} was cancelled and is no longer valid.` : `Issued by ${v.issuer.replace(/\.$/, "")}.`}</p>
              </div>
            </div>
            <dl className="px-6 py-4 divide-y divide-ink-100">
              {rows.filter(([, val]) => val).map(([k, val]) => (
                <div key={k} className="py-2 flex justify-between gap-4 text-sm">
                  <dt className="text-ink-500 shrink-0">{k}</dt>
                  <dd className="font-semibold text-ink-900 text-right num">{val}</dd>
                </div>
              ))}
            </dl>
            <p className="px-6 pb-5 text-xs text-ink-500 leading-relaxed">
              {v.kind === 'estimate' && fp && <>The fingerprint is printed at the end of the line items on the PDF and at the top of the Excel file. If it matches, every line, quantity and price on your copy is the current version. </>}
              Check these details against your copy. If anything is different, the copy may have been changed: contact us{company?.phone ? ` at ${company.phone}` : ''}{company?.email ? ` or ${company.email}` : ''} before paying or signing.
            </p>
          </div>
        )}
      </div>
    </PublicShell>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { PdfButton } from '@/components/PdfButton'
import { pdfName } from '@/lib/pdf'
import { CheckCircle2, FileSignature, ShieldCheck, Clock } from 'lucide-react'
import { Button, Card, Spinner } from '@/components/ui'
import { SignedDocument, docRoles } from '@/components/docs/SignedDocument'
import { propertyType, roleLabel } from '@/lib/propertyTypes'
import { SignDialog } from '@/components/SignaturePad'
import { FitWidth } from '@/components/FitWidth'
import { PublicShell, PublicState } from './PublicShell'
import { db } from '@/lib/db'
import { DOC_LABEL } from '@/lib/format'
import type { Doc, PublicCompany, Signature } from '@/lib/types'

interface Data {
  document: Doc
  company: PublicCompany
  required_roles: string[]
  signatures: Signature[]
}

export function SignPage() {
  const { token } = useParams()
  const [data, setData] = useState<Data | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading')
  const [role, setRole] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const d = await db.rpc<Data | null>('get_public_document', { p_token: token })
      if (!d) return setState('missing')
      setData(d)
      setState('ready')
    } catch {
      setState('missing')
    }
  }, [token])
  useEffect(() => {
    load()
  }, [load])

  if (state === 'loading') return <div className="min-h-screen flex items-center justify-center"><Spinner className="w-6 h-6" /></div>
  if (state === 'missing' || !data) return <PublicState title="Link not available" body="This signing link is invalid or no longer active. Please contact Arctiv for a new link." />

  const { document: doc, company, signatures } = data
  const open = ['draft', 'sent', 'viewed'].includes(doc.status)
  const pending = data.required_roles.filter((r) => !signatures.some((s) => s.role === r))
  const pt = propertyType(doc.variant)
  const title = DOC_LABEL[doc.kind] === 'Certificate of Satisfaction' ? 'Certificate of Satisfaction and Direction of Payment' : DOC_LABEL[doc.kind]

  return (
    <PublicShell company={company}>
      {doc.status === 'signed' && (
        <div className="no-print mb-5 flex items-center gap-3 rounded-xl bg-emerald-50 ring-1 ring-emerald-200 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" /><div><b>All set — this document is fully signed.</b> You can download a copy for your records.</div>
        </div>
      )}
      {doc.status === 'void' && <div className="no-print mb-5 rounded-xl bg-ink-100 px-4 py-3 text-sm text-ink-700">This document has been voided.</div>}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 items-start">
        <div className="print-area">
          <FitWidth>
            <SignedDocument doc={doc} company={company} signatures={signatures} onSign={open ? setRole : undefined} signableRoles={pending} />
          </FitWidth>
        </div>
        <aside className="no-print space-y-4 order-first lg:order-none lg:sticky lg:top-6">
          <Card className="p-5">
            <p className="text-xs text-ink-500">{doc.number}</p>
            <h1 className="text-[15px] font-semibold text-ink-900 leading-snug mt-0.5">{title}</h1>
            <p className="text-xs text-ink-500 mt-1">{doc.data.loss_address || doc.data.service_address}</p>
            <div className="mt-4 space-y-2">
              {docRoles(doc).map((r) => {
                const s = signatures.find((x) => x.role === r)
                const mine = data.required_roles.includes(r)
                return (
                  <div key={r} className="flex items-center gap-2.5 rounded-lg border border-ink-150 p-2.5">
                    {s ? <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> : <Clock className="w-4 h-4 text-ink-300 shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-ink-800">{roleLabel(r, doc.variant)}</p>
                      <p className="text-2xs text-ink-500 truncate">{s ? `Signed by ${s.name}` : mine ? 'Your signature is needed' : `${company.company_name} will countersign`}</p>
                    </div>
                    {!s && mine && open && <Button size="xs" variant="accent" onClick={() => setRole(r)}>Sign</Button>}
                  </div>
                )
              })}
            </div>
            {open && pending.length > 0 && (
              <Button variant="accent" size="md" className="w-full h-10 mt-4" icon={<FileSignature className="w-4 h-4" />} onClick={() => setRole(pending[0])}>
                Review & sign
              </Button>
            )}
            <PdfButton variant="secondary" className="w-full mt-2" filename={pdfName(doc.number, title)} />
          </Card>
          <p className="flex items-start gap-1.5 text-2xs text-ink-400 px-1 leading-relaxed"><ShieldCheck className="w-3.5 h-3.5 shrink-0" />Your signature, name, time, IP address and device are recorded to create a secure audit trail. Questions? Call {company.phone}.</p>
        </aside>
      </div>

      <SignDialog
        open={!!role}
        onClose={() => setRole(null)}
        heading={`${doc.number} · ${role ? roleLabel(role, doc.variant) : ''}`}
        askTitle={pt.askTitle && role !== 'tenant' && role !== 'landlord'}
        consentText={`I have read this ${title.toLowerCase()}${pt.askTitle ? ', am authorized to sign on behalf of the party named in it,' : ''} and agree that my electronic signature is the legal equivalent of my handwritten signature.`}
        onSubmit={async (r) => {
          try {
            const d = await db.rpc<Data>('sign_public_document', { p_token: token, p_role: role, p_name: r.name, p_title: r.title, p_image: r.image, p_method: r.method })
            setData(d)
            setRole(null)
            toast.success('Signed. Thank you!')
            if (d.document.status === 'signed') db.invoke('public-notify', { token, kind: 'document' }).catch(() => {})
          } catch (e) {
            toast.error((e as Error).message)
          }
        }}
      />
    </PublicShell>
  )
}

import type { Doc, PublicCompany, Signature } from '@/lib/types'
import { DCheck, DField, DocShell, Section, SignBlock } from './DocShell'

export const ROLE_LABEL: Record<string, string> = {
  corporation_rep: 'Authorized corporation representative',
  property_manager: 'Property manager on behalf of the corporation',
  owner1: 'Owner 1 / authorized representative',
  owner2: 'Owner 2',
  arctiv_rep: 'Arctiv representative',
}

/** Signature roles shown on each document variant (client roles first). */
export function docRoles(doc: Pick<Doc, 'kind' | 'variant' | 'data'>) {
  if (doc.variant === 'condo') return [doc.kind === 'certificate' ? 'property_manager' : 'corporation_rep', 'arctiv_rep']
  return doc.data.owner2_required ? ['owner1', 'owner2', 'arctiv_rep'] : ['owner1', 'arctiv_rep']
}

const ymd = (d?: string) => d || ''

interface Props {
  doc: Doc
  company?: Partial<PublicCompany> | null
  signatures: Signature[]
  onSign?: (role: string) => void
  signableRoles?: string[]
}

export function SignedDocument(p: Props) {
  return p.doc.kind === 'certificate' ? <Certificate {...p} /> : <WorkAuthorization {...p} />
}

function Signatures({ doc, signatures, onSign, signableRoles }: Props) {
  const roles = docRoles(doc)
  const cols = roles.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
  return (
    <div className={`grid ${cols} gap-6 mt-6`}>
      {roles.map((r) => {
        const sig = signatures.find((s) => s.role === r) ?? null
        const label = r === 'owner2' ? 'Owner 2 (if applicable)' : ROLE_LABEL[r]
        return (
          <SignBlock
            key={r}
            heading={label}
            sig={sig}
            showTitle={r === 'corporation_rep'}
            pending={!sig && doc.status !== 'draft'}
            onSign={!sig && onSign && signableRoles?.includes(r) ? () => onSign(r) : undefined}
          />
        )
      })}
    </div>
  )
}

function WorkAuthorization(p: Props) {
  const { doc, company } = p
  const d = doc.data
  const condo = doc.variant === 'condo'
  const co = company?.company_name || 'Arctiv'
  return (
    <DocShell
      company={company}
      title="Work Authorization"
      subtitle={condo ? 'Condominium corporation' : 'Private property owner'}
      meta={[
        { label: 'Document #', value: doc.number || 'Draft' },
        { label: `${co} job #`, value: d.job_number || '—' },
      ]}
      footerNote="Use YYYY-MM-DD for dates · Page 1 of 1"
    >
      <Section title="Project details" className="mt-1">
        {condo ? (
          <div className="space-y-2">
            <div className="grid grid-cols-[1.25fr_1fr] gap-3">
              <DField label="Condominium corporation name and number" value={d.corporation_name} />
              <DField label="Management company" value={d.management_company} />
            </div>
            <div className="grid grid-cols-[1.3fr_0.8fr_1fr] gap-3">
              <DField label="Property manager phone / email" value={d.pm_contact} />
              <DField label="Signer title" value={d.signer_title} />
              <DField label="PO / approval reference" value={d.po_reference} />
            </div>
            <DField label="Loss address (include unit or area if applicable)" value={d.loss_address} />
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-[1fr_1fr] gap-3">
              <DField label="Owner name(s)" value={d.owner_names} />
              <DField label="Owner phone / email" value={d.owner_contact} />
            </div>
            <DField label="Loss address (include unit if applicable)" value={d.loss_address} />
          </div>
        )}
        <div className="grid grid-cols-[0.8fr_0.8fr_1.4fr] gap-3 mt-2">
          <DField label={`${co} job number`} value={d.job_number} />
          <DField label="Date of loss" value={ymd(d.date_of_loss)} />
          <DField label="Type of loss" value={d.type_of_loss} />
        </div>
      </Section>

      <Section title="Work authorized">
        <div className="flex items-center gap-10 mb-2.5">
          <DCheck checked={d.emergency_mitigation} label="Emergency mitigation" />
          <DCheck checked={d.permanent_repairs} label="Permanent repairs / rebuild" />
          <span className="ml-auto text-[9px] text-ink-500">Select all that apply.</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <DField label="Work to be done or estimate reference" value={d.scope} tall />
          <DField label="Agreed price or limit (CAD incl. HST) / rate sheet" value={d.price_limit} tall />
        </div>
        <p className="mt-2.5 text-[10.5px] leading-[1.6] text-ink-800">
          {condo ? 'On behalf of the corporation, I authorize' : 'I/we authorize'} <b>{co}</b> to provide labour, materials and equipment for the selected work and will arrange site access. Attach the agreed scope and pricing. Approve any changes in writing before work proceeds.
        </p>
      </Section>

      <Section title="Insurance and payment">
        <div className="grid grid-cols-[1.5fr_1fr_0.6fr] gap-3">
          <DField label="Insurer / adjuster" value={d.insurer} />
          <DField label="Claim number" value={d.claim_number} />
          <DField label="Deductible (CAD)" value={d.deductible ? `$${d.deductible}` : ''} />
        </div>
        <p className="mt-2.5 text-[10.5px] leading-[1.6] text-ink-800">
          {condo ? 'The corporation' : 'The owner(s)'} will pay <b>{co}</b> the deductible and any depreciation or excluded charges payable under the agreed terms. <b>{co}</b> will credit any insurance payments it receives for this work.
        </p>
        <div className="mt-2">
          <DCheck checked={d.request_direct_payment} label={<>Optional: Request that the insurer pay <b>{co}</b> directly or name <b>{co}</b> as a joint payee.</>} />
        </div>
        {!condo && <p className="mt-2.5 text-[9px] text-ink-500">Attach the work agreement and applicable consumer terms, and written authority if signing for an owner.</p>}
        {!condo && d.include_consumer_notice && company?.consumer_notice && (
          <div className="mt-2.5 rounded-[5px] border border-copper-200 bg-copper-50/60 px-3 py-2 text-[9px] leading-[1.55] text-ink-700">
            <b className="text-navy-900">Your right to cancel.</b> {company.consumer_notice}
          </div>
        )}
        {d.notes && <DField className="mt-2.5" label="Additional notes" value={d.notes} />}
      </Section>

      <Signatures {...p} />
    </DocShell>
  )
}

function Certificate(p: Props) {
  const { doc, company } = p
  const d = doc.data
  const condo = doc.variant === 'condo'
  const co = company?.company_name || 'Arctiv'
  const how = d.direction_type === 'joint' ? <>name <b>{co}</b> as a joint payee</> : d.direction_type === 'direct' ? <>pay <b>{co}</b> directly</> : <>pay <b>{co}</b> directly or name <b>{co}</b> as a joint payee</>
  return (
    <DocShell
      company={company}
      title="Certificate of Satisfaction and Direction of Payment"
      subtitle={condo ? 'Condominium corporation' : 'Private property owner'}
      meta={[
        { label: 'Certificate #', value: doc.number || 'Draft' },
        { label: `${co} job #`, value: d.job_number || '—' },
      ]}
      footerNote="Use YYYY-MM-DD for dates · Page 1 of 1"
    >
      <Section title="Project details" className="mt-1">
        <div className="space-y-2">
          {condo ? (
            <div className="grid grid-cols-[1.25fr_1fr] gap-3">
              <DField label="Condominium corporation name and number" value={d.corporation_name} />
              <DField label="Management company" value={d.management_company} />
            </div>
          ) : (
            <div className="grid grid-cols-[1fr_1fr] gap-3">
              <DField label="Owner name(s)" value={d.owner_names} />
              <DField label="Owner phone / email" value={d.owner_contact} />
            </div>
          )}
          <DField label="Service address (include unit or area if applicable)" value={d.service_address} />
          <div className="grid grid-cols-3 gap-3">
            <DField label="Claim number" value={d.claim_number} />
            <DField label="PO number" value={d.po_number} />
            <DField label="Deductible (CAD)" value={d.deductible ? `$${d.deductible}` : ''} />
          </div>
          <div className="grid grid-cols-[1.4fr_0.8fr_0.8fr] gap-3">
            <DField label="Type of loss" value={d.type_of_loss} />
            <DField label="Date of loss" value={ymd(d.date_of_loss)} />
            <DField label="Date work completed" value={ymd(d.date_completed)} />
          </div>
        </div>
      </Section>

      <Section title="Completion and payment">
        <div className="relative">
          <div className="absolute -top-1 right-0 w-[74px] h-[74px] rounded-full border-2 border-copper-500/70 flex flex-col items-center justify-center rotate-[-8deg] text-copper-600" aria-hidden>
            <span className="text-[7px] font-bold tracking-[0.18em]">ARCTIV</span>
            <span className="text-[9.5px] font-extrabold leading-tight text-center">WORK<br />COMPLETED</span>
            <span className="text-[6.5px] tracking-[0.12em] mt-0.5">★ ★ ★</span>
          </div>
          <p className="text-[10.5px] leading-[1.6] text-ink-800 pr-[90px]">
            {condo ? 'On behalf of the corporation, I confirm that' : 'I/we confirm that'} <b>{co}</b> completed the restoration work at the service address to {condo ? "the corporation's" : 'my/our'} satisfaction.
          </p>
        </div>
        <DField className="mt-3" label="Insurer / adjuster" value={d.insurer} />
        <p className="mt-3 text-[10.5px] leading-[1.6] text-ink-800">
          {condo ? 'I' : 'I/we'} authorize the insurer to {how} for this work.
        </p>
        <p className="mt-2.5 text-[10.5px] leading-[1.6] text-ink-800">
          {condo ? 'The corporation agrees' : 'The owner(s) agree'} to pay <b>{co}</b> the deductible and amounts the insurer withholds for depreciation or excludes from coverage, where payable by {condo ? 'the corporation' : 'the owner(s)'}.
        </p>
        {d.notes && <DField className="mt-2.5" label="Additional notes" value={d.notes} />}
      </Section>

      <Signatures {...p} />
    </DocShell>
  )
}

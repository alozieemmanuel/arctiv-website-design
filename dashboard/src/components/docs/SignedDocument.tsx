import type { Doc, PublicCompany, Signature } from '@/lib/types'
import { fmtDate } from '@/lib/format'
import { FIELD_LABEL, clientRoles, propertyType, roleLabel, type PartyField } from '@/lib/propertyTypes'
import { verifyUrl } from '@/lib/verify'
import { Clause, DCheck, DField, DocShell, Seal, Section, SignBlock } from './DocShell'

/** Every signature line on a document: client roles first, Arctiv countersigns last. */
export function docRoles(doc: Pick<Doc, 'kind' | 'variant' | 'data'>) {
  return [...clientRoles(doc.kind, doc.variant, doc.data), 'arctiv_rep']
}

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

const money = (v?: string) => (v ? `$${String(v).replace(/^\$/, '')}` : '')

function Parties({ doc, address, addressLabel }: { doc: Doc; address?: string; addressLabel: string }) {
  const d = doc.data
  const pt = propertyType(doc.variant)
  const label = (f: PartyField) => (f === 'corporation_name' && pt.partyKey === 'owner_names' ? 'Condominium corporation' : FIELD_LABEL[f])
  const fields = pt.fields.filter((f) => f !== 'signing_capacity' || d.signing_capacity)
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-x-5 gap-y-2.5">
        <DField label={pt.partyLabel} value={pt.partyKey === 'corporation_name' ? d.corporation_name : d.owner_names} />
        {fields.map((f) => (
          <DField key={f} label={label(f)} value={d[f] as string | undefined} />
        ))}
        {fields.length % 2 === 0 && <div />}
      </div>
      <DField label={addressLabel} value={address} />
    </div>
  )
}

function Signatures({ doc, signatures, onSign, signableRoles, n }: Props & { n: number }) {
  const roles = docRoles(doc)
  const pt = propertyType(doc.variant)
  const cols = roles.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'
  return (
    <Section n={n} title="Signatures" aside="Dates use YYYY-MM-DD">
      <div className={`grid ${cols} gap-3`}>
        {roles.map((r) => {
          const sig = signatures.find((s) => s.role === r) ?? null
          return (
            <SignBlock
              key={r}
              heading={roleLabel(r, doc.variant)}
              note={r === 'owner2' ? 'If applicable' : r === 'landlord' ? 'Consents to work on the property' : undefined}
              sig={sig}
              showTitle={r !== 'arctiv_rep' && pt.askTitle}
              pending={!sig && doc.status !== 'draft'}
              onSign={!sig && onSign && signableRoles?.includes(r) ? () => onSign(r) : undefined}
            />
          )
        })}
      </div>
    </Section>
  )
}

function WorkAuthorization(p: Props) {
  const { doc, company } = p
  const d = doc.data
  const pt = propertyType(doc.variant)
  // Emergency work starts right away: the scope is found on site and this authorization is the agreement to pay.
  // Only documents created with this option use the wording, so documents already signed read as they were signed.
  const emergency = !!d.emergency_mitigation && d.emergency_start === true
  const co = company?.company_name || 'Arctiv'
  return (
    <DocShell
      company={company}
      verifyUrl={verifyUrl('d', doc.id)}
      eyebrow="Authorization to proceed"
      title="Work Authorization"
      subtitle={pt.label}
      meta={[
        { label: 'Document #', value: doc.number || 'Draft' },
        { label: 'Date', value: fmtDate(doc.sent_at || doc.created_at || new Date(), 'yyyy-MM-dd') },
        { label: 'Job #', value: d.job_number || '—' },
        { label: 'Claim #', value: d.claim_number || '—' },
      ]}
    >
      <Section n={1} title="Property & parties">
        <Parties doc={doc} address={d.loss_address} addressLabel="Loss address (include unit or area)" />
        <div className="grid grid-cols-[0.9fr_0.9fr_1.4fr] gap-x-5 mt-2.5">
          <DField label={`${co} job number`} value={d.job_number} />
          <DField label="Date of loss" value={d.date_of_loss} />
          <DField label="Type of loss" value={d.type_of_loss} />
        </div>
      </Section>

      <Section n={2} title="Work authorized" aside="Select all that apply">
        <div className="flex items-center gap-8 mb-2.5">
          <DCheck checked={d.emergency_mitigation} label="Emergency mitigation" />
          <DCheck checked={d.permanent_repairs} label="Permanent repairs / rebuild" />
        </div>
        <div className="grid grid-cols-[1.35fr_1fr] gap-x-5">
          <DField label={emergency ? 'Emergency work / scope found on site' : 'Work to be done or estimate reference'} value={d.scope} tall />
          <DField label={emergency ? 'Pricing basis' : 'Agreed price or limit (CAD incl. HST) / rate sheet'} value={d.price_limit} tall />
        </div>
        {emergency ? (
          <Clause className="mt-2.5">
            {pt.authorize} <b>{co}</b> to begin emergency services immediately to protect the property from further damage, including extraction, removal of damaged materials, containment, cleaning and drying as needed, and will arrange access to the site. Because the full extent of the damage can only be known once work begins, the scope is determined on site and recorded with photos, moisture readings and drying logs. Emergency work is charged for the labour, materials and equipment actually used, on the pricing basis above. <b>This authorization is the agreement to pay for all work performed under it</b>; an itemized invoice follows on completion.
            {d.permanent_repairs ? ' Permanent repairs or rebuilding proceed under a written estimate approved before that work begins.' : ' Any permanent repairs or rebuilding need a separate written estimate approved before that work begins.'}
            {pt.clause ? <> {pt.clause}</> : null}
          </Clause>
        ) : (
          <Clause className="mt-2.5">
            {pt.authorize} <b>{co}</b> to provide the labour, materials and equipment for the work selected above, and will arrange access to the site. The agreed scope and pricing are attached or referenced above. Any change to the scope or price must be approved in writing before that work proceeds.
            {pt.clause ? <> {pt.clause}</> : null}
          </Clause>
        )}
      </Section>

      <Section n={3} title="Insurance & payment">
        <div className="grid grid-cols-[1.5fr_1fr_0.75fr] gap-x-5">
          <DField label="Insurer / adjuster" value={d.insurer} />
          <DField label="Claim number" value={d.claim_number} />
          <DField label="Deductible (CAD)" value={money(d.deductible)} />
        </div>
        <Clause className="mt-2.5">
          {pt.payer} will pay <b>{co}</b> the deductible and any depreciation or charges not covered by insurance, as agreed. <b>{co}</b> will credit any insurance payment it receives for this work. Payment is the responsibility of {pt.payer.toLowerCase()} whether or not the claim is approved.
        </Clause>
        <div className="mt-2">
          <DCheck checked={d.request_direct_payment} label={<>Direction: the insurer may pay <b>{co}</b> directly or name <b>{co}</b> as a joint payee for this work.</>} />
        </div>
        {((pt.consumer && d.include_consumer_notice && company?.consumer_notice) || (emergency && company?.emergency_notice)) && (
          <div className="mt-2.5 rounded-[6px] border-l-[3px] px-3 py-2 text-[8.8px] leading-[1.55] text-ink-700 bg-[#FBF5EE] space-y-1" style={{ borderColor: '#C77B30' }}>
            {emergency && company?.emergency_notice && <p><b style={{ color: '#0B1F3A' }}>Emergency work.</b> {company.emergency_notice}</p>}
            {pt.consumer && d.include_consumer_notice && company?.consumer_notice && <p><b style={{ color: '#0B1F3A' }}>Your right to cancel.</b> {company.consumer_notice}</p>}
          </div>
        )}
        {d.notes && <DField className="mt-2.5" label="Additional notes" value={d.notes} />}
      </Section>

      <Signatures {...p} n={4} />
    </DocShell>
  )
}

function Certificate(p: Props) {
  const { doc, company } = p
  const d = doc.data
  const pt = propertyType(doc.variant)
  const co = company?.company_name || 'Arctiv'
  const how =
    d.direction_type === 'joint' ? <>name <b>{co}</b> as a joint payee on any payment</> : d.direction_type === 'direct' ? <>pay <b>{co}</b> directly</> : <>pay <b>{co}</b> directly or name <b>{co}</b> as a joint payee</>
  return (
    <DocShell
      company={company}
      verifyUrl={verifyUrl('d', doc.id)}
      eyebrow="Completion & direction of payment"
      title="Certificate of Satisfaction and Direction of Payment"
      subtitle={pt.label}
      seal={<Seal />}
      meta={[
        { label: 'Certificate #', value: doc.number || 'Draft' },
        { label: 'Completed', value: d.date_completed || '—' },
        { label: 'Job #', value: d.job_number || '—' },
        { label: 'Claim #', value: d.claim_number || '—' },
      ]}
    >
      <Section n={1} title="Property & parties">
        <Parties doc={doc} address={d.service_address} addressLabel="Service address (include unit or area)" />
        <div className="grid grid-cols-3 gap-x-5 mt-2.5">
          <DField label="Type of loss" value={d.type_of_loss} />
          <DField label="Date of loss" value={d.date_of_loss} />
          <DField label="Date work completed" value={d.date_completed} />
        </div>
      </Section>

      <Section n={2} title="Certificate of satisfaction">
        <div className="rounded-[8px] border border-ink-200 bg-[#F8FAFC] px-4 py-3">
          <Clause className="text-[10.8px]">
            {pt.confirm} <b>{co}</b> has completed the restoration work at the service address above to {pt.possessive} satisfaction, and that the work area has been returned in an acceptable condition.
          </Clause>
        </div>
      </Section>

      <Section n={3} title="Direction of payment">
        <div className="grid grid-cols-[1.5fr_1fr_0.8fr_0.75fr] gap-x-5">
          <DField label="Insurer / adjuster" value={d.insurer} />
          <DField label="Claim number" value={d.claim_number} />
          <DField label="PO number" value={d.po_number} />
          <DField label="Deductible (CAD)" value={money(d.deductible)} />
        </div>
        <Clause className="mt-2.5">
          {pt.askTitle ? 'I' : 'I/we'} authorize and direct the insurer to {how} for this work, and this is the insurer’s good and sufficient authority to do so.
        </Clause>
        <Clause className="mt-2">
          {pt.payer} will pay <b>{co}</b> the deductible and any amounts the insurer withholds for depreciation or excludes from coverage, where those amounts are payable by {pt.payer.toLowerCase()}.
        </Clause>
        {d.notes && <DField className="mt-2.5" label="Additional notes" value={d.notes} />}
      </Section>

      <Signatures {...p} n={4} />
    </DocShell>
  )
}

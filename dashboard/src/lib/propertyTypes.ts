import { Building, Building2, Briefcase, Home, KeyRound, Landmark, UserRound, Users, DoorOpen, type LucideIcon } from 'lucide-react'
import type { ClientType, DocData, DocKind, DocVariant } from './types'

/**
 * Who is authorizing the work. Based on the paperwork Canadian and US restoration contractors use:
 * the signer and the wording change with who owns or controls the property, and who pays.
 */
export type PartyField =
  | 'owner_names' | 'owner_contact' | 'corporation_name' | 'unit_number' | 'management_company' | 'pm_contact'
  | 'signer_title' | 'po_reference' | 'landlord_name' | 'landlord_contact' | 'occupants' | 'signing_capacity'

export interface PropertyType {
  id: DocVariant
  label: string
  short: string
  description: string
  icon: LucideIcon
  /** Main party name field and its label on the form and document. */
  partyKey: 'owner_names' | 'corporation_name'
  partyLabel: string
  partyPlaceholder?: string
  /** Extra fields in display order. */
  fields: PartyField[]
  /** Fields that must be filled before saving. */
  required: PartyField[]
  /** Sentence lead for the authorization ("I/we authorize …"). */
  authorize: string
  /** Sentence lead for the certificate ("I/we confirm that …"). */
  confirm: string
  /** "to my/our satisfaction" */
  possessive: string
  /** Who pays the deductible ("The owner(s)"). */
  payer: string
  /** Extra clause shown under the authorization. */
  clause?: string
  /** Consumer (individual) agreement: the Ontario 10-day cancellation notice can apply. */
  consumer: boolean
  /** Signers are organizations: ask for the signer's title. */
  askTitle: boolean
}

export const PROPERTY_TYPES: PropertyType[] = [
  {
    id: 'private',
    label: 'Homeowner',
    short: 'Homeowner',
    description: 'House, townhouse or semi owned by the people who live there',
    icon: Home,
    partyKey: 'owner_names',
    partyLabel: 'Owner name(s)',
    partyPlaceholder: 'Jane Smith, John Smith',
    fields: ['owner_contact', 'signing_capacity'],
    required: ['owner_contact'],
    authorize: 'I/we authorize',
    confirm: 'I/we confirm that',
    possessive: 'my/our',
    payer: 'The owner(s)',
    consumer: true,
    askTitle: false,
  },
  {
    id: 'condo_unit',
    label: 'Condo unit owner',
    short: 'Condo unit owner',
    description: 'Inside a unit: the owner’s own policy covers improvements and contents',
    icon: DoorOpen,
    partyKey: 'owner_names',
    partyLabel: 'Unit owner name(s)',
    fields: ['owner_contact', 'unit_number', 'corporation_name', 'management_company', 'signing_capacity'],
    required: ['owner_contact', 'unit_number'],
    authorize: 'I/we, the unit owner(s), authorize',
    confirm: 'I/we, the unit owner(s), confirm that',
    possessive: 'my/our',
    payer: 'The unit owner(s)',
    clause: 'Work to common elements or other units needs the condominium corporation’s approval. The unit owner(s) will help arrange access through the corporation where needed.',
    consumer: true,
    askTitle: false,
  },
  {
    id: 'condo',
    label: 'Condominium corporation',
    short: 'Condo corporation',
    description: 'Common elements and corporation-insured areas, signed by management',
    icon: Building2,
    partyKey: 'corporation_name',
    partyLabel: 'Corporation name and number',
    partyPlaceholder: 'TSCC No. 2417',
    fields: ['management_company', 'pm_contact', 'signer_title', 'po_reference'],
    required: ['management_company', 'pm_contact'],
    authorize: 'On behalf of the corporation, I authorize',
    confirm: 'On behalf of the corporation, I confirm that',
    possessive: 'the corporation’s',
    payer: 'The corporation',
    consumer: false,
    askTitle: true,
  },
  {
    id: 'landlord',
    label: 'Landlord / rental owner',
    short: 'Landlord',
    description: 'Rental house or apartment building, signed by the owner or their agent',
    icon: KeyRound,
    partyKey: 'owner_names',
    partyLabel: 'Landlord / owner (person or company)',
    fields: ['owner_contact', 'occupants', 'signing_capacity'],
    required: ['owner_contact'],
    authorize: 'As owner of the rental property, or its authorized agent, I/we authorize',
    confirm: 'As owner of the rental property, or its authorized agent, I/we confirm that',
    possessive: 'the owner’s',
    payer: 'The owner',
    clause: 'The owner will give tenants any notice of entry required by law and arrange access to the affected units.',
    consumer: true,
    askTitle: false,
  },
  {
    id: 'tenant',
    label: 'Tenant / renter',
    short: 'Tenant',
    description: 'Tenant’s contents and improvements; landlord consents to building work',
    icon: UserRound,
    partyKey: 'owner_names',
    partyLabel: 'Tenant name(s)',
    fields: ['owner_contact', 'unit_number', 'landlord_name', 'landlord_contact'],
    required: ['owner_contact', 'landlord_name'],
    authorize: 'I/we, the tenant(s), authorize',
    confirm: 'I/we, the tenant(s), confirm that',
    possessive: 'my/our',
    payer: 'The tenant(s)',
    clause: 'Work to the building, its fixtures or landlord-owned items needs the landlord’s consent, given below or in writing.',
    consumer: true,
    askTitle: false,
  },
  {
    id: 'commercial',
    label: 'Commercial / business',
    short: 'Commercial',
    description: 'Office, retail, industrial or a business tenant, signed by an officer',
    icon: Briefcase,
    partyKey: 'owner_names',
    partyLabel: 'Business legal name',
    partyPlaceholder: 'Acme Holdings Inc.',
    fields: ['owner_contact', 'unit_number', 'signer_title', 'po_reference'],
    required: ['owner_contact'],
    authorize: 'On behalf of the business named above, I authorize',
    confirm: 'On behalf of the business named above, I confirm that',
    possessive: 'the business’s',
    payer: 'The business',
    clause: 'The signer confirms they are authorized to approve this work and bind the business to these terms.',
    consumer: false,
    askTitle: true,
  },
  {
    id: 'managed',
    label: 'Property management company',
    short: 'Managed property',
    description: 'A manager signs as agent for the owner (rental, commercial or mixed use)',
    icon: Building,
    partyKey: 'owner_names',
    partyLabel: 'Property owner',
    fields: ['management_company', 'pm_contact', 'signer_title', 'po_reference'],
    required: ['management_company', 'pm_contact'],
    authorize: 'As property manager and authorized agent for the owner named above, I authorize',
    confirm: 'As property manager and authorized agent for the owner named above, I confirm that',
    possessive: 'the owner’s',
    payer: 'The owner',
    clause: 'The signer confirms they have the owner’s authority to approve this work and bind the owner to these terms.',
    consumer: false,
    askTitle: true,
  },
  {
    id: 'coop',
    label: 'Housing co-operative',
    short: 'Co-op',
    description: 'Co-op housing, signed by the co-op manager or board',
    icon: Users,
    partyKey: 'corporation_name',
    partyLabel: 'Co-operative name',
    fields: ['management_company', 'pm_contact', 'signer_title', 'po_reference'],
    required: ['pm_contact'],
    authorize: 'On behalf of the co-operative, I authorize',
    confirm: 'On behalf of the co-operative, I confirm that',
    possessive: 'the co-operative’s',
    payer: 'The co-operative',
    consumer: false,
    askTitle: true,
  },
  {
    id: 'institutional',
    label: 'Institutional / public',
    short: 'Institutional',
    description: 'School, place of worship, municipal, social housing or non-profit',
    icon: Landmark,
    partyKey: 'owner_names',
    partyLabel: 'Organization',
    fields: ['owner_contact', 'signer_title', 'po_reference'],
    required: ['owner_contact', 'po_reference'],
    authorize: 'On behalf of the organization named above, I authorize',
    confirm: 'On behalf of the organization named above, I confirm that',
    possessive: 'the organization’s',
    payer: 'The organization',
    clause: 'Work proceeds under the purchase order or approval reference above.',
    consumer: false,
    askTitle: true,
  },
]

export const PT: Record<DocVariant, PropertyType> = Object.fromEntries(PROPERTY_TYPES.map((p) => [p.id, p])) as Record<DocVariant, PropertyType>
export const propertyType = (v?: string | null) => PT[(v as DocVariant) ?? 'private'] ?? PT.private

export const FIELD_LABEL: Record<PartyField, string> = {
  owner_names: 'Name(s)',
  owner_contact: 'Phone / email',
  corporation_name: 'Condominium corporation',
  unit_number: 'Unit / suite',
  management_company: 'Management company',
  pm_contact: 'Property manager phone / email',
  signer_title: 'Signer title',
  po_reference: 'PO / approval reference',
  landlord_name: 'Landlord / owner',
  landlord_contact: 'Landlord phone / email',
  occupants: 'Tenants / occupants affected',
  signing_capacity: 'Signing as',
}

export const SIGNING_CAPACITY = ['Owner', 'Power of attorney for the owner', 'Executor / estate trustee', 'Authorized family member']
export const SIGNER_TITLES = ['Property Manager', 'Condominium Manager', 'Board President', 'Director', 'Facilities Manager', 'Owner', 'President', 'Operations Manager', 'Co-op Manager', 'Building Superintendent']

/** Which client type maps to which property type when a client is picked. */
export const VARIANT_FOR_CLIENT: Record<ClientType, DocVariant> = {
  private_owner: 'private',
  condo_unit_owner: 'condo_unit',
  condo_corporation: 'condo',
  landlord: 'landlord',
  tenant: 'tenant',
  commercial: 'commercial',
  property_manager: 'managed',
  coop: 'coop',
  institutional: 'institutional',
  insurer: 'private',
  other: 'private',
}

/** Client signer roles, in signing order (Arctiv countersigns last). Mirrors public.required_client_roles(). */
export function clientRoles(kind: DocKind, variant: DocVariant, data: DocData): string[] {
  if (variant === 'condo') return [kind === 'certificate' ? 'property_manager' : 'corporation_rep']
  if (['commercial', 'managed', 'coop', 'institutional'].includes(variant)) return ['signatory']
  if (variant === 'tenant') return data.landlord_consent ? ['tenant', 'landlord'] : ['tenant']
  return data.owner2_required ? ['owner1', 'owner2'] : ['owner1']
}

export function roleLabel(role: string, variant?: DocVariant | string | null): string {
  const v = (variant ?? 'private') as DocVariant
  switch (role) {
    case 'owner1':
      return v === 'landlord' ? 'Landlord / owner or authorized agent' : v === 'condo_unit' ? 'Unit owner' : 'Owner'
    case 'owner2':
      return v === 'condo_unit' ? 'Second unit owner' : 'Second owner'
    case 'corporation_rep':
      return 'Authorized corporation representative'
    case 'property_manager':
      return 'Property manager for the corporation'
    case 'tenant':
      return 'Tenant'
    case 'landlord':
      return 'Landlord / owner consent'
    case 'signatory':
      return v === 'managed' ? 'Property manager (agent for owner)' : v === 'coop' ? 'Authorized co-op representative' : 'Authorized signing officer'
    case 'arctiv_rep':
      return 'Arctiv representative'
    default:
      return role
  }
}

/** Display name of the client party on a document. */
export const docPartyName = (d: { variant: DocVariant | string; data: DocData }) => {
  const pt = propertyType(d.variant)
  return (pt.partyKey === 'corporation_name' ? d.data.corporation_name : d.data.owner_names) || d.data.corporation_name || d.data.owner_names || '—'
}

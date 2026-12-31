import type { Invoice, PublicCompany } from './types'

/**
 * The payment details an invoice shows. Normally the company's; when the invoice is paid to someone else
 * (invoice.payee), theirs replace every payment method, and card payment is off because the card processor pays the company.
 * The letterhead, address and contact details stay the company's.
 */
export function payDetails<T extends Partial<PublicCompany> | null | undefined>(company: T, inv: Pick<Invoice, 'payee'>): T {
  const p = inv.payee
  if (!p?.name || !company) return company
  return {
    ...company,
    card_payments_enabled: false,
    etransfer_enabled: !!p.etransfer_email,
    etransfer_email: p.etransfer_email ?? '',
    etransfer_instructions: '',
    cheque_enabled: !!p.cheque,
    cheque_payable_to: p.name,
    bank_transfer_enabled: !!p.account_number,
    bank_account_name: p.name,
    bank_name: p.bank_name ?? null,
    bank_institution_number: p.institution_number ?? null,
    bank_transit_number: p.transit_number ?? null,
    bank_account_number: p.account_number ?? null,
    bank_swift: p.swift ?? null,
    bank_address: p.bank_address ?? null,
    bank_branch_phone: null,
    bank_instructions: null,
  }
}

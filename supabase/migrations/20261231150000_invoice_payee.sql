-- An invoice can be paid directly to someone other than the company (for example a reimbursement).
-- Only adds one optional column; existing invoices keep it empty and are unchanged.
-- get_public_invoice already returns every invoice column, so the Pay Now page receives it without changes.
alter table public.invoices add column if not exists payee jsonb;
comment on column public.invoices.payee is 'Paid directly to this person instead of the company: {name, note, etransfer_email, bank_name, institution_number, transit_number, account_number, swift, bank_address, cheque}';

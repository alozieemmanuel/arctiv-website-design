-- Adds the bank branch phone (RBC asks for it on wires) and exposes it to the public Pay Now page with the other
-- bank details. Additive only: one new nullable column; public_company() returns the same keys plus this one.
alter table public.company_settings add column if not exists bank_branch_phone text;

create or replace function public.public_company()
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select jsonb_build_object(
    'company_name', company_name, 'legal_name', legal_name, 'tagline', tagline, 'email', email, 'phone', phone,
    'website', website, 'address_line', address_line, 'city', city, 'province', province,
    'postal_code', postal_code, 'hst_number', hst_number, 'logo_url', logo_url,
    'card_payments_enabled', card_payments_enabled, 'etransfer_enabled', etransfer_enabled,
    'etransfer_email', etransfer_email, 'etransfer_instructions', etransfer_instructions,
    'cheque_enabled', cheque_enabled, 'cheque_payable_to', cheque_payable_to, 'consumer_notice', consumer_notice,
    'emergency_notice', emergency_notice)
  || case when bank_transfer_enabled then jsonb_build_object(
    'bank_transfer_enabled', true, 'bank_account_name', bank_account_name, 'bank_name', bank_name,
    'bank_institution_number', bank_institution_number, 'bank_transit_number', bank_transit_number,
    'bank_account_number', bank_account_number, 'bank_swift', bank_swift, 'bank_address', bank_address,
    'bank_branch_phone', bank_branch_phone, 'bank_instructions', bank_instructions)
    else jsonb_build_object('bank_transfer_enabled', false) end
  from company_settings where id = 1;
$function$;

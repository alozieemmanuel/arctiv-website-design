-- More property / client types for work authorizations and certificates.
-- Researched against Canadian and US restoration paperwork: homeowners, condo unit owners vs. the
-- corporation, landlords and tenants, commercial owners, managed properties, co-ops and institutions.

alter table public.documents drop constraint if exists documents_variant_check;
alter table public.documents add constraint documents_variant_check
  check (variant in ('private','condo_unit','condo','landlord','tenant','commercial','managed','coop','institutional'));

alter table public.clients drop constraint if exists clients_type_check;
alter table public.clients add constraint clients_type_check
  check (type in ('private_owner','condo_unit_owner','condo_corporation','landlord','tenant','commercial',
                  'property_manager','coop','institutional','insurer','other'));

-- Client roles that must sign before a document counts as signed (Arctiv countersigns separately)
create or replace function public.required_client_roles(p_kind text, p_variant text, p_data jsonb)
returns text[] language sql immutable set search_path = public as $$
  select case
    when p_variant = 'condo' and p_kind = 'certificate' then array['property_manager']
    when p_variant = 'condo' then array['corporation_rep']
    when p_variant in ('commercial','managed','coop','institutional') then array['signatory']
    when p_variant = 'tenant' and coalesce(p_data->>'landlord_consent', 'false')::boolean then array['tenant','landlord']
    when p_variant = 'tenant' then array['tenant']
    when coalesce(p_data->>'owner2_required', 'false')::boolean then array['owner1','owner2']
    else array['owner1'] end;
$$;

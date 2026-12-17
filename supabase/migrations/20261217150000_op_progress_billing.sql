-- CEO feedback: overhead & profit, job types, progress billing, emergency work notice
-- ════════════════════════════════════════════════════════════════════════════

-- Invoices & estimates: overhead and profit on the line-items subtotal, before HST
alter table public.invoices
  add column if not exists overhead_pct numeric(5,2) not null default 0,
  add column if not exists profit_pct numeric(5,2) not null default 0,
  add column if not exists overhead_total numeric(12,2) not null default 0,
  add column if not exists profit_total numeric(12,2) not null default 0,
  -- Estimates: how the approved amount is billed (e.g. 50% deposit, 40% progress, 10% final)
  add column if not exists payment_schedule jsonb not null default '[]'::jsonb,
  -- Invoices: which stage of the estimate's schedule this invoice bills
  add column if not exists billing_stage text,
  add column if not exists stage_pct numeric(5,2);

do $$ begin
  alter table public.invoices add constraint invoices_billing_stage_check
    check (billing_stage is null or billing_stage in ('deposit','progress','final'));
exception when duplicate_object then null; end $$;

-- Projects: what kind of work it is, who pays, and the Xactimate file it relates to
alter table public.projects
  add column if not exists job_type text,
  add column if not exists payer_type text,
  add column if not exists xactimate_ref text;

do $$ begin
  alter table public.projects add constraint projects_job_type_check
    check (job_type is null or job_type in ('emergency','repairs','renovation'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.projects add constraint projects_payer_type_check
    check (payer_type is null or payer_type in ('private','corporate','insurance'));
exception when duplicate_object then null; end $$;

-- Company defaults
alter table public.company_settings
  add column if not exists default_overhead_pct numeric(5,2) not null default 10,
  add column if not exists default_profit_pct numeric(5,2) not null default 5,
  add column if not exists deposit_threshold numeric(12,2) not null default 50000,
  add column if not exists large_deposit_pct numeric(5,2) not null default 25,
  add column if not exists private_deposit_pct numeric(5,2) not null default 50,
  add column if not exists private_progress_pct numeric(5,2) not null default 40,
  add column if not exists private_final_pct numeric(5,2) not null default 10,
  add column if not exists emergency_notice text default 'You asked Arctiv to begin work immediately to protect your property from further damage. Emergency work is usually completed within 3 to 7 days, so it may be finished before any cancellation period ends. If you cancel, you remain responsible for the emergency work already performed and the materials and equipment already supplied, at the rates set out in this authorization. Repairs or rebuilding after the emergency phase are covered by a separate written estimate.';

-- Totals: overhead and profit apply to the line-items subtotal (after any discount);
-- HST applies to the subtotal plus overhead and profit.
create or replace function public.compute_invoice_totals()
returns trigger language plpgsql as $$
declare
  item jsonb;
  sub numeric := 0;
  taxable numeric := 0;
  line numeric;
  disc numeric := 0;
  base numeric := 0;
  share numeric := 1;
begin
  for item in select * from jsonb_array_elements(coalesce(new.items, '[]'::jsonb)) loop
    line := round(coalesce((item->>'qty')::numeric, 0) * coalesce((item->>'rate')::numeric, 0), 2);
    sub := sub + line;
    if coalesce((item->>'taxable')::boolean, true) then taxable := taxable + line; end if;
  end loop;
  if new.discount_type = 'percent' then
    disc := round(sub * coalesce(new.discount_value, 0) / 100, 2);
  else
    disc := least(coalesce(new.discount_value, 0), sub);
  end if;
  if sub > 0 then share := taxable / sub; end if;
  base := sub - disc;
  new.subtotal := round(sub, 2);
  new.discount_total := disc;
  new.overhead_total := round(base * coalesce(new.overhead_pct, 0) / 100, 2);
  new.profit_total := round(base * coalesce(new.profit_pct, 0) / 100, 2);
  new.tax_total := round((base + new.overhead_total + new.profit_total) * share * coalesce(new.tax_rate, 0) / 100, 2);
  new.total := base + new.overhead_total + new.profit_total + new.tax_total;
  new.holdback_total := round(new.total * coalesce(new.holdback_pct, 0) / 100, 2);
  new.balance := greatest(new.total - new.holdback_total - coalesce(new.amount_paid, 0), 0);
  return new;
end $$;

-- The public signing page needs the emergency notice too
create or replace function public.public_company()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'company_name', company_name, 'legal_name', legal_name, 'tagline', tagline, 'email', email, 'phone', phone,
    'website', website, 'address_line', address_line, 'city', city, 'province', province,
    'postal_code', postal_code, 'hst_number', hst_number, 'logo_url', logo_url,
    'card_payments_enabled', card_payments_enabled, 'etransfer_enabled', etransfer_enabled,
    'etransfer_email', etransfer_email, 'etransfer_instructions', etransfer_instructions,
    'cheque_enabled', cheque_enabled, 'cheque_payable_to', cheque_payable_to, 'consumer_notice', consumer_notice,
    'emergency_notice', emergency_notice)
  from company_settings where id = 1;
$$;

-- The public pay page shows the work authorization an invoice is billed under
create or replace function public.get_public_invoice(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  inv public.invoices;
begin
  select * into inv from invoices where public_token = p_token and status <> 'draft';
  if inv.id is null then return null; end if;
  if inv.viewed_at is null then
    update invoices set viewed_at = now(),
      status = case when status = 'sent' then 'viewed' else status end
    where id = inv.id returning * into inv;
    insert into activity(entity_type, entity_id, action, message, actor)
    values (inv.kind, inv.id, 'viewed', initcap(inv.kind) || ' ' || inv.number || ' was viewed by the client', 'client');
  end if;
  return jsonb_build_object(
    'invoice', to_jsonb(inv) - 'created_by',
    'company', public_company(),
    'project', (select jsonb_build_object('job_number', job_number, 'name', name, 'loss_address', loss_address,
                 'claim_number', claim_number, 'insurer', insurer, 'job_type', job_type, 'xactimate_ref', xactimate_ref)
                from projects where id = inv.project_id),
    'authorization', (select jsonb_build_object('number', number, 'signed_at', signed_at) from documents
                where project_id = inv.project_id and inv.project_id is not null and kind = 'work_authorization'
                  and status = 'signed' order by signed_at desc limit 1),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('amount', amount, 'method', method, 'paid_at', paid_at) order by paid_at)
                 from payments where invoice_id = inv.id), '[]'::jsonb)
  );
end $$;

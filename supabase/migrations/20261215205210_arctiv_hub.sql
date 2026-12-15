-- ════════════════════════════════════════════════════════════════════════════
-- Arctiv Hub — invoicing, work authorizations, certificates, CRM
-- ════════════════════════════════════════════════════════════════════════════
create extension if not exists pgcrypto;

-- ─── Staff ──────────────────────────────────────────────────────────────────
create table if not exists public.staff (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'member' check (role in ('owner','admin','member')),
  active boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where id = auth.uid() and active);
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where id = auth.uid() and active and role in ('owner','admin'));
$$;

-- New auth users: the very first user becomes owner. Anyone on @arctiv.ca is
-- activated automatically. Everyone else waits for an admin to activate them.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  first_user boolean;
begin
  select not exists (select 1 from public.staff) into first_user;
  insert into public.staff (id, email, full_name, role, active)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    case when first_user then 'owner' else 'member' end,
    first_user or lower(new.email) like '%@arctiv.ca'
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─── Company settings (single row) ──────────────────────────────────────────
create table if not exists public.company_settings (
  id int primary key default 1 check (id = 1),
  company_name text not null default 'Arctiv',
  legal_name text default 'Arctiv',
  tagline text default 'Emergency Restoration · Reconstruction · Renovation',
  email text default 'contact@arctiv.ca',
  phone text default '+1 (437) 476 2407',
  website text default 'arctiv.ca',
  address_line text default '',
  city text default 'Toronto',
  province text default 'ON',
  postal_code text default '',
  hst_number text default '',
  logo_url text default 'https://arctiv.ca/dashboard/arctiv_logo.png',
  app_url text default 'https://arctiv.ca/dashboard',
  -- numbering
  invoice_prefix text not null default 'INV-',
  estimate_prefix text not null default 'EST-',
  wa_prefix text not null default 'WA-',
  cos_prefix text not null default 'COS-',
  job_prefix text not null default 'AR-',
  next_invoice int not null default 1001,
  next_estimate int not null default 1001,
  next_wa int not null default 1001,
  next_cos int not null default 1001,
  next_job int not null default 101,
  -- invoicing defaults
  default_tax_rate numeric(6,3) not null default 13,
  default_terms_days int not null default 15,
  default_invoice_notes text default 'Thank you for trusting Arctiv with your property.',
  default_invoice_terms text default 'Payment is due by the date shown. Overdue balances may be subject to interest of 1.5% per month (18% per annum).',
  default_estimate_terms text default 'This estimate is valid for 30 days. Pricing may change if hidden damage is discovered once work begins; any change will be approved in writing before work proceeds.',
  -- payments
  card_payments_enabled boolean not null default true,
  etransfer_enabled boolean not null default true,
  etransfer_email text default 'contact@arctiv.ca',
  etransfer_instructions text default 'Send an Interac e-Transfer to contact@arctiv.ca and include the invoice number in the message. Auto-deposit is enabled.',
  cheque_enabled boolean not null default true,
  cheque_payable_to text default 'Arctiv',
  -- documents
  consumer_notice text default 'You may cancel this agreement at any time during the period that ends ten (10) days after the day you receive a written copy of the agreement. You do not need a reason to cancel. If work begins during this period, you may be responsible for reasonable compensation for work and materials provided. To cancel, notify Arctiv in writing at contact@arctiv.ca.',
  -- reminders
  reminders_enabled boolean not null default true,
  reminder_days_before int not null default 3,
  reminder_days_after int[] not null default '{1,7,14}',
  email_signature text default 'The Arctiv Team' || chr(10) || '+1 (437) 476 2407 · contact@arctiv.ca · arctiv.ca',
  updated_at timestamptz not null default now()
);
insert into public.company_settings (id) values (1) on conflict do nothing;

-- ─── Clients ────────────────────────────────────────────────────────────────
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'private_owner'
    check (type in ('private_owner','condo_corporation','property_manager','insurer','commercial','other')),
  name text not null,
  corporation_number text,
  management_company text,
  contact_name text,
  contact_title text,
  email text,
  phone text,
  address_line text,
  city text,
  province text default 'ON',
  postal_code text,
  notes text,
  tags text[] not null default '{}',
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Inquiries (from website) ───────────────────────────────────────────────
create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text,
  phone text,
  service text,
  urgency text,
  message text,
  address text,
  source text not null default 'website',
  status text not null default 'new' check (status in ('new','contacted','scheduled','quoted','won','lost','spam')),
  notes text,
  client_id uuid references public.clients(id) on delete set null,
  project_id uuid,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─── Projects / jobs ────────────────────────────────────────────────────────
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  job_number text unique,
  name text not null,
  client_id uuid references public.clients(id) on delete set null,
  status text not null default 'active' check (status in ('lead','active','on_hold','completed','closed')),
  service_type text,
  loss_address text,
  loss_type text,
  date_of_loss date,
  start_date date,
  completion_date date,
  claim_number text,
  policy_number text,
  insurer text,
  adjuster_name text,
  adjuster_email text,
  adjuster_phone text,
  deductible numeric(12,2),
  po_number text,
  contract_value numeric(12,2),
  notes text,
  inquiry_id uuid references public.inquiries(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.inquiries drop constraint if exists inquiries_project_id_fkey;
alter table public.inquiries add constraint inquiries_project_id_fkey
  foreign key (project_id) references public.projects(id) on delete set null;

-- ─── Invoices & estimates ───────────────────────────────────────────────────
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'invoice' check (kind in ('invoice','estimate')),
  number text,
  status text not null default 'draft'
    check (status in ('draft','sent','viewed','partial','paid','void','accepted','declined','converted')),
  client_id uuid references public.clients(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  bill_to jsonb not null default '{}',
  issue_date date not null default current_date,
  due_date date,
  po_number text,
  items jsonb not null default '[]',
  discount_type text not null default 'amount' check (discount_type in ('amount','percent')),
  discount_value numeric(12,2) not null default 0,
  tax_rate numeric(6,3) not null default 13,
  holdback_pct numeric(5,2) not null default 0,
  deposit_pct numeric(5,2) not null default 0,
  subtotal numeric(12,2) not null default 0,
  discount_total numeric(12,2) not null default 0,
  tax_total numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  holdback_total numeric(12,2) not null default 0,
  amount_paid numeric(12,2) not null default 0,
  balance numeric(12,2) not null default 0,
  notes text,
  terms text,
  allow_card boolean not null default true,
  allow_etransfer boolean not null default true,
  public_token uuid not null default gen_random_uuid() unique,
  source_estimate_id uuid references public.invoices(id) on delete set null,
  sent_at timestamptz,
  viewed_at timestamptz,
  paid_at timestamptz,
  accepted_at timestamptz,
  accepted_by text,
  acceptance_signature text,
  last_reminder_at timestamptz,
  reminders_enabled boolean not null default true,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kind, number)
);

-- ─── Payments ───────────────────────────────────────────────────────────────
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  amount numeric(12,2) not null check (amount <> 0),
  method text not null default 'etransfer'
    check (method in ('card','etransfer','cheque','cash','insurer','bank_transfer','other')),
  reference text,
  paid_at date not null default current_date,
  notes text,
  stripe_session_id text unique,
  stripe_payment_intent text,
  created_at timestamptz not null default now()
);

-- ─── Signed documents: work authorizations & certificates ──────────────────
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('work_authorization','certificate')),
  variant text not null default 'private' check (variant in ('condo','private')),
  number text,
  status text not null default 'draft' check (status in ('draft','sent','viewed','signed','void')),
  client_id uuid references public.clients(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  data jsonb not null default '{}',
  signer_email text,
  public_token uuid not null default gen_random_uuid() unique,
  sent_at timestamptz,
  viewed_at timestamptz,
  signed_at timestamptz,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kind, number)
);

create table if not exists public.signatures (
  id uuid primary key default gen_random_uuid(),
  document_id uuid references public.documents(id) on delete cascade,
  invoice_id uuid references public.invoices(id) on delete cascade,
  role text not null,
  name text not null,
  title text,
  method text not null default 'drawn' check (method in ('drawn','typed')),
  image text not null,
  signed_at timestamptz not null default now(),
  ip text,
  user_agent text,
  created_at timestamptz not null default now(),
  check (document_id is not null or invoice_id is not null)
);
create unique index if not exists signatures_doc_role on public.signatures(document_id, role) where document_id is not null;

-- ─── Activity & email log ───────────────────────────────────────────────────
create table if not exists public.activity (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid,
  action text not null,
  message text not null,
  actor text,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists activity_created on public.activity(created_at desc);

create table if not exists public.email_log (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  subject text not null,
  entity_type text,
  entity_id uuid,
  status text not null default 'sent',
  error text,
  created_at timestamptz not null default now()
);

-- ════════════════════════════════════════════════════════════════════════════
-- Triggers
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['clients','inquiries','projects','invoices','documents','company_settings'] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$s', t);
    execute format('create trigger touch_%1$s before update on public.%1$s for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- Sequential numbering from company_settings
create or replace function public.assign_number()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  s public.company_settings;
begin
  if TG_TABLE_NAME = 'projects' then
    if new.job_number is null or new.job_number = '' then
      update company_settings set next_job = next_job + 1 where id = 1 returning * into s;
      new.job_number := s.job_prefix || to_char(now(), 'YY') || '-' || lpad((s.next_job - 1)::text, 3, '0');
    end if;
    return new;
  end if;
  if new.number is not null and new.number <> '' then return new; end if;
  if TG_TABLE_NAME = 'invoices' and new.kind = 'invoice' then
    update company_settings set next_invoice = next_invoice + 1 where id = 1 returning * into s;
    new.number := s.invoice_prefix || (s.next_invoice - 1);
  elsif TG_TABLE_NAME = 'invoices' then
    update company_settings set next_estimate = next_estimate + 1 where id = 1 returning * into s;
    new.number := s.estimate_prefix || (s.next_estimate - 1);
  elsif new.kind = 'work_authorization' then
    update company_settings set next_wa = next_wa + 1 where id = 1 returning * into s;
    new.number := s.wa_prefix || (s.next_wa - 1);
  else
    update company_settings set next_cos = next_cos + 1 where id = 1 returning * into s;
    new.number := s.cos_prefix || (s.next_cos - 1);
  end if;
  return new;
end $$;

drop trigger if exists number_invoices on public.invoices;
create trigger number_invoices before insert on public.invoices for each row execute function public.assign_number();
drop trigger if exists number_documents on public.documents;
create trigger number_documents before insert on public.documents for each row execute function public.assign_number();
drop trigger if exists number_projects on public.projects;
create trigger number_projects before insert on public.projects for each row execute function public.assign_number();

-- Server-side totals so the amount charged can never be tampered with client-side
create or replace function public.compute_invoice_totals()
returns trigger language plpgsql as $$
declare
  item jsonb;
  sub numeric := 0;
  taxable numeric := 0;
  line numeric;
  disc numeric := 0;
  ratio numeric := 1;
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
  if sub > 0 then ratio := (sub - disc) / sub; end if;
  new.subtotal := round(sub, 2);
  new.discount_total := disc;
  new.tax_total := round(taxable * ratio * coalesce(new.tax_rate, 0) / 100, 2);
  new.total := new.subtotal - new.discount_total + new.tax_total;
  new.holdback_total := round(new.total * coalesce(new.holdback_pct, 0) / 100, 2);
  new.balance := greatest(new.total - new.holdback_total - coalesce(new.amount_paid, 0), 0);
  return new;
end $$;

drop trigger if exists invoice_totals on public.invoices;
create trigger invoice_totals before insert or update on public.invoices
  for each row execute function public.compute_invoice_totals();

-- Payments roll up into invoice paid amount / status
create or replace function public.rollup_payments()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  inv_id uuid := coalesce(new.invoice_id, old.invoice_id);
  paid numeric;
  inv public.invoices;
begin
  select coalesce(sum(amount), 0) into paid from payments where invoice_id = inv_id;
  select * into inv from invoices where id = inv_id;
  if inv.id is null then return null; end if;
  update invoices set
    amount_paid = paid,
    status = case
      when inv.status in ('void','draft') and paid = 0 then inv.status
      when paid >= (inv.total - inv.holdback_total) and inv.total > 0 then 'paid'
      when paid > 0 then 'partial'
      when inv.viewed_at is not null then 'viewed'
      when inv.sent_at is not null then 'sent'
      else inv.status end,
    paid_at = case when paid >= (inv.total - inv.holdback_total) and inv.total > 0 then coalesce(inv.paid_at, now()) else null end
  where id = inv_id;
  return null;
end $$;

drop trigger if exists payments_rollup on public.payments;
create trigger payments_rollup after insert or update or delete on public.payments
  for each row execute function public.rollup_payments();

-- ════════════════════════════════════════════════════════════════════════════
-- Row-level security: staff only. Public access goes through the functions below.
-- ════════════════════════════════════════════════════════════════════════════
do $$
declare t text;
begin
  foreach t in array array['clients','inquiries','projects','invoices','payments','documents','signatures','activity','email_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists staff_all on public.%I', t);
    execute format('create policy staff_all on public.%I for all to authenticated using (public.is_staff()) with check (public.is_staff())', t);
  end loop;
end $$;

alter table public.company_settings enable row level security;
drop policy if exists settings_read on public.company_settings;
create policy settings_read on public.company_settings for select to authenticated using (public.is_staff());
drop policy if exists settings_write on public.company_settings;
create policy settings_write on public.company_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

alter table public.staff enable row level security;
drop policy if exists staff_read on public.staff;
create policy staff_read on public.staff for select to authenticated using (id = auth.uid() or public.is_staff());
drop policy if exists staff_admin on public.staff;
create policy staff_admin on public.staff for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- ════════════════════════════════════════════════════════════════════════════
-- Public functions (anon) — accessed only with an unguessable token
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.public_company()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'company_name', company_name, 'legal_name', legal_name, 'tagline', tagline, 'email', email, 'phone', phone,
    'website', website, 'address_line', address_line, 'city', city, 'province', province,
    'postal_code', postal_code, 'hst_number', hst_number, 'logo_url', logo_url,
    'card_payments_enabled', card_payments_enabled, 'etransfer_enabled', etransfer_enabled,
    'etransfer_email', etransfer_email, 'etransfer_instructions', etransfer_instructions,
    'cheque_enabled', cheque_enabled, 'cheque_payable_to', cheque_payable_to, 'consumer_notice', consumer_notice)
  from company_settings where id = 1;
$$;

create or replace function public.request_ip()
returns text language sql stable as $$
  select split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1);
$$;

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
                 'claim_number', claim_number, 'insurer', insurer) from projects where id = inv.project_id),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('amount', amount, 'method', method, 'paid_at', paid_at) order by paid_at)
                 from payments where invoice_id = inv.id), '[]'::jsonb)
  );
end $$;

create or replace function public.respond_to_estimate(p_token uuid, p_accept boolean, p_name text, p_signature text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare inv public.invoices;
begin
  select * into inv from invoices where public_token = p_token and kind = 'estimate'
    and status in ('sent','viewed');
  if inv.id is null then raise exception 'This estimate can no longer be updated'; end if;
  if p_accept and (coalesce(trim(p_name), '') = '' or coalesce(p_signature, '') = '') then
    raise exception 'Name and signature are required';
  end if;
  update invoices set
    status = case when p_accept then 'accepted' else 'declined' end,
    accepted_at = now(), accepted_by = p_name,
    acceptance_signature = case when p_accept then p_signature else null end
  where id = inv.id;
  if p_accept then
    insert into signatures(invoice_id, role, name, image, ip, user_agent)
    values (inv.id, 'client', p_name, p_signature, request_ip(),
            current_setting('request.headers', true)::json->>'user-agent');
  end if;
  insert into activity(entity_type, entity_id, action, message, actor)
  values ('estimate', inv.id, case when p_accept then 'accepted' else 'declined' end,
          'Estimate ' || inv.number || ' was ' || case when p_accept then 'accepted' else 'declined' end || ' by ' || coalesce(nullif(p_name, ''), 'the client'), 'client');
  return get_public_invoice(p_token);
end $$;

-- Roles that the client must sign for each document variant
create or replace function public.required_client_roles(p_kind text, p_variant text, p_data jsonb)
returns text[] language sql immutable as $$
  select case
    when p_variant = 'condo' and p_kind = 'certificate' then array['property_manager']
    when p_variant = 'condo' then array['corporation_rep']
    when coalesce(p_data->>'owner2_required', 'false')::boolean then array['owner1','owner2']
    else array['owner1'] end;
$$;

create or replace function public.get_public_document(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.documents;
begin
  select * into d from documents where public_token = p_token and status <> 'draft';
  if d.id is null then return null; end if;
  if d.viewed_at is null then
    update documents set viewed_at = now(), status = case when status = 'sent' then 'viewed' else status end
    where id = d.id returning * into d;
    insert into activity(entity_type, entity_id, action, message, actor)
    values (d.kind, d.id, 'viewed', d.number || ' was opened by the client', 'client');
  end if;
  return jsonb_build_object(
    'document', to_jsonb(d) - 'created_by',
    'company', public_company(),
    'required_roles', to_jsonb(required_client_roles(d.kind, d.variant, d.data)),
    'signatures', coalesce((select jsonb_agg(jsonb_build_object('role', role, 'name', name, 'title', title,
                    'image', image, 'signed_at', signed_at, 'method', method)) from signatures where document_id = d.id), '[]'::jsonb)
  );
end $$;

create or replace function public.sign_public_document(p_token uuid, p_role text, p_name text, p_title text, p_image text, p_method text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  d public.documents;
  req text[];
  done int;
begin
  select * into d from documents where public_token = p_token and status in ('sent','viewed');
  if d.id is null then raise exception 'This document is not open for signing'; end if;
  req := required_client_roles(d.kind, d.variant, d.data);
  if not (p_role = any(req)) then raise exception 'Invalid signer role'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(p_image, '') = '' then raise exception 'Name and signature are required'; end if;
  if length(p_image) > 400000 then raise exception 'Signature image too large'; end if;
  insert into signatures(document_id, role, name, title, method, image, ip, user_agent)
  values (d.id, p_role, trim(p_name), nullif(trim(coalesce(p_title, '')), ''), coalesce(p_method, 'drawn'), p_image, request_ip(),
          current_setting('request.headers', true)::json->>'user-agent')
  on conflict (document_id, role) where document_id is not null do nothing;
  select count(*) into done from signatures where document_id = d.id and role = any(req);
  insert into activity(entity_type, entity_id, action, message, actor)
  values (d.kind, d.id, 'signed', d.number || ' was signed by ' || trim(p_name), 'client');
  if done >= array_length(req, 1) then
    update documents set status = 'signed', signed_at = now() where id = d.id;
  end if;
  return get_public_document(p_token);
end $$;

-- Website inquiry intake (used if the edge function is not deployed)
create or replace function public.submit_inquiry(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid; recent int;
begin
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Name is required'; end if;
  select count(*) into recent from inquiries
    where lower(email) = lower(p->>'email') and created_at > now() - interval '1 hour';
  if recent >= 5 then raise exception 'Too many submissions'; end if;
  insert into inquiries(name, email, phone, service, urgency, message, address, source, metadata)
  values (left(p->>'name', 200), left(p->>'email', 200), left(p->>'phone', 50), left(p->>'service', 100),
          left(p->>'urgency', 50), left(p->>'message', 5000), left(p->>'address', 300),
          coalesce(nullif(p->>'source', ''), 'website'), jsonb_build_object('submitted_at', p->>'submittedAt', 'ip', request_ip()))
  returning id into new_id;
  insert into activity(entity_type, entity_id, action, message, actor)
  values ('inquiry', new_id, 'created', 'New ' || coalesce(nullif(p->>'urgency', ''), 'website') || ' inquiry from ' || (p->>'name'), 'website');
  return new_id;
end $$;

revoke all on function public.get_public_invoice(uuid) from public;
revoke all on function public.respond_to_estimate(uuid, boolean, text, text) from public;
revoke all on function public.get_public_document(uuid) from public;
revoke all on function public.sign_public_document(uuid, text, text, text, text, text) from public;
revoke all on function public.submit_inquiry(jsonb) from public;
grant execute on function public.get_public_invoice(uuid) to anon, authenticated;
grant execute on function public.respond_to_estimate(uuid, boolean, text, text) to anon, authenticated;
grant execute on function public.get_public_document(uuid) to anon, authenticated;
grant execute on function public.sign_public_document(uuid, text, text, text, text, text) to anon, authenticated;
grant execute on function public.submit_inquiry(jsonb) to anon, authenticated;

-- ─── Realtime for live dashboard updates ────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.inquiries, public.invoices, public.payments, public.documents, public.activity;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

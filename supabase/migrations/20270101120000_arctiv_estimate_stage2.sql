-- Arctiv Estimate, Stage 2: price baselines and the .arctiv file.
-- Adds only: two new tables, two new price-book columns, new functions and one new trigger.
-- Nothing already stored is changed.

-- 1) Price evidence -----------------------------------------------------------
-- Prices that insurers approved or paid, that clients accepted or paid, and supplier quotes.
-- Kept for Arctiv's own pricing; never shown to clients.
create table if not exists public.price_observations (
  id uuid primary key default gen_random_uuid(),
  price_item_id uuid references public.price_items(id) on delete set null,
  code text,
  name text not null,
  unit text,
  rate numeric(12,2) not null check (rate >= 0),
  source text not null check (source in ('insurer', 'client', 'supplier')),
  event text not null check (event in ('accepted', 'paid', 'change', 'quote')),
  party text,
  invoice_id uuid references public.invoices(id) on delete set null,
  line_id text,
  observed_on date not null default current_date,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create unique index if not exists price_observations_once
  on public.price_observations(invoice_id, line_id, event)
  where event in ('accepted', 'paid') and invoice_id is not null and line_id is not null;
create index if not exists price_observations_item on public.price_observations(price_item_id);
create index if not exists price_observations_code on public.price_observations(lower(coalesce(code, name)));
alter table public.price_observations enable row level security;
drop policy if exists staff_all on public.price_observations;
create policy staff_all on public.price_observations for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- 2) Statistics Canada building construction price index, Toronto, residential ----------
-- Table 18-10-0289-01, by trade division. Filled by the price-index function.
create table if not exists public.price_indexes (
  division text not null,
  ref_period date not null,
  value numeric(8,1) not null,
  released_on date,
  vector_id text,
  fetched_at timestamptz not null default now(),
  primary key (division, ref_period)
);
alter table public.price_indexes enable row level security;
drop policy if exists staff_read on public.price_indexes;
create policy staff_read on public.price_indexes for select to authenticated using (public.is_staff());

-- Which trade index a price follows, and the index quarter its price was set against
alter table public.price_items add column if not exists index_division text;
alter table public.price_items add column if not exists index_period date;

-- 3) Record prices when an estimate is accepted or an invoice is paid ------------------
create or replace function public.record_prices_for(inv public.invoices)
returns integer language plpgsql security definer set search_path = public as $$
declare v_src text; v_party text; v_event text; v_on date; v_n integer;
begin
  if inv.billing_stage is not null then return 0; end if;
  if inv.kind = 'estimate' and inv.status in ('accepted', 'converted') then v_event := 'accepted';
  elsif inv.kind = 'invoice' and inv.status = 'paid' then v_event := 'paid';
  else return 0; end if;
  -- Who pays, the same rule as the hub: set on the job, or an insurance job when it has an insurer or claim number
  select case when v_ins then 'insurer' else 'client' end, case when v_ins then coalesce(nullif(trim(x.insurer), ''), 'Insurer') end
    into v_src, v_party
    from (select p.insurer, (p.payer_type = 'insurance' or (p.payer_type is null and (nullif(trim(p.insurer), '') is not null or nullif(trim(p.claim_number), '') is not null))) as v_ins
            from public.projects p where p.id = inv.project_id) x;
  v_src := coalesce(v_src, 'client');
  v_party := coalesce(v_party, nullif(trim(inv.bill_to->>'name'), ''), 'Client');
  v_on := coalesce(case when v_event = 'paid' then inv.paid_at::date else inv.accepted_at::date end, inv.issue_date, current_date);
  insert into public.price_observations (price_item_id, code, name, unit, rate, source, event, party, invoice_id, line_id, observed_on)
  select (select pi.id from public.price_items pi
           where (nullif(it->>'code', '') is not null and pi.code = it->>'code')
              or (lower(trim(pi.name)) = lower(trim(it->>'description')) and coalesce(pi.unit, '') = coalesce(it->>'unit', ''))
           order by (pi.code is not distinct from (it->>'code')) desc limit 1),
         nullif(it->>'code', ''), left(trim(it->>'description'), 300), nullif(it->>'unit', ''),
         round((it->>'rate')::numeric, 2), v_src, v_event, v_party, inv.id, it->>'id', v_on
    from jsonb_array_elements(coalesce(inv.items, '[]'::jsonb)) it
   where coalesce(trim(it->>'description'), '') <> ''
     and (it->>'rate') ~ '^[0-9]+(\.[0-9]+)?$' and (it->>'rate')::numeric > 0
  on conflict (invoice_id, line_id, event) where event in ('accepted', 'paid') and invoice_id is not null and line_id is not null do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.record_prices_for(public.invoices) from public, anon, authenticated;

create or replace function public.record_price_observations()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    begin
      perform public.record_prices_for(new);
    exception when others then
      -- Never block saving an invoice because of this
      raise warning 'record_price_observations: %', sqlerrm;
    end;
  end if;
  return new;
end $$;
drop trigger if exists record_prices on public.invoices;
create trigger record_prices after update of status on public.invoices
  for each row execute function public.record_price_observations();

-- Past accepted estimates and paid invoices
do $$ declare r public.invoices; begin
  for r in select * from public.invoices where (kind = 'estimate' and status in ('accepted', 'converted')) or (kind = 'invoice' and status = 'paid') loop
    perform public.record_prices_for(r);
  end loop;
end $$;

-- 4) The .arctiv file: a sealed estimate only the hub can open -----------------------
-- AES-256 with a key held in the Vault. Any change to the file makes it unreadable.
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'arctiv_file_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'arctiv_file_key', 'Seals .arctiv estimate files');
  end if;
end $$;

create or replace function public.export_arctiv_file(p_id uuid)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_inv public.invoices; v_key text; v_payload jsonb;
begin
  if not public.is_staff() then raise exception 'Not authorized'; end if;
  select * into v_inv from public.invoices where id = p_id and kind = 'estimate';
  if not found then raise exception 'Estimate not found'; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'arctiv_file_key';
  v_payload := jsonb_build_object(
    'format', 'arctiv-estimate', 'version', 1, 'exported_at', now(),
    'exported_by', (select email from auth.users where id = auth.uid()),
    'company', (select company_name from public.company_settings where id = 1),
    'fingerprint', public.estimate_fingerprint(p_id),
    'estimate', to_jsonb(v_inv) - 'public_token' - 'acceptance_signature',
    'client', (select jsonb_build_object('id', c.id, 'name', c.name) from public.clients c where c.id = v_inv.client_id),
    'project', (select jsonb_build_object('id', p.id, 'name', p.name, 'job_number', p.job_number, 'claim_number', p.claim_number, 'insurer', p.insurer) from public.projects p where p.id = v_inv.project_id));
  insert into public.activity (entity_type, entity_id, action, message, actor)
  values ('estimate', p_id, 'arctiv_file', 'Arctiv file exported for ' || v_inv.number, 'staff');
  return 'ARCTIV-ESTIMATE/1' || E'\n' || encode(pgp_sym_encrypt(v_payload::text, v_key, 'cipher-algo=aes256'), 'base64');
end $$;

create or replace function public.read_arctiv_file(p_data text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_key text; v_json jsonb;
begin
  if not public.is_staff() then raise exception 'Not authorized'; end if;
  if p_data is null or length(p_data) > 8000000 or left(p_data, 17) <> 'ARCTIV-ESTIMATE/1' then
    raise exception 'not_arctiv_file';
  end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'arctiv_file_key';
  begin
    v_json := pgp_sym_decrypt(decode(regexp_replace(substr(p_data, 18), '\s', '', 'g'), 'base64'), v_key)::jsonb;
  exception when others then
    raise exception 'not_genuine';
  end;
  return v_json;
end $$;
revoke all on function public.export_arctiv_file(uuid) from public, anon;
revoke all on function public.read_arctiv_file(text) from public, anon;
grant execute on function public.export_arctiv_file(uuid) to authenticated;
grant execute on function public.read_arctiv_file(text) to authenticated;

-- 5) Check Statistics Canada for a new quarter every Monday, 10:17 AM Toronto (15:17 UTC) ----
select cron.unschedule('arctiv-price-index') where exists (select 1 from cron.job where jobname = 'arctiv-price-index');
select cron.schedule('arctiv-price-index', '17 15 * * 1', $job$
  select net.http_post(
    url := 'https://ujsyjjfpqpacqeqfgpgo.supabase.co/functions/v1/price-index',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'arctiv_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
$job$);

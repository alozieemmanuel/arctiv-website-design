-- Operations suite: price book & estimating from measurements, floor plans, time clock,
-- equipment tracking, referral sources, automations and the Quo phone integration.
-- ════════════════════════════════════════════════════════════════════════════

-- Referral source on each job (who sent us the work)
alter table public.projects
  add column if not exists referral_source text,
  add column if not exists referred_by text;

-- Price book: Arctiv's own unit prices. Each item says how its quantity is measured
-- (basis) so an estimate can be built straight from the room measurements.
create table if not exists public.price_items (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'General',
  name text not null check (length(btrim(name)) > 0),
  description text,
  unit text not null default 'ea',
  rate numeric(12,2) not null default 0,
  basis text not null default 'manual'
    check (basis in ('manual','floor_sf','wall_sf','ceiling_sf','perimeter_lf','flood_cut_sf','room','days')),
  waste_pct numeric(5,2) not null default 0,
  taxable boolean not null default true,
  active boolean not null default true,
  source text not null default 'manual' check (source in ('manual','history','starter')),
  times_used int not null default 0,
  last_used date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);

-- Floor plan: one row per room with its measurements (feet). x/y place it on the sketch.
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  level text not null default 'Main floor',
  length_ft numeric(8,2) not null default 0,
  width_ft numeric(8,2) not null default 0,
  height_ft numeric(6,2) not null default 8,
  area_sf numeric(10,2),            -- set for irregular rooms, otherwise length x width
  openings_sf numeric(8,2) not null default 0,
  doors int not null default 0,
  windows int not null default 0,
  flood_cut_ft numeric(5,2) not null default 0,
  affected boolean not null default true,
  x_ft numeric(8,2) not null default 0,
  y_ft numeric(8,2) not null default 0,
  source text not null default 'manual' check (source in ('manual','scan')),
  notes text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists rooms_project_idx on public.rooms (project_id);

-- Plan files: scans and sketches from any app (RoomPlan JSON, magicplan PDF, images, ESX…)
create table if not exists public.plan_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  path text not null,
  name text not null,
  source text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists plan_files_project_idx on public.plan_files (project_id);

-- Time clock
alter table public.crew add column if not exists hourly_cost numeric(8,2);
create table if not exists public.time_entries (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crew(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  clock_in timestamptz not null default now(),
  clock_out timestamptz,
  break_min int not null default 0,
  notes text,
  in_lat numeric(9,6), in_lng numeric(9,6),
  out_lat numeric(9,6), out_lng numeric(9,6),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  check (clock_out is null or clock_out >= clock_in)
);
create unique index if not exists time_entries_one_open on public.time_entries (crew_id) where clock_out is null;
create index if not exists time_entries_project_idx on public.time_entries (project_id);
create index if not exists time_entries_in_idx on public.time_entries (clock_in);

-- Equipment and where it has been
create table if not exists public.equipment (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  kind text not null default 'dehumidifier'
    check (kind in ('dehumidifier','air_mover','air_scrubber','heater','moisture_meter','generator','other')),
  asset_tag text,
  serial text,
  status text not null default 'available' check (status in ('available','on_job','maintenance','retired')),
  daily_rate numeric(10,2) not null default 0,
  project_id uuid references public.projects(id) on delete set null,
  placed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create table if not exists public.equipment_moves (
  id uuid primary key default gen_random_uuid(),
  equipment_id uuid not null references public.equipment(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  placed_at timestamptz not null,
  removed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists equipment_moves_project_idx on public.equipment_moves (project_id);

-- Automations: settings live on company_settings, every send is logged once
alter table public.company_settings
  add column if not exists automations jsonb not null default '{}'::jsonb,
  add column if not exists google_review_url text,
  add column if not exists quo_phone_number text,
  add column if not exists quo_connected_at timestamptz,
  add column if not exists quo_webhook_id text;

create table if not exists public.automation_log (
  id uuid primary key default gen_random_uuid(),
  automation text not null,
  key text not null unique,
  entity_type text,
  entity_id uuid,
  status text not null default 'sent' check (status in ('sent','skipped','failed')),
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists automation_log_created_idx on public.automation_log (created_at desc);

-- Phone (Quo): calls and texts arrive by webhook and are matched to clients and jobs
create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  quo_id text unique,
  direction text not null default 'incoming' check (direction in ('incoming','outgoing')),
  status text not null default 'ringing',
  external_number text,
  quo_number text,
  client_id uuid references public.clients(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  inquiry_id uuid references public.inquiries(id) on delete set null,
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  completed_at timestamptz,
  duration_sec int,
  recording_url text,
  voicemail_url text,
  voicemail_transcript text,
  transcript jsonb,
  summary jsonb,
  next_steps jsonb,
  quo_link text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists calls_started_idx on public.calls (started_at desc);
create index if not exists calls_client_idx on public.calls (client_id);

create table if not exists public.text_messages (
  id uuid primary key default gen_random_uuid(),
  quo_id text unique,
  direction text not null check (direction in ('incoming','outgoing')),
  status text,
  external_number text,
  quo_number text,
  body text not null default '',
  client_id uuid references public.clients(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  sent_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists text_messages_client_idx on public.text_messages (client_id, created_at desc);

-- Find the client (and their latest open job) for a phone number: compares the last 10 digits
create or replace function public.match_phone(p text)
returns table (client_id uuid, project_id uuid, inquiry_id uuid)
language sql stable security definer set search_path = public as $$
  with d as (select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10) as n),
  c as (
    select cl.id from clients cl, d
    where length(d.n) = 10 and right(regexp_replace(coalesce(cl.phone, ''), '\D', '', 'g'), 10) = d.n
    order by cl.created_at desc limit 1),
  i as (
    select q.id from inquiries q, d
    where length(d.n) = 10 and right(regexp_replace(coalesce(q.phone, ''), '\D', '', 'g'), 10) = d.n
    order by q.created_at desc limit 1)
  select (select id from c),
         (select pr.id from projects pr where pr.client_id = (select id from c)
            order by (pr.status in ('completed','closed')), pr.created_at desc limit 1),
         (select id from i);
$$;
revoke execute on function public.match_phone(text) from public, anon, authenticated;
grant execute on function public.match_phone(text) to service_role;

-- Integration keys (Quo) are kept in Vault, written and read only by the server
create or replace function public.set_integration_secret(p_name text, p_value text)
returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if p_name not in ('quo_api_key', 'quo_webhook_key') then raise exception 'Unknown secret'; end if;
  select id into sid from vault.secrets where name = p_name;
  if p_value is null or p_value = '' then
    if sid is not null then delete from vault.secrets where id = sid; end if;
  elsif sid is null then
    perform vault.create_secret(p_value, p_name, 'Arctiv Hub integration key');
  else
    perform vault.update_secret(sid, p_value);
  end if;
end $$;
create or replace function public.get_integration_secret(p_name text)
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = p_name and p_name in ('quo_api_key', 'quo_webhook_key') limit 1;
$$;
revoke execute on function public.set_integration_secret(text, text) from public, anon, authenticated;
revoke execute on function public.get_integration_secret(text) from public, anon, authenticated;
grant execute on function public.set_integration_secret(text, text) to service_role;
grant execute on function public.get_integration_secret(text) to service_role;

-- updated_at, row-level security and API grants, like the other staff tables
do $$
declare t text;
begin
  foreach t in array array['price_items','rooms','plan_files','time_entries','equipment','equipment_moves','automation_log','calls','text_messages'] loop
    if t not in ('plan_files','equipment_moves','automation_log') then
      execute format('drop trigger if exists touch_%1$s on public.%1$s', t);
      execute format('create trigger touch_%1$s before update on public.%1$s for each row execute function public.touch_updated_at()', t);
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists staff_all on public.%I', t);
    execute format('create policy staff_all on public.%I for all to authenticated using (public.is_staff()) with check (public.is_staff())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;

-- Live incoming-call pop-ups and new texts in the Hub
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'calls') then
    alter publication supabase_realtime add table public.calls;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'text_messages') then
    alter publication supabase_realtime add table public.text_messages;
  end if;
end $$;

-- Plan files from scanning apps: JSON (RoomPlan), USDZ, DXF and ZIP alongside images and PDF
update storage.buckets
set allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf',
  'application/json','model/vnd.usdz+zip','application/zip','application/dxf','image/vnd.dxf','application/octet-stream']
where id = 'job-files';

-- Automations run every hour (pg_cron → run-automations, same Vault secret as the reminders)
select cron.unschedule('arctiv-automations') where exists (select 1 from cron.job where jobname = 'arctiv-automations');
select cron.schedule('arctiv-automations', '7 * * * *', $job$
  select net.http_post(
    url := 'https://ujsyjjfpqpacqeqfgpgo.supabase.co/functions/v1/run-automations',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'arctiv_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
$job$);

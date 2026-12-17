-- Field operations: crew & scheduling, field documentation & drying logs, job costing
-- ════════════════════════════════════════════════════════════════════════════

-- Crew: the people who go to job sites. They don't need a Hub login.
create table if not exists public.crew (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  trade text,
  phone text,
  email text,
  staff_id uuid references public.staff(id) on delete set null,
  color text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz
);

-- Visits: scheduled site work for a job, with the crew assigned
create table if not exists public.visits (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete cascade,
  title text not null,
  visit_type text not null default 'mitigation'
    check (visit_type in ('emergency','mitigation','monitoring','repairs','inspection','other')),
  start_at timestamptz not null,
  end_at timestamptz,
  crew_ids uuid[] not null default '{}',
  status text not null default 'scheduled' check (status in ('scheduled','in_progress','done','cancelled')),
  address text,
  notes text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists visits_start_idx on public.visits (start_at);
create index if not exists visits_project_idx on public.visits (project_id);

-- Job photos (files live in the private job-files bucket)
create table if not exists public.job_photos (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  path text not null,
  room text,
  caption text,
  taken_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists job_photos_project_idx on public.job_photos (project_id);

-- Daily drying log, one row per room per visit:
-- atmospheric conditions, equipment on site and moisture readings
create table if not exists public.drying_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  log_date date not null default current_date,
  room text not null,
  temp numeric(5,1),
  rh numeric(5,1),
  dehumidifiers int not null default 0,
  air_movers int not null default 0,
  air_scrubbers int not null default 0,
  heaters int not null default 0,
  -- [{ "material": "Drywall", "location": "North wall, 12in", "value": 28, "goal": 12 }]
  readings jsonb not null default '[]'::jsonb,
  technician text,
  notes text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists drying_logs_project_idx on public.drying_logs (project_id, log_date);

-- Job costs
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  spent_on date not null default current_date,
  category text not null default 'materials'
    check (category in ('materials','labour','subcontractor','equipment','disposal','permits','travel','other')),
  vendor text,
  description text,
  amount numeric(12,2) not null default 0,
  tax numeric(12,2) not null default 0,
  paid_with text,
  receipt_path text,
  notes text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
create index if not exists expenses_project_idx on public.expenses (project_id);

-- Company settings: temperature unit for drying logs, internal labour cost for job costing
alter table public.company_settings
  add column if not exists temp_unit text not null default 'F' check (temp_unit in ('C','F')),
  add column if not exists labour_cost_rate numeric(8,2) not null default 0;

-- updated_at, row-level security and API grants, the same as the other staff tables
do $$
declare t text;
begin
  foreach t in array array['crew','visits','job_photos','drying_logs','expenses'] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$s', t);
    if t <> 'job_photos' then
      execute format('create trigger touch_%1$s before update on public.%1$s for each row execute function public.touch_updated_at()', t);
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists staff_all on public.%I', t);
    execute format('create policy staff_all on public.%I for all to authenticated using (public.is_staff()) with check (public.is_staff())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;

-- Private bucket for job photos and receipts; staff only
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-files', 'job-files', false, 15728640, array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict (id) do nothing;

drop policy if exists job_files_staff_read on storage.objects;
create policy job_files_staff_read on storage.objects for select to authenticated
  using (bucket_id = 'job-files' and public.is_staff());
drop policy if exists job_files_staff_insert on storage.objects;
create policy job_files_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'job-files' and public.is_staff());
drop policy if exists job_files_staff_update on storage.objects;
create policy job_files_staff_update on storage.objects for update to authenticated
  using (bucket_id = 'job-files' and public.is_staff()) with check (bucket_id = 'job-files' and public.is_staff());
drop policy if exists job_files_staff_delete on storage.objects;
create policy job_files_staff_delete on storage.objects for delete to authenticated
  using (bucket_id = 'job-files' and public.is_staff());

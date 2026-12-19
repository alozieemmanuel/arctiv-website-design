-- Client portal: every client gets a private link to follow their jobs (progress, visits, updates,
-- photos, documents to sign and invoices to pay). The link is the only key, like the pay/sign links.

alter table public.clients
  add column if not exists portal_token uuid not null default gen_random_uuid(),
  add column if not exists portal_sent_at timestamptz,
  add column if not exists portal_viewed_at timestamptz;
create unique index if not exists clients_portal_token_key on public.clients (portal_token);

-- Staff choose which site photos the client can see (all of them by default)
alter table public.job_photos add column if not exists client_visible boolean not null default true;

-- Short progress updates written for the client ("Drying is complete, drywall goes up Monday")
create table if not exists public.client_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  message text not null check (length(btrim(message)) > 0),
  author_name text,
  emailed_at timestamptz,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists client_updates_project_idx on public.client_updates (project_id, created_at desc);
alter table public.client_updates enable row level security;
drop policy if exists staff_all on public.client_updates;
create policy staff_all on public.client_updates for all to authenticated using (public.is_staff()) with check (public.is_staff());
grant select, insert, update, delete on public.client_updates to authenticated, service_role;

-- Everything the client's page shows, for one portal link. Only that client's own jobs, and only
-- what is meant for clients: no drafts, voided documents, internal notes, costs or crew details.
create or replace function public.get_client_portal(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare c public.clients;
begin
  select * into c from clients where portal_token = p_token;
  if c.id is null then return null; end if;

  if c.portal_viewed_at is null or c.portal_viewed_at < now() - interval '6 hours' then
    insert into activity (entity_type, entity_id, action, message, actor)
    values ('client', c.id, 'viewed', c.name || ' opened their client portal', 'client');
  end if;
  update clients set portal_viewed_at = now() where id = c.id;

  return jsonb_build_object(
    'company', public_company(),
    'client', jsonb_build_object('name', c.name, 'contact_name', c.contact_name, 'type', c.type),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'job_number', p.job_number, 'name', p.name, 'status', p.status, 'job_type', p.job_type,
        'service_type', p.service_type, 'loss_address', p.loss_address, 'loss_type', p.loss_type,
        'date_of_loss', p.date_of_loss, 'start_date', p.start_date, 'completion_date', p.completion_date,
        'insurer', p.insurer, 'claim_number', p.claim_number, 'created_at', p.created_at,
        'documents', coalesce((
          select jsonb_agg(jsonb_build_object('kind', d.kind, 'number', d.number, 'status', d.status,
                   'sent_at', d.sent_at, 'signed_at', d.signed_at, 'token', d.public_token) order by d.created_at)
          from documents d where d.project_id = p.id and d.status not in ('draft', 'void')), '[]'::jsonb),
        'invoices', coalesce((
          select jsonb_agg(jsonb_build_object('kind', i.kind, 'number', i.number, 'status', i.status,
                   'issue_date', i.issue_date, 'due_date', i.due_date, 'total', i.total, 'balance', i.balance,
                   'billing_stage', i.billing_stage, 'token', i.public_token) order by i.issue_date, i.created_at)
          from invoices i where i.project_id = p.id and i.status not in ('draft', 'void')), '[]'::jsonb),
        'visits', coalesce((
          select jsonb_agg(jsonb_build_object('title', v.title, 'visit_type', v.visit_type, 'start_at', v.start_at,
                   'end_at', v.end_at, 'status', v.status,
                   'crew', (select coalesce(jsonb_agg(split_part(cr.name, ' ', 1) order by cr.name), '[]'::jsonb)
                            from crew cr where cr.id = any (v.crew_ids))) order by v.start_at)
          from visits v where v.project_id = p.id and v.status <> 'cancelled'), '[]'::jsonb),
        'photos', coalesce((
          select jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.path, 'room', ph.room, 'caption', ph.caption,
                   'taken_at', ph.taken_at) order by ph.taken_at desc)
          from job_photos ph where ph.project_id = p.id and ph.client_visible), '[]'::jsonb),
        'updates', coalesce((
          select jsonb_agg(jsonb_build_object('message', u.message, 'author', u.author_name, 'created_at', u.created_at)
                   order by u.created_at desc)
          from client_updates u where u.project_id = p.id), '[]'::jsonb),
        'drying', (select jsonb_build_object('days', count(distinct l.log_date), 'areas', count(distinct l.room),
                     'first', min(l.log_date), 'last', max(l.log_date))
                   from drying_logs l where l.project_id = p.id)
      ) order by (p.status in ('completed', 'closed')), p.created_at desc)
      from projects p where p.client_id = c.id), '[]'::jsonb)
  );
end $$;

revoke all on function public.get_client_portal(uuid) from public;
grant execute on function public.get_client_portal(uuid) to anon, authenticated, service_role;

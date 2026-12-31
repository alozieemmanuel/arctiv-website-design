-- Arctiv Estimate, stage 1. Only adds: new columns (empty for existing rows), one new table and new functions.
-- No existing row, column, policy or function is changed.

-- Price book: Arctiv code, usual activity, the unit price split, and the insurer's code for the same work
alter table public.price_items
  add column if not exists code text,
  add column if not exists activity text check (activity in ('+', '-', '&', 'R', 'I', 'M')),
  add column if not exists material_rate numeric(12,2),
  add column if not exists labour_rate numeric(12,2),
  add column if not exists equipment_rate numeric(12,2),
  add column if not exists xact_code text;

-- Changes asked for through an estimate's secure link (adjuster, owner or property manager)
create table if not exists public.estimate_changes (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  item_id text,
  item_label text,
  current_qty numeric,
  current_rate numeric(12,2),
  proposed_qty numeric,
  proposed_rate numeric(12,2),
  remove_line boolean not null default false,
  comment text not null check (length(comment) between 1 and 2000),
  author_name text not null check (length(author_name) between 1 and 120),
  author_role text,
  status text not null default 'open' check (status in ('open', 'accepted', 'declined')),
  reply text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists estimate_changes_invoice_idx on public.estimate_changes (invoice_id);
alter table public.estimate_changes enable row level security;
drop policy if exists staff_all on public.estimate_changes;
create policy staff_all on public.estimate_changes for all to authenticated using (public.is_staff()) with check (public.is_staff());
grant select, insert, update, delete on public.estimate_changes to authenticated, service_role;

-- The link holder reads the requests on that estimate (their own and others', with Arctiv's replies)
create or replace function public.get_estimate_changes(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(c) - 'invoice_id' order by c.created_at), '[]'::jsonb)
  from public.estimate_changes c
  join public.invoices i on i.id = c.invoice_id
  where i.public_token = p_token and i.kind = 'estimate';
$$;

-- The link holder asks for a change on one line (or a general comment). Only while the estimate is open.
create or replace function public.propose_estimate_change(
  p_token uuid, p_item_id text, p_qty numeric, p_rate numeric, p_remove boolean,
  p_comment text, p_name text, p_role text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  inv public.invoices;
  line jsonb;
  c public.estimate_changes;
begin
  select * into inv from public.invoices where public_token = p_token and kind = 'estimate';
  if inv.id is null or inv.status not in ('draft', 'sent', 'viewed') then
    raise exception 'This estimate is no longer open for changes';
  end if;
  if coalesce(trim(p_comment), '') = '' or coalesce(trim(p_name), '') = '' then
    raise exception 'Your name and a comment are needed';
  end if;
  if (select count(*) from public.estimate_changes where invoice_id = inv.id and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Too many requests on this estimate in the last hour';
  end if;
  if p_item_id is not null then
    select x into line from jsonb_array_elements(inv.items) x where x->>'id' = p_item_id;
    if line is null then raise exception 'That line is no longer on the estimate'; end if;
  end if;
  insert into public.estimate_changes (invoice_id, item_id, item_label, current_qty, current_rate, proposed_qty, proposed_rate, remove_line, comment, author_name, author_role)
  values (
    inv.id, p_item_id,
    case when line is null then null else concat_ws(' · ', nullif(line->>'room', ''), line->>'description') end,
    (line->>'qty')::numeric, (line->>'rate')::numeric,
    case when coalesce(p_remove, false) then null else p_qty end,
    case when coalesce(p_remove, false) then null else p_rate end,
    coalesce(p_remove, false), left(trim(p_comment), 2000), left(trim(p_name), 120), left(nullif(trim(p_role), ''), 60)
  ) returning * into c;
  insert into public.activity (entity_type, entity_id, action, message, actor)
  values ('estimate', inv.id, 'change_requested',
    format('%s%s asked for a change on %s%s', c.author_name, coalesce(' (' || c.author_role || ')', ''), inv.number, coalesce(': ' || (line->>'description'), '')), 'client');
  return to_jsonb(c) - 'invoice_id';
end $$;

-- The estimate's fingerprint: the same text the hub hashes (number, one line per item, total), first 16 hex of SHA-256
create or replace function public.estimate_fingerprint(p_id uuid)
returns text language sql stable security definer set search_path = public, extensions as $$
  select upper(regexp_replace(left(encode(sha256(convert_to(
    i.number || coalesce((
      select string_agg(E'\n' || concat_ws('|',
        coalesce(x->>'code', ''), coalesce(x->>'activity', ''), coalesce(x->>'room', ''), coalesce(x->>'description', ''),
        coalesce(nullif(x->>'qty', ''), '0'), coalesce(x->>'unit', ''), coalesce(nullif(x->>'rate', ''), '0')), '' order by n)
      from jsonb_array_elements(i.items) with ordinality as t(x, n)), '')
    || E'\n' || to_char(i.total, 'FM999999999990.00'), 'UTF8')), 'hex'), 16), '(.{4})(?!$)', '\1-', 'g'))
  from public.invoices i where i.id = p_id and i.kind = 'estimate';
$$;

revoke all on function public.get_estimate_changes(uuid) from public;
revoke all on function public.propose_estimate_change(uuid, text, numeric, numeric, boolean, text, text, text) from public;
revoke all on function public.estimate_fingerprint(uuid) from public;
grant execute on function public.get_estimate_changes(uuid) to anon, authenticated;
grant execute on function public.propose_estimate_change(uuid, text, numeric, numeric, boolean, text, text, text) to anon, authenticated;
grant execute on function public.estimate_fingerprint(uuid) to anon, authenticated;

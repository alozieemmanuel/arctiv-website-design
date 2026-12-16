-- ════════════════════════════════════════════════════════════════════════════
-- Team invitations, ownership rules and member removal
-- ════════════════════════════════════════════════════════════════════════════

-- 1) Track whether a member has finished joining
alter table public.staff
  add column if not exists invited_at timestamptz,
  add column if not exists invited_by uuid references auth.users(id) on delete set null,
  add column if not exists joined_at timestamptz;
update public.staff set joined_at = created_at where joined_at is null and invited_at is null;

-- 2) Pending invitations. Written only by the `team` edge function (service role).
create table if not exists public.staff_invites (
  email text primary key,
  full_name text,
  role text not null check (role in ('owner','admin','member')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.staff_invites enable row level security;
revoke all on public.staff_invites from anon, authenticated;
grant all on public.staff_invites to service_role;

-- 3) New auth users: an invited email gets its invited role and immediate access.
--    Otherwise the existing rule applies (@arctiv.ca auto-approved, first owner bootstrap).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  is_arctiv boolean := lower(coalesce(new.email, '')) like '%@arctiv.ca';
  no_owner boolean;
  inv public.staff_invites;
begin
  select * into inv from public.staff_invites where email = lower(new.email);
  if inv.email is not null then
    insert into public.staff (id, email, full_name, role, active, invited_at, invited_by)
    values (new.id, new.email,
            coalesce(nullif(trim(inv.full_name), ''), new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
            inv.role, true, now(), inv.invited_by)
    on conflict (id) do nothing;
    delete from public.staff_invites where email = inv.email;
    return new;
  end if;
  select not exists (select 1 from public.staff where role = 'owner') into no_owner;
  insert into public.staff (id, email, full_name, role, active, joined_at)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    case when is_arctiv and no_owner then 'owner' else 'member' end,
    is_arctiv,
    now()
  )
  on conflict (id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 4) Guard role and access changes:
--    - nobody changes their own role or access
--    - only an owner can grant, change or remove the owner role
--    - there is always at least one active owner who has joined
create or replace function public.staff_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  me text;
  changing boolean := tg_op = 'DELETE' or new.role is distinct from old.role or new.active is distinct from old.active;
  losing_owner boolean;
begin
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.email := old.email;
    new.created_at := old.created_at;
  end if;
  if not changing then return coalesce(new, old); end if;

  if auth.uid() is not null then
    if old.id = auth.uid() then raise exception 'You can''t change your own role or access. Ask another owner.'; end if;
    select role into me from public.staff where id = auth.uid() and active;
    if me is null or me not in ('owner','admin') then raise exception 'Only an owner or admin can manage the team'; end if;
    if me <> 'owner' and (old.role = 'owner' or (tg_op = 'UPDATE' and new.role = 'owner')) then
      raise exception 'Only an owner can change who is an owner';
    end if;
  end if;

  losing_owner := old.role = 'owner' and old.active and old.joined_at is not null
    and (tg_op = 'DELETE' or new.role <> 'owner' or not new.active);
  if losing_owner and not exists (
    select 1 from public.staff where id <> old.id and role = 'owner' and active and joined_at is not null
  ) then
    raise exception 'Arctiv Hub needs at least one active owner. Make someone else an owner first.';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.staff_guard() from public, anon, authenticated;
drop trigger if exists staff_guard on public.staff;
create trigger staff_guard before update or delete on public.staff
  for each row execute function public.staff_guard();

-- Staff may only change name, role and access through the API
revoke update on public.staff from authenticated;
grant update (full_name, role, active) on public.staff to authenticated;

-- 5) Invited members finish joining: set their name and mark them as joined
create or replace function public.complete_invite(p_full_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  update public.staff
     set full_name = coalesce(nullif(trim(p_full_name), ''), full_name),
         joined_at = coalesce(joined_at, now())
   where id = auth.uid();
end $$;
revoke execute on function public.complete_invite(text) from public, anon;
grant execute on function public.complete_invite(text) to authenticated;

-- 6) Removing a member keeps the records they created
alter table public.clients drop constraint if exists clients_created_by_fkey,
  add constraint clients_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;
alter table public.invoices drop constraint if exists invoices_created_by_fkey,
  add constraint invoices_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;
alter table public.documents drop constraint if exists documents_created_by_fkey,
  add constraint documents_created_by_fkey foreign key (created_by) references auth.users(id) on delete set null;

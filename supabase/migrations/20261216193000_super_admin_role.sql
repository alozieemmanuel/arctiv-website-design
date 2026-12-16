-- ════════════════════════════════════════════════════════════════════════════
-- Four access levels: owner > super_admin > admin > member
--   owner        the company account; only an owner can grant or remove ownership
--   super_admin  every right except changing or removing an owner
--   admin        settings, all jobs, and managing admins and members
--   member       day-to-day work
-- Nobody can grant a level above their own or change someone above them.
-- ════════════════════════════════════════════════════════════════════════════

alter table public.staff drop constraint if exists staff_role_check;
alter table public.staff add constraint staff_role_check check (role in ('owner','super_admin','admin','member'));
alter table public.staff_invites drop constraint if exists staff_invites_role_check;
alter table public.staff_invites add constraint staff_invites_role_check check (role in ('owner','super_admin','admin','member'));

create or replace function public.role_rank(p_role text)
returns int language sql immutable as $$
  select case p_role when 'owner' then 4 when 'super_admin' then 3 when 'admin' then 2 when 'member' then 1 else 0 end;
$$;
grant execute on function public.role_rank(text) to authenticated, service_role;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where id = auth.uid() and active and role in ('owner','super_admin','admin'));
$$;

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
    if old.id = auth.uid() then raise exception 'You can''t change your own role or access. Ask an owner or super admin.'; end if;
    select role into me from public.staff where id = auth.uid() and active;
    if me is null or role_rank(me) < 2 then raise exception 'Only an owner or admin can manage the team'; end if;
    if role_rank(old.role) > role_rank(me) or (tg_op = 'UPDATE' and role_rank(new.role) > role_rank(me)) then
      raise exception 'You can''t give or change a role above your own';
    end if;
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

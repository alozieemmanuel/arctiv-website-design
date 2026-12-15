-- 1) Safer bootstrap: only an @arctiv.ca account can become the first owner or be
--    auto-approved. Anyone else signs up as an inactive member and waits for an admin.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  is_arctiv boolean := lower(coalesce(new.email, '')) like '%@arctiv.ca';
  no_owner boolean;
begin
  select not exists (select 1 from public.staff where role = 'owner') into no_owner;
  insert into public.staff (id, email, full_name, role, active)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    case when is_arctiv and no_owner then 'owner' else 'member' end,
    is_arctiv
  )
  on conflict (id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 2) Daily payment reminders: pg_cron → send-reminders edge function.
--    The shared secret is generated inside the database and kept in Vault;
--    the function verifies it through verify_cron_secret (service_role only).
create extension if not exists pg_net;
create extension if not exists pg_cron;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'arctiv_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'arctiv_cron_secret', 'Shared secret for the send-reminders job');
  end if;
end $$;

create or replace function public.verify_cron_secret(p text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p, '') <> '' and exists (
    select 1 from vault.decrypted_secrets where name = 'arctiv_cron_secret' and decrypted_secret = p);
$$;
revoke execute on function public.verify_cron_secret(text) from public, anon, authenticated;
grant execute on function public.verify_cron_secret(text) to service_role;

-- 9:00 AM Toronto (14:00 UTC) every day
select cron.unschedule('arctiv-reminders') where exists (select 1 from cron.job where jobname = 'arctiv-reminders');
select cron.schedule('arctiv-reminders', '0 14 * * *', $job$
  select net.http_post(
    url := 'https://ujsyjjfpqpacqeqfgpgo.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'arctiv_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
$job$);

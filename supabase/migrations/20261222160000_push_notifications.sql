-- Push notifications: phones and computers that turned on notifications get an alert for
-- new inquiries, missed calls, texts, signatures, estimate replies, payments and access
-- requests, even when Arctiv Hub is closed or nobody is signed in.

-- 1) Devices that turned notifications on (one row per browser, owned by the person who turned it on)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;
drop policy if exists "own push subscriptions" on public.push_subscriptions;
create policy "own push subscriptions" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "remove own push subscriptions" on public.push_subscriptions;
create policy "remove own push subscriptions" on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

-- Saving goes through this function so a shared browser moves to whoever turned it on last
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'Not allowed'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception 'Invalid subscription';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, created_at = now();
end $$;
revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- 2) Keys: the push signing key is made by the push-notify function itself and kept in Vault
create or replace function public.set_integration_secret(p_name text, p_value text)
returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if p_name not in ('quo_api_key', 'quo_webhook_key', 'vapid_keys') then raise exception 'Unknown secret'; end if;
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
  where name = p_name and p_name in ('quo_api_key', 'quo_webhook_key', 'vapid_keys', 'push_hook_key') limit 1;
$$;
revoke execute on function public.set_integration_secret(text, text) from public, anon, authenticated;
revoke execute on function public.get_integration_secret(text) from public, anon, authenticated;
grant execute on function public.set_integration_secret(text, text) to service_role;
grant execute on function public.get_integration_secret(text) to service_role;

-- Shared key the database uses to call push-notify (random, never leaves the database and the function)
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'push_hook_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'push_hook_key', 'Database to push-notify function');
  end if;
end $$;

-- 3) Every new activity worth an alert is sent to push-notify
create or replace function public.push_on_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if new.action not in ('created', 'missed_call', 'text', 'signed', 'accepted', 'declined', 'paid', 'access_request') then return new; end if;
  if new.actor not in ('website', 'client', 'phone', 'system') then return new; end if;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'push_hook_key' limit 1;
  if k is null then return new; end if;
  perform net.http_post(
    url := 'https://ujsyjjfpqpacqeqfgpgo.supabase.co/functions/v1/push-notify',
    body := jsonb_build_object('activity', to_jsonb(new)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-key', k),
    timeout_milliseconds := 10000
  );
  return new;
exception when others then
  -- An alert must never block the event itself
  return new;
end $$;
revoke execute on function public.push_on_activity() from public, anon, authenticated;
drop trigger if exists push_on_activity on public.activity;
create trigger push_on_activity after insert on public.activity
  for each row execute function public.push_on_activity();

-- 4) Someone signing up who still needs approval shows in the activity feed (and alerts admins)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  first_user boolean;
  approved boolean;
  display text;
begin
  select not exists (select 1 from public.staff) into first_user;
  approved := first_user or lower(new.email) like '%@arctiv.ca';
  display := coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1));
  insert into public.staff (id, email, full_name, role, active)
  values (new.id, new.email, display, case when first_user then 'owner' else 'member' end, approved)
  on conflict (id) do nothing;
  if not approved and not exists (select 1 from public.staff_invites where lower(email) = lower(new.email)) then
    insert into public.activity (entity_type, entity_id, action, message, actor)
    values ('team', new.id, 'access_request', display || ' (' || new.email || ') asked for access to Arctiv Hub', 'system');
  end if;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Spam filter for website contact-form inquiries.
-- Additive only: one new table, new functions. Existing rows, tables and the existing
-- submit_inquiry function are left exactly as they are (the 'spam' status already exists).

-- 1. Senders the team has marked: 'block' sends future messages to Spam, 'allow' always lets them through.
create table if not exists public.inquiry_sender_rules (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('email', 'domain')),
  value text not null check (value = lower(value) and length(value) between 3 and 200),
  action text not null check (action in ('block', 'allow')),
  inquiry_id uuid references public.inquiries(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (kind, value)
);
alter table public.inquiry_sender_rules enable row level security;
drop policy if exists "Staff can read sender rules" on public.inquiry_sender_rules;
create policy "Staff can read sender rules" on public.inquiry_sender_rules for select to authenticated using (public.is_staff());
grant select on public.inquiry_sender_rules to authenticated;
grant select, insert, update, delete on public.inquiry_sender_rules to service_role;

-- 2. Email domains shared by many unrelated people (and our own), which are never blocked as a whole.
create or replace function public.inquiry_domain_is_shared(d text)
returns boolean language sql immutable set search_path = public as $$
  select lower(coalesce(d, '')) = any (array[
    'gmail.com','googlemail.com','outlook.com','outlook.ca','hotmail.com','hotmail.ca','hotmail.co.uk','live.com','live.ca',
    'msn.com','yahoo.com','yahoo.ca','yahoo.co.uk','ymail.com','rocketmail.com','icloud.com','me.com','mac.com','aol.com',
    'protonmail.com','proton.me','pm.me','gmx.com','gmx.net','gmx.de','mail.com','email.com','zoho.com','zohomail.com',
    'yandex.com','yandex.ru','mail.ru','tutanota.com','tuta.io','fastmail.com','hey.com','inbox.com','qq.com','163.com',
    '126.com','naver.com','web.de','orange.fr','free.fr','btinternet.com','comcast.net','verizon.net','att.net',
    'sbcglobal.net','cox.net','rogers.com','bell.net','sympatico.ca','shaw.ca','telus.net','cogeco.ca','videotron.ca',
    'eastlink.ca','sasktel.net','mts.net','teksavvy.com','arctiv.ca'])
    or lower(coalesce(d, '')) ~ '^(yahoo|hotmail|outlook|live|gmx|aol|yandex|gmail)\.[a-z.]+$'
$$;

-- 3. Same checks and limits as submit_inquiry (with variables named so they can't clash with
--    table columns: the old function's "email" variable makes Postgres refuse every submission), plus sender rules and the spam score worked out by
--    the submit-inquiry edge function (p->'spam' = {score, spam, reasons, customer}). Adverts are
--    stored with status 'spam' and no activity entry, so they raise no push alert or bell item.
create or replace function public.submit_inquiry_checked(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  new_id uuid; v_ip text; v_email text; v_dom text;
  rule_email text; rule_domain text;
  is_spam boolean; reasons jsonb; filtered_by text;
begin
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Name is required'; end if;
  v_email := nullif(lower(trim(p->>'email')), '');
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please enter a valid email address'; end if;
  if v_email is null and coalesce(trim(p->>'phone'), '') = '' then raise exception 'Name and email or phone are required'; end if;
  v_ip := coalesce(nullif(p->>'client_ip', ''), request_ip());

  if v_email is not null and (select count(*) from inquiries where lower(inquiries.email) = v_email and created_at > now() - interval '1 hour') >= 5
    then raise exception 'Too many submissions'; end if;
  if v_ip is not null and (select count(*) from inquiries where metadata->>'ip' = v_ip and created_at > now() - interval '1 hour') >= 5
    then raise exception 'Too many submissions'; end if;
  if (select count(*) from inquiries where source = 'website' and created_at > now() - interval '1 hour') >= 60
    then raise exception 'Too many submissions'; end if;

  v_dom := nullif(split_part(coalesce(v_email, ''), '@', 2), '');
  if v_email is not null then
    select action into rule_email from inquiry_sender_rules where kind = 'email' and value = v_email;
  end if;
  if v_dom is not null and not inquiry_domain_is_shared(v_dom) then
    select action into rule_domain from inquiry_sender_rules where kind = 'domain' and value = v_dom;
  end if;

  reasons := case when jsonb_typeof(p->'spam'->'reasons') = 'array' then p->'spam'->'reasons' else '[]'::jsonb end;
  if rule_email = 'allow' then
    is_spam := false; filtered_by := 'allowed_sender';
  elsif rule_email = 'block' then
    is_spam := true; filtered_by := 'blocked_sender'; reasons := '["You marked this sender as spam"]'::jsonb;
  elsif rule_domain = 'block' then
    is_spam := true; filtered_by := 'blocked_domain'; reasons := jsonb_build_array('You marked ' || v_dom || ' as spam');
  else
    is_spam := coalesce(p->'spam'->>'spam', 'false') = 'true';
    filtered_by := case when is_spam then 'filter' end;
  end if;

  insert into inquiries(name, email, phone, service, urgency, message, address, source, status, metadata)
  values (left(trim(p->>'name'), 200), left(v_email, 200), left(p->>'phone', 50), left(p->>'service', 100),
          left(p->>'urgency', 50), left(p->>'message', 5000), left(p->>'address', 300),
          coalesce(nullif(p->>'source', ''), 'website'),
          case when is_spam then 'spam' else 'new' end,
          jsonb_build_object('submitted_at', left(p->>'submittedAt', 40), 'ip', v_ip, 'user_agent', left(p->>'user_agent', 300),
            'spam', jsonb_strip_nulls(jsonb_build_object(
              'score', case when jsonb_typeof(p->'spam'->'score') = 'number' then p->'spam'->'score' end,
              'reasons', reasons,
              'customer', case when jsonb_typeof(p->'spam'->'customer') = 'array' then p->'spam'->'customer' end,
              'filtered_by', filtered_by,
              'checked_at', now()))))
  returning id into new_id;

  if not is_spam then
    insert into activity(entity_type, entity_id, action, message, actor)
    values ('inquiry', new_id, 'created', 'New ' || coalesce(nullif(left(p->>'urgency', 50), ''), 'website') || ' inquiry from ' || left(trim(p->>'name'), 200), 'website');
  end if;
  return jsonb_build_object('id', new_id, 'spam', is_spam);
end $$;
revoke execute on function public.submit_inquiry_checked(jsonb) from public, anon, authenticated;
grant execute on function public.submit_inquiry_checked(jsonb) to service_role;

-- 4. Team actions from the Inquiries page.
-- "Spam": move to Spam and filter this sender, plus their company domain (never a shared one).
create or replace function public.mark_inquiry_spam(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare q inquiries; s_email text; s_dom text; who text; blocked_domain text;
begin
  if not is_staff() then raise exception 'Not allowed'; end if;
  select * into q from inquiries where id = p_id;
  if q.id is null then raise exception 'Inquiry not found'; end if;
  select coalesce(nullif(full_name, ''), staff.email) into who from staff where id = auth.uid();
  s_email := nullif(lower(trim(q.email)), '');
  s_dom := nullif(split_part(coalesce(s_email, ''), '@', 2), '');

  update inquiries set status = 'spam', updated_at = now(),
    metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('spam',
      coalesce(metadata->'spam', '{}'::jsonb) || jsonb_build_object(
        'reasons', jsonb_build_array('Marked as spam by ' || coalesce(who, 'your team')),
        'filtered_by', 'staff', 'marked_by', who, 'marked_at', now(), 'previous_status', q.status))
  where id = p_id;

  if s_email is not null then
    insert into inquiry_sender_rules(kind, value, action, inquiry_id, created_by) values ('email', s_email, 'block', p_id, auth.uid())
    on conflict (kind, value) do update set action = 'block', inquiry_id = excluded.inquiry_id, created_by = excluded.created_by, created_at = now();
  end if;
  if s_dom is not null and not inquiry_domain_is_shared(s_dom) then
    insert into inquiry_sender_rules(kind, value, action, inquiry_id, created_by) values ('domain', s_dom, 'block', p_id, auth.uid())
    on conflict (kind, value) do update set action = 'block', inquiry_id = excluded.inquiry_id, created_by = excluded.created_by, created_at = now();
    blocked_domain := s_dom;
  end if;

  insert into activity(entity_type, entity_id, action, message, actor)
  values ('inquiry', p_id, 'marked_spam', q.name || '''s inquiry was moved to spam by ' || coalesce(who, 'the team'), 'staff');
  return jsonb_build_object('email', s_email, 'domain', blocked_domain);
end $$;

-- "Not spam": back to New, and always let this sender through from now on.
create or replace function public.mark_inquiry_not_spam(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare q inquiries; s_email text; s_dom text; who text;
begin
  if not is_staff() then raise exception 'Not allowed'; end if;
  select * into q from inquiries where id = p_id;
  if q.id is null then raise exception 'Inquiry not found'; end if;
  select coalesce(nullif(full_name, ''), staff.email) into who from staff where id = auth.uid();
  s_email := nullif(lower(trim(q.email)), '');
  s_dom := nullif(split_part(coalesce(s_email, ''), '@', 2), '');

  update inquiries set status = 'new', updated_at = now(),
    metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('spam',
      coalesce(metadata->'spam', '{}'::jsonb) || jsonb_build_object('cleared_by', who, 'cleared_at', now()))
  where id = p_id;

  if s_email is not null then
    insert into inquiry_sender_rules(kind, value, action, inquiry_id, created_by) values ('email', s_email, 'allow', p_id, auth.uid())
    on conflict (kind, value) do update set action = 'allow', inquiry_id = excluded.inquiry_id, created_by = excluded.created_by, created_at = now();
  end if;
  -- A real customer came from this company, so stop filtering the whole domain.
  if s_dom is not null then
    delete from inquiry_sender_rules where kind = 'domain' and value = s_dom and action = 'block';
  end if;

  insert into activity(entity_type, entity_id, action, message, actor)
  values ('inquiry', p_id, 'not_spam', q.name || '''s inquiry was marked as not spam by ' || coalesce(who, 'the team'), 'staff');
  return jsonb_build_object('email', s_email);
end $$;
revoke execute on function public.mark_inquiry_spam(uuid) from public, anon;
revoke execute on function public.mark_inquiry_not_spam(uuid) from public, anon;
grant execute on function public.mark_inquiry_spam(uuid) to authenticated;
grant execute on function public.mark_inquiry_not_spam(uuid) to authenticated;

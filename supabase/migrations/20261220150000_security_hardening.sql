-- Security hardening (pre-launch checklist)

-- 1. The API roles never need TRUNCATE / TRIGGER / REFERENCES on app tables (TRUNCATE also bypasses RLS).
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke truncate, trigger, references on public.%I from anon, authenticated', t.tablename);
  end loop;
end $$;
alter default privileges in schema public revoke truncate, trigger, references on tables from anon, authenticated;

-- 2. Pin search_path on the two functions the linter flagged.
alter function public.compute_invoice_totals() set search_path = public;
alter function public.role_rank(text) set search_path = public;

-- 3. The event-trigger helper is not meant to be called over the API.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- 4. Website contact form: validate input and rate-limit by visitor IP and overall, not only by email.
create or replace function public.submit_inquiry(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid; ip text; email text;
begin
  if coalesce(trim(p->>'name'), '') = '' then raise exception 'Name is required'; end if;
  email := nullif(lower(trim(p->>'email')), '');
  if email is not null and email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please enter a valid email address'; end if;
  if email is null and coalesce(trim(p->>'phone'), '') = '' then raise exception 'Name and email or phone are required'; end if;
  ip := coalesce(nullif(p->>'client_ip', ''), request_ip());

  if email is not null and (select count(*) from inquiries where lower(inquiries.email) = email and created_at > now() - interval '1 hour') >= 5
    then raise exception 'Too many submissions'; end if;
  if ip is not null and (select count(*) from inquiries where metadata->>'ip' = ip and created_at > now() - interval '1 hour') >= 5
    then raise exception 'Too many submissions'; end if;
  if (select count(*) from inquiries where source = 'website' and created_at > now() - interval '1 hour') >= 60
    then raise exception 'Too many submissions'; end if;

  insert into inquiries(name, email, phone, service, urgency, message, address, source, metadata)
  values (left(trim(p->>'name'), 200), left(email, 200), left(p->>'phone', 50), left(p->>'service', 100),
          left(p->>'urgency', 50), left(p->>'message', 5000), left(p->>'address', 300),
          coalesce(nullif(p->>'source', ''), 'website'),
          jsonb_build_object('submitted_at', left(p->>'submittedAt', 40), 'ip', ip, 'user_agent', left(p->>'user_agent', 300)))
  returning id into new_id;
  insert into activity(entity_type, entity_id, action, message, actor)
  values ('inquiry', new_id, 'created', 'New ' || coalesce(nullif(left(p->>'urgency', 50), ''), 'website') || ' inquiry from ' || left(trim(p->>'name'), 200), 'website');
  return new_id;
end $$;
revoke execute on function public.submit_inquiry(jsonb) from public, anon, authenticated;

-- 5. Client-facing signing: cap the size of what a visitor can write.
create or replace function public.respond_to_estimate(p_token uuid, p_accept boolean, p_name text, p_signature text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare inv public.invoices;
begin
  select * into inv from invoices where public_token = p_token and kind = 'estimate' and status in ('sent','viewed');
  if inv.id is null then raise exception 'This estimate can no longer be updated'; end if;
  if p_accept and (coalesce(trim(p_name), '') = '' or coalesce(p_signature, '') = '') then
    raise exception 'Name and signature are required';
  end if;
  if length(coalesce(p_name, '')) > 200 then raise exception 'Name is too long'; end if;
  if length(coalesce(p_signature, '')) > 400000 then raise exception 'Signature image too large'; end if;
  update invoices set
    status = case when p_accept then 'accepted' else 'declined' end,
    accepted_at = now(), accepted_by = nullif(trim(p_name), ''),
    acceptance_signature = case when p_accept then p_signature else null end
  where id = inv.id;
  if p_accept then
    insert into signatures(invoice_id, role, name, image, ip, user_agent)
    values (inv.id, 'client', trim(p_name), p_signature, request_ip(),
            left(current_setting('request.headers', true)::json->>'user-agent', 300));
  end if;
  insert into activity(entity_type, entity_id, action, message, actor)
  values ('estimate', inv.id, case when p_accept then 'accepted' else 'declined' end,
          'Estimate ' || inv.number || ' was ' || case when p_accept then 'accepted' else 'declined' end || ' by ' || coalesce(nullif(trim(p_name), ''), 'the client'), 'client');
  return get_public_invoice(p_token);
end $$;

create or replace function public.sign_public_document(p_token uuid, p_role text, p_name text, p_title text, p_image text, p_method text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.documents; req text[]; done int;
begin
  select * into d from documents where public_token = p_token and status in ('sent','viewed');
  if d.id is null then raise exception 'This document is not open for signing'; end if;
  req := required_client_roles(d.kind, d.variant, d.data);
  if not (p_role = any(req)) then raise exception 'Invalid signer role'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(p_image, '') = '' then raise exception 'Name and signature are required'; end if;
  if length(p_name) > 200 or length(coalesce(p_title, '')) > 200 then raise exception 'Name or title is too long'; end if;
  if length(p_image) > 400000 then raise exception 'Signature image too large'; end if;
  if coalesce(p_method, 'drawn') not in ('drawn', 'typed') then raise exception 'Invalid signing method'; end if;
  insert into signatures(document_id, role, name, title, method, image, ip, user_agent)
  values (d.id, p_role, trim(p_name), nullif(trim(coalesce(p_title, '')), ''), coalesce(p_method, 'drawn'), p_image, request_ip(),
          left(current_setting('request.headers', true)::json->>'user-agent', 300))
  on conflict (document_id, role) where document_id is not null do nothing;
  select count(*) into done from signatures where document_id = d.id and role = any(req);
  insert into activity(entity_type, entity_id, action, message, actor)
  values (d.kind, d.id, 'signed', d.number || ' was signed by ' || trim(p_name), 'client');
  if done >= array_length(req, 1) then
    update documents set status = 'signed', signed_at = now() where id = d.id;
  end if;
  return get_public_document(p_token);
end $$;

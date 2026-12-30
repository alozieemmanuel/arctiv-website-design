-- Client links work as soon as a document exists, drafts included.
-- Arctiv often downloads the PDF and shares it directly, so the Pay Now and signing links printed
-- on a draft must open. Links carry an unguessable token. No data is changed: only these four
-- functions stop treating 'draft' as hidden. Opening a draft records viewed_at; its status stays draft.

create or replace function public.get_public_invoice(p_token uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  inv public.invoices;
begin
  select * into inv from invoices where public_token = p_token;
  if inv.id is null then return null; end if;
  if inv.viewed_at is null then
    update invoices set viewed_at = now(),
      status = case when status = 'sent' then 'viewed' else status end
    where id = inv.id returning * into inv;
    insert into activity(entity_type, entity_id, action, message, actor)
    values (inv.kind, inv.id, 'viewed', initcap(inv.kind) || ' ' || inv.number || ' was viewed by the client', 'client');
  end if;
  return jsonb_build_object(
    'invoice', to_jsonb(inv) - 'created_by',
    'company', public_company(),
    'project', (select jsonb_build_object('job_number', job_number, 'name', name, 'loss_address', loss_address,
                 'claim_number', claim_number, 'insurer', insurer, 'job_type', job_type, 'xactimate_ref', xactimate_ref)
                from projects where id = inv.project_id),
    'authorization', (select jsonb_build_object('number', number, 'signed_at', signed_at) from documents
                where project_id = inv.project_id and inv.project_id is not null and kind = 'work_authorization'
                  and status = 'signed' order by signed_at desc limit 1),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('amount', amount, 'method', method, 'paid_at', paid_at) order by paid_at)
                 from payments where invoice_id = inv.id), '[]'::jsonb)
  );
end $function$;

create or replace function public.get_public_document(p_token uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare d public.documents;
begin
  select * into d from documents where public_token = p_token;
  if d.id is null then return null; end if;
  if d.viewed_at is null then
    update documents set viewed_at = now(), status = case when status = 'sent' then 'viewed' else status end
    where id = d.id returning * into d;
    insert into activity(entity_type, entity_id, action, message, actor)
    values (d.kind, d.id, 'viewed', d.number || ' was opened by the client', 'client');
  end if;
  return jsonb_build_object(
    'document', to_jsonb(d) - 'created_by',
    'company', public_company(),
    'required_roles', to_jsonb(required_client_roles(d.kind, d.variant, d.data)),
    'signatures', coalesce((select jsonb_agg(jsonb_build_object('role', role, 'name', name, 'title', title,
                    'image', image, 'signed_at', signed_at, 'method', method)) from signatures where document_id = d.id), '[]'::jsonb)
  );
end $function$;

create or replace function public.respond_to_estimate(p_token uuid, p_accept boolean, p_name text, p_signature text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare inv public.invoices;
begin
  select * into inv from invoices where public_token = p_token and kind = 'estimate' and status in ('draft','sent','viewed');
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
end $function$;

create or replace function public.sign_public_document(p_token uuid, p_role text, p_name text, p_title text, p_image text, p_method text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare d public.documents; req text[]; done int;
begin
  select * into d from documents where public_token = p_token and status in ('draft','sent','viewed');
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
end $function$;

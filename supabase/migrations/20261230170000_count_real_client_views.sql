-- Client views are recorded only when they are real.
-- While a document is a draft, Arctiv can open, test and share its link freely: nothing is recorded.
-- Once it is marked as sent, the first view by someone who is not signed in to the hub is recorded.
-- Opening a link while signed in to the hub never counts as a client view. No data is changed.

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
  -- A view counts only once the document is out of draft, and never when Arctiv staff open the link.
  if inv.viewed_at is null and inv.status <> 'draft' and not public.is_staff() then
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
  if d.viewed_at is null and d.status <> 'draft' and not public.is_staff() then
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

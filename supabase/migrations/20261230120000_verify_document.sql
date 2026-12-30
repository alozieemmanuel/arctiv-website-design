-- Document verification: the small "Scan to verify" code on every document opens /verify/<code>, which calls this.
-- Returns only what is already printed on that document (type, number, dates, client, location, amount, status), so
-- anyone holding a copy can check it against Arctiv's records. Lookup is by the row's random UUID, which cannot be guessed.
-- Additive only: a new read-only function; no table or row changes.
create or replace function public.verify_document(p_kind text, p_id uuid)
 returns jsonb
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select case p_kind
    when 'i' then (
      select jsonb_build_object(
        'type', case when i.kind = 'estimate' then 'Estimate' else 'Invoice' end,
        'number', i.number, 'issued', i.issue_date, 'due', i.due_date,
        'client', i.bill_to->>'name', 'location', p.loss_address, 'job', p.job_number,
        'total', i.total, 'paid', i.amount_paid, 'balance', i.balance,
        'status', i.status, 'kind', i.kind)
      from invoices i left join projects p on p.id = i.project_id where i.id = p_id)
    when 'd' then (
      select jsonb_build_object(
        'type', case d.kind when 'certificate' then 'Certificate of Satisfaction' when 'work_authorization' then 'Work Authorization' else initcap(replace(d.kind, '_', ' ')) end,
        'number', d.number, 'issued', d.created_at::date, 'signed', d.signed_at,
        'client', c.name, 'location', p.loss_address, 'job', p.job_number,
        'status', d.status, 'kind', d.kind)
      from documents d left join clients c on c.id = d.client_id left join projects p on p.id = d.project_id where d.id = p_id)
    when 'r' then (
      select jsonb_build_object(
        'type', 'Drying Report', 'number', p.job_number, 'issued', p.date_of_loss,
        'client', c.name, 'location', p.loss_address, 'job', p.job_number, 'status', p.status, 'kind', 'drying_report')
      from projects p left join clients c on c.id = p.client_id where p.id = p_id)
  end
  || (select jsonb_build_object('issuer', coalesce(nullif(legal_name, ''), company_name),
       'company', jsonb_build_object('company_name', company_name, 'phone', phone, 'email', email, 'website', website, 'logo_url', logo_url))
     from company_settings where id = 1);
$function$;

revoke all on function public.verify_document(text, uuid) from public;
grant execute on function public.verify_document(text, uuid) to anon, authenticated;

-- Newer Supabase projects don't grant table privileges to the API roles by default.
-- Staff (authenticated) work through RLS (staff_all / settings / staff policies);
-- edge functions use service_role. anon gets NO table access — clients reach
-- invoices and documents only through the token RPCs.
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on
  public.clients, public.inquiries, public.projects, public.invoices, public.payments,
  public.documents, public.signatures, public.activity, public.email_log
  to authenticated;
grant select, update on public.company_settings, public.staff to authenticated;

grant select, insert, update, delete on
  public.clients, public.inquiries, public.projects, public.invoices, public.payments,
  public.documents, public.signatures, public.activity, public.email_log,
  public.company_settings, public.staff
  to service_role;

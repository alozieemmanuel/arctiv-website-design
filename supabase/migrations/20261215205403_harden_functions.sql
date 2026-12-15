-- Hardening (from Supabase security advisor)

-- 1) Fixed search_path on helper/trigger functions
alter function public.required_client_roles(text, text, jsonb) set search_path = public;
alter function public.touch_updated_at() set search_path = public;
alter function public.compute_invoice_totals() set search_path = public;
alter function public.request_ip() set search_path = public;

-- 2) Trigger functions are never called over the API (triggers don't need EXECUTE)
revoke execute on function public.assign_number() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.rollup_payments() from public, anon, authenticated;

-- 3) Internal helpers: only used inside other SECURITY DEFINER functions
revoke execute on function public.public_company() from public, anon, authenticated;

-- 4) Staff checks are used by RLS policies for signed-in users only
revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_admin() to authenticated;

-- 5) Website inquiries go through the submit-inquiry edge function (service role),
--    which also enforces the honeypot — no direct anonymous RPC.
revoke execute on function public.submit_inquiry(jsonb) from public, anon, authenticated;

-- Intentionally public (unguessable-token links for clients):
--   get_public_invoice, respond_to_estimate, get_public_document, sign_public_document

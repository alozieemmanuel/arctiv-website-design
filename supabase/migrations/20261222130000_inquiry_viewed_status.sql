-- Inquiries move from 'new' to 'viewed' the first time someone on the team opens them,
-- so the sidebar count only shows inquiries nobody has looked at yet.
alter table public.inquiries drop constraint inquiries_status_check;
alter table public.inquiries add constraint inquiries_status_check check (status = any (array['new','viewed','contacted','scheduled','quoted','won','lost','spam']));

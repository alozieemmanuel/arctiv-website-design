-- Table access for the Stage 2 tables (row level security still limits them to staff)
grant select, insert, update, delete on public.price_observations to authenticated;
grant select, insert, update, delete on public.price_observations to service_role;
grant select on public.price_indexes to authenticated;
grant select, insert, update, delete on public.price_indexes to service_role;

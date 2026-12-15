-- Edge functions run as service_role: keep their access to the RPCs they call
grant execute on function public.submit_inquiry(jsonb) to service_role;
grant execute on function public.get_public_invoice(uuid) to service_role;
grant execute on function public.get_public_document(uuid) to service_role;

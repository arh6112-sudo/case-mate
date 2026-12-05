-- Table privileges. Newer Supabase projects no longer grant the API roles access to new tables automatically,
-- so they are granted explicitly here. Row-level security (001 / 002) still limits every user to their own rows.
-- Safe to run more than once.

-- cloud projects: signed-in users manage their own (RLS policies in 001_projects.sql)
grant select, insert, update, delete on public.projects to authenticated;

-- billing: signed-in users may only READ their own rows; nobody but the server writes them
grant select on public.entitlements, public.billing_customers to authenticated;
revoke insert, update, delete on public.entitlements, public.billing_customers from authenticated, anon;

-- server side (Edge Functions with the service-role key: checkout + Stripe webhook)
grant select, insert, update, delete on public.projects, public.entitlements, public.billing_customers to service_role;

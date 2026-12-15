-- Takes back 006_accounts.sql. Normally NOT needed: the previous website works with 006 in place, so redeploying the old
-- website is enough. Use this only if 006 itself causes a problem.
--
-- Removes the triggers, checks, functions and file rules of 006. KEEPS all customer data: every project with its new
-- columns, and the tables profiles and export_history (closed to the website, readable in the dashboard). 006 can be
-- applied again afterwards. Run it in one go in the SQL Editor; it can be run more than once.
begin;

drop trigger if exists projects_guard on public.projects;
drop function if exists public.project_guard();
alter table public.projects drop constraint if exists projects_name_length;
alter table public.projects drop constraint if exists projects_design_shape;
alter table public.projects drop constraint if exists projects_thumbnail_size;
alter table public.projects drop constraint if exists projects_thumbnail_own;
alter table public.projects drop constraint if exists projects_origin_length;

drop function if exists public.delete_own_account();

-- the tables stay, with row-level security on; the website can no longer reach them
do $$
begin
  if to_regclass('public.profiles') is not null then revoke all on public.profiles from authenticated, anon; end if;
  if to_regclass('public.export_history') is not null then revoke all on public.export_history from authenticated, anon; end if;
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "CASEVO owners read project files" on storage.objects';
    execute 'drop policy if exists "CASEVO owners add project files" on storage.objects';
    execute 'drop policy if exists "CASEVO owners replace project files" on storage.objects';
    execute 'drop policy if exists "CASEVO owners delete project files" on storage.objects';
  end if;
end $$;
-- the bucket project-assets and its pictures stay (private, and without the rules above nobody can reach them)

commit;
notify pgrst, 'reload schema';

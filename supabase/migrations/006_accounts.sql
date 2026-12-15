-- Accounts and cloud projects: profiles, project revisions, private thumbnails, export history, account deletion.
--
-- Additive: no table, column or row is removed, and the previous website keeps working with it, so apply this BEFORE the
-- new website goes live. Needs 001 (projects). Independent of 004 (release) and 005 (commerce). Safe to run more than once.
-- Setup and checks: docs/ACCOUNTS.md. Tests: tests/accounts-sql.test.ts.

-- ---------------------------------------------------------------- profiles
-- Only what the user typed in. The email address and the password stay in Supabase Auth.
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles drop constraint if exists profiles_display_name_length;
alter table public.profiles add constraint profiles_display_name_length check (display_name is null or char_length(display_name) between 1 and 80);

create or replace function public.profile_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.created_at := case when tg_op = 'UPDATE' then old.created_at else now() end;
  return new;
end $$;
drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before insert or update on public.profiles for each row execute function public.profile_touch();

alter table public.profiles enable row level security;
drop policy if exists "Users read their own profile" on public.profiles;
drop policy if exists "Users create their own profile" on public.profiles;
drop policy if exists "Users change their own profile" on public.profiles;
create policy "Users read their own profile" on public.profiles for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users create their own profile" on public.profiles for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users change their own profile" on public.profiles for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------- projects
-- revision: grows with every change of the design or the name. A client saves with "where revision = the one I loaded", so
-- an older device or a delayed request can never overwrite newer work.
alter table public.projects add column if not exists revision integer not null default 1;
-- path of the preview picture in the private bucket below; `thumbnail` (a data URL) is what older saves used
alter table public.projects add column if not exists thumbnail_path text;
-- the browser project this one was transferred from, so that repeating a transfer cannot create duplicates
alter table public.projects add column if not exists origin_id text;
-- read from the design by the database, for the library's filters (never written by clients, so they cannot disagree)
alter table public.projects add column if not exists phone_id text generated always as (design ->> 'phoneId') stored;
alter table public.projects add column if not exists material_id text generated always as (design ->> 'materialId') stored;
alter table public.projects add column if not exists style text generated always as (design ->> 'style') stored;
alter table public.projects add column if not exists schema_version integer generated always as (case when design ->> 'version' ~ '^[0-9]{1,4}$' then (design ->> 'version')::integer end) stored;

create unique index if not exists projects_user_origin_idx on public.projects (user_id, origin_id) where origin_id is not null;

-- NOT VALID: applies to everything written from now on, without failing on rows that already exist
alter table public.projects drop constraint if exists projects_name_length;
alter table public.projects add constraint projects_name_length check (char_length(name) between 1 and 120) not valid;
alter table public.projects drop constraint if exists projects_design_shape;
alter table public.projects add constraint projects_design_shape check (
  -- "is not distinct from": a missing field gives null, and a check that is null would pass
  jsonb_typeof(design) = 'object' and jsonb_typeof(design -> 'phoneId') is not distinct from 'string' and jsonb_typeof(design -> 'version') is not distinct from 'number' and octet_length(design::text) <= 6000000) not valid;
alter table public.projects drop constraint if exists projects_thumbnail_size;
alter table public.projects add constraint projects_thumbnail_size check (thumbnail is null or octet_length(thumbnail) <= 400000) not valid;
alter table public.projects drop constraint if exists projects_thumbnail_own;
alter table public.projects add constraint projects_thumbnail_own check (thumbnail_path is null or thumbnail_path like user_id::text || '/' || id::text || '/%') not valid;
alter table public.projects drop constraint if exists projects_origin_length;
alter table public.projects add constraint projects_origin_length check (origin_id is null or char_length(origin_id) between 1 and 100) not valid;

/* The server decides revision and times; a project never changes its owner. */
create or replace function public.project_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- one insert at a time per user, so parallel requests cannot pass the limit together
    perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 6));
    if (select count(*) from public.projects p where p.user_id = new.user_id) >= 500 then
      raise exception 'Project limit reached' using errcode = 'P0001', hint = 'project-limit';
    end if;
    new.revision := 1; new.created_at := now(); new.updated_at := now();
    return new;
  end if;
  new.id := old.id; new.user_id := old.user_id; new.created_at := old.created_at;
  if new.design is distinct from old.design or new.name is distinct from old.name then
    new.revision := old.revision + 1; new.updated_at := now();
  else
    new.revision := old.revision; new.updated_at := old.updated_at; -- a new preview picture is not a new version
  end if;
  return new;
end $$;
drop trigger if exists projects_guard on public.projects;
create trigger projects_guard before insert or update on public.projects for each row execute function public.project_guard();
-- the row-level security policies for projects are in 001_projects.sql

-- ---------------------------------------------------------------- export history
-- What was downloaded, for the user's own overview. Not used for billing or limits.
create table if not exists public.export_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  project_name text not null check (char_length(project_name) <= 120),
  phone_id text not null check (char_length(phone_id) <= 80),
  format text not null check (char_length(format) <= 40),
  revision integer,
  status text not null check (status in ('completed', 'failed')),
  error text check (error is null or char_length(error) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists export_history_user_idx on public.export_history (user_id, created_at desc);

/* The time is the server's; only the newest 200 entries per user are kept. */
create or replace function public.export_history_stamp() returns trigger language plpgsql set search_path = '' as $$
begin new.created_at := now(); return new; end $$;
create or replace function public.export_history_trim() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.export_history h where h.user_id = new.user_id
    and h.id in (select x.id from public.export_history x where x.user_id = new.user_id order by x.created_at desc, x.id offset 200);
  return null;
end $$;
drop trigger if exists export_history_stamp on public.export_history;
create trigger export_history_stamp before insert on public.export_history for each row execute function public.export_history_stamp();
drop trigger if exists export_history_trim on public.export_history;
create trigger export_history_trim after insert on public.export_history for each row execute function public.export_history_trim();

alter table public.export_history enable row level security;
drop policy if exists "Users read their own export history" on public.export_history;
drop policy if exists "Users add to their own export history" on public.export_history;
drop policy if exists "Users clear their own export history" on public.export_history;
create policy "Users read their own export history" on public.export_history for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users add to their own export history" on public.export_history for insert to authenticated with check (
  (select auth.uid()) = user_id and (project_id is null or exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid()))));
create policy "Users clear their own export history" on public.export_history for delete to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------- private files: {user id}/{project id}/{file}
-- ("objects.name": inside the subquery a plain "name" would be the name of the project)
-- No public URLs: the website asks for short-lived signed links, which the policies below grant to the owner only.
do $$
begin
  if to_regclass('storage.buckets') is null then return; end if; -- plain Postgres (tests)
  execute $sql$
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('project-assets', 'project-assets', false, 524288, array['image/webp', 'image/png', 'image/jpeg'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types
  $sql$;
  execute 'drop policy if exists "CASEVO owners read project files" on storage.objects';
  execute 'drop policy if exists "CASEVO owners add project files" on storage.objects';
  execute 'drop policy if exists "CASEVO owners replace project files" on storage.objects';
  execute 'drop policy if exists "CASEVO owners delete project files" on storage.objects';
  execute $sql$create policy "CASEVO owners read project files" on storage.objects for select to authenticated
    using (bucket_id = 'project-assets' and (storage.foldername(objects.name))[1] = (select auth.uid())::text)$sql$;
  execute $sql$create policy "CASEVO owners add project files" on storage.objects for insert to authenticated
    with check (bucket_id = 'project-assets' and (storage.foldername(objects.name))[1] = (select auth.uid())::text
      and exists (select 1 from public.projects p where p.user_id = (select auth.uid()) and p.id::text = (storage.foldername(objects.name))[2]))$sql$;
  execute $sql$create policy "CASEVO owners replace project files" on storage.objects for update to authenticated
    using (bucket_id = 'project-assets' and (storage.foldername(objects.name))[1] = (select auth.uid())::text)
    with check (bucket_id = 'project-assets' and (storage.foldername(objects.name))[1] = (select auth.uid())::text
      and exists (select 1 from public.projects p where p.user_id = (select auth.uid()) and p.id::text = (storage.foldername(objects.name))[2]))$sql$;
  execute $sql$create policy "CASEVO owners delete project files" on storage.objects for delete to authenticated
    using (bucket_id = 'project-assets' and (storage.foldername(objects.name))[1] = (select auth.uid())::text)$sql$;
end $$;

-- ---------------------------------------------------------------- deleting an account
/*
 * Deletes the signed-in user and, through the foreign keys, everything that belongs to them. The password (or a sign-in
 * link) must have been entered in the last 15 minutes, so an unattended open browser is not enough. Pictures are removed
 * by the website first (files can only be deleted through the Storage API); the function refuses while any are left.
 */
create or replace function public.delete_own_account() returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  signed_in timestamptz;
  blocked boolean := false;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select max(to_timestamp((e ->> 'timestamp')::double precision)) into signed_in
    from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) e
    where jsonb_typeof(e) = 'object' and jsonb_typeof(e -> 'timestamp') = 'number';
  if signed_in is null or signed_in < now() - interval '15 minutes' then
    raise exception 'Sign in again to delete the account' using errcode = 'P0001', hint = 'reauthenticate';
  end if;
  if to_regclass('public.entitlements') is not null then
    execute $q$select exists (select 1 from public.entitlements where user_id = $1 and kind = 'subscription' and status in ('active', 'trialing', 'past_due') and (current_period_end is null or current_period_end > now()))$q$ into blocked using uid;
    if blocked then raise exception 'A subscription is still active' using errcode = 'P0001', hint = 'active-subscription'; end if;
  end if;
  if to_regclass('storage.objects') is not null then
    execute $q$select exists (select 1 from storage.objects where bucket_id = 'project-assets' and name like $1 || '/%')$q$ into blocked using uid::text;
    if blocked then raise exception 'Files are still stored' using errcode = 'P0001', hint = 'files-left'; end if;
  end if;
  delete from auth.users where id = uid;
end $$;

-- ---------------------------------------------------------------- privileges
revoke all on public.profiles, public.export_history, public.projects from anon, public;
revoke all on public.profiles, public.export_history from authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, delete on public.export_history to authenticated;
grant select, insert, update, delete on public.projects to authenticated;
grant select, insert, update, delete on public.profiles, public.export_history, public.projects to service_role;
revoke all on function public.profile_touch(), public.project_guard(), public.export_history_stamp(), public.export_history_trim(), public.delete_own_account() from public, anon, authenticated;
grant execute on function public.delete_own_account() to authenticated;

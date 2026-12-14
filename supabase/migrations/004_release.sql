-- CASEVO release management: which crowdfunding stage and features are authorized.
-- Everyone may read the current state. Only listed administrators may change it, only through the functions below, and
-- every change is written to an append-only audit table that also serves as the rollback source.

create table if not exists public.release_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.release_admins enable row level security; -- no policies: only the server and the functions below read it

create table if not exists public.release_state (
  id int primary key default 1 check (id = 1),
  revision int not null default 0,
  config jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.release_state enable row level security;
drop policy if exists "Everyone reads the release state" on public.release_state;
create policy "Everyone reads the release state" on public.release_state for select using (true);

create table if not exists public.release_audit (
  revision int primary key,
  at timestamptz not null default now(),
  actor uuid,
  actor_email text,
  reason text not null,
  config jsonb not null,
  rolled_back_to int
);
alter table public.release_audit enable row level security;

create or replace function public.is_release_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from public.release_admins a where a.user_id = auth.uid());
$$;

drop policy if exists "Administrators read the release history" on public.release_audit;
create policy "Administrators read the release history" on public.release_audit for select using (public.is_release_admin());

-- the audit trail is append-only, also for the service role
create or replace function public.release_audit_is_append_only() returns trigger
language plpgsql set search_path = '' as $$ begin raise exception 'The release audit trail cannot be changed'; end $$;
drop trigger if exists release_audit_append_only on public.release_audit;
create trigger release_audit_append_only before update or delete on public.release_audit
  for each row execute function public.release_audit_is_append_only();

create or replace function public.release_config_valid(c jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    jsonb_typeof(c) = 'object'
    and jsonb_typeof(c->'stage') = 'number' and (c->>'stage') ~ '^(10|[0-9])$'
    and jsonb_typeof(c->'fundingReached') = 'array'
    and jsonb_typeof(c->'approvedFeatures') = 'array'
    and jsonb_typeof(c->'disabledFeatures') = 'array'
    and jsonb_typeof(c->'approvedDevices') = 'array'
    and jsonb_typeof(c->'deviceGroups') = 'object'
    and jsonb_typeof(c->'checkoutEnabled') = 'boolean'
    and (jsonb_typeof(c->'campaignUrl') = 'null' or (c->>'campaignUrl') like 'https://%'), false);
$$;

create or replace function public.release_apply(p_config jsonb, p_expected int, p_reason text, p_rolled_back_to int) returns int
language plpgsql security definer set search_path = '' as $$
declare cur int;
begin
  if not public.is_release_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  if p_reason is null or length(trim(p_reason)) < 3 then raise exception 'A reason is required'; end if;
  if not public.release_config_valid(p_config) then raise exception 'Invalid release configuration'; end if;
  select revision into cur from public.release_state where id = 1 for update;
  if cur is distinct from p_expected then raise exception 'The release state was changed by someone else (revision %). Reload and try again.', cur; end if;
  update public.release_state set config = p_config - 'revision', revision = cur + 1, updated_at = now() where id = 1;
  insert into public.release_audit (revision, actor, actor_email, reason, config, rolled_back_to)
    values (cur + 1, auth.uid(), auth.jwt() ->> 'email', trim(p_reason), p_config - 'revision', p_rolled_back_to);
  return cur + 1;
end $$;

create or replace function public.update_release_state(p_config jsonb, p_expected_revision int, p_reason text) returns int
language sql security definer set search_path = '' as $$ select public.release_apply(p_config, p_expected_revision, p_reason, null); $$;

create or replace function public.rollback_release_state(p_revision int, p_expected_revision int, p_reason text) returns int
language plpgsql security definer set search_path = '' as $$
declare c jsonb;
begin
  if not public.is_release_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  select config into c from public.release_audit where revision = p_revision;
  if c is null then raise exception 'Unknown revision %', p_revision; end if;
  return public.release_apply(c, p_expected_revision, p_reason, p_revision);
end $$;

-- starting point: the public preview
insert into public.release_state (id, revision, config) values (1, 0,
  '{"stage":0,"fundingReached":[],"approvedFeatures":[],"disabledFeatures":[],"approvedDevices":[],"deviceGroups":{},"checkoutEnabled":false,"campaignUrl":null}')
  on conflict (id) do nothing;
insert into public.release_audit (revision, reason, config)
  select 0, 'Initial state: public preview', config from public.release_state where id = 1 and revision = 0
  on conflict (revision) do nothing;

-- privileges (new projects grant the API roles nothing automatically, older ones grant everything)
revoke all on public.release_admins, public.release_state, public.release_audit from anon, authenticated;
grant select on public.release_state to anon, authenticated;
grant select on public.release_audit to authenticated;
grant select, insert, update, delete on public.release_admins to service_role;
grant select on public.release_state, public.release_audit to service_role;
revoke execute on function public.release_apply(jsonb, int, text, int) from public, anon, authenticated;
revoke execute on function public.update_release_state(jsonb, int, text), public.rollback_release_state(int, int, text) from public, anon;
grant execute on function public.update_release_state(jsonb, int, text), public.rollback_release_state(int, int, text), public.is_release_admin() to authenticated;

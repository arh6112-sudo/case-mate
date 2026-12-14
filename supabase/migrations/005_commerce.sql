-- CASEVO commerce: monthly export quotas, purchased credits, the export ledger and crowdfunding rewards.
-- Needs 002_billing.sql, 003_grants.sql and 004_release.sql. Nothing can be exported or sold until the release state
-- reaches stage 1 AND commercial_policy.confirmed is set by the owner.

-- ---------------------------------------------------------------- commercial policy (open owner decisions)
create table if not exists public.commercial_policy (
  id int primary key default 1 check (id = 1),
  confirmed boolean not null default false,
  -- what counts as one export (owner decision, docs/release/OWNER-DECISIONS.md):
  --   per-file           every completed download counts
  --   per-design         repeat downloads of the same design + phone in the quota period are free, whatever the format
  --   per-design-format  repeats are free per format: STL and 3MF of the same case count separately
  export_unit text,
  quota_reset text not null default 'billing-period' check (quota_reset in ('billing-period', 'calendar-month')),
  credit_expiry_days int check (credit_expiry_days > 0),          -- null: purchased credits do not expire
  reservation_minutes int not null default 15 check (reservation_minutes between 1 and 120),
  unlimited_daily_cap int check (unlimited_daily_cap > 0),        -- abuse limit for unlimited plans; null: none
  rewards_enabled boolean not null default false,
  constraint confirmed_policy_is_complete check (not confirmed or export_unit is not null)
);
-- multipart cases (format 'package' = the complete ZIP, 'part' = one replacement component)
alter table public.commercial_policy add column if not exists package_unit text not null default 'per-package';
alter table public.commercial_policy add column if not exists part_unit text not null default 'charged';
alter table public.commercial_policy drop constraint if exists commercial_policy_export_unit_check;
alter table public.commercial_policy add constraint commercial_policy_export_unit_check check (export_unit in ('per-file', 'per-design', 'per-design-format'));
--   per-package (proposed): one complete package = one export, however many parts it holds
--   per-part: one export per physical part in the package (needs an explicit owner decision; never the default)
alter table public.commercial_policy drop constraint if exists commercial_policy_package_unit_check;
alter table public.commercial_policy add constraint commercial_policy_package_unit_check check (package_unit in ('per-package', 'per-part'));
--   charged: a single replacement part is one export; free-after-package: free when the same design + phone was exported
--   as a complete package in the same quota period
alter table public.commercial_policy drop constraint if exists commercial_policy_part_unit_check;
alter table public.commercial_policy add constraint commercial_policy_part_unit_check check (part_unit in ('charged', 'free-after-package'));
alter table public.commercial_policy enable row level security; -- no policies: read by the server and the functions below
insert into public.commercial_policy (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------- subscriptions: new plans (earlier rows stay valid)
alter table public.entitlements add column if not exists current_period_start timestamptz;
alter table public.entitlements drop constraint if exists entitlements_plan_check;
alter table public.entitlements add constraint entitlements_plan_check check (plan in ('monthly', 'yearly', 'standard', 'pro', 'ultimate'));

-- ---------------------------------------------------------------- purchased export credits
create table if not exists public.export_credits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('single', 'pack10', 'admin')),
  quantity int not null check (quantity > 0),
  status text not null default 'active' check (status in ('active', 'refunded')),
  stripe_session_id text unique,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists export_credits_user_idx on public.export_credits (user_id);
alter table public.export_credits enable row level security;
drop policy if exists "Users read their own export credits" on public.export_credits;
create policy "Users read their own export credits" on public.export_credits for select using (auth.uid() = user_id);

-- ---------------------------------------------------------------- export ledger
create table if not exists public.export_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid not null,
  design_id text not null,
  phone_id text not null,
  format text not null,
  status text not null default 'reserved' check (status in ('reserved', 'completed', 'cancelled')),
  source text not null check (source in ('included', 'credit', 'unlimited', 'design', 'repeat')),
  credit_id uuid references public.export_credits (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  finished_at timestamptz,
  unique (user_id, request_id)
);
-- units: exports this row uses (1, or the part count for a package under package_unit = 'per-part')
alter table public.export_ledger add column if not exists units int not null default 1;
alter table public.export_ledger drop constraint if exists export_ledger_units_check;
alter table public.export_ledger add constraint export_ledger_units_check check (units between 1 and 32);
alter table public.export_ledger drop constraint if exists export_ledger_format_check;
alter table public.export_ledger add constraint export_ledger_format_check check (format in ('stl', '3mf', 'package', 'part'));
create index if not exists export_ledger_user_idx on public.export_ledger (user_id, created_at desc);
alter table public.export_ledger enable row level security;
drop policy if exists "Users read their own exports" on public.export_ledger;
create policy "Users read their own exports" on public.export_ledger for select using (auth.uid() = user_id);

-- ---------------------------------------------------------------- crowdfunding rewards (granted by hand after review)
create table if not exists public.reward_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  contribution_eur int not null check (contribution_eur in (29, 49, 79, 119, 189)),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'revoked')),
  exports_per_month int not null check (exports_per_month > 0),
  starts_at timestamptz,
  ends_at timestamptz,            -- null with status approved: lifetime
  note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint approved_rewards_are_reviewed check (status <> 'approved' or (reviewed_by is not null and starts_at is not null))
);
alter table public.reward_entitlements enable row level security;
drop policy if exists "Users read their own rewards" on public.reward_entitlements;
create policy "Users read their own rewards" on public.reward_entitlements for select using (auth.uid() = user_id);
drop policy if exists "Administrators read all rewards" on public.reward_entitlements;
create policy "Administrators read all rewards" on public.reward_entitlements for select using (public.is_release_admin());

create or replace function public.review_reward(p_id uuid, p_status text, p_starts_at timestamptz, p_ends_at timestamptz, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_release_admin() then raise exception 'Not authorized' using errcode = '42501'; end if;
  update public.reward_entitlements set status = p_status, starts_at = p_starts_at, ends_at = p_ends_at, note = p_note,
    reviewed_by = auth.uid(), reviewed_at = now() where id = p_id;
  if not found then raise exception 'Unknown reward'; end if;
end $$;

-- ---------------------------------------------------------------- where a user stands (internal)
-- plan: none | standard | pro | ultimate | legacy | reward;  included: exports per period, null = unlimited
create or replace function public.export_position(p_user uuid, out plan text, out included int, out period_start timestamptz, out period_end timestamptz, out used int, out credits int)
language plpgsql stable security definer set search_path = '' as $$
declare
  pol public.commercial_policy;
  sub public.entitlements;
  rew public.reward_entitlements;
begin
  select * into pol from public.commercial_policy where id = 1;
  period_start := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  period_end := (date_trunc('month', now() at time zone 'utc') + interval '1 month') at time zone 'utc';
  plan := 'none'; included := 0;

  select * into sub from public.entitlements e
    where e.user_id = p_user and e.kind = 'subscription' and e.status in ('active', 'trialing')
      and (e.current_period_end is null or e.current_period_end > now())
    order by array_position(array['ultimate', 'yearly', 'monthly', 'pro', 'standard'], e.plan) limit 1;
  if sub.id is not null then
    plan := case when sub.plan in ('monthly', 'yearly') then 'legacy' else sub.plan end;
    included := case sub.plan when 'standard' then 20 when 'pro' then 40 else null end;
    if pol.quota_reset = 'billing-period' and sub.current_period_end is not null then
      period_end := sub.current_period_end;
      period_start := coalesce(sub.current_period_start, sub.current_period_end - interval '1 month');
    end if;
  elsif pol.rewards_enabled then
    select * into rew from public.reward_entitlements r
      where r.user_id = p_user and r.status = 'approved' and r.starts_at <= now() and (r.ends_at is null or r.ends_at > now())
      order by r.exports_per_month desc limit 1;
    if rew.id is not null then plan := 'reward'; included := rew.exports_per_month; end if;
  end if;

  select coalesce(sum(l.units), 0)::int into used from public.export_ledger l
    where l.user_id = p_user and l.source = 'included' and l.created_at >= period_start and l.created_at < period_end
      and (l.status = 'completed' or (l.status = 'reserved' and l.expires_at > now()));
  select coalesce(sum(greatest(0, c.quantity - (
      select coalesce(sum(l.units), 0) from public.export_ledger l where l.credit_id = c.id and (l.status = 'completed' or (l.status = 'reserved' and l.expires_at > now()))
    ))), 0)::int into credits
    from public.export_credits c where c.user_id = p_user and c.status = 'active' and (c.expires_at is null or c.expires_at > now());
end $$;

create or replace function public.export_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then null else (
    select jsonb_build_object('plan', p.plan, 'included', p.included, 'used', p.used, 'credits', p.credits, 'periodEnd', p.period_end)
    from public.export_position(auth.uid()) p) end;
$$;

-- ---------------------------------------------------------------- reserve → complete / cancel
drop function if exists public.authorize_export(uuid, text, text, text);
-- p_parts: physical parts in a 'package' (counted only under package_unit = 'per-part')
create or replace function public.authorize_export(p_request_id uuid, p_design_id text, p_phone_id text, p_format text, p_parts int default 1) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  feat text;
  units int := 1;
  uid uuid := auth.uid();
  pol public.commercial_policy;
  cfg jsonb;
  row public.export_ledger;
  pos record;
  src text;
  cid uuid;
begin
  if uid is null then return jsonb_build_object('status', 'signed-out'); end if;
  if p_request_id is null or coalesce(length(p_design_id), 0) not between 1 and 80 or coalesce(length(p_phone_id), 0) not between 1 and 80 then
    return jsonb_build_object('status', 'invalid');
  end if;
  if p_format is null or p_format not in ('stl', '3mf', 'package', 'part') then return jsonb_build_object('status', 'not-released'); end if;
  if p_parts is null or p_parts not between 1 and 32 then return jsonb_build_object('status', 'invalid'); end if;

  -- the same rules as data/release/features.ts: export.stl / export.3mf from goal 1; multipart files from goal 1 and only
  -- once an administrator approved multipart.export (multipart.view is open from the preview, but may be switched off)
  select config into cfg from public.release_state where id = 1;
  feat := case when p_format in ('package', 'part') then 'multipart.export' else 'export.' || p_format end;
  if cfg is null or (cfg ->> 'stage')::int < 1 or coalesce(cfg -> 'disabledFeatures', '[]') ? feat
     or (feat = 'multipart.export' and (
       not coalesce(cfg -> 'approvedFeatures', '[]') ? 'multipart.export'
       or coalesce(cfg -> 'disabledFeatures', '[]') ? 'multipart.view')) then
    return jsonb_build_object('status', 'not-released');
  end if;
  select * into pol from public.commercial_policy where id = 1;
  if pol.id is null or not pol.confirmed then return jsonb_build_object('status', 'policy-unconfirmed'); end if;
  if p_format = 'package' and pol.package_unit = 'per-part' then units := p_parts; end if;

  -- one export decision per user at a time: concurrent requests cannot spend the same export twice
  perform pg_advisory_xact_lock(hashtextextended(uid::text, 5));

  select * into row from public.export_ledger where user_id = uid and request_id = p_request_id;
  if row.id is not null then
    -- a retry of the same request is not charged again; a finished one cannot be reused
    if row.status = 'reserved' and row.expires_at > now() and row.design_id = p_design_id and row.phone_id = p_phone_id and row.format = p_format then
      return jsonb_build_object('status', 'ok', 'source', row.source);
    end if;
    return jsonb_build_object('status', 'finished');
  end if;

  select * into pos from public.export_position(uid);
  if pos.plan <> 'none' and pos.included is null then
    if pol.unlimited_daily_cap is not null and (select count(*) from public.export_ledger l where l.user_id = uid and l.status <> 'cancelled' and l.created_at > now() - interval '1 day') >= pol.unlimited_daily_cap then
      return jsonb_build_object('status', 'rate-limited');
    end if;
    src := 'unlimited';
  elsif exists (select 1 from public.entitlements e where e.user_id = uid and e.kind = 'design' and e.status = 'active' and e.design_id = p_design_id and e.phone_id = p_phone_id) then
    src := 'design'; -- bought under the earlier per-design offer
  elsif pol.export_unit in ('per-design', 'per-design-format') and exists (
      select 1 from public.export_ledger l where l.user_id = uid and l.design_id = p_design_id and l.phone_id = p_phone_id
        and (pol.export_unit = 'per-design' or l.format = p_format)
        and l.status = 'completed' and l.source in ('included', 'credit') and l.created_at >= pos.period_start) then
    src := 'repeat';
  elsif p_format = 'part' and pol.part_unit = 'free-after-package' and exists (
      select 1 from public.export_ledger l where l.user_id = uid and l.design_id = p_design_id and l.phone_id = p_phone_id
        and l.format = 'package' and l.status = 'completed' and l.created_at >= pos.period_start) then
    src := 'repeat';
  elsif pos.used + units <= pos.included then
    src := 'included';
  else
    -- one credit purchase covers the whole request (a per-part package is never split over purchases)
    select c.id into cid from public.export_credits c
      where c.user_id = uid and c.status = 'active' and (c.expires_at is null or c.expires_at > now())
        and c.quantity - units >= (select coalesce(sum(l.units), 0) from public.export_ledger l where l.credit_id = c.id and (l.status = 'completed' or (l.status = 'reserved' and l.expires_at > now())))
      order by c.expires_at nulls last, c.created_at limit 1;
    if cid is null then
      return jsonb_build_object('status', case when pos.plan = 'none' then 'no-access' else 'quota-exhausted' end, 'plan', pos.plan);
    end if;
    src := 'credit';
  end if;

  if src in ('repeat', 'design', 'unlimited') then units := 1; end if; -- not counted against a quota
  insert into public.export_ledger (user_id, request_id, design_id, phone_id, format, source, credit_id, expires_at, units)
    values (uid, p_request_id, p_design_id, p_phone_id, p_format, src, cid, now() + make_interval(mins => pol.reservation_minutes), units);
  return jsonb_build_object('status', 'ok', 'source', src, 'units', units);
end $$;

-- the file was produced: the reservation becomes a used export (also when it arrives late)
create or replace function public.complete_export(p_request_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.export_ledger set status = 'completed', finished_at = now() where user_id = auth.uid() and request_id = p_request_id and status = 'reserved';
  return found;
end $$;

-- the file could not be produced: nothing is used. A completed export cannot be cancelled.
create or replace function public.cancel_export(p_request_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.export_ledger set status = 'cancelled', finished_at = now() where user_id = auth.uid() and request_id = p_request_id and status = 'reserved';
  return found;
end $$;

-- ---------------------------------------------------------------- privileges
revoke all on public.commercial_policy, public.export_credits, public.export_ledger, public.reward_entitlements from anon, authenticated;
grant select on public.export_credits, public.export_ledger, public.reward_entitlements to authenticated;
grant select, insert, update, delete on public.commercial_policy, public.export_credits, public.export_ledger, public.reward_entitlements to service_role;
revoke execute on function public.export_position(uuid) from public, anon, authenticated;
revoke execute on function public.export_status(), public.authorize_export(uuid, text, text, text, int), public.complete_export(uuid), public.cancel_export(uuid),
  public.review_reward(uuid, text, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.export_status(), public.authorize_export(uuid, text, text, text, int), public.complete_export(uuid), public.cancel_export(uuid),
  public.review_reward(uuid, text, timestamptz, timestamptz, text) to authenticated;

-- My phones: a private list of custom phone profiles per account, independent of the saved designs.
--
-- Additive: creates one table with its rules and changes nothing that exists. The website works with and without it (without
-- it, phones are kept in the browser only), so it can be applied before or after the website is updated. Needs nothing but
-- Supabase Auth. Safe to run more than once. Tests: tests/custom-phones-sql.test.ts. Undo: supabase/rollback/007_custom_phones_rollback.sql.

create table if not exists public.custom_phones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade, -- deleting the account deletes the phones
  -- the id inside the profile: saving the same phone again replaces it instead of adding a second one
  phone_key text not null,
  name text not null,
  profile jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint custom_phones_one_per_key unique (user_id, phone_key)
);
alter table public.custom_phones drop constraint if exists custom_phones_values;
alter table public.custom_phones add constraint custom_phones_values check (
  char_length(phone_key) between 1 and 80 and char_length(name) between 1 and 120
  and jsonb_typeof(profile) = 'object' and jsonb_typeof(profile -> 'body') is not distinct from 'object'
  and (profile ->> 'id') is not distinct from phone_key
  -- nobody can store a profile that calls itself verified
  and (profile ->> 'verification') is not distinct from 'demonstration'
  and octet_length(profile::text) <= 100000);
create index if not exists custom_phones_user_idx on public.custom_phones (user_id, updated_at desc);

/* The server decides owner and times; at most 100 phones per account. */
create or replace function public.custom_phone_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 7));
    if (select count(*) from public.custom_phones p where p.user_id = new.user_id and p.phone_key <> new.phone_key) >= 100 then
      raise exception 'Phone limit reached' using errcode = 'P0001', hint = 'phone-limit';
    end if;
    new.created_at := now();
  else
    new.id := old.id; new.user_id := old.user_id; new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists custom_phones_guard on public.custom_phones;
create trigger custom_phones_guard before insert or update on public.custom_phones for each row execute function public.custom_phone_guard();

alter table public.custom_phones enable row level security;
drop policy if exists "Users read their own phones" on public.custom_phones;
drop policy if exists "Users add their own phones" on public.custom_phones;
drop policy if exists "Users change their own phones" on public.custom_phones;
drop policy if exists "Users delete their own phones" on public.custom_phones;
create policy "Users read their own phones" on public.custom_phones for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users add their own phones" on public.custom_phones for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users change their own phones" on public.custom_phones for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete their own phones" on public.custom_phones for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.custom_phones from anon, public, authenticated;
grant select, insert, update, delete on public.custom_phones to authenticated, service_role;
revoke all on function public.custom_phone_guard() from public, anon, authenticated;
notify pgrst, 'reload schema';

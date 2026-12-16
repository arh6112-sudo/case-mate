-- Takes back 007_custom_phones.sql without losing data: the website can no longer reach the table and goes back to phones
-- kept in the browser. The rows stay readable in the dashboard, and 007 can be applied again afterwards with everything in
-- place. Can be run more than once.
do $$
begin
  if to_regclass('public.custom_phones') is not null then
    revoke all on public.custom_phones from authenticated, anon;
    execute 'drop trigger if exists custom_phones_guard on public.custom_phones';
  end if;
end $$;
drop function if exists public.custom_phone_guard();
notify pgrst, 'reload schema';
-- To delete the stored phones for good (cannot be undone), run by itself:  drop table public.custom_phones;

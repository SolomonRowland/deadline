-- Deadline database upgrade for version 2.7 (Delete my account).
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run more than once.
-- Until this has been run, the Delete my account button says it isn't switched on yet.
-- Delete my account (Settings, then Account). Removes the signed-in person's login; every table above
-- points at auth.users with "on delete cascade", so their goals, logs, invites and phones go with it.
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  delete from auth.users where id = me;
end $$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
-- Tell the API about the new function straight away.
notify pgrst, 'reload schema';

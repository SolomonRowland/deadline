-- Run after supabase-stub.sql and schema.sql. Raises on the first failure.
\set ON_ERROR_STOP on
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a', 'a@x.test'), ('00000000-0000-0000-0000-00000000000b', 'b@x.test'),
 ('00000000-0000-0000-0000-00000000000c', 'c@x.test'), ('00000000-0000-0000-0000-00000000000d', 'd@x.test'),
 ('00000000-0000-0000-0000-00000000000e', 'e@x.test');
create or replace function pg_temp.as_user(c text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000' || c, false); end $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', what; end if; raise notice 'ok: %', what; end $$;

set role authenticated;
select pg_temp.as_user('a');
insert into deadlines (id, name, unit, target, start_date, end_date) values ('11111111-1111-1111-1111-111111111111', '100K', 'push-ups', 100000, '2027-01-01', '2027-12-31');
select pg_temp.expect((select role from members where user_id = auth.uid()) = 'owner', 'owner becomes a member');
insert into logs (deadline_id, day, amount) values ('11111111-1111-1111-1111-111111111111', '2027-01-01', 300);
insert into invites (code, deadline_id, role) values ('pcode', '11111111-1111-1111-1111-111111111111', 'participant'), ('vcode', '11111111-1111-1111-1111-111111111111', 'viewer');
insert into invites (code, role) values ('acode', 'viewer');

select pg_temp.as_user('e');
select pg_temp.expect((select count(*) from deadlines) = 0, 'stranger sees no deadlines');
select pg_temp.expect((select count(*) from logs) = 0, 'stranger sees no logs');
select pg_temp.expect((select count(*) from profiles where email = 'a@x.test') = 0, 'stranger cannot read owner profile');
select pg_temp.expect((select count(*) from invites) = 0, 'stranger cannot list invites');
select pg_temp.expect((invite_info('pcode') ->> 'deadline') = '100K', 'invite preview works');
do $$ begin
  begin insert into invites (code, deadline_id) values ('evil', '11111111-1111-1111-1111-111111111111'); raise exception 'FAIL: stranger made invite';
  exception when insufficient_privilege then raise notice 'ok: stranger cannot invite to others'' deadline'; end;
end $$;

select pg_temp.as_user('b');
select accept_invite('pcode');
select pg_temp.expect((select count(*) from deadlines) = 1, 'participant sees deadline');
insert into logs (deadline_id, day, amount) values ('11111111-1111-1111-1111-111111111111', '2027-01-01', 150);
select pg_temp.expect((select count(*) from logs) = 2, 'participant sees everyone''s logs');
update members set rest_days = '{"2027-01-02": true}' where user_id = auth.uid();
update members set role = 'owner' where user_id = auth.uid();
select pg_temp.expect((select role from members where user_id = auth.uid()) = 'participant', 'participant cannot promote self');
update deadlines set target = 1;
select pg_temp.expect((select target from deadlines) = 100000, 'participant cannot edit deadline');
update logs set amount = 9999 where user_id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect((select amount from logs where user_id = '00000000-0000-0000-0000-00000000000a') = 300, 'participant cannot change owner''s log');
select pg_temp.expect((select count(*) from profiles) = 2, 'participant sees owner name');
do $$ begin
  begin perform accept_invite('pcode'); raise exception 'FAIL: reused invite';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: invite is single use'; end;
end $$;

select pg_temp.as_user('c');
select accept_invite('vcode');
do $$ begin
  begin insert into logs (deadline_id, day, amount) values ('11111111-1111-1111-1111-111111111111', '2027-01-01', 5); raise exception 'FAIL: viewer logged';
  exception when insufficient_privilege then raise notice 'ok: viewer cannot log'; end;
end $$;
select pg_temp.expect((select count(*) from logs) = 2, 'viewer sees logs');

select pg_temp.as_user('d');
select accept_invite('acode');
select pg_temp.expect((select count(*) from deadlines) = 1, 'account member sees owner''s deadlines');
select pg_temp.as_user('a');
insert into deadlines (name, target, start_date, end_date) values ('Miles', 1000, '2027-01-01', '2027-12-31');
select pg_temp.as_user('d');
select pg_temp.expect((select count(*) from deadlines) = 2, 'account member sees new deadlines too');
do $$ begin
  begin insert into logs (deadline_id, day, amount) values ('11111111-1111-1111-1111-111111111111', '2027-01-01', 5); raise exception 'FAIL: account viewer logged';
  exception when insufficient_privilege then raise notice 'ok: account member must join before logging'; end;
end $$;
select join_deadline('11111111-1111-1111-1111-111111111111');
insert into logs (deadline_id, day, amount) values ('11111111-1111-1111-1111-111111111111', '2027-01-01', 5);
select pg_temp.expect(true, 'account member logs after joining');

select pg_temp.as_user('e');
do $$ begin
  begin perform join_deadline('11111111-1111-1111-1111-111111111111'); raise exception 'FAIL: stranger joined';
  exception when raise_exception then if sqlerrm like 'FAIL%' then raise; end if; raise notice 'ok: stranger cannot join'; end;
end $$;

select pg_temp.as_user('a');
delete from members where user_id = '00000000-0000-0000-0000-00000000000c';
select pg_temp.expect((select count(*) from members where deadline_id = '11111111-1111-1111-1111-111111111111') = 3, 'owner removes a viewer');
delete from members where user_id = auth.uid();
select pg_temp.expect((select count(*) from members where user_id = auth.uid()) = 2, 'owner row cannot be deleted');
select pg_temp.as_user('c');
select pg_temp.expect((select count(*) from deadlines) = 0, 'removed viewer loses access');
select pg_temp.as_user('d');
delete from account_shares;
select pg_temp.expect((select count(*) from deadlines where name = 'Miles') = 0, 'leaving the account removes access to deadlines not joined');
select pg_temp.expect((select count(*) from deadlines where name = '100K') = 1, 'but keeps deadlines joined');
\echo ALL RLS TESTS PASSED

-- ---------- push subscriptions ----------
set role authenticated;
select pg_temp.as_user('a');
insert into public.push_subscriptions (endpoint, p256dh, auth, time_zone) values ('https://push.example/a', 'k', 'a', 'America/Chicago');
select pg_temp.expect((select count(*) from public.push_subscriptions) = 1, 'you can save and see your own push subscription');
select pg_temp.as_user('b');
select pg_temp.expect((select count(*) from public.push_subscriptions) = 0, 'push subscriptions are private');
do $$ begin
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://push.example/b', '00000000-0000-0000-0000-00000000000a', 'k', 'a');
  raise exception 'FAIL: saved a subscription for someone else';
exception when insufficient_privilege or check_violation then raise notice 'ok: cannot save a subscription for someone else';
end $$;
reset role;
select 'ALL PUSH TESTS PASSED';

-- ---------- delete my account ----------
set role anon;
do $$ begin
  perform public.delete_account();
  raise exception 'FAIL: deleted an account without signing in';
exception when insufficient_privilege then raise notice 'ok: signed-out visitors cannot call delete_account';
end $$;
reset role;
set role authenticated;
select pg_temp.as_user('b');
select public.delete_account();
reset role;
select pg_temp.expect((select count(*) from auth.users where id = '00000000-0000-0000-0000-00000000000b') = 0, 'delete_account removes the login');
select pg_temp.expect((select count(*) from public.profiles where id = '00000000-0000-0000-0000-00000000000b') = 0, 'and the profile');
select pg_temp.expect((select count(*) from public.members where user_id = '00000000-0000-0000-0000-00000000000b') = 0, 'and their place on shared goals');
select pg_temp.expect((select count(*) from public.logs where user_id = '00000000-0000-0000-0000-00000000000b') = 0, 'and what they logged');
select pg_temp.expect((select count(*) from public.push_subscriptions where user_id = '00000000-0000-0000-0000-00000000000b') = 0, 'and their phones');
select pg_temp.expect((select count(*) from auth.users) = 4, 'nobody else is deleted');
select pg_temp.expect((select count(*) from public.deadlines where id = '11111111-1111-1111-1111-111111111111') = 1, 'other people''s goals stay');
set role authenticated;
select pg_temp.as_user('a');
select public.delete_account();
reset role;
select pg_temp.expect((select count(*) from public.deadlines where owner_id = '00000000-0000-0000-0000-00000000000a') = 0, 'an owner''s goals go with the account');
select pg_temp.expect((select count(*) from public.logs where deadline_id = '11111111-1111-1111-1111-111111111111') = 0, 'with everything logged on them');
select 'ALL DELETE ACCOUNT TESTS PASSED';

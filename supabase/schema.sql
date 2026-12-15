-- Deadline shared database.
-- Paste this whole file into Supabase: SQL Editor -> New query -> Run.
-- It is safe to run more than once.
--
-- Who can see what:
--   * A deadline's owner can do everything with it.
--   * Participants (invited with "Do it with me") see the deadline and everyone's progress,
--     and log their own numbers and days off.
--   * Viewers (invited with "Just watch") see the deadline and everyone's progress.
--   * People invited to your account see all of your deadlines, now and later, and can
--     choose to join any of them as a participant.

create extension if not exists pgcrypto;

-- ---------- tables ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  name text,
  created_at timestamptz not null default now()
);

create table if not exists public.deadlines (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '' check (length(name) <= 120),
  unit text not null default '' check (length(unit) <= 40),
  target numeric not null check (target > 0 and target < 1e12),
  start_date date not null,
  end_date date not null,
  cadences jsonb not null default '[]'::jsonb,
  week_start int not null default 1 check (week_start in (0, 1)),
  custom jsonb not null default '[]'::jsonb,
  off_days int[] not null default '{}',
  catch_up text not null default 'spread' check (catch_up in ('spread', 'next')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date and end_date - start_date <= 36600),
  check (pg_column_size(cadences) + pg_column_size(custom) < 20000)
);
create index if not exists deadlines_owner_idx on public.deadlines (owner_id);

-- Everyone taking part in or watching a deadline, the owner included.
-- Each person keeps their own days off and reminder times.
create table if not exists public.members (
  deadline_id uuid not null references public.deadlines (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'participant' check (role in ('owner', 'participant', 'viewer')),
  rest_days jsonb not null default '{}'::jsonb check (pg_column_size(rest_days) < 60000),
  reminders jsonb not null default '[]'::jsonb,
  joined_at timestamptz not null default now(),
  primary key (deadline_id, user_id)
);
create index if not exists members_user_idx on public.members (user_id);

-- People you've invited to your whole account.
create table if not exists public.account_shares (
  owner_id uuid not null references auth.users (id) on delete cascade,
  member_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, member_id),
  check (owner_id <> member_id)
);
create index if not exists account_shares_member_idx on public.account_shares (member_id);

-- One row per person, per deadline, per day.
create table if not exists public.logs (
  deadline_id uuid not null references public.deadlines (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  amount numeric not null check (amount >= 0 and amount < 1e9),
  updated_at timestamptz not null default now(),
  primary key (deadline_id, user_id, day)
);
create index if not exists logs_sync_idx on public.logs (deadline_id, updated_at);

-- Version 2.5: goal types and extra numbers.
--   deadlines.settings  { kind: 'total' | 'event' | 'count', train: {...}, extras: [...], completed, result }
--   logs.extra          { a: 45, b: 1200, note: 'Mt. Elbert' } for that person's day, or null
alter table public.deadlines add column if not exists settings jsonb not null default '{}'::jsonb;
alter table public.logs add column if not exists extra jsonb;
do $$ begin
  alter table public.deadlines add constraint deadlines_settings_size check (pg_column_size(settings) < 4000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.logs add constraint logs_extra_size check (extra is null or pg_column_size(extra) < 1000);
exception when duplicate_object then null; end $$;

-- A one-time link code. deadline_id null means an invite to the whole account.
create table if not exists public.invites (
  code text primary key default encode(gen_random_bytes(9), 'hex'),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  deadline_id uuid references public.deadlines (id) on delete cascade,
  role text not null default 'participant' check (role in ('participant', 'viewer')),
  note text check (length(note) <= 120),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days'
);
create index if not exists invites_owner_idx on public.invites (owner_id);

-- ---------- housekeeping triggers ----------
create or replace function public.touch_updated() returns trigger
language plpgsql set search_path = public as $$
begin new.updated_at := clock_timestamp(); return new; end $$;
drop trigger if exists deadlines_touch on public.deadlines;
create trigger deadlines_touch before update on public.deadlines for each row execute function public.touch_updated();
drop trigger if exists logs_touch on public.logs;
create trigger logs_touch before insert or update on public.logs for each row execute function public.touch_updated();

-- The owner of a new deadline is its first member, and can't hand it to someone else by editing owner_id.
create or replace function public.deadline_owner_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into members (deadline_id, user_id, role) values (new.id, new.owner_id, 'owner')
  on conflict (deadline_id, user_id) do update set role = 'owner';
  return new;
end $$;
drop trigger if exists deadlines_owner_member on public.deadlines;
create trigger deadlines_owner_member after insert on public.deadlines for each row execute function public.deadline_owner_member();

create or replace function public.deadline_keep_owner() returns trigger
language plpgsql set search_path = public as $$
begin new.owner_id := old.owner_id; return new; end $$;
drop trigger if exists deadlines_keep_owner on public.deadlines;
create trigger deadlines_keep_owner before update on public.deadlines for each row execute function public.deadline_keep_owner();

-- A member may change their own days off and reminders, never their role.
create or replace function public.members_keep_role() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.role <> old.role and not exists (select 1 from deadlines d where d.id = old.deadline_id and d.owner_id = auth.uid()) then
    new.role := old.role;
  end if;
  if old.role = 'owner' then new.role := 'owner'; end if;
  if new.role = 'owner' and old.role <> 'owner' then new.role := old.role; end if;
  new.deadline_id := old.deadline_id; new.user_id := old.user_id;
  return new;
end $$;
drop trigger if exists members_keep_role on public.members;
create trigger members_keep_role before update on public.members for each row execute function public.members_keep_role();

-- A profile for every account.
create or replace function public.new_user_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, name) values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.new_user_profile();
insert into public.profiles (id, email, name)
  select id, email, split_part(email, '@', 1) from auth.users on conflict (id) do nothing;

-- ---------- access helpers ----------
create or replace function public.can_view(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members m where m.deadline_id = d and m.user_id = auth.uid())
      or exists (select 1 from deadlines x join account_shares a on a.owner_id = x.owner_id where x.id = d and a.member_id = auth.uid());
$$;
create or replace function public.can_log(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members m where m.deadline_id = d and m.user_id = auth.uid() and m.role in ('owner', 'participant'));
$$;
create or replace function public.owns(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from deadlines x where x.id = d and x.owner_id = auth.uid());
$$;
-- People you share something with (to show names next to progress).
create or replace function public.knows(u uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select u = auth.uid()
      or exists (select 1 from members a join members b on a.deadline_id = b.deadline_id where a.user_id = auth.uid() and b.user_id = u)
      or exists (select 1 from account_shares s where (s.owner_id = auth.uid() and s.member_id = u) or (s.member_id = auth.uid() and s.owner_id = u))
      or exists (select 1 from members b join deadlines x on x.id = b.deadline_id join account_shares s on s.owner_id = x.owner_id
                 where s.member_id = auth.uid() and b.user_id = u);
$$;

-- ---------- row level security ----------
alter table public.profiles enable row level security;
alter table public.deadlines enable row level security;
alter table public.members enable row level security;
alter table public.account_shares enable row level security;
alter table public.logs enable row level security;
alter table public.invites enable row level security;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (public.knows(id));
drop policy if exists profiles_write on public.profiles;
create policy profiles_write on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists deadlines_read on public.deadlines;
create policy deadlines_read on public.deadlines for select to authenticated using (owner_id = auth.uid() or public.can_view(id));
drop policy if exists deadlines_insert on public.deadlines;
create policy deadlines_insert on public.deadlines for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists deadlines_update on public.deadlines;
create policy deadlines_update on public.deadlines for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists deadlines_delete on public.deadlines;
create policy deadlines_delete on public.deadlines for delete to authenticated using (owner_id = auth.uid());

drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated using (public.can_view(deadline_id));
drop policy if exists members_update on public.members;
create policy members_update on public.members for update to authenticated
  using (user_id = auth.uid() or public.owns(deadline_id)) with check (user_id = auth.uid() or public.owns(deadline_id));
-- Leave a deadline yourself, or the owner removes someone (the owner's own row stays).
drop policy if exists members_delete on public.members;
create policy members_delete on public.members for delete to authenticated using ((user_id = auth.uid() or public.owns(deadline_id)) and role <> 'owner');

drop policy if exists shares_read on public.account_shares;
create policy shares_read on public.account_shares for select to authenticated using (owner_id = auth.uid() or member_id = auth.uid());
drop policy if exists shares_delete on public.account_shares;
create policy shares_delete on public.account_shares for delete to authenticated using (owner_id = auth.uid() or member_id = auth.uid());

drop policy if exists logs_read on public.logs;
create policy logs_read on public.logs for select to authenticated using (public.can_view(deadline_id));
drop policy if exists logs_insert on public.logs;
create policy logs_insert on public.logs for insert to authenticated with check (user_id = auth.uid() and public.can_log(deadline_id));
drop policy if exists logs_update on public.logs;
create policy logs_update on public.logs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_log(deadline_id));
drop policy if exists logs_delete on public.logs;
create policy logs_delete on public.logs for delete to authenticated using (user_id = auth.uid());

drop policy if exists invites_read on public.invites;
create policy invites_read on public.invites for select to authenticated using (owner_id = auth.uid());
drop policy if exists invites_insert on public.invites;
create policy invites_insert on public.invites for insert to authenticated
  with check (owner_id = auth.uid() and (deadline_id is null or public.owns(deadline_id)));
drop policy if exists invites_delete on public.invites;
create policy invites_delete on public.invites for delete to authenticated using (owner_id = auth.uid());

-- ---------- invite actions ----------
-- What an invite is for, shown on the join screen before accepting.
create or replace function public.invite_info(p_code text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'owner', coalesce(p.name, split_part(p.email, '@', 1)),
    'deadline', d.name, 'role', i.role, 'account', i.deadline_id is null,
    'expired', i.expires_at < now())
  from invites i left join profiles p on p.id = i.owner_id left join deadlines d on d.id = i.deadline_id
  where i.code = p_code;
$$;

create or replace function public.accept_invite(p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare i invites; me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into i from invites where code = p_code for update;
  if not found then raise exception 'That invite link was already used or cancelled.'; end if;
  if i.expires_at < now() then delete from invites where code = p_code; raise exception 'That invite link has expired. Ask for a new one.'; end if;
  if i.owner_id = me then raise exception 'That''s your own invite link. Send it to the person you''re inviting.'; end if;
  if i.deadline_id is null then
    insert into account_shares (owner_id, member_id) values (i.owner_id, me) on conflict do nothing;
  else
    insert into members (deadline_id, user_id, role) values (i.deadline_id, me, i.role)
    on conflict (deadline_id, user_id) do update set role =
      case when members.role = 'owner' then 'owner' when excluded.role = 'participant' then 'participant' else members.role end;
  end if;
  delete from invites where code = p_code;
  return json_build_object('deadline_id', i.deadline_id, 'owner_id', i.owner_id, 'role', i.role);
end $$;

-- Someone with access to your account joins one of your deadlines to do it too.
create or replace function public.join_deadline(p_deadline uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if not exists (select 1 from deadlines x join account_shares a on a.owner_id = x.owner_id where x.id = p_deadline and a.member_id = me)
     and not exists (select 1 from members m where m.deadline_id = p_deadline and m.user_id = me) then
    raise exception 'You don''t have access to that deadline.';
  end if;
  insert into members (deadline_id, user_id, role) values (p_deadline, me, 'participant')
  on conflict (deadline_id, user_id) do update set role = case when members.role = 'owner' then 'owner' else 'participant' end;
end $$;

revoke all on function public.accept_invite(text) from public, anon;
revoke all on function public.join_deadline(uuid) from public, anon;
revoke all on function public.invite_info(text) from public;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.join_deadline(uuid) to authenticated;
grant execute on function public.invite_info(text) to anon, authenticated;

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

-- ---------- push notifications ----------
-- One row per phone that turned on notifications. Only its owner can see or change it.
-- The notify and team-ping server functions read it with the service key.
create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null references auth.users(id) on delete cascade default auth.uid(),
  p256dh     text not null,
  auth       text not null,
  time_zone  text not null default 'UTC',
  prefs      jsonb not null default '{}'::jsonb,
  last_sent  jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- live updates ----------
do $$ begin
  begin alter publication supabase_realtime add table public.logs; exception when others then null; end;
  begin alter publication supabase_realtime add table public.members; exception when others then null; end;
  begin alter publication supabase_realtime add table public.deadlines; exception when others then null; end;
end $$;

-- Deadline database upgrade for version 2.5 (goal types and extra numbers).
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run more than once.
-- Until this has been run, new goal types and extra numbers stay on the phone they were made on.
alter table public.deadlines add column if not exists settings jsonb not null default '{}'::jsonb;
alter table public.logs add column if not exists extra jsonb;
do $$ begin
  alter table public.deadlines add constraint deadlines_settings_size check (pg_column_size(settings) < 4000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.logs add constraint logs_extra_size check (extra is null or pg_column_size(extra) < 1000);
exception when duplicate_object then null; end $$;
-- Tell the API about the new columns straight away.
notify pgrst, 'reload schema';

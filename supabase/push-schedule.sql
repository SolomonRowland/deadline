-- Deadline notification schedule. Run once, after the notify function is deployed (see docs/SETUP.md).
-- Replace the two placeholders first:
--   YOUR-PROJECT-REF   the part before .supabase.co in your Project URL
--   YOUR-CRON-SECRET   the same value you saved as the CRON_SECRET function secret
-- Safe to run again; it replaces the schedule.
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$ begin
  if exists (select 1 from vault.secrets where name = 'deadline_cron_secret') then
    perform vault.update_secret((select id from vault.secrets where name = 'deadline_cron_secret'), 'YOUR-CRON-SECRET');
  else
    perform vault.create_secret('YOUR-CRON-SECRET', 'deadline_cron_secret');
  end if;
end $$;

select cron.unschedule(jobid) from cron.job where jobname = 'deadline-notify';
select cron.schedule('deadline-notify', '*/15 * * * *', $job$
  select net.http_post(
    url := 'https://YOUR-PROJECT-REF.supabase.co/functions/v1/notify',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'deadline_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
$job$);

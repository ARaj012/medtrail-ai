-- Daily follow-up reminder emails (Dec 2026, Member 2).
--
-- pg_cron runs public.run_follow_up_reminders() every day at 02:30 UTC (08:00 India time). It calls the
-- send-reminders Edge Function with pg_net, using:
--   app_settings.functions_url       set once per environment (local: http://supabase_kong_medtrail:8000,
--                                    online: https://<ref>.supabase.co); while it is missing nothing is called
--   app_settings.reminder_cron_key   random, generated HERE inside the database: it never appears in code,
--                                    files or chat. send-reminders compares the header with this value.
-- app_settings: RLS on, no policies, no rights for anon/authenticated (service role and postgres only).

create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.app_settings (
  name   text primary key check (name ~ '^[a-z_]{2,40}$'),
  value  text not null
);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select, insert, update on public.app_settings to service_role;
comment on table public.app_settings is 'Server-side settings (scheduler key, functions URL). Never exposed to the website.';

insert into public.app_settings (name, value)
values ('reminder_cron_key', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (name) do nothing;

create or replace function public.run_follow_up_reminders()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := (select value from public.app_settings where name = 'functions_url');
  v_key text := (select value from public.app_settings where name = 'reminder_cron_key');
begin
  if v_url is null or v_key is null then
    return null;   -- not set up in this environment yet
  end if;
  return net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;
revoke execute on function public.run_follow_up_reminders() from public, anon, authenticated;

-- (re)schedule: one job, every day at 02:30 UTC = 08:00 IST
do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'medtrail-follow-up-reminders';
  perform cron.schedule('medtrail-follow-up-reminders', '30 2 * * *', 'select public.run_follow_up_reminders();');
end;
$$;

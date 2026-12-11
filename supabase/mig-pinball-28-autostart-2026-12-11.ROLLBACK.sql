select cron.unschedule('pinball-autostart') where exists (select 1 from cron.job where jobname = 'pinball-autostart');
drop function if exists public.pinball_event_set_ready(text, uuid, boolean);
drop function if exists private.pinball_autostart();
alter table private.pinball_events drop column if exists autostart_note;
alter table private.pinball_events drop column if exists ready_at;

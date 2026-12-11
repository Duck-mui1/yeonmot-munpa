drop function if exists public.pinball_event_set_start(text, uuid, timestamptz);
alter table private.pinball_events drop column if exists starts_at;

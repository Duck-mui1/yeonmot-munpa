drop function if exists public.pinball_event_set_map(text, uuid, integer);
alter table private.pinball_events drop column if exists map_idx;

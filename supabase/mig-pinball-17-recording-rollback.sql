drop function if exists public.pinball_recording(text, uuid);
drop function if exists public.pinball_rec_finish(text, uuid, boolean);
drop function if exists public.pinball_rec_append(text, uuid, integer, integer, jsonb, integer);
drop table if exists private.pinball_frames;
drop table if exists private.pinball_recordings;

-- 롤백: mig-pinball-16-reopen-copy-2026-12-11.sql
drop function if exists public.pinball_event_reopen_copy(text, uuid);

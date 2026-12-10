-- 롤백: mig-pinball-15-event-delete-2026-12-11.sql
-- 삭제 함수를 없애고 백업 테이블도 지운다. (이미 지운 이벤트를 되살리려면 백업 테이블에서 직접 복원)
drop function if exists public.pinball_event_delete(text, uuid, text);
drop function if exists public.pinball_event_delete_info(text, uuid);
drop table if exists private.pinball_events_deleted;

-- 2026-12-10 · 핀볼 1단계 롤백 (mig-pinball-01-schema-2026-12-10.sql 되돌리기)
-- 주의: 이벤트·경품·참가자·타임라인 기록이 모두 사라진다. 실제 이벤트를 연 뒤에는
--       먼저 데이터를 백업(테이블별 copy)한 다음 실행할 것.

drop function if exists public.pinball_event_list(text);
drop function if exists public.pinball_state(text,uuid,integer);
drop function if exists public.pinball_draw_next(text,uuid);
drop function if exists public.pinball_entry_remove(text,uuid,uuid);
drop function if exists public.pinball_entry_add(text,uuid,uuid,uuid);
drop function if exists public.pinball_prize_remove(text,uuid);
drop function if exists public.pinball_prize_add(text,uuid,text,text,integer);
drop function if exists public.pinball_event_set_status(text,uuid,text,text,text);
drop function if exists public.pinball_event_create(text,text,text,text,text,text);

drop table if exists private.pinball_steps;
drop table if exists private.pinball_entries;
drop table if exists private.pinball_prizes;
drop table if exists private.pinball_tickets;
drop table if exists private.pinball_settings;
drop table if exists private.pinball_events;

drop function if exists private.pinball_seed_hash(text);

-- 명예의 전당(v92) 되돌리기 — 기록 표와 조회 함수만 지웁니다. 포인트·미니게임 점수는 건드리지 않습니다.
drop function if exists public.list_hall_of_fame_weeks(text);
drop function if exists public.get_hall_of_fame(text, text);
drop table if exists private.hall_of_fame_entries;
drop table if exists private.hall_of_fame_weeks;

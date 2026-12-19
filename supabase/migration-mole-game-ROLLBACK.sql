-- 연못 두더지 뿅 마이그레이션 되돌리기 (12/20)
-- · cron 3개 해제 · 함수 2개(공개) + 보관 함수 + 표 삭제
-- · 게임 CHECK 제약은 'mole'만 빼지 않고 그대로 둡니다(허용 목록에 남아 있어도 기존 게임에는 영향 없음).
-- · myhome_game_rewards 는 mole 키가 더해진 상태로 남습니다(읽기 전용 표시용).
-- · 이미 저장된 mole 점수·명예의 전당 기록은 지우지 않습니다. 지우려면 아래 주석 줄을 확인 후 직접 실행하세요.
select cron.unschedule('mole-hof-archive');
select cron.unschedule('mole-hof-archive-retry1');
select cron.unschedule('mole-hof-archive-retry2');

drop function if exists private.archive_mole_hof(timestamptz);
drop function if exists public.list_mole_ranking(text, integer);
drop function if exists public.submit_mole_score(text, integer, integer);

-- 기록까지 지울 때만: delete from private.hall_of_fame_entries where game = 'mole';
drop table if exists private.mole_scores;

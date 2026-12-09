-- migration-battle-hof.sql 되돌리기
-- 주의: 이미 보관된 battle 명예의전당 행이 있으면 CHECK 복원 전에 지워야 함:
--   delete from private.hall_of_fame_entries where game = 'battle';
SELECT cron.unschedule('battle-hof-archive');
SELECT cron.unschedule('battle-hof-archive-retry1');
SELECT cron.unschedule('battle-hof-archive-retry2');
DROP FUNCTION IF EXISTS private.archive_battle_hof(timestamp with time zone);
ALTER TABLE private.hall_of_fame_entries DROP CONSTRAINT hall_of_fame_entries_game_check;
ALTER TABLE private.hall_of_fame_entries ADD CONSTRAINT hall_of_fame_entries_game_check
  CHECK ((game = ANY (ARRAY['gyeongdan','sinsupang','sinsumoa','survival','duckrun','bobble'])));

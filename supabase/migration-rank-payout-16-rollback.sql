-- 롤백 (DRAFT). 지급 전이면 A만, 지급 후 되돌리려면 B 먼저.
-- A) 예약과 함수 제거 (지급 전 또는 앞으로의 지급만 멈출 때)
select cron.unschedule('weekly-rank-payout');
select cron.unschedule('weekly-rank-payout-retry1');
select cron.unschedule('weekly-rank-payout-retry2');
drop function if exists private.weekly_rank_payout(timestamptz, text, boolean);
drop function if exists private.weekly_rank_payout_preview(text);
drop function if exists private.rank_prize(int);
-- B) 이미 지급한 포인트까지 되돌리기 (잔액이 마이너스가 될 수 있음: 쓴 사람 처리는 혜민/준형 결정). 특정 주만 하려면 week_key 조건 유지.
--   update private.members m set point_balance = m.point_balance - s.p
--     from (select member_id, sum(amount) p from private.rank_payouts where week_key = 'wk-20261130' group by 1) s where s.member_id = m.id;
--   delete from private.point_ledger where reason = 'game_rank' and ref like 'wk-20261130:%';
--   delete from private.rank_payouts where week_key = 'wk-20261130';
-- C) 테이블 제거는 B 확인 후에만: drop table private.rank_payouts;

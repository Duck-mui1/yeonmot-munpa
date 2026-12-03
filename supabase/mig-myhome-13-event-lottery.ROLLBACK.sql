-- 롤백 (DRAFT). 먼저 현황 확인: select * from private.event_lottery_tickets where drawn_at is not null;
-- A) 아직 안 연 복권만 없애기 (포인트 영향 없음): 
--    delete from private.event_lottery_tickets where drawn_at is null;
-- B) 이미 지급된 포인트까지 되돌리기 (잔액이 마이너스가 될 수 있음: 쓴 사람은 0 으로 두거나 따로 정리, 혜민/준형 결정):
--    update private.members m set point_balance = m.point_balance - s.p
--      from (select member_id, sum(delta) p from private.point_ledger where reason='event_lottery' group by member_id) s
--     where s.member_id = m.id;      -- 필요하면 greatest(..., 0)
--    delete from private.point_ledger where reason = 'event_lottery';
-- C) 기능 제거:
drop function if exists public.admin_event_lottery_grant(text,uuid,text,text);
drop function if exists public.admin_event_lottery_list(text,int);
drop function if exists public.myhome_event_lottery_my(text);
drop function if exists public.myhome_event_lottery_draw(text,uuid);
-- 테이블은 A/B 확인 후에만: drop table private.event_lottery_tickets; drop table private.event_lotteries;

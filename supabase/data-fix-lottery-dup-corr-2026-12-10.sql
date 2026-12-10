-- 2026-12-10 · 복권 중복 환급 30% 시절 1건 차액 보정 (준형 님 승인 15:14)
-- 배경: 12/1 전액 환급 규칙이 구매 뽑기(myhome_lottery_buy)에 적용되지 않아
--       12/09 00:33 set_xmas_2026(상점가 9,500P) 중복 당첨이 2,850P(30%)로 환급됐다.
--       코드는 12/10 mig-lottery-dup-full-buy-2026-12-10.sql 로 전액 환급으로 수정 완료.
-- 조치: 차액 6,650P 보정 지급 + point_ledger 1건(원장 id 932). 라이브 적용 완료.
-- 멱등: 같은 ref 행이 있으면 건너뛴다.

do $$
declare
  v_id uuid; v_before int; v_after int; v_led bigint;
begin
  select id, point_balance into v_id, v_before from private.members where nickname = '푸딩꽃';
  if v_id is null then raise exception '회원을 찾을 수 없어요'; end if;
  if exists (select 1 from private.point_ledger
              where member_id = v_id and reason = 'lottery_dup_refund' and ref = 'corr:set_xmas_2026') then
    raise notice '이미 보정 완료된 건이라 건너뜁니다';
    return;
  end if;
  update private.members set point_balance = point_balance + 6650 where id = v_id
  returning point_balance into v_after;
  insert into private.point_ledger(member_id, delta, reason, ref)
  values (v_id, 6650, 'lottery_dup_refund', 'corr:set_xmas_2026')
  returning id into v_led;
  raise notice '보정 완료: 전 %P -> 후 %P (원장 id %)', v_before, v_after, v_led;
end $$;

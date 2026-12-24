-- ===========================================================================
-- 마이홈 업데이트 20: 복권 경품을 겨울 온천으로 교체 (2026-12-26 00:00 오픈)
--   근거: 혜민 님 결정(12/26 00:00 전환) + 뮤즈 확정본 + 부모 지시
--     「🎁 이벤트 복권 탭과 케이크 티켓 49장은 그대로. 크리스마스 복권 탭만 교체.」
--   · 바뀌는 것: 1·2·3등 경품만. 4등 500P · 5등 100P · 꽝 45% 와 확률(0.5/1.5/3/20/30/45)은 그대로.
--   · 1등 = 홈 세트 2종 중 선택 / 2등 = 빈 방 2종 중 선택 / 3등 = 아바타 6종 중 선택
--   · 회차: 12/26 이전에 열린 회차(크리스마스 경품)는 마감하고, 새 회차(200장 기본 구성)를 연다.
--   · 이벤트 복권(private.event_lotteries)과 케이크 티켓은 건드리지 않는다.
--   · 멱등: 12/26 이전에 열린 회차만 마감하므로 두 번 돌려도 새 회차를 또 만들지 않는다.
-- ===========================================================================
begin;

-- ① 경품표 교체 (등수·확률은 그대로, 경품만 온천으로)
update private.lottery_prizes set kind = 'choice', item_id = null, points = 0,
       choice_items = array['set_onsen_attic','set_onsen_ryokan'] where tier = 1;
update private.lottery_prizes set kind = 'choice', item_id = null, points = 0,
       choice_items = array['bg_30_onsen_attic','bg_31_onsen_ryokan'] where tier = 2;
update private.lottery_prizes set kind = 'choice', item_id = null, points = 0,
       choice_items = array['av_56','av_57','av_58','av_59','av_60','av_61'] where tier = 3;

-- ② 12/26 이전에 열린 회차 마감 (크리스마스 경품 회차)
update private.lottery_pool_rounds
   set closed_at = now()
 where closed_at is null
   and opened_at < timestamptz '2026-12-26 00:00:00+09';

-- ③ 열린 회차가 없으면 새 회차 발행 (기본값 = 1등 1 · 2등 3 · 3등 6 · 4등 40 · 5등 60 · 꽝 90)
do $$
begin
  if not exists (select 1 from private.lottery_pool_rounds where closed_at is null) then
    insert into private.lottery_pool_rounds default values;
  end if;
end $$;

-- ④ 확인용 (읽기 전용)
select tier, weight_permille, kind, coalesce(item_id,'-') as item, points, array_to_string(choice_items, ',') as choices
  from private.lottery_prizes order by tier;
select id, opened_at at time zone 'Asia/Seoul' as opened, closed_at at time zone 'Asia/Seoul' as closed,
       t1, t2, t3, t4, t5, miss
  from private.lottery_pool_rounds order by id;

commit;

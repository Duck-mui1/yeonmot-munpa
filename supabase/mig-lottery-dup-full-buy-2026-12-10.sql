-- 복권 구매 뽑기 중복 환급 30% → 100% (2026-12-10)
-- 근거: 준형 님 12/10 10:03 확정 "응 맞아 100프로 환급이야"
--   · 12/1 mig-lottery-dup-full.sql 이 myhome_lottery_claim(이벤트 복권 선택 수령)만 100%로 바꾸고
--     구매 뽑기 경로(myhome_lottery_buy)는 30%가 남아 있었습니다.
--   · 이 파일은 라이브 함수 본문(pg_get_functiondef)을 그대로 받아 한 줄만 바꿔 교체합니다.
--   · 바뀌는 것: 중복 아이템 당첨 시 환급액 floor(상점가*0.3) → 상점가 전액. 그 외 동작·시그니처 동일.
--   · 되돌리기: mig-lottery-dup-full-buy-2026-12-10.ROLLBACK.sql 실행(30%로 복원)
--   · 멱등: create or replace
begin;
CREATE OR REPLACE FUNCTION public.myhome_lottery_buy(p_token text, p_round_id bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor;
  v_week text := private.lottery_week_key();
  v_round private.lottery_pool_rounds;
  v_total int; v_roll int;
  v_hi int; v_left int;
  v_tier int;
  pr private.lottery_prizes;
  v_item text; v_pts int := 0; v_refund int := 0; v_price int;
  v_draw_id bigint;
begin
  v_actor := private.current_member(p_token);

  -- 회차 선택 + 잠금 (이 잠금이 같은 회차의 동시 구매를 직렬화)
  if p_round_id is not null then
    select * into v_round from private.lottery_pool_rounds
     where id = p_round_id and closed_at is null for update;
    if not found then
      raise exception '해당 회차는 마감됐거나 없어요.' using errcode = 'P0001';
    end if;
  else
    select * into v_round from private.lottery_pool_rounds
     where closed_at is null order by id desc limit 1 for update;
    -- 없거나 지난달에 열린 회차면 새 회차 발행 (「매달 1일」의 지연 구현)
    if not found
       or date_trunc('month', v_round.opened_at at time zone 'Asia/Seoul')
          < date_trunc('month', now() at time zone 'Asia/Seoul') then
      insert into private.lottery_pool_rounds default values returning * into v_round;
    end if;
  end if;

  -- 회차당 주 5장 한도 (회차 잠금 상태에서 카운트 — 동시 구매 안전)
  if (select count(*) from private.lottery_draws
      where member_id = v_actor.member_id and week_key = v_week
        and round_id = v_round.id) >= 5 then
    raise exception '이 회차에서는 이번 주에 최대 5장까지 살 수 있어요.' using errcode = 'P0001';
  end if;

  update private.members set point_balance = point_balance - 1000
   where id = v_actor.member_id and point_balance >= 1000;
  if not found then raise exception '포인트가 부족해요.' using errcode = 'P0001'; end if;
  insert into private.point_ledger(member_id, delta, reason, ref)
  values (v_actor.member_id, -1000, 'lottery_buy', 'r' || v_round.id);

  -- 남은 장수 비율로 1장 추첨·차감
  v_total := v_round.t1 + v_round.t2 + v_round.t3 + v_round.t4 + v_round.t5 + v_round.miss;
  v_roll := floor(random() * v_total)::int;
  if v_roll < v_round.t1 then v_tier := 1;
  elsif v_roll < v_round.t1 + v_round.t2 then v_tier := 2;
  elsif v_roll < v_round.t1 + v_round.t2 + v_round.t3 then v_tier := 3;
  elsif v_roll < v_round.t1 + v_round.t2 + v_round.t3 + v_round.t4 then v_tier := 4;
  elsif v_roll < v_round.t1 + v_round.t2 + v_round.t3 + v_round.t4 + v_round.t5 then v_tier := 5;
  else v_tier := null; end if;

  update private.lottery_pool_rounds set
    t1 = t1 - (case when v_tier = 1 then 1 else 0 end),
    t2 = t2 - (case when v_tier = 2 then 1 else 0 end),
    t3 = t3 - (case when v_tier = 3 then 1 else 0 end),
    t4 = t4 - (case when v_tier = 4 then 1 else 0 end),
    t5 = t5 - (case when v_tier = 5 then 1 else 0 end),
    miss = miss - (case when v_tier is null then 1 else 0 end)
  where id = v_round.id
  returning (t1 + t2 + t3), (t1 + t2 + t3 + t4 + t5 + miss) into v_hi, v_left;

  -- 회차 마감: 1·2·3등 소진(즉시 새 회차 발행) 또는 200장 완판(완판이면 상위 등수도 소진 상태)
  if v_hi = 0 or v_left = 0 then
    update private.lottery_pool_rounds set closed_at = now() where id = v_round.id;
    if v_hi = 0 then
      insert into private.lottery_pool_rounds default values;  -- 즉시 발행
    end if;
  end if;

  -- 경품 지급: 기존 로직 그대로 (lottery_prizes의 kind/item/points/choice 매핑 유지)
  if v_tier is not null then
    select * into pr from private.lottery_prizes where tier = v_tier;
    if pr.kind = 'item' then
      v_item := pr.item_id;
      if exists (select 1 from private.user_items u
                 where u.member_id = v_actor.member_id and u.item_id = v_item) then
        v_price := (select price from public.shop_items where id = v_item);
        v_refund := v_price;   /* 12/10 준형 님: 중복 아이템은 상점가 100% 환급 (전액) */
        update private.members set point_balance = point_balance + v_refund where id = v_actor.member_id;
        insert into private.point_ledger(member_id, delta, reason, ref)
        values (v_actor.member_id, v_refund, 'lottery_dup_refund', v_item);
      else
        insert into private.user_items(member_id, item_id) values (v_actor.member_id, v_item);
        insert into private.user_items(member_id, item_id)
        select v_actor.member_id, si.item_id from public.shop_set_items si
        where si.set_id = v_item
        on conflict (member_id, item_id) do nothing;
      end if;
      insert into private.lottery_draws(member_id, week_key, tier, item_id, points, refunded, round_id)
      values (v_actor.member_id, v_week, v_tier, v_item, 0, v_refund, v_round.id)
      returning id into v_draw_id;
    elsif pr.kind = 'points' then
      v_pts := pr.points;
      update private.members set point_balance = point_balance + v_pts where id = v_actor.member_id;
      insert into private.point_ledger(member_id, delta, reason, ref)
      values (v_actor.member_id, v_pts, 'lottery_prize', 'r' || v_round.id || ':' || v_tier);
      insert into private.lottery_draws(member_id, week_key, tier, points, round_id)
      values (v_actor.member_id, v_week, v_tier, v_pts, v_round.id)
      returning id into v_draw_id;
    elsif pr.kind = 'choice' then
      insert into private.lottery_draws(member_id, week_key, tier, claimed, pending_choices, round_id)
      values (v_actor.member_id, v_week, v_tier, false, pr.choice_items, v_round.id)
      returning id into v_draw_id;
      return jsonb_build_object('tier', v_tier, 'pending', true, 'draw_id', v_draw_id,
        'choices', to_jsonb(pr.choice_items),
        'remaining', v_left, 'round', v_round.id);
    end if;
  else
    insert into private.lottery_draws(member_id, week_key, tier, round_id)
    values (v_actor.member_id, v_week, null, v_round.id)
    returning id into v_draw_id;
  end if;

  return jsonb_build_object('tier', v_tier, 'item_id', v_item, 'points', v_pts, 'refunded', v_refund,
    'remaining', v_left, 'round', v_round.id);
end $function$;
commit;

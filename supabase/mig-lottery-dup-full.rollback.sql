-- ROLLBACK mig-lottery-dup-full.sql (2026-12-01 이전 라이브 정의로 복원)
create or replace function public.myhome_lottery_claim(p_token text, p_draw_id bigint, p_item text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor;
  d private.lottery_draws;
  v_price int; v_refund int := 0;
begin
  v_actor := private.current_member(p_token);
  update private.lottery_draws
     set claimed = true, item_id = p_item
   where id = p_draw_id
     and member_id = v_actor.member_id
     and claimed = false
     and p_item = any(pending_choices)
  returning * into d;
  if not found then
    raise exception '이미 받았거나 받을 수 없는 경품이에요.' using errcode = 'P0001';
  end if;
  if exists (select 1 from private.user_items u
             where u.member_id = v_actor.member_id and u.item_id = p_item) then
    -- 이미 보유한 쪽 선택: 상점가 30% 환급
    v_price := (select price from public.shop_items where id = p_item);
    v_refund := floor(v_price * 0.3)::int;
    update private.members set point_balance = point_balance + v_refund where id = v_actor.member_id;
    insert into private.point_ledger(member_id, delta, reason, ref)
    values (v_actor.member_id, v_refund, 'lottery_dup_refund', p_item);
    update private.lottery_draws set refunded = v_refund where id = d.id;
  else
    insert into private.user_items(member_id, item_id) values (v_actor.member_id, p_item);
  end if;
  return jsonb_build_object('ok', true, 'item_id', p_item, 'refunded', v_refund);
end $$;

create or replace function public.myhome_resell(p_token text, p_item text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor; v_buy int; v_sold int; v_paid int; v_refund int; v_cat text; v_limited boolean;
begin
  v_actor := private.current_member(p_token);
  -- 같은 회원의 동시 요청 직렬화(이중 환급 방지): 회원 행 잠금
  perform 1 from private.members where id = v_actor.member_id for update;
  select s.category, s.is_limited into v_cat, v_limited from public.shop_items s where s.id = p_item;
  if v_cat is null then
    raise exception '되팔 수 없는 아이템이에요.' using errcode = 'P0001';
  end if;
  -- 시즌(한정판매) 아이템: 혜민님 정책 확인 전까지 되팔기 차단
  if v_limited then
    raise exception '한정판매 아이템은 지금은 되팔 수 없어요.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from private.user_items u
                 where u.member_id = v_actor.member_id and u.item_id = p_item) then
    raise exception '가지고 있지 않은 아이템이에요.' using errcode = 'P0001';
  end if;
  select count(*) into v_buy  from private.point_ledger l
   where l.member_id = v_actor.member_id and l.reason = 'purchase' and l.ref = p_item;
  select count(*) into v_sold from private.point_ledger l
   where l.member_id = v_actor.member_id and l.reason = 'resale'   and l.ref = p_item;
  if v_buy <= v_sold then
    raise exception '구매로 얻은 아이템만 되팔 수 있어요.' using errcode = 'P0001';
  end if;
  -- 가장 최근 구매 내역의 실제 결제액(할인가였다면 그 가격 그대로)
  -- 출처 연결(v2): myhome_purchase는 원장 행과 user_items 행을 한 트랜잭션에서 넣으므로
  -- 두 created_at/acquired_at(now())이 같음. 현재 보유 행의 acquired_at이 그 구매 건과 정확히 같을 때만 환급.
  -- 무료·운영·세트·복권으로 (재)지급된 행은 시각이 달라 거부됨(fail closed).
  select -l.delta into v_paid from private.point_ledger l
   join private.user_items u on u.member_id = l.member_id and u.item_id = l.ref
  where l.member_id = v_actor.member_id and l.reason = 'purchase' and l.ref = p_item
    and u.acquired_at = l.created_at
  order by l.id desc limit 1;
  if v_paid is null or v_paid < 0 then
    raise exception '구매 기록과 연결되지 않은 아이템이라 되팔 수 없어요.' using errcode = 'P0001';
  end if;
  -- 환급액(2번 방식): KST 12/1까지 전액, 12/2부터 30%
  if (now() at time zone 'Asia/Seoul')::date <= date '2026-12-01' then
    v_refund := v_paid;
  else
    v_refund := floor(v_paid * 0.3)::int;
  end if;
  -- 보유 제거(배치·착용은 행과 함께 사라짐). 방 배경으로 쓰던 중이면 해제
  update private.myhome_rooms set bg_item_id = null, updated_at = now()
   where member_id = v_actor.member_id and bg_item_id = p_item;
  delete from private.user_items where member_id = v_actor.member_id and item_id = p_item;
  update private.members set point_balance = point_balance + v_refund where id = v_actor.member_id;
  insert into private.point_ledger(member_id, delta, reason, ref)
  values (v_actor.member_id, v_refund, 'resale', p_item);
  return jsonb_build_object('ok', true, 'refund', v_refund, 'paid', v_paid);
end $$;

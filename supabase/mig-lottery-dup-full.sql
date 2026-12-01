-- DRAFT→APPLY 복권 중복 당첨 환급 전액화 + resell NULL 보강 (2026-12-01)
-- 근거: 준형 2번 결정 + 오즈 비서실 결과(-P7kG6KgVnD_irjf1f-X): 모든 등수 중복 = 상점가 전액 환급
-- 1) myhome_lottery_claim: 중복 환급 floor(price*0.3) → price 전액 (라이브 본문에서 한 줄만 변경)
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
    -- 이미 보유한 쪽 선택: 상점가 전액 환급 (모든 등수 동일)
    v_price := (select price from public.shop_items where id = p_item);
    v_refund := v_price;
    update private.members set point_balance = point_balance + v_refund where id = v_actor.member_id;
    insert into private.point_ledger(member_id, delta, reason, ref)
    values (v_actor.member_id, v_refund, 'lottery_dup_refund', p_item);
    update private.lottery_draws set refunded = v_refund where id = d.id;
  else
    insert into private.user_items(member_id, item_id) values (v_actor.member_id, p_item);
  end if;
  return jsonb_build_object('ok', true, 'item_id', p_item, 'refunded', v_refund);
end $$;
-- 2) myhome_resell: is_limited NULL 방어(coalesce) — 로키 지적 보강, 동작 동일(컬럼 NOT NULL)
create or replace function public.myhome_resell(p_token text, p_item text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor; v_buy int; v_sold int; v_paid int; v_refund int; v_cat text; v_limited boolean;
begin
  v_actor := private.current_member(p_token);
  perform 1 from private.members where id = v_actor.member_id for update;
  select s.category, s.is_limited into v_cat, v_limited from public.shop_items s where s.id = p_item;
  if v_cat is null then
    raise exception '되팔 수 없는 아이템이에요.' using errcode = 'P0001';
  end if;
  if coalesce(v_limited, true) then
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
  select -l.delta into v_paid from private.point_ledger l
   join private.user_items u on u.member_id = l.member_id and u.item_id = l.ref
  where l.member_id = v_actor.member_id and l.reason = 'purchase' and l.ref = p_item
    and u.acquired_at = l.created_at
  order by l.id desc limit 1;
  if v_paid is null or v_paid < 0 then
    raise exception '구매 기록과 연결되지 않은 아이템이라 되팔 수 없어요.' using errcode = 'P0001';
  end if;
  if (now() at time zone 'Asia/Seoul')::date <= date '2026-12-01' then
    v_refund := v_paid;
  else
    v_refund := floor(v_paid * 0.3)::int;
  end if;
  update private.myhome_rooms set bg_item_id = null, updated_at = now()
   where member_id = v_actor.member_id and bg_item_id = p_item;
  delete from private.user_items where member_id = v_actor.member_id and item_id = p_item;
  update private.members set point_balance = point_balance + v_refund where id = v_actor.member_id;
  insert into private.point_ledger(member_id, delta, reason, ref)
  values (v_actor.member_id, v_refund, 'resale', p_item);
  return jsonb_build_object('ok', true, 'refund', v_refund, 'paid', v_paid);
end $$;

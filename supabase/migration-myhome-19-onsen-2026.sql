-- ===========================================================================
-- 마이홈 업데이트 19: 겨울 온천·찜질방 한정 세트 (2026-12-26 ~ 2027-01-25)
--   근거: 혜민 님 결정(12/26 00:00 오픈) + 뮤즈 확정본(오즈 전달 12/25 08:06)
--     · 빈 방 2종 각 6,000P / 가구 14종 2,000~3,500P / 아바타 6종 각 5,000P / 홈 세트 2종 각 12,000P
--     · 판매 기간 2026-12-26 ~ 2027-01-25, 할인 제외·재판매 없음
--     · 세트 구성: 세트1 = bg_30 + 가구 7종(개별 합계 19,500P), 세트2 = bg_31 + 가구 7종(18,000P)
--   · 이 파일은 상점 목록·세트 구성·세트 자동 배치만 다룹니다. 복권 경품 교체는 20번 파일.
--   · 아이템은 sale_start 2026-12-26 이라 실행해도 12/26 전에는 팔리지 않습니다(기간 자동 전환).
--   · 멱등: on conflict do nothing / create or replace
-- ===========================================================================
begin;

-- ① 상점 아이템 (카테고리: room 2 / furniture 14 / avatar 6 / set 2)
insert into public.shop_items (id, name, category, price, is_limited, sale_start, sale_end, asset_path) values
  -- 빈 방 2종
  ('bg_30_onsen_attic',   '다락방 설원 온천',          'room',       6000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/rooms/bg_30_onsen_attic.webp'),
  ('bg_31_onsen_ryokan',  '한옥 료칸 설원 온천',       'room',       6000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/rooms/bg_31_onsen_ryokan.webp'),
  -- 홈 세트 2종 (구성품 묶음)
  ('set_onsen_attic',    '다락방 설원 온천 홈 세트',   'set',       12000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/rooms/set_onsen_attic.webp'),
  ('set_onsen_ryokan',   '한옥 료칸 설원 온천 홈 세트','set',       12000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/rooms/set_onsen_ryokan.webp'),
  -- 가구 14종 — 세트 1 다락방 온천
  ('furn_onsen_hammock',   '라탄 행잉 해먹 의자',       'furniture', 3500, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_onsen_hammock.webp'),
  ('furn_onsen_shelf',     '원목 수납선반',             'furniture', 2500, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_onsen_shelf.webp'),
  ('furn_onsen_turntable', '원목 턴테이블 콘솔',        'furniture', 3500, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_onsen_turntable.webp'),
  ('furn_onsen_bench',     '파스텔 가운 벤치',          'furniture', 2500, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_onsen_bench.webp'),
  ('furn_onsen_basket',    '니트 담요 바구니와 노란 오리','furniture',2000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_onsen_basket.webp'),
  ('furn_onsen_teaset',    '크림 빈백 티테이블 세트',   'furniture', 3000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_onsen_teaset.webp'),
  ('furn_onsen_cat_set',   '아기 태비 고양이 방석',     'furniture', 2500, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_onsen_cat_set.webp'),
  -- 가구 14종 — 세트 2 한옥 료칸
  ('furn_ryokan_robe_rack',   '가운 옷걸이 행거',       'furniture', 2500, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_ryokan_robe_rack.webp'),
  ('furn_ryokan_tea_cabinet', '한지 등불 다기장',       'furniture', 3500, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_ryokan_tea_cabinet.webp'),
  ('furn_ryokan_brazier',     '미니 화로와 무쇠 주전자', 'furniture', 2500, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_ryokan_brazier.webp'),
  ('furn_ryokan_towel_bench', '수건 벤치와 스툴',       'furniture', 2500, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_ryokan_towel_bench.webp'),
  ('furn_ryokan_round_table', '둥근 좌식 테이블',       'furniture', 2000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_ryokan_round_table.webp'),
  ('furn_ryokan_low_table',   '다과상과 방석 세트',     'furniture', 3000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_ryokan_low_table.webp'),
  ('furn_ryokan_footbath',    '꽃잎 족욕통',            'furniture', 2000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/furniture/furn_ryokan_footbath.webp'),
  -- 아바타 6종 (전부 앉기 지원)
  ('av_56', '토끼귀 온천 핑크', 'avatar', 5000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/avatars/av_56_onsen_bunny_pink.webp'),
  ('av_57', '토끼귀 온천 블루', 'avatar', 5000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/avatars/av_57_onsen_bunny_blue.webp'),
  ('av_58', '온천 유카타 여',   'avatar', 5000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/avatars/av_58_onsen_yukata_f.webp'),
  ('av_59', '온천 유카타 남',   'avatar', 5000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/avatars/av_59_onsen_yukata_m.webp'),
  ('av_60', '찜질방 여',        'avatar', 5000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/avatars/av_60_onsen_jjimjil_f.webp'),
  ('av_61', '찜질방 남',        'avatar', 5000, true, date '2026-12-26', date '2027-01-25', 'assets/myhome/avatars/av_61_onsen_jjimjil_m.webp')
on conflict (id) do nothing;

-- ② 세트 구성
insert into public.shop_set_items (set_id, item_id) values
  ('set_onsen_attic', 'bg_30_onsen_attic'),
  ('set_onsen_attic', 'furn_onsen_hammock'),
  ('set_onsen_attic', 'furn_onsen_shelf'),
  ('set_onsen_attic', 'furn_onsen_turntable'),
  ('set_onsen_attic', 'furn_onsen_bench'),
  ('set_onsen_attic', 'furn_onsen_basket'),
  ('set_onsen_attic', 'furn_onsen_teaset'),
  ('set_onsen_attic', 'furn_onsen_cat_set'),
  ('set_onsen_ryokan', 'bg_31_onsen_ryokan'),
  ('set_onsen_ryokan', 'furn_ryokan_robe_rack'),
  ('set_onsen_ryokan', 'furn_ryokan_tea_cabinet'),
  ('set_onsen_ryokan', 'furn_ryokan_brazier'),
  ('set_onsen_ryokan', 'furn_ryokan_towel_bench'),
  ('set_onsen_ryokan', 'furn_ryokan_round_table'),
  ('set_onsen_ryokan', 'furn_ryokan_low_table'),
  ('set_onsen_ryokan', 'furn_ryokan_footbath')
on conflict do nothing;

-- ③ 세트 구매 시 자동 배치 — 세트별 좌표(허브 배치표 그대로)로 확장
create or replace function public.myhome_purchase_set(p_token text, p_set text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor; it public.shop_items;
  v_price int; v_added int := 0; v_skipped int := 0; r record;
  v_new text[] := '{}';
  v_placed int := 0; v_bg int := 0;
begin
  v_actor := private.current_member(p_token);
  select * into it from public.shop_items s
   where s.id = p_set and s.category = 'set' and s.active
     and (not s.is_limited or (now() at time zone 'Asia/Seoul')::date between s.sale_start and s.sale_end);
  if it.id is null then raise exception '지금은 판매하지 않는 세트예요.' using errcode = 'P0001'; end if;
  if exists (select 1 from private.user_items u
             where u.member_id = v_actor.member_id and u.item_id = p_set) then
    raise exception '이미 가지고 있는 세트예요.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.shop_set_items si where si.set_id = p_set) then
    raise exception '구성 정보가 없는 세트예요.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.shop_set_items si
                 where si.set_id = p_set
                   and not exists (select 1 from private.user_items u
                                   where u.member_id = v_actor.member_id and u.item_id = si.item_id)) then
    raise exception '세트 구성품을 이미 모두 가지고 있어요.' using errcode = 'P0001';
  end if;
  v_price := public.myhome_effective_price(p_set);
  update private.members set point_balance = point_balance - v_price
   where id = v_actor.member_id and point_balance >= v_price;
  if not found then raise exception '포인트가 부족해요.' using errcode = 'P0001'; end if;
  insert into private.point_ledger(member_id, delta, reason, ref)
  values (v_actor.member_id, -v_price, 'purchase_set', p_set);
  insert into private.user_items(member_id, item_id) values (v_actor.member_id, p_set);   -- 세트 자체(중복 구매 방지)
  for r in select item_id from public.shop_set_items where set_id = p_set loop
    insert into private.user_items(member_id, item_id)
    values (v_actor.member_id, r.item_id)
    on conflict (member_id, item_id) do nothing;
    if found then v_added := v_added + 1; v_new := v_new || r.item_id;
    else v_skipped := v_skipped + 1; end if;
  end loop;

  -- 자동 배치: 이번 구매로 새로 들어온 가구만, 세트별 지정 좌표로 (이미 배치된 행은 not u.placed 로 제외)
  update private.user_items u
     set placed = true, x = c.x, y = c.y, z = c.z, scale = c.scale
    from (values
      -- 크리스마스 세트 (2026-12-01 ~ 12-25, 기존 동작 유지)
      ('set_xmas_2026', 'furn_xmas_tree',       880, 250, 0, '보통'),
      ('set_xmas_2026', 'furn_xmas_firewood',   260, 770, 1, '작게'),
      ('set_xmas_2026', 'furn_xmas_sofa',       690, 680, 2, '크게'),
      ('set_xmas_2026', 'furn_xmas_armchair',   110, 830, 3, '보통'),
      ('set_xmas_2026', 'furn_xmas_teatable',   450, 860, 4, '보통'),
      ('set_xmas_2026', 'furn_xmas_giftbox',    920, 900, 5, '작게'),
      -- 다락방 설원 온천 세트 (허브 set1_placement_table.md)
      ('set_onsen_attic', 'furn_onsen_hammock',   740, 309, 0, '보통'),
      ('set_onsen_attic', 'furn_onsen_shelf',     112, 557, 1, '보통'),
      ('set_onsen_attic', 'furn_onsen_turntable', 880, 513, 2, '보통'),
      ('set_onsen_attic', 'furn_onsen_bench',     813, 739, 3, '크게'),
      ('set_onsen_attic', 'furn_onsen_basket',    878, 886, 4, '보통'),
      ('set_onsen_attic', 'furn_onsen_teaset',    150, 777, 5, '보통'),
      ('set_onsen_attic', 'furn_onsen_cat_set',   295, 920, 6, '크게'),
      -- 한옥 료칸 설원 온천 세트 (허브 set2_placement_table.md)
      ('set_onsen_ryokan', 'furn_ryokan_robe_rack',   195, 548, 0, '작게'),
      ('set_onsen_ryokan', 'furn_ryokan_tea_cabinet', 122, 689, 1, '보통'),
      ('set_onsen_ryokan', 'furn_ryokan_brazier',     894, 750, 2, '아주 작게'),
      ('set_onsen_ryokan', 'furn_ryokan_towel_bench', 320, 593, 3, '보통'),
      ('set_onsen_ryokan', 'furn_ryokan_round_table', 755, 860, 4, '보통'),
      ('set_onsen_ryokan', 'furn_ryokan_low_table',   339, 878, 5, '크게'),
      ('set_onsen_ryokan', 'furn_ryokan_footbath',    577, 888, 6, '작게')
    ) as c(set_id, item_id, x, y, z, scale)
   where u.member_id = v_actor.member_id
     and c.set_id = p_set
     and u.item_id = c.item_id
     and u.item_id = any (v_new)
     and not u.placed;
  get diagnostics v_placed = row_count;

  -- 배경: 세트의 빈 방이 이번 구매로 새로 들어왔을 때만 변경 (이미 가진 배경이면 방 설정 그대로)
  if 'bg_xmas_2026' = any (v_new) then
    insert into private.myhome_rooms (member_id, bg_item_id)
    values (v_actor.member_id, 'bg_xmas_2026')
    on conflict (member_id) do update set bg_item_id = excluded.bg_item_id, updated_at = now();
    v_bg := 1;
  elsif 'bg_30_onsen_attic' = any (v_new) then
    insert into private.myhome_rooms (member_id, bg_item_id)
    values (v_actor.member_id, 'bg_30_onsen_attic')
    on conflict (member_id) do update set bg_item_id = excluded.bg_item_id, updated_at = now();
    v_bg := 1;
  elsif 'bg_31_onsen_ryokan' = any (v_new) then
    insert into private.myhome_rooms (member_id, bg_item_id)
    values (v_actor.member_id, 'bg_31_onsen_ryokan')
    on conflict (member_id) do update set bg_item_id = excluded.bg_item_id, updated_at = now();
    v_bg := 1;
  end if;

  return jsonb_build_object('ok', true, 'price', v_price, 'added', v_added, 'skipped', v_skipped,
                            'auto_placed', v_placed + v_bg);
end $$;

revoke all on function public.myhome_purchase_set(text, text) from public;
grant execute on function public.myhome_purchase_set(text, text) to anon, authenticated;

-- ④ 복권 선택 수령: 세트를 고르면 구성품(빈 방 + 가구)도 함께 들어가게
--    (구매 경로 myhome_purchase_set 은 구성품을 펼치는데, 복권 수령 경로는 세트 하나만 들어가던 구멍)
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
    insert into private.user_items(member_id, item_id)
    select v_actor.member_id, si.item_id from public.shop_set_items si
    where si.set_id = p_item
    on conflict (member_id, item_id) do nothing;
  end if;
  return jsonb_build_object('ok', true, 'item_id', p_item, 'refunded', v_refund);
end $$;

revoke all on function public.myhome_lottery_claim(text, bigint, text) from public;
grant execute on function public.myhome_lottery_claim(text, bigint, text) to anon, authenticated;


-- ⑥ 단품 구매도 같은 기준(한국 날짜)으로 — 서버 시간대가 UTC 라 current_date 를 쓰면
--    한국 자정이 아니라 09:00 에 판매가 바뀌던 문제를 고칩니다.
create or replace function public.myhome_purchase(p_token text, p_item text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor; it public.shop_items; v_price int;
begin
  v_actor := private.current_member(p_token);
  select * into it from public.shop_items s
   where s.id = p_item and s.active
     and (not s.is_limited or (now() at time zone 'Asia/Seoul')::date between s.sale_start and s.sale_end);
  if it.id is null then raise exception '지금은 판매하지 않는 상품이에요.' using errcode = 'P0001'; end if;
  if exists (select 1 from private.user_items u
             where u.member_id = v_actor.member_id and u.item_id = p_item) then
    raise exception '이미 가지고 있는 아이템이에요.' using errcode = 'P0001';
  end if;
  v_price := public.myhome_effective_price(p_item);
  update private.members set point_balance = point_balance - v_price
   where id = v_actor.member_id and point_balance >= v_price;
  if not found then raise exception '포인트가 부족해요.' using errcode = 'P0001'; end if;
  insert into private.point_ledger(member_id, delta, reason, ref)
  values (v_actor.member_id, -v_price, 'purchase', p_item);
  insert into private.user_items(member_id, item_id) values (v_actor.member_id, p_item);
  return jsonb_build_object('ok', true, 'price', v_price);
end $$;

revoke all on function public.myhome_purchase(text, text) from public;
grant execute on function public.myhome_purchase(text, text) to anon, authenticated;

-- ⑤ 확인용 (읽기 전용)
select category, count(*), min(price), max(price)
  from public.shop_items
 where id like '%onsen%' or id in ('av_56','av_57','av_58','av_59','av_60','av_61')
 group by 1 order by 1;
select set_id, count(*) from public.shop_set_items where set_id like 'set_onsen%' group by 1 order by 1;

commit;

-- ===========================================================================
-- 마이홈 업데이트 18: 크리스마스 세트 구매 시 자동 배치 (12/5 혜민 승인, 뮤즈 스펙)
--   · 세트 구매 직후 ① 배경 bg_xmas_2026 자동 변경 + ② 가구 6종 지정 좌표 자동 배치
--   · 이번 구매로 "새로 들어온" 구성품만 대상: 이미 가진 것(skipped)·이미 배치된 행은 그대로
--   · 복권 1등(세트 경품) 경로는 이번 범위 밖 — 이 함수는 상점 구매 경로만 탄다
--   · 응답에 auto_placed 추가 (가구 배치 수 + 배경 변경 1). 프런트 doBuy가 >0이면 토스트 추가
--   · 기준 본문: supabase/migration-myhome-05-set.sql 의 myhome_purchase_set (v209 리포 그대로)
--     ※ 적용 전 피어가 라이브 본문과 diff 확인. 라이브가 다르면 아래 "변경분" 3개만 라이브 본문에 병합:
--       (가) declare 에 v_new/v_placed/v_bg 추가
--       (나) 구성품 insert 루프에서 성공 시 v_new 에 item_id 누적
--       (다) 루프 뒤 자동 배치 update + 배경 upsert + 응답 auto_placed
--   · 멱등: create or replace. 롤백 파일: migration-myhome-18-xmas-set-autoplace-rollback.sql
-- ===========================================================================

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
     and (not s.is_limited or current_date between s.sale_start and s.sale_end);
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

  -- 자동 배치: 이번 구매로 새로 들어온 가구만, 지정 좌표로 (이미 배치된 행은 not u.placed 로 제외)
  update private.user_items u
     set placed = true, x = c.x, y = c.y, z = c.z, scale = c.scale
    from (values
      ('furn_xmas_tree',     880, 250, 0, '보통'),
      ('furn_xmas_firewood', 260, 770, 1, '작게'),
      ('furn_xmas_sofa',     690, 680, 2, '크게'),
      ('furn_xmas_armchair', 110, 830, 3, '보통'),
      ('furn_xmas_teatable', 450, 860, 4, '보통'),
      ('furn_xmas_giftbox',  920, 900, 5, '작게')
    ) as c(item_id, x, y, z, scale)
   where u.member_id = v_actor.member_id
     and u.item_id = c.item_id
     and u.item_id = any (v_new)
     and not u.placed;
  get diagnostics v_placed = row_count;

  -- 배경: 이번 구매로 bg_xmas_2026 이 새로 들어왔을 때만 변경 (이미 가진 배경이면 방 설정 그대로)
  if 'bg_xmas_2026' = any (v_new) then
    insert into private.myhome_rooms (member_id, bg_item_id)
    values (v_actor.member_id, 'bg_xmas_2026')
    on conflict (member_id) do update set bg_item_id = excluded.bg_item_id, updated_at = now();
    v_bg := 1;
  end if;

  return jsonb_build_object('ok', true, 'price', v_price, 'added', v_added, 'skipped', v_skipped,
                            'auto_placed', v_placed + v_bg);
end $$;

revoke all on function public.myhome_purchase_set(text, text) from public;
grant execute on function public.myhome_purchase_set(text, text) to anon, authenticated;

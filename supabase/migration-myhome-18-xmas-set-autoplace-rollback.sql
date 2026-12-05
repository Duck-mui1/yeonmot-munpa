-- ===========================================================================
-- 롤백: 마이홈 업데이트 18 (크리스마스 세트 자동 배치) 되돌리기
--   · myhome_purchase_set 을 18 이전 본문(migration-myhome-05-set.sql, v209 리포 기준)으로 복원
--   · ※ 적용 전 피어가 라이브 본문을 덤프해 두고, 라이브가 05 와 다르면 그 라이브 본문으로 갈아끼울 것
--   · 배치·배경 데이터는 되돌리지 않음 (사용자가 드래그로 정리 가능, 데이터 손상 아님)
-- ===========================================================================

create or replace function public.myhome_purchase_set(p_token text, p_set text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor; it public.shop_items;
  v_price int; v_added int := 0; v_skipped int := 0; r record;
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
    if found then v_added := v_added + 1; else v_skipped := v_skipped + 1; end if;
  end loop;
  return jsonb_build_object('ok', true, 'price', v_price, 'added', v_added, 'skipped', v_skipped);
end $$;

revoke all on function public.myhome_purchase_set(text, text) from public;
grant execute on function public.myhome_purchase_set(text, text) to anon, authenticated;

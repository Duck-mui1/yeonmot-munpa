-- ===========================================================================
-- 연못 마이홈 06 — 보관함(꾸미기 서랍) 지원 (초안 · 검토용, 적용 아님)
--   · 혜민 님 지시(2026-11-30): 토르 확정 스펙 -P7f-xawodN4zkjJq4Zd 구현용
--   · 1) myhome_view_room placed 필터 버그 수정(로키 -P7bzEoNdjrFCleE4bv2):
--       방 주인에게는 보유 전체를, 다른 사람에게는 배치된 것만 반환
--   · 2) 배치/이동/크기/빼기/배경 RPC 신설 (user_items.placed,x,y,z,scale)
--   · 3) myhome_equip 카테고리-슬롯 일치 검증 + 같은 아이템 다른 슬롯 해제
--   · 로키 검토(16:56) 반영: NULL 슬롯/좌표/크기 명시 거부, 공개 items를 표시 필드 화이트리스트로
--   · 토르 확장(17:22): 착용 아바타도 scale 3단계 적용(배경 원근감 대응) — set_item_scale이
--     placed 아이템과 equipped_slot='avatar' 아이템을 받음. 배치 아바타와 착용 아바타는 별개 상태
--   · 로키 보강(17:29): 경로별 카탈로그 카테고리 검증 — placed는 가구/트리/아바타(17:34 확정 반영),
--     아바타 슬롯은 category='avatar'만(06 이전 구 데이터의 슬롯-카테고리 불일치 행 차단)
--   · 멱등: if not exists / create or replace. SQL Editor에서 그대로 실행.
-- ===========================================================================

-- (0) 크기 3단계(작게/보통/크게) 저장 칸
alter table private.user_items add column if not exists scale text not null default '보통';
do $$ begin
  alter table private.user_items add constraint user_items_scale_check
    check (scale in ('작게','보통','크게'));
exception when duplicate_object then null; end $$;

-- (1) 방 보기: 로키 계약(-P7f8cn3PZLPZ-qpnBha) 반영
--     · items = 방에 보이는 것(배치됨 + 장착 중) — 방문자에게도 동일
--     · owned_items = 보유 전체, 인증된 본인(viewer == owner)에게만. 상점·보관함이 사용
create or replace function public.myhome_view_room(p_owner uuid, p_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_viewer uuid;
begin
  if p_token is not null then
    begin v_viewer := (private.current_member(p_token)).member_id;
    exception when sqlstate '28000' then v_viewer := null; end;
  end if;
  if v_viewer is not null and v_viewer = p_owner then
    insert into private.myhome_rooms(member_id) values (p_owner) on conflict do nothing;
  end if;
  if not exists (select 1 from private.myhome_rooms r
                 where r.member_id = p_owner and (r.is_public or r.member_id = v_viewer)) then
    return null;
  end if;
  return jsonb_build_object(
    'room', (select to_jsonb(r) from private.myhome_rooms r where r.member_id = p_owner),
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                'item_id', i.item_id, 'placed', i.placed, 'equipped_slot', i.equipped_slot,
                'x', i.x, 'y', i.y, 'z', i.z, 'scale', i.scale)), '[]'::jsonb)
              from private.user_items i
              where i.member_id = p_owner and (i.placed or i.equipped_slot is not null)),
    'owned_items', case when v_viewer = p_owner then
              (select coalesce(jsonb_agg(to_jsonb(o)), '[]'::jsonb)
               from private.user_items o where o.member_id = p_owner)
              else null end);
end $$;

-- (2) 장착: 카테고리-슬롯 일치 검증 + 같은 아이템의 다른 슬롯 장착 해제 (로키 지적 보강)
create or replace function public.myhome_equip(p_token text, p_item text, p_slot text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor; v_cat text;
begin
  v_actor := private.current_member(p_token);
  if p_slot is null or p_slot not in ('avatar','costume','acc_head','acc_hand') then
    raise exception '잘못된 슬롯이에요.' using errcode = 'P0001';
  end if;
  select s.category into v_cat from public.shop_items s where s.id = p_item;
  if v_cat is null or v_cat <> p_slot then
    raise exception '이 아이템은 그 자리에 착용할 수 없어요.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from private.user_items u
                 where u.member_id = v_actor.member_id and u.item_id = p_item) then
    raise exception '가지고 있지 않은 아이템이에요.' using errcode = 'P0001';
  end if;
  if exists (select 1 from private.user_items u
             where u.member_id = v_actor.member_id and u.item_id = p_item and u.placed) then
    raise exception '배치 중인 아바타는 먼저 방에서 빼 주세요.' using errcode = 'P0001';
  end if;
  update private.user_items set equipped_slot = null
   where member_id = v_actor.member_id and (equipped_slot = p_slot or item_id = p_item);
  update private.user_items set equipped_slot = p_slot
   where member_id = v_actor.member_id and item_id = p_item;
  return jsonb_build_object('ok', true);
end $$;

-- (3) 방 배경 바꾸기: 보유한 room 카테고리만, null 이면 기본 배경
create or replace function public.myhome_set_background(p_token text, p_item text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if p_item is not null then
    if not exists (select 1 from private.user_items u
                   join public.shop_items s on s.id = u.item_id
                   where u.member_id = v_actor.member_id and u.item_id = p_item
                     and s.category = 'room') then
      raise exception '보유한 방 배경이 아니에요.' using errcode = 'P0001';
    end if;
  end if;
  insert into private.myhome_rooms(member_id, bg_item_id) values (v_actor.member_id, p_item)
  on conflict (member_id) do update set bg_item_id = excluded.bg_item_id, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

-- (4) 배치하기: 보유 가구/트리/아바타를 방 좌표에 놓기 (x,y 0~1000, z 0~999)
--     토르/뮤즈 17:34 확정: 아바타도 가구처럼 별도 배치 가능. 착용 중 아바타는 배치 불가(중복 렌더 방지)
create or replace function public.myhome_place_item(p_token text, p_item text, p_x int, p_y int,
                                                    p_z int default 0, p_scale text default '보통')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if p_x is null or p_y is null then
    raise exception '좌표가 비어 있어요.' using errcode = 'P0001';
  end if;
  if p_scale is null or p_scale not in ('작게','보통','크게') then
    raise exception '크기는 작게/보통/크게 중 하나예요.' using errcode = 'P0001';
  end if;
  if exists (select 1 from private.user_items u
             where u.member_id = v_actor.member_id and u.item_id = p_item
               and u.equipped_slot is not null) then
    raise exception '착용 중인 아바타는 착용 해제 후 배치해 주세요.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from private.user_items u
                 join public.shop_items s on s.id = u.item_id
                 where u.member_id = v_actor.member_id and u.item_id = p_item
                   and s.category in ('furniture','tree','avatar')) then
      raise exception '배치할 수 있는 보유 아이템이 아니에요.' using errcode = 'P0001';
  end if;
  update private.user_items
     set placed = true, x = greatest(0, least(1000, p_x)), y = greatest(0, least(1000, p_y)),
         z = greatest(0, least(999, coalesce(p_z, 0))), scale = p_scale
   where member_id = v_actor.member_id and item_id = p_item;
  return jsonb_build_object('ok', true);
end $$;

-- (5) 위치 이동: 배치된 아이템 좌표만 갱신
create or replace function public.myhome_move_item(p_token text, p_item text, p_x int, p_y int, p_z int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if p_x is null or p_y is null then
    raise exception '좌표가 비어 있어요.' using errcode = 'P0001';
  end if;
  update private.user_items
     set x = greatest(0, least(1000, p_x)), y = greatest(0, least(1000, p_y)),
         z = case when p_z is null then z else greatest(0, least(999, p_z)) end
   where member_id = v_actor.member_id and item_id = p_item and placed;
  if not found then raise exception '배치된 아이템이 아니에요.' using errcode = 'P0001'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- (6) 크기 바꾸기: 배치 아이템 + 착용 중 아바타(토르 17:22 확장: 배경 위 아바타 3단계 크기)
create or replace function public.myhome_set_item_scale(p_token text, p_item text, p_scale text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if p_scale is null or p_scale not in ('작게','보통','크게') then
    raise exception '크기는 작게/보통/크게 중 하나예요.' using errcode = 'P0001';
  end if;
  update private.user_items u set scale = p_scale
    from public.shop_items s
   where s.id = u.item_id
     and u.member_id = v_actor.member_id and u.item_id = p_item
     and ((u.placed and s.category in ('furniture','tree','avatar'))
          or (u.equipped_slot = 'avatar' and s.category = 'avatar'));
  if not found then raise exception '배치 또는 착용 중인 아이템이 아니에요.' using errcode = 'P0001'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- (7) 빼기: 방에서 치우기 (보유는 유지, 장착 상태는 건드리지 않음)
create or replace function public.myhome_unplace_item(p_token text, p_item text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  update private.user_items set placed = false
   where member_id = v_actor.member_id and item_id = p_item;
  if not found then raise exception '가지고 있지 않은 아이템이에요.' using errcode = 'P0001'; end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.myhome_view_room(uuid, text) from public;
grant execute on function public.myhome_view_room(uuid, text) to anon, authenticated;
revoke all on function public.myhome_equip(text, text, text) from public;
grant execute on function public.myhome_equip(text, text, text) to anon, authenticated;
revoke all on function public.myhome_set_background(text, text) from public;
grant execute on function public.myhome_set_background(text, text) to anon, authenticated;
revoke all on function public.myhome_place_item(text, text, int, int, int, text) from public;
grant execute on function public.myhome_place_item(text, text, int, int, int, text) to anon, authenticated;
revoke all on function public.myhome_move_item(text, text, int, int, int) from public;
grant execute on function public.myhome_move_item(text, text, int, int, int) to anon, authenticated;
revoke all on function public.myhome_set_item_scale(text, text, text) from public;
grant execute on function public.myhome_set_item_scale(text, text, text) to anon, authenticated;
revoke all on function public.myhome_unplace_item(text, text) from public;
grant execute on function public.myhome_unplace_item(text, text) to anon, authenticated;

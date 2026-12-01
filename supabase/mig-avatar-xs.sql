-- 마이홈 아바타 크기 4단계 (아주 작게 추가). 혜민 결정(뮤즈 글 -P7kpgrmhpsnMBKf5iv_), 준형 승인 12/1 18:03:26 wamid ...ZNjI1OTMA.
-- 라이브 함수 본문(12/1 18:04 조회)에서 검증 문구 두 줄만 바꾼 것. 기존 저장값(작게/보통/크게)은 그대로 통과 = 데이터 변경 없음.
begin;
alter table private.user_items drop constraint if exists user_items_scale_check;
alter table private.user_items add constraint user_items_scale_check
  check (scale in ('아주 작게','작게','보통','크게'));
CREATE OR REPLACE FUNCTION public.myhome_place_item(p_token text, p_item text, p_x integer, p_y integer, p_z integer DEFAULT 0, p_scale text DEFAULT '보통'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if p_x is null or p_y is null then
    raise exception '좌표가 비어 있어요.' using errcode = 'P0001';
  end if;
  if p_scale is null or p_scale not in ('아주 작게','작게','보통','크게') then
    raise exception '크기는 아주 작게/작게/보통/크게 중 하나예요.' using errcode = 'P0001';
  end if;
  if exists (select 1 from private.user_items u
             where u.member_id = v_actor.member_id and u.item_id = p_item
               and u.equipped_slot is not null) then
    raise exception '착용 중인 아바타는 착용 해제 후 배치해 주세요.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from private.user_items u
                 join public.shop_items s on s.id = u.item_id
                 where u.member_id = v_actor.member_id and u.item_id = p_item
                   and s.category in ('furniture','tree','avatar','pet')) then
      raise exception '배치할 수 있는 보유 아이템이 아니에요.' using errcode = 'P0001';
  end if;
  update private.user_items
     set placed = true, x = greatest(0, least(1000, p_x)), y = greatest(0, least(1000, p_y)),
         z = greatest(0, least(999, coalesce(p_z, 0))), scale = p_scale
   where member_id = v_actor.member_id and item_id = p_item;
  return jsonb_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.myhome_set_item_scale(p_token text, p_item text, p_scale text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if p_scale is null or p_scale not in ('아주 작게','작게','보통','크게') then
    raise exception '크기는 아주 작게/작게/보통/크게 중 하나예요.' using errcode = 'P0001';
  end if;
  update private.user_items u set scale = p_scale
    from public.shop_items s
   where s.id = u.item_id
     and u.member_id = v_actor.member_id and u.item_id = p_item
     and ((u.placed and s.category in ('furniture','tree','avatar','pet'))
          or (u.equipped_slot = 'avatar' and s.category = 'avatar'));
  if not found then raise exception '배치 또는 착용 중인 아이템이 아니에요.' using errcode = 'P0001'; end if;
  return jsonb_build_object('ok', true);
end $function$;
commit;

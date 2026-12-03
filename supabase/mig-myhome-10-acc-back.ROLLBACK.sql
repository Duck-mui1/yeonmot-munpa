-- 롤백: 12/2 적용 전 라이브 본문 (pg_get_functiondef)
CREATE OR REPLACE FUNCTION public.myhome_equip(p_token text, p_item text, p_slot text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
     and ((u.placed and s.category in ('furniture','tree','avatar','pet','acc_head','acc_hand','wings'))
          or (u.equipped_slot in ('avatar','acc_head','acc_hand') and s.category = u.equipped_slot));
  if not found then raise exception '배치 또는 착용 중인 아이템이 아니에요.' using errcode = 'P0001'; end if;
  return jsonb_build_object('ok', true);
end $function$;

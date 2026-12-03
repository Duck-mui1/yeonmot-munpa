CREATE OR REPLACE FUNCTION public.myhome_view_room(p_owner uuid, p_token text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$

;

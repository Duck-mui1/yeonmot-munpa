-- migration-myhome-12-visitcount.sql (DRAFT, 스타크)
-- 마이홈 '방문 0' -> 실제 총 방문 횟수. myhome_view_room 이 'visits'(int) 를 함께 돌려준다.
-- 총 방문 횟수 = private.visit_logs 에서 room_user_id = 이 방 주인인 행 수 (같은 사람이 여러 번 와도 매번 센다).
-- 주의: 아래 함수 본문은 repo 의 migration-myhome-06 기준이다. 라이브 본문과 다를 수 있으니
--       적용 전에 라이브 본문과 비교하고, 달라졌으면 'visits' 한 줄만 라이브 본문에 더할 것.
-- 롤백: migration-myhome-06 의 myhome_view_room 본문으로 create or replace (visits 줄만 빠짐).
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
    'visits', (select count(*) from private.visit_logs v where v.room_user_id = p_owner),
    'owned_items', case when v_viewer = p_owner then
              (select coalesce(jsonb_agg(to_jsonb(o)), '[]'::jsonb)
               from private.user_items o where o.member_id = p_owner)
              else null end);
end $$;

revoke all on function public.myhome_view_room(uuid, text) from public;
grant execute on function public.myhome_view_room(uuid, text) to anon, authenticated;

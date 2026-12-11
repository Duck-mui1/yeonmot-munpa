-- 핀볼 이벤트 '맵 고르기' (준형님 지시 2026-12-11, 5·6번 단계)
--   pinball_events.map_idx 추가 + 운영진이 맵을 저장하는 함수. 판 코드(장애물)는 건드리지 않는다.
-- 롤백: mig-pinball-27-map.ROLLBACK.sql
alter table private.pinball_events add column if not exists map_idx integer not null default 0;

create or replace function public.pinball_event_set_map(p_token text, p_event_id uuid, p_map integer)
returns jsonb language plpgsql security definer set search_path to '' as $f$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_ev private.pinball_events;
  v_map integer := coalesce(p_map, 0);
begin
  if v_map < 0 or v_map > 4 then
    raise exception '맵 번호는 0~4만 쓸 수 있어요.' using errcode = '22023';
  end if;
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status = 'closed' then
    raise exception '마감된 이벤트는 맵을 바꿀 수 없어요.' using errcode = '22023';
  end if;
  update private.pinball_events set map_idx = v_map where id = p_event_id;
  perform private.log_admin(v_actor.member_id, 'pinball.event.map', 'pinball_event', p_event_id::text,
                            jsonb_build_object('map_idx', v_map));
  return jsonb_build_object('ok', true, 'id', p_event_id, 'map_idx', v_map);
end $f$;

revoke all on function public.pinball_event_set_map(text, uuid, integer) from public;
grant execute on function public.pinball_event_set_map(text, uuid, integer) to anon, authenticated;

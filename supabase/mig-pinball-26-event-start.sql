-- 핀볼 이벤트 '라이브 시작 시간' (준형님 7단계 순서 1·4번, 2026-12-11)
--   pinball_events.starts_at 추가 + 운영진이 시각을 저장하는 함수
-- 롤백: mig-pinball-26-event-start.ROLLBACK.sql
alter table private.pinball_events add column if not exists starts_at timestamptz;

create or replace function public.pinball_event_set_start(p_token text, p_event_id uuid, p_starts_at timestamptz)
returns jsonb language plpgsql security definer set search_path to '' as $f$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_ev private.pinball_events;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status = 'closed' then
    raise exception '마감된 이벤트는 시작 시간을 바꿀 수 없어요.' using errcode = '22023';
  end if;
  update private.pinball_events set starts_at = p_starts_at where id = p_event_id;
  perform private.log_admin(v_actor.member_id, 'pinball.event.start_at', 'pinball_event', p_event_id::text,
                            jsonb_build_object('starts_at', p_starts_at));
  return jsonb_build_object('ok', true, 'id', p_event_id, 'starts_at', p_starts_at);
end $f$;

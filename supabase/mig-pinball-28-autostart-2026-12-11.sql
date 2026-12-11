-- 28 (12/11 준형 님): 준비완료 + 시작 시간 자동 시작
--   · pinball_events.ready_at / autostart_note 추가
--   · public.pinball_event_set_ready: 운영진이 [준비완료]를 눌러 자동 시작을 무장/해제
--   · private.pinball_autostart: 1분마다 도는 pg_cron. 준비완료된 방이 시작 시간을 지나면 자동으로 진행 시작
--   · 안전장치: 준비완료를 누르지 않은 방은 시작 시간이 지나도 자동 시작하지 않는다. 참가 볼·경품이 없으면 시작하지 않고 사유를 남긴다.
-- 롤백: mig-pinball-28-autostart-2026-12-11.ROLLBACK.sql
alter table private.pinball_events add column if not exists ready_at timestamptz;
alter table private.pinball_events add column if not exists autostart_note text;

create or replace function public.pinball_event_set_ready(p_token text, p_event_id uuid, p_ready boolean default true)
returns jsonb language plpgsql security definer set search_path to '' as $f$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_ev private.pinball_events;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status <> 'open' then
    raise exception '참가자 모집 중인 방에서만 준비완료를 쓸 수 있어요.' using errcode = '22023';
  end if;

  if coalesce(p_ready, true) then
    if v_ev.starts_at is null then
      raise exception '4번에서 시작 시간을 먼저 정해 주세요.' using errcode = '22023';
    end if;
    if v_ev.starts_at <= now() then
      raise exception '시작 시간이 이미 지났어요. 4번에서 앞으로 시간을 정해 주세요.' using errcode = '22023';
    end if;
    if not exists (select 1 from private.pinball_prizes where event_id = p_event_id and status = 'pending') then
      raise exception '경품을 먼저 넣어 주세요.' using errcode = '22023';
    end if;
    if not exists (select 1 from private.pinball_entries where event_id = p_event_id and status = 'waiting') then
      raise exception '참가자(볼)가 없어요. 볼을 가진 문파원이 있어야 시작할 수 있어요.' using errcode = '22023';
    end if;
    update private.pinball_events
       set ready_at = now(),
           autostart_note = '준비완료 · 시작 시간에 자동으로 시작해요'
     where id = p_event_id
    returning * into v_ev;
  else
    update private.pinball_events
       set ready_at = null,
           autostart_note = '준비완료를 취소했어요 · 자동으로 시작하지 않아요'
     where id = p_event_id
    returning * into v_ev;
  end if;

  perform private.log_admin(v_actor.member_id, 'pinball.event.ready', 'pinball_event', p_event_id::text,
                            jsonb_build_object('ready', coalesce(p_ready, true), 'starts_at', v_ev.starts_at));
  return jsonb_build_object('id', v_ev.id, 'status', v_ev.status, 'ready_at', v_ev.ready_at,
                            'starts_at', v_ev.starts_at, 'autostart_note', v_ev.autostart_note);
end $f$;

create or replace function private.pinball_autostart()
returns integer language plpgsql security definer set search_path to '' as $f$
declare
  v_row private.pinball_events;
  v_started integer := 0;
begin
  for v_row in
    select * from private.pinball_events
     where status = 'open'
       and ready_at is not null
       and starts_at is not null
       and starts_at <= now()
     for update
  loop
    if not exists (select 1 from private.pinball_entries where event_id = v_row.id and status = 'waiting') then
      update private.pinball_events
         set ready_at = null,
             autostart_note = '참가 볼이 없어 시작하지 못했어요'
       where id = v_row.id;
      perform private.log_admin(null, 'pinball.event.autostart_blocked', 'pinball_event', v_row.id::text,
                                jsonb_build_object('reason', 'no_balls'));
      continue;
    end if;
    if not exists (select 1 from private.pinball_prizes where event_id = v_row.id and status = 'pending') then
      update private.pinball_events
         set ready_at = null,
             autostart_note = '경품이 없어 시작하지 못했어요'
       where id = v_row.id;
      perform private.log_admin(null, 'pinball.event.autostart_blocked', 'pinball_event', v_row.id::text,
                                jsonb_build_object('reason', 'no_prize'));
      continue;
    end if;
    update private.pinball_events
       set status = 'running',
           started_at = coalesce(started_at, now()),
           autostart_note = '시작 시간이 되어 자동으로 시작했어요'
     where id = v_row.id;
    perform private.log_admin(null, 'pinball.event.autostart', 'pinball_event', v_row.id::text,
                              jsonb_build_object('starts_at', v_row.starts_at));
    v_started := v_started + 1;
  end loop;
  return v_started;
end $f$;

grant execute on function public.pinball_event_set_ready(text, uuid, boolean) to anon, authenticated;

select cron.unschedule('pinball-autostart') where exists (select 1 from cron.job where jobname = 'pinball-autostart');
select cron.schedule('pinball-autostart', '* * * * *', $$select private.pinball_autostart()$$);

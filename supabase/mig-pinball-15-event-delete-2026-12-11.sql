-- 핀볼 이벤트(방) 삭제 — 운영진이 직접 지울 수 있게 (12/11 준형 님 지시)
--   · 운영진(admin·officer)만. ai_admin은 서버가 거절한다.
--   · 지우기 전에 이벤트·참가·진행기록·경품을 통째로 백업 테이블에 남긴다(되살릴 수 있게).
--   · 당첨·지급이 걸린 이벤트는 지우지 않고 [마감]으로 정리하라고 알려 준다.
-- 롤백: mig-pinball-15-event-delete-2026-12-11.ROLLBACK.sql

create table if not exists private.pinball_events_deleted (
  id uuid primary key,
  event_json jsonb not null,
  entries_json jsonb not null,
  steps_json jsonb not null,
  prizes_json jsonb not null,
  tickets_json jsonb not null default '[]'::jsonb,
  deleted_by uuid,
  deleted_at timestamp with time zone not null default now(),
  note text
);

revoke all on private.pinball_events_deleted from public;

-- 지우기 전 확인용: 무엇이 몇 건 걸려 있는지
create or replace function public.pinball_event_delete_info(p_token text, p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.require_staff(p_token);
  v_status text;
  v_entries integer;
  v_steps integer;
  v_prizes integer;
  v_drawn integer;
  v_tickets integer;
begin
  select e.status into v_status from private.pinball_events e where e.id = p_event_id;
  if v_status is null then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  select count(*) into v_entries from private.pinball_entries where event_id = p_event_id;
  select count(*) into v_steps   from private.pinball_steps   where event_id = p_event_id;
  select count(*) into v_prizes  from private.pinball_prizes  where event_id = p_event_id;
  select count(*) into v_drawn   from private.pinball_prizes
    where event_id = p_event_id
      and (status = 'drawn' or awarded_member_id is not null or payout_status is not null);
  select count(*) into v_tickets from private.pinball_tickets where used_event_id = p_event_id;

  return jsonb_build_object(
    'id', p_event_id,
    'status', v_status,
    'entries', v_entries,
    'steps', v_steps,
    'prizes', v_prizes,
    'drawn', v_drawn,
    'tickets', v_tickets,
    'records', v_entries + v_steps + v_prizes,
    'can_delete', v_drawn = 0,
    'reason', case when v_drawn > 0
                   then '당첨·지급 기록이 걸린 이벤트예요. 지우지 말고 [마감]으로 정리해 주세요.'
                   else null end
  );
end $function$;

-- 실제 삭제: 백업 남기고 이벤트 행을 지운다(참가·진행기록·경품은 함께 정리됨)
create or replace function public.pinball_event_delete(p_token text, p_event_id uuid, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.require_staff(p_token);
  v_ev private.pinball_events;
  v_entries jsonb;
  v_steps jsonb;
  v_prizes jsonb;
  v_tickets jsonb;
  v_drawn integer;
  v_count integer;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  select count(*) into v_drawn from private.pinball_prizes
    where event_id = p_event_id
      and (status = 'drawn' or awarded_member_id is not null or payout_status is not null);
  if v_drawn > 0 then
    raise exception '당첨·지급 기록이 걸린 이벤트예요. 지우지 말고 [마감]으로 정리해 주세요.' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]'::jsonb) into v_entries
    from private.pinball_entries x where x.event_id = p_event_id;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.seq), '[]'::jsonb) into v_steps
    from private.pinball_steps x where x.event_id = p_event_id;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.position), '[]'::jsonb) into v_prizes
    from private.pinball_prizes x where x.event_id = p_event_id;
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_tickets
    from private.pinball_tickets x where x.used_event_id = p_event_id;

  insert into private.pinball_events_deleted
    (id, event_json, entries_json, steps_json, prizes_json, tickets_json, deleted_by, note)
  values
    (p_event_id, to_jsonb(v_ev), v_entries, v_steps, v_prizes, v_tickets,
     v_actor.member_id, nullif(btrim(coalesce(p_note, '')), ''))
  on conflict (id) do update
    set event_json = excluded.event_json,
        entries_json = excluded.entries_json,
        steps_json = excluded.steps_json,
        prizes_json = excluded.prizes_json,
        tickets_json = excluded.tickets_json,
        deleted_by = excluded.deleted_by,
        deleted_at = now(),
        note = excluded.note;

  delete from private.pinball_events where id = p_event_id;
  get diagnostics v_count = row_count;

  perform private.log_admin(v_actor.member_id, 'pinball.event.delete', 'pinball_event',
                            p_event_id::text,
                            jsonb_build_object('title', v_ev.title, 'status', v_ev.status,
                                               'entries', jsonb_array_length(v_entries),
                                               'steps', jsonb_array_length(v_steps),
                                               'prizes', jsonb_array_length(v_prizes)));

  return jsonb_build_object('id', p_event_id, 'deleted', v_count > 0,
                            'entries', jsonb_array_length(v_entries),
                            'steps', jsonb_array_length(v_steps),
                            'prizes', jsonb_array_length(v_prizes),
                            'tickets', jsonb_array_length(v_tickets));
end $function$;

grant execute on function public.pinball_event_delete_info(text, uuid) to anon, authenticated;
grant execute on function public.pinball_event_delete(text, uuid, text) to anon, authenticated;

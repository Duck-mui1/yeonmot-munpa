-- 문파 핀볼: 테스트 이벤트 강제 삭제(백업 유지) — 2026-12-11
-- 준형님 요청: 당첨 기록이 있어도 '포인트·지급이 없는 테스트 이벤트'는 운영진이 확인 후 지울 수 있게.
-- 지운 기록은 private.pinball_events_deleted 에 그대로 백업된다.

drop function if exists public.pinball_event_delete(text, uuid, text);

create or replace function public.pinball_event_delete(
  p_token text, p_event_id uuid, p_note text default null, p_force boolean default false
) returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.require_staff(p_token);
  v_ev private.pinball_events;
  v_entries jsonb;
  v_steps jsonb;
  v_prizes jsonb;
  v_tickets jsonb;
  v_drawn integer;
  v_paid integer;
  v_points integer;
  v_count integer;
  v_note text;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  select count(*) into v_drawn from private.pinball_prizes
    where event_id = p_event_id
      and (status = 'drawn' or awarded_member_id is not null or payout_status is not null);

  if v_drawn > 0 and not coalesce(p_force, false) then
    raise exception '당첨·지급 기록이 걸린 이벤트예요. 지우지 말고 [마감]으로 정리해 주세요.' using errcode = '22023';
  end if;

  if coalesce(p_force, false) then
    /* 포인트가 실제로 나간 기록이 있으면 강제 삭제도 막는다 */
    select count(*) into v_paid from private.pinball_prizes
      where event_id = p_event_id and coalesce(payout_status, '') in ('done','paid','granted');
    select count(*) into v_points from private.point_ledger l
      where l.ref = p_event_id::text or l.ref = 'pinball:' || p_event_id::text;
    if v_paid > 0 or v_points > 0 then
      raise exception '포인트 지급이 끝난 이벤트는 지울 수 없어요. 기록 보존을 위해 [마감]으로 정리해 주세요.' using errcode = '22023';
    end if;
  end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]'::jsonb) into v_entries
    from private.pinball_entries x where x.event_id = p_event_id;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.seq), '[]'::jsonb) into v_steps
    from private.pinball_steps x where x.event_id = p_event_id;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.position), '[]'::jsonb) into v_prizes
    from private.pinball_prizes x where x.event_id = p_event_id;
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_tickets
    from private.pinball_tickets x where x.used_event_id = p_event_id;

  v_note := nullif(btrim(coalesce(p_note, '')), '');
  if coalesce(p_force, false) then
    v_note := coalesce(v_note || ' · ', '') || '강제 삭제(당첨 ' || v_drawn || '건, 포인트 지급 없음)';
  end if;

  insert into private.pinball_events_deleted
    (id, event_json, entries_json, steps_json, prizes_json, tickets_json, deleted_by, note)
  values
    (p_event_id, to_jsonb(v_ev), v_entries, v_steps, v_prizes, v_tickets,
     v_actor.member_id, v_note)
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
                                               'prizes', jsonb_array_length(v_prizes),
                                               'forced', coalesce(p_force, false),
                                               'drawn', v_drawn));

  return jsonb_build_object('id', p_event_id, 'deleted', v_count > 0,
                            'entries', jsonb_array_length(v_entries),
                            'steps', jsonb_array_length(v_steps),
                            'prizes', jsonb_array_length(v_prizes),
                            'tickets', jsonb_array_length(v_tickets),
                            'forced', coalesce(p_force, false));
end;
$function$;

grant execute on function public.pinball_event_delete(text, uuid, text, boolean) to anon, authenticated;

-- 화면이 '지울 수 있는지/강제로 지울 수 있는지'를 함께 알려 준다
create or replace function public.pinball_event_delete_info(p_token text, p_event_id uuid)
returns jsonb
language plpgsql security definer set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.require_staff(p_token);
  v_status text;
  v_entries integer;
  v_steps integer;
  v_prizes integer;
  v_drawn integer;
  v_paid integer;
  v_points integer;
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
  select count(*) into v_paid from private.pinball_prizes
    where event_id = p_event_id and coalesce(payout_status, '') in ('done','paid','granted');
  select count(*) into v_points from private.point_ledger l
    where l.ref = p_event_id::text or l.ref = 'pinball:' || p_event_id::text;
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
    'can_force', v_drawn > 0 and v_paid = 0 and v_points = 0,
    'reason', case when v_drawn > 0
                   then '당첨·지급 기록이 걸린 이벤트예요. 지우지 말고 [마감]으로 정리해 주세요.'
                   else null end,
    'force_reason', case when v_drawn > 0 and v_paid = 0 and v_points = 0
                         then '당첨 기록 ' || v_drawn || '건이 있지만 포인트 지급은 없어요. 백업하고 지울 수 있어요.'
                         when v_drawn > 0
                         then '포인트 지급이 끝난 이벤트라 지울 수 없어요. [마감]으로 정리해 주세요.'
                         else null end
  );
end;
$function$;

grant execute on function public.pinball_event_delete_info(text, uuid) to anon, authenticated;

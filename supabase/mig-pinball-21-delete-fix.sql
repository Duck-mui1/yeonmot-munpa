-- 핀볼 21: [이벤트·방 삭제] 가 참가 기록이 있는 방에서 실패하던 문제 (2026-12-11 02:38 실화면 점검 중 발견)
--   전: 삭제 백업을 만들 때 pinball_entries 를 x.created_at 으로 정렬 → 그 열이 없어서 'column x.created_at does not exist' 로 실패
--   후: x.entered_at 으로 정렬 (참가 시각). 그 외 동작·백업 내용은 그대로.
-- 롤백: mig-pinball-21-delete-fix.ROLLBACK.sql
CREATE OR REPLACE FUNCTION public.pinball_event_delete(p_token text, p_event_id uuid, p_note text DEFAULT NULL::text, p_force boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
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

  select coalesce(jsonb_agg(to_jsonb(x) order by x.entered_at), '[]'::jsonb) into v_entries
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

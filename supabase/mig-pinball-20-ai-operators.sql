-- 핀볼 20: AI관리자(AI오리1~5) 계정에 핀볼 운영 권한 (준형님 지시 2026-12-11 02:29)
--   전: private.require_staff 는 admin·officer 만 허용 → AI오리 계정은 이벤트 만들기·진행·삭제가 서버에서 거절('운영진만 쓸 수 있어요.')
--   후: 핀볼 함수만 private.require_pinball_staff 를 써서 admin·officer·ai_admin 을 허용.
--   포인트 지급(pinball_payout_pending)·주간 정산(pinball_weekly_grant)·포인트 지급/이름변경/핀 재설정 같은 다른 운영 기능은 그대로 admin·officer 전용(돈·개인정보 보호).
-- 롤백: mig-pinball-20-ai-operators.ROLLBACK.sql
create or replace function private.require_pinball_staff(p_token text)
returns private.session_actor language plpgsql stable security definer set search_path = '' as $function$
declare a private.session_actor := private.current_member(p_token);
begin
  if a.member_role not in ('admin','officer','ai_admin') then
    raise exception '운영진만 쓸 수 있어요.' using errcode = '42501';
  end if;
  return a;
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_draw_next(p_token text, p_event_id uuid, p_all boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_ev    private.pinball_events;
  v_seq   integer;
  v_wait  integer;
  v_hash  bigint;
  v_pick  integer;
  v_entry record;
  v_dropped jsonb := '[]'::jsonb;
  v_finish jsonb := null;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status <> 'running' then
    raise exception '진행 중인 이벤트에서만 뽑을 수 있어요.' using errcode = '22023';
  end if;

  loop
    select count(*) into v_wait from private.pinball_entries
     where event_id = p_event_id and status = 'waiting';
    exit when v_wait <= 1;

    v_seq := v_ev.step_seq + 1;
    v_hash := ('x' || substr(md5(v_ev.seed || ':drop:' || v_seq), 1, 8))::bit(32)::bigint;
    v_pick := ((v_hash & 2147483647) % v_wait)::integer;

    select e.id, e.member_id, e.ticket_id, m.nickname into v_entry
      from private.pinball_entries e join private.members m on m.id = e.member_id
     where e.event_id = p_event_id and e.status = 'waiting'
     order by e.id offset v_pick limit 1;

    update private.pinball_entries set status = 'out', drop_seq = v_seq where id = v_entry.id;
    insert into private.pinball_steps (event_id, seq, kind, member_id, payload)
    values (p_event_id, v_seq, 'drop', v_entry.member_id,
            jsonb_build_object('pick', v_pick, 'waiting_before', v_wait, 'ball', v_entry.ticket_id))
    on conflict (event_id, seq) do nothing;
    update private.pinball_events set step_seq = v_seq where id = p_event_id returning * into v_ev;

    v_dropped := v_dropped || jsonb_build_object('member_id', v_entry.member_id,
                                                 'nickname', v_entry.nickname, 'ball', v_entry.ticket_id);
    exit when not coalesce(p_all, false);
  end loop;

  /* v392 (준형님 지시 2:34): 뽑기만 하고 마감하지 않는다 — 등수·경품 확정은 운영진이 [마감]을 누를 때.
     라이브 구간 동안 화면 기록이 쌓이고, 마감에서 순위가 공개된다. */
  select count(*) into v_wait from private.pinball_entries
   where event_id = p_event_id and status = 'waiting';

  perform private.log_admin(v_actor.member_id, 'pinball.draw', 'pinball_event', p_event_id::text,
                            jsonb_build_object('dropped', jsonb_array_length(v_dropped),
                                               'finished', v_finish is not null));
  return jsonb_build_object('ok', true, 'dropped', v_dropped,
                            'dropped_count', jsonb_array_length(v_dropped),
                            'finished', v_finish is not null, 'finish', v_finish);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_entries_sync(p_token text, p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_ev private.pinball_events;
  v_added integer;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status not in ('draft','open') then
    raise exception '참가자는 이벤트를 시작하기 전까지만 바꿀 수 있어요.' using errcode = '22023';
  end if;
  v_added := private.pinball_sync_entries(p_event_id);
  perform private.log_admin(v_actor.member_id, 'pinball.entry.sync', 'pinball_event',
                            p_event_id::text, jsonb_build_object('added', v_added));
  return jsonb_build_object('ok', true, 'added', v_added);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_entry_add(p_token text, p_event_id uuid, p_member_id uuid, p_ticket_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_ev private.pinball_events;
  v_member private.members;
  v_ticket private.pinball_tickets;
  v_entry private.pinball_entries;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status not in ('draft','open') then
    raise exception '참가자는 이벤트를 시작하기 전까지만 바꿀 수 있어요.' using errcode = '22023';
  end if;

  select * into v_member from private.members where id = p_member_id;
  if not found then
    raise exception '문파원을 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_member.status <> 'active' then
    raise exception '활동 중인 문파원만 참가할 수 있어요.' using errcode = '22023';
  end if;

  if p_ticket_id is null then
    select * into v_ticket from private.pinball_tickets
     where member_id = p_member_id and status = 'unused'
     order by granted_at, id limit 1 for update;
  else
    select * into v_ticket from private.pinball_tickets where id = p_ticket_id for update;
  end if;
  if v_ticket.id is null then
    raise exception '그 문파원은 참가할 볼이 없어요. 볼을 먼저 사거나 받아야 해요.' using errcode = '22023';
  end if;
  if v_ticket.member_id <> p_member_id then
    raise exception '다른 사람의 볼이에요.' using errcode = '42501';
  end if;
  if v_ticket.status <> 'unused' then
    raise exception '이미 쓴 볼이에요.' using errcode = '22023';
  end if;

  if not private.pinball_capacity_ok(p_event_id, p_member_id) then
    raise exception '참가 볼은 최대 200개, 번호는 50번까지, 한 사람 볼은 최대 4개까지예요.' using errcode = '22023';
  end if;

  update private.pinball_tickets
     set status = 'used', used_event_id = p_event_id, used_at = now()
   where id = v_ticket.id;

  insert into private.pinball_entries (event_id, member_id, ticket_id)
  values (p_event_id, p_member_id, v_ticket.id)
  on conflict do nothing
  returning * into v_entry;

  if v_entry.id is null then
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  perform private.log_admin(v_actor.member_id, 'pinball.entry.add', 'pinball_event',
                            p_event_id::text, jsonb_build_object('member_id', p_member_id, 'ticket_id', v_ticket.id));

  return jsonb_build_object('ok', true, 'entry_id', v_entry.id, 'ticket_id', v_ticket.id);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_entry_remove(p_token text, p_event_id uuid, p_member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_ev private.pinball_events;
  v_entry private.pinball_entries;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status not in ('draft','open') then
    raise exception '참가자는 이벤트를 시작하기 전까지만 바꿀 수 있어요.' using errcode = '22023';
  end if;
  select * into v_entry from private.pinball_entries
   where event_id = p_event_id and member_id = p_member_id and status = 'waiting'
   order by id limit 1 for update;
  if not found then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  delete from private.pinball_entries where id = v_entry.id;
  if v_entry.ticket_id is not null then
    update private.pinball_tickets
       set status = 'unused', used_event_id = null, used_at = null
     where id = v_entry.ticket_id and used_event_id = p_event_id;
  end if;
  perform private.log_admin(v_actor.member_id, 'pinball.entry.remove', 'pinball_event',
                            p_event_id::text, jsonb_build_object('member_id', p_member_id));
  return jsonb_build_object('ok', true, 'removed', p_member_id);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_entry_remove_one(p_token text, p_entry_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_entry private.pinball_entries;
  v_status text;
begin
  select * into v_entry from private.pinball_entries where id = p_entry_id for update;
  if not found then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  select status into v_status from private.pinball_events where id = v_entry.event_id;
  if v_status not in ('draft','open') then
    raise exception '참가자는 이벤트를 시작하기 전까지만 바꿀 수 있어요.' using errcode = '22023';
  end if;
  delete from private.pinball_entries where id = v_entry.id;
  if v_entry.ticket_id is not null then
    update private.pinball_tickets set status = 'unused', used_event_id = null, used_at = null
     where id = v_entry.ticket_id and used_event_id = v_entry.event_id;
  end if;
  perform private.log_admin(v_actor.member_id, 'pinball.entry.remove', 'pinball_event',
                            v_entry.event_id::text, jsonb_build_object('entry_id', p_entry_id));
  return jsonb_build_object('ok', true, 'removed', p_entry_id);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_event_cancel(p_token text, p_event_id uuid, p_note text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_set private.pinball_settings;
  v_ev private.pinball_events;
  v_row record;
  v_refund integer := 0;
  v_seq integer;
begin
  select * into v_set from private.pinball_settings where id = 1;
  if not coalesce(v_set.payout_enabled, false) then
    return jsonb_build_object('ok', false, 'reason', 'switch_off',
                              'message', '지급 스위치가 꺼져 있어서 환불도 실행하지 않았어요.');
  end if;
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status = 'closed' then
    raise exception '이미 끝난 이벤트는 취소할 수 없어요.' using errcode = '22023';
  end if;

  for v_row in select t.id, t.member_id, t.price_paid
                 from private.pinball_entries e
                 join private.pinball_tickets t on t.id = e.ticket_id
                where e.event_id = p_event_id and t.price_paid > 0 and t.status = 'used'
  loop
    insert into private.point_ledger (member_id, delta, reason, ref)
    values (v_row.member_id, v_row.price_paid, 'pinball_refund', p_event_id::text);
    update private.members set point_balance = point_balance + v_row.price_paid where id = v_row.member_id;
    v_refund := v_refund + v_row.price_paid;
  end loop;

  update private.pinball_tickets set status = 'void', used_event_id = null
   where used_event_id = p_event_id;
  update private.pinball_entries set status = 'out' where event_id = p_event_id and status = 'waiting';

  v_seq := v_ev.step_seq + 1;
  insert into private.pinball_steps (event_id, seq, kind, payload)
  values (p_event_id, v_seq, 'close', jsonb_build_object('reason', 'cancelled',
          'refund', v_refund, 'note', btrim(coalesce(p_note, ''))))
  on conflict (event_id, seq) do nothing;
  update private.pinball_events set status = 'closed', closed_at = coalesce(closed_at, now()), step_seq = v_seq
   where id = p_event_id;

  perform private.log_admin(v_actor.member_id, 'pinball.event.cancel', 'pinball_event',
                            p_event_id::text, jsonb_build_object('refund', v_refund));
  return jsonb_build_object('ok', true, 'refunded', v_refund);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_event_create(p_token text, p_title text, p_live_mode text DEFAULT 'app'::text, p_stream_url text DEFAULT NULL::text, p_replay_url text DEFAULT NULL::text, p_note text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_title text := btrim(coalesce(p_title, ''));
  v_mode  text := coalesce(nullif(btrim(p_live_mode), ''), 'app');
  v_ev    private.pinball_events;
  v_added integer;
begin
  if char_length(v_title) = 0 then
    raise exception '핀볼 이벤트 이름을 적어 주세요.' using errcode = '22023';
  end if;
  if v_mode not in ('app','youtube','both') then
    raise exception '진행 방식이 올바르지 않아요.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_note, '')) > 300 then
    raise exception '메모는 300자까지 적을 수 있어요.' using errcode = '22023';
  end if;

  insert into private.pinball_events (title, note, live_mode, stream_url, replay_url, created_by)
  values (v_title, coalesce(p_note, ''), v_mode,
          nullif(btrim(coalesce(p_stream_url, '')), ''),
          nullif(btrim(coalesce(p_replay_url, '')), ''),
          v_actor.member_id)
  returning * into v_ev;

  update private.pinball_events set seed_hash = private.pinball_seed_hash(seed)
   where id = v_ev.id returning * into v_ev;

  v_added := private.pinball_sync_entries(v_ev.id);

  perform private.log_admin(v_actor.member_id, 'pinball.event.create', 'pinball_event',
                            v_ev.id::text, jsonb_build_object('title', v_ev.title, 'auto_entries', v_added));

  return jsonb_build_object(
    'id', v_ev.id, 'title', v_ev.title, 'status', v_ev.status,
    'live_mode', v_ev.live_mode, 'seed_hash', v_ev.seed_hash,
    'created_at', v_ev.created_at, 'auto_entries', v_added
  );
end $function$;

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

CREATE OR REPLACE FUNCTION public.pinball_event_delete_info(p_token text, p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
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

CREATE OR REPLACE FUNCTION public.pinball_event_list(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_staff_read(p_token);
  v_out jsonb;
begin
  select coalesce(jsonb_agg(row_json order by created_at desc), '[]'::jsonb)
    into v_out
    from (
      select e.created_at,
             jsonb_build_object(
               'id', e.id, 'title', e.title, 'status', e.status,
               'live_mode', e.live_mode, 'seed_hash', e.seed_hash,
               'created_at', e.created_at, 'started_at', e.started_at, 'closed_at', e.closed_at,
               'prize_total', (select count(*) from private.pinball_prizes p where p.event_id = e.id),
               'prize_drawn', (select count(*) from private.pinball_prizes p
                                where p.event_id = e.id and p.status = 'drawn'),
               'participants', (select count(*) from private.pinball_entries n where n.event_id = e.id),
               'step_seq', e.step_seq
             ) as row_json
        from private.pinball_events e
    ) t;
  return jsonb_build_object('events', v_out, 'payout_enabled',
    coalesce((select payout_enabled from private.pinball_settings where id = 1), false));
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_event_reopen_copy(p_token text, p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_src private.pinball_events;
  v_new private.pinball_events;
  v_title text;
  v_prizes integer := 0;
  v_entries integer := 0;
  v_seq integer;
begin
  select * into v_src from private.pinball_events where id = p_event_id;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  v_title := left(btrim(coalesce(v_src.title, '이벤트')) || ' (새 판)', 60);

  insert into private.pinball_events (title, note, live_mode, stream_url, replay_url, created_by, status, opened_at)
  values (v_title, coalesce(v_src.note, ''), v_src.live_mode, v_src.stream_url, v_src.replay_url,
          v_actor.member_id, 'open', now())
  returning * into v_new;

  update private.pinball_events set seed_hash = private.pinball_seed_hash(seed)
   where id = v_new.id returning * into v_new;

  insert into private.pinball_prizes
    (event_id, position, item_id, label, point_value, status, kind, qty, note, internal_item_id)
  select v_new.id, p.position, p.item_id, p.label, p.point_value, 'pending', p.kind, p.qty, p.note, p.internal_item_id
    from private.pinball_prizes p
   where p.event_id = p_event_id
   order by p.position;
  get diagnostics v_prizes = row_count;

  insert into private.pinball_entries (event_id, member_id, no, status)
  select v_new.id, e.member_id, e.no, 'waiting'
    from private.pinball_entries e
   where e.event_id = p_event_id
   order by e.no;
  get diagnostics v_entries = row_count;

  v_seq := v_new.step_seq + 1;
  insert into private.pinball_steps (event_id, seq, kind, payload)
  values (v_new.id, v_seq, 'open', jsonb_build_object('seed_hash', v_new.seed_hash, 'auto_entries', v_entries, 'copied_from', p_event_id));
  update private.pinball_events set step_seq = v_seq where id = v_new.id returning * into v_new;

  perform private.log_admin(v_actor.member_id, 'pinball.event.reopen_copy', 'pinball_event',
                            v_new.id::text,
                            jsonb_build_object('from', p_event_id, 'title', v_new.title,
                                               'prizes', v_prizes, 'entries', v_entries));

  return jsonb_build_object('id', v_new.id, 'title', v_new.title, 'status', v_new.status,
                            'prizes', v_prizes, 'entries', v_entries, 'copied_from', p_event_id);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_event_set_status(p_token text, p_event_id uuid, p_status text, p_stream_url text DEFAULT NULL::text, p_replay_url text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_ev private.pinball_events;
  v_next text := btrim(coalesce(p_status, ''));
  v_seq integer;
  v_added integer := 0;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_next not in ('open','running','closed') then
    raise exception '바꿀 수 있는 상태가 아니에요.' using errcode = '22023';
  end if;
  if not (
       (v_ev.status = 'draft'   and v_next in ('open','closed'))
    or (v_ev.status = 'open'    and v_next in ('running','closed'))
    or (v_ev.status = 'running' and v_next = 'closed')
  ) then
    raise exception '지금 상태에서는 그 상태로 바꿀 수 없어요.' using errcode = '22023';
  end if;
  if v_next = 'running' and not exists (
       select 1 from private.pinball_prizes where event_id = p_event_id and status = 'pending'
  ) then
    raise exception '경품을 먼저 넣어 주세요.' using errcode = '22023';
  end if;
  if v_next = 'running' and not exists (
       select 1 from private.pinball_entries where event_id = p_event_id and status = 'waiting'
  ) then
    raise exception '참가자(볼)가 없어요. 볼을 가진 문파원이 있어야 시작할 수 있어요.' using errcode = '22023';
  end if;

  /* v392 (준형님 지시 2:34): [마감]에서 등수·경품을 확정한다.
     라이브 동안에는 볼만 떨어지고, 마감을 눌러야 순위가 공개된다. */
  if v_next = 'closed' and v_ev.status = 'running' then
    perform private.pinball_finish(p_event_id);
    perform private.log_admin(v_actor.member_id, 'pinball.event.status', 'pinball_event',
                              p_event_id::text, jsonb_build_object('status', 'closed', 'auto_entries', 0, 'finished', true));
    select * into v_ev from private.pinball_events where id = p_event_id;
    return jsonb_build_object('id', v_ev.id, 'status', v_ev.status, 'step_seq', v_ev.step_seq,
                              'auto_entries', 0, 'finished', true);
  end if;

  if v_next = 'open' then
    v_added := private.pinball_sync_entries(p_event_id);
  end if;

  update private.pinball_events
     set status    = v_next,
         opened_at = case when v_next = 'open'    then coalesce(opened_at, now()) else opened_at end,
         started_at= case when v_next = 'running' then coalesce(started_at, now()) else started_at end,
         closed_at = case when v_next = 'closed'  then coalesce(closed_at, now()) else closed_at end,
         stream_url = coalesce(nullif(btrim(coalesce(p_stream_url, '')), ''), stream_url),
         replay_url = coalesce(nullif(btrim(coalesce(p_replay_url, '')), ''), replay_url)
   where id = p_event_id
  returning * into v_ev;

  if v_next = 'open' then
    v_seq := v_ev.step_seq + 1;
    insert into private.pinball_steps (event_id, seq, kind, payload)
    values (p_event_id, v_seq, 'open', jsonb_build_object('seed_hash', v_ev.seed_hash, 'auto_entries', v_added));
    update private.pinball_events set step_seq = v_seq where id = p_event_id
    returning * into v_ev;
  end if;

  perform private.log_admin(v_actor.member_id, 'pinball.event.status', 'pinball_event',
                            p_event_id::text, jsonb_build_object('status', v_next, 'auto_entries', v_added));

  return jsonb_build_object('id', v_ev.id, 'status', v_ev.status, 'step_seq', v_ev.step_seq,
                            'auto_entries', v_added);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_internal_item_add(p_token text, p_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_name text := btrim(coalesce(p_name, ''));
  v_row private.pinball_internal_items;
  v_next integer;
begin
  if v_name = '' then
    raise exception '아이템 이름을 적어 주세요.' using errcode = '22023';
  end if;
  if char_length(v_name) > 40 then
    raise exception '아이템 이름은 40자까지 적을 수 있어요.' using errcode = '22023';
  end if;
  if exists (select 1 from private.pinball_internal_items
              where active and lower(name) = lower(v_name)) then
    raise exception '이미 목록에 있는 이름이에요.' using errcode = '22023';
  end if;
  select coalesce(max(sort_order), 0) + 10 into v_next
    from private.pinball_internal_items;
  insert into private.pinball_internal_items (name, sort_order, created_by)
  values (v_name, v_next, v_actor.member_id)
  returning * into v_row;
  perform private.log_admin(v_actor.member_id, 'pinball.internal.add', 'pinball_internal',
                            v_row.id::text, jsonb_build_object('name', v_row.name));
  return jsonb_build_object('id', v_row.id, 'name', v_row.name);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_internal_item_delete(p_token text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_row private.pinball_internal_items;
begin
  select * into v_row from private.pinball_internal_items where id = p_id for update;
  if not found then
    raise exception '목록에 없는 아이템이에요.' using errcode = 'P0002';
  end if;
  update private.pinball_internal_items set active = false where id = p_id;
  perform private.log_admin(v_actor.member_id, 'pinball.internal.delete', 'pinball_internal',
                            p_id::text, jsonb_build_object('name', v_row.name));
  return jsonb_build_object('ok', true, 'id', p_id);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_internal_items(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_staff_read(p_token);
  v_rows jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name,
           'created_at', i.created_at) order by i.sort_order, i.created_at), '[]'::jsonb)
    into v_rows
    from private.pinball_internal_items i
   where i.active;
  return jsonb_build_object('items', v_rows);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_prize_add(p_token text, p_event_id uuid, p_kind text DEFAULT 'item'::text, p_item_id text DEFAULT NULL::text, p_label text DEFAULT NULL::text, p_point_value integer DEFAULT 0, p_qty integer DEFAULT 1, p_note text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_ev private.pinball_events;
  v_item public.shop_items;
  v_kind text := coalesce(nullif(btrim(p_kind), ''), 'item');
  v_item_id text := nullif(btrim(coalesce(p_item_id, '')), '');
  v_label text := btrim(coalesce(p_label, ''));
  v_note text := btrim(coalesce(p_note, ''));
  v_pos integer;
  v_prize private.pinball_prizes;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status not in ('draft','open') then
    raise exception '뽑기를 시작한 뒤에는 경품을 바꿀 수 없어요.' using errcode = '22023';
  end if;
  if v_kind not in ('item','point','internal') then
    raise exception '경품 종류가 올바르지 않아요.' using errcode = '22023';
  end if;
  if char_length(v_note) > 200 then
    raise exception '경품 설명은 200자까지 적을 수 있어요.' using errcode = '22023';
  end if;
  if coalesce(p_qty, 1) < 1 or coalesce(p_qty, 1) > 99 then
    raise exception '수량은 1~99 사이로 적어 주세요.' using errcode = '22023';
  end if;

  if v_kind = 'item' then
    if v_item_id is null then
      raise exception '상점 아이템을 골라 주세요.' using errcode = '22023';
    end if;
    select * into v_item from public.shop_items where id = v_item_id;
    if not found then
      raise exception '상점에 없는 아이템이에요.' using errcode = '22023';
    end if;
    if v_label = '' then v_label := v_item.name; end if;
  elsif v_kind = 'point' then
    if coalesce(p_point_value, 0) <= 0 then
      raise exception '포인트 값을 적어 주세요.' using errcode = '22023';
    end if;
    if v_label = '' then v_label := '포인트 ' || p_point_value || 'P'; end if;
  else
    if v_label = '' then
      raise exception '도깨비의세계 아이템 이름을 적어 주세요.' using errcode = '22023';
    end if;
  end if;

  select coalesce(max(position), 0) + 1 into v_pos
    from private.pinball_prizes where event_id = p_event_id;
  if v_pos > 5 then
    raise exception '경품은 1~5등까지, 5개까지만 넣을 수 있어요.' using errcode = '22023';
  end if;

  insert into private.pinball_prizes (event_id, position, kind, item_id, label, point_value, qty, note)
  values (p_event_id, v_pos, v_kind, v_item_id, v_label, greatest(coalesce(p_point_value,0),0),
          coalesce(p_qty,1), v_note)
  returning * into v_prize;

  perform private.log_admin(v_actor.member_id, 'pinball.prize.add', 'pinball_prize',
                            v_prize.id::text, jsonb_build_object('event_id', p_event_id,
                            'position', v_pos, 'kind', v_kind));

  return jsonb_build_object('id', v_prize.id, 'position', v_prize.position,
                            'kind', v_prize.kind, 'label', v_prize.label,
                            'item_id', v_prize.item_id, 'point_value', v_prize.point_value,
                            'qty', v_prize.qty, 'status', v_prize.status);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_prize_add_v2(p_token text, p_event_id uuid, p_kind text DEFAULT 'item'::text, p_item_id text DEFAULT NULL::text, p_point_value integer DEFAULT 0, p_qty integer DEFAULT 1, p_note text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_ev private.pinball_events;
  v_shop public.shop_items;
  v_ii private.pinball_internal_items;
  v_kind text := coalesce(nullif(btrim(p_kind), ''), 'item');
  v_ref text := nullif(btrim(coalesce(p_item_id, '')), '');
  v_iid uuid;
  v_label text := '';
  v_note text := btrim(coalesce(p_note, ''));
  v_pos integer;
  v_prize private.pinball_prizes;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status not in ('draft','open') then
    raise exception '뽑기를 시작한 뒤에는 경품을 바꿀 수 없어요.' using errcode = '22023';
  end if;
  if v_kind not in ('item','point','internal') then
    raise exception '경품 종류가 올바르지 않아요.' using errcode = '22023';
  end if;
  if char_length(v_note) > 200 then
    raise exception '경품 설명은 200자까지 적을 수 있어요.' using errcode = '22023';
  end if;
  if coalesce(p_qty, 1) < 1 or coalesce(p_qty, 1) > 99 then
    raise exception '수량은 1~99 사이로 적어 주세요.' using errcode = '22023';
  end if;

  if v_kind = 'item' then
    if v_ref is null then
      raise exception '상점 아이템을 목록에서 골라 주세요.' using errcode = '22023';
    end if;
    select * into v_shop from public.shop_items where id = v_ref;
    if not found then
      raise exception '상점에 없는 아이템이에요.' using errcode = '22023';
    end if;
    v_label := v_shop.name;
  elsif v_kind = 'point' then
    if coalesce(p_point_value, 0) <= 0 then
      raise exception '포인트 값을 적어 주세요.' using errcode = '22023';
    end if;
    v_label := '포인트 ' || p_point_value || 'P';
  else
    if v_ref is null then
      raise exception '도깨비의세계 아이템을 목록에서 골라 주세요.' using errcode = '22023';
    end if;
    begin
      v_iid := v_ref::uuid;
    exception when others then
      raise exception '도깨비의세계 아이템을 목록에서 골라 주세요.' using errcode = '22023';
    end;
    select * into v_ii from private.pinball_internal_items where id = v_iid and active;
    if not found then
      raise exception '목록에 없는 아이템이에요.' using errcode = '22023';
    end if;
    v_label := v_ii.name;
    v_ref := null;
  end if;

  select coalesce(max(position), 0) + 1 into v_pos
    from private.pinball_prizes where event_id = p_event_id;
  if v_pos > 5 then
    raise exception '경품은 1~5등까지, 5개까지만 넣을 수 있어요.' using errcode = '22023';
  end if;

  insert into private.pinball_prizes
    (event_id, position, kind, item_id, internal_item_id, label, point_value, qty, note)
  values (p_event_id, v_pos, v_kind, v_ref, v_iid, v_label,
          greatest(coalesce(p_point_value, 0), 0), coalesce(p_qty, 1), v_note)
  returning * into v_prize;

  perform private.log_admin(v_actor.member_id, 'pinball.prize.add', 'pinball_prize',
                            v_prize.id::text, jsonb_build_object('event_id', p_event_id,
                            'position', v_pos, 'kind', v_kind, 'label', v_label));

  return jsonb_build_object('id', v_prize.id, 'position', v_prize.position,
                            'kind', v_prize.kind, 'label', v_prize.label,
                            'item_id', v_prize.item_id, 'internal_item_id', v_prize.internal_item_id,
                            'point_value', v_prize.point_value, 'qty', v_prize.qty,
                            'status', v_prize.status);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_prize_add_v3(p_token text, p_event_id uuid, p_position integer, p_kind text DEFAULT 'item'::text, p_item_id text DEFAULT NULL::text, p_point_value integer DEFAULT 0, p_note text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_ev private.pinball_events;
  v_shop public.shop_items;
  v_ii private.pinball_internal_items;
  v_kind text := coalesce(nullif(btrim(p_kind), ''), 'item');
  v_ref text := nullif(btrim(coalesce(p_item_id, '')), '');
  v_iid uuid;
  v_label text := '';
  v_note text := btrim(coalesce(p_note, ''));
  v_pos integer;
  v_prize private.pinball_prizes;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status not in ('draft','open') then
    raise exception '뽑기를 시작한 뒤에는 경품을 바꿀 수 없어요.' using errcode = '22023';
  end if;
  if v_kind not in ('item','point','internal') then
    raise exception '경품 종류가 올바르지 않아요.' using errcode = '22023';
  end if;
  if char_length(v_note) > 200 then
    raise exception '경품 설명은 200자까지 적을 수 있어요.' using errcode = '22023';
  end if;
  if p_position is null or p_position < 1 or p_position > 5 then
    raise exception '등수는 1~5등 중에서 골라 주세요.' using errcode = '22023';
  end if;

  if v_kind = 'item' then
    if v_ref is null then
      raise exception '상점 아이템을 목록에서 골라 주세요.' using errcode = '22023';
    end if;
    select * into v_shop from public.shop_items where id = v_ref;
    if not found then
      raise exception '상점에 없는 아이템이에요.' using errcode = '22023';
    end if;
    v_label := v_shop.name;
  elsif v_kind = 'point' then
    if coalesce(p_point_value, 0) <= 0 then
      raise exception '포인트 값을 적어 주세요.' using errcode = '22023';
    end if;
    v_label := '포인트 ' || p_point_value || 'P';
  else
    if v_ref is null then
      raise exception '도깨비의세계 아이템을 목록에서 골라 주세요.' using errcode = '22023';
    end if;
    begin
      v_iid := v_ref::uuid;
    exception when others then
      raise exception '도깨비의세계 아이템을 목록에서 골라 주세요.' using errcode = '22023';
    end;
    select * into v_ii from private.pinball_internal_items where id = v_iid and active;
    if not found then
      raise exception '목록에 없는 아이템이에요.' using errcode = '22023';
    end if;
    v_label := v_ii.name;
    v_ref := null;
  end if;

  v_pos := p_position;
  if (select count(*) from private.pinball_prizes where event_id = p_event_id and position = v_pos) >= 5 then
    raise exception '같은 등수에는 경품을 5개까지 넣을 수 있어요.' using errcode = '22023';
  end if;

  insert into private.pinball_prizes
    (event_id, position, kind, item_id, internal_item_id, label, point_value, qty, note)
  values (p_event_id, v_pos, v_kind, v_ref, v_iid, v_label,
          greatest(coalesce(p_point_value, 0), 0), 1, v_note)
  returning * into v_prize;

  perform private.log_admin(v_actor.member_id, 'pinball.prize.add', 'pinball_prize',
                            v_prize.id::text, jsonb_build_object('event_id', p_event_id,
                            'position', v_pos, 'kind', v_kind, 'label', v_label));

  return jsonb_build_object('id', v_prize.id, 'position', v_prize.position,
                            'kind', v_prize.kind, 'label', v_prize.label,
                            'item_id', v_prize.item_id, 'internal_item_id', v_prize.internal_item_id,
                            'point_value', v_prize.point_value, 'qty', v_prize.qty,
                            'status', v_prize.status);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_prize_handover(p_token text, p_prize_id uuid, p_done boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_prize private.pinball_prizes;
begin
  select * into v_prize from private.pinball_prizes where id = p_prize_id for update;
  if not found then
    raise exception '경품을 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_prize.kind <> 'internal' then
    raise exception '도깨비의세계 아이템만 전달 체크를 할 수 있어요.' using errcode = '22023';
  end if;
  if v_prize.status <> 'drawn' then
    raise exception '아직 당첨자가 없어요.' using errcode = '22023';
  end if;
  if coalesce(p_done, true) then
    update private.pinball_prizes
       set handed_over_at = coalesce(handed_over_at, now()), handed_over_by = v_actor.member_id
     where id = p_prize_id;
  else
    update private.pinball_prizes
       set handed_over_at = null, handed_over_by = null
     where id = p_prize_id;
  end if;
  perform private.log_admin(v_actor.member_id, 'pinball.prize.handover', 'pinball_prize',
                            p_prize_id::text, jsonb_build_object('done', coalesce(p_done, true)));
  return jsonb_build_object('ok', true, 'handed_over', coalesce(p_done, true));
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_prize_remove(p_token text, p_prize_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_prize private.pinball_prizes;
  v_status text;
begin
  select * into v_prize from private.pinball_prizes where id = p_prize_id for update;
  if not found then
    raise exception '경품을 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  select status into v_status from private.pinball_events where id = v_prize.event_id;
  if v_status not in ('draft','open') or v_prize.status <> 'pending' then
    raise exception '이미 뽑았거나 진행 중인 이벤트의 경품은 지울 수 없어요.' using errcode = '22023';
  end if;
  delete from private.pinball_prizes where id = p_prize_id;
  perform private.log_admin(v_actor.member_id, 'pinball.prize.remove', 'pinball_prize',
                            p_prize_id::text, jsonb_build_object('event_id', v_prize.event_id));
  return jsonb_build_object('ok', true, 'removed', p_prize_id);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_weekly_preview(p_token text, p_run_ids uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_staff_read(p_token);
  v_key   text := private.pinball_week_key(p_run_ids);
  v_set   private.pinball_settings;
  v_rows  jsonb;
  v_cnt   integer;
  v_runs  jsonb;
begin
  select * into v_set from private.pinball_settings where id = 1;
  select coalesce(jsonb_agg(jsonb_build_object(
           'member_id', w.member_id, 'nickname', w.nickname,
           'has_ball', exists(select 1 from private.pinball_tickets t
                               where t.member_id = w.member_id and t.source = 'weekly_4of4'
                                 and t.source_ref = v_key),
           'has_points', exists(select 1 from private.point_admin_grants g
                                 where g.member_id = w.member_id
                                   and g.request_id = md5('pinball_weekly:' || v_key || ':' || w.member_id)::uuid)
         ) order by w.nickname), '[]'::jsonb)
    into v_rows
    from private.pinball_week_rows(p_run_ids) w;
  v_cnt := jsonb_array_length(v_rows);

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'content_key', r.content_key,
           'period_start', r.period_start, 'period_end', r.period_end,
           'entries', (select count(*) from private.content_run_entries e where e.run_id = r.id)
         ) order by r.content_key), '[]'::jsonb)
    into v_runs
    from private.content_runs r
   where case
           when p_run_ids is null or cardinality(p_run_ids) = 0 then
             r.id in (select distinct on (c.content_key) c.id from private.content_runs c
                       order by c.content_key, c.period_start desc)
           else r.id = any(p_run_ids)
         end;

  return jsonb_build_object(
    'week', v_key, 'runs', v_runs, 'count', v_cnt, 'members', v_rows,
    'weekly_point', coalesce(v_set.weekly_point, 1000), 'weekly_ball', coalesce(v_set.weekly_ball, 1),
    'payout_enabled', coalesce(v_set.payout_enabled, false)
  );
end $function$;

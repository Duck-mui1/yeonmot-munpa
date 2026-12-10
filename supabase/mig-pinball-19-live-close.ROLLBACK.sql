-- 롤백: mig-pinball-19-live-close.sql 을 되돌린다 (뽑기=마감 동시, 마감=상태만)
CREATE OR REPLACE FUNCTION public.pinball_draw_next(p_token text, p_event_id uuid, p_all boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_staff(p_token);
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

  select count(*) into v_wait from private.pinball_entries
   where event_id = p_event_id and status = 'waiting';
  if v_wait <= 1 then
    v_finish := private.pinball_finish(p_event_id);
  end if;

  perform private.log_admin(v_actor.member_id, 'pinball.draw', 'pinball_event', p_event_id::text,
                            jsonb_build_object('dropped', jsonb_array_length(v_dropped),
                                               'finished', v_finish is not null));
  return jsonb_build_object('ok', true, 'dropped', v_dropped,
                            'dropped_count', jsonb_array_length(v_dropped),
                            'finished', v_finish is not null, 'finish', v_finish);
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_event_set_status(p_token text, p_event_id uuid, p_status text, p_stream_url text DEFAULT NULL::text, p_replay_url text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_staff(p_token);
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

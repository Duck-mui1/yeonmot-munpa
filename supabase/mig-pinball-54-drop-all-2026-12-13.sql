-- 54 (12/13 16:16 준형 님): 남기는 볼 없이 전부 떨어뜨린다.
--   · 예전: private.pinball_drop_all 이 `exit when v_wait <= 1` 로 마지막 한 볼을 일부러 남겼다.
--   · 지금: 전 볼을 떨어뜨린다(exit when v_wait <= 0).
--   · 등수는 이미 도착 시각의 역순(마지막에 골인한 볼이 1등)으로 계산한다(private.pinball_rank_from_rec).
create or replace function private.pinball_drop_all(p_event_id uuid)
returns integer language plpgsql security definer set search_path to '' as $f$
declare
  v_ev private.pinball_events;
  v_seq integer; v_wait integer; v_hash bigint; v_pick integer;
  v_entry record; v_n integer := 0;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found or v_ev.status <> 'running' then return 0; end if;

  loop
    select count(*) into v_wait from private.pinball_entries
     where event_id = p_event_id and status = 'waiting';
    exit when v_wait <= 0;

    v_seq := v_ev.step_seq + 1;
    v_hash := ('x' || substr(md5(v_ev.seed || ':drop:' || v_seq), 1, 8))::bit(32)::bigint;
    v_pick := ((v_hash & 2147483647) % v_wait)::integer;

    select e.id, e.member_id, e.ticket_id into v_entry
      from private.pinball_entries e
     where e.event_id = p_event_id and e.status = 'waiting'
     order by e.id offset v_pick limit 1;

    update private.pinball_entries set status = 'out', drop_seq = v_seq where id = v_entry.id;
    insert into private.pinball_steps (event_id, seq, kind, member_id, payload)
    values (p_event_id, v_seq, 'drop', v_entry.member_id,
            jsonb_build_object('pick', v_pick, 'waiting_before', v_wait, 'ball', v_entry.ticket_id))
    on conflict (event_id, seq) do nothing;
    update private.pinball_events set step_seq = v_seq where id = p_event_id returning * into v_ev;
    v_n := v_n + 1;
  end loop;

  if v_n > 0 then
    perform private.log_admin(null, 'pinball.autostart.drop', 'pinball_event', p_event_id::text,
                              jsonb_build_object('dropped', v_n));
  end if;
  return v_n;
end $f$;

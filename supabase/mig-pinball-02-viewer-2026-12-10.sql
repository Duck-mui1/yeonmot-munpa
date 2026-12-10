-- 2026-12-10 · 핀볼 2단계(참가자 화면)용 읽기 추가. 지급은 여전히 스위치 꺼짐.
--  1) public.pinball_public_list(token) — 문파원용 이벤트 목록(초안은 운영진만)
--  2) public.pinball_state(token, event, since) 결과에 참가자 명단(entries) 추가 — 핀볼 판에 자리를 그리려면 필요
-- 쓰기·지급 경로는 하나도 바뀌지 않는다. 되돌리기: mig-pinball-02-viewer-2026-12-10.ROLLBACK.sql
begin;

create or replace function public.pinball_public_list(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_staff boolean := v_actor.member_role in ('admin','officer','ai_admin');
  v_out jsonb;
begin
  select coalesce(jsonb_agg(row_json order by created_at desc), '[]'::jsonb)
    into v_out
    from (
      select e.created_at,
             jsonb_build_object(
               'id', e.id, 'title', e.title, 'status', e.status,
               'created_at', e.created_at, 'started_at', e.started_at, 'closed_at', e.closed_at,
               'prize_total', (select count(*) from private.pinball_prizes p where p.event_id = e.id),
               'prize_drawn', (select count(*) from private.pinball_prizes p
                                where p.event_id = e.id and p.status = 'drawn'),
               'participants', (select count(*) from private.pinball_entries n where n.event_id = e.id),
               'step_seq', e.step_seq,
               'me_entered', exists(select 1 from private.pinball_entries n
                                     where n.event_id = e.id and n.member_id = v_actor.member_id)
             ) as row_json
        from private.pinball_events e
       where e.status <> 'draft' or v_staff
    ) t;
  return jsonb_build_object('events', v_out,
    'payout_enabled', coalesce((select payout_enabled from private.pinball_settings where id = 1), false));
end $$;

create or replace function public.pinball_state(
  p_token text,
  p_event_id uuid,
  p_since_seq integer default 0
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_ev private.pinball_events;
  v_is_staff boolean;
  v_steps jsonb;
  v_prizes jsonb;
  v_entries jsonb;
  v_entered boolean;
begin
  v_is_staff := v_actor.member_role in ('admin','officer','ai_admin');
  select * into v_ev from private.pinball_events where id = p_event_id;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status = 'draft' and not v_is_staff then
    raise exception '아직 공개되지 않은 이벤트예요.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'seq', s.seq, 'kind', s.kind, 'prize_id', s.prize_id,
           'member_id', s.member_id, 'nickname', m.nickname,
           'prize', p.label, 'item_id', p.item_id,
           'payload', s.payload, 'created_at', s.created_at
         ) order by s.seq), '[]'::jsonb)
    into v_steps
    from private.pinball_steps s
    left join private.members m on m.id = s.member_id
    left join private.pinball_prizes p on p.id = s.prize_id
   where s.event_id = p_event_id and s.seq > coalesce(p_since_seq, 0);

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'position', p.position, 'label', p.label,
           'item_id', p.item_id, 'point_value', p.point_value,
           'status', p.status
         ) order by p.position), '[]'::jsonb)
    into v_prizes
    from private.pinball_prizes p
   where p.event_id = p_event_id;

  /* 2단계: 핀볼 판에 참가자 자리를 그리기 위해 명단을 함께 내려보낸다 */
  select coalesce(jsonb_agg(jsonb_build_object(
           'member_id', n.member_id, 'nickname', m.nickname, 'status', n.status
         ) order by m.nickname), '[]'::jsonb)
    into v_entries
    from private.pinball_entries n
    join private.members m on m.id = n.member_id
   where n.event_id = p_event_id;

  select exists(select 1 from private.pinball_entries e
                 where e.event_id = p_event_id and e.member_id = v_actor.member_id)
    into v_entered;

  return jsonb_build_object(
    'id', v_ev.id, 'title', v_ev.title, 'note', v_ev.note, 'status', v_ev.status,
    'live_mode', v_ev.live_mode, 'stream_url', v_ev.stream_url, 'replay_url', v_ev.replay_url,
    'seed_hash', v_ev.seed_hash,
    'seed', case when v_ev.status = 'closed' then v_ev.seed else null end,
    'step_seq', v_ev.step_seq,
    'started_at', v_ev.started_at, 'closed_at', v_ev.closed_at,
    'prize_count', jsonb_array_length(v_prizes),
    'prizes', v_prizes,
    'entries', v_entries,
    'steps', v_steps,
    'me_entered', v_entered,
    'is_staff', v_is_staff
  );
end $$;

revoke all on function public.pinball_public_list(text) from public;
revoke all on function public.pinball_state(text,uuid,integer) from public;
grant execute on function public.pinball_public_list(text) to anon, authenticated;
grant execute on function public.pinball_state(text,uuid,integer) to anon, authenticated;
commit;

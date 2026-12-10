-- 마감된 핀볼 이벤트를 같은 설정으로 새 판으로 다시 열기(복제) (12/11 준형 님 지시)
--   · 지난 이벤트와 기록은 그대로 남는다(다시보기 유지). 새 이벤트를 하나 만들어 그쪽에서 다시 돌린다.
--   · 경품·참가 볼(번호)만 그대로 복사하고, 상태는 '참가자 모집(open)'으로 시작한다.
--   · 운영진(admin·officer)만.
-- 롤백: mig-pinball-16-reopen-copy-2026-12-11.ROLLBACK.sql

create or replace function public.pinball_event_reopen_copy(p_token text, p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.require_staff(p_token);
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

grant execute on function public.pinball_event_reopen_copy(text, uuid) to anon, authenticated;

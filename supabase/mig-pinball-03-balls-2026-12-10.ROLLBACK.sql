-- mig-pinball-03-balls-2026-12-10 되돌리기 (v354 상태로)
-- 주의: 볼 단위 참가 기록이 이미 있으면 (event_id, member_id) 유니크를 되살릴 수 없다.
--       그 경우 아래 delete 로 참가 기록을 비운 뒤 되돌린다.
begin;

drop function if exists public.pinball_my_balls(text);
drop function if exists public.pinball_ball_buy(text,integer);
drop function if exists public.pinball_entries_sync(text,uuid);
drop function if exists public.pinball_entry_remove_one(text,uuid);
drop function if exists public.pinball_payout_pending(text,uuid);
drop function if exists public.pinball_draw_next(text,uuid,boolean);
drop function if exists public.pinball_weekly_preview(text,uuid[]);
drop function if exists public.pinball_weekly_grant(text,uuid[]);
drop function if exists public.pinball_event_cancel(text,uuid,text);
drop function if exists private.pinball_sync_entries(uuid);
drop function if exists private.pinball_payout_prize(uuid);
drop function if exists private.pinball_finish(uuid);
drop function if exists private.pinball_week_rows(uuid[]);
drop function if exists private.pinball_week_key(uuid[]);

alter table private.pinball_prizes drop constraint if exists pinball_prizes_position_check;
alter table private.pinball_steps drop constraint if exists pinball_steps_kind_check;
alter table private.pinball_steps add constraint pinball_steps_kind_check
  check (kind in ('open','winner','skip','note','close'));

drop index if exists private.pinball_entries_event_ticket_key;
drop index if exists private.pinball_entries_event_wait_idx;
delete from private.pinball_entries;
alter table private.pinball_entries drop column if exists drop_seq;
alter table private.pinball_entries drop column if exists rank;
alter table private.pinball_entries add constraint pinball_entries_event_id_member_id_key unique (event_id, member_id);

alter table private.pinball_tickets drop constraint if exists pinball_tickets_source_check;
delete from private.pinball_tickets;
alter table private.pinball_tickets drop column if exists price_paid;
alter table private.pinball_tickets drop column if exists bought_at;
alter table private.pinball_tickets add constraint pinball_tickets_source_check
  check (source in ('weekly_4of4','manual','event'));

alter table private.pinball_settings drop column if exists ball_price;
alter table private.pinball_settings drop column if exists ball_max;
alter table private.pinball_settings drop column if exists weekly_point;
alter table private.pinball_settings drop column if exists weekly_ball;

-- v354 시점 함수 정의로 복구
CREATE OR REPLACE FUNCTION public.pinball_event_create(p_token text, p_title text, p_live_mode text DEFAULT 'app'::text, p_stream_url text DEFAULT NULL::text, p_replay_url text DEFAULT NULL::text, p_note text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_staff(p_token);
  v_title text := btrim(coalesce(p_title, ''));
  v_mode  text := coalesce(nullif(btrim(p_live_mode), ''), 'app');
  v_ev    private.pinball_events;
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

  update private.pinball_events
     set seed_hash = private.pinball_seed_hash(seed)
   where id = v_ev.id
  returning * into v_ev;

  perform private.log_admin(v_actor.member_id, 'pinball.event.create', 'pinball_event',
                            v_ev.id::text, jsonb_build_object('title', v_ev.title));

  return jsonb_build_object(
    'id', v_ev.id, 'title', v_ev.title, 'status', v_ev.status,
    'live_mode', v_ev.live_mode, 'seed_hash', v_ev.seed_hash,
    'created_at', v_ev.created_at
  );
end $function$
;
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
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_next not in ('open','running','closed') then
    raise exception '바꿀 수 있는 상태가 아니에요.' using errcode = '22023';
  end if;
  -- 순서는 앞으로만 간다(기록된 타임라인을 되돌리지 않는다)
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
    values (p_event_id, v_seq, 'open', jsonb_build_object('seed_hash', v_ev.seed_hash));
    update private.pinball_events set step_seq = v_seq where id = p_event_id
    returning * into v_ev;
  end if;

  perform private.log_admin(v_actor.member_id, 'pinball.event.status', 'pinball_event',
                            p_event_id::text, jsonb_build_object('status', v_next));

  return jsonb_build_object('id', v_ev.id, 'status', v_ev.status, 'step_seq', v_ev.step_seq);
end $function$
;
CREATE OR REPLACE FUNCTION public.pinball_entry_add(p_token text, p_event_id uuid, p_member_id uuid, p_ticket_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_staff(p_token);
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

  if p_ticket_id is not null then
    select * into v_ticket from private.pinball_tickets where id = p_ticket_id for update;
    if not found then
      raise exception '무료 티켓을 찾을 수 없어요.' using errcode = 'P0002';
    end if;
    if v_ticket.member_id <> p_member_id then
      raise exception '다른 사람의 티켓이에요.' using errcode = '42501';
    end if;
    if v_ticket.status <> 'unused' then
      raise exception '이미 쓴 티켓이에요.' using errcode = '22023';
    end if;
    update private.pinball_tickets
       set status = 'used', used_event_id = p_event_id, used_at = now()
     where id = p_ticket_id;
  end if;

  insert into private.pinball_entries (event_id, member_id, ticket_id)
  values (p_event_id, p_member_id, p_ticket_id)
  on conflict (event_id, member_id) do nothing
  returning * into v_entry;

  if v_entry.id is null then
    select * into v_entry from private.pinball_entries
     where event_id = p_event_id and member_id = p_member_id;
    return jsonb_build_object('ok', true, 'already', true, 'entry_id', v_entry.id);
  end if;

  perform private.log_admin(v_actor.member_id, 'pinball.entry.add', 'pinball_event',
                            p_event_id::text, jsonb_build_object('member_id', p_member_id));

  return jsonb_build_object('ok', true, 'entry_id', v_entry.id, 'status', v_entry.status);
end $function$
;
CREATE OR REPLACE FUNCTION public.pinball_entry_remove(p_token text, p_event_id uuid, p_member_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_staff(p_token);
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
   where event_id = p_event_id and member_id = p_member_id for update;
  if not found then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if v_entry.status <> 'waiting' then
    raise exception '이미 뽑힌 참가자는 뺄 수 없어요.' using errcode = '22023';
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
end $function$
;
CREATE OR REPLACE FUNCTION public.pinball_draw_next(p_token text, p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.require_staff(p_token);
  v_ev    private.pinball_events;
  v_prize private.pinball_prizes;
  v_seq   integer;
  v_cnt   integer;
  v_hash  bigint;
  v_pick  integer;
  v_winner uuid;
  v_step  private.pinball_steps;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status <> 'running' then
    raise exception '진행 중인 이벤트에서만 뽑을 수 있어요.' using errcode = '22023';
  end if;

  select * into v_prize from private.pinball_prizes
   where event_id = p_event_id and status = 'pending'
   order by position
   limit 1
   for update;

  v_seq := v_ev.step_seq + 1;

  if not found then
    insert into private.pinball_steps (event_id, seq, kind, payload)
    values (p_event_id, v_seq, 'close', jsonb_build_object('reason', 'no_prize_left'))
    returning * into v_step;
    update private.pinball_events
       set status = 'closed', closed_at = coalesce(closed_at, now()), step_seq = v_seq
     where id = p_event_id;
    perform private.log_admin(v_actor.member_id, 'pinball.close', 'pinball_event',
                              p_event_id::text, jsonb_build_object('seq', v_seq));
    return jsonb_build_object('ok', true, 'closed', true, 'step', jsonb_build_object(
             'seq', v_step.seq, 'kind', v_step.kind, 'created_at', v_step.created_at));
  end if;

  select count(*) into v_cnt from private.pinball_entries
   where event_id = p_event_id and status = 'waiting';

  if v_cnt = 0 then
    update private.pinball_prizes set status = 'skipped' where id = v_prize.id;
    insert into private.pinball_steps (event_id, seq, kind, prize_id, payload)
    values (p_event_id, v_seq, 'skip', v_prize.id,
            jsonb_build_object('reason', 'no_participant', 'prize', v_prize.label))
    returning * into v_step;
    update private.pinball_events set step_seq = v_seq where id = p_event_id;
    perform private.log_admin(v_actor.member_id, 'pinball.skip', 'pinball_event',
                              p_event_id::text, jsonb_build_object('prize_id', v_prize.id));
    return jsonb_build_object('ok', true, 'skipped', true, 'step', jsonb_build_object(
             'seq', v_step.seq, 'kind', v_step.kind, 'prize_id', v_prize.id));
  end if;

  -- 공정성: 시드 + 순번으로 뽑을 자리를 정한다. 같은 시드·같은 순번이면 결과가 같다.
  v_hash := ('x' || substr(md5(v_ev.seed || ':' || v_seq), 1, 8))::bit(32)::bigint;
  v_pick := ((v_hash & 2147483647) % v_cnt)::integer;

  select member_id into v_winner from private.pinball_entries
   where event_id = p_event_id and status = 'waiting'
   order by member_id
   offset v_pick limit 1;

  update private.pinball_prizes
     set status = 'drawn', awarded_member_id = v_winner, awarded_at = now(),
         payout_status = 'pending'
   where id = v_prize.id;

  update private.pinball_entries
     set status = 'won', won_at = now()
   where event_id = p_event_id and member_id = v_winner;

  insert into private.pinball_steps (event_id, seq, kind, prize_id, member_id, payload)
  values (p_event_id, v_seq, 'winner', v_prize.id, v_winner,
          jsonb_build_object('seed_hash', v_ev.seed_hash, 'pick', v_pick,
                             'waiting_count', v_cnt, 'prize', v_prize.label))
  returning * into v_step;

  update private.pinball_events set step_seq = v_seq where id = p_event_id;

  perform private.log_admin(v_actor.member_id, 'pinball.draw', 'pinball_event',
                            p_event_id::text,
                            jsonb_build_object('prize_id', v_prize.id, 'seq', v_seq,
                                               'member_id', v_winner));

  return jsonb_build_object('ok', true, 'closed', false, 'step', jsonb_build_object(
           'seq', v_step.seq, 'kind', v_step.kind, 'prize_id', v_prize.id,
           'prize', v_prize.label, 'member_id', v_winner, 'pick', v_pick,
           'waiting_count', v_cnt, 'created_at', v_step.created_at));
end $function$
;
CREATE OR REPLACE FUNCTION public.pinball_state(p_token text, p_event_id uuid, p_since_seq integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$
;
CREATE OR REPLACE FUNCTION public.pinball_public_list(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$
;
commit;

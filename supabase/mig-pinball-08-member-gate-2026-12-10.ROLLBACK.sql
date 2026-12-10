-- ↩️ 되돌리기: 핀볼 문파원 접근 잠금 해제 (mig-pinball-08)
--  잠금 전 정의로 되돌리고 member_access 열을 지웁니다.

CREATE OR REPLACE FUNCTION public.pinball_public_list(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_staff boolean := v_actor.member_role in ('admin','officer','ai_admin');
  v_set private.pinball_settings;
  v_out jsonb;
begin
  select * into v_set from private.pinball_settings where id = 1;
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
    'is_staff', v_staff,
    'payout_enabled', coalesce(v_set.payout_enabled, false),
    'ball_price', coalesce(v_set.ball_price, 3000),
    'ball_max', coalesce(v_set.ball_max, 3),
    'my_balls', (select count(*) from private.pinball_tickets t
                  where t.member_id = v_actor.member_id and t.status = 'unused'));
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_state(p_token text, p_event_id uuid, p_since_seq integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_ev private.pinball_events;
  v_set private.pinball_settings;
  v_is_staff boolean;
  v_steps jsonb;
  v_prizes jsonb;
  v_entries jsonb;
  v_entered boolean;
  v_myballs jsonb;
begin
  v_is_staff := v_actor.member_role in ('admin','officer','ai_admin');
  select * into v_ev from private.pinball_events where id = p_event_id;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status = 'draft' and not v_is_staff then
    raise exception '아직 공개되지 않은 이벤트예요.' using errcode = '42501';
  end if;
  select * into v_set from private.pinball_settings where id = 1;

  select coalesce(jsonb_agg(jsonb_build_object(
           'seq', s.seq, 'kind', s.kind, 'prize_id', s.prize_id,
           'member_key', md5(s.member_id::text || p_event_id::text), 'nickname', m.nickname,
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
           'kind', p.kind, 'qty', p.qty, 'note', p.note,
           'handed_over_at', p.handed_over_at,
           'handed_over_by', (select m3.nickname from private.members m3 where m3.id = p.handed_over_by),
           'status', p.status, 'rank', p.position,
           'awarded_nickname', (select m2.nickname from private.members m2 where m2.id = p.awarded_member_id),
           'payout_status', p.payout_status
         ) order by p.position), '[]'::jsonb)
    into v_prizes
    from private.pinball_prizes p
   where p.event_id = p_event_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'entry_id', n.id, 'member_key', md5(n.member_id::text || p_event_id::text), 'nickname', m.nickname,
           'ball', n.ticket_id, 'status', n.status, 'rank', n.rank, 'drop_seq', n.drop_seq
         ) order by m.nickname, n.id), '[]'::jsonb)
    into v_entries
    from private.pinball_entries n
    join private.members m on m.id = n.member_id
   where n.event_id = p_event_id;

  select exists(select 1 from private.pinball_entries e
                 where e.event_id = p_event_id and e.member_id = v_actor.member_id)
    into v_entered;

  select jsonb_build_object(
           'unused', (select count(*) from private.pinball_tickets t
                       where t.member_id = v_actor.member_id and t.status = 'unused'),
           'in_event', (select count(*) from private.pinball_entries e
                         where e.event_id = p_event_id and e.member_id = v_actor.member_id),
           'max', coalesce(v_set.ball_max, 3), 'price', coalesce(v_set.ball_price, 3000),
           'balance', (select point_balance from private.members where id = v_actor.member_id)
         ) into v_myballs;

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
    'my_balls', v_myballs,
    'payout_enabled', coalesce(v_set.payout_enabled, false),
    'me_entered', v_entered,
    'is_staff', v_is_staff
  );
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_my_balls(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_set   private.pinball_settings;
  v_unused integer;
  v_bought integer;
  v_free   integer;
begin
  select * into v_set from private.pinball_settings where id = 1;
  select count(*) filter (where status = 'unused'),
         count(*) filter (where status = 'unused' and source = 'purchase'),
         count(*) filter (where status = 'unused' and source <> 'purchase')
    into v_unused, v_bought, v_free
    from private.pinball_tickets where member_id = v_actor.member_id;
  return jsonb_build_object(
    'unused', coalesce(v_unused,0), 'bought', coalesce(v_bought,0), 'free', coalesce(v_free,0),
    'max', coalesce(v_set.ball_max,3), 'price', coalesce(v_set.ball_price,3000),
    'balance', (select point_balance from private.members where id = v_actor.member_id)
  );
end $function$;

CREATE OR REPLACE FUNCTION public.pinball_ball_buy(p_token text, p_count integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_set   private.pinball_settings;
  v_cnt   integer := coalesce(p_count, 1);
  v_have  integer;
  v_price integer;
  v_total integer;
  v_bal   integer;
  i       integer;
begin
  if v_cnt < 1 or v_cnt > 10 then
    raise exception '볼은 1개부터 살 수 있어요.' using errcode = '22023';
  end if;
  select * into v_set from private.pinball_settings where id = 1;
  v_price := coalesce(v_set.ball_price, 3000);
  select count(*) into v_have from private.pinball_tickets
   where member_id = v_actor.member_id and status = 'unused' and source = 'purchase';
  if v_have + v_cnt > coalesce(v_set.ball_max, 3) then
    raise exception '볼은 최대 %개까지 살 수 있어요.', coalesce(v_set.ball_max, 3) using errcode = '22023';
  end if;
  v_total := v_price * v_cnt;

  update private.members set point_balance = point_balance - v_total
   where id = v_actor.member_id and point_balance >= v_total
  returning point_balance into v_bal;
  if v_bal is null then
    raise exception '포인트가 부족해요. (볼 %개 %sP)', v_cnt, v_total using errcode = '22023';
  end if;

  insert into private.point_ledger (member_id, delta, reason, ref)
  values (v_actor.member_id, -v_total, 'pinball_ball', 'buy:' || v_cnt);

  for i in 1..v_cnt loop
    insert into private.pinball_tickets (member_id, source, source_ref, price_paid, bought_at)
    values (v_actor.member_id, 'purchase', gen_random_uuid()::text, v_price, now());
  end loop;

  return jsonb_build_object('ok', true, 'bought', v_cnt, 'price', v_price,
                            'total', v_total, 'balance', v_bal);
end $function$;

alter table private.pinball_settings drop column if exists member_access;

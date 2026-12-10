-- 핀볼: 문파원 개인별 고정 번호(1~50) — 이벤트마다가 아니라 사람에게 붙는 번호
--   전: 참가 볼 번호 = 이벤트 안 신청 순서(entered_at) / 화면이 임의로 매김
--   후: 문파원 개인에게 고정 번호 부여(private.pinball_member_no). 참가 볼은 그 번호를 쓴다.
--   · pinball_no_assign(member_id): 비어 있는 가장 작은 번호(1~50) 부여, 이미 있으면 그대로, 50명이 다 차면 null
--   · 겹침은 unique 제약으로 원천 차단. 범위는 check(1~50).
--   · pinball_state: 참가 볼에 'no'(개인 고정 번호), 응답에 'my_no'(내 번호)
--   · 지금 활동 중인 문파원에게 가입 순서대로 1~50을 한 번 부여한다(51번째부터는 번호 없음).
-- 2026-12-11 KST. 롤백: mig-pinball-11-member-no-2026-12-11.ROLLBACK.sql
create table if not exists private.pinball_member_no (
  member_id uuid primary key references private.members(id) on delete cascade,
  no integer not null unique,
  created_at timestamptz not null default now(),
  constraint pinball_member_no_range check (no between 1 and 50)
);
alter table private.pinball_member_no enable row level security;
revoke all on private.pinball_member_no from public, anon, authenticated;
comment on table private.pinball_member_no is '핀볼 문파원 고정 번호(1~50). 이벤트가 아니라 사람에게 붙는다.';

create or replace function private.pinball_no_assign(p_member_id uuid)
returns integer language plpgsql security definer set search_path = '' as $function$
declare v_no integer;
begin
  if p_member_id is null then return null; end if;
  select no into v_no from private.pinball_member_no where member_id = p_member_id;
  if v_no is not null then return v_no; end if;
  select min(g) into v_no from generate_series(1, 50) g
   where not exists (select 1 from private.pinball_member_no n where n.no = g);
  if v_no is null then return null; end if;
  insert into private.pinball_member_no (member_id, no) values (p_member_id, v_no)
  on conflict (member_id) do nothing;
  select no into v_no from private.pinball_member_no where member_id = p_member_id;
  return v_no;
end $function$;

-- 활동 중인 문파원에게 가입 순서대로 번호 부여(이미 번호가 있는 사람은 건너뜀)
do $do$
declare r record; v_no integer;
begin
  for r in select id from private.members where status = 'active' order by created_at, id loop
    perform private.pinball_no_assign(r.id);
  end loop;
end $do$;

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
  select * into v_set from private.pinball_settings where id = 1;
  if not v_is_staff and not coalesce(v_set.member_access, false) then
    raise exception '지금은 운영진만 볼 수 있는 화면이에요.' using errcode = '42501';
  end if;

  select * into v_ev from private.pinball_events where id = p_event_id;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status = 'draft' and not v_is_staff then
    raise exception '아직 공개되지 않은 이벤트예요.' using errcode = '42501';
  end if;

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
           'ball', n.ticket_id, 'status', n.status, 'rank', n.rank, 'drop_seq', n.drop_seq,
           'no', (select n2.no from private.pinball_member_no n2 where n2.member_id = n.member_id),
           'mine', (n.member_id = v_actor.member_id)
         ) order by n.entered_at, n.id), '[]'::jsonb)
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
    'my_no', (select n3.no from private.pinball_member_no n3 where n3.member_id = v_actor.member_id),
    'is_staff', v_is_staff
  );
end $function$

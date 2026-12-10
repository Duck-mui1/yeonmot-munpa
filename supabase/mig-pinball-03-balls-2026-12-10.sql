-- 2026-12-10 · 핀볼 3단계: 볼(참가 단위) + 탈락 서바이벌 순위 + 당첨 즉시 지급 + 주간 정산
-- 회의실 확정 내용을 그대로 옮긴다.
--   · 볼 가격 3,000P, 1인 최대 3개 구매 / 그 주 콘텐츠 4종 전부 참석 시 무료 볼 1개 + 참여 포인트 1,000P(수요일 주간보고 때)
--   · 참가 단위 = 볼. 한 사람이 볼 3개면 자리 3개. 볼 가진 사람은 이벤트가 열릴 때 자동 참가.
--   · 순위 = 탈락 서바이벌. 볼이 하나씩 떨어져 나가 마지막까지 남은 볼이 1등, 그 다음이 2등 … 5등까지.
--   · 당첨 = 그 자리에서 아이템 지급. 이미 가진 꾸미기 아이템이면 상점가 100%를 포인트로 지급.
--   · 지급(포인트·아이템)은 private.pinball_settings.payout_enabled 가 켜져 있을 때만 실행된다. 지금은 꺼짐.
-- 되돌리기: mig-pinball-03-balls-2026-12-10.ROLLBACK.sql
begin;

-- ---------------------------------------------------------------------------
-- 1) 스키마 조정
-- ---------------------------------------------------------------------------
alter table private.pinball_settings
  add column if not exists ball_price   integer not null default 3000 check (ball_price >= 0),
  add column if not exists ball_max     integer not null default 3    check (ball_max between 1 and 10),
  add column if not exists weekly_point integer not null default 1000 check (weekly_point >= 0),
  add column if not exists weekly_ball  integer not null default 1    check (weekly_ball between 0 and 10);

alter table private.pinball_tickets drop constraint if exists pinball_tickets_source_check;
alter table private.pinball_tickets add constraint pinball_tickets_source_check
  check (source in ('weekly_4of4','manual','event','purchase'));
alter table private.pinball_tickets
  add column if not exists price_paid integer not null default 0 check (price_paid >= 0),
  add column if not exists bought_at  timestamptz;

-- 참가 단위를 볼로: (이벤트, 회원) 유니크를 없애고 (이벤트, 볼) 유니크로 바꾼다.
alter table private.pinball_entries drop constraint if exists pinball_entries_event_id_member_id_key;
create unique index if not exists pinball_entries_event_ticket_key
  on private.pinball_entries (event_id, ticket_id) where ticket_id is not null;
create index if not exists pinball_entries_event_wait_idx
  on private.pinball_entries (event_id, status, id);
alter table private.pinball_entries
  add column if not exists drop_seq integer,
  add column if not exists rank     integer check (rank is null or rank between 1 and 5);

alter table private.pinball_steps drop constraint if exists pinball_steps_kind_check;
alter table private.pinball_steps add constraint pinball_steps_kind_check
  check (kind in ('open','drop','winner','skip','note','close'));

alter table private.pinball_prizes drop constraint if exists pinball_prizes_position_check;
alter table private.pinball_prizes add constraint pinball_prizes_position_check
  check (position between 1 and 5);

-- ---------------------------------------------------------------------------
-- 2) 볼(참가권) — 구매 · 내 볼
-- ---------------------------------------------------------------------------
create or replace function public.pinball_my_balls(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
end $$;

create or replace function public.pinball_ball_buy(p_token text, p_count integer default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
end $$;

-- ---------------------------------------------------------------------------
-- 3) 자동 참가 — 볼 가진 사람 전부를 이벤트 참가자로
-- ---------------------------------------------------------------------------
create or replace function private.pinball_sync_entries(p_event_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_added integer := 0;
  v_row   record;
begin
  for v_row in
    select t.id, t.member_id
      from private.pinball_tickets t
      join private.members m on m.id = t.member_id
     where t.status = 'unused' and m.status = 'active'
       and not exists (select 1 from private.pinball_entries e
                        where e.event_id = p_event_id and e.ticket_id = t.id)
     order by t.granted_at, t.id
  loop
    insert into private.pinball_entries (event_id, member_id, ticket_id)
    values (p_event_id, v_row.member_id, v_row.id)
    on conflict do nothing;
    if found then
      update private.pinball_tickets
         set status = 'used', used_event_id = p_event_id, used_at = now()
       where id = v_row.id;
      v_added := v_added + 1;
    end if;
  end loop;
  return v_added;
end $$;

create or replace function public.pinball_entries_sync(p_token text, p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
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
end $$;

-- 이벤트 만들 때와 모집을 열 때 자동으로 볼 보유자를 넣는다.
create or replace function public.pinball_event_create(
  p_token text, p_title text, p_live_mode text default 'app',
  p_stream_url text default null, p_replay_url text default null, p_note text default ''
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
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
end $$;

create or replace function public.pinball_event_set_status(
  p_token text, p_event_id uuid, p_status text,
  p_stream_url text default null, p_replay_url text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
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
end $$;

-- 참가자 직접 추가(예외 처리용): 볼을 지정하지 않으면 그 회원의 안 쓴 볼 하나를 쓴다.
create or replace function public.pinball_entry_add(
  p_token text, p_event_id uuid, p_member_id uuid, p_ticket_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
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
end $$;

create or replace function public.pinball_entry_remove(p_token text, p_event_id uuid, p_member_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
end $$;

create or replace function public.pinball_entry_remove_one(p_token text, p_entry_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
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
end $$;

-- ---------------------------------------------------------------------------
-- 4) 당첨 지급 (스위치가 켜져 있을 때만) — 아이템 즉시 지급, 이미 가진 아이템은 상점가 100% 포인트
-- ---------------------------------------------------------------------------
create or replace function private.pinball_payout_prize(p_prize_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_set   private.pinball_settings;
  v_prize private.pinball_prizes;
  v_owns  boolean;
  v_price integer;
begin
  select * into v_set from private.pinball_settings where id = 1;
  select * into v_prize from private.pinball_prizes where id = p_prize_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_prize');
  end if;
  if v_prize.status <> 'drawn' or v_prize.awarded_member_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_drawn');
  end if;
  if v_prize.kind = 'internal' then
    return jsonb_build_object('ok', true, 'mode', 'manual');
  end if;
  if v_prize.payout_status = 'granted' then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if not coalesce(v_set.payout_enabled, false) then
    update private.pinball_prizes set payout_ref = jsonb_build_object('mode', 'waiting_switch')
     where id = p_prize_id;
    return jsonb_build_object('ok', false, 'reason', 'switch_off');
  end if;

  if v_prize.kind = 'point' or v_prize.item_id is null then
    if coalesce(v_prize.point_value, 0) > 0 then
      insert into private.point_ledger (member_id, delta, reason, ref)
      values (v_prize.awarded_member_id, v_prize.point_value, 'pinball_prize', p_prize_id::text);
      update private.members set point_balance = point_balance + v_prize.point_value
       where id = v_prize.awarded_member_id;
    end if;
    update private.pinball_prizes
       set payout_status = 'granted',
           payout_ref = jsonb_build_object('mode', 'points', 'amount', coalesce(v_prize.point_value, 0))
     where id = p_prize_id;
    return jsonb_build_object('ok', true, 'mode', 'points', 'amount', coalesce(v_prize.point_value, 0));
  end if;

  select exists(select 1 from private.user_items u
                 where u.member_id = v_prize.awarded_member_id and u.item_id = v_prize.item_id)
    into v_owns;

  if v_owns then
    v_price := coalesce(public.myhome_effective_price(v_prize.item_id), 0);
    if v_price > 0 then
      insert into private.point_ledger (member_id, delta, reason, ref)
      values (v_prize.awarded_member_id, v_price, 'pinball_dup_item', p_prize_id::text);
      update private.members set point_balance = point_balance + v_price
       where id = v_prize.awarded_member_id;
    end if;
    update private.pinball_prizes
       set payout_status = 'granted',
           payout_ref = jsonb_build_object('mode', 'points_dup_item', 'amount', v_price, 'item_id', v_prize.item_id)
     where id = p_prize_id;
    return jsonb_build_object('ok', true, 'mode', 'points_dup_item', 'amount', v_price);
  end if;

  insert into private.user_items (member_id, item_id) values (v_prize.awarded_member_id, v_prize.item_id);
  update private.pinball_prizes
     set payout_status = 'granted',
         payout_ref = jsonb_build_object('mode', 'item', 'item_id', v_prize.item_id)
   where id = p_prize_id;
  return jsonb_build_object('ok', true, 'mode', 'item', 'item_id', v_prize.item_id);
end $$;

-- 스위치를 나중에 켰을 때 밀린 지급을 한 번에 처리한다.
create or replace function public.pinball_payout_pending(p_token text, p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
  v_set private.pinball_settings;
  v_row record;
  v_done integer := 0;
  v_out jsonb := '[]'::jsonb;
begin
  select * into v_set from private.pinball_settings where id = 1;
  if not coalesce(v_set.payout_enabled, false) then
    return jsonb_build_object('ok', false, 'reason', 'switch_off');
  end if;
  for v_row in select id from private.pinball_prizes
               where event_id = p_event_id and status = 'drawn' and payout_status <> 'granted'
                 and kind <> 'internal'
               order by position loop
    v_out := v_out || private.pinball_payout_prize(v_row.id);
    v_done := v_done + 1;
  end loop;
  if v_done > 0 then
    perform private.log_admin(v_actor.member_id, 'pinball.payout.pending', 'pinball_event',
                              p_event_id::text, jsonb_build_object('count', v_done));
  end if;
  return jsonb_build_object('ok', true, 'count', v_done, 'results', v_out);
end $$;

-- ---------------------------------------------------------------------------
-- 5) 탈락 서바이벌 — 볼이 하나씩 떨어져 나가고 마지막 남은 볼이 1등
-- ---------------------------------------------------------------------------
create or replace function private.pinball_finish(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ev    private.pinball_events;
  v_seq   integer;
  v_surv  record;
  v_row   record;
  v_prize private.pinball_prizes;
  v_rank  integer;
  v_out   jsonb := '[]'::jsonb;
  v_ranks jsonb := '[]'::jsonb;
  v_pid   uuid;
  v_pay   jsonb;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  select e.id, e.member_id, m.nickname into v_surv
    from private.pinball_entries e join private.members m on m.id = e.member_id
   where e.event_id = p_event_id and e.status = 'waiting'
   order by e.id limit 1;

  if v_surv.id is not null then
    update private.pinball_entries set status = 'won', rank = 1, won_at = now() where id = v_surv.id;
    v_ranks := v_ranks || jsonb_build_object('rank', 1, 'member_id', v_surv.member_id,
                                             'nickname', v_surv.nickname, 'entry_id', v_surv.id);
    for v_row in
      select e.id, e.member_id, m.nickname
        from private.pinball_entries e join private.members m on m.id = e.member_id
       where e.event_id = p_event_id and e.status = 'out'
       order by e.drop_seq desc nulls last
       limit 4
    loop
      v_rank := jsonb_array_length(v_ranks) + 1;
      update private.pinball_entries set status = 'won', rank = v_rank, won_at = now() where id = v_row.id;
      v_ranks := v_ranks || jsonb_build_object('rank', v_rank, 'member_id', v_row.member_id,
                                               'nickname', v_row.nickname, 'entry_id', v_row.id);
    end loop;
  end if;

  for v_row in select value from jsonb_array_elements(v_ranks) loop
    v_rank := (v_row.value ->> 'rank')::integer;
    select id into v_pid from private.pinball_prizes
     where event_id = p_event_id and position = v_rank and status = 'pending' limit 1;
    if v_pid is not null then
      update private.pinball_prizes
         set status = 'drawn', awarded_member_id = (v_row.value ->> 'member_id')::uuid,
             awarded_at = now(), payout_status = 'pending'
       where id = v_pid;
      v_seq := v_ev.step_seq + 1;
      insert into private.pinball_steps (event_id, seq, kind, prize_id, member_id, payload)
      values (p_event_id, v_seq, 'winner', v_pid, (v_row.value ->> 'member_id')::uuid,
              jsonb_build_object('rank', v_rank, 'seed_hash', v_ev.seed_hash,
                                 'prize', (select label from private.pinball_prizes where id = v_pid)))
      on conflict (event_id, seq) do nothing;
      update private.pinball_events set step_seq = v_seq where id = p_event_id returning * into v_ev;
      v_pay := private.pinball_payout_prize(v_pid);
      v_out := v_out || jsonb_build_object('rank', v_rank, 'prize_id', v_pid, 'payout', v_pay);
    end if;
  end loop;

  for v_prize in select * from private.pinball_prizes
                  where event_id = p_event_id and status = 'pending' order by position
  loop
    update private.pinball_prizes set status = 'skipped' where id = v_prize.id;
    v_seq := v_ev.step_seq + 1;
    insert into private.pinball_steps (event_id, seq, kind, prize_id, payload)
    values (p_event_id, v_seq, 'skip', v_prize.id,
            jsonb_build_object('reason', 'not_enough_balls', 'prize', v_prize.label))
    on conflict (event_id, seq) do nothing;
    update private.pinball_events set step_seq = v_seq where id = p_event_id returning * into v_ev;
  end loop;

  v_seq := v_ev.step_seq + 1;
  insert into private.pinball_steps (event_id, seq, kind, payload)
  values (p_event_id, v_seq, 'close', jsonb_build_object('reason', 'survived', 'ranks', v_ranks))
  on conflict (event_id, seq) do nothing;
  update private.pinball_events
     set status = 'closed', closed_at = coalesce(closed_at, now()), step_seq = v_seq
   where id = p_event_id;

  return jsonb_build_object('ok', true, 'ranks', v_ranks, 'payouts', v_out);
end $$;

-- 2인자 옛 뽑기 함수는 지운다(기본값 인자와 겹쳐 호출이 모호해진다)
drop function if exists public.pinball_draw_next(text, uuid);

create or replace function public.pinball_draw_next(p_token text, p_event_id uuid, p_all boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
end $$;

-- ---------------------------------------------------------------------------
-- 6) 주간 정산 — 그 주 콘텐츠 4종 전부 참석한 문파원에게 무료 볼 1개 + 참여 포인트 1,000P
-- ---------------------------------------------------------------------------
create or replace function private.pinball_week_rows(p_run_ids uuid[])
returns table (member_id uuid, nickname text) language sql security definer set search_path = '' as $$
  with picked as (
    select r.* from private.content_runs r
     where case
             when p_run_ids is null or cardinality(p_run_ids) = 0 then
               r.id in (select distinct on (c.content_key) c.id from private.content_runs c
                         order by c.content_key, c.period_start desc)
             else r.id = any(p_run_ids)
           end
  ), need as (select count(distinct content_key)::integer as n from picked)
  select m.id, m.nickname
    from private.members m
   where m.status = 'active'
     and (select n from need) > 0
     and (select count(distinct p.content_key)
            from picked p
           where exists (select 1 from private.content_run_entries e
                          where e.run_id = p.id
                            and (e.member_id = m.id or (e.member_id is null and e.nickname = m.nickname)))
         ) = (select n from need);
$$;

create or replace function private.pinball_week_key(p_run_ids uuid[])
returns text language sql security definer set search_path = '' as $$
  with picked as (
    select r.* from private.content_runs r
     where case
             when p_run_ids is null or cardinality(p_run_ids) = 0 then
               r.id in (select distinct on (c.content_key) c.id from private.content_runs c
                         order by c.content_key, c.period_start desc)
             else r.id = any(p_run_ids)
           end
  )
  select coalesce(min(period_start)::text, 'none') || '_' || coalesce(max(period_end)::text, 'none') from picked;
$$;

create or replace function public.pinball_weekly_preview(p_token text, p_run_ids uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
end $$;

create or replace function public.pinball_weekly_grant(p_token text, p_run_ids uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
  v_set   private.pinball_settings;
  v_key   text := private.pinball_week_key(p_run_ids);
  v_row   record;
  v_pts   integer := 0;
  v_ball  integer := 0;
  v_people integer := 0;
begin
  select * into v_set from private.pinball_settings where id = 1;
  if not coalesce(v_set.payout_enabled, false) then
    return jsonb_build_object('ok', false, 'reason', 'switch_off',
                              'message', '지급 스위치가 꺼져 있어요. 켜진 뒤에 지급할 수 있어요.');
  end if;

  for v_row in select * from private.pinball_week_rows(p_run_ids) loop
    v_people := v_people + 1;
    if coalesce(v_set.weekly_ball, 1) > 0 then
      insert into private.pinball_tickets (member_id, source, source_ref, granted_at)
      values (v_row.member_id, 'weekly_4of4', v_key, now())
      on conflict (member_id, source, source_ref) do nothing;
      if found then v_ball := v_ball + 1; end if;
    end if;
    if coalesce(v_set.weekly_point, 0) > 0 then
      insert into private.point_admin_grants (request_id, member_id, amount, note, granted_by)
      values (md5('pinball_weekly:' || v_key || ':' || v_row.member_id)::uuid,
              v_row.member_id, v_set.weekly_point, '핀볼 주간 참여', v_actor.member_id)
      on conflict (request_id) do nothing;
      if found then
        insert into private.point_ledger (member_id, delta, reason, ref)
        values (v_row.member_id, v_set.weekly_point, 'pinball_weekly', v_key);
        update private.members set point_balance = point_balance + v_set.weekly_point
         where id = v_row.member_id;
        v_pts := v_pts + 1;
      end if;
    end if;
  end loop;

  perform private.log_admin(v_actor.member_id, 'pinball.weekly.grant', 'pinball_event', v_key,
                            jsonb_build_object('members', v_people, 'balls', v_ball, 'points', v_pts));
  return jsonb_build_object('ok', true, 'week', v_key, 'members', v_people,
                            'balls_granted', v_ball, 'points_granted', v_pts,
                            'weekly_point', coalesce(v_set.weekly_point, 0));
end $$;

-- ---------------------------------------------------------------------------
-- 7) 취소·환불 자리 (원칙적으로 취소하지 않음. 만일을 위해 장치만 둔다)
-- ---------------------------------------------------------------------------
create or replace function public.pinball_event_cancel(p_token text, p_event_id uuid, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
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
end $$;

-- ---------------------------------------------------------------------------
-- 8) 읽기 — 참가자(볼) 명단, 순위, 내 볼, 스위치 상태
-- ---------------------------------------------------------------------------
create or replace function public.pinball_state(p_token text, p_event_id uuid, p_since_seq integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
           'entry_id', n.id, 'member_id', n.member_id, 'nickname', m.nickname,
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
end $$;

create or replace function public.pinball_public_list(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
    'payout_enabled', coalesce(v_set.payout_enabled, false),
    'ball_price', coalesce(v_set.ball_price, 3000),
    'ball_max', coalesce(v_set.ball_max, 3),
    'my_balls', (select count(*) from private.pinball_tickets t
                  where t.member_id = v_actor.member_id and t.status = 'unused'));
end $$;

-- ---------------------------------------------------------------------------
-- 9) 권한
-- ---------------------------------------------------------------------------
revoke all on function public.pinball_my_balls(text) from public;
revoke all on function public.pinball_ball_buy(text,integer) from public;
revoke all on function public.pinball_entries_sync(text,uuid) from public;
revoke all on function public.pinball_entry_remove_one(text,uuid) from public;
revoke all on function public.pinball_payout_pending(text,uuid) from public;
revoke all on function public.pinball_draw_next(text,uuid,boolean) from public;
revoke all on function public.pinball_weekly_preview(text,uuid[]) from public;
revoke all on function public.pinball_weekly_grant(text,uuid[]) from public;
revoke all on function public.pinball_event_cancel(text,uuid,text) from public;
revoke all on function public.pinball_state(text,uuid,integer) from public;
revoke all on function public.pinball_public_list(text) from public;

grant execute on function public.pinball_my_balls(text) to anon, authenticated;
grant execute on function public.pinball_ball_buy(text,integer) to anon, authenticated;
grant execute on function public.pinball_entries_sync(text,uuid) to anon, authenticated;
grant execute on function public.pinball_entry_remove_one(text,uuid) to anon, authenticated;
grant execute on function public.pinball_payout_pending(text,uuid) to anon, authenticated;
grant execute on function public.pinball_draw_next(text,uuid,boolean) to anon, authenticated;
grant execute on function public.pinball_weekly_preview(text,uuid[]) to anon, authenticated;
grant execute on function public.pinball_weekly_grant(text,uuid[]) to anon, authenticated;
grant execute on function public.pinball_event_cancel(text,uuid,text) to anon, authenticated;
grant execute on function public.pinball_state(text,uuid,integer) to anon, authenticated;
grant execute on function public.pinball_public_list(text) to anon, authenticated;
-- ---------------------------------------------------------------------------
-- 10) 경품 두 종류 — 앱 아이템 교환권(자동 지급) / 도깨비의세계 내부 아이템(운영진 직접 입력, 전달 체크)
-- ---------------------------------------------------------------------------
alter table private.pinball_prizes
  add column if not exists kind text not null default 'item',
  add column if not exists qty integer not null default 1 check (qty between 1 and 99),
  add column if not exists note text not null default '',
  add column if not exists handed_over_at timestamptz,
  add column if not exists handed_over_by uuid references private.members(id) on delete set null;
alter table private.pinball_prizes drop constraint if exists pinball_prizes_kind_check;
alter table private.pinball_prizes add constraint pinball_prizes_kind_check
  check (kind in ('item','point','internal'));

drop function if exists public.pinball_prize_add(text,uuid,text,text,integer);

create or replace function public.pinball_prize_add(
  p_token text, p_event_id uuid, p_kind text default 'item', p_item_id text default null,
  p_label text default null, p_point_value integer default 0, p_qty integer default 1, p_note text default ''
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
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
end $$;

-- 내부 아이템은 앱이 자동 지급하지 않는다. 운영진이 직접 전달하고 체크만 남긴다.
create or replace function public.pinball_prize_handover(p_token text, p_prize_id uuid, p_done boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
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
end $$;

revoke all on function public.pinball_prize_add(text,uuid,text,text,text,integer,integer,text) from public;
revoke all on function public.pinball_prize_handover(text,uuid,boolean) from public;
grant execute on function public.pinball_prize_add(text,uuid,text,text,text,integer,integer,text) to anon, authenticated;
grant execute on function public.pinball_prize_handover(text,uuid,boolean) to anon, authenticated;

commit;

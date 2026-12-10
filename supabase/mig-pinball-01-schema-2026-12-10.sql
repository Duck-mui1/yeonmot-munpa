-- 2026-12-10 · 핀볼(비정기 아이템 당첨 이벤트) 1단계: 스키마 + 서버 뽑기 + 운영진 권한
-- 배경: 준형 님 요청(핀볼 먼저 만들기). 라이브 시청 + 다시보기 필수, 뽑기 과정 투명 기록.
-- 설계 원칙
--   · 라이브와 다시보기는 같은 기록 타임라인(private.pinball_steps)을 순서대로 읽는다.
--     실시간 재생이든 다시보기든 같은 seq 순서를 쓰므로 재접속하면 마지막 본 seq 다음부터 이어 본다.
--   · 뽑기는 서버에서만 한다. 경품 행을 잠그고 status='pending' 인 것만 뽑으므로
--     같은 경품을 두 번 뽑거나 두 번 지급하는 경로가 없다.
--   · 지급(포인트·무료 티켓)은 이 단계에서 하지 않는다. 뽑기 결과만 'pending' 으로 남기고,
--     private.pinball_settings.payout_enabled 는 false 로 둔다.
--   · UI 는 라이브 방식(A 앱 화면 / B 유튜브 / C 병행) 결정 뒤에 붙인다. 스키마에는
--     live_mode·stream_url·replay_url 을 미리 둔다.

-- ---------------------------------------------------------------------------
-- 1) 테이블
-- ---------------------------------------------------------------------------
create table if not exists private.pinball_events (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  note         text not null default '',
  status       text not null default 'draft'
               check (status in ('draft','open','running','closed')),
  live_mode    text not null default 'app'
               check (live_mode in ('app','youtube','both')),
  stream_url   text,                        -- 라이브 시청 링크 (B·C 대비, 선택)
  replay_url   text,                        -- 다시보기 링크 (B·C 대비, 선택)
  seed         text not null default replace(gen_random_uuid()::text,'-',''),
  seed_hash    text not null default '',
  step_seq     integer not null default 0,  -- 마지막으로 기록한 타임라인 순번
  created_by   uuid references private.members(id) on delete set null,
  created_at   timestamptz not null default now(),
  opened_at    timestamptz,
  started_at   timestamptz,
  closed_at    timestamptz,
  check (char_length(title) between 1 and 60),
  check (char_length(note) <= 300)
);

create table if not exists private.pinball_prizes (
  id                uuid primary key default gen_random_uuid(),
  event_id          uuid not null references private.pinball_events(id) on delete cascade,
  position          integer not null,
  item_id           text references public.shop_items(id) on delete set null,
  label             text not null default '',
  point_value       integer not null default 0 check (point_value >= 0),
  status            text not null default 'pending'
                    check (status in ('pending','drawn','skipped')),
  awarded_member_id uuid references private.members(id) on delete set null,
  awarded_at        timestamptz,
  payout_status     text not null default 'none'
                    check (payout_status in ('none','pending','granted')),
  payout_ref        jsonb not null default '{}'::jsonb,   -- 지급 근거(중복 아이템 100% 포인트 환산 등)
  created_at        timestamptz not null default now(),
  unique (event_id, position)
);

create table if not exists private.pinball_entries (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references private.pinball_events(id) on delete cascade,
  member_id   uuid not null references private.members(id) on delete cascade,
  ticket_id   uuid,
  status      text not null default 'waiting'
              check (status in ('waiting','won','out')),
  entered_at  timestamptz not null default now(),
  won_at      timestamptz,
  unique (event_id, member_id)
);

create table if not exists private.pinball_steps (
  id         bigserial primary key,
  event_id   uuid not null references private.pinball_events(id) on delete cascade,
  seq        integer not null,
  kind       text not null check (kind in ('open','winner','skip','note','close')),
  prize_id   uuid references private.pinball_prizes(id) on delete set null,
  member_id  uuid references private.members(id) on delete set null,
  payload    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (event_id, seq)
);

create table if not exists private.pinball_tickets (
  id            uuid primary key default gen_random_uuid(),
  member_id     uuid not null references private.members(id) on delete cascade,
  source        text not null default 'weekly_4of4'
                check (source in ('weekly_4of4','manual','event')),
  source_ref    text not null default '',   -- 주차 키 또는 이벤트 id
  status        text not null default 'unused'
                check (status in ('unused','used','void')),
  used_event_id uuid references private.pinball_events(id) on delete set null,
  granted_at    timestamptz not null default now(),
  used_at       timestamptz,
  unique (member_id, source, source_ref)    -- 같은 주·같은 사유로 두 번 지급되지 않는다
);

alter table private.pinball_entries
  drop constraint if exists pinball_entries_ticket_fk;
alter table private.pinball_entries
  add constraint pinball_entries_ticket_fk
  foreign key (ticket_id) references private.pinball_tickets(id) on delete set null;

create table if not exists private.pinball_settings (
  id             integer primary key default 1 check (id = 1),
  payout_enabled boolean not null default false,   -- 지급 스위치: 준형 님 최종 확인 전까지 false
  updated_at     timestamptz not null default now()
);
insert into private.pinball_settings (id, payout_enabled) values (1, false)
  on conflict (id) do nothing;

alter table private.pinball_events   enable row level security;
alter table private.pinball_prizes   enable row level security;
alter table private.pinball_entries  enable row level security;
alter table private.pinball_steps    enable row level security;
alter table private.pinball_tickets  enable row level security;
alter table private.pinball_settings enable row level security;

create index if not exists pinball_prizes_event_idx  on private.pinball_prizes (event_id, position);
create index if not exists pinball_entries_event_idx on private.pinball_entries (event_id, status);
create index if not exists pinball_steps_event_idx   on private.pinball_steps (event_id, seq);

-- 시드 해시: 뽑기 전에 공개할 수 있는 값(시드 원문은 이벤트 종료 뒤 공개)
create or replace function private.pinball_seed_hash(p_seed text)
returns text language sql immutable set search_path = '' as $$
  select md5(coalesce(p_seed, ''));
$$;

-- ---------------------------------------------------------------------------
-- 2) 운영진 함수
-- ---------------------------------------------------------------------------
create or replace function public.pinball_event_create(
  p_token text,
  p_title text,
  p_live_mode text default 'app',
  p_stream_url text default null,
  p_replay_url text default null,
  p_note text default ''
) returns jsonb language plpgsql security definer set search_path = '' as $$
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
end $$;

create or replace function public.pinball_event_set_status(
  p_token text,
  p_event_id uuid,
  p_status text,
  p_stream_url text default null,
  p_replay_url text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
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
end $$;

create or replace function public.pinball_prize_add(
  p_token text,
  p_event_id uuid,
  p_item_id text default null,
  p_label text default null,
  p_point_value integer default 0
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
  v_ev private.pinball_events;
  v_item public.shop_items;
  v_item_id text := nullif(btrim(coalesce(p_item_id, '')), '');
  v_label text := btrim(coalesce(p_label, ''));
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

  if v_item_id is not null then
    select * into v_item from public.shop_items where id = v_item_id;
    if not found then
      raise exception '상점에 없는 아이템이에요.' using errcode = '22023';
    end if;
    if v_label = '' then
      v_label := v_item.name;
    end if;
  end if;
  if v_label = '' then
    raise exception '경품 이름을 적어 주세요.' using errcode = '22023';
  end if;
  if coalesce(p_point_value, 0) < 0 then
    raise exception '포인트 값이 올바르지 않아요.' using errcode = '22023';
  end if;

  select coalesce(max(position), 0) + 1 into v_pos
    from private.pinball_prizes where event_id = p_event_id;

  insert into private.pinball_prizes (event_id, position, item_id, label, point_value)
  values (p_event_id, v_pos, v_item_id, v_label, coalesce(p_point_value, 0))
  returning * into v_prize;

  perform private.log_admin(v_actor.member_id, 'pinball.prize.add', 'pinball_prize',
                            v_prize.id::text, jsonb_build_object('event_id', p_event_id, 'position', v_pos));

  return jsonb_build_object('id', v_prize.id, 'position', v_prize.position,
                            'label', v_prize.label, 'item_id', v_prize.item_id,
                            'point_value', v_prize.point_value, 'status', v_prize.status);
end $$;

create or replace function public.pinball_prize_remove(p_token text, p_prize_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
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
end $$;

create or replace function public.pinball_entry_add(
  p_token text,
  p_event_id uuid,
  p_member_id uuid,
  p_ticket_id uuid default null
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
end $$;

create or replace function public.pinball_entry_remove(
  p_token text,
  p_event_id uuid,
  p_member_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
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
end $$;

-- 뽑기 1회 = 경품 1개. 서버에서만, 경품 행 잠금으로 중복 뽑기 차단.
create or replace function public.pinball_draw_next(p_token text, p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
end $$;

-- ---------------------------------------------------------------------------
-- 3) 읽기 함수 (라이브·다시보기 공용 타임라인)
-- ---------------------------------------------------------------------------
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
    'steps', v_steps,
    'me_entered', v_entered,
    'is_staff', v_is_staff
  );
end $$;

create or replace function public.pinball_event_list(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
end $$;

-- ---------------------------------------------------------------------------
-- 4) 실행 권한
-- ---------------------------------------------------------------------------
revoke all on function public.pinball_event_create(text,text,text,text,text,text) from public;
revoke all on function public.pinball_event_set_status(text,uuid,text,text,text) from public;
revoke all on function public.pinball_prize_add(text,uuid,text,text,integer) from public;
revoke all on function public.pinball_prize_remove(text,uuid) from public;
revoke all on function public.pinball_entry_add(text,uuid,uuid,uuid) from public;
revoke all on function public.pinball_entry_remove(text,uuid,uuid) from public;
revoke all on function public.pinball_draw_next(text,uuid) from public;
revoke all on function public.pinball_state(text,uuid,integer) from public;
revoke all on function public.pinball_event_list(text) from public;

grant execute on function public.pinball_event_create(text,text,text,text,text,text) to anon, authenticated;
grant execute on function public.pinball_event_set_status(text,uuid,text,text,text) to anon, authenticated;
grant execute on function public.pinball_prize_add(text,uuid,text,text,integer) to anon, authenticated;
grant execute on function public.pinball_prize_remove(text,uuid) to anon, authenticated;
grant execute on function public.pinball_entry_add(text,uuid,uuid,uuid) to anon, authenticated;
grant execute on function public.pinball_entry_remove(text,uuid,uuid) to anon, authenticated;
grant execute on function public.pinball_draw_next(text,uuid) to anon, authenticated;
grant execute on function public.pinball_state(text,uuid,integer) to anon, authenticated;
grant execute on function public.pinball_event_list(text) to anon, authenticated;

-- migration-myhome-13-event-lottery.sql (DRAFT, 스타크)  적용은 준형 피어, 롤백 먼저 준비.
-- 이벤트 복권: 운영진이 활성 회원 전체에게 1장씩 지급, 열면 5,000~30,000P 중 하나가 바로 지급.
-- 크리스마스 복권(03 lottery)과는 별개 테이블/함수. 기존 것을 건드리지 않는다.
--
-- [포인트 지급 규칙 / 확정]
--  [확정: 혜민 결정(부모 에이전트 12/2 21:47 전달) - 5,000~30,000P 균등, 총량 상한 없음]
--  1) 당첨금: 5,000~30,000P, 1,000P 단위 26가지, 같은 확률(균등). 기대값 17,500P/장.
--  2) 총량: 지급 인원 N명이면 최소 N×5,000 / 기대 N×17,500 / 최대 N×30,000P. 별도 상한(캡)은 없음(확정).
--  3) 지급 대상: 개인(p_member) 또는 전체(null). 개인은 1장.
--  3-1) 중복 지급 방지: (a) 같은 request 키 재호출은 새로 만들지 않고 status='already' 반환
--     (b) 같은 이벤트에 같은 회원 복권은 unique(event_id, member_id) 로 1장
--     (c) 열기는 복권 행을 for update 로 잠그고 used 로 바꾼 뒤 지급 -> 두 번 눌러도 1회
--     (d) 같은 이름 전체 지급은 하루 1건, 같은 이름 같은 회원 개인 지급도 하루 1건 (키를 바꿔 다시 눌러도 막음)
--  4) 포인트 반영: private.members.point_balance 와 private.point_ledger(reason='event_lottery', ref=복권 id) 를 한 트랜잭션에서.
--  5) 롤백: migration-myhome-13-event-lottery-rollback.sql
-- 주의: admin_grant_points 본문이 repo 에 없어 point_ledger/members 컬럼은 migration-myhome-01 기준. 라이브와 비교 후 적용.

create table if not exists private.event_lotteries (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(btrim(title)) between 1 and 30),
  min_p       int  not null default 5000,
  max_p       int  not null default 30000,
  request_id  text not null unique,
  scope       text not null default 'all' check (scope in ('all','one')),
  target_id   uuid references private.members(id),
  created_by  uuid not null references private.members(id),
  created_at  timestamptz not null default now()
);
-- 전체 지급은 같은 이름 하루 1건(개인 지급은 요청 키로만 중복 방지)
create unique index if not exists event_lotteries_title_day_uq
  on private.event_lotteries (title, ((created_at at time zone 'Asia/Seoul')::date)) where scope = 'all';
create unique index if not exists event_lotteries_one_uq
  on private.event_lotteries (title, target_id, ((created_at at time zone 'Asia/Seoul')::date)) where scope = 'one';

create table if not exists private.event_lottery_tickets (
  id         uuid primary key default gen_random_uuid(),
  lottery_id uuid not null references private.event_lotteries(id),
  member_id  uuid not null references private.members(id),
  prize      int,
  drawn_at   timestamptz,
  created_at timestamptz not null default now(),
  unique (lottery_id, member_id)
);
alter table private.event_lotteries enable row level security;
alter table private.event_lottery_tickets enable row level security;
revoke all on private.event_lotteries, private.event_lottery_tickets from anon, authenticated;

-- 운영진: 지급 (p_member null = 활성 회원 전체, 값 = 그 회원 1명). 기존 3-인자 버전은 지운다.
drop function if exists public.admin_event_lottery_grant(text,text,text);
create or replace function public.admin_event_lottery_grant(p_token text, p_member uuid, p_title text, p_request text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.require_admin(p_token); v_id uuid; v_n int; v_old private.event_lotteries;
begin
  if p_request is null or char_length(p_request) < 8 then raise exception '요청 키가 필요해요.' using errcode = 'P0001'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 30 then
    raise exception '이벤트 이름은 1~30자예요.' using errcode = 'P0001'; end if;
  select * into v_old from private.event_lotteries where request_id = p_request;
  if found then
    return jsonb_build_object('status','already','id',v_old.id,
      'tickets',(select count(*) from private.event_lottery_tickets where lottery_id = v_old.id));
  end if;
  if p_member is not null and not exists (select 1 from private.members where id = p_member and status = 'active') then
    raise exception '지급할 수 없는 회원이에요.' using errcode = 'P0001'; end if;
  begin
    insert into private.event_lotteries(title, scope, target_id, request_id, created_by)
      values (btrim(p_title), case when p_member is null then 'all' else 'one' end, p_member, p_request, v_actor.member_id) returning id into v_id;
  exception when unique_violation then
    raise exception '같은 이름의 이벤트를 오늘 이미 지급했어요.' using errcode = 'P0001';
  end;
  insert into private.event_lottery_tickets(lottery_id, member_id)
    select v_id, m.id from private.members m where m.status = 'active' and (p_member is null or m.id = p_member) on conflict do nothing;
  get diagnostics v_n = row_count;
  perform private.log_admin(v_actor.member_id, 'event_lottery.grant', 'event_lottery', v_id::text,
                            jsonb_build_object('title', btrim(p_title), 'scope', case when p_member is null then 'all' else 'one' end, 'target', p_member, 'tickets', v_n, 'min', 5000, 'max', 30000));
  return jsonb_build_object('status','ok','id',v_id,'tickets',v_n);
end $$;

-- 운영진: 지급 현황
create or replace function public.admin_event_lottery_list(p_token text, p_limit int default 10)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.require_admin(p_token);
begin
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select l.id, l.title, l.created_at, l.scope, (select mm.nickname from private.members mm where mm.id = l.target_id) as target_nick,
           count(t.id) as tickets, count(t.drawn_at) as drawn, coalesce(sum(t.prize),0) as paid
      from private.event_lotteries l left join private.event_lottery_tickets t on t.lottery_id = l.id
     group by l.id order by l.created_at desc limit greatest(1, least(coalesce(p_limit,10), 50))) x);
end $$;

-- 회원: 내 이벤트 복권
create or replace function public.myhome_event_lottery_my(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('lottery_id', l.id, 'title', l.title,
            'created_at', l.created_at, 'drawn_at', t.drawn_at, 'prize', t.prize) order by l.created_at desc), '[]'::jsonb)
          from private.event_lottery_tickets t join private.event_lotteries l on l.id = t.lottery_id
          where t.member_id = v_actor.member_id);
end $$;

-- 회원: 열기 (잠금 -> used -> 당첨금 -> 잔액+장부, 한 트랜잭션)
create or replace function public.myhome_event_lottery_draw(p_token text, p_lottery uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token); v_t private.event_lottery_tickets; v_prize int;
begin
  select * into v_t from private.event_lottery_tickets
   where lottery_id = p_lottery and member_id = v_actor.member_id for update;
  if not found then raise exception '받은 복권이 없어요.' using errcode = 'P0001'; end if;
  if v_t.drawn_at is not null then raise exception '이미 연 복권이에요.' using errcode = 'P0001'; end if;
  v_prize := 5000 + 1000 * floor(random() * 26)::int;      -- 5,000..30,000, 1,000P 단위 균등
  update private.event_lottery_tickets set prize = v_prize, drawn_at = now() where id = v_t.id;
  update private.members set point_balance = point_balance + v_prize where id = v_actor.member_id;
  insert into private.point_ledger(member_id, delta, reason, ref) values (v_actor.member_id, v_prize, 'event_lottery', v_t.id::text);
  return jsonb_build_object('prize', v_prize);
end $$;

revoke all on function public.admin_event_lottery_grant(text,uuid,text,text), public.admin_event_lottery_list(text,int),
  public.myhome_event_lottery_my(text), public.myhome_event_lottery_draw(text,uuid) from public;
grant execute on function public.admin_event_lottery_grant(text,uuid,text,text), public.admin_event_lottery_list(text,int),
  public.myhome_event_lottery_my(text), public.myhome_event_lottery_draw(text,uuid) to anon, authenticated;

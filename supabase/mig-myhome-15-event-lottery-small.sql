-- migration-myhome-15-event-lottery-small.sql (DRAFT, 스타크)
-- 혜민 결정(phonemsg-01M8VD3V8SV2WX574RBJVV9XKD, -01M8VD3XSR0P8FVRJ9E7E4TMBR, 승인 -01M8VD4J72Q7VRKB9QG9TG2E36): 이벤트 복권에 작은 복권 추가.
-- 지급할 때 종류 선택: 큰 복권(5,000~30,000P, 1,000P 단위 26가지, 기대 17,500P) / 작은 복권(500~3,000P, 500P 단위 6가지, 기대 1,750P). 금액은 서버가 결정(균등).
-- 선행: SQL 13, SQL 14(운영진 허용) 적용. 기존 복권은 kind 기본값 'big'이라 동작 그대로.
-- 총량: N명 기준 큰 복권 최소 5천N/기대 1.75만N/최대 3만N, 작은 복권 최소 500N/기대 1,750N/최대 3천N. 총량 상한 없음(혜민 확정, 큰 복권 기준).
-- 중복 방지, 감사 로그, 포인트 반영 방식은 13과 같다. 같은 이름 이벤트는 종류와 관계없이 하루 1건(전체 지급 기준)이라, 같은 날 큰/작은을 둘 다 줄 때는 이름을 다르게.
-- 권한: 지급/현황은 admin 또는 officer(SQL 14와 동일), 일반 회원 거부.
-- 주의: 본문은 repo의 13/14 기준. 라이브 본문과 비교 후 적용. 롤백: migration-myhome-15-event-lottery-small-rollback.sql

alter table private.event_lotteries add column if not exists kind text not null default 'big' check (kind in ('big','small'));

-- 인자가 바뀌므로 기존 4-인자 지급 함수는 지우고 새로 만든다.
drop function if exists public.admin_event_lottery_grant(text,uuid,text,text);

create or replace function public.admin_event_lottery_grant(p_token text, p_member uuid, p_title text, p_kind text, p_request text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token); v_id uuid; v_n int; v_old private.event_lotteries;
begin
  if v_actor.member_role not in ('admin','officer') then
    raise exception '운영진만 할 수 있는 일이에요.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('big','small') then raise exception '복권 종류는 큰 복권/작은 복권 중 하나예요.' using errcode = 'P0001'; end if;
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
    insert into private.event_lotteries(title, kind, min_p, max_p, scope, target_id, request_id, created_by)
      values (btrim(p_title), p_kind, case when p_kind = 'small' then 500 else 5000 end, case when p_kind = 'small' then 3000 else 30000 end, case when p_member is null then 'all' else 'one' end, p_member, p_request, v_actor.member_id) returning id into v_id;
  exception when unique_violation then
    raise exception '같은 이름의 이벤트를 오늘 이미 지급했어요.' using errcode = 'P0001';
  end;
  insert into private.event_lottery_tickets(lottery_id, member_id)
    select v_id, m.id from private.members m where m.status = 'active' and (p_member is null or m.id = p_member) on conflict do nothing;
  get diagnostics v_n = row_count;
  perform private.log_admin(v_actor.member_id, 'event_lottery.grant', 'event_lottery', v_id::text,
                            jsonb_build_object('title', btrim(p_title), 'kind', p_kind, 'scope', case when p_member is null then 'all' else 'one' end, 'target', p_member, 'tickets', v_n, 'min', case when p_kind = 'small' then 500 else 5000 end, 'max', case when p_kind = 'small' then 3000 else 30000 end));
  return jsonb_build_object('status','ok','id',v_id,'tickets',v_n);
end $$;

create or replace function public.admin_event_lottery_list(p_token text, p_limit int default 10)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  if v_actor.member_role not in ('admin','officer') then
    raise exception '운영진만 할 수 있는 일이에요.' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select l.id, l.title, l.created_at, l.kind, l.scope, (select mm.nickname from private.members mm where mm.id = l.target_id) as target_nick,
           count(t.id) as tickets, count(t.drawn_at) as drawn, coalesce(sum(t.prize),0) as paid
      from private.event_lotteries l left join private.event_lottery_tickets t on t.lottery_id = l.id
     group by l.id order by l.created_at desc limit greatest(1, least(coalesce(p_limit,10), 50))) x);
end $$;

create or replace function public.myhome_event_lottery_my(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('lottery_id', l.id, 'title', l.title, 'kind', l.kind,
            'created_at', l.created_at, 'drawn_at', t.drawn_at, 'prize', t.prize) order by l.created_at desc), '[]'::jsonb)
          from private.event_lottery_tickets t join private.event_lotteries l on l.id = t.lottery_id
          where t.member_id = v_actor.member_id);
end $$;

create or replace function public.myhome_event_lottery_draw(p_token text, p_lottery uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token); v_t private.event_lottery_tickets; v_prize int; v_kind text;
begin
  select * into v_t from private.event_lottery_tickets
   where lottery_id = p_lottery and member_id = v_actor.member_id for update;
  if not found then raise exception '받은 복권이 없어요.' using errcode = 'P0001'; end if;
  if v_t.drawn_at is not null then raise exception '이미 연 복권이에요.' using errcode = 'P0001'; end if;
  select kind into v_kind from private.event_lotteries where id = p_lottery;
  if v_kind = 'small' then v_prize := 500 + 500 * floor(random() * 6)::int;        -- 500..3,000, 500P 단위 균등 (6가지, 기대 1,750P)
  else v_prize := 5000 + 1000 * floor(random() * 26)::int; end if;                -- 5,000..30,000, 1,000P 단위 균등 (26가지, 기대 17,500P)
  update private.event_lottery_tickets set prize = v_prize, drawn_at = now() where id = v_t.id;
  update private.members set point_balance = point_balance + v_prize where id = v_actor.member_id;
  insert into private.point_ledger(member_id, delta, reason, ref) values (v_actor.member_id, v_prize, 'event_lottery', v_t.id::text);
  return jsonb_build_object('prize', v_prize);
end $$;

revoke all on function public.admin_event_lottery_grant(text,uuid,text,text,text), public.admin_event_lottery_list(text,int),
  public.myhome_event_lottery_my(text), public.myhome_event_lottery_draw(text,uuid) from public;
grant execute on function public.admin_event_lottery_grant(text,uuid,text,text,text), public.admin_event_lottery_list(text,int),
  public.myhome_event_lottery_my(text), public.myhome_event_lottery_draw(text,uuid) to anon, authenticated;

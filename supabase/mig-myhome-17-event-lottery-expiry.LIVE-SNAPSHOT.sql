-- SQL 17 백업 (이벤트 복권 7일 유효기간) — 라이브 DB에서 2026-12-06 13:19 KST에 읽어 저장한 「현재 정의」입니다(적용 완료 상태의 스냅샷).
-- 원래 SQL 17 파일이 저장소에 없어서 라이브 정의로 대신 남깁니다. 재적용해도 같은 결과(멱등).
-- 포함: 컬럼 private.event_lotteries.expires_at(기본값 now() + 7 days), 함수 4개(admin_event_lottery_grant / admin_event_lottery_list / myhome_event_lottery_draw / myhome_event_lottery_my).
-- 롤백 파일은 만들지 않았습니다: 적용 전 함수 본문이 저장소에 없어 정확한 복원본을 보장할 수 없습니다(mig-myhome-13/14/15 의 본문은 유효기간 이전 버전으로 보이나 라이브와의 정확한 차이는 확인 안 함).
alter table private.event_lotteries add column if not exists expires_at timestamptz not null default (now() + interval '7 days');

CREATE OR REPLACE FUNCTION public.admin_event_lottery_grant(p_token text, p_member uuid, p_title text, p_kind text, p_request text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if p_member is not null and not exists (select 1 from private.members where id = p_member and status = 'active' and member_role <> 'ai_admin') then
    raise exception '지급할 수 없는 회원이에요.' using errcode = 'P0001'; end if;
  begin
    insert into private.event_lotteries(title, kind, min_p, max_p, expires_at, scope, target_id, request_id, created_by)
      values (btrim(p_title), p_kind, case when p_kind = 'small' then 500 else 5000 end, case when p_kind = 'small' then 3000 else 30000 end, now() + interval '7 days', case when p_member is null then 'all' else 'one' end, p_member, p_request, v_actor.member_id) returning id into v_id;
  exception when unique_violation then
    raise exception '같은 이름의 이벤트를 오늘 이미 지급했어요.' using errcode = 'P0001';
  end;
  insert into private.event_lottery_tickets(lottery_id, member_id)
    select v_id, m.id from private.members m where m.status = 'active' and m.member_role <> 'ai_admin' and (p_member is null or m.id = p_member) on conflict do nothing;
  get diagnostics v_n = row_count;
  perform private.log_admin(v_actor.member_id, 'event_lottery.grant', 'event_lottery', v_id::text,
                            jsonb_build_object('title', btrim(p_title), 'kind', p_kind, 'expires_days', 7, 'scope', case when p_member is null then 'all' else 'one' end, 'target', p_member, 'tickets', v_n, 'min', case when p_kind = 'small' then 500 else 5000 end, 'max', case when p_kind = 'small' then 3000 else 30000 end));
  return jsonb_build_object('status','ok','id',v_id,'tickets',v_n,'expires_at',(select expires_at from private.event_lotteries where id = v_id));
end $function$;

CREATE OR REPLACE FUNCTION public.admin_event_lottery_list(p_token text, p_limit integer DEFAULT 10)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  if v_actor.member_role not in ('admin','officer','ai_admin') then
    raise exception '운영진만 할 수 있는 일이에요.' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select l.id, l.title, l.created_at, l.kind, l.expires_at, l.scope, (select mm.nickname from private.members mm where mm.id = l.target_id) as target_nick,
           count(t.id) as tickets, count(t.drawn_at) as drawn,
           count(t.id) filter (where t.drawn_at is null and l.expires_at <= now()) as expired_unopened,
           count(t.id) filter (where t.drawn_at is null and l.expires_at > now()) as open_unopened, coalesce(sum(t.prize),0) as paid
      from private.event_lotteries l left join private.event_lottery_tickets t on t.lottery_id = l.id
     group by l.id order by l.created_at desc limit greatest(1, least(coalesce(p_limit,10), 50))) x);
end $function$;

CREATE OR REPLACE FUNCTION public.myhome_event_lottery_draw(p_token text, p_lottery uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor := private.current_member(p_token); v_t private.event_lottery_tickets; v_prize int; v_kind text;
begin
  select * into v_t from private.event_lottery_tickets
   where lottery_id = p_lottery and member_id = v_actor.member_id for update;
  if not found then raise exception '받은 복권이 없어요.' using errcode = 'P0001'; end if;
  if v_t.drawn_at is not null then raise exception '이미 연 복권이에요.' using errcode = 'P0001'; end if;
  if exists (select 1 from private.event_lotteries where id = p_lottery and expires_at <= now()) then
    raise exception '기간이 지난 복권이에요.' using errcode = 'P0001'; end if;   -- 만료: 열기 불가, 포인트 지급 없음
  select kind into v_kind from private.event_lotteries where id = p_lottery;
  if v_kind = 'small' then v_prize := 500 + 500 * floor(random() * 6)::int;        -- 500..3,000, 500P 단위 균등 (6가지, 기대 1,750P)
  else v_prize := 5000 + 1000 * floor(random() * 26)::int; end if;                -- 5,000..30,000, 1,000P 단위 균등 (26가지, 기대 17,500P)
  update private.event_lottery_tickets set prize = v_prize, drawn_at = now() where id = v_t.id;
  update private.members set point_balance = point_balance + v_prize where id = v_actor.member_id;
  insert into private.point_ledger(member_id, delta, reason, ref) values (v_actor.member_id, v_prize, 'event_lottery', v_t.id::text);
  return jsonb_build_object('prize', v_prize);
end $function$;

CREATE OR REPLACE FUNCTION public.myhome_event_lottery_my(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('lottery_id', l.id, 'title', l.title, 'kind', l.kind, 'expires_at', l.expires_at, 'expired', (t.drawn_at is null and l.expires_at <= now()),
            'created_at', l.created_at, 'drawn_at', t.drawn_at, 'prize', t.prize) order by l.created_at desc), '[]'::jsonb)
          from private.event_lottery_tickets t join private.event_lotteries l on l.id = t.lottery_id
          where t.member_id = v_actor.member_id);
end $function$;


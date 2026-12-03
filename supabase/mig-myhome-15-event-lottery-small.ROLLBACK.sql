-- 롤백 (DRAFT): SQL 14 상태(큰 복권만, 운영진 허용)로 복원. kind 열은 남겨도 무해해서 지우지 않는다.
-- 주의: 작은 복권이 이미 지급돼 있으면 롤백 후에도 열 때 큰 복권 금액이 나가므로, 먼저 안 연 작은 복권을 지울 것:
--   delete from private.event_lottery_tickets t using private.event_lotteries l where l.id = t.lottery_id and l.kind = 'small' and t.drawn_at is null;
drop function if exists public.admin_event_lottery_grant(text,uuid,text,text,text);

create or replace function public.admin_event_lottery_grant(p_token text, p_member uuid, p_title text, p_request text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token); v_id uuid; v_n int; v_old private.event_lotteries;
begin
  if v_actor.member_role not in ('admin','officer') then
    raise exception '운영진만 할 수 있는 일이에요.' using errcode = '42501';
  end if;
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

create or replace function public.admin_event_lottery_list(p_token text, p_limit int default 10)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  if v_actor.member_role not in ('admin','officer') then
    raise exception '운영진만 할 수 있는 일이에요.' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select l.id, l.title, l.created_at, l.scope, (select mm.nickname from private.members mm where mm.id = l.target_id) as target_nick,
           count(t.id) as tickets, count(t.drawn_at) as drawn, coalesce(sum(t.prize),0) as paid
      from private.event_lotteries l left join private.event_lottery_tickets t on t.lottery_id = l.id
     group by l.id order by l.created_at desc limit greatest(1, least(coalesce(p_limit,10), 50))) x);
end $$;

create or replace function public.myhome_event_lottery_my(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('lottery_id', l.id, 'title', l.title,
            'created_at', l.created_at, 'drawn_at', t.drawn_at, 'prize', t.prize) order by l.created_at desc), '[]'::jsonb)
          from private.event_lottery_tickets t join private.event_lotteries l on l.id = t.lottery_id
          where t.member_id = v_actor.member_id);
end $$;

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

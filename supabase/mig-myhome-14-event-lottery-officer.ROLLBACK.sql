-- 롤백 (DRAFT): 문주 전용으로 되돌림 = migration-myhome-13 의 원래 본문(require_admin)으로 복원.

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

revoke all on function public.admin_event_lottery_grant(text,uuid,text,text), public.admin_event_lottery_list(text,int) from public;
grant execute on function public.admin_event_lottery_grant(text,uuid,text,text), public.admin_event_lottery_list(text,int) to anon, authenticated;

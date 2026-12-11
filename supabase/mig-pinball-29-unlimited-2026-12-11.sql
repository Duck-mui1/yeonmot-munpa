-- v29: 실험 기간 무제한 볼 (준형님 지시 2026-12-11) — 지정한 문파원만 개수 제한·포인트 차감 없이 볼을 넣을 수 있게.
-- 스위치(private.pinball_unlimited.active)를 끄면 원래 규칙으로 돌아간다.

create table if not exists private.pinball_unlimited (
  member_id  uuid primary key references private.members(id) on delete cascade,
  active     boolean not null default true,
  note       text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table private.pinball_unlimited enable row level security;

create or replace function private.pinball_unlimited_on(p_member_id uuid)
returns boolean language sql stable security definer set search_path to ''
as $$
  select exists (select 1 from private.pinball_unlimited where member_id = p_member_id and active);
$$;

create or replace function private.pinball_capacity_ok(p_event_id uuid, p_member_id uuid)
returns boolean language sql stable security definer set search_path to ''
as $$
  select (select count(*) from private.pinball_entries where event_id = p_event_id) < 200
     and ( private.pinball_unlimited_on(p_member_id)
           or ((select count(*) from private.pinball_entries
                 where event_id = p_event_id and member_id = p_member_id) < 4
               and (exists (select 1 from private.pinball_entries
                             where event_id = p_event_id and member_id = p_member_id)
                    or (select count(distinct member_id) from private.pinball_entries
                         where event_id = p_event_id) < 50)) );
$$;

create or replace function public.pinball_ball_buy(p_token text, p_count integer default 1)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_set   private.pinball_settings;
  v_cnt   integer := coalesce(p_count, 1);
  v_have  integer;
  v_price integer;
  v_total integer;
  v_bal   integer;
  v_free  boolean := private.pinball_unlimited_on(v_actor.member_id);
  i       integer;
begin
  select * into v_set from private.pinball_settings where id = 1;
  if v_actor.member_role not in ('admin','officer','ai_admin')
     and not coalesce(v_set.member_access, false) then
    raise exception '지금은 볼을 살 수 없어요.' using errcode = '42501';
  end if;
  if v_cnt < 1 or v_cnt > 10 then
    raise exception '볼은 1개부터 살 수 있어요.' using errcode = '22023';
  end if;
  if v_free then
    for i in 1..v_cnt loop
      insert into private.pinball_tickets (member_id, source, source_ref, price_paid, granted_at)
      values (v_actor.member_id, 'manual', 'unlimited:' || gen_random_uuid()::text, 0, now());
    end loop;
    return jsonb_build_object('ok', true, 'bought', v_cnt, 'price', 0, 'total', 0,
                              'balance', (select point_balance from private.members where id = v_actor.member_id),
                              'unlimited', true);
  end if;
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
                            'total', v_total, 'balance', v_bal, 'unlimited', false);
end $function$;

create or replace function public.pinball_entry_add(p_token text, p_event_id uuid, p_member_id uuid, p_ticket_id uuid default null)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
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
    if private.pinball_unlimited_on(p_member_id) then
      insert into private.pinball_tickets (member_id, source, source_ref, status, price_paid, granted_at)
      values (p_member_id, 'manual', 'unlimited:' || gen_random_uuid()::text, 'unused', 0, now())
      returning * into v_ticket;
    else
      raise exception '그 문파원은 참가할 볼이 없어요. 볼을 먼저 사거나 받아야 해요.' using errcode = '22023';
    end if;
  end if;
  if v_ticket.member_id <> p_member_id then
    raise exception '다른 사람의 볼이에요.' using errcode = '42501';
  end if;
  if v_ticket.status <> 'unused' then
    raise exception '이미 쓴 볼이에요.' using errcode = '22023';
  end if;
  if not private.pinball_capacity_ok(p_event_id, p_member_id) then
    raise exception '참가 볼은 최대 200개, 번호는 50번까지, 한 사람 볼은 최대 4개까지예요.' using errcode = '22023';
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
end $function$;

create or replace function public.pinball_my_balls(p_token text)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_set   private.pinball_settings;
  v_unused integer;
  v_bought integer;
  v_free   integer;
begin
  select * into v_set from private.pinball_settings where id = 1;
  if v_actor.member_role not in ('admin','officer','ai_admin')
     and not coalesce(v_set.member_access, false) then
    raise exception '지금은 운영진만 볼 수 있는 화면이에요.' using errcode = '42501';
  end if;
  select count(*) filter (where status = 'unused'),
         count(*) filter (where status = 'unused' and source = 'purchase'),
         count(*) filter (where status = 'unused' and source <> 'purchase')
    into v_unused, v_bought, v_free
    from private.pinball_tickets where member_id = v_actor.member_id;
  return jsonb_build_object(
    'unused', coalesce(v_unused,0), 'bought', coalesce(v_bought,0), 'free', coalesce(v_free,0),
    'max', coalesce(v_set.ball_max,3), 'price', coalesce(v_set.ball_price,3000),
    'balance', (select point_balance from private.members where id = v_actor.member_id),
    'unlimited', private.pinball_unlimited_on(v_actor.member_id)
  );
end $function$;

-- 운영진 스위치: 무제한 명단 보기 / 켜고 끄기
create or replace function public.pinball_unlimited_list(p_token text)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
begin
  return jsonb_build_object('members', coalesce((
    select jsonb_agg(jsonb_build_object('member_id', u.member_id, 'nickname', m.nickname,
                                        'active', u.active, 'note', u.note) order by m.nickname)
    from private.pinball_unlimited u join private.members m on m.id = u.member_id), '[]'::jsonb));
end $function$;

create or replace function public.pinball_unlimited_set(p_token text, p_member_id uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
begin
  insert into private.pinball_unlimited (member_id, active, note, updated_at)
  values (p_member_id, coalesce(p_on, false), '실험 기간 무제한', now())
  on conflict (member_id) do update set active = excluded.active, updated_at = now();
  perform private.log_admin(v_actor.member_id, 'pinball.unlimited.set', 'member', p_member_id::text,
                            jsonb_build_object('active', coalesce(p_on, false)));
  return jsonb_build_object('ok', true, 'member_id', p_member_id, 'active', coalesce(p_on, false));
end $function$;

grant execute on function public.pinball_unlimited_list(text) to anon, authenticated;
grant execute on function public.pinball_unlimited_set(text, uuid, boolean) to anon, authenticated;

-- 준형님(Duck) · 잎새별 무제한 켜기
insert into private.pinball_unlimited (member_id, active, note)
values ('f3cf642a-4457-4d9b-8bbd-fbc93efc2e7b', true, '실험 기간 무제한 (준형님)'),
       ('285afb9b-1a3b-4a3e-ae6b-6f06d1db9f28', true, '실험 기간 무제한 (잎새별)')
on conflict (member_id) do update set active = true, updated_at = now();

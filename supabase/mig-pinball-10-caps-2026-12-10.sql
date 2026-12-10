-- 핀볼 참가 상한 적용 (준형 님 12/10 23:31 지시: 번호 50번까지, 총 최대 200개, 같은 번호 최대 4개)
--  · private.pinball_capacity_ok(p_event_id, p_member_id) 신설
--  · public.pinball_entry_add: 상한 넘으면 예외
--  · private.pinball_sync_entries: 상한 넘는 볼은 건너뜀(자동 포함 시)
--  · 볼 구매 한도(pinball_settings.ball_max=3)는 그대로 둔다. 4개는 보유 한도(구매 3 + 주간 무료 1).
-- 롤백: mig-pinball-10-caps-2026-12-10.ROLLBACK.sql
-- 핀볼 참가 상한: 총 볼 200개, 번호(사람) 50명까지, 한 사람(같은 번호) 볼 4개까지.
CREATE OR REPLACE FUNCTION private.pinball_capacity_ok(p_event_id uuid, p_member_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (select count(*) from private.pinball_entries where event_id = p_event_id) < 200
     and (select count(*) from private.pinball_entries
           where event_id = p_event_id and member_id = p_member_id) < 4
     and (exists (select 1 from private.pinball_entries
                   where event_id = p_event_id and member_id = p_member_id)
          or (select count(distinct member_id) from private.pinball_entries
               where event_id = p_event_id) < 50);
$function$;

CREATE OR REPLACE FUNCTION public.pinball_entry_add(p_token text, p_event_id uuid, p_member_id uuid, p_ticket_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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



CREATE OR REPLACE FUNCTION private.pinball_sync_entries(p_event_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    if not private.pinball_capacity_ok(p_event_id, v_row.member_id) then
      continue;
    end if;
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
end $function$;

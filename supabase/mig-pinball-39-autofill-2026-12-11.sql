-- mig-39 (2026-12-11) 오팅이 — 준형 님 지시: 참가자를 넣으면 보유 핀볼을 전부 자동으로, 한 사람당 최대 4개.
-- 무제한 계정은 4개, 일반은 보유 볼 전부(최대 4개), 판 정원(200개)을 넘지 않게.

-- 1) 한 사람당 4개 제한을 DB에서 막는다(화면 조작·재시도로 넘지 않게). 복원 작업은 GUC로 예외.
create or replace function private.pinball_entries_cap4()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if coalesce(current_setting('pinball.restore', true), '') = '1' then
    return new;
  end if;
  select count(*) into v_n from private.pinball_entries
   where event_id = new.event_id and member_id = new.member_id;
  if v_n >= 4 then
    raise exception '한 사람당 최대 4개까지 들어갑니다.' using errcode = '22023';
  end if;
  return new;
end $$;

drop trigger if exists trg_pinball_entries_cap4 on private.pinball_entries;
create trigger trg_pinball_entries_cap4
  before insert on private.pinball_entries
  for each row execute function private.pinball_entries_cap4();

-- 2) 한 사람 자동 채우기: 무제한 4개 / 일반 보유 전부(최대 4개) / 정원 200개까지
create or replace function public.pinball_entry_fill(p_token text, p_event_id uuid, p_member_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_have integer; v_left integer; v_owned integer; v_want integer; v_added integer := 0;
  v_unl boolean; v_no integer; v_nick text; i integer;
begin
  select count(*) into v_have from private.pinball_entries where event_id = p_event_id and member_id = p_member_id;
  select 200 - count(*) into v_left from private.pinball_entries where event_id = p_event_id;
  v_unl := private.pinball_unlimited_on(p_member_id);
  select coalesce(no, 0) into v_no from private.pinball_member_no where member_id = p_member_id;
  select nickname into v_nick from private.members where id = p_member_id;

  if v_have >= 4 then
    return jsonb_build_object('added', 0, 'reason', 'cap', 'no', v_no, 'nickname', v_nick,
                              'unlimited', v_unl, 'have', v_have);
  end if;
  if v_left <= 0 then
    return jsonb_build_object('added', 0, 'reason', 'full', 'no', v_no, 'nickname', v_nick,
                              'unlimited', v_unl, 'have', v_have);
  end if;

  if v_unl then
    v_want := 4 - v_have;
  else
    select count(*) into v_owned from private.pinball_tickets where member_id = p_member_id and status = 'unused';
    v_want := least(4 - v_have, coalesce(v_owned, 0));
  end if;
  v_want := least(v_want, v_left);

  if v_want <= 0 then
    return jsonb_build_object('added', 0, 'reason', 'no_balls', 'no', v_no, 'nickname', v_nick,
                              'unlimited', v_unl, 'have', v_have, 'owned', coalesce(v_owned, 0));
  end if;

  for i in 1..v_want loop
    begin
      perform public.pinball_entry_add(p_token, p_event_id, p_member_id, null);
      v_added := v_added + 1;
    exception when others then
      exit;
    end;
  end loop;

  return jsonb_build_object('added', v_added, 'reason', 'ok', 'no', v_no, 'nickname', v_nick,
                            'unlimited', v_unl, 'have', v_have + v_added);
end $$;
revoke all on function public.pinball_entry_fill(text,uuid,uuid) from public;
grant execute on function public.pinball_entry_fill(text,uuid,uuid) to anon, authenticated;

-- 3) 볼 가진 사람 전부 자동 포함(무제한 포함), 각자 최대 4개
create or replace function public.pinball_entries_fill_all(p_token text, p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_pinball_staff(p_token);
  v_row record; v_res jsonb; v_people integer := 0; v_balls integer := 0; v_cap integer := 0; v_none integer := 0;
begin
  for v_row in
    select distinct m.id from private.members m
     where m.status = 'active'
       and (private.pinball_unlimited_on(m.id)
            or exists (select 1 from private.pinball_tickets t where t.member_id = m.id and t.status = 'unused'))
     order by m.id
  loop
    v_res := public.pinball_entry_fill(p_token, p_event_id, v_row.id);
    if (v_res->>'added')::int > 0 then
      v_people := v_people + 1;
      v_balls := v_balls + (v_res->>'added')::int;
    elsif (v_res->>'reason') = 'cap' then
      v_cap := v_cap + 1;
    elsif (v_res->>'reason') = 'no_balls' then
      v_none := v_none + 1;
    end if;
  end loop;
  return jsonb_build_object('people', v_people, 'added', v_balls, 'skipped_cap', v_cap, 'skipped_no_balls', v_none);
end $$;
revoke all on function public.pinball_entries_fill_all(text,uuid) from public;
grant execute on function public.pinball_entries_fill_all(text,uuid) to anon, authenticated;

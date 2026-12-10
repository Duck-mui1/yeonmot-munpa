-- 롤백: ai_admin 제외 규칙 되돌리기(12번 정의로 복원). 번호 재부여는 되돌리지 않는다.
create or replace function private.pinball_no_assign(p_member_id uuid)
returns integer language plpgsql security definer set search_path = '' as $function$
declare v_no integer; v_active boolean;
begin
  if p_member_id is null then return null; end if;
  delete from private.pinball_member_no n
   using private.members m
   where m.id = n.member_id and m.status <> 'active';
  select (m.status = 'active') into v_active from private.members m where m.id = p_member_id;
  if v_active is not true then return null; end if;
  select no into v_no from private.pinball_member_no where member_id = p_member_id;
  if v_no is not null then return v_no; end if;
  select min(g) into v_no from generate_series(1, 50) g
   where not exists (select 1 from private.pinball_member_no n where n.no = g);
  if v_no is null then return null; end if;
  insert into private.pinball_member_no (member_id, no) values (p_member_id, v_no)
  on conflict (member_id) do nothing;
  select no into v_no from private.pinball_member_no where member_id = p_member_id;
  return v_no;
end $function$;

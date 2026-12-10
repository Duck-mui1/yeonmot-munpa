-- 핀볼 번호: 운영 도우미 계정(ai_admin)은 번호를 받지 않는다 (12/11)
--   · 번호는 사람 문파원(member·officer·admin)에게만 1~50.
--   · ai_admin이 쥐고 있던 번호는 비우고, 사람 문파원에게 가입 순서대로 다시 채운다.
-- 롤백: mig-pinball-13-no-ai-2026-12-11.ROLLBACK.sql
create or replace function private.pinball_no_assign(p_member_id uuid)
returns integer language plpgsql security definer set search_path = '' as $function$
declare v_no integer; v_role text; v_status text;
begin
  if p_member_id is null then return null; end if;
  delete from private.pinball_member_no n
   using private.members m
   where m.id = n.member_id and (m.status <> 'active' or m.member_role = 'ai_admin');
  select m.member_role, m.status into v_role, v_status from private.members m where m.id = p_member_id;
  if v_status is distinct from 'active' or v_role = 'ai_admin' then return null; end if;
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

delete from private.pinball_member_no n
 using private.members m
 where m.id = n.member_id and (m.status <> 'active' or m.member_role = 'ai_admin');

do $do$
declare r record;
begin
  for r in select id from private.members
            where status = 'active' and member_role <> 'ai_admin'
            order by joined_at, created_at, id loop
    perform private.pinball_no_assign(r.id);
  end loop;
end $do$;

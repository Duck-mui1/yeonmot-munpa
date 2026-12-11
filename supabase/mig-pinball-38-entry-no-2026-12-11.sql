-- mig-38 (2026-12-11) 오팅이 — 새 판에서 참가 볼 번호(no)가 비어 있어 서버 등수 계산이 0건이 되던 문제.
-- 기록의 키는 (문파원번호*10 + 순번)이라, 참가 행에도 같은 번호가 있어야 등수를 붙일 수 있다.
create or replace function private.pinball_entries_set_no()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.no is null then
    select n.no into new.no from private.pinball_member_no n where n.member_id = new.member_id;
  end if;
  return new;
end $$;

drop trigger if exists trg_pinball_entries_set_no on private.pinball_entries;
create trigger trg_pinball_entries_set_no
  before insert on private.pinball_entries
  for each row execute function private.pinball_entries_set_no();

-- 이미 번호 없이 들어간 참가 행 채우기
update private.pinball_entries e
   set no = n.no
  from private.pinball_member_no n
 where e.no is null and n.member_id = e.member_id;

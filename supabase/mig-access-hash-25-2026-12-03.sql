-- SQL 25: 90일 지난 접속 해시 기록을 로그인 때 회원 구분 없이 전부 정리 (오둥이 요청 -P7wD0aYcN256SUOr5s4, 준형 지시 23:12)
begin;
create or replace function private.record_access(p_member_id uuid) returns void
 language plpgsql security definer set search_path to ''
as $$
declare v_hash text;
begin
  v_hash := private.client_access_hash();
  if v_hash is null then return; end if;
  insert into private.member_access (member_id, access_hash) values (p_member_id, v_hash)
  on conflict (member_id, access_hash) do update
    set last_seen = now(), seen_count = private.member_access.seen_count + 1;
  delete from private.member_access a where a.last_seen < now() - interval '90 days';
exception when others then
  null; -- 기록 실패가 가입·로그인을 막지 않게 함
end $$;
commit;

-- ROLLBACK 25: 이전 record_access(본인 기록만 정리) 복원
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
  delete from private.member_access a where a.member_id = p_member_id and a.last_seen < now() - interval '90 days';
exception when others then
  null; -- 기록 실패가 가입·로그인을 막지 않게 함
end $$;
commit;

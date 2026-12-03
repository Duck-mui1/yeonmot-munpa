-- ROLLBACK mig-access-hash-24: 기존 issue_session 복원 + 접속 해시 관련 객체와 기록 삭제
begin;
drop function if exists public.admin_access_overlaps(text);
CREATE OR REPLACE FUNCTION private.issue_session(p_member_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$;
declare
  v_token text;
  v_hash  text;
begin
  v_token := replace(gen_random_uuid()::text, '-', '')
             || replace(gen_random_uuid()::text, '-', '');
  v_hash := private.token_hash(v_token);

  insert into private.member_sessions (member_id, token_hash)
  values (p_member_id, v_hash);

  -- 만료·폐기된 세션 정리
  delete from private.member_sessions s
   where s.member_id = p_member_id
     and (s.revoked_at is not null or s.expires_at <= now());

  -- 최근 3개만 남기기
  delete from private.member_sessions s
   where s.member_id = p_member_id
     and s.id not in (
       select s2.id from private.member_sessions s2
        where s2.member_id = p_member_id
        order by s2.created_at desc
        limit 3
     );

  return v_token;
end;
$function$;

drop function if exists private.record_access(uuid);
drop function if exists private.client_access_hash();
drop table if exists private.member_access;
drop table if exists private.access_secret;
commit;

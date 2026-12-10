-- 운영 권한 23c: 문주 전용 게이트도 AI관리자에게 개방 (준형님 지시 2026-12-11 02:51)
--   전: private.require_admin 은 admin 만 허용('문주만 할 수 있는 일이에요.')
--   후: admin·ai_admin 허용. 지급 스위치·포인트 규칙은 그대로.
-- 롤백: mig-admin-23c-require-admin.ROLLBACK.sql
CREATE OR REPLACE FUNCTION private.require_admin(p_token text)
 RETURNS private.session_actor
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if v_actor.member_role not in ('admin','ai_admin') then
    raise exception '문주만 할 수 있는 일이에요.' using errcode = '42501';
  end if;
  return v_actor;
end;
$function$;

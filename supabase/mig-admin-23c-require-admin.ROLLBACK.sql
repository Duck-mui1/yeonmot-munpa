-- 롤백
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
  if v_actor.member_role <> 'admin' then
    raise exception '문주만 할 수 있는 일이에요.' using errcode = '42501';
  end if;
  return v_actor;
end;
$function$;

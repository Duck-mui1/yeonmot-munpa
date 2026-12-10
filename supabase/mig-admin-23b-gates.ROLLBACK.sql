-- 롤백
CREATE OR REPLACE FUNCTION private.log_admin(p_actor_id uuid, p_action text, p_target_kind text, p_target_id text, p_detail jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into private.admin_audit (actor_id, action, target_kind, target_id, detail)
  values (p_actor_id, p_action, p_target_kind, p_target_id, coalesce(p_detail, '{}'::jsonb));
$function$;

CREATE OR REPLACE FUNCTION private.require_staff(p_token text)
 RETURNS private.session_actor
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a private.session_actor := private.current_member(p_token);
begin
  if a.member_role not in ('admin','officer') then
    raise exception '운영진만 쓸 수 있어요.' using errcode = '42501';
  end if;
  return a;
end $function$;

CREATE OR REPLACE FUNCTION private.require_staff_read(p_token text)
 RETURNS private.session_actor
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a private.session_actor := private.current_member(p_token);
begin
  if a.member_role not in ('admin','officer','ai_admin') then
    raise exception '운영진만 쓸 수 있어요.' using errcode = '42501';
  end if;
  return a;
end $function$;

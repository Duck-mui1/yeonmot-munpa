-- 문파원 번호 조회 (12/11): 문파원 목록·내정보에서 번호를 보여 주기 위한 읽기 전용 함수.
--   · 번호를 바꾸지 않는다. 이미 붙은 private.pinball_member_no 를 그대로 읽기만 한다.
--   · 활동 중(active) 사람 문파원만 돌려준다.
-- 롤백: mig-pinball-14-numbers-2026-12-11.ROLLBACK.sql
create or replace function public.pinball_numbers(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare v_actor private.session_actor; v_out jsonb;
begin
  v_actor := private.current_member(p_token);
  if v_actor.member_id is null then
    raise exception '로그인이 필요해요.' using errcode = '42501';
  end if;
  select coalesce(jsonb_object_agg(n.member_id::text, n.no), '{}'::jsonb) into v_out
    from private.pinball_member_no n
    join private.members m on m.id = n.member_id
   where m.status = 'active' and m.member_role <> 'ai_admin';
  return v_out;
end $function$;

grant execute on function public.pinball_numbers(text) to anon, authenticated;

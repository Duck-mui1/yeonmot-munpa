-- ROLLBACK v2 for mig-room-guard-v2.sql (add_comment, toggle_like, log_visit): 두 함수를 가드 이전 본문(repo migration-myhome-02-rpc.sql)으로 되돌림.
-- 적용 전에 라이브 prosrc를 저장해 두고(피어), 그 본문이 아래와 같은지 확인할 것. 데이터 변경 없음.
create or replace function public.myhome_add_comment(p_token text, p_owner uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if char_length(trim(p_body)) not between 1 and 200 then
    raise exception '일촌평은 1~200자로 써 주세요.' using errcode = 'P0001';
  end if;
  insert into private.myhome_comments(room_user_id, author_id, body)
  values (p_owner, v_actor.member_id, trim(p_body));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.myhome_toggle_like(p_token text, p_owner uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor; v_on boolean;
begin
  v_actor := private.current_member(p_token);
  delete from private.likes where room_user_id = p_owner and user_id = v_actor.member_id;
  if found then v_on := false;
  else insert into private.likes values (p_owner, v_actor.member_id); v_on := true; end if;
  return jsonb_build_object('liked', v_on);
end $$;

create or replace function public.myhome_log_visit(p_token text, p_owner uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if v_actor.member_id <> p_owner then
    insert into private.visit_logs(room_user_id, visitor_id) values (p_owner, v_actor.member_id);
  end if;
end $$;

revoke all on function public.myhome_add_comment(text, uuid, text) from public;
grant execute on function public.myhome_add_comment(text, uuid, text) to anon, authenticated;
revoke all on function public.myhome_toggle_like(text, uuid) from public;
grant execute on function public.myhome_toggle_like(text, uuid) to anon, authenticated;
revoke all on function public.myhome_log_visit(text, uuid) from public;
grant execute on function public.myhome_log_visit(text, uuid) to anon, authenticated;

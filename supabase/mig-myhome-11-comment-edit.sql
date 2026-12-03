-- ===========================================================================
-- 마이홈 업데이트 11: 일촌평 수정·삭제
--   · 수정: 작성자 본인만 (1~200자)
--   · 삭제: 작성자 본인 + 해당 방 주인(남이 쓴 글)
--   · 방 공개 여부와 상관없이 본인 글/내 방 글은 처리 가능
--   · p_token → private.current_member, 실패 시 28000. search_path = ''. 멱등: create or replace
--   · 테이블 변경 없음 (private.myhome_comments 그대로)
-- ===========================================================================
create or replace function public.myhome_update_comment(p_token text, p_comment bigint, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if p_body is null or char_length(trim(p_body)) not between 1 and 200 then
    raise exception '일촌평은 1~200자로 써 주세요.' using errcode = 'P0001';
  end if;
  update private.myhome_comments
     set body = trim(p_body)
   where id = p_comment and author_id = v_actor.member_id;
  if not found then raise exception '내가 쓴 일촌평만 고칠 수 있어요.' using errcode = 'P0001'; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.myhome_delete_comment(p_token text, p_comment bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  delete from private.myhome_comments
   where id = p_comment
     and (author_id = v_actor.member_id or room_user_id = v_actor.member_id);
  if not found then raise exception '삭제할 수 없는 일촌평이에요.' using errcode = 'P0001'; end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.myhome_update_comment(text, bigint, text) from public;
grant execute on function public.myhome_update_comment(text, bigint, text) to anon, authenticated;
revoke all on function public.myhome_delete_comment(text, bigint) from public;
grant execute on function public.myhome_delete_comment(text, bigint) to anon, authenticated;

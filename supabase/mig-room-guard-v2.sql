-- DRAFT v2 (미적용 · 검토용) 일촌평/좋아요/방문기록 서버 가드: 공개된 방이거나 본인 방일 때만.
-- v2 변경: (1) 동시성: 방 행을 FOR SHARE로 잠그고 확인 → 주인이 비공개로 바꾸는 UPDATE는 이 트랜잭션이 끝날 때까지 기다림
--          (확인 직후 비공개로 바뀌어 새 글이 끼어드는 경합 제거) (2) myhome_log_visit에도 같은 가드(비공개면 기록 안 함).
-- 배경: 비공개 방에도 uuid로 직접 RPC를 부르면 좋아요·일촌평이 가능(라이브 확인 12/1 23:34).
-- 규칙: 대상 방 행이 있고 (is_public = true 이거나 방 주인이 본인)일 때만 허용. 방 행이 없으면 거부.
-- 예외: 이미 눌러 둔 좋아요를 취소하는 것은 비공개가 된 뒤에도 허용(정리 가능하게).
-- 시그니처·반환 형태·오류 문구 형식은 기존과 동일. 포인트·원장 영향 없음.
create or replace function public.myhome_add_comment(p_token text, p_owner uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if char_length(trim(p_body)) not between 1 and 200 then
    raise exception '일촌평은 1~200자로 써 주세요.' using errcode = 'P0001';
  end if;
  perform 1 from private.myhome_rooms r
   where r.member_id = p_owner and (r.is_public or r.member_id = v_actor.member_id) for share;
  if not found then
    raise exception '지금은 들어갈 수 없는 방이에요.' using errcode = 'P0001';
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
  if found then
    v_on := false;                       -- 취소는 항상 허용
  else
    perform 1 from private.myhome_rooms r
     where r.member_id = p_owner and (r.is_public or r.member_id = v_actor.member_id) for share;
    if not found then
      raise exception '지금은 들어갈 수 없는 방이에요.' using errcode = 'P0001';
    end if;
    insert into private.likes values (p_owner, v_actor.member_id); v_on := true;
  end if;
  return jsonb_build_object('liked', v_on);
end $$;

-- 방문 기록: 남의 공개 방만 기록. 비공개·방 없음이면 조용히 기록 안 함(오류 없음, 화면은 영향 없음)
create or replace function public.myhome_log_visit(p_token text, p_owner uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if v_actor.member_id <> p_owner then
    perform 1 from private.myhome_rooms r where r.member_id = p_owner and r.is_public for share;
    if found then
      insert into private.visit_logs(room_user_id, visitor_id) values (p_owner, v_actor.member_id);
    end if;
  end if;
end $$;

revoke all on function public.myhome_add_comment(text, uuid, text) from public;
grant execute on function public.myhome_add_comment(text, uuid, text) to anon, authenticated;
revoke all on function public.myhome_toggle_like(text, uuid) from public;
grant execute on function public.myhome_toggle_like(text, uuid) to anon, authenticated;
revoke all on function public.myhome_log_visit(text, uuid) from public;
grant execute on function public.myhome_log_visit(text, uuid) to anon, authenticated;

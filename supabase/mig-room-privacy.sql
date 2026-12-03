-- DRAFT (미적용 · 검토용) 마이홈 방 공개/비공개 스위치. 기본값은 공개(기존 is_public default true 그대로).
-- 본인만 자기 방 설정을 바꿈. 타인 방은 건드릴 수 없음.
create or replace function public.myhome_set_room_public(p_token text, p_public boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if p_public is null then
    raise exception '공개 여부가 비어 있어요.' using errcode = 'P0001';
  end if;
  insert into private.myhome_rooms(member_id, is_public) values (v_actor.member_id, p_public)
  on conflict (member_id) do update set is_public = excluded.is_public, updated_at = now();
  return jsonb_build_object('ok', true, 'is_public', p_public);
end $$;
revoke all on function public.myhome_set_room_public(text, boolean) from public;
grant execute on function public.myhome_set_room_public(text, boolean) to anon, authenticated;
-- 읽기: myhome_view_room은 이미 (is_public or 본인)일 때만 방을 돌려주고 아니면 null → 변경 불필요.
--       room.is_public 값은 본인 조회 시 room 객체에 포함돼 스위치 초기 상태로 쓰임.
-- 스키마 변경 없음(칸은 이미 있음). 롤백: drop function public.myhome_set_room_public(text, boolean);
--   롤백 전에 비공개로 바꾼 회원이 있으면 is_public=true로 일괄 복구 여부를 따로 결정(데이터 변경이라 승인 필요).

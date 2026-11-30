-- ===========================================================================
-- 연못 마이홈 07 — 첫 입장 쓰레기 치우기 튜토리얼 (경량: 컬럼 1개 + RPC 1개)
--   · private.myhome_rooms.tutorial_done boolean (기본 false)
--   · myhome_complete_tutorial(p_token): 본인 방의 tutorial_done 을 true 로 (멱등, 한 번만 바뀜)
--   · myhome_view_room 은 바꾸지 않는다: room 을 to_jsonb(r) 로 돌려주므로 새 컬럼이 자동으로 실린다.
--   · 포인트 차감·쓰레기 테이블은 이번 범위가 아니다(오픈 후 별도).
--   · 멱등: if not exists / create or replace. SQL Editor 에서 그대로 실행.
--   · 의존: migration-myhome-01(myhome_rooms), 02(current_member), 06(view_room 의 room 계약)
-- ===========================================================================

alter table private.myhome_rooms add column if not exists tutorial_done boolean not null default false;

create or replace function public.myhome_complete_tutorial(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor; v_done boolean;
begin
  v_actor := private.current_member(p_token);
  insert into private.myhome_rooms(member_id) values (v_actor.member_id) on conflict do nothing;
  update private.myhome_rooms set tutorial_done = true, updated_at = now()
   where member_id = v_actor.member_id and not tutorial_done;
  select tutorial_done into v_done from private.myhome_rooms where member_id = v_actor.member_id;
  return jsonb_build_object('ok', true, 'tutorial_done', v_done);
end $$;

revoke all on function public.myhome_complete_tutorial(text) from public;
grant execute on function public.myhome_complete_tutorial(text) to anon, authenticated;

-- ===========================================================================
-- 마이홈 업데이트 9: 방문 목록에 비공개 여부 추가 (읽기 전용)
--   · 08(migration-myhome-08-visitlist.sql) 이후에 실행
--   · myhome_visit_list 결과에 is_public 추가 — 목록에서 빼지 않고 프런트가 🔒 표시
--   · 입장 규칙은 그대로(비공개 방은 myhome_view_room 이 null → 기존 안내)
--   · p_token → private.current_member(session_actor), 실패 시 28000 예외
--   · search_path = '' + 전체 이름 명시, 멱등: create or replace
-- ===========================================================================

create or replace function public.myhome_visit_list(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  return (
    select coalesce(
      jsonb_agg(to_jsonb(t) order by t.last_visit_at desc nulls last, t.nickname),
      '[]'::jsonb)
    from (
      select pm.id as member_id,
             pm.nickname,
             r.is_public,
             (select max(v.visited_at)
                from private.visit_logs v
               where v.room_user_id = v_actor.member_id
                 and v.visitor_id = pm.id) as last_visit_at
      from private.myhome_rooms r
      join public.public_members pm on pm.id = r.member_id
      where r.member_id <> v_actor.member_id
    ) t
  );
end $$;

-- 권한 (migration-myhome-02 패턴: 전체 서명으로 revoke/grant)
revoke all on function public.myhome_visit_list(text) from public;
grant execute on function public.myhome_visit_list(text) to anon, authenticated;

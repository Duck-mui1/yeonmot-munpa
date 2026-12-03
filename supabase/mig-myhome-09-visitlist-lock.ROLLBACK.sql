-- ===========================================================================
-- 마이홈 업데이트 8: 문파원 방문 목록 (읽기 전용)
--   · 01~07 이후에 실행
--   · myhome_rooms 행이 있는 활성 문파원 전체(본인 제외) + 그 사람이 마지막으로
--     "내 방"에 방문한 시각(last_visit_at, 없으면 null)
--   · 정렬: 최근에 내 방에 온 사람 먼저(last_visit_at 내림차순), 나머지는 닉네임순
--   · 비공개 방도 목록에는 나옵니다. 입장은 기존 myhome_view_room 규칙 그대로라
--     비공개 방은 화면에서 '지금은 놀러 갈 수 없는 방이에요' 안내로 처리돼요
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

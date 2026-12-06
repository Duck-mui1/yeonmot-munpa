-- mig-members-hide-2026-12-06.sql
-- 문파원 명단을 로그인 뒤로 숨깁니다 (12/6 혜민 님 결정, 뮤즈 전달).
--
-- 전: public.public_members 뷰를 anon/authenticated 가 REST 로 직접 SELECT 가능
--     → 로그인 없이도 anon 키만으로 활성 문파원 명단(id·닉네임·역할·등급·가입일·최근접속·아바타) 열람 가능
-- 후: 뷰의 anon/authenticated SELECT 회수, 회원 세션 토큰을 확인하는 RPC(list_members_public)로만 읽음
--
-- 영향:
--   · 앱의 명단 읽기는 js/db.js listMembers 가 이 RPC 를 부르는 v240 부터 동작 (먼저 이 SQL 적용 → 그 뒤 배포)
--   · 서버 함수들(security definer)이 뷰를 조인하는 것은 소유자 권한이라 영향 없음
--   · 공지·일정 등 다른 공개 테이블 읽기는 그대로
-- 롤백: supabase/mig-members-hide-2026-12-06.ROLLBACK.sql

create or replace function public.list_members_public(p_token text)
returns setof public.public_members
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  a private.session_actor := private.current_member(p_token);
begin
  return query
    select pm.*
      from public.public_members pm
     order by pm.joined_at asc;
end;
$fn$;

comment on function public.list_members_public(text) is '문파원 명단(활성·AI관리자 제외) — 로그인한 문파원만. public_members 뷰의 anon 직접 읽기를 닫으면서 대체로 만듦 (12/6 혜민 님 결정)';

revoke all on function public.list_members_public(text) from public;
grant execute on function public.list_members_public(text) to anon, authenticated;

revoke SELECT on public.public_members from anon;
revoke SELECT on public.public_members from authenticated;

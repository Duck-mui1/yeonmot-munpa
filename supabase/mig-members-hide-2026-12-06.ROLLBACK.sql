-- mig-members-hide-2026-12-06.ROLLBACK.sql
-- 되돌리기: 뷰의 anon/authenticated SELECT 복구 + RPC 삭제
grant SELECT on public.public_members to anon, authenticated;
drop function if exists public.list_members_public(text);

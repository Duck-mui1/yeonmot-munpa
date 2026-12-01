-- 함수 2개만 제거(이름 변경으로 바뀐 데이터는 되돌리지 않음).
-- 이미 바꾼 이름을 되돌리려면 제거 전에 admin_rename_member 로 옛 이름을 다시 넣거나,
-- private.admin_audit 의 action='member.rename' 행(detail.old/new)을 보고 members·hall_of_fame_entries·member_absences 를 회원 id 기준으로 수동 복원.
begin;
drop function if exists public.admin_rename_member(text, uuid, text);
drop function if exists public.admin_list_renames(text, integer);
commit;

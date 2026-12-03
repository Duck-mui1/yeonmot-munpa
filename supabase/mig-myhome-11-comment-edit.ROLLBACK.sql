-- 롤백: 일촌평 수정/삭제 RPC 2개 제거 (12/2 21:4x 적용 전 상태: 두 함수 없음, 테이블 변경 없음)
drop function if exists public.myhome_update_comment(text, bigint, text);
drop function if exists public.myhome_delete_comment(text, bigint);

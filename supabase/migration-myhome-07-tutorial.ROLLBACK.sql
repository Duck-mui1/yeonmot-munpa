-- 마이홈 07 롤백 — 튜토리얼 RPC 제거. 컬럼은 additive 라 남겨 둔다(값 보존, 구 코드는 무시).
-- 주의: 웹(v103)을 먼저 이전 커밋으로 되돌리지 않고 이 롤백만 하면, 튜토리얼 완료 저장이 실패한다.
--       (화면은 오류를 안내하고 다시 시도 버튼을 보여 준다.)
drop function if exists public.myhome_complete_tutorial(text);
-- 선택: 컬럼까지 제거(완료 기록이 사라져 모든 사용자가 튜토리얼을 다시 본다)
-- alter table private.myhome_rooms drop column if exists tutorial_done;

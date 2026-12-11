-- mig-pinball-29 ROLLBACK — 실험 기간 무제한 볼 되돌리기 (2026-12-11)
-- 이 파일은 mig-pinball-29-unlimited-2026-12-11.sql 을 되돌린다.
--
-- 되돌리는 방법은 두 단계다.
--   A) 스위치만 끄기 (권장 · 앱은 그대로 두고 규칙만 원래대로)
--      -> 아래 1번만 실행. 무제한 명단의 active 를 false 로 바꾸면
--         pinball_capacity_ok / ball_buy / entry_add / my_balls 가 모두 원래 규칙으로 돌아간다.
--   B) 코드까지 지우기 (앱에서 무제한 UI 를 함께 내릴 때만)
--      -> 2번까지 실행. 이때는 js/pinball.js 의 무제한 UI 도 함께 되돌려야 한다.
--         (앱이 public.pinball_unlimited_list / _set 을 부르므로, 앱보다 먼저 지우면 볼 화면이 비어 보인다.)

-- 1) 스위치 끄기 — 지정한 문파원만 다시 원래 규칙(개수 제한·포인트 차감)으로
update private.pinball_unlimited set active = false, updated_at = now();
-- 특정 문파원만 끄려면:
--   update private.pinball_unlimited set active = false, updated_at = now()
--    where member_id = 'f3cf642a-4457-4d9b-8bbd-fbc93efc2e7b';   -- 준형님(Duck)
--   update private.pinball_unlimited set active = false, updated_at = now()
--    where member_id = '285afb9b-1a3b-4a3e-ae6b-6f06d1db9f28';   -- 잎새별

-- 2) 코드·명단까지 지우기 (B 단계에서만 · 앱을 먼저 되돌린 뒤에 실행)
-- drop function if exists public.pinball_unlimited_set(text, uuid, boolean);
-- drop function if exists public.pinball_unlimited_list(text);
-- drop function if exists private.pinball_unlimited_on(uuid);
-- drop table if exists private.pinball_unlimited;
--
-- 3) 함수 본문까지 원래(무제한 도입 전)로 되돌리려면
--    git show <mig-pinball-28 이전 커밋>:supabase/<그 파일> 의 정의로
--    private.pinball_capacity_ok / public.pinball_ball_buy /
--    public.pinball_entry_add / public.pinball_my_balls 를 다시 create or replace 한다.
--    (무제한 도입 전 정의는 git 이력에 그대로 남아 있다.)

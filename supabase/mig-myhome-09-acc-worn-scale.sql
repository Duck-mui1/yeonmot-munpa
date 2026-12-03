-- ============================================================================
-- 연못 마이홈 09 — 착용한 잡화(머리 장식·손 소품)도 크기 4단계 (12/2 혜민 님 요청)
--
--   요청: "그것(그랑죠·볼끼 같은 착용 잡화)도 크기 조절 가능하게 해 놓을 수 있어?"
--   진단: 라이브 myhome_set_item_scale 은 ① 방에 놓인 아이템 ② 착용 중인 '아바타'만 크기를 받습니다.
--         그래서 볼끼·그랑죠를 착용한 채로는 서버가 '배치 또는 착용 중인 아이템이 아니에요'로 거부합니다.
--   이 파일이 바꾸는 것: 조건 한 줄만 넓혀 착용 중인 acc_head·acc_hand 도 크기를 받게 합니다.
--     (전) or (u.equipped_slot = 'avatar' and s.category = 'avatar')
--     (후) or (u.equipped_slot in ('avatar','acc_head','acc_hand') and s.category = u.equipped_slot)
--
--   그대로 두는 것
--     · 배치 허용 카테고리(furniture·tree·avatar·pet·acc_head·acc_hand·wings) — migration-myhome-08 그대로
--     · myhome_place_item / myhome_equip / myhome_unequip / myhome_move_item — 손대지 않음
--     · 코스튬(costume)은 전신 그림이라 착용 크기 없음(화면에도 버튼 없음)
--     · 크기 저장값 4단계('아주 작게','작게','보통','크게')와 제약 — 손대지 않음
--   데이터 변경 없음: 기존 저장값은 그대로 통과합니다. 멱등(create or replace)이라 두 번 실행해도 같습니다.
--
--   실행 순서: 이 SQL 먼저 → SQL Editor에서 아래 '적용 확인' 두 값 확인 → 그 다음 프런트(myhome.js·style.css) 배포 + sw.js +1.
-- ============================================================================
begin;

CREATE OR REPLACE FUNCTION public.myhome_set_item_scale(p_token text, p_item text, p_scale text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if p_scale is null or p_scale not in ('아주 작게','작게','보통','크게') then
    raise exception '크기는 아주 작게/작게/보통/크게 중 하나예요.' using errcode = 'P0001';
  end if;
  update private.user_items u set scale = p_scale
    from public.shop_items s
   where s.id = u.item_id
     and u.member_id = v_actor.member_id and u.item_id = p_item
     and ((u.placed and s.category in ('furniture','tree','avatar','pet','acc_head','acc_hand','wings'))
          or (u.equipped_slot in ('avatar','acc_head','acc_hand') and s.category = u.equipped_slot));
  if not found then raise exception '배치 또는 착용 중인 아이템이 아니에요.' using errcode = 'P0001'; end if;
  return jsonb_build_object('ok', true);
end $function$;

commit;

-- ── 적용 확인 (SQL Editor에서 따로 실행해 눈으로 확인) ─────────────────────────
-- 1) 함수가 착용 잡화를 허용하는지 — allows_worn_acc 가 true, old_avatar_only 가 false 여야 함
--    select proname,
--           prosrc like '%(''avatar'',''acc_head'',''acc_hand'')%' as allows_worn_acc,
--           prosrc like '%equipped_slot = ''avatar'' and%'          as old_avatar_only
--      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--     where n.nspname = 'public' and proname = 'myhome_set_item_scale';
--
-- 2) 지금 착용 중인 잡화와 저장된 크기 (혜민 님 계정 확인용, 읽기 전용)
--    select u.item_id, s.category, u.scale
--      from private.user_items u join public.shop_items s on s.id = u.item_id
--     where s.category in ('acc_head','acc_hand') and u.equipped_slot is not null
--     order by u.item_id;
--
-- 3) 배치된 잡화는 migration-myhome-08 이후에도 그대로 크기를 받아야 함(회귀 확인)
--    select u.item_id, u.scale, u.x, u.y
--      from private.user_items u join public.shop_items s on s.id = u.item_id
--     where s.category in ('acc_head','acc_hand') and u.placed
--     order by u.item_id;

-- ── 되돌리기(rollback) ───────────────────────────────────────────────────────
-- migration-myhome-08-acc-place.sql 안의 myhome_set_item_scale 전문을 그대로 다시 실행하면
-- 이 파일 이전 상태(착용 크기는 아바타만)로 돌아갑니다. 이미 저장된 크기 값과 배치 상태는 그대로 남습니다.

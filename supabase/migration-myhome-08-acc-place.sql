-- ============================================================================
-- 연못 마이홈 08 — 잡화 '착용 + 배치' 둘 다 (12/2 혜민 님 최종 확정)
--
--   확정 내용: 잡화(acc_head·acc_hand)·날개(wings)를
--     ① 아바타에 **착용**(머리·손 소품은 화면에서 크기·위치 보정) +
--     ② 방에 **배치**(여러 개 동시 배치 · 자유 드래그 · 크기 4단계)
--     둘 다 할 수 있게 합니다. 착용 슬롯당 1개라는 기존 규칙은 그대로입니다.
--
--   배경(12/2 진단): 라이브 myhome_place_item / myhome_set_item_scale 이 허용하는 카테고리가
--     furniture·tree·avatar·pet 뿐이라 acc_head·acc_hand 는 배치 자체가 거부됐습니다.
--     (그래서 잡화를 사서 방에 놓아도 드래그가 안 되고, 여러 개를 놓을 수 없고, 크기 조절도 없었습니다.)
--
--   이 파일이 하는 일
--     (1) myhome_place_item     : 허용 카테고리에 acc_head·acc_hand·wings 추가
--     (2) myhome_set_item_scale : 방에 놓인 잡화·날개도 크기 4단계 허용 (착용 중 크기는 아바타만)
--     (3) (선택·주석) 날개 7종을 실제로 판매할 때만 shop_items 카테고리 제약에 'wings' 추가
--
--   ※ 착용 유지안이므로 **착용 중인 잡화를 일괄 해제하는 update 는 넣지 않았습니다.**
--     기존에 착용 중이던 잡화는 그대로 착용 상태로 남고, 보관함 카드에서 '착용하기/배치하기'를
--     둘 다 고를 수 있습니다. (배치를 누르면 프런트가 먼저 착용을 풀고 놓습니다 — 서버 상호배타 회피)
--
--   손대지 않는 것: myhome_move_item·myhome_unplace_item (카테고리 무관, placed=true 행이면 그대로 동작),
--     myhome_equip/unequip (착용 유지이므로 그대로).
--   여러 개 배치: private.user_items 는 행마다 placed/x/y/scale 을 가지므로 별도 제약이 없습니다.
--     (unique(member_id,item_id) 는 '같은 상품 1개'만 막고, 서로 다른 잡화 여러 개는 그대로 놓입니다.)
--
--   멱등: create or replace. Supabase SQL Editor에서 이 파일을 그대로 실행하세요.
--   ※ 실행 순서: 이 SQL 먼저 → 그 다음 js/myhome.js + css/style.css + sw.js 캐시 버전(v134→v135) 배포.
--      (프런트를 먼저 올리면 배치 API 가 '배치할 수 있는 보유 아이템이 아니에요'로 거부됩니다)
-- ============================================================================
begin;

-- (1) 배치하기: 잡화·날개도 방 오브젝트로 배치 허용
CREATE OR REPLACE FUNCTION public.myhome_place_item(p_token text, p_item text, p_x integer, p_y integer, p_z integer DEFAULT 0, p_scale text DEFAULT '보통'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_actor private.session_actor;
begin
  v_actor := private.current_member(p_token);
  if p_x is null or p_y is null then
    raise exception '좌표가 비어 있어요.' using errcode = 'P0001';
  end if;
  if p_scale is null or p_scale not in ('아주 작게','작게','보통','크게') then
    raise exception '크기는 아주 작게/작게/보통/크게 중 하나예요.' using errcode = 'P0001';
  end if;
  if exists (select 1 from private.user_items u
             where u.member_id = v_actor.member_id and u.item_id = p_item
               and u.equipped_slot is not null) then
    raise exception '착용 중인 아이템은 착용을 풀고 배치해 주세요.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from private.user_items u
                 join public.shop_items s on s.id = u.item_id
                 where u.member_id = v_actor.member_id and u.item_id = p_item
                   and s.category in ('furniture','tree','avatar','pet','acc_head','acc_hand','wings')) then
      raise exception '배치할 수 있는 보유 아이템이 아니에요.' using errcode = 'P0001';
  end if;
  update private.user_items
     set placed = true, x = greatest(0, least(1000, p_x)), y = greatest(0, least(1000, p_y)),
         z = greatest(0, least(999, coalesce(p_z, 0))), scale = p_scale
   where member_id = v_actor.member_id and item_id = p_item;
  return jsonb_build_object('ok', true);
end $function$;

-- (2) 크기 바꾸기: 방에 놓인 잡화·날개도 4단계 크기 허용
--     (착용 중 크기는 아바타만 — 화면도 아바타에만 착용 크기 버튼을 냅니다)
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
          or (u.equipped_slot = 'avatar' and s.category = 'avatar'));
  if not found then raise exception '배치 또는 착용 중인 아이템이 아니에요.' using errcode = 'P0001'; end if;
  return jsonb_build_object('ok', true);
end $function$;

-- (3) (선택) 날개 7종을 실제로 판매할 때만 — shop_items 카테고리 제약에 'wings' 추가
--     실행 전 확인: select conname, pg_get_constraintdef(oid) from pg_constraint
--                    where conrelid='public.shop_items'::regclass and contype='c';
-- alter table public.shop_items drop constraint if exists shop_items_category_check;
-- alter table public.shop_items add constraint shop_items_category_check
--   check (category in ('room','furniture','tree','avatar','costume','acc_head','acc_hand','pet','wings','set'));

commit;

-- ── 적용 확인 (SQL Editor에서 따로 실행해 눈으로 확인) ─────────────────────────
-- 1) 두 함수가 잡화를 허용하는지 (allows_acc 가 둘 다 true 여야 함):
--    select proname, prosrc like '%''acc_head'',''acc_hand'',''wings''%' as allows_acc
--      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--     where n.nspname = 'public' and proname in ('myhome_place_item','myhome_set_item_scale');
-- 2) 배치된 잡화 행(여러 개 가능) 확인:
--    select u.member_id, u.item_id, u.x, u.y, u.scale
--      from private.user_items u join public.shop_items s on s.id = u.item_id
--     where s.category in ('acc_head','acc_hand') and u.placed;
-- 3) 착용 중 잡화는 그대로 남아 있어야 정상(일괄 해제하지 않음):
--    select count(*) from private.user_items u join public.shop_items s on s.id = u.item_id
--     where s.category in ('acc_head','acc_hand') and u.equipped_slot is not null;

-- ── 되돌리기(rollback) ───────────────────────────────────────────────────────
-- mig-avatar-xs.sql 의 두 함수 본문을 그대로 다시 실행하면 08 이전 상태로 돌아갑니다
--   (허용 목록이 furniture·tree·avatar·pet 으로 줄어 잡화 배치는 다시 거부되지만,
--    이미 놓인 잡화 행과 착용 상태는 그대로 남습니다).

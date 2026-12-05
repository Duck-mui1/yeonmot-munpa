-- ===========================================================================
-- 드라이런: 마이홈 업데이트 18 (크리스마스 세트 자동 배치) — 실반영 없이 확인만
--   · Supabase SQL Editor에 이 파일 전체를 붙여넣고 실행하면 됨
--   · begin … rollback 사이라 어떤 데이터도 바뀌지 않음
--   · 순서: ① 함수 교체(트랜잭션 안) → ② 올라갔는지 확인 → ③ 가짜 토큰 호출(로그인 예외가 정상)
--           → ④ 읽기 전용 시뮬레이션(어느 회원이 사면 뭐가 놓일지) → ⑤ rollback
-- ===========================================================================

begin;

-- ① 18 함수 교체 (migration-myhome-18-xmas-set-autoplace.sql 본문을 여기에 그대로 붙여넣기)
--     ※ SQL Editor는 \i 를 못 쓰므로 파일 본문을 직접 붙여넣어야 합니다.

-- ② 함수가 올라갔는지 확인: auto_placed 가 본문에 보여야 함
select proname, pg_get_function_arguments(oid) as args
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and proname = 'myhome_purchase_set';

select position('auto_placed' in pg_get_functiondef(p.oid)) > 0 as has_auto_placed
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and proname = 'myhome_purchase_set';

-- ③ 가짜 토큰 호출: '로그인' 계열 예외가 나오면 함수가 정상 동작하는 것 (구매는 절대 안 됨)
--    실행 시 에러가 나는 게 정상입니다. 에러 메시지만 확인하세요.
select public.myhome_purchase_set('dry-run-invalid-token', 'set_xmas_2026');

-- ④ 읽기 전용 시뮬레이션: MEMBER_ID 를 실제 회원 id로 바꾸면, 그 회원이 set_xmas_2026 을 사면
--    어느 구성품이 새로 들어오고(skip 제외) 어떤 좌표로 놓일지, 배경이 바뀔지 미리 보여줌
with m as (select 'MEMBER_ID'::uuid as id),
     new_items as (
       select si.item_id
         from public.shop_set_items si
        where si.set_id = 'set_xmas_2026'
          and not exists (select 1 from private.user_items u
                          where u.member_id = (select id from m) and u.item_id = si.item_id)
     ),
     coords(item_id, x, y, z, scale) as (values
       ('furn_xmas_tree',     880, 250, 0, '보통'),
       ('furn_xmas_firewood', 260, 770, 1, '작게'),
       ('furn_xmas_sofa',     690, 680, 2, '크게'),
       ('furn_xmas_armchair', 110, 830, 3, '보통'),
       ('furn_xmas_teatable', 450, 860, 4, '보통'),
       ('furn_xmas_giftbox',  920, 900, 5, '작게'))
select n.item_id as 새로_들어옴,
       c.x, c.y, c.z, c.scale,
       case when n.item_id = 'bg_xmas_2026' then '배경 자동 변경'
            when c.item_id is not null then '가구 자동 배치'
            else '배치 없음(보관함만)' end as 처리
  from new_items n left join coords c on c.item_id = n.item_id
 order by 처리, c.z;

-- ⑤ 전부 확인했으면 롤백 (이 스크립트는 여기서 끝 — 실반영 없음)
rollback;

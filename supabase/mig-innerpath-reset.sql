-- ============================================================================
--  🧘 내면의 길 — 시작 전 초기화 스크립트 (준형님 12/27 "시작하면 전체 초기화한 다음에 시작")
--
--  ⚠️ 이 파일은 만들어만 두고 아직 실행하지 않았습니다.
--     실행 전에 부모(메인)에게 무엇을 몇 건 지우는지 목록을 보내고 승인을 받습니다.
--
--  지금 DB 상태(2026-12-24 12:28 기준)
--    · private.inner_path_states            3행  (AI오리2·로즈0·Duck — 진행 상태·보유 재화·랭킹)
--    · private.point_ledger(inner_path_buy) 2행  (AI오리2 시험 구매 -1P·-10P)
--    · private.attendance 전체             399행 (오늘 8행)
--    · private.point_ledger(attendance 계열) 356행 (오늘 9행)
--    · private.point_ledger 전체          1,582행
--
--  A부(내면의 길만) — 바로 실행해도 다른 기능에 영향 없음
--  B부(시험 계정 흔적) — A에 포함되지만 포인트 잔액 원상복구 포함
--  C부(출석 장부 전체) — ⚠️ 문파원 전체의 출석·연속일 기록이 사라짐. 준형님 확인 필요. 기본은 주석 처리.
-- ============================================================================

-- ── 0) 실행 전 확인용 (지울 대상을 세어 봅니다) ─────────────────────────────
-- select 'inner_path_states' t, count(*) n from private.inner_path_states
-- union all select 'ledger_inner_path_buy', count(*) from private.point_ledger where reason = 'inner_path_buy'
-- union all select 'attendance_all', count(*) from private.attendance
-- union all select 'ledger_attendance_all', count(*) from private.point_ledger where reason in ('attendance','attendance_streak');

begin;

-- ── B-1) 시험 계정 포인트 원상복구 (장부를 지우기 전에 먼저 계산해야 값이 맞습니다) ──
-- AI오리2: 시험 전 500P → 구매 -11P, 출석 +500P → 지금 989P. 오늘 장부 합계(+489)를 빼서 500P로 되돌립니다.
update private.members m
   set point_balance = m.point_balance
     - coalesce((select sum(l.delta) from private.point_ledger l
                  where l.member_id = m.id
                    and l.created_at >= '2026-12-24T00:00:00+09'
                    and l.reason in ('inner_path_buy','attendance','attendance_streak')), 0)
 where m.nickname in ('AI오리2','로즈0','Duck');

-- ── A) 내면의 길 데이터 전부 지우기 ────────────────────────────────────────
-- 진행 상태·보유 재화·랭킹이 모두 이 표 하나에 들어 있습니다.
delete from private.inner_path_states;

-- 내면의 길 재화 구매 장부
delete from private.point_ledger where reason = 'inner_path_buy';

-- ── B-2) 시험 계정의 오늘 장부·출석 기록 정리 ───────────────────────────────
delete from private.point_ledger l
 using private.members m
 where m.id = l.member_id
   and m.nickname in ('AI오리2','로즈0','Duck')
   and l.created_at >= '2026-12-24T00:00:00+09'
   and l.reason in ('inner_path_buy','attendance','attendance_streak');

-- 오늘 출석한 흔적만 지웁니다(이 계정들의 지난 출석 기록은 건드리지 않습니다).
delete from private.attendance a
 using private.members m
 where m.id = a.member_id
   and m.nickname in ('AI오리2','로즈0','Duck')
   and a.day = date '2026-12-24';

-- 설정은 남기고 문파원 공개 스위치는 닫힌 상태로 되돌립니다(여는 시점은 준형님이 정함).
update private.inner_path_settings set admin_only = true where id = 1;

-- ── C) ⚠️ 출석 장부 전체 초기화 — 준형님 확인 전에는 실행하지 않습니다 ────────
-- 문파원 전체의 출석 기록과 연속 출석이 사라지고, 그로 받은 포인트도 함께 정리됩니다.
-- "전체 초기화"가 출석까지 포함인지 확인받은 뒤에만 아래 두 줄의 주석을 풀어 실행합니다.
-- delete from private.point_ledger where reason in ('attendance','attendance_streak');
-- delete from private.attendance;

-- ── 결과 확인 ──────────────────────────────────────────────────────────────
-- select 'inner_path_states' t, count(*) n from private.inner_path_states
-- union all select 'ledger_inner_path_buy', count(*) from private.point_ledger where reason = 'inner_path_buy'
-- union all select 'attendance_all', count(*) from private.attendance;

commit;

-- 되돌리기: 이 스크립트는 지우는 일이라 되돌릴 수 없습니다.
--            실행 전에 pg_dump로 private.inner_path_states·private.attendance·private.point_ledger를 백업해 둡니다.

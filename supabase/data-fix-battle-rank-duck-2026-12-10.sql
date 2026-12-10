-- 2026-12-10 · 순위표 복구 (준형 님 16:43 지시)
-- 16:42:27 Duck 의 로즈0 도전 승리 처리에서, 1번 자리(204턴)에 있던 Duck 행이 3번 자리로 내려가며
-- 기록이 그 판의 113턴으로 덮어써졌다. 아래 자리 도전은 자리가 바뀌지 않는 규칙으로 고치고(v353),
-- 그 전에 잘못 바뀐 순위표를 이전 상태로 되돌린다.
--   before : 1 푸딩꽃 99 / 2 잎새별 96 / 3 Duck 113 / 4 로즈0 89 / 5 모기채 54 / 6 안방마님 36 / 7 메가뮤츠 12
--   after  : 1 Duck 204 / 2 푸딩꽃 99 / 3 잎새별 96 / 4 로즈0 89 / 5 모기채 54 / 6 안방마님 36 / 7 메가뮤츠 12
-- Duck 행은 이번 주 최고 기록인 battle_runs 89(204턴, 12/9 03:06 종료)를 다시 가리킨다.
-- battle_runs 303(113턴, 로즈0 상대 승리)은 그대로 이력으로 남는다.
-- 자리 번호 unique 제약 때문에 delete → insert 로 다시 세운다.
begin;
create temp table _br_fix on commit drop as
select b.week_start,
       b.member_id,
       case when m.nickname = 'Duck' then r.id            else b.run_id        end as run_id,
       case when m.nickname = 'Duck' then r.survive_turns else b.survive_turns end as survive_turns,
       case when m.nickname = 'Duck' then r.ended_at      else b.recorded_at   end as recorded_at,
       v.slot
  from private.battle_rank b
  join private.members m on m.id = b.member_id
  left join private.battle_runs r on r.id = 89
  join (values ('Duck',1),('푸딩꽃',2),('잎새별',3),('로즈0',4),('모기채',5),('안방마님',6),('메가뮤츠',7)) as v(nickname, slot)
    on v.nickname = m.nickname
 where b.week_start = '2026-12-07';

delete from private.battle_rank where week_start = '2026-12-07';

insert into private.battle_rank (week_start, member_id, run_id, survive_turns, recorded_at, slot)
select week_start, member_id, run_id, survive_turns, recorded_at, slot from _br_fix;
commit;

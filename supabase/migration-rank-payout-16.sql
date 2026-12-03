-- migration-rank-payout-16.sql (DRAFT, 스타크) 적용은 준형 피어, 롤백(migration-rank-payout-16-rollback.sql) 먼저 준비.
-- 미니게임 주간 랭킹 포인트 지급. 규칙(11/30 확정, 부모 에이전트 12/3 9:53 전달):
--   게임별 주간 1~5위 = 1,000 / 900 / 800 / 700 / 600P
--   집계: 월요일 00:00 ~ 일요일 24:00 (KST) 기록. 지급: 월요일 04:00 KST. 첫 지급: 2026-12-07(월) 04:00 = 11/30~12/6 주.
-- 순위/동점: 새로 계산하지 않고, 월요일 00:00 마감(private.weekly_close_and_reset)이 명예의 전당에 저장한 TOP5를 그대로 쓴다
--   (점수 높은 순, 같으면 먼저 달성한 순, 활성 회원만, 점수 0 제외). 그래서 문구/화면의 순위와 지급 순위가 항상 같다.
-- 총량: 게임 4개 x 5명 x (1000+900+800+700+600=4,000P)/게임 = 주당 최대 16,000P. (그 주 기록이 없는 게임/순위는 지급 없음)
-- 중복 지급 방지: private.rank_payouts 에 unique(week_id, game, rank_no). 함수가 같은 주에 몇 번 불려도(04:00, 04:10, 04:30 cron, 수동 재실행) 이미 지급한 칸은 건너뛰고,
--   advisory lock 으로 동시 실행도 막는다. 지급 + 잔액 + 장부는 한 트랜잭션.
-- 대상 주: 방금 끝난 주(지급일 기준 직전 월~일)이며 basis='weekly' 이고 period_start >= 2026-11-30 인 주만. 11월 5주차(누적 첫 기록)와 과거 주는 지급하지 않는다.
-- 지급 시각 창: 월요일 04:00~06:00 KST 밖에서 cron 으로 불리면 아무것도 안 하고 건너뜀. 수동은 p_force => true (p_week_key 지정 필수).
-- 마감이 아직 안 됐으면(해당 주 명예의 전당 기록 없음) 지급하지 않고 'not_closed' 로 돌려준다(04:10/04:30 재시도가 다시 시도).
-- 비활성(정지/강퇴) 회원은 건너뛰고 skipped 로 기록하지 않는다(지급 안 함, 요약에 건수만).
-- 주의: private.members.point_balance / point_ledger(member_id, delta, reason, ref) 는 migration-myhome-01 기준, hall_of_fame_* 와 weekly_close_and_reset 은 repo 본문 기준.
--       라이브 본문과 컬럼이 같은지 비교 후 적용. 장부 reason = 'game_rank', ref = '<week_key>:<game>:<rank>'.

create table if not exists private.rank_payouts (
  id         bigint generated always as identity primary key,
  week_id    uuid not null references private.hall_of_fame_weeks(id),
  week_key   text not null,
  game       text not null check (game in ('gyeongdan','sinsupang','sinsumoa','survival')),
  rank_no    int  not null check (rank_no between 1 and 5),
  member_id  uuid not null references private.members(id),
  amount     int  not null check (amount > 0),
  paid_at    timestamptz not null default now(),
  unique (week_id, game, rank_no)
);
alter table private.rank_payouts enable row level security;
revoke all on table private.rank_payouts from public, anon, authenticated;

create or replace function private.rank_prize(p_rank int) returns int language sql immutable set search_path = '' as
$$ select case p_rank when 1 then 1000 when 2 then 900 when 3 then 800 when 4 then 700 when 5 then 600 else 0 end $$;

-- 미리보기(지급 안 함): 어느 주를 누구에게 얼마 줄지
create or replace function private.weekly_rank_payout_preview(p_week_key text)
returns table(game text, rank_no int, member_id uuid, nickname text, score int, amount int, already_paid boolean, active boolean)
language sql stable security definer set search_path = '' as $$
  select e.game, e.rank_no, e.member_id, e.nickname, e.score, private.rank_prize(e.rank_no),
         exists (select 1 from private.rank_payouts p where p.week_id = e.week_id and p.game = e.game and p.rank_no = e.rank_no),
         coalesce((select m.status = 'active' from private.members m where m.id = e.member_id), false)
    from private.hall_of_fame_entries e join private.hall_of_fame_weeks w on w.id = e.week_id
   where w.week_key = p_week_key order by e.game, e.rank_no $$;

create or replace function private.weekly_rank_payout(p_now timestamptz default now(), p_week_key text default null, p_force boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  v_mon date; v_mon_ts timestamptz; v_key text; v_w private.hall_of_fame_weeks; r record; v_pid bigint; n_paid int := 0; n_skip_inactive int := 0; v_total int := 0;
begin
  v_mon := (date_trunc('week', p_now at time zone 'Asia/Seoul'))::date;
  v_mon_ts := (v_mon::text || ' 00:00:00+09')::timestamptz;
  if p_force then
    if p_week_key is null then raise exception '수동 실행은 주차 키(wk-YYYYMMDD)를 지정해야 해요.'; end if;
    v_key := p_week_key;
  else
    if p_now < v_mon_ts + interval '4 hours' or p_now > v_mon_ts + interval '6 hours' then
      return jsonb_build_object('skipped', true, 'reason', 'outside_window');
    end if;
    v_key := 'wk-' || to_char(v_mon - 7, 'YYYYMMDD');
  end if;
  select * into v_w from private.hall_of_fame_weeks where week_key = v_key;
  if not found then return jsonb_build_object('skipped', true, 'reason', 'not_closed', 'week_key', v_key); end if;
  if v_w.basis <> 'weekly' or v_w.period_start is null or v_w.period_start < date '2026-11-30' then
    return jsonb_build_object('skipped', true, 'reason', 'not_eligible_week', 'week_key', v_key);
  end if;
  perform pg_advisory_xact_lock(hashtext('weekly_rank_payout'), hashtext(v_key));
  for r in select e.game, e.rank_no, e.member_id from private.hall_of_fame_entries e where e.week_id = v_w.id order by e.game, e.rank_no loop
    if r.member_id is null or not exists (select 1 from private.members m where m.id = r.member_id and m.status = 'active') then
      n_skip_inactive := n_skip_inactive + 1; continue;
    end if;
    insert into private.rank_payouts(week_id, week_key, game, rank_no, member_id, amount)
      values (v_w.id, v_key, r.game, r.rank_no, r.member_id, private.rank_prize(r.rank_no))
      on conflict (week_id, game, rank_no) do nothing returning id into v_pid;
    if v_pid is null then continue; end if;      -- 이미 지급한 칸
    update private.members set point_balance = point_balance + private.rank_prize(r.rank_no) where id = r.member_id;
    insert into private.point_ledger(member_id, delta, reason, ref) values (r.member_id, private.rank_prize(r.rank_no), 'game_rank', v_key || ':' || r.game || ':' || r.rank_no);
    n_paid := n_paid + 1; v_total := v_total + private.rank_prize(r.rank_no); v_pid := null;
  end loop;
  return jsonb_build_object('week_key', v_key, 'paid', n_paid, 'total_points', v_total, 'skipped_inactive', n_skip_inactive);
end $fn$;
revoke all on function private.weekly_rank_payout(timestamptz, text, boolean), private.weekly_rank_payout_preview(text), private.rank_prize(int) from public, anon, authenticated;

-- 예약: UTC 일요일 19:00 = 월요일 04:00 KST (+10분, +30분 재시도: 이미 지급한 칸은 건너뜀)
create extension if not exists pg_cron;
select cron.schedule('weekly-rank-payout', '0 19 * * 0', $$select private.weekly_rank_payout()$$);
select cron.schedule('weekly-rank-payout-retry1', '10 19 * * 0', $$select private.weekly_rank_payout()$$);
select cron.schedule('weekly-rank-payout-retry2', '30 19 * * 0', $$select private.weekly_rank_payout()$$);

-- 적용 직후 확인(지급 안 함): select * from private.weekly_rank_payout_preview('wk-20261130');   -- 12/7 00:00 마감 뒤에야 행이 생김
-- 12/7 04:00 이후 확인: select * from private.rank_payouts where week_key = 'wk-20261130';
--   select game, count(*), sum(amount) from private.rank_payouts where week_key='wk-20261130' group by 1;

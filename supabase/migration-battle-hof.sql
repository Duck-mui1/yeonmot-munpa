-- 배틀(연못배틀보글) 주간 기록 명예의전당 보관 (12/9 준형 님: "지난 기록은 명예의전당에만 등록", "명예의전당을 만들어줘야지")
-- 매주 월요일 00:00(KST)에 방금 끝난 주(월~일)의 배틀 TOP5를 점수게임과 같은 주차(wk-YYYYMMDD)에 보관.
-- rank_no=생존 턴 순위(동률 시 먼저 기록한 쪽이 위, 로비와 같음), score=생존 턴,
-- extra=방어승*1000+방어패 (기존 형식 한 칸에 승패를 담는 규칙. 승패=그 주 끝난 도전 판 중 내 기록을 겨냥한 판)
-- 점수 테이블처럼 지우는 것은 없음(배틀은 주 단위 조회라 원본 유지).
-- 보관 내용(순위·턴·승패, TOP5)은 제안안 — 준형 님 확정 전 임의 확정 아님.

-- 1) 게임 종류 CHECK에 battle 추가
ALTER TABLE private.hall_of_fame_entries DROP CONSTRAINT hall_of_fame_entries_game_check;
ALTER TABLE private.hall_of_fame_entries ADD CONSTRAINT hall_of_fame_entries_game_check
  CHECK ((game = ANY (ARRAY['gyeongdan','sinsupang','sinsumoa','survival','duckrun','bobble','battle'])));

-- 2) 보관 함수 (weekly_close_and_reset 과 같은 월요일 00:00~01:00 KST 창, 같은 주차 키)
CREATE OR REPLACE FUNCTION private.archive_battle_hof(p_now timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET lock_timeout TO '10s'
 SET statement_timeout TO '60s'
AS $function$
declare
  v_mon date; v_mon_ts timestamptz; v_start date; v_end date;
  v_batch text; v_key text; v_label text; v_week uuid; n_hof int; n_exp int;
begin
  v_mon := (date_trunc('week', p_now at time zone 'Asia/Seoul'))::date;      -- 이번 주 월요일(KST)
  v_mon_ts := (v_mon::text || ' 00:00:00+09')::timestamptz;
  v_start := v_mon - 7; v_end := v_mon - 1;                                   -- 방금 끝난 주 월~일
  v_batch := 'battle-hof-' || to_char(v_mon, 'YYYYMMDD');
  v_key   := 'wk-' || to_char(v_start, 'YYYYMMDD');
  v_label := to_char(v_start, 'FMMM/FMDD') || '~' || to_char(v_end, 'FMMM/FMDD') || ' 주';
  if exists (select 1 from private.score_reset_log where batch_key = v_batch) then
    return jsonb_build_object('skipped', true, 'reason', 'already_done', 'batch', v_batch);
  end if;
  if p_now < v_mon_ts or p_now > v_mon_ts + interval '1 hour' then
    raise exception '월요일 00:00~01:00(KST) 밖이라 자동 보관을 하지 않아요(수동 확인 필요): %', p_now;
  end if;

  insert into private.score_reset_log (batch_key, detail) values (v_batch, '{}'::jsonb);

  -- 주차 행 확보: 점수게임 보관(weekly_close_and_reset)과 같은 주차 키를 함께 씀. 없으면 만듦.
  select id into v_week from private.hall_of_fame_weeks where week_key = v_key;
  if v_week is null then
    insert into private.hall_of_fame_weeks (week_key, label, period_start, period_end, basis, note)
    values (v_key, v_label, v_start, v_end, 'weekly', '매주 월요일 00:00 자동 기록(그 주 월~일).')
    on conflict (week_key) do nothing;
    select id into v_week from private.hall_of_fame_weeks where week_key = v_key;
  end if;
  if v_week is null then raise exception '주차 행을 만들지 못했어요: %', v_key; end if;

  -- 배틀 TOP5 보관 (로비 순위 규칙과 동일: 생존 턴 내림차순, 동률은 먼저 기록한 쪽)
  insert into private.hall_of_fame_entries (week_id, game, rank_no, member_id, nickname, score, extra, achieved_at)
  select v_week, 'battle', r.rn, r.member_id, r.nickname, r.survive_turns,
         (r.def_win * 1000 + r.def_lose)::int, r.recorded_at
    from (select row_number() over (order by b.survive_turns desc, b.recorded_at asc) rn,
                 b.member_id, m.nickname, b.survive_turns, b.recorded_at,
                 (select count(*) from private.battle_runs c
                    join private.battle_runs t on t.id = c.target_run_id
                   where c.mode = 'challenge' and c.status = 'finished'
                     and c.week_start = v_start and t.member_id = b.member_id
                     and c.result = 'lose')::int def_win,
                 (select count(*) from private.battle_runs c
                    join private.battle_runs t on t.id = c.target_run_id
                   where c.mode = 'challenge' and c.status = 'finished'
                     and c.week_start = v_start and t.member_id = b.member_id
                     and c.result = 'win')::int def_lose
            from private.battle_rank b
            join private.members m on m.id = b.member_id
           where b.week_start = v_start and m.status = 'active' and m.member_role <> 'ai_admin'
           order by b.survive_turns desc, b.recorded_at asc limit 5) r
   where r.survive_turns > 0;

  -- 검증: 보관 행 수 = 기대 TOP5 행 수
  select count(*) into n_hof from private.hall_of_fame_entries where week_id = v_week and game = 'battle';
  select count(*) into n_exp
    from (select rank() over (order by b.survive_turns desc, b.recorded_at asc) rk, b.survive_turns
            from private.battle_rank b join private.members m on m.id = b.member_id
           where b.week_start = v_start and m.status = 'active' and m.member_role <> 'ai_admin') t
   where t.rk <= 5 and t.survive_turns > 0;
  if n_hof <> n_exp then raise exception '배틀 TOP5 행 수가 달라요: hof=% expected=%', n_hof, n_exp; end if;

  update private.score_reset_log
     set detail = jsonb_build_object('game', 'battle', 'week_key', v_key, 'top_rows_saved', n_hof)
   where batch_key = v_batch;
  return jsonb_build_object('batch', v_batch, 'week_key', v_key, 'top_rows_saved', n_hof);
end
$function$;

-- 3) 스케줄: 매주 월요일 00:05/00:15/00:35 KST (= 일요일 15:05/15:15/15:35 UTC). 점수 초기화(15:00 UTC)와 5분 어긋나게 해 같은 순간 주차 행을 동시에 만들지 않게 함.
SELECT cron.schedule('battle-hof-archive',        '5 15 * * 0',  $$select private.archive_battle_hof()$$);
SELECT cron.schedule('battle-hof-archive-retry1', '15 15 * * 0', $$select private.archive_battle_hof()$$);
SELECT cron.schedule('battle-hof-archive-retry2', '35 15 * * 0', $$select private.archive_battle_hof()$$);

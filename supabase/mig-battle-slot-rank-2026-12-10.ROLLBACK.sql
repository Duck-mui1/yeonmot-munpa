-- 2026-12-10 · v349 자리(slot) 순위 롤백: 이전 함수 정의로 되돌리고 slot 칸을 지운다.
-- 되돌리면 순위는 다시 '턴 수 내림차순·동률이면 먼저 기록'으로 매번 재정렬된다.
-- 이전 정의 백업: ~/yeoreum/battle-backup-2026-12-10/

CREATE OR REPLACE FUNCTION public.battle_status(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_week date := (date_trunc('week', now() at time zone 'Asia/Seoul'))::date;
  v_board jsonb; v_cnt integer; v_mine jsonb; v_active jsonb;
  v_run private.battle_runs%rowtype;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'rank', r.rn, 'member_id', r.member_id, 'nickname', r.nickname, 'avatar', r.avatar,
           'survive_turns', r.survive_turns, 'run_id', r.run_id, 'recorded_at', r.recorded_at,
           'def_win', r.def_win, 'def_lose', r.def_lose) order by r.rn), '[]'::jsonb)
    into v_board
    from (select row_number() over (order by b.survive_turns desc, b.recorded_at asc) rn,
                 b.member_id, m.nickname, m.avatar, b.survive_turns, b.run_id, b.recorded_at,
                 (select count(*) from private.battle_runs c
                    join private.battle_runs t on t.id = c.target_run_id
                   where c.mode = 'challenge' and c.status = 'finished'
                     and c.week_start = v_week and t.member_id = b.member_id
                     and c.result = 'lose') def_win,
                 (select count(*) from private.battle_runs c
                    join private.battle_runs t on t.id = c.target_run_id
                   where c.mode = 'challenge' and c.status = 'finished'
                     and c.week_start = v_week and t.member_id = b.member_id
                     and c.result = 'win') def_lose
            from private.battle_rank b
            join private.members m on m.id = b.member_id
           where b.week_start = v_week and m.status = 'active' and m.member_role <> 'ai_admin'
           order by b.survive_turns desc, b.recorded_at asc limit 5) r;

  select count(*) into v_cnt from private.battle_rank b where b.week_start = v_week;

  select jsonb_build_object('survive_turns', b.survive_turns, 'run_id', b.run_id, 'recorded_at', b.recorded_at)
    into v_mine
    from private.battle_rank b
   where b.week_start = v_week and b.member_id = v_actor.member_id;

  select * into v_run from private.battle_runs
   where member_id = v_actor.member_id and status = 'active' order by id desc limit 1;
  if found and v_run.week_start < v_week then
    update private.battle_runs set status = 'expired' where id = v_run.id;
    v_run.id := null;
  end if;
  if v_run.id is not null then
    v_active := jsonb_build_object('run_id', v_run.id, 'mode', v_run.mode, 'week_start', v_run.week_start,
                  'started_at', v_run.started_at, 'target_run_id', v_run.target_run_id,
                  'target_turns', v_run.target_turns, 'target_injections', v_run.target_injections);
  end if;

  return jsonb_build_object('ok', true, 'week_start', v_week, 'board', v_board, 'board_count', v_cnt,
           'solo_open', v_cnt < 5, 'my_rank', v_mine, 'my_active_run', v_active,
           'challenge_open', (v_cnt >= 5) or (v_mine is not null));
end;
$function$

;
CREATE OR REPLACE FUNCTION public.battle_end(p_token text, p_run_id bigint, p_survive_turns integer, p_shots_log jsonb, p_dropped_total integer DEFAULT NULL::integer, p_drops_log jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_week date := (date_trunc('week', now() at time zone 'Asia/Seoul'))::date;
  v_run private.battle_runs%rowtype;
  v_len integer; i integer; v_pop integer;
  v_drop integer; v_accum integer := 0;
  v_events jsonb := '[]'::jsonb;
  v_elapsed numeric; v_result text;
  v_board_count integer; v_my_old integer; v_on_board boolean;
  v_fifth record;
begin
  select * into v_run from private.battle_runs where id = p_run_id for update;
  if not found or v_run.member_id <> v_actor.member_id then
    raise exception '판을 찾을 수 없어요.' using errcode = '22023';
  end if;
  if v_run.status <> 'active' then
    raise exception '이미 끝난 판이에요.' using errcode = '22023';
  end if;
  if v_run.week_start < v_week then
    update private.battle_runs set status = 'expired' where id = v_run.id;
    raise exception '주가 바뀌어 이 판은 기록되지 않아요.' using errcode = '22023';
  end if;
  if p_survive_turns is null or p_survive_turns < 1 or p_survive_turns > 100000 then
    raise exception '턴 수가 올바르지 않아요.' using errcode = '22023';
  end if;
  if p_shots_log is null or jsonb_typeof(p_shots_log) <> 'array' then
    raise exception '로그가 올바르지 않아요.' using errcode = '22023';
  end if;
  v_len := jsonb_array_length(p_shots_log);
  if v_len <> p_survive_turns then
    raise exception '로그 길이가 턴 수와 달라요.' using errcode = '22023';
  end if;
  if p_drops_log is not null and (jsonb_typeof(p_drops_log) <> 'array' or jsonb_array_length(p_drops_log) <> v_len) then
    raise exception '낙하 로그 길이가 턴 수와 달라요.' using errcode = '22023';
  end if;

  -- 시간 대비 턴 수 상한 (한 발 최소 0.5초 가정. 이어하기로 경과가 길면 자연 통과)
  v_elapsed := extract(epoch from now() - v_run.started_at);
  if p_survive_turns > v_elapsed * 2 + 30 then
    raise exception '플레이 시간에 비해 턴 수가 너무 많아요.' using errcode = '22023';
  end if;

  -- 저장·투입 규칙 재계산: 서버가 로그에서 투입 이벤트를 다시 만들어 기록
  for i in 1..v_len loop
    v_pop := (p_shots_log ->> (i - 1))::integer;
    if v_pop is null or v_pop < 0 or v_pop > 300 then
      raise exception '로그 값이 올바르지 않아요.' using errcode = '22023';
    end if;
    if p_drops_log is not null then
      v_drop := coalesce((p_drops_log ->> (i - 1))::integer, 0);
      if v_drop < 0 or v_drop > 300 then
        raise exception '낙하 로그 값이 올바르지 않아요.' using errcode = '22023';
      end if;
    else
      v_drop := 0;
    end if;
    v_accum := v_accum + (case when v_pop >= 4 then v_pop - 3 else 0 end) + v_drop;
    -- 12/9 22:04 준형 님: 9개마다 한 줄씩만 기록하고 남은 저장은 이월 (예: 14 → 9 기록 + 5 이월, 18 → 18 기록 + 0)
    if v_accum >= 9 then
      v_events := v_events || jsonb_build_object('turn', i, 'count', (v_accum / 9) * 9);
      v_accum := v_accum - (v_accum / 9) * 9;
    end if;
  end loop;

  update private.battle_runs
     set status = 'finished', ended_at = now(), survive_turns = p_survive_turns,
         shots_log = p_shots_log, injections = v_events, dropped_total = p_dropped_total
   where id = v_run.id;

  select count(*) into v_board_count from private.battle_rank b where b.week_start = v_run.week_start;
  select b.survive_turns into v_my_old from private.battle_rank b
   where b.week_start = v_run.week_start and b.member_id = v_actor.member_id;
  v_on_board := found;

  if v_run.mode = 'solo' then
    if v_on_board then
      if p_survive_turns > v_my_old then
        update private.battle_rank set run_id = v_run.id, survive_turns = p_survive_turns, recorded_at = now()
         where week_start = v_run.week_start and member_id = v_actor.member_id;
        v_result := 'registered';
      else
        v_result := 'not_registered';
      end if;
    elsif v_board_count < 5 then
      insert into private.battle_rank (week_start, member_id, run_id, survive_turns)
      values (v_run.week_start, v_actor.member_id, v_run.id, p_survive_turns);
      v_result := 'registered';
    else
      -- 꽉 참: 5위(턴 최소, 그중 가장 늦게 기록)와 비교, 이기면 교체
      select b.member_id, b.survive_turns into v_fifth from private.battle_rank b
       where b.week_start = v_run.week_start
       order by b.survive_turns asc, b.recorded_at desc limit 1;
      if p_survive_turns > v_fifth.survive_turns then
        delete from private.battle_rank where week_start = v_run.week_start and member_id = v_fifth.member_id;
        insert into private.battle_rank (week_start, member_id, run_id, survive_turns)
        values (v_run.week_start, v_actor.member_id, v_run.id, p_survive_turns);
        v_result := 'registered';
      else
        v_result := 'not_registered';
      end if;
    end if;
  else
    -- 도전: 시작 때 기록해 둔 대상 턴 수와 비교
    if p_survive_turns > v_run.target_turns then
      v_result := 'win';
      if v_on_board then
        if p_survive_turns > v_my_old then
          update private.battle_rank set run_id = v_run.id, survive_turns = p_survive_turns, recorded_at = now()
           where week_start = v_run.week_start and member_id = v_actor.member_id;
        end if;
      else
        insert into private.battle_rank (week_start, member_id, run_id, survive_turns)
        values (v_run.week_start, v_actor.member_id, v_run.id, p_survive_turns);
      end if;
      -- 상위 5명 유지 (턴 내림차순·먼저 기록한 사람 우선으로 6위부터 삭제)
      delete from private.battle_rank b
       where b.week_start = v_run.week_start and b.member_id in (
         select t.member_id from (
           select b2.member_id, row_number() over (order by b2.survive_turns desc, b2.recorded_at asc) rn
             from private.battle_rank b2 where b2.week_start = v_run.week_start) t
          where t.rn > 5);
    else
      v_result := 'lose';
    end if;
  end if;

  update private.battle_runs set result = v_result where id = v_run.id;

  return jsonb_build_object('ok', true, 'result', v_result, 'survive_turns', p_survive_turns,
           'target_turns', v_run.target_turns, 'injections', v_events);
end;
$function$

;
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
$function$

;
drop function if exists private.battle_prune_slots(date);
drop index if exists private.battle_rank_slot_uniq;
alter table private.battle_rank drop constraint if exists battle_rank_slot_check;
alter table private.battle_rank drop column if exists slot;

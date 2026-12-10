-- v350 롤백: 연못배틀보글 주간 순위를 v349(자리 5개 · 수비자 탈락) 상태로 되돌린다.
-- 아래 함수 정의는 v350 적용 직전 라이브 정의를 그대로 떠 둔 것이다.
-- 주의: 6~10위 줄이 남아 있으면 제약(1~5)에 걸리므로 먼저 지운다.

delete from private.battle_rank where slot > 5;
alter table private.battle_rank drop constraint if exists battle_rank_slot_check;
alter table private.battle_rank add constraint battle_rank_slot_check check (slot between 1 and 5);

CREATE OR REPLACE FUNCTION public.battle_start(p_token text, p_mode text, p_target_run_id bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_week date := (date_trunc('week', now() at time zone 'Asia/Seoul'))::date;
  v_cnt integer; v_id bigint; v_active bigint;
  v_target private.battle_runs%rowtype;
begin
  if v_actor.member_role = 'ai_admin' then
    raise exception '이 계정은 배틀을 기록하지 않아요.' using errcode = '42501';
  end if;
  if p_mode is null or p_mode not in ('solo','challenge') then
    raise exception '모드가 올바르지 않아요.' using errcode = '22023';
  end if;

  update private.battle_runs set status = 'expired'
   where member_id = v_actor.member_id and status = 'active' and week_start < v_week;

  select id into v_active from private.battle_runs
   where member_id = v_actor.member_id and status = 'active' limit 1;
  if v_active is not null then
    raise exception '진행 중인 판이 있어요. 이어하기로 계속해 주세요.' using errcode = '22023';
  end if;

  select count(*) into v_cnt from private.battle_rank b where b.week_start = v_week;

  if p_mode = 'solo' then
    if v_cnt >= 5 then
      raise exception '순위표가 다 찼어요. 도전으로만 등록할 수 있어요.' using errcode = '22023';
    end if;
    insert into private.battle_runs (member_id, mode, week_start)
    values (v_actor.member_id, 'solo', v_week) returning id into v_id;
    return jsonb_build_object('ok', true, 'run_id', v_id, 'mode', 'solo', 'week_start', v_week);
  end if;

  /* 12/9 준형 님 — 도전은 명단 5명이 차서부터. 명단에 이미 올라간 사람은 5명 전이라도 가능 */
  if v_cnt < 5 then
    perform 1 from private.battle_rank b
     where b.week_start = v_week and b.member_id = v_actor.member_id;
    if not found then
      raise exception '다섯 자리가 차면 도전할 수 있어요. 먼저 혼자 등록으로 명단에 올라 주세요.' using errcode = '22023';
    end if;
  end if;

  if p_target_run_id is null then
    raise exception '도전 대상을 골라 주세요.' using errcode = '22023';
  end if;
  select r.* into v_target
    from private.battle_runs r
    join private.battle_rank b on b.run_id = r.id and b.week_start = v_week
   where r.id = p_target_run_id and r.status = 'finished';
  if not found then
    raise exception '도전 대상이 순위표에 없어요.' using errcode = '22023';
  end if;
  insert into private.battle_runs (member_id, mode, target_run_id, target_turns, target_injections, week_start)
  values (v_actor.member_id, 'challenge', v_target.id, v_target.survive_turns, v_target.injections, v_week)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'run_id', v_id, 'mode', 'challenge', 'week_start', v_week,
           'target_turns', v_target.survive_turns, 'target_injections', v_target.injections);
end;
$function$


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
  perform private.battle_prune_slots(v_week);

  select coalesce(jsonb_agg(jsonb_build_object(
           'rank', b.slot, 'member_id', b.member_id, 'nickname', m.nickname, 'avatar', m.avatar,
           'survive_turns', b.survive_turns, 'run_id', b.run_id, 'recorded_at', b.recorded_at,
           'def_win', (select count(*) from private.battle_runs c
                         join private.battle_runs t on t.id = c.target_run_id
                        where c.mode = 'challenge' and c.status = 'finished'
                          and c.week_start = v_week and t.member_id = b.member_id
                          and c.result = 'lose'),
           'def_lose', (select count(*) from private.battle_runs c
                          join private.battle_runs t on t.id = c.target_run_id
                         where c.mode = 'challenge' and c.status = 'finished'
                           and c.week_start = v_week and t.member_id = b.member_id
                           and c.result = 'win')
         ) order by b.slot), '[]'::jsonb)
    into v_board
    from private.battle_rank b
    join private.members m on m.id = b.member_id
   where b.week_start = v_week and m.status = 'active' and m.member_role <> 'ai_admin';

  select count(*) into v_cnt from private.battle_rank b where b.week_start = v_week;

  select jsonb_build_object('slot', b.slot, 'survive_turns', b.survive_turns,
                            'run_id', b.run_id, 'recorded_at', b.recorded_at)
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
  v_free smallint; v_target_slot smallint; v_target_member uuid;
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

  perform private.battle_prune_slots(v_run.week_start);

  select count(*) into v_board_count from private.battle_rank b where b.week_start = v_run.week_start;
  select b.survive_turns into v_my_old from private.battle_rank b
   where b.week_start = v_run.week_start and b.member_id = v_actor.member_id;
  v_on_board := found;

  if v_run.mode = 'solo' then
    if v_on_board then
      -- 이미 자리가 있으면 자리는 그대로, 내 기록만 갱신
      if p_survive_turns > v_my_old then
        update private.battle_rank set run_id = v_run.id, survive_turns = p_survive_turns, recorded_at = now()
         where week_start = v_run.week_start and member_id = v_actor.member_id;
        v_result := 'registered';
      else
        v_result := 'not_registered';
      end if;
    elsif v_board_count < 5 then
      -- 처음 다섯 자리: 빈 자리 중 가장 앞 번호
      select min(s) into v_free from generate_series(1, 5) s
       where s not in (select b.slot from private.battle_rank b where b.week_start = v_run.week_start);
      insert into private.battle_rank (week_start, member_id, run_id, survive_turns, slot)
      values (v_run.week_start, v_actor.member_id, v_run.id, p_survive_turns, v_free);
      v_result := 'registered';
    else
      -- 다섯 자리가 다 찼으면 새로 들어갈 수 없다(도전으로만)
      v_result := 'not_registered';
    end if;
  else
    -- 도전: 시작 때 기록해 둔 대상 턴 수와 비교
    if p_survive_turns > v_run.target_turns then
      v_result := 'win';
      select b.slot, b.member_id into v_target_slot, v_target_member
        from private.battle_runs t
        join private.battle_rank b on b.week_start = v_run.week_start and b.member_id = t.member_id
       where t.id = v_run.target_run_id;

      if v_target_slot is not null then
        -- 이긴 수비자의 자리를 그대로 가져간다. 도전자가 다른 자리에 있었으면 그 자리는 빈자리가 된다.
        delete from private.battle_rank
         where week_start = v_run.week_start and member_id in (v_target_member, v_actor.member_id);
        insert into private.battle_rank (week_start, member_id, run_id, survive_turns, slot)
        values (v_run.week_start, v_actor.member_id, v_run.id, p_survive_turns, v_target_slot);
      elsif v_on_board then
        if p_survive_turns > v_my_old then
          update private.battle_rank set run_id = v_run.id, survive_turns = p_survive_turns, recorded_at = now()
           where week_start = v_run.week_start and member_id = v_actor.member_id;
        end if;
      elsif v_board_count < 5 then
        select min(s) into v_free from generate_series(1, 5) s
         where s not in (select b.slot from private.battle_rank b where b.week_start = v_run.week_start);
        insert into private.battle_rank (week_start, member_id, run_id, survive_turns, slot)
        values (v_run.week_start, v_actor.member_id, v_run.id, p_survive_turns, v_free);
      end if;
    else
      v_result := 'lose';
    end if;
  end if;

  update private.battle_runs set result = v_result where id = v_run.id;

  return jsonb_build_object('ok', true, 'result', v_result, 'survive_turns', p_survive_turns,
           'target_turns', v_run.target_turns, 'injections', v_events);
end;
$function$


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
  v_mon := (date_trunc('week', p_now at time zone 'Asia/Seoul'))::date;
  v_mon_ts := (v_mon::text || ' 00:00:00+09')::timestamptz;
  v_start := v_mon - 7; v_end := v_mon - 1;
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

  select id into v_week from private.hall_of_fame_weeks where week_key = v_key;
  if v_week is null then
    insert into private.hall_of_fame_weeks (week_key, label, period_start, period_end, basis, note)
    values (v_key, v_label, v_start, v_end, 'weekly', '매주 월요일 00:00 자동 기록(그 주 월~일).')
    on conflict (week_key) do nothing;
    select id into v_week from private.hall_of_fame_weeks where week_key = v_key;
  end if;
  if v_week is null then raise exception '주차 행을 만들지 못했어요: %', v_key; end if;

  -- 배틀 TOP5 보관: 자리(slot) 순서 그대로 (12/10 자리 방식)
  insert into private.hall_of_fame_entries (week_id, game, rank_no, member_id, nickname, score, extra, achieved_at)
  select v_week, 'battle', b.slot, b.member_id, m.nickname, b.survive_turns,
         (coalesce((select count(*) from private.battle_runs c
                      join private.battle_runs t on t.id = c.target_run_id
                     where c.mode = 'challenge' and c.status = 'finished'
                       and c.week_start = v_start and t.member_id = b.member_id
                       and c.result = 'lose'), 0) * 1000
          + coalesce((select count(*) from private.battle_runs c
                        join private.battle_runs t on t.id = c.target_run_id
                       where c.mode = 'challenge' and c.status = 'finished'
                         and c.week_start = v_start and t.member_id = b.member_id
                         and c.result = 'win'), 0))::int,
         b.recorded_at
    from private.battle_rank b
    join private.members m on m.id = b.member_id
   where b.week_start = v_start and m.status = 'active' and m.member_role <> 'ai_admin'
     and b.slot <= 5 and b.survive_turns > 0
   order by b.slot;

  -- 검증: 보관 행 수 = 기대 행 수
  select count(*) into n_hof from private.hall_of_fame_entries where week_id = v_week and game = 'battle';
  select count(*) into n_exp
    from private.battle_rank b join private.members m on m.id = b.member_id
   where b.week_start = v_start and m.status = 'active' and m.member_role <> 'ai_admin'
     and b.slot <= 5 and b.survive_turns > 0;
  if n_hof <> n_exp then raise exception '배틀 TOP5 행 수가 달라요: hof=% expected=%', n_hof, n_exp; end if;

  update private.score_reset_log
     set detail = jsonb_build_object('game', 'battle', 'week_key', v_key, 'top_rows_saved', n_hof)
   where batch_key = v_batch;
  return jsonb_build_object('batch', v_batch, 'week_key', v_key, 'top_rows_saved', n_hof);
end
$function$


CREATE OR REPLACE FUNCTION private.battle_prune_slots(p_week date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_n integer;
begin
  with gone as (
    delete from private.battle_rank b
     using private.members m
     where m.id = b.member_id and b.week_start = p_week
       and (m.status <> 'active' or m.member_role = 'ai_admin')
    returning 1)
  select count(*) into v_n from gone;
  return coalesce(v_n, 0);
end $function$



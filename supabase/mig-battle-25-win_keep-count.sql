-- 배틀 패 집계 수정 (준형님 버그 신고 2026-12-11 09:05)
--   전: 수비자 패를 c.result = 'win' 만 셈 → 도전자가 이기고도 자리를 못 가져간 'win_keep' 3건이 빠짐(현왕 5승 0패로 표시)
--   후: c.result in ('win','win_keep') 로 셈. battle_status(화면)와 archive_battle_hof(명예의 전당 extra) 둘 다.
-- 롤백: mig-battle-25-win_keep-count.ROLLBACK.sql
CREATE OR REPLACE FUNCTION public.battle_status(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_week date := (date_trunc('week', now() at time zone 'Asia/Seoul'))::date;
  v_board jsonb; v_cnt integer; v_total integer; v_mine jsonb; v_active jsonb;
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
                           and c.result in ('win','win_keep'))
         ) order by b.slot), '[]'::jsonb)
    into v_board
    from private.battle_rank b
    join private.members m on m.id = b.member_id
   where b.week_start = v_week and m.status = 'active' and m.member_role <> 'ai_admin';

  -- v350: 자리(1~5위) 수와 표시 인원(1~10위) 수를 따로 센다
  select count(*) filter (where b.slot <= 5), count(*)
    into v_cnt, v_total
    from private.battle_rank b where b.week_start = v_week;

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

  return jsonb_build_object('ok', true, 'week_start', v_week, 'board', v_board,
           'board_count', v_total, 'slot_count', v_cnt,
           'solo_open', v_cnt < 5, 'my_rank', v_mine, 'my_active_run', v_active,
           'challenge_open', (v_cnt >= 5) or (v_mine is not null));
end;
$function$;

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

  -- 배틀 TOP10 보관: 자리(slot) 순서 그대로 (12/10 자리 방식, v350 열 자리)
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
                         and c.result in ('win','win_keep')), 0))::int,
         b.recorded_at
    from private.battle_rank b
    join private.members m on m.id = b.member_id
   where b.week_start = v_start and m.status = 'active' and m.member_role <> 'ai_admin'
     and b.slot <= 10 and b.survive_turns > 0
   order by b.slot;

  -- 검증: 보관 행 수 = 기대 행 수
  select count(*) into n_hof from private.hall_of_fame_entries where week_id = v_week and game = 'battle';
  select count(*) into n_exp
    from private.battle_rank b join private.members m on m.id = b.member_id
   where b.week_start = v_start and m.status = 'active' and m.member_role <> 'ai_admin'
     and b.slot <= 10 and b.survive_turns > 0;
  if n_hof <> n_exp then raise exception '배틀 TOP10 행 수가 달라요: hof=% expected=%', n_hof, n_exp; end if;

  update private.score_reset_log
     set detail = jsonb_build_object('game', 'battle', 'week_key', v_key, 'top_rows_saved', n_hof)
   where batch_key = v_batch;
  return jsonb_build_object('batch', v_batch, 'week_key', v_key, 'top_rows_saved', n_hof);
end
$function$;

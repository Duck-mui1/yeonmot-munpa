-- 배틀 로비 승/패(방어 전적) 표시 (12/9 준형 님: "아이디 승패 턴 도전 넣는게어때", "방어성공하면 1승")
-- battle_status의 명단 각 줄에 def_win(방어 성공=도전자 패)/def_lose(방어 실패=도전자 승) 추가.
-- 집계: 이번 주(월요일 0시 시작) 끝난 도전 판 중 내 기록(run)을 겨냥한 판. 주 단위 초기화(명단과 같음).
-- 과거 기록도 battle_runs에 남아 있어 자동 소급 집계됨. 가격·포인트·순위 로직 변경 없음.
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

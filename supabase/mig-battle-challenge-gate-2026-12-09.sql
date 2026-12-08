-- 2026-12-09 v322 · 연못배틀보글 도전 조건 (준형 님 01:57/01:59/02:00 지시)
-- 도전은 명단(주간 순위, 사람당 1행)이 5명 찼을 때부터 모두 가능.
-- 명단에 이미 올라간 사람은 5명이 안 차도 도전 가능. 명단 밖 사람은 5명 전까지 혼자 등록만.
-- 밀려난 사람 이력은 두지 않음: 명단 행이 지워지는 경로(5위 교체·도전승리 후 정리)는
-- 명단이 이미 5명일 때만 발생해, 5명 미만에서 밀려난 사람은 구조상 나올 수 없음(02:00:40 보충 확인).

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
           'survive_turns', r.survive_turns, 'run_id', r.run_id, 'recorded_at', r.recorded_at) order by r.rn), '[]'::jsonb)
    into v_board
    from (select row_number() over (order by b.survive_turns desc, b.recorded_at asc) rn,
                 b.member_id, m.nickname, m.avatar, b.survive_turns, b.run_id, b.recorded_at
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
$function$;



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
$function$;


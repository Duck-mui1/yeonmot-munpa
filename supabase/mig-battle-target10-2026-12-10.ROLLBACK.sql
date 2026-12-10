-- v352 롤백: 도전 대상을 다시 1~5위(자리)로 되돌린다.
-- 아래 정의는 v352 적용 직전 라이브 정의 그대로.
begin;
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

  perform private.battle_prune_slots(v_week);
  -- v350: 자리(1~5위)만 센다. 6~10위는 밀려난 순위라 혼자 등록 자리를 만들지 않는다.
  select count(*) into v_cnt from private.battle_rank b where b.week_start = v_week and b.slot <= 5;

  if p_mode = 'solo' then
    if v_cnt >= 5 then
      raise exception '순위표가 다 찼어요. 도전으로만 등록할 수 있어요.' using errcode = '22023';
    end if;
    insert into private.battle_runs (member_id, mode, week_start)
    values (v_actor.member_id, 'solo', v_week) returning id into v_id;
    return jsonb_build_object('ok', true, 'run_id', v_id, 'mode', 'solo', 'week_start', v_week);
  end if;

  /* 도전은 자리 다섯 개가 차서부터. 순위표(1~10위)에 이미 올라간 사람은 그 전이라도 가능 */
  if v_cnt < 5 then
    perform 1 from private.battle_rank b
     where b.week_start = v_week and b.member_id = v_actor.member_id;
    if not found then
      raise exception '다섯 자리가 차면 도전할 수 있어요. 먼저 혼자 등록으로 명단에 먼저 올라 주세요.' using errcode = '22023';
    end if;
  end if;

  if p_target_run_id is null then
    raise exception '도전 대상을 골라 주세요.' using errcode = '22023';
  end if;
  select r.* into v_target
    from private.battle_runs r
    join private.battle_rank b on b.run_id = r.id and b.week_start = v_week
   where r.id = p_target_run_id and r.status = 'finished' and b.slot <= 5;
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
commit;

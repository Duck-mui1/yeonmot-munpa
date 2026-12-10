-- 2026-12-10 A안: 서버 battle_end를 앱 규칙에 맞춘다 (공격 턴 기록 없음 + 상쇄 반영, 개수 기준)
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
  v_drop integer; v_accum integer := 0; v_banked integer := 0;
  v_target_atk jsonb; v_atk integer; v_blocked integer; v_use_saved integer;
  v_events jsonb := '[]'::jsonb;
  v_elapsed numeric; v_result text;
  v_board_count integer; v_slot_count integer; v_my_old integer; v_on_board boolean;
  v_free smallint; v_target_member uuid; v_target_slot smallint;
  v_my_slot smallint; v_my_old_run bigint; v_ins_turns integer; v_ins_run bigint;
  v_ids uuid[]; v_runs bigint[]; v_turns integer[]; v_recs timestamptz[];
  v_new_ids uuid[]; v_new_runs bigint[]; v_new_turns integer[]; v_new_recs timestamptz[];
  v_i integer; v_inserted boolean;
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
    -- 12/10 A안(준형 님): 서버도 앱과 같은 규칙으로 계산한다.
    --  · 공격이 오는 턴에는 기록을 쌓지 않고, 상쇄에 쓴 만큼(저장 먼저, 모자라면 기록분)을 빼고 남은 공격만 판에 떨어진다.
    --  · 공격이 없는 턴에 저장이 9개 이상이면 모인 개수 전부를 그 턴 기록으로 쌓는다(12/10 22:33 개수 기준).
    v_atk := null;
    select (e ->> 'count')::integer into v_atk
      from jsonb_array_elements(coalesce(v_run.target_injections, '[]'::jsonb)) e
     where (e ->> 'turn')::integer = i
     limit 1;
    if v_atk is not null then
      if (v_accum + v_banked) >= 9 then
        v_blocked := least(v_accum + v_banked, v_atk);
        v_use_saved := least(v_accum, v_blocked);
        v_accum := v_accum - v_use_saved;
        v_banked := v_banked - (v_blocked - v_use_saved);
      end if;
    elsif v_accum >= 9 then
      v_events := v_events || jsonb_build_object('turn', i, 'count', v_accum);
      v_banked := v_banked + v_accum;
      v_accum := 0;
    end if;
  end loop;

  update private.battle_runs
     set status = 'finished', ended_at = now(), survive_turns = p_survive_turns,
         shots_log = p_shots_log, injections = v_events, dropped_total = p_dropped_total,
         drops_log = p_drops_log
   where id = v_run.id;

  perform private.battle_prune_slots(v_run.week_start);

  select count(*) filter (where b.slot <= 5), count(*)
    into v_slot_count, v_board_count
    from private.battle_rank b where b.week_start = v_run.week_start;
  select b.survive_turns, b.run_id, b.slot into v_my_old, v_my_old_run, v_my_slot
    from private.battle_rank b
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
    elsif v_slot_count < 5 then
      -- 처음 다섯 자리: 빈 자리 중 가장 앞 번호
      select min(s) into v_free from generate_series(1, 5) s
       where s not in (select b.slot from private.battle_rank b where b.week_start = v_run.week_start);
      insert into private.battle_rank (week_start, member_id, run_id, survive_turns, slot)
      values (v_run.week_start, v_actor.member_id, v_run.id, p_survive_turns, v_free);
      v_result := 'registered';
    else
      -- 다섯 자리가 다 찼으면 혼자 등록으로는 새로 들어갈 수 없다(도전으로만)
      v_result := 'not_registered';
    end if;
  else
    -- 도전: 시작 때 기록해 둔 대상 턴 수와 비교
    if p_survive_turns > v_run.target_turns then
      v_result := 'win';
      select b.member_id, b.slot into v_target_member, v_target_slot
        from private.battle_runs t
        join private.battle_rank b on b.week_start = v_run.week_start and b.member_id = t.member_id
       where t.id = v_run.target_run_id;

      /* 12/10 준형 님: 자리 턴 수는 이번 주 최고 기록 유지(max) */
      v_ins_turns := p_survive_turns;
      v_ins_run := v_run.id;
      if v_on_board and v_my_old is not null and v_my_old > p_survive_turns then
        v_ins_turns := v_my_old;
        v_ins_run := v_my_old_run;
      end if;

      if v_target_member is not null then
        if v_on_board and v_my_slot is not null and v_target_slot is not null
           and (v_my_slot < v_target_slot or v_target_member = v_actor.member_id) then
          /* 12/10 준형 님: 자기보다 아래 자리(또는 내 기록)에 도전해 이기면 자리는 그대로, 기록만 갱신 */
          if p_survive_turns > coalesce(v_my_old, 0) then
            update private.battle_rank set run_id = v_run.id, survive_turns = p_survive_turns, recorded_at = now()
             where week_start = v_run.week_start and member_id = v_actor.member_id;
          end if;
          v_result := 'win_keep';
        else
          -- 밀림 방식(v350): 이긴 자리에 도전자가 들어가고, 그 자리부터 아래가 한 칸씩 내려간다.
          -- 열 명을 넘으면 맨 끝이 빠진다. 도전자가 이미 자리에 있었으면 본인 행을 먼저 빼서
          -- 밀림으로 그 자리가 자연히 메워진다.
          select array_agg(member_id order by slot), array_agg(run_id order by slot),
                 array_agg(survive_turns order by slot), array_agg(recorded_at order by slot)
            into v_ids, v_runs, v_turns, v_recs
            from private.battle_rank where week_start = v_run.week_start;

          v_new_ids := '{}'; v_new_runs := '{}'; v_new_turns := '{}'; v_new_recs := '{}';
          v_inserted := false;

          for v_i in 1..coalesce(array_length(v_ids, 1), 0) loop
            if v_ids[v_i] = v_actor.member_id then
              continue;
            end if;
            if (not v_inserted) and v_ids[v_i] = v_target_member then
              if coalesce(array_length(v_new_ids, 1), 0) < 10 then
                v_new_ids := v_new_ids || v_actor.member_id;
                v_new_runs := v_new_runs || v_ins_run;
                v_new_turns := v_new_turns || v_ins_turns;
                v_new_recs := v_new_recs || now();
                v_inserted := true;
              end if;
            end if;
            if coalesce(array_length(v_new_ids, 1), 0) < 10 then
              v_new_ids := v_new_ids || v_ids[v_i];
              v_new_runs := v_new_runs || v_runs[v_i];
              v_new_turns := v_new_turns || v_turns[v_i];
              v_new_recs := v_new_recs || v_recs[v_i];
            end if;
          end loop;

          if (not v_inserted) and coalesce(array_length(v_new_ids, 1), 0) < 10 then
            v_new_ids := v_new_ids || v_actor.member_id;
            v_new_runs := v_new_runs || v_ins_run;
            v_new_turns := v_new_turns || v_ins_turns;
            v_new_recs := v_new_recs || now();
            v_inserted := true;
          end if;

          delete from private.battle_rank where week_start = v_run.week_start;
          for v_i in 1..coalesce(array_length(v_new_ids, 1), 0) loop
            insert into private.battle_rank (week_start, member_id, run_id, survive_turns, recorded_at, slot)
            values (v_run.week_start, v_new_ids[v_i], v_new_runs[v_i], v_new_turns[v_i], v_new_recs[v_i], v_i::smallint);
          end loop;
        end if;
      elsif v_on_board then
        if p_survive_turns > v_my_old then
          update private.battle_rank set run_id = v_run.id, survive_turns = p_survive_turns, recorded_at = now()
           where week_start = v_run.week_start and member_id = v_actor.member_id;
        end if;
      elsif v_slot_count < 5 then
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

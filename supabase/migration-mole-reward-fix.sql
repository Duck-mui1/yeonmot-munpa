-- 12/20 오팅이: 두더지 뽕 주간 구간 보상 대기열 연결 수정.
-- queue_game_weekly 의 3번째 인자는 '원래 점수'(함수 안에서 구간표 3,000/6,000/10,000/15,000/25,000 과 비교)인데
-- submit_mole_score 가 보상액(v_total, 500~2,500)을 넘겨서 3,000 미만 -> 항상 v_total=0 -> 대기열에 아무것도 안 들어갔다.
-- 다른 미니게임(생존·보글 등)과 같이 v_best(원점수)를 넘기도록 고친다.
CREATE OR REPLACE FUNCTION public.submit_mole_score(p_token text, p_score integer, p_combo integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor   private.session_actor := private.current_member(p_token);
  v_prev    private.mole_scores;
  v_best    integer;
  v_combo   smallint;
  v_new     boolean := false;
  v_rank    integer;
  v_tier    integer := 0;
  v_total   integer := 0;
  v_week    date;
  v_before  integer := 0;
  v_after   integer := 0;
  v_reward  integer := 0;
begin
  if p_score is null or p_score < 0 or p_score > 100000000 then
    raise exception '점수가 올바르지 않아요.' using errcode = '22023';
  end if;
  if p_combo is null or p_combo < 0 or p_combo > 9999 then
    raise exception '콤보가 올바르지 않아요.' using errcode = '22023';
  end if;

  select * into v_prev
    from private.mole_scores s
   where s.member_id = v_actor.member_id;

  if not found then
    v_best  := p_score;
    v_combo := p_combo::smallint;
    v_new   := p_score > 0;
    insert into private.mole_scores (member_id, best_score, best_combo)
    values (v_actor.member_id, v_best, v_combo);
  else
    v_best  := greatest(v_prev.best_score, p_score);
    v_combo := greatest(v_prev.best_combo, p_combo::smallint);
    v_new   := p_score > v_prev.best_score;
    if v_best <> v_prev.best_score or v_combo <> v_prev.best_combo then
      update private.mole_scores
         set best_score = v_best,
             best_combo = v_combo,
             updated_at = now()
       where member_id = v_actor.member_id;
    end if;
  end if;

  select count(*) + 1
    into v_rank
    from private.mole_scores s
    join private.members m on m.id = s.member_id
   where m.status = 'active'
     and s.best_score > v_best;

  -- 주간 달성 구간 보상 (다른 미니게임과 같은 방식: 구간마다 500P · 주 1회 · 최대 2,500P)
  if v_best >= 25000 then v_tier := 5; v_total := 2500;
  elsif v_best >= 15000 then v_tier := 4; v_total := 2000;
  elsif v_best >= 10000 then v_tier := 3; v_total := 1500;
  elsif v_best >= 6000 then v_tier := 2; v_total := 1000;
  elsif v_best >= 3000 then v_tier := 1; v_total := 500;
  else v_tier := 0; v_total := 0;
  end if;

  v_week := (date_trunc('week', now() at time zone 'Asia/Seoul'))::date;
  if v_total > 0 and to_regclass('private.game_weekly_pending') is not null then
    begin
      select coalesce(max(p.total_amt), 0) into v_before
        from private.game_weekly_pending p
       where p.member_id = v_actor.member_id
         and p.game = 'mole'
         and to_char(p.week, 'YYYYMMDD') = to_char(v_week, 'YYYYMMDD')
         and p.paid_at is null and p.voided_at is null;

      if to_regprocedure('private.queue_game_weekly(uuid,text,integer)') is not null then
        perform private.queue_game_weekly(v_actor.member_id, 'mole', v_best);
      elsif to_regprocedure('private.queue_game_weekly(uuid,text,bigint)') is not null then
        perform private.queue_game_weekly(v_actor.member_id, 'mole', v_best::bigint);
      elsif to_regprocedure('private.queue_game_weekly(uuid,text,numeric)') is not null then
        perform private.queue_game_weekly(v_actor.member_id, 'mole', v_best::numeric);
      end if;

      select coalesce(max(p.total_amt), 0) into v_after
        from private.game_weekly_pending p
       where p.member_id = v_actor.member_id
         and p.game = 'mole'
         and to_char(p.week, 'YYYYMMDD') = to_char(v_week, 'YYYYMMDD')
         and p.paid_at is null and p.voided_at is null;
      v_reward := greatest(0, v_after - v_before);
    exception when others then
      raise warning '연못 두더지 뿅 주간 보상 대기열 연결 실패: %', sqlerrm;
      v_reward := 0;
    end;
  end if;

  return jsonb_build_object(
    'ok', true,
    'best_score', v_best,
    'best_combo', v_combo,
    'is_new_best', v_new,
    'rank', v_rank,
    'tier', v_tier,
    'reward', v_reward
  );
end;
$function$


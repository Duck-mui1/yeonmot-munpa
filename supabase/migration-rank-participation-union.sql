-- 12/20 오팅이: 주간 참가상(100P) 참가자 집합 계산 수정.
-- 기존: score_reset_log 에서 week_key 같은 배치 중 '백업 행이 있는' 최신 배치 1개만 사용.
--   배틀보글 보관 배치는 백업을 안 남겨서 걸러졌지만(12/14 mig-54), 두더지 뽕 보관은 백업을 남기므로
--   00:05 의 mole-hof-* 가 weekly-* 를 제치고 선택돼 참가자가 '두더지 뽕 기록자'로만 계산됐다.
-- 변경: 그 주차의 weekly-* + mole-hof-* 배치 백업을 합집합으로 참가자 계산.
CREATE OR REPLACE FUNCTION private.weekly_rank_payout(p_now timestamp with time zone DEFAULT now(), p_week_key text DEFAULT NULL::text, p_force boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_mon date; v_mon_ts timestamptz; v_key text; v_w private.hall_of_fame_weeks; r record; v_pid bigint; n_paid int := 0; n_skip_inactive int := 0; v_total int := 0;
 -- 참가상(12/7 준형 님 제안 "한주에 한번"·혜민 님 승인): 그 주 TOP5 지급을 받지 않은 참가자에게 주 1회 100P
 c_part constant integer := 100;
 pm record; n_part int := 0; v_part_total int := 0;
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
  /* mig-52 (준형 님 12/13 13:40 "배틀 주간지급은 똑같이 줘야지 다른게임이랑"):
     배틀도 다른 게임과 같은 금액(1~5위 1000/900/800/700/600P)으로 지급한다.
     mig-51 의 제외는 rank_payouts.game 제약에 battle 이 없어 생긴 문제였고, 제약을 넓혀 해결했다. */
  for r in select e.game, e.rank_no, e.member_id from private.hall_of_fame_entries e
            where e.week_id = v_w.id
            order by e.game, e.rank_no loop
    if r.member_id is null or not exists (select 1 from private.members m where m.id = r.member_id and m.status = 'active' and m.member_role <> 'ai_admin') then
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
  -- 참가상: 마감 백업(score_reset_backup)에 그 주 어느 게임이든 점수 기록이 있는 활성 문파원(AI관리자 제외).
  -- 그 주 TOP5(명예의전당)에 오른 사람은 제외 — 원 제안이 「1~5위 외 참여자」이므로 어느 게임이든 TOP5면 제외.
  -- 사람당 주 1회. 중복 지급은 point_ledger ref(주차:participation:회원)로 차단.
  /* 12/20 오팅이: 그 주차 참가 기록은 배치 하나가 아니라 그 주차의 모든 백업 배치를 합집합으로 센다.
     주간 초기화(weekly-*)는 6종만, 두더지 뽕 보관(mole-hof-*)은 두더지 뽕만 백업하므로 둘을 합쳐야 한다.
     (최신 배치 하나만 고르면 00:05 의 mole-hof-* 가 선택돼 두더지 뽕 기록자만 참가자로 잡혔다) */
  for pm in
    select distinct b.member_id
      from private.score_reset_log s
      join private.score_reset_backup b on b.batch_key = s.batch_key
     where s.detail->>'week_key' = v_key
       and (s.batch_key like 'weekly-%' or s.batch_key like 'mole-hof-%')
       and exists (select 1 from private.members m
                    where m.id = b.member_id and m.status = 'active' and m.member_role <> 'ai_admin')
       and not exists (select 1 from private.hall_of_fame_entries e
                        where e.week_id = v_w.id and e.member_id = b.member_id)
  loop
      if exists (select 1 from private.point_ledger l
                  where l.member_id = pm.member_id
                    and l.reason = 'game_participation'
                    and l.ref = v_key || ':participation:' || pm.member_id) then
        continue;
      end if;
      update private.members set point_balance = point_balance + c_part where id = pm.member_id;
      insert into private.point_ledger(member_id, delta, reason, ref)
      values (pm.member_id, c_part, 'game_participation', v_key || ':participation:' || pm.member_id);
      n_part := n_part + 1; v_part_total := v_part_total + c_part;
    end loop;
  return jsonb_build_object('week_key', v_key, 'paid', n_paid, 'total_points', v_total, 'skipped_inactive', n_skip_inactive,
    'participation_paid', n_part, 'participation_points', v_part_total);
end $function$


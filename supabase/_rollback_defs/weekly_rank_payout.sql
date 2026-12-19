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
 v_batch text; pm record; n_part int := 0; v_part_total int := 0;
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
  /* mig-54 (12/14 04:57 수시검토·04:58 지시): 그 주차 로그를 최신순으로만 고르면
     15:05 에 찍히는 배틀 명예의전당 보관 로그(battle-hof-...)가 15:00 점수 초기화 로그보다
     늦어서 선택되고, 그 배치에는 score_reset_backup 행이 없어 참가자가 0명으로 계산됐다.
     실제 참가 기록(백업 행)이 있는 로그만 후보로 삼는다. */
  select s.batch_key into v_batch
    from private.score_reset_log s
   where s.detail->>'week_key' = v_key
     and exists (select 1 from private.score_reset_backup b where b.batch_key = s.batch_key)
   order by s.executed_at desc
   limit 1;
  if v_batch is not null then
    for pm in
      select distinct b.member_id
        from private.score_reset_backup b
       where b.batch_key = v_batch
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
  end if;
  return jsonb_build_object('week_key', v_key, 'paid', n_paid, 'total_points', v_total, 'skipped_inactive', n_skip_inactive,
    'participation_paid', n_part, 'participation_points', v_part_total);
end $function$


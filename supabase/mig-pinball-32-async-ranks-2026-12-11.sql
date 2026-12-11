-- v32: 마감은 즉시, 등수는 서버가 뒤에서 계산해 채운다 (12/11 준형 님 지시)
-- 문제: 200볼 판은 기록(782묶음 × 200볼)을 전부 훑어 등수를 계산하느라 24초가 걸려,
--       앱의 마감 요청이 시간 초과로 끊기고 판이 '진행 중'으로 남았다.
-- 해결: pinball_finish 는 상태만 'closed' 로 바꾸고 ranks_state='pending' 으로 둔다.
--       등수·경품·지급은 private.pinball_ranks_worker (pg_cron 매분) 가 계산해 채운다.
--       ranks_state 가 'done' 이 되기 전에는 어떤 경품도 'drawn' 이 되지 않으므로 지급도 없다.

alter table private.pinball_events
  add column if not exists ranks_state text not null default 'none';

-- 1) 마감: 즉시 끝난다 (등수는 뒤에서)
create or replace function private.pinball_finish(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare
  v_ev  private.pinball_events;
  v_seq integer;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.status = 'closed' and v_ev.ranks_state = 'done' then
    return jsonb_build_object('ok', true, 'ranks_pending', false, 'step_seq', v_ev.step_seq);
  end if;

  v_seq := v_ev.step_seq + 1;
  insert into private.pinball_steps (event_id, seq, kind, payload)
  values (p_event_id, v_seq, 'close',
          jsonb_build_object('reason', 'survived', 'ranks_pending', true))
  on conflict (event_id, seq) do nothing;

  update private.pinball_events
     set status = 'closed',
         closed_at = coalesce(closed_at, now()),
         step_seq = v_seq,
         ranks_state = case when ranks_state = 'done' then 'done' else 'pending' end
   where id = p_event_id
  returning * into v_ev;

  return jsonb_build_object('ok', true, 'ranks_pending', v_ev.ranks_state <> 'done',
                            'step_seq', v_ev.step_seq);
end $$;

-- 2) 등수 계산(무거운 부분): 기록만 보고 1~5등을 정하고 경품·지급까지 처리
create or replace function private.pinball_ranks_compute(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare
  v_ev    private.pinball_events;
  v_seq   integer;
  v_surv  record;
  v_row   record;
  v_prize private.pinball_prizes;
  v_rank  integer;
  v_out   jsonb := '[]'::jsonb;
  v_ranks jsonb := '[]'::jsonb;
  v_pid   uuid;
  v_pay   jsonb;
begin
  select * into v_ev from private.pinball_events where id = p_event_id for update;
  if not found then
    raise exception '핀볼 이벤트를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  if v_ev.ranks_state = 'done' then
    return jsonb_build_object('ok', true, 'already', true);
  end if;

  v_ranks := private.pinball_rank_from_rec(p_event_id);

  if (v_ranks is null or jsonb_array_length(v_ranks) = 0) then
    /* 기록이 없거나 판정 불가 — 마지막까지 남은 볼(waiting)을 1등으로 본다(추정) */
    select e.id, e.member_id, m.nickname into v_surv
      from private.pinball_entries e join private.members m on m.id = e.member_id
     where e.event_id = p_event_id and e.status = 'waiting'
     order by e.id limit 1;
    if v_surv.id is not null then
      v_ranks := v_ranks || jsonb_build_object('rank', 1, 'member_id', v_surv.member_id,
                                               'nickname', v_surv.nickname, 'entry_id', v_surv.id, 'estimated', true);
      for v_row in
        select e.id, e.member_id, m.nickname
          from private.pinball_entries e join private.members m on m.id = e.member_id
         where e.event_id = p_event_id and e.status = 'out'
         order by e.drop_seq desc nulls last
         limit 4
      loop
        v_rank := jsonb_array_length(v_ranks) + 1;
        v_ranks := v_ranks || jsonb_build_object('rank', v_rank, 'member_id', v_row.member_id,
                                                 'nickname', v_row.nickname, 'entry_id', v_row.id, 'estimated', true);
      end loop;
    end if;
  else
    for v_row in select value from jsonb_array_elements(v_ranks) loop
      update private.pinball_entries
         set status = 'won', rank = (v_row.value ->> 'rank')::integer, won_at = now()
       where id = (v_row.value ->> 'entry_id')::uuid and event_id = p_event_id;
    end loop;
  end if;

  for v_row in select value from jsonb_array_elements(v_ranks) loop
    v_rank := (v_row.value ->> 'rank')::integer;
    for v_pid in
      select id from private.pinball_prizes
       where event_id = p_event_id and position = v_rank and status = 'pending'
       order by id
    loop
      update private.pinball_prizes
         set status = 'drawn', awarded_member_id = (v_row.value ->> 'member_id')::uuid,
             awarded_at = now(), payout_status = 'pending'
       where id = v_pid;
      v_seq := v_ev.step_seq + 1;
      insert into private.pinball_steps (event_id, seq, kind, prize_id, member_id, payload)
      values (p_event_id, v_seq, 'winner', v_pid, (v_row.value ->> 'member_id')::uuid,
              jsonb_build_object('rank', v_rank, 'seed_hash', v_ev.seed_hash,
                                 'prize', (select label from private.pinball_prizes where id = v_pid)))
      on conflict (event_id, seq) do nothing;
      update private.pinball_events set step_seq = v_seq where id = p_event_id returning * into v_ev;
      v_pay := private.pinball_payout_prize(v_pid);
      v_out := v_out || jsonb_build_object('rank', v_rank, 'prize_id', v_pid, 'payout', v_pay);
    end loop;
  end loop;

  for v_prize in select * from private.pinball_prizes
                  where event_id = p_event_id and status = 'pending' order by position
  loop
    update private.pinball_prizes set status = 'skipped' where id = v_prize.id;
    v_seq := v_ev.step_seq + 1;
    insert into private.pinball_steps (event_id, seq, kind, prize_id, payload)
    values (p_event_id, v_seq, 'skip', v_prize.id,
            jsonb_build_object('reason', 'not_enough_balls', 'prize', v_prize.label))
    on conflict (event_id, seq) do nothing;
    update private.pinball_events set step_seq = v_seq where id = p_event_id returning * into v_ev;
  end loop;

  /* 등수는 이미 'close' 단계에 남아 있고, 단계 종류에는 'ranks' 가 없어 새 단계는 만들지 않는다.
     등수가 확정됐다는 표시만 남긴다. */
  update private.pinball_events
     set ranks_state = 'done'
   where id = p_event_id;

  return jsonb_build_object('ok', true, 'ranks', v_ranks, 'payouts', v_out);
end $$;

-- 3) 뒤에서 도는 일꾼: 마감됐고 등수가 아직 없는 판을 조금씩 계산한다
create or replace function private.pinball_ranks_worker()
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare
  v_id  uuid;
  v_n   integer := 0;
  v_bad integer := 0;
begin
  for v_id in
    select id from private.pinball_events
     where status = 'closed' and ranks_state = 'pending'
     order by closed_at nulls last
     limit 3
  loop
    begin
      perform private.pinball_ranks_compute(v_id);
      v_n := v_n + 1;
    exception when others then
      update private.pinball_events set ranks_state = 'failed' where id = v_id;
      v_bad := v_bad + 1;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'computed', v_n, 'failed', v_bad);
end $$;

-- 4) 매분 한 번
do $$
begin
  if exists (select 1 from cron.job where jobname = 'pinball_ranks_worker') then
    perform cron.unschedule('pinball_ranks_worker');
  end if;
end $$;
select cron.schedule('pinball_ranks_worker', '* * * * *', 'select private.pinball_ranks_worker()');

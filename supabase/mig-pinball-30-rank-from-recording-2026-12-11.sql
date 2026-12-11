-- v30: 기록만으로 등수 정하기 — 프레임에 남은 각 볼의 도착 시각(done)으로 1~5등 계산
-- 프레임 형식: [t_ms, arr, obstacles, 2] (v436 이후). arr = [볼번호, x, y, done, ...]
-- v436 이전 기록(arr 첫 값이 '순서 인덱스')은 볼번호로 볼 수 없어 판정하지 않는다(추정으로 넘김).
create or replace function private.pinball_rank_from_rec(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare
  v_frames integer;
  v_out jsonb := '[]'::jsonb;
begin
  select count(*) into v_frames from private.pinball_frames where event_id = p_event_id;
  if v_frames = 0 then return '[]'::jsonb; end if;

  with f as (
    select (fr->>0)::int as t, fr->1 as arr, fr
      from private.pinball_frames pf, jsonb_array_elements(pf.frames) fr
     where pf.event_id = p_event_id
       and jsonb_array_length(fr) >= 4
       and (fr->3)::int = 2
  ), b as (
    select (f.arr->>(i*4))::int as ball_no, (f.arr->>(i*4+3))::int as done, f.t
      from f, generate_series(0, (jsonb_array_length(f.arr)/4)-1) i
  ), fd as (
    select ball_no, min(t) as t from b where done = 1 group by ball_no
  ), ranked as (
    select ball_no, row_number() over (order by t desc, ball_no) as rank from fd
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'rank', r.rank, 'ball_no', r.ball_no,
           'entry_id', e.id, 'member_id', e.member_id, 'nickname', m.nickname
         ) order by r.rank), '[]'::jsonb)
    into v_out
    from ranked r
    join private.pinball_entries e on e.event_id = p_event_id and e.no = r.ball_no
    join private.members m on m.id = e.member_id
   where r.rank <= 5;

  return v_out;
end $$;


-- 마감 함수: 기록으로 등수를 정하고, 기록이 없을 때만 예전(추정) 방식
create or replace function private.pinball_finish(p_event_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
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

  /* v30: 등수는 기록으로만 정한다 — 프레임에 남은 '각 볼의 도착 시각'으로 1~5등을 계산.
     화면(클라이언트)이 보낸 순위는 쓰지 않는다. 기록이 없으면 아래 예전 방식(추정)으로 넘어간다. */
  v_ranks := private.pinball_rank_from_rec(p_event_id);

  if (v_ranks is null or jsonb_array_length(v_ranks) = 0) then
    /* 추정: 기록이 없거나 판정 불가 — 마지막까지 남은 볼(waiting)을 1등으로 본다 */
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

  v_seq := v_ev.step_seq + 1;
  insert into private.pinball_steps (event_id, seq, kind, payload)
  values (p_event_id, v_seq, 'close', jsonb_build_object('reason', 'survived', 'ranks', v_ranks))
  on conflict (event_id, seq) do nothing;
  update private.pinball_events
     set status = 'closed', closed_at = coalesce(closed_at, now()), step_seq = v_seq
   where id = p_event_id;

  return jsonb_build_object('ok', true, 'ranks', v_ranks, 'payouts', v_out);
end $$;

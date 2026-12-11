-- 등수 칸이 1~5등만 허용돼 있었다 → 전체 등수를 담을 수 있게 넓힌다
alter table private.pinball_entries drop constraint if exists pinball_entries_rank_check;
alter table private.pinball_entries
  add constraint pinball_entries_rank_check check (rank is null or (rank >= 1 and rank <= 500));

-- v33: 등수 목록에서 문파원 한 명의 볼 여러 개 등수를 한 칸에 다 보여 주려면
-- 1~5등만이 아니라 전체 볼의 등수가 필요하다 (12/11 준형 님 지시).
-- 마감 뒤 서버가 기록으로 전체 등수를 매겨 entries.rank 에 채운다(지급은 1~5등만 그대로).

create or replace function private.pinball_rank_all_from_rec(p_event_id uuid)
returns integer language plpgsql security definer set search_path to ''
as $$
declare v_n integer := 0;
begin
  with f as (
    select (fr->>0)::int as t, fr->1 as arr
      from private.pinball_frames pf, jsonb_array_elements(pf.frames) fr
     where pf.event_id = p_event_id
       and jsonb_array_length(fr) >= 4
       and (fr->3)::int = 2
  ), b as (
    select (f.arr->>(i*4))::int as key, (f.arr->>(i*4+3))::int as done, f.t
      from f, generate_series(0, (jsonb_array_length(f.arr)/4)-1) i
  ), fd as (
    select key, min(t) as t from b where done = 1 group by key
  ), ranked as (
    select key, row_number() over (order by t desc, key) as rank from fd
  ), dec as (
    select key, (key/10) as no, (key%10) as copy, rank from ranked
  ), ent as (
    select id, no, row_number() over (partition by no order by id) as copy
      from private.pinball_entries where event_id = p_event_id
  )
  update private.pinball_entries e
     set rank = d.rank
    from dec d
    join ent x on x.no = d.no and x.copy = d.copy
   where e.id = x.id;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- 계산 일꾼이 1~5등 처리 뒤에 전체 등수도 채우게 한다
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
  v_all   integer := 0;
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

  /* v33: 전체 볼 등수도 기록으로 채운다(등수 목록에서 사람마다 볼 4개 등수를 보여 주기 위해) */
  begin
    v_all := private.pinball_rank_all_from_rec(p_event_id);
  exception when others then
    v_all := -1;
  end;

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

  update private.pinball_events
     set ranks_state = 'done'
   where id = p_event_id;

  return jsonb_build_object('ok', true, 'ranks', v_ranks, 'payouts', v_out, 'all_ranked', v_all);
end $$;

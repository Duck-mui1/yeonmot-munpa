-- mig-36 (2026-12-11) 오팅이 — 준형 님 신고: 마감된 판에서 다시보기(▶)가 사라지고 "등수 계산 중"에서 멈춤.
-- 원인: v439 이후 마감은 즉시, 등수는 뒤에서 계산하는데, 계산 대기(pending)로 남거나 실패(failed)·미계산(none)인 판을
--       다시 계산할 경로가 없어 영구히 잠겼다. 계산이 안 끝나도 재생은 열리게 고친다.

-- 1) 이미 등수가 있는 마감 판은 곧바로 '완료'로 올린다(계산 대기로 남아 잠기지 않게)
update private.pinball_events e
   set ranks_state = 'done'
 where e.status = 'closed'
   and coalesce(e.ranks_state, 'none') in ('pending', 'none', 'failed')
   and exists (select 1 from private.pinball_entries en where en.event_id = e.id and en.rank is not null);

-- 2) 등수가 비어 있는 마감 판은 다시 계산 대기로 돌린다(기록이 있으면 워커가 계산한다)
update private.pinball_events e
   set ranks_state = 'pending'
 where e.status = 'closed'
   and coalesce(e.ranks_state, 'none') in ('none', 'failed')
   and exists (select 1 from private.pinball_recordings r where r.event_id = e.id);

-- 3) 워커: pending 뿐 아니라 none·failed(최근 2시간)도 다시 시도하고, 계산이 실패해도 '잠그지' 않는다.
create or replace function private.pinball_ranks_worker()
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_id  uuid;
  v_n   integer := 0;
  v_bad integer := 0;
begin
  for v_id in
    select id from private.pinball_events
     where status = 'closed'
       and (ranks_state = 'pending'
            or (coalesce(ranks_state, 'none') in ('none', 'failed')
                and coalesce(closed_at, started_at, created_at) > now() - interval '2 hours'))
     order by closed_at nulls last
     limit 3
  loop
    begin
      perform private.pinball_ranks_compute(v_id);
      v_n := v_n + 1;
    exception when others then
      /* 계산이 안 되더라도 판을 잠그지 않는다 — 등수가 이미 있으면 완료, 없으면 재생만 열어 둔다 */
      if exists (select 1 from private.pinball_entries where event_id = v_id and rank is not null) then
        update private.pinball_events set ranks_state = 'done' where id = v_id;
      else
        update private.pinball_events set ranks_state = 'failed' where id = v_id;
      end if;
      v_bad := v_bad + 1;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'computed', v_n, 'failed', v_bad);
end $function$;

-- 4) 오래 대기 중인 판 점검용: 계산이 안 끝난 마감 판 목록
create or replace function private.pinball_ranks_stuck(p_minutes integer default 10)
returns table (event_id uuid, title text, ranks_state text, closed_at timestamptz, frames integer, ranked integer)
language sql security definer set search_path = '' as $$
  select e.id, e.title, coalesce(e.ranks_state, 'none'), e.closed_at,
         coalesce((select r.frame_count from private.pinball_recordings r where r.event_id = e.id), 0),
         (select count(*) from private.pinball_entries en where en.event_id = e.id and en.rank is not null)
    from private.pinball_events e
   where e.status = 'closed'
     and coalesce(e.ranks_state, 'none') <> 'done'
     and coalesce(e.closed_at, e.started_at, e.created_at) < now() - (greatest(p_minutes, 0) || ' minutes')::interval
   order by e.closed_at nulls first;
$$;
revoke all on function private.pinball_ranks_stuck(integer) from public;

-- mig-35 (2026-12-11) 오팅이 — 준형 님 지시: "아직 다 테스트"인 판을 자동 백업·삭제 대상에서 뺀다.
-- 방에 '실제 이벤트' 표시(is_real)를 두고, 표시가 있는 마감 판만 보관 후보가 된다. 표시가 없으면 영구 보존.

alter table private.pinball_events add column if not exists is_real boolean not null default false;
comment on column private.pinball_events.is_real is '운영진이 실제 이벤트로 표시한 방. true인 마감 판만 기록 보관(백업·삭제) 후보가 된다.';

-- 보관 후보: 실제 이벤트 표시가 있고, 최근 p_keep 판을 넘긴 마감 판만
create or replace function private.pinball_retention_candidates(p_keep integer default 5)
returns table (event_id uuid, event_title text, closed_at timestamptz,
               frame_count integer, chunk_count integer, bytes bigint)
language sql security definer set search_path = '' as $$
  with ranked as (
    select e.id, e.title, e.closed_at, r.frame_count, r.chunk_count, r.bytes,
           row_number() over (order by coalesce(e.closed_at, e.started_at, e.created_at) desc) as rn
      from private.pinball_events e
      join private.pinball_recordings r on r.event_id = e.id
     where e.status = 'closed' and e.is_real
  )
  select id, title, closed_at, frame_count, chunk_count, bytes
    from ranked
   where rn > greatest(coalesce(p_keep, 5), 0)
   order by closed_at nulls first;
$$;
revoke all on function private.pinball_retention_candidates(integer) from public;

create or replace function private.pinball_retention_info()
returns jsonb language sql security definer set search_path = '' as $$
  with rec as (
    select e.id, e.is_real,
           row_number() over (order by coalesce(e.closed_at, e.started_at, e.created_at) desc) as rn
      from private.pinball_events e
      join private.pinball_recordings r on r.event_id = e.id
     where e.status = 'closed' and e.is_real
  ),
  all_rec as (
    select count(*) as n from private.pinball_events e
     join private.pinball_recordings r on r.event_id = e.id where e.status = 'closed'
  ),
  sz as (select pg_database_size(current_database()) as bytes)
  select jsonb_build_object(
    'keep', 5,
    'auto_delete', false,
    'kept', (select count(*) from rec where rn <= 5),
    'older', (select count(*) from rec where rn > 5),
    'real_total', (select count(*) from rec),
    'all_closed', (select n from all_rec),
    'backed_up', (select count(*) from private.pinball_backups where deleted_at is not null),
    'db_mb', round((select bytes from sz) / 1048576.0, 1)
  );
$$;
revoke all on function private.pinball_retention_info() from public;

-- 실제 이벤트 표시 켜고 끄기 (운영진만)
create or replace function public.pinball_event_set_real(p_token text, p_event_id uuid, p_real boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff(p_token);
begin
  if not exists (select 1 from private.pinball_events where id = p_event_id) then
    raise exception '그런 방이 없어요.';
  end if;
  update private.pinball_events set is_real = coalesce(p_real, false) where id = p_event_id;
  insert into private.admin_audit(actor_id, action, target, detail)
  values (v_actor.member_id, 'pinball_set_real', p_event_id::text, jsonb_build_object('is_real', coalesce(p_real, false)));
  return jsonb_build_object('ok', true, 'id', p_event_id, 'is_real', coalesce(p_real, false));
end $$;
revoke all on function public.pinball_event_set_real(text,uuid,boolean) from public;
grant execute on function public.pinball_event_set_real(text,uuid,boolean) to anon, authenticated;

-- 방 목록에 표시를 함께 내려 준다
create or replace function public.pinball_event_list(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff_read(p_token);
  v_out jsonb;
begin
  select coalesce(jsonb_agg(row_json order by created_at desc), '[]'::jsonb)
    into v_out
    from (
      select e.created_at,
             jsonb_build_object(
               'id', e.id, 'title', e.title, 'status', e.status,
               'live_mode', e.live_mode, 'seed_hash', e.seed_hash,
               'created_at', e.created_at, 'started_at', e.started_at, 'closed_at', e.closed_at,
               'starts_at', e.starts_at, 'ready_at', e.ready_at, 'autostart_note', e.autostart_note,
               'map_idx', e.map_idx, 'is_real', e.is_real,
               'prize_total', (select count(*) from private.pinball_prizes p where p.event_id = e.id),
               'prize_drawn', (select count(*) from private.pinball_prizes p
                                where p.event_id = e.id and p.status = 'drawn'),
               'participants', (select count(*) from private.pinball_entries n where n.event_id = e.id),
               'step_seq', e.step_seq
             ) as row_json
        from private.pinball_events e
    ) t;
  return jsonb_build_object('events', v_out, 'payout_enabled',
    coalesce((select payout_enabled from private.pinball_settings where id = 1), false));
end $$;
revoke all on function public.pinball_event_list(text) from public;
grant execute on function public.pinball_event_list(text) to anon, authenticated;

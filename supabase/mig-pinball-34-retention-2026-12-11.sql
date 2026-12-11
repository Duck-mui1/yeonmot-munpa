-- mig-34 (2026-12-11) 오팅이
-- 준형 님 규칙: 마감된 판 기록은 최근 5판 보관, 남은 저장공간이 30% 이하이면 최근 3판만 보관.
-- 지우기 전에 그 판 기록(프레임·등수·경품)을 드라이브에 JSON 한 파일로 백업하고, 백업이 확인된 판만 지운다.
-- 이 파일은 장부(무엇을 언제 어디로 백업했는지)와 화면에 보여 줄 숫자만 만든다.

create table if not exists private.pinball_backups (
  event_id      uuid primary key,
  event_title   text,
  drive_file_id text,
  drive_url     text,
  size_bytes    bigint,
  frame_count   integer,
  chunk_count   integer,
  backed_up_at  timestamptz,
  deleted_at    timestamptz,
  note          text
);

comment on table private.pinball_backups is '핀볼 판 기록을 드라이브로 옮긴 장부. deleted_at이 있으면 앱 기록을 지운 판.';

-- 보관 한도를 넘긴(= 백업 후 지울 수 있는) 판 목록. 최신 p_keep 판은 제외한다.
create or replace function private.pinball_retention_candidates(p_keep integer default 5)
returns table (event_id uuid, event_title text, closed_at timestamptz,
               frame_count integer, chunk_count integer, bytes bigint)
language sql security definer set search_path = '' as $$
  with ranked as (
    select e.id, e.title, e.closed_at, r.frame_count, r.chunk_count, r.bytes,
           row_number() over (order by coalesce(e.closed_at, e.started_at, e.created_at) desc) as rn
      from private.pinball_events e
      join private.pinball_recordings r on r.event_id = e.id
     where e.status = 'closed'
  )
  select id, title, closed_at, frame_count, chunk_count, bytes
    from ranked
   where rn > greatest(coalesce(p_keep, 5), 0)
   order by closed_at nulls first;
$$;
revoke all on function private.pinball_retention_candidates(integer) from public;

-- 화면에 보여 줄 숫자: 보관 중인 판, 넘긴 판, 백업해 둔 판, DB 용량과 남은 비율
create or replace function private.pinball_retention_info()
returns jsonb language sql security definer set search_path = '' as $$
  with rec as (
    select e.id,
           row_number() over (order by coalesce(e.closed_at, e.started_at, e.created_at) desc) as rn
      from private.pinball_events e
      join private.pinball_recordings r on r.event_id = e.id
     where e.status = 'closed'
  ),
  sz as (select pg_database_size(current_database()) as bytes)
  select jsonb_build_object(
    'keep', 5,
    'keep_tight', 3,
    'kept', (select count(*) from rec where rn <= 5),
    'older', (select count(*) from rec where rn > 5),
    'backed_up', (select count(*) from private.pinball_backups where deleted_at is not null),
    'db_mb', round((select bytes from sz) / 1048576.0, 1),
    'limit_mb', 500,
    'free_pct', round((1 - (select bytes from sz) / (500.0 * 1048576)) * 100, 1)
  );
$$;
revoke all on function private.pinball_retention_info() from public;

create or replace function public.pinball_retention_info(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor private.session_actor := private.require_staff_read(p_token);
begin
  return private.pinball_retention_info();
end $$;
revoke all on function public.pinball_retention_info(text) from public;
grant execute on function public.pinball_retention_info(text) to anon, authenticated;

-- mig-37 (2026-12-11) 오팅이 — 기록 보관 자동 삭제 스위치를 DB에 둔다(화면 표시와 실제 동작이 같아지게).
alter table private.pinball_settings add column if not exists retention_auto_delete boolean not null default false;
update private.pinball_settings set retention_auto_delete = true where id = 1;

create or replace function private.pinball_retention_info()
returns jsonb language sql security definer set search_path = '' as $$
  with rec as (
    select e.id,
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
    'auto_delete', coalesce((select retention_auto_delete from private.pinball_settings where id = 1), false),
    'kept', (select count(*) from rec where rn <= 5),
    'older', (select count(*) from rec where rn > 5),
    'real_total', (select count(*) from rec),
    'all_closed', (select n from all_rec),
    'backed_up', (select count(*) from private.pinball_backups where deleted_at is not null),
    'db_mb', round((select bytes from sz) / 1048576.0, 1)
  );
$$;
revoke all on function private.pinball_retention_info() from public;

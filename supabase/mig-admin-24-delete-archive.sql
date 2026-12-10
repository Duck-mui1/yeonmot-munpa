-- 운영진 삭제 안전망 (준형님 "실수하면 원복 가능하지?" 2026-12-11 02:51)
-- 1) 공개 스키마 테이블도 지금 백업 (backup_20261211 은 private 만 담겨 있었음)
-- 2) 삭제 직전 행을 private.delete_archive 에 jsonb 로 보관하는 트리거
-- 롤백: mig-admin-24-delete-archive.ROLLBACK.sql
create schema if not exists backup_public_20261211;
do $$
declare t text;
begin
  foreach t in array array['notices','chat_messages','events','guides','member_absences','shop_items','shop_set_items']
  loop
    execute format('create table if not exists backup_public_20261211.%I as table public.%I', t, t);
  end loop;
end $$;

create table if not exists private.delete_archive (
  id bigserial primary key,
  table_name text not null,
  row_data jsonb not null,
  deleted_at timestamptz not null default now()
);
create index if not exists delete_archive_table_idx on private.delete_archive (table_name, deleted_at desc);

create or replace function private.archive_deleted_row() returns trigger
language plpgsql security definer set search_path to '' as $f$
begin
  insert into private.delete_archive(table_name, row_data)
  values (tg_table_schema || '.' || tg_table_name, to_jsonb(old));
  return old;
end;
$f$;

do $$
declare t text;
begin
  foreach t in array array['public.notices','public.chat_messages','public.events','public.member_absences','public.guides','private.album_posts','private.coupons','private.weekly_reports']
  loop
    execute format('drop trigger if exists trg_archive_delete on %s', t);
    execute format('create trigger trg_archive_delete before delete on %s for each row execute function private.archive_deleted_row()', t);
  end loop;
end $$;

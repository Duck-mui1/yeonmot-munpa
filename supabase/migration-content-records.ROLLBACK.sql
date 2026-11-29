-- 롤백: 이 기능이 만든 객체만 지웁니다 (다른 표·함수 영향 없음)
drop function if exists public.get_content_run(text, uuid);
drop function if exists public.list_content_runs(text);
drop table if exists private.content_run_entries;
drop table if exists private.content_runs;

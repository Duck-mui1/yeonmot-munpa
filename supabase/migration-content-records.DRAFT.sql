-- ============================================================================
--  [초안 · 아직 실행하지 않음] 문파컨텐츠 참여 기록 (요신 토벌령 · 결계지 방어 · 미혹의 정원 · 신기 쟁탈전)
--    (파일 이름: supabase/migration-content-records.sql)
--
--  ■ 무엇을 더하나 — 새 표 2개 + 읽기 전용 함수 2개 + 첫 회차 데이터
--     · private.content_runs         회차(기간)별 요약: 최고 기록, 달성 순위, 참여 인원
--     · private.content_run_entries  회차별 참여자 줄: 순위, 게임 닉네임, 참여 방식(직접/분신), 점수
--     · public.list_content_runs(p_token)       회차 목록(요약만) — 로그인한 문파원만
--     · public.get_content_run(p_token, p_run)  한 회차의 참여자 줄 — 로그인한 문파원만
--  ■ 접근 통제
--     · 두 표는 private 스키마 + RLS 켜짐 + 정책 없음 + anon/authenticated 권한 회수
--       → 표를 직접 읽거나 쓰는 길이 없습니다. 읽기는 위 두 함수(세션 토큰 확인)로만.
--     · 쓰기 함수는 만들지 않습니다. 새 회차는 이 파일처럼 SQL 편집기로만 추가합니다.
--  ■ 기존 데이터 영향: 기존 표·함수·행은 건드리지 않습니다(새 객체만 추가). 지난 회차는 지우지 않고 쌓입니다.
--  ■ 멱등: create ... if not exists, create or replace, 시드는 (content_key, period_start) 충돌 시 건너뜀
--  ■ 값 표기 — 영상에서 눈으로 읽은 값입니다. name_uncertain = true 는 철자가 불확실한 닉네임.
--     요신 토벌령 순위 1(저격단 · 직접 참여 · 6.55%)은 사용자가 보낸 보완 캡처(2026-11-29 12:08)에서 읽은 값. 캡처 해상도상 끝자리는 약간 흐립니다.
-- ============================================================================

create table if not exists private.content_runs (
  id            uuid primary key default gen_random_uuid(),
  content_key   text not null check (content_key in ('yosin','gyegye','mihok','singi')),
  period_start  date not null,
  period_end    date not null,
  best_stage    integer,
  best_score    integer,
  best_on       date,
  clan_rank     integer,
  total_count   integer,
  direct_count  integer,
  split_count   integer,
  source_note   text not null default '',
  created_at    timestamptz not null default now(),
  unique (content_key, period_start)
);

create table if not exists private.content_run_entries (
  id              bigserial primary key,
  run_id          uuid not null references private.content_runs (id) on delete cascade,
  rank            integer not null,
  nickname        text not null,
  join_type       text check (join_type in ('direct','split')),
  value           numeric,
  value_kind      text not null check (value_kind in ('pct','kills','points')),
  name_uncertain  boolean not null default false
);
create index if not exists content_run_entries_run_idx on private.content_run_entries (run_id, rank);

alter table private.content_runs        enable row level security;
alter table private.content_run_entries enable row level security;
revoke all on table private.content_runs        from public, anon, authenticated;
revoke all on table private.content_run_entries from public, anon, authenticated;
revoke all on sequence private.content_run_entries_id_seq from public, anon, authenticated;

create or replace function public.list_content_runs(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_actor private.session_actor := private.current_member(p_token);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'key', r.content_key,
             'period_start', r.period_start, 'period_end', r.period_end,
             'best_stage', r.best_stage, 'best_score', r.best_score, 'best_on', r.best_on,
             'clan_rank', r.clan_rank, 'total', r.total_count,
             'direct', r.direct_count, 'split', r.split_count,
             'listed', (select count(*) from private.content_run_entries e where e.run_id = r.id))
           order by r.content_key, r.period_start desc)
      from private.content_runs r), '[]'::jsonb);
end;
$fn$;

create or replace function public.get_content_run(p_token text, p_run uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_actor private.session_actor := private.current_member(p_token);
begin
  if p_run is null or not exists (select 1 from private.content_runs where id = p_run) then
    raise exception '그 회차를 찾을 수 없어요.' using errcode = 'P0002';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'rank', e.rank, 'name', e.nickname, 'type', e.join_type,
             'value', e.value, 'kind', e.value_kind, 'unsure', e.name_uncertain)
           order by e.rank, e.id)
      from private.content_run_entries e where e.run_id = p_run), '[]'::jsonb);
end;
$fn$;

revoke all on function public.list_content_runs(text) from public;
revoke all on function public.get_content_run(text, uuid) from public;
grant execute on function public.list_content_runs(text) to anon, authenticated;
grant execute on function public.get_content_run(text, uuid) to anon, authenticated;

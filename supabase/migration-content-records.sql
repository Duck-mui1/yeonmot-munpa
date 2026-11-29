-- ============================================================================
--  [적용됨 2026-11-29 12:21 KST, 사용자 승인] 문파컨텐츠 참여 기록 (요신 토벌령 · 결계지 방어 · 미혹의 정원 · 신기 쟁탈전)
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
-- ============================================================================
-- [초안 · 실행 금지] 첫 회차 시드 (migration-content-records.DRAFT.sql 다음에 실행)
--  · 닉네임·기여도는 영상에서 읽고 사용자가 확인했습니다 (WhatsApp 11/29 12:19:58). name_uncertain 은 모두 false 입니다.
-- ============================================================================
-- 첫 회차 데이터 (2026-11-29 사용자 제공 영상에서 읽은 값)
-- ============================================================================

-- 요신 토벌령 2026-11-18~2026-11-25
insert into private.content_runs (content_key, period_start, period_end, best_stage, best_score, best_on, clan_rank, total_count, direct_count, split_count, source_note)
values ('yosin', '2026-11-18', '2026-11-25', 12, 176625, '2026-11-23', null, 40, 23, 17, '사용자 제공 게임 영상(2026-11-29)에서 읽은 값')
on conflict (content_key, period_start) do nothing;
insert into private.content_run_entries (run_id, rank, nickname, join_type, value, value_kind, name_uncertain)
select r.id, v.rank, v.nickname, v.join_type, v.value, v.value_kind, v.unsure
  from private.content_runs r,
       (values
        (1, '저격단', 'direct', 6.55, 'pct', false),
        (2, '두상', 'direct', 5.72, 'pct', false),
        (3, '너굴남편', 'direct', 5.71, 'pct', false),
        (4, '노각', 'direct', 5.07, 'pct', false),
        (5, '소봉', 'direct', 5.07, 'pct', false),
        (6, '메가뮤츠', 'direct', 4.68, 'pct', false),
        (7, '절간', 'direct', 4.02, 'pct', false),
        (8, '누벨', 'direct', 3.95, 'pct', false),
        (9, 'Duck', 'direct', 3.88, 'pct', false),
        (10, '박혁', 'direct', 3.68, 'pct', false),
        (11, '너굴너굴', 'direct', 3.61, 'pct', false),
        (12, '모기채', 'split', 3.44, 'pct', false),
        (13, '사쿠진', 'direct', 3.4, 'pct', false),
        (14, '줄까말까', 'direct', 3.27, 'pct', false),
        (15, '피지배', 'direct', 3.14, 'pct', false),
        (16, '박달나라', 'direct', 2.46, 'pct', false),
        (17, '리마인', 'split', 2.32, 'pct', false),
        (18, '서우르', 'split', 2.19, 'pct', false),
        (19, '잔상술식', 'direct', 2.15, 'pct', false),
        (20, '꿀남', 'direct', 1.95, 'pct', false),
        (21, '절', 'split', 1.86, 'pct', false),
        (22, '안방마님', 'split', 1.85, 'pct', false),
        (23, '오라기', 'direct', 1.79, 'pct', false),
        (24, '잎새별', 'direct', 1.63, 'pct', false),
        (25, '이요올', 'split', 1.45, 'pct', false),
        (26, '깜짝상자', 'direct', 1.45, 'pct', false),
        (27, '수력', 'split', 1.4, 'pct', false),
        (28, '누리와보리', 'split', 1.36, 'pct', false),
        (29, '헌왕', 'split', 1.34, 'pct', false),
        (30, '피치몬', 'split', 1.31, 'pct', false),
        (31, '복치는토끼', 'split', 1.23, 'pct', false),
        (32, '치유x', 'split', 1.23, 'pct', false),
        (33, '가롱', 'direct', 1.19, 'pct', false),
        (34, '화이트데이', 'direct', 1.12, 'pct', false),
        (35, '푸르지옥', 'split', 0.91, 'pct', false),
        (36, '푸딩꽃', 'split', 0.81, 'pct', false),
        (37, '봄춘쓰벽', 'split', 0.71, 'pct', false),
        (38, '철근팔이소녀', 'direct', 0.69, 'pct', false),
        (39, '인공지구', 'split', 0.22, 'pct', false),
        (40, '똔똔이랑', 'split', 0.17, 'pct', false)
       ) as v(rank, nickname, join_type, value, value_kind, unsure)
 where r.content_key = 'yosin' and r.period_start = '2026-11-18'
   and not exists (select 1 from private.content_run_entries e where e.run_id = r.id);

-- 결계지 방어 2026-11-18~2026-11-25
insert into private.content_runs (content_key, period_start, period_end, best_stage, best_score, best_on, clan_rank, total_count, direct_count, split_count, source_note)
values ('gyegye', '2026-11-18', '2026-11-25', 13, 490700, '2026-11-23', null, 41, 27, 14, '사용자 제공 게임 영상(2026-11-29)에서 읽은 값')
on conflict (content_key, period_start) do nothing;
insert into private.content_run_entries (run_id, rank, nickname, join_type, value, value_kind, name_uncertain)
select r.id, v.rank, v.nickname, v.join_type, v.value, v.value_kind, v.unsure
  from private.content_runs r,
       (values
        (1, 'Duck', 'direct', 440, 'kills', false),
        (2, '절간', 'direct', 430, 'kills', false),
        (3, '누벨', 'direct', 400, 'kills', false),
        (4, '저격단', 'direct', 370, 'kills', false),
        (5, '노각', 'direct', 350, 'kills', false),
        (6, '두상', 'direct', 340, 'kills', false),
        (7, '이요올', 'direct', 330, 'kills', false),
        (8, '너굴너굴', 'direct', 320, 'kills', false),
        (8, '서우르', 'split', 320, 'kills', false),
        (8, '메가뮤츠', 'direct', 320, 'kills', false),
        (8, '모기채', 'direct', 320, 'kills', false),
        (12, '꿀남', 'direct', 300, 'kills', false),
        (12, '줄까말까', 'direct', 300, 'kills', false),
        (12, '사쿠진', 'direct', 300, 'kills', false),
        (15, '누리와보리', 'split', 280, 'kills', false),
        (16, '복치는토끼', 'split', 270, 'kills', false),
        (17, '절', 'split', 260, 'kills', false),
        (17, '너굴남편', 'direct', 260, 'kills', false),
        (17, '가롱', 'direct', 260, 'kills', false),
        (20, '화이트데이', 'direct', 250, 'kills', false),
        (21, '잎새별', 'direct', 240, 'kills', false),
        (21, '오라기', 'direct', 240, 'kills', false),
        (23, '수력', 'split', 230, 'kills', false),
        (24, '박달나라', 'direct', 220, 'kills', false),
        (24, '헌왕', 'split', 220, 'kills', false),
        (26, '소봉', 'direct', 200, 'kills', false),
        (26, '심쿵이형아', 'direct', 200, 'kills', false),
        (28, '치유x', 'split', 180, 'kills', false),
        (29, '리마인', 'split', 170, 'kills', false),
        (29, '잔상술식', 'direct', 170, 'kills', false),
        (31, '박혁', 'direct', 160, 'kills', false),
        (31, '푸딩꽃', 'split', 160, 'kills', false),
        (31, '피치몬', 'split', 160, 'kills', false),
        (34, '봄춘쓰벽', 'direct', 130, 'kills', false),
        (35, '푸르지옥', 'split', 110, 'kills', false),
        (36, '똔똔이랑', 'split', 90, 'kills', false),
        (37, '깜짝상자', 'direct', 80, 'kills', false),
        (37, '철근팔이소녀', 'direct', 80, 'kills', false),
        (39, '안방마님', 'split', 60, 'kills', false),
        (40, '피지배', 'direct', 50, 'kills', false),
        (41, '인공지구', 'split', 30, 'kills', false)
       ) as v(rank, nickname, join_type, value, value_kind, unsure)
 where r.content_key = 'gyegye' and r.period_start = '2026-11-18'
   and not exists (select 1 from private.content_run_entries e where e.run_id = r.id);

-- 미혹의 정원 2026-11-22~2026-11-29
insert into private.content_runs (content_key, period_start, period_end, best_stage, best_score, best_on, clan_rank, total_count, direct_count, split_count, source_note)
values ('mihok', '2026-11-22', '2026-11-29', null, null, null, 2, 37, null, null, '사용자 제공 게임 영상(2026-11-29)에서 읽은 값')
on conflict (content_key, period_start) do nothing;
insert into private.content_run_entries (run_id, rank, nickname, join_type, value, value_kind, name_uncertain)
select r.id, v.rank, v.nickname, v.join_type, v.value, v.value_kind, v.unsure
  from private.content_runs r,
       (values
        (1, '메가뮤츠', null, 60, 'points', false),
        (2, '마법o', null, 40, 'points', false),
        (3, 'Duck', null, 30, 'points', false),
        (3, '리마인', null, 30, 'points', false),
        (3, '박혁', null, 30, 'points', false),
        (3, '박달나라', null, 30, 'points', false),
        (3, '푸딩꽃', null, 30, 'points', false),
        (3, '복치는토끼', null, 30, 'points', false),
        (9, '소봉', null, 20, 'points', false),
        (9, '잎새별', null, 20, 'points', false),
        (9, '줄까말까', null, 20, 'points', false),
        (9, '모기채', null, 20, 'points', false),
        (9, '오라기', null, 20, 'points', false),
        (9, '화이트데이', null, 20, 'points', false),
        (9, '줴줴이야이', null, 20, 'points', false),
        (16, '두상', null, 10, 'points', false),
        (16, '꿀남', null, 10, 'points', false),
        (16, '절', null, 10, 'points', false),
        (16, '피지배', null, 10, 'points', false),
        (16, '치유x', null, 10, 'points', false),
        (16, '피치몬', null, 10, 'points', false),
        (16, '수력', null, 10, 'points', false),
        (16, '그믐하루', null, 10, 'points', false),
        (24, '저격단', null, 0, 'points', false),
        (24, '깜짝상자', null, 0, 'points', false),
        (24, '노각', null, 0, 'points', false),
        (24, '푸르지옥', null, 0, 'points', false),
        (24, '절간', null, 0, 'points', false),
        (24, '이요올', null, 0, 'points', false),
        (24, '브레드', null, 0, 'points', false),
        (24, '헌왕', null, 0, 'points', false),
        (24, '가롱', null, 0, 'points', false),
        (24, '사쿠진', null, 0, 'points', false),
        (24, '봄춘쓰벽', null, 0, 'points', false),
        (24, '철근팔이소녀', null, 0, 'points', false),
        (24, '인공지구', null, 0, 'points', false),
        (24, '똔똔이랑', null, 0, 'points', false)
       ) as v(rank, nickname, join_type, value, value_kind, unsure)
 where r.content_key = 'mihok' and r.period_start = '2026-11-22'
   and not exists (select 1 from private.content_run_entries e where e.run_id = r.id);

-- 신기 쟁탈전 2026-11-21~2026-11-28
insert into private.content_runs (content_key, period_start, period_end, best_stage, best_score, best_on, clan_rank, total_count, direct_count, split_count, source_note)
values ('singi', '2026-11-21', '2026-11-28', null, null, null, 4, 40, null, null, '사용자 제공 게임 영상(2026-11-29)에서 읽은 값')
on conflict (content_key, period_start) do nothing;
insert into private.content_run_entries (run_id, rank, nickname, join_type, value, value_kind, name_uncertain)
select r.id, v.rank, v.nickname, v.join_type, v.value, v.value_kind, v.unsure
  from private.content_runs r,
       (values
        (1, '저격단', null, 575, 'points', false),
        (2, '피지배', null, 400, 'points', false),
        (3, '누벨', null, 375, 'points', false),
        (3, '노각', null, 375, 'points', false),
        (3, '절', null, 375, 'points', false),
        (3, '심쿵이형아', null, 375, 'points', false),
        (7, '소봉', null, 350, 'points', false),
        (7, '서우르', null, 350, 'points', false),
        (7, '메가뮤츠', null, 350, 'points', false),
        (7, '사쿠진', null, 350, 'points', false),
        (7, '줴줴이야이', null, 350, 'points', false),
        (12, '박혁', null, 325, 'points', false),
        (12, '모기채', null, 325, 'points', false),
        (14, '리마인', null, 300, 'points', false),
        (14, '망고찹쌀떡', null, 300, 'points', false),
        (14, '박달나라', null, 300, 'points', false),
        (14, '헌왕', null, 300, 'points', false),
        (14, '너굴남편', null, 300, 'points', false),
        (19, 'Duck', null, 275, 'points', false),
        (19, '깜짝상자', null, 275, 'points', false),
        (19, '푸르지옥', null, 275, 'points', false),
        (19, '브레드', null, 275, 'points', false),
        (19, '피치몬', null, 275, 'points', false),
        (19, '화이트데이', null, 275, 'points', false),
        (25, '두상', null, 250, 'points', false),
        (25, '마법o', null, 250, 'points', false),
        (25, '치유x', null, 250, 'points', false),
        (28, '잎새별', null, 225, 'points', false),
        (28, '안방마님', null, 225, 'points', false),
        (28, '꿀남', null, 225, 'points', false),
        (28, '절간', null, 225, 'points', false),
        (28, '줄까말까', null, 225, 'points', false),
        (28, '수력', null, 225, 'points', false),
        (28, '오라기', null, 225, 'points', false),
        (35, '너굴너굴', null, 200, 'points', false),
        (35, '이요올', null, 200, 'points', false),
        (35, '잔상술식', null, 200, 'points', false),
        (35, '철근팔이소녀', null, 200, 'points', false),
        (39, '푸딩꽃', null, 150, 'points', false),
        (40, '똔똔이랑', null, 0, 'points', false)
       ) as v(rank, nickname, join_type, value, value_kind, unsure)
 where r.content_key = 'singi' and r.period_start = '2026-11-21'
   and not exists (select 1 from private.content_run_entries e where e.run_id = r.id);

-- 확인: 회차별 줄 수 (요신 40/40 · 결계 41/41 · 미혹 37/37 · 신기 40/40 이어야 합니다)
select r.content_key, r.period_start, r.total_count as header_total, count(e.id) as listed
  from private.content_runs r left join private.content_run_entries e on e.run_id = r.id
 group by r.id order by r.content_key;

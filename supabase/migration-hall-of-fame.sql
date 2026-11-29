-- ============================================================================
-- 🏆 명예의 전당 (v92) — 게임별 TOP5 기록 보관 + 주차별 조회
--
--   · 포인트(1단계) SQL 과 완전히 분리된 파일입니다. 포인트·지급·잔액은 건드리지 않습니다.
--   · 만드는 것
--       private.hall_of_fame_weeks    — 주차 한 줄(이름·집계 기준·집계 시각)
--       private.hall_of_fame_entries  — 주차 × 게임 × 순위 기록(그때의 닉네임·점수를 복사해 보존)
--       public.list_hall_of_fame_weeks(p_token)            — 주차 목록
--       public.get_hall_of_fame(p_token, p_week_key)       — 한 주차의 게임별 TOP5
--   · 첫 기록(11월 5주차): 이 파일을 실행하는 순간의 "현재 누적 최고 기록"으로 게임별 TOP5 를 한 번 복사합니다.
--       → 엄밀한 주간 기록이 아니라 누적 최고점 기준 첫 기록입니다(화면에도 그렇게 표시).
--       → 순위 규칙은 문파 랭킹과 같습니다(점수 높은 순, 같으면 먼저 올린 사람이 위, 활성 문파원만).
--   · 멱등: 다시 실행해도 같은 주차(2026-11-w5)는 덮어쓰지 않습니다(기록 보존).
--   · 읽기 권한: 로그인한 문파원만. 되돌리기: migration-hall-of-fame-ROLLBACK.sql
-- ============================================================================

do $$
begin
  if to_regclass('private.members') is null
     or to_regprocedure('private.current_member(text)') is null
     or to_regclass('private.gyeongdan_scores') is null
     or to_regclass('private.sinsupang_scores') is null
     or to_regclass('private.sinsumoa_scores') is null
     or to_regclass('private.survival_scores') is null then
    raise exception '명예의 전당에 필요한 표(문파원 · 미니게임 4종 점수)가 아직 없습니다. 미니게임 마이그레이션을 먼저 실행해 주세요.';
  end if;
end $$;

create table if not exists private.hall_of_fame_weeks (
  id           uuid primary key default gen_random_uuid(),
  week_key     text not null unique check (char_length(week_key) between 3 and 40),
  label        text not null check (char_length(label) between 1 and 40),
  period_start date,
  period_end   date,
  basis        text not null default 'weekly' check (basis in ('weekly', 'cumulative_first')),
  captured_at  timestamptz not null default now(),
  note         text check (note is null or char_length(note) <= 300)
);

create table if not exists private.hall_of_fame_entries (
  id          bigint generated always as identity primary key,
  week_id     uuid not null references private.hall_of_fame_weeks (id) on delete cascade,
  game        text not null check (game in ('gyeongdan', 'sinsupang', 'sinsumoa', 'survival')),
  rank_no     integer not null check (rank_no between 1 and 5),
  member_id   uuid references private.members (id) on delete set null,
  nickname    text not null,
  score       integer not null check (score >= 0),
  extra       integer,
  achieved_at timestamptz
);

create index if not exists hall_of_fame_entries_week_idx
  on private.hall_of_fame_entries (week_id, game, rank_no);

alter table private.hall_of_fame_weeks enable row level security;
alter table private.hall_of_fame_entries enable row level security;
revoke all on table private.hall_of_fame_weeks from public, anon, authenticated;
revoke all on table private.hall_of_fame_entries from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 조회 RPC (문파원 로그인 필요)
-- ---------------------------------------------------------------------------
create or replace function public.list_hall_of_fame_weeks(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor private.session_actor := private.current_member(p_token);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'week_key', w.week_key, 'label', w.label,
             'period_start', w.period_start, 'period_end', w.period_end,
             'basis', w.basis, 'captured_at', w.captured_at, 'note', w.note
           ) order by w.captured_at desc, w.week_key desc)
      from private.hall_of_fame_weeks w
  ), '[]'::jsonb);
end;
$fn$;

create or replace function public.get_hall_of_fame(p_token text, p_week_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_week  private.hall_of_fame_weeks;
  v_games jsonb;
begin
  select * into v_week from private.hall_of_fame_weeks where week_key = p_week_key;
  if not found then
    raise exception '그 주차 기록을 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  select coalesce(jsonb_object_agg(g.game, g.items), '{}'::jsonb)
    into v_games
    from (
      select e.game,
             jsonb_agg(jsonb_build_object(
               'rank', e.rank_no, 'member_id', e.member_id, 'nickname', e.nickname,
               'avatar', m.avatar, 'score', e.score, 'extra', e.extra,
               'achieved_at', e.achieved_at
             ) order by e.rank_no, e.nickname) as items
        from private.hall_of_fame_entries e
        left join private.members m on m.id = e.member_id
       where e.week_id = v_week.id
       group by e.game
    ) g;

  return jsonb_build_object(
    'week', jsonb_build_object(
      'week_key', v_week.week_key, 'label', v_week.label,
      'period_start', v_week.period_start, 'period_end', v_week.period_end,
      'basis', v_week.basis, 'captured_at', v_week.captured_at, 'note', v_week.note),
    'games', v_games);
end;
$fn$;

revoke all on function public.list_hall_of_fame_weeks(text) from public;
grant execute on function public.list_hall_of_fame_weeks(text) to anon, authenticated;
revoke all on function public.get_hall_of_fame(text, text) from public;
grant execute on function public.get_hall_of_fame(text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 첫 기록: 2026년 11월 5주차 = 지금까지의 누적 최고 기록 (한 번만, 있으면 건너뜀)
-- ---------------------------------------------------------------------------
do $seed$
declare
  v_week uuid;
begin
  insert into private.hall_of_fame_weeks (week_key, label, basis, note)
  values ('2026-11-w5', '11월 5주차', 'cumulative_first',
          '첫 기록이에요. 주간 기록이 아니라 지금까지 쌓인 최고 점수 기준이에요.')
  on conflict (week_key) do nothing
  returning id into v_week;

  if v_week is null then
    raise notice '2026-11-w5 기록이 이미 있어 그대로 둡니다(덮어쓰지 않음).';
    return;
  end if;

  insert into private.hall_of_fame_entries (week_id, game, rank_no, member_id, nickname, score, extra, achieved_at)
  select v_week, r.game, r.rank_no, r.member_id, r.nickname, r.score, r.extra, r.achieved_at
    from (
      select 'gyeongdan'::text as game, m.id as member_id, m.nickname, g.best_score as score, g.max_tier as extra, g.updated_at as achieved_at,
             rank() over (order by g.best_score desc, g.updated_at asc)::int as rank_no
        from private.gyeongdan_scores g join private.members m on m.id = g.member_id where m.status = 'active'
      union all
      select 'sinsupang', m.id, m.nickname, g.best_score, g.best_combo, g.updated_at,
             rank() over (order by g.best_score desc, g.updated_at asc)::int
        from private.sinsupang_scores g join private.members m on m.id = g.member_id where m.status = 'active'
      union all
      select 'sinsumoa', m.id, m.nickname, g.best_score, g.best_combo, g.updated_at,
             rank() over (order by g.best_score desc, g.updated_at asc)::int
        from private.sinsumoa_scores g join private.members m on m.id = g.member_id where m.status = 'active'
      union all
      select 'survival', m.id, m.nickname, g.best_score, null::int, g.updated_at,
             rank() over (order by g.best_score desc, g.updated_at asc)::int
        from private.survival_scores g join private.members m on m.id = g.member_id where m.status = 'active'
    ) r
   where r.rank_no <= 5 and r.score > 0;
end
$seed$;

do $$
begin
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in ('list_hall_of_fame_weeks', 'get_hall_of_fame')) <> 2 then
    raise exception '명예의 전당 함수가 2개가 아닙니다. 이 파일을 처음부터 다시 실행해 주세요.';
  end if;
end $$;

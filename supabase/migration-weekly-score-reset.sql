-- v93: 점수 초기화(1회·매주 월요일 00:00 KST) 함수 + 기기 표시 정합용 초기화 번호 RPC + pg_cron 예약
-- 라이브에는 2026-11-30 01:47 에 적용됨(사용자 승인). 포인트/마이홈/아바타/출석 표는 건드리지 않습니다.
-- 점수 초기화 1회 실행 (초안, 라이브 미적용)
-- 순서: 잠금 -> 직전 TOP5 보관 -> 전체 사본 -> 개수 검증 -> 초기화 -> 사후 검증. 하나라도 틀리면 전부 취소(아무것도 안 바뀜).
-- 포인트/마이홈/아바타/출석 표는 건드리지 않아요. 게스트 점수 표도 건드리지 않아요.
-- 주차 키가 이미 있으면(예: 2026-11-w5) 덮어쓰지 않고 현재 TOP5 와 정확히 같을 때만 재사용, 다르면 중단. 없으면 새로 저장.
set lock_timeout = '10s';
set statement_timeout = '60s';

create table if not exists private.score_reset_log (
  batch_key   text primary key,
  executed_at timestamptz not null default now(),
  detail      jsonb not null
);
create table if not exists private.score_reset_backup (
  id          bigint generated always as identity primary key,
  batch_key   text not null references private.score_reset_log (batch_key),
  game        text not null check (game in ('gyeongdan','sinsupang','sinsumoa','survival')),
  member_id   uuid not null,
  best_score  integer not null,
  extra       integer,
  updated_at  timestamptz not null
);
alter table private.score_reset_log enable row level security;
alter table private.score_reset_backup enable row level security;
revoke all on table private.score_reset_log, private.score_reset_backup from public, anon, authenticated;


-- 구버전(4개 인자) 함수 교체. 이미 실행된 batch 기록은 그대로 둡니다.
drop function if exists private.close_scores_and_reset(text,text,text,text);
create or replace function private.close_scores_and_reset(p_batch text, p_week_key text, p_label text, p_note text, p_start date default null, p_end date default null, p_boundary timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '10s' set statement_timeout = '60s' as $fn$
declare
  v_week uuid; g text; v_post bigint; n_src int; n_bak int; n_hof int; n_exp int; n_after int; v_detail jsonb := '{}'::jsonb;
begin
  if coalesce(btrim(p_batch),'') = '' or coalesce(btrim(p_week_key),'') = '' then raise exception '키가 비었어요.'; end if;
  lock table private.gyeongdan_scores, private.sinsupang_scores, private.sinsumoa_scores, private.survival_scores in exclusive mode;
  if exists (select 1 from private.score_reset_log where batch_key = p_batch) then raise exception '이미 실행된 batch 예요(중복 실행 차단): %', p_batch; end if;

  insert into private.score_reset_log (batch_key, detail) values (p_batch, '{}'::jsonb);
  insert into private.score_reset_backup (batch_key, game, member_id, best_score, extra, updated_at)
    select p_batch, 'gyeongdan', member_id, best_score, max_tier, updated_at from private.gyeongdan_scores
    union all select p_batch, 'sinsupang', member_id, best_score, best_combo, updated_at from private.sinsupang_scores
    union all select p_batch, 'sinsumoa', member_id, best_score, best_combo, updated_at from private.sinsumoa_scores
    union all select p_batch, 'survival', member_id, best_score, null, updated_at from private.survival_scores;

  select id into v_week from private.hall_of_fame_weeks where week_key = p_week_key;
  create temp table _top on commit drop as
  select r.game, r.rank_no, r.member_id, r.nickname, r.score, r.extra, r.achieved_at from (
    select 'gyeongdan'::text game, m.id member_id, m.nickname, g.best_score score, g.max_tier::int extra, g.updated_at achieved_at, rank() over (order by g.best_score desc, g.updated_at asc)::int rank_no
      from private.gyeongdan_scores g join private.members m on m.id=g.member_id where m.status='active'
    union all select 'sinsupang', m.id, m.nickname, g.best_score, g.best_combo::int, g.updated_at, rank() over (order by g.best_score desc, g.updated_at asc)::int
      from private.sinsupang_scores g join private.members m on m.id=g.member_id where m.status='active'
    union all select 'sinsumoa', m.id, m.nickname, g.best_score, g.best_combo::int, g.updated_at, rank() over (order by g.best_score desc, g.updated_at asc)::int
      from private.sinsumoa_scores g join private.members m on m.id=g.member_id where m.status='active'
    union all select 'survival', m.id, m.nickname, g.best_score, null::int, g.updated_at, rank() over (order by g.best_score desc, g.updated_at asc)::int
      from private.survival_scores g join private.members m on m.id=g.member_id where m.status='active'
  ) r where r.rank_no <= 5 and r.score > 0;
  if v_week is null then
    insert into private.hall_of_fame_weeks (week_key, label, period_start, period_end, basis, note) values (p_week_key, p_label, p_start, p_end, case when p_start is null then 'cumulative_first' else 'weekly' end, p_note) returning id into v_week;
    insert into private.hall_of_fame_entries (week_id, game, rank_no, member_id, nickname, score, extra, achieved_at)
      select v_week, game, rank_no, member_id, nickname, score, extra, achieved_at from _top;
  else
    -- 이미 있는 주차: 덮어쓰지 않고, 현재 TOP5 와 (게임, 순위, 회원, 점수)가 정확히 같을 때만 그대로 재사용
    if exists (select 1 from (select game, rank_no, member_id, score from _top except select game, rank_no, member_id, score from private.hall_of_fame_entries where week_id = v_week) a)
       or exists (select 1 from (select game, rank_no, member_id, score from private.hall_of_fame_entries where week_id = v_week except select game, rank_no, member_id, score from _top) b) then
      raise exception '기존 주차(%) 기록이 현재 TOP5 와 달라요. 덮어쓰지 않고 중단해요.', p_week_key;
    end if;
  end if;

  -- 검증 1: 사본 행 수 = 원본 행 수 (게임별), 2: 보관 TOP5 1위 점수 = 원본 최고(활성 회원) 점수
  foreach g in array array['gyeongdan','sinsupang','sinsumoa','survival'] loop
    execute format('select count(*) from private.%I', g || '_scores') into n_src;
    select count(*) into n_bak from private.score_reset_backup where batch_key = p_batch and game = g;
    if n_src <> n_bak then raise exception '사본 행 수가 달라요: % src=% bak=%', g, n_src, n_bak; end if;
    select count(*) into n_hof from private.hall_of_fame_entries where week_id = v_week and game = g;
    execute format('select count(*) from (select rank() over (order by s.best_score desc, s.updated_at asc) rk, s.best_score from private.%I s join private.members m on m.id=s.member_id where m.status=''active'') t where rk <= 5 and t.best_score > 0', g || '_scores') into n_exp;
    if n_hof <> n_exp then raise exception 'TOP5 행 수가 달라요: % hof=% expected=%', g, n_hof, n_exp; end if;
    v_detail := v_detail || jsonb_build_object(g, jsonb_build_object('rows_backed_up', n_bak, 'top_rows_saved', n_hof));
  end loop;

  v_post := case when p_boundary is null then null else
    (select count(*) from private.gyeongdan_scores where updated_at >= p_boundary)+(select count(*) from private.sinsupang_scores where updated_at >= p_boundary)+(select count(*) from private.sinsumoa_scores where updated_at >= p_boundary)+(select count(*) from private.survival_scores where updated_at >= p_boundary) end;
  v_detail := v_detail || jsonb_build_object('rows_updated_after_boundary', v_post);
  delete from private.gyeongdan_scores; delete from private.sinsupang_scores; delete from private.sinsumoa_scores; delete from private.survival_scores;

  select (select count(*) from private.gyeongdan_scores)+(select count(*) from private.sinsupang_scores)+(select count(*) from private.sinsumoa_scores)+(select count(*) from private.survival_scores) into n_after;
  if n_after <> 0 then raise exception '초기화 후에도 점수가 남았어요: %', n_after; end if;
  update private.score_reset_log set detail = v_detail || jsonb_build_object('week_key', p_week_key) where batch_key = p_batch;
  return v_detail;
end $fn$;
revoke all on function private.close_scores_and_reset(text,text,text,text,date,date,timestamptz) from public, anon, authenticated;

-- 매주 월요일 00:00(KST) 정기 실행. 같은 주에 여러 번 불려도 한 번만 실행(batch 키 = 그 월요일 날짜).
-- 저장 키/표시는 실제 날짜 범위(월~일)로 만들어서 '몇 월 몇 주차' 계산 규칙과 분리합니다.
create or replace function private.weekly_close_and_reset(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  v_mon_ts timestamptz;
  v_mon date; v_start date; v_end date; v_batch text; v_key text; v_label text; r jsonb;
begin
  v_mon := (date_trunc('week', p_now at time zone 'Asia/Seoul'))::date;      -- 이번 주 월요일(KST)
  v_mon_ts := (v_mon::text || ' 00:00:00+09')::timestamptz;
  v_start := v_mon - 7; v_end := v_mon - 1;                                    -- 방금 끝난 주 월~일
  v_batch := 'weekly-' || to_char(v_mon, 'YYYYMMDD');
  v_key   := 'wk-' || to_char(v_start, 'YYYYMMDD');
  v_label := to_char(v_start, 'FMMM/FMDD') || '~' || to_char(v_end, 'FMMM/FMDD') || ' 주';
  if exists (select 1 from private.score_reset_log where batch_key = v_batch) then
    return jsonb_build_object('skipped', true, 'reason', 'already_done', 'batch', v_batch);
  end if;
  if p_now < v_mon_ts or p_now > v_mon_ts + interval '1 hour' then
    raise exception '월요일 00:00~01:00(KST) 밖이라 자동 초기화를 하지 않아요(수동 확인 필요): %', p_now;
  end if;
  r := private.close_scores_and_reset(v_batch, v_key, v_label, '매주 월요일 00:00 자동 기록(그 주 월~일 점수).', v_start, v_end, v_mon_ts);
  return r || jsonb_build_object('batch', v_batch, 'week_key', v_key, 'label', v_label);
end $fn$;
revoke all on function private.weekly_close_and_reset(timestamptz) from public, anon, authenticated;

-- 기기 표시 정합용: 가장 최근 초기화 번호(로그인한 문파원만). 클라이언트가 바뀌면 이 기기의 옛 '내 최고'를 한 번 지웁니다.
create or replace function public.get_score_epoch(p_token text)
returns text language plpgsql stable security definer set search_path = '' as $fn$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  return (select batch_key from private.score_reset_log order by executed_at desc, batch_key desc limit 1);
end $fn$;
revoke all on function public.get_score_epoch(text) from public;
grant execute on function public.get_score_epoch(text) to anon, authenticated;

-- 예약(UTC 일요일 15:00 = 월요일 00:00 KST, 재시도 00:10·00:30은 이미 끝났으면 건너뜀)
create extension if not exists pg_cron;
select cron.schedule('weekly-score-reset', '0 15 * * 0', $$select private.weekly_close_and_reset()$$);
select cron.schedule('weekly-score-reset-retry1', '10 15 * * 0', $$select private.weekly_close_and_reset()$$);
select cron.schedule('weekly-score-reset-retry2', '30 15 * * 0', $$select private.weekly_close_and_reset()$$);

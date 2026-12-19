-- ============================================================================
--  연못 (Yeonmot Munpa) · '🔨 연못 두더지 뿅' 마이그레이션 (12/20)
--    파일 이름: supabase/migration-mole-game.sql
--
--  ■ 무엇을 하나 — 새 미니게임 '연못 두더지 뿅'(game_id = 'mole')을 다른 미니게임과
--     똑같이 문파 랭킹 · 명예의 전당 · 주간 보상에 연결합니다.
--     1) private.mole_scores — 문파원마다 이번 주 최고 점수 한 줄(best_score, best_combo)
--     2) public.submit_mole_score(p_token, p_score, p_combo)
--          최고 기록일 때만 갱신 + 주간 달성 구간 보상 대기열(private.queue_game_weekly)에 연결
--          구간: 3,000 · 6,000 · 10,000 · 15,000 · 25,000점 → 구간마다 500P(주 1회 · 최대 2,500P)
--     3) public.list_mole_ranking(p_token, p_limit = 20) — 주간 문파 랭킹
--     4) 게임 CHECK 제약 확장 — hall_of_fame_entries · rank_payouts · score_reset_backup ·
--        game_weekly_pending 등 라이브에 있는 game 허용 목록 CHECK에 'mole' 추가
--     5) public.myhome_game_rewards — 구간표 ✓ 표시에 'mole' 포함 (duckrun·bobble 포함 라이브 목록 기준)
--     6) private.archive_mole_hof() — 매주 월요일 00:00(KST) 지난 주 TOP5를 명예의 전당에 보관하고
--        mole_scores를 비웁니다. 명예의 전당 저장 뒤 월요일 04:00 KST 주간 순위 포인트 지급
--        (private.weekly_rank_payout)이 다른 게임과 같은 방식으로 1~5위를 지급합니다.
--        (라이브 close_scores_and_reset은 손대지 않고, 보글 배틀처럼 00:05/00:15/00:35 KST에 따로 돕니다)
--     7) private.queue_game_weekly 보완 안내 — 라이브의 게임별 구간표 case 문에
--        `when 'mole' then array[3000, 6000, 10000, 15000, 25000]` 분기가 반드시 있어야 합니다.
--        (12/20 오팅이가 라이브 DB에 반영 완료 · 자세한 안내는 아래 ②-보완 블록)
--     8) 12/20 05:52 라이브 보완(오팅이) — submit_mole_score 안의 queue_game_weekly 호출
--        3번째 인자를 보상액(v_total)이 아니라 원점수(v_best)로 정정. 3번째 인자는 보상액이
--        아니라 원점수 자리라서, 보상액(500~2,500)을 넘기면 구간표(3,000~25,000점)에 한 번도
--        닿지 않아 주간 구간 보상이 0건이 되던 문제를 고쳤습니다. 이 파일에 반영됨.
--        ※ 라이브 private.weekly_rank_payout 의 주간 참가상(100P) 참가자 합집합 보완은
--           live 전용 수정으로 이 파일에는 포함되지 않습니다(이 파일은 weekly_rank_payout을
--           새로 만들거나 덮지 않음 · 별도 수정 파일은 저장소에 아직 없음).
--
--  ■ 실행: Supabase 대시보드 → SQL Editor → 이 파일 전체를 붙여 넣고 Run (여러 번 실행해도 안전)
--    ※ 이 파일은 라이브 DB의 기존 함수(close_scores_and_reset, weekly_rank_payout, queue_game_weekly)를
--       새로 만들거나 덮지 않습니다.
--  ■ 롤백: supabase/migration-mole-game-ROLLBACK.sql
-- ============================================================================

-- 0) 이미 설치된 DB인지 확인
do $$
begin
  if to_regclass('private.members') is null
     or to_regprocedure('private.current_member(text)') is null then
    raise exception '연못 DB가 아직 준비되지 않았습니다. 먼저 supabase/schema.sql 을 실행해 주세요.';
  end if;
end $$;


-- ============================================================================
-- ① private.mole_scores — 한 사람당 한 줄, 이번 주 최고 기록
-- ============================================================================
create table if not exists private.mole_scores (
  member_id  uuid primary key references private.members (id) on delete cascade,
  best_score integer not null default 0
               constraint mole_scores_score_range check (best_score between 0 and 100000000),
  best_combo smallint not null default 0
               constraint mole_scores_combo_range check (best_combo between 0 and 9999),
  updated_at timestamptz not null default now()
);

comment on table private.mole_scores is '연못 두더지 뿅 주간 문파 랭킹 — 문파원마다 이번 주 최고 점수 한 줄. 매주 월요일 00:05 KST에 명예의 전당 보관 뒤 비웁니다.';
comment on column private.mole_scores.best_combo is '그 문파원이 한 판에서 이어 간 가장 높은 콤보.';

create index if not exists mole_scores_best_idx
  on private.mole_scores (best_score desc, updated_at asc);

alter table private.mole_scores enable row level security;
revoke all on table private.mole_scores from public, anon, authenticated;


-- ============================================================================
-- ② 게임 CHECK 제약 확장 — 기존 허용 목록에 'mole'만 추가
--    (hall_of_fame_entries · rank_payouts · score_reset_backup · game_weekly_pending 등)
-- ============================================================================
do $fix$
declare
  r record;
  m text;
  vals text[];
  def_list text;
begin
  for r in
    select c.conrelid::regclass as tbl,
           c.conname,
           pg_get_constraintdef(c.oid) as def
      from pg_constraint c
     where c.contype = 'c'
       and c.connamespace = 'private'::regnamespace
       and pg_get_constraintdef(c.oid) ilike '%game%'
       and pg_get_constraintdef(c.oid) ilike '%''gyeongdan''%'
  loop
    vals := array[]::text[];
    for m in select (regexp_matches(r.def, '''([a-z_]+)''', 'g'))[1] loop
      if not (m = any (vals)) then vals := vals || m; end if;
    end loop;
    if 'mole' = any (vals) then
      continue;
    end if;
    vals := vals || 'mole'::text;   -- text[] || 타입 없는 리터럴은 배열 리터럴로 해석돼 22P02(malformed array literal)가 나므로 ::text 필수
    select string_agg(quote_literal(x) || '::text', ', ' order by x) into def_list from unnest(vals) x;
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I check (game = any (array[%s]))', r.tbl, r.conname, def_list);
    raise notice '게임 CHECK 확장: %.% → %', r.tbl, r.conname, def_list;
  end loop;
end $fix$;


-- ============================================================================
-- ②-보완) 라이브 private.queue_game_weekly — 'mole' 구간표 분기 안내 (필수)
--   라이브 private.queue_game_weekly(uuid, text, integer) 는 게임별 주간 달성 구간표를
--   case 문으로 들고 있습니다(다른 게임 구간표는 그대로 유지):
--       case p_game
--         when 'gyeongdan' then array[...]
--         ...
--         when 'mole' then array[3000, 6000, 10000, 15000, 25000]   ← 이 분기가 반드시 있어야 함
--         else raise exception 'queue_game_weekly: 모르는 게임이에요: %', p_game;
--       end case
--   'mole' 분기가 없으면 submit_mole_score 안에서 queue_game_weekly 호출이
--   `queue_game_weekly: 모르는 게임이에요: mole` 로 실패합니다. 그런데 그 오류는 함수 안의
--   `exception when others` 가 warning 으로 삼키기 때문에 점수·랭킹은 저장되지만
--   주간 구간 보상(3,000 · 6,000 · 10,000 · 15,000 · 25,000점 → 구간마다 500P · 최대 2,500P)은
--   조용히 빠집니다.
--
--   · 라이브 DB: 12/20 오팅이가 위 `when 'mole' then array[3000, 6000, 10000, 15000, 25000]` 한 줄을
--     넣어 보완했습니다(이미 반영 완료 · 이 파일을 라이브 DB에 다시 실행할 필요 없음).
--   · 이 파일은 private.queue_game_weekly 본문을 새로 만들거나 덮지 않습니다.
--     (기존 게임 구간표와 다른 함수 본문을 건드리지 않기 위해서입니다)
--   · 새 DB에 이 파일을 처음부터 실행할 때는 queue_game_weekly 정의에 그 'mole' 분기가 있는지
--     먼저 확인해 주세요. 아래 확인 블록은 그 분기가 보이지 않으면 WARNING 만 남기고 실행을 막지 않습니다.
-- ============================================================================
do $queue_chk$
declare
  v_oid   oid;
  v_src   text;
  v_found integer := 0;
  v_has_mole boolean := false;
begin
  for v_oid in
    select p.oid
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private'
       and p.proname = 'queue_game_weekly'
  loop
    v_found := v_found + 1;
    v_src := pg_get_functiondef(v_oid);
    if v_src ~* 'when\s+''mole''\s+then\s+array\s*\[\s*3000\s*,\s*6000\s*,\s*10000\s*,\s*15000\s*,\s*25000\s*\]' then
      v_has_mole := true;
    end if;
  end loop;
  if v_found = 0 then
    raise notice 'private.queue_game_weekly 함수가 없어 확인을 건너뜁니다(주간 구간 보상 대기열은 아직 연결되지 않음).';
  elsif v_has_mole then
    raise notice 'private.queue_game_weekly — mole 구간표 분기 확인 OK (array[3000, 6000, 10000, 15000, 25000])';
  else
    raise warning 'private.queue_game_weekly 에 mole 구간표 분기가 보이지 않습니다. case 문에 `when ''mole'' then array[3000, 6000, 10000, 15000, 25000]` 한 줄이 없으면 두더지 뿅 주간 구간 보상이 warning으로 삼켜져 조용히 지급되지 않습니다. 먼저 그 한 줄을 넣어 주세요.';
  end if;
end $queue_chk$;


-- ============================================================================
-- ③ 점수 올리기 — 최고 기록일 때만 갱신 + 주간 구간 보상 대기열
-- ============================================================================
create or replace function public.submit_mole_score(
  p_token text,
  p_score integer,
  p_combo integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor   private.session_actor := private.current_member(p_token);
  v_prev    private.mole_scores;
  v_best    integer;
  v_combo   smallint;
  v_new     boolean := false;
  v_rank    integer;
  v_tier    integer := 0;
  v_total   integer := 0;
  v_week    date;
  v_before  integer := 0;
  v_after   integer := 0;
  v_reward  integer := 0;
begin
  if p_score is null or p_score < 0 or p_score > 100000000 then
    raise exception '점수가 올바르지 않아요.' using errcode = '22023';
  end if;
  if p_combo is null or p_combo < 0 or p_combo > 9999 then
    raise exception '콤보가 올바르지 않아요.' using errcode = '22023';
  end if;

  select * into v_prev
    from private.mole_scores s
   where s.member_id = v_actor.member_id;

  if not found then
    v_best  := p_score;
    v_combo := p_combo::smallint;
    v_new   := p_score > 0;
    insert into private.mole_scores (member_id, best_score, best_combo)
    values (v_actor.member_id, v_best, v_combo);
  else
    v_best  := greatest(v_prev.best_score, p_score);
    v_combo := greatest(v_prev.best_combo, p_combo::smallint);
    v_new   := p_score > v_prev.best_score;
    if v_best <> v_prev.best_score or v_combo <> v_prev.best_combo then
      update private.mole_scores
         set best_score = v_best,
             best_combo = v_combo,
             updated_at = now()
       where member_id = v_actor.member_id;
    end if;
  end if;

  select count(*) + 1
    into v_rank
    from private.mole_scores s
    join private.members m on m.id = s.member_id
   where m.status = 'active'
     and s.best_score > v_best;

  -- 주간 달성 구간 보상 (다른 미니게임과 같은 방식: 구간마다 500P · 주 1회 · 최대 2,500P)
  if v_best >= 25000 then v_tier := 5; v_total := 2500;
  elsif v_best >= 15000 then v_tier := 4; v_total := 2000;
  elsif v_best >= 10000 then v_tier := 3; v_total := 1500;
  elsif v_best >= 6000 then v_tier := 2; v_total := 1000;
  elsif v_best >= 3000 then v_tier := 1; v_total := 500;
  else v_tier := 0; v_total := 0;
  end if;

  v_week := (date_trunc('week', now() at time zone 'Asia/Seoul'))::date;
  if v_total > 0 and to_regclass('private.game_weekly_pending') is not null then
    begin
      select coalesce(max(p.total_amt), 0) into v_before
        from private.game_weekly_pending p
       where p.member_id = v_actor.member_id
         and p.game = 'mole'
         and to_char(p.week, 'YYYYMMDD') = to_char(v_week, 'YYYYMMDD')
         and p.paid_at is null and p.voided_at is null;

      -- 3번째 인자는 보상액이 아니라 '원점수' 자리다(구간표 3,000~25,000점과 비교해 보상액을 정함).
      -- 보상액(v_total, 500~2,500)을 넘기면 구간표에 한 번도 닿지 않아 대기열이 0건이 되므로 v_best를 넘긴다.
      if to_regprocedure('private.queue_game_weekly(uuid,text,integer)') is not null then
        perform private.queue_game_weekly(v_actor.member_id, 'mole', v_best);
      elsif to_regprocedure('private.queue_game_weekly(uuid,text,bigint)') is not null then
        perform private.queue_game_weekly(v_actor.member_id, 'mole', v_best::bigint);
      elsif to_regprocedure('private.queue_game_weekly(uuid,text,numeric)') is not null then
        perform private.queue_game_weekly(v_actor.member_id, 'mole', v_best::numeric);
      end if;

      select coalesce(max(p.total_amt), 0) into v_after
        from private.game_weekly_pending p
       where p.member_id = v_actor.member_id
         and p.game = 'mole'
         and to_char(p.week, 'YYYYMMDD') = to_char(v_week, 'YYYYMMDD')
         and p.paid_at is null and p.voided_at is null;
      v_reward := greatest(0, v_after - v_before);
    exception when others then
      raise warning '연못 두더지 뿅 주간 보상 대기열 연결 실패: %', sqlerrm;
      v_reward := 0;
    end;
  end if;

  return jsonb_build_object(
    'ok', true,
    'best_score', v_best,
    'best_combo', v_combo,
    'is_new_best', v_new,
    'rank', v_rank,
    'tier', v_tier,
    'reward', v_reward
  );
end;
$fn$;

comment on function public.submit_mole_score(text, integer, integer) is
  '연못 두더지 뿅 점수 제출 — 로그인한 문파원의 최고 점수만 갱신하고 주간 구간 보상을 대기열에 올립니다. { ok, best_score, best_combo, is_new_best, rank, tier, reward } 를 돌려줍니다.';


-- ============================================================================
-- ④ 문파 랭킹 — 점수 높은 순 (다른 미니게임과 같은 칸 구성)
-- ============================================================================
create or replace function public.list_mole_ranking(
  p_token text,
  p_limit integer default 20
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor  private.session_actor := private.current_member(p_token);
  v_limit  integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_result jsonb;
begin
  select coalesce(jsonb_agg(s.item order by s.rank_no, s.nickname), '[]'::jsonb)
    into v_result
    from (
      select jsonb_build_object(
               'rank', r.rank_no,
               'member_id', r.id,
               'nickname', r.nickname,
               'role', r.member_role,
               'avatar', r.avatar,
               'best_score', r.best_score,
               'best_combo', r.best_combo,
               'updated_at', r.updated_at
             ) as item,
             r.rank_no,
             r.nickname
        from (
          select m.id,
                 m.nickname,
                 m.member_role,
                 m.avatar,
                 s.best_score,
                 s.best_combo,
                 s.updated_at,
                 rank() over (order by s.best_score desc, s.updated_at asc) as rank_no
            from private.mole_scores s
            join private.members m on m.id = s.member_id
           where m.status = 'active'
        ) r
       order by r.rank_no, r.nickname
       limit v_limit
    ) s;

  return v_result;
end;
$fn$;

comment on function public.list_mole_ranking(text, integer) is
  '연못 두더지 뿅 문파 랭킹 — 점수 높은 순(같으면 먼저 올린 사람이 위). 활성 문파원만, 최대 50명.';


-- ============================================================================
-- ⑤ 주간 명예의 전당 보관 + 점수 초기화 (매주 월요일 00:05/00:15/00:35 KST)
--    보글 배틀(private.archive_battle_hof)과 같은 방식으로 따로 돕니다.
--    월요일 00:00에 도는 close_scores_and_reset은 그대로 두고, 같은 주차 키(wk-YYYYMMDD)에
--    'mole' TOP5를 보관한 뒤 mole_scores를 비웁니다.
-- ============================================================================
create or replace function private.archive_mole_hof(p_now timestamptz default now())
returns jsonb
language plpgsql
security definer
set search_path = ''
set lock_timeout to '10s'
set statement_timeout to '60s'
as $function$
declare
  v_mon date; v_mon_ts timestamptz; v_start date; v_end date;
  v_batch text; v_key text; v_label text; v_week uuid;
  n_src int; n_bak int; n_hof int; n_exp int;
begin
  v_mon := (date_trunc('week', p_now at time zone 'Asia/Seoul'))::date;   -- 이번 주 월요일(KST)
  v_mon_ts := (v_mon::text || ' 00:00:00+09')::timestamptz;
  v_start := v_mon - 7; v_end := v_mon - 1;                               -- 방금 끝난 주 월~일
  v_batch := 'mole-hof-' || to_char(v_mon, 'YYYYMMDD');
  v_key   := 'wk-' || to_char(v_start, 'YYYYMMDD');
  v_label := to_char(v_start, 'FMMM/FMDD') || '~' || to_char(v_end, 'FMMM/FMDD') || ' 주';

  if exists (select 1 from private.score_reset_log where batch_key = v_batch) then
    return jsonb_build_object('skipped', true, 'reason', 'already_done', 'batch', v_batch);
  end if;
  if p_now < v_mon_ts or p_now > v_mon_ts + interval '1 hour' then
    raise exception '월요일 00:00~01:00(KST) 밖이라 자동 보관을 하지 않아요(수동 확인 필요): %', p_now;
  end if;

  insert into private.score_reset_log (batch_key, detail) values (v_batch, '{}'::jsonb);

  -- 주차 행 확보 (점수게임 보관과 같은 주차 키를 함께 씀. 없으면 만듦)
  select id into v_week from private.hall_of_fame_weeks where week_key = v_key;
  if v_week is null then
    insert into private.hall_of_fame_weeks (week_key, label, period_start, period_end, basis, note)
    values (v_key, v_label, v_start, v_end, 'weekly', '매주 월요일 00:00 자동 기록(그 주 월~일).')
    on conflict (week_key) do nothing;
    select id into v_week from private.hall_of_fame_weeks where week_key = v_key;
  end if;
  if v_week is null then raise exception '주차 행을 만들지 못했어요: %', v_key; end if;

  -- 지금 점수 표 사본 (롤백·확인용)
  insert into private.score_reset_backup (batch_key, game, member_id, best_score, extra, updated_at)
  select v_batch, 'mole', member_id, best_score, best_combo, updated_at from private.mole_scores;
  select count(*) into n_src from private.mole_scores;
  select count(*) into n_bak from private.score_reset_backup where batch_key = v_batch and game = 'mole';
  if n_src <> n_bak then raise exception '사본 행 수가 달라요: src=% bak=%', n_src, n_bak; end if;

  -- 그 주 TOP5 (활성 문파원·AI관리자 제외, 점수 높은 순·동률은 먼저 올린 쪽)
  insert into private.hall_of_fame_entries (week_id, game, rank_no, member_id, nickname, score, extra, achieved_at)
  select v_week, 'mole', r.rn, r.member_id, r.nickname, r.best_score, r.best_combo, r.updated_at
    from (
      select row_number() over (order by s.best_score desc, s.updated_at asc) rn,
             s.member_id, m.nickname, s.best_score, s.best_combo, s.updated_at
        from private.mole_scores s
        join private.members m on m.id = s.member_id
       where m.status = 'active' and m.member_role <> 'ai_admin'
         and s.best_score > 0
       order by s.best_score desc, s.updated_at asc
       limit 5
    ) r;

  select count(*) into n_hof from private.hall_of_fame_entries where week_id = v_week and game = 'mole';
  select least(count(*), 5) into n_exp
    from private.mole_scores s
    join private.members m on m.id = s.member_id
   where m.status = 'active' and m.member_role <> 'ai_admin'
     and s.best_score > 0;
  if n_hof <> n_exp then
    raise exception '연못 두더지 뿅 TOP5 행 수가 달라요: hof=% expected=%', n_hof, n_exp;
  end if;

  -- 이번 주 점수 비우기
  delete from private.mole_scores;

  update private.score_reset_log
     set detail = jsonb_build_object('game', 'mole', 'week_key', v_key, 'top_rows_saved', n_hof, 'rows_backed_up', n_bak)
   where batch_key = v_batch;
  return jsonb_build_object('batch', v_batch, 'week_key', v_key, 'top_rows_saved', n_hof, 'rows_backed_up', n_bak);
end
$function$;

revoke all on function private.archive_mole_hof(timestamptz) from public, anon, authenticated;

-- 예약: 월요일 00:05/00:15/00:35 KST (= 일요일 15:05/15:15/15:35 UTC)
create extension if not exists pg_cron;
select cron.schedule('mole-hof-archive',        '5 15 * * 0',  $$select private.archive_mole_hof()$$);
select cron.schedule('mole-hof-archive-retry1', '15 15 * * 0', $$select private.archive_mole_hof()$$);
select cron.schedule('mole-hof-archive-retry2', '35 15 * * 0', $$select private.archive_mole_hof()$$);


-- ============================================================================
-- ⑥ 구간표 ✓ 표시 읽기 함수 — 게임 목록에 mole(그리고 duckrun·bobble) 포함
--    (라이브 myhome_game_rewards는 6종을 돌려줍니다. 같은 본문에 mole만 더합니다)
-- ============================================================================
create or replace function public.myhome_game_rewards(p_token text)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare
  v_actor private.session_actor;
  v_week text := to_char((date_trunc('week', now() at time zone 'Asia/Seoul'))::date, 'YYYYMMDD');
begin
  v_actor := private.current_member(p_token);
  return coalesce((
    select jsonb_object_agg(g.game, jsonb_build_object(
      'best_week_total', coalesce((select max(s.t) from (
          select sum(l.delta) t from private.point_ledger l
           where l.member_id = v_actor.member_id and l.reason = 'game_weekly'
             and split_part(l.ref, ':', 3) = g.game
           group by split_part(l.ref, ':', 2)) s), 0),
      'this_week_paid', coalesce((select sum(l.delta) from private.point_ledger l
           where l.member_id = v_actor.member_id and l.reason = 'game_weekly'
             and split_part(l.ref, ':', 2) = v_week and split_part(l.ref, ':', 3) = g.game), 0),
      'this_week_pending', coalesce((select max(p.total_amt) from private.game_weekly_pending p
           where p.member_id = v_actor.member_id and p.game = g.game
             and to_char(p.week, 'YYYYMMDD') = v_week
             and p.paid_at is null and p.voided_at is null), 0)))
    from (values ('gyeongdan'), ('sinsupang'), ('sinsumoa'), ('survival'), ('duckrun'), ('bobble'), ('mole')) g(game)
  ), '{}'::jsonb);
end $function$;
revoke all on function public.myhome_game_rewards(text) from public;
grant execute on function public.myhome_game_rewards(text) to anon, authenticated;


-- ============================================================================
-- ⑦ 함수 실행 권한 — 앱(anon 키)이 부를 수 있게
-- ============================================================================
do $$
declare
  v_count int;
begin
  select count(*) into v_count
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('submit_mole_score', 'list_mole_ranking');
  if v_count <> 2 then
    raise exception '연못 두더지 뿅 랭킹 함수가 %개입니다(2개여야 합니다). 이 파일을 처음부터 다시 실행해 주세요.', v_count;
  end if;
end $$;

revoke all on function public.submit_mole_score(text, integer, integer) from public;
grant execute on function public.submit_mole_score(text, integer, integer) to anon, authenticated;

revoke all on function public.list_mole_ranking(text, integer) from public;
grant execute on function public.list_mole_ranking(text, integer) to anon, authenticated;


-- ============================================================================
-- ⑧ 확인 — CHECK 제약에 mole 이 들어갔는지 + 임시 문파원 셋으로 넣고·비교하고·되돌립니다
-- ============================================================================
do $$
declare
  v_admin private.members;
  v_mem   private.members;
  v_other private.members;
  v_t_admin text;
  v_t_mem   text;
  v_t_other text;
  v_json    jsonb;
  v_rows    jsonb;
  v_expect  int;
  v_pos_a   int := -1;
  v_pos_m   int := -1;
  v_pos_o   int := -1;
  v_i       int := 0;
  v_prev    int := 0;
  v_rank    int;
  v_cnt     int;
begin
  if has_function_privilege('anon', 'public.submit_mole_score(text,integer,integer)', 'execute') = false
     or has_function_privilege('anon', 'public.list_mole_ranking(text,integer)', 'execute') = false then
    raise exception 'anon 이 연못 두더지 뿅 함수를 부를 수 없습니다.';
  end if;

  select count(*) into v_cnt
    from pg_constraint c
   where c.conrelid = 'private.hall_of_fame_entries'::regclass
     and c.contype = 'c'
     and pg_get_constraintdef(c.oid) ilike '%''mole''%';
  if v_cnt < 1 then
    raise exception 'hall_of_fame_entries 게임 CHECK에 mole 이 없습니다.';
  end if;

  begin
    insert into private.members (nickname, pin_hash, member_role)
    values ('두더지검증' || substr(md5(random()::text), 1, 4), 'ml-verify', 'admin')
    returning * into v_admin;
    insert into private.members (nickname, pin_hash, member_role)
    values ('두더지친구' || substr(md5(random()::text), 1, 4), 'ml-verify', 'member')
    returning * into v_mem;
    insert into private.members (nickname, pin_hash, member_role)
    values ('두더지손님' || substr(md5(random()::text), 1, 4), 'ml-verify', 'member')
    returning * into v_other;

    v_t_admin := 'mlverify' || md5(random()::text) || md5(random()::text);
    v_t_mem   := 'mlverify' || md5(random()::text) || md5(random()::text);
    v_t_other := 'mlverify' || md5(random()::text) || md5(random()::text);
    insert into private.member_sessions (member_id, token_hash, expires_at)
    values (v_admin.id, private.token_hash(v_t_admin), now() + interval '10 minutes'),
           (v_mem.id,   private.token_hash(v_t_mem),   now() + interval '10 minutes'),
           (v_other.id, private.token_hash(v_t_other), now() + interval '10 minutes');

    -- ① 첫 기록
    v_json := public.submit_mole_score(v_t_admin, 1200, 8);
    if (v_json->>'ok')::boolean is not true
       or (v_json->>'is_new_best')::boolean is not true
       or (v_json->>'best_score')::int <> 1200
       or (v_json->>'best_combo')::int <> 8
       or (v_json->>'tier')::int <> 0 then
      raise exception '첫 기록이 최고 기록으로 남지 않았습니다: %', v_json;
    end if;

    -- ② 낮은 점수 — 최고 기록은 그대로
    v_json := public.submit_mole_score(v_t_admin, 900, 3);
    if (v_json->>'is_new_best')::boolean is not false
       or (v_json->>'best_score')::int <> 1200
       or (v_json->>'best_combo')::int <> 8 then
      raise exception '낮은 점수가 최고 기록을 덮었습니다: %', v_json;
    end if;

    -- ③ 높은 점수 — 갱신 + 구간 1(3,000점) 계산
    v_json := public.submit_mole_score(v_t_admin, 3100, 20);
    if (v_json->>'is_new_best')::boolean is not true
       or (v_json->>'best_score')::int <> 3100
       or (v_json->>'best_combo')::int <> 20
       or (v_json->>'tier')::int <> 1 then
      raise exception '높은 점수가 갱신되지 않았습니다: %', v_json;
    end if;
    select count(*) + 1 into v_expect
      from private.mole_scores s
      join private.members m on m.id = s.member_id
     where m.status = 'active' and s.best_score > 3100;
    if (v_json->>'rank')::int <> v_expect then
      raise exception '순위가 %인데 %이어야 합니다: %', (v_json->>'rank')::int, v_expect, v_json;
    end if;

    -- ④ 콤보만 높은 기록
    v_json := public.submit_mole_score(v_t_admin, 3100, 25);
    if (v_json->>'best_combo')::int <> 25 or (v_json->>'best_score')::int <> 3100 then
      raise exception '콤보만 올린 기록이 반영되지 않았습니다: %', v_json;
    end if;

    -- ⑤ 다른 문파원 + 랭킹 순서
    v_json := public.submit_mole_score(v_t_mem, 7000, 30);
    if (v_json->>'tier')::int <> 2 then
      raise exception '구간 2가 계산되지 않았습니다: %', v_json;
    end if;
    v_json := public.submit_mole_score(v_t_other, 100, 1);
    v_rows := public.list_mole_ranking(v_t_admin, 50);
    if jsonb_typeof(v_rows) <> 'array' or jsonb_array_length(v_rows) < 3 then
      raise exception '랭킹 목록이 비었습니다: %', v_rows;
    end if;
    for v_i in 0 .. jsonb_array_length(v_rows) - 1 loop
      v_rank := (v_rows->v_i->>'rank')::int;
      if v_rank < v_prev then raise exception '랭킹 순서가 뒤섞였습니다: %', v_rows; end if;
      v_prev := v_rank;
      if (v_rows->v_i->>'nickname') = v_admin.nickname then v_pos_a := v_i; end if;
      if (v_rows->v_i->>'nickname') = v_mem.nickname   then v_pos_m := v_i; end if;
      if (v_rows->v_i->>'nickname') = v_other.nickname then v_pos_o := v_i; end if;
    end loop;
    if v_pos_a < 0 or v_pos_m < 0 or v_pos_o < 0 then
      raise exception '랭킹 목록에서 확인용 문파원을 찾지 못했습니다: %', v_rows;
    end if;
    if not (v_pos_m < v_pos_a and v_pos_a < v_pos_o) then
      raise exception '점수 순서가 틀렸습니다(7000 → 3100 → 100): % / % / %', v_pos_m, v_pos_a, v_pos_o;
    end if;
    if (v_rows->v_pos_a->>'best_score')::int <> 3100
       or (v_rows->v_pos_a->>'best_combo')::int <> 25 then
      raise exception '랭킹에 적힌 점수·콤보가 다릅니다: %', v_rows;
    end if;

    -- ⑥ 잘못된 값 · 없는 토큰 거절
    begin
      perform public.submit_mole_score(v_t_admin, -1, 3);
      raise exception '음수 점수가 통과되었습니다.';
    exception when sqlstate '22023' then null;
    end;
    begin
      perform public.submit_mole_score(v_t_admin, 10, 10000);
      raise exception '콤보 10000 이 통과되었습니다.';
    exception when sqlstate '22023' then null;
    end;
    begin
      perform public.list_mole_ranking('mlverifybadtokenmlverifybadtoken', 20);
      raise exception '없는 토큰이 통과되었습니다.';
    exception when sqlstate '28000' then null;
    end;

    -- ⑦ 강퇴된 문파원은 랭킹에서 빠짐
    update private.members set status = 'kicked' where id = v_other.id;
    v_rows := public.list_mole_ranking(v_t_admin, 50);
    if exists (select 1 from jsonb_array_elements(v_rows) e where (e->>'nickname') = v_other.nickname) then
      raise exception '강퇴된 문파원이 랭킹에 남았습니다: %', v_rows;
    end if;

    raise exception 'rollback-check';
  exception
    when others then
      if sqlerrm <> 'rollback-check' then raise; end if;
  end;

  raise notice '연못 두더지 뿅 확인 — 점수 저장 · 최고 기록 갱신 · 콤보 · 구간 보상 계산 · 랭킹 · 거절이 모두 정상입니다. 확인용 행은 저장되지 않았습니다.';
  raise notice '연못 마이그레이션 완료 — 🔨 연못 두더지 뿅을 주간 랭킹·명예의 전당·주간 보상에 쓸 수 있습니다.';
end $$;

-- ============================================================================
--  연못 (Yeonmot Munpa) · 🧘 내면의 길 계정 저장 · 전투력(CP) 랭킹 · 재화 보유 (v911)
--    (파일 이름: supabase/mig-innerpath-01.sql)
--
--  대상: 이미 schema.sql · migration-dosul*.sql 등으로 설치해 쓰는 Supabase 프로젝트
--        (프로젝트 cwkyvpummgwelylcaayy · 연못)
--  실행: Supabase 대시보드 → SQL Editor → 이 파일 전체를 붙여 넣고 Run
--        (여러 번 실행해도 같은 결과입니다 · 저장된 진행은 그대로 남습니다)
--
--  ■ 무엇이 더해지나
--     · private.inner_path_settings  (운영진 테스트 게이트 한 줄 · admin_only 기본 true)
--         → 지금은 운영진(문주·운영진·AI관리자)만 내면의 길 RPC 를 부를 수 있습니다.
--           문파원 전체에 열 때는 SQL 한 줄:
--             update private.inner_path_settings set admin_only = false, updated_at = now() where id = 1;
--     · private.inner_path_states  (문파원 한 사람당 한 줄 — 개인 진행 상태 + 랭킹 요약 + 재화 보유)
--         member_id        uuid        (PK · 문파원 탈퇴 시 함께 지워짐)
--         state            jsonb       (시뮬레이터 진행 상태 전체 — ym.innerpath.v1 저장 포맷 그대로)
--         combat_power     integer     (전투력(CP) 상승분 — 적용 효과 + 전설 완성 추가 효과 × 원문 표 가중치, 반올림)
--         normal_count     integer     (연 일반 슬롯 개수)
--         rare_count       integer     (희귀 슬롯 개수)
--         legendary_count  integer     (전설 슬롯 개수)
--         stats_summary    jsonb       (적용 중인 능력치 합계 — {"Attack": 71, "Defence": 57, ...})
--         used_summary     jsonb       (사용 재화 합계 — {"110000000": 30, ...})
--         open_count       integer     (개방(사용) 횟수)
--         reroll_count     integer     (옵션 변경 횟수)
--         yohon_count      integer     (보유 요혼석   110000000 · CHECK >= 0)
--         cheonyo_count    integer     (보유 천요석   110000010 · CHECK >= 0)
--         geumgang_count   integer     (보유 금강 요혼석 110000040 · CHECK >= 0)
--         updated_at       timestamptz
--     · public.inner_path_state_get(p_token)
--         내 줄 1개만 → { ok, exists, state, combat_power, normal_count, rare_count, legendary_count,
--                        stats_summary, used_summary, open_count, reroll_count, balances{3종}, updated_at }
--     · public.inner_path_state_set(p_token, p_state, p_combat_power, p_normal_count, p_rare_count,
--                                   p_legendary_count, p_stats_summary, p_used_summary,
--                                   p_open_count, p_reroll_count)
--         내 진행을 저장(있으면 덮어쓰기) → { ok, updated_at, combat_power, balances{3종} }
--         ※ balances 3종은 이 함수로 바뀌지 않습니다(추후 inner_path_buy_currency 가 올립니다).
--     · public.inner_path_ranking(p_token, p_limit)
--         보안 RPC — 닉네임 · 순위 · 전투력 · 전설/희귀/일반 개수 · stats_summary · used_summary ·
--         open_count · reroll_count 만 돌려줍니다. 원본 state · balances · 개인정보는 밖으로 나가지 않습니다.
--         → { ok, ranking:[ { rank, nickname, combat_power, normal_count, rare_count, legendary_count,
--                             stats_summary, used_summary, open_count, reroll_count, is_me, updated_at } ],
--              me: { ...같은 모양... } | null }
--
--  ■ SQL 을 실행하기 전에도 앱은 그대로 돕니다
--     앱은 함수가 없으면(PGRST202) 이 기기(localStorage 'ym.innerpath.v1')에만 저장하고
--     「DB 테이블 적용 대기 중」 배지를 보여 줍니다. 랭킹은 내 기록만 표시합니다(가짜 타인 데이터 없음).
--
--  ■ 안전한가
--     · 멱등: create table if not exists · create or replace function · 권한 재부여
--     · 문파원 PIN·세션 같은 기존 기록은 건드리지 않습니다(표 두 개를 더할 뿐).
--     · RLS 켜고 public/anon/authenticated 권한을 모두 회수 — RPC(SECURITY DEFINER)로만 읽고 씁니다.
--     · 한 사람의 진행은 그 사람 토큰으로만 읽고 씁니다(남의 state 조회 불가 · 랭킹 RPC 는 요약만).
--     · 크기(300,000자)·모양(객체)이 망가진 값, 음수·과대 수치는 22023 으로 거절합니다.
--     · 확인 블록이 임시 문파원 둘로 실제로 저장·조회·분리·랭킹·게이트·거절을 본 뒤
--       마지막에 전부 되돌립니다 — 문파에 남는 행은 없습니다.
--
--  ■ 되돌리기 (필요할 때만)
--     drop function if exists public.inner_path_ranking(text, integer);
--     drop function if exists public.inner_path_state_set(text, jsonb, integer, integer, integer, integer, jsonb, jsonb, integer, integer);
--     drop function if exists public.inner_path_state_get(text);
--     drop function if exists private.inner_path_gate(text);
--     drop table if exists private.inner_path_states;
--     drop table if exists private.inner_path_settings;
-- ============================================================================

-- 0) 이미 설치된 DB 인지 먼저 확인
do $$
begin
  if to_regclass('private.members') is null
     or to_regprocedure('private.current_member(text)') is null then
    raise exception '연못 DB 가 아직 준비되지 않았습니다. 먼저 supabase/schema.sql 을 실행해 주세요.';
  end if;
end $$;


-- ============================================================================
-- ① private.inner_path_settings — 운영진 테스트 게이트 한 줄
--    (admin_only = true 이면 운영진(admin·officer·ai_admin)만 RPC 를 부를 수 있습니다)
-- ============================================================================
create table if not exists private.inner_path_settings (
  id         integer primary key check (id = 1),
  admin_only boolean not null default true,
  updated_at timestamptz not null default now()
);

comment on table private.inner_path_settings is
  '🧘 내면의 길 운영진 테스트 게이트 한 줄. admin_only=true 면 운영진만 · 전체 공개는 update private.inner_path_settings set admin_only=false where id=1; 한 줄.';

insert into private.inner_path_settings (id, admin_only) values (1, true)
  on conflict (id) do nothing;

alter table private.inner_path_settings enable row level security;
revoke all on table private.inner_path_settings from public, anon, authenticated;


-- ============================================================================
-- ② private.inner_path_states — 문파원 한 사람당 한 줄
-- ============================================================================
create table if not exists private.inner_path_states (
  member_id        uuid primary key references private.members (id) on delete cascade,
  state            jsonb not null,
  combat_power     integer not null default 0 check (combat_power >= 0),
  normal_count     integer not null default 0 check (normal_count >= 0),
  rare_count       integer not null default 0 check (rare_count >= 0),
  legendary_count  integer not null default 0 check (legendary_count >= 0),
  stats_summary    jsonb not null default '{}'::jsonb,
  used_summary     jsonb not null default '{}'::jsonb,
  open_count       integer not null default 0 check (open_count >= 0),
  reroll_count     integer not null default 0 check (reroll_count >= 0),
  yohon_count      integer not null default 0 check (yohon_count >= 0),
  cheonyo_count    integer not null default 0 check (cheonyo_count >= 0),
  geumgang_count   integer not null default 0 check (geumgang_count >= 0),
  updated_at       timestamptz not null default now()
);

comment on table private.inner_path_states is
  '🧘 내면의 길 문파원별 진행 — 한 사람당 한 줄(ym.innerpath.v1 상태 + 랭킹 요약 + 보유 재화 3종). RPC(inner_path_state_get/set · inner_path_ranking)로만 읽고 씁니다.';
comment on column private.inner_path_states.state is
  '시뮬레이터 진행 상태 전체(ym.innerpath.v1 저장 포맷). 랭킹 RPC 로는 노출하지 않습니다.';
comment on column private.inner_path_states.combat_power is
  '전투력(CP) 상승분 — (적용 효과 슬롯 합계 + 전설 완성 추가 효과) × 게임 원문 전투력 표(fbdataattributecombatpoint f3) 가중치, 합산 후 반올림. 반올림 규칙은 미확인 추정.';
comment on column private.inner_path_states.stats_summary is
  '적용 중인 능력치 합계 JSON — 키는 능력치 키(Attack·Defence·MaxHp 등), 값은 적용+추가 합계. 랭킹 상세보기용 요약.';
comment on column private.inner_path_states.used_summary is
  '사용 재화 합계 JSON — 키는 재화 ID(110000000 요혼석 · 110000010 천요석 · 110000040 금강 요혼석), 값은 사용 개수.';
comment on column private.inner_path_states.open_count is
  '개방(사용) 횟수 — 석상 개방 성공 횟수.';
comment on column private.inner_path_states.reroll_count is
  '옵션 변경 횟수 — 옵션 변경 성공 횟수.';
comment on column private.inner_path_states.yohon_count is
  '보유 요혼석(110000000) 개수 — 포인트 구매(inner_path_buy_currency)가 올립니다. 지금은 0.';
comment on column private.inner_path_states.cheonyo_count is
  '보유 천요석(110000010) 개수 — 포인트 구매가 올립니다. 지금은 0.';
comment on column private.inner_path_states.geumgang_count is
  '보유 금강 요혼석(110000040) 개수 — 포인트 구매가 올립니다. 지금은 0.';

-- 값이 망가진 줄이 들어가지 않도록 표에서도 한 번 더 막습니다
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'inner_path_states_state_shape' and conrelid = 'private.inner_path_states'::regclass
  ) then
    alter table private.inner_path_states
      add constraint inner_path_states_state_shape check (
        jsonb_typeof(state) = 'object'
        and char_length(state::text) <= 300000
      );
  end if;
  if not exists (
    select 1 from pg_constraint
     where conname = 'inner_path_states_summary_shape' and conrelid = 'private.inner_path_states'::regclass
  ) then
    alter table private.inner_path_states
      add constraint inner_path_states_summary_shape check (
        jsonb_typeof(stats_summary) = 'object' and char_length(stats_summary::text) <= 20000
        and jsonb_typeof(used_summary) = 'object' and char_length(used_summary::text) <= 4000
      );
  end if;
end $$;

alter table private.inner_path_states enable row level security;
revoke all on table private.inner_path_states from public, anon, authenticated;


-- ============================================================================
-- ③ private.inner_path_gate — 로그인 확인 + 운영진 테스트 게이트
-- ============================================================================
create or replace function private.inner_path_gate(p_token text)
returns private.session_actor
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_actor      private.session_actor := private.current_member(p_token);
  v_admin_only boolean;
begin
  select admin_only into v_admin_only from private.inner_path_settings where id = 1;
  if coalesce(v_admin_only, true) then
    if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
      raise exception '내면의 길은 지금 운영진 테스트 중이에요.' using errcode = '42501';
    end if;
  end if;
  return v_actor;
end $fn$;

revoke all on function private.inner_path_gate(text) from public;


-- ============================================================================
-- ④ 내 진행 불러오기 — 로그인한 문파원의 1줄만
-- ============================================================================
create or replace function public.inner_path_state_get(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_actor private.session_actor := private.inner_path_gate(p_token);
  v_row   private.inner_path_states;
begin
  select * into v_row
    from private.inner_path_states s
   where s.member_id = v_actor.member_id;

  if not found then
    return jsonb_build_object(
      'ok', true, 'exists', false, 'state', null,
      'combat_power', 0, 'normal_count', 0, 'rare_count', 0, 'legendary_count', 0,
      'stats_summary', '{}'::jsonb, 'used_summary', '{}'::jsonb,
      'open_count', 0, 'reroll_count', 0,
      'balances', jsonb_build_object('110000000', 0, '110000010', 0, '110000040', 0),
      'updated_at', null
    );
  end if;

  return jsonb_build_object(
    'ok', true, 'exists', true, 'state', v_row.state,
    'combat_power', v_row.combat_power,
    'normal_count', v_row.normal_count, 'rare_count', v_row.rare_count, 'legendary_count', v_row.legendary_count,
    'stats_summary', v_row.stats_summary, 'used_summary', v_row.used_summary,
    'open_count', v_row.open_count, 'reroll_count', v_row.reroll_count,
    'balances', jsonb_build_object('110000000', v_row.yohon_count, '110000010', v_row.cheonyo_count, '110000040', v_row.geumgang_count),
    'updated_at', v_row.updated_at
  );
end;
$fn$;

comment on function public.inner_path_state_get(text) is
  '🧘 내면의 길 내 진행 불러오기 — 로그인한 문파원의 1줄만 { ok, exists, state, combat_power, counts, summaries, balances, updated_at }.';

revoke all on function public.inner_path_state_get(text) from public;
grant execute on function public.inner_path_state_get(text) to anon, authenticated;


-- ============================================================================
-- ⑤ 내 진행 저장 — 없으면 넣고 있으면 덮어쓰기
--    (balances 3종은 건드리지 않습니다 — 추후 inner_path_buy_currency 몫)
-- ============================================================================
create or replace function public.inner_path_state_set(
  p_token text,
  p_state jsonb,
  p_combat_power integer default 0,
  p_normal_count integer default 0,
  p_rare_count integer default 0,
  p_legendary_count integer default 0,
  p_stats_summary jsonb default '{}'::jsonb,
  p_used_summary jsonb default '{}'::jsonb,
  p_open_count integer default 0,
  p_reroll_count integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor   private.session_actor := private.inner_path_gate(p_token);
  v_row     private.inner_path_states;
begin
  if p_state is null or jsonb_typeof(p_state) is distinct from 'object' then
    raise exception '내면의 길 진행 값이 올바르지 않아요.' using errcode = '22023';
  end if;
  if char_length(p_state::text) > 300000 then
    raise exception '내면의 길 진행 값이 너무 큽니다.' using errcode = '22023';
  end if;
  if p_stats_summary is null or jsonb_typeof(p_stats_summary) is distinct from 'object'
     or char_length(p_stats_summary::text) > 20000 then
    raise exception '적용 능력치 합계가 올바르지 않아요.' using errcode = '22023';
  end if;
  if p_used_summary is null or jsonb_typeof(p_used_summary) is distinct from 'object'
     or char_length(p_used_summary::text) > 4000 then
    raise exception '사용 재화 합계가 올바르지 않아요.' using errcode = '22023';
  end if;
  if coalesce(p_combat_power, -1) < 0 or coalesce(p_combat_power, 0) > 50000000 then
    raise exception '전투력 값이 올바르지 않아요.' using errcode = '22023';
  end if;
  if coalesce(p_normal_count, -1) < 0 or coalesce(p_normal_count, 0) > 5000
     or coalesce(p_rare_count, -1) < 0 or coalesce(p_rare_count, 0) > 5000
     or coalesce(p_legendary_count, -1) < 0 or coalesce(p_legendary_count, 0) > 5000 then
    raise exception '슬롯 개수가 올바르지 않아요.' using errcode = '22023';
  end if;
  if coalesce(p_open_count, -1) < 0 or coalesce(p_open_count, 0) > 10000000
     or coalesce(p_reroll_count, -1) < 0 or coalesce(p_reroll_count, 0) > 10000000 then
    raise exception '사용 횟수가 올바르지 않아요.' using errcode = '22023';
  end if;

  insert into private.inner_path_states (
    member_id, state, combat_power, normal_count, rare_count, legendary_count,
    stats_summary, used_summary, open_count, reroll_count, updated_at
  ) values (
    v_actor.member_id, p_state, p_combat_power, p_normal_count, p_rare_count, p_legendary_count,
    p_stats_summary, p_used_summary, p_open_count, p_reroll_count, now()
  )
  on conflict (member_id) do update
    set state = excluded.state,
        combat_power = excluded.combat_power,
        normal_count = excluded.normal_count,
        rare_count = excluded.rare_count,
        legendary_count = excluded.legendary_count,
        stats_summary = excluded.stats_summary,
        used_summary = excluded.used_summary,
        open_count = excluded.open_count,
        reroll_count = excluded.reroll_count,
        updated_at = now()
  returning * into v_row;

  return jsonb_build_object(
    'ok', true, 'updated_at', v_row.updated_at, 'combat_power', v_row.combat_power,
    'balances', jsonb_build_object('110000000', v_row.yohon_count, '110000010', v_row.cheonyo_count, '110000040', v_row.geumgang_count)
  );
end;
$fn$;

comment on function public.inner_path_state_set(text, jsonb, integer, integer, integer, integer, jsonb, jsonb, integer, integer) is
  '🧘 내면의 길 내 진행 저장 — 내 1줄을 넣거나 덮어쓰고 { ok, updated_at, combat_power, balances } 를 돌려줍니다.';

revoke all on function public.inner_path_state_set(text, jsonb, integer, integer, integer, integer, jsonb, jsonb, integer, integer) from public;
grant execute on function public.inner_path_state_set(text, jsonb, integer, integer, integer, integer, jsonb, jsonb, integer, integer) to anon, authenticated;


-- ============================================================================
-- ⑥ 랭킹 — 닉네임 · 순위 · 전투력 · 개수 · 스탯/사용 요약만 노출 (원본 state · balances 제외)
-- ============================================================================
create or replace function public.inner_path_ranking(
  p_token text,
  p_limit integer default 50
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_actor   private.session_actor := private.inner_path_gate(p_token);
  v_limit   integer := greatest(1, least(100, coalesce(p_limit, 50)));
  v_ranking jsonb;
  v_me      jsonb;
begin
  with ranked as (
    select s.member_id, m.nickname, s.combat_power,
           s.normal_count, s.rare_count, s.legendary_count,
           s.stats_summary, s.used_summary, s.open_count, s.reroll_count, s.updated_at,
           row_number() over (order by s.combat_power desc, s.updated_at asc, m.nickname asc, s.member_id asc) as pos
      from private.inner_path_states s
      join private.members m on m.id = s.member_id
     where m.status = 'active'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'rank', r.pos, 'nickname', r.nickname, 'combat_power', r.combat_power,
           'normal_count', r.normal_count, 'rare_count', r.rare_count, 'legendary_count', r.legendary_count,
           'stats_summary', r.stats_summary, 'used_summary', r.used_summary,
           'open_count', r.open_count, 'reroll_count', r.reroll_count,
           'is_me', (r.member_id = v_actor.member_id), 'updated_at', r.updated_at
         ) order by r.pos), '[]'::jsonb)
    into v_ranking
    from (select * from ranked order by pos limit v_limit) r;

  select jsonb_build_object(
           'rank', r.pos, 'nickname', r.nickname, 'combat_power', r.combat_power,
           'normal_count', r.normal_count, 'rare_count', r.rare_count, 'legendary_count', r.legendary_count,
           'stats_summary', r.stats_summary, 'used_summary', r.used_summary,
           'open_count', r.open_count, 'reroll_count', r.reroll_count,
           'is_me', true, 'updated_at', r.updated_at
         )
    into v_me
    from (
      select s.member_id, m.nickname, s.combat_power,
             s.normal_count, s.rare_count, s.legendary_count,
             s.stats_summary, s.used_summary, s.open_count, s.reroll_count, s.updated_at,
             row_number() over (order by s.combat_power desc, s.updated_at asc, m.nickname asc, s.member_id asc) as pos
        from private.inner_path_states s
        join private.members m on m.id = s.member_id
       where m.status = 'active'
    ) r
   where r.member_id = v_actor.member_id;

  return jsonb_build_object('ok', true, 'ranking', v_ranking, 'me', v_me);
end;
$fn$;

comment on function public.inner_path_ranking(text, integer) is
  '🏆 내면의 길 전투력(CP) 랭킹 — 닉네임·순위·전투력·전설/희귀/일반 개수·stats_summary·used_summary·open_count·reroll_count 만 반환(원본 state·balances 미노출).';

revoke all on function public.inner_path_ranking(text, integer) from public;
grant execute on function public.inner_path_ranking(text, integer) to anon, authenticated;


-- ============================================================================
-- ⑦ [준비만 — 지금은 만들지 않음] inner_path_buy_currency(p_token, p_item_id, p_qty)
--
--   재화 확정 가격 (준형 님 2026-12-24 확정):
--     110000000 요혼석       1개 =  1P
--     110000010 천요석       1개 = 10P
--     110000040 금강 요혼석  1개 = 10P
--
--   활성화할 때 붙일 설계 (기존 연못 포인트 차감 패턴 — pinball_ball_buy 참고):
--     1) 가격표 (예: private.inner_path_prices(item_id text primary key, price_p integer not null check (price_p > 0)))
--        insert: ('110000000', 1) · ('110000010', 10) · ('110000040', 10)
--     2) v_actor := private.inner_path_gate(p_token);
--     3) p_item_id in ('110000000','110000010','110000040') 아니면 22023
--        p_qty 는 1..99 정수 (아니면 22023)
--     4) v_cost := price_p * p_qty
--     5) 포인트 차감 — 부족하면 22023:
--          update private.members set point_balance = point_balance - v_cost
--           where id = v_actor.member_id and point_balance >= v_cost
--          returning point_balance into v_balance;
--          if v_balance is null then raise exception '포인트가 부족해요.' using errcode = '22023'; end if;
--     6) 포인트 원장 한 줄:
--          insert into private.point_ledger (member_id, delta, reason, ref)
--          values (v_actor.member_id, -v_cost, 'inner_path_currency', 'buy:' || p_item_id || ':' || p_qty);
--     7) 보유 재화 올리기 (그 사람 줄이 없으면 기본값 0 으로 새로 만들어 올립니다 — state 는 필수라
--        inner_path_states 에 행이 없으면 먼저 inner_path_state_set 으로 행이 있어야 합니다):
--          update private.inner_path_states
--             set yohon_count    = yohon_count    + case when p_item_id = '110000000' then p_qty else 0 end,
--                 cheonyo_count  = cheonyo_count  + case when p_item_id = '110000010' then p_qty else 0 end,
--                 geumgang_count = geumgang_count + case when p_item_id = '110000040' then p_qty else 0 end
--           where member_id = v_actor.member_id
--           returning yohon_count, cheonyo_count, geumgang_count into ...;
--     8) 반환:
--          { ok:true, item_id, qty, price_p, total_p:v_cost, balance:v_balance,
--            balances:{ "110000000": yohon_count, "110000010": cheonyo_count, "110000040": geumgang_count } }
--     9) 권한: revoke all on function public.inner_path_buy_currency(text, text, integer) from public;
--              grant execute on function public.inner_path_buy_currency(text, text, integer) to anon, authenticated;
--
--   프론트: js/db.js innerPathBuyCurrency(itemId, qty) 는 준비만 되어 있고 아직 아무 데서도 부르지 않습니다.
--          「보유」 구매 버튼은 지금도 안내 문구만 띄우고 서버 요청 0건입니다.
--   ※ 천요석·금강 요혼석 가격은 2026-12-24 준형 님 확정(각 1개 = 10P)으로 위 표에 반영했습니다.
-- ============================================================================


-- ============================================================================
-- ⑧ 확인 — 임시 문파원 둘로 실제로 저장·조회·분리·랭킹·게이트·거절을 해 보고, 마지막에 전부 되돌립니다
-- ============================================================================
do $$
declare
  v_admin_a   private.members;
  v_admin_b   private.members;
  v_member    private.members;
  v_t_a       text;
  v_t_b       text;
  v_t_m       text;
  v_state_a   jsonb := '{"v":1,"cur":"c1","sel":"101","st":{"101:1":{"s":[[2,0,57],[2,2,57],[2,4,339]],"l":[0,0,0],"r":0}},"stat":{"used":{"110000000":10},"opens":1,"rerolls":0}}'::jsonb;
  v_state_b   jsonb := '{"v":1,"cur":"c1","sel":"101","st":{"101:1":{"s":[[2,0,57],[2,2,57],[2,4,339]],"l":[0,0,0],"r":0},"101:2":{"s":[[2,0,81],[2,2,70],[2,4,353]],"l":[0,0,0],"r":0}},"stat":{"used":{"110000000":30},"opens":2,"rerolls":0}}'::jsonb;
  v_sum_a     jsonb := '{"Attack":71,"Defence":57,"MaxHp":339,"PvPAttack":14}'::jsonb;
  v_use_a     jsonb := '{"110000000":10}'::jsonb;
  v_json      jsonb;
  v_rows      jsonb;
begin
  if has_function_privilege('anon', 'public.inner_path_state_get(text)', 'execute') = false
     or has_function_privilege('anon', 'public.inner_path_state_set(text,jsonb,integer,integer,integer,integer,jsonb,jsonb,integer,integer)', 'execute') = false
     or has_function_privilege('anon', 'public.inner_path_ranking(text,integer)', 'execute') = false then
    raise exception 'anon 이 내면의 길 함수를 부를 수 없습니다.';
  end if;

  begin
    insert into private.members (nickname, pin_hash, member_role)
    values ('내길검증' || substr(md5(random()::text), 1, 4), 'ip-verify', 'admin')
    returning * into v_admin_a;
    insert into private.members (nickname, pin_hash, member_role)
    values ('내길친구' || substr(md5(random()::text), 1, 4), 'ip-verify', 'admin')
    returning * into v_admin_b;
    insert into private.members (nickname, pin_hash, member_role)
    values ('내길문파' || substr(md5(random()::text), 1, 4), 'ip-verify', 'member')
    returning * into v_member;

    v_t_a := 'ipverify' || md5(random()::text) || md5(random()::text) || md5(random()::text);
    v_t_b := 'ipverify' || md5(random()::text) || md5(random()::text) || md5(random()::text);
    v_t_m := 'ipverify' || md5(random()::text) || md5(random()::text) || md5(random()::text);
    insert into private.member_sessions (member_id, token_hash, expires_at)
    values (v_admin_a.id, private.token_hash(v_t_a), now() + interval '10 minutes'),
           (v_admin_b.id, private.token_hash(v_t_b), now() + interval '10 minutes'),
           (v_member.id,  private.token_hash(v_t_m), now() + interval '10 minutes');

    -- ① 운영진 테스트 게이트 — 지금은 일반 문파원은 막힌다 (42501)
    begin
      perform public.inner_path_state_get(v_t_m);
      raise exception '일반 문파원 조회가 통과되었습니다.';
    exception when sqlstate '42501' then null;
    end;
    begin
      perform public.inner_path_ranking(v_t_m, 10);
      raise exception '일반 문파원 랭킹이 통과되었습니다.';
    exception when sqlstate '42501' then null;
    end;

    -- ② 저장한 적이 없으면 exists=false · balances 0
    v_json := public.inner_path_state_get(v_t_a);
    if (v_json ->> 'ok')::boolean is not true or (v_json ->> 'exists')::boolean is not false
       or (v_json -> 'balances' ->> '110000000')::integer <> 0 then
      raise exception '빈 진행 조회가 올바르지 않습니다: %', v_json;
    end if;

    -- ③ 저장 — 값 그대로 남는다
    v_json := public.inner_path_state_set(v_t_a, v_state_a, 432, 0, 0, 3, v_sum_a, v_use_a, 1, 0);
    if (v_json ->> 'ok')::boolean is not true or (v_json ->> 'updated_at') is null then
      raise exception '진행 저장이 실패했습니다: %', v_json;
    end if;

    -- ④ 조회 — 저장한 값·요약 그대로
    v_json := public.inner_path_state_get(v_t_a);
    if (v_json ->> 'exists')::boolean is not true or (v_json -> 'state') <> v_state_a
       or (v_json ->> 'combat_power')::integer <> 432
       or (v_json ->> 'legendary_count')::integer <> 3
       or (v_json -> 'stats_summary') <> v_sum_a
       or (v_json -> 'used_summary') <> v_use_a
       or (v_json ->> 'open_count')::integer <> 1 then
      raise exception '저장한 진행이 그대로 돌아오지 않았습니다: %', v_json;
    end if;

    -- ⑤ 다른 사람에게는 보이지 않는다 (분리)
    v_json := public.inner_path_state_get(v_t_b);
    if (v_json ->> 'exists')::boolean is not false then
      raise exception '남의 진행이 보였습니다: %', v_json;
    end if;
    v_json := public.inner_path_state_set(v_t_b, v_state_b, 990, 0, 0, 6, '{"Attack":120,"Defence":90,"MaxHp":700}'::jsonb, '{"110000000":30}'::jsonb, 2, 3);
    if (v_json ->> 'ok')::boolean is not true then
      raise exception '두 번째 문파원 저장이 실패했습니다: %', v_json;
    end if;
    v_json := public.inner_path_state_get(v_t_a);
    if (v_json -> 'state') <> v_state_a or (v_json ->> 'combat_power')::integer <> 432 then
      raise exception '다른 문파원의 저장이 내 진행을 바꿨습니다: %', v_json;
    end if;

    -- ⑥ 랭킹 — 전투력 내림차순 · 요약 필드 포함 · 원본 state/balances 없음 · is_me
    v_json := public.inner_path_ranking(v_t_a, 10);
    v_rows := v_json -> 'ranking';
    if jsonb_array_length(v_rows) < 2 then
      raise exception '랭킹에 두 사람이 보이지 않습니다: %', v_json;
    end if;
    if (v_rows -> 0 ->> 'nickname') = v_admin_a.nickname
       and (v_rows -> 0 ->> 'combat_power')::integer <> 990 then
      raise exception '랭킹 정렬이 올바르지 않습니다: %', v_json;
    end if;
    if (v_rows -> 0) ? 'state' or (v_rows -> 0) ? 'balances' then
      raise exception '랭킹에 원본 state·balances 가 나왔습니다: %', v_rows -> 0;
    end if;
    if not ((v_rows -> 0) ? 'stats_summary') or not ((v_rows -> 0) ? 'used_summary')
       or not ((v_rows -> 0) ? 'open_count') or not ((v_rows -> 0) ? 'reroll_count') then
      raise exception '랭킹 행에 상세보기 요약이 빠졌습니다: %', v_rows -> 0;
    end if;
    if (v_json -> 'me' ->> 'nickname') <> v_admin_a.nickname or (v_json -> 'me' ->> 'is_me')::boolean is not true then
      raise exception '랭킹 me 가 올바르지 않습니다: %', v_json -> 'me';
    end if;

    -- ⑦ 덮어쓰기
    v_json := public.inner_path_state_set(v_t_a, v_state_b, 1000, 0, 0, 6, '{"Attack":120,"Defence":90,"MaxHp":700}'::jsonb, '{"110000000":30}'::jsonb, 2, 3);
    if (v_json ->> 'ok')::boolean is not true then
      raise exception '덮어쓰기가 실패했습니다: %', v_json;
    end if;
    v_json := public.inner_path_state_get(v_t_a);
    if (v_json ->> 'combat_power')::integer <> 1000 or (v_json ->> 'reroll_count')::integer <> 3 then
      raise exception '덮어쓴 진행이 남지 않았습니다: %', v_json;
    end if;

    -- ⑧ 잘못된 값은 22023
    begin
      perform public.inner_path_state_set(v_t_a, null, 0, 0, 0, 0, '{}'::jsonb, '{}'::jsonb, 0, 0);
      raise exception '빈 값이 통과되었습니다.';
    exception when sqlstate '22023' then null;
    end;
    begin
      perform public.inner_path_state_set(v_t_a, '[1,2,3]'::jsonb, 0, 0, 0, 0, '{}'::jsonb, '{}'::jsonb, 0, 0);
      raise exception '배열이 통과되었습니다.';
    exception when sqlstate '22023' then null;
    end;
    begin
      perform public.inner_path_state_set(v_t_a, jsonb_build_object('pad', repeat('x', 310000)), 0, 0, 0, 0, '{}'::jsonb, '{}'::jsonb, 0, 0);
      raise exception '너무 큰 진행이 통과되었습니다.';
    exception when sqlstate '22023' then null;
    end;
    begin
      perform public.inner_path_state_set(v_t_a, v_state_a, -1, 0, 0, 0, '{}'::jsonb, '{}'::jsonb, 0, 0);
      raise exception '음수 전투력이 통과되었습니다.';
    exception when sqlstate '22023' then null;
    end;

    -- ⑨ 로그인 없이 부르면 28000
    begin
      perform public.inner_path_state_get('ipverifybadtokenthatislongenough000000000000000000');
      raise exception '없는 토큰이 통과되었습니다.';
    exception when sqlstate '28000' then null;
    end;

    -- ⑩ 게이트 한 줄 해제 → 일반 문파원도 자기 진행을 저장·조회할 수 있다 (되돌리기는 롤백으로)
    update private.inner_path_settings set admin_only = false, updated_at = now() where id = 1;
    v_json := public.inner_path_state_set(v_t_m, v_state_a, 390, 0, 0, 3, v_sum_a, v_use_a, 1, 0);
    if (v_json ->> 'ok')::boolean is not true then
      raise exception '게이트 해제 뒤 문파원 저장이 실패했습니다: %', v_json;
    end if;
    v_json := public.inner_path_state_get(v_t_m);
    if (v_json ->> 'exists')::boolean is not true or (v_json ->> 'combat_power')::integer <> 390 then
      raise exception '게이트 해제 뒤 문파원 조회가 실패했습니다: %', v_json;
    end if;

    raise exception 'rollback-check';   -- 확인용 행·세션·임시 문파원·게이트 변경을 모두 되돌립니다
  exception
    when others then
      if sqlerrm <> 'rollback-check' then raise; end if;
  end;

  raise notice '내면의 길 계정 저장·랭킹 확인 — 저장 · 조회 · 사람별 분리 · 랭킹 정렬/요약 · 덮어쓰기 · 잘못된 값 거절(22023) · 로그인 확인(28000) · 운영진 게이트(42501) · 한 줄 해제가 모두 정상입니다. 확인용 행은 저장되지 않았습니다.';
  raise notice '연못 마이그레이션 완료 — 내면의 길 진행·전투력(CP) 랭킹·재화 보유를 계정에 저장할 수 있습니다. (지금은 운영진 전용: admin_only=true)';
end $$;

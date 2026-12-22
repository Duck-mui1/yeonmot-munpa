-- ============================================================================
--  연못 (Yeonmot Munpa) · 계산기 「내 스펙·도술 설정」 계정별 자동 저장 (v866)
--    (파일 이름: supabase/migration-dosul-settings.sql)
--
--  대상: 이미 schema.sql · migration-dosul.sql 등으로 설치해 쓰는 Supabase 프로젝트
--  실행: Supabase 대시보드 → SQL Editor → 이 파일 전체를 붙여 넣고 Run
--        (여러 번 실행해도 같은 결과입니다 · 저장된 설정은 그대로 남습니다)
--
--  ■ 무엇이 더해지나 — 계산기 2 스펙의 「☁ 계정에 자동 저장」
--     · private.dosul_settings 표
--         member_id  uuid        (문파원 한 사람당 한 줄 · 탈퇴하면 함께 지워짐)
--         state      jsonb       (계산기 상태 전체 — ym.dosul.v1 저장 포맷 그대로)
--         updated_at timestamptz (마지막 저장 시각 · 다른 브라우저와 최신 우선 비교용)
--     · public.dosul_settings_get(p_token)
--         내 설정 1줄만 돌려줍니다 → { ok, exists, state, updated_at }
--         저장한 적이 없으면 { ok:true, exists:false, state:null, updated_at:null }
--     · public.dosul_settings_set(p_token, p_state)
--         내 설정을 저장(있으면 덮어쓰기)하고 { ok, updated_at } 를 돌려줍니다.
--
--  ■ SQL 을 실행하기 전에도 앱은 그대로 돕니다
--     앱은 함수가 없으면(PGRST202) 이 기기(localStorage)에만 저장하고,
--     2 스펙 아래에 「이 기기에만 저장 중」 이라고 조용히 안내합니다.
--
--  ■ 안전한가
--     · 멱등: create table if not exists · create or replace function · 권한 재부여
--     · 문파원 PIN·세션 같은 기존 기록은 건드리지 않습니다(표 하나를 더할 뿐).
--     · 한 사람의 설정은 그 사람 토큰으로만 읽고 쓸 수 있습니다(남의 설정 조회 불가).
--     · 크기(16,000자)·모양(객체 · 도술 8칸)이 막힌 값은 22023 으로 거절합니다.
--     · 확인 블록이 임시 문파원 둘로 실제로 저장·조회·분리·거절을 본 뒤
--       마지막에 전부 되돌립니다 — 문파에 남는 행은 없습니다.
--       실패하면 아무것도 바뀌지 않고 오류로 알려 줍니다.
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
-- ① private.dosul_settings — 문파원 한 사람당 한 줄(내 계산기 설정 전체)
-- ============================================================================
create table if not exists private.dosul_settings (
  member_id  uuid primary key references private.members (id) on delete cascade,
  state      jsonb not null,
  updated_at timestamptz not null default now()
);

comment on table private.dosul_settings is
  '⚔️ 도술·자사계산기 「내 스펙·도술 설정」 — 문파원 한 사람당 한 줄(ym.dosul.v1 전체 상태). RPC(dosul_settings_get / dosul_settings_set)로만 읽고 씁니다.';
comment on column private.dosul_settings.state is
  '계산기 상태 전체(ym.dosul.v1 저장 포맷) — 스펙·무기·사냥터 단계·물약·도술 8칸+궁극기·강화·돌파·신식 토글';
comment on column private.dosul_settings.updated_at is
  '마지막 저장 시각(서버 now()). 다른 기기·브라우저와 최신 우선 비교에 씁니다.';

-- 값이 망가진 줄이 들어가지 않도록 표에서도 한 번 더 막습니다
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'dosul_settings_state_shape' and conrelid = 'private.dosul_settings'::regclass
  ) then
    alter table private.dosul_settings
      add constraint dosul_settings_state_shape check (
        jsonb_typeof(state) = 'object'
        and char_length(state::text) <= 16000
        and (not (state ? 'slots')
             or (jsonb_typeof(state -> 'slots') = 'array'
                 and jsonb_array_length(state -> 'slots') = 8))
      );
  end if;
end $$;

alter table private.dosul_settings enable row level security;
revoke all on table private.dosul_settings from public, anon, authenticated;


-- ============================================================================
-- ② 내 설정 불러오기 — 로그인한 문파원의 1줄만
-- ============================================================================
create or replace function public.dosul_settings_get(
  p_token text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_row   private.dosul_settings;
begin
  select * into v_row
    from private.dosul_settings s
   where s.member_id = v_actor.member_id;

  if not found then
    return jsonb_build_object('ok', true, 'exists', false, 'state', null, 'updated_at', null);
  end if;

  return jsonb_build_object('ok', true, 'exists', true,
                            'state', v_row.state, 'updated_at', v_row.updated_at);
end;
$fn$;

comment on function public.dosul_settings_get(text) is
  '⚔️ 내 계산기 설정 불러오기 — 로그인한 문파원의 1줄만 { ok, exists, state, updated_at } 로 돌려줍니다.';

revoke all on function public.dosul_settings_get(text) from public;
grant execute on function public.dosul_settings_get(text) to anon, authenticated;


-- ============================================================================
-- ③ 내 설정 저장 — 없으면 넣고 있으면 덮어쓰기
-- ============================================================================
create or replace function public.dosul_settings_set(
  p_token text,
  p_state jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor   private.session_actor := private.current_member(p_token);
  v_updated timestamptz;
begin
  if p_state is null or jsonb_typeof(p_state) is distinct from 'object' then
    raise exception '계산기 설정이 올바르지 않아요.' using errcode = '22023';
  end if;
  if char_length(p_state::text) > 16000 then
    raise exception '계산기 설정이 너무 큽니다.' using errcode = '22023';
  end if;
  if p_state ? 'slots'
     and (jsonb_typeof(p_state -> 'slots') is distinct from 'array'
          or jsonb_array_length(p_state -> 'slots') <> 8) then
    raise exception '도술 8칸이 올바르지 않아요.' using errcode = '22023';
  end if;

  insert into private.dosul_settings (member_id, state, updated_at)
  values (v_actor.member_id, p_state, now())
  on conflict (member_id) do update
    set state = excluded.state,
        updated_at = now()
  returning updated_at into v_updated;

  return jsonb_build_object('ok', true, 'updated_at', v_updated);
end;
$fn$;

comment on function public.dosul_settings_set(text, jsonb) is
  '⚔️ 내 계산기 설정 저장 — 로그인한 문파원의 1줄을 넣거나 덮어쓰고 { ok, updated_at } 를 돌려줍니다.';

revoke all on function public.dosul_settings_set(text, jsonb) from public;
grant execute on function public.dosul_settings_set(text, jsonb) to anon, authenticated;


-- ============================================================================
-- ④ 확인 — 임시 문파원 둘로 실제로 저장·조회·분리·거절을 해 보고, 마지막에 전부 되돌립니다
-- ============================================================================
do $$
declare
  v_a      private.members;
  v_b      private.members;
  v_t_a    text;
  v_t_b    text;
  v_json   jsonb;
  v_state  jsonb := '{"slots": [1100070, 1100051, 1100040, 1100020, 1120010, 1070050, 1070012, 1070020], "mode": "hunt", "cdReducePct": 0, "hunt": {"myAtk": 58308, "groundId": "abyss:51"}}'::jsonb;
  v_first  timestamptz;
begin
  if has_function_privilege('anon', 'public.dosul_settings_get(text)', 'execute') = false
     or has_function_privilege('anon', 'public.dosul_settings_set(text,jsonb)', 'execute') = false then
    raise exception 'anon 이 계산기 설정 함수를 부를 수 없습니다.';
  end if;

  begin
    insert into private.members (nickname, pin_hash, member_role)
    values ('설정검증' || substr(md5(random()::text), 1, 4), 'ds-verify', 'member')
    returning * into v_a;
    insert into private.members (nickname, pin_hash, member_role)
    values ('설정친구' || substr(md5(random()::text), 1, 4), 'ds-verify', 'member')
    returning * into v_b;

    v_t_a := 'dssetverify' || md5(random()::text) || md5(random()::text) || md5(random()::text);
    v_t_b := 'dssetverify' || md5(random()::text) || md5(random()::text) || md5(random()::text);
    insert into private.member_sessions (member_id, token_hash, expires_at)
    values (v_a.id, private.token_hash(v_t_a), now() + interval '10 minutes'),
           (v_b.id, private.token_hash(v_t_b), now() + interval '10 minutes');

    -- ① 저장한 적이 없으면 exists=false
    v_json := public.dosul_settings_get(v_t_a);
    if (v_json ->> 'ok')::boolean is not true or (v_json ->> 'exists')::boolean is not false then
      raise exception '빈 설정 조회가 올바르지 않습니다: %', v_json;
    end if;

    -- ② 저장 — 값이 그대로 남는다
    v_json := public.dosul_settings_set(v_t_a, v_state);
    if (v_json ->> 'ok')::boolean is not true or (v_json ->> 'updated_at') is null then
      raise exception '설정 저장이 실패했습니다: %', v_json;
    end if;
    v_first := (v_json ->> 'updated_at')::timestamptz;

    -- ③ 조회 — 저장한 값 그대로
    v_json := public.dosul_settings_get(v_t_a);
    if (v_json ->> 'exists')::boolean is not true or (v_json -> 'state') <> v_state then
      raise exception '저장한 설정이 그대로 돌아오지 않았습니다: %', v_json;
    end if;

    -- ④ 다른 사람에게는 보이지 않는다
    v_json := public.dosul_settings_get(v_t_b);
    if (v_json ->> 'exists')::boolean is not false then
      raise exception '남의 설정이 보였습니다: %', v_json;
    end if;
    v_json := public.dosul_settings_set(v_t_b, '{"slots": [null, null, null, null, null, null, null, null], "mode": "raid"}'::jsonb);
    if (v_json ->> 'ok')::boolean is not true then
      raise exception '두 번째 문파원 저장이 실패했습니다: %', v_json;
    end if;
    v_json := public.dosul_settings_get(v_t_a);
    if (v_json -> 'state') <> v_state then
      raise exception '다른 문파원의 저장이 내 설정을 바꿨습니다: %', v_json;
    end if;

    -- ⑤ 다시 저장하면 덮어쓰고 updated_at 이 새로 찍힌다
    v_json := public.dosul_settings_set(v_t_a, '{"slots": [null, null, null, null, null, null, null, null], "mode": "raid"}'::jsonb);
    if (v_json ->> 'ok')::boolean is not true
       or (v_json ->> 'updated_at')::timestamptz < v_first then
      raise exception '덮어쓰기가 실패했습니다: %', v_json;
    end if;
    v_json := public.dosul_settings_get(v_t_a);
    if (v_json -> 'state' ->> 'mode') <> 'raid' then
      raise exception '덮어쓴 설정이 남지 않았습니다: %', v_json;
    end if;

    -- ⑥ 잘못된 값은 22023
    begin
      perform public.dosul_settings_set(v_t_a, null);
      raise exception '빈 값이 통과되었습니다.';
    exception when sqlstate '22023' then null;
    end;
    begin
      perform public.dosul_settings_set(v_t_a, '[1, 2, 3]'::jsonb);
      raise exception '배열이 통과되었습니다.';
    exception when sqlstate '22023' then null;
    end;
    begin
      perform public.dosul_settings_set(v_t_a, '{"slots": [1, 2, 3]}'::jsonb);
      raise exception '8칸이 아닌 도술이 통과되었습니다.';
    exception when sqlstate '22023' then null;
    end;
    begin
      perform public.dosul_settings_set(v_t_a, jsonb_build_object('hunt', repeat('x', 17000)));
      raise exception '너무 큰 설정이 통과되었습니다.';
    exception when sqlstate '22023' then null;
    end;

    -- ⑦ 로그인 없이 부르면 28000
    begin
      perform public.dosul_settings_get('dssetverifybadtokendsverifybadtokendsverifybad');
      raise exception '없는 토큰이 통과되었습니다.';
    exception when sqlstate '28000' then null;
    end;
    begin
      perform public.dosul_settings_set('dssetverifybadtokendsverifybadtokendsverifybad', v_state);
      raise exception '없는 토큰 저장이 통과되었습니다.';
    exception when sqlstate '28000' then null;
    end;

    raise exception 'rollback-check';   -- 확인용 행·세션·임시 문파원을 모두 되돌립니다
  exception
    when others then
      if sqlerrm <> 'rollback-check' then raise; end if;
  end;

  raise notice '계산기 설정 자동 저장 확인 — 저장 · 조회 · 사람별 분리 · 덮어쓰기 · 잘못된 값 거절 · 로그인 확인이 모두 정상입니다. 확인용 행은 저장되지 않았습니다.';
  raise notice '연못 마이그레이션 완료 — 계산기 「내 스펙·도술 설정」을 계정에 자동 저장할 수 있습니다.';
end $$;

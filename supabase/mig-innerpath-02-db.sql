-- ============================================================================
--  연못 · 🧘 내면의 길 2단계 — 재화 구매(포인트) + 매일 출석 지급   (DB 몫 · 오팅이)
--
--  준형님 확정(12/24 11:38~11:41 도깨비 작업방)
--    · 요혼석(110000000) 1개 = 1P · 천요석(110000010) 1개 = 10P · 금강 요혼석(110000040) 1개 = 10P
--    · 매일 출석체크 한 번에 요혼석 250개 · 천요석 25개 지급
--    · 랭킹은 초기화하지 않고 계속 쌓임(표 구조 그대로)
--
--  더하는 것만 있습니다. 기존 표·기존 행은 건드리지 않습니다.
--   ① public.inner_path_buy_currency(p_token, p_currency, p_qty) — 포인트로 재화 구매
--   ② public.mark_attendance(...) 교체 — 출석이 새로 잡힌 날에만 내면의 길 재화 250/25 지급
--      (기존 포인트 500·연속 7일 1,000 지급은 그대로 둡니다)
--
--  켜는 것은 준형님이 정합니다: 지금은 운영진 전용 게이트(inner_path_settings.admin_only)를 그대로 둡니다.
--  되돌리기:
--    drop function if exists public.inner_path_buy_currency(text, integer, integer);
--    (mark_attendance 는 이전 정의로 다시 만들면 됩니다 — 아래 주석 참고)
-- ============================================================================

-- ① 재화 구매 ---------------------------------------------------------------
create or replace function public.inner_path_buy_currency(
  p_token text,
  p_currency integer,
  p_qty integer default 1
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_qty   integer := coalesce(p_qty, 1);
  v_price integer;
  v_total integer;
  v_bal   integer;
  v_state private.inner_path_states;
begin
  perform private.inner_path_gate(p_token);

  v_price := case p_currency
    when 110000000 then 1     -- 요혼석
    when 110000010 then 10    -- 천요석
    when 110000040 then 10    -- 금강 요혼석
    else null end;
  if v_price is null then
    raise exception '살 수 없는 재화예요.' using errcode = '22023';
  end if;
  if v_qty < 1 or v_qty > 99 then
    raise exception '한 번에 1개부터 99개까지 살 수 있어요.' using errcode = '22023';
  end if;

  v_total := v_price * v_qty;

  /* 같은 순간에 다른 기기에서 사는 경우가 겹치지 않게 회원 행을 먼저 잠급니다 */
  perform 1 from private.members where id = v_actor.member_id for update;

  update private.members set point_balance = point_balance - v_total
   where id = v_actor.member_id and point_balance >= v_total
  returning point_balance into v_bal;
  if v_bal is null then
    raise exception '포인트가 부족해요. (%개 · %P 필요)', v_qty, to_char(v_total, 'FM999,999,999') using errcode = '22023';
  end if;

  insert into private.point_ledger (member_id, delta, reason, ref)
  values (v_actor.member_id, -v_total, 'inner_path_buy', 'buy:' || p_currency || ':' || v_qty);

  insert into private.inner_path_states (member_id, state, yohon_count, cheonyo_count, geumgang_count, updated_at)
  values (
    v_actor.member_id,
    '{}'::jsonb,
    case when p_currency = 110000000 then v_qty else 0 end,
    case when p_currency = 110000010 then v_qty else 0 end,
    case when p_currency = 110000040 then v_qty else 0 end,
    now())
  on conflict (member_id) do update set
    yohon_count    = private.inner_path_states.yohon_count    + case when p_currency = 110000000 then v_qty else 0 end,
    cheonyo_count  = private.inner_path_states.cheonyo_count  + case when p_currency = 110000010 then v_qty else 0 end,
    geumgang_count = private.inner_path_states.geumgang_count + case when p_currency = 110000040 then v_qty else 0 end,
    updated_at     = now();

  select * into v_state from private.inner_path_states where member_id = v_actor.member_id;
  return jsonb_build_object('ok', true, 'currency', p_currency, 'qty', v_qty,
                            'price', v_price, 'total', v_total, 'balance', v_bal,
                            'balances', jsonb_build_object(
                              'yohon', v_state.yohon_count,
                              'cheonyo', v_state.cheonyo_count,
                              'geumgang', v_state.geumgang_count));
end $fn$;

revoke all on function public.inner_path_buy_currency(text, integer, integer) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.inner_path_buy_currency(text, integer, integer) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function public.inner_path_buy_currency(text, integer, integer) from authenticated';
  end if;
end $$;
grant execute on function public.inner_path_buy_currency(text, integer, integer) to anon, authenticated;

comment on function public.inner_path_buy_currency(text, integer, integer) is
  '🧘 내면의 길 재화 구매 — 요혼석 1P · 천요석 10P · 금강 요혼석 10P. 포인트 차감·장부 기록·보유 수량 증가를 한 번에.';

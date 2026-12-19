-- 숙제 체크 초기화 기준 (준형님 12/19 10:46 지시)
--   일일       : 매일 새벽 5시
--   주간       : 매주 수요일 새벽 5시
--   매칭서버   : 2주마다 수요일 새벽 5시, 이번 초기화 2026-12-30 (다음 2027-01-13)
--
-- 원칙
--   1) 주기 계산은 서버(private.hw_period_key)가 기준입니다. 기기 시계가 틀려도 초기화 시점이 흔들리지 않습니다.
--   2) 체크는 기간 열쇠(period_key)로 저장되고, 읽을 때 현재 기간의 행만 돌려줍니다 → 그 시각이 지나면 자동으로 비어 보입니다.
--   3) 지난 기간 행은 그 사람이 다음에 체크를 저장할 때 정리합니다(표를 계속 가볍게 유지).
--   4) 화면에 보이는 「다음 초기화」 시각은 앱이 같은 규칙으로 계산합니다(js/app.js hwNextReset).
--
-- 적용 전 확인: 이 파일은 아직 서버에 적용하지 않았습니다. 준형님 확인 뒤에 적용합니다.

begin;

-- 1) 기간 열쇠 계산 ---------------------------------------------------------
create or replace function private.hw_period_key(p_seg text)
returns text
language plpgsql
stable
set search_path to ''
as $function$
declare
  v_date date := ((now() at time zone 'Asia/Seoul') - interval '5 hours')::date;
  v_wed date;
  v_weeks int;
  v_anchor date := date '2026-12-16';   -- 2026-12-30 초기화의 2주 전 수요일
begin
  if p_seg = 'daily' then
    return to_char(v_date, 'YYYY-MM-DD');
  end if;

  v_wed := v_date - ((extract(dow from v_date)::int - 3 + 7) % 7);

  if p_seg = 'weekly' then
    return to_char(v_wed, 'YYYY-MM-DD');
  end if;

  -- 매칭서버: 기준일에서 2주 단위로 묶습니다.
  v_weeks := floor((v_wed - v_anchor)::numeric / 7);
  if (v_weeks % 2) <> 0 then
    v_weeks := v_weeks - 1;
  end if;
  return to_char(v_anchor + (v_weeks * 7), 'YYYY-MM-DD');
end $function$;

-- 2) 다음 초기화 시각 (참고용 — 앱이 같은 값을 계산합니다) -------------------
create or replace function public.hw_next_reset(p_seg text)
returns timestamptz
language plpgsql
stable
set search_path to ''
as $function$
declare
  v_key date := private.hw_period_key(p_seg)::date;
  v_span int := case p_seg when 'daily' then 1 when 'server' then 14 else 7 end;
begin
  return ((v_key + v_span) + time '05:00') at time zone 'Asia/Seoul';
end $function$;

-- 3) 읽기 — 지금 기간의 체크만 돌려줍니다 -----------------------------------
create or replace function public.homework_state(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('seg', h.seg, 'period', h.period_key, 'item', h.item_key,
                                         'on', h.checked, 'at', h.updated_at) order by h.seg, h.item_key)
      from private.homework_checks h
     where h.member_id = v_actor.member_id
       and h.period_key = private.hw_period_key(h.seg)), '[]'::jsonb);
end $function$;

-- 4) 쓰기 — 기간 열쇠는 서버가 정하고, 지난 기간 행은 그 자리에서 정리 ------
create or replace function public.homework_set(p_token text, p_seg text, p_period text, p_item text, p_on boolean)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_key text;
begin
  if p_seg not in ('daily','weekly','server') then
    raise exception '구분이 올바르지 않아요.' using errcode = '22023';
  end if;
  if p_item is null or char_length(p_item) not between 1 and 120 then
    raise exception '값이 올바르지 않아요.' using errcode = '22023';
  end if;

  v_key := private.hw_period_key(p_seg);

  delete from private.homework_checks
   where member_id = v_actor.member_id and seg = p_seg and period_key <> v_key;

  if coalesce(p_on, false) then
    insert into private.homework_checks (member_id, seg, period_key, item_key, checked, updated_at)
    values (v_actor.member_id, p_seg, v_key, p_item, true, now())
    on conflict (member_id, seg, period_key, item_key)
      do update set checked = true, updated_at = now();
  else
    delete from private.homework_checks
     where member_id = v_actor.member_id and seg = p_seg and period_key = v_key and item_key = p_item;
  end if;

  return jsonb_build_object('seg', p_seg, 'period', v_key, 'item', p_item, 'on', coalesce(p_on, false));
end $function$;

commit;

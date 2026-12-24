-- ============================================================================
--  🧘 내면의 길 — 운영진 수동 지급 (준형님 12/24 12:29 "시작하면 그때 요혼석 천요석을 분배할거고")
--
--  · 운영진(관리자·운영진·AI관리자)만 부를 수 있습니다. 문파원에게는 열리지 않습니다.
--  · 한 번에 여러 명에게 줄 수 있습니다 — 전원 같은 수량, 또는 명단에 각각.
--  · 지급할 때마다 장부(private.inner_path_grants)에 남습니다: 누구에게 · 무슨 재화 · 몇 개 · 누가 줬는지 · 언제.
--  · 이 파일은 준비용입니다. 실제 지급은 준형님이 「시작」한 뒤 운영진 화면에서 합니다.
--
--  되돌리기: drop function public.inner_path_admin_grant(text, jsonb, text);
--            drop function public.inner_path_grant_log(text, integer);
--            drop table private.inner_path_grants;
-- ============================================================================

create table if not exists private.inner_path_grants (
  id          bigserial primary key,
  member_id   uuid not null references private.members(id) on delete cascade,
  currency    integer not null,
  qty         integer not null check (qty > 0),
  granted_by  uuid references private.members(id),
  note        text,
  created_at  timestamptz not null default now()
);
create index if not exists inner_path_grants_member_idx on private.inner_path_grants (member_id, created_at desc);
create index if not exists inner_path_grants_created_idx on private.inner_path_grants (created_at desc);

comment on table private.inner_path_grants is '내면의 길 재화 수동 지급 장부 — 누구에게·무슨 재화·몇 개·누가 줬는지';

-- ── 지급 ────────────────────────────────────────────────────────────────────
--  p_items 예시 ① 여러 명에게 각각: [{"member_id":"...","currency":110000000,"qty":250},
--                                    {"member_id":"...","currency":110000010,"qty":25}]
--  p_items 예시 ② 전원 같은 수량:   {"member_ids":["...","..."],"currency":110000000,"qty":250}
create or replace function public.inner_path_admin_grant(
  p_token text,
  p_items jsonb,
  p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_rows jsonb;
  v_n integer := 0;
  v_tot_y bigint := 0;
  v_tot_c bigint := 0;
  v_tot_g bigint := 0;
  v_per jsonb;
  r record;
begin
  if v_actor.member_role not in ('admin','officer','ai_admin') then
    raise exception '지급은 운영진만 할 수 있어요.' using errcode = '42501';
  end if;
  if p_items is null then
    raise exception '지급할 내용이 없어요.' using errcode = '22023';
  end if;

  -- ①/② 두 모양을 한 줄짜리 목록으로 폅니다
  if jsonb_typeof(p_items) = 'array' then
    v_rows := p_items;
  elsif jsonb_typeof(p_items) = 'object' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'member_id', m.value,
             'currency', p_items->'currency',
             'qty', p_items->'qty')), '[]'::jsonb)
      into v_rows
      from jsonb_array_elements(coalesce(p_items->'member_ids','[]'::jsonb)) m;
  else
    raise exception '지급 내용 형식이 올바르지 않아요.' using errcode = '22023';
  end if;

  if jsonb_array_length(v_rows) = 0 then
    raise exception '지급할 사람이 없어요.' using errcode = '22023';
  end if;
  if jsonb_array_length(v_rows) > 500 then
    raise exception '한 번에 500건까지만 지급할 수 있어요.' using errcode = '22023';
  end if;

  for r in
    select (x->>'member_id')::uuid as member_id,
           (x->>'currency')::integer as currency,
           (x->>'qty')::integer as qty
      from jsonb_array_elements(v_rows) x
  loop
    if r.member_id is null or r.qty is null or r.qty < 1 or r.qty > 999999 then
      raise exception '수량이 올바르지 않아요. (1~999,999)' using errcode = '22023';
    end if;
    if r.currency not in (110000000, 110000010, 110000040) then
      raise exception '지급할 수 없는 재화예요.' using errcode = '22023';
    end if;
    if not exists (select 1 from private.members where id = r.member_id) then
      raise exception '없는 회원이에요.' using errcode = '22023';
    end if;

    insert into private.inner_path_states (member_id, state, yohon_count, cheonyo_count, geumgang_count, updated_at)
    values (r.member_id, '{}'::jsonb,
            case when r.currency = 110000000 then r.qty else 0 end,
            case when r.currency = 110000010 then r.qty else 0 end,
            case when r.currency = 110000040 then r.qty else 0 end,
            now())
    on conflict (member_id) do update set
      yohon_count    = private.inner_path_states.yohon_count    + case when r.currency = 110000000 then r.qty else 0 end,
      cheonyo_count  = private.inner_path_states.cheonyo_count  + case when r.currency = 110000010 then r.qty else 0 end,
      geumgang_count = private.inner_path_states.geumgang_count + case when r.currency = 110000040 then r.qty else 0 end,
      updated_at     = now();

    insert into private.inner_path_grants (member_id, currency, qty, granted_by, note)
    values (r.member_id, r.currency, r.qty, v_actor.member_id, nullif(btrim(coalesce(p_note,'')), ''));

    v_n := v_n + 1;
    if r.currency = 110000000 then v_tot_y := v_tot_y + r.qty;
    elsif r.currency = 110000010 then v_tot_c := v_tot_c + r.qty;
    else v_tot_g := v_tot_g + r.qty; end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
           'member_id', s.member_id,
           'nickname', m.nickname,
           'yohon', s.yohon_count,
           'cheonyo', s.cheonyo_count,
           'geumgang', s.geumgang_count)), '[]'::jsonb)
    into v_per
    from private.inner_path_states s
    join private.members m on m.id = s.member_id
   where s.member_id in (select distinct (x->>'member_id')::uuid from jsonb_array_elements(v_rows) x);

  return jsonb_build_object('ok', true, 'granted', v_n,
    'total', jsonb_build_object('yohon', v_tot_y, 'cheonyo', v_tot_c, 'geumgang', v_tot_g),
    'members', v_per);
end $fn$;

revoke all on function public.inner_path_admin_grant(text, jsonb, text) from public;
grant execute on function public.inner_path_admin_grant(text, jsonb, text) to anon, authenticated;

-- ── 지급 장부 보기 (운영진만) ────────────────────────────────────────────────
create or replace function public.inner_path_grant_log(
  p_token text,
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_actor private.session_actor := private.current_member(p_token);
  v_lim integer := least(greatest(coalesce(p_limit, 100), 1), 500);
  v_rows jsonb;
begin
  if v_actor.member_role not in ('admin','officer','ai_admin') then
    raise exception '지급 장부는 운영진만 볼 수 있어요.' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id,
           'member_id', g.member_id,
           'nickname', m.nickname,
           'currency', g.currency,
           'qty', g.qty,
           'granted_by', g.granted_by,
           'granted_by_name', gm.nickname,
           'note', g.note,
           'created_at', g.created_at) order by g.created_at desc), '[]'::jsonb)
    into v_rows
    from (select * from private.inner_path_grants order by created_at desc limit v_lim) g
    join private.members m on m.id = g.member_id
    left join private.members gm on gm.id = g.granted_by;
  return jsonb_build_object('ok', true, 'count', jsonb_array_length(v_rows), 'grants', v_rows);
end $fn$;

revoke all on function public.inner_path_grant_log(text, integer) from public;
grant execute on function public.inner_path_grant_log(text, integer) to anon, authenticated;

comment on function public.inner_path_admin_grant(text, jsonb, text) is
  '🧘 내면의 길 재화 수동 지급 — 운영진만. 여러 명 동시 지급(각각/전원 같은 수량)과 장부 기록.';

-- 2026-12-24 · 내면의 길 재화 획득 로그 (준형님 12:33~12:34 지시)
--  · 요혼석·천요석·금강 요혼석의 오르내림을 포인트 장부와 완전히 분리해 따로 남깁니다.
--  · 앞으로 재화가 바뀌는 경로가 늘어도 자동으로 남도록, 재화 칸이 바뀌면 무조건 기록되는 방식을 씁니다.
--  · 이유(출석체크·구매·운영진 지급)는 각 기능이 잠깐 표시를 남기고, 기록기는 그 표시를 읽습니다.
--    (표시가 없으면 '기타')

begin;

-- ① 장부
create table if not exists private.inner_path_currency_log (
  id          bigserial primary key,
  member_id   uuid        not null,
  currency    integer     not null,
  delta       integer     not null,
  reason      text        not null default 'etc',
  ref         text,
  created_at  timestamptz not null default now()
);

create index if not exists inner_path_currency_log_member_idx
  on private.inner_path_currency_log (member_id, created_at desc, id desc);

comment on table private.inner_path_currency_log is '내면의 길 재화(요혼석·천요석·금강 요혼석) 획득/사용 기록. 포인트 장부와 분리.';

-- ② 기록기 — 재화 칸이 바뀌면 자동으로 남깁니다
create or replace function private.inner_path_currency_log_tg()
returns trigger
language plpgsql
as $$
declare
  v_reason text := coalesce(nullif(current_setting('inner_path.cur_reason', true), ''), 'etc');
  v_ref    text := nullif(current_setting('inner_path.cur_ref', true), '');
begin
  if tg_op = 'INSERT' then
    if coalesce(new.yohon_count, 0) <> 0 then
      insert into private.inner_path_currency_log (member_id, currency, delta, reason, ref)
      values (new.member_id, 110000000, new.yohon_count, v_reason, v_ref);
    end if;
    if coalesce(new.cheonyo_count, 0) <> 0 then
      insert into private.inner_path_currency_log (member_id, currency, delta, reason, ref)
      values (new.member_id, 110000010, new.cheonyo_count, v_reason, v_ref);
    end if;
    if coalesce(new.geumgang_count, 0) <> 0 then
      insert into private.inner_path_currency_log (member_id, currency, delta, reason, ref)
      values (new.member_id, 110000040, new.geumgang_count, v_reason, v_ref);
    end if;
    return null;
  end if;

  if new.yohon_count is distinct from old.yohon_count then
    insert into private.inner_path_currency_log (member_id, currency, delta, reason, ref)
    values (new.member_id, 110000000, coalesce(new.yohon_count,0) - coalesce(old.yohon_count,0), v_reason, v_ref);
  end if;
  if new.cheonyo_count is distinct from old.cheonyo_count then
    insert into private.inner_path_currency_log (member_id, currency, delta, reason, ref)
    values (new.member_id, 110000010, coalesce(new.cheonyo_count,0) - coalesce(old.cheonyo_count,0), v_reason, v_ref);
  end if;
  if new.geumgang_count is distinct from old.geumgang_count then
    insert into private.inner_path_currency_log (member_id, currency, delta, reason, ref)
    values (new.member_id, 110000040, coalesce(new.geumgang_count,0) - coalesce(old.geumgang_count,0), v_reason, v_ref);
  end if;
  return null;
end $$;

drop trigger if exists inner_path_currency_log_trg on private.inner_path_states;
create trigger inner_path_currency_log_trg
  after insert or update on private.inner_path_states
  for each row execute function private.inner_path_currency_log_tg();

-- ③ 조회 — 본인 것만, 최근 것부터
create or replace function public.inner_path_currency_log(p_token text, p_limit integer default 20, p_offset integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_actor  private.session_actor := private.current_member(p_token);
  v_limit  integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total  bigint;
  v_rows   jsonb;
begin
  select count(*) into v_total
    from private.inner_path_currency_log l
   where l.member_id = v_actor.member_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id',            x.id,
           'at',            x.created_at,
           'currency',      x.currency,
           'currency_name', case x.currency
                              when 110000000 then '요혼석'
                              when 110000010 then '천요석'
                              when 110000040 then '금강 요혼석'
                              else '재화' end,
           'delta',         x.delta,
           'reason',        x.reason,
           'reason_label',  case x.reason
                              when 'attendance' then '출석체크'
                              when 'buy'        then '구매'
                              when 'grant'      then '운영진 지급'
                              else '기타' end
         ) order by x.created_at desc, x.id desc), '[]'::jsonb)
    into v_rows
    from (select * from private.inner_path_currency_log l
           where l.member_id = v_actor.member_id
           order by l.created_at desc, l.id desc
           limit v_limit offset v_offset) x;

  return jsonb_build_object('ok', true, 'total', v_total,
                            'limit', v_limit, 'offset', v_offset, 'rows', v_rows);
end $$;

grant execute on function public.inner_path_currency_log(text, integer, integer) to anon, authenticated;

-- ④ 지금까지의 실제 구매 기록 옮겨 담기 (포인트 장부에 있던 구매 2건)
insert into private.inner_path_currency_log (member_id, currency, delta, reason, ref, created_at)
select l.member_id,
       split_part(l.ref, ':', 2)::integer,
       split_part(l.ref, ':', 3)::integer,
       'buy',
       l.ref,
       l.created_at
  from private.point_ledger l
 where l.reason = 'inner_path_buy'
   and l.ref like 'buy:%:%'
   and split_part(l.ref, ':', 2) in ('110000000','110000010','110000040')
   and not exists (
     select 1 from private.inner_path_currency_log c
      where c.member_id = l.member_id and c.ref = l.ref and c.created_at = l.created_at);

commit;

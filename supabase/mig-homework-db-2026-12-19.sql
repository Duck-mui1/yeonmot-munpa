-- 숙제 체크를 기기가 아니라 서버에 문파원별로 저장합니다 (준형님 결정 12/19, 오즈 전달).
-- 전에는 이 기기의 localStorage 에만 있어서 다른 기기·다른 화면에서 보이지 않았습니다.
-- 되돌리기: mig-homework-db-2026-12-19.ROLLBACK.sql
begin;

create table if not exists private.homework_checks (
  member_id   uuid not null references private.members (id) on delete cascade,
  seg         text not null check (seg in ('daily','weekly','server')),
  period_key  text not null check (char_length(period_key) between 4 and 20),
  item_key    text not null check (char_length(item_key) between 1 and 120),
  checked     boolean not null default true,
  updated_at  timestamptz not null default now(),
  primary key (member_id, seg, period_key, item_key)
);
create index if not exists homework_checks_period_idx on private.homework_checks (seg, period_key);

alter table private.homework_checks enable row level security;
revoke all on table private.homework_checks from public, anon, authenticated;

-- 내 숙제 상태 (최근 40일치, 세그먼트·기간별)
create or replace function public.homework_state(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('seg', h.seg, 'period', h.period_key, 'item', h.item_key,
                                         'on', h.checked, 'at', h.updated_at) order by h.seg, h.period_key, h.item_key)
      from private.homework_checks h
     where h.member_id = v_actor.member_id
       and h.updated_at > now() - interval '40 days'), '[]'::jsonb);
end $$;

-- 체크/해제
create or replace function public.homework_set(p_token text, p_seg text, p_period text, p_item text, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  if p_seg not in ('daily','weekly','server') then
    raise exception '구분이 올바르지 않아요.' using errcode = '22023';
  end if;
  if p_period is null or char_length(p_period) not between 4 and 20
     or p_item is null or char_length(p_item) not between 1 and 120 then
    raise exception '값이 올바르지 않아요.' using errcode = '22023';
  end if;
  if coalesce(p_on, false) then
    insert into private.homework_checks (member_id, seg, period_key, item_key, checked, updated_at)
    values (v_actor.member_id, p_seg, p_period, p_item, true, now())
    on conflict (member_id, seg, period_key, item_key)
      do update set checked = true, updated_at = now();
  else
    delete from private.homework_checks
     where member_id = v_actor.member_id and seg = p_seg and period_key = p_period and item_key = p_item;
  end if;
  return jsonb_build_object('seg', p_seg, 'period', p_period, 'item', p_item, 'on', coalesce(p_on, false));
end $$;

-- 운영진: 그 기간에 누가 무엇을 했는지 전부 보기
create or replace function public.admin_homework_state(p_token text, p_seg text, p_period text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '운영진만 볼 수 있어요.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('nick', m.nickname, 'item', h.item_key, 'on', h.checked, 'at', h.updated_at)
                     order by m.nickname, h.item_key)
      from private.homework_checks h join private.members m on m.id = h.member_id
     where h.seg = p_seg and h.period_key = p_period), '[]'::jsonb);
end $$;

grant execute on function public.homework_state(text) to anon, authenticated;
grant execute on function public.homework_set(text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.admin_homework_state(text, text, text) to anon, authenticated;

commit;

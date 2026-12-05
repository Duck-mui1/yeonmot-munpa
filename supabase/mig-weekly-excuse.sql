-- 주간보고 「사전 불참」 체크 (운영진 전용, 컨텐츠별·주별). 표시용이며 점수·포인트에는 영향이 없습니다.
-- 닉네임은 DB에만 저장합니다(주간보고 data 의 이름과 같은 글자로 연결). 되돌리기: mig-weekly-excuse.ROLLBACK.sql
begin;
create table if not exists private.weekly_excuses (
  week_start  date not null,
  content_key text not null check (content_key in ('yosin','gyegye','mihok','singi')),
  nick        text not null check (char_length(nick) between 1 and 60),
  set_by      uuid,
  set_at      timestamptz not null default now(),
  primary key (week_start, content_key, nick)
);
alter table private.weekly_excuses enable row level security;
revoke all on table private.weekly_excuses from public, anon, authenticated;

create or replace function public.admin_weekly_excuse_list(p_token text, p_week date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '운영진만 볼 수 있어요.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('key', e.content_key, 'nick', e.nick) order by e.content_key, e.nick)
                     from private.weekly_excuses e where e.week_start = p_week), '[]'::jsonb);
end $$;

create or replace function public.admin_weekly_excuse_set(p_token text, p_week date, p_key text, p_nick text, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  if v_actor.member_role not in ('admin', 'officer') then
    raise exception '운영진만 바꿀 수 있어요.' using errcode = '42501';
  end if;
  if p_week is null or p_key not in ('yosin','gyegye','mihok','singi') or p_nick is null or char_length(p_nick) not between 1 and 60 then
    raise exception '값이 올바르지 않아요.' using errcode = '22023';
  end if;
  if not exists (select 1 from private.weekly_reports w where w.week_start = p_week) then
    raise exception '그 주의 주간보고가 없어요.' using errcode = '22023';
  end if;
  if coalesce(p_on, false) then
    insert into private.weekly_excuses(week_start, content_key, nick, set_by) values (p_week, p_key, p_nick, v_actor.member_id)
    on conflict do nothing;
  else
    delete from private.weekly_excuses where week_start = p_week and content_key = p_key and nick = p_nick;
  end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.admin_weekly_excuse_list(text, date) from public;
revoke all on function public.admin_weekly_excuse_set(text, date, text, text, boolean) from public;
grant execute on function public.admin_weekly_excuse_list(text, date) to anon, authenticated;
grant execute on function public.admin_weekly_excuse_set(text, date, text, text, boolean) to anon, authenticated;
commit;

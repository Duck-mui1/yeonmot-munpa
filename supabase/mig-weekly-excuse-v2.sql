-- 사전 불참 체크 v2: 참석 현황 명단(컨텐츠 탭)으로 이동. 저장 기준을 이름 글자에서 문파원 번호로 바꿉니다.
-- 표는 비어 있는 상태에서만 적용합니다(0행 확인). 되돌리기: mig-weekly-excuse-v2.ROLLBACK.sql
begin;
do $$ begin
  if (select count(*) from private.weekly_excuses) > 0 then raise exception 'weekly_excuses 가 비어 있지 않아요.'; end if;
end $$;
drop function if exists public.admin_weekly_excuse_set(text, date, text, text, boolean);
drop function if exists public.admin_weekly_excuse_list(text, date);
alter table private.weekly_excuses drop constraint weekly_excuses_pkey;
alter table private.weekly_excuses drop column nick;
alter table private.weekly_excuses add column member_id uuid not null references private.members(id) on delete cascade;
alter table private.weekly_excuses add primary key (week_start, content_key, member_id);

create function public.admin_weekly_excuse_list(p_token text, p_week date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  if v_actor.member_role not in ('admin', 'officer', 'ai_admin') then
    raise exception '운영진만 볼 수 있어요.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('key', e.content_key, 'member_id', e.member_id, 'nick', m.nickname) order by e.content_key, m.nickname)
                     from private.weekly_excuses e join private.members m on m.id = e.member_id where e.week_start = p_week), '[]'::jsonb);
end $$;

create function public.admin_weekly_excuse_set(p_token text, p_week date, p_key text, p_member uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_actor private.session_actor := private.current_member(p_token);
begin
  if v_actor.member_role not in ('admin', 'officer') then
    raise exception '운영진만 바꿀 수 있어요.' using errcode = '42501';
  end if;
  if p_week is null or p_key not in ('yosin','gyegye','mihok','singi') or p_member is null
     or extract(dow from p_week) <> 3 then
    raise exception '값이 올바르지 않아요.' using errcode = '22023';
  end if;
  if not exists (select 1 from private.members m where m.id = p_member) then
    raise exception '문파원을 찾지 못했어요.' using errcode = '22023';
  end if;
  if coalesce(p_on, false) then
    insert into private.weekly_excuses(week_start, content_key, member_id, set_by) values (p_week, p_key, p_member, v_actor.member_id)
    on conflict do nothing;
  else
    delete from private.weekly_excuses where week_start = p_week and content_key = p_key and member_id = p_member;
  end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.admin_weekly_excuse_list(text, date) from public;
revoke all on function public.admin_weekly_excuse_set(text, date, text, uuid, boolean) from public;
grant execute on function public.admin_weekly_excuse_list(text, date) to anon, authenticated;
grant execute on function public.admin_weekly_excuse_set(text, date, text, uuid, boolean) to anon, authenticated;
commit;

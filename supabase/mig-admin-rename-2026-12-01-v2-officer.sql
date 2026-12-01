-- v2 (준형 21:47:11 지시 「운영진도 변경 가능하게 해줘」): 문주 + 일반 운영진(officer) 모두 변경 가능. 단 officer는 문주(admin) 이름은 바꿀 수 없음(보수적 가드, 제가 추가한 제한).
-- 닉네임 변경 + 변경 기록 조회. 준형 21:08 결정: 운영진이 변경, 횟수 제한 없음, 사칭 방지 불필요, 로그 남김.
-- 롤백: 이 v2 적용 전 상태(문주 전용 v1)로 되돌리려면 mig-admin-rename-2026-12-01.sql 을 다시 실행(create or replace).
-- 함께 바뀌는 곳: members.nickname, hall_of_fame_entries.nickname(member_id 기준·옛 이름과 같을 때만), member_absences.target_name(member_id 기준·옛 이름과 같을 때만).
-- 바뀌지 않는 곳: content_run_entries / guest_game_scores (회원 id 없음), 점수·포인트·보관함(회원 id 기준이라 영향 없음).
begin;

create or replace function public.admin_rename_member(
  p_token        text,
  p_member_id    uuid,
  p_new_nickname text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor   private.session_actor := private.current_member(p_token);
  v_new     text := btrim(coalesce(p_new_nickname, ''));
  v_target  private.members;
  v_hof     integer := 0;
  v_abs     integer := 0;
begin
  if v_actor.member_role not in ('admin', 'officer') then
    raise exception '운영진만 할 수 있는 일이에요.' using errcode = '42501';
  end if;

  if v_new !~ '^[가-힣a-zA-Z0-9_]{2,10}$' then
    raise exception '닉네임은 한글·영문·숫자 2~10자로 정해주세요.' using errcode = '22023';
  end if;

  select * into v_target from private.members m where m.id = p_member_id for update;
  if not found then
    raise exception '대상 문파원을 찾을 수 없어요.' using errcode = 'P0002';
  end if;

  if v_target.member_role = 'admin' and v_actor.member_role <> 'admin' then
    raise exception '문주 이름은 문주만 바꿀 수 있어요.' using errcode = '42501';
  end if;

  if v_target.nickname = v_new then
    raise exception '지금 닉네임과 같아요.' using errcode = '22023';
  end if;

  if exists (select 1 from private.members m
             where m.nickname_key = lower(v_new) and m.id <> p_member_id) then
    raise exception '이미 쓰고 있는 닉네임이에요.' using errcode = '23505';
  end if;

  update private.members set nickname = v_new where id = p_member_id;

  update private.hall_of_fame_entries
     set nickname = v_new
   where member_id = p_member_id and nickname = v_target.nickname;
  get diagnostics v_hof = row_count;

  update public.member_absences
     set target_name = v_new
   where member_id = p_member_id and target_name = v_target.nickname;
  get diagnostics v_abs = row_count;

  perform private.log_admin(v_actor.member_id, 'member.rename', 'member', p_member_id::text,
                            jsonb_build_object('old', v_target.nickname, 'new', v_new,
                                               'hall_of_fame_rows', v_hof, 'absence_rows', v_abs));

  return jsonb_build_object('id', p_member_id, 'old', v_target.nickname, 'nickname', v_new,
                            'hall_of_fame_rows', v_hof, 'absence_rows', v_abs);
exception
  when unique_violation then
    raise exception '이미 쓰고 있는 닉네임이에요.' using errcode = '23505';
end;
$fn$;

create or replace function public.admin_list_renames(
  p_token text,
  p_limit integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_actor  private.session_actor := private.current_member(p_token);
  v_limit  integer := greatest(1, least(coalesce(p_limit, 50), 200));
  v_result jsonb;
begin
  if v_actor.member_role not in ('admin', 'officer') then
    raise exception '운영진만 볼 수 있어요.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(s.a order by s.created_at desc), '[]'::jsonb)
    into v_result
    from (
      select jsonb_build_object(
               'id', au.id,
               'actor', m.nickname,
               'target_id', au.target_id,
               'old', au.detail ->> 'old',
               'new', au.detail ->> 'new',
               'created_at', au.created_at
             ) as a,
             au.created_at
        from private.admin_audit au
        left join private.members m on m.id = au.actor_id
       where au.action = 'member.rename'
       order by au.created_at desc
       limit v_limit
    ) s;
  return v_result;
end;
$fn$;

revoke all on function public.admin_rename_member(text, uuid, text) from public;
revoke all on function public.admin_list_renames(text, integer) from public;
grant execute on function public.admin_rename_member(text, uuid, text) to anon, authenticated;
grant execute on function public.admin_list_renames(text, integer) to anon, authenticated;

commit;

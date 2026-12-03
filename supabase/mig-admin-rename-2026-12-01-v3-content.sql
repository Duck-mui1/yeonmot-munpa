-- v3 (준형 지시, 오즈 director 글 -P7ls3Ip1DC398RxPvwP 22:51:50 「기록에 남는 것도 전부 새 이름으로」): 이름 변경 때 content_run_entries 의 옛 이름도 새 이름으로 같이 바꿈.
-- guest_game_scores 는 제외: 손님 이름만 있고 회원 id 가 없으며 현재 회원 이름과 일치하는 행이 0건(12행 중 0). 이름만으로는 동명 손님 기록을 잘못 바꿀 수 있어 건드리지 않음.
-- content_run_entries 는 member id 가 없어 '이름이 옛 이름과 정확히 같은 행'만 갱신하고, 바뀐 행 id 를 admin_audit.detail.content_ids 에 저장.
-- 롤백(v2 상태로): mig-admin-rename-2026-12-01-v2-officer.sql 재실행. 데이터 복원: mig-admin-rename-2026-12-01-v3.undo-member.sql.
-- admin_list_renames 는 v2 그대로 유지(이 파일은 admin_rename_member 만 교체).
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
  v_cids    bigint[] := '{}';
  v_con     integer := 0;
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

  -- v3: 컨텐츠 기록(content_run_entries)은 회원 id가 없어 이름이 옛 이름과 정확히 같은 행만 바꾸고, 바뀐 행 id를 감사 기록에 남김(되돌릴 때 정확히 그 행만 복원).
  with u as (
    update private.content_run_entries
       set nickname = v_new
     where nickname = v_target.nickname
    returning id)
  select coalesce(array_agg(id), '{}'), count(*) into v_cids, v_con from u;

  perform private.log_admin(v_actor.member_id, 'member.rename', 'member', p_member_id::text,
                            jsonb_build_object('old', v_target.nickname, 'new', v_new,
                                               'hall_of_fame_rows', v_hof, 'absence_rows', v_abs,
                                               'content_rows', v_con, 'content_ids', to_jsonb(v_cids)));

  return jsonb_build_object('id', p_member_id, 'old', v_target.nickname, 'nickname', v_new,
                            'hall_of_fame_rows', v_hof, 'absence_rows', v_abs, 'content_rows', v_con);
exception
  when unique_violation then
    raise exception '이미 쓰고 있는 닉네임이에요.' using errcode = '23505';
end;
$fn$;

revoke all on function public.admin_rename_member(text, uuid, text) from public;
grant execute on function public.admin_rename_member(text, uuid, text) to anon, authenticated;

commit;

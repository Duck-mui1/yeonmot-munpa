-- v3 undo: v2 undo + content_run_entries(감사 기록 detail.content_ids 의 행만, 현재 값이 새 이름일 때만) 복원.
-- 이름 변경 1건 되돌리기(데이터 복원). 사용: psql -v member_id=<회원 uuid, 따옴표 없이> -f 이 파일
-- 가장 최근 'member.rename' 감사 행의 옛 이름으로, 현재 값이 그 행의 새 이름과 일치할 때만 복원합니다.
-- 대상 회원 행을 잠그고(FOR UPDATE) 갱신에도 조건을 걸어, 중간에 다른 변경이 끼면 1행 갱신이 안 되어 전체를 중단합니다.
-- 감사 행의 actor_id 는 null(DB 직접 실행)이고 detail.by 에 'db_undo'로 남습니다.
begin;
select set_config('undo.member_id', :'member_id', true);
do $do$
declare
  v_id  uuid := current_setting('undo.member_id')::uuid;
  v_row record;
  v_mem integer; v_hof integer; v_abs integer; v_con integer := 0; v_ids bigint[];
begin
  perform 1 from private.members where id = v_id for update;
  if not found then raise exception '회원을 찾을 수 없어요.'; end if;
  select au.detail ->> 'old' as old_n, au.detail ->> 'new' as new_n, au.detail -> 'content_ids' as cids into v_row
    from private.admin_audit au
   where au.action = 'member.rename' and au.target_id = v_id::text
   order by au.created_at desc, au.id desc limit 1;
  if not found then raise exception '이 회원의 이름 변경 기록이 없어요.'; end if;
  if exists (select 1 from private.members where nickname_key = lower(v_row.old_n) and id <> v_id) then
    raise exception '옛 이름을 이미 다른 회원이 쓰고 있어요.';
  end if;
  update private.members set nickname = v_row.old_n where id = v_id and nickname = v_row.new_n;
  get diagnostics v_mem = row_count;
  if v_mem <> 1 then raise exception '현재 닉네임이 기록의 새 이름과 달라 복원하지 않아요.'; end if;
  update private.hall_of_fame_entries set nickname = v_row.old_n where member_id = v_id and nickname = v_row.new_n;
  get diagnostics v_hof = row_count;
  update public.member_absences set target_name = v_row.old_n where member_id = v_id and target_name = v_row.new_n;
  get diagnostics v_abs = row_count;
  if v_row.cids is not null and jsonb_array_length(v_row.cids) > 0 then
    select array_agg(x::bigint) into v_ids from jsonb_array_elements_text(v_row.cids) x;
    update private.content_run_entries set nickname = v_row.old_n where id = any(v_ids) and nickname = v_row.new_n;
    get diagnostics v_con = row_count;
  end if;
  perform private.log_admin(null, 'member.rename_undo', 'member', v_id::text,
    jsonb_build_object('old', v_row.new_n, 'new', v_row.old_n, 'hall_of_fame_rows', v_hof, 'absence_rows', v_abs, 'content_rows', v_con, 'by', 'db_undo'));
end
$do$;
commit;

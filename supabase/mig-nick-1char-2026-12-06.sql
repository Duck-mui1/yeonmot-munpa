-- 닉네임 1글자 허용 (한글·영문만 1자, 숫자·_는 2자부터, 최대 10자). 2026-12-06
-- 적용 전 상태: 기존 값은 바뀌지 않음. 롤백: mig-nick-1char-2026-12-06.undo.sql
begin;
alter table private.members drop constraint members_nickname_format;
alter table private.members add constraint members_nickname_format
  check (nickname ~ '^([가-힣a-zA-Z]|[가-힣a-zA-Z0-9_]{2,10})$');
do $$
declare r record; d text;
begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
           where n.nspname='public' and p.proname in ('register_member','admin_rename_member','bootstrap_admin') loop
    d := pg_get_functiondef(r.oid);
    if position('^[가-힣a-zA-Z0-9_]{2,10}$' in d) = 0 then raise exception 'pattern not found'; end if;
    d := replace(d, '^[가-힣a-zA-Z0-9_]{2,10}$', '^([가-힣a-zA-Z]|[가-힣a-zA-Z0-9_]{2,10})$');
    d := replace(d, '한글·영문·숫자 2~10자로', '한글·영문·숫자 1~10자(숫자·_는 2자부터)로');
    execute d;
  end loop;
end $$;
commit;

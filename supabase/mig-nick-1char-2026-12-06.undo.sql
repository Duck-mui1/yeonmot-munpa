-- 롤백: 2~10자 규칙 복원. 1글자 닉네임이 이미 생겼다면 먼저 처리해야 제약이 걸립니다.
begin;
alter table private.members drop constraint members_nickname_format;
alter table private.members add constraint members_nickname_format check (nickname ~ '^[가-힣a-zA-Z0-9_]{2,10}$');
do $$
declare r record; d text;
begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
           where n.nspname='public' and p.proname in ('register_member','admin_rename_member','bootstrap_admin') loop
    d := pg_get_functiondef(r.oid);
    d := replace(d, '^([가-힣a-zA-Z]|[가-힣a-zA-Z0-9_]{2,10})$', '^[가-힣a-zA-Z0-9_]{2,10}$');
    d := replace(d, '한글·영문·숫자 1~10자(숫자·_는 2자부터)로', '한글·영문·숫자 2~10자로');
    execute d;
  end loop;
end $$;
commit;

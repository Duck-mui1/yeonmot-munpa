-- v2 되돌리기: 이름 글자 기준(v1)으로 복귀. 저장된 사전 불참 표시는 지워집니다.
begin;
drop function if exists public.admin_weekly_excuse_set(text, date, text, uuid, boolean);
drop function if exists public.admin_weekly_excuse_list(text, date);
delete from private.weekly_excuses;
alter table private.weekly_excuses drop constraint weekly_excuses_pkey;
alter table private.weekly_excuses drop column member_id;
alter table private.weekly_excuses add column nick text not null check (char_length(nick) between 1 and 60);
alter table private.weekly_excuses add primary key (week_start, content_key, nick);
commit;
-- 이어서 mig-weekly-excuse.sql 의 함수 2개 정의를 다시 적용하세요.

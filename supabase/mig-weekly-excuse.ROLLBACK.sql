begin;
drop function if exists public.admin_weekly_excuse_set(text, date, text, text, boolean);
drop function if exists public.admin_weekly_excuse_list(text, date);
drop table if exists private.weekly_excuses;
commit;

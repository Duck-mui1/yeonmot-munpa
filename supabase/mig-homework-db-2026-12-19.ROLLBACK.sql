begin;
drop function if exists public.admin_homework_state(text, text, text);
drop function if exists public.homework_set(text, text, text, text, boolean);
drop function if exists public.homework_state(text);
drop table if exists private.homework_checks;
commit;

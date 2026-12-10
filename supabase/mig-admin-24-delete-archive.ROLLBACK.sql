-- 롤백
do $$
declare t text;
begin
  foreach t in array array['public.notices','public.chat_messages','public.events','public.member_absences','public.guides','private.album_posts','private.coupons','private.weekly_reports']
  loop
    execute format('drop trigger if exists trg_archive_delete on %s', t);
  end loop;
end $$;
drop function if exists private.archive_deleted_row();
drop table if exists private.delete_archive;
drop schema if exists backup_public_20261211 cascade;

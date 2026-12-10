-- 롤백: v356 경품 목록 선택 (mig-pinball-04)
begin;

drop function if exists public.pinball_prize_add_v2(text,uuid,text,text,integer,integer,text);
drop function if exists public.pinball_internal_item_delete(text,uuid);
drop function if exists public.pinball_internal_item_add(text,text);
drop function if exists public.pinball_internal_items(text);

alter table private.pinball_prizes drop column if exists internal_item_id;

drop index if exists private.pinball_internal_items_active_idx;
drop index if exists private.pinball_internal_items_name_uidx;
drop table if exists private.pinball_internal_items;

commit;

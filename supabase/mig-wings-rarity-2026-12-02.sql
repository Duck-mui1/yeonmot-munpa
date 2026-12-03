begin;
update public.shop_items set rarity='rare' where id='acc_back_starry_wings';
update public.shop_items set rarity='premium' where id in ('acc_back_crystal_wings','acc_back_filigree_wings','acc_back_mecha_wings');
commit;

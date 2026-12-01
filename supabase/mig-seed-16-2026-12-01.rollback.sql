-- ROLLBACK: 아직 아무도 사지 않은 경우에만 삭제됨(보유·원장 참조가 있으면 FK/조건으로 남김)
begin;
delete from public.shop_items s where s.id in ('av_32', 'fn_circus_lamb', 'fn_marshmallow_lamp', 'fn_moon_cat_lamp', 'fn_sakura_chair', 'acc_hand_bunny', 'acc_hand_dondekuman', 'acc_hand_goku', 'acc_hand_granzort', 'acc_hand_penguin', 'acc_hand_picnic', 'bg_17', 'bg_18', 'bg_19', 'bg_20', 'bg_21')
  and not exists (select 1 from private.user_items u where u.item_id=s.id)
  and not exists (select 1 from private.point_ledger l where l.ref=s.id);
commit;

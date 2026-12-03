-- 마이홈 신규 펫 4종 등록 (12/2, 혜민 승인 가격 그대로 최종가, 할인 없음)
insert into public.shop_items (id,name,category,price,rarity,is_limited,sale_start,sale_end,active,asset_path) values
 ('pet_12','호야 아기 호랑이','pet',4000,'rare',false,null,null,true,'assets/myhome/pets/pet_12_baby_tiger.png'),
 ('pet_13','삐진 치즈 고양이','pet',3000,'normal',false,null,null,true,'assets/myhome/pets/pet_13_cheese_tabby.png'),
 ('pet_14','수박튜브 아기 용','pet',5000,'premium',false,null,null,true,'assets/myhome/pets/pet_14_dragon_watermelon.png'),
 ('pet_15','분홍 아홉 꼬리 구미호','pet',5000,'premium',false,null,null,true,'assets/myhome/pets/pet_15_nine_tail_fox.png');

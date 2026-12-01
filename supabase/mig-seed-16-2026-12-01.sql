-- 미등록 아이템 16종 시딩 (날개 7종 제외). 혜민 결정(뮤즈 글 -P7kp2EOg1P_i4NTis9K, 매핑 -P7kqvUQA9BK9l6taFCc), 준형 승인 12/1 18:03:26.
-- price=정가(12월 상시 20% 할인은 서버 myhome_effective_price가 내림으로 계산), av_32만 한정(12/1~12/25, 할인 제외). rarity는 매핑에 등급이 없어 기본 normal.
begin;
insert into public.shop_items (id, name, category, price, rarity, is_limited, sale_start, sale_end, active, asset_path) values
  ('av_32', '스노우버니 산타', 'avatar', 5000, 'normal', true, date '2026-12-01', date '2026-12-25', true, 'assets/myhome/avatars/av_32_snow_bunny.png'),
  ('fn_circus_lamb', '서커스 양 인형', 'furniture', 3000, 'normal', false, null, null, true, 'assets/myhome/furniture/fn_circus_lamb.png'),
  ('fn_marshmallow_lamp', '마시멜로 5단 스탠드', 'furniture', 4500, 'normal', false, null, null, true, 'assets/myhome/furniture/fn_marshmallow_lamp.png'),
  ('fn_moon_cat_lamp', '달님 고양이 무드등', 'furniture', 3500, 'normal', false, null, null, true, 'assets/myhome/furniture/fn_moon_cat_lamp.png'),
  ('fn_sakura_chair', '벚꽃 라운지 의자', 'furniture', 5000, 'normal', false, null, null, true, 'assets/myhome/furniture/fn_sakura_chair.png'),
  ('acc_hand_bunny', '분홍 토끼 모자 인형', 'acc_hand', 2500, 'normal', false, null, null, true, 'assets/myhome/acc/acc_hand_bunny.png'),
  ('acc_hand_dondekuman', '돈데크만 주전자 로봇', 'acc_hand', 3000, 'normal', false, null, null, true, 'assets/myhome/acc/acc_hand_dondekuman.png'),
  ('acc_hand_goku', '어린 손오공 피규어', 'acc_hand', 3000, 'normal', false, null, null, true, 'assets/myhome/acc/acc_hand_goku.png'),
  ('acc_hand_granzort', '그랑죠 SD 흉상 피규어', 'acc_hand', 3000, 'normal', false, null, null, true, 'assets/myhome/acc/acc_hand_granzort.png'),
  ('acc_hand_penguin', '안경 쓴 펭귄 인형', 'acc_hand', 2500, 'normal', false, null, null, true, 'assets/myhome/acc/acc_hand_penguin.png'),
  ('acc_hand_picnic', '피크닉 바구니', 'acc_hand', 2500, 'normal', false, null, null, true, 'assets/myhome/acc/acc_hand_picnic.png'),
  ('bg_17', '달빛 등불 야시장 성', 'room', 10000, 'normal', false, null, null, true, 'assets/myhome/rooms/bg_17_lantern_market.png'),
  ('bg_18', '창가 복숭아꽃 찻집', 'room', 9000, 'normal', false, null, null, true, 'assets/myhome/rooms/bg_18_blossom_tearoom.png'),
  ('bg_19', '붉은 등불 누각 노을', 'room', 11000, 'normal', false, null, null, true, 'assets/myhome/rooms/bg_19_red_pavilion.png'),
  ('bg_20', '꽃·등불 수면 회랑', 'room', 10000, 'normal', false, null, null, true, 'assets/myhome/rooms/bg_20_lantern_corridor.png'),
  ('bg_21', '황금빛 벚꽃 궁궐 정원', 'room', 14000, 'normal', false, null, null, true, 'assets/myhome/rooms/bg_21_sakura_palace.png')
on conflict (id) do nothing;
commit;

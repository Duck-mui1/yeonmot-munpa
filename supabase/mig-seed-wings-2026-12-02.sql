-- 날개 7종 시딩 (뮤즈 글 -P7p7xan0m8chL_CyFVT 가격표 그대로, 혜민 님 12/2 승인 "그냥 뮤즈가 시키는대로 해").
-- category wings · 상시 판매(is_limited=false) · price=정가. 12월 상시 20% 할인은 서버 myhome_effective_price가 내림으로 자동 계산
--   (크리스탈·필리그리·기계 4,500→3,600 / 요정·숲속·연보라 3,500→2,800 / 밤하늘 4,000→3,200).
-- acc_back 착용 슬롯(migration-myhome-10-acc-back.sql)과 프런트 배포 뒤에 적용하는 순서를 권장.
-- 주의: shop_items category check에 wings 추가가 필요. 라이브 제약에 pet 등 이미 들어가 있으니
--   적용 전 라이브 제약(pg_constraint)을 확인해 아래 목록에서 빠뜨리지 말아 주세요.
-- 멱등: on conflict do nothing. 에셋 7개는 라이브 확인됨(assets/myhome/acc/acc_back_*.png).
begin;
alter table public.shop_items drop constraint if exists shop_items_category_check;
alter table public.shop_items add constraint shop_items_category_check
  check (category in ('room','furniture','tree','avatar','costume','acc_head','acc_hand','pet','set','wings'));

insert into public.shop_items (id, name, category, price, rarity, is_limited, sale_start, sale_end, active, asset_path) values
  ('acc_back_crystal_wings',  '분홍·보라 크리스탈 천사 날개',       'wings', 4500, 'normal', false, null, null, true, 'assets/myhome/acc/acc_back_crystal_wings.png'),
  ('acc_back_fairy_wings',    '파스텔 진주 요정 날개',             'wings', 3500, 'normal', false, null, null, true, 'assets/myhome/acc/acc_back_fairy_wings.png'),
  ('acc_back_filigree_wings', '청록·샴페인골드 필리그리 나비 날개', 'wings', 4500, 'normal', false, null, null, true, 'assets/myhome/acc/acc_back_filigree_wings.png'),
  ('acc_back_forest_wings',   '숲속 꽃·나뭇잎 날개',               'wings', 3500, 'normal', false, null, null, true, 'assets/myhome/acc/acc_back_forest_wings.png'),
  ('acc_back_mecha_wings',    '스팀펑크 흑금 기계 날개',           'wings', 4500, 'normal', false, null, null, true, 'assets/myhome/acc/acc_back_mecha_wings.png'),
  ('acc_back_purple_wings',   '연보라 판타지 나비 날개',           'wings', 3500, 'normal', false, null, null, true, 'assets/myhome/acc/acc_back_purple_wings.png'),
  ('acc_back_starry_wings',   '밤하늘 별자리·달 체인 날개',        'wings', 4000, 'normal', false, null, null, true, 'assets/myhome/acc/acc_back_starry_wings.png')
on conflict (id) do nothing;
commit;

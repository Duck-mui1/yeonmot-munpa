/* 연단 상점 — 오즈가 2026-12-18에 전달한 「연단상점_전달묶음_20261218」 표를 그대로 옮겼습니다.
   출처: 준형 님 게임 화면 사진(2026-12-18) 기준으로 오즈가 정리한 표.
   화금석 3종 구역으로 나누고, 품목마다 아이콘·이름·수량·가격·주간 한정을 적습니다.
   · 표에 「(구속)」이 붙은 품목이 있지만 화면에는 붙이지 않습니다(준형 님 지시 12/18: 구속 표기 삭제).
   · 선녀의 행운 상자·도술 강화 요령서는 사진이 잘려 가격·주간 한정을 모릅니다. 지어내지 않고 「미확인」으로 둡니다.
   아이콘 파일은 assets/yeondan-shop/ 에 있습니다(원본 아이콘 이름 그대로). */
window.YM_YEONDAN_SHOP = [
  {
    key: 'turbid',
    name: '혼탁한 화금석',
    title: '혼탁한 화금석으로 사는 것',
    icon: 'alchemy_ston_01.png',
    items: [
      { name: '하급 연단고', qty: '10개', price: 100, week: 'none', icon: 'item_con_alchemyenhance_1_thumb.png' },
      { name: '영웅 장비 도안 선택 상자', qty: '1개', price: 200, week: 5, icon: 'item_box_equip_selection_thumb.png' },
      { name: '영웅 장신구 도안 선택 상자', qty: '1개', price: 200, week: 5, icon: 'item_box_accessory_selection_thumb.png' },
      { name: '영웅 장비 강화 비법서', qty: '1개', price: 10, week: 100, icon: 'item_con_01_00191_thumb.png' },
      { name: '영웅 가호의 정수', qty: '1개', price: 10, week: 100, icon: 'item_con_blesscore3_thumb.png' },
      { name: '영기 수련 가속권 (30분)', qty: '1개', price: 200, week: 20, icon: 'item_con_01_00054_thumb.png' },
      { name: '선녀의 행운 상자', qty: '1개', price: null, week: null, icon: 'item_event_box_000002_thumb.png' }
    ]
  },
  {
    key: 'refined',
    name: '정제된 화금석',
    title: '정제된 화금석으로 사는 것',
    icon: 'alchemy_ston_02.png',
    items: [
      { name: '중급 연단고', qty: '10개', price: 100, week: 'none', icon: 'item_con_alchemyenhance_2_thumb.png' },
      { name: '전설 무기 도안 선택 상자', qty: '1개', price: 1500, week: 1, icon: 'item_box_weapon_selection_thumb.png' },
      { name: '전설 방어구 도안 선택 상자', qty: '1개', price: 1200, week: 1, icon: 'item_box_armor_selection_thumb.png' },
      { name: '전설 장신구 도안 선택 상자', qty: '1개', price: 1200, week: 1, icon: 'item_box_accessory_selection_thumb.png' },
      { name: '전설 장비 강화 비법서', qty: '1개', price: 10, week: 50, icon: 'item_con_01_00192_thumb.png' },
      { name: '전설 가호의 정수', qty: '1개', price: 10, week: 50, icon: 'item_con_blesscore_thumb.png' },
      { name: '도술 강화 요령서', qty: null, price: null, week: null, icon: 'item_con_skilltraining_4_thumb.png' },
      { name: '금옥석', qty: '1개', price: 20, week: 50, icon: 'item_con_commongrowth_4_thumb.png' },
      { name: '무결한 화금석', qty: '10개', price: 100, week: 100, icon: 'alchemy_ston_03.png' }
    ]
  },
  {
    key: 'pure',
    name: '무결한 화금석',
    title: '무결한 화금석으로 사는 것',
    icon: 'alchemy_ston_03.png',
    items: [
      { name: '상급 연단고', qty: '10개', price: 30, week: 'none', icon: 'item_con_alchemyenhance_3_thumb.png' },
      { name: '초승달 곡옥', qty: '1개', price: 3, week: 50, icon: 'item_con_01_00219_thumb.png' },
      { name: '천향 이슬', qty: '1개', price: 3, week: 50, icon: 'item_con_01_00218_thumb.png' },
      { name: '성심향', qty: '1개', price: 3, week: 50, icon: 'item_con_01_00217_thumb.png' }
    ]
  }
];

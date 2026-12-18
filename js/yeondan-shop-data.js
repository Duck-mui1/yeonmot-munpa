/* 연단 상점 — 준형 님이 2026-12-18에 보낸 실제 게임 화면 영상(27.7초)을 기준으로 다시 구성했습니다.
   값 출처: /downloads/yd_shop_catalog (영상 프레임 f01~f28에서 읽은 31개 품목 표).
   · 화금석 3종 구역: 혼탁한 11 · 정제된 16 · 무결한 4 = 31개
   · 주간 한도는 영상의 분모만 씁니다(앞 숫자는 준형 님 구매 수라 넣지 않음). 한도 없는 품목은 「없음」.
   · 같은 이름이 구역마다 값이 다릅니다(선녀의 행운 상자 100/주5 · 20/주50, 요혼석 10/2, 금옥석 100/20).
   · 게임 표기의 「(구속)」은 화면에 붙이지 않습니다(준형 님 지시 12/18).
   · 아이콘은 영상 아이콘과 맞는 것만 넣고, 없으면 이름 첫 글자로 둡니다(신기 가루·전설 제조울팀 상자·전설 무기 변경권 2종). */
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
      { name: '선녀의 행운 상자', qty: '1개', price: 100, week: 5, icon: 'item_event_box_000002_thumb.png' },
      { name: '요혼석', qty: '1개', price: 10, week: 50, icon: '요혼석.webp' },
      { name: '신기 가루', qty: '10개', price: 10, week: 'none', icon: null },
      { name: '금옥석', qty: '1개', price: 100, week: 50, icon: 'item_con_commongrowth_4_thumb.png' },
      { name: '정제된 화금석', qty: '10개', price: 300, week: 'none', icon: 'alchemy_ston_02.png' }
    ]
  },
  {
    key: 'refined',
    name: '정제된 화금석',
    title: '정제된 화금석으로 사는 것',
    icon: 'alchemy_ston_02.png',
    items: [
      { name: '[헌신] 가호의 등불 도술', qty: '1개', price: 100, week: 100, icon: 'dosul_1120080.webp' },
      { name: '중급 연단고', qty: '10개', price: 100, week: 'none', icon: 'item_con_alchemyenhance_2_thumb.png' },
      { name: '전설 무기 도안 선택 상자', qty: '1개', price: 1500, week: 1, icon: 'item_box_weapon_selection_thumb.png' },
      { name: '전설 방어구 도안 선택 상자', qty: '1개', price: 1200, week: 1, icon: 'item_box_armor_selection_thumb.png' },
      { name: '전설 장신구 도안 선택 상자', qty: '1개', price: 1200, week: 1, icon: 'item_box_accessory_selection_thumb.png' },
      { name: '전설 장비 강화 비법서', qty: '1개', price: 10, week: 50, icon: 'item_con_01_00192_thumb.png' },
      { name: '전설 가호의 정수', qty: '1개', price: 10, week: 50, icon: 'item_con_blesscore_thumb.png' },
      { name: '도술 강화 요령서', qty: '1개', price: 10, week: 100, icon: 'item_con_skilltraining_4_thumb.png' },
      { name: '전설 재조율권 선택 상자', qty: '1개', price: 50, week: 100, icon: null },
      { name: '전설 무기 속성 변경권', qty: '1개', price: 250, week: 10, icon: null },
      { name: '전설 무기 변경권', qty: '1개', price: 5000, week: 1, icon: null },
      { name: '영기 수련 가속권 (1시간)', qty: '1개', price: 40, week: 20, icon: 'item_con_01_00054_thumb.png' },
      { name: '선녀의 행운 상자', qty: '1개', price: 20, week: 50, icon: 'item_event_box_000002_thumb.png' },
      { name: '요혼석', qty: '1개', price: 2, week: 50, icon: '요혼석.webp' },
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

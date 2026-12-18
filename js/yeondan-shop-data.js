/* 연단 상점 — 오즈가 2026-12-18 13:53 회의실에 올린 표를 그대로 옮겼습니다.
   화금석 3종(혼탁한·정제된·무결한) 구역으로 나누고, 품목마다 이름·수량·가격·주간 한정을 적습니다.
   표에 가격이 없던 칸은 지어내지 않고 「가격 확인 중」으로 둡니다. 아이콘 파일 이름은 아직 확인 전입니다. */
window.YM_YEONDAN_SHOP = [
  {
    key: 'turbid',
    name: '혼탁한 화금석',
    items: [
      { name: '하급 연단고', qty: '10개', price: 100, week: null },
      { name: '영웅 장비 도안', qty: '1개', price: 200, week: 5 },
      { name: '영웅 장신구 도안', qty: '1개', price: 200, week: 5 },
      { name: '영웅 비법서', qty: '10개', price: null, week: 100 },
      { name: '영웅 가호 정수', qty: '10개', price: null, week: 100 },
      { name: '영기 가속권', qty: '1개', price: 200, week: 20 },
      { name: '선녀의 행운 상자', qty: '1개', price: null, week: null, note: '가격 확인 중' }
    ]
  },
  {
    key: 'refined',
    name: '정제된 화금석',
    items: [
      { name: '중급 연단고', qty: '10개', price: 100, week: null },
      { name: '전설 무기 도안', qty: '1개', price: 1500, week: 1 },
      { name: '전설 방어구·장신구 도안', qty: '1개', price: 1200, week: 1 },
      { name: '전설 비법서', qty: '10개', price: null, week: 50 },
      { name: '전설 가호 정수', qty: '10개', price: null, week: 50 },
      { name: '무결한 화금석', qty: '10개', price: 100, week: 100 },
      { name: '금옥석', qty: '20개', price: null, week: 50 }
    ]
  },
  {
    key: 'pure',
    name: '무결한 화금석',
    items: [
      { name: '상급 연단고', qty: '10개', price: 30, week: null },
      { name: '초승달 곡옥', qty: '3개', price: null, week: 50 },
      { name: '천향 이슬', qty: '3개', price: null, week: 50 },
      { name: '성심향', qty: '3개', price: null, week: 50 }
    ]
  }
];

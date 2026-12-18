/* 연단 상점 — 오즈가 2026-12-18 회의실에 올린 표를 그대로 옮겼습니다.
   화금석 3종(혼탁한·정제된·무결한) 구역으로 나누고, 품목마다 이름·수량·가격·주간 한정을 적습니다.
   15:31 정정: 수량 칸에 가격 숫자가 들어가 있던 것을 바로잡았습니다.
     영웅 비법서·영웅 가호 정수 = 1개 · 가격 10 · 주 100
     전설 비법서·전설 가호 정수 = 1개 · 가격 10 · 주 50
     금옥석 = 1개 · 가격 20 · 주 50
     초승달 곡옥·천향 이슬·성심향 = 1개 · 가격 3 · 주 50
   가격이 확인되지 않은 칸(선녀의 행운 상자)은 지어내지 않고 「가격 확인 중」으로 둡니다.
   아이콘 파일 이름은 아직 확인 전이라 icon 칸을 비워 두었습니다(파일이 오면 채웁니다). */
window.YM_YEONDAN_SHOP = [
  {
    key: 'turbid',
    name: '혼탁한 화금석',
    items: [
      { name: '하급 연단고', qty: '10개', price: 100, week: null },
      { name: '영웅 장비 도안', qty: '1개', price: 200, week: 5 },
      { name: '영웅 장신구 도안', qty: '1개', price: 200, week: 5 },
      { name: '영웅 비법서', qty: '1개', price: 10, week: 100 },
      { name: '영웅 가호 정수', qty: '1개', price: 10, week: 100 },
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
      { name: '전설 비법서', qty: '1개', price: 10, week: 50 },
      { name: '전설 가호 정수', qty: '1개', price: 10, week: 50 },
      { name: '무결한 화금석', qty: '10개', price: 100, week: 100 },
      { name: '금옥석', qty: '1개', price: 20, week: 50 }
    ]
  },
  {
    key: 'pure',
    name: '무결한 화금석',
    items: [
      { name: '상급 연단고', qty: '10개', price: 30, week: null },
      { name: '초승달 곡옥', qty: '1개', price: 3, week: 50 },
      { name: '천향 이슬', qty: '1개', price: 3, week: 50 },
      { name: '성심향', qty: '1개', price: 3, week: 50 }
    ]
  }
];

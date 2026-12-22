/* =========================================================
   숙제 항목 — 2026-12-18 준형님 정리 목록으로 다시 썼습니다.
   ---------------------------------------------------------
   일일 9칸 · 주간 16칸 · 서버매칭 2칸. (12/20 준형님 직접 지시로 흑전교환 1개·연단술 교환 5개 추가)
   괄호 안 세부 항목은 목표가 서로 달라 각각 따로 체크하는 칸으로 나눴습니다.
   초기화: 일일은 매일 05시, 주간은 매주 수요일 05시 (원본 event 표 문구).
   서버매칭은 주기가 확인되지 않아 별도 묶음으로 두었습니다.
   ========================================================= */
(function (global) {
  'use strict';

  var DAILY = [
    /* 12/20 준형님 직접 지시: 교환 항목을 맨 위로, 화폐 순서는 엽전 → 단각 → 단 계열.
       단각교환 3개는 단각 그림(오즈가 보낸 단각_dan), 흑전교환은 정기단 그림(danessence_1040)을 씁니다. */
    { n: '단각교환 · 엽전', g: '엽전 교환하기', ic: './assets/mat/dangak_dan.png' },
    { n: '단각교환 · 요혼석', g: '요혼석 교환하기', ic: './assets/mat/dangak_dan.png', ic2: './assets/mat/item_con_commongrowth_thumb.png' },
    { n: '단각교환 · 영기 수련 가속권(1시간)', g: '영기 수련 가속권 1시간 교환하기', ic: './assets/mat/dangak_dan.png', ic2: './assets/mat/item_con_01_00054_thumb.png' },
    /* v848 (준형님 12/22 10:27 직접 지시): 단각교환 전설 재료 3종. 일일 한정 개수는 표시하지 않습니다. */
    { n: '단각교환 · 전설 장비 강화 비법서', g: '전설 장비 강화 비법서 교환하기', ic: './assets/mat/dangak_dan.png', ic2: './assets/mat/item_con_01_00192_thumb.png' },
    { n: '단각교환 · 전설 가호의 정수', g: '전설 가호의 정수 교환하기', ic: './assets/mat/dangak_dan.png', ic2: './assets/mat/item_con_blesscore_thumb.png' },
    { n: '단각교환 · 도술 강화 요령서', g: '도술 강화 요령서 교환하기', ic: './assets/mat/dangak_dan.png', ic2: './assets/mat/item_con_skilltraining_4_thumb.png' },
    { n: '흑전교환', g: '흑전 교환하기', ic: './assets/mat/danessence_1040.png' },
    { n: '비경 · 일반 비경', g: '일반 비경 참여하기', ic: './assets/mat/hw/hw_time_dungeon.png', glyph: 1 },
    { n: '비경 · 이벤트 비경', g: '이벤트 비경 참여하기', ic: './assets/mat/hw/hw_event.png', glyph: 1 },
    { n: '환영 비무', k: '비경 · 환영 비무', g: '환영 비무 참여하기', ic: './assets/mat/hw/hw_battlecontents.png', glyph: 1 },
    /* 12/22 준형님: 줄은 남기고 안의 16종 목록만 뺍니다. */
    { n: '일일 임무', g: '일일 임무 마치기', ic: './assets/mat/hw/hw_quest.png', glyph: 1 },
    /* 12/20 준형님 직접 지시: 불가살이 아이콘은 앱에 이미 있는 불가살이(요물) 그림을 씁니다. */
    { n: '불가살이 레이드', g: '불가살이 레이드 참여하기', ic: './assets/mon/raid_undying_thumb.webp' },
    /* 12/20 준형님 직접 지시: 협력 수련 추가. 아이콘은 게임 문파 화면의 「협력 수련」 버튼 그림을 잘라 씁니다. */
    { n: '협력 수련', g: '협력 수련 참여하기', ic: './assets/mat/hw/hw_assist.png', glyph: 1 }
  ];

  var WEEKLY = [
    /* 12/20 준형님 직접 지시: 교환 항목을 맨 위로 모읍니다. 그룹 안 순서는 화폐 순서
       (엽전 → 단각 → 단 → 화금석 혼탁한·정제된·무결한)이고, 주간에는 엽전 교환이 없어 단각교환이 먼저 옵니다.
       연단술 교환 5개는 화면 이름이 같고, 그 화폐(화금석 3종) 아이콘으로 구분합니다. 이름이 겹치므로 저장 키는 k 로 따로 둡니다. */
    { n: '단각교환 · 기운발현 재료 4종', g: '기운발현 재료 4종 교환하기', ic: './assets/mat/dangak_dan.png' },
    { n: '단각교환 · 가호 주머니 10개', g: '가호 주머니 10개 교환하기', ic: './assets/mat/dangak_dan.png' },
    { n: '연단술 요혼석 교환', k: '연단술·요혼석·혼탁한', g: '연단술에서 요혼석 교환하기', ic: './assets/yeondan-shop/alchemy_ston_01.png', ic2: './assets/mat/item_con_commongrowth_thumb.png' },
    { n: '연단술 금옥석 교환', k: '연단술·금옥석·혼탁한', g: '연단술에서 금옥석 교환하기', ic: './assets/yeondan-shop/alchemy_ston_01.png', ic2: './assets/mat/item_con_commongrowth_4_thumb.png' },
    { n: '연단술 요혼석 교환', k: '연단술·요혼석·정제된', g: '연단술에서 요혼석 교환하기', ic: './assets/yeondan-shop/alchemy_ston_02.png', ic2: './assets/mat/item_con_commongrowth_thumb.png' },
    { n: '연단술 금옥석 교환', k: '연단술·금옥석·정제된', g: '연단술에서 금옥석 교환하기', ic: './assets/yeondan-shop/alchemy_ston_02.png', ic2: './assets/mat/item_con_commongrowth_4_thumb.png' },
    { n: '연단술 초승달곡옥 교환', k: '연단술·초승달곡옥·무결한', g: '연단술에서 초승달곡옥 교환하기', ic: './assets/yeondan-shop/alchemy_ston_03.png', ic2: './assets/mat/item_con_01_00219_thumb.png' },
    /* 12/22 준형님: 줄은 남기고 안의 16종 목록만 뺍니다. */
    { n: '주간 임무', g: '주간 임무 마치기', ic: './assets/mat/hw/hw_quest.png', glyph: 1 },
    { n: '전래동화 비경', g: '전래동화 비경 참여하기', ic: './assets/mat/hw/hw_fairytale.png', glyph: 1 },
    { n: '상점 구매 · 마을상점 천요석 10개', g: '마을상점에서 천요석 10개 사기', ic: './assets/mat/coin.webp' },
    { n: '상점 구매 · 원격상점 천요석 10개 (10만)', g: '원격상점에서 천요석 10개 사기 · 10만', ic: './assets/mat/coin.webp' },
    { n: '상점 구매 · 원격상점 천요석 10개 (30만)', g: '원격상점에서 천요석 10개 사기 · 30만', ic: './assets/mat/coin.webp' },
    { n: '상점 구매 · 전설 도술서', g: '전설 도술서 사기', ic: './assets/mat/coin.webp' },
    { n: '상점 구매 · 전설 가호 강화석', g: '전설 가호 강화석 사기', ic: './assets/mat/coin.webp' },
    /* 12/22 준형님 직접지시: 주간 상점 구매 6종 추가(마을상점 3 + 원격상점 3). 이름은 클라 아이템 표 그대로. */
    { n: '상점 구매 · 마을상점 전설 가호 강화석', g: '마을상점에서 전설 가호 강화석 사기', ic: './assets/mat/coin.webp' },
    { n: '상점 구매 · 마을상점 전설 도술서', g: '마을상점에서 전설 도술서 사기', ic: './assets/mat/coin.webp' },
    { n: '상점 구매 · 마을상점 전설 장비 강화 비법서', g: '마을상점에서 전설 장비 강화 비법서 사기', ic: './assets/mat/coin.webp', ic2: './assets/mat/item_con_01_00192_thumb.png' },
    { n: '상점 구매 · 원격상점 전설 가호 강화석', g: '원격상점에서 전설 가호 강화석 사기', ic: './assets/mat/coin.webp' },
    { n: '상점 구매 · 원격상점 전설 도술서', g: '원격상점에서 전설 도술서 사기', ic: './assets/mat/coin.webp' },
    { n: '상점 구매 · 원격상점 전설 장비 강화 비법서', g: '원격상점에서 전설 장비 강화 비법서 사기', ic: './assets/mat/coin.webp', ic2: './assets/mat/item_con_01_00192_thumb.png' },
    { n: '승천의탑', g: '승천의탑 오르기', ic: './assets/mat/hw/hw_tower.png', glyph: 1 },
    /* 12/20 준형님 지시: 심마의 시련 = 심마 속 철권사슴. 앱 도감에 있는 그 몬스터 그림을 씁니다. */
    { n: '심마의 시련', g: '심마의 시련 참여하기', ic: './assets/mon/eboss_siseumgod_thumb.webp' }
  ];


  /* 준형님 결정(12/18): 준형님 목록이 메인. 일일임무·주간임무를 누르면 예전 16개 목록이 펼쳐집니다. */
  var LEGACY_DAILY = [
    { n: '요귀 사냥령 1~23', g: '일반 요귀 처치 · 번호별 50~270마리' },
    { n: '마을 어귀 요귀 처치', g: '요귀 100마리' },
    { n: '마을 폐허 요귀 처치', g: '요귀 100마리' },
    { n: '동구밖 요귀 처치', g: '요귀 100마리' },
    { n: '고갯마루 요귀 처치', g: '요귀 100마리' },
    { n: '사찰 어귀 요귀 처치', g: '요귀 100마리' },
    { n: '사찰 좌산 요귀 처치', g: '요귀 100마리' },
    { n: '사찰 폐허 요귀 처치', g: '요귀 100마리' },
    { n: '귀택 외곽 요귀 처치', g: '요귀 100마리' },
    { n: '귀택 폐허 요귀 처치', g: '요귀 100마리' },
    { n: '낙화의 전장 요귀 처치', g: '낙화의 전장 요귀 100마리' },
    { n: '장비 연금술 행하기', g: '장비 3회 연성하기' },
    { n: '도술 연금술 행하기', g: '도술 3회 연성하기' },
    { n: '가호 연금술 행하기', g: '가호 3회 연성하기' },
    { n: '비경 탐험 참여', g: '30분 참여하기' },
    { n: '일일 명상 수련하기', g: '게임 안에 1시간 머물기' }
  ];
  var LEGACY_WEEKLY = [
    { n: '요귀 토별령 1~23', g: '일반 요귀 처치 · 번호별 400~2,600마리' },
    { n: '마을 어귀 요귀 처치', g: '요귀 400마리' },
    { n: '마을 폐허 요귀 처치', g: '요귀 400마리' },
    { n: '동구밖 요귀 처치', g: '요귀 400마리' },
    { n: '고갯마루 요귀 처치', g: '요귀 400마리' },
    { n: '사찰 어귀 요귀 처치', g: '요귀 400마리' },
    { n: '사찰 좌산 요귀 처치', g: '요귀 400마리' },
    { n: '사찰 폐허 요귀 처치', g: '요귀 400마리' },
    { n: '귀택 외곽 요귀 처치', g: '요귀 400마리' },
    { n: '귀택 폐허 요귀 처치', g: '요귀 400마리' },
    { n: '낙화의 전장 요귀 처치', g: '낙화의 전장 요귀 400마리' },
    { n: '장비 연금술 행하기', g: '장비 15회 연성하기' },
    { n: '도술 연금술 행하기', g: '도술 15회 연성하기' },
    { n: '가호 연금술 행하기', g: '가호 15회 연성하기' },
    { n: '비경 탐험 참여', g: '3시간 참여하기' },
    { n: '명상 수련하기', g: '게임 안에 5시간 머물기' }
  ];

  var SERVER = [
    /* 12/20 준형님 지적: 매칭숙제에도 아이콘. 낙화의 전장은 도감 지역 키가 interserver_field 라
       게임 메뉴의 interserver 아이콘을 씁니다(오즈 메뉴아이콘 80종). */
    { n: '낙화의 전장 · 5만 점', g: '낙화의 전장에서 5만 점 달성하기', ic: './assets/mat/hw/hw_interserver.png', glyph: 1 },
    { n: '낙화의 전장 · 요혼석 300개', g: '낙화의 전장에서 요혼석 300개 모으기', ic: './assets/mat/hw/hw_interserver.png', glyph: 1 }
  ];

  global.YM_HOMEWORK = { daily: DAILY, weekly: WEEKLY, server: SERVER, legacyDaily: LEGACY_DAILY, legacyWeekly: LEGACY_WEEKLY };
})(typeof window !== 'undefined' ? window : this);

# v550 작업 메모 (다음 회차 이어서)

## 이미 반영(미커밋)
- 「몹」 → 「몬스터」 표기 교체: 도감 메인 5번째 줄, 칸 제목·설명, 탭 라벨, 상단 위치 표시, 저작권 문구, 실패 문구.
- 몬스터 아이콘: 34px → 30px, object-fit contain 유지 + padding 1px, `.codex-mon` 위아래 여백 6px → 3px.
- 버전 문자열 v550 (js/app.js, sw.js).

## 점수(전투력) 처리 방침 (확정)
- 클라이언트 이름 앞 "(N점)"만이 점수 출처. 전용 필드는 없음(actormonster 43필드 대조 완료, attributemonster는 키·값만).
- 이름 기준으로 합치면 점수가 뭉개짐: 접두 제거 후 distinct 이름 90개인데 48개 이름이 서로 다른 점수를 여러 개 가짐
  (예: 결계지 스라소니 = 2,5,8,13,65,70,75,80,85,90,95,100,105,110,115,120,125,130,135).
- 따라서 행 키를 (이름, 속성, 점수)로 잡고 그 키 안에서만 능력치 큰 행 하나로 합친다. 점수 없는 몬스터는 점수 null.
- 한 몬스터에 점수가 여러 개면 가장 높은 점수를 쓴다(준형님 지시 아님, 비서실 지시: 최고 점수 사용 + 보고에 명시).
- 구간: 10점 이하 / 11~20 / 21~40 / 41~80 / 81~160 / 161 이상 + 「전투력 미확인」(맨 뒤). 데이터 보고 조정.
- 행 표시: 이름 옆에 「12점」 칩, 점수 없으면 「전투력 미확인」.

## 재생성 절차
- /tmp/mondump.json (names/attrs/actors) + fb2.py 사용. actors의 namekey→이름, attrkey→능력치(124 체력/108 공격/92 방어).
- 등급·속성·아이콘 매핑은 v546 생성 로직 그대로(등급 f5, 계열 f60→속성, sprite f17).
- 결과를 js/codex-mon-data.js 로 쓰고 window.CODEX_MON 유지.

## 배포 절차(검증된 것)
- 커밋 → ssh-keygen /tmp/dkNNN → cloud browser config-a write lease로 github settings/ssh/new 등록 → push → 키 삭제(계정 키 0개 확인) → shred.
- 라이브 확인: curl js/app.js?cb= 로 APP_BUILD_VER, 캡처는 live_shot.js (390px, SW·캐시 삭제 후 세션 주입).
- 캡처 스크립트: live_shot.js(홈·장비·몹), monshot.js(몬스터 확대 클립).

/* 연못 서비스 워커 — 오프라인에서도 연못이 열리도록
   v57 (2026-11-28) — 자사계산기 「치명타 적중」 입력 → 사냥터별 치명타 확률 자동 계산
   v58 (2026-11-28) — 자사계산기 「일반 요괴 추가 대미지(%)」 칸 — 전설 장비 추가 옵션, 평타·도술 전부
   v59 (2026-11-28) — 기만 신식 쿨 -50% 규칙 정정 — 궁극기 제외 3회마다 그 3회째 도술 자신의 이번 쿨 절반
   v60 (2026-11-28) — 평타 1타 계수 95% → 54.5% 실측 정정 (어지럼 유발 +49강 330.5% 노크리 14,998 vs 평타 2,475)
   v61 (2026-11-28) — 파멸 요기범람 재발동 규칙 정정 — 30초 지속 중에는 쿨초가 다시 돌지 않고(영력 200 대기), 30초가 끝나는 순간 200이면 그때 재발동
   v62 (2026-11-28) — 자사계산기 고정 요약 바 가운데에 「전부 명중 · 딸피 우선 기준 / 실제 사냥은 이보다 낮아요」 안내
   v63 (2026-11-28) — 만료된 외부 체험 링크 「삭제」 버튼 (delete_guest_game_link RPC · migration-v63-delete-guest-link.sql)
   v64 (2026-11-28) — 상단 「🌸 연못」 누르면 최신 버전 받아 새로고침 (SKIP_WAITING 메시지 처리)
   v65 (2026-11-28) — 자사 고정 바 문구 「실제 사냥은 약 10% 낮아요」 · 옛 캐시 정리 보강
     · activate 가 `yeonmot-munpa-` 로 시작하는 구버전 캐시를 확실히 지운다 (접두사 기준 · 네비게이션마다 한 번 더)
     · 캐시 읽기·쓰기를 이 워커의 캐시로 한정 — 옛 워커가 남은 탭이 옛 캐시를 다시 만들지 않는다
   v66 (2026-11-28) — 자사계산기 모드에서도 「💾 이 조합 문파에 공유하기」(사냥터·자사 스펙까지 저장·복원)
   v67 (2026-11-28) — 자사계산기 「기본 공격 회피」: (회피 − 사냥터 요귀 공격 정확도) ÷ 18 로 빗나감 확률(0~90%) 자동 계산 → 맞는 피해 감소로 버티기에 적용
   v68 (2026-11-28) — 회피 「모르면 빈칸」 정정 — 미입력이면 빗나감 계산 안 함(맞는 피해 그대로) · 2,408은 자리표시 · 명시한 0은 실제 값 · 옛 저장분에 임의 기본값 안 넣음
   v69 (2026-11-29) — 마이홈 뼈대 — 내 방(배경·배치 가구·착용 아바타) · 상점(구매·착용) · 주간 복권(구매·3등 선택 수령) · 일촌평
     · 가구 배치 편집 · 방 배경 지정은 서버 RPC 준비 후 이어서
   v185 (2026-12-03) — 「체험 모드로 둘러보기」 전용 화면 범위: 하단 내정보 탭 숨김(상단 「가입·로그인」으로 돌아가기 유지)
     · 도술 탭은 「3. 도술 장착 8칸」(+신식·궁극기)까지만 — 사용 순서·강화·돌파·스펙 조정·계산 결과·자사계산기·공유·상단 요약 바 가림
     · 실제 문파원 로그인과 ?trial=1 체험 링크는 그대로
   v186 (2026-12-03) — 「체험 모드로 둘러보기」에서 🎮 미니게임을 누르면 게임 목록·화면을 열지 않고
     「미니게임은 문파원 로그인(가입) 후에 이용할 수 있어요.」 안내 + 가입·로그인 이동만 (포인트 샵·마이홈과 같은 톤)
     · ?trial=1 체험 링크와 실제 문파원은 그대로
   v187 (2026-12-03) — 「체험 모드로 둘러보기」 홈 마이홈 카드를 크리스마스 세트 방(set_xmas_2026) + 버니 산타 아바타(av_32_snow_bunny)로
     · 아바타는 배경·소품에 가려지지 않게 오른쪽 구석에 세움 · 실제 문파원 로그인과 ?trial=1 체험 링크는 그대로
   v188 (2026-12-03) — 그 버니 산타 아바타를 바닥에서 오른쪽 소파 방석 위로 올림 (bottom 2.5% → 28%, width 22% → 20%, right 2% 그대로)
     · 발끝이 소파 방석 윗면에 닿고 등 뒤로 초록 눈꽃 쿠션·팔걸이 · 실제 문파원 로그인과 ?trial=1 체험 링크는 그대로
   v195 (2026-12-03) — PIN 초기화를 운영진도 일반 문파원 대상으로 사용
   v196 (2026-12-04) — 마이홈 앉기/서기 — 앉은 포즈가 있는 시즌 아바타 3종(스노우버니 산타 av_32 · 레드/딥그린 크리스마스 한복 costume_xmas_f·m)에
     「🪑 앉기 / 🧍 서기」 토글 버튼(방 현황 줄) · 포즈는 이 기기에만 저장(localStorage)해 새로고침해도 유지
     · 앉은 포즈가 없는 나머지 아바타는 버튼 없이 서 있는 그림 그대로 · 남의 방(방문)에서는 항상 서 있는 그림
   v197 (2026-12-04) — v196 배포 직후(깃허브 페이지 전파 중)에 접속해 v196 캐시에 옛 파일이 담긴 기기를 위해 캐시 이름만 올림
     · 파일 내용은 v196 과 같습니다 (다음 접속에서 새 캐시로 다시 받아 앉기/서기가 보입니다)
   v199 (2026-12-04) — 앉기 1차 5종 PNG 발밑 기준선 미세 보정(도깨비불 오니·은장미 랜턴의 신발 밑면을 y=867 에 정확히) + 캐시 이름 갱신
   v198 (2026-12-04) — 마이홈 앉기/서기 1차 배치 — 상시 아바타 5종(벚꽃 av_18 · 나비 드레스 av_19 · 비취 av_20 · 도깨비불 오니 av_21 · 은장미 랜턴 av_22)의
     앉은 포즈 PNG 를 넣고 SITTING_AVATARS 에 추가 · 짝 파일은 상품 asset_path 뒤에 `_sit` (av_18_sakura.png → av_18_sakura_sit.png)
     · 상품 id 가 av_18 이든 av_18_sakura 든 같은 아바타로 인식 · 나머지 아바타는 그대로 서 있는 그림
   v210 (2026-12-05) — 앉은 포즈 1종 추가 — 로코코 군복(av_23 · av_23_rococo.png)의 앉은 자세 PNG(av_23_rococo_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 책상다리로 앉아 망토가 바닥에 펼쳐진 그림 · 머리 크기·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v211 (2026-12-05) — 기능 변화 없음: myhome.js 앉은 포즈 주석에 av_23 을 적고, v210 캐시에 옛 주석이 남은 기기를 위해 캐시 이름만 올림
   v215 (2026-12-05) — 앉은 포즈 1종 추가 — 세이지 로리타(av_24 · av_24_sage_lolita.png)의 앉은 자세 PNG(av_24_sage_lolita_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 다리를 한쪽으로 접고 앉아 치마가 바닥에 펼쳐진 그림 · 머리 크기·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v216 (2026-12-05) — 앉은 포즈 1종 추가 — 핑크 페어리(av_25 · av_25_pink_fairy.png)의 앉은 자세 PNG(av_25_pink_fairy_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 두 다리를 한쪽으로 포개고 두 손을 무릎에 모은 그림, 날개·화관·레이스 디테일 유지 · 머리 크기(눈 사이 거리 0.4% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v221 (2026-12-06) — 앉은 포즈 1종 추가 — 실버 나이트(av_26 · av_26_silver_knight.png)의 앉은 자세 PNG(av_26_silver_knight_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 다리를 접어 앉고 검을 옆에 내려놓은 그림, 은발·백금 갑옷·망토 디테일 유지 · 머리 크기(눈 사이 거리 0.4% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v222 (2026-12-06) — 앉은 포즈 1종 추가 — 라벤더 한복(av_27 · av_27_lavender_hanok.png)의 앉은 자세 PNG(av_27_lavender_hanok_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 다리를 한쪽으로 접고 두 손을 무릎에 모은 그림, 토끼귀 모자·꽃장식·라벤더 한복(털단 저고리·남색 치마 레이스·노리개)과 헤어스타일 유지 · 머리 크기(눈 사이 거리 0.4% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v223 (2026-12-06) — 앉은 포즈 1종 추가 — 네이비 도포(av_28 · av_28_navy_dopo.png)의 앉은 자세 PNG(av_28_navy_dopo_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 책상다리로 앉아 두 손을 무릎에 올린 그림, 갓·보랏빛 갓끈 장식·네이비 도포(흰 동정·너른 흰 소매·구슬 노리개)와 헤어스타일 유지 · 머리 크기(눈 사이 거리 0.4% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v226 (2026-12-06) — 앉은 포즈 1종 추가 — 잉크 연꽃(av_29 · av_29_ink_lotus.png)의 앉은 자세 PNG(av_29_ink_lotus_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 책상다리로 앉아 두 손을 무릎에 올린 그림, 은발·수묵 연꽃 한복(검은 깃·먹 번짐 소매·연꽃 가슴 장식·구슬 노리개·밑단 흰 연꽃)과 헤어스타일 유지 · 머리 크기(눈 사이 거리 일치)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v228 (2026-12-06) — 앉은 포즈 1종 추가 — 제국 사령관(av_30 · av_30_imperial_cmd.png)의 앉은 자세 PNG(av_30_imperial_cmd_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 책상다리로 앉아 두 손을 무릎에 올린 그림, 검은 머리·붉은 눈·제국 사령관 제복(금 견장 술·금 사슬·홍색 안감 망토·금 십자 장식 부츠)과 헤어스타일 유지 · 머리 크기(눈 사이 거리 0.8% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v229 (2026-12-06) — 앉은 포즈 1종 추가 — 대공(av_31 · av_31_grand_duke.png)의 앉은 자세 PNG(av_31_grand_duke_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 책상다리로 앉아 두 손을 무릎에 올리고 검을 옆에 세워 둔 그림, 검은 머리·대공 제복(흰 털깃·금 사슬·금 술 견장·흰 망토의 금 문장·금 장식 부츠·금 자루 검)과 헤어스타일 유지 · 머리 크기(눈 사이 거리 2.0% 차·머리 폭 일치)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는
   v231 (2026-12-06) — 앉은 포즈 1종 추가 — 별빛 파자마(av_33 · av_33_starry_pajama.png)의 앉은 자세 PNG(av_33_starry_pajama_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 무릎을 세우고 앉아 별 랜턴을 옆에 내려놓은 그림, 하늘색 땋은 머리·리본·별 파자마 원피스(흰 털깃·흰 프릴)·방울 큰 산타모자와 별 장식·별 랜턴 유지 · 머리 크기(눈 사이 거리 0.3% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v239 (2026-12-06) — 경단: v238의 합쳐짐 관성 출렁임(시각 오프셋) 제거. 3배 느린 합쳐짐 모션은 유지
   v242 (2026-12-07) — 오리 대모험 프런트 공개(서버 함수는 12/7 04:30 이후, 그전까지 기기 최고점수만) · 구간표 '준비 중' 표기 · 경단 점수 팝업 원래 속도(1.1초)
   v245 (2026-12-07) — 오리 대모험 '점검 중': 혜민 님 재작업 요청(전진 시점 등) 반영 동안 메뉴에 '점검 중' 표기하고 진입 차단 (준형 님 12/7 00:34 지시)
   v246 (2026-12-07) — 경단 관성·단계 연쇄: 신생 경단 합체 쿨 0.15초(번쩍임 동안 다음 합체 유예) + 합체 직전 수직속도 0.2→0.5 유지 (준형 님 12/7 00:36 승인)
   v247 (2026-12-07) — v246에 경단 물리 변경이 누락된 채 배포된 것을 바로잡음(스테이징 실수): 실제 관성·단계 연쇄 코드 적용
   v236 (2026-12-06) — 체험(미로그인) 마이홈: 잠금 문구 대신 읽기 전용 상점 카드 (혜민 승인 A안)
   v238 (2026-12-06) — 경단 합쳐지는 모션 3배 느리게 (빛남 0.66초·입자 최대 3.15초·점수 팝업 3.3초). 물리·움직임은 v235 그대로
   v235 (2026-12-06) — 경단 손맛: 낙하·굴러감 약 12% 느리게, 튕김 약하게, 합쳐지는 모션 1.5배
   v234 (2026-12-06) — 경단 튕김 수정(잠든 경단 접촉 반발 제거·깨움 기준 복원)
   v233 (2026-12-06) — 앉은 포즈 1종 추가 — 앨리스 로리타(av_34 · av_34_alice_lolita.png)의 앉은 자세 PNG(av_34_alice_lolita_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 무릎을 세우고 앉아 두 손을 무릎에 얹은 그림, 크림빛 긴 웨이브 머리·흰 레이스 머리띠·토끼 귀·파란 빵모자와 빨간 리본·하트 브로치·엘리스 로리타 원피스(흰 퍼프소매·흰 에이프런 레이스·토끼 인형)·하트 리본 파란 구두 유지 · 머리 크기(눈 사이 거리 0.04% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v237 (2026-12-06) — 앉은 포즈 1종 추가 — 별빛 가운(av_35 · av_35_starry_gown.png)의 앉은 자세 PNG(av_35_starry_gown_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 두 다리를 앞으로 모아 앉아 두 손을 무릎 위에 포개고 큰 별빛 드레스 자락을 바닥에 넓게 펼친 그림, 갈색 긴 웨이브 머리·금 별 머리 장식·금 별 귀걸이·크림·네이비 별빛 가운(금 자수·오프숄더 소매·목걸이·가슴 파란 보석) 유지 · 머리 크기(눈 사이 거리 0.0% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v240 (2026-12-06) — 앉은 포즈 1종 추가 — 블루 파라솔(av_36 · av_36_blue_parasol.png)의 앉은 자세 PNG(av_36_blue_parasol_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 다리를 모아 앉아 두 손으로 흰 레이스 양산을 세워 든 그림, 연한 하늘색 트윈테일·파란 리본·흰 프릴 원피스(파란 보우·레이스)·파란 구두 유지 · 머리 크기(눈 사이 거리 1.1% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v241 (2026-12-07) — 문파원 명단 로그인 뒤로: 앱의 명단 읽기를 회원 토큰 확인 RPC(list_members_public)로 교체 (서버의 anon 읽기 닫힘에 맞춤)
   v243 (2026-12-07) — 앉은 포즈 1종 추가 — 라일락 티아라(av_37 · av_37_lilac_tiara.png)의 앉은 자세 PNG(av_37_lilac_tiara_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 다리를 한쪽으로 모아 옆으로 앉아 두 손을 무릎 위에 포갠 그림, 긴 라일락 웨이브 머리·라일락 보석 티아라·라일락 꽃 머리 장식·꽃귀걸이·목걸이·흰 라일락 드레스(가슴 꽃장식·레이스·꽃자수·진주)·흰 구두 유지 · 큰 드레스 자락이 바닥에 넓게 퍼짐 · 머리 크기(눈 사이 거리 0.1% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v244 (2026-12-07) — 앉은 포즈 1종 추가 — 등불 소녀(av_38 · av_38_lantern_girl.png)의 앉은 자세 PNG(av_38_lantern_girl_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 책상다리로 앉아 한 손에 등불 막대를 쥐고 등불을 옆 바닥에 내려놓은 그림, 검은 머리 높은 쪽머리·민트 구슬 머리띠·복숭아빛 꽃 머리 장식(금 드리개)·긴 땋은 머리·흰·민트 한복 드레스(금 테·잎 자수·허리 꽃장식과 술)·민트 꽃신 유지 · 머리 크기(눈 사이 거리 0.3% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v248 (2026-12-07) — 앉은 포즈 1종 추가 — 판다 소녀(av_39 · av_39_panda_girl.png)의 앉은 자세 PNG(av_39_panda_girl_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 책상다리로 앉아 두 손을 무릎 위에 포갠 그림, 검은 단발머리·큰 판다 귀 묶음머리·정수리 흰 판다 머리·하늘색 네잎꽃과 흰 매화 머리장식(진주 드리개·파란 술)·흰·파란 치파오풍 한복 드레스(파란 꽃·학 자수·넓은 소매)·허리 파란 띠와 꽃장식·흰 주름 치마·파란 꽃신 유지 · 머리 크기(눈 사이 거리 0.5% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로 
   v249 (2026-12-07) — 경단 1단계 굴림 20% 완만(보이는 회전만, 물리·속도 그대로) · 로그인 화면 「체험 모드로 둘러보기」→ 별도 체험판 앱(yeonmot-trial)으로 교체
   v250 (2026-12-07) — 경단 손맛: 쌓인 경단이 조금 더 밀리게(깨움 기준 20% 낮춤) · 튕김 추가 완화(바닥 0.10→0.05, 벽 0.15→0.08, 경단끼리 1.04→1.01)
   v415 (2026-12-11) — 앉은 포즈 1종 추가 — 옥색 매화(av_40 · av_40_jade_plum.png)의 앉은 자세 PNG(av_40_jade_plum_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 다리를 포개 앉아 두 손을 무릎 위에 모은 그림, 검은 긴 머리·높은 쪽머리·금 나비 비녀(민트 술)·흰 매화 머리장식과 옥색 리본(금 드리개·긴 술)·흰 소매 도포(금 자수)·검정·옥색 한복(매화 자수)·옥색 띠·꽃신 유지 · 머리 크기(눈 사이 거리 0.2% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v418 (2026-12-11) — 앉은 포즈 1종 추가 — 연꽃 여신(av_41 · av_41_lotus_goddess.png)의 앉은 자세 PNG(av_41_lotus_goddess_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 다리를 포개 앉아 두 손을 무릎 위에 포갠 그림, 은발 긴 머리·흰 연꽃 머리장식(금 드리개·옥색 술)·금 장식과 옥 귀걸이·민트·흰 한복(금 테·연꽃 자수)·옥색 띠와 금 꽃장식·넓은 소매와 치마자락이 바닥에 퍼진 모습 유지 · 머리 크기(눈 사이 거리 0.1% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v419 (2026-12-11) — 앉은 포즈 1종 추가 — 목련 소년(av_42 · av_42_magnolia_boy.png)의 앉은 자세 PNG(av_42_magnolia_boy_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 책상다리로 앉아 두 손을 무릎 위에 내려놓은 그림, 밝은 미색 곱슬머리·금 목련 귀걸이와 긴 술·검정 망토(금 목련 자수·목련꽃 무늬)·흰 소매와 옥색 속옷·검정 치마(금 자수)·허리 검정 띠와 금 목련 장식·검정 꽃신 유지 · 머리 크기(눈 사이 거리 0.1% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 나머지 아바타는 그대로
   v424 (2026-12-11) — 목련 소년(av_42) 서기·앉기 누끼 보완: 머리칼·귀·술과 어깨·망토 사이에 갇혀 있던 흰 배경 틈새를 투과 처리(서기 1곳 · 앉기 3곳) · 흰 한복 깃·소매·목련 꽃잎·눈 흰자위·금 장식은 그대로
   v431 (2026-12-11) — 앉은 포즈 1종 추가 — 벚꽃 사슴뿔 소년(av_43 · av_43_sakura_deer.png)의 앉은 자세 PNG(av_43_sakura_deer_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 책상다리로 앉아 두 손을 무릎에 얹은 그림, 연분홍 곱슬머리·사슴뿔(벚꽃 장식·진주 드리개·분홍 술)·분홍·흰 한복(벚꽃 자수·넓은 소매)·분홍 띠와 금 꽃장식·흰 꽃신·분홍 망토가 좌우로 퍼진 모습 유지 · 머리 크기(눈 사이 거리 0.7%·머리 폭 0.6% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 사슴뿔·머리칼·진주 술 사이에 갇혀 있던 흰 배경 틈새를 서기·앉기 모두 투과 처리 · 나머지 아바타는 그대로
v488 (2026-12-14) — 내정보·마이홈 포인트 내역: '포인트 변동' 대신 무엇으로 받았는지 표시 (경단만들기 2등 보상 · 미니게임 참여 보상 등, 원장 reason·ref 읽기만)
v492 (2026-12-15) — 앉은 포즈 1종 추가 — 작업복 아저씨(av_44 · av_44_gag_yamanobe.png)의 앉은 자세 PNG(av_44_gag_yamanobe_sit.png)를 넣고 SITTING_AVATARS 에 추가
v493 (2026-12-15) — 앉은 포즈 1종 추가 — 회색 정장 교수님(av_45 · av_45_gag_professor.png)의 앉은 자세 PNG(av_45_gag_professor_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 책상다리로 앉아 한 손은 담배를 든 채 어깨 높이로 올리고 다른 손은 무릎에 얹은 그림, 앞머리 빠진 이마와 옆가르마 짙은 회색 머리·굵은 눈썹·큰 검은 눈·콧등 하이라이트·입꼬리 미소·흰 셔츠와 검은 넥타이(금 클립)·검은 벨트·연회색 정장 재킷과 바지·갈색 구두, 담배 연기 유지 · 머리 크기(눈 사이 거리 0.03%·머리 폭 0.8% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본의 닫힌 흰색은 전부 셔츠·눈 흰자위·담배·소매로 확인되어 배경 틈새 투과 없음, 서 있는 원본도 갇힌 흰 배경 틈새가 없어 그대로 · 나머지 아바타는 그대로
     · 바닥에 책상다리로 앉아 두 손을 무릎에 얹은 그림, 짙은 회색 옆가르마 머리·굵은 눈썹·큰 갈색 눈·입꼬리 미소와 볼 주름·흰 셔츠와 분홍 넥타이·남색 집업 점퍼(연회색 어깨 패널·가슴 탭·옆 지퍼 포켓·회색 밑단)·회색 바지·갈색 구두 유지 · 머리 크기(눈 사이 거리 0.1%·머리 폭 0.0% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 팔과 몸통 사이에 갇혀 있던 흰 배경 틈새 2곳을 투과 처리(서 있는 원본에는 갇힌 흰 배경 틈새가 없어 그대로) · 나머지 아바타는 그대로
v494 (2026-12-15) — 앉은 포즈 1종 추가 — 추리닝 장발 청년(av_46 · av_46_gag_sweatsuit.png)의 앉은 자세 PNG(av_46_gag_sweatsuit_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 책상다리로 앉아 두 손을 무릎에 얹은 그림, 긴 갈색 머리(묶은 뒷머리)·이마에 내린 앞머리 가닥·옅은 수염·큰 회색 눈·회색 맨투맨(라글란 소매·옆 솔기·밑단 시보리)·회색 추리닝 바지(발목 시보리)·맨발 유지 · 머리 크기(눈 사이 거리 0.7%·머리 폭 0.9% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본에서 팔·몸통·다리·머리칼 사이에 갇힌 흰 배경 틈새 22곳을 투과 처리(눈 흰자위·반사광은 그대로), 서 있는 원본에는 갇힌 흰 배경 틈새가 없어 그대로 · 나머지 아바타는 그대로
v495 (2026-12-15) — 앉은 포즈 1종 추가 — 파란 수건 목욕탕 청년(av_47 · av_47_gag_towel.png)의 앉은 자세 PNG(av_47_gag_towel_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 책상다리로 앉아 한 손은 파란 휴대폰을 귀에 대고 다른 손은 무릎에 얹은 그림, 가르마 짙은 갈색 머리·옅은 수염·큰 갈색 눈·이마와 볼의 땀방울·흰 셔츠(깃·단추 여밈·소매 커프스)·검은 벨트와 은색 버클·카키색 바지·갈색 구두 유지 · 머리 크기(눈 사이 거리 0.01%·머리 폭 0.5% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본의 닫힌 흰색은 전부 셔츠·눈 흰자위·땀방울 하이라이트로 확인되어 배경 틈새 투과 없음, 서 있는 원본도 갇힌 흰 배경 틈새가 없어 그대로 · 나머지 아바타는 그대로
v496 (2026-12-15) — 앉은 포즈 1종 추가 — 오리 잠옷 소년(av_48 · av_48_duck_boy.png)의 앉은 자세 PNG(av_48_duck_boy_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 두 다리를 앞으로 뻗고 앉아 두 손을 바닥에 짚은 그림, 오리 후드(주황 부리·벼슬깃)와 갈색 얼굴 무늬·갈색 앞머리·큰 초록 눈·분홍 볼·크림색 잠옷(갈색 점무늬·앞 지퍼·소매 시보리)·어깨의 작은 흰 날개·주황 물갈퀴 발 유지 · 머리 크기(눈 사이 거리 0.3%·머리 폭 0.2% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본의 닫힌 흰색은 전부 지퍼 하이라이트·눈 반사광으로 확인되어 배경 틈새 투과 없음, 서 있는 원본도 갇힌 흰 배경 틈새가 없어 그대로 · 나머지 아바타는 그대로
v497 (2026-12-15) — 앉은 포즈 1종 추가 — 오리 잠옷 소녀(av_49 · av_49_duck_girl.png)의 앉은 자세 PNG(av_49_duck_girl_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 두 다리를 앞으로 뻗고 앉아 두 손을 바닥에 짚은 그림, 오리 후드(빨간 벼슬·주황 부리·분홍 볼)와 갈색 점무늬·크림빛 단발 머리·큰 청록 눈·크림색 잠옷(갈색 점무늬·앞 지퍼·소매 시보리)·어깨의 작은 흰 날개·꼬리 깃·주황 물갈퀴 발 유지 · 머리 크기(눈 사이 거리 0.2%·머리 폭 0.2% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본의 닫힌 흰색은 전부 후드 눈·눈 반사광·지퍼 하이라이트로 확인되어 배경 틈새 투과 없음, 서 있는 원본도 갇힌 흰 배경 틈새가 없어 그대로 · 나머지 아바타는 그대로
v498 (2026-12-15) — 앉은 포즈 1종 추가 — 판다 후드 겨울 소녀(av_50 · av_50_panda_winter.png)의 앉은 자세 PNG(av_50_panda_winter_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 책상다리로 앉아 두 손을 무릎에 얹은 그림, 판다 후드(검은 귀·판다 얼굴)·긴 웨이브 갈색 머리·큰 초록 눈·크림색 덤블 코트(검은 네잎 무늬)·초록 소매(꽃 패치)·체크 치마·검은 레이스업 부츠(빨간 리본) 유지 · 머리 크기(눈 사이 거리 0.1%·머리 폭 0.0% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 서 있는 원본의 머리카락 사이에 갇혀 있던 흰 배경 틈새 6곳(97,154 · 79,258 · 473,266 · 457,469 · 87,471 · 478,519)을 투과 처리하고, 앉은 그림의 머리카락·팔 사이 틈새 9곳도 함께 처리 · 나머지 아바타는 그대로
v510 (2026-12-15) — 앉은 포즈 1종 추가 — 분홍 토끼꽃 소녀(av_51 · av_51_pastel_hanfu_f.png)의 앉은 자세 PNG(av_51_pastel_hanfu_f_sit.png)를 넣고 SITTING_AVATARS 에 추가
     · 바닥에 책상다리로 앉아 두 손을 무릎에 얹은 그림, 금빛 머리 고리와 분홍 리본이 달린 두 개의 둥근 머리·금 꽃비녀와 드리개 술·큰 갈색 눈·분홍 한복(금 꽃무늬·금 테두리)·흰색과 민트색 겹소매(꽃 자수)·흰 앞치마·민트 띠와 분홍 매듭·금 사슬 장식·검은 주름치마(금 십자 무늬)·허벅지 금 장식과 분홍 리본·흰 꽃신(분홍 리본·금 장식)·소매 끝 분홍 구슬 술 유지 · 머리 크기(눈 사이 거리 0.9%·머리 폭 0.3% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본에서 머리 고리 안쪽 2곳·금 술과 머리칼 사이 1곳·흰 꽃비녀와 머리칼 사이 2곳에 갇힌 흰 배경 틈새 5곳을 투과 처리(흰 앞치마·소매·꽃신·눈 흰자위는 그대로), 서 있는 원본에는 갇힌 흰 배경 틈새가 없어 그대로 · 나머지 아바타는 그대로
v513 (2026-12-15) — 앉은 포즈 1종 추가 — 비취 흑화 소녀(av_52 · av_52_jade_hanfu_f.png)의 앉은 자세 PNG(av_52_jade_hanfu_f_sit.png)를 넣고 SITTING_AVATARS 에 추가(36종 → 37종)
     · 바닥에 책상다리로 앉아 두 손을 무릎에 얹은 그림, 긴 흑발과 두 개의 둥근 머리·흰 다섯잎 꽃비녀(금 꽃술)·진주 사슬 관장식과 비취 물방울·금 구슬 술과 비취 구슬·흑색 한복(사각 비취 브로커·청록 술)·흰색과 민트색 겹소매(주황·금 꽃 자수)·흑색 주름치마와 청록 주름 패널·흰 주름 속치마·흑색 단화(빨간 십자 끈) 유지 · 머리 크기(눈 사이 거리 0.13%·머리 폭 0.62% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본에서 머리카락 갈래 사이에 갇힌 흰 배경 틈새 6곳(144,755 · 810,917 · 819,755 · 751,740 · 236,786 · 210,934)을 투과 처리(흰 겹소매·속치마·꽃 자수·눈 반사광은 그대로), 서 있는 원본에는 갇힌 흰 배경 틈새가 없어 그대로 · 나머지 아바타는 그대로
v514 (2026-12-15) — 앉은 포즈 1종 추가 — 홍우산 소년(av_53 · av_53_crimson_umbrella_m.png)의 앉은 자세 PNG(av_53_crimson_umbrella_m_sit.png)를 넣고 SITTING_AVATARS 에 추가(37종 → 38종)
     · 바닥에 책상다리로 앉아 왼손은 무릎에 얹고 오른손으로 홍우산을 세워 든 그림, 긴 흑발과 두 개의 둥근 머리·빨간 리본 머리 장식·홍색 술 귀걸이·홍색 한복(흑색 자수 패널·흰 겹소매와 깃)·금 사슬 허리띠와 술 장식·흑색 치마(금 자수)·흑색 부츠(빨간 끈) 유지 · 머리 크기(눈 사이 거리 2.3%·머리 폭 1.9% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본에서 머리카락 사이 4곳과 우산대 곁 3곳에 갇힌 흰 배경 틈새 7곳을 투과 처리(흰 겹소매·앞깃·눈 반사광·우산의 흰 고리 무늬는 그대로), 서 있는 원본에는 갇힌 흰 배경 틈새가 없어 그대로 · 나머지 아바타는 그대로
v515 (2026-12-15) — 앉은 포즈 1종 추가 — 판다 소년(av_54 · av_54_panda_boy.png)의 앉은 자세 PNG(av_54_panda_boy_sit.png)를 넣고 SITTING_AVATARS 에 추가(38종 → 39종)
     · 바닥에 책상다리로 앉아 두 손을 무릎에 얹은 그림, 흑백 반반 머리(둥근 검은 판다 귀 두 개)·초록 잎과 흰 술 머리 장식·검은 술 귀걸이·흰 후드 점퍼(검은 소매·판다 발바닥 무늬·금 단추)·가슴의 판다 인형·검은 허리띠와 금 장식·흰 술 노리개·허리 곁 판다 파우치·검은 통바지·흑백 판다 운동화 유지 · 머리 크기(눈 사이 거리 0.6%·머리 폭 0.9% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본과 서 있는 원본 모두 닫힌 흰 배경 틈새 0곳(흰머리·점퍼·신발 바닥·눈 흰자위는 그림) · 나머지 아바타는 그대로
v516 (2026-12-15) — 앉은 포즈 1종 추가 — 튜토리얼 소년(av_55 · av_55_tutorial_boy.png)의 앉은 자세 PNG(av_55_tutorial_boy_sit.png)를 넣고 SITTING_AVATARS 에 추가(39종 → 40종)
     · 바닥에 책상다리로 앉아 두 손을 무릎에 얹은 그림, 검은 더벅머리와 위로 묶은 상투·크림색 나비 리본·검은 톱니 무늬가 있는 크림색 낡은 머리띠·뾰족한 귀·큰 갈색 눈·크림색 낡은 기모노(검은 헤진 깃·잎무늬 자수)·회색 오비와 매듭·크림색 낡은 반바지·금색 끈 짚신 유지 · 머리 크기(눈 사이 거리 0.97%·머리 폭 0.88% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본과 서 있는 원본 모두 닫힌 흰 배경 틈새 0곳(눈 반사광·깃과 머리띠의 흰 광은 그림) · 나머지 아바타는 그대로
v517 (2026-12-15) — 앉은 포즈 1종 추가 — 빨간망토 소녀(av_01 · av_01_cute_1.png)의 앉은 자세 PNG(av_01_cute_1_sit.png)를 넣고 SITTING_AVATARS 에 추가(40종 → 41종)
     · 바닥에 책상다리로 앉아 두 손을 무릎에 얹고, 빵 바구니를 왼쪽 무릎 옆 바닥에 둔 그림 · 빨간 망토 모자(흰 점선 테두리)·갈색 두 갈래 땋은 머리와 빨간 리본·큰 갈색 눈·빨간 망토(흰 레이스·꽃 자수)와 목의 빨간 리본·흰 레이스 앞치마(빨간 사과 무늬)·흰 소매퍼프·빨간 드레스·흰 프릴 양말·빨간 리본 장식 갈색 단화·빨간 체크 천을 덮은 빵 바구니 유지 · 머리 크기(눈 사이 거리 0.53%·머리 폭 0.23% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본에서 바구니 손잡이 안쪽에 갇힌 흰 배경 틈새 1곳을 투과 처리(앞치마·소매·프릴·테두리 점·눈과 신발 반짝임은 그림), 서 있는 원본에는 갇힌 흰 배경 틈새가 없어 그대로 · 나머지 아바타는 그대로
v518 (2026-12-15) — 앉은 포즈 1종 추가 — 별빛 마법사(av_02 · av_02_cute_2.png)의 앉은 자세 PNG(av_02_cute_2_sit.png)를 넣고 SITTING_AVATARS 에 추가(41종 → 42종)
     · 바닥에 책상다리로 앉아 감싸 든 그림, 은발 곱슬머리와 금테·큰 금별·금 사슬 별 술이 달린 남색 베레모·큰 보라 눈·남색 금별 망토(보라 안감과 흰 별)·흰 레이스 소매 블라우스·금별 장식 파란 리본·남색 멜빵·금 테두리 반바지·프릴 양말·금 버클 남색 단화·허리 곁 파란 보석과 남색 술 유지 · 머리 크기(눈 사이 거리 0.16%·머리 폭 0.16% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본과 서 있는 원본 모두 닫힌 흰 배경 틈새 0곳(머리카락·소매·양말·눈 반짝임의 흰색은 그림) · 나머지 아바타는 그대로
v519 (2026-12-15) — 앉은 포즈 1종 추가 — 연꽃 비단 한복(av_03 · av_03_cute_3.png)의 앉은 자세 PNG(av_03_cute_3_sit.png)를 넣고 SITTING_AVATARS 에 추가(42종 → 43종)
     · 바닥에 책상다리로 앉아 두 손을 무릎에 얹고, 넓은 치마를 바닥에 부드럽게 펼친 그림 · 금발 곱슬머리와 위로 올린 쪽머리·분홍과 흰 벚꽃 머리 장식과 흰 구슬·금 비녀와 분홍 술 노리개·큰 갈색 눈·흰 저고리(금 꽃 자수·금 동정)·가슴의 분홍 고름 리본·살구빛 치마(벚꽃 자수와 금 테두리)·허리의 비취 노리개(분홍 꽃매듭·초록 술)·분홍 꽃 단화 유지 · 머리 크기(눈 사이 거리 0.20%·머리 폭 0.30% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본과 서 있는 원본 모두 닫힌 흰 배경 틈새 0곳(저고리·소매·벚꽃 자수·눈 반짝임·신발 흰 코의 흰색은 그림, 금 비녀 고리 안쪽은 배경이 비치는 자리) · 나머지 아바타는 그대로
v520 (2026-12-15) — 앉은 포즈 1종 추가 — 보라 도포 부채 선비(av_04 · av_04_hanok_m1.png)의 앉은 자세 PNG(av_04_hanok_m1_sit.png)를 넣고 SITTING_AVATARS 에 추가(43종 → 44종)
     · 바닥에 책상다리로 앉아 오른손의 부채를 가슴 높이에 들고 왼손은 무릎에 얹은 그림 · 검은 갓과 보라·은 구슬 갓끈·큰 갈색 눈·보라 도포(금빛 꽃무늬)·흰 동정 깃·가슴의 보라 매듭 리본·금 원형 노리개와 보라 술·연둣빛 속치마·흰 버선 신발(검은 꽃 자수)·라벤더 꽃이 그려진 흰 부채 유지 · 머리 크기(눈 사이 거리 0.17%·머리 폭 0.00% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본에서 갇힌 흰 배경 틈새 3곳(양쪽 볼과 갓끈 사이 2곳·머리카락 잔머리 사이 1곳)을 투과 처리(눈 반사광·흰 동정·신발·부채 종이의 흰색은 그림), 서 있는 원본에는 갇힌 흰 배경 틈새가 없어 그대로 · 나머지 아바타는 그대로
v521 (2026-12-15) — 운영진 페이지에 「4 알림 보내기」 카드 — 게임 밖 알림(연못 알리미) 발송 화면. 제목·내용·링크를 적고 확인을 거쳐 보냅니다. 보내기 권한은 서버(admin_send_push)가 문주·운영진만 통과시키고 1분 1건·하루 30건 상한이 있어요. 서버 SQL(mig-notify-01-schema-2026-12-15.sql)과 발송 함수(push-send)가 먼저 배포돼야 동작하고, 그전에는 서버가 '아직 준비되지 않았어요'로 답합니다.
v522 (2026-12-15) — 내정보에 「게임 밖 알림」 카드 — 아이폰 홈 화면 앱에서 웹 푸시를 켜고 끕니다. 켜면 알림 권한을 묻고 구독을 서버(register_push_device)에 등록해요. 아이폰은 홈 화면에 추가한 앱에서만 동작하고(사파리 탭은 불가), 안드로이드는 알림 앱(APK)에서 켭니다. sw.js 에 push·notificationclick 처리 추가 — 아이폰은 푸시마다 알림을 반드시 띄워야 해서 바로 showNotification 합니다.
v523 (2026-12-16) — 앉은 포즈 1종 추가 — 청룡 무사 도포(av_05 · av_05_hanok_m2.png)의 앉은 자세 PNG(av_05_hanok_m2_sit.png)를 넣고 SITTING_AVATARS 에 추가(44종 → 45종)
     · 바닥에 책상다리로 앉아 환도를 무릎 위에 가로로 얹고 두 손으로 가볍게 쥔 그림 · 검은 갓과 금 원형 화문 장식·오른쪽으로 크게 뻗은 파란 깃털·파란과 은 구슬에 금 비즈를 엮은 갓끈·큰 검은 눈과 옅은 미소·검은 도령(옷깃과 소매 끝의 파란 단, 어깨와 무릎의 금빛 용 무늬 자수)·파란 허리띠와 흰 옥판·검은 칼집에 금 호검과 파란 술이 달린 환도·흰 밑창의 검은 신발 유지 · 머리 크기(눈 사이 거리 +0.42%·머리 폭 -4.15% 차 — 이번 생성본의 옆머리가 서 있는 그림보다 조금 좁게 그려졌고, 갓 챙 폭은 486px 로 서기 488px 과 거의 같음)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본에서 갇힌 흰 배경 틈새 2곳(양쪽 볼과 갓끈 사이)을 투과 처리(깃털 하이라이트·흰 동정 깃·눈 반짝임·흰 옥판·흰 밑창의 흰색은 그림), 서 있는 원본에는 갇힌 흰 배경 틈새가 없어 그대로 · 나머지 아바타는 그대로
v524 (2026-12-16) — 앉은 포즈 1종 추가 — 쪽빛 도포 안경 선비(av_06 · av_06_hanok_m3.png)의 앉은 자세 PNG(av_06_hanok_m3_sit.png)를 넣고 SITTING_AVATARS 에 추가(45종 → 46종)
     · 바닥에 책상다리로 앉아 오른손으로 금테 둥근 안경을 만지고 왼손은 무릎에 얹은 그림 · 검은 갓과 옥판(연둣빛) 금테 장식·양옆으로 흐르는 옥구슬과 금 비즈 갓끈·큰 검은 눈과 옅은 미소·검은 털 조끼·쪽빛 도포(크림색 꽃 자수)·흰 동정 깃·검은 나비 리본·허리의 옥 매듭 노리개와 보라 술·흰 버선에 검은 신발 · 앉기 원본 흰 배경 틈새 1곳(목 오른쪽 털 조끼↔갓끈 사이) 투과·서기 원본 0곳
v525 (2026-12-16) — 앉은 포즈 1종 추가 — 겨울 목화 한복 소녀(av_07 · av_07_hanok_mix1.png)의 앉은 자세 PNG(av_07_hanok_mix1_sit.png)를 넣고 SITTING_AVATARS 에 추가(46종 → 47종)
     · 바닥에 책상다리로 앉아 두 손을 모아 목화꽃 가지를 가슴 앞에 세워 든 그림 · 하늘색 모자(흰 털 테두리·흰 매화 자수·꼭대기 흰 폼폼)·오른쪽으로 땋아 내린 검은 땋은머리와 파란 술 장식·큰 갈색 눈·하늘색 저고리(흰 꽃 자수·흰 털 깃과 소맷단)·가슴의 하늘색 리본 고름·허리의 노란 매듭 노리개와 금 술·하늘빛 치마(흰 목련 자수와 흰 테두리)·목화꽃 가지·꽃 자수 하늘색 신발 유지 · 머리 크기(눈 사이 거리 -0.63%·머리 폭 +0.72% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본과 서 있는 원본 모두 닫힌 흰 배경 틈새 0곳(털 모자 테두리·폼폼·목화 송이·치마 흰 테두리·신발 꽃의 흰색은 그림) · 나머지 아바타는 그대로
v526 (2026-12-16) — 앉은 포즈 1종 추가 — 백호 선비 갓(av_08 · av_08_hanok_mix2.png)의 앉은 자세 PNG(av_08_hanok_mix2_sit.png)를 넣고 SITTING_AVATARS 에 추가(47종 → 48종)
     · 바닥에 책상다리로 앉아 오른손에 검은 접부채를 가슴 앞에 들고 왼손은 왼 무릎에 얹은 그림 · 검은 갓(금 화문 장식)과 양옆으로 흐르는 흰 구슬·금 비즈 갓끈·검은 머리띠의 금 원형 장식·큰 갈색 눈·남색 도포(어깨와 소매·무릎의 금빛 학과 구름 자수·가슴의 금 원형 문양)·흰 동정 깃·남색 허리띠·허리의 남색 매듭 노리개와 파란 술·흰 버선에 검은 신발·검은 부채의 흰 학·바닥 곁의 담뱃대 유지 · 머리 크기(눈 사이 거리 -0.75%·머리 폭 +0.40% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본과 서 있는 원본 모두 닫힌 흰 배경 틈새 0곳(흰 구슬 갓끈·흰 학·흰 동정 깃·흰 버선·눈 반짝임의 흰색은 그림) · 나머지 아바타는 그대로
v527 (2026-12-16) — 앉은 포즈 1종 추가 — 검은고양이 곰방대 선비(av_09 · av_09_hanok_mix3.png)의 앉은 자세 PNG(av_09_hanok_mix3_sit.png)를 넣고 SITTING_AVATARS 에 추가(48종 → 49종)
     · 바닥에 책상다리로 앉아 오른손에 대금을 얼굴 앞으로 비스듬히 들어 입에 대고 왼손은 왼 무릎에 얹은 그림 · 검은 갓(연둣빛 옥 장식)과 양옆으로 흐르는 옥구슬·금 비즈 갓끈·검은 머리(뒤로 묶은 머리끈)·큰 갈색 눈·짙은 초록 도포(금빛 꽃 자수)·검은 깃과 허리띠·흰 동정 깃·가슴의 옥 매듭 노리개와 초록 술·흰 버선에 검은 신발·대금의 옥 장식과 초록 술·곁에 앉은 초록 목걸이 검은 고양이 유지 · 머리 크기(눈 사이 거리 +0.73%·머리 폭 -0.34% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본의 갇힌 흰 배경 틈새 19곳(대금을 든 팔과 몸통 사이·대금/구슬/술과 옷 사이·머리카락 사이·리본 고리 안쪽·고양이 귀 옆)을 투과하고 흰 동정·소매·눈 흰자·반짝임은 보존 · 서기 원본은 닫힌 흰 배경 틈새 0곳(갓 광택·흰 동정은 그림)이라 무변경 · 나머지 아바타는 그대로
v528 (2026-12-16) — 앉은 포즈 1종 추가 — 여우귀 두루마기(av_10 · av_10_fantasy1.png)의 앉은 자세 PNG(av_10_fantasy1_sit.png)를 넣고 SITTING_AVATARS 에 추가(49종 → 50종)
     · 바닥에 책상다리로 앉아 두 손을 무릎에 얹은 그림 · 큰 검은 여우귀(흰 속털)·헝클어진 검은 머리·오른쪽 머리의 금 별 장식과 파란 술·큰 회색 눈과 옅은 미소·남색 두루마기(흰 털 깃과 소맷단·금 별과 초승달과 구름 자수)·흰 속옷과 남색 고름·가슴의 금 매듭 노리개와 파란 술·흰 바지·흰 버선에 남색 신발(금 별 장식)·왼쪽으로 감아 내린 검은 여우 꼬리(흰 끝) 유지 · 머리 크기(눈 사이 거리 0.00%·머리 폭 0.00% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본과 서기 원본 모두 닫힌 흰 배경 틈새 0곳(흰 털 깃·흰 속옷·흰 바지·꼬리 흰 끝·눈 흰자의 흰색은 그림) · 서기 원본 무변경 · 나머지 아바타는 그대로
v529 (2026-12-16) — 앉은 포즈 보완 — 백호 선비 갓(av_08 · av_08_hanok_mix2.png)의 앉은 자세 PNG(av_08_hanok_mix2_sit.png)에서 귀 양옆이 희게 보이던 갇힌 흰 배경 틈새 2곳을 투과 처리(6,415px — 왼귀↔갓끈 3,083px · 오른귀↔갓끈 3,332px)
     · v526 때는 닫힌 흰 영역을 모두 그림의 흰색으로 판정해 이 두 곳이 흰 채로 남았습니다. 이번에는 귀·볼 경계와 갓끈 사이의 닫힌 흰 성분만 골라 안티에일리어싱 테두리까지 투과했고, 흰 동정 깃·흰 학·흰 구슬 갓끈·흰 버선·눈 반짝임은 그대로입니다.
     · 크기 601x900 · 발밑 기준선(y=867) 유지 · 서 있는 원본(av_08_hanok_mix2.png) 무변경 · 나머지 아바타는 그대로
v530 (2026-12-16) — 앉은 포즈 1종 추가 — 전모 베일 한복(av_11 · av_11_fantasy2.png)의 앉은 자세 PNG(av_11_fantasy2_sit.png)를 넣고 SITTING_AVATARS 에 추가(50종 → 51종)
     · 바닥에 책상다리로 앉아 대금을 무릎 위에 가로로 들어 두 손으로 잡은 그림 · 넓은 전모(투명한 흰 챙·꼭대기 흰 꽃 자수 관)와 양옆으로 흐르는 진주·수정 구슬과 흰 술·흰 매화 비녀와 머리 장식·진주 귀고리·큰 보랏빛 눈과 옅은 미소·검은 머리에 왼쪽으로 땋아 내린 땋은머리·연보라 저고리(흰 깃과 흰 소매·보라 소맷단)·가슴의 보라 리본 고름과 구슬 술·허리의 보라 매듭 노리개와 흰 술·연보라 치마(흰 꽃 자수와 흰 테두리)·대금 끝의 보라 술 장식 유지 · 머리 크기(눈 사이 거리 +0.42%·머리 폭 +0.30% 차)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본과 서기 원본 모두 닫힌 흰 배경 틈새 0곳(전모의 흰 베일과 레이스·구슬·술·치마 꽃 자수의 흰색은 그림) · 서기 원본 무변경 · 나머지 아바타는 그대로
     · 크기 722x900 · 갇힌 투명 구멍 0곳 · 외곽 흰 매트 0(가장자리 반투명 띠 100% 비흰색)
v531 (2026-12-16) — 앉은 포즈 1종 추가 — 흑의 검객 소년(av_12 · av_12_fantasy3.png)의 앉은 자세 PNG(av_12_fantasy3_sit.png)를 넣고 SITTING_AVATARS 에 추가(51종 → 52종)
     · 바닥에 책상다리로 앉아 두 손으로 검은 접부채(금 초승달과 금 꽃 그림)를 가슴 앞에 펼쳐 들고 무릎 위에 금 장식 흑색 검을 가로로 얹은 그림 · 높이 묶은 검은 머리(비취 머리끈)·두 갈래로 꽂은 금 비녀·비취 구슬과 금 비즈에 비취 술·오른쪽 머리의 금 화엽 장식·비취 꽃 귀고리와 흰 구슬 술·큰 회색 눈과 옅은 미소·흑색 도포(금 꽃 자수·비취 소매의 금 구름 자수·아래자락의 흰 구름 자수)·흰 동정 깃과 흰 소맷단·비취 허리띠와 금 원형 장식·허리의 비취 매듭 노리개·흰 바지·금 장식 검은 신발·부채의 구슬 술 유지 · 머리 크기(눈 사이 거리 +1.60%·머리 폭 -1.57% 차 — 생성본의 머리숱이 서 있는 그림보다 조금 좁게 나와 두 값을 ±1.6%에서 균형)·발밑 기준선(y=867)을 서 있는 그림과 맞춤 · 앉기 원본에서 머리카락 갈래 사이·정수리·턱과 어깨 사이에 갇힌 흰 배경 14곳(32,889px)과 정수리의 흰 틈 3곳을 투과 처리(흰 동정 깃·흰 소맷단·흰 바지·부채의 흰 살·눈 흰자의 흰색은 그림) · 서기 원본은 닫힌 흰 배경 틈새 0곳(부채 살·흰 동정·흰 바지·흰 구름 자수의 흰색은 그림)이라 무변경 · 나머지 아바타는 그대로
     · 크기 801x900 · 발밑 그림자 없음(그림자 제거 미적용) · 실루엣 흰 테두리 띠 제거(가장자리의 흰 픽셀 310 → 122, 서기 원본 49)
v532 (2026-12-16) — 앉은 포즈 1종 추가 — 보랏빛 꽃 엘프 소녀(av_13 · av_13_elegant1.png)의 앉은 자세 PNG(av_13_elegant1_sit.png)를 넣고 SITTING_AVATARS 에 추가(52종 → 53종)
     · 바닥에 책상다리로 앉아 두 손을 무릎에 얹고 넓은 보라 치마를 좌우로 펼친 그림 · 큰 라일락 팬지 머리꽃과 보라 구슬 술·초록 잎, 땋은 머리(보라 꽃과 민트 구슬 장식)·긴 뾰족 엘프 귀·보라 구슬 귀고리, 흰 저고리(보라 깃·소매 라일락 자수)·민트 리본 고름·보라 허리띠와 금 자수, 보라 치마(흰 레이스 자수 단·흰 안단·민트 주름 속치마), 보라 꽃 노리개 술, 보라 꽃 장식 흰 버선신발 유지
     · 머리 크기(눈 사이 거리 -0.20%·머리 폭 +0.54% 차)와 발밑 기준선(y=867)을 서 있는 그림과 맞춤
     · 앉기 원본에서 머리카락 갈래 사이·땋은 머리 안쪽·오른쪽 장식 끈 사이에 갇힌 흰 배경 13곳(1,949px)을 투과 처리하고 흰 테두리 띠·회색 반투명 조각을 정리(가장자리 흰 픽셀 54 → 8, 서기 원본 23) · 흰 저고리·흰 안단·레이스 자수·버선·눈 흰자는 그림이라 보존
     · 서기 원본은 닫힌 흰 배경 틈새 0곳(닫힌 근백색 24곳 10,682px 전부 그림)이라 무변경 · 나머지 아바타는 그대로
     · 크기 857x900 · 발밑 그림자 없음(그림자 제거 미적용)
v533 (2026-12-16) — 앉은 포즈 1종 추가 — 흑단 모란 한복 소녀(av_14 · av_14_elegant2.png)의 앉은 자세 PNG(av_14_elegant2_sit.png)를 넣고 SITTING_AVATARS 에 추가(53종 → 54종)
     · 바닥에 책상다리로 앉아 두 손을 무릎 위에 모으고 검은 치마를 둥글게 펼친 그림 · 큰 분홍 모란 머리꽃과 금 화엽 장식·분홍 구슬 술·금 비녀, 분홍 구슬 귀고리, 흑색 저고리(금 꽃 자수·흰 동정 깃), 흰 소매의 분홍 모란 자수, 흑색 치마의 큰 모란 그림과 금 자수 단, 분홍 꽃 노리개 술, 검은 신발 유지
     · 머리 크기(눈 사이 거리 -0.22%·머리 폭 +1.80% 차 — 헤어 폭 측정에 장식 구슬 가장자리가 섞여 생긴 편차, 눈 사이는 ±0.3% 이내)와 발밑 기준선(y=867)을 서 있는 그림과 맞춤
     · 앉기 원본에서 오른쪽 장식의 구슬 술 사이·금 화엽 고리 안쪽·왼뺨 옆 머리카락 갈래 사이에 갇힌 흰 배경 36곳을 투과 처리(5,000px)하고 흰 테두리 띠·회색 반투명 조각을 정리(가장자리 흰 픽셀 40, 서기 원본 0) · 흰 소매·흰 동정 깃·치마 흰 안단·눈 흰자는 그림이라 보존
     · 서기 원본은 닫힌 흰 배경 틈새 후보 5곳(442px)이 오른쪽 구슬 술 사이에 있으나, 흰 리본인지 배경인지 판별이 모호하고 오래 쓰인 라이브 자산이라 무변경 · 나머지 아바타는 그대로
     · 크기 674x900 · 발밑 그림자 없음(그림자 제거 미적용)
v534 (2026-12-16) — 앉은 포즈 1종 추가 — 전립 홍의 무관 소년(av_15 · av_15_elegant3.png)의 앉은 자세 PNG(av_15_elegant3_sit.png)를 넣고 SITTING_AVATARS 에 추가(54종 → 55종)
     · 바닥에 책상다리로 앉아 오른손으로 담뱃대를 얼굴 앞에 들고(연기 한 줄기) 왼손은 왼 무릎에 얹은 그림 · 김빛 금 구슬 꼭지·금 장식 판·홍색 땋은 띠와 오른쪽으로 흘러내린 긴 홍색 술이 달린 넓은 검은 전립, 땋은 옆머리와 왼뺨 옆 금 구슬 노리개 줄, 짙은 눈썹과 큰 진홍 눈·작은 콧수염과 턱수염·붉은 볼, 검은 무복(금 용 자수)·흰 동정 깃·홍색 소매·홍색 허리띠와 금 버클·홍색 앞자락(금 문양)·금 구슬 노리개와 홍색 술·홍색 테 장식 검은 신발, 오른쪽 어깨의 홍청 앵무새 유지
     · 머리 크기(눈 사이 거리 +0.04%·얼굴 폭 0.00%·얼굴 높이 -0.87% 차)와 발밑 기준선(y=867)을 서 있는 그림과 맞춤
     · 앉기 원본에서 전립과 홍색 술 사이 3곳·술 사이 좁은 틈·금 구슬 줄과 뺨/어깨/담뱃대 사이 넓은 틈·머리카락과 앵무새 목 사이 틈에 갇힌 흰 배경을 투과 처리(14,010px)하고 흰 테두리·옅은 조각을 정리(가장자리 흰 픽셀 5, 서기 원본 16) · 흰 동정 깃·눈 흰자·앵무새 흰 뺨·연기·금 장식 반짝임은 그림이라 보존
     · 서기 원본은 닫힌 흰 배경 틈새 0곳(닫힌 근백색 23곳 전부 그림)이라 무변경 · 나머지 아바타는 그대로
     · 크기 695x900 · 발밑 그림자 없음(그림자 제거 미적용)
v535 (2026-12-16) — 앉은 포즈 1종 추가 — 고양이 헤드폰 소년(av_16 · av_16_modern1.png)의 앉은 자세 PNG(av_16_modern1_sit.png)를 넣고 SITTING_AVATARS 에 추가(55종 → 56종)
     · 바닥에 책상다리로 앉아 두 손을 무릎 위에 얹고 검은 슬링백을 왼쪽 허리에 둔 그림 · 검은 헤드밴드에 파란 안쪽의 고양이 귀가 달린 헤드폰(양쪽 이어컵에 하늘색 발도장), 헝클어진 검은 머리, 큰 갈색 눈과 속눈썹·붉은 볼, 흰 반팔 티셔츠와 은색 군번줄 목걸이, 하늘색 민소매 후드 조끼(앞 주머니 2개), 가슴을 가로지르는 검은 슬링백(발도장), 허리에 묶은 파란 체크 셔츠, 밑단을 접은 진청 반바지, 하늘색 줄무늬 흰 양말, 발도장이 찍힌 검정·흰색 스니커즈, 왼손목 비즈 팔찌와 은색 체인 유지
     · 머리 크기(눈 사이 거리 +0.32%·눈높이 머리 폭 0.00% 차)와 발밑 기준선(y=867)을 서 있는 그림과 맞춤
     · 앉기 원본은 갇힌 흰 배경 틈새 0곳(닫힌 근백색 26곳 10,405px 전부 티셔츠·양말·스니커즈 앞코/밑창·눈 흰자/하이라이트 같은 그림) → 투과 처리 없음, 가장자리 흰 픽셀 30(서기 원본 34) · 서기 원본 닫힌 근백색 29곳 11,806px도 전부 그림
     · 서기 원본도 닫힌 흰 배경 틈새 0곳(닫힌 근백색 29곳 전부 그림)이라 무변경 · 나머지 아바타는 그대로
     · 크기 500x900 · 발밑 그림자 없음(그림자 제거 미적용)
v536 (2026-12-16) — 앉은 포즈 1종 추가 — 연보라 유건 한복 소년(av_17 · av_17_modern2.png)의 앉은 자세 PNG(av_17_modern2_sit.png)를 넣고 SITTING_AVATARS 에 추가(56종 → 57종 · 전체 57종 완료)
     · 바닥에 책상다리로 앉아 두 손을 무릎 앞에 모으고 연보라 도포 자락을 양옆으로 펼친 그림 · 연보라 넓은 유건(둥근 산 모양 관모, 앞 띠에 흰 꽃 장식, 오른쪽에 흰 구슬 줄과 홍색 술), 검은 앞머리, 큰 갈색 눈과 검은 아이라인·붉은 볼·작은 미소, 흰 동정 깃, 연보라 도포(꽃무늬 잔결), 허리에 흰 매듭 띠와 홍색 띠, 홍색 매듭 노리개와 술, 흰 버선과 흰 꽃 무늬 검은 신발 유지
     · 머리 크기(눈 사이 거리 -0.63%·눈높이 머리 폭 +0.34% 차)와 발밑 기준선(y=867)을 서 있는 그림과 맞춤
     · 앉기 원본은 갇힌 흰 배경 틈새 0곳(닫힌 근백색 24곳 전부 흰 동정 깃·흰 버선·눈 흰자/하이라이트·신발 꽃 무늬 같은 그림) → 투과 처리 없음, 가장자리 흰 픽셀 0(서기 원본 0) · 서기 원본 닫힌 근백색 10곳도 전부 그림
     · 서기 원본도 닫힌 흰 배경 틈새 0곳(닫힌 근백색 10곳 전부 그림)이라 무변경 · 나머지 아바타는 그대로
     · 크기 565x900 · 발밑 그림자 없음(그림자 제거 미적용)
   v738 (2026-12-19) — 프로필 그림 2스타일 18종 — 한지 수채화 9종(preset:lotus…duck) + 동화 일러스트 9종(preset:lotus_cute…duck_cute)
     · 내정보 프로필 선택 창에 스타일 탭 2개(🎨 한지 수채화 / 🐣 동화 일러스트) · 원형 메달리온 200×200 webp(assets/img/avatars/)
     · DB가 새 키를 모를 때(마이그레이션 전)는 같은 그림을 작은 webp data URL로 바로 저장(거절 응답 없이) · supabase/migration-avatar-cute.sql 실행 뒤 AVATAR_CUTE_PRESET_SQL_READY=true 로 짧은 키 저장
   v739 (2026-12-19) — 도감 아이콘 배경·카드 수채화 한지 톤 통일 (준형 님 "도감에 아이콘보면 예전 녹색분위기… 비슷한스타일로 바꿔줘")
     · 도감 메인 7개 카드(장비·도술·가호·사냥터·몬스터·보물상자·연단): 파스텔 수채화 한지 틴트 + 따뜻한 한지 테두리·그림자 (녹색빛 카드 제거)
     · 아이콘 뒤 어두운 남색(#252c40) 슬롯 → 한지 크림 수채화 메달리온 + 은은한 금테 (도술 칸 아이콘 30→42px)
     · 도감 내부: 도술·가호 상세 모달 아이콘 박스, 장비 부위 칩·장비 고르기 아이콘, 가호 목록 아이콘, 글자 대체 타일 → 한지 크림 메달리온 · 사냥터 「몬스터」 뱃지·연단 탭 테두리 등 남은 예전 청록 → 금빛 크림
   v742 (2026-12-19) — Pretendard 글꼴 통일 · 큰 제목 굵게 · 도감 헤더 한 줄 (준형 님 지시)
     · index.html 에 Pretendard Variable Dynamic Subset(cdn.jsdelivr.net) 연결 · style.css --sans·--serif 모두 "Pretendard Variable", Pretendard 스택으로 통일
     · 온라인일 때만 CDN 에서 워커를 돌지 않고 그대로 받고(교차 출처는 기존 fetch 핸들러가 통과), 오프라인·CDN 불통이면 시스템 글꼴로 대체
     · 큰 제목·주요 제목(h1~h4 · 화면 제목 · 섹션·메뉴 카드·도감·모달 제목 · 상단바 제목) font-weight 800 · 숫자 표 tabular-nums
     · 도감 하위 7화면(장비·도술·가호·사냥터·몬스터·보물상자·연단): 화살표 옆 「장비도감」… 한 줄 제목으로 정리, 중복 큰 제목 제거
   v744 (2026-12-20) — 🔨 연못 두더지 뿅 미니게임 추가 (준형 님 승인)
     · 3×3 흙구멍 · 60초 · 생명 3개 · 5종 캐릭터(일반·황금 두더지, 아기 오리, 먹물 두꺼비, 빨간 폭탄)
     · 미니게임 목록 카드 · 문파 랭킹 · 명예의 전당 · 주간 구간 보상(3,000/6,000/10,000/15,000/25,000점, 500P씩) 연동
     · js/mole.js · assets/img/minigames/mole/ WebP 5종(각 5~7KB) 추가
   v745 (2026-12-20) — 연못 두더지 뿅 게임판 배경 적용 (준형 님 "배경이미지 너무 밋밋해")
     · 연못가 연꽃·물결·이끼·흙섬 수채화 배경(board-bg.webp 720×720, 약 60KB)을 3×3 판 전체에 깔고
     · 9칸 흙구멍을 중앙 흙섬 안에 배치(보드 패딩 조정 · 빈 흙구멍 테두리·그림자 보완 · 판 정사각 1:1)
*/
var CACHE_NAME = 'yeonmot-munpa-v745';
var CACHE_PREFIX = 'yeonmot-munpa-';
var CORE_ASSETS = [
  './',
  './index.html',
  './battle-bobble-guide.html',
  './css/style.css',
  './assets/ticket/normal.webp',
  './assets/ticket/rare.webp',
  './assets/ticket/legend.webp',
  './assets/content/yosin.webp',
  './assets/content/gyegye.webp',
  './assets/content/singi.webp',
  './assets/content/mihok.webp',
  './assets/gear/Sword_Legendary.webp',
  './assets/gear/Blade_Legendary.webp',
  './assets/gear/Staff_Legendary.webp',
  './assets/gear/Fan_Legendary.webp',
  './assets/gear/Bow_Legendary.webp',
  './assets/gear/Body_Legendary.webp',
  './assets/gear/Helmet_Legendary.webp',
  './assets/gear/Gloves_Legendary.webp',
  './assets/gear/Shoes_Legendary.webp',
  './assets/gear/Gaiter_Legendary.webp',
  './assets/gear/Belt_Legendary.webp',
  './assets/gear/Bracelet_Legendary.webp',
  './assets/gear/Earring_Legendary.webp',
  './assets/gear/Necklace_Legendary.webp',
  './assets/gear/Ring_Legendary.webp',
  './js/data.js',
  './js/homework-data.js',
  './js/shop-items-data.js',
  './js/art.js',
  './js/db.js',
  './js/game-tiers.js',
  './js/gyeongdan.js',
  './js/sinsupang.js',
  './js/sinsumoa.js',
  './js/survival.js',
  './js/duckrun.js',
  './js/bobble.js',
  './js/mole.js',
  './assets/img/minigames/mole/mole.webp',
  './assets/img/minigames/mole/golden.webp',
  './assets/img/minigames/mole/duck.webp',
  './assets/img/minigames/mole/toad.webp',
  './assets/img/minigames/mole/bomb.webp',
  './assets/img/minigames/mole/board-bg.webp',
  './js/pinball-board.js',
  './js/pinball.js',
  './assets/bobble/bg_soft.webp',
  './assets/bobble/duck_ready_clear.png',
  './assets/bobble/duck_throw_clear.png',
  './assets/bobble/duck_assist_clear.png',
  './js/hall-of-fame.js',
  './js/dosul-data.js',
  './js/dosul-dmg-data.js',
  './js/dosul-desc-data.js',
  './js/dosul-enh-effect-data.js',
  './js/blessing-data.js',
  './js/dosul-calc.js',
  './js/dosul-icons.js',
  './js/kiman-order.js',
  './js/dosul-ui.js',
  './js/myhome.js',
  './js/admin.js',
  './js/push.js',
  './css/admin.css',
  './js/vendor/supabase.js',
  './js/codex-gear-data.js',
  './js/yeondan-data.js',
  './js/yeondan-shop-data.js',
  './assets/yeondan-shop/alchemy_ston_03.png',
  './assets/yeondan-shop/item_event_box_000002_thumb.png',
  './js/gear-attr-data.js',
  './assets/gear/items/cos_amo_000048_m_thumb.webp',
  './assets/gear/items/cos_amo_000048_w_thumb.webp',
  './assets/gear/items/item_amo_000016_m_thumb.webp',
  './assets/gear/items/item_amo_000016_w_thumb.webp',
  './assets/gear/items/item_amo_000025_m_thumb.webp',
  './assets/gear/items/item_amo_000025_w_thumb.webp',
  './assets/gear/items/item_amo_000026_1_m_thumb.webp',
  './assets/gear/items/item_amo_000026_1_w_thumb.webp',
  './assets/gear/items/item_amo_000027_1_m_thumb.webp',
  './assets/gear/items/item_amo_000027_1_w_thumb.webp',
  './assets/gear/items/item_amo_000027_2_m_thumb.webp',
  './assets/gear/items/item_amo_000027_2_w_thumb.webp',
  './assets/gear/items/item_amo_000027_m_thumb.webp',
  './assets/gear/items/item_amo_000027_w_thumb.webp',
  './assets/gear/items/item_bld_000002_thumb.webp',
  './assets/gear/items/item_bld_000005_thumb.webp',
  './assets/gear/items/item_bld_000007_thumb.webp',
  './assets/gear/items/item_bld_000013_thumb.webp',
  './assets/gear/items/item_bld_000014_thumb.webp',
  './assets/gear/items/item_bld_000015_thumb.webp',
  './assets/gear/items/item_blt_000005_thumb.webp',
  './assets/gear/items/item_blt_000007_thumb.webp',
  './assets/gear/items/item_blt_000009_thumb.webp',
  './assets/gear/items/item_blt_000012_thumb.webp',
  './assets/gear/items/item_blt_000013_thumb.webp',
  './assets/gear/items/item_blt_000014_thumb.webp',
  './assets/gear/items/item_blt_000015_thumb.webp',
  './assets/gear/items/item_bow_000001_thumb.webp',
  './assets/gear/items/item_bow_000007_thumb.webp',
  './assets/gear/items/item_bow_000011_thumb.webp',
  './assets/gear/items/item_bow_000014_thumb.webp',
  './assets/gear/items/item_brc_000002_thumb.webp',
  './assets/gear/items/item_brc_000003_thumb.webp',
  './assets/gear/items/item_brc_000005_thumb.webp',
  './assets/gear/items/item_brc_000008_thumb.webp',
  './assets/gear/items/item_brc_000013_thumb.webp',
  './assets/gear/items/item_brc_000014_thumb.webp',
  './assets/gear/items/item_brc_000015_thumb.webp',
  './assets/gear/items/item_ear_000002_thumb.webp',
  './assets/gear/items/item_ear_000003_thumb.webp',
  './assets/gear/items/item_ear_000005_thumb.webp',
  './assets/gear/items/item_ear_000008_thumb.webp',
  './assets/gear/items/item_ear_000013_thumb.webp',
  './assets/gear/items/item_ear_000014_thumb.webp',
  './assets/gear/items/item_ear_000015_thumb.webp',
  './assets/gear/items/item_fan_000001_thumb.webp',
  './assets/gear/items/item_fan_000006_thumb.webp',
  './assets/gear/items/item_fan_000009_thumb.webp',
  './assets/gear/items/item_fan_000011_thumb.webp',
  './assets/gear/items/item_fan_000014_thumb.webp',
  './assets/gear/items/item_gat_000004_thumb.webp',
  './assets/gear/items/item_gat_000008_thumb.webp',
  './assets/gear/items/item_gat_000009_thumb.webp',
  './assets/gear/items/item_gat_000012_thumb.webp',
  './assets/gear/items/item_gat_000013_thumb.webp',
  './assets/gear/items/item_gat_000014_thumb.webp',
  './assets/gear/items/item_gat_000015_thumb.webp',
  './assets/gear/items/item_glv_000005_thumb.webp',
  './assets/gear/items/item_glv_000007_thumb.webp',
  './assets/gear/items/item_glv_000009_thumb.webp',
  './assets/gear/items/item_glv_000012_thumb.webp',
  './assets/gear/items/item_glv_000013_thumb.webp',
  './assets/gear/items/item_glv_000014_thumb.webp',
  './assets/gear/items/item_glv_000015_thumb.webp',
  './assets/gear/items/item_hat_000003_thumb.webp',
  './assets/gear/items/item_hat_000014_thumb.webp',
  './assets/gear/items/item_hat_000018_thumb.webp',
  './assets/gear/items/item_hat_000022_1_thumb.webp',
  './assets/gear/items/item_hat_000023_2_thumb.webp',
  './assets/gear/items/item_hat_000023_3_thumb.webp',
  './assets/gear/items/item_hat_000025_thumb.webp',
  './assets/gear/items/item_nec_000001_thumb.webp',
  './assets/gear/items/item_nec_000003_thumb.webp',
  './assets/gear/items/item_nec_000004_thumb.webp',
  './assets/gear/items/item_nec_000008_thumb.webp',
  './assets/gear/items/item_nec_000013_thumb.webp',
  './assets/gear/items/item_nec_000014_thumb.webp',
  './assets/gear/items/item_nec_000015_thumb.webp',
  './assets/gear/items/item_rin_000001_thumb.webp',
  './assets/gear/items/item_rin_000003_thumb.webp',
  './assets/gear/items/item_rin_000004_thumb.webp',
  './assets/gear/items/item_rin_000005_thumb.webp',
  './assets/gear/items/item_rin_000013_thumb.webp',
  './assets/gear/items/item_rin_000014_thumb.webp',
  './assets/gear/items/item_rin_000015_thumb.webp',
  './assets/gear/items/item_sho_000002_thumb.webp',
  './assets/gear/items/item_sho_000007_thumb.webp',
  './assets/gear/items/item_sho_000009_thumb.webp',
  './assets/gear/items/item_sho_000012_thumb.webp',
  './assets/gear/items/item_sho_000013_thumb.webp',
  './assets/gear/items/item_sho_000014_thumb.webp',
  './assets/gear/items/item_sho_000015_thumb.webp',
  './assets/gear/items/item_stf_000002_thumb.webp',
  './assets/gear/items/item_stf_000005_thumb.webp',
  './assets/gear/items/item_stf_000008_thumb.webp',
  './assets/gear/items/item_stf_000011_thumb.webp',
  './assets/gear/items/item_stf_000014_thumb.webp',
  './assets/gear/items/item_stf_000015_thumb.webp',
  './assets/gear/items/item_stf_000016_thumb.webp',
  './assets/gear/items/item_swd_000002_set_thumb.webp',
  './assets/gear/items/item_swd_000007_set_thumb.webp',
  './assets/gear/items/item_swd_000008_set_thumb.webp',
  './assets/gear/items/item_swd_000013_set_thumb.webp',
  './assets/gear/items/item_swd_000014_thumb.webp',
  './assets/gear/items/item_swd_000015_set_thumb.webp',
  './js/codex-zone-data.js',
  './js/codex-treasure-data.js',
  './js/codex-zone-mon.js',
  './js/codex-zone-groups.js',
  './js/codex-mon-data.js',
  './js/app.js',
  './manifest.json',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './assets/gyeongdan/tier-1.png',
  './assets/gyeongdan/tier-2.png',
  './assets/gyeongdan/tier-3.png',
  './assets/gyeongdan/tier-4.png',
  './assets/gyeongdan/tier-5.png',
  './assets/gyeongdan/tier-6.png',
  './assets/gyeongdan/tier-7.png',
  './assets/gyeongdan/tier-8.png',
  './assets/gyeongdan/tier-9.png',
  './assets/gyeongdan/tier-10.png',
  './assets/gyeongdan/tier-11.png',
  /* 홈 마이홈 카드 그림 (v49) */
  './assets/img/myhome-starter.webp',
  './assets/img/myhome-starter-empty.webp',
  /* 홈 대문 배너 수채화 한지 일러스트 (v727) */
  './assets/img/home-watercolor-bg.webp',
  /* 프로필 그림 18종 — 한지 수채화 9 · 동화 일러스트 9 (v738) */
  './assets/img/avatars/lotus.webp',
  './assets/img/avatars/koi.webp',
  './assets/img/avatars/frog.webp',
  './assets/img/avatars/firefly.webp',
  './assets/img/avatars/moon.webp',
  './assets/img/avatars/leaf.webp',
  './assets/img/avatars/turtle.webp',
  './assets/img/avatars/lantern.webp',
  './assets/img/avatars/duck.webp',
  './assets/img/avatars/lotus_cute.webp',
  './assets/img/avatars/koi_cute.webp',
  './assets/img/avatars/frog_cute.webp',
  './assets/img/avatars/firefly_cute.webp',
  './assets/img/avatars/moon_cute.webp',
  './assets/img/avatars/leaf_cute.webp',
  './assets/img/avatars/turtle_cute.webp',
  './assets/img/avatars/lantern_cute.webp',
  './assets/img/avatars/duck_cute.webp',
  /* 도술 아이콘 106개 — 도술 계산기 8칸·고르기·결과 표 */
  './assets/blessing/1AH.webp',
  './assets/blessing/1AL.webp',
  './assets/blessing/1AN.webp',
  './assets/blessing/1AR.webp',
  './assets/blessing/1BH.webp',
  './assets/blessing/1BL.webp',
  './assets/blessing/1BN.webp',
  './assets/blessing/1BR.webp',
  './assets/blessing/1CH.webp',
  './assets/blessing/1CL.webp',
  './assets/blessing/1CN.webp',
  './assets/blessing/1CR.webp',
  './assets/blessing/1DH.webp',
  './assets/blessing/1DL.webp',
  './assets/blessing/1DN.webp',
  './assets/blessing/1DR.webp',
  './assets/blessing/1EH.webp',
  './assets/blessing/1EL.webp',
  './assets/blessing/1EN.webp',
  './assets/blessing/1ER.webp',
  './assets/blessing/2AH.webp',
  './assets/blessing/2AL.webp',
  './assets/blessing/2AN.webp',
  './assets/blessing/2AR.webp',
  './assets/blessing/2BH.webp',
  './assets/blessing/2BL.webp',
  './assets/blessing/2BN.webp',
  './assets/blessing/2BR.webp',
  './assets/blessing/2CH.webp',
  './assets/blessing/2CL.webp',
  './assets/blessing/2CN.webp',
  './assets/blessing/2CR.webp',
  './assets/blessing/2DH.webp',
  './assets/blessing/2DL.webp',
  './assets/blessing/2DN.webp',
  './assets/blessing/2DR.webp',
  './assets/blessing/2EH.webp',
  './assets/blessing/2EL.webp',
  './assets/blessing/2EN.webp',
  './assets/blessing/2ER.webp',
  './assets/blessing/3AH.webp',
  './assets/blessing/3AL.webp',
  './assets/blessing/3AN.webp',
  './assets/blessing/3AR.webp',
  './assets/blessing/3BH.webp',
  './assets/blessing/3BL.webp',
  './assets/blessing/3BN.webp',
  './assets/blessing/3BR.webp',
  './assets/blessing/3CH.webp',
  './assets/blessing/3CL.webp',
  './assets/blessing/3CN.webp',
  './assets/blessing/3CR.webp',
  './assets/blessing/3DH.webp',
  './assets/blessing/3DL.webp',
  './assets/blessing/3DN.webp',
  './assets/blessing/3DR.webp',
  './assets/blessing/3EH.webp',
  './assets/blessing/3EL.webp',
  './assets/blessing/3EN.webp',
  './assets/blessing/3ER.webp',
  './assets/blessing/4AH.webp',
  './assets/blessing/4AL.webp',
  './assets/blessing/4AN.webp',
  './assets/blessing/4AR.webp',
  './assets/blessing/4BH.webp',
  './assets/blessing/4BL.webp',
  './assets/blessing/4BN.webp',
  './assets/blessing/4BR.webp',
  './assets/blessing/4CH.webp',
  './assets/blessing/4CL.webp',
  './assets/blessing/4CN.webp',
  './assets/blessing/4CR.webp',
  './assets/blessing/4DH.webp',
  './assets/blessing/4DL.webp',
  './assets/blessing/4DN.webp',
  './assets/blessing/4DR.webp',
  './assets/blessing/4EH.webp',
  './assets/blessing/4EL.webp',
  './assets/blessing/4EN.webp',
  './assets/blessing/4ER.webp',
  './assets/blessing/5AH.webp',
  './assets/blessing/5AL.webp',
  './assets/blessing/5AN.webp',
  './assets/blessing/5AR.webp',
  './assets/blessing/5BH.webp',
  './assets/blessing/5BL.webp',
  './assets/blessing/5BN.webp',
  './assets/blessing/5BR.webp',
  './assets/blessing/5CH.webp',
  './assets/blessing/5CL.webp',
  './assets/blessing/5CN.webp',
  './assets/blessing/5CR.webp',
  './assets/blessing/5DH.webp',
  './assets/blessing/5DL.webp',
  './assets/blessing/5DN.webp',
  './assets/blessing/5DR.webp',
  './assets/blessing/5EH.webp',
  './assets/blessing/5EL.webp',
  './assets/blessing/5EN.webp',
  './assets/blessing/5ER.webp',
  './assets/dosul/1010010.webp',
  './assets/dosul/1010011.webp',
  './assets/dosul/1010012.webp',
  './assets/dosul/1010020.webp',
  './assets/dosul/1010030.webp',
  './assets/dosul/1010040.webp',
  './assets/dosul/1010050.webp',
  './assets/dosul/1010060.webp',
  './assets/dosul/1010070.webp',
  './assets/dosul/1010080.webp',
  './assets/dosul/1020010.webp',
  './assets/dosul/1020011.webp',
  './assets/dosul/1020012.webp',
  './assets/dosul/1020013.webp',
  './assets/dosul/1020020.webp',
  './assets/dosul/1020030.webp',
  './assets/dosul/1020040.webp',
  './assets/dosul/1020050.webp',
  './assets/dosul/1020060.webp',
  './assets/dosul/1020070.webp',
  './assets/dosul/1020080.webp',
  './assets/dosul/1030010.webp',
  './assets/dosul/1030020.webp',
  './assets/dosul/1030030.webp',
  './assets/dosul/1030040.webp',
  './assets/dosul/1030050.webp',
  './assets/dosul/1030060.webp',
  './assets/dosul/1030070.webp',
  './assets/dosul/1030080.webp',
  './assets/dosul/1040010.webp',
  './assets/dosul/1040011.webp',
  './assets/dosul/1040012.webp',
  './assets/dosul/1040013.webp',
  './assets/dosul/1040020.webp',
  './assets/dosul/1040030.webp',
  './assets/dosul/1040040.webp',
  './assets/dosul/1040050.webp',
  './assets/dosul/1040060.webp',
  './assets/dosul/1040070.webp',
  './assets/dosul/1040080.webp',
  './assets/dosul/1050010.webp',
  './assets/dosul/1050020.webp',
  './assets/dosul/1050030.webp',
  './assets/dosul/1050040.webp',
  './assets/dosul/1050050.webp',
  './assets/dosul/1050060.webp',
  './assets/dosul/1050070.webp',
  './assets/dosul/1070010.webp',
  './assets/dosul/1070011.webp',
  './assets/dosul/1070012.webp',
  './assets/dosul/1070013.webp',
  './assets/dosul/1070014.webp',
  './assets/dosul/1070020.webp',
  './assets/dosul/1070030.webp',
  './assets/dosul/1070040.webp',
  './assets/dosul/1070041.webp',
  './assets/dosul/1070042.webp',
  './assets/dosul/1070050.webp',
  './assets/dosul/1070051.webp',
  './assets/dosul/1070060.webp',
  './assets/dosul/1080010.webp',
  './assets/dosul/1080020.webp',
  './assets/dosul/1080030.webp',
  './assets/dosul/1080040.webp',
  './assets/dosul/1080050.webp',
  './assets/dosul/1080060.webp',
  './assets/dosul/1080080.webp',
  './assets/dosul/1090010.webp',
  './assets/dosul/1090020.webp',
  './assets/dosul/1090021.webp',
  './assets/dosul/1090030.webp',
  './assets/dosul/1090040.webp',
  './assets/dosul/1090050.webp',
  './assets/dosul/1090060.webp',
  './assets/dosul/1090070.webp',
  './assets/dosul/1100010.webp',
  './assets/dosul/1100020.webp',
  './assets/dosul/1100030.webp',
  './assets/dosul/1100040.webp',
  './assets/dosul/1100050.webp',
  './assets/dosul/1100051.webp',
  './assets/dosul/1100060.webp',
  './assets/dosul/1100070.webp',
  './assets/dosul/1110010.webp',
  './assets/dosul/1110020.webp',
  './assets/dosul/1110030.webp',
  './assets/dosul/1110040.webp',
  './assets/dosul/1110050.webp',
  './assets/dosul/1110060.webp',
  './assets/dosul/1110070.webp',
  './assets/dosul/1120010.webp',
  './assets/dosul/1120020.webp',
  './assets/dosul/1120030.webp',
  './assets/dosul/1120040.webp',
  './assets/dosul/1120050.webp',
  './assets/dosul/1120060.webp',
  './assets/dosul/1120070.webp',
  './assets/dosul/1130010.webp',
  './assets/dosul/1130020.webp',
  './assets/dosul/1130030.webp',
  './assets/dosul/1130040.webp',
  './assets/dosul/1130050.webp',
  './assets/dosul/1130060.webp',
  './assets/dosul/1130070.webp',
  './assets/dosul/1130080.webp',
  './assets/dosul/1130090.webp',
];

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') { self.skipWaiting(); }
});

/* 이 서비스워커가 지금 등록의 활성 워커인가 —
   새 워커가 이미 활성인데 옛 워커가 남은 탭이 있으면, 그 옛 워커는 캐시를 쓰지 않는다. */
function isActiveWorker() {
  var reg = self.registration;
  return !reg || !reg.active || reg.active === self;
}

/* 연못 캐시(yeonmot-munpa-v57 같은 옛 이름)만 골라 지운다.
   duck-mui1.github.io 한 주소에 다른 페이지 캐시가 있어도 건드리지 않는다. */
function cleanupStaleCaches() {
  if (typeof caches === 'undefined') { return Promise.resolve([]); }
  return caches.keys().then(function (keys) {
    var stale = keys.filter(function (key) {
      return key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME;
    });
    return Promise.all(stale.map(function (key) { return caches.delete(key); })).then(function () {
      return stale;
    });
  }).catch(function () { return []; });
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      /* 코드·화면 파일은 브라우저 HTTP 캐시(GitHub Pages max-age 600초)를 건너뛰고 새로 받습니다.
         그렇지 않으면 배포 직전 10분 안에 접속한 기기가 새 캐시 이름에 옛 파일을 담아 버립니다(v90에서 확인).
         이미지는 이름이 바뀌지 않는 한 그대로라 기본 캐시를 씁니다. */
      return Promise.all(CORE_ASSETS.map(function (u) {
        var isMedia = /\.(webp|png|jpe?g|gif|svg|ico|woff2?)(\?|$)/i.test(u);
        return fetch(new Request(u, { cache: isMedia ? 'default' : 'reload' })).then(function (res) {
          if (!res || !res.ok) { throw new Error('install fetch failed: ' + u); }
          return cache.put(u, res);
        });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    cleanupStaleCaches().then(function () {
      return self.clients.claim();
    }).then(function () {
      /* claim 직후 옛 탭이 옛 캐시를 다시 만드는 경우까지 한 번 더 정리 */
      return cleanupStaleCaches();
    })
  );
});

/* 푸시 알림 (연못 알리미) — 아이폰 홈 화면 앱에서 받는 배너.
   iOS 는 푸시를 받으면 반드시 알림을 띄워야 하고(30초), 안 띄우면 구독이 취소됩니다. */
self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch (e) { data = { body: event.data ? event.data.text() : '' }; }
  var title = data.title || '연못 알림';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    tag: data.tag || 'yeonmot-alert',
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    data: { link: data.link || '', notice_id: data.notice_id || '' }
  }));
});

/* 알림을 누르면 연못을 엽니다. 이미 열려 있으면 그 창을 앞으로 가져옵니다. */
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var link = (event.notification.data && event.notification.data.link) || '';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf(self.registration.scope) === 0) {
        if (c.focus) { c.focus(); }
        if (link && c.navigate) { c.navigate(link); }
        return;
      }
    }
    return self.clients.openWindow(link || self.registration.scope);
  }));
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') { return; }

  var url = new URL(request.url);
  if (url.origin !== self.location.origin) { return; }

  /* 화면을 열 때마다 구버전 연못 캐시가 남아 있지 않은지 확인 (지울 게 없으면 그냥 끝난다) */
  if (request.mode === 'navigate' && isActiveWorker()) {
    event.waitUntil(cleanupStaleCaches());
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true, cacheName: CACHE_NAME }).then(function (cached) {
      if (cached) { return cached; }
      return fetch(request).then(function (response) {
        if (response && response.status === 200 && response.type === 'basic' && isActiveWorker()) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(request, copy);
          });
        }
        return response;
      }).catch(function () {
        if (request.mode === 'navigate') {
          return caches.match('./index.html', { cacheName: CACHE_NAME });
        }
        return caches.match('./', { cacheName: CACHE_NAME });
      });
    })
  );
});

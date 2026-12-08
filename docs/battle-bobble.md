# ⚔️ 연못배틀보글 설계

비동기 로그 대결. 오래 버틴 턴 수로 주간 1~5위를 가린다. (12/8 준형 님 도입, 12/9 규칙 보강)

## 주간 주기

- 매주 월요일 00:00 (Asia/Seoul) 초기화. `private.battle_rank`·`private.battle_runs`는 `week_start`로 주차를 구분한다.

## 명단 (순위표)

- `private.battle_rank`: 주차별·사람당 1행. 더 좋은 기록이 나오면 갱신된다.
- 화면의 순위표는 `survive_turns` 내림차순(같으면 먼저 기록한 사람 우선) 상위 5명. 탈퇴·AI관리자 계정은 표시에서 제외.
- 주차 안에서 행 수는 줄지 않는다. 행이 지워지는 경로(5위 교체, 도전 승리 후 6위부터 정리)는 명단이 이미 5명일 때만 발생한다.

## 혼자 등록 (solo)

- 명단이 5명 미만일 때만 가능 (`battle_status.solo_open`, `battle_start`에서도 거부).
- 일반 연못보글 규칙 그대로 (7·8종 확장·가속 있음).

## 도전 (challenge)

- 12/9 준형 님: **명단이 5명 찼을 때부터 누구나 도전 가능. 명단에 이미 올라간 사람은 5명이 안 차도 도전 가능. 명단 밖 사람은 5명 전까지 혼자 등록만 가능.**
  - 서버: `battle_start`가 5명 미만 + 명단 무등록 도전을 거부 ("다섯 자리가 차면 도전할 수 있어요…"). `battle_status.challenge_open`으로 프런트에 내린다.
  - 프런트: `challenge_open === false`면 로비의 도전 버튼을 숨기고 안내를 보여 준다. 값이 없는 구 서버는 열어 둔다(이전 동작).
  - "밀려난 사람" 이력은 두지 않는다: 5명 미만에서는 밀려남이 발생하지 않으므로(위 명단 항목 참고), 5명이 차면 어차피 모두 도전 가능하다. (02:00 준형 님 "5명을 채우기 위해 얘기한거야")
- 도전 대상은 이번 주 명단에 있는 완료된 판. **자기 기록에는 도전할 수 없다**(12/9 준형 님 확인 — 로비 본인 행 버튼 숨김 + `battle_start` 서버 거부).
- 도전 판은 6종 고정·가속 없음. 대상의 공격 로그(`target_injections`)가 같은 턴에 그대로 쏟아진다.
- 도전 승리(대상 턴 수 초과)면 명단에 등록·갱신되고 6위부터 정리된다.

## 저장 구슬

- 한 발에 4개 이상 터뜨리면 (터뜨린+떨어진-3)개가 저장된다. 9개 이상 모이면 다음 발에 내 판 위에 쏟아진다(도전 판에서 상대에게 가는 것이 아니라 내 판에 쌓이는 방식, 12/8~9 규칙).

## 표시 (v319~v321)

- 수비측 공격이 쏟아질 때: 판 한가운데 큰 강조 팝업 '수비측 공격! N개' (2.4초·깜빡임).
- 공격 직전 턴: 일반 크기 팝업 '다음 턴 수비측 공격! N개' (1.6초).
- 판 오른쪽 위 배지: 'N턴째' 상시, 다음 턴 공격이 있으면 '⚠ 다음 턴 공격 N개' 붉은 배지.
- 콤보 칸은 '이번/최고 · 저장 N'만 (턴수·경고를 넣으면 칸이 길어져 안 이쁘다는 12/9 지적 반영).

## 서버 함수

- `battle_status(p_token)` → ok, week_start, board(상위 5), board_count, solo_open, challenge_open, my_rank, my_active_run
- `battle_start(p_token, p_mode, p_target_run_id)` → run 시작. ai_admin 계정 거부, 진행 중 판 있으면 거부.
- `battle_end(p_token, p_run_id, p_survive_turns, p_injections, p_dropped, p_drops_log)` → registered / not_registered / win / lose
- `battle_abandon(p_token)` → 진행 중 판 포기

## 관련 파일

- 프런트: `js/bobble.js` (게임·로비), `js/app.js` (`openBobble`, battleApi 연결)
- 마이그레이션: `supabase/mig-battle-challenge-gate-2026-12-09.sql` (+ .ROLLBACK.sql)

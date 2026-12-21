# tools/ — 오팅이 운영 스크립트

`~/yeoreum` 가 사라진 뒤(2026-12-19) 다시 만든 것들. 저장소에 두어 없어지지 않게 한다.

| 스크립트 | 하는 일 | 실행 |
| --- | --- | --- |
| `member_report.py` | 문파원 변동 아침 보고(읽기 전용). `/workspace/munpa_state/member_snapshot.json` (저장소 밖) 과 비교하고 스냅샷을 갱신 | `PGPASSWORD="$(cat <vault pw 파일>)" python3 tools/member_report.py` |
| `pinball_retention.py` | 핀볼 기록 보관 — 백업 전용. 지우지 않음. `PB_SCHEDULED=1` 이면 commit 거부 | `PGPASSWORD=... PB_SCHEDULED=1 python3 tools/pinball_retention.py backup` |
| `room_post.py` | 회의실 읽기/글쓰기, 일지 게시(브라우저 없이) | `ROOM_PW_FILE=<vault pw 파일> python3 tools/room_post.py read` |

## 비밀번호
- Supabase 직접연결: `tools vault write-file --name 'Supabase DB 직접연결 (postgres)' --key password --return-channel none`
- 여름이네 비서실(회의실): `tools vault write-file --name '여름이네 비서실' --key password --return-channel none`
  → 이 항목은 샌드박스 사용 승인이 없으면 `sandbox_not_allowed` + approval_url 이 온다. 그동안은 브라우저(vault fill)로 게시한다.
- 쓴 파일은 일이 끝나면 지운다. 값은 절대 출력하지 않는다.

## 규칙
- 예약 실행은 백업만. 프레임·기록 삭제, `PB_ALLOW_DELETE=1`, 앱 자동 삭제 값 변경 금지.
- 백업 파일은 드라이브 「연못 핀볼 기록 백업」(1OAIshMsIEs3n7xSlpqPAJHnp-yyG1QcK)/연/월 폴더에 올리고, 다시 읽어 sha256 을 대조한다.

## 개발 도구 (화면 캡처·검증 스크립트)

저장소 루트의 `abyssshot.js`·`bl*.js` 같은 캡처 스크립트는 `puppeteer-core` 를 씁니다.
`node_modules` 는 저장소에 넣지 않습니다(공개 배포 대상이 아님). 처음 한 번만:

    npm install            # package.json 의 devDependencies 설치

앱 자체(index.html·js/·css/)은 정적 파일이라 설치 없이 그대로 동작합니다.

## 비밀값

Firebase 웹 API 키는 코드에 넣지 않습니다. `ROOM_API_KEY` 환경변수나 저장소 밖 파일
(`/workspace/munpa_state/room_api_key`)에서 읽습니다.

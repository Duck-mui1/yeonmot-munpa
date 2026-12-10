# 핀볼(비정기 아이템 당첨 이벤트) — 서버 구조

2026-12-10 1단계(DB 스키마 + 서버 뽑기 + 운영진 권한) 적용. UI는 라이브 방식 결정 뒤에 붙인다.
마이그레이션: `supabase/mig-pinball-01-schema-2026-12-10.sql` / 되돌리기: 같은 이름 `.ROLLBACK.sql`

## 무엇을 하는 물건인가
운영진이 비정기적으로 여는 아이템 당첨 이벤트. 정기 미니게임이 아니고, 고정 주기도 없다.
문파원이 컨텐츠 참여로 모은 포인트로 상점 아이템을 사서 경품으로 나눈다.
라이브 시청과 다시보기가 필수 사양이다(당첨 과정 투명성).

## 테이블 (모두 `private` 스키마, RLS 켜짐, 직접 접근 불가)
| 테이블 | 역할 |
| --- | --- |
| `pinball_events` | 이벤트 한 건. 상태(draft/open/running/closed), 진행 방식(app/youtube/both), 라이브·다시보기 링크, 시드·시드 해시, 마지막 기록 순번 |
| `pinball_prizes` | 경품 목록. 뽑기 순서(position), 아이템 또는 포인트, 상태(pending/drawn/skipped), 당첨자, 지급 상태(none/pending/granted) |
| `pinball_entries` | 참가자. 상태(waiting/won/out), 쓴 무료 티켓 |
| `pinball_steps` | 뽑기 타임라인. seq 순서대로 쌓이는 기록(open/winner/skip/note/close) |
| `pinball_tickets` | 무료 티켓. (member_id, source, source_ref) 유니크라 같은 주·같은 사유로 두 번 지급되지 않는다 |
| `pinball_settings` | 지급 스위치. `payout_enabled=false` 로 두고, 켜는 일은 준형 님 최종 확인 뒤에 한다 |

## 함수 (모두 `public`, security definer, search_path 비움)
운영진(admin·officer)만:
- `pinball_event_create(token, title, live_mode, stream_url, replay_url, note)`
- `pinball_event_set_status(token, event_id, status, stream_url, replay_url)` — draft→open→running→closed 앞으로만
- `pinball_prize_add(token, event_id, item_id, label, point_value)`, `pinball_prize_remove(token, prize_id)`
- `pinball_entry_add(token, event_id, member_id, ticket_id)`, `pinball_entry_remove(token, event_id, member_id)`
- `pinball_draw_next(token, event_id)` — 한 번에 경품 하나

읽기:
- `pinball_state(token, event_id, since_seq)` — 회원용. 이벤트 정보 + seq 이후 타임라인 + 경품 목록. 초안은 운영진만.
- `pinball_event_list(token)` — 운영진 목록(진행 상황·지급 스위치 상태)

## 뽑기 방식
1. `pinball_draw_next` 는 이벤트 행과 뽑을 경품 행을 잠그고, `status='pending'` 인 가장 앞 경품만 집는다.
2. 뽑을 자리는 `md5(seed || ':' || seq)` 로 정한다. 같은 시드·같은 순번이면 결과가 같아서, 이벤트를 닫은 뒤 시드를 공개하면 누구나 다시 계산해 확인할 수 있다.
3. 당첨자는 아직 안 뽑힌 참가자를 `member_id` 순으로 늘어놓고 계산된 자리를 고른다.
4. 결과는 `pinball_steps` 에 순번과 함께 남고, 경품은 `drawn`, 참가자는 `won` 이 된다.
5. 남은 경품이 없으면 마지막 뽑기가 이벤트를 `closed` 로 닫고 `close` 단계를 남긴다. 이미 닫힌 이벤트에서는 다시 뽑을 수 없다.
6. 참가자가 없으면 경품을 `skipped` 로 넘기고 `skip` 단계를 남긴다.

## 라이브와 다시보기
둘 다 `pinball_state(token, event_id, since_seq)` 로 같은 `pinball_steps` 를 읽는다.
클라이언트는 마지막으로 본 seq 를 들고 있다가 그 다음부터 받으면 되므로 재접속하면 이어서 본다.
다시보기는 저장된 타임라인을 그대로 다시 읽는 것이라 재추첨·재지급 경로가 없다.

## 아직 안 한 것
- 지급(포인트·무료 티켓) 실행 함수: 4단계. 스위치가 꺼져 있고, 당첨 경품은 `payout_status='pending'` 으로만 남는다.
- 무료 티켓 자동 지급(4종 전부 참석): 4단계.
- 화면(운영진 진행 화면, 참가자 라이브·다시보기 화면): 라이브 방식 결정 뒤.

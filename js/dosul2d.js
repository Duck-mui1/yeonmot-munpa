/* ============================================================================
   v809 — 도술도감 상세창 「2D 허수아비 미리보기」 엔진
   · 시안 miniapps/dosul-2d-preview/assets/app.js 의 126종 2D 시전 엔진을 그대로 옮겼습니다
   · 연못 한지·수채화 톤, 1m 격자, 허수아비(단일 1마리 / 범위 3마리)
   · 실제 타격 범위(클라 그래프 AddTargetInCircle/Rect · 지대 표)를 점선으로 표시
   · 실제 VFX prefab 이름(그래프 CreateEffectObject)에서 뽑은 연출 형태로 2D 이펙트
   · 6돌(초월 6단계) 이면 범위·최대 대상 수·타수·계수 변화를 즉시 반영
   · 데이터: js/dosul2d-data.js (window.YM_DOSUL2D_DATA) · 캐릭터: ./img/hunt2d/char_hunter.webp
   · v982: V2.001(html.ui2 전용) 「시트 B안(시험)」 AI 스프라이트 토글 — img/sd_b/*.webp + action1/2.json · 시험 적용 2종(1030010·1120060), 나머지는 대체 동작
   · v983: 시트 B안 재생 속도를 실제 시전·타격 시각에 맞춤(lead·speed · ct 자동 배율 · 크로스페이드 화면 시간 유지) + 다타수 근접(a1) 도술은 타격 시점(tm)마다 펀치 피크로 빠릿하게 스냅
   · v984: 시트 B안 풀세트(펀치 a1 · 대시 강타 lunge · 점프 공격 jumpatk · 점프 시전 a2) — **도술 영상을 보낸 54종(+연계 2종=56)만** 시트 B안, 영상 없는 도술은 기존 도령 그대로(준형 님: "내가도술영상준것만")
   · v985: 허수아비는 캐릭터 위에 있으므로 캐릭터가 위쪽을 향해(뒷모습 back_idle·back_a1·back_a2) 대기·공격 — lunge→back_a1 · jumpatk→back_a2 대체(전용 뒷모습 lunge/jumpatk 시트 없음) · 허수아비가 옆·아래면 앞모습
   · v986: 뒷모습 전용 back_lunge(대시 강타 · 32f 1.333s · rest 0.4167s→peak 0.625s 스냅) · back_jumpatk(점프 공격 · 45f 1.875s · 착지 강타 impact 1.2917s 가 첫 타격 h0 에 오도록 clamp(1.292/h0, 0.75, 2.4) 배속) 추가 — 앞·뒤 7종씩 14모션(좌우 반전 포함 4방향) 전용 시트 완성
   · v987: 신규 6모션 — bow 활쏘기(앞 49f 2.042s · 뒤 41f 1.708s · rest 조준→peak 릴리즈 스냅 · 피크가 첫 타격 h0 에 오도록 ct 자동 배속) · blast 기공 발사(앞 47f 1.958s · 뒤 42f 1.750s · 발사 피크가 h0) · flurry 양손 연타(앞 80f 3.333s 루프 #26–#37 0.5s · 뒤 72f 3.000s 루프 #24–#41 0.75s — 타격 간격에 맞춰 루프 반복 후 마무리) · 매핑: 저격 11종→bow · 다타수 주먹 4종(1030010·1030050·1030070·1030080)→flurry · 원거리 시전형 공격 6종(1050070·1100020·1100040·1100051·1100060·1100070)→blast · 1080030 방패 충격파→a1 공격 모션 · 버프 4종(1010080·1080050·1080060·1100050)은 a2 유지
   · 다른 화면에서 부를 때는 window.YM_DOSUL2D.mount(root, { id, six }) / destroy()
   ========================================================================== */
(function () {
  'use strict';

  var DATA = window.YM_DOSUL2D_DATA;
  var ITEMS = DATA.items;
  var BY = {};
  ITEMS.forEach(function (x) { BY[x.id] = x; });
  var STYLE = {};
  DATA.styles.forEach(function (s) { STYLE[s.key] = s; });

  /* 색 — 계열 색 + 속성색(수채 톤) */
  var ELEM = {
    purple: '#7051B7', orange: '#D97157', gold: '#B29C4B', ink: '#2b2b33', green: '#439C43', hex: '#9C2430',
    dark: '#6e3a8c', fire: '#D9582B', ice: '#3E9CC6', lightning: '#C9A227', earth: '#8A6A3A', teal: '#23808C',
    blue: '#4A98CC', navy: '#264984', eclipse: '#38427e', heal: '#3E9C6A', wind: '#4F9A8C', ghost: '#8296b5',
    ghostfire: '#3f8f8a', control: '#78382E', steel: '#6f7885', pink: '#C9648C', jade: '#1f6356'
  };
  var INK = '#1e2436';

  /* ========================================================================
     도술별 실제 아이콘 시그니처 색감 — [주색 fxColor, 보조 하이라이트 fxColor2]
     (assets/icons.js 106종 아이콘에서 추출·정밀 매핑. 계열색이 아닌 도술 고유 색)
     ====================================================================== */
  var FX_PAL = {
    /* 절명 — 은청 단검 · 보라 암살 · 자주 마젠타 · 인디고 · 빙청 · 흑은 · 독녹 · 선혈 · 밤보라 · 청록 · 자주금 */
    1010010: ['#5f93e8', '#e8f2ff'], 1010011: ['#9a6cf0', '#e2d0ff'], 1010012: ['#d257d8', '#ffd0f5'],
    1010020: ['#5d7bf0', '#c9d6ff'], 1010030: ['#4fc3e6', '#d9f7ff'], 1010040: ['#8e97bd', '#e6ebf8'],
    1010050: ['#63c95a', '#d9ffbf'], 1010060: ['#e0415a', '#ffb3a6'], 1010080: ['#3d3f98', '#a5abf5'],
    1010081: ['#3fb8ae', '#c6fff2'], 1010070: ['#cc4f9e', '#ffd27a'],
    /* 연타 — 주황 · 진홍 · 황동 · 선홍 · 황금 · 백은 · 호박금 · 적황 */
    1030010: ['#f07a45', '#ffe0b8'], 1030020: ['#c93b35', '#ffb090'], 1030030: ['#e09a3a', '#ffe9b8'],
    1030031: ['#f2a84a', '#fff0c8'], 1030040: ['#e8452a', '#ffb878'], 1030050: ['#f2a13c', '#fff0b0'],
    1030060: ['#b8bfd0', '#ff8a6a'], 1030070: ['#f5b34a', '#ffe9a0'], 1030080: ['#ef4f2e', '#ffd34d'],
    /* 강타 — 주황강 · 금빛 · 황동 · 청은 · 금동 · 황토 · 금백 · 금황 · 보라금 */
    1040010: ['#e07a3a', '#ffd9a8'], 1040011: ['#eaa63a', '#ffeab0'], 1040012: ['#dba045', '#fff0b8'],
    1040013: ['#4f93d8', '#c6e4ff'], 1040020: ['#c98a45', '#ffe6b8'], 1040030: ['#cf8a35', '#ffdc98'],
    1040040: ['#d9b24a', '#fff5c4'], 1040050: ['#e0962e', '#ffedb0'], 1040060: ['#f0b53c', '#fff7cc'],
    1040070: ['#e8a04a', '#c9fff0'], 1040080: ['#a45ad8', '#ffe08a'],
    /* 척살 — 금흑 · 청동 · 금백 · 금+보라 · 금+청 */
    1110010: ['#c9982e', '#ffe9a0'], 1110020: ['#a8842a', '#f0d878'], 1110030: ['#d4b040', '#fff0b0'],
    1110040: ['#e0b53a', '#fff5c8'], 1110050: ['#e6c24a', '#b58cff'], 1110060: ['#e0b940', '#8fd0ff'],
    1110070: ['#f0c84a', '#fff3c0'],
    /* 저격 — 초록 · 청록 · 연두 · 라임 · 금노랑 */
    1020010: ['#4fb85a', '#d9ffb8'], 1020011: ['#3fbf9a', '#c9fff2'], 1020012: ['#7ec850', '#e6ffb0'],
    1020013: ['#9ad44a', '#f2ffc0'], 1020020: ['#3f9a4a', '#c6f2b8'], 1020030: ['#3fb87a', '#ccffe2'],
    1020040: ['#4fc06a', '#d4ffc6'], 1020050: ['#c9d63a', '#f8ffb8'], 1020060: ['#e0c63c', '#fff7b8'],
    1020070: ['#d4e04a', '#f8ffc8'], 1020080: ['#5fbf4a', '#d9ffb0'],
    /* 주술 — 주홍 · 선혈 · 진홍 · 적금 · 암홍 */
    1050010: ['#e06a2a', '#ffd98a'], 1050020: ['#e0473a', '#ffc4a8'], 1050030: ['#c42a2a', '#ff9f8f'],
    1050040: ['#d93b2e', '#ffd27a'], 1050050: ['#9c2430', '#e88f8f'], 1050070: ['#b03a22', '#ffcf70'],
    1050060: ['#d93434', '#ffb3a3'],
    /* 파멸 — 전격 · 화염 · 시안 · 대지 · 진보라 · 심연 */
    1070010: ['#4fc8e8', '#f0fcff'], 1070011: ['#f08a2a', '#ffe290'], 1070012: ['#4aa8f0', '#e2f8ff'],
    1070013: ['#5fc8ee', '#e8fbff'], 1070014: ['#f0682a', '#ffd288'], 1070020: ['#4fb0e8', '#e0f8ff'],
    1070030: ['#d49a35', '#ffe8a0'], 1070040: ['#3f8fe8', '#d8f2ff'], 1070041: ['#35b09a', '#baffea'],
    1070042: ['#7fb8e0', '#eaf8ff'], 1070050: ['#ff7a2a', '#ffd850'], 1070051: ['#9a3ae0', '#e2a4ff'],
    1070060: ['#4a66c4', '#b0ccff'],
    /* 강인 — 청백 · 청록 · 하늘 · 시안 · 금청 · 남청 */
    1080010: ['#5fa8d0', '#d8f4ff'], 1080020: ['#4fb0b8', '#ccfbff'], 1080030: ['#3f98e0', '#cceeff'],
    1080040: ['#4fb8d8', '#d2f8ff'], 1080050: ['#4f9fd8', '#ffe6a0'], 1080060: ['#5fa8d0', '#fff0b0'],
    1080080: ['#3f78c8', '#d2e6ff'],
    /* 기동 — 주황창 · 청 · 청록 · 선홍 · 청보라 · 쌍검 하늘빛·흰색(v834) · 월식 보라 · 청백 */
    1090010: ['#e8663a', '#ffd2a4'], 1090020: ['#3f98e8', '#cceaff'], 1090021: ['#3fb8a8', '#cafff2'],
    1090030: ['#6dc7ff', '#eaf7ff'], 1090031: ['#6dc7ff', '#eaf7ff'], 1090040: ['#6a5fe0', '#d2ceff'],
    1090050: ['#ff5a2a', '#ffd45a'], 1090060: ['#8f5fd8', '#e2c4ff'], 1090061: ['#6f5fd8', '#cbb4ff'],
    1090070: ['#4fc0f0', '#e2f8ff'], 1090071: ['#6fd0f8', '#ecffff'],
    /* 기만 — 보라마젠타 · 남청주황 · 자보라 · 마젠타 · 연보라 · 자주 · 선명한 자주+은빛 */
    1100010: ['#a35fe0', '#f2d4ff'], 1100020: ['#3f5fc8', '#ffb060'], 1100030: ['#8a4fe0', '#e2bcff'],
    1100040: ['#b04fd8', '#ffd4ff'], 1100050: ['#a86fe0', '#ffe4ff'], 1100051: ['#b04fc0', '#ffd4ea'],
    1100060: ['#c04fd8', '#e8f0ff'], 1100070: ['#6f4fd8', '#d4c6ff'],
    /* 헌신 — 연두금빛 · 하늘바람 · 연두 · 금빛 · 금주 · 금등불 */
    1120010: ['#8fe03a', '#ffe870'], 1120020: ['#8fc8e0', '#eaf8ff'], 1120030: ['#9ae03a', '#f2ffb8'],
    1120040: ['#e0b840', '#fff2b8'], 1120050: ['#e08a3a', '#ffe2a8'], 1120055: ['#e8d47a', '#ffffff'],
    1120060: ['#f0c85a', '#fff8d4'], 1120080: ['#ffcf6a', '#fff6d8'], 1120070: ['#e8a840', '#fff2c0'],
    /* 제압 — 주황적 · 빙청 · 선홍적 · 금황 · 청록 · 도깨비불 청백 · 대지금갈 · 빙백 · 청강 */
    1130010: ['#e8702a', '#ffd494'], 1130020: ['#5fb8e0', '#e0f8ff'], 1130030: ['#d0453a', '#ffb4a4'],
    1130040: ['#e8a63a', '#ffeab0'], 1130050: ['#3fc0b0', '#ccfff4'], 1130060: ['#4f8fe8', '#aef2ff'],
    1130070: ['#d9a13a', '#ffefb8'], 1130080: ['#6fb8e8', '#eafcff'], 1130090: ['#3f8fc8', '#c4e8ff'],
    1130091: ['#5fb0e0', '#daf6ff'],
    /* 기본·회피 */
    100000: ['#8f99a8', '#e8edf5'],
    100001: ['#9fb0c8', '#f0f6ff'], 100002: ['#9fb0c8', '#f0f6ff'], 100003: ['#9fb0c8', '#f0f6ff'],
    100004: ['#9fb0c8', '#f0f6ff'], 100005: ['#9fb0c8', '#f0f6ff'], 100006: ['#9fb0c8', '#f0f6ff'],
    1000000: ['#8f99a8', '#fff0d0'], 2000000: ['#8f99a8', '#d4eeff'], 3000000: ['#c9a84a', '#fff2b8'],
    4000000: ['#e08aa8', '#ffe2ee'], 5000000: ['#6fb85a', '#e2ffb8']
  };
  var ELEM_PAL = {
    purple: ['#7051B7', '#e2d4ff'], orange: ['#D97157', '#ffe0b8'], gold: ['#B29C4B', '#fff0b8'],
    ink: ['#3a3128', '#e8cf7a'], green: ['#439C43', '#d0ffb0'], hex: ['#9C2430', '#ff9a8a'],
    dark: ['#6e3a8c', '#e0b8ff'], fire: ['#D9582B', '#ffd27a'], ice: ['#3E9CC6', '#e0f8ff'],
    lightning: ['#3f8fe8', '#f2fbff'], earth: ['#8A6A3A', '#ffe0a0'], teal: ['#23808C', '#c8fbff'],
    blue: ['#4A98CC', '#d8f2ff'], navy: ['#264984', '#b8d8ff'], eclipse: ['#6a4fb8', '#d8c8ff'],
    heal: ['#5fbf3a', '#ffe870'], wind: ['#3fb3a8', '#d0fff5'], ghost: ['#8296b5', '#f0f6ff'],
    ghostfire: ['#3f8f8a', '#c0fff5'], control: ['#78382E', '#ffd0a0'], steel: ['#7d8798', '#e8edf5'],
    pink: ['#C9648C', '#ffe0ec'], jade: ['#1f6356', '#c8f0e0']
  };
  /* v834 — 쌍검 가르기(1090030)·연계 재돌진(1090031) 연출 타이밍(초, 각 시전 시작 기준) — 실제 인게임 영상 0.1초 프레임 시트 순서
     ① 쌍검 발도 0.00~0.08 ② 관통 돌진·하얀 잔상 0.08~0.18 ③ 직선 사선 검기 섬광·피격 섬광·푸른 실루엣 0.18~0.28
     ④ 도착 원형(반원) 베기 링 0.28~0.45 ⑤ 푸른 실루엣 자세 유지 0.45~0.78 ⑥ 흰색·주황빛 세로 해제 섬광 0.78~0.90 */
  var TWIN_T = { draw: 0.00, drawDur: 0.11, dash: 0.08, dashDur: 0.10, pass: 0.18, passDur: 0.30,
                 ring: 0.28, ringDur: 0.26, hold0: 0.18, hold1: 0.78, flash: 0.78, flashDur: 0.16, total: 0.92 };
  var SIL_CACHE2 = {};
  function charSil2(color) {
    var ch = effectChar();
    if (!ch || !ch.naturalWidth) { return null; }
    var ck = color + '|' + (ch === IMG.char ? 'h' : (ch === SD.backIdleImg ? 'sdb' : 'sd'));
    if (SIL_CACHE2[ck] === undefined) {
      try {
        var c = document.createElement('canvas'); c.width = ch.naturalWidth; c.height = ch.naturalHeight;
        var x = c.getContext('2d'); x.drawImage(ch, 0, 0);
        x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
        SIL_CACHE2[ck] = c;
      } catch (e) { SIL_CACHE2[ck] = null; }
    }
    return SIL_CACHE2[ck];
  }
  function skillPalette(it) {
    var p = FX_PAL[it.id];
    if (p) return p;
    return ELEM_PAL[it.elem] || [((STYLE[it.style] || {}).color || '#1f6356'), '#f0f0f0'];
  }

  /* 시전 패턴 수동 지정 — 이름·아이콘 성격에 맞춘 세부 연출 */
  var PAT_BY_ID = {
    1010012: 'cross',   // 약점 베기 — X자 교차 베기
    1010040: 'lunge',   // 기습 — 순간 돌진 찌르기
    1040011: 'single',  // 올려치기 — 단발
    1100060: 'flurry'   // 환상술 — 환상 난무
  };
  var PAT_LABEL = {
    single: '단발 강타·찌르기', double: '2연속 좌우 교차 궤적', triple: '3갈래 부채꼴 관통',
    flurry: '다각도 난무 참격 + 잔상', cross: 'X자 크로스 슬래시', spin: '360° 회전 참격 고리',
    lunge: '급습 순간돌진 찌르기', dash: '돌진 잔상 일격 + 착지 충격', cast: '시전 오라 집중',
    ink: '묵 붓 휘두르기', projectile: '원거리 투사체', chainlight: '연쇄 번개', chain: '사슬 결박',
    prison: '구속 감옥', skyfall: '하늘 낙하', meteor: '운석 낙하 폭발', burst: '지점 폭발',
    fire: '화염 분출', ground: '대지·창 솟기', wave: '검기 파동', ward: '지대 전개',
    aura: '자신 오라', roar: '함성', barrier: '공간 결계', blades: '회전 칼날', illusion: '환상 난무',
    lantern: '등불 전개'
  };
  function patternFor(it, hCount) {
    if (PAT_BY_ID[it.id]) return PAT_BY_ID[it.id];
    var F = it.form;
    if (F === 'dash') return 'dash';
    if (F === 'ink') return 'ink';
    if (F === 'melee' || F === 'venom') {
      if (it.sub === 'spin') return 'spin';
      if (hCount <= 0) return 'cast';
      if (hCount === 1) return 'single';
      if (hCount === 2) return 'double';
      if (hCount === 3) return 'triple';
      return 'flurry';
    }
    if (F === 'aura') return 'cast';
    return F;
  }

  /* ---------- 작은 유틸 ---------- */
  /* v874 — 공간 결계(1100051) 연출 기하 (실제 프리뷰 · 이면 53단계 영상 기준)
     · 캐릭터(0,0)는 원 왼쪽 아래 안쪽, 원 중심은 (+2.15, -2.45) — 캐릭터→중심 거리 3.26m (사거리 5.5 안)
     · 허수아비 3마리는 원 중앙에 모여 있고, 깃창은 원 중심에 꽂힙니다 · 판정 r=5m · 최대 6명
     · 타격 4회는 windup(시전 완료 0.62초) 순간 1타 → BARRIER.gap(0.75초) 간격 · 연출 수명 3.6초 */
  /* v886 — 공간 결계: 오즈 126종 타격 시점 표 = 0 / 0.8 / 1.6 / 2.4초 (0.75초 → 0.8초 교정) */
  var BARRIER = { id: 1100051, gap: 0.8, vis: 3.6, cx: 2.15, cy: 2.45, staffH: 4.3 };
  /* v881 — 1040070 돌풍 강격 6돌 후속타(17.88%×6 = hg6 마지막 6타): 1~4타 burst 뒤 HURRICANE.gap 간격으로 6타.
     · 간격 0.46초는 미확인 잠정값 (클라 .graph 미확보 · 준형 님 인게임 도감 6돌 미리보기 영상의 타격 섬광 4.00/4.47/4.93/5.40/5.87/6.30초에서 측정 · hunt2d.js HURRICANE 과 같은 값) */
  /* v886 — 돌풍 강격: 오즈 126종 타격 시점 표(원본 .graph)로 후속타 간격 0.45초 확정(영상 잠정값 0.46 교정) · 정확한 시각은 데이터 tm/tm6 */
  var HURRICANE = { id: 1040070, gap: 0.45, tail: 6 };
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 2); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeIn(t) { return t * t; }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  /* v3: 순간 다단히트 간격 — 0.04~0.08초로 매끄럽게 (지대/장판만 실제 틱 간격 유지) */
  function fastGap(h) {
    if (!h || h <= 1) return 0;
    if (h === 2) return 0.07;
    if (h === 3) return 0.06;
    if (h <= 5) return 0.055;
    if (h <= 7) return 0.05;
    if (h <= 10) return 0.048;
    return 0.045;
  }
  /* 도술 데이터의 타격 구성(hg / hg6) → 타수별 계수 배열 */
  function hitGroupPcts(it, six) {
    var hg = (six && it.has6 && it.hg6) ? it.hg6 : it.hg;
    if (!hg || !hg.length) return null;
    var out = [];
    hg.forEach(function (g) { for (var i = 0; i < g.n; i++) out.push(g.p); });
    return out;
  }
  var TAU = Math.PI * 2;
  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(h, a) { var c = hexToRgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mixHex(a, b, t) {
    var A = hexToRgb(a), B = hexToRgb(b);
    return 'rgb(' + Math.round(lerp(A[0], B[0], t)) + ',' + Math.round(lerp(A[1], B[1], t)) + ',' + Math.round(lerp(A[2], B[2], t)) + ')';
  }
  function fmt(n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function perf() { return performance.now() / 1000; }

  /* ---------- 상태 ---------- */
  var state = { id: ITEMS[0].id, six: false, filter: 'all', q: '', chain: true, pull: true };
  var cv, ctx, cssW = 0, cssH = 0, DPR = 1, cvWrap;
  var V = { s: 24, ox: 0, oy: 0 };
  var IMG = { char: null };
  var cast = null;
  var lastFrame = 0;
  /* v809 — 연못 상세창 내장용 핸들 */
  var hudEls = { hit: null, max: null, dmg: null };
  var railEl = null, hostEl = null, mounted = false, rafId = 0, running = false, onDone = null;
  var roObj = null, onWinResize = null, charLoading = false;

  /* ========================================================================
     v982 — V2.001(html.ui2 전용) 시트 B안 AI 영상 스프라이트 미리보기 (시험 2종)
     · 도술도감 상세창 「2D 허수아비 미리보기」 캐릭터를 AnimGen 영상 스프라이트(시트 B안)로 교체하는 토글
     · 에셋 img/sd_b/{idle,action1,action2}.webp + action1/2.json — 타일 245×320 (원본 392×512의 0.625배)
     · html.ui2 이고 토글이 「시트 B안(시험)」일 때만 그립니다. 일반 화면(html.ui2 OFF)은 기존 char_hunter.webp 그대로.
     · 토글 선택값은 localStorage 에 저장하지 않음(새로 열면 기본 「시트 B안(시험)」) — 시험 중인 2개 도술이 바로 보이게.
     ====================================================================== */
  var SD_DIR = './img/sd_b/';
  var SD_CHAR_RATIO = 447 / 512;    /* 대기 자세 캐릭터 세로 픽셀(447) / 타일 높이(512) — 기존 키 1.95m 에 맞추는 비율 */
  var SD_SCALE = 1.12;              /* 기존 도령 키 대비 살짝 크게 — 큰 지대 미리보기에서는 기존 도령과 같은 최소 키(42px) 기준에 곱합니다 */
  var SD_IDLE_ANCHOR = { x: 108.75, y: 309.375 };   /* idle·back_idle 타일(245×320)의 발바닥 anchor */
  /* v984 — 시트 B안 풀세트 앞모습 4종 동작 (img/sd_b/{action1,lunge,jumpatk,action2}.{webp,json})
     · a1 action1 (245×320 · 27f 1.125s) 펀치: #7(0.292s) 주먹 당김 → #14(0.583s) 최대 신장(#12~#16 = 0.500~0.667s)
     · lunge (270×360 · 26f 1.083s) 대시 강타: #55(0.25s) 웅크림 → #60~66(0.458~0.75s) 최대 신장(피크 0.50s)
     · jumpatk (270×360 · 32f 1.333s) 점프 공격: #7(0.29s) 웅크림 → 정점 #15~16 (0.625~0.667s) → #22 착지(0.792s)
     · a2 action2 (245×320 · 44f 1.833s) 점프 시전: 정점 #12~#16 = 0.500~0.667s (피크 0.583s)
     peak — 타격·정점이 보이는 순간(초) · rest — 다타수 스냅이 되돌아가는 준비 자세(초) · snap — tm 2타 이상이면 rest↔peak 왕복 스냅 */
  var SD_ACTIONS = {
    a1:      { key: 'a1',      label: '펀치',      file: 'action1', img: null, frames: null, meta: null, dur: 1.125,  enterBlend: 0.09, returnBlend: 0.12, peak: 0.583, rest: 0.292, snap: true },
    lunge:   { key: 'lunge',   label: '대시 강타', file: 'lunge',   img: null, frames: null, meta: null, dur: 1.0833, enterBlend: 0.09, returnBlend: 0.12, peak: 0.500, rest: 0.250, snap: true },
    jumpatk: { key: 'jumpatk', label: '점프 공격', file: 'jumpatk', img: null, frames: null, meta: null, dur: 1.3333, enterBlend: 0.09, returnBlend: 0.12, peak: 0.792, rest: 0.292, snap: false },
    a2:      { key: 'a2',      label: '점프 시전', file: 'action2', img: null, frames: null, meta: null, dur: 1.8333, enterBlend: 0.09, returnBlend: 0.12, peak: 0.583, rest: 0.292, snap: false },
    /* v987 — 신규 앞모습 3종 (타일 245×320 · anchor 108.75, 309.375)
       · bow   front_bow   49f 2.0417s: #18–#38(0.75–1.583s) 조준 유지 → #39(1.625s) 릴리즈(당기는 손이 떨어짐) → #43–#48 대기
               rest 0.75s(조준 시작) ↔ peak 1.625s(릴리즈) 스냅 — 다타수 사격은 타격마다 조준→릴리즈, 1타는 peak 가 h0
       · blast front_blast 47f 1.9583s: #0–#17(0–0.708s) 준비 → #18(0.75s) 두 손바닥 최대 신장 = 발사 피크 → #40–#46 회수
       · flurry front_flurry 80f 3.3333s: #0–#25 인트로 → 루프 #26–#37(1.0833s~ · 0.5s = 왼손 잽 #31 · 오른손 크로스 #37 두 펀치) → #38–#79 마무리 */
    bow:     { key: 'bow',     label: '활쏘기',    file: 'front_bow',    img: null, frames: null, meta: null, dur: 2.0417, enterBlend: 0.09, returnBlend: 0.12, peak: 1.625,  rest: 0.75,   snap: true },
    blast:   { key: 'blast',   label: '기공 발사', file: 'front_blast',  img: null, frames: null, meta: null, dur: 1.9583, enterBlend: 0.09, returnBlend: 0.12, peak: 0.75,   rest: 0.5,    snap: false },
    flurry:  { key: 'flurry',  label: '양손 연타', file: 'front_flurry', img: null, frames: null, meta: null, dur: 3.3333, enterBlend: 0.09, returnBlend: 0.12, peak: 1.2917, rest: 1.0833, snap: false,
               loopSeg: { t0: 1.0833, t1: 1.5833, cycle: 0.5, firstPunch: 1.2917, punches: 2 } }
  };
  /* v985 — 시트 B안 뒷모습(back view) 동작 — 허수아비가 캐릭터보다 위(화면 위 · 월드 y<0)에 있으므로
     캐릭터가 위쪽 허수아비를 바라보며(등을 보이며) 대기·공격합니다(준형 님: "허수아비가 위에 있잖아" → "그러면 위를 보고 공격을 해야할거같아")
     · back_idle (245×320 · anchor 108.75, 309.375) 대기
     · back_a1 (245×320 · 26f 1.0833s) 후방 펀치: #7(0.292s) 주먹 당김 → #10~#18(0.417~0.750s) 오른쪽 위로 최대 신장(피크 0.583s)
     · back_a2 (245×340 · 35f 1.4583s · anchor y 329.375) 후방 점프 시전: #13~#18(0.542~0.750s) 점프 정점(피크 0.646s) → #23~#25(0.958~1.042s) 착지
     · v986 — 뒷모습 전용 back_lunge(대시 강타 · 270×360 · 32f 1.3333s · anchor 108.75, 349.375) · back_jumpatk(점프 공격 · 45f 1.875s · 같은 타일)
       · back_lunge: #7~#16(0.042~0.417s) 몸을 틀며 손 당김(rest 0.4167s = idx 10 최대 웅크림) → #17~#20 발사 → #21~#32(0.625~1.083s) 손바닥 유지(peak 0.625s = idx 15 완전 신장 시작 · 최대 신장 #31 1.0417s) → #33~#37 회수 · 타격 스냅 rest↔peak
       · back_jumpatk: #53~#63 웅크림 → 정점 #73~#76(0.875~1.000s · peak 0.9375s) → 착지 #80 → 착지 강타 #83(impact 1.2917s) → 기립 · 첫 타격 h0 에 impact 가 오도록 배속 */
  var SD_ACTIONS_BACK = {
    a1:      { key: 'ba1', label: '후방 펀치',      file: 'back_a1', img: null, frames: null, meta: null, dur: 1.0833, enterBlend: 0.09, returnBlend: 0.12, peak: 0.583, rest: 0.292, snap: true },
    lunge:   { key: 'blunge', label: '후방 대시 강타', file: 'back_lunge', img: null, frames: null, meta: null, dur: 1.3333, enterBlend: 0.09, returnBlend: 0.12, peak: 0.625, rest: 0.4167, snap: true },
    a2:      { key: 'ba2', label: '후방 점프 시전', file: 'back_a2', img: null, frames: null, meta: null, dur: 1.4583, enterBlend: 0.09, returnBlend: 0.12, peak: 0.646, rest: 0.292, snap: false },
    jumpatk: { key: 'bjumpatk', label: '후방 점프 공격', file: 'back_jumpatk', img: null, frames: null, meta: null, dur: 1.875, enterBlend: 0.09, returnBlend: 0.12, peak: 0.9375, rest: 0.4167, snap: false, impact: 1.2917 },
    /* v987 — 신규 뒷모습 3종 (타일 245×320 · anchor 108.75, 309.375)
       · bow   back_bow   41f 1.7083s: #12–#25(0.5–1.042s) 조준 유지 → #26–#32(1.083–1.333s) 놓기·최대 신장(피크 #32 = 1.3333s) → #33–#40 대기
       · blast back_blast 42f 1.75s: #0–#15(0–0.625s) 준비 → #16(0.6667s) 기공 발사 자세 시작 → #32–#41 회수
       · flurry back_flurry 72f 3.0s: #0–#23 인트로 → 루프 #24–#41(1.0s~ · 0.75s = 오른손 크로스 #25 · 왼손 잽 #33 두 펀치) → #42–#71 마무리 */
    bow:     { key: 'bbow',    label: '후방 활쏘기',    file: 'back_bow',    img: null, frames: null, meta: null, dur: 1.7083, enterBlend: 0.09, returnBlend: 0.12, peak: 1.3333, rest: 0.5,   snap: true },
    blast:   { key: 'bblast',  label: '후방 기공 발사', file: 'back_blast',  img: null, frames: null, meta: null, dur: 1.75,   enterBlend: 0.09, returnBlend: 0.12, peak: 0.6667, rest: 0.5,   snap: false },
    flurry:  { key: 'bflurry', label: '후방 양손 연타', file: 'back_flurry', img: null, frames: null, meta: null, dur: 3.0,    enterBlend: 0.09, returnBlend: 0.12, peak: 1.0417, rest: 1.0,   snap: false,
               loopSeg: { t0: 1.0, t1: 1.75, cycle: 0.75, firstPunch: 1.0417, punches: 2 } }
  };
  /* v984 — 시트 B안을 적용하는 도술 = 준형 님이 도술 영상을 보내 준 54종(+연계 2종 = 56개 항목)만
     (downloads/오둥이/도술영상/2026-12-25~27 64개 영상 ↔ mini-apps/dosul-sim-preview/index.html 영상 64개 ↔ dosul2d-data 도술 이름 54종 교차 확인)
     · 영상이 없는 도술(72종)은 이 표에 없으므로, 시트 B안 토글이 켜져 있어도 기존 도령(char_hunter.webp)으로 그립니다 — 가짜 동작을 적용하지 않습니다.
     · act 유형: a1 펀치(연타·주먹·근접 타격) · lunge 대시 강타(찌르기·베기·대검 강타·돌진) · jumpatk 점프 공격(도약·내려찍기·낙하) · a2 점프 시전(원거리·지대·버프·시전)
     · lead·speed 를 적지 않으면 v983 자동 배율: speed = clamp(act.dur / max(ct, 0.25), 1.2, 2.4) · lead = clamp(act.peak - 첫 타격(hit0)×speed, 0, act.peak)
     · 영상에 함께 담긴 연계 동작 2종(1010081 급습=은신 연계 · 1030031 추가타=묵직한 주먹 연계)도 같은 영상 안의 동작이라 함께 넣었습니다 → SD_VIDEO_COUNT 56(영상 54 + 연계 2).
     · v982·v983 에서 시험 적용했던 1120060 용맹의 기운은 보낸 영상이 없어 뺐습니다(영상 있는 54종에 포함되지 않음). */
  var SD_MAP = {
    1010010: { act: 'lunge' },   /* 찌르기 — 단검 2연타 찌르기 */
    1010011: { act: 'lunge' },   /* 연속 찌르기 — 단검 2연타 찌르기 */
    1010012: { act: 'lunge' },   /* 약점 베기 — 3연속 베기 */
    1010020: { act: 'lunge' },   /* 삼단 찌르기 — 3연타 찌르기 */
    1010030: { act: 'jumpatk' },   /* 내려찍기 — 검기 모으고 도약 → 내려찍기 */
    1010040: { act: 'lunge' },   /* 기습 — 순간이동 일격 찌르기 */
    1010050: { act: 'a1' },   /* 환영 참격 — 7연타 근접 베기 */
    1010060: { act: 'lunge' },   /* 심장 절단 — 돌진 3연타 베기 */
    1010070: { act: 'jumpatk' },   /* 암습 — 변신·도약 → 4연타 내려찍기 */
    1010080: { act: 'a2' },   /* 은신 — 투명 버프(시전) */
    1010081: { act: 'lunge' },   /* 급습 (은신 연계) — 은신 영상의 「순간이동 후방 베기」 */
    /* v987 — 저격 11종 → bow(활쏘기): 조준 유지 → 릴리즈가 첫 타격(투사체 발사) 시점에 오도록 자동 배속 */
    1020010: { act: 'bow' },   /* 사격 */
    1020011: { act: 'bow' },   /* 이중 사격 */
    1020012: { act: 'bow' },   /* 반동 사격 */
    1020013: { act: 'bow' },   /* 밀쳐내는 화살 */
    1020020: { act: 'bow' },   /* 쇠뇌 사격 */
    1020030: { act: 'bow' },   /* 집중 사격 */
    1020040: { act: 'bow' },   /* 쐐기 화살 */
    1020050: { act: 'bow' },   /* 일점 저격 */
    1020060: { act: 'bow' },   /* 폭발하는 화살 */
    1020070: { act: 'bow' },   /* 꿰뚫는 저격 */
    1020080: { act: 'bow' },   /* 정조준 */
    /* v987 — 연타 계열 다타수(3타 이상) 주먹/맨손 4종 → flurry(양손 연타). 편곤 계열(1030020·1030040·1030060)과 2타(1030030·1030031)는 a1 유지 */
    1030010: { act: 'flurry' },   /* 주먹 지르기 — 4연타 주먹 */
    1030020: { act: 'a1' },   /* 휘둘러 내려치기 — 편곤 3연타 휘두르기 */
    1030030: { act: 'a1' },   /* 묵직한 주먹 — 돌진 주먹 2연타 */
    1030031: { act: 'a1' },   /* 추가타 (묵직한 주먹 연계) — 묵직한 주먹 영상의 주먹 2연타 */
    1030040: { act: 'a1' },   /* 연쇄 타격 — 편곤 5연타 */
    1030050: { act: 'flurry' },   /* 집중 연타 — 6연타 주먹 */
    1030060: { act: 'a1' },   /* 회전 난격 — 편곤 회전 7연타 */
    1030070: { act: 'flurry' },   /* 난타 — 14연타 주먹 */
    1030080: { act: 'flurry' },   /* 폭주 — 10연타 주먹 + 최후 강타 */
    1040050: { act: 'lunge' },   /* 대검 강타 — 회전 기 모으기 → 전방 강타 */
    1040080: { act: 'jumpatk' },   /* 천벌 — 하늘로 도약 → 내리꽂기 */
    1050070: { act: 'blast' },   /* 황천의 부름 — 원거리 지대 장판 시전 */
    1080010: { act: 'a1' },   /* 방패 치기 — 근접 타격 */
    1080020: { act: 'lunge' },   /* 방패 밀기 — 방패 돌진 */
    1080030: { act: 'a1' },   /* 방패 충격파 — v987 a2(점프 시전)→a1 공격 모션(제자리에서 방패 충격 방출) */
    1080040: { act: 'jumpatk' },   /* 방패 내려찍기 — 지면에 내리꽂기 */
    1080050: { act: 'a2' },   /* 강인한 의지 — 기운 방출 */
    1080060: { act: 'a2' },   /* 전투의 함성 — 함성 시전 */
    1080080: { act: 'jumpatk' },   /* 방패 낙하 — 하늘에서 방패 낙하 */
    1100010: { act: 'lunge' },   /* 슬쩍 베기 — 베기 */
    /* v987 — 원거리 기공/시전형 공격 5종 + 자기 주변 지속 공격(궁극기) 1종 → blast(기공 발사). 버프 4종(1010080·1080050·1080060·1100050)은 a2 유지 */
    1100020: { act: 'blast' },   /* 어지럼 유발 — 환영 단검 회오리 */
    1100030: { act: 'a1' },   /* 광기의 칼놀림 — 3연타 난도질 */
    1100040: { act: 'blast' },   /* 솟아오르는 창 — 지대 창 */
    1100050: { act: 'a2' },   /* 간파의 눈 — 버프 */
    1100051: { act: 'blast' },   /* 공간 결계 — 깃창 강림 시전 */
    1100060: { act: 'blast' },   /* 환상술 — 환영 단검 7연타 시전 */
    1100070: { act: 'blast' },   /* 회전하는 칼날 — 14회 회전 칼날 */
    1110010: { act: 'lunge' },   /* 먹 베기 — 베기 */
    1110020: { act: 'lunge' },   /* 삼묵법 — 세 획 베기 4연타 */
    1110030: { act: 'lunge' },   /* 무수불축 — 연속 발도 6연타 */
    1110040: { act: 'lunge' },   /* 필력종횡 — 가로·세로 먹선 2타 */
    1110050: { act: 'lunge' },   /* 묵영점정 — 연속 발도 6회 + 먹 그림자 */
    1110060: { act: 'jumpatk' },   /* 용사비등 — 치솟는 회전 참격 */
    1110070: { act: 'lunge' },   /* 일필휘지 — 발도 + 먹 그림자 */
  };
  var SD_VIDEO_COUNT = Object.keys(SD_MAP).length;
  /* v983 — 다타수 도술 스냅 재생(a1·lunge): 타격 시점(tm/tm6)마다 피크로 빠릿하게 치고 준비 자세로 되돌아가는 왕복
     안전장치 — minGap 보다 가까운 타격은 하나로 합침 · maxHits 상한 · maxSpan 보다 길게 벌어지면 스냅 대신 1회 재생 */
  var SD_SNAP = {
    pre: 0.11,      /* 타격 전 준비(되감기) 시간 — 화면 초 */
    post: 0.15,     /* 마지막 타격 뒤 대기로 돌아오는 시간 — 화면 초 */
    minGap: 0.03,   /* 이보다 가까운 타격은 한 번으로 합침 */
    maxHits: 16,    /* 스냅 타수 상한 */
    maxLoopHits: 20, /* v987 — 양손 연타(flurry) 루프 타수 상한(6돌 난타 17타 포함) */
    maxSpan: 2.6,   /* 첫~마지막 타격 간격 상한(초) */
    lungeM: 0.10    /* 피크 순간 대상 쪽으로 살짝 내미는 거리(m) */
  };
  /* v985 — ready = 뒷모습(기본) 세트 로드 완료 · frontReady = 앞모습 세트(특수 방향일 때만) 로드 완료
     idleImg = 앞모습 idle.webp · backIdleImg = 뒷모습 back_idle.webp */
  var SD = { on: true, ready: false, loading: false, fail: false, idleImg: null, backIdleImg: null, rootEl: null,
             frontReady: false, frontLoading: false, frontFail: false };
  var sdLastDraw = '';   /* v984 — 검증용: 마지막 drawCaster 가 캐릭터를 그린 방식 'sd'(시트 B안) | 'legacy'(기존 도령) */

  function sdUi2() {
    return !!(typeof document !== 'undefined' && document.documentElement && document.documentElement.classList.contains('ui2'));
  }
  function sdActive() { return !!(SD.on && sdUi2() && SD.ready); }
  /* v988 — html.ui2 전용: 미니앱 「도술 연출 시뮬레이터」 56종 전용 이펙트(js/dosul-vfx-preview.js).
     · SD_MAP 56종과 같은 도술 id 만 → 캐릭터 모션·속도·타수 스냅(tm)은 이 파일 그대로 두고 이펙트만 교체
     · html.ui2 OFF 이거나 모듈이 없으면 null → 예전 공용 도형 그대로(일반 문파원 화면 무변경) */
  function vfxMod() {
    if (!sdUi2() || typeof window === 'undefined') { return null; }
    var m = window.YM_DOSUL_VFX;
    return (m && m.ok && m.has) ? m : null;
  }
  function vfxOn(plan) {
    var m = vfxMod();
    return !!(m && plan && plan.it && m.has(plan.it.id));
  }
  var vfxLast = null;
  function vfxCall(m, layer, seg, es, e, si, nextT0, T) {
    var r = m.draw({ layer: layer, ctx: ctx, seg: seg, es: es, e: e, si: si, nextT0: nextT0, T: T, V: V,
      cssW: cssW, cssH: cssH, dpr: DPR, hs: (SD.on && SD.ready) ? SD_SCALE : 1 });
    var rec = { id: seg.plan.it.id, six: !!seg.plan.six, layer: layer, es: Math.round(es * 1000) / 1000, e: Math.round(e * 1000) / 1000,
      drawn: !!r, a: r ? Math.round(r.a * 1000) / 1000 : null, hit: !!(r && r.hit), tab: r ? r.tab : null, tier: r && r.tier != null ? r.tier : null,
      ks: r ? Math.round(r.ks * 1000) / 1000 : null, knock: (r && r.knock) ? r.knock : null };
    if (layer === 'back' || !vfxLast || vfxLast.id !== rec.id || !!r) { vfxLast = rec; }
    return r;
  }
  /* v985 — 캐릭터가 바라보는 방향: 허수아비(첫 대상)가 캐릭터보다 위(월드 y<0 · 화면 위)면 뒷모습('back'), 옆·아래면 앞모습('front')
     · 도술도감 허수아비는 모든 도술에서 캐릭터 위(y<0)에 서므로 기본은 뒷모습입니다 · p(plan)가 없으면 도술 id 로 범위를 계산합니다 */
  function sdViewFor(p, id) {
    var plan = (p && p.scares && p.scares.length) ? p : null;
    var it = plan ? plan.it : (id != null ? BY[id] : ((cast && cast.plan && cast.plan.it) || BY[state.id]));
    var sc = plan ? plan.scares : null;
    if (!sc && it) { try { sc = scaresFor(it, geomFor(it, !!(state.six && it.has6))); } catch (e) { sc = null; } }
    var tg = (sc && sc.length) ? sc[0] : null;
    return (tg && tg.y < -0.15) ? 'back' : 'front';
  }
  /* SD_MAP 의 동작 갈래(a1 · lunge · jumpatk · a2) → 방향별 실제 시트(행동) — v986 부터 뒷모습도 앞모습과 같은 4동작 전용 시트를 씁니다 */
  function sdActFor(mact, view) {
    if (view === 'back') { return SD_ACTIONS_BACK[mact] || null; }
    return SD_ACTIONS[mact] || null;
  }
  function sdIdleImgFor(view) { return view === 'back' ? SD.backIdleImg : SD.idleImg; }
  /* v984 — 영상 도술(SD_MAP 56개)만 시트 B안 동작을 돌려줍니다. 없으면 null → sdDrawChar 가 false → 기존 도령으로 그립니다
     v987 — p(계획: it·six·hCount)를 넘기면 flurry 는 타수 타임라인(tm/tm6)으로 루프 배속·진입 시점을 계산합니다 */
  function sdActionFor(it, hit0, view, p) {
    var m = it ? SD_MAP[it.id] : null;
    if (!m) { return null; }
    var act = sdActFor(m.act, view || 'front');
    if (!act) { return null; }
    var h0 = (hit0 == null ? act.peak : hit0);
    /* v987 — 황천의 부름처럼 mot.hit0 이 마지막 타격을 가리키는 도술은 계획의 첫 타격(p.hits[0].t)을 씁니다
       (기존 a1·lunge·jumpatk·a2 는 v986 그대로 — 새 동작 bow·blast·flurry 에만 적용) */
    if ((m.act === 'bow' || m.act === 'blast' || m.act === 'flurry') && p && p.hits && p.hits.length && p.hits[0].t < h0) { h0 = p.hits[0].t; }
    var speed, lead;
    if (m.act === 'flurry' && act.loopSeg) {
      /* v987 — 양손 연타(flurry): 루프 구간(앞 #26–#37 = 0.5s·2펀치 / 뒤 #24–#41 = 0.75s·2펀치)을 타격 간격에 맞춰 반복
         · speed = 루프 한 바퀴 / (평균 타격 간격 × 2펀치) → clamp(0.8, 4.5)배
         · lead: 루프 첫 펀치 피크(firstPunch)가 첫 타격 h0 에 오도록
         · 마지막 타격 + post(0.15s) 뒤 루프를 빠져나와 마무리 구간(loopSeg.t1 → dur)을 이어 재생 */
      var hits = sdHitTimes(p, { act: act });
      if (!hits) { hits = [h0]; }
      var n = hits.length, hf = hits[0], hl = hits[n - 1];
      var avgGap = n > 1 ? (hl - hf) / (n - 1) : 0.12;
      var sp = Math.round(clamp(act.loopSeg.cycle / Math.max(avgGap * act.loopSeg.punches, 0.02), 0.8, 4.5) * 100) / 100;
      var ld = Math.ceil(clamp(act.loopSeg.firstPunch - hf * sp, 0, act.loopSeg.firstPunch) * 1000) / 1000;   /* 0.001s 올림 — 첫 펀치 피크 프레임에 정확히 닿게 */
      var exitT = hl + SD_SNAP.post;
      var endT = exitT + (act.dur - act.loopSeg.t1) / sp;
      return { act: act, lead: ld, speed: sp, mapped: true,
               fl: { hits: hits, h0: hf, hn: hl, exitT: exitT, endT: endT } };
    }
    if (m.act === 'bow' || m.act === 'blast') {
      /* v987 — 활쏘기(bow)·기공 발사(blast): 피크(릴리즈·발사 자세)가 첫 타격 h0 에 오도록 ct 기준 자동 배속(1.2~2.4배)
         · h0 가 커서 ct 배속만으로는 피크가 h0 보다 빨리 지나가면 h0 에 맞춰 배속을 낮춥니다(lead 0 · 하한 1.2배) */
      var ctB = (it.ct != null && it.ct > 0) ? it.ct : 0.25;
      speed = Math.round(clamp(act.dur / Math.max(ctB, 0.25), 1.2, 2.4) * 100) / 100;
      if (speed * h0 > act.peak) { speed = Math.round(clamp(act.peak / Math.max(h0, 0.05), 1.2, 2.4) * 100) / 100; }
      lead = Math.ceil(clamp(act.peak - h0 * speed, 0, act.peak) * 1000) / 1000;   /* 0.001s 올림 — 피크 프레임에 정확히 닿게 */
      return { act: act, lead: lead, speed: speed, mapped: true };
    }
    if (m.act === 'jumpatk' && m.speed == null) {
      /* v984 — 점프 공격(jumpatk)은 '내려찍기 착지(0.792s)'가 첫 타격(h0)에 오도록 배율을 맞춥니다(앞모습 jumpatk)
         · v986 — 뒷모습은 전용 back_jumpatk 의 '착지 강타(impact 1.2917s)'가 첫 타격(h0)에 오도록 배속합니다: clamp(1.292 / h0, 0.75, 2.4)
           → 천벌·방패 낙하·용사비등(첫 타격 1.04s)은 1.24배속으로 착지 강타가 타격에 오고, 내려찍기·암습·방패 내려찍기는 2.08~2.4배속 */
      var syncT = (act.impact != null) ? act.impact : act.peak;
      var syncLo = (act.impact != null) ? 0.75 : 0.6;
      speed = Math.round(clamp(syncT / Math.max(h0, 0.15), syncLo, 2.4) * 100) / 100;
      /* v986 — 뒷모습 impact 정렬은 3자리 반올림으로 0.1ms 이르게 닿아 한 프레임 전(#30)이 보이지 않게 0.001s 단위 올림 */
      lead = (act.impact != null)
        ? Math.ceil(clamp(syncT - h0 * speed, 0, syncT) * 1000) / 1000
        : Math.round(clamp(syncT - h0 * speed, 0, syncT) * 1000) / 1000;
    } else if (m.speed != null) {
      speed = m.speed;
      lead = (m.lead != null) ? m.lead : Math.round(clamp(act.peak - h0 * speed, 0, act.peak) * 1000) / 1000;
    } else {
      /* v983 자동 배율: 시전 시간(ct) 안에 동작이 끝나도록 dur/ct (상한 2.4배 · 하한 1.2배 · ct 미확인·0 은 0.25초로 봄)
         피크(타격·정점)가 첫 타격(h0)에 오도록 lead = peak - h0×speed (0~peak 로 제한) */
      var ct = (it.ct != null && it.ct > 0) ? it.ct : 0.25;
      speed = Math.round(clamp(act.dur / Math.max(ct, 0.25), 1.2, 2.4) * 100) / 100;
      lead = (m.lead != null) ? m.lead : Math.round(clamp(act.peak - h0 * speed, 0, act.peak) * 1000) / 1000;
    }
    return { act: act, lead: lead, speed: speed, mapped: true };
  }
  function sdLoadImg(url) {
    return new Promise(function (res, rej) {
      var im = new Image();
      im.onload = function () { res(im); };
      im.onerror = function () { rej(new Error('sd img ' + url)); };
      im.src = url;
    });
  }
  function sdLoadJson(url) {
    return fetch(url, { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) { throw new Error('sd json ' + r.status); }
      return r.json();
    });
  }
  function sdApplyAct(act, img, j) {
    act.img = img; act.frames = (j && j.frames) || []; act.meta = (j && j.meta) || null;
    if (act.meta) {
      if (act.meta.duration_ms) { act.dur = act.meta.duration_ms / 1000; }
      if (act.meta.enter_blend_ms) { act.enterBlend = act.meta.enter_blend_ms / 1000; }
      if (act.meta.return_blend_ms) { act.returnBlend = act.meta.return_blend_ms / 1000; }
    }
  }
  /* v987 — 기본(뒷모습) 세트만 읽습니다: back_idle.webp + 7동작(back_a1·back_a2·back_lunge·back_jumpatk·back_bow·back_blast·back_flurry webp+json) = 15개 파일
     (html.ui2 에서 시트 B안을 볼 때만 호출 — OFF·기존 도령 모드는 요청 0 · sw.js precache 38개 · 앞모습 세트는 필요할 때만 sdLoadFront) */
  function sdLoad() {
    if (!sdUi2() || SD.ready || SD.loading || SD.fail) { return; }
    if (typeof fetch === 'undefined' || typeof Image === 'undefined') { SD.fail = true; return; }
    SD.loading = true;
    var keys = ['a1', 'a2', 'lunge', 'jumpatk', 'bow', 'blast', 'flurry'];   /* v987 — 신규 bow·blast·flurry 추가(뒷모습 15개 파일) */
    var jobs = [sdLoadImg(SD_DIR + 'back_idle.webp')];
    keys.forEach(function (k) {
      var file = SD_ACTIONS_BACK[k].file;
      jobs.push(sdLoadImg(SD_DIR + file + '.webp'));
      jobs.push(sdLoadJson(SD_DIR + file + '.json'));
    });
    Promise.all(jobs).then(function (res) {
      SD.backIdleImg = res[0];
      for (var i = 0; i < keys.length; i++) { sdApplyAct(SD_ACTIONS_BACK[keys[i]], res[1 + i * 2], res[2 + i * 2]); }
      SD.loading = false; SD.ready = true;
      if (mounted && cast) { replay(); }
    }, function () { SD.loading = false; SD.fail = true; });
  }
  /* v985 — 앞모습 세트는 허수아비가 옆·아래에 있는 특수 방향일 때만 읽습니다(평소 도술도감은 허수아비가 위쪽 → 요청 0) */
  function sdLoadFront() {
    if (!sdUi2() || SD.frontReady || SD.frontLoading || SD.frontFail || SD.fail) { return; }
    if (typeof fetch === 'undefined' || typeof Image === 'undefined') { SD.frontFail = true; return; }
    SD.frontLoading = true;
    var keys = ['a1', 'a2', 'lunge', 'jumpatk', 'bow', 'blast', 'flurry'];   /* v987 — 신규 3종 추가(앞모습 15개 파일) */
    var jobs = [sdLoadImg(SD_DIR + 'idle.webp')];
    keys.forEach(function (k) {
      jobs.push(sdLoadImg(SD_DIR + SD_ACTIONS[k].file + '.webp'));
      jobs.push(sdLoadJson(SD_DIR + SD_ACTIONS[k].file + '.json'));
    });
    Promise.all(jobs).then(function (res) {
      SD.idleImg = res[0];
      for (var i = 0; i < keys.length; i++) { sdApplyAct(SD_ACTIONS[keys[i]], res[1 + i * 2], res[2 + i * 2]); }
      SD.frontLoading = false; SD.frontReady = true;
      if (mounted && cast) { replay(); }
    }, function () { SD.frontLoading = false; SD.frontFail = true; });
  }
  function sdFrameAt(act, tSec) {
    var fr = act && act.frames;
    if (!fr || !fr.length) { return null; }
    var ms = tSec * 1000, lo = 0, hi = fr.length - 1;
    if (ms <= fr[0].t_ms) { return fr[0]; }
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (fr[mid].t_ms <= ms) { lo = mid; } else { hi = mid - 1; }
    }
    return fr[lo];
  }
  /* 발바닥 anchor(타일 픽셀) 을 원점(X,Y)에 맞춰 타일 한 장을 그리는 박스 — 화면 px
     기존 도령과 같은 최소 키(H = max(42, 1.95×k))을 쓰고, 그 키의 SD_SCALE(1.12)배로 그립니다 */
  function sdPxs() {
    var k = V.s;
    var H0 = Math.max(42, 1.95 * k);
    var tileH = H0 * SD_SCALE / SD_CHAR_RATIO;   /* 320px 기본 타일(392×512)이 차지하는 화면 높이 */
    return tileH / 320;
  }
  function sdTileBox(act) {
    var pxs = sdPxs();
    /* v984 — 동작마다 타일 크기·anchor 가 다릅니다(lunge·jumpatk 270×360 anchor y 349.375) — JSON meta.anchor 를 그대로 씁니다
       v985 — back_a2 는 점프 정점이 박스 위로 나와 타일이 245×340 (anchor y 329.375) — 첫 프레임 크기를 그대로 씁니다 */
    var a = (act && act.meta && act.meta.anchor) ? act.meta.anchor : SD_IDLE_ANCHOR;
    var f0 = (act && act.frames && act.frames[0]) || null;
    return { pxs: pxs, dx: -a.x * pxs, dy: -a.y * pxs, tw: ((f0 && f0.w) || 245) * pxs, th: ((f0 && f0.h) || 320) * pxs };
  }
  function sdIdleBox() {
    var pxs = sdPxs();
    return { pxs: pxs, dx: -SD_IDLE_ANCHOR.x * pxs, dy: -SD_IDLE_ANCHOR.y * pxs, tw: 245 * pxs, th: 320 * pxs };
  }
  /* v987 — 타수 타임라인(초) — tm(돌파0) / 6돌은 tm6 · 스냅(a1·lunge·bow)과 양손 연타(flurry) 공용 */
  function sdHitTimes(p, pick) {
    if (!pick || !pick.act || !p || !p.it) { return null; }
    var it = p.it;
    var tm = (p.six && it.tm6 && it.tm6.length >= 2) ? it.tm6 : it.tm;
    if (!tm || tm.length < 2) { return null; }
    /* 타격 수가 미리보기 타수(p.hCount)와 다르면(예: 6돌 1110050 tm6 7개 ↔ 2타) 타임라인이 어긋나므로 스냅을 쓰지 않습니다 */
    if (p.hCount != null && tm.length !== p.hCount) { return null; }
    var lim = pick.act.loopSeg ? SD_SNAP.maxLoopHits : SD_SNAP.maxHits;
    var out = [];
    for (var i = 0; i < tm.length; i++) {
      var t = tm[i] / 1000;
      if (out.length && t - out[out.length - 1] < SD_SNAP.minGap) { continue; }
      out.push(t);
      if (out.length >= lim) { break; }
    }
    if (out.length < 2 || (out[out.length - 1] - out[0]) > SD_SNAP.maxSpan) { return null; }
    return out;
  }
  /* v983 — 다타수 근접(a1 · lunge · bow) 도술의 스냅 타격 시각(초) */
  function sdSnapTimes(p, pick) {
    if (!pick || !pick.act || !pick.act.snap || !p || !p.it) { return null; }   /* v984 — 스냅 지정 동작만(a1·lunge·bow) */
    return sdHitTimes(p, pick);
  }
  /* v987 — 양손 연타(flurry) 루프 재생 자세: 인트로(0→loopSeg.t0) → 루프 구간 반복(exitT 까지) → 마무리(loopSeg.t1→dur) → 대기 크로스페이드 */
  function sdLoopPose(e, pick) {
    var act = pick.act, L = act.loopSeg, fl = pick.fl, dur = act.dur;
    if (e < 0 || e >= fl.endT) { return { act: act, tt: -1, f: null, aF: 1, snap: false, loop: true, u: 0, hit: -1, hits: fl.hits, idle: true }; }
    var tt;
    if (e < fl.exitT) {
      var raw = pick.lead + Math.max(0, e) * pick.speed;
      if (raw < L.t0) { tt = Math.max(0, raw); }
      else { tt = L.t0 + ((raw - L.t0) % L.cycle); }
    } else {
      tt = Math.min(dur - 0.001, L.t1 + (e - fl.exitT) * pick.speed);
    }
    var aIn = act.enterBlend > 0 ? clamp(e / act.enterBlend, 0, 1) : 1;
    var aOut = act.returnBlend > 0 ? clamp((fl.endT - e) / act.returnBlend, 0, 1) : 1;
    return { act: act, tt: tt, f: sdFrameAt(act, tt), aF: Math.min(aIn, aOut), snap: false, loop: true, u: 0, hit: -1, hits: fl.hits, idle: false };
  }
  /* v983 — 지금(e) 그려야 할 스프라이트 자세
     · 다타수 스냅(hits 있음): 각 타격 시점(h)마다 u=1(피크) 이 되고 타격 사이에는 준비 자세(u=0)로 되돌아가는 삼각 왕복 — u 로 restT~peakT 프레임을 오갑니다
     · 그 외: tt = lead + e×speed 타임라인 · 복귀 크로스페이드는 화면 시간(returnBlend) 기준으로 유지 */
  function sdPoseAt(p, e, pick) {
    var act = pick.act;
    var dur = act.dur;
    if (pick.fl) { return sdLoopPose(e, pick); }   /* v987 — 양손 연타(flurry) 루프 */
    var hits = sdSnapTimes(p, pick);
    if (hits) {
      var h0 = hits[0], hn = hits[hits.length - 1];
      var startT = h0 - SD_SNAP.pre, endT = hn + SD_SNAP.post;
      if (e < startT || e >= endT) { return { act: act, tt: -1, f: null, aF: 1, snap: true, u: 0, hit: -1, hits: hits, idle: true }; }
      var u = 0, near = 0;
      for (var i = 0; i < hits.length; i++) {
        var h = hits[i];
        var bf = (i === 0) ? SD_SNAP.pre : Math.max(SD_SNAP.minGap, Math.min(SD_SNAP.pre, h - hits[i - 1]));
        var af = (i === hits.length - 1) ? SD_SNAP.post : Math.max(SD_SNAP.minGap, Math.min(SD_SNAP.post, hits[i + 1] - h));
        var d = e - h;
        var ui = d < 0 ? (1 + d / bf) : (1 - d / af);
        if (ui > u) { u = ui; near = i; }
      }
      u = clamp(u, 0, 1);
      var ttS = act.rest + u * (act.peak - act.rest);   /* v984 — 동작별 준비 자세·피크 시각(a1 0.292/0.583 · lunge 0.25/0.50) */
      var aIn = act.enterBlend > 0 ? clamp((e - Math.max(0, startT)) / act.enterBlend, 0, 1) : 1;
      var aOut = act.returnBlend > 0 ? clamp((endT - e) / act.returnBlend, 0, 1) : 1;
      return { act: act, tt: ttS, f: sdFrameAt(act, ttS), aF: Math.min(aIn, aOut), snap: true, u: u, hit: near, hits: hits, idle: false };
    }
    var tt = pick.lead + Math.max(0, e) * pick.speed;
    if (e < 0 || tt <= 0 || tt >= dur) { return { act: act, tt: tt, f: null, aF: 1, snap: false, u: 0, hit: -1, hits: null, idle: true }; }
    var aIn2 = act.enterBlend > 0 ? clamp(e / act.enterBlend, 0, 1) : 1;
    var rb = act.returnBlend * pick.speed;   /* v983 — 화면 기준 0.12초 크로스페이드: speed 배율만큼 애니메이션 구간을 넓힘 */
    var aOut2 = rb > 0 ? clamp((dur - tt) / rb, 0, 1) : 1;
    return { act: act, tt: tt, f: sdFrameAt(act, tt), aF: Math.min(aIn2, aOut2), snap: false, u: 0, hit: -1, hits: null, idle: false };
  }
  function sdDrawChar(p, e) {
    var view = sdViewFor(p);
    var pick = sdActionFor(p.it, p.mot ? p.mot.hit0 : null, view, p);
    if (!pick) { return false; }   /* v984 — 영상이 없는 도술은 시트 B안을 쓰지 않고 기존 도령으로 그립니다 */
    var act = pick.act;
    if (view === 'front' && !SD.frontReady) { sdLoadFront(); return false; }   /* v985 — 앞모습은 필요할 때만 로드 */
    var idleImg = sdIdleImgFor(view);
    if (!act || !act.img || !act.frames || !act.frames.length || !idleImg || !idleImg.naturalWidth) { return false; }
    var box = sdTileBox(act), ibox = sdIdleBox();
    function drawIdle(a) {
      if (a <= 0.002) { return; }
      var ga = ctx.globalAlpha; ctx.globalAlpha = ga * a;
      ctx.drawImage(idleImg, 0, 0, idleImg.naturalWidth, idleImg.naturalHeight, ibox.dx, ibox.dy, ibox.tw, ibox.th);
      ctx.globalAlpha = ga;
    }
    function drawFrame(f, a, dx, dy) {
      if (!f || a <= 0.002) { return; }
      var ga = ctx.globalAlpha; ctx.globalAlpha = ga * a;
      ctx.drawImage(act.img, f.x, f.y, f.w, f.h, box.dx + (dx || 0), box.dy + (dy || 0), f.w * box.pxs, f.h * box.pxs);
      ctx.globalAlpha = ga;
    }
    var pose = sdPoseAt(p, Math.max(0, e), pick);
    if (pose.idle || !pose.f) { drawIdle(1); return true; }
    var aF = pose.aF;
    if (aF < 1) { drawIdle(1 - aF); }
    var ldx = 0, ldy = 0;
    if (pose.snap && pose.u > 0) {
      /* v985 — 대상 방향으로 살짝 내미는 연출: 허수아비가 위(뒷모습)면 위로, 옆이면 좌우로 (v984 는 dirx 만 썼습니다) */
      var mm = p.mot || {};
      ldx = (mm.dirx || 0) * SD_SNAP.lungeM * V.s * pose.u;
      ldy = (mm.diry || 0) * SD_SNAP.lungeM * V.s * pose.u;
    }
    drawFrame(pose.f, aF, ldx, ldy);
    return true;
  }
  /* 시험 모드 안내 줄(토글 칩 상태·적용 도술 안내)을 현재 상태에 맞춥니다 */
  function sdSyncBar(root) {
    var r = root || SD.rootEl; if (!r) { return; }
    var ui2 = sdUi2();
    if (!ui2) { return; }
    SD.rootEl = r;
    r.classList.toggle('is-sdb', !!(SD.on && SD.ready));
    var btns = r.querySelectorAll('[data-dsd2d-sdmode]');
    for (var i = 0; i < btns.length; i++) {
      var on = (btns[i].getAttribute('data-dsd2d-sdmode') === 'sd') === !!SD.on;
      btns[i].classList.toggle('is-on', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    var note = r.querySelector('[data-dsd2d-sdnote]');
    if (!note) { return; }
    var id = Number(r.getAttribute('data-dsd2d-skill') || state.id);
    var it = BY[id];
    if (!SD.on) {
      note.textContent = '기존 도령 스프라이트로 재생 · 시트 B안은 도술 영상이 있는 ' + SD_VIDEO_COUNT + '종에만 적용';
    } else if (it && SD_MAP[id]) {
      /* v986 — 방향에 맞는 동작 이름(뒷모습: 후방 펀치 · 후방 대시 강타 · 후방 점프 공격 · 후방 점프 시전 / 앞모습: 펀치 · 대시 강타 · 점프 공격 · 점프 시전) */
      var vw = sdViewFor(null, id), mact = sdActFor(SD_MAP[id].act, vw);
      note.textContent = '시트 B안 적용 · ' + it.name + ' (' + (vw === 'back' ? '뒷모습 · ' : '') + (mact ? mact.label : '') + ' 동작 · 영상 도술 ' + SD_VIDEO_COUNT + '종)';
    } else {
      note.textContent = '영상이 없는 도술 · 시트 B안 미적용 (기존 도령으로 표시 · 영상 도술 ' + SD_VIDEO_COUNT + '종만 적용)';
    }
  }
  /* v984 — 지금 미리보기 중인 도술이 '영상 도술'(시트 B안 적용)일 때만 시트 B안 그림을 씁니다 */
  function sdCurMapped() {
    var it = (cast && cast.plan && cast.plan.it) ? cast.plan.it : BY[state.id];
    return !!(it && SD_MAP[it.id]);
  }
  /* 잔상·분신·실루엣용 캐릭터 그림 — 시트 B안 모드(영상 도술)면 그 방향의 대기 프레임(뒷모습 back_idle.webp · 앞모습 idle.webp) 사용 */
  function effectChar() {
    if (!(SD.on && sdUi2() && SD.ready && sdCurMapped())) { return IMG.char; }
    var img = sdIdleImgFor(sdViewFor(cast && cast.plan));
    return (img && img.naturalWidth) ? img : IMG.char;
  }
  function effectCharRatio() { var c = effectChar(); return c ? (c.naturalWidth / c.naturalHeight) : 0.62; }
  function effectCharH(k) { return Math.max(42, (SD.on && sdUi2() && SD.ready && sdCurMapped()) ? (1.95 * SD_SCALE / SD_CHAR_RATIO) * k : 1.95 * k); }

  function wx(x) { return V.ox + x * V.s; }
  function wy(y) { return V.oy + y * V.s; }

  /* ========================================================================
     범위·배치 계산
     ====================================================================== */
  function pickRange(it, six) {
    if (six && it.has6) {
      if (it.range6 && it.range6.length) return it.range6[0];
      if (it.rangeB && it.rangeB.length) return it.rangeB[0];
      return null;
    }
    if (it.rangeB && it.rangeB.length) return it.rangeB[0];
    return null;
  }

  function centerDist(it, g) {
    var off = g.off || 0, style = it.style, f14 = it.f14 || 2;
    if (it.id === 1090020) return 2.4;   /* v811 휩쓸어 베기 — 무리 한가운데로 돌진하는 거리 */
    if (style === 'cataclysm' || style === 'hex' || style === 'snipe') return clamp(Math.max(off, f14 * 0.72), 2.6, 6.8);
    if (it.form === 'skyfall') return 2.4;
    if (it.sub === 'harmony') return 2.4;
    if (style === 'sacrifice') return 0.4;
    if (it.form === 'chain') return 2.6;
    if (it.sub === 'barrier') return BARRIER.cy;   /* v874 공간 결계 — 원 중심을 캐릭터 오른쪽 위로 (프리뷰 구도) */
    if (it.sub === 'illusion' || it.sub === 'circle') return 2.0;
    if (it.sub === 'blades') return 0;   /* v812 회전하는 칼날 — 캐릭터(0,0) 중심 r=3m 자리 주변을 도는 궁극기 */
    if (it.sub === 'eclipse') return 1.4;
    if (it.form === 'ward') return 2.0;
    if (it.sub === 'evade') return 0;
    return off || 0.6;
  }

  function geomFor(it, six) {
    var rng = pickRange(it, six);
    var g = { shape: 'single', r: 0, w: 0, l: 0, max: 0, off: 0, cy: 0, dur: 0, cond: '' };
    if (rng) {
      g.shape = rng.shape; g.max = rng.max || 0; g.off = rng.off || 0; g.cond = rng.cond || '';
      if (rng.shape === 'circle') g.r = rng.r || 0;
      if (rng.shape === 'rect') { g.w = rng.w || 0; g.l = rng.l || 0; }
      if (rng.dur) g.dur = rng.dur;
    }
    if (g.shape === 'ward' || g.shape === 'none' || g.shape === 'unknown') g.shape = 'unknown';
    if (g.shape === 'circle') g.cy = centerDist(it, g);
    else if (g.shape === 'rect') g.cy = g.off ? g.off : (g.l / 2 + 0.6);
    /* v874 — 공간 결계는 원 중심 x 도 캐릭터 정면이 아니라 오른쪽(+cx) */
    if (it.sub === 'barrier' && g.shape === 'circle') g.cx = BARRIER.cx;
    return g;
  }

  function scaresFor(it, g) {
    if (g.shape === 'circle') {
      /* v874 공간 결계 — 실제 프리뷰(frame_15)처럼 허수아비 3마리가 원 중앙에 모여 섭니다 (깃창 앞뒤) */
      if (it.sub === 'barrier') {
        var bcx = g.cx || 0, bcy = -g.cy;
        return [
          { x: bcx - 0.50, y: bcy - 0.70 },
          { x: bcx - 0.10, y: bcy + 0.05 },
          { x: bcx + 0.85, y: bcy - 0.55 }
        ];
      }
      /* v812 회전하는 칼날 — 캐릭터 주변 r=3m 안 3마리가 14타를 나눠 맞도록 배치 */
      if (it.sub === 'blades') {
        return [{ x: -1.5, y: -1.25 }, { x: 1.5, y: -1.25 }, { x: 0, y: -2.15 }];
      }
      if (g.r < 1.3) return [{ x: 0, y: -g.cy }];
      var rr = g.r * 0.62;
      return [
        { x: -rr * 0.92, y: -(g.cy - rr * 0.30) },
        { x: rr * 0.92, y: -(g.cy - rr * 0.30) },
        { x: 0, y: -(g.cy + rr * 0.55) }
      ];
    }
    if (g.shape === 'rect') {
      if (g.w >= 2.2) return [
        { x: -g.w * 0.27, y: -(g.cy - g.l * 0.20) },
        { x: g.w * 0.27, y: -(g.cy - g.l * 0.20) },
        { x: 0, y: -(g.cy + g.l * 0.20) }
      ];
      return [
        { x: 0, y: -(g.cy - g.l * 0.30) },
        { x: 0, y: -(g.cy) },
        { x: 0, y: -(g.cy + g.l * 0.30) }
      ];
    }
    var D = g.shape === 'self' ? 2.0 : (g.shape === 'unknown' ? 2.4 : clamp((it.f14 || 2) * 0.9 + 0.7, 1.9, 3.4));
    return [{ x: 0, y: -D }];
  }

  /* v811 — 1120030 생명의 축복: 클라 지대(ward) 표는 3000ms이나 인게임은 1초도 안 되게 잠깐 번쩍 퍼지고 사라짐 */
  var WARD_VIS_MS = { 1120030: 800 };
  function wardVisMs(it, g) {
    if (it && WARD_VIS_MS[it.id]) return WARD_VIS_MS[it.id];
    if (g && g.dur) return g.dur;
    if (it && it.ward && it.ward.dur) return it.ward.dur;
    return 2000;
  }

  function rangeText(it, g, six, short) {
    var s;
    if (g.shape === 'circle') s = '원 r=' + g.r + 'm' + (g.max ? ' · 최대 ' + g.max + '명' : '');
    else if (g.shape === 'rect') s = '직사각 ' + g.w + '×' + g.l + 'm' + (g.max ? ' · 최대 ' + g.max + '명' : '') + (g.off && !short ? ' · 전방 ' + g.off + 'm' : '');
    else if (g.shape === 'self') s = short ? '자신 대상' : '자신 대상 · 공격 범위 없음';
    else if (g.shape === 'unknown') s = '지대형 · 범위 미확인';
    else s = short ? '단일 대상' : '단일 대상 (범위 노드 없음)';
    if ((g.shape === 'circle' || g.shape === 'rect') && g.dur) s += ' · 지대 ' + (Math.round(wardVisMs(it, g) / 100) / 10) + '초';
    return s;
  }

  function rangeLabel(it, g, six) {
    var s = rangeText(it, g, six, true);
    if (six && it.has6) s += ' · 6돌';
    return s;
  }

  /* ========================================================================
     판(PLAN) 만들기 — 시전 타임라인 + fx 목록
     시간 단위: 초(cast 시작 기준)
     ====================================================================== */
  function buildPlan(it, six, opt) {
    opt = opt || {};
    var rng = pickRange(it, six);
    var g = geomFor(it, six);
    var reuse = !!opt.scares;
    var scares = opt.scares ? opt.scares : scaresFor(it, g);
    var cap = g.max || 99;
    if (reuse) {
      scares.forEach(function (sc, i) { sc.i = i; sc.over = i >= cap; sc.hitAt = -99; sc.flash = 0; sc.shake = 0; sc.hitN = 0; sc.kx = 0; sc.ky = 0; });
    } else {
      scares.forEach(function (sc, i) {
        sc.i = i; sc.over = i >= cap; sc.hitAt = -99; sc.flash = 0; sc.shake = 0; sc.hitN = 0;
        sc.numIdx = 0; sc.statuses = []; sc.kx = 0; sc.ky = 0; sc.px = 0; sc.py = 0; sc.pullU = 0;
      });
    }

    var F = it.form, S = it.sub;
    var hasHit = !(it.h === 0 || it.kind === 'evade');
    var hCount = hasHit ? (it.h == null ? 1 : it.h) : 0;
    var ph = it.ph;
    if (six && it.has6 && it.t6 && it.t6.h6) {
      hCount = it.t6.h6; ph = null;
      // v3: 6돌로 타수만 바뀌고 타격 구성(hg6)이 없는 도술(예: 월식 연계 귀환 10타)은 총계수÷타수로 1타 계수를 계산
      var g6 = hitGroupPcts(it, six);
      if (!(g6 && g6.length) && it.c != null && it.h && hCount > 0) {
        // 뒤의 t6.d 배율이 한 번 더 붙으므로 여기서는 기본 총계수÷타수만 둔다
        ph = Math.round(it.c / hCount * 100) / 100;
      }
    }
    if (six && it.has6 && it.t6 && it.t6.d && ph != null) ph = ph * (1 + it.t6.d / 100);
    var crit = !!(six && it.has6 && it.t6 && it.t6.crit);
    var gp = hitGroupPcts(it, six);
    var unknownDmg = hasHit && ph == null && !(gp && gp.length);
    if (!hasHit) unknownDmg = false;
    var hitPcts = [];
    if (hasHit) {
      if (gp && gp.length) { for (var hp0 = 0; hp0 < hCount; hp0++) hitPcts.push(gp[Math.min(hp0, gp.length - 1)]); }
      else { for (var hp1 = 0; hp1 < hCount; hp1++) hitPcts.push(ph); }
    }

    var styleCol = (STYLE[it.style] || {}).color || '#1f6356';
    var pal = skillPalette(it);
    var color = pal[0], color2 = pal[1];
    var accent = styleCol;
    var pat = patternFor(it, hCount);

    var ct = it.ct == null ? 0.25 : it.ct;
    var windup = clamp(ct * 0.7 + 0.12, 0.16, 0.62);

    var fx = [], hits = [], move = null, pullPlan = null, wardStart = 0, heals = [], buff = null, twinHold = null;
    function add(t, dur, o) { o.t = Math.max(0, t); o.dur = Math.max(0.05, dur); fx.push(o); }
    function targetsFor(i) { var live = scares.filter(function (s) { return !s.over; }); if (!live.length) live = [scares[0]]; return live[i % live.length]; }
    var c0 = { x: g.cx || 0, y: -g.cy };      // 영역 중심(월드) — v874 공간 결계는 g.cx 만큼 오른쪽
    var hit0 = windup, gap = 0, spread = 0, totalDur = 0, wardDur = 0;

    /* ---- 평타/근접 베기·타격·첨격 — 도술 패턴별 세분화 ---- */
    if (F === 'melee' || F === 'venom') {
      hit0 = windup;
      /* v3: 2~n연타 모두 0.04~0.08초 간격으로 매끄럽게 */
      gap = fastGap(hCount);
      spread = gap * Math.max(0, hCount - 1);
      for (var i = 0; i < hCount; i++) {
        var t = hit0 + i * gap, tg = targetsFor(i);
        var ang = Math.atan2(tg.y - 0, tg.x - 0);   // caster→target 방향
        var toC = (tg.x === 0 && tg.y < 0) ? -Math.PI / 2 : ang;
        var isStab = (S === 'thrust') || /찌르기|기습|관통/.test(it.name);
        var isHeavy = (S === 'heavy' || S === 'shield' || it.style === 'smash' || it.style === 'control');
        if (pat === 'single' || pat === 'lunge') {
          /* 단발 강타/찌르기 → 굵고 날카로운 직선 1타 + 큰 충격파 */
          if (isStab) {
            add(t - 0.04, 0.36, { kind: 'stab', x1: 0, y1: -0.85, x2: tg.x, y2: tg.y - 0.8, color: color, c2: color2, big: isHeavy || pat === 'lunge' });
            add(t, 0.36, { kind: 'impact', x: tg.x, y: tg.y - 0.8, r: pat === 'lunge' ? 1.15 : 0.95, color: color, c2: color2 });
            add(t, 0.5, { kind: 'groundRing', x: tg.x, y: tg.y, r: pat === 'lunge' ? 1.0 : 0.8, color: color, c2: color2 });
          } else {
            var R1 = isHeavy ? 1.16 : 0.92, wd1 = isHeavy ? 13.5 : 8.5;
            add(t - 0.04, 0.38, { kind: 'singleSlash', x: tg.x, y: tg.y - 0.78, ang: toC + rnd(-0.08, 0.08), R: R1, wid: wd1, color: color, c2: color2, heavy: isHeavy });
            add(t, 0.36, { kind: 'impact', x: tg.x, y: tg.y - 0.78, r: isHeavy ? 1.18 : 0.88, color: color, c2: color2 });
            add(t, 0.52, { kind: 'groundRing', x: tg.x, y: tg.y, r: isHeavy ? 1.12 : 0.82, color: color, c2: color2 });
            if (isHeavy) add(t + 0.03, 0.36, { kind: 'shockLines', x: tg.x, y: tg.y - 0.2, r: 1.4, color: color, c2: color2, n: 8 });
          }
          if (pat === 'lunge') {
            add(t - 0.24, 0.34, { kind: 'teleportPuff', x: 0, y: 0, color: color, c2: color2 });
            add(t + 0.06, 0.4, { kind: 'landShock', x: tg.x, y: tg.y + 0.35, r: 0.95, color: color, c2: color2 });
          }
        } else if (pat === 'double') {
          /* 2연타/연속 찌르기 → 좌우 번갈아 2연속 궤적 */
          var side = i % 2 === 0 ? -1 : 1;
          add(t - 0.04, 0.28, { kind: 'ghostStep', x: side * 0.3, y: 0, color: color, c2: color2 });
          add(t - 0.03, 0.3, { kind: 'slash', x: tg.x, y: tg.y - 0.78, ang: toC + side * 0.46, R: 0.94, wid: 7.5, n: 1, color: color, c2: color2 });
          add(t - 0.02, 0.22, { kind: 'thrust', x1: 0, y1: -0.85, x2: tg.x + side * 0.2, y2: tg.y - 0.78, color: color, c2: color2, thin: true });
          add(t, 0.26, { kind: 'impact', x: tg.x + side * 0.18, y: tg.y - 0.78, r: 0.68, color: color, c2: color2 });
        } else if (pat === 'triple') {
          /* 3타/삼단 찌르기 → 삼각형·부채꼴 3갈래 관통선 */
          if (i === 0) add(t - 0.05, Math.max(0.46, spread + 0.4), { kind: 'tripleFan', x1: 0, y1: -0.85, x2: tg.x, y2: tg.y - 0.8, color: color, c2: color2, spreadA: 0.42 });
          add(t - 0.02, 0.28, { kind: 'thrust', x1: 0, y1: -0.85, x2: tg.x + (i - 1) * 0.24, y2: tg.y - 0.8, color: color, c2: color2, thin: true });
          add(t, 0.28, { kind: 'impact', x: tg.x + (i - 1) * 0.22, y: tg.y - 0.8, r: 0.62, color: color, c2: color2 });
        } else if (pat === 'flurry') {
          /* 난무/연타형(4타 이상) → 다각도 빠른 난무 참격 + 잔상 */
          if (i === 0) add(t - 0.06, spread + 0.44, { kind: 'flurry', x: tg.x, y: tg.y - 0.78, r: 1.0, color: color, c2: color2, n: Math.min(10, Math.max(5, hCount + 2)), seed: it.id % 97, punch: S === 'punch', dur: spread + 0.44 });
          add(t - 0.02, 0.22, { kind: 'slash', x: tg.x + rnd(-0.12, 0.12), y: tg.y - 0.78 + rnd(-0.1, 0.1), ang: rnd(0, TAU), R: 0.78, wid: 5.2, n: 1, color: color, c2: color2, ghosty: true });
          add(t, 0.22, { kind: 'impact', x: tg.x, y: tg.y - 0.78, r: 0.55, color: color, c2: color2, soft: S === 'punch' });
        } else if (pat === 'cross') {
          /* X자 베기/교차형 → X자 크로스 슬래시 */
          if (i === 0) add(t - 0.05, 0.44, { kind: 'cross', x: tg.x, y: tg.y - 0.78, r: 1.0, ang: rnd(0, 0.35), color: color, c2: color2, wid: 7.5 });
          if (i === 1 || hCount === 1) add(t - 0.01, 0.36, { kind: 'singleSlash', x: tg.x, y: tg.y - 0.78, ang: toC + (i ? -0.5 : 0.5), R: 0.84, wid: 6.5, color: color, c2: color2 });
          add(t, 0.3, { kind: 'impact', x: tg.x, y: tg.y - 0.78, r: 0.82, color: color, c2: color2 });
        } else if (pat === 'spin') {
          /* 회전/주변 베기 → 캐릭터 중심 360도 회전 참격 고리
             v811 — 휩쓸어 베기(1090020): 무리 한가운데로 돌진한 뒤 도착한 위치 중심(r=3m)에서 2회 */
          var spMove = (it.id === 1090020);
          var spX = spMove ? c0.x : 0, spY = spMove ? c0.y : -0.35;
          var sR = g.shape === 'circle' ? Math.max(1.0, g.r) : Math.max(1.15, Math.hypot(tg.x, tg.y) * 0.78);
          add(t - 0.04, 0.46, { kind: 'spinRing', x: spX, y: spY, r: sR, color: color, c2: color2, dir: i % 2 ? -1 : 1 });
          add(t, 0.26, { kind: 'impact', x: tg.x, y: tg.y - 0.78, r: 0.68, color: color, c2: color2 });
        } else {
          /* fallback: 기존 sub 기반 */
          if (S === 'arc' || S === 'fan' || S === 'basic') {
            add(t - 0.03, 0.30, { kind: 'slash', x: tg.x, y: tg.y - 0.75, ang: toC + rnd(-0.35, 0.35), R: 0.82, wid: S === 'fan' ? 6 : 6.5, n: S === 'fan' ? 3 : 1, color: color, c2: color2 });
            add(t, 0.26, { kind: 'impact', x: tg.x, y: tg.y - 0.75, r: 0.7, color: color, c2: color2 });
          } else if (S === 'thrust') {
            add(t - 0.03, 0.24, { kind: 'thrust', x1: 0, y1: -0.9, x2: tg.x, y2: tg.y - 0.8, color: color, c2: color2 });
            add(t, 0.24, { kind: 'impact', x: tg.x, y: tg.y - 0.8, r: 0.55, color: color, c2: color2 });
          } else if (S === 'heavy') {
            add(t - 0.04, 0.34, { kind: 'singleSlash', x: tg.x, y: tg.y - 0.75, ang: toC + rnd(-0.2, 0.2), R: 1.02, wid: 11, color: color, c2: color2, heavy: true });
            add(t, 0.32, { kind: 'impact', x: tg.x, y: tg.y - 0.7, r: 1.05, color: color, c2: color2 });
            add(t, 0.45, { kind: 'groundRing', x: tg.x, y: tg.y, r: 0.9, color: color, c2: color2 });
          } else if (S === 'punch') {
            add(t - 0.02, 0.26, { kind: 'impact', x: tg.x, y: tg.y - 0.8, r: 0.68, color: color, c2: color2 });
            add(t - 0.01, 0.3, { kind: 'slash', x: tg.x, y: tg.y - 0.75, ang: rnd(0, TAU), R: 0.42, wid: 4, n: 1, color: color, c2: color2 });
          } else if (S === 'shield') {
            add(t - 0.03, 0.3, { kind: 'slash', x: tg.x, y: tg.y - 0.8, ang: toC, R: 0.7, wid: 10, n: 1, color: color, c2: color2 });
            add(t, 0.32, { kind: 'impact', x: tg.x, y: tg.y - 0.78, r: 0.8, color: color, c2: color2 });
            add(t, 0.4, { kind: 'wardPulse', x: tg.x, y: tg.y, r: 0.8, color: color, c2: color2 });
          } else if (F === 'venom') {
            for (var k2 = 0; k2 < 2; k2++) add(t - 0.04 + k2 * 0.05, 0.3, { kind: 'slash', x: tg.x, y: tg.y - 0.78, ang: rnd(0, TAU), R: 0.8, wid: 5.5, n: 1, color: color, c2: color2, ghosty: true });
            add(t, 0.26, { kind: 'impact', x: tg.x, y: tg.y - 0.78, r: 0.62, color: color, c2: color2 });
          } else {
            add(t - 0.03, 0.28, { kind: 'slash', x: tg.x, y: tg.y - 0.76, ang: toC, R: 0.8, wid: 6, n: 1, color: color, c2: color2 });
            add(t, 0.24, { kind: 'impact', x: tg.x, y: tg.y - 0.76, r: 0.6, color: color, c2: color2 });
          }
        }
        hits.push({ t: t });
      }
      totalDur = hit0 + spread + (pat === 'flurry' ? 0.78 : 0.66);
    }

    /* ---- 먹(척살) ---- */
    else if (F === 'ink') {
      hit0 = windup;
      gap = fastGap(hCount); spread = gap * Math.max(0, hCount - 1);
      var inkBig = (S === 'heavy' || S === 'ult');
      for (var ii = 0; ii < hCount; ii++) {
        var ti = hit0 + ii * gap, tgi = targetsFor(ii);
        add(ti - 0.04, inkBig ? 0.42 : 0.32, { kind: 'ink', x1: 0, y1: -0.8, x2: tgi.x, y2: tgi.y - 0.8, color: color, c2: color2, big: inkBig, ang: rnd(-0.8, 0.8) });
        add(ti, 0.28, { kind: 'impact', x: tgi.x, y: tgi.y - 0.78, r: inkBig ? 1.0 : 0.7, color: color, c2: color2 });
        hits.push({ t: ti });
      }
      if (inkBig) add(hit0 + spread + 0.08, 0.55, { kind: 'inkSplash', x: targetsFor(0).x, y: targetsFor(0).y - 0.5, r: 1.25, color: color, c2: color2 });
      totalDur = hit0 + spread + 0.7;
    }

    /* ---- 투사체 ---- */
    else if (F === 'projectile') {
      var ip = (g.shape === 'circle') ? { x: c0.x, y: c0.y - 0.4 } : { x: scares[0].x, y: scares[0].y - 0.85 };
      var dist = Math.hypot(ip.x, ip.y + 0.9);
      var travel = S === 'arrow' || S === 'pierce' || S === 'aimed' ? (0.09 + 0.022 * dist) : (0.16 + 0.03 * dist);
      hit0 = windup + travel;
      gap = fastGap(hCount); spread = gap * Math.max(0, hCount - 1);
      for (var pi = 0; pi < hCount; pi++) {
        var tp = hit0 + pi * gap;
        var tip = (g.shape === 'circle') ? ip : { x: targetsFor(pi).x, y: targetsFor(pi).y - 0.85 };
        add(windup + pi * gap * 0.53, travel + 0.02, { kind: 'proj', ax: 0.12, ay: -0.95, bx: tip.x + rnd(-0.06, 0.06), by: tip.y + rnd(-0.06, 0.06), color: color, sub: S });
        if (S === 'boomarrow') { add(tp, 0.5, { kind: 'explosion', x: tip.x, y: tip.y + 0.35, r: 1.4, color: ELEM.fire, sub: 'small' }); add(tp, 0.45, { kind: 'groundRing', x: tip.x, y: tip.y + 0.75, r: 1.4, color: ELEM.fire }); }
        else if (S === 'fireball') { add(tp, 0.5, { kind: 'explosion', x: tip.x, y: tip.y + 0.2, r: Math.max(1.0, g.r || 1), color: ELEM.fire, sub: 'fire' }); }
        else if (S === 'icearrow') { add(tp, 0.36, { kind: 'impact', x: tip.x, y: tip.y + 0.2, r: 0.75, color: ELEM.ice }); add(tp, 0.4, { kind: 'groundRing', x: tip.x, y: (g.shape === 'circle' ? -g.cy : tip.y + 0.8), r: Math.max(0.7, g.r || 0.8), color: ELEM.ice }); }
        else if (S === 'orb') { add(tp, 0.42, { kind: 'explosion', x: tip.x, y: tip.y + 0.15, r: 0.95, color: ELEM.dark, sub: 'dark' }); }
        else if (S === 'card') { add(tp, 0.36, { kind: 'impact', x: tip.x, y: tip.y + 0.2, r: 0.62, color: color }); add(tp, 0.5, { kind: 'wardPulse', x: tip.x, y: tip.y + 0.85, r: 0.7, color: color }); }
        else if (S === 'ghost') { add(tp, 0.42, { kind: 'impact', x: tip.x, y: tip.y + 0.2, r: 0.7, color: color }); add(tp, 0.45, { kind: 'wardPulse', x: tip.x, y: tip.y + 0.85, r: 0.7, color: color }); }
        else if (S === 'pierce') { add(tp, 0.34, { kind: 'line', x1: 0, y1: -0.95, x2: tip.x * 1.25, y2: tip.y * 1.05, color: color, w: 3.4 }); add(tp, 0.28, { kind: 'impact', x: tip.x, y: tip.y + 0.15, r: 0.72, color: color }); }
        else if (S === 'aimed') { add(tp, 0.4, { kind: 'impact', x: tip.x, y: tip.y + 0.15, r: 0.95, color: color }); add(tp, 0.4, { kind: 'line', x1: 0, y1: -0.95, x2: tip.x, y2: tip.y + 0.15, color: color, w: 2.2 }); }
        else { add(tp, 0.26, { kind: 'impact', x: tip.x, y: tip.y + 0.15, r: 0.52, color: color }); }
        hits.push({ t: tp });
      }
      totalDur = hit0 + spread + 0.6;
    }

    /* ---- 하늘의 심판 — 낙하 폭발 (6돌은 큰 불덩이 5연타 · 각 64.9%) ---- */
    else if (F === 'meteor') {
      var warn = 0.52, fall = 0.22;
      var gapM = hCount > 1 ? 0.075 : 0;
      hit0 = windup + warn + fall;
      var lastHitM = hit0 + Math.max(0, hCount - 1) * gapM;
      add(windup, (lastHitM - windup) + 0.03, { kind: 'meteorWarn', x: c0.x, y: c0.y, r: g.r, color: color, n: hCount });
      for (var mi = 0; mi < hCount; mi++) {
        var launchM = windup + mi * gapM, thM = launchM + warn + fall;
        var mLast = (mi === hCount - 1);
        var moff = hCount > 1 ? (mi % 2 ? 0.34 : -0.34) * (mi === 0 ? 0.4 : 1) : 0;
        var moY = (mi % 3 - 1) * 0.16;
        var mr = g.r * (hCount > 1 ? (mLast ? 0.88 : 0.6) : 1);
        add(launchM + warn, fall + 0.03, { kind: 'meteorFall', x: c0.x + moff * 0.55, y: c0.y + moY, r: g.r, color: color, big: hCount > 1, idx: mi });
        add(thM, 0.66, { kind: 'explosion', x: c0.x + moff, y: c0.y + moY, r: mr, color: color, c2: '#ffb85c', sub: 'meteor' });
        add(thM, 0.74, { kind: 'groundRing', x: c0.x + moff, y: c0.y + moY, r: mr * 1.08, color: color });
        if (mLast) add(thM + 0.05, 1.05, { kind: 'scorch', x: c0.x, y: c0.y, r: g.r, color: color });
        hits.push({ t: thM });
      }
      totalDur = lastHitM + 1.05;
    }

    /* ---- 하늘에서 떨어지는 것: 낙뢰·번개 폭풍·천벌·방패 낙하 ---- */
    else if (F === 'skyfall') {
      var drop = 0.42;
      hit0 = windup + drop;
      gap = fastGap(hCount); spread = gap * Math.max(0, hCount - 1);
      for (var si = 0; si < hCount; si++) {
        var ts = hit0 + si * gap;
        if (S === 'bolt') {
          add(ts - 0.04, 0.3, { kind: 'bolt', x: c0.x + rnd(-0.3, 0.3), y: c0.y, color: color });
          add(ts, 0.4, { kind: 'explosion', x: c0.x, y: c0.y, r: g.r, color: color, sub: 'lightning' });
          add(ts, 0.5, { kind: 'groundRing', x: c0.x, y: c0.y, r: g.r, color: color });
        } else if (S === 'storm') {
          for (var k3 = 0; k3 < 3; k3++) {
            var aa = rnd(0, TAU), rr3 = Math.sqrt(Math.random()) * g.r * 0.8;
            add(ts - 0.04 - k3 * 0.05, 0.26, { kind: 'bolt', x: c0.x + Math.cos(aa) * rr3, y: c0.y + Math.sin(aa) * rr3, color: color });
          }
          add(ts, 0.4, { kind: 'explosion', x: c0.x, y: c0.y, r: Math.max(1.2, g.r * 0.6), color: color, sub: 'lightning' });
        } else if (S === 'smite') {
          add(ts - 0.06, 0.55, { kind: 'pillar', x: c0.x, y: c0.y, r: g.r, color: color });
          add(ts, 0.7, { kind: 'explosion', x: c0.x, y: c0.y, r: g.r, color: color, sub: 'gold' });
          add(ts, 0.8, { kind: 'groundRing', x: c0.x, y: c0.y, r: g.r, color: color });
        } else { // shield
          add(ts - 0.26, 0.28, { kind: 'shieldFall', x: c0.x, y: c0.y, color: color });
          add(ts, 0.75, { kind: 'explosion', x: c0.x, y: c0.y, r: g.r, color: color, sub: 'gold' });
          add(ts, 0.9, { kind: 'groundRing', x: c0.x, y: c0.y, r: g.r, color: color });
          add(ts + 0.05, 0.9, { kind: 'groundRing', x: c0.x, y: c0.y, r: g.r * 1.06, color: color, delay: true });
        }
        hits.push({ t: ts });
      }
      totalDur = hit0 + spread + 1.0;
    }

    /* ---- 지점 폭발 ---- */
    else if (F === 'burst') {
      hit0 = windup + 0.06;
      gap = fastGap(hCount); spread = gap * Math.max(0, hCount - 1);
      for (var bi = 0; bi < hCount; bi++) {
        var tb = hit0 + bi * gap;
        add(tb, 0.62, { kind: 'explosion', x: c0.x, y: c0.y, r: g.r, color: color, sub: S === 'bigexplosion' ? 'big' : (S === 'shockwave' ? 'gold' : 'dark') });
        add(tb, 0.7, { kind: 'groundRing', x: c0.x, y: c0.y, r: g.r, color: color });
        if (S === 'shockwave') add(tb + 0.07, 0.6, { kind: 'groundRing', x: c0.x, y: c0.y, r: g.r * 0.82, color: color });
        if (S === 'bigexplosion') {
          add(tb + 0.09, 0.62, { kind: 'explosion', x: c0.x + rnd(-1, 1), y: c0.y + rnd(-0.6, 0.6), r: g.r * 0.5, color: color, sub: 'dark' });
          add(tb + 0.16, 0.62, { kind: 'explosion', x: c0.x + rnd(-1.4, 1.4), y: c0.y + rnd(-0.6, 0.6), r: g.r * 0.42, color: color, sub: 'dark' });
        }
        hits.push({ t: tb });
      }
      totalDur = hit0 + spread + 0.85;
    }

    /* ---- 화염 ---- */
    else if (F === 'fire') {
      hit0 = windup + 0.12;
      gap = fastGap(hCount); spread = gap * Math.max(0, hCount - 1);
      var fr = (g.shape === 'circle') ? g.r : 0.75;
      var fx0 = (g.shape === 'circle') ? c0.x : scares[0].x, fy0 = (g.shape === 'circle') ? c0.y : scares[0].y;
      for (var fi = 0; fi < hCount; fi++) {
        var tf = hit0 + fi * gap;
        add(tf - 0.02, 0.52, { kind: 'fire', x: fx0, y: fy0, r: fr, color: color, single: g.shape !== 'circle', seed: fi });
        if (g.shape === 'circle') add(tf, 0.42, { kind: 'groundRing', x: fx0, y: fy0, r: fr, color: color });
        hits.push({ t: tf });
      }
      totalDur = hit0 + spread + 0.6;
    }

    /* ---- 대지·얼음·창 솟기 ---- */
    else if (F === 'ground') {
      hit0 = windup + 0.12;
      gap = fastGap(hCount); spread = gap * Math.max(0, hCount - 1);
      var gr = (g.shape === 'circle') ? g.r : 0.8;
      var gx = (g.shape === 'circle') ? c0.x : scares[0].x, gy = (g.shape === 'circle') ? c0.y : scares[0].y;
      for (var gi = 0; gi < hCount; gi++) {
        var tg2 = hit0 + gi * gap;
        if (S === 'spears') {
          add(tg2 - 0.02, 0.5, { kind: 'spears', x: gx, y: gy, r: gr, color: color, sub: it.elem === 'ice' ? 'ice' : 'navy', seed: gi });
          add(tg2, 0.4, { kind: 'groundRing', x: gx, y: gy, r: gr, color: color });
        } else if (S === 'collapse') {
          add(tg2 - 0.02, 0.58, { kind: 'collapse', x: gx, y: gy, r: gr, color: color, seed: gi });
          add(tg2, 0.5, { kind: 'groundRing', x: gx, y: gy, r: gr, color: color });
        } else { // quake
          add(tg2 - 0.02, 0.55, { kind: 'collapse', x: gx, y: gy, r: gr, color: color, seed: gi, quake: true });
          add(tg2, 0.55, { kind: 'groundRing', x: gx, y: gy, r: gr, color: color });
          add(tg2 + 0.08, 0.5, { kind: 'groundRing', x: gx, y: gy, r: gr * 0.72, color: color });
        }
        hits.push({ t: tg2 });
      }
      totalDur = hit0 + spread + 0.7;
    }

    /* ---- 지대(장판) — v3: 실제 지속 시간(dur ms) 동안 장판 유지 + 실제 틱 간격으로 타격 ---- */
    else if (F === 'ward') {
      wardDur = wardVisMs(it, g) / 1000;
      wardDur = clamp(wardDur, 0.6, 12);
      var wStart = Math.round(windup * 0.55 * 100) / 100;
      wardStart = wStart;
      var wR = g.shape === 'circle' ? g.r : 0, wW = g.shape === 'rect' ? g.w : 0, wL = g.shape === 'rect' ? g.l : 0;
      add(wStart, wardDur, { kind: 'ward', x: c0.x, y: c0.y, r: wR, w: wW, l: wL, color: color, sub: S, elem: it.elem });
      add(wStart, Math.min(0.45, wardDur), { kind: 'wardPulse', x: c0.x, y: c0.y, r: wR || 0.8, w: wW, l: wL, color: color, c2: color2 });
      // 신식(흡입) — 황천의 부름: 장판 중심으로 최대 6명 끌어당김
      var pullOn = !!(it.beh && it.beh.pull) && opt.pull !== false;
      if (pullOn) {
        pullPlan = { t: wStart + 0.12, dur: 0.6, cx: c0.x, cy: c0.y, max: (it.beh.pull && it.beh.pull.max) || 6 };
        add(pullPlan.t, pullPlan.dur + 0.15, { kind: 'suction', x: c0.x, y: c0.y, r: wR || 2, color: color, c2: color2 });
      }
      hit0 = wStart + 0.24;
      var tickSpan = Math.max(0.2, wardDur - 0.45);
      var tickGapW = hCount > 1 ? tickSpan / hCount : 0;
      for (var wi = 0; wi < hCount; wi++) {
        var tw = hit0 + wi * tickGapW;
        add(tw - 0.03, 0.42, { kind: 'wardPulse', x: c0.x, y: c0.y, r: wR || 0.8, w: wW, l: wL, color: color, c2: color2, thin: true });
        hits.push({ t: tw });
      }
      if (hCount > 0) hit0 = hit0 + (hCount - 1) * tickGapW;
      totalDur = wStart + wardDur + 0.35;
      /* v810 — 장판(ward)과 별개로 캐릭터에 걸리는 회복 (생명의 흐름: 장판 1.5초 · 체력 지속 회복 버프 5초 1초마다 5틱) */
      if (it.heal) {
        var hNw = Math.max(1, it.heal.ticks || 1);
        if (it.heal.buffMs) {
          buff = { t0: wStart, dur: it.heal.buffMs / 1000, label: it.heal.label || '체력 지속 회복' };
          for (var hW = 0; hW < hNw; hW++) {
            heals.push({ t: wStart + (it.heal.gap || 1) * (hW + 1), pct: it.heal.pct || 0, label: it.heal.label || '회복' });
          }
        } else {
          for (var hWi = 0; hWi < hNw; hWi++) {
            heals.push({ t: wStart + 0.08 + (it.heal.gap || 0) * hWi, pct: it.heal.pct || 0, label: it.heal.label || '회복' });
          }
        }
      }
    }

    /* ---- 자기 주변 오라(버프·은신·회피·간파) ---- */
    else if (F === 'aura') {
      var aStart = windup * 0.45;
      var aDur = S === 'evade' ? 0.7 : 1.35;
      add(aStart, aDur, { kind: 'aura', x: 0, y: -0.9, color: color, sub: S, elem: it.elem });
      if (S === 'evade') {
        add(windup * 0.45, 0.42, { kind: 'ghostDash', x1: 0, y1: 0, x2: 0, y2: 1.5, color: color });
        move = { t0: windup * 0.45 + 0.06, dur: 0.2, x: 0, y: 1.5 };
      }
      hit0 = windup;
      gap = fastGap(hCount); spread = gap * Math.max(0, hCount - 1);
      for (var ai = 0; ai < hCount; ai++) {
        var ta = hit0 + ai * gap;
        add(ta, 0.5, { kind: 'groundRing', x: 0, y: -0.6, r: Math.max(0.9, (g.shape === 'circle' ? g.r : 1.0)), color: color });
        add(ta, 0.26, { kind: 'impact', x: targetsFor(ai).x, y: targetsFor(ai).y - 0.78, r: 0.6, color: color, soft: true });
        hits.push({ t: ta });
      }
      totalDur = aStart + aDur + 0.3;
    }

    /* ---- 함성 ---- */
    else if (F === 'roar') {
      hit0 = windup + 0.05;
      add(hit0, 0.72, { kind: 'roar', x: 0, y: -0.7, r: g.shape === 'circle' ? g.r : 3, color: color });
      add(hit0, 0.6, { kind: 'groundRing', x: 0, y: -0.4, r: g.shape === 'circle' ? g.r : 3, color: color });
      var gapRoar = fastGap(hCount);
      for (var ri = 0; ri < hCount; ri++) { hits.push({ t: hit0 + ri * gapRoar }); }
      totalDur = hit0 + gapRoar * Math.max(0, hCount - 1) + 0.9;
    }

    /* ---- 공간 결계 ---- */
    else if (F === 'barrier') {
      /* v874 — 실제 프리뷰 영상 기준: 시전 완료(windup 0.62초) 순간 깃창이 내려꽂히며 1타 →
         BARRIER.gap(0.75초) 간격으로 4타 · 결계(보라 안개 · 금빛 원형 링 · 보라·흰색 삼지창) 수명 3.6초 */
      var br = g.shape === 'circle' ? g.r : 5;
      var bStart = windup;
      add(bStart, BARRIER.vis, { kind: 'barrier', x: c0.x, y: c0.y, r: br, color: color });
      hit0 = bStart;
      gap = BARRIER.gap; spread = gap * Math.max(0, hCount - 1);
      for (var qi = 0; qi < hCount; qi++) {
        var tq = hit0 + qi * gap;
        /* 매 틱 피격 허수아비 위 흰/보라 별빛·번개 스파크 (4타는 더 크게) */
        for (var bq = 0; bq < scares.length; bq++) {
          var sq = scares[bq]; if (sq.over) continue;
          add(tq, 0.34, { kind: 'barrierSpark', x: sq.x, y: sq.y - 0.78, r: 0.85, idx: qi, seed: bq * 11 + qi * 3 + 1, color: color, c2: color2 });
        }
        hits.push({ t: tq });
      }
      totalDur = bStart + BARRIER.vis + 0.2;
    }

    /* ---- 회전하는 칼날 ---- */
    else if (F === 'blades') {
      /* v812 — 클라 그래프(trickery_skill_spinningblade) 실측
         Delay 383ms → Repeat 14회 × 475ms · 이펙트(fx_skill_trickery_spinningblade_atk) 7000ms · r=3m · 최대 7명 · 캐릭터(0,0) 중심 */
      var bR = g.shape === 'circle' ? g.r : 3;
      var blStart = 0.383, blDur = 7.0;
      gap = 0.475; spread = gap * Math.max(0, hCount - 1);
      add(blStart - 0.02, blDur, { kind: 'blades', x: 0, y: 0, r: bR, color: color });
      add(blStart, 0.55, { kind: 'groundRing', x: 0, y: 0, r: bR, color: color });
      hit0 = blStart;
      for (var di = 0; di < hCount; di++) {
        var td = hit0 + di * gap;
        add(td, 0.34, { kind: 'wardPulse', x: 0, y: 0, r: bR, color: color, c2: color2, thin: true });
        hits.push({ t: td });
      }
      totalDur = blStart + blDur + 0.3;
    }

    /* ---- 환상(기만) 다단 베기 — 환상술은 단검 6타(27.5%) 뒤 마지막 7타(164.9%) '펑!' 막타 폭발 ---- */
    else if (F === 'illusion') {
      hit0 = windup + 0.06;
      var isFin = (it.id === 1100060) && hCount > 1;
      gap = isFin ? 0.06 : fastGap(hCount);
      var lastGapI = isFin ? 0.24 : gap;
      var ir = g.shape === 'circle' ? g.r : 2;
      var ilast = hit0 + Math.max(0, hCount - 1) * gap + (isFin ? lastGapI : 0);
      var ifin = isFin ? ilast : -1;
      add(windup * 0.5, 1.3, { kind: 'circleGlow', x: c0.x, y: c0.y, r: ir, color: color, c2: color2 });
      if (hCount > 0) add(hit0 - 0.05, (ilast - hit0) + 0.5, { kind: 'flurry', x: c0.x, y: c0.y - 0.3, r: Math.max(1.0, ir * 0.62), color: color, c2: color2, n: Math.min(10, Math.max(6, hCount + 2)), seed: it.id % 97, dur: (ilast - hit0) + 0.5 });
      for (var iI = 0; iI < hCount; iI++) {
        var isLastI = isFin && iI === hCount - 1;
        var tiI2 = isLastI ? ifin : hit0 + iI * gap;
        var tgI2 = targetsFor(iI);
        if (!isLastI) {
          // 위에서 환영 단검이 다다닥 내려꽂히는 연출
          add(tiI2 - 0.03, 0.24, { kind: 'line', x1: tgI2.x + rnd(-0.35, 0.35), y1: tgI2.y - 2.7, x2: tgI2.x + rnd(-0.12, 0.12), y2: tgI2.y - 0.75, color: color, c2: color2, w: 2.6 });
          add(tiI2 - 0.03, 0.24, { kind: 'slash', x: tgI2.x, y: tgI2.y - 0.78, ang: rnd(0, TAU), R: 0.8, wid: 5.2, n: 2, color: color, c2: color2, ghosty: true });
          if (iI % 3 === 0) add(tiI2 - 0.04, 0.32, { kind: 'cross', x: tgI2.x, y: tgI2.y - 0.78, r: 0.78, ang: rnd(0, 0.6), color: color, c2: color2, wid: 5.2 });
          add(tiI2, 0.26, { kind: 'impact', x: tgI2.x, y: tgI2.y - 0.78, r: 0.6, color: color, c2: color2 });
          add(tiI2, 0.4, { kind: 'wardPulse', x: c0.x, y: c0.y, r: ir, color: color, c2: color2, thin: true });
        }
        hits.push({ t: tiI2 });
      }
      if (isFin) {
        // 마지막 7타 — '펑!' 폭발 충격파 + 화면 흔들림
        add(ifin - 0.06, 0.7, { kind: 'bigBang', x: c0.x, y: c0.y, r: Math.max(1.5, ir), color: '#ff8a3c', c2: '#ffe9a8' });
        add(ifin, 0.7, { kind: 'explosion', x: c0.x, y: c0.y, r: Math.max(1.3, ir * 1.05), color: color, c2: '#ffd27a', sub: 'big' });
        add(ifin, 0.9, { kind: 'groundRing', x: c0.x, y: c0.y, r: Math.max(1.3, ir * 1.1), color: '#ff9a3c' });
        add(ifin + 0.08, 0.85, { kind: 'groundRing', x: c0.x, y: c0.y, r: Math.max(1.2, ir * 0.82), color: color2 });
        add(ifin, 0.5, { kind: 'shockLines', x: c0.x, y: c0.y, r: Math.max(1.6, ir * 1.35), color: '#ffb347', c2: '#fff1c4', n: 16 });
        add(ifin + 0.04, 1.1, { kind: 'scorch', x: c0.x, y: c0.y, r: Math.max(1.2, ir * 0.95), color: '#ff8a3c' });
      }
      totalDur = (isFin ? ifin : hit0 + Math.max(0, hCount - 1) * gap) + 0.95;
    }

    /* ---- 돌진 계열 ---- */
    else if (F === 'dash') {
      var thruDash = (it.id === 1090030 || it.id === 1090031 || /쌍검|가르기/.test(it.name));
      if (thruDash) {
        /* v834 — 쌍검 가르기(1090030)·연계 재돌진(1090031): 실제 인게임 영상 기준 연출 (자사 2D hunt2d.js 와 같은 1~6번 순서·색·타이밍)
           ① 쌍검 발도 ② 관통 돌진·하얀 잔상 ③ 직선 사선 검기 섬광·피격 섬광 ④ 도착 원형 베기 링 ⑤ 푸른 실루엣 유지 ⑥ 해제 섬광 */
        var dashLen = (g.shape === 'rect' && g.l) ? g.l : 6;
        var sx0 = (opt.startAt && opt.startAt.x) || 0, sy0 = (opt.startAt && opt.startAt.y) || 0;
        var tdx = c0.x - sx0, tdy = c0.y - sy0, tdl0 = Math.hypot(tdx, tdy) || 1;
        var ddx0 = tdx / tdl0, ddy0 = tdy / tdl0;
        var dest = { x: sx0 + ddx0 * dashLen, y: sy0 + ddy0 * dashLen };
        move = { t0: TWIN_T.dash, dur: TWIN_T.dashDur, x0: sx0, y0: sy0, x: dest.x, y: dest.y };
        /* ① 쌍검 발도 — 캐릭터 앞 양손에 빛나는 하늘빛·흰색 쌍검 */
        add(TWIN_T.draw, TWIN_T.drawDur, { kind: 'twinDraw', x: sx0, y: sy0 - 0.62, ang: Math.atan2(dest.y - sy0, dest.x - sx0), color: color, c2: color2 });
        /* ② 관통 돌진 — 하얀/회백색 잔상 실루엣 */
        for (var tg2 = 0; tg2 < 3; tg2++) {
          var gt2 = tg2 / 2;
          add(TWIN_T.dash + tg2 * 0.035, 0.44 - tg2 * 0.06, { kind: 'ghostStep', x: sx0 + (dest.x - sx0) * gt2 * 0.82, y: sy0 + (dest.y - sy0) * gt2 * 0.82, white: true, color: '#e6eef4', c2: '#ffffff' });
        }
        /* ③ 관통 섬광 + 각 피격 지점 작은 섬광 + 경로 잔상 페이드아웃 */
        add(TWIN_T.pass, TWIN_T.passDur, { kind: 'twinSlashLines', x1: sx0, y1: sy0 - 0.55, x2: dest.x, y2: dest.y - 0.55, color: color, c2: color2 });
        add(TWIN_T.pass, 0.58, { kind: 'twinPathFade', x1: sx0, y1: sy0 - 0.55, x2: dest.x, y2: dest.y - 0.55, color: color, c2: color2 });
        var pathSs = scares.filter(function (s) { return !s.over; });
        for (var psi = 0; psi < pathSs.length; psi++) {
          var ps = pathSs[psi];
          add(TWIN_T.pass + psi * 0.015, 0.24, { kind: 'impact', x: ps.x, y: ps.y - 0.78, r: 0.72, color: color, c2: color2 });
          add(TWIN_T.pass + psi * 0.02, 0.34, { kind: 'wardPulse', x: ps.x, y: ps.y - 0.3, r: 0.55, color: color, c2: color2, thin: true });
        }
        /* ④ 도착 원형(반원) 베기 링 */
        add(TWIN_T.ring, TWIN_T.ringDur, { kind: 'twinRing', x: dest.x, y: dest.y - 0.42, r: 2.35, color: color, c2: color2 });
        /* ⑥ 흰색·주황빛 세로 해제 섬광 */
        add(TWIN_T.flash, TWIN_T.flashDur, { kind: 'twinFlash', x: dest.x, y: dest.y - 0.55, r: 1.5, color: '#ffb066', c2: '#fff6e6' });
        /* ⑤ 푸른 실루엣 유지 구간 — drawCaster 가 이 구간에 푸른 실루엣(쌍검 포즈)으로 그립니다 */
        twinHold = { t0: TWIN_T.hold0, t1: TWIN_T.hold1 };
        hit0 = TWIN_T.pass;   /* 피해 숫자는 관통 섬광 시점에 */
        for (var dI0 = 0; dI0 < Math.max(1, hCount); dI0++) { hits.push({ t: hit0 + dI0 * 0.05 }); }
        totalDur = TWIN_T.total;
      } else {
      var mvT0 = windup * 0.5, mvDur = 0.18;
      var dest = { x: 0, y: 0 };
      var behindT = (S === 'thrust' || it.id === 1010081);
      var dashLen = (g.shape === 'rect' && g.l) ? g.l : 6, dashDirX = 0, dashDirY = -1;
      if (S === 'backstep') dest = { x: 0, y: 1.5 };
      else if (S === 'iai') dest = { x: 0, y: -(g.cy + (g.shape === 'rect' ? g.l * 0.32 : 1.5)) };
      else if (S === 'eclipse') dest = (it.id === 1090061) ? { x: 0, y: 0 } : { x: c0.x, y: c0.y };
      else if (S === 'multi') dest = { x: scares[0].x, y: scares[0].y + 1.0 };
      else if (behindT) dest = { x: targetsFor(0).x + 0.4, y: targetsFor(0).y - 0.9 };
      else dest = { x: targetsFor(0).x, y: targetsFor(0).y + 0.85 };
      move = { t0: mvT0, dur: mvDur, x: dest.x, y: dest.y };
      add(mvT0, mvDur + 0.3, { kind: 'dashTrail', x1: 0, y1: 0, x2: dest.x, y2: dest.y, color: color, c2: color2, sub: S });
      hit0 = mvT0 + mvDur * 0.9;
      gap = fastGap(hCount); spread = gap * Math.max(0, hCount - 1);
      for (var dI = 0; dI < hCount; dI++) {
        var tD = hit0 + dI * gap, tgD = targetsFor(dI);
        if (S === 'iai') {
          add(tD - 0.02, 0.5, { kind: 'iai', x: 0, yNear: -(g.cy - g.l / 2), yFar: -(g.cy + g.l / 2), w: g.w, color: color, c2: color2 });
          add(tD, 0.4, { kind: 'explosion', x: tgD.x, y: tgD.y - 0.78, r: Math.max(1.0, g.w * 0.7), color: color, c2: color2, sub: 'slash' });
          add(tD, 0.34, { kind: 'impact', x: tgD.x, y: tgD.y - 0.78, r: 0.9, color: color, c2: color2 });
          add(tD + 0.02, 0.6, { kind: 'scorch', x: tgD.x, y: tgD.y - 0.4, r: Math.max(1.2, g.w * 0.8), color: color, c2: color2 });
        } else if (S === 'eclipse') {
          /* v811 — 월식 폭발은 돌진해 도착한 자리(dest), 귀환(1090061) 폭발은 그림자 출발 자리(0,0) */
          var er0 = g.shape === 'circle' ? g.r : 1.5;
          add(tD - 0.04, 0.5, { kind: 'eclipse', x: dest.x, y: dest.y, r: er0, color: color, c2: color2 });
          add(tD, 0.3, { kind: 'impact', x: tgD.x, y: tgD.y - 0.78, r: 0.7, color: color, c2: color2 });
          add(tD, 0.42, { kind: 'wardPulse', x: dest.x, y: dest.y, r: er0, color: color, c2: color2, thin: true });
        } else if (S === 'backstep') {
          var btip = { x: targetsFor(dI).x, y: targetsFor(dI).y - 0.85 };
          add(windup * 0.55, 0.2, { kind: 'proj', ax: dest.x, ay: dest.y - 0.9, bx: btip.x, by: btip.y, color: color, c2: color2, sub: 'arrow' });
          add(tD, 0.3, { kind: 'impact', x: tgD.x, y: tgD.y - 0.78, r: 0.65, color: color, c2: color2 });
        } else if (S === 'multi') {
          add(tD - 0.03, 0.32, { kind: 'slash', x: tgD.x, y: tgD.y - 0.78, ang: -Math.PI / 2, R: 0.95, wid: 7.5, n: 2, color: color, c2: color2 });
          add(tD - 0.04, 0.4, { kind: 'cross', x: tgD.x, y: tgD.y - 0.78, r: 0.9, ang: rnd(0, 0.4), color: color, c2: color2, wid: 6.5 });
          add(tD, 0.26, { kind: 'impact', x: tgD.x, y: tgD.y - 0.78, r: 0.8, color: color, c2: color2 });
        } else if (S === 'thrust') {
          add(tD - 0.03, 0.3, { kind: 'stab', x1: dest.x, y1: dest.y - 0.9, x2: tgD.x, y2: tgD.y - 0.8, color: color, c2: color2, big: true });
          add(tD, 0.3, { kind: 'impact', x: tgD.x, y: tgD.y - 0.8, r: 0.8, color: color, c2: color2 });
        } else { // slash
          add(tD - 0.03, 0.34, { kind: 'singleSlash', x: tgD.x, y: tgD.y - 0.78, ang: -Math.PI / 2 + rnd(-0.4, 0.4), R: 1.0, wid: 8, color: color, c2: color2 });
          add(tD, 0.26, { kind: 'impact', x: tgD.x, y: tgD.y - 0.78, r: 0.78, color: color, c2: color2 });
        }
        hits.push({ t: tD });
      }
      add(hit0, 0.46, { kind: 'landShock', x: dest.x, y: dest.y, r: 1.0, color: color, c2: color2 });
      add(hit0 - 0.02, 0.28, { kind: 'teleportPuff', x: dest.x, y: dest.y - 0.35, color: color, c2: color2 });
      /* v811 — 월식: 출발 자리에 남겨 두는 보라색 그림자 분신 (연계 귀환 때 이 자리로 복귀) */
      if (it.id === 1090060) { add(0.12, 6.0, { kind: 'shadowClone', x: 0, y: 0, color: color, c2: color2 }); }
      totalDur = hit0 + spread + 0.78;
      }
    }

    /* ---- 직사각 파동(검기) / 조화의 파동 ---- */
    else if (F === 'wave') {
      hit0 = windup + 0.08;
      if (S === 'harmony') {
        /* v810 — 조화의 파동: 기본 0.5초 간격(4타) / 6돌 0.2초 간격(10타), 2초 지속 + 1초마다 회복 */
        gap = hCount > 1 ? ((six && it.hitGap6) ? it.hitGap6 : (it.hitGap || 0.5)) : 0;
        spread = gap * Math.max(0, hCount - 1);
      }
      else { gap = fastGap(hCount); spread = gap * Math.max(0, hCount - 1); }
      if (S === 'harmony') {
        add(windup * 0.55, 0.95, { kind: 'harmony', x: 0, y: -0.2, r: g.r || 6, color: color });
        for (var hI = 0; hI < hCount; hI++) {
          var tH = hit0 + hI * gap;
          add(tH, 0.4, { kind: 'wardPulse', x: 0, y: -0.2, r: g.r || 6, color: color, thin: true });
          add(tH, 0.26, { kind: 'impact', x: targetsFor(hI).x, y: targetsFor(hI).y - 0.78, r: 0.6, color: color, soft: true });
          hits.push({ t: tH });
        }
        /* 회복 틱 — 자신과 주위 아군을 1초마다 (2초 지속 → 2회) */
        if (it.heal) {
          var hN = Math.max(1, it.heal.ticks || 1);
          for (var hJ = 0; hJ < hN; hJ++) {
            heals.push({ t: hit0 + (it.heal.gap || 1) * (hJ + 1), pct: it.heal.pct || 0, label: it.heal.label || '회복' });
          }
        }
      } else {
        for (var wI = 0; wI < hCount; wI++) {
          var tW = hit0 + wI * gap;
          add(tW - 0.03, 0.46, { kind: 'waveRect', x: 0, yNear: -(g.cy - g.l / 2), yFar: -(g.cy + g.l / 2), w: g.w, color: color, big: S === 'bigwave' });
          for (var k4 = 0; k4 < scares.length; k4++) { if (!scares[k4].over) add(tW + k4 * 0.04, 0.26, { kind: 'impact', x: scares[k4].x, y: scares[k4].y - 0.78, r: 0.68, color: color }); }
          hits.push({ t: tW });
        }
      }
      totalDur = hit0 + spread + 0.75;
    }

    /* ---- 회오리(돌풍·응축하는 바람) ---- */
    else if (F === 'spiral') {
      var spR = g.shape === 'circle' ? g.r : 3;
      /* v881 — 돌풍 강격 6돌: 앞 4타(44.7%×3 + 134.1%×1)는 빠른 burst, 뒤 6타(17.88%×6)는 HURRICANE.gap 간격으로 떨어지고
         회오리 연출이 마지막 후속타(+0.5초 여운)까지 이어집니다. 허수아비는 매 틱 범위 안 3마리 모두 맞게 표시합니다. */
      var hur6 = !!(six && it.id === HURRICANE.id && hCount > HURRICANE.tail);
      var hbN = hur6 ? hCount - HURRICANE.tail : hCount;
      gap = fastGap(hbN); spread = gap * Math.max(0, hbN - 1);
      var spStart = windup * 0.5, spDur = clamp(spread + 0.7, 0.9, 1.6);
      /* v810 — 응축하는 바람(1130050): 설명 「1초 후 267.54%의 피해를 1회」 → 1초 뒤 타격 */
      if (it.id === 1130050) { spStart = Math.min(spStart, 0.2); spDur = 1.05; hit0 = 1.0; }
      else { hit0 = spStart + 0.2; }
      var hurLast = hit0 + spread;
      if (hur6) {
        hurLast = hit0 + spread + HURRICANE.tail * HURRICANE.gap;
        spDur = (hurLast - spStart) + 0.5;
      }
      add(spStart, spDur, { kind: 'spiral', x: c0.x, y: c0.y, r: spR, color: color });
      for (var pI = 0; pI < hbN; pI++) {
        var tP = hit0 + pI * gap;
        add(tP, 0.26, { kind: 'impact', x: targetsFor(pI).x, y: targetsFor(pI).y - 0.78, r: 0.62, color: color, soft: true });
        add(tP, 0.4, { kind: 'wardPulse', x: c0.x, y: c0.y, r: spR, color: color, thin: true });
        hits.push({ t: tP });
      }
      if (hur6) {
        for (var hI6 = 0; hI6 < HURRICANE.tail; hI6++) {
          var tH6 = hit0 + spread + (hI6 + 1) * HURRICANE.gap;
          for (var s6 = 0; s6 < scares.length; s6++) { if (!scares[s6].over) add(tH6, 0.26, { kind: 'impact', x: scares[s6].x, y: scares[s6].y - 0.78, r: 0.62, color: color, soft: true }); }
          add(tH6, 0.4, { kind: 'wardPulse', x: c0.x, y: c0.y, r: spR, color: color, thin: true });
          hits.push({ t: tH6 });
        }
      }
      totalDur = Math.max(spStart + spDur + 0.25, hur6 ? hurLast + 0.6 : hit0 + 0.6);
    }

    /* ---- 연쇄 번개 ---- */
    else if (F === 'chainlight') {
      var tgL = targetsFor(0);
      hit0 = windup + 0.14;
      var gapCL = fastGap(hCount);
      add(windup, 0.3, { kind: 'bolt', x: tgL.x, y: tgL.y - 0.85, color: color });
      add(hit0, 0.3, { kind: 'impact', x: tgL.x, y: tgL.y - 0.85, r: 0.62, color: color });
      for (var cI = 1; cI < hCount; cI++) {
        var tgC = targetsFor(cI), prev = targetsFor(cI - 1);
        add(hit0 + cI * gapCL - 0.04, 0.26, { kind: 'boltSeg', x1: prev.x, y1: prev.y - 0.8, x2: tgC.x, y2: tgC.y - 0.8, color: color });
        add(hit0 + cI * gapCL, 0.24, { kind: 'impact', x: tgC.x, y: tgC.y - 0.85, r: 0.55, color: color });
      }
      for (var cJ = 0; cJ < hCount; cJ++) hits.push({ t: hit0 + cJ * gapCL });
      totalDur = hit0 + Math.max(0, hCount - 1) * gapCL + 0.5;
    }

    /* ---- 사슬 ---- */
    else if (F === 'chain') {
      hit0 = windup + 0.14;
      gap = fastGap(hCount); spread = gap * Math.max(0, hCount - 1);
      for (var chI = 0; chI < hCount; chI++) {
        var tCh = hit0 + chI * gap, tgCh = targetsFor(chI);
        add(tCh - 0.06, 0.46, { kind: 'chainLine', x1: 0.1, y1: -1.0, x2: tgCh.x, y2: tgCh.y - 0.75, x: tgCh.x, y: tgCh.y, color: color });
        add(tCh, 0.5, { kind: 'wardPulse', x: tgCh.x, y: tgCh.y, r: 0.92, color: color });
        add(tCh, 0.28, { kind: 'impact', x: tgCh.x, y: tgCh.y - 0.78, r: 0.62, color: color });
        hits.push({ t: tCh });
      }
      totalDur = hit0 + spread + 0.65;
    }

    /* ---- 얼음 감옥 ---- */
    else if (F === 'prison') {
      hit0 = windup + 0.12;
      gap = fastGap(hCount); spread = gap * Math.max(0, hCount - 1);
      var pg = targetsFor(0);
      for (var prI = 0; prI < hCount; prI++) {
        var tPr = hit0 + prI * gap;
        add(tPr - 0.02, 0.8, { kind: 'prison', x: pg.x, y: pg.y, color: color, seed: prI });
        add(tPr, 0.26, { kind: 'impact', x: pg.x, y: pg.y - 0.78, r: 0.6, color: color });
        hits.push({ t: tPr });
      }
      totalDur = hit0 + spread + 0.9;
    }

    /* ---- 가호의 등불 ---- */
    else if (F === 'lantern') {
      /* v810 — 가호의 등불: 설명 「5초간 밝힙니다」 → ward.dur(5초) 그대로 */
      var lStart = windup * 0.55, lDur = (it.ward && it.ward.dur) ? clamp(it.ward.dur / 1000, 0.6, 12) : 1.9;
      add(lStart, lDur, { kind: 'lantern', x: c0.x, y: c0.y, r: g.shape === 'circle' ? g.r : 2, color: color });
      totalDur = lStart + lDur + 0.2;
    }

    /* ---- 기본값(혹시 남는 형태) ---- */
    else {
      hit0 = windup;
      var gapD2 = fastGap(hCount);
      for (var dI2 = 0; dI2 < hCount; dI2++) {
        var tD2 = hit0 + dI2 * gapD2, tgD2 = targetsFor(dI2);
        add(tD2 - 0.02, 0.28, { kind: 'impact', x: tgD2.x, y: tgD2.y - 0.78, r: 0.65, color: color });
        hits.push({ t: tD2 });
      }
      totalDur = hit0 + Math.max(0, hCount - 1) * gapD2 + 0.5;
    }

    /* ---- v3: 클라 그래프에서 확인한 도술별 이동(돌진·후퇴·순간이동·복귀) ---- */
    var beh = it.beh || null;
    if (beh && beh.move && !move) {
      var bm = beh.move, tgM = targetsFor(0), destM = null;
      if (bm.k === 'back') { destM = { x: 0, y: Math.min(2.1, Math.max(0.9, bm.d * 0.5)) }; }
      else if (it.id === 1090020) { destM = { x: c0.x, y: c0.y }; }   /* v811 휩쓸어 베기: 허수아비 무리 한가운데로 돌진 */
      else if (bm.k === 'through' || bm.k === 'toMain') { destM = { x: tgM.x + (bm.k === 'through' ? 0.45 : 0), y: tgM.y + (bm.k === 'through' ? -0.1 : 0.85) }; }
      else if (bm.k === 'toSkill') { destM = { x: c0.x, y: c0.y + 0.7 }; }
      else if (bm.k === 'dash') { destM = { x: tgM.x * 0.8, y: tgM.y * 0.8 + 0.4 }; }
      if (destM && (Math.abs(destM.x) > 0.05 || Math.abs(destM.y) > 0.05)) {
        var mvT = windup * (F === 'ward' ? 0.35 : 0.45), mvD = bm.k === 'through' ? 0.14 : 0.2;
        move = { t0: mvT, dur: mvD, x: destM.x, y: destM.y, kind: bm.k };
        add(mvT, mvD + 0.3, { kind: bm.k === 'through' ? 'ghostDash' : 'dashTrail', x1: 0, y1: 0, x2: destM.x, y2: destM.y, color: color, c2: color2, sub: bm.k });
        add(mvT + mvD * 0.5, 0.3, { kind: 'teleportPuff', x: destM.x, y: destM.y - 0.3, color: color, c2: color2 });
      }
    }
    if (beh && beh.move && beh.move.k === 'return') {
      /* v811 — 월식 연계 '귀환': 월식이 순간이동한 자리(범위 중심 c0)에서 그림자 출발 자리(0,0)로 순간 복귀 */
      var rT0 = (F === 'dash') ? mvT0 : 0;
      add(rT0 - 0.06, 0.34, { kind: 'ghostDash', x1: c0.x, y1: c0.y, x2: 0, y2: 0, color: color, c2: color2, sub: 'return' });
      add(rT0, 0.4, { kind: 'teleportPuff', x: 0, y: -0.2, color: color, c2: color2 });
    }

    hits.sort(function (a, b) { return a.t - b.t; });
    heals.sort(function (a, b) { return a.t - b.t; });
    /* v810 — 회복 틱·버프가 타격보다 늦게 끝나면 시전 총 길이를 그만큼 늘려 재생이 잘리지 않게 */
    if (heals.length || buff) {
      var healEnd = 0;
      for (var heI = 0; heI < heals.length; heI++) { if (heals[heI].t > healEnd) { healEnd = heals[heI].t; } }
      if (buff && buff.t0 + buff.dur > healEnd) { healEnd = buff.t0 + buff.dur; }
      if (healEnd + 0.65 > totalDur) { totalDur = healEnd + 0.65; }
    }
    fx.forEach(function (f) { if (f.c2 == null) f.c2 = color2; });
    /* v886 — 오즈 126종 타격 시점 표 반영: data.tm(돌파0) / .tm6(돌파6) 시각(ms)으로 hits[i].t 를 맞추고,
       같은 시간축의 연출(fx)·회복(heals)도 구간별 선형 재매핑으로 함께 옮깁니다(피격 반짝임·숫자·연출 동기 유지).
       장판(ward)은 별도 규칙(간격)으로 두고, 표가 없는 도술(이동 노드 뒤 미확인 등)은 기존 계산 그대로입니다. */
    var tmOz = (six && it.tm6) ? it.tm6 : it.tm;
    if (!tmOz && six && it.tm) { tmOz = it.tm; }
    if (hasHit && F !== 'ward' && tmOz && tmOz.length === hits.length && hits.length > 0) {
      var oldT = hits.map(function (h) { return h.t; });
      var newT = tmOz.map(function (v) { return v / 1000; });
      var anchors = [];
      for (var ao = 0; ao < oldT.length; ao++) {
        if (anchors.length && Math.abs(anchors[anchors.length - 1][0] - oldT[ao]) < 1e-6) { anchors[anchors.length - 1][1] = (anchors[anchors.length - 1][1] + newT[ao]) / 2; }
        else { anchors.push([oldT[ao], newT[ao]]); }
      }
      var mapT = function (t) {
        if (t <= anchors[0][0]) { return anchors[0][0] <= 1e-6 ? (t + anchors[0][1]) : (t * (anchors[0][1] / anchors[0][0])); }
        for (var ak = 1; ak < anchors.length; ak++) {
          if (t <= anchors[ak][0]) {
            var o0 = anchors[ak - 1][0], o1 = anchors[ak][0], n0 = anchors[ak - 1][1], n1 = anchors[ak][1];
            return (o1 - o0 > 1e-6) ? (n0 + (n1 - n0) * (t - o0) / (o1 - o0)) : n1;
          }
        }
        return t + (newT[newT.length - 1] - oldT[oldT.length - 1]);
      };
      for (var hiO = 0; hiO < hits.length; hiO++) { hits[hiO].t = newT[hiO]; }
      for (var fiO = 0; fiO < fx.length; fiO++) { fx[fiO].t = Math.max(0, mapT(fx[fiO].t)); }
      for (var heO = 0; heO < heals.length; heO++) { heals[heO].t = Math.max(0, mapT(heals[heO].t)); }
      if (buff) { buff.t0 = Math.max(0, mapT(buff.t0)); }
      hit0 = newT[0];
      var durO = newT[newT.length - 1] + 0.6;
      for (var fdO = 0; fdO < fx.length; fdO++) { if (fx[fdO].t + fx[fdO].dur > durO) { durO = fx[fdO].t + fx[fdO].dur; } }
      for (var hdO = 0; hdO < heals.length; hdO++) { if (heals[hdO].t + 0.3 > durO) { durO = heals[hdO].t + 0.3; } }
      if (buff && buff.t0 + buff.dur > durO) { durO = buff.t0 + buff.dur; }
      /* v886 — 돌풍 강격 6돌 회오리 연출은 마지막 후속타(+0.5초 여운)까지 이어지게 */
      if (it.id === HURRICANE.id && six) {
        for (var hsO = 0; hsO < fx.length; hsO++) { if (fx[hsO].kind === 'spiral') { var needO = newT[newT.length - 1] + 0.55 - fx[hsO].t; if (fx[hsO].dur < needO) fx[hsO].dur = needO; } }
        durO = Math.max(durO, newT[newT.length - 1] + 0.55);
      }
      totalDur = durO;
    }
    var finisherId = (it.id === 1100060);
    hits.forEach(function (h, hi) {
      h.k = hi;
      h.pct = (hi < hitPcts.length) ? hitPcts[hi] : ph;
      if (finisherId && hi === hits.length - 1 && hits.length > 1) { h.finisher = true; h.shake = 11; }
      if (F === 'meteor' && hCount > 1) { h.shake = Math.min(5, 2 + hi); h.big = (hi === hCount - 1); }
    });
    if (unknownDmg) hits.forEach(function (h) { h.pct = null; });
    /* 시전 모션 메타(캐릭터·무기 궤적용) */
    var tgt0 = (scares && scares[0]) ? scares[0] : { x: 0, y: -g.cy };
    var mdx = tgt0.x, mdy = tgt0.y, md = Math.hypot(mdx, mdy) || 1;
    var mot = {
      pat: pat, dirx: mdx / md, diry: mdy / md,
      hit0: hit0, hit1: hits.length ? hits[hits.length - 1].t : hit0,
      gap: gap, dist: Math.min(md, 3.2), windup: windup, total: totalDur,
      seq: hits.map(function (h) { return h.t; })
    };
    /* v4: 연계 도술 이어쓰기 시점 — 실제 클라 시전시간(ct) 기준.
       ct=0(은신)은 이펙트 직후 최소 0.15초, ct 미확인은 0.35초.
       타격이 ct보다 늦게 끝나는 경우 마지막 타격 + 0.06초 뒤 이어 시전. */
    var lastHitTime = hits.length ? hits[hits.length - 1].t : 0;
    var ctBase = (it.ct == null) ? 0.35 : (it.ct > 0 ? it.ct : 0.15);
    var chainNextAt = Math.max(ctBase, lastHitTime + 0.06);
    /* v834 — 쌍검 가르기 → 연계 재돌진: 1타 시작 약 1.0초 뒤(ct 0.45 + 재돌진 ct 0.5) 새 위치에서 반대(대상) 방향으로 반복 (자사 2D 와 같은 간격) */
    if (it.id === 1090030) {
      var chItT = it.chainChild && BY[it.chainChild];
      chainNextAt = Math.max(chainNextAt, ct + ((chItT && chItT.ct != null) ? chItT.ct : 0.5));
    }
    /* v811 — 조건부 자신 버프 안내 (예: 휩쓸어 베기 방어력 증가는 수호 보유 중 적중 시에만) */
    var condNotes = [];
    if (beh && beh.self) {
      beh.self.forEach(function (bb) {
        if (!bb.cond) return;
        if (/초월 6단계/.test(bb.cond) && six) return;
        var pre = bb.cond === '대상 버프 표식' ? '대상 버프 표식 시 적중하면'
          : (/보유$/.test(bb.cond) ? bb.cond + ' 시 적중하면'
          : (bb.cond === '초월 6단계 이상' ? '초월 6단계 이상(6돌)에서' : bb.cond));
        var durT = bb.ms ? ' ' + (Math.round(bb.ms / 100) / 10) + '초' : '';
        condNotes.push(pre + ' ' + bb.n + durT);
      });
    }
    return {
      condNotes: condNotes,
      it: it, six: six, g: g, rng: rng, scares: scares, cap: cap,
      hCount: hCount, perHitPct: hasHit ? ph : null, hitPcts: hitPcts, unknownDmg: unknownDmg, crit: crit,
      hasHit: hasHit, fx: fx, hits: hits, heals: heals, buff: buff, move: move, totalDur: totalDur, chainNextAt: chainNextAt, wardDur: wardDur, wardStart: wardStart, twinHold: twinHold,
      pull: pullPlan, beh: beh,
      color: color, color2: color2, accent: accent, pat: pat, mot: mot, F: F, S: S
    };
  }

  /* ========================================================================
     화면 맞춤
     ====================================================================== */
  function fitViewPlans(plans, it) {
    var pts = [{ x: -0.95, y: -2.5 }, { x: 0.95, y: -2.5 }, { x: -0.8, y: 0.5 }, { x: 0.8, y: 0.5 }];
    if (it && (it.sub === 'evade' || it.sub === 'backstep')) pts.push({ x: -1.0, y: 2.3 }, { x: 1.0, y: 2.3 });
    plans.forEach(function (seg) {
      var pl = seg.plan || seg, g = pl.g;
      if (g.shape === 'circle') { var fcx = g.cx || 0; pts.push({ x: fcx - g.r, y: -g.cy - g.r }, { x: fcx + g.r, y: -g.cy + g.r }); }
      if (g.shape === 'rect') pts.push({ x: -g.w / 2, y: -(g.cy - g.l / 2) }, { x: g.w / 2, y: -(g.cy + g.l / 2) });
      if (pl.move) {
        pts.push({ x: pl.move.x - 0.6, y: pl.move.y - 1.2 }, { x: pl.move.x + 0.6, y: pl.move.y + 0.4 });
        if (pl.move.x0 || pl.move.y0) { pts.push({ x: (pl.move.x0 || 0) - 0.6, y: (pl.move.y0 || 0) - 1.2 }, { x: (pl.move.x0 || 0) + 0.6, y: (pl.move.y0 || 0) + 0.4 }); }
      }
    });
    var scares = plans[0].plan ? plans[0].plan.scares : plans[0].scares;
    scares.forEach(function (sc) { pts.push({ x: sc.x - 0.7, y: sc.y - 1.9 }, { x: sc.x + 0.7, y: sc.y + 0.3 }); });
    var minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    pts.forEach(function (p) { if (p.x < minx) minx = p.x; if (p.x > maxx) maxx = p.x; if (p.y < miny) miny = p.y; if (p.y > maxy) maxy = p.y; });
    var bw = (maxx - minx), bh = (maxy - miny);
    var padx = bw * 0.08 + 0.30, pady = bh * 0.08 + 0.30;
    bw += padx * 2; bh += pady * 2;
    var padTop = 66, padBot = 22, availW = cssW - 10, availH = cssH - padTop - padBot;
    var s = Math.min(availW / bw, availH / bh);
    s = clamp(s, 9, 48);
    V.s = s;
    V.ox = cssW / 2 - ((minx + maxx) / 2) * s;
    V.oy = padTop + availH / 2 - ((miny + maxy) / 2) * s;
  }

  /* ========================================================================
     애니메이션 상태 & 프레임
     ====================================================================== */
  var parts = [], floats = [], dynFx = [];
  /* v837 — 대미지 숫자 도술별 세로 열: 같은 도술(·연계 단계)은 한 세로 줄, 다른 도술은 옆 열 */
  var FCOL_MAX = 5;       /* 한 열에 세로로 쌓이는 최대 줄 수 */
  var FCOL_ROW_H = 24;    /* 같은 열 숫자 줄 간격(px) — 겹침 0 */
  var FCOL_GAP = 56;      /* 서로 다른 도술 열 간격(px) */
  var FCOL_TOP = 100;     /* 맨 위 줄 중심 y — 왼쪽 열 영역: 상단 타수·누적 pill·범위 라벨·장판 타이머와 안 겹치는 자리 */
  var FCOL_X0 = 46;       /* 첫 열 중심 x — 왼쪽 위부터 왼→오로 옆 열을 붙입니다 */
  var FCOL_HW = 28;       /* 열이 캔버스 좌우 끝에서 잘리지 않게 둘 반폭(px) */
  var floatCols = [];     /* [{ key, slot, nextRow, items:[float] }] — 지금 열려 있는 도술 열 */

  function startCast() {
    var it = BY[state.id];
    if (!it || !cssW) return;
    var six = !!(state.six && it.has6);
    /* v3: 연계까지 이어 보기 — 선행 도술 → 연계 도술 자동으로 잇는다 */
    var seq = [];
    if (state.chain) {
      if (it.kind === 'chain' && it.chainParent && BY[it.chainParent]) seq.push(BY[it.chainParent]);
      seq.push(it);
      if (it.chainChild && BY[it.chainChild]) seq.push(BY[it.chainChild]);
    } else {
      seq.push(it);
    }
    var segs = [], t0 = 0, maxEnd = 0, scares0 = null, totalHits = 0, anyHit = false, knownHit = false;
    seq.forEach(function (sit, si) {
      var segSix = !!(state.six && sit.has6);
      var segOpt = { scares: scares0, pull: state.pull };
      /* v834 — 쌍검 가르기 → 연계 재돌진: 1타가 끝난 도착 지점에서 대상 방향으로 되돌진 */
      if (si > 0 && seq[si - 1] && seq[si - 1].id === 1090030 && sit.id === 1090031) {
        var pmT = segs[si - 1].plan.move;
        if (pmT) { segOpt.startAt = { x: pmT.x, y: pmT.y }; }
      }
      var pl = buildPlan(sit, segSix, segOpt);
      if (!scares0) scares0 = pl.scares;
      if (pl.hasHit) anyHit = true;
      if (pl.hitPcts.some(function (v) { return v != null; })) knownHit = true;
      /* v4: 선행 도술의 남은 이펙트가 겹쳐도 다음 연계 도술은 클라 시전시간(ct) 직후 시작 */
      if (si > 0) t0 += segs[si - 1].plan.chainNextAt;
      segs.push({ plan: pl, t0: t0, ei: 0, hi: 0, started: false, si: si });
      maxEnd = Math.max(maxEnd, t0 + pl.totalDur);
      totalHits += pl.hasHit ? pl.hCount : 0;
    });
    fitViewPlans(segs, it);
    cast = {
      T0: perf(), segs: segs, plan: segs[0].plan, active: 0, _shownAct: 0, total: maxEnd,
      hitCount: 0, sumPct: 0, sumDmg: 0, healCount: 0, healSum: 0, totalHits: totalHits, anyHit: anyHit, knownHit: knownHit,
      parts: [], floats: [], dyn: [], selfStatus: [], shakeT: -9, shakeAmp: 0,
      chain: seq.length > 1 ? seq.map(function (sit) { return { id: sit.id, it: sit }; }) : null
    };
    parts = cast.parts; floats = cast.floats; dynFx = cast.dyn; floatCols = [];
    updateHud(true);
    renderChainRail(cast);
  }

  function addPart(o) {
    cast.parts.push({
      x: o.x, y: o.y, vx: o.vx || 0, vy: o.vy || 0, g: o.g || 0,
      life: o.life || 0.6, age: 0, size: o.size || 4, color: o.color || '#fff',
      kind: o.kind || 'dot', rot: o.rot || 0, vr: o.vr || 0, alpha: o.alpha == null ? 1 : o.alpha
    });
  }

  function burstSparks(x, y, n, color, spread) {
    for (var i = 0; i < n; i++) {
      var a = rnd(0, TAU), sp = rnd(1.8, 4.6) * (spread || 1);
      addPart({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 3.2, life: rnd(0.22, 0.5), size: rnd(3.2, 5.5), color: color, kind: 'spark' });
    }
  }
  function burstDust(x, y, n, color, spread) {
    for (var i = 0; i < n; i++) {
      var a = rnd(0, TAU), sp = rnd(0.3, 1.2) * (spread || 1);
      addPart({ x: x + rnd(-0.2, 0.2), y: y + rnd(-0.1, 0.1), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.3, life: rnd(0.4, 0.75), size: rnd(8, 15), color: color || '#cbbf9f', kind: 'dust', alpha: 0.32 });
    }
  }
  function burstShards(x, y, n, color) {
    for (var i = 0; i < n; i++) {
      var a = rnd(0, TAU), sp = rnd(1.6, 4.2);
      addPart({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.8, g: 4.0, life: rnd(0.3, 0.6), size: rnd(4.5, 8), color: color, kind: 'shard', rot: rnd(0, TAU), vr: rnd(-8, 8) });
    }
  }
  function burstEmbers(x, y, n, color) {
    for (var i = 0; i < n; i++) {
      var a = rnd(0, TAU), sp = rnd(0.3, 1.5);
      addPart({ x: x + rnd(-0.3, 0.3), y: y + rnd(-0.2, 0.2), vx: Math.cos(a) * sp * 0.5, vy: -rnd(0.8, 2.2), g: -0.4, life: rnd(0.45, 0.9), size: rnd(3, 5.5), color: color, kind: 'ember' });
    }
  }
  function burstMotes(x, y, n, color, r) {
    for (var i = 0; i < n; i++) {
      var a = rnd(0, TAU), rr = Math.sqrt(Math.random()) * (r || 0.6);
      addPart({ x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr * 0.6, vx: rnd(-0.2, 0.2), vy: -rnd(0.5, 1.3), g: 0, life: rnd(0.55, 1.0), size: rnd(3.5, 6), color: color, kind: 'mote' });
    }
  }
  function burstPlus(x, y, n, color) {
    for (var i = 0; i < n; i++) {
      var a = rnd(0, TAU), rr = Math.sqrt(Math.random()) * 0.55;
      addPart({ x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr * 0.6, vx: 0, vy: -rnd(0.5, 1.1), life: rnd(0.6, 1.0), size: rnd(9, 13), color: color, kind: 'plus' });
    }
  }
  function burstInk(x, y, n, color) {
    for (var i = 0; i < n; i++) {
      var a = rnd(0, TAU), sp = rnd(0.8, 2.8);
      addPart({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.6, g: 3.0, life: rnd(0.35, 0.65), size: rnd(3.5, 8), color: color || '#2b2b33', kind: 'ink' });
    }
  }
  function burstLeaves(x, y, n, color) {
    for (var i = 0; i < n; i++) {
      var a = rnd(0, TAU), sp = rnd(0.6, 1.8);
      addPart({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.5, g: 0.4, life: rnd(0.6, 1.1), size: rnd(5, 8), color: color, kind: 'leaf', rot: rnd(0, TAU), vr: rnd(-5, 5) });
    }
  }

  function updateHud(reset) {
    var elH = hudEls.hit, elM = hudEls.max, elD = hudEls.dmg;
    if (!elH) return;
    if (!cast) { elH.textContent = '0'; elM.textContent = '0'; elD.textContent = '0%'; return; }
    elM.textContent = cast.anyHit ? String(cast.totalHits) : '—';
    elH.textContent = cast.anyHit ? String(cast.hitCount) : '—';
    if (!cast.anyHit) { elD.textContent = cast.healCount ? ('회복 +' + fmt(cast.healSum * 10) + '% ' + cast.healCount + '회') : '—'; return; }
    if (!cast.knownHit) { elD.textContent = '미확인'; return; }
    elD.textContent = (cast.hitCount === 0 ? '0%' : (cast.sumPct.toFixed(1) + '%')) + (cast.hitCount === 0 ? '' : ' (' + fmt(cast.sumDmg) + ')') +
      (cast.healCount ? ' · 회복 +' + fmt(cast.healSum * 10) + '% ' + cast.healCount + '회' : '');
  }

  /* v3: 피해 숫자 슬롯 배치 — 화면 픽셀 기준 부채꼴·지그재그 후보 중 겹치지 않는 자리를 고른다 */
  function measureFloat(txt, size) {
    if (!ctx) return txt.length * size * 0.6;
    ctx.save();
    ctx.font = '800 ' + size + 'px Pretendard, "Noto Sans KR", sans-serif';
    var w = ctx.measureText(txt).width;
    ctx.restore();
    return w;
  }
  /* v837 — 도술 열 좌표·관리: 열은 왼쪽 위에서 왼→오(0, +1, +2…)로 옆 열을 붙이고,
     같은 열 안 줄은 아래(row 0)에서 위(row 4)로 24px 간격 — 흩어짐·겹침 없이 세로 한 줄 */
  function fcolX(slot) {
    var lim = FCOL_HW + 2;
    return clamp(FCOL_X0 + slot * FCOL_GAP, lim, Math.max(lim, cssW - lim));
  }
  function fcolY(row) { return FCOL_TOP + (FCOL_MAX - 1 - row) * FCOL_ROW_H; }
  function fcolPrune(T) {
    for (var i = floatCols.length - 1; i >= 0; i--) {
      var c = floatCols[i], live = 0;
      for (var k = c.items.length - 1; k >= 0; k--) {
        if (T > c.items[k].t0 + c.items[k].dur) { c.items.splice(k, 1); }
        else { live += 1; }
      }
      if (!live) { floatCols.splice(i, 1); }   /* 숫자가 모두 사라진 열은 해제 → 다음 도술이 자리를 재사용 */
    }
  }
  function fcolFor(key, T) {
    fcolPrune(T);
    var i, c;
    for (i = 0; i < floatCols.length; i++) { if (floatCols[i].key === key) { return floatCols[i]; } }
    var used = {}, maxSlot = Math.max(0, Math.floor((cssW - FCOL_HW - 2 - FCOL_X0) / FCOL_GAP));
    for (i = 0; i < floatCols.length; i++) { used[floatCols[i].slot] = 1; }
    for (var s = 0; s <= maxSlot; s++) {
      if (!used[s]) {
        c = { key: key, slot: s, nextRow: 0, items: [] };
        floatCols.push(c);
        return c;
      }
    }
    return null;
  }
  function hexBright2(h) {
    var s = String(h || '#000000').replace('#', '');
    if (s.length === 3) { s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2]; }
    var n = parseInt(s, 16);
    if (!isFinite(n)) { return 0; }
    return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  }
  /* 일반 피해 숫자 색 — 도술 고유색이 밝으면 그대로, 어두우면 보조 하이라이트로 (어두운 외곽선과 대비) */
  function fcolFill(color, color2) {
    if (hexBright2(color) >= 0.5) { return color; }
    if (hexBright2(color2) >= 0.5) { return color2; }
    return '#eaf4ff';
  }
  function spawnFloat(T, ax, ay, txt, color, size, opts) {
    opts = opts || {};
    for (var i = cast.floats.length - 1; i >= 0; i--) {
      var ff = cast.floats[i];
      if (T > ff.t0 + ff.dur) cast.floats.splice(i, 1);
    }
    if (opts.key != null) {
      /* v837 — 도술 열: 같은 도술은 한 세로 줄에 차곡차곡, 다른 도술·연계 단계는 옆 열 */
      var key = String(opts.key);
      var cc = fcolFor(key, T);
      if (cc) {
        var row = cc.nextRow;
        cc.nextRow = (cc.nextRow + 1) % FCOL_MAX;
        for (var k = cc.items.length - 1; k >= 0; k--) {
          if (cc.items[k].row === row) {
            /* 열이 가득 차 같은 줄을 다시 쓰면 그 줄의 오래된 숫자는 치우고 새 숫자를 넣습니다 */
            var oi = cast.floats.indexOf(cc.items[k]);
            if (oi >= 0) { cast.floats.splice(oi, 1); }
            cc.items.splice(k, 1);
          }
        }
        for (var e2 = 0; e2 < cc.items.length; e2++) { cc.items[e2].critLabel = false; }
        var made = {
          slot: cc.slot, row: row, key: key, px: fcolX(cc.slot), py: fcolY(row),
          text: txt, color: color, size: size, crit: !!opts.crit, critLabel: !!opts.crit,
          t0: opts.t0 != null ? opts.t0 : T, dur: opts.dur || 1.05, rise: 2, stroke: opts.stroke || null
        };
        cc.items.push(made);
        cast.floats.push(made);
        return;
      }
      /* 활성 열 자리가 없을 때만 아래 기존 배치로 */
    }
    var tw = measureFloat(txt, size);
    var wpx = tw + 7, hpx = size + 6;
    var areaTop = 96; // 상단 범위 라벨 pill 아래부터
    var minX = wpx / 2 + 3, maxX = cssW - wpx / 2 - 3, minY = areaTop + hpx * 0.5, maxY = cssH - 44;
    var reserved = (cast._reserved && T <= (cast._reservedUntil || 0)) ? cast._reserved : [];
    var cx0 = clamp(ax, minX, maxX), cy0 = clamp(ay, minY, maxY);
    var stepX = wpx + 4, stepY = hpx + 3;
    var cands = [];
    var kOrder = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6];
    function inBounds(x, y) { return x >= minX && x <= maxX && y >= minY && y <= maxY; }
    for (var rr = 0; rr <= 10; rr++) {
      // 타수 번호가 커질수록 좌우 번갈아(지그재그) 위로 쌓이는 부채꼴
      for (var oi = 0; oi < kOrder.length; oi++) {
        var k = kOrder[oi];
        if (rr === 0 && k !== 0) continue;
        var x = cx0 + k * stepX, y = cy0 - rr * stepY;
        if (!inBounds(x, y)) continue;
        cands.push({ x: x, y: y, score: rr * 10 + Math.abs(k) * 1.15 });
      }
    }
    for (var rd = 1; rd <= 4; rd++) {
      for (var od = 0; od < kOrder.length; od++) {
        var kd = kOrder[od];
        var xd = cx0 + kd * stepX, yd = cy0 + rd * stepY;
        if (!inBounds(xd, yd)) continue;
        cands.push({ x: xd, y: yd, score: 90 + rd * 10 + Math.abs(kd) * 1.15 });
      }
    }
    cands.sort(function (a, b) { return a.score - b.score; });
    function freeAt(x, y) {
      var rect = { l: x - wpx / 2 - 1.5, r: x + wpx / 2 + 1.5, t: y - hpx / 2 - 1.5, b: y + hpx / 2 + 1.5 };
      for (var ri = 0; ri < reserved.length; ri++) {
        var rr0 = reserved[ri];
        if (!(rect.r < rr0.l || rect.l > rr0.r || rect.b < rr0.t || rect.t > rr0.b)) return null;
      }
      for (var fi = 0; fi < cast.floats.length; fi++) {
        var r2 = cast.floats[fi]._rect; if (!r2) continue;
        if (!(rect.r < r2.l || rect.l > r2.r || rect.b < r2.t || rect.t > r2.b)) return null;
      }
      return rect;
    }
    var best = null;
    for (var ci = 0; ci < cands.length; ci++) {
      var cnd = cands[ci];
      var rect = freeAt(cnd.x, cnd.y);
      if (rect) { best = { x: cnd.x, y: cnd.y, rect: rect }; break; }
    }
    if (!best) {
      // 후보가 다 찼으면 캔버스 전체(가로 끝까지)를 앵커에서 가까운 순서로 훑어 빈칸 찾기
      var gCols = [], gRows = [];
      for (var gx0 = minX; gx0 <= maxX + 0.01; gx0 += stepX) gCols.push(gx0);
      for (var gy0 = minY; gy0 <= maxY + 0.01; gy0 += stepY) gRows.push(gy0);
      gCols.sort(function (a, b) { return Math.abs(a - cx0) - Math.abs(b - cx0); });
      gRows.sort(function (a, b) { return Math.abs(a - cy0) - Math.abs(b - cy0); });
      outer:
      for (var ri2 = 0; ri2 < gRows.length; ri2++) {
        for (var ci2 = 0; ci2 < gCols.length; ci2++) {
          var gr = freeAt(gCols[ci2], gRows[ri2]);
          if (gr) { best = { x: gCols[ci2], y: gRows[ri2], rect: gr }; break outer; }
        }
      }
    }
    if (!best) {
      var x2 = cx0, y2 = Math.max(minY, cy0 - 2 * stepY);
      best = { x: x2, y: y2, rect: { l: x2 - wpx / 2, r: x2 + wpx / 2, t: y2 - hpx / 2, b: y2 + hpx / 2 } };
    }
    cast.floats.push({
      px: best.x, py: best.y, _rect: best.rect, text: txt, color: color, size: size, crit: !!opts.crit,
      t0: opts.t0 != null ? opts.t0 : T, dur: opts.dur || 1.05, rise: opts.rise == null ? 10 : opts.rise, stroke: opts.stroke || null
    });
  }

  function fireHit(T, h, seg) {
    var p = seg.plan, it = p.it;
    var bc2 = p.color2 || '#ffffff';
    var pct = h ? h.pct : p.perHitPct;
    if (h && h.finisher) {
      // fxBigBang의 큰 '펑!' 글자가 숫자에 가려지지 않게 그 자리를 먼저 예약
      var fxc = wx(p.g.shape === 'circle' ? 0 : p.scares[0].x);
      var fyc = wy(p.g.shape === 'circle' ? -p.g.cy : p.scares[0].y) - p.g.r * V.s * 0.55;
      cast._reserved = [{ l: fxc - 52, r: fxc + 52, t: fyc - 34, b: fyc + 26 }];
      cast._reservedUntil = T + 0.9;
    }
    p.scares.forEach(function (sc) {
      if (sc.over) return;
      sc.hitAt = T; sc.flash = 1; sc.shake = 1; sc.hitN++;
      /* v873 — 허수아비 피격 시각 넉백 제거: kx·ky 는 0 으로 고정(그리기 오프셋 없음) · 피격 반짝임(flash)·흔들림(shake)만 유지 */
      sc.kx = 0; sc.ky = 0;
      // 피해 숫자 — 화면 픽셀 기준 부채꼴·지그재그 슬롯(겹침 방지)
      var j = sc.numIdx++;
      var txt = pct == null ? '미확인' : fmt(pct * 10);
      var big = h && (h.finisher || h.big);
      // 동시에 뜨는 숫자가 많을수록 글자를 살짝 줄여 캔버스 안에 겹침 없이 다 들어가게
      var nLive = 0; for (var li = 0; li < p.scares.length; li++) { if (!p.scares[li].over) nLive++; }
      var totalFl = p.hCount * Math.max(1, nLive);
      var baseFs = Math.min(14.5, Math.max(11.5, V.s * 0.5));
      if (totalFl > 30) baseFs = 9.6; else if (totalFl > 20) baseFs = 10.8; else if (totalFl > 12) baseFs = 11.8;
      var fsize = baseFs + (big ? 4.2 : (pct != null && pct >= 100 ? (baseFs >= 12 ? 1.4 : 0.6) : 0));
      var ax = wx(sc.x + (sc.px || 0));
      var ay = wy(sc.y + (sc.py || 0) - 1.55) - (big ? 6 : 0);
      /* v837 — 도술별 세로 열(it.id): 같은 도술 숫자는 한 줄, 연계 단계가 다르면 옆 열 */
      var numCrit = !!(h && h.finisher) || p.crit;
      var numCol = (h && h.finisher) ? '#a8320f' : (p.crit ? '#a8431a' : fcolFill(p.color, p.color2));
      spawnFloat(T + (j % 3) * 0.012, ax, ay, txt, numCol, fsize,
        { crit: p.crit, dur: 1.15, rise: 10 + (big ? 8 : 0), key: it.id,
          stroke: numCrit ? 'rgba(255,244,214,0.98)' : 'rgba(22,26,38,0.86)' });
      // 타격 섬광·파편 (도술 색) — v988: 미니앱 전용 이펙트가 있는 도술은 그리지 않음(피격 반짝임·숫자는 유지)
      var colC = p.color;
      if (!vfxOn(p)) {
      if (p.F === 'ink') burstInk(sc.x + (sc.px || 0), sc.y + (sc.py || 0) - 0.8, 8, colC);
      else if (it.elem === 'ice' || p.pat === 'triple') burstShards(sc.x + (sc.px || 0), sc.y + (sc.py || 0) - 0.8, 7, bc2);
      else if (it.elem === 'fire' || it.elem === 'ghostfire' || p.F === 'meteor') burstEmbers(sc.x + (sc.px || 0), sc.y + (sc.py || 0) - 0.8, 8, colC);
      else if (it.elem === 'earth') burstDust(sc.x + (sc.px || 0), sc.y + (sc.py || 0) - 0.5, 4, '#a08a68');
      else if (p.F === 'ward' && (p.S === 'heal' || p.S === 'bless' || p.S === 'breeze' || p.S === 'endure')) burstPlus(sc.x + (sc.px || 0), sc.y + (sc.py || 0) - 0.9, 3, '#3E9C6A');
      else burstSparks(sc.x + (sc.px || 0), sc.y + (sc.py || 0) - 0.8, 6, colC, 0.85);
      burstSparks(sc.x + (sc.px || 0), sc.y + (sc.py || 0) - 0.8, 4, bc2, 0.6);
      if (p.S === 'quake' || p.S === 'collapse') burstDust(sc.x + (sc.px || 0), sc.y + (sc.py || 0), 4, '#b6a27f');
      // 매 타격 도술 색 피격 버스트 (세그먼트 기준 시각)
      var impR = (h && h.finisher) ? 1.25 : ((p.pat === 'single' || p.pat === 'lunge' || p.pat === 'cross') ? 0.82 : 0.54);
      cast.dyn.push({
        kind: 'impact', x: sc.x + (sc.px || 0), y: sc.y + (sc.py || 0) - 0.78, r: impR,
        color: (h && h.finisher) ? '#ff8a3c' : colC, c2: (h && h.finisher) ? '#ffe9a8' : bc2,
        soft: p.pat === 'cast' || p.F === 'ward' || p.F === 'aura' || p.pat === 'flurry',
        t: (h ? h.t : 0) + 0.001, dur: (h && h.finisher) ? 0.5 : 0.28, seg: seg.si
      });
      }
      applyHitEffects(p, h, sc, T);
    });
    cast.hitCount++;
    if (pct != null) { cast.sumPct += pct; cast.sumDmg += Math.round(pct * 10); }
    if (h && h.shake) { cast.shakeT = T; cast.shakeAmp = h.shake; }
    updateHud();
  }

  /* v810 — 회복 틱: 캐릭터 머리 위에 초록 +(공격력 대비 %) 숫자와 + 파티클 */
  function fireHeal(T, h, seg) {
    var p = seg.plan;
    var pct = h && h.pct != null ? h.pct : 0;
    var pos = castCasterPos(p, T - cast.T0 - seg.t0);
    var ax = wx(pos.x + 0.62), ay = wy(pos.y - 1.35) - 6;
    var txt = '+' + fmt(pct * 10);
    spawnFloat(T, ax, ay, txt, '#2f8a4a', Math.min(14, Math.max(11.5, V.s * 0.5)) + 1, { dur: 1.15, rise: 12 });
    burstPlus(pos.x, pos.y - 0.9, 4, '#3E9C6A');
    cast.healCount += 1; cast.healSum += pct;
    updateHud();
  }

  /* v3: 피격 시 상태이상 부여 (CC·둔화·6돌 침묵) + 자신 버프 */
  function addScareStatus(sc, st, T) {
    sc.statuses = sc.statuses || [];
    for (var i = 0; i < sc.statuses.length; i++) {
      if (sc.statuses[i].k === st.k) { sc.statuses[i].until = T + st.ms / 1000; sc.statuses[i].start = T; return; }
    }
    sc.statuses.push({ k: st.k, n: st.n, color: st.color, start: T, until: T + st.ms / 1000 });
  }
  function applyHitEffects(p, h, sc, T) {
    var b = p.beh; if (!b) return;
    var k = h ? h.k : 0, lastK = p.hits.length - 1;
    if (b.cc && b.cc.length && k === 0) {
      b.cc.forEach(function (c) { addScareStatus(sc, c, T); });
    }
    if (b.zone && b.zone.length && k === 0) {
      b.zone.forEach(function (c) { addScareStatus(sc, c, T); });
    }
    if (p.six && b.cc6 && b.cc6.length && k === lastK) {
      b.cc6.forEach(function (c) { addScareStatus(sc, c, T); });
    }
  }

  /* ========================================================================
     캔버스 그리기
     ====================================================================== */
  function resize() {
    if (!cv) return;
    var r = cv.getBoundingClientRect();
    if (r.width < 10) return;
    cssW = r.width; cssH = r.height;
    DPR = Math.min(window.devicePixelRatio || 1, 3);
    cv.width = Math.round(cssW * DPR); cv.height = Math.round(cssH * DPR);
    if (cast) fitViewPlans(cast.segs, cast.plan.it);
  }

  function drawAll(T) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    var bg = ctx.createLinearGradient(0, 0, cssW, cssH);
    bg.addColorStop(0, '#fdfbf5'); bg.addColorStop(0.5, '#f8f4ea'); bg.addColorStop(1, '#f3ecdd');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, cssW, cssH);
    // 수채 번짐 두 점
    wash(cssW * 0.18, cssH * 0.18, cssW * 0.55, 'rgba(200,190,160,0.14)');
    wash(cssW * 0.88, cssH * 0.82, cssW * 0.5, 'rgba(170,195,180,0.12)');

    drawGrid();
    if (!cast) return;
    var e = T - cast.T0;
    var p = cast.plan, eA = e - cast.segs[cast.active].t0;
    // 화면 흔들림 (환상술 막타 '펑!' · 메테오 5연타)
    var shx = 0, shy = 0;
    if (cast.shakeT != null) {
      var sd = T - cast.shakeT;
      if (sd >= 0 && sd < 0.62) {
        var amp = cast.shakeAmp * Math.pow(1 - sd / 0.62, 2);
        shx = Math.sin(T * 97) * amp; shy = Math.cos(T * 83) * amp * 0.8;
      }
    }
    ctx.save(); ctx.translate(shx, shy);
    drawRange(p, T);
    /* v988 — html.ui2 전용: 미니앱 56종 전용 이펙트(뒤 레이어 = 허수아비·시전자보다 아래) + 허수아비 넉백 */
    var vfxM = vfxMod();
    var vfxKnock = null;
    if (vfxM) {
      if (vfxOn(p)) { p.scares.forEach(function (sc) { sc.px = 0; sc.py = 0; }); }
      cast.segs.forEach(function (seg, si) {
        var es = e - seg.t0; if (es < 0) return;
        if (!vfxOn(seg.plan)) return;
        var nx = (si + 1 < cast.segs.length) ? cast.segs[si + 1].t0 : null;
        var r = vfxCall(vfxM, 'back', seg, es, e, si, nx, T);
        if (r && r.knock) { vfxKnock = r.knock; }
      });
      if (vfxKnock) {
        p.scares.forEach(function (sc, i) { var k = vfxKnock[i]; if (k) { sc.px = k.x; sc.py = k.y; } });
      }
    }
    // 바닥 fx 먼저(지대·원) — 시작된 모든 세그먼트 (v988: 미니앱 전용 이펙트가 있는 도술은 예전 공용 도형을 건너뜀)
    cast.segs.forEach(function (seg, si) {
      var es = e - seg.t0; if (es < 0) return;
      if (vfxM && vfxOn(seg.plan)) return;
      drawFxList(seg.plan, es, T, ['ward', 'circleGlow', 'scorch', 'meteorWarn', 'groundRing', 'wardPulse', 'barrier', 'blades', 'spiral', 'lantern', 'circle', 'harmony', 'aura', 'roar', 'landShock', 'dustPuff', 'teleportPuff', 'suction'], null, si);
    });
    drawScarecrows(p, T);
    drawCaster(p, T, eA);
    /* v810 — 체력 지속 회복 버프 표시 (캐릭터 위 남은 시간) */
    cast.segs.forEach(function (seg, si) {
      var esB = e - seg.t0; if (esB < 0) return;
      var bf = seg.plan.buff;
      if (bf && esB >= bf.t0 && esB < bf.t0 + bf.dur) {
        var leftB = bf.t0 + bf.dur - esB;
        pill('♻ ' + (bf.label || '체력 지속 회복') + ' ' + leftB.toFixed(1) + '초', 8, cssH - 10, '#2f8a4a', 'left');
      }
    });
    /* v811 — 조건부 버프 안내 (조건 미충족 상태에서는 배지 대신 안내만) */
    cast.segs.forEach(function (seg, si) {
      var esN = e - seg.t0; if (esN < 0) return;
      var cn = seg.plan.condNotes;
      if (cn && cn.length) { pill('※ ' + cn.join(' · '), 8, cssH - 10, '#6b7280', 'left'); }
    });
    cast.segs.forEach(function (seg, si) {
      var es = e - seg.t0; if (es < 0) return;
      if (vfxM && vfxOn(seg.plan)) {   /* v988 — 앞 레이어(허수아비·시전자 위) */
        vfxCall(vfxM, 'front', seg, es, e, si, (si + 1 < cast.segs.length) ? cast.segs[si + 1].t0 : null, T);
        return;
      }
      drawFxList(seg.plan, es, T, null, true, si);   // 나머지 fx(공중·타격)
    });
    drawParts(T);
    drawFloats(T);
    // '펑!' 막타 글자는 숫자 위에 확실히 보이도록 마지막에 그린다 (v988: 미니앱 전용 이펙트 도술은 제외)
    cast.segs.forEach(function (seg, si) {
      var es = e - seg.t0; if (es < 0) return;
      if (vfxM && vfxOn(seg.plan)) return;
      for (var bi = 0; bi < seg.plan.fx.length; bi++) {
        var bf = seg.plan.fx[bi];
        if (bf.kind === 'bigBang' && es >= bf.t && es <= bf.t + bf.dur) drawFx(bf, es - bf.t, T);
      }
    });
    ctx.restore();
    drawZoneTimer(p, eA);
    drawScaleBar();
  }

  /* v3: 지대(장판) 유지 시간 진행 바 — 캔버스 상단 */
  function drawZoneTimer(p, e) {
    if (!p || !p.wardDur || p.wardStart == null) return;
    var t0 = p.wardStart, t1 = p.wardStart + p.wardDur;
    if (e < t0 || e > t1 + 0.9) return;
    var done = e >= t1;
    var u = clamp((e - t0) / p.wardDur, 0, 1);
    var w = Math.min(236, cssW - 96), h = 20, x = (cssW - w) / 2, y = 39;
    ctx.save();
    ctx.globalAlpha = done ? clamp(1 - (e - t1) / 0.9, 0, 1) : 1;
    ctx.fillStyle = 'rgba(255,253,247,0.94)'; roundRect(x, y, w, h, 10); ctx.fill();
    ctx.save(); roundRect(x, y, w, h, 10); ctx.clip();
    ctx.fillStyle = rgba(p.color, 0.24); ctx.fillRect(x, y, w * u, h);
    ctx.restore();
    ctx.strokeStyle = rgba(p.color, 0.58); ctx.lineWidth = 1; roundRect(x, y, w, h, 10); ctx.stroke();
    ctx.font = '800 10.5px Pretendard, "Noto Sans KR", sans-serif';
    ctx.fillStyle = '#1e2436'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(done ? '장판 종료' : ('장판 유지 ' + p.wardDur.toFixed(1) + '초'), x + 9, y + h / 2 + 0.5);
    ctx.textAlign = 'right';
    ctx.fillStyle = done ? '#4f5a69' : '#1f6356';
    ctx.fillText(done ? '완료' : ('남은 ' + Math.max(0, t1 - e).toFixed(1) + '초'), x + w - 9, y + h / 2 + 0.5);
    ctx.restore();
  }

  function wash(x, y, r, col) {
    var gr = ctx.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function drawGrid() {
    var step = 1;
    var xw0 = Math.floor((0 - V.ox) / V.s), xw1 = Math.ceil((cssW - V.ox) / V.s);
    var yw0 = Math.floor((0 - V.oy) / V.s), yw1 = Math.ceil((cssH - V.oy) / V.s);
    ctx.lineWidth = 1;
    for (var ix = xw0; ix <= xw1; ix++) {
      var X = Math.round(wx(ix)) + 0.5, major = (ix % 5 === 0);
      ctx.strokeStyle = major ? 'rgba(31,59,44,0.13)' : 'rgba(31,59,44,0.065)';
      ctx.beginPath(); ctx.moveTo(X, 0); ctx.lineTo(X, cssH); ctx.stroke();
    }
    for (var iy = yw0; iy <= yw1; iy++) {
      var Y = Math.round(wy(iy)) + 0.5, major2 = (iy % 5 === 0);
      ctx.strokeStyle = major2 ? 'rgba(31,59,44,0.13)' : 'rgba(31,59,44,0.065)';
      ctx.beginPath(); ctx.moveTo(0, Y); ctx.lineTo(cssW, Y); ctx.stroke();
    }
  }

  function pill(text, x, y, color, align) {
    ctx.save();
    ctx.font = '700 11px Pretendard, "Noto Sans KR", sans-serif';
    var w = ctx.measureText(text).width + 14, h = 19;
    var px = align === 'center' ? x - w / 2 : (align === 'right' ? x - w : x), py = Math.max(64, Math.min(cssH - h - 4, y - h + 2));
    ctx.fillStyle = 'rgba(255,253,247,0.90)';
    ctx.strokeStyle = rgba(color, 0.5); ctx.lineWidth = 1;
    roundRect(px, py, w, h, 9.5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2f3749'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(text, px + 7, py + h / 2 + 0.5);
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  function drawRange(p, T) {
    var g = p.g, col = p.color;
    ctx.save();
    if (g.shape === 'circle') {
      var X = wx(g.cx || 0), Y = wy(-g.cy), R = g.r * V.s;
      /* v874 공간 결계는 결계의 금빛 원형 링(r×M)이 곧 범위 원이라 점선 원·반경선은 겹치지 않게 생략 */
      if (!(p.it && p.it.sub === 'barrier')) {
        ctx.fillStyle = rgba(col, 0.055);
        ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba(col, 0.62); ctx.lineWidth = 1.5; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -T * 14;
        ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        // 반경 표시선
        ctx.strokeStyle = rgba(col, 0.4); ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + R * 0.707, Y - R * 0.707); ctx.stroke(); ctx.setLineDash([]);
      }
      var topY = Y - R; p.scares.forEach(function (sc) { topY = Math.min(topY, wy(sc.y) - 1.62 * V.s); });
      pill(rangeLabel(p.it, g, p.six), X, topY - 4, col, 'center');
    } else if (g.shape === 'rect') {
      var cy = -g.cy, X1 = wx(-g.w / 2), X2 = wx(g.w / 2), Y1 = wy(cy - g.l / 2), Y2 = wy(cy + g.l / 2);
      ctx.fillStyle = rgba(col, 0.055); ctx.fillRect(X1, Y1, X2 - X1, Y2 - Y1);
      ctx.strokeStyle = rgba(col, 0.62); ctx.lineWidth = 1.5; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -T * 14;
      ctx.strokeRect(X1, Y1, X2 - X1, Y2 - Y1); ctx.setLineDash([]);
      pill(rangeLabel(p.it, g, p.six), wx(0), Y1 - 4, col, 'center');
    } else if (g.shape === 'single') {
      var sc = p.scares[0];
      ctx.strokeStyle = rgba(col, 0.55); ctx.lineWidth = 1.4; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.arc(wx(sc.x), wy(sc.y), 0.62 * V.s, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      pill(rangeLabel(p.it, g, p.six), wx(sc.x), 59, col, 'center');
    } else if (g.shape === 'self') {
      ctx.strokeStyle = rgba(col, 0.55); ctx.lineWidth = 1.4; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.arc(wx(0), wy(-0.7), 0.95 * V.s, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      pill(rangeLabel(p.it, g, p.six), wx(0), 59, col, 'center');
    } else {
      var sc2 = p.scares[0];
      ctx.strokeStyle = rgba(col, 0.5); ctx.lineWidth = 1.4; ctx.setLineDash([3, 5]);
      ctx.beginPath(); ctx.arc(wx(sc2.x), wy(sc2.y), 1.0 * V.s, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      pill(rangeLabel(p.it, g, p.six), wx(sc2.x), 59, col, 'center');
    }
    ctx.restore();
  }

  /* ---------- 허수아비 ---------- */
  var frameDt = 0.016;
  function drawScarecrows(p, T) {
    var list = p.scares.slice().sort(function (a, b) { return a.y - b.y; });
    list.forEach(function (sc) {
      sc.flash = Math.max(0, sc.flash - 0.045);
      sc.shake = Math.max(0, sc.shake - 0.04);
      /* v873 — 시각 넉백 제거: kx·ky 고정 0 · 밀림 속도·용수철 물리 삭제 */
      if (sc.kx == null) { sc.kx = 0; sc.ky = 0; }
      sc.kx = 0; sc.ky = 0;
      drawScarecrow(sc, p, T);
    });
  }

  function drawScarecrow(sc, p, T) {
    var X = wx(sc.x + (sc.px || 0)), Y = wy(sc.y + (sc.py || 0));
    var k = V.s, H = Math.max(32, 1.52 * k);
    var shake = Math.sin(T * 62) * sc.shake * Math.min(5, k * 0.14);
    var tilt = Math.sin(T * 58) * sc.shake * 0.09;
    ctx.save();
    // 그림자 (원래 위치에 남음)
    ctx.fillStyle = 'rgba(30,36,54,0.13)';
    ctx.beginPath(); ctx.ellipse(wx(sc.x + (sc.px || 0)), wy(sc.y + (sc.py || 0)) + 2, H * 0.30, H * 0.085, 0, 0, TAU); ctx.fill();
    ctx.translate(X + shake, Y);
    ctx.rotate(tilt);
    var c2s = p.color2 || '#ffffff';
    var wood = '#8a6a45', straw = sc.flash > 0.4 ? mixHex('#ffe0a8', c2s, 0.45) : '#d8b468', cloth = sc.flash > 0.4 ? mixHex('#fff3d4', c2s, 0.55) : '#f1dfb6', hat = '#c79b45';
    // 기둥
    ctx.strokeStyle = wood; ctx.lineWidth = Math.max(1.6, H * 0.045); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -H * 0.46); ctx.lineTo(0, 0); ctx.stroke();
    // 팔
    ctx.beginPath(); ctx.moveTo(-H * 0.30, -H * 0.56); ctx.lineTo(H * 0.30, -H * 0.56); ctx.stroke();
    // 팔 끝 밀짚
    ctx.strokeStyle = '#e3c27a'; ctx.lineWidth = Math.max(1, H * 0.018);
    for (var s = -1; s <= 1; s += 2) {
      for (var j = 0; j < 3; j++) {
        ctx.beginPath(); ctx.moveTo(s * H * 0.30, -H * 0.56);
        ctx.lineTo(s * H * (0.36 + 0.02 * j), -H * (0.50 + 0.05 * j)); ctx.stroke();
      }
    }
    // 몸통(삼각 옷)
    ctx.fillStyle = straw;
    ctx.beginPath(); ctx.moveTo(-H * 0.17, -H * 0.62); ctx.lineTo(H * 0.17, -H * 0.62);
    ctx.lineTo(H * 0.15, -H * 0.23); ctx.lineTo(-H * 0.15, -H * 0.23); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(110,80,40,.5)'; ctx.lineWidth = Math.max(1, H * 0.018); ctx.stroke();
    // 밀짚 밑단
    ctx.strokeStyle = '#e3c27a'; ctx.lineWidth = Math.max(1, H * 0.016);
    for (var q = -2; q <= 2; q++) { ctx.beginPath(); ctx.moveTo(q * H * 0.055, -H * 0.25); ctx.lineTo(q * H * 0.06 + (q % 2 ? 1.5 : -1.5), -H * 0.16); ctx.stroke(); }
    // 머리
    ctx.fillStyle = cloth;
    ctx.beginPath(); ctx.arc(0, -H * 0.76, H * 0.135, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(110,80,40,.5)'; ctx.lineWidth = Math.max(1, H * 0.018); ctx.stroke();
    // 눈
    ctx.fillStyle = '#4a3a26';
    ctx.beginPath(); ctx.arc(-H * 0.05, -H * 0.775, Math.max(1.1, H * 0.017), 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(H * 0.05, -H * 0.775, Math.max(1.1, H * 0.017), 0, TAU); ctx.fill();
    // 입
    ctx.strokeStyle = '#4a3a26'; ctx.lineWidth = Math.max(1, H * 0.016);
    ctx.beginPath(); ctx.moveTo(-H * 0.045, -H * 0.715); ctx.lineTo(H * 0.045, -H * 0.715); ctx.stroke();
    // 삿갓
    ctx.fillStyle = hat;
    ctx.beginPath(); ctx.moveTo(-H * 0.22, -H * 0.845); ctx.lineTo(H * 0.22, -H * 0.845); ctx.lineTo(0, -H * 1.03); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(110,80,40,.5)'; ctx.lineWidth = Math.max(1, H * 0.016); ctx.stroke();
    // 띠
    ctx.strokeStyle = '#b4398e'; ctx.lineWidth = Math.max(1.2, H * 0.03);
    ctx.beginPath(); ctx.moveTo(-H * 0.135, -H * 0.865); ctx.lineTo(H * 0.135, -H * 0.865); ctx.stroke();
    // 피격 섬광 (도술 색 + 보조색)
    if (sc.flash > 0.05) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = sc.flash * 0.68;
      var gr = ctx.createRadialGradient(0, -H * 0.68, 0, 0, -H * 0.68, H * 1.08);
      gr.addColorStop(0, rgba(p.color2 || '#ffffff', 0.95)); gr.addColorStop(0.42, rgba(p.color, 0.78)); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, -H * 0.68, H * 1.08, 0, TAU); ctx.fill();
      if (sc.flash > 0.32) {
        ctx.globalAlpha = (sc.flash - 0.32) * 1.25;
        ctx.strokeStyle = rgba(p.color2 || '#ffffff', 0.9); ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.arc(0, -H * 0.62, H * (0.52 + (1 - sc.flash) * 1.05), 0, TAU); ctx.stroke();
        ctx.strokeStyle = rgba(p.color, 0.85); ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.arc(0, -H * 0.62, H * (0.36 + (1 - sc.flash) * 0.7), 0, TAU); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    }
    ctx.restore();
    drawScareStatus(sc, p, T, H, X, Y);
    // '대상 수 초과' 표시
    if (sc.over) {
      ctx.save();
      ctx.font = '700 10px Pretendard, sans-serif';
      var tw = ctx.measureText('대상 수 초과').width + 10;
      ctx.fillStyle = 'rgba(107,114,128,.92)'; roundRect(X - tw / 2, Y - H - 22, tw, 16, 8); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('대상 수 초과', X, Y - H - 13.6);
      ctx.restore();
    }
  }

  /* ---------- 시전자 (도술 패턴별 공격 모션) ---------- */
  function castCasterPos(p, e) {
    var pos = { x: 0, y: 0 };
    if (p.move) {
      var m = p.move;
      var t = clamp((e - m.t0) / m.dur, 0, 1);
      var u = easeOutCubic(t);
      var mx0 = m.x0 || 0, my0 = m.y0 || 0;
      pos.x = mx0 + (m.x - mx0) * u; pos.y = my0 + (m.y - my0) * u;
    }
    return pos;
  }

  /* 패턴별 캐릭터 포즈: 앞뒤 찌르기·몸 기울이기·좌우 교차·회전·돌진·위로 솟기 */
  function casterPose(p, e) {
    var pose = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1, lift: 0, alpha: 1, spin: 0, lean: 0 };
    var mot = p.mot || {};
    var dirx = mot.dirx || 0, diry = mot.diry || -1;
    var h0 = mot.hit0 != null ? mot.hit0 : 0.2;
    var h1 = mot.hit1 != null ? mot.hit1 : h0;
    var pat = p.pat;
    var seq = mot.seq || [h0];
    function pulse(t, t0, d) { var u = clamp((t - t0) / d, 0, 1); return Math.sin(u * Math.PI); }
    if (p.move) {
      var mv = clamp((e - p.move.t0) / p.move.dur, 0, 1);
      pose.lean = (1 - mv) * 0.16 * (p.move.y < 0 ? -1 : 1);
      if (e >= p.move.t0 && e <= p.move.t0 + p.move.dur) pose.alpha = 0.52 + 0.48 * mv;
    }
    if (pat === 'single' || pat === 'lunge') {
      var u = pulse(e, h0 - 0.07, 0.38);
      var dist = pat === 'lunge' ? 1.05 : (p.S === 'thrust' ? 0.55 : 0.38);
      pose.dx = dirx * dist * u; pose.dy = diry * dist * u;
      pose.rot = (diry < 0 ? 1 : -1) * 0.15 * u;
      pose.sx = 1 + 0.11 * u; pose.sy = 1 - 0.06 * u;
      if (p.S === 'thrust') { pose.sx = 1 + 0.17 * u; pose.sy = 1 - 0.10 * u; }
    } else if (pat === 'double') {
      for (var i = 0; i < 2; i++) {
        var u2 = pulse(e, seq[Math.min(i, seq.length - 1)] - 0.05, 0.24);
        var side = (i === 0 ? -1 : 1);
        pose.dx += dirx * 0.32 * u2 + (-diry) * side * 0.28 * u2;
        pose.dy += diry * 0.32 * u2 + (dirx) * side * 0.28 * u2;
        pose.rot += side * 0.18 * u2;
        pose.sx += 0.06 * u2; pose.sy -= 0.03 * u2;
      }
    } else if (pat === 'triple') {
      for (var i3 = 0; i3 < 3; i3++) {
        var u3 = pulse(e, seq[Math.min(i3, seq.length - 1)] - 0.04, 0.2);
        var s3 = i3 - 1;
        pose.dx += dirx * 0.34 * u3 + (-diry) * s3 * 0.16 * u3;
        pose.dy += diry * 0.34 * u3 + (dirx) * s3 * 0.16 * u3;
        pose.rot += s3 * 0.11 * u3;
        pose.sx += 0.07 * u3; pose.sy -= 0.04 * u3;
      }
    } else if (pat === 'flurry') {
      if (e > h0 - 0.08 && e < h1 + 0.36) {
        var k = (e - h0);
        var env = clamp((e - (h0 - 0.08)) / 0.1, 0, 1) * clamp((h1 + 0.36 - e) / 0.25, 0, 1);
        pose.dx = dirx * 0.36 * env + (-diry) * Math.sin(k * 34) * 0.22 * env;
        pose.dy = diry * 0.36 * env + (dirx) * Math.sin(k * 34) * 0.22 * env;
        pose.rot = Math.sin(k * 27) * 0.17 * env;
        pose.sx = 1 + 0.08 * env; pose.sy = 1 - 0.05 * env;
      }
    } else if (pat === 'cross') {
      for (var ic = 0; ic < Math.min(2, seq.length); ic++) {
        var uc = pulse(e, seq[ic] - 0.05, 0.26);
        pose.rot += (ic === 0 ? -1 : 1) * 0.26 * uc;
        pose.dx += dirx * 0.30 * uc; pose.dy += diry * 0.30 * uc;
        pose.sx += 0.05 * uc;
      }
    } else if (pat === 'spin') {
      if (e > h0 - 0.12 && e < h1 + 0.32) {
        var env2 = clamp((e - (h0 - 0.12)) / 0.12, 0, 1) * clamp((h1 + 0.32 - e) / 0.22, 0, 1);
        pose.spin = (e - h0) * TAU * 1.9;
        pose.sx = Math.cos(pose.spin);
        if (Math.abs(pose.sx) < 0.18) pose.sx = pose.sx < 0 ? -0.18 : 0.18;
        pose.dy = -0.10 * env2; pose.lift = 0.12 * env2;
      }
    } else if (pat === 'dash') {
      if (p.move) {
        var mv2 = clamp((e - p.move.t0) / p.move.dur, 0, 1);
        pose.rot = (p.move.y < 0 ? -1 : 1) * 0.22 * Math.sin(mv2 * Math.PI);
        if (e > p.move.t0 + p.move.dur && e < p.move.t0 + p.move.dur + 0.36) {
          var ld = pulse(e, p.move.t0 + p.move.dur, 0.3);
          pose.sy = 1 - 0.17 * ld; pose.sx = 1 + 0.13 * ld;
        }
      }
    } else {
      /* 원거리·장판·치유·버프·묵 — 시전하며 위로 솟아오르고 반짝임 */
      var rise = pulse(e, 0, Math.max(0.5, (mot.windup || 0.3) + 0.35));
      pose.lift = 0.15 * rise;
      pose.sy = 1 + 0.055 * rise; pose.sx = 1 - 0.028 * rise;
      if (pat === 'projectile' || pat === 'chainlight' || pat === 'wave' || pat === 'burst' || pat === 'fire' || pat === 'ground' || pat === 'skyfall' || pat === 'meteor' || pat === 'spiral' || pat === 'prison' || pat === 'chain') {
        var rec = pulse(e, (mot.hit0 || 0.2) - 0.12, 0.3);
        pose.dx += dirx * 0.15 * rec; pose.dy += diry * 0.15 * rec;
        pose.rot += (diry < 0 ? 1 : -1) * 0.08 * rec;
      }
      if (pat === 'ink') {
        pose.rot += Math.sin(e * 9) * 0.11 * rise;
        pose.dx += -diry * Math.sin(e * 7) * 0.10 * rise;
        pose.dy += dirx * Math.sin(e * 7) * 0.10 * rise;
      }
      if (pat === 'roar' || pat === 'barrier') { pose.sy += 0.04 * rise; pose.rot = Math.sin(e * 18) * 0.03; }
    }
    return pose;
  }

  /* 발밑 시전 오라·차오르는 빛기둥·별가루 */
  function drawCastAura(p, X, Y, H, W, T, a) {
    var c1 = p.color, c2 = p.color2 || '#ffffff';
    var R = W * 1.2;
    ctx.save();
    ctx.globalAlpha = a * 0.88;
    var gr = ctx.createRadialGradient(X, Y, 0, X, Y, R * 0.9);
    gr.addColorStop(0, rgba(c1, 0.3)); gr.addColorStop(0.65, rgba(c1, 0.11)); gr.addColorStop(1, rgba(c1, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(X, Y + 1, R * 0.9, R * 0.34, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(c1, 0.9); ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(X, Y + 1, R * 0.78, R * 0.28, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(c2, 0.85); ctx.lineWidth = 1.5; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -T * 30;
    ctx.beginPath(); ctx.ellipse(X, Y + 1, R * 0.55, R * 0.2, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.lineCap = 'round';
    for (var i = 0; i < 6; i++) {
      var ox = (i - 2.5) * R * 0.22, ph = ((T * 1.4 + i * 0.19) % 1);
      ctx.globalAlpha = a * (1 - ph) * 0.72;
      ctx.strokeStyle = rgba(i % 2 ? c2 : c1, 0.85); ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(X + ox, Y - ph * H * 1.15); ctx.lineTo(X + ox, Y - ph * H * 1.15 - H * 0.24); ctx.stroke();
    }
    for (var s = 0; s < 5; s++) {
      var sa = s * 1.37 + T * 0.8, sr = R * (0.45 + 0.25 * ((s * 7) % 3) / 2), sy = Y - ((T * 0.9 + s * 0.27) % 1) * H * 1.05;
      var sx = X + Math.cos(sa) * sr;
      ctx.globalAlpha = a * 0.85;
      ctx.fillStyle = s % 2 ? c2 : c1;
      ctx.beginPath();
      for (var q = 0; q < 4; q++) { var qa = q * Math.PI / 2; var rr = q % 2 ? 1.4 : 4; ctx.lineTo(sx + Math.cos(qa) * rr, sy + Math.sin(qa) * rr); }
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  /* 도술 색 무기 궤적 — 캐릭터 손에서 공격 방향으로 휘둘러지는 호 */
  function drawWeaponTrail(p, e, X, Y, H, W, T) {
    var mot = p.mot || {};
    var seq = mot.seq || [];
    if (!seq.length) return;
    var dirx = mot.dirx || 0, diry = mot.diry || -1;
    var pat = p.pat;
    var c1 = p.color, c2 = p.color2 || '#ffffff';
    var active = 0, side = 0, len = 0.95;
    if (pat === 'single' || pat === 'lunge') {
      var h0 = seq[0]; var u = clamp((e - (h0 - 0.08)) / 0.32, 0, 1); active = Math.sin(u * Math.PI); len = p.S === 'thrust' ? 1.7 : 1.2;
    } else if (pat === 'double' || pat === 'triple' || pat === 'flurry' || pat === 'cross' || pat === 'spin') {
      var capN = pat === 'flurry' ? 8 : 3;
      for (var i = 0; i < Math.min(seq.length, capN); i++) {
        var u2 = clamp((e - (seq[i] - 0.05)) / (pat === 'flurry' ? 0.18 : 0.25), 0, 1);
        var a2 = Math.sin(u2 * Math.PI);
        if (a2 > active) { active = a2; side = (i % 2 ? 1 : -1) * (i + 1) * 0.34; }
      }
      len = pat === 'spin' ? 1.3 : 1.2;
    } else return;
    if (active < 0.05) return;
    ctx.save();
    ctx.lineCap = 'round';
    var baseAng = Math.atan2(diry, dirx);
    var a0 = baseAng + side - 0.58, a1 = baseAng + side + 0.58;
    var R = len * V.s * 0.75;
    var px = X + dirx * W * 0.05, py = Y - H * 0.5;
    ctx.strokeStyle = rgba(c1, 0.28 * active); ctx.lineWidth = 15;
    ctx.beginPath(); ctx.arc(px, py, R, a0, a1); ctx.stroke();
    ctx.strokeStyle = rgba(c1, 0.95 * active); ctx.lineWidth = 5.5;
    ctx.beginPath(); ctx.arc(px, py, R, a0, a1); ctx.stroke();
    ctx.strokeStyle = rgba(c2, 0.95 * active); ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(px, py, R, a0 + 0.2, a1); ctx.stroke();
    // 칼날 직선
    var tx = px + Math.cos(baseAng + side) * R, ty = py + Math.sin(baseAng + side) * R;
    ctx.strokeStyle = rgba(c2, 0.9 * active); ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(px + Math.cos(baseAng + side) * R * 0.35, py + Math.sin(baseAng + side) * R * 0.35); ctx.lineTo(tx, ty); ctx.stroke();
    for (var k = 0; k < 4; k++) {
      var aa = baseAng + side + (k - 1.5) * 0.3;
      ctx.fillStyle = rgba(k % 2 ? c2 : c1, 0.7 * active);
      ctx.beginPath(); ctx.arc(px + Math.cos(aa) * R * (0.9 + 0.12 * (k % 2)), py + Math.sin(aa) * R * 0.9 - 3, 2 + (k % 2), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawCaster(p, T, e) {
    var pos = castCasterPos(p, e);
    var pose = casterPose(p, e);
    /* v982 — 시트 B안 스프라이트가 그려지는 경우에는 동작마다 다른 절차적 포즈(흔들림·기울기·솟기)를 끄고
       실제 AI 스프라이트 동작을 그대로 보여 줍니다.
       v984 — 시트 B안은 영상 도술(SD_MAP)에만 적용: 영상 없는 도술은 '기존 도령' 토글과 똑같이 절차적 포즈 그대로 그립니다 */
    var sd = sdActive() && sdCurMapped();
    if (sd) { pose.dx = 0; pose.dy = 0; pose.rot = 0; pose.lean = 0; pose.sx = 1; pose.sy = 1; pose.lift = 0; }
    var X = wx(pos.x + pose.dx), Y = wy(pos.y + pose.dy) - pose.lift * V.s;
    var k = V.s;
    var im = IMG.char;
    var H = Math.max(42, 1.95 * k), W = H * (im ? (im.naturalWidth / im.naturalHeight) : 0.62);
    /* v834 — 쌍검 가르기·재돌진: 도착(0.18)부터 해제 섬광 직전(0.78)까지 푸른·하늘빛 발광 실루엣(쌍검 포즈) */
    var tOn = !!(p.twinHold && e >= p.twinHold.t0 && e < p.twinHold.t1);
    var tA = tOn ? Math.min(1, (e - p.twinHold.t0) / 0.05) * Math.min(1, Math.max(0, (p.twinHold.t1 - e) / 0.05)) : 0;
    // 그림자
    var shScale = 1 - pose.lift * 1.1;
    ctx.fillStyle = 'rgba(30,36,54,0.18)';
    ctx.beginPath(); ctx.ellipse(wx(pos.x + pose.dx * 0.5), wy(pos.y + pose.dy * 0.5) + 2, W * 0.30 * shScale, H * 0.055 * shScale, 0, 0, TAU); ctx.fill();
    if (tA > 0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      var tgGlow = ctx.createRadialGradient(X, Y - H * 0.5, 0, X, Y - H * 0.5, W * 1.15);
      tgGlow.addColorStop(0, rgba('#7fd2ff', 0.46 * tA)); tgGlow.addColorStop(0.5, rgba('#4aa8f0', 0.26 * tA)); tgGlow.addColorStop(1, rgba('#4aa8f0', 0));
      ctx.fillStyle = tgGlow; ctx.beginPath(); ctx.arc(X, Y - H * 0.5, W * 1.15, 0, TAU); ctx.fill();
      ctx.restore();
    }

    // 시전 오라 (차지 중 + 지속 시전 중)
    var mot = p.mot || {};
    var wind = mot.windup || 0.25, total = mot.total || 1.2;
    var castingForm = (p.pat === 'cast' || p.pat === 'ink' || p.pat === 'projectile' || p.pat === 'ward' || p.pat === 'aura' || p.pat === 'barrier' || p.pat === 'roar' || p.pat === 'lantern' || p.pat === 'burst' || p.pat === 'skyfall' || p.pat === 'meteor' || p.pat === 'chainlight' || p.pat === 'chain' || p.pat === 'wave' || p.pat === 'ground' || p.pat === 'fire' || p.pat === 'spiral' || p.pat === 'blades' || p.pat === 'prison' || p.pat === 'illusion');
    var auraA = 0;
    if (e < wind + 0.32) auraA = clamp(e / Math.max(0.08, wind * 0.72), 0, 1) * (0.58 + 0.2 * Math.sin(T * 11));
    else if (castingForm && e < Math.min(Math.max(total, 0.9), 1.8)) auraA = 0.44 + 0.14 * Math.sin(T * 9);
    if (auraA > 0.02 && !tOn && !vfxOn(p)) drawCastAura(p, wx(pos.x + pose.dx), wy(pos.y + pose.dy), H, W, T, auraA);

    // 돌진 잔상 + 속도선 (v834: 쌍검 가르기는 흰 고스트 실루엣을 fx 로 따로 그립니다)
    if (p.move && !p.twinHold && e >= p.move.t0 && e <= p.move.t0 + p.move.dur + 0.4) {
      for (var gi = 1; gi <= 4; gi++) {
        var tt = clamp((e - p.move.t0) / p.move.dur, 0, 1) - gi * 0.11;
        if (tt < 0) continue;
        var uu = easeOutCubic(tt);
        var GX = wx((p.move.x0 || 0) + (p.move.x - (p.move.x0 || 0)) * uu), GY = wy((p.move.y0 || 0) + (p.move.y - (p.move.y0 || 0)) * uu);
        ctx.save(); ctx.globalAlpha = 0.28 - gi * 0.052;
        var gg = ctx.createRadialGradient(GX, GY - H * 0.55, 0, GX, GY - H * 0.55, H * 0.78);
        gg.addColorStop(0, rgba(gi % 2 ? (p.color2 || p.color) : p.color, 0.62)); gg.addColorStop(1, rgba(p.color, 0));
        ctx.fillStyle = gg; ctx.beginPath(); ctx.ellipse(GX, GY - H * 0.5, W * 0.56, H * 0.62, 0, 0, TAU); ctx.fill();
        if (im) ctx.drawImage(im, GX - W / 2, GY - H, W, H);
        ctx.restore();
      }
      var spd = 1 - clamp((e - p.move.t0) / (p.move.dur + 0.18), 0, 1);
      if (spd > 0.05) {
        ctx.save(); ctx.lineCap = 'round';
        var x1 = wx(p.move.x0 || 0), y1 = wy(p.move.y0 || 0) - H * 0.5, x2 = wx(p.move.x), y2 = wy(p.move.y) - H * 0.5;
        for (var s = 0; s < 5; s++) {
          var off = (s - 2) * W * 0.22;
          ctx.strokeStyle = rgba(s % 2 ? (p.color2 || p.color) : p.color, 0.55 * spd); ctx.lineWidth = 1.8;
          ctx.beginPath(); ctx.moveTo(lerp(x1, x2, 0.55 + 0.1 * (s % 2)), lerp(y1, y2, 0.55) + off); ctx.lineTo(x2 + (x2 - x1) * 0.09, y2 + off); ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 은신·회피: 반투명
    var isStealth = (p.F === 'aura' && p.S === 'stealth') || p.S === 'evade';
    var alpha = (isStealth ? 0.42 : 1) * pose.alpha;
    var bob = Math.sin(T * 2.2) * 1.0;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(X, Y - bob);
    ctx.rotate(pose.rot + pose.lean);
    if (pose.sx !== 1 || pose.sy !== 1) ctx.scale(pose.sx, pose.sy);
    if (tA > 0) {
      /* v834 — 푸른·하늘빛 발광 실루엣(쌍검 포즈) */
      var silB = charSil2('#7ccfff');
      if (silB) {
        ctx.drawImage(silB, -W / 2, -H, W, H);
        var silW = charSil2('#ffffff');
        if (silW) {
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = alpha * (0.18 + 0.07 * Math.sin(T * 15)) * tA;
          ctx.drawImage(silW, -W / 2, -H, W, H);
          ctx.restore();
        }
        ctx.lineCap = 'round';
        for (var bk = 0; bk < 2; bk++) {
          var by0 = -H * (0.46 + bk * 0.06), bx0 = W * 0.02, bx1 = W * (0.78 + bk * 0.18), by1 = -H * (0.56 + bk * 0.085);
          ctx.strokeStyle = rgba('#6dc7ff', 0.78 * tA); ctx.lineWidth = Math.max(2.2, W * 0.11);
          ctx.beginPath(); ctx.moveTo(bx0, by0); ctx.lineTo(bx1, by1); ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * tA) + ')'; ctx.lineWidth = Math.max(1.2, W * 0.045);
          ctx.beginPath(); ctx.moveTo(bx0, by0); ctx.lineTo(bx1, by1); ctx.stroke();
        }
      } else { ctx.fillStyle = '#6dc7ff'; ctx.beginPath(); ctx.arc(0, -H * 0.5, H * 0.32, 0, TAU); ctx.fill(); }
    } else if (sd && sdDrawChar(p, e)) {
      /* v982 — 시트 B안 AI 스프라이트: 발바닥 anchor 기준으로 기존 자리에 그립니다 · v984 — 영상 도술(SD_MAP)만 */
      sdLastDraw = 'sd';
    } else if (im) { sdLastDraw = 'legacy'; ctx.drawImage(im, -W / 2, -H, W, H); }
    else { sdLastDraw = 'fallback'; ctx.fillStyle = '#1f6356'; ctx.beginPath(); ctx.arc(0, -H * 0.6, W * 0.3, 0, TAU); ctx.fill(); }
    ctx.restore();

    // 무기 궤적 (도술 색) — v988: 미니앱 전용 이펙트가 있는 도술은 그리지 않음
    if (!vfxOn(p)) drawWeaponTrail(p, e, X, Y, H, W, T);

    // 발밑 표식 (도술 색)
    ctx.strokeStyle = rgba(p.color, 0.6); ctx.lineWidth = 1.3; ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.ellipse(wx(pos.x + pose.dx), wy(pos.y + pose.dy) + 1, W * 0.30, H * 0.045, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    drawSelfStatus(T, X, Y - H - 4);
  }

  function drawScaleBar() {
    ctx.save();
    var x1 = cssW - 14, x0 = x1 - V.s, y = cssH - 14;
    ctx.strokeStyle = 'rgba(30,36,54,.55)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.moveTo(x0, y - 3.5); ctx.lineTo(x0, y + 3.5); ctx.moveTo(x1, y - 3.5); ctx.lineTo(x1, y + 3.5); ctx.stroke();
    ctx.font = '700 10px Pretendard, sans-serif'; ctx.fillStyle = 'rgba(30,36,54,.7)'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('1m', (x0 + x1) / 2, y - 5);
    ctx.restore();
  }

  /* ---------- FX 그리기 ---------- */
  var GROUND_KEYS = { ward: 1, circleGlow: 1, scorch: 1, meteorWarn: 1, groundRing: 1, wardPulse: 1, barrier: 1, blades: 1, spiral: 1, lantern: 1, harmony: 1, aura: 1, roar: 1, chainGlow: 1, landShock: 1, dustPuff: 1, teleportPuff: 1, suction: 1, shadowClone: 1 };

  function drawFxList(p, e, T, only, inverse, si) {
    for (var i = 0; i < p.fx.length; i++) {
      var f = p.fx[i];
      if (e < f.t || e > f.t + f.dur) continue;
      var isGround = !!GROUND_KEYS[f.kind];
      if (only && !isGround) continue;
      if (inverse && (isGround || f.kind === 'bigBang')) continue;
      drawFx(f, e - f.t, T);
    }
    // 타격 순간 생성되는 동적 fx (세그먼트별)
    for (var j = 0; j < cast.dyn.length; j++) {
      var d = cast.dyn[j];
      if (si != null && d.seg !== si) continue;
      if (e < d.t || e > d.t + d.dur) continue;
      var dg = !!GROUND_KEYS[d.kind];
      if (only && !dg) continue;
      if (inverse && dg) continue;
      drawFx(d, e - d.t, T);
    }
  }

  function drawFx(f, u, T) {
    var p = clamp(u / f.dur, 0, 1);
    switch (f.kind) {
      case 'slash': fxSlash(f, p); break;
      case 'thrust': fxThrust(f, p); break;
      case 'impact': fxImpact(f, p); break;
      case 'groundRing': fxGroundRing(f, p); break;
      case 'spinSlash': fxSpinSlash(f, p); break;
      case 'ink': fxInk(f, p); break;
      case 'inkSplash': fxInkSplash(f, p); break;
      case 'proj': fxProj(f, p, T); break;
      case 'explosion': fxExplosion(f, p); break;
      case 'meteorWarn': fxMeteorWarn(f, p, T); break;
      case 'meteorFall': fxMeteorFall(f, p); break;
      case 'scorch': fxScorch(f, p); break;
      case 'bolt': fxBolt(f, p); break;
      case 'boltSeg': fxBoltSeg(f, p); break;
      case 'pillar': fxPillar(f, p); break;
      case 'shieldFall': fxShieldFall(f, p); break;
      case 'fire': fxFire(f, p, T); break;
      case 'spears': fxSpears(f, p); break;
      case 'collapse': fxCollapse(f, p); break;
      case 'ward': fxWard(f, p, T); break;
      case 'wardPulse': fxWardPulse(f, p); break;
      case 'aura': fxAura(f, p, T); break;
      case 'roar': fxRoar(f, p); break;
      case 'barrier': fxBarrier(f, p, T); break;
      case 'barrierSpark': fxBarrierSpark(f, p, T); break;
      case 'blades': fxBlades(f, p, T); break;
      case 'circleGlow': fxCircleGlow(f, p, T); break;
      case 'dashTrail': fxDashTrail(f, p); break;
      case 'iai': fxIai(f, p); break;
      case 'eclipse': fxEclipse(f, p, T); break;
      case 'waveRect': fxWaveRect(f, p); break;
      case 'harmony': fxHarmony(f, p); break;
      case 'spiral': fxSpiral(f, p, T); break;
      case 'chainLine': fxChainLine(f, p); break;
      case 'prison': fxPrison(f, p); break;
      case 'lantern': fxLantern(f, p, T); break;
      case 'line': fxLine(f, p); break;
      case 'ghostDash': fxGhostDash(f, p); break;
      case 'stab': fxStab(f, p); break;
      case 'singleSlash': fxSingleSlash(f, p); break;
      case 'tripleFan': fxTripleFan(f, p); break;
      case 'flurry': fxFlurry(f, p); break;
      case 'cross': fxCross(f, p); break;
      case 'spinRing': fxSpinRing(f, p); break;
      case 'shockLines': fxShockLines(f, p); break;
      case 'ghostStep': fxGhostStep(f, p); break;
      case 'twinDraw': fxTwinDraw(f, p); break;
      case 'twinSlashLines': fxTwinSlashLines(f, p); break;
      case 'twinPathFade': fxTwinPathFade(f, p); break;
      case 'twinRing': fxTwinRing(f, p); break;
      case 'twinFlash': fxTwinFlash(f, p); break;
      case 'shadowClone': fxShadowClone(f, p, T); break;
      case 'teleportPuff': fxTeleportPuff(f, p); break;
      case 'dustPuff': fxDustPuff(f, p); break;
      case 'landShock': fxLandShock(f, p); break;
      case 'bigBang': fxBigBang(f, p); break;
      case 'suction': fxSuction(f, p, T); break;
    }
  }

  /* --- 개별 이펙트 --- */

  function fxSlash(f, p) {
    var q = easeOutCubic(p), alpha = 1 - p * 0.8;
    var X = wx(f.x), Y = wy(f.y), R = f.R * V.s;
    var span = f.n > 1 ? 1.7 : 1.45;
    for (var i = 0; i < f.n; i++) {
      var ai = f.ang + (i - (f.n - 1) / 2) * 0.55;
      var s0 = ai - span / 2, s1 = s0 + span * q;
      var rr0 = R * (1 - i * 0.10);
      ctx.save();
      ctx.lineCap = 'round';
      if (f.ghosty) ctx.globalAlpha = 0.78;
      ctx.strokeStyle = rgba(f.color, 0.22 * alpha); ctx.lineWidth = f.wid * 3.0;
      ctx.beginPath(); ctx.arc(X, Y, rr0, s0, s1); ctx.stroke();
      ctx.strokeStyle = rgba(f.color, 0.95 * alpha); ctx.lineWidth = f.wid;
      ctx.beginPath(); ctx.arc(X, Y, rr0, s0, s1); ctx.stroke();
      ctx.strokeStyle = rgba(f.c2 || '#ffffff', 0.85 * alpha); ctx.lineWidth = Math.max(1.6, f.wid * 0.42);
      ctx.beginPath(); ctx.arc(X, Y, rr0, s0 + span * q * 0.28, s1); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.8 * alpha) + ')'; ctx.lineWidth = Math.max(1.1, f.wid * 0.22);
      ctx.beginPath(); ctx.arc(X, Y, rr0, s0 + span * q * 0.5, s1); ctx.stroke();
      ctx.restore();
    }
    // 칼끝 잔광
    if (p < 0.4) {
      var tipa = f.ang + span / 2; var tx = X + Math.cos(tipa) * R, ty = Y + Math.sin(tipa) * R;
      ctx.fillStyle = rgba(f.c2 || '#ffffff', (0.7 - p) * 1.3);
      ctx.beginPath(); ctx.arc(tx, ty, Math.max(2, R * 0.07), 0, TAU); ctx.fill();
    }
  }

  function fxThrust(f, p) {
    var X1 = wx(f.x1), Y1 = wy(f.y1), X2 = wx(f.x2), Y2 = wy(f.y2);
    var q = clamp(p / 0.35, 0, 1), alpha = 1 - p * 0.85;
    var ex = lerp(X1, X2, easeOut(q)), ey = lerp(Y1, Y2, easeOut(q));
    var wMain = f.thin ? 3.2 : 5.2, wGlow = f.thin ? 9 : 14;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.color, 0.25 * alpha); ctx.lineWidth = wGlow;
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = rgba(f.color, 0.95 * alpha); ctx.lineWidth = wMain;
    ctx.beginPath(); ctx.moveTo(X1 + (X2 - X1) * 0.12, Y1 + (Y2 - Y1) * 0.12); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = rgba(f.c2 || '#ffffff', 0.9 * alpha); ctx.lineWidth = Math.max(1.4, wMain * 0.42);
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * alpha) + ')'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(ex, ey); ctx.stroke();
    // 찌르기 끝 별
    if (p < 0.6) {
      var ang = Math.atan2(Y2 - Y1, X2 - X1), L = 0.45 * V.s * (1 - p * 0.4);
      for (var k = 0; k < 4; k++) {
        var a = ang + (k - 1.5) * 0.55;
        ctx.strokeStyle = rgba(k % 2 ? (f.c2 || '#fff') : '#fff', (0.85 - p) * 1.2); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(X2, Y2); ctx.lineTo(X2 + Math.cos(a) * L, Y2 + Math.sin(a) * L); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function fxImpact(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s * easeOut(p);
    var alpha = 1 - p;
    var c2 = f.c2 || '#ffffff';
    ctx.save();
    if (p < 0.3) {
      var gr = ctx.createRadialGradient(X, Y, 0, X, Y, Math.max(4, R * 1.1));
      gr.addColorStop(0, 'rgba(255,255,255,' + (0.8 * alpha) + ')');
      gr.addColorStop(0.3, rgba(c2, 0.85 * alpha));
      gr.addColorStop(0.6, rgba(f.color, 0.55 * alpha));
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, Math.max(4, R * 1.1), 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = rgba(f.color, 0.9 * alpha); ctx.lineWidth = f.soft ? 1.8 : 2.8;
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(c2, 0.68 * alpha); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(X, Y, R * 0.72, 0, TAU); ctx.stroke();
    if (!f.soft) {
      ctx.lineWidth = 2; ctx.strokeStyle = rgba(c2, 0.85 * alpha);
      for (var i = 0; i < 6; i++) {
        var a = i * Math.PI / 3 + f.x * 3.1;
        var r0 = R * 0.35, r1 = R * (1.15 + 0.2 * Math.sin(i * 2.3));
        ctx.beginPath(); ctx.moveTo(X + Math.cos(a) * r0, Y + Math.sin(a) * r0); ctx.lineTo(X + Math.cos(a) * r1, Y + Math.sin(a) * r1); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.7 * alpha) + ')'; ctx.lineWidth = 1.1;
      for (var j = 0; j < 6; j++) {
        var aj = j * Math.PI / 3 + f.x * 3.1;
        ctx.beginPath(); ctx.moveTo(X + Math.cos(aj) * R * 0.35, Y + Math.sin(aj) * R * 0.35); ctx.lineTo(X + Math.cos(aj) * R * 1.0, Y + Math.sin(aj) * R * 1.0); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function fxGroundRing(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var alpha = (1 - p) * 0.9;
    ctx.save();
    ctx.strokeStyle = rgba(f.color, alpha * 0.85); ctx.lineWidth = 3.2 * (1 - p) + 1;
    ctx.beginPath(); ctx.arc(X, Y, R * (0.25 + 0.8 * easeOut(p)), 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(f.c2 || '#ffffff', alpha * 0.65); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(X, Y, R * (0.25 + 0.8 * easeOut(p)), 0, TAU); ctx.stroke();
    ctx.restore();
  }

  function fxSpinSlash(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var q = easeOutCubic(p), alpha = 1 - p * 0.8;
    ctx.save(); ctx.lineCap = 'round';
    for (var i = 0; i < 3; i++) {
      var a0 = (f.dir || 1) * (q * 4.4) + i * 2.094;
      var a1 = a0 + 1.5 * (0.3 + q * 0.7);
      ctx.strokeStyle = rgba(f.color, 0.28 * alpha); ctx.lineWidth = 11;
      ctx.beginPath(); ctx.arc(X, Y, R * (0.86 + i * 0.04), a0, a1); ctx.stroke();
      ctx.strokeStyle = rgba(f.color, 0.92 * alpha); ctx.lineWidth = 4.2;
      ctx.beginPath(); ctx.arc(X, Y, R * (0.86 + i * 0.04), a0, a1); ctx.stroke();
      ctx.strokeStyle = rgba(f.c2 || '#fff', 0.7 * alpha); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(X, Y, R * (0.86 + i * 0.04), a0, a1); ctx.stroke();
    }
    ctx.restore();
  }

  function fxInk(f, p) {
    var X1 = wx(f.x1), Y1 = wy(f.y1), X2 = wx(f.x2), Y2 = wy(f.y2);
    var q = easeOutCubic(clamp(p / 0.5, 0, 1)), alpha = 1 - clamp((p - 0.55) / 0.45, 0, 1);
    // 붓 궤적(휘어지는 곡선)
    var mx = (X1 + X2) / 2 + (Y2 - Y1) * 0.16 * (f.ang || 1), my = (Y1 + Y2) / 2 - (X2 - X1) * 0.16 * (f.ang || 1);
    ctx.save(); ctx.lineCap = 'round';
    var w = (f.big ? 13 : 9) * (0.6 + 0.4 * q);
    ctx.strokeStyle = rgba(f.color || '#c9982e', 0.30 * alpha); ctx.lineWidth = w * 1.55;
    ctx.beginPath(); ctx.moveTo(X1, Y1);
    var steps = 18;
    for (var i = 1; i <= steps * q; i++) {
      var t = i / steps, u = 1 - t;
      var bx = u * u * X1 + 2 * u * t * mx + t * t * X2, by = u * u * Y1 + 2 * u * t * my + t * t * Y2;
      ctx.lineTo(bx, by);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(40,34,38,' + (0.9 * alpha) + ')'; ctx.lineWidth = w;
    ctx.stroke();
    ctx.strokeStyle = rgba(f.c2 || '#e8cf7a', 0.85 * alpha); ctx.lineWidth = Math.max(1.6, w * 0.28);
    ctx.stroke();
    // 잉크 끝 방울
    var ex = u0(f, q, X1, Y1, mx, my, X2, Y2)[0], ey = u0(f, q, X1, Y1, mx, my, X2, Y2)[1];
    ctx.fillStyle = rgba(f.color || '#e8cf7a', 0.95 * alpha);
    ctx.beginPath(); ctx.arc(ex, ey, w * 0.8, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function u0(f, q, X1, Y1, mx, my, X2, Y2) {
    var t = q, u = 1 - t;
    return [u * u * X1 + 2 * u * t * mx + t * t * X2, u * u * Y1 + 2 * u * t * my + t * t * Y2];
  }

  function fxInkSplash(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s * (0.5 + 0.5 * easeOut(p));
    var alpha = 1 - p;
    ctx.save();
    ctx.strokeStyle = rgba(f.color || '#c9982e', 0.7 * alpha); ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(f.c2 || '#e8cf7a', 0.6 * alpha); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(X, Y, R * 0.7, 0, TAU); ctx.stroke();
    ctx.fillStyle = rgba(f.color || '#c9982e', 0.18 * alpha); ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
    for (var i = 0; i < 9; i++) {
      var a = i * 0.7 + 0.3, rr = R * (0.55 + 0.45 * ((i * 37) % 10) / 10);
      ctx.beginPath(); ctx.arc(X + Math.cos(a) * rr, Y + Math.sin(a) * rr * 0.9, R * 0.07 + (i % 3) * 1.5, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function fxProj(f, p, T) {
    var X0 = wx(f.ax), Y0 = wy(f.ay), X1 = wx(f.bx), Y1 = wy(f.by);
    var q = p;
    var X = lerp(X0, X1, q), Y = lerp(Y0, Y1, q);
    var ang = Math.atan2(Y1 - Y0, X1 - X0);
    ctx.save();
    // 궤적
    for (var i = 1; i <= 5; i++) {
      var tq = Math.max(0, q - i * 0.045), TX = lerp(X0, X1, tq), TY = lerp(Y0, Y1, tq);
      ctx.fillStyle = rgba(f.color, 0.34 - i * 0.05);
      ctx.beginPath(); ctx.arc(TX, TY, Math.max(1.5, V.s * 0.10 * (1 - i * 0.13)), 0, TAU); ctx.fill();
    }
    ctx.translate(X, Y); ctx.rotate(ang);
    var k = V.s;
    if (f.sub === 'arrow' || f.sub === 'pierce' || f.sub === 'aimed' || f.sub === 'boomarrow') {
      var L = (f.sub === 'aimed' ? 0.95 : 0.72) * k;
      ctx.strokeStyle = rgba(f.color, 0.95); ctx.lineWidth = f.sub === 'aimed' ? 3.4 : 2.6;
      ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(L * 0.5, 0); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(L * 0.62, 0); ctx.lineTo(L * 0.2, -0.14 * k); ctx.lineTo(L * 0.2, 0.14 * k); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = rgba(f.color, 0.8); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(-L * 0.72, -0.16 * k); ctx.moveTo(-L, 0); ctx.lineTo(-L * 0.72, 0.16 * k); ctx.stroke();
    } else if (f.sub === 'fireball') {
      var gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.42 * k);
      gr.addColorStop(0, 'rgba(255,250,220,.98)'); gr.addColorStop(0.35, rgba(f.color, 0.95)); gr.addColorStop(1, rgba(f.color, 0));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, 0.42 * k, 0, TAU); ctx.fill();
      ctx.fillStyle = rgba('#ffd97a', 0.9); ctx.beginPath(); ctx.arc(0, 0, 0.12 * k, 0, TAU); ctx.fill();
    } else if (f.sub === 'icearrow') {
      ctx.fillStyle = rgba(f.color, 0.95); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(0.42 * k, 0); ctx.lineTo(0, -0.12 * k); ctx.lineTo(-0.42 * k, 0); ctx.lineTo(0, 0.12 * k); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (f.sub === 'orb') {
      var gr2 = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.4 * k);
      gr2.addColorStop(0, 'rgba(240,210,255,.95)'); gr2.addColorStop(0.45, rgba(f.color, 0.92)); gr2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr2; ctx.beginPath(); ctx.arc(0, 0, 0.4 * k, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(30,10,45,.9)'; ctx.beginPath(); ctx.arc(0, 0, 0.13 * k, 0, TAU); ctx.fill();
    } else if (f.sub === 'card') {
      ctx.rotate(T * 9);
      ctx.fillStyle = '#f8efd9'; ctx.strokeStyle = rgba(f.color, 0.95); ctx.lineWidth = 2;
      roundRect(-0.19 * k, -0.27 * k, 0.38 * k, 0.54 * k, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = rgba(f.color, 0.9); ctx.fillRect(-0.045 * k, -0.17 * k, 0.09 * k, 0.34 * k); ctx.fillRect(-0.12 * k, -0.04 * k, 0.24 * k, 0.08 * k);
    } else if (f.sub === 'ghost') {
      ctx.fillStyle = rgba(f.color, 0.8);
      ctx.beginPath(); ctx.ellipse(0, 0, 0.34 * k, 0.24 * k, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-0.34 * k, 0); ctx.quadraticCurveTo(-0.55 * k, 0.14 * k, -0.72 * k, 0.02 * k); ctx.quadraticCurveTo(-0.52 * k, -0.1 * k, -0.34 * k, -0.06 * k); ctx.fill();
      ctx.fillStyle = 'rgba(10,10,20,.85)';
      ctx.beginPath(); ctx.arc(0.10 * k, -0.05 * k, 0.05 * k, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(-0.02 * k, -0.05 * k, 0.05 * k, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = rgba(f.color, 0.9); ctx.beginPath(); ctx.arc(0, 0, 0.16 * k, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function fxExplosion(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s * (f.sub === 'meteor' || f.sub === 'big' ? 1 : 0.92);
    var q = easeOut(p), alpha = 1 - p;
    var col = f.color;
    ctx.save();
    // 백색 섬광
    if (p < 0.35) {
      var a = 1 - p / 0.35;
      var gr = ctx.createRadialGradient(X, Y, 0, X, Y, Math.max(8, R * (0.45 + 0.4 * q)));
      gr.addColorStop(0, 'rgba(255,255,250,' + (0.95 * a) + ')');
      gr.addColorStop(0.22, rgba(f.c2 || col, 0.85 * a));
      gr.addColorStop(0.55, rgba(col, 0.72 * a));
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, Math.max(8, R * (0.45 + 0.4 * q)), 0, TAU); ctx.fill();
    }
    // 충격 고리
    ctx.strokeStyle = rgba(col, 0.85 * alpha); ctx.lineWidth = 5 * alpha + 1.2;
    ctx.beginPath(); ctx.arc(X, Y, R * (0.2 + 0.86 * q), 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.55 * alpha) + ')'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(X, Y, R * (0.2 + 0.86 * q), 0, TAU); ctx.stroke();
    // 폭발 구름(수채 번짐)
    for (var i = 0; i < 7; i++) {
      var a2 = i * 0.9 + 0.4, rr = R * (0.18 + 0.62 * q) * (0.55 + 0.35 * ((i * 53) % 7) / 7);
      ctx.fillStyle = rgba(col, 0.20 * alpha);
      ctx.beginPath(); ctx.arc(X + Math.cos(a2) * rr, Y + Math.sin(a2) * rr, R * (0.30 + 0.2 * q) * (f.sub === 'big' ? 1.2 : 1), 0, TAU); ctx.fill();
    }
    // 파편 선
    if (p < 0.6) {
      var rays = f.sub === 'big' ? 16 : 10;
      ctx.strokeStyle = rgba(col, 0.8 * alpha); ctx.lineWidth = 2;
      for (var j = 0; j < rays; j++) {
        var aj = j * (TAU / rays) + f.x * 1.7;
        var r1 = R * (0.55 + 0.5 * q), r0 = R * (0.22 + 0.32 * q);
        ctx.beginPath(); ctx.moveTo(X + Math.cos(aj) * r0, Y + Math.sin(aj) * r0); ctx.lineTo(X + Math.cos(aj) * r1, Y + Math.sin(aj) * r1); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function fxMeteorWarn(f, p, T) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    ctx.save();
    if (f.n > 1) {
      // 6돌 5연타 예고 — 안쪽에 5개의 작은 낙하 지점
      for (var w5 = 0; w5 < f.n; w5++) {
        var woff = (w5 % 2 ? 0.34 : -0.34) * (w5 === 0 ? 0.4 : 1), woY = (w5 % 3 - 1) * 0.16;
        ctx.strokeStyle = rgba(f.color, 0.5); ctx.lineWidth = 1.2; ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.arc(X + woff * V.s, Y + woY * V.s, 0.55 * V.s, 0, TAU); ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    ctx.fillStyle = rgba(f.color, 0.06 + 0.05 * Math.sin(T * 9));
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(f.color, 0.75); ctx.lineWidth = 1.6; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -T * 20;
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(f.color, 0.4); ctx.lineWidth = 1.2; ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.arc(X, Y, R * (0.66 + 0.08 * Math.sin(T * 7)), 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    // 조준 십자
    ctx.strokeStyle = rgba('#fff', 0.8); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(X - 8, Y); ctx.lineTo(X + 8, Y); ctx.moveTo(X, Y - 8); ctx.lineTo(X, Y + 8); ctx.stroke();
    ctx.restore();
  }

  function fxMeteorFall(f, p) {
    var X = wx(f.x), Y = wy(f.y);
    var q = easeIn(p);
    var sx = X + (1 - q) * f.r * V.s * 0.45, sy = lerp(-60, Y, q);
    var ang = Math.atan2(Y - (-60), X - (X + f.r * V.s * 0.45));
    ctx.save();
    // 꼬리
    for (var i = 1; i <= 7; i++) {
      var tq = Math.max(0, q - i * 0.055);
      var px = X + (1 - tq) * f.r * V.s * 0.45, py = lerp(-60, Y, tq);
      ctx.fillStyle = rgba(f.color, 0.42 - i * 0.05);
      ctx.beginPath(); ctx.arc(px, py, (0.52 - i * 0.05) * V.s, 0, TAU); ctx.fill();
      ctx.fillStyle = rgba(f.c2 || '#ffb85c', 0.3 - i * 0.035);
      ctx.beginPath(); ctx.arc(px, py, (0.32 - i * 0.035) * V.s, 0, TAU); ctx.fill();
    }
    // 운석 본체 (6돌 연타는 큰 불덩이)
    var mR = (f.big ? 0.82 : 0.6) * V.s;
    var gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, mR);
    gr.addColorStop(0, 'rgba(255,250,225,.98)');
    gr.addColorStop(0.35, rgba(f.c2 || '#ffb85c', 0.95));
    gr.addColorStop(0.7, rgba(f.color, 0.9));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(sx, sy, mR, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba('#5a3a4a', 0.95);
    ctx.beginPath(); ctx.arc(sx + 0.06 * V.s, sy + 0.08 * V.s, 0.26 * V.s * (f.big ? 1.35 : 1), 0, TAU); ctx.fill();
    ctx.fillStyle = rgba('#3a2638', 0.9);
    ctx.beginPath(); ctx.arc(sx + 0.12 * V.s, sy + 0.15 * V.s, 0.12 * V.s * (f.big ? 1.35 : 1), 0, TAU); ctx.fill();
    ctx.restore();
  }

  function fxScorch(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var a = 1 - p;
    ctx.save();
    ctx.fillStyle = rgba('#3a2a2a', 0.16 * a);
    ctx.beginPath(); ctx.arc(X, Y, R * 0.96, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba('#3a2a2a', 0.35 * a); ctx.lineWidth = 2;
    for (var i = 0; i < 9; i++) {
      var ang = i * 0.7 + 0.2, r0 = R * 0.15, r1 = R * (0.55 + 0.3 * ((i * 29) % 5) / 5);
      ctx.beginPath(); ctx.moveTo(X + Math.cos(ang) * r0, Y + Math.sin(ang) * r0);
      ctx.lineTo(X + Math.cos(ang + 0.12) * r1, Y + Math.sin(ang + 0.12) * r1); ctx.stroke();
    }
    ctx.fillStyle = rgba('#ff8a3d', 0.30 * a);
    for (var j = 0; j < 5; j++) { var aj = j * 1.3; ctx.beginPath(); ctx.arc(X + Math.cos(aj) * R * 0.4, Y + Math.sin(aj) * R * 0.4, R * 0.09, 0, TAU); ctx.fill(); }
    ctx.restore();
  }

  function boltPoints(x1, y1, x2, y2, jag) {
    var pts = [], N = 7, nx = -(y2 - y1), ny = (x2 - x1), len = Math.hypot(nx, ny) || 1;
    nx /= len; ny /= len;
    for (var i = 0; i <= N; i++) {
      var t = i / N;
      var off = (i === 0 || i === N) ? 0 : rnd(-1, 1) * jag;
      pts.push([lerp(x1, x2, t) + nx * off, lerp(y1, y2, t) + ny * off]);
    }
    return pts;
  }

  function fxBolt(f, p) {
    var X = wx(f.x), Y = wy(f.y);
    var top = -30, tx = X + rnd(-2, 2);
    if (!f._pts) { f._pts = boltPoints(tx, top, X, Y, V.s * 0.55); f._pts2 = boltPoints(tx + rnd(-10, 10), top, X, Y, V.s * 0.8); }
    var alpha = p < 0.25 ? 1 : (1 - (p - 0.25) / 0.75);
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    [[f._pts, 9, 0.24], [f._pts, 4.5, 0.95], [f._pts2, 2, 0.55]].forEach(function (pp) {
      var pts = pp[0]; ctx.strokeStyle = pp[2] > 0.9 ? '#fffbe0' : rgba(f.color, pp[2] * alpha);
      ctx.lineWidth = pp[1];
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.stroke();
    });
    // 착탄 섬광
    if (p < 0.5) {
      var gr = ctx.createRadialGradient(X, Y, 0, X, Y, V.s * 0.9);
      gr.addColorStop(0, 'rgba(255,255,230,' + (0.85 * (1 - p * 2)) + ')'); gr.addColorStop(1, 'rgba(255,255,230,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, V.s * 0.9, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function fxBoltSeg(f, p) {
    var X1 = wx(f.x1), Y1 = wy(f.y1), X2 = wx(f.x2), Y2 = wy(f.y2);
    if (!f._pts) f._pts = boltPoints(X1, Y1, X2, Y2, V.s * 0.32);
    var alpha = 1 - p;
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.color, 0.3 * alpha); ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(f._pts[0][0], f._pts[0][1]); f._pts.slice(1).forEach(function (q) { ctx.lineTo(q[0], q[1]); }); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,250,220,' + (0.95 * alpha) + ')'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.restore();
  }

  function fxPillar(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var q = easeOut(p), alpha = 1 - p * 0.85;
    var w = R * (0.22 + 0.12 * q);
    ctx.save();
    var gr = ctx.createLinearGradient(X - w, 0, X + w, 0);
    gr.addColorStop(0, rgba(f.color, 0)); gr.addColorStop(0.3, rgba(f.color, 0.5 * alpha)); gr.addColorStop(0.5, 'rgba(255,252,235,' + (0.95 * alpha) + ')'); gr.addColorStop(0.7, rgba(f.color, 0.5 * alpha)); gr.addColorStop(1, rgba(f.color, 0));
    ctx.fillStyle = gr; ctx.fillRect(X - w, 0, w * 2, Y);
    // 낙하하는 빛줄기
    ctx.strokeStyle = 'rgba(255,255,240,' + (0.9 * alpha) + ')'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(X, 0); ctx.lineTo(X, Y); ctx.stroke();
    // 발밑 섬광
    var g2 = ctx.createRadialGradient(X, Y, 0, X, Y, R * (0.5 + 0.4 * q));
    g2.addColorStop(0, 'rgba(255,255,230,' + (0.8 * alpha) + ')'); g2.addColorStop(1, 'rgba(255,255,230,0)');
    ctx.fillStyle = g2; ctx.beginPath(); ctx.ellipse(X, Y, R * (0.5 + 0.4 * q), R * (0.28 + 0.2 * q), 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function die6(ctx) { return rgba('#1e2436', 0.12); }

  function fxShieldFall(f, p) {
    var X = wx(f.x), Y = wy(f.y);
    var q = easeIn(p);
    var sy = lerp(-50, Y, q);
    var W = 0.95 * V.s, H = 1.15 * V.s;
    ctx.save();
    ctx.translate(X, sy);
    // 방패(위에서 떨어짐)
    ctx.fillStyle = rgba(f.color, 0.95); ctx.strokeStyle = '#fdf6dc'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-W / 2, -H * 0.5); ctx.lineTo(W / 2, -H * 0.5); ctx.lineTo(W / 2, 0);
    ctx.quadraticCurveTo(W * 0.45, H * 0.38, 0, H * 0.5);
    ctx.quadraticCurveTo(-W * 0.45, H * 0.38, -W / 2, 0); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,250,230,.9)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(0, -H * 0.36); ctx.lineTo(0, H * 0.32); ctx.moveTo(-W * 0.24, -H * 0.06); ctx.lineTo(W * 0.24, -H * 0.06); ctx.stroke();
    ctx.restore();
  }

  function fxFire(f, p, T) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var q = clamp(p / 0.45, 0, 1), alpha = 1 - clamp((p - 0.5) / 0.5, 0, 1);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var n = f.single ? 1 : 6;
    for (var i = 0; i < n; i++) {
      var a = f.single ? 0 : (i * 1.05 + (f.seed || 0) * 0.6), rr = f.single ? 0 : R * (0.25 + 0.5 * ((i * 37) % 5) / 5);
      var bx = X + Math.cos(a) * rr, by = Y + Math.sin(a) * rr * 0.8;
      var hgt = (f.single ? 1.5 : 0.85 + 0.3 * (i % 3)) * V.s * (0.5 + 0.5 * q);
      // 불꽃 방울
      var gr = ctx.createLinearGradient(bx, by, bx, by - hgt);
      gr.addColorStop(0, rgba(f.c2 || '#ffe27a', 0.9 * alpha)); gr.addColorStop(0.45, rgba(f.color, 0.72 * alpha)); gr.addColorStop(1, rgba(f.color, 0));
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.moveTo(bx - hgt * 0.24, by);
      ctx.quadraticCurveTo(bx - hgt * 0.34, by - hgt * 0.5, bx + Math.sin(T * 18 + i) * hgt * 0.08, by - hgt);
      ctx.quadraticCurveTo(bx + hgt * 0.34, by - hgt * 0.5, bx + hgt * 0.24, by);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function fxSpears(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var q = easeOutCubic(clamp(p / 0.35, 0, 1)), alpha = 1 - clamp((p - 0.6) / 0.4, 0, 1);
    var ice = f.sub === 'ice';
    ctx.save();
    var N = 7;
    for (var i = 0; i < N; i++) {
      var a = (i * 0.9 + (f.seed || 0) * 0.7);
      var rr = (i === 0) ? 0 : R * (0.3 + 0.55 * ((i * 31) % 7) / 7);
      var bx = X + Math.cos(a) * rr, by = Y + Math.sin(a) * rr * 0.85;
      var h = (0.7 + 0.4 * ((i * 17) % 5) / 5) * V.s * q;
      var w = Math.max(4, 0.16 * V.s);
      var tilt = (i % 2 ? 1 : -1) * 0.22;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(tilt);
      ctx.fillStyle = ice ? rgba(f.color, 0.82 * alpha) : rgba(f.color, 0.82 * alpha);
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.75 * alpha) + ')'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-w, 0); ctx.lineTo(0, -h); ctx.lineTo(w, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,' + (0.4 * alpha) + ')';
      ctx.beginPath(); ctx.moveTo(-w * 0.2, 0); ctx.lineTo(0, -h); ctx.lineTo(w * 0.15, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function fxCollapse(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var q = easeOut(p), alpha = 1 - clamp((p - 0.55) / 0.45, 0, 1);
    ctx.save();
    // 균열
    ctx.strokeStyle = rgba(f.color, 0.85 * alpha); ctx.lineWidth = Math.max(2, V.s * 0.07); ctx.lineCap = 'round';
    for (var i = 0; i < 7; i++) {
      var a = i * 0.9 + 0.3 + (f.seed || 0) * 0.4;
      var pts = [[X, Y]], rr = R * (0.45 + 0.5 * ((i * 41) % 7) / 7) * q;
      for (var j = 1; j <= 3; j++) {
        var tj = j / 3, aa = a + (j % 2 ? 0.16 : -0.14);
        pts.push([X + Math.cos(aa) * rr * tj, Y + Math.sin(aa) * rr * tj * 0.85]);
      }
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (var k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]); ctx.stroke();
    }
    // 솟는 돌
    for (var m = 0; m < 5; m++) {
      var am = m * 1.26 + 0.7 + (f.seed || 0) * 0.5, rm = R * (0.28 + 0.4 * ((m * 23) % 5) / 5);
      var bx = X + Math.cos(am) * rm, by = Y + Math.sin(am) * rm * 0.8;
      var hh = (0.45 + 0.25 * (m % 3)) * V.s * q, ww = 0.24 * V.s;
      ctx.fillStyle = rgba(f.color, 0.72 * alpha); ctx.strokeStyle = 'rgba(60,40,20,' + (0.5 * alpha) + ')'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(bx - ww, by); ctx.lineTo(bx - ww * 0.4, by - hh); ctx.lineTo(bx + ww * 0.55, by - hh * 0.82); ctx.lineTo(bx + ww, by); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function fxWard(f, p, T) {
    var X = wx(f.x), Y = wy(f.y);
    var isRect = !f.r && f.w;
    var alpha = p < 0.12 ? p / 0.12 : (p > 0.82 ? (1 - p) / 0.18 : 1);
    var col = f.color;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (isRect) {
      var W1 = f.w * V.s, L1 = f.l * V.s;
      var rx = X - W1 / 2, ry = Y - L1 / 2;
      ctx.fillStyle = rgba(col, 0.12); roundRect(rx, ry, W1, L1, 10); ctx.fill();
      ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = 2; roundRect(rx, ry, W1, L1, 10); ctx.stroke();
      ctx.strokeStyle = rgba('#fff', 0.5); ctx.lineWidth = 1; roundRect(rx + 4, ry + 4, W1 - 8, L1 - 8, 6); ctx.stroke();
      // 안쪽 훑는 빛
      var sx = rx + ((T * 40) % (W1 + 30)) - 15;
      var g = ctx.createLinearGradient(sx - 26, 0, sx + 26, 0);
      g.addColorStop(0, rgba(col, 0)); g.addColorStop(0.5, rgba(col, 0.3)); g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g; ctx.fillRect(rx, ry, W1, L1);
    } else {
      var R = f.r * V.s;
      var gr = ctx.createRadialGradient(X, Y, R * 0.15, X, Y, R);
      gr.addColorStop(0, rgba(col, 0.20)); gr.addColorStop(0.75, rgba(col, 0.12)); gr.addColorStop(1, rgba(col, 0.02));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
      // 가장자리 고리
      ctx.strokeStyle = rgba(col, 0.85); ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
      ctx.strokeStyle = rgba('#fff', 0.5); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(X, Y, R - 4, 0, TAU); ctx.stroke();
      // 회전 점선 고리
      ctx.strokeStyle = rgba(col, 0.75); ctx.lineWidth = 2.4; ctx.setLineDash([Math.max(5, R * 0.12), Math.max(5, R * 0.09)]); ctx.lineDashOffset = T * 22;
      ctx.beginPath(); ctx.arc(X, Y, R * 0.72, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      // 지대 문양 — sub 별
      drawWardGlyph(f, X, Y, R, T, col);
    }
    ctx.restore();
  }

  function drawWardGlyph(f, X, Y, R, T, col) {
    var s = f.sub;
    ctx.save();
    if (s === 'heal' || s === 'bless' || s === 'breeze' || s === 'endure' || s === 'valor' || s === 'battle') {
      // 십자·잎·등불 문양
      ctx.strokeStyle = rgba('#ffffff', 0.75); ctx.lineWidth = Math.max(2, R * 0.055); ctx.lineCap = 'round';
      var pulse = 0.86 + 0.14 * Math.sin(T * 3);
      ctx.beginPath(); ctx.moveTo(X - R * 0.16 * pulse, Y); ctx.lineTo(X + R * 0.16 * pulse, Y); ctx.moveTo(X, Y - R * 0.16 * pulse); ctx.lineTo(X, Y + R * 0.16 * pulse); ctx.stroke();
      if (s === 'breeze' || s === 'battle') {
        ctx.strokeStyle = rgba('#fff', 0.5); ctx.lineWidth = 1.6;
        for (var i = 0; i < 3; i++) {
          var a0 = T * 0.8 + i * 2.1;
          ctx.beginPath(); ctx.arc(X, Y, R * (0.34 + i * 0.13), a0, a0 + 1.2); ctx.stroke();
        }
      }
    } else if (s === 'frost' || s === 'freezing') {
      // 눈꽃 결정
      ctx.strokeStyle = rgba('#ffffff', 0.72); ctx.lineWidth = 1.8;
      for (var k = 0; k < 6; k++) {
        var a = k * Math.PI / 3 + T * 0.25;
        ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(a) * R * 0.55, Y + Math.sin(a) * R * 0.55);
        ctx.moveTo(X + Math.cos(a) * R * 0.3, Y + Math.sin(a) * R * 0.3); ctx.lineTo(X + Math.cos(a + 0.5) * R * 0.42, Y + Math.sin(a + 0.5) * R * 0.42);
        ctx.moveTo(X + Math.cos(a) * R * 0.3, Y + Math.sin(a) * R * 0.3); ctx.lineTo(X + Math.cos(a - 0.5) * R * 0.42, Y + Math.sin(a - 0.5) * R * 0.42);
        ctx.stroke();
      }
    } else if (s === 'dark' || s === 'pillar' || s === 'nether') {
      // 삼각 별 + 회전 룬
      ctx.strokeStyle = rgba('#fff', 0.55); ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (var q = 0; q < 5; q++) {
        var aq = -Math.PI / 2 + q * 4 * Math.PI / 5 + T * 0.5;
        var px = X + Math.cos(aq) * R * 0.5, py = Y + Math.sin(aq) * R * 0.5;
        if (q === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.stroke();
      ctx.fillStyle = rgba(col, 0.35); ctx.beginPath(); ctx.arc(X, Y, R * 0.14 + 2 * Math.sin(T * 5), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function fxWardPulse(f, p) {
    var X = wx(f.x), Y = wy(f.y);
    var alpha = 1 - p;
    ctx.save();
    if (f.w && f.l && !f.r) {
      var W1 = f.w * V.s, L1 = f.l * V.s;
      ctx.strokeStyle = rgba(f.color, 0.9 * alpha); ctx.lineWidth = 3 * alpha + 0.6;
      roundRect(X - W1 / 2 * (0.9 + 0.1 * p), Y - L1 / 2 * (0.9 + 0.1 * p), W1 * (0.9 + 0.1 * p), L1 * (0.9 + 0.1 * p), 10); ctx.stroke();
    } else {
      var R = f.r * V.s * (0.55 + 0.45 * easeOut(p));
      ctx.strokeStyle = rgba(f.color, 0.85 * alpha); ctx.lineWidth = (f.thin ? 1.8 : 3.2) * alpha + 0.6;
      ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
      if (!f.thin) { ctx.strokeStyle = rgba('#fff', 0.45 * alpha); ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke(); }
    }
    ctx.restore();
  }

  function fxAura(f, p, T) {
    var X = wx(0), Y = wy(f.y || -0.9);
    var alpha = p < 0.15 ? p / 0.15 : (p > 0.8 ? (1 - p) / 0.2 : 1);
    var R = Math.max(0.9 * V.s, 1.2 * V.s);
    ctx.save(); ctx.globalAlpha = alpha;
    var sub = f.sub;
    // 바탕 빛기둥/오라
    var gr = ctx.createRadialGradient(X, Y, 0, X, Y, R * 1.25);
    gr.addColorStop(0, rgba(f.color, sub === 'stealth' ? 0.18 : 0.34)); gr.addColorStop(0.6, rgba(f.color, 0.14)); gr.addColorStop(1, rgba(f.color, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(X, Y, R * 1.2, R * 1.45, 0, 0, TAU); ctx.fill();
    // 위로 차오르는 빛줄기
    ctx.strokeStyle = rgba(f.color, 0.55); ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    for (var i = 0; i < 7; i++) {
      var ox = (i - 3) * R * 0.28, ph = (p * 2.2 + i * 0.23) % 1;
      var y1 = Y + R * 0.5 - ph * R * 1.6, y2 = y1 - R * 0.4;
      ctx.globalAlpha = alpha * (1 - ph) * 0.8;
      ctx.beginPath(); ctx.moveTo(X + ox, y1); ctx.lineTo(X + ox, y2); ctx.stroke();
    }
    ctx.globalAlpha = alpha;
    // 발밑 고리
    ctx.strokeStyle = rgba(f.color, 0.85); ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(X, wy(0) + 1, R * 0.72, R * 0.24, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba('#fff', 0.55); ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(X, wy(0) + 1, R * 0.72 * (0.7 + 0.3 * Math.sin(p * 5)), R * 0.24 * (0.7 + 0.3 * Math.sin(p * 5)), 0, 0, TAU); ctx.stroke();
    // sub 별 표식
    if (sub === 'will') {
      ctx.strokeStyle = rgba('#fff', 0.8); ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(X, wy(0) - R * 0.22, R * 0.78, Math.PI, TAU); ctx.stroke();
    } else if (sub === 'eye') {
      ctx.strokeStyle = rgba('#fff', 0.85); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(X, wy(0) - R * 0.05, R * 0.56, R * 0.30, 0, 0, TAU); ctx.stroke();
      ctx.fillStyle = rgba(f.color, 0.9); ctx.beginPath(); ctx.arc(X + Math.sin(T * 2.4) * R * 0.2, wy(0) - R * 0.05, R * 0.12, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba(f.color, 0.7); ctx.lineWidth = 1.6; ctx.setLineDash([4, 4]); ctx.lineDashOffset = T * 16;
      ctx.beginPath(); ctx.arc(X, wy(0) - R * 0.05, R * 0.95, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    } else if (sub === 'laststand') {
      ctx.strokeStyle = rgba('#fff', 0.8); ctx.lineWidth = 2;
      ctx.strokeRect(X - R * 0.3, wy(0) - R * 0.95, R * 0.6, R * 0.9);
    }
    ctx.restore();
  }

  function fxRoar(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var he = f.x * 0;
    ctx.save();
    for (var i = 0; i < 3; i++) {
      var pp = clamp((p - i * 0.16) / (1 - 0.16 * 2), 0, 1);
      if (pp <= 0) continue;
      var alpha = (1 - pp) * 0.9;
      ctx.strokeStyle = rgba(f.color, alpha * 0.9); ctx.lineWidth = 4 * (1 - pp) + 1;
      ctx.beginPath(); ctx.ellipse(X, wy(0) - 6, R * (0.25 + 0.78 * easeOut(pp)), R * (0.12 + 0.40 * easeOut(pp)), 0, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }

  /* =========================================================
     v874 — 공간 결계(1100051) 실제 인게임 연출 (도감 프리뷰 · 이면 53단계 영상 기준)
     · 바닥: 짙은 보라 안개 소용돌이 (r×s 원 안 · 반투명 방사형 + 회전 와류)
     · 테두리: 선명한 금빛·호박빛 원형 링 · 중앙: 빛나는 보라·흰색 삼지창(깃창)
     · 수명 3.6초: 3.0초경부터 깃창 → 안개 → 금빛 링 순으로 페이드아웃
     ========================================================= */
  function fxBarrier(f, p, T) {
    var R = f.r * V.s;
    var X = wx(f.x), Y = wy(f.y);
    var e = (p || 0) * (f.dur || BARRIER.vis);
    var fogA = clamp(e / 0.16, 0, 1) * (1 - clamp((e - 3.05) / 0.45, 0, 1));
    var ringA = clamp(e / 0.10, 0, 1) * (1 - clamp((e - 3.10) / 0.50, 0, 1));
    var staffA = clamp(e / 0.09, 0, 1) * (1 - clamp((e - 3.00) / 0.35, 0, 1));
    var flashA = Math.max(0, 1 - e / 0.30);
    var i, rr, a0, a1;
    ctx.save();
    /* 1) 짙은 보라 안개 — 원 안을 진한 보라로 채우고 회전 와류를 얹습니다 */
    if (fogA > 0.01) {
      var gr = ctx.createRadialGradient(X, Y - R * 0.16, R * 0.04, X, Y, R);
      gr.addColorStop(0, 'rgba(134,64,224,' + (0.76 * fogA).toFixed(3) + ')');
      gr.addColorStop(0.55, 'rgba(98,42,184,' + (0.74 * fogA).toFixed(3) + ')');
      gr.addColorStop(0.90, 'rgba(60,22,124,' + (0.70 * fogA).toFixed(3) + ')');
      gr.addColorStop(1, 'rgba(60,22,124,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(X, Y, R * 0.995, 0, TAU); ctx.clip();
      ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (i = 0; i < 6; i++) {
        rr = R * (0.20 + i * 0.125);
        a0 = T * (0.55 + (i % 3) * 0.12) * (i % 2 ? -1 : 1) + i * 1.17;
        a1 = a0 + 1.25 + (i % 3) * 0.40;
        ctx.strokeStyle = 'rgba(190,124,255,' + ((i % 2 ? 0.11 : 0.17) * fogA).toFixed(3) + ')';
        ctx.lineWidth = Math.max(2, R * 0.075);
        ctx.beginPath(); ctx.arc(X, Y - R * 0.10, rr, a0, a1); ctx.stroke();
      }
      for (i = 0; i < 4; i++) {
        rr = R * (0.34 + i * 0.155);
        a0 = -T * (0.80 + i * 0.10) + i * 1.9 + 0.4;
        ctx.strokeStyle = 'rgba(226,190,255,' + ((0.16 + (i % 2) * 0.08) * fogA).toFixed(3) + ')';
        ctx.lineWidth = Math.max(1.4, R * 0.032);
        ctx.beginPath(); ctx.arc(X, Y - R * 0.10, rr, a0, a0 + 0.80 + (i % 2) * 0.35); ctx.stroke();
      }
      ctx.restore();
    }
    /* 2) 시전 순간의 따뜻한 흰 섬광 (프리뷰 1타 순간) */
    if (flashA > 0.01) {
      var fg = ctx.createRadialGradient(X, Y, 0, X, Y, R * 0.95);
      fg.addColorStop(0, 'rgba(255,246,228,' + (0.72 * flashA).toFixed(3) + ')');
      fg.addColorStop(0.55, 'rgba(255,222,196,' + (0.34 * flashA).toFixed(3) + ')');
      fg.addColorStop(1, 'rgba(255,222,196,0)');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(X, Y, R * 0.95, 0, TAU); ctx.fill();
    }
    /* 3) 금빛·호박빛 원형 링 */
    if (ringA > 0.01) {
      ctx.strokeStyle = 'rgba(255,146,36,' + (0.34 * ringA).toFixed(3) + ')'; ctx.lineWidth = Math.max(4, R * 0.085);
      ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,172,58,' + (0.98 * ringA).toFixed(3) + ')'; ctx.lineWidth = Math.max(2.2, R * 0.034);
      ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,242,200,' + (0.98 * ringA).toFixed(3) + ')'; ctx.lineWidth = Math.max(1.1, R * 0.014);
      ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,196,96,' + (0.55 * ringA).toFixed(3) + ')'; ctx.lineWidth = Math.max(1, R * 0.009);
      ctx.beginPath(); ctx.arc(X, Y, R * 0.972, 0, TAU); ctx.stroke();
    }
    /* 4) 중앙 깃창(보라·흰색 삼지창) */
    if (staffA > 0.01) {
      var H = Math.min(BARRIER.staffH * V.s, R * 1.18);
      var hdH = H * 0.30, shH = H - hdH;
      ctx.save(); ctx.translate(X, Y + R * 0.02);
      ctx.globalAlpha = clamp(staffA, 0, 1);
      var bg2 = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(8, R * 0.17));
      bg2.addColorStop(0, 'rgba(255,244,255,0.92)'); bg2.addColorStop(0.4, 'rgba(206,140,255,0.60)'); bg2.addColorStop(1, 'rgba(160,92,240,0)');
      ctx.fillStyle = bg2; ctx.beginPath(); ctx.ellipse(0, 0, R * 0.18, R * 0.09, 0, 0, TAU); ctx.fill();
      var beamW = Math.max(3, H * 0.075);
      var lg = ctx.createLinearGradient(0, 0, 0, -H);
      lg.addColorStop(0, 'rgba(190,120,255,0)'); lg.addColorStop(0.35, 'rgba(206,148,255,0.42)');
      lg.addColorStop(0.80, 'rgba(228,188,255,0.52)'); lg.addColorStop(1, 'rgba(190,120,255,0)');
      ctx.fillStyle = lg; ctx.fillRect(-beamW / 2, -H, beamW, H);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(176,104,246,0.92)'; ctx.lineWidth = Math.max(2.4, H * 0.050);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -shH); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,244,255,0.96)'; ctx.lineWidth = Math.max(1, H * 0.018);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -shH); ctx.stroke();
      ctx.save(); ctx.translate(0, -shH);
      ctx.shadowColor = 'rgba(190,118,255,0.95)'; ctx.shadowBlur = Math.max(5, H * 0.10);
      ctx.fillStyle = 'rgba(214,164,255,0.92)';
      ctx.beginPath(); ctx.moveTo(0, 0.03 * H);
      ctx.bezierCurveTo(-0.075 * H, -0.02 * H, -0.072 * H, -0.12 * H, -0.045 * H, -0.17 * H);
      ctx.bezierCurveTo(-0.030 * H, -0.20 * H, -0.012 * H, -0.24 * H, 0, -0.30 * H);
      ctx.bezierCurveTo(0.012 * H, -0.24 * H, 0.030 * H, -0.20 * H, 0.045 * H, -0.17 * H);
      ctx.bezierCurveTo(0.072 * H, -0.12 * H, 0.075 * H, -0.02 * H, 0, 0.03 * H);
      ctx.closePath(); ctx.fill();
      for (i = -1; i <= 1; i += 2) {
        ctx.beginPath(); ctx.moveTo(i * 0.035 * H, 0.02 * H);
        ctx.bezierCurveTo(i * 0.18 * H, 0.02 * H, i * 0.30 * H, -0.04 * H, i * 0.33 * H, -0.15 * H);
        ctx.bezierCurveTo(i * 0.34 * H, -0.20 * H, i * 0.30 * H, -0.235 * H, i * 0.24 * H, -0.225 * H);
        ctx.bezierCurveTo(i * 0.27 * H, -0.19 * H, i * 0.26 * H, -0.13 * H, i * 0.22 * H, -0.095 * H);
        ctx.bezierCurveTo(i * 0.17 * H, -0.05 * H, i * 0.10 * H, -0.03 * H, i * 0.035 * H, -0.035 * H);
        ctx.closePath(); ctx.fill();
      }
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,248,255,0.95)';
      ctx.beginPath(); ctx.moveTo(0, 0.0);
      ctx.bezierCurveTo(-0.04 * H, -0.03 * H, -0.04 * H, -0.11 * H, -0.024 * H, -0.16 * H);
      ctx.bezierCurveTo(-0.014 * H, -0.20 * H, -0.006 * H, -0.24 * H, 0, -0.285 * H);
      ctx.bezierCurveTo(0.006 * H, -0.24 * H, 0.014 * H, -0.20 * H, 0.024 * H, -0.16 * H);
      ctx.bezierCurveTo(0.04 * H, -0.11 * H, 0.04 * H, -0.03 * H, 0, 0.0);
      ctx.closePath(); ctx.fill();
      for (i = -1; i <= 1; i += 2) {
        ctx.beginPath(); ctx.moveTo(i * 0.045 * H, -0.005 * H);
        ctx.bezierCurveTo(i * 0.17 * H, 0.0, i * 0.27 * H, -0.05 * H, i * 0.30 * H, -0.14 * H);
        ctx.bezierCurveTo(i * 0.29 * H, -0.10 * H, i * 0.25 * H, -0.065 * H, i * 0.19 * H, -0.045 * H);
        ctx.bezierCurveTo(i * 0.13 * H, -0.025 * H, i * 0.08 * H, -0.02 * H, i * 0.045 * H, -0.03 * H);
        ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,244,255,0.9)'; ctx.lineWidth = Math.max(1.2, H * 0.02); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-0.085 * H, 0.035 * H); ctx.lineTo(0.085 * H, 0.035 * H); ctx.stroke();
      ctx.restore();
      ctx.restore();
    }
    ctx.restore();
  }
  /* v874 — 공간 결계 1~4타 타격 섬광: 피격 허수아비 위 흰/보라 별빛 + 짧은 번개 스파크 */
  function fxBarrierSpark(f, p, T) {
    var X = wx(f.x), Y = wy(f.y), R = Math.max(8, (f.r || 0.95) * V.s);
    var a = clamp(1 - p, 0, 1), q = easeOutCubic(clamp(p / 0.45, 0, 1));
    var v = f.idx || 0, seed = f.seed || 1, i, ang, len;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    var gr = ctx.createRadialGradient(X, Y, 0, X, Y, R * (0.7 + 0.5 * q));
    gr.addColorStop(0, 'rgba(255,255,255,' + (0.92 * a).toFixed(3) + ')');
    gr.addColorStop(0.35, 'rgba(226,186,255,' + (0.60 * a).toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(160,92,240,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, R * (0.7 + 0.5 * q), 0, TAU); ctx.fill();
    var big = (v === 3) ? 1.35 : 1.0;
    var rays = (v === 3) ? 8 : 4;
    ctx.lineCap = 'round';
    for (i = 0; i < rays; i++) {
      ang = (i * TAU / rays) + (seed * 0.7) + (v % 2 ? 0.35 : 0.10) + (T * 0.6);
      len = R * big * (0.55 + 0.50 * q) * (i % 2 ? 0.72 : 1);
      ctx.strokeStyle = 'rgba(196,132,255,' + (0.80 * a).toFixed(3) + ')'; ctx.lineWidth = Math.max(2.4, R * 0.13);
      ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(ang) * len * 0.8, Y + Math.sin(ang) * len * 0.8); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,248,255,' + (0.95 * a).toFixed(3) + ')'; ctx.lineWidth = Math.max(1.5, R * 0.075);
      ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(ang) * len, Y + Math.sin(ang) * len); ctx.stroke();
    }
    var cr = R * 0.20 * (0.6 + 0.5 * q) * big;
    ctx.fillStyle = 'rgba(255,255,255,' + (0.95 * a).toFixed(3) + ')';
    ctx.beginPath(); ctx.moveTo(X, Y - cr); ctx.lineTo(X + cr * 0.7, Y); ctx.lineTo(X, Y + cr); ctx.lineTo(X - cr * 0.7, Y); ctx.closePath(); ctx.fill();
    if (v >= 1) {
      for (var k = 0; k < 2 + (v === 3 ? 1 : 0); k++) {
        var ba = seed * 1.3 + k * 2.1 + v * 0.9;
        var bx = X, by = Y, segs = 3;
        ctx.strokeStyle = 'rgba(240,232,255,' + (0.90 * a).toFixed(3) + ')'; ctx.lineWidth = Math.max(1.1, R * 0.05);
        ctx.beginPath(); ctx.moveTo(bx, by);
        for (var sj = 1; sj <= segs; sj++) {
          var lr = R * (0.34 + 0.50 * q) * (sj / segs) * (0.85 + 0.30 * ((seed + sj * 7 + k) % 5) / 5);
          var ja = ba + (sj % 2 ? 0.55 : -0.50) * (sj === segs ? 0.4 : 1);
          bx += Math.cos(ja) * lr / segs * 1.4; by += Math.sin(ja) * lr / segs * 1.4 - R * 0.04 * sj;
          ctx.lineTo(bx, by);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  function fxBlades(f, p, T) {
    /* v812 — 1100070 회전하는 칼날: 7.0초 동안 캐릭터(0,0) 중심 r=3m 궤도를 돕니다 */
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var alpha = p < 0.06 ? p / 0.06 : (p > 0.9 ? (1 - p) / 0.1 : 1);
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.strokeStyle = rgba(f.color, 0.55); ctx.lineWidth = 1.6; ctx.setLineDash([5, 5]); ctx.lineDashOffset = -T * 30;
    ctx.beginPath(); ctx.arc(X, Y, R * 0.8, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    var N = 5;
    for (var i = 0; i < N; i++) {
      var a = T * 5.2 + i * TAU / N;
      var bx = X + Math.cos(a) * R * 0.8, by = Y + Math.sin(a) * R * 0.8;
      var tang = a + Math.PI / 2;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(tang);
      ctx.fillStyle = rgba(f.color, 0.95); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(0.42 * V.s, 0); ctx.lineTo(-0.16 * V.s, -0.10 * V.s); ctx.lineTo(-0.28 * V.s, 0); ctx.lineTo(-0.16 * V.s, 0.10 * V.s); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      // 궤적 호
      ctx.strokeStyle = rgba(f.color, 0.45); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(X, Y, R * 0.8, a - 0.75, a); ctx.stroke();
    }
    ctx.restore();
  }

  function fxCircleGlow(f, p, T) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var alpha = p < 0.15 ? p / 0.15 : (p > 0.7 ? (1 - p) / 0.3 : 1);
    ctx.save(); ctx.globalAlpha = alpha * 0.9;
    ctx.fillStyle = rgba(f.color, 0.07); ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(f.color, 0.55); ctx.lineWidth = 1.6; ctx.setLineDash([6, 6]); ctx.lineDashOffset = T * 16;
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
  }

  function fxDashTrail(f, p) {
    var X1 = wx(f.x1), Y1 = wy(f.y1), X2 = wx(f.x2), Y2 = wy(f.y2);
    var alpha = 1 - p;
    ctx.save(); ctx.lineCap = 'round';
    var grad = ctx.createLinearGradient(X1, Y1, X2, Y2);
    grad.addColorStop(0, rgba(f.color, 0)); grad.addColorStop(0.5, rgba(f.color, 0.5 * alpha)); grad.addColorStop(1, rgba(f.color, 0.12 * alpha));
    ctx.strokeStyle = grad; ctx.lineWidth = 18 * (1 - p * 0.5);
    ctx.beginPath(); ctx.moveTo(X1, Y1 - 20); ctx.lineTo(X2, Y2 - 20); ctx.stroke();
    ctx.strokeStyle = rgba(f.c2 || '#fff', 0.85 * alpha); ctx.lineWidth = 2.6;
    var q = easeOut(clamp(p / 0.4, 0, 1));
    ctx.beginPath(); ctx.moveTo(X1, Y1 - 22); ctx.lineTo(lerp(X1, X2, q), lerp(Y1, Y2, q) - 22); ctx.stroke();
    // 속도선
    var nx = -(Y2 - Y1), ny = (X2 - X1), nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
    for (var i = 0; i < 4; i++) {
      var off = (i - 1.5) * 9;
      ctx.strokeStyle = rgba(i % 2 ? f.color : (f.c2 || '#fff'), 0.5 * alpha); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(lerp(X1, X2, 0.15 + i * 0.05) + nx * off, lerp(Y1, Y2, 0.15 + i * 0.05) + ny * off - 18);
      ctx.lineTo(lerp(X1, X2, q) + nx * off, lerp(Y1, Y2, q) + ny * off - 18); ctx.stroke();
    }
    ctx.restore();
  }

  function fxIai(f, p) {
    var X = wx(f.x), Yn = wy(f.yNear), Yf = wy(f.yFar);
    var q = easeOutCubic(clamp(p / 0.35, 0, 1)), alpha = 1 - clamp((p - 0.4) / 0.6, 0, 1);
    ctx.save(); ctx.lineCap = 'round';
    // 길게 긋는 일섬 선 — 붉은 화염 검기
    var ye = lerp(Yf, Yn, 1 - q);
    var g0 = ctx.createLinearGradient(0, Yf, 0, Yn);
    g0.addColorStop(0, rgba(f.color, 0)); g0.addColorStop(0.5, rgba(f.color, 0.45 * alpha)); g0.addColorStop(1, rgba(f.color, 0.15 * alpha));
    ctx.strokeStyle = g0; ctx.lineWidth = Math.max(20, f.w * V.s * 0.72);
    ctx.beginPath(); ctx.moveTo(X, Yn); ctx.lineTo(X, ye); ctx.stroke();
    var g = ctx.createLinearGradient(0, Yf, 0, Yn);
    g.addColorStop(0, rgba(f.color, 0)); g.addColorStop(0.5, rgba(f.color, 0.92 * alpha)); g.addColorStop(1, rgba(f.color, 0.3 * alpha));
    ctx.strokeStyle = g; ctx.lineWidth = Math.max(10, f.w * V.s * 0.42);
    ctx.beginPath(); ctx.moveTo(X, Yn); ctx.lineTo(X, ye); ctx.stroke();
    ctx.strokeStyle = rgba(f.c2 || '#fff', 0.95 * alpha); ctx.lineWidth = Math.max(3, f.w * V.s * 0.12);
    ctx.beginPath(); ctx.moveTo(X, Yn); ctx.lineTo(X, ye); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * alpha) + ')'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(X, Yn); ctx.lineTo(X, ye); ctx.stroke();
    // 옆으로 퍼지는 잔선 + 불티
    for (var i = 0; i < 5; i++) {
      var xx = X + (i - 2) * f.w * V.s * 0.2;
      ctx.strokeStyle = rgba(i % 2 ? (f.c2 || '#fff') : f.color, 0.55 * alpha); ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(xx, Yn); ctx.lineTo(xx + (i - 2) * 6, lerp(Yn, Yf, q * (0.5 + i * 0.1))); ctx.stroke();
    }
    for (var k = 0; k < 7; k++) {
      var t = ((k * 0.137 + p * 0.5) % 1), ey = lerp(Yn, ye, t), ex = X + Math.sin(k * 2.1 + p * 12) * f.w * V.s * 0.28;
      ctx.fillStyle = rgba(k % 2 ? f.c2 || '#fff' : f.color, 0.8 * alpha);
      ctx.beginPath(); ctx.arc(ex, ey, 1.8 + (k % 3), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function fxEclipse(f, p, T) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var alpha = 1 - clamp((p - 0.6) / 0.4, 0, 1);
    ctx.save();
    // 어두운 월식 원
    ctx.fillStyle = rgba('#151a2e', 0.55 * alpha);
    ctx.beginPath(); ctx.arc(X, Y, R * (0.5 + 0.5 * easeOut(p)), 0, TAU); ctx.fill();
    // 초승달
    var cr = R * 0.82;
    ctx.save();
    ctx.beginPath(); ctx.arc(X, Y, cr, 0, TAU); ctx.arc(X + cr * 0.42, Y - cr * 0.18, cr * 0.92, 0, TAU, true); ctx.clip();
    ctx.fillStyle = rgba(f.color, 0.95 * alpha); ctx.beginPath(); ctx.arc(X, Y, cr, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = rgba('#fff', 0.5 * alpha); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(X, Y, R * (0.5 + 0.5 * easeOut(p)), 0, TAU); ctx.stroke();
    ctx.restore();
  }

  function fxWaveRect(f, p) {
    var X = wx(f.x), Yn = wy(f.yNear), Yf = wy(f.yFar), W = f.w * V.s;
    var q = easeOut(p), alpha = 1 - p * 0.85;
    ctx.save();
    for (var i = 0; i < (f.big ? 3 : 2); i++) {
      var qq = clamp((q - i * 0.10) / (1 - 0.2), 0, 1);
      if (qq <= 0) continue;
      var yy = lerp(Yn, Yf, qq);
      var aa = alpha * (1 - qq * 0.5);
      // 위로 볼록한 파동 팔
      ctx.strokeStyle = rgba(f.color, 0.30 * aa); ctx.lineWidth = (f.big ? 16 : 11);
      ctx.beginPath(); ctx.moveTo(X - W / 2, yy + 14); ctx.quadraticCurveTo(X, yy - 46, X + W / 2, yy + 14); ctx.stroke();
      ctx.strokeStyle = rgba(f.color, 0.95 * aa); ctx.lineWidth = f.big ? 5.5 : 4;
      ctx.beginPath(); ctx.moveTo(X - W / 2, yy + 14); ctx.quadraticCurveTo(X, yy - 46, X + W / 2, yy + 14); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.8 * aa) + ')'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(X - W / 2 * 0.8, yy + 12); ctx.quadraticCurveTo(X, yy - 40, X + W / 2 * 0.8, yy + 12); ctx.stroke();
    }
    ctx.restore();
  }

  function fxHarmony(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var q = easeOut(p), alpha = 1 - p * 0.8;
    ctx.save();
    for (var i = 0; i < 3; i++) {
      var qq = clamp(q - i * 0.14, 0, 1);
      if (qq <= 0) continue;
      var aa = alpha * (1 - qq * 0.6);
      var Rq = R * (0.25 + 0.75 * qq);
      ctx.strokeStyle = rgba(f.color, 0.85 * aa); ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.ellipse(X, Y, Rq, Rq * 0.72, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = rgba('#fff', 0.55 * aa); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(X, Y, Rq, Rq * 0.72, 0, 0, TAU); ctx.stroke();
    }
    // 위로 번지는 빛
    var gr = ctx.createRadialGradient(X, Y, 0, X, Y, R * q);
    gr.addColorStop(0, rgba(f.color, 0.30 * alpha)); gr.addColorStop(1, rgba(f.color, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(X, Y, R * q, R * q * 0.72, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function fxSpiral(f, p, T) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var alpha = p < 0.12 ? p / 0.12 : (p > 0.85 ? (1 - p) / 0.15 : 1);
    ctx.save(); ctx.globalAlpha = alpha; ctx.lineCap = 'round';
    for (var i = 0; i < 5; i++) {
      var a0 = T * 6 + i * 1.26;
      var rr = R * (0.25 + 0.68 * ((i % 3) / 2));
      ctx.strokeStyle = rgba(f.color, 0.7); ctx.lineWidth = 3;
      ctx.beginPath();
      for (var j = 0; j <= 14; j++) {
        var t = j / 14, a = a0 + t * 2.3, r = rr * (0.55 + 0.45 * t);
        var px = X + Math.cos(a) * r, py = Y + Math.sin(a) * r * 0.82;
        if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.strokeStyle = rgba('#fff', 0.5); ctx.lineWidth = 1.2; ctx.stroke();
    }
    ctx.restore();
  }

  function fxChainLine(f, p) {
    var X1 = wx(f.x1), Y1 = wy(f.y1), X2 = wx(f.x2), Y2 = wy(f.y2);
    var q = easeOutCubic(clamp(p / 0.4, 0, 1)), alpha = 1 - clamp((p - 0.65) / 0.35, 0, 1);
    var ex = lerp(X1, X2, q), ey = lerp(Y1, Y2, q);
    ctx.save();
    // 사슬 고리
    var dist = Math.hypot(ex - X1, ey - Y1), N = Math.max(3, Math.floor(dist / 14));
    ctx.strokeStyle = rgba(f.color, 0.95 * alpha); ctx.lineWidth = 3;
    for (var i = 0; i < N; i++) {
      var t = (i + 0.5) / N, mx = lerp(X1, ex, t), my = lerp(Y1, ey, t);
      var rot = Math.atan2(ey - Y1, ex - X1) + (i % 2 ? 0 : Math.PI / 2) * 0.0;
      ctx.save(); ctx.translate(mx, my); ctx.rotate(rot);
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 4.2, i % 2 ? 0.5 : -0.5, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    // 묶이는 고리
    if (p > 0.25) {
      var gx = wx(f.x), gy = wy(f.y) - V.s * 0.4;
      ctx.strokeStyle = rgba(f.color, 0.9 * alpha); ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.ellipse(gx, gy, V.s * 0.42 * (1.05 - 0.2 * q), V.s * 0.62 * (1.05 - 0.15 * q), 0, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(gx, gy + V.s * 0.35, V.s * 0.5 * (1.03 - 0.15 * q), V.s * 0.2, 0, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }

  function fxPrison(f, p) {
    var X = wx(f.x), Y = wy(f.y);
    var q = easeOutCubic(clamp(p / 0.3, 0, 1)), alpha = 1 - clamp((p - 0.65) / 0.35, 0, 1);
    var k = V.s;
    ctx.save(); ctx.globalAlpha = alpha;
    // 얼음 기둥 우리
    for (var i = 0; i < 7; i++) {
      var a = i * TAU / 7, bx = X + Math.cos(a) * 0.56 * k, by = Y - 0.42 * k + Math.sin(a) * 0.2 * k;
      var hh = (0.95 + (i % 3) * 0.12) * k * q;
      ctx.save(); ctx.translate(bx, Y + Math.sin(a) * 0.1 * k); ctx.rotate((i % 2 ? 1 : -1) * 0.08);
      ctx.fillStyle = rgba(f.color, 0.8); ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-0.11 * k, 0); ctx.lineTo(-0.06 * k, -hh * 0.85); ctx.lineTo(0, -hh); ctx.lineTo(0.07 * k, -hh * 0.82); ctx.lineTo(0.11 * k, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.45)';
      ctx.beginPath(); ctx.moveTo(-0.02 * k, 0); ctx.lineTo(0, -hh); ctx.lineTo(0.05 * k, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // 바닥 서리 고리
    ctx.strokeStyle = rgba(f.color, 0.85); ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(X, Y, 0.62 * k, 0.22 * k, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = rgba(f.color, 0.16); ctx.fill();
    ctx.restore();
  }

  function fxLantern(f, p, T) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var alpha = p < 0.15 ? p / 0.15 : (p > 0.82 ? (1 - p) / 0.18 : 1);
    ctx.save();
    ctx.fillStyle = rgba(f.color, 0.07 * alpha); ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(f.color, 0.7 * alpha); ctx.lineWidth = 1.6; ctx.setLineDash([5, 5]); ctx.lineDashOffset = -T * 12;
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    for (var i = 0; i < 5; i++) {
      var a = i * 1.257 + 0.4, rr = R * (0.28 + 0.42 * ((i * 29) % 5) / 5);
      var bx = X + Math.cos(a) * rr, rise = ((T * 0.28 + i * 0.21) % 1);
      var by = Y + Math.sin(a) * rr * 0.7 - rise * 0.9 * V.s;
      var la = Math.sin(rise * Math.PI) * alpha;
      ctx.globalAlpha = la;
      ctx.fillStyle = rgba(f.color, 0.85);
      roundRect(bx - 0.12 * V.s, by - 0.17 * V.s, 0.24 * V.s, 0.34 * V.s, 0.08 * V.s); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,180,.95)'; ctx.beginPath(); ctx.arc(bx, by, 0.07 * V.s, 0, TAU); ctx.fill();
      var gr = ctx.createRadialGradient(bx, by, 0, bx, by, 0.5 * V.s);
      gr.addColorStop(0, rgba('#ffe9a8', 0.55)); gr.addColorStop(1, rgba('#ffe9a8', 0));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(bx, by, 0.5 * V.s, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function fxLine(f, p) {
    var X1 = wx(f.x1), Y1 = wy(f.y1), X2 = wx(f.x2), Y2 = wy(f.y2);
    var alpha = 1 - p;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.color, 0.35 * alpha); ctx.lineWidth = f.w * 3;
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(X2, Y2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.9 * alpha) + ')'; ctx.lineWidth = f.w;
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(X2, Y2); ctx.stroke();
    ctx.restore();
  }

  function fxGhostDash(f, p) {
    var X1 = wx(f.x1), Y1 = wy(f.y1), X2 = wx(f.x2), Y2 = wy(f.y2);
    var alpha = 1 - p;
    ctx.save();
    for (var i = 0; i < 4; i++) {
      var t = 0.2 + i * 0.2, px = lerp(X1, X2, t * clamp(p * 3, 0, 1)), py = lerp(Y1, Y2, t * clamp(p * 3, 0, 1));
      ctx.fillStyle = rgba(f.color, (0.28 - i * 0.05) * alpha + 0.06);
      ctx.beginPath(); ctx.ellipse(px, py - 0.5 * V.s, 0.26 * V.s, 0.7 * V.s, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }


  /* ---------- 패턴 세분화 이펙트 ---------- */
  function fxStab(f, p) {
    var X1 = wx(f.x1), Y1 = wy(f.y1), X2 = wx(f.x2), Y2 = wy(f.y2);
    var q = easeOutCubic(clamp(p / 0.28, 0, 1)), alpha = 1 - clamp((p - 0.45) / 0.55, 0, 1);
    var ex = lerp(X1, X2, q), ey = lerp(Y1, Y2, q);
    var ang = Math.atan2(Y2 - Y1, X2 - X1), nx = -Math.sin(ang), ny = Math.cos(ang);
    ctx.save();
    ctx.lineCap = 'round';
    // 굵은 창기둥(테이퍼)
    ctx.strokeStyle = rgba(f.color, 0.22 * alpha); ctx.lineWidth = 22;
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(ex, ey); ctx.stroke();
    for (var s = -1; s <= 1; s++) {
      var off = s * 0.14 * V.s;
      ctx.strokeStyle = rgba(f.color, (s === 0 ? 0.95 : 0.6) * alpha);
      ctx.lineWidth = s === 0 ? 7 : 3.2;
      ctx.beginPath(); ctx.moveTo(X1 + nx * off * 0.4, Y1 + ny * off * 0.4); ctx.lineTo(ex + nx * off, ey + ny * off); ctx.stroke();
    }
    ctx.strokeStyle = rgba(f.c2 || '#fff', 0.95 * alpha); ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(lerp(X1, ex, 0.12), lerp(Y1, ey, 0.12)); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.9 * alpha) + ')'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(lerp(X1, ex, 0.2), lerp(Y1, ey, 0.2)); ctx.lineTo(ex, ey); ctx.stroke();
    // 찌르기 끝 별 섬광
    if (q > 0.7) {
      var st = (q - 0.7) / 0.3 * alpha, L = (f.big ? 0.62 : 0.42) * V.s;
      for (var k = 0; k < 8; k++) {
        var a = ang + k * Math.PI / 4 + 0.2;
        var Lk = L * (k % 2 ? 0.55 : 1);
        ctx.strokeStyle = rgba(k % 2 ? (f.c2 || '#fff') : '#ffffff', 0.9 * st); ctx.lineWidth = k % 2 ? 1.6 : 2.2;
        ctx.beginPath(); ctx.moveTo(X2 + Math.cos(a) * 2, Y2 + Math.sin(a) * 2); ctx.lineTo(X2 + Math.cos(a) * Lk, Y2 + Math.sin(a) * Lk); ctx.stroke();
      }
      var gr = ctx.createRadialGradient(X2, Y2, 0, X2, Y2, 0.5 * V.s);
      gr.addColorStop(0, rgba(f.c2 || '#fff', 0.82 * st)); gr.addColorStop(1, rgba(f.color, 0));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X2, Y2, 0.5 * V.s, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function fxSingleSlash(f, p) {
    var q = easeOutCubic(p), alpha = 1 - p * 0.8;
    var X = wx(f.x), Y = wy(f.y), R = f.R * V.s;
    var span = 2.0, s0 = f.ang - span / 2, s1 = s0 + span * q;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.color, 0.20 * alpha); ctx.lineWidth = f.wid * 3.4;
    ctx.beginPath(); ctx.arc(X, Y, R, s0, s1); ctx.stroke();
    ctx.strokeStyle = rgba(f.color, 0.96 * alpha); ctx.lineWidth = f.wid;
    ctx.beginPath(); ctx.arc(X, Y, R, s0, s1); ctx.stroke();
    ctx.strokeStyle = rgba(f.c2 || '#fff', 0.95 * alpha); ctx.lineWidth = Math.max(1.8, f.wid * 0.52);
    ctx.beginPath(); ctx.arc(X, Y, R, s0 + span * q * 0.35, s1); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * alpha) + ')'; ctx.lineWidth = Math.max(1.2, f.wid * 0.22);
    ctx.beginPath(); ctx.arc(X, Y, R, s0 + span * q * 0.55, s1); ctx.stroke();
    if (p < 0.5) {
      var tx = X + Math.cos(s1) * R, ty = Y + Math.sin(s1) * R;
      ctx.fillStyle = rgba(f.c2 || '#fff', Math.max(0, 0.75 - p * 1.3));
      ctx.beginPath(); ctx.arc(tx, ty, Math.max(2.5, R * 0.08), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function fxTripleFan(f, p) {
    var X1 = wx(f.x1), Y1 = wy(f.y1), X2 = wx(f.x2), Y2 = wy(f.y2);
    var baseAng = Math.atan2(Y2 - Y1, X2 - X1), len = Math.hypot(X2 - X1, Y2 - Y1);
    var q = easeOutCubic(clamp(p / 0.3, 0, 1)), alpha = 1 - clamp((p - 0.5) / 0.5, 0, 1);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    var spread = f.spreadA || 0.3, tips = [];
    for (var k = -1; k <= 1; k++) {
      var a = baseAng + k * spread;
      var ex = X1 + Math.cos(a) * len, ey = Y1 + Math.sin(a) * len;
      tips.push([ex, ey]);
      var qq = easeOutCubic(clamp((p - (k + 1) * 0.04) / 0.3, 0, 1));
      var tx = lerp(X1, ex, qq), ty = lerp(Y1, ey, qq);
      ctx.strokeStyle = rgba(f.color, 0.22 * alpha); ctx.lineWidth = 14;
      ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.strokeStyle = rgba(k === 0 ? f.color : (f.c2 || f.color), 0.92 * alpha); ctx.lineWidth = k === 0 ? 4.6 : 3.2;
      ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * alpha) + ')'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(tx, ty); ctx.stroke();
    }
    // 부채꼴 외곽 삼각 연결선
    if (q > 0.75) {
      var ta = (q - 0.75) / 0.25 * alpha;
      ctx.strokeStyle = rgba(f.c2 || '#fff', 0.8 * ta); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(tips[0][0], tips[0][1]); ctx.lineTo(tips[2][0], tips[2][1]); ctx.stroke();
      ctx.strokeStyle = rgba(f.color, 0.6 * ta); ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(tips[0][0], tips[0][1]); ctx.lineTo(lerp(tips[0][0], tips[1][0], 0.72), lerp(tips[0][1], tips[1][1], 0.72));
      ctx.lineTo(tips[2][0], tips[2][1]); ctx.stroke();
    }
    ctx.restore();
  }

  function fxFlurry(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var n = f.n || 6;
    ctx.save(); ctx.lineCap = 'round';
    var seed = f.seed || 1;
    for (var k = 0; k < n; k++) {
      var st = (k / n) * 0.62;
      var lp = (p - st) / 0.34;
      if (lp < 0 || lp > 1) continue;
      var q = easeOutCubic(lp), alpha = 1 - lp * 0.75;
      var sa = (seed * 13.7 + k * 2.399);
      var ang = sa % TAU, offx = Math.cos(sa * 1.7) * R * 0.34, offy = Math.sin(sa * 2.3) * R * 0.28;
      var col = (k % 3 === 1) ? (f.c2 || f.color) : f.color;
      var cx = X + offx, cy = Y + offy;
      if (f.punch) {
        var rr = R * (0.32 + 0.14 * (k % 3)) * (0.5 + 0.5 * q);
        ctx.strokeStyle = rgba(col, 0.9 * alpha); ctx.lineWidth = 4.5 * (1 - lp) + 1;
        ctx.beginPath(); ctx.arc(cx, cy, rr, 0, TAU); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * alpha) + ')'; ctx.lineWidth = 2;
        for (var r = 0; r < 5; r++) {
          var ra = ang + r * TAU / 5;
          ctx.beginPath(); ctx.moveTo(cx + Math.cos(ra) * rr * 0.3, cy + Math.sin(ra) * rr * 0.3); ctx.lineTo(cx + Math.cos(ra) * rr * 1.35, cy + Math.sin(ra) * rr * 1.35); ctx.stroke();
        }
        continue;
      }
      // 난무 참격: 서로 다른 각도의 굵은 호
      var span = 1.25 + (k % 3) * 0.25;
      var dirn = k % 2 ? 1 : -1;
      var a0 = ang - span / 2 * dirn, a1 = a0 + span * q * dirn;
      var lo = Math.min(a0, a1), hi = Math.max(a0, a1);
      var rr2 = R * (0.78 + (k % 4) * 0.06);
      ctx.strokeStyle = rgba(f.color, 0.20 * alpha); ctx.lineWidth = 14;
      ctx.beginPath(); ctx.arc(cx, cy, rr2, lo, hi); ctx.stroke();
      ctx.strokeStyle = rgba(col, 0.95 * alpha); ctx.lineWidth = 4.6;
      ctx.beginPath(); ctx.arc(cx, cy, rr2, lo, hi); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * alpha) + ')'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, rr2, lo, hi); ctx.stroke();
      // 잔상 선
      ctx.strokeStyle = rgba(f.c2 || '#fff', 0.35 * alpha); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a0) * R * 0.4, cy + Math.sin(a0) * R * 0.4); ctx.lineTo(cx + Math.cos(a0) * R * 0.95, cy + Math.sin(a0) * R * 0.95); ctx.stroke();
    }
    ctx.restore();
  }

  function fxCross(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var q = easeOutCubic(clamp(p / 0.35, 0, 1)), alpha = 1 - clamp((p - 0.45) / 0.55, 0, 1);
    var a0 = f.ang || 0, lens = 45 * Math.PI / 180, wid = f.wid || 7;
    ctx.save(); ctx.lineCap = 'round';
    for (var k = 0; k < 2; k++) {
      var a = a0 + (k ? 1 : -1) * lens;
      var dx = Math.cos(a) * R * q, dy = Math.sin(a) * R * q;
      var col = k ? (f.c2 || '#fff') : f.color;
      ctx.strokeStyle = rgba(f.color, 0.24 * alpha); ctx.lineWidth = wid * 3.2;
      ctx.beginPath(); ctx.moveTo(X - dx, Y - dy); ctx.lineTo(X + dx, Y + dy); ctx.stroke();
      ctx.strokeStyle = rgba(col, 0.95 * alpha); ctx.lineWidth = wid;
      ctx.beginPath(); ctx.moveTo(X - dx, Y - dy); ctx.lineTo(X + dx, Y + dy); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.9 * alpha) + ')'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(X - dx * 0.75, Y - dy * 0.75); ctx.lineTo(X + dx * 0.75, Y + dy * 0.75); ctx.stroke();
    }
    if (p < 0.5) {
      var st = (0.5 - p) * 2;
      var gr = ctx.createRadialGradient(X, Y, 0, X, Y, R * 0.55);
      gr.addColorStop(0, 'rgba(255,255,255,' + (0.9 * st) + ')'); gr.addColorStop(0.5, rgba(f.c2 || '#fff', 0.5 * st)); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, R * 0.55, 0, TAU); ctx.fill();
      for (var j = 0; j < 4; j++) {
        var aj = a0 + j * Math.PI / 4 + Math.PI / 8;
        ctx.strokeStyle = rgba(f.c2 || '#fff', 0.85 * st); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(X + Math.cos(aj) * R * 0.15, Y + Math.sin(aj) * R * 0.15); ctx.lineTo(X + Math.cos(aj) * R * 0.78, Y + Math.sin(aj) * R * 0.78); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function fxSpinRing(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var q = easeOutCubic(clamp(p / 0.4, 0, 1)), alpha = 1 - clamp((p - 0.5) / 0.5, 0, 1);
    var dir = f.dir || 1;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.color, 0.28 * alpha); ctx.lineWidth = 2;
    ctx.setLineDash([9, 6]); ctx.lineDashOffset = -dir * q * 60;
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    for (var k = 0; k < 3; k++) {
      var a0 = dir * q * 5.2 + k * TAU / 3;
      var a1 = a0 + dir * (1.5 + 0.9 * q);
      var col = k === 1 ? (f.c2 || f.color) : f.color;
      ctx.strokeStyle = rgba(f.color, 0.22 * alpha); ctx.lineWidth = 16;
      ctx.beginPath(); ctx.arc(X, Y, R * (0.84 + k * 0.06), a0, a1, dir < 0); ctx.stroke();
      ctx.strokeStyle = rgba(col, 0.95 * alpha); ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(X, Y, R * (0.84 + k * 0.06), a0, a1, dir < 0); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * alpha) + ')'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(X, Y, R * (0.84 + k * 0.06), a0, a1, dir < 0); ctx.stroke();
    }
    ctx.restore();
  }

  function fxShockLines(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s * (0.35 + 0.75 * easeOut(p));
    var alpha = 1 - p;
    ctx.save(); ctx.lineCap = 'round';
    for (var i = 0; i < (f.n || 8); i++) {
      var a = i * TAU / (f.n || 8) + 0.3;
      ctx.strokeStyle = rgba(i % 2 ? (f.c2 || '#fff') : f.color, 0.85 * alpha); ctx.lineWidth = 2.4 * alpha + 0.8;
      ctx.beginPath(); ctx.moveTo(X + Math.cos(a) * R * 0.45, Y + Math.sin(a) * R * 0.45); ctx.lineTo(X + Math.cos(a) * R, Y + Math.sin(a) * R); ctx.stroke();
    }
    ctx.restore();
  }

  function fxGhostStep(f, p) {
    var alpha = (1 - p) * (f.white ? 0.72 : 0.5);
    var k = V.s, H = effectCharH(k), W = H * effectCharRatio(), ech = effectChar();
    var gx = wx(f.x), gy = wy(f.y || 0);
    ctx.save();
    ctx.globalAlpha = alpha;
    var gr = ctx.createRadialGradient(gx, gy - H * 0.5, 0, gx, gy - H * 0.5, H * 0.7);
    gr.addColorStop(0, rgba(f.c2 || '#fff', 0.5)); gr.addColorStop(0.5, rgba(f.color, 0.45)); gr.addColorStop(1, rgba(f.color, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(gx, gy - H * 0.5, W * 0.55, H * 0.58, 0, 0, TAU); ctx.fill();
    if (f.white) {
      /* v834 — 쌍검 가르기 돌진 잔상: 하얀/회백색 고스트 실루엣 */
      var silG = charSil2('#cbd9e6');
      if (silG) { ctx.globalAlpha = alpha * 0.95; ctx.drawImage(silG, gx - W / 2, gy - H, W, H); }
      else if (ech) { ctx.globalAlpha = alpha * 0.55; ctx.drawImage(ech, gx - W / 2, gy - H, W, H); }
    } else if (ech) { ctx.globalAlpha = alpha * 0.55; ctx.drawImage(ech, gx - W / 2, gy - H, W, H); }
    ctx.restore();
  }

  /* v834 — 쌍검 가르기(1090030)·재돌진(1090031) 전용 이펙트 (자사 2D hunt2d.js 와 같은 순서·색·타이밍) */
  /* ① 쌍검 발도 — 캐릭터 앞 양손에 빛나는 하늘빛·흰색 쌍검 두 자루가 펼쳐짐 */
  function fxTwinDraw(f, p) {
    var u = V.s, X = wx(f.x), Y = wy(f.y);
    var ang = f.ang || 0, q = easeOutCubic(clamp(p / 0.45, 0, 1)), alpha = p < 0.55 ? 1 : clamp((1 - p) / 0.45, 0, 1);
    ctx.save(); ctx.lineCap = 'round';
    var R = (0.55 + 0.45 * q) * 0.95 * u;
    var gr = ctx.createRadialGradient(X, Y, 0, X, Y, R);
    gr.addColorStop(0, 'rgba(255,255,255,' + (0.86 * alpha) + ')');
    gr.addColorStop(0.35, rgba(f.color, 0.60 * alpha));
    gr.addColorStop(1, rgba(f.color, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
    for (var k = 0; k < 2; k++) {
      var a = ang + (k ? 0.52 : -0.52);
      var r0 = 0.16 * u, r1 = (0.55 + 0.55 * q) * u;
      var bx = X + Math.cos(a) * r0, by = Y + Math.sin(a) * r0;
      var ex = X + Math.cos(a) * r1, ey = Y + Math.sin(a) * r1;
      ctx.strokeStyle = rgba(f.color, 0.55 * alpha); ctx.lineWidth = Math.max(4.5, 0.22 * u);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.96 * alpha) + ')'; ctx.lineWidth = Math.max(1.6, 0.075 * u);
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke();
    }
    ctx.restore();
  }
  /* ③ 관통 섬광 — 지나온 직선 경로에 흰색·하늘색 사선 검기 여러 줄이 동시에 번쩍 */
  function fxTwinSlashLines(f, p) {
    var u = V.s, X1 = wx(f.x1), Y1 = wy(f.y1), X2 = wx(f.x2), Y2 = wy(f.y2);
    var q = easeOutCubic(clamp(p / 0.16, 0, 1));
    var alpha = p < 0.3 ? 1 : clamp((1 - p) / 0.7, 0, 1);
    var dx = X2 - X1, dy = Y2 - Y1, len = Math.hypot(dx, dy) || 1;
    var ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
    var mx = (X1 + X2) / 2, my = (Y1 + Y2) / 2;
    var SK = [-2, -1, 0, 1, 2];
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.color, 0.26 * alpha); ctx.lineWidth = Math.max(8, 0.42 * u) * (0.5 + 0.5 * q);
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(X2, Y2); ctx.stroke();
    for (var i = 0; i < SK.length; i++) {
      var k0 = SK[i], off = k0 * 0.30 * u, rot = k0 * 0.045, cs = Math.cos(rot), sn = Math.sin(rot);
      var half = len * 0.5 * (0.82 + 0.18 * (1 - Math.abs(k0) * 0.18)) * q;
      var cx0 = mx + nx * off, cy0 = my + ny * off;
      var ax = cx0 - (ux * cs - uy * sn) * half, ay = cy0 - (ux * sn + uy * cs) * half;
      var bx = cx0 + (ux * cs - uy * sn) * half, by = cy0 + (ux * sn + uy * cs) * half;
      ctx.strokeStyle = rgba(f.color, 0.30 * alpha); ctx.lineWidth = Math.max(5, 0.25 * u);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = rgba(i % 2 ? (f.c2 || '#fff') : f.color, 0.95 * alpha); ctx.lineWidth = Math.max(2, 0.085 * u);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * alpha) + ')'; ctx.lineWidth = Math.max(1.1, 0.042 * u);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
    ctx.restore();
  }
  /* ③ 지나온 직선 경로의 얇은 검기 잔상 — 서서히 페이드아웃 */
  function fxTwinPathFade(f, p) {
    var u = V.s, X1 = wx(f.x1), Y1 = wy(f.y1), X2 = wx(f.x2), Y2 = wy(f.y2);
    var alpha = p < 0.12 ? p / 0.12 : clamp((1 - p) / 0.88, 0, 1);
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.color, 0.55 * alpha); ctx.lineWidth = Math.max(2.4, 0.15 * u) * (1 - p * 0.7);
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(X2, Y2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.72 * alpha) + ')'; ctx.lineWidth = Math.max(1, 0.05 * u) * (1 - p * 0.6);
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(X2, Y2); ctx.stroke();
    ctx.restore();
  }
  /* ④ 도착 지점을 중심으로 넓은 가로 원형(반원) 베기 링 */
  function fxTwinRing(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s, ry = R * 0.42;
    var q = easeOutCubic(clamp(p / 0.55, 0, 1)), alpha = 1 - clamp((p - 0.55) / 0.45, 0, 1);
    var sc = 0.74 + 0.26 * q;
    var a0 = -Math.PI * 0.85, a1 = a0 + TAU * (0.35 + 0.65 * q);
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.color, 0.35 * alpha); ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.ellipse(X, Y, R * sc, ry * sc, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(f.color, 0.30 * alpha); ctx.lineWidth = Math.max(7, 0.36 * V.s);
    ctx.beginPath(); ctx.ellipse(X, Y, R * sc, ry * sc, 0, a0, a1); ctx.stroke();
    ctx.strokeStyle = rgba(f.color, 0.95 * alpha); ctx.lineWidth = Math.max(2.6, 0.13 * V.s);
    ctx.beginPath(); ctx.ellipse(X, Y, R * sc, ry * sc, 0, a0, a1); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.9 * alpha) + ')'; ctx.lineWidth = Math.max(1.2, 0.05 * V.s);
    ctx.beginPath(); ctx.ellipse(X, Y, R * sc, ry * sc, 0, a0, a1); ctx.stroke();
    ctx.strokeStyle = rgba(f.c2 || '#fff', 0.75 * alpha); ctx.lineWidth = Math.max(1.4, 0.06 * V.s);
    ctx.beginPath(); ctx.ellipse(X, Y, R * sc * 0.86, ry * sc * 0.86, 0, a1, a1 + Math.PI * 0.8 * q); ctx.stroke();
    ctx.restore();
  }
  /* ⑥ 흰색·주황빛 세로 해제 섬광 */
  function fxTwinFlash(f, p) {
    var u = V.s, X = wx(f.x), Y = wy(f.y);
    var q = easeOutCubic(clamp(p / 0.35, 0, 1)), alpha = p < 0.4 ? 1 : clamp((1 - p) / 0.6, 0, 1);
    var Hh = (f.r || 1.5) * u * (0.55 + 0.45 * q);
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba('#ff9a4a', 0.6 * alpha); ctx.lineWidth = Math.max(6, 0.30 * u) * (1 - p * 0.5);
    ctx.beginPath(); ctx.moveTo(X, Y - Hh); ctx.lineTo(X, Y + Hh * 0.75); ctx.stroke();
    ctx.strokeStyle = rgba('#fff0d8', 0.8 * alpha); ctx.lineWidth = Math.max(3, 0.14 * u) * (1 - p * 0.45);
    ctx.beginPath(); ctx.moveTo(X, Y - Hh * 0.88); ctx.lineTo(X, Y + Hh * 0.62); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.96 * alpha) + ')'; ctx.lineWidth = Math.max(1.4, 0.065 * u) * (1 - p * 0.4);
    ctx.beginPath(); ctx.moveTo(X, Y - Hh * 0.74); ctx.lineTo(X, Y + Hh * 0.5); ctx.stroke();
    if (p < 0.55) {
      var st = 1 - p / 0.55, rr = 1.15 * u * (0.4 + 0.6 * q), gr = ctx.createRadialGradient(X, Y, 0, X, Y, rr);
      gr.addColorStop(0, 'rgba(255,248,232,' + (0.85 * st) + ')'); gr.addColorStop(0.45, rgba('#ffb066', 0.5 * st)); gr.addColorStop(1, rgba('#ffb066', 0));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, rr, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  /* v811 — 월식 출발 자리에 남는 보라색 그림자 분신 */
  function fxShadowClone(f, p, T) {
    var rem = f.dur - p * f.dur;
    var alpha = clamp(Math.min(1, p * f.dur / 0.15) * clamp(rem / 0.4, 0, 1) * 0.62, 0, 1);
    if (alpha <= 0.01) return;
    var k = V.s, H = effectCharH(k), W = H * effectCharRatio(), ech = effectChar();
    var gx = wx(f.x), gy = wy(f.y || 0);
    ctx.save();
    ctx.globalAlpha = alpha;
    var gr = ctx.createRadialGradient(gx, gy - H * 0.5, 0, gx, gy - H * 0.5, H * 0.72);
    gr.addColorStop(0, rgba(f.c2 || '#e2c4ff', 0.5)); gr.addColorStop(0.5, rgba(f.color || '#6a4fb8', 0.46)); gr.addColorStop(1, rgba(f.color || '#6a4fb8', 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(gx, gy - H * 0.5, W * 0.56, H * 0.6, 0, 0, TAU); ctx.fill();
    if (ech) {
      ctx.globalAlpha = alpha * 0.62;
      ctx.save(); ctx.translate(gx, gy); ctx.scale(0.94, 0.94);
      try { ctx.filter = 'hue-rotate(235deg) saturate(1.5) brightness(0.85)'; } catch (e) {}
      ctx.drawImage(ech, -W / 2, -H, W, H);
      ctx.restore();
    }
    ctx.globalAlpha = alpha * 0.9; ctx.strokeStyle = rgba(f.c2 || '#e2c4ff', 0.85); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(gx, gy + 1, W * 0.34, H * 0.06, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  function fxTeleportPuff(f, p) {
    var X = wx(f.x), Y = wy(f.y - 0.7);
    var alpha = 1 - p;
    ctx.save();
    for (var i = 0; i < 7; i++) {
      var a = i * 0.9 + 0.2, rr = (0.18 + 0.5 * easeOut(p)) * V.s * (i % 2 ? 1 : 0.7);
      ctx.fillStyle = rgba(i % 2 ? (f.c2 || '#fff') : f.color, 0.35 * alpha);
      ctx.beginPath(); ctx.arc(X + Math.cos(a) * rr, Y + Math.sin(a) * rr * 0.8, (0.16 + 0.08 * (i % 3)) * V.s, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = rgba(f.color, 0.8 * alpha); ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(X, Y + 0.7 * V.s, 0.55 * V.s * (0.4 + 0.6 * easeOut(p)), 0, TAU); ctx.stroke();
    ctx.restore();
  }

  function fxDustPuff(f, p) {
    var X = wx(f.x), Y = wy(f.y);
    var alpha = 1 - p;
    ctx.save();
    for (var i = 0; i < 6; i++) {
      var a = i * 1.05 + 0.3, rr = (0.2 + 0.7 * easeOut(p)) * V.s;
      ctx.fillStyle = rgba(i % 2 ? (f.c2 || '#fff') : f.color, 0.28 * alpha);
      ctx.beginPath(); ctx.arc(X + Math.cos(a) * rr, Y + Math.sin(a) * rr * 0.4, (0.12 + 0.05 * (i % 3)) * V.s, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = rgba(f.color, 0.7 * alpha); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(X, Y, 0.5 * V.s * (0.4 + 0.6 * easeOut(p)), 0.18 * V.s * (0.4 + 0.6 * easeOut(p)), 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  function fxLandShock(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var q = easeOut(p), alpha = 1 - p;
    ctx.save();
    ctx.strokeStyle = rgba(f.color, 0.9 * alpha); ctx.lineWidth = 4 * (1 - p) + 1;
    ctx.beginPath(); ctx.ellipse(X, Y, R * (0.3 + 0.8 * q), R * (0.12 + 0.34 * q), 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(f.c2 || '#fff', 0.65 * alpha); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(X, Y, R * (0.3 + 0.8 * q) * 0.72, R * (0.12 + 0.34 * q) * 0.72, 0, 0, TAU); ctx.stroke();
    for (var i = 0; i < 6; i++) {
      var a = i * TAU / 6 + 0.4;
      ctx.strokeStyle = rgba(f.c2 || '#fff', 0.7 * alpha); ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(X + Math.cos(a) * R * 0.3, Y + Math.sin(a) * R * 0.14); ctx.lineTo(X + Math.cos(a) * R * (0.6 + 0.6 * q), Y + Math.sin(a) * R * (0.24 + 0.26 * q)); ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------- 파티클·숫자 ---------- */
  /* v3: 환상술 마지막 7타 '펑!' 폭발 */
  function fxBigBang(f, p) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var q = easeOutCubic(p);
    ctx.save();
    if (p < 0.5) {
      var a = 1 - p / 0.5;
      var gr = ctx.createRadialGradient(X, Y, 0, X, Y, R * (1.1 + 0.9 * q));
      gr.addColorStop(0, 'rgba(255,255,245,' + (0.98 * a) + ')');
      gr.addColorStop(0.25, rgba(f.c2 || '#ffe9a8', 0.9 * a));
      gr.addColorStop(0.55, rgba(f.color || '#ff8a3c', 0.72 * a));
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, R * (1.1 + 0.9 * q), 0, TAU); ctx.fill();
    }
    for (var k = 0; k < 2; k++) {
      var qq = clamp((p - k * 0.1) / 0.9, 0, 1);
      if (qq <= 0) continue;
      var rr = R * (0.35 + (1.25 + k * 0.45) * easeOutCubic(qq));
      ctx.strokeStyle = rgba(k ? (f.c2 || '#ffe9a8') : (f.color || '#ff8a3c'), (1 - qq) * 0.95); ctx.lineWidth = (k ? 3 : 6) * (1 - qq) + 1;
      ctx.beginPath(); ctx.arc(X, Y, rr, 0, TAU); ctx.stroke();
    }
    if (p < 0.75) {
      var rays = 18, la = 1 - p / 0.75;
      ctx.lineCap = 'round';
      for (var i = 0; i < rays; i++) {
        var a2 = i * TAU / rays + 0.17;
        var r0 = R * (0.3 + 0.5 * q), r1 = R * (0.75 + 0.9 * q) * (i % 2 ? 1 : 0.82);
        ctx.strokeStyle = rgba(i % 3 ? (f.c2 || '#ffe9a8') : '#ffffff', la * (i % 2 ? 0.75 : 0.95)); ctx.lineWidth = i % 2 ? 2.4 : 3.6;
        ctx.beginPath(); ctx.moveTo(X + Math.cos(a2) * r0, Y + Math.sin(a2) * r0); ctx.lineTo(X + Math.cos(a2) * r1, Y + Math.sin(a2) * r1); ctx.stroke();
      }
    }
    if (p < 0.55) {
      var sp = p / 0.55, starA = 1 - sp, sr = R * (0.5 + 1.1 * easeOutCubic(sp));
      ctx.fillStyle = rgba(f.c2 || '#ffe9a8', 0.5 * starA);
      ctx.beginPath();
      for (var s = 0; s < 16; s++) { var aa = s * Math.PI / 8 - Math.PI / 2; var rr2 = sr * (s % 2 ? 0.42 : 1); ctx.lineTo(X + Math.cos(aa) * rr2, Y + Math.sin(aa) * rr2 * 0.88); }
      ctx.closePath(); ctx.fill();
    }
    if (p < 0.88) {
      var tp = p / 0.88, ts = tp < 0.25 ? 0.4 + tp / 0.25 * 0.95 : 1.35 - (tp - 0.25) * 0.3;
      var ta = tp < 0.7 ? 1 : (1 - tp) / 0.3;
      ctx.save();
      ctx.translate(X, Y - R * 0.55 - tp * 14);
      ctx.rotate(-0.09);
      ctx.scale(ts, ts);
      ctx.font = '900 34px Jua, "Black Han Sans", Pretendard, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(60,22,10,' + (0.9 * ta) + ')'; ctx.strokeText('펑!', 0, 0);
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,247,224,' + (0.98 * ta) + ')'; ctx.strokeText('펑!', 0, 0);
      ctx.fillStyle = 'rgba(255,138,60,' + ta + ')'; ctx.fillText('펑!', 0, 0);
      ctx.fillStyle = 'rgba(255,230,150,' + (ta * 0.9) + ')'; ctx.fillText('펑!', 0, -2);
      ctx.restore();
    }
    ctx.restore();
  }

  /* v3: 황천의 부름 신식(흡입) — 장판 중심으로 빨려 들어오는 소용돌이 */
  function fxSuction(f, p, T) {
    var X = wx(f.x), Y = wy(f.y), R = f.r * V.s;
    var a = clamp(p < 0.15 ? p / 0.15 : (1 - p) * 1.4, 0, 1);
    ctx.save(); ctx.globalAlpha = a;
    for (var arm = 0; arm < 3; arm++) {
      ctx.beginPath();
      for (var i = 0; i <= 22; i++) {
        var u = i / 22;
        var rr = R * (1.0 - 0.85 * u) * (1 - 0.25 * p);
        var ang = arm * TAU / 3 + u * 4.2 - T * 7 + p * 2.2;
        var px = X + Math.cos(ang) * rr, py = Y + Math.sin(ang) * rr * 0.72;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = rgba(f.c2 || '#fff', 0.55); ctx.lineWidth = 2.2; ctx.stroke();
      ctx.globalAlpha = a * 0.42; ctx.strokeStyle = rgba(f.color || '#6e3a8c', 0.85); ctx.lineWidth = 4.8; ctx.stroke(); ctx.globalAlpha = a;
    }
    for (var k = 0; k < 9; k++) {
      var ph2 = ((T * 1.6 + k / 9) % 1);
      var ang2 = k * 2.4 + T * 0.6;
      var r2 = R * (1.02 - ph2 * 0.82);
      ctx.fillStyle = rgba(f.c2 || '#fff', 0.85 * (1 - ph2 * 0.4));
      ctx.beginPath(); ctx.arc(X + Math.cos(ang2) * r2, Y + Math.sin(ang2) * r2 * 0.72, 2.6 + (1 - ph2) * 2, 0, TAU); ctx.fill();
    }
    var g = ctx.createRadialGradient(X, Y, 0, X, Y, R * 0.55);
    g.addColorStop(0, rgba(f.color || '#3c1f55', 0.55)); g.addColorStop(0.6, rgba(f.color || '#3c1f55', 0.22)); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(X, Y, R * 0.55, R * 0.38, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  /* v3: 허수아비 상태이상 색·표식 + 발밑 배지 */
  function drawScareStatus(sc, p, T, H, X, Y) {
    if (!sc.statuses || !sc.statuses.length) return;
    var act = [];
    for (var i = sc.statuses.length - 1; i >= 0; i--) {
      var st = sc.statuses[i];
      if (T > st.until) { sc.statuses.splice(i, 1); continue; }
      act.push(st);
    }
    if (!act.length) return;
    ctx.save();
    act.forEach(function (st, si) {
      if (st.k === 'FROZEN') {
        ctx.fillStyle = 'rgba(150,220,245,0.40)';
        roundRect(X - H * 0.26, Y - H * 0.92, H * 0.52, H * 0.9, H * 0.1); ctx.fill();
        ctx.strokeStyle = 'rgba(225,248,255,0.9)'; ctx.lineWidth = 1.6;
        [0.15, 0.5, 0.85].forEach(function (fx) { ctx.beginPath(); ctx.moveTo(X - H * 0.3, Y - H * fx); ctx.lineTo(X + H * 0.3, Y - H * (fx + 0.08)); ctx.stroke(); });
      } else if (st.k === 'STUN') {
        for (var s = 0; s < 3; s++) {
          var a2 = T * 5 + s * TAU / 3;
          ctx.fillStyle = 'rgba(255,214,80,0.95)';
          ctx.beginPath(); ctx.arc(X + Math.cos(a2) * H * 0.26, Y - H * 1.03 + Math.sin(a2) * H * 0.06, H * 0.055, 0, TAU); ctx.fill();
        }
      } else if (st.k === 'SNARE') {
        ctx.strokeStyle = 'rgba(156,123,60,0.95)'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(X, Y - H * 0.14, H * 0.32, H * 0.08, 0, 0, TAU); ctx.stroke();
        ctx.strokeStyle = 'rgba(230,200,130,0.9)'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.ellipse(X, Y - H * 0.32, H * 0.26, H * 0.07, 0, 0, TAU); ctx.stroke();
      } else if (st.k === 'SILENCE') {
        ctx.strokeStyle = 'rgba(154,123,200,0.95)'; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(X, Y - H * 0.76, H * 0.2, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(X - H * 0.12, Y - H * 0.88); ctx.lineTo(X + H * 0.12, Y - H * 0.64); ctx.stroke();
      } else if (st.k === 'PARALYZE' || st.k === 'TRANSMUTATION') {
        ctx.strokeStyle = rgba(st.color || '#C9A227', 0.95); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(X, Y - H * 0.55, H * 0.24, H * 0.34, 0, 0, TAU); ctx.stroke();
      } else if (st.k === 'SLOW' || st.k === 'Nearsight') {
        ctx.strokeStyle = rgba(st.color || '#5BC8E8', 0.9); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(X, Y - 2, H * 0.28, H * 0.075, 0, 0, TAU); ctx.stroke();
      }
    });
    ctx.restore();
    var by = Y + 8;
    act.slice(0, 2).forEach(function (st, si) {
      var rem = Math.max(0, st.until - T);
      var txt = st.n + ' ' + rem.toFixed(1) + '초';
      ctx.save();
      ctx.font = '800 10px Pretendard, "Noto Sans KR", sans-serif';
      var tw = ctx.measureText(txt).width + 14, th = 17;
      var bx = clamp(X - tw / 2, 3, cssW - tw - 3), byy = by + si * (th + 3);
      if (byy > cssH - th - 4) { ctx.restore(); return; }
      ctx.fillStyle = rgba(st.color || '#9C2430', 0.95);
      roundRect(bx, byy, tw, th, 8.5); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1; roundRect(bx, byy, tw, th, 8.5); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, bx + tw / 2, byy + th / 2 + 0.5);
      ctx.restore();
    });
  }

  /* v3: 시전자 자신 버프 배지 */
  function drawSelfStatus(T, X, Y) {
    if (!cast || !cast.selfStatus || !cast.selfStatus.length) return;
    var act = cast.selfStatus.filter(function (b) { return b.seg === cast.active && T < b.until; });
    act.slice(0, 3).forEach(function (b, i) {
      var rem = b.until - T;
      var txt = b.n + ' ' + rem.toFixed(1) + '초';
      ctx.save();
      ctx.font = '800 10px Pretendard, "Noto Sans KR", sans-serif';
      var tw = ctx.measureText(txt).width + 14, th = 17;
      var bx = clamp(X - tw / 2, 4, cssW - tw - 4), by = Math.max(64, Y - i * (th + 3) - th);
      ctx.fillStyle = 'rgba(31,99,86,0.92)'; roundRect(bx, by, tw, th, 8.5); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1; roundRect(bx, by, tw, th, 8.5); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, bx + tw / 2, by + th / 2 + 0.5);
      ctx.restore();
    });
  }

  function drawParts(T) {
    if (!cast) return;
    for (var i = 0; i < cast.parts.length; i++) {
      var p = cast.parts[i];
      var k = 1 - p.age / p.life; if (k <= 0) continue;
      var X = wx(p.x), Y = wy(p.y);
      ctx.save();
      ctx.globalAlpha = clamp(p.alpha * (k > 0.5 ? 1 : k * 2), 0, 1);
      if (p.kind === 'spark') {
        var len = p.size * 1.6;
        var v = Math.hypot(p.vx, p.vy) || 1;
        ctx.strokeStyle = p.color; ctx.lineWidth = Math.max(1.4, p.size * 0.45); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X - p.vx / v * len, Y - p.vy / v * len); ctx.stroke();
      } else if (p.kind === 'shard') {
        ctx.translate(X, Y); ctx.rotate(p.rot);
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.moveTo(p.size, 0); ctx.lineTo(0, -p.size * 0.55); ctx.lineTo(-p.size * 0.7, 0); ctx.lineTo(0, p.size * 0.55); ctx.closePath(); ctx.fill();
      } else if (p.kind === 'mote' || p.kind === 'ember') {
        ctx.fillStyle = p.color; ctx.globalAlpha *= 0.85;
        ctx.beginPath(); ctx.arc(X, Y, p.size * 0.55, 0, TAU); ctx.fill();
        ctx.globalAlpha *= 0.35; ctx.beginPath(); ctx.arc(X, Y, p.size * 1.15, 0, TAU); ctx.fill();
      } else if (p.kind === 'plus') {
        ctx.strokeStyle = p.color; ctx.lineWidth = Math.max(2.2, p.size * 0.26); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(X - p.size * 0.45, Y); ctx.lineTo(X + p.size * 0.45, Y); ctx.moveTo(X, Y - p.size * 0.45); ctx.lineTo(X, Y + p.size * 0.45); ctx.stroke();
      } else if (p.kind === 'ink') {
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(X, Y, p.size * 0.6, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(X + p.size * 0.5, Y - p.size * 0.3, p.size * 0.3, 0, TAU); ctx.fill();
      } else if (p.kind === 'leaf') {
        ctx.translate(X, Y); ctx.rotate(p.rot); ctx.fillStyle = p.color; ctx.globalAlpha *= 0.8;
        ctx.beginPath(); ctx.ellipse(0, 0, p.size, p.size * 0.4, 0, 0, TAU); ctx.fill();
      } else if (p.kind === 'dust') {
        ctx.fillStyle = p.color; ctx.globalAlpha *= 0.5;
        ctx.beginPath(); ctx.arc(X, Y, p.size * V.s * 0.045 + p.size * 0.4, 0, TAU); ctx.fill();
      } else {
        ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(X, Y, p.size * 0.5, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawFloats(T) {
    if (!cast) return;
    for (var i = 0; i < cast.floats.length; i++) {
      var f = cast.floats[i];
      var e = T - f.t0;
      if (e < 0 || e > f.dur) continue;
      var p = e / f.dur;
      var a = p < 0.1 ? p / 0.1 : (p > 0.72 ? (1 - p) / 0.28 : 1);
      var isCol = f.slot != null;
      var X, Y;
      if (isCol) {
        /* v837 — 도술 열: 같은 x에서 세로 한 줄로만 올라갑니다 */
        X = fcolX(f.slot);
        Y = fcolY(f.row) - easeOut(p) * (f.rise == null ? 2 : f.rise);
      } else {
        X = f.px != null ? f.px : (wx(f.x) + (f.ox || 0));
        Y = Math.max(68 + f.size * 0.5, (f.py != null ? f.py : (wy(f.y) + (f.oy || 0))) - easeOut(p) * (f.rise == null ? 12 : f.rise));
      }
      // v3: 타수별 슬롯에서 살짝 튀어오르는 팝 (열 안에서는 윗줄과 겹치지 않게 작게)
      var pop = isCol
        ? (p < 0.16 ? 0.86 + (p / 0.16) * 0.18 : 1.04 - Math.min(1, (p - 0.16) / 0.18) * 0.04)
        : (p < 0.16 ? 0.72 + (p / 0.16) * 0.42 : 1.14 - Math.min(1, (p - 0.16) / 0.18) * 0.14);
      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.translate(X, Y); ctx.scale(pop, pop);
      ctx.font = '800 ' + f.size + 'px Pretendard, "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = isCol && !f.crit ? Math.max(2.4, f.size * 0.28) : Math.max(4, f.size * 0.36); ctx.strokeStyle = f.stroke || 'rgba(255,253,245,0.96)';
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color; ctx.fillText(f.text, 0, 0);
      if (f.critLabel || (f.crit && !isCol)) {
        ctx.font = '800 9px Pretendard, sans-serif'; ctx.fillStyle = '#b6541a';
        ctx.fillText('확정 치명', 0, -f.size * 0.85);
      }
      ctx.restore();
    }
  }

  /* ========================================================================
     프레임 루프
     ====================================================================== */
  function frame(nowMs) {
    var T = nowMs / 1000;
    var dt = Math.min(0.05, Math.max(0.001, T - lastFrame)); lastFrame = T;
    frameDt = dt;
    if (cast) {
      if (cast.freezeAt != null) { T = cast.T0 + cast.freezeAt; lastFrame = T; dt = 0; frameDt = 0; }
      var e = T - cast.T0;
      var act = 0;
      cast.segs.forEach(function (seg) {
        var es = e - seg.t0;
        if (es < 0) return;
        if (!seg.started) { seg.started = true; addSelfBuffs(seg, T); }
        act = seg.si;
        while (seg.ei < seg.plan.hits.length && seg.plan.hits[seg.ei].t <= es) {
          fireHit(T, seg.plan.hits[seg.ei], seg);
          seg.ei++;
        }
        var segHeals = seg.plan.heals || [];
        while (seg.hi < segHeals.length && segHeals[seg.hi].t <= es) {
          fireHeal(T, segHeals[seg.hi], seg);
          seg.hi++;
        }
        if (seg.plan.pull) updatePull(seg, es);
      });
      cast.active = act; cast.plan = cast.segs[act].plan; cast.e = e;
      if (act !== cast._shownAct) { cast._shownAct = act; markChainRail(cast, act, true); }
      // 파티클 진행
      for (var i = cast.parts.length - 1; i >= 0; i--) {
        var p = cast.parts[i];
        p.age += dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        if (p.age > p.life) cast.parts.splice(i, 1);
      }
      for (var j = cast.floats.length - 1; j >= 0; j--) { if (T - cast.floats[j].t0 > cast.floats[j].dur) cast.floats.splice(j, 1); }
      for (var k = cast.dyn.length - 1; k >= 0; k--) {
        var dsg = cast.segs[cast.dyn[k].seg || 0];
        if (!dsg || e - dsg.t0 > cast.dyn[k].t + cast.dyn[k].dur) cast.dyn.splice(k, 1);
      }
      // 시전 중 주변 모트(지대·오라 등 지속 효과)
      spawnAmbient(T, e - cast.segs[act].t0, dt);
    }
    drawAll(T);
    if (!mounted) { rafId = 0; running = false; return; }
    /* v809 — 시전(연계 포함)이 끝나고 잔광까지 사라지면 루프를 스스로 멈춥니다 (배터리·누수 방지) */
    if (cast && (T - cast.T0) > cast.total + 1.1) {
      rafId = 0; running = false;
      if (hostEl) { hostEl.classList.add('is-done'); }
      if (onDone) { try { onDone(); } catch (e) {} }
      return;
    }
    rafId = requestAnimationFrame(frame);
  }

  /* v3: 흡입 — 허수아비를 장판 중심으로 빨아들임 */
  function updatePull(seg, es) {
    var pl = seg.plan, pu = pl.pull; if (!pu) return;
    if (es < pu.t) return;
    var u = easeOutCubic(clamp((es - pu.t) / pu.dur, 0, 1));
    pl.scares.forEach(function (sc, i) {
      if (sc.over || i >= (pu.max || 99)) return;
      sc.px = (pu.cx - sc.x) * 0.84 * u;
      sc.py = (pu.cy - sc.y) * 0.84 * u;
      sc.pullU = u;
    });
  }

  /* v3: 시전자 자신 버프 배지 */
  function addSelfBuffs(seg, T) {
    var p = seg.plan, b = p.beh; if (!b || !b.self || !b.self.length) return;
    if (seg.si > 0) return;
    var prio = ['보호막', '면역', '슈퍼 아머', '방어력 증가', '이동 속도 증가', '은신', '회심', '불사', '수호', '원소', '기세', '정밀'];
    /* v811 — 조건부 버프(수호 보유·대상 버프 표식·초월 6단계 등)는 조건이 실제로 맞을 때만 적용 */
    var list = b.self.filter(function (buf) {
      if (!buf.cond) return true;
      return !!(p.six && /초월 6단계/.test(buf.cond));
    }).sort(function (a, c) {
      var ia = prio.indexOf(a.n), ic = prio.indexOf(c.n);
      return (ia < 0 ? 99 : ia) - (ic < 0 ? 99 : ic);
    });
    list.slice(0, 3).forEach(function (buf) {
      cast.selfStatus.push({ n: buf.n, until: T + Math.min(12, (buf.ms || 1000) / 1000), seg: seg.si });
    });
  }

  /* v3: 연계 레일 — 선행 → 연계 아이콘 반짝임 */
  function renderChainRail(c) {
    var el = railEl;
    if (!el) return;
    if (!c.chain || c.chain.length < 2) { el.hidden = true; el.innerHTML = ''; return; }
    var html = '<span class="dsd2d-cr-lab">연계</span>';
    c.chain.forEach(function (s, i) {
      if (i > 0) html += '<span class="dsd2d-cr-arr" aria-hidden="true">→</span>';
      var sit = BY[s.id];
      html += '<span class="dsd2d-cr-step" data-step="' + i + '">' + esc(sit.name.replace(/\s*\(.*연계\)$/, '')) + '</span>';
    });
    html += '<span class="dsd2d-cr-state" data-cr-state></span>';
    el.innerHTML = html; el.hidden = false;
    markChainRail(c, 0, false);
  }
  function markChainRail(c, act, switched) {
    var el = railEl; if (!el || el.hidden) return;
    var steps = el.querySelectorAll('.dsd2d-cr-step');
    Array.prototype.forEach.call(steps, function (st, i) {
      st.classList.toggle('is-on', i === act);
      st.classList.toggle('is-done', i < act);
      if (i === act && i > 0 && switched) { st.classList.remove('is-flash'); void st.offsetWidth; st.classList.add('is-flash'); }
    });
    var stt = el.querySelector('[data-cr-state]');
    if (stt) {
      var n = c.chain.length;
      stt.textContent = (act + 1) + '/' + n + (act === 0 ? ' 선행' : (act === n - 1 ? ' 연계 시전!' : ' 연계 계속'));
    }
  }

  var ambientAcc = 0;
  function spawnAmbient(T, e, dt) {
    if (!cast) return;
    var p = cast.plan;
    if (vfxOn(p)) return;   /* v988 — 미니앱 전용 이펙트 도술은 예전 환경 모트를 띄우지 않음 */
    ambientAcc += dt;
    if (ambientAcc < 0.07) return;
    ambientAcc = 0;
    var g = p.g;
    if (p.F === 'ward') {
      var wStart = p.wardStart != null ? p.wardStart : 0.1, wDur = p.wardDur;
      if (e > wStart && e < wStart + wDur) {
        var col = (p.S === 'heal' || p.S === 'bless' || p.S === 'breeze' || p.S === 'endure' || p.S === 'valor' || p.S === 'battle') ? '#3E9C6A' : p.color;
        var a = rnd(0, TAU), rr = Math.sqrt(Math.random()) * (g.shape === 'circle' ? g.r : 1.2) * 0.85;
        var wx0 = (g.shape === 'circle' ? 0 : 0) + Math.cos(a) * rr, wy0 = (g.shape === 'circle' ? -g.cy : -g.cy) + Math.sin(a) * rr * 0.7;
        if (p.S === 'heal' || p.S === 'bless' || p.S === 'breeze') addPart({ x: wx0, y: wy0, vx: rnd(-0.1, 0.1), vy: -rnd(0.5, 1.1), life: rnd(0.7, 1.1), size: rnd(8, 11), color: col, kind: 'plus' });
        else if (p.S === 'freezing' || p.S === 'frost') addPart({ x: wx0, y: wy0, vx: rnd(-0.4, 0.4), vy: -rnd(0.5, 1.3), life: rnd(0.5, 0.9), size: rnd(3.5, 5.5), color: '#bfe6f5', kind: 'shard', rot: rnd(0, TAU), vr: rnd(-4, 4) });
        else addPart({ x: wx0, y: wy0, vx: rnd(-0.2, 0.2), vy: -rnd(0.5, 1.2), life: rnd(0.5, 0.95), size: rnd(3.5, 6), color: p.color, kind: 'mote' });
      }
    } else if (p.F === 'aura' || p.F === 'barrier' || p.F === 'blades' || p.F === 'spiral' || p.F === 'lantern' || p.F === 'roar') {
      var ambA = (p.F === 'barrier') ? 0.60 : 0.10, ambB = (p.F === 'barrier') ? (0.62 + 3.05) : 1.6;
      if (e > ambA && e < ambB) {
        var c2 = (p.F === 'barrier') ? '#e2c4ff' : p.color; var ang = rnd(0, TAU), rr2 = Math.sqrt(Math.random()) * (g.shape === 'circle' ? g.r : 1.4) * 0.8;
        var cx2 = (g.shape === 'circle' || g.shape === 'rect') ? (g.cx || 0) : 0, cy2 = (g.shape === 'circle' ? -g.cy : (g.shape === 'rect' ? -g.cy : -0.6));
        addPart({ x: cx2 + Math.cos(ang) * rr2, y: cy2 + Math.sin(ang) * rr2 * 0.7, vx: rnd(-0.2, 0.2), vy: -rnd(0.4, 1.1), life: rnd(0.5, 0.9), size: rnd(3.2, 5.5), color: c2, kind: p.F === 'spiral' ? 'leaf' : 'mote', rot: rnd(0, TAU), vr: rnd(-3, 3) });
      }
    }
  }
  /* ========================================================================
     v809 — 연못 도술도감 상세창 내장 API
     mount(root, { id, six }) : root(.dsd2d) 안의 canvas·HUD를 잡고 바로 재생
     replay()                 : 다시보기
     destroy()                : RAF·ResizeObserver 정리 (창을 닫거나 다른 도술을 열 때)
     ====================================================================== */
  function loadChar() {
    if (IMG.char || charLoading || typeof Image === 'undefined') return;
    charLoading = true;
    var im = new Image();
    im.onload = function () { IMG.char = im; };
    im.onerror = function () { charLoading = false; };
    im.src = './img/hunt2d/char_hunter.webp';
  }

  function stopLoop() {
    if (rafId) { try { cancelAnimationFrame(rafId); } catch (e) {} rafId = 0; }
    running = false;
  }

  function startLoop() {
    if (!cv || !mounted) return;
    stopLoop();
    lastFrame = perf();
    running = true;
    rafId = requestAnimationFrame(frame);
  }

  function replay() {
    if (!mounted || !cv) return;
    if (hostEl) { hostEl.classList.remove('is-done'); }
    resize();
    if (!cssW) { return; }
    startCast();
    startLoop();
  }

  function destroy() {
    stopLoop();
    if (roObj) { try { roObj.disconnect(); } catch (e) {} roObj = null; }
    if (onWinResize) { try { window.removeEventListener('resize', onWinResize); } catch (e) {} onWinResize = null; }
    mounted = false;
    cast = null; parts = []; floats = []; dynFx = []; floatCols = [];
    hudEls = { hit: null, max: null, dmg: null };
    railEl = null; hostEl = null; cv = null; ctx = null; cvWrap = null;
    cssW = 0; cssH = 0;
  }

  function mount(root, opt) {
    destroy();
    if (!root || !DATA) return false;
    opt = opt || {};
    var id = Number(opt.id);
    var it = BY[id];
    if (!it) return false;
    var canvas = root.querySelector('canvas');
    if (!canvas) return false;
    cv = canvas;
    cvWrap = root.querySelector('.dsd2d-stage') || canvas;
    ctx = cv.getContext('2d');
    if (!ctx) { cv = null; return false; }
    hostEl = root;
    hudEls = {
      hit: root.querySelector('[data-dsd2d-hit]'),
      max: root.querySelector('[data-dsd2d-hitmax]'),
      dmg: root.querySelector('[data-dsd2d-dmg]')
    };
    railEl = root.querySelector('[data-dsd2d-chain]');
    state.id = id;
    state.six = !!(opt.six && it.has6);
    state.chain = opt.chain !== false;
    state.pull = opt.pull !== false;
    cast = null; parts = []; floats = []; dynFx = []; floatCols = [];
    updateHud(true);
    loadChar();
    root.classList.remove('is-done');
    var btn = root.querySelector('[data-dsd2d-replay]');
    if (btn) {
      btn.addEventListener('click', function (ev) { ev.preventDefault(); replay(); });
    }
    /* v982 — 시트 B안(시험) 토글 (html.ui2 전용 · app.js 가 마크업을 넣어 준 경우에만) */
    var sdBar = root.querySelector('[data-dsd2d-sdbar]');
    if (sdBar && sdUi2()) {
      SD.rootEl = root;
      var sdBtns = sdBar.querySelectorAll('[data-dsd2d-sdmode]');
      for (var sb = 0; sb < sdBtns.length; sb++) {
        sdBtns[sb].addEventListener('click', (function (b) {
          return function (ev) {
            ev.preventDefault();
            var want = b.getAttribute('data-dsd2d-sdmode') === 'sd';
            if (!!SD.on === want) { return; }
            SD.on = want;
            if (SD.on) { sdLoad(); }
            sdSyncBar(root);
            replay();
          };
        })(sdBtns[sb]));
      }
      sdSyncBar(root);
      /* v985 — 시트 B안(뒷모습) 에셋은 시트 B안을 실제로 볼 때만 읽습니다(기존 도령 토글 상태면 요청 0) */
      if (SD.on) { sdLoad(); }
    }
    mounted = true;
    resize();
    if (!cssW) {
      /* 레이아웃이 아직이면 다음 프레임에 한 번 더 */
      requestAnimationFrame(function () { if (mounted) { resize(); replay(); } });
      return true;
    }
    replay();
    if (window.ResizeObserver && cvWrap) {
      roObj = new ResizeObserver(function () {
        if (!mounted || !cv) return;
        resize();
        if (!running) { drawAll(perf()); }
      });
      try { roObj.observe(cvWrap); } catch (e) { roObj = null; }
    }
    onWinResize = function () {
      if (!mounted || !cv) return;
      resize();
      if (!running) { drawAll(perf()); }
    };
    try { window.addEventListener('resize', onWinResize); } catch (e) {}
    return true;
  }

  function sdDebug() {
    var plan = (cast && cast.plan) ? cast.plan : null;
    var it = plan ? plan.it : BY[state.id];
    var h0 = plan && plan.mot ? plan.mot.hit0 : null;
    var view = sdViewFor(plan);
    var pick = sdActionFor(it, h0, view, plan || { it: it, six: false });
    var e = cast ? (cast.freezeAt != null ? cast.freezeAt : (perf() - cast.T0)) : 0;
    var pose = null;
    if (pick && pick.act && pick.act.frames && pick.act.frames.length) {
      pose = sdPoseAt(plan || { it: it, six: false, mot: null }, Math.max(0, e), pick);
    }
    var tt = pose ? pose.tt : (pick ? (pick.lead + Math.max(0, e) * pick.speed) : 0);
    var fr = pose ? pose.f : null;
    function actInfo(a) { return (a && a.img) ? [a.img.naturalWidth, a.img.naturalHeight, (a.frames || []).length, Math.round(a.dur * 1000) / 1000] : null; }
    var idleImg = sdIdleImgFor(view);
    var mm = (it && SD_MAP[it.id]) || null;
    var nudge = null;
    if (pose && pose.snap && pose.u > 0 && plan && plan.mot) {
      nudge = [Math.round((plan.mot.dirx || 0) * SD_SNAP.lungeM * V.s * pose.u * 100) / 100,
               Math.round((plan.mot.diry || 0) * SD_SNAP.lungeM * V.s * pose.u * 100) / 100];
    }
    return {
      ui2: sdUi2(), on: !!SD.on, ready: !!SD.ready, loading: !!SD.loading, fail: !!SD.fail, active: sdActive(),
      frontReady: !!SD.frontReady, frontLoading: !!SD.frontLoading, frontFail: !!SD.frontFail,
      view: view, mapAct: mm ? mm.act : '', nudge: nudge,
      id: it ? it.id : 0, name: it ? it.name : '', mapped: !!(pick && pick.mapped), act: pick ? pick.act.key : '', label: pick ? pick.act.label : '',
      lead: pick ? pick.lead : 0, speed: pick ? pick.speed : 0, hit0: h0, animT: Math.round(tt * 1000) / 1000,
      snap: !!(pose && pose.snap), snapU: pose ? Math.round((pose.u || 0) * 1000) / 1000 : 0,
      snapHit: pose && pose.hit != null ? pose.hit : -1, snapHits: pose && pose.hits ? pose.hits : null,
      /* v987 — 양손 연타(flurry) 루프 진단값 */
      loop: !!(pose && pose.loop), loopT: pose && pose.loop ? Math.round((pose.tt || 0) * 1000) / 1000 : null,
      fl: (pick && pick.fl) ? { hits: pick.fl.hits, exitT: Math.round(pick.fl.exitT * 1000) / 1000, endT: Math.round(pick.fl.endT * 1000) / 1000,
                                cycle: pick.act.loopSeg.cycle, t0: pick.act.loopSeg.t0, t1: pick.act.loopSeg.t1 } : null,
      alpha: pose ? Math.round((pose.aF == null ? 1 : pose.aF) * 1000) / 1000 : 0,
      frameIdx: fr ? fr.i : -1, frameSrc: fr ? fr.src_frame : -1,
      hitTimes: cast && cast.plan ? cast.plan.hits.map(function (h) { return Math.round(h.t * 1000) / 1000; }) : [],
      scale: SD_SCALE, videoCount: SD_VIDEO_COUNT, charDraw: sdLastDraw,
      idle: idleImg ? [idleImg.naturalWidth, idleImg.naturalHeight] : null,
      idleFront: SD.idleImg ? [SD.idleImg.naturalWidth, SD.idleImg.naturalHeight] : null,
      backIdle: SD.backIdleImg ? [SD.backIdleImg.naturalWidth, SD.backIdleImg.naturalHeight] : null,
      ba1: actInfo(SD_ACTIONS_BACK.a1), ba2: actInfo(SD_ACTIONS_BACK.a2), blunge: actInfo(SD_ACTIONS_BACK.lunge), bjumpatk: actInfo(SD_ACTIONS_BACK.jumpatk),
      a1: actInfo(SD_ACTIONS.a1), a2: actInfo(SD_ACTIONS.a2), lunge: actInfo(SD_ACTIONS.lunge), jumpatk: actInfo(SD_ACTIONS.jumpatk),
      bbow: actInfo(SD_ACTIONS_BACK.bow), bblast: actInfo(SD_ACTIONS_BACK.blast), bflurry: actInfo(SD_ACTIONS_BACK.flurry),
      bow: actInfo(SD_ACTIONS.bow), blast: actInfo(SD_ACTIONS.blast), flurry: actInfo(SD_ACTIONS.flurry)
    };
  }

  window.YM_DOSUL2D = {
    mount: mount,
    destroy: destroy,
    replay: replay,
    has: function (id) { return !!BY[Number(id)]; },
    info: function (id, six) {
      var it = BY[Number(id)];
      if (!it) return null;
      var g = geomFor(it, !!(six && it.has6));
      var sc = scaresFor(it, g);
      return { id: it.id, name: it.name, has6: !!it.has6, form: it.form, sub: it.sub, scares: sc.length, range: rangeLabel(it, g, !!(six && it.has6)) };
    },
    _debug: function () {
      return {
        mounted: mounted, running: running, rafId: rafId, state: { id: state.id, six: state.six, chain: state.chain, pull: state.pull },
        cast: cast ? { total: cast.total, active: cast.active, segs: cast.segs.length, scares: cast.segs[0].plan.scares.length, hits: cast.plan.hits.length,
          segList: cast.segs.map(function (sg) { return { t0: Math.round(sg.t0 * 1000) / 1000, id: sg.plan.it.id, six: !!sg.plan.six, hCount: sg.plan.hCount, totalDur: Math.round(sg.plan.totalDur * 1000) / 1000, hits: sg.plan.hits.map(function (h) { return Math.round(h.t * 1000) / 1000; }) }; }),
          heals: (cast.plan.heals || []).length, healTimes: (cast.plan.heals || []).map(function (h) { return Math.round(h.t * 100) / 100; }),
          hitTimes: cast.plan.hits.map(function (h) { return Math.round(h.t * 100) / 100; }), healed: cast.healCount, healSum: cast.healSum,
          buff: cast.plan.buff || null, e: perf() - cast.T0,
          move: cast.plan.move || null, condNotes: cast.plan.condNotes || [], wardDur: cast.plan.wardDur || 0, selfStatus: cast.selfStatus || [],
          caster: castCasterPos(cast.plan, perf() - cast.T0 - cast.segs[cast.active].t0), active: cast.active,
          range: cast.plan.g,
          /* v874 — 검증용: 허수아비 배치(월드 m)·원 중심 진단 */
          scarPos: cast.plan.scares.map(function (s) { return { x: Math.round(s.x * 100) / 100, y: Math.round(s.y * 100) / 100, over: !!s.over }; }),
          areaCenter: { x: Math.round((cast.plan.g.cx || 0) * 100) / 100, y: Math.round(-cast.plan.g.cy * 100) / 100, r: cast.plan.g.r } } : null,
        cssW: cssW, cssH: cssH, V: { s: V.s, ox: V.ox, oy: V.oy },
        sd: sdDebug()
      };
    },
    /* v982 — 검증용: 시트 B안(시험) 스프라이트 상태 */
    _sd: function () { return sdDebug(); },
    _sdMode: function (on) { SD.on = !!on; if (SD.on) { sdLoad(); } if (SD.rootEl) { sdSyncBar(SD.rootEl); } if (mounted && cast) { replay(); } return SD.on; },
    /* v984 — 검증용: 시트 B안 적용 영상 도술 목록(id → 동작) 사본 */
    _sdMap: function () { var o = {}; Object.keys(SD_MAP).forEach(function (k) { o[k] = SD_MAP[k].act; }); return o; },
    /* v988 — 검증용: 미니앱 56종 전용 이펙트 모듈 상태 */
    _vfx: function () {
      var m = (typeof window !== 'undefined') ? window.YM_DOSUL_VFX : null;
      return { present: !!m, ok: !!(m && m.ok), ui2: sdUi2(), ids: (m && m.ids) ? m.ids() : [], err: (m && m._err) ? m._err() : null,
               last: vfxLast, map: (m && m._map) ? m._map() : null };
    },
    /* v982 — 검증용: 미리보기 시계를 시전 시작 e(초)에 고정해 그 순간을 캡처합니다(인자 없으면 해제) */
    _freeze: function (t) {
      if (!cast) { return null; }
      if (t == null) { cast.freezeAt = null; return null; }
      cast.freezeAt = Math.max(0, Number(t) || 0);
      if (mounted && cv) {
        if (!running) { running = true; lastFrame = perf(); rafId = requestAnimationFrame(frame); }
        drawAll(cast.T0 + cast.freezeAt);
      }
      return cast.freezeAt;
    },
    /* v873 — 검증용: 허수아비 시각 넉백 오프셋(kx·ky)과 피격 반짝임(flash·hitAt) — 넉백 제거 후 kx·ky 는 항상 0 */
    scareVis: function () {
      var out = [];
      var scs = (cast && cast.plan && cast.plan.scares) ? cast.plan.scares : [];
      for (var i = 0; i < scs.length; i++) {
        var v = scs[i];
        out.push({ i: i, kx: v.kx || 0, ky: v.ky || 0, px: v.px || 0, py: v.py || 0, flash: v.flash || 0, hitAt: v.hitAt == null ? -99 : v.hitAt, shake: v.shake || 0, over: !!v.over });
      }
      return { now: cast ? (perf() - cast.T0) : 0, scares: out };
    }
  };
})();

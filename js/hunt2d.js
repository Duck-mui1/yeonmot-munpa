/* =========================================================
   🏹 2D 자사 시뮬레이터 — 연못 계산기 탭 · 자사계산기 안에서 돌아갑니다
   ---------------------------------------------------------
   · 설정은 자사계산기 상태(S = YM_DOSUL_UI.state())를 그대로 읽습니다 (별도 설정 UI 없음)
       S.slots(도술 8칸) · S.castOrder(사용 순서) · S.enhance(계열 강화) · S.trans/tr6(돌파·6돌)
       S.toggles(신식) · S.allDosulDmgPct/styleDmgPct(장비) · S.hunt.*(공격력·치명타·평타·생존·물약)
   · 데이터는 js/hunt2d-data.js (이면 1~112단계 몹 스펙 + 도술 126종 2D 타격 데이터)
   · 시간은 고정 tick(0.025초)으로만 흐릅니다 → 배속·스킵(애니메이션 없이 같은 tick을 즉시 반복)을 해도
     결과(처치 수·도술별 타수·피해·최저 체력·사망 시각)가 똑같습니다.
   ========================================================= */
(function (global) {
  'use strict';

  var D = global.YM_HUNT2D_DATA;
  if (!D) { return; }
  var C = global.YM_DOSUL || null;
  var UI = null;
  try { UI = global.YM_DOSUL_UI || null; } catch (e) { UI = null; }

  var TICK = 0.025;             /* 고정 tick (40Hz) */
  var MAX_FRAME_DT = 0.25;      /* v839 — 프레임당 최대 인정 시간(초). 일반 폰 지연(0.05~0.25초)은 그대로 따라잡고, 탭 백그라운드 복귀 같은 극단적 지연만 자릅니다 */
  var EPS = 1e-7;
  var VIEW_M = 22;              /* 화면 가로 최소 22m — v868: 자사 범위가 10m보다 넓으면 viewM() 이 그 원이 다 보이게 넓힙니다 (10m 이하는 22 그대로) */
  /* v868 — 자동사냥 시작 지점 · 자사 범위(5~30m · 1m 단위 · 기본 5m) · 복귀 완료 기준
     "자동사냥은 자신이 자동사냥 시작 구간에서 5~30m 범위까지 공격하도록 구간을 정할 수 있어 거기 범위 넘어가면 처음 자동사냥 시작한 곳으로 걸어가" */
  var HOME_X = 0, HOME_Y = 0;
  var AUTO_RANGE_DEFAULT = 5;
  var AUTO_RANGE_MIN = 5;
  var AUTO_RANGE_MAX = 30;
  var HOME_BACK_M = 1.0;        /* 시작 지점 1.0m 안에 들어오면 복귀 완료 */
  /* v809 — 시안(미니앱 도술 2D 미리보기)처럼 도술 이펙트가 또렷하고 크게 보이도록: 몹·캐릭터·격자 크기는 그대로 두고
     도술 이펙트의 반지름·선 두께·파티클만 키웁니다. */
  var FX_ZOOM = 1.5;            /* 이펙트 크기 배율 (M 배율에 곱함) */
  var FX_LW = 1.35;             /* 이펙트 선 두께 배율 */
  var ZONE_R = 10.0;
  /* v811 — 1120030 생명의 축복: 클라 지대(ward) 표는 3000ms이나 인게임은 1초도 안 되게 잠깐 번쩍 → 0.8초 */
  var WARD_VIS_MS = { 1120030: 800 };
  function wardVisMs(id, w) { return WARD_VIS_MS[id] || (w && w[4]) || 3000; }
  /* v812 — 자기 중심(캐릭터 px,py 기준) 도술 판정
     · 클라 도술표 `대상(f20)`이 Caster(자기 자신)인 도술 + 전방 오프셋 0인 Direction 원형 도술 + 1070042(자기 자리 서리 장판)은
       타겟 위치(ax,ay)가 아니라 캐릭터(px,py) 중심으로 그려지고 타격됩니다.
     · 클라 그래프 AddTargetInCircle(eae6 오프셋 0) 실측에서도 이 도술들의 중심은 시전자입니다. */
  var SELF_CENTER_IDS = {
    1030060: 1, 1040010: 1, 1040011: 1, 1040012: 1, 1040013: 1, 1040020: 1, 1040030: 1, 1040060: 1, 1040070: 1,
    1070042: 1, 1080030: 1, 1080040: 1, 1080050: 1, 1080060: 1, 1090061: 1, 1100070: 1,
    1120010: 1, 1120020: 1, 1120030: 1, 1120040: 1, 1120055: 1, 1120060: 1,
    1130040: 1, 1130070: 1, 1130090: 1, 1130091: 1
  };
  function isSelfCentered(id) { return !!SELF_CENTER_IDS[id]; }
  /* v812 — 1100070 회전하는 칼날: 클라 그래프(trickery_skill_spinningblade) 실측
     · Delay 383ms → Repeat 14회 [ RequestSubTransform → OnSubTransform: AddTargetInCircle r=3.0m · 최대 7명 → Delay 475ms ]
     · 칼날 이펙트(fx_skill_trickery_spinningblade_atk) 지속 7000ms
     → 0.383초부터 0.475초 간격으로 14타, 칼날은 7.0초 동안 캐릭터를 따라 돕니다. */
  var BLADES = { id: 1100070, start: 0.383, gap: 0.475, dur: 7.0, r: 3, max: 7 };
  /* v878 — 강압(버프 120001007) — 클라 원본
       · fbdatabuff 120001007: 지속 15000ms(15초) · 중첩 1(Replace)
         설명(소스: fbdatastringbuffs BuffDesc120001007): 「강타 도술의 원형 공격 반경과 직사각형 공격 폭이 2m 증가합니다」
       · fbdatabuffaffect 120001008 NoConsumeMechanicGauge — 유지 중 강타 영력 소모 없음
       · fbdatabuffaffect 120001009 MechanicGaugeClearOnRemove — 버프 종료 시 강타 영력 0으로 초기화
       · fbdataskillstylemechanicaffect 9: smash_synergy_affect / UltimateSkillCast / Gauge 100 → BuffToSelf 120001007
         + 14: SkillCoolTimeReduceRemainRatio 9990 all → 궁극기를 제외한 도술 재사용 대기시간 초기화
       · 적용 대상 = 강타 도술 10종(1040010·11·12·13·20·30·40·50·60·70 · 궁극기 1040080 천벌 제외) */
  var OPPRESS = { sec: 15, rangeAdd: 2 };
  /* v874 — 1100051 공간 결계: 실제 인게임(도감 프리뷰 · 이면 53단계 영상) 기준 → v886 오즈 126종 타격 시점 표(원본 .graph)로 확정
     · 시전 시작 기준 0 / 800 / 1600 / 2400ms (시전 시작 순간 1타[깃창 낙하 · 결계 생성] → 0.8초 간격 4타 · 62.89%×4)
       (v874 「시전 완료(ct) 순간 1타 + 0.75초 간격」은 잠정값이었습니다 — 0.8초로 교정)
     · 결계 연출(보라 안개 + 금빛 원형 링 + 보라·흰색 삼지창) 수명 3.6초
     · 자가 받는 피해 -10% · 대상 받는 피해 +10% 지속 5.0초는 종전 그대로. 버프 2종(102620010·110005101)은 매 타격 직전 피해보다 먼저 부여(오즈 표 확인) */
  var BARRIER = { id: 1100051, gap: 0.8, vis: 3.6, staffH: 4.3 };
  /* v886 — 1040070 돌풍 강격: 오즈 126종 타격 시점 표(원본 .graph) 확정값
     · 돌파0~5: 500 / 800 / 1100 / 1500ms (44.7%×3 + 134.1%×1 = hg idx 0~3)
     · 돌파6~: 500 / 680 / 860 / 1140ms (44.7%×3 + 134.1%×1) → 이어서 1340 / 1790 / 2240 / 2690 / 3140 / 3590ms (17.88%×6 = hg6 idx 4~9)
       → 후속타 간격 0.45초 (v881·v882 의 영상 측정 잠정값 0.46초를 그래프 원본으로 교정)
     · 시각표는 hunt2d-data.js skills[1040070].tm / .tm6 에 들어 있고 startCast 의 시점 그룹 예약이 그대로 씁니다.
       후속타 6타도 매 틱 procHit → pickTargets 로 「지금 살아 있는 몹」을 다시 골라 최대 10마리에게 적용(빈자리 충원 · v871/v882 원칙).
     · HURRICANE 은 연출(회오리 수명·후속타 틱 표시)과 dosul2d 가 같은 간격을 쓸 수 있게 남겨 둔 상수입니다(간격 0.45초). */
  var HURRICANE = { id: 1040070, gap: 0.45, tail: 6 };   /* tail = 후속타 타수(hg6 마지막 17.88%×6) */
  /* v868 — 무대 경계: 자사 범위 밖으로 나갔다 돌아올 수 있게 「자사 범위 + 2m」까지 허용 (최소 기존 10m 구역) */
  function arenaR() {
    var R = (sim && sim.set) ? sim.set.autoRangeM : AUTO_RANGE_DEFAULT;
    return Math.max(ZONE_R, R + 2.0);
  }
  function clampArena(x, y) {
    var lim = arenaR() - 0.3, r = Math.hypot(x, y);
    if (r > lim) { x = x / r * lim; y = y / r * lim; }
    return { x: x, y: y };
  }
  var BASE_COEFF = 60;          /* v827 — 기본 공격 계수 60% (오즈 확인식 · 12-22 실측 3,093) */
  var DEFAULT_PLAYER_SPEED = 3.4; /* m/s — 자사계산기에 값이 없어 2D 기본값 (옛 시안 3.4 유지) */
  /* v811 — 이면 93단계(권장 전투력 210만)부터 요귀가 먼저 공격(선공형) */
  var ABYSS_AGGRO_FROM = 93;
  var DEFAULT_BASIC_RANGE = 4.5;  /* m — 기본 공격 사거리 (자사계산기에 값이 없어 2D 기본값) */
  var SAVE_KEY = 'ym.hunt2d.v1';

  /* 15마리 자리 — 12-15 영상 실측 분포(안쪽 13마리 반경 1.8~6.2m + 외곽 2마리 7.2~8.8m, 전원 10m 안) */
  var LAYOUT = [
    [0.00, -2.00], [2.18, 1.01], [-2.22, 1.86], [-2.87, -2.01], [3.53, -1.65],
    [-0.68, 3.84], [-4.38, 0.38], [-1.94, -4.17],
    [2.87, -4.10], [-5.12, -1.37], [0.97, -5.51], [5.60, -1.50], [-3.50, -5.00],
    [4.00, 6.93], [-5.90, 4.95]
  ];
  var MOB_COLORS = ['#b86a4b', '#7d6a4f', '#6e7f54', '#8a5a72', '#5f7d86'];
  var CC_STOP = { STUN: 1, FROZEN: 1, SNARE: 1, PARALYZE: 1, TRANSMUTATION: 1 };
  var CC_LABEL = { STUN: '기절', FROZEN: '빙결', SNARE: '속박', PARALYZE: '마비', TRANSMUTATION: '변이', SILENCE: '침묵', Nearsight: '시야' };
  var DB_KEY_NAME = { bleed: '출혈', burn: '화상', shock: '감전', armor: '방어력 감소', vuln: '받는 피해 증가', freeze: '빙결', paralyze: '마비', bind: '속박' };
  var DOT_KEYS = { bleed: 1, burn: 1, shock: 1 };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function fmt(n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function num(n, d) {
    if (n == null || !isFinite(n)) { return '–'; }
    var v = Number(n).toFixed(d == null ? 1 : d);
    return v.replace(/\.0+$/, '').replace(/(\.\d)0$/, '$1');
  }
  function mmss(t) { var s = Math.floor(t), m = Math.floor(s / 60); s = s % 60; return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
  /* v883 — 사망 시각 표기 통일: 60초 미만은 「56.2초 사망」 · 1시간 미만 「35분 34초 뒤 사망」 · 1시간 이상 「2시간 5분 뒤 사망」 */
  function fmtDeath(sec) {
    var v = Number(sec);
    if (!isFinite(v) || v < 0) { return '–'; }
    if (v < 60) { return num(v, 1) + '초 사망'; }
    var h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), s = Math.floor(v % 60);
    if (h > 0) { return h + '시간' + (m > 0 ? ' ' + m + '분' : '') + ' 뒤 사망'; }
    return m + '분 ' + s + '초 뒤 사망';
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function colorOf(st) { try { return (C && C.styleColor && C.styleColor(st)) || '#2f6b4f'; } catch (e) { return '#2f6b4f'; } }
  function styleName(st) { try { return (C && C.styleName && C.styleName(st)) || st; } catch (e) { return st; } }
  function skillName(id) { try { var sk = C && C.skillById(id); return sk ? sk.n : ''; } catch (e) { return ''; } }

  function stageByNum(n) {
    for (var i = 0; i < D.stages.length; i++) { if (D.stages[i][0] === n) { return D.stages[i]; } }
    return D.stages[34] || D.stages[0];
  }

  /* ---------- 자사계산기 상태 S ---------- */
  function getState() {
    try { if (UI && UI.state) { var s = UI.state(); if (s) { return s; } } } catch (e) {}
    try { var raw = global.localStorage.getItem('ym.dosul.v1'); if (raw) { return JSON.parse(raw); } } catch (e) {}
    return null;
  }

  /* ---------- 화면 상태 ---------- */
  var host = null, cv = null, ctx = null, built = false;
  var ui = { stage: 35, speed: 1, duration: 28800, running: false, acc: 0, lastTs: 0, raf: 0, resultAt: -99, resultDone: false, sig: '', verdictKey: '', charmode: 'legacy' };   /* v984 — charmode: 'legacy' 기존 도령 | 'sd' 시트 B안(html.ui2 전용 · 저장 안 함) */
  var sim = null;
  var cssW = 350, cssH = 350, DPR = 1, M = 16, MFX = 24;

  function loadUi() {
    try {
      var o = JSON.parse(global.localStorage.getItem(SAVE_KEY) || '{}');
      if (o && o.stage >= 1 && o.stage <= 112) { ui.stage = o.stage; }
      if (o && [60, 180, 1200, 3600, 28800].indexOf(Number(o.duration)) >= 0) { ui.duration = Number(o.duration); }
      if (o && [1, 2, 5, 10].indexOf(Number(o.speed)) >= 0) { ui.speed = Number(o.speed); }
    } catch (e) {}
  }
  function saveUi() { try { global.localStorage.setItem(SAVE_KEY, JSON.stringify({ stage: ui.stage, speed: ui.speed, duration: ui.duration })); } catch (e) {} }

  /* v808 — 이면 단계는 「1 사냥터」의 사냥터 선택(일반 27곳 + 이면 1~112단계)이 정합니다.
     · 고른 이면 단계(S.hunt.groundId = 'abyss:N')가 있으면 그 단계를 그대로,
     · 직접 입력·일반 사냥터일 때는 마지막에 고른 이면 단계(기본 35단계)를 씁니다.
     · 2D 무대·결과·수익·드랍템 카드가 모두 이 번호 하나를 봅니다. */
  function selectedStage(S) {
    S = S || getState();
    var h = (S && S.hunt) || null;
    if (h && h.hpMode === 'ground' && typeof h.groundId === 'string' && h.groundId.indexOf('abyss:') === 0) {
      var n = Number(h.groundId.slice(6));
      if (n >= 1 && n <= 112) { return n; }
    }
    return ui.stage;
  }
  function rememberStage(S) {
    S = S || getState();
    var h = (S && S.hunt) || null;
    if (h && h.hpMode === 'ground' && typeof h.groundId === 'string' && h.groundId.indexOf('abyss:') === 0) {
      var n = Number(h.groundId.slice(6));
      if (n >= 1 && n <= 112 && n !== ui.stage) { ui.stage = n; saveUi(); }
    }
  }

  /* ---------- 설정 읽기 ---------- */
  function readSettings(S) {
    var h = (S && S.hunt) || {};
    var st = stageByNum(selectedStage(S));
    var num_ = function (v, d) { v = Number(v); return isFinite(v) ? v : d; };
    var myAtk = num_(h.myAtk, 0) || num_((S && S.dmgIn && S.dmgIn.atk), 0);
    var critHit = num_(h.critHit, 0);
    var critDmgPct = num_(h.critDmgPct, 0);
    var normalPct = clamp(num_(h.normalMobDmgPct, 0), 0, 1000);
    /* v813 — 평타 속도는 클라 기본 공격 cd 0.6초 고정, 평타 1타는 2 스펙에서 자동 계산 */
    var autoInterval = 0.6;
    var maxHp = num_(h.maxHp, 0);
    var mobDmgInput = 0;   /* v811 — 「몹 1마리 피격 데미지」 직접 입력 제거 */
    var abyssGround = (h.hpMode === 'ground' && typeof h.groundId === 'string' && h.groundId.indexOf('abyss:') === 0);
    var myDef = num_(h.myDef, 0), dmgReducePct = clamp(num_(h.dmgReducePct, 0), 0, 100);
    /* v867 — 「일반 요귀 피해 감소 %」(AttributeNormalDamageDown) — 피해 감소% 와 곱연산으로 몹 1방에 적용 */
    var normalDmgReducePct = clamp(num_(h.normalDmgReducePct, 0), 0, 100);
    var mobDmgAuto = (abyssGround && myDef > 0 && st[2] > 0)
      ? ((C && C.huntMobDmgAuto) ? C.huntMobDmgAuto(st[2], myDef, dmgReducePct, normalDmgReducePct) : Math.max(1, Math.floor(st[2] * (st[2] / (st[2] + myDef)) * (1 - dmgReducePct / 100) * (1 - normalDmgReducePct / 100) * 1.15)))
      : 0;
    var mobDmg = mobDmgInput > 0 ? mobDmgInput : mobDmgAuto;
    /* v810 — 헌신 신식 개방 강화: 생명의 흐름(1120010) 장착 + 헌신 신식 개방(헌신 3개) → 받는 피해 10% 감소 */
    var takenReducePct = 0;
    try {
      var slotsA = (S && S.slots) || [];
      var sins = (C && C.sinStyles) ? C.sinStyles(slotsA) : [];
      var sacSin = false;
      for (var siX = 0; siX < sins.length; siX++) { if (sins[siX].key === 'sacrifice') { sacSin = true; break; } }
      var hasFlow = slotsA.indexOf(1120010) >= 0;
      if (sacSin && hasFlow) { takenReducePct = 10; }
    } catch (eX) { takenReducePct = 0; }
    var dodge = (h.dodge === null || h.dodge === undefined || h.dodge === '') ? null : Number(h.dodge);
    var dodgePct = 0;
    if (dodge != null && isFinite(dodge) && st[4] > 0) {
      dodgePct = clamp((1 - 1.8 * st[4] / (st[4] + dodge)) * 100, 0, 100.1);
    }
    /* v810 — 클라 확정 비율식: min(0.8 × (적중 − 저항) ÷ (적중 + 저항) + 기준 0%, 80%) */
    var critPct = 0;
    try {
      critPct = (C && C.huntCritPct) ? C.huntCritPct(critHit, st[5])
        : (function () { var A = Math.max(critHit, 0), B = Math.max(st[5] || 0, 0); var r = (A + B) > 0 ? Math.max((A - B) / (A + B), 0) : 0; return Math.round(Math.min(r * 0.8 * 100, 80) * 10) / 10; })();
    } catch (eC) { critPct = 0; }
    var potion = (h.potion && typeof h.potion === 'object') ? h.potion : null;
    var potionAmt = 0, potionBelow = 0, potionUnit = 'pct';
    if (potion) {
      potionUnit = potion.unit === 'hp' ? 'hp' : 'pct';
      potionBelow = num_(potion.belowPct, 0);
      if (potionUnit === 'hp') { potionAmt = num_(potion.amt, 0); }
      else {
        var pa = num_(potion.amt, 0);
        if (pa > 0) { potionAmt = pa; }  /* %는 maxHp에 곱해 쓴다 */
      }
    }
    /* v827 — 피해 단위: 2 스펙(공격력·피해 증가·일반 요괴 피해 증가·관통률)으로 평타 1타를 자동 계산합니다. (12-22 오즈 확인식)
       · 평타 1타 = 공격력 × 60% × 0.1(PvE) × (1 + 피해 증가%) × (1 + 일반 요괴 피해 증가%)
                  × 공격력 ÷ (공격력 + max((1 − 관통률%) × 몹 방어력, 1))
       · 도술·평타 피해는 이 「평타 1타」와의 계수 비율(÷ 60%)로 환산 — 일반 요괴 피해 증가는 이미 평타에 포함돼 있어
         normalMult = 1 로 둡니다. 공격력이 없으면 옛 저장값 myAutoDmg 를 폴백으로 씁니다. */
    var def = Math.max(1, num_(st[3], 1));
    var weaponKey = h.weapon || 'staff';
    var baseCoeff = (C && C.huntBasicCoeff) ? C.huntBasicCoeff(weaponKey) : BASE_COEFF;
    var myAutoDmg = 0;
    if (C && C.huntBasicHit && myAtk > 0) {
      myAutoDmg = C.huntBasicHit(myAtk, num_(h.dmgUpPct, 0), normalPct, num_(h.penPct, 0), def, weaponKey);
    }
    if (!(myAutoDmg > 0)) { myAutoDmg = num_(h.myAutoDmg, 0); }
    var coeffUnit;
    if (myAutoDmg > 0) { coeffUnit = myAutoDmg / baseCoeff; }
    else if (myAtk > 0) { coeffUnit = myAtk * 0.1 * (myAtk / (myAtk + def)) / 100; }
    else { coeffUnit = 0; }
    if (myAtk <= 0 && myAutoDmg > 0) { myAtk = Math.round(myAutoDmg * 100 / (0.1 * baseCoeff)); }
    return {
      stage: st[0], mobHp: st[1], mobAtk: st[2], mobDef: def, mobHit: st[4], mobCritRes: st[5], mobSpeed: num_(st[6], 300) / 100,
      spawnCount: st[7], areaCount: st[8], zoneR: st[9], names: st[10],
      respawn: clamp(num_(h.respawnSec, 5) || 5, 0.5, 120),
      /* v868 — 자사 범위(자동사냥 시작 지점 0,0 기준 5~30m · 1m 단위 · 기본 5m) */
      autoRangeM: Math.max(AUTO_RANGE_MIN, Math.min(AUTO_RANGE_MAX, Math.round(num_(h.autoRangeM, AUTO_RANGE_DEFAULT)))),
      myAtk: myAtk, myAutoDmg: myAutoDmg, coeffUnit: coeffUnit, autoCoeff: baseCoeff, weapon: weaponKey,
      critHit: critHit, critPct: critPct, critDmgPct: critDmgPct, critMult: Math.max(1.1, 1 + critDmgPct / 100),
      /* v813 — 일반 요괴 피해 증가는 myAutoDmg(평타 1타)에 이미 들어가므로 피해 계산에는 다시 곱하지 않습니다 */
      normalPct: normalPct, normalMult: 1, dmgUpPct: num_(h.dmgUpPct, 0), penPct: num_(h.penPct, 0),
      autoInterval: autoInterval,
      maxHp: maxHp, hpRegen: Math.max(0, num_(h.hpRegen, 0)),
      healAtPct: clamp(num_(h.healAtPct, 70), 0, 100),
      mobDmg: mobDmg, mobDmgInput: mobDmgInput, mobDmgAuto: mobDmgAuto, mobDmgDerived: mobDmgAuto,
      myDef: myDef, dmgReducePct: dmgReducePct, normalDmgReducePct: normalDmgReducePct, takenReducePct: takenReducePct,
      mobAtkInterval: clamp(num_(h.mobAtkInterval, 2) || 2, 0.2, 30),
      aggroMode: (st[0] >= ABYSS_AGGRO_FROM || h.aggroMode === 'aggro') ? 'aggro' : 'passive',
      counterMode: h.counterMode === 'avg' ? 'avg' : 'discrete',
      dodge: dodge, dodgePct: dodgePct,
      potion: (potionAmt > 0 && potionBelow > 0) ? { amt: potionAmt, unit: potionUnit, belowPct: potionBelow, tier: num_(potion.tier, 0) } : null,
      duration: stateDuration(S),
      playerSpeed: DEFAULT_PLAYER_SPEED * (1 + clamp(num_(h.moveSpeedPct, 0), 0, 200) / 100),
      basicRange: (C && C.huntWeaponInfo ? C.huntWeaponInfo(weaponKey).range : DEFAULT_BASIC_RANGE),
      slots: (S && S.slots) || [], toggles: (S && S.toggles) || {}, enhance: (S && S.enhance) || {},
      trans: (S && S.trans) || {}, tr6: (S && S.tr6) || {}, chain: (S && S.chain) || {},
      allDosulDmgPct: num_((S && S.allDosulDmgPct), 0), styleDmgPct: (S && S.styleDmgPct) || {},
      cdReducePct: 0, /* v839 — 게임에 없는 스탯 「전체 재사용 대기시간 감소」: 옛 저장값(cdReducePct)이 있어도 0 고정 (개별 도술 초월 CoolTime·신식 효과만 반영) */ castOrder: (S && S.castOrder) || [],
      /* v814 — 속성 피해 증가 (인간·요마·요수·요물·원귀) + 이면 단계 4종 몹의 속성 */
      attrPct: { human: num_(h.attrHumanPct, 0), demonic: num_(h.attrDemonicPct, 0), bestial: num_(h.attrBestialPct, 0), aberrant: num_(h.attrAberrantPct, 0), spectral: num_(h.attrSpectralPct, 0) },
      stageAttrs: (function () {
        var HD = global.YM_HUNT2D_DATA;
        var aa = (HD && Array.isArray(HD.stageAttrs)) ? HD.stageAttrs[Number(st[0]) - 1] : null;
        return Array.isArray(aa) ? aa : null;
      })()
    };
  }

  /* v823 — 2D 신식 게이지 12계열.
     · dosul-data.js styles[].gauge 가 있는 7계열(절명·연타·강타·척살·저격·주술·기동)은 그 정의를 그대로 씁니다.
     · gauge 가 없는 5계열(파멸·강인·기만·헌신·제압)은 클라 원본 표의 값으로 여기에 정의합니다:
         fbdatamechanic(1070000 Gauge 200 · 1080000 Gauge 100 · 1100000 Stack 2 · 1120000 Gauge 100 · 1130000 Stack 3),
         fbdatamechanicgaugeevent(10 파멸 SkillCast 15 · 11 강인 Damaged 10/4000ms · 12 강인 SkillCast 5 ·
           15 기만 SkillCast 1 · 17·24 헌신 StyleSkillCast/SkillCast 25 · 18 제압 SkillCast 1),
         fbdataskillstylemechanicaffect(26~27 요기범람 120002255 + 쿨초기화 · 28~29 강건 120001240/120001241 ·
           33 눈물 2개 → SkillCoolTimeReduceRatio 5000 · 38 헌신 100 → 120001205 ·
           39~44·75~96 자물쇠 1·2·3 → 궁극기 쿨 -3/6/9초 · 도술 피해 +2/4/6% · 푸른 사슬 120001225/120001226),
         fbdatabuff / fbdatabuffaffect(120002255 30초 DamageUp 2000 + 120001443 DamageDown 1000 ·
           120001240 10초 DamageDown 2500 · 120001241 10초 ApplyShield Attack 20000 · 120001205 1초 ·
           120001225 SNARE 2초 · 120001226 10초 9중첩 DamageDown -200×n).
     · 이 5계열의 토글 fx(저격 quiver · 파멸 resetEvery/dmgBuff · 기만 halfCdEvery · 헌신 heartBuff · 제압 ultCd/dmg)는
       고정 fx 가 아니라 아래 게이지 상태가 직접 처리합니다 (syncFx 에서 합산하지 않음). */
  var GAUGE_EXTRA = {
    cataclysm: { max: 200, perCast: 15, overflow: { sec: 30, dmg: 0.2, takenReduce: 0.1, resetGate: 'overflow', dmgGate: 'dmg' } },
    will: { max: 100, perCast: 5, onDamaged: 10, onDamagedCd: 4, guard: { sec: 10, takenReduce: 0.25, shieldPct: 2.0, gate: 'shield' } },
    trickery: { max: 2, perCast: 1, tear: { cdReducePct: 0.5, gate: 'tear' } },
    sacrifice: { max: 3, perCast: 1, heart: { buffPct: 0.3, sec: 1.0, gate: 'heart' } },
    control: { max: 3, perCast: 1, lock: { ultCdPer: 3, dmgPer: 0.02, gateUltCd: 'lock', gateDmg: 'dmg',
      blueChain: { rootSec: 2, vulnPct: 0.02, maxStacks: 9, sec: 10 } } }
  };
  var GAUGE_MANAGED = { snipe: 1, cataclysm: 1, trickery: 1, sacrifice: 1, control: 1 };

  /* =========================================================
     ⚙️ v825 — 도술별 조건부 자가버프(태세 표식)·신식 개방(hx)·정조준 상태이상
     ---------------------------------------------------------
     클라 그래프(fbdataskillgraph)의 ApplyBuffToTarget·Branch / CancelBuffBySkill 와
     fbdatabuffaffect 원값을 그대로 옮겼습니다.
       · 태세 표식 4종(5초, 시전 시 무조건 자가 적용):
           질풍 120009000 ← 1010010 찌르기 · 1010011 연속 찌르기
           기세 120009002 ← 1040010 내려치기 · 1040011 올려치기 · 1040012 대검 찍기
           정밀 120009010 ← 1020012 반동 사격 · 1020013 밀쳐내는 화살
           수호 120009011 ← 1080010 방패 치기 · 1080040 방패 내려찍기
         조건부 스킬은 HasBuffRankGroupStack(1200090xx) 확인 뒤 CancelBuffBySkill 로 그 표식을 소모합니다.
       · 조건부 자가버프 수치(fbdatabuffaffect):
           120009101·120009111 ApplyShield Attack 1500 = 공격력 15% 보호막 (10초)
           120009103·120009110 DotHpByDamageAvg 1000 = 공격력 10% 회복
           120009106 DamageDown 1000 = 받는 피해 -10% (10초)
           120009107 CriticalUp 5 = 치명타 적중 +5 (10초)
           120009109 DamageUp 1000 = 주는 피해 +10% (10초)
           120009112 DefencePer 1000 = 방어력 +10% (10초)
           120011201~205 DefencePer 3180/3360/3540/3720/3900 = 초월 2·4·6·8·10단계 방어력 +31.8/33.6/35.4/37.2/39.0% (5초,
              그 아래 단계는 100410020 DefencePer 3000 = +30%)
           108006002 DamageDown 5000 = 받는 피해 -50% (4초, 초월 6단계)
           101008030 MoveSpeedRateUp 1000 = 이동 속도 +10% (10초, 초월 6단계 · 공격 시 해제)
           112005103 DamageUp 1000 = 적에게 주는 피해 +10% (10초, 하트 3개 강화 120001205)
           112005104 MoveSpeedRateUp 1000 = 이동 속도 +10% (4초, 하트 3개 강화)
           110110030 / 120001212 불사 3초 / 20초 (하트 3개 강화 시 +17초 = 20초)
       · 대상 버프 표식(HasTargetBuffMark b473=8·40) 3종(1010010·1020012·1030020)은
         그 마스크가 어느 표식을 뜻하는지 클라 표에서 1:1 확인되지 않아 미반영입니다. */
  var MARK_NAME = { '질풍': 1, '기세': 1, '정밀': 1, '수호': 1 };
  /* 조건부 자가버프 표 — 클라 그래프 Branch 조건(표식 보유 / 초월 단계 / 120001205) */
  var COND_SELF = {
    1010011: [{ mark: '기세', k: 'shield', pct: 15, sec: 10 }],
    1030010: [{ mark: '정밀', k: 'taken', pct: 10, sec: 10 }],
    1030060: [{ mark: '기세', k: 'heal', pct: 10 }],
    1040012: [{ mark: '정밀', k: 'dmg', pct: 10, sec: 10 }],
    1040013: [{ mark: '정밀', k: 'crit', flat: 5, sec: 10 }],
    1040030: [{ mark: '질풍', k: 'shield', pct: 15, sec: 10 }],
    1070020: [{ mark: '기세', k: 'heal', pct: 10 }],
    1090010: [{ mark: '수호', k: 'shield', pct: 15, sec: 10 }],
    1090020: [{ mark: '수호', k: 'def', pct: 10, sec: 10 }],
    1110010: [{ mark: '수호', k: 'heal', pct: 10 }],
    1080010: [{ step: true, k: 'def', sec: 5 }],
    1080060: [{ six: true, k: 'taken', pct: 50, sec: 4 }],
    1010080: [{ six: true, k: 'move', pct: 10, sec: 10, hide: true }]
  };
  /* v870 — 용맹의 기운(1120060) 강화 Lv별 f5 계수 (fbdataskillfactor.csv 1120060 Lv1~100).
     인게임 실측(49강): 공격력 증가 19.8% · 주는 피해 증가(120011300) 19.8% · 신식 개방 강화 적에게 주는 피해(112005103) 13.2%
     → 셋 다 f5 (15%×f5, 15%×f5, 10%×f5). v867 의 f6 매칭은 오류였습니다. */
  function valourF5At(lv) {
    var vdef = (C && C.data && C.data.valour) || null;
    var n = Math.max(0, Math.min(100, Math.round(Number(lv) || 0)));
    if (!vdef || !vdef.f5) { return 0; }
    return (n > 0 && vdef.f5[n - 1] != null) ? Number(vdef.f5[n - 1]) : 0;
  }
  /* [신식 개방 활성화/강화 효과] hx — 헌신 계열(dosul-desc-data hx + fbdatabuffaffect/wardaffect 원값) */
  var HX_SACR = {
    1120080: { shieldPct: 20, shieldPctStrong: 40, takenStrong: 10, sec: 5 },   /* 112008001 20% · 112008003 40% · 112008002 -10% */
    1120040: { atkPct: 10, sec: 5 },                                           /* 112005101 AttackPer 1000 (불굴 지대 5초) */
    1120070: { atkPct: 10, sec: 10 },                                          /* 112005102 AttackPer 1000 (10초) */
    1120060: { dmgPct: 10, sec: 10 },                                          /* 112005103 DamageUp 1000 × (1+f5) → v870 49강 13.2% */
    1120055: { movePct: 10, moveSec: 4, rangeMul: 1.5, durAdd: 2 }             /* 112005104 · 사거리 +50% · 지속 +2초 */
  };
  /* =========================================================
     ⚙️ v867 — 클라 원본(fbdatabuffaffect · 스킬 그래프 Branch 조건)으로 확정된 버프·디버프
     ---------------------------------------------------------
     조건은 스킬 그래프를 따라 Branch 조건을 읽었고, 아래는 모두 조건 없음(ctx NONE)이거나 표시한 돌파 조건입니다.
       · 1100051 공간 결계 110005101 DamageDown 1000 → 받는 피해 -10% (5초, 자신·아군)
                           102620010 DamageDown -1000 → 대상 받는 피해 +10% (5초)
       · 1080040 방패 내려찍기 102610010 DamageDown 1500 → 받는 피해 -15% (5초)
       · 1080050 강인한 의지 105910050 ApplyShield Attack 3500 + DamageDown 2000 → 보호막 35% · 받는 피해 -20% (10초)
       · 1080020 방패 밀기 105910020 ApplyShield Attack 7000 → 보호막 70% (5초)
       · 1080030 방패 충격파 105910030 ApplyShield Attack 3500 → 보호막 35% (5초, 자신과 아군)
       · 1020030·1030030·1030031 102010030 MoveSpeedRateUp 1500 → 이동 속도 +15% (5초)
       · 1020070 꿰뚫는 저격 102620020 DamageDown -1000 → 대상 받는 피해 +10% (5초) — 양쪽 분기 모두에 있음
       · 1070041 요혼격 102620020 → 대상 받는 피해 +10% (5초)
       · 1090050 일섬 102620060 DamageDown -2000 → 대상 받는 피해 +20% (5초) — HasOverTranscendStep 6 (6돌파만)
       · 1100060 환상술 120002129 CriticalDamageDown -2000 → 적이 받는 치명타 피해 +20% (10초) — 6돌파만
     f5/f6으로 수치가 커지는 효과(1080010·1080040·1080020 등)는 어느 버프에 붙는지가 클라 표에 적혀 있지 않아
     기준값(1배)만 넣고 강화 스케일은 미확인으로 둡니다 — scratch/buff_audit_v867.md 참조. */
  var SELF_FX = {
    1020030: [{ k: 'move', pct: 15, sec: 5, b: 102010030 }],
    1030030: [{ k: 'move', pct: 15, sec: 5, b: 102010030 }],
    1030031: [{ k: 'move', pct: 15, sec: 5, b: 102010030 }],
    1080020: [{ k: 'shield', pct: 70, sec: 5, b: 105910020 }],
    1080030: [{ k: 'shield', pct: 35, sec: 5, b: 105910030 }],
    1080040: [{ k: 'taken', pct: 15, sec: 5, b: 102610010 }],
    1080050: [{ k: 'shield', pct: 35, sec: 10, b: 105910050 }, { k: 'taken', pct: 20, sec: 10, b: 105910050 }],
    1100051: [{ k: 'taken', pct: 10, sec: 5, b: 110005101 }]
  };
  var TARGET_FX = {
    1020070: { vuln: 10, sec: 5, b: 102620020 },
    1070041: { vuln: 10, sec: 5, b: 102620020 },
    1100051: { vuln: 10, sec: 5, b: 102620010 },
    1090050: { vuln: 20, sec: 5, six: true, b: 102620060 },
    1100060: { critVuln: 20, sec: 10, six: true, b: 120002129 }
  };

  function syncFx(S, activeSin) {
    var fx = { dmg: 0, ultDmg: 0, snipeDmg: 0, cdPct: 0, ultCd: 0, halfCdEvery: 0, resetEvery: 0, dmgBuff: 0, dmgBuffEvery: 0, dmgBuffSec: 0, heartBuff: 0, quiver: 0 };
    var togglesOn = [];
    try {
      var styles = (C && C.data && C.data.styles) || [];
      styles.forEach(function (st) {
        if (!activeSin[st.key]) { return; }
        var on = (S.toggles && S.toggles[st.key]) || [];
        (st.toggles || []).forEach(function (t) {
          if (on.indexOf(t.id) < 0) { return; }
          togglesOn.push({ style: st.key, styleName: st.name, id: t.id, label: t.label });
          if (GAUGE_MANAGED[st.key]) { return; }
          var f = t.fx || {};
          for (var k in f) { if (Object.prototype.hasOwnProperty.call(f, k)) { fx[k] = (fx[k] || 0) + f[k]; } }
        });
      });
    } catch (e) {}
    return { fx: fx, togglesOn: togglesOn };
  }

  /* 활성 신식 계열 중 게이지 정의가 있는 계열의 상태 틀 (토글 on 목록·게이트 판정에 사용) */
  function buildGauges(S, activeSin) {
    var out = {};
    try {
      var styles = (C && C.data && C.data.styles) || [];
      styles.forEach(function (st) {
        if (!activeSin[st.key]) { return; }
        var def = st.gauge || GAUGE_EXTRA[st.key] || null;
        if (!def) { return; }
        var on = (S.toggles && S.toggles[st.key]) || [];
        out[st.key] = { key: st.key, name: st.name || st.key, def: def, on: on.slice() };
      });
    } catch (e) {}
    return out;
  }

  function buildEntries(S, set) {
    var activeSin = {};
    try { (C && C.sinStyles ? C.sinStyles(S.slots) : []).forEach(function (x) { activeSin[x.key] = true; }); } catch (e) {}
    var fxPack = syncFx(S, activeSin);
    var fx = fxPack.fx;
    var gaugePack = buildGauges(S, activeSin);
    var order = [];
    var src = (S.castOrder && S.castOrder.length) ? S.castOrder : (S.slots || []);
    src.forEach(function (id) { id = Number(id); if (id && D.skills[String(id)] && order.indexOf(id) < 0) { order.push(id); } });
    var entries = [], heals = [];
    var notes = [];
    order.forEach(function (id) {
      var d = D.skills[String(id)];
      var sk = (C && C.skillById(id)) || null;
      if (!d || !sk) { return; }
      var enhLv = Math.round(Number(S.enhance && S.enhance[sk.st]) || 0);
      var enhPct = (C && C.enhanceBonus) ? (C.enhanceBonus(enhLv, id) || 0) : 0;
      var tr = { dmgPct: 0, cdSec: 0, d6: 0, extra: 0, step: 0, t6on: false, aura: 0, t6: '', conds: [], extraCond: 0, focusD: 0 };
      try { tr = (C && C.transInfo ? C.transInfo(id, (S.trans && S.trans[id]) || 0, S.tr6 || {}) : null) || tr; } catch (e) {}
      var sixOn = !!(d.sp && (tr.step || 0) >= 6);
      /* v969 — 1D(dosul-calc.js makeEntry 의 c6opt)와 같은 규칙: 6돌파 문구 값(hg6)이 이미 그 도술의
         6돌파 「피해량 N% 증가」를 품은 도술(집중 연타·대검 강타·묵영점정·용사비등·난타·돌풍 강격·하늘의 심판·일섬·요기 폭발 등)은
         2D 데이터 hg6 안에 그 %가 들어 있어 tr.d6 를 한 번 더 더하지 않습니다. */
      var c6optOn = !!(sixOn && sk && sk.c6opt && sk.c6);
      var d6eff = c6optOn ? 0 : (tr.d6 || 0);
      /* v823 — 「맞는 인원이 적을수록 증가」(focusD)는 실제 맞은 인원으로 환산하므로 고정 trDmg 에서 빼 둡니다(1D hunt 와 동일).
         6돌 조건부(when: overflow/bind)는 tr.conds 로 따로 받아 시전·대상 시점에 판정합니다. */
      var trDmg = (tr.dmgPct || 0) + d6eff + (tr.extra || 0) - (tr.focusD || 0);
      /* v825 — 1050070 황천의 부름 tr.mul: 돌파 누적 피해와 6돌 피해를 곱으로 합칩니다(1D dosul-calc.js transInfo·trMul 과 동일).
         황천의 부름은 t6.d=0·추가 옵션 없음이라 값은 1+dmgPct/100 과 같지만, 1D와 식을 통일해 둡니다. */
      var trMulFactor = tr.mul
        ? (1 + (tr.dmgPct || 0) / 100) * (1 + (d6eff + (tr.extra || 0) - (tr.focusD || 0)) / 100)
        : (1 + trDmg / 100);
      var styleMul = 1 + (fx.dmg || 0);
      if (sk.k === 'ult') { styleMul *= (1 + (fx.ultDmg || 0)); }
      var gearPct = (set.allDosulDmgPct || 0) + (Number((S.styleDmgPct || {})[sk.st]) || 0);
      var gearMul = 1 + clamp(gearPct, -99, 500) / 100;
      var sinMul = (d.sin && activeSin[d.sin[0]]) ? d.sin[1] : 1;
      /* v839 — 전역 쿨감(set.cdReducePct)은 게임에 없는 스탯이라 곱하지 않습니다. 개별 도술 돌파/초월 감소(tr.cdSec)와 신식 효과(fx.cdPct)만 */
      var cd = Math.max(d.cd * 0.1, d.cd - (tr.cdSec || 0)) * (1 - (fx.cdPct || 0));
      if (sk.k === 'ult') { cd = Math.max(0.5, cd - (fx.ultCd || 0)); }
      var mult = (1 + enhPct / 100) * trMulFactor * styleMul * gearMul * sinMul * (d.sp ? 1 : 1);
      var hg = (sixOn && d.hg6) ? d.hg6 : (d.hg || []);
      var aoe = (sixOn && d.a6) ? d.a6 : (d.a || null);
      var e = {
        id: id, name: sk.n || '', st: sk.st, kind: sk.k, sp: !!d.sp, six: sixOn,
        ct: Math.max(0.0001, d.ct || 0), cd: cd, baseCd: d.cd, rng: d.rng, ar: d.ar || d.rng,
        hg: hg, aoe: aoe, w: (sixOn && d.w6) ? d.w6 : (d.w || null), cc: d.cc || null, deb: d.deb || null, db: d.db || null,
        mult: mult, enhLv: enhLv, enhPct: enhPct, transStep: tr.step || 0, transText: tr.t6 || '',
        seq: d.seq || (id === BLADES.id ? { gap: BLADES.gap, gap6: BLADES.gap, start: BLADES.start, dur: BLADES.dur, loose: true } : null), zt: d.zt || 0,
        readyAt: 0, chainOn: !(S.chain && S.chain[id] === false), hasHit: !!(hg && hg.length),
        aura: tr.aura || 0, focusD: tr.focusD || 0, conds: tr.conds || [], extraCond: tr.extraCond || 0, isUlt: sk.k === 'ult',
        rawSelf: d.self || null, chainReadyAt: 0, chainSkips: 0,
        /* v886 — 오즈 도술 126종 타격 시점 표: tm(돌파0 기본) · tm6(돌파6) = 타수 idx 순서의 타격 시각(ms, 시전 시작 기준) · wt(장판) = [설치ms, 간격ms] */
        tm: d.tm || null, tm6: d.tm6 || null, wt: d.wt || null
      };
      /* 연계 도술 — 바로 이어서 (v823: ch[5]=uses · ch[6]=회차별 계수 hg 목록. 1090070 2식 3회 · 1130090 2식 2회) */
      if (d.ch && d.ch[0]) {
        var cid = d.ch[0], cdta = D.skills[String(cid)] || null;
        var chg = (sixOn && d.ch[3]) ? d.ch[3] : d.ch[2];
        var chUses = Math.max(1, Math.round(Number(d.ch[5]) || 1));
        var chList = null;
        if (Array.isArray(d.ch[6]) && d.ch[6].length) {
          /* 회차별 hg — hg 는 [[계수, 타수], ...] 형식 (혹시 [계수, 타수] 한 쌍으로 주어지면 감싸 줍니다) */
          chList = d.ch[6].map(function (h) { return (Array.isArray(h) && Array.isArray(h[0])) ? h : [h]; });
        }
        /* v825 — 연계 도술 자체 쿨(chain.cool, dosul-data skills[].chain.cool)을 같이 저장합니다 */
        var chCool = (sk.chain && sk.chain.cool != null) ? (Number(sk.chain.cool) || 0) : 0;
        e.ch = { id: cid, name: skillName(cid) || ((sk.n || '') + ' 연계'), ct: Math.max(0.0001, d.ch[1] || 0.1), hg: chg || [], hg6: d.ch[3] || null,
          hgList: chList, uses: chUses, cool: chCool,
          a: cdta ? (cdta.a || null) : null, a6: cdta ? (cdta.a6 || null) : null, cc: cdta ? (cdta.cc || null) : null, db: cdta ? (cdta.db || null) : null, window: d.ch[4] || 0 };
      }
      /* 회복 도술 — 자사계산기의 헌신 회복 공식 사용 */
      var plan = null;
      try { if (C && C.healPlan && set.myAtk > 0) { plan = C.healPlan(id, enhLv, set.myAtk); } } catch (err) { plan = null; }
      if (plan && plan.on) {
        plan = Object.assign({}, plan);
        /* v823 — 헌신 「하트 3개 → 이로운 효과 +30%」는 build 때 고정하지 않고, 시전 스냅(snap.heartMul)으로 회복 틱마다 곱합니다 */
        e.healPlan = plan;
        if (e.hasHit) { e.hybrid = true; }   /* v810 — 공격 + 회복 도술(조화의 파동): 회전에선 공격 도술로 쓰고 시전 중 회복 틱도 들어갑니다 */
        else { e.heal = true; heals.push(e); }
      } else if (sk.k === 'heal') { e.heal = true; e.noHealMath = true; }
      entries.push(e);
    });
    return { entries: entries, heals: heals, fx: fx, activeSin: activeSin, togglesOn: fxPack.togglesOn, order: order, gauges: gaugePack };
  }

  /* ---------- 시뮬레이션 만들기 ---------- */
  /* v883 — 시간별 체력 구간 폭: 판정 시간이 길면 구간을 키워 점 수를 줄입니다 (1시간까지 5초 · 8시간 60초 → 480점) */
  function hpBucketSec(dur) {
    var d = Number(dur) || 0;
    return d <= 3600 ? 5 : (d <= 7200 ? 10 : (d <= 14400 ? 30 : 60));
  }
  function hpSeriesNew(set) {
    if (!(set.maxHp > 0) || !(set.mobDmg > 0)) { return null; }   /* 몹 1방 피해가 없으면 체력이 변하지 않아 그래프·기울기 없음 (1D hpTrack 과 같은 기준) */
    var sec = hpBucketSec(set.duration);
    var n = Math.max(1, Math.ceil(set.duration / sec - 1e-9));
    var mn = new Array(n), mx = new Array(n), en = new Array(n);
    for (var i = 0; i < n; i++) { mn[i] = -1; mx[i] = -1; en[i] = -1; }
    return { sec: sec, n: n, min: mn, max: mx, end: en, idx: -1, prev: set.maxHp };
  }
  function hpSeriesRec(s, T, hp) {
    var hs = s && s.hpSeries; if (!hs) { return; }
    var ix = Math.min(hs.n - 1, Math.max(0, Math.floor((T + 1e-9) / hs.sec)));
    while (hs.idx < ix) {
      hs.idx += 1;
      if (hs.min[hs.idx] < 0) { hs.min[hs.idx] = hs.prev; hs.max[hs.idx] = hs.prev; hs.end[hs.idx] = hs.prev; }
    }
    if (hs.min[ix] < 0) { hs.min[ix] = hs.prev; hs.max[ix] = hs.prev; hs.end[ix] = hs.prev; }
    if (hp < hs.min[ix]) { hs.min[ix] = hp; }
    if (hp > hs.max[ix]) { hs.max[ix] = hp; }
    hs.end[ix] = hp;
    hs.prev = hp;
  }
  /* 1D simulateHunt 의 series.trend 와 같은 규칙 — 뒤쪽 절반의 1분 최저 체력 회귀, ±0.5%p/분 이내는 수평 */
  function seriesTrend(series) {
    if (!series || !series.sec) { return null; }
    var perMinSlots = Math.floor(60 / series.sec);
    if (perMinSlots < 1) { return null; }
    var fullMin = Math.floor(series.n / perMinSlots);
    if (fullMin < 6) { return null; }
    var lows = [];
    for (var mi = 0; mi < fullMin; mi++) {
      var lo = 100;
      for (var bi = mi * perMinSlots; bi < (mi + 1) * perMinSlots; bi++) { if (series.min[bi] < lo) { lo = series.min[bi]; } }
      lows.push(lo);
    }
    var from = Math.floor(fullMin / 2);
    var xs = [], ys = [];
    for (var li = from; li < fullMin; li++) { xs.push(li + 1); ys.push(lows[li]); }
    var mx = 0, my = 0, q;
    for (q = 0; q < xs.length; q++) { mx += xs[q]; my += ys[q]; }
    mx /= xs.length; my /= ys.length;
    var sxy = 0, sxx = 0;
    for (q = 0; q < xs.length; q++) { sxy += (xs[q] - mx) * (ys[q] - my); sxx += (xs[q] - mx) * (xs[q] - mx); }
    var slope = sxx > 0 ? sxy / sxx : 0;
    var lastLow = lows[fullMin - 1];
    return {
      fromMin: from + 1, toMin: fullMin, slopePerMin: Math.round(slope * 100) / 100, lastLow: lastLow,
      kind: slope <= -0.5 ? 'down' : (slope >= 0.5 ? 'up' : 'flat'),
      projMin: slope <= -0.5 ? Math.round(lastLow / -slope) : null
    };
  }
  function hpSeriesOut(s) {
    var hs = s && s.hpSeries; if (!hs) { return null; }
    for (var i = 0; i < hs.n; i++) {
      if (hs.min[i] < 0) { hs.min[i] = hs.prev; hs.max[i] = hs.prev; hs.end[i] = hs.prev; }
    }
    var maxHp = s.set.maxHp;
    function pc(v) { return Math.round(Math.max(0, Math.min(100, (v / maxHp) * 100)) * 10) / 10; }
    var series = { sec: hs.sec, n: hs.n, min: [], max: [], end: [], trend: null };
    for (var k = 0; k < hs.n; k++) { series.min.push(pc(hs.min[k])); series.max.push(pc(hs.max[k])); series.end.push(pc(hs.end[k])); }
    if (s.stats.diedAt == null) { series.trend = seriesTrend(series); }
    return series;
  }
  function stateDuration(S) {
    var d = Number(((S && S.hunt) || {}).duration);
    if ([60, 180, 300, 600, 1200, 3600, 28800].indexOf(d) >= 0) { return d; }
    return ui.duration;
  }
  function buildSim(S) {
    if (!S) { return null; }
    rememberStage(S);
    var set = readSettings(S);
    var built = buildEntries(S, set);
    var stageNo = selectedStage(S);
    var rng = (Math.imul(stageNo, 2654435761) ^ 0x9e3779b9) >>> 0;
    var mobs = [];
    var n = Math.min(15, LAYOUT.length);
    for (var i = 0; i < n; i++) {
      var p = LAYOUT[(i + stageNo) % LAYOUT.length] || LAYOUT[i];
      mobs.push({
        id: i, x: LAYOUT[i][0], y: LAYOUT[i][1], homeX: LAYOUT[i][0], homeY: LAYOUT[i][1], hp: set.mobHp, maxHp: set.mobHp, alive: true,
        aggro: set.aggroMode === 'aggro', firstHit: false, respawnAt: 0, ccUntil: 0, ccLabel: '',
        debNames: {}, dot: null, vulnUntil: 0, vulnPct: 0, blueUntil: 0, blueStacks: 0, bindUntil: 0, attackAt: 0, type: i % 4,
        /* v814 — 이 몹의 속성 (이면 단계 4종 몹 순서 · hunt2d-data stageAttrs) */
        attr: (set.stageAttrs && set.stageAttrs[i % 4]) || null
      });
    }
    var sim = {
      t: 0, steps: 0, rng: rng, set: set, entries: built.entries, heals: built.heals, fx: built.fx,
      togglesOn: built.togglesOn, activeSin: built.activeSin, order: built.order,
      gaugePack: built.gauges || {}, gs: initGauges(built.gauges || {}),
      self: { fx: [] },
      player: { x: 0, y: 0, hp: set.maxHp, maxHp: set.maxHp },
      mobs: mobs, targetId: null, castingUntil: 0, castLabel: '', castStart: 0, castEntry: null,
      pending: [], zones: [], hots: [], nextBasic: 0, nextRegen: 5, potionReadyAt: 0,
      sin: { seq: 0, valourUntil: 0, auraUntil: 0, forceCritUntil: 0, valourMul: 1, auraMul: 1, valourBase: 0 },
      finished: false, running: false, moving: false,
      /* v868 — 자사 범위 이탈 → 시작 지점(0,0) 복귀 상태 · 검증용 복귀 기록 */
      returning: false, returningSince: 0, rangeLog: [],
      /* v871 — 검증용 틱 기록: 지속 장판(tickZone)·다회 틱(회전하는 칼날 seq)이 매 틱 고른 대상 */
      tickLog: [],
      /* v874 — 검증용 피해 기록(최근 400건): 시각·몹·도술·피해·치명·그 시점 취약 배수 */
      dmgLog: [],
      fxList: [],
      stats: {
        kills: 0, killTimes: [], killLog: [], autoHits: 0, autoCrits: 0, autoDmg: 0, autoKills: 0,
        skillDmg: 0, skillKills: 0, dotDmg: 0, dotKills: 0, dotHits: 0,
        rows: {}, healCasts: 0, healed: 0, potionCasts: 0, potionHealed: 0,
        regenTicks: 0, regenTotal: 0, mobHits: 0, mobDodges: 0, dmgTaken: 0, shieldAbsorbed: 0,
        hpMin: set.maxHp > 0 ? set.maxHp : 0, hpMinPct: set.maxHp > 0 ? 100 : null,
        diedAt: null, alcove: set.maxHp <= 0, hpAt: {},
        selfProc: {}, chainSkips: 0, chainWaits: 0, immortalProcs: 0, condHeals: 0, statusMax: 0, statusExtraCasts: 0, returns: 0
      }
    };
    sim.ultEntry = null;
    sim.hpSeries = hpSeriesNew(set);   /* v883 — 시간별 체력 그래프용 구간 기록 (2D 시뮬레이션 단일 소스) */
    for (var ue = 0; ue < built.entries.length; ue++) { if (built.entries[ue].isUlt) { sim.ultEntry = built.entries[ue]; break; } }
    /* v870 — 용맹의 기운(1120060): fbdataskillfactor.csv(1120060, Lv1~100) f5 표를 씁니다.
       인게임 실측 49강 화면: 공격력 증가 19.8% · 주는 피해 증가(120011300) 19.8% · 신식 개방 강화 적에게 주는 피해(112005103) 13.2%
       → 6돌파 주는 피해도 f6(23.78%)이 아니라 f5(19.89%) — v867 의 f6 매칭 오류를 정정
       Lv49 19.89% × 19.89% = 1.43728× · Lv50 20% × 20% · Lv100 21% × 21% */
    sim.sin.valourMul = 1;
    sim.sin.auraMul = 1;
    var ve = null;
    for (var k = 0; k < built.entries.length; k++) { if (built.entries[k].id === 1120060) { ve = built.entries[k]; } }
    if (ve) {
      var vdef = (C && C.data && C.data.valour) || {};
      var vlv = Math.max(0, Math.min(100, Math.round(ve.enhLv || 0)));
      var vf5 = valourF5At(vlv);
      var vAtkBase = (vdef.atk != null ? vdef.atk : 0.15);
      var vAuraBase = (vdef.auraBase != null ? vdef.auraBase : 0.15);
      var atkPct = vAtkBase * (1 + vf5);
      var auraPct = ve.six ? vAuraBase * (1 + vf5) : 0;
      /* v823 — 하트 3개 「헌신 이로운 효과 +30%」는 용맹의 기운 시전 스냅(snap.heartMul)으로 적용 */
      sim.sin.valourMul = 1 + atkPct;
      sim.sin.valourBase = atkPct;
      sim.sin.auraMul = 1 + auraPct;
      sim.valourInfo = { atkPct: atkPct, auraPct: auraPct, aura: auraPct * 100, six: ve.six, enh: ve.enhLv, f5: vf5, f6: vf5 };
    }
    sim.entries.forEach(function (e) { sim.stats.rows[e.id] = { id: e.id, name: e.name, st: e.st, casts: 0, hits: 0, crits: 0, dmg: 0, kills: 0, dot: 0 }; });
    sim.stats.rows['basic'] = { id: 'basic', name: '기본 공격', st: '', casts: 0, hits: 0, crits: 0, dmg: 0, kills: 0, dot: 0 };
    sim.stats.rows['dot'] = { id: 'dot', name: '지속 피해(도트)', st: '', casts: 0, hits: 0, crits: 0, dmg: 0, kills: 0, dot: 0 };
    sim.sig = settingsSig(set, built);
    ui.sig = sim.sig;
    return sim;
  }

  function settingsSig(set, built) {
    var parts = [selectedStage(), set.duration, set.myAtk, set.myAutoDmg, set.critPct, set.critDmgPct, set.normalPct, set.autoInterval, set.playerSpeed,
      set.autoRangeM,
      set.maxHp, set.hpRegen, set.healAtPct, set.mobDmg, set.mobDmgAuto, set.mobAtkInterval, set.aggroMode, set.counterMode, set.dodgePct, set.takenReducePct, set.normalDmgReducePct,
      JSON.stringify(set.potion), set.allDosulDmgPct, JSON.stringify(set.styleDmgPct),
      JSON.stringify(set.attrPct || {}), JSON.stringify(set.stageAttrs || null)];
    built.entries.forEach(function (e) { parts.push(e.id + ':' + e.mult.toFixed(4) + ':' + e.cd.toFixed(2) + ':' + (e.six ? 1 : 0) + ':' + (e.chainOn ? 1 : 0) + ':' + JSON.stringify(e.conds || []) + ':' + (e.focusD || 0) + ':' + (e.ch ? (e.ch.uses || 1) + '/' + (e.ch.cool || 0) + '/' + (e.ch.window || 0) : 0) + ':' + (e.transStep || 0)); });
    parts.push(JSON.stringify(built.fx));
    parts.push(JSON.stringify(built.gauges || {}));
    parts.push(JSON.stringify(Object.keys(built.activeSin || {}).sort()));
    return parts.join('|');
  }

  /* ---------- 난수 (고정 시드 → 스킵해도 같은 결과) ---------- */
  function roll() {
    sim.rng = (sim.rng + 0x6D2B79F5) | 0;
    var t = sim.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function mobById(id) { for (var i = 0; i < sim.mobs.length; i++) { if (sim.mobs[i].id === id) { return sim.mobs[i]; } } return null; }
  function aliveMobs() { var a = []; for (var i = 0; i < sim.mobs.length; i++) { if (sim.mobs[i].alive) { a.push(sim.mobs[i]); } } return a; }
  /* v870 — 자사 범위: 자동사냥 시작 지점(0,0)에서 autoRangeM 안은 「이동·복귀 범위」.
     · 새 타겟을 잡고 걸어 다니는 범위는 autoRangeM 안으로 그대로 두되,
     · 실제 타격 판정(pickTargets · 장판 tickZone)은 autoRangeM 을 보지 않고 도술 자체의 사거리·반경·최대 인원만 봅니다.
       (v868 에서는 5m 밖 몹을 pickTargets 가 잘라 내 5m 안에서 쓴 광역 도술이 밖의 몹을 못 때렸습니다 — "메테오 범위가 저렇게 넓은데 왜 몹이 다 안 맞아?")
     · 범위 안에 몹이 없을 때는 5m 밖으로 걸어 나가지 않되, 지금 선 자리에서 무기 기본 공격·도술 사거리 안에 닿는 몹은 제자리에서 공격합니다. */
  function mobInHuntRange(m) {
    var R = (sim && sim.set) ? sim.set.autoRangeM : AUTO_RANGE_DEFAULT;
    return Math.hypot(m.x - HOME_X, m.y - HOME_Y) <= R + 1e-9;
  }
  function nearestAlive(px, py, maxHomeR) {
    var best = null, bd = 1e9;
    for (var i = 0; i < sim.mobs.length; i++) {
      var m = sim.mobs[i]; if (!m.alive) { continue; }
      if (maxHomeR != null && Math.hypot(m.x - HOME_X, m.y - HOME_Y) > maxHomeR + 1e-9) { continue; }
      var d = Math.hypot(m.x - px, m.y - py); if (d < bd - 1e-9) { bd = d; best = m; }
    }
    return best;
  }
  /* v870 — 제자리에서 닿는 사거리: 무기 기본 공격 사거리와 장착 도술 중 가장 긴 사거리 */
  function standReach() {
    var r = (sim && sim.set && sim.set.basicRange) || DEFAULT_BASIC_RANGE;
    var E = (sim && sim.entries) || [];
    for (var i = 0; i < E.length; i++) { if (E[i] && !E[i].heal && E[i].ar > r) { r = E[i].ar; } }
    return r + 0.35;
  }
  /* v870 — 자사 범위 안에 몹이 없을 때: 플레이어가 지금 선 자리에서 사거리 안에 닿는 가장 가까운 몹(걸어 나가지 않고 제자리 공격용) */
  function nearestReachableAlive() {
    var P = sim.player, rr = standReach(), best = null, bd = 1e9;
    for (var i = 0; i < sim.mobs.length; i++) {
      var m = sim.mobs[i]; if (!m.alive) { continue; }
      var d = Math.hypot(m.x - P.x, m.y - P.y);
      if (d <= rr + 1e-9 && d < bd - 1e-9) { bd = d; best = m; }
    }
    return best;
  }
  function ensureTarget() {
    var m = sim.targetId != null ? mobById(sim.targetId) : null;
    if (m && m.alive && mobInHuntRange(m)) { return m; }
    /* v870 — 새 타겟은 자사 범위(autoRangeM) 안의 몹에서 고릅니다 (걸어 다니는 범위) */
    m = nearestAlive(sim.player.x, sim.player.y, (sim.set ? sim.set.autoRangeM : AUTO_RANGE_DEFAULT));
    if (!m) { m = nearestReachableAlive(); }
    sim.targetId = m ? m.id : null;
    return m;
  }
  /* =========================================================
     ⚙️ v823 — 신식 게이지 12계열 상태 도우미
     ========================================================= */
  function initGauges(pack) {
    var g = {};
    for (var k in pack) {
      if (!Object.prototype.hasOwnProperty.call(pack, k)) { continue; }
      g[k] = { key: k, name: pack[k].name, def: pack[k].def, on: pack[k].on || [], v: 0, max: 0, trig: 0, cuts: 0, ultBuffed: 0 };
      if (k === 'combo') { g[k].lastHitT = -99; }
      if (k === 'execution') { g[k].stacks = []; g[k].maxStacks = 0; }
      if (k === 'snipe') { g[k].e = 0; g[k].eT = 0; g[k].aim = 0; g[k].aimUntil = -99; g[k].maxAim = 0; g[k].maxE = 0; g[k].shots = 0; g[k].ultArrows = 0; g[k].noArrow = 0; g[k].ultCasts = 0; }
      if (k === 'hex') { g[k].t = 0; g[k].maxTier = 0; }
      if (k === 'cataclysm') { g[k].until = -99; g[k].active = false; g[k].resets = 0; }
      if (k === 'will') { g[k].until = -99; g[k].shield = 0; g[k].lastDmgGain = -99; }
      if (k === 'dash') { g[k].until = -99; }
      if (k === 'smash') { g[k].oppressUntil = 0; g[k].oppressStarts = 0; }
      if (k === 'sacrifice') { g[k].buffUntil = -99; }
      if (k === 'control') { g[k].blueMax = 0; }
    }
    return g;
  }
  function gOn(g, id) { return !!(g && id && g.on && g.on.indexOf(id) >= 0); }
  function gaugeOf(k) { return (sim && sim.gs) ? sim.gs[k] : null; }
  function gPack(k) { return (sim && sim.gaugePack) ? sim.gaugePack[k] : null; }
  function comboStacksNow(T) {
    var g = gaugeOf('combo');
    if (!g || !gPack('combo')) { return 0; }
    if (T - g.lastHitT > 3 + EPS) { return 0; }
    return Math.min(50, Math.floor(g.v + EPS));
  }
  function comboBonusNow(T) {
    var g = gaugeOf('combo'), pk = gPack('combo');
    if (!g || !pk) { return 0; }
    if (!gOn(g, (pk.def.stack && pk.def.stack.gate) || 'dmg')) { return 0; }
    var n = comboStacksNow(T); if (n <= 0) { return 0; }
    return Math.min(pk.def.stack.max || 0.2, (pk.def.stack.per || 0.004) * n);
  }
  function execLiveStacks(T) {
    var g = gaugeOf('execution'), pk = gPack('execution');
    if (!g || !pk || !g.stacks) { return 0; }
    var sd = pk.def.stacks || {}, sec = sd.sec || 30, live = 0;
    for (var i = 0; i < g.stacks.length; i++) { if (T - g.stacks[i] <= sec + EPS) { live++; } }
    return Math.min(sd.max || 10, live);
  }
  function execBonusNow(T) {
    var g = gaugeOf('execution'), pk = gPack('execution');
    if (!g || !pk) { return 0; }
    var sd = pk.def.stacks || {};
    if (!gOn(g, sd.gate || 'cd')) { return 0; }
    var n = execLiveStacks(T); if (n <= 0) { return 0; }
    return Math.min((sd.dmg || 0.02) * (sd.max || 10), (sd.dmg || 0.02) * n);
  }
  function catEnabled() {
    var g = gaugeOf('cataclysm'), pk = gPack('cataclysm');
    if (!g || !pk) { return false; }
    var ov = pk.def.overflow || {};
    return gOn(g, ov.resetGate || 'overflow') || gOn(g, ov.dmgGate || 'dmg');
  }
  function catWindow(T) {
    var g = gaugeOf('cataclysm');
    return !!(g && catEnabled() && g.active && T < g.until - EPS);
  }
  function aimStacksNow(T) {
    var g = gaugeOf('snipe'), pk = gPack('snipe');
    if (!g || !pk) { return 0; }
    var sd = pk.def;
    if (!gOn(g, sd.aimGate || 'aim')) { return 0; }
    if (T >= g.aimUntil - EPS) { if (g.aim) { g.aim = 0; } return 0; }
    return g.aim;
  }
  function aimMulNow(T) {
    var g = gaugeOf('snipe'), pk = gPack('snipe');
    if (!g || !pk) { return 1; }
    var n = aimStacksNow(T);
    return n > 0 ? 1 + (pk.def.aimPerStack || 0.05) * n : 1;
  }
  function snipeEnergy(T) {
    var g = gaugeOf('snipe'), pk = gPack('snipe');
    if (!g || !pk) { return 0; }
    var sd = pk.def;
    return Math.max(0, Math.min(sd.max || 300, g.e + (sd.perSec || 0) * Math.max(0, T - g.eT)));
  }
  function snipeGainAim(T, n) {
    var g = gaugeOf('snipe'), pk = gPack('snipe');
    if (!g || !pk) { return; }
    var sd = pk.def;
    if (!gOn(g, sd.aimGate || 'aim') || !(n > 0)) { return; }
    g.aim = Math.min(sd.aimMax || 5, g.aim + n);
    g.aimUntil = T + (sd.aimSec || 10);
    if (g.aim > g.maxAim) { g.maxAim = g.aim; }
  }
  function hexVal(T) {
    var g = gaugeOf('hex'), pk = gPack('hex');
    if (!g || !pk) { return 0; }
    return Math.max(0, g.v - (pk.def.decayPerSec || 0) * Math.max(0, T - g.t));
  }
  function hexTier(T) {
    var g = gaugeOf('hex'), pk = gPack('hex');
    if (!g || !pk) { return 0; }
    var tiers = pk.def.tiers || [], v = hexVal(T), idx = 0;
    for (var i = 0; i < tiers.length; i++) { if (v >= tiers[i].at - EPS) { idx = i + 1; } }
    return idx;
  }
  function smashTier(v) {
    var pk = gPack('smash');
    if (!pk) { return 0; }
    var tiers = pk.def.tiers || [], idx = 0;
    for (var i = 0; i < tiers.length; i++) { if (v >= tiers[i].at - EPS) { idx = i + 1; } }
    return idx;
  }
  function isBoundNow(m, T) {
    if (!m) { return false; }
    if (m.bindUntil && T < m.bindUntil - EPS) { return true; }
    return !!(m.ccUntil && T < m.ccUntil - EPS && m.ccLabel === '속박');
  }
  function focusShape(id, n) {
    try { if (C && C.huntFocusShape) { return C.huntFocusShape(id, n); } } catch (e) {}
    var t = Math.max(1, Number(n) || 1); if (t >= 5) { return 0; }
    return (5 - t) / 4;
  }
  /* 6돌 when 조건부(대상별) — 속박된 대상 +20% (1110050·1110060). 요기범람은 시전 스냅(condOverflow) */
  function condTargetMul(e, m, T) {
    if (!e.conds || !e.conds.length) { return 1; }
    var mul = 1;
    for (var i = 0; i < e.conds.length; i++) {
      var c = e.conds[i];
      if (c.when === 'overflow') { continue; }
      if (c.when === 'bind') { if (isBoundNow(m, T)) { mul *= 1 + (c.d || 0) / 100; } }
    }
    return mul;
  }
  /* 받는 피해 배수 — 헌신 신식개방 고정값(takenReducePct) × 강건 -25% × 요기범람 -10% × 격노 중첩 -0.4%×n(최대 -20%)
     × v825 조건부 자가버프 받는 피해 감소(1030010·1080060·1120080 hx) */
  function takenMulNow() {
    var st = sim.set, T = sim.t, m = 1 - clamp(st.takenReducePct || 0, 0, 90) / 100;
    var wp = gPack('will'), wg = gaugeOf('will');
    if (wp && wg && gOn(wg, (wp.def.guard && wp.def.guard.gate) || 'shield') && T < wg.until - EPS) { m *= 1 - (wp.def.guard.takenReduce || 0.25); }
    if (catWindow(T)) {
      var cp = gPack('cataclysm');
      m *= 1 - ((cp.def.overflow && cp.def.overflow.takenReduce) || 0.1);
    }
    var cb = comboBonusNow(T);
    if (cb > 0) { m *= 1 - cb; }
    var sd = selfSum('taken', 'pct', T);
    if (sd > 0) { m *= 1 - clamp(sd, 0, 90) / 100; }
    return Math.max(0, m);
  }
  /* 제압 — 푸른 사슬(120001225 속박 2초 · 120001226 받는 피해 +2%×중첩, 최대 9중첩, 10초) */
  function applyBlueChain(m, T) {
    var lg = gaugeOf('control'), pk = gPack('control');
    if (!m || !m.alive || !lg || !pk) { return; }
    var bc = (pk.def.lock && pk.def.lock.blueChain) || { rootSec: 2, vulnPct: 0.02, maxStacks: 9, sec: 10 };
    var root = bc.rootSec || 2;
    m.bindUntil = Math.max(m.bindUntil || 0, T + root);
    if (T + root > m.ccUntil) { m.ccUntil = T + root; m.ccLabel = CC_LABEL.SNARE || '속박'; }
    if ((m.blueUntil || 0) > T + EPS) { m.blueStacks = Math.min(bc.maxStacks || 9, (m.blueStacks || 0) + 1); }
    else { m.blueStacks = 1; }
    m.blueUntil = T + (bc.sec || 10);
    if (m.blueStacks > (lg.blueMax || 0)) { lg.blueMax = m.blueStacks; }
  }

  function dmgMulNow(snap) {
    var s = sim.sin, T = sim.t, m = 1;
    if (T < s.valourUntil) { m *= s.valourMul; }
    if (T < s.auraUntil) { m *= s.auraMul; }
    var selfDmg = selfSum('dmg', 'pct', T);
    if (selfDmg > 0) { m *= 1 + selfDmg / 100; }
    if (catWindow(T)) {
      var gcat = gaugeOf('cataclysm'), ov = gPack('cataclysm').def.overflow || {};
      if (gOn(gcat, ov.dmgGate || 'dmg')) { m *= 1 + (ov.dmg || 0.2); }
    }
    var cb = comboBonusNow(T);
    if (cb > 0) { m *= 1 + cb; }
    var eb = execBonusNow(T);
    if (eb > 0) { m *= 1 + eb; }
    m *= (snap && snap.aimMul) ? snap.aimMul : aimMulNow(T);
    return m;
  }
  function vulnMul(m) {
    var T = sim.t, pct = 0;
    if (m.vulnUntil && T < m.vulnUntil) { pct += (m.vulnPct || 0); }
    if (m.blueUntil && T < m.blueUntil && m.blueStacks > 0) { pct += 2 * m.blueStacks; }
    return pct > 0 ? 1 + pct / 100 : 1;
  }
  /* v867 — 적이 받는 치명타 피해 증가(120002129 · CriticalDamageDown -2000) → 치명타 배율 +20%p (10초) */
  function critMulOn(m) {
    var base = sim.set.critMult;
    if (m && m.critVulnUntil && sim.t < m.critVulnUntil - EPS) { base += (m.critVulnPct || 0) / 100; }
    return base;
  }

  /* =========================================================
     ⚙️ v825 — 자가 버프(태세 표식 · 조건부 자가버프 · 신식 개방 hx)
     ========================================================= */
  function selfPush(o, T) {
    if (!sim || !sim.self) { return; }
    var fx = sim.self.fx, i;
    if (o.k === 'shield') {
      /* 보호막 버프(120009101·120009111·112008001/3)는 Replace — 같은 시각에 더 큰 값을 남깁니다 */
      for (i = fx.length - 1; i >= 0; i--) { if (fx[i].k === 'shield' && fx[i].until <= T + EPS) { fx.splice(i, 1); } }
      fx.push({ k: 'shield', amt: o.amt || 0, until: T + (o.sec || 10), name: o.name || '보호막', procKey: 'shield' });
    } else if (o.k === 'immortal') {
      for (i = fx.length - 1; i >= 0; i--) { if (fx[i].k === 'immortal') { fx.splice(i, 1); } }
      fx.push({ k: 'immortal', until: T + (o.sec || 3), procKey: 'immortal' });
    } else {
      fx.push({ k: o.k, pct: o.pct || 0, flat: o.flat || 0, until: T + (o.sec || 0), name: o.name || '', mark: !!o.mark, hide: !!o.hide, procKey: o.procKey || o.k });
    }
    var pr = sim.stats.selfProc || (sim.stats.selfProc = {});
    var key = o.procKey || o.k; pr[key] = (pr[key] || 0) + 1;
  }
  function selfList(k, T) {
    if (!sim || !sim.self) { return []; }
    var out = [], fx = sim.self.fx;
    for (var i = 0; i < fx.length; i++) { if ((!k || fx[i].k === k) && fx[i].until > T + EPS) { out.push(fx[i]); } }
    return out;
  }
  function selfSum(k, field, T) {
    var list = selfList(k, T), s = 0;
    for (var i = 0; i < list.length; i++) { s += (list[i][field] || 0); }
    return s;
  }
  function selfHasMark(name, T) {
    var list = selfList('mark', T);
    for (var i = 0; i < list.length; i++) { if (list[i].name === name) { return true; } }
    return false;
  }
  function selfConsumeMark(name, T) {
    var fx = sim.self.fx;
    for (var i = 0; i < fx.length; i++) { if (fx[i].k === 'mark' && fx[i].name === name && fx[i].until > T + EPS) { fx.splice(i, 1); return true; } }
    return false;
  }
  function critPctNow(T) {
    var st = sim.set, add = selfSum('crit', 'flat', T);
    if (add <= 0) { return st.critPct; }
    try { if (C && C.huntCritPct) { return C.huntCritPct((st.critHit || 0) + add, st.mobCritRes); } } catch (e) {}
    return Math.min(80, st.critPct + add * 0.1);
  }
  function defUpPctNow(T) { return selfSum('def', 'pct', T); }
  /* 방어력 증가 버프가 도는 동안의 몹 1방 피해 — huntMobDmgAuto(몹 공격력, 방어력, 피해 감소%)에 방어력 ×(1+pct%) */
  function mobDmgNow(T) {
    var st = sim.set, dp = defUpPctNow(T == null ? sim.t : T);
    if (!(dp > 0) || !(st.myDef > 0) || !(st.mobAtk > 0) || !(st.mobDmg > 0)) { return st.mobDmg; }
    var nd = st.myDef * (1 + dp / 100);
    try { if (C && C.huntMobDmgAuto) { return C.huntMobDmgAuto(st.mobAtk, nd, st.dmgReducePct || 0, st.normalDmgReducePct || 0); } } catch (e) {}
    return Math.max(1, Math.floor(st.mobAtk * (st.mobAtk / (st.mobAtk + nd)) * (1 - (st.dmgReducePct || 0) / 100) * (1 - (st.normalDmgReducePct || 0) / 100) * 1.15));
  }
  function playerSpeedNow(T) { return sim.set.playerSpeed * (1 + selfSum('move', 'pct', T) / 100); }
  /* 정조준(1020080) 「상태이상 1종당 +15%」 — 1D dosul-data db.types [bleed,burn,shock,weaken] 와 같은 4종을 셉니다.
     2D 는 몹 도트(m.dot: bleed/burn/shock)와 표식(debNames: 출혈·화상·감전·약화)을 따로 기록하므로 둘 다 봅니다. */
  function statusTypesOn(m, T) {
    if (!m) { return 0; }
    var mask = 0, nm;
    if (m.dot && T < m.dot.until - EPS) {
      if (m.dot.key === 'bleed') { mask |= 1; } else if (m.dot.key === 'burn') { mask |= 2; } else if (m.dot.key === 'shock') { mask |= 4; } else if (m.dot.key === 'weaken') { mask |= 8; }
    }
    if (m.debNames) {
      for (nm in m.debNames) {
        if (!Object.prototype.hasOwnProperty.call(m.debNames, nm)) { continue; }
        if (m.debNames[nm] <= T + EPS) { continue; }
        if (nm === '출혈') { mask |= 1; } else if (nm === '화상') { mask |= 2; } else if (nm === '감전') { mask |= 4; } else if (nm === '약화') { mask |= 8; }
      }
    }
    var n = 0; while (mask) { n += mask & 1; mask >>>= 1; }
    return n;
  }
  /* 시전 시점에 조건을 판정해 그 시전이 적용할 자가버프 목록을 만듭니다(자가버프는 적중 시점에 적용). */
  function buildSelfSnap(e, T, snap) {
    if (!snap || !e) { return; }
    var st = sim.set, id = e.id, i, out = [];
    var strong = !!(snap.heartMul && snap.heartMul > 1);   /* 120001205 = 헌신 하트 3개 소모(신식 개방 강화) */
    /* v867 — 클라 원값 확정 자가버프(공간 결계 -10% · 방패 내려찍기 -15% · 강인한 의지 등) */
    var sf = SELF_FX[id];
    if (sf) {
      for (i = 0; i < sf.length; i++) {
        var sx = sf[i];
        if (sx.k === 'shield') { out.push({ k: 'shield', amt: (st.myAtk || 0) * (sx.pct / 100), sec: sx.sec, procKey: 'cf_shield' }); }
        else { out.push({ k: sx.k, pct: sx.pct, sec: sx.sec, procKey: 'cf_' + sx.k }); }
      }
    }
    var cs = COND_SELF[id];
    if (cs) {
      for (i = 0; i < cs.length; i++) {
        var c = cs[i];
        if (c.mark) {
          if (!selfHasMark(c.mark, T)) { continue; }
          selfConsumeMark(c.mark, T);
        }
        if (c.six && !e.six) { continue; }
        if (c.step) {
          var stp = e.transStep || 0;
          var pctD = stp >= 10 ? 39.0 : stp >= 8 ? 37.2 : stp >= 6 ? 35.4 : stp >= 4 ? 33.6 : stp >= 2 ? 31.8 : 30.0;
          out.push({ k: 'def', pct: pctD, sec: c.sec, procKey: 'def' });
          continue;
        }
        if (c.k === 'shield') { out.push({ k: 'shield', amt: (st.myAtk || 0) * (c.pct / 100), sec: c.sec, procKey: 'shield' }); }
        else if (c.k === 'heal') { out.push({ k: 'heal', pct: c.pct, procKey: 'condHeal' }); }
        else { out.push({ k: c.k, pct: c.pct || 0, flat: c.flat || 0, sec: c.sec || 0, hide: !!c.hide, procKey: c.k }); }
      }
    }
    var hx = HX_SACR[id];
    if (hx) {
      var sacSin = !!(sim.activeSin && sim.activeSin.sacrifice);
      if (id === 1120080) {
        /* 가호의 등불 [신식 개방 활성화] 보호막 20% / [강화] 40% + 받는 피해 -10% (5초) */
        if (sacSin) {
          out.push({ k: 'shield', amt: (st.myAtk || 0) * ((strong ? hx.shieldPctStrong : hx.shieldPct) / 100), sec: hx.sec, procKey: 'hx_shield' });
          if (strong) { out.push({ k: 'taken', pct: hx.takenStrong, sec: hx.sec, procKey: 'hx_taken' }); }
        }
      } else if (id === 1120040 || id === 1120070) {
        /* 불굴·개전의 가호 [신식 개방 강화] 공격력 +10% */
        if (strong) { out.push({ k: 'dmg', pct: hx.atkPct, sec: hx.sec, name: '공격력 +10%', procKey: 'hx_atk' }); }
      } else if (id === 1120060) {
        /* 용맹의 기운 [신식 개방 강화] 112005103 DamageUp 1000 → 10% × (1 + f5[강화Lv]) (10초)
           v870 — 인게임 실측 49강 13.2% (10% × 1.325773 = 13.2577%) */
        if (strong) {
          var hxPct = (hx.dmgPct || 10) * (1 + valourF5At(e.enhLv));
          out.push({ k: 'dmg', pct: hxPct, sec: hx.sec, name: '적에게 주는 피해 +' + buffPct1(hxPct) + '%', procKey: 'hx_dmg' });
        }
      } else if (id === 1120055) {
        /* 조화의 파동 [활성화] 지속 +2초 · [강화] 이동 속도 +10% (4초) · 사거리 +50% */
        if (sacSin) { snap.seqMul = 1 + (hx.durAdd || 0) / 2; }  /* 지속 2초 → 4초: 같은 간격으로 타격·회복 횟수 2배 */
        if (strong) {
          out.push({ k: 'move', pct: hx.movePct, sec: hx.moveSec, procKey: 'hx_move' });
          snap.rangeMul = hx.rangeMul || 1;
        }
      }
    }
    if (id === 1120050) { out.push({ k: 'immortal', sec: strong ? 20 : 3, procKey: 'immortal' }); }
    snap.condFx = out;
  }
  /* 적중 시점(또는 무피해 도술 시전 시점)에 자가버프를 적용합니다 */
  function applyCastSelf(e, T, snap) {
    if (!sim || !e) { return; }
    var st = sim.set, i;
    var rs = e.rawSelf;
    if (rs) {
      for (i = 0; i < rs.length; i++) {
        var nm = rs[i][0], ms = rs[i][1] || 0;
        if (MARK_NAME[nm]) { selfPush({ k: 'mark', name: nm, sec: ms / 1000, mark: true, procKey: 'mark' }, T); }
      }
    }
    var list = snap && snap.condFx;
    if (list) {
      for (i = 0; i < list.length; i++) {
        var f = list[i];
        if (f.k === 'heal') {
          healPlayer((st.myAtk || 0) * (f.pct / 100));
          sim.stats.condHeals = (sim.stats.condHeals || 0) + 1;
        } else { selfPush(f, T); }
      }
    }
  }

  function healPlayer(amt) {
    var P = sim.player, st = sim.set;
    if (!(amt > 0)) { return 0; }
    if (!(st.maxHp > 0)) {
      /* v810 — 최대 체력을 비워도 회복 숫자는 보이도록 (버티기 계산은 생략 상태 그대로) */
      sim.stats.healed += amt; visHeal(amt); return amt;
    }
    var before = P.hp; P.hp = Math.min(st.maxHp, P.hp + amt);
    var got = P.hp - before; sim.stats.healed += got; visHeal(got); return got;
  }
  function hurtPlayer(amt) {
    var P = sim.player, st = sim.set;
    if (!(st.maxHp > 0)) { return; }
    /* v823 — 강인 강건 보호막(120001241 공격력의 200%)이 먼저 흡수 */
    var wg = gaugeOf('will');
    if (wg && wg.shield > 0 && amt > 0) {
      var absorb = Math.min(wg.shield, amt);
      wg.shield -= absorb; amt -= absorb; sim.stats.shieldAbsorbed = (sim.stats.shieldAbsorbed || 0) + absorb;
    }
    /* v825 — 조건부 자가버프 보호막(120009101·120009111·112008001/3)이 다음으로 흡수 */
    if (amt > 0) {
      var sl = selfList('shield', sim.t);
      for (var si = 0; si < sl.length && amt > 0; si++) {
        var sh = sl[si]; if (!(sh.amt > 0)) { continue; }
        var ab2 = Math.min(sh.amt, amt);
        sh.amt -= ab2; amt -= ab2; sim.stats.shieldAbsorbed = (sim.stats.shieldAbsorbed || 0) + ab2;
      }
    }
    /* 강인 — 피격 시 영력 +10 (재사용 대기 4초) */
    if (gPack('will') && wg && amt >= 0) {
      var wd = gPack('will').def;
      if (sim.t - wg.lastDmgGain >= (wd.onDamagedCd || 4) - EPS) {
        wg.lastDmgGain = sim.t;
        wg.v = Math.min(wd.max || 100, wg.v + (wd.onDamaged || 10));
        if (wg.v > wg.max) { wg.max = wg.v; }
      }
    }
    if (amt <= 0) { return; }
    /* v825 — 최후의 저항 불사(1120050): 지속 중 사망에 이르는 피해를 1회 막고 불사를 소모합니다 */
    if (st.maxHp > 0 && P.hp - amt <= 0) {
      var im = selfList('immortal', sim.t);
      if (im.length) {
        im[0].until = 0;
        sim.stats.immortalProcs = (sim.stats.immortalProcs || 0) + 1;
        sim.stats.dmgTaken += amt;
        P.hp = 1;
        sim.stats.hpMin = Math.min(sim.stats.hpMin, 1);
        sim.stats.hpMinPct = Math.min(sim.stats.hpMinPct == null ? 100 : sim.stats.hpMinPct, (1 / st.maxHp) * 100);
        visHurt(amt);
        return;
      }
    }
    sim.stats.dmgTaken += amt; P.hp = Math.max(0, P.hp - amt);
    visHurt(amt);
  }
  function mobAttack(m) {
    var st = sim.set;
    if (st.dodgePct > 0 && roll() * 100 < st.dodgePct) { sim.stats.mobDodges += 1; return; }
    sim.stats.mobHits += 1;
    hurtPlayer(mobDmgNow(sim.t) * takenMulNow());
  }
  function touchMob(m) {
    if (!m || !m.alive) { return; }
    if (!m.firstHit) {
      m.firstHit = true;
      if (sim.set.aggroMode === 'aggro') { m.aggro = true; }
      else {
        m.aggro = true;
        if (sim.set.counterMode !== 'avg') {
          if (sim.t >= m.ccUntil) { mobAttack(m); }
          m.attackAt = sim.t + sim.set.mobAtkInterval;
        }
      }
    }
  }

  /* ---------- 타격 대상 고르기 ---------- */
  function pickTargets(cx, cy, dx, dy, aoe, repeatCap, selfCenter) {
    var list = [];
    var i, m, d;
    if (!aoe) {
      var t = sim.targetId != null ? mobById(sim.targetId) : null;
      /* v870 — 단일 도술의 실제 타격 판정에는 자사 범위(autoRangeM) 제한을 두지 않습니다 */
      if (!t || !t.alive) { t = nearestAlive(cx, cy); }
      return t ? [t] : [];
    }
    if (aoe[0] === 'c') {
      /* v812 — 자기 중심 도술은 캐릭터(px,py) 반경, 그 외(GroundCenter·Target·GroundMove)는 지정 지점(cx,cy) 반경 */
      /* v870 — 광역 도술은 자사 범위(autoRangeM)와 무관하게 도술 자체의 반경·최대 인원 안이면 전부 타격 */
      var rx, ry, off = aoe[4] || 0;
      if (selfCenter) { rx = sim.player.x + (dx || 0) * off; ry = sim.player.y + (dy || 0) * off; }
      else { rx = cx + (dx || 0) * off; ry = cy + (dy || 0) * off; }
      for (i = 0; i < sim.mobs.length; i++) {
        m = sim.mobs[i]; if (!m.alive || !(m.hp > 0)) { continue; }
        d = Math.hypot(m.x - rx, m.y - ry);
        if (d <= aoe[1] + 0.35) { list.push({ m: m, d: d - (m.id === sim.targetId ? 0.001 : 0) }); }
      }
    } else {
      var ox = sim.player.x + dx * (aoe[4] || 0), oy = sim.player.y + dy * (aoe[4] || 0);
      var halfL = (aoe[3] || 0) / 2, halfW = (aoe[2] || 0) / 2;
      for (i = 0; i < sim.mobs.length; i++) {
        m = sim.mobs[i]; if (!m.alive || !(m.hp > 0)) { continue; }
        var rx2 = m.x - ox, ry2 = m.y - oy;
        var fwd = rx2 * dx + ry2 * dy, lat = -rx2 * dy + ry2 * dx;
        if (Math.abs(fwd) <= halfL + 0.35 && Math.abs(lat) <= halfW + 0.35) {
          d = Math.hypot(rx2, ry2);
          list.push({ m: m, d: d - (m.id === sim.targetId ? 0.001 : 0) });
        }
      }
    }
    list.sort(function (a, b) { return a.d - b.d; });
    var max = aoe[5] || 99; if (max <= 0) { max = 99; }
    if (repeatCap) { max = repeatCap; }
    var out = [];
    for (i = 0; i < list.length && out.length < max; i++) { out.push(list[i].m); }
    return out;
  }

  /* ---------- 피해 ---------- */
  function applyDamage(m, dmg, crit, rowKey, isDot) {
    if (!m || !m.alive) { return; }
    /* v825 — 「검은 그림자」(1010080 은신 6돌) 이동 속도 버프는 공격 시 해제 */
    if (sim && sim.self && sim.self.fx && sim.self.fx.length) {
      for (var hi = sim.self.fx.length - 1; hi >= 0; hi--) { if (sim.self.fx[hi].hide) { sim.self.fx.splice(hi, 1); } }
    }
    /* v814 — 이 몹 속성에 맞는 「○○속성 피해 증가」를 곱합니다 (게임: 그 속성 적에게 주는 피해 증가) */
    if (m.attr) {
      var attrP = Number((sim.set.attrPct || {})[m.attr]) || 0;
      if (attrP > 0) { dmg *= (1 + Math.min(1000, attrP) / 100); }
    }
    dmg = Math.max(1, Math.floor(dmg));
    if (sim.dmgLog) {
      sim.dmgLog.push({ t: Math.round(sim.t * 1000) / 1000, m: m.id, k: rowKey, d: dmg, c: crit ? 1 : 0, v: Math.round(vulnMul(m) * 1000) / 1000 });
      if (sim.dmgLog.length > 400) { sim.dmgLog.shift(); }
    }
    m.hp -= dmg;
    visDamage(m, dmg, crit, rowKey, isDot);
    var st = sim.stats, row = st.rows[rowKey];
    if (row) { row.hits += 1; if (crit) { row.crits += 1; } row.dmg += dmg; if (isDot) { row.dot += dmg; } }
    if (rowKey === 'basic') { st.autoDmg += dmg; if (crit) { st.autoCrits += 1; } }
    else if (rowKey === 'dot') { st.dotDmg += dmg; }
    else { st.skillDmg += dmg; }
    touchMob(m);
    if (m.hp <= 0) {
      m.alive = false; m.hp = 0;
      m.respawnAt = sim.t + sim.set.respawn;
      st.kills += 1; st.killTimes.push(sim.t); st.killLog.push({ t: sim.t, id: m.id });
      if (st.killLog.length > 3000) { st.killLog.shift(); }   /* v883 — 8시간 대비 메모리 상한 (검증 로그용) */
      if (row) { row.kills += 1; }
      if (rowKey === 'basic') { st.autoKills += 1; }
      else if (rowKey === 'dot') { st.dotKills += 1; }
      else { st.skillKills += 1; }
      if (sim.targetId === m.id) { sim.targetId = null; }
      /* v823 — 척살 신식: 요괴 처치 시 영력 +10 */
      gainExecution(10, sim.t, null);
    }
  }

  function applyDebuffs(e, m) {
    if (!m || !m.alive) { return; }
    var T = sim.t, i;
    if (e.cc) {
      for (i = 0; i < e.cc.length; i++) {
        var c = e.cc[i];
        if (CC_STOP[c[0]]) {
          if (T + c[2] / 1000 > m.ccUntil) { m.ccUntil = T + c[2] / 1000; m.ccLabel = c[1] || CC_LABEL[c[0]] || c[0]; }
        }
        /* v823 — 속박(SNARE) 지속을 m.bindUntil 에도 기록 (6돌 「속박 대상 +20%」 판정) */
        if (c[0] === 'SNARE') { m.bindUntil = Math.max(m.bindUntil || 0, T + c[2] / 1000); }
      }
    }
    if (e.deb) {
      for (i = 0; i < e.deb.length; i++) { m.debNames[e.deb[i][0]] = T + e.deb[i][1] / 1000; }
    }
    if (e.db) {
      var k = e.db[0], pct = e.db[1];
      if (DOT_KEYS[k]) {
        m.dot = { key: k, name: DB_KEY_NAME[k] || k, pct: pct, until: T + 10, nextAt: T + 1, every: 1 };
      } else if (k === 'vuln' || k === 'armor') {
        if (T + 10 > m.vulnUntil) { m.vulnUntil = T + 10; m.vulnPct = pct; }
      }
    }
    /* v867 — 클라 fbdatabuffaffect 원값 확정 대상 디버프 (스킬 그래프 Branch 조건 반영) */
    var tf = TARGET_FX[e.id];
    if (tf && (!tf.six || e.six)) {
      if (tf.vuln) {
        if (T + tf.sec > m.vulnUntil) { m.vulnUntil = T + tf.sec; m.vulnPct = Math.max(m.vulnPct || 0, tf.vuln); }
      }
      if (tf.critVuln) {
        m.critVulnUntil = Math.max(m.critVulnUntil || 0, T + tf.sec);
        m.critVulnPct = Math.max(m.critVulnPct || 0, tf.critVuln);
      }
    }
  }

  /* v810 — 여러 틱에 나뉘어 들어가는 도술(조화의 파동 등)의 틱 하나 연출 */
  function visSkillTick(e, isChain, targets, idx) {
    if (!VFX_ON || !sim) { return; }
    var now = visNow(), P = sim.player;
    var src = (isChain && e.ch) ? e.ch : e;
    var id = src.id || e.id;
    var fx = skillFxOf(id);
    var pal = skillPal(id), col = pal[0], col2 = pal[1];
    /* v874 — 공간 결계(1100051): 1타(onlyIdx 0)에서 결계 연출(보라 안개 · 금빛 원형 링 · 보라·흰색 삼지창)을
       r×M 원에 3.6초 띄우고, 매 틱 피격 대상 위에 흰/보라 별빛·번개 스파크를 그립니다. */
    /* v881 — 돌풍 강격(1040070) 6돌 후속타 틱(onlyIdx 4~9): 회오리 연출(spiral)은 burst 시점 visSkillHit 이 틱 구간 내내 유지하고,
       여기서는 그 틱에 새로 고른 대상 위에 피격 표시만 닄니다 (과한 신규 연출 없음 · 회전하는 칼날 틱 표시와 같은 모양). */
    if (id === HURRICANE.id) {
      var hR = (e.aoe && e.aoe[0] === 'c') ? e.aoe[1] : 3;
      for (var hti = 0; hti < targets.length; hti++) {
        var mth = targets[hti];
        vfxPush({ k: 'impact', x: mth.x, y: mth.y, lift: 0.62, r: 0.62, soft: true, t0: now, dur: 0.26, col: col, col2: col2 });
        vfxPush({ k: 'tick', x: mth.x, y: mth.y, lift: 0.62, seed: (idx || 0) + hti, t0: now, dur: 0.18, col: col, col2: col2 });
        fxBurst(now, mth.x, mth.y - 0.5, 'spark', col, 4);
      }
      if (targets.length) { vfxPush({ k: 'wardPulse', x: P.x, y: P.y, r: hR, thin: true, m: 1, t0: now, dur: 0.4, col: col, col2: col2 }); }
      return;
    }
    if (id === BARRIER.id) {
      var cB = e._barC || targets[0] || P;
      var bR = (e.aoe && e.aoe[0] === 'c') ? e.aoe[1] : 5;
      if (idx === 0) {
        vfxPush({ k: 'barrier', x: cB.x, y: cB.y, lift: 0, r: bR, id: BARRIER.id, m: 1, t0: now, dur: BARRIER.vis, col: col, col2: col2 });
      }
      for (var bti = 0; bti < targets.length; bti++) {
        var mtb = targets[bti];
        vfxPush({ k: 'barrierSpark', x: mtb.x, y: mtb.y, lift: 0.62, r: 0.80, idx: idx || 0, seed: (mtb.id || 0) * 7 + (idx || 0) * 3 + 1, t0: now, dur: 0.36, col: col, col2: col2 });
        fxBurst(now, mtb.x, mtb.y - 0.5, 'spark', '#efe0ff', 4 + (idx === 3 ? 3 : 0));
        fxBurst(now + 0.02, mtb.x, mtb.y - 0.5, 'spark', col2, 3);
      }
      return;
    }
    if (fx[0] === 'blades') {
      /* v812 — 회전하는 칼날: 몸 주위 r=3m를 도는 칼날이 범위 안 모든 적을 14타로 베어 냅니다 */
      vfxPush({ k: 'wardPulse', x: P.x, y: P.y, r: BLADES.r, thin: true, m: 1, t0: now, dur: 0.34, col: col, col2: col2 });
      for (var bti = 0; bti < targets.length; bti++) {
        var mt = targets[bti];
        vfxPush({ k: 'slash', x: mt.x, y: mt.y, lift: 0.62, ang: rnd(0, TAU), R: 0.82, wid: 5.4, n: 1, ghosty: true, t0: now, dur: 0.26, col: col, col2: col2 });
        vfxPush({ k: 'impact', x: mt.x, y: mt.y, lift: 0.62, r: 0.64, soft: true, t0: now, dur: 0.28, col: col, col2: col2 });
        vfxPush({ k: 'tick', x: mt.x, y: mt.y, lift: 0.62, seed: (idx || 0) + bti, t0: now, dur: 0.18, col: col, col2: col2 });
        fxBurst(now, mt.x, mt.y - 0.5, 'spark', col, 5);
        fxBurst(now + 0.02, mt.x, mt.y - 0.5, 'spark', col2, 4);
      }
      return;
    }
    var tg = targets[0];
    if (!tg) { return; }
    vfxPush({ k: 'impact', x: tg.x, y: tg.y, lift: 0.62, r: 0.64, soft: true, t0: now, dur: 0.28, col: col, col2: col2 });
    vfxPush({ k: 'wardPulse', x: P.x, y: P.y, r: 1.4, thin: true, t0: now, dur: 0.4, col: col, col2: col2 });
    vfxPush({ k: 'tick', x: tg.x, y: tg.y, lift: 0.62, seed: idx || 0, t0: now, dur: 0.18, col: col, col2: col2 });
    fxBurst(now, tg.x, tg.y - 0.5, fxBurstKind(id, fx[2], fx[0], fx[1]), col, 6);
    fxBurst(now + 0.02, tg.x, tg.y - 0.5, 'spark', col2, 4);
  }

  function procHit(e, isChain, ax, ay, dx, dy, onlyIdx, snap, chIdx, onlyMob, lastHit, idxLim, idxList) {
    /* v881 — idxLim: 이 시전의 타수 중 앞 idxLim 타(idx 0..idxLim-1)만 적용(돌풍 강격 6돌 1~4타 burst). onlyIdx 와 함께 쓰지 않습니다. */
    /* v886 — idxList: 오즈 타격 시점 표로 시각이 나뉜 다타 도술의 「그 시각에 터지는 타수 묶음」(예: 일필휘지 idx 0,1 @220ms).
       onlyIdx(단일 타수 틱)와 같은 틱형 처리(매 묶음 pickTargets 재선택 · 빈자리 충원)지만 묶음 안 여러 타를 한 번에 넣습니다. */
    var tickMode = (onlyIdx != null || idxList != null);
    var idxPrimary = (idxList != null) ? (idxList.indexOf(0) >= 0) : (onlyIdx === 0);
    var st = sim.set, T = sim.t, P = sim.player;
    var hg = isChain ? ((chIdx != null && e.ch && e.ch.hgList && e.ch.hgList[chIdx]) || (e.ch ? e.ch.hg : null)) : e.hg;
    if (!hg || !hg.length) { return; }
    /* v825 — 1120055 조화의 파동 [신식 개방 활성화] 지속 +2초: 타격 횟수를 같은 계수로 n배로 늘립니다(hg 를 이 시전만 확장) */
    if (!isChain && snap && snap.seqMul > 1) { hg = hg.map(function (h) { return [h[0], (h[1] | 0) * snap.seqMul]; }); }
    var src = isChain && e.ch ? e.ch : e;
    var srcId = src.id || e.id;
    var aoe = isChain && e.ch ? ((e.six && e.ch.a6) ? e.ch.a6 : e.ch.a) : e.aoe;
    var w = (!isChain && e.w) ? e.w : null;
    /* v812 — 자기 중심 도술(1030060·1040070·1080030~60·1120020~60·1130040~90·1100070 등)은 캐릭터(px,py) 반경 판정 */
    var selfC = isSelfCentered(srcId);
    /* v825 — 1120055 조화의 파동 [강화] 공격 사거리 +50%: 그 시전만 원형 반지름 ×1.5 */
    if (!isChain && aoe && aoe[0] === 'c' && snap && snap.rangeMul && snap.rangeMul !== 1) {
      aoe = aoe.slice(); aoe[1] = aoe[1] * snap.rangeMul;
    }
    /* v878 — 강압(120001007): 유지 중 강타 도술 10종(궁극기 제외)의 원형 반경·직사각 폭 +2m.
       판정(pickTargets)·피해 대상 수·적중 링(fxList)·연출(visSkillHit 의 area) 모두 이 aoe 를 그대로 씁니다. */
    if (!isChain && aoe && snap && snap.oppress && e.st === 'smash' && !e.isUlt) {
      aoe = aoe.slice();
      if (aoe[0] === 'c') { aoe[1] = (aoe[1] || 0) + OPPRESS.rangeAdd; }
      else if (aoe[0] === 'r') { aoe[2] = (aoe[2] || 0) + OPPRESS.rangeAdd; }
    }
    /* v874 — 공간 결계: 클라 타겟 수(aoe[5]=6)와 도감 표기 「범위 6인」대로 최대 6명.
       (repeatCap(aoe[6]=5)이 6을 5로 덮지 않게 공간 결계만 repeatCap 없이 고릅니다) */
    var tRepeat = (srcId === BARRIER.id) ? 0 : (aoe && aoe[6] ? aoe[6] : 0);
    var targets = pickTargets(ax, ay, dx, dy, aoe, tRepeat, selfC);
    /* v832 — 돌진 경로 위 적을 한 마리씩 때리는 예약(v832 hitOne)에서 온 호출은 그 몹만 계산합니다 */
    if (onlyMob) { targets = [onlyMob]; }
    /* v871 — 다회 틱(회전하는 칼날 등 seq, onlyIdx != null)은 매 틱 pickTargets 로 「지금 살아 있는 몹(m.hp > 0)」을
       반경 안에서 최대 aoe[5]마리까지 다시 고릅니다 (죽어 빈자리가 생기면 그 틱에 바로 다음 몹이 들어옴).
       단일 시전 안에서 연타가 한꺼번에 터지는 도술(onlyIdx == null)은 이 틱 목록을 쓰지 않으므로 기존처럼 그 시전의 대상 목록 유지. */
    if (tickMode) {
      if (!sim.tickLog) { sim.tickLog = []; }
      sim.tickLog.push({ t: Math.round(T * 1000) / 1000, k: 'seq', id: srcId, idx: onlyIdx != null ? onlyIdx : idxList[0], idxs: (idxList && idxList.length > 1) ? idxList.slice() : undefined, max: aoe ? (aoe[5] || 99) : 99, n: targets.length, ids: targets.map(function (x) { return x.id; }) });
      if (sim.tickLog.length > 800) { sim.tickLog.splice(0, sim.tickLog.length - 800); }
    }
    if (!targets.length) { return; }
    if (!isChain && w) { createZone(e, hg, ax, ay, dx, dy, targets, snap); return; }
    if (!tickMode && !onlyMob && hg && hg.length) {
      /* v871 — 한 번에 연타가 터지는 도술(단일 procHit · onlyIdx == null)은 이 시전에서 고른 대상 목록을 그대로 유지 (중간에 죽어도 재탐색·빈자리 재선택 없음) */
      var totHit = 0;
      for (var _gi = 0; _gi < hg.length; _gi++) { totHit += hg[_gi][1] | 0; }
      if (idxLim != null) { totHit = Math.min(totHit, idxLim); }
      if (totHit > 1) {
        if (!sim.tickLog) { sim.tickLog = []; }
        sim.tickLog.push({ t: Math.round(T * 1000) / 1000, k: 'burst', id: srcId, hits: totHit, lim: idxLim != null ? idxLim : undefined, n: targets.length, ids: targets.map(function (x) { return x.id; }) });
        if (sim.tickLog.length > 800) { sim.tickLog.splice(0, sim.tickLog.length - 800); }
      }
    }
    /* v811 — 이동 방식 보정 (클라 그래프 기준)
       · 1090030/1090031 쌍검 가르기: 타겟 방향으로 직사각형 길이(6m) 끝까지 관통 돌진(무대 밖 클램프)
       · 1090020 휩쓸어 베기: 대상에게 돌진해 도착한 자리에서 r=3m 회전 베기 (도착 위치로 이동)
       · 1090060 월식: 출발 자리를 기록하고 대상 위치로 순간이동 */
    var dashEnd = null, reloc = null;
    if (srcId === 1090030 || srcId === 1090031) {
      var dlen = (aoe && aoe[0] === 'r') ? ((aoe[4] || 0) + (aoe[3] || 6) / 2) : 6;
      dashEnd = clampArena(P.x + (dx || 0) * dlen, P.y + (dy || -1) * dlen); reloc = dashEnd;
    } else if (srcId === 1090020) {
      dashEnd = clampArena(ax, ay); reloc = dashEnd;
    } else if (srcId === 1090060) {
      sim.recordPos = { x: P.x, y: P.y };
      dashEnd = clampArena(ax, ay); reloc = dashEnd;
    }
    if (onlyMob) { visSkillTick(e, isChain, targets, 0); }
    else if (!tickMode) { visSkillHit(e, isChain, hg, aoe, targets, ax, ay, dx, dy, dashEnd); }
    else if (idxList && idxPrimary && srcId !== BARRIER.id) { visSkillHit(e, isChain, hg, aoe, targets, ax, ay, dx, dy, dashEnd); }
    else { visSkillTick(e, isChain, targets, onlyIdx != null ? onlyIdx : idxList[0]); }
    var rowKey = src.id || e.id;
    if (!sim.stats.rows[rowKey]) { sim.stats.rows[rowKey] = { id: rowKey, name: src.name || skillName(rowKey) || '연계', st: e.st, casts: 0, hits: 0, crits: 0, dmg: 0, kills: 0, dot: 0 }; }
    if (!isChain && (!tickMode || idxPrimary)) { sim.stats.rows[e.id].casts += 1; }
    /* v832 — 쌍검 가르기(1090030)·재돌진(1090031): 돌진 경로 위 적을 가까운 순서대로 한 마리씩 때리고,
       위치 이동은 마지막 타격이 끝난 뒤에 확정합니다. (준형님 지시 순서 = 돌진 → 관통 피해 → 이동) */
    if ((srcId === 1090030 || srcId === 1090031) && onlyIdx == null && !onlyMob && targets.length > 1) {
      var dashSpan = 0.16, tn = targets.length;
      for (var dq = 0; dq < tn; dq++) {
        sim.pending.push({ at: T + 0.02 + dashSpan * dq / Math.max(1, tn - 1), fn: 'hitOne', e: e, isChain: isChain,
          ax: ax, ay: ay, dx: dx, dy: dy, snap: snap, chIdx: chIdx, m: targets[dq], last: (dq === tn - 1) });
      }
      sim.pending.sort(function (a, b) { return a.at - b.at; });
      return;
    }
    var fall = 1;
    try { if (C && C.huntFalloffMul) { fall = C.huntFalloffMul(e.id, targets.length) || 1; } } catch (err) { fall = 1; }
    var dm = dmgMulNow(snap), mm = st.normalMult;
    /* v823 — 게이지·6돌 조건 배율(시전 스냅)과 「적을수록 증가」(실제 맞은 인원 비례) */
    var gMulCast = snap ? snap.gMul : 1;
    var condOv = snap ? snap.condOverflow : 1;
    var focMul = e.focusD ? (1 + (e.focusD / 100) * focusShape(e.id, targets.length)) : 1;
    var inst = 0;
    for (var ig = 0; ig < hg.length; ig++) { inst += hg[ig][1] | 0; }
    if (idxLim != null) { inst = Math.min(inst, idxLim); }
    if (idxList != null) { inst = idxList.length; }
    var kIdx = 0, didHit = false;
    for (var ti = 0; ti < targets.length; ti++) {
      var m = targets[ti];
      if (!m.alive) { continue; }
      /* v874 — 공간 결계는 매 틱 대상에게 디버프(받는 피해 +10% 5초 · 허상)를 새로 겁니다.
         1타 시점에 걸리므로 1타부터 ×1.10 이 반영되고, 뒤늦게 원 안으로 들어온 몹도 맞는 첫 타부터 취약해집니다. */
      if (!onlyIdx || srcId === BARRIER.id || (idxList && idxPrimary)) {
        applyDebuffs(isChain ? e.ch : e, m);
        /* v823 — 제압 강화 궁극기(자물쇠 1+): 푸른 사슬 (속박 2초 · 받는 피해 증가 중첩) */
        if (snap && snap.blueChain && e.isUlt && e.st === 'control') { applyBlueChain(m, T); }
      }
      var vm = vulnMul(m);
      var tm = gMulCast * condOv * condTargetMul(e, m, T);
      /* v825 — 정조준(1020080) 「상태이상 1종당 +15%」: 대상에 걸린 출혈·화상·감전·약화 종류 수만큼 증폭 (1D dosul-calc.js 와 동일) */
      if (e.id === 1020080 && e.db && e.db[0] === 'status' && e.db[1] > 0) {
        var stN = statusTypesOn(m, T);
        if (stN > 0) {
          tm *= 1 + (e.db[1] / 100) * stN;
          sim.stats.statusExtraCasts = (sim.stats.statusExtraCasts || 0) + 1;
          if (stN > (sim.stats.statusMax || 0)) { sim.stats.statusMax = stN; }
        }
      }
      /* v812 — 타수 인덱스(onlyIdx)는 대상마다 처음부터 셉니다(회전하는 칼날처럼 여러 대상을 매 틱 맞히는 도술) */
      kIdx = 0;
      /* v881 — onlyIdx 가 2번째 이후 hg 묶음(예: 돌풍 강격 6돌 [[44.7,3],[134.1,1],[17.88,6]] 의 idx 4~9)을 가리킬 때도 닿도록,
         바깥 hg 묶음 반복은 「그 타수를 실제로 넣었을 때(hitOnce)」 또는 대상이 죽었을 때만 멈춥니다. (종전에는 onlyIdx가 있으면
         첫 묶음(gi=0)만 보고 빠져나가 idx 4~9 후속타가 피해를 넣지 못했습니다) */
      var hitOnce = false;
      for (var gi = 0; gi < hg.length; gi++) {
        var coeff = hg[gi][0], cnt = hg[gi][1] | 0;
        for (var hi = 0; hi < cnt; hi++) {
          var curIdx = kIdx++;
          if (onlyIdx != null && curIdx !== onlyIdx) { continue; }
          if (idxList != null && idxList.indexOf(curIdx) < 0) { continue; }
          if (idxLim != null && curIdx >= idxLim) { continue; }
          if (!m.alive) { break; }
          var force = (src.id === 1010081 && T < sim.sin.forceCritUntil);
          var crit = force ? true : (roll() * 100 < critPctNow(T));
          var dmg = coeff * st.coeffUnit * e.mult * mm * dm * fall * vm * focMul * tm * (crit ? critMulOn(m) : 1);
          applyDamage(m, dmg, crit, rowKey, false);
          didHit = true; hitOnce = true;
          if (onlyIdx != null) { break; }
        }
        if (!m.alive || (onlyIdx != null && hitOnce)) { break; }
      }
    }
    /* v823 — 신식 게이지 적중 획득: 절명 형상(시전 첫 적중 1) · 연타 격노(적중마다 1) */
    if (didHit) {
      if (!isChain && !e.isUlt && snap && gPack('assassinate') && !snap.gotShape) { snap.gotShape = true; assassinateGain(T); }
      if (gPack('combo')) { comboGain(T, onlyIdx != null ? 1 : inst); }
    }
    if (!tickMode || (idxList && idxPrimary)) {
      var hcx = (selfC && aoe && aoe[0] === 'c') ? (P.x + (dx || 0) * (aoe[4] || 0)) : ax;
      var hcy = (selfC && aoe && aoe[0] === 'c') ? (P.y + (dy || 0) * (aoe[4] || 0)) : ay;
      sim.fxList.push({ k: 'hit', x: hcx, y: hcy, r: aoe ? (aoe[0] === 'c' ? aoe[1] : Math.max(aoe[2], aoe[3]) / 2) : 0.6, t: T, color: colorOf(e.st) });
      if (sim.fxList.length > 60) { sim.fxList.splice(0, sim.fxList.length - 60); }
    }
    if (reloc && !(onlyMob && !lastHit)) { P.x = reloc.x; P.y = reloc.y; }
  }

  function createZone(e, hg, ax, ay, dx, dy, targets, snap) {
    var w = e.w;
    var dur = Math.max(0.2, wardVisMs(e.id, w) / 1000);
    var totalHits = 0, sum = 0;
    for (var i = 0; i < hg.length; i++) { totalHits += hg[i][1]; sum += hg[i][0] * hg[i][1]; }
    if (totalHits <= 0) { return; }
    var perCoeff = sum / totalHits;
    var ticks = totalHits;
    var interval = dur / ticks;
    /* v886 — 오즈 표 장판 틱 간격(intervalMs)이 있으면 그 간격을 씁니다(없으면 종전 지속/타수 나눔). 첫 틱 시점은 미확인 → 기존 방식 유지 */
    if (e.wt && e.wt.length === 2 && e.wt[1] > 0) { interval = e.wt[1] / 1000; }
    sim.stats.rows[e.id].casts += 1;
    /* v971 — 지대(w)형도 대상 수 상한 적용: w[5](대상 상한)가 있으면 그 값, 없으면 종전대로 99.
       (1050070 황천의 부름 0돌 6명 · 6돌 15명 — 영상 패널 「대상 범위(6인)」→「(15인)」 · 도감 rangeB max 6 → range6 max 15) */
    var maxT = e.aoe && e.aoe[5] ? e.aoe[5] : (w[5] || 99);
    /* v812 — 자기 중심 장판(1120010~40 생명의 흐름·산들 바람·생명의 축복·불굴, 1070042 서리의 잔향)은 캐릭터 자리에 생성 */
    var zx = ax, zy = ay;
    if (isSelfCentered(e.id)) { zx = sim.player.x; zy = sim.player.y; }
    sim.zones.push({
      x: zx, y: zy, shape: w[0], r: w[1] || 0, w: w[2] || 0, l: w[3] || 0, max: maxT,
      start: sim.t, end: sim.t + dur, nextAt: sim.t + (e.zt > 0 ? Math.min(dur - 0.05, e.zt) : Math.min(interval, 0.25)), interval: interval, left: ticks,
      coeff: perCoeff, e: e, color: colorOf(e.st), dx: dx, dy: dy, snap: snap || null
    });
    visZoneCast(sim.zones[sim.zones.length - 1]);
  }
  function tickZone(z) {
    var e = z.e, st = sim.set, T = sim.t;
    /* v871 — 지속 장판은 매 틱마다 범위 안의 「지금 살아 있는 몹(m.hp > 0)」을 새로 모아 가까운 순서로 최대 z.max 마리까지 채웁니다.
       (첫 틱 대상 목록을 고정해 두고 죽은 몹을 건너뛰는 구조가 아님 → 죽어 빈자리가 생기면 그 틱에 바로 다음 몹이 들어와 맞습니다) */
    var list = [];
    for (var i = 0; i < sim.mobs.length; i++) {
      var m = sim.mobs[i]; if (!m.alive || !(m.hp > 0)) { continue; }
      var d = Math.hypot(m.x - z.x, m.y - z.y);
      var inz = z.shape === 'c' ? (d <= z.r + 0.35) : (Math.abs(m.x - z.x) <= (z.w / 2) + 0.35 && Math.abs(m.y - z.y) <= (z.l / 2) + 0.35);
      if (inz) { list.push({ m: m, d: d - (m.id === sim.targetId ? 0.001 : 0) }); }
    }
    list.sort(function (a, b) { return a.d - b.d; });
    var maxN = z.max || 99;
    var n = Math.min(list.length, maxN);
    if (!sim.tickLog) { sim.tickLog = []; }
    sim.tickLog.push({ t: Math.round(T * 1000) / 1000, k: 'zone', id: e.id, max: maxN, n: n, ids: list.slice(0, n).map(function (x) { return x.m.id; }) });
    if (sim.tickLog.length > 800) { sim.tickLog.splice(0, sim.tickLog.length - 800); }
    if (!n) { return; }
    visZoneTick(z, n);
    var fall = 1;
    try { if (C && C.huntFalloffMul) { fall = C.huntFalloffMul(e.id, n) || 1; } } catch (err) { fall = 1; }
    var snap = z.snap || null;
    var dm = dmgMulNow(snap), mm = st.normalMult;
    var gMulCast = snap ? snap.gMul : 1;
    var condOv = snap ? snap.condOverflow : 1;
    var focMul = e.focusD ? (1 + (e.focusD / 100) * focusShape(e.id, n)) : 1;
    for (var k = 0; k < n; k++) {
      var m2 = list[k].m; if (!m2.alive) { continue; }
      if (z.left === 0 || z.left === 1) { applyDebuffs(e, m2); }
      if (!m2.alive) { continue; }
      var crit = roll() * 100 < critPctNow(T);
      var dmg = z.coeff * st.coeffUnit * e.mult * mm * dm * fall * vulnMul(m2) * focMul * gMulCast * condOv * condTargetMul(e, m2, T) * (crit ? critMulOn(m2) : 1);
      applyDamage(m2, dmg, crit, e.id, false);
    }
    /* v823 — 연타 격노: 장판 틱도 적중 1회로 셈 */
    if (gPack('combo')) { comboGain(T, 1); }
  }

  /* ---------- 시전 ---------- */
  /* =========================================================
     ⚙️ v823 — 신식 게이지 12계열: 시전 시작/끝 처리
     ========================================================= */
  function assassinateGain(T) {
    var g = gaugeOf('assassinate'), pk = gPack('assassinate');
    if (!g || !pk) { return; }
    g.v = Math.min(pk.def.max || 5, g.v + (pk.def.perCast || 1));
    if (g.v > g.max) { g.max = g.v; }
  }
  function comboGain(T, n) {
    var g = gaugeOf('combo'), pk = gPack('combo');
    if (!g || !pk || !(n > 0)) { return; }
    g.v = Math.min(pk.def.max || 50, g.v + n);
    g.lastHitT = T;
    if (g.v > g.max) { g.max = g.v; }
  }
  function gainExecution(amount, T, srcEntry) {
    var g = gaugeOf('execution'), pk = gPack('execution');
    if (!g || !pk || !(amount > 0)) { return; }
    var d = pk.def, stt = d.stacks || {};
    g.v = Math.min(d.max || 100, g.v + amount);
    if (g.v > g.max) { g.max = g.v; }
    if (g.v < (d.max || 100) - EPS) { return; }
    if (!gOn(g, stt.gate || 'cd')) { return; }
    /* 척결 발동 — 중첩 획득 + 중첩을 얻는 순간 남은 쿨 감소(도술 -20% · 궁극기 -10%) */
    g.v = 0;
    g.stacks.push(T);
    var sec = stt.sec || 30;
    g.stacks = g.stacks.filter(function (tt) { return T - tt <= sec + EPS; });
    if (g.stacks.length > g.maxStacks) { g.maxStacks = g.stacks.length; }
    g.trig = (g.trig || 0) + 1;
    for (var i = 0; i < sim.entries.length; i++) {
      var e2 = sim.entries[i];
      if (e2 === srcEntry || e2 === sim.castEntry) { continue; }
      if (e2.readyAt > T + EPS) {
        var cut = e2.isUlt ? (stt.ultCdCut || 0.1) : (stt.cdCut || 0.2);
        e2.readyAt = T + (e2.readyAt - T) * (1 - cut);
      }
    }
  }
  function fireOverflow(at) {
    var cg = gaugeOf('cataclysm'), pk = gPack('cataclysm');
    if (!cg || !pk) { return; }
    var ov = pk.def.overflow || {};
    cg.v = 0; cg.active = true; cg.until = at + (ov.sec || 30);
    cg.trig = (cg.trig || 0) + 1;
    if (gOn(cg, ov.resetGate || 'overflow')) {
      for (var i = 0; i < sim.entries.length; i++) {
        var e = sim.entries[i];
        if (!e.isUlt) { e.readyAt = Math.min(e.readyAt, at); }
      }
      cg.resets = (cg.resets || 0) + 1;
    }
  }

  /* 시전 시작 시점 — 소모(화살촉·형상·눈물·하트·자물쇠·강압)와 이번 시전의 게이지 배율 스냅샷 */
  function gaugeCastStart(e, T) {
    var snap = { gMul: 1, condOverflow: 1, aimMul: 1, halfCd: false, cdFlat: 0, blueChain: false, heartMul: 1, smashOppress: false, oppress: false };
    var gs = sim.gs, pack = sim.gaugePack || {};
    if (!gs) { return snap; }
    var st = e.st, isUlt = e.isUlt;
    /* 6돌 when:overflow — 요기범람 30초 창 안에서 시작한 시전에만 +50% (1D condOn(now)) */
    if (e.conds && e.conds.length) {
      var cg0 = gs.cataclysm, cp0 = pack.cataclysm;
      if (cp0 && catEnabled() && T < cg0.until - EPS) {
        for (var ci = 0; ci < e.conds.length; ci++) {
          if (e.conds[ci].when === 'overflow') { snap.condOverflow *= 1 + (e.conds[ci].d || 0) / 100; }
        }
      }
    }
    /* 저격 — 1초마다 영력 25(최대 300) → 100마다 화살촉 1개(최대 3). 소모 시 연속 조준 중첩 */
    if (pack.snipe) {
      var sg = gs.snipe, sd = pack.snipe.def;
      var eNow = snipeEnergy(T);
      if (eNow > sg.maxE) { sg.maxE = eNow; }
      if (isUlt && st === 'snipe') {
        sg.ultCasts = (sg.ultCasts || 0) + 1;
        var arrows = Math.min(sd.arrowMax || 3, Math.floor(eNow / (sd.arrowPer || 100) + EPS));
        if (arrows > 0) {
          sg.e = Math.max(0, eNow - arrows * (sd.arrowPer || 100)); sg.eT = T;
          if (gOn(sg, sd.ultGate || 'ultdmg')) { snap.gMul *= 1 + (sd.ultPerArrow || 0.25) * arrows; }
          snipeGainAim(T, arrows);
          sg.ultArrows += arrows;
        }
      } else if (!isUlt && st === 'snipe') {
        if (eNow >= (sd.arrowPer || 100) - EPS) {
          sg.e = Math.max(0, eNow - (sd.arrowPer || 100)); sg.eT = T;
          sg.shots = (sg.shots || 0) + 1;
          if (gOn(sg, sd.castGate || 'quiver')) { snap.gMul *= 1 + (sd.castDmg || 0.45); }
          snipeGainAim(T, 1);
        } else { sg.noArrow = (sg.noArrow || 0) + 1; }
      }
      snap.aimMul = aimMulNow(T);
    }
    /* 절명 — 궁극기가 형상을 모두 소모, 소모한 형상 수 3/4/5 → 궁극기 +55/75/125% */
    if (pack.assassinate && isUlt && st === 'assassinate') {
      var ag = gs.assassinate, ad = pack.assassinate.def;
      var have = Math.min(ad.max || 5, Math.floor(ag.v + EPS));
      if (have > ag.max) { ag.max = have; }
      if (gOn(ag, ad.ultGate || 'ultdmg')) {
        var best = 0;
        (ad.ultTiers || []).forEach(function (t) { if (have >= t.at) { best = Math.max(best, t.dmg); } });
        if (best > 0) { snap.gMul *= 1 + best; ag.ultBuffed = (ag.ultBuffed || 0) + 1; }
      }
      ag.v = 0;
    }
    /* 강타 — 영력 단계(33·66·100) → 피해 +3/7/10% · 영력 100에서 천벌은 강압(15초) */
    if (pack.smash) {
      var mg = gs.smash, md = pack.smash.def;
      if (gOn(mg, md.gate || 'dmg')) {
        var mti = smashTier(mg.v);
        if (mti > 0 && md.tiers[mti - 1].dmg) { snap.gMul *= 1 + md.tiers[mti - 1].dmg; }
      }
      /* v878 — 강압 발동: 15초 유지 · 유지 중 영력 소모 없음(NoConsumeMechanicGauge → 100 유지)
         · 종료 시 영력 0(MechanicGaugeClearOnRemove · stepSim 에서 처리) */
      if (isUlt && md.ultReset && md.ultReset.on === 'ult' && gOn(mg, md.ultReset.gate || 'reset') && mg.v >= (md.max || 100) - EPS) {
        snap.smashOppress = true;
        mg.oppressUntil = T + OPPRESS.sec; mg.oppressStarts = (mg.oppressStarts || 0) + 1;
      }
      /* 유지 중 강타 도술(궁극기 제외) 10종 — 원형 반경·직사각 폭 +2m */
      if (!isUlt && st === 'smash' && mg.oppressUntil > T + EPS) { snap.oppress = true; }
    }
    /* 주술 — 구슬 단계의 궁극기 피해 +30/60/90% (다른 도술 쿨 감소는 시전 끝) */
    if (pack.hex && isUlt && st === 'hex') {
      var xg = gs.hex, xd = pack.hex.def, xti = hexTier(T);
      if (xti > 0 && gOn(xg, xd.tierUltGate || 'ultdmg') && xd.tiers[xti - 1].ultDmg) { snap.gMul *= 1 + xd.tiers[xti - 1].ultDmg; }
    }
    /* 기동 — 연쇄 10초 동안 궁극기 피해 +50% */
    if (pack.dash && isUlt && st === 'dash') {
      var dg = gs.dash, dd = pack.dash.def;
      if (dd.ultBuff && gOn(dg, dd.ultBuff.gate || 'ultdmg') && T < dg.until - EPS) { snap.gMul *= 1 + (dd.ultBuff.pct || 0.5); }
    }
    /* 기만 — 눈물 2개일 때 궁극기 제외 도술 시전 시 전부 소모 → 그 시전 쿨 -50% (3회마다) */
    if (pack.trickery && !isUlt) {
      var tg = gs.trickery, td = pack.trickery.def;
      if (gOn(tg, (td.tear && td.tear.gate) || 'tear')) {
        if (tg.v >= (td.max || 2) - EPS) { tg.v = 0; snap.halfCd = true; tg.trig = (tg.trig || 0) + 1; }
        else { tg.v = Math.min(td.max || 2, tg.v + 1); }
      }
    }
    /* 헌신 — 하트 3개일 때 헌신 도술 시전 시 전부 소모 → 그 시전의 헌신 이로운 효과 +30% (120001205 1초)
       v825 — 궁극기 개전의 가호(1120070)도 헌신 도술이라 같은 강화 조건(HasBuff 120001205)을 씁니다 */
    if (pack.sacrifice) {
      var vg = gs.sacrifice, vd = pack.sacrifice.def, vh = vd.heart || {};
      if (st === 'sacrifice' && gOn(vg, vh.gate || 'heart')) {
        if (vg.v >= (vd.max || 3) - EPS) { vg.v = 0; vg.buffUntil = T + (vh.sec || 1.0); vg.trig = (vg.trig || 0) + 1; snap.heartMul = 1 + (vh.buffPct || 0.3); }
        else if (T < vg.buffUntil - EPS) { snap.heartMul = 1 + (vh.buffPct || 0.3); }
      }
    }
    /* 강인 — 영력 100일 때 강인 도술 시전 시 강건 10초 (받는 피해 -25% · 공격력 200% 보호막 120001240/120001241) */
    if (pack.will && st === 'will') {
      var wgc = gs.will, wdc = pack.will.def.guard || {};
      if (gOn(wgc, wdc.gate || 'shield') && wgc.v >= (pack.will.def.max || 100) - EPS) {
        wgc.v = 0; wgc.until = T + (wdc.sec || 10);
        wgc.shield = Math.max(wgc.shield || 0, (wdc.shieldPct || 2.0) * (sim.set.myAtk || 0));
        wgc.trig = (wgc.trig || 0) + 1;
      }
    }
    /* 제압 — 자물쇠 수만큼 도술 피해 +2/4/6%(dmg 토글) · 강화 궁극기(자물쇠 1+)는 1개 소모 + 궁극기 쿨 -3/6/9초 + 푸른 사슬 */
    if (pack.control) {
      var lg = gs.control, ld = pack.control.def, lk = Math.min(ld.max || 3, Math.floor(lg.v + EPS));
      if (gOn(lg, (ld.lock && ld.lock.gateDmg) || 'dmg')) { snap.gMul *= 1 + ((ld.lock && ld.lock.dmgPer) || 0.02) * lk; }
      if (isUlt && st === 'control' && lk > 0) {
        if (gOn(lg, (ld.lock && ld.lock.gateUltCd) || 'lock')) {
          snap.cdFlat = (snap.cdFlat || 0) + ((ld.lock && ld.lock.ultCdPer) || 3) * lk;
          snap.blueChain = true;
        }
        lg.v = Math.max(0, lk - 1); lg.trig = (lg.trig || 0) + 1;
      }
    }
    return snap;
  }

  /* 시전 끝 시점 — 영력 획득과 최대치 발동(쿨 초기화·척결·구슬 쿨감·요기범람·연쇄·자물쇠) */
  function gaugeCastEnd(e, snap, T) {
    var gs = sim.gs, pack = sim.gaugePack || {};
    if (!gs) { return; }
    /* 강타 — 강압: 궁극기를 제외한 도술의 남은 쿨 초기화 (영력 100에서 천벌) */
    if (snap && snap.smashOppress) {
      for (var i = 0; i < sim.entries.length; i++) { var x = sim.entries[i]; if (!x.isUlt) { x.readyAt = Math.min(x.readyAt, T); } }
      if (gs.smash) { gs.smash.trig = (gs.smash.trig || 0) + 1; }
    }
    if (e.isUlt) { return; }
    var st = e.st;
    /* 절명 — 형상이 최대(5)일 때 도술마다 궁극기 남은 쿨 -6초 */
    if (pack.assassinate) {
      var ag = gs.assassinate, ad = pack.assassinate.def;
      if (ad.ultCdCut && gOn(ag, ad.ultCdCut.gate || 'ultcd') && ag.v >= (ad.max || 5) - EPS) {
        var ue = sim.ultEntry;
        if (ue && ue.readyAt > T + EPS) { ue.readyAt = Math.max(T, ue.readyAt - (ad.ultCdCut.sec || 6)); ag.cuts = (ag.cuts || 0) + 1; }
      }
    }
    /* 강타 — 강타 도술 +20 · 다른 계열 +10 */
    if (pack.smash) {
      var mg = gs.smash, md = pack.smash.def;
      mg.v = Math.min(md.max || 100, mg.v + (st === 'smash' ? (md.perCast || 20) : 10));
      if (mg.v > mg.max) { mg.max = mg.v; }
    }
    /* 척살 — 시전 +3 (처치 +10 은 applyDamage 에서) */
    if (pack.execution) { gainExecution(3, T, e); }
    /* 주술 — 초당 -4 감쇠 뒤 +8, 구슬 단계만큼 다른 도술 남은 쿨 -0.1/-0.2/-0.3초 */
    if (pack.hex) {
      var xg = gs.hex, xd = pack.hex.def;
      xg.v = Math.min(xd.max || 100, hexVal(T) + (xd.perCast || 8)); xg.t = T;
      var xti = hexTier(T);
      if (xti > xg.maxTier) { xg.maxTier = xti; }
      if (xti > 0 && gOn(xg, xd.gate || 'orb') && xd.tiers[xti - 1].flatCd) {
        var fc = xd.tiers[xti - 1].flatCd;
        for (var j = 0; j < sim.entries.length; j++) {
          var e2 = sim.entries[j]; if (e2 === e) { continue; }
          if (e2.readyAt > T + EPS) { e2.readyAt = Math.max(T, e2.readyAt - fc); }
        }
        xg.cuts = (xg.cuts || 0) + 1;
      }
    }
    /* 파멸 — 시전 +15. 200이 되면 요기범람 30초(지속 중에는 200 상한에서 대기, 끝나는 순간 200이면 재발동) */
    if (pack.cataclysm && catEnabled()) {
      var cg = gs.cataclysm, cd = pack.cataclysm.def;
      cg.v = Math.min(cd.max || 200, cg.v + (cd.perCast || 15));
      if (cg.v > cg.max) { cg.max = cg.v; }
      if (!(T < cg.until - EPS) && cg.v >= (cd.max || 200) - EPS) { fireOverflow(T); }
    }
    /* 강인 — 시전 +5 */
    if (pack.will) {
      var wg = gs.will, wd = pack.will.def;
      wg.v = Math.min(wd.max || 100, wg.v + (wd.perCast || 5));
      if (wg.v > wg.max) { wg.max = wg.v; }
    }
    /* 기동 — 기동 도술 +15 · 다른 계열 +10. 200이면 궁극기 쿨 초기화 + 연쇄 10초 */
    if (pack.dash) {
      var dg = gs.dash, dd = pack.dash.def;
      dg.v = Math.min(dd.max || 200, dg.v + (st === 'dash' ? (dd.perCast || 15) : 10));
      if (dg.v > dg.max) { dg.max = dg.v; }
      if (dd.ultReset && dd.ultReset.on === 'max' && gOn(dg, dd.ultReset.gate || 'chain') && dg.v >= (dd.max || 200) - EPS) {
        if (sim.ultEntry) { sim.ultEntry.readyAt = Math.min(sim.ultEntry.readyAt, T); }
        dg.v = 0; dg.trig = (dg.trig || 0) + 1;
        if (dd.ultBuff) { dg.until = T + (dd.ultBuff.sec || 10); }
      }
    }
    /* 헌신 — 시전마다 하트 +1 */
    if (pack.sacrifice) {
      var vg = gs.sacrifice, vd2 = pack.sacrifice.def;
      if (vg.v < (vd2.max || 3)) { vg.v = Math.min(vd2.max || 3, vg.v + (vd2.perCast || 1)); }
      if (vg.v > vg.max) { vg.max = vg.v; }
    }
    /* 제압 — 시전마다 자물쇠 +1 */
    if (pack.control) {
      var lg = gs.control, ld2 = pack.control.def;
      if (lg.v < (ld2.max || 3)) { lg.v = Math.min(ld2.max || 3, lg.v + (ld2.perCast || 1)); }
      if (lg.v > lg.max) { lg.max = lg.v; }
    }
  }

  function startCast(e, tgt, isHeal) {
    var T = sim.t, st = sim.set, P = sim.player;
    var ct = Math.max(0.0001, e.ct || 0);
    sim.castLabel = e.name; sim.castStart = T; sim.castEntry = e;
    if (isHeal) {
      var snapH = gaugeCastStart(e, T);
      e.readyAt = T + e.cd;
      sim.castingUntil = T + ct;
      sim.pending.push({ at: T + ct, fn: 'heal', e: e, snap: snapH });
      /* v825 — 게이지 획득(gaugeEnd)은 시전 종료 tick 그대로(안정 정렬로 heal 뒤) — 다음 도술이 같은 tick 에 시작해도 하트·영력이 이미 반영되게 */
      sim.pending.push({ at: T + ct, fn: 'gaugeEnd', e: e, snap: snapH });
      sim.pending.sort(function (a, b) { return a.at - b.at; });
      visCastStart(e, null, true);
      return;
    }
    var snap = gaugeCastStart(e, T);
    /* v825 — 조건부 자가버프(태세 표식 소모·초월 단계·하트 3개 강화)·신식 개방 hx 판정 */
    buildSelfSnap(e, T, snap);
    /* v823 — 신식 게이지의 쿨 변화: 기만 눈물 2개(이번 시전 쿨 50%) · 제압 강화 궁극기(쿨 -3/6/9초) */
    var cd = e.cd * (snap.halfCd ? 0.5 : 1);
    if (snap.cdFlat) { cd = Math.max(0.5, cd - snap.cdFlat); }
    e.readyAt = T + cd;
    var ax = tgt ? tgt.x : P.x, ay = tgt ? tgt.y : P.y;
    var ddx = ax - P.x, ddy = ay - P.y, dl = Math.hypot(ddx, ddy) || 1;
    var dx = ddx / dl, dy = ddy / dl;
    sim.castingUntil = T + ct;
    var chainUses = (e.ch && e.chainOn) ? Math.max(1, e.ch.uses || 1) : 0;
    /* v825 — 연계 도술 자체 쿨(chain.cool) · 연계 가능 시간(chain.window): 1D dosul-calc.js chainPlan 과 동일
       · 연계 쿨이 아직 안 돌았으면 윈도 안에서만 기다렸다 쓰고(chainWait), 윈도를 넘기면 이번엔 연계 없이 1단계만
       · 연계를 쓰면 그 순간(cs0 = 시전 시작 + ct)부터 chain.cool 을 다시 돌립니다 */
    var chDelay = 0;
    if (chainUses) {
      var cw = Number(e.ch.window) || 0, ccool = Number(e.ch.cool) || 0;
      var cs0 = T + ct, cr = e.chainReadyAt || 0;
      if (ccool > 0 && cr > cs0 + 1e-9) {
        if (cr <= cs0 + cw + 1e-9) { chDelay = cr - cs0; e.chainReadyAt = cr + ccool; sim.stats.chainWaits = (sim.stats.chainWaits || 0) + 1; }
        else { chainUses = 0; e.chainSkips = (e.chainSkips || 0) + 1; sim.stats.chainSkips = (sim.stats.chainSkips || 0) + 1; }
      } else if (ccool > 0) {
        e.chainReadyAt = cs0 + ccool;
      }
    }
    var chct = chainUses ? Math.max(0.0001, e.ch.ct || 0.1) : 0;
    var castEndT = T + ct;
    /* v886 — 공간 결계(1100051): 오즈 126종 타격 시점 표(원본 .graph) = 시전 시작 기준 0 / 800 / 1600 / 2400ms (BARRIER.gap 0.8초 · 62.89%×4).
       각 타격은 onlyIdx 로 처리되어 매 틱 pickTargets 로 「지금 살아 있는 몹」을 다시 고릅니다
       (죽은 몹 빈자리는 r=5m 원 안의 살아 있는 몹으로 충원 · 최대 6명). 후속 타격은 시전(ct)을 막지 않습니다.
       버프 2종은 매 타격 직전 피해보다 먼저 부여(오즈 표 확인 · procHit 안에서 매 틱 applyDebuffs).
       자가버프(self)는 기존과 같이 시전 완료(ct)에 적용 · 지속 5.0초 그대로. */
    if (e.id === BARRIER.id && e.hasHit) {
      var barN = 0;
      for (var bi = 0; bi < e.hg.length; bi++) { barN += e.hg[bi][1] | 0; }
      e._barC = { x: ax, y: ay };
      var barTm = (e.tm && e.tm.length === barN) ? e.tm : null;
      for (var bt = 0; bt < barN; bt++) {
        var barAt = barTm ? (barTm[bt] / 1000) : (bt * BARRIER.gap);
        sim.pending.push({ at: T + barAt, fn: 'hit', e: e, ax: ax, ay: ay, dx: dx, dy: dy, idx: bt, snap: snap });
      }
      sim.pending.push({ at: T + ct, fn: 'self', e: e, snap: snap });
      sim.pending.push({ at: castEndT, fn: 'gaugeEnd', e: e, snap: snap });
      sim.pending.sort(function (a, b) { return a.at - b.at; });
      visCastStart(e, { x: ax, y: ay }, false);
      return;
    }
    /* v886 — 돌풍 강격(1040070) 6돌 전용 분기(v881·v882 의 burst lim=4 + 후속타 onlyIdx 틱)는
       아래 공통 「시점 그룹(idxList)」 예약으로 옮겨졌습니다:
       data.tm6 = 500/680/860/1140/1340/1790/2240/2690/3140/3590ms · data.tm = 500/800/1100/1500ms.
       첫 그룹(idx 0 포함)은 visSkillHit(회오리 연출), 후속 그룹은 visSkillTick(피격 표시)이 맡고
       매 틱 pickTargets 로 빈자리를 충원합니다. */

    /* v810 — 2초 동안 0.5초(6돌 0.2초) 간격 틱 공격 + 1초마다 회복 (조화의 파동) */
    if (e.seq && e.hasHit) {
      var seqGap = (e.six && e.seq.gap6) ? e.seq.gap6 : e.seq.gap;
      /* v812 — seq.start 가 있으면(회전하는 칼날: 0.383초) 그 시각부터, 없으면 기존처럼 ct 뒤부터 */
      var seqStart = (e.seq.start != null) ? e.seq.start : ct;
      var seqN = 0, seqMul = Math.max(1, snap.seqMul || 1);
      for (var sqi = 0; sqi < e.hg.length; sqi++) { seqN += e.hg[sqi][1] | 0; }
      /* v825 — 1120055 조화의 파동 [신식 개방 활성화] 지속 시간 +2초: 같은 간격으로 타격 횟수 2배(4→8타 · 6돌 10→20타) */
      seqN = Math.round(seqN * seqMul);
      for (var sq = 0; sq < seqN; sq++) {
        sim.pending.push({ at: T + seqStart + sq * seqGap, fn: 'hit', e: e, ax: ax, ay: ay, dx: dx, dy: dy, idx: sq, snap: snap });
      }
      var seqLast = T + seqStart + Math.max(0, seqN - 1) * seqGap;
      if (e.hybrid && e.healPlan) {
        var hpl = e.healPlan, htk = Math.max(1, Math.round((hpl.ticks || 1) * seqMul)), hgp = hpl.tickSec || 1;
        sim.stats.healCasts += 1;
        for (var sqh = 0; sqh < htk; sqh++) { sim.pending.push({ at: T + ct + hgp * (sqh + 1), fn: 'hybridHeal', e: e, snap: snap }); }
        seqLast = Math.max(seqLast, T + ct + hgp * htk);
      }
      castEndT = seqLast;
      if (e.seq.loose) {
        /* v812 — 회전하는 칼날: 칼날이 몸 주위를 따라 돌며 14타를 넣는 동안에도 이동·다음 도술을 막지 않습니다 */
        sim.castingUntil = Math.max(sim.castingUntil, T + ct);
      } else {
        sim.castingUntil = Math.max(sim.castingUntil, seqLast);
        if (chainUses) {
          for (var cs1 = 0; cs1 < chainUses; cs1++) {
            sim.pending.push({ at: seqLast + chDelay + chct * (cs1 + 1), fn: 'chain', e: e, ax: ax, ay: ay, dx: dx, dy: dy, snap: snap, chIdx: cs1 });
          }
          castEndT = seqLast + chDelay + chct * chainUses;
          sim.castingUntil = Math.max(sim.castingUntil, castEndT);
        }
      }
      if (e.id === 1120060) { sim.pending.push({ at: T + ct, fn: 'valour', snap: snap }); }
      if (e.id === 1010081 && e.six) { sim.pending.push({ at: T + ct, fn: 'forceCrit' }); }
      /* v825 — 자가버프 적용은 타격 다음(같은 tick 안). v823 — 예약(쿨 초기화·게이지 획득)을 seq 조기 반환보다 먼저 */
      sim.pending.push({ at: T + ct + 1e-4, fn: 'self', e: e, snap: snap });
      sim.pending.push({ at: castEndT, fn: 'gaugeEnd', e: e, snap: snap });
      sim.pending.sort(function (a, b) { return a.at - b.at; });
      visCastStart(e, { x: ax, y: ay }, false);
      return;
    }
    /* v886 — 오즈 126종 타격 시점 표: data.tm(돌파0) / .tm6(돌파6) = 타수 idx 순서의 타격 시각(ms, 시전 시작 기준).
       · 시각이 모두 같으면 종전과 같은 단일 hit(burst) 를 그 시각에 한 번만 예약합니다(시각만 ct → 표 시각으로 교정).
       · 시각이 나뉜 도술은 같은 시각의 타수 묶음(idxList)마다 hit 를 하나씩 예약 → procHit 이 매 묶음마다 pickTargets 로
         「지금 살아 있는 몹」을 다시 골라 넣습니다(틱형 빈자리 충원 v871/v882 원칙 유지). 첫 묶음(idx 0 포함)은 visSkillHit.
       · 표가 없는 도술(이동 노드 뒤 미확인 등)은 종전처럼 시전 완료(ct) 순간 burst 로 떨어집니다. */
    var hTot886 = 0;
    for (var hgi886 = 0; hgi886 < e.hg.length; hgi886++) { hTot886 += e.hg[hgi886][1] | 0; }
    var tmArr886 = (e.six && e.tm6) ? e.tm6 : e.tm;
    if (!tmArr886 && e.six && e.tm) { tmArr886 = e.tm; }
    /* v886 — 장판(ward) 도술: 오즈 표의 장판 설치 시각 wt[0](ms)에 장판을 만들고(createZone), 틱 간격은 wt[1](ms)을 씁니다.
       첫 틱 시점(설치 즉시 vs 간격 뒤)은 오즈 표로 확정되지 않아(주의점 ①) 기존 방식(min(간격, 0.25초) 뒤)을 그대로 둡니다. */
    if (e.w && e.wt && e.wt.length === 2) {
      sim.pending.push({ at: T + e.wt[0] / 1000, fn: 'hit', e: e, ax: ax, ay: ay, dx: dx, dy: dy, snap: snap });
      sim.pending.push({ at: T + ct, fn: 'self', e: e, snap: snap });
    } else if (tmArr886 && hTot886 > 0 && tmArr886.length === hTot886) {
      var grps886 = [];
      for (var tmi886 = 0; tmi886 < tmArr886.length; tmi886++) {
        var tmv886 = tmArr886[tmi886];
        if (grps886.length && Math.abs(grps886[grps886.length - 1].t - tmv886) < 0.5) { grps886[grps886.length - 1].idx.push(tmi886); }
        else { grps886.push({ t: tmv886, idx: [tmi886] }); }
      }
      for (var ghi886 = 0; ghi886 < grps886.length; ghi886++) {
        var gh886 = grps886[ghi886];
        if (gh886.idx.length === hTot886) {
          sim.pending.push({ at: T + gh886.t / 1000, fn: 'hit', e: e, ax: ax, ay: ay, dx: dx, dy: dy, snap: snap });
        } else {
          sim.pending.push({ at: T + gh886.t / 1000, fn: 'hit', e: e, ax: ax, ay: ay, dx: dx, dy: dy, snap: snap, idxList: gh886.idx });
        }
      }
      sim.pending.push({ at: T + ct, fn: 'self', e: e, snap: snap });
    } else {
      sim.pending.push({ at: T + ct, fn: 'hit', e: e, ax: ax, ay: ay, dx: dx, dy: dy, snap: snap });
      /* 자가버프 적용은 타격( hit ) 뒤 같은 시각 — 안정 정렬이라 push 순서( hit → self )가 지켜집니다 */
      sim.pending.push({ at: T + ct, fn: 'self', e: e, snap: snap });
    }
    if (chainUses) {
      for (var cs2 = 0; cs2 < chainUses; cs2++) {
        sim.pending.push({ at: T + ct + chDelay + chct * (cs2 + 1), fn: 'chain', e: e, ax: ax, ay: ay, dx: dx, dy: dy, snap: snap, chIdx: cs2 });
      }
      castEndT = T + ct + chDelay + chct * chainUses;
      sim.castingUntil = castEndT;
    }
    if (e.id === 1120060) { sim.pending.push({ at: T + ct, fn: 'valour', snap: snap }); }
    if (e.id === 1010081 && e.six) { sim.pending.push({ at: T + ct, fn: 'forceCrit' }); }
    sim.pending.push({ at: castEndT, fn: 'gaugeEnd', e: e, snap: snap });
    sim.pending.sort(function (a, b) { return a.at - b.at; });
    visCastStart(e, { x: ax, y: ay }, false);
  }

  function procPending(ev) {
    var T = sim.t, st = sim.set, P = sim.player;
    if (ev.fn === 'hit') {
      if (ev.e.id === 1010080 || (!ev.e.hasHit && !ev.e.ch)) { /* 버프/무피해 */ }
      procHit(ev.e, false, ev.ax, ev.ay, ev.dx, ev.dy, ev.idx != null ? ev.idx : null, ev.snap || null, null, null, false, ev.lim != null ? ev.lim : null, ev.idxList || null);
    } else if (ev.fn === 'hitOne') {
      /* v832 — 돌진 경로 위 한 마리 타격(쌍검 가르기·재돌진). 마지막 타격에서 이동을 확정합니다. */
      procHit(ev.e, !!ev.isChain, ev.ax, ev.ay, ev.dx, ev.dy, null, ev.snap || null, ev.chIdx != null ? ev.chIdx : null, ev.m, !!ev.last);
    } else if (ev.fn === 'chain') {
      if (ev.e.id === 1090030 && ev.e.ch) {
        /* v811 — 쌍검 가르기 연계 '재돌진': 6m 관통 후 새 위치에서 대상을 다시 조죙해 되돌진 */
        var tgtC = (sim.targetId != null) ? mobById(sim.targetId) : null;
        if (!tgtC || !tgtC.alive) { tgtC = nearestAlive(ev.ax, ev.ay); }
        if (tgtC) {
          var cdx = tgtC.x - P.x, cdy = tgtC.y - P.y, cdl = Math.hypot(cdx, cdy) || 1;
          ev.ax = tgtC.x; ev.ay = tgtC.y; ev.dx = cdx / cdl; ev.dy = cdy / cdl;
        }
        procHit(ev.e, true, ev.ax, ev.ay, ev.dx, ev.dy, null, ev.snap || null, ev.chIdx != null ? ev.chIdx : null);
      } else if (ev.e.id === 1090060 && ev.e.ch && ev.e.ch.id === 1090061 && sim.recordPos) {
        /* v811 — 월식 연계 '귀환': 그림자 출발 자리(sim.recordPos)로 순간 복귀 + 그 자리에서 폭발 */
        var rp = sim.recordPos, oldP = { x: P.x, y: P.y };
        P.x = rp.x; P.y = rp.y;
        ev.ax = rp.x; ev.ay = rp.y; ev.dx = 0; ev.dy = 0;
        visP.returnFrom = oldP;
        var near = 0;
        for (var ci3 = 0; ci3 < sim.mobs.length; ci3++) {
          var mc = sim.mobs[ci3];
          if (mc.alive && Math.hypot(mc.x - rp.x, mc.y - rp.y) <= 2.5 + 0.35) { near++; }
        }
        if (near > 0) { procHit(ev.e, true, ev.ax, ev.ay, ev.dx, ev.dy, null, ev.snap || null, ev.chIdx != null ? ev.chIdx : null); }
        else { visReturnFx(rp, oldP); }
        sim.recordPos = null; visP.shadow = null;
      } else {
        procHit(ev.e, true, ev.ax, ev.ay, ev.dx, ev.dy, null, ev.snap || null, ev.chIdx != null ? ev.chIdx : null);
      }
    } else if (ev.fn === 'hybridHeal') {
      var hpx = ev.e.healPlan;
      var hhm = (ev.snap && ev.snap.heartMul) ? ev.snap.heartMul : 1;
      if (hpx && hpx.perTick > 0) { healPlayer(hpx.perTick * hhm); sim.stats.hybridHealTicks = (sim.stats.hybridHealTicks || 0) + 1; }
    } else if (ev.fn === 'heal') {
      var pl = ev.e.healPlan;
      if (!pl) { return; }
      var hm = (ev.snap && ev.snap.heartMul) ? ev.snap.heartMul : 1;
      var amt1 = pl.perTick * hm;
      sim.stats.healCasts += 1; sim.stats.rows[ev.e.id].casts += 1;
      if (pl.ticks > 1) {
        for (var i = 0; i < pl.ticks; i++) { sim.hots.push({ at: T + (pl.tickSec || 1) * (i + 1), amt: amt1, id: ev.e.id }); }
        sim.hots.sort(function (a, b) { return a.at - b.at; });
      } else {
        healPlayer(amt1);
      }
    } else if (ev.fn === 'self') {
      applyCastSelf(ev.e, T, ev.snap || null);
    } else if (ev.fn === 'gaugeEnd') {
      gaugeCastEnd(ev.e, ev.snap || null, T);
    } else if (ev.fn === 'reset') {
      for (var k = 0; k < sim.entries.length; k++) { var e2 = sim.entries[k]; if (!e2.isUlt) { e2.readyAt = Math.min(e2.readyAt, T); } }
    } else if (ev.fn === 'valour') {
      /* v823 — 하트 3개 「헌신 이로운 효과 +30%」는 이 시전 스냅의 heartMul 로 용맹 공격력에 곱합니다 */
      var atkB = sim.sin.valourBase || 0;
      var vhm = (ev.snap && ev.snap.heartMul) ? ev.snap.heartMul : 1;
      sim.sin.valourMul = 1 + atkB * vhm;
      sim.sin.valourUntil = T + 10; sim.sin.auraUntil = T + 10;
    } else if (ev.fn === 'forceCrit') {
      sim.sin.forceCritUntil = T + 3;
    }
  }

  function basicAttack(tgt) {
    var st = sim.set, T = sim.t;
    sim.nextBasic = T + st.autoInterval;
    var crit = roll() * 100 < critPctNow(T);
    var dmg = (st.autoCoeff || BASE_COEFF) * st.coeffUnit * st.normalMult * dmgMulNow(null) * vulnMul(tgt) * (crit ? critMulOn(tgt) : 1);
    sim.stats.autoHits += 1;
    sim.stats.rows.basic.casts += 1;
    applyDamage(tgt, dmg, crit, 'basic', false);
    sim.fxList.push({ k: 'line', x0: sim.player.x, y0: sim.player.y, x1: tgt.x, y1: tgt.y, t: T, color: '#c8932d' });
    if (VFX_ON) {
      var bdx = tgt.x - sim.player.x, bdy = tgt.y - sim.player.y, bdl = Math.hypot(bdx, bdy) || 1;
      visP.basicT = visNow(); visP.sdDirX = bdx / bdl; visP.sdDirY = bdy / bdl;   /* v986 — 평타 공격 모션(a1/back_a1) 방향 */
    }
    visBasic(tgt);
  }

  function movePlayerToward(tx, ty, step, maxR) {
    var P = sim.player;
    var dx = tx - P.x, dy = ty - P.y, d = Math.hypot(dx, dy) || 1;
    if (step <= 0) { return; }
    var s = Math.min(step, d);
    var nx = P.x + dx / d * s, ny = P.y + dy / d * s;
    var rr = Math.hypot(nx, ny), lim = arenaR() - 0.3;
    if (rr > lim) { nx = nx / rr * lim; ny = ny / rr * lim; }
    /* v870 — 걸어 다니는 범위(maxR = autoRangeM): 범위 안에서 밖으로 나가는 이동만 경계에 붙입니다.
       (범위 밖에서 시작하는 복귀 이동은 안쪽으로 들어오므로 그대로 둡니다) */
    if (maxR != null) {
      var cr = Math.hypot(P.x, P.y), nr = Math.hypot(nx, ny);
      if (cr <= maxR + 1e-9 && nr > maxR) { nx = nx / nr * maxR; ny = ny / nr * maxR; }
    }
    P.x = nx; P.y = ny;
  }

  function autoAct() {
    var T = sim.t, st = sim.set, P = sim.player;
    if (st.maxHp > 0 && P.hp <= 0) { return; }
    /* v868 — 자사 범위 이탈 → 현재 타겟 해제 후 자동사냥 시작 지점(0,0)으로 이동 속도대로 걸어 복귀
       "거기 범위 넘어가면 처음 자동사냥 시작한 곳으로 걸어가" — 이속 버프(playerSpeedNow) 반영 · 1.0m 안에 들면 복귀 완료 후 다시 사냥 */
    var rHome = Math.hypot(P.x - HOME_X, P.y - HOME_Y);
    if (!sim.returning && rHome > st.autoRangeM + 1e-9) {
      sim.returning = true; sim.returningSince = T; sim.targetId = null; sim.castEntry = null;
      sim.rangeLog.push({ t: Math.round(T * 1000) / 1000, ev: 'leave', x: Math.round(P.x * 100) / 100, y: Math.round(P.y * 100) / 100, dist: Math.round(rHome * 100) / 100, range: st.autoRangeM });
      if (sim.rangeLog.length > 80) { sim.rangeLog.shift(); }
    }
    if (sim.returning) {
      sim.targetId = null;
      if (rHome <= HOME_BACK_M + 1e-9) {
        P.x = HOME_X; P.y = HOME_Y;
        sim.returning = false; sim.moving = false;
        sim.stats.returns += 1;
        sim.rangeLog.push({ t: Math.round(T * 1000) / 1000, ev: 'home', x: P.x, y: P.y, sec: Math.round((T - sim.returningSince) * 1000) / 1000, returns: sim.stats.returns });
        if (sim.rangeLog.length > 80) { sim.rangeLog.shift(); }
      } else {
        movePlayerToward(HOME_X, HOME_Y, playerSpeedNow(T) * TICK);
        sim.moving = true;
        return;
      }
    }
    if (T < sim.castingUntil - EPS) { sim.moving = false; return; }
    var tgt = ensureTarget();
    if (!tgt) { sim.moving = false; return; }
    var ddx = tgt.x - P.x, ddy = tgt.y - P.y, dist = Math.hypot(ddx, ddy) || 1;
    var i, e;
    /* 1) 헌신 회복 — 체력이 발동 % 이하이면 맨 먼저 */
    if (st.maxHp > 0 && sim.heals.length && (P.hp / P.maxHp) * 100 <= st.healAtPct) {
      for (i = 0; i < sim.heals.length; i++) {
        e = sim.heals[i];
        if (e.healPlan && e.readyAt <= T + EPS) { startCast(e, null, true); sim.moving = false; return; }
      }
    }
    /* 2) 덱 순서 — 쿨이 돌아온 첫 도술 (사거리 안이면 시전, 밖이면 그 사거리까지 이동) */
    var need = Infinity, firstOut = null;
    for (i = 0; i < sim.entries.length; i++) {
      e = sim.entries[i];
      if (e.heal) { continue; }
      if (e.readyAt <= T + EPS) {
        if (!e.hasHit || dist <= e.ar + 0.35) { startCast(e, tgt, false); sim.moving = false; return; }
        if (e.ar < need) { need = e.ar; firstOut = e; }
      }
    }
    /* 3) 기본 공격 */
    if (dist <= st.basicRange + 0.35) {
      sim.moving = false;
      if (T >= sim.nextBasic - EPS) { basicAttack(tgt); }
      return;
    }
    /* 4) 이동 — 사거리 밖이면 이동속도대로 접근. v870 — 자사 범위 밖 몹(제자리 공격용)에게는 걸어 나가지 않습니다 */
    var goal = isFinite(need) ? need : st.basicRange;
    var step = playerSpeedNow(T) * TICK;
    if (!mobInHuntRange(tgt)) { sim.moving = false; return; }
    if (dist > goal + 0.02) {
      var mv = Math.min(step, dist - goal);
      movePlayerToward(tgt.x, tgt.y, mv, st.autoRangeM);
      sim.moving = true;
    } else { sim.moving = false; }
  }

  /* ---------- 한 tick ---------- */
  function stepSim() {
    if (!sim || sim.finished) { return; }
    sim.steps += 1; sim.t = sim.steps * TICK;
    var T = sim.t, st = sim.set, P = sim.player, i, m;

    /* v823 — 신식 게이지 시간 처리: 파멸 요기범람 30초 창 종료/재발동 · 연타 격노 3초 미적중 소멸 · 저격 연속 조준 10초 만료 */
    var gcat = gaugeOf('cataclysm');
    if (gcat && catEnabled() && gcat.active && T >= gcat.until - EPS) {
      var gOv = 0;
      while (gcat.active && T >= gcat.until - EPS && gOv++ < 4) {
        if (gcat.v >= (gPack('cataclysm').def.max || 200) - EPS) { fireOverflow(gcat.until); }
        else { gcat.active = false; }
      }
    }
    var gcombo = gaugeOf('combo');
    if (gcombo && gPack('combo') && gcombo.v > 0 && T - gcombo.lastHitT > 3 + EPS) { gcombo.v = 0; }
    var gsn = gaugeOf('snipe');
    if (gsn && gPack('snipe') && gsn.aim > 0 && T >= gsn.aimUntil - EPS) { gsn.aim = 0; }
    /* v878 — 강압(120001007) 15초 종료: MechanicGaugeClearOnRemove → 강타 영력 0으로 초기화 */
    var gsm = gaugeOf('smash');
    if (gsm && gsm.oppressUntil > 0 && T >= gsm.oppressUntil - EPS) {
      gsm.oppressUntil = 0; gsm.v = 0;
      sim.stats.smashOppressEnds = (sim.stats.smashOppressEnds || 0) + 1;
    }

    /* 리스폰 */
    for (i = 0; i < sim.mobs.length; i++) {
      m = sim.mobs[i];
      if (!m.alive && T >= m.respawnAt - EPS && m.respawnAt > 0) {
        /* v821 — 부활은 죽은 자리가 아닌 원래 스폰 자리(homeX·homeY)에서 */
        m.x = (m.homeX != null) ? m.homeX : m.x; m.y = (m.homeY != null) ? m.homeY : m.y; m.respawnAt = 0;
        m.alive = true; m.hp = m.maxHp; m.aggro = st.aggroMode === 'aggro'; m.firstHit = false; m.ccUntil = 0; m.ccLabel = '';
        m.debNames = {}; m.dot = null; m.vulnUntil = 0; m.vulnPct = 0; m.critVulnUntil = 0; m.critVulnPct = 0; m.blueUntil = 0; m.blueStacks = 0; m.bindUntil = 0; m.attackAt = T;
      }
    }
    /* 회복 도트(생명의 흐름) */
    while (sim.hots.length && sim.hots[0].at <= T + EPS) {
      var hh = sim.hots.shift(); healPlayer(hh.amt);
    }
    /* 체력 자연 회복 (5초마다) */
    if (st.hpRegen > 0 && st.maxHp > 0) {
      while (T >= sim.nextRegen - EPS) {
        sim.stats.regenTicks += 1; sim.stats.regenTotal += healPlayer(st.hpRegen); sim.nextRegen += 5;
      }
    }
    /* 물약 (체력 N% 이하 · 20초 쿨) */
    if (st.potion && st.maxHp > 0 && P.hp > 0 && T >= sim.potionReadyAt - EPS) {
      var pct = (P.hp / P.maxHp) * 100;
      if (pct <= st.potion.belowPct) {
        var amt = st.potion.unit === 'hp' ? st.potion.amt : (P.maxHp * st.potion.amt / 100);
        var got = healPlayer(amt);
        sim.stats.potionCasts += 1; sim.stats.potionHealed += got; sim.potionReadyAt = T + 20;
      }
    }
    /* 예약 타격 */
    while (sim.pending.length) {
      var ev = sim.pending[0];
      if (ev.at > T + EPS) { break; }
      sim.pending.shift();
      procPending(ev);
      if (sim.finished) { return; }
    }
    /* 지대(장판) */
    for (i = sim.zones.length - 1; i >= 0; i--) {
      var z = sim.zones[i];
      while (T >= z.nextAt - EPS && z.left > 0 && z.nextAt <= z.end + EPS) {
        tickZone(z); z.left -= 1; z.nextAt += z.interval;
      }
      if (z.left <= 0 || T > z.end + EPS) { sim.zones.splice(i, 1); }
    }
    /* 도트(출혈·화상·감전) */
    for (i = 0; i < sim.mobs.length; i++) {
      m = sim.mobs[i]; if (!m.alive || !m.dot) { continue; }
      while (T >= m.dot.nextAt - EPS && m.dot.nextAt <= m.dot.until + EPS) {
        var dd = m.dot.pct * st.coeffUnit * st.normalMult * dmgMulNow();
        applyDamage(m, dd, false, 'dot', true);
        m.dot.nextAt += m.dot.every || 1;
        if (!m.alive) { m.dot = null; break; }
      }
      if (m.dot && T > m.dot.until + EPS) { m.dot = null; }
    }
    /* 몹 반격 */
    if (st.counterMode === 'avg') {
      var cnt = 0;
      for (i = 0; i < sim.mobs.length; i++) { m = sim.mobs[i]; if (m.alive && m.aggro && T >= m.ccUntil) { cnt += 1; } }
      if (cnt > 0 && st.maxHp > 0) {
        hurtPlayer(cnt * mobDmgNow(T) * (1 - st.dodgePct / 100) * takenMulNow() / st.mobAtkInterval * TICK);
      }
    } else {
      for (i = 0; i < sim.mobs.length; i++) {
        m = sim.mobs[i]; if (!m.alive || !m.aggro) { continue; }
        if (T < m.ccUntil) { continue; }
        var d = Math.hypot(P.x - m.x, P.y - m.y) || 1;
        if (d > 1.0 && st.mobSpeed > 0) {
          var mv = Math.min(st.mobSpeed * TICK, d - 1.0);
          m.x += (P.x - m.x) / d * mv; m.y += (P.y - m.y) / d * mv;
        } else if (T >= m.attackAt - EPS) {
          mobAttack(m);
          m.attackAt = T + st.mobAtkInterval;
          if (sim.finished) { return; }
        }
      }
    }
    /* 사망·최저 체력 */
    if (st.maxHp > 0) {
      if (P.hp <= 0) {
        P.hp = 0;
        hpSeriesRec(sim, T, 0);
        if (sim.stats.diedAt == null) { sim.stats.diedAt = T; }
        sim.finished = true; sim.running = false; ui.running = false;
        return;
      }
      hpSeriesRec(sim, T, P.hp);
      var hpPct = (P.hp / P.maxHp) * 100;
      if (hpPct < sim.stats.hpMinPct) { sim.stats.hpMinPct = hpPct; sim.stats.hpMin = P.hp; }
    }
    /* 자동사냥 행동 */
    autoAct();
    /* 종료 */
    if (T >= st.duration - EPS) { sim.finished = true; sim.running = false; ui.running = false; }
  }

  var SKIP_SYNC_MAX = 9000;     /* 225초 이하 = 9,000스텝 이하는 지금처럼 즉시 처리 */
  var SKIP_CHUNK = 25000;       /* v883 — 큰 스킵은 25,000스텝(약 10분)씩 조각내어 「계산 중… N%」를 보여 줍니다 */
  var skipJob = null, skipJobToken = 0;
  function skipStepsFor(seconds) {
    var steps;
    if (seconds === 'end' || seconds == null) { steps = Math.ceil((sim.set.duration - sim.t) / TICK) + 2; }
    else { steps = Math.ceil(Number(seconds) / TICK); }
    return Math.min(steps, Math.ceil(sim.set.duration / TICK) + 2);
  }
  function setH2dProg(text) {
    var p = $('h2d-prog');
    if (!p) { return; }
    if (text) { p.hidden = false; p.textContent = text; }
    else { p.hidden = true; p.textContent = ''; }
  }
  function cancelSkipJob() {
    if (skipJob) {
      skipJob = null; skipJobToken++; VFX_ON = true;
      if (host) { host.classList.remove('is-skipping'); }
      setH2dProg('');
    }
  }
  /* 동기 API (기존 테스트·외부 호출용) — UI 버튼은 skipSimUi 를 탑니다 */
  function skipSim(seconds) {
    if (!sim) { return; }
    if (sim.finished) { return; }
    var steps = skipStepsFor(seconds);
    VFX_ON = false;
    for (var i = 0; i < steps; i++) {
      if (sim.finished) { break; }
      stepSim();
    }
    VFX_ON = true;
    vfxClear();
    ui.acc = 0;
    ui.resultAt = -99;
    ui.resultDone = !!sim.finished;
    resetCdTrack();
    renderAll2d();
    renderCdBar();
  }
  /* v883 — UI 스킵 버튼: 작은 스킵은 즉시, 큰 스킵(끝까지·8시간 등)은 조각내어 진행률을 보여 주며 같은 tick 으로 계산 */
  function skipSimUi(seconds) {
    if (!sim || sim.finished || skipJob) { return; }
    var steps = skipStepsFor(seconds);
    if (steps <= SKIP_SYNC_MAX) { skipSim(seconds); return; }
    /* v883 — 조각내기 동안 실시간 루프가 같이 tick 을 밀지 않도록 멈춥니다 (결과가 동기 skip 과 같아야 함) */
    sim.running = false; ui.running = false;
    var s = sim, token = ++skipJobToken, doneSteps = 0;
    skipJob = { token: token };
    if (host) { host.classList.add('is-skipping'); }
    VFX_ON = false;
    setH2dProg('⏳ 계산 중… 0%');
    function tick() {
      if (token !== skipJobToken || sim !== s) { return; }
      var n = 0;
      while (n < SKIP_CHUNK && doneSteps < steps && !s.finished) { stepSim(); doneSteps++; n++; }
      var pct = Math.min(100, Math.round(doneSteps / steps * 100));
      setH2dProg('⏳ 계산 중… ' + pct + '%');
      if (s.finished || doneSteps >= steps) {
        skipJob = null; skipJobToken++; VFX_ON = true;
        if (host) { host.classList.remove('is-skipping'); }
        setH2dProg('');
        vfxClear(); ui.acc = 0; ui.resultAt = -99; ui.resultDone = !!s.finished;
        resetCdTrack(); renderAll2d(); renderCdBar();
        return;
      }
      global.setTimeout(tick, 0);
    }
    global.setTimeout(tick, 0);
  }

  /* ---------- 결과 요약 ---------- */
  function verdictOf(sim) {
    var st = sim.stats, set = sim.set;
    if (set.maxHp <= 0) { return { key: 'off', label: '생존 계산 안 함', mark: '⚪', detail: '내 최대 체력 미입력' }; }
    if (st.diedAt != null) { return { key: 'danger', label: '위험', mark: '🔴', detail: fmtDeath(st.diedAt) }; }
    var pct = st.hpMinPct != null ? st.hpMinPct : 100;
    if (pct < 35) { return { key: 'warn', label: '주의', mark: '🟡', detail: '최저 체력 ' + num(pct, 1) + '%' }; }
    return { key: 'safe', label: '여유', mark: '🟢', detail: num(set.duration, 0) + '초 생존 · 최저 ' + num(pct, 1) + '%' };
  }
  function summaryOf(sim, vOverride) {
    var st = sim.stats, set = sim.set;
    var life = st.diedAt != null ? st.diedAt : sim.t;
    var mins = Math.max(life, 1e-6) / 60;
    var kpm = st.kills / mins;
    var totalDmg = st.autoDmg + st.skillDmg + st.dotDmg;
    return { kills: st.kills, kpm: kpm, life: life, totalDmg: totalDmg, verdict: vOverride || verdictOf(sim) };
  }

  /* ---------- 그리기 ---------- */
  /* v868 — 화면 가로(m): 자사 범위 원이 다 들어오게 · 10m 이하(기본 5m)는 기존 22m 그대로 */
  function viewM() {
    var R = (sim && sim.set) ? sim.set.autoRangeM : AUTO_RANGE_DEFAULT;
    return Math.max(VIEW_M, R * 2 + 2);
  }
  function resizeCanvas() {
    if (!cv) { return; }
    var r = cv.getBoundingClientRect();
    if (r.width < 10) { return; }
    cssW = r.width; cssH = r.height || r.width;
    DPR = Math.min(global.devicePixelRatio || 1, 3);
    cv.width = Math.round(cssW * DPR); cv.height = Math.round(cssH * DPR);
    M = cssW / viewM();
    MFX = M * FX_ZOOM;
  }
  function PX(x) { return cssW / 2 + x * M; }
  function PY(y) { return cssH / 2 + y * M; }

  /* =======================================================================
     🎨 v806 — 실제 이미지·이펙트 무대 (그리기 전용 · 시뮬레이션 수치와 무관)
     · 바닥 img/hunt2d/bg_ground.webp · 캐릭터 img/hunt2d/char_hunter.webp
     · 몹 — 도감 몹 아이콘(assets/mon/*.webp)을 이름으로 찾아 우선 사용,
       없거나 로딩 전이면 img/hunt2d/mon_*.webp 폴백 → 그래도 없으면 원형 도형 폴백
     · 도술 126종 고유 팔레트(FX_PAL) · 시전 마법진 · 장판 · 폭발 · 검기 · 낙뢰 ·
       환상술 막타 '펑!' · 범위 표시 · 다단히트 숫자 부채꼴 분산
     ======================================================================= */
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
  var SKILL_FX = {100000:['melee','arc','steel'],100001:['aura','evade','ghost'],100002:['aura','evade','ghost'],100003:['aura','evade','ghost'],100004:['aura','evade','ghost'],100005:['aura','evade','ghost'],100006:['aura','evade','ghost'],1000000:['melee','arc','steel'],1010010:['melee','thrust','purple'],1010011:['melee','thrust','purple'],1010012:['melee','arc','purple'],1010020:['melee','thrust','purple'],1010030:['melee','thrust','purple'],1010040:['melee','thrust','purple'],1010050:['venom','slash','purple'],1010060:['melee','thrust','purple'],1010070:['melee','arc','purple'],1010080:['aura','stealth','purple'],1010081:['dash','slash','purple'],1020010:['projectile','arrow','green'],1020011:['projectile','arrow','green'],1020012:['projectile','arrow','green'],1020013:['projectile','arrow','green'],1020020:['projectile','arrow','green'],1020030:['projectile','arrow','green'],1020040:['projectile','arrow','green'],1020050:['projectile','arrow','green'],1020060:['projectile','boomarrow','green'],1020070:['projectile','pierce','green'],1020080:['projectile','aimed','green'],1030010:['melee','punch','orange'],1030020:['melee','arc','orange'],1030030:['melee','punch','orange'],1030031:['melee','punch','orange'],1030040:['melee','punch','orange'],1030050:['melee','punch','orange'],1030060:['melee','spin','orange'],1030070:['melee','punch','orange'],1030080:['melee','frenzy','orange'],1040010:['melee','heavy','gold'],1040011:['melee','heavy','gold'],1040012:['melee','heavy','gold'],1040013:['melee','heavy','gold'],1040020:['melee','heavy','gold'],1040030:['melee','spin','gold'],1040040:['wave','wave','gold'],1040050:['wave','bigwave','gold'],1040060:['burst','burst','gold'],1040070:['spiral','whirl','gold'],1040080:['skyfall','smite','gold'],1050010:['projectile','card','hex'],1050020:['projectile','ghost','hex'],1050030:['ward','dark','hex'],1050040:['ward','dark','hex'],1050050:['ward','dark','hex'],1050060:['ward','pillar','hex'],1050070:['ward','nether','hex'],1070010:['chainlight','chain','lightning'],1070011:['projectile','fireball','fire'],1070012:['skyfall','bolt','lightning'],1070013:['projectile','icearrow','ice'],1070014:['fire','eruption','fire'],1070020:['ground','spears','ice'],1070030:['ground','collapse','earth'],1070040:['skyfall','storm','lightning'],1070041:['projectile','orb','dark'],1070042:['ward','frost','ice'],1070050:['meteor','meteor','dark'],1070051:['burst','explosion','dark'],1070060:['burst','bigexplosion','dark'],1080010:['melee','shield','teal'],1080020:['melee','shield','teal'],1080030:['burst','shockwave','teal'],1080040:['melee','heavy','teal'],1080050:['aura','will','teal'],1080060:['roar','roar','teal'],1080080:['skyfall','shield','teal'],1090010:['dash','thrust','blue'],1090020:['melee','spin','blue'],1090021:['dash','backstep','blue'],1090030:['dash','slash','blue'],1090031:['dash','slash','blue'],1090040:['dash','thrust','blue'],1090050:['dash','iai','blue'],1090060:['dash','eclipse','eclipse'],1090061:['dash','eclipse','eclipse'],1090070:['dash','multi','blue'],1090071:['dash','multi','blue'],1100010:['melee','arc','navy'],1100020:['illusion','circle','navy'],1100030:['illusion','circle','navy'],1100040:['ground','spears','navy'],1100050:['aura','eye','navy'],1100051:['barrier','barrier','navy'],1100060:['illusion','illusion','navy'],1100070:['blades','blades','navy'],1110010:['ink','slash','ink'],1110020:['ink','slash','ink'],1110030:['ink','slash','ink'],1110040:['ink','slash','ink'],1110050:['ink','heavy','ink'],1110060:['ink','slash','ink'],1110070:['ink','ult','ink'],1120010:['ward','heal','heal'],1120020:['ward','breeze','heal'],1120030:['ward','bless','heal'],1120040:['ward','endure','heal'],1120050:['aura','laststand','heal'],1120055:['wave','harmony','heal'],1120060:['ward','valor','heal'],1120070:['ward','battle','heal'],1120080:['lantern','lantern','heal'],1130010:['melee','heavy','control'],1130020:['prison','prison','ice'],1130030:['chain','spike','control'],1130040:['melee','spin','control'],1130050:['spiral','wind','wind'],1130060:['fire','single','ghostfire'],1130070:['ground','quake','earth'],1130080:['ward','freezing','ice'],1130090:['chain','bind','control'],1130091:['chain','bind','control'],2000000:['melee','arc','steel'],3000000:['melee','arc','gold'],4000000:['melee','fan','pink'],5000000:['projectile','arrow','green']};

  var PAT_BY_ID = { 1010012: 'cross', 1010040: 'lunge', 1040011: 'single', 1100060: 'flurry' };
  var TAU = Math.PI * 2;
  var IMG_SRC = {
    ground: './img/hunt2d/bg_ground.webp',
    char: './img/hunt2d/char_hunter.webp',
    mon: ['./img/hunt2d/mon_deer.webp', './img/hunt2d/mon_golem.webp', './img/hunt2d/mon_skeleton.webp', './img/hunt2d/mon_snake.webp']
  };
  var IMG_STATE = {}, IMG_MAP = {}, TINTS = {};
  var MON_INDEX = null;
  var stageCache = { key: '', srcs: [], names: [] };
  var VFX_ON = true, vfx = [], floats = [], visMob = {};
  /* v837 — 대미지 숫자 도술별 세로 열 배치: 같은 도술(skillKey)은 한 세로 줄, 다른 도술은 옆 열 */
  var VIS_FCOL_MAX = 6;      /* 한 열에 세로로 쌓이는 최대 줄 수 (넘으면 오래된 줄부터 교체) */
  var VIS_FCOL_ROW_H = 16;   /* 같은 열 숫자 줄 간격(px) — 겹침 0 */
  var VIS_FCOL_GAP = 56;     /* 서로 다른 도술 열 간격(px) */
  var VIS_FCOL_TOP = 20;     /* 맨 위 줄 중심 y(px) */
  var VIS_FCOL_HW = 24;      /* 열이 캔버스 좌우 끝에서 잘리지 않게 둘 반폭(px) */
  var floatCols = [];        /* [{ key, slot, nextRow, items:[float] }] — 지금 열려 있는 도술 열 */
  var visP = { face: 1, cast: null, hurtT: -9, lastX: 0, lastY: 0, shootT: -9, lastNow: 0, dashAnim: null, twinHold: null, basicT: -9 };

  /* =======================================================================
     🎨 v984 — V2.001(html.ui2 전용) 2D 자사 시뮬레이터 「캐릭터 [기존 도령] [시트 B안]」 토글
     · 시트 B안 풀세트(img/sd_b/*.webp + .json)
         앞모습 a1(action1 펀치) · lunge(대시 강타) · jumpatk(점프 공격) · a2(action2 점프 시전) · front_walk(달리기) · front_hit(피격) · idle
         뒷모습 back_a1(후방 펀치) · back_lunge(후방 대시 강타 · v986) · back_jumpatk(후방 점프 공격 · v986) · back_a2(후방 점프 시전) · back_walk(뒷모습 달리기) · back_hit(뒷모습 피격) · back_idle
     · html.ui2 일 때만 토글이 보이고, 「시트 B안」을 고른 뒤에만 img/sd_b/* 를 요청합니다(일반 화면은 요청 0 · 픽셀 무변경).
     · 방향: 최근 이동·공격 목표 벡터 (dx, dy) 기준 — dy < -0.15 → 뒷모습(back_*) · 그 외 앞모습 · dx < 0 → 가로 반전(ctx.scale(-1,1))
     · 상태 우선순위: ① 도술 시전 — 영상 도술(SDH_SKILL 54종)만 시트 B안 동작 · 영상 없는 도술은 기존 도령 fallback
                     ② 피격 직후 0.32초(front_hit/back_hit · recoil_onset 근처부터) ③ 평타 0.42초(a1/back_a1 공격 모션 · v986) ④ 이동(front_walk/back_walk 루프 0.75초) ⑤ 대기(idle/back_idle)
     · v986 — 뒷모습 상태에서 lunge→back_lunge · jumpatk→back_jumpatk 전용 시트 · 평타(기본 공격)도 앞·뒤 모두 공격 모션(a1/back_a1)으로
     · v987 — 시트 B안 20모션(앞 10 · 뒤 10): bow 활쏘기 · blast 기공 발사 · flurry 양손 연타 3종 추가(앞뒤 6시트 webp+json)
       · SDH_SKILL 매핑은 dosul2d.js SD_MAP 과 동일 — 저격 11종→bow · 다타수 주먹 4종→flurry · 원거리 시전형 공격 6종→blast · 1080030 방패 충격파→a1 · 버프 4종은 a2 유지
       · bow·blast 는 피크(릴리즈·발사)가 hunt2d 첫 타격 시각(cast.wind)에 오도록 배속·lead 조정 · flurry 는 첫 펀치 피크를 lead 로 맞춰 배속 재생
     · 상태 전환 0.10초 크로스페이드 · 타일 anchor(발바닥)를 월드 발 좌표에 그대로 맞춰 이동 시 들뜨거나 꺾이지 않게 합니다.
     ====================================================================== */
  var SDH_DIR = './img/sd_b/';
  var SDH_SCALE = 1.12;                 /* 도술도감 2D 미리보기(dosul2d.js)와 같은 키 배율 */
  var SDH_CHAR_RATIO = 447 / 512;       /* 대기 자세 캐릭터 세로 픽셀(447) / 타일 높이(512) */
  var SDH_FADE = 0.10;                  /* 상태 전환 크로스페이드(초) */
  var SDH_HIT_DUR = 0.32;               /* 피격 반동을 보여 주는 시간(초) */
  var SDH_WALK_MS = 750;                /* 달리기 루프 18프레임 = 0.75초 */
  var SDH_BASIC_DUR = 0.42;             /* v986 — 평타 공격 모션 길이(초) — 기본 공격 0.6초 간격 안에 a1/back_a1 펀치 피크가 보이도록 */
  var SDH_IDLE_ANCHOR = { x: 108.75, y: 309.375 };
  /* 영상 도술 54종 — 준형 님이 도술 영상을 보낸 도술만 (dosul2d.js SD_MAP 과 같은 표) · 영상 없는 도술은 null → 기존 도령으로 그립니다 */
  var SDH_SKILL = {
    1010010: 'lunge',
    1010011: 'lunge',
    1010012: 'lunge',
    1010020: 'lunge',
    1010030: 'jumpatk',
    1010040: 'lunge',
    1010050: 'a1',
    1010060: 'lunge',
    1010070: 'jumpatk',
    1010080: 'a2',
    1010081: 'lunge',
    1020010: 'bow',   /* v987 — 저격 11종 → 활쏘기 */
    1020011: 'bow',
    1020012: 'bow',
    1020013: 'bow',
    1020020: 'bow',
    1020030: 'bow',
    1020040: 'bow',
    1020050: 'bow',
    1020060: 'bow',
    1020070: 'bow',
    1020080: 'bow',
    1030010: 'flurry',   /* v987 — 다타수 주먹 4종 → 양손 연타 (편곤 1030020·1030040·1030060 · 2타 1030030·1030031 은 a1) */
    1030020: 'a1',
    1030030: 'a1',
    1030031: 'a1',
    1030040: 'a1',
    1030050: 'flurry',
    1030060: 'a1',
    1030070: 'flurry',
    1030080: 'flurry',
    1040050: 'lunge',
    1040080: 'jumpatk',
    1050070: 'blast',   /* v987 — 원거리 시전형 공격 6종 → 기공 발사 */
    1080010: 'a1',
    1080020: 'lunge',
    1080030: 'a1',   /* v987 — 방패 충격파: a2 → a1 공격 모션 */
    1080040: 'jumpatk',
    1080050: 'a2',
    1080060: 'a2',
    1080080: 'jumpatk',
    1100010: 'lunge',
    1100020: 'blast',
    1100030: 'a1',
    1100040: 'blast',
    1100050: 'a2',
    1100051: 'blast',
    1100060: 'blast',
    1100070: 'blast',
    1110010: 'lunge',
    1110020: 'lunge',
    1110030: 'lunge',
    1110040: 'lunge',
    1110050: 'lunge',
    1110060: 'jumpatk',
    1110070: 'lunge',
  };
  var SDH_ACT = {
    a1: { file: 'action1', json: 'action1' }, a2: { file: 'action2', json: 'action2' },
    lunge: { file: 'lunge', json: 'lunge' }, jumpatk: { file: 'jumpatk', json: 'jumpatk' },
    back_a1: { file: 'back_a1', json: 'back_a1' }, back_a2: { file: 'back_a2', json: 'back_a2' },
    back_lunge: { file: 'back_lunge', json: 'back_lunge' }, back_jumpatk: { file: 'back_jumpatk', json: 'back_jumpatk' },
    front_walk: { file: 'front_walk', json: 'front_walk', loop: true }, back_walk: { file: 'back_walk', json: 'back_walk', loop: true },
    front_hit: { file: 'front_hit', json: 'front_hit' }, back_hit: { file: 'back_hit', json: 'back_hit' },
    /* v987 — 신규 앞·뒤 각 3종(활쏘기 · 기공 발사 · 양손 연타) · peak = 피크 시각(초) · alignSpeed = hunt2d 첫 타격(cast.wind)에 피크를 맞춤 */
    bow: { file: 'front_bow', json: 'front_bow', peak: 1.625, alignSpeed: true }, blast: { file: 'front_blast', json: 'front_blast', peak: 0.75, alignSpeed: true },
    flurry: { file: 'front_flurry', json: 'front_flurry', peak: 1.2917 },
    back_bow: { file: 'back_bow', json: 'back_bow', peak: 1.3333, alignSpeed: true }, back_blast: { file: 'back_blast', json: 'back_blast', peak: 0.6667, alignSpeed: true },
    back_flurry: { file: 'back_flurry', json: 'back_flurry', peak: 1.0417 },
    idle: { file: 'idle' }, back_idle: { file: 'back_idle' }
  };
  var SDH = { on: false, loading: false, ready: false, fail: false, imgs: {}, frames: {}, meta: {}, act: {},
    cur: null, prev: null, prevT: -9, force: null, last: null, log: { kinds: {}, acts: {}, back: 0, flip: 0 } };

  function sdhUi2() {
    return !!(typeof document !== 'undefined' && document.documentElement && document.documentElement.classList.contains('ui2'));
  }
  function sdhLoad() {
    if (SDH.ready || SDH.loading || SDH.fail) { return; }
    if (typeof fetch === 'undefined' || typeof Image === 'undefined') { SDH.fail = true; return; }
    SDH.loading = true;
    var keys = Object.keys(SDH_ACT), jobs = [];
    keys.forEach(function (k) {
      var a = SDH_ACT[k];
      jobs.push(new Promise(function (res, rej) {
        var im = new Image();
        im.onload = function () { res(im); };
        im.onerror = function () { rej(new Error('sdh img ' + k)); };
        im.src = SDH_DIR + a.file + '.webp';
      }));
      jobs.push(a.json ? fetch(SDH_DIR + a.json + '.json', { cache: 'force-cache' }).then(function (r) {
        if (!r.ok) { throw new Error('sdh json ' + a.json); }
        return r.json();
      }) : Promise.resolve(null));
    });
    Promise.all(jobs).then(function (res) {
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i], a = SDH_ACT[k], im = res[i * 2], j = res[i * 2 + 1];
        SDH.imgs[k] = im;
        if (j) {
          SDH.frames[k] = j.frames || []; SDH.meta[k] = j.meta || null;
          a.dur = (j.meta && j.meta.duration_ms) ? j.meta.duration_ms / 1000 : (a.loop ? SDH_WALK_MS / 1000 : 1);
          a.anchor = (j.meta && j.meta.anchor) ? j.meta.anchor : SDH_IDLE_ANCHOR;
        } else {
          a.anchor = SDH_IDLE_ANCHOR;
        }
        SDH.act[k] = a;
      }
      SDH.loading = false; SDH.ready = true;
      SDH.resetT = visNow();
    }, function () { SDH.loading = false; SDH.fail = true; });
  }
  function sdhFrameAt(frames, tMs) {
    if (!frames || !frames.length) { return null; }
    var lo = 0, hi = frames.length - 1;
    if (tMs <= frames[0].t_ms) { return frames[0]; }
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (frames[mid].t_ms <= tMs) { lo = mid; } else { hi = mid - 1; }
    }
    return frames[lo];
  }
  /* 방향 벡터 — 시전 중이면 시전 대상 방향, 이동 중이면 직전 프레임 이동 벡터, 그 외에는 직전 방향 유지 */
  function sdhDir(now, cast, active, P, px0, py0) {
    var dx = (visP.sdDirX == null) ? 1 : visP.sdDirX;
    var dy = (visP.sdDirY == null) ? 0 : visP.sdDirY;
    if (cast && active) {
      var tdx = cast.tx - P.x, tdy = cast.ty - P.y, tl = Math.hypot(tdx, tdy);
      if (tl > 0.08) { dx = tdx / tl; dy = tdy / tl; }
    } else if (sim && sim.moving) {
      var mvx = P.x - px0, mvy = P.y - py0, ml = Math.hypot(mvx, mvy);
      if (ml > 1e-4) { dx = mvx / ml; dy = mvy / ml; }
    }
    visP.sdDirX = dx; visP.sdDirY = dy;
    return { dx: dx, dy: dy };
  }
  /* 지금 그려야 할 시트 B안 상태 — null 이면 기존 도령(시트 B안 꺼짐 · 미로딩 · 영상 없는 도술) */
  function sdhPickState(now, cast, active, P, px0, py0) {
    if (SDH.force) {
      var F = SDH.force, fa = SDH_ACT[F.act] || SDH_ACT.idle;
      return { kind: 'force', act: F.act, back: (F.act.indexOf('back_') === 0), flip: !!F.flip, e: F.e || 0, loop: !!fa.loop, skillAct: '' };
    }
    var dir = sdhDir(now, cast, active, P, px0, py0);
    var back = dir.dy < -0.15;
    var flip = dir.dx < 0;
    /* ① 도술 시전 중 — 영상 도술만 시트 B안 동작 · 영상 없는 도술은 기존 도령 fallback */
    if (active && cast) {
      var san = SDH_SKILL[cast.id];
      if (!san) { return { legacy: true }; }
      var key = san;
      if (back) { if (san === 'a1') { key = 'back_a1'; } else if (san === 'a2') { key = 'back_a2'; } else if (san === 'lunge') { key = 'back_lunge'; } else if (san === 'jumpatk') { key = 'back_jumpatk'; } else if (san === 'bow') { key = 'back_bow'; } else if (san === 'blast') { key = 'back_blast'; } else if (san === 'flurry') { key = 'back_flurry'; } }
      var aa = SDH_ACT[key];
      var speed = clamp(aa.dur / Math.max(cast.animDur || 0.6, 0.2), 0.9, 3.0);
      var e0 = Math.max(0, now - cast.t0);
      var lead = 0;
      if (aa.peak != null) {
        /* v987 — bow·blast·flurry: 피크(릴리즈·발사·첫 펀치)가 hunt2d 첫 타격 시각(cast.wind)에 오도록 배속·lead 조정 */
        var wind = Math.max(0.05, cast.wind || 0.25);
        if (aa.alignSpeed && speed * wind > aa.peak) { speed = clamp(aa.peak / wind, 0.9, 3.0); }
        lead = clamp(aa.peak - wind * speed, 0, aa.peak);
      }
      return { kind: 'cast', act: key, back: back, flip: flip, e: lead + e0 * speed, loop: false, skillAct: san };
    }
    /* ② 피격 직후 0.32초 — front_hit / back_hit (recoil_onset 근처부터) */
    var ht = now - visP.hurtT;
    if (ht >= 0 && ht < SDH_HIT_DUR) {
      var hk = back ? 'back_hit' : 'front_hit';
      var lead = back ? 0.25 : 0.125;
      return { kind: 'hit', act: hk, back: back, flip: flip, e: lead + ht * (back ? 1.1 : 1.0), loop: false, skillAct: '' };
    }
    /* ③ 평타(v986) — 앞·뒤 모두 공격 모션 a1/back_a1 · 0.42초 동안 펀치 피크(0.583s)가 보이도록 dur/0.42 배속 */
    var bt = now - visP.basicT;
    if (bt >= 0 && bt < SDH_BASIC_DUR) {
      var bk = back ? 'back_a1' : 'a1';
      return { kind: 'basic', act: bk, back: back, flip: flip, e: bt * (SDH_ACT[bk].dur / SDH_BASIC_DUR), loop: false, skillAct: '' };
    }
    /* ④ 이동 중 — front_walk / back_walk 루프(18f · 0.75초) */
    if (sim && sim.moving) {
      return { kind: 'walk', act: back ? 'back_walk' : 'front_walk', back: back, flip: flip, e: (now % (SDH_WALK_MS / 1000)), loop: true, skillAct: '' };
    }
    /* ⑤ 정지 — 대기 */
    return { kind: 'idle', act: back ? 'back_idle' : 'idle', back: back, flip: flip, e: 0, loop: false, skillAct: '' };
  }
  function sdhMake(now, cast, active, P, px0, py0) {
    if (!SDH.on || !SDH.ready) { return null; }
    var st = sdhPickState(now, cast, active, P, px0, py0);
    if (!st || st.legacy) { SDH.cur = null; SDH.prev = null; return null; }
    if (!SDH.cur || SDH.cur.act !== st.act) {
      if (SDH.cur) { SDH.prev = { act: SDH.cur.act, e: SDH.cur.e, flip: SDH.cur.flip }; SDH.prevT = now; }
      SDH.log.kinds[st.kind] = (SDH.log.kinds[st.kind] || 0) + 1;
      SDH.log.acts[st.act] = (SDH.log.acts[st.act] || 0) + 1;
    }
    if (st.back) { SDH.log.back += 1; }
    if (st.flip) { SDH.log.flip += 1; }
    SDH.cur = st;
    SDH.last = { kind: st.kind, act: st.act, e: Math.round(st.e * 1000) / 1000, back: !!st.back, flip: !!st.flip, skillAct: st.skillAct || '' };
    return st;
  }
  /* 타일 한 장 그리기 — anchor(발바닥)를 (cx, cy) 에 맞추고, flip 이면 그 점 기준 좌우 반전 */
  function sdhDrawSprite(key, e, flip, cx, cy, alpha, pxs) {
    var im = SDH.imgs[key], a = SDH_ACT[key];
    if (!im || a == null) { return false; }
    var sx = 0, sy = 0, fw = im.naturalWidth, fh = im.naturalHeight, ax = SDH_IDLE_ANCHOR.x, ay = SDH_IDLE_ANCHOR.y;
    if (a.json) {
      var frames = SDH.frames[key];
      if (!frames || !frames.length) { return false; }
      var tMs = e * 1000;
      if (a.loop) { tMs = ((tMs % a.dur) + a.dur) % a.dur; }
      else if (tMs > frames[frames.length - 1].t_ms) { tMs = frames[frames.length - 1].t_ms; }
      var fr = sdhFrameAt(frames, tMs);
      if (!fr) { return false; }
      sx = fr.x; sy = fr.y; fw = fr.w; fh = fr.h;
      if (a.anchor) { ax = a.anchor.x; ay = a.anchor.y; }
    }
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(cx, cy);
    if (flip) { ctx.scale(-1, 1); }
    ctx.drawImage(im, sx, sy, fw, fh, -ax * pxs, -ay * pxs, fw * pxs, fh * pxs);
    ctx.restore();
    return true;
  }
  function sdhPaint(now, st, cx, cy, H) {
    var pxs = (H * SDH_SCALE / SDH_CHAR_RATIO) / 320;   /* H = 기존 도령 키 px → 시트 B안 타일 배율(320px 기본 타일) */
    var u = SDH.prev ? clamp((now - SDH.prevT) / SDH_FADE, 0, 1) : 1;
    if (SDH.prev && u < 1) { sdhDrawSprite(SDH.prev.act, SDH.prev.e, SDH.prev.flip, cx, cy, 1 - u, pxs); }
    sdhDrawSprite(st.act, st.e, st.flip, cx, cy, u, pxs);
  }
  /* v834 — 쌍검 가르기(1090030)·연계 재돌진(1090031) 연출 타이밍(초, 각 시전 시작 기준) — 실제 인게임 영상 0.1초 프레임 시트 순서
     ① 쌍검 발도 0.00~0.08 ② 관통 돌진·하얀 잔상 0.08~0.18 ③ 직선 사선 검기 섬광·피격 섬광·푸른 실루엣 0.18~0.28
     ④ 도착 원형(반원) 베기 링 0.28~0.45 ⑤ 푸른 실루엣 자세 유지 0.45~0.78 ⑥ 흰색·주황빛 세로 해제 섬광 0.78~0.90 */
  var TWIN_T = { draw: 0.00, drawDur: 0.11, dash: 0.08, dashDur: 0.10, pass: 0.18, passDur: 0.30,
                 ring: 0.28, ringDur: 0.26, hold0: 0.18, hold1: 0.78, flash: 0.78, flashDur: 0.16, total: 0.92 };
  var SIL_CACHE = {};
  var shake = { t: -9, amp: 0 };
  var GROUND_KINDS = { groundRing: 1, circleGlow: 1, scorch: 1, meteorWarn: 1, wardPulse: 1, landShock: 1, teleportPuff: 1, harmony: 1, aura: 1, roar: 1, barrier: 1, blades: 1, spiral: 1, lantern: 1, suction: 1, dustPuff: 1 };
  /* v809 — 타격 파티클(불티·파편·먹물·모트)과 예약 버스트 — 시안의 fireHit 버스트를 옮김 */
  var FX_PARTS = [], FX_BURSTS = [];

  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 2); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeIn(t) { return t * t; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function fastGap(h) {
    if (!h || h <= 1) { return 0; }
    if (h === 2) { return 0.07; }
    if (h === 3) { return 0.06; }
    if (h <= 5) { return 0.055; }
    if (h <= 7) { return 0.05; }
    if (h <= 10) { return 0.048; }
    return 0.045;
  }
  function hexToRgb(h) {
    h = String(h || '#000000').replace('#', '');
    if (h.length === 3) { h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; }
    var n = parseInt(h, 16);
    if (!isFinite(n)) { return [60, 60, 60]; }
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(h, a) { var c = hexToRgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function visNow() {
    try { return (global.performance && global.performance.now ? global.performance.now() : Date.now()) / 1000; }
    catch (e) { return Date.now() / 1000; }
  }
  function roundRectPath(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }

  /* ---------- 이미지 로딩 (로딩 전엔 도형 폴백 → 로드 즉시 실제 그림) ---------- */
  function imgGet(src) {
    var st = IMG_STATE[src];
    if (st === 'ok') { return IMG_MAP[src]; }
    if (st === 'error') { return null; }
    if (st === undefined) {
      IMG_STATE[src] = 'loading';
      try {
        var im = new Image();
        im.onload = function () {
          IMG_STATE[src] = 'ok'; IMG_MAP[src] = im;
          try {
            var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
            var x = c.getContext('2d'); x.drawImage(im, 0, 0);
            x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
            TINTS[src] = c;
          } catch (e) {}
        };
        im.onerror = function () { IMG_STATE[src] = 'error'; };
        im.src = src;
      } catch (e) { IMG_STATE[src] = 'error'; }
    }
    return null;
  }
  function imgPreload() {
    imgGet(IMG_SRC.ground); imgGet(IMG_SRC.char);
    for (var i = 0; i < IMG_SRC.mon.length; i++) { imgGet(IMG_SRC.mon[i]); }
  }

  /* ---------- 몹 이름 → 도감 아이콘 (CODEX_MON · CODEX_ZONE_MON 의 접두어 붙은 이름까지 뒤맞춤) ---------- */
  function buildMonIndex() {
    if (MON_INDEX) { return MON_INDEX; }
    var exact = {}, suffix = {};
    function addRow(r) {
      if (!r || !r.n || !r.ic) { return; }
      if (!exact[r.n]) { exact[r.n] = r.ic; }
      var parts = String(r.n).split(' ');
      for (var i = 1; i < parts.length; i++) {
        var tail = parts.slice(i).join(' ');
        if (!suffix[tail]) { suffix[tail] = r.ic; }
      }
    }
    try { var list = global.CODEX_MON || []; for (var i = 0; i < list.length; i++) { addRow(list[i]); } } catch (e) {}
    try {
      var z = global.CODEX_ZONE_MON || {};
      for (var k in z) {
        if (Object.prototype.hasOwnProperty.call(z, k)) {
          var arr = z[k] || [];
          for (var j = 0; j < arr.length; j++) { addRow(arr[j]); }
        }
      }
    } catch (e) {}
    MON_INDEX = { exact: exact, suffix: suffix };
    return MON_INDEX;
  }
  function iconForName(nm) {
    nm = String(nm || '');
    var idx = buildMonIndex();
    if (idx.exact[nm]) { return idx.exact[nm]; }
    var parts = nm.split(' ');
    for (var i = 1; i < parts.length; i++) {
      var tail = parts.slice(i).join(' ');
      if (idx.suffix[tail]) { return idx.suffix[tail]; }
    }
    return null;
  }
  function stageIconSrcs() {
    var names = (sim && sim.set && sim.set.names) || [];
    var key = names.join('|');
    if (stageCache.key !== key) {
      stageCache.key = key; stageCache.names = names;
      stageCache.srcs = names.map(function (n) {
        var ic = iconForName(n);
        return ic ? ('./assets/mon/' + ic + '.webp') : null;
      });
      for (var i = 0; i < stageCache.srcs.length; i++) { if (stageCache.srcs[i]) { imgGet(stageCache.srcs[i]); } }
    }
    return stageCache.srcs;
  }
  function mobPicture(type) {
    var srcs = stageIconSrcs();
    var src = srcs.length ? srcs[type % srcs.length] : null;
    if (src) { var im = imgGet(src); if (im) { return { im: im, key: src }; } }
    var fb = IMG_SRC.mon[type % IMG_SRC.mon.length];
    var im2 = imgGet(fb);
    if (im2) { return { im: im2, key: fb }; }
    return null;
  }

  /* ---------- 도술별 시각 데이터 ---------- */
  function skillFxOf(id) { return SKILL_FX[String(id)] || ['melee', 'arc', 'ink']; }
  function skillPal(id) {
    var p = FX_PAL[String(id)];
    if (p) { return p; }
    var f = SKILL_FX[String(id)];
    var el = f ? ELEM_PAL[f[2]] : null;
    return el || ['#1f6356', '#f0f0f0'];
  }
  function hitCountOf(hg) { var n = 0; if (hg) { for (var i = 0; i < hg.length; i++) { n += hg[i][1] | 0; } } return n; }
  function patternFor(id, form, sub, hc) {
    if (PAT_BY_ID[id]) { return PAT_BY_ID[id]; }
    if (form === 'dash') { return 'dash'; }
    if (form === 'ink') { return 'ink'; }
    if (form === 'melee' || form === 'venom') {
      if (sub === 'spin') { return 'spin'; }
      if (hc <= 0) { return 'cast'; }
      if (hc === 1) { return 'single'; }
      if (hc === 2) { return 'double'; }
      if (hc === 3) { return 'triple'; }
      return 'flurry';
    }
    if (form === 'aura') { return 'cast'; }
    return form;
  }

  /* ---------- 시각 이벤트 ---------- */
  function vfxClear() {
    vfx.length = 0; floats.length = 0; floatCols.length = 0; visMob = {}; FX_PARTS.length = 0; FX_BURSTS.length = 0;
    visP.cast = null; visP.hurtT = -9; visP.shootT = -9; visP.lastNow = 0; visP.basicT = -9;
    visP.dashAnim = null; visP.twinHold = null;
    shake.t = -9; shake.amp = 0;
  }
  function vfxPush(o) {
    vfx.push(o);
    if (vfx.length > 340) { vfx.splice(0, vfx.length - 340); }
  }
  function addShake(at, amp) { shake.t = visNow() + at; shake.amp = Math.max(shake.amp, amp); }

  /* v837 — 도술 열 좌표: 열은 캔버스 가운데 기준 좌우 균형(0, -1, +1, -2, +2…)으로 놓고,
     같은 열 안의 줄은 아래(row 0)에서 위(row 5)로 16px 간격 — 숫자가 겹치지 않습니다. */
  function visFloatColX(slot) {
    var lim = VIS_FCOL_HW + 2;
    return clamp(cssW / 2 + slot * VIS_FCOL_GAP, lim, Math.max(lim, cssW - lim));
  }
  function visFloatColY(row) { return VIS_FCOL_TOP + (VIS_FCOL_MAX - 1 - row) * VIS_FCOL_ROW_H; }
  function visFloatColPrune(now) {
    for (var i = floatCols.length - 1; i >= 0; i--) {
      var c = floatCols[i], live = 0;
      for (var k = c.items.length - 1; k >= 0; k--) {
        if (now - c.items[k].t0 > c.items[k].dur) { c.items.splice(k, 1); }
        else { live += 1; }
      }
      if (!live) { floatCols.splice(i, 1); }   /* 숫자가 모두 사라진 열은 해제 → 다음 도술이 자리를 재사용 */
    }
  }
  function visFloatColFor(key, now) {
    visFloatColPrune(now);
    var i, c;
    for (i = 0; i < floatCols.length; i++) { if (floatCols[i].key === key) { return floatCols[i]; } }
    var used = {}, maxAbs = Math.max(0, Math.floor((cssW / 2 - VIS_FCOL_HW - 2) / VIS_FCOL_GAP));
    for (i = 0; i < floatCols.length; i++) { used[floatCols[i].slot] = 1; }
    var order = [0, -1, 1, -2, 2, -3, 3];
    for (i = 0; i < order.length; i++) {
      var s = order[i];
      if (Math.abs(s) <= maxAbs && !used[s]) {
        c = { key: key, slot: s, nextRow: 0, items: [] };
        floatCols.push(c);
        return c;
      }
    }
    return null;
  }
  function hexBright(h) {
    var c = hexToRgb(h);
    return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  }
  /* 숫자 색 — 치명타는 기존대로 굵은 주홍 + 밝은 외곽선, 일반은 선명한 도술색(어두우면 밝은 보조색) + 어두운 외곽선 */
  function visFloatStyle(rowKey, crit) {
    if (crit) { return { fill: '#c0391e', stroke: 'rgba(255,244,214,0.98)' }; }
    var fill;
    if (rowKey === 'basic') { fill = '#c8932d'; }
    else if (rowKey === 'dot') { fill = '#c97a45'; }
    else {
      var pal = skillPal(rowKey);
      fill = pal[0];
      if (hexBright(fill) < 0.5) { fill = pal[1] || '#eaf4ff'; }
      if (hexBright(fill) < 0.5) { fill = '#eaf4ff'; }
    }
    return { fill: fill, stroke: 'rgba(22,26,38,0.86)' };
  }
  /* 피해 숫자 — v837: 몹 자리에서 제각각 튀지 않고, 도술(skillKey)마다 한 세로 열에 차곡차곡 쌓습니다 */
  function visDamage(m, dmg, crit, rowKey, isDot) {
    if (!VFX_ON || !sim) { return; }
    var now = visNow();
    var dm = visMob[m.id];
    /* v872 — 몹 피격 시각 넉백 제거: kx·ky 는 0 으로 고정(그리기 오프셋 없음) · 피격 반짝임(hitT)만 유지 */
    if (!dm) { dm = visMob[m.id] = { hitT: -9, kx: 0, ky: 0, spawnT: now, alive: true }; }
    dm.kx = 0; dm.ky = 0;
    dm.hitT = now;
    var stl = visFloatStyle(rowKey, crit);
    var key = String(rowKey);
    var f = { t0: now, dur: crit ? 1.0 : 0.85, v: dmg, crit: !!crit, dot: !!isDot, heal: false, col: stl.fill, stroke: stl.stroke, key: key };
    var c = visFloatColFor(key, now);
    if (c) {
      var row = c.nextRow;
      c.nextRow = (c.nextRow + 1) % VIS_FCOL_MAX;
      for (var k = c.items.length - 1; k >= 0; k--) {
        if (c.items[k].row === row) {
          /* 열이 가득 차 같은 줄을 다시 쓰면 그 줄의 오래된 숫자는 치우고 새 숫자를 넣습니다 */
          var oi = floats.indexOf(c.items[k]);
          if (oi >= 0) { floats.splice(oi, 1); }
          c.items.splice(k, 1);
        }
      }
      f.slot = c.slot; f.row = row;
      c.items.push(f);
    } else {
      /* 열 자리가 없을 때만(드묾) 몹 자리 기준 기존 배치 */
      f.wx = m.x; f.wy = m.y;
    }
    floats.push(f);
    if (floats.length > 72) { floats.splice(0, floats.length - 72); }
  }
  /* v811 — 귀환 시 대상이 없어도 복귀 폭발 연출 */
  function visReturnFx(rp, oldP) {
    if (!VFX_ON || !sim) { return; }
    var now = visNow(), pal = skillPal(1090061), col = pal[0], col2 = pal[1];
    vfxPush({ k: 'ghostDash', x1: oldP.x, y1: oldP.y, x2: rp.x, y2: rp.y, t0: now, dur: 0.34, col: col, col2: col2, sub: 'eclipse' });
    vfxPush({ k: 'eclipse', x: rp.x, y: rp.y, lift: 0.2, r: 2.5, m: 1, t0: now, dur: 0.62, col: col, col2: col2 });
    vfxPush({ k: 'wardPulse', x: rp.x, y: rp.y, r: 2.5, thin: true, m: 1, t0: now, dur: 0.44, col: col, col2: col2 });
    vfxPush({ k: 'landShock', x: rp.x, y: rp.y, r: 1.1, t0: now, dur: 0.46, col: col, col2: col2 });
    vfxPush({ k: 'teleportPuff', x: rp.x, y: rp.y, t0: now, dur: 0.3, col: col, col2: col2 });
    if (!sim.stats.rows[1090061]) { sim.stats.rows[1090061] = { id: 1090061, name: skillName(1090061) || '귀환', st: 'dash', casts: 0, hits: 0, crits: 0, dmg: 0, kills: 0, dot: 0 }; }
    sim.stats.rows[1090061].casts += 1;
    visP.dashAnim = { t0: now, x0: oldP.x, y0: oldP.y, x1: rp.x, y1: rp.y };
  }
  function visHeal(got) {
    if (!VFX_ON || !sim || !(got > 0)) { return; }
    var now = visNow(), P = sim.player;
    floats.push({ t0: now, dur: 0.8, wx: P.x, wy: P.y - 0.1, v: got, crit: false, dot: false, heal: true, col: '#2f8a4a' });
    if (floats.length > 72) { floats.splice(0, floats.length - 72); }
    vfxPush({ k: 'healPlus', x: P.x, y: P.y, t0: now, dur: 0.7, seed: Math.random() * 6 });
  }
  function visHurt(amt) {
    if (!VFX_ON || !(amt > 0)) { return; }
    visP.hurtT = visNow();
  }
  function visBasic(tgt) {
    if (!VFX_ON || !sim || !tgt) { return; }
    var now = visNow(), P = sim.player;
    var col = '#c8932d', col2 = '#fff0c0';
    vfxPush({ k: 'proj', sub: 'arrow', ax: P.x, ay: P.y, bx: tgt.x, by: tgt.y, lift: 0.95, liftTo: 0.62, t0: now, dur: 0.16, col: col, col2: col2 });
    vfxPush({ k: 'impact', x: tgt.x, y: tgt.y, lift: 0.62, r: 0.5, soft: true, t0: now + 0.12, dur: 0.24, col: col, col2: col2 });
    vfxPush({ k: 'tick', x: tgt.x, y: tgt.y, lift: 0.62, seed: 2, t0: now + 0.12, dur: 0.2, col: col, col2: col2 });
    visP.shootT = now;
  }

  /* v834 — 쌍검 가르기(1090030)·연계 재돌진(1090031) 연출 예약(실제 인게임 영상 기준)
     ① 쌍검 발도 ② 관통 돌진·하얀/회백색 잔상 실루엣 ③ 직선 사선 검기 섬광 + 피격 지점 작은 섬광 + 도착 푸른 실루엣
     ④ 도착 지점 원형(반원) 베기 링 ⑤ 푸른 실루엣 자세 유지 ⑥ 흰색·주황빛 세로 해제 섬광 */
  function twinBladeSeq(now, id, x0, y0, x1, y1, hitPts, winSec) {
    var pal = skillPal(id), col = pal[0], col2 = pal[1];
    var dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    function add(t, dur, o) {
      o.t0 = now + Math.max(0, t); o.dur = Math.max(0.05, dur);
      if (o.col == null) { o.col = col; }
      if (o.col2 == null) { o.col2 = col2; }
      vfxPush(o);
    }
    /* ① 쌍검 발도 — 캐릭터 앞 양손에 빛나는 하늘빛·흰색 쌍검 */
    add(TWIN_T.draw, TWIN_T.drawDur, { k: 'twinDraw', x: x0, y: y0, lift: 0.62, ang: Math.atan2(dy, dx) });
    /* ② 관통 돌진 — 출발 자리와 경로 위에 남는 하얀/회백색 잔상 실루엣 */
    for (var g = 0; g < 3; g++) {
      var gt = g / 2;
      add(TWIN_T.dash + g * 0.035, 0.44 - g * 0.06, { k: 'ghostStep', x: x0 + dx * gt * 0.82, y: y0 + dy * gt * 0.82, white: true, col: '#e6eef4', col2: '#ffffff' });
    }
    /* ③ 관통 섬광 — 지나온 직선 경로에 흰색·하늘색 사선 검기 여러 줄이 동시에 번쩍 + 경로 잔상은 서서히 페이드아웃 */
    add(TWIN_T.pass, TWIN_T.passDur, { k: 'twinSlashLines', x1: x0, y1: y0, x2: x1, y2: y1, lift: 0.55 });
    add(TWIN_T.pass, 0.58, { k: 'twinPathFade', x1: x0, y1: y0, x2: x1, y2: y1, lift: 0.55 });
    for (var i = 0; i < hitPts.length && i < 6; i++) {
      var hp = hitPts[i];
      add(TWIN_T.pass + i * 0.015, 0.24, { k: 'impact', x: hp.x, y: hp.y, lift: 0.62, r: 0.72 });
      add(TWIN_T.pass + i * 0.02, 0.16, { k: 'tick', x: hp.x, y: hp.y, lift: 0.62, seed: i });
    }
    /* ④ 도착 지점을 중심으로 넓은 가로 원형(반원) 베기 링 */
    add(TWIN_T.ring, TWIN_T.ringDur, { k: 'twinRing', x: x1, y: y1, lift: 0.42, r: 2.35 });
    /* ⑥ 흰색·주황빛 세로 해제 섬광 */
    add(TWIN_T.flash, TWIN_T.flashDur, { k: 'twinFlash', x: x1, y: y1, lift: 0.55, r: 1.5, col: '#ffb066', col2: '#fff6e6' });
    /* ⑤ 푸른 실루엣은 도착(0.18)부터 해제 섬광 직전(0.78)까지 — drawPlayer 가 이 구간에 푸른 실루엣으로 그립니다 */
    visP.twinHold = { t0: now + TWIN_T.hold0, until: now + TWIN_T.hold1, x: x1, y: y1 };
    /* 이동 연출은 발도가 끝나는 0.08초에 출발해 0.18초에 도착 · sim 이동 확정(v832 마지막 타격 뒤)까지 도착 자리를 유지 */
    visP.dashAnim = { t0: now, x0: x0, y0: y0, x1: x1, y1: y1, delay: TWIN_T.dash, dur: TWIN_T.dashDur, win: Math.max(0.86, winSec || 0) };
  }

  /* 시전 시작 — 마법진·공격 모션·(공격 없는 버프 도술) 오라 */
  function visCastStart(e, tgt, isHeal) {
    if (!VFX_ON || !sim) { return; }
    var now = visNow();
    var pal = skillPal(e.id);
    var fx = skillFxOf(e.id);
    var hc = hitCountOf(e.hg);
    var pat = patternFor(e.id, fx[0], fx[1], hc);
    var P = sim.player;
    var tx = tgt ? tgt.x : P.x, ty = tgt ? tgt.y : P.y;
    var ct = Math.max(0.05, e.ct || 0.2);
    visP.cast = {
      t0: now, ct: ct, id: e.id, pat: pat, form: fx[0], sub: fx[1], col: pal[0], col2: pal[1], heal: !!isHeal,
      tx: tx, ty: ty, wind: clamp(ct * 0.7 + 0.12, 0.16, 0.62), animDur: clamp(ct * 0.7 + 0.12, 0.16, 0.62) + 0.42
    };
    /* v834 — 쌍검 가르기(1090030): 실제 인게임 영상 기준 1~6번 연출을 시전 시작과 함께 예약합니다.
       (연계 재돌진 1090031 은 visSkillHit 의 연계 시전 시점에서 같은 twinBladeSeq 로 예약 — 1타 시작 약 1.0초 뒤 반복)
       타격 판정·이동 확정(v832 hitOne)은 그대로 두고 연출만 바꿉니다. */
    if (e.id !== 1090030 && e.id !== 1090031) { visP.twinHold = null; }
    if (e.id === 1090030 && !isHeal) {
      var tgP0 = (sim.targetId != null) ? mobById(sim.targetId) : null;
      if (!tgP0 || !tgP0.alive) { tgP0 = nearestAlive(P.x, P.y); }
      if (tgP0) {
        var pdx = tgP0.x - P.x, pdy = tgP0.y - P.y, pdl = Math.hypot(pdx, pdy) || 1;
        var pux = pdx / pdl, puy = pdy / pdl;
        var pde = clampArena(P.x + pux * 6, P.y + puy * 6);
        var pts0 = [];
        var tlist0 = pickTargets(0, 0, pux, puy, e.aoe, (e.aoe && e.aoe[6]) ? e.aoe[6] : 0, false);
        for (var pi0 = 0; pi0 < tlist0.length && pi0 < 6; pi0++) { pts0.push({ x: tlist0[pi0].x, y: tlist0[pi0].y }); }
        twinBladeSeq(now, 1090030, P.x, P.y, pde.x, pde.y, pts0, Math.max(TWIN_T.total + 0.06, ct + 0.22));
      }
    }
    if (isHeal) {
      vfxPush({ k: 'groundRing', x: P.x, y: P.y, r: 1.4, t0: now + 0.05, dur: 0.6, col: '#4fa85e', col2: '#ffffff' });
      vfxPush({ k: 'aura', x: P.x, y: P.y, t0: now + 0.05, dur: 1.1, col: '#4fa85e', col2: '#e8ffd8', sub: 'heal' });
      /* v811 — 생명의 축복: 0.8초 잠깐 번쩍 퍼졌다 사라지는 회복 장판 (3초 유지 X) */
      if (e.id === 1120030) {
        vfxPush({ k: 'groundRing', x: P.x, y: P.y, r: 5, m: 1, t0: now + 0.05, dur: 0.8, col: pal[0], col2: pal[1] });
        vfxPush({ k: 'wardPulse', x: P.x, y: P.y, r: 5, thin: true, m: 1, t0: now + 0.05, dur: 0.8, col: pal[0], col2: pal[1] });
      }
      return;
    }
    if (e.id === BLADES.id) {
      /* v812 — 회전하는 칼날: 클라 그래프 실측 7.0초 동안 캐릭터(px,py)를 중심으로 따라 도는 칼날 이펙트 */
      vfxPush({ k: 'blades', follow: true, x: P.x, y: P.y, lift: 0.3, r: BLADES.r, m: 1, t0: now, dur: BLADES.dur, col: pal[0], col2: pal[1] });
      vfxPush({ k: 'groundRing', follow: true, x: P.x, y: P.y, r: BLADES.r, m: 1, t0: now + BLADES.start, dur: 0.55, col: pal[0], col2: pal[1] });
    }
    if (hc === 0 && !(e.ch && e.chainOn)) {
      /* 공격 타격이 없는 버프/오라/회피 도술 — 몸 주변 빛 */
      var at = Math.min(0.42, ct * 0.8);
      vfxPush({ k: 'aura', x: P.x, y: P.y, t0: now + at, dur: 1.25, col: pal[0], col2: pal[1], sub: fx[1] });
      vfxPush({ k: 'groundRing', x: P.x, y: P.y, r: 1.25, t0: now + at, dur: 0.6, col: pal[0], col2: pal[1] });
    }
  }

  /* 장판(지대) 생성·틱 연출 */
  function visZoneCast(z) {
    if (!VFX_ON || !z) { return; }
    var now = visNow();
    var pal = skillPal(z.e.id);
    var fx = skillFxOf(z.e.id);
    vfxPush({ k: 'wardPulse', x: z.x, y: z.y, r: z.shape === 'c' ? z.r : 0, w: z.w, l: z.l, m: 1, t0: now, dur: 0.5, col: pal[0], col2: pal[1] });
    if (z.shape === 'c') { vfxPush({ k: 'circleGlow', x: z.x, y: z.y, r: z.r, m: 1, t0: now, dur: 0.95, col: pal[0], col2: pal[1] }); }
    /* v809 — 시안처럼 신식(흡입) 도술은 장판 중심으로 빨려 들어오는 소용돌이를 그립니다 */
    var pvz = previewItem(z.e.id);
    if (pvz && pvz.beh && pvz.beh.pull) {
      vfxPush({ k: 'suction', x: z.x, y: z.y, r: z.r || 2, m: 1, t0: now + 0.1, dur: 0.85, col: pal[0], col2: pal[1] });
    }
    if (fx[0] === 'burst') {
      vfxPush({ k: 'explosion', x: z.x, y: z.y, lift: 0.3, r: z.r || 2, sub: fx[1] === 'bigexplosion' ? 'big' : 'dark', m: 1, t0: now, dur: 0.62, col: pal[0], col2: pal[1] });
      addShake(0, 6);
    } else if (fx[0] === 'ground' && fx[1] === 'spears') {
      vfxPush({ k: 'spears', x: z.x, y: z.y, r: z.r || 2, sub: fx[2] === 'ice' ? 'ice' : 'navy', seed: 0, m: 1, t0: now, dur: 0.5, col: pal[0], col2: pal[1] });
    } else if (fx[0] === 'spiral') {
      vfxPush({ k: 'spiral', x: z.x, y: z.y, r: z.r || 3, m: 1, t0: now, dur: 0.9, col: pal[0], col2: pal[1] });
    }
  }
  function visZoneTick(z, n) {
    if (!VFX_ON || !n) { return; }
    var now = visNow();
    var pal = skillPal(z.e.id);
    vfxPush({ k: 'wardPulse', x: z.x, y: z.y, r: z.shape === 'c' ? z.r : 0, w: z.w, l: z.l, thin: true, m: 1, t0: now, dur: 0.38, col: pal[0], col2: pal[1] });
  }

  /* v809 — 타격 파티클: 시안(fireHit)처럼 맞는 자리에서 도술 색 불티·파편이 튀고 잠깐 떠오릅니다 */
  function fxBurst(at, x, y, kind, col, n) {
    FX_BURSTS.push({ at: at, x: x, y: y, kind: kind, col: col, n: n || 6 });
    if (FX_BURSTS.length > 180) { FX_BURSTS.splice(0, FX_BURSTS.length - 180); }
  }
  function fxBurstKind(it, elem, form, sub) {
    if (form === 'ink') { return 'ink'; }
    if (elem === 'ice' || sub === 'triple') { return 'shard'; }
    if (elem === 'fire' || elem === 'ghostfire' || form === 'meteor') { return 'ember'; }
    if (form === 'ward' || form === 'aura' || form === 'lantern') { return 'mote'; }
    if (elem === 'earth') { return 'dust'; }
    return 'spark';
  }
  function fxSpawnBurst(b) {
    for (var i = 0; i < b.n; i++) {
      var a = Math.random() * TAU, sp = b.kind === 'spark' ? rnd(1.8, 4.6) : rnd(0.5, 2.4);
      FX_PARTS.push({
        x: b.x + rnd(-0.16, 0.16), y: b.y + rnd(-0.12, 0.12),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.75 - (b.kind === 'ember' ? rnd(0.4, 1.4) : 0.3),
        g: b.kind === 'ember' ? -0.4 : (b.kind === 'mote' ? 0 : 3.0),
        life: rnd(0.28, 0.6), age: 0,
        size: b.kind === 'shard' ? rnd(4.5, 7.5) : ((b.kind === 'mote' || b.kind === 'ember') ? rnd(3.2, 5.4) : rnd(3.6, 5.8)),
        col: b.col, kind: b.kind, rot: rnd(0, TAU), vr: rnd(-8, 8)
      });
    }
    if (FX_PARTS.length > 300) { FX_PARTS.splice(0, FX_PARTS.length - 300); }
  }
  function updateFxParts(now, dt) {
    for (var i = FX_BURSTS.length - 1; i >= 0; i--) {
      if (FX_BURSTS[i].at <= now) { fxSpawnBurst(FX_BURSTS[i]); FX_BURSTS.splice(i, 1); }
    }
    for (var j = FX_PARTS.length - 1; j >= 0; j--) {
      var p = FX_PARTS[j];
      p.age += dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.age >= p.life) { FX_PARTS.splice(j, 1); }
    }
  }
  function drawFxParts() {
    for (var i = 0; i < FX_PARTS.length; i++) {
      var p = FX_PARTS[i], k = 1 - p.age / p.life; if (k <= 0) { continue; }
      var X = PX(p.x), Y = PY(p.y);
      ctx.save();
      ctx.globalAlpha = clamp(k > 0.5 ? 1 : k * 2, 0, 1);
      if (p.kind === 'spark') {
        var len = p.size * 1.8, v = Math.hypot(p.vx, p.vy) || 1;
        ctx.strokeStyle = p.col; ctx.lineWidth = Math.max(1.6, p.size * 0.5); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X - p.vx / v * len, Y - p.vy / v * len); ctx.stroke();
      } else if (p.kind === 'shard') {
        ctx.translate(X, Y); ctx.rotate(p.rot); ctx.fillStyle = p.col;
        ctx.beginPath(); ctx.moveTo(p.size, 0); ctx.lineTo(0, -p.size * 0.55); ctx.lineTo(-p.size * 0.7, 0); ctx.lineTo(0, p.size * 0.55); ctx.closePath(); ctx.fill();
      } else if (p.kind === 'ink') {
        ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(X, Y, p.size * 0.62, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(X + p.size * 0.5, Y - p.size * 0.3, p.size * 0.3, 0, TAU); ctx.fill();
      } else if (p.kind === 'dust') {
        ctx.fillStyle = p.col; ctx.globalAlpha *= 0.45;
        ctx.beginPath(); ctx.arc(X, Y, p.size * 1.1, 0, TAU); ctx.fill();
      } else {
        ctx.fillStyle = p.col;
        ctx.beginPath(); ctx.arc(X, Y, p.size * 0.55, 0, TAU); ctx.fill();
        ctx.globalAlpha *= 0.35; ctx.beginPath(); ctx.arc(X, Y, p.size * 1.25, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }

  /* 도술 타격 순간의 이펙트 — 도술 126종 form/sub/고유색으로 연출 결정 */
  function visSkillHit(e, isChain, hg, aoe, targets, ax, ay, dx, dy, dashEnd) {
    if (!VFX_ON || !sim) { return; }
    var now = visNow();
    var P = sim.player;
    var src = (isChain && e.ch) ? e.ch : e;
    var id = (isChain && e.ch) ? e.ch.id : e.id;
    var fx = skillFxOf(id);
    var form = fx[0], sub = fx[1], elem = fx[2];
    var pal = skillPal(id), col = pal[0], col2 = pal[1];
    var hc = hitCountOf(hg);
    var pat = patternFor(id, form, sub, hc);
    var style = e.st;
    var name = skillName(id) || '';
    var body = 0.62;
    /* 실제 타격 영역(클라 그래프 · pickTargets 와 같은 계산) */
    var selfC = isSelfCentered(id);
    var area = null;
    if (aoe) {
      if (aoe[0] === 'c') {
        /* v812 — 자기 중심 도술은 캐릭터(px,py) 중심, 그 외는 지정 지점(ax,ay) 중심 */
        var cx, cy, offA = aoe[4] || 0;
        if (selfC) { cx = P.x + (dx || 0) * offA; cy = P.y + (dy || 0) * offA; }
        else { cx = ax + (dx || 0) * offA; cy = ay + (dy || 0) * offA; }
        area = { shape: 'c', x: cx, y: cy, r: aoe[1] || 1.5 };
      } else {
        var ox = P.x + dx * (aoe[4] || 0), oy = P.y + dy * (aoe[4] || 0);
        area = { shape: 'r', x: ox, y: oy, w: aoe[2] || 1, l: aoe[3] || 1 };
      }
    }
    var tg = targets[0];
    var tx = area ? area.x : tg.x, ty = area ? area.y : tg.y;
    var far = Math.max(1.2, Math.hypot(tg.x - P.x, tg.y - P.y));
    var dirA = Math.atan2(tg.y - P.y, tg.x - P.x);
    var R = area ? (area.shape === 'c' ? area.r : Math.max(area.w, area.l) / 2) : 0.9;
    var caster = { x: P.x, y: P.y };
    function add(t, dur, o) {
      o.t0 = now + Math.max(0, t); o.dur = Math.max(0.06, dur);
      if (o.col == null) { o.col = col; }
      if (o.col2 == null) { o.col2 = col2; }
      vfx.push(o);
    }
    var hitT = 0, i, t, gap, spread;

    if (form === 'melee' || form === 'venom') {
      gap = fastGap(hc); spread = gap * Math.max(0, hc - 1);
      for (i = 0; i < hc; i++) {
        t = i * gap;
        var isStab = (sub === 'thrust') || /찌르기|기습|관통/.test(name);
        var isHeavy = (sub === 'heavy' || sub === 'shield' || style === 'smash' || style === 'control');
        if (pat === 'single' || pat === 'lunge') {
          if (isStab) {
            add(t - 0.02, 0.36, { k: 'stab', x1: caster.x, y1: caster.y, x2: tg.x, y2: tg.y, lift: body, big: isHeavy || pat === 'lunge' });
            add(t, 0.36, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: pat === 'lunge' ? 1.15 : 0.95 });
            add(t, 0.5, { k: 'groundRing', x: tg.x, y: tg.y, r: pat === 'lunge' ? 1.0 : 0.8 });
          } else {
            var R1 = isHeavy ? 1.16 : 0.92, wd1 = isHeavy ? 11.5 : 8;
            add(t - 0.02, 0.36, { k: 'singleSlash', x: tg.x, y: tg.y, lift: body, ang: dirA + rnd(-0.08, 0.08), R: R1, wid: wd1 });
            add(t, 0.34, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: isHeavy ? 1.18 : 0.88 });
            add(t, 0.5, { k: 'groundRing', x: tg.x, y: tg.y, r: isHeavy ? 1.12 : 0.82 });
            if (isHeavy) { add(t + 0.03, 0.34, { k: 'shockLines', x: tg.x, y: tg.y, lift: body, r: 1.4, n: 8 }); }
          }
          if (pat === 'lunge') { add(t - 0.2, 0.3, { k: 'teleportPuff', x: caster.x, y: caster.y }); add(t + 0.06, 0.4, { k: 'landShock', x: tg.x, y: tg.y, r: 0.95 }); add(t + 0.05, 0.42, { k: 'dustPuff', x: tg.x, y: tg.y, lift: 0 }); }
        } else if (pat === 'double') {
          var side = i % 2 === 0 ? -1 : 1;
          add(t - 0.05, 0.3, { k: 'ghostStep', x: caster.x + side * 0.28, y: caster.y, lift: 0 });
          add(t - 0.02, 0.3, { k: 'slash', x: tg.x, y: tg.y, lift: body, ang: dirA + side * 0.46, R: 0.94, wid: 7.5, n: 1 });
          add(t - 0.02, 0.24, { k: 'thrust', x1: caster.x, y1: caster.y, x2: tg.x + side * 0.2, y2: tg.y, lift: body, thin: true });
          add(t, 0.26, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.68 });
        } else if (pat === 'triple') {
          if (i === 0) { add(t - 0.03, Math.max(0.46, spread + 0.4), { k: 'tripleFan', x1: caster.x, y1: caster.y, x2: tg.x, y2: tg.y, lift: body, spreadA: 0.42 }); }
          add(t - 0.02, 0.28, { k: 'thrust', x1: caster.x, y1: caster.y, x2: tg.x + (i - 1) * 0.24, y2: tg.y, lift: body, thin: true });
          add(t, 0.28, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.62 });
        } else if (pat === 'flurry') {
          if (i === 0) { add(t - 0.04, spread + 0.44, { k: 'flurry', x: tg.x, y: tg.y, lift: body, r: 1.0, n: Math.min(10, Math.max(5, hc + 2)), seed: id % 97, punch: sub === 'punch' }); }
          add(t - 0.02, 0.22, { k: 'slash', x: tg.x + rnd(-0.12, 0.12), y: tg.y, lift: body, ang: rnd(0, TAU), R: 0.78, wid: 5.2, n: 1, ghosty: true });
          add(t, 0.22, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.55, soft: sub === 'punch' });
        } else if (pat === 'cross') {
          if (i === 0) { add(t - 0.03, 0.44, { k: 'cross', x: tg.x, y: tg.y, lift: body, r: 1.0, ang: rnd(0, 0.35), wid: 7.5 }); }
          if (i === 1 || hc === 1) { add(t - 0.01, 0.36, { k: 'singleSlash', x: tg.x, y: tg.y, lift: body, ang: dirA + (i ? -0.5 : 0.5), R: 0.84, wid: 6.5 }); }
          add(t, 0.3, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.82 });
        } else if (pat === 'spin') {
          /* v811 — 휩쓸어 베기(1090020): 무리 한가운데로 돌진해 도착한 위치 중심(r=3m)에서 회전 검기 2회 */
          var spAt = (dashEnd && area && area.shape === 'c') ? dashEnd : caster;
          var sR = (area && area.shape === 'c') ? Math.max(1.0, R) : Math.max(1.15, far * 0.78);
          add(t - 0.03, 0.46, { k: 'spinRing', x: spAt.x, y: spAt.y, lift: 0.35, r: sR, dir: i % 2 ? -1 : 1, m: 1 });
          add(t, 0.26, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.68 });
        } else if (sub === 'arc' || sub === 'fan') {
          add(t - 0.02, 0.3, { k: 'slash', x: tg.x, y: tg.y, lift: body, ang: dirA + rnd(-0.35, 0.35), R: 0.82, wid: sub === 'fan' ? 6 : 6.5, n: sub === 'fan' ? 3 : 1 });
          add(t, 0.26, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.7 });
        } else if (sub === 'heavy') {
          add(t - 0.02, 0.34, { k: 'singleSlash', x: tg.x, y: tg.y, lift: body, ang: dirA + rnd(-0.2, 0.2), R: 1.02, wid: 10.5 });
          add(t, 0.32, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 1.05 });
          add(t, 0.45, { k: 'groundRing', x: tg.x, y: tg.y, r: 0.9 });
        } else if (sub === 'punch') {
          add(t - 0.01, 0.26, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.68 });
          add(t - 0.01, 0.3, { k: 'slash', x: tg.x, y: tg.y, lift: body, ang: rnd(0, TAU), R: 0.42, wid: 4, n: 1 });
        } else if (sub === 'shield') {
          add(t - 0.02, 0.3, { k: 'slash', x: tg.x, y: tg.y, lift: body, ang: dirA, R: 0.7, wid: 10, n: 1 });
          add(t, 0.32, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.8 });
          add(t, 0.4, { k: 'wardPulse', x: tg.x, y: tg.y, r: 0.8 });
        } else {
          add(t - 0.02, 0.28, { k: 'slash', x: tg.x, y: tg.y, lift: body, ang: dirA, R: 0.8, wid: 6, n: 1 });
          add(t, 0.24, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.6 });
        }
        /* v812 — 자기 중심 원형 베기(회전 난격·올려치기·크게 베기·돌풍 강격·방패 내려찍기·회전 일격·지진 등):
           캐릭터(area.x,area.y) 중심 범위 링과 범위 안 모든 대상 타격 표시 */
        if (selfC && area && area.shape === 'c') {
          if (i === 0 && pat !== 'spin') { add(t - 0.02, 0.5, { k: 'groundRing', x: area.x, y: area.y, r: R, m: 1 }); }
          for (var tmi = 1; tmi < targets.length && tmi < 8; tmi++) {
            add(t, 0.26, { k: 'impact', x: targets[tmi].x, y: targets[tmi].y, lift: body, r: 0.62, soft: true });
            add(t, 0.16, { k: 'tick', x: targets[tmi].x, y: targets[tmi].y, lift: body, seed: i + tmi });
          }
        }
        add(t, 0.16, { k: 'tick', x: tg.x, y: tg.y, lift: body, seed: i });
      }
      hitT = spread;
    } else if (form === 'ink') {
      var inkBig = (sub === 'heavy' || sub === 'ult');
      gap = fastGap(hc); spread = gap * Math.max(0, hc - 1);
      for (i = 0; i < hc; i++) {
        t = i * gap;
        add(t - 0.02, inkBig ? 0.42 : 0.32, { k: 'ink', x1: caster.x, y1: caster.y, x2: tg.x, y2: tg.y, lift: body, big: inkBig, ang: rnd(-0.8, 0.8) });
        add(t, 0.28, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: inkBig ? 1.0 : 0.7 });
        add(t, 0.16, { k: 'tick', x: tg.x, y: tg.y, lift: body, seed: i });
      }
      if (inkBig) { add(spread + 0.06, 0.55, { k: 'inkSplash', x: tg.x, y: tg.y, lift: 0.45, r: 1.25 }); }
      hitT = spread;
    } else if (form === 'projectile') {
      gap = fastGap(hc); spread = gap * Math.max(0, hc - 1);
      var travel = 0.13 + 0.024 * far;
      for (i = 0; i < hc; i++) {
        t = travel + i * gap;
        add(i * gap * 0.5, travel, { k: 'proj', sub: sub, ax: caster.x, ay: caster.y, bx: tg.x + rnd(-0.08, 0.08), by: tg.y + rnd(-0.06, 0.06), lift: 0.95, liftTo: body });
        if (sub === 'boomarrow') { add(t, 0.5, { k: 'explosion', x: tg.x, y: tg.y, lift: body, r: 1.4, sub: 'small', col: ELEM_PAL.fire[0], col2: ELEM_PAL.fire[1] }); add(t, 0.45, { k: 'groundRing', x: tg.x, y: tg.y, r: 1.4, col: ELEM_PAL.fire[0] }); }
        else if (sub === 'fireball') { add(t, 0.5, { k: 'explosion', x: tg.x, y: tg.y, lift: body, r: Math.max(1.0, area ? R : 1), sub: 'fire', col: ELEM_PAL.fire[0], col2: ELEM_PAL.fire[1], m: 1 }); }
        else if (sub === 'icearrow') { add(t, 0.36, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.75, col: ELEM_PAL.ice[0], col2: ELEM_PAL.ice[1] }); add(t, 0.4, { k: 'groundRing', x: tg.x, y: tg.y, r: Math.max(0.7, R), col: ELEM_PAL.ice[0], col2: ELEM_PAL.ice[1] }); }
        else if (sub === 'orb') { add(t, 0.42, { k: 'explosion', x: tg.x, y: tg.y, lift: body, r: 0.95, sub: 'dark', col: ELEM_PAL.dark[0], col2: ELEM_PAL.dark[1] }); }
        else if (sub === 'card') { add(t, 0.36, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.62 }); add(t, 0.5, { k: 'wardPulse', x: tg.x, y: tg.y, r: 0.7 }); }
        else if (sub === 'ghost') { add(t, 0.42, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.7 }); add(t, 0.45, { k: 'wardPulse', x: tg.x, y: tg.y, r: 0.7 }); }
        else if (sub === 'pierce') { add(t, 0.34, { k: 'line', x1: caster.x, y1: caster.y, x2: tg.x * 1.25 - caster.x * 0.25, y2: tg.y, lift: 0.85, w: 3.2 }); add(t, 0.28, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.72 }); }
        else if (sub === 'aimed') { add(t, 0.4, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.95 }); add(t, 0.4, { k: 'line', x1: caster.x, y1: caster.y, x2: tg.x, y2: tg.y, lift: 0.85, w: 2.2 }); }
        else { add(t, 0.26, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.55 }); }
        add(t, 0.16, { k: 'tick', x: tg.x, y: tg.y, lift: body, seed: i });
      }
      hitT = travel + spread;
    } else if (form === 'meteor') {
      /* v870 — 하늘의 심판(1070050) 메테오 원·폭발·그을음 반경을 실제 판정 반경 r × M 에 정확히 맞춥니다.
         (v809 의 FX_ZOOM 1.5배를 타면 6돌 r=6m 가 9m 원으로 그려져 "범위가 저렇게 넓은데"로 보였습니다 · m:1 이면 MFX 대신 M 사용) */
      var warn = 0.5, fall = 0.22, gapM = hc > 1 ? 0.075 : 0;
      var lastHit = warn + fall + Math.max(0, hc - 1) * gapM;
      add(0, lastHit + 0.02, { k: 'meteorWarn', x: tx, y: ty, r: R, n: hc, id: id, m: 1 });
      for (i = 0; i < hc; i++) {
        var launch = i * gapM, th = launch + warn + fall, mLast = (i === hc - 1);
        var moff = hc > 1 ? (i % 2 ? 0.34 : -0.34) * (i === 0 ? 0.4 : 1) : 0, moY = (i % 3 - 1) * 0.16;
        var mr = R * (hc > 1 ? (mLast ? 0.88 : 0.6) : 1);
        add(launch + warn, fall + 0.03, { k: 'meteorFall', x: tx + moff * 0.55, y: ty + moY, r: R, big: hc > 1 });
        add(th, 0.66, { k: 'explosion', x: tx + moff, y: ty + moY, lift: 0.25, r: mr, sub: 'meteor', col2: '#ffb85c', m: 1 });
        add(th, 0.74, { k: 'groundRing', x: tx + moff, y: ty + moY, r: mr * 1.08, m: 1 });
        if (mLast) { add(th + 0.05, 1.05, { k: 'scorch', x: tx, y: ty, r: R, m: 1 }); addShake(th, hc > 1 ? 6 : 4); }
      }
      hitT = lastHit;
    } else if (form === 'skyfall') {
      gap = fastGap(hc);
      for (i = 0; i < hc; i++) {
        t = 0.42 + i * gap;
        if (sub === 'bolt') {
          add(t - 0.04, 0.3, { k: 'bolt', x: tx + rnd(-0.3, 0.3), y: ty });
          add(t, 0.4, { k: 'explosion', x: tx, y: ty, lift: 0.25, r: R, sub: 'lightning', m: 1 });
          add(t, 0.5, { k: 'groundRing', x: tx, y: ty, r: R, m: 1 });
        } else if (sub === 'storm') {
          for (var k3 = 0; k3 < 3; k3++) { var aa3 = rnd(0, TAU), rr3 = Math.sqrt(Math.random()) * R * 0.8; add(t - 0.04 - k3 * 0.05, 0.26, { k: 'bolt', x: tx + Math.cos(aa3) * rr3, y: ty + Math.sin(aa3) * rr3 }); }
          add(t, 0.4, { k: 'explosion', x: tx, y: ty, lift: 0.25, r: Math.max(1.2, R * 0.6), sub: 'lightning', m: 1 });
          add(t, 0.5, { k: 'groundRing', x: tx, y: ty, r: R, m: 1 });
        } else if (sub === 'smite') {
          add(t - 0.06, 0.55, { k: 'pillar', x: tx, y: ty, r: R, m: 1 });
          add(t, 0.7, { k: 'explosion', x: tx, y: ty, lift: 0.25, r: R, sub: 'gold', m: 1 });
          add(t, 0.8, { k: 'groundRing', x: tx, y: ty, r: R, m: 1 });
        } else {
          add(t - 0.26, 0.28, { k: 'shieldFall', x: tx, y: ty });
          add(t, 0.75, { k: 'explosion', x: tx, y: ty, lift: 0.25, r: R, sub: 'gold', m: 1 });
          add(t, 0.9, { k: 'groundRing', x: tx, y: ty, r: R, m: 1 });
          add(t + 0.05, 0.9, { k: 'groundRing', x: tx, y: ty, r: R, m: 1 });
        }
        add(t, 0.16, { k: 'tick', x: tx, y: ty, lift: body, seed: i });
      }
      hitT = 0.42 + gap * Math.max(0, hc - 1);
    } else if (form === 'burst') {
      gap = fastGap(hc);
      for (i = 0; i < hc; i++) {
        t = i * gap;
        add(t, 0.62, { k: 'explosion', x: tx, y: ty, lift: 0.3, r: R, sub: sub === 'bigexplosion' ? 'big' : (sub === 'shockwave' ? 'gold' : 'dark'), m: 1 });
        add(t, 0.7, { k: 'groundRing', x: tx, y: ty, r: R, m: 1 });
        if (sub === 'shockwave') { add(t + 0.07, 0.6, { k: 'groundRing', x: tx, y: ty, r: R * 0.82, m: 1 }); }
        if (sub === 'bigexplosion') {
          add(t + 0.09, 0.62, { k: 'explosion', x: tx + rnd(-0.66, 0.66), y: ty + rnd(-0.4, 0.4), lift: 0.3, r: R * 0.5, sub: 'dark', m: 1 });
          add(t + 0.16, 0.62, { k: 'explosion', x: tx + rnd(-0.93, 0.93), y: ty + rnd(-0.4, 0.4), lift: 0.3, r: R * 0.42, sub: 'dark', m: 1 });
        }
        addShake(t, sub === 'bigexplosion' ? 7 : 4);
        add(t, 0.16, { k: 'tick', x: tx, y: ty, lift: body, seed: i });
      }
      hitT = gap * Math.max(0, hc - 1);
    } else if (form === 'fire') {
      gap = fastGap(hc);
      var fr = R || 0.85;
      for (i = 0; i < hc; i++) {
        t = i * gap;
        add(t - 0.02, 0.52, { k: 'fire', x: tx, y: ty, r: fr, seed: i, m: 1 });
        add(t, 0.42, { k: 'groundRing', x: tx, y: ty, r: fr, m: 1 });
        add(t, 0.16, { k: 'tick', x: tx, y: ty, lift: body, seed: i });
      }
      hitT = gap * Math.max(0, hc - 1);
    } else if (form === 'ground') {
      gap = fastGap(hc);
      var gr = R || 0.9;
      for (i = 0; i < hc; i++) {
        t = i * gap;
        if (sub === 'spears') {
          add(t - 0.02, 0.5, { k: 'spears', x: tx, y: ty, r: gr, sub: elem === 'ice' ? 'ice' : 'navy', seed: i, m: 1 });
          add(t, 0.4, { k: 'groundRing', x: tx, y: ty, r: gr, m: 1 });
        } else {
          add(t - 0.02, 0.55, { k: 'collapse', x: tx, y: ty, r: gr, seed: i, quake: sub === 'quake', m: 1 });
          add(t, 0.5, { k: 'groundRing', x: tx, y: ty, r: gr, m: 1 });
          if (sub === 'quake') { add(t + 0.08, 0.5, { k: 'groundRing', x: tx, y: ty, r: gr * 0.72, m: 1 }); }
        }
        add(t, 0.16, { k: 'tick', x: tx, y: ty, lift: body, seed: i });
      }
      hitT = gap * Math.max(0, hc - 1);
    } else if (form === 'aura') {
      add(0, sub === 'evade' ? 0.7 : 1.15, { k: 'aura', x: caster.x, y: caster.y, sub: sub, elem: elem });
      add(0.04, 0.5, { k: 'groundRing', x: caster.x, y: caster.y, r: 1.2 });
      for (i = 0; i < targets.length && i < 6; i++) { add(0.06 + i * 0.03, 0.28, { k: 'impact', x: targets[i].x, y: targets[i].y, lift: body, r: 0.62, soft: true }); }
    } else if (form === 'roar') {
      add(0, 0.72, { k: 'roar', x: caster.x, y: caster.y, r: area ? R : 3, m: 1 });
      add(0, 0.6, { k: 'groundRing', x: caster.x, y: caster.y, r: area ? R : 3, m: 1 });
    } else if (form === 'barrier') {
      /* v874 — 공간 결계는 startCast 에서 4타를 onlyIdx 로 예약하고 visSkillTick 이 연출을 맡습니다(여기는 예비 경로).
         연출 수명 3.6초 · 판정 반경 그대로 r×M (lift 0 → 원 중심 = 판정 중심) */
      add(0, BARRIER.vis, { k: 'barrier', x: tx, y: ty, lift: 0, r: R, id: id, m: 1 });
    } else if (form === 'blades') {
      /* v812 — 회전하는 칼날: 타겟 발밑이 아니라 캐릭터를 중심으로 돌며 따라다니는 칼날 (7.0초) */
      add(0, BLADES.dur, { k: 'blades', follow: true, x: caster.x, y: caster.y, lift: 0.3, r: R || BLADES.r, m: 1 });
    } else if (form === 'illusion') {
      var isFin = (id === 1100060) && hc > 1;
      var gapI = isFin ? 0.06 : fastGap(hc);
      var lastGapI = isFin ? 0.24 : gapI;
      var ir = (area && area.shape === 'c') ? area.r : 2;
      var ilast = Math.max(0, hc - 1) * gapI + (isFin ? lastGapI : 0);
      add(0, Math.max(1.0, ilast + 0.8), { k: 'circleGlow', x: tx, y: ty, r: ir, m: 1 });
      if (hc > 0) { add(0, ilast + 0.5, { k: 'flurry', x: tx, y: ty, lift: 0.3, r: Math.max(1.0, ir * 0.62), n: Math.min(10, Math.max(6, hc + 2)), seed: id % 97, m: 1 }); }
      for (i = 0; i < hc; i++) {
        var isLastI = isFin && i === hc - 1;
        var tiI = isLastI ? ilast : i * gapI;
        if (!isLastI) {
          add(tiI - 0.01, 0.24, { k: 'line', x1: tx + rnd(-0.35, 0.35), y1: ty - 2.6, x2: tx + rnd(-0.12, 0.12), y2: ty, lift: 0, w: 2.4 });
          add(tiI - 0.01, 0.24, { k: 'slash', x: tx, y: ty, lift: 0.3, ang: rnd(0, TAU), R: 0.8, wid: 5.2, n: 2, ghosty: true });
          if (i % 3 === 0) { add(tiI - 0.02, 0.3, { k: 'cross', x: tx, y: ty, lift: 0.3, r: 0.78, ang: rnd(0, 0.6), wid: 5.2 }); }
          add(tiI, 0.26, { k: 'impact', x: tx, y: ty, lift: 0.3, r: 0.6 });
          add(tiI, 0.4, { k: 'wardPulse', x: tx, y: ty, r: ir, thin: true, m: 1 });
        }
      }
      if (isFin) {
        add(ilast - 0.03, 0.7, { k: 'bigBang', x: tx, y: ty, lift: 0.15, r: ir, col: '#ff8a3c', col2: '#ffe9a8', m: 1 });
        add(ilast, 0.7, { k: 'explosion', x: tx, y: ty, lift: 0.3, r: ir, sub: 'big', col2: '#ffd27a', m: 1 });
        add(ilast, 0.9, { k: 'groundRing', x: tx, y: ty, r: ir, col: '#ff9a3c', m: 1 });
        add(ilast + 0.08, 0.85, { k: 'groundRing', x: tx, y: ty, r: ir * 0.82, col: col2, m: 1 });
        add(ilast, 0.5, { k: 'shockLines', x: tx, y: ty, lift: 0.3, r: ir, col: '#ffb347', col2: '#fff1c4', n: 16, m: 1 });
        add(ilast + 0.04, 1.1, { k: 'scorch', x: tx, y: ty, r: ir, col: '#ff8a3c', m: 1 });
        addShake(ilast, 10);
        for (i = 0; i < targets.length && i < 6; i++) { fxBurst(now + ilast, targets[i].x, targets[i].y - 0.5, 'spark', '#ffd27a', 9); }
      }
      hitT = isFin ? ilast : gapI * Math.max(0, hc - 1);
    } else if (form === 'dash') {
      var destX = (id === 1090061) ? caster.x : (dashEnd ? dashEnd.x : (tg.x + (sub === 'thrust' ? 0.4 : 0))), destY = (id === 1090061) ? caster.y : (dashEnd ? dashEnd.y : (tg.y - 0.55));
      if (id === 1090030 || id === 1090031) {
        /* v834 — 쌍검 가르기(1090030)·연계 재돌진(1090031): 실제 인게임 영상 기준 연출
           · 1090030 1타 연출은 시전 시작(visCastStart)에서 이미 예약됨 → 여기서는 도착 좌표만 맞춥니다
           · 1090031 연계 재돌진은 이 시점(연계 시전)부터 새 위치에서 대상 반대 방향으로 같은 1~6번 연출을 반복 */
        if (id === 1090031) {
          var ptsC = [];
          for (i = 0; i < targets.length && i < 6; i++) { ptsC.push({ x: targets[i].x, y: targets[i].y }); }
          twinBladeSeq(now, 1090031, caster.x, caster.y, destX, destY, ptsC, TWIN_T.total + 0.06);
          hitT = TWIN_T.pass;
        } else {
          if (visP.dashAnim) { visP.dashAnim.x1 = destX; visP.dashAnim.y1 = destY; }
          if (visP.twinHold) { visP.twinHold.x = destX; visP.twinHold.y = destY; }
          hitT = 0;
        }
      } else {
      if (dashEnd) {
        visP.dashAnim = { t0: now, x0: caster.x, y0: caster.y, x1: destX, y1: destY };
        if (id === 1090060) { visP.shadow = { x: caster.x, y: caster.y, t0: now, until: now + 5.6 }; }
      } else if (id === 1090061 && visP.returnFrom) {
        visP.dashAnim = { t0: now, x0: visP.returnFrom.x, y0: visP.returnFrom.y, x1: caster.x, y1: caster.y };
      }
      add(0, 0.5, { k: 'dashTrail', x1: caster.x, y1: caster.y, x2: destX, y2: destY, sub: sub });
      add(0.12, 0.46, { k: 'landShock', x: destX, y: destY, r: 1.0 });
      add(0.1, 0.28, { k: 'teleportPuff', x: destX, y: destY });
      add(0.1, 0.42, { k: 'dustPuff', x: destX, y: destY + 0.4, lift: 0 });
      add(0.02, 0.36, { k: 'ghostDash', x1: (id === 1090061 && visP.returnFrom) ? visP.returnFrom.x : caster.x, y1: (id === 1090061 && visP.returnFrom) ? visP.returnFrom.y : caster.y, x2: destX, y2: destY, sub: sub });
      gap = fastGap(hc); spread = gap * Math.max(0, hc - 1);
      for (i = 0; i < hc; i++) {
        t = 0.12 + i * gap;
        var tgD = targets[i % targets.length];
        if (sub === 'thrust') { add(t, 0.3, { k: 'stab', x1: destX, y1: destY, x2: tgD.x, y2: tgD.y, lift: body, big: true }); add(t, 0.3, { k: 'impact', x: tgD.x, y: tgD.y, lift: body, r: 0.8 }); }
        else if (sub === 'multi' || /쌍검|가르기/.test(name)) {
          add(t - 0.01, 0.44, { k: 'cross', x: tgD.x, y: tgD.y, lift: body, r: sub === 'multi' ? 0.9 : 1.05, ang: rnd(0, 0.4), wid: sub === 'multi' ? 6.5 : 8 }); add(t, 0.26, { k: 'impact', x: tgD.x, y: tgD.y, lift: body, r: 0.8 });
        }
        else if (sub === 'eclipse') {
          /* v811 — 월식 폭발은 돌진해 도착한 자리(dashEnd), 연계 귀환(1090061) 폭발은 그림자 출발 자리(P) */
          var ecx = (id === 1090061) ? caster.x : (dashEnd ? dashEnd.x : tgD.x);
          var ecy = (id === 1090061) ? caster.y : (dashEnd ? dashEnd.y : tgD.y);
          add(t - 0.06, 0.62, { k: 'eclipse', x: ecx, y: ecy, lift: 0.2, r: Math.max(1.5, R || 1.6), m: 1 });
          add(t, 0.5, { k: 'explosion', x: tgD.x, y: tgD.y, lift: body, r: Math.max(1.0, R * 0.8), sub: 'slash', m: 1 });
          add(t, 0.4, { k: 'impact', x: tgD.x, y: tgD.y, lift: body, r: 0.75 });
          add(t, 0.44, { k: 'wardPulse', x: ecx, y: ecy, r: Math.max(1.2, R || 1.6), thin: true, m: 1 });
        }
        else if (sub === 'iai') {
          add(t - 0.04, 0.52, { k: 'iai', x: tgD.x, yNear: caster.y, yFar: tgD.y, w: (area && area.shape === 'r') ? Math.max(1.6, area.w) : 1.8, m: 1 });
          add(t, 0.46, { k: 'explosion', x: tgD.x, y: tgD.y, lift: body, r: Math.max(1.1, R * 0.85), sub: 'slash', m: 1 });
          add(t, 0.36, { k: 'impact', x: tgD.x, y: tgD.y, lift: body, r: 0.95 });
          add(t, 0.5, { k: 'groundRing', x: tgD.x, y: tgD.y, lift: 0, r: Math.max(1.0, R * 0.8), col: col, m: 1 });
        }
        else { add(t, 0.34, { k: 'singleSlash', x: tgD.x, y: tgD.y, lift: body, ang: dirA + rnd(-0.4, 0.4), R: 1.0, wid: 8 }); add(t, 0.26, { k: 'impact', x: tgD.x, y: tgD.y, lift: body, r: 0.78 }); }
        add(t, 0.16, { k: 'tick', x: tgD.x, y: tgD.y, lift: body, seed: i });
      }
      hitT = 0.12 + spread;
      }
    } else if (form === 'wave') {
      if (sub === 'harmony') {
        add(0, 0.95, { k: 'harmony', x: caster.x, y: caster.y, lift: 0.2, r: R || 6, m: 1 });
        add(0.05, 0.4, { k: 'wardPulse', x: caster.x, y: caster.y, r: R || 6, thin: true, m: 1 });
        for (i = 0; i < targets.length && i < 5; i++) { add(0.06, 0.26, { k: 'impact', x: targets[i].x, y: targets[i].y, lift: body, r: 0.6, soft: true }); }
      } else {
        gap = fastGap(hc);
        for (i = 0; i < hc; i++) {
          t = i * gap;
          var nx = tg.x - caster.x, ny = tg.y - caster.y, nl = Math.hypot(nx, ny) || 1;
          var farX = caster.x + nx / nl * Math.max(1.6, far), farY = caster.y + ny / nl * Math.max(1.6, far);
          add(t, 0.46, { k: 'waveRect', ax: caster.x, ay: caster.y, bx: farX, by: farY, w: Math.max(1.8, (area && area.shape === 'r') ? area.w : 2.4), big: sub === 'bigwave', m: 1 });
          for (var ti2 = 0; ti2 < targets.length && ti2 < 5; ti2++) { add(t + ti2 * 0.04, 0.26, { k: 'impact', x: targets[ti2].x, y: targets[ti2].y, lift: body, r: 0.68 }); }
          add(t, 0.16, { k: 'tick', x: tg.x, y: tg.y, lift: body, seed: i });
        }
        hitT = gap * Math.max(0, hc - 1);
      }
    } else if (form === 'spiral') {
      gap = fastGap(hc);
      /* v881 — 돌풍 강격 6돌: 후속타 6타가 HURRICANE.gap 간격으로 이어지는 동안 회오리 연출이 계속 돌도록 수명을 틱 구간 끝(+0.55초 여운)까지 늘립니다.
         burst(1~4타) 연출은 앞 4타 간격으로, 후속타 6타 피격 표시는 visSkillTick 이 매 틱 맡습니다. */
      var hur6Vis = !!(e.id === HURRICANE.id && e.six);
      var spVisDur = hur6Vis ? (HURRICANE.tail * HURRICANE.gap + 0.55) : clamp(gap * hc + 0.5, 0.8, 1.4);
      add(0, spVisDur, { k: 'spiral', x: tx, y: ty, r: R || 3, m: 1 });
      var spBurstN = hur6Vis ? Math.max(1, hc - HURRICANE.tail) : hc;
      var spGap = hur6Vis ? fastGap(spBurstN) : gap;
      for (i = 0; i < Math.min(targets.length, 6); i++) {
        add(0.05 + i * spGap, 0.26, { k: 'impact', x: targets[i].x, y: targets[i].y, lift: body, r: 0.62, soft: true });
        add(0.05 + i * spGap, 0.4, { k: 'wardPulse', x: tx, y: ty, r: R || 3, thin: true, m: 1 });
      }
      hitT = hur6Vis ? 0.05 : gap * Math.max(0, hc - 1);
    } else if (form === 'chainlight') {
      add(-0.04, 0.3, { k: 'bolt', x: targets[0].x, y: targets[0].y });
      add(0.02, 0.3, { k: 'impact', x: targets[0].x, y: targets[0].y, lift: body, r: 0.62 });
      for (i = 1; i < targets.length; i++) {
        add(i * 0.05 - 0.02, 0.26, { k: 'boltSeg', x1: targets[i - 1].x, y1: targets[i - 1].y, x2: targets[i].x, y2: targets[i].y, lift: body });
        add(i * 0.05 + 0.02, 0.24, { k: 'impact', x: targets[i].x, y: targets[i].y, lift: body, r: 0.55 });
      }
    } else if (form === 'chain') {
      gap = fastGap(hc);
      for (i = 0; i < Math.min(targets.length, hc || 1); i++) {
        t = i * gap;
        var tgC = targets[i % targets.length];
        add(t, 0.46, { k: 'chainLine', x1: caster.x, y1: caster.y, x2: tgC.x, y2: tgC.y, lift: 0.85, liftTo: body });
        add(t + 0.04, 0.5, { k: 'wardPulse', x: tgC.x, y: tgC.y, r: 0.92 });
        add(t + 0.04, 0.28, { k: 'impact', x: tgC.x, y: tgC.y, lift: body, r: 0.62 });
        add(t, 0.16, { k: 'tick', x: tgC.x, y: tgC.y, lift: body, seed: i });
      }
      hitT = gap * Math.max(0, hc - 1);
    } else if (form === 'prison') {
      add(0, 0.85, { k: 'prison', x: tg.x, y: tg.y, seed: 0 });
      add(0.06, 0.26, { k: 'impact', x: tg.x, y: tg.y, lift: body, r: 0.6 });
      add(0.06, 0.3, { k: 'wardPulse', x: tg.x, y: tg.y, r: 0.9 });
    } else if (form === 'lantern') {
      add(0, 1.6, { k: 'lantern', x: tx, y: ty, r: R || 2, m: 1 });
    } else {
      for (i = 0; i < targets.length && i < 6; i++) { add(0, 0.26, { k: 'impact', x: targets[i].x, y: targets[i].y, lift: body, r: 0.62 }); }
    }
    /* v809 — 타격 순간 파티클 (시안 fireHit): 맞는 자리에서 도술 색 불티·파편이 튀어 오릅니다 */
    var bkind = fxBurstKind(id, elem, form, sub);
    for (i = 0; i < targets.length && i < 8; i++) {
      var bt = now + (hitT || 0) + i * 0.015;
      fxBurst(bt, targets[i].x, targets[i].y - 0.5, bkind, col, form === 'ink' ? 8 : 6);
      fxBurst(bt + 0.02, targets[i].x + rnd(-0.12, 0.12), targets[i].y - 0.5, 'spark', col2, 5);
    }
    if (vfx.length > 340) { vfx.splice(0, vfx.length - 340); }
  }

  /* =======================================================================
     그리기 — 바탕 · 장판 · 범위 · 캐릭터/몹 · 이펙트 · 숫자
     ======================================================================= */
  function drawGround(now) {
    var W = cssW, H = cssH;
    var im = imgGet(IMG_SRC.ground);
    if (im) {
      var zoom = 1.62, w = W * zoom, h = H * zoom;
      var P = sim.player;
      var ox = W / 2 - w / 2 - P.x * M * 0.32, oy = H / 2 - h / 2 - P.y * M * 0.32;
      ox = clamp(ox, W - w, 0); oy = clamp(oy, H - h, 0);
      ctx.drawImage(im, ox, oy, w, h);
      ctx.fillStyle = 'rgba(250,246,238,0.36)'; ctx.fillRect(0, 0, W, H);
    } else {
      var bg = ctx.createRadialGradient(W * 0.5, H * 0.46, 10, W * 0.5, H * 0.5, W * 0.78);
      bg.addColorStop(0, '#fbf6e9'); bg.addColorStop(0.72, '#f1e8d2'); bg.addColorStop(1, '#e5d9bd');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    }
  }
  function drawGridRings(now) {
    var W = cssW, H = cssH, i, k;
    var half = Math.ceil(viewM() / 2) + 1;
    ctx.lineWidth = 1;
    for (k = -half; k <= half; k++) {
      var major = (k % 5 === 0);
      ctx.strokeStyle = major ? 'rgba(31,59,44,0.16)' : 'rgba(31,59,44,0.07)';
      ctx.beginPath(); ctx.moveTo(Math.round(PX(k)) + 0.5, 0); ctx.lineTo(Math.round(PX(k)) + 0.5, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, Math.round(PY(k)) + 0.5); ctx.lineTo(W, Math.round(PY(k)) + 0.5); ctx.stroke();
    }
    /* v868 — 바닥 원: 5m 기준 원(초록 점선) + 고른 자사 범위 원(주황 점선 · 라벨 N m)
       · 자사 범위가 5m이면 두 원이 같은 자리라 주황 원 하나로 표시
       · 반지름은 모두 자동사냥 시작 지점(0,0) 기준 */
    var R = (sim && sim.set) ? sim.set.autoRangeM : AUTO_RANGE_DEFAULT;
    ctx.save();
    if (R > 5) {
      ctx.setLineDash([7, 4]); ctx.lineWidth = 1.3; ctx.strokeStyle = 'rgba(47,107,79,0.62)';
      ctx.beginPath(); ctx.arc(PX(0), PY(0), 5 * M, 0, TAU); ctx.stroke();
    }
    ctx.setLineDash([10, 6]); ctx.lineWidth = 1.8; ctx.strokeStyle = R > 5 ? 'rgba(190,118,52,0.78)' : 'rgba(47,107,79,0.78)';
    ctx.beginPath(); ctx.arc(PX(0), PY(0), R * M, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '800 9px Pretendard,sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    if (R > 5) {
      ctx.fillStyle = 'rgba(47,107,79,0.85)'; ctx.fillText('5m', PX(0) + 5 * M * 0.72 + 2, PY(0) - 5 * M * 0.72);
    }
    ctx.fillStyle = R > 5 ? 'rgba(176,104,38,0.95)' : 'rgba(47,107,79,0.95)';
    ctx.fillText(R + 'm', PX(0) + R * M * 0.72 + 2, PY(0) - R * M * 0.72);
    /* 시작 지점 표시 — 캐릭터가 시작 지점에서 떠나 있을 때만 작은 점과 「시작」 */
    var PP = sim ? sim.player : null;
    if (PP && Math.hypot(PP.x - HOME_X, PP.y - HOME_Y) > 0.6) {
      ctx.fillStyle = 'rgba(176,104,38,0.95)';
      ctx.beginPath(); ctx.arc(PX(HOME_X), PY(HOME_Y), 3.2, 0, TAU); ctx.fill();
      ctx.font = '800 8px Pretendard,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText('시작', PX(HOME_X) + 5, PY(HOME_Y) + 9);
    }
    ctx.restore();
  }

  /* ========================================================================
     v810 보완 — 시안(miniapps/hunt-sim-preview)의 장판 스타일
     · 도술 아이콘을 바닥 마법진 원반처럼 회전 투영 (assets/dosul/<id>.webp)
     · 진한 방사형 채움 + 발광 테두리 + 역회전 점선 두 겹 + 궤도 룬 점
     · 도술별 고유 문양: 공간 결계(육각 결계 돔·회전 룬) · 생명의 흐름(연꽃·회복 파동·십자)
       · 서리(눈꽃) · 주술(소용돌이 룬) · 대폭발(바닥 균열) · 월식(월식 고리) · 응축하는 바람(돌풍)
     ====================================================================== */
  var ZONE_ICON = {};
  var ZONE_ICON_ALIAS = { 1090061: 1090060, 1090071: 1090070, 1130091: 1130090, 1030031: 1030030, 1010081: 1010080 };
  function zoneIconImg(id) {
    var iid = ZONE_ICON_ALIAS[Number(id)] || Number(id);
    var cur = ZONE_ICON[iid];
    if (cur !== undefined && cur !== 'loading') { return cur; }
    if (cur === undefined) {
      if (typeof Image === 'undefined') { ZONE_ICON[iid] = null; return null; }
      ZONE_ICON[iid] = 'loading';
      var im = new Image();
      im.onload = function () { ZONE_ICON[iid] = im; };
      im.onerror = function () { ZONE_ICON[iid] = null; };
      im.src = './assets/dosul/' + iid + '.webp';
    }
    return null;
  }
  /* 원형으로 잘라 회전시키는 아이콘 원반 (시안 drawIconDisc 와 같은 방식 · 한지 위에서 색이 살도록 보통 합성) */
  function drawIconDiscImg(im, X, Y, radius, rot, alpha) {
    if (!im || !im.naturalWidth || !(radius > 2)) { return false; }
    ctx.save();
    ctx.globalAlpha = clamp(alpha == null ? 1 : alpha, 0, 1);
    ctx.translate(X, Y); ctx.rotate(rot || 0);
    ctx.beginPath(); ctx.arc(0, 0, radius, 0, TAU); ctx.clip();
    ctx.drawImage(im, -radius, -radius, radius * 2, radius * 2);
    ctx.restore();
    return true;
  }
  function drawRuneDots(X, Y, R, T, n, color, a) {
    ctx.save();
    ctx.fillStyle = color;
    for (var i = 0; i < n; i++) {
      var ang = T * 0.45 + i * TAU / n;
      ctx.globalAlpha = a * (0.72 + 0.28 * Math.sin(T * 3 + i * 1.7));
      ctx.beginPath(); ctx.arc(X + Math.cos(ang) * R, Y + Math.sin(ang) * R, Math.max(1.4, R * 0.028), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function zoneThemeKind(id, sub) {
    if (id === 1100051 || sub === 'barrier') { return 'barrier'; }
    if (id === 1120010 || id === 1120030 || sub === 'heal' || sub === 'bless' || sub === 'breeze' || sub === 'battle' || sub === 'endure' || sub === 'valor') { return 'heal'; }
    if (sub === 'frost' || sub === 'freezing' || id === 1070020) { return 'frost'; }
    if (sub === 'dark' || sub === 'nether' || sub === 'pillar') { return 'hex'; }
    if (id === 1070060) { return 'crack'; }
    if (id === 1090061) { return 'eclipse'; }
    if (id === 1130050) { return 'wind'; }
    return 'rune';
  }
  function drawZoneTheme(kind, X, Y, R, T, col, col2, a) {
    var i, q, ang;
    ctx.save();
    if (kind === 'barrier') {
      /* 공간 결계 — 육각 결계진 두 겹(반대 회전) + 꼭짓점 룬 점 + 반원 돔 아치 */
      ctx.lineJoin = 'round';
      for (q = 0; q < 2; q++) {
        var rh = R * (q ? 0.70 : 0.90), rot = (q ? -T * 0.35 : T * 0.25) + Math.PI / 6;
        ctx.beginPath();
        for (i = 0; i < 6; i++) {
          ang = rot + i * Math.PI / 3;
          var hx = X + Math.cos(ang) * rh, hy = Y + Math.sin(ang) * rh;
          if (i === 0) { ctx.moveTo(hx, hy); } else { ctx.lineTo(hx, hy); }
        }
        ctx.closePath();
        ctx.strokeStyle = rgba(q ? col2 : col, (q ? 0.85 : 0.95) * a); ctx.lineWidth = (q ? 1.8 : 2.8) * FX_LW;
        ctx.stroke();
        if (!q) { ctx.fillStyle = rgba(col, 0.10 * a); ctx.fill(); }
      }
      ctx.strokeStyle = rgba(col2, 0.7 * a); ctx.lineWidth = (1.6) * FX_LW;
      for (q = 0; q < 3; q++) { ctx.beginPath(); ctx.ellipse(X, Y, R * (0.52 + q * 0.16), R * 0.92, 0, Math.PI, TAU); ctx.stroke(); }
      for (q = 0; q < 6; q++) {
        ang = T * 0.5 + q * Math.PI / 3;
        ctx.fillStyle = 'rgba(236,230,255,' + (0.95 * a) + ')';
        ctx.beginPath(); ctx.arc(X + Math.cos(ang) * R * 0.90, Y + Math.sin(ang) * R * 0.90, Math.max(1.8, R * 0.032), 0, TAU); ctx.fill();
      }
    } else if (kind === 'heal') {
      /* 생명의 흐름 — 연꽃 8장 + 가운데 십자 + 퍼지는 회복 파동 + 떠오르는 작은 십자 */
      ctx.fillStyle = rgba('#d8ffb8', 0.24 * a); ctx.strokeStyle = rgba('#eaffd0', 0.85 * a); ctx.lineWidth = (1.5) * FX_LW;
      for (i = 0; i < 8; i++) {
        ang = T * 0.22 + i * TAU / 8;
        ctx.save(); ctx.translate(X, Y); ctx.rotate(ang);
        ctx.beginPath(); ctx.ellipse(R * 0.42, 0, R * 0.30, R * 0.105, 0, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
      var pl = 0.86 + 0.14 * Math.sin(T * 3.2);
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * a) + ')'; ctx.lineWidth = Math.max(2.4, R * 0.075); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(X - R * 0.15 * pl, Y); ctx.lineTo(X + R * 0.15 * pl, Y);
      ctx.moveTo(X, Y - R * 0.15 * pl); ctx.lineTo(X, Y + R * 0.15 * pl); ctx.stroke();
      var wp = (T * 0.45) % 1;
      ctx.strokeStyle = rgba('#c8f7a0', (1 - wp) * 0.62 * a); ctx.lineWidth = (2) * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, R * (0.26 + 0.62 * wp), 0, TAU); ctx.stroke();
      ctx.lineWidth = Math.max(1.6, R * 0.04); ctx.lineCap = 'round';
      for (i = 0; i < 5; i++) {
        var ph = ((T * 0.35 + i * 0.23) % 1), px = X + Math.cos(i * 1.26 + T * 0.3) * R * 0.62, py = Y + Math.sin(i * 1.26 + T * 0.3) * R * 0.55 - ph * R * 0.35;
        ctx.strokeStyle = rgba('#eaffd0', Math.sin(ph * Math.PI) * 0.85 * a);
        ctx.beginPath(); ctx.moveTo(px - R * 0.05, py); ctx.lineTo(px + R * 0.05, py);
        ctx.moveTo(px, py - R * 0.05); ctx.lineTo(px, py + R * 0.05); ctx.stroke();
      }
    } else if (kind === 'frost') {
      /* 서리 — 눈꽃 6갈래(작은 가지 포함) + 안쪽 육각 별 */
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.88 * a) + ')'; ctx.lineWidth = (1.9) * FX_LW; ctx.lineCap = 'round';
      for (i = 0; i < 6; i++) {
        ang = i * Math.PI / 3 + T * 0.22;
        ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(ang) * R * 0.62, Y + Math.sin(ang) * R * 0.62);
        ctx.moveTo(X + Math.cos(ang) * R * 0.34, Y + Math.sin(ang) * R * 0.34); ctx.lineTo(X + Math.cos(ang + 0.5) * R * 0.46, Y + Math.sin(ang + 0.5) * R * 0.46);
        ctx.moveTo(X + Math.cos(ang) * R * 0.34, Y + Math.sin(ang) * R * 0.34); ctx.lineTo(X + Math.cos(ang - 0.5) * R * 0.46, Y + Math.sin(ang - 0.5) * R * 0.46);
        ctx.stroke();
      }
      ctx.strokeStyle = rgba(col2, 0.75 * a); ctx.lineWidth = (1.6) * FX_LW;
      ctx.beginPath();
      for (i = 0; i < 6; i++) {
        ang = i * Math.PI / 3 - T * 0.18;
        var fx1 = X + Math.cos(ang) * R * 0.30, fy1 = Y + Math.sin(ang) * R * 0.30;
        if (i === 0) { ctx.moveTo(fx1, fy1); } else { ctx.lineTo(fx1, fy1); }
      }
      ctx.closePath(); ctx.stroke();
    } else if (kind === 'hex') {
      /* 주술 — 소용돌이 세 갈래 + 오각 룬 + 가운데 어둠 구슬 */
      ctx.strokeStyle = rgba(col2, 0.72 * a); ctx.lineWidth = (1.9) * FX_LW; ctx.lineCap = 'round';
      for (q = 0; q < 3; q++) {
        ctx.beginPath();
        for (i = 0; i <= 16; i++) {
          var tq = i / 16, ag = T * 0.9 + q * TAU / 3 + tq * 2.6, rrq = R * (0.16 + 0.62 * tq);
          var sxq = X + Math.cos(ag) * rrq, syq = Y + Math.sin(ag) * rrq;
          if (i === 0) { ctx.moveTo(sxq, syq); } else { ctx.lineTo(sxq, syq); }
        }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.55 * a) + ')'; ctx.lineWidth = (1.5) * FX_LW;
      ctx.beginPath();
      for (q = 0; q < 5; q++) {
        ang = -Math.PI / 2 + q * TAU * 2 / 5 + T * 0.45;
        var qx = X + Math.cos(ang) * R * 0.5, qy = Y + Math.sin(ang) * R * 0.5;
        if (q === 0) { ctx.moveTo(qx, qy); } else { ctx.lineTo(qx, qy); }
      }
      ctx.closePath(); ctx.stroke();
      ctx.fillStyle = rgba(col, 0.5 * a); ctx.beginPath(); ctx.arc(X, Y, R * (0.14 + 0.02 * Math.sin(T * 5)), 0, TAU); ctx.fill();
    } else if (kind === 'crack') {
      /* 대폭발 — 바닥 균열(갈라진 가지) + 불씨 */
      ctx.strokeStyle = rgba('#ff8a3a', 0.68 * a); ctx.lineWidth = (1.7) * FX_LW;
      for (i = 0; i < 8; i++) {
        ang = i * 0.78 + 0.2; var r1c = R * 0.30, r2c = R * (0.58 + 0.28 * ((i * 29) % 5) / 5);
        ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(ang) * r1c, Y + Math.sin(ang) * r1c);
        ctx.lineTo(X + Math.cos(ang + 0.13) * r2c, Y + Math.sin(ang + 0.13) * r2c); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,150,66,' + (0.42 * a) + ')';
      for (i = 0; i < 5; i++) { ang = i * 1.3 + T * 0.4; ctx.beginPath(); ctx.arc(X + Math.cos(ang) * R * 0.42, Y + Math.sin(ang) * R * 0.42, R * 0.085, 0, TAU); ctx.fill(); }
    } else if (kind === 'eclipse') {
      /* 월식 — 어두운 달 고리(초승달 겹침) */
      ctx.strokeStyle = rgba(col2, 0.75 * a); ctx.lineWidth = (2.2) * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, R * 0.56, 0, TAU); ctx.stroke();
      ctx.fillStyle = rgba('#2a2148', 0.35 * a);
      ctx.beginPath(); ctx.arc(X, Y, R * 0.46, 0, TAU); ctx.fill();
      ctx.fillStyle = rgba(col2, 0.30 * a);
      ctx.beginPath(); ctx.arc(X + R * 0.16, Y - R * 0.06, R * 0.42, 0, TAU); ctx.fill();
    } else if (kind === 'wind') {
      /* 응축하는 바람 — 돌풍 세 갈래 + 조여드는 고리 */
      ctx.strokeStyle = rgba(col2, 0.8 * a); ctx.lineWidth = (2.0) * FX_LW; ctx.lineCap = 'round';
      for (q = 0; q < 4; q++) {
        ang = T * 1.2 + q * 1.57;
        ctx.beginPath(); ctx.arc(X, Y, R * (0.34 + q * 0.12), ang, ang + 1.5); ctx.stroke();
      }
      var cp = 1 - ((T * 0.7) % 1);
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.55 * a) + ')'; ctx.lineWidth = (1.6) * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, R * (0.25 + 0.6 * cp), 0, TAU); ctx.stroke();
    } else {
      drawWardGlyph(sub || '', X, Y, R, T, col);
    }
    ctx.restore();
  }

  function drawWardGlyph(sub, X, Y, R, T, col) {
    ctx.save();
    if (sub === 'heal' || sub === 'bless' || sub === 'breeze' || sub === 'endure' || sub === 'valor' || sub === 'battle') {
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = Math.max(2, R * 0.055); ctx.lineCap = 'round';
      var pulse = 0.86 + 0.14 * Math.sin(T * 3);
      ctx.beginPath(); ctx.moveTo(X - R * 0.16 * pulse, Y); ctx.lineTo(X + R * 0.16 * pulse, Y); ctx.moveTo(X, Y - R * 0.16 * pulse); ctx.lineTo(X, Y + R * 0.16 * pulse); ctx.stroke();
      if (sub === 'breeze' || sub === 'battle') {
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.6;
        for (var i = 0; i < 3; i++) { var a0 = T * 0.8 + i * 2.1; ctx.beginPath(); ctx.arc(X, Y, R * (0.34 + i * 0.13), a0, a0 + 1.2); ctx.stroke(); }
      }
    } else if (sub === 'frost' || sub === 'freezing') {
      ctx.strokeStyle = 'rgba(255,255,255,0.72)'; ctx.lineWidth = 1.8;
      for (var k = 0; k < 6; k++) {
        var a = k * Math.PI / 3 + T * 0.25;
        ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(a) * R * 0.55, Y + Math.sin(a) * R * 0.55);
        ctx.moveTo(X + Math.cos(a) * R * 0.3, Y + Math.sin(a) * R * 0.3); ctx.lineTo(X + Math.cos(a + 0.5) * R * 0.42, Y + Math.sin(a + 0.5) * R * 0.42);
        ctx.moveTo(X + Math.cos(a) * R * 0.3, Y + Math.sin(a) * R * 0.3); ctx.lineTo(X + Math.cos(a - 0.5) * R * 0.42, Y + Math.sin(a - 0.5) * R * 0.42);
        ctx.stroke();
      }
    } else if (sub === 'dark' || sub === 'pillar' || sub === 'nether') {
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (var q = 0; q < 5; q++) {
        var aq = -Math.PI / 2 + q * 4 * Math.PI / 5 + T * 0.5;
        var px = X + Math.cos(aq) * R * 0.5, py = Y + Math.sin(aq) * R * 0.5;
        if (q === 0) { ctx.moveTo(px, py); } else { ctx.lineTo(px, py); }
      }
      ctx.closePath(); ctx.stroke();
      ctx.fillStyle = rgba(col, 0.35); ctx.beginPath(); ctx.arc(X, Y, R * 0.14 + 2 * Math.sin(T * 5), 0, TAU); ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(X, Y - R * 0.3); ctx.lineTo(X + R * 0.24, Y); ctx.lineTo(X, Y + R * 0.3); ctx.lineTo(X - R * 0.24, Y); ctx.closePath(); ctx.stroke();
    }
    ctx.restore();
  }

  /* 장판(지대) — v810 보완: 시안(miniapps/hunt-sim-preview)처럼 도술 아이콘 원반 · 진한 방사형 채움 ·
     발광 이중 테두리 · 궤도 룬 점 · 도술별 고유 문양(육각 결계·연꽃·눈꽃·소용돌이·균열)으로 유지 시간까지 표시 */
  function drawZones(now) {
    for (var i = 0; i < sim.zones.length; i++) {
      var z = sim.zones[i], e = z.e, id = e.id;
      var pal = skillPal(id), col = pal[0], col2 = pal[1] || '#ffffff';
      var fx = skillFxOf(id), sub = fx[1];
      var left = Math.max(0, z.end - sim.t), total = Math.max(0.1, z.end - z.start);
      var a = Math.min(1, (sim.t - z.start) / 0.16) * Math.min(1, left / 0.4 + 0.12);
      var kind = zoneThemeKind(id, sub);
      var pul = 0.92 + 0.08 * Math.sin(now * 5.5);
      ctx.save(); ctx.globalAlpha = clamp(a, 0, 1);
      var im = zoneIconImg(id);
      if (z.shape === 'c') {
        /* v871 — 장판은 실제 판정 반경 z.r × M 에 그립니다 (FX_ZOOM 1.5배 제거 · tickZone z.r 과 일치) */
        var X = PX(z.x), Y = PY(z.y), R = z.r * M;
        /* 1) 바닥 빛 — 시안처럼 진한 다중 방사형 채움 */
        var gr = ctx.createRadialGradient(X, Y, R * 0.06, X, Y, R * 1.04);
        gr.addColorStop(0, rgba(col, 0.22)); gr.addColorStop(0.62, rgba(col2, 0.16)); gr.addColorStop(0.86, rgba(col, 0.30)); gr.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, R * 1.04, 0, TAU); ctx.fill();
        /* 2) 도술 아이콘 원반(마법진처럼 천천히 회전) — 로딩 전에는 아래 고유 문양이 그림을 맡습니다 */
        var ir = R * (kind === 'barrier' ? 0.50 : 0.60) * pul;
        drawIconDiscImg(im, X, Y, ir, now * 0.24, 0.86);
        drawZoneTheme(kind, X, Y, R, now, col, col2, a);
        /* 3) 발광 테두리 고리들 — 실선 + 역회전 점선 두 겹 */
        ctx.strokeStyle = rgba(col, 0.96); ctx.lineWidth = 3.0 * FX_LW; ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.72)'; ctx.lineWidth = 1.3 * FX_LW; ctx.beginPath(); ctx.arc(X, Y, Math.max(2, R - 4.5), 0, TAU); ctx.stroke();
        ctx.setLineDash([Math.max(8, R * 0.14), Math.max(6, R * 0.10)]); ctx.lineDashOffset = -now * 36;
        ctx.strokeStyle = rgba(col2, 0.95); ctx.lineWidth = 2.2 * FX_LW; ctx.beginPath(); ctx.arc(X, Y, R * 0.86, 0, TAU); ctx.stroke();
        ctx.setLineDash([3, 9]); ctx.lineDashOffset = now * 44;
        ctx.strokeStyle = 'rgba(255,255,255,0.62)'; ctx.lineWidth = 1.6 * FX_LW; ctx.beginPath(); ctx.arc(X, Y, R * 0.98, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        drawRuneDots(X, Y, R * 0.93, now, 6, 'rgba(255,255,255,0.95)', a);
        /* 4) 남은 시간 호 */
        ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 3.4 * FX_LW;
        ctx.beginPath(); ctx.arc(X, Y, Math.max(3, R - 1), -Math.PI / 2, -Math.PI / 2 + TAU * clamp(left / total, 0, 1)); ctx.stroke();
      } else {
        var W1 = z.w * M, L1 = z.l * M, rx = PX(z.x) - W1 / 2, ry = PY(z.y) - L1 / 2;
        /* 직사각 장판(개전의 가호) — 진한 채움 + 이중 프레임 + 아이콘 원반 + 십자 문양 + 지나가는 빛 */
        var gr2 = ctx.createLinearGradient(rx, ry, rx, ry + L1);
        gr2.addColorStop(0, rgba(col, 0.26)); gr2.addColorStop(0.5, rgba(col2, 0.20)); gr2.addColorStop(1, rgba(col, 0.28));
        roundRectPath(rx, ry, W1, L1, 12); ctx.fillStyle = gr2; ctx.fill();
        drawIconDiscImg(im, PX(z.x), PY(z.y), Math.min(W1, L1) * 0.30 * pul, now * 0.2, 0.85);
        if (kind === 'heal') drawZoneTheme('heal', PX(z.x), PY(z.y), Math.min(W1, L1) * 0.46, now, col, col2, a);
        ctx.strokeStyle = rgba(col, 0.95); ctx.lineWidth = 2.8 * FX_LW; roundRectPath(rx, ry, W1, L1, 12); ctx.stroke();
        ctx.strokeStyle = rgba(col2, 0.9); ctx.lineWidth = 1.8 * FX_LW; ctx.setLineDash([10, 7]); ctx.lineDashOffset = -now * 28;
        roundRectPath(rx + 5, ry + 5, Math.max(2, W1 - 10), Math.max(2, L1 - 10), 8); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.3 * FX_LW; roundRectPath(rx + 2, ry + 2, Math.max(2, W1 - 4), Math.max(2, L1 - 4), 10); ctx.stroke();
        var sx = rx + ((now * 40) % (W1 + 30)) - 15;
        var g = ctx.createLinearGradient(sx - 26, 0, sx + 26, 0);
        g.addColorStop(0, rgba(col2, 0)); g.addColorStop(0.5, rgba(col2, 0.34)); g.addColorStop(1, rgba(col2, 0));
        ctx.fillStyle = g; roundRectPath(rx, ry, W1, L1, 12); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawRangePill(text, x, y, color) {
    ctx.save(); ctx.font = '800 8px Pretendard,"Noto Sans KR",sans-serif';
    var tw = ctx.measureText(text).width + 12, px = clamp(x - tw / 2, 4, Math.max(4, cssW - tw - 4)), py = clamp(y - 13, 4, Math.max(4, cssH - 16));
    ctx.fillStyle = 'rgba(255,253,247,0.94)'; roundRectPath(px, py, tw, 13, 6.5); ctx.fill();
    ctx.strokeStyle = rgba(color, 0.7); ctx.lineWidth = 1; roundRectPath(px, py, tw, 13, 6.5); ctx.stroke();
    ctx.fillStyle = '#2f3749'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(text, px + 6, py + 6.8);
    ctx.restore();
  }

  /* 시전 중 실제 타격 범위(도술 범위 표)를 점선으로 미리 보여줌 */
  function drawCastRange(now) {
    if (!sim.castEntry || !(sim.t < sim.castingUntil - EPS)) { return; }
    var e = sim.castEntry;
    var P = sim.player;
    var tg = (!e.heal && sim.targetId != null) ? mobById(sim.targetId) : null;
    var ax = tg ? tg.x : (visP.cast && visP.cast.tx != null ? visP.cast.tx : P.x);
    var ay = tg ? tg.y : (visP.cast && visP.cast.ty != null ? visP.cast.ty : P.y);
    var ddx = ax - P.x, ddy = ay - P.y, dl = Math.hypot(ddx, ddy) || 1, dx = ddx / dl, dy = ddy / dl;
    var pal = skillPal(e.id), col = pal[0];
    var aoe = e.aoe, w = e.w;
    ctx.save();
    if (aoe) {
      if (aoe[0] === 'c') {
        /* v812 — 자기 중심 도술은 캐릭터(px,py) 중심으로 범위 점선 표시 */
        var cSelf = isSelfCentered(e.id);
        var cx, cy, offR = aoe[4] || 0;
        if (cSelf) { cx = P.x + dx * offR; cy = P.y + dy * offR; }
        else { cx = ax + dx * offR; cy = ay + dy * offR; }
        /* v870 — 시전 중 「원 r=N m」 점선은 실제 판정 반경 r × M (FX_ZOOM 1.5배를 쓰지 않음) */
        var R = (aoe[1] || 1.5) * M, X = PX(cx), Y = PY(cy);
        ctx.fillStyle = rgba(col, 0.07); ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba(col, 0.75); ctx.lineWidth = 1.6; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -now * 16;
        ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        drawRangePill('원 r=' + num(aoe[1] || 1.5, 1) + 'm' + (aoe[5] ? ' · 최대 ' + aoe[5] + '명' : ''), X, Y - R - 4, col);
      } else {
        var ox = P.x + dx * (aoe[4] || 0), oy = P.y + dy * (aoe[4] || 0);
        var wM = aoe[2] || 1, lM = aoe[3] || 1;
        var ang = Math.atan2(dy, dx), Xo = PX(ox), Yo = PY(oy);
        ctx.save(); ctx.translate(Xo, Yo); ctx.rotate(ang);
        var Wp = lM * M, Hp = wM * M;
        ctx.fillStyle = rgba(col, 0.07); ctx.fillRect(-Wp / 2, -Hp / 2, Wp, Hp);
        ctx.strokeStyle = rgba(col, 0.75); ctx.lineWidth = 1.6; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -now * 16;
        ctx.strokeRect(-Wp / 2, -Hp / 2, Wp, Hp); ctx.setLineDash([]);
        ctx.restore();
        drawRangePill('직사각 ' + num(wM, 1) + '×' + num(lM, 1) + 'm' + (aoe[5] ? ' · 최대 ' + aoe[5] + '명' : ''), Xo, Yo - Math.max(Wp, Hp) * 0.5 - 8, col);
      }
    } else if (w && w[0] === 'c') {
      /* v812 — 자기 중심 장판(산들 바람·불굴 등)은 캐릭터 자리에 범위 점선 */
      var wSelf = isSelfCentered(e.id);
      var wx0 = wSelf ? P.x : ax, wy0 = wSelf ? P.y : ay;
      var Xw = PX(wx0), Yw = PY(wy0), Rw = (w[1] || 1.5) * M;
      ctx.fillStyle = rgba(col, 0.07); ctx.beginPath(); ctx.arc(Xw, Yw, Rw, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba(col, 0.75); ctx.lineWidth = 1.6; ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.arc(Xw, Yw, Rw, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      drawRangePill('장판 r=' + num(w[1] || 1.5, 1) + 'm · ' + num(wardVisMs(e.id, w) / 1000, 1) + '초' + (w[5] ? ' · 최대 ' + w[5] + '명' : ''), Xw, Yw - Rw - 4, col);
    } else if (!w) {
      var Xs = PX(ax), Ys = PY(ay);
      ctx.strokeStyle = rgba(col, 0.7); ctx.lineWidth = 1.4; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.arc(Xs, Ys - 0.55 * MFX, 0.72 * MFX, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }

  /* ---------- 캐릭터 · 몹 ---------- */
  function drawRespawnMark(m, now) {
    var left = m.respawnAt - sim.t;
    if (!(left > 0)) { return; }
    /* v821 — 부활 대기 표시도 원래 스폰 자리(homeX·homeY)에 */
    var hx = (m.homeX != null) ? m.homeX : m.x, hy = (m.homeY != null) ? m.homeY : m.y;
    var X = PX(hx), Y = PY(hy), R = Math.max(8, 0.5 * M);
    var total = sim.set.respawn || 5;
    var q = clamp(1 - left / total, 0, 1);
    ctx.save();
    ctx.strokeStyle = 'rgba(120,104,74,0.5)'; ctx.lineWidth = 1.3; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(150,110,52,0.85)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(X, Y, R, -Math.PI / 2, -Math.PI / 2 + TAU * q); ctx.stroke();
    ctx.fillStyle = 'rgba(80,68,46,0.88)'; ctx.font = '700 8px Pretendard,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('↻' + num(left, 1), X, Y);
    ctx.restore();
  }

  function drawMob(m, now, dt) {
    var vm = visMob[m.id];
    /* v872 — 시각 넉백 제거: kx·ky 고정 0 · 밀림 속도·용수철 물리 삭제 */
    if (!vm) { vm = visMob[m.id] = { hitT: -9, kx: 0, ky: 0, spawnT: now, alive: true }; }
    if (!vm.alive) { vm.alive = true; vm.spawnT = now; vm.kx = 0; vm.ky = 0; }
    vm.kx = 0; vm.ky = 0;
    var X = PX(m.x), Y = PY(m.y);
    var pic = mobPicture(m.type);
    var im = pic && pic.im ? pic.im : null;
    var H = 1.28 * M, Wd = H * (im ? (im.naturalWidth / im.naturalHeight) : 1);
    var R = Math.max(6.5, 0.5 * M);
    var sp = clamp((now - vm.spawnT) / 0.4, 0, 1), sc = 0.45 + 0.55 * easeOut(sp);
    var isT = m.id === sim.targetId;
    var phase = m.id * 1.7;
    var bob = m.aggro ? Math.abs(Math.sin(now * 9 + phase)) * 1.8 : Math.sin(now * 2 + phase) * 1.0;
    var face = (sim.player.x < m.x - 0.05) ? -1 : 1;
    var ccOn = sim.t < m.ccUntil;
    ctx.save();
    /* 그림자 */
    ctx.fillStyle = 'rgba(18,26,20,0.26)';
    ctx.beginPath(); ctx.ellipse(PX(m.x), Y + 2, Math.max(7, Wd * 0.42), Math.max(2.4, Wd * 0.15), 0, 0, TAU); ctx.fill();
    /* 타겟 락온 — 붉은 회전 점선 고리 + 네 귀 눈금 */
    if (isT) {
      var tx = X, ty = Y - H * 0.45 - bob, tr = Math.max(Wd, H) * 0.62 + 4;
      ctx.save(); ctx.strokeStyle = 'rgba(200,64,47,0.92)'; ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]); ctx.lineDashOffset = -now * 26;
      ctx.beginPath(); ctx.arc(tx, ty, tr, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath();
      for (var q = 0; q < 4; q++) {
        var qa = q * Math.PI / 2 + Math.PI / 4;
        ctx.moveTo(tx + Math.cos(qa) * (tr + 1.5), ty + Math.sin(qa) * (tr + 1.5));
        ctx.lineTo(tx + Math.cos(qa) * (tr + 5), ty + Math.sin(qa) * (tr + 5));
      }
      ctx.stroke(); ctx.restore();
    }
    /* 몸통 — 도감 아이콘 그림 / 로딩 전·실패 시 원형 폴백 */
    ctx.save();
    ctx.globalAlpha = sp;
    ctx.translate(X, Y - bob);
    ctx.scale(face * sc, sc);
    if (im) {
      ctx.drawImage(im, -Wd / 2, -H, Wd, H);
      var fl = now - vm.hitT;
      if (fl >= 0 && fl < 0.14) {
        var tn = TINTS[pic.key];
        if (tn) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = sp * (1 - fl / 0.14) * 0.72; ctx.drawImage(tn, -Wd / 2, -H, Wd, H); }
      }
    } else {
      ctx.fillStyle = MOB_COLORS[m.type % MOB_COLORS.length]; ctx.strokeStyle = 'rgba(40,30,18,0.6)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(0, -R * 0.9, R, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f7f1df'; ctx.font = '800 ' + Math.round(R * 0.9) + 'px Pretendard,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var nm0 = (sim.set.names && sim.set.names[m.type % sim.set.names.length]) || '몹';
      ctx.fillText(nm0.charAt(0), 0, -R * 0.9 + 0.5);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    /* 상태이상(CC) 고리 */
    if (ccOn) {
      ctx.strokeStyle = 'rgba(74,163,216,0.92)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X, Y - H * 0.45, Math.max(Wd, H) * 0.58 + 3, 0, TAU); ctx.stroke();
    }
    /* 체력 바 */
    var bw = Math.max(22, Wd + 8), bh = 4, bx = X - bw / 2, by = Y - H - 9;
    ctx.fillStyle = 'rgba(20,32,24,0.80)'; roundRectPath(bx - 1.2, by - 1.2, bw + 2.4, bh + 2.4, 2.2); ctx.fill();
    var pct = clamp(m.hp / m.maxHp, 0, 1);
    ctx.fillStyle = isT ? '#d4573e' : (pct > 0.5 ? '#4e9d5b' : (pct > 0.25 ? '#d39a37' : '#c0463e'));
    roundRectPath(bx, by, Math.max(1, bw * pct), bh, 1.6); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; roundRectPath(bx, by, Math.max(1, bw * pct), bh * 0.42, 1.4); ctx.fill();
    /* 어그로·도트·약화 표식 */
    if (m.aggro) { ctx.fillStyle = '#e0703a'; ctx.beginPath(); ctx.arc(bx - 4.5, by + bh / 2, 2.2, 0, TAU); ctx.fill(); }
    var mark = 0;
    if (m.dot) {
      ctx.fillStyle = m.dot.key === 'bleed' ? '#c8402f' : (m.dot.key === 'burn' ? '#e07a2a' : '#d6b23c');
      ctx.beginPath(); ctx.arc(bx + bw + 5 + mark * 7, by + bh / 2, 2.2, 0, TAU); ctx.fill(); mark += 1;
    }
    if (m.vulnUntil && sim.t < m.vulnUntil) { ctx.fillStyle = '#9a5fd8'; ctx.beginPath(); ctx.arc(bx + bw + 5 + mark * 7, by + bh / 2, 2.2, 0, TAU); ctx.fill(); mark += 1; }
    /* 타겟 이름표 */
    if (isT) {
      var nm = (sim.set.names && sim.set.names[m.type % sim.set.names.length]) || '몹';
      ctx.save(); ctx.font = '700 8px Pretendard,"Noto Sans KR",sans-serif';
      var tw = ctx.measureText(nm).width + 10, ty2 = by - 14;
      ctx.fillStyle = 'rgba(31,59,44,0.86)'; roundRectPath(X - tw / 2, ty2, tw, 12, 6); ctx.fill();
      ctx.fillStyle = '#f7f1df'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(nm, X, ty2 + 6.4); ctx.restore();
    }
    /* CC 이름·남은 시간 */
    if (ccOn && m.ccLabel) {
      var ct2 = m.ccLabel + ' ' + num(Math.max(0, m.ccUntil - sim.t), 1) + '초';
      ctx.save(); ctx.font = '800 7.5px Pretendard,sans-serif';
      var cw = ctx.measureText(ct2).width + 9, cy2 = isT ? by - 28 : by - 14;
      ctx.fillStyle = 'rgba(56,118,168,0.92)'; roundRectPath(X - cw / 2, cy2, cw, 11, 5.5); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(ct2, X, cy2 + 5.8); ctx.restore();
    }
    ctx.restore();
  }

  function drawCastAura(c, X, Y, H, Wd, T, a) {
    var c1 = c.col, c2 = c.col2 || '#fff';
    var R = Math.max(Wd * 1.3, 1.32 * MFX);
    ctx.save(); ctx.globalAlpha = Math.min(1, a * 1.08);
    var gr = ctx.createRadialGradient(X, Y, 0, X, Y, R * 0.9);
    gr.addColorStop(0, rgba(c1, 0.30)); gr.addColorStop(0.65, rgba(c1, 0.11)); gr.addColorStop(1, rgba(c1, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(X, Y + 1, R * 0.9, R * 0.34, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(c1, 0.95); ctx.lineWidth = 3.0;
    ctx.beginPath(); ctx.ellipse(X, Y + 1, R * 0.78, R * 0.28, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(c2, 0.92); ctx.lineWidth = 2.0; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -T * 30;
    ctx.beginPath(); ctx.ellipse(X, Y + 1, R * 0.55, R * 0.2, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = rgba(c2, 0.72); ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (var k = 0; k < 5; k++) {
      var aa = -Math.PI / 2 + k * 4 * Math.PI / 5 + T * 0.9;
      var px2 = X + Math.cos(aa) * R * 0.5, py2 = Y + 1 + Math.sin(aa) * R * 0.18;
      if (k === 0) { ctx.moveTo(px2, py2); } else { ctx.lineTo(px2, py2); }
    }
    ctx.closePath(); ctx.stroke();
    ctx.lineCap = 'round';
    for (var i = 0; i < 6; i++) {
      var ox = (i - 2.5) * R * 0.22, ph = ((T * 1.4 + i * 0.19) % 1);
      ctx.globalAlpha = a * (1 - ph) * 0.72;
      ctx.strokeStyle = rgba(i % 2 ? c2 : c1, 0.85); ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(X + ox, Y - ph * H * 1.15); ctx.lineTo(X + ox, Y - ph * H * 1.15 - H * 0.22); ctx.stroke();
    }
    for (var s = 0; s < 5; s++) {
      var sa = s * 1.37 + T * 0.8, sr = R * (0.45 + 0.25 * ((s * 7) % 3) / 2), sy = Y - ((T * 0.9 + s * 0.27) % 1) * H * 1.05;
      var sx = X + Math.cos(sa) * sr;
      ctx.globalAlpha = a * 0.85; ctx.fillStyle = s % 2 ? c2 : c1;
      ctx.beginPath();
      for (var q = 0; q < 4; q++) { var qa = q * Math.PI / 2; var rr = q % 2 ? 1.3 : 3.6; ctx.lineTo(sx + Math.cos(qa) * rr, sy + Math.sin(qa) * rr); }
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function drawWeaponTrail(cast, now, X, Y, H, Wd) {
    var pat = cast.pat;
    if (!(pat === 'single' || pat === 'lunge' || pat === 'double' || pat === 'triple' || pat === 'flurry' || pat === 'cross' || pat === 'spin')) { return; }
    var e = now - cast.t0, h0 = cast.wind;
    var active = 0, side = 0, len = 1.0, i;
    if (pat === 'single' || pat === 'lunge') {
      var u = clamp((e - (h0 - 0.06)) / 0.3, 0, 1); active = Math.sin(u * Math.PI); len = cast.sub === 'thrust' ? 1.55 : 1.15;
    } else {
      var capN = pat === 'flurry' ? 8 : 3;
      for (i = 0; i < capN; i++) {
        var ti = h0 - 0.04 + i * (pat === 'flurry' ? 0.05 : 0.07);
        var u2 = clamp((e - ti) / (pat === 'flurry' ? 0.16 : 0.22), 0, 1);
        var a2 = Math.sin(u2 * Math.PI);
        if (a2 > active) { active = a2; side = (i % 2 ? 1 : -1) * (i + 1) * 0.3; }
      }
      len = pat === 'spin' ? 1.25 : 1.15;
    }
    if (active < 0.06) { return; }
    var dirx = cast.tx - sim.player.x, diry = cast.ty - sim.player.y, dl = Math.hypot(dirx, diry) || 1;
    var baseAng = Math.atan2(diry / dl, dirx / dl);
    var a0 = baseAng + side - 0.6, a1 = baseAng + side + 0.6;
    var R = len * MFX * 0.8;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(cast.col, 0.3 * active); ctx.lineWidth = 16;
    ctx.beginPath(); ctx.arc(X, Y, R, a0, a1); ctx.stroke();
    ctx.strokeStyle = rgba(cast.col, 0.98 * active); ctx.lineWidth = 6.4;
    ctx.beginPath(); ctx.arc(X, Y, R, a0, a1); ctx.stroke();
    ctx.strokeStyle = rgba(cast.col2, 0.98 * active); ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(X, Y, R, a0 + 0.2, a1); ctx.stroke();
    var tx2 = X + Math.cos(baseAng + side) * R, ty2 = Y + Math.sin(baseAng + side) * R;
    ctx.strokeStyle = rgba(cast.col2, 0.92 * active); ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.moveTo(X + Math.cos(baseAng + side) * R * 0.35, Y + Math.sin(baseAng + side) * R * 0.35); ctx.lineTo(tx2, ty2); ctx.stroke();
    ctx.restore();
  }

  function drawPlayer(now, dt) {
    var P = sim.player;
    var dvx = P.x, dvy = P.y, dashAnimOn = false;
    if (visP.dashAnim) {
      var da = visP.dashAnim, dAge = now - da.t0;
      var dDur = da.dur || 0.16, dWin = da.win || 0.22;
      if (dAge >= 0 && dAge < dWin) {
        var dDelay = da.delay || 0;
        var du2 = easeOutCubic(clamp((dAge - dDelay) / dDur, 0, 1));
        dvx = da.x0 + (da.x1 - da.x0) * du2; dvy = da.y0 + (da.y1 - da.y0) * du2; dashAnimOn = true;
      }
    }
    var X = PX(dvx), Y = PY(dvy);
    var im = imgGet(IMG_SRC.char);
    var H = Math.max(26, 2.05 * M), Wd = H * (im ? (im.naturalWidth / im.naturalHeight) : 0.62);
    var tg = (sim.targetId != null) ? mobById(sim.targetId) : null;
    if (tg) { visP.face = (tg.x < dvx - 0.05) ? -1 : 1; }
    else if (sim.moving) { if (P.x < visP.lastX - 0.004) { visP.face = -1; } else if (P.x > visP.lastX + 0.004) { visP.face = 1; } }
    /* v984 — 시트 B안 방향 벡터용 직전 프레임 좌표(visP.lastX/lastY 를 덮어쓰기 전에) */
    var sdhPrevX = visP.lastX, sdhPrevY = visP.lastY;
    visP.lastX = P.x; visP.lastY = P.y;

    var pose = { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1, lift: 0 };
    var cast = visP.cast;
    var active = !!(cast && (now - cast.t0) < cast.animDur);
    /* v984 — 시트 B안(html.ui2 + 토글 「시트 B안」 + 영상 도술일 때만) 상태 — null 이면 기존 도령으로 그립니다 */
    var sdhSt = sdhMake(now, cast, active, P, sdhPrevX, sdhPrevY);
    function pulse(t, t0, d) { var u = clamp((t - t0) / d, 0, 1); return Math.sin(u * Math.PI); }
    if (active) {
      var e = now - cast.t0, h0 = cast.wind;
      var tdx = cast.tx - P.x, tdy = cast.ty - P.y, tl = Math.hypot(tdx, tdy) || 1;
      var dirx = tdx / tl, diry = tdy / tl;
      var pat = cast.pat, i;
      if (pat === 'single' || pat === 'lunge') {
        var u = pulse(e, h0 - 0.06, 0.34), dist = pat === 'lunge' ? 0.95 : (cast.sub === 'thrust' ? 0.5 : 0.34);
        pose.dx = dirx * dist * u; pose.dy = diry * dist * u; pose.rot = (diry < 0 ? 1 : -1) * 0.14 * u; pose.sx = 1 + 0.1 * u; pose.sy = 1 - 0.06 * u;
      } else if (pat === 'double') {
        for (i = 0; i < 2; i++) { var u2 = pulse(e, h0 - 0.05 + i * 0.06, 0.24), s = i ? 1 : -1; pose.dx += dirx * 0.3 * u2 + (-diry) * s * 0.24 * u2; pose.dy += diry * 0.3 * u2 + dirx * s * 0.24 * u2; pose.rot += s * 0.16 * u2; }
      } else if (pat === 'triple') {
        for (i = 0; i < 3; i++) { var u3 = pulse(e, h0 - 0.04 + i * 0.05, 0.2), s3 = i - 1; pose.dx += dirx * 0.3 * u3 + (-diry) * s3 * 0.14 * u3; pose.dy += diry * 0.3 * u3 + dirx * s3 * 0.14 * u3; pose.rot += s3 * 0.1 * u3; }
      } else if (pat === 'flurry') {
        if (e > h0 - 0.08 && e < cast.animDur) { var env = clamp((e - (h0 - 0.08)) / 0.1, 0, 1) * clamp((cast.animDur - e) / 0.2, 0, 1); pose.dx = dirx * 0.34 * env + (-diry) * Math.sin(e * 34) * 0.2 * env; pose.dy = diry * 0.34 * env + dirx * Math.sin(e * 34) * 0.2 * env; pose.rot = Math.sin(e * 27) * 0.15 * env; }
      } else if (pat === 'cross') {
        for (i = 0; i < 2; i++) { var uc = pulse(e, h0 - 0.04 + i * 0.06, 0.26); pose.rot += (i ? 1 : -1) * 0.22 * uc; pose.dx += dirx * 0.28 * uc; pose.dy += diry * 0.28 * uc; }
      } else if (pat === 'spin') {
        if (e > h0 - 0.08 && e < cast.animDur) { var env2 = clamp((e - (h0 - 0.08)) / 0.12, 0, 1) * clamp((cast.animDur - e) / 0.2, 0, 1); pose.rot = Math.sin(e * 20) * 0.18 * env2; pose.lift = 0.1 * env2; }
      } else if (pat === 'dash') {
        if (!dashAnimOn) {
          var mv = clamp(e / 0.22, 0, 1), dd = Math.min(1.1, tl * 0.45);
          pose.dx = dirx * dd * easeOutCubic(mv); pose.dy = diry * dd * easeOutCubic(mv); pose.rot = (diry < 0 ? -1 : 1) * 0.2 * Math.sin(mv * Math.PI);
          if (e > 0.22 && e < 0.6) { var ld = pulse(e, 0.22, 0.3); pose.sy = 1 - 0.14 * ld; pose.sx = 1 + 0.1 * ld; }
        }
      } else {
        var rise = pulse(e, 0, Math.max(0.45, cast.wind + 0.3)); pose.lift = 0.12 * rise; pose.sy = 1 + 0.05 * rise; pose.sx = 1 - 0.025 * rise;
      }
    }
    if (now - visP.shootT < 0.22) { var su = pulse(now - visP.shootT, 0, 0.22); pose.dx += visP.face * 0.1 * su; pose.sx += 0.05 * su; }
    var bob = sim.moving ? Math.abs(Math.sin(now * 10)) * 2.2 : Math.sin(now * 2.2) * 0.8;
    var CX = X + pose.dx * M, CY = Y + pose.dy * M - pose.lift * M;
    /* v834 — 쌍검 가르기·재돌진: 도착 지점의 푸른·하늘빛 발광 실루엣(쌍검 포즈) 구간 */
    var th = visP.twinHold;
    var twinOn = !!(th && now >= th.t0 && now < th.until);
    var twinA = twinOn ? Math.min(1, (now - th.t0) / 0.05) * Math.min(1, Math.max(0, (th.until - now) / 0.05)) : 0;

    var auraA = 0;
    if (cast) {
      var ce = now - cast.t0, ctReal = Math.max(0.12, cast.ct);
      if (ce >= 0 && ce < ctReal + 0.28) { auraA = clamp(ce / Math.max(0.08, ctReal * 0.55), 0, 1) * clamp((ctReal + 0.28 - ce) / 0.25, 0, 1) * (0.62 + 0.18 * Math.sin(now * 11)); }
    }
    if (twinOn) { auraA = 0; }
    if (auraA > 0.02) { drawCastAura(cast, X + pose.dx * M, Y + pose.dy * M, H, Wd, now, auraA); }
    if (twinA > 0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      var tgGlow = ctx.createRadialGradient(CX, CY - H * 0.5, 0, CX, CY - H * 0.5, Wd * 1.15);
      tgGlow.addColorStop(0, rgba('#7fd2ff', 0.46 * twinA)); tgGlow.addColorStop(0.5, rgba('#4aa8f0', 0.26 * twinA)); tgGlow.addColorStop(1, rgba('#4aa8f0', 0));
      ctx.fillStyle = tgGlow; ctx.beginPath(); ctx.arc(CX, CY - H * 0.5, Wd * 1.15, 0, TAU); ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.fillStyle = 'rgba(18,26,20,0.30)';
    var shS = 1 - pose.lift * 1.1;
    ctx.beginPath(); ctx.ellipse(X + pose.dx * M, Y + pose.dy * M + 2, Wd * 0.4 * shS, Math.max(3, H * 0.075) * shS, 0, 0, TAU); ctx.fill();
    if (now - visP.hurtT < 0.25) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = (1 - (now - visP.hurtT) / 0.25) * 0.5;
      var gg = ctx.createRadialGradient(CX, CY - H * 0.5, 0, CX, CY - H * 0.5, Wd * 0.95);
      gg.addColorStop(0, 'rgba(255,90,70,0.65)'); gg.addColorStop(1, 'rgba(255,90,70,0)');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(CX, CY - H * 0.5, Wd * 0.95, 0, TAU); ctx.fill(); ctx.restore();
    }
    if (sdhSt) {
      /* v984 — 시트 B안 스프라이트: 발바닥 anchor 를 캐릭터 발 위치(X+pose.dx·M, Y+pose.dy·M)에 맞춰 그대로 그립니다
         (기존 도령의 들뜸·기울기·늘어남 연출 없이 동작 프레임만으로 보여 줍니다 · 좌우 반전은 anchor 기준) */
      sdhPaint(now, sdhSt, X + pose.dx * M, Y + pose.dy * M, H);
    } else {
    ctx.save();
    ctx.translate(CX, CY - bob); ctx.rotate(pose.rot); ctx.scale(pose.sx, pose.sy);
    if (im) {
      ctx.save(); ctx.scale(visP.face, 1);
      if (twinA > 0) {
        /* v834 — 푸른·하늘빛 발광 실루엣(쌍검 포즈) */
        var silB = charSil('#7ccfff');
        if (silB) {
          ctx.drawImage(silB, -Wd / 2, -H, Wd, H);
          var silW = charSil('#ffffff');
          if (silW) {
            ctx.save(); ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = (0.18 + 0.07 * Math.sin(now * 15)) * twinA;
            ctx.drawImage(silW, -Wd / 2, -H, Wd, H);
            ctx.restore();
          }
          ctx.lineCap = 'round';
          for (var bk = 0; bk < 2; bk++) {
            var by0 = -H * (0.46 + bk * 0.06), bx0 = Wd * 0.02, bx1 = Wd * (0.78 + bk * 0.18), by1 = -H * (0.56 + bk * 0.085);
            ctx.strokeStyle = rgba('#6dc7ff', 0.78 * twinA); ctx.lineWidth = Math.max(2.2, Wd * 0.11);
            ctx.beginPath(); ctx.moveTo(bx0, by0); ctx.lineTo(bx1, by1); ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * twinA) + ')'; ctx.lineWidth = Math.max(1.2, Wd * 0.045);
            ctx.beginPath(); ctx.moveTo(bx0, by0); ctx.lineTo(bx1, by1); ctx.stroke();
          }
        } else {
          ctx.fillStyle = '#6dc7ff'; ctx.beginPath(); ctx.arc(0, -H * 0.5, H * 0.32, 0, TAU); ctx.fill();
        }
      } else {
        ctx.drawImage(im, -Wd / 2, -H, Wd, H);
      }
      ctx.restore();
    } else {
      ctx.fillStyle = '#1f3b2c'; ctx.strokeStyle = '#f7f1df'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, -H * 0.5, H * 0.32, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f7f1df'; ctx.font = '800 ' + Math.round(H * 0.3) + 'px Pretendard,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('나', 0, -H * 0.5 + 0.5);
    }
    ctx.restore();
    }
    if (active) { drawWeaponTrail(cast, now, CX, CY - H * 0.52, H, Wd); }
    ctx.strokeStyle = 'rgba(31,59,44,0.35)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(X + pose.dx * M, Y + pose.dy * M + 1, Wd * 0.34, H * 0.05, 0, 0, TAU); ctx.stroke();
    /* 시전 진행 호 + 이름 */
    if (sim.t < sim.castingUntil - EPS && sim.castEntry) {
      var e2 = sim.castEntry, span = Math.max(0.05, sim.castingUntil - sim.castStart);
      var pr = clamp((sim.t - sim.castStart) / span, 0, 1);
      var palc = skillPal(e2.id);
      ctx.strokeStyle = palc[0]; ctx.lineWidth = 3; ctx.globalAlpha = 0.92;
      var crR = Math.max(Wd * 0.52 + 6, 0.78 * MFX);
      ctx.strokeStyle = palc[1] || '#fff'; ctx.lineWidth = 5; ctx.globalAlpha = 0.55;
      ctx.beginPath(); ctx.ellipse(CX, CY + 2, crR, crR * 0.36, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = palc[0]; ctx.lineWidth = 3.4; ctx.globalAlpha = 0.95;
      ctx.beginPath(); ctx.ellipse(CX, CY + 2, crR, crR * 0.36, 0, -Math.PI / 2, -Math.PI / 2 + TAU * pr); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    if (sim.t < sim.castingUntil - EPS && sim.castEntry) {
      var ce2 = sim.castEntry, sp2 = Math.max(0.05, sim.castingUntil - sim.castStart);
      var pr2 = clamp((sim.t - sim.castStart) / sp2, 0, 1), pc2 = skillPal(ce2.id);
      var lab = sim.castLabel + (ce2.ch && ce2.chainOn && ce2.ch.name ? ' → ' + ce2.ch.name : '');
      ctx.save(); ctx.font = '800 8.5px Pretendard,"Noto Sans KR",sans-serif';
      var lw2 = Math.min(cssW - 12, ctx.measureText(lab).width + 18), lx = 6, ly = cssH - 24;
      ctx.fillStyle = 'rgba(255,253,247,0.94)'; roundRectPath(lx, ly, lw2, 17, 8.5); ctx.fill();
      ctx.strokeStyle = rgba(pc2[0], 0.75); ctx.lineWidth = 1; roundRectPath(lx, ly, lw2, 17, 8.5); ctx.stroke();
      ctx.save(); roundRectPath(lx + 1, ly + 1, Math.max(2, (lw2 - 2) * pr2), 15, 7.5); ctx.clip();
      ctx.fillStyle = rgba(pc2[0], 0.24); ctx.fillRect(lx, ly, lw2, 17); ctx.restore();
      ctx.fillStyle = '#1e2436'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(lab, lx + 8, ly + 9.2);
      ctx.restore();
    }
  }

  /* v811 — 월식 출발 자리에 남는 보라색 그림자 분신 */
  function drawShadowClone(now) {
    var sh = visP.shadow;
    if (!sh || now > sh.until) { return; }
    var k = M, H = Math.max(42, 1.95 * k), W = H * 0.62;
    var gx = PX(sh.x), gy = PY(sh.y);
    var a = now - sh.t0;
    var al = clamp(Math.min(1, a / 0.15 + 0.35) * Math.min(1, (sh.until - now) / 0.4) * 0.62, 0, 1);
    ctx.save(); ctx.globalAlpha = al;
    var gr = ctx.createRadialGradient(gx, gy - H * 0.5, 0, gx, gy - H * 0.5, H * 0.72);
    gr.addColorStop(0, 'rgba(226,196,255,0.5)'); gr.addColorStop(0.5, 'rgba(143,95,216,0.46)'); gr.addColorStop(1, 'rgba(143,95,216,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(gx, gy - H * 0.5, W * 0.58, H * 0.6, 0, 0, TAU); ctx.fill();
    var im = imgGet(IMG_SRC.char);
    if (im) { ctx.globalAlpha = al * 0.62; ctx.drawImage(im, gx - W / 2, gy - H, W, H); }
    ctx.globalAlpha = al * 0.9; ctx.strokeStyle = 'rgba(226,196,255,0.85)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(gx, gy + 1, W * 0.34, H * 0.06, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  function drawActors(now, dt) {
    var list = [], i;
    for (i = 0; i < sim.mobs.length; i++) {
      var m = sim.mobs[i];
      if (m.alive) {
        list.push({ y: m.y, mob: m });
      } else {
        var vm = visMob[m.id];
        if (vm && vm.alive) { vm.alive = false; }
        drawRespawnMark(m, now);
      }
    }
    list.push({ y: sim.player.y, player: true });
    list.sort(function (a, b) { return a.y - b.y; });
    for (i = 0; i < list.length; i++) {
      if (list[i].player) { drawPlayer(now, dt); } else { drawMob(list[i].mob, now, dt); }
    }
  }

  /* ---------- 이펙트 그리기 ---------- */
  function drawFxLayer(now, groundOnly) {
    for (var i = 0; i < vfx.length; i++) {
      var f = vfx[i];
      /* v812 — follow:true 이펙트(회전하는 칼날)는 시전 중 캐릭터(px,py)를 매 프레임 따라갑니다 */
      if (f.follow && sim) { f.x = sim.player.x; f.y = sim.player.y; }
      if (now < f.t0 || now > f.t0 + f.dur) { continue; }
      if (f.k === 'bigBang') { if (groundOnly) { continue; } }
      else if (!!GROUND_KINDS[f.k] !== !!groundOnly) { continue; }
      drawFx(f, clamp((now - f.t0) / f.dur, 0, 1), now);
    }
  }
  function drawFxText(now) {
    for (var i = 0; i < vfx.length; i++) {
      var f = vfx[i];
      if (f.k !== 'bigBang' || now < f.t0 || now > f.t0 + f.dur) { continue; }
      fxBigBang(f, clamp((now - f.t0) / f.dur, 0, 1), true);
    }
  }
  function fxDraw(f, p, T) {
    switch (f.k) {
      case 'slash': fxSlash(f, p); break;
      case 'singleSlash': fxSingleSlash(f, p); break;
      case 'stab': fxStab(f, p); break;
      case 'thrust': fxThrust(f, p); break;
      case 'impact': fxImpact(f, p); break;
      case 'tick': fxTick(f, p); break;
      case 'groundRing': fxGroundRing(f, p); break;
      case 'cross': fxCross(f, p); break;
      case 'flurry': fxFlurry(f, p); break;
      case 'spinRing': fxSpinRing(f, p); break;
      case 'tripleFan': fxTripleFan(f, p); break;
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
      case 'wardPulse': fxWardPulse(f, p); break;
      case 'aura': fxAura(f, p, T); break;
      case 'roar': fxRoar(f, p); break;
      case 'barrier': fxBarrier(f, p, T); break;
      case 'barrierSpark': fxBarrierSpark(f, p, T); break;
      case 'blades': fxBlades(f, p, T); break;
      case 'circleGlow': fxCircleGlow(f, p, T); break;
      case 'dashTrail': fxDashTrail(f, p); break;
      case 'waveRect': fxWaveRect(f, p); break;
      case 'spinSlash': fxSpinSlash(f, p); break;
      case 'iai': fxIai(f, p); break;
      case 'eclipse': fxEclipse(f, p, T); break;
      case 'ghostDash': fxGhostDash(f, p); break;
      case 'ghostStep': fxGhostStep(f, p); break;
      case 'twinDraw': fxTwinDraw(f, p); break;
      case 'twinSlashLines': fxTwinSlashLines(f, p); break;
      case 'twinPathFade': fxTwinPathFade(f, p); break;
      case 'twinRing': fxTwinRing(f, p); break;
      case 'twinFlash': fxTwinFlash(f, p); break;
      case 'dustPuff': fxDustPuff(f, p); break;
      case 'suction': fxSuction(f, p, T); break;
      case 'harmony': fxHarmony(f, p); break;
      case 'spiral': fxSpiral(f, p, T); break;
      case 'chainLine': fxChainLine(f, p); break;
      case 'prison': fxPrison(f, p); break;
      case 'lantern': fxLantern(f, p, T); break;
      case 'line': fxLine(f, p); break;
      case 'landShock': fxLandShock(f, p); break;
      case 'teleportPuff': fxTeleportPuff(f, p); break;
      case 'shockLines': fxShockLines(f, p); break;
      case 'bigBang': fxBigBang(f, p, false); break;
      case 'healPlus': fxHealPlus(f, p); break;
    }
  }
  function drawFx(f, p, T) { fxDraw(f, p, T); }
  function fxP(x) { return PX(x); }
  function fxY(f) { return PY(f.y) - ((f.lift == null ? 0 : f.lift) * M); }

  function fxSlash(f, p) {
    var q = easeOutCubic(p), alpha = 1 - p * 0.8;
    var X = fxP(f.x), Y = fxY(f), R = f.R * MFX;
    var span = f.n > 1 ? 1.7 : 1.45, i;
    ctx.save(); ctx.lineCap = 'round';
    if (f.ghosty) { ctx.globalAlpha = 0.78; }
    for (i = 0; i < f.n; i++) {
      var ai = f.ang + (i - (f.n - 1) / 2) * 0.55;
      var s0 = ai - span / 2, s1 = s0 + span * q, rr0 = R * (1 - i * 0.1);
      ctx.strokeStyle = rgba(f.col, 0.22 * alpha); ctx.lineWidth = (f.wid * 3.0) * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, rr0, s0, s1); ctx.stroke();
      ctx.strokeStyle = rgba(f.col, 0.95 * alpha); ctx.lineWidth = (f.wid) * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, rr0, s0, s1); ctx.stroke();
      ctx.strokeStyle = rgba(f.col2, 0.85 * alpha); ctx.lineWidth = (Math.max(1.6, f.wid * 0.42)) * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, rr0, s0 + span * q * 0.28, s1); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.8 * alpha) + ')'; ctx.lineWidth = (Math.max(1.1, f.wid * 0.22)) * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, rr0, s0 + span * q * 0.5, s1); ctx.stroke();
    }
    if (p < 0.4) {
      var tipa = f.ang + span / 2, tx = X + Math.cos(tipa) * R, ty = Y + Math.sin(tipa) * R;
      ctx.fillStyle = rgba(f.col2, Math.max(0, (0.7 - p) * 1.3));
      ctx.beginPath(); ctx.arc(tx, ty, Math.max(2, R * 0.07), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function fxSingleSlash(f, p) {
    var q = easeOutCubic(p), alpha = 1 - p * 0.8;
    var X = fxP(f.x), Y = fxY(f), R = f.R * MFX;
    var span = 2.0, s0 = f.ang - span / 2, s1 = s0 + span * q;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.col, 0.2 * alpha); ctx.lineWidth = (f.wid * 3.2) * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, R, s0, s1); ctx.stroke();
    ctx.strokeStyle = rgba(f.col, 0.96 * alpha); ctx.lineWidth = (f.wid) * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, R, s0, s1); ctx.stroke();
    ctx.strokeStyle = rgba(f.col2, 0.95 * alpha); ctx.lineWidth = (Math.max(1.8, f.wid * 0.52)) * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, R, s0 + span * q * 0.35, s1); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * alpha) + ')'; ctx.lineWidth = (Math.max(1.2, f.wid * 0.22)) * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, R, s0 + span * q * 0.55, s1); ctx.stroke();
    if (p < 0.5) {
      var tx = X + Math.cos(s1) * R, ty = Y + Math.sin(s1) * R;
      ctx.fillStyle = rgba(f.col2, Math.max(0, 0.75 - p * 1.3));
      ctx.beginPath(); ctx.arc(tx, ty, Math.max(2.5, R * 0.08), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function fxStab(f, p) {
    var X1 = fxP(f.x1), Y1 = PY(f.y1) - 0.85 * M;
    var X2 = fxP(f.x2), Y2 = PY(f.y2) - ((f.lift == null ? 0.62 : f.lift) * M);
    var q = easeOutCubic(clamp(p / 0.3, 0, 1)), alpha = 1 - clamp((p - 0.45) / 0.55, 0, 1);
    var ex = lerp(X1, X2, q), ey = lerp(Y1, Y2, q);
    var ang = Math.atan2(Y2 - Y1, X2 - X1), nx = -Math.sin(ang), ny = Math.cos(ang), s;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.col, 0.22 * alpha); ctx.lineWidth = (20) * FX_LW;
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(ex, ey); ctx.stroke();
    for (s = -1; s <= 1; s++) {
      var off = s * 0.14 * MFX;
      ctx.strokeStyle = rgba(f.col, (s === 0 ? 0.95 : 0.6) * alpha); ctx.lineWidth = (s === 0 ? 6 : 3) * FX_LW;
      ctx.beginPath(); ctx.moveTo(X1 + nx * off * 0.4, Y1 + ny * off * 0.4); ctx.lineTo(ex + nx * off, ey + ny * off); ctx.stroke();
    }
    ctx.strokeStyle = rgba(f.col2, 0.95 * alpha); ctx.lineWidth = (2.8) * FX_LW;
    ctx.beginPath(); ctx.moveTo(lerp(X1, ex, 0.12), lerp(Y1, ey, 0.12)); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.9 * alpha) + ')'; ctx.lineWidth = (1.3) * FX_LW;
    ctx.beginPath(); ctx.moveTo(lerp(X1, ex, 0.2), lerp(Y1, ey, 0.2)); ctx.lineTo(ex, ey); ctx.stroke();
    if (q > 0.7) {
      var st = Math.min(1, (q - 0.7) / 0.3) * alpha, L = (f.big ? 0.62 : 0.42) * MFX, k;
      for (k = 0; k < 8; k++) {
        var a = ang + k * Math.PI / 4 + 0.2, Lk = L * (k % 2 ? 0.55 : 1);
        ctx.strokeStyle = rgba(k % 2 ? f.col2 : '#ffffff', 0.9 * st); ctx.lineWidth = (k % 2 ? 1.5 : 2) * FX_LW;
        ctx.beginPath(); ctx.moveTo(X2 + Math.cos(a) * 2, Y2 + Math.sin(a) * 2); ctx.lineTo(X2 + Math.cos(a) * Lk, Y2 + Math.sin(a) * Lk); ctx.stroke();
      }
      var gr = ctx.createRadialGradient(X2, Y2, 0, X2, Y2, 0.5 * MFX);
      gr.addColorStop(0, rgba(f.col2, 0.8 * st)); gr.addColorStop(1, rgba(f.col, 0));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X2, Y2, 0.5 * MFX, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function fxThrust(f, p) {
    var X1 = fxP(f.x1), Y1 = PY(f.y1) - 0.88 * M;
    var X2 = fxP(f.x2), Y2 = PY(f.y2) - ((f.lift == null ? 0.62 : f.lift) * M);
    var q = clamp(p / 0.35, 0, 1), alpha = 1 - p * 0.85;
    var ex = lerp(X1, X2, easeOut(q)), ey = lerp(Y1, Y2, easeOut(q));
    var wMain = f.thin ? 2.8 : 4.6, wGlow = f.thin ? 8 : 12;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.col, 0.25 * alpha); ctx.lineWidth = (wGlow) * FX_LW;
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = rgba(f.col, 0.95 * alpha); ctx.lineWidth = (wMain) * FX_LW;
    ctx.beginPath(); ctx.moveTo(lerp(X1, X2, 0.12), lerp(Y1, Y2, 0.12)); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = rgba(f.col2, 0.9 * alpha); ctx.lineWidth = (Math.max(1.4, wMain * 0.42)) * FX_LW;
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * alpha) + ')'; ctx.lineWidth = (1.3) * FX_LW;
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(ex, ey); ctx.stroke();
    if (p < 0.6) {
      var ang = Math.atan2(Y2 - Y1, X2 - X1), L = 0.42 * MFX * (1 - p * 0.4), k;
      for (k = 0; k < 4; k++) {
        var a = ang + (k - 1.5) * 0.55;
        ctx.strokeStyle = rgba(k % 2 ? f.col2 : '#fff', Math.max(0, (0.85 - p) * 1.2)); ctx.lineWidth = (1.8) * FX_LW;
        ctx.beginPath(); ctx.moveTo(X2, Y2); ctx.lineTo(X2 + Math.cos(a) * L, Y2 + Math.sin(a) * L); ctx.stroke();
      }
    }
    ctx.restore();
  }
  function fxImpact(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * MFX * easeOut(p), alpha = 1 - p, i;
    ctx.save();
    if (p < 0.3) {
      var gr = ctx.createRadialGradient(X, Y, 0, X, Y, Math.max(4, R * 1.1));
      gr.addColorStop(0, 'rgba(255,255,255,' + (0.8 * alpha) + ')');
      gr.addColorStop(0.3, rgba(f.col2, 0.85 * alpha));
      gr.addColorStop(0.6, rgba(f.col, 0.55 * alpha));
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, Math.max(4, R * 1.1), 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = rgba(f.col, 0.9 * alpha); ctx.lineWidth = (f.soft ? 1.6 : 2.4) * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(f.col2, 0.68 * alpha); ctx.lineWidth = (1.3) * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, R * 0.72, 0, TAU); ctx.stroke();
    if (!f.soft) {
      ctx.lineWidth = (1.7) * FX_LW; ctx.strokeStyle = rgba(f.col2, 0.85 * alpha);
      for (i = 0; i < 6; i++) {
        var a = i * Math.PI / 3 + f.x * 3.1, r0 = R * 0.35, r1 = R * (1.15 + 0.2 * Math.sin(i * 2.3));
        ctx.beginPath(); ctx.moveTo(X + Math.cos(a) * r0, Y + Math.sin(a) * r0); ctx.lineTo(X + Math.cos(a) * r1, Y + Math.sin(a) * r1); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.7 * alpha) + ')'; ctx.lineWidth = (1) * FX_LW;
      for (i = 0; i < 6; i++) {
        var aj = i * Math.PI / 3 + f.x * 3.1;
        ctx.beginPath(); ctx.moveTo(X + Math.cos(aj) * R * 0.35, Y + Math.sin(aj) * R * 0.35); ctx.lineTo(X + Math.cos(aj) * R, Y + Math.sin(aj) * R); ctx.stroke();
      }
    }
    ctx.restore();
  }
  function fxTick(f, p) {
    var X = fxP(f.x), Y = fxY(f), a = 1 - p, R = 0.34 * MFX * (0.6 + 0.6 * easeOut(p)), i;
    ctx.save(); ctx.globalAlpha = clamp(a, 0, 1);
    ctx.strokeStyle = rgba(f.col, 0.85); ctx.lineWidth = (1.6) * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
    var seed = (f.seed || 0) * 1.7;
    ctx.strokeStyle = rgba(f.col2, 0.9); ctx.lineWidth = (1.3) * FX_LW;
    for (i = 0; i < 4; i++) {
      var ang = seed + i * Math.PI / 2 + 0.4;
      ctx.beginPath(); ctx.moveTo(X + Math.cos(ang) * R * 0.5, Y + Math.sin(ang) * R * 0.5); ctx.lineTo(X + Math.cos(ang) * R * 1.5, Y + Math.sin(ang) * R * 1.5); ctx.stroke();
    }
    ctx.restore();
  }
  function fxGroundRing(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * (f.m ? M : MFX), alpha = (1 - p) * 0.9;
    ctx.save();
    ctx.strokeStyle = rgba(f.col, alpha * 0.85); ctx.lineWidth = (3.2 * (1 - p) + 1) * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, R * (0.25 + 0.75 * easeOut(p)), 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(f.col2, alpha * 0.65); ctx.lineWidth = (1.4) * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, R * (0.25 + 0.75 * easeOut(p)), 0, TAU); ctx.stroke();
    ctx.restore();
  }
  function fxCross(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * MFX;
    var q = easeOutCubic(clamp(p / 0.35, 0, 1)), alpha = 1 - clamp((p - 0.45) / 0.55, 0, 1);
    var a0 = f.ang || 0, lens = 45 * Math.PI / 180, wid = f.wid || 7, k;
    ctx.save(); ctx.lineCap = 'round';
    for (k = 0; k < 2; k++) {
      var a = a0 + (k ? 1 : -1) * lens, dx = Math.cos(a) * R * q, dy = Math.sin(a) * R * q;
      var col = k ? f.col2 : f.col;
      ctx.strokeStyle = rgba(f.col, 0.24 * alpha); ctx.lineWidth = (wid * 3.0) * FX_LW;
      ctx.beginPath(); ctx.moveTo(X - dx, Y - dy); ctx.lineTo(X + dx, Y + dy); ctx.stroke();
      ctx.strokeStyle = rgba(col, 0.95 * alpha); ctx.lineWidth = (wid) * FX_LW;
      ctx.beginPath(); ctx.moveTo(X - dx, Y - dy); ctx.lineTo(X + dx, Y + dy); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.9 * alpha) + ')'; ctx.lineWidth = (1.8) * FX_LW;
      ctx.beginPath(); ctx.moveTo(X - dx * 0.75, Y - dy * 0.75); ctx.lineTo(X + dx * 0.75, Y + dy * 0.75); ctx.stroke();
    }
    if (p < 0.5) {
      var st = (0.5 - p) * 2;
      var gr = ctx.createRadialGradient(X, Y, 0, X, Y, R * 0.55);
      gr.addColorStop(0, 'rgba(255,255,255,' + (0.9 * st) + ')'); gr.addColorStop(0.5, rgba(f.col2, 0.5 * st)); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, R * 0.55, 0, TAU); ctx.fill();
      for (k = 0; k < 4; k++) {
        var aj = a0 + k * Math.PI / 4 + Math.PI / 8;
        ctx.strokeStyle = rgba(f.col2, 0.85 * st); ctx.lineWidth = (1.8) * FX_LW;
        ctx.beginPath(); ctx.moveTo(X + Math.cos(aj) * R * 0.15, Y + Math.sin(aj) * R * 0.15); ctx.lineTo(X + Math.cos(aj) * R * 0.78, Y + Math.sin(aj) * R * 0.78); ctx.stroke();
      }
    }
    ctx.restore();
  }
  function fxFlurry(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * (f.m ? M : MFX), n = f.n || 6, seed = f.seed || 1, k;
    ctx.save(); ctx.lineCap = 'round';
    for (k = 0; k < n; k++) {
      var st = (k / n) * 0.62, lp = (p - st) / 0.34;
      if (lp < 0 || lp > 1) { continue; }
      var q = easeOutCubic(lp), alpha = 1 - lp * 0.75;
      var sa = seed * 13.7 + k * 2.399, ang = sa % TAU, offx = Math.cos(sa * 1.7) * R * 0.34, offy = Math.sin(sa * 2.3) * R * 0.28;
      var col = (k % 3 === 1) ? f.col2 : f.col, cx = X + offx, cy = Y + offy;
      if (f.punch) {
        var rr = R * (0.32 + 0.14 * (k % 3)) * (0.5 + 0.5 * q), r;
        ctx.strokeStyle = rgba(col, 0.9 * alpha); ctx.lineWidth = (4 * (1 - lp) + 1) * FX_LW;
        ctx.beginPath(); ctx.arc(cx, cy, rr, 0, TAU); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * alpha) + ')'; ctx.lineWidth = (1.8) * FX_LW;
        for (r = 0; r < 5; r++) { var ra = ang + r * TAU / 5; ctx.beginPath(); ctx.moveTo(cx + Math.cos(ra) * rr * 0.3, cy + Math.sin(ra) * rr * 0.3); ctx.lineTo(cx + Math.cos(ra) * rr * 1.35, cy + Math.sin(ra) * rr * 1.35); ctx.stroke(); }
        continue;
      }
      var span = 1.25 + (k % 3) * 0.25, dirn = k % 2 ? 1 : -1;
      var a0 = ang - span / 2 * dirn, a1 = a0 + span * q * dirn, lo = Math.min(a0, a1), hi = Math.max(a0, a1);
      var rr2 = R * (0.78 + (k % 4) * 0.06);
      ctx.strokeStyle = rgba(f.col, 0.2 * alpha); ctx.lineWidth = (12) * FX_LW;
      ctx.beginPath(); ctx.arc(cx, cy, rr2, lo, hi); ctx.stroke();
      ctx.strokeStyle = rgba(col, 0.95 * alpha); ctx.lineWidth = (4) * FX_LW;
      ctx.beginPath(); ctx.arc(cx, cy, rr2, lo, hi); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * alpha) + ')'; ctx.lineWidth = (1.4) * FX_LW;
      ctx.beginPath(); ctx.arc(cx, cy, rr2, lo, hi); ctx.stroke();
      ctx.strokeStyle = rgba(f.col2, 0.35 * alpha); ctx.lineWidth = (1.1) * FX_LW;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a0) * R * 0.4, cy + Math.sin(a0) * R * 0.4); ctx.lineTo(cx + Math.cos(a0) * R * 0.95, cy + Math.sin(a0) * R * 0.95); ctx.stroke();
    }
    ctx.restore();
  }
  function fxSpinRing(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * (f.m ? M : MFX);
    var q = easeOutCubic(clamp(p / 0.4, 0, 1)), alpha = 1 - clamp((p - 0.5) / 0.5, 0, 1), dir = f.dir || 1, k;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.col, 0.28 * alpha); ctx.lineWidth = (2) * FX_LW;
    ctx.setLineDash([9, 6]); ctx.lineDashOffset = -dir * q * 60;
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    for (k = 0; k < 3; k++) {
      var a0 = dir * q * 5.2 + k * TAU / 3, a1 = a0 + dir * (1.5 + 0.9 * q), col = k === 1 ? f.col2 : f.col;
      ctx.strokeStyle = rgba(f.col, 0.22 * alpha); ctx.lineWidth = (14) * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, R * (0.84 + k * 0.06), a0, a1, dir < 0); ctx.stroke();
      ctx.strokeStyle = rgba(col, 0.95 * alpha); ctx.lineWidth = (4.4) * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, R * (0.84 + k * 0.06), a0, a1, dir < 0); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * alpha) + ')'; ctx.lineWidth = (1.4) * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, R * (0.84 + k * 0.06), a0, a1, dir < 0); ctx.stroke();
    }
    ctx.restore();
  }
  function fxTripleFan(f, p) {
    var X1 = fxP(f.x1), Y1 = PY(f.y1) - 0.85 * M;
    var X2 = fxP(f.x2), Y2 = PY(f.y2) - ((f.lift == null ? 0.62 : f.lift) * M);
    var baseAng = Math.atan2(Y2 - Y1, X2 - X1), len = Math.hypot(X2 - X1, Y2 - Y1);
    var q = easeOutCubic(clamp(p / 0.3, 0, 1)), alpha = 1 - clamp((p - 0.5) / 0.5, 0, 1);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    var spread = f.spreadA || 0.3, tips = [], k;
    for (k = -1; k <= 1; k++) {
      var a = baseAng + k * spread, ex = X1 + Math.cos(a) * len, ey = Y1 + Math.sin(a) * len;
      tips.push([ex, ey]);
      var qq = easeOutCubic(clamp((p - (k + 1) * 0.04) / 0.3, 0, 1));
      var tx = lerp(X1, ex, qq), ty = lerp(Y1, ey, qq);
      ctx.strokeStyle = rgba(f.col, 0.22 * alpha); ctx.lineWidth = (12) * FX_LW;
      ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.strokeStyle = rgba(k === 0 ? f.col : f.col2, 0.92 * alpha); ctx.lineWidth = (k === 0 ? 4.2 : 3) * FX_LW;
      ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * alpha) + ')'; ctx.lineWidth = (1.3) * FX_LW;
      ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(tx, ty); ctx.stroke();
    }
    if (q > 0.75) {
      var ta = (q - 0.75) / 0.25 * alpha;
      ctx.strokeStyle = rgba(f.col2, 0.8 * ta); ctx.lineWidth = (1.8) * FX_LW;
      ctx.beginPath(); ctx.moveTo(tips[0][0], tips[0][1]); ctx.lineTo(tips[2][0], tips[2][1]); ctx.stroke();
    }
    ctx.restore();
  }
  function fxInk(f, p) {
    var X1 = fxP(f.x1), Y1 = PY(f.y1) - 0.8 * M;
    var X2 = fxP(f.x2), Y2 = PY(f.y2) - ((f.lift == null ? 0.62 : f.lift) * M);
    var q = easeOutCubic(clamp(p / 0.5, 0, 1)), alpha = 1 - clamp((p - 0.55) / 0.45, 0, 1);
    var mx = (X1 + X2) / 2 + (Y2 - Y1) * 0.16 * (f.ang || 1), my = (Y1 + Y2) / 2 - (X2 - X1) * 0.16 * (f.ang || 1);
    ctx.save(); ctx.lineCap = 'round';
    var w = (f.big ? 12 : 8) * (0.6 + 0.4 * q), steps = 18, i;
    ctx.strokeStyle = rgba(f.col || '#c9982e', 0.3 * alpha); ctx.lineWidth = (w * 1.5) * FX_LW;
    ctx.beginPath(); ctx.moveTo(X1, Y1);
    var ex = X1, ey = Y1;
    for (i = 1; i <= steps * q; i++) {
      var t = i / steps, u = 1 - t;
      ex = u * u * X1 + 2 * u * t * mx + t * t * X2; ey = u * u * Y1 + 2 * u * t * my + t * t * Y2;
      ctx.lineTo(ex, ey);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(40,34,38,' + (0.9 * alpha) + ')'; ctx.lineWidth = (w) * FX_LW; ctx.stroke();
    ctx.strokeStyle = rgba(f.col2 || '#e8cf7a', 0.85 * alpha); ctx.lineWidth = (Math.max(1.5, w * 0.28)) * FX_LW; ctx.stroke();
    ctx.fillStyle = rgba(f.col || '#e8cf7a', 0.95 * alpha);
    ctx.beginPath(); ctx.arc(ex, ey, w * 0.75, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function fxInkSplash(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * MFX * (0.5 + 0.5 * easeOut(p)), alpha = 1 - p, i;
    ctx.save();
    ctx.fillStyle = rgba(f.col || '#c9982e', 0.18 * alpha); ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(f.col || '#c9982e', 0.7 * alpha); ctx.lineWidth = (3) * FX_LW; ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(f.col2 || '#e8cf7a', 0.6 * alpha); ctx.lineWidth = (1.5) * FX_LW; ctx.beginPath(); ctx.arc(X, Y, R * 0.7, 0, TAU); ctx.stroke();
    ctx.fillStyle = rgba(f.col || '#c9982e', 0.8 * alpha);
    for (i = 0; i < 9; i++) {
      var a = i * 0.7 + 0.3, rr = R * (0.55 + 0.45 * ((i * 37) % 10) / 10);
      ctx.beginPath(); ctx.arc(X + Math.cos(a) * rr, Y + Math.sin(a) * rr * 0.9, R * 0.07 + (i % 3) * 1.3, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function fxProj(f, p, T) {
    var X0 = fxP(f.ax), Y0 = PY(f.ay) - (f.lift == null ? 0.9 : f.lift) * M;
    var X1 = fxP(f.bx), Y1 = PY(f.by) - (f.liftTo == null ? 0.62 : f.liftTo) * M;
    var q = p, X = lerp(X0, X1, q), Y = lerp(Y0, Y1, q), ang = Math.atan2(Y1 - Y0, X1 - X0), i;
    ctx.save();
    for (i = 1; i <= 5; i++) {
      var tq = Math.max(0, q - i * 0.045), TX = lerp(X0, X1, tq), TY = lerp(Y0, Y1, tq);
      ctx.fillStyle = rgba(f.col, 0.34 - i * 0.05);
      ctx.beginPath(); ctx.arc(TX, TY, Math.max(1.4, M * 0.1 * (1 - i * 0.13)), 0, TAU); ctx.fill();
    }
    ctx.translate(X, Y); ctx.rotate(ang);
    var k = M, sub = f.sub;
    if (sub === 'arrow' || sub === 'pierce' || sub === 'aimed' || sub === 'boomarrow') {
      var L = (sub === 'aimed' ? 0.9 : 0.7) * k;
      ctx.strokeStyle = rgba(f.col, 0.95); ctx.lineWidth = (sub === 'aimed' ? 3 : 2.4) * FX_LW;
      ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(L * 0.5, 0); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(L * 0.62, 0); ctx.lineTo(L * 0.2, -0.14 * k); ctx.lineTo(L * 0.2, 0.14 * k); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = rgba(f.col, 0.8); ctx.lineWidth = (1) * FX_LW;
      ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(-L * 0.72, -0.16 * k); ctx.moveTo(-L, 0); ctx.lineTo(-L * 0.72, 0.16 * k); ctx.stroke();
    } else if (sub === 'fireball') {
      var gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.42 * k);
      gr.addColorStop(0, 'rgba(255,250,220,.98)'); gr.addColorStop(0.35, rgba(f.col, 0.95)); gr.addColorStop(1, rgba(f.col, 0));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, 0.42 * k, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,217,122,0.9)'; ctx.beginPath(); ctx.arc(0, 0, 0.12 * k, 0, TAU); ctx.fill();
    } else if (sub === 'icearrow') {
      ctx.fillStyle = rgba(f.col, 0.95); ctx.strokeStyle = '#fff'; ctx.lineWidth = (1.2) * FX_LW;
      ctx.beginPath(); ctx.moveTo(0.42 * k, 0); ctx.lineTo(0, -0.12 * k); ctx.lineTo(-0.42 * k, 0); ctx.lineTo(0, 0.12 * k); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (sub === 'orb') {
      var gr2 = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.4 * k);
      gr2.addColorStop(0, 'rgba(240,210,255,.95)'); gr2.addColorStop(0.45, rgba(f.col, 0.92)); gr2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr2; ctx.beginPath(); ctx.arc(0, 0, 0.4 * k, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(30,10,45,.9)'; ctx.beginPath(); ctx.arc(0, 0, 0.13 * k, 0, TAU); ctx.fill();
    } else if (sub === 'card') {
      ctx.rotate(T * 9);
      ctx.fillStyle = '#f8efd9'; ctx.strokeStyle = rgba(f.col, 0.95); ctx.lineWidth = (2) * FX_LW;
      roundRectPath(-0.19 * k, -0.27 * k, 0.38 * k, 0.54 * k, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = rgba(f.col, 0.9); ctx.fillRect(-0.045 * k, -0.17 * k, 0.09 * k, 0.34 * k); ctx.fillRect(-0.12 * k, -0.04 * k, 0.24 * k, 0.08 * k);
    } else if (sub === 'ghost') {
      ctx.fillStyle = rgba(f.col, 0.8);
      ctx.beginPath(); ctx.ellipse(0, 0, 0.34 * k, 0.24 * k, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-0.34 * k, 0); ctx.quadraticCurveTo(-0.55 * k, 0.14 * k, -0.72 * k, 0.02 * k); ctx.quadraticCurveTo(-0.52 * k, -0.1 * k, -0.34 * k, -0.06 * k); ctx.fill();
      ctx.fillStyle = 'rgba(10,10,20,.85)';
      ctx.beginPath(); ctx.arc(0.1 * k, -0.05 * k, 0.05 * k, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(-0.02 * k, -0.05 * k, 0.05 * k, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = rgba(f.col, 0.9); ctx.beginPath(); ctx.arc(0, 0, 0.16 * k, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function fxExplosion(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * (f.m ? M : MFX) * ((f.sub === 'meteor' || f.sub === 'big' || f.m) ? 1 : 0.92);
    var q = easeOut(p), alpha = 1 - p, col = f.col, i;
    ctx.save();
    if (p < 0.35) {
      var a = 1 - p / 0.35;
      var gr = ctx.createRadialGradient(X, Y, 0, X, Y, Math.max(8, R * (0.45 + 0.4 * q)));
      gr.addColorStop(0, 'rgba(255,255,250,' + (0.95 * a) + ')');
      gr.addColorStop(0.22, rgba(f.col2, 0.85 * a));
      gr.addColorStop(0.55, rgba(col, 0.72 * a));
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, Math.max(8, R * (0.45 + 0.4 * q)), 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = rgba(col, 0.85 * alpha); ctx.lineWidth = (4.5 * alpha + 1.2) * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, R * (0.2 + 0.8 * q), 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.55 * alpha) + ')'; ctx.lineWidth = (1.3) * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, R * (0.2 + 0.8 * q), 0, TAU); ctx.stroke();
    for (i = 0; i < 7; i++) {
      var a2 = i * 0.9 + 0.4, rr = R * (0.18 + 0.62 * q) * (0.55 + 0.35 * ((i * 53) % 7) / 7);
      ctx.fillStyle = rgba(col, 0.2 * alpha);
      ctx.beginPath(); ctx.arc(X + Math.cos(a2) * rr, Y + Math.sin(a2) * rr, R * (0.3 + 0.2 * q) * (f.sub === 'big' ? 1.2 : 1), 0, TAU); ctx.fill();
    }
    if (p < 0.6) {
      var rays = f.sub === 'big' ? 16 : 10;
      ctx.strokeStyle = rgba(col, 0.8 * alpha); ctx.lineWidth = (1.8) * FX_LW;
      for (i = 0; i < rays; i++) {
        var aj = i * (TAU / rays) + f.x * 1.7, r1 = R * (0.55 + 0.45 * q), r0 = R * (0.22 + 0.32 * q);
        ctx.beginPath(); ctx.moveTo(X + Math.cos(aj) * r0, Y + Math.sin(aj) * r0); ctx.lineTo(X + Math.cos(aj) * r1, Y + Math.sin(aj) * r1); ctx.stroke();
      }
    }
    ctx.restore();
  }
  function fxMeteorWarn(f, p, T) {
    /* v810 보완 — 시안 drawMeteorWarn: 붉은 예고 장판 + 회전 점선 + 조여드는 조준 원 + 십자 조준선 + 도술 아이콘 원반 */
    /* v870 — 예고 원 반지름을 실제 판정 반경 r × M 으로 (m:1) */
    var X = fxP(f.x), Y = fxY(f), R = f.r * (f.m ? M : MFX), K = f.m ? M : MFX, i;
    var id = f.id || 1070050, pal = skillPal(id), col = pal[0], col2 = pal[1] || '#ffd27a';
    var pulse = 0.5 + 0.5 * Math.sin(T * 24);
    ctx.save();
    if (f.n > 1) {
      for (i = 0; i < f.n; i++) {
        var woff = (i % 2 ? 0.34 : -0.34) * (i === 0 ? 0.4 : 1), woY = (i % 3 - 1) * 0.16;
        ctx.strokeStyle = rgba(col, 0.5); ctx.lineWidth = (1.2) * FX_LW; ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.arc(X + woff * K, Y + woY * K, 0.55 * K, 0, TAU); ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    var g = ctx.createRadialGradient(X, Y, R * 0.05, X, Y, R);
    g.addColorStop(0, 'rgba(255,150,70,' + (0.14 + pulse * 0.12) + ')');
    g.addColorStop(0.62, 'rgba(232,84,44,' + (0.20 + pulse * 0.12) + ')');
    g.addColorStop(0.9, 'rgba(210,56,30,0.42)');
    g.addColorStop(1, 'rgba(210,56,30,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(206,66,34,0.95)'; ctx.lineWidth = 2.2 * FX_LW; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -T * 46;
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    var r2 = R * (1 - 0.70 * easeIn(clamp(p, 0, 1)));
    ctx.strokeStyle = 'rgba(255,178,96,' + (0.55 + 0.4 * pulse) + ')'; ctx.lineWidth = 1.8 * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, Math.max(2, r2), 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,150,80,0.68)'; ctx.lineWidth = 1.3 * FX_LW;
    for (i = 0; i < 4; i++) {
      var a = i * Math.PI / 2 + Math.PI / 4, r1 = R * 0.9, r3 = R * (i % 2 ? 0.55 : 0.35);
      ctx.beginPath(); ctx.moveTo(X + Math.cos(a) * r3, Y + Math.sin(a) * r3); ctx.lineTo(X + Math.cos(a) * r1, Y + Math.sin(a) * r1); ctx.stroke();
    }
    drawIconDiscImg(zoneIconImg(id), X, Y, R * 0.72 * (0.86 + 0.14 * clamp(p, 0, 1)), T * 0.9, 0.42 + 0.26 * clamp(p, 0, 1));
    ctx.restore();
  }
  function fxMeteorFall(f, p) {
    var X = fxP(f.x), Y = fxY(f), q = easeIn(p), i;
    var sx = X + (1 - q) * f.r * MFX * 0.45, sy = lerp(-60, Y, q);
    ctx.save();
    for (i = 1; i <= 7; i++) {
      var tq = Math.max(0, q - i * 0.055), px = X + (1 - tq) * f.r * MFX * 0.45, py = lerp(-60, Y, tq);
      ctx.fillStyle = rgba(f.col, 0.42 - i * 0.05);
      ctx.beginPath(); ctx.arc(px, py, Math.max(1, (0.5 - i * 0.05) * MFX), 0, TAU); ctx.fill();
      ctx.fillStyle = rgba(f.col2, 0.3 - i * 0.035);
      ctx.beginPath(); ctx.arc(px, py, Math.max(1, (0.3 - i * 0.035) * MFX), 0, TAU); ctx.fill();
    }
    var mR = (f.big ? 0.82 : 0.6) * MFX;
    var gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, mR);
    gr.addColorStop(0, 'rgba(255,250,225,.98)'); gr.addColorStop(0.35, rgba(f.col2, 0.95)); gr.addColorStop(0.7, rgba(f.col, 0.9)); gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(sx, sy, mR, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(90,58,74,0.95)';
    ctx.beginPath(); ctx.arc(sx + 0.06 * MFX, sy + 0.08 * MFX, 0.26 * MFX * (f.big ? 1.3 : 1), 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(58,38,56,0.9)';
    ctx.beginPath(); ctx.arc(sx + 0.12 * MFX, sy + 0.15 * MFX, 0.12 * MFX * (f.big ? 1.3 : 1), 0, TAU); ctx.fill();
    ctx.restore();
  }
  function fxScorch(f, p) {
    /* v810 보완 — 시안 drawScorch: 어두운 그을음 + 갈라진 불씨 균열 */
    var X = fxP(f.x), Y = fxY(f), R = f.r * (f.m ? M : MFX * 0.94), i;
    var a = (1 - p * p) * 0.62;
    ctx.save();
    var g = ctx.createRadialGradient(X, Y, 0, X, Y, R);
    g.addColorStop(0, rgba(f.col || '#3a2a1c', a * 0.85)); g.addColorStop(0.55, 'rgba(46,26,16,' + (a * 0.5) + ')'); g.addColorStop(1, 'rgba(46,26,16,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,126,52,' + (0.66 * (1 - p)) + ')'; ctx.lineWidth = 1.5 * FX_LW;
    for (i = 0; i < 7; i++) {
      var ang = i * 0.9 + 0.3;
      ctx.beginPath(); ctx.moveTo(X, Y);
      var r1 = R * 0.28, r2 = R * (0.5 + 0.28 * Math.abs(Math.sin(i * 3.1)));
      ctx.lineTo(X + Math.cos(ang) * r1, Y + Math.sin(ang) * r1);
      ctx.lineTo(X + Math.cos(ang + 0.14) * r2, Y + Math.sin(ang + 0.14) * r2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,150,66,' + (0.46 * (1 - p)) + ')';
    for (i = 0; i < 5; i++) { var aj = i * 1.3; ctx.beginPath(); ctx.arc(X + Math.cos(aj) * R * 0.4, Y + Math.sin(aj) * R * 0.4, R * 0.075, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  /* v831 — 낙뢰 계열 이펙트가 쓰는 지그재그 좌표 함수(boltPoints)가 이 파일 안에 없어
     fxBolt·fxBoltSeg 가 매 프레임 ReferenceError 를 냈습니다(라이브 콘솔 확인).
     dosul2d.js 에 있는 같은 함수를 이 파일 안으로 옮겨 옵니다. */
  function boltPoints(x1, y1, x2, y2, jag) {
    var pts = [], N = 7, nx = -(y2 - y1), ny = (x2 - x1), len = Math.hypot(nx, ny) || 1;
    nx /= len; ny /= len;
    for (var i = 0; i <= N; i++) {
      var t = i / N;
      var off = (i === 0 || i === N) ? 0 : rnd(-1, 1) * jag;
      pts.push([x1 + (x2 - x1) * t + nx * off, y1 + (y2 - y1) * t + ny * off]);
    }
    return pts;
  }
  function fxBolt(f, p) {
    var X = fxP(f.x), Y = fxY(f);
    var top = -30, tx = X + rnd(-2, 2);
    if (!f._pts) { f._pts = boltPoints(tx, top, X, Y, M * 0.5); f._pts2 = boltPoints(tx + rnd(-10, 10), top, X, Y, M * 0.78); }
    var alpha = p < 0.25 ? 1 : (1 - (p - 0.25) / 0.75), i;
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    [[f._pts, 7.5, 0.24], [f._pts, 3.8, 0.95], [f._pts2, 1.8, 0.55]].forEach(function (pp) {
      var pts = pp[0];
      ctx.strokeStyle = pp[2] > 0.9 ? '#fffbe0' : rgba(f.col, pp[2] * alpha);
      ctx.lineWidth = (pp[1]) * FX_LW;
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (var k = 1; k < pts.length; k++) { ctx.lineTo(pts[k][0], pts[k][1]); }
      ctx.stroke();
    });
    if (p < 0.5) {
      var gr = ctx.createRadialGradient(X, Y, 0, X, Y, M * 0.9);
      gr.addColorStop(0, 'rgba(255,255,230,' + (0.85 * (1 - p * 2)) + ')'); gr.addColorStop(1, 'rgba(255,255,230,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, M * 0.9, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function fxBoltSeg(f, p) {
    var X1 = fxP(f.x1), Y1 = PY(f.y1) - ((f.lift == null ? 0.62 : f.lift) * M);
    var X2 = fxP(f.x2), Y2 = PY(f.y2) - ((f.lift == null ? 0.62 : f.lift) * M);
    if (!f._pts) { f._pts = boltPoints(X1, Y1, X2, Y2, M * 0.28); }
    var alpha = 1 - p, k;
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.col, 0.3 * alpha); ctx.lineWidth = (6) * FX_LW;
    ctx.beginPath(); ctx.moveTo(f._pts[0][0], f._pts[0][1]);
    for (k = 1; k < f._pts.length; k++) { ctx.lineTo(f._pts[k][0], f._pts[k][1]); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,250,220,' + (0.95 * alpha) + ')'; ctx.lineWidth = (2.2) * FX_LW; ctx.stroke();
    ctx.restore();
  }
  function fxPillar(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * (f.m ? M : MFX), q = easeOut(p), alpha = 1 - p * 0.85;
    var w = R * (0.22 + 0.12 * q);
    ctx.save();
    var gr = ctx.createLinearGradient(X - w, 0, X + w, 0);
    gr.addColorStop(0, rgba(f.col, 0)); gr.addColorStop(0.3, rgba(f.col, 0.5 * alpha)); gr.addColorStop(0.5, 'rgba(255,252,235,' + (0.95 * alpha) + ')'); gr.addColorStop(0.7, rgba(f.col, 0.5 * alpha)); gr.addColorStop(1, rgba(f.col, 0));
    ctx.fillStyle = gr; ctx.fillRect(X - w, 0, w * 2, Y);
    ctx.strokeStyle = 'rgba(255,255,240,' + (0.9 * alpha) + ')'; ctx.lineWidth = (2.6) * FX_LW;
    ctx.beginPath(); ctx.moveTo(X, 0); ctx.lineTo(X, Y); ctx.stroke();
    var g2 = ctx.createRadialGradient(X, Y, 0, X, Y, R * (0.5 + 0.4 * q));
    g2.addColorStop(0, 'rgba(255,255,230,' + (0.8 * alpha) + ')'); g2.addColorStop(1, 'rgba(255,255,230,0)');
    ctx.fillStyle = g2; ctx.beginPath(); ctx.ellipse(X, Y, R * (0.5 + 0.4 * q), R * (0.28 + 0.2 * q), 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function fxShieldFall(f, p) {
    var X = fxP(f.x), Y = fxY(f), q = easeIn(p), sy = lerp(-50, Y, q), W = 0.95 * MFX, H = 1.15 * MFX;
    ctx.save(); ctx.translate(X, sy);
    ctx.fillStyle = rgba(f.col, 0.95); ctx.strokeStyle = '#fdf6dc'; ctx.lineWidth = (2.6) * FX_LW;
    ctx.beginPath();
    ctx.moveTo(-W / 2, -H * 0.5); ctx.lineTo(W / 2, -H * 0.5); ctx.lineTo(W / 2, 0);
    ctx.quadraticCurveTo(W * 0.45, H * 0.38, 0, H * 0.5);
    ctx.quadraticCurveTo(-W * 0.45, H * 0.38, -W / 2, 0); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,250,230,.9)'; ctx.lineWidth = (2.2) * FX_LW;
    ctx.beginPath(); ctx.moveTo(0, -H * 0.36); ctx.lineTo(0, H * 0.32); ctx.moveTo(-W * 0.24, -H * 0.06); ctx.lineTo(W * 0.24, -H * 0.06); ctx.stroke();
    ctx.restore();
  }
  function fxFire(f, p, T) {
    var K = f.m ? M : MFX;
    var X = fxP(f.x), Y = fxY(f), R = f.r * K;
    var q = clamp(p / 0.45, 0, 1), alpha = 1 - clamp((p - 0.5) / 0.5, 0, 1);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    var n = f.single ? 1 : 6, i;
    for (i = 0; i < n; i++) {
      var a = f.single ? 0 : (i * 1.05 + (f.seed || 0) * 0.6), rr = f.single ? 0 : R * (0.25 + 0.5 * ((i * 37) % 5) / 5);
      var bx = X + Math.cos(a) * rr, by = Y + Math.sin(a) * rr * 0.8;
      var hgt = (f.single ? 1.5 : 0.9 + 0.3 * (i % 3)) * K * (0.5 + 0.5 * q);
      var gr = ctx.createLinearGradient(bx, by, bx, by - hgt);
      gr.addColorStop(0, rgba(f.col2 || '#ffe27a', 0.9 * alpha)); gr.addColorStop(0.45, rgba(f.col, 0.72 * alpha)); gr.addColorStop(1, rgba(f.col, 0));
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
    var K = f.m ? M : MFX;
    var X = fxP(f.x), Y = fxY(f), R = f.r * K;
    var q = easeOutCubic(clamp(p / 0.35, 0, 1)), alpha = 1 - clamp((p - 0.6) / 0.4, 0, 1), i;
    ctx.save();
    for (i = 0; i < 7; i++) {
      var a = i * 0.9 + (f.seed || 0) * 0.7, rr = (i === 0) ? 0 : R * (0.3 + 0.55 * ((i * 31) % 7) / 7);
      var bx = X + Math.cos(a) * rr, by = Y + Math.sin(a) * rr * 0.85;
      var h = (0.7 + 0.4 * ((i * 17) % 5) / 5) * K * q, w = Math.max(3.6, 0.16 * K), tilt = (i % 2 ? 1 : -1) * 0.22;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(tilt);
      ctx.fillStyle = rgba(f.col, 0.82 * alpha); ctx.strokeStyle = 'rgba(255,255,255,' + (0.75 * alpha) + ')'; ctx.lineWidth = (1.2) * FX_LW;
      ctx.beginPath(); ctx.moveTo(-w, 0); ctx.lineTo(0, -h); ctx.lineTo(w, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,' + (0.4 * alpha) + ')';
      ctx.beginPath(); ctx.moveTo(-w * 0.2, 0); ctx.lineTo(0, -h); ctx.lineTo(w * 0.15, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  function fxCollapse(f, p) {
    var K = f.m ? M : MFX;
    var X = fxP(f.x), Y = fxY(f), R = f.r * K;
    var q = easeOut(p), alpha = 1 - clamp((p - 0.55) / 0.45, 0, 1), i;
    ctx.save();
    ctx.strokeStyle = rgba(f.col, 0.85 * alpha); ctx.lineWidth = (Math.max(1.8, M * 0.07)) * FX_LW; ctx.lineCap = 'round';
    for (i = 0; i < 7; i++) {
      var a = i * 0.9 + 0.3 + (f.seed || 0) * 0.4, rr = R * (0.45 + 0.5 * ((i * 41) % 7) / 7) * q, px = X, py = Y, j;
      ctx.beginPath(); ctx.moveTo(px, py);
      for (j = 1; j <= 3; j++) {
        var tj = j / 3, aa = a + (j % 2 ? 0.16 : -0.14);
        px = X + Math.cos(aa) * rr * tj; py = Y + Math.sin(aa) * rr * tj * 0.85;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    for (i = 0; i < 5; i++) {
      var am = i * 1.26 + 0.7 + (f.seed || 0) * 0.5, rm = R * (0.28 + 0.4 * ((i * 23) % 5) / 5);
      var bx = X + Math.cos(am) * rm, by = Y + Math.sin(am) * rm * 0.8;
      var hh = (0.45 + 0.25 * (i % 3)) * K * q, ww = 0.24 * K;
      ctx.fillStyle = rgba(f.col, 0.72 * alpha); ctx.strokeStyle = 'rgba(60,40,20,' + (0.5 * alpha) + ')'; ctx.lineWidth = (1) * FX_LW;
      ctx.beginPath(); ctx.moveTo(bx - ww, by); ctx.lineTo(bx - ww * 0.4, by - hh); ctx.lineTo(bx + ww * 0.55, by - hh * 0.82); ctx.lineTo(bx + ww, by); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
  function fxWardPulse(f, p) {
    var X = fxP(f.x), Y = fxY(f), alpha = 1 - p, K = f.m ? M : MFX;
    ctx.save();
    if (f.w && f.l && !f.r) {
      var W1 = f.w * K, L1 = f.l * K;
      ctx.strokeStyle = rgba(f.col, 0.9 * alpha); ctx.lineWidth = (2.8 * alpha + 0.6) * FX_LW;
      roundRectPath(X - W1 / 2 * (0.9 + 0.1 * p), Y - L1 / 2 * (0.9 + 0.1 * p), W1 * (0.9 + 0.1 * p), L1 * (0.9 + 0.1 * p), 10); ctx.stroke();
    } else {
      var R = (f.r || 1) * K * (0.55 + 0.45 * easeOut(p));
      ctx.strokeStyle = rgba(f.col, 0.85 * alpha); ctx.lineWidth = ((f.thin ? 1.6 : 3) * alpha + 0.6) * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke();
      if (!f.thin) { ctx.strokeStyle = 'rgba(255,255,255,' + (0.45 * alpha) + ')'; ctx.lineWidth = (1) * FX_LW; ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke(); }
    }
    ctx.restore();
  }
  function fxAura(f, p, T) {
    var X = fxP(f.x), Y = fxY(f), alpha = p < 0.15 ? p / 0.15 : (p > 0.8 ? (1 - p) / 0.2 : 1);
    var R = Math.max(0.9 * MFX, 1.2 * MFX), sub = f.sub, i;
    ctx.save(); ctx.globalAlpha = clamp(alpha, 0, 1);
    var gr = ctx.createRadialGradient(X, Y, 0, X, Y, R * 1.25);
    gr.addColorStop(0, rgba(f.col, sub === 'stealth' ? 0.18 : 0.34)); gr.addColorStop(0.6, rgba(f.col, 0.14)); gr.addColorStop(1, rgba(f.col, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(X, Y, R * 1.2, R * 1.45, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(f.col, 0.55); ctx.lineWidth = (2) * FX_LW; ctx.lineCap = 'round';
    for (i = 0; i < 7; i++) {
      var ox = (i - 3) * R * 0.28, ph = (p * 2.2 + i * 0.23) % 1;
      var y1 = Y + R * 0.5 - ph * R * 1.6, y2 = y1 - R * 0.4;
      ctx.globalAlpha = clamp(alpha * (1 - ph) * 0.8, 0, 1);
      ctx.beginPath(); ctx.moveTo(X + ox, y1); ctx.lineTo(X + ox, y2); ctx.stroke();
    }
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.strokeStyle = rgba(f.col, 0.85); ctx.lineWidth = (2.2) * FX_LW;
    ctx.beginPath(); ctx.ellipse(X, Y + 1, R * 0.72, R * 0.24, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = (1.1) * FX_LW;
    ctx.beginPath(); ctx.ellipse(X, Y + 1, R * 0.72 * (0.7 + 0.3 * Math.sin(p * 5)), R * 0.24 * (0.7 + 0.3 * Math.sin(p * 5)), 0, 0, TAU); ctx.stroke();
    if (sub === 'will') {
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = (2.2) * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y - R * 0.22, R * 0.78, Math.PI, TAU); ctx.stroke();
    } else if (sub === 'eye') {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = (1.8) * FX_LW;
      ctx.beginPath(); ctx.ellipse(X, Y - R * 0.05, R * 0.56, R * 0.3, 0, 0, TAU); ctx.stroke();
      ctx.fillStyle = rgba(f.col, 0.9); ctx.beginPath(); ctx.arc(X + Math.sin(T * 2.4) * R * 0.2, Y - R * 0.05, R * 0.12, 0, TAU); ctx.fill();
    } else if (sub === 'laststand') {
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = (1.8) * FX_LW;
      ctx.strokeRect(X - R * 0.3, Y - R * 0.95, R * 0.6, R * 0.9);
    }
    ctx.restore();
  }
  function fxRoar(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * (f.m ? M : MFX), i;
    ctx.save();
    for (i = 0; i < 3; i++) {
      var pp = clamp((p - i * 0.16) / (1 - 0.32), 0, 1);
      if (pp <= 0) { continue; }
      var alpha = (1 - pp) * 0.9;
      ctx.strokeStyle = rgba(f.col, alpha * 0.9); ctx.lineWidth = (3.5 * (1 - pp) + 1) * FX_LW;
      ctx.beginPath(); ctx.ellipse(X, Y - 6, R * (0.25 + 0.75 * easeOut(pp)), R * (0.12 + 0.4 * easeOut(pp)), 0, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }
  /* =========================================================
     v874 — 공간 결계(1100051) 실제 인게임 연출 (도감 프리뷰 · 이면 53단계 영상 기준)
     · 바닥: 짙은 보라 안개 소용돌이 (r×M 원 안 · 반투명 방사형 + 회전 와류)
     · 테두리: 선명한 금빛·호박빛 원형 링 (정확히 r×M · FX_ZOOM 금지)
     · 중앙: 빛나는 보라·흰색 삼지창(깃창)이 꽂혀 서 있음
     · 수명 3.6초(시전 완료 순간부터 · 시전 시작 포함 약 4.6초):
       3.0초경부터 깃창 → 안개 → 금빛 링 순으로 부드럽게 페이드아웃
     ========================================================= */
  function fxBarrier(f, p, T) {
    var R = f.r * M;                       /* 판정 반경 그대로 r×M — FX_ZOOM(MFX) 금지 */
    var X = fxP(f.x), Y = PY(f.y);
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
    /* 3) 금빛·호박빛 원형 링 — 바깥 호박빛 발광 + 선명한 금빛 본선 + 흰금빛 심선 + 안쪽 얇은 선 */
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
    /* 4) 중앙 깃창(보라·흰색 삼지창) — 하늘에서 꽂혀 서 있다가 깃창 → 안개 → 금빛 링 순으로 사라짐 */
    if (staffA > 0.01) {
      var H = Math.min(BARRIER.staffH * M, R * 1.18);   /* 깃창 전체 높이 (프리뷰 ≈ 원 지름의 1/3) */
      var hdH = H * 0.30, shH = H - hdH;                /* 머리 30% · 자루 70% */
      ctx.save(); ctx.translate(X, Y + R * 0.02);
      ctx.globalAlpha = clamp(staffA, 0, 1);
      /* 바닥에 닿는 빛무리 */
      var bg2 = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(8, R * 0.17));
      bg2.addColorStop(0, 'rgba(255,244,255,0.92)'); bg2.addColorStop(0.4, 'rgba(206,140,255,0.60)'); bg2.addColorStop(1, 'rgba(160,92,240,0)');
      ctx.fillStyle = bg2; ctx.beginPath(); ctx.ellipse(0, 0, R * 0.18, R * 0.09, 0, 0, TAU); ctx.fill();
      /* 자루를 타고 오르는 보랏빛 빛기둥 */
      var beamW = Math.max(3, H * 0.075);
      var lg = ctx.createLinearGradient(0, 0, 0, -H);
      lg.addColorStop(0, 'rgba(190,120,255,0)'); lg.addColorStop(0.35, 'rgba(206,148,255,0.42)');
      lg.addColorStop(0.80, 'rgba(228,188,255,0.52)'); lg.addColorStop(1, 'rgba(190,120,255,0)');
      ctx.fillStyle = lg; ctx.fillRect(-beamW / 2, -H, beamW, H);
      /* 자루 — 보랏빛 테두리 + 흰 심 */
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(176,104,246,0.92)'; ctx.lineWidth = Math.max(2.4, H * 0.050);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -shH); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,244,255,0.96)'; ctx.lineWidth = Math.max(1, H * 0.018);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -shH); ctx.stroke();
      /* 삼지창 머리 */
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
      /* 흰 심 — 같은 모양을 안쪽에 한 번 더 */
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
      /* 머리 밑 장식 — 짧은 십자 가지 */
      ctx.strokeStyle = 'rgba(255,244,255,0.9)'; ctx.lineWidth = Math.max(1.2, H * 0.02); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-0.085 * H, 0.035 * H); ctx.lineTo(0.085 * H, 0.035 * H); ctx.stroke();
      ctx.restore();
      ctx.restore();
    }
    ctx.restore();
  }
  /* v874 — 공간 결계 1~4타 타격 섬광: 피격 대상 위 흰/보라 별빛 + 짧은 번개 스파크 (4타는 더 크게) */
  function fxBarrierSpark(f, p, T) {
    var X = fxP(f.x), Y = fxY(f), R = Math.max(9, (f.r || 0.95) * M);
    var a = clamp(1 - p, 0, 1), q = easeOutCubic(clamp(p / 0.45, 0, 1));
    var v = f.idx || 0, seed = f.seed || 1, i, ang, len;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    /* 가운데 빛무리 */
    var gr = ctx.createRadialGradient(X, Y, 0, X, Y, R * (0.7 + 0.5 * q));
    gr.addColorStop(0, 'rgba(255,255,255,' + (0.92 * a).toFixed(3) + ')');
    gr.addColorStop(0.35, 'rgba(226,186,255,' + (0.60 * a).toFixed(3) + ')');
    gr.addColorStop(1, 'rgba(160,92,240,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, R * (0.7 + 0.5 * q), 0, TAU); ctx.fill();
    /* 4갈래 별빛 — 4타(idx 3)는 8갈래로 더 크고 밝게 */
    var big = (v === 3) ? 1.35 : 1.0;
    var rays = (v === 3) ? 8 : 4;
    ctx.lineCap = 'round';
    for (i = 0; i < rays; i++) {
      ang = (i * TAU / rays) + (seed * 0.7) + (v % 2 ? 0.35 : 0.10) + (T * 0.6);
      len = R * big * (0.55 + 0.50 * q) * (i % 2 ? 0.72 : 1);
      ctx.strokeStyle = 'rgba(196,132,255,' + (0.80 * a).toFixed(3) + ')'; ctx.lineWidth = Math.max(2.6, R * 0.13);
      ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(ang) * len * 0.8, Y + Math.sin(ang) * len * 0.8); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,248,255,' + (0.95 * a).toFixed(3) + ')'; ctx.lineWidth = Math.max(1.6, R * 0.075);
      ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(X + Math.cos(ang) * len, Y + Math.sin(ang) * len); ctx.stroke();
    }
    /* 흰 별빛 코어 (다이아몬드) */
    var cr = R * 0.20 * (0.6 + 0.5 * q) * big;
    ctx.fillStyle = 'rgba(255,255,255,' + (0.95 * a).toFixed(3) + ')';
    ctx.beginPath(); ctx.moveTo(X, Y - cr); ctx.lineTo(X + cr * 0.7, Y); ctx.lineTo(X, Y + cr); ctx.lineTo(X - cr * 0.7, Y); ctx.closePath(); ctx.fill();
    /* 짧은 번개 스파크 — 2~3갈래 지그재그 (2타 이후) */
    if (v >= 1) {
      for (var k = 0; k < 2 + (v === 3 ? 1 : 0); k++) {
        var ba = seed * 1.3 + k * 2.1 + v * 0.9;
        var bx = X, by = Y, segs = 3;
        ctx.strokeStyle = 'rgba(240,232,255,' + (0.90 * a).toFixed(3) + ')'; ctx.lineWidth = Math.max(1.2, R * 0.05);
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
    /* v812 — 1100070 회전하는 칼날: 7.0초 동안 캐릭터(px,py) 중심 r=3m 궤도를 돕니다 */
    var K = f.m ? M : MFX, X = fxP(f.x), Y = fxY(f), R = f.r * K;
    var alpha = p < 0.06 ? p / 0.06 : (p > 0.9 ? (1 - p) / 0.1 : 1), i;
    ctx.save(); ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.strokeStyle = rgba(f.col, 0.55); ctx.lineWidth = (1.5) * FX_LW; ctx.setLineDash([5, 5]); ctx.lineDashOffset = -T * 30;
    /* v871 — 궤도 안내 점선도 실제 판정 반경 r×M 에 그립니다 (칼날은 그 안 0.8R 궤도를 돕니다) */
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    for (i = 0; i < 5; i++) {
      var a = T * 5.2 + i * TAU / 5, bx = X + Math.cos(a) * R * 0.8, by = Y + Math.sin(a) * R * 0.8, tang = a + Math.PI / 2;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(tang);
      ctx.fillStyle = rgba(f.col, 0.95); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = (1.2) * FX_LW;
      ctx.beginPath(); ctx.moveTo(0.4 * K, 0); ctx.lineTo(-0.15 * K, -0.1 * K); ctx.lineTo(-0.27 * K, 0); ctx.lineTo(-0.15 * K, 0.1 * K); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = rgba(f.col, 0.45); ctx.lineWidth = (2.6) * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, R * 0.8, a - 0.75, a); ctx.stroke();
    }
    ctx.restore();
  }
  function fxCircleGlow(f, p, T) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * (f.m ? M : MFX);
    var alpha = p < 0.15 ? p / 0.15 : (p > 0.7 ? (1 - p) / 0.3 : 1);
    ctx.save(); ctx.globalAlpha = clamp(alpha * 0.9, 0, 1);
    ctx.fillStyle = rgba(f.col, 0.07); ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(f.col, 0.55); ctx.lineWidth = (1.5) * FX_LW; ctx.setLineDash([6, 6]); ctx.lineDashOffset = T * 16;
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
  }
  function fxDashTrail(f, p) {
    var X1 = PX(f.x1), Y1 = PY(f.y1) - 0.5 * M, X2 = PX(f.x2), Y2 = PY(f.y2) - 0.5 * M;
    var alpha = 1 - p, q = easeOut(clamp(p / 0.4, 0, 1)), i;
    ctx.save(); ctx.lineCap = 'round';
    var grad = ctx.createLinearGradient(X1, Y1, X2, Y2);
    grad.addColorStop(0, rgba(f.col, 0)); grad.addColorStop(0.5, rgba(f.col, 0.5 * alpha)); grad.addColorStop(1, rgba(f.col, 0.12 * alpha));
    ctx.strokeStyle = grad; ctx.lineWidth = (15 * (1 - p * 0.5)) * FX_LW;
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(X2, Y2); ctx.stroke();
    ctx.strokeStyle = rgba(f.col2, 0.85 * alpha); ctx.lineWidth = (2.4) * FX_LW;
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(lerp(X1, X2, q), lerp(Y1, Y2, q)); ctx.stroke();
    var nx = -(Y2 - Y1), ny = (X2 - X1), nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
    for (i = 0; i < 4; i++) {
      var off = (i - 1.5) * 8;
      ctx.strokeStyle = rgba(i % 2 ? f.col : f.col2, 0.5 * alpha); ctx.lineWidth = (1.4) * FX_LW;
      ctx.beginPath(); ctx.moveTo(lerp(X1, X2, 0.15 + i * 0.05) + nx * off, lerp(Y1, Y2, 0.15 + i * 0.05) + ny * off);
      ctx.lineTo(lerp(X1, X2, q) + nx * off, lerp(Y1, Y2, q) + ny * off); ctx.stroke();
    }
    ctx.restore();
  }
  function fxWaveRect(f, p) {
    var ax = PX(f.ax), ay = PY(f.ay) - 0.55 * M, bx = PX(f.bx), by = PY(f.by) - 0.55 * M;
    var W = (f.w || 2.4) * (f.m ? M : MFX);
    var dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    var nx = -uy, ny = ux;
    var q = easeOut(p), alpha = 1 - p * 0.85, i;
    ctx.save(); ctx.lineCap = 'round';
    var layers = f.big ? 3 : 2;
    for (i = 0; i < layers; i++) {
      var qq = clamp((q - i * 0.12) / (1 - 0.24), 0, 1);
      if (qq <= 0) { continue; }
      var cx = ax + dx * qq, cy = ay + dy * qq, aa = alpha * (1 - qq * 0.45);
      var lx = cx - nx * W / 2, ly = cy - ny * W / 2, rx = cx + nx * W / 2, ry = cy + ny * W / 2;
      var bowX = cx + ux * 1.0 * MFX, bowY = cy + uy * 1.0 * MFX;
      ctx.strokeStyle = rgba(f.col, 0.28 * aa); ctx.lineWidth = (f.big ? 14 : 10) * FX_LW;
      ctx.beginPath(); ctx.moveTo(lx, ly); ctx.quadraticCurveTo(bowX, bowY, rx, ry); ctx.stroke();
      ctx.strokeStyle = rgba(f.col, 0.95 * aa); ctx.lineWidth = (f.big ? 5 : 3.8) * FX_LW;
      ctx.beginPath(); ctx.moveTo(lx, ly); ctx.quadraticCurveTo(bowX, bowY, rx, ry); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.8 * aa) + ')'; ctx.lineWidth = (1.6) * FX_LW;
      ctx.beginPath(); ctx.moveTo(lx * 0.8 + cx * 0.2, ly * 0.8 + cy * 0.2); ctx.quadraticCurveTo(bowX, bowY, rx * 0.8 + cx * 0.2, ry * 0.8 + cy * 0.2); ctx.stroke();
    }
    ctx.restore();
  }
  function fxHarmony(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * (f.m ? M : MFX), q = easeOut(p), alpha = 1 - p * 0.8, i;
    ctx.save();
    for (i = 0; i < 3; i++) {
      var qq = clamp(q - i * 0.14, 0, 1);
      if (qq <= 0) { continue; }
      var aa = alpha * (1 - qq * 0.6), Rq = R * (0.25 + 0.75 * qq);
      ctx.strokeStyle = rgba(f.col, 0.85 * aa); ctx.lineWidth = (3) * FX_LW;
      ctx.beginPath(); ctx.ellipse(X, Y, Rq, Rq * 0.72, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.55 * aa) + ')'; ctx.lineWidth = (1.1) * FX_LW;
      ctx.beginPath(); ctx.ellipse(X, Y, Rq, Rq * 0.72, 0, 0, TAU); ctx.stroke();
    }
    var gr = ctx.createRadialGradient(X, Y, 0, X, Y, Math.max(1, R * q));
    gr.addColorStop(0, rgba(f.col, 0.3 * alpha)); gr.addColorStop(1, rgba(f.col, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(X, Y, Math.max(1, R * q), Math.max(1, R * q * 0.72), 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function fxSpiral(f, p, T) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * (f.m ? M : MFX);
    var alpha = p < 0.12 ? p / 0.12 : (p > 0.85 ? (1 - p) / 0.15 : 1), i, j;
    ctx.save(); ctx.globalAlpha = clamp(alpha, 0, 1); ctx.lineCap = 'round';
    for (i = 0; i < 5; i++) {
      var a0 = T * 6 + i * 1.26, rr = R * (0.25 + 0.68 * ((i % 3) / 2));
      ctx.strokeStyle = rgba(f.col, 0.7); ctx.lineWidth = (2.6) * FX_LW;
      ctx.beginPath();
      for (j = 0; j <= 14; j++) {
        var t = j / 14, a = a0 + t * 2.3, r = rr * (0.55 + 0.45 * t);
        var px = X + Math.cos(a) * r, py = Y + Math.sin(a) * r * 0.82;
        if (j === 0) { ctx.moveTo(px, py); } else { ctx.lineTo(px, py); }
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = (1.1) * FX_LW; ctx.stroke();
    }
    ctx.restore();
  }
  function fxChainLine(f, p) {
    var X1 = PX(f.x1), Y1 = PY(f.y1) - (f.lift == null ? 0.85 : f.lift) * M;
    var X2 = PX(f.x2), Y2 = PY(f.y2) - (f.liftTo == null ? 0.62 : f.liftTo) * M;
    var q = easeOutCubic(clamp(p / 0.4, 0, 1)), alpha = 1 - clamp((p - 0.65) / 0.35, 0, 1);
    var ex = lerp(X1, X2, q), ey = lerp(Y1, Y2, q);
    var dist = Math.hypot(ex - X1, ey - Y1), N = Math.max(3, Math.floor(dist / 14)), i;
    ctx.save();
    ctx.strokeStyle = rgba(f.col, 0.95 * alpha); ctx.lineWidth = (2.6) * FX_LW;
    for (i = 0; i < N; i++) {
      var t = (i + 0.5) / N, mx = lerp(X1, ex, t), my = lerp(Y1, ey, t), rot = Math.atan2(ey - Y1, ex - X1);
      ctx.save(); ctx.translate(mx, my); ctx.rotate(rot);
      ctx.beginPath(); ctx.ellipse(0, 0, 7, 3.8, i % 2 ? 0.5 : -0.5, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    if (p > 0.25) {
      var gx = PX(f.x2), gy = PY(f.y2) - 0.4 * M;
      ctx.strokeStyle = rgba(f.col, 0.9 * alpha); ctx.lineWidth = (2.4) * FX_LW;
      ctx.beginPath(); ctx.ellipse(gx, gy, M * 0.42 * (1.05 - 0.2 * q), M * 0.62 * (1.05 - 0.15 * q), 0, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(gx, gy + M * 0.35, M * 0.5 * (1.03 - 0.15 * q), M * 0.2, 0, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }
  function fxPrison(f, p) {
    var X = fxP(f.x), Y = fxY(f), q = easeOutCubic(clamp(p / 0.3, 0, 1)), alpha = 1 - clamp((p - 0.65) / 0.35, 0, 1), k = M, i;
    ctx.save(); ctx.globalAlpha = clamp(alpha, 0, 1);
    for (i = 0; i < 7; i++) {
      var a = i * TAU / 7, bx = X + Math.cos(a) * 0.56 * k, hh = (0.95 + (i % 3) * 0.12) * k * q;
      ctx.save(); ctx.translate(bx, Y + Math.sin(a) * 0.1 * k); ctx.rotate((i % 2 ? 1 : -1) * 0.08);
      ctx.fillStyle = rgba(f.col, 0.8); ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = (1.2) * FX_LW;
      ctx.beginPath(); ctx.moveTo(-0.11 * k, 0); ctx.lineTo(-0.06 * k, -hh * 0.85); ctx.lineTo(0, -hh); ctx.lineTo(0.07 * k, -hh * 0.82); ctx.lineTo(0.11 * k, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.45)';
      ctx.beginPath(); ctx.moveTo(-0.02 * k, 0); ctx.lineTo(0, -hh); ctx.lineTo(0.05 * k, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = rgba(f.col, 0.85); ctx.lineWidth = (2) * FX_LW;
    ctx.beginPath(); ctx.ellipse(X, Y, 0.62 * k, 0.22 * k, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = rgba(f.col, 0.16); ctx.fill();
    ctx.restore();
  }
  function fxLantern(f, p, T) {
    var K = f.m ? M : MFX, X = fxP(f.x), Y = fxY(f), R = f.r * K;
    var alpha = p < 0.15 ? p / 0.15 : (p > 0.82 ? (1 - p) / 0.18 : 1), i;
    ctx.save();
    ctx.fillStyle = rgba(f.col, 0.07 * alpha); ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba(f.col, 0.7 * alpha); ctx.lineWidth = (1.5) * FX_LW; ctx.setLineDash([5, 5]); ctx.lineDashOffset = -T * 12;
    ctx.beginPath(); ctx.arc(X, Y, R, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    for (i = 0; i < 5; i++) {
      var a = i * 1.257 + 0.4, rr = R * (0.28 + 0.42 * ((i * 29) % 5) / 5);
      var bx = X + Math.cos(a) * rr, rise = ((T * 0.28 + i * 0.21) % 1);
      var by = Y + Math.sin(a) * rr * 0.7 - rise * 0.9 * K, la = Math.sin(rise * Math.PI) * alpha;
      ctx.globalAlpha = clamp(la, 0, 1);
      ctx.fillStyle = rgba(f.col, 0.85);
      roundRectPath(bx - 0.12 * K, by - 0.17 * K, 0.24 * K, 0.34 * K, 0.08 * K); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,180,.95)'; ctx.beginPath(); ctx.arc(bx, by, 0.07 * K, 0, TAU); ctx.fill();
      var gr = ctx.createRadialGradient(bx, by, 0, bx, by, 0.5 * K);
      gr.addColorStop(0, 'rgba(255,233,168,0.55)'); gr.addColorStop(1, 'rgba(255,233,168,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(bx, by, 0.5 * K, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function fxLine(f, p) {
    var X1 = PX(f.x1), Y1 = PY(f.y1) - (f.lift == null ? 0 : f.lift) * M;
    var X2 = PX(f.x2), Y2 = PY(f.y2) - (f.lift == null ? 0 : f.lift) * M;
    var alpha = 1 - p;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.col, 0.35 * alpha); ctx.lineWidth = ((f.w || 2.4) * 2.6) * FX_LW;
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(X2, Y2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.9 * alpha) + ')'; ctx.lineWidth = (f.w || 2.4) * FX_LW;
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(X2, Y2); ctx.stroke();
    ctx.restore();
  }
  function fxLandShock(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * MFX, q = easeOut(p), alpha = 1 - p, i;
    ctx.save();
    ctx.strokeStyle = rgba(f.col, 0.9 * alpha); ctx.lineWidth = (3.5 * (1 - p) + 1) * FX_LW;
    ctx.beginPath(); ctx.ellipse(X, Y, R * (0.3 + 0.8 * q), R * (0.12 + 0.34 * q), 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(f.col2, 0.65 * alpha); ctx.lineWidth = (1.5) * FX_LW;
    ctx.beginPath(); ctx.ellipse(X, Y, R * (0.3 + 0.8 * q) * 0.72, R * (0.12 + 0.34 * q) * 0.72, 0, 0, TAU); ctx.stroke();
    for (i = 0; i < 6; i++) {
      var a = i * TAU / 6 + 0.4;
      ctx.strokeStyle = rgba(f.col2, 0.7 * alpha); ctx.lineWidth = (1.6) * FX_LW;
      ctx.beginPath(); ctx.moveTo(X + Math.cos(a) * R * 0.3, Y + Math.sin(a) * R * 0.14); ctx.lineTo(X + Math.cos(a) * R * (0.6 + 0.6 * q), Y + Math.sin(a) * R * (0.24 + 0.26 * q)); ctx.stroke();
    }
    ctx.restore();
  }
  function fxTeleportPuff(f, p) {
    var X = fxP(f.x), Y = fxY(f), alpha = 1 - p, i;
    ctx.save();
    for (i = 0; i < 7; i++) {
      var a = i * 0.9 + 0.2, rr = (0.18 + 0.5 * easeOut(p)) * MFX * (i % 2 ? 1 : 0.7);
      ctx.fillStyle = rgba(i % 2 ? f.col2 : f.col, 0.35 * alpha);
      ctx.beginPath(); ctx.arc(X + Math.cos(a) * rr, Y + Math.sin(a) * rr * 0.8, (0.16 + 0.08 * (i % 3)) * MFX, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = rgba(f.col, 0.8 * alpha); ctx.lineWidth = (2) * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, 0.55 * MFX * (0.4 + 0.6 * easeOut(p)), 0, TAU); ctx.stroke();
    ctx.restore();
  }
  function fxShockLines(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * (f.m ? M : MFX) * (0.35 + 0.65 * easeOut(p)), alpha = 1 - p, i, n = f.n || 8;
    ctx.save(); ctx.lineCap = 'round';
    for (i = 0; i < n; i++) {
      var a = i * TAU / n + 0.3;
      ctx.strokeStyle = rgba(i % 2 ? f.col2 : f.col, 0.85 * alpha); ctx.lineWidth = (2.2 * alpha + 0.8) * FX_LW;
      ctx.beginPath(); ctx.moveTo(X + Math.cos(a) * R * 0.45, Y + Math.sin(a) * R * 0.45); ctx.lineTo(X + Math.cos(a) * R, Y + Math.sin(a) * R); ctx.stroke();
    }
    ctx.restore();
  }
  function fxBigBang(f, p, textOnly) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * (f.m ? M : MFX), q = easeOutCubic(p), i;
    if (!textOnly) {
      ctx.save();
      if (p < 0.5) {
        var a = 1 - p / 0.5;
        var gr = ctx.createRadialGradient(X, Y, 0, X, Y, R * (1.1 + 0.9 * q));
        gr.addColorStop(0, 'rgba(255,255,245,' + (0.98 * a) + ')');
        gr.addColorStop(0.25, rgba(f.col2 || '#ffe9a8', 0.9 * a));
        gr.addColorStop(0.55, rgba(f.col || '#ff8a3c', 0.72 * a));
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, R * (1.1 + 0.9 * q), 0, TAU); ctx.fill();
      }
      for (var k = 0; k < 2; k++) {
        var qq = clamp((p - k * 0.1) / 0.9, 0, 1);
        if (qq <= 0) { continue; }
        var rr = R * (0.35 + (1.25 + k * 0.45) * easeOutCubic(qq));
        ctx.strokeStyle = rgba(k ? (f.col2 || '#ffe9a8') : (f.col || '#ff8a3c'), (1 - qq) * 0.95); ctx.lineWidth = ((k ? 3 : 6) * (1 - qq) + 1) * FX_LW;
        ctx.beginPath(); ctx.arc(X, Y, rr, 0, TAU); ctx.stroke();
      }
      if (p < 0.75) {
        var rays = 18, la = 1 - p / 0.75;
        ctx.lineCap = 'round';
        for (i = 0; i < rays; i++) {
          var a2 = i * TAU / rays + 0.17, r0 = R * (0.3 + 0.5 * q), r1 = R * (0.75 + 0.9 * q) * (i % 2 ? 1 : 0.82);
          ctx.strokeStyle = rgba(i % 3 ? (f.col2 || '#ffe9a8') : '#ffffff', la * (i % 2 ? 0.75 : 0.95)); ctx.lineWidth = (i % 2 ? 2.2 : 3.2) * FX_LW;
          ctx.beginPath(); ctx.moveTo(X + Math.cos(a2) * r0, Y + Math.sin(a2) * r0); ctx.lineTo(X + Math.cos(a2) * r1, Y + Math.sin(a2) * r1); ctx.stroke();
        }
      }
      if (p < 0.55) {
        var sp = p / 0.55, starA = 1 - sp, sr = R * (0.5 + 1.1 * easeOutCubic(sp));
        ctx.fillStyle = rgba(f.col2 || '#ffe9a8', 0.5 * starA);
        ctx.beginPath();
        for (i = 0; i < 16; i++) { var aa = i * Math.PI / 8 - Math.PI / 2, rr2 = sr * (i % 2 ? 0.42 : 1); ctx.lineTo(X + Math.cos(aa) * rr2, Y + Math.sin(aa) * rr2 * 0.88); }
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      return;
    }
    if (p < 0.88) {
      var tp = p / 0.88, ts = tp < 0.25 ? 0.4 + tp / 0.25 * 0.95 : 1.35 - (tp - 0.25) * 0.3;
      var ta = tp < 0.7 ? 1 : (1 - tp) / 0.3;
      ctx.save();
      ctx.translate(X, Y - R * 0.55 - tp * 14);
      ctx.rotate(-0.09); ctx.scale(ts, ts);
      ctx.font = '900 30px Jua,"Black Han Sans",Pretendard,sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = (8) * FX_LW; ctx.strokeStyle = 'rgba(60,22,10,' + (0.9 * ta) + ')'; ctx.strokeText('펑!', 0, 0);
      ctx.lineWidth = (3.5) * FX_LW; ctx.strokeStyle = 'rgba(255,247,224,' + (0.98 * ta) + ')'; ctx.strokeText('펑!', 0, 0);
      ctx.fillStyle = 'rgba(255,138,60,' + ta + ')'; ctx.fillText('펑!', 0, 0);
      ctx.fillStyle = 'rgba(255,230,150,' + (ta * 0.9) + ')'; ctx.fillText('펑!', 0, -2);
      ctx.restore();
    }
  }

  /* v809 — 시안(miniapps/dosul-2d-preview)에서 옮긴 이펙트: 회전 베기·일섬·월식·잔상 돌진·그림자 스텝·먼지·흡입 소용돌이 */
  function fxSpinSlash(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = (f.r || 1.2) * (f.m ? M : MFX);
    var q = easeOutCubic(p), alpha = 1 - p * 0.8, i;
    ctx.save(); ctx.lineCap = 'round';
    for (i = 0; i < 3; i++) {
      var a0 = (f.dir || 1) * (q * 4.4) + i * 2.094, a1 = a0 + 1.5 * (0.3 + q * 0.7), rr = R * (0.86 + i * 0.04);
      ctx.strokeStyle = rgba(f.col, 0.28 * alpha); ctx.lineWidth = 11 * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, rr, a0, a1); ctx.stroke();
      ctx.strokeStyle = rgba(f.col, 0.92 * alpha); ctx.lineWidth = 4.2 * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, rr, a0, a1); ctx.stroke();
      ctx.strokeStyle = rgba(f.col2 || '#fff', 0.75 * alpha); ctx.lineWidth = 1.6 * FX_LW;
      ctx.beginPath(); ctx.arc(X, Y, rr, a0, a1); ctx.stroke();
    }
    ctx.restore();
  }
  function fxIai(f, p) {
    var X = fxP(f.x), Yn = PY(f.yNear || 0), Yf = PY(f.yFar || 0);
    var q = easeOutCubic(clamp(p / 0.35, 0, 1)), alpha = 1 - clamp((p - 0.4) / 0.6, 0, 1), i;
    var W = (f.w || 1.6) * (f.m ? M : MFX);
    ctx.save(); ctx.lineCap = 'round';
    var ye = lerp(Yf, Yn, 1 - q);
    var g0 = ctx.createLinearGradient(0, Yf, 0, Yn);
    g0.addColorStop(0, rgba(f.col, 0)); g0.addColorStop(0.5, rgba(f.col, 0.45 * alpha)); g0.addColorStop(1, rgba(f.col, 0.15 * alpha));
    ctx.strokeStyle = g0; ctx.lineWidth = Math.max(20, W * 0.72);
    ctx.beginPath(); ctx.moveTo(X, Yn); ctx.lineTo(X, ye); ctx.stroke();
    var g = ctx.createLinearGradient(0, Yf, 0, Yn);
    g.addColorStop(0, rgba(f.col, 0)); g.addColorStop(0.5, rgba(f.col, 0.92 * alpha)); g.addColorStop(1, rgba(f.col, 0.3 * alpha));
    ctx.strokeStyle = g; ctx.lineWidth = Math.max(10, W * 0.42);
    ctx.beginPath(); ctx.moveTo(X, Yn); ctx.lineTo(X, ye); ctx.stroke();
    ctx.strokeStyle = rgba(f.col2 || '#fff', 0.95 * alpha); ctx.lineWidth = Math.max(3, W * 0.12);
    ctx.beginPath(); ctx.moveTo(X, Yn); ctx.lineTo(X, ye); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * alpha) + ')'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(X, Yn); ctx.lineTo(X, ye); ctx.stroke();
    for (i = 0; i < 5; i++) {
      var xx = X + (i - 2) * W * 0.2;
      ctx.strokeStyle = rgba(i % 2 ? (f.col2 || '#fff') : f.col, 0.55 * alpha); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(xx, Yn); ctx.lineTo(xx + (i - 2) * 6, lerp(Yn, Yf, q * (0.5 + i * 0.1))); ctx.stroke();
    }
    for (i = 0; i < 7; i++) {
      var t = ((i * 0.137 + p * 0.5) % 1), ey = lerp(Yn, ye, t), ex = X + Math.sin(i * 2.1 + p * 12) * W * 0.28;
      ctx.fillStyle = rgba(i % 2 ? (f.col2 || '#fff') : f.col, 0.85 * alpha);
      ctx.beginPath(); ctx.arc(ex, ey, 1.8 + (i % 3), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function fxEclipse(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = (f.r || 1.5) * (f.m ? M : MFX);
    var alpha = 1 - clamp((p - 0.6) / 0.4, 0, 1);
    ctx.save();
    var rr = R * (0.5 + 0.5 * easeOut(p));
    ctx.fillStyle = rgba('#151a2e', 0.55 * alpha);
    ctx.beginPath(); ctx.arc(X, Y, rr, 0, TAU); ctx.fill();
    var cr = R * 0.82;
    ctx.save();
    ctx.beginPath(); ctx.arc(X, Y, cr, 0, TAU); ctx.arc(X + cr * 0.42, Y - cr * 0.18, cr * 0.92, 0, TAU, true); ctx.clip();
    ctx.fillStyle = rgba(f.col, 0.95 * alpha); ctx.beginPath(); ctx.arc(X, Y, cr, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = rgba('#fff', 0.55 * alpha); ctx.lineWidth = 1.8 * FX_LW;
    ctx.beginPath(); ctx.arc(X, Y, rr, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  function fxGhostDash(f, p) {
    var X1 = PX(f.x1), Y1 = PY(f.y1), X2 = PX(f.x2), Y2 = PY(f.y2);
    var alpha = 1 - p;
    ctx.save();
    for (var i = 0; i < 4; i++) {
      var t = 0.2 + i * 0.2, px = lerp(X1, X2, t * clamp(p * 3, 0, 1)), py = lerp(Y1, Y2, t * clamp(p * 3, 0, 1));
      ctx.fillStyle = rgba(f.col, (0.3 - i * 0.05) * alpha + 0.06);
      ctx.beginPath(); ctx.ellipse(px, py - 0.5 * M, 0.3 * MFX, 0.78 * MFX, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function fxGhostStep(f, p) {
    var alpha = (1 - p) * 0.62;
    var k = M, H = Math.max(42, 1.95 * k), W = H * 0.62;
    var gx = fxP(f.x), gy = PY(f.y || 0);
    ctx.save();
    ctx.globalAlpha = alpha;
    var gr = ctx.createRadialGradient(gx, gy - H * 0.5, 0, gx, gy - H * 0.5, H * 0.72);
    gr.addColorStop(0, rgba(f.col2 || '#fff', 0.55)); gr.addColorStop(0.5, rgba(f.col, 0.5)); gr.addColorStop(1, rgba(f.col, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(gx, gy - H * 0.5, W * 0.58, H * 0.6, 0, 0, TAU); ctx.fill();
    var im = imgGet(IMG_SRC.char);
    if (f.white) {
      /* v834 — 쌍검 가르기 돌진 잔상: 하얀/회백색 고스트 실루엣 */
      var silG = charSil('#f2f6fa');
      var wj = H * (im ? (im.naturalWidth / im.naturalHeight) : 0.62);
      if (silG) { ctx.globalAlpha = alpha * 0.95; ctx.drawImage(silG, gx - wj / 2, gy - H, wj, H); }
      else if (im) { ctx.globalAlpha = alpha * 0.55; ctx.drawImage(im, gx - wj / 2, gy - H, wj, H); }
    } else if (im) { ctx.globalAlpha = alpha * 0.55; ctx.drawImage(im, gx - W / 2, gy - H, W, H); }
    ctx.restore();
  }

  /* v834 — 쌍검 가르기(1090030)·재돌진(1090031) 전용 이펙트 (실제 인게임 영상 기준)
     · charSil(color): 캐릭터 그림을 단색 실루엣(하늘빛·흰색·회백색)으로 바꾼 캔버스 — 푸른 실루엣·고스트 잔상용 */
  function charSil(color) {
    var im = imgGet(IMG_SRC.char);
    if (!im || !im.naturalWidth) { return null; }
    var key = color;
    if (SIL_CACHE[key] === undefined) {
      try {
        var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
        var x = c.getContext('2d'); x.drawImage(im, 0, 0);
        x.globalCompositeOperation = 'source-in'; x.fillStyle = key; x.fillRect(0, 0, c.width, c.height);
        SIL_CACHE[key] = c;
      } catch (e) { SIL_CACHE[key] = null; }
    }
    return SIL_CACHE[key];
  }
  /* ① 쌍검 발도 — 캐릭터 앞 양손에 빛나는 하늘빛·흰색 쌍검 두 자루가 펼쳐짐 */
  function fxTwinDraw(f, p) {
    var X = fxP(f.x), Y = fxY(f);
    var ang = f.ang || 0, q = easeOutCubic(clamp(p / 0.45, 0, 1)), alpha = p < 0.55 ? 1 : clamp((1 - p) / 0.45, 0, 1);
    ctx.save(); ctx.lineCap = 'round';
    var gr = ctx.createRadialGradient(X, Y, 0, X, Y, 0.95 * MFX * (0.55 + 0.45 * q));
    gr.addColorStop(0, 'rgba(255,255,255,' + (0.86 * alpha) + ')');
    gr.addColorStop(0.35, rgba(f.col, 0.60 * alpha));
    gr.addColorStop(1, rgba(f.col, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, 0.95 * MFX * (0.55 + 0.45 * q), 0, TAU); ctx.fill();
    for (var k = 0; k < 2; k++) {
      var a = ang + (k ? 0.52 : -0.52);
      var r0 = 0.16 * MFX, r1 = (0.55 + 0.55 * q) * MFX;
      var bx = X + Math.cos(a) * r0, by = Y + Math.sin(a) * r0;
      var ex = X + Math.cos(a) * r1, ey = Y + Math.sin(a) * r1;
      ctx.strokeStyle = rgba(f.col, 0.55 * alpha); ctx.lineWidth = 7.5 * FX_LW;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.96 * alpha) + ')'; ctx.lineWidth = 2.6 * FX_LW;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke();
    }
    ctx.restore();
  }
  /* ③ 관통 섬광 — 지나온 직선 경로에 흰색·하늘색 사선 검기 여러 줄이 동시에 번쩍 */
  function fxTwinSlashLines(f, p) {
    var X1 = fxP(f.x1), Y1 = PY(f.y1) - ((f.lift == null ? 0.55 : f.lift) * M), X2 = fxP(f.x2), Y2 = PY(f.y2) - ((f.lift == null ? 0.55 : f.lift) * M);
    var q = easeOutCubic(clamp(p / 0.16, 0, 1));
    var alpha = p < 0.3 ? 1 : clamp((1 - p) / 0.7, 0, 1);
    var dx = X2 - X1, dy = Y2 - Y1, len = Math.hypot(dx, dy) || 1;
    var ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
    var mx = (X1 + X2) / 2, my = (Y1 + Y2) / 2;
    var SK = [-2, -1, 0, 1, 2];
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.col, 0.26 * alpha); ctx.lineWidth = 15 * FX_LW * (0.5 + 0.5 * q);
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(X2, Y2); ctx.stroke();
    for (var i = 0; i < SK.length; i++) {
      var k0 = SK[i], off = k0 * 0.30 * MFX, rot = k0 * 0.045, cs = Math.cos(rot), sn = Math.sin(rot);
      var half = len * 0.5 * (0.82 + 0.18 * (1 - Math.abs(k0) * 0.18)) * q;
      var cx0 = mx + nx * off, cy0 = my + ny * off;
      var ax = cx0 - (ux * cs - uy * sn) * half, ay = cy0 - (ux * sn + uy * cs) * half;
      var bx = cx0 + (ux * cs - uy * sn) * half, by = cy0 + (ux * sn + uy * cs) * half;
      ctx.strokeStyle = rgba(f.col, 0.30 * alpha); ctx.lineWidth = 8.5 * FX_LW;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = rgba(i % 2 ? f.col2 : f.col, 0.95 * alpha); ctx.lineWidth = 3.0 * FX_LW;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * alpha) + ')'; ctx.lineWidth = 1.5 * FX_LW;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
    ctx.restore();
  }
  /* ③ 지나온 직선 경로의 얇은 검기 잔상 — 서서히 페이드아웃 */
  function fxTwinPathFade(f, p) {
    var X1 = fxP(f.x1), Y1 = PY(f.y1) - ((f.lift == null ? 0.55 : f.lift) * M), X2 = fxP(f.x2), Y2 = PY(f.y2) - ((f.lift == null ? 0.55 : f.lift) * M);
    var alpha = p < 0.12 ? p / 0.12 : clamp((1 - p) / 0.88, 0, 1);
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(f.col, 0.55 * alpha); ctx.lineWidth = 5.5 * FX_LW * (1 - p * 0.7);
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(X2, Y2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.72 * alpha) + ')'; ctx.lineWidth = 1.8 * FX_LW * (1 - p * 0.6);
    ctx.beginPath(); ctx.moveTo(X1, Y1); ctx.lineTo(X2, Y2); ctx.stroke();
    ctx.restore();
  }
  /* ④ 도착 지점을 중심으로 넓은 가로 원형(반원) 베기 링 */
  function fxTwinRing(f, p) {
    var X = fxP(f.x), Y = fxY(f), R = f.r * MFX, ry = R * 0.42;
    var q = easeOutCubic(clamp(p / 0.55, 0, 1)), alpha = 1 - clamp((p - 0.55) / 0.45, 0, 1);
    var sc = 0.74 + 0.26 * q;
    var a0 = -Math.PI * 0.85, a1 = a0 + TAU * (0.35 + 0.65 * q);
    ctx.save(); ctx.lineCap = 'round';
    /* 전체 반투명 잔상 고리 */
    ctx.strokeStyle = rgba(f.col, 0.35 * alpha); ctx.lineWidth = 2.2 * FX_LW;
    ctx.beginPath(); ctx.ellipse(X, Y, R * sc, ry * sc, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(f.col, 0.30 * alpha); ctx.lineWidth = 13 * FX_LW;
    ctx.beginPath(); ctx.ellipse(X, Y, R * sc, ry * sc, 0, a0, a1); ctx.stroke();
    ctx.strokeStyle = rgba(f.col, 0.95 * alpha); ctx.lineWidth = 5.0 * FX_LW;
    ctx.beginPath(); ctx.ellipse(X, Y, R * sc, ry * sc, 0, a0, a1); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.9 * alpha) + ')'; ctx.lineWidth = 1.9 * FX_LW;
    ctx.beginPath(); ctx.ellipse(X, Y, R * sc, ry * sc, 0, a0, a1); ctx.stroke();
    /* 반대쪽 얇은 반원 검기 */
    ctx.strokeStyle = rgba(f.col2, 0.75 * alpha); ctx.lineWidth = 2.4 * FX_LW;
    ctx.beginPath(); ctx.ellipse(X, Y, R * sc * 0.86, ry * sc * 0.86, 0, a1, a1 + Math.PI * 0.8 * q); ctx.stroke();
    ctx.restore();
  }
  /* ⑥ 흰색·주황빛 세로 해제 섬광 */
  function fxTwinFlash(f, p) {
    var X = fxP(f.x), Y = fxY(f);
    var q = easeOutCubic(clamp(p / 0.35, 0, 1)), alpha = p < 0.4 ? 1 : clamp((1 - p) / 0.6, 0, 1);
    var Hh = (f.r || 1.5) * MFX * (0.55 + 0.45 * q);
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba('#ff9a4a', 0.6 * alpha); ctx.lineWidth = 11 * FX_LW * (1 - p * 0.5);
    ctx.beginPath(); ctx.moveTo(X, Y - Hh); ctx.lineTo(X, Y + Hh * 0.75); ctx.stroke();
    ctx.strokeStyle = rgba('#fff0d8', 0.8 * alpha); ctx.lineWidth = 5.2 * FX_LW * (1 - p * 0.45);
    ctx.beginPath(); ctx.moveTo(X, Y - Hh * 0.88); ctx.lineTo(X, Y + Hh * 0.62); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.96 * alpha) + ')'; ctx.lineWidth = 2.4 * FX_LW * (1 - p * 0.4);
    ctx.beginPath(); ctx.moveTo(X, Y - Hh * 0.74); ctx.lineTo(X, Y + Hh * 0.5); ctx.stroke();
    if (p < 0.55) {
      var st = 1 - p / 0.55, gr = ctx.createRadialGradient(X, Y, 0, X, Y, 1.15 * MFX * (0.4 + 0.6 * q));
      gr.addColorStop(0, 'rgba(255,248,232,' + (0.85 * st) + ')'); gr.addColorStop(0.45, rgba('#ffb066', 0.5 * st)); gr.addColorStop(1, rgba('#ffb066', 0));
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(X, Y, 1.15 * MFX * (0.4 + 0.6 * q), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function fxDustPuff(f, p) {
    var X = fxP(f.x), Y = PY(f.y || 0);
    var alpha = 1 - p;
    ctx.save();
    for (var i = 0; i < 6; i++) {
      var a = i * 1.05 + 0.3, rr = (0.2 + 0.7 * easeOut(p)) * MFX;
      ctx.fillStyle = rgba(i % 2 ? (f.col2 || '#fff') : f.col, 0.3 * alpha);
      ctx.beginPath(); ctx.arc(X + Math.cos(a) * rr, Y + Math.sin(a) * rr * 0.4, (0.14 + 0.06 * (i % 3)) * MFX, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = rgba(f.col, 0.72 * alpha); ctx.lineWidth = 2.4 * FX_LW;
    ctx.beginPath(); ctx.ellipse(X, Y, 0.55 * MFX * (0.4 + 0.6 * easeOut(p)), 0.2 * MFX * (0.4 + 0.6 * easeOut(p)), 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  var PV_BY = null;
  function previewItem(id) {
    if (!PV_BY) {
      PV_BY = {};
      try { var D2 = global.YM_DOSUL2D_DATA; if (D2 && D2.items) { D2.items.forEach(function (x) { PV_BY[x.id] = x; }); } } catch (e) {}
    }
    return PV_BY[Number(id)] || null;
  }

  /* v3 시안의 황천의 부름 신식(흡입) — 장판 중심으로 빨려 들어오는 소용돌이 */
  function fxSuction(f, p, T) {
    var X = fxP(f.x), Y = PY(f.y || 0), R = (f.r || 2) * (f.m ? M : MFX);
    var a = clamp(p < 0.15 ? p / 0.15 : (1 - p) * 1.4, 0, 1), arm, i, k;
    ctx.save(); ctx.globalAlpha = a;
    for (arm = 0; arm < 3; arm++) {
      ctx.beginPath();
      for (i = 0; i <= 22; i++) {
        var u = i / 22;
        var rr = R * (1.0 - 0.85 * u) * (1 - 0.25 * p);
        var ang = arm * TAU / 3 + u * 4.2 - T * 7 + p * 2.2;
        var px = X + Math.cos(ang) * rr, py = Y + Math.sin(ang) * rr * 0.72;
        if (i === 0) { ctx.moveTo(px, py); } else { ctx.lineTo(px, py); }
      }
      ctx.strokeStyle = rgba(f.col2 || '#fff', 0.6); ctx.lineWidth = 2.6 * FX_LW; ctx.stroke();
      ctx.globalAlpha = a * 0.42; ctx.strokeStyle = rgba(f.col || '#6e3a8c', 0.9); ctx.lineWidth = 5.4 * FX_LW; ctx.stroke(); ctx.globalAlpha = a;
    }
    for (k = 0; k < 9; k++) {
      var ph2 = ((T * 1.6 + k / 9) % 1), ang2 = k * 2.4 + T * 0.6, r2 = R * (1.02 - ph2 * 0.82);
      ctx.fillStyle = rgba(f.col2 || '#fff', 0.88 * (1 - ph2 * 0.4));
      ctx.beginPath(); ctx.arc(X + Math.cos(ang2) * r2, Y + Math.sin(ang2) * r2 * 0.72, 2.6 + (1 - ph2) * 2.4, 0, TAU); ctx.fill();
    }
    var g = ctx.createRadialGradient(X, Y, 0, X, Y, R * 0.55);
    g.addColorStop(0, rgba(f.col || '#3c1f55', 0.55)); g.addColorStop(0.6, rgba(f.col || '#3c1f55', 0.22)); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(X, Y, R * 0.55, R * 0.38, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function fxHealPlus(f, p) {
    var X = fxP(f.x), Y = PY(f.y) - 0.6 * M, a = 1 - p, i;
    ctx.save(); ctx.globalAlpha = clamp(a, 0, 1); ctx.strokeStyle = '#3f9a55'; ctx.lineWidth = (2.2) * FX_LW; ctx.lineCap = 'round';
    for (i = 0; i < 4; i++) {
      var ang = i * 1.6 + (f.seed || 0), rr = (0.35 + 0.35 * easeOut(p)) * MFX;
      var px = X + Math.cos(ang) * rr, py = Y + Math.sin(ang) * rr * 0.5 - p * 1.1 * MFX, s = 3.2 * (1 - p * 0.4);
      ctx.beginPath(); ctx.moveTo(px - s, py); ctx.lineTo(px + s, py); ctx.moveTo(px, py - s); ctx.lineTo(px, py + s); ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------- 피해 숫자 · 스케일 바 ---------- */
  function floatText(f) { return (f.heal ? '+' : '') + fmt(f.v); }
  function floatSize(f) {
    var txt = floatText(f);
    var size = f.crit ? 11.5 : (f.dot ? 8.5 : 9.8);
    if (txt.length >= 8) { size *= 0.74; } else if (txt.length >= 7) { size *= 0.8; } else if (txt.length >= 6) { size *= 0.88; }
    return size;
  }
  /* 피해 숫자 — v837: 도술 열(slot·row) 숫자는 같은 x에서 세로 한 줄로, 회복 숫자(heal)는 기존처럼 플레이어 곁에서 작게 */
  function drawFloats(now) {
    ctx.save();
    var live = [];
    for (var i = 0; i < floats.length; i++) {
      var f = floats[i];
      var e = now - f.t0;
      if (e < 0 || e > f.dur) { continue; }
      var txt = floatText(f), size = floatSize(f);
      ctx.font = '800 ' + size.toFixed(1) + 'px Pretendard,"Noto Sans KR",sans-serif';
      var wpx = ctx.measureText(txt).width + 8, hpx = size + 5;
      var isCol = f.slot != null;
      if (isCol) {
        f._x = visFloatColX(f.slot); f._y = visFloatColY(f.row); f._w = wpx; f._h = hpx;
      } else if (!f.placed) {
        var ax = clamp(PX(f.wx), wpx / 2 + 3, Math.max(wpx / 2 + 3, cssW - wpx / 2 - 3));
        var ay = clamp(PY(f.wy) - 1.08 * M, hpx / 2 + 22, cssH - 34);
        var stepX = wpx + 2, stepY = hpx + 2;
        var kOrder = [0, -1, 1, -2, 2, -3, 3, -4, 4];
        var best = null, rr, oi, k;
        for (rr = 0; rr <= 9 && !best; rr++) {
          for (oi = 0; oi < kOrder.length; oi++) {
            k = kOrder[oi];
            if (rr === 0 && k !== 0) { continue; }
            var cx = ax + k * stepX, cy = ay - rr * stepY;
            if (cx < wpx / 2 + 2 || cx > cssW - wpx / 2 - 2 || cy < hpx / 2 + 4 || cy > cssH - 30) { continue; }
            var clash = false;
            for (var li = 0; li < live.length; li++) {
              var r2 = live[li];
              if (Math.abs(cx - r2.x) < (wpx + r2.w) / 2 + 1 && Math.abs(cy - r2.y) < (hpx + r2.h) / 2 + 1) { clash = true; break; }
            }
            if (!clash) { best = { x: cx, y: cy }; break; }
          }
        }
        if (!best) { best = { x: ax, y: ay }; }
        f._x = best.x; f._y = best.y; f._w = wpx; f._h = hpx; f.placed = true;
      }
      if (!isCol) { live.push({ x: f._x, y: f._y, w: f._w, h: f._h }); }
      var p = e / f.dur;
      var a = p < 0.1 ? p / 0.1 : (p > 0.72 ? (1 - p) / 0.28 : 1);
      var pop = isCol
        ? (p < 0.16 ? 0.86 + (p / 0.16) * 0.18 : 1.04 - Math.min(1, (p - 0.16) / 0.18) * 0.04)
        : (p < 0.16 ? 0.72 + (p / 0.16) * 0.42 : 1.14 - Math.min(1, (p - 0.16) / 0.18) * 0.14);
      var drawX = isCol ? f._x : (f._x + Math.sin(p * 3 + f.wx * 2) * 1.6);
      var drawY = isCol ? f._y : (f._y - easeOut(p) * 17);
      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.translate(drawX, drawY); ctx.scale(pop, pop);
      ctx.font = '800 ' + size.toFixed(1) + 'px Pretendard,"Noto Sans KR",sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = isCol && !f.crit ? Math.max(2.2, size * 0.28) : Math.max(3, size * (f.crit ? 0.42 : 0.36));
      ctx.strokeStyle = f.stroke || (f.crit ? 'rgba(255,244,214,0.98)' : 'rgba(255,253,245,0.96)');
      ctx.strokeText(txt, 0, 0);
      ctx.fillStyle = f.col; ctx.fillText(txt, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }
  function drawScaleBar() {
    ctx.save();
    var x1 = cssW - 12, x0 = x1 - M, y = cssH - 10;
    ctx.strokeStyle = 'rgba(30,36,54,0.6)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.moveTo(x0, y - 3.5); ctx.lineTo(x0, y + 3.5); ctx.moveTo(x1, y - 3.5); ctx.lineTo(x1, y + 3.5); ctx.stroke();
    ctx.font = '800 8.5px Pretendard,sans-serif'; ctx.fillStyle = 'rgba(30,36,54,0.78)'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('1m', (x0 + x1) / 2, y - 4);
    ctx.restore();
  }

  /* v823 — 캔버스 왼쪽 아래, 시전 도술 표시(ly=cssH-24) 바로 위에 활성 신식 게이지를 상시 표시.
     예: 「파멸 영력 165/200」·「검의 형상 3/5」·「격노 12/50」·「화살촉 2/3」·「자물쇠 2/3」 */
  function gaugeHudInfo() {
    if (!sim || !sim.gs) { return null; }
    var g = sim.gs, T = sim.t, v, i;
    if (g.assassinate) { v = Math.min(g.assassinate.def.max || 5, Math.floor(g.assassinate.v + EPS)); return { key: 'assassinate', label: '검의 형상', val: v + '/' + (g.assassinate.def.max || 5), ratio: v / (g.assassinate.def.max || 5), extra: v >= (g.assassinate.def.max || 5) ? '궁극기 쿨 -6초' : '' }; }
    if (g.combo) { v = comboStacksNow(T); var cb = comboBonusNow(T); return { key: 'combo', label: '격노', val: v + '/50', ratio: v / 50, extra: cb > 0 ? '+' + num(cb * 100, 1) + '%' : '' }; }
    if (g.smash) { v = Math.floor(g.smash.v + EPS); var st = smashTier(g.smash.v); var opOn = T < g.smash.oppressUntil - EPS; return { key: 'smash', label: '강타 영력', val: v + '/100', ratio: v / 100, extra: (st > 0 ? st + '단계' : '') + (opOn ? ((st > 0 ? ' · ' : '') + '강압 ' + num(g.smash.oppressUntil - T, 1) + '초') : '') }; }
    if (g.execution) { v = Math.floor(g.execution.v + EPS); var ls = execLiveStacks(T); return { key: 'execution', label: '척살 영력', val: v + '/100', ratio: v / 100, extra: ls > 0 ? '척결 ' + ls + '중첩' : '' }; }
    if (g.snipe) { var en = snipeEnergy(T), arr = Math.min(3, Math.floor(en / 100 + EPS)), am = aimStacksNow(T); return { key: 'snipe', label: '화살촉', val: arr + '/3', ratio: en / 300, extra: am > 0 ? '조준 ' + am + '중첩' : '영력 ' + Math.floor(en) + '/300' }; }
    if (g.hex) { v = Math.floor(hexVal(T)); var ti = hexTier(T); return { key: 'hex', label: '주술 구슬', val: v + '/100', ratio: v / 100, extra: ti > 0 ? ti + '단계' : '' }; }
    if (g.cataclysm) { v = Math.floor(g.cataclysm.v); var ov = catWindow(T); return { key: 'cataclysm', label: '파멸 영력', val: v + '/200', ratio: v / 200, extra: ov ? '요기범람 ' + num(g.cataclysm.until - T, 1) + '초' : '' }; }
    if (g.will) { v = Math.floor(g.will.v); var gd = T < g.will.until - EPS; return { key: 'will', label: '강인 영력', val: v + '/100', ratio: v / 100, extra: gd ? '강건 ' + num(g.will.until - T, 1) + '초 · 보호막 ' + fmt(g.will.shield || 0) : '' }; }
    if (g.dash) { v = Math.floor(g.dash.v); var dn = T < g.dash.until - EPS; return { key: 'dash', label: '기동 영력', val: v + '/200', ratio: v / 200, extra: dn ? '연쇄 ' + num(g.dash.until - T, 1) + '초' : '' }; }
    if (g.trickery) { v = Math.floor(g.trickery.v); return { key: 'trickery', label: '눈물', val: v + '/2', ratio: v / 2, extra: '' }; }
    if (g.sacrifice) { v = Math.floor(g.sacrifice.v); return { key: 'sacrifice', label: '하트', val: v + '/3', ratio: v / 3, extra: T < g.sacrifice.buffUntil - EPS ? '효과 +30%' : '' }; }
    if (g.control) { v = Math.floor(g.control.v); var ce = []; if (gOn(g.control, 'lock')) { ce.push('궁극기 쿨 -' + (3 * v) + '초'); } if (gOn(g.control, 'dmg')) { ce.push('피해 +' + (2 * v) + '%'); } return { key: 'control', label: '자물쇠', val: v + '/3', ratio: v / 3, extra: v > 0 ? ce.join(' · ') : '' }; }
    return null;
  }
  function drawGaugeHud() {
    var gi = gaugeHudInfo();
    if (!gi) { return; }
    var col = colorOf(gi.key);
    var txt = gi.label + ' ' + gi.val + (gi.extra ? '  ' + gi.extra : '');
    ctx.save();
    ctx.font = '800 8.5px Pretendard,"Noto Sans KR",sans-serif';
    var tw = ctx.measureText(txt).width;
    var lx = 6, ly = cssH - 45, gh = 18;
    var lw = Math.min(cssW - 12, Math.max(84, tw + 20));
    ctx.fillStyle = 'rgba(255,253,247,0.94)'; roundRectPath(lx, ly, lw, gh, 9); ctx.fill();
    ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = 1; roundRectPath(lx, ly, lw, gh, 9); ctx.stroke();
    /* 왼쪽 색 표시 */
    ctx.fillStyle = rgba(col, 0.9); ctx.beginPath(); ctx.arc(lx + 7.5, ly + gh * 0.42, 2.6, 0, TAU); ctx.fill();
    /* 아래쪽 가는 게이지 바 */
    var bx = lx + 5, bw = lw - 10, by = ly + gh - 5, bh = 2.6;
    ctx.fillStyle = rgba(col, 0.16); roundRectPath(bx, by, bw, bh, 1.3); ctx.fill();
    var rr = clamp(gi.ratio || 0, 0, 1);
    if (rr > 0) { ctx.fillStyle = rgba(col, 0.88); roundRectPath(bx, by, Math.max(2, bw * rr), bh, 1.3); ctx.fill(); }
    ctx.fillStyle = '#1e2436'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, lx + 13, ly + gh * 0.42);
    ctx.restore();
  }

  /* v868 — 자사 범위를 벗어나 시작 지점으로 복귀하는 동안 캔버스 천장 가운데 작은 배지 (정상 사냥 중에는 숨김) */
  function drawReturnBadge() {
    if (!sim || !sim.returning) { return; }
    var txt = '🏃 복귀 중 · 시작 지점으로';
    ctx.save();
    ctx.font = '800 10px Pretendard,"Noto Sans KR",sans-serif';
    var tw = ctx.measureText(txt).width;
    var w = Math.min(cssW - 16, tw + 22), h = 21, x = (cssW - w) / 2, y = 8;
    ctx.fillStyle = 'rgba(255,250,236,0.96)'; roundRectPath(x, y, w, h, 10.5); ctx.fill();
    ctx.strokeStyle = 'rgba(190,118,52,0.9)'; ctx.lineWidth = 1.2; roundRectPath(x, y, w, h, 10.5); ctx.stroke();
    ctx.fillStyle = '#8a4f16'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, cssW / 2, y + h / 2 + 0.5);
    ctx.restore();
  }

  /* =========================================================
     🏷️ v870 — 캔버스 오른쪽 위 「지금 켜져 있는 버프」 실시간 칩
     · v869 버프도감의 실제 아이콘(assets/buff/*.webp)을 그대로 씁니다.
     · 각 칩: 작은 아이콘 + 쉬운 말 라벨(예: 공격력 +19.8% · 적에게 주는 피해 +19.8% · 받는 피해 -10% · 보호막 · 이동 속도 +15%) + 남은 초(4.2s)
     · 오른쪽 위에 세로로 쌓고(최대 6개) · 복귀 배지가 떠 있는 동안에는 그 아래에서 시작 · 활성 버프가 없으면 숨김
     ========================================================= */
  var BUFF_ICON_URL = './assets/buff/';
  var buffImgCache = {};
  function buffImg(file) {
    if (!buffImgCache[file]) {
      var im = new Image();
      im.decoding = 'async';
      im.src = BUFF_ICON_URL + file;
      buffImgCache[file] = im;
    }
    return buffImgCache[file];
  }
  var MARK_BUFF_ICON = { '질풍': 'icon_buff_mark_swiftness.webp', '기세': 'icon_buff_mark_momentum.webp', '정밀': 'icon_buff_mark_focus.webp', '수호': 'icon_buff_mark_stance.webp' };
  /* 소수 1자리 버림 표기 — 인게임 표기와 같게(19.886 → 19.8, 13.257 → 13.2) */
  function buffPct1(v) { return String(Math.floor(Number(v) * 10 + 1e-6) / 10); }
  function activeBuffs() {
    if (!sim) { return []; }
    var T = sim.t, out = [], byKey = {};
    function push(o) {
      if (!o || !(o.until > T + 0.02)) { return; }
      var prev = byKey[o.key];
      if (prev) { if (o.until > prev.until) { prev.until = o.until; prev.label = o.label; prev.icon = o.icon; } return; }
      byKey[o.key] = o; out.push(o);
    }
    /* 1) 용맹의 기운 — 공격력 증가 / 6돌파 주는 피해 증가 (둘 다 f5 기준) */
    if (sim.sin && T < sim.sin.valourUntil - EPS) {
      push({ key: 'valour_atk', icon: 'icon_buff_sword_master.webp', label: '공격력 +' + buffPct1((sim.sin.valourMul - 1) * 100) + '%', until: sim.sin.valourUntil });
      if (sim.sin.auraMul > 1 + 1e-9) {
        push({ key: 'valour_aura', icon: 'icon_buff_sword_master.webp', label: '적에게 주는 피해 +' + buffPct1((sim.sin.auraMul - 1) * 100) + '%', until: sim.sin.auraUntil });
      }
    }
    if (sim.sin && T < sim.sin.forceCritUntil - EPS) {
      push({ key: 'forcecrit', icon: 'icon_buff_critical.webp', label: '확정 치명타', until: sim.sin.forceCritUntil });
    }
    /* 2) 도술 자가버프(공간 결계 받는 피해 감소 · 보호막 · 이동 속도 · 방어력 · 태세 표식 등) */
    var fx = (sim.self && sim.self.fx) || [];
    for (var i = 0; i < fx.length; i++) {
      var f = fx[i]; if (!(f.until > T + EPS)) { continue; }
      if (f.k === 'shield') { push({ key: 'shield', icon: 'icon_buff_shield.webp', label: '보호막', until: f.until }); }
      else if (f.k === 'taken') { push({ key: 'taken', icon: 'icon_buff_shield_master.webp', label: '받는 피해 -' + buffPct1(f.pct) + '%', until: f.until }); }
      else if (f.k === 'dmg') { push({ key: 'dmg', icon: 'icon_buff_sword_master.webp', label: '적에게 주는 피해 +' + buffPct1(f.pct) + '%', until: f.until }); }
      else if (f.k === 'move') { push({ key: 'move', icon: 'icon_buff_movespeed.webp', label: '이동 속도 +' + buffPct1(f.pct) + '%', until: f.until }); }
      else if (f.k === 'def') { push({ key: 'def', icon: 'icon_buff_defense.webp', label: '방어력 +' + buffPct1(f.pct) + '%', until: f.until }); }
      else if (f.k === 'crit') { push({ key: 'crit', icon: 'icon_buff_mark_wind.webp', label: '치명타 적중 +' + num(f.flat, 0), until: f.until }); }
      else if (f.k === 'immortal') { push({ key: 'immortal', icon: 'icon_buff_immortal.webp', label: '불사', until: f.until }); }
      else if (f.k === 'mark') { push({ key: 'mark_' + f.name, icon: MARK_BUFF_ICON[f.name] || 'icon_buff_mark_stance.webp', label: String(f.name) + ' 표식', until: f.until }); }
    }
    /* 3) 신식 게이지로 켜지는 버프 */
    var gs = sim.gs || {};
    if (gs.will && T < gs.will.until - EPS) {
      var wdc = (gPack('will') && gPack('will').def && gPack('will').def.guard) || {};
      push({ key: 'will_taken', icon: 'icon_buff_will_fortitude.webp', label: '받는 피해 -' + buffPct1((wdc.takenReduce || 0.25) * 100) + '%', until: gs.will.until });
      if (gs.will.shield > 0) { push({ key: 'will_shield', icon: 'icon_buff_shield.webp', label: '보호막', until: gs.will.until }); }
    }
    if (gs.dash && T < gs.dash.until - EPS) {
      var ddc = (gPack('dash') && gPack('dash').def && gPack('dash').def.ultBuff) || {};
      push({ key: 'dash_ult', icon: 'icon_buff_dash_ultimate.webp', label: '궁극기 피해 +' + buffPct1((ddc.pct || 0.5) * 100) + '%', until: gs.dash.until });
    }
    if (gs.cataclysm && catWindow(T)) {
      var ovc = (gPack('cataclysm') && gPack('cataclysm').def && gPack('cataclysm').def.overflow) || {};
      if (gOn(gs.cataclysm, ovc.dmgGate || 'dmg')) { push({ key: 'overflow_dmg', icon: 'icon_buff_cataclysm_overflow.webp', label: '적에게 주는 피해 +' + buffPct1((ovc.dmg || 0.2) * 100) + '%', until: gs.cataclysm.until }); }
      push({ key: 'overflow_taken', icon: 'icon_buff_cataclysm_overflow.webp', label: '받는 피해 -' + buffPct1((ovc.takenReduce || 0.1) * 100) + '%', until: gs.cataclysm.until });
    }
    /* v878 — 강압(120001007): 아이콘은 클라 fbdatabuff icon_buff_smash_oppression */
    if (gs.smash && T < gs.smash.oppressUntil - EPS) {
      push({ key: 'smash_oppress', icon: 'icon_buff_smash_oppression.webp', label: '강압 · 강타 범위 +2m', until: gs.smash.oppressUntil });
    }
    if (out.length > 6) { out = out.slice(0, 6); }
    return out;
  }
  var buffHudBoxes = [];
  function drawBuffHud() {
    buffHudBoxes = [];
    if (!sim || !ctx) { return; }
    var list = activeBuffs();
    if (!list.length) { return; }
    var T = sim.t, h = 17, gap = 2.5, xR = cssW - 6, y = (sim.returning ? 32 : 6);
    ctx.save();
    ctx.textBaseline = 'middle';
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var rem = Math.max(0, b.until - T), secTxt = num(rem, 1) + 's';
      ctx.font = '800 8.5px Pretendard,"Noto Sans KR",sans-serif';
      var lw = ctx.measureText(b.label).width;
      ctx.font = '700 7.5px Pretendard,"Noto Sans KR",sans-serif';
      var sw = ctx.measureText(secTxt).width;
      var w = Math.ceil(3 + 13 + 3 + lw + 4 + sw + 4);
      var x = xR - w;
      if (x < 4) { break; }
      ctx.fillStyle = 'rgba(255,253,247,0.94)';
      roundRectPath(x, y, w, h, 8.5); ctx.fill();
      ctx.strokeStyle = 'rgba(47,107,79,0.55)'; ctx.lineWidth = 1;
      roundRectPath(x, y, w, h, 8.5); ctx.stroke();
      var ix = x + 3, iy = y + 2, isz = 13;
      var im = buffImg(b.icon);
      if (im && im.complete && im.naturalWidth > 0) {
        ctx.save(); roundRectPath(ix, iy, isz, isz, 3.5); ctx.clip(); ctx.drawImage(im, ix, iy, isz, isz); ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(47,107,79,0.65)'; roundRectPath(ix, iy, isz, isz, 3.5); ctx.fill();
      }
      ctx.font = '800 8.5px Pretendard,"Noto Sans KR",sans-serif';
      ctx.fillStyle = '#1e2436'; ctx.textAlign = 'left';
      ctx.fillText(b.label, ix + isz + 3, y + h / 2 + 0.4);
      ctx.font = '700 7.5px Pretendard,"Noto Sans KR",sans-serif';
      ctx.fillStyle = '#6b5a3c'; ctx.textAlign = 'right';
      ctx.fillText(secTxt, x + w - 4, y + h / 2 + 0.4);
      buffHudBoxes.push({ key: b.key, label: b.label, icon: b.icon, sec: secTxt, x: Math.round(x), y: y, w: w, h: h, right: Math.round(x + w) });
      y += h + gap;
    }
    ctx.restore();
  }

  function draw() {
    if (!ctx || !sim) { return; }
    var now = visNow();
    var dt = visP.lastNow ? Math.min(0.06, Math.max(0, now - visP.lastNow)) : 0.016;
    visP.lastNow = now;
    updateFxParts(now, dt);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    drawGround(now);
    drawGridRings(now);
    var shx = 0, shy = 0, sd = now - shake.t;
    if (sd >= 0 && sd < 0.62) {
      var amp = shake.amp * Math.pow(1 - sd / 0.62, 2);
      shx = Math.sin(now * 97) * amp; shy = Math.cos(now * 83) * amp * 0.8;
    }
    ctx.save(); ctx.translate(shx, shy);
    drawZones(now);
    drawFxLayer(now, true);
    drawShadowClone(now);
    drawCastRange(now);
    drawActors(now, dt);
    drawFxLayer(now, false);
    drawFxParts();
    drawFloats(now);
    drawFxText(now);
    ctx.restore();
    drawScaleBar();
    drawGaugeHud();
    drawReturnBadge();
    drawBuffHud();
    for (var i = vfx.length - 1; i >= 0; i--) { if (now > vfx[i].t0 + vfx[i].dur + 0.08) { vfx.splice(i, 1); } }
    for (var j = floats.length - 1; j >= 0; j--) { if (now - floats[j].t0 > floats[j].dur) { floats.splice(j, 1); } }
  }

  /* =======================================================================
     🕒 v838 — 2D 무대 바로 아래 「장착 도술 한 줄 실시간 쿨타임 바」
     · 읽기 전용 표시입니다. 계산식·타격 판정·연출 타이밍은 건드리지 않고
       sim.entries(사용 순서 그대로 · 최대 8개)의 e.readyAt - sim.t 만 읽습니다.
     · 쿨타임 중: 아이콘 위 어두운 덮개(남은 비율만큼 아래→위) + 0.1초 단위 흰 숫자
     · 준비 완료: 밝은 아이콘 그대로, 숫자 없음 · 시전 중: 청록 테두리 + 살짝 확대
     · 프레임마다 직전 표시값과 비교해
         초기화: 남은 쿨이 0.05초 이하로 뚝 떨어짐(자연 경과 초과분 > 0.25초) → 금색 플래시 링 + 「초기화」
         급감:   자연 경과(dt)보다 0.25초 넘게 더 줄어듦 → 하늘빛 펄스 + 「-N.Ns」
     ======================================================================= */
  var cdUi = { sig: '', sim: null, slots: [], prevCd: {}, prevT: 0, maxCd: {} };

  function cdIconInfo(e) {
    var ico = global.YM_DOSUL_ICONS;
    var id = Number(e.id);
    var has = !!(ico && ico.has && ico.has(id));
    var src = has ? ico.src(id) : '';
    var fb = String(e.name || '').replace(/\s+/g, '').slice(0, 2) || String(id).slice(-2);
    return { has: has, src: src, fb: fb };
  }
  function cdSigOf(entries) {
    return (entries || []).map(function (e) { return e.id + (e.isUlt ? 'u' : '') + (e.heal ? 'h' : ''); }).join(',');
  }
  function buildCdBar() {
    var bar = $('h2d-cdbar');
    if (!bar || !sim) { return; }
    var E = sim.entries || [];
    cdUi.sig = cdSigOf(E); cdUi.sim = sim;
    cdUi.prevCd = {}; cdUi.maxCd = {}; cdUi.prevT = sim.t; cdUi.slots = [];
    bar.innerHTML = '';
    if (!E.length) { bar.classList.add('is-empty'); return; }
    bar.classList.remove('is-empty');
    bar.style.setProperty('--h2d-cd-n', String(E.length));
    E.forEach(function (e) {
      var inf = cdIconInfo(e);
      var el = document.createElement('div');
      el.className = 'h2d-cd' + (e.isUlt ? ' h2d-cd--ult' : '') + (inf.has ? '' : ' is-noimg');
      el.setAttribute('data-skill-id', String(e.id));
      el.setAttribute('role', 'listitem');
      el.setAttribute('title', e.name + (e.isUlt ? ' · 궁극기' : '') + ' · 쿨 ' + num(e.cd, 1) + '초');
      el.innerHTML =
        (e.isUlt ? '<i class="h2d-cd__hex" aria-hidden="true"></i>' : '') +
        '<span class="h2d-cd__disc">' +
          (inf.has ? '<img class="h2d-cd__img" src="' + esc(inf.src) + '" alt="" draggable="false" decoding="async">' : '') +
          '<span class="h2d-cd__fb" aria-hidden="true">' + esc(inf.fb) + '</span>' +
          '<i class="h2d-cd__veil" aria-hidden="true"></i>' +
        '</span>' +
        '<b class="h2d-cd__num" aria-hidden="true"></b>' +
        '<i class="h2d-cd__ring" aria-hidden="true"></i>' +
        '<span class="h2d-cd__badge" aria-hidden="true"></span>';
      bar.appendChild(el);
      var img = el.querySelector('.h2d-cd__img');
      if (img) { img.addEventListener('error', function () { el.classList.add('is-noimg'); }); }
      cdUi.slots.push({
        id: e.id, entry: e, el: el, disc: el.querySelector('.h2d-cd__disc'),
        veil: el.querySelector('.h2d-cd__veil'), numEl: el.querySelector('.h2d-cd__num'),
        ring: el.querySelector('.h2d-cd__ring'), badge: el.querySelector('.h2d-cd__badge'),
        cls: '', txt: '', veilH: '', badgeTxt: '', flashUntil: 0, flashDur: 1, flashKind: '', flashBadge: ''
      });
    });
  }
  function resetCdTrack() {
    cdUi.prevCd = {}; cdUi.maxCd = {}; cdUi.prevT = (sim && sim.t) || 0;
    for (var i = 0; i < cdUi.slots.length; i++) { cdUi.slots[i].flashUntil = 0; }
  }
  function renderCdBar(nowMs) {
    if (!sim || !host) { return; }
    var bar = $('h2d-cdbar'); if (!bar) { return; }
    var E = sim.entries || [];
    if (cdUi.sim !== sim || cdSigOf(E) !== cdUi.sig || bar.childNodes.length !== E.length) { buildCdBar(); }
    if (!cdUi.slots.length) { return; }
    var now = (nowMs != null) ? nowMs : ((global.performance && global.performance.now) ? global.performance.now() : Date.now());
    var T = sim.t;
    var dtSim = T - cdUi.prevT;
    if (dtSim < -1e-6) { cdUi.prevCd = {}; cdUi.maxCd = {}; dtSim = 0; }
    /* 스킵처럼 크게 건너뛴 프레임은 감소·초기화 판정에서 뺍니다(표시값만 즉시 맞춤) */
    var track = dtSim >= -1e-6 && dtSim <= 3.0;
    if (!track) { cdUi.prevCd = {}; }
    var castingOn = !!(sim.castEntry && T < sim.castingUntil - EPS && !sim.finished);
    for (var i = 0; i < cdUi.slots.length; i++) {
      var s = cdUi.slots[i], e = s.entry;
      var rem = Math.max(0, (e.readyAt || 0) - T);
      var cool = rem > 0.05;
      /* 쿨이 시작된 순간의 남은 양을 기억해 어두운 덮개 높이 비율(남은 비율)로 씁니다 */
      var pk = cdUi.maxCd[s.id] || 0;
      if (pk <= 0.05 || rem > pk + 0.2) { pk = rem; }
      if (rem > pk) { pk = rem; }
      if (rem <= 0.05) { pk = 0; }
      cdUi.maxCd[s.id] = pk;
      if (track && cdUi.prevCd[s.id] != null) {
        var prev = cdUi.prevCd[s.id];
        var drop = (prev - rem) - dtSim;
        if (drop > 0.25) {
          if (rem <= 0.05) {
            s.flashKind = 'reset'; s.flashBadge = '초기화'; s.flashDur = 750; s.flashUntil = now + 750;
          } else {
            s.flashKind = 'cut'; s.flashBadge = '-' + drop.toFixed(1) + 's'; s.flashDur = 650; s.flashUntil = now + 650;
          }
        }
      }
      cdUi.prevCd[s.id] = rem;
      var fl = s.flashUntil > now;
      var casting = castingOn && sim.castEntry === e;
      var cls = (cool ? 'C' : 'R') + (casting ? 'c' : '') + (fl ? (s.flashKind === 'reset' ? 'X' : 'D') : '');
      if (s.cls !== cls) {
        s.el.classList.toggle('is-cool', cool);
        s.el.classList.toggle('is-ready', !cool);
        s.el.classList.toggle('is-cast', casting);
        s.el.classList.toggle('is-flash', fl);
        s.el.classList.toggle('is-reset', fl && s.flashKind === 'reset');
        s.el.classList.toggle('is-cut', fl && s.flashKind === 'cut');
        s.cls = cls;
      }
      var txt = cool ? rem.toFixed(1) : '';
      if (s.txt !== txt) {
        s.txt = txt; s.numEl.textContent = txt;
        s.numEl.classList.toggle('is-on', !!txt);
        s.numEl.classList.toggle('is-sm', txt.length > 4);
        s.el.setAttribute('aria-label', e.name + (cool ? ' 쿨 ' + txt + '초' : ' 준비 완료'));
      }
      var vh = cool ? (clamp(rem / Math.max(pk, 0.05), 0, 1) * 100).toFixed(1) + '%' : '0%';
      if (s.veilH !== vh) { s.veilH = vh; s.veil.style.height = vh; }
      if (fl) {
        var p = clamp(1 - (s.flashUntil - now) / s.flashDur, 0, 1);
        s.ring.style.opacity = (Math.max(0, 1 - p) * 0.95).toFixed(2);
        s.ring.style.transform = 'scale(' + (1 + 0.42 * p).toFixed(3) + ')';
        if (s.badgeTxt !== s.flashBadge) { s.badgeTxt = s.flashBadge; s.badge.textContent = s.flashBadge; }
      } else if (s.ring.style.opacity !== '0') {
        s.ring.style.opacity = '0'; s.ring.style.transform = 'scale(1)';
        s.badgeTxt = ''; s.badge.textContent = '';
      }
    }
    cdUi.prevT = T;
  }

  /* ---------- HUD ---------- */
  function $(id) { return host ? host.querySelector('#' + id) : null; }
  function renderHud() {
    if (!sim) { return; }
    var vdNow = verdictNow();
    var vNow = (vdNow && vdNow.verdict) ? vdNow.verdict : null;
    var sm = summaryOf(sim, vNow), st = sim.stats, set = sim.set, P = sim.player;
    var clock = $('h2d-clock'); if (clock) { clock.textContent = mmss(sim.t); }
    var kpm = $('h2d-kpm'); if (kpm) { kpm.textContent = num(sm.kpm, 1); }
    var kills = $('h2d-kills'); if (kills) { kills.textContent = String(st.kills); }
    var vs = $('h2d-verdict'), vc = $('h2d-verdictchip');
    var vPending = !vNow && vJob && ui.verdictKey === vJob.key;
    if (vs) {
      if (vPending) { vs.textContent = '⏳ 계산 중 ' + Math.round(vProg.pct || 0) + '%'; }
      else { vs.textContent = sm.verdict.mark + ' ' + sm.verdict.label; }
    }
    if (vc) { vc.className = 'h2d-chip h2d-chip--v h2d-v--' + (vPending ? 'off' : sm.verdict.key); }
    var hpTxt = $('h2d-hptxt'), hpFill = $('h2d-hpfill');
    if (hpTxt && hpFill) {
      if (set.maxHp > 0) {
        var pct = clamp(P.hp / set.maxHp, 0, 1) * 100;
        hpTxt.textContent = fmt(P.hp) + ' / ' + fmt(set.maxHp) + ' (' + num(pct, 0) + '%)';
        hpFill.style.width = pct.toFixed(1) + '%';
        hpFill.className = pct > 50 ? '' : (pct > 25 ? 'mid' : 'low');
      } else {
        hpTxt.textContent = '생존 계산 안 함 · 내 최대 체력 미입력'; hpFill.style.width = '0%'; hpFill.className = '';
      }
    }
    var play = $('h2d-play');
    if (play) {
      if (sim.finished) { play.textContent = '↻ 다시'; }
      else if (ui.running) { play.textContent = '⏸ 일시정지'; }
      else { play.textContent = sim.t > 0 ? '▶ 이어서' : '▶ 시작'; }
    }
    var live = $('h2d-live');
    if (live) {
      var t = sim.finished ? (st.diedAt != null ? '🔴 ' + fmtDeath(st.diedAt) + '해 멈췄습니다' : '🏁 ' + num(set.duration, 0) + '초 판정 끝') : (sim.returning ? '🏃 자사 범위 밖 — 시작 지점으로 복귀 중' + (ui.running ? ' (' + ui.speed + '배속)' : '') : (ui.running ? '⏱ ' + ui.speed + '배속 진행 중' : (sim.t > 0 ? '⏸ 멈춤 — 이어서 누르면 계속' : '▶ 시작을 누르면 자동사냥이 돌아갑니다')));
      live.textContent = t;
    }
  }

  function renderStatic() {
    if (!host) { return; }
    /* v808 — 단계 드롭다운 없이, 지금 적용 중인 이면 단계를 한 줄로만 보여 줍니다 (1 사냥터의 사냥터 선택과 연동) */
    var stageNo = selectedStage();
    var st = stageByNum(stageNo);
    var info = $('h2d-stageinfo');
    if (info) {
      var S0 = getState();
      var linked = false;
      var h0 = (S0 && S0.hunt) || null;
      if (h0 && h0.hpMode === 'ground' && typeof h0.groundId === 'string' && h0.groundId.indexOf('abyss:') === 0) {
        var n0 = Number(h0.groundId.slice(6));
        linked = n0 >= 1 && n0 <= 112;
      }
      info.innerHTML = '이면 <b>' + st[0] + '단계</b> · 몹 <b>' + fmt(st[1]) + ' HP</b> · 몹 공격력 <b>' + fmt(st[2]) + '</b>' +
        ' · 몹 공격 정확도 <b>' + fmt(st[4]) + '</b> · 몹 치명타 저항 <b>' + fmt(st[5]) + '</b> · ' + st[10].map(esc).join(', ') +
        ' <em>· ' + (linked ? '1 사냥터에서 고른 이면 단계' : '1 사냥터에서 이면 단계를 고르면 함께 바뀝니다 (기본 35단계 · 마지막 선택)') + '</em>';
    }
    var durBox = $('h2d-dur');
    if (durBox) {
      var b = durBox.querySelectorAll('button');
      for (var k = 0; k < b.length; k++) { b[k].classList.toggle('is-on', Number(b[k].getAttribute('data-dur')) === ui.duration); }
    }
    var spBox = $('h2d-speed');
    if (spBox) {
      var sb = spBox.querySelectorAll('button');
      for (var k2 = 0; k2 < sb.length; k2++) { sb[k2].classList.toggle('is-on', Number(sb[k2].getAttribute('data-speed')) === ui.speed); }
    }
    /* v984 — 「캐릭터」 토글 상태 (html.ui2 에서만 마크업이 있음) */
    var cmBox = $('h2d-charmode');
    if (cmBox) {
      var cmb = cmBox.querySelectorAll('button');
      for (var kc = 0; kc < cmb.length; kc++) {
        var onC = (cmb[kc].getAttribute('data-charmode') === 'sd') === (ui.charmode === 'sd');
        cmb[kc].classList.toggle('is-on', onC);
        cmb[kc].setAttribute('aria-pressed', onC ? 'true' : 'false');
      }
    }
    /* v868 — 자사 범위 슬라이더 현재 값(5~30m) 동기화 */
    var rngEl = $('h2d-range'), rngVal = $('h2d-rangeval');
    if (rngEl || rngVal) {
      var rm = (sim && sim.set && sim.set.autoRangeM != null) ? sim.set.autoRangeM : AUTO_RANGE_DEFAULT;
      if (rngEl && Number(rngEl.value) !== rm) { rngEl.value = String(rm); }
      if (rngVal) { rngVal.textContent = rm + 'm'; }
    }
    /* v883 — 8시간 선택 시 스킵 안내 한 줄 */
    var hint = $('h2d-hint');
    if (hint) {
      if (ui.duration === 28800) { hint.hidden = false; hint.textContent = '⏱ 8시간은 ×1로 8시간 · ×10이어도 48분 걸려요 — 「끝까지」를 누르면 한 번에 계산합니다.'; }
      else { hint.hidden = true; hint.textContent = ''; }
    }
  }

  function renderSrc() {
    var box = $('h2d-src');
    if (!box || !sim) { return; }
    var set = sim.set, es = sim.entries;
    var names = es.map(function (e) { return esc(e.name) + (e.six ? ' <em>6돌</em>' : ''); }).join(' · ');
    var sinNames = Object.keys(sim.activeSin).map(function (k) { return styleName(k); });
    var togs = sim.togglesOn.map(function (t) { return t.styleName + ':' + t.label; });
    var lines = [];
    lines.push('<p><b>자사계산기 설정 그대로</b> — ' + (es.length ? names : '도술 8칸이 비어 있습니다') + '</p>');
    lines.push('<p>공격력 <b>' + (set.myAtk > 0 ? fmt(set.myAtk) : '–') + '</b> · 치명타 확률 <b>' + num(set.critPct, 1) + '%</b>(적중 ' + fmt(set.critHit) + ' − 저항 ' + fmt(set.mobCritRes) + ') · 치명타 피해 <b>+' + num(set.critDmgPct, 2) + '%</b> · 일반 요귀 피해 증가 <b>+' + num(set.normalPct, 2) + '%</b> · 평타 <b>' + num(set.autoInterval, 2) + '초</b>마다 1방</p>');
    var attrLbl = { human: '인간', demonic: '요마', bestial: '요수', aberrant: '요물', spectral: '원귀' };
    var attrOn = [];
    Object.keys(set.attrPct || {}).forEach(function (k) { if (Number(set.attrPct[k]) > 0) { attrOn.push((attrLbl[k] || k) + ' +' + num(set.attrPct[k], 2) + '%'); } });
    lines.push('<p>평타 1타 <b>' + fmt((set.autoCoeff || BASE_COEFF) * set.coeffUnit) + '</b> <em>(공격력 × ' + num(set.autoCoeff || BASE_COEFF, 0) + '% × 0.1 × (1+피해 증가 ' + num(set.dmgUpPct, 2) + '%) × (1+일반 요귀 ' + num(set.normalPct, 2) + '%) × 관통 ' + num(set.penPct, 2) + '% 반영)</em> · 몹 1방 <b>' + fmt(set.mobDmg) + '</b>' + (set.mobDmgAuto > 0 ? ' (자동 계산 · 공격력 ' + fmt(set.mobAtk) + ' × ' + fmt(set.mobAtk) + ' ÷ (' + fmt(set.mobAtk) + ' + 방어 ' + fmt(set.myDef) + ') × (1 − 피해 감소 ' + num(set.dmgReducePct, 2) + '%) × (1 − 일반 요귀 피해 감소 ' + num(set.normalDmgReducePct || 0, 2) + '%) × 1.15)' : ' (미입력 — 생존 계산 생략)') + ' · 공격 회피 빗나감 <b>' + num(set.dodgePct, 1) + '%</b>' + (set.takenReducePct > 0 ? ' · 받는 피해 <b>-' + num(set.takenReducePct, 0) + '%</b>(헌신 신식 개방 · 생명의 흐름)' : '') + (attrOn.length ? ' · 속성 피해 <b>' + esc(attrOn.join(' · ')) + '</b>(몹 속성별 적용)' : '') + ' · 몹 공격 <b>' + num(set.mobAtkInterval, 1) + '초</b>마다 · ' + (set.aggroMode === 'aggro' ? '선공' : '비선공(때린 몹만)') + ' · ' + (set.counterMode === 'avg' ? '평균 차감' : '개별 반격') + '</p>');
    lines.push('<p>내 최대 체력 <b>' + (set.maxHp > 0 ? fmt(set.maxHp) : '미입력') + '</b> · 자연 회복 <b>' + fmt(set.hpRegen) + '</b>(5초마다) · 헌신 회복 발동 <b>' + num(set.healAtPct, 0) + '% 이하</b>' + (set.potion ? ' · 물약 ' + (set.potion.unit === 'hp' ? fmt(set.potion.amt) + ' HP' : num(set.potion.amt, 1) + '%') + ' (' + num(set.potion.belowPct, 0) + '% 이하 · 20초 쿨)' : ' · 물약 미설정') + ' · 자사 범위 <b>' + set.autoRangeM + 'm</b>(시작 지점 0,0 기준 <b>이동·복귀 범위</b> · 범위 밖 몹은 새 타겟에서 제외 · 도술은 실제 사거리·반경대로 범위 밖 몹도 피격 · 넘어가면 복귀)</p>');
    lines.push('<p>신식 <b>' + (sinNames.length ? sinNames.join(' · ') : '없음') + '</b>' + (togs.length ? ' — ' + esc(togs.join(' / ')) : '') + (sim.valourInfo ? ' · 용맹의 기운 공격력 +' + buffPct1(sim.valourInfo.atkPct * 100) + '%' + (sim.valourInfo.auraPct > 0 ? ' · 적에게 주는 피해 +' + buffPct1(sim.valourInfo.auraPct * 100) + '%' : '') + '(10초)' : '') + '</p>');
    /* v808 — 특별도술 6돌 체크박스 토글은 뺐습니다 (본문 「3 도술」에서 고른 돌파 S.trans 를 그대로 읽습니다) */
    box.innerHTML = lines.join('');
  }

  /* 자사계산기(기존) 결과와 나란히 비교 — 화면에 그려진 고정 요약 바를 읽습니다 */
  function calcCompareLine() {
    var per = document.getElementById('ds-sticky-permin'), stt = document.getElementById('ds-sticky-state');
    var txt = per ? per.textContent.replace(/\s+/g, ' ').trim() : '';
    var sttxt = stt ? stt.textContent.replace(/\s+/g, ' ').trim() : '';
    if (!txt && !sttxt) { return ''; }
    return '<div class="h2d-cmp"><b>자사계산기 비교</b><span>자사계산기 <em>' + esc(txt || '–') + '</em>' + (sttxt ? ' · ' + esc(sttxt) : '') + '</span></div>';
  }

  /* v807 — 2D 결과 아래 「사냥터 수익 · 드랍템」 카드
     · 고른 이면 단계(sim.set.stage)와 시뮬레이션 분당 처치 수(sm.kpm)로 시간당 엽전·단·드랍템 기대 개수를 계산합니다.
     · 확률·가정은 「사냥터 수익」 탭(js/hunt-profit.js)의 YM_HUNT_PROFIT_API 를 그대로 씁니다. */
  function revQty(n) {
    if (n == null || !isFinite(n)) { return '0'; }
    if (n >= 10) { return fmt(Math.round(n)); }
    if (n >= 1) { return n.toFixed(2); }
    return n.toFixed(3);
  }
  function revPct(v) {
    if (!isFinite(v)) { return '–'; }
    if (v >= 0.01) { return (v * 100).toFixed(1) + '%'; }
    if (v >= 0.00001) { return (v * 100).toFixed(3) + '%'; }
    return (v * 100).toFixed(4) + '%';
  }
  function revMan(n) {
    if (n == null || !isFinite(n)) { return '–'; }
    var m = n / 10000;
    var t = m >= 1000 ? m.toFixed(0) : (m >= 100 ? m.toFixed(1) : m.toFixed(2));
    return t.replace(/\.0+$/, '') + '만';
  }
  function revenueHtml(sm) {
    var api = global.YM_HUNT_PROFIT_API;
    var stageNo = sim && sim.set ? sim.set.stage : selectedStage();
    if (!api || !api.revenue) {
      return '<div class="h2d-rev" id="h2d-rev"><p class="h2d-rev__note">사냥터 수익 자료를 불러오지 못했습니다.</p></div>';
    }
    var rv = api.revenue(stageNo, sm.kpm);
    if (!rv) {
      return '<div class="h2d-rev" id="h2d-rev"><p class="h2d-rev__note">이면 ' + esc(stageNo) + '단계의 수익 자료가 없습니다.</p></div>';
    }
    var ICONS = global.YM_ITEM_ICON || {};
    var started = sm.kills > 0;
    var head = '<div class="h2d-rev__head"><b>💰 사냥터 수익 · 드랍템</b><em>이면 ' + esc(rv.stage) + '단계' +
      (rv.zone ? ' · ' + esc(rv.zone) : '') + (rv.power ? ' · 권장 전투력 ' + fmt(rv.power) : '') + '</em></div>';
    if (!started) {
      return '<div class="h2d-rev" id="h2d-rev">' + head +
        '<p class="h2d-rev__note">▶ 시작을 누르면 이 단계의 <b>시간당 수익(엽전·단)</b>과 <b>드랍템 목록·수량</b>이 시뮬레이션 처치 속도에 맞춰 나옵니다.</p>' +
        '<p class="h2d-rev__foot">가정 — 스팟 하나 혼자 · 1시간 상한 10,800마리 · 확률은 클라 가중치 ÷ 1억 · 4종 균등. 분당 처치 수는 2D 시뮬레이션 결과를 씁니다.</p></div>';
    }
    /* v860 — 상단 핵심 요약: 엽전 슬림 1줄 바 + 그 단계에 실제로 드랍되는 핵심 품목(단 4종 + 곡옥·금옥석·전설 장비 도안·전설 장비 강화 비법서)만 컴팩트 2열
       · 아이콘: 엽전 ./assets/mat/coin.webp, 단·핵심 4종은 드랍 타일과 같이 js/item-icons.js(YM_ITEM_ICON)
       · 미드랍 품목은 —·흐림 없이 DOM에서 통째로 빼고, 칸 수가 홀수면 마지막 칸을 가로 전체로 펴 빈 칸을 남기지 않음 */
    var cells = [];
    if (rv.coin) {
      cells.push('<div class="h2d-rev__cell h2d-rev__cell--coin">' +
        '<span class="h2d-rev__ico"><img src="./assets/mat/coin.webp" alt="" width="22" height="22" loading="lazy"></span>' +
        '<span class="h2d-rev__cmeta"><b>엽전</b><em>시간당 · 1마리 ' + fmt(rv.coin.unit[0]) + '~' + fmt(rv.coin.unit[1]) + ' 엽전</em></span>' +
        '<b class="h2d-rev__cval">' + revMan(rv.coin.lo) + '~' + revMan(rv.coin.hi) + '</b></div>');
    }
    function coreCell(ico, name, perHour, p) {
      return '<div class="h2d-rev__cell h2d-rev__cell--core">' +
        '<span class="h2d-rev__ico">' + (ico ? '<img src="' + ico + '" alt="" width="22" height="22" loading="lazy">' : '') + '</span>' +
        '<span class="h2d-rev__dname">' + esc(name) + '</span>' +
        '<b class="h2d-rev__dval">' + revQty(perHour) + '<em>개/시간</em></b>' +
        '<em class="h2d-rev__dpct">1마리 확률 ' + revPct(p) + '</em></div>';
    }
    var before = cells.length;
    rv.dan.forEach(function (d) {
      if (!(d.p > 0)) { return; }   /* 이 단계에 없는 품목은 표시하지 않음 (준형 님 지시 12/22) */
      var dIco = ICONS[String(d.id)] || ('./assets/drop/danessence_' + d.id + '.webp');
      cells.push(coreCell(dIco, d.name, d.perHour, d.p));
    });
    (rv.core || []).forEach(function (c) {
      if (!c.drop || !(c.p > 0)) { return; }
      cells.push(coreCell(ICONS[String(c.id)] || '', c.name, c.perHour, c.p));
    });
    if (cells.length > before && (cells.length - before) % 2 === 1) {
      cells[cells.length - 1] = cells[cells.length - 1].replace('h2d-rev__cell h2d-rev__cell--core', 'h2d-rev__cell h2d-rev__cell--core h2d-rev__cell--wide');
    }
    /* v808 — 드랍템은 가로 3열 타일(상위 9종 = 3×3), 나머지는 「나머지 N종 보기」로 접습니다 */
    var top = rv.items.slice(0, 9), rest = rv.items.slice(9);
    function tile(it) {
      var ico = ICONS[String(it.id)] ? '<img src="' + ICONS[String(it.id)] + '" alt="" width="22" height="22" loading="lazy">' : '';
      return '<div class="h2d-rev__tile">' +
        '<span class="h2d-rev__ico">' + ico + '</span>' +
        '<span class="h2d-rev__tname">' + esc(it.name) + '<small>' + esc(it.cls) + '</small></span>' +
        '<span class="h2d-rev__tqty">' + revQty(it.perHour) + '<em>개/시간</em></span>' +
        '<span class="h2d-rev__tpct">' + revPct(it.p) + '</span>' +
        '</div>';
    }
    var headRow = '<div class="h2d-rev__itemshead"><span>드랍템 · 시간당 기대 개수</span><em>시간당 / 1마리 확률</em></div>';
    var more = rest.length ? '<details class="h2d-rev__more"><summary>나머지 ' + rest.length + '종 보기</summary><div class="h2d-rev__items">' + rest.map(tile).join('') + '</div></details>' : '';
    return [
      '<div class="h2d-rev" id="h2d-rev">',
      head,
      '  <p class="h2d-rev__note">지금 2D 시뮬레이션 결과 <b>분당 ' + num(sm.kpm, 1) + '마리</b> 기준 → 1시간 <b>' + fmt(Math.round(rv.perHour)) + '마리</b>' +
        (rv.capped ? ' (스팟 상한 10,800마리로 자름)' : '') + ' · 누적 ' + fmt(sm.kills) + '마리.</p>',
      '  <div class="h2d-rev__grid">' + cells.join('') + '</div>',
      '  <div class="h2d-rev__rows">' + headRow + '<div class="h2d-rev__items">' + top.map(tile).join('') + '</div></div>',
      more,
      '  <p class="h2d-rev__foot">가정 — 스팟 하나 혼자 · 1시간 상한 10,800마리 · 확률은 클라 가중치 ÷ 1억(묶음에 아이템이 여러 개면 나눔) · 4종 균등. ' +
        '경험치 수치는 클라 표에 없어 넣지 않았습니다. 전체 비교 표는 계산기 탭 「사냥터 수익」에서 볼 수 있어요.</p>',
      '</div>'
    ].join('');
  }

  function renderResult() {
    var box = $('h2d-res');
    if (!box || !sim) { return; }
    var vdNow = verdictNow();
    var vNow = (vdNow && vdNow.verdict) ? vdNow.verdict : null;
    var st = sim.stats, set = sim.set, sm = summaryOf(sim, vNow), v = sm.verdict;
    var vdSm = (vdNow && vdNow.summary) ? vdNow.summary : null;
    var vdScen = (vdNow && vdNow.scenario && vdNow.scenario !== 'base') ? (vdNow.verdict.tier + '단 물약 포함') : '';
    var lowPct = vdSm ? vdSm.lowestHpPct : st.hpMinPct;
    var lowHp = vdSm ? vdSm.hpMin : st.hpMin;
    var total = sm.totalDmg || 1;
    var rows = [];
    for (var key in st.rows) {
      if (!Object.prototype.hasOwnProperty.call(st.rows, key)) { continue; }
      var r = st.rows[key];
      if (!r.casts && !r.hits && !r.dmg) { continue; }
      rows.push(r);
    }
    rows.sort(function (a, b) { return b.dmg - a.dmg; });
    var maxD = rows.length ? rows[0].dmg : 1;
    var rowsHtml = rows.map(function (r) {
      var share = r.dmg / total * 100;
      var col = r.id === 'basic' ? '#b78a2f' : (r.id === 'dot' ? '#9c5a3c' : colorOf(r.st));
      return '<div class="h2d-row">' +
        '<span class="h2d-row__n"><i style="background:' + col + '"></i>' + esc(r.name) + '<small>' + (r.casts ? r.casts + '회' : (r.hits ? '' : '')) + '</small></span>' +
        '<span class="h2d-row__h">' + fmt(r.hits) + '타' + (r.crits ? ' <em>치명 ' + fmt(r.crits) + '</em>' : '') + '</span>' +
        '<span class="h2d-row__d">' + fmt(r.dmg) + '</span>' +
        '<span class="h2d-row__k">' + fmt(r.kills) + '처치</span>' +
        '<span class="h2d-row__bar"><i style="width:' + Math.max(2, r.dmg / maxD * 100).toFixed(1) + '%;background:' + col + '"></i></span>' +
        '</div>';
    }).join('');

    var surv = [];
    if (set.maxHp > 0) {
      surv.push('체력 <b>' + fmt(set.maxHp) + '</b> · 최저 <b>' + num(st.hpMinPct, 1) + '%</b> (' + fmt(st.hpMin) + ')');
      surv.push('받은 반격 <b>' + fmt(st.mobHits) + '회</b> · 총 <b>' + fmt(st.dmgTaken) + ' HP</b>' + (st.mobDodges ? ' · 회피로 빗나감 <b>' + fmt(st.mobDodges) + '회</b>' : ''));
      if (st.healCasts || st.healed) { surv.push('헌신 회복 <b>' + st.healCasts + '회</b> · <b>+' + fmt(st.healed) + ' HP</b>'); }
      if (st.regenTicks) { surv.push('자연 회복 <b>' + st.regenTicks + '회</b> · +' + fmt(st.regenTotal) + ' HP'); }
      if (st.potionCasts) { surv.push('물약 <b>' + st.potionCasts + '회</b> · +' + fmt(st.potionHealed) + ' HP'); }
      if (st.diedAt != null) { surv.push('사망 <b>' + fmtDeath(st.diedAt) + '</b>'); }
    }
    var pendingInfo = [];
    if (sim.t < set.duration && st.diedAt == null) { pendingInfo.push('진행 중 — 지금까지의 기록'); }
    if (set.duration > sm.life + 0.5 && st.diedAt == null) { pendingInfo.push('스킵하면 남은 ' + num(set.duration - sm.life, 0) + '초를 같은 tick으로 계산합니다'); }

    /* v808 — 무대 바로 아래: ① 사냥터 수익·드랍템 카드 → ② 버티기 판정 카드 → ③ 자사계산기 비교
       (도술별 타수/피해 표 · 설정 요약 · 반영한 효과는 아래 details(#h2d-more)로 내렸습니다) */
    box.innerHTML = [
      revenueHtml(sm),
      '<div class="h2d-v h2d-v--' + v.key + '">',
      '  <div class="h2d-v__head"><span>버티기 판정</span><b>' + v.mark + ' ' + v.label + '</b><em>' + esc(v.detail) + '</em></div>',
      '  <div class="h2d-v__grid">',
      '    <div class="h2d-v__cell h2d-v__cell--main"><span>분당 처치 수</span><b>' + num(sm.kpm, 1) + '</b><em>마리/분</em></div>',
      '    <div class="h2d-v__cell"><span>누적 처치</span><b>' + fmt(st.kills) + '</b><em>마리</em></div>',
      '    <div class="h2d-v__cell"><span>최저 체력</span><b>' + (set.maxHp > 0 ? num(lowPct, 1) + '%' : '–') + '</b><em>' + (set.maxHp > 0 ? fmt(lowHp) + ' HP' : '미입력') + (vdScen ? ' · ' + esc(vdScen) : '') + '</em></div>',
      '    <div class="h2d-v__cell"><span>총 피해</span><b>' + fmt(total) + '</b><em>' + (st.dotDmg ? '도트 ' + fmt(st.dotDmg) : 'HP') + '</em></div>',
      '  </div>',
      '  <p class="h2d-v__line">' + surv.join(' · ') + '</p>',
      (vdScen ? '  <p class="h2d-v__line h2d-v__line--dim">버티기 판정·최저 체력은 <b>' + esc(vdScen) + '</b> 시뮬레이션 기준 — 지금 2D 무대는 현재 물약 설정 그대로예요.</p>' : ''),
      '  <p class="h2d-v__line h2d-v__line--dim">' + (pendingInfo.join(' ') || '같은 tick 로직이라 30초·1분·3분 스킵과 끝까지 스킵도 결과가 같습니다.') + '</p>',
      (gaugeSummaryHtml() ? '  <p class="h2d-v__line h2d-v__line--dim h2d-v__gauge">' + gaugeSummaryHtml() + '</p>' : ''),
      '</div>',
      calcCompareLine()
    ].join('');
    var tbl = $('h2d-tbl');
    if (tbl) {
      tbl.innerHTML = '<div class="h2d-row h2d-row--head"><span class="h2d-row__n">도술 · 기본 공격</span><span class="h2d-row__h">타수</span><span class="h2d-row__d">피해</span><span class="h2d-row__k">처치</span><span></span></div>' + (rowsHtml || '<p class="h2d-empty">아직 타격 기록이 없습니다.</p>');
    }
    var note = $('h2d-applied');
    if (note) {
      var ccSet = {}, debSet = {}, dotSet = {}, sixList = [];
      sim.entries.forEach(function (e) {
        if (e.cc) { e.cc.forEach(function (c) { if (CC_STOP[c[0]]) { ccSet[c[1] || CC_LABEL[c[0]] || c[0]] = (c[2] / 1000) + '초'; } }); }
        if (e.db) { var k = e.db[0]; dotSet[DB_KEY_NAME[k] || k] = e.db[1] + '%'; }
        if (e.six) { sixList.push(e.name); }
      });
      var ccTxt = Object.keys(ccSet).map(function (n) { return n + '(' + ccSet[n] + ')'; }).join('·') || '없음';
      var dotTxt = Object.keys(dotSet).map(function (n) { return n + ' ' + dotSet[n]; }).join('·') || '없음';
      note.innerHTML = '<b>반영한 효과</b> — 강화·돌파 배율(1050070 황천의 부름 돌파 곱연산 포함) · 장비 도술 피해(전체 +' + num(set.allDosulDmgPct || 0, 1) + '%, 계열 별도) · 속성 피해(인간/요마/요수/요물/원귀 몹별) · 신식 게이지 12계열(검의 형상·격노·강타 영력·척결·화살촉·연속 조준·구슬·요기범람·강건·연쇄·눈물·하트·자물쇠와 그 조건부 피해·쿨·받는 피해·회복·보호막) · 신식 토글 ' + (sim.togglesOn.length ? sim.togglesOn.length + '개' : '없음') +
        ' · 6돌 도술 ' + (sixList.length ? esc(sixList.join(', ')) : '없음') + ' · 6돌 조건부(요기범람 중 하늘의 심판 +50% · 속박 대상 묵영점정·용사비등 +20%) · 적을수록 증가(난타·요기 폭발 — 실제 맞은 인원 비례) · CC ' + ccTxt + '(몹 이동·공격 정지) · 수치 확인된 도트/받는 피해 증가 ' + dotTxt +
        ' · 용맹의 기운(공격력 +' + (sim.valourInfo ? buffPct1(sim.valourInfo.atkPct * 100) : 0) + '%' + (sim.valourInfo && sim.valourInfo.auraPct > 0 ? ' · 적에게 주는 피해 +' + buffPct1(sim.valourInfo.auraPct * 100) + '%' : '') + ' · 10초) · 헌신 회복·물약·자연 회복. ' +
        '<b>v870 추가</b> — 용맹의 기운 6돌 주는 피해(120011300)를 f6 → f5로 정정(인게임 49강 19.8% · 공격력 19.8% · 신식 개방 강화 112005103 10%×(1+f5) 49강 13.2%) · 자사 범위(autoRangeM)는 이동·복귀 전용(도술 타격 판정은 실제 범위대로) · 하늘의 심판 메테오 원 반경 r×M 일치 · 캔버스 오른쪽 위 활성 버프 칩. ' +
        '<b>v867 추가</b> — 용맹의 기운 강화별 f5 표(fbdataskillfactor) · 공간 결계 받는 피해 -10%/대상 받는 피해 +10%(5초) · 환상술 6돌 적 받는 치명타 피해 +20%(10초) · 확정 자가버프(방패 밀기·충격파·내려찍기·강인한 의지·집중 사격·묵직한 주먹 이동 속도) · 확정 대상 디버프(꿰뚫는 저격·요혼격·일섬 받는 피해 증가) · 일반 요귀 피해 감소. ' +
        '<b>v825 추가</b> — 태세 표식 조건부 자가버프(질풍·기세·정밀·수호 소모 → 보호막 15% · 공격력 10% 회복 · 주는 피해 +10% · 치명타 적중 +5 · 받는 피해 -10% · 방어력 +10%) · 방패 치기 초월 단계 방어력 +30~39% · 전투의 함성 6돌 받는 피해 -50% · 검은 그림자 이동 속도 +10% · 헌신 신식 개방 hx(가호의 등불 보호막 20/40%·받피 -10%, 용맹의 기운 ② 적에게 주는 피해 +10%×(1+f5)·불굴·개전의 가호 공격력 +10%, 조화의 파동 지속 +2초·이동 속도 +10%·사거리 +50%, 최후의 저항 불사 3/20초) · 정조준 상태이상 1종당 +15% · 연계 도술 자체 쿨(chain.cool)·연계 가능 시간(window). ' +
        (st.shieldAbsorbed ? '보호막이 받은 피해 <b>' + fmt(st.shieldAbsorbed) + '</b>을 흡수했습니다. ' : '') +
        '<em>대상 버프 표식(HasTargetBuffMark) 조건부 3종(찌르기·반동 사격·휘둘러 내려치기)은 클라 마스크↔표식 대응이 확인되지 않아 미반영 · 수치가 공개되지 않은 버프·디버프(이동속도·화상 피해량·산들 바람 범위·생명의 축복 추가 회복량)는 추정하지 않고 상태만 기록/미반영했습니다.</em>';
    }
  }

  function renderAll2d() { renderHud(); renderResult(); }

  /* v823 — 결과 화면의 간단한 신식 게이지 요약 (과한 UI 없이 한 줄) */
  function gaugeSummaryHtml() {
    if (!sim || !sim.gs) { return ''; }
    var out = [], g, T = sim.t;
    g = sim.gs.assassinate; if (g) { out.push('절명 형상 ' + Math.floor(g.v) + '/' + (g.def.max || 5) + ' (최대 ' + (g.max || 0) + ' · 궁극기 강화 ' + (g.ultBuffed || 0) + '회 · 궁극기 쿨 -6초 ' + (g.cuts || 0) + '회)'); }
    g = sim.gs.combo; if (g) { out.push('연타 격노 ' + comboStacksNow(T) + '/50 (최대 ' + (g.max || 0) + ')'); }
    g = sim.gs.smash; if (g) { out.push('강타 영력 ' + Math.floor(g.v) + '/100 (강압 ' + (g.trig || 0) + '회)'); }
    g = sim.gs.execution; if (g) { out.push('척살 척결 ' + execLiveStacks(T) + '중첩 (발동 ' + (g.trig || 0) + '회 · 최대 ' + (g.maxStacks || 0) + ')'); }
    g = sim.gs.snipe; if (g) { out.push('저격 영력 ' + Math.floor(snipeEnergy(T)) + '/300 · 화살촉 소모 ' + (g.shots || 0) + '회 · 궁극기 화살촉 ' + (g.ultArrows || 0) + '개 · 연속 조준 최대 ' + (g.maxAim || 0)); }
    g = sim.gs.hex; if (g) { out.push('주술 구슬 ' + Math.floor(hexVal(T)) + '/100 (최고 ' + (g.maxTier || 0) + '단계 · 남은 쿨 감소 ' + (g.cuts || 0) + '회)'); }
    g = sim.gs.cataclysm; if (g) { out.push('파멸 영력 ' + Math.floor(g.v) + '/200 (요기범람 ' + (g.trig || 0) + '회' + (catWindow(T) ? ' · 진행 중 ' + num(g.until - T, 1) + '초 남음' : '') + ')'); }
    g = sim.gs.will; if (g) { out.push('강인 영력 ' + Math.floor(g.v) + '/100 (강건 ' + (g.trig || 0) + '회 · 보호막 ' + fmt(g.shield || 0) + ')'); }
    g = sim.gs.dash; if (g) { out.push('기동 영력 ' + Math.floor(g.v) + '/200 (연쇄 ' + (g.trig || 0) + '회' + (T < g.until - EPS ? ' · 진행 중' : '') + ')'); }
    g = sim.gs.trickery; if (g) { out.push('기만 눈물 ' + Math.floor(g.v) + '/2 (쿨 -50% ' + (g.trig || 0) + '회)'); }
    g = sim.gs.sacrifice; if (g) { out.push('헌신 하트 ' + Math.floor(g.v) + '/3 (이로운 효과 +30% ' + (g.trig || 0) + '회)'); }
    g = sim.gs.control; if (g) { out.push('제압 자물쇠 ' + Math.floor(g.v) + '/3 (강화 궁극기 ' + (g.trig || 0) + '회 · 푸른 사슬 최대 ' + (g.blueMax || 0) + '중첩)'); }
    if (!out.length) { return ''; }
    return '<b>신식 게이지</b> — ' + esc(out.join(' · '));
  }

  /* ---------- loop ---------- */
  function loop(ts) {
    ui.raf = global.requestAnimationFrame(loop);
    if (!host || !sim) { return; }
    if (!ui.lastTs) { ui.lastTs = ts; }
    /* v839 — 1배속 = 현실 1초 속도 수정.
       · 예전: dt 를 0.12초에서 자르고 ui.acc 가 0.10초를 넘으면 0으로 버려서, 폰에서 프레임이 0.1~0.2초로 밀리면
         시간을 버려 시뮬 시계가 실제보다 느리게(약 0.8배속) 흘렀습니다.
       · 이제: dt 상한을 0.25초로 두고(탭 백그라운드 복귀 같은 극단적 지연만 자름), 누적 시간(ui.acc)은 버리지 않고
         다음 프레임으로 이어 갑니다. 일반 폰 프레임 지연(0.05~0.25초)에서 시뮬 시계·쿨타임이 현실 시간 1:1 로 흐릅니다.
       · 배속(×2·×5·×10)은 같은 누적 시간에 ui.speed 를 곱해 그대로 동작하고, 한 프레임 스텝 수는
         「한 프레임 최대 시간(0.25초) × 배속」을 처리할 만큼만 안전 상한을 둡니다. */
    var dt = Math.min(MAX_FRAME_DT, Math.max(0, (ts - ui.lastTs) / 1000));
    ui.lastTs = ts;
    if (ui.running && !sim.finished) {
      sim.running = true;
      ui.acc += dt * ui.speed;
      var n = 0;
      var maxSteps = Math.ceil((MAX_FRAME_DT * ui.speed) / TICK) + 2;
      while (ui.acc >= TICK && n < maxSteps && !sim.finished) {
        stepSim(); ui.acc -= TICK; n += 1;
      }
      /* 스텝 상한에 걸려 남은 누적 시간은 버리지 않고 다음 프레임에 이어 처리합니다 (한 프레임 분량까지만 유지) */
      var accMax = MAX_FRAME_DT * ui.speed;
      if (ui.acc > accMax) { ui.acc = accMax; }
    }
    draw(); renderHud(); renderCdBar(ts);
    var now = ts / 1000;
    /* v807 — 끝난 뒤에는 결과를 한 번만 다시 그립니다 (매 프레임 innerHTML 재생성 → 「나머지 보기」 details 가 닫히던 문제) */
    if (sim.finished) {
      if (!ui.resultDone) { ui.resultDone = true; renderResult(); }
    } else if (now - ui.resultAt > 0.45) { ui.resultAt = now; renderResult(); }
    if (ui.running && sim.finished) { ui.running = false; renderResult(); renderHud(); }
  }

  /* ---------- 이벤트 ---------- */
  function bindEvents() {
    if (!host) { return; }
    host.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!t) { return; }
      if (skipJob) { return; }   /* v883 — 큰 스킵 계산 중에는 입력을 잠시 막습니다 */
      var sp = t.getAttribute('data-speed');
      if (sp) { ui.speed = Number(sp) || 1; saveUi(); renderStatic(); return; }
      var du = t.getAttribute('data-dur');
      if (du) {
        var duN = Number(du) || 28800;
        ui.duration = duN; saveUi();
        /* v811 — 판정 시간은 「계산 시간」과 같은 값 하나를 씁니다 (본문 1 사냥터·상단 바·2D 전부 같은 결과) */
        if (global.YM_DOSUL_UI && global.YM_DOSUL_UI.setHuntDuration) { global.YM_DOSUL_UI.setHuntDuration(duN); }
        resetSim(); renderStatic(); return;
      }
      var sk = t.getAttribute('data-skip');
      if (sk) {
        ui.lastTs = 0;
        if (sim && sim.finished) { resetSim(); }
        skipSimUi(sk === 'end' ? 'end' : Number(sk));
        return;
      }
      if (t.id === 'h2d-play') {
        if (!sim) { return; }
        if (sim.finished) { resetSim(); ui.running = true; ui.lastTs = 0; return; }
        ui.running = !ui.running; ui.lastTs = 0; sim.running = ui.running; renderHud(); return;
      }
      if (t.id === 'h2d-reset') { resetSim(); renderAll2d(); return; }
      /* v984 — html.ui2 전용 「캐릭터 [기존 도령] [시트 B안]」 토글 */
      var cm = t.getAttribute('data-charmode');
      if (cm && sdhUi2()) {
        var want = (cm === 'sd') ? 'sd' : 'legacy';
        if (ui.charmode !== want) {
          ui.charmode = want;
          SDH.on = (want === 'sd');
          if (SDH.on) { sdhLoad(); } else { SDH.cur = null; SDH.prev = null; SDH.last = null; }
        }
        renderStatic();
        return;
      }
    });
    /* v868 — 자사 범위 슬라이더(5~30m · 1m 단위): 끄는 동안 값 표시는 즉시, 저장은 잠깐 묶어(80ms) 계산기에 반영 */
    host.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || t.id !== 'h2d-range') { return; }
      var v = clamp(Math.round(Number(t.value) || AUTO_RANGE_DEFAULT), AUTO_RANGE_MIN, AUTO_RANGE_MAX);
      var rval = $('h2d-rangeval'); if (rval) { rval.textContent = v + 'm'; }
      if (ui.rangeTimer) { global.clearTimeout(ui.rangeTimer); }
      ui.rangeTimer = global.setTimeout(function () {
        ui.rangeTimer = 0;
        var UIx = global.YM_DOSUL_UI;
        if (UIx && UIx.setHuntAutoRangeM) { UIx.setHuntAutoRangeM(v); }
        else {
          var st0 = getState();
          if (st0 && st0.hunt) { st0.hunt.autoRangeM = v; }
          resetSim();
        }
      }, 80);
    });
    /* v808 — 이면 단계 선택 드롭다운(#h2d-stage)과 특별도술 6돌 체크박스는 뺐습니다.
       단계는 본문 「1 사냥터」의 사냥터 선택이 정하고(selectedStage), 6돌은 「3 도술」의 돌파 S.trans 를 그대로 읽습니다. */
  }

  function buildDom() {
    /* v808 — 드로어 안 순서:
       ① 조작부(시작·초기화·배속·판정 시간·스킵) + HUD(경과·분당 처치·누적 처치·버티기)
       ② 2D 무대 캔버스
       ③ 무대 바로 아래 「💰 사냥터 수익 · 드랍템」 카드 → 버티기 판정 → 자사계산기 비교 (#h2d-res)
       ④ 설정 요약 · 도술별 타수/피해 표 · 반영한 효과는 접힌 details(#h2d-more)로 아래에 */
    /* v984 — V2.001(html.ui2 전용) 「캐릭터 [기존 도령] [시트 B안]」 토글. 일반 화면(html.ui2 OFF)은 이 마크업 자체를 그리지 않습니다 */
    var sdhCtl = sdhUi2()
      ? '<div class="h2d-seglab h2d-charlab"><span>캐릭터</span>' +
          '<div class="h2d-seg" id="h2d-charmode" role="group" aria-label="캐릭터 스프라이트 (기존 도령 또는 시트 B안)">' +
            '<button type="button" data-charmode="legacy" class="is-on" aria-pressed="true">기존 도령</button>' +
            '<button type="button" data-charmode="sd" aria-pressed="false">시트 B안</button>' +
          '</div></div>'
      : '';
    /* html.ui2 OFF(sdhCtl 없음)일 때는 v983 과 글자 하나까지 같은 마크업이 되도록 빈 줄을 넣지 않습니다 */
    var h2dTopHtml = '<div class="h2d-top">\n' +
      '  <div class="h2d-btns"><button type="button" id="h2d-play" class="h2d-btn h2d-btn--main">▶ 시작</button>\n' +
      '  <button type="button" id="h2d-reset" class="h2d-btn">↺ 초기화</button></div>' +
      (sdhCtl ? '\n' + sdhCtl : '') +
      '\n</div>';
    host.innerHTML = [
      h2dTopHtml,
      '<p class="h2d-stageinfo" id="h2d-stageinfo"></p>',
      '<div class="h2d-ctl">',
      '  <div class="h2d-seglab"><span>배속</span><div class="h2d-seg" id="h2d-speed" role="group" aria-label="배속">',
      '    <button type="button" data-speed="1" class="is-on">×1</button><button type="button" data-speed="2">×2</button><button type="button" data-speed="5">×5</button><button type="button" data-speed="10">×10</button>',
      '  </div></div>',
      '  <div class="h2d-seglab"><span>판정 시간</span><div class="h2d-seg" id="h2d-dur" role="group" aria-label="판정 시간">',
      '    <button type="button" data-dur="60">1분</button><button type="button" data-dur="180">3분</button><button type="button" data-dur="1200">20분</button><button type="button" data-dur="3600">1시간</button><button type="button" data-dur="28800" class="is-on">8시간</button>',
      '  </div></div>',
      '</div>',
      '<p class="h2d-hint" id="h2d-hint" hidden></p>',
      /* v868 — 한 줄: 왼쪽 스킵 · 오른쪽 자사 범위 슬라이더(자동사냥 시작 지점 0,0 기준 5~30m · 1m 단위 · 기본 5m) */
      '<div class="h2d-skiprow" id="h2d-skiprow">',
      '<div class="h2d-skip" id="h2d-skip" role="group" aria-label="시간 스킵"><span>⏩ 스킵</span>',
      '  <button type="button" data-skip="30">30초</button><button type="button" data-skip="60">1분</button><button type="button" data-skip="180">3분</button><button type="button" data-skip="end">끝까지</button>',
      '</div>',
      '<div class="h2d-range" id="h2d-rangebox">',
      '  <span class="h2d-range__lab">자사 범위</span>',
      '  <div class="h2d-range__mid">',
      '    <input type="range" id="h2d-range" min="5" max="30" step="1" value="5" aria-label="자사 범위 (시작 지점 기준 5~30미터)">',
      '    <div class="h2d-range__ends"><span>5m</span><span>30m</span></div>',
      '  </div>',
      '  <b class="h2d-range__val" id="h2d-rangeval">5m</b>',
      '</div>',
      '</div>',
      '<p class="h2d-prog" id="h2d-prog" role="status" aria-live="polite" hidden></p>',
      '<div class="h2d-hud">',
      '  <div class="h2d-chip"><span>경과</span><b id="h2d-clock">00:00</b></div>',
      '  <div class="h2d-chip h2d-chip--k"><span>분당 처치</span><b id="h2d-kpm">0.0</b><em>마리/분</em></div>',
      '  <div class="h2d-chip"><span>누적 처치</span><b id="h2d-kills">0</b></div>',
      '  <div class="h2d-chip h2d-chip--v h2d-v--safe" id="h2d-verdictchip"><span>버티기</span><b id="h2d-verdict">–</b></div>',
      '</div>',
      '<div class="h2d-hprow"><div class="h2d-hpbar"><i id="h2d-hpfill"></i></div><span id="h2d-hptxt">–</span></div>',
      '<canvas id="h2d-cv" class="h2d-cv" aria-label="2D 자사 시뮬레이터 무대"></canvas>',
      '<div class="h2d-cdbar" id="h2d-cdbar" role="list" aria-label="장착 도술 한 줄 쿨타임"></div>',
      '<p class="h2d-live" id="h2d-live"></p>',
      '<div class="h2d-res" id="h2d-res"></div>',
      '<details class="h2d-more" id="h2d-more">',
      '  <summary>📋 자사계산기 설정 요약 · 도술별 타수/피해 표 · 반영한 효과</summary>',
      '  <div class="h2d-more__body">',
      '    <div class="h2d-src" id="h2d-src"></div>',
      '    <div class="h2d-tbl" id="h2d-tbl"></div>',
      '    <p class="h2d-applied" id="h2d-applied"></p>',
      '  </div>',
      '</details>'
    ].join('\n');
    cv = host.querySelector('#h2d-cv'); ctx = cv ? cv.getContext('2d') : null;
    bindEvents();
  }

  function makeSim() {
    return buildSim(getState());
  }
  /* v811 — 헤드리스 요약 계산: 화면 없이 현재 설정 그대로 끝까지(판정 시간까지) 같은 tick 로직으로 돌려
     분당 처치 · 버티기 판정 · 최저 체력 · 사망 시각을 돌려줍니다 (2D 드로어의 스킵과 같은 로직·같은 숫자).
     v883 — 시간별 체력 series·trend + 물약 1~4단 비교 판정(🟢 여유 / 🟡 주의 / 🔴 위험)을 같은 2D 시뮬레이션으로 계산 */
  var PZ_HP = { 1: 4100, 2: 10300, 3: 20500, 4: 40300 };   /* 클라 물약 1~4단 회복량 (dosul-ui POTION_TIERS 와 같은 값) */
  function perfNow() { return (global.performance && global.performance.now) ? global.performance.now() : Date.now(); }
  function potionBelowOf(S) {
    var p = S && S.hunt && S.hunt.potion;
    var b = p ? Number(p.belowPct) : 0;
    return (b >= 1 && b <= 99) ? b : 50;   /* 자동 복용 % 미설정 시 50% 기준으로 가정 */
  }
  /* potion: 'off' | 1..4 | null(그대로) */
  function stateWithPotion(S, potion) {
    if (potion == null) { return S; }
    var S2 = {}, k;
    for (k in S) { if (Object.prototype.hasOwnProperty.call(S, k)) { S2[k] = S[k]; } }
    S2.hunt = {};
    var h = S.hunt || {};
    for (k in h) { if (Object.prototype.hasOwnProperty.call(h, k)) { S2.hunt[k] = h[k]; } }
    if (potion === 'off') { S2.hunt.potion = { tier: 0, belowPct: 0, amt: 0, unit: 'hp' }; }
    else {
      var t = Number(potion) || 0;
      S2.hunt.potion = { tier: t, amt: PZ_HP[t] || 0, unit: 'hp', belowPct: potionBelowOf(S) };
    }
    return S2;
  }
  function simSummaryOf(s, ms) {
    var st = s.stats;
    var life = st.diedAt != null ? st.diedAt : s.set.duration;
    var mins = Math.max(life, 1e-6) / 60;
    var kpm = st.kills / mins;
    var k1 = 0, k3 = 0, kt = st.killTimes || [];
    for (var j = 0; j < kt.length; j++) { if (kt[j] <= 60.0001) { k1++; } if (kt[j] <= 180.0001) { k3++; } }
    var skills = {};
    var meta = { basic: { id: 'basic', name: '기본 공격', st: '', isUlt: false, slot: '', styleName: '' }, dot: { id: 'dot', name: '지속 피해(도트)', st: '', isUlt: false, slot: '', styleName: '' } };
    s.entries.forEach(function (e0) {
      var sl = e0.isUlt ? 'R' : ((s.set.slots || []).indexOf(e0.id) + 1);
      meta[String(e0.id)] = { id: e0.id, name: e0.name, st: e0.st, isUlt: !!e0.isUlt, slot: sl > 0 ? sl : '', styleName: styleName(e0.st), color: colorOf(e0.st) };
      if (e0.ch) { meta[String(e0.ch.id)] = { id: e0.ch.id, iconId: e0.id, name: e0.ch.name || (e0.name + ' 연계'), st: e0.st, isUlt: !!e0.isUlt, slot: sl > 0 ? sl : '', styleName: styleName(e0.st), color: colorOf(e0.st), chain: true }; }
    });
    for (var key in st.rows) {
      if (!Object.prototype.hasOwnProperty.call(st.rows, key)) { continue; }
      var r = st.rows[key];
      if (r.casts || r.hits || r.dmg) {
        var mt = meta[String(key)] || { id: key, name: r.name, st: r.st || '', isUlt: false, slot: '', styleName: r.st ? styleName(r.st) : '', color: r.st ? colorOf(r.st) : '#2f6b4f' };
        skills[key] = { name: r.name, casts: r.casts, hits: r.hits, dmg: r.dmg, kills: r.kills,
          id: mt.id, iconId: (mt.iconId != null ? mt.iconId : mt.id), isUlt: mt.isUlt, slot: mt.slot, st: mt.st, styleName: mt.styleName, color: mt.color, chain: !!mt.chain };
      }
    }
    var gsum = {};
    for (var gk in s.gs) {
      if (!Object.prototype.hasOwnProperty.call(s.gs, gk)) { continue; }
      var g0 = s.gs[gk];
      gsum[gk] = { name: g0.name, v: Math.round(g0.v * 100) / 100, max: g0.max || 0, trig: g0.trig || 0, cuts: g0.cuts || 0 };
      if (gk === 'snipe') { gsum[gk].shots = g0.shots || 0; gsum[gk].ultArrows = g0.ultArrows || 0; gsum[gk].maxAim = g0.maxAim || 0; }
      if (gk === 'cataclysm') { gsum[gk].resets = g0.resets || 0; gsum[gk].fires = g0.trig || 0; }
      if (gk === 'execution') { gsum[gk].maxStacks = g0.maxStacks || 0; }
      if (gk === 'control') { gsum[gk].blueMax = g0.blueMax || 0; }
      if (gk === 'assassinate') { gsum[gk].ultBuffed = g0.ultBuffed || 0; }
      if (gk === 'will') { gsum[gk].absorbed = st.shieldAbsorbed || 0; }
      if (gk === 'smash' || gk === 'dash' || gk === 'trickery' || gk === 'sacrifice') { gsum[gk].fired = g0.trig || 0; }
      if (gk === 'smash') { gsum[gk].oppressStarts = g0.oppressStarts || 0; gsum[gk].oppressEnds = st.smashOppressEnds || 0; }
    }
    var series = hpSeriesOut(s);
    return {
      ok: true, sig: s.sig, duration: s.set.duration, kills: st.kills, kpm: kpm, life: life, kills1m: k1, kills3m: k3,
      lowestHpPct: st.hpMinPct, hpMin: st.hpMin, deathSec: st.diedAt, maxHp: s.set.maxHp,
      series: series, trend: series ? series.trend : null,
      healCasts: st.healCasts, healed: st.healed, potionCasts: st.potionCasts, potionHealed: st.potionHealed,
      regenTicks: st.regenTicks, regenTotal: st.regenTotal, mobHits: st.mobHits, mobDodges: st.mobDodges || 0,
      dmgTaken: st.dmgTaken, shieldAbsorbed: st.shieldAbsorbed || 0,
      healAtPct: s.set.healAtPct, hpRegen: s.set.hpRegen, mobDmg: s.set.mobDmg, mobAtkInterval: s.set.mobAtkInterval,
      aggroMode: s.set.aggroMode, dodgePct: s.set.dodgePct, takenReducePct: s.set.takenReducePct,
      skillStats: skills, gauges: gsum,
      selfProc: st.selfProc || {}, condHeals: st.condHeals || 0, immortalProcs: st.immortalProcs || 0,
      chainSkips: st.chainSkips || 0, chainWaits: st.chainWaits || 0, statusMax: st.statusMax || 0, statusExtraCasts: st.statusExtraCasts || 0,
      ms: ms == null ? 0 : ms
    };
  }
  var sumCache = {}, sumCacheN = 0;
  function sumCachePut(key, val) {
    if (!key) { return; }
    if (!sumCache[key]) { sumCacheN += 1; }
    sumCache[key] = val;
    if (sumCacheN > 32) {
      var ks = Object.keys(sumCache);
      for (var i = 0; i < ks.length - 16; i++) { delete sumCache[ks[i]]; sumCacheN -= 1; }
    }
  }
  function summaryRun(S2) {   /* 동기 1회 실행 (캐시) */
    var keepSim = sim, keepVfx = VFX_ON, keepSig = ui.sig, keepRunning = ui.running;
    var t0 = perfNow();
    var s = buildSim(S2);
    ui.sig = keepSig;
    if (!s) { return null; }
    var key = s.sig;
    if (sumCache[key]) { return sumCache[key]; }
    sim = s; VFX_ON = false; ui.running = false;
    var steps = Math.ceil(s.set.duration / TICK) + 2;
    for (var i = 0; i < steps && !s.finished; i++) { stepSim(); }
    VFX_ON = keepVfx; sim = keepSim; ui.running = keepRunning;
    var out = simSummaryOf(s, Math.round((perfNow() - t0) * 10) / 10);
    sumCachePut(key, out);
    return out;
  }
  var jobToken2 = 0;
  function summaryRunAsync(S2, phaseLabel, onProgress, done) {   /* 조각내기 1회 실행 */
    var keepSig = ui.sig;
    var s = buildSim(S2);
    ui.sig = keepSig;
    if (!s) { done(null); return; }
    var key = s.sig;
    if (sumCache[key]) { done(sumCache[key]); return; }
    var steps = Math.ceil(s.set.duration / TICK) + 2, doneSteps = 0, n = 0;
    var token = ++jobToken2;
    var CHUNK = 25000;
    function tick() {
      if (token !== jobToken2) { return; }
      var keepSim = sim, keepVfx = VFX_ON, keepRunning = ui.running;
      sim = s; VFX_ON = false; ui.running = false;
      var c = 0;
      while (c < CHUNK && !s.finished && doneSteps < steps) { stepSim(); doneSteps++; c++; }
      sim = keepSim; VFX_ON = keepVfx; ui.running = keepRunning;
      if (onProgress) { onProgress(Math.min(100, Math.round(doneSteps / steps * 100))); }
      if (s.finished || doneSteps >= steps) {
        var out = simSummaryOf(s, 0);
        sumCachePut(key, out);
        done(out);
        return;
      }
      global.setTimeout(tick, 0);
    }
    global.setTimeout(tick, 0);
  }
  function simulateSummary(opts) {   /* 기존 동기 API 유지 (테스트·외부 호출) — 단일 실행 요약 (판정 포함) */
    var S = (opts && opts.S) || getState();
    if (!S) { return null; }
    var sm = summaryRun(stateWithPotion(S, opts && opts.potion != null ? opts.potion : null));
    if (!sm) { return null; }
    var out = {};
    for (var k in sm) { if (Object.prototype.hasOwnProperty.call(sm, k)) { out[k] = sm[k]; } }
    out.verdict = baseVerdict(sm);
    return out;
  }

  /* ---------- v883 버티기 판정 (그래프 기울기 + 물약 1~4단) ---------- */
  function baseVerdict(sm) {
    if (!sm) { return null; }
    if (!(sm.maxHp > 0)) { return { key: 'off', label: '생존 계산 안 함', mark: '⚪', detail: '내 최대 체력 미입력' }; }
    if (sm.deathSec != null) { return { key: 'danger', label: '위험', mark: '🔴', detail: fmtDeath(sm.deathSec) }; }
    var pct = sm.lowestHpPct != null ? sm.lowestHpPct : 100;
    var tr = sm.trend;
    if (tr) {
      if (tr.kind === 'down') {
        var d35 = tr.lastLow > 35 ? Math.round((tr.lastLow - 35) / (-tr.slopePerMin)) : 0;
        return { key: 'danger', label: '위험', mark: '🔴',
          detail: d35 > 0 ? ('체력 하락 중 · 약 ' + d35 + '분 뒤 35% 아래') : ('체력 하락 중 · 최저 ' + num(pct, 1) + '%') };
      }
      if (tr.kind === 'flat') { return { key: 'warn', label: '주의', mark: '🟡', detail: '수평 — 계속 켜 두면 뚫릴 수 있음' }; }
      if (pct < 35) { return { key: 'warn', label: '주의', mark: '🟡', detail: '최저 체력 ' + num(pct, 1) + '% (35% 아래)' }; }
      return { key: 'safe', label: '여유', mark: '🟢', detail: num(sm.duration, 0) + '초 생존 · 최저 ' + num(pct, 1) + '%' };
    }
    /* 기울기(6분 이상)를 낼 수 없는 짧은 판정 — 기존 최저 체력 기준 */
    if (pct < 35) { return { key: 'warn', label: '주의', mark: '🟡', detail: '최저 체력 ' + num(pct, 1) + '%' }; }
    return { key: 'safe', label: '여유', mark: '🟢', detail: num(sm.duration, 0) + '초 생존 · 최저 ' + num(pct, 1) + '%' };
  }
  function potionWorks(sm, base) {
    if (!sm || sm.deathSec != null) { return false; }
    if (!sm.trend) { return true; }   /* 짧은 판정(6분 미만): 죽지 않으면 버팀 */
    if (sm.trend.kind === 'down') { return false; }
    /* 물약 없이 이미 죽지 않고 살아 있는데 수평·최저 35% 아래라 주의인 경우:
       물약으로 기울기가 상승(up)으로 바뀔 때만 「물약 사용 시」로 본다 (그냥 수평이면 수평 문구 그대로).
       물약 없이 사망 또는 하강이면 물약의 상승·수평 모두 버팀으로 본다. */
    var baseNeedsHelp = !base || base.deathSec != null || !base.trend || base.trend.kind === 'down';
    if (baseNeedsHelp) { return true; }
    /* 이미 살아 있다면 물약이 실제로 상태를 좋게 바꿀 때만 (기울기 상승 + 최저 35% 이상) */
    return sm.trend.kind === 'up' && (sm.lowestHpPct != null ? sm.lowestHpPct : 100) >= 35;
  }
  function verdictView(base, tierSm, tierNo, pb) {
    var vb = baseVerdict(base);
    var v = { key: vb.key, label: vb.label, mark: vb.mark, detail: vb.detail, scenario: 'base', tier: 0, belowPct: pb };
    var sm = base;
    if (vb.key !== 'safe' && tierSm) {
      var cheap = tierNo <= 2;
      v.key = cheap ? 'warn' : 'danger';
      v.label = cheap ? '주의' : '위험';
      v.mark = cheap ? '🟡' : '🔴';
      v.detail = cheap ? (tierNo + '단 물약 사용 시 생존') : '3단 이상 물약 필요 — 비용 부담';
      v.tier = tierNo;
      if (cheap) {
        v.scenario = 'potion:' + tierNo;
        sm = tierSm;   /* 🟡 은 물약을 포함한 시나리오를 그래프·최저 체력에 사용 */
      }
      /* 🔴 3·4단: 그래프는 물약 없음(위험한 모습) 그대로 보여 줍니다 */
    }
    var out = {};
    for (var k in sm) { if (Object.prototype.hasOwnProperty.call(sm, k)) { out[k] = sm[k]; } }
    out.summary = sm;
    out.series = sm.series; out.trend = sm.trend;
    out.baseSummary = base;
    out.verdict = v;
    out.scenario = v.scenario;
    return out;
  }
  var vProg = { key: '', phase: '', pct: 0 };
  function verdictRun(S, asyncMode, onProgress, done, token) {
    var pb = potionBelowOf(S);
    function alive() { return !asyncMode || token == null || token === vJobToken; }
    function runOne(potion, phase, cb) {
      var S2 = stateWithPotion(S, potion);
      if (asyncMode) {
        summaryRunAsync(S2, phase, function (p) { if (onProgress) { onProgress(phase, p); } }, function (r) {
          if (!alive()) { return; }
          cb(r);
        });
      } else {
        cb(summaryRun(S2));
      }
    }
    runOne('off', '기본', function (base) {
      if (!alive()) { return; }
      if (!base) { done(null); return; }
      var vb = baseVerdict(base);
      if (vb.key === 'safe' || !(base.maxHp > 0)) { done(verdictView(base, null, 0, pb)); return; }
      var tiers = [1, 2, 3, 4], i = 0;
      function next() {
        if (!alive()) { return; }
        if (i >= tiers.length) { done(verdictView(base, null, 0, pb)); return; }
        var t = tiers[i++];
        runOne(t, t + '단 물약', function (p) {
          if (!alive()) { return; }
          if (p && potionWorks(p, base)) { done(verdictView(base, p, t, pb)); return; }
          next();
        });
      }
      next();
    });
  }
  var verdictCache = {};
  function verdictCachePut(key, v) {
    if (!key || !v) { return; }
    verdictCache[key] = v;
    var ks = Object.keys(verdictCache);
    if (ks.length > 24) { for (var i = 0; i < ks.length - 12; i++) { delete verdictCache[ks[i]]; } }
  }
  function verdictKeyOf(S) {
    if (!S) { return ''; }
    var keep = ui.sig;
    var s = buildSim(stateWithPotion(S, 'off'));
    ui.sig = keep;
    return (s ? s.sig : '') + '|pb:' + potionBelowOf(S);
  }
  function verdictSync(S) {
    var key = verdictKeyOf(S);
    if (verdictCache[key]) { return verdictCache[key]; }
    var got = null;
    verdictRun(S, false, null, function (v) { got = v; });
    if (got) { verdictCachePut(key, got); }
    return got;
  }
  var vJob = null, vJobToken = 0;
  function startVerdictJob(S, key, onProgress, onDone) {
    if (vJob && vJob.key === key) {
      if (onProgress) { vJob.onProgress = onProgress; }
      if (onDone) { vJob.onDone = onDone; }
      return;
    }
    var job = { key: key, token: ++vJobToken, onProgress: onProgress || null, onDone: onDone || null };
    vJob = job;
    vProg = { key: key, phase: '기본', pct: 0 };
    verdictRun(S, true, function (phase, pct) {
      if (job.token !== vJobToken) { return; }
      vProg = { key: key, phase: phase, pct: pct };
      if (job.onProgress) { job.onProgress({ phase: phase, pct: pct }); }
      if (!skipJob && host) { setH2dProg('⏳ ' + phase + ' 계산 중… ' + pct + '%'); }
    }, function (v) {
      if (job.token !== vJobToken) { return; }
      vJob = null;
      if (!skipJob && host) { setH2dProg(''); }
      if (v) { verdictCachePut(key, v); }
      try { if (job.onDone) { job.onDone(v); } } catch (eA) {}
      try { if (host) { renderAll2d(); } } catch (eB) {}
      try { if (global.YM_DOSUL_UI && global.YM_DOSUL_UI.refreshHunt2d) { global.YM_DOSUL_UI.refreshHunt2d(); } } catch (eC) {}
    }, job.token);
  }
  /* 1D 페이지(huntSummaryNow)가 부르는 입구: 캐시 → 짧은 판정은 즉시 → 긴 판정은 조각내기(진행률 콜백) */
  function summaryFor(S, opts) {
    if (!S) { return null; }
    var key = verdictKeyOf(S);
    if (verdictCache[key]) { return verdictCache[key]; }
    var dur = Number((S.hunt || {}).duration) || 0;
    if (dur <= 1200) {
      var v = verdictSync(S);
      return v;
    }
    startVerdictJob(S, key, opts && opts.onProgress, opts && opts.onDone);
    return null;
  }
  function verdictNow() {
    if (!ui.verdictKey) { return null; }
    if (verdictCache[ui.verdictKey]) { return verdictCache[ui.verdictKey]; }
    var S = getState();
    if (!S) { return null; }
    var dur = Number((S.hunt || {}).duration) || 0;
    if (dur > 1200) {
      if (!(vJob && vJob.key === ui.verdictKey)) { summaryFor(S, null); }
      return null;
    }
    return verdictSync(S);
  }

  function resetSim() {
    cancelSkipJob();
    ui.acc = 0; ui.running = false; ui.resultAt = -99; ui.resultDone = false;
    vfxClear();
    sim = makeSim();
    if (sim) { sim.running = false; }
    /* v883 — 판정 시간 표시를 실제 시뮬레이션 duration 과 맞춥니다 (저장된 1D 설정이 우선 · 새 기본 8시간) */
    if (sim && sim.set && [60, 180, 300, 600, 1200, 3600, 28800].indexOf(Number(sim.set.duration)) >= 0) { ui.duration = Number(sim.set.duration); }
    /* v883 — 지금 설정의 버티기 판정 캐시 키 (기본 = 물약 없음 + 자동 복용 %) — renderHud 가 프레임마다 다시 만들지 않게 여기서 한 번만 */
    ui.verdictKey = verdictKeyOf(getState());
    /* v868 — 자사 범위(5~30m)가 바뀌면 화면 가로 viewM()·1m 픽셀 배율 M 도 새로 계산 */
    resizeCanvas();
    resetCdTrack();
    renderStatic(); renderSrc(); renderAll2d();
    renderCdBar();
    verdictNow();   /* 짧은 판정은 즉시 캐시 · 긴 판정(1시간·8시간)은 조각내어 배경 계산 시작 */
  }

  var resizeTimer = null;
  function onResize() {
    if (resizeTimer) { clearTimeout(resizeTimer); }
    resizeTimer = setTimeout(function () { resizeTimer = null; resizeCanvas(); draw(); }, 80);
  }

  function mount() {
    host = document.getElementById('ds-hunt2d');
    if (!host) { return; }
    if (!built || !cv || !document.body.contains(cv)) {
      if (!built) { loadUi(); }
      buildDom(); built = true;
      if (!ui.raf) { ui.raf = global.requestAnimationFrame(loop); }
    }
    resizeCanvas();
    imgPreload();
    /* v984 — html.ui2 에서 「시트 B안」을 골라 둔 경우에만 시트 B안 에셋을 불러옵니다(일반 화면은 요청 0) */
    SDH.on = sdhUi2() && ui.charmode === 'sd';
    if (SDH.on) { sdhLoad(); }
    resetSim();
    if (!global.__h2dResizeBound) {
      global.__h2dResizeBound = true;
      global.addEventListener('resize', onResize);
      global.addEventListener('orientationchange', onResize);
    }
  }

  /* 자사계산기 값이 바뀌면(입력·덱 변경) 호출 — 설정이 달라졌을 때만 처음부터 다시 */
  function sync() {
    if (!host) { host = document.getElementById('ds-hunt2d'); }
    if (!host) { return; }
    if (!sim || !built) { mount(); return; }
    var S = getState(); if (!S) { return; }
    rememberStage(S);
    var set = readSettings(S);
    var tmp = buildEntries(S, set);
    var sig = settingsSig(set, tmp);
    if (sig !== ui.sig) { resetSim(); }
    else { resizeCanvas(); renderStatic(); }
  }

  global.YM_HUNT2D = { mount: mount, sync: sync, reset: resetSim, state: function () { return sim; }, skip: skipSim, skipUi: skipSimUi, simulateSummary: simulateSummary,
    summaryFor: summaryFor, verdictNow: verdictNow, fmtDeath: fmtDeath,
    /* v870 — 검증용: 캔버스 오른쪽 위 활성 버프 칩(라벨·아이콘·남은 초)과 그려진 칸 위치 */
    buffHud: function () { return { active: sim ? activeBuffs().map(function (b) { return { key: b.key, label: b.label, icon: b.icon, rem: Math.round((b.until - sim.t) * 100) / 100 }; }) : [], boxes: buffHudBoxes.slice() }; },
    /* v868 — 검증용: 화면 가로(m)·1m 픽셀 배율·자사 범위 */
    viewInfo: function () { return { viewM: viewM(), M: Math.round(M * 1000) / 1000, cssW: cssW, cssH: cssH, autoRangeM: (sim && sim.set) ? sim.set.autoRangeM : AUTO_RANGE_DEFAULT, home: { x: HOME_X, y: HOME_Y }, backM: HOME_BACK_M }; },
    debugFx: function () { return { vfx: vfx.length, parts: FX_PARTS.length, bursts: FX_BURSTS.length, kinds: vfx.slice(-6).map(function (f) { return f.k; }), items: vfx.slice(-10).map(function (f) { return { k: f.k, x: Math.round(f.x * 100) / 100, y: Math.round(f.y * 100) / 100, follow: !!f.follow, dur: f.dur, r: f.r != null ? f.r : null, m: f.m || 0, id: f.id || 0 }; }) }; },
    /* v870 — 검증용: 지금 vfx 에 들어 있는 메테오 예고/폭발의 판정 반경(m)과 그려지는 픽셀 반경(M 배율) */
    meteorFx: function () { return vfx.filter(function (f) { return f.k === 'meteorWarn' || f.k === 'meteorFall' || f.k === 'scorch' || (f.k === 'explosion' && f.sub === 'meteor'); }).map(function (f) { return { k: f.k, r: f.r, m: f.m ? 1 : 0, px: f.m ? f.r * M : (f.r || 0) * MFX, curM: Math.round(M * 100) / 100, curMFX: Math.round(MFX * 100) / 100 }; }); },
    /* v871 — 검증용: 광역기·장판 FX(m:1) 의 판정 반경 r(m)·그려지는 픽셀 반경(px = r×M) 과 살아 있는 장판 목록 */
    zoneFx: function () {
      var keys = { wardPulse: 1, circleGlow: 1, explosion: 1, barrier: 1, blades: 1, roar: 1, pillar: 1, fire: 1, spears: 1, collapse: 1, spiral: 1, lantern: 1, suction: 1, harmony: 1, spinRing: 1, eclipse: 1, iai: 1, waveRect: 1, groundRing: 1, shockLines: 1, bigBang: 1, flurry: 1, scorch: 1 };
      var out = [];
      for (var i = 0; i < vfx.length; i++) {
        var f = vfx[i]; if (!keys[f.k] || !f.m) { continue; }
        var rr = (f.k === 'waveRect' || f.k === 'iai') ? (f.w || 0) : (f.r || 0);
        out.push({ k: f.k, id: f.id || 0, r: Math.round((f.r || 0) * 1000) / 1000, w: Math.round((f.w || 0) * 1000) / 1000, m: 1, px: Math.round(rr * M * 100) / 100, pxMfx: Math.round(rr * MFX * 100) / 100 });
      }
      var zs = sim ? sim.zones.map(function (z) { var rr = z.shape === 'c' ? z.r : z.l; return { id: z.e.id, shape: z.shape, r: z.r, w: z.w, l: z.l, m: 1, px: Math.round(rr * M * 100) / 100, pxMfx: Math.round(rr * MFX * 100) / 100 }; }) : [];
      var un = [];
      for (var j = 0; j < vfx.length; j++) { var g = vfx[j]; if (keys[g.k] && !g.m && g.r) { un.push({ k: g.k, r: g.r, px: Math.round(g.r * MFX * 100) / 100 }); } }
      return { M: Math.round(M * 1000) / 1000, MFX: Math.round(MFX * 1000) / 1000, fx: out, zones: zs, decorativeFx: un };
    },
    tickLog: function () { return sim ? (sim.tickLog || []).slice() : []; },
    /* v874 — 검증용 피해 기록(최근 400건): 시각·몹·도술·피해·치명·그 시점 취약 배수 */
    dmgLog: function () { return sim ? (sim.dmgLog || []).slice() : []; },
    /* v872 — 검증용: 몹 시각 넉백 오프셋(kx·ky)과 피격 반짝임 시각(hitT) — 넉백 제거 후 kx·ky 는 항상 0 */
    mobVis: function () {
      var out = [];
      for (var k in visMob) { if (Object.prototype.hasOwnProperty.call(visMob, k)) { var v = visMob[k]; out.push({ id: Number(k), kx: v.kx || 0, ky: v.ky || 0, hitT: v.hitT, alive: !!v.alive }); } }
      return { now: visNow(), mobs: out };
    },
    /* v984 — 검증용: 시트 B안 캐릭터 상태(토글·에셋·지금 그린 상태·누적 통계). 인자를 주면 force 상태를 지정/해제(없으면 null) */
    _sdh: function (force) {
      if (arguments.length) { SDH.force = force || null; if (!force) { SDH.cur = null; SDH.prev = null; } }
      var wNow = visNow();
      return { ui2: sdhUi2(), on: !!SDH.on, loading: !!SDH.loading, ready: !!SDH.ready, fail: !!SDH.fail,
        imgs: Object.keys(SDH.imgs).length, frameSets: Object.keys(SDH.frames).length, skillCount: Object.keys(SDH_SKILL).length,
        cur: SDH.last, log: SDH.log, forced: SDH.force ? SDH.force : null, fade: SDH_FADE, hitDur: SDH_HIT_DUR,
        acts: Object.keys(SDH_ACT), charmode: ui.charmode,
        /* 검증용 진단 — 지금 시뮬 상태 */
        dbg: { t: sim ? Math.round(sim.t * 100) / 100 : -1, hp: sim ? Math.round(sim.player.hp) : -1, moving: !!(sim && sim.moving),
          hurtAgo: Math.round((wNow - visP.hurtT) * 100) / 100, basicAgo: Math.round((wNow - visP.basicT) * 100) / 100, dirX: Math.round((visP.sdDirX == null ? 0 : visP.sdDirX) * 100) / 100, dirY: Math.round((visP.sdDirY == null ? 0 : visP.sdDirY) * 100) / 100,
          cast: visP.cast ? { id: visP.cast.id, age: Math.round((wNow - visP.cast.t0) * 100) / 100, animDur: Math.round(visP.cast.animDur * 100) / 100 } : null,
          dmgTaken: sim && sim.stats ? Math.round(sim.stats.dmgTaken) : 0, mobHits: sim && sim.stats ? (sim.stats.mobHits || 0) : 0 } };
    },
    _sdhResetLog: function () { SDH.log = { kinds: {}, acts: {}, back: 0, flip: 0 }; return true; } };

  /* 열 때 한 번 붙여 둡니다 (계산기 탭이 열리면 dosul-ui 가 YM_HUNT2D.mount() 를 부릅니다) */
})(window);

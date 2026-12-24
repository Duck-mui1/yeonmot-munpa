/* 연못 — 🧘 내면의 길 시뮬레이션 — v914
 *
 *  · 12/23 패치 FBData(fbdatapcintrospection·step·attr·addattr·config·stringintrospection)를 그대로 옮긴 시뮬레이터입니다.
 *    데이터: js/inner-path-data.js (work_patch1223/build_innerpath_data.py 가 원본 JSON에서 자동 생성 · 98/98 그룹 가중치 합 1,000,000 검산 PASS)
 *  · v919 (2026-12-24): 문파원 공개 — 로그인한 문파원이면 누구나 들어갑니다. 체험판(?trial=1 · 체험 모드)과 로그인 전에는 카드도, 화면도 열리지 않습니다.
 *  · v911 (2026-12-24): 「↺ 초기화」 버튼을 없앴습니다(진행은 계정에 계속 쌓입니다).
 *    · 문파원 각자의 진행을 Supabase(private.inner_path_states)에 저장·불러오기 — RPC inner_path_state_get / inner_path_state_set.
 *      SQL(supabase/mig-innerpath-01.sql)이 아직 적용되지 않았거나 로그인이 없으면 이 기기(localStorage)에만 저장하고 배지를 보여 줍니다.
 *    · 🏆 랭킹 시트 — 전투력(CP) 순위. 전투력 = 현재 적용 중인 능력치(적용 효과 + 전설 완성 추가 효과) × 게임 원문 전투력 표 가중치(CP_WEIGHTS).
 *      반올림 규칙은 미확인 추정. 상세보기에서 전설·희귀·일반 개수 / 사용 재화·개방·변경 횟수 / 스탯 합계를 펼쳐 봅니다.
 *    · 보유 재화(balances)는 DB 응답의 balances 를 그대로 「N개 구매」 숫자에 연결합니다(DB 미적용이면 0개).
 *  · v914 (2026-12-24): 🪙 포인트로 재화 구매 — 「보유」 버튼을 누르면 수량(1~99) 시트가 열리고
 *      inner_path_buy_currency(p_token, p_currency, p_qty) 를 실제로 부릅니다. 확정 가격: 요혼석 1P · 천요석 10P · 금강 요혼석 10P.
 *      성공하면 서버가 준 balances 로 「보유」·balance 로 포인트 잔액(상단 칩 · [data-points])을 갱신하고, 실패하면 서버 메시지를 그대로 보여 줍니다.
 *      출석체크(오늘의 물결) 하루 첫 출석에는 서버가 요혼석 250개 · 천요석 25개를 자동 지급합니다(프론트 추가 호출 없음).
 *  · v935 (2026-12-24): 「옵션 변경」을 누를 때 잠그지 않은 전설 옵션이 1줄 이상 있으면 재화를 쓰기 전에 앱 안 확인 팝업을 띄웁니다.
 *      (전설 옵션이 모두 잠겨 있거나 전설이 없으면 팝업 없이 바로 변경 · 취소·바깥 클릭·Escape·뒤로가기는 팝업만 닫음)
 *  · 원본 표 구조 그대로:
 *      종류 10개(장 8 + 길 2) × 21단계 = 석상 210개 · 슬롯 3 또는 5개
 *      1·11단계 = 풀 20xx (전설 100% 고정 1종, 옵션 변경 불가) / 2~20단계 = 풀 10xx / 21단계 = 풀 11xx (앞 20개 석상 전설 완성 시 개방)
 *      확률 = 가중치 / 1,000,000 × 100 (각 (풀,슬롯) 합 1,000,000)
 *      비용: 단계별 재화1(요혼석 110000000 · 수양·통찰·연마 11단계~ 금강 요혼석 110000040) / 재화2(천요석 110000010) 원시값 f10·f13(기본) · f11·f14(잠금 1·2·3·4줄 = 2·4·8·16배)
 *      잠금: 마지막 남은 한 줄은 잠글 수 없음. 잠글수록 비용 2배·4배·8배·16배
 *      추가 효과(add_attr): 모든 슬롯을 전설로 맞춘 석상의 단계별 add_attr 를 누적 합산
 *    미확인(추정 금지): step f5(701·1001)·f6(1·11단계) → 화면에는 쓰지 않음. 해금 조건은 표시 전용 안내
 */
(function () {
  'use strict';

  var D = window.YM_INNERPATH_DATA;
  var STORE_KEY = 'ym.innerpath.v1';
  var AUTO_CAP = 2000;
  /* 「전설까지 자동」 잠금 (2026-12-24 준형 님 요청). 추후 해제할 때 이 값만 false 로 바꿉니다. */
  var AUTO_LOCKED = true;
  var SLOT_PER_PAGE = 5;
  /* v931 — 장 순서(준형님 12/24: 초석의 길을 집중의 장 뒤로). 장이 나오는 모든 곳이 이 한 곳을 씁니다. */
  var INTRO_ORDER = ['101', '201', '301', '401', '701', '501', '601', '801', '901', '1001'];

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var el = {};
  var S = null;
  var bound = false;
  var sheetBuilt = false;
  var reveal = null;      /* 최초 개방 연출 {n, kind} */
  var slotFlash = null;   /* 옵션 변경 피드백 {key, flip[], legend[]} */
  var slideDir = null;    /* 페이지 전환 방향 'up'|'down' */
  var animOpen = false;   /* 개방 연출 재생 중 */
  var autoRunning = false;
  var autoStop = false;
  var autoTimer = null;
  var flashMsg = '';

  /* v911 — 전투력(CP) 가중치. 출처: 12/23 패치 FBData fbdataattributecombatpoint.csv (clean_after)
     f3 = 고정 수치형 가중치. 내면의 길 옵션은 모두 고정 수치(+57 등)라 f3 만 사용합니다(f4 는 %형 — 내면의 길에 % 옵션 없음).
     · 내면의 길 능력치 14종 중 12종은 같은 이름으로 표에 있습니다.
     · PvPAttack · PvPDefence 는 표에 같은 이름이 없습니다(표에는 PvPAttackUp 1.5 · PvPDefenceUp 0.606 이라는 다른 키만 있음).
       다른 키이므로 임의 매핑하지 않고 0(미확인)으로 둡니다. */
  var CP_WEIGHTS = {
    Attack: 3,
    PvPAttack: 0,
    Defence: 1.113,
    PvPDefence: 0,
    MaxHp: 0.459,
    AutoRecoveryHp: 1.47,
    Hit: 3.764,
    Dodge: 1.296,
    SkillBlock: 2.772,
    CriticalUp: 5.646,
    CriticalDown: 6.951,
    PvPHit: 2.085,
    PvPDodge: 0.063,
    PvPSkillBlock: 2.022
  };
  var CP_UNKNOWN_KEYS = ['PvPAttack', 'PvPDefence'];   /* 원문 표에 같은 이름 없음 → 0 처리(미확인) */
  var CP_ROUND = Math.round;                           /* 합산 후 반올림 — 반올림 규칙은 미확인 추정 */
  /* 재화 포인트 가격 (준형 님 확정 12/24): 요혼석 1개 = 1P · 천요석 1개 = 10P · 금강 요혼석 1개 = 10P.
     v914 — 「보유」 버튼(data-ipath-buy)이 이 가격으로 inner_path_buy_currency 를 부릅니다. */
  var CURRENCY_PRICE_P = { '110000000': 1, '110000010': 10, '110000040': 10 };
  /* v925 — 한 번에 살 수 있는 양(준형님 12/24): 요혼석 1,000개 · 천요석 100개 · 금강 요혼석 100개 */
  var CURRENCY_BUY_MAX = { '110000000': 1000, '110000010': 100, '110000040': 100 };
  function buyLimitOf(id) { return CURRENCY_BUY_MAX[id] || 100; }
  var BALANCE_IDS = ['110000000', '110000010', '110000040'];
  var RANK_LIMIT = 100;

  /* v911 — 계정 저장 · 랭킹 상태 */
  var balances = { '110000000': 0, '110000010': 0, '110000040': 0 };
  var dbStatus = 'idle';       /* idle | checking | db | pending | local | error */
  var dbMsg = '';
  var dbPulling = false;
  var dbSaving = false;
  var dbDirty = false;
  var dbSaveTimer = null;
  var dbSavePromise = null;
  var rankRows = null;         /* DB 랭킹 행 — 없으면 null (가짜 데이터 금지) */
  var rankMe = null;
  var rankLoading = false;
  var rankError = '';
  var rankDetail = null;       /* 상세보기 펼친 행 key */
  var rankOpen = false;

  /* v914 — 🪙 재화 구매 시트 · 포인트 잔액 */
  var pointsBal = null;        /* 마지막으로 서버에서 받은 내 포인트 잔액 (null = 아직 모름 — 숫자를 지어내지 않음) */
  var buySheetOpen = false;
  var buyId = null;
  var buyQty = 1;
  var buyBusy = false;
  var buyError = '';

  /* v935 — ⚠️ 옵션 변경 확인 팝업 (잠그지 않은 전설 옵션이 있을 때만) */
  var rerollConfirm = null;    /* { introId, n, slots: [{idx, slot}] } — null 이면 팝업 닫힘 */

  /* v915 — 🧾 재화 획득 로그 시트 (요혼석·천요석·금강 요혼석만 · 포인트 내역과 분리) */
  var LOG_PAGE = 10;
  var logOpen = false;
  var logRows = null;        /* null = 아직 못 받음 */
  var logTotal = 0;
  var logNotice = '';        /* 서버가 내려 주는 안내 한 줄 — 화면에 하드코딩하지 않음 */
  var logBusy = false;
  var logError = '';

  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtNum(n) {
    return String(Math.floor(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function fmtVal(v) {
    var n = Number(v);
    if (!isFinite(n)) { return String(v); }
    if (Math.floor(n) === n) { return fmtNum(n); }
    return String(Math.round(n * 100) / 100);
  }
  /* 확률% — 가중치 / 1,000,000 × 100. 소수 넷째 자리까지 그대로 표기 */
  function pctOf(weight) { return (Number(weight) / 1000000 * 100); }
  function fmtPct(p) { return Number(p).toFixed(4); }

  function introById(id) {
    for (var i = 0; i < D.intros.length; i++) { if (D.intros[i].id === id) { return D.intros[i]; } }
    return null;
  }
  function introsOrdered() {
    var out = [];
    INTRO_ORDER.forEach(function (id) { var it = introById(id); if (it) { out.push(it); } });
    D.intros.forEach(function (it) { if (INTRO_ORDER.indexOf(it.id) < 0) { out.push(it); } });
    return out;
  }
  function stepOf(intro, n) { return intro.steps[n - 1]; }
  function stepKey(intro, n) { return intro.id + ':' + n; }
  function poolSlots(step) { return D.pools[step.pool]; }
  function isFixedPool(step) { return String(step.pool).indexOf('20') === 0; }
  function gradeName(g) { return D.gradeKo[D.grades[g]] || String(g); }
  function gradeKey(g) { return (D.grades[g] || '').toLowerCase(); }
  function attrKo(idx) { return (D.attrs[idx] && D.attrs[idx][1]) || ('#' + idx); }
  /* 이름이 비어 있던 재화(110000040)는 원본 표 확인 결과 「금강 요혼석」입니다 */
  function itemName(id) {
    var it = D.items[id];
    if (it && it.name) { return it.name; }
    if (String(id) === '110000040') { return '금강 요혼석'; }
    return '';
  }
  function itemLabel(id) { return itemName(id) || '미지의 재화'; }
  function itemIcon(id) { var it = D.items[id]; return (it && it.icon) ? it.icon : ''; }
  function currIcon(id, cls, size) {
    var ic = itemIcon(id);
    if (!ic) { return ''; }
    return '<img class="' + cls + '" src="' + esc(ic) + '" alt="" width="' + (size || 14) + '" height="' + (size || 14) + '" loading="lazy" decoding="async" onerror="this.style.visibility=\'hidden\'">';
  }
  function currLabel(id) {
    var nm = itemName(id);
    if (!nm) { return '<span class="ipath__unknown">' + esc(itemLabel(id)) + '</span>'; }
    return esc(nm);
  }

  /* ============================================================
     해금 조건 안내 (v903) — 표시용
     · 초석의 길(701) = 앞 네 장(기개·성장·대좌·집중) 전설 석상 수: 1~20단계 단계×4개, 21단계 앞 네 장 기본 20개씩 모두 전설
     · 연마의 길(1001) = 앞 네 장(회심·무예·수양·통찰) 전설 석상 수: 같은 규칙
     · 그 외 8개 장 = 1~20단계 영기 수련 완료, 21단계 그 장 기본 20개 전부 전설
     ============================================================ */
  var GROUP4 = { '701': ['101', '201', '301', '401'], '1001': ['501', '601', '801', '901'] };
  var GROUP4_NAMES = { '701': '기개·성장·대좌·집중의 장', '1001': '회심·무예·수양·통찰의 장' };
  function basicLegendCount(introId) {
    var it = introById(introId), c = 0;
    if (!it) { return 0; }
    for (var n = 1; n <= 20; n++) { if (S && allLegendary(S.st[stepKey(it, n)])) { c += 1; } }
    return c;
  }
  /* v920 — 해금 조건을 게임 클라이언트 표 값으로 (준형님 13:39 · 부모 확인)
     · 표 문구는 하나뿐: 「이전 4개 장의 전설 석상 20개 보유 시 해금」 — 값 20
       근거: fbdatastringintrospection 행 221·289 · fbdatapcintrospection f6
     · 전설 석상 = 한 석상의 3줄이 모두 전설이면 1개
     · 단계별 숫자(단계 × 4)는 표에 없어 쓰지 않습니다.
     · 어느 네 장을 세는지는 초석의 길(701)·연마의 길(1001)만 확인됨 → 그 두 곳만 현재 개수 표시, 나머지는 미확인 */
  var UNLOCK_NEED = 20;
  function legendCountOf(ids) {
    var c = 0;
    ids.forEach(function (id) { c += basicLegendCount(id); });
    return c;
  }
  /* v920 — 장7(초석의 길)·장10(연마의 길) 행은 앞 장 값이 그대로 복사된 자리표시로 보임(연구 id도 장1·장5와 겹침)
     → 값이 확정될 때까지 비용을 화면에 숫자로 쓰지 않고 「확인 중」으로 둡니다. */
  var COST_PENDING = { '701': 1, '1001': 1 };
  function costPending(intro) { return !!(intro && COST_PENDING[String(intro.id)]); }

  /* v931 — 해금 조건은 초석의 길(701)에만 붙습니다(준형님 12/24).
     · 초석의 길 석상 1~5 = 이전 4개 장(기개·성장·대좌·집중)에서 모은 전설 석상 4 · 8 · 12 · 16 · 20개
     · 6단계 이후는 확인된 문구가 없어 조건을 표시하지 않습니다
     · 회심의 장부터 뒤 장들의 조건은 준형님 확인 중이라, 지금 붙어 있는 연마의 길(1001) 안내만 그대로 둡니다. */
  /* 해금 조건 = 석상 번호 × 4 (1단계 4 … 20단계 80). 원본 표에 21단계 조건 칸이 없어 21단계는 조건 줄을 두지 않고,
     다른 장과 같이 「자기 장 앞 20개 석상이 모두 전설일 때 열림」 잠금 안내만 씁니다. */
  function unlockNeedOf(n) { return (n >= 1 && n <= 20) ? n * 4 : 0; }
  function unlockInfo(intro, step) {
    var id = String(intro.id);
    if (id === '701') {
      var n = (step && step.n) ? step.n : 1;
      var need = unlockNeedOf(n);
      if (!need) { return null; }
      return {
        txt: '이전 4개 장(' + GROUP4_NAMES['701'] + ')의 전설 석상 ' + need + '개 보유 시 해금',
        cur: legendCountOf(GROUP4['701']), need: need
      };
    }
    if (id === '1001') {
      var m = (step && step.n) ? step.n : 1;
      var need2 = unlockNeedOf(m);
      if (!need2) { return null; }
      return {
        txt: '이전 4개 장(' + GROUP4_NAMES['1001'] + ')의 전설 석상 ' + need2 + '개 보유 시 해금',
        cur: legendCountOf(GROUP4['1001']), need: need2
      };
    }
    return null;
  }

  /* ============================================================
     접근 제어 — v919 부터 로그인한 문파원 모두. 체험판·로그인 전은 무조건 차단.
     app.js 가 window.YM_INNERPATH_ALLOWED = isInnerPathAllowed 를 꽂아 줍니다.
     (가호 뽑기의 YM_GACHA_ADMIN_CHECK 는 운영진 전용 그대로입니다.)
     ============================================================ */
  function trialBlocked() {
    var b = document.body;
    if (!b) { return true; }
    if (b.classList.contains('is-trial') || b.classList.contains('is-trial-link')) { return true; }
    if (window.__ymTrialLink === true) { return true; }
    return false;
  }
  function isAllowed() {
    if (trialBlocked()) { return false; }
    try {
      if (typeof window.YM_INNERPATH_ALLOWED === 'function') { return window.YM_INNERPATH_ALLOWED() === true; }
      return typeof window.YM_GACHA_ADMIN_CHECK === 'function' && window.YM_GACHA_ADMIN_CHECK() === true;
    } catch (e) { return false; }
  }

  /* ============================================================
     상태 · 저장
     ============================================================ */
  function freshState() {
    return {
      v: 1,
      cur: 'c1',
      sel: '101',
      page: 0,
      selStep: 0,
      effTab: 'applied',
      skipAnim: false,
      st: {},
      stat: { used: {}, rerolls: 0, opens: 0 }
    };
  }
  function normalizeState(o) {
    var st = freshState();
    if (!o || typeof o !== 'object') { return st; }
      if (o.cur === 'c1' || o.cur === 'c2') { st.cur = o.cur; }
      if (o.sel && introById(String(o.sel))) { st.sel = String(o.sel); }
      st.page = Math.max(0, Math.min(4, Math.floor(Number(o.page) || 0)));
      var ss = Math.floor(Number(o.selStep) || 0);
      st.selStep = (ss >= 1 && ss <= 21) ? ss : 0;
      if (o.effTab === 'extra') { st.effTab = 'extra'; }
      st.skipAnim = o.skipAnim === true;
      if (o.stat && typeof o.stat === 'object') {
        st.stat.rerolls = Math.max(0, Math.floor(Number(o.stat.rerolls) || 0));
        st.stat.opens = Math.max(0, Math.floor(Number(o.stat.opens) || 0));
        if (o.stat.used && typeof o.stat.used === 'object') {
          Object.keys(o.stat.used).forEach(function (k) {
            var v = Math.floor(Number(o.stat.used[k]) || 0);
            if (v > 0) { st.stat.used[k] = v; }
          });
        }
      }
      if (o.st && typeof o.st === 'object') {
        Object.keys(o.st).forEach(function (k) {
          var parts = k.split(':');
          var intro = introById(parts[0]);
          var n = Math.floor(Number(parts[1]));
          if (!intro || !(n >= 1 && n <= 21)) { return; }
          var step = stepOf(intro, n);
          var src = o.st[k];
          if (!src || !Array.isArray(src.s) || src.s.length !== step.slots) { return; }
          var slots = [], locks = [];
          for (var i = 0; i < step.slots; i++) {
            var s = src.s[i];
            if (!Array.isArray(s) || s.length < 3) { return; }
            var g = Math.floor(Number(s[0])), a = Math.floor(Number(s[1])), v = Math.floor(Number(s[2]));
            if (!(g >= 0 && g <= 2) || !(a >= 0 && a < D.attrs.length) || !isFinite(v)) { return; }
            slots.push([g, a, v]);
            locks.push(Array.isArray(src.l) && Number(src.l[i]) === 1 ? 1 : 0);
          }
          var lc = locks.reduce(function (x, y) { return x + y; }, 0);
          if (lc >= step.slots) { locks = locks.map(function () { return 0; }); }
          st.st[k] = { s: slots, l: locks, r: Math.max(0, Math.floor(Number(src.r) || 0)) };
        });
      }
    return st;
  }
  function loadState() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) { return freshState(); }
      return normalizeState(JSON.parse(raw));
    } catch (e) { return freshState(); }
  }
  /* v922 — 이 기기에 저장한 시각. 서버가 「초기화 시각보다 오래된 저장」을 거절하는 데 씁니다. */
  function localSavedAt() {
    try { var v = Number(window.localStorage.getItem(STORE_KEY + '.at')); return isFinite(v) && v > 0 ? v : 0; }
    catch (e) { return 0; }
  }
  function saveLocalOnly() {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(S));
      window.localStorage.setItem(STORE_KEY + '.at', String(Date.now()));
    } catch (e) { /* 저장 불가 */ }
  }
  /* v922 — 서버가 「초기화 이전 저장」이라고 하면 이 기기 진행을 비우고 처음부터 시작합니다. */
  function resetLocalProgress() {
    S = freshState();
    saveLocalOnly();
  }
  function saveState() {
    saveLocalOnly();
    scheduleDbPush();
  }

  /* ============================================================
     v911 — 전투력(CP) · 개수 · 스탯 합계 · 사용 기록
     ============================================================ */
  function attrKeyOf(idx) { return (D.attrs[idx] && D.attrs[idx][0]) || ''; }
  function attrKoByKey(key) {
    for (var i = 0; i < D.attrs.length; i++) { if (D.attrs[i][0] === key) { return D.attrs[i][1] || key; } }
    return key;
  }
  function sumAllEffects() {
    var applied = {}, extra = {};
    introsOrdered().forEach(function (it) {
      for (var n = 1; n <= 21; n++) {
        var rec = S.st[stepKey(it, n)];
        if (!rec) { continue; }
        rec.s.forEach(function (s) { applied[s[1]] = (applied[s[1]] || 0) + Number(s[2]); });
        if (allLegendary(rec)) {
          (stepOf(it, n).add || []).forEach(function (a) { extra[a[0]] = (extra[a[0]] || 0) + Number(a[1]); });
        }
      }
    });
    return { applied: applied, extra: extra };
  }
  function cpRawOf(obj) {
    var raw = 0;
    Object.keys(obj).forEach(function (k) {
      var w = CP_WEIGHTS[attrKeyOf(Number(k))];
      if (w) { raw += (Number(obj[k]) || 0) * w; }
    });
    return raw;
  }
  function computeCp() {
    var sums = sumAllEffects();
    var totals = {};
    Object.keys(sums.applied).forEach(function (k) { totals[k] = (totals[k] || 0) + sums.applied[k]; });
    Object.keys(sums.extra).forEach(function (k) { totals[k] = (totals[k] || 0) + sums.extra[k]; });
    /* v923 — 등급 개수는 칸이 아니라 석상을 셉니다(준형님 13:33: 개방 23회인데 전설 70개로 보임).
       · 석상 하나 = 3칸. 세 칸이 모두 전설이면 그 석상이 전설(게임 화면에서 동상이 전설색으로 변함).
       · 전설이 아닌 석상 중 희귀 칸이 하나라도 있으면 희귀, 없으면 일반.
       · 그래서 전설 + 희귀 + 일반 = 개방한 석상 수. */
    var counts = { normal: 0, rare: 0, legendary: 0 };
    introsOrdered().forEach(function (it) {
      for (var n = 1; n <= 21; n++) {
        var rec = S.st[stepKey(it, n)];
        if (!rec || !rec.s || !rec.s.length) { continue; }
        var mg = minGrade(rec);
        if (mg === 2) { counts.legendary += 1; }
        else if (mg === 1) { counts.rare += 1; }
        else { counts.normal += 1; }
      }
    });
    var rawApplied = cpRawOf(sums.applied), rawExtra = cpRawOf(sums.extra);
    var rawTotal = rawApplied + rawExtra;
    /* DB 저장용 스탯 합계 — 키: 능력치 키(Attack 등) · 값: 적용+추가 합계. 전투력 기여가 큰 순. */
    var summary = {};
    Object.keys(totals).map(Number).filter(function (k) { return totals[k]; })
      .sort(function (a, b) {
        var ca = (totals[a] || 0) * (CP_WEIGHTS[attrKeyOf(a)] || 0);
        var cb = (totals[b] || 0) * (CP_WEIGHTS[attrKeyOf(b)] || 0);
        if (cb !== ca) { return cb - ca; }
        return totals[b] - totals[a];
      })
      .forEach(function (k) { summary[attrKeyOf(k)] = Math.round(totals[k] * 100) / 100; });
    var unknown = [];
    Object.keys(totals).forEach(function (k) {
      if (totals[k] && CP_UNKNOWN_KEYS.indexOf(attrKeyOf(Number(k))) >= 0) { unknown.push(attrKeyOf(Number(k))); }
    });
    var used = {};
    Object.keys(S.stat.used || {}).forEach(function (id) {
      var v = Math.floor(Number(S.stat.used[id]) || 0);
      if (v > 0) { used[id] = v; }
    });
    return {
      total: CP_ROUND(rawTotal), applied: CP_ROUND(rawApplied), extra: CP_ROUND(rawExtra),
      raw: rawTotal, rawApplied: rawApplied, rawExtra: rawExtra,
      normal: counts.normal, rare: counts.rare, legendary: counts.legendary,
      totals: totals, summary: summary, unknown: unknown,
      usedSummary: used,
      openCount: Math.max(0, Math.floor(Number(S.stat.opens) || 0)),
      rerollCount: Math.max(0, Math.floor(Number(S.stat.rerolls) || 0))
    };
  }

  /* ============================================================
     v911 — Supabase 계정 저장 · 랭킹 (RPC 없으면 이 기기에만 저장)
     ============================================================ */
  function isRpcMissing(err) {
    var code = String((err && err.code) || '');
    var msg = String((err && err.message) || '');
    return code === 'PGRST202' || code === '404' || /Could not find the function|schema cache|does not exist/i.test(msg);
  }
  function isNoAuth(err) {
    var code = String((err && err.code) || '');
    return code === '28000' || code === '42501' || /로그인|권한|운영진/.test(String((err && err.message) || ''));
  }
  function hasToken() {
    try { return !!(window.YM_DB && typeof window.YM_DB.token === 'function' && window.YM_DB.token()); } catch (e) { return false; }
  }
  function hasInnerPathDb() {
    return !!(window.YM_DB && typeof window.YM_DB.innerPathStateGet === 'function');
  }
  /* v914 — DB 응답 balances 는 두 모양을 모두 받습니다.
     · inner_path_state_get / state_set → { "110000000": yohon, "110000010": cheonyo, "110000040": geumgang }
     · inner_path_buy_currency → { yohon, cheonyo, geumgang } */
  function applyBalances(b) {
    var nameOf = { yohon: '110000000', cheonyo: '110000010', geumgang: '110000040' };
    BALANCE_IDS.forEach(function (id) {
      var v;
      if (b && b[id] !== undefined && b[id] !== null) { v = b[id]; }
      else if (b) {
        Object.keys(nameOf).forEach(function (k) { if (nameOf[k] === id && b[k] !== undefined && b[k] !== null) { v = b[k]; } });
      }
      balances[id] = Math.max(0, Math.floor(Number(v) || 0));
    });
  }
  /* v914 — 포인트 잔액 표시: 상단 칩(#ipath-pt-chip) · 앱의 [data-points] 자리(홈 포인트 칩·마이홈)까지 같은 값으로 갱신 */
  function setPointsBal(n) {
    var v = Math.floor(Number(n));
    if (!isFinite(v) || v < 0) { return; }
    pointsBal = v;
    var chip = $('#ipath-pt-chip');
    var num = $('#ipath-pt-bal');
    if (num) { num.textContent = fmtNum(v); }
    if (chip) { chip.hidden = false; }
    try {
      var els = document.querySelectorAll('[data-points]');
      for (var i = 0; i < els.length; i++) { els[i].textContent = fmtNum(v) + ' P'; }
    } catch (e) { /* 앱 바깥 화면이 없어도 무시 */ }
  }
  /* 서버에서 내 포인트 잔액만 읽기(읽기 전용 myhome_my_points). 실패하면 조용히 넘어가고 구매 응답의 balance 로 채웁니다. */
  function refreshPoints(rerenderBuy) {
    if (!hasToken()) { return; }
    if (!window.YM_DB || !window.YM_DB.myhome || typeof window.YM_DB.myhome.myPoints !== 'function') { return; }
    window.YM_DB.myhome.myPoints(1, 0).then(function (r) {
      if (r && r.balance !== undefined && r.balance !== null) {
        setPointsBal(r.balance);
        if (rerenderBuy && buySheetOpen && !buyBusy) { renderBuySheet(); }
      }
    }, function () { /* 잔액 조회 실패는 조용히 — 구매 시 서버가 정확한 잔액을 돌려줍니다 */ });
  }
  function dbBadgeText() {
    if (dbStatus === 'checking') { return '☁ DB 확인 중…'; }
    if (dbStatus === 'db') { return '☁ 계정에 저장됨'; }
    if (dbStatus === 'pending') { return 'DB 테이블 적용 대기 중 · 이 기기에만 저장'; }
    if (dbStatus === 'local') { return '이 기기에만 저장'; }
    if (dbStatus === 'error') { return 'DB 연결 안 됨 · 이 기기에만 저장'; }
    return '';
  }
  function renderDbBadge() {
    var b = $('#ipath-db-badge');
    if (!b) { return; }
    var txt = dbBadgeText();
    b.textContent = txt;
    b.hidden = !txt;
    b.setAttribute('data-state', dbStatus);
    b.title = dbMsg || txt;
  }
  function setDbStatus(st, msg) {
    dbStatus = st; dbMsg = msg || '';
    renderDbBadge();
  }
  function dbPull() {
    if (dbPulling || !S) { return; }
    if (!hasToken()) { setDbStatus('local'); return; }
    if (!hasInnerPathDb()) { setDbStatus('pending'); return; }
    dbPulling = true;
    setDbStatus('checking');
    window.YM_DB.innerPathStateGet().then(function (res) {
      dbPulling = false;
      if (!res || res.ok !== true) { setDbStatus('error'); return; }
      applyBalances(res.balances);
      refreshPoints(false);
      /* v923 — 서버가 초기화 시각을 알려 줘도 기기 기록을 스스로 지우지 않습니다.
         (v922에서는 여기서 기기 기록을 비웠는데, 잘못된 초기화 때 문파원 기록이 함께 사라질 수 있었습니다.) */
      if (res.exists && res.state) {
        S = normalizeState(res.state);
        saveLocalOnly();
        setDbStatus('db');
        if (isAllowed() && el.root && !el.root.hidden) { render(); }
      } else {
        setDbStatus('db');
        dbPushNow();
        if (isAllowed() && el.root && !el.root.hidden) { render(); }
      }
    }, function (err) {
      dbPulling = false;
      if (isRpcMissing(err)) { setDbStatus('pending'); }
      else if (isNoAuth(err)) { setDbStatus('local', (err && err.message) || ''); }
      else { setDbStatus('error', (err && err.message) || ''); }
      if (el.root && !el.root.hidden) { render(); }
    });
  }
  function scheduleDbPush() {
    if (dbStatus !== 'db') { return; }
    dbDirty = true;
    if (dbSaveTimer) { clearTimeout(dbSaveTimer); }
    dbSaveTimer = setTimeout(function () { dbSaveTimer = null; dbPushNow(); }, 600);
  }
  function dbPushNow() {
    if (dbStatus !== 'db' || !hasToken() || !S) { return Promise.resolve(); }
    if (dbSaving) { dbDirty = true; return dbSavePromise || Promise.resolve(); }
    dbSaving = true; dbDirty = false;
    var snap = JSON.parse(JSON.stringify(S));
    var cp = computeCp();
    var clientAt = new Date(localSavedAt() || Date.now()).toISOString();
    dbSavePromise = window.YM_DB.innerPathStateSet(snap, cp.total, cp.normal, cp.rare, cp.legendary, cp.summary, cp.usedSummary, cp.openCount, cp.rerollCount, clientAt)
      .then(function (res) {
        dbSaving = false;
        if (res && res.reset === true) {
          /* v923 — 서버가 저장을 받지 않아도 기기 기록은 지우지 않습니다. 알리기만 합니다. */
          setDbStatus('db');
          flashMsg = '지금은 계정에 저장되지 않았어요. 잠시 뒤 다시 시도해 주세요.';
          if (isAllowed() && el.root && !el.root.hidden) { render(); }
          return;
        }
        if (res && res.balances) { applyBalances(res.balances); }
        if (dbDirty) { dbDirty = false; dbPushNow(); }
      }, function (err) {
        dbSaving = false;
        if (isRpcMissing(err)) { setDbStatus('pending'); }
        else if (isNoAuth(err)) { setDbStatus('local', (err && err.message) || ''); }
        else { setDbStatus('error', (err && err.message) || ''); }
        if (el.root && !el.root.hidden) { render(); }
      });
    return dbSavePromise;
  }
  /* 지금 진행을 반드시 한 번 올리고, 그 사이 또 바뀐 게 있으면 다 올라갈 때까지 기다립니다 (랭킹 열기 전용) */
  function dbPushAndWait() {
    var pushed = false;
    function step() {
      if (dbSaveTimer) { clearTimeout(dbSaveTimer); dbSaveTimer = null; }
      if (dbSaving) { return (dbSavePromise || Promise.resolve()).then(step); }
      if (pushed && !dbDirty) { return Promise.resolve(); }
      pushed = true;
      return dbPushNow().then(step);
    }
    dbDirty = true;
    return step();
  }

  /* ============================================================
     규칙 — 비용 · 잠금 · 확률
     ============================================================ */
  function curCost(step, curKey) {
    return curKey === 'c2' ? step.c2 : step.c1;
  }
  function costItemId(step, curKey) { return curCost(step, curKey)[0]; }
  /* 잠금 0줄 = 기본(f10/f13), 1~4줄 = 배열 f11/f14 원시값(2·4·8·16배) */
  function costAmount(step, curKey, lockedCount) {
    var c = curCost(step, curKey);
    var base = c[1], arr = c[2] || [];
    if (lockedCount > 0 && lockedCount <= arr.length) { return Number(arr[lockedCount - 1]); }
    if (lockedCount > 0) { return base * Math.pow(2, lockedCount); }
    return base;
  }
  /* v924 — 재화를 실제로 냅니다(준형님 12/24: 「실제 문파앱 포인트를 써서 하는 식」).
     보유에서 먼저 빼고, 모자라면 진행하지 않습니다. 서버에도 같은 양을 빼도록 알립니다. */
  function pay(step, curKey, amount) {
    var id = costItemId(step, curKey);
    var have = Math.max(0, Math.floor(Number(balances[id]) || 0));
    if (have < amount) {
      flashMsg = currLabel(id) + '이 모자라요. ' + fmtNum(amount - have) + '개 더 필요해요.';
      return false;
    }
    balances[id] = have - amount;
    S.stat.used[id] = (S.stat.used[id] || 0) + amount;
    spendOnServer(id, amount);
    return true;
  }
  function spendOnServer(id, amount) {
    if (!window.YM_DB || !window.YM_DB.innerPathSpendCurrency) { return; }
    window.YM_DB.innerPathSpendCurrency(id, amount).then(function (res) {
      if (res && res.balances) { applyBalances(res.balances); }
      if (isAllowed() && el.root && !el.root.hidden) { render(); }
    }, function (err) {
      flashMsg = (err && err.message) ? String(err.message).replace(/^.*?재화가 모자라요.*$/, '재화가 모자라요.') : '재화가 모자라요.';
      dbPull();
      if (isAllowed() && el.root && !el.root.hidden) { render(); }
    });
  }
  function lockedCountOf(rec) { return rec.l.reduce(function (x, y) { return x + y; }, 0); }
  function isOpened(intro, n) { return !!S.st[stepKey(intro, n)]; }
  function allLegendary(rec) {
    if (!rec) { return false; }
    for (var i = 0; i < rec.s.length; i++) { if (rec.s[i][0] !== 2) { return false; } }
    return true;
  }
  /* v928 — 석상 등급 = 그 석상 칸들 중 가장 낮은 등급(준형님 12/24).
     전설 3칸 → 전설 / 희귀 3칸 → 희귀 / 전설 1 + 희귀 2 → 희귀 / 희귀 1 + 일반 2 → 일반 */
  function minGrade(rec) {
    if (!rec || !rec.s || !rec.s.length) { return -1; }
    var g = rec.s[0][0];
    for (var i = 1; i < rec.s.length; i++) { if (rec.s[i][0] < g) { g = rec.s[i][0]; } }
    return g;
  }
  function pureGrade(rec) {
    if (!rec) { return -1; }
    var g = rec.s[0][0];
    for (var i = 1; i < rec.s.length; i++) { if (rec.s[i][0] !== g) { return -1; } }
    return g;
  }
  function completedCount(intro) {
    var c = 0;
    for (var n = 1; n <= 21; n++) { if (allLegendary(S.st[stepKey(intro, n)])) { c += 1; } }
    return c;
  }
  function prevAllLegendary(intro, n) {
    for (var k = 1; k < n; k++) { if (!allLegendary(S.st[stepKey(intro, k)])) { return false; } }
    return true;
  }
  /* 21단계 개방 조건: 같은 길 앞 20개 석상 모두 전설 완성 */
  function gateReason(intro, step) {
    if (step.n !== 21) { return ''; }
    if (prevAllLegendary(intro, 21)) { return ''; }
    var done = 0;
    for (var k = 1; k <= 20; k++) { if (allLegendary(S.st[stepKey(intro, k)])) { done += 1; } }
    return '21단계는 같은 길 앞 20개 석상 모두 전설 완성 시 개방 (' + done + '/20)';
  }

  function rollSlot(items) {
    var r = Math.random() * 1000000;
    var acc = 0;
    for (var i = 0; i < items.length; i++) {
      acc += items[i][3];
      if (r < acc) { return [items[i][2], items[i][0], Number(items[i][1])]; }
    }
    var last = items[items.length - 1];
    return [last[2], last[0], Number(last[1])];
  }
  function rollAll(step) {
    var ps = poolSlots(step);
    var out = [];
    for (var i = 0; i < step.slots; i++) { out.push(rollSlot(ps[i])); }
    return out;
  }

  /* ============================================================
     동작 — 개방 · 변경 · 잠금 · 자동
     ============================================================ */
  function doOpen(intro, n) {
    var step = stepOf(intro, n);
    var key = stepKey(intro, n);
    if (S.st[key]) { return false; }
    var gr = gateReason(intro, step);
    if (gr) { flashMsg = gr; return false; }
    if (costPending(intro)) { flashMsg = '이 장은 비용을 확인하는 중이라 아직 열 수 없어요.'; return false; }
    var amount = costAmount(step, S.cur, 0);
    if (!pay(step, S.cur, amount)) { return false; }
    var slots = rollAll(step);
    S.st[key] = { s: slots, l: slots.map(function () { return 0; }), r: 0 };
    S.stat.opens += 1;
    saveState();
    return true;
  }
  function doReroll(intro, n) {
    var step = stepOf(intro, n);
    var key = stepKey(intro, n);
    var rec = S.st[key];
    if (!rec) { return false; }
    if (isFixedPool(step)) { flashMsg = '이 석상은 전설 100% 고정 · 옵션 변경 불가예요.'; return false; }
    var lc = lockedCountOf(rec);
    if (costPending(intro)) { flashMsg = '이 장은 비용을 확인하는 중이라 아직 바꿀 수 없어요.'; return false; }
    var amount = costAmount(step, S.cur, lc);
    if (!pay(step, S.cur, amount)) { return false; }
    var ps = poolSlots(step);
    for (var i = 0; i < rec.s.length; i++) {
      if (!rec.l[i]) { rec.s[i] = rollSlot(ps[i]); }
    }
    rec.r += 1;
    S.stat.rerolls += 1;
    saveState();
    return true;
  }
  function toggleLock(intro, n, slotIdx) {
    var step = stepOf(intro, n);
    var rec = S.st[stepKey(intro, n)];
    if (!rec) { return; }
    if (isFixedPool(step)) { flashMsg = '고정 석상은 잠금이 필요 없어요.'; render(); return; }
    if (rec.l[slotIdx] === 1) {
      rec.l[slotIdx] = 0;
      flashMsg = '';
    } else {
      var lc = lockedCountOf(rec);
      if (lc >= step.slots - 1) {
        flashMsg = '마지막 남은 한 줄은 잠글 수 없어요. (잠금 ' + lc + '줄 · 변경 대상 1줄)';
        render();
        return;
      }
      rec.l[slotIdx] = 1;
      flashMsg = '';
    }
    saveState();
    render();
  }

  function sleep(ms) { return new Promise(function (res) { autoTimer = setTimeout(res, ms); }); }

  function startAuto() {
    if (AUTO_LOCKED) { flashMsg = '전설까지 자동은 잠겨 있어요.'; render(); return; }
    if (autoRunning) { autoStop = true; return; }
    var intro = selectedIntro();
    var n = selectedStepNo(intro);
    var step = stepOf(intro, n);
    if (!S.st[stepKey(intro, n)]) {
      if (!doOpen(intro, n)) { render(); return; }
      render();
    }
    if (isFixedPool(step)) { flashMsg = '이미 전설 100% 고정 석상이에요.'; render(); return; }
    if (allLegendary(S.st[stepKey(intro, n)])) { flashMsg = '이미 모든 줄이 전설이에요.'; render(); return; }
    autoRunning = true;
    autoStop = false;
    runAuto(intro, n);
  }
  function runAuto(intro, n) {
    var step = stepOf(intro, n);
    var key = stepKey(intro, n);
    var spins = 0;
    var foundAt = 0;
    function tick() {
      if (autoStop) { finish('중지했어요 · ' + spins + '회 변경'); return; }
      var rec = S.st[key];
      var chunk = 15;
      for (var k = 0; k < chunk && spins < AUTO_CAP; k++) {
        /* 전설 뜬 줄 자동 잠금 (마지막 한 줄은 남겨 둠) */
        var lc = lockedCountOf(rec);
        for (var i = 0; i < rec.s.length; i++) {
          if (!rec.l[i] && rec.s[i][0] === 2 && lc < step.slots - 1) { rec.l[i] = 1; lc += 1; }
        }
        if (allLegendary(rec)) { foundAt = spins; break; }
        doReroll(intro, n);
        spins += 1;
      }
      render();
      if (allLegendary(S.st[key])) {
        finish((foundAt ? foundAt : spins) + '회 변경 만에 전설 완성! (잠금 포함 합계 사용)');
        return;
      }
      if (spins >= AUTO_CAP) { finish('안전 상한 ' + fmtNum(AUTO_CAP) + '회 도달 — 아직 전설 완성 전'); return; }
      autoTimer = setTimeout(tick, 0);
    }
    function finish(msg) {
      autoRunning = false;
      autoStop = false;
      flashMsg = '전설까지 자동: ' + msg;
      saveState();
      render();
    }
    render();
    autoTimer = setTimeout(tick, 0);
  }

  /* ============================================================
     인게임 재현 — 석상 일러스트(SVG · 일반 돌 / 희귀 푸른빛 / 전설 황금 / 미개방 바위)
     ============================================================ */
  var SVG_DEFS =
    '<defs>' +
      '<linearGradient id="ipg-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset=".45" stop-color="#e0a838"/><stop offset="1" stop-color="#9a6412"/></linearGradient>' +
      '<linearGradient id="ipg-goldl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff3c4" stop-opacity=".85"/><stop offset=".5" stop-color="#ffffff" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="ipg-blue" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c3d6ea"/><stop offset=".5" stop-color="#7d99b8"/><stop offset="1" stop-color="#41586f"/></linearGradient>' +
      '<linearGradient id="ipg-stone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9b1a2"/><stop offset=".5" stop-color="#8a8172"/><stop offset="1" stop-color="#574f42"/></linearGradient>' +
      '<linearGradient id="ipg-rock" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a08a68"/><stop offset=".6" stop-color="#7c6748"/><stop offset="1" stop-color="#4c3a22"/></linearGradient>' +
    '</defs>';
  var SVG_STATUE_BODY =
    '<path d="M50 14 L56 30 L44 30 Z"/>' +                       /* 뾰족 투구 꼭대기 */
    '<path d="M32 52 Q32 30 50 30 Q68 30 68 52 Z"/>' +            /* 투구 */
    '<rect x="31" y="50" width="38" height="8" rx="3"/>' +        /* 이마 띠 */
    '<rect x="30" y="56" width="40" height="40" rx="10"/>' +      /* 얼굴 */
    '<rect x="37" y="66" width="9" height="5" rx="2" fill="#221a10" opacity=".75"/>' +
    '<rect x="54" y="66" width="9" height="5" rx="2" fill="#221a10" opacity=".75"/>' +
    '<rect x="43" y="80" width="14" height="4" rx="2" fill="#221a10" opacity=".55"/>' +
    '<path d="M18 108 Q18 92 34 90 L66 90 Q82 92 82 108 L84 150 L16 150 Z"/>' +  /* 어깨·몸 */
    '<rect x="24" y="100" width="12" height="44" rx="5"/>' +       /* 팔 */
    '<rect x="64" y="100" width="12" height="44" rx="5"/>' +
    '<rect x="42" y="94" width="16" height="58" rx="3" fill="#221a10" opacity=".32"/>' +  /* 검 */
    '<rect x="38" y="112" width="24" height="8" rx="3" fill="#221a10" opacity=".32"/>' +  /* 손 */
    '<path d="M10 168 L14 148 L28 142 L72 142 L86 148 L90 168 Z"/>' +                    /* 바위 받침 */
    '<path d="M24 160 L32 150 L40 160 Z M60 158 L68 148 L78 160 Z" fill="#000" opacity=".18"/>';
  function statueSvg(kind) {
    var g = kind === 'legend' ? 'url(#ipg-gold)' : kind === 'rare' ? 'url(#ipg-blue)' : kind === 'mixed' ? 'url(#ipg-blue)' : 'url(#ipg-stone)';
    var hi = kind === 'legend' ? '#fff6cf' : kind === 'rare' ? '#e8f2ff' : '#efe9dc';
    if (kind === 'unopened') {
      return '<svg class="ipath__svg" viewBox="0 0 100 172" aria-hidden="true">' + SVG_DEFS +
        '<path d="M22 168 L30 132 L42 122 L50 128 L58 114 L72 124 L80 140 L82 168 Z" fill="url(#ipg-rock)"/>' +
        '<path d="M30 132 L42 122 L50 128 L44 140 L34 142 Z" fill="' + hi + '" opacity=".28"/>' +
        '<path d="M58 114 L72 124 L80 140 L66 136 L60 126 Z" fill="#000" opacity=".18"/>' +
        '<path d="M16 168 L86 168 L90 176 L12 176 Z" fill="#3a2a18" opacity=".55"/>' +
      '</svg>';
    }
    return '<svg class="ipath__svg" viewBox="0 0 100 172" aria-hidden="true">' + SVG_DEFS +
      '<g fill="' + g + '" stroke="rgba(30,20,8,.35)" stroke-width="1">' + SVG_STATUE_BODY + '</g>' +
      '<path d="M36 44 Q40 34 50 33 L46 50 L34 50 Z" fill="' + hi + '" opacity=".5"/>' +
      (kind === 'legend' ? '<circle cx="50" cy="20" r="3" fill="#fff6cf" opacity=".9"/>' : '') +
    '</svg>';
  }

  /* ============================================================
     렌더 — 인게임 「내면의 길」 구조
     ============================================================ */
  function selectedIntro() { return introById(S.sel) || introsOrdered()[0]; }
  function selectedStepNo(intro) {
    var n = Math.floor(Number(S.selStep) || 0);
    if (!(n >= 1 && n <= 21)) { return 0; }
    return n;
  }

  function renderLeft(intro) {
    if (!el.tabs) { return; }
    var html = '';
    introsOrdered().forEach(function (it) {
      var on = it.id === S.sel;
      var done = 0;
      for (var n = 1; n <= 20; n++) { if (allLegendary(S.st[stepKey(it, n)])) { done += 1; } }
      html += '<button type="button" role="tab" class="ipath__chap' + (on ? ' is-on' : '') + '" data-ipath-tab="' + esc(it.id) + '" aria-selected="' + (on ? 'true' : 'false') + '">' +
        '<i aria-hidden="true">◆</i><span>' + esc(it.name) + '</span><small>' + done + '/20</small></button>';
    });
    el.tabs.innerHTML = html;
    /* v919 — 장 목록은 언제나 첫 번째 장부터 보이게 합니다. 선택한 장으로 스크롤해 목록 위치를 옮기지 않습니다. */
    if (el.tabs.scrollLeft) { el.tabs.scrollLeft = 0; }
    if (el.tabs.scrollTop) { el.tabs.scrollTop = 0; }
  }

  function statueKind(rec) {
    if (!rec) { return 'unopened'; }
    var g = minGrade(rec);
    if (g === 2) { return 'legend'; }
    if (g === 1) { return 'rare'; }
    if (g === 0) { return 'normal'; }
    return 'normal';
  }
  function statueLabel(rec) {
    if (!rec) { return '선택해 개방'; }
    var g = pureGrade(rec);
    if (g === 2) { return ''; }
    return '';
  }

  function renderStage(intro) {
    var pages = Math.ceil(21 / SLOT_PER_PAGE);
    if (el.pagepill) { el.pagepill.textContent = (S.page + 1) + '/' + pages; }
    if (el.pgUp) { el.pgUp.disabled = S.page <= 0; }
    if (el.pgDown) { el.pgDown.disabled = S.page >= pages - 1; }
    if (!el.statues) { return; }
    var from = S.page * SLOT_PER_PAGE + 1;
    var to = Math.min(21, from + SLOT_PER_PAGE - 1);
    var selN = selectedStepNo(intro);
    var html = '';
    for (var n = from; n <= to; n++) {
      var step = stepOf(intro, n);
      var rec = S.st[stepKey(intro, n)];
      var kind = statueKind(rec);
      var on = n === selN;
      var gate = (!rec && gateReason(intro, step)) ? ' is-gated' : '';
      var rev = (reveal && reveal.n === n) ? (' is-reveal is-reveal--' + kind) : '';
      html += '<button type="button" class="ipath__stue ipath__stue--' + kind + (on ? ' is-on' : '') + gate + rev + '" data-ipath-step="' + n + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(intro.name + ' ' + n + '단계 ' + (rec ? (kind === 'legend' ? '전설' : kind === 'rare' ? '희귀' : kind === 'normal' ? '일반' : '혼합') : '미개방')) + '">' +
        '<span class="ipath__stue-no">' + n + '단계' + (isFixedPool(step) ? '<i>고정</i>' : '') + '</span>' +
        '<span class="ipath__stue-art">' + statueSvg(kind) + '</span>' +
        (rec ? '' : '<span class="ipath__stue-label">선택해 개방</span>') +
        (rec && gate ? '<span class="ipath__stue-gate">🔒</span>' : '') +
      '</button>';
    }
    el.statues.innerHTML = html;
    if (slideDir) {
      el.statues.classList.remove('is-slide-up', 'is-slide-down');
      void el.statues.offsetWidth;
      el.statues.classList.add(slideDir === 'up' ? 'is-slide-up' : 'is-slide-down');
      var sd = slideDir; slideDir = null;
      setTimeout(function () { if (el.statues) { el.statues.classList.remove('is-slide-up', 'is-slide-down'); } }, 460);
    }
    if (reveal) {
      var rn = reveal.n;
      setTimeout(function () { if (reveal && reveal.n === rn) { reveal = null; render(); } }, 1350);
    }
  }

  function renderEffects(intro) {
    if (!el.effects) { return; }
    var applied = {}, extra = {};
    for (var n = 1; n <= 21; n++) {
      var rec = S.st[stepKey(intro, n)];
      if (!rec) { continue; }
      rec.s.forEach(function (s) { applied[s[1]] = (applied[s[1]] || 0) + Number(s[2]); });
      if (allLegendary(rec)) {
        (stepOf(intro, n).add || []).forEach(function (a) { extra[a[0]] = (extra[a[0]] || 0) + Number(a[1]); });
      }
    }
    var tab = S.effTab === 'extra' ? 'extra' : 'applied';
    var cp = computeCp();
    var _ra = cpRawOf(applied), _re = cpRawOf(extra);
    var introCp = { applied: CP_ROUND(_ra), extra: CP_ROUND(_re), total: CP_ROUND(_ra + _re) };
    var obj = tab === 'extra' ? extra : applied;
    var keys = Object.keys(obj).map(Number).filter(function (k) { return obj[k]; });
    keys.sort(function (a, b) { return obj[b] - obj[a]; });
    var rows = '';
    if (!keys.length) { rows = '<div class="ipath__effempty">' + (tab === 'extra' ? '전설로 완성한 석상이 없어요' : '개방한 석상이 없어요') + '</div>'; }
    keys.forEach(function (k) { rows += '<div class="ipath__effrow"><span>' + esc(attrKo(k)) + '</span><b>' + (tab === 'extra' ? '+' : '') + fmtVal(obj[k]) + '</b></div>'; });
    var lc = 0;
    for (var k2 = 1; k2 <= 20; k2++) { if (allLegendary(S.st[stepKey(intro, k2)])) { lc += 1; } }
    var cp = computeCp();
    el.effects.innerHTML =
      '<div class="ipath__effhead"><b>현재 적용 중인 능력치</b><span>· ' + esc(intro.name) + '</span></div>' +
      '<div class="ipath__efftabs" role="tablist">' +
        '<button type="button" role="tab" class="' + (tab === 'applied' ? 'is-on' : '') + '" data-ipath-efftab="applied" aria-selected="' + (tab === 'applied' ? 'true' : 'false') + '">적용 효과</button>' +
        '<button type="button" role="tab" class="' + (tab === 'extra' ? 'is-on' : '') + '" data-ipath-efftab="extra" aria-selected="' + (tab === 'extra' ? 'true' : 'false') + '">추가 효과</button>' +
      '</div>' +
      '<div class="ipath__efflist" id="ipath-efflist">' + rows + '</div>' +
      (tab === 'extra' ? '<div class="ipath__effnote">전설 완성 석상 ' + lc + '/20 누적</div>' : '') +
      /* v929 — 위 줄은 지금 고른 장의 전투력, 아래 줄은 전체 전투력. 두 줄 모두 전투력 · 적용 · 추가를 같은 모양으로 적습니다. */
      '<div class="ipath__effcp" id="ipath-cp-intro" title="지금 고른 장의 전투력 · 전체와 같은 계산 기준">' +
        '<span>' + esc(intro.name) + '</span><b>+' + fmtNum(introCp.total) + '</b>' +
        '<small>적용 +' + fmtNum(introCp.applied) + ' · 추가 +' + fmtNum(introCp.extra) + '</small>' +
      '</div>' +
      '<div class="ipath__effcp" id="ipath-cp" title="모든 장을 합친 전투력 · 게임 원문 전투력 표 가중치 기준 · 반올림 규칙은 미확인 추정">' +
        '<span>전체 전투력</span><b>+' + fmtNum(cp.total) + '</b>' +
        '<small>적용 +' + fmtNum(cp.applied) + ' · 추가 +' + fmtNum(cp.extra) + '</small>' +
      '</div>' +
      '<div class="ipath__effcpnote">게임 원문 표 가중치 기준 · 반올림 규칙은 미확인 추정</div>';
  }

  function renderCounters(intro) {
    if (!el.counters) { return; }
    var c = { none: 0, normal: 0, rare: 0, legend: 0 };
    /* v927 — 장마다 석상은 21개입니다(21번째는 5칸).
       v928 — 석상 등급은 그 안 칸 중 가장 낮은 등급입니다. */
    for (var n = 1; n <= 21; n++) {
      var rec = S.st[stepKey(intro, n)];
      if (!rec) { c.none += 1; continue; }
      var g = minGrade(rec);
      if (g === 2) { c.legend += 1; }
      else if (g === 1) { c.rare += 1; }
      else { c.normal += 1; }
    }
    var pct = Math.round(c.legend / 21 * 100);
    el.counters.innerHTML =
      '<div class="ipath__cbar">개방 가능</div>' +
      '<div class="ipath__cgrid">' +
        '<div class="ipath__cbox"><i class="ipath__dot ipath__dot--none"></i><span>미개방</span><b>' + c.none + '</b></div>' +
        '<div class="ipath__cbox"><i class="ipath__dot ipath__dot--normal"></i><span>일반</span><b>' + c.normal + '</b></div>' +
        '<div class="ipath__cbox"><i class="ipath__dot ipath__dot--rare"></i><span>희귀</span><b>' + c.rare + '</b></div>' +
        '<div class="ipath__cbox"><i class="ipath__dot ipath__dot--legend"></i><span>전설</span><b>' + c.legend + '</b></div>' +

      '</div>' +
      '<div class="ipath__crate"><span>달성률</span><b>' + pct + '%</b></div>' +
      '<div class="ipath__cprog" role="img" aria-label="달성률 ' + pct + '%"><i style="width:' + pct + '%"></i></div>' +
      '<div class="ipath__cprogtxt">' + c.legend + '/21</div>';
  }

  function slotRow(intro, n, step, rec, i) {
    var locked = rec && rec.l[i] === 1;
    var fixed = isFixedPool(step);
    if (!rec) {
      return '<div class="ipath__slot is-empty"><span class="ipath__slotno">' + (i + 1) + '</span>' +
        '<span class="ipath__gradebadge g--empty">미개방</span>' +
        '<span class="ipath__slotbody"><b>—</b><small>석상을 개방하면 여기에 옵션이 나와요</small></span></div>';
    }
    var g = rec.s[i][0];
    var lockBtn;
    if (!fixed) {
      lockBtn = '<button type="button" class="ipath__lock' + (locked ? ' is-on' : '') + '" data-ipath-lock="' + i + '" aria-pressed="' + (locked ? 'true' : 'false') + '" aria-label="' + (i + 1) + '번 줄 ' + (locked ? '잠금 해제' : '잠금') + '">' +
        (locked ? '🔒 잠김' : '🔓 잠금') + '</button>';
    } else {
      lockBtn = '<span class="ipath__fixedtag">고정</span>';
    }
    var fl = '';
    if (slotFlash && slotFlash.key === stepKey(intro, n) && !locked) {
      if (slotFlash.flip[i]) { fl += ' is-flip'; }
      if (slotFlash.legend[i]) { fl += ' is-goldflash'; }
    }
    return '<div class="ipath__slot' + (locked ? ' is-locked' : '') + fl + ' g--' + gradeKey(g) + '">' +
      '<span class="ipath__slotno">' + (i + 1) + '</span>' +
      '<span class="ipath__gradebadge g--' + gradeKey(g) + '">' + esc(gradeName(g)) + '</span>' +
      '<span class="ipath__slotbody"><b>' + esc(attrKo(rec.s[i][1])) + ' <em>+' + fmtVal(rec.s[i][2]) + '</em></b></span>' +
      lockBtn +
    '</div>';
  }

  function addAttrText(step) {
    return (step.add || []).map(function (a) { return attrKo(a[0]) + ' +' + fmtVal(a[1]); }).join(' · ');
  }

  function renderCurrency(step) {
    if (!el.currrow) { return; }
    if (!step) { el.currrow.innerHTML = ''; return; }
    /* v914 준형 님: 재화 선택·보유 구매 버튼을 손가락으로 누르기 좋은 2줄 카드형(높이 48~56px)으로 확대.
       · 재화 선택(.ipath__cur): 1줄 [아이콘] 이름 · 2줄 개수(10개/1개/7개 — 잠금 배수 20/40/80/160 은 표기하지 않음)
       · 보유·구매(.ipath__buy): 1줄 [아이콘] 이름 · 2줄 보유 개수 + [구매] 배지 — 누르면 포인트 구매 시트(v914 · data-ipath-buy="재화id"). */
    function btn(key) {
      var c = curCost(step, key);
      var id = c[0];
      var on = S.cur === key;
      var amt = fmtNum(c[1]);
      return '<button type="button" class="ipath__cur' + (on ? ' is-on' : '') + '" data-ipath-cur="' + key + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(itemLabel(id)) + ' ' + amt + '개' + (on ? ' · 선택됨' : '') + '">' +
        '<span class="ipath__curtop">' + currIcon(id, 'ipath__curico', 20) + '<b class="ipath__curname">' + currLabel(id) + '</b></span>' +
        '<span class="ipath__curbot"><b class="ipath__curnum">' + amt + '</b><small>개</small></span>' +
      '</button>';
    }
    function hold(ck) {
      var c = curCost(step, ck);
      var id = c[0];
      var nm = itemLabel(id);
      /* v914 — DB 응답의 balances 를 그대로 꽂습니다. DB 미적용이면 0개 유지. */
      var have = Math.max(0, Math.floor(Number(balances[id]) || 0));
      var price = CURRENCY_PRICE_P[id];
      var title = nm + ' 포인트로 구매' + (price ? ' (' + fmtNum(price) + 'P)' : '');
      return '<button type="button" class="ipath__buy" data-ipath-buy="' + esc(id) + '" title="' + esc(title) + '" aria-label="' + esc(nm) + ' ' + fmtNum(have) + '개 · 포인트로 구매">' +
        '<span class="ipath__buytop">' + currIcon(id, 'ipath__buyico', 20) + '<span class="ipath__buyname">' + esc(nm) + '</span></span>' +
        '<span class="ipath__buybot"><b class="ipath__buycnt">' + fmtNum(have) + '</b><small>개</small><span class="ipath__buytag">구매</span></span>' +
      '</button>';
    }
    el.currrow.innerHTML =
      '<div class="ipath__currpane">' +
        '<span class="ipath__currlabel">재화</span>' +
        '<div class="ipath__currs">' + btn('c1') + btn('c2') + '</div>' +
        '<span class="ipath__currhint">두 재화 모두 같은 확률로 뽑혀요</span>' +
      '</div>' +
      '<div class="ipath__holdpane">' +
        '<span class="ipath__holdlabel">보유</span>' +
        '<div class="ipath__holds">' + hold('c1') + hold('c2') + '</div>' +
      '</div>';
  }

  function renderDetail(intro) {
    if (!el.detail) { return; }
    var n = selectedStepNo(intro);
    if (!n) {
      renderCurrency(null);
      el.detail.innerHTML = '<p class="ipath__hint">🧘 석상을 누르면 <b>개방 · 옵션 변경</b> 패널이 열려요. (줄별 잠금 · 비용 2·4·8·16배 · 전설까지 자동 · 확률표)</p>';
      return;
    }
    var step = stepOf(intro, n);
    var key = stepKey(intro, n);
    var rec = S.st[key];
    var fixed = isFixedPool(step);
    var gate = gateReason(intro, step);
    var lc = rec ? lockedCountOf(rec) : 0;
    var cost = rec ? costAmount(step, S.cur, lc) : costAmount(step, S.cur, 0);
    var cid = costItemId(step, S.cur);
    var arr = (curCost(step, S.cur)[2] || []);
    var html = ''; 

    html += '<div class="ipath__dhead"><b>' + esc(intro.name) + ' ' + n + '단계</b>' +
      '<span class="ipath__dpool">' + step.slots + '슬롯' + (fixed ? ' · 전설 고정' : '') + '</span>' +
      '<button type="button" class="ipath__dclose" data-ipath-deselect="1" aria-label="패널 닫기">×</button></div>';
    html += '<div class="ipath__dmeta">연구: ' + esc(intro.research || '—') + '</div>';
    /* v903 — 해금 조건 안내(표시만 · 클릭/체험은 막지 않음) */
    var ui = unlockInfo(intro, step);
    if (ui) {
      html += '<p class="ipath__unlock">🔓 <b>해금 조건</b> ' + esc(ui.txt) + (ui.cur >= 0 ? ' <em>· 지금 ' + fmtNum(ui.cur) + '개</em>' : '') + '</p>';
    }

    html += '<div class="ipath__slots">';
    for (var i = 0; i < step.slots; i++) { html += slotRow(intro, n, step, rec, i); }
    html += '</div>';

    var costTxt = rec ? '옵션 변경' : '석상 개방';
    var lockNote = fixed ? '옵션 변경 불가 (전설 100% 고정 1종)' :
      ('잠금 0줄 ' + fmtNum(curCost(step, S.cur)[1]) + ' · ' + arr.map(function (v, idx) { return (idx + 1) + '줄 ' + fmtNum(v); }).join(' · '));
    /* v903 준형 님: 윗줄 [아이콘] 요혼석 10개(한 줄, 현재 잠금 수 반영) · 아랫줄 작은 글씨 잠금 0줄 10 · 1줄 20 … */
    var costAmt = costPending(intro)
      ? '<span class="ipath__costamt"><b>확인 중</b></span>'
      : '<span class="ipath__costamt">' + currIcon(cid, 'ipath__cico', 14) + '<b>' + currLabel(cid) + ' ' + fmtNum(cost) + '개</b></span>';
    if (costPending(intro)) { lockNote = '비용 확인 중'; }
    if (fixed && rec) {
      html += '<p class="ipath__cost" id="ipath-cost"><span class="ipath__costrow"><span class="ipath__costlabel">전설 고정</span>' + costAmt + '</span><small>이미 개방된 고정 석상 · 옵션 변경 불가 (전설 100% 1종)</small></p>';
    } else {
      html += '<p class="ipath__cost" id="ipath-cost"><span class="ipath__costrow"><span class="ipath__costlabel">' + costTxt + '</span>' + costAmt +
        (lc ? '<span class="ipath__lockmult">잠금 ' + lc + '줄 → ×' + Math.pow(2, lc) + '</span>' : '') +
        '</span><small>' + lockNote + '</small></p>';
    }
    if (gate) { html += '<p class="ipath__gate" id="ipath-gate">🔒 ' + esc(gate) + '</p>'; }

    html += '<div class="ipath__acts">';
    if (!rec) {
      html += '<button type="button" class="gacha-btn ipath__act ipath__act--open" id="ipath-open-btn" data-ipath-act="open"' + (gate ? ' disabled' : '') + '><span class="gacha-btn__label">석상 개방</span><small>' + (costPending(intro) ? '확인 중' : currIcon(cid, '', 12) + fmtNum(cost)) + '</small></button>';
    } else if (!fixed) {
      html += '<button type="button" class="gacha-btn ipath__act ipath__act--reroll" id="ipath-reroll-btn" data-ipath-act="reroll"><span class="gacha-btn__label">옵션 변경</span><small>' + (costPending(intro) ? '확인 중' : currIcon(cid, '', 12) + fmtNum(cost)) + '</small></button>';
      html += '<button type="button" class="gacha-btn ipath__act ipath__act--auto' + (AUTO_LOCKED ? ' is-locked' : '') + '" id="ipath-auto-btn" data-ipath-act="auto"' + ((AUTO_LOCKED || allLegendary(rec)) ? ' disabled aria-disabled="true"' : '') + '><span class="gacha-btn__label">' + (autoRunning ? '⏹ 중지' : (AUTO_LOCKED ? '🔒 전설까지 자동' : '전설까지 자동')) + '</span><small>' + (autoRunning ? '누르면 멈춤' : (AUTO_LOCKED ? '잠금 중' : '상한 ' + fmtNum(AUTO_CAP) + '회')) + '</small></button>';
    } else {
      html += '<button type="button" class="gacha-btn ipath__act" disabled><span class="gacha-btn__label">전설 고정</span><small>옵션 변경 불가</small></button>';
    }
    html += '<button type="button" class="gacha-btn ipath__act ipath__act--rates" id="ipath-detail-rates-btn" data-ipath-act="rates"><span class="gacha-btn__label">확률</span><small>이 단계 확률표</small></button>';
    html += '</div>';

    if (rec && !fixed) {
      html += '<p class="ipath__addnote">이 석상 전설 완성 시 추가 효과: <b>' + esc(addAttrText(step)) + '</b></p>';
    }
    if (flashMsg) { html += '<p class="ipath__flash" id="ipath-flash" role="status">' + esc(flashMsg) + '</p>'; }
    el.detail.innerHTML = html;
    renderCurrency(step);
  }

  function renderStats(intro) {
    if (!el.stats) { return; }
    var totalLegend = 0;
    introsOrdered().forEach(function (it) {
      for (var n = 1; n <= 20; n++) { if (allLegendary(S.st[stepKey(it, n)])) { totalLegend += 1; } }
    });
    var used = S.stat.used || {};
    var usedHtml = '';
    Object.keys(used).forEach(function (id) {
      if (!(used[id] > 0)) { return; }
      usedHtml += '<span class="ipath__usedchip">' + currIcon(id, 'ipath__ucico', 13) + currLabel(id) + ' <b>' + fmtNum(used[id]) + '</b></span>';
    });
    if (!usedHtml) { usedHtml = '<span class="ipath__usednone">아직 사용 없음</span>'; }
    el.stats.innerHTML =
      '<div class="ipath__statrow">' +
        '<span class="ipath__statlabel">사용 재화</span>' + usedHtml +
        '<span class="ipath__usedchip">옵션 변경 <b>' + fmtNum(S.stat.rerolls) + '</b>회</span>' +
        '<span class="ipath__usedchip">개방 <b>' + fmtNum(S.stat.opens) + '</b></span>' +
        '<span class="ipath__usedchip">전체 10개 길 전설 <b>' + totalLegend + ' / 200</b></span>' +
      '</div>';
  }

  function render() {
    if (!el.root) { grabDom(); }
    if (!el.root || !S) { return; }
    var intro = selectedIntro();
    renderLeft(intro);
    renderStage(intro);
    renderEffects(intro);
    renderCounters(intro);
    renderDetail(intro);
    renderStats(intro);
    renderDbBadge();
    if (autoRunning) {
      var ab = $('#ipath-auto-btn', el.detail);
      if (ab) { ab.classList.add('is-stop'); }
    }
  }

  /* ============================================================
     전체 적용 효과 · 안내 시트
     ============================================================ */
  function sumEffects(intro) {
    var applied = {}, extra = {};
    for (var n = 1; n <= 21; n++) {
      var rec = S.st[stepKey(intro, n)];
      if (!rec) { continue; }
      rec.s.forEach(function (s) { applied[s[1]] = (applied[s[1]] || 0) + Number(s[2]); });
      if (allLegendary(rec)) {
        (stepOf(intro, n).add || []).forEach(function (a) { extra[a[0]] = (extra[a[0]] || 0) + Number(a[1]); });
      }
    }
    return { applied: applied, extra: extra };
  }
  function buildAllEffectsHtml() {
    var sums = sumAllEffects();
    var applied = sums.applied, extra = sums.extra;
    var cp = computeCp();
    function tbl(obj) {
      var keys = Object.keys(obj).map(Number).filter(function (k) { return obj[k]; });
      if (!keys.length) { return '<tr><td colspan="2" class="ipath__effempty">없음</td></tr>'; }
      keys.sort(function (a, b) { return obj[b] - obj[a]; });
      return keys.map(function (k) { return '<tr><td>' + esc(attrKo(k)) + '</td><td><b>+' + fmtVal(obj[k]) + '</b></td></tr>'; }).join('');
    }
    return '<div class="gacha-sheet__head"><h3>📈 전체 적용 효과</h3><button type="button" class="gacha-sheet__close" id="ipath-sheet-close" data-sheet-close="1" aria-label="닫기">×</button></div>' +
      '<div class="gacha-sheet__body"><div class="gacha-ratebox"><b>10개 길(석상 210개) 합산 · 전투력 +' + fmtNum(cp.total) + '</b><br><span>적용 효과 = 개방한 모든 슬롯의 능력치 합 · 추가 효과 = 전설 완성 석상의 누적 합 · 게임 원문 표 가중치 기준 · 반올림 규칙은 미확인 추정</span></div>' +
      '<h4 class="gacha-sec">적용 효과 <span>전투력 +' + fmtNum(cp.applied) + '</span></h4><table class="gacha-tbl"><thead><tr><th>능력치</th><th>합계</th></tr></thead><tbody>' + tbl(applied) + '</tbody></table>' +
      '<h4 class="gacha-sec">추가 효과 <span>전설 완성 석상 누적 · 전투력 +' + fmtNum(cp.extra) + '</span></h4><table class="gacha-tbl"><thead><tr><th>능력치</th><th>합계</th></tr></thead><tbody>' + tbl(extra) + '</tbody></table>' +
      '</div>';
  }
  function buildHelpHtml() {
    function g(k) { return esc(D.guide[k] || '').replace(/\n/g, '<br>'); }
    return '<div class="gacha-sheet__head"><h3>❓ 내면의 길 안내</h3><button type="button" class="gacha-sheet__close" id="ipath-sheet-close" data-sheet-close="1" aria-label="닫기">×</button></div>' +
      '<div class="gacha-sheet__body"><div class="gacha-ratebox"><b>계정에 저장되는 시뮬레이터</b><br><span>12/23 패치 자료 그대로 · 문파원 각자의 진행은 문파 계정에 저장 · DB 적용 전에는 이 기기에만 저장</span></div>' +
      '<h4 class="gacha-sec">1. 내면의 길</h4><p class="gacha-note">' + g('Introspection_guide_1') + '</p>' +
      '<h4 class="gacha-sec">2. 슬롯 재설정</h4><p class="gacha-note">' + g('Introspection_guide_2') + '</p>' +
      '<h4 class="gacha-sec">3. 슬롯 등급 추가 효과</h4><p class="gacha-note">' + g('Introspection_guide_3') + '</p>' +
      '<h4 class="gacha-sec">4. 시뮬레이터 규칙</h4>' +
      '<p class="gacha-note">· 1·11단계 = 전설 100% 고정 1종 (옵션 변경 불가)<br>· 2~20단계 = 일반 65% · 희귀 30% · 전설 5%<br>· 21단계 = 일반 65% · 희귀 30% · 전설 5% · 같은 길 앞 20개 석상 모두 전설 완성 시 개방<br>· 잠금 = 1·2·3·4줄 비용 2·4·8·16배, 마지막 한 줄은 잠글 수 없음<br>· 재화 = 요혼석 / 천요석 · 수양의 장·통찰의 장과 연마의 길 11단계부터는 금강 요혼석을 써요 · 두 재화는 같은 확률로 뽑혀요<br>· 「보유」 칸을 누르면 포인트로 재화를 살 수 있어요 — 요혼석 1개 = 1P · 천요석 1개 = 10P · 금강 요혼석 1개 = 10P · 한 번에 요혼석 1,000개 · 천요석 100개 · 금강 요혼석 100개까지<br>· 구매한 재화는 「보유」 수량에 바로 반영되고, 출석체크(오늘의 물결) 하루 첫 출석에 요혼석 250개 · 천요석 25개를 받아요<br>· 진행은 「↺ 초기화」 없이 계정에 계속 쌓여요</p>' +
      '<h4 class="gacha-sec">5. 해금 조건</h4>' +
      '<p class="gacha-note">· 해금 조건은 두 곳에만 있습니다 — 초석의 길(이전 4개 장 = 기개·성장·대좌·집중)과 연마의 길(이전 4개 장 = 회심·무예·수양·통찰). 그 네 장에서 모은 전설 석상이 석상 번호 × 4개(1단계 4개 … 20단계 80개)에 도달하면 열립니다. 21단계는 그 장 앞 20개가 모두 전설일 때 열립니다<br>· 나머지 여덟 장에는 이 해금 조건이 없습니다<br>· 전설 석상 = 한 석상의 칸이 모두 전설일 때 1개로 셉니다(21번째 석상은 5칸 전부)<br>· 장 7·장 10의 개방 재화 값은 확인 중입니다</p>' +
      '<h4 class="gacha-sec">6. 랭킹 · 전투력(CP)</h4>' +
      '<p class="gacha-note">· 전투력 = 현재 적용 중인 능력치(적용 효과 = 개방된 슬롯 합계 + 추가 효과 = 전설 완성 석상 누적) × 게임 원문 전투력 표 가중치<br>· 합산 후 반올림 · 반올림 규칙은 미확인 추정<br>· PvP 공격력 · PvP 방어력은 원문 표에 같은 이름이 없어 0으로 계산(미확인)<br>· 랭킹 시트의 「상세보기」에서 전설·희귀·일반 개수, 사용 재화·개방(사용) 횟수·옵션 변경 횟수, 적용 중인 스탯 합계를 볼 수 있어요<br>· 랭킹은 문파원 모두의 기록을 계정에 저장해 전투력 순으로 보여 줘요 · 기록이 없는 문파원은 전투력 0으로 함께 표시</p>' +
      '</div>';
  }
  /* ============================================================
     v915 — 🧾 재화 획득 로그 시트
     ============================================================ */
  function logRowHtml(r) {
    var d = Math.floor(Number(r && r.delta) || 0);
    var sign = d > 0 ? '+' : (d < 0 ? '−' : '');
    var when = String((r && r.at) || '').replace('T', ' ').slice(5, 16);
    return '<li class="ipath__logrow">' +
      '<span class="ipath__logwhen">' + esc(when) + '</span>' +
      '<span class="ipath__logwhy">' + esc((r && r.reason_label) || '기타') + '</span>' +
      '<span class="ipath__logname">' + esc((r && r.currency_name) || '재화') + '</span>' +
      '<b class="ipath__logdelta' + (d < 0 ? ' is-minus' : '') + '">' + sign + fmtNum(Math.abs(d)) + '</b>' +
      '</li>';
  }
  function logSheetBodyHtml() {
    var html = '<div class="gacha-sheet__head"><h3>🧾 재화 획득 로그</h3>' +
        '<button type="button" class="gacha-sheet__close" id="ipath-sheet-close" data-sheet-close="1" aria-label="재화 획득 로그 닫기">×</button></div>' +
      '<div class="gacha-sheet__body" id="ipath-log-body">';
    if (logNotice) { html += '<p class="ipath__lognotice">' + esc(logNotice) + '</p>'; }
    if (logError) { html += '<p class="ipath__buyerr" role="alert">' + esc(logError) + '</p>'; }
    if (logRows === null) {
      html += '<p class="gacha-note">불러오는 중…</p>';
    } else if (!logRows.length) {
      html += '<p class="gacha-note">아직 재화를 받은 기록이 없어요.</p>';
    } else {
      html += '<ul class="ipath__loglist">' + logRows.map(logRowHtml).join('') + '</ul>';
      if (logRows.length < logTotal) {
        html += '<button type="button" class="ipath__logmore" data-ipath-logmore="1"' + (logBusy ? ' disabled' : '') + '>' +
          (logBusy ? '불러오는 중…' : '더 보기 (' + fmtNum(logRows.length) + ' / ' + fmtNum(logTotal) + ')') + '</button>';
      }
    }
    return html + '</div>';
  }
  function renderLogSheet() {
    if (!el.sheet || !logOpen) { return; }
    el.sheet.innerHTML = logSheetBodyHtml();
    bindSheetClose();
    var more = $('[data-ipath-logmore]', el.sheet);
    if (more) { more.addEventListener('click', function () { loadLog(true); }); }
  }
  function loadLog(more) {
    if (logBusy) { return; }
    if (!window.YM_DB || typeof window.YM_DB.innerPathCurrencyLog !== 'function') {
      logRows = []; logError = '지금은 기록을 볼 수 없어요. 잠시 뒤 다시 열어 주세요.';
      renderLogSheet(); return;
    }
    var offset = (more && logRows) ? logRows.length : 0;
    logBusy = true; logError = '';
    if (!more) { logRows = null; }
    renderLogSheet();
    window.YM_DB.innerPathCurrencyLog(LOG_PAGE, offset).then(function (res) {
      logBusy = false;
      if (!res || res.ok !== true) {
        logError = '기록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.';
        if (logRows === null) { logRows = []; }
        if (logOpen) { renderLogSheet(); }
        return;
      }
      logTotal = Math.max(0, Number(res.total) || 0);
      if (typeof res.notice === 'string' && res.notice) { logNotice = res.notice; }
      var rows = Array.isArray(res.rows) ? res.rows : [];
      logRows = (more && logRows) ? logRows.concat(rows) : rows;
      if (logOpen) { renderLogSheet(); }
    }, function () {
      logBusy = false;
      logError = '기록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.';
      if (logRows === null) { logRows = []; }
      if (logOpen) { renderLogSheet(); }
    });
  }
  function openLogSheet() {
    if (!isAllowed() || !el.sheet) { return; }
    if (!hasToken()) { flashMsg = '로그인 후 재화 기록을 볼 수 있어요.'; render(); return; }
    dropRerollConfirm();
    buySheetOpen = false; buyError = '';
    rankOpen = false; rankDetail = null;
    logOpen = true; logRows = null; logTotal = 0; logError = ''; logBusy = false;
    renderLogSheet();
    el.sheet.hidden = false;
    loadLog(false);
  }

  function openCustomSheet(html) {
    if (!isAllowed() || !el.sheet) { return; }
    dropRerollConfirm();
    buySheetOpen = false; buyError = ''; logOpen = false; logError = '';
    el.sheet.innerHTML = html;
    el.sheet.hidden = false;
    var close = $('#ipath-sheet-close', el.sheet);
    if (close) { close.addEventListener('click', closeSheet); }
  }

  /* ============================================================
     확률표 시트 — 현재 단계·슬롯별 등급·옵션·수치·확률
     ============================================================ */
  function gradeSummaryForSlot(items) {
    var w = { 0: 0, 1: 0, 2: 0 };
    var c = { 0: 0, 1: 0, 2: 0 };
    items.forEach(function (it) { w[it[2]] += it[3]; c[it[2]] += 1; });
    return { w: w, c: c };
  }

  function buildSheetHtml(intro, n) {
    var step = stepOf(intro, n);
    var ps = poolSlots(step);
    var fixed = isFixedPool(step);
    var html = '<div class="gacha-sheet__head"><h3>📊 ' + esc(intro.name) + ' ' + n + '단계 확률표</h3>' +
      '<button type="button" class="gacha-sheet__close" id="ipath-sheet-close" data-sheet-close="1" aria-label="확률표 닫기">×</button></div>' +
      '<div class="gacha-sheet__body" id="ipath-sheet-body">';

    html += '<div class="gacha-ratebox"><b>' + esc(intro.name) + ' ' + n + '단계 · ' + step.slots + '슬롯' + (fixed ? ' · 전설 100% 고정' : '') + '</b><br>' +
      '<span>슬롯마다 등급·옵션 확률의 합계가 100.000%가 되도록 표시했어요.</span><br>' +
      '<span>12/23 패치 자료 기준</span>' +
      '</div>';

    html += '<h4 class="gacha-sec">1. 슬롯별 등급 확률 <span>가중치 합 1,000,000</span></h4>' +
      '<table class="gacha-tbl"><thead><tr><th>슬롯</th><th>일반</th><th>희귀</th><th>전설</th><th>합계</th></tr></thead><tbody>';
    for (var i = 0; i < step.slots; i++) {
      var gs = gradeSummaryForSlot(ps[i]);
      var row = '<tr><td>' + (i + 1) + '번</td>';
      [0, 1, 2].forEach(function (g) {
        row += '<td><b>' + fmtPct(pctOf(gs.w[g])) + '%</b><br><small>' + fmtNum(gs.w[g]) + ' · ' + gs.c[g] + '종</small></td>';
      });
      row += '<td><b>100.000%</b><br><small>1,000,000</small></td></tr>';
      html += row;
    }
    html += '</tbody></table>';

    html += '<h4 class="gacha-sec">2. 슬롯별 옵션 · 수치 · 확률 <span>' + step.slots + '개 슬롯 · 각 100.000% · 전설 → 희귀 → 일반 순</span></h4>';
    for (var s = 0; s < step.slots; s++) {
      var items = ps[s];
      var gs2 = gradeSummaryForSlot(items);
      /* v904 준형 님: 표시 순서만 정리 — ① 등급 전설 → 희귀 → 일반 ② 같은 능력치 이름끼리(이름순) ③ 같은 능력치 안에서 수치 높은 순. 원본 확률·가중치 값은 그대로입니다. */
      var sorted = items.slice().sort(function (a, b) {
        if (b[2] !== a[2]) { return b[2] - a[2]; }
        var na = attrKo(a[0]), nb = attrKo(b[0]);
        if (na !== nb) { return na.localeCompare(nb, 'ko'); }
        return (Number(b[1]) || 0) - (Number(a[1]) || 0);
      });
      html += '<details class="gacha-det" open><summary><span>' + (s + 1) + '번 슬롯</span>' +
        '<span class="gacha-det__sum">일반 ' + fmtPct(pctOf(gs2.w[0])) + '% · 희귀 ' + fmtPct(pctOf(gs2.w[1])) + '% · 전설 ' + fmtPct(pctOf(gs2.w[2])) + '%</span></summary>' +
        '<div class="gacha-det__inner"><table class="gacha-tbl gacha-tbl--items"><thead><tr><th>능력치</th><th>수치</th><th>등급</th><th>가중치</th><th>확률</th></tr></thead><tbody>';
      var wsum = 0;
      sorted.forEach(function (it) {
        wsum += it[3];
        html += '<tr><td>' + esc(attrKo(it[0])) + '</td><td>' + fmtVal(it[1]) + '</td>' +
          '<td>' + esc(gradeName(it[2])) + '</td><td>' + fmtNum(it[3]) + '</td><td><b>' + fmtPct(pctOf(it[3])) + '%</b></td></tr>';
      });
      html += '<tr class="is-total"><td>합계</td><td>—</td><td>—</td><td>' + fmtNum(wsum) + '</td><td>100.000%</td></tr>';
      html += '</tbody></table></div></details>';
    }

    html += '<h4 class="gacha-sec">3. 이 단계 추가 효과</h4>' +
      '<p class="gacha-note">모든 슬롯 등급을 전설로 설정한 석상 개수에 따라 누적 제공 — 이 석상: <b>' + esc(addAttrText(step)) + '</b></p>';

    html += '<h4 class="gacha-sec">4. 안내</h4>' +
      '<p class="gacha-note">· ' + esc(D.guide.Introspection_guide_1 || '').replace(/\n/g, '<br>· ') + '</p>' +
      '<p class="gacha-note">· 잠금 1·2·3·4줄 비용은 기본의 2·4·8·16배예요. 잠금이 늘수록 다음 변경 비용도 함께 올라가요.</p>' +
      (costPending(intro)
        ? '<p class="gacha-note">· 이 단계 비용: 확인 중 (이 장의 표 값이 앞 장 복사본으로 보여 확정 전입니다)</p>'
        : '<p class="gacha-note">· 이 단계 비용(' + currIcon(curCost(step, S.cur)[0], 'ipath__cico', 12) + ' ' + currLabel(curCost(step, S.cur)[0]) + '): ' + fmtNum(curCost(step, S.cur)[1]) + '개 · 잠금 ' + (curCost(step, S.cur)[2] || []).map(fmtNum).join(' / ') + '</p>') +
      (unlockInfo(intro, step) ? '<p class="gacha-note">· 🔓 해금 조건: ' + esc(unlockInfo(intro, step).txt) + '</p>' : '');
    html += '</div>';
    return html;
  }

  function openSheet() {
    if (!isAllowed()) { return; }
    if (!el.sheet) { return; }
    dropRerollConfirm();
    buySheetOpen = false; buyError = '';
    var intro = selectedIntro();
    var n = selectedStepNo(intro) || (S.page * SLOT_PER_PAGE + 1);
    el.sheet.innerHTML = buildSheetHtml(intro, n);
    el.sheet.hidden = false;
    var close = $('#ipath-sheet-close', el.sheet);
    if (close) { close.addEventListener('click', closeSheet); }
    var body = $('#ipath-sheet-body', el.sheet);
    if (body) { body.scrollTop = 0; }
    sheetBuilt = true;
  }
  function closeSheet() {
    if (el.sheet) { el.sheet.hidden = true; el.sheet.classList.remove('is-confirm'); }
    rerollConfirm = null;
    rankOpen = false; rankDetail = null; buySheetOpen = false; buyError = ''; logOpen = false; logError = ''; logBusy = false;
  }
  function bindSheetClose() {
    var close = $('#ipath-sheet-close', el.sheet);
    if (close) { close.addEventListener('click', closeSheet); }
  }

  /* ============================================================
     v911 — 🏆 랭킹 시트 (전투력 순위 · 상세보기)
     ============================================================ */
  function myNickname() {
    try {
      var sess = window.YM_DB && typeof window.YM_DB.session === 'function' ? window.YM_DB.session() : null;
      if (sess && sess.member && sess.member.nickname) { return String(sess.member.nickname); }
    } catch (e) { /* 로그인 정보 없음 */ }
    return '나';
  }
  function localRankRow() {
    var cp = computeCp();
    return {
      key: 'me', rank: null, nickname: myNickname(), combat_power: cp.total,
      legendary_count: cp.legendary, rare_count: cp.rare, normal_count: cp.normal,
      stats_summary: cp.summary, used_summary: cp.usedSummary,
      open_count: cp.openCount, reroll_count: cp.rerollCount, is_me: true
    };
  }
  function normalizeRankRow(r, i) {
    r = r || {};
    var isMe = r.is_me === true;
    return {
      key: isMe ? 'me' : ('r' + i),
      rank: Math.floor(Number(r.rank) || 0) || null,
      nickname: String(r.nickname || ''),
      combat_power: Math.max(0, Math.floor(Number(r.combat_power) || 0)),
      legendary_count: Math.max(0, Math.floor(Number(r.legendary_count) || 0)),
      rare_count: Math.max(0, Math.floor(Number(r.rare_count) || 0)),
      normal_count: Math.max(0, Math.floor(Number(r.normal_count) || 0)),
      stats_summary: (r.stats_summary && typeof r.stats_summary === 'object') ? r.stats_summary : {},
      used_summary: (r.used_summary && typeof r.used_summary === 'object') ? r.used_summary : {},
      open_count: Math.max(0, Math.floor(Number(r.open_count) || 0)),
      reroll_count: Math.max(0, Math.floor(Number(r.reroll_count) || 0)),
      is_me: isMe
    };
  }
  function statSummaryHtml(summary) {
    var keys = Object.keys(summary || {}).filter(function (k) { return Number(summary[k]); });
    if (!keys.length) { return '<div class="ipath__rkempty">적용 중인 능력치가 없어요</div>'; }
    keys.sort(function (a, b) { return Number(summary[b]) - Number(summary[a]); });
    return keys.map(function (k) {
      var val = Number(summary[k]);
      var known = Object.prototype.hasOwnProperty.call(CP_WEIGHTS, k) && CP_WEIGHTS[k] > 0;
      return '<span class="ipath__rkstat"><span>' + esc(attrKoByKey(k)) + '</span><b>+' + fmtVal(val) + '</b>' + (known ? '' : '<i>가중치 미확인</i>') + '</span>';
    }).join('');
  }
  function usedSummaryHtml(used) {
    var keys = Object.keys(used || {}).filter(function (k) { return Number(used[k]) > 0; });
    if (!keys.length) { return '<span class="ipath__rkusednone">사용 재화 없음</span>'; }
    return keys.map(function (id) {
      return '<span class="ipath__rkused">' + currIcon(id, 'ipath__ucico', 13) + esc(itemLabel(id)) + ' <b>' + fmtNum(used[id]) + '</b>개</span>';
    }).join('');
  }
  function buildRankDetailHtml(row) {
    return '<div class="ipath__rkdetail" hidden>' +
      '<div class="ipath__rkcnts">' +
        '<span class="ipath__rkchip ipath__rkchip--legend">전설 석상 <b>' + fmtNum(row.legendary_count) + '</b>개</span>' +
        '<span class="ipath__rkchip ipath__rkchip--rare">희귀 석상 <b>' + fmtNum(row.rare_count) + '</b>개</span>' +
        '<span class="ipath__rkchip ipath__rkchip--normal">일반 석상 <b>' + fmtNum(row.normal_count) + '</b>개</span>' +
        '<span class="ipath__rkchip ipath__rkchip--cp">전투력 <b>+' + fmtNum(row.combat_power) + '</b></span>' +
      '</div>' +
      '<div class="ipath__rkusedline">' +
        '<span class="ipath__rklabel">사용 재화</span>' + usedSummaryHtml(row.used_summary) +
        '<span class="ipath__rkcount">개방(사용) 횟수 <b>' + fmtNum(row.open_count) + '</b>회</span>' +
        '<span class="ipath__rkcount">옵션 변경 횟수 <b>' + fmtNum(row.reroll_count) + '</b>회</span>' +
      '</div>' +
      '<div class="ipath__rklabel">적용 중인 스탯 합계 <small>기본 슬롯 + 전설 완성 추가 효과</small></div>' +
      '<div class="ipath__rkstats">' + statSummaryHtml(row.stats_summary) + '</div>' +
    '</div>';
  }
  function buildRankHtml() {
    var cp = computeCp();
    var meRow = localRankRow();
    var rows = rankRows && rankRows.length ? rankRows : [meRow];
    if (rankMe) {
      meRow = normalizeRankRow(rankMe, 0); meRow.key = 'me'; meRow.is_me = true;
    }
    var html = '<div class="gacha-sheet__head"><h3>🏆 내면의 길 랭킹</h3>' +
      '<button type="button" class="gacha-sheet__close" id="ipath-sheet-close" data-sheet-close="1" aria-label="랭킹 닫기">×</button></div>' +
      '<div class="gacha-sheet__body" id="ipath-rank-body">';
    html += '<div class="ipath__ranksum" id="ipath-rank-me">' +
      '<div class="ipath__ranksumtop"><span>내 기록</span><b>전투력 +' + fmtNum(meRow.combat_power) + '</b>' +
        '<em>' + (meRow.rank ? (meRow.rank + '위') : '순위 —') + '</em></div>' +
      '<div class="ipath__ranksumcnt">전설 석상 ' + fmtNum(meRow.legendary_count) + '개 · 희귀 석상 ' + fmtNum(meRow.rare_count) + '개 · 일반 석상 ' + fmtNum(meRow.normal_count) + '개</div>' +
      '<div class="ipath__ranksumnote">적용 +' + fmtNum(cp.applied) + ' · 추가 +' + fmtNum(cp.extra) + ' · 게임 원문 표 가중치 기준 · 반올림 규칙은 미확인 추정</div>' +
      '</div>';
    if (dbStatus === 'db') {
      if (rankError) { html += '<div class="ipath__ranknotice">랭킹을 불러오지 못했어요: ' + esc(rankError) + '</div>'; }
      else if (rankLoading || !rankRows) { html += '<div class="ipath__ranknotice">문파원 랭킹을 불러오는 중…</div>'; }
    } else {
      html += '<div class="ipath__ranknotice" id="ipath-rank-notice">DB 연결 후 전체 문파원 랭킹 표시' +
        (dbStatus === 'pending' ? ' (DB 테이블 적용 대기 중)' : '') + '</div>';
    }
    html += '<div class="ipath__rklist" id="ipath-rank-list">';
    rows.forEach(function (row, i) {
      var key = row.key || ('r' + i);
      html += '<div class="ipath__rkrow' + (row.is_me ? ' is-me' : '') + '" data-ipath-rk-row="' + esc(key) + '">' +
        '<div class="ipath__rkmain">' +
          '<span class="ipath__rkpos">' + (row.rank ? String(row.rank) : '—') + '</span>' +
          '<span class="ipath__rkname">' + esc(row.nickname || '—') + '</span>' +
          '<b class="ipath__rkscore">전투력 +' + fmtNum(row.combat_power) + '</b>' +
          '<button type="button" class="ipath__rkmore" data-ipath-rank-detail="' + esc(key) + '" aria-expanded="false">상세보기</button>' +
        '</div>' +
        buildRankDetailHtml(row) +
      '</div>';
    });
    html += '</div>';
    if (dbStatus === 'db' && rankRows && rankRows.length) {
      html += '<div class="ipath__rkfoot">문파원 ' + fmtNum(rankRows.length) + '명 전원 · 전투력 내림차순</div>';
    }
    html += '</div>';
    return html;
  }
  function openRankSheet() {
    if (!isAllowed() || !el.sheet) { return; }
    dropRerollConfirm();
    buySheetOpen = false; buyError = '';
    rankOpen = true; rankDetail = null; rankError = ''; rankRows = null; rankMe = null;
    rankLoading = (dbStatus === 'db' && hasToken());
    el.sheet.innerHTML = buildRankHtml();
    el.sheet.hidden = false;
    bindSheetClose();
    var body = $('#ipath-rank-body', el.sheet);
    if (body) { body.scrollTop = 0; }
    if (dbStatus === 'db' && hasToken()) {
      /* 내 최신 기록을 먼저 올린 뒤 랭킹을 읽습니다 (저장 중이면 그 저장이 끝난 다음) */
      var fetchRank = function () {
        window.YM_DB.innerPathRanking(RANK_LIMIT).then(function (res) {
          rankLoading = false;
          if (res && res.ok) {
            rankRows = (res.ranking || []).map(function (r, i) { return normalizeRankRow(r, i); });
            rankMe = res.me ? normalizeRankRow(res.me, 0) : null;
          } else { rankError = '응답이 올바르지 않아요'; }
          if (rankOpen && el.sheet && !el.sheet.hidden) { el.sheet.innerHTML = buildRankHtml(); bindSheetClose(); }
        }, function (err) {
          rankLoading = false;
          if (isRpcMissing(err)) { setDbStatus('pending'); }
          rankError = (err && err.message) || '불러오지 못했어요';
          if (rankOpen && el.sheet && !el.sheet.hidden) { el.sheet.innerHTML = buildRankHtml(); bindSheetClose(); }
          if (el.root && !el.root.hidden) { render(); }
        });
      };
      dbPushAndWait().then(fetchRank);
    }
  }

  /* ============================================================
     v914 — 🪙 재화 구매 시트 (inner_path_buy_currency)
     ============================================================ */
  function buyMaxQty() {
    var price = CURRENCY_PRICE_P[buyId] || 1;
    var lim = buyLimitOf(buyId);
    if (pointsBal === null) { return 1; }
    return Math.max(1, Math.min(lim, Math.floor(pointsBal / price)));
  }
  function clampBuyQty(q) {
    var n = Math.floor(Number(q) || 1);
    return Math.max(1, Math.min(buyLimitOf(buyId), n));
  }
  function buySheetBodyHtml() {
    var id = buyId;
    var nm = itemLabel(id);
    var price = CURRENCY_PRICE_P[id] || 1;
    var have = Math.max(0, Math.floor(Number(balances[id]) || 0));
    var qty = buyQty;
    var total = price * qty;
    var ptsTxt = pointsBal === null ? '–' : fmtNum(pointsBal) + ' P';
    var maxQty = buyMaxQty();
    return '<div class="gacha-sheet__head"><h3>🪙 ' + esc(nm) + ' 구매</h3>' +
        '<button type="button" class="gacha-sheet__close" id="ipath-sheet-close" data-sheet-close="1" aria-label="구매 닫기">×</button></div>' +
      '<div class="gacha-sheet__body" id="ipath-buy-body">' +
        '<div class="gacha-ratebox ipath__buyhead">' +
          '<span class="ipath__buyitem">' + currIcon(id, 'ipath__buybigico', 22) + '<b>' + esc(nm) + '</b></span>' +
          '<span class="ipath__buyprice">1개 = ' + fmtNum(price) + 'P</span>' +
        '</div>' +
        '<div class="ipath__buyinfo">' +
          '<span class="ipath__buyinfoitem">내 포인트 <b id="ipath-buy-pts">' + esc(ptsTxt) + '</b></span>' +
          '<span class="ipath__buyinfoitem">보유 <b id="ipath-buy-have">' + fmtNum(have) + '개</b></span>' +
        '</div>' +
        '<div class="ipath__buystep">' +
          '<span class="ipath__buysteplabel">수량</span>' +
          '<button type="button" class="ipath__buyqbtn" data-ipath-buyqty="-1" aria-label="1개 줄이기"' + (qty <= 1 || buyBusy ? ' disabled' : '') + '>−</button>' +
          '<b class="ipath__buyqnum" id="ipath-buy-qty">' + fmtNum(qty) + '<small>개</small></b>' +
          '<button type="button" class="ipath__buyqbtn" data-ipath-buyqty="1" aria-label="1개 늘리기"' + (qty >= buyLimitOf(id) || buyBusy ? ' disabled' : '') + '>+</button>' +
        '</div>' +
        '<div class="ipath__buychips">' +
          '<button type="button" class="ipath__buychip' + (qty === 1 ? ' is-on' : '') + '" data-ipath-buyqty-set="1"' + (buyBusy ? ' disabled' : '') + '>1개</button>' +
          '<button type="button" class="ipath__buychip' + (qty === 10 ? ' is-on' : '') + '" data-ipath-buyqty-set="10"' + (buyBusy ? ' disabled' : '') + '>10개</button>' +
          '<button type="button" class="ipath__buychip' + (qty === maxQty && qty > 1 ? ' is-on' : '') + '" data-ipath-buyqty-set="max"' + (buyBusy ? ' disabled' : '') + '>최대</button>' +
        '</div>' +
        '<div class="ipath__buytotal">총 <b id="ipath-buy-total">' + fmtNum(total) + 'P</b><small>' + esc(nm) + ' ' + fmtNum(qty) + '개</small></div>' +
        (buyError ? '<p class="ipath__buyerr" id="ipath-buy-err" role="alert">' + esc(buyError) + '</p>' : '') +
        '<button type="button" class="ipath__buyok" id="ipath-buy-confirm" data-ipath-buy-confirm="1"' + (buyBusy ? ' disabled' : '') + '>' +
          (buyBusy ? '구매하는 중…' : (fmtNum(total) + 'P로 ' + fmtNum(qty) + '개 구매하기')) + '</button>' +
        '<p class="gacha-note">· 한 번에 요혼석 1,000개 · 천요석 100개 · 금강 요혼석 100개까지 살 수 있어요.<br>· 포인트는 문파 포인트에서 차감되고 포인트 내역에 「내면의 길 재화 구매」로 남아요.<br>· 구매한 재화는 「보유」 칸에 바로 반영돼요. 출석체크 하루 첫 출석에는 요혼석 250개 · 천요석 25개를 받아요.</p>' +
      '</div>';
  }
  function renderBuySheet() {
    if (!el.sheet || !buySheetOpen) { return; }
    el.sheet.innerHTML = buySheetBodyHtml();
    bindSheetClose();
  }
  function openBuySheet(id) {
    if (!isAllowed() || !el.sheet) { return; }
    if (!CURRENCY_PRICE_P[id]) { return; }
    if (!hasToken()) { flashMsg = '로그인 후 포인트로 구매할 수 있어요.'; render(); return; }
    dropRerollConfirm();
    buySheetOpen = true; rankOpen = false; rankDetail = null; logOpen = false; logError = '';
    buyId = id; buyQty = 1; buyError = ''; buyBusy = false;
    renderBuySheet();
    el.sheet.hidden = false;
    refreshPoints(true);   /* 잔액을 새로 받아 시트에 반영 (못 받으면 지금 알고 있는 값 유지) */
  }
  function confirmBuy() {
    if (!buySheetOpen || buyBusy) { return; }
    if (!window.YM_DB || typeof window.YM_DB.innerPathBuyCurrency !== 'function') {
      buyError = '지금은 구매할 수 없어요. 잠시 뒤 다시 열어 주세요.';
      renderBuySheet(); return;
    }
    var id = buyId, qty = buyQty;
    buyBusy = true; buyError = '';
    renderBuySheet();
    window.YM_DB.innerPathBuyCurrency(id, qty).then(function (res) {
      buyBusy = false;
      if (!res || res.ok !== true) {
        buyError = '구매 결과를 확인하지 못했어요. 포인트와 보유 재화를 다시 확인해 주세요.';
        if (buySheetOpen) { renderBuySheet(); }
        return;
      }
      if (res.balances) { applyBalances(res.balances); }
      if (res.balance !== undefined && res.balance !== null) { setPointsBal(res.balance); }
      var nm = itemLabel(id);
      var spent = (res.total !== undefined && res.total !== null) ? Number(res.total) : ((CURRENCY_PRICE_P[id] || 1) * qty);
      flashMsg = '구매 완료 · ' + nm + ' ' + fmtNum(qty) + '개 (-' + fmtNum(spent) + 'P)' +
        (pointsBal === null ? '' : ' · 남은 포인트 ' + fmtNum(pointsBal) + 'P');
      var wasOpen = buySheetOpen;
      buySheetOpen = false; buyError = ''; buyQty = 1;
      if (wasOpen && el.sheet) { el.sheet.hidden = true; }
      if (el.root && !el.root.hidden) { render(); }
    }, function (err) {
      buyBusy = false;
      var msg = (err && err.message) ? String(err.message) : '구매하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
      if (isRpcMissing(err)) {
        setDbStatus('pending');
        msg = '서버 구매 기능이 아직 준비되지 않았어요. 잠시 뒤 다시 시도해 주세요.';
      } else if (isNoAuth(err)) {
        msg = '로그인 후 포인트로 구매할 수 있어요.';
      }
      buyError = msg;
      flashMsg = msg;
      if (buySheetOpen) {
        renderBuySheet();
        if (el.root && !el.root.hidden) { render(); }
      } else {
        if (el.root && !el.root.hidden) { render(); }
      }
    });
  }

  /* ============================================================
     v935 — ⚠️ 옵션 변경 확인 팝업 (잠그지 않은 전설 옵션이 있을 때만)
     ------------------------------------------------------------
     · 「옵션 변경」 버튼을 누른 순간, 잠그지 않은 전설 옵션(rec.s[i][0] === 2 && rec.l[i] !== 1)이
       1줄 이상 있으면 재화를 차감하거나 doReroll 을 부르기 전에 이 팝업을 띄웁니다.
     · 전설 옵션이 모두 잠겨 있으면 변경해도 그대로이므로 팝업 없이 바로 변경합니다.
     · 취소 · 바깥(백드롭) 클릭 · Escape · 뒤로가기(data-sheet-close)는 팝업만 닫고 아무것도 바꾸지 않습니다.
     ============================================================ */
  function unlockedLegendSlots(rec) {
    var out = [];
    if (!rec || !rec.s) { return out; }
    for (var i = 0; i < rec.s.length; i++) {
      if (rec.l[i] !== 1 && rec.s[i] && rec.s[i][0] === 2) { out.push({ idx: i, slot: rec.s[i] }); }
    }
    return out;
  }
  function buildRerollConfirmHtml() {
    var rc = rerollConfirm;
    if (!rc) { return ''; }
    var intro = introById(rc.introId);
    var chips = '';
    rc.slots.forEach(function (it) {
      chips += '<li class="ipath__cfchip">' +
        '<span class="ipath__cfno">' + (it.idx + 1) + '번 줄</span>' +
        '<span class="ipath__cfgrade">전설</span>' +
        '<b>' + esc(attrKo(it.slot[1])) + ' <em>+' + esc(fmtVal(it.slot[2])) + '</em></b>' +
        '</li>';
    });
    return '<div class="ipath__confirm" role="alertdialog" aria-modal="true" aria-labelledby="ipath-cf-title" aria-describedby="ipath-cf-desc">' +
        '<div class="ipath__cfhead"><span class="ipath__cfico" aria-hidden="true">⚠️</span><h3 id="ipath-cf-title">전설 옵션이 있어요</h3></div>' +
        '<p class="ipath__cfsub">' + esc(intro ? intro.name : '') + ' ' + rc.n + '단계</p>' +
        '<p class="ipath__cfdesc" id="ipath-cf-desc">잠그지 않은 전설 옵션이 <b>' + rc.slots.length + '줄</b> 있어요.<br>지금 옵션 변경을 하면 전설 옵션이 바뀔 수 있어요. 그대로 변경할까요?</p>' +
        '<ul class="ipath__cflist">' + chips + '</ul>' +
        '<div class="ipath__cfacts">' +
          '<button type="button" class="ipath__cfcancel" data-ipath-cf-cancel="1" data-sheet-close="1">취소</button>' +
          '<button type="button" class="ipath__cfok" data-ipath-cf-ok="1">옵션 변경</button>' +
        '</div>' +
      '</div>';
  }
  function openRerollConfirm(intro, n, slots) {
    if (!isAllowed() || !el.sheet || !intro || !slots || !slots.length) { return; }
    buySheetOpen = false; buyError = ''; rankOpen = false; rankDetail = null; logOpen = false; logError = ''; logBusy = false;
    rerollConfirm = { introId: intro.id, n: n, slots: slots };
    el.sheet.classList.add('is-confirm');
    el.sheet.innerHTML = buildRerollConfirmHtml();
    el.sheet.hidden = false;
    var ok = $('[data-ipath-cf-ok]', el.sheet);
    if (ok && ok.focus) { try { ok.focus(); } catch (e) { /* 포커스 실패는 무시 */ } }
  }
  function dropRerollConfirm() {
    rerollConfirm = null;
    if (el.sheet) { el.sheet.classList.remove('is-confirm'); }
  }
  function confirmReroll() {
    var rc = rerollConfirm;
    if (!rc) { return; }
    var intro = introById(rc.introId);
    var n = rc.n;
    dropRerollConfirm();
    if (el.sheet) { el.sheet.hidden = true; el.sheet.innerHTML = ''; }
    if (!intro || !S.st[stepKey(intro, n)]) { return; }
    runReroll(intro, n);
  }
  function runReroll(intro, n) {
    flashMsg = '';
    var prevRec = S.st[stepKey(intro, n)];
    var oldGrades = prevRec ? prevRec.s.map(function (x) { return x[0]; }) : [];
    if (doReroll(intro, n)) {
      var rec2 = S.st[stepKey(intro, n)];
      var flip = [], leg = [], gotLeg = false;
      for (var si = 0; si < rec2.s.length; si++) {
        var isLocked = rec2.l[si] === 1;
        flip.push(isLocked ? 0 : 1);
        var became = !isLocked && rec2.s[si][0] === 2 && oldGrades[si] !== 2;
        leg.push(became ? 1 : 0);
        if (became) { gotLeg = true; }
      }
      slotFlash = { key: stepKey(intro, n), flip: flip, legend: leg };
      flashMsg = gotLeg ? '✦ 전설 옵션 등장!' : '옵션 변경 완료';
      render();
      setTimeout(function () { slotFlash = null; }, 700);
    } else {
      render();
    }
  }

  /* ============================================================
     열기 · 닫기 · 이벤트
     ============================================================ */
  function grabDom() {
    el.root = $('#inner-path-sim');
    el.scroll = $('#ipath-scroll');
    el.currrow = $('#ipath-currrow');
    el.tabs = $('#ipath-tabs');
    el.stats = $('#ipath-stats');
    el.pagepill = $('#ipath-pagepill');
    el.pgUp = $('#ipath-pg-up');
    el.pgDown = $('#ipath-pg-down');
    el.statues = $('#ipath-statues');
    el.detail = $('#ipath-detail');
    el.effects = $('#ipath-effects');
    el.counters = $('#ipath-counters');
    el.closeBtn = $('#inner-path-close');
    el.sheet = $('#ipath-sheet');
    el.dbBadge = $('#ipath-db-badge');
    el.rankBtn = $('#ipath-rank-btn');
    el.allBtn = $('#ipath-all-btn');
    el.logBtn = $('#ipath-log-btn');
    el.helpBtn = $('#ipath-help-btn');
    el.skipAnim = $('#ipath-skip-anim');
    if (el.skipAnim && S) { el.skipAnim.checked = !!S.skipAnim; }
  }

  /* 최초 개방 연출 — 바위 흔들림 → 빛기둥·먼지 → 석상 솟아오름 + 등급 광채 */
  function playOpenIntro(intro, n) {
    var stNode = el.statues ? $('[data-ipath-step="' + n + '"]', el.statues) : null;
    animOpen = true;
    if (stNode) { stNode.classList.add('is-shake'); }
    flashMsg = '석상을 개방하는 중…';
    renderDetail(intro);
    setTimeout(function () {
      var ok = doOpen(intro, n);
      if (!ok) { animOpen = false; render(); return; }
      var kind = statueKind(S.st[stepKey(intro, n)]);
      reveal = { n: n, kind: kind };
      if (kind === 'legend') { flashMsg = '✦ 전설 석상 등장!'; }
      else if (kind === 'rare') { flashMsg = '희귀 석상 등장'; }
      else { flashMsg = '석상 개방 완료 · ' + intro.name + ' ' + n + '단계'; }
      animOpen = false;
      render();
      if (kind === 'legend') { slotFlash = { key: stepKey(intro, n), flip: [0,0,0,0,0], legend: [1,1,1,1,1] }; render(); setTimeout(function(){ slotFlash = null; }, 700); }
    }, 520);
  }

  function onClick(e) {
    if (!isAllowed()) { close(); return; }
    var t = e.target;
    if (!t || !t.closest) { return; }
    var intro = selectedIntro();

    var tab = t.closest('[data-ipath-tab]');
    if (tab) {
      var id = tab.getAttribute('data-ipath-tab');
      if (introById(id) && S.sel !== id) {
        S.sel = id;
        S.page = 0;
        S.selStep = 0;
        slideDir = 'down';
        flashMsg = '';
        saveState(); render();
      }
      return;
    }
    var et = t.closest('[data-ipath-efftab]');
    if (et) {
      S.effTab = et.getAttribute('data-ipath-efftab') === 'extra' ? 'extra' : 'applied';
      saveState(); render(); return;
    }
    var ds = t.closest('[data-ipath-deselect]');
    if (ds) {
      S.selStep = 0; flashMsg = ''; saveState(); render(); return;
    }
    var cur = t.closest('[data-ipath-cur]');
    if (cur) {
      S.cur = cur.getAttribute('data-ipath-cur') === 'c2' ? 'c2' : 'c1';
      flashMsg = '';
      saveState(); render(); return;
    }
    /* v914 — 보유 재화 구매 버튼: 포인트로 재화를 사는 시트를 열고 inner_path_buy_currency 로 실제 구매합니다. */
    var buy = t.closest('[data-ipath-buy]');
    if (buy) {
      var bid = buy.getAttribute('data-ipath-buy');
      flashMsg = '';
      openBuySheet(bid);
      return;
    }
    var pg = t.closest('[data-ipath-page]');
    if (pg) {
      var d = Number(pg.getAttribute('data-ipath-page')) || 0;
      var pages = Math.ceil(21 / SLOT_PER_PAGE);
      var nextPage = Math.max(0, Math.min(pages - 1, S.page + d));
      if (nextPage === S.page) { return; }
      S.page = nextPage;
      var firstN = S.page * SLOT_PER_PAGE + 1;
      var curN = Math.floor(Number(S.selStep) || 0);
      if (curN < firstN || curN > firstN + SLOT_PER_PAGE - 1) { S.selStep = 0; }
      slideDir = d > 0 ? 'down' : 'up';
      flashMsg = '';
      saveState(); render(); return;
    }
    var st = t.closest('[data-ipath-step]');
    if (st) {
      var n = Math.floor(Number(st.getAttribute('data-ipath-step')));
      if (n >= 1 && n <= 21) {
        S.selStep = (S.selStep === n) ? 0 : n;
        flashMsg = '';
        saveState(); render();
      }
      return;
    }
    var lk = t.closest('[data-ipath-lock]');
    if (lk) {
      if (autoRunning) { return; }
      var idx = Math.floor(Number(lk.getAttribute('data-ipath-lock')));
      toggleLock(intro, selectedStepNo(intro), idx);
      return;
    }
    var act = t.closest('[data-ipath-act]');
    if (act) {
      var a = act.getAttribute('data-ipath-act');
      var n2 = selectedStepNo(intro);
      if (a === 'open') {
        if (animOpen || !n2) { return; }
        flashMsg = '';
        if (S.skipAnim) {
          if (doOpen(intro, n2)) {
            var k0 = statueKind(S.st[stepKey(intro, n2)]);
            flashMsg = '석상 개방 완료 · ' + intro.name + ' ' + n2 + '단계' + (k0 === 'legend' ? ' · 전설!' : '');
          }
          render();
        } else {
          playOpenIntro(intro, n2);
        }
      } else if (a === 'reroll') {
        if (autoRunning || !n2) { return; }
        flashMsg = '';
        var prevRec = S.st[stepKey(intro, n2)];
        var freeLegends = prevRec ? unlockedLegendSlots(prevRec) : [];
        if (freeLegends.length) {
          /* v935 — 잠그지 않은 전설 옵션이 있으면 재화 차감 전에 확인 팝업 */
          render();
          openRerollConfirm(intro, n2, freeLegends);
        } else {
          runReroll(intro, n2);
        }
      } else if (a === 'auto') {
        startAuto();
      } else if (a === 'rates') {
        openSheet();
      } else if (a === 'rank') {
        openRankSheet();
      }
      return;
    }
  }

  function bind() {
    if (bound) { return; }
    bound = true;
    if (el.closeBtn) { el.closeBtn.addEventListener('click', close); }
    if (el.root) { el.root.addEventListener('click', onClick); }
    if (el.allBtn) { el.allBtn.addEventListener('click', function () { if (!isAllowed()) { close(); return; } openCustomSheet(buildAllEffectsHtml()); }); }
    if (el.logBtn) { el.logBtn.addEventListener('click', function () { if (!isAllowed()) { close(); return; } openLogSheet(); }); }
    if (el.helpBtn) { el.helpBtn.addEventListener('click', function () { if (!isAllowed()) { close(); return; } openCustomSheet(buildHelpHtml()); }); }
    if (el.skipAnim) {
      el.skipAnim.addEventListener('change', function () {
        if (!S) { return; }
        S.skipAnim = !!el.skipAnim.checked;
        saveState();
        flashMsg = S.skipAnim ? '석상 최초 개방 연출을 넘겨요 (즉시 결과 표시)' : '석상 최초 개방 연출을 재생해요';
        render();
      });
    }
    if (el.sheet) {
      /* v914 — 구매 시트: 수량 스테퍼 · 1/10/최대 퀵버튼 · 구매 확인 (이벤트 위임) */
      el.sheet.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.closest) { return; }
        if (!buySheetOpen) { return; }
        var q = t.closest('[data-ipath-buyqty]');
        if (q) {
          if (buyBusy) { return; }
          buyQty = clampBuyQty(buyQty + (Math.floor(Number(q.getAttribute('data-ipath-buyqty')) || 0)));
          buyError = '';
          renderBuySheet();
          return;
        }
        var qs = t.closest('[data-ipath-buyqty-set]');
        if (qs) {
          if (buyBusy) { return; }
          var setTo = qs.getAttribute('data-ipath-buyqty-set');
          buyQty = (setTo === 'max') ? buyMaxQty() : clampBuyQty(Number(setTo) || 1);
          buyError = '';
          renderBuySheet();
          return;
        }
        if (t.closest('[data-ipath-buy-confirm]')) { confirmBuy(); return; }
      });
      /* v935 — 옵션 변경 확인 팝업: 확정 · 취소 · 바깥(백드롭) 클릭 */
      el.sheet.addEventListener('click', function (e) {
        if (!rerollConfirm) { return; }
        var t = e.target;
        if (!t || !t.closest) { return; }
        if (t.closest('[data-ipath-cf-ok]')) { confirmReroll(); return; }
        if (t.closest('[data-ipath-cf-cancel]')) { closeSheet(); return; }
        if (t === el.sheet) { closeSheet(); return; }
      });
      /* 랭킹 상세보기 펼침/접기 — 이벤트 위임 */
      el.sheet.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.closest) { return; }
        var btn = t.closest('[data-ipath-rank-detail]');
        if (!btn) { return; }
        var key = btn.getAttribute('data-ipath-rank-detail');
        var row = $('[data-ipath-rk-row="' + key + '"]', el.sheet);
        var det = row ? $('.ipath__rkdetail', row) : null;
        if (!det) { return; }
        var willOpen = det.hidden;
        det.hidden = !willOpen;
        btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        btn.textContent = willOpen ? '접기' : '상세보기';
        rankDetail = willOpen ? key : null;
        if (row && row.classList) { row.classList.toggle('is-open', willOpen); }
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !el.root || el.root.hidden) { return; }
      if (el.sheet && !el.sheet.hidden) { closeSheet(); return; }
      close();
    });
  }

  function open(options) {
    options = options || {};
    if (!isAllowed()) { return false; }
    if (!el.root) { grabDom(); }
    if (!el.root) { return false; }
    bind();
    if (!S) { S = loadState(); }
    if (!el.skipAnim) { grabDom(); }
    if (el.skipAnim) { el.skipAnim.checked = !!S.skipAnim; }
    flashMsg = '';
    el.root.hidden = false;
    document.body.classList.add('is-game-open');
    window.YM_GAME_ACTIVE = true;
    renderDbBadge();
    render();
    dbPull();   /* v911 — 로그인 상태면 계정 저장본을 확인해 불러오기, 없으면 로컬 유지 */
    if (options.sheet === 'rates') { openSheet(); } else { closeSheet(); }
    if (el.scroll) { el.scroll.scrollTop = 0; }
    return true;
  }

  function close() {
    if (el.root) { el.root.hidden = true; }
    closeSheet();
    document.body.classList.remove('is-game-open');
    if (!document.querySelector('.survival:not([hidden])')) { window.YM_GAME_ACTIVE = false; }
  }

  window.YM_INNERPATH = {
    open: open,
    close: close,
    /* 검증용(화면에는 안 나옴) */
    _debug: {
      allowed: isAllowed,
      state: function () { return S ? JSON.parse(JSON.stringify(S)) : null; },
      reset: function () { S = freshState(); S.selStep = 0; flashMsg = ''; reveal = null; slotFlash = null; saveState(); render(); },
      rollSlot: rollSlot,
      rollAll: rollAll,
      costAmount: costAmount,
      gateReason: gateReason,
      doOpen: doOpen,
      doReroll: doReroll,
      toggleLock: toggleLock,
      startAuto: startAuto,
      isRunning: function () { return autoRunning; },
      simPool: function (poolId, slotIdx, n) {
        var items = D.pools[poolId][slotIdx];
        var c = { 0: 0, 1: 0, 2: 0 };
        for (var i = 0; i < n; i++) { c[rollSlot(items)[0]] += 1; }
        return c;
      },
      select: function (introId, n) {
        if (introById(introId)) { S.sel = introId; }
        if (n >= 1 && n <= 21) { S.selStep = n; S.page = Math.floor((n - 1) / SLOT_PER_PAGE); } else { S.selStep = 0; }
        saveState(); render();
      },
      setSkipAnim: function (v) { if (S) { S.skipAnim = !!v; saveState(); render(); } },
      reveal: function () { return reveal; },
      cp: function () { return computeCp(); },
      db: function () { return { status: dbStatus, msg: dbMsg, balances: JSON.parse(JSON.stringify(balances)), rankOpen: rankOpen, rankDetail: rankDetail, rows: rankRows ? rankRows.length : 0 }; },
      points: function () { return pointsBal; },
      buy: function () { return { open: buySheetOpen, id: buyId, qty: buyQty, busy: buyBusy, error: buyError, max: buyId ? buyMaxQty() : null }; },
      confirm: function () { return rerollConfirm ? { introId: rerollConfirm.introId, n: rerollConfirm.n, slots: rerollConfirm.slots.map(function (it) { return { idx: it.idx, slot: it.slot.slice() }; }) } : null; },
      openBuy: function (id) { openBuySheet(id); },
      openRank: function () { openRankSheet(); },
      dbPush: function () { dbPushNow(); },
      dbPull: function () { dbPull(); }
    }
  };
})();

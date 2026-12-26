/* =========================================================
   ⚔️ 도술 계산기 — 화면 (슬롯 · 신식 · 스펙 조정 · 결과 · 타임라인)
   엔진은 js/dosul-calc.js (YM_DOSUL) 가 계산합니다.
   ========================================================= */
(function (global) {
  'use strict';

  var C = global.YM_DOSUL;
  if (!C) { return; }

  /* 🏹 평타 1타 계수 — v827부터 60% (12-22 오즈 확인식: 공격력 × 0.6 × 0.1 × (1+일반 요괴 피해 증가)).
     (cd 0.6초 = 기본 공격 속도). 기기에 다른 값이 남아 있어도 읽을 때도 계산할 때도 이 값을 씁니다. */
  var HUNT_AUTO_FIXED = 60;
  /* v868 — 자동사냥 범위(자사 범위): 자동사냥 시작 지점(0,0) 기준 5~30m · 1m 단위 · 기본 5m (준형 님 지시)
     "자동사냥은 자신이 자동사냥 시작 구간에서 5~30m 범위까지 공격하도록 구간을 정할 수 있어 거기 범위 넘어가면 처음 자동사냥 시작한 곳으로 걸어가" */
  var HUNT_AUTO_RANGE_DEFAULT = 5;
  var HUNT_AUTO_RANGE_MIN = 5;
  var HUNT_AUTO_RANGE_MAX = 30;
  function huntAutoRangeM(v) {
    var n = Number(v);
    if (!isFinite(n)) { return HUNT_AUTO_RANGE_DEFAULT; }
    n = Math.round(n);
    return Math.max(HUNT_AUTO_RANGE_MIN, Math.min(HUNT_AUTO_RANGE_MAX, n));
  }

  var SAVE_KEY = 'ym.dosul.v1';
  var SHARE_KEY = 'ym.dosul.shared.v1';
  /* v865 — 「내 설정 복사 · 설정 불러오기」 문자열 앞에 붙는 짧은 식별자 */
  var IO_PREFIX = 'YEONMOT-DOSUL-V1:';
  var el = {};
  var S = null;
  var API = { live: false, nickname: '', memberId: null, api: null };
  /* v866 — 내 스펙·도술 설정을 계정(Supabase dosul_settings)에 자동 저장합니다.
     · 계산기 탭에 처음 들어왔을 때(또는 로그인 직후) 1번만 내 1줄을 조회합니다.
     · 바뀐 값은 2초 디바운스 뒤, 실제로 내용이 달라졌을 때만 1번 보냅니다(전송량 절약).
     · 이 기기의 저장칸이 다른 계정 것이면 지우고 계정 값을 불러와 섞이지 않게 합니다. */
  var SYNC_META_KEY = 'ym.dosul.sync.v1';
  var SYNC_DEBOUNCE_MS = 2000;
  var SYNC_MAX_CHARS = 16000;
  var sync = {
    memberId: null, loadedFor: null, status: 'off', syncedHash: null,
    pending: false, inflight: null, timer: null, unavailable: false,
    lastError: '', bound: false
  };
  var suppressLocalSync = false;   /* 계정 값을 화면에 적용하거나 계정을 바꿔 초기화할 때 저장 신호를 보내지 않습니다 */
  var syncHadLocalOnOpen = false;  /* 처음 열었을 때 이 기기에 이미 저장된 설정이 있었는지 (예전 localStorage 이관용) */
  var SH = { status: 'idle', items: [], message: '', armed: '', expanded: false };
  var opened = false;
  var bound = false;
  var ds2dObs = false;      /* v808 — 사냥터 수익 화면 전환 감지용 MutationObserver 등록 여부 */
  var hunt2dOpen = false;   /* v807 — 자사계산기 2D 시뮬레이션 펼침 상태 (기본 접힘 · 이 화면을 여는 동안만 유지) */
  var timer = null;
  /* v822 — 계산기 화면 모드 6개를 한 곳에서 관리합니다.
     raid(단일 보스 DPS) · hunt(자사계산기) · kiman(기만계산기)은 S.mode 와 계산이 이어지고,
     profit(사냥터 수익) · bigyeong(비경 수익) · dodge(회피·치명타)는 별도 화면이라
     viewMode만 바꾸고 S.mode(마지막 핵심 모드)는 그대로 둡니다. */
  var CALC_MODES = { raid: 1, hunt: 1, kiman: 1, profit: 1, bigyeong: 1, dodge: 1 };
  var viewMode = '';

  var SLOT_NAMES = ['1번', '2번', '3번', '4번', '5번', '6번', '7번', '8번'];
  /* 전투 시간 — 300초(5분)는 기만처럼 편차가 큰 신식을 평균으로 보고
     60초 쿨 궁극기가 여러 번 돌아가는지 확인할 때 씁니다 */
  /* v782 (준형님 12/21): 계산기 화면에서 「강화·돌파」·「내 스펙 조정」 카드를 뺐습니다.
     v822 (12/21): 「내 스펙 조정」은 2 스펙으로 옮겨진 채 두고, 「3 도술」 안에 계열 강화(Lv)·
     도술 돌파(0~6돌)만 컴팩트 그리드/칩으로 되살렸습니다. 입력값은 예전 그대로
     S.enhance[st] · S.trans[id] · S.tr6[id] 를 쓰고 계산·저장·공유·2D 시뮬레이션이 그대로 읽습니다. */

  var DURATIONS = [30, 60, 120, 300];
  var DUR_LABEL = { 30: '30초', 60: '60초', 120: '120초', 300: '300초 (5분)' };
  /* 결과 상단 빠른 전환 — 설정을 열지 않고 1분 · 2분 · 5분 평균을 봅니다 */
  var QUICK_DURATIONS = [60, 120, 300];
  var QUICK_LABEL = { 60: '1분', 120: '2분', 300: '5분' };

  /* 도술 아이콘 — js/dosul-icons.js 가 없으면 빈 문자열(아이콘 없이 동작) */
  var ICONS = global.YM_DOSUL_ICONS || null;
  function ico(id, cls, size, lazy) {
    if (!ICONS || id == null) { return ''; }
    return ICONS.html(id, { cls: cls || '', size: size || 40, lazy: !!lazy });
  }

  function $(sel) { return document.querySelector(sel); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(n, d) {
    if (n == null || isNaN(n)) { return '–'; }
    var v = Number(n);
    var fixed = v.toFixed(d == null ? 1 : d);
    return fixed.replace(/\.0+$/, '').replace(/(\.\d)0$/, '$1');
  }

  /* 치명타 확률 표기 — 항상 소수점 한 자리 (80.0% · 42.2% · 52.1%) (v57) */
  function critPct(v) {
    var n = Number(v);
    if (!isFinite(n)) { n = 0; }
    return n.toFixed(1);
  }

  /* 세 자리 콤마 — 몹 체력처럼 큰 수를 한눈에 읽도록 (24,750) */
  function group(n) {
    var s = num(n, 0);
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /* 무기·장비 도술 피해 — 0~500% 범위로 안전하게 다듬습니다 */
  function clampPct(v) {
    var n = Number(v);
    if (!isFinite(n) || n < 0) { return 0; }
    return Math.min(500, Math.round(n * 10) / 10);
  }

  function cleanStyleDmg(map) {
    var out = {};
    if (!map || typeof map !== 'object') { return out; }
    C.styles().forEach(function (st) {
      var n = clampPct(map[st.key]);
      if (n > 0) { out[st.key] = n; }
    });
    return out;
  }

  /* 지금 ③ 도술 장착 8칸에 들어 있는 계열별 개수 — 계열 % 칸 강조에 썰니다 */
  function slotStyleCounts() {
    var counts = {};
    S.slots.forEach(function (id) {
      var sk = id ? C.skillById(id) : null;
      if (!sk) { return; }
      counts[sk.st] = (counts[sk.st] || 0) + 1;
    });
    return counts;
  }

  /* 「도술 +10% · 파멸 +15% · 60초」 — ⑥ 요약 줄 (v839 — 게임에 없는 「전역 쿨감」 항목은 뺐습니다) */
  function styleDmgSummary() {
    var parts = [];
    var allPct = clampPct(S.allDosulDmgPct);
    if (allPct > 0) { parts.push('도술 +' + num(allPct, 1) + '%'); }
    var styles = [];
    C.styles().forEach(function (st) {
      var v = clampPct(S.styleDmgPct && S.styleDmgPct[st.key]);
      if (v > 0) { styles.push(st.name + ' +' + num(v, 1) + '%'); }
    });
    /* 요약 줄은 한 줄이라 계열은 2개까지만 적고 나머지는 「외 N」으로 줄입니다 */
    parts = parts.concat(styles.slice(0, 2));
    if (styles.length > 2) { parts.push('외 ' + (styles.length - 2) + '계열'); }
    return parts.join(' · ');
  }

  function tuneSumText() {
    var extra = styleDmgSummary();
    return (extra ? extra + ' · ' : '') + S.duration + '초';
  }

  function updateTuneSum() {
    if (el.tuneSum) { el.tuneSum.textContent = tuneSumText(); }
  }

  /* 게임 등급 배지 — 일반(영웅) · 특별(전설) */
  function gradeBadge(id, opts) {
    var o = opts || {};
    var g = C.gradeOf(id);
    if (!g) { return ''; }
    if (o.specialOnly && g !== '특별') { return ''; }
    var sp = g === '특별';
    var cls = 'ds-gr ' + (sp ? 'ds-gr--sp' : 'ds-gr--nm') + (o.cls ? ' ' + o.cls : '');
    return '<em class="' + cls + '">' + esc(g) + '</em>';
  }

  /* 연계 배지 — 한 도술을 두 번(이상) 이어 쓰는 연계기 */
  function chainBadge(id, opts) {
    var ch = C.chainOf(id);
    if (!ch) { return ''; }
    var o = opts || {};
    var title = ch.name + ' · ' + ch.uses + '회 이어 쓰기 · ' + num(ch.window, 1) + '초 안에';
    return '<em class="ds-cb' + (o.cls ? ' ' + o.cls : '') + '" title="' + esc(title) + '">연계</em>';
  }

  function defaults() {
    return {
      slots: [null, null, null, null, null, null, null, null],
      /* 사용 순서 — 장착 8칸과 별개. 실제 전투에서 도술이 나가는 순서(궁극기 포함) */
      castOrder: [],
      duration: 60,
      cdReducePct: 0,   /* v839 — 게임에 없는 스탯(전체 재사용 대기시간 감소). 옛 저장값이 있어도 항상 0으로 고정합니다 */
      /* 무기·장비 — 전체 도술 피해 +% · 계열별 도술 피해 +% (계열 key → %) */
      allDosulDmgPct: 0,
      styleDmgPct: {},
      /* v641 — 예상 대미지 입력 (실측식): 공격력 · 요귀/속성 피해 증가 · 계열 피해 증가 · 치명타 피해 증가 */
      dmgIn: { atk: 0, normal: 0, line: 0, crit: 0 },
      castMode: 'delay',
      chargeFull: true,
      ultFirst: true,
      autoInterval: 0.6,   /* 평타 속도 — 인게임 실측 평균 0.6초마다 1방 (v56) */
      autoCoeff: 100,
      gap: 0,
      toggles: {},
      override: {},
      enhance: {},
      trans: {},
      tr6: {},
      chain: {},
      /* 🏹 사냥터 분당 처치 — 몹 체력·젠·치명타 기준 (2026-11-27) */
      hunt: {
        killHits: 10, maxMobs: 15, respawnSec: 5,
        /* v57 — 「치명타 확률」 직접 입력 대신 「치명타 적중」을 받아
           (적중 − 요귀 치명타 저항) × 0.1 로 확률을 자동 계산합니다.
           · critHit  치명타 적중 (기본 2,699 — 준형 님 상세 탭 값)
           · critRes  「직접 입력(비경)」에서 쓸 요귀 치명타 저항 (모르면 0)
           · critPct  계산된 확률 — 화면·결과 표기가 같은 값을 쓰도록 메모리에도 적어 둡니다 */
        critHit: 0, critRes: 0, critPct: 0, critDmgPct: 0, duration: 28800,   /* v883 — 처음 여는 기기 기본 판정 시간 8시간 */
        /* v761 — 「기본 공격 회피」를 받아 1 − 1.8×명중÷(명중+회피) 로 빗나감 확률을
           자동 계산하고, 그만큼 맞는 피해를 줄여 버티기에 적용합니다.
           · dodge     기본 공격 회피 — 모르면 빈칸(null). 2,408은 입력 칸 자리표시일 뿐 저장 기본값이 아닙니다 (v68)
           · dodgeAcc  「직접 입력(비경)」에서 쓸 요귀 공격 정확도 — 모르면 빈칸(null) · 명시한 0은 실제 값 (v68)
           · dodgePct  계산된 빗나감 확률 — 화면·결과 표기가 같은 값을 쓰도록 메모리에도 적어 둡니다 */
        dodge: null, dodgeAcc: null, dodgePct: 0,
        autoCoeff: 60,
        maxHp: 160000, mobDmg: 0, mobAtkInterval: 2, healAtPct: 70,
        /* v810 — 몹 1방 피해 자동 계산용: 내 방어력 · 피해 감소(%) */
        myDef: 0, dmgReducePct: 0,
        /* v867 — 「일반 요귀 피해 감소 %」 (AttributeNormalDamageDown) — 피해 감소%와 곱연산으로 몹 1방에 적용 · 기본 0 */
        normalDmgReducePct: 0,
        /* v813 — 게임 상세 스펙 창 값: 피해 증가 % · 관통률 % · 이동 속도 증가 % */
        dmgUpPct: 0, penPct: 0, moveSpeedPct: 0,
        /* v814 — 게임 상세 스펙 창 「공격」 탭의 속성 피해 증가 % (클라 몹 속성: 인간·요마·요수·요물·원귀) */
        attrHumanPct: 0, attrDemonicPct: 0, attrBestialPct: 0, attrAberrantPct: 0, attrSpectralPct: 0,
        /* 몹 반격 방식 — 'passive' 비선공(때린 몹만 · 기본) / 'aggro' 선공(전부) (v53) */
        aggroMode: 'passive',
        /* v72 — 몹 반격 박자: 'discrete' 처음 맞은 순간 즉시 1방 + 공격 주기마다 1방 (사용자 지정 가정) / 'avg' 예전 평균 차감 */
        counterMode: 'discrete',
        /* 내 공격력 — 헌신 회복량(생명의 흐름·생명의 축복)을 공격력 비례로 계산 (v54) */
        myAtk: 0,
        /* myAutoDmg — v813부터 입력 칸이 없습니다. 옛 저장분 폴백 전용(공격력이 있으면 무시).
           체력 자연 회복(5초마다) */
        myAutoDmg: 0, hpRegen: 0,
        /* 일반 요괴 추가 대미지 % — 전설 장비 추가 옵션 (v58)
           · 소수점 2자리(0.01%)까지 · 기본 0(그대로) · 평타와 도술 전부에 곱합니다.
           · 옛 저장분에는 없으므로 load() 에서 자동으로 0 이 들어갑니다. */
        normalMobDmgPct: 0,
        /* 평타 속도(초마다 1방) — 385K 영상 실측 평균 0.6초 (v56) */
        autoInterval: 0.6,
        /* 몹 체력 넣는 방식 — v811부터 「이면 사냥터 1~112단계」만 사용 (이면 고정) */
        hpMode: 'ground', groundId: 'abyss:35',
        /* v868 — 자사 범위(자동사냥 시작 지점 0,0 기준 5~30m · 1m 단위 · 기본 5m). 2D 무대의 슬라이더가 이 값을 고칩니다 */
        autoRangeM: HUNT_AUTO_RANGE_DEFAULT
      },
      /* 디버프 — 파티가 걸어 주는 것으로 보는 보조 토글 */
      debuffOn: {},
      /* 나중에 더한 기본 ON 신식 토글을 기존 저장분에도 한 번만 켜기 위한 표시 */
      mig: {},
      /* 화면 모드 — 'raid'(단일 보스 DPS) / 'hunt'(자사계산기) */
      mode: 'raid',
      picker: { slot: -1, style: '', q: '' }
    };
  }

  function load() {
    var base = defaults();
    var raw = null;
    try { raw = global.localStorage.getItem(SAVE_KEY); } catch (e) { raw = null; }
    if (!raw) {
      /* 처음 열면 1번 프리셋을 채워 둡니다 — 바로 결과가 보이도록 */
      var p = C.presets()[0];
      if (p) { base.slots = p.slots.slice(0, 8); }
      base.castOrder = C.syncCastOrder(base.slots, [], { ultFirst: base.ultFirst !== false });
      return base;
    }
    try {
      var s = JSON.parse(raw);
      for (var k in base) {
        if (Object.prototype.hasOwnProperty.call(s, k) && s[k] != null) { base[k] = s[k]; }
      }
      if (!Array.isArray(base.slots) || base.slots.length !== 8) {
        base.slots = defaults().slots;
      }
      base.slots = base.slots.map(function (v) { return v && C.skillById(v) ? v : null; });
      /* 구버전 저장분에는 castOrder가 없습니다 — 그때는 슬롯 순서로 되돌립니다 */
      base.castOrder = Array.isArray(base.castOrder)
        ? base.castOrder.map(function (v) { return Number(v) || null; }).filter(function (v) { return v && C.skillById(v); })
        : [];
      base.enhance = (base.enhance && typeof base.enhance === 'object') ? base.enhance : {};
      base.trans = (base.trans && typeof base.trans === 'object') ? base.trans : {};
      base.tr6 = (base.tr6 && typeof base.tr6 === 'object') ? base.tr6 : {};
      base.chain = (base.chain && typeof base.chain === 'object') ? base.chain : {};
      base.hunt = (base.hunt && typeof base.hunt === 'object') ? base.hunt : {};
      var hd = defaults().hunt;
      /* 글자 칸(방식·사냥터)은 숫자 정리 전에 따로 넣어 둡니다 */
      var rawHpMode = base.hunt.hpMode;
      var rawGroundId = base.hunt.groundId;
      var rawAggroMode = base.hunt.aggroMode;
      var rawCounterMode = base.hunt.counterMode;
      var rawDodge813 = (base.hunt.dodge === null || base.hunt.dodge === undefined || base.hunt.dodge === '') ? null : base.hunt.dodge;
      for (var hk in hd) {
        if (Object.prototype.hasOwnProperty.call(hd, hk)) {
          base.hunt[hk] = Number(base.hunt[hk]) >= 0 ? Number(base.hunt[hk]) : hd[hk];
        }
      }
      /* v868 — 자사 범위: 옛 저장분에 없으면 기본 5m · 저장값은 5~30m 1m 단위로 다듬습니다 */
      base.hunt.autoRangeM = huntAutoRangeM(base.hunt.autoRangeM);
      /* v811 — 1 사냥터는 「이면 1~112단계」만 사용: 옛 직접 입력(hits)·일반 사냥터 저장분은 이면으로 안전 폴백 */
      base.hunt.hpMode = 'ground';
      base.hunt.groundId = huntAbyssSafeId(rawGroundId);
      base.hunt.maxMobs = 15; base.hunt.respawnSec = 5;
      base.hunt.mobDmg = 0;   /* 몹 1방 피해는 이면 몹 공격력·내 방어력·피해 감소로 항상 자동 계산 */
      /* v813 — 기본 공격 회피는 빈칸(null)을 유지합니다 (numeric 정리에서 null→0 이 되지 않게) */
      base.hunt.dodge = rawDodge813;
      /* v813 — 2 스펙 개편: 평타·평타 속도는 이제 스펙 값에서 자동 계산합니다.
         · 옛 기본값(치명타 적중 2,699 · 치명타 피해 20%)은 새 스펙 창 값이 아니므로 한 번 비웁니다.
         · 공격력이 적혀 있으면 옛「내 기본 평타 데미지」는 무시하고 자동 계산합니다.
         · 공격력 없이 옛 평타 값만 있는 저장분은 폴백으로 그 값을 씁니다. */
      if (!base.mig || typeof base.mig !== 'object') { base.mig = {}; }
      if (base.mig.v813 !== 1) {
        if (Number(base.hunt.critHit) === 2699) { base.hunt.critHit = 0; }
        if (Number(base.hunt.critDmgPct) === 20) { base.hunt.critDmgPct = 0; }
        if (Number(base.hunt.myAtk) > 0) { base.hunt.myAutoDmg = 0; }
        delete base.hunt.basicDmg;
        base.hunt.autoInterval = HUNT_AUTO_INTERVAL;
        base.mig.v813 = 1;
      }
      /* v54 — 「회복량 최대 체력 %」 칸은 없앴습니다(공격력 비례 자동 계산으로 대체) */
      delete base.hunt.healPct;
      /* 반격 방식은 글자값이라 숫자 정리 뒤에 되돌려 넣습니다 — 없던 저장분은 기본 「비선공」 (v53) */
      base.hunt.aggroMode = rawAggroMode === 'aggro' ? 'aggro' : 'passive';
      /* v72 — 반격 박자. 저장분에 없으면 새 기본(개별 반격), 사용자가 「평균 차감」을 골랐으면 유지 */
      base.hunt.counterMode = rawCounterMode === 'avg' ? 'avg' : 'discrete';
      /* 옛 저장값(285 등)이 남아 있어도 평타 1타 계수는 고정값으로 교정합니다 (v51) */
      base.hunt.autoCoeff = HUNT_AUTO_FIXED;
      /* v57 — 「치명타 확률」 칸 대신 「치명타 적중」. 옛 저장분에 적중(critHit)이 없으면
         기본값 2,699가 들어가고, 저장돼 있던 critPct(50)는 쓰지 않습니다 —
         확률은 매번 (적중 − 요귀 저항) × 0.1 로 다시 계산합니다. */
      /* v761 — 「기본 공격 회피」 칸. 빗나감 확률은 매번 1 − 1.8×명중÷(명중+회피) 로 다시 계산합니다.
         옛 저장분에 회피(dodge)가 없으면 null(미입력)로 둡니다 — 임의의 기본값을 넣지 않습니다 (v68). */
      /* v56 — 평타 박자를 인게임 실측 평균 0.6초로 통일. 옛 저장분에 없으면 0.6이 들어갑니다 */
      if (!(Number(base.hunt.autoInterval) > 0)) { base.hunt.autoInterval = HUNT_AUTO_INTERVAL; }
      base.hunt.autoInterval = HUNT_AUTO_INTERVAL;
      /* v56 — 단일 계산기 평타 간격도 0.6초로. 예전 기본값 「1초」가 그대로 저장된 기기는
         한 번만 0.6으로 옮깁니다(이후에 다시 1로 고치시면 그대로 남습니다) */
      if (!base.mig || typeof base.mig !== 'object') { base.mig = {}; }
      /* v74 — 자사계산기 기본 계산 시간 20분. 처음 한 번만 옮기고, 그 뒤 사용자가 고른 시간은 그대로 둡니다 */
      if (base.mig.dur20 !== 1) {
        base.hunt.duration = 1200;
        base.mig.dur20 = 1;
      }
      /* v839 — 게임에 없는 스탯 「전체 재사용 대기시간 감소」: 옛 localStorage·공유 조합의 cdReducePct 값은 무시하고 0 고정 */
      base.cdReducePct = 0;
      /* v839 — 💊 물약 비교는 클라 자료 고정값(1~4단)만 씁니다. 단계(tier 1~4)와 「자동 복용 체력 % 이하」만 저장하고,
         회복량(amt)·단위(unit)·가격(cost)은 고른 단계의 고정값으로 채웁니다.
         옛 저장분에 단계 없이 amt 만 있으면 tier 0(미선택 안내)으로 두고 오류 없이 무시합니다. */
      var rpt = (base.hunt.potion && typeof base.hunt.potion === 'object') ? base.hunt.potion : {};
      var rptTier = (Number(rpt.tier) >= 1 && Number(rpt.tier) <= 4) ? Math.floor(Number(rpt.tier)) : 0;
      var rptDef = null;
      for (var rpi = 0; rpi < POTION_TIERS.length; rpi++) { if (POTION_TIERS[rpi].t === rptTier) { rptDef = POTION_TIERS[rpi]; } }
      base.hunt.potion = {
        tier: rptTier,
        amt: rptDef ? rptDef.hp : null,
        unit: 'hp',
        cost: rptDef ? rptDef.cost : null,
        belowPct: (Number(rpt.belowPct) >= 1 && Number(rpt.belowPct) <= 99) ? Number(rpt.belowPct) : null
      };
      if (base.mig.auto06 !== 1) {
        if (Math.abs(Number(base.autoInterval) - 1) < 1e-9) { base.autoInterval = HUNT_AUTO_INTERVAL; }
        base.mig.auto06 = 1;
      }
      base.debuffOn = (base.debuffOn && typeof base.debuffOn === 'object') ? base.debuffOn : {};
      /* 무기·장비 도술 피해 — 예전 저장분에는 없으므로 없으면 0 / {} 로 읽습니다 */
      base.allDosulDmgPct = clampPct(base.allDosulDmgPct);
      base.styleDmgPct = cleanStyleDmg(base.styleDmgPct);
      base.picker = { slot: -1, style: '', q: '' };
      base.mode = (base.mode === 'hunt' || base.mode === 'kiman') ? base.mode : 'raid';
      base.castOrder = C.syncCastOrder(base.slots, base.castOrder, { ultFirst: base.ultFirst !== false });
    } catch (e) { /* 깨진 저장값은 기본값으로 */ }
    /* 저장된 신식 토글 중 지금 활성 계열이 아닌 것은 그대로 두되 화면에는 활성만 보입니다 */
    return base;
  }

  /* v865 — 지금 계산기 상태 전체(ym.dosul.v1 저장 포맷). save() 와 「내 설정 복사」가 같은 모양을 씁니다 */
  function exportState() {
    /* 평타 1타 계수는 고정값만 저장합니다 — 옛 값이 다시 기록되지 않게 (v51) */
    if (S.hunt) { S.hunt.autoCoeff = HUNT_AUTO_FIXED; }
    return {
      slots: S.slots, castOrder: S.castOrder,
      duration: S.duration, cdReducePct: 0,
      castMode: S.castMode, chargeFull: S.chargeFull, ultFirst: S.ultFirst,
      autoInterval: S.autoInterval, autoCoeff: S.autoCoeff, gap: S.gap,
      toggles: S.toggles, override: S.override,
      enhance: S.enhance, trans: S.trans, tr6: S.tr6, chain: S.chain, mig: S.mig,
      debuffOn: S.debuffOn, hunt: S.hunt,
      mode: S.mode,
      allDosulDmgPct: S.allDosulDmgPct, styleDmgPct: S.styleDmgPct, dmgIn: S.dmgIn
    };
  }

  function save(opts) {
    var json = null;
    try {
      json = JSON.stringify(exportState());
      global.localStorage.setItem(SAVE_KEY, json);
    } catch (e) { /* 저장은 선택 */ }
    if (json == null) { return; }
    if (suppressLocalSync) { return; }
    if (opts && (opts.init || opts.remote)) { return; }   /* 처음 열기 · 계정에서 불러온 값은 저장 신호가 아님 */
    syncOnLocalEdit(json);
  }

  /* ---------------------------------------------------------
     ☁ 계정 자동 저장 (v866)
     --------------------------------------------------------- */
  function syncHash(s) {
    var h = 2166136261;
    var t = String(s || '');
    for (var i = 0; i < t.length; i++) {
      h ^= t.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(36);
  }

  function readSyncMeta() {
    try {
      var raw = global.localStorage.getItem(SYNC_META_KEY);
      if (!raw) { return null; }
      var m = JSON.parse(raw);
      return (m && typeof m === 'object' && !Array.isArray(m)) ? m : null;
    } catch (e) { return null; }
  }

  function writeSyncMeta(m) {
    try {
      if (m) { global.localStorage.setItem(SYNC_META_KEY, JSON.stringify(m)); }
      else { global.localStorage.removeItem(SYNC_META_KEY); }
    } catch (e) { /* 저장 못 해도 이번 화면은 계속 */ }
  }

  function isSyncRpcMissing(err) {
    if (!err) { return false; }
    return err.code === 'PGRST202' || err.status === 404;
  }

  function renderSyncStatus() {
    if (!el.syncStatus) { return; }
    var st = sync.status;
    var text = '';
    if (st === 'loading') { text = '☁ 계정에 저장된 내 설정을 불러오는 중…'; }
    else if (st === 'pending') { text = '☁ 바뀐 설정을 계정에 저장할 준비 중…'; }
    else if (st === 'saving') { text = '☁ 계정에 저장하는 중…'; }
    else if (st === 'synced') { text = '☁ 계정에 자동 저장됨 — 다른 브라우저에서 로그인해도 그대로 불러와요'; }
    else if (st === 'local') { text = '이 기기에만 저장 중 — 계정 자동 저장은 서버 준비가 되면 켜져요'; }
    else if (st === 'error') { text = '⚠ 계정에 저장하지 못했어요 — 설정은 이 기기에 남아 있어요'; }
    el.syncStatus.textContent = text;
    el.syncStatus.classList.toggle('is-ok', st === 'synced');
    el.syncStatus.classList.toggle('is-err', st === 'error');
  }

  function cancelSyncTimer() {
    if (sync.timer) { global.clearTimeout(sync.timer); sync.timer = null; }
  }

  function scheduleSyncUpload(M, delay) {
    cancelSyncTimer();
    var wait = (delay == null) ? SYNC_DEBOUNCE_MS : delay;
    sync.timer = global.setTimeout(function () {
      sync.timer = null;
      flushSyncUpload(M);
    }, wait);
  }

  function flushSyncUpload(M) {
    cancelSyncTimer();
    if (!API.live || !API.api || typeof API.api.settingsSet !== 'function') { return Promise.resolve(); }
    if (sync.unavailable) { return Promise.resolve(); }
    if (String(API.memberId || '') !== String(M) || String(sync.memberId || '') !== String(M)) { return Promise.resolve(); }
    if (sync.inflight) { return sync.inflight; }
    var json = '';
    try { json = JSON.stringify(exportState()); } catch (e) { return Promise.resolve(); }
    var h = syncHash(json);
    if (h === sync.syncedHash) {
      sync.pending = false;
      sync.status = 'synced';
      renderSyncStatus();
      return Promise.resolve();
    }
    if (json.length > SYNC_MAX_CHARS) {
      sync.pending = false;
      sync.status = 'error';
      sync.lastError = 'too_large';
      renderSyncStatus();
      return Promise.resolve();
    }
    var sentHash = h;
    var sentState = JSON.parse(json);
    sync.status = 'saving';
    renderSyncStatus();
    var p = Promise.resolve().then(function () {
      return API.api.settingsSet(sentState);
    }).then(function (res) {
      sync.inflight = null;
      if (String(sync.memberId || '') !== String(M)) { return; }
      sync.syncedHash = sentHash;
      var nowJson = '';
      try { nowJson = JSON.stringify(exportState()); } catch (e2) { nowJson = ''; }
      var nowHash = syncHash(nowJson);
      var updatedMs = (res && res.updated_at) ? (Date.parse(res.updated_at) || Date.now()) : Date.now();
      var meta = readSyncMeta() || {};
      if (String(meta.memberId || '') !== String(M)) { meta = { memberId: M }; }
      meta.memberId = M;
      meta.syncedHash = sentHash;
      if (nowHash === sentHash) {
        meta.updatedAt = updatedMs;
        meta.hash = sentHash;
        meta.dirty = false;
        meta.syncedAt = Date.now();
        sync.pending = false;
        sync.status = 'synced';
      } else {
        /* 저장하는 사이에 또 바뀜 — 이어서 한 번 더 (디바운스) */
        meta.updatedAt = Date.now();
        meta.hash = nowHash;
        meta.dirty = true;
        sync.pending = true;
        sync.status = 'pending';
        scheduleSyncUpload(M);
      }
      writeSyncMeta(meta);
      renderSyncStatus();
    }, function (err) {
      sync.inflight = null;
      if (String(sync.memberId || '') !== String(M)) { return; }
      if (isSyncRpcMissing(err)) {
        sync.unavailable = true;
        sync.pending = false;
        sync.status = 'local';
      } else {
        sync.status = 'error';
        sync.lastError = (err && err.message) || '';
        sync.pending = true;
      }
      renderSyncStatus();
    });
    sync.inflight = p;
    return p;
  }

  /* 계산기 값이 바뀌었을 때 — 이 기기에 저장하고, 로그인 상태면 디바운스 뒤 계정에도 저장 */
  function syncOnLocalEdit(json) {
    if (!API.live || !API.memberId || !API.api || typeof API.api.settingsSet !== 'function') { return; }
    if (sync.unavailable) { return; }
    var M = String(API.memberId);
    if (!sync.memberId) { sync.memberId = M; }
    if (String(sync.memberId) !== M) { return; }
    var h = syncHash(json);
    var changed = (h !== sync.syncedHash);
    var meta = readSyncMeta() || {};
    meta.memberId = M;
    meta.updatedAt = Date.now();
    meta.hash = h;
    meta.dirty = changed;
    if (meta.syncedHash == null) { meta.syncedHash = sync.syncedHash || ''; }
    writeSyncMeta(meta);
    if (sync.status === 'loading') { return; }   /* 계정 값을 읽는 중 — 응답이 오면 최신 비교로 처리 */
    if (!changed) {
      cancelSyncTimer();
      sync.pending = false;
      sync.status = 'synced';
      renderSyncStatus();
      return;
    }
    sync.pending = true;
    sync.status = 'pending';
    renderSyncStatus();
    scheduleSyncUpload(M);
  }

  /* 계정에서 불러온 값(또는 계정이 바뀌어 비운 초기값)을 저장 신호 없이 화면에 적용 */
  function applyStateSilently(st) {
    var prev = suppressLocalSync;
    suppressLocalSync = true;
    try {
      if (st) { global.localStorage.setItem(SAVE_KEY, JSON.stringify(st)); }
      else { global.localStorage.removeItem(SAVE_KEY); }
      var next = load();
      S = next;
      S.cdReducePct = 0;
      S.opt = null;
      if (S.hunt) { S.hunt.autoCoeff = HUNT_AUTO_FIXED; }
      huntCache.key = '';
      save();
      var m = (S.mode === 'hunt' || S.mode === 'kiman') ? S.mode : 'raid';
      viewMode = '';
      setCalcMode(m);
      renderAll();
      recompute();
    } catch (e) {
      /* 적용 실패 — 화면은 그대로 둡니다 */
    } finally {
      suppressLocalSync = prev;
    }
  }

  function onDbLoaded(M, res) {
    var dbExists = !!(res && res.exists && res.state && typeof res.state === 'object' && !Array.isArray(res.state));
    var dbMs = dbExists ? (Date.parse(res.updated_at) || 0) : 0;
    var meta = readSyncMeta();
    var metaOwn = !!(meta && String(meta.memberId || '') === M);
    var localRaw = null;
    try { localRaw = global.localStorage.getItem(SAVE_KEY); } catch (e) { localRaw = null; }
    var localMs = metaOwn ? (Number(meta.updatedAt) || 0) : 0;

    if (!dbExists) {
      /* 이 계정에는 아직 저장된 값이 없습니다.
         · 이 계정 것으로 표시된 기기 저장값이 있거나
         · v866 전부터 이 기기에 남아 있던 설정이 있으면 (예전 localStorage 이관)
         → 이 계정의 첫 값으로 올립니다. 새 브라우저의 기본값은 올리지 않습니다. */
      var legacyLocal = !!(syncHadLocalOnOpen && !(meta && meta.memberId && String(meta.memberId) !== M));
      if (localRaw && (metaOwn || legacyLocal)) {
        var curHash = syncHash(localRaw);
        writeSyncMeta({ memberId: M, updatedAt: Date.now(), hash: curHash, syncedHash: '', dirty: true });
        sync.syncedHash = '';
        sync.pending = true;
        sync.status = 'pending';
        renderSyncStatus();
        flushSyncUpload(M);   /* 첫 이관 — 바로 1번 저장 */
      } else {
        var defJson = JSON.stringify(exportState());
        var defHash = syncHash(defJson);
        writeSyncMeta({ memberId: M, updatedAt: 0, hash: defHash, syncedHash: defHash, dirty: false, syncedAt: Date.now() });
        sync.syncedHash = defHash;
        sync.pending = false;
        sync.status = 'synced';
        renderSyncStatus();
      }
      return;
    }

    /* 이 기기에 저장된 값이 계정 값보다 최근(또는 아직 못 올린 변경)이면 기기 값이 이깁니다 */
    if (metaOwn && (meta.dirty === true || localMs > dbMs + 1000)) {
      sync.syncedHash = (meta && meta.syncedHash) || '';
      sync.pending = true;
      sync.status = 'pending';
      renderSyncStatus();
      scheduleSyncUpload(M, 0);
      return;
    }

    /* 계정 값이 최신(또는 처음 보는 브라우저 · 예전 로컬 값) → 계정 값을 화면에 바로 적용 */
    var st = null;
    try { st = sanitizeImportedState(res.state); } catch (e) { st = null; }
    if (!st) {
      sync.status = 'error';
      sync.lastError = 'bad_state';
      renderSyncStatus();
      return;
    }
    applyStateSilently(st);
    var appliedJson = null;
    try { appliedJson = global.localStorage.getItem(SAVE_KEY); } catch (e) { appliedJson = null; }
    var appliedHash = syncHash(appliedJson || JSON.stringify(exportState()));
    sync.syncedHash = appliedHash;
    sync.pending = false;
    sync.status = 'synced';
    writeSyncMeta({ memberId: M, updatedAt: dbMs || Date.now(), hash: appliedHash, syncedHash: appliedHash, dirty: false, syncedAt: Date.now() });
    renderSyncStatus();
  }

  function startSyncForMember(M) {
    var key = String(M);
    if (sync.loadedFor === key) {
      /* 이번 화면에서는 이미 1번 불러왔습니다 — 다시 조회하지 않고, 못 보낸 저장만 이어서 보냅니다 */
      if (sync.pending && !sync.inflight && !sync.unavailable && String(sync.memberId) === key) {
        scheduleSyncUpload(key);
      }
      renderSyncStatus();
      return;
    }
    cancelSyncTimer();
    sync.loadedFor = key;
    sync.memberId = key;
    sync.unavailable = false;
    sync.lastError = '';

    var meta = readSyncMeta();
    if (meta && meta.memberId && String(meta.memberId) !== key) {
      /* 이 브라우저에 남은 설정이 다른 계정 것 — 이 계정에 섞지 않도록 지우고 기본값에서 시작 */
      syncHadLocalOnOpen = false;
      writeSyncMeta(null);
      sync.syncedHash = null;
      applyStateSilently(null);
    }

    sync.status = 'loading';
    sync.pending = false;
    renderSyncStatus();
    var getter = (API.api && API.api.settingsGet);
    if (typeof getter !== 'function') {
      sync.status = 'local';
      renderSyncStatus();
      return;
    }
    Promise.resolve().then(function () { return getter(); }).then(function (res) {
      if (String(sync.memberId || '') !== key) { return; }
      onDbLoaded(key, res);
    }, function (err) {
      if (String(sync.memberId || '') !== key) { return; }
      if (isSyncRpcMissing(err)) {
        sync.unavailable = true;
        sync.status = 'local';
      } else {
        sync.status = 'error';
        sync.lastError = (err && err.message) || '';
      }
      renderSyncStatus();
    });
  }

  function syncBindGlobal() {
    if (sync.bound) { return; }
    sync.bound = true;
    var flushIfPending = function () {
      if (sync.pending && sync.memberId && !sync.inflight && !sync.unavailable) {
        flushSyncUpload(sync.memberId);
      }
    };
    if (document && document.addEventListener) {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') { flushIfPending(); }
      });
    }
    if (global.addEventListener) {
      global.addEventListener('pagehide', flushIfPending);
    }
  }

  /* 로그아웃 전에 남은 저장을 한 번에 보내고 계정 표시를 뗍니다 — 다음 계정에 섞이지 않게 */
  function detachAccount() {
    var M = sync.memberId;
    var done = function () {
      cancelSyncTimer();
      sync.memberId = null;
      sync.loadedFor = null;
      sync.inflight = null;
      sync.pending = false;
      sync.status = 'off';
      sync.unavailable = false;
      suppressLocalSync = false;
      S = null;
      if (el.syncStatus) { el.syncStatus.textContent = ''; el.syncStatus.classList.remove('is-ok', 'is-err'); }
    };
    if (!M || !sync.pending || sync.unavailable) { done(); return Promise.resolve(); }
    var p = flushSyncUpload(M);
    return Promise.race([
      Promise.resolve(p).then(done, done),
      new Promise(function (resolve) { global.setTimeout(function () { done(); resolve(); }, 2500); })
    ]);
  }

  /* v980 — 미리보기(html.ui2 전용) 판정: 활성 신식 토글은 체크박스 없이 항상 자동 적용 */
  function isUi2() { return !!(global.document && global.document.documentElement && global.document.documentElement.classList.contains('ui2')); }
  function autoToggles() {
    var out = {};
    C.sinStyles(S.slots).forEach(function (s) {
      var st = s.style;
      out[st.key] = (st.toggles || []).filter(function (t) { return !t.defOff; }).map(function (t) { return t.id; });
    });
    return out;
  }

  /* 기본값: 신식이 활성되면 그 계열 신식 효과 토글을 자동으로 켭니다
     (게임에서 3개를 넣으면 신식이 열리는 것과 같게) */
  function syncToggles() {
    var sin = C.sinStyles(S.slots);
    var active = {};
    sin.forEach(function (s) { active[s.key] = true; });
    if (!S.mig) { S.mig = {}; }
    C.styles().forEach(function (st) {
      if (!active[st.key]) { return; }
      /* v980 — 미리보기(html.ui2 전용): 신식 토글은 체크박스 없이 항상 자동 적용.
         defOff(조건부 — 연타 「보스에게 주는 피해 +20% (보스전에서만…)」)만 빼고 모두 켬.
         저장된 S.toggles 가 빈 배열·옛 목록이어도 매번 다시 채워 체크 표시와 계산이 어긋나지 않게 합니다. */
      if (isUi2()) {
        S.toggles[st.key] = st.toggles.filter(function (t) { return !t.defOff; })
          .map(function (t) { return t.id; });
        return;
      }
      if (!S.toggles[st.key]) {
        S.toggles[st.key] = st.toggles.filter(function (t) { return !t.defOff; })
          .map(function (t) { return t.id; });
      }
      /* 나중에 더한 「기본 ON」 토글(저격 연속 조준처럼)은 기존 저장분에도
         한 번만 켭니다 — 사용자가 끄면 그 뒤로는 다시 켜지 않습니다. */
      st.toggles.forEach(function (t) {
        if (!t.defOn || S.mig[t.id]) { return; }
        S.mig[t.id] = 1;
        if (S.toggles[st.key].indexOf(t.id) < 0) { S.toggles[st.key].push(t.id); }
      });
    });
  }

  /* 장착 칸(slots)에 맞춰 사용 순서를 정리합니다 — 다른 도술의 순서는 최대한 그대로 둡니다 */
  function syncOrder() {
    S.castOrder = C.syncCastOrder(S.slots, S.castOrder, { ultFirst: S.ultFirst !== false });
  }

  function config() {
    return {
      slots: S.slots,
      castOrder: S.castOrder,
      duration: S.duration,
      cdReducePct: 0,   /* v839 — 전역 쿨감은 게임에 없는 스탯이라 항상 0 */
      castMode: S.castMode,
      chargeFull: S.chargeFull,
      ultFirst: S.ultFirst,
      autoInterval: S.autoInterval,
      autoCoeff: S.autoCoeff,
      gap: S.gap,
      toggles: isUi2() ? autoToggles() : S.toggles,
      override: S.override,
      enhance: S.enhance,
      trans: S.trans,
      tr6: S.tr6,
      chain: S.chain,
      allDosulDmgPct: S.allDosulDmgPct,
      styleDmgPct: S.styleDmgPct,
      debuffOn: S.debuffOn
    };
  }

  /* 🏹 사냥터 계산 조건 — 몹 체력·젠·치명타·평타 계수 */
  function huntConfig() {
    var h = S.hunt || defaults().hunt;
    var base = config();
    base.duration = Number(h.duration) || 1200;
    /* 몹 체력 넣는 방식 — 「사냥터 선택」이면 실제 몹 체력 ÷ 내 평타로 몇 방인지 만들어 넘깁니다 */
    var gh = (h.hpMode === 'ground') ? huntGroundHits(h) : null;
    base.killHits = gh ? gh.hits : Number(h.killHits);
    base.groundInfo = gh ? {
      id: gh.ground.id, name: gh.ground.name, region: gh.ground.region,
      cp: gh.ground.cp, hp: gh.ground.hp, hpMin: gh.ground.hpMin, hpMax: gh.ground.hpMax,
      auto: gh.auto, hits: Math.round(gh.hits * 100) / 100
    } : null;
    base.maxMobs = Number(h.maxMobs);
    base.respawnSec = Number(h.respawnSec);
    /* 저장값과 상관없이 고정값 — 옛 기기의 285가 새 기본값을 덮어쓰지 않게 (v51) */
    base.huntAutoCoeff = HUNT_AUTO_FIXED;
    /* 치명타 — 적중·저항에서 확률을 계산해 엔진에 넘깁니다 (v57)
       화면·힌트·결과 표기가 같은 값을 쓰도록 S.hunt.critPct 에도 적어 둡니다 */
    var crit = huntCritInfo(h);
    base.critPct = crit.pct;
    if (S.hunt) { S.hunt.critPct = crit.pct; }
    /* 회피 — 정확도에서 빗나감 확률을 계산해 엔진에 넘깁니다 (v67)
       화면·힌트·결과 표기가 같은 값을 쓰도록 S.hunt.dodgePct 에도 적어 둡니다 */
    var dodge = huntDodgeInfo(h);
    base.dodgePct = dodge.pct;
    if (S.hunt) { S.hunt.dodgePct = dodge.pct; }
    base.critDmgPct = Number(h.critDmgPct);
    base.maxHp = Number(h.maxHp) || 0;
    /* v810 — 몹 1방 피해: 직접 입력 우선, 비어 있으면 이면 단계 + 내 방어력으로 자동 계산 */
    base.mobDmg = huntMobDmgInfo(h).used;
    base.takenReducePct = huntTakenReduceInfo().pct;
    base.mobAtkInterval = Number(h.mobAtkInterval) || 2;
    /* 몹 반격 방식 — 기본 「비선공 (때린 몹만)」 (v53) · v811 이면 93단계부터 자동 선공형 */
    base.aggroMode = (huntStageNum(h) >= ABYSS_AGGRO_FROM) ? 'aggro' : 'passive';
    base.counterMode = h.counterMode === 'avg' ? 'avg' : 'discrete';
    base.healAtPct = Number(h.healAtPct);
    /* 헌신 회복량 — 내 공격력 × 그 도술의 강화 단계별 % (v54) */
    base.myAtk = Number(h.myAtk) || 0;
    base.myAutoDmg = Number(h.myAutoDmg) || 0;
    /* v813 — 일반 요괴 피해 증가(%)는 평타 1타 자동 계산(huntBasicHit)에 이미 들어갑니다.
       엔진에 또 넘기면 두 번 곱해지므로 0으로 둡니다(도술도 평타 1타와의 비율로 계산돼 같은 배율을 이미 탑니다). */
    base.normalMobDmgPct = 0;
    /* v814 — 속성 피해 증가 (사냥터 4종 몹 속성 비율 가중 기대 배수) */
    base.attrMult = huntAttrInfo(h).mul;
    /* 평타 속도 — 클라 기본 공격 cd 0.6초 고정 (v813) */
    base.autoInterval = HUNT_AUTO_INTERVAL;
    /* 사냥터를 골랐을 때는 자동 계산 평타(없으면 예시 2,475)를 결과에 남깁니다 */
    if (gh) { base.myAutoDmg = gh.auto; }
    else { base.myAutoDmg = huntAutoUsed(h); }
    base.hpRegen = Number(h.hpRegen) || 0;
    return base;
  }

  /* ---------------------------------------------------------
     뼈대
     --------------------------------------------------------- */
  function buildShell() {
    var body = el.body;
    if (!body) { return; }
    body.innerHTML = [
      /* v55 — 실시간 고정 요약 바. #screen-dosul 이 스크롤 컨테이너라 여기에 sticky 로 붙습니다 */
      '<div class="ds-sticky" id="ds-sticky" role="button" tabindex="0" data-ds-sticky="1"',
      ' aria-label="실시간 요약 — 누르면 계산 결과로 이동">',
      '  <div class="ds-sticky__in" id="ds-sticky-in"></div>',
      '</div>',

      '<div class="ds-head">',
      '  <h2 class="ds-head__title"><svg class="ds-head__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="M20 4v5.1L11.3 17.8H6.9v-4.4L15.6 4.7z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
      '<path d="M4.3 19.7 8 16M3.5 15.3l5.2 5.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>' +
      '계산기</h2>',
      '  <p class="ds-head__sub">전투 계산을 모드별로 따로 봅니다</p>',
      '</div>',

      '<div class="ds-lead">',
      '  <p>도술마다 <b>쿨타임</b>과 <b>시전시간</b>이 달라서, 쿨이 비면 <b>평타</b>를 칩니다.',
      '  아래 8칸을 채우면 <b>평타 치는 빈 시간</b>과 <b>초당 피해</b>를 바로 계산합니다.</p>',
      '</div>',

      '<div class="ds-mode" role="tablist" aria-label="계산 모드">',
      '  <button type="button" class="ds-mode__btn" role="tab" data-calc-mode="raid"><b>단일 보스 DPS</b><em>' + (isUi2() ? '<span>레이드 · 보스</span> <span>한 마리</span>' : '레이드 · 보스 한 마리') + '</em></button>',
      '  <button type="button" class="ds-mode__btn" role="tab" data-calc-mode="hunt"><b>자사계산기</b><em>' + (isUi2() ? '<span>자동사냥</span> <span>분당 마릿수</span>' : '자동사냥 · 분당 마릿수') + '</em></button>',
      '  <button type="button" class="ds-mode__btn" role="tab" data-calc-mode="kiman"><b>기만계산기</b><em>신식 3회째 순서</em></button>',
      '</div>',

      /* v808 — 자사계산기 모드: 1 사냥터 → 2 스펙 → 3 도술 → 4 결과 (본문 순서 고정)
         v822 — 3 도술 묶음 제목 아래에 3-1 추천 도술 · 3-2 문파 공유 · 3-3 장착 8칸 · 3-4 사용 순서 · 3-5 강화·돌파 */
      '<div class="ds-grouphead" id="ds-dosul-group">',
      '  <span class="ds-sec__num" id="ds-dosul-group-num">3</span>',
      '  <div class="ds-grouphead__t"><h3>도술</h3><em>3-1 추천 도술 · 3-2 문파 공유 · 3-3 장착 8칸 · 3-4 사용 순서 · 3-5 강화·돌파</em></div>',
      '</div>',

      '<section class="ds-sec ds-sec--gold" id="ds-presets-sec">',
      '  <div class="ds-sec__head"><span class="ds-sec__num" id="ds-presets-num">1</span><h3>인기 프리셋</h3><button type="button" class="ds-link" data-act="clear">전부 비우기</button></div>',
      '  <p class="ds-sec__sub">실제 공략에서 쓰는 조합 — 누르면 8칸이 한 번에 채워집니다.</p>',
      '  <div class="ds-presets" id="ds-presets"></div>',
      '</section>',

      '<section class="ds-sec ds-sec--rose ds-shared" id="ds-shared">',
      '  <div class="ds-sec__head"><span class="ds-sec__num" id="ds-shared-num">2</span><h3>문파 공유 조합</h3><span class="ds-hint" id="ds-shared-hint">눌러서 불러오기</span></div>',
      '  <p class="ds-sec__sub">문파원이 올린 조합을 눌러 그대로 불러옵니다. 강화·돌파·자사 설정까지 함께 저장됩니다.</p>',
      '  <div class="ds-shared__list" id="ds-shared-list"></div>',
      '</section>',

      '<section class="ds-sec" id="ds-slots-sec">',
      '  <div class="ds-sec__head"><span class="ds-sec__num" id="ds-slots-num">3</span><h3>도술 장착 8칸</h3><span class="ds-hint">칸을 누르면 도술을 고릅니다</span></div>',
      '  <p class="ds-sec__sub">게임의 도술 칸과 같습니다. <b>기본 1~5칸</b>에 같은 계열 3개가 들어가면 그 계열 <b>신식·궁극기(R)</b>가 열립니다.</p>',
      '  <div class="ds-slots" id="ds-slots"></div>',
      '  <div class="ds-subhead"><b>신식 · 궁극기</b></div>',
      '  <div class="ds-sin" id="ds-sin"></div>',
      '</section>',

      '<section class="ds-sec ds-sec--order" id="ds-order-sec">',
      '  <div class="ds-sec__head"><span class="ds-sec__num" id="ds-order-num">4</span><h3>사용 순서 설정</h3><span class="ds-hint" id="ds-order-hint">시전 · DPS 계산 순서</span></div>',
      '  <p class="ds-sec__sub">전투에서 도술이 나가는 순서입니다. <b>장착 칸과 따로</b> 정해서, 신식 조건은 그대로 두고 <b>원하는 순서</b>로 바꿀 수 있습니다. 궁극기(R)도 원하는 자리에 놓을 수 있어요.</p>',
      '  <div class="ds-order" id="ds-order"></div>',
      '</section>',

      /* v822 — 「3 도술」 안에 계열 강화(Lv) · 도술별 돌파(0~6돌)를 컴팩트 그리드/칩으로 복원.
         「내 스펙 조정」은 2 스펙에 합쳐져 있어 다시 켜지 않습니다. */
      '<section class="ds-sec ds-sec--gold ds-dosul-enh" id="ds-enhance-sec">',
      '  <div class="ds-sec__head"><span class="ds-sec__num" id="ds-enhance-num">3-5</span><h3>강화 · 돌파</h3><span class="ds-hint" id="ds-enh-sum">강화 0계열 · 돌파 0개</span></div>',
      '  <p class="ds-sec__sub">계열 <b>강화</b>는 한 계열을 올리면 그 계열 도술이 모두 함께 오르고, <b>돌파</b>는 도술 하나씩(단계마다 피해 +3% · 쿨 -1.5%) 오릅니다. <b>특별</b> 도술은 6돌파에서 [돌파 효과]가 열립니다.</p>',
      '  <div class="ds-enh-wrap ds-enh-wrap--compact" id="ds-enhance"></div>',
      '</section>',

      '<section class="ds-sec ds-sec--result" id="ds-result-sec">',
      '  <div class="ds-sec__head"><span class="ds-sec__num" id="ds-result-num">5</span><h3>계산 결과</h3>',
      '    <div class="ds-segs ds-dur-quick" id="ds-dur-quick" role="group" aria-label="전투 시간 빠른 전환"></div>',
      '  </div>',
      '  <p class="ds-sec__sub ds-dur-quick__note">전투 시간 <b>1분(60초) · 2분(120초) · 5분(300초)</b> — 5분으로 보면 기만처럼 편차가 큰 신식의 평균과 60초 쿨 궁극기의 여러 번 발동을 한눈에 볼 수 있습니다.</p>',
      '  <div class="ds-result" id="ds-result"></div>',
      '</section>',

      /* v808 — 1 사냥터(사냥터 선택·몹 조건) / 2 스펙(내 캐릭터 스펙) / (3 도술) / 4 결과 */
      '<section class="ds-sec ds-sec--hunt" id="ds-hunt-ground-sec">',
      '  <div class="ds-sec__head"><span class="ds-sec__num" id="ds-hunt-ground-num">1</span><h3>사냥터</h3><span class="ds-hint">이면 1~112단계</span></div>',
      '  <p class="ds-sec__sub">사냥할 <b>이면 사냥터(1~112단계)</b>를 고르면 몹 체력·치명타 저항·공격 정확도·공격력이 자동으로 들어가고, <b>🏹 2D 시뮬레이션</b>과 수익·드랍템 카드도 같은 단계로 돌아갑니다.</p>',
      '  <div class="ds-hunt" id="ds-hunt-ground"></div>',
      '</section>',

      '<section class="ds-sec ds-sec--hunt" id="ds-hunt-spec-sec">',
      '  <div class="ds-sec__head"><span class="ds-sec__num" id="ds-hunt-spec-num">2</span><h3>스펙</h3><span class="ds-hint">내 캐릭터 스펙</span></div>',
      '  <p class="ds-sec__sub">게임 <b>상세 스펙 창</b> 수치만 적으면 <b>평타·치명타·몹 1방</b>까지 자동 계산됩니다.</p>',
      /* v865 — 내 설정 복사 · 설정 불러오기 (폰↔PC · 공유용). 2 스펙 상단, 한지 톤 기존 버튼 스타일 그대로 */
      '<div class="ds-io" id="ds-settings-io" role="group" aria-label="내 설정 복사 · 설정 불러오기">',
      '  <button type="button" class="ds-io__btn ds-io__btn--copy" data-act="settings-copy">📋 내 설정 복사</button>',
      '  <button type="button" class="ds-io__btn ds-io__btn--load" data-act="settings-import-open">📥 설정 불러오기</button>',
      '  <p class="ds-io__status" id="ds-io-status" role="status" aria-live="polite"></p>',
      '  <p class="ds-sync" id="ds-sync-status" role="status" aria-live="polite"></p>',
      '</div>',
      '  <div class="ds-hunt" id="ds-hunt"></div>',
      '</section>',

      '<section class="ds-sec ds-sec--hunt" id="ds-hunt-sec">',
      '  <div class="ds-sec__head"><span class="ds-sec__num" id="ds-hunt-num">4</span><h3>결과</h3><span class="ds-hint" id="ds-hunt-hint"></span></div>',
      '  <p class="ds-sec__sub">입력한 <b>사냥터</b>와 <b>내 스펙</b>, <b>도술 설정</b>으로 <b>분당 몇 마리</b> 잡는지, 얼마나 버티는지 계산한 결과입니다.</p>',
      '  <div class="ds-hunt__out" id="ds-hunt-out"></div>',
      '</section>',

      /* v808 — 🏹 2D 자사 시뮬레이션: 본문을 밀지 않고 상단 고정 바 바로 아래에서 펼쳐지는 오버레이 드로어
         · 본문 순서는 1 사냥터 → 2 스펙 → 3 도술 → 4 결과 로 항상 고정 (열고 닫아도 본문이 움직이지 않음)
         · 바깥 딤(#ds-h2d-dim)을 누르거나 헤더의 「접기」 · 고정 바의 「🏹 2D 접기」로 닫습니다 */
      '<div class="ds-h2d-dim" id="ds-h2d-dim" data-ds-2d-close="1" aria-hidden="true"></div>',
      '<section class="ds-h2d-drawer" id="ds-hunt2d-sec" aria-label="2D 자사 시뮬레이션">',
      '  <div class="ds-h2d-drawer__head">',
      '    <h3 class="ds-h2d-drawer__title">🏹 2D 자사 시뮬레이션</h3>',
      '    <span class="ds-h2d-drawer__hint">1 사냥터의 이면 단계 연동</span>',
      '    <button type="button" class="ds-link ds-hunt2d-fold" id="ds-hunt2d-close" data-ds-2d-toggle="1">접기 ▴</button>',
      '  </div>',
      '  <div class="ds-h2d-drawer__scroll" id="ds-h2d-scroll">',
      '    <div id="ds-hunt2d" class="h2d"></div>',
      '  </div>',
      '</section>',

      '<section class="ds-sec ds-sec--rose km" id="km-sec">',
      '  <div class="ds-sec__head"><h3>기만 신식 순서 찾기</h3><span class="ds-hint">3회째 신식 쿨 -50%</span></div>',
      '  <div class="km-body" id="km-body"></div>',
      '</section>',

      '<p class="ds-credit">' + esc((global.YM_DOSUL_ICONS && global.YM_DOSUL_ICONS.credit) ||
        '도술 아이콘의 저작권은 「도깨비의 세계」에 있으며, 권리자 요청 시 즉시 삭제될 수 있습니다.') + '</p>',

      '<div class="ds-share" id="ds-share" hidden>',
      '  <div class="ds-share__panel" role="dialog" aria-modal="true" aria-labelledby="ds-share-title">',
      '    <p class="ds-share__head" id="ds-share-title">💾 이 조합 문파에 공유하기</p>',
      '    <label class="ds-share__field"><span>조합 이름</span>',
      '      <input type="text" id="ds-share-name" maxlength="40" placeholder="예: 사냥용 파멸3 주술3"></label>',
      '    <label class="ds-share__field"><span>메모 (선택)</span>',
      '      <input type="text" id="ds-share-memo" maxlength="200" placeholder="예: 무과금 · 쿨감 10%"></label>',
      '    <p class="ds-share__sum" id="ds-share-sum"></p>',
      '    <p class="ds-share__note" id="ds-share-note"></p>',
      '    <div class="ds-share__acts">',
      '      <button type="button" class="ds-btn" data-act="share-cancel">취소</button>',
      '      <button type="button" class="ds-btn ds-btn--accent" data-act="share-save">저장</button>',
      '    </div>',
      '  </div>',
      '</div>',

      /* v865 — 설정 불러오기 창 · 클립보드 복사 실패 시 수동 복사 창 */
      '<div class="ds-share ds-io-modal" id="ds-import" hidden>',
      '  <div class="ds-share__panel" role="dialog" aria-modal="true" aria-labelledby="ds-import-title">',
      '    <p class="ds-share__head" id="ds-import-title">📥 설정 불러오기</p>',
      '    <p class="ds-share__note">「내 설정 복사」로 복사한 문자열을 붙여넣으면 <b>스펙 · 무기 · 사냥터 · 물약 · 도술 8칸 · 강화 · 돌파 · 신식 토글</b>이 한 번에 바뀝니다.</p>',
      '    <label class="ds-share__field"><span>설정 문자열</span>',
      '      <textarea id="ds-import-text" class="ds-io-text" rows="5" spellcheck="false" autocomplete="off" placeholder="여기에 붙여넣기"></textarea></label>',
      '    <p class="ds-share__note ds-io-msg" id="ds-import-msg" role="status" aria-live="polite"></p>',
      '    <div class="ds-share__acts">',
      '      <button type="button" class="ds-btn" data-act="import-cancel">취소</button>',
      '      <button type="button" class="ds-btn ds-btn--accent" data-act="import-apply">적용</button>',
      '    </div>',
      '  </div>',
      '</div>',
      '<div class="ds-share ds-io-modal" id="ds-export" hidden>',
      '  <div class="ds-share__panel" role="dialog" aria-modal="true" aria-labelledby="ds-export-title">',
      '    <p class="ds-share__head" id="ds-export-title">📋 내 설정 복사</p>',
      '    <p class="ds-share__note" id="ds-export-note">클립보드에 바로 복사하지 못했어요. 아래 글을 길게 눌러 <b>전체 선택</b>한 뒤 복사해 주세요.</p>',
      '    <label class="ds-share__field"><span>설정 문자열</span>',
      '      <textarea id="ds-export-text" class="ds-io-text" rows="5" readonly spellcheck="false"></textarea></label>',
      '    <div class="ds-share__acts">',
      '      <button type="button" class="ds-btn" data-act="export-cancel">닫기</button>',
      '      <button type="button" class="ds-btn ds-btn--accent" data-act="export-select">전체 선택</button>',
      '    </div>',
      '  </div>',
      '</div>',

      '<section class="ds-picker" id="ds-picker" hidden>',
      '  <div class="ds-picker__head">',
      '    <strong id="ds-picker-title">1번 칸에 넣을 도술</strong>',
      '    <button type="button" class="ds-picker__close" data-act="picker-close">닫기</button>',
      '  </div>',
      '  <div class="ds-picker__filters" id="ds-picker-filters"></div>',
      '  <label class="ds-picker__search"><input type="search" id="ds-picker-q" placeholder="도술 이름 검색" autocomplete="off"></label>',
      '  <div class="ds-picker__list" id="ds-picker-list"></div>',
      '</section>'
    ].join('\n');

    el.presets = $('#ds-presets');
    el.slots = $('#ds-slots');
    el.order = $('#ds-order');
    el.orderHint = $('#ds-order-hint');
    el.sin = $('#ds-sin');
    el.enhance = $('#ds-enhance');
    el.enhSum = $('#ds-enh-sum');
    el.tuneSum = $('#ds-tune-sum');
    el.tuneBody = $('#ds-tune-body');
    el.result = $('#ds-result');
    el.durQuick = $('#ds-dur-quick');
    el.hunt = $('#ds-hunt');
    el.huntGround = $('#ds-hunt-ground');
    el.huntHint = $('#ds-hunt-hint');
    el.sticky = $('#ds-sticky');
    el.stickyIn = $('#ds-sticky-in');
    el.shared = $('#ds-shared-list');
    el.sharedHint = $('#ds-shared-hint');
    el.shareBox = $('#ds-share');
    el.shareName = $('#ds-share-name');
    el.shareMemo = $('#ds-share-memo');
    el.shareSum = $('#ds-share-sum');
    el.shareNote = $('#ds-share-note');
    el.ioStatus = $('#ds-io-status');
    el.syncStatus = $('#ds-sync-status');
    el.importBox = $('#ds-import');
    el.importText = $('#ds-import-text');
    el.importMsg = $('#ds-import-msg');
    el.exportBox = $('#ds-export');
    el.exportText = $('#ds-export-text');
    el.picker = $('#ds-picker');
    el.pickerTitle = $('#ds-picker-title');
    el.pickerFilters = $('#ds-picker-filters');
    el.pickerQ = $('#ds-picker-q');
    el.pickerList = $('#ds-picker-list');
    if (global.YM_KIMAN && global.YM_KIMAN.mount) { global.YM_KIMAN.mount($('#km-body')); }
  }

  /* ---------------------------------------------------------
     프리셋
     --------------------------------------------------------- */
  function renderPresets() {
    var html = C.presets().map(function (p) {
      var names = p.slots.map(function (id) {
        var sk = C.skillById(id);
        return sk ? sk.n : '';
      }).filter(Boolean);
      var same = p.slots.join(',') === S.slots.join(',');
      return '<button type="button" class="ds-preset' + (same ? ' is-on' : '') + '" data-preset="' + esc(p.id) + '">' +
        '<strong>' + esc(p.name) + '</strong>' +
        '<span>' + esc(names.slice(0, 4).join(' · ')) + (names.length > 4 ? ' 외 ' + (names.length - 4) + '개' : '') + '</span>' +
        '<em>' + esc(p.note) + '</em>' +
        '</button>';
    }).join('');
    el.presets.innerHTML = html;
  }

  /* ---------------------------------------------------------
     슬롯
     --------------------------------------------------------- */
  function renderSlots() {
    var html = S.slots.map(function (id, i) {
      var sk = id ? C.skillById(id) : null;
      var basic = i < 5;
      var cls = 'ds-slot' + (sk ? ' is-filled' : ' is-empty') + (basic ? '' : ' is-extra');
      if (!sk) {
        return '<button type="button" class="' + cls + '" data-slot="' + i + '">' +
          '<span class="ds-slot__no">' + (i + 1) + '</span>' +
          '<span class="ds-slot__name">+ 도술 넣기</span>' +
          '<span class="ds-slot__meta">' + (basic ? '기본 칸' : '추가 칸') + '</span>' +
          '</button>';
      }
      return '<div class="' + cls + '" data-slot="' + i + '" style="--ds-style:' + C.styleColor(sk.st) + '">' +
        '<button type="button" class="ds-slot__hit" data-slot="' + i + '">' +
        '<span class="ds-slot__iconwrap">' +
        ico(sk.id, 'ds-ico--slot', 38) +
        '<span class="ds-slot__no">' + (i + 1) + '</span>' +
        '</span>' +
        '<span class="ds-slot__body">' +
        '<span class="ds-slot__name">' + esc(sk.n) + chainBadge(sk.id) + '</span>' +
        '<span class="ds-slot__meta">' + gradeBadge(sk.id, { specialOnly: true }) +
        esc(C.styleName(sk.st)) + ' · ' + num(sk.cd) + '초 · ' + num(sk.ct, 2) + '초</span>' +
        '</span>' +
        '</button>' +
        '</div>';
    }).join('');
    el.slots.innerHTML = html;
  }

  /* ---------------------------------------------------------
     신식 · 궁극기
     --------------------------------------------------------- */
  function renderSin() {
    syncToggles();
    var sin = C.sinStyles(S.slots);
    var counts = C.styleCounts(S.slots);
    var chips = C.styles().map(function (st) {
      var c = counts[st.key] || 0;
      if (!c) { return ''; }
      var on = c >= 3;
      return '<span class="ds-sinchip' + (on ? ' is-on' : '') + '" style="--ds-style:' + st.color + '">' +
        esc(st.name) + ' ' + c + '개' + (on ? ' · 신식' : ' <em>/3</em>') + '</span>';
    }).join('');

    var ui2 = isUi2();
    var active = sin.map(function (s) {
      var st = s.style;
      var ult = C.skillById(st.ult);
      var toggles = st.toggles.map(function (t) {
        var has = Object.keys(t.fx || {}).length > 0;
        /* v980 — 미리보기(html.ui2 전용): 체크박스 없이 ✔ 정적 줄 (신식 효과는 항상 자동 적용, defOff 조건부만 ◇) */
        if (ui2) {
          var auto = !t.defOff;
          return '<div class="ds-tgl ds-tgl--auto' + (auto ? '' : ' is-cond') + (has ? '' : ' is-info') + '">' +
            '<span class="ds-tgl__mk" aria-hidden="true">' + (auto ? '✔' : '◇') + '</span>' +
            '<span>' + esc(t.label) + (auto ? '' : ' <em class="ds-tgl__cond">조건부 · 해당 전투에서만</em>') + '</span></div>';
        }
        var on = (S.toggles[st.key] || []).indexOf(t.id) >= 0;
        return '<label class="ds-tgl' + (has ? '' : ' is-info') + '">' +
          '<input type="checkbox" data-toggle="' + esc(st.key) + ':' + esc(t.id) + '"' + (on ? ' checked' : '') + '>' +
          '<span>' + esc(t.label) + '</span></label>';
      }).join('');
      return '<div class="ds-sinon" style="--ds-style:' + st.color + '">' +
        '<p class="ds-sinon__head"><span class="ds-sinon__name">' +
        ico(ult ? ult.id : st.ult, 'ds-ico--ult', 28) +
        '<b class="ds-sinon__title">' + esc(st.name) + ' 신식</b></span>' +
        '<span>궁극기 <b class="ds-sinon__ult">' + esc(ult ? ult.n : '') + '</b> 자동 장착 · ' + num(ult ? ult.cd : 0) + '초 · 자리는 ④에서</span></p>' +
        '<p class="ds-sinon__mech">' + esc(st.mech.join(' ')) + '</p>' +
        (ui2 ? '<p class="ds-sinon__auto"><span aria-hidden="true">✔</span> 신식 효과 자동 적용 — 체크하지 않아도 계산에 들어가요</p>' : '') +
        '<div class="ds-tgls">' + toggles + '</div>' +
        '</div>';
    }).join('');

    el.sin.innerHTML = '<div class="ds-sinchips">' + chips + '</div>' +
      (active || '<p class="ds-sin__empty">기본 1~5번 칸에 <b>같은 계열 3개</b>를 넣으면 그 계열 <b>신식</b>과 <b>궁극기(R)</b>가 자동으로 켜집니다.</p>');
  }

  /* ---------------------------------------------------------
     사용 순서 설정 (시전 · DPS 계산 순서)
     · 장착 칸과 별개인 castOrder 를 그립니다. 게임의 「사용 순서 설정」 화면처럼
       1번 → 2번 → … 순서로 늘어놓고 ▲/▼ 로 자리를 바꿉니다(궁극기 R 포함).
     --------------------------------------------------------- */
  var ordSel = null; /* 화면에서만 쓰는 선택값 (저장·계산과 무관) */
  function renderOrder() {
    if (!el.order) { return; }
    syncOrder();
    if (el.orderHint) {
      el.orderHint.textContent = S.castOrder.length
        ? (S.castOrder.length + '개 · ◀▶로 옮기기')
        : '시전 · DPS 계산 순서';
    }
    if (!S.castOrder.length) {
      el.order.innerHTML = '<p class="ds-ord__empty">도술을 장착하면 여기에 <b>사용 순서</b>가 나옵니다. ' +
        '신식이 열리면 <b>궁극기(R)</b>도 함께 들어옵니다.</p>';
      return;
    }
    if (ordSel != null && S.castOrder.indexOf(ordSel) < 0) { ordSel = null; }
    var n = S.castOrder.length;
    var icons = S.castOrder.map(function (id, i) {
      var sk = C.skillById(id);
      if (!sk) { return ''; }
      var isUlt = sk.k === 'ult';
      return '<span class="ds-oi__cell">' +
        '<button type="button" class="ds-oi' + (isUlt ? ' is-ult' : '') + (id === ordSel ? ' is-sel' : '') + '" data-ord-pick="' + sk.id + '"' +
        ' aria-pressed="' + (id === ordSel ? 'true' : 'false') + '" aria-label="' + (i + 1) + '번째 ' + esc(sk.n) + '" style="--ds-style:' + C.styleColor(sk.st) + '">' +
        ico(sk.id, 'ds-ico--oi', 40) +
        '<b class="ds-oi__no">' + (i + 1) + '</b>' + (isUlt ? '<em class="ds-oi__r">R</em>' : '') +
        '</button>' +
        (i < n - 1 ? '<i class="ds-oi__gt" aria-hidden="true">&gt;</i>' : '') +
        '</span>';
    }).join('');
    var detail;
    var sel = ordSel != null ? C.skillById(ordSel) : null;
    if (sel) {
      var k = S.castOrder.indexOf(ordSel);
      detail = '<div class="ds-oinfo" style="--ds-style:' + C.styleColor(sel.st) + '">' +
        '<button type="button" class="ds-oinfo__mv" data-omv="up" data-ord="' + sel.id + '" aria-label="' + esc(sel.n) + ' 앞으로"' + (k === 0 ? ' disabled' : '') + '>◀</button>' +
        ico(sel.id, 'ds-ico--oinfo', 40) +
        '<span class="ds-oinfo__body"><span class="ds-oinfo__name">' + gradeBadge(sel.id, { specialOnly: true }) + esc(sel.n) + (sel.k === 'ult' ? '<em class="ds-ord__r">R</em>' : '') + chainBadge(sel.id) + '</span>' +
        '<span class="ds-oinfo__meta">' + esc(C.styleName(sel.st)) + ' · 쿨 ' + num(sel.cd) + '초 · 시전 ' + num(sel.ct, 2) + '초</span></span>' +
        '<button type="button" class="ds-oinfo__mv" data-omv="down" data-ord="' + sel.id + '" aria-label="' + esc(sel.n) + ' 뒤로"' + (k === n - 1 ? ' disabled' : '') + '>▶</button>' +
        '</div>';
    } else {
      detail = '<p class="ds-oinfo__tip">아이콘을 누르면 이름이 나오고, ◀ ▶ 로 순서를 옮길 수 있어요.</p>';
    }
    el.order.innerHTML = '<div class="ds-oiwrap">' + icons + '</div>' + detail;
  }

  function moveOrder(id, dir) {
    var k = S.castOrder.indexOf(Number(id));
    if (k < 0) { return; }
    var j = k + dir;
    if (j < 0 || j >= S.castOrder.length) { return; }
    var tmp = S.castOrder[k];
    S.castOrder[k] = S.castOrder[j];
    S.castOrder[j] = tmp;
    S.opt = null;
    renderOrder();
    recompute();
  }

  /* ---------------------------------------------------------
     강화 · 돌파
     · 강화(계열 강화)는 계열(스타일) 하나에 Lv1~50 — 그 계열 도술 모두에 붙습니다.
     · 돌파는 도술 하나씩 0~10단계 — 그 도술에만 붙습니다.
     수치는 도깨비지지(kkaebi.gg) 도술 상세 확인값이고, 공개값이 없는
     도술(궁극기 등)은 슬라이더 대신 안내를 보여 주고 직접 수정으로 넘깁니다.
     --------------------------------------------------------- */
  function equippedStyles() {
    var out = [];
    var seen = {};
    S.slots.forEach(function (id) {
      var sk = id ? C.skillById(id) : null;
      if (!sk || seen[sk.st]) { return; }
      seen[sk.st] = true;
      out.push(sk.st);
    });
    var sin = C.sinStyles(S.slots);
    if (sin.length) {
      var key = sin[0].style.key;
      if (!seen[key]) { seen[key] = true; out.push(key); }
    }
    return out;
  }

  function enhLevelOf(key) {
    return Math.max(0, Math.round(Number(S.enhance[key]) || 0));
  }

  function enhPctText(key) {
    var lv = enhLevelOf(key);
    /* 51강 이상은 값이 확인되기 전까지 잠깁니다 — 저장된 조합에 있으면 값은 그대로 두고 화면에만 잠김으로 적습니다 */
    if (!C.enhanceKnown(lv)) { return '잠김(값 확인 전)'; }
    var pct = C.enhanceBonus(lv, null);
    return '+' + num(pct, 1) + '%';
  }

  /* "파멸 19강 · 헌신 9강 · 돌파 3개" — 공유 창·요약에 쓰는 한 줄 */
  function enhSummaryText() {
    var parts = [];
    equippedStyles().forEach(function (key) {
      var lv = enhLevelOf(key);
      if (lv > 0) { parts.push(C.styleName(key) + ' ' + lv + '강'); }
    });
    var trOn = transTargets().filter(function (t) {
      return (Number(S.trans[t.sk.id]) || 0) > 0;
    }).length;
    if (trOn) { parts.push('돌파 ' + trOn + '개'); }
    var sixOn = transTargets().filter(function (t) {
      return C.transInfo(t.sk.id, S.trans[t.sk.id], S.tr6).t6on;
    }).length;
    if (sixOn) { parts.push('특별 6돌파 ' + sixOn + '개'); }
    return parts.join(' · ');
  }

  function enhStyleRow(key) {
    var st = C.styleOf(key);
    if (!st) { return ''; }
    var lv = enhLevelOf(key);
    var maxLv = C.enhanceSelectableMax();   /* 값이 확인된 50강까지만 고를 수 있게 (51~100강 잠금) */
    var count = S.slots.filter(function (id) {
      var sk = id ? C.skillById(id) : null;
      return sk && sk.st === key;
    }).length;
    var steps = [0, 9, 19, 29];
    if (maxLv >= 50) { steps.push(50); }
    if (maxLv >= 100) { steps.push(100); }   /* 상한 100까지 열린 뒤 100강 바로 고르기 */
    var chips = steps.map(function (n) {
      return '<button type="button" class="ds-enh__chip' + (lv === n ? ' is-on' : '') + '"' +
        ' data-enh-set="' + esc(key) + ':' + n + '">' + (n === 0 ? '0' : n + '강') + '</button>';
    }).join('');
    /* 저장된 값이 잠긴 구간(51강 이상)이면 슬라이더는 잠급니다 — 손잡이가 50에 있어 만지면 조용히 덮어써지기 때문.
       대신 아래 칩은 그대로 눌러서 고를 수 있게 둡니다(사용자가 직접 고른 값). */
    var locked = lv > maxLv;
    /* v822 컴팩트 — 한 줄에 이름·값, 그 아래 줄에 슬라이더 + 바로 고르는 칩 */
    return '<div class="ds-enh' + (locked ? ' is-locked' : '') + '" data-enh-row="' + esc(key) + '" style="--ds-style:' + st.color + '">' +
      '<div class="ds-enh__top">' +
      '<span class="ds-enh__name"><i></i>' + esc(st.name) + '<em>' + count + '개 장착</em></span>' +
      '<span class="ds-enh__val" data-enh-val="' + esc(key) + '">Lv <b>' + lv + '</b> · 피해 <b>' + enhPctText(key) + '</b></span>' +
      '</div>' +
      '<div class="ds-enh__line">' +
      '<input type="range" min="0" max="' + maxLv + '" step="1" value="' + Math.min(lv, maxLv) + '"' +
      (locked ? ' disabled' : '') +
      ' data-enh="' + esc(key) + '" aria-label="' + esc(st.name) + ' 계열 강화 레벨">' +
      '<div class="ds-enh__chips">' + chips + '</div>' +
      '</div>' +
      '</div>';
  }

  function transTargets() {
    var out = [];
    S.slots.forEach(function (id, i) {
      var sk = id ? C.skillById(id) : null;
      if (sk) { out.push({ sk: sk, label: (i + 1) + '번' }); }
    });
    var sin = C.sinStyles(S.slots);
    if (sin.length) {
      var ult = C.skillById(sin[0].style.ult);
      if (ult) { out.push({ sk: ult, label: 'R' }); }
    }
    return out;
  }

  /* 6돌파 옵션 줄의 배지 — v864: 계산 옵션은 6돌파 이상이면 체크 없이 항상 자동 적용.
     시뮬레이터(1D·2D)가 맞은 인원·상태(요기범람·속박)·10초 구간을 스스로 판정합니다. */
  function sixOptAutoText(o) {
    if (o.id === 'one') { return '자동 적용 · 인원 자동 판정'; }
    if (o.when === 'overflow' || o.when === 'bind') { return '자동 적용 · 상태 자동 판정'; }
    if (o.k === 'aura') { return '자동 적용 · 10초 구간'; }
    return '자동 적용';
  }

  /* 6돌파 옵션 카드 — 특별 도술만. 6돌파 미만이면 미리보기(잠김)로 보여 줍니다.
     · 계산 반영: 고정 피해(d6) + 켜 둔 상황 옵션(extra) — 옵션 줄은 체크박스 없이 자동 적용
     · 표시만: 대상 수·침묵·이속처럼 딜로 환산할 수 없는 효과 */
  function sixBlockHtml(sk, t) {
    if (!t || !t.has6) {
      if (sk.k === 'ult') { return ''; }
      return '<p class="ds-six ds-six--none">' + esc(C.special.normalLabel) +
        ' 도술 · 6돌파 효과 없음 (단계마다 피해 +3% · 쿨 -1.5%)</p>';
    }
    var on = t.t6on;
    var rows = '';
    if (t.d6) {
      /* v941 — 6돌파 문구 값이 이 %를 이미 품고 있는 도술(c6opt)은 계수 자체가 바뀌므로 그렇게 적습니다 */
      rows += '<li class="ds-six__li is-calc"><span>피해량 +' + num(t.d6, 0) + '%</span><em>' +
        (sk.c6opt ? '계수에 포함' : '계산 반영') + '</em></li>';
    }
    t.opts.forEach(function (o) {
      if (o.calc) {
        rows += '<li class="ds-six__li is-opt is-auto"><span>' + esc(o.t) + '</span>' +
          '<em>' + sixOptAutoText(o) + '</em>' +
          (o.n ? '<i>' + esc(o.n) + '</i>' : '') + '</li>';
      } else {
        rows += '<li class="ds-six__li is-text"><span>' + esc(o.t) + '</span><em>표시만</em></li>';
      }
    });
    if (!rows) {
      rows = '<li class="ds-six__li is-text"><span>' + esc(t.t6) + '</span><em>표시만</em></li>';
    }
    /* 6돌파 미만 — 줄을 다 펼치지 않고 한 줄로만 미리 보여 줍니다 */
    if (!on) {
      var pre = [];
      if (t.d6) { pre.push('피해량 +' + num(t.d6, 0) + '%'); }
      t.opts.forEach(function (o) { pre.push(o.t); });
      if (!pre.length && t.t6) { pre.push(t.t6); }
      return '<div class="ds-six ds-six--pre is-locked" data-six="' + sk.id + '">' +
        '<p class="ds-six__head"><b>6돌파 옵션</b><em>6돌파로 올리면 열림</em></p>' +
        '<p class="ds-six__preview">' + esc(pre.join(' · ')) + '</p>' +
        '</div>';
    }
    var foot = t.step > 6
      ? t.step + '돌파 — 이 효과는 7~10돌파에서도 그대로이고, 단계마다 피해 +3% · 쿨 -1.5%만 더 붙습니다.'
      : '7~10돌파에서도 이 효과는 그대로 유지됩니다.';
    return '<div class="ds-six is-on" data-six="' + sk.id + '">' +
      '<p class="ds-six__head"><b>6돌파 옵션</b><em>적용 중</em></p>' +
      '<ul class="ds-six__list">' + rows + '</ul>' +
      '<p class="ds-six__foot">' + foot + '</p>' +
      '</div>';
  }

  function transMetaText(id, t) {
    var sk = C.skillById(id);
    var enhPct = C.enhanceBonus(enhLevelOf(sk ? sk.st : ''), id);
    var parts = [];
    if (enhPct > 0) { parts.push('강화 +' + num(enhPct, 1) + '%'); }
    if (t.has) {
      if (t.step > 0) {
        if (t.dmgPct > 0) { parts.push('피해 +' + num(t.dmgPct, 1) + '%'); }
        if (t.cdSec > 0) { parts.push('쿨 -' + num(t.cdSec, 2) + '초'); }
        if (t.d6) { parts.push('6돌파 피해 +' + num(t.d6, 0) + '%'); }
        if (t.extra) { parts.push('옵션 피해 +' + num(t.extra, 0) + '%'); }
        if (t.extraCond) { parts.push('요기범람 중 +' + num(t.extraCond, 0) + '%'); }
        if (t.aura) { parts.push('10초 구간 +' + num(t.aura, 0) + '%'); }
      }
    }
    return parts.join(' · ');
  }

  /* v822 컴팩트 — 2열 그리드 타일: 이름·단계 배지 / 슬라이더 / 0~6돌 칩 / 반영값·6돌 미리보기.
     6돌파 옵션이 열린 특별 도술은 타일을 가로 전체로 펼쳐 6돌 옵션 줄을 읽기 좋게 둡니다. */
  function transRow(sk, label) {
    var st = C.styleOf(sk.st);
    var step = Math.max(0, Math.round(Number(S.trans[sk.id]) || 0));
    var t = C.transInfo(sk.id, step, S.tr6);
    var meta = transMetaText(sk.id, t);
    var isSp = C.isSpecial(sk.id);
    var sixOn = !!(t.has6 && t.step >= 6);
    var chips = '';
    if (t.has) {
      chips = [0, 1, 2, 3, 4, 5, 6].map(function (n) {
        return '<button type="button" class="ds-trans__chip' + (t.step === n ? ' is-on' : '') + '"' +
          ' data-trans-set="' + sk.id + ':' + n + '" aria-label="' + esc(sk.n) + ' ' + n + '돌파">' + n + '</button>';
      }).join('');
    }
    var control = t.has
      ? '<div class="ds-trans__line">' +
        '<input type="range" min="0" max="10" step="1" value="' + t.step + '"' +
        ' data-trans="' + sk.id + '" aria-label="' + esc(sk.n) + ' 돌파 단계">' +
        '<div class="ds-trans__chips">' + chips + '</div>' +
        '</div>'
      : '<p class="ds-trans__none">공개된 돌파 수치가 없습니다.</p>';
    return '<div class="ds-trans' + (t.has ? '' : ' is-none') + (isSp ? ' is-sp' : '') + (sixOn ? ' is-six' : '') +
      '" data-trans-row="' + sk.id + '" style="--ds-style:' + (st ? st.color : '#7fd1bd') + '">' +
      '<div class="ds-trans__top">' +
      ico(sk.id, 'ds-ico--tune', 18) +
      '<span class="ds-trans__name"><b>' + esc(sk.n) + '</b><em>' + esc(label) + '</em></span>' +
      '<span class="ds-trans__step" data-trans-val="' + sk.id + '">' + (t.has ? t.step + '돌파' : '–') + '</span>' +
      '</div>' +
      control +
      '<p class="ds-trans__meta">' + meta + '</p>' +
      (t.has6 ? sixBlockHtml(sk, t) : '') +
      '</div>';
  }

  function renderEnhance() {
    if (!el.enhance) { return; }
    var styles = equippedStyles();
    var targets = transTargets();
    var enhOn = styles.filter(function (k) { return enhLevelOf(k) > 0; }).length;
    var trOn = targets.filter(function (t) {
      return (Number(S.trans[t.sk.id]) || 0) > 0;
    }).length;
    if (el.enhSum) {
      el.enhSum.textContent = targets.length
        ? ('강화 ' + enhOn + '계열 · 돌파 ' + trOn + '개')
        : '8칸을 먼저 채워 주세요';
    }
    if (!targets.length) {
      el.enhance.innerHTML = '<p class="ds-enh__empty">8칸에 도술을 넣으면 계열 강화와 도술별 돌파를 여기서 맞출 수 있습니다.</p>';
      return;
    }
    var styleHtml = styles.map(enhStyleRow).join('');

    var transHtml = targets.map(function (t) { return transRow(t.sk, t.label); }).join('');
    el.enhance.innerHTML =
      '<p class="ds-enh__label">계열 강화 <em>계열 하나를 올리면 그 계열 도술이 모두 함께 오릅니다</em></p>' +
      '<div class="ds-enh__styles">' + styleHtml + '</div>' +
      '<p class="ds-enh__note">Lv1~100 · Lv50 피해 +75% (게임 계열 강화 표 기준)</p>' +
      '<p class="ds-enh__label">도술 돌파 <em>도술 하나씩 · 특별은 6돌파에 [돌파 효과]</em></p>' +
      '<div class="ds-trans__list ds-trans__list--compact">' + transHtml + '</div>' +
      '<div class="ds-enh__foot">' +
      '<span>도깨비지지 확인값 (2026-11-24)</span>' +
      '<button type="button" class="ds-link" data-act="trans-reset">돌파 모두 0으로</button>' +
      '</div>';
  }

  /* 슬라이더를 끌 때 — 다시 그리지 않고 숫자만 바꿔 즉시 반영 */
  function updateEnhReadout() {
    if (!el.enhance) { return; }
    var vals = el.enhance.querySelectorAll('[data-enh-val]');
    for (var i = 0; i < vals.length; i++) {
      var key = vals[i].getAttribute('data-enh-val');
      vals[i].innerHTML = 'Lv <b>' + enhLevelOf(key) + '</b> · 피해 <b>' + enhPctText(key) + '</b>';
      var er = vals[i].closest ? vals[i].closest('[data-enh-row]') : null;
      if (er) {
        var lvNow = enhLevelOf(key);
        var ech = er.querySelectorAll('[data-enh-set]');
        for (var ec = 0; ec < ech.length; ec++) {
          var ep = ech[ec].getAttribute('data-enh-set').split(':');
          ech[ec].classList.toggle('is-on', (Number(ep[1]) || 0) === lvNow);
        }
      }
    }
    var steps = el.enhance.querySelectorAll('[data-trans-val]');
    for (var j = 0; j < steps.length; j++) {
      var id = Number(steps[j].getAttribute('data-trans-val'));
      var sk = C.skillById(id);
      var info = C.transInfo(id, S.trans[id], S.tr6);
      steps[j].textContent = info.has ? info.step + '돌파' : '–';
      var row = steps[j].closest ? steps[j].closest('.ds-trans') : null;
      var meta = row ? row.querySelector('.ds-trans__meta') : null;
      if (meta && info.has) {
        meta.textContent = transMetaText(id, info);
      }
      if (row) {
        row.classList.toggle('is-six', !!(info.has6 && info.step >= 6));
        var tch = row.querySelectorAll('[data-trans-set]');
        for (var tc = 0; tc < tch.length; tc++) {
          var tp = tch[tc].getAttribute('data-trans-set').split(':');
          tch[tc].classList.toggle('is-on', (Number(tp[1]) || 0) === info.step);
        }
      }
      var box = row ? row.querySelector('.ds-six') : null;
      if (box && sk) {
        var wrap = document.createElement('div');
        wrap.innerHTML = sixBlockHtml(sk, info);
        var fresh = wrap.firstChild;
        if (fresh) { box.parentNode.replaceChild(fresh, box); }
        else { box.parentNode.removeChild(box); }
      }
    }
    var targets = transTargets();
    var enhOn = equippedStyles().filter(function (k) { return enhLevelOf(k) > 0; }).length;
    var trOn = targets.filter(function (t) { return (Number(S.trans[t.sk.id]) || 0) > 0; }).length;
    if (el.enhSum) { el.enhSum.textContent = '강화 ' + enhOn + '계열 · 돌파 ' + trOn + '개'; }
  }

  /* ---------------------------------------------------------
     📌 문파 공유 조합 — 저장 · 목록 · 불러오기 · 삭제
     · 로그인(실제 모드)이면 문파 서버(Supabase)에 저장합니다.
     · 마이그레이션 전(PGRST202)이거나 체험 모드면 이 기기에만 저장합니다.
     --------------------------------------------------------- */
  function localList() {
    try {
      var raw = global.localStorage.getItem(SHARE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function localWrite(arr) {
    try { global.localStorage.setItem(SHARE_KEY, JSON.stringify(arr.slice(0, 30))); } catch (e) { /* 저장 못 해도 계산은 계속 */ }
  }

  function sharedConfig() {
    return {
      castOrder: S.castOrder,
      duration: S.duration,
      cdReducePct: 0,   /* v839 — 전역 쿨감은 게임에 없는 스탯이라 항상 0 */
      castMode: S.castMode,
      chargeFull: S.chargeFull,
      ultFirst: S.ultFirst,
      autoInterval: S.autoInterval,
      autoCoeff: S.autoCoeff,
      gap: S.gap,
      toggles: S.toggles,
      override: S.override,
      enhance: S.enhance,
      trans: S.trans,
      tr6: S.tr6,
      chain: S.chain,
      allDosulDmgPct: S.allDosulDmgPct,
      styleDmgPct: S.styleDmgPct,
      debuffOn: S.debuffOn
    };
  }

  function buildTitle() {
    var counts = C.styleCounts(S.slots);
    var keys = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    var filled = S.slots.filter(Boolean).length;
    if (!keys.length) { return ''; }
    var parts = keys.slice(0, 3).map(function (k) { return C.styleName(k) + counts[k]; });
    return (parts.join(' ') + ' · ' + filled + '칸').slice(0, 40);
  }

  function renderShared() {
    if (!el.shared) { return; }
    var items = SH.items;
    if (SH.status === 'loading') {
      el.shared.innerHTML = '<p class="ds-shared__empty">문파 공유 조합을 불러오는 중…</p>';
      if (el.sharedHint) { el.sharedHint.textContent = '불러오는 중'; }
      return;
    }
    if (el.sharedHint) {
      el.sharedHint.textContent = API.live ? '눌러서 불러오기' : '이 기기에만 저장';
    }
    var head = '';
    if (SH.message) {
      head = '<p class="ds-shared__msg">' + esc(SH.message) + '</p>';
    }
    if (!items.length) {
      el.shared.innerHTML = head + '<p class="ds-shared__empty">아직 공유된 조합이 없어요. ' +
        '아래에서 조합을 만든 뒤 <b>💾 이 조합 문파에 공유하기</b>를 눌러 보세요.</p>';
      return;
    }
    var shown = SH.expanded ? items : items.slice(0, 5);
    var rows = shown.map(function (it) {
      var armed = SH.armed === String(it.id);
      var who = it.mine ? '내가 올림' : (it.nickname || '문파원');
      var isHunt = !!(it.config && it.config.mode === 'hunt');
      var right = [
        '평타 ' + num(it.idle_pct, 1) + '%',
        'DPS ' + num(it.dps, 1) + '%'
      ].join(' · ');
      return '<div class="ds-share-item' + (armed ? ' is-armed' : '') + '">' +
        '<button type="button" class="ds-share-item__hit" data-load="' + esc(it.id) + '">' +
        '<strong>' + (isHunt ? '🏹 ' : '') + esc(it.title) + '</strong>' +
        '<span>' + esc(who) + (isHunt ? ' · 자사' : '') + ' · ' + right + '</span>' +
        (it.memo ? '<em>' + esc(it.memo) + '</em>' : '') +
        '</button>' +
        (it.can_delete ? '<button type="button" class="ds-share-item__del" data-del="' + esc(it.id) + '">' +
          (armed ? '지울까요?' : '✕') + '</button>' : '') +
        '</div>';
    }).join('');
    var more = '';
    if (items.length > 5) {
      more = '<button type="button" class="ds-link ds-shared__more" data-act="shared-more">' +
        (SH.expanded ? '접기' : '공유 조합 ' + items.length + '개 모두 보기') + '</button>';
    }
    el.shared.innerHTML = head + '<div class="ds-share-list">' + rows + '</div>' + more;
  }

  function loadShared() {
    SH.status = 'loading';
    SH.message = '';
    renderShared();
    if (API.live && API.api) {
      API.api.list().then(function (rows) {
        var arr = Array.isArray(rows) ? rows : [];
        SH.items = arr.map(function (r) {
          return {
            id: r.id, title: r.title, memo: r.memo || '',
            slots: r.slots, config: r.config,
            idle_pct: r.idle_pct, dps: r.dps,
            nickname: r.nickname, mine: !!r.mine, can_delete: !!r.can_delete,
            created_at: r.created_at
          };
        });
        SH.status = 'ready';
        renderShared();
      }, function (err) {
        var code = err && err.code;
        if (code === 'PGRST202' || code === '404') {
          SH.items = localList();
          SH.status = 'ready';
          SH.message = '문파 서버에 아직 공유 기능이 준비되지 않았어요 (migration-dosul.sql). ' +
            '지금은 이 기기에만 저장됩니다.';
        } else {
          SH.items = localList();
          SH.status = 'ready';
          SH.message = (err && err.message) || '공유 조합을 불러오지 못했어요.';
        }
        renderShared();
      });
      return;
    }
    SH.items = localList();
    SH.status = 'ready';
    renderShared();
  }

  function openShare() {
    if (hunt2dOpen) { setHunt2dOpen(false); }
    var hunt = !!(S && S.mode === 'hunt');
    var r = hunt && C.simulateHunt ? C.simulateHunt(huntConfig()) : C.simulate(config());
    if (!r || !r.ok) { return; }
    if (el.shareName) { el.shareName.value = buildTitle(); }
    if (el.shareMemo) { el.shareMemo.value = ''; }
    if (el.shareSum) {
      /* v66 — 자사 조합은 분당 처치 기준으로 요약 */
      el.shareSum.textContent = hunt
        ? '자사 · 분당 ' + num(r.killsPerMin, 1) + '마리 · ' +
          (r.ground ? r.ground.name : '평타 ' + num(r.killHits, 1) + '방 기준') +
          (enhSummaryText() ? ' · ' + enhSummaryText() : '')
        : '8칸 · 평타 빈 시간 ' + num(r.idlePct, 1) + '% (' + num(r.idle, 1) + '초) · DPS ' + num(r.dps, 1) + '%/초' +
          (enhSummaryText() ? ' · ' + enhSummaryText() : '');
    }
    if (el.shareNote) {
      el.shareNote.textContent = API.live
        ? '문파원 누구나 보고 한 번에 불러올 수 있어요. 지우기는 올린 사람과 운영진만.'
        : '체험 모드라 이 기기에만 저장됩니다. 가입하면 문파원과 함께 볼 수 있어요.';
    }
    el.shareBox.hidden = false;
    if (el.shareName) { el.shareName.focus(); el.shareName.select(); }
  }

  function closeShare() {
    if (el.shareBox) { el.shareBox.hidden = true; }
  }

  /* ---------------------------------------------------------
     📋 내 설정 복사 · 📥 설정 불러오기 (v865)
     · 2 스펙 상단의 두 버튼 — 스펙·무기·사냥터·물약·도술 8칸·강화·돌파·신식 토글을
       ym.dosul.v1 저장 포맷 그대로 담아 폰↔PC · 다른 사람에게 옮깁니다.
     · 불러오기는 JSON 파싱·형식 검증 뒤에만 적용하고, 잘못된 값이면 기존 설정을 그대로 둡니다.
     --------------------------------------------------------- */
  var IO_STATE_KEYS = ['slots', 'castOrder', 'duration', 'cdReducePct', 'castMode', 'chargeFull', 'ultFirst',
    'autoInterval', 'autoCoeff', 'gap', 'toggles', 'override', 'enhance', 'trans', 'tr6', 'chain', 'mig',
    'debuffOn', 'hunt', 'mode', 'allDosulDmgPct', 'styleDmgPct', 'dmgIn'];
  var ioStatusTimer = null;

  function isPlainObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }

  function setIoStatus(msg, err) {
    if (!el.ioStatus) { return; }
    el.ioStatus.textContent = msg || '';
    el.ioStatus.classList.toggle('is-err', !!err);
    if (ioStatusTimer) { global.clearTimeout(ioStatusTimer); ioStatusTimer = null; }
    if (msg && !err) {
      ioStatusTimer = global.setTimeout(function () {
        if (el.ioStatus && el.ioStatus.textContent === msg) { el.ioStatus.textContent = ''; }
      }, 4000);
    }
  }

  function buildExportText() {
    var payload = {
      app: 'yeonmot-dosul',
      key: SAVE_KEY,
      ver: global.APP_BUILD_VER || '',
      savedAt: new Date().toISOString(),
      state: exportState()
    };
    return IO_PREFIX + JSON.stringify(payload);
  }

  function legacyCopyText(text) {
    var ok = false;
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      try { ta.setSelectionRange(0, text.length); } catch (e) {}
      ok = !!(document.execCommand && document.execCommand('copy'));
      document.body.removeChild(ta);
    } catch (e) { ok = false; }
    return ok;
  }

  function copyDone(ok, text) {
    if (ok) {
      setIoStatus('✓ 내 설정을 복사했어요 (' + text.length + '자) — 다른 기기·오둥이에게 붙여넣기로 전달하세요');
      if (el.onToast) { el.onToast('📋 내 설정을 복사했어요 — 다른 기기에 붙여넣기로 전달하세요'); }
      return;
    }
    openExportModal(text);
  }

  function copySettings() {
    if (!S) { return; }
    save();   /* 화면의 지금 상태(신식 토글 기본값 포함)를 저장분에도 맞춥니다 */
    var text = buildExportText();
    try {
      if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
        var p = global.navigator.clipboard.writeText(text);
        if (p && typeof p.then === 'function') {
          p.then(function () { copyDone(true, text); }, function () { copyDone(legacyCopyText(text), text); });
          return;
        }
      }
    } catch (e) { /* 아래 수동 복사 창으로 */ }
    copyDone(legacyCopyText(text), text);
  }

  function openExportModal(text) {
    if (!el.exportBox) { return; }
    if (el.picker && !el.picker.hidden) { closePicker(); }
    if (el.importBox && !el.importBox.hidden) { closeImportModal(); }
    if (el.exportText) { el.exportText.value = text || ''; }
    el.exportBox.hidden = false;
    if (el.exportText) {
      global.setTimeout(function () {
        try { el.exportText.focus(); el.exportText.select(); el.exportText.setSelectionRange(0, el.exportText.value.length); } catch (e) {}
      }, 40);
    }
  }

  function closeExportModal() { if (el.exportBox) { el.exportBox.hidden = true; } }

  function openImportModal() {
    if (hunt2dOpen) { setHunt2dOpen(false); }
    if (!el.importBox) { return; }
    if (el.picker && !el.picker.hidden) { closePicker(); }
    if (el.exportBox && !el.exportBox.hidden) { closeExportModal(); }
    el.importBox.hidden = false;
    if (el.importMsg) { el.importMsg.textContent = ''; el.importMsg.classList.remove('is-err'); }
    if (el.importText) {
      el.importText.value = '';
      global.setTimeout(function () { try { el.importText.focus(); } catch (e) {} }, 40);
    }
  }

  function closeImportModal() { if (el.importBox) { el.importBox.hidden = true; } }

  function importError(msg) {
    if (el.importMsg) { el.importMsg.textContent = msg; el.importMsg.classList.add('is-err'); }
    if (el.importText) { try { el.importText.focus(); } catch (e) {} }
  }

  /* 붙여넣은 문자열 → ym.dosul.v1 상태 객체. 잘못됐으면 { ok:false, error } */
  function parseImportText(raw) {
    var text = String(raw == null ? '' : raw).trim();
    if (!text) { return { ok: false, error: '붙여넣은 내용이 비어 있어요. 「내 설정 복사」로 복사한 문자열을 붙여넣어 주세요.' }; }
    if (text.indexOf(IO_PREFIX) === 0) {
      text = text.slice(IO_PREFIX.length).trim();
    } else {
      var cut = text.lastIndexOf(IO_PREFIX);
      if (cut >= 0) { text = text.slice(cut + IO_PREFIX.length).trim(); }
    }
    var obj;
    try { obj = JSON.parse(text); } catch (e) {
      return { ok: false, error: 'JSON 형식이 아니에요. 복사한 문자열을 빠짐없이 붙여넣었는지 확인해 주세요. (기존 설정은 그대로 두었어요)' };
    }
    if (!isPlainObj(obj)) {
      return { ok: false, error: '연못 계산기 설정이 아니에요. 「내 설정 복사」로 복사한 문자열을 그대로 붙여넣어 주세요. (기존 설정은 그대로 두었어요)' };
    }
    var st = obj;
    if (isPlainObj(obj.state) && (obj.key === SAVE_KEY || obj.app === 'yeonmot-dosul')) { st = obj.state; }
    if (!isPlainObj(st) || !Array.isArray(st.slots)) {
      return { ok: false, error: '연못 도술·자사계산기 설정(ym.dosul.v1) 형식이 아니에요. 「내 설정 복사」로 복사한 문자열을 그대로 붙여넣어 주세요. (기존 설정은 그대로 두었어요)' };
    }
    var known = 0;
    for (var i = 0; i < IO_STATE_KEYS.length; i++) {
      if (Object.prototype.hasOwnProperty.call(st, IO_STATE_KEYS[i])) { known++; }
    }
    if (known < 3) {
      return { ok: false, error: '연못 도술·자사계산기 설정(ym.dosul.v1) 형식이 아니에요. 「내 설정 복사」로 복사한 문자열을 그대로 붙여넣어 주세요. (기존 설정은 그대로 두었어요)' };
    }
    return { ok: true, state: sanitizeImportedState(st) };
  }

  /* 불러온 값 다듬기 — 모르는 키는 버리고, 도술 8칸·숫자·글자 칸을 저장 포맷에 맞춥니다 */
  function sanitizeImportedState(st) {
    var out = {};
    for (var i = 0; i < IO_STATE_KEYS.length; i++) {
      var k = IO_STATE_KEYS[i];
      if (Object.prototype.hasOwnProperty.call(st, k) && st[k] != null) { out[k] = st[k]; }
    }
    var slots = [];
    for (var s = 0; s < 8; s++) {
      var raw = st.slots[s];
      var id = (raw == null || raw === '') ? null : Number(raw);
      slots.push(id && C.skillById(id) ? id : null);
    }
    out.slots = slots;
    out.castOrder = Array.isArray(out.castOrder)
      ? out.castOrder.map(function (v) { return Number(v) || null; }).filter(function (v) { return v && C.skillById(v); })
      : [];
    ['toggles', 'override', 'enhance', 'trans', 'tr6', 'chain', 'mig', 'debuffOn', 'hunt', 'dmgIn'].forEach(function (ok) {
      if (out[ok] != null && !isPlainObj(out[ok])) { delete out[ok]; }
    });
    if (out.styleDmgPct != null && !isPlainObj(out.styleDmgPct)) { delete out.styleDmgPct; }
    out.cdReducePct = 0;   /* v839 — 게임에 없는 스탯(전역 쿨감)은 불러와도 항상 0 */
    var du = Number(out.duration); out.duration = (du > 0 ? du : 60);
    var ai = Number(out.autoInterval); out.autoInterval = (ai > 0 ? ai : HUNT_AUTO_INTERVAL);
    var ac = Number(out.autoCoeff); out.autoCoeff = (isFinite(ac) && ac >= 0 ? ac : 100);
    var gp = Number(out.gap); out.gap = (isFinite(gp) && gp >= 0 ? gp : 0);
    out.allDosulDmgPct = clampPct(out.allDosulDmgPct);
    out.castMode = out.castMode === 'motion' ? 'motion' : 'delay';
    out.chargeFull = out.chargeFull !== false;
    out.ultFirst = out.ultFirst !== false;
    out.mode = (out.mode === 'raid' || out.mode === 'kiman' || out.mode === 'hunt') ? out.mode : 'hunt';
    return out;
  }

  /* 검증한 상태를 저장 포맷으로 localStorage 에 넣고, 기존 load()·save()·renderAll() 을 그대로 거쳐 적용합니다 */
  function applyImportedState(st) {
    var prevRaw = null;
    try { prevRaw = global.localStorage.getItem(SAVE_KEY); } catch (e) { prevRaw = null; }
    try {
      global.localStorage.setItem(SAVE_KEY, JSON.stringify(st));
      var next = load();
      S = next;
      S.cdReducePct = 0;
      S.opt = null;
      if (S.hunt) { S.hunt.autoCoeff = HUNT_AUTO_FIXED; }
      huntCache.key = '';
      save();
    } catch (e) {
      try {
        if (prevRaw == null) { global.localStorage.removeItem(SAVE_KEY); }
        else { global.localStorage.setItem(SAVE_KEY, prevRaw); }
      } catch (e2) { /* 복구도 실패하면 그대로 */ }
      return false;
    }
    var m = (S.mode === 'hunt' || S.mode === 'kiman') ? S.mode : 'raid';
    viewMode = '';
    setCalcMode(m);
    renderAll();
    recompute();
    return true;
  }

  function applyImportFromText() {
    var res = parseImportText(el.importText ? el.importText.value : '');
    if (!res.ok) {
      importError(res.error);
      setIoStatus(res.error, true);
      return;
    }
    if (!applyImportedState(res.state)) {
      importError('설정을 적용하지 못했어요. 잠시 후 다시 시도해 주세요.');
      return;
    }
    closeImportModal();
    setIoStatus('✓ 설정을 불러왔어요 — 스펙·사냥터·도술 설정이 바뀌었습니다');
    if (el.onToast) { el.onToast('📥 설정을 불러왔어요'); }
  }

  /* v66 — 자사계산기 조합 공유: 사냥터·자사 스펙까지 함께 저장 (config 는 jsonb 라 SQL 변경 없음) */
  function huntSharedConfig() {
    var cfg = sharedConfig();
    var h = S.hunt || defaults().hunt;
    cfg.mode = 'hunt';
    cfg.hunt = {
      duration: h.duration, hpMode: h.hpMode, groundId: h.groundId,
      killHits: h.killHits, maxMobs: h.maxMobs, respawnSec: h.respawnSec,
      critHit: h.critHit, critRes: h.critRes, critPct: h.critPct, critDmgPct: h.critDmgPct,
      dodge: h.dodge, dodgeAcc: h.dodgeAcc, dodgePct: h.dodgePct,
      autoCoeff: h.autoCoeff, maxHp: h.maxHp, mobDmg: h.mobDmg, myDef: h.myDef, dmgReducePct: h.dmgReducePct, normalDmgReducePct: h.normalDmgReducePct,
      mobAtkInterval: h.mobAtkInterval, healAtPct: h.healAtPct, aggroMode: h.aggroMode, counterMode: h.counterMode,
      myAtk: h.myAtk, myAutoDmg: h.myAutoDmg, hpRegen: h.hpRegen,
      normalMobDmgPct: h.normalMobDmgPct, autoInterval: h.autoInterval,
      dmgUpPct: h.dmgUpPct, penPct: h.penPct, moveSpeedPct: h.moveSpeedPct
    };
    return cfg;
  }

  function saveShare() {
    var name = (el.shareName && el.shareName.value || '').trim();
    var memo = (el.shareMemo && el.shareMemo.value || '').trim();
    if (!name) {
      if (el.shareNote) { el.shareNote.textContent = '조합 이름을 적어 주세요.'; }
      if (el.shareName) { el.shareName.focus(); }
      return;
    }
    var hunt = !!(S && S.mode === 'hunt');
    var hr = hunt && C.simulateHunt ? C.simulateHunt(huntConfig()) : null;
    var rr = C.simulate(config());
    if (hunt && (!hr || !hr.ok)) { return; }
    if (!hunt && (!rr || !rr.ok)) { return; }
    var payload = {
      title: name.slice(0, 40),
      memo: memo.slice(0, 200),
      slots: S.slots.slice(0, 8),
      config: hunt ? huntSharedConfig() : sharedConfig(),
      /* 목록 비교용 숫자는 단일 보스 기준을 유지 (자사 조합도 같은 8칸이라 계산됩니다) */
      idlePct: rr && rr.ok ? rr.idlePct : 0,
      dps: rr && rr.ok ? rr.dps : 0
    };
    var saveBtn = el.shareBox.querySelector('[data-act="share-save"]');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '저장 중…'; }

    function done(msg, local) {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '저장'; }
      closeShare();
      if (el.onToast) { el.onToast(msg); }
      if (local) {
        SH.items = localList();
        SH.status = 'ready';
        renderShared();
      } else {
        loadShared();
      }
    }

    function saveLocal(note) {
      var arr = localList();
      arr.unshift({
        id: 'local-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        title: payload.title, memo: payload.memo, slots: payload.slots, config: payload.config,
        idle_pct: payload.idlePct, dps: payload.dps,
        nickname: API.nickname || '나', created_at: new Date().toISOString(),
        mine: true, can_delete: true, local: true
      });
      localWrite(arr);
      SH.message = note || '';
      done('💾 조합을 이 기기에 저장했어요', true);
    }

    if (API.live && API.api) {
      API.api.save(payload).then(function () {
        SH.message = '';
        done('💾 조합을 문파에 공유했어요', false);
      }, function (err) {
        if (err && (err.code === 'PGRST202' || err.code === '404')) {
          saveLocal('문파 서버에 아직 공유 기능이 준비되지 않았어요 (migration-dosul.sql). 이 기기에만 저장했습니다.');
        } else {
          if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '저장'; }
          if (el.shareNote) { el.shareNote.textContent = (err && err.message) || '저장하지 못했어요.'; }
        }
      });
    } else {
      saveLocal('');
    }
  }

  function findShared(id) {
    for (var i = 0; i < SH.items.length; i++) {
      if (String(SH.items[i].id) === String(id)) { return SH.items[i]; }
    }
    return null;
  }

  function loadBuild(it) {
    if (!it) { return; }
    var cfg = it.config || {};
    var slots = Array.isArray(it.slots) ? it.slots.slice(0, 8) : [];
    while (slots.length < 8) { slots.push(null); }
    slots = slots.map(function (v) { return v && C.skillById(Number(v)) ? Number(v) : null; });
    S.slots = slots;
    if (cfg.duration) { S.duration = Number(cfg.duration) || 60; }
    S.cdReducePct = 0;   /* v839 — 옛 공유 조합에 cdReducePct가 있어도 무시 */
    S.castMode = cfg.castMode === 'motion' ? 'motion' : 'delay';
    S.chargeFull = cfg.chargeFull !== false;
    S.ultFirst = cfg.ultFirst !== false;
    S.autoInterval = Number(cfg.autoInterval) || 1;
    S.autoCoeff = Number(cfg.autoCoeff) >= 0 ? Number(cfg.autoCoeff) : 100;
    S.gap = Number(cfg.gap) || 0;
    S.toggles = cfg.toggles && typeof cfg.toggles === 'object' ? cfg.toggles : {};
    S.override = cfg.override && typeof cfg.override === 'object' ? cfg.override : {};
    S.enhance = cfg.enhance && typeof cfg.enhance === 'object' ? cfg.enhance : {};
    S.trans = cfg.trans && typeof cfg.trans === 'object' ? cfg.trans : {};
    S.tr6 = cfg.tr6 && typeof cfg.tr6 === 'object' ? cfg.tr6 : {};
    S.chain = cfg.chain && typeof cfg.chain === 'object' ? cfg.chain : {};
    S.debuffOn = cfg.debuffOn && typeof cfg.debuffOn === 'object' ? cfg.debuffOn : {};
    /* 무기·장비 — 공유 조합에 없던(예전) 조합은 0 / {} 으로 읽습니다 */
    S.allDosulDmgPct = clampPct(cfg.allDosulDmgPct);
    S.styleDmgPct = cleanStyleDmg(cfg.styleDmgPct);
    /* 사용 순서 — 저장한 조합에 있으면 그대로, 예전 조합이면 장착 순서로 되돌립니다 */
    S.castOrder = Array.isArray(cfg.castOrder)
      ? cfg.castOrder.map(function (v) { return Number(v) || null; }).filter(function (v) { return v && C.skillById(v); })
      : [];
    S.opt = null;
    /* v66 — 자사 조합이면 사냥터·스펙 설정도 함께 복원하고 자사 모드로 전환 */
    if (cfg.hunt && typeof cfg.hunt === 'object') {
      S.hunt = Object.assign(defaults().hunt, cfg.hunt);
      S.mode = 'hunt';
    } else {
      S.mode = 'raid';
    }
    renderSlots();
    renderSin();
    renderOrder();
    renderEnhance();
    renderTune();
    renderHuntForm();
    applyMode();
    recompute();
    if (el.root && el.root.scrollIntoView) { el.root.scrollTop = 0; }
    if (el.onToast) { el.onToast('📌 "' + (it.title || '조합') + '"을(를) 불러왔어요'); }
  }

  function deleteShared(id) {
    var it = findShared(id);
    if (!it) { return; }
    if (SH.armed !== String(id)) {
      SH.armed = String(id);
      renderShared();
      global.setTimeout(function () {
        if (SH.armed === String(id)) { SH.armed = ''; renderShared(); }
      }, 4000);
      return;
    }
    SH.armed = '';
    if (it.local || !API.live || !API.api) {
      localWrite(localList().filter(function (x) { return String(x.id) !== String(id); }));
      SH.items = localList();
      SH.status = 'ready';
      renderShared();
      if (el.onToast) { el.onToast('조합을 지웠어요'); }
      return;
    }
    API.api.remove(id).then(function () {
      if (el.onToast) { el.onToast('조합을 지웠어요'); }
      loadShared();
    }, function (err) {
      SH.message = (err && err.message) || '지우지 못했어요.';
      renderShared();
    });
  }

  /* ---------------------------------------------------------
     🏹 사냥터 분당 처치 — 입력 · 결과
     · 몹 체력은 「평타 몇 방」으로 넣습니다(방어력 공식 비공개 대신 체감값).
     · 마릿수·부활 시간은 원터치 프리셋(비경 10·5초 / 사냥터 13·5초)과 직접 입력 둘 다.
     · 치명타 확률(기본 50%)·치명타 피해(%)는 직접 적습니다 (v56)
       - 사냥터 선택: 몹 체력이 「치명타 없는 평타」 기준이라 기대 피해를 온전히 곱합니다.
       - 직접 입력: 체감 방 수에 치명타가 섞여 있으므로 50%·+20% 기준 대비 배수로 환산합니다.
     · 평타 속도는 인게임 실측 평균 0.6초(초당 1.7방)가 기본입니다 (v56).
     --------------------------------------------------------- */
  var HUNT_DURS = [60, 180, 300, 600, 1200, 3600, 28800];
  var HUNT_DUR_LABEL = { 60: '1분', 180: '3분', 300: '5분', 600: '10분', 1200: '20분', 3600: '1시간', 28800: '8시간' };
  /* 계산 시간 문구 — 60의 배수면 분, 3600은 시간 */
  function durText(sec) {
    var v = Number(sec) || 0;
    if (v >= 3600 && v % 3600 === 0) { return (v / 3600) + '시간'; }
    return (v >= 60 && v % 60 === 0) ? (v / 60) + '분' : num(v, 0) + '초';
  }
  /* v883 — 사망·경과 시각 표기 통일: 60초 미만 「56.2초」 · 1시간 미만 「35분 34초」 · 1시간 이상 「2시간 5분」 */
  function fmtDur(sec) {
    var v = Number(sec);
    if (!isFinite(v) || v < 0) { return '–'; }
    if (v < 60) { return num(v, 1) + '초'; }
    var h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), s = Math.floor(v % 60);
    if (h > 0) { return h + '시간' + (m > 0 ? ' ' + m + '분' : ''); }
    return m + '분 ' + s + '초';
  }
  function fmtDeath(sec) {
    var v = Number(sec);
    if (!isFinite(v) || v < 0) { return '–'; }
    if (v < 60) { return num(v, 1) + '초 사망'; }
    return fmtDur(v) + ' 뒤 사망';
  }
  var HUNT_Q = [
    { key: 'dungeon', name: '비경', mobs: 10, respawn: 5 },
    { key: 'field', name: '사냥터', mobs: 13, respawn: 5 }
  ];
  var huntCache = { key: '', res: null, cmp: null };

  function huntQuickActive() {
    var h = S.hunt || {};
    for (var i = 0; i < HUNT_Q.length; i++) {
      if (Math.round(Number(h.maxMobs)) === HUNT_Q[i].mobs && Number(h.respawnSec) === HUNT_Q[i].respawn) {
        return HUNT_Q[i].key;
      }
    }
    return '';
  }

  /* 사냥터 선택 방식 — 사냥터(실제 몹 체력) / 직접 입력(몇 방)
     · 기본은 「직접 입력」: 지금까지 쓰던 방식 그대로입니다.
     · 「사냥터 선택」은 깨비지지 일반 사냥터 27곳의 몹 체력 ÷ 내 기본 평타로
       몇 방인지 환산해 같은 엔진에 넣습니다. */
  var HUNT_EXAMPLE_AUTO = 2475;   /* 평타를 안 적었을 때 쓰는 예시 값 — 385K 실측 앵커 */
  /* 평타 속도 기본값 — 준형 님 385K 사냥 영상 0.25초 프레임 실측: 0.50·1.00·1.50·2.25초마다 1방
     = 간격 0.5 · 0.5 · 0.75 → 평균 0.6초 (v56) */
  var HUNT_AUTO_INTERVAL = 0.6;
  var HUNT_DEFAULT_GROUND = 'abyss:35';   /* v811 — 1 사냥터는 이면 1~112단계만 (기본 35단계) */
  /* v811 — 이면 93단계(권장 전투력 210만)부터 요귀가 먼저 공격(선공형) */
  var ABYSS_AGGRO_FROM = 93;
  function huntAbyssSafeId(id) {
    if (typeof id === 'string' && id.indexOf('abyss:') === 0) {
      var n = Number(id.slice(6));
      if (n >= 1 && n <= 112) { return 'abyss:' + n; }
    }
    return HUNT_DEFAULT_GROUND;
  }
  /* 치명타 적중 기본값 — 준형 님 「캐릭터 정보 → 상세」의 치명타 적중 (2026-11-27 제보) (v57) */
  var HUNT_CRIT_HIT = 2699;
  /* 기본 공격 회피 기본값 — 덱깨비 「회피율·치명타율」 예시 값 (v67 · 준형 님 값 확인 전 임시) */
  /* v68 — 2,408은 「기본 공격 회피」 입력 칸의 자리표시(placeholder) 예시 값일 뿐,
     저장값의 기본값이 아닙니다. 칸이 비어 있으면 회피 미입력(null)으로 봅니다. */
  var HUNT_DODGE = 2408;

  function huntGroundList() {
    return (C.huntGrounds ? C.huntGrounds() : []).slice().sort(function (a, b) {
      return (a.cp || 0) - (b.cp || 0);
    });
  }

  /* v808 — 이면 1~112단계 목록 (js/hunt2d-data.js 의 단계 행을 사냥터처럼 씀)
     · 「사냥터 선택」 드롭다운에서 일반 사냥터 27곳 아래 「이면 1~112단계」 묶음으로 고릅니다.
     · 고른 이면 단계는 자사계산기·2D 시뮬레이션·수익·드랍템 카드가 모두 같은 번호를 씁니다. */
  function huntAbyssList() {
    return (C.huntAbyssGrounds ? C.huntAbyssGrounds() : []).slice();
  }

  /* S.hunt 에서 지금 고른 이면 단계 번호 — 이면 단계가 아니면 0 */
  function huntAbyssStage(h) {
    h = h || (S && S.hunt) || {};
    if (h.hpMode === 'ground' && typeof h.groundId === 'string' && h.groundId.indexOf('abyss:') === 0) {
      var n = Number(h.groundId.slice(6));
      if (n >= 1 && n <= 112) { return n; }
    }
    return 0;
  }
  function huntStageNum(h) {
    h = h || (S && S.hunt) || {};
    var n = huntAbyssStage(h);
    if (n) { return n; }
    return Number(String(huntAbyssSafeId(h.groundId)).slice(6)) || 0;
  }

  /* ---------------------------------------------------------
     🏹 v813 — 게임 「상세 스펙」 창 값으로 평타 1타를 자동 계산
     · v827 (12-22 오즈 확인식 · 준형 님 실측)
       기본 공격(1000000) = 공격력 × 0.6 × 0.1(PvE) × (1 + 피해 증가%)
                        × (1 + 일반 요괴 피해 증가%) × 공격력 ÷ (공격력 + 몹 방어력 × (1 − 관통률%))
     · 51단계 실측(공격력 49,411 · 일반 요괴 4.35%) → 3,093 · 치명타(23.19%) 3,810
     · v813~v826의 72% × 0.497(레벨 보정)은 12-21 실측 3,045에 끼워 맞춘 값이라 폐기
     · 저장된 옛 「내 기본 평타 데미지」는 공격력이 없을 때만 폴백으로 씁니다. */
  function huntBasicInfo(h) {
    h = h || (S && S.hunt) || defaults().hunt;
    var atk = Number(h.myAtk) || 0;
    var dmgUp = Math.max(0, Number(h.dmgUpPct) || 0);
    var normal = Math.max(0, Number(h.normalMobDmgPct) || 0);
    var pen = Math.max(0, Math.min(100, Number(h.penPct) || 0));
    var g = (h.hpMode === 'ground' && C.huntGround) ? C.huntGround(huntAbyssSafeId(h.groundId)) : null;
    var mobDef = Number((g && g.def) || 1) || 1;
    var defEff = Math.max((1 - pen / 100) * mobDef, 1);
    var defMul = atk > 0 ? atk / (atk + defEff) : 0;
    var rule = C.huntBasicRule ? C.huntBasicRule(h.weapon) : { coeff: HUNT_AUTO_FIXED, pveCorr: 0.1, levelFactor: 1, interval: HUNT_AUTO_INTERVAL };
    var calc = (atk > 0 && C.huntBasicHit) ? C.huntBasicHit(atk, dmgUp, normal, pen, mobDef, h.weapon) : 0;
    var legacy = Number(h.myAutoDmg) || 0;
    var used = calc > 0 ? calc : legacy;
    var source = calc > 0 ? 'spec' : (legacy > 0 ? 'legacy' : 'none');
    var critDmgPct = Math.max(0, Number(h.critDmgPct) || 0);
    var critMult = Math.max(1.1, 1 + critDmgPct / 100);
    var critDmg = used > 0 ? Math.floor(used * critMult + 1e-9) : 0;
    return {
      atk: atk, dmgUp: dmgUp, normal: normal, pen: pen, mobDef: mobDef, defEff: defEff, defMul: defMul,
      calc: calc, legacy: legacy, dmg: used, source: source, critDmgPct: critDmgPct, critMult: critMult, critDmg: critDmg, rule: rule
    };
  }

  function huntAutoUsed(h) {
    var b = huntBasicInfo(h);
    return b.dmg > 0 ? b.dmg : HUNT_EXAMPLE_AUTO;
  }

  /* 평타 속도 — 클라 기본 공격 cd 0.6초 고정 (v813) */
  function huntAutoInterval(h) {
    return HUNT_AUTO_INTERVAL;
  }

  /* ---------------------------------------------------------
     🎯 v814 — 속성 피해 증가 (게임 상세 스펙 창 「공격」 탭의 인간·요마·요수·요물·원귀속성 피해 증가)
     · 클라이언트 몹 표 fbdataactormonster 의 속성 열(Bestial·Spectral·Demonic·Aberrant·Human)을
       이면 1~112단계 4종 몹 이름으로 짝지어 hunt2d-data.js stageAttrs 에 넣었습니다.
     · 95/112단계는 속성이 섞여 있어(예: 51단계 원귀 3종 + 요마 1종), 그 단계 몹 비율만큼 기대 배수로 반영합니다.
       → 51단계에서 인간·요수속성만 있고 원귀·요마속성이 0이면 보정 1.000 (실측 평타 3,045 그대로)
     --------------------------------------------------------- */
  var HUNT_ATTR_KEYS = ['human', 'demonic', 'bestial', 'aberrant', 'spectral'];
  var HUNT_ATTR_LABEL = { human: '인간', demonic: '요마', bestial: '요수', aberrant: '요물', spectral: '원귀' };
  function huntAttrMap(h) {
    h = h || {};
    var out = {};
    HUNT_ATTR_KEYS.forEach(function (k) {
      var fk = 'attr' + k.charAt(0).toUpperCase() + k.slice(1) + 'Pct';
      out[k] = Math.max(0, Math.min(1000, Number(h[fk]) || 0));
    });
    return out;
  }
  function huntStageAttrs(h) {
    h = h || S.hunt || defaults().hunt;
    var id = huntAbyssSafeId(h.groundId);
    var g = C.huntGround ? C.huntGround(id) : null;
    if (g && Array.isArray(g.attrs)) { return g.attrs; }
    var HD = global.YM_HUNT2D_DATA;
    var n = Number(String(id).slice(6));
    return (HD && Array.isArray(HD.stageAttrs) && Array.isArray(HD.stageAttrs[n - 1])) ? HD.stageAttrs[n - 1] : null;
  }
  function huntAttrInfo(h) {
    h = h || S.hunt || defaults().hunt;
    var attrs = huntStageAttrs(h);
    var pct = huntAttrMap(h);
    var tot = (C.huntAttrTotals ? C.huntAttrTotals(attrs) : {}) || {};
    var total = tot.__total || 0;
    var shares = [];
    HUNT_ATTR_KEYS.forEach(function (k) {
      var c = tot[k] || 0;
      if (c > 0) {
        shares.push({ key: k, name: HUNT_ATTR_LABEL[k], count: c, sharePct: total ? (c / total) * 100 : 0, pct: pct[k] });
      }
    });
    shares.sort(function (a, b) { return b.count - a.count || a.key.localeCompare(b.key); });
    var mul = C.huntAttrMul ? C.huntAttrMul(attrs, pct) : 1;
    return { attrs: attrs, shares: shares, pct: pct, mul: mul, total: total };
  }
  function huntAttrLineHtml(h) {
    h = h || S.hunt || defaults().hunt;
    var info = huntAttrInfo(h);
    var head = '속성 피해 증가 <em>% · 몬스터 속성별</em> ';
    if (!info.attrs || !info.shares.length) {
      return head + '<em>이면 단계를 고르면 몬스터 속성에 맞게 반영됩니다.</em>';
    }
    var mix = info.shares.map(function (s) { return s.name + ' ' + num(s.sharePct, 0) + '%'; }).join(' · ');
    var hit = info.shares.filter(function (s) { return s.pct > 0; });
    var tail;
    if (hit.length && info.mul > 1.0000001) {
      tail = '<b>' + hit.map(function (s) { return s.name + ' +' + num(s.pct, 2) + '%'; }).join(' · ') + '</b> → ×' + num(info.mul, 4);
      var b = huntBasicInfo(h);
      if (b.source === 'spec') { tail += ' (평균 평타 ' + group(Math.floor(b.dmg * info.mul + 1e-9)) + ')'; }
    } else {
      tail = hit.length ? '해당 속성 몹 없음 → ×1' : '속성 보너스 없음 → ×1';
    }
    return head + '<em>' + mix + ' · ' + tail + '</em>';
  }
  function updateHuntAttrLine() {
    var box = document.getElementById('ds-hunt-attr');
    if (box) { box.innerHTML = huntAttrLineHtml(S.hunt); }
  }

  /* 고른 사냥터로 「평타 몇 방」을 환산 — 사냥터가 없으면 null */
  function huntGroundHits(h) {
    var g = C.huntGround ? C.huntGround(h.groundId || HUNT_DEFAULT_GROUND) : null;
    if (!g) { return null; }
    var b = huntBasicInfo(h);
    var auto = b.dmg > 0 ? b.dmg : HUNT_EXAMPLE_AUTO;
    return { ground: g, auto: auto, basic: b, example: !(b.dmg > 0), hits: g.hp / auto };
  }

  /* 2 스펙 맨 위 1줄 요약 — 평타 · 치명타 · 몹 1방 */
  function huntAutoLineHtml(h) {
    h = h || S.hunt || defaults().hunt;
    var b = huntBasicInfo(h);
    if (b.source === 'spec') {
      var c = huntCritInfo(h);
      var m = huntMobDmgInfo(h);
      return '내 평타 1타 <b>' + group(b.dmg) + '</b> <em>(공격 속도 ' + num(b.rule.interval, 2) + '초)</em>' +
        ' · 치명타 <b>' + group(b.critDmg) + '</b> <em>(' + critPct(c.pct) + '% · ×' + num(b.critMult, 4) + ')</em>' +
        (m.auto > 0 ? ' · 몹 1방 <b>' + group(m.auto) + '</b>' : '');
    }
    if (b.source === 'legacy') {
      return '옛 저장값 평타 <b>' + group(b.dmg) + '</b> 사용 중 <em>· 위에 공격력·피해 증가를 적으면 자동 계산으로 바뀝니다</em>';
    }
    return '위 <b>공격력</b> 등을 적으면 평타·치명타가 자동으로 계산됩니다 <em>(지금은 예시 ' + group(HUNT_EXAMPLE_AUTO) + ')</em>';
  }

  /* 2 스펙 접기 안 — 실제 숫자를 넣은 계산식 */
  function huntAutoFormulaHtml(h) {
    h = h || S.hunt || defaults().hunt;
    var b = huntBasicInfo(h);
    if (b.source === 'spec') {
      var c = huntCritInfo(h);
      var m = huntMobDmgInfo(h);
      return '<b>내 평타 1타 자동 계산</b> — 공격력 <b>' + group(b.atk) + '</b> × ' + num(b.rule.coeff, 0) + '% × ' +
        num(b.rule.pveCorr, 2) + ' × ' + num(b.rule.levelFactor, 3) + ' × (1 + 피해 <b>' + num(b.dmgUp, 2) + '%</b>) × (1 + 일반 요귀 <b>' + num(b.normal, 2) + '%</b>) × ' +
        (function () { var am = huntAttrInfo(h).mul; return am > 1.0000001 ? '속성 보정 <b>×' + num(am, 4) + '</b> × ' : ''; })() +
        group(b.atk) + ' ÷ (' + group(b.atk) + ' + 방어 <b>' + num(b.defEff, 3) + '</b>) = <b>' + group(b.dmg) + '</b><br>' +
        '<em>방어 ' + num(b.defEff, 3) + ' = max((1 − 관통 ' + num(b.pen, 2) + '%) × 몹 방어력 ' + num(b.mobDef, 0) + ', 1) · 치명타 피해 배율 max(1.1, 1 + ' + num(b.critDmgPct, 2) + '%) = ' + num(b.critMult, 4) + '배 → 치명타 ' + group(b.critDmg) + '</em>' +
        (m.auto > 0 ? ' <em>· 몹 1방 ' + group(m.auto) + '</em>' : '') +
        ' <em>· 치명타 확률 ' + critPct(c.pct) + '%</em>';
    }
    return huntAutoLineHtml(h);
  }

  /* ---------------------------------------------------------
     🎯 치명타 적중 → 치명타 확률 (v57)
     · 준형 님 요청: 「치명타 확률 퍼센트적는곳에 치명타 적중으로 기입하게하고
       몇퍼센트 나온다 적어주면될거같아」
     · 식은 덱깨비 「회피율·치명타율」과 같습니다 — (적중 − 요귀 저항) × 0.1, 0~80%.
     · 사냥터 선택: 그 사냥터의 critRes(치명타 저항)로 계산해 엔진(critPct)에 넘깁니다.
     · 직접 입력(비경): 저항이 공개되지 않아 「요귀 치명타 저항」 칸(기본 0)으로 계산합니다.
     --------------------------------------------------------- */
  function huntCritInfo(h) {
    h = h || S.hunt || defaults().hunt;
    var hit = Number(h.critHit);
    if (!(hit >= 0)) { hit = HUNT_CRIT_HIT; }
    var groundMode = h.hpMode === 'ground';
    var g = groundMode && C.huntGround ? C.huntGround(h.groundId || HUNT_DEFAULT_GROUND) : null;
    var res = groundMode ? Number((g && g.critRes) || 0) : Number(h.critRes || 0);
    var pct = C.huntCritPct ? C.huntCritPct(hit, res) : 0;
    var rule = C.huntCritRule ? C.huntCritRule() : { corr: 0.8, base: 0, basePct: 0, cap: 80 };
    return {
      hit: hit, res: res, pct: pct, cap: rule.cap, corr: rule.corr, basePct: rule.basePct,
      atCap: pct >= rule.cap - 1e-9, atFloor: !(pct > 0),
      groundMode: groundMode, ground: g
    };
  }

  /* 「치명타 적중 2,699 → 치명타 확률 80.0%」 한 줄 — 저항·상한·하한을 짧게 덧붙입니다 */
  function huntCritLineHtml(h) {
    var c = huntCritInfo(h);
    var out = '치명타 적중 <b>' + group(c.hit) + '</b> → <b>치명타 확률 ' + critPct(c.pct) + '%</b>';
    var tail = [];
    tail.push(c.groundMode
      ? '요귀 저항 ' + group(c.res)
      : '비경 저항 ' + group(c.res) + ' 기준 (저항은 공개되지 않음)');
    tail.push('클라 비율식 ' + num(c.corr, 1) + '×(' + group(c.hit) + '−' + group(c.res) + ')÷(' + group(c.hit) + '+' + group(c.res) + ')');
    if (c.atCap) { tail.push('상한 ' + num(c.cap, 0) + '% (더 올려도 그대로)'); }
    else if (c.atFloor) { tail.push('적중이 저항보다 낮아 0%'); }
    return out + ' <em>· ' + tail.join(' · ') + '</em>';
  }

  function updateHuntCritLine() {
    var box = document.getElementById('ds-hunt-crit');
    if (box) { box.innerHTML = huntCritLineHtml(S.hunt); }
  }

  /* ---------------------------------------------------------
     🛡 기본 공격 회피 → 요귀 공격 빗나감 확률 (v67)
     · 식은 클라이언트 설정값·깨비지지 표기와 같습니다 (v761) — 1 − 1.8×명중÷(명중+회피), 하한 0%·상한 100.1%.
     · 사냥터 선택: 그 사냥터의 dodgeAcc(요귀 공격 정확도)로 계산해 엔진(dodgePct)에 넘기고,
       엔진은 맞는 피해에 (1 − 확률)을 곱해 버티기를 계산합니다.
     · 직접 입력(비경): 정확도를 「요귀 공격 정확도」 칸으로 계산합니다.
     · v68 — 회피·정확도는 「모르면 빈칸」. 둘 중 하나라도 비어 있으면(known=false) 빗나감을
       계산하지 않고 맞는 피해를 그대로 둡니다(엔진 dodgePct = 0). 명시한 0은 실제 값입니다.
     --------------------------------------------------------- */
  function huntDodgeInfo(h) {
    h = h || S.hunt || defaults().hunt;
    var dodge = (h.dodge === null || h.dodge === undefined || h.dodge === '') ? null : Number(h.dodge);
    if (!(dodge >= 0)) { dodge = null; }
    var groundMode = h.hpMode === 'ground';
    var g = groundMode && C.huntGround ? C.huntGround(h.groundId || HUNT_DEFAULT_GROUND) : null;
    var acc;
    if (groundMode) {
      acc = (g && g.dodgeAcc !== null && g.dodgeAcc !== undefined) ? Number(g.dodgeAcc) : null;
    } else {
      acc = (h.dodgeAcc === null || h.dodgeAcc === undefined || h.dodgeAcc === '') ? null : Number(h.dodgeAcc);
    }
    if (!(acc >= 0)) { acc = null; }
    var known = dodge !== null && acc !== null;
    var pct = known && C.huntDodgePct ? C.huntDodgePct(dodge, acc) : 0;
    var rule = C.huntDodgeRule ? C.huntDodgeRule() : { corr: 1.8, min: 0, max: 100.1, cap: 100.1 };
    return {
      dodge: dodge, acc: acc, pct: pct, known: known, cap: rule.max, min: rule.min, corr: rule.corr,
      atCap: known && pct >= rule.max - 1e-9, atFloor: known && pct <= rule.min + 1e-9,
      groundMode: groundMode, ground: g
    };
  }

  /* 「기본 공격 회피 2,408 → 요귀 공격 빗나감 28.5%」 한 줄 — 정확도·상한·하한을 짧게 덧붙입니다 */
  function huntDodgeLineHtml(h) {
    var d = huntDodgeInfo(h);
    if (!d.known) {
      var miss = [];
      if (d.dodge === null) { miss.push('기본 공격 회피'); }
      if (d.acc === null) { miss.push(d.groundMode ? '요귀 정확도' : '비경 정확도'); }
      return '기본 공격 회피 <b>미입력</b> → <b>빗나감 계산 안 함</b> <em>· 모르는 칸(' + miss.join('·') +
        ')이 있으면 맞는 피해를 그대로 계산해요 · 회피는 상세 탭, 비경 정확도는 깨비지지 참고</em>';
    }
    var out = '기본 공격 회피 <b>' + group(d.dodge) + '</b> → <b>요귀 공격 빗나감 ' + critPct(d.pct) + '%</b>';
    var tail = [];
    tail.push(d.groundMode
      ? '요귀 정확도 ' + group(d.acc)
      : '비경 정확도 ' + group(d.acc) + ' 기준');
    if (d.atCap) { tail.push('상한 ' + num(d.cap, 0) + '% (더 올려도 그대로)'); }
    else if (d.atFloor) { tail.push('하한 ' + num(d.min, 0) + '% (더 내려도 그대로)'); }
    tail.push('맞는 피해 ' + critPct(d.pct) + '% 감소로 버티기에 적용');
    return out + ' <em>· ' + tail.join(' · ') + '</em>';
  }

  function updateHuntDodgeLine() {
    var box = document.getElementById('ds-hunt-dodge');
    if (box) { box.innerHTML = huntDodgeLineHtml(S.hunt); }
  }

  /* ---------------------------------------------------------
     🛡 몹 1방 피해 자동 계산 (v810 — 실측 확정식, PvE × 0.1 없음)
       예상 몹 1방 피해 = 몹 공격력 × (몹 공격력 ÷ (몹 공격력 + 내 방어력)) × (1 − 피해 감소% ÷ 100)
     · 이면 단계를 고르면 그 단계 몹 공격력(stages[2])이 있고, 2 스펙에 「내 방어력」을 적으면 자동 계산합니다.
     · 「몹 1마리 피격 데미지」 칸에 직접 적은 값이 있으면 그 값을 우선하고, 칸을 비우면 자동 계산으로 돌아갑니다.
     · 51단계 공격력 11,122 · 방어 39,779 · 피감 0.86% → 2,409 (실측 −2,491~−2,770 구간) */
  function huntMobDmgInfo(h) {
    h = h || S.hunt || defaults().hunt;
    var groundMode = h.hpMode === 'ground';
    var g = (groundMode && C.huntGround) ? C.huntGround(huntAbyssSafeId(h.groundId)) : null;
    var abyss = !!(g && g.abyss);
    var atk = abyss && g.atk ? Number(g.atk) : 0;
    var myDef = Number(h.myDef) || 0;
    var red = Math.max(0, Math.min(100, Number(h.dmgReducePct) || 0));
    /* v867 — 일반 요귀 피해 감소 % (AttributeNormalDamageDown) — 피해 감소와 곱연산, 합산 여부는 서버 공식 미확인 */
    var normalRed = Math.max(0, Math.min(100, Number(h.normalDmgReducePct) || 0));
    var auto = (groundMode && abyss && atk > 0 && myDef > 0 && C.huntMobDmgAuto) ? C.huntMobDmgAuto(atk, myDef, red, normalRed) : 0;
    /* v811 — 「몹 1마리 피격 데미지」 직접 입력 칸 제거: 항상 자동 계산 */
    return {
      groundMode: groundMode, ground: g, abyss: abyss, atk: atk, myDef: myDef, reduce: red, normalReduce: normalRed,
      auto: auto, direct: 0, used: auto,
      mode: auto > 0 ? 'auto' : 'none'
    };
  }

  function huntMobDmgLineHtml(h) {
    var m = huntMobDmgInfo(h);
    var formula = '몹 공격력 <b>' + group(m.atk) + '</b> × ' + group(m.atk) + ' ÷ (' + group(m.atk) + ' + 방어 <b>' + group(m.myDef) + '</b>) × (1 − 피해 감소 <b>' + num(m.reduce, 2) + '%</b>) × (1 − 일반 요귀 피해 감소 <b>' + num(m.normalReduce, 2) + '%</b>) × 1.15 = <b>' + group(m.auto) + '</b>';
    if (m.mode === 'auto') {
      return '<b>몹 1방 피해 자동 계산</b> — ' + formula + ' <em>· 실측식(×1.15) · 피해 감소와 곱연산 적용 · 합산 여부는 서버 공식 미확인</em>';
    }
    if (m.groundMode && m.abyss && m.atk > 0) {
      return '이면 ' + esc(m.ground.abyss) + '단계 · 몹 공격력 <b>' + group(m.atk) + '</b> — 2 스펙의 <b>내 방어력</b>을 적으면 몹 1방 피해를 자동으로 계산합니다.';
    }
    return '이면 단계를 고르고 <b>내 방어력</b>을 적으면 몹 1방 피해를 자동으로 계산합니다 (예: 51단계 · 방어 39,779 · 피감 0.86% → 2,770).';
  }

  function updateHuntMobDmgLine() {
    var box = document.getElementById('ds-hunt-mobdmg');
    if (box) { box.innerHTML = huntMobDmgLineHtml(S.hunt); }
  }

  /* 헌신 신식 개방 강화 효과 — 생명의 흐름(1120010) [신식 개방 강화 효과] 받는 피해 10% 감소 (인게임 스샷 확인, v810)
     · 헌신 신식 개방(헌신 도술 3개 이상 장착) + 생명의 흐름 장착일 때 적용 */
  function huntTakenReduceInfo() {
    var slots = (S && S.slots) || [];
    var sin = [];
    try { sin = C.sinStyles ? C.sinStyles(slots) : []; } catch (e) { sin = []; }
    var sac = false, i;
    for (i = 0; i < sin.length; i++) { if (sin[i].key === 'sacrifice') { sac = true; break; } }
    var hasFlow = false;
    for (i = 0; i < slots.length; i++) { if (Number(slots[i]) === 1120010) { hasFlow = true; break; } }
    var pct = (sac && hasFlow) ? 10 : 0;
    return { pct: pct, sin: sac, hasFlow: hasFlow };
  }

  function huntTakenReduceLineHtml() {
    var t = huntTakenReduceInfo();
    if (t.pct > 0) { return '헌신 신식 개방 강화 — <b>생명의 흐름</b> 받는 피해 <b>' + num(t.pct, 0) + '% 감소</b> 적용 (버티기 판정에 반영)'; }
    if (t.sin && !t.hasFlow) { return '헌신 신식 개방 중 — <b>생명의 흐름</b>을 넣으면 받는 피해 10% 감소가 버티기 판정에 붙습니다'; }
    return '헌신 도술 3개를 넣어 <b>헌신 신식 개방</b> + <b>생명의 흐름</b>을 장착하면 받는 피해 <b>10% 감소</b>가 버티기 판정에 붙습니다';
  }

  /* 일반 요괴 추가 대미지 줄 — 칸을 고치면 바로 ×배수로 바뀝니다 (v58) */
  function updateHuntNormalLine() {
    var box = document.getElementById('ds-hunt-normal');
    if (box) { box.innerHTML = huntNormalNoteHtml(S.hunt, (S.hunt || {}).hpMode === 'ground'); }
  }

  /* 자사계산기 머리말 한 줄 — 마릿수·부활·평타 속도·치명타·일반 요괴 추가 대미지 */
  function huntHintText(h) {
    h = h || S.hunt || defaults().hunt;
    var c = huntCritInfo(h);
    var nm = Number(h.normalMobDmgPct) || 0;
    var dd = huntDodgeInfo(h);
    /* v735: 상세 수치는 아래 입력 칸과 「치명타 적중 → 확률」 줄에 있어, 머리 힌트는 핵심만 남깁니다 */
    return num(h.maxMobs, 0) + '마리 · ' + num(h.respawnSec, 1) + '초';
  }

  function huntGroundSummary(g) {
    if (!g) { return ''; }
    if (g.abyss) {
      return (g.cp ? '권장 전투력 ' + group(g.cp) + ' · ' : '') +
        '이면 ' + g.abyss + '단계 · 몹 ' + num(g.mobs, 0) + '종 · 몹 체력 ' + group(g.hp) +
        ' · 몹 공격력 ' + group(g.atk) + ' · 공격 정확도 ' + group(g.dodgeAcc) + ' · 치명타 저항 ' + group(g.critRes) +
        (g.abyss >= ABYSS_AGGRO_FROM ? ' · <b>선공형(먼저 공격)</b>' : '') +
        (g.names && g.names.length ? ' · ' + esc(g.names.join(', ')) : '');
    }
    var hp = g.hpMin && g.hpMax && g.hpMin !== g.hpMax
      ? group(g.hpMin) + ' ~ ' + group(g.hpMax) + ' (대표 ' + group(g.hp) + ')'
      : group(g.hp);
    return '권장 전투력 ' + group(g.cp) + ' · Lv ' + esc(g.lv) + ' · 몹 ' + num(g.mobs, 0) + '종 · 몹 체력 ' + hp;
  }

  /* 헌신 회복 — 장착한 생명의 흐름·생명의 축복이 내 공격력의 몇 %로 차는지 (v54)
     · 회복 %는 그 도술의 계열(헌신) 강화 단계를 따릅니다 — 「내 스펙 조정」의 헌신 강화 Lv
     · 생명의 흐름 = 1초마다 5회(5초 지속) · 생명의 축복 = 즉시 1회 */
  function huntHealRows() {
    var out = [];
    var atk = Number((S.hunt || {}).myAtk) || 0;
    S.slots.forEach(function (id) {
      var sk = id ? C.skillById(id) : null;
      if (!sk || !C.healPlan) { return; }
      var p = C.healPlan(id, enhLevelOf(sk.st), atk);
      if (p) { out.push(p); }
    });
    return out;
  }

  function huntHealLineHtml() {
    var rows = huntHealRows();
    if (!rows.length) {
      return '장착한 <b>헌신 회복 도술</b>이 없습니다 — 8칸에 <b>생명의 흐름</b>·<b>생명의 축복</b>·<b>조화의 파동</b>을 넣으면 회복량이 여기에 나옵니다.';
    }
    var lines = rows.map(function (p) {
      var head = '<b>' + esc(p.name) + '</b> <em>헌신 +' + p.enh + '강</em> · ';
      var pctTxt = p.ticks > 1
        ? '1초마다 공격력 <b>' + num(p.pct, 2) + '%</b> × ' + p.ticks + '회 = 시전 1회 <b>공격력 ' + num(p.totalPct, 1) + '%</b>'
        : '즉시 공격력 <b>' + num(p.pct, 2) + '%</b>';
      return head + pctTxt + (p.on ? ' = <b>+' + group(p.total) + ' HP</b>' : '');
    });
    var anyOn = rows.some(function (p) { return p.on; });
    return lines.join('<br>') +
      (anyOn ? ' <em>· 강화는 저장된 헌신 강화 Lv를 따릅니다</em>'
        : ' <em>· 내 공격력을 적으면 HP까지 계산합니다</em>');
  }

  /* 「몹 체력 ÷ 내 평타 = 몇 방」 줄 — 사냥터를 고른 채 평타만 고쳐도 바로 바뀝니다 */
  function updateHuntCalcLine() {
    var box = document.getElementById('ds-hunt-calc');
    if (!box) { return; }
    var gh = huntGroundHits({ groundId: S.hunt.groundId || HUNT_DEFAULT_GROUND, myAtk: S.hunt.myAtk, dmgUpPct: S.hunt.dmgUpPct, normalMobDmgPct: S.hunt.normalMobDmgPct, penPct: S.hunt.penPct, myAutoDmg: S.hunt.myAutoDmg, hpMode: 'ground' });
    if (!gh) { box.textContent = '사냥터를 골라 주세요.'; return; }
    box.innerHTML = '몹 체력 <b>' + group(gh.ground.hp) + '</b> ÷ 내 평타 <b>' + group(gh.auto) + '</b> = <b>' +
      num(gh.hits, 2) + '방</b>' +
      (gh.example ? ' <em>· 2 스펙에 공격력을 적으면 내 평타로 바뀝니다 (지금은 예시 ' + group(HUNT_EXAMPLE_AUTO) + ')</em>' : '') +
      critHitsNote(gh.hits, S.hunt);
  }

  /* 치명타를 넣으면 실질 몇 방인지 — 사냥터 선택은 「노크리 평타」 기준이라 치명타 기대 피해를 그대로 곱합니다 (v56)
     · v57 — 확률은 「치명타 적중 − 요귀 저항」으로 계산한 값(huntCritInfo)을 쓰고,
       직접 입력(비경)은 50%·+20% 기준 대비 배수로 환산하므로 그 사실을 함께 적습니다. */
  function critHitsNote(hits, h) {
    h = h || S.hunt || {};
    var c = huntCritInfo(h);
    var cd = Number(h.critDmgPct);
    if (!(hits > 0)) { return ''; }
    var critMul = c.pct > 0 ? 1 + (c.pct / 100) * (cd / 100) : 1;
    if (!(critMul > 1)) { return ''; }
    /* v813 — 평타 1타에 일반 요괴 피해 증가가 이미 들어가므로 치명타 몫만 나눕니다 */
    return ' <em>· 치명타 ' + critPct(c.pct) + '%·+' + num(cd, 1) + '% 넣으면 <b>' + num(hits / critMul, 2) + '방</b></em>';
  }

  /* 일반 요귀 피해 증가 — 게임 상세 스펙 창의 「일반 요귀 피해 증가 %」(옛 전설 장비 추가 옵션과 같은 칸) */
  function huntNormalNoteHtml(h, groundMode) {
    h = h || S.hunt || {};
    var pct = Math.max(0, Number(h.normalMobDmgPct) || 0);
    if (pct > 0) {
      return '일반 요귀 피해 증가 <b>+' + num(pct, 2) + '%</b> → 평타 1타 계산에 <b>×' + num(1 + pct / 100, 4) + '</b> 반영 (도술도 같은 기준)';
    }
    return '일반 요귀 피해 증가 <b>0%</b> — 상세 스펙 창의 「일반 요귀 피해 증가」 값을 적으면 평타 1타에 반영됩니다';
  }

  /* 2 스펙에서 바뀐 값을 모든 요약 줄에 한 번에 반영 */
  function updateHuntSpecLines() {
    var h = S.hunt || defaults().hunt;
    var ab = document.getElementById('ds-hunt-auto');
    if (ab) { ab.innerHTML = huntAutoLineHtml(h); }
    var af = document.getElementById('ds-hunt-autoform');
    if (af) { af.innerHTML = huntAutoFormulaHtml(h); }
    updateHuntCritLine();
    updateHuntDodgeLine();
    updateHuntNormalLine();
    updateHuntMobDmgLine();
    updateHuntCalcLine();
    updateHuntAttrLine();
    var hb = document.getElementById('ds-hunt-heal');
    if (hb) { hb.innerHTML = huntHealLineHtml(); }
    var tb = document.getElementById('ds-hunt-taken');
    if (tb) { tb.innerHTML = huntTakenReduceLineHtml(); }
  }

  function huntGroundOptions(sel) {
    var html = '';
    /* v811 — 일반 사냥터 27곳 제거: 「이면 1~112단계」만 표시 */
    var ab = huntAbyssList();
    if (ab.length) {
      html += '<optgroup label="이면 1~112단계">';
      ab.forEach(function (g) {
        /* v836 (준형님): 단계 옆에는 전투력만 — 몹 체력·공격력·이름은 아래 설명 줄에 이미 있습니다 */
        html += '<option value="' + esc(g.id) + '"' + (String(g.id) === String(sel) ? ' selected' : '') + '>' +
          esc(g.abyss + '단계' + (g.cp ? ' · 전투력 ' + group(g.cp) : '')) + '</option>';
      });
      html += '</optgroup>';
    }
    return html;
  }

  /* v808 — 자사계산기를 「1 사냥터」와 「2 스펙」 두 카드로 나눠 그립니다.
     · 1 사냥터(#ds-hunt-ground): 이면 사냥터 1~112단계 · 몹 체력 ÷ 내 평타 · 몹 1방 피해 자동 계산 · 계산 시간
     · 2 스펙(#ds-hunt): v813부터 게임 「상세 스펙」 창 값만 적습니다 —
       공격(공격력·치명타 적중·치명타 피해 증가·피해 증가·일반 요괴 피해 증가·관통률) /
       방어(방어력·피해 감소·기본 공격 회피) / 유틸·생존(체력·자연 회복·이동 속도 증가·헌신 회복·물약)
     · 두 카드 아래 3 도술(프리셋·공유·8칸·순서) → 4 결과(#ds-hunt-sec) 순서는 2D 드로어를 열고 닫아도 그대로입니다. */
  function renderHuntForm() {
    renderHuntGroundForm();
    renderHuntSpecForm();
    renderHuntOut();
  }

  function renderHuntGroundForm() {
    /* v811 — 1 사냥터는 「이면 사냥터 1~112단계」만: 이면 단계 선택 + 몹 스펙 안내 + 자동 계산 줄 + 계산 시간 */
    if (!el.huntGround) { return; }
    var h = S.hunt || defaults().hunt;
    var durBtns = HUNT_DURS.map(function (d) {
      return '<button type="button" class="ds-seg' + (Number(h.duration) === d ? ' is-on' : '') + '" data-hunt-dur="' + d + '">' +
        esc(HUNT_DUR_LABEL[d]) + '</button>';
    }).join('');
    var sel = huntAbyssSafeId(h.groundId);
    var gh = huntGroundHits({ groundId: sel, myAtk: h.myAtk, dmgUpPct: h.dmgUpPct, normalMobDmgPct: h.normalMobDmgPct, penPct: h.penPct, myAutoDmg: h.myAutoDmg, hpMode: 'ground' });
    el.huntGround.innerHTML = [
      '<label class="ds-hunt__f ds-hunt__f--wide"><span>이면 사냥터 <em>1~112단계</em></span>',
      '  <select class="ds-hunt__select" data-hunt-ground="1" aria-label="이면 사냥터 고르기">' + huntGroundOptions(sel) + '</select></label>',
      '<p class="ds-hunt__gsum" id="ds-hunt-ground-sum">' + huntGroundSummary(gh ? gh.ground : null) + '</p>',
      '<p class="ds-hunt__calc" id="ds-hunt-calc">' + (gh
        ? '몹 체력 <b>' + group(gh.ground.hp) + '</b> ÷ 내 평타 <b>' + group(gh.auto) + '</b> = <b>' + num(gh.hits, 2) + '방</b>' + critHitsNote(gh.hits, h)
          + (gh.example ? ' <em>· 2 스펙에 공격력을 적으면 내 평타로 바뀝니다 (지금은 예시 ' + group(HUNT_EXAMPLE_AUTO) + ')</em>' : '')
        : '이면 단계를 골라 주세요.') + '</p>',
      '<p class="ds-hunt__calc ds-hunt__mobdmg" id="ds-hunt-mobdmg">' + huntMobDmgLineHtml(h) + '</p>',
      '<p class="ds-hunt__qnote">이면 1~112단계의 몹 체력·치명타 저항·공격 정확도·몹 공격력이 그대로 들어가고, <b>🏹 2D 시뮬레이션</b>과 <b>사냥터 수익·드랍템</b> 카드도 같은 단계로 이어집니다. <b>93단계부터는 선공형</b>(요귀가 먼저 공격)으로 자동 적용됩니다. 최대 마릿수 15마리 · 부활 5초 고정.</p>',
      '<div class="ds-hunt__dur"><span class="ds-hunt__durlabel">계산 시간</span><div class="ds-segs">' + durBtns + '</div></div>'
    ].join('\n');
  }


  /* v813 — 2 스펙: 게임 「상세」 스펙 창 3탭(공격·방어·유틸)의 수치만 적습니다.
     v814 — 3열 컴팩트 그리드(한 화면에 2 스펙) + 공격 탭의 속성 피해 증가 5종 + 도술 피해 증가(전체·계열 12종) 통합.
     평타·치명타·몹 1방은 전부 여기 값에서 자동 계산되고, 설명은 1줄 요약 + 접기(details)로 내렸습니다. */
  function specNumVal(v, d) {
    var n = Number(v);
    if (!(n > 0)) { return ''; }
    return num(n, d == null ? 2 : d);
  }
  /* v833 — 장착 무기 선택: 드롭다운 대신 5종 체크(라디오) 방식 (준형님 지시) */
  function huntWeaponChips(cur) {
    var list = (C.huntWeapons && C.huntWeapons()) || [];
    var k = (C.huntWeaponInfo ? C.huntWeaponInfo(cur) : { key: 'staff' }).key;
    var out = '';
    for (var i = 0; i < list.length; i += 1) {
      var w = list[i], on = (w.key === k);
      out += '<label class="ds-hunt__wchk' + (on ? ' is-on' : '') + '">' +
        '<input type="radio" name="ds-hunt-weapon" data-hunt-weapon="1" value="' + esc(w.key) + '"' + (on ? ' checked' : '') + '>' +
        '<span>' + esc(w.name) + '</span></label>';
    }
    return out;
  }
  /* v828 — 무기별 기본 공격 계수 선택 (클라 fbdataskillconfig basic_attack_*) */
  function huntWeaponOptions(cur) {
    var list = (C.huntWeapons && C.huntWeapons()) || [];
    var k = (C.huntWeaponInfo ? C.huntWeaponInfo(cur) : { key: 'staff' }).key;
    var out = '';
    for (var i = 0; i < list.length; i += 1) {
      out += '<option value="' + list[i].key + '"' + (list[i].key === k ? ' selected' : '') + '>' +
        esc(list[i].name) + ' · ' + list[i].coeff + '% · ' + list[i].range + 'm</option>';
    }
    return out;
  }

  function renderHuntSpecForm() {
    if (!el.hunt) { return; }
    var h = S.hunt || defaults().hunt;
    var groundMode = h.hpMode === 'ground';
    /* 3열 컴팩트 1칸 — 라벨은 좌상단, 입력칸은 높이 32px + 오른쪽 단위(%)
       단위는 입력칸 안에 작게 붙여 라벨이 한 줄/두 줄로 깔끔하게 끝나게 합니다. */
    function f(label, key, val, ph, opt) {
      var o = opt || {};
      var attrs = ' type="number" min="0" max="' + (o.max || 100000000) + '" step="' + (o.step || 1) + '" inputmode="' + (o.int ? 'numeric' : 'decimal') + '" data-hunt="' + key + '"';
      return '<label class="ds-hunt__f"><span class="ds-hunt__fl">' + label + '</span>' +
        '<span class="ds-hunt__in' + (o.unit ? ' ds-hunt__in--u' : '') + (o.unit && o.unit.length > 1 ? ' ds-hunt__in--uw' : '') + '"><input' + attrs + ' placeholder="' + (ph || '') + '" value="' + val + '">' +
        (o.unit ? '<em class="ds-hunt__u">' + o.unit + '</em>' : '') + '</span></label>';
    }
    /* 도술 피해 증가 — 전체 + 계열 12종 (S.allDosulDmgPct · S.styleDmgPct 그대로 사용 · 3 도술에 중복 칸 없음)
       · 2 스펙에는 「전체」와 장착 중(또는 값이 있는) 계열을 먼저 보여 주고, 나머지 계열은 접기 한 칸에 둡니다. */
    var counts = slotStyleCounts();
    var allPct = clampPct(S.allDosulDmgPct);
    function styleCell(st, extraCls) {
      var v = clampPct(S.styleDmgPct && S.styleDmgPct[st.key]);
      var cnt = counts[st.key] || 0;
      return '<label class="ds-hunt__fs' + (cnt > 0 ? ' is-on' : '') + (v > 0 ? ' is-set' : '') + (extraCls ? ' ' + extraCls : '') + '"' +
        ' data-sdmg-cell="' + esc(st.key) + '" style="--ds-style:' + esc(st.color) + '">' +
        '<span class="ds-hunt__fsn"><i></i>' + esc(st.name) +
        (cnt > 0 ? '<em class="ds-hunt__fsc" title="③ 도술 장착 8칸에 ' + cnt + '개">' + cnt + '</em>' : '') +
        '</span>' +
        '<input type="number" min="0" max="500" step="0.1" inputmode="decimal" placeholder="0"' +
        ' value="' + (v > 0 ? num(v, 1) : '') + '" data-sdmg="' + esc(st.key) + '"' +
        ' aria-label="' + esc(st.name) + ' 계열 도술 피해 (%)">' +
        '<em class="ds-hunt__u">%</em></label>';
    }
    var allStyles = (C.styles ? C.styles() : []);
    var mainStyles = [], moreStyles = [];
    allStyles.forEach(function (st) {
      var cnt = counts[st.key] || 0;
      var v = clampPct(S.styleDmgPct && S.styleDmgPct[st.key]);
      if (cnt > 0 || v > 0) { mainStyles.push(st); } else { moreStyles.push(st); }
    });
    var allCell = '<label class="ds-hunt__fs ds-hunt__fs--all' + (allPct > 0 ? ' is-set' : '') + '" data-sdmg-cell="all">' +
      '<span class="ds-hunt__fsn">전체</span>' +
      '<input type="number" min="0" max="500" step="0.1" inputmode="decimal" placeholder="0"' +
      ' value="' + (allPct > 0 ? num(allPct, 1) : '') + '" data-sdmg-all aria-label="전체 도술 피해 (%)">' +
      '<em class="ds-hunt__u">%</em></label>';
    /* 속성 피해 증가 — 5종 미니 칸 (한 줄 5열) */
    function attrCell(label, key, title) {
      return '<label class="ds-hunt__fs ds-hunt__fs--attr" title="' + title + '">' +
        '<span class="ds-hunt__fsn">' + label + '</span>' +
        '<input type="number" min="0" max="1000" step="0.01" inputmode="decimal" placeholder="0"' +
        ' value="' + specNumVal(h[key], 2) + '" data-hunt="' + key + '" aria-label="' + title + '"></label>';
    }
    el.hunt.innerHTML = [
      '<p class="ds-hunt__ghead">공격</p>',
      '<div class="ds-hunt__grid">',
      f('공격력', 'myAtk', specNumVal(h.myAtk, 0), '0', { int: true, step: 1, max: 1000000000 }),
      f('치명타 적중', 'critHit', specNumVal(h.critHit, 0), '0', { int: true, step: 1, max: 1000000 }),
      f('치명타 피해 증가', 'critDmgPct', specNumVal(h.critDmgPct, 2), '0', { unit: '%', step: 0.01, max: 500 }),
      f('일반 요귀 피해 증가', 'normalMobDmgPct', specNumVal(h.normalMobDmgPct, 2), '0', { unit: '%', step: 0.01, max: 1000 }),
      f('관통률', 'penPct', specNumVal(h.penPct, 2), '0', { unit: '%', step: 0.01, max: 100 }),
      f('피해 증가', 'dmgUpPct', specNumVal(h.dmgUpPct, 2), '0', { unit: '%', step: 0.01, max: 1000 }),
      '</div>',
      '<div class="ds-hunt__f ds-hunt__f--wide ds-hunt__f--weapon"><span>장착 무기 <em>선택</em></span>',
      '  <div class="ds-hunt__wsel" role="radiogroup" aria-label="장착 무기 선택">' + huntWeaponChips(h.weapon) + '</div></div>',
      '<p class="ds-hunt__ghead ds-hunt__ghead--attr" id="ds-hunt-attr">' + huntAttrLineHtml(h) + '</p>',
      '<div class="ds-hunt__grid ds-hunt__grid--attr">',
      attrCell('인간', 'attrHumanPct', '인간속성 피해 증가 (%)'),
      attrCell('요마', 'attrDemonicPct', '요마속성 피해 증가 (%)'),
      attrCell('요수', 'attrBestialPct', '요수속성 피해 증가 (%)'),
      attrCell('요물', 'attrAberrantPct', '요물속성 피해 증가 (%)'),
      attrCell('원귀', 'attrSpectralPct', '원귀속성 피해 증가 (%)'),
      '</div>',
      '<p class="ds-hunt__ghead">도술 피해 증가 <em>전체 + 계열 · 평타 제외</em></p>',
      '<div class="ds-hunt__grid ds-hunt__grid--dsdmg">',
      allCell + mainStyles.map(function (st) { return styleCell(st); }).join(''),
      '</div>',
      (moreStyles.length
        ? '<details class="ds-hunt__fold ds-hunt__fold--sdmg"><summary>다른 계열 도술 피해 ' + moreStyles.length + '종 <em>무기 추가 옵션 · 누르면 펼침</em></summary>' +
          '<div class="ds-hunt__grid ds-hunt__grid--dsdmg ds-hunt__grid--more">' + moreStyles.map(function (st) { return styleCell(st); }).join('') + '</div></details>'
        : ''),
      '<p class="ds-hunt__ghead">방어</p>',
      '<div class="ds-hunt__grid">',
      f('방어력', 'myDef', specNumVal(h.myDef, 0), '39,779', { int: true, step: 1 }),
      f('피해 감소', 'dmgReducePct', specNumVal(h.dmgReducePct, 2), '0.86', { unit: '%', step: 0.01, max: 100 }),
      f('일반 요귀 피해 감소', 'normalDmgReducePct', specNumVal(h.normalDmgReducePct, 2), '0', { unit: '%', step: 0.01, max: 100 }),
      f('기본 공격 회피', 'dodge', (h.dodge === null || h.dodge === undefined || h.dodge === '' ? '' : specNumVal(h.dodge, 0)), '3,225', { int: true, step: 1, max: 1000000 }),
      '</div>',
      '<p class="ds-hunt__ghead">유틸 · 생존</p>',
      '<div class="ds-hunt__grid">',
      f('체력', 'maxHp', specNumVal(h.maxHp, 0), '205,432', { int: true, step: 1, max: 100000000 }),
      f('체력 자연 회복', 'hpRegen', specNumVal(h.hpRegen, 0), '6,350', { int: true, step: 1 }),
      f('이동 속도 증가', 'moveSpeedPct', specNumVal(h.moveSpeedPct, 2), '8.57', { unit: '%', step: 0.01, max: 500 }),
      f('헌신 회복 발동', 'healAtPct', num(h.healAtPct, 0), '70', { unit: '% 이하', int: true, step: 1, max: 100 }),
      '</div>',
      '<p class="ds-hunt__calc ds-hunt__auto" id="ds-hunt-auto">' + huntAutoLineHtml(h) + '</p>',
      '<details class="ds-hunt__fold">',
      '  <summary>계산식 · 치명타 확률 · 속성·계열 보너스 자세히</summary>',
      '  <div class="ds-hunt__foldbody">',
      '    <p class="ds-hunt__calc ds-hunt__autoform" id="ds-hunt-autoform">' + huntAutoFormulaHtml(h) + '</p>',
      '    <p class="ds-hunt__calc ds-hunt__crit" id="ds-hunt-crit">' + huntCritLineHtml(h) + '</p>',
      '    <p class="ds-hunt__calc ds-hunt__dodge" id="ds-hunt-dodge">' + huntDodgeLineHtml(h) + '</p>',
      '    <p class="ds-hunt__calc" id="ds-hunt-normal">' + huntNormalNoteHtml(h, groundMode) + '</p>',
      '    <p class="ds-hunt__calc" id="ds-hunt-dosulnote"><b>도술 피해 증가</b> — 전체 +%와 계열 +%를 <b>더해서</b> 그 계열 도술(일반 · 연계기 · 궁극기) 계수에만 곱하고, <b>평타에는 붙지 않습니다</b>. ③ 도술 장착 8칸에 넣은 계열은 숫자 배지로 표시합니다. ' +
      '<b>속성 피해 증가</b>는 그 속성 몹에게만 붙고, 이면 단계 몹 속성이 섞여 있으면 몹 비율만큼 기대값으로 반영합니다.</p>',
      '    <p class="ds-hunt__calc ds-hunt__healcalc" id="ds-hunt-heal">' + huntHealLineHtml() + '</p>',
      '    <p class="ds-hunt__calc" id="ds-hunt-taken">' + huntTakenReduceLineHtml() + '</p>',
      '    <p class="ds-hunt__qnote"><b>치명타 확률</b>은 클라 확정 비율식 <b>min(0.8 × (치명타 적중 − 요귀 저항) ÷ (치명타 적중 + 요귀 저항), 80%)</b> — 51단계 적중 3,504 · 저항 1,367 → ' + (C.huntCritPct ? critPct(C.huntCritPct(3504, 1367)) : '35.1') + '%. ' +
      '<b>기본 공격 회피</b>는 <b>1 − 1.8×요귀 공격 정확도÷(요귀 공격 정확도 + 내 회피)</b>로 빗나감 확률을 계산해 버티기에 반영합니다. ' +
      '<b>헌신 회복</b>은 <b>내 공격력 × 강화 단계별 %</b>, <b>체력 자연 회복</b>은 게임처럼 <b>5초마다</b> 그만큼 회복합니다.</p>',
      '  </div>',
      '</details>',
      '<details class="ds-hunt__fold ds-hunt__fold--potion">',
      '  <summary>💊 물약 비교 설정 <em>자사 판정과 별개</em></summary>',
      potionSectionHtml(),
      '</details>'
    ].join('\n');
  }

  /* ---------------------------------------------------------
     실시간 고정 요약 바 (v55)
     화면 위에 붙어 모드별 핵심 숫자를 바로 보여 줍니다.
       자사계산기 — 분당 처치 + 버티기 상태(여유=녹색 · 주의=노랑 · 위험=빨강)
       단일(레이드) — 전투 시간 총 피해 + 초당 피해(DPS)
     입력칸을 고치면 recompute → renderResult/renderHuntOut 이 다시 그리면서
     이 바도 같이 갱신됩니다.
     --------------------------------------------------------- */
  var SURV_LV = {
    safe: { key: 'safe', t: '여유', mark: '🟢', cls: 'is-safe' },
    warn: { key: 'warn', t: '주의', mark: '🟡', cls: 'is-warn' },
    danger: { key: 'danger', t: '위험', mark: '🔴', cls: 'is-danger' }
  };
  var lastRaid = null;   /* renderResult 가 계산한 최근 결과 — 고정 바가 또 계산하지 않도록 */
  var lastHunt = null;   /* renderHuntOut 이 계산한 최근 결과 */
  /* v811 — 2D 시뮬레이터 헤드리스 요약 (분당 처치·버티기 판정을 2D 스킵 결과와 똑같이) */
  var hunt2dSum = null;
  var h2Prog = { active: false, phase: '기본', pct: 0 };
  /* v883 — 2D 시뮬레이션 단일 소스: 버티기 판정(기울기 + 물약 1~4단) + 시간별 체력 그래프 시리즈까지 한 번에.
     1시간·8시간은 조각내어 배경 계산하고 진행률을 보여 줍니다 (돌아올 때까지 null → 화면은 「계산 중」). */
  function huntSummaryNow() {
    try {
      if (global.YM_HUNT2D && global.YM_HUNT2D.summaryFor && S && S.mode === 'hunt') {
        var got = global.YM_HUNT2D.summaryFor(S, {
          onProgress: function (p) {
            h2Prog.active = true; h2Prog.phase = p.phase || '기본'; h2Prog.pct = p.pct || 0;
            var e1 = document.getElementById('ds-hunt-2dprog');
            if (e1) { e1.innerHTML = '⏳ <b>2D 시뮬레이션 계산 중…</b> ' + Math.round(h2Prog.pct) + '% <em>(' + esc(h2Prog.phase) + ')</em>'; }
            var e2 = document.getElementById('ds-sticky-state');
            if (e2 && !hunt2dSum) { e2.innerHTML = '<b>⏳ 계산 중</b><em>' + Math.round(h2Prog.pct) + '%</em>'; }
          }
        });
        if (got) { h2Prog.active = false; }
        else if (S && S.mode === 'hunt') { h2Prog.active = true; }
        return got || null;
      }
    } catch (e) { hunt2dSum = null; }
    return null;
  }
  function huntStatusSum(sum) {
    if (!sum || !sum.verdict) { return null; }
    var v = sum.verdict;
    var k = v.key;
    if (k === 'off') { return null; }
    var lv = SURV_LV[k] || SURV_LV.safe;
    return { key: k, lv: lv, detail: v.detail, sum: sum, verdict: v };
  }

  /* 버티기 상태 — 색과 함께 보여 줄 말까지 정리 (1D 대체 경로 · 2D 요약이 없을 때만) */
  function huntStatus(r) {
    var sv = r && r.survival;
    if (!sv) { return null; }
    var k = sv.status || sv.level || 'safe';
    var lv = SURV_LV[k] || SURV_LV.safe;
    var detail = '';
    if (k === 'danger') { detail = fmtDeath(sv.diedAt); }
    else if (k === 'warn') { detail = '최저 체력 ' + num(sv.hpMinPct, 0) + '%'; }
    else { detail = durText(r.duration) + ' 생존'; }
    return { key: k, lv: lv, detail: detail, sv: sv };
  }

  function stickyJump(to) {
    if (!el.root) { return; }
    if (hunt2dOpen) { setHunt2dOpen(false); }
    var sel = to === 'surv'
      ? ((S && S.mode === 'hunt') ? '.ds-hunt__surv' : '#ds-result-sec')
      : ((S && S.mode === 'hunt') ? '#ds-hunt-out' : '#ds-result-sec');
    var t = document.querySelector(sel);
    if (!t) { return; }
    var off = el.sticky ? el.sticky.offsetHeight + 10 : 0;
    var top = t.getBoundingClientRect().top - el.root.getBoundingClientRect().top + el.root.scrollTop - off;
    if (typeof el.root.scrollTo === 'function') { el.root.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); }
    else { el.root.scrollTop = Math.max(0, top); }
  }

  function renderSticky() {
    if (!el.sticky || !el.stickyIn) { return; }
    var hunt = !!(S && S.mode === 'hunt');
    var cls = 'ds-sticky';
    var html;
    if (hunt) {
      var r = lastHunt;
      var sum = hunt2dSum;
      var pending2d = !sum && h2Prog.active;
      var stt = pending2d ? null : (sum ? huntStatusSum(sum) : (r ? huntStatus(r) : null));
      cls += ' ds-sticky--hunt' + (stt ? ' ' + stt.lv.cls : '');
      html = [
        '<div class="ds-sticky__main">',
        '  <span class="ds-sticky__cap">분당 처치</span>',
        '  <span class="ds-sticky__val" id="ds-sticky-permin">' + (sum ? num(sum.kpm, 1) : (r ? num(r.killsPerMin, 1) : '–')) + '<em>마리/분</em></span>',
        '</div>',
        /* v62 — 가운데 빈 공간: 실제 사냥과의 차이 안내 (자사 모드에서만)
           v65 — 「이보다」 → 「약 10%」로 구체적으로 */
        '<span class="ds-sticky__note" id="ds-sticky-note">',
        '  <b>전부 명중 · 딸피 우선 기준</b>',
        '  <i>실제 사냥은 약 10% 낮아요</i>',
        '</span>',
        (stt
          ? '<span class="ds-sticky__state ' + stt.lv.cls + '" id="ds-sticky-state" data-sticky-jump="surv">' +
            '<i aria-hidden="true">' + stt.lv.mark + '</i><b>' + stt.lv.t + '</b><em>' + esc(stt.detail) + '</em></span>'
          : (pending2d
            ? '<span class="ds-sticky__state ds-sticky__state--calc" id="ds-sticky-state" data-sticky-jump="surv">' +
              '<b>⏳ 계산 중</b><em>' + Math.round(h2Prog.pct || 0) + '%</em></span>'
            : '<span class="ds-sticky__state is-none" id="ds-sticky-state" data-sticky-jump="surv">' +
              '<b>버티기</b><em>체력 입력 전</em></span>')),
        /* v807 — 상단 고정 바에서 2D 자사 시뮬레이션을 접고 펼칩니다 */
        '<button type="button" class="ds-sticky__2d' + (hunt2dOpen ? ' is-on' : '') + '" id="ds-sticky-2d" data-ds-2d-toggle="1" aria-controls="ds-hunt2d-sec" aria-expanded="' + (hunt2dOpen ? 'true' : 'false') + '">' +
          '<b>🏹 2D</b><em>' + (hunt2dOpen ? '접기 ▴' : '펼치기 ▾') + '</em></button>',
        '<span class="ds-sticky__go" aria-hidden="true">▾</span>'
      ].join('\n');
    } else {
      var q = lastRaid;
      var ok = !!(q && q.ok);
      var dtxt = QUICK_LABEL[S.duration] || (num(S.duration, 0) + '초');
      cls += ' ds-sticky--raid';
      html = [
        '<div class="ds-sticky__main">',
        '  <span class="ds-sticky__cap">' + esc(dtxt) + ' 총 피해</span>',
        '  <span class="ds-sticky__val" id="ds-sticky-total">' + (ok ? group(Math.round(q.totalCoeff)) : '–') + '<em>%</em></span>',
        '</div>',
        '<span class="ds-sticky__alt" id="ds-sticky-dps"><small>DPS</small><b>' + (ok ? num(q.dps, 1) : '–') + '</b><em>%/초</em></span>',
        '<span class="ds-sticky__go" aria-hidden="true">▾</span>'
      ].join('\n');
    }
    el.sticky.className = cls;
    el.sticky.setAttribute('data-sticky-mode', hunt ? 'hunt' : 'raid');
    el.stickyIn.innerHTML = html;
  }

  /* v73 — 시간별 체력 그래프: 구간(5초)마다 최저~최고 체력 띠 + 최저 체력 선.
     평균을 내지 않아 피격 직후의 순간 저점이 그대로 보입니다. */
  function hpChartHtml(sv, r, opts) {
    var se = sv && sv.series;
    if (!se || !se.n || !(sv.maxHp > 0)) { return ''; }
    var o = opts || {};
    var srcLbl = o.sourceLabel || '';
    var scenLbl = o.scenarioLabel || '';
    var W = 320, H = 132, L = 26, R = 14, T = 8, B = 20;
    var pw = W - L - R, ph = H - T - B;
    var fullDur = Number(r.duration) || (se.n * se.sec);
    /* 사망하면 가로축을 사망 시각까지만 늘려 모양이 보이게 합니다 */
    var dur = sv.diedAt != null ? Math.min(fullDur, Math.max(30, Math.ceil((sv.diedAt * 1.12) / se.sec) * se.sec)) : fullDur;
    var bw = pw * (se.sec / dur);
    function X(t) { return L + (t / dur) * pw; }
    function Y(p) { return T + (1 - Math.max(0, Math.min(100, p)) / 100) * ph; }
    var g = [];
    var gy = [0, 25, 50, 75, 100];
    gy.forEach(function (p) {
      g.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(p).toFixed(1) + '" y2="' + Y(p).toFixed(1) + '" stroke="rgba(30,36,54,.10)" stroke-width="0.6"/>');
      g.push('<text x="' + (L - 3) + '" y="' + (Y(p) + 2.5).toFixed(1) + '" text-anchor="end" font-size="7" fill="rgba(30,36,54,.55)">' + p + '%</text>');
    });
    /* 몇 분마다 눈금 — v883: 1시간·8시간처럼 길면 눈금 간격도 키워 라벨이 겹치지 않게 */
    var stepMin = dur <= 300 ? 1 : (dur <= 600 ? 2 : (dur <= 1200 ? 5 : (dur <= 3600 ? 10 : (dur <= 14400 ? 30 : 60))));
    if (dur < 60) { stepMin = 1; }
    for (var tm = 0; tm <= dur / 60 + 1e-9; tm += stepMin) {
      g.push('<text x="' + X(tm * 60).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="7" fill="rgba(30,36,54,.55)">' + tm + '분</text>');
    }
    /* 회복 기준선 · 주의 기준선 */
    if (sv.healAtPct > 0 && sv.healAtPct < 100) {
      g.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(sv.healAtPct).toFixed(1) + '" y2="' + Y(sv.healAtPct).toFixed(1) + '" stroke="#7dd3fc" stroke-width="0.7" stroke-dasharray="3 2"/>');
    }
    g.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(35).toFixed(1) + '" y2="' + Y(35).toFixed(1) + '" stroke="#fbbf24" stroke-width="0.7" stroke-dasharray="3 2"/>');
    var bars = [];
    var pts = [];
    var minV = 101, minAt = 0;
    for (var i = 0; i < se.n && i * se.sec < dur; i++) {
      var hi = se.max[i], lo = se.min[i];
      var y1 = Y(hi), y2 = Y(lo);
      bars.push('<rect x="' + (L + i * bw).toFixed(2) + '" y="' + y1.toFixed(1) + '" width="' + Math.max(0.4, bw).toFixed(2) + '" height="' + Math.max(0.8, y2 - y1).toFixed(1) + '" fill="rgba(242,162,185,.30)"/>');
      pts.push((L + i * bw + bw / 2).toFixed(1) + ',' + y2.toFixed(1));
      if (lo < minV) { minV = lo; minAt = i; }
    }
    var line = '<polyline points="' + pts.join(' ') + '" fill="none" stroke="#f472b6" stroke-width="1" stroke-linejoin="round"/>';
    var dead = '';
    if (sv.diedAt != null) {
      var dxd = X(sv.diedAt), rightSide = dxd > L + pw * 0.55;
      dead = '<line x1="' + dxd.toFixed(1) + '" x2="' + dxd.toFixed(1) + '" y1="' + T + '" y2="' + (T + ph) + '" stroke="#ef4444" stroke-width="1.2"/>' +
        '<text x="' + (rightSide ? Math.min(W - R, dxd - 3) : Math.max(L + 2, dxd + 3)).toFixed(1) + '" y="' + (T + 9) + '" text-anchor="' + (rightSide ? 'end' : 'start') + '" font-size="8" fill="#b42318">' + fmtDeath(sv.diedAt) + '</text>';
    }
    var svg = '<svg class="ds-hunt__hpsvg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="시간별 체력 그래프">' +
      g.join('') + bars.join('') + line + dead + '</svg>';
    var tr = se.trend;
    var notes = [];
    notes.push('<b>관찰</b> 최저 체력 <b>' + num(minV, 1) + '%</b>(약 ' + num(minAt * se.sec / 60, 1) + '분 지점) · 끝 체력 <b>' + num(se.end[se.end.length - 1], 0) + '%</b>.');
    if (tr) {
      var word = tr.kind === 'down' ? '서서히 내려가는 모양 — 🔴 위험' : (tr.kind === 'up' ? '올라가는 모양 — 기울기 기준 통과' : '거의 평평한 모양 — 🟡 주의');
      notes.push('뒤쪽 절반(' + tr.fromMin + '~' + tr.toMin + '분)의 1분 최저 체력은 분당 <b>' + (tr.slopePerMin > 0 ? '+' : '') + num(tr.slopePerMin, 2) + '%p</b> 기울기 → <b>' + word + '</b>(기준: +0.5%p/분 이상 상승만 🟢 여유 · ±0.5%p/분 이내 수평은 주의 · 하강은 위험).');
      if (tr.kind === 'down' && tr.projMin) { notes.push('이 기울기가 그대로 이어진다는 가정의 단순 계산으로는 약 ' + tr.projMin + '분 뒤 0%예요(참고용).'); }
    } else if (sv.diedAt == null) {
      notes.push('추세(기울기)는 6분 이상 판정에서 표시합니다.');
    }
    notes.push(sv.diedAt != null
      ? '<b>주의</b> 몹 반격 박자는 우리가 정한 가정이라 실제 게임과 다를 수 있어요.'
      : '<b>주의</b> 이 계산 구간(' + durText(fullDur) + ') 안의 모양이에요. 평평해 보여도 무한 생존의 증명은 아니고, 실제 게임에선 몹 반격 박자·회복 타이밍이 다를 수 있어요.');
    var capEm = (srcLbl ? srcLbl + ' · ' : '') + (scenLbl ? scenLbl + ' · ' : '') + '띠 = ' + se.sec + '초 구간의 최저~최고 · 분홍 선 = 구간 최저 · 파란 점선 = 회복 시작선 · 노란 점선 = 35%' + (sv.diedAt != null ? ' · 빨간 선 = 사망 시각(가로축은 그 직후까지)' : '');
    return '<div class="ds-hunt__hpchart">' +
      '<p class="ds-hunt__hpcap">시간별 체력 <em>' + esc(capEm) + '</em></p>' +
      svg + '<p class="ds-hunt__survnote">' + notes.join(' ') + '</p></div>';
  }

  /* ---------------------------------------------------------
     v74 — 💊 물약 비교 (자사 판정·위 계산에는 넣지 않고, 같은 조건으로 한 번 더 돌려 체력 그래프만 비교)
     v839 — 클라 자료 고정값(1~4단)만 씁니다. 회복량·쿨타임·가격 직접 입력 칸을 빼고,
            사용자는 「1단~4단」과 「자동 복용 체력 % 이하」만 고릅니다.
       · 클라 아이템 표 90001010~90001040: 1단 4,100 HP/100 엽전 · 2단 10,300/1,200 · 3단 20,500/3,400 · 4단 40,300/10,000
       · 네 단계 모두 쿨타임 20초 고정 · 자동 물약: 체력이 그 % 이하가 되면 마시고 20초 뒤 다시 마심
     --------------------------------------------------------- */
  var POTION_TIERS = [
    { t: 1, name: '1단 체력 회복 물약', id: 90001010, hp: 4100, cd: 20, cost: 100 },
    { t: 2, name: '2단 체력 회복 물약', id: 90001020, hp: 10300, cd: 20, cost: 1200 },
    { t: 3, name: '3단 체력 회복 물약', id: 90001030, hp: 20500, cd: 20, cost: 3400 },
    { t: 4, name: '4단 체력 회복 물약', id: 90001040, hp: 40300, cd: 20, cost: 10000 }
  ];
  function potionTierOf(p) {
    var t = Math.floor(Number(p && p.tier) || 0);
    for (var i = 0; i < POTION_TIERS.length; i++) { if (POTION_TIERS[i].t === t) { return POTION_TIERS[i]; } }
    return null;
  }
  function potionState() {
    if (!S.hunt) { return { tier: 0, belowPct: null }; }
    var p = S.hunt.potion;
    if (!p || typeof p !== 'object') { p = { tier: 0, belowPct: null }; S.hunt.potion = p; }
    /* 옛 저장분(tier 없이 amt·unit·cost 만 저장)은 tier 0(미선택 안내)으로 정리 — 오류 없이 무시합니다 */
    var def = potionTierOf(p);
    p.tier = def ? def.t : 0;
    p.amt = def ? def.hp : null;
    p.unit = 'hp';
    p.cost = def ? def.cost : null;
    return p;
  }

  function potionFixedHtml(p) {
    var def = potionTierOf(p);
    if (!def) {
      return '<div class="ds-pot-fixed is-empty" id="ds-pot-fixed">' +
        '<p class="ds-pot-fixed__hint">1~4단 중 마실 물약을 고르면 클라 자료 고정값이 적용돼요 — ' +
        POTION_TIERS.map(function (x) { return x.t + '단 ' + group(x.hp); }).join(' · ') + ' HP (모두 쿨 20초 · 100 / 1,200 / 3,400 / 10,000 엽전)</p>' +
        '</div>';
    }
    return '<div class="ds-pot-fixed" id="ds-pot-fixed">' +
      '<p class="ds-pot-fixed__name">' + esc(def.name) + ' <em>클라 자료 고정값 · 직접 입력하지 않아요</em></p>' +
      '<div class="ds-pot-fixed__grid">' +
      '<div class="ds-pot-fixed__cell"><span>회복량</span><b>' + group(def.hp) + '</b><em>HP</em></div>' +
      '<div class="ds-pot-fixed__cell"><span>쿨타임</span><b>' + def.cd + '</b><em>초</em></div>' +
      '<div class="ds-pot-fixed__cell"><span>1개 가격</span><b>' + group(def.cost) + '</b><em>엽전</em></div>' +
      '</div></div>';
  }

  function potionSectionHtml() {
    var p = potionState();
    return '<div class="ds-hunt__potion" id="ds-potion">' +
      '<p class="ds-hunt__pothead">💊 물약 비교 <em>자사 판정·위 계산에는 들어가지 않아요 · 클라 자료 고정값</em></p>' +
      '<div class="ds-hunt__f"><span>물약 단계 <em>클라 자료 1~4단</em></span><div class="ds-segs ds-pot-tiers">' +
      POTION_TIERS.map(function (x) { return '<button type="button" class="ds-seg' + (p.tier === x.t ? ' is-on' : '') + '" data-potion-tier="' + x.t + '" aria-pressed="' + (p.tier === x.t ? 'true' : 'false') + '">' + x.t + '단</button>'; }).join('') + '</div></div>' +
      potionFixedHtml(p) +
      '<div class="ds-hunt__grid ds-hunt__grid--hp ds-pot-below">' +
      '<label class="ds-hunt__f"><span>자동 복용 <em>체력 % 이하</em></span>' +
      '<input type="number" min="1" max="99" step="1" inputmode="numeric" data-potion="belowPct" placeholder="예: 50" value="' + (p.belowPct > 0 ? esc(String(p.belowPct)) : '') + '"></label>' +
      '</div>' +
      '<div id="ds-potion-res"></div>' +
      '</div>';
  }

  var potCache = { hk: '', m: {} };
  var potionTimer = null;
  function potionRun(pOverride) {
    var p = potionState();
    var def = potionTierOf(p);
    var amt = def ? def.hp : 0;
    var below = p.belowPct;
    if (pOverride && pOverride.hp) { amt = Number(pOverride.hp) || 0; }
    if (pOverride && pOverride.belowPct != null) { below = pOverride.belowPct; }
    var cfg = huntConfig();
    if (cfg.counterMode !== 'discrete') { return { why: 'avg' }; }
    if (!(cfg.maxHp > 0) || !(cfg.mobDmg > 0)) { return { why: 'nohp' }; }
    if (!(amt > 0) || !(below >= 1 && below <= 99)) { return { why: 'empty' }; }
    var key = huntCache.key + '|' + amt + '|' + below;
    if (potCache.hk !== huntCache.key) { potCache = { hk: huntCache.key, m: {} }; }
    if (potCache.m[key]) { return potCache.m[key]; }
    cfg.potion = { on: true, amt: amt, unit: 'hp', mode: 'below', belowPct: below };
    var res = C.simulateHunt(cfg);
    var out = { ok: !!(res && res.ok && res.survival && res.survival.potion), res: res };
    potCache.m[key] = out;
    return out;
  }

  function potChartHtml(b, q, dur) {
    var sb = b.series, sq = q.series;
    var W = 320, H = 138, L = 26, R = 14, T = 8, B = 20;
    var pw = W - L - R, ph = H - T - B;
    var axis = dur;
    if (b.diedAt != null && q.diedAt != null) {
      axis = Math.min(dur, Math.max(30, Math.ceil((Math.max(b.diedAt, q.diedAt) * 1.12) / sb.sec) * sb.sec));
    }
    function X(t) { return L + (t / axis) * pw; }
    function Y(v) { return T + (1 - Math.max(0, Math.min(100, v)) / 100) * ph; }
    var bw = pw * (sb.sec / axis);
    var g = [];
    [0, 25, 50, 75, 100].forEach(function (v) {
      g.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="rgba(30,36,54,.10)" stroke-width="0.6"/>');
      g.push('<text x="' + (L - 3) + '" y="' + (Y(v) + 2.5).toFixed(1) + '" text-anchor="end" font-size="7" fill="rgba(30,36,54,.55)">' + v + '%</text>');
    });
    var stepMin = axis <= 300 ? 1 : (axis <= 600 ? 2 : (axis <= 1200 ? 5 : (axis <= 3600 ? 10 : (axis <= 14400 ? 30 : 60))));
    for (var tm = 0; tm <= axis / 60 + 1e-9; tm += stepMin) {
      g.push('<text x="' + X(tm * 60).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="7" fill="rgba(30,36,54,.55)">' + tm + '분</text>');
    }
    g.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(Number(q.potion.belowPct)).toFixed(1) + '" y2="' + Y(Number(q.potion.belowPct)).toFixed(1) + '" stroke="#4ade80" stroke-width="0.7" stroke-dasharray="3 2"/>');
    function bars(se, fill) {
      var out = [];
      for (var i = 0; i < se.n && i * se.sec < axis; i++) {
        var y1 = Y(se.max[i]), y2 = Y(se.min[i]);
        out.push('<rect x="' + (L + i * bw).toFixed(2) + '" y="' + y1.toFixed(1) + '" width="' + Math.max(0.4, bw).toFixed(2) + '" height="' + Math.max(0.8, y2 - y1).toFixed(1) + '" fill="' + fill + '"/>');
      }
      return out.join('');
    }
    function lineOf(se, color) {
      var pts = [];
      for (var i = 0; i < se.n && i * se.sec < axis; i++) { pts.push((L + i * bw + bw / 2).toFixed(1) + ',' + Y(se.min[i]).toFixed(1)); }
      return '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="1" stroke-linejoin="round"/>';
    }
    var marks = (q.potion.times || []).filter(function (t) { return t <= axis; }).map(function (t) {
      return '<path d="M' + X(t).toFixed(1) + ' ' + (T + ph) + ' l-2 3.6 l4 0 z" fill="#4ade80"/>';
    }).join('');
    var dead = '';
    if (b.diedAt != null && b.diedAt <= axis) {
      dead += '<line x1="' + X(b.diedAt).toFixed(1) + '" x2="' + X(b.diedAt).toFixed(1) + '" y1="' + T + '" y2="' + (T + ph) + '" stroke="#9ca3af" stroke-width="1" stroke-dasharray="2 2"/>';
    }
    if (q.diedAt != null && q.diedAt <= axis) {
      dead += '<line x1="' + X(q.diedAt).toFixed(1) + '" x2="' + X(q.diedAt).toFixed(1) + '" y1="' + T + '" y2="' + (T + ph) + '" stroke="#ef4444" stroke-width="1.2"/>';
    }
    return '<svg class="ds-hunt__hpsvg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="물약 없음과 물약 사용 체력 비교 그래프">' +
      g.join('') + bars(sb, 'rgba(156,163,175,.22)') + bars(sq, 'rgba(74,222,128,.26)') +
      lineOf(sb, '#9ca3af') + lineOf(sq, '#4ade80') + dead + marks + '</svg>';
  }

  function potionTrendWord(tr) {
    if (!tr) { return ''; }
    var word = tr.kind === 'down' ? '서서히 내려가는 모양' : (tr.kind === 'up' ? '올라가는 모양' : '거의 평평한 모양');
    return '뒤쪽 절반(' + tr.fromMin + '~' + tr.toMin + '분) 1분 최저 체력 기울기 분당 ' + (tr.slopePerMin > 0 ? '+' : '') + num(tr.slopePerMin, 2) + '%p → ' + word;
  }

  function potionTierTable(run) {
    var p = potionState();
    if (run.why === 'avg' || run.why === 'nohp') { return ''; }
    if (!(p.belowPct >= 1 && p.belowPct <= 99)) { return '<p class="ds-hunt__survnote">자동 복용 체력 %를 적으면 1~4단을 한 번에 비교해 줘요.</p>'; }
    var rows = POTION_TIERS.map(function (x) {
      var r = potionRun({ hp: x.hp, belowPct: p.belowPct });
      if (!r.ok) { return ''; }
      var q = r.res.survival, pt = q.potion, dur = Number(r.res.duration) || 1200, spent = pt.count * x.cost;
      var st = q.diedAt != null ? '<b class="ds-pot-bad">' + fmtDeath(q.diedAt) + '</b>' : durText(dur) + ' 생존';
      return '<tr' + (p.tier === x.t ? ' class="is-on"' : '') + '><td>' + x.t + '단<br><em>' + group(x.hp) + ' HP</em></td><td>' + st + '</td><td>' + pt.count + '회</td><td>' +
        group(spent) + (q.diedAt != null ? ' <em>(사망 전까지)</em>' : '') + '</td></tr>';
    }).join('');
    return '<p class="ds-hunt__hpcap">단계별 비교 <em>체력 ' + num(p.belowPct, 0) + '% 이하 자동 복용 · 쿨 20초 · 같은 조건</em></p>' +
      '<table class="ds-pot-tbl"><thead><tr><th>단계</th><th>결과</th><th>복용</th><th>엽전 지출</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p class="ds-hunt__survnote">엽전 지출은 실제 복용 횟수 × 1개 가격이에요. 사망한 단계는 그 시점까지의 지출이라 ' + durText(Number(run.res && run.res.duration) || 1200) + ' 비용과 직접 비교하면 안 돼요.</p>';
  }

  function renderPotionRes() {
    var box = document.getElementById('ds-potion-res');
    if (!box) { return; }
    var run = potionRun();
    var html = '';
    if (run.why === 'avg') {
      html = '<p class="ds-hunt__survnote">물약 비교는 <b>개별 반격</b> 계산에서만 돼요. 위 「반격 박자」를 개별 반격으로 바꿔 주세요.</p>';
    } else if (run.why === 'nohp') {
      html = '<p class="ds-hunt__survnote">내 최대 체력과 몹 1마리 피격 데미지를 먼저 적어 주세요.</p>';
    } else if (run.why === 'empty') {
      var defE = potionTierOf(potionState());
      html = '<p class="ds-hunt__survnote">' + (defE ? '' : '<b>물약 단계</b>를 고르고, ') + '<b>자동 복용 체력 %</b>를 적으면 그래프로 비교해 보여줘요. 물약은 체력이 그 % 이하일 때 마시고, 한 번 마시면 <b>20초 뒤</b>에 다시 마실 수 있게 계산해요(쿨 20초). ' + (defE ? '' : '단계를 고르면 클라 자료 고정값(회복량 · 가격)이 바로 적용됩니다. ') + '아직 입력이 없어서 임의 값으로 그리지 않았어요.</p>';
    } else if (!run.ok) {
      html = '<p class="ds-hunt__survnote">물약 비교를 계산하지 못했어요.</p>';
    } else {
      var base = huntCompute().res;
      var b = base.survival, q = run.res.survival, pt = q.potion;
      var dur = Number(run.res.duration) || 1200;
      var potDef = potionTierOf(potionState());
      var lines = [];
      lines.push('<b>물약 없이</b>: ' + (b.diedAt != null ? '<b>' + fmtDeath(b.diedAt) + '</b>' : durText(dur) + ' 생존 · 최저 ' + num(b.hpMinPct, 1) + '%') + '.');
      lines.push('<b>' + esc(potDef ? potDef.name : '물약') + '</b>(한 번에 ' + group(pt.amt) + ' HP' +
        ' · 체력 ' + num(pt.belowPct, 0) + '% 이하 · 쿨 ' + (potDef ? potDef.cd : 20) + '초): ' +
        (q.diedAt != null ? '<b>' + fmtDeath(q.diedAt) + '</b>' : durText(dur) + ' 생존 · 최저 ' + num(q.hpMinPct, 1) + '%') + '.');
      lines.push('마신 횟수 <b>' + pt.count + '회</b> · 실제로 찬 양 <b>' + group(pt.healed) + ' HP</b>' +
        (pt.waste > 0 ? ' · 꽉 차서 못 찬 양 ' + group(pt.waste) + ' HP' : '') +
        (pt.count > 0 && q.diedAt == null ? ' · 평균 ' + num(dur / pt.count, 0) + '초에 한 번' : '') + '.');
      if (pt.count >= 0 && potDef) {
        var pc = potDef.cost, spent = pt.count * pc;
        lines.push('<b>엽전</b> 복용 ' + pt.count + '회 × ' + group(pc) + ' = <b>' + group(spent) + ' 엽전</b> ' +
          (q.diedAt != null ? '(<b>' + fmtDur(q.diedAt) + ' 사망 전까지</b>의 지출이에요. ' + durText(dur) + ' 비용이 아니에요)' : '(' + durText(dur) + ' 동안 쓴 양' + (spent > 0 ? ', 분당 약 ' + group(Math.round(spent / (dur / 60))) + ' 엽전' : '') + ')') + '.');
      }
      if (q.series && q.series.trend) { lines.push('물약 사용 시 ' + potionTrendWord(q.series.trend) + '.'); }
      if (pt.count > 0 && q.diedAt == null && pt.count >= Math.floor(dur / 20) - 1) { lines.push('쿨 20초마다 거의 계속 마시고 있어서, 이 정도 회복량으로는 물약이 항상 필요한 상태예요.'); }
      lines.push('<b>주의</b> 헌신 회복·자연 회복은 그대로 같이 계산했고, 물약은 먹자마자 바로 차는 것으로 가정했어요(사용 지연·인벤토리 수량·공격 중 사용 제한은 없음). 몹 반격 박자도 우리가 정한 가정이라 실제 게임과 다를 수 있어요.');
      html = '<p class="ds-hunt__hpcap">물약 비교 체력 그래프 <em>회색 = 물약 없이 · 초록 = 물약 사용(띠=' + ((q.series && q.series.sec) || 5) + '초 구간 최저~최고, 선=구간 최저) · 초록 점선 = 복용 체력 · 초록 ▲ = 마신 시점</em></p>' +
        potChartHtml(b, q, dur) + '<p class="ds-hunt__survnote">' + lines.join(' ') + '</p>';
    }
    html += potionTierTable(run);
    box.innerHTML = html;
  }

  function huntCompute() {
    var cfg = huntConfig();
    var key = [cfg.killHits, cfg.maxMobs, cfg.respawnSec, cfg.huntAutoCoeff, cfg.critPct, cfg.critDmgPct, cfg.normalMobDmgPct, cfg.duration,
      cfg.attrMult || 1,
      cfg.slots.join(','), cfg.castOrder.join(','), JSON.stringify(cfg.toggles), JSON.stringify(cfg.enhance),
      JSON.stringify(cfg.trans), JSON.stringify(cfg.tr6), JSON.stringify(cfg.override), cfg.allDosulDmgPct,
      JSON.stringify(cfg.styleDmgPct), cfg.cdReducePct, cfg.castMode, cfg.chargeFull, cfg.autoInterval,
      cfg.gap, cfg.chain ? JSON.stringify(cfg.chain) : '', JSON.stringify(cfg.debuffOn),
      cfg.maxHp, cfg.mobDmg, cfg.mobAtkInterval, cfg.healAtPct, cfg.myAtk, cfg.myAutoDmg, cfg.hpRegen, cfg.aggroMode, cfg.counterMode, cfg.takenReducePct,
      (cfg.groundInfo ? cfg.groundInfo.id : '')].join('|');
    if (huntCache.key === key && huntCache.res) { return huntCache; }
    var res = C.simulateHunt(cfg);
    var cmp = null;
    try { cmp = C.huntCompare(cfg); } catch (e) { cmp = null; }
    huntCache = { key: key, res: res, cmp: cmp };
    return huntCache;
  }

  /* v883 — 버티기 카드 전체를 2D 시뮬레이션 요약 하나로 그립니다 (그래프·기울기·최저 체력·판정이 같은 소스).
     🟢 여유 = 물약 없이도 기울기 상승(+) · 🟡 주의 = 1~2단 물약까지로 버팀(또는 수평) · 🔴 위험 = 3단 이상 필요 또는 물약으로도 못 버팀/사망 */
  function surv2dBlock(sum) {
    var v = sum.verdict || {};
    var sm = sum.summary || sum;
    var lv = SURV_LV[v.key] || SURV_LV.safe;
    if (v.key === 'off') {
      return '<div class="ds-hunt__surv">' +
        '<p class="ds-hunt__survhead">버티기 <b class="ds-hunt__lv">⚪ 생존 계산 안 함</b></p>' +
        '<p class="ds-hunt__survnote">내 최대 체력을 적으면 버티기 판정과 시간별 체력 그래프를 보여 줘요.</p></div>';
    }
    var pb = Number(v.belowPct) || 50;
    var scen = (sum.scenario && sum.scenario !== 'base' && v.tier) ? (v.tier + '단 물약 포함') : '물약 없음 기준';
    var tr = sum.trend || null;
    var base = sum.baseSummary || null;
    var dur = Number(sum.duration) || 0;
    var lowPct = sm.lowestHpPct != null ? sm.lowestHpPct : 100;
    var chart = hpChartHtml({ series: sum.series, maxHp: sum.maxHp, diedAt: sm.deathSec, healAtPct: sm.healAtPct }, { duration: dur }, { sourceLabel: '2D 시뮬레이션', scenarioLabel: scen });
    var life = sm.deathSec != null ? sm.deathSec : dur;
    var dps = life > 0 ? (Number(sm.dmgTaken) || 0) / life : 0;
    function slopeTxt(t) { return (t.slopePerMin > 0 ? '+' : '') + num(t.slopePerMin, 2) + '%p/분'; }
    var baseTxt = '';
    if (base) {
      if (base.deathSec != null) { baseTxt = '물약 없이 ' + fmtDeath(base.deathSec); }
      else if (base.trend && base.trend.kind === 'down') { baseTxt = '물약 없이 기울기 ' + slopeTxt(base.trend) + ' 하강'; }
      else if (base.trend && base.trend.kind === 'flat') { baseTxt = '물약 없이 기울기 수평(' + slopeTxt(base.trend) + ')'; }
      else if (base.trend && base.trend.kind === 'up') { baseTxt = '물약 없이 기울기 ' + slopeTxt(base.trend) + ' 상승'; }
      else { baseTxt = '물약 없이 최저 ' + num(base.lowestHpPct, 1) + '%'; }
    }
    var lines = [];
    if (v.key === 'safe') {
      if (tr) { lines.push('물약 없이도 체력 기울기가 <b>' + slopeTxt(tr) + ' 상승(+)</b>하고 최저 체력이 <b>' + num(lowPct, 1) + '%</b>라 계속 켜 둬도 괜찮아요. <b>🟢 여유</b>'); }
      else { lines.push('6분 미만의 짧은 판정이라 기울기 대신 최저 체력 기준으로 봤어요 — <b>' + num(lowPct, 1) + '%</b>로 버팁니다. <b>🟢 여유</b>'); }
    } else if (v.key === 'warn') {
      if (v.tier) {
        lines.push((baseTxt ? baseTxt + '. ' : '') + '<b>' + v.tier + '단 물약</b>(자동 복용 ' + pb + '% 이하 · 쿨 20초)을 쓰면 <b>' + durText(dur) + ' 생존</b>' + (tr ? '하며 기울기도 ' + (tr.kind === 'up' ? '상승' : '수평') + '(' + slopeTxt(tr) + ')' : '') + ' — <b>🟡 주의 · ' + v.tier + '단 물약 사용 시 생존</b>.');
      } else if (tr && tr.kind === 'flat') {
        lines.push('물약 없이도 끝까지 살지만 체력 기울기가 <b>수평(' + slopeTxt(tr) + ')</b>이라 계속 켜 두면 뚫릴 수 있어요 — <b>🟡 주의</b>. 1~4단 물약으로도 뚜렷한 상승으로 바뀌지 않았어요.');
      } else {
        lines.push('기울기는 상승(+)이지만 최저 체력이 <b>' + num(lowPct, 1) + '%</b>로 35% 아래까지 내려갔어요 — <b>🟡 주의</b>.');
      }
    } else {
      if (v.tier && v.tier >= 3) {
        lines.push('1~2단 물약으로는 부족하고 <b>3단 이상 물약</b>을 써야 버팀니다 — 3·4단은 비용 부담이 커 <b>🔴 위험</b>. (' + baseTxt + ')');
      } else if (sm.deathSec != null) {
        lines.push('물약 없이 <b>' + fmtDeath(sm.deathSec) + '</b> — 1~4단 물약으로도 버티지 못해요. <b>🔴 위험</b>');
      } else if (tr && tr.kind === 'down') {
        var d35 = tr.lastLow > 35 ? Math.round((tr.lastLow - 35) / (-tr.slopePerMin)) : 0;
        lines.push('물약 없이 체력 기울기가 <b>' + slopeTxt(tr) + ' 하강</b>' + (d35 > 0 ? ' — 이 기울기면 약 <b>' + d35 + '분 뒤 35% 아래</b>' : ' — 이미 35% 아래') + '. 1~4단 물약으로도 기울기가 돌아서지 않았어요. <b>🔴 위험</b>');
      } else {
        lines.push('<b>🔴 위험</b> — ' + (baseTxt || '버티지 못합니다') + '.');
      }
    }
    var survBits = [];
    survBits.push('체력 <b>' + group(sum.maxHp) + '</b> · 최저 <b>' + num(lowPct, 1) + '%</b> (' + group(sm.hpMin || 0) + ')' + (sm.deathSec != null ? ' · 사망 <b>' + fmtDeath(sm.deathSec) + '</b>' : ''));
    survBits.push('받은 반격 <b>' + group(sm.mobHits || 0) + '회</b> · 총 <b>' + group(sm.dmgTaken || 0) + ' HP</b>' + (sm.mobDodges ? ' · 회피로 빗나감 <b>' + group(sm.mobDodges) + '회</b>' : ''));
    if (sm.healCasts || sm.healed) { survBits.push('헌신 회복 <b>' + sm.healCasts + '회</b> · <b>+' + group(sm.healed) + ' HP</b>'); }
    if (sm.regenTicks) { survBits.push('자연 회복 <b>' + sm.regenTicks + '회</b> · +' + group(sm.regenTotal) + ' HP'); }
    if (sm.potionCasts) { survBits.push('물약 <b>' + sm.potionCasts + '회</b> · +' + group(sm.potionHealed) + ' HP'); }
    var cards = '<div class="ds-cards ds-hunt__cards">' +
      '  <div class="ds-card"><span>받는 피해(초당)</span><strong>' + num(dps, 0) + '<small>HP/초</small></strong></div>' +
      '  <div class="ds-card"><span>1분 동안 받는 피해</span><strong>' + num(dps * 60, 0) + '<small>HP</small></strong></div>' +
      '  <div class="ds-card ds-hunt__key"><span>버티는 시간</span><strong>' + (sm.deathSec != null ? fmtDur(sm.deathSec) : durText(dur) + '+') + (sm.deathSec != null ? '<small>사망</small>' : '') + '</strong></div>' +
      '  <div class="ds-card"><span>헌신 회복</span><strong>' + (sm.healCasts || 0) + '<small>회</small></strong></div>' +
      (sm.regenTicks ? '  <div class="ds-card"><span>자연 회복 (5초마다)</span><strong>' + sm.regenTicks + '<small>회 · +' + group(sm.regenTotal) + ' HP</small></strong></div>' : '') +
      (sm.potionCasts ? '  <div class="ds-card"><span>물약</span><strong>' + sm.potionCasts + '<small>회 · +' + group(sm.potionHealed) + ' HP</small></strong></div>' : '') +
      '</div>';
    return '<div class="ds-hunt__surv' + (lv ? ' ' + lv.cls : '') + '">' +
      '<p class="ds-hunt__survhead">버티기 <em>2D 시뮬레이션 기준 · ' + (sm.aggroMode === 'aggro' ? '선공' : '비선공 · 때린 몹만') +
      ' · 몹 1방 ' + num(sm.mobDmg, 0) + ' · ' + num(sm.mobAtkInterval, 1) + '초마다' +
      (sm.dodgePct > 0 ? ' · 회피 빗나감 ' + critPct(sm.dodgePct) + '% 적용' : '') +
      (sm.takenReducePct > 0 ? ' · 받는 피해 -' + num(sm.takenReducePct, 0) + '% 적용' : '') + '</em>' +
      '<b class="ds-hunt__lv ' + lv.cls + '">' + lv.mark + ' ' + lv.t + '</b></p>' +
      chart + cards +
      '<p class="ds-hunt__survnote">' + lines.join(' ') + '</p>' +
      '<p class="ds-hunt__survnote">' + survBits.join(' · ') + '.</p>' +
      '<p class="ds-hunt__survnote ds-hunt__survnote--dim">버티기 기준 — 시간별 체력 그래프 <b>뒤쪽 절반의 1분 최저 체력 기울기</b>(±0.5%p/분 이내는 수평): ' +
      '<b>물약 없이도 기울기 상승(+) → 🟢 여유 · 1~2단 물약까지로 버팀 → 🟡 주의 · 3단 이상 물약이 필요하거나 물약으로도 못 버팀/사망 → 🔴 위험</b>. ' +
      '물약은 자동 복용 체력 ' + pb + '% 이하 · 쿨 20초 · 물약은 1~4단 모두 같은 조건으로 확인했어요. ' +
      '기울기는 그래프와 같은 2D 시뮬레이션 데이터에서 계산합니다.</p>' +
      '</div>';
  }

  function renderHuntOut() {
    if (!el.hunt) { return; }
    var out = $('#ds-hunt-out');
    if (!out) { return; }
    hunt2dSum = huntSummaryNow();
    var h = S.hunt || defaults().hunt;
    if (el.huntHint) { el.huntHint.textContent = huntHintText(h); }
    /* 회복량 안내 줄 — 장착·강화·공격력이 바뀌면 바로 갱신 (v54) */
    var healBox = document.getElementById('ds-hunt-heal');
    if (healBox) { healBox.innerHTML = huntHealLineHtml(); }
    var takenBox = document.getElementById('ds-hunt-taken');
    if (takenBox) { takenBox.innerHTML = huntTakenReduceLineHtml(); }
    var mobBox = document.getElementById('ds-hunt-mobdmg');
    if (mobBox) { mobBox.innerHTML = huntMobDmgLineHtml(h); }
    if (!C.simulateHunt) { out.innerHTML = '<p class="ds-hunt__empty">사냥 계산을 불러오지 못했어요.</p>'; lastHunt = null; renderSticky(); return; }
    var got = huntCompute();
    var r = got.res;
    if (!r || !r.ok) { out.innerHTML = '<p class="ds-hunt__empty">' + esc((r && r.message) || '계산하지 못했어요.') + '</p>'; lastHunt = null; renderSticky(); return; }
    lastHunt = r;

    var perMin = hunt2dSum ? hunt2dSum.kpm : r.killsPerMin;
    var k1 = hunt2dSum ? hunt2dSum.kills1m : (r.duration >= 60 ? r.kills1m : Math.round(perMin));
    var k3 = hunt2dSum ? hunt2dSum.kills3m : (r.duration >= 180 ? r.kills3m : Math.round(perMin * 3));
    /* v823 — 도술별 기여 표를 2D 헤드라인과 같은 2D 시뮬레이션 결과(skillStats)로 통일 */
    var rowSrc = r.rows, use2dRows = false;
    var shareSkill = Math.max(0, Math.min(100, r.skillShare)), shareAuto = r.autoShare;
    var maxRows = r.rows.length ? r.rows[0].damage : 1;
    if (hunt2dSum && hunt2dSum.skillStats) {
      var sk2 = hunt2dSum.skillStats, tot2 = 0, kk2;
      for (kk2 in sk2) { if (Object.prototype.hasOwnProperty.call(sk2, kk2)) { tot2 += (sk2[kk2].dmg || 0); } }
      if (tot2 > 0) {
        var metaBy = {};
        r.rows.forEach(function (x0) { metaBy[String(x0.id)] = x0; });
        var arr2 = [];
        for (kk2 in sk2) {
          if (!Object.prototype.hasOwnProperty.call(sk2, kk2)) { continue; }
          var s0 = sk2[kk2], mt0 = metaBy[kk2] || null;
          var isBasic = kk2 === 'basic', isDot = kk2 === 'dot';
          var nm0 = isBasic ? '기본 공격' : (isDot ? '지속 피해(도트)' : (s0.name || (mt0 && mt0.name) || kk2));
          var isUlt0 = (s0.isUlt != null) ? !!s0.isUlt : !!(mt0 && mt0.kind === 'ult');
          var slot0 = (s0.slot != null && s0.slot !== '') ? s0.slot : (mt0 ? mt0.slot : '');
          var styleNm0 = s0.styleName || (mt0 ? mt0.styleName : '') || (isBasic ? '기본 공격' : (isDot ? '도트' : ''));
          var col0 = s0.color || (mt0 ? mt0.color : '') || (isBasic ? '#b78a2f' : (isDot ? '#9c5a3c' : '#2f6b4f'));
          var id0 = isBasic ? 'basic' : (isDot ? 'dot' : (s0.id != null ? s0.id : (mt0 ? mt0.id : kk2)));
          arr2.push({ id: id0, iconId: (s0.iconId != null ? s0.iconId : id0), name: nm0, kind: isUlt0 ? 'ult' : 'attack', slot: slot0, styleName: styleNm0,
            tgt: (mt0 && mt0.tgt != null) ? mt0.tgt : '', falloff: !!(mt0 && mt0.falloff), focus: (mt0 && mt0.focus) || '',
            casts: s0.casts || 0, hits: s0.hits || 0, kills: s0.kills || 0, damage: s0.dmg || 0, chain: !!s0.chain,
            share: (s0.dmg || 0) / tot2 * 100, color: col0, isBasic: isBasic, isDot: isDot });
        }
        arr2.sort(function (a, b) { return b.damage - a.damage; });
        rowSrc = arr2; use2dRows = true;
        var autoD0 = sk2.basic ? sk2.basic.dmg : 0, dotD0 = sk2.dot ? sk2.dot.dmg : 0;
        shareSkill = Math.max(0, Math.min(100, (tot2 - autoD0 - dotD0) / tot2 * 100));
        shareAuto = Math.max(0, Math.min(100, autoD0 / tot2 * 100));
        maxRows = arr2.length ? arr2[0].damage : 1;
      }
    }
    var skillW = Math.max(0, Math.min(100, shareSkill));
    var autoW = 100 - skillW;

    var rowsHtml = rowSrc.map(function (x) {
      var isUlt = x.kind === 'ult';
      var meta = [];
      if (x.isBasic || x.isDot) { meta.push(x.isBasic ? '평타' : '도트'); }
      else {
        meta.push(isUlt ? 'R' : (x.slot ? x.slot + '번' : (x.chain ? '연계' : '')));
        if (x.styleName) { meta.push(esc(x.styleName)); }
        if (x.tgt !== '' && x.tgt != null) { meta.push('<em class="c-tgt">' + esc(x.tgt) + '명</em>'); }
        if (x.falloff) { meta.push('감소' + (String(x.id) === '1070050' ? '(6~9인 곡선은 추정)' : '')); }
        if (x.focus) { meta.push('집중'); }
      }
      return '<div class="ds-hunt__row' + (isUlt ? ' is-ult' : '') + '">' +
        '<span class="c-name">' + ((x.isBasic || x.isDot) ? '' : ico(x.iconId != null ? x.iconId : x.id, 'ds-ico--row', 18)) +
        '<b>' + esc(x.name) + '</b>' +
        '<small>' + meta.join(' · ') + '</small></span>' +
        '<span class="c-num">' + (x.casts ? x.casts + '회' : (x.hits ? x.hits + '타' : '–')) + '</span>' +
        '<span class="c-num c-kill">' + x.kills + '</span>' +
        '<span class="c-pct">' + num(x.share, 1) + '%</span>' +
        '<span class="c-bar"><i style="width:' + Math.max(2, (x.damage / maxRows) * 100).toFixed(1) + '%;background:' + x.color + '"></i></span>' +
        '</div>';
    }).join('');

    /* 버티기 — v883: 2D 시뮬레이션 요약(summaryFor) 하나로 판정·그래프·최저 체력을 통일.
       긴 판정(1시간·8시간)은 조각내어 계산 중 → 진행률 표시 → 끝나면 다시 그립니다. */
    var sv = r.survival;
    var stt = hunt2dSum ? huntStatusSum(hunt2dSum) : null;
    var lv = stt ? stt.lv : null;
    var survHtml = '';
    var pending2d = !hunt2dSum && h2Prog.active;
    var surv2dHtml = '';
    if (hunt2dSum && hunt2dSum.verdict && hunt2dSum.verdict.key !== 'off') {
      var vv = hunt2dSum.verdict;
      var vtier = (hunt2dSum.scenario && hunt2dSum.scenario !== 'base' && vv.tier) ? (vv.tier + '단 물약 포함') : '';
      surv2dHtml = '<p class="ds-hunt__survsum">🏹 <b>2D 시뮬레이션 결과</b> — 분당 처치 <b>' + num(hunt2dSum.kpm, 1) + '마리/분</b> · 버티기 <b>' +
        vv.mark + ' ' + vv.label + '</b>' + (vv.detail ? ' (' + esc(vv.detail) + ')' : '') + (vtier ? ' · ' + esc(vtier) : '') +
        (hunt2dSum.maxHp > 0 ? ' · 최저 체력 <b>' + num(hunt2dSum.lowestHpPct, 1) + '%</b>' : '') +
        (hunt2dSum.deathSec != null ? ' · 사망 <b>' + fmtDeath(hunt2dSum.deathSec) + '</b>' : ' · ' + durText(hunt2dSum.duration) + ' 생존') + '</p>';
      survHtml = surv2dBlock(hunt2dSum);
    } else if (hunt2dSum && hunt2dSum.verdict && hunt2dSum.verdict.key === 'off') {
      survHtml = surv2dBlock(hunt2dSum);
    } else if (pending2d) {
      survHtml = '<div class="ds-hunt__surv ds-hunt__surv--calc">' +
        '<p class="ds-hunt__calc2d" id="ds-hunt-2dprog">⏳ <b>2D 시뮬레이션 계산 중…</b> ' + Math.round(h2Prog.pct || 0) + '% <em>(' + esc(h2Prog.phase || '기본') + ')</em></p>' +
        '<p class="ds-hunt__survnote ds-hunt__survnote--dim">2D 시뮬레이터로 버티기(체력 기울기·물약 1~4단)를 계산하고 있어요 — 끝나면 판정과 시간별 체력 그래프가 여기에 나옵니다.</p>' +
        '</div>';
    } else if (sv) {
      var line = [];
      if (sv.aggroMode === 'aggro') {
        line.push('몹 반격은 <b>선공</b> — 살아 있는 몹 ' + num(sv.avgAlive, 1) + '마리가 모두 때립니다.');
      } else {
        line.push('몹 반격은 <b>비선공</b> — 살아 있는 몹은 평균 ' + num(sv.avgAlive, 1) + '마리지만, 때린 몹만 반격해서 평균 <b>' +
          num(sv.avgAggro, 1) + '마리</b>에게 맞습니다.');
      }
      line.push(sv.counterMode === 'avg'
        ? '피해는 <b>평균 차감</b>(연속)으로 계산했습니다.'
        : '피해는 <b>개별 반격</b> — 몹이 처음 맞은 순간 1방, 이후 ' + num(sv.atkInterval, 1) + '초마다 1방(<b>우리가 정한 가정</b>, 게임 확정 규칙 아님) · 받은 반격 ' + num(sv.mobHitsTaken, 0) + '회.');
      if (sv.diedAt != null) {
        line.push('체력이 <b>' + fmtDeath(sv.diedAt) + '</b>' +
          (sv.healCasts ? ' (헌신 회복 ' + sv.healCasts + '회로는 부족)' : ' — 헌신 회복 도술을 넣거나 물약이 필요합니다') + '.');
      } else if (sv.maxHp > 0) {
        var rawSec = sv.dps > 0 ? sv.maxHp / sv.dps : sv.life;
        line.push('체력 ' + group(sv.maxHp) + ' ÷ 초당 ' + num(sv.dps, 0) + ' = <b>' + num(rawSec, 0) + '초</b>' +
          (sv.healCasts || sv.regenTicks ? ' 이상' : '') + ' 버팁니다.');
      }
      if (sv.healCasts > 0) {
        line.push('헌신 회복 <b>' + sv.healCasts + '회</b> 발동(체력 ' + num(sv.healAtPct, 0) + '% 이하) · 총 <b>+' + group(sv.healed) + ' HP</b> 회복 · 초당 평균 <b>' + group(sv.regen) + ' HP</b>.');
      }
      if (sv.hpRegen > 0) {
        line.push('체력 자연 회복 <b>' + num(sv.hpRegen, 0) + ' HP</b> × <b>' + num(sv.regenInterval, 0) + '초마다</b> → <b>' +
          sv.regenTicks + '회</b> · 총 <b>+' + num(sv.regenTotal, 0) + ' HP</b>.');
      }
      var lv1d = SURV_LV[sv.status || sv.level || 'safe'] || SURV_LV.safe;
      survHtml = '<div class="ds-hunt__surv ' + lv1d.cls + '">' +
        '<p class="ds-hunt__survhead">버티기 <em>1D 빠른 계산 · ' + (sv.aggroMode === 'aggro' ? '선공 · 살아있는 몹 전부' : '비선공 · 때린 몹만') +
        ' · 때리는 몹 평균 ' + num(sv.avgAggro, 1) + '마리 · 몹 1방 ' + num(sv.mobDmg, 0) + ' · ' + num(sv.atkInterval, 1) + '초마다' + '</em>' +
        '<b class="ds-hunt__lv ' + lv1d.cls + '">' + lv1d.mark + ' ' + lv1d.t + '</b></p>' +
        hpChartHtml(sv, r, { sourceLabel: '1D 빠른 계산' }) +
        '<div class="ds-cards ds-hunt__cards">' +
        '  <div class="ds-card"><span>받는 피해(초당)</span><strong>' + num(sv.dps, 0) + '<small>HP/초</small></strong></div>' +
        '  <div class="ds-card"><span>1분 동안 받는 피해</span><strong>' + num(sv.dmg60, 0) + '<small>HP</small></strong></div>' +
        '  <div class="ds-card ds-hunt__key"><span>버티는 시간</span><strong>' + (sv.diedAt != null ? fmtDur(sv.diedAt) + '<small>사망</small>' : (sv.maxHp > 0 ? durText(r.duration) + '+' : '–')) + '</strong></div>' +
        '  <div class="ds-card"><span>헌신 회복</span><strong>' + sv.healCasts + '<small>회</small></strong></div>' +
        '</div>' +
        '<p class="ds-hunt__survnote">' + line.join(' ') + '</p>' +
        '</div>';
    }
    if (surv2dHtml) { survHtml = surv2dHtml + survHtml; }
    var cmp = got.cmp ? got.cmp.rows : [];
    var cmpMax = got.cmp ? Math.max(1, got.cmp.best) : 1;
    var cmpHtml = cmp.length ? '<div class="ds-hunt__cmp">' +
      '<p class="ds-hunt__cmphead">프리셋 사냥 속도 비교 <em>같은 조건 · 프리셋 8칸으로 바꿔 계산</em></p>' +
      cmp.map(function (c) {
        return '<div class="ds-hunt__cmprow' + (c.current ? ' is-cur' : '') + '">' +
          '<span class="c-name">' + esc(c.name) + (c.current ? '<em>지금</em>' : '') + '</span>' +
          '<span class="c-num">' + num(c.perMin, 1) + '<small>마리/분</small></span>' +
          '<span class="c-bar"><i style="width:' + Math.max(2, (c.perMin / cmpMax) * 100).toFixed(1) + '%"></i></span>' +
          '</div>';
      }).join('') + '</div>' : '';

    out.innerHTML = [
      '<div class="ds-hunt__hero">',
      '  <p class="ds-hunt__cap">분당 처치 <em>' + num(r.maxMobs, 0) + '마리 · ' + num(r.respawnSec, 1) + '초 · ' +
        (r.ground
          ? esc(r.ground.name) + ' 몹 체력 ' + group(r.ground.hp) + ' ÷ 평타 ' + group(r.ground.auto) + ' = <b>' + num(r.ground.hits, 2) + '방</b>'
          : '몹 체력 평타 ' + num(r.killHits, 1) + '방') + '</em></p>',
      '  <p class="ds-hunt__big">' + num(perMin, 1) + '<small>마리/분</small></p>',
      '  <div class="ds-hunt__pair"><span>1분 <b>' + k1 + '</b>마리</span><span>3분 <b>' + k3 + '</b>마리</span></div>',
      '  <div class="ds-hunt__bar"><i class="is-skill" style="width:' + skillW.toFixed(1) + '%"></i><i class="is-auto" style="width:' + autoW.toFixed(1) + '%"></i></div>',
      '  <div class="ds-hunt__legend"><span><i class="is-skill"></i>도술 <b>' + num(shareSkill, 1) + '%</b></span><span><i class="is-auto"></i>평타 <b>' + num(shareAuto, 1) + '%</b></span></div>',
      '</div>',
      '<div class="ds-cards ds-hunt__cards">',
      '  <div class="ds-card"><span>젠 소모율</span><strong>' + num(r.waveUse, 1) + '<small>%</small></strong></div>',
      '  <div class="ds-card"><span>이론 최대</span><strong>' + num(r.theoretical / (r.duration / 60), 1) + '<small>마리/분</small></strong></div>',
      '  <div class="ds-card"><span>평균 살아있는 몹</span><strong>' + num(r.avgAlive, 1) + '<small>마리</small></strong></div>',
      (r.aggroMode === 'aggro'
        ? ''
        : '  <div class="ds-card"><span>평균 때리는 몹 <em>비선공</em></span><strong>' + num(r.avgAggro, 1) + '<small>마리</small></strong></div>'),
      '  <div class="ds-card"><span>평타 횟수</span><strong>' + r.autoCount + '<small>회</small></strong></div>',
      (r.mobHpEstimate ? '  <div class="ds-card ds-card--wide"><span>추정 몹 체력</span><strong>약 ' + group(r.mobHpEstimate) + '<small>HP</small></strong><em>평타 ' + num(r.killHits, 2) + '방 × 내 평타 1타 ' + group(r.myAutoDmg) + '</em></div>' : ''),
      '</div>',
      /* v66 — 자사계산기에서도 바로 문파 공유 (준형 님 요청) */
      '<div class="ds-sharebar">' +
      '<button type="button" class="ds-btn ds-btn--share" data-act="share-open">💾 이 조합 문파에 공유하기</button>' +
      '<p class="ds-sharebar__note">장착 8칸 · 시전 순서 · <b>사냥터 · 자사 스펙</b>까지 함께 저장됩니다.</p>' +
      '</div>',
      '<div class="ds-block"><p class="ds-block__title">도술별 기여 · 처치' + (use2dRows ? ' <em>2D 시뮬레이션 기준</em>' : '') + '</p>' +
        '<div class="ds-hunt__tbl"><div class="ds-hunt__row ds-hunt__row--head">' +
        '<span class="c-name">도술</span><span class="c-num">발동</span><span class="c-num c-kill">처치</span><span class="c-pct">비중</span></div>' +
        rowsHtml + '</div></div>',
      survHtml,
      cmpHtml,
      '<p class="ds-hunt__note"><b>계산 기준</b> — 몹 체력 = <b>평타 ' + num(r.killHits, 1) + '방</b> · 평타 <b>' +
        num(r.autoInterval, 2) + '초마다 1방</b>(초당 ' + num(1 / r.autoInterval, 1) + '방). ' +
        (r.critMode === 'full'
          ? '사냥터 몹 체력은 <b>치명타 없는 평타</b> 기준이라 <b>치명타 ' + critPct(r.critPct) + '% · 치명타 피해 +' + num(r.critDmgPct, 1) +
            '%</b> 기대 피해(×' + num(r.critFactor, 3) + ')를 그 위에 그대로 곱합니다. '
          : '입력한 방 수는 <b>치명타 ' + critPct(r.critPct) + '% · 치명타 피해 +' + num(r.critDmgPct, 1) +
            '%</b>에서 잰 값으로 보고 기준(50% · +20%) 대비 ×' + num(r.critFactor, 3) + ' 로 환산합니다. ') +
        '평타 1타는 <b>2 스펙의 공격력·피해 증가·일반 요귀 피해 증가·관통률</b>로 자동 계산합니다(계수 <b>' + num(r.autoCoeff, 0) + '%</b> · PvE 0.1 · 공격 속도 0.6초). ' +
        '일반 요귀 피해 증가는 <b>평타 1타에 이미 반영</b>되고, 도술도 같은 기준(평타 1타와의 계수 비율)으로 계산합니다. ' +
        (huntAttrInfo(h).mul > 1.0000001 ? '이 사냥터 몬스터 속성에 맞는 <b>속성 피해 증가</b>도 몹별로 반영했습니다. ' : '') +
        '도술 피해는 <b>계수 × 레이드 계산기의 시전당 평균 배수 ÷ 평타 1타 계수(' + num(r.autoCoeff, 0) + '%)</b>이고, ' +
        '맞는 대상은 <b>남은 체력이 가장 적은 몹부터</b> 최대 대상 수만큼입니다. ' +
        '죽은 몹은 <b>죽은 순간 +' + num(r.respawnSec, 1) + '초</b>에 그 몹만 풀피로 돌아오고, 시작할 때는 ' + num(r.maxMobs, 0) + '마리가 모두 살아 있습니다' +
        (r.aggroMode === 'aggro' ? '(<b>선공</b>이라 살아 있으면 바로 때립니다). ' : '(<b>비선공</b>이라 살아난 몹은 다시 얌전하고, 때린 몹만 죽을 때까지 반격합니다). ') +
        (r.cdFx && r.cdFx.halfTrig > 0
          ? '기만 눈물은 <b>궁극기를 뺀 도술 3회마다 그 3회째 도술 자신</b>의 이번 쿨타임을 50%로 줄입니다(연계 재시전도 횟수에 포함 · 이번 사냥 <b>' +
            num(r.cdFx.halfTrig, 0) + '회</b> · 합쳐 <b>' + num(r.cdFx.halfSaved, 1) + '초</b> 줄임). '
          : '') +
        '<b>쿨타임 신식</b>(기만 눈물 · 파멸 요기범람 초기화 · 주술 구슬 · 척결 · 강압 · 절명 형상 · 기동 연쇄)과 ' +
        '<b>용맹의 기운 · 저격 연속 조준</b>은 시전 빈도·평타에 그대로 넣었습니다. ' +
        (r.cdFx && r.cdFx.resetTrig > 0
          ? '<b>파멸 요기범람</b>은 30초 지속 중에도 영력이 200(14회)까지 차지만 재발동하지 않고, <b>30초가 끝나는 순간</b> 영력 200이면 그때 쿨을 초기화합니다(이번 사냥 <b>' +
            num(r.cdFx.resetTrig, 0) + '회</b>). '
          : '') + '</p>',
      '<p class="ds-hunt__note ds-hunt__note--dim"><b>빠진 것</b> — 이동 시간 · 물약 · 받는 피해 감소·보호막 · 화상 같은 지속 피해 · 대상이 흩어진 정도 · 기동 연쇄의 시전 속도(수치 미공개). ' +
        '다중 감소는 <b>하늘의 심판 6인↑(10인 50%) · 대폭발 4인↑(30인 20%)</b> 두 개만 공개돼 있고, 나머지 도술은 감소 없음으로 계산합니다. ' +
        '「적을수록 증가」는 <b>난타·요기 폭발(6돌파)</b>을 실제 맞은 인원으로 환산합니다.</p>'
    ].join('\n');
    renderPotionRes();
    renderSticky();
  }

  /* 결과 상단의 1분 · 2분 · 5분 빠른 전환 */
  function renderDurQuick() {
    if (!el.durQuick) { return; }
    el.durQuick.innerHTML = QUICK_DURATIONS.map(function (d) {
      var on = S.duration === d;
      return '<button type="button" class="ds-seg' + (on ? ' is-on' : '') + '" data-quick-duration="' + d + '" title="' + d + '초" aria-label="' + d + '초" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        esc(QUICK_LABEL[d] || (d + '초')) + '</button>';
    }).join('');
  }

  function setDuration(d) {
    S.duration = Number(d) || 60;
    S.opt = null;
    renderTune();
    recompute();
  }

  /* ---------------------------------------------------------
     내 스펙 조정
     --------------------------------------------------------- */
  function renderTune() {
    if (el.tuneSum) { el.tuneSum.textContent = tuneSumText(); }
    renderDurQuick();
    if (!el.tuneBody) { return; }

    var durBtns = DURATIONS.map(function (d) {
      return '<button type="button" class="ds-seg' + (S.duration === d ? ' is-on' : '') + '" data-duration="' + d + '">' +
        esc(DUR_LABEL[d] || (d + '초')) + '</button>';
    }).join('');

    /* v814 — 무기·장비(전체·계열) 도술 피해 입력은 「2 스펙」 한 곳으로 옮겼습니다.
       여기(③ 도술)에는 중복 칸을 두지 않고 S.allDosulDmgPct · S.styleDmgPct 를 그대로 공유합니다. */

    var rows = S.slots.map(function (id, i) {
      var sk = id ? C.skillById(id) : null;
      if (!sk) { return ''; }
      var o = S.override[id] || {};
      var cdv = o.cd > 0 ? o.cd : sk.cd;
      var ctv = o.ct > 0 ? o.ct : sk.ct;
      var cv = o.c > 0 ? o.c : baseCoeffOf(sk);
      return '<div class="ds-tune__row' + (sk.chain ? ' has-chain' : '') + '" data-tune-row="' + id + '">' +
        '<span class="ds-tune__name">' + ico(sk.id, 'ds-ico--tune', 16) + (i + 1) + '. ' + esc(sk.n) + chainBadge(sk.id) + '</span>' +
        '<label>쿨<input type="number" min="0.5" max="180" step="0.5" data-ov="cd" data-id="' + id + '" value="' + num(cdv, 1) + '"></label>' +
        '<label>시전<input type="number" min="0" max="8" step="0.01" data-ov="ct" data-id="' + id + '" value="' + num(ctv, 2) + '"></label>' +
        '<label>계수<input type="number" min="0" max="4000" step="1" data-ov="c" data-id="' + id + '" value="' + num(cv, 0) + '"></label>' +
        (sk.chain ? '<label class="ds-check ds-check--chain"><input type="checkbox" data-chain="' + id + '"' +
          (C.chainOn(S, id) ? ' checked' : '') + '><span>연계</span></label>' : '') +
        '</div>';
    }).join('');

    /* 디버프 — 지금 덱이 조건부 피해를 받는 디버프와, 파티가 걸어 주는 것으로 보는 토글 */
    var dbDefs = C.data.debuffs || {};
    var dbUsed = {};
    S.slots.forEach(function (id) {
      var sk = id ? C.skillById(id) : null;
      if (sk && sk.db) {
        dbUsed[sk.db.k] = true;
        (sk.db.types || []).forEach(function (tk) { dbUsed[tk] = true; });
      }
    });
    var dbChips = Object.keys(dbDefs).map(function (k) {
      var d = dbDefs[k];
      var on = !!(S.debuffOn && S.debuffOn[k]);
      return '<label class="ds-tgl ds-tgl--db' + (dbUsed[k] ? ' is-used' : '') + '" style="--ds-db:' + esc(d.color || '#8b9aa5') + '">' +
        '<input type="checkbox" data-debuff="' + esc(k) + '"' + (on ? ' checked' : '') + '>' +
        '<span>' + esc(d.name) + (dbUsed[k] ? ' <em>조건부 있음</em>' : '') + '</span></label>';
    }).join('');

    el.tuneBody.innerHTML = [
      '<div class="ds-tune__grid">',
      '  <div class="ds-field">',
      '    <span class="ds-field__label">전투 시간</span>',
      '    <div class="ds-segs">' + durBtns + '</div>',
      '  </div>',
      /* v839 — 「전체 재사용 대기시간 감소」는 게임에 없는 스탯이라 슬라이더를 뺐습니다 */
      /* v814 — 무기·계열 도술 피해는 「2 스펙」으로 이동 (③ 도술 중복 칸 제거) */
      '  <div class="ds-field ds-debuff">',
      '    <span class="ds-field__label">디버프 조건 <em>파티원·다른 요소가 걸어 주는 것으로 보고 켜 둡니다</em></span>',
      '    <div class="ds-tgls ds-tgls--db">' + dbChips + '</div>',
      '    <p class="ds-debuff__note">③ 장착한 도술이 조건부 추가 피해를 받는 디버프는 이름 옆에 <b>조건부 있음</b>으로 표시합니다. ' +
        '깨비지지 연결 정보에는 이 디버프들을 <b>거는 도술이 없어</b> 자동 감지가 비어 있으므로, 레이드처럼 파티가 걸어 주는 상황이면 여기서 켜 두세요. ' +
        '해제 시간이 공개된 <b>빙결 3.5초 · 속박 2초</b>는 자동으로도 동작합니다.</p>',
      '  </div>',
      '  <div class="ds-field ds-field--row">',
      '    <label>평타 속도(초마다 1방)<input type="number" min="0.1" max="3" step="0.05" value="' + num(S.autoInterval, 2) + '" data-auto="interval"></label>',
      '    <label>평타 1회 계수(%)<input type="number" min="0" max="800" step="5" value="' + num(S.autoCoeff, 0) + '" data-auto="coeff"></label>',
      '    <label>도술 사이 간격(초)<input type="number" min="0" max="2" step="0.05" value="' + num(S.gap, 2) + '" data-auto="gap"></label>',
      '  </div>',
      '  <div class="ds-field ds-field--row">',
      '    <label class="ds-check"><input type="checkbox" data-opt="chargeFull"' + (S.chargeFull ? ' checked' : '') + '><span>차지 도술은 최대 차지로</span></label>',
      '    <span class="ds-tune__hint">궁극기(R) 자리는 ④ 사용 순서 설정에서 정합니다</span>',
      '  </div>',
      '  <div class="ds-field">',
      '    <span class="ds-field__label">시전시간 기준 <em>시전시간은 실제 게임 값(도깨비지지)입니다</em></span>',
      '    <div class="ds-segs">',
      '      <button type="button" class="ds-seg' + (S.castMode === 'delay' ? ' is-on' : '') + '" data-castmode="delay">동작 시간</button>',
      '      <button type="button" class="ds-seg' + (S.castMode === 'motion' ? ' is-on' : '') + '" data-castmode="motion">전체 애니메이션</button>',
      '    </div>',
      '  </div>',
      '</div>',
      rows ? '<div class="ds-tune__rows"><p class="ds-tune__caption">도술별 값 직접 바꾸기 — 각성·장비 보정처럼 강화·돌파로 설명되지 않는 값만</p>' + rows +
        '<p class="ds-tune__caption"><b>연계</b> — 한 도술을 정해진 시간 안에 한 번 더 쓰는 연계기(월식 · 쌍검 가르기 · 은신 등 6개)를 계산에 넣습니다. 1단계를 써야 2단계가 나가므로 다음 발동 대기시간은 연계를 켜도 <b>1단계 쿨타임</b> 그대로입니다. 체크를 풀면 1단계만 셈합니다.</p>' +
        '<button type="button" class="ds-link" data-act="reset-ov">값 되돌리기</button></div>' : ''
    ].join('\n');
  }

  /* ---------------------------------------------------------
     결과
     --------------------------------------------------------- */
  function heroHtml(r) {
    var idleW = Math.max(0, Math.min(100, r.idlePct));
    return '<div class="ds-hero">' +
      '<p class="ds-hero__label">평타 치는 빈 시간</p>' +
      '<p class="ds-hero__value">' + num(r.idle, 1) + '<small>초</small> <em>' + num(r.idlePct, 1) + '%</em></p>' +
      '<div class="ds-hero__bar"><span style="width:' + idleW.toFixed(1) + '%"></span></div>' +
      '<div class="ds-hero__foot">' +
      '<span>도술 가동률 <b>' + num(r.uptime, 1) + '%</b></span>' +
      '<span>평타 <b>' + num(r.autoCount, 1) + '회</b> <i>(' + num(r.autoInterval, 2) + '초/회)</i></span>' +
      '</div>' +
      '</div>';
  }

  /* 신식 발동 요약 — 계열별 게이지가 이번 전투에서 어떻게 돌았는지 */
  function gaugeFootHtml(r) {
    var list = r.gauge || [];
    return list.map(function (g) {
      var tc = g.tierCasts || [0, 0, 0];
      var s = '';
      if (g.style === 'assassinate') {
        s = '<b>절명 신식</b> — 검의 형상이 최대(5개)일 때 도술마다 <b>궁극기 남은 쿨 -6초</b>(' + g.cuts + '회), ' +
          '형상을 소모한 궁극기 <b>' + g.ultBuffed + '회</b>에 형상 수만큼(3·4·5개 → +55 / 75 / 125%) 피해가 붙었습니다.';
      } else if (g.style === 'combo') {
        s = '<b>연타 신식</b> — 격노는 <b>적중마다 1중첩</b>(최대 50), 중첩당 피해 +0.4%(최대 +20%)입니다. ' +
          '이번 전투 최대 <b>' + g.maxStacks + '중첩</b> · 피해 증가가 붙은 시전 <b>' + g.buffCasts + '회</b>.';
      } else if (g.style === 'smash') {
        s = '<b>강타 신식</b> — 영력이 33·66·100을 넘을 때 <b>그 시전</b> 피해가 +3% · +7% · +10%(1·2·3단계 ' +
          tc.join(' · ') + '회)이고, 영력 100에서 천벌을 쓰면 <b>강압</b>으로 도술 쿨이 초기화됩니다(' + g.triggers + '회).';
      } else if (g.style === 'execution') {
        s = '<b>척살 신식</b> — 척결은 영력 100마다 1중첩(30초 · 최대 10중첩, 중첩당 피해 +2% · 최대 +20%)이고, ' +
          '<b>중첩을 얻을 때마다 다른 도술의 남은 쿨이 20%(궁극기 10%) 줄어듭니다</b> — 이번 전투 ' + g.triggers + '회(최대 ' + g.maxStacks + '중첩).';
      } else if (g.style === 'hex') {
        s = '<b>주술 신식</b> — 영력은 시전마다 +8, 1초마다 -4라 <b>30·60·90</b>을 넘으면 구슬 1·2·3개가 됩니다. ' +
          '그때마다 다른 도술의 남은 쿨이 <b>-0.1 / -0.2 / -0.3초</b>(1·2·3단계 ' + tc.join(' · ') + '회)이고, ' +
          '궁극기는 구슬 단계만큼 <b>+30 / 60 / 90%</b>(' + g.ultBuffed + '회)입니다.';
      } else if (g.style === 'dash') {
        s = '<b>기동 신식</b> — 영력 200(도술 20회)마다 <b>궁극기 쿨을 초기화</b>하고 10초 [연쇄]가 켜집니다(' + g.triggers + '회). ' +
          '연쇄 동안 궁극기 피해 <b>+50%</b> — 이번 전투 연쇄 중 궁극기 ' + g.ultBuffed + '회 · 연쇄가 돌아간 시간 ' + num(g.windowSec, 1) + '초.';
      }
      return s ? '<p class="ds-foot">' + s + '</p>' : '';
    }).join('');
  }

  function footHtml(r) {
    var tip = '';
    if (r.idlePct >= 40) {
      tip = '<p class="ds-tip">평타가 <b>' + num(r.idlePct, 1) + '%</b>입니다 — 8칸의 쿨타임 총량이 커서 빈 시간이 많습니다. ' +
        '쿨이 짧은 도술(찌르기 8초 · 이중 사격 5.5초 · 낙뢰 8초 같은)을 섞으면 빈 시간이 줄어듭니다.</p>';
    }
    return tip + '<p class="ds-foot">계산 기준 — 쿨타임은 <b>시전을 시작한 순간</b>부터 흐르고, 시전 중에는 다른 도술을 쓸 수 없습니다. ' +
      '시전시간은 도깨비지지 공개값(선행 시전 + 동작 시간)이고, 차지 도술은 최대 차지로 계산합니다. ' +
      '<b>계열 강화</b>는 그 계열 도술 계수에, <b>도술 돌파</b>는 그 도술의 계수·쿨타임에만 붙습니다. ' +
      '<b>무기·장비 도술 피해</b>는 전체 +%와 계열 +%를 <b>더해서</b>(예: 전체 +10% · 파멸 +15% → 파멸 도술 ×1.25) 그 계열 도술(일반·연계기·궁극기) 계수에만 곱하고 <b>평타에는 붙지 않습니다</b>. ' +
      '<b>연계기</b>(월식 · 쌍검 가르기 · 은신 같은 6개)는 1단계 시전시간 + 연계 시전시간을 함께 점유하고 피해도 1단계 + 연계를 더하며, 다음 발동은 연계를 켜도 <b>1단계 쿨타임</b>을 그대로 기다립니다. ' +
      '<b>신식</b>은 계열마다 <b>영력·중첩(게이지)</b>이 실제로 차는 만큼만 붙습니다 — 적중·시전·처치로 쌓이고, 단계·중첩·지속시간·최대치 효과를 그대로 계산합니다. ' +
      (r.halfCd ? '<b>기만 신식</b>(눈물 2개)은 궁극기를 뺀 도술 <b>' + r.halfCd.every + '회마다</b> <b>그 3회째 도술 자신의 이번 쿨타임</b>이 <b>50%</b>로 줄어듭니다 — 다른 도술의 남은 쿨은 그대로이고, 궁극기(R)는 눈물을 쌓지도 쿨이 줄지도 않습니다. (예: 쿨 12초 하늘의 심판이 3회째에 걸리면 이번 쿨은 6초) ' : '') +
      '<b>[주술 신식개방]</b>처럼 계열 신식이 열려야 붙는 추가 피해는 신식이 켜졌을 때만 더합니다. ' +
      (r.snipe ? '<b>저격 신식</b>은 전투가 시작되면 저격 영력이 <b>1초에 25</b>(4초마다 화살촉 1개 · 최대 300 = 화살촉 3개)씩 차오르고, 저격 계열 일반 도술은 화살촉 1개를 써서 그 시전 피해 <b>+45%</b>, 궁극기(정조준)는 모은 화살촉을 모두 써서 1개당 <b>+25%</b>(최대 3개 +75%)입니다. 화살촉을 쓸 때마다 <b>연속 조준</b>이 1중첩(최대 5 · 10초 갱신) 쌓여 중첩당 모든 피해(평타 포함) +5%가 붙습니다. 적 처치·귀보 영력은 넣지 않습니다. ' : '') +
      (r.dmgBuff ? '<b>파멸 요기범람</b>은 궁극기를 뺀 도술 <b>' + r.dmgBuff.every + '회마다</b>(영력 200) 발동해 <b>' + r.dmgBuff.sec + '초 동안</b> 피해 +' + num(r.dmgBuff.buff * 100, 0) + '%가 붙습니다. ' +
        '<b>지속 중에도 영력은 200까지 차지만 다시 터지지 않고</b>(영력 200에서 대기), <b>30초가 끝나는 순간</b> 영력 200이면 그때 다시 발동(피해 +% 갱신 · 궁극기를 뺀 도술 쿨 초기화)합니다. ' : '') +
      (r.valour ? '<b>용맹의 기운</b>은 시전이 끝난 순간부터 <b>' + r.valour.sec + '초 동안</b> 내가 주는 피해(도술·평타)를 ×' + num(r.valour.mul, 3) + '로 올리고, 10초가 지나면 빠집니다 — 인게임 실측(+6 · 49강) 기준으로 공격력 버프는 <b>15% × (1 + f5)</b>, 6돌파 주는 피해도 <b>15% × (1 + f5)</b>, 하트 3개(헌신 신식 개방 강화)면 적에게 주는 피해 <b>10% × (1 + f5)</b>가 더 붙습니다. 클라 원본 표 fbdataskillfactor.csv(1120060)의 f5 값을 그대로 씁니다(49강 19.89% × 19.89% = 1.4373× · 50강 20.00% × 20.00% · 100강 21.00% × 21.00% · 49강 신식 개방 강화는 별도 13.26%)이고, 사용 순서에서 앞쪽에 두면 뒤에 쓰는 도술이 버프를 실게 됩니다. ' : '') +
      '평타 1회 시간·계수는 저장된 설정값으로 계산합니다.</p>' +
      (r.dmgBuff ? '<p class="ds-foot">요기범람 — 이번 전투에서 <b>' + r.dmgBuff.triggers + '회</b> 발동, 버프가 돌아간 시간 <b>' +
        num(r.dmgBuff.activeSec, 1) + '초</b> · +' + num(r.dmgBuff.buff * 100, 0) + '% 적용 시전 <b>' + r.dmgBuff.buffedCasts + '회</b>.</p>' : '') +
      (r.halfCd ? '<p class="ds-foot">기만 신식 발동 — 이번 전투에서 <b>' + r.halfCd.triggers + '회</b> 발동, 3회째 도술들의 이번 쿨타임을 합쳐 <b>' +
        num(r.halfCd.savedSec, 1) + '초</b> 줄였습니다.</p>' : '') +
      (r.valour ? valourFootHtml(r) : '') +
      snipeFootHtml(r) +
      debuffFootHtml(r) +
      gaugeFootHtml(r) +
      excludedFootHtml(r);
  }

  /* 저격 신식 — 시간 기반 화살촉 게이지가 이번 전투에서 어떻게 돌았는지 */
  function snipeFootHtml(r) {
    var s = r.snipe;
    if (!s) { return ''; }
    var aim = s.aim
      ? '연속 조준이 <b>' + num(s.aimTime, 1) + '초</b> 돌았고 평균 <b>' + num(s.aimAvg, 1) + '중첩</b>(최대 ' +
        s.aimMaxStack + '중첩 · 피해 +' + num(s.aimMaxStack * 5, 0) + '%)이었습니다' +
        (s.aimExpiries ? ' · 10초가 지나 끊어진 횟수 ' + s.aimExpiries + '회' : '') + '.'
      : '연속 조준 토글이 꺼져 있어 중첩은 쌓지 않았습니다.';
    return '<p class="ds-foot">저격 신식 — 이번 전투에서 화살촉을 쓴 저격 도술 <b>' + s.shotCasts + '회</b>(화살촉 ' +
      s.shots + '개) · 화살촉 없이 시전 ' + s.noArrowCasts + '회, 정조준은 <b>' + s.ultCasts + '회</b> 발동해 화살촉 <b>' +
      s.ultArrows + '개</b>를 모두 소모했습니다. ' + aim + '</p>';
  }

  /* 디버프 조건부 — 이번 전투에서 어떤 디버프가 얼마나 돌았고, 얼마를 더했는지 */
  function debuffFootHtml(r) {
    var all = r.debuffs || [];
    var active = all.filter(function (d) { return d.casts > 0 || (d.on && d.used); });
    var used = all.filter(function (d) { return d.used; });
    var lines = [];
    if (active.length) {
      lines.push(active.map(function (d) {
        var src = d.on ? '파티가 걸어줌' : '내 덱이 걸어줌';
        return '<b>' + esc(d.name) + '</b> ' +
          (d.casts > 0
            ? '조건부 피해 <b>' + d.casts + '회</b> 발동 · <b>+' + num(d.extra, 0) + '%p</b>(총 계수의 ' + num(d.share, 1) + '%)'
            : '조건부 피해가 붙은 시전 없음') +
          ' <i>(' + src + (d.sec ? ' · ' + d.sec + '초' : '') + ')</i>';
      }).join(' · '));
    } else if (used.length) {
      lines.push('지금은 걸린 디버프가 없어 조건부 피해가 붙지 않았습니다 — 이 덱이 조건부로 받는 디버프: <b>' +
        used.map(function (d) { return esc(d.name); }).join(' · ') + '</b>. 디버프 조건은 저장된 설정값을 따릅니다.');
    }
    if (r.statusCond) {
      lines.push('정조준 — 걸린 <b>출혈·화상·감전·약화</b> 1종류당 +' + num(r.statusCond.pct, 0) + '%로 <b>' +
        r.statusCond.casts + '회</b> 시전(평균 ' + num(r.statusCond.avgTypes, 2) + '종 · 최대 ' + r.statusCond.maxTypes +
        '종)해 <b>+' + num(r.statusCond.extra, 0) + '%p</b>(총 계수의 ' + num(r.statusCond.share, 1) + '%)를 더했습니다.');
    }
    if (!lines.length) { return ''; }
    return '<p class="ds-foot">디버프 조건부 — ' + lines.join('<br>') + '</p>';
  }

  /* 계산에서 빠진 항목 — 지금 덱에 해당하는 것만 */
  function excludedFootHtml(r) {
    var list = r.excluded || [];
    if (!list.length) { return ''; }
    return '<p class="ds-foot ds-foot--excluded"><b>계산에서 제외됨</b> — ' +
      list.map(function (x) { return esc(x.t); }).join(' · ') + '.</p>';
  }

  /* 용맹의 기운 — 10초 버프가 이번 전투에서 어떻게 돌았는지 */
  function valourFootHtml(r) {
    var v = r.valour;
    /* v874 — 강화 51강 이상이 50강 값과 같게 보이지 않도록 소수 2자리로 표시합니다(내부 계산은 원본 계수 그대로). */
    var src = '헌신 ' + v.lv + '강 +' + num(v.atkRaw * 100, 2) + '%' +
      (v.heart ? ' × 하트 +30% = +' + num(v.atk * 100, 2) + '%' : '');
    return '<p class="ds-foot">용맹의 기운 — 이번 전투에서 <b>' + v.triggers + '회</b> 발동, 버프가 돌아간 시간 <b>' +
      num(v.activeSec, 1) + '초</b> · 버프 중 배수 <b>×' + num(v.mul, 3) + '</b>(' + src +
      (v.aura ? ' + 6돌파 주는 피해 +' + num(v.aura * 100, 2) + '%' : '') +
      (v.hx ? ' + 신식 개방 강화 적에게 주는 피해 +' + num(v.hx * 100, 2) + '%' : '') +
      ')가 붙은 시전 <b>' + v.buffedCasts + '회</b>' +
      (v.autoSec > 0 ? ' · 그 구간 평타 <b>' + num(v.autoSec, 1) + '초</b>' : '') + '.</p>';
  }

  function statsHtml(r) {
    return '<div class="ds-cards">' +
      '<div class="ds-card"><span>초당 피해 (DPS)</span><strong>' + num(r.dps, 1) + '<small>%/초</small></strong></div>' +
      '<div class="ds-card"><span>총 피해 계수</span><strong>' + num(r.totalCoeff, 0) + '<small>%</small></strong></div>' +
      '<div class="ds-card"><span>도술 발동</span><strong>' + r.totalCasts + '<small>회</small></strong></div>' +
      '<div class="ds-card"><span>평타 비중</span><strong>' + num(r.autoShare, 1) + '<small>%</small></strong></div>' +
      '</div>';
  }

  function tableHtml(r) {
    var maxShare = 1;
    r.rows.forEach(function (x) { if (x.share > maxShare) { maxShare = x.share; } });
    var head = '<div class="ds-tbl__row ds-tbl__row--head">' +
      '<span class="c-name">도술</span><span class="c-num">발동</span><span class="c-pct">비중</span></div>';
    var rows = r.rows.map(function (x) {
      var isUlt = x.kind === 'ult';
      return '<div class="ds-tbl__row' + (isUlt ? ' is-ult' : '') + '">' +
        '<span class="c-name">' + ico(x.id, 'ds-ico--row', 20) +
        '<b>' + esc(x.name) + chainBadge(x.id) + '</b>' +
        '<small>' + (isUlt ? 'R' : x.slot + '번') + ' · ' + esc(x.styleName) + ' ' + num(x.cd) + '초 · ' +
        '시전 ' + num(x.castAll, 2) + '초' + (x.est ? ' · 추정' : '') +
        (x.sinOn ? ' · 신식 +' + num(x.sinCoeff, 0) + '%' : '') +
        (x.enh ? ' · Lv' + x.enh : '') + (x.trans ? ' · ' + x.trans + '돌파' : '') + '</small></span>' +
        '<span class="c-num">' + x.casts + '회</span>' +
        '<span class="c-pct">' + (x.deals ? num(x.share, 1) + '%' : '–') + '</span>' +
        (x.chain ? '<span class="c-chain">연계 <b>' + esc(x.chain.name) + '</b> ' + x.chain.uses + '회 · +' +
          num(x.chain.castLen, 2) + '초 · ' + num(x.chain.coeff, 0) + '% (1단계와 합 ' +
          num(x.coeff + x.chain.coeff, 0) + '%)' +
          ' · 1단계 쿨 ' + num(x.cd) + '초 유지</span>' : '') +
        (x.sinOn ? '<span class="c-chain c-sin">' + esc(x.sinLabel) + ' 신식 +' +
          num(x.sinCoeff, 0) + '% (합 ' + num(x.coeff, 0) + '%)</span>' : '') +
        (x.swCoeff > 0 ? '<span class="c-chain c-note">6돌파 지속 피해(황천의 늪) +' + num(x.swCoeff, 0) +
          '% 포함 · 틱 간격을 몰라 시전할 때 한꺼번에 반영합니다(실제로는 시간에 나뉘어 들어가므로 짧은 구간 결과는 달라질 수 있음 · 확정 DPS 아님)</span>' : '') +
        (x.id === 1120040 ? '<span class="c-chain c-note">불굴 기본 계수는 게임 화면(+49강)과 사이트 값에서 거꾸로 맞춘 근사값(0강 약 137.3%) · 돌파 「대상 증가」는 적 타격과 아군 버프 둘 다 늘어난다는 사용자 지정 가정(게임 확인 아님)</span>' : '') +
        (x.id === 1070050 && x.trans >= 6 ? '<span class="c-chain c-note">6인 이상 타격 시 감소: 10인 50%는 게임 표기 · 6~9인 사이 감소 곡선은 추정</span>' : '') +
        '<span class="c-bar"><i style="width:' + Math.max(2, (x.share / maxShare) * 100).toFixed(1) + '%;background:' + x.color + '"></i></span>' +
        '</div>';
    }).join('');
    return '<div class="ds-tbl">' + head + rows + '</div>';
  }

  function timelineHtml(r) {
    var span = Math.min(30, r.duration);
    var segs = [];
    var marks = [];
    r.segments.forEach(function (s) {
      if (s.t1 > span) {
        if (s.t0 >= span) { return; }
      }
      if (s.kind === 'mark') {
        if (s.t0 <= span) { marks.push(s.t0); }
        return;
      }
      var t0 = Math.min(s.t0, span);
      var t1 = Math.min(s.t1, span);
      if (t1 - t0 <= 0.0001) { return; }
      segs.push({ t0: t0, t1: t1, kind: s.kind, name: s.name, id: s.id, color: s.color, isUlt: s.isUlt, chain: s.chain });
    });
    var legend = [];
    var seen = {};
    segs.forEach(function (s) {
      if (s.kind !== 'cast' || s.chain) { return; }
      var key = s.name;
      if (seen[key]) { return; }
      seen[key] = true;
      legend.push({ id: s.id, name: s.name, color: s.color });
    });
    legend = legend.slice(0, 6);

    var bars = segs.map(function (s) {
      var w = s.t1 - s.t0;
      var cls = s.kind === 'auto' ? 'ds-tl__seg is-auto' : 'ds-tl__seg';
      var bg = s.kind === 'auto' ? '' : 'background:' + s.color + ';';
      if (s.isUlt) { cls += ' is-ult'; }
      if (s.chain) { cls += ' is-chain'; }
      return '<i class="' + cls + '" style="flex:' + w.toFixed(3) + ' 0 0;' + bg + '" title="' +
        num(s.t0, 2) + '~' + num(s.t1, 2) + '초 · ' + esc(s.name) + '"></i>';
    }).join('');

    var markHtml = marks.map(function (t0) {
      var left = (t0 / span) * 100;
      return '<i class="ds-tl__mark" style="left:' + left.toFixed(2) + '%" title="쿨 초기화"></i>';
    }).join('');

    var ticks = '';
    for (var t = 0; t <= span; t += 5) {
      ticks += '<span style="left:' + ((t / span) * 100).toFixed(2) + '%">' + t + '</span>';
    }

    var legendHtml = legend.map(function (l) {
      return '<span class="ds-tl__key">' + ico(l.id, 'ds-ico--tl', 14) + esc(l.name) + '</span>';
    }).join('') + '<span class="ds-tl__key"><i class="is-auto"></i>평타</span>';

    return '<div class="ds-tl">' +
      '<p class="ds-tl__caption">초반 ' + span + '초 시전 타임라인 <em>회색 = 쿨이 비어 평타를 치는 구간</em></p>' +
      '<div class="ds-tl__bar">' + bars + markHtml + '</div>' +
      '<div class="ds-tl__axis">' + ticks + '</div>' +
      '<div class="ds-tl__legend">' + legendHtml + '</div>' +
      '</div>';
  }

  var OPT_MODES = [
    { key: 'idle', label: '⏱️ 평타 빈 시간 최소화 순서', short: '평타 빈 시간 최소화' },
    { key: 'dps', label: '🔥 DPS 최대화 순서', short: 'DPS 최대화' }
  ];

  function optButtons(current) {
    return '<div class="ds-opt__acts ds-opt__acts--row">' + OPT_MODES.map(function (m) {
      var on = current === m.key;
      return '<button type="button" class="ds-btn' + (m.key === 'dps' ? ' ds-btn--accent' : '') +
        (on ? ' is-on' : '') + '" data-act="optimize" data-mode="' + m.key + '">' +
        (on ? '다시 계산 — ' : '') + m.label + '</button>';
    }).join('') + '</div>';
  }

  function optHtml(r) {
    var o = S.opt;
    if (!o || !o.ok) {
      return '<div class="ds-opt">' +
        optButtons(null) +
        '<p class="ds-opt__note">사용 순서의 두 칸 맞바꾸기·한 칸 옮기기를 <b>모두 계산</b>합니다. ' +
        '<b>장착 8칸은 절대 건드리지 않으므로</b> 기본 1~5칸으로 정해진 신식·궁극기는 그대로입니다. ' +
        '⏱️는 <b>평타 빈 시간(초)</b>이 가장 적은 순서(동률이면 DPS 높은 쪽), 🔥는 <b>초당 피해(DPS)</b>가 가장 높은 순서(동률이면 평타 빈 시간 적은 쪽)를 찾습니다.</p>' +
        '</div>';
    }
    var mode = o.mode === 'idle' ? OPT_MODES[0] : OPT_MODES[1];
    var orderIds = (Array.isArray(o.castOrder) && o.castOrder.length) ? o.castOrder : (o.slots || []);
    var names = orderIds.map(function (id, i) {
      var sk = id ? C.skillById(id) : null;
      return sk ? (i + 1) + '.' + sk.n : '';
    }).filter(Boolean).join(' › ');
    var sameKey = mode.key + '|' + o.after.totalCoeff + '|' + o.after.idle;
    var gain = o.mode === 'idle'
      ? (o.gainIdle > 0.05 ? '평타 빈 시간 -' + num(o.gainIdle, 1) + '초' : '평타 빈 시간은 이미 최소')
      : (o.gainDps > 0.05 ? 'DPS +' + num(o.gainDps, 1) : 'DPS 는 이미 최대');
    return '<div class="ds-opt ds-opt--done">' +
      '<p class="ds-opt__head">' + mode.label + ' <em>' + (o.changed ? gain : '지금 순서가 이미 좋습니다') + '</em></p>' +
      '<p class="ds-opt__order">' + esc(names) + '</p>' +
      '<div class="ds-opt__diff">' +
      '<span>평타 빈 시간 ' + num(o.before.idle, 1) + '초 → <b>' + num(o.after.idle, 1) + '초</b></span>' +
      '<span>DPS ' + num(o.before.dps, 1) + ' → <b>' + num(o.after.dps, 1) + '</b></span>' +
      '</div>' +
      (o.changed ? '<div class="ds-opt__acts"><button type="button" class="ds-btn ds-btn--accent" data-act="apply-opt" data-key="' + esc(sameKey) + '">이 순서로 바꾸기</button></div>' : '') +
      optButtons(mode.key) +
      '</div>';
  }

  /* v641 — 실측으로 확인된 대미지 식 (준형 님 12/18 실측 · 오즈 검증)
     대미지 = 공격력 × 계수 × 0.1 × (1+요귀/속성 피해 증가) × (1+계열 피해 증가) × (1+치명타 피해 증가, 크리 시)
     · 계수는 표시 계수(원본 계수 × (1+강화 계수) × (1+돌파 피해 증가))입니다.
     · 기본공격 계수는 실측값 0.6(60%)입니다 — 위 「평타 1회 계수」 칸은 DPS 비중용이라 다릅니다.
     · 방어력 감소는 확정 전이라 넣지 않습니다(자사는 일반 필드몹이라 없이 계산). */
  var DMG_AUTO_COEFF = 60;
  function dmgInputs() {
    var d = (S.dmgIn && typeof S.dmgIn === 'object') ? S.dmgIn : {};
    return {
      atk: Math.max(0, Number(d.atk) || 0),
      normal: Math.max(0, Number(d.normal) || 0),
      line: Math.max(0, Number(d.line) || 0),
      crit: Math.max(0, Number(d.crit) || 0),
      style: String(d.style || '')
    };
  }
  /* linePct — 그 대상에 붙는 계열 피해 증가(%). 기본공격은 0(계열이 없음)입니다. */
  /* 노크리 기준값. 크리는 이 값에 (1+치명타 피해)를 곱해 따로 표시합니다.
     · 표시는 노크리 내림 · 크리 반올림 — 준형 님 12/18 실측값(2,918 / 3,595 · 6,357 / 7,832)과
       네 값이 모두 맞는 조합입니다(게임 표시와 같은 자리). */
  function dmgValue(coeffPct, linePct) {
    var d = dmgInputs();
    if (!(d.atk > 0) || !(coeffPct > 0)) { return null; }
    return d.atk * (coeffPct / 100) * 0.1 * (1 + d.normal / 100) * (1 + (Number(linePct) || 0) / 100);
  }
  /* v938 — 돌파에 따라 원본 계수가 갈리는 도술(용맹의 기운)은 6돌파 이상일 때 c6 값을 씁니다.
     돌파 선택이 6 미만이면 c, 6 이상이면 c6. 어느 기준인지 화면에 함께 적습니다. */
  function transStepOf(sk) { return Math.max(0, Math.round(Number(S.trans[sk.id]) || 0)); }
  function baseCoeffOf(sk) {
    var o = S.override[sk.id] || {};
    if (Number(o.c) > 0) { return Number(o.c); }
    if (Number(sk.c6) > 0 && transStepOf(sk) >= 6) { return Number(sk.c6); }
    return Number(sk.c) || 0;
  }
  function displayCoeffOf(sk) {
    var base = baseCoeffOf(sk);
    var enh = C.enhanceBonus(enhLevelOf(sk.st), sk.id) || 0;
    var tr = C.transInfo(sk.id, S.trans[sk.id], S.tr6) || {};
    var trPct = Number(tr.dmgPct) || 0;
    var basis = (Number(sk.c6) > 0) ? (transStepOf(sk) >= 6 ? '6돌 기준' : '0~5돌 기준') : '';
    return { base: base, enh: enh, trans: trPct, basis: basis, coeff: base * (1 + enh / 100) * (1 + trPct / 100) };
  }
  function dmgCellText(v) { return v == null ? '–' : group(Math.floor(v)); }
  function dmgCellCrit(v) {
    if (v == null) { return '–'; }
    return group(Math.round(v * (1 + dmgInputs().crit / 100)));
  }
  function refreshDmgOut() {
    if (!el.result) { return; }
    var tbl = el.result.querySelector('.ds-dmg__tbl');
    if (!tbl) { return; }
    var rows = tbl.querySelectorAll('.ds-dmg__row[data-coeff]');
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var coeff = Number(row.getAttribute('data-coeff')) || 0;
      var line = Number(row.getAttribute('data-line')) || 0;
      var cells = row.querySelectorAll('.ds-dmg__val');
      var baseV = dmgValue(coeff, line);
      if (cells[0]) { cells[0].textContent = dmgCellText(baseV); }
      if (cells[1]) { cells[1].textContent = dmgCellCrit(baseV); }
    }
  }
  function dmgHtml() {
    var d = dmgInputs();
    var linePct = (d.style && d.line > 0) ? d.line : 0;
    var rows = [{ name: '기본공격', coeff: DMG_AUTO_COEFF, sub: '계수 60% (실측값) · 계열 없음', line: 0 }];
    S.slots.forEach(function (id, i) {
      var sk = id ? C.skillById(id) : null;
      if (!sk) { return; }
      var dc = displayCoeffOf(sk);
      var on = !!(d.style && sk.st === d.style);
      var sub = (dc.enh || dc.trans || dc.basis)
        ? ((dc.basis ? dc.basis + ' · ' : '') + '원본 ' + num(dc.base, 1) + '% · 강화 +' + num(dc.enh, 1) + '% · 돌파 +' + num(dc.trans, 1) + '%')
        : '';
      if (on && linePct > 0) { sub = (sub ? sub + ' · ' : '') + '계열 +' + num(linePct, 2) + '% 적용'; }
      rows.push({ name: (i + 1) + '. ' + sk.n, coeff: dc.coeff, sub: sub, line: on ? linePct : 0 });
    });
    var body = rows.map(function (x) {
      return '<div class="ds-dmg__row" data-coeff="' + num(x.coeff, 4) + '" data-line="' + num(x.line || 0, 4) + '">' +
        '<span class="ds-dmg__name">' + esc(x.name) + (x.sub ? '<em>' + esc(x.sub) + '</em>' : '') + '</span>' +
        '<span class="ds-dmg__coeff">' + num(x.coeff, 1) + '%</span>' +
        '<span class="ds-dmg__val">' + dmgCellText(dmgValue(x.coeff, x.line)) + '</span>' +
        '<span class="ds-dmg__val">' + dmgCellCrit(dmgValue(x.coeff, x.line)) + '</span>' +
        '</div>';
    }).join('');
    var styleOpts = C.styles().map(function (st) {
      return '<option value="' + esc(st.key) + '"' + (d.style === st.key ? ' selected' : '') + '>' + esc(st.name) + '</option>';
    }).join('');
    return '<div class="ds-block ds-dmg"><p class="ds-block__title">예상 대미지 (실측식)</p>' +
      '<div class="ds-dmg__in">' +
      '<label>공격력<input type="number" min="0" step="100" inputmode="numeric" data-dmg="atk" value="' + (d.atk > 0 ? num(d.atk, 0) : '') + '" placeholder="예: 47122"></label>' +
      '<label>요귀·속성 피해 증가 (%)<input type="number" min="0" step="0.01" inputmode="decimal" data-dmg="normal" value="' + (d.normal > 0 ? num(d.normal, 2) : '') + '" placeholder="예: 3.24"></label>' +
      '<label>계열 피해 증가 (%)<input type="number" min="0" step="0.01" inputmode="decimal" data-dmg="line" value="' + (d.line > 0 ? num(d.line, 2) : '') + '" placeholder="예: 10"></label>' +
      '<label>적용 계열<select data-dmg="style"><option value=""' + (d.style ? '' : ' selected') + '>계열 없음</option>' + styleOpts + '</select></label>' +
      '<label>치명타 피해 증가 (%)<input type="number" min="0" step="0.01" inputmode="decimal" data-dmg="crit" value="' + (d.crit > 0 ? num(d.crit, 2) : '') + '" placeholder="예: 23.19"></label>' +
      '</div>' +
      '<div class="ds-dmg__tbl">' +
      '<div class="ds-dmg__row ds-dmg__row--head"><span class="ds-dmg__name">대상</span><span class="ds-dmg__coeff">계수</span><span class="ds-dmg__val">노크리</span><span class="ds-dmg__val">크리</span></div>' +
      body + '</div>' +
      '<p class="ds-dmg__note">공격력 × 계수 × 0.1 × (1+요귀·속성 피해 증가) × (1+계열 피해 증가) × (1+치명타 피해 증가, 크리 시)로 계산합니다. 계수는 표시 계수(원본 × (1+강화) × (1+돌파 피해 증가))이고, 기본공격 계수는 실측값 60%입니다. 계열 피해 증가는 위에서 고른 계열의 도술에만 붙고 기본공격에는 붙지 않습니다. 방어력 감소는 확정 전이라 넣지 않았습니다.</p>' +
      '</div>';
  }

  function renderResult() {
    if (!el.result) { return; }
    var r = C.simulate(config());
    lastRaid = (r && r.ok) ? r : null;
    if (!r.ok) {
      el.result.innerHTML = '<p class="ds-empty">' + esc(r.message || '도술을 넣어 주세요.') + '</p>';
      renderSticky();
      return;
    }
    el.result.innerHTML = [
      heroHtml(r),
      statsHtml(r),
      dmgHtml(),
      footHtml(r),
      '<div class="ds-block"><p class="ds-block__title">도술별 발동 · 기여 피해</p>' + tableHtml(r) + '</div>',
      '<div class="ds-block">' + timelineHtml(r) + '</div>',
      optHtml(r),
      '<div class="ds-sharebar">' +
      '<button type="button" class="ds-btn ds-btn--share" data-act="share-open">💾 이 조합 문파에 공유하기</button>' +
      '<p class="ds-sharebar__note">장착 8칸 · 시전 순서 · 스펙 설정과 함께 <b>평타 빈 시간 · DPS</b>가 저장됩니다.</p>' +
      '</div>'
    ].join('\n');
    renderSticky();
  }

  function recompute() {
    syncToggles();
    save();
    renderResult();
    renderHuntOut();
    /* v805 — 자사계산기 값이 바뀌면 2D 시뮬레이터도 같은 S 로 다시 맞춥니다 (달라졌을 때만 첫 상태로) */
    if (global.YM_HUNT2D && global.YM_HUNT2D.sync) { global.YM_HUNT2D.sync(); }
  }

  function recomputeSoon() {
    if (timer) { global.clearTimeout(timer); }
    timer = global.setTimeout(function () { timer = null; recompute(); }, 220);
  }

  /* ---------------------------------------------------------
     도술 고르기
     --------------------------------------------------------- */
  function openPicker(slot) {
    if (hunt2dOpen) { setHunt2dOpen(false); }
    S.picker.slot = slot;
    S.picker.q = '';
    el.pickerTitle.textContent = (slot + 1) + '번 칸에 넣을 도술' + (slot < 5 ? ' (기본 칸)' : ' (추가 칸)');
    if (el.pickerQ) { el.pickerQ.value = ''; }
    renderPickerFilters();
    renderPickerList();
    el.picker.hidden = false;
    if (el.pickerQ) { global.setTimeout(function () { el.pickerQ.focus(); }, 60); }
  }

  function closePicker() {
    S.picker.slot = -1;
    el.picker.hidden = true;
  }

  function renderPickerFilters() {
    var chips = [{ key: '', name: '전체' }].concat(C.styles().map(function (s) {
      return { key: s.key, name: s.name };
    }));
    el.pickerFilters.innerHTML = chips.map(function (c) {
      var on = S.picker.style === c.key;
      var col = c.key ? C.styleColor(c.key) : '#7fd1bd';
      return '<button type="button" class="ds-fchip' + (on ? ' is-on' : '') + '" data-pstyle="' + esc(c.key) + '" style="--ds-style:' + col + '">' + esc(c.name) + '</button>';
    }).join('');
  }

  function renderPickerList() {
    var q = (S.picker.q || '').replace(/\s+/g, '');
    var used = {};
    S.slots.forEach(function (id) { if (id) { used[id] = true; } });
    var list = C.allSkills().filter(function (sk) {
      if (S.picker.style && sk.st !== S.picker.style) { return false; }
      if (q && sk.n.replace(/\s+/g, '').indexOf(q) < 0) { return false; }
      return true;
    });
    list.sort(function (a, b) {
      if (a.st !== b.st) { return 0; }
      if ((a.k === 'ult') !== (b.k === 'ult')) { return a.k === 'ult' ? -1 : 1; }
      return a.cd - b.cd;
    });
    var html = '<button type="button" class="ds-pk ds-pk--clear" data-pick="">' +
      '<span class="ds-pk__name">비우기</span><span class="ds-pk__meta">이 칸을 비웁니다</span></button>';
    html += list.map(function (sk) {
      var on = used[sk.id];
      return '<button type="button" class="ds-pk' + (on ? ' is-used' : '') + (sk.k === 'ult' ? ' is-ult' : '') + '" data-pick="' + sk.id + '" style="--ds-style:' + C.styleColor(sk.st) + '">' +
        ico(sk.id, 'ds-ico--pk', 36, true) +
        '<span class="ds-pk__body">' +
        '<span class="ds-pk__name">' + esc(sk.n) + '<em>' + esc(C.kindLabel(sk.k)) + '</em>' + gradeBadge(sk.id) + chainBadge(sk.id) + '</span>' +
        '<span class="ds-pk__meta">' + esc(C.styleName(sk.st)) + ' · ' + num(sk.cd) + '초 · 시전 ' + num(sk.ct, 2) + '초 · ' + num(baseCoeffOf(sk), 0) + '%' +
        (sk.chain ? ' · 연계 ' + esc(sk.chain.name) + ' ' + num(sk.chain.per[0], 0) + '%' : '') + '</span>' +
        '</span>' +
        '</button>';
    }).join('');
    el.pickerList.innerHTML = html;
  }

  function pick(id) {
    var slot = S.picker.slot;
    if (slot < 0) { return; }
    if (!id) {
      S.slots[slot] = null;
    } else {
      /* 같은 도술이 다른 칸에 있으면 그 칸을 비웁니다 */
      S.slots = S.slots.map(function (v, i) { return i !== slot && v === id ? null : v; });
      S.slots[slot] = id;
    }
    S.opt = null;
    closePicker();
    renderSlots();
    renderSin();
    renderOrder();
    renderEnhance();
    renderTune();
    recompute();
  }

  function moveSlot(i, dir) {
    var j = i + dir;
    if (j < 0 || j > 7) { return; }
    var tmp = S.slots[i];
    S.slots[i] = S.slots[j];
    S.slots[j] = tmp;
    /* 빈 칸이 앞으로 오면 채워진 칸이 밀리지 않도록 그대로 둡니다 */
    S.opt = null;
    renderSlots();
    renderSin();
    renderOrder();
    renderEnhance();
    renderTune();
    recompute();
  }

  /* ---------------------------------------------------------
     이벤트
     --------------------------------------------------------- */
  /* 계산기 화면 맨 위로 — #screen-dosul 이 스크롤 컨테이너입니다(overflow-y:auto) */
  function scrollDosulTop() {
    if (el.root) {
      if (typeof el.root.scrollTo === 'function') { el.root.scrollTo({ top: 0, behavior: 'auto' }); }
      el.root.scrollTop = 0;
    }
    try { global.scrollTo({ top: 0, behavior: 'auto' }); } catch (e) { /* 창 스크롤이 없는 화면 */ }
  }

  function bind() {
    if (bound) { return; }
    bound = true;

    /* v808 — 2D 드로어 위치(고정 바 바로 아래)를 화면 크기·회전에 맞춰 다시 잡습니다 */
    if (!global.__ds2dResizeBound) {
      global.__ds2dResizeBound = true;
      global.addEventListener('resize', function () { if (hunt2dOpen) { positionHunt2dDrawer(); } });
      global.addEventListener('orientationchange', function () {
        global.setTimeout(function () { if (hunt2dOpen) { positionHunt2dDrawer(); } }, 200);
      });
    }
    /* v808 — 「사냥터 수익」 화면으로 바뀌면(pf-page--profit) 2D 드로어는 자동으로 닫습니다 */
    if (!ds2dObs && el.body && global.MutationObserver) {
      ds2dObs = true;
      new global.MutationObserver(function () {
        if (!el.body || !hunt2dOpen) { return; }
        if (el.body.classList.contains('ds-page--profit')) {
          hunt2dOpen = false;
          applyMode();
        }
      }).observe(el.body, { attributes: true, attributeFilter: ['class'] });
    }

    el.root.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) { return; }
      /* v808 — 2D 드로어 바깥 딤을 누르면 접습니다 */
      if (t.closest('[data-ds-2d-close]')) {
        setHunt2dOpen(false);
        return;
      }
      /* v865 — 설정 불러오기·수동 복사 창: 바깥을 누르면 닫습니다 */
      if (t.id === 'ds-import') { closeImportModal(); return; }
      if (t.id === 'ds-export') { closeExportModal(); return; }
      /* v807 — 상단 고정 바·2D 드로어의 「🏹 2D」 토글: 고정 바 탭(결과로 이동)보다 먼저 처리합니다 */
      var tog2d = t.closest('[data-ds-2d-toggle]');
      if (tog2d) {
        e.preventDefault();
        e.stopPropagation();
        toggleHunt2d();
        return;
      }
      /* v55 — 고정 요약 바: 누르면 결과로, 상태 배지를 누르면 버티기 카드로 부드럽게 이동 */
      var chip = t.closest('[data-ds-chip]');
      if (chip) {
        e.stopPropagation();
        var csel = chip.getAttribute('data-ds-chip');
        if (csel === '#ds-result-sec' && S && S.mode === 'hunt') { csel = '#ds-hunt-out'; }
        var ct = document.querySelector(csel);
        if (ct) {
          if (ct.tagName === 'DETAILS') { ct.open = true; }
          var coff = el.sticky ? el.sticky.offsetHeight + 8 : 0;
          var ctop = ct.getBoundingClientRect().top - el.root.getBoundingClientRect().top + el.root.scrollTop - coff;
          if (typeof el.root.scrollTo === 'function') { el.root.scrollTo({ top: Math.max(0, ctop), behavior: 'smooth' }); }
          else { el.root.scrollTop = Math.max(0, ctop); }
        }
        return;
      }
      var stk = t.closest('[data-ds-sticky]');
      if (stk) {
        stickyJump(t.closest('[data-sticky-jump]') ? 'surv' : 'out');
        return;
      }
      /* ⑥/⑦ 모드 전환 — 계산기 6개 모드 모두 여기서 한 곳으로 처리합니다 */
      var md = t.closest('[data-calc-mode]');
      if (md) {
        var mk0 = md.getAttribute('data-calc-mode') || 'raid';
        var mk = CALC_MODES[mk0] ? mk0 : 'raid';
        if (viewMode !== mk) {
          setCalcMode(mk);
          /* v883 — 자사계산기로 들어올 때 2D 요약(버티기 판정·시간별 체력)을 다시 계산해 그립니다 */
          if (mk === 'hunt') { try { recompute(); } catch (eMode) {} }
          /* v51 — 모드가 바뀌면 결과 중간이 아니라 계산기 맨 위부터 보이게 합니다 */
          scrollDosulTop();
          global.setTimeout(scrollDosulTop, 60);
        }
        return;
      }
      /* 🏹 몹 체력 넣는 방식 — 사냥터 선택 ↔ 직접 입력 */
      var hmode = t.closest('[data-hunt-hpmode]');
      if (hmode) {
        var want = hmode.getAttribute('data-hunt-hpmode') === 'ground' ? 'ground' : 'hits';
        if (S.hunt.hpMode !== want) {
          S.hunt.hpMode = want;
          if (want === 'ground' && !(C.huntGround && C.huntGround(S.hunt.groundId || ''))) {
            S.hunt.groundId = HUNT_DEFAULT_GROUND;
          }
          huntCache.key = '';
          renderHuntForm();
          recompute();
          save();
        }
        return;
      }
      /* 🏹 사냥터 원터치 프리셋 · 계산 시간 */
      var hagg = t.closest('[data-hunt-aggro]');
      if (hagg) {
        var wantAgg = hagg.getAttribute('data-hunt-aggro') === 'aggro' ? 'aggro' : 'passive';
        if (S.hunt.aggroMode !== wantAgg) {
          S.hunt.aggroMode = wantAgg;
          huntCache.key = '';
          renderHuntForm();
          recompute();
          save();
        }
        return;
      }
      var ptb = t.closest('[data-potion-tier]');
      if (ptb) {
        /* v839 — 클라 자료 고정값 1~4단 중 선택. 회복량·쿨타임·가격은 고른 단계의 값으로 자동 채움 (다시 누르면 선택 해제) */
        var pst3 = potionState(), tn = Number(ptb.getAttribute('data-potion-tier')), tt = null;
        for (var ti = 0; ti < POTION_TIERS.length; ti++) { if (POTION_TIERS[ti].t === tn) { tt = POTION_TIERS[ti]; } }
        if (tt) {
          if (pst3.tier === tn) { pst3.tier = 0; pst3.amt = null; pst3.unit = 'hp'; pst3.cost = null; }
          else { pst3.tier = tn; pst3.unit = 'hp'; pst3.amt = tt.hp; pst3.cost = tt.cost; }
          var ptr = document.getElementById('ds-potion');
          if (ptr) {
            var tmp = document.createElement('div'); tmp.innerHTML = potionSectionHtml();
            ptr.parentNode.replaceChild(tmp.firstChild, ptr);
          }
          renderPotionRes(); save();
        }
        return;
      }
      var hcn = t.closest('[data-hunt-counter]');
      if (hcn) {
        var wantCn = hcn.getAttribute('data-hunt-counter') === 'avg' ? 'avg' : 'discrete';
        if (S.hunt.counterMode !== wantCn) {
          S.hunt.counterMode = wantCn;
          huntCache.key = '';
          renderHuntForm();
          recompute();
          save();
        }
        return;
      }
      var hq = t.closest('[data-hunt-preset]');
      if (hq) {
        var qk = hq.getAttribute('data-hunt-preset');
        var qq = HUNT_Q.filter(function (x) { return x.key === qk; })[0];
        if (qq) {
          S.hunt.maxMobs = qq.mobs;
          S.hunt.respawnSec = qq.respawn;
          huntCache.key = '';
          renderHuntForm();
          recompute();
        }
        return;
      }
      var hd = t.closest('[data-hunt-dur]');
      if (hd) {
        S.hunt.duration = Number(hd.getAttribute('data-hunt-dur')) || 1200;
        if (!S.mig) { S.mig = {}; }
        S.mig.dur20 = 1;
        huntCache.key = '';
        var hsegs = el.huntGround ? el.huntGround.querySelectorAll('[data-hunt-dur]') : [];
        for (var hi = 0; hi < hsegs.length; hi++) {
          hsegs[hi].classList.toggle('is-on', Number(hsegs[hi].getAttribute('data-hunt-dur')) === S.hunt.duration);
        }
        renderHuntOut();
        save();
        /* v883 — 1D 계산 시간을 바꾸면 2D 판정 시간도 같은 값으로 맞춥니다 */
        if (global.YM_HUNT2D && global.YM_HUNT2D.sync) { global.YM_HUNT2D.sync(); }
        return;
      }
      var preset = t.closest('[data-preset]');
      if (preset) {
        var p = C.presets().filter(function (x) { return x.id === preset.getAttribute('data-preset'); })[0];
        if (p) {
          S.slots = p.slots.slice(0, 8);
          S.castOrder = [];
          S.opt = null;
          renderPresets(); renderSlots(); renderSin(); renderOrder(); renderEnhance(); renderTune(); recompute();
        }
        return;
      }
      var sdRes = t.closest('[data-sdmg-reset]');
      if (sdRes) {
        /* 계열 도술 피해 한 칸 초기화 — 그 칸만 0으로 */
        var rk = sdRes.getAttribute('data-sdmg-reset');
        if (S.styleDmgPct) { delete S.styleDmgPct[rk]; }
        var rcell = sdRes.closest('[data-sdmg-cell]');
        if (rcell) {
          rcell.classList.remove('is-set');
          var rin = rcell.querySelector('[data-sdmg]');
          if (rin) { rin.value = ''; }
        }
        S.opt = null;
        updateTuneSum();
        recomputeSoon();
        return;
      }
      var act = t.closest('[data-act]');
      if (act) {
        var a = act.getAttribute('data-act');
        if (a === 'clear') {
          S.slots = [null, null, null, null, null, null, null, null];
          S.castOrder = [];
          S.opt = null;
          renderPresets(); renderSlots(); renderSin(); renderOrder(); renderEnhance(); renderTune(); recompute();
        } else if (a === 'picker-close') {
          closePicker();
        } else if (a === 'reset-ov') {
          S.override = {};
          renderTune(); recompute();
        } else if (a === 'trans-reset') {
          S.trans = {};
          S.tr6 = {};
          S.opt = null;
          renderEnhance(); recompute();
        } else if (a === 'optimize') {
          S.opt = C.optimize(config(), act.getAttribute('data-mode') || 'dps');
          renderResult();
        } else if (a === 'shared-more') {
          SH.expanded = !SH.expanded;
          renderShared();
        } else if (a === 'share-open') {
          openShare();
        } else if (a === 'share-cancel') {
          closeShare();
        } else if (a === 'share-save') {
          saveShare();
        } else if (a === 'settings-copy') {
          copySettings();
        } else if (a === 'settings-import-open') {
          openImportModal();
        } else if (a === 'import-cancel') {
          closeImportModal();
        } else if (a === 'import-apply') {
          applyImportFromText();
        } else if (a === 'export-cancel') {
          closeExportModal();
        } else if (a === 'export-select') {
          if (el.exportText) {
            el.exportText.focus();
            el.exportText.select();
            try { el.exportText.setSelectionRange(0, el.exportText.value.length); } catch (e) {}
          }
        } else if (a === 'apply-opt') {
          if (S.opt && S.opt.ok && Array.isArray(S.opt.castOrder)) {
            /* 장착 8칸은 그대로 — 사용 순서만 바꿉니다 */
            S.castOrder = S.opt.castOrder.slice();
            S.opt = null;
            renderOrder(); recompute();
          }
        }
        return;
      }
      var mv = t.closest('[data-mv]');
      if (mv) {
        moveSlot(Number(mv.getAttribute('data-slot')), mv.getAttribute('data-mv') === 'up' ? -1 : 1);
        return;
      }
      var opick = t.closest('[data-ord-pick]');
      if (opick) {
        var oid = Number(opick.getAttribute('data-ord-pick'));
        ordSel = (ordSel === oid) ? null : oid;
        renderOrder();
        return;
      }
      var omv = t.closest('[data-omv]');
      if (omv) {
        moveOrder(omv.getAttribute('data-ord'), omv.getAttribute('data-omv') === 'up' ? -1 : 1);
        return;
      }
      var enhSet = t.closest('[data-enh-set]');
      if (enhSet) {
        var parts2 = enhSet.getAttribute('data-enh-set').split(':');
        S.enhance[parts2[0]] = Number(parts2[1]) || 0;
        S.opt = null;
        renderEnhance(); recompute();
        return;
      }
      /* v822 — 도술 돌파 0~6돌 칩 */
      var transSet = t.closest('[data-trans-set]');
      if (transSet) {
        var tsp = transSet.getAttribute('data-trans-set').split(':');
        var tid = Number(tsp[0]);
        var tn = Math.max(0, Math.min(10, Number(tsp[1]) || 0));
        S.trans[tid] = tn;
        S.opt = null;
        renderEnhance(); recompute();
        return;
      }
      var slot = t.closest('[data-slot]');
      if (slot && !t.closest('.ds-slot__move')) {
        openPicker(Number(slot.getAttribute('data-slot')));
        return;
      }
      var pickBtn = t.closest('[data-pick]');
      if (pickBtn) {
        var val = pickBtn.getAttribute('data-pick');
        pick(val ? Number(val) : null);
        return;
      }
      var loadBtn = t.closest('[data-load]');
      if (loadBtn) {
        loadBuild(findShared(loadBtn.getAttribute('data-load')));
        return;
      }
      var delBtn = t.closest('[data-del]');
      if (delBtn) {
        deleteShared(delBtn.getAttribute('data-del'));
        return;
      }
      var pst = t.closest('[data-pstyle]');
      if (pst) {
        S.picker.style = pst.getAttribute('data-pstyle');
        renderPickerFilters(); renderPickerList();
        return;
      }
      var seg = t.closest('[data-duration]');
      if (seg) {
        setDuration(seg.getAttribute('data-duration'));
        return;
      }
      var qseg = t.closest('[data-quick-duration]');
      if (qseg) {
        setDuration(qseg.getAttribute('data-quick-duration'));
        return;
      }
      var cm = t.closest('[data-castmode]');
      if (cm) {
        S.castMode = cm.getAttribute('data-castmode');
        S.opt = null;
        renderTune(); recompute();
        return;
      }
    });

    /* 고정 요약 바 — 키보드(Enter · Space)로도 결과로 이동 */
    el.root.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') { return; }
      if (!e.target || e.target.id !== 'ds-sticky') { return; }
      e.preventDefault();
      stickyJump('out');
    });

    el.root.addEventListener('input', function (e) {
      var t = e.target;
      if (!t) { return; }
      /* 💊 물약 비교 입력 — 위 계산은 건드리지 않고 아래 그래프만 다시 그립니다 (v74) */
      var pk = t.getAttribute && t.getAttribute('data-potion');
      if (pk) {
        /* v839 — 남은 입력 칸은 「자동 복용 체력 % 이하」 하나입니다 */
        var pst = potionState();
        if (pk === 'belowPct') {
          var pv = Number(t.value);
          if (String(t.value).trim() === '') { pst.belowPct = null; }
          else if (isFinite(pv) && pv >= 0) { pst.belowPct = pv; }
        }
        if (potionTimer) { clearTimeout(potionTimer); }
        potionTimer = setTimeout(function () { potionTimer = null; renderPotionRes(); }, 250);
        save();
        return;
      }
      /* 🏹 사냥터 조건 입력 */
      var hk = t.getAttribute && t.getAttribute('data-hunt');
      if (hk) {
        var hv = Number(t.value);
        if (hk === 'dodge' || hk === 'dodgeAcc') {
          /* v68 — 빈칸은 「모름(null)」 · 명시한 0은 실제 값 */
          S.hunt[hk] = String(t.value).trim() === '' ? null : (isFinite(hv) ? hv : S.hunt[hk]);
          huntCache.key = '';
        } else if (isFinite(hv)) { S.hunt[hk] = hv; huntCache.key = ''; }
        /* v813 — 2 스펙 값이 바뀌면 평타·치명타·몹 1방·몇 방 줄을 한 번에 다시 그립니다 */
        updateHuntSpecLines();
        if (el.huntHint) { el.huntHint.textContent = huntHintText(S.hunt); }
        recomputeSoon();
        return;
      }
      if (t.id === 'ds-picker-q') {
        S.picker.q = t.value;
        renderPickerList();
        return;
      }
      if (t.hasAttribute && t.hasAttribute('data-sdmg-all')) {
        S.allDosulDmgPct = t.value === '' ? 0 : clampPct(t.value);
        S.opt = null;
        updateTuneSum();
        recomputeSoon();
        return;
      }
      var sdKey = t.getAttribute && t.getAttribute('data-sdmg');
      if (sdKey) {
        if (!S.styleDmgPct) { S.styleDmgPct = {}; }
        if (t.value === '') { delete S.styleDmgPct[sdKey]; }
        else {
          var sv = clampPct(t.value);
          if (sv > 0) { S.styleDmgPct[sdKey] = sv; } else { delete S.styleDmgPct[sdKey]; }
        }
        var sdCell = t.closest ? t.closest('[data-sdmg-cell]') : null;
        if (sdCell) { sdCell.classList.toggle('is-set', !!S.styleDmgPct[sdKey]); }
        S.opt = null;
        updateTuneSum();
        recomputeSoon();
        return;
      }
      var dmKey = t.getAttribute && t.getAttribute('data-dmg');
      if (dmKey) {
        if (!S.dmgIn || typeof S.dmgIn !== 'object') { S.dmgIn = {}; }
        if (dmKey === 'style') {
          S.dmgIn.style = t.value || '';
          save();
          recomputeSoon();
          return;
        }
        var dmv = Number(t.value);
        S.dmgIn[dmKey] = (t.value === '' || !isFinite(dmv) || dmv < 0) ? 0 : dmv;
        save();
        refreshDmgOut();
        return;
      }
      var ov = t.getAttribute && t.getAttribute('data-ov');
      if (ov) {
        var id = Number(t.getAttribute('data-id'));
        var v = Number(t.value);
        if (!S.override[id]) { S.override[id] = {}; }
        if (isFinite(v) && v > 0) { S.override[id][ov] = v; } else { delete S.override[id][ov]; }
        if (!Object.keys(S.override[id]).length) { delete S.override[id]; }
        S.opt = null;
        recomputeSoon();
        return;
      }
      var enhKey = t.getAttribute && t.getAttribute('data-enh');
      if (enhKey) {
        S.enhance[enhKey] = Math.max(0, Math.round(Number(t.value) || 0));
        S.opt = null;
        updateEnhReadout();
        recomputeSoon();
        return;
      }
      var trKey = t.getAttribute && t.getAttribute('data-trans');
      if (trKey) {
        S.trans[Number(trKey)] = Math.max(0, Math.min(10, Math.round(Number(t.value) || 0)));
        S.opt = null;
        updateEnhReadout();
        recomputeSoon();
        return;
      }
      var auto = t.getAttribute && t.getAttribute('data-auto');
      if (auto) {
        var av = Number(t.value);
        if (!isFinite(av)) { return; }
        if (auto === 'interval' && av >= 0.1) { S.autoInterval = av; }
        if (auto === 'coeff' && av >= 0) { S.autoCoeff = av; }
        if (auto === 'gap' && av >= 0) { S.gap = av; }
        S.opt = null;
        recomputeSoon();
      }
    });

    el.root.addEventListener('change', function (e) {
      var t = e.target;
      if (!t) { return; }
      /* 🏹 사냥터 고르기 — 고르면 그 사냥터 몹 체력으로 다시 계산합니다 */
      var hg = t.getAttribute && t.getAttribute('data-hunt-ground');
      if (hg) {
        S.hunt.groundId = t.value || '';
        huntCache.key = '';
        renderHuntForm();
        recompute();
        save();
        return;
      }
      /* v828 — 무기(기본 공격 계수) 바꾸기 */
      var hw = t.getAttribute && t.getAttribute('data-hunt-weapon');
      if (hw) {
        S.hunt.weapon = t.value || 'staff';
        /* v833 — 체크 표시(선택된 칸 강조)를 바로 갱신 */
        var wsel = t.closest ? t.closest('.ds-hunt__wsel') : null;
        if (wsel) {
          var wls = wsel.querySelectorAll('.ds-hunt__wchk');
          for (var wi = 0; wi < wls.length; wi += 1) {
            wls[wi].classList.toggle('is-on', !!(wls[wi].querySelector('input:checked')));
          }
        }
        huntCache.key = '';
        updateHuntSpecLines();
        recomputeSoon();
        save();
        return;
      }
      /* 🏹 사냥터 조건 — 칸을 벗어날 때 범위로 다듬습니다 */
      var hck = t.getAttribute && t.getAttribute('data-hunt');
      if (hck) {
        /* v68 — 회피·정확도는 빈칸이면 「모름(null)」으로 지우고 범위 다듬기를 건너뜁니다 */
        if ((hck === 'dodge' || hck === 'dodgeAcc') && String(t.value).trim() === '') {
          S.hunt[hck] = null;
          t.value = '';
          huntCache.key = '';
          updateHuntSpecLines();
          if (el.huntHint) { el.huntHint.textContent = huntHintText(S.hunt); }
          recompute();
          return;
        }
        var lim = { killHits: [0.5, 2000], maxMobs: [1, 60], respawnSec: [0.5, 120],
          critHit: [0, 1000000], critRes: [0, 100000], critDmgPct: [0, 500], dodge: [0, 1000000], dodgeAcc: [0, 100000], autoCoeff: [10, 3000], autoInterval: [0.1, 3],
          maxHp: [0, 100000000], mobDmg: [0, 100000000], mobAtkInterval: [0.2, 30],
          myDef: [0, 100000000], dmgReducePct: [0, 100],
          dmgUpPct: [0, 1000], penPct: [0, 100], moveSpeedPct: [0, 500],
          attrHumanPct: [0, 1000], attrDemonicPct: [0, 1000], attrBestialPct: [0, 1000], attrAberrantPct: [0, 1000], attrSpectralPct: [0, 1000],
          healAtPct: [0, 100], myAtk: [0, 1000000000],
          myAutoDmg: [0, 100000000], hpRegen: [0, 100000000] };
        var rg = lim[hck] || [0, 1000000];
        var vv = Number(t.value);
        if (!isFinite(vv)) { vv = S.hunt[hck]; }
        if (hck === 'maxMobs') { vv = Math.round(vv); }
        vv = Math.max(rg[0], Math.min(rg[1], vv));
        S.hunt[hck] = vv;
        t.value = num(vv, 2);
        huntCache.key = '';
        updateHuntSpecLines();
        if (el.huntHint) {
          el.huntHint.textContent = huntHintText(S.hunt);
        }
        recompute();
        return;
      }
      var chId = t.getAttribute && t.getAttribute('data-chain');
      if (chId) {
        if (t.checked) { delete S.chain[chId]; } else { S.chain[chId] = false; }
        S.opt = null;
        renderSlots();
        recompute();
        return;
      }
      var tr6 = t.getAttribute && t.getAttribute('data-tr6');
      if (tr6) {
        /* v864 — 6돌파 옵션은 체크박스 없이 항상 자동 적용. 옛 화면·캐시에서 들어온 클릭은 무시합니다 */
        return;
      }
      var tg = t.getAttribute && t.getAttribute('data-toggle');
      if (tg) {
        var parts = tg.split(':');
        var key = parts[0];
        var id = parts[1];
        var arr = S.toggles[key] || [];
        if (t.checked) {
          if (arr.indexOf(id) < 0) { arr.push(id); }
        } else {
          arr = arr.filter(function (x) { return x !== id; });
        }
        S.toggles[key] = arr;
        S.opt = null;
        recompute();
        return;
      }
      /* 디버프 보조 토글 — 파티가 걸어 주는 것으로 보고 전투 내내 켜 둡니다 */
      var db = t.getAttribute && t.getAttribute('data-debuff');
      if (db) {
        if (!S.debuffOn) { S.debuffOn = {}; }
        if (t.checked) { S.debuffOn[db] = true; }
        else { delete S.debuffOn[db]; }
        S.opt = null;
        recompute();
        return;
      }
      var opt = t.getAttribute && t.getAttribute('data-opt');
      if (opt) {
        if (opt === 'chargeFull') { S.chargeFull = t.checked; }
        if (opt === 'ultFirst') { S.ultFirst = t.checked; }
        S.opt = null;
        recompute();
        return;
      }
      if (t.getAttribute && (t.getAttribute('data-enh') || t.getAttribute('data-trans'))) {
        renderEnhance();
        recompute();
      }
    });

    global.addEventListener('keydown', function (e) {
      if (!opened || e.key !== 'Escape') { return; }
      if (el.shareBox && !el.shareBox.hidden) { closeShare(); return; }
      if (el.importBox && !el.importBox.hidden) { closeImportModal(); return; }
      if (el.exportBox && !el.exportBox.hidden) { closeExportModal(); return; }
      if (el.picker && !el.picker.hidden) { closePicker(); return; }
      if (hunt2dOpen) { setHunt2dOpen(false); }
    });
  }

  /* ---------------------------------------------------------
     열기 · 닫기
     --------------------------------------------------------- */
  function grabDom() {
    el.root = document.getElementById('screen-dosul');
    el.body = document.getElementById('dosul-body');
    el.close = null;
  }

  /* v808 — 섹션 번호 배지.
     자사계산기: 1 사냥터 → 2 스펙 → 3 도술(3-1~3-4) → 4 결과 (2D 드로어는 본문 밖 오버레이라 번호가 없습니다)
     단일 보스 DPS(raid): 예전 그대로 1~4 (프리셋·공유·장착·순서) · 결과 6 */
  function setNum(sel, txt) {
    var n = document.querySelector(sel);
    if (n && n.textContent !== txt) { n.textContent = txt; }
  }
  function applySectionNums() {
    var hunt = viewMode === 'hunt';
    if (hunt) {
      setNum('#ds-hunt-ground-num', '1');
      setNum('#ds-hunt-spec-num', '2');
      setNum('#ds-dosul-group-num', '3');
      setNum('#ds-presets-num', '3-1');
      setNum('#ds-shared-num', '3-2');
      setNum('#ds-slots-num', '3-3');
      setNum('#ds-order-num', '3-4');
      setNum('#ds-enhance-num', '3-5');
      setNum('#ds-result-num', '4');
      setNum('#ds-hunt-num', '4');
    } else {
      setNum('#ds-presets-num', '1');
      setNum('#ds-shared-num', '2');
      setNum('#ds-slots-num', '3');
      setNum('#ds-order-num', '4');
      setNum('#ds-enhance-num', '5');
      setNum('#ds-result-num', '6');
      setNum('#ds-hunt-num', '6');
    }
  }

  /* v808 — 🏹 2D 자사 시뮬레이션 오버레이 드로어
     · 상단 고정 바 바로 아래(top = 고정 바 아랫변)에 fixed 로 떠서 본문을 밀지 않습니다.
     · 폭은 화면(#screen-dosul) 안쪽 폭에 맞추고, 남은 높이(--ds-h2d-maxh) 안에서 자체 스크롤합니다.
     · 열고 닫을 때 스크롤을 건드리지 않아 1 사냥터·2 스펙·3 도술·4 결과의 위치가 그대로입니다. */
  function positionHunt2dDrawer() {
    if (!el.body || !el.root || !el.sticky) { return; }
    var st = el.sticky.getBoundingClientRect();
    var sc = el.root.getBoundingClientRect();
    var top = Math.max(0, Math.round(st.bottom));
    var maxh = Math.max(180, Math.floor(sc.bottom - top - 10));
    el.body.style.setProperty('--ds-h2d-top', top + 'px');
    el.body.style.setProperty('--ds-h2d-left', Math.round(sc.left) + 'px');
    el.body.style.setProperty('--ds-h2d-w', Math.round(sc.width) + 'px');
    el.body.style.setProperty('--ds-h2d-maxh', maxh + 'px');
  }
  function closeOtherOverlaysFor2d() {
    /* 한쪽을 열면 다른 쪽 오버레이는 자동으로 닫습니다 — 도술 고르기 · 공유 창 · 사냥터 수익의 몹 상세 · 펼쳐 둔 details */
    if (el.shareBox && !el.shareBox.hidden) { closeShare(); }
    if (el.importBox && !el.importBox.hidden) { closeImportModal(); }
    if (el.exportBox && !el.exportBox.hidden) { closeExportModal(); }
    if (el.picker && !el.picker.hidden) { closePicker(); }
    var mobs = document.querySelectorAll('.hp-mobm');
    for (var i = 0; i < mobs.length; i++) { if (mobs[i].parentNode) { mobs[i].parentNode.removeChild(mobs[i]); } }
    if (el.body) {
      var dts = el.body.querySelectorAll('details[open]');
      for (var j = 0; j < dts.length; j++) {
        if (!dts[j].closest('#ds-hunt2d-sec')) { dts[j].open = false; }
      }
    }
  }
  function syncHunt2dSize() {
    if (!global.YM_HUNT2D || !global.YM_HUNT2D.sync) { return; }
    global.YM_HUNT2D.sync();
    /* 숨김 상태에서 그렸다면 첫 동기화 때 다시 만들고, 레이아웃이 잡힌 뒤 한 번 더 크기를 잡습니다 */
    global.setTimeout(function () { if (global.YM_HUNT2D && global.YM_HUNT2D.sync) { global.YM_HUNT2D.sync(); } }, 140);
  }
  function setHunt2dOpen(on, delay) {
    if (!S || S.mode !== 'hunt' || (viewMode && viewMode !== 'hunt')) { return; }
    var want = !!on;
    if (hunt2dOpen === want) { return; }
    if (want && el.body && el.body.classList.contains('ds-page--profit')) { return; }
    hunt2dOpen = want;
    if (want) {
      closeOtherOverlaysFor2d();
      positionHunt2dDrawer();
    }
    applyMode();
    var go = function () {
      if (want) {
        positionHunt2dDrawer();
        syncHunt2dSize();
        /* v978 — V2.001(html.ui2 전용): 다시 펼칠 때마다 맨 위부터 보이게 스크롤 위치를 되돌립니다.
           (접혀 있어도 스크롤 칸의 위치가 남아, 다시 펼치면 맨 위 줄이 반쯤 잘려 보이던 문제) */
        if (global.document && global.document.documentElement.classList.contains('ui2')) {
          var h2dSc = global.document.getElementById('ds-h2d-scroll');
          if (h2dSc) { h2dSc.scrollTop = 0; }
        }
      }
    };
    if (delay) { global.setTimeout(go, delay); } else { go(); }
  }
  function toggleHunt2d() {
    if (!S) { return; }
    var wasProfit = !!(el.body && el.body.classList.contains('ds-page--profit'));
    if (wasProfit) {
      /* 「사냥터 수익」 화면에서 열면 자사계산기로 돌아와 펼칩니다 */
      var hb = el.body.querySelector('.ds-mode [data-calc-mode="hunt"]');
      if (hb) { hb.click(); }
    }
    if (S.mode !== 'hunt') { return; }
    if (wasProfit) {
      /* 사냥터 수익 화면이 바로 빠지도록 한 박자 뒤에 엽니다 */
      global.setTimeout(function () { setHunt2dOpen(true, 0); }, 80);
      return;
    }
    setHunt2dOpen(!hunt2dOpen, 0);
  }

  /* 화면 모드 — 6개 모드(단일 보스 DPS · 자사계산기 · 기만계산기 · 사냥터 수익 · 비경 수익 · 회피·치명타)
     · #dosul-body 에는 언제나 딱 한 개의 ds-page--<mode> 클래스만 붙습니다.
     · 어떤 섹션이 어느 모드에 보이는지는 css/style.css 끝의 v822 모드 격리 규칙이 정합니다. */
  function setCalcMode(mode) {
    if (!CALC_MODES[mode]) { mode = 'raid'; }
    viewMode = mode;
    if (mode !== 'hunt' && hunt2dOpen) { hunt2dOpen = false; }
    if (el.importBox && !el.importBox.hidden) { closeImportModal(); }
    if (el.exportBox && !el.exportBox.hidden) { closeExportModal(); }
    if (mode !== 'raid' && mode !== 'hunt') {
      if (el.shareBox && !el.shareBox.hidden) { closeShare(); }
      if (el.picker && !el.picker.hidden) { closePicker(); }
    }
    if (S) {
      if (mode === 'raid' || mode === 'hunt' || mode === 'kiman') {
        if (S.mode !== mode) { S.mode = mode; }
        save();
      }
    }
    applyMode();
  }

  function applyMode() {
    if (!el.body) { return; }
    if (!viewMode || !CALC_MODES[viewMode]) {
      viewMode = (S && (S.mode === 'hunt' || S.mode === 'kiman')) ? S.mode : 'raid';
    }
    var hunt = viewMode === 'hunt';
    var kiman = viewMode === 'kiman';
    el.body.classList.toggle('ds-page--hunt', hunt);
    el.body.classList.toggle('ds-page--raid', viewMode === 'raid');
    el.body.classList.toggle('ds-page--kiman', kiman);
    el.body.classList.toggle('ds-page--profit', viewMode === 'profit');
    el.body.classList.toggle('ds-page--bigyeong', viewMode === 'bigyeong');
    el.body.classList.toggle('ds-page--dodge', viewMode === 'dodge');
    el.body.classList.toggle('ds-2d-open', !!(hunt && hunt2dOpen));
    if (hunt && hunt2dOpen) { positionHunt2dDrawer(); }
    var btns = el.body.querySelectorAll('[data-calc-mode]');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-calc-mode') === viewMode;
      btns[i].classList.toggle('is-on', on);
      btns[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    applySectionNums();
    /* v55 — 모드에 맞는 고정 요약 바 */
    renderSticky();
    /* v805 — 2D 무대 캔버스 크기·표시를 모드 전환에 맞춥니다 */
    global.setTimeout(function () { if (global.YM_HUNT2D && global.YM_HUNT2D.sync) { global.YM_HUNT2D.sync(); } }, 60);
  }

  function renderAll() {
    renderPresets();
    renderSlots();
    renderSin();
    renderOrder();
    renderEnhance();
    renderTune();
    renderResult();
    renderHuntForm();
    applyMode();
    if (global.YM_HUNT2D && global.YM_HUNT2D.mount) { global.YM_HUNT2D.mount(); }
  }

  function open(options) {
    grabDom();
    if (!el.root || !el.body) { return; }
    var opts = options || {};
    if (!S) {
      try { syncHadLocalOnOpen = !!global.localStorage.getItem(SAVE_KEY); } catch (e) { syncHadLocalOnOpen = false; }
      S = load();
      save({ init: true });
    }
    if (!el.body.dataset.built) {
      buildShell();
      el.body.dataset.built = '1';
    }
    bind();
    API.live = !!opts.live;
    API.api = opts.api || null;
    API.nickname = opts.nickname || '';
    API.memberId = opts.memberId ? String(opts.memberId) : null;
    if (opts.toast) { el.onToast = opts.toast; }
    opened = true;
    syncBindGlobal();
    if (API.live && API.memberId && API.api && typeof API.api.settingsGet === 'function') {
      startSyncForMember(API.memberId);
    } else {
      /* 체험·비로그인 — 계정 자동 저장 없이 이 기기에만 */
      cancelSyncTimer();
      sync.memberId = null;
      sync.loadedFor = null;
      sync.pending = false;
      sync.status = 'off';
      renderSyncStatus();
    }
    renderAll();
    /* 탭을 열 때마다 공유 목록을 새로 읽습니다 (문파원이 방금 올린 조합도 바로 보이도록) */
    loadShared();
  }

  /* 화면(탭)이라 닫기는 없습니다 — 다른 탭으로 옮기면 그대로 두고 값만 저장합니다 */
  function close() {
    if (!S) { return; }
    closePicker();
    opened = false;
    save();
  }

  global.YM_DOSUL_UI = {
    open: open,
    mount: open,
    close: close,
    detachAccount: detachAccount,
    syncStatus: function () {
      return { status: sync.status, memberId: sync.memberId, loadedFor: sync.loadedFor, pending: !!sync.pending,
        unavailable: !!sync.unavailable, syncedHash: sync.syncedHash, error: sync.lastError || '' };
    },
    syncNow: function () { return sync.memberId ? flushSyncUpload(sync.memberId) : Promise.resolve(); },
    isOpen: function () { return !!opened; },
    state: function () { return S; },
    mode: function () { return viewMode; },
    setMode: function (m) { setCalcMode(m); return viewMode; },
    shared: function () { return { status: SH.status, items: SH.items, message: SH.message }; },
    refreshShared: loadShared,
    saveBuild: function () { openShare(); },
    simulate: function () { return C.simulate(config()); },
    setHuntDuration: function (d) {
      if (!S || !S.hunt) { return; }
      var n = Number(d) || 1200;
      S.hunt.duration = n;
      if (!S.mig) { S.mig = {}; }
      S.mig.dur20 = 1;
      huntCache.key = '';
      save();
      renderHuntGroundForm();
      recompute();
    },
    /* v883 — 2D 배경 계산(긴 판정)이 끝났을 때 다시 그리기 */
    refreshHunt2d: function () {
      if (S && S.mode === 'hunt' && el.hunt) { renderHuntOut(); }
      else { renderSticky(); }
    },
    /* v868 — 자사 범위(5~30m · 1m 단위)를 바꿉니다. ym.dosul.v1(hunt.autoRangeM)에 저장 → 복사/불러오기·계정 자동 저장 그대로 호환 */
    setHuntAutoRangeM: function (m) {
      if (!S || !S.hunt) { return; }
      var n = huntAutoRangeM(m);
      if (Number(S.hunt.autoRangeM) === n) { return n; }
      S.hunt.autoRangeM = n;
      huntCache.key = '';
      recompute();
      return n;
    },
    reset: function () {
      S = defaults();
      renderAll();
      save();
    }
  };
})(window);

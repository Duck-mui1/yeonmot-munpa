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
  var EPS = 1e-7;
  var VIEW_M = 22;              /* 화면 가로 = 22m (사냥 구역 반지름 10m가 들어오게) */
  var ZONE_R = 10.0;
  var BASE_COEFF = 54.5;        /* 평타 1타 계수 % (자사계산기 고정값) */
  var DEFAULT_PLAYER_SPEED = 3.4; /* m/s — 자사계산기에 값이 없어 2D 기본값 (옛 시안 3.4 유지) */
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
  var ui = { stage: 35, speed: 1, duration: 180, running: false, acc: 0, lastTs: 0, raf: 0, resultAt: -99, sig: '' };
  var sim = null;
  var cssW = 350, cssH = 350, DPR = 1, M = 16;

  function loadUi() {
    try {
      var o = JSON.parse(global.localStorage.getItem(SAVE_KEY) || '{}');
      if (o && o.stage >= 1 && o.stage <= 112) { ui.stage = o.stage; }
      if (o && [60, 180, 1200].indexOf(Number(o.duration)) >= 0) { ui.duration = Number(o.duration); }
      if (o && [1, 2, 5, 10].indexOf(Number(o.speed)) >= 0) { ui.speed = Number(o.speed); }
    } catch (e) {}
  }
  function saveUi() { try { global.localStorage.setItem(SAVE_KEY, JSON.stringify({ stage: ui.stage, speed: ui.speed, duration: ui.duration })); } catch (e) {} }

  /* ---------- 설정 읽기 ---------- */
  function readSettings(S) {
    var h = (S && S.hunt) || {};
    var st = stageByNum(ui.stage);
    var num_ = function (v, d) { v = Number(v); return isFinite(v) ? v : d; };
    var myAtk = num_(h.myAtk, 0) || num_((S && S.dmgIn && S.dmgIn.atk), 0);
    var myAutoDmg = num_(h.myAutoDmg, 0);
    var critHit = num_(h.critHit, 0);
    var critDmgPct = num_(h.critDmgPct, 20);
    var normalPct = clamp(num_(h.normalMobDmgPct, 0), 0, 1000);
    var autoInterval = clamp(num_(h.autoInterval, 0.6) || 0.6, 0.1, 3);
    var maxHp = num_(h.maxHp, 0);
    var mobDmgInput = num_(h.mobDmg, 0);
    var mobDmgDerived = Math.round(st[2] * 0.1);  /* 클라 PvE 보정 0.1과 같은 비율 — 근사 */
    var mobDmg = mobDmgInput > 0 ? mobDmgInput : mobDmgDerived;
    var dodge = (h.dodge === null || h.dodge === undefined || h.dodge === '') ? null : Number(h.dodge);
    var dodgePct = 0;
    if (dodge != null && isFinite(dodge) && st[4] > 0) {
      dodgePct = clamp((1 - 1.8 * st[4] / (st[4] + dodge)) * 100, 0, 100.1);
    }
    var critPct = clamp((critHit - st[5]) * 0.1, 0, 80); /* (치명타 적중 − 단계 몹 치명타 저항) × 0.1, 최대 80% */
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
    /* 피해 단위: 클라 확정식 = 공격력 × 계수 × PvE 보정 0.1 × 공격력/(공격력+방어) (PvE AttackExponent 1 · DiffExponent 1)
       · myAutoDmg(내 기본 평타 데미지)를 적었으면 그 값을 평타(계수 54.5%) 기준으로 삼아 계수 비례로 환산 —
         자사계산기와 같은 「평타 1방 = 54.5%」 기준입니다. */
    var def = Math.max(1, num_(st[3], 1));
    var coeffUnit;
    if (myAutoDmg > 0) { coeffUnit = myAutoDmg / BASE_COEFF; }
    else if (myAtk > 0) { coeffUnit = myAtk * 0.1 * (myAtk / (myAtk + def)) / 100; }
    else if (myAutoDmg > 0) { coeffUnit = myAutoDmg / BASE_COEFF; }
    else { coeffUnit = 0; }
    if (myAtk <= 0 && myAutoDmg > 0) { myAtk = Math.round(myAutoDmg * 100 / (0.1 * BASE_COEFF)); }
    return {
      stage: st[0], mobHp: st[1], mobAtk: st[2], mobDef: def, mobHit: st[4], mobCritRes: st[5], mobSpeed: num_(st[6], 300) / 100,
      spawnCount: st[7], areaCount: st[8], zoneR: st[9], names: st[10],
      respawn: clamp(num_(h.respawnSec, 5) || 5, 0.5, 120),
      myAtk: myAtk, myAutoDmg: myAutoDmg, coeffUnit: coeffUnit,
      critHit: critHit, critPct: critPct, critDmgPct: critDmgPct, critMult: Math.max(1.1, 1 + critDmgPct / 100),
      normalPct: normalPct, normalMult: 1 + normalPct / 100,
      autoInterval: autoInterval,
      maxHp: maxHp, hpRegen: Math.max(0, num_(h.hpRegen, 0)),
      healAtPct: clamp(num_(h.healAtPct, 70), 0, 99),
      mobDmg: mobDmg, mobDmgInput: mobDmgInput, mobDmgDerived: mobDmgDerived,
      mobAtkInterval: clamp(num_(h.mobAtkInterval, 2) || 2, 0.2, 30),
      aggroMode: h.aggroMode === 'aggro' ? 'aggro' : 'passive',
      counterMode: h.counterMode === 'avg' ? 'avg' : 'discrete',
      dodge: dodge, dodgePct: dodgePct,
      potion: (potionAmt > 0 && potionBelow > 0) ? { amt: potionAmt, unit: potionUnit, belowPct: potionBelow, tier: num_(potion.tier, 0) } : null,
      duration: ui.duration,
      playerSpeed: DEFAULT_PLAYER_SPEED, basicRange: DEFAULT_BASIC_RANGE,
      slots: (S && S.slots) || [], toggles: (S && S.toggles) || {}, enhance: (S && S.enhance) || {},
      trans: (S && S.trans) || {}, tr6: (S && S.tr6) || {}, chain: (S && S.chain) || {},
      allDosulDmgPct: num_((S && S.allDosulDmgPct), 0), styleDmgPct: (S && S.styleDmgPct) || {},
      cdReducePct: num_((S && S.cdReducePct), 0), castOrder: (S && S.castOrder) || []
    };
  }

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
          if (st.key === 'snipe' && t.id === 'quiver') { fx.quiver = 0.45; }
          var f = t.fx || {};
          for (var k in f) { if (Object.prototype.hasOwnProperty.call(f, k)) { fx[k] = (fx[k] || 0) + f[k]; } }
        });
      });
    } catch (e) {}
    return { fx: fx, togglesOn: togglesOn };
  }

  function buildEntries(S, set) {
    var activeSin = {};
    try { (C && C.sinStyles ? C.sinStyles(S.slots) : []).forEach(function (x) { activeSin[x.key] = true; }); } catch (e) {}
    var fxPack = syncFx(S, activeSin);
    var fx = fxPack.fx;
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
      var tr = { dmgPct: 0, cdSec: 0, d6: 0, extra: 0, step: 0, t6on: false, aura: 0, t6: '' };
      try { tr = (C && C.transInfo ? C.transInfo(id, (S.trans && S.trans[id]) || 0, S.tr6 || {}) : null) || tr; } catch (e) {}
      var sixOn = !!(d.sp && (tr.step || 0) >= 6);
      var trDmg = (tr.dmgPct || 0) + (tr.d6 || 0) + (tr.extra || 0);
      var styleMul = 1 + (fx.dmg || 0);
      if (sk.k === 'ult') { styleMul *= (1 + (fx.ultDmg || 0)); }
      if (sk.st === 'snipe' && sk.k !== 'ult' && fx.quiver) { styleMul *= (1 + fx.quiver); }
      var gearPct = (set.allDosulDmgPct || 0) + (Number((S.styleDmgPct || {})[sk.st]) || 0);
      var gearMul = 1 + clamp(gearPct, -99, 500) / 100;
      var sinMul = (d.sin && activeSin[d.sin[0]]) ? d.sin[1] : 1;
      var cd = Math.max(d.cd * 0.1, d.cd - (tr.cdSec || 0)) * (1 - clamp(set.cdReducePct, 0, 60) / 100) * (1 - (fx.cdPct || 0));
      if (sk.k === 'ult') { cd = Math.max(0.5, cd - (fx.ultCd || 0)); }
      var mult = (1 + enhPct / 100) * (1 + trDmg / 100) * styleMul * gearMul * sinMul * (d.sp ? 1 : 1);
      var hg = (sixOn && d.hg6) ? d.hg6 : (d.hg || []);
      var aoe = (sixOn && d.a6) ? d.a6 : (d.a || null);
      var e = {
        id: id, name: sk.n || '', st: sk.st, kind: sk.k, sp: !!d.sp, six: sixOn,
        ct: Math.max(0.0001, d.ct || 0), cd: cd, baseCd: d.cd, rng: d.rng, ar: d.ar || d.rng,
        hg: hg, aoe: aoe, w: d.w || null, cc: d.cc || null, deb: d.deb || null, db: d.db || null,
        mult: mult, enhLv: enhLv, enhPct: enhPct, transStep: tr.step || 0, transText: tr.t6 || '',
        readyAt: 0, chainOn: !(S.chain && S.chain[id] === false), hasHit: !!(hg && hg.length),
        aura: tr.aura || 0, focusD: tr.focusD || 0, isUlt: sk.k === 'ult'
      };
      /* 연계 도술 — 바로 이어서 */
      if (d.ch && d.ch[0]) {
        var cid = d.ch[0], cdta = D.skills[String(cid)] || null;
        var chg = (sixOn && d.ch[3]) ? d.ch[3] : d.ch[2];
        e.ch = { id: cid, name: skillName(cid) || ((sk.n || '') + ' 연계'), ct: Math.max(0.0001, d.ch[1] || 0.1), hg: chg || [], hg6: d.ch[3] || null,
          a: cdta ? (cdta.a || null) : null, a6: cdta ? (cdta.a6 || null) : null, cc: cdta ? (cdta.cc || null) : null, db: cdta ? (cdta.db || null) : null, window: d.ch[4] || 0 };
      }
      /* 회복 도술 — 자사계산기의 헌신 회복 공식 사용 */
      var plan = null;
      try { if (C && C.healPlan && set.myAtk > 0) { plan = C.healPlan(id, enhLv, set.myAtk); } } catch (err) { plan = null; }
      if (plan && plan.on) {
        plan = Object.assign({}, plan);
        if (fx.heartBuff) { plan.perTick = Math.round(plan.perTick * (1 + fx.heartBuff)); plan.total = Math.round(plan.total * (1 + fx.heartBuff)); plan.heart = true; }
        e.healPlan = plan; e.heal = true; heals.push(e);
      } else if (sk.k === 'heal') { e.heal = true; e.noHealMath = true; }
      entries.push(e);
    });
    return { entries: entries, heals: heals, fx: fx, activeSin: activeSin, togglesOn: fxPack.togglesOn, order: order };
  }

  /* ---------- 시뮬레이션 만들기 ---------- */
  function makeSim() {
    var S = getState();
    if (!S) { return null; }
    var set = readSettings(S);
    var built = buildEntries(S, set);
    var rng = (Math.imul(ui.stage, 2654435761) ^ 0x9e3779b9) >>> 0;
    var mobs = [];
    var n = Math.min(15, LAYOUT.length);
    for (var i = 0; i < n; i++) {
      var p = LAYOUT[(i + ui.stage) % LAYOUT.length] || LAYOUT[i];
      mobs.push({
        id: i, x: LAYOUT[i][0], y: LAYOUT[i][1], hp: set.mobHp, maxHp: set.mobHp, alive: true,
        aggro: set.aggroMode === 'aggro', firstHit: false, respawnAt: 0, ccUntil: 0, ccLabel: '',
        debNames: {}, dot: null, vulnUntil: 0, vulnPct: 0, attackAt: 0, type: i % 4
      });
    }
    var sim = {
      t: 0, steps: 0, rng: rng, set: set, entries: built.entries, heals: built.heals, fx: built.fx,
      togglesOn: built.togglesOn, activeSin: built.activeSin, order: built.order,
      player: { x: 0, y: 0, hp: set.maxHp, maxHp: set.maxHp },
      mobs: mobs, targetId: null, castingUntil: 0, castLabel: '', castStart: 0, castEntry: null,
      pending: [], zones: [], hots: [], nextBasic: 0, nextRegen: 5, potionReadyAt: 0,
      sin: { seq: 0, dmgBuffUntil: 0, valourUntil: 0, auraUntil: 0, forceCritUntil: 0, valourMul: 1, auraMul: 1 },
      finished: false, running: false, moving: false,
      fxList: [],
      stats: {
        kills: 0, killTimes: [], killLog: [], autoHits: 0, autoCrits: 0, autoDmg: 0, autoKills: 0,
        skillDmg: 0, skillKills: 0, dotDmg: 0, dotKills: 0, dotHits: 0,
        rows: {}, healCasts: 0, healed: 0, potionCasts: 0, potionHealed: 0,
        regenTicks: 0, regenTotal: 0, mobHits: 0, mobDodges: 0, dmgTaken: 0,
        hpMin: set.maxHp > 0 ? set.maxHp : 0, hpMinPct: set.maxHp > 0 ? 100 : null,
        diedAt: null, alcove: set.maxHp <= 0, hpAt: {}
      }
    };
    /* 용맹의 기운(1120060) — 공격력 +15%(0강)~+20%(50강), 10초 · 6돌 aura */
    sim.sin.valourMul = 1;
    sim.sin.auraMul = 1;
    var ve = null;
    for (var k = 0; k < built.entries.length; k++) { if (built.entries[k].id === 1120060) { ve = built.entries[k]; } }
    if (ve) {
      var lv = Math.min(50, ve.enhLv || 0);
      var atkPct = 0.15 + (0.20 - 0.15) * (lv / 50);
      if (ve.six) { atkPct = 0.15 + 0.001 * (lv - 1) - (lv >= 10 ? 0.001 : 0) + (lv >= 41 ? 0.001 : 0) + (lv >= 50 ? 0.001 : 0); }
      if (sim.fx.heartBuff) { atkPct *= (1 + sim.fx.heartBuff); }
      sim.sin.valourMul = 1 + atkPct;
      sim.sin.auraMul = 1 + ((ve.aura || 0) / 100 || (ve.six ? atkPct : 0));
      sim.valourInfo = { atkPct: atkPct, aura: ve.aura || 0, six: ve.six, enh: ve.enhLv };
    }
    sim.entries.forEach(function (e) { sim.stats.rows[e.id] = { id: e.id, name: e.name, st: e.st, casts: 0, hits: 0, crits: 0, dmg: 0, kills: 0, dot: 0 }; });
    sim.stats.rows['basic'] = { id: 'basic', name: '기본 공격', st: '', casts: 0, hits: 0, crits: 0, dmg: 0, kills: 0, dot: 0 };
    sim.stats.rows['dot'] = { id: 'dot', name: '지속 피해(도트)', st: '', casts: 0, hits: 0, crits: 0, dmg: 0, kills: 0, dot: 0 };
    sim.sig = settingsSig(set, built);
    ui.sig = sim.sig;
    return sim;
  }

  function settingsSig(set, built) {
    var parts = [ui.stage, ui.duration, set.myAtk, set.myAutoDmg, set.critPct, set.critDmgPct, set.normalPct, set.autoInterval,
      set.maxHp, set.hpRegen, set.healAtPct, set.mobDmg, set.mobAtkInterval, set.aggroMode, set.counterMode, set.dodgePct,
      JSON.stringify(set.potion), set.allDosulDmgPct, set.cdReducePct, JSON.stringify(set.styleDmgPct)];
    built.entries.forEach(function (e) { parts.push(e.id + ':' + e.mult.toFixed(4) + ':' + e.cd.toFixed(2) + ':' + (e.six ? 1 : 0) + ':' + (e.chainOn ? 1 : 0)); });
    parts.push(JSON.stringify(built.fx));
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
  function nearestAlive(px, py) {
    var best = null, bd = 1e9;
    for (var i = 0; i < sim.mobs.length; i++) { var m = sim.mobs[i]; if (!m.alive) { continue; } var d = Math.hypot(m.x - px, m.y - py); if (d < bd - 1e-9) { bd = d; best = m; } }
    return best;
  }
  function ensureTarget() {
    var m = sim.targetId != null ? mobById(sim.targetId) : null;
    if (m && m.alive) { return m; }
    m = nearestAlive(sim.player.x, sim.player.y);
    sim.targetId = m ? m.id : null;
    return m;
  }
  function dmgMulNow() {
    var s = sim.sin, T = sim.t, m = 1;
    if (T < s.valourUntil) { m *= s.valourMul; }
    if (T < s.auraUntil) { m *= s.auraMul; }
    if (T < s.dmgBuffUntil) { m *= (1 + (sim.fx.dmgBuff || 0)); }
    return m;
  }
  function vulnMul(m) { return (m.vulnUntil && sim.t < m.vulnUntil) ? (1 + (m.vulnPct || 0) / 100) : 1; }

  function healPlayer(amt) {
    var P = sim.player, st = sim.set;
    if (!(st.maxHp > 0) || !(amt > 0)) { return 0; }
    var before = P.hp; P.hp = Math.min(st.maxHp, P.hp + amt);
    var got = P.hp - before; sim.stats.healed += got; return got;
  }
  function hurtPlayer(amt) {
    var P = sim.player, st = sim.set;
    if (!(st.maxHp > 0)) { return; }
    sim.stats.dmgTaken += amt; P.hp = Math.max(0, P.hp - amt);
  }
  function mobAttack(m) {
    var st = sim.set;
    if (st.dodgePct > 0 && roll() * 100 < st.dodgePct) { sim.stats.mobDodges += 1; return; }
    sim.stats.mobHits += 1;
    hurtPlayer(st.mobDmg);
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
  function pickTargets(cx, cy, dx, dy, aoe, repeatCap) {
    var list = [];
    var i, m, d;
    if (!aoe) {
      var t = sim.targetId != null ? mobById(sim.targetId) : null;
      if (!t || !t.alive) { t = nearestAlive(cx, cy); }
      return t ? [t] : [];
    }
    if (aoe[0] === 'c') {
      var rx = cx, ry = cy;
      if (aoe[4]) { rx = sim.player.x + dx * aoe[4]; ry = sim.player.y + dy * aoe[4]; }
      for (i = 0; i < sim.mobs.length; i++) {
        m = sim.mobs[i]; if (!m.alive) { continue; }
        d = Math.hypot(m.x - rx, m.y - ry);
        if (d <= aoe[1] + 0.35) { list.push({ m: m, d: d - (m.id === sim.targetId ? 0.001 : 0) }); }
      }
    } else {
      var ox = sim.player.x + dx * (aoe[4] || 0), oy = sim.player.y + dy * (aoe[4] || 0);
      var halfL = (aoe[3] || 0) / 2, halfW = (aoe[2] || 0) / 2;
      for (i = 0; i < sim.mobs.length; i++) {
        m = sim.mobs[i]; if (!m.alive) { continue; }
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
    dmg = Math.max(1, Math.floor(dmg));
    m.hp -= dmg;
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
      if (row) { row.kills += 1; }
      if (rowKey === 'basic') { st.autoKills += 1; }
      else if (rowKey === 'dot') { st.dotKills += 1; }
      else { st.skillKills += 1; }
      if (sim.targetId === m.id) { sim.targetId = null; }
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
  }

  function procHit(e, isChain, ax, ay, dx, dy) {
    var st = sim.set, T = sim.t;
    var hg = isChain ? (e.ch ? e.ch.hg : null) : e.hg;
    if (!hg || !hg.length) { return; }
    var src = isChain && e.ch ? e.ch : e;
    var aoe = isChain && e.ch ? ((e.six && e.ch.a6) ? e.ch.a6 : e.ch.a) : e.aoe;
    var w = (!isChain && e.w) ? e.w : null;
    var targets = pickTargets(ax, ay, dx, dy, aoe, aoe && aoe[6] ? aoe[6] : 0);
    if (!targets.length) { return; }
    if (!isChain && w) { createZone(e, hg, ax, ay, dx, dy, targets); return; }
    var rowKey = src.id || e.id;
    if (!sim.stats.rows[rowKey]) { sim.stats.rows[rowKey] = { id: rowKey, name: src.name || skillName(rowKey) || '연계', st: e.st, casts: 0, hits: 0, crits: 0, dmg: 0, kills: 0, dot: 0 }; }
    if (!isChain) { sim.stats.rows[e.id].casts += 1; }
    var fall = 1;
    try { if (C && C.huntFalloffMul) { fall = C.huntFalloffMul(e.id, targets.length) || 1; } } catch (err) { fall = 1; }
    var dm = dmgMulNow(), mm = st.normalMult;
    for (var ti = 0; ti < targets.length; ti++) {
      var m = targets[ti];
      if (!m.alive) { continue; }
      applyDebuffs(isChain ? e.ch : e, m);
      var vm = vulnMul(m);
      for (var gi = 0; gi < hg.length; gi++) {
        var coeff = hg[gi][0], cnt = hg[gi][1] | 0;
        for (var hi = 0; hi < cnt; hi++) {
          if (!m.alive) { break; }
          var force = (src.id === 1010081 && T < sim.sin.forceCritUntil);
          var crit = force ? true : (roll() * 100 < st.critPct);
          var dmg = coeff * st.coeffUnit * e.mult * mm * dm * fall * vm * (crit ? st.critMult : 1);
          applyDamage(m, dmg, crit, rowKey, false);
        }
        if (!m.alive) { break; }
      }
    }
    sim.fxList.push({ k: 'hit', x: ax, y: ay, r: aoe ? (aoe[0] === 'c' ? aoe[1] : Math.max(aoe[2], aoe[3]) / 2) : 0.6, t: T, color: colorOf(e.st) });
    if (sim.fxList.length > 60) { sim.fxList.splice(0, sim.fxList.length - 60); }
  }

  function createZone(e, hg, ax, ay, dx, dy, targets) {
    var w = e.w;
    var dur = Math.max(0.2, (w[4] || 3000) / 1000);
    var totalHits = 0, sum = 0;
    for (var i = 0; i < hg.length; i++) { totalHits += hg[i][1]; sum += hg[i][0] * hg[i][1]; }
    if (totalHits <= 0) { return; }
    var perCoeff = sum / totalHits;
    var ticks = totalHits;
    var interval = dur / ticks;
    sim.stats.rows[e.id].casts += 1;
    var maxT = e.aoe && e.aoe[5] ? e.aoe[5] : 99;
    sim.zones.push({
      x: ax, y: ay, shape: w[0], r: w[1] || 0, w: w[2] || 0, l: w[3] || 0, max: maxT,
      start: sim.t, end: sim.t + dur, nextAt: sim.t + Math.min(interval, 0.25), interval: interval, left: ticks,
      coeff: perCoeff, e: e, color: colorOf(e.st), dx: dx, dy: dy
    });
  }
  function tickZone(z) {
    var e = z.e, st = sim.set, T = sim.t;
    var list = [];
    for (var i = 0; i < sim.mobs.length; i++) {
      var m = sim.mobs[i]; if (!m.alive) { continue; }
      var d = Math.hypot(m.x - z.x, m.y - z.y);
      var inz = z.shape === 'c' ? (d <= z.r + 0.35) : (Math.abs(m.x - z.x) <= (z.w / 2) + 0.35 && Math.abs(m.y - z.y) <= (z.l / 2) + 0.35);
      if (inz) { list.push({ m: m, d: d - (m.id === sim.targetId ? 0.001 : 0) }); }
    }
    list.sort(function (a, b) { return a.d - b.d; });
    var n = Math.min(list.length, z.max || 99);
    if (!n) { return; }
    var fall = 1;
    try { if (C && C.huntFalloffMul) { fall = C.huntFalloffMul(e.id, n) || 1; } } catch (err) { fall = 1; }
    var dm = dmgMulNow(), mm = st.normalMult;
    for (var k = 0; k < n; k++) {
      var m2 = list[k].m; if (!m2.alive) { continue; }
      if (z.left === 0 || z.left === 1) { applyDebuffs(e, m2); }
      if (!m2.alive) { continue; }
      var crit = roll() * 100 < st.critPct;
      var dmg = z.coeff * st.coeffUnit * e.mult * mm * dm * fall * vulnMul(m2) * (crit ? st.critMult : 1);
      applyDamage(m2, dmg, crit, e.id, false);
    }
  }

  /* ---------- 시전 ---------- */
  function startCast(e, tgt, isHeal) {
    var T = sim.t, st = sim.set, P = sim.player;
    var ct = Math.max(0.0001, e.ct || 0);
    sim.castLabel = e.name; sim.castStart = T; sim.castEntry = e;
    if (isHeal) {
      e.readyAt = T + e.cd;
      sim.castingUntil = T + ct;
      sim.pending.push({ at: T + ct, fn: 'heal', e: e });
      return;
    }
    var half = false, reset = false;
    if (!e.isUlt) {
      sim.sin.seq += 1;
      if (sim.fx.halfCdEvery && sim.sin.seq % sim.fx.halfCdEvery === 0) { half = true; }
      if (sim.fx.resetEvery && sim.sin.seq % sim.fx.resetEvery === 0) { reset = true; }
      if (sim.fx.dmgBuffEvery && sim.sin.seq % sim.fx.dmgBuffEvery === 0) { sim.sin.dmgBuffUntil = T + (sim.fx.dmgBuffSec || 30); }
    }
    var cd = e.cd * (half ? 0.5 : 1);
    e.readyAt = T + cd;
    var ax = tgt ? tgt.x : P.x, ay = tgt ? tgt.y : P.y;
    var ddx = ax - P.x, ddy = ay - P.y, dl = Math.hypot(ddx, ddy) || 1;
    var dx = ddx / dl, dy = ddy / dl;
    sim.castingUntil = T + ct;
    sim.pending.push({ at: T + ct, fn: 'hit', e: e, ax: ax, ay: ay, dx: dx, dy: dy });
    if (e.ch && e.chainOn) {
      var chct = Math.max(0.0001, e.ch.ct || 0.1);
      sim.castingUntil = T + ct + chct;
      sim.pending.push({ at: T + ct + chct, fn: 'chain', e: e, ax: ax, ay: ay, dx: dx, dy: dy });
    }
    if (reset) { sim.pending.push({ at: sim.castingUntil, fn: 'reset' }); }
    if (e.id === 1120060) { sim.pending.push({ at: T + ct, fn: 'valour' }); }
    if (e.id === 1010081 && e.six) { sim.pending.push({ at: T + ct, fn: 'forceCrit' }); }
  }

  function procPending(ev) {
    var T = sim.t, st = sim.set, P = sim.player;
    if (ev.fn === 'hit') {
      if (ev.e.id === 1010080 || (!ev.e.hasHit && !ev.e.ch)) { /* 버프/무피해 */ }
      procHit(ev.e, false, ev.ax, ev.ay, ev.dx, ev.dy);
    } else if (ev.fn === 'chain') {
      procHit(ev.e, true, ev.ax, ev.ay, ev.dx, ev.dy);
    } else if (ev.fn === 'heal') {
      var pl = ev.e.healPlan;
      if (!pl) { return; }
      sim.stats.healCasts += 1; sim.stats.rows[ev.e.id].casts += 1;
      if (pl.ticks > 1) {
        for (var i = 0; i < pl.ticks; i++) { sim.hots.push({ at: T + (pl.tickSec || 1) * (i + 1), amt: pl.perTick, id: ev.e.id }); }
        sim.hots.sort(function (a, b) { return a.at - b.at; });
      } else {
        healPlayer(pl.perTick);
      }
    } else if (ev.fn === 'reset') {
      for (var k = 0; k < sim.entries.length; k++) { var e2 = sim.entries[k]; if (!e2.isUlt) { e2.readyAt = Math.min(e2.readyAt, T); } }
    } else if (ev.fn === 'valour') {
      sim.sin.valourUntil = T + 10; sim.sin.auraUntil = T + 10;
    } else if (ev.fn === 'forceCrit') {
      sim.sin.forceCritUntil = T + 3;
    }
  }

  function basicAttack(tgt) {
    var st = sim.set, T = sim.t;
    sim.nextBasic = T + st.autoInterval;
    var crit = roll() * 100 < st.critPct;
    var dmg = BASE_COEFF * st.coeffUnit * st.normalMult * dmgMulNow() * vulnMul(tgt) * (crit ? st.critMult : 1);
    sim.stats.autoHits += 1;
    sim.stats.rows.basic.casts += 1;
    applyDamage(tgt, dmg, crit, 'basic', false);
    sim.fxList.push({ k: 'line', x0: sim.player.x, y0: sim.player.y, x1: tgt.x, y1: tgt.y, t: T, color: '#c8932d' });
  }

  function movePlayerToward(tx, ty, step) {
    var P = sim.player;
    var dx = tx - P.x, dy = ty - P.y, d = Math.hypot(dx, dy) || 1;
    if (step <= 0) { return; }
    var s = Math.min(step, d);
    var nx = P.x + dx / d * s, ny = P.y + dy / d * s;
    var rr = Math.hypot(nx, ny);
    if (rr > ZONE_R - 0.3) { nx = nx / rr * (ZONE_R - 0.3); ny = ny / rr * (ZONE_R - 0.3); }
    P.x = nx; P.y = ny;
  }

  function autoAct() {
    var T = sim.t, st = sim.set, P = sim.player;
    if (st.maxHp > 0 && P.hp <= 0) { return; }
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
    /* 4) 이동 — 사거리 밖이면 이동속도대로 접근 */
    var goal = isFinite(need) ? need : st.basicRange;
    var step = st.playerSpeed * TICK;
    if (dist > goal + 0.02) {
      var mv = Math.min(step, dist - goal);
      movePlayerToward(tgt.x, tgt.y, mv);
      sim.moving = true;
    } else { sim.moving = false; }
  }

  /* ---------- 한 tick ---------- */
  function stepSim() {
    if (!sim || sim.finished) { return; }
    sim.steps += 1; sim.t = sim.steps * TICK;
    var T = sim.t, st = sim.set, P = sim.player, i, m;

    /* 리스폰 */
    for (i = 0; i < sim.mobs.length; i++) {
      m = sim.mobs[i];
      if (!m.alive && T >= m.respawnAt - EPS && m.respawnAt > 0) {
        m.alive = true; m.hp = m.maxHp; m.aggro = st.aggroMode === 'aggro'; m.firstHit = false; m.ccUntil = 0; m.ccLabel = '';
        m.debNames = {}; m.dot = null; m.vulnUntil = 0; m.vulnPct = 0; m.attackAt = T;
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
        hurtPlayer(cnt * st.mobDmg * (1 - st.dodgePct / 100) / st.mobAtkInterval * TICK);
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
        if (sim.stats.diedAt == null) { sim.stats.diedAt = T; }
        sim.finished = true; sim.running = false; ui.running = false;
        return;
      }
      var hpPct = (P.hp / P.maxHp) * 100;
      if (hpPct < sim.stats.hpMinPct) { sim.stats.hpMinPct = hpPct; sim.stats.hpMin = P.hp; }
    }
    /* 자동사냥 행동 */
    autoAct();
    /* 종료 */
    if (T >= st.duration - EPS) { sim.finished = true; sim.running = false; ui.running = false; }
  }

  function skipSim(seconds) {
    if (!sim) { return; }
    if (sim.finished) { return; }
    var steps;
    if (seconds === 'end' || seconds == null) { steps = Math.ceil((sim.set.duration - sim.t) / TICK) + 2; }
    else { steps = Math.ceil(Number(seconds) / TICK); }
    steps = Math.min(steps, Math.ceil(sim.set.duration / TICK) + 2);
    for (var i = 0; i < steps; i++) {
      if (sim.finished) { break; }
      stepSim();
    }
    ui.acc = 0;
    ui.resultAt = -99;
    renderAll2d();
  }

  /* ---------- 결과 요약 ---------- */
  function verdictOf(sim) {
    var st = sim.stats, set = sim.set;
    if (set.maxHp <= 0) { return { key: 'off', label: '생존 계산 안 함', mark: '⚪', detail: '내 최대 체력 미입력' }; }
    if (st.diedAt != null) { return { key: 'danger', label: '위험', mark: '🔴', detail: num(st.diedAt, 1) + '초 사망' }; }
    var pct = st.hpMinPct != null ? st.hpMinPct : 100;
    if (pct < 35) { return { key: 'warn', label: '주의', mark: '🟡', detail: '최저 체력 ' + num(pct, 1) + '%' }; }
    return { key: 'safe', label: '여유', mark: '🟢', detail: num(set.duration, 0) + '초 생존 · 최저 ' + num(pct, 1) + '%' };
  }
  function summaryOf(sim) {
    var st = sim.stats, set = sim.set;
    var life = st.diedAt != null ? st.diedAt : sim.t;
    var mins = Math.max(life, 1e-6) / 60;
    var kpm = st.kills / mins;
    var totalDmg = st.autoDmg + st.skillDmg + st.dotDmg;
    return { kills: st.kills, kpm: kpm, life: life, totalDmg: totalDmg, verdict: verdictOf(sim) };
  }

  /* ---------- 그리기 ---------- */
  function resizeCanvas() {
    if (!cv) { return; }
    var r = cv.getBoundingClientRect();
    if (r.width < 10) { return; }
    cssW = r.width; cssH = r.height || r.width;
    DPR = Math.min(global.devicePixelRatio || 1, 3);
    cv.width = Math.round(cssW * DPR); cv.height = Math.round(cssH * DPR);
    M = cssW / VIEW_M;
  }
  function PX(x) { return cssW / 2 + x * M; }
  function PY(y) { return cssH / 2 + y * M; }

  function draw() {
    if (!ctx || !sim) { return; }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    var W = cssW, H = cssH, T = sim.t, set = sim.set, i;
    /* 바탕 */
    var bg = ctx.createRadialGradient(W * 0.5, H * 0.46, 10, W * 0.5, H * 0.5, W * 0.78);
    bg.addColorStop(0, '#fbf6e9'); bg.addColorStop(0.72, '#f1e8d2'); bg.addColorStop(1, '#e5d9bd');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    /* 옅은 격자 1m */
    ctx.strokeStyle = 'rgba(31,59,44,0.055)'; ctx.lineWidth = 1;
    for (i = -11; i <= 11; i++) {
      ctx.beginPath(); ctx.moveTo(PX(i) + 0.5, 0); ctx.lineTo(PX(i) + 0.5, H); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, PY(i) + 0.5); ctx.lineTo(W, PY(i) + 0.5); ctx.stroke();
    }
    /* 5m·10m 구역 */
    ctx.save();
    ctx.setLineDash([7, 4]); ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(47,107,79,0.55)';
    ctx.beginPath(); ctx.arc(PX(0), PY(0), 5 * M, 0, 6.2832); ctx.stroke();
    ctx.setLineDash([10, 6]); ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(190,118,52,0.7)';
    ctx.beginPath(); ctx.arc(PX(0), PY(0), ZONE_R * M, 0, 6.2832); ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '700 9px Pretendard,sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(47,107,79,0.75)'; ctx.fillText('5m', PX(0) + 5 * M * 0.72, PY(0) - 5 * M * 0.72);
    ctx.fillStyle = 'rgba(176,104,38,0.85)'; ctx.fillText('10m', PX(0) + 10 * M * 0.72, PY(0) - 10 * M * 0.72);
    ctx.restore();

    /* 지대(장판) */
    for (i = 0; i < sim.zones.length; i++) {
      var z = sim.zones[i], a = clamp((z.end - T) / 0.4, 0, 1);
      ctx.save(); ctx.globalAlpha = 0.20 + 0.08 * Math.sin(T * 6);
      ctx.fillStyle = z.color;
      ctx.beginPath();
      if (z.shape === 'c') { ctx.arc(PX(z.x), PY(z.y), z.r * M, 0, 6.2832); }
      else { ctx.rect(PX(z.x - z.w / 2), PY(z.y - z.l / 2), z.w * M, z.l * M); }
      ctx.fill();
      ctx.globalAlpha = 0.75; ctx.strokeStyle = z.color; ctx.lineWidth = 1.6; ctx.setLineDash([6, 4]); ctx.lineDashOffset = -T * 20; ctx.stroke();
      ctx.restore();
    }

    /* 타격 연출 */
    for (i = 0; i < sim.fxList.length; i++) {
      var f = sim.fxList[i], age = T - f.t;
      if (age > 0.32) { continue; }
      var k = 1 - age / 0.32;
      ctx.save(); ctx.globalAlpha = k * 0.75;
      if (f.k === 'hit') {
        ctx.strokeStyle = f.color; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(PX(f.x), PY(f.y), Math.max(6, f.r * M) * (0.55 + 0.45 * (1 - k)), 0, 6.2832); ctx.stroke();
      } else if (f.k === 'line') {
        ctx.strokeStyle = f.color; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(PX(f.x0), PY(f.y0)); ctx.lineTo(PX(f.x1), PY(f.y1)); ctx.stroke();
      }
      ctx.restore();
    }

    /* 몹 */
    for (i = 0; i < sim.mobs.length; i++) {
      var m = sim.mobs[i];
      if (!m.alive) {
        if (m.respawnAt > T) {
          ctx.save(); ctx.globalAlpha = 0.35; ctx.strokeStyle = '#8a7a5a'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.arc(PX(m.x), PY(m.y), 0.45 * M, 0, 6.2832); ctx.stroke(); ctx.restore();
        }
        continue;
      }
      var X = PX(m.x), Y = PY(m.y), R = Math.max(6.5, 0.5 * M);
      var isT = m.id === sim.targetId;
      /* 반격(어그로)·CC 표시 */
      if (isT) {
        ctx.save(); ctx.strokeStyle = '#c8402f'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(X, Y, R + 4.5, 0, 6.2832); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(X - R - 8, Y); ctx.lineTo(X - R - 2, Y); ctx.moveTo(X + R + 2, Y); ctx.lineTo(X + R + 8, Y);
        ctx.moveTo(X, Y - R - 8); ctx.lineTo(X, Y - R - 2); ctx.moveTo(X, Y + R + 2); ctx.lineTo(X, Y + R + 8); ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.fillStyle = MOB_COLORS[m.type % MOB_COLORS.length];
      ctx.strokeStyle = 'rgba(40,30,18,0.6)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(X, Y, R, 0, 6.2832); ctx.fill(); ctx.stroke();
      if (T < m.ccUntil) {
        ctx.strokeStyle = '#4aa3d8'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(X, Y, R + 2.5, 0, 6.2832); ctx.stroke();
      }
      if (m.aggro) { ctx.fillStyle = '#e0703a'; ctx.beginPath(); ctx.arc(X + R * 0.78, Y - R * 0.78, 2.4, 0, 6.2832); ctx.fill(); }
      /* 체력 바 */
      var bw = Math.max(20, R * 2.2), bh = 3.6, bx = X - bw / 2, by = Y - R - 11;
      ctx.fillStyle = 'rgba(31,40,30,0.28)'; ctx.fillRect(bx, by, bw, bh);
      var pct = clamp(m.hp / m.maxHp, 0, 1);
      ctx.fillStyle = pct > 0.5 ? '#4e9d5b' : (pct > 0.25 ? '#d39a37' : '#c0463e');
      ctx.fillRect(bx, by, bw * pct, bh);
      ctx.restore();
    }

    /* 캐릭터 */
    var P = sim.player, CX = PX(P.x), CY = PY(P.y), CR = Math.max(8, 0.55 * M);
    ctx.save();
    ctx.fillStyle = '#1f3b2c'; ctx.strokeStyle = '#f7f1df'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(CX, CY, CR, 0, 6.2832); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f7f1df'; ctx.font = '800 ' + Math.round(CR * 0.95) + 'px Pretendard,sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('나', CX, CY + 0.5);
    if (sim.moving) { ctx.strokeStyle = 'rgba(31,59,44,0.35)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(CX, CY, CR + 3 + ((T * 6) % 3), 0, 6.2832); ctx.stroke(); }
    ctx.restore();

    /* 시전 중 표시 */
    if (T < sim.castingUntil - EPS && sim.castEntry) {
      var e = sim.castEntry, span = Math.max(0.05, sim.castingUntil - sim.castStart);
      var pr = clamp((T - sim.castStart) / span, 0, 1);
      ctx.save(); ctx.strokeStyle = colorOf(e.st); ctx.lineWidth = 3; ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.arc(CX, CY, CR + 6, -Math.PI / 2, -Math.PI / 2 + 6.2832 * pr); ctx.stroke();
      ctx.fillStyle = 'rgba(31,59,44,0.9)'; ctx.font = '800 10px Pretendard,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(sim.castLabel + (e.ch && e.chainOn ? ' → ' + e.ch.name : ''), CX, CY - CR - 8);
      ctx.restore();
    }
  }

  /* ---------- HUD ---------- */
  function $(id) { return host ? host.querySelector('#' + id) : null; }
  function renderHud() {
    if (!sim) { return; }
    var sm = summaryOf(sim), st = sim.stats, set = sim.set, P = sim.player;
    var clock = $('h2d-clock'); if (clock) { clock.textContent = mmss(sim.t); }
    var kpm = $('h2d-kpm'); if (kpm) { kpm.textContent = num(sm.kpm, 1); }
    var kills = $('h2d-kills'); if (kills) { kills.textContent = String(st.kills); }
    var vs = $('h2d-verdict'), vc = $('h2d-verdictchip');
    if (vs) { vs.textContent = sm.verdict.mark + ' ' + sm.verdict.label; }
    if (vc) { vc.className = 'h2d-chip h2d-chip--v h2d-v--' + sm.verdict.key; }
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
      var t = sim.finished ? (st.diedAt != null ? '🔴 ' + num(st.diedAt, 1) + '초에 사망해 멈췄습니다' : '🏁 ' + num(set.duration, 0) + '초 판정 끝') : (ui.running ? '⏱ ' + ui.speed + '배속 진행 중' : (sim.t > 0 ? '⏸ 멈춤 — 이어서 누르면 계속' : '▶ 시작을 누르면 자동사냥이 돌아갑니다'));
      live.textContent = t;
    }
  }

  function renderStatic() {
    if (!host) { return; }
    var sel = $('h2d-stage');
    if (sel) {
      var opts = '';
      for (var i = 0; i < D.stages.length; i++) {
        var s = D.stages[i];
        opts += '<option value="' + s[0] + '"' + (s[0] === ui.stage ? ' selected' : '') + '>' + s[0] + '단계 · 체력 ' + fmt(s[1]) + ' · ' + esc(s[10][0]) + ' 외 ' + (s[10].length - 1) + '종</option>';
      }
      sel.innerHTML = opts;
    }
    var st = stageByNum(ui.stage);
    var info = $('h2d-stageinfo');
    if (info) {
      info.innerHTML = '이면 <b>' + st[0] + '단계</b> · 몹 <b>' + fmt(st[1]) + ' HP</b> · 공격력 <b>' + fmt(st[2]) + '</b> · 공격 정확도 <b>' + fmt(st[4]) + '</b> · 치명타 저항 <b>' + fmt(st[5]) + '</b> · 이동속도 <b>' + num(st[6] / 100, 1) + 'm/s</b> · 반경 10m에 15마리 (' + st[10].map(esc).join(', ') + ')';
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
    lines.push('<p>공격력 <b>' + (set.myAtk > 0 ? fmt(set.myAtk) : '–') + '</b> · 치명타 확률 <b>' + num(set.critPct, 1) + '%</b>(적중 ' + fmt(set.critHit) + ' − 저항 ' + fmt(set.mobCritRes) + ') · 치명타 피해 <b>+' + num(set.critDmgPct, 1) + '%</b> · 일반 요괴 추가 <b>+' + num(set.normalPct, 2) + '%</b> · 평타 <b>' + num(set.autoInterval, 2) + '초</b>마다 1방' + (set.myAutoDmg > 0 ? ' (기본 평타 ' + fmt(set.myAutoDmg) + ')' : '') + '</p>');
    lines.push('<p>평타 1타 <b>' + fmt(BASE_COEFF * set.coeffUnit * set.normalMult) + '</b> · 몹 1방 <b>' + fmt(set.mobDmg) + '</b>' + (set.mobDmgInput > 0 ? ' (자사계산기 입력값)' : ' (단계 몹 공격력 × 0.1 근사)') + ' · 공격 회피 빗나감 <b>' + num(set.dodgePct, 1) + '%</b> · 몹 공격 <b>' + num(set.mobAtkInterval, 1) + '초</b>마다 · ' + (set.aggroMode === 'aggro' ? '선공' : '비선공(때린 몹만)') + ' · ' + (set.counterMode === 'avg' ? '평균 차감' : '개별 반격') + '</p>');
    lines.push('<p>내 최대 체력 <b>' + (set.maxHp > 0 ? fmt(set.maxHp) : '미입력') + '</b> · 자연 회복 <b>' + fmt(set.hpRegen) + '</b>(5초마다) · 헌신 회복 발동 <b>' + num(set.healAtPct, 0) + '% 이하</b>' + (set.potion ? ' · 물약 ' + (set.potion.unit === 'hp' ? fmt(set.potion.amt) + ' HP' : num(set.potion.amt, 1) + '%') + ' (' + num(set.potion.belowPct, 0) + '% 이하 · 20초 쿨)' : ' · 물약 미설정') + '</p>');
    lines.push('<p>신식 <b>' + (sinNames.length ? sinNames.join(' · ') : '없음') + '</b>' + (togs.length ? ' — ' + esc(togs.join(' / ')) : '') + (sim.valourInfo ? ' · 용맹의 기운 +' + num(sim.valourInfo.atkPct * 100, 1) + '%(10초)' : '') + '</p>');
    /* 특별도술 6돌 체크 — 자사계산기 S.trans[id] 를 6/0 으로 바꿉니다 (같은 S 를 둘 다 씀) */
    var specials = es.filter(function (e) { return e.sp; });
    if (specials.length) {
      var sixHtml = specials.map(function (e) {
        return '<label class="h2d-sixi"><input type="checkbox" data-h2d-six="' + e.id + '"' + (e.six ? ' checked' : '') + '><span>' + esc(e.name) + ' <b>6돌</b></span></label>';
      }).join('');
      lines.push('<div class="h2d-six"><span>특별도술 6돌</span>' + sixHtml + '</div>');
    }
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

  function renderResult() {
    var box = $('h2d-res');
    if (!box || !sim) { return; }
    var st = sim.stats, set = sim.set, sm = summaryOf(sim), v = sm.verdict;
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
      if (st.diedAt != null) { surv.push('사망 <b>' + num(st.diedAt, 1) + '초</b>'); }
    }
    var pendingInfo = [];
    if (sim.t < set.duration && st.diedAt == null) { pendingInfo.push('진행 중 — 지금까지의 기록'); }
    if (set.duration > sm.life + 0.5 && st.diedAt == null) { pendingInfo.push('스킵하면 남은 ' + num(set.duration - sm.life, 0) + '초를 같은 tick으로 계산합니다'); }

    box.innerHTML = [
      '<div class="h2d-v h2d-v--' + v.key + '">',
      '  <div class="h2d-v__head"><span>버티기 판정</span><b>' + v.mark + ' ' + v.label + '</b><em>' + esc(v.detail) + '</em></div>',
      '  <div class="h2d-v__grid">',
      '    <div class="h2d-v__cell h2d-v__cell--main"><span>분당 처치 수</span><b>' + num(sm.kpm, 1) + '</b><em>마리/분</em></div>',
      '    <div class="h2d-v__cell"><span>누적 처치</span><b>' + fmt(st.kills) + '</b><em>마리</em></div>',
      '    <div class="h2d-v__cell"><span>최저 체력</span><b>' + (set.maxHp > 0 ? num(st.hpMinPct, 1) + '%' : '–') + '</b><em>' + (set.maxHp > 0 ? fmt(st.hpMin) + ' HP' : '미입력') + '</em></div>',
      '    <div class="h2d-v__cell"><span>총 피해</span><b>' + fmt(total) + '</b><em>' + (st.dotDmg ? '도트 ' + fmt(st.dotDmg) : 'HP') + '</em></div>',
      '  </div>',
      '  <p class="h2d-v__line">' + surv.join(' · ') + '</p>',
      '  <p class="h2d-v__line h2d-v__line--dim">' + (pendingInfo.join(' ') || '같은 tick 로직이라 30초·1분·3분 스킵과 끝까지 스킵도 결과가 같습니다.') + '</p>',
      '</div>',
      calcCompareLine(),
      '<div class="h2d-tbl"><div class="h2d-row h2d-row--head"><span class="h2d-row__n">도술 · 기본 공격</span><span class="h2d-row__h">타수</span><span class="h2d-row__d">피해</span><span class="h2d-row__k">처치</span><span></span></div>' + (rowsHtml || '<p class="h2d-empty">아직 타격 기록이 없습니다.</p>') + '</div>'
    ].join('');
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
      note.innerHTML = '<b>반영한 효과</b> — 강화·돌파 배율 · 장비 도술 피해(전체 +' + num(set.allDosulDmgPct || 0, 1) + '%, 계열 별도) · 신식 토글 ' + (sim.togglesOn.length ? sim.togglesOn.length + '개' : '없음') +
        ' · 6돌 도술 ' + (sixList.length ? esc(sixList.join(', ')) : '없음') + ' · CC ' + ccTxt + '(몹 이동·공격 정지) · 수치 확인된 도트/받는 피해 증가 ' + dotTxt +
        ' · 용맹의 기운(공격력 +' + (sim.valourInfo ? num(sim.valourInfo.atkPct * 100, 1) : 0) + '% · 10초) · 헌신 회복·물약·자연 회복. ' +
        '<em>수치가 공개되지 않은 버프·디버프(이동속도 증가·받는 피해 감소·화상 피해량 등)는 추정하지 않고 상태만 기록/미반영했습니다.</em>';
    }
  }

  function renderAll2d() { renderHud(); renderResult(); }

  /* ---------- loop ---------- */
  function loop(ts) {
    ui.raf = global.requestAnimationFrame(loop);
    if (!host || !sim) { return; }
    if (!ui.lastTs) { ui.lastTs = ts; }
    var dt = Math.min(0.12, Math.max(0, (ts - ui.lastTs) / 1000));
    ui.lastTs = ts;
    if (ui.running && !sim.finished) {
      sim.running = true;
      ui.acc += dt * ui.speed;
      var n = 0;
      while (ui.acc >= TICK && n < 600 && !sim.finished) {
        stepSim(); ui.acc -= TICK; n += 1;
      }
      if (ui.acc > TICK * 4) { ui.acc = 0; }
    }
    draw(); renderHud();
    var now = ts / 1000;
    if (now - ui.resultAt > 0.45 || sim.finished) { ui.resultAt = now; renderResult(); }
    if (ui.running && sim.finished) { ui.running = false; renderResult(); renderHud(); }
  }

  /* ---------- 이벤트 ---------- */
  function bindEvents() {
    if (!host) { return; }
    host.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!t) { return; }
      var sp = t.getAttribute('data-speed');
      if (sp) { ui.speed = Number(sp) || 1; saveUi(); renderStatic(); return; }
      var du = t.getAttribute('data-dur');
      if (du) {
        ui.duration = Number(du) || 180; saveUi();
        resetSim(); renderStatic(); return;
      }
      var sk = t.getAttribute('data-skip');
      if (sk) {
        ui.lastTs = 0;
        if (sim && sim.finished) { resetSim(); }
        skipSim(sk === 'end' ? 'end' : Number(sk));
        return;
      }
      if (t.id === 'h2d-play') {
        if (!sim) { return; }
        if (sim.finished) { resetSim(); ui.running = true; ui.lastTs = 0; return; }
        ui.running = !ui.running; ui.lastTs = 0; sim.running = ui.running; renderHud(); return;
      }
      if (t.id === 'h2d-reset') { resetSim(); renderAll2d(); return; }
    });
    host.addEventListener('change', function (e) {
      var t = e.target;
      var sixId = t && t.getAttribute && t.getAttribute('data-h2d-six');
      if (sixId) {
        var S = getState(); if (!S) { return; }
        if (!S.trans || typeof S.trans !== 'object') { S.trans = {}; }
        var on = !!t.checked;
        var cur = Number(S.trans[sixId]) || 0;
        S.trans[sixId] = on ? Math.max(6, cur) : 0;
        /* 자사계산기 저장분에도 남기도록 localStorage 사본도 같이 맞춥니다 (dosul-ui 의 다음 save 때 S 가 통째로 저장됨) */
        try {
          var raw = JSON.parse(global.localStorage.getItem('ym.dosul.v1') || '{}');
          if (!raw.trans || typeof raw.trans !== 'object') { raw.trans = {}; }
          raw.trans[sixId] = S.trans[sixId];
          global.localStorage.setItem('ym.dosul.v1', JSON.stringify(raw));
        } catch (err) {}
        resetSim();
        return;
      }
      if (t && t.id === 'h2d-stage') {
        var v = Number(t.value); if (v >= 1 && v <= 112) { ui.stage = v; saveUi(); resetSim(); renderStatic(); renderAll2d(); }
      }
    });
  }

  function buildDom() {
    host.innerHTML = [
      '<div class="h2d-top">',
      '  <label class="h2d-stage"><span>이면 단계</span><select id="h2d-stage" aria-label="이면 단계 고르기"></select></label>',
      '  <div class="h2d-btns"><button type="button" id="h2d-play" class="h2d-btn h2d-btn--main">▶ 시작</button>',
      '  <button type="button" id="h2d-reset" class="h2d-btn">↺ 초기화</button></div>',
      '</div>',
      '<p class="h2d-stageinfo" id="h2d-stageinfo"></p>',
      '<div class="h2d-ctl">',
      '  <div class="h2d-seglab"><span>배속</span><div class="h2d-seg" id="h2d-speed" role="group" aria-label="배속">',
      '    <button type="button" data-speed="1" class="is-on">×1</button><button type="button" data-speed="2">×2</button><button type="button" data-speed="5">×5</button><button type="button" data-speed="10">×10</button>',
      '  </div></div>',
      '  <div class="h2d-seglab"><span>판정 시간</span><div class="h2d-seg" id="h2d-dur" role="group" aria-label="판정 시간">',
      '    <button type="button" data-dur="60">1분</button><button type="button" data-dur="180" class="is-on">3분</button><button type="button" data-dur="1200">20분</button>',
      '  </div></div>',
      '</div>',
      '<div class="h2d-skip" id="h2d-skip" role="group" aria-label="시간 스킵"><span>⏩ 스킵</span>',
      '  <button type="button" data-skip="30">30초</button><button type="button" data-skip="60">1분</button><button type="button" data-skip="180">3분</button><button type="button" data-skip="end">끝까지</button>',
      '</div>',
      '<div class="h2d-hud">',
      '  <div class="h2d-chip"><span>경과</span><b id="h2d-clock">00:00</b></div>',
      '  <div class="h2d-chip h2d-chip--k"><span>분당 처치</span><b id="h2d-kpm">0.0</b><em>마리/분</em></div>',
      '  <div class="h2d-chip"><span>누적 처치</span><b id="h2d-kills">0</b></div>',
      '  <div class="h2d-chip h2d-chip--v h2d-v--safe" id="h2d-verdictchip"><span>버티기</span><b id="h2d-verdict">–</b></div>',
      '</div>',
      '<div class="h2d-hprow"><div class="h2d-hpbar"><i id="h2d-hpfill"></i></div><span id="h2d-hptxt">–</span></div>',
      '<canvas id="h2d-cv" class="h2d-cv" aria-label="2D 자사 시뮬레이터 무대"></canvas>',
      '<p class="h2d-live" id="h2d-live"></p>',
      '<div class="h2d-src" id="h2d-src"></div>',
      '<div class="h2d-res" id="h2d-res"></div>',
      '<p class="h2d-applied" id="h2d-applied"></p>'
    ].join('\n');
    cv = host.querySelector('#h2d-cv'); ctx = cv ? cv.getContext('2d') : null;
    bindEvents();
  }

  function resetSim() {
    ui.acc = 0; ui.running = false; ui.resultAt = -99;
    sim = makeSim();
    if (sim) { sim.running = false; }
    renderStatic(); renderSrc(); renderAll2d();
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
    var set = readSettings(S);
    var tmp = buildEntries(S, set);
    var sig = settingsSig(set, tmp);
    if (sig !== ui.sig) { resetSim(); }
    else { resizeCanvas(); }
  }

  global.YM_HUNT2D = { mount: mount, sync: sync, reset: resetSim, state: function () { return sim; }, skip: skipSim };

  /* 열 때 한 번 붙여 둡니다 (계산기 탭이 열리면 dosul-ui 가 YM_HUNT2D.mount() 를 부릅니다) */
})(window);

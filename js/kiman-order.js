/* =========================================================
   🎭 기만 순서 찾기 — 기만 신식 3회째 시전이 고른 도술에 걸리는 순서
   · 기만 신식(앱 규칙 v59): 궁극기를 뺀 시전 3회마다, 그 3회째로 쓴 도술 자신의
     이번 쿨타임이 50%가 됩니다. 연계 도술의 연계 재시전도 시전 횟수에 세고(v213),
     연계 시전 시간과 연계 도술 자신의 쿨(적힌 값)을 반영합니다. 이 계산기는 그 3회째가 「반드시 넣을 도술」 중
     하나에 걸리는 장착·사용 순서를 찾고, 고른 덱의 시전표를 보여 줍니다.
   · 도술 데이터(쿨·시전시간·돌파 쿨감)는 YM_DOSUL 의 것을 그대로 씁니다.
     쿨은 돌파만 줄이고(강화는 피해 계수에만 붙어 쿨에 영향이 없습니다),
     캐릭터 본인 스펙·장비 쿨감은 입력받지 않습니다.
   · 기만 궁극기(회전하는 칼날)는 3회 세기·쿨 절반에는 들지 않지만(준형님 확인 12/5), 쓰는 동안 시간이 가고(시전 시간) 자기 쿨이 따로 돕니다(v215).
     쓸 수 있는 순간에 다른 도술보다 우선순위가 앞서면 먼저 쓰고, 순서 찾기가 궁극기의 우선순위 자리도 함께 정합니다. 켜기/끄기 가능.
   · 가정: 이동/모션 시간 제외 · 시작 시 모든 도술 쿨 0 ·
     쿨이 돈 도술 중 사용 순서가 앞선 것부터 시전 · 평타·다른 신식 제외.
   ========================================================= */
(function (global) {
  'use strict';

  var DURATION = 600;          /* 계산 시간(초) */
  var EPS = 1e-9;
  var HALF_EVERY = 3;          /* 궁극기 제외 3회마다 */
  var FILL_STYLES = ['trickery', 'cataclysm'];   /* 나머지 칸 후보: 기만 · 파멸 일반 도술 */
  var NEED_TRICK = 3;          /* 기만 신식이 열리려면 기만 도술 3개 */
  var MAX_STEP = 10;
  var EXCLUDE_STYLES = ['sacrifice', 'will'];   /* 헌신·강인(회복·버프·방패) 도술은 후보에서 빼고 필수 칸에 직접 넣게 함 */

  function C() { return global.YM_DOSUL; }

  /* 연계기 정보 — u 재시전 횟수 · cast 연계 시전 시간 합 · w 연계를 이을 수 있는 시간(초) · cool 연계 도술 자신의 쿨(초)
     cool 설정: 'off' 쿨 없음 · 'listed' 연계 도술에 적힌 값(chain.cool) · 'stage1' 1단계 쿨과 같음(참고) */
  function chainX(sk, cd1, ccfg) {
    if (!sk.chain || !ccfg.on) { return null; }
    var u = Math.max(1, Math.round(Number(sk.chain.uses) || 1));
    var pc = (sk.chain.cast != null && sk.chain.cast > 0) ? sk.chain.cast : (sk.ct > 0 ? sk.ct : 0.1);
    var mode = ccfg.cool || 'listed';
    var cool = mode === 'off' ? 0 : (mode === 'stage1' ? cd1 : (Number(sk.chain.cool) || 0));
    return { u: u, cast: pc * u, w: Number(sk.chain.window) || 0, cool: cool };
  }

  /* 기만 궁극기 — 데이터의 기만 계열 궁극기(회전하는 칼날). 시전 시간·쿨은 데이터 값 그대로, 돌파 효과 없음 */
  function ultSkill() {
    var all = C().allSkills(), i;
    for (i = 0; i < all.length; i++) { if (all[i].k === 'ult' && all[i].st === 'trickery') { return all[i]; } }
    return null;
  }

  /* 돌파 단계를 반영한 쿨(초) — 앱 계산기와 같은 식(최대 기본의 90%까지 감소) */
  function cdOf(sk, step) {
    var tr = C().transInfo(sk.id, step, {});
    var base = sk.cd;
    return Math.max(base * 0.1, base - Math.min(base * 0.9, tr.cdSec || 0));
  }

  var SKMAP = null;
  function skillMap() {
    if (SKMAP) { return SKMAP; }
    var m = {};
    C().allSkills().forEach(function (s) { m[s.id] = s; });
    SKMAP = m;
    return m;
  }

  /* 한 덱·한 순서의 시전표 — casts 에 시전마다 { t, id, n(궁극기 제외 횟수), half, cd, used } 를 담습니다.
     반환 half 는 절반이 된 시전의 도술 id 목록(순서대로) */
  function run(order, cds, casts, duration) {
    var SK = skillMap();
    var len = order.length;
    var ready = new Array(len);
    var cdA = new Array(len);
    var ctA = new Array(len);
    var chReady = new Array(len);
    for (var q = 0; q < len; q++) {
      chReady[q] = 0;
      var s0 = SK[order[q]];
      ready[q] = 0;
      cdA[q] = cds[order[q]] != null ? cds[order[q]] : s0.cd;
      ctA[q] = s0.ct > 0 ? s0.ct : 0.1;
    }
    var t = 0;
    var n = 0;
    var half = [];
    var guard = 0;
    var dur = duration || DURATION;
    while (t < dur && guard < 60000) {
      guard += 1;
      var pick = -1;
      var next = Infinity;
      for (var i = 0; i < len; i++) {
        if (ready[i] <= t + EPS) { pick = i; break; }
        if (ready[i] < next) { next = ready[i]; }
      }
      if (pick === -1) {
        if (next === Infinity) { break; }
        t = next;
        continue;
      }
      /* 연계기 — 연계 재시전도 시전 횟수에 세고, 연계 도술 자신의 쿨이 안 돌았으면 윈도 안에서 기다렸다 씁니다.
         윈도를 넘기면 연계는 못 씁니다(횟수·시간 없음). 설정은 YM_CHAIN_COUNT */
      var sk = SK[order[pick]];
      if (sk.k === 'ult') {   /* 기만 궁극기 — 횟수·절반에 안 들고, 시전 시간만 시계에 넣고 자기 쿨(쓴 시점부터)이 돕니다 */
        ready[pick] = t + (cdA[pick] > 0.1 ? cdA[pick] : 0.1);
        if (casts) { casts.push({ t: t, id: order[pick], n: n, half: false, cd: cdA[pick], used: cdA[pick], chain: false, chainSkipped: false, ult: true }); }
        t += ctA[pick];
        continue;
      }
      var cc = global.YM_CHAIN_COUNT || { on: true, mid: 'self', cool: 'listed' };
      var cx = chainX(sk, cdA[pick], cc);
      var tUse = ctA[pick], extra = 0, chainSkipped = false;
      if (cx) {
        var cs = t + ctA[pick];
        if (chReady[pick] <= cs + cx.w + EPS) {
          var cst = Math.max(cs, chReady[pick]);
          tUse = (cst - t) + cx.cast;
          extra = cx.u;
          chReady[pick] = cst + cx.cool;
        } else { chainSkipped = true; }
      }
      var isHalf = false;
      for (var ci = 0; ci <= extra; ci++) {
        n += 1;
        if (n % HALF_EVERY === 0 && (ci === 0 || cc.mid === 'self')) { isHalf = true; }
      }
      var cd = cdA[pick];
      var used = cd * (isHalf ? 0.5 : 1);
      ready[pick] = t + (used > 0.1 ? used : 0.1);
      if (casts) { casts.push({ t: t, id: order[pick], n: n, half: isHalf, cd: cd, used: used, chain: extra > 0, chainSkipped: chainSkipped }); }
      if (isHalf) { half.push(order[pick]); }
      t += tUse;
    }
    return { half: half };
  }

  /* 평가 — 3회째 시전 중 필수 도술에 걸린 비율 */
  function evaluate(order, cds, must, dur, extra) {
    var r = run(order, cds, null, dur);
    var total = 0;
    var hit = 0;
    for (var i = 0; i < r.half.length; i++) {
      if (must.indexOf(r.half[i]) >= 0) { hit += 1; total += 1; }
      else if (!(extra && extra.indexOf(r.half[i]) >= 0)) { total += 1; }   /* 추가 포함 도술이 3회째여도 중립 */
    }
    return { total: total, hit: hit, ratio: total > 0 ? hit / total : 0 };
  }

  /* 전수 탐색 — 한 덱의 모든 사용 순서를 우선순위 관계를 늦게 정하는 방식으로 훑습니다.
     같은 순간에 쿨이 돈 도술이 여럿이면 그중 무엇이 먼저인지(=우선순위)를 그때 갈라서 보고,
     이미 정한 우선순위와 어긋나는 가지는 만들지 않습니다. 3회째가 필수 도술을 벗어난 횟수가
     maxMiss 를 넘으면 그 가지는 더 볼 필요가 없어 버립니다(정확성은 그대로). */
  function deckExact(ids, cds, cts, mustMask, maxMiss, dur, first, chxArr, midSelf, ultIdx, neutralMask) {
    neutralMask = neutralMask || 0;
    var len = ids.length, ALL = (1 << len) - 1;
    var found = 0, bestOrder = null, bestMiss = maxMiss + 1, bestHit = -1;
    var EPS = 1e-9;
    function rec(ready, t, n, beats, miss, hit) {
      var guard = 0;
      while (t < dur && guard++ < 5000) {
        var R = [], next = Infinity;
        if (ultIdx >= 0 && ready[ultIdx] <= t + EPS) {   /* 기만 궁극기 — 쓸 수 있으면 먼저 씁니다(탐색 중 가정). 위치는 결과마다 따로 다시 정합니다 */
          var ur = cast(ultIdx, ready, t, n, miss, hit);
          t = ur.t; continue;
        }
        for (var i = 0; i < len; i++) {
          if (i === ultIdx) { if (ready[i] < next) { next = ready[i]; } continue; }
          if (ready[i] <= t + EPS) { R.push(i); } else if (ready[i] < next) { next = ready[i]; }
        }
        if (!R.length) { if (next === Infinity) { break; } t = next; continue; }
        var cand = R;
        if (R.length > 1) {
          var rm = 0; for (var q = 0; q < R.length; q++) { rm |= 1 << R[q]; }
          cand = [];
          for (var c = 0; c < R.length; c++) {
            var x = R[c], ok = true;
            for (var y = 0; y < R.length; y++) { if (y !== c && (beats[R[y]] >> x) & 1) { ok = false; break; } }
            if (ok) { cand.push(x); }
          }
        }
        if (cand.length > 1) {
          for (var k = 0; k < cand.length; k++) {
            var xx = cand[k];
            var nb = beats.slice(), low = 0;
            for (var z = 0; z < R.length; z++) { if (R[z] !== xx) { low |= (1 << R[z]) | nb[R[z]]; } }
            nb[xx] |= low;
            for (var a = 0; a < len; a++) { if ((nb[a] >> xx) & 1) { nb[a] |= nb[xx]; } }
            castAndGo(xx, ready.slice(), t, n, nb, miss, hit);
          }
          return;
        }
        var pick = cand[0];
        var r = cast(pick, ready, t, n, miss, hit);
        if (r === null) { return; }
        t = r.t; n = r.n; miss = r.miss; hit = r.hit;
      }
      leaf(beats, miss, hit);
    }
    function cast(p, ready, t, n, miss, hit) {
      if (p === ultIdx) {   /* 기만 궁극기 — 횟수·절반에 안 들고, 시전 시간만 지나가며 자기 쿨이 돕니다 */
        ready[p] = t + (cds[p] > 0.1 ? cds[p] : 0.1);
        return { t: t + cts[p], n: n, miss: miss, hit: hit };
      }
      /* 연계기 — 연계 재시전도 시전 횟수에 세고, 연계 도술 자신의 쿨(ready[len+p])이 안 돌았으면
         윈도 안에서 기다렸다 쓰고, 윈도를 넘기면 연계는 못 씁니다(v213 · 연계 쿨 반영은 가설) */
      var cx = chxArr ? chxArr[p] : null;
      var tUse = cts[p], extra = 0;
      if (cx) {
        var cs = t + cts[p];
        var cr = ready[len + p];
        if (cr <= cs + cx.w + EPS) {
          var cst = Math.max(cs, cr);
          tUse = (cst - t) + cx.cast;
          extra = cx.u;
          ready[len + p] = cst + cx.cool;
        }
      }
      var half = false;
      for (var ci = 0; ci <= extra; ci++) {
        n += 1;
        if (n % 3 === 0 && (ci === 0 || midSelf)) { half = true; }
      }
      if (half) { if ((mustMask >> p) & 1) { hit += 1; } else if ((neutralMask >> p) & 1) { /* 추가 포함 도술 — 적중·빗나감에 안 셈 */ } else { miss += 1; if (miss > maxMiss) { return null; } } }
      var used = cds[p] * (half ? 0.5 : 1);
      ready[p] = t + (used > 0.1 ? used : 0.1);
      return { t: t + tUse, n: n, miss: miss, hit: hit };
    }
    function castAndGo(p, ready, t, n, beats, miss, hit) {
      var r = cast(p, ready, t, n, miss, hit);
      if (r === null) { return; }
      rec(ready, r.t, r.n, beats, r.miss, r.hit);
    }
    function leaf(beats, miss, hit) {
      if (hit + miss === 0) { return; }
      if (miss < bestMiss || (miss === bestMiss && hit > bestHit)) { bestMiss = miss; bestHit = hit; found = 0; bestOrder = null; }
      if (miss === bestMiss && hit === bestHit) {
        found += 1;
        if (!bestOrder) {
          var idx = []; for (var i = 0; i < len; i++) { idx.push(i); }
          var pc = function (m) { var c = 0; while (m) { c += m & 1; m >>= 1; } return c; };
          idx.sort(function (a, b) { if (a === ultIdx) { return -1; } if (b === ultIdx) { return 1; } return pc(beats[b]) - pc(beats[a]); });
          bestOrder = idx;
        }
      }
    }
    var rd = []; var bt = [];
    for (var i = 0; i < len; i++) { rd.push(0); bt.push(0); }
    for (var i2 = 0; i2 < len; i2++) { rd.push(0); }
    rec(rd, 0, 0, bt, 0, 0);
    return found ? { miss: bestMiss, hit: bestHit, order: bestOrder, behaviors: found } : null;
  }

  /* 단일/범위 — 도술의 최대 타격 대상 수가 1이면 단일, 2 이상이면 범위(돌파와 상관없이 같은 쪽) */
  function classOf(id) {
    var n = 1;
    try { n = Math.round(Number(C().huntTargets(id, 0)) || 1); } catch (e) { n = 1; }
    return n <= 1 ? 's' : 'r';
  }

  /* 나머지 칸 후보 풀 — 헌신·강인 도술은 늘 제외(쓰려면 필수 칸에 직접 넣기). 'all' 모든 도술(궁극기 제외) · 'single' 모든 기만 + 모든 단일 · 'range' 모든 기만 + 모든 범위.
     필수로 고른 도술은 단일/범위와 상관없이 그대로 쓰고, 풀에서는 빠집니다. */
  /* off: 체크를 푼 계열 키 목록(v214). 비어 있으면 모든 계열이 후보. 푼 계열의 도술은 후보에서 빠집니다. */
  function poolFor(mode, mustIds, off) {
    var stOff = (off && off.length) ? off : null;
    return C().allSkills().filter(function (s) {
      if (s.k === 'ult' || mustIds.indexOf(s.id) >= 0 || EXCLUDE_STYLES.indexOf(s.st) >= 0) { return false; }
      if (stOff && stOff.indexOf(s.st) >= 0) { return false; }
      if (mode === 'single') { return s.st === 'trickery' || classOf(s.id) === 's'; }
      if (mode === 'range') { return s.st === 'trickery' || classOf(s.id) === 'r'; }
      return true;
    }).map(function (s) { return s.id; });
  }

  /* 탐색 준비 — 후보 도술을 「돌파 후 쿨 · 시전시간 · 기만 여부 · 단일/범위」가 같은 것끼리 묶습니다.
     시뮬레이션이 읽는 값은 쿨과 시전시간뿐이라 같은 묶음끼리는 바꿔 써도 결과가 같고,
     덱은 「묶음별로 몇 개를 쓰는가」의 모든 경우로 셉니다(같은 결과를 도술 이름만 바꿔 되풀이하지 않음). */
  function prepare(mustIds, stepOf, poolMode, off, ultOn, extraIds) {
    var SK = skillMap();
    var must = mustIds.slice();
    var extra = (extraIds || []).filter(function (id) { return must.indexOf(id) < 0; });   /* 추가 포함 도술 — 덱에 넣되 3회째 적중·빗나감 계산에서는 빠집니다 */
    if (!must.length || must.length > 8) { return { ok: false, message: '반드시 넣을 도술을 1~8개 골라 주세요.' }; }
    if (must.length + extra.length > 8) { return { ok: false, message: '필수 도술과 추가 포함 도술을 합쳐 8개까지만 넣을 수 있어요.' }; }
    var pool = poolFor(poolMode || 'all', must.concat(extra), off);
    var need = 8 - must.length - extra.length;
    var haveTrick = must.concat(extra).filter(function (id) { return SK[id] && SK[id].st === 'trickery'; }).length;
    var needT = Math.max(0, NEED_TRICK - haveTrick);
    var cds = {}, cts = {}, chx = {};
    var ccfg = global.YM_CHAIN_COUNT || { on: true, mid: 'self', cool: 'listed' };
    must.concat(extra, pool).forEach(function (id) {
      cds[id] = cdOf(SK[id], stepOf[id] || 0);
      cts[id] = SK[id].ct > 0 ? SK[id].ct : 0.1;
      chx[id] = chainX(SK[id], cds[id], ccfg);
    });
    var ultId = null, us = ultOn ? ultSkill() : null;
    if (us) { ultId = us.id; cds[ultId] = us.cd; cts[ultId] = us.ct > 0 ? us.ct : 0.1; chx[ultId] = null; }
    var tricksN = pool.filter(function (id) { return SK[id].st === 'trickery'; }).length;
    if (needT > need) {
      return { ok: false, message: '기만 신식은 기본 1~5칸에 기만 도술 3개가 있어야 열립니다. 고른 도술에 기만이 ' + haveTrick + '개뿐인데 빈 칸이 ' + need + '칸이라 3개를 채울 수 없어요.' };
    }
    if (needT > tricksN) { return { ok: false, message: '채울 수 있는 기만 도술이 부족합니다.' }; }
    var byKey = {};
    pool.forEach(function (id) {
      var k = cds[id].toFixed(4) + '|' + cts[id] + '|c' + (chx[id] ? [chx[id].u, chx[id].cast, chx[id].w, chx[id].cool].join(',') : 0) + '|' + (SK[id].st === 'trickery' ? 'T' : '-') + '|' + classOf(id);
      (byKey[k] = byKey[k] || []).push(id);
    });
    var keys = Object.keys(byKey).sort();
    var types = keys.map(function (k) {
      var ids = byKey[k].slice().sort(function (x, y) { return x - y; });
      return { key: k, ids: ids, trick: SK[ids[0]].st === 'trickery', cls: classOf(ids[0]) };
    });
    var typeOf = {};
    types.forEach(function (t, i) { t.ids.forEach(function (id) { typeOf[id] = i; }); });
    /* 구성 수·덱 수 — 묶음별 개수 DP (기만 3개 조건 반영) */
    var T = types.length;
    var comp = [];  /* comp[n][t] = {c: 구성 수, d: 도술 조합 수} */
    var r, c0, t0;
    var cur = [];
    for (r = 0; r <= need; r++) { cur.push([]); for (t0 = 0; t0 <= needT; t0++) { cur[r].push({ c: 0, d: 0 }); } }
    cur[0][0] = { c: 1, d: 1 };
    function binom(n, k) { var v = 1; for (var q = 0; q < k; q++) { v = v * (n - q) / (q + 1); } return v; }
    for (var ti = 0; ti < T; ti++) {
      var nx = [];
      for (r = 0; r <= need; r++) { nx.push([]); for (t0 = 0; t0 <= needT; t0++) { nx[r].push({ c: 0, d: 0 }); } }
      var cap = types[ti].ids.length;
      for (r = 0; r <= need; r++) {
        for (t0 = 0; t0 <= needT; t0++) {
          var cv = cur[r][t0];
          if (!cv.c) { continue; }
          for (c0 = 0; c0 <= cap && r + c0 <= need; c0++) {
            var nt = Math.min(needT, t0 + (types[ti].trick ? c0 : 0));
            nx[r + c0][nt].c += cv.c;
            nx[r + c0][nt].d += cv.d * binom(cap, c0);
          }
        }
      }
      cur = nx;
    }
    return {
      ok: true, must: must, extra: extra, pool: pool, need: need, needT: needT, cds: cds, cts: cts, chx: chx, midSelf: ccfg.mid !== 'none', ultId: ultId,
      types: types, typeOf: typeOf, mode: poolMode || 'all',
      totalComps: cur[need][needT].c, totalDecks: cur[need][needT].d
    };
  }

  /* 한 덱 계산 — 다른 값에 기대지 않는 순수 함수(웹 워커에도 그대로 넣습니다).
     ids = 필수 + 채운 도술, cdMap/ctMap = 도술 id 별 돌파 후 쿨·시전시간. */
  function solveCore(ids, mustLen, cdMap, ctMap, maxMiss, chxMap, midSelf, ultId, extraLen) {
    var cds = ids.map(function (id) { return cdMap[id]; });
    var cts = ids.map(function (id) { return ctMap[id]; });
    var chx = chxMap ? ids.map(function (id) { return chxMap[id] || null; }) : null;
    var mm = 0;
    for (var i = 0; i < mustLen; i++) { mm |= 1 << i; }
    var nm = 0;
    for (var xi = mustLen; xi < mustLen + (extraLen || 0); xi++) { nm |= 1 << xi; }
    var ui = (ultId != null) ? ids.indexOf(ultId) : -1;
    var r = deckExact(ids, cds, cts, mm, maxMiss, DURATION, undefined, chx, midSelf, ui, nm);
    if (!r) { return null; }
    return { miss: r.miss, hits: r.hit, total: r.hit + r.miss, behaviors: r.behaviors, order: r.order.map(function (idx) { return ids[idx]; }) };
  }

  /* 구성 한 묶음(chunk) 계산 — 워커에도 그대로 넣는 순수 함수.
     chunk 의 한 항목 = [[묶음 번호, 개수], …] */
  function processChunk(task) {
    var out = [];
    for (var i = 0; i < task.chunk.length; i++) {
      var fill = [], comp = task.chunk[i];
      for (var j = 0; j < comp.length; j++) {
        var tids = task.typeIds[comp[j][0]];
        for (var q = 0; q < comp[j][1]; q++) { fill.push(tids[q]); }
      }
      var dk = task.must.concat(task.extra || [], fill);   /* 필수 뒤에 추가 도술: 적중 마스크는 앞 mustLen 칸만 봐서 추가 도술은 중립 */
      if (task.ultId != null) { dk.push(task.ultId); }
      var r = solveCore(dk, task.must.length, task.cds, task.cts, task.K, task.chx, task.midSelf, task.ultId, (task.extra || []).length);
      if (r) { r.fill = fill; r.comp = comp; out.push(r); }
    }
    return out;
  }

  /* 구성 나열 — 빈 칸 수만큼, 기만 도술이 필요한 수 이상이 되게 묶음별 개수를 정해 하나씩 내놓습니다(항상 같은 순서) */
  function makeEnumerator(prep) {
    var T = prep.types.length, need = prep.need, needT = prep.needT, i;
    var capSuf = new Array(T + 1), trSuf = new Array(T + 1);
    capSuf[T] = 0; trSuf[T] = 0;
    for (i = T - 1; i >= 0; i--) {
      capSuf[i] = capSuf[i + 1] + prep.types[i].ids.length;
      trSuf[i] = trSuf[i + 1] + (prep.types[i].trick ? prep.types[i].ids.length : 0);
    }
    function* gen(ti, left, tleft, cur) {
      if (left === 0) { if (tleft <= 0) { yield cur.slice(); } return; }
      if (ti >= T || capSuf[ti] < left || trSuf[ti] < tleft) { return; }
      var ty = prep.types[ti];
      for (var c = Math.min(left, ty.ids.length); c >= 0; c--) {
        if (c > 0) { cur.push([ti, c]); }
        yield* gen(ti + 1, left - c, Math.max(0, tleft - (ty.trick ? c : 0)), cur);
        if (c > 0) { cur.pop(); }
      }
    }
    var it = gen(0, need, needT, []);
    var done = false;
    return {
      next: function () { if (done) { return null; } var r = it.next(); if (r.done) { done = true; return null; } return r.value; }
    };
  }

  /* 웹 워커 — 구성 묶음을 여러 코어에서 동시에 계산하고, 끝나는 대로 결과를 돌려줍니다 */
  var WORKER_URL = null;
  function workerUrl() {
    if (WORKER_URL) { return WORKER_URL; }
    var src = 'var DURATION = ' + DURATION + ';\n' + deckExact.toString() + '\n' + solveCore.toString() + '\n' + processChunk.toString() + '\n' +
      'onmessage = function (e) { postMessage({ id: e.data.id, out: processChunk(e.data) }); };';
    WORKER_URL = global.URL.createObjectURL(new global.Blob([src], { type: 'text/javascript' }));
    return WORKER_URL;
  }

  /* 전수 탐색 — 후보 풀에서 빈 칸을 채우는 모든 구성 × 각 구성의 모든 사용 순서.
     빗나감 0회(매번 걸림)부터 보고, 없으면 1회, 2회… 순으로 넓힙니다(최대 3회).
     한 번에 hooks.budgetMs(기본 30초)만 돌리고, 끝나지 않으면 확인한 범위를 알려 주며 멈춥니다. 돌려받은 controller.resume() 으로 이어서 합니다.
     hooks.progress · hooks.partial(찾은 목록) · hooks.cancelled() · hooks.workers(false 면 워커 안 씀) · hooks.nWorkers */
  var CHUNK = 6;   /* v295: 120 → 6. 빗나감 1회 이상 단계는 구성 하나가 0.1초 넘게 걸려, 120개 묶음이면 폰에서 한 묶음이 1분을 넘겨 중단·30초 제한이 안 먹었음 */
  function exactSearch(mustIds, stepOf, poolMode, hooks, done) {
    var prep = prepare(mustIds, stepOf, poolMode, hooks && hooks.styles, hooks && hooks.ult, hooks && hooks.extra);
    if (!prep.ok) { done(prep); return null; }
    hooks = hooks || {};
    var maxK = hooks.maxMiss != null ? hooks.maxMiss : Math.max(3, Math.round(3 * DURATION / 180));
    var K = 0, found = [], checked = [], en = makeEnumerator(prep), processed = 0;
    var requeue = [], inflight = {}, seq = 0, usedMs = 0;
    var workers = [], segStart = 0, budget = 90000, ended = false, running = false, watch = null;
    var useWorkers = !!(global.Worker && global.Blob && global.URL && global.URL.createObjectURL && hooks.workers !== false && prep.totalComps >= 300);
    var nW = hooks.nWorkers || Math.max(1, Math.min(6, (global.navigator && global.navigator.hardwareConcurrency) || 2));
    var typeIds = prep.types.map(function (t) { return t.ids; });
    function killAll() { workers.forEach(function (w) { try { w.terminate(); } catch (e) { /* 이미 끝남 */ } }); workers = []; }
    function nextChunk() {
      if (requeue.length) { return requeue.shift(); }
      var arr = [], c;
      while (arr.length < CHUNK && (c = en.next()) !== null) { arr.push(c); }
      return arr.length ? arr : null;
    }
    function result(extra) {
      var r = {
        ok: true, prep: prep, cds: prep.cds, list: found, miss: found.length ? found[0].miss : null,
        checkedK: checked.slice(), K: K, processed: processed, totalComps: prep.totalComps, totalDecks: prep.totalDecks,
        ms: usedMs, workers: useWorkers ? nW : 0, complete: false, canResume: false, stopped: ''
      };
      for (var k in extra) { r[k] = extra[k]; }
      return r;
    }
    function bestOnly() {
      var m = Infinity;
      found.forEach(function (x) { if (x.miss < m) { m = x.miss; } });
      found = found.filter(function (x) { return x.miss === m; });
    }
    function stopRun(extra) {
      if (ended && !running) { return; }
      running = false;
      if (watch) { clearInterval(watch); watch = null; }
      killAll();
      usedMs += Date.now() - segStart;
      Object.keys(inflight).forEach(function (id) { requeue.push(inflight[id]); });
      inflight = {};
      if (extra.complete) { ended = true; }
      bestOnly();
      done(result(extra));
    }
    function stageDone() {
      checked.push(K);
      if (found.length || K >= maxK) { stopRun({ complete: true }); return; }
      K += 1; found = []; en = makeEnumerator(prep); processed = 0; requeue = []; inflight = {};
      pump();
    }
    function onChunk(id, chunk, out) {
      if (!inflight[id]) { return; }
      delete inflight[id];
      processed += chunk.length;
      if (out.length) { found = found.concat(out); }
    }
    function check() {
      if (hooks.progress) { hooks.progress({ K: K, done: processed, total: prep.totalComps, ms: usedMs + Date.now() - segStart }); }
      if (hooks.partial && found.length) { hooks.partial(found, K); }
      if (hooks.cancelled && hooks.cancelled()) { stopRun({ canResume: false, stopped: 'cancel' }); return true; }
      if (Date.now() - segStart > budget) { stopRun({ canResume: true, stopped: 'time' }); return true; }
      return false;
    }
    function taskOf(id, chunk) {
      return { id: id, K: K, must: prep.must, extra: prep.extra, cds: prep.cds, cts: prep.cts, chx: prep.chx, midSelf: prep.midSelf, ultId: prep.ultId, typeIds: typeIds, chunk: chunk };
    }
    function pumpThreads() {
      var open = nW, i;
      function feed(w) {
        var chunk = nextChunk();
        if (!chunk) { open -= 1; if (open === 0 && !Object.keys(inflight).length) { stageDone(); } return; }
        var id = ++seq;
        inflight[id] = chunk;
        w.postMessage(taskOf(id, chunk));
      }
      var stageK = K;
      for (i = 0; i < nW; i++) {
        var w;
        try { w = new global.Worker(workerUrl()); } catch (e) { w = null; }
        if (!w) { useWorkers = false; killAll(); inflight = {}; en = makeEnumerator(prep); processed = 0; requeue = []; found = []; pumpLocal(); return; }
        workers.push(w);
        (function (wk) {
          wk.onmessage = function (ev) {
            if (ended || !running || stageK !== K) { return; }
            var m = ev.data, chunk = inflight[m.id];
            if (chunk) { onChunk(m.id, chunk, m.out); }
            if (check()) { return; }
            feed(wk);
            if (open === 0 && !Object.keys(inflight).length && running && stageK === K) { /* 마지막 응답 뒤 */ stageDone(); }
          };
          wk.onerror = function () {
            if (ended || !running || stageK !== K) { return; }
            killAll(); useWorkers = false;
            Object.keys(inflight).forEach(function (id) { requeue.push(inflight[id]); });
            inflight = {};
            pumpLocal();
          };
        })(w);
      }
      workers.slice().forEach(function (w) { feed(w); });
    }
    function pumpLocal() {
      var stageK = K;
      function tick() {
        if (ended || !running || stageK !== K) { return; }
        var t0 = Date.now();
        while (Date.now() - t0 < 25) {
          var chunk = nextChunk();
          if (!chunk) { if (!Object.keys(inflight).length) { stageDone(); } return; }
          var id = ++seq;
          inflight[id] = chunk;
          var sub = chunk;
          onChunk(id, sub, processChunk(taskOf(id, sub)));
        }
        if (check()) { return; }
        setTimeout(tick, 0);
      }
      setTimeout(tick, 0);
    }
    function pump() { if (useWorkers) { pumpThreads(); } else { pumpLocal(); } }
    function start(ms) {
      if (ended || running) { return; }
      running = true; budget = ms || hooks.budgetMs || 30000; segStart = Date.now();
      /* v295: 워커가 한 묶음을 오래 붙잡고 있어도 0.5초마다 경과 시간·중단·30초 제한을 확인합니다 */
      if (watch) { clearInterval(watch); }
      watch = setInterval(function () { if (!running || ended) { clearInterval(watch); watch = null; return; } check(); }, 500);
      pump();
    }
    start();
    return { resume: function (ms) { start(ms); } };
  }

  /* 후보 정리 — 필터·정렬 후, 서로 구성이 다른 것(채운 도술이 겹치지 않는 것)부터 고릅니다 */
  function targetsOf(id, step) {
    step = step || 0;
    var n = 1;
    try { n = Math.max(1, Math.round(Number(C().huntTargets(id, step)) || 1)); } catch (e) { n = 1; }
    return n;
  }
  /* metric: 'ratio'(비율 우선) | 'hits'(걸린 횟수 우선). 단일/범위는 묶음에 이미 들어 있어 따로 정렬하지 않고 표시만 합니다. */
  function pickCandidates(res, metric, count) {
    var types = res.prep.types;
    var rows = res.list.map(function (r) {
      var single = 0, range = 0;
      r.comp.forEach(function (cc) { if (types[cc[0]].cls === 's') { single += cc[1]; } else { range += cc[1]; } });
      return { r: r, single: single, range: range, ratio: r.total ? r.hits / r.total : 0 };
    });
    rows.sort(function (x, y) {
      if (metric === 'hits') {
        if (y.r.hits !== x.r.hits) { return y.r.hits - x.r.hits; }
        if (Math.abs(y.ratio - x.ratio) > EPS) { return y.ratio - x.ratio; }
      } else {
        if (Math.abs(y.ratio - x.ratio) > EPS) { return y.ratio - x.ratio; }
        if (y.r.hits !== x.r.hits) { return y.r.hits - x.r.hits; }
      }
      return y.r.behaviors - x.r.behaviors;
    });
    /* 앞에서부터 고르되, 이미 고른 덱과 구성이 1칸 이하로만 다른 덱은 건너뜁니다(구성이 다른 것 위주) */
    function overlap(a, b) {
      var n = 0;
      a.forEach(function (x) { b.forEach(function (y) { if (x[0] === y[0]) { n += Math.min(x[1], y[1]); } }); });
      return n;
    }
    var picked = [], skipped = [], need = res.prep.need;
    for (var i = 0; i < rows.length && picked.length < count; i++) {
      var similar = false;
      for (var j = 0; j < picked.length; j++) {
        if (need >= 2 && overlap(rows[i].r.comp, picked[j].r.comp) >= need - 1) { similar = true; break; }
      }
      if (similar) { skipped.push(rows[i]); } else { picked.push(rows[i]); }
      if (i > 6000) { break; }
    }
    for (var k = 0; k < skipped.length && picked.length < count; k++) { picked.push(skipped[k]); }
    return picked;
  }

  /* 시전표 — 어느 시전(번호)에서 어느 도술이 절반이 되는지 */
  function table(order, cds, maxRows) {
    var casts = [];
    run(order, cds, casts);
    var rows = casts.slice(0, maxRows || 30);
    return { rows: rows, total: casts.length, halves: casts.filter(function (c) { return c.half; }) };
  }

  /* ---------------------------------------------------------
     화면
     --------------------------------------------------------- */
  var SHOW_N = 5;
  var SEG_MS = 30000;   /* 한 번에 30초씩 계산하고 중간 결과를 보여 줌 */
  var NOTE = '앱 규칙 기준 계산이며 인게임 실측과 다를 수 있어요. 버프·회복 도술이 3회 세기에 포함되는지는 아직 확인하지 못했습니다(이 계산은 포함으로 봅니다).';

  var S = { useUlt: true, styleOff: [], partial: null, must: [], extra: [], steps: {}, fillStep: 0, query: '', result: null, sel: 0, busy: false, poolMode: 'all', openId: 0, metric: 'ratio', show: SHOW_N, prog: null, cancel: false, runId: 0, ctl: null };
  var root = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(n, d) {
    var v = Number(n) || 0;
    var s = v.toFixed(d == null ? 1 : d);
    return s.replace(/\.?0+$/, '');
  }
  function ico(id, size) {
    var I = global.YM_DOSUL_ICONS;
    return I && I.html ? I.html(id, { cls: 'km-ico', size: size || 28, lazy: true }) : '';
  }
  function stepSelect(attr, val) {
    var o = '';
    for (var i = 0; i <= MAX_STEP; i++) {
      o += '<option value="' + i + '"' + (i === val ? ' selected' : '') + '>' + i + '돌파</option>';
    }
    return '<select class="km-sel" ' + attr + ' aria-label="돌파 단계">' + o + '</select>';
  }

  function nameOf(id) {
    var s = skillMap()[id];
    return s ? s.n : String(id);
  }

  function renderPicked() {
    var SK = skillMap();
    if (!S.must.length) {
      return '<p class="km-empty">아직 고른 도술이 없어요. 아래에서 검색해 넣거나 예시 버튼을 눌러 보세요.</p>';
    }
    var haveT = S.must.filter(function (id) { return SK[id] && SK[id].st === 'trickery'; }).length;
    var haveX = S.extra.filter(function (id) { return SK[id] && SK[id].st === 'trickery'; }).length;
    haveT += haveX;
    var slots = 8 - S.must.length - S.extra.length;
    var needT = Math.max(0, NEED_TRICK - haveT);
    var hint = needT > slots
      ? '기만 도술 ' + haveT + '개 · 빈 칸 ' + slots + '칸이라 기만 신식(기만 3개)을 채울 수 없어요. 기만 도술을 더 고르거나 다른 도술을 빼 주세요.'
      : '기만 도술 ' + haveT + '개 · 빈 칸 ' + slots + '칸' + (needT > 0 ? ' 중 ' + needT + '칸은 기만 도술로 채워서 계산해요.' : '. 기만 3개 조건은 이미 채웠어요.');
    var hintHtml = '<p class="km-sub' + (needT > slots ? ' km-warn' : '') + '">' + esc(hint) + '</p>';
    return hintHtml + chipsHtml(S.must, 'data-km-del');
  }
  function chipsHtml(list, delAttr) {
    var SK = skillMap();
    return '<div class="km-chips">' + list.map(function (id) {
      var s = SK[id];
      if (!s) { return ''; }
      var step = S.steps[id] || 0;
      return '<div class="km-chip" style="--ds-style:' + C().styleColor(s.st) + '">' +
        ico(id, 28) +
        '<span class="km-chip__body"><b>' + esc(s.n) + '</b><em>' + esc(C().styleName(s.st)) + ' · 쿨 ' + num(s.cd) + '초 → ' + num(cdOf(s, step), 2) + '초</em></span>' +
        stepSelect('data-km-step="' + id + '"', step) +
        '<button type="button" class="km-x" ' + delAttr + '="' + id + '" aria-label="' + esc(s.n) + ' 빼기">×</button>' +
        '</div>';
    }).join('') + '</div>';
  }

  function renderExtra() {
    if (!S.extra.length) { return '<p class="km-empty">추가 포함 도술이 없어요. 필요할 때만 넣으세요.</p>'; }
    return chipsHtml(S.extra, 'data-km-delx');
  }
  function renderHits(which) {
    var q = ((which === 'x' ? S.queryX : S.query) || '').trim();
    var addAttr = which === 'x' ? 'data-km-addx' : 'data-km-add';
    if (!q) { return ''; }
    var list = C().allSkills().filter(function (s) {
      return s.k !== 'ult' && s.n.indexOf(q) >= 0 && S.must.indexOf(s.id) < 0 && S.extra.indexOf(s.id) < 0;
    }).slice(0, 10);
    if (!list.length) { return '<p class="km-empty">검색 결과가 없어요.</p>'; }
    return '<div class="km-hits">' + list.map(function (s) {
      return '<button type="button" class="km-hit" ' + addAttr + '="' + s.id + '" style="--ds-style:' + C().styleColor(s.st) + '">' +
        ico(s.id, 24) + '<span>' + esc(s.n) + '</span><em>' + esc(C().styleName(s.st)) + ' · 쿨 ' + num(s.cd) + '초</em></button>';
    }).join('') + '</div>';
  }

  /* 한 칸에 들어갈 수 있는 도술(같은 묶음) 전체. 필수 도술은 그것 하나뿐 */
  function altsOf(id, prep) {
    var ti = prep && prep.typeOf ? prep.typeOf[id] : undefined;
    return ti == null ? [id] : prep.types[ti].ids;
  }
  /* 카드용 한 줄: 도술 이름, 같은 묶음이 더 있으면 「+N」 */
  function orderHtml(order, must, prep) {
    return '<span class="km-ord">' + order.map(function (id, i) {
      var isM = must.indexOf(id) >= 0;
      var isX = !isM && prep && prep.extra && prep.extra.indexOf(id) >= 0;
      if (prep && id === prep.ultId) { return '<span class="km-ord__i is-ult"><i>R</i>' + esc(nameOf(id)) + '</span>'; }
      var alt = isM ? 1 : altsOf(id, prep).length;
      return '<span class="km-ord__i' + (isM ? ' is-must' : '') + (isX ? ' is-extra' : '') + '"><i>' + (i + 1) + '</i>' + esc(nameOf(id)) + (alt > 1 ? '<u>+' + (alt - 1) + '</u>' : '') + '</span>';
    }).join('<b class="km-gt">›</b>') + '</span>';
  }
  /* 고른 덱: 사용 순서대로 한 줄에 한 칸, 같은 묶음의 도술은 아이콘과 이름을 전부 표시 */
  function slotsHtml(order, must, prep) {
    var uses = {};
    order.forEach(function (id) { var ti = prep.typeOf[id]; if (ti != null) { uses[ti] = (uses[ti] || 0) + 1; } });
    return '<div class="km-slots">' + order.map(function (id, i) {
      var isM = must.indexOf(id) >= 0;
      var isX = !isM && prep.extra && prep.extra.indexOf(id) >= 0;
      var alts = isM ? [id] : altsOf(id, prep);
      var ti = prep.typeOf[id];
      var tag = isM ? '필수' : isX ? '추가' : (alts.length > 1 ? '이 중 ' + (uses[ti] > 1 ? uses[ti] + '개' : '하나') : '');
      return '<div class="km-slot' + (isM ? ' is-must' : '') + (isX ? ' is-extra' : '') + '"><i>' + (i + 1) + '</i>' +
        '<span class="km-slot__ic">' + alts.map(function (a) { return ico(a, 24); }).join('') + '</span>' +
        '<span class="km-slot__n">' + alts.map(function (a) { return esc(nameOf(a)); }).join(' · ') + '</span>' +
        (tag ? '<em>' + tag + '</em>' : '') + '</div>';
    }).join('') + '</div>';
  }

  /* 기만 궁극기 위치 정하기 — 탐색은 「궁극기를 쓸 수 있으면 먼저 쓴다」로 돌렸으니, 결과마다 궁극기를 사용 순서의 0~N번째 자리에 넣어 보고
     3회째 적중이 가장 좋은 자리로 다시 정합니다(같으면 앞 자리). 나머지 도술의 순서는 그대로입니다. */
  function adj(r, prep, must, cds) {
    if (!prep || prep.ultId == null) { return r; }
    if (r._adj) { return r._adj; }
    var base = r.order.filter(function (id) { return id !== prep.ultId; });
    var best = null, posTab = [];
    for (var pos = 0; pos <= base.length; pos++) {
      var ord = base.slice(); ord.splice(pos, 0, prep.ultId);
      var ev = evaluate(ord, cds, must, undefined, prep.extra);
      posTab.push({ pos: pos, hit: ev.hit, total: ev.total, ratio: ev.ratio });
      if (!best || ev.ratio > best.ev.ratio + EPS || (Math.abs(ev.ratio - best.ev.ratio) <= EPS && ev.hit > best.ev.hit)) { best = { pos: pos, ord: ord, ev: ev }; }
    }
    var o = {};
    for (var k in r) { if (k !== '_adj') { o[k] = r[k]; } }
    o.order = best.ord; o.hits = best.ev.hit; o.total = best.ev.total; o.miss = best.ev.total - best.ev.hit;
    o.ultPos = best.pos; o.posTab = posTab; o.searchHits = r.hits; o.searchTotal = r.total;
    r._adj = o;
    return o;
  }

  function resultCard(row, idx, must, prep) {
    var r = row.r;
    var pct = r.total ? Math.round(r.hits / r.total * 1000) / 10 : 0;
    return '<button type="button" class="km-res' + (idx === S.sel ? ' is-sel' : '') + '" data-km-pick="' + idx + '">' +
      '<span class="km-res__top"><b>' + (r.miss === 0 ? '매번 걸림' : '빗나감 ' + r.miss + '회') + '</b>' +
      '<em>3회째 ' + r.total + '번 중 ' + r.hits + '번 (' + pct + '%) · ' + DURATION + '초</em></span>' +
      '<span class="km-res__sub">채운 도술 단일 ' + row.single + ' · 범위 ' + row.range + '</span>' +
      orderHtml(r.order, must, prep) + '</button>';
  }

  function tableHtml(r) {
    var SK = skillMap();
    var cds = S.result.cds;
    var t = table(r.order, cds, 30);
    var rows = t.rows.map(function (c) {
      var s = SK[c.id];
      var isM = S.must.indexOf(c.id) >= 0;
      if (c.ult) { return '<tr class="is-ult"><td>R</td><td>' + num(c.t, 1) + '초</td><td>' + esc(s ? s.n : c.id) + ' (궁극기)</td><td>' + Math.round(c.cd) + '초</td><td></td></tr>'; }
      return '<tr class="' + (c.half ? 'is-half' : '') + '"><td>' + c.n + '</td><td>' + num(c.t, 1) + '초</td>' +
        '<td' + (isM ? ' class="km-must"' : '') + '>' + esc(s ? s.n : c.id) + '</td>' +
        '<td>' + num(c.cd, 2) + (c.half ? ' → <b>' + num(c.used, 2) + '</b>' : '') + '초</td>' +
        '<td>' + (c.half ? '절반' : '') + '</td></tr>';
    }).join('');
    return '<div class="km-tbl"><table><thead><tr><th>#</th><th>시작</th><th>도술</th><th>이번 쿨</th><th>기만</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="km-sub">번호는 궁극기(R)를 뺀 시전 번호입니다(궁극기는 번호·절반에 안 들어가고 시간만 갑니다). 3 · 6 · 9번째마다 그 도술의 이번 쿨이 절반입니다. 앞 ' + t.rows.length + '번만 표시했어요(계산 ' + DURATION + '초 · 시전 ' + t.total + '번).</p>';
  }

  function ultPosHtml(r, prep) {
    if (!prep || prep.ultId == null || !r.posTab) { return ''; }
    var cells = r.posTab.map(function (x) {
      return '<span' + (x.pos === r.ultPos ? ' class="km-must"' : '') + '>' + (x.pos + 1) + '번째 ' + Math.round(x.ratio * 1000) / 10 + '%</span>';
    }).join(' · ');
    return '<p class="km-sub">기만 궁극기 ' + esc(nameOf(prep.ultId)) + '는 사용 순서의 <b>' + (r.ultPos + 1) + '번째</b> 자리가 가장 잘 맞아요(쿨이 돌아 쓸 수 있을 때, 앞 순서 도술이 쿨 중이면 이 자리 뒤쪽 도술보다 먼저 씁니다). 자리별 3회째 적중: ' + cells + '. 탐색 중에는 쓸 수 있으면 먼저 쓰는 것으로 돌렸고(그때 ' + r.searchHits + '/' + r.searchTotal + '), 위치를 다시 정한 값이 위 숫자입니다.</p>';
  }

  /* 고른 사이클만 길게 — 순서 찾기를 다시 하지 않고, 이 순서 그대로 시뮬레이션만 3600초까지 돌립니다 */
  function longHtml(cur, r) {
    var key = cur.order.join(',');
    var res = (S.longRes && S.longRes.key === key) ? S.longRes : null;
    var btn = '<button type="button" class="ds-btn" data-km-long="1">이 사이클만 3600초(1시간)로 더 계산할까요?</button>';
    if (!res) { return '<div class="km-long">' + btn + '<p class="km-sub">전체 후보를 다시 돌리지 않고, 위에서 고른 이 순서 하나만 3600초까지 시뮬레이션합니다. 순서는 ' + DURATION + '초 기준으로 찾은 것이라 1시간으로 늘리면 적중 비율이 달라질 수 있어요.</p></div>'; }
    function pc(a) { return a.total ? Math.round(a.hit / a.total * 1000) / 10 : 0; }
    return '<div class="km-long"><p class="km-sum"><b>3600초(1시간) 계산 결과</b> · 3회째 ' + res.l.total + '번 중 ' + res.l.hit + '번 (' + pc(res.l) + '%) · 시전 ' + res.casts + '번' + (res.ults ? ' · 기만 궁극기 ' + res.ults + '번' : '') + ' · 계산 ' + res.ms + 'ms</p>' +
      '<p class="km-sub">같은 순서의 구간별 비율: 180초 ' + pc(res.a) + '% (' + res.a.hit + '/' + res.a.total + ') · ' + DURATION + '초 ' + pc(res.b) + '% (' + res.b.hit + '/' + res.b.total + ') · 3600초 ' + pc(res.l) + '%. 이 순서 하나를 시간만 늘려 본 값이고, 3600초에 맞춰 순서를 다시 찾은 것은 아닙니다.</p></div>';
  }
  function runLong(cur) {
    var cds = S.result.cds, must = S.must, t0 = Date.now();
    var casts = [];
    run(cur.order, cds, casts, 3600);
    var xs = (S.result.prep && S.result.prep.extra) || [];
    var l = evaluate(cur.order, cds, must, 3600, xs), a = evaluate(cur.order, cds, must, 180, xs), b = evaluate(cur.order, cds, must, DURATION, xs);
    S.longRes = { key: cur.order.join(','), l: l, a: a, b: b, casts: casts.filter(function (c) { return !c.ult; }).length, ults: casts.filter(function (c) { return c.ult; }).length, ms: Date.now() - t0 };
    renderResult();
  }

  var POOL_NAME = { all: '모든 도술(궁극기·헌신·강인 제외)', single: '기만 도술 전부 + 단일 도술 전부(헌신·강인 제외)', range: '기만 도술 전부 + 범위 도술 전부(헌신·강인 제외)' };
  function fmt(n) { return Number(n).toLocaleString('ko-KR'); }
  function secs(ms) { return Math.round(ms / 100) / 10; }

  function renderResult() {
    var box = root && root.querySelector('[data-km-out]');
    if (!box) { return; }
    var r = S.result;
    if (S.busy) {
      var pg = S.prog;
      var pc = pg && pg.total ? Math.floor(pg.done / pg.total * 100) : 0;
      var part = '';
      if (S.partial && S.partial.length && S.prep) {
        var rowsP = pickCandidates({ list: S.partial, prep: S.prep }, S.metric, 3);
        part = '<p class="km-sub">지금까지 빗나감 ' + (S.prog ? S.prog.K : 0) + '회 이하로 ' + S.partial.length + '개 구성을 찾았어요(확인이 끝나기 전의 일부이고 더 늘 수 있어요).</p><div class="km-list">' +
          rowsP.map(function (x) { return resultCard(x, -1, S.must, S.prep); }).join('') + '</div>';
      }
      box.innerHTML = '<p class="km-sum"><b>30초만 기다려 주세요.</b> 30초마다 확인한 범위와 지금까지 찾은 후보를 보여 드려요.</p><p class="km-empty">확인하는 중… ' + (pg ? ('빗나감 ' + pg.K + '회 이하 기준 구성 ' + fmt(pg.done) + ' / ' + fmt(pg.total) + ' (' + pc + '%) · ' + Math.round(pg.ms / 1000) + '초') : '') + '</p>' +
        '<button type="button" class="ds-btn" data-km-cancel>중단</button>' + part;
      return;
    }
    if (!r) { box.innerHTML = ''; return; }
    if (!r.ok) { box.innerHTML = '<p class="km-empty">' + esc(r.message) + '</p>'; return; }
    var offTxt = S.styleOff.length ? ' · 뺀 계열 ' + S.styleOff.map(function (k) { return C().styleName(k); }).join('·') : '';
    var scope = '후보 ' + POOL_NAME[S.poolMode] + offTxt + '(' + r.prep.pool.length + '개)에서 빈 칸 ' + r.prep.need + '칸을 채우는 구성 ' + fmt(r.totalComps) + '개(도술로 세면 ' + fmt(r.totalDecks) + '덱, 같은 묶음끼리 바꾼 것은 한 구성으로 묶음)';
    var lastK = r.checkedK.length ? r.checkedK[r.checkedK.length - 1] : -1;
    var pct = r.totalComps ? Math.floor(r.processed / r.totalComps * 100) : 0;
    var resume = r.canResume ? '<button type="button" class="ds-btn ds-btn--accent" data-km-resume>이어서 확인 (+30초)</button>' : '';
    var partial = '';
    if (!r.complete) {
      partial = '<p class="km-warn km-sum"><b>전수 확인이 끝나지 않았어요.</b> ' + (r.stopped === 'cancel' ? '중단했습니다. ' : '지금까지 합쳐 ' + secs(r.ms) + '초 동안 확인했습니다(30초마다 끊어 보여 드려요). ') +
        (lastK >= 0 ? '빗나감 ' + lastK + '회 이하는 끝까지 확인했고, ' : '') + '빗나감 ' + r.K + '회 이하 기준으로 구성 ' + fmt(r.processed) + ' / ' + fmt(r.totalComps) + '개(' + pct + '%)까지 봤습니다. 나머지는 아직 보지 못해, 아래 결과보다 나은 덱이 남은 구성에 있을 수 있어요.</p>';
    }
    if (!r.list.length) {
      var msg = r.complete
        ? '<p class="km-sum"><b>3회째가 고른 도술을 벗어나는 횟수가 ' + lastK + '회 이하인 순서는 없어요.</b> ' + esc(scope) + ' 와 각 구성의 모든 사용 순서를 빠짐없이 확인한 결과입니다.' + (lastK >= 3 ? ' (빗나감 3회 이하까지만 확인합니다.)' : '') + '</p>'
        : '<p class="km-empty">아직 찾은 덱이 없어요.</p>';
      box.innerHTML = partial + msg + resume;
      return;
    }
    var rows = pickCandidates(r, S.metric, S.show);
    if (r.prep && r.prep.ultId != null) {
      rows = rows.map(function (x) { var a = adj(x.r, r.prep, S.must, r.cds); return { r: a, single: x.single, range: x.range, ratio: a.total ? a.hits / a.total : 0 }; });
      rows.sort(function (x, y) { return y.ratio - x.ratio; });
    }
    if (S.sel >= rows.length) { S.sel = 0; }
    var head = '<p class="km-sum"><b>' + (r.miss === 0 ? '3회째가 매번 고른 도술에 걸리는 구성이 ' : '빗나감 ' + r.miss + '회가 가장 적은 구성이 ') + fmt(r.list.length) + '개 있어요.</b> ' +
      (r.complete ? esc(scope) + ' 와 각 구성의 모든 사용 순서를 빠짐없이 확인했습니다(전수).' + (r.miss > 0 ? ' 빗나감 ' + r.miss + '회 이하만 모았습니다.' : ' 빗나감 0회인 것만 모았고, 걸린 횟수는 덱마다 달라요.') : '확인한 범위 안에서만 모은 결과입니다.') + '</p>' +
      '<p class="km-sub">정렬 기준대로 앞에서부터 ' + rows.length + '개를 보여 드립니다(구성이 1칸 이하로만 다른 것은 뒤로 미룸). 이름 옆 「+N」은 쿨·시전시간·기만 여부·단일/범위가 같아 바꿔 써도 결과가 같은 도술 수예요. 계산 ' + secs(r.ms) + '초' + (r.workers ? ' · 동시 ' + r.workers + '개' : '') + '.</p>';
    var cards = rows.map(function (x, i) { return resultCard(x, i, S.must, r.prep); }).join('');
    var more = r.list.length > rows.length ? '<button type="button" class="ds-btn" data-km-more>더 보기 (' + rows.length + ' / ' + fmt(r.list.length) + ')</button>' : '';
    var cur = rows[S.sel] ? rows[S.sel].r : null;
    S.curR = cur;
    box.innerHTML = partial + resume + head + '<div class="km-list">' + cards + '</div>' + more +
      (cur ? '<div class="km-subhead"><b>고른 덱의 사용 순서</b><span>같은 묶음은 이 중 아무거나</span></div>' + slotsHtml(cur.order, S.must, r.prep) + ultPosHtml(cur, r.prep) + tableHtml(cur) + longHtml(cur, r) : '');
  }

  function renderPool() {
    var SK = skillMap();
    var list = poolFor(S.poolMode, S.must.concat(S.extra), S.styleOff).map(function (id) { return SK[id]; }).filter(Boolean);
    list.sort(function (a, b) { return (a.st < b.st ? -1 : a.st > b.st ? 1 : 0) || (a.cd - b.cd); });
    var out = '', lastSt = null;
    var groups = [];
    list.forEach(function (s) {
      var g = groups[groups.length - 1];
      if (!g || g.st !== s.st) { g = { st: s.st, items: [] }; groups.push(g); }
      g.items.push(s);
    });
    groups.forEach(function (g) {
      out += '<div class="km-ph">' + esc(C().styleName(g.st)) + ' <em>' + g.items.length + '개</em></div><div class="km-grid" style="--ds-style:' + C().styleColor(g.st) + '">';
      g.items.forEach(function (s, i) {
        var step = S.steps[s.id] || 0;
        var tg = targetsOf(s.id, step);
        var on = S.openId === s.id;
        out += '<button type="button" class="km-cell' + (on ? ' is-on' : '') + (step ? ' is-up' : '') + '" data-km-open="' + s.id + '">' +
          ico(s.id, 36) + '<b>' + esc(s.n) + '</b><span>' + (classOf(s.id) === 's' ? '단일' : '범위 ' + tg + '명') + '</span><em>쿨 ' + num(cdOf(s, step), 2) + '초' + (step ? ' · ' + step + '돌파' : '') + '</em></button>';
        var rowEnd = (i % 3 === 2) || i === g.items.length - 1;
        if (rowEnd) {
          var from = i - (i % 3);
          for (var k = from; k <= i; k++) {
            if (g.items[k].id === S.openId) {
              var o = g.items[k], os = S.steps[o.id] || 0, btn = '';
              for (var n = 1; n <= MAX_STEP; n++) { btn += '<button type="button" class="km-stepbtn' + (n === os ? ' is-on' : '') + '" data-km-setstep="' + o.id + ':' + n + '">' + n + '</button>'; }
              out += '<div class="km-panel"><div class="km-panel__h"><b>' + esc(o.n) + '</b><span>' + (classOf(o.id) === 's' ? '단일' : '범위 ' + targetsOf(o.id, os) + '명') + ' · 쿨 ' + num(o.cd) + '초 → ' + num(cdOf(o, os), 2) + '초</span><button type="button" class="km-x2" data-km-open="0" aria-label="닫기">닫기</button></div><div class="km-panel__r"><i>돌파 단계</i><button type="button" class="km-stepbtn km-stepbtn--0' + (os === 0 ? ' is-on' : '') + '" data-km-setstep="' + o.id + ':0">0 (없음)</button></div><div class="km-panel__s">' + btn + '</div></div>';
            }
          }
        }
      });
      out += '</div>';
    });
    var sum = root && root.querySelector('[data-km-poolsum]');
    if (sum) { sum.textContent = '나머지 칸 후보 ' + list.length + '개 · 도술을 눌러 돌파 입력 (눌러서 펼치기)'; }
    return out;
  }

  function pmHtml() {
    var m = [['all', '모든 도술'], ['single', '단일'], ['range', '범위']];
    return m.map(function (x) { return '<button type="button" class="km-pmbtn' + (S.poolMode === x[0] ? ' is-on' : '') + '" data-km-pm="' + x[0] + '">' + x[1] + '</button>'; }).join('');
  }
  /* 계열 칩(v214) — 기본은 전부 체크. 체크를 풀면 그 계열 도술이 후보에서 빠집니다(복수 토글). 헌신·강인은 늘 제외라 칩이 없습니다. */
  var STYLE_CHIPS = ['assassinate', 'combo', 'smash', 'execution', 'snipe', 'hex', 'cataclysm', 'dash', 'control', 'trickery'];
  function styleChipsHtml() {
    var chips = STYLE_CHIPS.map(function (k) {
      var on = S.styleOff.indexOf(k) < 0;
      return '<button type="button" class="km-pmbtn km-stbtn' + (on ? ' is-on' : '') + '" data-km-st="' + k + '" style="--ds-style:' + C().styleColor(k) + '">' + esc(C().styleName(k)) + '</button>';
    }).join('');
    var us = ultSkill();
    if (us) { chips += '<button type="button" class="km-pmbtn km-stbtn km-ultbtn' + (S.useUlt ? ' is-on' : '') + '" data-km-st="__ult" style="--ds-style:' + C().styleColor('trickery') + '">기만 궁극기 ' + esc(us.n) + ' ' + num(us.ct, 1) + '초·쿨 ' + Math.round(us.cd) + '초 ' + (S.useUlt ? '포함' : '빼기') + '</button>'; }
    return '<div class="km-pm__t">계열 선택 <em class="km-excl">(체크를 풀면 그 계열은 후보에서 빠져요 · 기만을 풀면 기만 신식 3개를 못 채울 수 있어요)</em></div><div class="km-pm__b km-pm__b--st">' + chips + '</div>';
  }
  function renderAll() {
    if (!root) { return; }
    var pmb = root.querySelector('[data-km-pmbox] .km-pm__b');
    if (pmb) { pmb.innerHTML = pmHtml(); }
    var stb = root.querySelector('[data-km-stbox]');
    if (stb) { stb.innerHTML = styleChipsHtml(); }
    var pb = root.querySelector('[data-km-pool]');
    if (pb) { pb.innerHTML = renderPool(); }
    root.querySelector('[data-km-picked]').innerHTML = renderPicked();
    root.querySelector('[data-km-hits]').innerHTML = renderHits();
    var xb = root.querySelector('[data-km-extra]'); if (xb) { xb.innerHTML = renderExtra(); }
    var xh = root.querySelector('[data-km-hits2]'); if (xh) { xh.innerHTML = renderHits('x'); }
    renderResult();
  }

  function compute() {
    S.runId += 1;
    var my = S.runId;
    S.busy = true; S.cancel = false;
    S.result = null; S.sel = 0; S.show = SHOW_N; S.prog = null; S.partial = null; S.ctl = null; S.prep = null;
    renderResult();
    var lastDraw = 0;
    var hooks = {
      budgetMs: global.YM_KM_BUDGET || SEG_MS,
      styles: S.styleOff.slice(),
      ult: S.useUlt,
      extra: S.extra.slice(),
      partial: function (list) { if (my === S.runId) { S.partial = list; } },
      progress: function (p) { if (my === S.runId) { S.prog = p; var nowT = Date.now(); if (nowT - lastDraw > 400) { lastDraw = nowT; renderResult(); } } },
      cancelled: function () { return S.cancel || my !== S.runId; }
    };
    try {
      S.prep = prepare(S.must, S.steps, S.poolMode, S.styleOff, S.useUlt, S.extra);
      S.ctl = exactSearch(S.must, S.steps, S.poolMode, hooks, function (res) {
        if (my !== S.runId) { return; }
        S.result = res; S.busy = false; S.sel = 0; renderResult();
      });
    } catch (e) {
      S.result = { ok: false, message: '계산하지 못했어요.' };
      S.busy = false; renderResult();
    }
  }
  function resume() {
    if (!S.ctl || !S.result || !S.result.canResume) { return; }
    S.busy = true; S.cancel = false;
    S.prep = S.result.prep;
    S.partial = S.result.list;
    S.result = null;
    renderResult();
    S.ctl.resume(global.YM_KM_BUDGET || SEG_MS);
  }

  function addId(id) {
    id = Number(id);
    if (S.must.indexOf(id) >= 0 || S.extra.indexOf(id) >= 0 || S.must.length + S.extra.length >= 8) { return; }
    S.must.push(id);
    S.result = null;
    S.query = '';
    var q = root.querySelector('[data-km-q]');
    if (q) { q.value = ''; }
    renderAll();
  }

  function addExtra(id) {
    id = Number(id);
    if (S.must.indexOf(id) >= 0 || S.extra.indexOf(id) >= 0 || S.must.length + S.extra.length >= 8) { return; }
    S.extra.push(id);
    S.result = null;
    S.queryX = '';
    var q = root.querySelector('[data-km-q2]');
    if (q) { q.value = ''; }
    renderAll();
  }

  function onClick(ev) {
    var t = ev.target.closest ? ev.target.closest('[data-km-long],[data-km-add],[data-km-addx],[data-km-del],[data-km-delx],[data-km-pick],[data-km-run],[data-km-demo],[data-km-clear],[data-km-cancel],[data-km-more],[data-km-long],[data-km-resume],[data-km-pm],[data-km-st],[data-km-open],[data-km-setstep]') : null;
    if (!t || !root.contains(t)) { return; }
    if (t.hasAttribute('data-km-add')) { addId(t.getAttribute('data-km-add')); return; }
    if (t.hasAttribute('data-km-addx')) { addExtra(t.getAttribute('data-km-addx')); return; }
    if (t.hasAttribute('data-km-delx')) {
      var xid = Number(t.getAttribute('data-km-delx'));
      S.extra = S.extra.filter(function (x) { return x !== xid; });
      S.result = null;
      renderAll();
      return;
    }
    if (t.hasAttribute('data-km-del')) {
      var id = Number(t.getAttribute('data-km-del'));
      S.must = S.must.filter(function (x) { return x !== id; });
      S.result = null;
      renderAll();
      return;
    }
    if (t.hasAttribute('data-km-pick')) {
      S.sel = Math.max(0, Number(t.getAttribute('data-km-pick')) || 0);
      renderResult();
      return;
    }
    if (t.hasAttribute('data-km-demo')) {
      var names = ['요기 폭발', '하늘의 심판', '환상술'];
      var ids = C().allSkills().filter(function (s) { return names.indexOf(s.n) >= 0; }).map(function (s) { return s.id; });
      S.must = ids.slice(0, 8);
      S.result = null;
      renderAll();
      return;
    }
    var bt = t.closest ? t.closest('[data-km-pm],[data-km-st],[data-km-open],[data-km-setstep]') : null;
    if (bt) {
      if (bt.hasAttribute('data-km-st')) {
        var sk0 = bt.getAttribute('data-km-st'), ix = S.styleOff.indexOf(sk0);
        if (sk0 === '__ult') { S.useUlt = !S.useUlt; S.openId = 0; S.result = null; S.runId += 1; S.busy = false; renderAll(); return; }
        if (ix >= 0) { S.styleOff.splice(ix, 1); } else { S.styleOff.push(sk0); }
        S.openId = 0; S.result = null; S.runId += 1; S.busy = false; renderAll(); return;
      }
      if (bt.hasAttribute('data-km-pm')) { S.poolMode = bt.getAttribute('data-km-pm'); S.openId = 0; S.result = null; S.runId += 1; S.busy = false; renderAll(); return; }
      if (bt.hasAttribute('data-km-open')) { var oid = Number(bt.getAttribute('data-km-open')) || 0; S.openId = (oid && S.openId === oid) ? 0 : oid; var pb0 = root.querySelector('[data-km-pool]'); if (pb0) { pb0.innerHTML = renderPool(); } return; }
      if (bt.hasAttribute('data-km-setstep')) { var pr = bt.getAttribute('data-km-setstep').split(':'); S.steps[Number(pr[0])] = Math.max(0, Math.min(MAX_STEP, Number(pr[1]) || 0)); S.result = null; renderAll(); return; }
    }
    if (t.hasAttribute('data-km-clear')) { S.must = []; S.extra = []; S.result = null; renderAll(); return; }
    if (t.hasAttribute('data-km-cancel')) { S.cancel = true; return; }
    if (t.hasAttribute('data-km-resume')) { resume(); return; }
    if (t.hasAttribute('data-km-long')) { if (S.curR) { runLong(S.curR); } return; }
    if (t.hasAttribute('data-km-more')) { S.show += SHOW_N; renderResult(); return; }
    if (t.hasAttribute('data-km-run')) { compute(); }
  }

  function onChange(ev) {
    var t = ev.target;
    if (!t || !t.getAttribute) { return; }
    var sid = t.getAttribute('data-km-step');
    if (sid != null) {
      S.steps[Number(sid)] = Math.max(0, Math.min(MAX_STEP, Number(t.value) || 0));
      S.result = null;
      renderAll();
      return;
    }
    if (t.hasAttribute('data-km-poolmode')) { S.poolMode = t.value; S.result = null; S.runId += 1; S.busy = false; renderAll(); return; }
    if (t.hasAttribute('data-km-metric')) { S.metric = t.value; S.sel = 0; S.show = SHOW_N; renderResult(); return; }
    if (t.hasAttribute('data-km-fill')) {
      S.fillStep = Math.max(0, Math.min(MAX_STEP, Number(t.value) || 0));
      poolFor(S.poolMode, S.must.concat(S.extra), S.styleOff).forEach(function (id) { S.steps[id] = S.fillStep; });
      S.result = null;
      renderAll();
    }
  }

  function onInput(ev) {
    var t = ev.target;
    if (t && t.hasAttribute && t.hasAttribute('data-km-q')) {
      S.query = t.value || '';
      root.querySelector('[data-km-hits]').innerHTML = renderHits();
    }
    if (t && t.hasAttribute && t.hasAttribute('data-km-q2')) {
      S.queryX = t.value || '';
      root.querySelector('[data-km-hits2]').innerHTML = renderHits('x');
    }
  }

  function mount(el) {
    if (!el || !C()) { return; }
    root = el;
    root.innerHTML = [
      '<p class="km-lead">기만 신식은 <b>궁극기를 뺀 시전 3회마다</b>, 그 3회째로 쓴 도술 자신의 이번 쿨을 <b>50%</b>로 줄입니다. 연계 재시전도 횟수에 포함해요.',
      '반드시 넣을 도술을 고르면, 그 3회째가 <b>고른 도술들 중 하나</b>에 걸리는 장착·사용 순서를 찾아요.</p>',
      '<div class="km-subhead"><b>나머지 칸 후보</b><span>헌신·강인 도술은 후보에서 빠져요. 쓰려면 아래 필수 도술에 직접 넣어 주세요(필수는 제한 없음)</span></div>',
      '<div class="km-pm" data-km-pmbox><div class="km-pm__t">후보 도술 <em class="km-excl">(헌신·강인 제외)</em></div><div class="km-pm__b">' + pmHtml() + '</div></div>',
      '<div class="km-subhead"><b>반드시 넣을 도술</b><span>최대 8개 · 돌파만 쿨에 반영</span></div>',
      '<div data-km-picked></div>',
      '<div class="km-find"><input type="search" class="km-q" data-km-q placeholder="도술 이름 검색" autocomplete="off">',
      '<button type="button" class="ds-btn" data-km-demo>요기 폭발 · 하늘의 심판 · 환상술</button>',
      '<button type="button" class="ds-btn" data-km-clear>비우기</button></div>',
      '<div data-km-hits></div>',
      '<div class="km-subhead"><b>추가 포함 도술</b><span>덱에는 꼭 넣되 3회째에 걸려도, 안 걸려도 상관없는 도술(적중·빗나감에 안 셈) · 시전은 3회 세기에 그대로 들어가요 · 필수와 합쳐 8개까지</span></div>',
      '<div data-km-extra></div>',
      '<div class="km-find"><input type="search" class="km-q" data-km-q2 placeholder="추가 포함 도술 이름 검색" autocomplete="off"></div>',
      '<div data-km-hits2></div>',
      '<div class="km-pm" data-km-stbox>' + styleChipsHtml() + '</div>',
      '<details class="km-pool"><summary><span data-km-poolsum>나머지 칸 후보 도술별 돌파</span></summary>',
      '<label class="km-fill"><span>전체 한 번에 맞추기</span>' + stepSelect('data-km-fill', 0) + '</label>',
      '<div data-km-pool></div></details>',
      '<div class="km-opts">',
      '<label class="km-fill"><span>정렬 기준</span><select class="km-sel" data-km-metric><option value="ratio">비율 우선</option><option value="hits">걸린 횟수 우선</option></select></label>',
      '</div>',
      '<button type="button" class="ds-btn ds-btn--accent km-run" data-km-run>순서 찾기</button>',
      '<div data-km-out></div>',
      '<p class="km-note">' + esc(NOTE) + '</p>',
      '<p class="km-note">계산 기준: 돌파 단계에 따른 쿨 감소만 반영(강화는 피해에만 붙어 쿨에 영향이 없고, 캐릭터 스펙·장비 쿨감은 입력받지 않아요). 이동 시간 제외, 기만 궁극기는 위 버튼으로 포함(시전 시간과 자기 쿨만 반영, 쓰는 순간은 우선순위로 정함), 시작 시 모든 도술 쿨 0, 쿨이 돈 도술 중 사용 순서가 앞선 것부터 시전, ' + DURATION + '초. 나머지 칸은 위에서 고른 후보 풀(궁극기 제외, 버프·이동 포함, 헌신·강인 도술은 제외하고 필수 칸에 직접 넣어야 함)에서 채우고 기만 도술은 3개 이상 넣습니다. 쿨·시전시간·기만 여부·단일/범위가 같은 도술은 바꿔 써도 결과가 같아 한 묶음으로 보고, 묶음별 개수의 모든 구성과 각 구성의 모든 사용 순서를 확인합니다. 빗나감 0회부터 보고 없으면 1회, 2회, 3회까지 넓히며, 빈 칸이 많아 30초 안에 끝나지 않으면 확인한 범위를 그대로 보여 주고 「이어서 확인」으로 계속할 수 있어요(끝까지 확인하지 않은 범위를 전수라고 표시하지 않습니다). 단일·범위는 도술의 최대 타격 대상 수(1명이면 단일, 2명 이상이면 범위)로 나눕니다.</p>'
    ].join('\n');
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', onInput);
    renderAll();
  }

  global.YM_KIMAN = {
    mount: mount,
    core: { cdOf: cdOf, run: run, evaluate: evaluate, deckExact: deckExact, solveCore: solveCore, prepare: prepare, poolFor: poolFor, classOf: classOf, makeEnumerator: makeEnumerator, processChunk: processChunk, exactSearch: exactSearch, pickCandidates: pickCandidates, table: table, DURATION: DURATION }
  };
})(window);

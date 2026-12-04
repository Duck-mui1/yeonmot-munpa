/* =========================================================
   🎭 기만 순서 찾기 — 기만 신식 3회째 시전이 고른 도술에 걸리는 순서
   · 기만 신식(앱 규칙 v59): 궁극기를 뺀 시전 3회마다, 그 3회째로 쓴 도술 자신의
     이번 쿨타임이 50%가 됩니다. 이 계산기는 그 3회째가 「반드시 넣을 도술」 중
     하나에 걸리는 장착·사용 순서를 찾고, 고른 덱의 시전표를 보여 줍니다.
   · 도술 데이터(쿨·시전시간·돌파 쿨감)는 YM_DOSUL 의 것을 그대로 씁니다.
     쿨은 돌파만 줄이고(강화는 피해 계수에만 붙어 쿨에 영향이 없습니다),
     캐릭터 본인 스펙·장비 쿨감은 입력받지 않습니다.
   · 가정: 궁극기 제외 · 이동/모션 시간 제외 · 시작 시 모든 도술 쿨 0 ·
     쿨이 돈 도술 중 사용 순서가 앞선 것부터 시전 · 평타·다른 신식 제외.
   ========================================================= */
(function (global) {
  'use strict';

  var DURATION = 180;          /* 계산 시간(초) */
  var EPS = 1e-9;
  var HALF_EVERY = 3;          /* 궁극기 제외 3회마다 */
  var FILL_STYLES = ['trickery', 'cataclysm'];   /* 나머지 칸 후보: 기만 · 파멸 일반 도술 */
  var NEED_TRICK = 3;          /* 기만 신식이 열리려면 기만 도술 3개 */
  var MAX_STEP = 10;

  function C() { return global.YM_DOSUL; }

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
    for (var q = 0; q < len; q++) {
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
    while (t < dur && guard < 5000) {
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
      n += 1;
      var isHalf = (n % HALF_EVERY === 0);
      var cd = cdA[pick];
      var used = cd * (isHalf ? 0.5 : 1);
      ready[pick] = t + (used > 0.1 ? used : 0.1);
      if (casts) { casts.push({ t: t, id: order[pick], n: n, half: isHalf, cd: cd, used: used }); }
      if (isHalf) { half.push(order[pick]); }
      t += ctA[pick];
    }
    return { half: half };
  }

  /* 평가 — 3회째 시전 중 필수 도술에 걸린 비율 */
  function evaluate(order, cds, must) {
    var r = run(order, cds, null);
    var total = r.half.length;
    var hit = 0;
    for (var i = 0; i < r.half.length; i++) {
      if (must.indexOf(r.half[i]) >= 0) { hit += 1; }
    }
    return { total: total, hit: hit, ratio: total > 0 ? hit / total : 0 };
  }

  /* 전수 탐색 — 한 덱의 모든 사용 순서를 우선순위 관계를 늦게 정하는 방식으로 훑습니다.
     같은 순간에 쿨이 돈 도술이 여럿이면 그중 무엇이 먼저인지(=우선순위)를 그때 갈라서 보고,
     이미 정한 우선순위와 어긋나는 가지는 만들지 않습니다. 3회째가 필수 도술을 벗어난 횟수가
     maxMiss 를 넘으면 그 가지는 더 볼 필요가 없어 버립니다(정확성은 그대로). */
  function deckExact(ids, cds, cts, mustMask, maxMiss, dur, first) {
    var len = ids.length, ALL = (1 << len) - 1;
    var found = 0, bestOrder = null, bestMiss = maxMiss + 1, bestHit = -1;
    var EPS = 1e-9;
    function rec(ready, t, n, beats, miss, hit) {
      var guard = 0;
      while (t < dur && guard++ < 5000) {
        var R = [], next = Infinity;
        for (var i = 0; i < len; i++) {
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
      n += 1;
      var half = (n % 3 === 0);
      if (half) { if ((mustMask >> p) & 1) { hit += 1; } else { miss += 1; if (miss > maxMiss) { return null; } } }
      var used = cds[p] * (half ? 0.5 : 1);
      ready[p] = t + (used > 0.1 ? used : 0.1);
      return { t: t + cts[p], n: n, miss: miss, hit: hit };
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
          idx.sort(function (a, b) { return pc(beats[b]) - pc(beats[a]); });
          bestOrder = idx;
        }
      }
    }
    var rd = []; var bt = [];
    for (var i = 0; i < len; i++) { rd.push(0); bt.push(0); }
    rec(rd, 0, 0, bt, 0, 0);
    return found ? { miss: bestMiss, hit: bestHit, order: bestOrder, behaviors: found } : null;
  }

  function fillPool(mustIds) {
    return C().allSkills().filter(function (s) {
      return s.k !== 'ult' && FILL_STYLES.indexOf(s.st) >= 0 && mustIds.indexOf(s.id) < 0;
    }).map(function (s) { return s.id; });
  }

  function combos(list, k) {
    var out = [];
    (function go(start, cur) {
      if (cur.length === k) { out.push(cur.slice()); return; }
      for (var i = start; i < list.length; i++) { cur.push(list[i]); go(i + 1, cur); cur.pop(); }
    })(0, []);
    return out;
  }

  /* 전수 탐색 준비 — 빈 칸을 채우는 모든 덱을 만듭니다(기만 도술 3개 이상인 덱만) */
  function prepare(mustIds, stepOf, fillStep) {
    var SK = skillMap();
    var must = mustIds.slice();
    if (!must.length || must.length > 8) { return { ok: false, message: '반드시 넣을 도술을 1~8개 골라 주세요.' }; }
    var pool = fillPool(must);
    var need = 8 - must.length;
    var haveTrick = must.filter(function (id) { return SK[id] && SK[id].st === 'trickery'; }).length;
    var cds = {};
    must.forEach(function (id) { cds[id] = cdOf(SK[id], stepOf[id] || 0); });
    pool.forEach(function (id) { cds[id] = cdOf(SK[id], stepOf[id] != null ? stepOf[id] : (fillStep || 0)); });
    var tricksN = pool.filter(function (id) { return SK[id].st === 'trickery'; }).length;
    if (Math.max(0, NEED_TRICK - haveTrick) > need) {
      return { ok: false, message: '기만 신식은 기본 1~5칸에 기만 도술 3개가 있어야 열립니다. 고른 도술에 기만이 ' + haveTrick + '개뿐인데 빈 칸이 ' + need + '칸이라 3개를 채울 수 없어요.' };
    }
    if (Math.max(0, NEED_TRICK - haveTrick) > tricksN) { return { ok: false, message: '채울 수 있는 기만 도술이 부족합니다.' }; }
    var decks = combos(pool, need).filter(function (f) {
      var t = haveTrick;
      for (var i = 0; i < f.length; i++) { if (SK[f[i]].st === 'trickery') { t += 1; } }
      return t >= NEED_TRICK;
    });
    return { ok: true, must: must, pool: pool, need: need, cds: cds, decks: decks };
  }

  /* 한 덱 계산(같은 쿨·시전시간 구성이면 결과를 재사용) */
  function solveDeck(prep, fill, maxMiss, cache) {
    var SK = skillMap();
    var ids = prep.must.concat(fill);
    var len = ids.length;
    var keys = ids.map(function (id, i) {
      return prep.cds[id].toFixed(4) + '|' + (SK[id].ct > 0 ? SK[id].ct : 0.1) + '|' + (i < prep.must.length ? 'm' : 'f');
    });
    var canon = ids.map(function (x, i) { return i; }).sort(function (a, b) {
      return keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : a - b;
    });
    var sig = canon.map(function (i) { return keys[i]; }).join(';');
    var hit = cache[sig];
    if (hit === undefined) {
      var cds = ids.map(function (id) { return prep.cds[id]; });
      var cts = ids.map(function (id) { return SK[id].ct > 0 ? SK[id].ct : 0.1; });
      var mm = 0;
      for (var i = 0; i < prep.must.length; i++) { mm |= 1 << i; }
      var r = deckExact(ids, cds, cts, mm, maxMiss, DURATION);
      if (r) {
        var rank = {};
        canon.forEach(function (idx, pos) { rank[idx] = pos; });
        hit = { miss: r.miss, hits: r.hit, behaviors: r.behaviors, orderRank: r.order.map(function (idx) { return rank[idx]; }) };
      } else { hit = null; }
      cache[sig] = hit;
    }
    if (!hit) { return null; }
    return { miss: hit.miss, hits: hit.hits, total: hit.hits + hit.miss, behaviors: hit.behaviors, fill: fill.slice(), order: hit.orderRank.map(function (pos) { return ids[canon[pos]]; }) };
  }

  /* 전수 탐색 실행 — 모든 덱 × 모든 사용 순서. 빗나감 0회(매번 걸림)부터 보고, 없으면 1회, 2회… 순으로 넓힙니다.
     화면이 멈추지 않게 조금씩 나눠 돌리고, hooks.progress / hooks.cancelled 로 진행 표시·중단을 받습니다. */
  function exactSearch(mustIds, stepOf, fillStep, hooks, done) {
    var prep = prepare(mustIds, stepOf, fillStep);
    if (!prep.ok) { done(prep); return; }
    hooks = hooks || {};
    var started = Date.now();
    var maxK = hooks.maxMiss != null ? hooks.maxMiss : 3;
    var softMs = hooks.softMs || 90000;
    var K = 0, idx = 0, cache = {}, found = [];
    var checked = [];            /* 끝까지 확인한 빗나감 한도 */
    var stopped = '';
    function finish() {
      var list = found;
      done({
        ok: true, prep: prep, cds: prep.cds, deckCount: prep.decks.length,
        list: list, miss: list.length ? list[0].miss : null,
        checkedK: checked.slice(), stopped: stopped, ms: Date.now() - started
      });
    }
    function tick() {
      var t0 = Date.now();
      while (idx < prep.decks.length && Date.now() - t0 < 25) {
        var r = solveDeck(prep, prep.decks[idx], K, cache);
        if (r) { found.push(r); }
        idx += 1;
      }
      if (hooks.progress) { hooks.progress({ K: K, done: idx, total: prep.decks.length, ms: Date.now() - started }); }
      if (hooks.cancelled && hooks.cancelled()) { stopped = 'cancel'; found = []; finish(); return; }
      if (idx < prep.decks.length && K >= 1 && Date.now() - started > softMs) { stopped = 'time'; found = []; finish(); return; }
      if (idx < prep.decks.length) { setTimeout(tick, 0); return; }
      checked.push(K);
      if (found.length) { finish(); return; }
      if (K >= maxK) { finish(); return; }
      if (Date.now() - started > softMs) { stopped = 'time'; finish(); return; }
      K += 1; idx = 0; cache = {};
      setTimeout(tick, 0);
    }
    setTimeout(tick, 0);
  }

  /* 후보 정리 — 필터·정렬 후, 서로 구성이 다른 것(채운 도술이 겹치지 않는 것)부터 고릅니다 */
  function targetsOf(id, step) {
    step = step || 0;
    var n = 1;
    try { n = Math.max(1, Math.round(Number(C().huntTargets(id, step)) || 1)); } catch (e) { n = 1; }
    return n;
  }
  /* pref: 'none' | 'single' | 'range' (도술 성향), metric: 'ratio' | 'hits' (정렬 기준) */
  function pickCandidates(res, pref, metric, fillStep, count) {
    var rows = res.list.map(function (r) {
      var tg = r.fill.map(function (id) { return targetsOf(id, (fillStep && typeof fillStep === 'object') ? fillStep[id] : fillStep); });
      var single = tg.filter(function (x) { return x === 1; }).length;
      var sum = 0; tg.forEach(function (x) { sum += x; });
      return { r: r, single: single, range: tg.length - single, sum: sum, ratio: r.total ? r.hits / r.total : 0 };
    });
    rows.sort(function (x, y) {
      if (pref === 'single') {
        if (y.single !== x.single) { return y.single - x.single; }
        if (x.sum !== y.sum) { return x.sum - y.sum; }
      } else if (pref === 'range') {
        if (y.range !== x.range) { return y.range - x.range; }
        if (y.sum !== x.sum) { return y.sum - x.sum; }
      }
      if (metric === 'hits') {
        if (y.r.hits !== x.r.hits) { return y.r.hits - x.r.hits; }
        if (Math.abs(y.ratio - x.ratio) > EPS) { return y.ratio - x.ratio; }
      } else {
        if (Math.abs(y.ratio - x.ratio) > EPS) { return y.ratio - x.ratio; }
        if (y.r.hits !== x.r.hits) { return y.r.hits - x.r.hits; }
      }
      return y.r.behaviors - x.r.behaviors;
    });
    /* 앞에서부터 고르되, 이미 고른 덱과 채운 도술이 1개 이하로만 다른 덱은 건너뜁니다(구성이 다른 것 위주) */
    function overlap(a, b) {
      var n = 0;
      for (var i = 0; i < a.length; i++) { if (b.indexOf(a[i]) >= 0) { n += 1; } }
      return n;
    }
    var picked = [], skipped = [];
    for (var i = 0; i < rows.length && picked.length < count; i++) {
      var f = rows[i].r.fill, similar = false;
      for (var j = 0; j < picked.length; j++) {
        if (f.length >= 2 && overlap(f, picked[j].r.fill) >= f.length - 1) { similar = true; break; }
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
  var NOTE = '앱 규칙 기준 계산이며 인게임 실측과 다를 수 있어요. 버프·회복 도술이 3회 세기에 포함되는지는 아직 확인하지 못했습니다(이 계산은 포함으로 봅니다).';

  var S = { must: [], steps: {}, fillStep: 0, query: '', result: null, sel: 0, busy: false, pref: 'none', metric: 'ratio', show: 8, prog: null, cancel: false, runId: 0 };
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
    var slots = 8 - S.must.length;
    var needT = Math.max(0, NEED_TRICK - haveT);
    var hint = needT > slots
      ? '기만 도술 ' + haveT + '개 · 빈 칸 ' + slots + '칸이라 기만 신식(기만 3개)을 채울 수 없어요. 기만 도술을 더 고르거나 다른 도술을 빼 주세요.'
      : '기만 도술 ' + haveT + '개 · 빈 칸 ' + slots + '칸' + (needT > 0 ? ' 중 ' + needT + '칸은 기만 도술로 채워서 계산해요.' : '. 기만 3개 조건은 이미 채웠어요.');
    var hintHtml = '<p class="km-sub' + (needT > slots ? ' km-warn' : '') + '">' + esc(hint) + '</p>';
    return hintHtml + '<div class="km-chips">' + S.must.map(function (id) {
      var s = SK[id];
      if (!s) { return ''; }
      var step = S.steps[id] || 0;
      return '<div class="km-chip" style="--ds-style:' + C().styleColor(s.st) + '">' +
        ico(id, 28) +
        '<span class="km-chip__body"><b>' + esc(s.n) + '</b><em>' + esc(C().styleName(s.st)) + ' · 쿨 ' + num(s.cd) + '초 → ' + num(cdOf(s, step), 2) + '초</em></span>' +
        stepSelect('data-km-step="' + id + '"', step) +
        '<button type="button" class="km-x" data-km-del="' + id + '" aria-label="' + esc(s.n) + ' 빼기">×</button>' +
        '</div>';
    }).join('') + '</div>';
  }

  function renderHits() {
    var q = (S.query || '').trim();
    if (!q) { return ''; }
    var list = C().allSkills().filter(function (s) {
      return s.k !== 'ult' && s.n.indexOf(q) >= 0 && S.must.indexOf(s.id) < 0;
    }).slice(0, 10);
    if (!list.length) { return '<p class="km-empty">검색 결과가 없어요.</p>'; }
    return '<div class="km-hits">' + list.map(function (s) {
      return '<button type="button" class="km-hit" data-km-add="' + s.id + '" style="--ds-style:' + C().styleColor(s.st) + '">' +
        ico(s.id, 24) + '<span>' + esc(s.n) + '</span><em>' + esc(C().styleName(s.st)) + ' · 쿨 ' + num(s.cd) + '초</em></button>';
    }).join('') + '</div>';
  }

  function orderHtml(order, must) {
    return '<span class="km-ord">' + order.map(function (id, i) {
      var isM = must.indexOf(id) >= 0;
      return '<span class="km-ord__i' + (isM ? ' is-must' : '') + '"><i>' + (i + 1) + '</i>' + esc(nameOf(id)) + '</span>';
    }).join('<b class="km-gt">›</b>') + '</span>';
  }

  function resultCard(row, idx, must) {
    var r = row.r;
    var pct = r.total ? Math.round(r.hits / r.total * 1000) / 10 : 0;
    return '<button type="button" class="km-res' + (idx === S.sel ? ' is-sel' : '') + '" data-km-pick="' + idx + '">' +
      '<span class="km-res__top"><b>' + (r.miss === 0 ? '매번 걸림' : '빗나감 ' + r.miss + '회') + '</b>' +
      '<em>3회째 ' + r.total + '번 중 ' + r.hits + '번 (' + pct + '%) · ' + DURATION + '초</em></span>' +
      '<span class="km-res__sub">채운 도술 단일 ' + row.single + ' · 범위 ' + row.range + '</span>' +
      orderHtml(r.order, must) + '</button>';
  }

  function tableHtml(r) {
    var SK = skillMap();
    var cds = S.result.cds;
    var t = table(r.order, cds, 30);
    var rows = t.rows.map(function (c) {
      var s = SK[c.id];
      var isM = S.must.indexOf(c.id) >= 0;
      return '<tr class="' + (c.half ? 'is-half' : '') + '"><td>' + c.n + '</td><td>' + num(c.t, 1) + '초</td>' +
        '<td' + (isM ? ' class="km-must"' : '') + '>' + esc(s ? s.n : c.id) + '</td>' +
        '<td>' + num(c.cd, 2) + (c.half ? ' → <b>' + num(c.used, 2) + '</b>' : '') + '초</td>' +
        '<td>' + (c.half ? '절반' : '') + '</td></tr>';
    }).join('');
    return '<div class="km-tbl"><table><thead><tr><th>#</th><th>시작</th><th>도술</th><th>이번 쿨</th><th>기만</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="km-sub">궁극기는 제외한 시전 번호입니다. 3 · 6 · 9번째마다 그 도술의 이번 쿨이 절반입니다. 앞 ' + t.rows.length + '번만 표시했어요(계산 ' + DURATION + '초 · 시전 ' + t.total + '번).</p>';
  }

  function renderResult() {
    var box = root && root.querySelector('[data-km-out]');
    if (!box) { return; }
    var r = S.result;
    if (S.busy) {
      var pg = S.prog;
      var pc = pg && pg.total ? Math.floor(pg.done / pg.total * 100) : 0;
      box.innerHTML = '<p class="km-empty">모든 조합을 확인하는 중… ' + (pg ? ('빗나감 ' + pg.K + '회 이하 기준 ' + pc + '% · ' + Math.round(pg.ms / 1000) + '초') : '') + '</p>' +
        '<button type="button" class="ds-btn" data-km-cancel>중단</button>';
      return;
    }
    if (!r) { box.innerHTML = ''; return; }
    if (!r.ok) { box.innerHTML = '<p class="km-empty">' + esc(r.message) + '</p>'; return; }
    var scope = '기만·파멸 일반 도술에서 빈 칸 ' + r.prep.need + '개를 채우는 덱 ' + r.deckCount + '개(기만 도술 3개 이상)와 각 덱의 모든 사용 순서(' + DURATION + '초 기준)';
    if (!r.list.length) {
      var lastK = r.checkedK.length ? r.checkedK[r.checkedK.length - 1] : -1;
      var msg = lastK >= 0
        ? '<p class="km-sum"><b>3회째가 고른 도술을 벗어나는 횟수가 ' + lastK + '회 이하인 순서는 없어요.</b> ' + esc(scope) + ' 를 빠짐없이 확인한 결과입니다.</p>'
        : '<p class="km-empty">중단해서 끝까지 확인한 범위가 없어요.</p>';
      if (r.stopped === 'cancel') { msg += '<p class="km-note">중단해서 더 넓힌 확인은 하지 않았어요(전수 아님).</p>'; }
      if (r.stopped === 'time') { msg += '<p class="km-note">시간이 길어져 빗나감 ' + (lastK + 1) + '회 이하 확인은 하지 않았어요(그 범위는 전수 아님).</p>'; }
      if (lastK >= 3) { msg += '<p class="km-note">빗나감 3회 이하까지만 확인합니다. 도술을 더 넣거나 바꿔 보세요.</p>'; }
      box.innerHTML = msg;
      return;
    }
    var rows = pickCandidates(r, S.pref, S.metric, S.steps, S.show);
    if (S.sel >= rows.length) { S.sel = 0; }
    var head = '<p class="km-sum"><b>' + (r.miss === 0 ? '3회째가 매번 고른 도술에 걸리는 덱이 ' : '빗나감 ' + r.miss + '회가 가장 적은 덱이 ') + r.list.length + '개 있어요.</b> ' +
      esc(scope) + ' 를 빠짐없이 확인했습니다' + (r.stopped ? ' (중단됨: 이 범위는 확인 끝, 더 넓힌 범위는 아님)' : '') + '.' +
      (r.miss > 0 ? ' 빗나감 ' + r.miss + '회 이하만 모았습니다.' : ' 빗나감 0회인 것만 모았고, 걸린 횟수는 덱마다 달라요.') + '</p>' +
      '<p class="km-sub">아래는 정렬 기준대로 앞에서부터 보여 드립니다(채운 도술이 1개 이하로만 다른 덱은 뒤로 미룸). 계산 ' + Math.round(r.ms / 100) / 10 + '초.</p>';
    var cards = rows.map(function (x, i) { return resultCard(x, i, S.must); }).join('');
    var more = r.list.length > rows.length ? '<button type="button" class="ds-btn" data-km-more>더 보기 (' + rows.length + ' / ' + r.list.length + ')</button>' : '';
    var cur = rows[S.sel] ? rows[S.sel].r : null;
    box.innerHTML = head + '<div class="km-list">' + cards + '</div>' + more +
      (cur ? '<div class="km-subhead"><b>고른 덱의 시전표</b><span>' + orderHtml(cur.order, S.must) + '</span></div>' + tableHtml(cur) : '');
  }

  function renderPool() {
    var SK = skillMap();
    var list = fillPool(S.must).map(function (id) { return SK[id]; }).filter(Boolean);
    var order = { trickery: 0, cataclysm: 1 };
    list.sort(function (a, b) { return (order[a.st] - order[b.st]) || (a.cd - b.cd); });
    return list.map(function (s) {
      var step = S.steps[s.id] || 0;
      var tg = targetsOf(s.id, step);
      return '<div class="km-prow" style="--ds-style:' + C().styleColor(s.st) + '">' +
        '<span class="km-prow__n"><b>' + esc(s.n) + '</b><em>' + esc(C().styleName(s.st)) + ' · ' + (tg === 1 ? '단일' : '범위 ' + tg + '명') + ' · 쿨 ' + num(s.cd) + '초 → ' + num(cdOf(s, step), 2) + '초</em></span>' +
        stepSelect('data-km-step="' + s.id + '"', step) + '</div>';
    }).join('');
  }

  function renderAll() {
    if (!root) { return; }
    var pb = root.querySelector('[data-km-pool]');
    if (pb) { pb.innerHTML = renderPool(); }
    root.querySelector('[data-km-picked]').innerHTML = renderPicked();
    root.querySelector('[data-km-hits]').innerHTML = renderHits();
    renderResult();
  }

  function compute() {
    S.runId += 1;
    var my = S.runId;
    S.busy = true; S.cancel = false;
    S.result = null; S.sel = 0; S.show = 8; S.prog = null;
    renderResult();
    var hooks = {
      progress: function (p) { if (my === S.runId) { S.prog = p; renderResult(); } },
      cancelled: function () { return S.cancel || my !== S.runId; }
    };
    try {
      exactSearch(S.must, S.steps, 0, hooks, function (res) {
        if (my !== S.runId) { return; }
        S.result = res; S.busy = false; renderResult();
      });
    } catch (e) {
      S.result = { ok: false, message: '계산하지 못했어요.' };
      S.busy = false; renderResult();
    }
  }

  function addId(id) {
    id = Number(id);
    if (S.must.indexOf(id) >= 0 || S.must.length >= 8) { return; }
    S.must.push(id);
    S.result = null;
    S.query = '';
    var q = root.querySelector('[data-km-q]');
    if (q) { q.value = ''; }
    renderAll();
  }

  function onClick(ev) {
    var t = ev.target.closest ? ev.target.closest('[data-km-add],[data-km-del],[data-km-pick],[data-km-run],[data-km-demo],[data-km-clear],[data-km-cancel],[data-km-more]') : null;
    if (!t || !root.contains(t)) { return; }
    if (t.hasAttribute('data-km-add')) { addId(t.getAttribute('data-km-add')); return; }
    if (t.hasAttribute('data-km-del')) {
      var id = Number(t.getAttribute('data-km-del'));
      S.must = S.must.filter(function (x) { return x !== id; });
      S.result = null;
      renderAll();
      return;
    }
    if (t.hasAttribute('data-km-pick')) {
      S.sel = Number(t.getAttribute('data-km-pick')) || 0;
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
    if (t.hasAttribute('data-km-clear')) { S.must = []; S.result = null; renderAll(); return; }
    if (t.hasAttribute('data-km-cancel')) { S.cancel = true; return; }
    if (t.hasAttribute('data-km-more')) { S.show += 8; renderResult(); return; }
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
    if (t.hasAttribute('data-km-pref')) { S.pref = t.value; S.sel = 0; S.show = 8; renderResult(); return; }
    if (t.hasAttribute('data-km-metric')) { S.metric = t.value; S.sel = 0; S.show = 8; renderResult(); return; }
    if (t.hasAttribute('data-km-fill')) {
      S.fillStep = Math.max(0, Math.min(MAX_STEP, Number(t.value) || 0));
      fillPool(S.must).forEach(function (id) { S.steps[id] = S.fillStep; });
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
  }

  function mount(el) {
    if (!el || !C()) { return; }
    root = el;
    root.innerHTML = [
      '<p class="km-lead">기만 신식은 <b>궁극기를 뺀 시전 3회마다</b>, 그 3회째로 쓴 도술 자신의 이번 쿨을 <b>50%</b>로 줄입니다.',
      '반드시 넣을 도술을 고르면, 그 3회째가 <b>고른 도술들 중 하나</b>에 걸리는 장착·사용 순서를 찾아요.</p>',
      '<div class="km-subhead"><b>반드시 넣을 도술</b><span>최대 8개 · 돌파만 쿨에 반영</span></div>',
      '<div data-km-picked></div>',
      '<div class="km-find"><input type="search" class="km-q" data-km-q placeholder="도술 이름 검색" autocomplete="off">',
      '<button type="button" class="ds-btn" data-km-demo>요기 폭발 · 하늘의 심판 · 환상술</button>',
      '<button type="button" class="ds-btn" data-km-clear>비우기</button></div>',
      '<div data-km-hits></div>',
      '<details class="km-pool" open><summary>나머지 칸 후보 도술별 돌파 <em>(기만·파멸 일반 도술, 도술마다 따로)</em></summary>',
      '<label class="km-fill"><span>전체 한 번에 맞추기</span>' + stepSelect('data-km-fill', 0) + '</label>',
      '<div data-km-pool></div></details>',
      '<div class="km-opts">',
      '<label class="km-fill"><span>정렬 기준</span><select class="km-sel" data-km-metric><option value="ratio">비율 우선</option><option value="hits">걸린 횟수 우선</option></select></label>',
      '<label class="km-fill"><span>채운 도술 성향</span><select class="km-sel" data-km-pref><option value="none">기본</option><option value="single">단일 우선</option><option value="range">범위 우선</option></select></label>',
      '</div>',
      '<button type="button" class="ds-btn ds-btn--accent km-run" data-km-run>순서 찾기</button>',
      '<div data-km-out></div>',
      '<p class="km-note">' + esc(NOTE) + '</p>',
      '<p class="km-note">계산 기준: 돌파 단계에 따른 쿨 감소만 반영(강화는 피해에만 붙어 쿨에 영향이 없고, 캐릭터 스펙·장비 쿨감은 입력받지 않아요). 궁극기·이동 시간 제외, 시작 시 모든 도술 쿨 0, 쿨이 돈 도술 중 사용 순서가 앞선 것부터 시전, ' + DURATION + '초. 나머지 칸은 기만·파멸 일반 도술에서 채우고 기만 도술은 3개 이상 넣습니다. 이 조건 안의 모든 덱과 모든 사용 순서를 확인하며, 3회째가 고른 도술을 벗어나는 횟수가 적은 순서부터 찾습니다. 단일·범위는 도술의 최대 타격 대상 수(1명이면 단일, 2명 이상이면 범위)로 나눕니다.</p>'
    ].join('\n');
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', onInput);
    renderAll();
  }

  global.YM_KIMAN = {
    mount: mount,
    core: { cdOf: cdOf, run: run, evaluate: evaluate, deckExact: deckExact, prepare: prepare, solveDeck: solveDeck, exactSearch: exactSearch, pickCandidates: pickCandidates, table: table, DURATION: DURATION }
  };
})(window);

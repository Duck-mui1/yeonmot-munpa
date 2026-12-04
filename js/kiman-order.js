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

  /* 같은 입력이면 같은 결과가 나오도록 고정 난수 */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function fillPool(mustIds, SK) {
    return C().allSkills().filter(function (s) {
      return s.k !== 'ult' && FILL_STYLES.indexOf(s.st) >= 0 && mustIds.indexOf(s.id) < 0;
    }).map(function (s) { return s.id; });
  }

  function trickCount(ids, SK) {
    return ids.filter(function (id) { return SK[id] && SK[id].st === 'trickery'; }).length;
  }

  /* 순서 찾기 — 필수 도술을 모두 넣고 나머지 칸은 기만·파멸 일반 도술로 채워 본 뒤,
     사용 순서를 바꿔 가며 3회째가 필수 도술에 걸리는 비율을 올립니다 */
  function search(mustIds, stepOf, fillStep, opts) {
    var SK = skillMap();
    opts = opts || {};
    var decks = opts.decks || 700;
    var swaps = opts.swaps || 120;
    var rand = rng(opts.seed || 20261205);
    var must = mustIds.slice();
    if (!must.length || must.length > 8) { return { ok: false, message: '반드시 넣을 도술을 1~8개 골라 주세요.' }; }
    var pool = fillPool(must, SK);
    var need = 8 - must.length;
    var cds = {};
    must.forEach(function (id) { cds[id] = cdOf(SK[id], stepOf[id] || 0); });
    pool.forEach(function (id) { cds[id] = cdOf(SK[id], fillStep || 0); });

    var tricks = pool.filter(function (id) { return SK[id].st === 'trickery'; });
    var haveTrick = trickCount(must, SK);
    var wantTrick = Math.max(0, NEED_TRICK - haveTrick);
    if (wantTrick > need) {
      return { ok: false, message: '기만 신식은 기본 1~5칸에 기만 도술 3개가 있어야 열립니다. 고른 도술에 기만이 ' + haveTrick + '개뿐인데 빈 칸이 ' + need + '칸이라 3개를 채울 수 없어요.' };
    }
    if (wantTrick > tricks.length) {
      return { ok: false, message: '채울 수 있는 기만 도술이 부족합니다.' };
    }

    function pickSome(list, k) {
      var a = list.slice();
      var out = [];
      while (out.length < k && a.length) {
        var j = Math.floor(rand() * a.length);
        out.push(a.splice(j, 1)[0]);
      }
      return out;
    }

    var best = {};
    var tried = 0;
    for (var d = 0; d < decks; d++) {
      var fill = pickSome(tricks, wantTrick);
      var rest = pool.filter(function (id) { return fill.indexOf(id) < 0; });
      fill = fill.concat(pickSome(rest, need - fill.length));
      var deck = must.concat(fill);
      var order = deck.slice();
      for (var s = order.length - 1; s > 0; s--) {
        var j = Math.floor(rand() * (s + 1));
        var tmp = order[s]; order[s] = order[j]; order[j] = tmp;
      }
      var cur = evaluate(order, cds, must);
      for (var k = 0; k < swaps; k++) {
        var a = Math.floor(rand() * 8);
        var b = Math.floor(rand() * 8);
        if (a === b) { continue; }
        var o2 = order.slice();
        var t2 = o2[a]; o2[a] = o2[b]; o2[b] = t2;
        var ev = evaluate(o2, cds, must);
        if (ev.ratio > cur.ratio + EPS || (Math.abs(ev.ratio - cur.ratio) <= EPS && ev.hit >= cur.hit)) {
          order = o2; cur = ev;
        }
      }
      tried += 1;
      var key = deck.slice().sort(function (x, y) { return x - y; }).join(',');
      var prev = best[key];
      if (!prev || cur.ratio > prev.ratio + EPS || (Math.abs(cur.ratio - prev.ratio) <= EPS && cur.hit > prev.hit)) {
        best[key] = { order: order.slice(), ratio: cur.ratio, hit: cur.hit, total: cur.total };
      }
    }
    var list = Object.keys(best).map(function (k2) { return best[k2]; });
    list.sort(function (x, y) {
      if (Math.abs(y.ratio - x.ratio) > EPS) { return y.ratio - x.ratio; }
      return y.hit - x.hit;
    });
    var always = list.filter(function (r) { return r.ratio >= 1 - EPS; });
    return {
      ok: true,
      cds: cds,
      tried: tried,
      decks: list.length,
      always: always.length,
      top: list.slice(0, 5),
      topAlways: always.slice(0, 5)
    };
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

  var S = { must: [], steps: {}, fillStep: 0, query: '', result: null, sel: 0, busy: false };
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
    return '<div class="km-chips">' + S.must.map(function (id) {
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

  function resultCard(r, idx, must, always) {
    var pct = Math.round(r.ratio * 1000) / 10;
    return '<button type="button" class="km-res' + (idx === S.sel ? ' is-sel' : '') + '" data-km-pick="' + idx + '">' +
      '<span class="km-res__top"><b>' + (always ? '매번 걸림' : '일부 걸림') + '</b><em>3회째 ' + r.total + '번 중 ' + r.hit + '번 (' + pct + '%)</em></span>' +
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
    if (S.busy) { box.innerHTML = '<p class="km-empty">계산하는 중…</p>'; return; }
    if (!r) { box.innerHTML = ''; return; }
    if (!r.ok) { box.innerHTML = '<p class="km-empty">' + esc(r.message) + '</p>'; return; }
    var all = r.topAlways.map(function (x) { return { r: x, always: true }; });
    r.top.forEach(function (x) {
      if (x.ratio < 1 - EPS || r.topAlways.length === 0) { all.push({ r: x, always: false }); }
    });
    var head = r.always > 0
      ? '<p class="km-sum"><b>매번 걸리는 순서가 ' + r.always + '개 있었어요.</b> (살펴본 덱 ' + r.decks + '개 중)</p>'
      : '<p class="km-sum"><b>매번 걸리는 순서는 찾지 못했어요.</b> 살펴본 덱 ' + r.decks + '개 중 가장 높은 비율을 보여 드립니다.</p>';
    if (S.sel >= all.length) { S.sel = 0; }
    var cards = all.map(function (x, i) { return resultCard(x.r, i, S.must, x.always); }).join('');
    var cur = all[S.sel] ? all[S.sel].r : null;
    box.innerHTML = head + '<div class="km-list">' + cards + '</div>' +
      (cur ? '<div class="km-subhead"><b>고른 덱의 시전표</b><span>' + orderHtml(cur.order, S.must) + '</span></div>' + tableHtml(cur) : '');
  }

  function renderAll() {
    if (!root) { return; }
    root.querySelector('[data-km-picked]').innerHTML = renderPicked();
    root.querySelector('[data-km-hits]').innerHTML = renderHits();
    renderResult();
  }

  function compute() {
    S.busy = true;
    S.result = null;
    S.sel = 0;
    renderResult();
    setTimeout(function () {
      try {
        S.result = search(S.must, S.steps, S.fillStep, {});
      } catch (e) {
        S.result = { ok: false, message: '계산하지 못했어요.' };
      }
      S.busy = false;
      renderResult();
    }, 30);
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
    var t = ev.target.closest ? ev.target.closest('[data-km-add],[data-km-del],[data-km-pick],[data-km-run],[data-km-demo],[data-km-clear]') : null;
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
    if (t.hasAttribute('data-km-fill')) {
      S.fillStep = Math.max(0, Math.min(MAX_STEP, Number(t.value) || 0));
      S.result = null;
      renderResult();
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
      '<label class="km-fill"><span>나머지 칸 도술 돌파</span>' + stepSelect('data-km-fill', 0) + '</label>',
      '<button type="button" class="ds-btn ds-btn--accent km-run" data-km-run>순서 찾기</button>',
      '<div data-km-out></div>',
      '<p class="km-note">' + esc(NOTE) + '</p>',
      '<p class="km-note">계산 기준: 돌파 단계에 따른 쿨 감소만 반영(강화는 피해에만 붙어 쿨에 영향이 없고, 캐릭터 스펙·장비 쿨감은 입력받지 않아요). 궁극기·이동 시간 제외, 시작 시 모든 도술 쿨 0, 쿨이 돈 도술 중 사용 순서가 앞선 것부터 시전, ' + DURATION + '초. 나머지 칸은 기만·파멸 일반 도술에서 채우고 기만 도술은 3개 이상 넣습니다. 표본 탐색이라 모든 조합을 다 본 것은 아닙니다.</p>'
    ].join('\n');
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', onInput);
    renderAll();
  }

  global.YM_KIMAN = {
    mount: mount,
    core: { cdOf: cdOf, run: run, evaluate: evaluate, search: search, table: table, DURATION: DURATION }
  };
})(window);

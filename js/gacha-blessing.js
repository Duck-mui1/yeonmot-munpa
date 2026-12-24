/* 연못 — 🎰 가호 뽑기 시뮬레이션 (가호 조각 소환) — v900 인게임 화면·모션 리뉴얼
 *
 *  · 12/23 패치 FBData의 가호 조각 소환 확률표(가중치 합 100,000 검산 완료)를 그대로 옮긴 시뮬레이터입니다.
 *    데이터: js/gacha-blessing-data.js (work_patch1223/build_gacha_data.py 가 원본 JSON에서 자동 생성)
 *  · 운영진(문주·운영진·AI관리자) 미리보기 전용입니다. 문파원·체험판(?trial=1 · 체험 모드)에는 카드도, 화면도 열리지 않습니다.
 *  · 완전 클라이언트 사이드: Supabase·DB·서버 호출 0건. 누적 통계만 이 기기 localStorage('ym.gacha.blessing.v1')에 남습니다.
 *  · 뽑기 구조(원본 표 정의):
 *      1단계 — 8개 그룹(등급 × 거래가능/귀속) 가중치 합 100,000에서 추첨
 *      2단계 — 그룹 안 25종(5세트 × 5부위) 가중치 합 110에서 추첨 (봉황 5종 = 2, 나머지 20종 = 5)
 *      수량 — 그룹의 최소~최대 범위에서 정수 균등 추첨(원본 표에 수량별 확률 컬럼이 없어 균등 가정, 전설은 100 고정)
 *    천장·마일리지·레벨별 확률 변화 없음. 가호 돌파(transcend) 확률은 소환이 아니므로 넣지 않음.
 *  · v900: 인게임 ingame_gaho_summon.webp(청록 연꽃 오라·부유하는 가호 조각·하단 주머니+1회/10회 버튼)와
 *          ingame_gaho_result.webp(한지 부적 카드·청록 단청 바 1회/10회/나가기)를 재현. 번쩍임+파동 → 카드 순차 등장.
 */
(function () {
  'use strict';

  var D = window.YM_GACHA_BLESSING_DATA;
  var STORE_KEY = 'ym.gacha.blessing.v1';
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var el = {};
  var S = null;
  var sheetBuilt = false;
  var bound = false;
  var busy = false;
  var skipAnim = false;
  var view = 'summon';
  var pendingTimer = null;

  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtNum(n) {
    return String(Math.floor(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  /* 표 값을 그대로 보여 줍니다(새로 반올림하지 않음). 소수 셋째 자리는 최소로 채웁니다. */
  function fmtPct(p) {
    var s = String(p);
    if (s.indexOf('e') >= 0 || s.indexOf('E') >= 0) { s = Number(p).toFixed(8); }
    if (s.indexOf('.') < 0) { s += '.000'; }
    else {
      var dec = s.split('.')[1].length;
      while (dec < 3) { s += '0'; dec += 1; }
    }
    return s;
  }
  function gradeKo(g) { return D.gradeKo[g] || g; }
  function gradeCls(g) { return String(g || '').toLowerCase(); }
  function moonOf(name) { return String(name || '').split(' ')[0]; }
  function fullName(name) {
    var s = String(name || '');
    var m = s.match(/^(.*?조각)\s*(\d+)\s*$/);
    return m ? (m[1] + ' ' + m[2]) : s;
  }
  function partOf(it) {
    var m = String(it && it.name || '').match(/조각\s*(\d+)\s*$/);
    var n = m ? Number(m[1]) : (Number(it && it.design) % 10);
    return (n >= 1 && n <= 5) ? n : 1;
  }
  /* 실제 가호 아이콘 매핑 — 저장소 assets/blessing/{부위}{세트}{등급}.webp (도감 가호 100종과 같은 그림)
     세트: 봉황 A · 나비 B · 도깨비 C · 연꽃 D · 토끼 E / 등급: 일반 N · 희귀 R · 영웅 H · 전설 L */
  function iconOf(pool, it) {
    var mc = D.moonCode[moonOf(it.name)];
    var gc = D.gradeCode[pool.grade];
    if (!mc || !gc) { return ''; }
    return './assets/blessing/' + partOf(it) + mc + gc + '.webp';
  }
  function pouchImg(cls) {
    return '<img class="' + cls + '" src="./assets/mat/item_con_blessinggacha_thumb.png" alt="가호 주머니" width="18" height="18" loading="lazy" decoding="async" onerror="this.style.visibility=\'hidden\'">';
  }

  /* ============================================================
     접근 제어 — 운영진(문주·운영진·AI관리자)만. 체험판은 무조건 차단.
     app.js 가 window.YM_GACHA_ADMIN_CHECK = isGachaAdmin 를 꽂아 줍니다.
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
      return typeof window.YM_GACHA_ADMIN_CHECK === 'function' && window.YM_GACHA_ADMIN_CHECK() === true;
    } catch (e) { return false; }
  }

  /* ============================================================
     상태 · 저장
     ============================================================ */
  function freshState() {
    var counts = {};
    D.gradeOrder.forEach(function (g) { counts[g] = { t: 0, b: 0 }; });
    return { total: 0, used: 0, counts: counts, last: [] };
  }
  function loadState() {
    var st = freshState();
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) { return st; }
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') { return st; }
      st.total = Math.max(0, Math.floor(Number(o.total) || 0));
      st.used = Math.max(0, Math.floor(Number(o.used) || 0));
      D.gradeOrder.forEach(function (g) {
        var c = o.counts && o.counts[g];
        if (c && typeof c === 'object') {
          st.counts[g].t = Math.max(0, Math.floor(Number(c.t) || 0));
          st.counts[g].b = Math.max(0, Math.floor(Number(c.b) || 0));
        }
      });
      if (Array.isArray(o.last)) {
        o.last.slice(0, 200).forEach(function (r) {
          if (!r || typeof r !== 'object') { return; }
          var gi = Math.floor(Number(r.g)), ii = Math.floor(Number(r.i)), q = Math.floor(Number(r.q));
          if (!(gi >= 0 && gi < D.pools.length)) { return; }
          if (!(ii >= 0 && ii < D.pools[gi].items.length)) { return; }
          if (!(q >= 1)) { return; }
          st.last.push({ g: gi, i: ii, q: q });
        });
        if (st.last.length > 100) { st.last = st.last.slice(st.last.length - 100); }
      }
      /* 총 뽑기 수와 등급별 합이 어긋나면 저장값을 믿지 않고 초기화합니다 */
      var sum = 0;
      D.gradeOrder.forEach(function (g) { sum += st.counts[g].t + st.counts[g].b; });
      if (sum !== st.total) { return freshState(); }
      st.used = st.total * D.costPerSummon;
    } catch (e) { return freshState(); }
    return st;
  }
  function saveState() {
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify({
        v: 1,
        total: S.total,
        used: S.used,
        counts: S.counts,
        last: S.last
      }));
    } catch (e) { /* 사생활 보호 모드 등 저장 불가 */ }
  }

  /* ============================================================
     뽑기 — 원시 가중치 그대로 2단계 추첨
     ============================================================ */
  function pickPoolIndex() {
    var r = Math.random() * D.totalWeight;
    var acc = 0;
    for (var i = 0; i < D.pools.length; i++) {
      acc += D.pools[i].w;
      if (r < acc) { return i; }
    }
    return D.pools.length - 1;
  }
  function pickItemIndex(pool) {
    var sum = pool.itemWSum || 110;
    var r = Math.random() * sum;
    var acc = 0;
    for (var j = 0; j < pool.items.length; j++) {
      acc += pool.items[j].w;
      if (r < acc) { return j; }
    }
    return pool.items.length - 1;
  }
  function drawOne() {
    var gi = pickPoolIndex();
    var pool = D.pools[gi];
    var ii = pickItemIndex(pool);
    var qmin = pool.qty[0], qmax = pool.qty[1];
    var qty = qmin + Math.floor(Math.random() * (qmax - qmin + 1));
    return { g: gi, i: ii, q: qty };
  }
  function applyDraw(n) {
    var batch = [];
    for (var k = 0; k < n; k++) {
      var r = drawOne();
      var pool = D.pools[r.g];
      var bucket = pool.bind ? 'b' : 't';
      S.counts[pool.grade][bucket] += 1;
      S.total += 1;
      S.used += D.costPerSummon;
      batch.push(r);
    }
    S.last = batch;
    saveState();
    renderStats();
    renderPouch();
    renderResults(batch, true);
    showView('result');
  }
  function pull(n) {
    if (busy) { return; }
    if (!isAllowed()) { close(); return; }
    var instant = skipAnim || n > 10;
    if (instant) { applyDraw(n); return; }
    busy = true;
    el.panel.classList.add('is-summoning');
    if (el.scene) { el.scene.classList.add('is-summoning'); }
    togglePullDisabled(true);
    pendingTimer = window.setTimeout(function () {
      pendingTimer = null;
      if (el.panel) { el.panel.classList.remove('is-summoning'); }
      if (el.scene) { el.scene.classList.remove('is-summoning'); }
      togglePullDisabled(false);
      busy = false;
      applyDraw(n);
    }, 430);
  }
  function togglePullDisabled(off) {
    $$('[data-gacha-pull]').forEach(function (b) { b.disabled = !!off; });
  }

  /* ============================================================
     화면 전환 — 소환 메인 / 결과
     ============================================================ */
  function showView(name) {
    view = name === 'result' ? 'result' : 'summon';
    if (el.viewSummon) { el.viewSummon.hidden = view !== 'summon'; }
    if (el.viewResult) { el.viewResult.hidden = view !== 'result'; }
    if (el.recentBtn) { el.recentBtn.hidden = !(view === 'summon' && S && S.last && S.last.length); }
    if (el.panel) { el.panel.setAttribute('data-view', view); }
    if (el.scroll) { el.scroll.scrollTop = 0; }
  }

  function renderPouch() {
    var used = S ? S.used : 0;
    if (el.pouchCt) { el.pouchCt.textContent = fmtNum(used); }
    if (el.pouchRes) { el.pouchRes.textContent = fmtNum(used); }
  }

  /* ============================================================
     렌더 — 누적 통계
     ============================================================ */
  function renderStats() {
    if (!el.stats) { return; }
    var total = S.total;
    var segs = '';
    var rows = '';
    D.gradeOrder.forEach(function (g) {
      var c = S.counts[g];
      var cnt = c.t + c.b;
      var share = total ? (cnt / total * 100) : 0;
      var gobj = null;
      for (var i = 0; i < D.grades.length; i++) { if (D.grades[i].grade === g) { gobj = D.grades[i]; } }
      var theory = gobj ? gobj.pct : 0;
      segs += '<span class="gacha-dist__seg gacha-dist__seg--' + gradeCls(g) + '" style="width:' + share.toFixed(3) + '%"></span>';
      rows += '<div class="gacha-gs gacha-gs--' + gradeCls(g) + '">' +
        '<div class="gacha-gs__row">' +
          '<span class="gacha-gs__nm"><i class="gacha-gs__dot" aria-hidden="true"></i>' + esc(gradeKo(g)) + '</span>' +
          '<span class="gacha-gs__cnt">' + fmtNum(cnt) + '회</span>' +
          '<span class="gacha-gs__act">실제 ' + (total ? (cnt / total * 100).toFixed(3) + '%' : '—') + '</span>' +
          '<span class="gacha-gs__th">이론 ' + fmtPct(theory) + '%</span>' +
        '</div>' +
        '<div class="gacha-gs__sub">거래가능 ' + fmtNum(c.t) + ' · 귀속 ' + fmtNum(c.b) + '</div>' +
      '</div>';
    });
    el.stats.innerHTML =
      '<div class="gacha-statrow">' +
        '<div class="gacha-stat"><span>총 뽑기 횟수</span><strong id="gacha-total">' + fmtNum(total) + '회</strong></div>' +
        '<div class="gacha-stat"><span>' + pouchImg('gacha-stat__ico') + '사용 가호 주머니</span><strong id="gacha-used">' + fmtNum(S.used) + '개</strong></div>' +
      '</div>' +
      '<div class="gacha-dist" role="img" aria-label="등급별 실제 비율">' + (total ? segs : '<span class="gacha-dist__empty"></span>') + '</div>' +
      '<div class="gacha-gradestats">' + rows + '</div>';
  }

  /* ============================================================
     렌더 — 결과 카드 (한지 부적 카드: 검은 아이콘 상자 + 수량 + 이름)
     ============================================================ */
  function cardHtml(r, idx, animate) {
    var pool = D.pools[r.g];
    var it = pool.items[r.i];
    var g = pool.grade;
    var gc = gradeCls(g);
    var ico = iconOf(pool, it);
    var burst = (g === 'Heroic' || g === 'Legendary');
    var step = Math.min(idx * (g === 'Legendary' ? 165 : 85), 900);
    var delay = animate ? step : 0;
    return '<div class="gb-card gb-card--' + gc + (animate ? ' is-new' : '') + (animate && burst ? ' is-burst' : '') + '"' +
      ' style="--d:' + delay + 'ms" data-grade="' + esc(g) + '" data-icon="' + esc(ico) + '"' +
      ' aria-label="' + esc(gradeKo(g)) + ' ' + esc(fullName(it.name)) + ' ' + fmtNum(r.q) + '개 ' + (pool.bind ? '귀속' : '거래가능') + '">' +
      (animate && burst ? '<span class="gb-card__burst" aria-hidden="true"></span>' : '') +
      '<span class="gb-card__ico">' +
        (ico ? '<img src="' + esc(ico) + '" alt="" width="44" height="44" loading="lazy" decoding="async" onerror="this.style.visibility=\'hidden\'">' : '') +
        '<em class="gb-card__qty">' + fmtNum(r.q) + '</em>' +
      '</span>' +
      '<b class="gb-card__name">' + esc(fullName(it.name)) + '</b>' +
      '<span class="gb-card__sub">' + esc(gradeKo(g)) + ' · ' + (pool.bind ? '귀속' : '거래가능') + '</span>' +
    '</div>';
  }

  function renderResults(batch, animate) {
    if (!el.results) { return; }
    var list = batch || S.last || [];
    if (el.resultsCount) {
      if (!list.length) { el.resultsCount.textContent = '아직 뽑지 않았어요'; }
      else {
        var hi = 0, le = 0;
        list.forEach(function (r) {
          var g = D.pools[r.g].grade;
          if (g === 'Heroic') { hi += 1; }
          if (g === 'Legendary') { le += 1; }
        });
        el.resultsCount.textContent = '최근 ' + list.length + '회 · 영웅 ' + hi + ' · 전설 ' + le;
      }
    }
    if (!list.length) {
      el.results.innerHTML = '<div class="gacha-empty">아래 <b>1회 · 10회</b> 버튼을 눌러 가호 조각을 뽑아 보세요.</div>';
      return;
    }
    var html = '';
    list.forEach(function (r, idx) { html += cardHtml(r, idx, animate !== false); });
    var n = list.length;
    var cls = n === 1 ? ' gb-grid--one' : (n === 10 ? ' gb-grid--ten' : (n > 10 ? ' gb-grid--many' : ''));
    el.results.innerHTML = '<div class="gacha-grid gb-grid' + cls + '">' + html + '</div>';
  }

  /* ============================================================
     확률표 시트
     ============================================================ */
  function gradeRow(g) {
    var gs = null;
    D.grades.forEach(function (x) { if (x.grade === g) { gs = x; } });
    var tp = null, bp = null;
    D.pools.forEach(function (p) { if (p.grade === g && !p.bind) { tp = p; } if (p.grade === g && p.bind) { bp = p; } });
    return '<tr>' +
      '<td>' + esc(gradeKo(g)) + '</td>' +
      '<td>' + fmtNum(gs.wTradable) + ' · ' + fmtPct(tp ? tp.pct : 0) + '%</td>' +
      '<td>' + fmtNum(gs.wBind) + ' · ' + fmtPct(bp ? bp.pct : 0) + '%</td>' +
      '<td>' + fmtNum(gs.wTotal) + '</td>' +
      '<td><b>' + fmtPct(gs.pct) + '%</b></td>' +
    '</tr>';
  }

  function buildSheetHtml() {
    var html = '<div class="gacha-sheet__head"><h3>📊 가호 조각 소환 확률표</h3>' +
      '<button type="button" class="gacha-sheet__close" id="gacha-sheet-close" aria-label="확률표 닫기">×</button></div>' +
      '<div class="gacha-sheet__body" id="gacha-sheet-body">';

    html += '<div class="gacha-ratebox"><b>' + pouchImg('gacha-ratebox__ico') + '가호 주머니 1개 = 1회 소환</b> · 10회 = 가호 주머니 10개<br>' +
      '<span>100회 버튼은 시뮬레이터 편의 기능이에요 (실제 상점 판매는 1회·10회).</span><br>' +
      '<span>' + esc(D.pityNote) + '</span></div>';

    html += '<h4 class="gacha-sec">1. 등급별 확률 <span>가중치 합 100,000 기준</span></h4>' +
      '<table class="gacha-tbl"><thead><tr><th>등급</th><th>거래가능</th><th>귀속</th><th>합계 가중치</th><th>등급 확률</th></tr></thead><tbody>';
    D.gradeOrder.forEach(function (g) { html += gradeRow(g); });
    var wT = 0, wB = 0;
    D.grades.forEach(function (x) { wT += x.wTradable; wB += x.wBind; });
    html += '<tr class="is-total"><td>합계</td><td>' + fmtNum(wT) + '</td><td>' + fmtNum(wB) + '</td><td>' + fmtNum(D.totalWeight) + '</td><td>100.000%</td></tr>' +
      '</tbody></table>' +
      '<p class="gacha-note">각 칸은 「가중치 · 전체 풀 기준 확률」입니다. 등급 합계: 일반 73.345% · 희귀 25.500% · 영웅 1.050% · 전설 0.105% (합 100.000%).</p>';

    html += '<h4 class="gacha-sec">2. 세트(무늬)별 · 그룹 안 확률 <span>8개 그룹 모두 같은 25종</span></h4>' +
      '<p class="gacha-note">1단계로 등급·거래여부 그룹이 정해지면, 그 안에서 25종(5세트 × 5부위)을 가중치 합 110으로 추첨합니다.</p>' +
      '<table class="gacha-tbl"><thead><tr><th>세트(무늬)</th><th>조각 수</th><th>가중치 합</th><th>조각당 가중치</th><th>그룹 내 확률(조각당)</th></tr></thead><tbody>';
    var p0 = D.pools[0];
    D.sets.forEach(function (s) {
      var one = null;
      p0.items.forEach(function (it) { if (!one && moonOf(it.name) === s.moon) { one = it; } });
      html += '<tr><td>' + esc(s.moon) + '</td><td>' + s.count + '종</td><td>' + s.weight + '</td><td>' + (one ? one.w : '') + '</td><td>' + (one ? fmtPct(one.pIn) : '') + '%</td></tr>';
    });
    html += '<tr class="is-total"><td>합계</td><td>25종</td><td>110</td><td>—</td><td>100.000%</td></tr></tbody></table>';

    html += '<h4 class="gacha-sec">3. 수량 범위 <span>그룹별</span></h4>' +
      '<table class="gacha-tbl"><thead><tr><th>등급</th><th>거래가능</th><th>귀속</th></tr></thead><tbody>';
    D.gradeOrder.forEach(function (g) {
      var tp = null, bp = null;
      D.pools.forEach(function (p) { if (p.grade === g && !p.bind) { tp = p; } if (p.grade === g && p.bind) { bp = p; } });
      var q = tp || bp;
      var txt = q ? (q.qty[0] === q.qty[1] ? (q.qty[0] + ' (고정)') : (q.qty[0] + ' ~ ' + q.qty[1])) : '';
      html += '<tr><td>' + esc(gradeKo(g)) + '</td><td>' + esc(txt) + '</td><td>' + esc(txt) + '</td></tr>';
    });
    html += '</tbody></table><p class="gacha-note">수량은 최소~최대 범위에서 균등하게 뽑히며, 전설은 100개 고정이에요.</p>';

    html += '<h4 class="gacha-sec">4. 개별 확률 200종 <span>등급 × 거래여부 8개 그룹 · 각 25종</span></h4>';
    D.gradeOrder.forEach(function (g) {
      [false, true].forEach(function (bind) {
        var pool = null;
        D.pools.forEach(function (p) { if (p.grade === g && p.bind === bind) { pool = p; } });
        if (!pool) { return; }
        html += '<details class="gacha-det"><summary><span>' + esc(gradeKo(g)) + ' · ' + (bind ? '귀속' : '거래가능') + '</span>' +
          '<span class="gacha-det__sum">' + fmtPct(pool.pct) + '%</span></summary><div class="gacha-det__inner">' +
          '<table class="gacha-tbl gacha-tbl--items"><thead><tr><th>조각</th><th>가중치</th><th>그룹 내</th><th>1회 전체</th></tr></thead><tbody>';
        pool.items.forEach(function (it) {
          var iico = iconOf(pool, it);
          html += '<tr><td>' + (iico ? '<img class="gacha-itico" src="' + esc(iico) + '" alt="" width="16" height="16" loading="lazy" decoding="async" onerror="this.style.visibility=\'hidden\'">' : '') + esc(it.name) + '</td><td>' + it.w + '</td><td>' + fmtPct(it.pIn) + '%</td><td>' + fmtPct(it.pAll) + '%</td></tr>';
        });
        html += '</tbody></table></div></details>';
      });
    });

    html += '<h4 class="gacha-sec">5. 안내 · 출처</h4>' +
      '<p class="gacha-note">· 거래 가능한 조각과 귀속 조각으로 나뉘어요.</p>' +
      '<p class="gacha-note">· 가호 소환에는 천장·누적 마일리지·뽑기 레벨별 확률 변화 규칙이 없어요.</p>' +
      '<p class="gacha-note">· 12/23 패치 자료 기준이에요.</p>' +
      '<p class="gacha-note">· 개별 200종 확률의 합은 표 기준 100.000%입니다(소수 반올림 때문에 합이 100%와 아주 조금 다를 수 있어요).</p>';
    html += '</div>';
    return html;
  }

  function openSheet() {
    if (!isAllowed()) { return; }
    if (!sheetBuilt && el.sheet) {
      el.sheet.innerHTML = buildSheetHtml();
      sheetBuilt = true;
      var close = $('#gacha-sheet-close', el.sheet);
      if (close) { close.addEventListener('click', closeSheet); }
    }
    if (el.sheet) { el.sheet.hidden = false; }
  }
  function closeSheet() {
    if (el.sheet) { el.sheet.hidden = true; }
  }

  /* ============================================================
     열기 · 닫기 · 이벤트
     ============================================================ */
  function grabDom() {
    el.root = $('#gacha-sim');
    el.panel = $('.gb__panel', el.root);
    el.scroll = $('#gacha-scroll');
    el.scene = $('.gb-scene');
    el.viewSummon = $('#gacha-view-summon');
    el.viewResult = $('#gacha-view-result');
    el.stats = $('#gacha-stats');
    el.results = $('#gacha-results');
    el.resultsCount = $('#gacha-results-count');
    el.sheet = $('#gacha-sheet');
    el.closeBtn = $('#gacha-sim-close');
    el.resetBtn = $('#gacha-reset-btn');
    el.recentBtn = $('#gacha-recent-btn');
    el.pouchCt = $('#gacha-pouch-ct');
    el.pouchRes = $('#gacha-pouch-res');
    el.skipBox = $('#gacha-skip-anim');
  }

  function bind() {
    if (bound) { return; }
    bound = true;
    if (el.root) {
      el.root.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || !t.closest) { return; }
        var pullBtn = t.closest('[data-gacha-pull]');
        if (pullBtn && el.root.contains(pullBtn)) {
          if (!isAllowed()) { close(); return; }
          var n = Number(pullBtn.getAttribute('data-gacha-pull')) || 0;
          if (n === 1 || n === 10 || n === 100) { pull(n); }
          return;
        }
        if (t.closest('[data-gacha-leave]')) { showView('summon'); return; }
        if (t.closest('#gacha-sim-close')) { close(); return; }
        if (t.closest('[data-gacha-rates]')) { openSheet(); return; }
        if (t.closest('#gacha-reset-btn')) {
          if (!isAllowed()) { close(); return; }
          if (pendingTimer) { window.clearTimeout(pendingTimer); pendingTimer = null; }
          busy = false; togglePullDisabled(false);
          if (el.panel) { el.panel.classList.remove('is-summoning'); }
          if (el.scene) { el.scene.classList.remove('is-summoning'); }
          S = freshState();
          saveState();
          renderStats();
          renderPouch();
          renderResults([], false);
          showView('summon');
          if (el.resultsCount) { el.resultsCount.textContent = '초기화했어요'; }
          return;
        }
        if (t.closest('[data-gacha-act="recent"]')) {
          renderResults(S.last, false);
          showView('result');
          return;
        }
      });
    }
    if (el.skipBox) {
      el.skipBox.addEventListener('change', function () { skipAnim = !!el.skipBox.checked; });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !el.root || el.root.hidden) { return; }
      if (el.sheet && !el.sheet.hidden) { closeSheet(); return; }
      if (view === 'result') { showView('summon'); return; }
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
    el.root.hidden = false;
    document.body.classList.add('is-game-open');
    window.YM_GAME_ACTIVE = true;
    renderStats();
    renderPouch();
    renderResults(S.last, false);
    showView('summon');
    if (options.sheet === 'rates') { openSheet(); } else { closeSheet(); }
    if (el.skipBox) { skipAnim = !!el.skipBox.checked; }
    return true;
  }

  function close() {
    if (pendingTimer) { window.clearTimeout(pendingTimer); pendingTimer = null; }
    busy = false; togglePullDisabled(false);
    if (el.panel) { el.panel.classList.remove('is-summoning'); }
    if (el.scene) { el.scene.classList.remove('is-summoning'); }
    if (el.root) { el.root.hidden = true; }
    closeSheet();
    document.body.classList.remove('is-game-open');
    if (!document.querySelector('.survival:not([hidden])')) { window.YM_GAME_ACTIVE = false; }
  }

  window.YM_GACHA_BLESSING = {
    open: open,
    close: close,
    /* 검증용(화면에는 안 나옴) */
    _debug: {
      allowed: isAllowed,
      view: function () { return view; },
      state: function () { return S ? JSON.parse(JSON.stringify(S)) : null; },
      reset: function () { S = freshState(); saveState(); renderStats(); renderPouch(); renderResults([], false); showView('summon'); },
      drawOne: drawOne,
      drawMany: function (n, apply) {
        var out = [];
        for (var i = 0; i < n; i++) { out.push(drawOne()); }
        if (apply) { pull(n); }
        return out;
      },
      simGrades: function (n) {
        var c = { Normal: 0, Rare: 0, Heroic: 0, Legendary: 0 };
        for (var i = 0; i < n; i++) { var r = drawOne(); c[D.pools[r.g].grade] += 1; }
        return c;
      }
    }
  };
})();

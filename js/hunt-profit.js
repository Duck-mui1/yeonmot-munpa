/* 사냥터 수익 · 사냥터 드랍 (v765)
   · 이면 사냥터 112단계의 몹 능력치·화폐 드랍·아이템 드랍을 클라 표에서 그대로 읽어 보여 줍니다.
   · 자료: js/hunt-profit-data.js
   · 화면 두 곳: ① 계산기 탭 「사냥터 수익」 ② 도감 「사냥터 드랍」
   · 가정: 스팟 하나를 혼자 맡음(채널 인원 = 스팟 수) · 재출현 5초 → 1분 180마리(1시간 10,800) 상한
     · 4종 균등 · 드랍 확률은 클라 가중치로 낸 추정치
   · 모르는 값은 「미확인」으로 둡니다. */
(function () {
  var STAGE_WINDOW = 2;          /* 지금 단계 앞뒤로 보여 줄 단계 수 (2 → 5개 버튼) */
  var SPOT_CAP_PER_HOUR = 10800;
  var D = null;
  var state = { stage: 1, killSec: 3, minutes: 60, expand: false, codexSaved: null };
  var CAP_PER_MIN = SPOT_CAP_PER_HOUR / 60;   /* 스팟 하나 분당 상한 = 180 */

  function num(n) {
    if (n === null || n === undefined || !isFinite(n)) { return '미확인'; }
    return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function pct(v) {
    if (!isFinite(v)) { return '미확인'; }
    if (v >= 0.01) { return (v * 100).toFixed(1) + '%'; }
    return (v * 100).toFixed(3) + '%';
  }
  function stageOf(n) {
    if (!D) { return null; }
    for (var i = 0; i < D.stages.length; i++) { if (D.stages[i].s === n) { return D.stages[i]; } }
    return null;
  }

  /* 단계 버튼 줄 — 지금 단계 앞뒤 STAGE_WINDOW개, 양 끝은 있는 것만 */
  function stageBar() {
    var out = '<div class="hp-stages">';
    out += '<button type="button" class="hp-stage__nav" data-hp-stage="' + (state.stage - (STAGE_WINDOW + 1)) + '"' +
      (state.stage - STAGE_WINDOW <= 1 ? ' disabled' : '') + ' aria-label="더 앞 단계">‹</button>';
    for (var d = -STAGE_WINDOW; d <= STAGE_WINDOW; d++) {
      var s = state.stage + d;
      var st = stageOf(s);
      if (!st) { continue; }
      out += '<button type="button" class="hp-stage' + (d === 0 ? ' is-on' : '') + '" data-hp-stage="' + s + '">' +
        '<b>' + s + '</b><em>' + (st.named ? '네임드 제외' : num(st.hp)) + '</em></button>';
    }
    out += '<button type="button" class="hp-stage__nav" data-hp-stage="' + (state.stage + (STAGE_WINDOW + 1)) + '"' +
      (state.stage + STAGE_WINDOW >= 112 ? ' disabled' : '') + ' aria-label="더 뒤 단계">›</button>';
    out += '</div>';
    out += '<label class="hp-jump"><span>단계 직접 입력</span><input type="number" min="1" max="112" step="1" data-hp="stage" value="' + state.stage + '"></label>';
    return out;
  }

  function calc() {
    var st = stageOf(state.stage);
    if (!st) { return null; }
    var perHour = state.killSec > 0 ? 3600 / state.killSec : 0;
    var capped = perHour > SPOT_CAP_PER_HOUR;
    var rate = Math.min(perHour, SPOT_CAP_PER_HOUR);
    var kills = rate * (state.minutes / 60);
    var total = 0, i;
    for (i = 0; i < st.g.length; i++) { total += st.g[i][1] || 0; }
    var rows = [];
    for (i = 0; i < st.g.length; i++) {
      var gname = st.g[i][0], w = st.g[i][1] || 0;
      var p = total > 0 ? w / total : 0;
      var list = (D.groupItems && D.groupItems[gname]) || [];
      var each = list.length ? p / list.length : 0;
      for (var j = 0; j < list.length; j++) {
        var it = list[j];
        var lo = it[2] === null || it[2] === undefined ? 1 : it[2];
        var hi = it[3] === null || it[3] === undefined ? lo : it[3];
        rows.push({ id: it[0], name: it[1], lo: lo, hi: hi, p: each, count: kills * each * ((lo + hi) / 2) });
      }
    }
    rows.sort(function (a, b) { return b.count - a.count; });
    return { st: st, rate: rate, capped: capped, perHour: perHour, kills: kills, rows: rows };
  }

  function itemTable(rows, kills, expandable) {
    var limit = expandable && !state.expand ? 10 : rows.length;
    var out = '<table class="ds-hunt__tbl hp-tbl"><thead><tr><th>아이템</th><th>최소~최대</th><th>기대 개수</th><th>확률(추정)</th></tr></thead><tbody>';
    for (var i = 0; i < rows.length && i < limit; i++) {
      var r = rows[i];
      var cnt = kills === null ? '—' : (r.count >= 1 ? num(r.count) : r.count.toFixed(2));
      out += '<tr><td>' + r.name + '</td><td>' + r.lo + '~' + r.hi + '</td><td>' + cnt + '</td><td>' + pct(r.p) + '</td></tr>';
    }
    if (!rows.length) { out += '<tr><td colspan="4">표에 붙은 드랍이 없습니다</td></tr>'; }
    out += '</tbody></table>';
    if (expandable && rows.length > 10) {
      out += '<button type="button" class="ds-link hp-more" data-hp-more="1">' +
        (state.expand ? '접기' : '전체 보기 (' + rows.length + '종)') + '</button>';
    }
    return out;
  }

  function renderProfit() {
    var box = document.getElementById('hp-body');
    if (!box || !D) { return; }
    var r = calc();
    if (!r) { return; }
    var st = r.st;
    var html = '';
    html += '<p class="ds-hunt__gsum">' + st.s + '단계 · ' + (st.mobs || []).join(' · ') + (st.named ? ' · <b>네임드 제외</b>' : '') + '</p>';
    html += '<div class="ds-hunt__res">';
    html += '<div class="ds-hunt__big"><b>' + num(r.kills) + '</b><em>마리</em><span>' + state.minutes + '분 처치 · 분당 ' + num(r.rate) + '마리' + (r.capped ? ' · 스팟 상한 초과 · ' + CAP_PER_MIN + '으로 계산됨' : '') + '</span></div>';
    html += '<div class="ds-hunt__big"><b>' + (st.cur ? num(st.cur[0] * r.kills) + ' ~ ' + num(st.cur[1] * r.kills) : '미확인') + '</b><em>엽전</em><span>화폐 드랍 기대량</span></div>';
    html += '</div>';
    if (r.capped) {
      html += '<p class="ds-hunt__calc">한 마리 ' + state.killSec + '초면 시간당 ' + num(r.perHour) + '마리인데, 스팟 하나 상한이 ' + num(SPOT_CAP_PER_HOUR) + '마리라 상한으로 계산했습니다.</p>';
    }
    if (!(r.rate > 0)) {
      html += '<p class="ds-hunt__calc">분당 마릿수를 넣어 주세요.</p>';
    } else {
      html += itemTable(r.rows, r.kills, true);
    }
    html += '<p class="ds-hunt__qnote"><b>가정</b> — 스팟 하나를 혼자 맡습니다(채널 인원 = 스팟 수). 스팟 하나는 재출현 5초라 1분 180마리·1시간 10,800마리 상한입니다. 한 단계 4종은 균등하게 나온다고 봤습니다. ' +
      '드랍 확률은 클라 가중치(묶음 값 ÷ 묶음 합계)로 낸 <b>추정치</b>입니다. 상점에서 파는 품목이 아니라 엽전 환산은 화폐 드랍에만 했습니다.</p>';
    html += '<p class="ds-hunt__qnote"><b>출처</b> — fbdataactormonster · fbdataattributemonster(HuntingField_N) · fbdatadropcurrencys · fbdatadropitemgroup · fbdatadropitems · fbdatastringitem · fbdatastringmonster. ' +
      '이름표에 없는 아이템은 「이름 미확인」으로 두었습니다.</p>';
    box.innerHTML = html;
  }

  function renderDrop() {
    var box = document.getElementById('hp-drop-body');
    if (!box || !D) { return; }
    var st = stageOf(state.stage);
    if (!st) { return; }
    var total = 0, i;
    for (i = 0; i < st.g.length; i++) { total += st.g[i][1] || 0; }
    var rows = [];
    for (i = 0; i < st.g.length; i++) {
      var gname = st.g[i][0], w = st.g[i][1] || 0;
      var p = total > 0 ? w / total : 0;
      var list = (D.groupItems && D.groupItems[gname]) || [];
      var each = list.length ? p / list.length : 0;
      for (var j = 0; j < list.length; j++) {
        var it = list[j];
        var lo = it[2] === null || it[2] === undefined ? 1 : it[2];
        var hi = it[3] === null || it[3] === undefined ? lo : it[3];
        rows.push({ id: it[0], name: it[1], lo: lo, hi: hi, p: each, count: 0 });
      }
    }
    rows.sort(function (a, b) { return b.p - a.p; });
    var html = '';
    html += '<p class="ds-hunt__gsum">' + st.s + '단계 · HP ' + num(st.hp) + ' · Hit ' + num(st.hit) + ' · 치명타저항 ' + num(st.crit) + (st.named ? ' · <b>네임드 제외</b>' : '') + '</p>';
    html += '<p class="ds-hunt__gsum">몹 — ' + (st.mobs || []).join(' · ') + '</p>';
    html += '<p class="ds-hunt__calc">화폐 드랍 — ' + (st.cur ? ('엽전 ' + num(st.cur[0]) + ' ~ ' + num(st.cur[1]) + ' (마리당)') : '미확인') + ' · 아이템 ' + rows.length + '종</p>';
    html += itemTable(rows, null, false);
    html += '<p class="ds-hunt__qnote"><b>확률</b>은 클라 가중치(묶음 값 ÷ 묶음 합계)로 낸 <b>추정치</b>입니다. 한 묶음에 아이템이 여러 개면 묶음 확률을 아이템 수로 나눴습니다.</p>';
    html += '<p class="ds-hunt__qnote"><b>출처</b> — fbdatadropcurrencys · fbdatadropitemgroup · fbdatadropitems · fbdatastringitem · fbdatastringmonster.</p>';
    box.innerHTML = html;
  }

  function render() {
    renderProfit();
    renderDrop();
    var bars = document.querySelectorAll('[data-hp-bar]');
    for (var i = 0; i < bars.length; i++) { bars[i].innerHTML = stageBar(); }
  }

  function profitShell() {
    var html = '';
    html += '<section class="ds-sec ds-sec--hunt" id="hp-sec">';
    html += '<div class="ds-sec__head"><span class="ds-sec__num">1</span><h3>사냥터 수익</h3><span class="ds-hint">이면 사냥터 112단계</span></div>';
    html += '<div data-hp-bar="1"></div>';
    html += '<div class="ds-hunt">';
    html += '<label class="ds-hunt__f"><span>한 마리 잡는 데 (초)</span><input type="number" min="0.2" max="60" step="0.1" data-hp="killSec" value="' + state.killSec + '"></label>';
    html += '<label class="ds-hunt__f"><span>분당 처치 마릿수</span><input type="number" min="1" max="600" step="1" data-hp="perMin" value="' + Math.round(60 / state.killSec) + '"><em class="hp-cap">스팟 상한 ' + CAP_PER_MIN + '마리/분</em></label>';
    html += '<label class="ds-hunt__f"><span>계산 시간</span><select data-hp="minutes">' +
      [10, 30, 60, 120].map(function (m) { return '<option value="' + m + '"' + (m === state.minutes ? ' selected' : '') + '>' + m + '분</option>'; }).join('') +
      '</select></label>';
    html += '</div>';
    html += '<div id="hp-body"></div>';
    html += '</section>';
    return html;
  }

  function dropShell() {
    var html = '';
    html += '<div class="hp-drop">';
    html += '<div class="ds-sec__head"><h3>사냥터 드랍</h3><button type="button" class="ds-link" data-hp-drop-back="1">도감으로</button></div>';
    html += '<div data-hp-bar="1"></div>';
    html += '<div id="hp-drop-body"></div>';
    html += '</div>';
    return html;
  }

  function mountProfit() {
    var page = document.getElementById('dosul-body');
    if (!page || document.getElementById('hp-wrap')) { return; }
    var wrap = document.createElement('div');
    wrap.id = 'hp-wrap';
    wrap.style.display = 'none';
    wrap.innerHTML = profitShell();
    page.appendChild(wrap);
    render();
  }

  function showProfit(on) {
    var wrap = document.getElementById('hp-wrap');
    if (!wrap) { return; }
    wrap.style.display = on ? '' : 'none';
    var page = document.getElementById('dosul-body');
    if (!page) { return; }
    var secs = page.querySelectorAll(':scope > section');
    for (var i = 0; i < secs.length; i++) {
      if (secs[i].id === 'hp-sec') { continue; }
      secs[i].style.display = on ? 'none' : '';
    }
    var btns = page.querySelectorAll('[data-calc-mode]');
    for (var j = 0; j < btns.length; j++) {
      var isProfit = btns[j].getAttribute('data-calc-mode') === 'profit';
      btns[j].classList.toggle('is-on', on ? isProfit : (!isProfit && btns[j].classList.contains('is-on')));
      if (on) { btns[j].setAttribute('aria-selected', isProfit ? 'true' : 'false'); }
    }
  }

  function addProfitButton() {
    var mode = document.querySelector('.ds-mode');
    if (!mode || mode.querySelector('[data-calc-mode="profit"]')) { return; }
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ds-mode__btn';
    b.setAttribute('role', 'tab');
    b.setAttribute('data-calc-mode', 'profit');
    b.innerHTML = '<b>사냥터 수익</b><em>이면 단계 · 시간당 벌이</em>';
    mode.appendChild(b);
  }

  /* 도감 — 사냥터 드랍 카드 */
  function addCodexCard() {
    var list = document.querySelector('#screen-codex .codex-list');
    if (!list || list.querySelector('[data-hp-drop]')) { return; }
    var card = document.createElement('div');
    card.className = 'codex-item is-ready';
    card.setAttribute('data-hp-drop', '1');
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.innerHTML = '<span class="codex-item__ic">🎯</span>' +
      '<span class="codex-item__body"><span class="codex-item__title">사냥터 드랍</span>' +
      '<span class="codex-item__sub">이면 112단계 · 화폐·아이템 드랍 전체</span></span>' +
      '<span class="codex-item__end">›</span>';
    list.appendChild(card);
  }

  function openDrop() {
    var body = document.getElementById('codex-body');
    if (!body) { return; }
    if (!state.codexSaved) { state.codexSaved = body.innerHTML; }
    body.innerHTML = dropShell();
    render();
    var sec = document.querySelector('.hp-drop');
    if (sec) { sec.scrollIntoView({ block: 'start' }); }
  }

  function closeDrop() {
    var body = document.getElementById('codex-body');
    if (!body) { return; }
    if (state.codexSaved) { body.innerHTML = state.codexSaved; state.codexSaved = null; }
    addCodexCard();
  }

  function ensure() {
    addProfitButton();
    mountProfit();
    addCodexCard();
  }

  function boot() {
    D = window.YM_HUNT_PROFIT || null;
    ensure();
    var page = document.getElementById('dosul-body');
    if (page && window.MutationObserver) {
      new MutationObserver(function () { ensure(); }).observe(page, { childList: true });
    }
    var codex = document.getElementById('screen-codex');
    if (codex && window.MutationObserver) {
      new MutationObserver(function () { if (!document.querySelector('.hp-drop')) { addCodexCard(); } })
        .observe(codex, { childList: true, subtree: true });
    }
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) { return; }
      var st = t.closest('[data-hp-stage]');
      if (st && !st.disabled) {
        var n = parseInt(st.getAttribute('data-hp-stage'), 10);
        if (n >= 1 && n <= 112) { state.stage = n; render(); }
        e.preventDefault();
        return;
      }
      if (t.closest('[data-hp-more]')) { state.expand = !state.expand; render(); return; }
      if (t.closest('[data-hp-drop]')) { openDrop(); return; }
      if (t.closest('[data-hp-drop-back]')) { closeDrop(); return; }
      var profit = t.closest('[data-calc-mode="profit"]');
      var other = t.closest('[data-calc-mode]');
      if (profit) { e.preventDefault(); e.stopPropagation(); showProfit(true); return; }
      if (other) { showProfit(false); }
    }, true);
    document.addEventListener('change', function (e) {
      var t = e.target;
      var k = t.getAttribute && t.getAttribute('data-hp');
      if (!k) { return; }
      if (k === 'killSec') { var ksRaw = parseFloat(t.value); state.killSec = !(ksRaw > 0) ? 0 : Math.max(0.2, Math.min(60, ksRaw)); }
      if (k === 'perMin') {
        var pmRaw = parseFloat(t.value);
        if (!(pmRaw > 0)) { state.killSec = 0; }
        else {
          var pm = Math.min(600, pmRaw);
          state.killSec = Math.round((60 / pm) * 10) / 10;
          if (state.killSec < 0.2) { state.killSec = 0.2; }
        }
      }
      if (k === 'minutes') { state.minutes = parseInt(t.value, 10) || 60; }
      if (k === 'stage') { var sv = parseInt(t.value, 10) || 1; state.stage = Math.max(1, Math.min(112, sv)); }
      render();
      var ks = document.querySelector('[data-hp="killSec"]');
      var pmi = document.querySelector('[data-hp="perMin"]');
      if (ks) { ks.value = state.killSec > 0 ? state.killSec : ''; }
      if (pmi) { pmi.value = state.killSec > 0 ? Math.round(60 / state.killSec) : ''; }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

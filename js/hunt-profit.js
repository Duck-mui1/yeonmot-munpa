/* 사냥터 수익 계산기 (v764)
   · 이면 사냥터 112단계의 몹 능력치·화폐 드랍·아이템 드랍 묶음을 클라 표에서 그대로 읽어 계산합니다.
   · 자료: js/hunt-profit-data.js (fbdataactormonster · fbdataattributemonster(HuntingField_N) ·
     fbdatadropcurrencys · fbdatadropitemgroup · fbdatadropitems · fbdatastringitem)
   · 가정(화면 각주에 그대로 적습니다)
     - 스팟 하나를 혼자 맡습니다(채널 인원 = 스팟 수).
     - 스팟 하나는 재출현 5초 → 1분 180마리, 1시간 10,800마리 상한.
     - 한 단계 4종은 균등하게 나옵니다.
     - 드랍 확률은 클라 가중치(묶음 값 ÷ 묶음 합계)로 계산한 추정치입니다.
   · 값을 모르는 칸은 「미확인」으로 둡니다. 추측으로 채우지 않습니다. */
(function () {
  var D = null;
  var SPOT_CAP_PER_HOUR = 10800;   /* 스팟 하나 · 재출현 5초 */
  var state = { stage: 1, killSec: 3, minutes: 60, convert: true };

  function won(n) {
    if (n === null || n === undefined || !isFinite(n)) { return '미확인'; }
    return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function pct(v) {
    if (!isFinite(v)) { return '미확인'; }
    if (v >= 0.01) { return (v * 100).toFixed(1) + '%'; }
    return (v * 100).toFixed(3) + '%';
  }

  function stage() {
    if (!D || !D.stages) { return null; }
    for (var i = 0; i < D.stages.length; i++) {
      if (D.stages[i].s === state.stage) { return D.stages[i]; }
    }
    return D.stages[0];
  }

  function calc() {
    var st = stage();
    if (!st) { return null; }
    var perHour = state.killSec > 0 ? 3600 / state.killSec : 0;
    var capped = perHour > SPOT_CAP_PER_HOUR;
    var rate = Math.min(perHour, SPOT_CAP_PER_HOUR);
    var kills = rate * (state.minutes / 60);
    /* 화폐 */
    var cur = st.cur || null;
    var curMin = cur ? cur[0] * kills : null;
    var curMax = cur ? cur[1] * kills : null;
    /* 아이템 — 묶음 가중치 합계로 확률을 냅니다 */
    var total = 0, i;
    for (i = 0; i < st.g.length; i++) { total += st.g[i][1] || 0; }
    var rows = [];
    for (i = 0; i < st.g.length; i++) {
      var name = st.g[i][0], w = st.g[i][1] || 0;
      var p = total > 0 ? w / total : 0;
      var list = (D.groupItems && D.groupItems[name]) || [];
      /* 한 묶음에 아이템이 여러 개면 그 묶음 확률을 아이템 수로 나눕니다 */
      var each = list.length > 0 ? p / list.length : 0;
      for (var j = 0; j < list.length; j++) {
        var it = list[j];
        var lo = it[2] === null || it[2] === undefined ? 1 : it[2];
        var hi = it[3] === null || it[3] === undefined ? lo : it[3];
        var avg = (lo + hi) / 2;
        rows.push({ id: it[0], name: it[1], p: each, lo: lo, hi: hi, count: kills * each * avg });
      }
    }
    rows.sort(function (a, b) { return b.count - a.count; });
    return { st: st, rate: rate, capped: capped, perHour: perHour, kills: kills, curMin: curMin, curMax: curMax, items: rows };
  }

  function stageLabel(s) {
    var st = D.stages[s - 1];
    if (!st) { return s + '단계'; }
    var named = st.named ? ' · 네임드 제외' : '';
    return s + '단계 · HP ' + won(st.hp) + ' · Hit ' + won(st.hit) + named;
  }

  function render() {
    var box = document.getElementById('hp-body');
    if (!box || !D) { return; }
    var r = calc();
    if (!r) { return; }
    var st = r.st;
    var html = '';
    html += '<p class="ds-hunt__gsum">' + st.s + '단계 · 몹 ' + (st.mobs || []).join(' · ') + (st.named ? ' · <b>네임드 제외</b>' : '') + '</p>';
    html += '<div class="ds-hunt__res">';
    html += '<div class="ds-hunt__big"><b>' + won(r.kills) + '</b><em>마리</em><span>' + state.minutes + '분 처치' + (r.capped ? ' · 스팟 상한에 걸림' : '') + '</span></div>';
    html += '<div class="ds-hunt__big"><b>' + (r.curMin === null ? '미확인' : won(r.curMin) + ' ~ ' + won(r.curMax)) + '</b><em>엽전</em><span>화폐 드랍 기대량</span></div>';
    html += '</div>';
    if (r.capped) {
      html += '<p class="ds-hunt__calc">한 마리 ' + state.killSec + '초면 시간당 ' + won(r.perHour) + '마리인데, 스팟 하나 상한이 ' + won(SPOT_CAP_PER_HOUR) + '마리라 상한으로 계산했습니다.</p>';
    }
    html += '<table class="ds-hunt__tbl"><thead><tr><th>아이템</th><th>기대 개수</th><th>확률(추정)</th></tr></thead><tbody>';
    var shown = 0;
    for (var i = 0; i < r.items.length && shown < 12; i++) {
      var it = r.items[i];
      if (!(it.count > 0)) { continue; }
      html += '<tr><td>' + it.name + '</td><td>' + (it.count >= 1 ? won(it.count) : it.count.toFixed(2)) + '</td><td>' + pct(it.p) + '</td></tr>';
      shown++;
    }
    if (!shown) { html += '<tr><td colspan="3">표에 붙은 드랍이 없습니다</td></tr>'; }
    html += '</tbody></table>';
    html += '<p class="ds-hunt__qnote"><b>가정</b> — 스팟 하나를 혼자 맡습니다(채널 인원 = 스팟 수). 스팟 하나는 재출현 5초라 1분 180마리·1시간 10,800마리 상한입니다. 한 단계 4종은 균등하게 나온다고 봤습니다. ' +
      '드랍 확률은 클라 가중치(묶음 값 ÷ 묶음 합계)로 낸 <b>추정치</b>입니다. 상점에서 파는 품목이 아니라 엽전 환산은 화폐 드랍에만 했습니다.</p>';
    html += '<p class="ds-hunt__qnote"><b>출처</b> — fbdataactormonster · fbdataattributemonster(HuntingField_N) · fbdatadropcurrencys · fbdatadropitemgroup · fbdatadropitems · fbdatastringitem. ' +
      '이름이 표에 없는 아이템은 「이름 미확인」으로 두었습니다.</p>';
    box.innerHTML = html;
  }

  function shell() {
    var html = '';
    html += '<section class="ds-sec ds-sec--hunt" id="hp-sec">';
    html += '<div class="ds-sec__head"><span class="ds-sec__num">1</span><h3>사냥터 수익</h3><span class="ds-hint" id="hp-hint">이면 사냥터 112단계</span></div>';
    html += '<div class="ds-hunt">';
    html += '<label class="ds-hunt__f"><span>사냥터</span><select data-hp="stage">';
    for (var s = 1; s <= 112; s++) {
      html += '<option value="' + s + '">' + stageLabel(s) + '</option>';
    }
    html += '</select></label>';
    html += '<label class="ds-hunt__f"><span>한 마리 잡는 데 (초)</span><input type="number" min="0.2" max="60" step="0.1" data-hp="killSec" value="' + state.killSec + '"></label>';
    html += '<label class="ds-hunt__f"><span>계산 시간</span><select data-hp="minutes">' +
      [10, 30, 60, 120].map(function (m) { return '<option value="' + m + '"' + (m === state.minutes ? ' selected' : '') + '>' + m + '분</option>'; }).join('') +
      '</select></label>';
    html += '</div>';
    html += '<div id="hp-body"></div>';
    html += '</section>';
    return html;
  }

  function mount() {
    var page = document.getElementById('dosul-body');
    if (!page || document.getElementById('hp-wrap')) { return; }
    var wrap = document.createElement('div');
    wrap.id = 'hp-wrap';
    wrap.style.display = 'none';
    wrap.innerHTML = shell();
    page.appendChild(wrap);
    wrap.addEventListener('change', function (e) {
      var t = e.target;
      var k = t.getAttribute && t.getAttribute('data-hp');
      if (!k) { return; }
      if (k === 'stage') { state.stage = parseInt(t.value, 10) || 1; }
      if (k === 'killSec') { state.killSec = Math.max(0.2, Math.min(60, parseFloat(t.value) || 3)); }
      if (k === 'minutes') { state.minutes = parseInt(t.value, 10) || 60; }
      render();
    });
    render();
  }

  function show(on) {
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

  function addButton() {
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

  function ensure() {
    addButton();
    mount();
  }

  function boot() {
    D = window.YM_HUNT_PROFIT || null;
    ensure();
    /* 계산기 화면은 로그인·탭 전환 뒤에 그려지므로, 그때마다 다시 붙입니다 */
    var page = document.getElementById('dosul-body');
    if (page && window.MutationObserver) {
      new MutationObserver(function () { ensure(); }).observe(page, { childList: true });
    }
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (t && t.closest && t.closest('.tab[data-tab="dosul"]')) {
        window.setTimeout(ensure, 120);
      }
    }, true);
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) { return; }
      var profit = t.closest('[data-calc-mode="profit"]');
      var other = t.closest('[data-calc-mode]');
      if (profit) {
        e.preventDefault();
        e.stopPropagation();
        show(true);
        return;
      }
      if (other) { show(false); }
    }, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

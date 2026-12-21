/* 비경 수익 · 비경 드랍 (v815)
   · 비경(강화·지원·엽전·전래동화) 한 곳에서 1시간 기대 드랍을 계산합니다.
   · 자료: js/bigyeong-data.js (오즈 대조 2026-12-21 · 42곳 373줄)
   · 계산식: 분당 처치 수 × 60 × 한 마리 기대 개수 = 1시간 기대 개수
   · 만귀비경(SecretDen)은 확정 전이라 넣지 않았습니다.
   · 모르는 값은 「미확인」으로 둡니다. */
(function () {
  var CAP_PER_MIN = 180;      /* 스팟 하나 분당 상한 — 사냥터 수익과 같은 기준 */
  var D = null;
  var state = { group: 'enh', entry: '', perMin: 60 };

  function num(n) {
    if (n === null || n === undefined || !isFinite(n)) { return '미확인'; }
    return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function pct(v) {
    if (!isFinite(v)) { return '미확인'; }
    if (v >= 0.01) { return (v * 100).toFixed(1) + '%'; }
    if (v >= 0.00001) { return (v * 100).toFixed(3) + '%'; }
    return (v * 100).toFixed(4) + '%';
  }
  function expNum(v) {
    if (!isFinite(v)) { return '미확인'; }
    if (v >= 100) { return num(v); }
    if (v >= 0.1) { return v.toFixed(2); }
    if (v >= 0.01) { return v.toFixed(3); }
    if (v >= 0.001) { return v.toFixed(4); }
    if (v >= 0.0001) { return v.toFixed(5); }
    return v.toFixed(6);
  }
  function iconOf(id) {
    var M = (typeof window !== 'undefined' && window.YM_ITEM_ICON) || null;
    var src = M ? M[String(id)] : null;
    if (!src) { return ''; }
    return '<img class="hp-itico" src="' + src + '" alt="" width="18" height="18" loading="lazy">';
  }
  function groupOf(key) {
    if (!D) { return null; }
    for (var i = 0; i < D.groups.length; i++) { if (D.groups[i].key === key) { return D.groups[i]; } }
    return null;
  }
  function entryOf(g, k) {
    if (!g) { return null; }
    for (var i = 0; i < g.entries.length; i++) { if (g.entries[i].k === k) { return g.entries[i]; } }
    return g.entries[0] || null;
  }

  /* ---------------------------------------------------------------- 화면 */
  function groupBar(g) {
    var out = '<div class="bg-grps">';
    for (var i = 0; i < D.groups.length; i++) {
      var x = D.groups[i];
      out += '<button type="button" class="bg-grp' + (x.key === g.key ? ' is-on' : '') + '" data-bg-group="' + x.key + '">' +
        x.label + '</button>';
    }
    out += '</div>';
    return out;
  }

  function entryBar(g, e) {
    var out = '<div class="hp-stages bg-entries">';
    for (var i = 0; i < g.entries.length; i++) {
      var x = g.entries[i];
      out += '<button type="button" class="hp-stage' + (x.k === e.k ? ' is-on' : '') + '" data-bg-entry="' + x.k + '">' +
        x.title + '</button>';
    }
    out += '</div>';
    return out;
  }

  function calcRows(e) {
    var perMin = Math.max(0, Math.min(CAP_PER_MIN, Number(state.perMin) || 0));
    var perHour = perMin * 60;
    var rows = [];
    var sum = 0;
    for (var i = 0; i < e.rows.length; i++) {
      var r = e.rows[i];
      var hour = perHour * r[5];
      sum += hour;
      rows.push({ id: r[0], name: r[1], p: r[2], lo: r[3], hi: r[4], hour: hour });
    }
    rows.sort(function (a, b) { return b.hour - a.hour; });
    return { rows: rows, sum: sum, perMin: perMin, perHour: perHour };
  }

  function resultBlock(g, e) {
    var c = calcRows(e);
    var isCoin = g.key === 'coin';
    var out = '';
    out += '<div class="hp-block"><p class="hp-block__title">1시간 기대 드랍' +
      '<span class="hp-block__unit">분당 ' + num(c.perMin) + '마리</span></p>';
    out += '<div class="hp-wrap-scroll"><table class="ds-hunt__tbl hp-tbl"><thead><tr>' +
      '<th class="bg-tbl__ico"></th><th>아이템</th><th>개수</th><th>한 마리 확률</th><th>1시간 기대</th>' +
      '</tr></thead><tbody>';
    if (!c.rows.length) {
      out += '<tr><td></td><td>표시할 품목이 없습니다</td><td colspan="3"></td></tr>';
    }
    for (var i = 0; i < c.rows.length; i++) {
      var r = c.rows[i];
      out += '<tr><td class="bg-tbl__ico">' + iconOf(r.id) + '</td>' +
        '<td class="bg-tbl__name" title="' + r.name + '">' + r.name + '</td>' +
        '<td>' + (r.lo === r.hi ? (r.lo + '개') : (r.lo + '~' + r.hi + '개')) + '</td>' +
        '<td>' + pct(r.p) + '</td>' +
        '<td><b>' + expNum(r.hour) + '</b></td></tr>';
    }
    out += '</tbody></table></div>';
    out += '<p class="hp-zone__line">한 시간 기대 합계 <b>' + expNum(c.sum) + '개</b>' +
      (isCoin ? '' : ' · 등급이 섞여 있어 합계는 참고용입니다') + '</p>';
    if (isCoin) {
      out += '<p class="hp-zone__line hp-zone__line--unk">보따리 안에 든 엽전 양은 서버에서 정해져 <b>미확인</b>입니다. ' +
        '보따리 개수까지만 계산합니다.</p>';
    }
    return out;
  }

  function shell() {
    var g = groupOf(state.group);
    var e = entryOf(g, state.entry);
    if (e) { state.entry = e.k; }
    var html = '';
    html += '<section class="ds-sec ds-sec--hunt" id="bg-sec">';
    html += '<div class="ds-sec__head"><span class="ds-sec__num">1</span><h3>비경 종류</h3>' +
      '<span class="ds-hint">42곳 · 한 마리 기준</span></div>';
    if (!g) { html += '<p class="hp-zone__line hp-zone__line--unk">비경 자료를 읽지 못했습니다.</p></section>'; return html; }
    html += groupBar(g);
    html += entryBar(g, e);
    html += '<p class="hp-zone__line">' + e.title + (e.power ? (' · 권장 전투력 <b>' + num(e.power) + '</b>') : '') +
      (g.unit === '단계' ? '' : ' · 단계가 없는 구역이라 구역 이름으로 표시합니다') + '</p>';
    html += '<div class="hp-pm"><span>분당 처치 수</span>' +
      '<label class="hp-pm__f"><em>마리/분</em>' +
      '<input type="number" min="1" max="' + CAP_PER_MIN + '" step="1" data-bg-pm="1" value="' + (state.perMin || '') + '"></label></div>';
    html += '<p class="hp-zone__line">비경은 구역·단계 하나로 드랍이 정해져 몹 배치 비율을 섞지 않습니다. ' +
      '분당 마릿수는 게임 자료에 없어 직접 입력한 <b>입력값</b>으로 계산하고, 한 스팟 상한은 ' + CAP_PER_MIN + '마리/분입니다.</p>';
    html += resultBlock(g, e);
    html += '<div class="hp-badge">확률은 게임 클라이언트 자료의 드랍 가중치를 한 마리 기준으로 편 값입니다. ' +
      '1시간 기대 = 분당 처치 수 × 60 × 한 마리 기대 개수.</div>';
    html += '</section>';
    return html;
  }

  function render() {
    var box = document.getElementById('bg-body');
    if (!box) { return; }
    box.innerHTML = shell();
  }

  function mount() {
    var page = document.getElementById('dosul-body');
    if (!page || document.getElementById('bg-wrap')) { return; }
    var wrap = document.createElement('div');
    wrap.id = 'bg-wrap';
    wrap.style.display = 'none';
    wrap.innerHTML = '<div id="bg-body"></div>';
    page.appendChild(wrap);
    render();
  }

  function show(on) {
    var wrap = document.getElementById('bg-wrap');
    if (!wrap) { return; }
    wrap.style.display = on ? '' : 'none';
    var page = document.getElementById('dosul-body');
    if (!page) { return; }
    page.classList.toggle('ds-page--bigyeong', !!on);
    var secs = page.querySelectorAll(':scope > section');
    for (var i = 0; i < secs.length; i++) {
      if (secs[i].id === 'bg-sec') { continue; }
      secs[i].style.display = on ? 'none' : '';
    }
    var hp = document.getElementById('hp-wrap');
    if (hp && on) { hp.style.display = 'none'; }
    var btns = page.querySelectorAll('[data-calc-mode]');
    for (var j = 0; j < btns.length; j++) {
      var mine = btns[j].getAttribute('data-calc-mode') === 'bigyeong';
      if (on) {
        btns[j].classList.toggle('is-on', mine);
        btns[j].setAttribute('aria-selected', mine ? 'true' : 'false');
      } else if (mine) {
        btns[j].classList.remove('is-on');
        btns[j].setAttribute('aria-selected', 'false');
      }
    }
  }

  function addModeButton() {
    var mode = document.querySelector('.ds-mode');
    if (!mode || mode.querySelector('[data-calc-mode="bigyeong"]')) { return; }
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ds-mode__btn';
    b.setAttribute('role', 'tab');
    b.setAttribute('data-calc-mode', 'bigyeong');
    b.innerHTML = '<b>비경 수익</b><em>비경 · 시간당 드랍</em>';
    mode.appendChild(b);
  }

  function ensure() {
    addModeButton();
    mount();
  }

  function boot() {
    D = window.YM_BIGYEONG || null;
    ensure();
    var page = document.getElementById('dosul-body');
    if (page && window.MutationObserver) {
      new MutationObserver(function () { ensure(); }).observe(page, { childList: true });
    }
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) { return; }
      var gp = t.closest('[data-bg-group]');
      if (gp) {
        state.group = gp.getAttribute('data-bg-group');
        var g0 = groupOf(state.group);
        state.entry = g0 && g0.entries[0] ? g0.entries[0].k : '';
        render();
        e.preventDefault();
        return;
      }
      var en = t.closest('[data-bg-entry]');
      if (en) { state.entry = en.getAttribute('data-bg-entry'); render(); e.preventDefault(); return; }
      var mine = t.closest('[data-calc-mode="bigyeong"]');
      var other = t.closest('[data-calc-mode]');
      if (mine) { e.preventDefault(); e.stopPropagation(); show(true); return; }
      if (other) { show(false); }
    }, true);
    document.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) { return; }
      if (t.getAttribute('data-bg-pm')) {
        var v = parseFloat(t.value);
        state.perMin = v > 0 ? Math.min(CAP_PER_MIN, v) : '';
        render();
      }
    });
  }

  if (typeof window !== 'undefined') {
    window.YM_BIGYEONG_API = { groups: function () { return D ? D.groups : []; } };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

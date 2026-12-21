/* 회피·치명타 계산기 (v819)
   · 이면 단계(몹 4종)를 고르고 내 회피·치명타 적중을 넣으면 회피율·치명타율이 나옵니다.
   · 몹 정확도·치명타 저항은 js/hunt2d-data.js 의 이면 단계 값(게임 클라이언트 자료)을 그대로 씁니다.
   · 식(클라이언트 확정): 회피율 = 1 − 1.8 × 몹정확도 ÷ (몹정확도 + 내회피) · 상한 100%
     치명타율 = 0.8 × (내 치명타 적중 − 몹 치명타 저항) ÷ (내 치명타 적중 + 몹 치명타 저항) · 상한 80%
   · 몹 회피 값은 게임 자료에 없어 명중률은 「미확인」으로 둡니다. */
(function () {
  var D = null;
  var state = { stage: 35, dodge: '', critHit: '' };

  function num(n) {
    if (n === null || n === undefined || !isFinite(n)) { return '미확인'; }
    return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function pct(v) {
    if (!isFinite(v)) { return '미확인'; }
    return (Math.round(v * 10) / 10).toFixed(1) + '%';
  }
  function stageOf(n) {
    if (!D) { return null; }
    for (var i = 0; i < D.length; i++) { if (D[i][0] === n) { return D[i]; } }
    return null;
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /* 회피율 — 몹 정확도와 내 회피 */
  function dodgeRate(mobHit, myDodge) {
    if (!(mobHit > 0)) { return null; }
    var d = Number(myDodge) || 0;
    if (d <= 0) { return 0; }
    return clamp((1 - 1.8 * mobHit / (mobHit + d)) * 100, 0, 100);
  }
  /* 치명타율 — 내 치명타 적중과 몹 치명타 저항 */
  function critRate(myHit, mobRes) {
    var A = Math.max(Number(myHit) || 0, 0), B = Math.max(Number(mobRes) || 0, 0);
    if (A + B <= 0) { return 0; }
    return Math.min(Math.max((A - B) / (A + B), 0) * 0.8 * 100, 80);
  }

  function stageBar() {
    var out = '<div class="dc-stage"><button type="button" class="hp-mstage__nav" data-dc-nav="-1"' +
      (state.stage <= 1 ? ' disabled' : '') + '>‹</button>' +
      '<b class="hp-mstage__cur">' + state.stage + '단계</b>' +
      '<button type="button" class="hp-mstage__nav" data-dc-nav="1"' +
      (state.stage >= 112 ? ' disabled' : '') + '>›</button>' +
      '<label class="hp-jump"><span>단계 직접 입력</span>' +
      '<input type="number" min="1" max="112" step="1" data-dc-stage="1" value="' + state.stage + '"></label></div>';
    return out;
  }

  function shell() {
    var st = stageOf(state.stage);
    var html = '';
    html += '<section class="ds-sec ds-sec--hunt" id="dc-sec">';
    html += '<div class="ds-sec__head"><span class="ds-sec__num">1</span><h3>몹 고르기</h3>' +
      '<span class="ds-hint">이면 1~112단계</span></div>';
    if (!st) { html += '<p class="hp-zone__line hp-zone__line--unk">이면 단계 자료를 읽지 못했습니다.</p></section>'; return html; }
    html += stageBar();
    html += '<p class="hp-zone__line">' + state.stage + '단계 몹 — ' + (st[10] || []).join(' · ') + '</p>';
    html += '<p class="hp-zone__line">몹 정확도 <b>' + num(st[4]) + '</b> · 몹 치명타 저항 <b>' + num(st[5]) + '</b> · ' +
      '몹 회피 <b>없음</b>(게임 자료에 값이 없습니다)</p>';

    var dr = dodgeRate(st[4], state.dodge);
    var cr = critRate(state.critHit, st[5]);

    html += '<div class="ds-sec__head dc-head2"><span class="ds-sec__num">2</span><h3>내 값</h3>' +
      '<span class="ds-hint">게임 상세 스펙 창 숫자</span></div>';
    html += '<div class="hp-pm">' +
      '<label class="hp-pm__f"><em>내 회피</em><input type="number" min="0" step="1" data-dc-in="dodge" value="' + state.dodge + '"></label>' +
      '<label class="hp-pm__f"><em>내 치명타 적중</em><input type="number" min="0" step="1" data-dc-in="crit" value="' + state.critHit + '"></label>' +
      '</div>';

    html += '<div class="dc-out">' +
      '<div class="dc-card"><span>회피율</span><b>' + (dr === null ? '미확인' : pct(dr)) + '</b>' +
      '<em>' + (state.dodge === '' || Number(state.dodge) <= 0 ? '내 회피를 넣으면 나옵니다' : '몹 공격을 피하는 비율') + '</em></div>' +
      '<div class="dc-card"><span>치명타율</span><b>' + (state.critHit === '' ? '미확인' : pct(cr)) + '</b>' +
      '<em>' + (state.critHit === '' ? '내 치명타 적중을 넣으면 나옵니다' : '상한 80%') + '</em></div>' +
      '<div class="dc-card dc-card--unk"><span>명중률</span><b>미확인</b><em>몹 회피 값이 자료에 없습니다</em></div>' +
      '</div>';

    html += '<p class="hp-zone__line">회피율 = 1 − 1.8 × 몹 정확도 ÷ (몹 정확도 + 내 회피) · 상한 100%</p>';
    html += '<p class="hp-zone__line">치명타율 = 0.8 × (내 치명타 적중 − 몹 치명타 저항) ÷ (내 치명타 적중 + 몹 치명타 저항) · 상한 80%</p>';
    html += '<div class="hp-badge">몹 정확도·치명타 저항은 게임 클라이언트 자료의 이면 단계 값입니다. 같은 단계 몹 4종은 값이 같습니다.</div>';
    html += '</section>';
    return html;
  }

  function render() {
    var box = document.getElementById('dc-body');
    if (!box) { return; }
    box.innerHTML = shell();
  }

  function mount() {
    var page = document.getElementById('dosul-body');
    if (!page || document.getElementById('dc-wrap')) { return; }
    var wrap = document.createElement('div');
    wrap.id = 'dc-wrap';
    wrap.style.display = 'none';
    wrap.innerHTML = '<div id="dc-body"></div>';
    page.appendChild(wrap);
    render();
  }

  function show(on) {
    var wrap = document.getElementById('dc-wrap');
    if (!wrap) { return; }
    wrap.style.display = on ? '' : 'none';
    var page = document.getElementById('dosul-body');
    if (!page) { return; }
    page.classList.toggle('ds-page--dodge', !!on);
    var secs = page.querySelectorAll(':scope > section');
    for (var i = 0; i < secs.length; i++) {
      if (secs[i].id === 'dc-sec') { continue; }
      secs[i].style.display = on ? 'none' : '';
    }
    if (on) {
      var hp = document.getElementById('hp-wrap'); if (hp) { hp.style.display = 'none'; }
      var bg = document.getElementById('bg-wrap'); if (bg) { bg.style.display = 'none'; }
    }
    var btns = page.querySelectorAll('[data-calc-mode]');
    for (var j = 0; j < btns.length; j++) {
      var mine = btns[j].getAttribute('data-calc-mode') === 'dodge';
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
    if (!mode || mode.querySelector('[data-calc-mode="dodge"]')) { return; }
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ds-mode__btn';
    b.setAttribute('role', 'tab');
    b.setAttribute('data-calc-mode', 'dodge');
    b.innerHTML = '<b>회피·치명타</b><em>몹 단계 · 피격·치명 확률</em>';
    mode.appendChild(b);
  }

  function ensure() {
    addModeButton();
    mount();
  }

  function boot() {
    D = (window.YM_HUNT2D_DATA && window.YM_HUNT2D_DATA.stages) || null;
    ensure();
    var page = document.getElementById('dosul-body');
    if (page && window.MutationObserver) {
      new MutationObserver(function () { ensure(); }).observe(page, { childList: true });
    }
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) { return; }
      var nv = t.closest('[data-dc-nav]');
      if (nv && !nv.disabled) {
        var n = state.stage + parseInt(nv.getAttribute('data-dc-nav'), 10);
        state.stage = Math.max(1, Math.min(112, n));
        render(); e.preventDefault(); return;
      }
      var mine = t.closest('[data-calc-mode="dodge"]');
      var other = t.closest('[data-calc-mode]');
      if (mine) { e.preventDefault(); e.stopPropagation(); show(true); return; }
      if (other) { show(false); }
    }, true);
    document.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) { return; }
      if (t.getAttribute('data-dc-stage')) {
        var v = parseInt(t.value, 10);
        if (v >= 1 && v <= 112) { state.stage = v; render(); }
        return;
      }
      var k = t.getAttribute('data-dc-in');
      if (k) {
        var n2 = parseFloat(t.value);
        var val = (n2 > 0) ? Math.min(999999, n2) : '';
        if (k === 'dodge') { state.dodge = val; } else { state.critHit = val; }
        render();
      }
    });
  }

  if (typeof window !== 'undefined') {
    window.YM_DODGE_CRIT_API = { dodgeRate: dodgeRate, critRate: critRate };
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

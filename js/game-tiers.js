/* 미니게임 달성 보상 구간표 (12/2 준형 님 요청, v147 표기 수정)
   - 각 게임 화면 하단에 점수 구간과 구간마다 받는 보상(구간마다 500P)을 보여 줍니다.
   - v147: 칸마다 「500P」. 예전 표기(누적 500~2,500P)는 마지막 구간에 한 번에 2,500P를 주는 것처럼 읽혀 고침.
     ✓ 는 「이번 판 점수」가 아니라 「이미 받은 구간」 표시여야 해서, 지급 기록을 읽는 데이터가 준비될 때까지 ✓ 는 보여 주지 않습니다.
   - 표시용입니다. 실제 지급은 서버 규칙(게임별 주 1회·누적 총액·차액 지급)이 따로 처리하고, 여기서는 지급을 계산하지 않아요.
   - 구간 값은 myhome.js 보상 설명과 같은 값입니다. 생존기는 점수가 1/100초 단위(1000 = 10초). */
(function () {
  'use strict';
  var GAMES = {
    gyeongdan: { id: 'gd-tiers', at: [30000, 50000, 100000, 150000, 300000], fmt: manwon },
    sinsupang: { id: 'sp-tiers', at: [5000, 7000, 8000, 10000, 15000], fmt: comma },
    sinsumoa: { id: 'sm-tiers', at: [20000, 40000, 70000, 100000, 150000], fmt: manwon },
    survival: { id: 'sv-tiers', at: [1000, 2000, 3000, 4000, 5000], fmt: seconds }
  };
  function comma(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function manwon(n) { return (n % 10000 === 0) ? (n / 10000) + '만' : comma(n); }
  function seconds(n) { return (n / 100) + '초'; }

  function build(g, node) {
    var h = '';
    g.at.forEach(function (v, i) {
      h += '<li class="gt-cell" data-i="' + i + '"><span class="gt-at">' + g.fmt(v) + (i === g.at.length - 1 ? '+' : '') + '</span>' +
        '<span class="gt-pt">' + '500P</span></li>';
    });
    node.innerHTML = '<p class="gt-title">구간마다 500P <em>(최대 2,500P · 게임별 주 1회)</em></p><ul class="gt-list">' + h + '</ul>';
    node.setAttribute('data-built', '1');
  }

  function update(key, score) {
    var g = GAMES[key];
    if (!g) { return; }
    var node = document.getElementById(g.id);
    if (!node) { return; }
    if (!node.getAttribute('data-built')) { build(g, node); }
    var s = Math.max(0, Number(score) || 0);
    var cells = node.querySelectorAll('.gt-cell');
    var reached = 0;
    for (var i = 0; i < cells.length; i++) {
      var on = s >= g.at[i];
      if (on) { reached = i + 1; }
      /* v147: 이번 판 점수로는 ✓ 를 켜지 않음 (받은 구간 데이터 준비 전). 받은 구간은 setReceived() 로만 표시. */
    }
    if (node.getAttribute('data-reached') !== String(reached)) { node.setAttribute('data-reached', String(reached)); }
  }

  /* 받은 구간 표시용 자리 — 지급 기록 데이터가 준비되면 n(받은 칸 수 0~5)을 넣어 호출합니다. 지금은 아무도 호출하지 않아요. */
  function setReceived(key, n) {
    var g = GAMES[key];
    var node = g && document.getElementById(g.id);
    if (!node) { return; }
    if (!node.getAttribute('data-built')) { build(g, node); }
    var cells = node.querySelectorAll('.gt-cell');
    for (var i = 0; i < cells.length; i++) { cells[i].classList.toggle('is-done', i < (Number(n) || 0)); }
  }

  window.YM_TIERS = { update: update, setReceived: setReceived, _games: GAMES };
})();

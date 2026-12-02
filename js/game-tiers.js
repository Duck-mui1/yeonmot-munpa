/* 미니게임 달성 보상 구간표 (12/2 준형 님 요청)
   - 각 게임 화면 하단에 점수 구간별 보상(500~2,500P)을 보여 주고, 이번 판 점수가 넘은 구간을 달성 표시합니다.
   - 표시용입니다. 실제 지급은 서버 규칙(주 1회·누적 총액·차액 지급)이 따로 처리하고, 여기서는 지급을 계산하지 않아요.
   - 구간 값은 myhome.js 보상 설명과 같은 값입니다. 생존기는 점수가 1/100초 단위(1000 = 10초). */
(function () {
  'use strict';
  var REWARD = [500, 1000, 1500, 2000, 2500];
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
        '<span class="gt-pt">' + comma(REWARD[i]) + 'P</span></li>';
    });
    node.innerHTML = '<p class="gt-title">달성 보상 <em>(이번 판 점수 기준)</em></p><ul class="gt-list">' + h + '</ul>';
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
      if (cells[i].classList.contains('is-done') !== on) { cells[i].classList.toggle('is-done', on); }
    }
    if (node.getAttribute('data-reached') !== String(reached)) { node.setAttribute('data-reached', String(reached)); }
  }

  window.YM_TIERS = { update: update, _games: GAMES };
})();

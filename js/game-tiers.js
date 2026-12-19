/* 미니게임 달성 보상 구간표 (12/2 준형 님 요청, v147 표기 수정)
   - 각 게임 화면 하단에 점수 구간과 구간마다 받는 보상(구간마다 500P)을 보여 줍니다.
   - v147: 칸마다 「500P」. 예전 표기(누적 500~2,500P)는 마지막 구간에 한 번에 2,500P를 주는 것처럼 읽혀 고침.
     ✓ 는 「이미 받은 구간」(지급 기록 기준, v148)입니다. 이번 판 점수로는 켜지 않아요.
   - 표시용입니다. 실제 지급은 서버 규칙(게임별 주 1회·누적 총액·차액 지급)이 따로 처리하고, 여기서는 지급을 계산하지 않아요.
   - 구간 값은 myhome.js 보상 설명과 같은 값입니다. 생존기는 점수가 1/100초 단위(1000 = 10초). */
(function () {
  'use strict';
  var GAMES = {
    gyeongdan: { id: 'gd-tiers', at: [30000, 50000, 100000, 150000, 300000], fmt: manwon },
    sinsupang: { id: 'sp-tiers', at: [5000, 7000, 8000, 10000, 15000], fmt: comma },
    sinsumoa: { id: 'sm-tiers', at: [20000, 40000, 70000, 100000, 150000], fmt: manwon },
    survival: { id: 'sv-tiers', at: [1000, 2000, 3000, 4000, 5000], fmt: seconds },
    /* 연못보글 — 12/7 15:18 준형 님 확정: 구간 2,000·3,000·4,000·6,000·8,000점, 구간마다 500P(다른 미니게임과 같은 방식·주 1회·누계 최대 2,500P) */
    bobble: { id: 'bb-tiers', at: [2000, 3000, 4000, 6000, 8000], fmt: comma },
    /* 오리 대모험 — 12/8 준형 님 확정: 초당점수(점수÷플레이 초) 30·40·50·60·100, 구간마다 500P(주 1회·누계 최대 2,500P) */
    duckrun: { id: 'dk-tiers', at: [30, 40, 50, 60, 100], fmt: persec },
    /* 연못 두더지 뿅 — 12/20: 점수 3,000·6,000·10,000·15,000·25,000, 구간마다 500P(주 1회·누계 최대 2,500P) */
    mole: { id: 'ml-tiers', at: [3000, 6000, 10000, 15000, 25000], fmt: comma }
  };
  function comma(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function manwon(n) { return (n % 10000 === 0) ? (n / 10000) + '만' : comma(n); }
  function persec(n) { return '초당 ' + n; }
  function seconds(n) { return (n / 100) + '초'; }

  function build(g, node) {
    var h = '';
    var pts = g.pts || null;   /* 칸마다 받는 보상. 없으면 기존 4종처럼 칸마다 500P */
    g.at.forEach(function (v, i) {
      h += '<li class="gt-cell" data-i="' + i + '"><span class="gt-at">' + g.fmt(v) + (i === g.at.length - 1 ? '+' : '') + '</span>' +
        '<span class="gt-pt">' + (g.tbd ? '준비 중' : (pts ? pts[i] : 500) + 'P') + '</span></li>';
    });
    var total = pts ? pts.reduce(function (a, b) { return a + b; }, 0) : 500 * g.at.length;
    node.innerHTML = g.tbd
      ? '<p class="gt-title">구간 보상 준비 중 <em>(구간 점수·보상 금액은 확정 전이에요)</em></p><ul class="gt-list">' + h + '</ul>'
      : '<p class="gt-title">구간 보상 ' + (pts ? pts.join('·') : '구간마다 500') + 'P <em>(✓ 이번 주 받은 구간 · 최대 ' + comma(total) + 'P · 게임별 주 1회)</em></p><ul class="gt-list">' + h + '</ul>';
    node.setAttribute('data-built', '1');
  }

  /* v148 (준형 님 11:25~11:28 승인): ✓ = 서버 지급 기록 기준 「지금까지 한 주에 받은 최대 누계」가 그 칸의 누계(500·1,000…)에 닿은 구간.
     12/1 이전 점수는 지급 기록이 없어 안 잡힙니다. 받는 중(10분 대기)인 구간은 점선으로만 표시.
     데이터는 myhome_game_rewards(읽기 전용, 본인만). 로그인 전·함수 없음·오류면 ✓ 없이 표만 보여 줘요. */
  var R = null, rLoadedAt = 0, rLoading = false;
  function refresh(force) {
    var now = Date.now();
    if (rLoading || (!force && now - rLoadedAt < 60000)) { return; }
    if (!window.YM_DB || typeof window.YM_DB.gameRewards !== 'function') { return; }
    rLoading = true;
    window.YM_DB.gameRewards().then(function (res) {
      R = (res && typeof res === 'object') ? res : null;
      rLoadedAt = Date.now();
      Object.keys(GAMES).forEach(paint);
    }).catch(function () { rLoadedAt = Date.now(); }).then(function () { rLoading = false; });
  }
  function paint(key) {
    var g = GAMES[key];
    var node = g && document.getElementById(g.id);
    if (!node || !node.getAttribute('data-built')) { return; }
    var info = R && R[key];
    /* v260 (12/7 준형 님 승인): ✓ = 이번 주 실제로 받은 누계(this_week_paid) 기준.
       이전(v148)은 역대 최고 주간 수령(best_week_total) 기준이라 지난주에 받은 구간이 이번 주에도 ✓ 로 보여 헷갈렸음. */
    var got = info ? Number(info.this_week_paid) || 0 : 0;
    var pend = info ? Number(info.this_week_pending) || 0 : 0;
    var cells = node.querySelectorAll('.gt-cell');
    for (var i = 0; i < cells.length; i++) {
      var amt = g.pts ? g.pts.slice(0, i + 1).reduce(function (a, b) { return a + b; }, 0) : 500 * (i + 1);
      var done = got >= amt;
      var pending = !done && pend >= amt;
      if (cells[i].classList.contains('is-done') !== done) { cells[i].classList.toggle('is-done', done); }
      if (cells[i].classList.contains('is-pending') !== pending) { cells[i].classList.toggle('is-pending', pending); }
    }
  }
  /* 게임 쪽에서 점수 갱신 때마다 부르는 자리. 이번 판 점수로는 ✓ 를 켜지 않고, 칸을 만들고 지급 기록만 (1분에 한 번) 갱신합니다. */
  function update(key) {
    var g = GAMES[key];
    if (!g) { return; }
    var node = document.getElementById(g.id);
    if (!node) { return; }
    if (!node.getAttribute('data-built')) { build(g, node); paint(key); }
    refresh(false);
  }

  window.YM_TIERS = { update: update, refresh: refresh, _games: GAMES };
})();

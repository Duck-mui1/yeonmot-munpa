/* 연못 — 🔨 연못 두더지 뿅 (도깨비의 세계)
 *
 *  · 3×3 흙구멍(9칸)에 5종 캐릭터가 불쑥 올라옵니다. 60초 · 생명(하트) 3개로 겨루는 두더지 잡기입니다.
 *  · 규칙 (준형 님 확정)
 *      - 제한 시간 60초, 시작 생명 3개. 시간이 0이 되거나 생명이 0이 되면 끝.
 *      - 일반 두더지 : combo += 1, score += combo × 10
 *      - 황금 두더지 : combo += 1, score += combo × 10 + 50
 *      - 아기 오리   : score = max(0, score - 30), combo = max(0, combo - 10)
 *      - 먹물 두꺼비 : combo = 0
 *      - 빨간 폭탄   : lives -= 1 (0이면 즉시 종료)
 *  · 점수 저장 · 문파 랭킹 · 명예의 전당 · 주간 보상(구간 500P·주 1회·최대 2,500P)은 다른 미니게임과
 *    같은 서버 함수(submit_mole_score / list_mole_ranking)를 씁니다. 서버 함수가 없으면(PGRST202)
 *    이 기기 최고 점수로 그대로 돌고 랭킹 칸에만 준비 중 안내가 나옵니다.
 *  · 화면 코드는 YM_MOLE.open({ ... }) 만 부르고, 점수 저장 · 랭킹 조회는 넘겨받은 함수로 합니다.
 */
(function () {
  'use strict';

  /* ===================================================================
     1. 규칙 · 그림
     =================================================================== */

  var BEST_KEY = 'ym.mole.best';
  var DURATION = 60000;
  var START_LIVES = 3;
  var HIT_MS = 140;      /* 타격 시 눌리는 탄성(scaleY 0.86) 길이 */
  var DOWN_MS = 280;     /* 내려가는 모션(translateY 105%) 뒤 DOM 비우기까지 유예 */
  var ASSET_DIR = 'assets/img/minigames/mole/';
  var TYPES = {
    mole:   { file: 'mole.webp',   label: '일반 두더지' },
    golden: { file: 'golden.webp', label: '황금 두더지' },
    duck:   { file: 'duck.webp',   label: '아기 오리' },
    toad:   { file: 'toad.webp',   label: '먹물 두꺼비' },
    bomb:   { file: 'bomb.webp',   label: '빨간 폭탄' }
  };
  /* 출현 확률 (합 100) — 일반이 가장 많고 폭탄·두꺼비·오리·황금은 드물게 */
  var SPAWN_WEIGHTS = [
    ['mole', 58], ['golden', 8], ['duck', 14], ['toad', 10], ['bomb', 10]
  ];

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  /* 경과 비율 t(0~1)에 따라 출현 간격 · 머무는 시간 · 동시 출현 수가 조금씩 빨라집니다 */
  function spawnIntervalAt(t) { return 780 + (340 - 780) * t; }
  function upDurationAt(t) { return 1320 + (780 - 1320) * t; }
  function maxActiveAt(t) { return t < 0.18 ? 1 : (t < 0.55 ? 2 : 3); }

  function fmt(n) { return String(Math.floor(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ===================================================================
     2. DOM
     =================================================================== */

  var $ = function (sel, root) { return (root || document).querySelector(sel); };

  var el = {};

  function grabDom() {
    el.root = $('#mole');
    el.panel = $('.survival__panel', el.root);
    el.board = $('#mole-board');
    el.stage = $('#mole-stage');
    el.score = $('#ml-score');
    el.time = $('#ml-time');
    el.combo = $('#ml-combo');
    el.lives = $('#ml-lives');
    el.timerWrap = $('#ml-timer-wrap');
    el.timerFill = $('#ml-timer-fill');
    el.over = $('#ml-over');
    el.close = $('#mole-close');
    el.rankBtn = $('#ml-rank-btn');
    el.restartBtn = $('#ml-restart-btn');
    el.hint = $('#ml-hint');
    el.sheet = $('#ml-sheet');
    el.tiers = $('#ml-tiers');
  }

  function buildBoard() {
    if (!el.board || el.board.getAttribute('data-built') === '1') { return; }
    var html = '';
    for (var i = 0; i < 9; i++) {
      html += '<button type="button" class="mole-hole" data-hole="' + i + '" aria-label="' + (i + 1) + '번 흙구멍">' +
        '<span class="mole-hole__pit" aria-hidden="true"></span>' +
        '<span class="mole-hole__mask" aria-hidden="true"><img class="mole-hole__char" alt="" draggable="false"></span>' +
        '<span class="mole-hole__fx" aria-hidden="true"></span>' +
      '</button>';
    }
    el.board.innerHTML = html;
    el.board.setAttribute('data-built', '1');
    el.holes = el.board.querySelectorAll('.mole-hole');
  }

  /* ===================================================================
     3. 저장 (이 기기 최고 기록)
     =================================================================== */

  function storeGet(key, fallback) {
    try {
      var raw = window.localStorage.getItem((window.YM_GAME_KEY_PREFIX || '') + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  }
  function storeSet(key, value) {
    try { window.localStorage.setItem((window.YM_GAME_KEY_PREFIX || '') + key, JSON.stringify(value)); } catch (e) { /* 사생활 보호 모드 */ }
  }
  function localBest() {
    var v = Number(storeGet(BEST_KEY, 0));
    return isFinite(v) && v > 0 ? Math.floor(v) : 0;
  }
  function setLocalBest(value) {
    if (value > localBest()) { storeSet(BEST_KEY, Math.floor(value)); }
  }

  /* ===================================================================
     4. 상태
     =================================================================== */

  var opts = {};
  var S = null;
  var ranking = { status: 'idle', rows: [], message: '' };

  function freshState() {
    return {
      phase: 'idle',                 // idle · ready · playing · ended
      clock: 0, startedAt: 0, endsAt: 0, nextSpawnAt: 0,
      score: 0, combo: 0, maxCombo: 0, lives: START_LIVES,
      holes: [null, null, null, null, null, null, null, null, null],   // { type, until }
      down: [false, false, false, false, false, false, false, false, false],   // 내려가는 모션 중(타격·재출현 불가)
      lastHole: -1, raf: 0,
      hits: 0, spawns: 0, overReason: '', endedLeft: DURATION,
      submitted: false, pending: false, res: null, serverOff: false
    };
  }

  function nowMs() {
    return (window.performance && typeof window.performance.now === 'function') ? window.performance.now() : Date.now();
  }

  /* ===================================================================
     5. 그리기
     =================================================================== */

  function $hole(i) { return el.holes && el.holes[i]; }

  /* 구멍마다 세대 번호 — 새 출현·판 리셋이 일어나면 이전 내려가기 타이머는 조용히 무시됩니다 */
  var holeGen = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  var holeTimers = [null, null, null, null, null, null, null, null, null];

  function clearHoleTimers(i) {
    var t = holeTimers[i];
    if (!t) { return; }
    window.clearTimeout(t.hit);
    window.clearTimeout(t.clean);
    holeTimers[i] = null;
  }

  function resetHoleVisual(i) {
    var btn = $hole(i);
    if (!btn) { return; }
    var img = btn.querySelector('.mole-hole__char');
    btn.classList.remove('is-up', 'is-down', 'is-hit', 'is-golden', 'is-duck', 'is-toad', 'is-bomb');
    btn.setAttribute('aria-label', (i + 1) + '번 흙구멍');
    if (img) {
      img.removeAttribute('src');
      img.alt = '';
    }
  }

  function showFx(i, fxText, fxType) {
    var btn = $hole(i);
    if (!btn || !fxText) { return; }
    var fx = btn.querySelector('.mole-hole__fx');
    if (!fx) { return; }
    fx.className = 'mole-hole__fx mole-hole__fx--' + (fxType || 'mole');
    fx.textContent = fxText;
    void fx.offsetWidth;
    fx.classList.add('is-show');
    window.setTimeout(function () {
      fx.classList.remove('is-show');
    }, 780);
  }

  /* 등장 — 마스크 아래(translateY 105%)에서 .is-up(translateY 0)으로 쑥 올라옵니다 */
  function paintSpawn(i, type) {
    var btn = $hole(i);
    if (!btn) { return; }
    var img = btn.querySelector('.mole-hole__char');
    if (!img) { return; }
    var meta = TYPES[type] || TYPES.mole;
    clearHoleTimers(i);
    holeGen[i] += 1;
    if (S && S.down) { S.down[i] = false; }
    btn.classList.remove('is-up', 'is-down', 'is-hit', 'is-golden', 'is-duck', 'is-toad', 'is-bomb');
    if (type !== 'mole') { btn.classList.add('is-' + type); }
    img.src = ASSET_DIR + meta.file;
    img.alt = '';
    btn.setAttribute('aria-label', (i + 1) + '번 흙구멍 · ' + meta.label);
    /* 강제로 리플로를 거쳐 아래에서 위로 올라오는 전환이 처음부터 재생되게 합니다 */
    void img.offsetWidth;
    btn.classList.add('is-up');
  }

  /* 퇴장 — 타격이면 눌리는 탄성(scaleY 0.86) 뒤, 시간이 다 됐으면 바로 아래로 쑥 내려가고
     내려가는 모션이 끝난 뒤에 그림을 비웁니다. 내려가는 동안(S.down)은 타격·재출현 불가. */
  function sendHoleDown(i, hit) {
    var btn = $hole(i);
    if (!btn) { return; }
    clearHoleTimers(i);
    var gen = ++holeGen[i];
    if (S && S.down) { S.down[i] = true; }
    btn.setAttribute('aria-label', (i + 1) + '번 흙구멍');
    var timers = { hit: 0, clean: 0 };
    holeTimers[i] = timers;
    function slideDown() {
      if (holeGen[i] !== gen) { return; }
      /* 타격 애니메이션이 빠진 뒤의 제자리(translateY 0) 스타일을 먼저 반영해야
         그 자리에서 아래(translateY 105%)로 내려가는 전환이 시작됩니다 */
      btn.classList.remove('is-hit');
      void btn.offsetWidth;
      btn.classList.remove('is-up');
      btn.classList.add('is-down');
      timers.clean = window.setTimeout(function () {
        if (holeGen[i] !== gen) { return; }
        holeTimers[i] = null;
        if (S && S.down) { S.down[i] = false; }
        resetHoleVisual(i);
      }, DOWN_MS);
    }
    if (hit) {
      btn.classList.add('is-hit');
      timers.hit = window.setTimeout(slideDown, HIT_MS);
    } else {
      slideDown();
    }
  }

  function heartsHtml(lives) {
    var h = '';
    for (var i = 0; i < START_LIVES; i++) {
      h += '<span class="mole__heart' + (i < lives ? ' is-on' : '') + '" aria-hidden="true">♥</span>';
    }
    return h;
  }

  function updateHud() {
    if (!S) { return; }
    if (el.score) { el.score.textContent = fmt(S.score); }
    if (el.combo) { el.combo.textContent = String(S.combo); }
    if (el.lives) {
      el.lives.innerHTML = heartsHtml(S.lives);
      el.lives.setAttribute('aria-label', '생명 ' + S.lives + '개');
    }
    var left = S.phase === 'playing' ? Math.max(0, S.endsAt - S.clock)
      : (S.phase === 'ended' ? S.endedLeft : DURATION);
    if (el.time) { el.time.textContent = Math.ceil(left / 1000) + '초'; }
    if (el.timerFill) { el.timerFill.style.width = clamp(left / DURATION * 100, 0, 100) + '%'; }
    if (el.timerWrap) { el.timerWrap.classList.toggle('is-urgent', S.phase === 'playing' && left <= 10000); }
  }

  /* ===================================================================
     6. 놀이 한 판
     =================================================================== */

  function clearAllHoles() {
    if (!S) { return; }
    for (var i = 0; i < 9; i++) {
      if (S.holes[i]) { S.holes[i] = null; }
      if (S.down) { S.down[i] = false; }
      clearHoleTimers(i);
      holeGen[i] += 1;
      resetHoleVisual(i);
    }
  }

  function randomType() {
    var total = 0, i;
    for (i = 0; i < SPAWN_WEIGHTS.length; i++) { total += SPAWN_WEIGHTS[i][1]; }
    var r = Math.random() * total;
    for (i = 0; i < SPAWN_WEIGHTS.length; i++) {
      r -= SPAWN_WEIGHTS[i][1];
      if (r < 0) { return SPAWN_WEIGHTS[i][0]; }
    }
    return 'mole';
  }

  function freeHoles() {
    var list = [];
    for (var i = 0; i < 9; i++) {
      if (!S.holes[i] && !(S.down && S.down[i])) { list.push(i); }
    }
    return list;
  }

  function spawnMole(now, forcedType, forcedHole) {
    if (!S) { return null; }
    var free = freeHoles();
    if (!free.length) { return null; }
    var idx;
    if (forcedHole !== undefined && forcedHole !== null && !S.holes[forcedHole] && !(S.down && S.down[forcedHole])) {
      idx = forcedHole;
    } else {
      var pick = free.length > 1 ? free.filter(function (x) { return x !== S.lastHole; }) : free;
      if (!pick.length) { pick = free; }
      idx = pick[Math.floor(Math.random() * pick.length)];
    }
    var t = clamp((now - S.startedAt) / DURATION, 0, 1);
    var type = forcedType || randomType();
    var dur = upDurationAt(t) * (0.9 + Math.random() * 0.2);
    S.holes[idx] = { type: type, until: now + dur };
    S.lastHole = idx;
    S.spawns += 1;
    if (S.down) { S.down[idx] = false; }
    paintSpawn(idx, type);
    return idx;
  }

  /* 점수 규칙 — 이 함수 하나에서만 점수·콤보·생명이 바뀝니다 */
  function applyHit(type) {
    var pts = 0, text = '';
    if (type === 'mole') {
      S.combo += 1;
      pts = S.combo * 10;
      S.score += pts;
      text = '+' + pts;
    } else if (type === 'golden') {
      S.combo += 1;
      pts = S.combo * 10 + 50;
      S.score += pts;
      text = '+' + pts;
    } else if (type === 'duck') {
      S.score = Math.max(0, S.score - 30);
      S.combo = Math.max(0, S.combo - 10);
      text = '-30 / 콤보 -10';
    } else if (type === 'toad') {
      S.combo = 0;
      text = '콤보 초기화!';
    } else if (type === 'bomb') {
      S.lives = Math.max(0, S.lives - 1);
      text = '생명 -1!';
    }
    if (S.combo > S.maxCombo) { S.maxCombo = S.combo; }
    return { pts: pts, text: text };
  }

  function tapHole(i) {
    if (!S || S.phase !== 'playing') { return null; }
    var h = S.holes[i];
    if (!h) { return null; }
    if (S.down && S.down[i]) { return null; }
    var type = h.type;
    S.holes[i] = null;
    S.hits += 1;
    var r = applyHit(type);
    sendHoleDown(i, true);
    showFx(i, r.text, type);
    if (type === 'bomb' && el.stage) {
      el.stage.classList.remove('is-shake');
      void el.stage.offsetWidth;
      el.stage.classList.add('is-shake');
      window.setTimeout(function () { if (el.stage) { el.stage.classList.remove('is-shake'); } }, 320);
    }
    updateHud();
    if (type === 'bomb' && S.lives <= 0) { endGame('lives'); }
    return { type: type, pts: r.pts, score: S.score, combo: S.combo, lives: S.lives, text: r.text };
  }

  function advance(now) {
    if (!S || S.phase !== 'playing') { return; }
    if (!S.startedAt) {
      S.startedAt = now;
      S.endsAt = now + DURATION;
      S.nextSpawnAt = now + 320;
    }
    S.clock = now;
    /* 시간이 다 된 구멍은 내려갑니다 */
    for (var i = 0; i < 9; i++) {
      var h = S.holes[i];
      if (h && now >= h.until) {
        S.holes[i] = null;
        sendHoleDown(i, false);
      }
    }
    /* 새 캐릭터 출현 — 경과에 따라 간격이 짧아지고 동시 출현 수가 늘어납니다 */
    var t = clamp((now - S.startedAt) / DURATION, 0, 1);
    var guard = 0;
    while (now >= S.nextSpawnAt && guard < 4) {
      guard += 1;
      var active = 0;
      for (var k = 0; k < 9; k++) { if (S.holes[k]) { active += 1; } }
      if (active < maxActiveAt(t)) { spawnMole(now); }
      S.nextSpawnAt = now + spawnIntervalAt(t) * (0.85 + Math.random() * 0.3);
    }
    updateHud();
    if (now - S.startedAt >= DURATION) { endGame('time'); }
  }

  function frame(ts) {
    if (!S || S.phase !== 'playing') { return; }
    advance(ts);
    if (S && S.phase === 'playing') { S.raf = window.requestAnimationFrame(frame); }
  }

  function startGame() {
    if (!S) { S = freshState(); }
    if (S.raf) { window.cancelAnimationFrame(S.raf); S.raf = 0; }
    var wasOffline = !!(S && S.serverOff);
    S = freshState();
    S.serverOff = wasOffline;
    S.phase = 'playing';
    S.clock = nowMs();
    S.startedAt = S.clock;
    S.endsAt = S.clock + DURATION;
    S.nextSpawnAt = S.clock + 320;
    clearAllHoles();
    if (el.over) { el.over.hidden = true; el.over.innerHTML = ''; }
    hint('두더지를 두드려 콤보를 쌓아 보세요!');
    updateHud();
    S.raf = window.requestAnimationFrame(frame);
  }

  /* ===================================================================
     7. 시작 · 결과 화면
     =================================================================== */

  function hint(text) { if (el.hint) { el.hint.textContent = text || ''; } }

  function rulesHtml() {
    return '<ul class="mole__rules">' +
      '<li><img src="' + ASSET_DIR + TYPES.mole.file + '" alt=""><span><b>일반 두더지</b> 콤보 +1 · 점수 <em>+콤보×10</em></span></li>' +
      '<li><img src="' + ASSET_DIR + TYPES.golden.file + '" alt=""><span><b>황금 두더지</b> 콤보 +1 · 점수 <em>+콤보×10 + 50</em></span></li>' +
      '<li><img src="' + ASSET_DIR + TYPES.duck.file + '" alt=""><span><b>아기 오리</b> <em>−30점 · 콤보 −10</em></span></li>' +
      '<li><img src="' + ASSET_DIR + TYPES.toad.file + '" alt=""><span><b>먹물 두꺼비</b> <em>콤보 초기화</em></span></li>' +
      '<li><img src="' + ASSET_DIR + TYPES.bomb.file + '" alt=""><span><b>빨간 폭탄</b> <em>생명 −1</em></span></li>' +
      '</ul>';
  }

  function showIntro() {
    if (!S) { S = freshState(); }
    S.phase = 'ready';
    S.score = 0; S.combo = 0; S.maxCombo = 0; S.lives = START_LIVES; S.startedAt = 0;
    S.hits = 0; S.spawns = 0; S.submitted = false; S.pending = false; S.res = null;
    clearAllHoles();
    updateHud();
    hint('60초 동안 두더지를 두드려요 · 생명은 하트 3개!');
    if (el.over) {
      el.over.innerHTML =
        '<div class="gd-over__card mole__intro">' +
          '<p class="gd-over__kicker">60초 · 생명 3개</p>' +
          '<h3 class="gd-over__title">연못 두더지 뿅</h3>' +
          rulesHtml() +
          '<button type="button" class="btn btn--primary btn--small" id="ml-start-btn">시작하기</button>' +
        '</div>';
      el.over.hidden = false;
      var start = $('#ml-start-btn', el.over);
      if (start) { start.addEventListener('click', startGame); }
    }
  }

  function currentResultHtml() {
    if (S.serverOff) { return '문파 기록판을 준비 중이에요 · 이 기기에만 남겼어요'; }
    if (S.pending) { return '문파 랭킹에 올리는 중이에요…'; }
    var res = S.res;
    if (res && res.rank) {
      var line = (res.is_new_best ? '🎉 <b>새 최고 기록</b> · ' : '') +
        '문파 랭킹 <b>' + res.rank + '위</b>';
      if (res.reward && Number(res.reward) > 0) {
        line += '<br>보상 <b>' + fmt(res.reward) + 'P</b>는 10분 뒤에 들어와요';
      }
      return line;
    }
    if (opts.live && S.score > 0 && S.submitted) { return '기록을 남겼어요'; }
    return '';
  }

  function showOver() {
    if (el.over) {
      var kicker = S.overReason === 'lives' ? '생명을 다 잃었어요' : '시간이 다 됐어요';
      el.over.innerHTML =
        '<div class="gd-over__card">' +
          '<p class="gd-over__kicker">' + kicker + '</p>' +
          '<h3 class="gd-over__title">연못 두더지 뿅 끝!</h3>' +
          '<p class="gd-over__score"><strong>' + fmt(S.score) + '</strong><span>점</span></p>' +
          '<p class="gd-over__meta">최고 콤보 <b>' + S.maxCombo + '</b> · 이 기기 최고 <b>' + fmt(localBest()) + '</b>점</p>' +
          '<p class="gd-over__result" id="ml-over-result">' + currentResultHtml() + '</p>' +
          '<div class="gd-over__row">' +
            '<button type="button" class="btn btn--ghost btn--small" id="ml-over-rank">🏆 문파 랭킹</button>' +
            '<button type="button" class="btn btn--primary btn--small" id="ml-over-retry">한 판 더</button>' +
          '</div>' +
        '</div>';
      el.over.hidden = false;
      var rank = $('#ml-over-rank', el.over);
      if (rank) { rank.addEventListener('click', function () { openSheet('rank'); }); }
      var retry = $('#ml-over-retry', el.over);
      if (retry) { retry.addEventListener('click', startGame); }
    }
    if (opts.live && typeof opts.submitScore === 'function' && S.score > 0 && !S.submitted) {
      submitScore();
    }
  }

  function repaintResult() {
    if (!el.over || el.over.hidden) { return; }
    var box = $('#ml-over-result', el.over);
    if (box) { box.innerHTML = currentResultHtml(); }
  }

  function endGame(reason) {
    if (!S || S.phase !== 'playing') { return; }
    S.overReason = reason || 'time';
    S.endedLeft = Math.max(0, S.endsAt - S.clock);
    S.phase = 'ended';
    if (S.raf) { window.cancelAnimationFrame(S.raf); S.raf = 0; }
    if (reason === 'lives') { S.clock = Math.min(S.clock, S.endsAt || S.clock); }
    clearAllHoles();
    setLocalBest(S.score);
    updateHud();
    hint(reason === 'lives' ? '생명을 다 잃었어요 · 다시 도전해 보세요!' : '60초가 끝났어요!');
    showOver();
  }

  function submitScore() {
    S.submitted = true;
    S.pending = true;
    repaintResult();
    opts.submitScore(S.score, S.maxCombo).then(function (res) {
      S.pending = false;
      S.res = res || null;
      if (res && typeof res.best_score === 'number') { setLocalBest(res.best_score); }
      if (window.YM_TIERS && window.YM_TIERS.refresh) { window.YM_TIERS.refresh(true); }
      if (ranking.status === 'ready') { loadRanking(); }
      repaintResult();
    }).catch(function (err) {
      S.pending = false;
      var msg = String((err && err.message) || '');
      var code = String((err && err.code) || '');
      if (code === 'PGRST202' || code === '42883' || msg.indexOf('Could not find the function') !== -1) {
        S.serverOff = true;
      } else {
        S.res = { rank: null };
        toastError(msg);
      }
      repaintResult();
    });
  }

  function toastError(msg) {
    if (typeof opts.onToast === 'function') { opts.onToast(msg || '기록을 올리지 못했어요.'); }
  }

  /* ===================================================================
     8. 랭킹 시트
     =================================================================== */

  function loadRanking() {
    if (!opts.live || typeof opts.listRanking !== 'function') {
      ranking = { status: 'guest', rows: [], message: '' };
      return;
    }
    if (S && S.serverOff) {
      ranking = { status: 'pending', rows: [], message: '문파 기록판을 준비 중이에요. 조금 뒤 다시 열어 주세요.' };
      return;
    }
    ranking.status = 'loading';
    opts.listRanking().then(function (rows) {
      ranking = { status: 'ready', rows: Array.isArray(rows) ? rows : [], message: '' };
      if (el.sheet && !el.sheet.hidden) { openSheet('rank'); }
    }).catch(function (err) {
      var msg = String((err && err.message) || '');
      var code = String((err && err.code) || '');
      if (code === 'PGRST202' || code === '42883' || msg.indexOf('Could not find the function') !== -1) {
        if (S) { S.serverOff = true; }
        ranking = { status: 'pending', rows: [], message: '문파 기록판을 준비 중이에요. 조금 뒤 다시 열어 주세요.' };
      } else {
        ranking = { status: 'error', rows: [], message: '문파 기록을 불러오지 못했어요.' };
      }
      if (el.sheet && !el.sheet.hidden) { openSheet('rank'); }
    });
  }

  function rankAvatarMarkup(name, avatar) {
    if (typeof opts.avatarHtml === 'function') {
      var html = opts.avatarHtml(name, avatar);
      if (html) { return html; }
    }
    return '<span class="gd-rank__avatar gd-rank__avatar--initial">' + esc(String(name || '?').slice(0, 1)) + '</span>';
  }

  function rankingMarkup() {
    var html = '<div class="gd-sheet__head"><h3>🏆 연못 두더지 뿅 문파 랭킹</h3>' +
      '<button type="button" class="gd-sheet__close" data-sheet-close="1" aria-label="닫기">×</button></div>';
    if (ranking.status === 'guest') {
      return html + '<div class="gd-rank__empty">체험 모드예요.<br>이 기기의 최고 기록 <b>' + fmt(localBest()) + '</b>점만 남아 있어요.</div>';
    }
    if (ranking.status === 'loading' || ranking.status === 'idle') {
      return html + '<div class="gd-rank__empty">문파 기록을 불러오는 중이에요…</div>';
    }
    if (ranking.status === 'pending') {
      return html + '<div class="gd-rank__empty">' + esc(ranking.message) + '</div>';
    }
    if (ranking.status === 'error') {
      return html + '<div class="gd-rank__empty">' + esc(ranking.message) + '</div>';
    }
    if (!ranking.rows.length) {
      return html + '<div class="gd-rank__empty">아직 올라온 기록이 없어요 · 첫 기록을 남겨 보세요!</div>';
    }
    html += '<p class="gd-sheet__note gd-sheet__note--reset"><span class="gd-sheet__line">🔄 <b>매주 월요일 0시</b>에 초기화돼요</span><span class="gd-sheet__line">지난 순위는 <b>명예의 전당</b>에서 볼 수 있어요</span></p>';
    html += '<ol class="gd-rank">';
    var me = opts.nickname ? String(opts.nickname).toLowerCase() : '';
    ranking.rows.forEach(function (row, i) {
      var mine = me && String(row.nickname || '').toLowerCase() === me;
      html += '<li class="gd-rank__row' + (mine ? ' is-mine' : '') + '">' +
        '<span class="gd-rank__no">' + (row.rank || (i + 1)) + '</span>' +
        rankAvatarMarkup(row.nickname, row.avatar) +
        '<span class="gd-rank__who"><b>' + esc(row.nickname || '') + '</b>' +
          (row.best_combo != null ? '<span class="gd-rank__role">최고 콤보 ' + esc(String(row.best_combo)) + '</span>' : '') +
        '</span>' +
        '<span class="gd-rank__score">' + fmt(row.best_score) + '점</span>' +
        '</li>';
    });
    html += '</ol>';
    return html;
  }

  function openSheet(kind) {
    if (kind !== 'rank' || !el.sheet) { return; }
    el.sheet.hidden = false;
    el.sheet.setAttribute('data-kind', kind);
    el.sheet.innerHTML = rankingMarkup();
    var closer = $('[data-sheet-close]', el.sheet);
    if (closer) { closer.addEventListener('click', function () { el.sheet.hidden = true; el.sheet.innerHTML = ''; }); }
    if (ranking.status === 'idle') { loadRanking(); }
  }

  /* ===================================================================
     9. 열기 · 닫기 · 입력
     =================================================================== */

  var bound = false;
  function bind() {
    if (bound) { return; }
    bound = true;
    if (el.close) { el.close.addEventListener('click', close); }
    if (el.rankBtn) { el.rankBtn.addEventListener('click', function () { openSheet('rank'); }); }
    if (el.restartBtn) { el.restartBtn.addEventListener('click', startGame); }
    if (el.board) {
      el.board.addEventListener('pointerdown', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('.mole-hole') : null;
        if (!btn) { return; }
        e.preventDefault();
        tapHole(Number(btn.getAttribute('data-hole')));
      });
      el.board.addEventListener('click', function (e) {
        if (e.detail !== 0) { return; }   /* 키보드로 누른 경우만 (포인터는 pointerdown 에서 처리) */
        var btn = e.target && e.target.closest ? e.target.closest('.mole-hole') : null;
        if (!btn) { return; }
        tapHole(Number(btn.getAttribute('data-hole')));
      });
    }
    window.addEventListener('resize', function () {
      if (el.root && !el.root.hidden && S) { updateHud(); }
    });
  }

  function open(options) {
    opts = options || {};
    if (!el.root) { grabDom(); }
    buildBoard();
    bind();
    el.root.hidden = false;
    document.body.classList.add('is-game-open');
    window.YM_GAME_ACTIVE = true;
    S = freshState();
    if (ranking.status === 'idle') { loadRanking(); }
    if (window.YM_TIERS) { window.YM_TIERS.update('mole', 0); }
    showIntro();
  }

  function close() {
    window.YM_GAME_ACTIVE = false;
    if (S) {
      S.phase = 'idle';
      if (S.raf) { window.cancelAnimationFrame(S.raf); S.raf = 0; }
    }
    if (el.root) { el.root.hidden = true; }
    document.body.classList.remove('is-game-open');
  }

  window.YM_MOLE = { open: open, close: close };

  /* 검증용 — 로컬 시험에서만 씁니다 (화면에는 나오지 않음) */
  window.YM_MOLE._debug = {
    state: function () {
      return S ? {
        phase: S.phase, score: S.score, combo: S.combo, maxCombo: S.maxCombo, lives: S.lives,
        timeLeft: S.phase === 'playing' ? Math.max(0, S.endsAt - S.clock) : null,
        hits: S.hits, spawns: S.spawns, overReason: S.overReason,
        holes: S.holes.map(function (h) { return h ? { type: h.type, until: h.until } : null; })
      } : null;
    },
    start: startGame,
    tap: tapHole,
    forceSpawn: function (hole, type) {
      if (!S) { return null; }
      return spawnMole(S.clock, type, hole);
    },
    setClock: function (ms) { if (S) { S.clock = ms; } },
    tick: function (ms) {
      if (!S) { return; }
      var left = ms;
      while (left > 0 && S.phase === 'playing') {
        var d = Math.min(16, left);
        S.clock += d;
        advance(S.clock);
        left -= d;
      }
    },
    setScore: function (v) { if (S) { S.score = Math.max(0, Math.floor(v || 0)); updateHud(); } },
    setCombo: function (v) { if (S) { S.combo = Math.max(0, Math.floor(v || 0)); updateHud(); } },
    setLives: function (v) { if (S) { S.lives = clamp(Math.floor(v || 0), 0, START_LIVES); updateHud(); } }
  };
})();

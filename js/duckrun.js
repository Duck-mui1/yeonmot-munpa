/* 연못 — 🐤 오리 대모험 (도깨비의 세계)
 *
 *  · 남극대모험 방식의 달리기 게임입니다. 오리가 저절로 달리고, 화면을 두드리면(또는 스페이스) 점프합니다.
 *  · 통나무·웅덩이를 피하고 별·연꽃을 먹으며 멀리 달리는 것이 목표입니다. 한 번 부딪히면 그 판은 끝.
 *  · 점수 — 화면 한 폭을 달릴 때마다 10점, 별·연꽃 하나에 30점. 상한은 99,999점입니다.
 *    (초당 평균 20~100점 정도라 서버의 초당 200점 상한 안에 듭니다.)
 *  · 하루 세 판 — 네 번째 판은 서버가 「오늘의 세 판을 모두 놀았어요. 내일 다시 만나요!」로 막습니다.
 *    서버가 아직 준비되지 않았으면(PGRST202) 이 기기 최고 점수로 그대로 돌고 랭킹 칸에만 안내가 나옵니다.
 *  · 그림은 assets/duckrun/ 의 토르 에셋 9종을 씁니다. 그림이 아직 없거나 못 읽으면
 *    간단한 색 도형으로 대신 그려서 놀이는 항상 됩니다.
 *  · 화면 코드는 YM_DUCKRUN.open({ ... }) 만 부르고, 점수 저장 · 랭킹 조회는
 *    넘겨받은 함수(opts.submitScore(score, durationMs) / opts.listRanking)로 합니다.
 */
(function () {
  'use strict';

  /* ===================================================================
     1. 규칙 · 그림
     =================================================================== */

  var BEST_KEY = 'ym.duckrun.best';
  var SCORE_CAP = 99999;
  var ITEM_SCORE = 30;          // 별·연꽃 하나
  var SCREEN_SCORE = 10;        // 화면 한 폭 달리기
  var DAY_PLAYS = 3;            // 하루 세 판 (서버가 막고, 화면은 안내만)

  var DESIGN_H = 540;           // 물리 기준 높이 (디자인 px)
  var GRAV = 2500;              // 중력 (design px/s²)
  var JUMP_V = 940;             // 점프 초속
  var SPEED0 = 330;             // 시작 속도
  var SPEED_MAX = 740;          // 최고 속도
  var SPEED_ACC = 9;            // 초당 가속
  var DUCK_XR = 0.16;           // 오리 가로 자리 (화면 폭 비율)
  var GROUND_R = 0.80;          // 땅(수면) 높이 (화면 높이 비율)
  var RUN_FRAME_MS = 130;       // 달리기 그림 바뀜 간격

  var ASSET_DIR = 'assets/duckrun/';
  var SPRITE_FILES = {
    bg: 'bg_pond_sky.png',
    run1: 'duck_run_1.png', run2: 'duck_run_2.png',
    jump: 'duck_jump.png', trip: 'duck_trip.png',
    log: 'obs_log.png', puddle: 'obs_puddle.png',
    star: 'item_star.png', lotus: 'item_lotus.png'
  };

  /* ===================================================================
     2. DOM
     =================================================================== */

  var $ = function (sel, root) { return (root || document).querySelector(sel); };

  var el = {};
  var ctx = null;

  function grabDom() {
    el.root = $('#duckrun');
    el.panel = $('.survival__panel', el.root);
    el.stage = $('#duckrun-stage');
    el.canvas = $('#duckrun-canvas');
    el.score = $('#dk-score');
    el.best = $('#dk-best');
    el.plays = $('#dk-plays');
    el.over = $('#dk-over');
    el.close = $('#duckrun-close');
    el.rankBtn = $('#dk-rank-btn');
    el.restartBtn = $('#dk-restart-btn');
    el.hint = $('#dk-hint');
    el.sheet = $('#dk-sheet');
    if (el.canvas) { ctx = el.canvas.getContext('2d'); }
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
  var sprites = {};
  var spritesAsked = false;

  var S = null;
  var ranking = { status: 'idle', rows: [], message: '' };

  function freshState() {
    return {
      running: false, over: false,
      raf: 0, lastTs: 0,
      w: 0, h: 0, scale: 1, dw: 960,        // 캔버스 css 크기와 디자인 단위
      dist: 0, score: 0, itemCount: 0,
      speed: SPEED0, elapsed: 0,
      duckY: 0, vy: 0, air: false, tripAt: 0,
      obstacles: [], items: [],
      nextObs: 1400, nextItem: 900,
      startedAt: 0, submitted: false, submitState: { pending: false },
      serverOff: false, playsToday: null, exhausted: false,
      res: null
    };
  }

  function groundY() { return Math.round(S.h * GROUND_R); }
  function duckX() { return Math.round(S.w * DUCK_XR); }
  function duckSize() { return Math.round(64 * S.scale); }   // 오리 그림 한 변

  /* ===================================================================
     5. 그림 읽기 (없으면 색 도형으로 대신)
     =================================================================== */

  function loadSprites() {
    if (spritesAsked) { return; }
    spritesAsked = true;
    Object.keys(SPRITE_FILES).forEach(function (key) {
      var img = new Image();
      img.decoding = 'async';
      img.src = ASSET_DIR + SPRITE_FILES[key];
      sprites[key] = img;
    });
  }
  function spriteReady(key) {
    var img = sprites[key];
    return !!(img && img.complete && img.naturalWidth > 0);
  }

  /* ===================================================================
     6. 판 진행
     =================================================================== */

  function startRun() {
    cancelAnimationFrame(S.raf);
    var keepPlays = S.playsToday, keepOff = S.serverOff;
    var exhausted = S.exhausted;
    S = freshState();
    S.playsToday = keepPlays; S.serverOff = keepOff; S.exhausted = exhausted;
    resize();
    if (S.exhausted) { showExhausted(); return; }
    S.running = true;
    S.startedAt = Date.now();
    S.lastTs = 0;
    hide(el.over); hide(el.sheet);
    if (el.restartBtn) { el.restartBtn.disabled = false; }
    hint('두드리면 점프! 통나무와 웅덩이를 피해 멀리 달려 보세요.');
    S.raf = requestAnimationFrame(tick);
  }

  function resize() {
    if (!el.stage || !el.canvas) { return; }
    var w = el.stage.clientWidth || 360;
    var h = el.stage.clientHeight || Math.round(w * 3 / 4);
    var dpr = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));
    el.canvas.width = Math.round(w * dpr);
    el.canvas.height = Math.round(h * dpr);
    S.w = w; S.h = h;
    S.scale = h / DESIGN_H;
    S.dw = w / S.scale;
    if (!S.air) { S.duckY = 0; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!S.running) { draw(); }
  }

  function jump() {
    if (!S || !S.running || S.over) { return; }
    if (S.air) { return; }
    S.air = true;
    S.vy = -JUMP_V;
  }

  function tick(ts) {
    if (!S.running) { return; }
    if (!S.lastTs) { S.lastTs = ts; }
    var dt = Math.min(0.05, (ts - S.lastTs) / 1000);
    S.lastTs = ts;
    step(dt);
    draw();
    if (S.running) { S.raf = requestAnimationFrame(tick); }
  }

  function step(dt) {
    if (S.over) {
      // 넘어진 뒤 잠깐 보여 주고 결과창
      if (Date.now() - S.tripAt > 750) { S.running = false; showOver(); }
      return;
    }
    S.elapsed += dt;
    S.speed = Math.min(SPEED_MAX, SPEED0 + SPEED_ACC * S.elapsed);
    var move = S.speed * dt;
    S.dist += move;

    // 점프 물리
    if (S.air) {
      S.vy += GRAV * dt;
      S.duckY += S.vy * dt;
      if (S.duckY >= 0) { S.duckY = 0; S.air = false; S.vy = 0; }
    }

    // 장애물 · 아이템 생성
    S.nextObs -= move;
    if (S.nextObs <= 0) { spawnObstacle(); S.nextObs = S.dw * (0.55 + Math.random() * 0.5) * (S.speed / SPEED0 < 1 ? 1 : SPEED0 / S.speed * 1.4); }
    S.nextItem -= move;
    if (S.nextItem <= 0) { spawnItem(); S.nextItem = S.dw * (0.5 + Math.random() * 0.7); }

    // 이동
    var i;
    for (i = 0; i < S.obstacles.length; i++) { S.obstacles[i].x -= move; }
    for (i = 0; i < S.items.length; i++) { S.items[i].x -= move; }
    S.obstacles = S.obstacles.filter(function (o) { return o.x + o.w > -40; });
    S.items = S.items.filter(function (t) { return !t.got && t.x + t.w > -40; });

    // 점수 — 화면 한 폭 10점 + 아이템
    var runScore = Math.floor(S.dist / S.dw) * SCREEN_SCORE;
    S.score = Math.min(SCORE_CAP, runScore + S.itemCount * ITEM_SCORE);

    // 아이템 줍기
    var dx = duckX() / S.scale, dw = duckSize() / S.scale, dy = -S.duckY / S.scale;
    var duckBox = { x: dx + dw * 0.15, y: groundY() / S.scale - dw + dy + dw * 0.15, w: dw * 0.7, h: dw * 0.7 };
    S.items.forEach(function (t) {
      if (!t.got && hit(duckBox, t)) { t.got = true; S.itemCount += 1; }
    });

    // 장애물 충돌
    for (i = 0; i < S.obstacles.length; i++) {
      var o = S.obstacles[i];
      var ob = { x: o.x + o.w * 0.12, y: o.y + o.h * 0.18, w: o.w * 0.76, h: o.h * 0.8 };
      if (hit(duckBox, ob)) { trip(); break; }
    }

    if (window.YM_TIERS) { window.YM_TIERS.update('duckrun', S.score); }
  }

  function hit(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function spawnObstacle() {
    var kind = Math.random() < 0.5 ? 'log' : 'puddle';
    var w = kind === 'log' ? 74 : 120;
    var h = kind === 'log' ? 52 : 26;
    S.obstacles.push({ kind: kind, x: S.dw + 30, y: groundY() / S.scale - h + (kind === 'puddle' ? 8 : 0), w: w, h: h });
  }

  function spawnItem() {
    var kind = Math.random() < 0.6 ? 'star' : 'lotus';
    var size = 44;
    var base = groundY() / S.scale;
    var high = Math.random() < 0.45;
    var y = high ? base - 150 - Math.random() * 60 : base - 60;
    var n = high ? 1 : (Math.random() < 0.5 ? 3 : 1);
    for (var i = 0; i < n; i++) {
      S.items.push({ kind: kind, x: S.dw + 30 + i * (size + 14), y: y, w: size, h: size, got: false });
    }
  }

  function trip() {
    S.over = true;
    S.tripAt = Date.now();
  }

  /* ===================================================================
     7. 그리기
     =================================================================== */

  function draw() {
    if (!ctx) { return; }
    var w = S.w, h = S.h, sc = S.scale;
    ctx.clearRect(0, 0, w, h);

    // 배경 — 연못 하늘 그림(없으면 하늘→연못 그라데이션)
    if (spriteReady('bg')) {
      var bg = sprites.bg;
      var r = Math.max(w / bg.naturalWidth, h / bg.naturalHeight);
      var bw = bg.naturalWidth * r, bh = bg.naturalHeight * r;
      var off = (S.dist * 0.25 * sc) % bw;   // 아주 살짝 흐르는 배경
      ctx.drawImage(bg, -off, h - bh, bw, bh);
      if (off > 0) { ctx.drawImage(bg, bw - off, h - bh, bw, bh); }
    } else {
      var g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#bfe6f2'); g.addColorStop(0.7, '#dff3e8'); g.addColorStop(1, '#9ed6c8');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // 수면(땅)
    var gy = groundY();
    ctx.fillStyle = 'rgba(46, 122, 110, .85)';
    ctx.fillRect(0, gy, w, h - gy);
    ctx.fillStyle = 'rgba(255,255,255,.25)';
    ctx.fillRect(0, gy, w, 2);

    ctx.save();
    ctx.scale(sc, sc);
    var dw = S.dw;

    // 아이템
    S.items.forEach(function (t) {
      if (t.got) { return; }
      if (spriteReady(t.kind)) {
        ctx.drawImage(sprites[t.kind], t.x, t.y, t.w, t.h);
      } else {
        ctx.fillStyle = t.kind === 'star' ? '#ffd95e' : '#f6a8d8';
        ctx.beginPath();
        ctx.arc(t.x + t.w / 2, t.y + t.h / 2, t.w / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // 장애물
    S.obstacles.forEach(function (o) {
      if (spriteReady(o.kind)) {
        ctx.drawImage(sprites[o.kind], o.x, o.y, o.w, o.h);
      } else if (o.kind === 'log') {
        ctx.fillStyle = '#8a5a34';
        ctx.fillRect(o.x, o.y, o.w, o.h);
        ctx.fillStyle = '#6f4526';
        ctx.fillRect(o.x, o.y, o.w, 6);
      } else {
        ctx.fillStyle = 'rgba(70, 140, 190, .8)';
        ctx.beginPath();
        ctx.ellipse(o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // 오리
    var size = duckSize() / sc;
    var dx = duckX() / sc;
    var dy = (groundY() / sc) - size - (S.duckY / sc);
    var key = 'run1';
    if (S.over) { key = 'trip'; }
    else if (S.air) { key = 'jump'; }
    else { key = (Math.floor(S.elapsed * 1000 / RUN_FRAME_MS) % 2 === 0) ? 'run1' : 'run2'; }
    if (spriteReady(key)) {
      ctx.drawImage(sprites[key], dx, dy, size, size);
    } else {
      ctx.fillStyle = '#ffcf4d';
      ctx.beginPath();
      ctx.ellipse(dx + size / 2, dy + size / 2, size / 2, size * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(dx + size * 0.78, dy + size * 0.28, size * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 점수 HUD
    if (el.score) { el.score.textContent = fmt(S.score); }
    if (el.best) { el.best.textContent = fmt(Math.max(localBest(), S.score)); }
    paintPlays();
  }

  function paintPlays() {
    if (!el.plays) { return; }
    if (S.playsToday === null || S.playsToday === undefined) { el.plays.textContent = '-/' + DAY_PLAYS; return; }
    el.plays.textContent = Math.min(DAY_PLAYS, S.playsToday) + '/' + DAY_PLAYS;
  }

  function fmt(n) { return String(Math.floor(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  /* ===================================================================
     8. 판 끝 · 점수 올리기
     =================================================================== */

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function currentResultHtml() {
    var res = S.res;
    if (S.exhausted) { return '오늘의 세 판을 모두 놀았어요. 내일 다시 만나요!'; }
    if (S.serverOff) { return '문파 기록판을 준비 중이에요 · 이 기기에만 남겼어요'; }
    if (S.submitState.pending) { return '문파 랭킹에 올리는 중이에요…'; }
    if (res && res.rank) {
      var line = (res.is_new_best ? '🎉 <b>새 최고 기록</b> · ' : '') +
        '문파 랭킹 <b>' + res.rank + '위</b> · 최고 ' + fmt(res.best_score) + '점';
      if (res.reward) { line += '<br>보상 ' + fmt(res.reward) + 'P는 10분 뒤에 들어와요'; }
      return line;
    }
    return '';
  }

  function showOver() {
    setLocalBest(S.score);
    draw();
    el.over.innerHTML =
      '<div class="gd-over__card">' +
        '<p class="gd-over__kicker">오리가 넘어졌어요</p>' +
        '<h3 class="gd-over__title">오리 대모험 끝!</h3>' +
        '<p class="gd-over__score"><strong>' + fmt(S.score) + '</strong><span>점</span></p>' +
        '<p class="gd-over__meta">이 기기 최고 <b>' + fmt(localBest()) + '</b>점</p>' +
        '<p class="gd-over__result" id="dk-over-result">' + currentResultHtml() + '</p>' +
        '<div class="gd-over__row">' +
          '<button type="button" class="btn btn--ghost btn--small" id="dk-over-rank">🏆 문파 랭킹</button>' +
          '<button type="button" class="btn btn--primary btn--small" id="dk-over-retry">한 판 더</button>' +
        '</div>' +
      '</div>';
    show(el.over);
    var rank = $('#dk-over-rank', el.over);
    if (rank) { rank.addEventListener('click', function () { openSheet('rank'); }); }
    var retry = $('#dk-over-retry', el.over);
    if (retry) { retry.addEventListener('click', startRun); }

    if (opts.live && typeof opts.submitScore === 'function') {
      if (S.score > 0 && !S.submitted) { submitScore(); }
    }
  }

  function submitScore() {
    S.submitted = true;
    S.submitState.pending = true;
    var duration = Math.max(1, Date.now() - S.startedAt);
    opts.submitScore(S.score, duration).then(function (res) {
      S.submitState.pending = false;
      S.res = res || null;
      if (res && typeof res.plays_today === 'number') { S.playsToday = res.plays_today; }
      if (res && typeof res.best_score === 'number') { setLocalBest(res.best_score); }
      if (ranking.status === 'ready') { loadRanking(); }
      if (!el.over.hidden) {
        var box = $('#dk-over-result', el.over);
        if (box) { box.innerHTML = currentResultHtml(); }
        var retry = $('#dk-over-retry', el.over);
        if (retry) { retry.disabled = S.exhausted; }
      }
      if (S.exhausted && el.restartBtn) { el.restartBtn.disabled = true; }
      draw();
    }).catch(function (err) {
      S.submitState.pending = false;
      var msg = String((err && err.message) || '');
      var code = String((err && err.code) || '');
      if (code === 'PGRST202' || msg.indexOf('Could not find the function') !== -1) {
        S.serverOff = true;
      } else if (msg.indexOf('세 판') !== -1 || msg.indexOf('내일 다시') !== -1) {
        S.exhausted = true;
        S.playsToday = DAY_PLAYS;
      }
      if (!el.over.hidden) {
        var box2 = $('#dk-over-result', el.over);
        if (box2) { box2.innerHTML = currentResultHtml(); }
        var retry2 = $('#dk-over-retry', el.over);
        if (retry2) { retry2.disabled = S.exhausted; }
      }
      if (S.exhausted && el.restartBtn) { el.restartBtn.disabled = true; }
      draw();
    });
  }

  function showExhausted() {
    hide(el.over);
    hint('오늘의 세 판을 모두 놀았어요. 내일 다시 만나요!');
    if (el.restartBtn) { el.restartBtn.disabled = true; }
    draw();
  }

  /* ===================================================================
     9. 랭킹 시트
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
      if (!el.sheet.hidden) { openSheet('rank'); }
    }).catch(function (err) {
      var msg = String((err && err.message) || '');
      var code = String((err && err.code) || '');
      if (code === 'PGRST202' || msg.indexOf('Could not find the function') !== -1) {
        if (S) { S.serverOff = true; }
        ranking = { status: 'pending', rows: [], message: '문파 기록판을 준비 중이에요. 조금 뒤 다시 열어 주세요.' };
      } else {
        ranking = { status: 'error', rows: [], message: '문파 기록을 불러오지 못했어요.' };
      }
      if (!el.sheet.hidden) { openSheet('rank'); }
    });
  }

  function rankAvatarMarkup(name, avatar) {
    if (typeof opts.avatarHtml === 'function') {
      var html = opts.avatarHtml(name, avatar);
      if (html) { return html; }
    }
    return '<span class="gd-rank__avatar gd-rank__avatar--initial">' + String(name || '?').slice(0, 1) + '</span>';
  }

  function rankingMarkup() {
    var html = '<div class="gd-sheet__head"><h3>🏆 오리 대모험 문파 랭킹</h3>' +
      '<button type="button" class="gd-sheet__close" data-sheet-close="1" aria-label="닫기">×</button></div>';
    if (ranking.status === 'guest') {
      return html + '<div class="gd-rank__empty">체험 모드예요.<br>이 기기의 최고 기록 <b>' + fmt(localBest()) + '</b>점만 남아 있어요.</div>';
    }
    if (ranking.status === 'loading' || ranking.status === 'idle') {
      return html + '<div class="gd-rank__empty">문파 기록을 불러오는 중이에요…</div>';
    }
    if (ranking.status === 'pending') {
      return html + '<div class="gd-rank__empty">' + escapeHtml(ranking.message) + '</div>';
    }
    if (ranking.status === 'error') {
      return html + '<div class="gd-rank__empty">' + escapeHtml(ranking.message) + '</div>';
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
        '<span class="gd-rank__who"><b>' + escapeHtml(row.nickname || '') + '</b></span>' +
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
    if (closer) { closer.addEventListener('click', function () { hide(el.sheet); el.sheet.innerHTML = ''; }); }
    if (ranking.status === 'idle') { loadRanking(); }
  }

  /* ===================================================================
     10. 열기 · 닫기 · 이벤트
     =================================================================== */

  function show(node) { if (node) { node.hidden = false; } }
  function hide(node) { if (node) { node.hidden = true; } }
  function hint(text) { if (el.hint) { el.hint.textContent = text || ''; } }

  var bound = false;
  function bind() {
    if (bound) { return; }
    bound = true;
    el.close.addEventListener('click', close);
    el.rankBtn.addEventListener('click', function () { openSheet('rank'); });
    el.restartBtn.addEventListener('click', startRun);
    el.stage.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      jump();
    });
    document.addEventListener('keydown', function (e) {
      if (el.root.hidden) { return; }
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        jump();
      }
    });
    window.addEventListener('resize', function () {
      if (!el.root.hidden && S) { resize(); }
    });
  }

  function open(options) {
    opts = options || {};
    if (!el.root) { grabDom(); }
    bind();
    loadSprites();
    el.root.hidden = false;
    document.body.classList.add('is-game-open');
    if (!S) { S = freshState(); }
    resize();
    if (ranking.status === 'idle') { loadRanking(); }
    startRun();
  }

  function close() {
    if (S) { S.running = false; cancelAnimationFrame(S.raf); }
    el.root.hidden = true;
    document.body.classList.remove('is-game-open');
  }

  window.YM_DUCKRUN = { open: open, close: close };
})();

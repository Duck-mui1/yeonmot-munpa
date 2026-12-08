/* 연못 — 🐤 오리 대모험 (도깨비의 세계)
 *
 *  · 남극대모험 방식의 전진 달리기 게임입니다. 오리가 화면 안으로 저절로 달려가고(뒤에서 보는 시점),
 *    좌우로 끌어서(또는 방향키로) 피하고, 톡 두드리면(또는 스페이스) 점프합니다.
 *  · 통나무·돌·허들·늑대를 피하고 별·연꽃을 먹으며 멀리 달리는 것이 목표입니다. 한 번 부딪히면 그 판은 끝.
 *  · 점수 — 720만큼 달릴 때마다 10점, 별·연꽃 하나에 30점(콤보 10개마다 배수 +1, 상한 없음). 상한은 999,999점입니다.
 *    (초당 평균 20~100점 정도라 서버의 초당 200점 상한 안에 듭니다.)
 *  · 장애물과 아이템 사이 간격은 넉넉하게 둡니다(혜민 님 12/7 요청): 어떤 스폰이든 다음 스폰까지
 *    최소 520만큼 떨어지고, 아이템 묶음 뒤에는 더 넓게(640~) 둬서 먹으려다 부딪히는 일이 없게 합니다.
 *  · 판수 제한 없음 (12/7 준형 님 — 오리피하기와 같은 방식). 지급 상한은 서버 지급 규칙이 별도로 관리합니다.
 *    서버가 아직 준비되지 않았으면(PGRST202) 이 기기 최고 점수로 그대로 돌고 랭킹 칸에만 안내가 나옵니다.
 *  · 그림은 assets/duckrun/ 의 토르 에셋 9종을 씁니다(뒷모습 오리 · 원근 연못길 배경).
 *    그림이 아직 없거나 못 읽으면 간단한 색 도형으로 대신 그려서 놀이는 항상 됩니다.
 *  · 화면 코드는 YM_DUCKRUN.open({ ... }) 만 부르고, 점수 저장 · 랭킹 조회는
 *    넘겨받은 함수(opts.submitScore(score, durationMs) / opts.listRanking)로 합니다.
 */
(function () {
  'use strict';

  /* ===================================================================
     1. 규칙 · 그림
     =================================================================== */

  var BEST_KEY = 'ym.duckrun.best';
  var PERSEC_KEY = 'ym.duckrun.bestPerSec';
  var SCORE_CAP = 999999;
  var POOP_RATE = 0.2;          // 아이템 스폰 중 똥이 나오는 비율 (스폰 때마다 똥은 1개만)
  var POOP_PER_SEC = 10;        // 똥 1개당 초당점수 감점
  var ITEM_SCORE = 30;          // 별·연꽃 하나
  var SCREEN_SCORE = 10;        // 한 폭(720) 달리기
  var DIST_PER_SCREEN = 720;    // 한 폭에 해당하는 세계 거리

  var DESIGN_H = 540;           // 물리 기준 높이 (디자인 px)
  var Z_FAR = 1600;             // 스폰 지점까지의 세계 거리 (지평선 근처)
  var HORIZON_R = 0.52;         // 지평선 높이 (화면 높이 비율, 배경 그림의 길 소실점에 맞춤)
  var DUCK_YR = 0.88;           // 오리 발높이 (화면 높이 비율)
  var GRAV = 2600;              // 중력 (세계 단위/s²)
  var JUMP_V = 1150;            // 점프 초속 — 약 0.88초 체공
  var SPEED0 = 340;             // 시작 속도 (세계 단위/s) — 처음엔 느리게
  var SPEED_MAX = 2000;         // 최고 속도 (12/8 준형 님: 860 → 1200 → 2000)
  var SPEED_ACC = 8;            // 초당 가속 — 갈수록 빠르게 (최고 속도까지 약 207초)
  var STEER_V = 2.6;            // 좌우 이동 속도 (세계 x/s, x는 -1~1)
  var DUCK_X_MAX = 0.80;        // 오리가 갈 수 있는 좌우 한계
  var RUN_FRAME_MS = 130;       // 달리기 그림 바뀜 간격
  var DUCK_HALF_W = 0.20;       // 오리 몸통 반폭 (세계 x)
  var HIT_Z = 30;               // 부딪힘/줍기 판정 z 범위 — 화면에 겹쳐 보일 때만

  /* 스폰 간격 (혜민 님 12/7 요청: 장애물끼리 · 장애물-아이템 사이를 넓게) */
  var GAP_AFTER_OBS = [560, 980];    // 장애물 뒤 다음 스폰까지 세계 거리
  var GAP_AFTER_ITEM = [660, 940];   // 아이템 묶음 뒤 다음 스폰까지
  var ITEM_CLUSTER = [3, 4];         // 한 묶음 아이템 수
  var ITEM_STEP_Z = 130;             // 묶음 안 아이템 간격

  var OBSTACLES = {
    log:    { halfW: 0.30, h: 150, sprite: 'log' },    // 통나무 — 점프로 넘거나 옆으로 피하기
    stone:  { halfW: 0.36, h: 90,  sprite: 'stone' },  // 돌 — 점프로 넘거나 옆으로 피하기 (웅덩이 자리의 새 그림)
    wall:   { halfW: 0.95, h: 110, sprite: 'hurdle' }, // 길을 가로막는 긴 허들 — 오직 점프로만 (혜민 님 제안)
    wolf:   { halfW: 0.59, h: 100, sprite: 'wolf' }    // 화면 가장자리에서 불쑥 튀어나오는 큰 늑대 — 반대쪽으로 피하거나 점프
  };
  var WALL_RATE = 0.18;             // 장애물 중 허들이 나올 비율
  var WOLF_RATE = 0.15;             // 장애물 중 늑대가 나올 비율
  var WOLF_LUNGE_Z = 500;           // 이 거리 안으로 올 때까지 늑대는 숨어 있다가 화면 가장자리에서 쑥 튀어나옴
  var WOLF_FAR_X = 1.60;            // 숨어 있는 동안의 판정 자리 (화면 밖 — 닿지 않음)
  var WOLF_REST_X = 0.88;           // 다 들어온 뒤 판정 자리 — 늑대 몸통 중심, 안쪽 경계는 ±0.29라 중앙 오리도 살짝 피하거나 점프해야 함
  var PAIR_AFTER_DIST = 2200;       // 이 거리부터 장애물 2개 연속 허용 (약 3화면 — 처음엔 하나씩만)
  var PAIR_RATE = 0.35;             // 적응 구간 이후 장애물이 2개 연속으로 나올 확률
  var PAIR_STEP_Z = 420;            // 연속 두 개 사이 간격 — 시작 속도에선 1.2초, 최고 속도에선 한 번의 점프로 같이 넘을 수 있는 거리
  var ITEM_H = 110;             // 아이템이 떠 있는 높이 (세계 단위)

  var ASSET_DIR = 'assets/duckrun/';
  var SPRITE_FILES = {
    bg: 'bg_pond_sky.png',
    run1: 'duck_run_1.png', run2: 'duck_run_2.png',
    jump: 'duck_jump.png', trip: 'duck_trip.png',
    log: 'obs_log.png', stone: 'obs_stone.png',
    wolf: 'obs_wolf.png', hurdle: 'obs_hurdle.png',
    star: 'item_star.png', lotus: 'item_lotus.png',
    poop: 'item_poop.png'     /* 감점 아이템 (12/8): 먹으면 초당점수 -10 · 콤보 초기화 */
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
    el.persec = $('#dk-persec');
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
  function localPerSec() {
    var v = Number(storeGet(PERSEC_KEY, 0));
    return isFinite(v) && v > 0 ? v : 0;
  }
  function setLocalPerSec(value) {
    if (value > localPerSec()) { storeSet(PERSEC_KEY, Math.round(value * 10) / 10); }
  }

  /* ===================================================================
     4. 상태
     =================================================================== */

  var opts = {};
  var sprites = {};
  var spritesAsked = false;

  var S = null;
  var ranking = { status: 'idle', rows: [], message: '' };

  /* 세계 좌표 — x: -1(왼쪽 끝)~1(오른쪽 끝), z: 오리 앞으로의 거리(0이 오리),
     y: 땅 위 높이. 화면에는 원근으로 옮겨 그립니다. */
  function freshState() {
    return {
      running: false, over: false,
      raf: 0, lastTs: 0,
      w: 0, h: 0, scale: 1,                    // 캔버스 css 크기와 디자인 배율
      dist: 0, score: 0, itemCount: 0, itemScore: 0, combo: 0, poopCount: 0,
      speed: SPEED0, elapsed: 0,
      duckX: 0, duckY: 0, vy: 0, air: false,
      steerDir: 0,                             // 키보드 -1/0/1
      pointerId: null, pointerWorldX: 0,       // 손가락으로 가리키는 세계 x
      obstacles: [], items: [],                // {kind,x,z} / {kind,x,z,got}
      nextSpawnAt: 900,                        // 다음 스폰까지 남은 누적 거리 기준
      noSpawn: false,                          // 검증용 — 참이면 예정 스폰을 멈춥니다
      lastSpawnKind: null,
      spawnLog: [],                            // 검증용 스폰 기록 {kind, dist}
      startedAt: 0, submitted: false, submitState: { pending: false },
      serverOff: false, playsToday: null, exhausted: false, tooShort: false, bestPerSec: null,
      res: null
    };
  }

  function horizonY() { return Math.round(S.h * HORIZON_R); }
  function duckGroundY() { return Math.round(S.h * DUCK_YR); }

  /* 세계 z → 화면 원근. p가 1이면 오리 자리, 0이면 지평선. */
  function persp(z) {
    var p = 1 - z / Z_FAR;
    if (p < 0) { p = 0; }
    if (p > 1) { p = 1; }
    return p * p;
  }
  function screenYAt(z) {
    return horizonY() + (duckGroundY() - horizonY()) * persp(z);
  }
  function scaleAt(z) {
    return 0.06 + 0.94 * persp(z);
  }
  function screenXAt(x, z) {
    var half = S.w * 0.34 * (0.10 + 0.90 * persp(z));
    return S.w / 2 + x * half;
  }
  /* 높이(세계) → 화면 px 들림. 멀리 있을수록 같은 높이도 작게 보이게 합니다. */
  function liftPx(y, s) {
    return y * (S.h * 0.30) / 220 * (s === undefined ? 1 : s);
  }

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
     6. 놀이 한 판
     =================================================================== */

  function resize() {
    var rect = el.stage.getBoundingClientRect();
    var w = Math.max(280, Math.floor(rect.width));
    var h = Math.max(280, Math.floor(rect.height));
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    el.canvas.width = Math.floor(w * dpr);
    el.canvas.height = Math.floor(h * dpr);
    el.canvas.style.width = w + 'px';
    el.canvas.style.height = h + 'px';
    S.w = w;
    S.h = h;
    S.scale = h / DESIGN_H;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function startRun() {
    if (S.exhausted) { showExhausted(); return; }
    var keepPlays = S.playsToday;
    var keepServerOff = S.serverOff;
    S = freshState();
    S.playsToday = keepPlays;
    S.serverOff = keepServerOff;
    resize();
    hide(el.over);
    if (el.restartBtn) { el.restartBtn.disabled = false; }
    S.running = true;
    S.startedAt = Date.now();
    S.lastTs = 0;
    hint('좌우로 끌어 피하고 · 톡 두드려 점프!');
    cancelAnimationFrame(S.raf);
    S.raf = requestAnimationFrame(tick);
  }

  function jump() {
    if (!S || !S.running || S.over || S.air) { return; }
    S.air = true;
    S.vy = JUMP_V;
  }

  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  /* 다음 스폰 — 장애물 55% · 아이템 묶음 45%, 간격은 위 규칙대로 넉넉히 */
  function planNextSpawn() {
    var gap = S.lastSpawnKind === 'item'
      ? rand(GAP_AFTER_ITEM[0], GAP_AFTER_ITEM[1])
      : rand(GAP_AFTER_OBS[0], GAP_AFTER_OBS[1]);
    S.nextSpawnAt = S.dist + gap * Math.max(1, S.speed / SPEED0);
  }

  function spawn() {
    var isItem = Math.random() < 0.45;
    if (isItem) {
      var ix = rand(-0.55, 0.55);
      var isPoop = Math.random() < POOP_RATE;
      var kind = isPoop ? 'poop' : pick(['star', 'lotus']);
      var n = isPoop ? 1 : Math.round(rand(ITEM_CLUSTER[0], ITEM_CLUSTER[1]));
      for (var i = 0; i < n; i++) {
        S.items.push({ kind: kind, x: ix, z: Z_FAR + i * ITEM_STEP_Z, got: false, seed: Math.random() * 6.28 });
      }
      S.lastSpawnKind = 'item';
      S.spawnLog.push({ kind: kind, dist: Math.round(S.dist) });
    } else {
      var r = Math.random();
      var okind = r < WALL_RATE ? 'wall' : (r < WALL_RATE + WOLF_RATE ? 'wolf' : pick(['log', 'stone']));
      var firstX = 0;
      if (okind === 'wall') {
        S.obstacles.push({ kind: okind, x: 0, z: Z_FAR });
      } else if (okind === 'wolf') {
        var side = pick([-1, 1]);
        S.obstacles.push({ kind: okind, x: side * WOLF_FAR_X, z: Z_FAR, side: side });   // 화면 밖에 숨어 있다가 가까워지면 가장자리에서 불쑥
      } else {
        firstX = rand(-0.62, 0.62);
        S.obstacles.push({ kind: okind, x: firstX, z: Z_FAR });
      }
      /* 적응 구간이 지나면 일정 확률로 하나 더 — 두 개 연속. 늑대는 언제나 단독 */
      if (okind !== 'wolf' && S.dist >= PAIR_AFTER_DIST && Math.random() < PAIR_RATE) {
        var p2kind = pick(['log', 'stone']);
        var p2x = rand(-0.62, 0.62);
        if (okind !== 'wall') {
          /* 앞 것과 다른 차선에 놓아 옆으로 피할 틈을 남김 */
          p2x = firstX >= 0 ? firstX - rand(0.55, 1.0) : firstX + rand(0.55, 1.0);
          if (p2x > 0.62) { p2x = 0.62; }
          if (p2x < -0.62) { p2x = -0.62; }
        }
        S.obstacles.push({ kind: p2kind, x: p2x, z: Z_FAR + PAIR_STEP_Z });
        S.spawnLog.push({ kind: 'pair+' + p2kind, dist: Math.round(S.dist) });
      }
      S.lastSpawnKind = 'obs';
      S.spawnLog.push({ kind: okind, dist: Math.round(S.dist) });
    }
    if (S.spawnLog.length > 400) { S.spawnLog.shift(); }
    planNextSpawn();
  }

  /* 콤보 배수 — 10개마다 +1, 상한 없음 (12/8 준형 님). 11개째 ×2, 21개째 ×3, 31개째 ×4 ... */
  function comboMultOf(c) { return c > 0 ? 1 + Math.floor((c - 1) / 10) : 1; }

  function trip() {
    S.over = true;
    S.running = false;
    showOver();
  }

  function step(dt) {
    S.elapsed += dt;
    S.speed = Math.min(SPEED_MAX, S.speed + SPEED_ACC * dt);
    S.dist += S.speed * dt;
    S.score = Math.min(SCORE_CAP, Math.floor(S.dist / DIST_PER_SCREEN) * SCREEN_SCORE + S.itemScore);

    /* 좌우 이동 — 키보드 방향 또는 손가락이 가리키는 자리로 */
    if (S.steerDir !== 0) {
      S.duckX += S.steerDir * STEER_V * dt;
    } else if (S.pointerId !== null) {
      var dx = S.pointerWorldX - S.duckX;
      var maxMove = STEER_V * dt;
      S.duckX += Math.abs(dx) < maxMove ? dx : (dx > 0 ? maxMove : -maxMove);
    }
    if (S.duckX > DUCK_X_MAX) { S.duckX = DUCK_X_MAX; }
    if (S.duckX < -DUCK_X_MAX) { S.duckX = -DUCK_X_MAX; }

    /* 점프 — 위로 솟았다가 땅에 착지 */
    if (S.air) {
      S.duckY += S.vy * dt;
      S.vy -= GRAV * dt;
      if (S.duckY <= 0) {
        S.duckY = 0;
        S.vy = 0;
        S.air = false;
      }
    }

    /* 스폰 */
    if (!S.noSpawn && S.dist >= S.nextSpawnAt) { spawn(); }

    /* 전진 — z를 오리 쪽으로 당김 */
    var move = S.speed * dt;
    var i, e;
    for (i = S.obstacles.length - 1; i >= 0; i--) {
      e = S.obstacles[i];
      e.z -= move;
      if (e.kind === 'wolf') {
        var prog = Math.min(1, Math.max(0, (WOLF_LUNGE_Z - e.z) / WOLF_LUNGE_Z));
        e.x = (e.side || 1) * (WOLF_FAR_X - (WOLF_FAR_X - WOLF_REST_X) * prog);
      }
      if (e.z < -140) { S.obstacles.splice(i, 1); continue; }
      if (!S.over && Math.abs(e.z) < HIT_Z) {
        var spec = OBSTACLES[e.kind];
        if (Math.abs(e.x - S.duckX) < spec.halfW + DUCK_HALF_W && S.duckY < spec.h) {
          trip();
          return;
        }
      }
    }
    for (i = S.items.length - 1; i >= 0; i--) {
      e = S.items[i];
      e.z -= move;
      if (e.z < -140) { if (!e.got && e.kind !== 'poop') { S.combo = 0; } S.items.splice(i, 1); continue; }
      if (!e.got && Math.abs(e.z) < HIT_Z && Math.abs(e.x - S.duckX) < 0.30 + DUCK_HALF_W) {
        e.got = true;
        if (e.kind === 'poop') {
          S.poopCount++;      /* 똥: 점수는 그대로, 초당점수 -10 · 콤보 초기화 */
          S.combo = 0;
        } else {
          S.itemCount++;
          S.combo++;
          S.itemScore += ITEM_SCORE * comboMultOf(S.combo);
        }
        S.items.splice(i, 1);
      }
    }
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

  /* ===================================================================
     7. 그리기 (뒤에서 보는 원근)
     =================================================================== */

  function drawBg() {
    var w = S.w, h = S.h;
    if (spriteReady('bg')) {
      var img = sprites.bg;
      /* cover — 세로를 꽉 채우고 가로는 가운데만 */
      var sc = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      var dw = img.naturalWidth * sc, dh = img.naturalHeight * sc;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
    } else {
      var grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#bfe3f0');
      grad.addColorStop(HORIZON_R, '#d9ecd8');
      grad.addColorStop(HORIZON_R + 0.01, '#e8d9b0');
      grad.addColorStop(1, '#d9c49a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

  }

  function drawEntity(e, isItem) {
    var z = e.z;
    if (z < -60 || z > Z_FAR + ITEM_STEP_Z * 4) { return; }
    var s = scaleAt(z);
    var x = screenXAt(e.x, z);
    var y = screenYAt(z);
    var key = e.kind;

    if (isItem) {
      var bob = Math.sin(S.elapsed * 3 + (e.seed || 0)) * 12;
      y -= liftPx(ITEM_H + bob, s);
      var iw = S.h * 0.12 * s;
      if (spriteReady(key)) {
        var iwx = key === 'poop' ? iw * sprites[key].naturalWidth / sprites[key].naturalHeight : iw;   /* 똥은 444×512 비율대로 */
        ctx.drawImage(sprites[key], x - iwx / 2, y - iw / 2, iwx, iw);
      } else {
        ctx.fillStyle = key === 'star' ? '#ffd95e' : (key === 'poop' ? '#8b5a2b' : '#f6a8d8');
        ctx.beginPath();
        ctx.arc(x, y, iw / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    /* 장애물 — 땅에 붙어 있고 가까이 올수록 커짐 (폭은 판정과 같은 세계 반폭에서) */
    var spec = OBSTACLES[key];
    var spriteKey = spec.sprite || key;
    var wpx = 2 * spec.halfW * S.w * 0.34 * s;
    var hpx = spriteReady(spriteKey)
      ? wpx * (sprites[spriteKey].naturalHeight / sprites[spriteKey].naturalWidth)
      : wpx * (spriteKey === 'log' ? 0.45 : 0.22);
    if (spriteReady(spriteKey)) {
      if (key === 'wolf') {
        /* 늑대 — 멀리선 그리지 않고, 가까워지면 캔버스 가장자리에 잘린 면을 붙인 채 쑥 튀어나옴 */
        if (z > WOLF_LUNGE_Z) { return; }
        var prog = Math.min(1, Math.max(0, (WOLF_LUNGE_Z - z) / WOLF_LUNGE_Z));
        var slide = wpx * (1 - prog);
        if ((e.side || 1) === 1) {
          /* 오른쪽: 잘린 면이 캔버스 오른쪽 끝에 붙게 좌우 반전 */
          ctx.save();
          ctx.translate(S.w + slide, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(sprites[spriteKey], 0, y - hpx, wpx, hpx);
          ctx.restore();
        } else {
          ctx.drawImage(sprites[spriteKey], -slide, y - hpx, wpx, hpx);
        }
        return;
      }
      ctx.drawImage(sprites[spriteKey], x - wpx / 2, y - hpx, wpx, hpx);
    } else if (key === 'wolf') {
      if (z > WOLF_LUNGE_Z) { return; }
      ctx.fillStyle = '#7a7a8c';
      ctx.fillRect(0, y - hpx, wpx * 0.6, hpx);
    } else if (spriteKey === 'log') {
      ctx.fillStyle = '#8a5a34';
      ctx.fillRect(x - wpx / 2, y - hpx, wpx, hpx);
      ctx.fillStyle = '#6f4526';
      ctx.fillRect(x - wpx / 2, y - hpx, wpx, Math.max(2, hpx * 0.18));
    } else {
      ctx.fillStyle = 'rgba(70, 140, 190, .8)';
      ctx.beginPath();
      ctx.ellipse(x, y - hpx / 2, wpx / 2, hpx / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawDuck() {
    var size = S.h * 0.30;
    var x = screenXAt(S.duckX, 0);
    var gy = duckGroundY();
    var lift = liftPx(S.duckY);

    /* 그림자 — 뛰면 멀어지며 옅어짐 */
    var shScale = Math.max(0.45, 1 - S.duckY / 320);
    ctx.fillStyle = 'rgba(60, 50, 30, ' + (0.22 * shScale).toFixed(3) + ')';
    ctx.beginPath();
    ctx.ellipse(x, gy - 2, size * 0.30 * shScale, size * 0.08 * shScale, 0, 0, Math.PI * 2);
    ctx.fill();

    var bob = (!S.air && !S.over && S.running) ? Math.sin(S.elapsed * 14) * 3 : 0;
    var key = 'run1';
    if (S.over) { key = 'trip'; }
    else if (S.air) { key = 'jump'; }
    else { key = (Math.floor(S.elapsed * 1000 / RUN_FRAME_MS) % 2 === 0) ? 'run1' : 'run2'; }

    var dy = gy - lift + bob;
    if (spriteReady(key)) {
      ctx.drawImage(sprites[key], x - size / 2, dy - size, size, size);
    } else {
      ctx.fillStyle = '#ffcf4d';
      ctx.beginPath();
      ctx.ellipse(x, dy - size / 2, size / 2, size * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(x + size * 0.28, dy - size * 0.72, size * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function draw() {
    if (!ctx || !S) { return; }
    drawBg();

    /* 먼 것부터 그려서 가까운 것이 앞에 오게 */
    var all = [];
    S.items.forEach(function (t) { if (!t.got) { all.push({ e: t, item: true }); } });
    S.obstacles.forEach(function (o) { all.push({ e: o, item: false }); });
    all.sort(function (a, b) { return b.e.z - a.e.z; });
    all.forEach(function (r) { drawEntity(r.e, r.item); });

    drawDuck();

    /* 콤보 배지 */
    if (S.running && S.combo >= 2) {
      var comboMult = comboMultOf(S.combo);
      ctx.save();
      ctx.font = '700 15px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = comboMult > 1 ? '#d97706' : '#0f766e';
      ctx.fillText('콤보 ' + S.combo + (comboMult > 1 ? ' · ' + comboMult + '배!' : ''), S.w - 8, 26);
      ctx.restore();
    }

    /* 똥 감점 표시 */
    if (S.running && S.poopCount > 0) {
      ctx.save();
      ctx.font = '700 13px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#b45309';
      ctx.fillText('똥 ' + S.poopCount + '개 · 초당 -' + (S.poopCount * POOP_PER_SEC), S.w - 8, S.combo >= 2 ? 44 : 26);
      ctx.restore();
    }

    /* 점수 HUD */
    if (el.score) { el.score.textContent = fmt(S.score); }
    if (el.best) { el.best.textContent = fmt(Math.max(localBest(), S.score)); }
    if (el.persec) {
      if (S.running && S.startedAt) {
        el.persec.textContent = fmtPerSec(adjPerSec(S.score * 1000 / Math.max(1, Date.now() - S.startedAt)));
      } else {
        var bps = (S.bestPerSec != null && S.bestPerSec > 0) ? S.bestPerSec : localPerSec();
        el.persec.textContent = bps > 0 ? fmtPerSec(bps) : '-';
      }
    }
    paintPlays();
  }

  function paintPlays() {
    if (!el.plays) { return; }
    if (S.playsToday === null || S.playsToday === undefined) { el.plays.textContent = '-'; return; }
    el.plays.textContent = String(S.playsToday);
  }

  /* 똥 감점이 반영된 초당점수 (서버와 같은 식: 초당 - 10 × 똥 개수, 0 미만 없음) */
  function adjPerSec(v) { return Math.max(0, v - POOP_PER_SEC * (S.poopCount || 0)); }

  function fmt(n) { return String(Math.floor(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  function fmtPerSec(v) {
    if (v === null || v === undefined || v === '') { return '-'; }
    var n = Number(v);
    if (!isFinite(n)) { return '-'; }
    return String(Math.round(n * 10) / 10);
  }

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
    if (S.tooShort) { return '10초 미만으로 끝난 판은 기록되지 않아요 · 조금 더 버텨 보세요!'; }
    if (S.submitState.pending) { return '문파 랭킹에 올리는 중이에요…'; }
    if (res && res.rank) {
      var line = (res.is_new_best ? '🎉 <b>새 최고 기록</b> · ' : '') +
        '문파 랭킹 <b>' + res.rank + '위</b><br>이번 판 초당점수 <b>' + fmtPerSec(res.per_sec) + '</b>점 · 최고 초당점수 ' + fmtPerSec(res.best_per_sec) + '점';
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
        '<p class="gd-over__meta">이 기기 최고 <b>' + fmt(localBest()) + '</b>점' +
          (S.poopCount > 0 ? ' · 똥 ' + S.poopCount + '개 (초당점수 -' + (S.poopCount * POOP_PER_SEC) + ')' : '') + '</p>' +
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
    if (duration >= 10000) { setLocalPerSec(adjPerSec(S.score * 1000 / duration)); }
    opts.submitScore(S.score, duration, S.poopCount).then(function (res) {
      S.submitState.pending = false;
      S.res = res || null;
      if (res && typeof res.plays_today === 'number') { S.playsToday = res.plays_today; }
      if (res && typeof res.best_score === 'number') { setLocalBest(res.best_score); }
      if (res && typeof res.best_per_sec === 'number') { S.bestPerSec = res.best_per_sec; }
      if (window.YM_TIERS && window.YM_TIERS.refresh) { window.YM_TIERS.refresh(true); }   /* 지급 대기 구간 표시 갱신 */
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
      } else if (msg.indexOf('10초 미만') !== -1) {
        S.tooShort = true;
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
    html += '<p class="gd-sheet__note gd-sheet__note--reset"><span class="gd-sheet__line">🔄 <b>매주 월요일 0시</b>에 초기화돼요</span><span class="gd-sheet__line">지난 순위는 <b>명예의 전당</b>에서 볼 수 있어요</span><span class="gd-sheet__line">⏱ <b>초당점수</b> 순위 · 10초 이상 버틴 판만 기록돼요</span></p>';
    html += '<ol class="gd-rank">';
    var me = opts.nickname ? String(opts.nickname).toLowerCase() : '';
    ranking.rows.forEach(function (row, i) {
      var mine = me && String(row.nickname || '').toLowerCase() === me;
      html += '<li class="gd-rank__row' + (mine ? ' is-mine' : '') + '">' +
        '<span class="gd-rank__no">' + (row.rank || (i + 1)) + '</span>' +
        rankAvatarMarkup(row.nickname, row.avatar) +
        '<span class="gd-rank__who"><b>' + escapeHtml(row.nickname || '') + '</b></span>' +
        rankPoopMarkup(row) +
        '<span class="gd-rank__score">초당점수 ' + (row.per_sec != null ? escapeHtml(String(row.per_sec)) : fmt(row.best_score)) +
          rankSubMarkup(row) + '</span>' +
        '</li>';
    });
    html += '</ol>';
    return html;
  }

  /* 보조 숫자 (표시 전용, 12/8): 그 판의 총점(원점수) · 똥 개수. 순위·보상 계산에는 쓰지 않음 */
  function rankSubMarkup(row) {
    var raw = (row.raw_score != null) ? row.raw_score : row.best_score;
    return raw != null ? '<small class="gd-rank__sub">총점 ' + escapeHtml(fmt(raw)) + '</small>' : '';
  }

  /* 똥 개수: 초당점수 왼쪽에 똥 아이콘 + 숫자 (12/8 준형 님). 0개면 숨김 */
  function rankPoopMarkup(row) {
    var n = Math.floor(Number(row.poop) || 0);
    if (n <= 0) { return ''; }
    return '<span class="gd-rank__poop" title="똥 ' + n + '개"><img src="' + ASSET_DIR + SPRITE_FILES.poop + '" alt="똥" width="14" height="16">' + n + '</span>';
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
     10. 열기 · 닫기 · 입력
     =================================================================== */

  function show(node) { if (node) { node.hidden = false; } }
  function hide(node) { if (node) { node.hidden = true; } }
  function hint(text) { if (el.hint) { el.hint.textContent = text || ''; } }

  /* 화면 x → 오리 자리에서의 세계 x */
  function worldXFromScreen(px) {
    var rect = el.canvas.getBoundingClientRect();
    var half = S.w * 0.34;
    var x = (px - rect.left - S.w / 2) / half;
    if (x > DUCK_X_MAX) { x = DUCK_X_MAX; }
    if (x < -DUCK_X_MAX) { x = -DUCK_X_MAX; }
    return x;
  }

  var pointer = { id: null };

  function onPointerDown(e) {
    if (!S || el.root.hidden) { return; }
    if (e.target !== el.canvas) { return; }   // 결과 카드 버튼 등은 그대로 눌리게
    e.preventDefault();
    pointer.id = e.pointerId;
    S.pointerId = e.pointerId;
    S.pointerWorldX = worldXFromScreen(e.clientX);
    try { el.stage.setPointerCapture(e.pointerId); } catch (err) { /* 구형 브라우저 */ }
    jump();   // 누르는 순간 바로 점프 — 끌어서 피하는 동작과 겹쳐도 아이템 획득에는 영향 없음
  }
  function onPointerMove(e) {
    if (!S || pointer.id !== e.pointerId) { return; }
    S.pointerWorldX = worldXFromScreen(e.clientX);
  }
  function onPointerUp(e) {
    if (!S || pointer.id !== e.pointerId) { return; }
    pointer.id = null;
    S.pointerId = null;
  }

  var keysDown = {};
  function onKeyDown(e) {
    if (el.root.hidden) { return; }
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      jump();
      return;
    }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
      keysDown[e.code] = true;
      S.steerDir = (keysDown.ArrowLeft ? -1 : 0) + (keysDown.ArrowRight ? 1 : 0);
    }
  }
  function onKeyUp(e) {
    if (!S) { return; }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      keysDown[e.code] = false;
      S.steerDir = (keysDown.ArrowLeft ? -1 : 0) + (keysDown.ArrowRight ? 1 : 0);
    }
  }

  var bound = false;
  function bind() {
    if (bound) { return; }
    bound = true;
    el.close.addEventListener('click', close);
    el.rankBtn.addEventListener('click', function () { openSheet('rank'); });
    el.restartBtn.addEventListener('click', startRun);
    el.stage.addEventListener('pointerdown', onPointerDown);
    el.stage.addEventListener('pointermove', onPointerMove);
    el.stage.addEventListener('pointerup', onPointerUp);
    el.stage.addEventListener('pointercancel', onPointerUp);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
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
    window.YM_GAME_ACTIVE = true;   // 게임이 떠 있는 동안 앱 업데이트 안내·자동 전환을 미룹니다
    if (!S) { S = freshState(); }
    resize();
    if (ranking.status === 'idle') { loadRanking(); }
    if (window.YM_TIERS) { window.YM_TIERS.update('duckrun', 0); }   /* 구간 보상표(준형 님 12/8: 초당점수 30·40·50·60·100) */
    startRun();
  }

  function close() {
    window.YM_GAME_ACTIVE = false;
    if (S) { S.running = false; cancelAnimationFrame(S.raf); }
    el.root.hidden = true;
    document.body.classList.remove('is-game-open');
  }

  window.YM_DUCKRUN = { open: open, close: close };

  /* 검증용 — 로컬 시험에서만 씁니다 (화면에는 나오지 않음) */
  window.YM_DUCKRUN._debug = {
    state: function () {
      return S ? {
        running: S.running, over: S.over, dist: Math.round(S.dist), score: S.score, poop: S.poopCount, combo: S.combo, itemCount: S.itemCount,
        speed: Math.round(S.speed), duckX: S.duckX, duckY: Math.round(S.duckY), air: S.air,
        obstacles: S.obstacles.map(function (o) { return { kind: o.kind, x: o.x, z: Math.round(o.z) }; }),
        items: S.items.map(function (t) { return { kind: t.kind, x: t.x, z: Math.round(t.z) }; }),
        spawnLog: S.spawnLog.slice()
      } : null;
    },
    tick: function (n, dt) { for (var i = 0; i < n && S && S.running; i++) { step(dt || 0.016); } },   /* 검사용: 시간을 앞으로 감기 */
    jump: jump,
    setNoSpawn: function (v) { if (S) { S.noSpawn = !!v; } },
    steer: function (dir) { if (S) { S.steerDir = dir; } },
    setDuckX: function (x) { if (S) { S.duckX = x; } },
    spawnNow: function (kind) {
      if (!S) { return; }
      if (kind === 'star' || kind === 'lotus' || kind === 'poop') {
        S.items.push({ kind: kind, x: 0, z: Z_FAR, got: false, seed: 0 });
      } else {
        S.obstacles.push({ kind: kind || 'log', x: 0, z: Z_FAR });
      }
    }
  };
})();

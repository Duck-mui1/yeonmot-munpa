/* 연못 — 🫧 연못보글 (구슬 쏘기)
 *
 *  · 구슬 쏘기 방식입니다. 아래 발사대의 오리가 구슬을 쏘아 올리고, 같은 얼굴 세 개 이상이
 *    붙으면 터집니다. 터진 뒤 공중에 매달린 구슬은 떨어지며 추가 점수를 줍니다.
 *  · 조준 — 화면을 누른 곳을 향해 쏩니다(누르고 있으면 조준선). 벽에 한 번 반사됩니다.
 *  · 천장 내리기 — 여덟 발(자리표시자)마다 구슬 무리가 한 줄 내려옵니다.
 *    구슬이 아래 데드라인에 닿으면 그 판은 끝. 전부 터뜨리면 보너스 500점과 함께 새 판이 나옵니다.
 *  · 점수(자리표시자 — 시연 뒤 뮤즈·오즈 확정) — 터뜨림 10점/개, 낙하 20점/개,
 *    낙하 다섯 개 이상이면 낙하 점수 ×2, 연속으로 터뜨리면(연쇄) 터뜨림 점수 ×1.5·×2.
 *    상한은 99,999점입니다.
 *  · 판수 제한 없음 — 12/7 준형 님이 하루 세 판을 풀었습니다(DAY_PLAYS).
 *    서버가 아직 준비되지 않았으면(PGRST202) 이 기기 최고 점수로 그대로 돌고 랭킹 칸에만 안내가 나옵니다.
 *  · 그림 — 구슬은 신수팡과 같은 경단 얼굴 그림(assets/gyeongdan/tier-11·9·7·6·3·2.png (백운단·황요호단·곰단·돼지단·쥐단·사마귀단)),
 *    발사대 오리와 배경은 오리 대모험 그림(assets/duckrun/)을 씁니다.
 *    그림을 못 읽으면 간단한 색 도형으로 대신 그려서 놀이는 항상 됩니다.
 *  · 화면 코드는 YM_BOBBLE.open({ ... }) 만 부르고, 점수 저장 · 랭킹 조회는
 *  · 12/7 준형 님 — 점수는 개당 1점, 랭킹은 아직 도입하지 않습니다(기기 기록만).
 */
(function () {
  'use strict';

  /* ===================================================================
     1. 규칙 · 그림
     =================================================================== */

  var BEST_KEY = 'ym.bobble.best';
  var BEST_COMBO_KEY = 'ym.bobble.bestcombo';   /* 이 기기 역대 최대 콤보 */
  var PLAYS_KEY = 'ym.bobble.plays';   /* {d:'YYYY-MM-DD', n:판수} — 서버 도입 전까지 이 기기에서 하루 세 판을 셉니다 */
  var SAVE_KEY = 'ym.bobble.save.v1';  /* 진행 중인 판 — 경단만들기처럼 기기에 저장해 닫아도 이어서 합니다 */
  var BATTLE_SAVE_KEY = 'ym.bobble.battle.save.v1';  /* 12/9 준형 님 — 배틀 판 저장은 싱글과 분리 (싱글에 저장·배지가 섞여 보인다는 지적) */
  var SCORE_CAP = 99999;
  /* 12/7 준형 님: 점수는 일단 1점으로만 — 터뜨림·낙하 모두 개당 1점, 배율 없음 */
  var POP_SCORE = 10;
  var DROP_SCORE = 10;
  var COMBO_MAX = 3;            // 콤보 배수 상한: 연속 1번째 x1 · 2번째 x2 · 3번째 이후 x3
  var CLEAR_BONUS = 500;        // 전부 터뜨림
  var STAGE_RATIO = 625 / 540;   // 판 세로/가로 (두 줄 확장)
  var SHOTS_PER_ROW = 6;        // 천장 내리기 기본 간격 (발) — 12/7 준형 님 확정
  /* 12/7 준형 님 결정 — 줄이 많이 내려올수록 더 자주 내려옵니다: 60줄부터 5발마다 · 80줄부터 4발마다 · 100줄부터 3발마다 (줄 = 천장이 내려온 횟수) */
  var ROW_SPEED_STEPS = [{ rows: 60, every: 5 }, { rows: 80, every: 4 }, { rows: 100, every: 3 }];
  function rowEvery(rowsDown) {
    if (S && S.battle && S.battle.mode === 'challenge') { return SHOTS_PER_ROW; }   // 도전 판은 천장 가속 없음 (12/8 준형 님)
    var iv = SHOTS_PER_ROW;
    for (var i = 0; i < ROW_SPEED_STEPS.length; i++) {
      if (rowsDown >= ROW_SPEED_STEPS[i].rows) { iv = ROW_SPEED_STEPS[i].every; }
    }
    return iv;
  }
  /** 쏜 발 수로부터 (내려온 줄 수, 이번 줄 간격, 이번 줄에서 쏜 발 수)를 셉니다 — 저장·이어하기와 같은 기준 */
  function rowStats(shots) {
    var rows = 0, left = Math.max(0, shots || 0);
    for (;;) {
      var iv = rowEvery(rows);
      if (left < iv) { return { rows: rows, every: iv, into: left }; }
      left -= iv; rows++;
    }
  }
  var DAY_PLAYS = Infinity;     // 하루 판수 제한 없음 (12/7 준형 님 — 처음 설계의 하루 세 판을 풀었습니다)

  /* 연못배틀보글(12/8 준형 님 확정) — 한 발에 4개 이상 터지면 (터진-3)개 저장하고 떨어진 구슬은 1개당 1개씩 더 저장, 저장 누적이 9개 이상이 되는 발에 전부 한 번에 투입.
     혼자 등록 판은 일반 연못보글 규칙 그대로(7·8종 확장·가속), 도전 판은 6종 고정·가속 없음 */
  var BATTLE_SAVE_MIN = 4;
  var BATTLE_INJECT_AT = 9;

  var DESIGN_H = 540;           // 디자인 기준 높이
  var R = 24.5;                 // 구슬 반지름 (design px) — 12/7 준형: 한 줄 10개로 최대한 크게 (판 폭 514.5/540)
  var COLS = 10;                // 짝수 줄 구슬 수 (홀수 줄은 9) — 12/7 준형: 한 줄 10개
  var ROWS_START = 5;           // 시작 줄 수
  var COLORS = 6;               // 처음 구슬 색(얼굴) 수
  /* 12/7 준형 님 결정 — 한 판에서 천장이 내려온 줄 수가 늘수록 구슬 종류가 늘어 어려워집니다.
     처음 6종 · 20줄 뒤부터 10단계 · 40줄 뒤부터 호랑이단(5단계) */
  var COLOR_STEPS = [{ rows: 20, colors: 7 }, { rows: 40, colors: 8 }];
  var ROW_H = R * 1.732;        // 벌집 격자 줄 높이 (√3·R)
  var SHOT_V = 700;             // 발사 속도 (design px/s)
  var TOP_Y = 8;                // 첫 줄 중심의 천장 여백
  var DEADLINE_PAD = 128;       // 데드라인 = 화면 아래에서 이 만큼 위
  var MIN_ANGLE = 0.18;         // 조준 최소각(라디안, 수평 기준)
  var FIELD_W = COLS * 2 * R + R;  // 구슬 판 가로 폭(벽과 벽 사이)

  var BUBBLE_FILES = ['assets/gyeongdan/tier-11.png', 'assets/gyeongdan/tier-9.png',
                      'assets/gyeongdan/tier-7.png', 'assets/gyeongdan/tier-6.png',
                      'assets/gyeongdan/tier-3.png', 'assets/gyeongdan/tier-2.png',
                      'assets/gyeongdan/tier-10.png', 'assets/gyeongdan/tier-5.png',
                      'assets/gyeongdan/tier-8.png'];
  var DUCK_FILE = 'assets/bobble/duck_ready_clear.png';     // 12/7 준형 확정 — 준비 자세
  var DUCK_JUMP_FILE = 'assets/bobble/duck_throw_clear.png'; // 던지는 자세
  var DUCK_ASSIST_FILE = 'assets/bobble/duck_assist_clear.png'; // 다음 경단을 건네는 오리   // 발사 순간에만 섞음
  var POP_HOLD_S = 0.3;         // 구슬이 도착해 붙은 뒤 터지기까지 보여 주는 시간(초) — 12/7 준형 님: 조금 길게
  var FALL_S = 0.7;             // 매달릴 곳을 잃은 구슬이 아래로 떨어지는 시간(초) — 12/7 준형 님: 조금 길게
  var FALL_G = 800;             // 떨어지는 가속(design px/s²)
  var SHOOT_POSE_S = 0.2;       // 발사 자세 유지 시간(초)
  var BG_FILE = 'assets/bobble/bg_soft.webp';   // 12/7 준형 확정 — 안개 낀 듯 흐린 연못 풍경
  var FALLBACK_COLORS = ['#f2718c', '#f2b950', '#69b578', '#5b9df2', '#a778e8', '#4fc3c8', '#cf8a5f', '#e8952f'];

  /* ===================================================================
     2. DOM
     =================================================================== */

  var $ = function (sel, root) { return (root || document).querySelector(sel); };

  var el = {};
  var ctx = null;

  function grabDom() {
    el.root = $('#bobble');
    el.panel = $('.survival__panel', el.root);
    el.stage = $('#bobble-stage');
    el.canvas = $('#bobble-canvas');
    el.score = $('#bb-score');
    el.best = $('#bb-best');
    el.plays = $('#bb-plays');
    el.combo = $('#bb-combo');
    el.chips = $('#bb-chips');
    el.chipTurn = $('#bb-chip-turn');
    el.chipWarn = $('#bb-chip-warn');
    el.over = $('#bb-over');
    el.close = $('#bobble-close');
    el.restartBtn = $('#bb-restart-btn');
    el.hint = $('#bb-hint');
    el.sheet = $('#bb-sheet');
    el.rankBtn = $('#bb-rank-btn');
    el.battleBtn = $('#bb-battle-btn');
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
    try { window.localStorage.setItem((window.YM_GAME_KEY_PREFIX || '') + key, JSON.stringify(value)); } catch (e) { /* 무시 */ }
  }
  /* 진행 중인 판 저장·복원 — 경단만들기와 같은 기기 저장 방식. 오늘 날짜의 저장만 복원합니다 */
  function saveGame() {
    if (!S || !S.running || S.over || !S.rows || S.hold) { return; }
    var payload = {
      d: todayKey(), grid: S.grid, rows: S.rows, par: S.par,
      playMs: Math.round(S.playMs || 0), score: S.score, chain: S.chain, maxChain: S.maxChain || 0, pendingRow: !!S.pendingRow, shots: S.shots, cur: S.cur, next: S.next
    };
    if (S.battle) {   // 배틀 판은 저장 누적·발별 로그·투입 목록·대상 정보도 함께 저장 (12/8 준형 님 — 이어하기 유지)
      payload.battle = { mode: S.battle.mode, runId: S.battle.runId, targetTurns: S.battle.targetTurns,
                         targetShots: S.battle.targetShots, saved: S.battle.saved, banked: S.battle.banked || 0, log: S.battle.log, dropLog: S.battle.dropLog || [], ownShots: S.battle.ownShots, dropped: S.battle.dropped || 0, recordBroken: !!S.battle.recordBroken };
    }
    storeSet(S.battle ? BATTLE_SAVE_KEY : SAVE_KEY, payload);
  }
  function clearSave() { try { window.localStorage.removeItem((window.YM_GAME_KEY_PREFIX || '') + SAVE_KEY); } catch (e) { /* 무시 */ } }
  function readSave(key) {
    var sv = storeGet(key || SAVE_KEY, null);
    if (!sv || typeof sv !== 'object') { return null; }
    if (sv.d !== todayKey()) { return null; }                          // 어제 판은 이어하지 않음
    if (!Array.isArray(sv.grid) || !sv.grid.length) { return null; }
    if (typeof sv.rows !== 'number' || sv.rows < 1 || sv.rows > 60) { return null; }
    if (typeof sv.cur !== 'number' || typeof sv.next !== 'number') { return null; }
    if (sv.battle !== undefined && sv.battle !== null) {
      if (typeof sv.battle !== 'object' || (sv.battle.mode !== 'solo' && sv.battle.mode !== 'challenge')) { sv.battle = null; }
    }
    return sv;
  }

  /* 배틀 판 저장본 읽기 — 전용 슬롯 우선, 슬롯 나누기 전 저장(구 슬롯의 배틀 판)도 찾아 줍니다 */
  function readBattleSave() {
    var sv = readSave(BATTLE_SAVE_KEY);
    if (sv && sv.battle) { return sv; }
    var legacy = readSave(SAVE_KEY);
    if (legacy && legacy.battle) { return legacy; }
    return null;
  }

  function localBestCombo() { return Math.max(0, Number(storeGet(BEST_COMBO_KEY, 0)) || 0); }
  function localBest() { return Math.max(0, Number(storeGet(BEST_KEY, 0)) || 0); }
  function todayKey() {
    var t = new Date();
    function p2(n) { return (n < 10 ? '0' : '') + n; }
    return t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate());
  }
  /* 12/7 준형 님 요청 — 이 기기의 오늘 판수를 한 번만 0으로 되돌립니다(서버 값은 건드리지 않음) */
  var RESET_KEY = 'ym.bobble.plays.reset.20261207';
  function resetPlaysOnce() {
    try {
      if (storeGet(RESET_KEY, '') === '1') { return; }
      storeSet(PLAYS_KEY, '');
      storeSet(RESET_KEY, '1');
    } catch (e) { /* noop */ }
  }
  function localPlays() {
    resetPlaysOnce();
    try {
      var raw = storeGet(PLAYS_KEY, '');
      if (!raw) { return 0; }
      var rec = JSON.parse(raw);
      if (!rec || rec.d !== todayKey()) { return 0; }
      return Math.max(0, Number(rec.n) || 0);
    } catch (e) { return 0; }
  }
  function bumpLocalPlays() {
    var n = Math.min(DAY_PLAYS, localPlays() + 1);
    storeSet(PLAYS_KEY, JSON.stringify({ d: todayKey(), n: n }));
    return n;
  }
  function setLocalBest(v) { if (v > localBest()) { storeSet(BEST_KEY, Math.min(SCORE_CAP, Math.floor(v))); } paintHud(); }

  /* ===================================================================
     4. 상태
     =================================================================== */

  var opts = {};
  var S = null;

  /** 지금 판에서 나올 수 있는 구슬 종류 수 — 내려온 줄 수(쏜 발 수 ÷ 줄 간격)로 정합니다 */
  /** 내려오기 바로 한 발 전인가 */
  function lastShotWarn() {
    var st = rowStats(S ? S.shots : 0);
    return st.every - st.into === 1;
  }
  function colorCount() {
    /* 도전 판은 6종 고정, 기록(목표 턴)을 넘기는 순간 새 구슬 3종 추가 (12/9 혜민 님) */
    if (S && S.battle && S.battle.mode === 'challenge') { return S.battle.recordBroken ? COLORS + 3 : COLORS; }
    var rowsDown = S ? rowStats(S.shots).rows : 0;
    var n = COLORS;
    for (var i = 0; i < COLOR_STEPS.length; i++) {
      if (rowsDown >= COLOR_STEPS[i].rows) { n = COLOR_STEPS[i].colors; }
    }
    return n;
  }
  function randColor() { return Math.floor(Math.random() * colorCount()); }

  function freshState() {
    return {
      running: false, raf: 0, lastTs: 0,
      w: 0, h: 0, k: 1, ox: 0, dh: 540,  // 캔버스 크기 · 디자인 배율 · 좌우 여백 · 디자인 세로
      par: 0,                            // 줄 짝홀 기준(천장이 내릴 때마다 바뀜)
      grid: [],                          // grid[row][col] = 색 번호(0~) 또는 null
      rows: 0,                           // 격자 줄 수 (천장이 내리면 늘어남)
      cur: 0, next: 0,                   // 현재·다음 구슬 색
      flying: null,                      // { x, y, vx, vy, color }
      aim: null,                         // { x, y } 조준점 (design 좌표)
      shots: 0,                          // 쏜 발 수
      chain: 0,                          // 연속 터뜨림 수
      maxChain: 0,                       // 이번 판 최대 콤보
      pendingRow: false,                 // 이번 발이 도착하면 천장이 한 줄 내려옴
      score: 0, startedAt: 0, playMs: 0, hold: null,
      submitted: false, submitState: { pending: false }, res: null,
      serverOff: false, playsToday: null, exhausted: false,
      over: false, overWhy: '',
      battle: null,                        // 배틀 모드 정보(연못배틀보글). null이면 일반 연못보글
      pose: 0,                           // 발사 자세 남은 시간(초)
      flash: [],                         // 터짐·낙하 표시 { x, y, t, kind }
      falls: [],                         // 떨어지는 구슬 { x, y, vy, color, t }
      popups: []                         // 획득 점수·콤보 표시 { x, y, t, text }
    };
  }

  /* ===================================================================
     5. 격자 (벌집)
     =================================================================== */

  function colsInRow(row) { return ((row + S.par) % 2 === 0) ? COLS : COLS - 1; }
  function cellX(row, col) { return S.ox + R + col * 2 * R + ((row + S.par) % 2 === 1 ? R : 0); }
  function cellY(row) { return TOP_Y + R + row * ROW_H; }
  function shooterX() { return S.ox + S.dw / 2; }
  function shooterY() { return S.dh - 56; }
  function deadlineY() { return S.dh - DEADLINE_PAD; }

  function emptyGrid(rows) {
    var g = [];
    for (var r = 0; r < rows; r++) {
      var line = [];
      for (var c = 0; c < colsInRow(r); c++) { line.push(null); }
      g.push(line);
    }
    return g;
  }

  function ensureRows(n) {
    /* 격자 줄이 모자라면 아래에 빈 줄을 더함 (천장이 내려와도 오류 없이 계속) */
    while (S.grid.length < n) {
      var line = [], w = colsInRow(S.grid.length);
      for (var c = 0; c < w; c++) { line.push(null); }
      S.grid.push(line);
    }
    S.rows = S.grid.length;
  }

  function seedBoard() {
    S.par = 0;
    S.grid = emptyGrid(ROWS_START + 12);     // 내려올 자리를 미리 넉넉히
    S.rows = S.grid.length;
    for (var r = 0; r < ROWS_START; r++) {
      for (var c = 0; c < colsInRow(r); c++) {
        S.grid[r][c] = Math.floor(Math.random() * COLORS);
      }
    }
  }

  function growRow() {
    /* 천장이 한 줄 내리기 — 위에 새 줄을 넣고 전체를 아래로. 격자는 필요한 만큼 늘어남 */
    S.par = (S.par + 1) % 2;
    var line = [], w = colsInRow(0);
    for (var c = 0; c < w; c++) { line.push(randColor()); }
    S.grid.unshift(line);
    ensureRows(ROWS_START + 12);
    S.rows = S.grid.length;
    hintOnce('구슬 무리가 한 줄 내려왔어요!');
    return deadlineHit();
  }

  /* 배틀 투입(12/8 준형 님) — 천장 쪽에 개수만큼 채움. 가득 찬 줄은 그 줄 구슬 수(짝수 줄 10 · 홀수 줄 9)만큼,
     남은 개수는 그다음 줄의 무작위 칸에 붙입니다. 새 줄이 위로 쌓이며 판 전체가 아래로 밀립니다 */
  function injectBeads(count) {
    /* 새 줄을 위에 얹으며 판 전체가 아래로 밀림. 맨 위(천장) 줄부터 가득 채우고, 남은 개수는 마지막 줄의
       무작위 칸에 둡니다. 새 줄의 짝홀은 얹는 줄 수로 정해지므로 들어갈 수 있는 가장 적은 줄 수를 고릅니다.
       (드물게 개수가 꼭 맞아떨어져 빈 줄이 생기면 한 개를 아래 줄로 옮겨 빈 줄은 넣지 않습니다 — 설계에 없는 모서리 경우, 비서실 선택) */
    var n = 0, newPar = 0, widths = [], cap = 0;
    for (;;) {
      n++;
      newPar = (S.par + n) % 2;
      widths = [];
      cap = 0;
      for (var i = 0; i < n; i++) {
        var w = ((i + newPar) % 2 === 0) ? COLS : COLS - 1;
        widths.push(w);
        cap += w;
      }
      if (cap >= count) { break; }
    }
    var fills = [], left = count;
    for (var j = 0; j < n; j++) { var k = Math.min(widths[j], left); fills.push(k); left -= k; }
    if (n >= 2 && fills[n - 1] === 0) { fills[n - 1] = 1; fills[n - 2] -= 1; }
    var newRows = [];
    for (var r = 0; r < n; r++) {
      var line = [];
      for (var c = 0; c < widths[r]; c++) { line.push(null); }
      if (fills[r] >= widths[r]) {
        for (var c2 = 0; c2 < widths[r]; c2++) { line[c2] = randColor(); }
      } else {
        var picks = [];
        for (var c3 = 0; c3 < widths[r]; c3++) { picks.push(c3); }
        for (var m = 0; m < fills[r]; m++) {
          var idx = Math.floor(Math.random() * picks.length);
          line[picks.splice(idx, 1)[0]] = randColor();
        }
      }
      newRows.push(line);
    }
    S.grid = newRows.concat(S.grid);
    S.par = (S.par + n) % 2;
    S.rows = S.grid.length;
  }

  function deadlineHit() {
    for (var r = 0; r < S.rows; r++) {
      for (var c = 0; c < colsInRow(r); c++) {
        var v = S.grid[r][c];
        if (v !== null && v !== undefined && cellY(r) + R >= deadlineY()) { return true; }
      }
    }
    return false;
  }

  function neighbors(row, col) {
    var odd = ((row + S.par) % 2 === 1);
    var d = odd ? [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, 1]]
                : [[0, -1], [0, 1], [-1, -1], [-1, 0], [1, -1], [1, 0]];
    var out = [];
    for (var i = 0; i < d.length; i++) {
      var r = row + d[i][0], c = col + d[i][1];
      if (r >= 0 && r < S.grid.length && c >= 0 && c < colsInRow(r)) { out.push([r, c]); }
    }
    return out;
  }

  function findCluster(row, col, sameColorOnly) {
    var target = S.grid[row][col];
    var seen = {}, stack = [[row, col]], out = [];
    while (stack.length) {
      var p = stack.pop(), r = p[0], c = p[1], key = r + ':' + c;
      if (seen[key]) { continue; }
      seen[key] = true;
      var v = S.grid[r] && S.grid[r][c];
      if (v === null || v === undefined) { continue; }
      if (sameColorOnly && v !== target) { continue; }
      out.push([r, c]);
      var nb = neighbors(r, c);
      for (var i = 0; i < nb.length; i++) { stack.push(nb[i]); }
    }
    return out;
  }

  function findFloating() {
    /* 천장(0번 줄)과 이어지지 않은 구슬을 모두 찾기 */
    var anchored = {}, stack = [];
    for (var c = 0; c < colsInRow(0); c++) {
      if (S.grid[0][c] !== null && S.grid[0][c] !== undefined) { stack.push([0, c]); }
    }
    while (stack.length) {
      var p = stack.pop(), r = p[0], c = p[1], key = r + ':' + c;
      if (anchored[key]) { continue; }
      var v = S.grid[r] && S.grid[r][c];
      if (v === null || v === undefined) { continue; }
      anchored[key] = true;
      var nb = neighbors(r, c);
      for (var i = 0; i < nb.length; i++) { stack.push(nb[i]); }
    }
    var out = [];
    for (var rr = 0; rr < S.rows; rr++) {
      for (var cc = 0; cc < colsInRow(rr); cc++) {
        var vv = S.grid[rr][cc];
        if (vv !== null && vv !== undefined && !anchored[rr + ':' + cc]) { out.push([rr, cc]); }
      }
    }
    return out;
  }

  function boardEmpty() {
    for (var r = 0; r < S.rows; r++) {
      for (var c = 0; c < colsInRow(r); c++) {
        if (S.grid[r][c] !== null && S.grid[r][c] !== undefined) { return false; }
      }
    }
    return true;
  }

  function nearestEmptyCell(x, y) {
    var best = null, bestD = 1e9;
    for (var r = 0; r < S.rows; r++) {
      for (var c = 0; c < colsInRow(r); c++) {
        if (S.grid[r][c] !== null && S.grid[r][c] !== undefined) { continue; }
        var dx = cellX(r, c) - x, dy = cellY(r) - y, d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = [r, c]; }
      }
    }
    return best;
  }

  /* ===================================================================
     6. 놀이 진행
     =================================================================== */

  function startRun(resume) {
    if (S && S.exhausted) { showExhausted(); return; }
    var keepPlays = localPlays(), keepOff = false;
    if (keepPlays >= DAY_PLAYS) {
      if (S) { S.exhausted = true; S.playsToday = DAY_PLAYS; paintPlays(); }
      showExhausted();
      return;
    }
    var w = S ? S.w : 0, h = S ? S.h : 0, k = S ? S.k : 1, ox = S ? S.ox : 0, dw = S ? S.dw : 0, dh = S ? S.dh : 540;
    S = freshState();
    S.playsToday = keepPlays; S.serverOff = keepOff;
    S.w = w; S.h = h; S.k = k; S.ox = ox; S.dw = dw; S.dh = dh;   /* 다시하기 때 디자인 세로(dh)가 540으로 되돌아가 그림이 판 아래 85%에서 끊기던 문제(12/7 폰) */
    /* 연못배틀보글 — opts.battle = { mode:'solo'|'challenge', runId, targetTurns, targetInjections:[{turn,count}] } */
    if (opts.battle && (opts.battle.mode === 'solo' || opts.battle.mode === 'challenge')) {
      S.battle = {
        mode: opts.battle.mode,
        runId: opts.battle.runId || null,
        targetTurns: (typeof opts.battle.targetTurns === 'number') ? opts.battle.targetTurns : null,
        targetShots: Array.isArray(opts.battle.targetInjections) ? opts.battle.targetInjections.slice() : [],
        saved: 0, log: [], dropLog: [], ownShots: [], dropped: 0
      };
    }
    hide(el.over); hide(el.sheet);
    if (el.restartBtn) { el.restartBtn.disabled = false; }
    var sv = resume ? (opts.battle ? readBattleSave() : readSave()) : null;
    if (sv && !opts.battle && sv.battle) {
      /* 싱글로 열었는데 배틀 판 저장본이면 이어하지 않음 — 배틀 슬롯으로 옮겨 두고 새 싱글 판 (12/9 준형 님) */
      storeSet(BATTLE_SAVE_KEY, sv);
      sv = null;
    }
    if (sv) {
      /* 저장된 판 이어하기 — 판·점수·콤보·남은 발수 그대로 */
      S.grid = sv.grid; S.rows = sv.rows; S.par = sv.par || 0;
      S.score = Math.max(0, sv.score || 0); S.chain = Math.max(0, sv.chain || 0); S.maxChain = Math.max(0, sv.maxChain || 0); S.pendingRow = !!sv.pendingRow;
      S.playMs = Math.max(0, Number(sv.playMs) || 0);
      S.shots = Math.max(0, sv.shots || 0); S.cur = sv.cur; S.next = sv.next;
      if (sv.battle && (sv.battle.mode === 'solo' || sv.battle.mode === 'challenge')) {
        S.battle = sv.battle;
        if (!Array.isArray(S.battle.log)) { S.battle.log = []; }
        if (!Array.isArray(S.battle.dropLog)) { S.battle.dropLog = []; }
        if (!Array.isArray(S.battle.ownShots)) { S.battle.ownShots = []; }
        if (!Array.isArray(S.battle.targetShots)) { S.battle.targetShots = []; }
        S.battle.saved = Math.max(0, Number(S.battle.saved) || 0);
        S.battle.banked = Math.max(0, Number(S.battle.banked) || 0);
        S.battle.dropped = Math.max(0, Number(S.battle.dropped) || 0);
      }
      hint('하던 판을 이어서 놀아요');
    } else {
      seedBoard();
      S.cur = Math.floor(Math.random() * COLORS);
      S.next = Math.floor(Math.random() * COLORS);
    }
    if (el.restartBtn) { el.restartBtn.style.display = (S.battle ? 'none' : ''); }   // 배틀은 다시하기 없음 (12/8 준형 님)
    paintBattleChrome();
    S.running = true;
    S.startedAt = Date.now();
    if (!sv) { hint('누른 곳을 향해 구슬을 쏴요 · 같은 얼굴 세 개 이상 붙이면 터져요'); }
    S.lastTs = 0;
    S.raf = requestAnimationFrame(tick);
    paintHud();
    draw();
  }

  function shoot() {
    if (!S.running || S.flying || S.hold || S.over || !S.aim) { return; }
    var sx = shooterX(), sy = shooterY();
    var dx = S.aim.x - sx, dy = S.aim.y - sy;
    var ang = Math.atan2(dy, dx);
    /* 위쪽으로만, 너무 옆으로는 못 쏘게 */
    var minA = -Math.PI + MIN_ANGLE, maxA = -MIN_ANGLE;
    if (ang > -MIN_ANGLE && ang <= 0) { ang = -MIN_ANGLE; }
    if (ang < minA) { ang = minA; }
    if (ang > maxA) { ang = maxA; }
    if (ang > 0) { return; }                 // 아래로는 못 쏨
    S.flying = { x: sx, y: sy, vx: Math.cos(ang) * SHOT_V, vy: Math.sin(ang) * SHOT_V, color: S.cur };
    S.cur = S.next;
    S.next = randColor();
    S.pose = SHOOT_POSE_S;
    S.shots += 1;
    /* 도전 판, 기록(목표 턴)을 넘는 발을 쏘는 순간 새 구슬 3종 등장 (12/9 혜민 님) */
    if (S.battle && S.battle.mode === 'challenge' && !S.battle.recordBroken &&
        typeof S.battle.targetTurns === 'number' && S.shots > S.battle.targetTurns) {
      S.battle.recordBroken = true;
      S.popups.push({ x: S.ox + FIELD_W / 2, y: cellY(0) + (deadlineY() - cellY(0)) / 2, t: 2.6, big: true, text: '기록 돌파! 새 구슬 3종 등장!' });
      hintOnce('기록 돌파! 새 구슬 3종이 섞여요!');
    }
    /* 천장은 쏜 구슬이 날아가는 동안엔 내려오지 않고, 도착해 붙고 터지는 처리가 끝난 뒤에 내려옵니다(12/7 준형 님) */
    if (rowStats(S.shots).into === 0) { S.pendingRow = true; }
  }

  function stepFlying(dt) {
    var f = S.flying;
    if (!f) { return; }
    var step = dt;
    while (step > 0 && S.flying) {
      var ds = Math.min(step, 0.004);        // 충돌 정확도를 위해 잘게
      step -= ds;
      f.x += f.vx * ds;
      f.y += f.vy * ds;
      var left = S.ox + R, right = S.ox + FIELD_W - R;
      if (f.x < left) { f.x = left; f.vx = -f.vx; }
      if (f.x > right) { f.x = right; f.vx = -f.vx; }
      /* 천장 도달 */
      if (f.y <= TOP_Y + R) { attach(f.x, TOP_Y + R); return; }
      /* 구슬과 충돌 */
      for (var r = 0; r < S.rows; r++) {
        for (var c = 0; c < colsInRow(r); c++) {
          var v = S.grid[r][c];
          if (v === null || v === undefined) { continue; }
          var dx = cellX(r, c) - f.x, dy = cellY(r) - f.y;
          if (dx * dx + dy * dy < (2 * R - 2) * (2 * R - 2)) { attach(f.x, f.y); return; }
        }
      }
    }
  }

  function attach(x, y) {
    var f = S.flying;
    S.flying = null;
    var cell = nearestEmptyCell(x, y);
    if (!cell) { if (S.battle) { S.battle.log.push(0);   // 마지막 발도 로그에 남김
        /* v500 — 낙하 로그도 같이 남긴다. 서버는 두 로그 길이가 턴 수와 같아야 기록을 받는다.
           v314에서 낙하 로그를 보내기 시작할 때 이 경로만 빠져 있어, 판이 '가득 참'으로 끝나면
           기록이 거부되고 판이 진행 중으로 남았다. */
        if (!Array.isArray(S.battle.dropLog)) { S.battle.dropLog = []; }
        S.battle.dropLog.push(0); }
      gameOver('가득 참'); return; }
    var r = cell[0], c = cell[1];
    S.grid[r][c] = f.color;

    /* 같은 얼굴 세 개 이상 → 터뜨림 */
    var cluster = findCluster(r, c, true);
    if (cluster.length >= 3) {
      /* 붙은 구슬과 함께 터질 무리가 깜박이며 잠깐 보인 뒤 터집니다(12/7 준형 님) */
      S.hold = { r: r, c: c, cells: cluster, t: POP_HOLD_S, total: POP_HOLD_S };
      return;
    }
    settle(r, c, cluster);
  }

  /** 붙은 뒤 처리 — 터뜨림·낙하·점수·천장 내리기·데드라인 */
  function settle(r, c, cluster) {
    var popped = 0, dropped = 0;
    if (cluster.length >= 3) {
      S.chain += 1;
      if (S.chain > (S.maxChain || 0)) {
        S.maxChain = S.chain;
        if (S.chain > localBestCombo()) { storeSet(BEST_COMBO_KEY, S.chain); }
        paintCombo();
      }
      popped = cluster.length;
      for (var i = 0; i < cluster.length; i++) {
        var pr = cluster[i][0], pc = cluster[i][1];
        S.flash.push({ x: cellX(pr, pc), y: cellY(pr), t: 0.35, kind: 'pop' });
        S.grid[pr][pc] = null;
      }
      var mult = Math.min(S.chain, COMBO_MAX);       // 연속 터뜨림 배수: 1번째 x1 · 2번째 x2 · 3번째 이후 x3
      addScore(popped * POP_SCORE * mult);
      /* 매달린 구슬 떨어뜨리기 */
      var floating = findFloating();
      dropped = floating.length;
      for (var j = 0; j < floating.length; j++) {
        var fr = floating[j][0], fc = floating[j][1];
        S.flash.push({ x: cellX(fr, fc), y: cellY(fr), t: 0.5, kind: 'drop' });
        S.falls.push({ x: cellX(fr, fc), y: cellY(fr), vy: -40 - Math.random() * 30, color: S.grid[fr][fc], t: FALL_S });
        S.grid[fr][fc] = null;
      }
      if (dropped > 0) { addScore(dropped * DROP_SCORE * mult); }
      var gained = (popped * POP_SCORE + dropped * DROP_SCORE) * mult;
      var px = Math.max(S.ox + 34, Math.min(S.ox + FIELD_W - 34, cellX(r, c)));
      S.popups.push({ x: px, y: cellY(r) - 12, t: 0.9,
                      text: '+' + gained + '점' + (mult >= 2 ? ' · 콤보 x' + mult : '') });
      if (boardEmpty()) {
        addScore(CLEAR_BONUS);
        hintOnce('전부 터뜨렸어요! 보너스 ' + CLEAR_BONUS + '점 · 새 판이 나와요');
        seedBoard();
      }
    } else {
      S.chain = 0;
    }

    /* 연못배틀보글(12/8 준형 님) — 발별 로그 · 저장(터진-3 + 낙하1) · 누적 9 이상 시 공격 기록(내 판 투입 없음) · 도전 판의 상대 투입.
       순서: 터짐 처리 → 투입 → 천장 내리기 → 데드라인 */
    if (S.battle) {
      S.battle.log.push(popped);
      S.battle.dropLog.push(dropped);
      S.battle.dropped = (S.battle.dropped || 0) + dropped;
      /* 저장 규칙 (12/9 준형 님 최종): 터진 4개 이상이면 (터진-3) 저장 + 떨어진 구슬은 조건 없이 1개당 1 저장 */
      var saveGain = (popped >= BATTLE_SAVE_MIN ? popped - (BATTLE_SAVE_MIN - 1) : 0) + dropped;
      if (saveGain > 0) {
        S.battle.saved += saveGain;
        paintCombo();
      }
      var atkThisTurn = false;
      if (S.battle.mode === 'challenge') {
        for (var ti = 0; ti < S.battle.targetShots.length; ti++) {
          var tg = S.battle.targetShots[ti];
          if (tg && tg.turn === S.shots) {
            atkThisTurn = true;
            /* 상쇄 방어 (12/9 준형 님 최종 확정) — 저장 9개 이상일 때만 상쇄 가능. 공격 턴에는 발사하지 않고
               뺄셈으로만 막습니다. 저장이 공격보다 적으면 저장만큼만 막고 나머지 투입(저장 0),
               저장이 더 많으면 공격 개수만큼만 차감하고 남은 저장은 그대로 이월. */
            /* 12/9 22:08 준형 님 — 방어에 쓰는 양 = 저장 + 이미 기록된 한 줄(기록분). 저장부터 쓰고 모자라면 기록분을 씀.
               기록 자체(ownShots)는 방어해도 그대로 남음. */
            var pool = S.battle.saved + (S.battle.banked || 0);
            var blocked = (pool >= BATTLE_INJECT_AT) ? Math.min(pool, tg.count) : 0;
            var left = tg.count - blocked;
            var useSaved = Math.min(S.battle.saved, blocked);
            S.battle.saved -= useSaved;
            S.battle.banked = (S.battle.banked || 0) - (blocked - useSaved);
            if (left > 0) { injectBeads(left); }
            S.battle.targetShots[ti] = null;   // 한 번만
            /* 12/9 준형 님 — 큰 줄 "수비측 공격! N개"가 먼저 뜨고, 상쇄가 있으면 잠시 뒤 아래 줄
               "공격측 방어 +M 상쇄"가 맞받아치듯 올라오는 2줄 연출. 모르고 당하지 않게 크게·한가운데·깜빡이며 오래 */
            var atkSub = [];
            if (blocked > 0) { atkSub.push('공격측 방어 +' + blocked + ' 상쇄'); }
            S.popups.push({ x: S.ox + FIELD_W / 2, y: cellY(0) + (deadlineY() - cellY(0)) / 2, t: 2.4, big: true, text: '수비측 공격! ' + tg.count + '개', sub: atkSub, subDelay: 0.55 });
            hintOnce(left > 0 ? '수비측 공격! 구슬이 쏟아져요!' : '저장 구슬이 수비측 공격을 막았어요!');
          }
        }
        /* 12/9 준형 님 — 공격이 오기 바로 전 턴에 미리 알려 줍니다 */
        for (var wi = 0; wi < S.battle.targetShots.length; wi++) {
          var wt = S.battle.targetShots[wi];
          if (wt && wt.turn === S.shots + 1) {
            S.popups.push({ x: S.ox + FIELD_W / 2, y: cellY(0) + 44, t: 1.6, text: '다음 턴 수비측 공격! ' + wt.count + '개' });
          }
        }
      }
      /* 12/10 준형 님(22:33, 오즈 전달) — 개수 기준: 공격이 없는 턴에 저장이 9개 이상이면 모인 개수 전부를 기록으로 쌓는다
         (예: 저장 14 → 14 기록 + 저장 0, 저장 18 → 18 기록 + 저장 0). 12/9 22:04의 '9개마다 한 줄' 규칙은 폐기.
         공격(상쇄) 턴에는 쌓지 않고 다음 턴으로 넘김. 내 저장 투입은 내 판에 떨어지지 않고 기록으로만 남김 — 나중에 내 기록에 도전하는 사람이 맞음 */
      if (!atkThisTurn && S.battle.saved >= BATTLE_INJECT_AT) {
        var ownCount = S.battle.saved;
        S.battle.saved = 0;
        S.battle.ownShots.push({ turn: S.shots, count: ownCount });
        S.battle.banked = (S.battle.banked || 0) + ownCount;   // 기록으로 쌓인 만큼은 다음 수비측 공격 방어에도 쓰임
        S.popups.push({ x: S.ox + FIELD_W / 2, y: cellY(0) + 70, t: 1.2,
                        text: '모은 볼 ' + ownCount + '개가 기록에 담겼어요!' });
      }
      paintCombo();   // 기록·상쇄 뒤 저장/기록분 표시 갱신
    }

    /* 이번 발이 천장 내리는 차례였다면 지금(도착·터짐 처리 뒤) 내립니다 */
    if (S.pendingRow) {
      S.pendingRow = false;
      if (growRow()) { gameOver('가득 참'); return; }
    }

    /* 데드라인 검사 */
    if (deadlineHit()) { gameOver('데드라인'); return; }
    paintHud();
    saveGame();
  }

  function addScore(n) {
    S.score = Math.min(SCORE_CAP, S.score + n);
    if (el.score) { el.score.textContent = fmt(S.score); }
  }

  function gameOver(why) {
    if (S.over) { return; }
    clearSave();
    S.over = true;
    S.overWhy = why;
    S.running = false;
    cancelAnimationFrame(S.raf);
    showOver();
  }

  /* ===================================================================
     7. 그리기
     =================================================================== */

  var sprites = { bubbles: [], duck: null, duckJump: null, duckAssist: null, bg: null };

  function loadSprites() {
    BUBBLE_FILES.forEach(function (path, i) {
      if (sprites.bubbles[i]) { return; }
      var img = new Image();
      img.decoding = 'async';
      img.onload = function () { draw(); };
      img.src = path;
      sprites.bubbles[i] = img;
    });
    if (!sprites.duck) {
      var d = new Image();
      d.decoding = 'async';
      d.onload = function () { draw(); };
      d.src = DUCK_FILE;
      sprites.duck = d;
    }
    if (!sprites.duckJump) {
      var dj = new Image();
      dj.decoding = 'async';
      dj.src = DUCK_JUMP_FILE;
      sprites.duckJump = dj;
    }
    if (!sprites.duckAssist) {
      var da = new Image();
      da.decoding = 'async';
      da.onload = function () { draw(); };
      da.src = DUCK_ASSIST_FILE;
      sprites.duckAssist = da;
    }
    if (!sprites.bg) {
      var b = new Image();
      b.decoding = 'async';
      b.onload = function () { draw(); };
      b.src = BG_FILE;
      sprites.bg = b;
    }
  }

  function resize() {
    if (!el.canvas || !el.stage || !S) { return; }
    var rect = el.stage.getBoundingClientRect();
    var w = Math.max(280, Math.floor(rect.width));
    /* 판 높이는 CSS 비율에 맡기지 않고 가로에서 직접 정해 판과 캔버스에 똑같이 적용 — 12/7 폰에서 판은 길고 그림은 정사각으로 남아 아래에 띠가 생기던 문제 방지 */
    var h = Math.max(360, Math.round(w * STAGE_RATIO));
    el.stage.style.height = h + 'px';
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    el.canvas.width = Math.floor(w * dpr);
    el.canvas.height = Math.floor(h * dpr);
    el.canvas.style.width = w + 'px';
    el.canvas.style.height = h + 'px';
    S.w = w; S.h = h;
    S.k = w / DESIGN_H;                       // 가로 기준 배율 — 판을 세로로 늘려도 구슬 크기는 그대로
    S.dw = DESIGN_H;                          // 디자인 가로 폭 (늘 540)
    S.dh = h / S.k;                           // 디자인 세로 폭 — 화면 비율만큼 (정사각 540 · 두 줄 확장 625)
    S.ox = Math.max(0, (S.dw - FIELD_W) / 2);
    ctx.setTransform(dpr * S.k, 0, 0, dpr * S.k, 0, 0);
    draw();
  }

  function drawBubble(color, x, y, rr) {
    var img = sprites.bubbles[color];
    if (img && img.naturalWidth) {
      ctx.drawImage(img, x - rr, y - rr, rr * 2, rr * 2);   /* 테두리 없이 얼굴 그림만 (신수팡·신수모아와 같은 표현) */
    } else {
      ctx.fillStyle = FALLBACK_COLORS[color % FALLBACK_COLORS.length];
      ctx.beginPath();
      ctx.arc(x, y, rr - 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function draw() {
    if (!ctx || !S) { return; }
    /* 캔버스 전체를 지우고 바탕색부터 — 그리는 영역 밖에 지난 그림이 남아 띠처럼 보이는 문제 방지 */
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, el.canvas.width, el.canvas.height);
    ctx.fillStyle = '#dcebef';
    ctx.fillRect(0, 0, el.canvas.width, el.canvas.height);
    ctx.restore();
    /* 배경 */
    var bg = sprites.bg;
    if (bg && bg.naturalWidth) {
      var bh = S.dw * (bg.naturalHeight / bg.naturalWidth);
      ctx.globalAlpha = 0.9;
      ctx.drawImage(bg, 0, Math.min(0, S.dh - bh), S.dw, Math.max(bh, S.dh));   // 세로가 긴 그림은 아래(연못 쪽)를 맞춤
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = '#dff2f5';
      ctx.fillRect(0, 0, S.dw, S.dh);
    }

    /* 데드라인 */
    ctx.strokeStyle = 'rgba(214,86,86,.7)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(S.ox, deadlineY());
    ctx.lineTo(S.ox + FIELD_W, deadlineY());
    ctx.stroke();
    ctx.setLineDash([]);

    /* 벽 표시 — 구슬이 튕기는 양옆 경계에 옅은 세로 줄 */
    ctx.strokeStyle = 'rgba(126,200,242,.55)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(S.ox + 1.5, TOP_Y + 2);
    ctx.lineTo(S.ox + 1.5, S.dh - 4);
    ctx.moveTo(S.ox + FIELD_W - 1.5, TOP_Y + 2);
    ctx.lineTo(S.ox + FIELD_W - 1.5, S.dh - 4);
    ctx.stroke();


    /* 격자 구슬 */
    for (var r = 0; r < S.rows; r++) {
      for (var c = 0; c < colsInRow(r); c++) {
        var v = S.grid[r][c];
        if (v === null || v === undefined) { continue; }
        drawBubble(v, cellX(r, c), cellY(r), R);
      }
    }

    /* 떨어지는 구슬 — 매달릴 곳을 잃고 아래로 떨어지며 사라짐 */
    for (var fj = 0; fj < S.falls.length; fj++) {
      var fq = S.falls[fj];
      ctx.globalAlpha = Math.max(0, Math.min(1, fq.t / 0.3));
      drawBubble(fq.color, fq.x, fq.y, R);
    }
    ctx.globalAlpha = 1;

    /* 터질 무리 깜박임 — 붙은 뒤 터지기 전 */
    if (S.hold) {
      var ph = 1 - S.hold.t / S.hold.total;
      ctx.strokeStyle = '#ffd54a';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.45 + 0.45 * Math.abs(Math.sin(ph * Math.PI * 3));
      for (var hi = 0; hi < S.hold.cells.length; hi++) {
        ctx.beginPath();
        ctx.arc(cellX(S.hold.cells[hi][0], S.hold.cells[hi][1]), cellY(S.hold.cells[hi][0]), R + 1, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    /* 터짐·낙하 표시 */
    for (var i = S.flash.length - 1; i >= 0; i--) {
      var f = S.flash[i];
      ctx.globalAlpha = Math.max(0, f.t * 2);
      ctx.strokeStyle = f.kind === 'pop' ? '#ffd54a' : '#7ec8f2';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(f.x, f.y, R + (0.5 - f.t) * 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    /* 획득 점수·콤보 — 터진 자리에서 떠올랐다 사라짐 */
    for (var p = 0; p < S.popups.length; p++) {
      var pp = S.popups[p];
      if (pp.big) {
        /* 수비측 공격 경고 (12/9 준형 님) — 30px 굵게, 어두운 띠 배경, 첫 0.9초 흰색 깜빡임, 2.4초 표시 */
        var elB = 2.4 - pp.t;
        var pop = Math.min(1, Math.max(0, elB / 0.22));
        var fsB = Math.round(30 * (0.55 + 0.45 * pop));
        var alB = Math.max(0, Math.min(1, pp.t / 0.5));
        var flash = elB < 0.9 && (Math.floor(elB * 7) % 2 === 0);
        var subLines = (pp.sub && pp.sub.length) ? pp.sub : null;
        var fsS = subLines ? Math.max(13, Math.round(fsB * 0.62)) : 0;
        ctx.textAlign = 'center';
        ctx.font = 'bold ' + fsB + 'px sans-serif';
        var twB = ctx.measureText(pp.text).width;
        var sW = [], iS;
        if (subLines) {
          ctx.font = 'bold ' + fsS + 'px sans-serif';
          for (iS = 0; iS < subLines.length; iS++) { sW[iS] = ctx.measureText(subLines[iS]).width; if (sW[iS] > twB) { twB = sW[iS]; } }
        }
        /* 긴 문구가 필드 폭을 넘지 않게 축소 (12/9) */
        if (twB > FIELD_W - 16) {
          var scB = (FIELD_W - 16) / twB;
          fsB = Math.max(14, Math.floor(fsB * scB));
          fsS = subLines ? Math.max(11, Math.floor(fsS * scB)) : 0;
          ctx.font = 'bold ' + fsB + 'px sans-serif';
          twB = ctx.measureText(pp.text).width;
          if (subLines) {
            ctx.font = 'bold ' + fsS + 'px sans-serif';
            for (iS = 0; iS < subLines.length; iS++) { sW[iS] = ctx.measureText(subLines[iS]).width; if (sW[iS] > twB) { twB = sW[iS]; } }
          }
        }
        var bandH = fsB + 20 + (subLines ? subLines.length * (fsS + 8) : 0);
        ctx.globalAlpha = alB * 0.55;
        ctx.fillStyle = '#101c28';
        ctx.beginPath();
        if (ctx.roundRect) { ctx.roundRect(pp.x - twB / 2 - 14, pp.y - fsB - 10, twB + 28, bandH, 10); } else { ctx.rect(pp.x - twB / 2 - 14, pp.y - fsB - 10, twB + 28, bandH); }
        ctx.fill();
        ctx.globalAlpha = alB;
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(20,32,44,.92)';
        ctx.font = 'bold ' + fsB + 'px sans-serif';
        ctx.strokeText(pp.text, pp.x, pp.y);
        ctx.fillStyle = flash ? '#ffffff' : '#ff5252';
        ctx.fillText(pp.text, pp.x, pp.y);
        if (subLines) {
          var dS = pp.subDelay || 0;
          ctx.lineWidth = 4;
          for (iS = 0; iS < subLines.length; iS++) {
            var eS = elB - dS - iS * 0.25;
            if (eS < 0) { continue; }   /* 아래 줄은 지연 후 맞받아치듯 등장 */
            var sc2 = Math.min(1, eS / 0.16);
            var fsS2 = Math.max(11, Math.round(fsS * (0.6 + 0.4 * sc2)));
            var syB = pp.y + (fsS + 8) * iS + fsS + 12 + (1 - sc2) * 12;
            var flash2 = eS < 0.45 && (Math.floor(eS * 7) % 2 === 0);
            ctx.font = 'bold ' + fsS2 + 'px sans-serif';
            ctx.globalAlpha = alB * sc2;
            ctx.strokeText(subLines[iS], pp.x, syB);
            ctx.fillStyle = flash2 ? '#ffffff' : '#8fd3ff';
            ctx.fillText(subLines[iS], pp.x, syB);
          }
        }
        ctx.globalAlpha = 1;
        continue;
      }
      var rise = (0.9 - pp.t) * 46;
      ctx.globalAlpha = Math.max(0, Math.min(1, pp.t / 0.5));
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(20,32,44,.85)';
      ctx.strokeText(pp.text, pp.x, pp.y - rise);
      ctx.fillStyle = '#ffd54a';
      ctx.fillText(pp.text, pp.x, pp.y - rise);
      ctx.globalAlpha = 1;
    }

    /* 조준선 (벽 반사 한 번) */
    if (S.aim && !S.flying && S.running && !S.over) {
      var sx = shooterX(), sy = shooterY();
      var dx = S.aim.x - sx, dy = S.aim.y - sy;
      var ang = Math.atan2(dy, dx);
      if (ang > -MIN_ANGLE && ang <= 0) { ang = -MIN_ANGLE; }
      if (ang < -Math.PI + MIN_ANGLE) { ang = -Math.PI + MIN_ANGLE; }
      if (ang > 0) { ang = -Math.PI / 2; }
      var vx = Math.cos(ang), vy = Math.sin(ang);
      var x = sx, y = sy;
      ctx.fillStyle = 'rgba(40,80,96,.5)';
      var left = S.ox + R, right = S.ox + FIELD_W - R;
      for (var s = 0; s < 26; s++) {
        x += vx * 14; y += vy * 14;
        if (x < left) { x = left + (left - x); vx = -vx; }
        if (x > right) { x = right - (x - right); vx = -vx; }
        if (y < TOP_Y) { break; }
        if (s % 2 === 0) {
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    /* 발사대 오리(준비·던지는 자세) + 손에 현재 구슬, 옆에서 다음 경단을 건네는 오리 */
    var sx2 = shooterX(), sy2 = shooterY();
    /* 다음 경단 건네는 오리 — 오른쪽에, 그림 속 경단 자리에 다음 구슬 */
    var assist = sprites.duckAssist;
    if (assist && assist.naturalWidth) {
      /* 건네는 자세 그림 한 장에는 왼쪽에 큰 오리(던지는 오리와 겹침)가 함께 있어서,
         오른쪽의 작은 오리 두 마리 부분만 잘라서 그립니다(파일은 그대로, 그리기 때만 자름). */
      var W = assist.naturalWidth, H = assist.naturalHeight;
      var csx = W * (294 / 512), csy = H * (25 / 341), csw = W - csx, csh = H * (225 / 341);
      var aw = 104, ah = aw * (csh / csw);
      var ax = sx2 + 60, ay = sy2 + 20 - ah;
      ctx.drawImage(assist, csx, csy, csw, csh, ax, ay, aw, ah);
      /* 앞 오리가 든 경단 자리(자른 그림 가로 0.128 · 세로 0.467)에 다음 구슬 */
      drawBubble(S.next, ax + aw * 0.128, ay + ah * 0.467, R * 0.6);
    } else {
      drawBubble(S.next, sx2 + 54, sy2 - 16, R * 0.85);
    }
    if (S.flying) { drawBubble(S.flying.color, S.flying.x, S.flying.y, R); }
    var duck = sprites.duck;
    if (S.pose > 0 && sprites.duckJump && sprites.duckJump.naturalWidth) { duck = sprites.duckJump; }
    var dw2 = 112, dh2 = 112;
    if (duck && duck.naturalWidth) {
      dh2 = dw2 * (duck.naturalHeight / duck.naturalWidth);
      ctx.drawImage(duck, sx2 - dw2 / 2, sy2 - dh2 + 20, dw2, dh2);
    } else {
      ctx.fillStyle = '#f7d154';
      ctx.beginPath();
      ctx.ellipse(sx2, sy2 + 16, 26, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    /* 현재 구슬 — 준비 자세 그림의 경단 자리(왼쪽 손)에 맞춤. 던지는 순간(0.2초)에는 손이 비어 있다 */
    if (!S.flying && !S.over && S.pose <= 0) {
      drawBubble(S.cur, sx2 - dw2 / 2 + dw2 * 0.230, sy2 - dh2 + 20 + dh2 * 0.440, R * 0.8);
    }
    ctx.fillStyle = 'rgba(40,80,96,.75)';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('다음', sx2 + 60 + 52, sy2 + 36);

    /* 천장이 내려오기 바로 한 발 전에만 알려 줍니다(12/7 준형 님) */
    if (lastShotWarn()) {
      ctx.textAlign = 'right';
      ctx.font = '12px sans-serif';
      ctx.fillStyle = 'rgba(40,80,96,.75)';
      ctx.fillText('내려오기까지 1발', S.ox + S.dw - 8, S.dh - 10);
    }
  }

  /* 천장이 내려오기 한 발 전 — 판을 살짝 흔들어 알립니다(3초마다 0.45초, 좌우 3px 이내). 조작에는 영향 없음 */
  function shakeWarn(ts) {
    if (!el.canvas) { return; }
    var warn = !S.over && !S.exhausted && lastShotWarn();
    var dx = 0;
    if (warn) {
      var ph = (ts / 1000) % 3;
      if (ph < 0.45) { dx = 3 * (1 - ph / 0.45) * Math.sin(ph * 70); }
    }
    el.canvas.style.transform = dx ? 'translateX(' + dx.toFixed(2) + 'px)' : '';
  }

  function tick(ts) {
    if (!S.running) { return; }
    if (!S.lastTs) { S.lastTs = ts; }
    var dt = Math.min(0.05, (ts - S.lastTs) / 1000);
    S.lastTs = ts;
    S.playMs += dt * 1000;   /* 실제로 논 시간 — 이어하기·닫았다 열기로 끊겨도 합산 (서버 시간 대비 점수 검사용) */
    stepFlying(dt);
    if (S.hold) {
      S.hold.t -= dt;
      if (S.hold.t <= 0) { var hd = S.hold; S.hold = null; settle(hd.r, hd.c, hd.cells); }
    }
    if (S.pose > 0) { S.pose = Math.max(0, S.pose - dt); }
    for (var i = S.flash.length - 1; i >= 0; i--) {
      S.flash[i].t -= dt;
      if (S.flash[i].t <= 0) { S.flash.splice(i, 1); }
    }
    for (var fi = S.falls.length - 1; fi >= 0; fi--) {
      var fb = S.falls[fi];
      fb.vy += FALL_G * dt;
      fb.y += fb.vy * dt;
      fb.t -= dt;
      if (fb.t <= 0) { S.falls.splice(fi, 1); }
    }
    for (var p2 = S.popups.length - 1; p2 >= 0; p2--) {
      S.popups[p2].t -= dt;
      if (S.popups[p2].t <= 0) { S.popups.splice(p2, 1); }
    }
    shakeWarn(ts);
    draw();
    if (S.running) { S.raf = requestAnimationFrame(tick); }
  }

  /* ===================================================================
     8. HUD · 안내
     =================================================================== */

  function paintHud() {
    if (el.score) { el.score.textContent = fmt(S ? S.score : 0); }
    if (el.best) { el.best.textContent = fmt(localBest()); }
    paintPlays();
    paintCombo();
  }
  /* 배틀 판 화면 정리 (12/8 준형 님) — 랭킹 버튼은 도전 목록으로, 구간 보상 칸은 배틀에선 숨김 */
  function paintBattleChrome() {
    if (el.rankBtn) { el.rankBtn.textContent = (S && S.battle) ? '⚔️ 도전 목록' : '🏆 문파 랭킹'; }
    var tiers = $('#bb-tiers');
    if (tiers) { tiers.style.display = (S && S.battle) ? 'none' : ''; }
  }
  function paintCombo() {
    if (!el.combo) { return; }
    /* v502 (준형님 12/15 10:23): 게임하는 사람에게 '기록 N'은 보여 주지 않는다.
       v504 (준형님 12/15 10:28): 대신 저장 + 기록을 합친 '모은 볼'을 보여 준다. 9개가 넘어 기록으로 넘어가는 순간에도
       숫자가 0으로 떨어지지 않는다(합이 그대로 유지). 상쇄에 쓴 만큼은 두 값에서 함께 줄어 그대로 보인다.
       규칙 계산은 그대로이고 표시만 바꾼 것이다. */
    el.combo.textContent = (S ? (S.maxChain || 0) : 0) + '/' + localBestCombo() +
      (S && S.battle ? ' · 모은 볼 ' + ((S.battle.saved || 0) + (S.battle.banked || 0)) : '');
    paintBattleChips();
  }

  /* 12/9 준형 님 — 턴수·공격 예고는 판 오른쪽 위 작은 배지로 (콤보 칸은 원래대로) */
  function paintBattleChips() {
    if (!el.chips) { return; }
    if (!S || !S.battle) { el.chips.hidden = true; return; }
    el.chips.hidden = false;
    if (el.chipTurn) { el.chipTurn.textContent = fmt(S.shots) + '턴째'; }
    var warn = 0;
    if (S.battle.mode === 'challenge' && S.battle.targetShots) {
      for (var i = 0; i < S.battle.targetShots.length; i++) {
        var tg = S.battle.targetShots[i];
        if (tg && tg.turn === S.shots + 1) { warn += tg.count; }
      }
    }
    if (el.chipWarn) {
      el.chipWarn.hidden = warn <= 0;
      if (warn > 0) { el.chipWarn.textContent = '⚠ 다음 턴 공격 ' + warn + '개'; }
    }
  }
  function paintPlays() {
    if (!el.plays) { return; }
    if (!S || S.playsToday === null || S.playsToday === undefined) { el.plays.textContent = '-/' + DAY_PLAYS; return; }
    el.plays.textContent = Math.min(DAY_PLAYS, S.playsToday) + '/' + DAY_PLAYS;
  }
  function fmt(n) { return String(Math.floor(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function hint(msg) { if (el.hint) { el.hint.textContent = msg; } }
  var hintShown = {};
  function hintOnce(msg) { if (!hintShown[msg]) { hintShown[msg] = true; hint(msg); } }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function fmtScore(n) { return fmt(n); }

  function currentResultHtml() {
    var res = S.res;
    if (S.battle) {
      if (S.submitState.pending) { return '배틀 기록을 올리는 중이에요…'; }
      if (S.battleError) {
        /* v500 — 판을 정리했으면 새로 시작할 수 있다는 걸 알려 준다(조용히 끝나지 않게) */
        if (S.battleCleaned) { return '기록을 올리지 못했어요. 판은 정리했으니 새로 시작할 수 있어요'; }
        return '배틀 기록을 올리지 못했어요 · ' + escapeHtml(S.battleError) + ' · 판을 정리하는 중이에요';
      }
      var br = S.battleResult;
      if (br) {
        if (br.result === 'win') { return '⚔️ <b>도전 성공!</b> 생존 <b>' + fmt(S.shots) + '</b>턴으로 순위표에 올랐어요'; }
        /* v353 — 12/10 준형 님: 아래 자리에 도전해 이기면 자리는 그대로 */
        if (br.result === 'win_keep') { return '⚔️ <b>도전 성공!</b> 이미 위 자리라 순위는 그대로예요 · 생존 <b>' + fmt(S.shots) + '</b>턴'; }
        if (br.result === 'lose') { return '아쉽게 졌어요 · 생존 <b>' + fmt(S.shots) + '</b>턴 · 상대 기록 ' + fmt(br.target_turns || 0) + '턴'; }
        if (br.result === 'registered') { return '🎉 <b>등록 완료!</b> 생존 <b>' + fmt(S.shots) + '</b>턴'; }
        /* v500 — 왜 순위에 못 올랐는지 알려 준다(낮아서 그대로인지, 자리가 다 찼는지) */
        if (br.result === 'not_registered' && br.reason === 'lower_than_my_record') {
          return '생존 <b>' + fmt(S.shots) + '</b>턴 · 내 기록 <b>' + fmt(br.my_best || 0) + '</b>턴보다 낮아서 순위는 그대로예요';
        }
        if (br.result === 'not_registered' && br.reason === 'slots_full') {
          return '생존 <b>' + fmt(S.shots) + '</b>턴 · 다섯 자리가 다 차서 순위에 들지 못했어요. 위 기록에 도전해 보세요';
        }
        return '생존 ' + fmt(S.shots) + '턴 · 이번엔 순위에 오르지 못했어요';
      }
      return '';
    }
    if (S.exhausted) { return '오늘의 세 판을 모두 놀았어요. 내일 다시 만나요!'; }
    if (S.serverOff) { return '문파 기록판을 준비 중이에요 · 이 기기에만 남겼어요'; }
    if (S.tooHigh) { return '이번 판 기록은 문파 랭킹에 올라가지 않았어요'; }
    if (S.submitState.pending) { return '문파 랭킹에 올리는 중이에요…'; }
    if (res && res.rank) {
      return (res.is_new_best ? '🎉 <b>새 최고 기록</b> · ' : '') +
        '문파 랭킹 <b>' + res.rank + '위</b><br>이번 주 최고 <b>' + fmtScore(res.best_score) + '</b>점';
    }
    return '';
  }

  function showOver() {
    if (!S.battle) { setLocalBest(S.score); }   // 배틀 기록은 일반 최고 점수와 따로 (12/8 준형 님)
    draw();
    el.over.innerHTML =
      '<div class="gd-over__card">' +
        '<p class="gd-over__kicker">' + (S.overWhy === '가득 참' ? '구슬 무리가 가득 찼어요' : '구슬이 데드라인에 닿았어요') + '</p>' +
        '<h3 class="gd-over__title">' + (S.battle ? '배틀 끝!' : '연못보글 끝!') + '</h3>' +
        (S.battle
          ? '<p class="gd-over__score"><strong>' + fmt(S.shots) + '</strong><span>턴 생존</span></p>' +
            '<p class="gd-over__meta">' + (S.battle.mode === 'challenge' ? '도전 판' : '혼자 등록 판') + ' · 점수 ' + fmt(S.score) + '점</p>'
          : '<p class="gd-over__score"><strong>' + fmt(S.score) + '</strong><span>점</span></p>' +
            '<p class="gd-over__meta">이 기기 최고 <b>' + fmt(localBest()) + '</b>점</p>') +
        '<p class="gd-over__result" id="bb-over-result">' + currentResultHtml() + '</p>' +
        '<div class="gd-over__row">' +
          '<button type="button" class="btn btn--ghost btn--small" id="bb-over-rank">🏆 문파 랭킹</button>' +
          '<button type="button" class="btn btn--primary btn--small" id="bb-over-retry">한 판 더</button>' +
        '</div>' +
      '</div>';
    show(el.over);
    var retry = $('#bb-over-retry', el.over);
    if (retry) { retry.addEventListener('click', startRun); }
    if (retry && S.battle) { retry.style.display = 'none'; }   // 배틀은 끝나면 결과만 보고 나감
    var rk = $('#bb-over-rank', el.over);
    if (rk && S.battle) { rk.textContent = '⚔️ 배틀 순위'; rk.addEventListener('click', function () { loadBattle(true); }); }
    else if (rk) { rk.addEventListener('click', function () { openSheet('rank'); }); }

    /* 문파 랭킹(12/7 준형 님) — 점수가 있으면 서버에 올립니다 */
    if (opts.live && typeof opts.submitScore === 'function' && S.score > 0 && !S.battle) { submitScore(); }   // 배틀 점수는 일반 기록에 올리지 않음
    if (window.YM_TIERS && !S.battle) { window.YM_TIERS.update('bobble', S.score); }
    if (S.battle && S.battle.runId && opts.battleApi && typeof opts.battleApi.end === 'function') { submitBattle(); }
    S.submitted = true;
    S.playsToday = bumpLocalPlays();
    if (S.playsToday >= DAY_PLAYS) {
      S.exhausted = true;
      if (retry) { retry.disabled = true; }
      if (el.restartBtn) { el.restartBtn.disabled = true; }
      var box0 = $('#bb-over-result', el.over);
      if (box0) { box0.innerHTML = currentResultHtml(); }
    }
    paintPlays();
  }

  function submitScore() {
    var mine = S;
    mine.submitState.pending = true;
    var duration = Math.max(1, Math.round(mine.playMs || (Date.now() - mine.startedAt)));
    opts.submitScore(mine.score, duration).then(function (res) {
      mine.submitState.pending = false;
      mine.res = res || null;
      if (res && typeof res.best_score === 'number') { setLocalBest(Math.max(localBest(), 0)); }
      if (ranking.status === 'ready') { loadRanking(); }
      if (window.YM_TIERS && window.YM_TIERS.refresh) { window.YM_TIERS.refresh(true); }   /* 지급 대기 구간 표시 갱신 */
      refreshOverResult(mine);
    }).catch(function (err) {
      mine.submitState.pending = false;
      var msg = String((err && err.message) || '');
      var code = String((err && err.code) || '');
      if (code === 'PGRST202' || msg.indexOf('Could not find the function') !== -1) { mine.serverOff = true; }
      else { mine.tooHigh = true; }
      refreshOverResult(mine);
    });
  }
  function submitBattle() {
    var mine = S;
    mine.submitState.pending = true;
    var args = [mine.battle.runId, mine.shots, mine.battle.log, mine.battle.dropped || 0, mine.battle.dropLog || []];
    /* v500 — 한 번 실패하면 1.2초 뒤 한 번 더. 두 번 다 실패하면 그 판을 서버에서 정리해
       문파원이 '진행 중인 판'에 갇히지 않게 한다(포기와 같은 처리, 순위·원장 영향 없음). */
    function attempt(left) {
      opts.battleApi.end.apply(null, args).then(function (res) {
        mine.submitState.pending = false;
        mine.battleResult = res || null;
        battle.status = 'idle';   // 순위가 바뀌었을 수 있어 다음엔 다시 불러옴
        refreshOverResult(mine);
      }).catch(function (err) {
        if (left > 0) {
          setTimeout(function () { attempt(left - 1); }, 1200);
          return;
        }
        mine.submitState.pending = false;
        mine.battleError = String((err && err.message) || '기록하지 못했어요.');
        mine.battleCleaned = false;
        refreshOverResult(mine);
        if (opts.battleApi && typeof opts.battleApi.failCleanup === 'function') {
          opts.battleApi.failCleanup(mine.battle.runId, mine.battleError).then(function () {
            mine.battleCleaned = true;
            refreshOverResult(mine);
          }).catch(function () { refreshOverResult(mine); });
        }
      });
    }
    attempt(1);
  }
  function refreshOverResult(mine) {
    if (S !== mine || !el.over || el.over.hidden) { return; }
    var box = $('#bb-over-result', el.over);
    if (box) { box.innerHTML = currentResultHtml(); }
  }

  /* ===================================================================
     문파 랭킹 시트
     =================================================================== */
  var ranking = { status: 'idle', rows: [], message: '' };

  function loadRanking() {
    if (!opts.live || typeof opts.listRanking !== 'function') { ranking = { status: 'guest', rows: [], message: '' }; return; }
    ranking.status = 'loading';
    opts.listRanking().then(function (rows) {
      ranking = { status: 'ready', rows: Array.isArray(rows) ? rows : [], message: '' };
      if (el.sheet && !el.sheet.hidden && el.sheet.getAttribute('data-kind') === 'rank') { openSheet('rank'); }
    }).catch(function (err) {
      var msg = String((err && err.message) || '');
      var code = String((err && err.code) || '');
      if (code === 'PGRST202' || msg.indexOf('Could not find the function') !== -1) {
        ranking = { status: 'pending', rows: [], message: '문파 기록판을 준비 중이에요. 조금 뒤 다시 열어 주세요.' };
      } else {
        ranking = { status: 'error', rows: [], message: '문파 기록을 불러오지 못했어요.' };
      }
      if (el.sheet && !el.sheet.hidden && el.sheet.getAttribute('data-kind') === 'rank') { openSheet('rank'); }
    });
  }

  function rankAvatarMarkup(name, avatar) {
    if (typeof opts.avatarHtml === 'function') {
      var html = opts.avatarHtml(name, avatar);
      if (html) { return html; }
    }
    return '<span class="gd-rank__avatar gd-rank__avatar--initial">' + escapeHtml(String(name || '?').slice(0, 1)) + '</span>';
  }

  function rankingMarkup() {
    var html = '<div class="gd-sheet__head"><h3>🏆 연못보글 문파 랭킹</h3>' +
      '<button type="button" class="gd-sheet__close" data-sheet-close="1" aria-label="닫기">×</button></div>';
    if (ranking.status === 'guest') {
      return html + '<div class="gd-rank__empty">체험 모드예요.<br>이 기기의 최고 기록 <b>' + fmt(localBest()) + '</b>점만 남아 있어요.</div>';
    }
    if (ranking.status === 'loading' || ranking.status === 'idle') {
      return html + '<div class="gd-rank__empty">문파 기록을 불러오는 중이에요…</div>';
    }
    if (ranking.status === 'pending' || ranking.status === 'error') {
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
    return html + '</ol>';
  }

  /* ===================================================================
     ⚔️ 연못배틀보글 로비 (12/8 준형 님 — 비동기 로그 대결, 상위 5명)
     =================================================================== */
  var battle = { status: 'idle', data: null, message: '' };

  function loadBattle(openNow) {
    if (!opts.live || !opts.battleApi || typeof opts.battleApi.status !== 'function') {
      battle = { status: 'guest', data: null, message: '' };
      if (openNow) { openSheet('battle'); }
      return;
    }
    battle.status = 'loading';
    if (openNow) { openSheet('battle'); }
    opts.battleApi.status().then(function (d) {
      battle = { status: 'ready', data: d || null, message: '' };
      if (el.sheet && !el.sheet.hidden && el.sheet.getAttribute('data-kind') === 'battle') { openSheet('battle'); }
    }).catch(function (err) {
      var msg = String((err && err.message) || '');
      var code = String((err && err.code) || '');
      if (code === 'PGRST202' || msg.indexOf('Could not find the function') !== -1) {
        battle = { status: 'pending', data: null, message: '배틀을 준비 중이에요. 조금 뒤 다시 열어 주세요.' };
      } else {
        battle = { status: 'error', data: null, message: '배틀 정보를 불러오지 못했어요.' };
      }
      if (el.sheet && !el.sheet.hidden && el.sheet.getAttribute('data-kind') === 'battle') { openSheet('battle'); }
    });
  }

  function battleMarkup() {
    var html = '<div class="gd-sheet__head"><h3>⚔️ 연못배틀보글</h3>' +
      '<button type="button" class="gd-sheet__close" data-sheet-close="1" aria-label="닫기">×</button></div>';
    if (battle.status === 'guest') {
      return html + '<div class="gd-rank__empty">체험 모드에서는 배틀을 할 수 없어요.</div>';
    }
    if (battle.status === 'loading' || battle.status === 'idle') {
      return html + '<div class="gd-rank__empty">배틀 정보를 불러오는 중이에요…</div>';
    }
    if (battle.status === 'pending' || battle.status === 'error') {
      return html + '<div class="gd-rank__empty">' + escapeHtml(battle.message) + '</div>';
    }
    var d = battle.data || {};
    var board = Array.isArray(d.board) ? d.board : [];
    /* 12/9 준형 님 — 도전은 명단 5명이 차서부터(명단원은 그 전이라도 가능). 서버 구 버전(값 없음)이면 지금처럼 열어 둠 */
    var canChal = (d.challenge_open !== false);
    html += '<p class="gd-sheet__note gd-sheet__note--reset"><span class="gd-sheet__line">🔄 <b>매주 월요일 0시</b>에 초기화돼요</span>' +
      '<span class="gd-sheet__line">처음 다섯 자리는 버틴 턴 수로 정해져요</span>' +
      '<span class="gd-sheet__line">위 자리에 도전해 이기면 그 자리를 가져가고 아래가 한 칸씩 밀려요</span>' +
      '<span class="gd-sheet__line">아래 자리 도전은 이겨도 자리 그대로 · 1~10위 모두 도전할 수 있어요</span>' +
      '<span class="gd-sheet__line">한 발에 4개 이상 터뜨리면 볼이 모여요</span>' +
      '<span class="gd-sheet__line">모은 볼이 9개 이상이면 기록으로 쌓여요</span></p>' +
      '<div class="gd-rank__empty"><button type="button" class="btn btn--ghost btn--small" data-hof-game="battle">🏅 지난 주 순위 · 명예의 전당</button></div>';   /* 12/9 준형 님 — 배틀 명예의 전당 */

    if (d.my_active_run && d.my_active_run.run_id) {
      html += '<div class="gd-rank__empty">진행 중인 판이 있어요 · ' + (d.my_active_run.mode === 'challenge' ? '도전 판' : '혼자 등록 판') + '<br>' +
        '<button type="button" class="btn btn--primary btn--small" data-battle-resume="1">이어하기</button> ' +
        '<button type="button" class="btn btn--ghost btn--small" data-battle-abandon="1">포기하고 새 판</button></div>';
    }
    if (!board.length) {
      html += '<div class="gd-rank__empty">아직 등록된 기록이 없어요 · 첫 기록의 주인이 되어 보세요!</div>';
    } else {
      html += '<ol class="gd-rank">';
      var me = opts.nickname ? String(opts.nickname).toLowerCase() : '';
      board.forEach(function (row, i) {
        var mine = me && String(row.nickname || '').toLowerCase() === me;
        if ((row.rank || (i + 1)) === 6) { html += '<li class="gd-rank__sep">— 밀려난 순위 —</li>'; }   /* v351 — 5위와 6위 사이 구분선(줄 바깥으로) */
        html += '<li class="gd-rank__row' + (mine ? ' is-mine' : '') + '">' +
          '<span class="gd-rank__no">' + (row.rank || (i + 1)) + '</span>' +
          rankAvatarMarkup(row.nickname, row.avatar) +
          '<span class="gd-rank__who"><b>' + escapeHtml(row.nickname || '') + '</b></span>' +
          (row.def_win != null ? '<span class="gd-rank__wl">' + fmt(row.def_win) + '승 ' + fmt(row.def_lose || 0) + '패</span>' : '') +
          '<span class="gd-rank__score">' + fmt(row.survive_turns) + '턴</span>' +
          /* v352 — 1~10위 어느 줄이든 도전 대상 (준형 님 16:04) */
          /* v353 → v479: 내 기록 줄에도 도전 버튼을 둔다(자리는 그대로) */
          /* v479 (준형 님 12/13 13:41 "자신 등수에게도 도전을 열어줘") — 내 기록 줄에도 도전 버튼. 자리는 그대로, 내 최고 기록만 갱신된다. */
          (canChal ? '<button type="button" class="btn btn--ghost btn--small" data-battle-challenge="' + row.run_id + '">' + (mine ? '내 기록 도전' : '도전') + '</button>' : '') +
          '</li>';
      });
      html += '</ol>';
      if (!canChal) {
        html += '<div class="gd-rank__empty">다섯 자리가 차면 도전할 수 있어요<br>혼자 등록으로 명단에 먼저 올라 보세요</div>';
      }
    }
    if (d.solo_open) {
      /* v500 — 이미 순위에 있으면 다시 눌러도 최고 기록만 갱신된다는 걸 버튼 옆에 적는다 */
      html += '<div class="gd-rank__empty">' +
        (d.my_rank && d.my_rank.survive_turns
          ? '이미 <b>' + fmt(d.my_rank.slot) + '위</b>에 올라 있어요 · 다시 하면 내 최고 기록만 갱신돼요<br>'
          : '') +
        '<button type="button" class="btn btn--primary btn--small" data-battle-solo="1">혼자 등록하기</button></div>';
    } else if (!d.my_active_run || !d.my_active_run.run_id) {
      html += '<div class="gd-rank__empty">다섯 자리가 다 찼어요 · 위에서 골라 도전하세요</div>';
    }
    if (d.my_rank && d.my_rank.survive_turns) {
      html += '<div class="gd-rank__empty">내 기록 · 생존 <b>' + fmt(d.my_rank.survive_turns) + '턴</b></div>';
    }
    return html;
  }

  function wireBattleActions() {
    var soloBtn = $('[data-battle-solo]', el.sheet);
    if (soloBtn) { soloBtn.addEventListener('click', function () { startBattle('solo', null); }); }
    var resumeBtn = $('[data-battle-resume]', el.sheet);
    if (resumeBtn) { resumeBtn.addEventListener('click', function () { resumeBattle(); }); }
    var abandonBtn = $('[data-battle-abandon]', el.sheet);
    if (abandonBtn) { abandonBtn.addEventListener('click', function () { abandonBattle(); }); }
    var chals = el.sheet.querySelectorAll('[data-battle-challenge]');
    for (var i = 0; i < chals.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function () { startBattle('challenge', Number(btn.getAttribute('data-battle-challenge'))); });
      })(chals[i]);
    }
  }

  function startBattle(mode, targetRunId) {
    if (!opts.battleApi || typeof opts.battleApi.start !== 'function') { return; }
    battle.status = 'loading';
    openSheet('battle');
    opts.battleApi.start(mode, targetRunId).then(function (res) {
      opts.battle = {
        mode: mode,
        runId: res && res.run_id,
        targetTurns: res && typeof res.target_turns === 'number' ? res.target_turns : null,
        targetInjections: res && Array.isArray(res.target_injections) ? res.target_injections : []
      };
      clearSave();
      hide(el.sheet); el.sheet.innerHTML = '';
      hide(el.over);
      startRun(false);
    }).catch(function (err) {
      battle.status = 'ready';
      loadBattle(false);   // 진행 중 판 등 최신 상태로 다시 그림
      if (typeof opts.onToast === 'function') { opts.onToast(String((err && err.message) || '판을 시작하지 못했어요.')); }
    });
  }

  function resumeBattle() {
    var run = battle.data && battle.data.my_active_run;
    if (!run || !run.run_id) { return; }
    var sv = readBattleSave();
    if (!sv || !sv.battle || sv.battle.runId !== run.run_id) {
      battle.status = 'ready';
      openSheet('battle');
      if (typeof opts.onToast === 'function') { opts.onToast('이 기기에 저장된 판이 없어 이어갈 수 없어요. 포기하고 새 판을 시작해 주세요.'); }
      return;
    }
    opts.battle = {
      mode: run.mode,
      runId: run.run_id,
      targetTurns: typeof run.target_turns === 'number' ? run.target_turns : null,
      targetInjections: Array.isArray(run.target_injections) ? run.target_injections : []
    };
    hide(el.sheet); el.sheet.innerHTML = '';
    hide(el.over);
    startRun(true);
  }

  function abandonBattle() {
    if (!opts.battleApi || typeof opts.battleApi.abandon !== 'function') { return; }
    battle.status = 'loading';
    openSheet('battle');
    opts.battleApi.abandon().then(function () {
      clearSave();
      loadBattle(true);
    }).catch(function (err) {
      battle.status = 'ready';
      openSheet('battle');
      if (typeof opts.onToast === 'function') { opts.onToast(String((err && err.message) || '포기하지 못했어요.')); }
    });
  }

  function openSheet(kind) {
    if ((kind !== 'rank' && kind !== 'battle') || !el.sheet) { return; }
    el.sheet.hidden = false;
    el.sheet.setAttribute('data-kind', kind);
    el.sheet.innerHTML = (kind === 'battle') ? battleMarkup() : rankingMarkup();
    var closer = $('[data-sheet-close]', el.sheet);
    if (closer) { closer.addEventListener('click', function () {
      /* 배틀 카드로 바로 들어온 뒤 배틀 판이 아니면 X가 게임 전체를 닫음 — 로비를 닫았는데 뒤에서 돌던 일반 연못보글이 열리던 문제 (12/9 준형 님) */
      if (opts.autoLobby && !(S && S.battle)) { hide(el.sheet); el.sheet.innerHTML = ''; close(); return; }
      hide(el.sheet); el.sheet.innerHTML = '';
    }); }
    if (kind === 'rank' && ranking.status === 'idle') { loadRanking(); }
    if (kind === 'battle') { wireBattleActions(); }
  }

  function showExhausted() {
    hide(el.over);
    hint('오늘의 세 판을 모두 놀았어요. 내일 다시 만나요!');
    if (el.restartBtn) { el.restartBtn.disabled = true; }
    draw();
  }

  /* ===================================================================
     10. 입력
     =================================================================== */

  var bound = false;

  function toDesign(evt) {
    var rect = el.canvas.getBoundingClientRect();
    var x = (evt.clientX - rect.left) / S.k;
    var y = (evt.clientY - rect.top) / S.k;
    return { x: x, y: y };
  }

  function bind() {
    if (bound || !el.canvas) { return; }
    bound = true;
    window.addEventListener('resize', resize);
    if (window.ResizeObserver && el.stage) {
      var ro = new ResizeObserver(function () { if (!el.root.hidden) { resize(); } });
      ro.observe(el.stage);
    }
    el.canvas.addEventListener('pointerdown', function (e) {
      if (!S || !S.running || S.over) { return; }
      S.aim = toDesign(e);
      el.canvas.setPointerCapture && el.canvas.setPointerCapture(e.pointerId);
    });
    el.canvas.addEventListener('pointermove', function (e) {
      if (!S || !S.running || S.over) { return; }
      if (e.buttons || e.pointerType === 'mouse') { S.aim = toDesign(e); }
    });
    el.canvas.addEventListener('pointerup', function (e) {
      if (!S || !S.running || S.over) { return; }
      S.aim = toDesign(e);
      shoot();
    });
    if (el.close) { el.close.addEventListener('click', close); }
    if (el.rankBtn) { el.rankBtn.addEventListener('click', function () {
      if (S && S.battle) { loadBattle(true); return; }   /* 배틀 판에선 도전 목록(배틀 순위) — 12/8 준형 님 */
      if (ranking.status === 'ready' || ranking.status === 'guest') { loadRanking(); }
      openSheet('rank');
    }); }
    if (el.battleBtn) { el.battleBtn.addEventListener('click', function () { loadBattle(true); }); }
    if (el.restartBtn) { el.restartBtn.addEventListener('click', function () { clearSave(); startRun(false); }); }
    window.addEventListener('pagehide', function () { saveGame(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) { saveGame(); } });
  }

  function show(node) { if (node) { node.hidden = false; } }
  function hide(node) { if (node) { node.hidden = true; } }

  /* ===================================================================
     11. 열기 · 닫기
     =================================================================== */

  function open(options) {
    opts = options || {};
    if (!el.root) { grabDom(); }
    bind();
    loadSprites();
    el.root.hidden = false;
    window.YM_GAME_ACTIVE = true;   // 게임이 떠 있는 동안 앱 업데이트 안내·자동 전환을 미룹니다
    document.body.classList.add('is-game-open');
    if (!S) { S = freshState(); }
    resize();
    if (ranking.status === 'idle') { loadRanking(); }
    if (window.YM_TIERS) { window.YM_TIERS.update('bobble', 0); }   /* 구간 보상표(준형 님 12/7 15:18) */
    startRun(true);
    if (opts.autoLobby && opts.battleApi) { loadBattle(true); }   /* 배틀 카드로 열면 로비 바로 (12/8 준형 님) */
  }

  function close() {
    window.YM_GAME_ACTIVE = false;
    saveGame();
    if (S) { S.running = false; cancelAnimationFrame(S.raf); }
    el.root.hidden = true;
    if (el.canvas) { el.canvas.style.transform = ''; }
    document.body.classList.remove('is-game-open');
  }

  window.YM_BOBBLE = { open: open, close: close,
    isBattle: function () { return !!(S && S.battle); },
    openBattle: function () { loadBattle(true); } };
})();

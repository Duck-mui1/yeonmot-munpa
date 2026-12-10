/* 연못 핀볼 판 (v374) — 오즈가 공유한 링크 페이지의 판을 우리 앱 구조에 맞춰 새로 만든 것.
   · 화면 언어를 그 판과 같게: 어두운 청록 판, 청록 레일, 노란 범퍼, 색깔 회전 막대, 구간 표시, FINISH 깔때기.
   · 볼마다 큰 번호 + 이름표, 내 볼은 노란 링.
   · 모든 볼이 한 번에 떨어지고, 결승 깔때기에서 한 개씩 도착한다. 도착 순서는 서버가 정한 순서(기록)를 그대로 따른다.
   · 같은 시드면 어느 화면에서나 같은 움직임이 나온다(다시보기 동일). */
(function () {
  'use strict';

  var W = 480, H = 800;          /* 논리 크기 */
  var FINISH_Y = 752;            /* 결승선 */
  var GRAV = 0.075;              /* 중력 */
  var DT = 1;                    /* 서브스텝 시간 */
  var SUB = 3;                   /* 한 프레임당 서브스텝 */

  /* ---- 시드 난수 (mulberry32) ---- */
  function rngFrom(seedStr) {
    var h = 2166136261;
    var s = String(seedStr || 'yeonmot');
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    var a = h >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ---- 판 정의 (기본판) ---- */
  function mapBasic() {
    var walls = [
      /* 좌우 바깥벽 (살짝 안쪽으로 좁아지는 판) */
      { x1: 24, y1: 70, x2: 12, y2: 380 }, { x1: 12, y1: 380, x2: 26, y2: 660 },
      { x1: 456, y1: 70, x2: 468, y2: 380 }, { x1: 468, y1: 380, x2: 454, y2: 660 },
      /* 상단 진입 통로 */
      { x1: 24, y1: 70, x2: 180, y2: 70 }, { x1: 300, y1: 70, x2: 456, y2: 70 },
      /* 경사 슬라럼 */
      { x1: 60, y1: 250, x2: 190, y2: 300 }, { x1: 420, y1: 250, x2: 290, y2: 300 },
      { x1: 52, y1: 470, x2: 200, y2: 520 }, { x1: 428, y1: 470, x2: 280, y2: 520 },
      /* 결승 깔때기 (아래로 모임) */
      { x1: 26, y1: 660, x2: 168, y2: 742 }, { x1: 454, y1: 660, x2: 312, y2: 742 },
      { x1: 168, y1: 742, x2: 168, y2: 762 }, { x1: 312, y1: 742, x2: 312, y2: 762 }
    ];
    var bumpers = [
      { x: 240, y: 168, r: 22 }, { x: 132, y: 330, r: 18 }, { x: 348, y: 330, r: 18 },
      { x: 176, y: 596, r: 17 }, { x: 304, y: 596, r: 17 }
    ];
    var spinners = [
      { x: 240, y: 262, len: 62, w: 7, spin: 0.05, color: '#ff6fa8' },
      { x: 148, y: 424, len: 54, w: 6, spin: -0.07, color: '#7de3a1' },
      { x: 332, y: 424, len: 54, w: 6, spin: 0.07, color: '#b18cff' },
      { x: 240, y: 522, len: 70, w: 7, spin: -0.045, color: '#ffb85c' }
    ];
    var pegs = [];
    for (var i = 0; i < 26; i++) {
      var col = i % 6, row = Math.floor(i / 6);
      pegs.push({ x: 66 + col * 70 + (row % 2 ? 26 : 0), y: 108 + row * 74, r: 5 });
    }
    return {
      walls: walls, bumpers: bumpers, spinners: spinners, pegs: pegs,
      sections: [
        { label: '출발', x: 26, y: 96 },
        { label: '다음 구간', x: 196, y: 214 },
        { label: '슬라럼 게이트', x: 46, y: 452 },
        { label: '하나씩', x: 196, y: 612 },
        { label: 'FINISH', x: 196, y: 776 }
      ],
      height: H
    };
  }

  var COLORS = ['#ffd166', '#8ee6c8', '#7fb2ff', '#ff9db0', '#c8a8ff', '#ffc38a', '#9fe870', '#6fd7e8'];

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function Board(canvas, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = opts || {};
    this.map = mapBasic();
    this.rnd = rngFrom(this.opts.seed);
    this.balls = [];
    this.arrived = [];
    this.order = (this.opts.order || []).slice();   /* 서버가 정한 도착(탈락) 순서: entry_id 배열 */
    this.reveal = !!this.opts.reveal;
    this.done = false;
    this.raf = null;
    this.last = 0;
    this.build();
    this.fit();
  }

  Board.prototype.build = function () {
    var self = this, m = this.map;
    var list = this.opts.balls || [];
    var slotW = 380 / Math.max(1, Math.min(list.length, 20));
    list.forEach(function (b, i) {
      var spread = Math.min(list.length, 40);
      var x = 240 + ((i % spread) - (spread - 1) / 2) * Math.min(9, 300 / Math.max(1, spread));
      x = clamp(x + (self.rnd() - 0.5) * 10, 60, 420);
      self.balls.push({
        id: b.id, no: b.no, name: b.name || '', mine: !!b.mine,
        x: x, y: 86 + (i % 5) * 7 - self.rnd() * 6, vx: (self.rnd() - 0.5) * 0.9, vy: 0.2,
        r: 6, color: COLORS[(b.no - 1) % COLORS.length], arrived: false, orderIdx: -1, hold: 0
      });
    });
    this.balls.forEach(function (b) {
      var idx = self.order.indexOf(b.id);
      b.orderIdx = idx;
    });
    void slotW;
  };

  Board.prototype.fit = function () {
    var c = this.canvas;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var rect = c.getBoundingClientRect();
    var cssW = rect.width || 480;
    var cssH = cssW * (H / W);
    c.style.height = cssH + 'px';
    c.width = Math.round(cssW * dpr);
    c.height = Math.round(cssH * dpr);
    this.scale = (cssW * dpr) / W;
  };

  Board.prototype.nextArrival = function () {
    /* 서버 순서에서 아직 도착하지 않은 첫 볼 */
    for (var i = 0; i < this.order.length; i++) {
      var id = this.order[i];
      var b = this.ballById(id);
      if (b && !b.arrived) { return b; }
    }
    /* 순서에 없는 볼(순서 정보가 없을 때)은 먼저 결승선에 닿은 볼 */
    return null;
  };

  Board.prototype.ballById = function (id) {
    for (var i = 0; i < this.balls.length; i++) { if (this.balls[i].id === id) { return this.balls[i]; } }
    return null;
  };

  Board.prototype.step = function () {
    var m = this.map, i, j, b;
    var due = this.nextArrival();
    for (i = 0; i < this.balls.length; i++) {
      b = this.balls[i];
      if (b.arrived) { continue; }
      for (var s = 0; s < SUB; s++) {
        b.vy += GRAV * DT;
        b.vx *= 0.999;
        var nx = b.x + b.vx * DT, ny = b.y + b.vy * DT;
        /* 벽(선분) 충돌 */
        for (j = 0; j < m.walls.length; j++) {
          var w = m.walls[j];
          var hit = segCircle(w, nx, ny, b.r);
          if (hit) {
            var d = Math.sqrt(hit.nx * hit.nx + hit.ny * hit.ny) || 1;
            var ux = hit.nx / d, uy = hit.ny / d;
            var dot = b.vx * ux + b.vy * uy;
            if (dot < 0) { b.vx -= 1.6 * dot * ux; b.vy -= 1.6 * dot * uy; }
            b.vx = clamp(b.vx, -6, 6); b.vy = clamp(b.vy, -6, 9);
            nx = b.x + b.vx * DT; ny = b.y + b.vy * DT;
          }
        }
        /* 범퍼 */
        for (j = 0; j < m.bumpers.length; j++) {
          var bp = m.bumpers[j];
          var dx = nx - bp.x, dy = ny - bp.y, dd = Math.sqrt(dx * dx + dy * dy);
          if (dd < bp.r + b.r) {
            var ux2 = dx / (dd || 1), uy2 = dy / (dd || 1);
            var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
            b.vx = ux2 * Math.max(2.2, sp * 0.9);
            b.vy = uy2 * Math.max(2.2, sp * 0.9) - 0.6;
            nx = bp.x + ux2 * (bp.r + b.r + 0.5);
            ny = bp.y + uy2 * (bp.r + b.r + 0.5);
            b.flash = 6;
          }
        }
        /* 못 */
        for (j = 0; j < m.pegs.length; j++) {
          var pg = m.pegs[j];
          var px = nx - pg.x, py = ny - pg.y, pd = Math.sqrt(px * px + py * py);
          if (pd < pg.r + b.r) {
            var ux3 = px / (pd || 1), uy3 = py / (pd || 1);
            var dot2 = b.vx * ux3 + b.vy * uy3;
            b.vx -= 1.7 * dot2 * ux3; b.vy -= 1.7 * dot2 * uy3;
            b.vx += ux3 * 0.8; b.vy += 0.2;
            nx = pg.x + ux3 * (pg.r + b.r + 0.4);
            ny = pg.y + uy3 * (pg.r + b.r + 0.4);
          }
        }
        /* 회전 막대 */
        for (j = 0; j < m.spinners.length; j++) {
          var sp2 = m.spinners[j];
          sp2.angle = (sp2.angle || 0) + sp2.spin;
          var hx = Math.cos(sp2.angle) * sp2.len / 2, hy = Math.sin(sp2.angle) * sp2.len / 2;
          var hit2 = segCircle({ x1: sp2.x - hx, y1: sp2.y - hy, x2: sp2.x + hx, y2: sp2.y + hy }, nx, ny, b.r + sp2.w / 2);
          if (hit2) {
            var d2 = Math.sqrt(hit2.nx * hit2.nx + hit2.ny * hit2.ny) || 1;
            var ux4 = hit2.nx / d2, uy4 = hit2.ny / d2;
            b.vx = ux4 * 3.2 + sp2.spin * 12;
            b.vy = uy4 * 3.2;
            nx = b.x; ny = b.y;
          }
        }
        /* 결승 깔때기: 차례인 볼은 통로로 유도하고, 다른 볼은 위로 튕겨 세운다 */
        if (ny > FINISH_Y - 34) {
          if (due === b) {
            nx = nx + (240 - nx) * 0.16;
            b.vx *= 0.7;
            b.vy = Math.max(b.vy, 2.2);
          } else {
            var gate = nx < 240 ? 196 : 284;
            if (Math.abs(nx - gate) < 34) {
              b.vy = -Math.abs(b.vy) * 0.75 - 1.1;
              b.vx += (nx < 240 ? -0.35 : 0.35);
              ny = FINISH_Y - 38;
            }
          }
        }
        b.x = clamp(nx, 34, 446);
        b.y = ny;
        if (b.flash) { b.flash -= 1; }
      }
      if (due === b && b.y > FINISH_Y - 90 && Math.abs(b.vy) < 0.35) { b.vy += 1.1; }
      /* 도착 판정 */
      if (b.y >= FINISH_Y) {
        if (due === b || !this.order.length) {
          b.arrived = true;
          b.y = FINISH_Y + 6;
          this.arrived.push(b);
          if (this.onArrive) { this.onArrive(b, this.arrived.length); }
        } else {
          b.y = FINISH_Y - 24;
          b.vy = -1.2;
        }
      }
    }
    /* 남은 볼이 하나면 그것이 1등 */
    var left = this.balls.filter(function (x) { return !x.arrived; });
    if (left.length <= 1) {
      left.forEach(function (x) { x.arrived = true; x.y = FINISH_Y + 6; });
      if (left.length === 1) { this.arrived.push(left[0]); if (this.onArrive) { this.onArrive(left[0], this.arrived.length); } }
      if (!this.done) { this.done = true; if (this.onDone) { this.onDone(); } }
    }
  };

  /* 점 p 에서 선분에 가장 가까운 점 → 충돌 시 법선 벡터 */
  function segCircle(sg, px, py, r) {
    var dx = sg.x2 - sg.x1, dy = sg.y2 - sg.y1;
    var len2 = dx * dx + dy * dy || 1;
    var t = clamp(((px - sg.x1) * dx + (py - sg.y1) * dy) / len2, 0, 1);
    var cx = sg.x1 + dx * t, cy = sg.y1 + dy * t;
    var nx = px - cx, ny = py - cy;
    if (nx * nx + ny * ny <= r * r) { return { nx: nx || 0.001, ny: ny || -0.001, cx: cx, cy: cy }; }
    return null;
  }

  Board.prototype.paint = function () {
    var ctx = this.ctx, m = this.map, i;
    var k = this.scale || 1;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    /* 판 바탕 */
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#04262a'); g.addColorStop(1, '#010f12');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    /* 레일 */
    ctx.lineCap = 'round';
    for (i = 0; i < m.walls.length; i++) {
      var w = m.walls[i];
      ctx.strokeStyle = 'rgba(127, 226, 205, .85)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); ctx.stroke();
      ctx.strokeStyle = 'rgba(127, 226, 205, .22)'; ctx.lineWidth = 12;
      ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); ctx.stroke();
    }
    /* 못 */
    for (i = 0; i < m.pegs.length; i++) {
      var pg = m.pegs[i];
      var rg = ctx.createRadialGradient(pg.x - 1, pg.y - 1, 0, pg.x, pg.y, pg.r + 2);
      rg.addColorStop(0, '#eafff8'); rg.addColorStop(1, '#63d0b4');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(pg.x, pg.y, pg.r, 0, Math.PI * 2); ctx.fill();
    }
    /* 범퍼 */
    for (i = 0; i < m.bumpers.length; i++) {
      var bp = m.bumpers[i];
      var bg = ctx.createRadialGradient(bp.x - 4, bp.y - 5, 2, bp.x, bp.y, bp.r);
      bg.addColorStop(0, '#fff3c9'); bg.addColorStop(.5, '#f4c95c'); bg.addColorStop(1, '#a8791f');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(bp.x, bp.y, bp.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255, 236, 176, .5)'; ctx.lineWidth = 2; ctx.stroke();
    }
    /* 회전 막대 */
    for (i = 0; i < m.spinners.length; i++) {
      var sp = m.spinners[i];
      var hx = Math.cos(sp.angle || 0) * sp.len / 2, hy = Math.sin(sp.angle || 0) * sp.len / 2;
      ctx.strokeStyle = sp.color; ctx.lineWidth = sp.w;
      ctx.beginPath(); ctx.moveTo(sp.x - hx, sp.y - hy); ctx.lineTo(sp.x + hx, sp.y + hy); ctx.stroke();
      ctx.fillStyle = '#0a2a2a';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 4, 0, Math.PI * 2); ctx.fill();
    }
    /* 구간 라벨 */
    ctx.font = '600 11px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(210, 240, 235, .75)';
    for (i = 0; i < m.sections.length; i++) { ctx.fillText(m.sections[i].label, m.sections[i].x, m.sections[i].y); }
    /* FINISH 깔때기 기둥 */
    for (i = 0; i < 5; i++) {
      var fx = 178 + i * 32;
      ctx.fillStyle = 'rgba(127, 226, 205, .5)';
      ctx.fillRect(fx - 2, 744, 4, 16);
    }

    /* 볼 */
    for (i = 0; i < this.balls.length; i++) {
      var b = this.balls[i];
      if (b.arrived) { continue; }
      if (b.mine) {
        ctx.strokeStyle = 'rgba(255, 224, 130, .95)'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 4, 0, Math.PI * 2); ctx.stroke();
      }
      var bgr = ctx.createRadialGradient(b.x - 2, b.y - 2, 0, b.x, b.y, b.r);
      bgr.addColorStop(0, '#ffffff'); bgr.addColorStop(.55, b.color); bgr.addColorStop(1, 'rgba(0,0,0,.45)');
      ctx.fillStyle = bgr;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      /* 번호 */
      ctx.fillStyle = '#08201f';
      ctx.font = '800 9px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(b.no), b.x, b.y + 0.5);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      /* 이름표 */
      if (b.name) {
        var label = b.name.length > 6 ? b.name.slice(0, 6) : b.name;
        ctx.font = '700 9.5px system-ui, -apple-system, sans-serif';
        var tw = ctx.measureText(label).width + 8;
        var right = (b.x + b.r + 3 + tw) <= 470;
        var tx = right ? (b.x + b.r + 3) : (b.x - b.r - 3 - tw);
        ctx.fillStyle = b.mine ? 'rgba(255, 226, 140, .95)' : 'rgba(232, 246, 241, .92)';
        roundRect(ctx, tx, b.y - 7, tw, 14, 7);
        ctx.fill();
        ctx.fillStyle = '#08201f';
        ctx.fillText(label, tx + 4, b.y + 3.5);
      }
    }
  };

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  Board.prototype.loop = function (ts) {
    var self = this;
    if (!this.last) { this.last = ts; }
    var dt = ts - this.last;
    this.last = ts;
    if (dt < 200) { this.step(); }
    this.paint();
    if (!this.done) { this.raf = window.requestAnimationFrame(function (t) { self.loop(t); }); }
    else { this.raf = null; }
  };

  Board.prototype.start = function () {
    var self = this;
    this.fit();
    this.paint();
    this.raf = window.requestAnimationFrame(function (t) { self.loop(t); });
    return this;
  };

  Board.prototype.stop = function () {
    if (this.raf) { window.cancelAnimationFrame(this.raf); this.raf = null; }
  };

  window.YM_PINBOARD = {
    create: function (canvas, opts) { return new Board(canvas, opts); },
    rngFrom: rngFrom
  };
})();

/* 🎯 핀볼 이벤트 (12/10 준형 님) — 운영진이 비정기적으로 여는 아이템 당첨 이벤트.
 *  확정 사항: 라이브는 앱 안 화면(A안). 유튜브 없음. 진행되는 핀볼 판이 그대로 보이고,
 *  끝나면 같은 기록을 다시보기로 다시 재생한다. 라이브 시청 + 다시보기가 필수 사양.
 *  이미 가진 아이템이 걸리면 그 아이템 상점가 100%를 포인트로 지급한다(규칙 6번) — 화면에 안내만 하고,
 *  지급 스위치(pinball_settings.payout_enabled)는 꺼진 채로 둔다. 지금은 당첨 기록까지만 남는다.
 *  서버: supabase/mig-pinball-01-schema-2026-12-10.sql · mig-pinball-02-viewer-2026-12-10.sql */
(function () {
  'use strict';

  var SHEET_ID = 'pb-sheet';
  var POLL_MS = 2500;    /* 라이브: 서버 기록을 2.5초마다 이어 받는다 */
  var STEP_MS = 1500;    /* 다시보기: 기록 한 칸씩 재생하는 간격 */
  var st = null;

  function S() {
    if (!st) {
      st = {
        api: null, view: 'list', list: [], payout: false, events: [],
        ev: null, prizes: [], entries: [], steps: [], lastSeq: 0,
        timer: null, replayTimer: null, replaying: false, busy: false, msg: '',
        hostId: null, members: null,
        form: { title: '', note: '', prize: '', point: '', member: '' }
      };
    }
    return st;
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function stLabel(s) { return ({ draft: '준비 중', open: '참가자 모집', running: '진행 중', closed: '마감' })[s] || s || ''; }
  function hhmm(iso) {
    var t = Date.parse(iso);
    if (isNaN(t)) { return ''; }
    var d = new Date(t + 9 * 3600000), z = function (n) { return (n < 10 ? '0' : '') + n; };
    return z(d.getUTCHours()) + ':' + z(d.getUTCMinutes());
  }
  function listOf(res) {
    if (Array.isArray(res)) { return res; }
    if (res && Array.isArray(res.events)) { return res.events; }
    if (res && Array.isArray(res.members)) { return res.members; }
    return [];
  }

  /* ---------------- 껍데기 ---------------- */
  function ensureSheet() {
    var node = document.getElementById(SHEET_ID);
    if (node) { return node; }
    node = document.createElement('div');
    node.id = SHEET_ID;
    node.className = 'pb';
    node.hidden = true;
    node.innerHTML = '<div class="pb__panel" role="dialog" aria-label="핀볼 이벤트">' +
      '<div class="pb__head"><h3 class="pb__title" id="pb-title">🎯 핀볼 이벤트</h3>' +
      '<button type="button" class="pb__close" data-sheet-close="1" aria-label="닫기">×</button></div>' +
      '<div class="pb__body" id="pb-body"></div></div>';
    document.body.appendChild(node);
    node.addEventListener('click', function (e) { if (e.target === node) { close(); } });
    return node;
  }

  function open(opts) {
    opts = opts || {};
    var s = S();
    s.api = opts.api || s.api;
    s.view = 'list';
    s.msg = '';
    ensureSheet().hidden = false;
    if (typeof opts.onOpen === 'function') { opts.onOpen(); }
    render();
    return loadList();
  }

  function close() {
    var s = S();
    if (s.timer) { window.clearInterval(s.timer); s.timer = null; }
    if (s.replayTimer) { window.clearTimeout(s.replayTimer); s.replayTimer = null; }
    s.replaying = false;
    var node = document.getElementById(SHEET_ID);
    if (node) { node.hidden = true; }
  }

  function api() { return S().api || {}; }
  function fail(err) {
    S().busy = false;
    S().msg = (err && err.message) ? err.message : '잠시 뒤 다시 시도해 주세요.';
    render();
  }

  /* ---------------- 목록 ---------------- */
  function loadList() {
    var s = S();
    var fn = api().list;
    if (typeof fn !== 'function') { return Promise.resolve(); }
    return fn().then(function (res) {
      s.list = listOf(res);
      s.payout = !!(res && res.payout_enabled);
      if (s.view === 'list') { render(); }
    }, function (err) {
      s.list = [];
      s.msg = (err && err.message) || '목록을 불러오지 못했어요.';
      if (s.view === 'list') { render(); }
    });
  }

  function openEvent(id) {
    var s = S();
    s.view = 'event';
    s.pendingId = id;
    s.ev = null; s.steps = []; s.prizes = []; s.entries = []; s.lastSeq = 0;
    s.replaying = false; s.msg = '';
    render();
    return refreshEvent(0);
  }

  function refreshEvent(since) {
    var s = S();
    var fn = api().state;
    if (typeof fn !== 'function') { return Promise.resolve(); }
    var id = (s.ev && s.ev.id) ? s.ev.id : s.pendingId;
    if (!id) { return Promise.resolve(); }
    return fn(id, since || 0).then(function (data) {
      applyState(data, !since);
      if (s.view === 'event') { render(); }
      if (s.ev && s.ev.status === 'running') { startPoll(); } else { stopPoll(); }
    }, function (err) {
      s.msg = (err && err.message) || '이벤트를 불러오지 못했어요.';
      if (s.view === 'event') { render(); }
    });
  }

  function applyState(data, reset) {
    var s = S();
    if (!data) { return; }
    var fresh = !!reset || !s.ev;
    s.ev = data;
    s.pendingId = data.id;
    s.prizes = Array.isArray(data.prizes) ? data.prizes : [];
    s.entries = Array.isArray(data.entries) ? data.entries : [];
    var incoming = Array.isArray(data.steps) ? data.steps : [];
    if (fresh) { s.steps = []; }
    /* 같은 순번은 한 번만 — 서버가 since_seq 를 무시하고 같은 기록을 다시 보내도 중복되지 않게 */
    var have = {}, added = [], i, j;
    for (j = 0; j < s.steps.length; j++) { have[s.steps[j].seq] = true; }
    for (i = 0; i < incoming.length; i++) {
      if (have[incoming[i].seq]) { continue; }
      have[incoming[i].seq] = true;
      s.steps.push(incoming[i]);
      added.push(incoming[i]);
    }
    for (j = 0; j < s.steps.length; j++) {
      if (s.steps[j].seq > s.lastSeq) { s.lastSeq = s.steps[j].seq; }
    }
    if (!fresh && added.length) {
      var last = added[added.length - 1];
      if (last.kind === 'winner') { dropBall(last); }
    }
    if (fresh && s.steps.length && !s.replaying) {
      var w = null;
      for (var k = s.steps.length - 1; k >= 0; k--) { if (s.steps[k].kind === 'winner') { w = s.steps[k]; break; } }
      if (w) { window.setTimeout(function () { dropBall(w); }, 60); }
    }
  }

  function startPoll() {
    var s = S();
    if (s.timer || s.replaying) { return; }
    s.timer = window.setInterval(function () {
      if (S().replaying) { return; }
      var fn = api().state;
      if (typeof fn !== 'function' || !S().ev) { return; }
      fn(S().ev.id, S().lastSeq).then(function (data) {
        var incoming = (data && data.steps) || [];
        applyState(data, false);
        if (incoming.length && S().view === 'event') { render(); }
        if (data && data.status !== 'running') { stopPoll(); if (S().view === 'event') { render(); } }
      }, function () { /* 폴링 실패는 조용히 넘어가고 다음 주기에 다시 */ });
    }, POLL_MS);
  }
  function stopPoll() {
    var s = S();
    if (s.timer) { window.clearInterval(s.timer); s.timer = null; }
  }

  /* ---------------- 핀볼 판 ---------------- */
  function dropBall(step) {
    var board = document.getElementById('pb-board');
    var ball = document.getElementById('pb-ball');
    if (!board || !ball || !step) { return; }
    var lanes = board.querySelectorAll('.pb-lane');
    var lane = null;
    for (var i = 0; i < lanes.length; i++) {
      if (lanes[i].getAttribute('data-mid') === step.member_id) { lane = lanes[i]; break; }
    }
    if (!lane) { return; }
    for (var j = 0; j < lanes.length; j++) { lanes[j].classList.remove('is-hit'); }
    var x = lane.offsetLeft + lane.offsetWidth / 2 - ball.offsetWidth / 2;
    var y = lane.offsetTop + lane.offsetHeight / 2 - ball.offsetHeight / 2;
    ball.style.transition = 'none';
    ball.style.left = (board.clientWidth / 2 - ball.offsetWidth / 2) + 'px';
    ball.style.top = '2px';
    ball.classList.remove('is-idle');
    void ball.offsetWidth;
    ball.style.transition = 'left .8s cubic-bezier(.35,.05,.5,1), top .8s cubic-bezier(.35,.05,.5,1)';
    ball.style.left = Math.max(0, x) + 'px';
    ball.style.top = Math.max(0, y) + 'px';
    window.setTimeout(function () {
      lane.classList.add('is-hit');
      if (lane.scrollIntoView) { try { lane.scrollIntoView({ block: 'nearest' }); } catch (e) { /* 무시 */ } }
    }, 820);
  }

  function latestWinner() {
    var s = S();
    for (var i = s.steps.length - 1; i >= 0; i--) { if (s.steps[i].kind === 'winner') { return s.steps[i]; } }
    return null;
  }

  /* ---------------- 다시보기 ---------------- */
  function replay() {
    var s = S();
    if (!s.steps.length) { return; }
    stopPoll();
    s.replaying = true;
    s.msg = '';
    render();
    var i = 0;
    var tick = function () {
      if (!S().replaying) { return; }
      if (i >= S().steps.length) {
        S().replaying = false;
        S().msg = '다시보기 끝 · 기록은 서버에 그대로 남아 있어요';
        render();
        if (S().ev && S().ev.status === 'running') { startPoll(); }
        return;
      }
      var step = S().steps[i++];
      var box = document.getElementById('pb-replay-note');
      if (box) { box.textContent = '다시보기 ' + i + ' / ' + S().steps.length; }
      if (step.kind === 'winner') { dropBall(step); }
      S().replayTimer = window.setTimeout(tick, STEP_MS);
    };
    tick();
  }

  /* ---------------- 화면 ---------------- */
  function render() {
    var s = S();
    var node = document.getElementById(SHEET_ID);
    if (!node) { return; }
    var title = document.getElementById('pb-title');
    if (title) {
      title.textContent = s.view === 'host' ? '🛠 핀볼 운영진 화면'
        : (s.view === 'event' && s.ev ? '🎯 ' + s.ev.title : '🎯 핀볼 이벤트');
    }
    var body = document.getElementById('pb-body');
    if (!body) { return; }
    body.innerHTML = s.view === 'host' ? hostHtml() : (s.view === 'event' ? eventHtml() : listHtml());
    bind();
  }

  var RULES = '<div class="pb-rules">' +
    '<span class="pb-rules__line">🔴 <b>라이브</b>로 진행 상황이 그대로 보여요 · 끝난 뒤 <b>다시보기</b>로 같은 화면을 다시 볼 수 있어요</span>' +
    '<span class="pb-rules__line">🎁 이미 가진 아이템이 걸리면 그 아이템 <b>상점가 100%를 포인트</b>로 받아요</span>' +
    '<span class="pb-rules__line">📜 뽑기 한 번 한 번이 서버에 순서대로 남고, 끝나면 추첨 시드가 공개돼요</span>' +
    '</div>';

  function listHtml() {
    var s = S();
    var h = RULES;
    if (s.msg) { h += '<p class="pb-msg">' + esc(s.msg) + '</p>'; }
    if (!s.list.length) {
      h += '<div class="pb-empty">지금 열린 핀볼 이벤트가 없어요<br><span>운영진이 이벤트를 열면 여기에 보여요</span></div>';
    } else {
      h += '<ul class="pb-events">';
      s.list.forEach(function (ev) {
        h += '<li class="pb-events__row"><button type="button" class="pb-events__btn" data-pb-open="' + esc(ev.id) + '">' +
          '<span class="pb-events__top"><b>' + esc(ev.title) + '</b><span class="pb-badge pb-badge--' + esc(ev.status) + '">' + esc(stLabel(ev.status)) + '</span></span>' +
          '<span class="pb-events__meta">경품 ' + num(ev.prize_drawn) + '/' + num(ev.prize_total) + ' · 참가자 ' + num(ev.participants) + '명' +
          (ev.me_entered ? ' · 나도 참가' : '') + '</span></button></li>';
      });
      h += '</ul>';
    }
    h += '<div class="pb-foot"><button type="button" class="btn btn--ghost btn--small" data-pb-staff="1">🛠 운영진 화면</button>' +
      '<button type="button" class="btn btn--ghost btn--small" data-pb-reload="1">새로고침</button></div>';
    return h;
  }

  function boardHtml() {
    var s = S();
    var h = '<div class="pb-board" id="pb-board"><div class="pb-ball is-idle" id="pb-ball"></div><ul class="pb-lanes">';
    if (!s.entries.length) {
      h += '<li class="pb-lanes__empty">아직 참가자가 없어요</li>';
    } else {
      s.entries.forEach(function (en, i) {
        h += '<li class="pb-lane' + (en.status === 'won' ? ' is-won' : '') + '" data-mid="' + esc(en.member_id) + '">' +
          '<span class="pb-lane__no">' + (i + 1) + '</span>' +
          '<span class="pb-lane__name">' + esc(en.nickname) + '</span></li>';
      });
    }
    h += '</ul></div>';
    return h;
  }

  function stepsHtml() {
    var s = S();
    if (!s.steps.length) { return '<p class="pb-empty pb-empty--small">아직 뽑기 기록이 없어요</p>'; }
    var h = '<ol class="pb-steps">';
    s.steps.forEach(function (step) {
      var line;
      if (step.kind === 'winner') { line = '🎯 <b>' + esc(step.prize || '경품') + '</b> → <b>' + esc(step.nickname || '') + '</b>'; }
      else if (step.kind === 'skip') { line = '⏭ ' + esc(step.prize || '경품') + ' · 참가자 없음'; }
      else if (step.kind === 'open') { line = '▶ 이벤트 시작'; }
      else if (step.kind === 'close') { line = '⏹ 이벤트 마감'; }
      else { line = '· ' + esc(step.kind); }
      h += '<li class="pb-steps__row"><span class="pb-steps__seq">' + num(step.seq) + '</span>' + line +
        '<span class="pb-steps__t">' + esc(hhmm(step.created_at)) + '</span></li>';
    });
    h += '</ol>';
    return h;
  }

  function prizesHtml() {
    var s = S();
    if (!s.prizes.length) { return '<p class="pb-empty pb-empty--small">등록된 경품이 없어요</p>'; }
    var h = '<ul class="pb-prizes">';
    s.prizes.forEach(function (p) {
      var state = p.status === 'drawn' ? '당첨' : (p.status === 'skipped' ? '건너뜀' : '대기');
      h += '<li class="pb-prizes__row pb-prizes__row--' + esc(p.status) + '">' +
        '<span class="pb-prizes__no">' + num(p.position) + '</span>' +
        '<span class="pb-prizes__label">' + esc(p.label) + (p.point_value ? ' <em>' + num(p.point_value) + 'P</em>' : '') + '</span>' +
        '<span class="pb-prizes__state">' + state + '</span></li>';
    });
    h += '</ul>';
    return h;
  }

  function eventHtml() {
    var s = S();
    if (!s.ev) {
      return '<p class="pb-msg">불러오는 중이에요…</p>';
    }
    var ev = s.ev;
    var w = latestWinner();
    var drawn = (ev.prizes || []).filter(function (p) { return p.status === 'drawn'; }).length;
    var h = '<div class="pb-evhead"><span class="pb-badge pb-badge--' + esc(ev.status) + '">' + esc(stLabel(ev.status)) + '</span>' +
      (ev.status === 'running' && !s.replaying ? '<span class="pb-live">🔴 라이브</span>' : '') +
      (s.replaying ? '<span class="pb-live pb-live--replay" id="pb-replay-note">다시보기</span>' : '') +
      '<span class="pb-evhead__count">경품 ' + num(drawn) + '/' + num(ev.prize_count) + ' · 참가자 ' + num((ev.entries || []).length) + '명</span></div>';
    h += RULES;
    if (ev.note) { h += '<p class="pb-note">' + esc(ev.note) + '</p>'; }
    if (s.msg) { h += '<p class="pb-msg">' + esc(s.msg) + '</p>'; }
    h += '<div class="pb-result' + (w ? '' : ' is-empty') + '">' +
      (w ? '🎉 <b>' + esc(w.prize || '경품') + '</b> · <b>' + esc(w.nickname || '') + '</b>'
        : (ev.status === 'running' ? '운영진이 다음 뽑기를 준비하고 있어요' : '아직 뽑기 전이에요')) + '</div>';
    h += boardHtml();
    h += '<h4 class="pb-h4">뽑기 기록</h4>' + stepsHtml();
    h += '<h4 class="pb-h4">경품</h4>' + prizesHtml();
    if (ev.status === 'closed' && ev.seed) {
      h += '<p class="pb-note">추첨 시드 공개 · <code>' + esc(ev.seed) + '</code></p>';
    }
    h += '<div class="pb-foot">' +
      '<button type="button" class="btn btn--ghost btn--small" data-pb-back="1">← 목록</button>' +
      (s.steps.length ? '<button type="button" class="btn btn--primary btn--small" data-pb-replay="1">▶ 다시보기</button>' : '') +
      (ev.is_staff ? '<button type="button" class="btn btn--ghost btn--small" data-pb-host="1">🛠 운영진 화면</button>' : '') +
      '</div>';
    return h;
  }

  function hostHtml() {
    var s = S();
    var h = '<p class="pb-switch">지급 스위치 <b>' + (s.payout ? '켜짐' : '꺼짐') + '</b> · 지금은 당첨 기록까지만 남겨요</p>';
    if (s.msg) { h += '<p class="pb-msg">' + esc(s.msg) + '</p>'; }
    h += '<h4 class="pb-h4">이벤트</h4>';
    if (!s.events.length) {
      h += '<p class="pb-empty pb-empty--small">아직 만든 이벤트가 없어요</p>';
    } else {
      h += '<ul class="pb-events">';
      s.events.forEach(function (ev) {
        h += '<li class="pb-events__row"><button type="button" class="pb-events__btn' + (s.hostId === ev.id ? ' is-on' : '') + '" data-pb-pick="' + esc(ev.id) + '">' +
          '<span class="pb-events__top"><b>' + esc(ev.title) + '</b><span class="pb-badge pb-badge--' + esc(ev.status) + '">' + esc(stLabel(ev.status)) + '</span></span>' +
          '<span class="pb-events__meta">경품 ' + num(ev.prize_drawn) + '/' + num(ev.prize_total) + ' · 참가자 ' + num(ev.participants) + '명</span></button></li>';
      });
      h += '</ul>';
    }
    h += '<div class="pb-form"><input type="text" id="pb-new-title" maxlength="40" placeholder="이벤트 이름 (예: 12월 아이템 당첨)" value="' + esc(s.form.title) + '">' +
      '<input type="text" id="pb-new-note" maxlength="120" placeholder="안내 문구 (선택)" value="' + esc(s.form.note) + '">' +
      '<button type="button" class="btn btn--primary btn--small" data-pb-create="1">새 이벤트 만들기</button></div>';

    var ev = s.ev;
    if (s.hostId && ev) {
      h += '<h4 class="pb-h4">' + esc(ev.title) + ' · 진행</h4>';
      h += '<div class="pb-foot pb-foot--tight">' +
        '<button type="button" class="btn btn--ghost btn--small" data-pb-status="open"' + (ev.status === 'draft' ? '' : ' disabled') + '>참가자 모집</button>' +
        '<button type="button" class="btn btn--ghost btn--small" data-pb-status="running"' + (ev.status === 'open' ? '' : ' disabled') + '>진행 시작</button>' +
        '<button type="button" class="btn btn--ghost btn--small" data-pb-status="closed"' + (ev.status === 'running' ? '' : ' disabled') + '>마감</button>' +
        '</div>';
      h += '<div class="pb-form pb-form--row"><input type="text" id="pb-prize-label" maxlength="40" placeholder="경품 이름 (아이템 또는 포인트)" value="' + esc(s.form.prize) + '">' +
        '<input type="number" id="pb-prize-point" min="0" step="100" placeholder="포인트 값" value="' + esc(s.form.point) + '">' +
        '<button type="button" class="btn btn--ghost btn--small" data-pb-prize-add="1">경품 추가</button></div>';
      h += prizesHtml();
      h += '<div class="pb-form pb-form--row"><select id="pb-member">' + memberOptions() + '</select>' +
        '<button type="button" class="btn btn--ghost btn--small" data-pb-entry-add="1">참가자 추가</button></div>';
      h += entriesHtml();
      h += '<div class="pb-foot">' +
        '<button type="button" class="btn btn--primary btn--small" data-pb-draw="1"' + (ev.status === 'running' ? '' : ' disabled') + '>다음 뽑기</button>' +
        '<button type="button" class="btn btn--ghost btn--small" data-pb-view="1">참가자 화면 보기</button>' +
        '</div>';
      h += '<h4 class="pb-h4">뽑기 기록</h4>' + stepsHtml();
    }
    h += '<div class="pb-foot"><button type="button" class="btn btn--ghost btn--small" data-pb-back="1">← 참가자 화면</button></div>';
    return h;
  }

  function entriesHtml() {
    var s = S();
    if (!s.entries.length) { return '<p class="pb-empty pb-empty--small">참가자가 없어요</p>'; }
    var editable = s.ev && (s.ev.status === 'draft' || s.ev.status === 'open');
    var h = '<ul class="pb-entries">';
    s.entries.forEach(function (en) {
      h += '<li class="pb-entries__row"><span>' + esc(en.nickname) + '</span>' +
        '<span class="pb-entries__st">' + (en.status === 'won' ? '당첨' : (en.status === 'out' ? '제외' : '대기')) + '</span>' +
        (editable ? '<button type="button" class="pb-x" data-pb-entry-del="' + esc(en.member_id) + '" aria-label="빼기">×</button>' : '') +
        '</li>';
    });
    h += '</ul>';
    return h;
  }

  function memberOptions() {
    var s = S();
    var out = '<option value="">참가자 고르기</option>';
    (s.members || []).forEach(function (m) {
      out += '<option value="' + esc(m.id) + '">' + esc(m.nickname || '') + '</option>';
    });
    return out;
  }

  /* ---------------- 운영진 동작 ---------------- */
  function loadHost() {
    var s = S();
    s.view = 'host';
    s.msg = '';
    render();
    var jobs = [];
    if (typeof api().eventList === 'function') {
      jobs.push(api().eventList().then(function (res) {
        s.events = listOf(res);
        s.payout = !!(res && res.payout_enabled);
      }, function (err) { s.msg = (err && err.message) || '이벤트 목록을 불러오지 못했어요.'; }));
    }
    if (!s.members && typeof api().members === 'function') {
      jobs.push(api().members().then(function (res) { s.members = listOf(res); }, function () { s.members = []; }));
    }
    return Promise.all(jobs).then(function () { render(); });
  }

  function pickHost(id) {
    var s = S();
    s.hostId = id;
    s.ev = null; s.steps = []; s.lastSeq = 0; s.prizes = []; s.entries = [];
    render();
    var fn = api().state;
    if (typeof fn !== 'function') { return Promise.resolve(); }
    return fn(id, 0).then(function (data) { applyState(data, true); render(); },
      function (err) { s.msg = (err && err.message) || '이벤트를 불러오지 못했어요.'; render(); });
  }

  function act(promise, after) {
    var s = S();
    if (s.busy) { return; }
    s.busy = true; s.msg = '';
    render();
    return promise.then(function (res) {
      s.busy = false;
      if (typeof after === 'function') { return after(res); }
      render();
    }, fail);
  }

  function bind() {
    var body = document.getElementById('pb-body');
    if (!body) { return; }
    body.oninput = function (e) {
      var t = e.target;
      if (!t || !t.id) { return; }
      if (t.id === 'pb-new-title') { S().form.title = t.value; }
      else if (t.id === 'pb-new-note') { S().form.note = t.value; }
      else if (t.id === 'pb-prize-label') { S().form.prize = t.value; }
      else if (t.id === 'pb-prize-point') { S().form.point = t.value; }
      else if (t.id === 'pb-member') { S().form.member = t.value; }
    };
    body.onclick = function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-pb-open],[data-pb-back],[data-pb-replay],[data-pb-staff],[data-pb-host],[data-pb-reload],[data-pb-pick],[data-pb-create],[data-pb-status],[data-pb-prize-add],[data-pb-entry-add],[data-pb-entry-del],[data-pb-draw],[data-pb-view]') : null;
      if (!t) { return; }
      var s = S();
      if (t.hasAttribute('data-pb-open')) { openEvent(t.getAttribute('data-pb-open')); return; }
      if (t.hasAttribute('data-pb-back')) { stopPoll(); s.view = 'list'; s.ev = null; s.msg = ''; render(); loadList(); return; }
      if (t.hasAttribute('data-pb-replay')) { replay(); return; }
      if (t.hasAttribute('data-pb-reload')) { loadList(); return; }
      if (t.hasAttribute('data-pb-staff') || t.hasAttribute('data-pb-host')) { loadHost(); return; }
      if (t.hasAttribute('data-pb-view')) { s.view = 'event'; s.replaying = false; render(); if (s.ev && s.ev.status === 'running') { startPoll(); } return; }
      if (t.hasAttribute('data-pb-pick')) { pickHost(t.getAttribute('data-pb-pick')); return; }
      if (t.hasAttribute('data-pb-create')) {
        var title = String(s.form.title || '').trim();
        if (!title) { s.msg = '이벤트 이름을 적어 주세요.'; render(); return; }
        act(api().create(title, s.form.note || ''), function () {
          s.form.title = ''; s.form.note = '';
          return loadHost();
        });
        return;
      }
      if (t.hasAttribute('data-pb-status')) {
        var next = t.getAttribute('data-pb-status');
        if (!s.hostId) { return; }
        act(api().setStatus(s.hostId, next), function () {
          return loadHost().then(function () { return pickHost(s.hostId); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-prize-add')) {
        var label = String(s.form.prize || '').trim();
        if (!s.hostId || !label) { s.msg = '경품 이름을 적어 주세요.'; render(); return; }
        act(api().prizeAdd(s.hostId, label, s.form.point), function () {
          s.form.prize = ''; s.form.point = '';
          return pickHost(s.hostId).then(function () { return loadHost(); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-entry-add')) {
        var sel = document.getElementById('pb-member');
        var mid = s.form.member || (sel && sel.value);
        if (!s.hostId || !mid) { s.msg = '참가자를 골라 주세요.'; render(); return; }
        act(api().entryAdd(s.hostId, mid), function () {
          s.form.member = '';
          return pickHost(s.hostId).then(function () { return loadHost(); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-entry-del')) {
        if (!s.hostId) { return; }
        act(api().entryRemove(s.hostId, t.getAttribute('data-pb-entry-del')), function () {
          return pickHost(s.hostId).then(function () { return loadHost(); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-draw')) {
        if (!s.hostId) { return; }
        act(api().drawNext(s.hostId), function (res) {
          return pickHost(s.hostId).then(function () {
            return loadHost().then(function () {
              var w = res && (res.nickname || res.winner_nickname);
              if (w) { s.msg = '뽑기 완료 · ' + w; }
              render();
            });
          });
        });
        return;
      }
    };
  }

  window.YM_PINBALL = {
    open: open,
    close: close,
    isOpen: function () { var n = document.getElementById(SHEET_ID); return !!(n && !n.hidden); }
  };
})();

/* 🎯 핀볼 이벤트 (12/10 준형 님) — 운영진이 비정기적으로 여는 아이템 당첨 이벤트.
 *  회의실 확정 사항을 그대로 옮겼습니다.
 *   · 라이브는 앱 안 화면(A안). 유튜브 없음. 끝나면 같은 기록을 다시보기로 재생.
 *   · 볼 가격 3,000P, 1인 최대 3개 구매. 그 주 콘텐츠 4종 전부 참석하면 무료 볼 1개 + 참여 포인트 1,000P.
 *   · 볼 1개 = 참가 자리 1개. 볼 가진 사람은 이벤트가 열릴 때 자동 참가.
 *   · 순위는 탈락 서바이벌 — 볼이 하나씩 떨어져 마지막까지 남은 볼이 1등, 그 다음이 2등 … 5등까지.
 *   · 경품은 두 종류: 앱 아이템 교환권(자동 지급) / 도깨비의세계 내부 아이템(운영진이 직접 전달하고 체크).
 *   · 지급 스위치(pinball_settings.payout_enabled)가 꺼져 있으면 기록만 남고 지급은 실행되지 않습니다.
 *  서버: supabase/mig-pinball-01-schema · 02-viewer · 03-balls */
(function () {
  'use strict';

  var SHEET_ID = 'pb-sheet';
  var POLL_MS = 2500;
  var STEP_MS = 1300;
  var st = null;

  function S() {
    if (!st) {
      st = {
        api: null, view: 'list', list: [], payout: false, events: [],
        myBalls: { unused: 0, bought: 0, free: 0, max: 3, price: 3000, balance: 0, unlimited: false },
        buyCount: 1, ev: null, prizes: [], entries: [], steps: [], lastSeq: 0,
        timer: null, replayTimer: null, replaying: false, replayed: false, busy: false, msg: '',
        fsOpen: false, fsReveal: false, pendingDrops: [],
        hostId: null, members: null, shop: null, weekly: null, internal: null, isStaff: false,
        form: { title: '', note: '', start: '', kind: 'item', itemId: '', point: '', pos: 1, member: '', search: '', newInternal: '' }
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
  function kindLabel(k) { return ({ item: '🎟 앱 아이템 교환권', point: '💰 포인트', internal: '🧧 도깨비의세계 아이템' })[k] || k; }
  function kindShort(k) { return ({ item: '앱 아이템', point: '포인트', internal: '게임 아이템' })[k] || k; }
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
    /* v480 (준형 님 12/13 14:35): 도깨비의세계 아이템 목록은 {items:[...]} 로 오는데 이 자리에서 못 읽어
       서버에 저장된 아이템이 화면에서 늘 '아직 목록이 비어 있어요'로 보였다. */
    if (res && Array.isArray(res.items)) { return res.items; }
    return [];
  }
  function api() { return S().api || {}; }
  /* 판 파일(oz/pinball.html)은 브라우저 캐시에 오래 남는다. 배포할 때마다 앱 버전을 주소에 붙여
     새 판 코드를 받게 한다(v399). 화면 위 버전 표시(topbar-ver)를 그대로 쓴다. */
  function ozVer() {
    var el = document.getElementById('topbar-ver');
    var t = el && el.textContent ? String(el.textContent).trim() : '';
    return /^v\d+$/.test(t) ? t : '';
  }
  var MAP_LIST = [
    { name: '울퉁불퉁 기본판', desc: '못·범퍼·돌아가는 막대가 골고루 있는 기본 맵' },
    { name: '범퍼 대폭발', desc: '큰 노란 범퍼 여섯 개가 볼을 펑펑 쳐내요' },
    { name: '바람개비 지옥', desc: '돌아가는 막대 다섯 개가 볼을 휘둘러요' },
    { name: '지그재그 슬라럼', desc: '비스듬한 경사면을 타고 좌우로 튕겨요' },
    { name: '거대 맵 · 카메라 추적', desc: '화면 세 개 높이 판, 카메라가 구슬을 따라가요' }
  ];
  function mapIdxOf(ev) {
    var i = ev && ev.map_idx != null ? parseInt(ev.map_idx, 10) : 0;
    return (isNaN(i) || i < 0 || i > MAP_LIST.length - 1) ? 0 : i;
  }
  /* 6번 맵 화면: 실제 판 그대로(같은 판 페이지)를 6번 자리 위에 겹쳐 띄운다.
     안쪽 내용만 다시 그리는 구조라, 판은 body에 붙여 두고 자리만 옮긴다(다시 그릴 때 판이 다시 열리지 않게). */
  function mountMapPreview() {
    var s = S();
    var body = document.getElementById('pb-body');
    var slot = document.querySelector('[data-pb-map-slot]');
    var fr = document.getElementById('pb-map-prev');
    if (s.view !== 'host' || !body || !slot) {
      if (fr && fr.parentNode) { fr.parentNode.removeChild(fr); }
      return;
    }
    if (!fr) {
      fr = document.createElement('iframe');
      fr.id = 'pb-map-prev';
      fr.className = 'pb-map-prev pb-map-prev--float';
      fr.title = '맵 화면';
      fr.src = ozUrl('staff');
      fr.addEventListener('load', function () { applyMapPreview(true); });
      body.appendChild(fr);
    } else if (fr.parentNode !== body) {
      body.appendChild(fr);
    }
    fr.style.top = slot.offsetTop + 'px';
    fr.style.left = slot.offsetLeft + 'px';
    fr.style.width = slot.offsetWidth + 'px';
    fr.style.height = slot.offsetHeight + 'px';
    applyMapPreview(false);
  }
  /* 6번 화면에 넣을 명단 — 실제 진행 때와 같은 참가 볼(사람별 번호·개수) */
  function previewRoster() {
    var s = S(), noMap = entryNoMap(), byNo = {}, order = [];
    (s.entries || []).forEach(function (en) {
      var no = noMap[en.entry_id] || 0;
      if (!no) { return; }
      if (!byNo[no]) { byNo[no] = { num: no, name: en.nickname || '', count: 0 }; order.push(no); }
      byNo[no].count += 1;
    });
    return order.map(function (n) { return byNo[n]; });
  }
  function applyMapPreview(force) {
    var s = S();
    var fr = document.getElementById('pb-map-prev');
    var w = fr && fr.contentWindow;
    if (!w || !w.YM_OZ_PAGE || !w.YM_OZ_PAGE.setMap) { return; }
    var want = mapIdxOf(s.ev);
    var now = w.YM_OZ_PAGE.mapIndex ? w.YM_OZ_PAGE.mapIndex() : null;
    if (!force && now === want && s.prevRosterDone) { return; }
    /* 6번 화면은 실제 판 그대로 — 이 방의 참가 볼을 그대로 넣고 그 맵으로 세팅한다 */
    if (w.YM_OZ_PAGE.setRoster) { w.YM_OZ_PAGE.setRoster(previewRoster(), 0); }
    if (w.YM_OZ_PAGE.setAppState) { w.YM_OZ_PAGE.setAppState({ status: 'open' }); }
    w.YM_OZ_PAGE.setMap(want);
    s.prevRosterDone = true;
  }
  function ozUrl(mode) {
    var v = ozVer();
    return './oz/pinball.html' + (mode ? ('?mode=' + mode) : '?') + (v ? ((mode ? '&' : '') + 'v=' + v) : '');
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
    node.addEventListener('click', function (e) {
      if (e.target === node) { close(); return; }
      if (e.target && e.target.closest && e.target.closest('[data-sheet-close]')) { close(); }
    });
    return node;
  }

  /* 🚪 문파원 접근 잠금 (12/10 19:30 준형 님) — 확인 전까지 운영진만.
     서버 스위치(private.pinball_settings.member_access)가 켜지면 문파원에게도 열립니다. */
  var gateOpen = null;   /* null = 아직 모름, true = 문파원에게 열림 */
  function staffNow() {
    try { return !!(api().isStaff && api().isStaff()); } catch (e) { return false; }
  }
  /* 서버가 운영진 조작을 받아 주는 계정인지(admin·officer). ai_admin은 화면만 볼 수 있다. */
  function canOperate() {
    try { return !!(api().canOperate && api().canOperate()); } catch (e) { return false; }
  }
  function applyEntry(show) {
    var n = document.getElementById('pb-entry');
    if (n) { n.hidden = !show; }
  }
  function gate(force) {
    if (staffNow()) { applyEntry(true); return Promise.resolve(true); }
    if (!force && gateOpen === true) { applyEntry(true); return Promise.resolve(true); }
    var fn = api().list;
    if (typeof fn !== 'function') { applyEntry(false); return Promise.resolve(false); }
    return fn().then(function (res) {
      gateOpen = !!(res && res.member_access);
      applyEntry(gateOpen);
      return gateOpen;
    }, function () { gateOpen = false; applyEntry(false); return false; });
  }
  function openNow() {
    var s = S();
    ensureSheet().hidden = false;
    render();
    return loadList();
  }

  function open(opts) {
    opts = opts || {};
    var s = S();
    s.api = opts.api || s.api;
    s.view = 'list';
    s.msg = '';
    if (staffNow()) { return openNow(); }
    var fn = api().list;
    if (typeof fn !== 'function') { return openNow(); }
    return fn().then(function (res) {
      gateOpen = !!(res && res.member_access);
      applyEntry(gateOpen);
      if (!gateOpen) { return false; }   /* 잠금 중 — 문파원에게는 화면을 열지 않음 */
      return openNow();
    }, function () { gateOpen = false; applyEntry(false); return false; });
  }

  /* 🧪 시뮬레이션 (12/10 23:49 준형 님) — 오즈가 만든 판 페이지를 그대로 우리 앱 안에서 엽니다.
     운영진 화면에서만 열리고, 서버에는 아무것도 쓰지 않습니다(참가·포인트·지급·기록 없음). */
  function openSim() {
    if (!staffNow()) { return; }
    var node = document.getElementById('pb-sim');
    if (node && node.parentNode) { node.parentNode.removeChild(node); node = null; }
    node = document.createElement('div');
    node.id = 'pb-sim';
    node.className = 'pb-sim-overlay';
    node.innerHTML = '<div class="pb-sim-overlay__bar"><b>🧪 핀볼 시뮬레이션</b>' +
      '<span class="pb-sim-overlay__note">기록에 남지 않아요 · 포인트·지급 없음</span>' +
      '<button type="button" class="pb-sim-overlay__x" data-pb-sim-close="1" aria-label="닫기">×</button></div>' +
      '<iframe class="pb-sim-overlay__frame" src="' + ozUrl('') + '" title="핀볼 시뮬레이션"></iframe>';
    document.body.appendChild(node);
    node.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('[data-pb-sim-close]')) { closeSim(); }
    });
  }
  function closeSim() {
    var node = document.getElementById('pb-sim');
    if (node && node.parentNode) { node.parentNode.removeChild(node); }
  }

  function close() {
    var s = S();
    if (s.timer) { window.clearInterval(s.timer); s.timer = null; }
    if (s.replayTimer) { window.clearTimeout(s.replayTimer); s.replayTimer = null; }
    s.replaying = false;
    var node = document.getElementById(SHEET_ID);
    if (node) { node.hidden = true; }
  }

  function fail(err) {
    S().busy = false;
    S().msg = (err && err.message) ? err.message : '잠시 뒤 다시 시도해 주세요.';
    render();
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

  /* ---------------- 목록 + 내 볼 ---------------- */
  function loadList() {
    var s = S();
    var fn = api().list;
    if (typeof fn !== 'function') { return Promise.resolve(); }
    return fn().then(function (res) {
      s.list = listOf(res);
      s.payout = !!(res && res.payout_enabled);
      s.isStaff = !!(res && res.is_staff);
      if (res && res.my_balls != null) { s.myBalls.unused = Number(res.my_balls) || 0; }
      if (res && res.unlimited != null) { s.myBalls.unlimited = !!res.unlimited; }
      if (res && res.ball_price) { s.myBalls.price = Number(res.ball_price); }
      if (res && res.ball_max) { s.myBalls.max = Number(res.ball_max); }
      if (s.view === 'list') { render(); }
      return loadMyBalls();
    }, function (err) {
      s.list = [];
      s.msg = (err && err.message) || '목록을 불러오지 못했어요.';
      if (s.view === 'list') { render(); }
    });
  }

  function loadMyBalls() {
    var s = S();
    var fn = api().myBalls;
    if (typeof fn !== 'function') { return Promise.resolve(); }
    return fn().then(function (res) {
      if (res && typeof res === 'object') {
        s.myBalls = {
          unused: Number(res.unused) || 0, bought: Number(res.bought) || 0,
          free: Number(res.free) || 0, max: Number(res.max) || 3,
          price: Number(res.price) || 3000, balance: Number(res.balance) || 0,
          unlimited: !!res.unlimited
        };
        if (s.view === 'list') { render(); }
      }
    }, function () { /* 볼 정보 실패는 조용히 */ });
  }

  var RULES = '<div class="pb-rules">' +
    '<span class="pb-rules__line">🔴 <b>라이브</b>로 진행 상황이 그대로 보여요 · 누구나 볼 수 있고, 끝난 뒤 <b>다시보기</b>로 같은 화면을 다시 볼 수 있어요</span>' +
    '<span class="pb-rules__line">⚪ 볼 <b>1개 = 자리 1개</b>. 볼이 하나씩 떨어져 나가고 <b>마지막까지 남은 볼이 1등</b>, 그 다음이 2등 … 5등까지예요</span>' +
    '<span class="pb-rules__line">🎁 경품은 <b>앱 아이템 교환권</b> 또는 <b>도깨비의세계 아이템</b>이에요. 이미 가진 아이템이 걸리면 그 아이템 <b>상점가 100%를 포인트</b>로 받아요</span>' +
    '<span class="pb-rules__line">📜 뽑기 한 번 한 번이 서버에 순서대로 남고, 끝나면 추첨 시드가 공개돼요</span>' +
    '</div>';

  function ballsHtml() {
    var s = S();
    var b = s.myBalls;
    var canBuy = Math.max(0, b.max - b.bought);
    var unl = !!b.unlimited;
    var h = '<div class="pb-balls">' +
      '<div class="pb-balls__top"><b>내 볼 ' + num(b.unused) + '개</b>' +
      '<span class="pb-balls__sub">' + (unl
        ? '<b class="pb-unl">실험 기간 · 무제한</b> · 포인트 차감 없이 계속 받을 수 있어요'
        : ('살 수 있는 볼 ' + num(canBuy) + '개 · 1개 ' + num(b.price) + 'P · 보유 ' + num(b.balance) + 'P')) + '</span></div>' +
      '<div class="pb-balls__row">';
    if (unl || canBuy > 0) {
      h += '<select id="pb-buy-count" class="pb-select">';
      for (var i = 1; i <= (unl ? 10 : canBuy); i++) { h += '<option value="' + i + '">' + i + '개</option>'; }
      h += '</select><button type="button" class="btn btn--primary btn--small" data-pb-buy="1">' + (unl ? '볼 받기' : '볼 사기') + '</button>';
    } else {
      h += '<span class="pb-balls__full">볼은 최대 ' + num(b.max) + '개까지 살 수 있어요</span>';
    }
    h += '</div>' +
      '<p class="pb-balls__note">그 주 콘텐츠 4종을 전부 참석하면 무료 볼 1개와 참여 포인트 1,000P를 받아요 (수요일 주간보고 정리 때)</p>' +
      '</div>';
    return h;
  }

  function listHtml() {
    var s = S();
    var h = RULES + ballsHtml();
    if (s.msg) { h += '<p class="pb-msg">' + esc(s.msg) + '</p>'; }
    if (s.recNote && s.recNote !== s.msg) { h += '<p class="pb-note pb-note--warn">' + esc(s.recNote) + '</p>'; }
    if (!s.list.length) {
      h += '<div class="pb-empty">지금 열린 핀볼 이벤트가 없어요<br><span>운영진이 이벤트를 열면 여기에 보여요</span></div>';
    } else {
      h += '<ul class="pb-events">';
      s.list.forEach(function (ev) {
        h += '<li class="pb-events__row"><button type="button" class="pb-events__btn" data-pb-open="' + esc(ev.id) + '">' +
          '<span class="pb-events__top"><b>' + esc(ev.title) + '</b><span class="pb-badge pb-badge--' + esc(ev.status) + '">' + esc(stLabel(ev.status)) + '</span></span>' +
          '<span class="pb-events__meta">경품 ' + num(ev.prize_drawn) + '/' + num(ev.prize_total) + ' · 참가 볼 ' + num(ev.participants) + '개' +
          (ev.me_entered ? ' · 나도 참가' : '') + '</span></button></li>';
      });
      h += '</ul>';
    }
    h += '<div class="pb-foot">' + (s.isStaff ? '<button type="button" class="btn btn--ghost btn--small" data-pb-staff="1">🛠 운영진 화면</button>' : '') +
      '<button type="button" class="btn btn--ghost btn--small" data-pb-reload="1">새로고침</button></div>';
    return h;
  }

  /* v440: 판 화면에서도 버전과 화면 살아 있음을 볼 수 있게 (준형 님 폰이 어느 버전인지 확인용) */
  function verText() {
    var el = document.getElementById('topbar-ver');
    var t = el && el.textContent ? String(el.textContent).trim() : '';
    return /^v\d+$/.test(t) ? t : '';
  }
  /* v481 (준형님 12/13 14:43): 위쪽 배지는 '지금 무엇을 보고 있는지' 하나만 보여야 한다.
     · 재생 중이면 '다시보기', 진행 중이면 '라이브', 그 밖에는 상태 배지(참가자 모집·마감).
     예전에는 화면을 열 때 한 번만 그려서, 라이브 중 다시보기를 누르면 '라이브'와 '다시보기'가 함께 떴고,
     예약 시작으로 상태가 바뀌어도 배지가 따라오지 않았다(1초마다 다시 맞춘다). */
  function fsLiveHtml() {
    var s = S(), ev = s.ev || {};
    var playing = !!s.replayPlaying;
    if (!playing) {
      try {
        var fr = document.getElementById('pb-fs-oz');
        var w = fr && fr.contentWindow;
        playing = !!(w && w.YM_OZ_PAGE && w.YM_OZ_PAGE.replayState && w.YM_OZ_PAGE.replayState().playing);
      } catch (e) { playing = false; }
    }
    if (playing) { return '<span class="pb-live pb-live--replay" id="pb-fs-live-replay">다시보기</span>'; }
    if (ev.status === 'running') { return '<span class="pb-live"><i></i>라이브</span>'; }
    return '<span class="pb-badge pb-badge--' + esc(ev.status || '') + '">' + esc(stLabel(ev.status)) + '</span>';
  }
  function fsLivePaint() {
    var box = document.getElementById('pb-fs-live');
    if (!box) { return; }
    var html = fsLiveHtml();
    if (box.getAttribute('data-live') === html) { return; }
    box.setAttribute('data-live', html);
    box.innerHTML = html;
  }

  function fsLiveBadge() {
    fsLivePaint();
    var fv = document.getElementById('pb-fs-ver');
    if (!fv) { return; }
    var fr = document.getElementById('pb-fs-oz');
    var fps = 0;
    try {
      var w = fr && fr.contentWindow;
      fps = (w && w.YM_OZ_PAGE && w.YM_OZ_PAGE.fps) ? Number(w.YM_OZ_PAGE.fps()) || 0 : 0;
    } catch (e) { fps = 0; }
    fv.textContent = verText() + (fps > 0 ? (' · 화면 ' + fps + 'fps') : ' · 화면 멈춤');
    if (fps > 0) { fv.classList.remove('is-still'); } else { fv.classList.add('is-still'); }
  }

  /* v448 준형 님 — 다시보기를 누르기 전에는 등수를 가리고, 재생 중에는 그때까지 골인한 볼만 보여 준다 */
  function revealStage() {
    var s = S(), ev = s.ev || {};
    if (ev.status === 'running' || ev.status === 'open' || ev.status === 'draft') { return 'live'; }
    if (ranksPending(ev)) { return 'pending'; }
    if (s.replayDone) { return 'all'; }
    if (s.replayPlaying) { return 'partial'; }
    return 'none';
  }
  function finishedKeySet() {
    var set = {};
    try {
      var fr = document.getElementById('pb-fs-oz');
      var w = fr && fr.contentWindow;
      var keys = (w && w.YM_OZ_PAGE && w.YM_OZ_PAGE.finishedKeys) ? w.YM_OZ_PAGE.finishedKeys() : [];
      for (var i = 0; i < keys.length; i++) { set[keys[i]] = 1; }
    } catch (e) {}
    return set;
  }

  /* v439: 마감은 즉시, 등수는 서버가 뒤에서 계산한다 — 계산이 끝날 때까지 '등수 계산 중' */
  function ranksPending(ev) {
    return !!(ev && ev.status === 'closed' && (ev.ranks_state === 'pending' || ev.ranks_state === 'none'));
  }

  /* ---------------- 이벤트(라이브 · 다시보기) ---------------- */
  function openEvent(id) {
    var s = S();
    s.view = 'event';
    s.pendingId = id;
    s.ev = null; s.steps = []; s.prizes = []; s.entries = []; s.lastSeq = 0;
    s.replaying = false; s.replayed = false; s.msg = ''; s.recNote = '';
    s.replayPlaying = false; s.replayDone = false;
    if (canOperate()) { s.hostId = id; }   /* v392: 라이브 화면에서 바로 조작하려면 필요 */
    stopRecUpload(); s.recSeq = 0; s.recDone = false; s.recFlushed = false;
    render();
    var p = refreshEvent(0);
    /* v412: 방에 들어가면 판이 화면을 채운다(미니게임처럼 판만). 자세한 내용은 ✕ 작게 보기로 연다. */
    if (p && p.then) {
      return p.then(function (r) { if (S().ev && (S().entries || []).length) { openFs(); } return r; });
    }
    return p;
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
      playPendingDrop();
      fsPlayPending();
      if (s.fsOpen) { fsPaint(); }
      /* v471: 모집 중(open)에도 상태를 확인한다 — 예약 시작이 화면에 바로 보이도록 */
      if (s.ev && (s.ev.status === 'open' || s.ev.status === 'running' || ranksPending(s.ev))) { startPoll(); } else { stopPoll(); }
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
    if (data.my_balls && typeof data.my_balls === 'object') {
      s.myBalls.unused = Number(data.my_balls.unused) || 0;
      s.myBalls.inEvent = Number(data.my_balls.in_event) || 0;
      s.myBalls.max = Number(data.my_balls.max) || s.myBalls.max;
      s.myBalls.price = Number(data.my_balls.price) || s.myBalls.price;
      s.myBalls.balance = Number(data.my_balls.balance) || 0;
      if (data.my_balls.unlimited != null) { s.myBalls.unlimited = !!data.my_balls.unlimited; }
    }
    var incoming = Array.isArray(data.steps) ? data.steps : [];
    if (fresh) { s.steps = []; }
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
    /* 볼 떨어지는 장면은 새로 그린 뒤에 재생해야 화면에 남는다 (그리기 전에 쏘면 지워짐) */
    s.pendingDrop = null;
    s.pendingDrops = [];
    if (!fresh && added.length) {
      for (i = 0; i < added.length; i++) {
        if (added[i].kind === 'drop') { s.pendingDrop = added[i]; s.pendingDrops.push(added[i]); }
      }
    }
  }

  /* 큰 화면: 한 번에 떨어지는 볼들을 함께 재생 */
  function fsPlayPending() {
    var s = S();
    if (!s.fsOpen || !s.pendingDrops || !s.pendingDrops.length) { return; }
    var batch = s.pendingDrops.slice();
    s.pendingDrops = [];
    fsDrop(batch);
  }

  /* 그리기가 끝난 다음에 부르는 볼 떨어뜨리기 */
  function playPendingDrop() {
    var s = S();
    if (!s.pendingDrop || s.view !== 'event') { return; }
    var step = s.pendingDrop;
    s.pendingDrop = null;
    dropBall(step);
  }

  /* v473: 예약 시작으로 상태가 '진행 중'으로 바뀌면 판도 실제로 떨어뜨린다.
     예전에는 판이 새로 붙을 때만 자동 낙하를 걸어서, 화면을 켜 둔 채 예약 시작되면
     판이 멈춰 있었고 기록도 시작되지 않았다(맵3·5 확인 중 발견). */
  function autoDropIfRunning() {
    var s = S();
    if (!s.ev || s.ev.status !== 'running' || s.replaying) { return; }
    if (s.autoDropped === s.ev.id) { return; }
    var fr = document.getElementById('pb-fs-oz') || document.getElementById('pb-oz-frame');
    var w = fr && fr.contentWindow;
    if (!w || !w.YM_OZ_PAGE || !w.YM_OZ_PAGE.dropAll) { return; }
    try {
      if (w.YM_OZ_PAGE.isRunning && w.YM_OZ_PAGE.isRunning()) { s.autoDropped = s.ev.id; return; }
      s.autoDropped = s.ev.id;
      w.YM_OZ_PAGE.dropAll();
      recEnsureStarted();
    } catch (e) { /* 판이 아직 준비 안 됐으면 다음 주기에 다시 */ }
  }

  function startPoll() {
    var s = S();
    if (s.timer || s.replaying) { return; }
    s.timer = window.setInterval(function () {
      if (S().replaying) { return; }
      /* v575: 화면이 백그라운드면 상태 폴링을 건너뜁니다. 돌아오면 아래 visibilitychange가 한 번 따라잡습니다. */
      if (typeof document !== 'undefined' && document.hidden) { return; }
      var fn = api().state;
      if (typeof fn !== 'function' || !S().ev) { return; }
      fn(S().ev.id, S().lastSeq).then(function (data) {
        var before = (S().ev && S().ev.status) || '';
        var incoming = (data && data.steps) || [];
        applyState(data, false);
        var after = (S().ev && S().ev.status) || '';
        var flipped = before !== after;
        if (flipped && after === 'running') {
          /* v471: 예약 시작이 화면에 바로 보이게 */
          S().msg = '시작 시간이 되어 판이 시작됐어요. 볼이 떨어지고 있어요.';
        }
        if ((incoming.length || flipped) && S().view === 'event') { render(); }
        if (flipped && S().view === 'host') { render(); }
        autoDropIfRunning();
        if (after === 'closed' && !ranksPending(S().ev)) { stopPoll(); if (S().view === 'event') { render(); } }
        playPendingDrop();
        fsPlayPending();
        if (S().fsOpen) { fsPaint(); }
      }, function () { /* 폴링 실패는 다음 주기에 */ });
    }, POLL_MS);
  }
  /* v575: 앱으로 돌아오면 상태 폴링을 한 번만 즉시 돌려 따라잡습니다 */
  if (typeof document !== 'undefined' && !window.__pbVisBound) {
    window.__pbVisBound = true;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { return; }
      var st2 = S();
      if (!st2.timer || st2.replaying) { return; }
      var fn = api().state;
      if (typeof fn !== 'function' || !st2.ev) { return; }
      fn(st2.ev.id, st2.lastSeq).then(function (data) { applyState(data, false); if (st2.view === 'event' || st2.view === 'host') { render(); } }, function () {});
    });
  }
  function stopPoll() {
    var s = S();
    if (s.timer) { window.clearInterval(s.timer); s.timer = null; }
  }

  /* 볼 하나가 떨어지는 장면 — 장애물에 부딪히며 튕겨 내려온다 */
  function dropBall(step) {
    var board = document.getElementById('pb-board');
    var ball = document.getElementById('pb-ball');
    if (!board || !ball || !step) { return; }
    var ballId = (step.payload && step.payload.ball) || '';
    var lane = board.querySelector('[data-ball="' + ballId + '"]');
    if (!lane && step.member_key) { lane = board.querySelector('[data-mid="' + step.member_key + '"]'); }
    if (!lane) { return; }
    var lanes = board.querySelectorAll('.pb-lane');
    for (var j = 0; j < lanes.length; j++) { lanes[j].classList.remove('is-hit'); }
    var pegs = board.querySelectorAll('.pb-peg');
    for (j = 0; j < pegs.length; j++) { pegs[j].classList.remove('is-hit'); }

    var w = board.clientWidth;
    var startX = w / 2 - ball.offsetWidth / 2;
    var startY = 2;
    var tx = lane.offsetLeft + lane.offsetWidth / 2 - ball.offsetWidth / 2;
    var ty = lane.offsetTop + lane.offsetHeight / 2 - ball.offsetHeight / 2;

    var N = 9, kf = [], i;
    for (i = 0; i <= N; i++) {
      var p = i / N;
      var y = startY + (ty - startY) * p;
      var x = startX + (tx - startX) * p;
      if (i > 0 && i < N) {
        var swing = (i % 2 ? 1 : -1) * (26 + (i * 11) % 18);
        x = Math.max(0, Math.min(w - ball.offsetWidth, x + swing));
        if (i === 3 || i === 6) { y = Math.max(6, y - 11); }
      }
      kf.push({ left: x + 'px', top: y + 'px', offset: p });
    }
    var DUR = 1250;
    for (i = 1; i < N; i++) {
      (function (idx) {
        var px = parseFloat(kf[idx].left), py = parseFloat(kf[idx].top);
        var best = null, bd = 1e9;
        for (var q = 0; q < pegs.length; q++) {
          var d = Math.abs(pegs[q].offsetLeft - px - 7) + Math.abs(pegs[q].offsetTop - py - 7);
          if (d < bd) { bd = d; best = pegs[q]; }
        }
        if (!best || bd > 46) { return; }
        window.setTimeout(function () { best.classList.add('is-hit'); }, 40 + (idx / N) * DUR);
      })(i);
    }

    ball.style.transition = 'none';
    ball.classList.remove('is-idle');
    if (typeof ball.animate === 'function') {
      try { ball.animate(kf, { duration: DUR, easing: 'linear', fill: 'forwards' }); } catch (e) { /* 무시 */ }
    }
    window.setTimeout(function () {
      ball.style.left = kf[N].left;
      ball.style.top = kf[N].top;
      lane.classList.add('is-hit');
      lane.classList.add('is-out');
      if (lane.scrollIntoView) { try { lane.scrollIntoView({ block: 'nearest' }); } catch (e) { /* 무시 */ } }
    }, DUR);
  }

  function rankMap() {
    var s = S();
    var map = {};
    s.entries.forEach(function (en) { if (en.rank) { map[en.entry_id] = en.rank; } });
    return map;
  }

  /* 장애물·범퍼 판 (핀볼식). 위치는 항상 같게 고정한다. */
  var PEGS = [
    { l: 14, t: 10, k: 0 }, { l: 38, t: 6, k: 0 }, { l: 62, t: 12, k: 0 }, { l: 86, t: 7, k: 0 },
    { l: 24, t: 32, k: 0 }, { l: 50, t: 28, k: 1 }, { l: 76, t: 34, k: 0 },
    { l: 12, t: 56, k: 0 }, { l: 36, t: 52, k: 0 }, { l: 64, t: 58, k: 0 }, { l: 88, t: 52, k: 0 },
    { l: 28, t: 78, k: 0 }, { l: 50, t: 82, k: 1 }, { l: 72, t: 76, k: 0 }
  ];
  function pegsHtml() {
    var h = '<div class="pb-pegs" aria-hidden="true">';
    for (var i = 0; i < PEGS.length; i++) {
      h += '<i class="pb-peg' + (PEGS[i].k ? ' pb-peg--bump' : '') + '" style="left:' + PEGS[i].l + '%;top:' + PEGS[i].t + '%"></i>';
    }
    return h + '</div>';
  }

  /* 12/10 준형 님 — 번호는 참가 신청 순서대로. 한 사람이 볼을 여러 개 가지면 같은 번호를 쓴다 */
  /* 12/11 준형 님 — 번호는 이벤트 신청 순서가 아니라 문파원 개인에게 붙은 고정 번호(1~99).
     서버(pinball_state entries[].no)가 내려준 값을 쓰고, 없으면 예전처럼 신청 순서로 채운다. */
  function entryNoMap() {
    /* v480: 번호가 없는 참가자(예: 번호를 받지 않는 AI 계정)에게 화면이 임시 번호를 붙일 때
       1번부터 세면 실제 문파원 번호와 겹쳐 '4번'이 두 명으로 보였다. 임시 번호는 51번부터 준다. */
    var s = S(), map = {}, byMember = {}, next = 50;
    s.entries.forEach(function (en) {
      var key = en.member_key || en.entry_id;
      if (!(key in byMember)) { next += 1; byMember[key] = next; }
      map[en.entry_id] = en.no ? Number(en.no) : byMember[key];
    });
    return map;
  }

  /* 내 고정 번호 — 서버 my_no(문파원 개인 번호) 우선, 없으면 내 볼의 번호에서 */
  function myNo() {
    var s = S();
    if (s.ev && s.ev.my_no) { return Number(s.ev.my_no); }
    var mine = (s.entries || []).filter(function (en) { return en.mine; })[0];
    return mine && mine.no ? Number(mine.no) : 0;
  }

  /* 12/10 준형 님 — 판 위 패널: 내 볼이 몇 개이고 몇 개 남았는지, 공개 뒤에는 당첨 등수 범위 */
  function myBallsHtml() {
    var s = S();
    var mine = s.entries.filter(function (en) { return en.mine; });
    if (!mine.length) { return ''; }
    var left = 0, ranks = [];
    mine.forEach(function (en) {
      if (en.rank) { ranks.push(en.rank); }
      else if (en.status !== 'out') { left += 1; }
    });
    ranks.sort(function (a, b) { return a - b; });
    var reveal = !!(s.ev && s.ev.status === 'closed');
    var tail = '남은 볼 ' + num(left) + '개';
    if (reveal && ranks.length) {
      tail += ' · 당첨 등수 ' + (ranks[0] === ranks[ranks.length - 1]
        ? num(ranks[0]) + '등'
        : num(ranks[0]) + '~' + num(ranks[ranks.length - 1]) + '등');
    }
    var no = myNo();
    return '<div class="pb-my">' + (no ? '<b class="pb-my__no">내 번호 ' + num(no) + '번</b><span class="pb-my__sep">·</span>' : '') +
      '<b>내 볼 ' + num(mine.length) + '개</b><span>' + tail + '</span></div>';
  }

  function boardHtml() {
    var s = S();
    var h = '<div class="pb-board" id="pb-board">' + pegsHtml() +
      '<div class="pb-ball is-idle" id="pb-ball"></div><ul class="pb-lanes">';
    if (!s.entries.length) {
      h += '<li class="pb-lanes__empty">아직 참가 볼이 없어요</li>';
    } else {
      var noMap = entryNoMap();
      var perNo = {};   /* 같은 번호(사람)가 몇 개인지 */
      s.entries.forEach(function (en) { var k = noMap[en.entry_id]; perNo[k] = (perNo[k] || 0) + 1; });
      var seenNo = {};
      s.entries.forEach(function (en, i) {
        var no = noMap[en.entry_id] || (i + 1);
        var cls = 'pb-lane';
        if (en.status === 'out') { cls += ' is-out'; }
        if (en.rank) { cls += ' is-won'; }
        if (en.mine) { cls += ' is-mine'; }
        var cnt = perNo[no] || 1;
        var showCnt = cnt > 1 && !seenNo[no];
        seenNo[no] = true;
        h += '<li class="' + cls + '" data-mid="' + esc(en.member_key) + '" data-ball="' + esc(en.ball || '') + '">' +
          '<span class="pb-lane__no">' + (en.rank ? ('👑' + en.rank) : no) + '</span>' +
          '<span class="pb-lane__name">' + esc(en.nickname) + '</span>' +
          (showCnt ? '<span class="pb-lane__cnt">×' + cnt + '</span>' : '') +
          (en.status === 'out' ? '<span class="pb-lane__out">떨어짐</span>' : '') +
          '</li>';
      });
    }
    h += '</ul></div>';
    return h;
  }

  /* 12/10 준형 님 — 오즈가 준 링크 페이지의 판으로 교체. 번호·이름표·내 볼 강조·도착 순서는 그 판 위에 얹는다. */
  function boardCanvasHtml() {
    /* 12/11 준형 님 — 문파원 화면은 오즈 페이지를 보기 전용(mode=member)으로 그대로 넣는다.
       운영진은 기존 캔버스 판을 그대로 쓴다. */
    var s = S();
    var ev = s.ev || {};
    var started = ev.status === 'running' || ev.status === 'closed';
    if (!started && !(s.entries || []).length) {
      return '<div class="pb-board2 pb-board2--empty"><p class="pb-empty pb-empty--small">' +
        '아직 참가자가 없어요<br><span>볼을 가진 문파원이 참가하면 판이 열려요</span></p></div>';
    }
    /* 판 자리만 만들어 둔다. iframe은 placeOzFrame이 body에 한 번만 붙여서 재사용한다
       (자리마다 iframe을 새로 만들면 같은 id가 둘이 되어 명단이 엉뚱한 판에 들어간다). */
    return '<div class="pb-board2 pb-board2--oz"></div>';
  }

  function arriveHtml() {
    var s = S();
    var list = s.boardArrived || [];
    var closed = (s.ev || {}).status === 'closed';
    /* 마감된 이벤트에서는 '실시간/아직 도착한 볼이 없어요' 같은 진행 중 문구를 쓰지 않는다 */
    var h = '<div class="pb-arrive"><h4 class="pb-h4 pb-h4--tight">' + (closed ? '도착 순서' : '실시간 도착') + '</h4>';
    if (!list.length) {
      h += '<p class="pb-empty pb-empty--small" id="pb-arrive-empty">' +
        (closed ? '마감된 이벤트예요' : '아직 도착한 볼이 없어요') + '</p>';
    } else {
      h += '<ol class="pb-arrive__list" id="pb-arrive-list">';
      list.forEach(function (row, i) {
        h += '<li><span class="pb-arrive__no">' + num(i + 1) + '</span>' +
          '<b>' + num(row.no) + '번</b> ' + esc(row.name) + '</li>';
      });
      h += '</ol>';
    }
    return h + '</div>';
  }

  function stopBoard() {
    var s = S();
    if (s.board && s.board.stop) { s.board.stop(); }
    s.board = null;
  }

  /* 문파원 화면: 오즈 페이지(같은 출처 iframe)에 번호·이름·볼 개수와 내 번호를 넣는다 */
  /* v427: 판이 폰 화면 높이에 다 들어오게 — 오즈 페이지(같은 출처 iframe)를 남은 높이에 맞춰 줄인다.
     판 아래 등수·경품이 붙으면서 판이 잘리던 문제(아래 FINISH·플리퍼가 화면 밖으로 나감) 고침 */
  function fitFsFrame() {
    var fr = document.getElementById('pb-fs-oz');
    if (!fr) { return; }
    var doc = null;
    try { doc = fr.contentDocument; } catch (e) { doc = null; }
    if (!doc || !doc.body) { return; }
    var de = doc.documentElement;
    de.style.zoom = '';
    var avail = fr.clientHeight;
    var need = Math.max(de.scrollHeight || 0, doc.body.scrollHeight || 0);
    if (!avail || !need || need <= avail + 2) { return; }
    var k = Math.max(0.55, Math.floor((avail / need) * 1000) / 1000);
    de.style.zoom = String(k);
    /* 줌을 걸면 글자·캔버스 높이가 조금 달라진다 — 한 번 더 맞춘다 */
    var avail2 = fr.clientHeight / k;
    var need2 = Math.max(de.scrollHeight || 0, doc.body.scrollHeight || 0);
    if (need2 > avail2 + 2) {
      k = Math.max(0.5, Math.floor(k * (avail2 / need2) * 1000) / 1000);
      de.style.zoom = String(k);
    }
  }

  /* 크게 보기 — 문파원 시점: 오즈 페이지를 전체 화면으로 띄우고 명단만 넘긴다 */
  function mountFsOz() {
    var s = S();
    var fr = document.getElementById('pb-fs-oz');
    if (!fr) { return; }
    var push = function () {
      try {
        var w = fr.contentWindow;
        if (!w || !w.YM_OZ_PAGE) { return false; }
        /* 판이 이미 떨어지는 중이면 명단을 다시 넣지 않는다 (처음부터 다시 시작하면 안 됨) */
        if (w.YM_OZ_PAGE.isRunning && w.YM_OZ_PAGE.isRunning()) { return true; }
        var noMap = entryNoMap(), byNo = {}, order = [];
        (s.entries || []).forEach(function (en) {
          var no = noMap[en.entry_id] || 0;
          if (!no) { return; }
          if (!byNo[no]) { byNo[no] = { num: no, name: en.nickname || '', count: 0 }; order.push(no); }
          byNo[no].count += 1;
        });
        var list = order.map(function (n) { return byNo[n]; });
        var key = JSON.stringify(list);
        if (key !== fr.getAttribute('data-roster')) {
          fr.setAttribute('data-roster', key);
          w.YM_OZ_PAGE.setRoster(list, myNo());
        } else if (myNo()) {
          w.YM_OZ_PAGE.setMyNo(myNo());
        }
        if (!s.replaying && !s.replayed && w.YM_OZ_PAGE.setAppState) { w.YM_OZ_PAGE.setAppState({ status: (s.ev || {}).status || '' }); }
        /* v461: 같은 판에서 판이 다시 뜰 때 볼을 또 떨어뜨리지 않는다(끝난 판이 처음부터 다시 도는 문제) */
        if ((s.ev || {}).status === 'running' && w.YM_OZ_PAGE.dropAll && s.autoDropped !== (s.ev || {}).id) {
          s.autoDropped = (s.ev || {}).id;
          w.YM_OZ_PAGE.dropAll();
        }
        return true;
      } catch (e) { return false; }
    };
    var tries = 0;
    var kick = function () {
      if (!document.getElementById('pb-fs-oz')) { return; }
      if (push()) {
        window.setTimeout(fitFsFrame, 150);
        window.setTimeout(fitFsFrame, 1200);
        return;
      }
      tries += 1;
      if (tries < 30) { window.setTimeout(kick, 400); }
    };
    fr.addEventListener('load', kick);
    kick();
  }

  /* 오즈 판을 이벤트 화면의 판 자리 위에 겹쳐 놓는다 */
  function placeOzFrame(body, fr) {
    var slot = body.querySelector('.pb-board2--oz');
    if (!slot) { return; }
    if (!fr) {
      fr = document.createElement('iframe');
      fr.id = 'pb-oz-frame';
      fr.className = 'pb-oz-frame pb-oz-frame--float';
      fr.title = '핀볼 판';
      body.appendChild(fr);
    } else if (fr.parentNode !== body) {
      body.appendChild(fr);
    }
    var want = staffNow() ? ozUrl('staff') : ozUrl('member');
    if (fr.getAttribute('data-mode') !== want) { fr.setAttribute('data-mode', want); fr.src = want; }
    fr.style.top = slot.offsetTop + 'px';
    fr.style.left = slot.offsetLeft + 'px';
    fr.style.width = slot.offsetWidth + 'px';
    fr.style.height = slot.offsetHeight + 'px';
    mountOzFrame();
  }

  function mountOzFrame() {
    var s = S();
    var fr = document.getElementById('pb-oz-frame');
    if (!fr || s.view !== 'event') { return; }
    var gen = mountGen;

    var push = function () {
      try {
        var w = fr.contentWindow;
        if (!w || !w.YM_OZ_PAGE) { return false; }
        var noMap = entryNoMap(), byNo = {}, order = [];
        (s.entries || []).forEach(function (en) {
          var no = noMap[en.entry_id] || 0;
          if (!no) { return; }
          if (!byNo[no]) { byNo[no] = { num: no, name: en.nickname || '', count: 0 }; order.push(no); }
          byNo[no].count += 1;
        });
        if (w.YM_OZ_PAGE.setMap && !s.replaying) { w.YM_OZ_PAGE.setMap(mapIdxOf(s.ev)); }
        w.YM_OZ_PAGE.setRoster(order.map(function (n) { return byNo[n]; }), myNo());
        if (!s.replaying && !s.replayed && w.YM_OZ_PAGE.setAppState) { w.YM_OZ_PAGE.setAppState({ status: (s.ev || {}).status || '' }); }
        /* v461: 같은 판에서 판이 다시 뜰 때 볼을 또 떨어뜨리지 않는다(끝난 판이 처음부터 다시 도는 문제) */
        if ((s.ev || {}).status === 'running' && w.YM_OZ_PAGE.dropAll && s.autoDropped !== (s.ev || {}).id) {
          s.autoDropped = (s.ev || {}).id;
          w.YM_OZ_PAGE.dropAll();
        }
        return true;
      } catch (e) { return false; }
    };
    /* 판 페이지가 늦게 뜨면 명단이 안 들어가 예시(200볼)가 그대로 보인다 — 될 때까지 몇 번 더 넣는다 */
    var tries = 0;
    var kick = function () {
      if (gen !== mountGen || S().view !== 'event') { return; }
      if (push()) { syncReplayBtn(); return; }
      tries += 1;
      if (tries < 30) { window.setTimeout(kick, 400); }
    };
    fr.addEventListener('load', kick);
    kick();
    /* 판이 늦게 떠도 다시보기 버튼이 영영 잠기지 않게 6초 뒤 한 번 더 맞춘다 */
    window.setTimeout(syncReplayBtn, 6000);
  }

  function mountBoard() {
    var s = S();
    mountOzFrame(); return;
    var cv = document.getElementById('pb-canvas');
    if (!cv) { return; }
    var ev = s.ev || {};
    var noMap = entryNoMap();
    var balls = (s.entries || []).map(function (en) {
      return { id: en.entry_id, no: noMap[en.entry_id] || 0, name: en.nickname || '', mine: !!en.mine };
    });
    if (!balls.length) { return; }
    /* 서버가 정한 탈락(도착) 순서: drop 단계의 볼(티켓) → 참가 볼 */
    var byBall = {};
    (s.entries || []).forEach(function (en) { if (en.ball) { byBall[en.ball] = en.entry_id; } });
    var order = [];
    (s.steps || []).forEach(function (st) {
      if (st.kind !== 'drop') { return; }
      var ball = st.payload && st.payload.ball;
      var id = ball ? byBall[ball] : null;
      if (id && order.indexOf(id) < 0) { order.push(id); }
    });
    stopBoard();
    s.boardArrived = [];
    s.board = window.YM_PINBOARD.create(cv, { seed: ev.seed_hash || ev.id || 'yeonmot', balls: balls, order: order });
    s.board.onArrive = function (ball, idx) {
      s.boardArrived = (s.boardArrived || []).concat([{ no: ball.no, name: ball.name }]);
      var wrap = document.getElementById('pb-arrive-list');
      var empty = document.getElementById('pb-arrive-empty');
      if (empty && empty.parentNode) { empty.parentNode.removeChild(empty); }
      if (!wrap) {
        var host = document.querySelector('.pb-arrive');
        if (host) {
          var ol = document.createElement('ol');
          ol.className = 'pb-arrive__list';
          ol.id = 'pb-arrive-list';
          host.appendChild(ol);
          wrap = ol;
        }
      }
      if (wrap) {
        var li = document.createElement('li');
        li.innerHTML = '<span class="pb-arrive__no">' + num(idx) + '</span><b>' + num(ball.no) + '번</b> ' + esc(ball.name);
        wrap.appendChild(li);
      }
    };
    s.board.start();
  }

  function stepsHtml() {
    var s = S();
    if (!s.steps.length) { return '<p class="pb-empty pb-empty--small">아직 진행 기록이 없어요</p>'; }
    var h = '<ol class="pb-steps">';
    s.steps.forEach(function (step) {
      var line;
      if (step.kind === 'drop') { line = '⚪ 볼 떨어짐 · <b>' + esc(step.nickname || '') + '</b>'; }
      else if (step.kind === 'winner') {
        var rk = (step.payload && step.payload.rank) || '';
        line = '🏆 ' + (rk ? rk + '등 · ' : '') + '<b>' + esc(step.prize || '경품') + '</b> → <b>' + esc(step.nickname || '') + '</b>';
      }
      else if (step.kind === 'skip') { line = '⏭ ' + esc(step.prize || '경품') + ' · 볼이 모자라 건너뜀'; }
      else if (step.kind === 'open') { line = '▶ 이벤트 열림'; }
      else if (step.kind === 'close') { line = '⏹ 이벤트 마감'; }
      else { line = '· ' + esc(step.kind); }
      h += '<li class="pb-steps__row"><span class="pb-steps__seq">' + num(step.seq) + '</span>' + line +
        '<span class="pb-steps__t">' + esc(hhmm(step.created_at)) + '</span></li>';
    });
    h += '</ol>';
    return h;
  }

  function prizeLine(p, withHandover) {
    var state = p.status === 'drawn' ? (p.awarded_nickname || '당첨') : (p.status === 'skipped' ? '건너뜀' : '대기');
    var stateCls = '';
    /* v492 준형 님 — 운영진 화면에서는 당첨자 이름만 보이던 자리에 지급 여부를 같이 적는다.
       강퇴·차단·계정 삭제로 지급할 수 없는 경품이 조용히 묻히지 않게 하려는 표시일 뿐,
       당첨자를 다른 사람으로 바꾸지는 않는다. */
    if (withHandover && p.status === 'drawn') {
      var alive = !!p.awarded_status && p.awarded_status === 'active';
      var who = p.awarded_status === 'banned' ? '차단' : '강퇴';
      if ((p.kind || 'item') === 'internal') {
        if (!alive) { state += ' · 전달 불가(' + (p.awarded_status ? who : '계정 없음') + ')'; stateCls = ' pb-prizes__state--warn';
        } else if (p.handed_over_at) { state += ' · 전달 완료'; stateCls = ' pb-prizes__state--ok'; }
      } else if (p.payout_status === 'granted') {
        state += ' · 지급 완료'; stateCls = ' pb-prizes__state--ok';
      } else if (!alive) {
        state += ' · 미지급(' + (p.awarded_status ? who : '계정 없음') + ')'; stateCls = ' pb-prizes__state--warn';
      } else {
        state += ' · 미지급'; stateCls = ' pb-prizes__state--warn';
      }
    }
    var extra = '';
    var h = '<li class="pb-prizes__row pb-prizes__row--' + esc(p.status) + ' pb-kind--' + esc(p.kind || 'item') + '">' +
      '<span class="pb-prizes__no">' + num(p.position) + '등</span>' +
      '<span class="pb-prizes__label"><b>' + esc(p.label) + '</b>' + extra +
      (p.point_value && (p.kind || '') !== 'point' ? ' <em>' + num(p.point_value) + 'P</em>' : '') +
      '<span class="pb-prizes__kind">' + esc(kindLabel(p.kind || 'item')) + '</span>' +
      (p.note ? '<span class="pb-prizes__note">' + esc(p.note) + '</span>' : '') +
      '</span>' +
      '<span class="pb-prizes__state' + stateCls + '">' + esc(state) + '</span>';
    if (withHandover && p.kind === 'internal' && p.status === 'drawn') {
      h += '<button type="button" class="btn btn--ghost btn--small" data-pb-handover="' + esc(p.id) + '">' +
        (p.handed_over_at ? '전달 완료 ✓' : '전달 체크') + '</button>';
    }
    /* v470 준형 님 — 뽑기 전 경품은 운영진 화면에서 지울 수 있다(뽑은 경품은 서버가 지우지 못하게 막는다) */
    var evNow = S().ev;
    if (withHandover && evNow && (evNow.status === 'draft' || evNow.status === 'open') && p.status === 'pending') {
      h += '<button type="button" class="pb-x" data-pb-prize-del="' + esc(p.id) + '" aria-label="경품 지우기">×</button>';
    }
    h += '</li>';
    return h;
  }

  function prizesHtml(withHandover) {
    var s = S();
    if (!s.prizes.length) { return '<p class="pb-empty pb-empty--small">등록된 경품이 없어요</p>'; }
    var h = '<ul class="pb-prizes">';
    s.prizes.forEach(function (p) { h += prizeLine(p, withHandover); });
    h += '</ul>';
    return h;
  }

  function latestRanked() {
    var s = S();
    var won = s.entries.filter(function (en) { return en.rank; });
    won.sort(function (a, b) { return a.rank - b.rank; });
    return won;
  }

  function eventHtml() {
    var s = S();
    if (!s.ev) { return '<p class="pb-msg">불러오는 중이에요…</p>'; }
    var ev = s.ev;
    var ranked = latestRanked();
    var drawn = (ev.prizes || []).filter(function (p) { return p.status === 'drawn'; }).length;
    var h = '<div class="pb-evhead"><span class="pb-badge pb-badge--' + esc(ev.status) + '">' + esc(stLabel(ev.status)) + '</span>' +
      (ev.status === 'running' && !s.replaying ? '<span class="pb-live">🔴 라이브</span>' : '') +
      (s.replaying ? '<span class="pb-live pb-live--replay" id="pb-replay-note">다시보기</span>' : '') +
      '<span class="pb-evhead__count">경품 ' + num(drawn) + '/' + num(ev.prize_count) + ' · 참가 볼 ' + num((ev.entries || []).length) + '개</span></div>';
    /* v392: 라이브 화면을 보면서 그 자리에서 볼을 떨어뜨리고 마감할 수 있게 운영진 조작 줄을 둔다 */
    if (ev.status === 'running' && canOperate()) {
      var leftBalls = (ev.entries || []).filter(function (en) { return en.status !== 'out'; }).length;
      h += '<div class="pb-foot pb-foot--tight pb-opbar">' +
        '<button type="button" class="btn btn--primary btn--small" data-pb-dropnow="1">볼 떨어뜨리기</button>' +
        '<button type="button" class="btn btn--ghost btn--small pb-danger" data-pb-closenow="1">마감 (등수 확정)</button>' +
        '<span class="pb-note">남은 볼 ' + num(leftBalls) + '개</span></div>';
    }
    h += RULES;
    if (ev.note) { h += '<p class="pb-note">' + esc(ev.note) + '</p>'; }
    if (s.msg) { h += '<p class="pb-msg">' + esc(s.msg) + '</p>'; }
    h += '<div class="pb-result' + (ranked.length ? '' : ' is-empty') + '">' +
      (ranked.length
        ? '🏆 ' + ranked.map(function (en) { return en.rank + '등 ' + esc(en.nickname); }).join(' · ')
        : (ev.status === 'running' ? '운영진이 볼을 떨어뜨리고 있어요' : '아직 뽑기 전이에요')) + '</div>';
    h += myBallsHtml();
    h += boardCanvasHtml();
    h += arriveHtml();
    h += '<h4 class="pb-h4">경품</h4>' + prizesHtml(false);
    h += '<h4 class="pb-h4">진행 기록</h4>' + stepsHtml();
    if (ev.status === 'closed' && ev.seed) {
      h += '<p class="pb-note">추첨 시드 공개 · <code>' + esc(ev.seed) + '</code></p>';
    }
    h += '<div class="pb-foot">' +
      '<button type="button" class="btn btn--ghost btn--small" data-pb-back="1">← 목록</button>' +
      '<button type="button" class="btn btn--primary btn--small" data-pb-fs="1">🔍 크게 보기</button>' +
      (s.steps.length ? '<button type="button" class="btn btn--ghost btn--small" data-pb-replay="1"' + (s.replaying || !boardReady() ? ' disabled' : '') + ' title="' + (s.replaying ? '지금 재생 중이에요' : (boardReady() ? '그날 판 화면을 그대로 다시 재생해요' : '판 화면이 준비되면 다시보기를 누를 수 있어요')) + '">▶ 다시보기</button>' +
        '<span class="pb-note" id="pb-replay-wait"' + (s.replaying || boardReady() ? ' style="display:none"' : '') + '>판 불러오는 중…</span>' : '') +
      (ev.is_staff ? '<button type="button" class="btn btn--ghost btn--small" data-pb-host="1">🛠 운영진 화면</button>' : '') +
      '</div>';
    return h;
  }

  /* 서버에 남은 결과(등수)를 판에 그대로 재생하기 위한 순서 만들기 */
  function replayOrder() {
    var s = S();
    var noMap = entryNoMap();
    var list = (s.entries || []).map(function (en) {
      return { num: noMap[en.entry_id] || Number(en.no) || 0, rank: en.rank || 0 };
    }).filter(function (x) { return x.num; });
    return list;
  }

  /* ---------------- 라이브 화면 기록 올리기 ---------------- */
  /* 운영진 [진행] 화면이 모은 좌표를 5초마다 서버로 올린다. 화면이 꺼지면 거기까지만 남는다. */
  /* v474: 올리기가 실패하면 조용히 버리지 않고 다음 주기에 다시 보낸다(기록이 빠져 등수가 사라지던 문제). */
  function recQueuePush(st, pack) {
    if (!st.recQueue) { st.recQueue = []; }
    (pack.chunks || []).forEach(function (ch) {
      st.recSeq = (st.recSeq || 0) + 1;
      st.recQueue.push({ seq: st.recSeq, t: ch.t_ms, frames: ch.frames, balls: pack.ball_count });
    });
  }
  function recQueueFlush(onDone) {
    var st = S();
    if (!st.recQueue || !st.recQueue.length) { if (onDone) { onDone(); } return; }
    if (st.recSending) { return; }
    var item = st.recQueue[0];
    var finish = function (ok) {
      st.recSending = false;
      if (!ok) {
        st.recRetry = (st.recRetry || 0) + 1;
        st.recNote = '기록 일부를 아직 못 올렸어요. 다시 보내는 중이에요.';
        return;   /* 다음 주기에 다시 시도 */
      }
      st.recQueue.shift();
      st.recRetry = 0;
      if (st.recQueue.length) { recQueueFlush(onDone); }
      else if (onDone) { onDone(); }
    };
    st.recSending = true;
    try {
      var p = st.api.recAppend(st.ev.id, item.seq, item.t, item.frames, item.balls);
      if (p && p.then) { p.then(function () { finish(true); }, function () { finish(false); }); }
      else { finish(true); }
    } catch (e) { finish(false); }
  }
  /* v485 (준형님 12/13 16:05 · 412516 기록 0건 원인): 화면에는 판이 두 개 붙어 있다.
     작은 화면용(#pb-oz-frame)과 크게 보기용(#pb-fs-oz). 예전에는 앞의 것을 먼저 집어서,
     크게 보기로 보고 있으면 숨은 작은 판에서 기록을 읽었다 → 기록 0건 → 등수·경품이 비었다.
     지금 보고 있는 판에서 읽는다. */
  function recCandidates() {
    var s = S();
    var ids = s.fsOpen ? ['pb-fs-oz', 'pb-oz-frame', 'pb-map-prev'] : ['pb-oz-frame', 'pb-fs-oz', 'pb-map-prev'];
    var out = [];
    ids.forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el.contentWindow && el.contentWindow.YM_OZ_PAGE && el.contentWindow.YM_OZ_PAGE.takeRecording) { out.push(el); }
    });
    return out;
  }
  /* v486: 실제로 기록 중인 판을 고른다. 없으면 지금 보고 있는 판. */
  function recBoardFrame() {
    var list = recCandidates();
    for (var i = 0; i < list.length; i++) {
      try {
        var st = list[i].contentWindow.YM_OZ_PAGE.recInfo ? list[i].contentWindow.YM_OZ_PAGE.recInfo() : null;
        if (st && st.active) { return list[i]; }
      } catch (e) { /* 다음 후보 */ }
    }
    return list[0] || null;
  }
  /* v486 (준형님 12/13 16:16): 자동 시작 때 기록이 자동으로 돌게 한다(화면 전환 없이). */
  function recEnsureStarted() {
    var list = recCandidates();
    for (var i = 0; i < list.length; i++) {
      try {
        var w = list[i].contentWindow;
        var api2 = w.YM_OZ_PAGE;
        if (!api2 || !api2.recInfo || !api2.startRec) { continue; }
        var st = api2.recInfo();
        if (st && st.active) { return true; }
        var running = !!(api2.isRunning && api2.isRunning());
        if (running && !st.stopped) { api2.startRec(); return true; }
      } catch (e) { /* 다음 후보 */ }
    }
    return false;
  }

  function startRecUpload() {
    var s = S();
    if (s.recTimer || !s.api || !s.api.recAppend || !s.ev || !canOperate()) { return; }
    if (!s.recQueue) { s.recQueue = []; }
    s.recTimer = window.setInterval(function () {
      var st = S();
      if (!st.ev) { return; }
      /* v465: 전체 화면 판은 iframe id가 pb-fs-oz 다 — 어느 판이든 살아 있는 판에서 읽는다 */
      recEnsureStarted();
      var fr = recBoardFrame();
      var w = fr && fr.contentWindow;
      if (!w || !w.YM_OZ_PAGE || !w.YM_OZ_PAGE.takeRecording) { return; }
      var pack = null;
      try { pack = w.YM_OZ_PAGE.takeRecording(); } catch (e) { return; }
      if (pack) {
        recQueuePush(st, pack);
        if (pack.stopped) { st.recStoppedSeen = true; st.recComplete = !!pack.complete; }
      }
      recQueueFlush(function () {
        var st2 = S();
        if (st2.recStoppedSeen && !st2.recDone && (!st2.recQueue || !st2.recQueue.length)) {
          st2.recDone = true;
          try { st2.api.recFinish(st2.ev.id, !!st2.recComplete); } catch (e) {}
          stopRecUpload();
        }
      });
    }, 5000);
  }
  function stopRecUpload() {
    var s = S();
    if (s.recTimer) { window.clearInterval(s.recTimer); s.recTimer = null; }
  }

  /* 마감·화면 전환 때 남은 기록을 한 번 더 올린다(마지막 5초가 빠지지 않게) */
  function flushRec() {
    var st = S();
    if (st.recFlushed || !st.ev || !st.api || !st.api.recAppend) { return; }
    /* v462: 화면에 따라 판 iframe id가 다르다(pb-oz-frame · pb-fs-oz · pb-map-prev) — 살아 있는 판을 찾아 쓴다 */
    var fr = recBoardFrame();
    var w = fr && fr.contentWindow;
    if (!w || !w.YM_OZ_PAGE || !w.YM_OZ_PAGE.takeRecording) { return; }
    var pack = null;
    /* v463: 마감·화면 전환 때는 남은 좌표까지 강제로 묶어 올린다(짧은 판에서 기록이 통째로 사라지던 문제) */
    try { pack = w.YM_OZ_PAGE.takeRecording(true); } catch (e) { return; }
    if (!pack) { return; }
    /* v474: 마감 때도 같은 큐로 올린다 — 실패하면 큐에 남아 다시 시도한다 */
    recQueuePush(st, pack);
    recQueueFlush();
    /* v394: 마감 때는 기록을 반드시 마무리하되, 완료/일부 여부는 녹화기가 알려준 값을 그대로 쓴다
       (임의로 '완료'로 올리면 실제로 덜 찍힌 기록이 완전한 것처럼 보인다) */
    if (st.recSeq > 0) {
      st.recDone = true; st.recFlushed = true;
      st.recStoppedSeen = true; st.recComplete = !!pack.complete;
      var finishIfDrained = function () {
        var st2 = S();
        if (st2.recQueue && st2.recQueue.length) { return; }   /* 아직 못 올린 묶음이 있으면 다음 주기에 */
        try { st2.api.recFinish(st2.ev.id, !!st2.recComplete); } catch (e) {}
      };
      finishIfDrained();
      window.setTimeout(finishIfDrained, 6000);
    }
  }

  /* 기록이 없거나 끊겼을 때: 등수만으로 재생하고 그 사실을 화면에 남긴다 */
  function fallbackReplay(win, board, order, note) {
    S().recNote = note || '라이브 화면 기록이 없어 등수로만 재생했어요.';
    S().msg = S().recNote;
    render();
    if (board && board.replayOrder && order.length) {
      board.replayOrder(order);
      waitReplayEnd(win, function () {
        S().replaying = false; S().replayed = true;
        S().msg = '다시보기 끝 · ' + S().recNote;
        render();
      });
      return;
    }
  }

  /* 판이 다시보기를 끝낼 때까지 확인한다. 판이 상태를 알려주지 않으면 90초 뒤 그냥 마무리한다 */
  function waitReplayEnd(win, done) {
    var started = Date.now();
    var seen = false;
    var tick = function () {
      var st = null;
      try { st = (win && win.YM_OZ_PAGE && win.YM_OZ_PAGE.replayState) ? win.YM_OZ_PAGE.replayState() : null; } catch (e) { st = null; }
      if (st && st.done) { done(); return; }
      if (st && st.playing) { seen = true; }
      if (Date.now() - started > 90000) { done(); return; }
      window.setTimeout(tick, 300);
    };
    window.setTimeout(tick, 400);
  }

  /* 판 화면(오즈 페이지)이 화면 기록 재생을 할 수 있을 만큼 준비됐는지 */
  function boardReady() {
    var fr = document.getElementById('pb-oz-frame');
    try {
      var w = fr && fr.contentWindow;
      return !!(w && w.YM_OZ_PAGE && w.YM_OZ_PAGE.replayFrames);
    } catch (e) { return false; }
  }

  /* 다시보기 버튼 상태만 다시 맞춘다(본문을 다시 그리지 않아 떠 있는 판이 흔들리지 않는다) */
  function syncReplayBtn() {
    var btn = document.querySelector('[data-pb-replay]');
    if (!btn) { return; }
    var busy = !!S().replaying;
    var ready = boardReady();
    btn.disabled = busy || !ready;
    btn.title = busy ? '지금 재생 중이에요' : (ready ? '그날 판 화면을 그대로 다시 재생해요' : '판 화면이 준비되면 다시보기를 누를 수 있어요');
    var note = document.getElementById('pb-replay-wait');
    if (note) { note.style.display = (busy || ready) ? 'none' : ''; }
  }

  function replay() {
    var s = S();
    if (!s.steps.length || s.replaying) { return; }
    /* v482 (준형님 12/13 14:46): 라이브 진행 중에는 재생하지 않고 안내만 한다 */
    if (s.ev && s.ev.status === 'running') { s.msg = '라이브 중이라 아직 재생이 안 됩니다'; render(); return; }
    stopPoll();
    s.replaying = true;
    s.recNote = '';
    s.msg = '화면 기록을 불러오는 중이에요…';
    render();
    var order = replayOrder();
    var frame = document.getElementById('pb-oz-frame');
    var win = frame && frame.contentWindow;
    var board = win && win.YM_OZ_PAGE;
    /* 재생은 한 번만 시작한다(예전에는 바로 시작한 뒤 대기 함수가 한 번 더 시작해 두 재생이 겹쳤다) */
    var begun = false;
    var begin = function (b, w, waitedOut) {
      if (begun) { return; }
      begun = true;
      startReplay(b, w, waitedOut);
    };
    /* 판 화면이 아직 준비되지 않았으면 곧바로 단계 재생으로 떨어뜨리지 않고 잠깐 기다린다.
       (예전에는 방금 연 화면에서 다시보기를 누르면 판이 뜨기 전이라 화면 기록을 못 쓰고
        볼 하나씩 내려가는 단계 재생으로 조용히 넘어갔다.) */
    if (board && board.replayFrames) { begin(board, win, false); return; }
    waitForBoard(function (b2, w2) { begin(b2, w2, false); }, function () { begin(null, null, true); });

    function startReplay(board, win, waitedOut) {
      if (board && board.replayFrames && s.api && s.api.recording) {
        s.api.recording(s.ev.id).then(function (rec) {
          if (rec && rec.status === 'complete' && rec.chunks && rec.chunks.length) {
            /* 재생이 실제로 시작되면 '불러오는 중' 안내는 지운다 */
            if (S().msg) { S().msg = ''; render(); }
            if (!board.replayFrames(rec)) { fallbackReplay(win, board, order, '기록을 재생하지 못해 등수로 재생했어요.'); return; }
            waitReplayEnd(win, function () {
              S().replaying = false;
              S().replayed = true;
              S().msg = '다시보기 끝 · 그날 판 화면 기록을 그대로 재생했어요';
              render();
            });
            return;
          }
          var note = waitedOut
            ? '화면 기록을 불러오지 못해 등수로 보여드려요.'
            : (rec && rec.status === 'partial')
              ? '라이브 화면 기록이 중간에 끊겨 등수로만 재생했어요.'
              : '라이브 화면 기록이 없어 등수로만 재생했어요.';
          fallbackReplay(win, board, order, note);
        }).catch(function () {
          fallbackReplay(win, board, order, '라이브 화면 기록을 불러오지 못해 등수로만 재생했어요.');
        });
        return;
      }
      if (waitedOut && !(board && board.replayFrames)) { S().msg = '화면 기록을 불러오지 못해 등수로 보여드려요.'; }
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
        if (step.kind === 'drop') {
          var lane = document.querySelector('#pb-board [data-ball="' + ((step.payload && step.payload.ball) || '') + '"]');
          if (lane) { lane.classList.add('is-out'); }
          dropBall(step);
        }
        S().replayTimer = window.setTimeout(tick, STEP_MS);
      };
      tick();
    }
  }

  /* 판 화면이 준비될 때까지 잠깐 기다린다(최대 4초). 준비되면 최신 판·창을 넘긴다. */
  function waitForBoard(apply, done) {
    var tries = 0;
    var iv = window.setInterval(function () {
      tries += 1;
      var fr = document.getElementById('pb-oz-frame');
      var w = fr && fr.contentWindow;
      var b = w && w.YM_OZ_PAGE;
      if (b && b.replayFrames) { window.clearInterval(iv); apply(b, w); done(); return; }
      if (tries >= 25) { window.clearInterval(iv); done(); }
    }, 200);
  }

  /* ---------------- 운영진 화면 ---------------- */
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
    if (!s.shop && typeof api().shopItems === 'function') {
      jobs.push(api().shopItems().then(function (res) { s.shop = listOf(res); }, function () { s.shop = []; }));
    }
    if (typeof api().unlimitedList === 'function') {
      jobs.push(api().unlimitedList().then(function (res) {
        s.unlimited = (res && res.members) || [];
      }, function () { s.unlimited = []; }));
    }
    /* v458: 기록 보관 현황(보관 중인 판·백업해 둔 판·남은 저장공간) */
    if (typeof api().retentionInfo === 'function') {
      jobs.push(api().retentionInfo().then(function (res) {
        s.retention = res || null;
      }, function () { s.retention = null; }));
    }
    if (!s.internal && typeof api().internalItems === 'function') {
      jobs.push(api().internalItems().then(function (res) {
        s.internal = listOf(res);
      }, function () { s.internal = []; }));
    }
    return Promise.all(jobs).then(function () {
      render();
      /* v413: 운영진도 방에 들어가면 판만 전체 화면. 오른쪽 위 ⚙ 설정을 누르면 설정 화면으로 나간다. */
      if (!S().hostSettings && S().ev && (S().entries || []).length) { openFs(); }
    });
  }

  /* 판 보기 — 마지막에 보던 방이 있으면 바로 열고, 없으면 목록에서 고르라고 알려 준다 (v426) */
  function fsOpenAgain() {
    var s = S();
    s.hostSettings = false;
    if (s.ev) {
      if ((s.entries || []).length) { openFs(); }
      else { s.msg = '이 방에는 아직 참가 볼이 없어요. 볼을 넣은 뒤에 판이 보여요.'; render(); }
      return;
    }
    var want = s.fsLastId || s.hostId;
    if (!want) {
      s.msg = '판을 볼 방을 먼저 골라 주세요. 아래 이벤트 목록에서 방을 눌러 주세요.';
      render();
      return;
    }
    var done = function () {
      if (S().ev && (S().entries || []).length) { openFs(); }
      else { S().msg = '이 방에는 아직 참가 볼이 없어요. 볼을 넣은 뒤에 판이 보여요.'; render(); }
    };
    var r = pickHost(want);
    if (r && typeof r.then === 'function') { r.then(done, done); } else { done(); }
  }

  function pickHost(id) {
    var s = S();
    s.hostId = id;
    s.fsLastId = id;
    s.ev = null; s.steps = []; s.lastSeq = 0; s.prizes = []; s.entries = [];
    render();
    var fn = api().state;
    if (typeof fn !== 'function') { return Promise.resolve(); }
    return fn(id, 0).then(function (data) {
      applyState(data, true); render();
      /* v472: 운영진 화면(설정)에서도 상태를 계속 확인한다 — 예약 시작이 화면에 바로 보이도록 */
      startPoll();
    },
      function (err) { s.msg = (err && err.message) || '이벤트를 불러오지 못했어요.'; render(); });
  }

  /* v470 준형 님 — 참가 볼 목록은 볼 하나가 아니라 사람 한 명당 한 줄로 보여 준다.
     볼이 200개여도 사람 수(최대 50명)만큼만 줄이 생겨 한눈에 확인된다. */
  function hostEntriesHtml() {
    var s = S();
    if (!s.entries.length) { return '<p class="pb-empty pb-empty--small">참가 볼이 없어요. 볼을 가진 문파원이 있으면 [볼 가진 사람 자동 포함]을 눌러 주세요</p>'; }
    var editable = s.ev && (s.ev.status === 'draft' || s.ev.status === 'open');
    var noMap = entryNoMap();
    var groups = [], byKey = {};
    s.entries.forEach(function (en) {
      var key = en.member_key || en.entry_id;
      var g = byKey[key];
      if (!g) {
        g = byKey[key] = { nickname: en.nickname || '', no: noMap[en.entry_id] || 0, ids: [], ranks: [], out: 0 };
        groups.push(g);
      }
      g.ids.push(en.entry_id);
      if (en.rank) { g.ranks.push(en.rank); }
      if (en.status === 'out') { g.out += 1; }
    });
    var h = '<ul class="pb-entries">';
    groups.forEach(function (g) {
      var st;
      if (g.ranks.length) { st = '👑' + g.ranks.slice().sort(function (a, b) { return a - b; }).join('·') + '등'; }
      else if (g.out >= g.ids.length) { st = '떨어짐'; }
      else if (g.out) { st = g.out + '개 떨어짐'; }
      else { st = '대기'; }
      h += '<li class="pb-entries__row"><span><b>' + num(g.no) + '번</b> ' + esc(g.nickname) +
        ' <em>· 볼 ' + num(g.ids.length) + '개</em></span>' +
        '<span class="pb-entries__st">' + st + '</span>' +
        (editable
          ? ((g.ids.length > 1 ? '<button type="button" class="pb-x pb-x--one" data-pb-entry-del="' + esc(g.ids[g.ids.length - 1]) + '" aria-label="한 개 빼기">−1</button>' : '') +
             '<button type="button" class="pb-x" data-pb-member-del="' + esc(g.ids.join(',')) + '" aria-label="전부 빼기">×</button>')
          : '') +
        '</li>';
    });
    h += '</ul>';
    return h;
  }

  function memberOptions() {
    var s = S();
    var out = '<option value="">볼을 넣을 문파원 고르기</option>';
    (s.members || []).forEach(function (m) {
      out += '<option value="' + esc(m.id) + '">' + esc(m.nickname || '') + '</option>';
    });
    return out;
  }

  function prizeFormHtml() {
    var s = S();
    var kind = s.form.kind || 'item';
    var h = '<div class="pb-form pb-form--prize">';
    h += '<div class="pb-kinds">' + kindBtn('item', '🎟 문파앱 아이템', kind) +
      kindBtn('internal', '🧧 도깨비의세계 아이템', kind) + kindBtn('point', '💰 포인트', kind) + '</div>';
    if (kind === 'item') { h += shopPickHtml(); }
    else if (kind === 'internal') { h += internalPickHtml(); }
    else { h += '<input type="number" id="pb-point" min="1" step="100" placeholder="포인트 값" value="' + esc(s.form.point) + '">'; }
    var curPos = Number(s.form.pos) || 1;
    var posSel = '<select id="pb-pos" aria-label="등수 고르기">';
    for (var r = 1; r <= 5; r++) {
      posSel += '<option value="' + r + '"' + (r === curPos ? ' selected' : '') + '>' + r + '등</option>';
    }
    posSel += '</select>';
    h += '<div class="pb-form__row pb-form__row--prize">' +
      '<label class="pb-pos"><span class="pb-pos__label">등수</span>' + posSel + '</label>' +
      '<button type="button" class="btn btn--primary btn--small" data-pb-prize-add="1">경품 넣기</button>' +
      '</div>' +
      '<p class="pb-form__hint">등수마다 당첨자는 <b>한 명</b>이에요. 같은 등수에 경품을 여러 개 넣으면 그 한 명이 모두 받아요.</p>' +
      '</div>';
    return h;
  }

  function kindBtn(k, label, cur) {
    return '<button type="button" class="pb-kind' + (k === cur ? ' is-on' : '') + '" data-pb-kind="' + k + '">' + label + '</button>';
  }

  function shopPickHtml() {
    var s = S();
    var q = String(s.form.search || '').trim().toLowerCase();
    var rows = (s.shop || []).filter(function (it) {
      return !q || String(it.name || '').toLowerCase().indexOf(q) >= 0;
    });
    var h = '<input type="text" id="pb-search" maxlength="20" placeholder="상점 아이템 검색" value="' + esc(s.form.search) + '">' +
      '<ul class="pb-pick">';
    if (!rows.length) { h += '<li class="pb-pick__empty">찾는 아이템이 없어요</li>'; }
    rows.forEach(function (it) {
      var on = String(it.id) === String(s.form.itemId);
      h += '<li><button type="button" class="pb-pick__btn' + (on ? ' is-on' : '') + '" data-pb-pick-item="' + esc(it.id) + '">' +
        '<span class="pb-pick__name">' + esc(it.name || it.id) + '</span>' +
        '<span class="pb-pick__meta">' + num(it.price) + 'P</span></button></li>';
    });
    h += '</ul>';
    return h;
  }

  function internalPickHtml() {
    var s = S();
    var rows = s.internal || [];
    var h = '<ul class="pb-pick">';
    if (!rows.length) {
      h += '<li class="pb-pick__empty">아직 목록이 비어 있어요. 아래에서 아이템을 먼저 추가해 주세요.</li>';
    }
    rows.forEach(function (it) {
      var on = String(it.id) === String(s.form.itemId);
      h += '<li class="pb-pick__li"><button type="button" class="pb-pick__btn' + (on ? ' is-on' : '') + '" data-pb-pick-item="' + esc(it.id) + '">' +
        '<span class="pb-pick__name">' + esc(it.name) + '</span></button>' +
        '<button type="button" class="pb-x" data-pb-internal-del="' + esc(it.id) + '" aria-label="목록에서 빼기">×</button></li>';
    });
    h += '</ul>';
    h += '<div class="pb-form__row pb-form__row--add"><input type="text" id="pb-internal-new" maxlength="40" placeholder="도깨비의세계 아이템 이름" value="' + esc(s.form.newInternal) + '">' +
      '<button type="button" class="btn btn--ghost btn--small" data-pb-internal-add="1">목록에 추가</button></div>';
    return h;
  }

  function weeklyHtml() {
    var s = S();
    var w = s.weekly;
    var h = '<h4 class="pb-h4">주간 정산 (콘텐츠 4종 전부 참석)</h4>';
    if (!w) {
      h += '<p class="pb-empty pb-empty--small">미리보기를 눌러 이번 정산 대상과 지급액을 확인해 주세요</p>' +
        '<div class="pb-foot pb-foot--tight"><button type="button" class="btn btn--ghost btn--small" data-pb-weekly-preview="1">정산 미리보기</button></div>';
      return h;
    }
    var done = (w.members || []).filter(function (m) { return m.has_ball && m.has_points; }).length;
    h += '<p class="pb-note">대상 ' + num(w.count) + '명 · 이미 받음 ' + num(done) + '명 · 볼 ' + num(w.weekly_ball) + '개 + ' + num(w.weekly_point) + 'P</p>';
    h += '<p class="pb-note">집계 회차: ' + (w.runs || []).map(function (r) { return esc(r.content_key) + ' (' + esc(r.period_start) + '~' + esc(r.period_end) + ')'; }).join(' · ') + '</p>';
    h += '<div class="pb-foot pb-foot--tight">' +
      '<button type="button" class="btn btn--primary btn--small" data-pb-weekly-grant="1"' + (s.payout ? '' : ' disabled') + '>정산 지급 실행</button>' +
      '<button type="button" class="btn btn--ghost btn--small" data-pb-weekly-preview="1">다시 계산</button>' +
      '</div>';
    if (!s.payout) { h += '<p class="pb-note pb-note--warn">지급 스위치가 꺼져 있어요. 켜진 뒤에 지급할 수 있어요.</p>'; }
    return h;
  }

  /* 🎯 운영 화면 7단계 순서 (준형님 지시 2026-12-11, 오즈 요청 원문 순서 그대로)
   *  1. 시작 알리기(방 만들기 — 제목·내용·라이브 시작시간) 2. 참가자 정하기(핀볼 갯수)
   *  3. 상품 정하기 4. 시작 시간 5. 맵 정하기 6. 맵 화면 7. 시작 버튼
   *  5·6번은 오즈 답변 대기 중이라 안내만 두었습니다. */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function kstParts(iso) {
    var t = Date.parse(iso);
    if (isNaN(t)) { return null; }
    return new Date(t + 9 * 3600000);
  }
  /* 서버 시각(ISO) → datetime-local 값 (KST 기준) */
  function toLocalInput(iso) {
    var d = kstParts(iso);
    if (!d) { return ''; }
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()) +
      'T' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
  }
  function stamp(iso) {
    var d = kstParts(iso);
    if (!d) { return ''; }
    return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + ' ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
  }
  /* 시작 시간은 연도까지 보여 준다 — 연도가 어긋난 값이 화면에서 숨지 않게 */
  function stampFull(iso) {
    var d = kstParts(iso);
    if (!d) { return ''; }
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()) +
      ' ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
  }
  /* 'N시 N분에 자동으로 시작됩니다' */
  function hhmm(iso) {
    var d = kstParts(iso);
    if (!d) { return ''; }
    return d.getUTCHours() + '시 ' + d.getUTCMinutes() + '분';
  }

  /* v453 준형 님 — 목록 화면과 방 만들기 화면을 따로 나눈다(같은 창에서 헷갈린다는 지적) */
  function createRoomHtml() {
    var s = S();
    var h = '<div class="pb-foot pb-foot--tight">' +
      '<button type="button" class="btn btn--ghost btn--small" data-pb-create-cancel="1">← 목록으로</button>' +
      '<span class="pb-note">방 만들기</span></div>';
    h += '<h4 class="pb-h4">방 만들기</h4>';
    h += '<div class="pb-form">' +
      '<input type="text" id="pb-new-title" maxlength="40" placeholder="방 제목 (예: 12월 아이템 당첨)" value="' + esc(s.form.title) + '">' +
      '<input type="text" id="pb-new-note" maxlength="120" placeholder="방 내용 · 참가자에게 보일 안내 (선택)" value="' + esc(s.form.note) + '">' +
      '<input type="datetime-local" id="pb-new-start" value="' + esc(s.form.start || '') + '">' +
      '</div>';
    h += '<p class="pb-note">방을 만들면 볼 가진 사람이 자동으로 들어와요. 시작 시간은 비워 두고 목록에서 정해도 돼요.</p>' +
      '<p class="pb-note pb-note--warn">경품은 만든 뒤 목록에서 방을 골라 [경품 넣기]에서 넣어야 해요. 경품이 없으면 시작할 수 없습니다.</p>';
    h += '<div class="pb-foot pb-foot--tight">' +
      '<button type="button" class="btn btn--primary btn--small" data-pb-create="1">만들기</button>' +
      '<button type="button" class="btn btn--ghost btn--small" data-pb-create-cancel="1">취소</button></div>';
    if (s.msg) { h += '<p class="pb-msg">' + esc(s.msg) + '</p>'; }
    return h;
  }

  function hostHtml() {
    var s = S();
    if (s.staffView === 'create') { return createRoomHtml(); }
    /* v454: 방 화면은 목록을 닫고 새 화면으로 연다(접힌 게 펴지는 느낌 제거) */
    var roomOnly = (s.staffView === 'room' && !!s.hostId);
    var h = roomOnly
      ? '<div class="pb-roomhead"><button type="button" class="btn btn--ghost btn--small" data-pb-roomback="1">← 목록으로</button>' +
        '<button type="button" class="btn btn--ghost btn--small pb-delbtn" data-pb-delete="1"' + (canOperate() ? '' : ' disabled') + '>방 삭제</button></div>' +
        (s.ev ? '<p class="pb-note pb-note--small">' + (s.ev.is_real
          ? '실제 이벤트로 표시됨 · 마감 뒤 최근 5판을 넘기면 백업 대상이 돼요. '
          : '시험 판 · 표시가 없으면 기록을 지우지 않아요. ') +
          '<button type="button" class="btn btn--ghost btn--small" data-pb-real="' + (s.ev.is_real ? '0' : '1') + '"' +
          (canOperate() ? '' : ' disabled') + '>' + (s.ev.is_real ? '실제 이벤트 표시 끄기' : '실제 이벤트로 표시') + '</button></p>' : '') +
        /* v468: 방 화면에서도 참가자 넣기 결과를 보여 준다 */
        (s.msg ? '<p class="pb-msg">' + esc(s.msg) + '</p>' : '')
      : '<div class="pb-foot pb-foot--tight"><button type="button" class="btn btn--primary btn--small" data-pb-fs="1">▶ 판 보기 (전체 화면)</button></div>';
    if (!roomOnly) {
    h += '<p class="pb-switch">지급 스위치 <b>' + (s.payout ? '켜짐' : '꺼짐') + '</b> · ' +
      (s.payout ? '당첨 즉시 지급이 실행돼요' : '지금은 당첨 기록까지만 남겨요') + '</p>';
    /* 실험 기간 무제한 — 지정한 문파원만 개수 제한·포인트 차감 없이 볼을 넣는다(스위치로 끄면 원래 규칙) */
    h += '<div class="pb-unl"><b class="pb-unl__ttl">실험 기간 · 무제한</b>' +
      '<p class="pb-note">켜 둔 사람은 참가 볼 개수 제한과 포인트 차감 없이 볼을 넣을 수 있어요. 끄면 바로 원래 규칙으로 돌아갑니다.</p>';
    (s.unlimited || []).forEach(function (u) {
      h += '<div class="pb-foot pb-foot--tight"><span>' + esc(u.nickname) + ' · ' +
        (u.active ? '<b class="pb-unl">무제한 켜짐</b>' : '꺼짐') + '</span>' +
        '<button type="button" class="btn btn--ghost btn--small" data-pb-unl="' + esc(u.member_id) + '" data-pb-unl-on="' + (u.active ? '0' : '1') + '">' +
        (u.active ? '무제한 끄기' : '무제한 켜기') + '</button></div>';
    });
    h += '</div>';
    if (!canOperate()) {
      h += '<p class="pb-note pb-note--warn">이 계정은 보기만 돼요. 진행·삭제는 운영진(관리·부관리) 계정으로 해 주세요.</p>';
    }
    if (s.msg) { h += '<p class="pb-msg">' + esc(s.msg) + '</p>'; }
    h += '<h4 class="pb-h4">핀볼 목록</h4>';
    if (s.retention) {
      /* v459: 실제 이벤트로 표시한 방만 보관 대상. 자동 삭제는 꺼 둔 상태로 보여 준다. */
      /* v505 (준형님 12/15, 22회차 검토): 자동 삭제는 실제로 하지 않는다. 설정값이 아니라 실제 동작을 보여 준다. */
      h += '<p class="pb-note pb-note--small">기록 보관 · 실제 이벤트 ' + num(s.retention.real_total) + '판 중 ' +
        num(s.retention.kept) + '판 보관 · 백업해 둔 판 ' + num(s.retention.backed_up) + '판 · DB ' +
        num(s.retention.db_mb) + 'MB · <b>자동 삭제 없음</b>(보관 후보만 표시)' +
        (s.retention.auto_delete_setting ? ' · 설정값은 켜짐이지만 실제로는 아무것도 지우지 않아요' : '') +
        ' · 실제 이벤트 표시가 없는 방은 지우지 않아요</p>';
    }
    if (!s.events.length) {
      h += '<p class="pb-empty pb-empty--small">아직 만든 이벤트가 없어요</p>';
    } else {
      h += '<ul class="pb-events">';
      s.events.forEach(function (ev) {
        /* v454 준형 님 — 시작 시간이 지났는데 안 시작된 이유를 목록에서 바로 보이게 */
        var warn = '';
        if (ev.status === 'open') {
          var startMs = ev.starts_at ? new Date(ev.starts_at).getTime() : 0;
          if (startMs && startMs < Date.now() && !ev.ready_at) { warn += '<span class="pb-events__warn">시작 시간 지남 · [준비완료]를 눌러야 시작돼요</span>'; }
          if (!Number(ev.prize_total)) { warn += '<span class="pb-events__warn">경품 없음 · 시작할 수 없어요</span>'; }
          if (!Number(ev.participants)) { warn += '<span class="pb-events__warn">참가 볼 없음</span>'; }
        }
        if (ev.status === 'open' && ev.autostart_note) { warn += '<span class="pb-events__warn">' + esc(ev.autostart_note) + '</span>'; }
        h += '<li class="pb-events__row"><button type="button" class="pb-events__btn' + (s.hostId === ev.id ? ' is-on' : '') + '" data-pb-pick="' + esc(ev.id) + '">' +
          '<span class="pb-events__top"><b>' + esc(ev.title) + '</b><span class="pb-badge pb-badge--' + esc(ev.status) + '">' + esc(stLabel(ev.status)) + '</span></span>' +
          '<span class="pb-events__meta">경품 ' + num(ev.prize_drawn) + '/' + num(ev.prize_total) + ' · 참가 볼 ' + num(ev.participants) + '개' +
          (ev.starts_at ? ' · 시작 ' + esc(stamp(ev.starts_at)) : '') + '</span>' + warn + '</button></li>';
      });
      h += '</ul>';
    }

    /* v453: 만들기는 별도 화면으로 — 목록에는 들어가는 버튼만 */
    h += '<div class="pb-foot pb-foot--tight"><button type="button" class="btn btn--primary btn--small" data-pb-newroom="1">＋ 방 만들기</button></div>';

    }
    var ev = s.ev;
    if (s.hostId && ev) {
      h += '<p class="pb-note">지금 고른 방: <b>' + esc(ev.title) + '</b> · ' + esc(stLabel(ev.status)) + '</p>';

      /* 2. 참가자 정하기 */
      h += '<h4 class="pb-h4">2. 참가자 정하기 (핀볼 개수)</h4>';
      if (ev.status === 'draft' || ev.status === 'open') {
        var seenM = {}, people = 0;
        s.entries.forEach(function (en) { var k = en.member_key || en.entry_id; if (!seenM[k]) { seenM[k] = true; people += 1; } });
        var fullBalls = s.entries.length >= 200;
        var fullPeople = people >= 50;
        h += '<div class="pb-foot pb-foot--tight">' +
          '<button type="button" class="btn btn--primary btn--small" data-pb-sync="1"' + (fullBalls || fullPeople ? ' disabled' : '') + '>볼 가진 사람 자동 포함</button>' +
          '<span class="pb-note">참가 ' + num(people) + '명 · 볼 ' + num(s.entries.length) + '개 (최대 200개 · 50명)</span>' +
          '</div>';
        h += '<p class="pb-note pb-note--small">문파원을 고르고 [볼 전부 넣기]를 누르면 그 사람이 가진 핀볼이 한 번에 들어갑니다. 한 사람당 최대 4개(무제한은 4개)예요.</p>';
        h += '<div class="pb-form pb-form--row"><select id="pb-member">' + memberOptions() + '</select>' +
          '<button type="button" class="btn btn--ghost btn--small" data-pb-entry-add="1"' + (fullBalls ? ' disabled' : '') + '>볼 전부 넣기</button></div>';
        if (fullBalls || fullPeople) {
          h += '<p class="pb-note pb-note--warn">' + (fullBalls ? '참가 볼이 200개를 채웠어요.' : '번호가 50명을 채웠어요.') + ' 더 넣으려면 하나를 빼 주세요.</p>';
        }
        /* v469: 문파원 번호는 99번까지 — 100번째부터는 번호를 못 받으니 미리 알린다 */
        var noMissing = s.entries.filter(function (en) { return !en.no; }).length;
        if (noMissing) {
          h += '<p class="pb-note pb-note--warn">번호가 없는 문파원이 ' + num(noMissing) + '명 있어요. 문파원 번호는 99번까지라 100번째부터는 번호를 받지 못하고, 번호가 겹치면 등수를 정확히 셀 수 없어요.</p>';
        }
      } else {
        h += '<p class="pb-note">' + esc(stLabel(ev.status)) + ' 상태라 참가자를 바꿀 수 없어요. 바꾸려면 마감 뒤 [같은 설정으로 새 판 열기]를 써 주세요.</p>';
      }
      h += '<h4 class="pb-h4">참가 볼</h4>' + hostEntriesHtml();

      /* 3. 상품 정하기 */
      h += '<h4 class="pb-h4">3. 상품 정하기</h4>' + prizesHtml(true);
      if (ev.status === 'draft' || ev.status === 'open') { h += prizeFormHtml(); }

      /* 4. 시작 시간 */
      h += '<h4 class="pb-h4">4. 시작 시간</h4>';
      h += '<div class="pb-form pb-form--row"><input type="datetime-local" id="pb-start-at" value="' + esc(toLocalInput(ev.starts_at)) + '">' +
        '<button type="button" class="btn btn--ghost btn--small" data-pb-start-save="1"' + (ev.status === 'closed' ? ' disabled' : '') + '>시간 저장</button></div>';
      h += '<p class="pb-note">' + (ev.starts_at ? ('정한 시작 시간: ' + esc(stampFull(ev.starts_at)) + ' (한국 시간)') : '아직 시작 시간을 정하지 않았어요.') + '</p>';
      if (ev.ready_at && ev.status === 'open') {
        h += '<p class="pb-note pb-note--ok">' + esc(hhmm(ev.starts_at)) + '에 자동으로 시작됩니다. (준비완료됨)</p>';
      } else if (ev.starts_at && ev.status === 'open') {
        h += '<p class="pb-note">준비완료를 누르면 시작 시간에 자동으로 시작됩니다.</p>';
      }
      if (ev.autostart_note) { h += '<p class="pb-note">' + esc(ev.autostart_note) + '</p>'; }

      /* 5. 맵 정하기 — 판에 이미 있는 맵 5개를 그대로 고른다 */
      var curMap = mapIdxOf(ev);
      h += '<h4 class="pb-h4">5. 맵 정하기</h4>';
      h += '<div class="pb-maps">';
      MAP_LIST.forEach(function (m, i) {
        h += '<button type="button" class="pb-maps__btn' + (i === curMap ? ' is-on' : '') + '" data-pb-map="' + i + '"' +
          (ev.status === 'closed' ? ' disabled' : '') + '>' +
          '<span class="pb-maps__no">' + (i + 1) + '</span>' +
          '<span class="pb-maps__name">' + esc(m.name) + '<span class="pb-maps__desc">' + esc(m.desc) + '</span></span>' +
          '<span>' + (i === curMap ? '선택됨' : '') + '</span></button>';
      });
      h += '</div>';
      h += '<p class="pb-note">지금 고른 맵: <b>' + esc(MAP_LIST[curMap].name) + '</b>' +
        (ev.status === 'closed' ? ' · 마감된 방이라 바꿀 수 없어요' : '') + '</p>';

      /* 6. 맵 화면 — 실제 판 그대로 (아래 칸에 판 페이지를 그대로 띄운다) */
      h += '<h4 class="pb-h4">6. 맵 화면</h4>';
      h += '<div class="pb-map-prev-slot" data-pb-map-slot="1"></div>';
      h += '<p class="pb-note">7번 [준비완료]를 누르면 이 판 그대로 시작 시간에 진행돼요.</p>';
      if (!s.entries.length) {
        h += '<p class="pb-note pb-note--warn">아직 참가 볼이 없어서 판에 예시 볼이 보여요. 2번에서 참가자를 넣으면 이 판에 그 볼들이 서요.</p>';
      }

      /* 7. 시작 */
      h += '<h4 class="pb-h4">7. 시작</h4>';
      if (ev.status === 'running') {
        h += '<div class="pb-foot pb-foot--tight">' +
          '<button type="button" class="btn btn--ghost btn--small pb-danger" data-pb-status="closed">마감</button>' +
          '</div>';
        h += '<p class="pb-note pb-note--ok">진행 중이에요. [마감]을 누르면 등수와 경품이 확정돼요. 볼은 [참가자 화면 보기]의 라이브 화면에서 떨어뜨려요.</p>';
      } else if (ev.status === 'closed') {
        h += '<p class="pb-note">마감된 방이에요. 다시 열려면 [같은 설정으로 새 판 열기]를 써 주세요.</p>';
        /* v506 (준형님 12/15, 23회차 검토): 확정이 끝난 판은 다시 계산되는 경로가 없다.
           강퇴가 나중에 일어나면 그 판 등수 자리가 비어 보이므로 사실대로 알린다(자동·수동 재계산 없음). */
        h += '<p class="pb-note pb-note--small">강퇴자가 있으면 그 판 등수 자리가 비어 보일 수 있어요. 지금은 자동으로 다시 매기지 않아요.</p>';
      } else {
        h += '<div class="pb-foot pb-foot--tight">' +
          (ev.ready_at
            ? '<button type="button" class="btn btn--ghost btn--small" data-pb-ready="0">준비완료 취소</button>'
            : '<button type="button" class="btn btn--primary btn--small" data-pb-ready="1">준비완료</button>') +
          '<button type="button" class="btn btn--ghost btn--small pb-danger" data-pb-status="closed">마감</button>' +
          '</div>';
        if (ev.ready_at) {
          h += '<p class="pb-note pb-note--ok">' + esc(hhmm(ev.starts_at)) + '에 자동으로 시작됩니다. 그 전에 [준비완료 취소]를 누르면 자동 시작하지 않아요.</p>';
        } else {
          h += '<p class="pb-note">[준비완료]를 누르면 시작 시간에 자동으로 시작돼요. 누르지 않으면 시작 시간이 지나도 자동으로 시작하지 않아요. 볼은 [참가자 화면 보기]의 라이브 화면에서 떨어뜨려요.</p>';
        }
      }

      /* 그 밖의 도구 */
      h += '<details class="pb-test"><summary>그 밖의 도구 (테스트 · 지급 · 기록)</summary>';
      h += '<div class="pb-foot pb-foot--tight">' +
        '<button type="button" class="btn btn--ghost btn--small" data-pb-drop="1"' + (ev.status === 'running' ? '' : ' disabled') + '>볼 하나 떨어뜨리기</button>' +
        '<button type="button" class="btn btn--ghost btn--small" data-pb-draw-all="1"' + (ev.status === 'running' ? '' : ' disabled') + '>끝까지 진행</button>' +
        '<button type="button" class="btn btn--ghost btn--small" data-pb-view="1">참가자 화면 보기</button>' +
        '<button type="button" class="btn btn--ghost btn--small" data-pb-sim="1">🧪 시뮬레이션 (오즈 판 · 기록 안 남김)</button>' +
        '</div>';
      h += '<p class="pb-note">가짜 이름과 볼 개수를 넣어 판을 미리 돌려볼 수 있어요. 서버에는 아무것도 남지 않습니다.</p>';
      if (!s.payout) {
        h += '<p class="pb-note pb-note--warn">지급 스위치가 꺼져 있어 당첨은 기록만 남아요. 켜면 아래 [밀린 지급 처리]로 한 번에 지급할 수 있어요.</p>';
      }
      h += '<div class="pb-foot pb-foot--tight">' +
        '<button type="button" class="btn btn--ghost btn--small" data-pb-payout="1"' + (s.payout ? '' : ' disabled') + '>밀린 지급 처리</button>' +
        '</div>';
      h += '<h4 class="pb-h4">진행 기록</h4>' + stepsHtml();
      h += weeklyHtml();
      h += '<div class="pb-foot"><button type="button" class="btn btn--ghost btn--small" data-pb-cancel="1"' +
        (s.payout && ev.status !== 'closed' ? '' : ' disabled') + '>이벤트 취소 (원칙적으로 쓰지 않아요)</button>' +
        (ev.status === 'closed' ? '<button type="button" class="btn btn--primary btn--small" data-pb-reopen="1">🔁 같은 설정으로 새 판 열기</button>' : '') +
        '</div>';
      h += '</details>';
    } else {
      h += weeklyHtml();
    }
    h += '<div class="pb-foot"><button type="button" class="btn btn--ghost btn--small" data-pb-back="1">← 참가자 화면</button></div>';
    return h;
  }

  /* 운영진 화면: 판(6번 맵 화면)을 맨 위에 두고, 나머지 설정 칸은 접힌 상자에 담는다 */
  function foldHostSettings(inner) {
    var kids = Array.prototype.slice.call(inner.children);
    var start = -1, i;
    for (i = 0; i < kids.length; i++) {
      if (kids[i].tagName === 'H4' && /^6\./.test((kids[i].textContent || '').trim())) { start = i; break; }
    }
    if (start <= 0) { return; }
    var det = document.createElement('details');
    det.className = 'pb-test pb-host-settings';
    var sum = document.createElement('summary');
    sum.textContent = '설정 펼치기 (1~7 · 방 만들기 · 참가자 · 상품 · 시작 시간 · 맵)';
    det.appendChild(sum);
    kids.slice(0, start).forEach(function (el) {
      if (el.className && String(el.className).indexOf('pb-msg') >= 0) { return; }
      det.appendChild(el);
    });
    inner.appendChild(det);
    inner.classList.add('pb-host-board');
  }

  /* 화면을 다시 그릴 때마다 올린다. 예전에 걸어 둔 '판 붙이기' 타이머가 목록 화면에
     판을 다시 붙여 놓는 일을 막는다. */
  var mountGen = 0;

  /* v485 (준형님 12/13 16:05): 폰에서 window.confirm 창이 뜨지 않거나 바로 닫혀
     [마감]을 눌러도 아무 일이 없던 문제 → 앱 안 확인창으로 바꾼다. */
  function pbAsk(text, onYes) {
    var oldAsk = document.getElementById('pb-ask');
    if (oldAsk && oldAsk.parentNode) { oldAsk.parentNode.removeChild(oldAsk); }
    var n = document.createElement('div');
    n.id = 'pb-ask';
    n.className = 'pb-ask';
    n.innerHTML = '<div class="pb-ask__box" role="dialog" aria-modal="true">' +
      '<p class="pb-ask__text">' + esc(text) + '</p>' +
      '<div class="pb-ask__btns">' +
      '<button type="button" class="btn btn--ghost btn--small" data-pb-ask="no">취소</button>' +
      '<button type="button" class="btn btn--primary btn--small" data-pb-ask="yes">확인</button>' +
      '</div></div>';
    document.body.appendChild(n);
    n.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-pb-ask]') : null;
      if (!b) { return; }
      var yes = b.getAttribute('data-pb-ask') === 'yes';
      if (n.parentNode) { n.parentNode.removeChild(n); }
      if (yes && typeof onYes === 'function') { onYes(); }
    });
  }

  /* v485: 마감 실행(확인창에서 확인을 눌렀을 때) */
  function doCloseEvent(s) {
    s.recFlushed = false;
    try { flushRec(); } catch (e) {}
    act(api().setStatus(s.hostId, 'closed'), function () {
      s.msg = '마감했어요. 등수는 서버가 기록으로 계산하고 있어요 — 끝나면 화면에 채워져요.';
      if (s.view === 'host') { return loadHost().then(function () { return pickHost(s.hostId); }); }
      return refreshEvent(0);
    });
  }
  /* v486 (준형님 12/13 16:16): 기록이 0건이면 그 사실을 먼저 알리고 한 번 더 확인받는다.
     (기록이 없으면 등수·경품이 확정되지 않는데 그대로 마감되던 문제) */
  function closeEventNow(s) {
    s = s || S();
    if (!s.hostId) { s.msg = '이벤트를 먼저 골라 주세요.'; render(); return; }
    var ask = function (hasRec) {
      var text = hasRec
        ? '지금 마감할까요? 마감하면 등수와 경품이 확정되고 이 판은 되돌릴 수 없어요.'
        : '이 판은 화면 기록이 없어 등수·경품이 확정되지 않습니다. 그래도 마감할까요?';
      pbAsk(text, function () { doCloseEvent(s); });
    };
    var p = null;
    try { p = (s.api && s.api.recording) ? s.api.recording(s.hostId) : null; } catch (e) { p = null; }
    if (p && p.then) {
      p.then(function (rec) { ask(!!(rec && rec.chunks && rec.chunks.length)); }, function () { ask(false); });
      return;
    }
    ask(false);
  }

  function render() {
    var s = S();
    mountGen += 1;
    var node = document.getElementById(SHEET_ID);
    if (!node) { return; }
    var title = document.getElementById('pb-title');
    if (title) {
      title.textContent = s.view === 'host' ? '🛠 핀볼 운영진 화면'
        : (s.view === 'event' && s.ev ? '🎯 ' + s.ev.title : '🎯 핀볼 이벤트');
    }
    var body = document.getElementById('pb-body');
    if (!body) { return; }
    /* 판(오즈 페이지)은 body 안에서 다시 그리지 않는다 — 새로 그리면 페이지가 매번 다시 열려 판이 꺼진다.
       판은 body에 붙여 두고, 그릴 때마다 새 자리(slot) 위에 겹쳐 놓는다. */
    var keepFrame = document.getElementById('pb-oz-frame');
    if (keepFrame && s.view !== 'event') { keepFrame.remove(); keepFrame = null; }
    var oldPrev = document.getElementById('pb-map-prev');
    if (oldPrev && s.view !== 'host') { oldPrev.remove(); }
    /* 판 iframe을 body 안에서 다시 그리면 페이지가 새로 열려 재생이 끊긴다.
       내용은 안쪽 상자에만 다시 그리고, 판은 body에 그대로 둔다. */
    var inner = document.getElementById('pb-body-inner');
    if (!inner) {
      inner = document.createElement('div');
      inner.id = 'pb-body-inner';
      body.insertBefore(inner, body.firstChild);
    }
    inner.innerHTML = s.view === 'host' ? hostHtml() : (s.view === 'event' ? eventHtml() : listHtml());
    if (s.view === 'host' && !canOperate()) {
      Array.prototype.forEach.call(inner.querySelectorAll(
        '[data-pb-status],[data-pb-sync],[data-pb-entry-add],[data-pb-entry-del],[data-pb-member-del],[data-pb-prize-add],' +
        '[data-pb-prize-del],[data-pb-drop],[data-pb-draw-all],[data-pb-payout],[data-pb-handover],' +
        '[data-pb-cancel],[data-pb-delete],[data-pb-reopen],[data-pb-create],[data-pb-weekly-grant],[data-pb-start-save],[data-pb-map],[data-pb-ready]'
      ), function (b) { b.disabled = true; });
    }
    if (s.view === 'event') { placeOzFrame(body, keepFrame); }
    if (s.view === 'host') { mountMapPreview(); }
    /* v464: 기록 올리기는 화면 종류와 상관없이 '진행 중인 판'이면 시작한다
       (설정 화면·미리보기에서 진행하는 경우 기록이 통째로 비던 문제) */
    if (s.ev && s.ev.status === 'running' && canOperate()) {
      startRecUpload();
    } else if (!s.ev || s.ev.status !== 'running') {
      if (s.recTimer) { flushRec(); }
      stopRecUpload();
    }
    bind();
    if (s.view === 'event' && !s.fsOpen) { mountBoard(); } else { stopBoard(); }
  }

  /* ---------------- 동작 ---------------- */
  function bind() {
    var body = document.getElementById('pb-body');
    if (!body) { return; }
    body.oninput = function (e) {
      var t = e.target;
      if (!t || !t.id) { return; }
      if (t.id === 'pb-new-title') { S().form.title = t.value; }
      else if (t.id === 'pb-new-note') { S().form.note = t.value; }
      else if (t.id === 'pb-new-start') { S().form.start = t.value; }
      else if (t.id === 'pb-start-at') { S().startDraft = t.value; }
      else if (t.id === 'pb-search') { S().form.search = t.value; render(); }
      else if (t.id === 'pb-internal-new') { S().form.newInternal = t.value; }
      else if (t.id === 'pb-point') { S().form.point = t.value; }
      else if (t.id === 'pb-pos') { S().form.pos = Number(t.value) || 1; }
      else if (t.id === 'pb-member') { S().form.member = t.value; }
      else if (t.id === 'pb-buy-count') { S().buyCount = Number(t.value) || 1; }
    };
    body.onclick = function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-pb-buy],[data-pb-open],[data-pb-back],[data-pb-replay],[data-pb-staff],[data-pb-host],[data-pb-reload],[data-pb-pick],[data-pb-create],[data-pb-newroom],[data-pb-create-cancel],[data-pb-roomback],[data-pb-real],[data-pb-status],[data-pb-sync],[data-pb-prize-add],[data-pb-prize-del],[data-pb-kind],[data-pb-pick-item],[data-pb-internal-add],[data-pb-internal-del],[data-pb-handover],[data-pb-entry-add],[data-pb-entry-del],[data-pb-member-del],[data-pb-drop],[data-pb-draw-all],[data-pb-payout],[data-pb-weekly-preview],[data-pb-weekly-grant],[data-pb-cancel],[data-pb-delete],[data-pb-reopen],[data-pb-view],[data-pb-start-save],[data-pb-map],[data-pb-ready],[data-pb-fs],[data-pb-sim],[data-pb-dropnow],[data-pb-closenow],[data-pb-unl]') : null;
      if (!t) { return; }
      var s = S();
      if (t.hasAttribute('data-pb-buy')) {
        var n = Number((document.getElementById('pb-buy-count') || {}).value || s.buyCount || 1);
        var price = n * (s.myBalls.price || 3000);
        if (!window.confirm('볼 ' + n + '개를 ' + num(price) + 'P로 살까요?')) { return; }
        act(api().buyBalls(n), function (res) {
          s.msg = '볼 ' + n + '개를 샀어요 · 남은 포인트 ' + num((res && res.balance) || 0) + 'P';
          return loadList().then(loadMyBalls).then(function () { render(); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-open')) { openEvent(t.getAttribute('data-pb-open')); return; }
      if (t.hasAttribute('data-pb-back')) { stopPoll(); s.view = 'list'; s.ev = null; s.msg = ''; s.weekly = null; render(); loadList(); return; }
      if (t.hasAttribute('data-pb-fs')) { fsOpenAgain(); return; }
      if (t.hasAttribute('data-pb-unl')) {
        var unlId = t.getAttribute('data-pb-unl');
        var unlOn = t.getAttribute('data-pb-unl-on') === '1';
        if (typeof api().unlimitedSet !== 'function') { return; }
        t.disabled = true;
        api().unlimitedSet(unlId, unlOn).then(function () {
          return api().unlimitedList();
        }).then(function (res) {
          S().unlimited = (res && res.members) || [];
          render();
        }, function (err) {
          S().msg = (err && err.message) || '무제한 설정을 바꾸지 못했어요.';
          render();
        });
        return;
      }
      if (t.hasAttribute('data-pb-replay')) { replay(); return; }
      if (t.hasAttribute('data-pb-reload')) { loadList(); return; }
      if (t.hasAttribute('data-pb-staff') || t.hasAttribute('data-pb-host')) { s.staffView = 'list'; loadHost(); return; }
      if (t.hasAttribute('data-pb-view')) { s.view = 'event'; s.replaying = false; render(); if (s.ev && s.ev.status === 'running') { startPoll(); } return; }
      if (t.hasAttribute('data-pb-pick')) { s.staffView = 'room'; pickHost(t.getAttribute('data-pb-pick')); return; }
      if (t.hasAttribute('data-pb-roomback')) { s.staffView = 'list'; s.hostId = null; render(); return; }
      if (t.hasAttribute('data-pb-newroom')) {
        S().staffView = 'create';
        S().msg = '';
        render();
        return;
      }
      if (t.hasAttribute('data-pb-create-cancel')) {
        S().staffView = 'list';
        S().msg = '';
        render();
        return;
      }
      if (t.hasAttribute('data-pb-create')) {
        var title = String(s.form.title || '').trim();
        if (!title) { s.msg = '이벤트 이름을 적어 주세요.'; render(); return; }
        var startVal = String(s.form.start || '');
        var startIso = startVal ? new Date(startVal).toISOString() : null;
        act(api().create(title, s.form.note || ''), function (res) {
          s.form.title = ''; s.form.note = ''; s.form.start = '';
          var added = (res && res.auto_entries) || 0;
          var newId = res && res.id;
          var chain = Promise.resolve(null);
          if (newId && api().setStart && startIso) { chain = chain.then(function () { return api().setStart(newId, startIso); }); }
          if (newId && api().setStatus) { chain = chain.then(function () { return api().setStatus(newId, 'open'); }); }
          return chain.then(function () {
            var note = (added ? ('방을 열고 볼 가진 사람 ' + added + '명을 자동으로 넣었어요') : '방을 열었어요. 볼 가진 사람이 없어 참가자는 비어 있어요') +
              (startIso ? (' · 시작 ' + stampFull(startIso)) : '');
            S().staffView = 'list';   /* v453: 만들면 목록 화면으로 돌아온다 */
            if (!newId) { S().msg = note; return loadHost(); }
            return loadHost().then(function () {
              return pickHost(newId).then(function () { S().msg = note; render(); });
            });
          });
        });
        return;
      }
      if (t.hasAttribute('data-pb-sim')) { openSim(); return; }
      if (t.hasAttribute('data-pb-map')) {
        if (!s.hostId) { s.msg = '방을 먼저 골라 주세요.'; render(); return; }
        var mi = parseInt(t.getAttribute('data-pb-map'), 10) || 0;
        act(api().setMap(s.hostId, mi), function () {
          return pickHost(s.hostId).then(function () {
            applyMapPreview(true);
            S().msg = '맵을 ' + MAP_LIST[mi].name + '로 정했어요.';
            render();
          });
        });
        return;
      }
      if (t.hasAttribute('data-pb-start-save')) {
        if (!s.hostId) { s.msg = '방을 먼저 골라 주세요.'; render(); return; }
        var vStart = String((document.getElementById('pb-start-at') || {}).value || '');
        if (!vStart) { s.msg = '시작 시간을 골라 주세요.'; render(); return; }
        var pickMs = Date.parse(vStart);
        if (isNaN(pickMs)) { s.msg = '시작 시간을 다시 골라 주세요.'; render(); return; }
        if (pickMs < Date.now() - 60000) {
          s.msg = '지난 시간이에요(' + stampFull(new Date(pickMs).toISOString()) + '). 앞으로 시간을 골라 주세요.';
          render(); return;
        }
        var isoStart = new Date(pickMs).toISOString();
        act(api().setStart(s.hostId, isoStart), function () {
          return pickHost(s.hostId).then(function () {
            S().msg = '시작 시간을 ' + stamp(isoStart) + ' (한국 시간)로 정했어요.';
            render();
          });
        });
        return;
      }
      if (t.hasAttribute('data-pb-ready')) {
        if (!s.hostId) { s.msg = '방을 먼저 골라 주세요.'; render(); return; }
        var wantReady = t.getAttribute('data-pb-ready') === '1';
        act(api().setReady(s.hostId, wantReady), function () {
          return pickHost(s.hostId).then(function () {
            S().msg = wantReady ? '준비완료했어요. 시작 시간이 되면 자동으로 시작됩니다.' : '준비완료를 취소했어요. 자동으로 시작하지 않습니다.';
            render();
          });
        });
        return;
      }
      if (t.hasAttribute('data-pb-status')) {
        var next = t.getAttribute('data-pb-status');
        if (!s.hostId) { s.msg = '이벤트를 먼저 골라 주세요.'; render(); return; }
        /* v477: 마감은 되돌릴 수 없어서(마감한 판은 다시 열리지 않음) 한 번 더 묻는다 */
        if (next === 'closed') { closeEventNow(s); return; }
        /* v462: 마감 전에 남은 기록을 먼저 올린다(화면을 옮겨 다녀도 기록이 남게) */
        if (next === 'closed') { s.recFlushed = false; try { flushRec(); } catch (e) {} }
        if (next === 'running') {
          /* v392 (준형님 지시 2:34): 시작만 한다. 볼은 운영진이 라이브 화면에서 [볼 떨어뜨리기]로 떨어뜨린다. */
          act(api().setStatus(s.hostId, next), function () {
            s.msg = '시작했어요. [참가자 화면 보기]에서 라이브 화면을 띄우고 [볼 떨어뜨리기]를 눌러 주세요.';
            return loadHost().then(function () { return pickHost(s.hostId); });
          });
          return;
        }
        act(api().setStatus(s.hostId, next), function (res) {
          var added = (res && res.auto_entries) || 0;
          if (added) { s.msg = '볼 가진 사람 ' + added + '명을 자동으로 넣었어요'; }
          return loadHost().then(function () { return pickHost(s.hostId); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-sync')) {
        if (!s.hostId) { return; }
        s.hostSettings = true;
        act(api().entriesFillAll(s.hostId), function (res) {
          var people = (res && res.people) || 0, balls = (res && res.added) || 0;
          var skipCap = (res && res.skipped_cap) || 0;
          s.msg = people
            ? ('볼 가진 사람 ' + num(people) + '명 · 볼 ' + num(balls) + '개를 넣었어요' +
               (skipCap ? ' · 이미 4개인 사람 ' + num(skipCap) + '명은 건너뛰었어요' : ''))
            : '새로 넣을 사람이 없어요(이미 다 들어갔거나 가진 볼이 없어요).';
          var keepMsg2 = s.msg;
          return pickHost(s.hostId).then(function () { return loadHost(); }).then(function () { S().msg = keepMsg2; render(); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-kind')) {
        s.form.kind = t.getAttribute('data-pb-kind');
        s.form.itemId = ''; s.form.point = ''; s.msg = '';
        render();
        return;
      }
      if (t.hasAttribute('data-pb-pick-item')) {
        s.form.itemId = t.getAttribute('data-pb-pick-item');
        s.msg = '';
        render();
        return;
      }
      if (t.hasAttribute('data-pb-internal-add')) {
        var iname = String(s.form.newInternal || '').trim();
        if (!iname) { s.msg = '아이템 이름을 적어 주세요.'; render(); return; }
        act(api().internalItemAdd(iname), function () {
          s.form.newInternal = '';
          s.internal = null;
          s.msg = '목록에 추가했어요.';
          return loadHost();
        });
        return;
      }
      if (t.hasAttribute('data-pb-internal-del')) {
        var delId = t.getAttribute('data-pb-internal-del');
        if (!window.confirm('목록에서 뺄까요? 이미 넣은 경품에는 영향이 없어요.')) { return; }
        act(api().internalItemDelete(delId), function () {
          if (String(s.form.itemId) === String(delId)) { s.form.itemId = ''; }
          s.internal = null;
          s.msg = '목록에서 뺐어요.';
          return loadHost();
        });
        return;
      }
      if (t.hasAttribute('data-pb-prize-add')) {
        if (!s.hostId) { return; }
        var kind = s.form.kind || 'item';
        var prize = { kind: kind, position: Number(s.form.pos) || 1 };
        if (kind === 'point') {
          prize.point = Number(s.form.point) || 0;
          if (!prize.point) { s.msg = '포인트 값을 적어 주세요.'; render(); return; }
        } else {
          prize.itemId = s.form.itemId || '';
          if (!prize.itemId) {
            s.msg = kind === 'item' ? '상점 아이템을 목록에서 골라 주세요.' : '도깨비의세계 아이템을 목록에서 골라 주세요.';
            render(); return;
          }
        }
        act(api().prizeAdd(s.hostId, prize), function () {
          s.form.itemId = ''; s.form.point = ''; s.form.search = '';
          return pickHost(s.hostId).then(function () { return loadHost(); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-prize-del')) {
        if (!window.confirm('이 경품을 목록에서 지울까요? 아직 뽑지 않은 경품만 지울 수 있어요.')) { return; }
        act(api().prizeRemove(t.getAttribute('data-pb-prize-del')), function () {
          return pickHost(s.hostId).then(function () { return loadHost(); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-handover')) {
        var pid = t.getAttribute('data-pb-handover');
        var cur = (s.prizes || []).filter(function (p) { return p.id === pid; })[0];
        var done = !(cur && cur.handed_over_at);
        act(api().prizeHandover(pid, done), function () {
          s.msg = done ? '전달 완료로 표시했어요' : '전달 체크를 풀었어요';
          return pickHost(s.hostId);
        });
        return;
      }
      if (t.hasAttribute('data-pb-entry-add')) {
        var sel = document.getElementById('pb-member');
        var mid = s.form.member || (sel && sel.value);
        if (!s.hostId || !mid) { s.msg = '문파원을 골라 주세요.'; render(); return; }
        s.hostSettings = true;   /* v466: 참가자를 넣는 동안 판 화면으로 넘어가지 않는다 */
        act(api().entryFill(s.hostId, mid), function (res) {
          var name = (res && res.nickname) || '';
          var no = (res && res.no) || 0;
          var added = (res && res.added) || 0;
          var unl = !!(res && res.unlimited);
          if (added > 0) {
            s.msg = (no ? num(no) + '번 ' : '') + name + (unl ? ' · 무제한' : '') + ' · 볼 ' + num(added) + '개 들어감';
          } else if ((res && res.reason) === 'cap') {
            s.msg = (no ? num(no) + '번 ' : '') + name + '은(는) 이미 ' + num((res && res.have) || 4) + '개예요 · 한 사람당 최대 4개까지 들어갑니다';
          } else if ((res && res.reason) === 'no_balls') {
            s.msg = (no ? num(no) + '번 ' : '') + name + '은(는) 가진 볼이 없어 넣을 수 없어요';
          } else if ((res && res.reason) === 'full') {
            s.msg = '참가 볼이 200개를 채워 더 넣을 수 없어요';
          } else {
            s.msg = '넣지 못했어요.';
          }
          var keepMsg = s.msg;
          s.form.member = '';
          /* v467: loadHost()가 안내 문구를 지우므로 목록을 불러온 뒤 다시 넣는다 */
          return pickHost(s.hostId).then(function () { return loadHost(); }).then(function () { S().msg = keepMsg; render(); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-member-del')) {
        var mids = String(t.getAttribute('data-pb-member-del') || '').split(',').filter(Boolean);
        if (!mids.length) { return; }
        if (!window.confirm('이 사람 볼 ' + mids.length + '개를 모두 뺄까요?')) { return; }
        s.hostSettings = true;
        var chain = Promise.resolve();
        mids.forEach(function (eid) {
          chain = chain.then(function () { return api().entryRemoveOne(eid); });
        });
        act(chain, function () { return pickHost(s.hostId).then(function () { return loadHost(); }); });
        return;
      }
      if (t.hasAttribute('data-pb-entry-del')) {
        s.hostSettings = true;
        act(api().entryRemoveOne(t.getAttribute('data-pb-entry-del')), function () {
          return pickHost(s.hostId).then(function () { return loadHost(); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-dropnow')) {
        if (!s.hostId) { return; }
        act(api().drawNext(s.hostId, true), function (res) {
          var n = (res && res.dropped_count) || 0;
          s.msg = '볼 ' + n + '개를 떨어뜨렸어요. 다 내려온 뒤 [마감]을 누르면 등수와 경품이 확정돼요.';
          return refreshEvent(0);
        });
        return;
      }
      if (t.hasAttribute('data-pb-closenow')) {
        if (!s.hostId) { return; }
        /* v477: 마감은 되돌릴 수 없어서 한 번 더 묻는다 */
        /* v485: 앱 안 확인창 */
        closeEventNow(s);
        return;
      }
      if (t.hasAttribute('data-pb-drop') || t.hasAttribute('data-pb-draw-all')) {
        var all = t.hasAttribute('data-pb-draw-all');
        if (!s.hostId) { return; }
        if (all && !window.confirm('남은 볼이 하나가 될 때까지 한 번에 진행할까요? (기록은 한 개씩 남아요)')) { return; }
        act(api().drawNext(s.hostId, all), function (res) {
          var n = (res && res.dropped_count) || 0;
          s.msg = res && res.finished ? ('경기가 끝났어요 · 볼 ' + n + '개가 떨어졌어요') : ('볼 ' + n + '개가 떨어졌어요');
          return pickHost(s.hostId).then(function () { return loadHost(); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-payout')) {
        if (!s.hostId) { return; }
        act(api().payoutPending(s.hostId), function (res) {
          s.msg = '밀린 지급 ' + num((res && res.count) || 0) + '건을 처리했어요' +
            (res && res.skipped ? (' · ' + num(res.skipped) + '건은 강퇴·차단 계정이라 건너뛰었어요') : '');
          return pickHost(s.hostId).then(function () { return loadHost(); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-weekly-preview')) {
        act(api().weeklyPreview(), function (res) {
          s.weekly = res || null;
          s.msg = res ? ('정산 대상 ' + num(res.count) + '명') : '';
          render();
        });
        return;
      }
      if (t.hasAttribute('data-pb-weekly-grant')) {
        if (!window.confirm('주간 정산을 지급할까요? (볼과 포인트가 바로 들어가요)')) { return; }
        act(api().weeklyGrant(), function (res) {
          if (res && res.ok === false) {
            s.msg = res.message || '지급 스위치가 꺼져 있어요.';
          } else {
            s.msg = '정산 완료 · ' + num((res && res.members) || 0) + '명 · 볼 ' + num((res && res.balls_granted) || 0) +
              '개 · 포인트 ' + num((res && res.points_granted) || 0) + '건';
          }
          s.weekly = null;
          render();
          return loadHost();
        });
        return;
      }
      if (t.hasAttribute('data-pb-reopen')) {
        if (!s.hostId) { s.msg = '이벤트를 먼저 골라 주세요.'; render(); return; }
        if (!window.confirm('같은 경품과 참가 볼로 새 판을 엽니다. 지난 판 기록은 그대로 남아 다시보기로 볼 수 있어요. 열까요?')) { return; }
        act(api().reopenCopy(s.hostId), function (res) {
          s.msg = '새 판을 열었어요 · 경품 ' + num((res && res.prizes) || 0) + ' · 참가 볼 ' + num((res && res.entries) || 0) + '개';
          var newId = res && res.id;
          s.hostId = null; s.ev = null;
          return loadHost().then(function () { if (newId) { return pickHost(newId); } });
        });
        return;
      }
      if (t.hasAttribute('data-pb-real')) {
        if (!s.hostId) { return; }
        var wantReal = t.getAttribute('data-pb-real') === '1';
        act(api().setReal(s.hostId, wantReal), function () {
          s.msg = wantReal ? '실제 이벤트로 표시했어요. 마감 뒤 최근 5판을 넘기면 보관 대상이 돼요.' : '실제 이벤트 표시를 껐어요. 이 방 기록은 지우지 않아요.';
          return pickHost(s.hostId).then(function () { return loadHost(); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-delete')) {
        if (!s.hostId) { return; }
        var delTarget = s.hostId;
        act(api().deleteInfo(delTarget).then(function (info) {
          var force = false;
          if (!info || (!info.can_delete && !info.can_force)) {
            throw new Error((info && (info.force_reason || info.reason)) || '이 방은 지울 수 없어요.');
          }
          var ask;
          if (!info.can_delete && info.can_force) {
            /* 당첨 기록은 있지만 포인트 지급이 없는 테스트 이벤트 — 백업하고 지울 수 있다 */
            force = true;
            ask = '이 방에는 당첨 기록 ' + num(info.drawn) + '건이 있지만 포인트 지급은 없어요.\n' +
                  '지우면 참가 ' + num(info.entries) + ' · 진행 ' + num(info.steps) + ' · 경품 ' + num(info.prizes) +
                  ' 기록이 백업 표에 남고 화면에서는 사라집니다. 지울까요?';
          } else {
            ask = info.records > 0
              ? '이 방을 지우면 기록 ' + num(info.records) + '건(참가 ' + num(info.entries) + ' · 진행 ' + num(info.steps) + ' · 경품 ' + num(info.prizes) + ')이 함께 지워집니다. 지울까요?'
              : '이 방을 지울까요?';
          }
          if (!window.confirm(ask)) { return { skipped: true }; }
          return api().remove(delTarget, force ? '운영진 삭제(테스트)' : '운영진 삭제', force);
        }), function (res) {
          if (res && res.skipped) { return; }
          var doneMsg = '삭제 완료 · 참가 ' + num((res && res.entries) || 0) + ' · 기록 ' + num((res && res.steps) || 0) + '건 정리했어요' +
            (res && res.forced ? ' (백업 표에 남겼어요)' : '') + ' · 지급 기록은 그대로 남아 있어요';
          s.hostId = null; s.ev = null;
          s.staffView = 'list';
          /* v457: loadHost()가 msg를 비우므로 목록을 불러온 뒤에 완료 문구를 다시 넣는다 */
          return loadHost().then(function () { S().msg = doneMsg; render(); });
        });
        return;
      }
      if (t.hasAttribute('data-pb-cancel')) {
        if (!s.hostId) { return; }
        if (!window.confirm('이벤트를 취소할까요? 산 볼은 포인트로 돌려주고 기록은 마감으로 남아요.')) { return; }
        act(api().cancel(s.hostId, '운영진 취소'), function (res) {
          s.msg = '취소 완료 · 환불 ' + num((res && res.refunded) || 0) + 'P';
          return pickHost(s.hostId).then(function () { return loadHost(); });
        });
        return;
      }
    };
  }

  /* ---------------- 큰 화면 (전체 화면 볼 판) ---------------- */
  var FS_ID = 'pb-fs';
  var fsRaf = null, fsBalls = [], fsFrame = 0;
  var FS_ROWS = [{ y: 7, n: 6 }, { y: 17, n: 7 }, { y: 27, n: 6 }, { y: 37, n: 7 },
                 { y: 47, n: 6 }, { y: 57, n: 7 }, { y: 67, n: 6 }, { y: 77, n: 7 }];
  var FS_BUMPS = [[14, 12], [62, 22], [32, 42], [74, 52], [48, 72]];

  function fsPegs() {
    var out = [], r, i;
    for (r = 0; r < FS_ROWS.length; r++) {
      for (i = 0; i < FS_ROWS[r].n; i++) {
        out.push({ x: (i + 0.5) / FS_ROWS[r].n * 100 + (r % 2 ? 4 : -4), y: FS_ROWS[r].y, bump: false });
      }
    }
    for (i = 0; i < FS_BUMPS.length; i++) { out.push({ x: FS_BUMPS[i][0], y: FS_BUMPS[i][1], bump: true }); }
    return out;
  }

  function fsNode() {
    var n = document.getElementById(FS_ID);
    if (n) { return n; }
    n = document.createElement('div');
    n.id = FS_ID;
    n.className = 'pb-fs';
    n.hidden = true;
    document.body.appendChild(n);
    n.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) { return; }
      if (t.closest('[data-pb-fs-exit]')) {
        /* 나가기: 방을 닫고 목록으로 돌아간다. 마지막에 보던 방은 기억해 둔다(운영진이 다시 판 보기를 누를 때 바로 열리게) */
        if (S().ev && S().ev.id) { S().fsLastId = S().ev.id; }
        closeFs();
        S().view = 'list';
        S().ev = null;
        S().entries = [];
        S().steps = [];
        render();
        loadList();
        return;
      }
      if (t.closest('[data-pb-fs-close]')) {
        /* v462: 설정 화면으로 넘어가면 판이 사라져 기록을 못 올린다 — 넘어가기 전에 남은 기록을 먼저 올린다 */
        try { flushRec(); } catch (e) {}
        closeFs();
        /* 운영진은 판에서 ⚙ 설정을 누르면 설정 화면으로 나간다(참가자는 자세히 화면으로) */
        if (staffNow()) { S().hostSettings = true; loadHost(); }
        return;
      }
      if (t.closest('[data-pb-fs-replay]')) { fsReplay(); }
    });
    return n;
  }

  function fsShell() {
    var s = S();
    var ev = s.ev || {};
    var n = fsNode();
    var pegs = fsPegs(), i;
    var narrow = (window.innerWidth || 400) < 620;
    var h = '<div class="pb-fs__top"><span class="pb-fs__ttl">' + esc(ev.title || '핀볼 이벤트') + '</span>' +
      '<span id="pb-fs-live">' + fsLiveHtml() + '</span>' +
      '<span class="pb-fs__count">' + (ev.status === 'closed'
          ? '참가 <b id="pb-fs-part">0</b>개'
          : '남은 볼 <b id="pb-fs-left">0</b>' + (narrow ? '' : ' · 참가 <b id="pb-fs-part">0</b>')) + '</span>' +
      /* v460: 등수 계산이 안 끝났어도 재생(▶)은 항상 연다 — 영상이 먼저 보여야 한다 */
      ((s.steps && s.steps.length) ? '<button type="button" class="pb-fs__mini" data-pb-fs-replay="1">▶' + (narrow ? '' : ' 다시보기') + '</button>' : '') +
      (staffNow() ? '<button type="button" class="pb-fs__mini" data-pb-fs-close="1">⚙' + (narrow ? '' : ' 설정') + '</button>' : '') +
      '<button type="button" class="pb-fs__mini pb-fs__mini--x" data-pb-fs-exit="1" aria-label="나가기">✕' + (narrow ? '' : ' 나가기') + '</button>' +
      '<span class="pb-fs__ver" id="pb-fs-ver"></span></div>' +
      '<div class="pb-fs__field" id="pb-fs-field">' +
      '<iframe id="pb-fs-oz" class="pb-oz-frame pb-fs__oz" src="' + (staffNow() ? ozUrl('staff') : ozUrl('member')) + '" title="핀볼 판"></iframe></div>' +
      '<div class="pb-fs__foot">' +
      '<div class="pb-fs__footrow"><div class="pb-fs__result" id="pb-fs-result">아직 시작 전이에요</div>' +
      '<div class="pb-fs__prizes" id="pb-fs-prizes"></div></div>' +
      '<div class="pb-fs__laneshint" id="pb-fs-lanehint" hidden></div>' +
      '<div class="pb-fs__lanes" id="pb-fs-lanes"></div></div>';
    n.innerHTML = h;
    return n;
  }

  /* 등수 결과 — 폰 폭에서 잘리지 않게 등수마다 한 덩어리로 두고 줄을 바꾼다 (v424) */
  function fsWinners(won) {
    return '<span class="pb-fs__cup">🏆</span>' + won.map(function (e) {
      return '<span class="pb-fs__win">' + e.rank + '등 ' + esc(e.nickname) + '</span>';
    }).join('');
  }

  function fsPaint() {
    var s = S();
    var lanes = document.getElementById('pb-fs-lanes');
    var ents = s.entries || [];
    if (!lanes) { fsFootPaint(ents); return; }
    var stage = revealStage();
    var reveal = (stage === 'all' || stage === 'live');
    var partial = (stage === 'partial');
    var finSet = partial ? finishedKeySet() : null;
    /* 당첨은 경품이 걸린 등수만 — 서버에 저장된 경품 등수(p.position)와 맞춘다 (v427) */
    var prizePos = {};
    (s.prizes || []).forEach(function (p) {
      if (p && (p.status === 'drawn' || p.awarded_nickname)) { prizePos[Number(p.position)] = true; }
    });
    /* v442 준형 님 — 문파원 한 명 = 한 칸. 그 사람 볼들의 등수를 칸 안에 나란히 보여 준다 */
    var noMap = entryNoMap();
    var groups = {}, order = [], gi, g;
    for (gi = 0; gi < ents.length; gi++) {
      var en = ents[gi];
      var enNo = noMap[en.entry_id] || (gi + 1);
      if (!groups[enNo]) { groups[enNo] = { no: enNo, name: en.nickname, mine: false, balls: [], best: 0 }; order.push(enNo); }
      g = groups[enNo];
      g.balls.push(en);
      if (en.mine) { g.mine = true; }
      if (en.rank) { g.best = (!g.best || Number(en.rank) < g.best) ? Number(en.rank) : g.best; }
    }
    /* 등수가 좋은 사람부터 (계산 전이면 번호 순) */
    order.sort(function (a, b) {
      var ra = groups[a].best || 9999, rb = groups[b].best || 9999;
      return ra !== rb ? ra - rb : a - b;
    });
    var cols = Math.min(4, Math.max(2, order.length || 4));
    /* v437: 폰 폭은 세로 스크롤 고정 — 인라인 열 지정을 비워 CSS가 맡게 한다 */
    lanes.style.gridTemplateColumns = ((window.innerWidth || 400) < 620) ? '' : ('repeat(' + cols + ', minmax(0,1fr))');
    var h = '';
    for (gi = 0; gi < order.length; gi++) {
      g = groups[order[gi]];
      var isWin = !!(reveal && g.best && prizePos[g.best]);
      var allOut = true;
      for (var oi = 0; oi < g.balls.length; oi++) { if (g.balls[oi].status !== 'out') { allOut = false; } }
      var cls = 'pb-fs__lane';
      if (allOut && !g.best) { cls += ' is-out'; }
      if (isWin) { cls += ' is-won'; }
      if (g.mine) { cls += ' is-mine'; }
      var cells = '';
      for (var bi = 0; bi < g.balls.length; bi++) {
        var bb = g.balls[bi];
        var rk = bb.rank ? Number(bb.rank) : 0;
        var key = Number(g.no) * 10 + (bi + 1);
        var showRank = (stage === 'all' || stage === 'live') ? !!rk
          : (partial ? (!!rk && !!finSet[key]) : false);
        var cellCls = 'pb-fs__br' + (showRank && rk <= 5 ? ' is-top' : '') + (showRank ? '' : ' is-hidden');
        cells += '<i class="' + cellCls + '" title="' + (showRank ? rk + '위' : '아직') + '">' +
          (showRank ? num(rk) : '?') + '</i>';
      }
      h += '<div class="' + cls + '" data-lane="' + g.no + '">' +
        '<span class="pb-fs__no">' + g.no + '번</span>' +
        '<b>' + (isWin ? '👑' + g.best + ' ' : '') + esc(g.name) + '</b>' +
        '<span class="pb-fs__ballranks" style="grid-template-columns:repeat(' + g.balls.length + ',minmax(0,1fr))">' + cells + '</span>' +
        '<small>' + (reveal ? (isWin ? '당첨' : (g.best ? g.best + '위' : '떨어짐'))
          : (partial ? (g.best && finSet[Number(g.no) * 10 + 1] ? '골인' : '내려오는 중') : '결과 가림')) + '</small></div>';
    }
    lanes.innerHTML = h || '<div class="pb-fs__lane"><b>참가 볼이 없어요</b></div>';
    var partEl = document.getElementById('pb-fs-part');
    if (partEl) { partEl.textContent = num(ents.length); }
    var hintEl = document.getElementById('pb-fs-lanehint');
    if (hintEl) {
      var many = order.length > 8 && (window.innerWidth || 400) < 620;
      hintEl.hidden = !many;
      if (many) { hintEl.textContent = '등수 ' + num(order.length) + '명 · 아래로 내려서 보세요'; }
    }
    var leftEl = document.getElementById('pb-fs-left');
    if (leftEl && !(s.ev && s.ev.status === 'closed')) { leftEl.textContent = num(ents.filter(function (e) { return e.status !== 'out'; }).length); }
    var res = document.getElementById('pb-fs-result');
    if (res) {
      if (reveal) {
        /* v443: 이제 전체 볼에 등수가 붙으므로 '당첨' 줄은 1~5등만 (전체를 늘어놓으면 목록이 가려진다) */
        var won = ents.filter(function (e) { return e.rank && Number(e.rank) <= 5; }).sort(function (a, b) { return a.rank - b.rank; });
        res.innerHTML = won.length ? fsWinners(won)
          : (ranksPending(s.ev) ? '등수는 계산 중이에요 · ▶ 다시보기로 영상을 먼저 볼 수 있어요' : '결과를 준비하고 있어요');
      } else if (partial) {
        res.textContent = '다시보기 재생 중 · 골인한 볼부터 등수가 채워져요';
      } else if (stage === 'pending') {
        res.textContent = '등수는 계산 중이에요 · ▶ 다시보기로 영상을 먼저 볼 수 있어요';
      } else if (stage === 'none') {
        res.textContent = '등수는 ▶ 다시보기를 누르면 하나씩 공개돼요';
      } else {
        res.textContent = (s.ev && s.ev.status === 'running') ? '볼이 떨어지는 중이에요 · 결과는 마지막에 공개' : '아직 시작 전이에요';
      }
    }
    fsLiveBadge();
    window.setTimeout(function () { if (S().fsOpen) { fitFsFrame(); } }, 80);
    var pz = document.getElementById('pb-fs-prizes');
    if (pz) {
      var ph = '';
      (s.prizes || []).forEach(function (p) {
        var on = reveal && p.status === 'drawn';
        var pname = on && p.awarded_nickname ? (' · ' + esc(p.awarded_nickname))
          : (reveal && p.status === 'skipped' && !ranksPending(s.ev) ? ' · 지급 대상 없음' : '');
        if (!reveal) { pname = ''; }
        ph += '<div class="pb-fs__prize' + (on ? ' is-on' : '') + '"><b>' + num(p.position) + '등' + pname + '</b>' +
          (reveal ? esc(p.label || '') : '결과 공개 전') + '</div>';
      });
      pz.innerHTML = ph;
    }
  }

  function fsFootPaint(ents) {
    var s = S();
    var reveal = (revealStage() === 'all' || revealStage() === 'live');
    var partEl = document.getElementById('pb-fs-part');
    if (partEl) { partEl.textContent = num(ents.length); }
    var leftEl = document.getElementById('pb-fs-left');
    if (leftEl && !(s.ev && s.ev.status === 'closed')) { leftEl.textContent = num(ents.filter(function (e) { return e.status !== 'out'; }).length); }
    var res = document.getElementById('pb-fs-result');
    if (res && reveal) {
      var won = ents.filter(function (e) { return e.rank && Number(e.rank) <= 5; }).sort(function (a, b) { return a.rank - b.rank; });
      res.innerHTML = won.length ? fsWinners(won)
        : (ranksPending(s.ev) ? '등수는 계산 중이에요 · ▶ 다시보기로 영상을 먼저 볼 수 있어요' : '결과를 준비하고 있어요');
    }
  }

  function fsWatchStart() {
    var s = S();
    if (s.fsWatch) { return; }
    s.fsWatch = window.setInterval(function () {
      if (!S().fsOpen) { window.clearInterval(S().fsWatch); S().fsWatch = null; return; }
      fsLiveBadge();
      /* v449: 재생 중에는 골인한 볼의 등수가 하나씩 드러나야 한다 — 1초마다 다시 그린다 */
      if (S().replayPlaying && S().fsOpen) { fsPaint(); }
      /* v441: 다시보기 뒤처럼 폴링이 멈춰 있어도, 등수 계산 중이면 스스로 다시 본다 */
      if (S().ev && ranksPending(S().ev)) {
        var board = document.getElementById('pb-fs-oz');
        var playing = false;
        try { playing = !!(board && board.contentWindow && board.contentWindow.YM_OZ_PAGE && board.contentWindow.YM_OZ_PAGE.replayState && board.contentWindow.YM_OZ_PAGE.replayState().playing); } catch (e) { playing = false; }
        if (!playing) { S().replaying = false; }
        if (!S().timer) { startPoll(); }
      }
    }, 1000);
    fsLiveBadge();
  }

  function mountFsBoard() {
    var s = S();
    mountFsOz(); return;
    if (!window.YM_PINBOARD) { return; }
    var cv = document.getElementById('pb-fs-canvas');
    if (!cv) { return; }
    var ev = s.ev || {};
    var noMap = entryNoMap();
    var balls = (s.entries || []).map(function (en) {
      return { id: en.entry_id, no: noMap[en.entry_id] || 0, name: en.nickname || '', mine: !!en.mine };
    });
    if (!balls.length) { return; }
    var byBall = {};
    (s.entries || []).forEach(function (en) { if (en.ball) { byBall[en.ball] = en.entry_id; } });
    var order = [];
    (s.steps || []).forEach(function (st) {
      if (st.kind !== 'drop') { return; }
      var ball = st.payload && st.payload.ball;
      var id = ball ? byBall[ball] : null;
      if (id && order.indexOf(id) < 0) { order.push(id); }
    });
    if (s.fsBoard && s.fsBoard.stop) { s.fsBoard.stop(); }
    s.fsBoard = window.YM_PINBOARD.create(cv, { seed: (ev.seed_hash || ev.id || 'yeonmot') + ':fs', balls: balls, order: order });
    s.fsBoard.onArrive = function (ball, idx) {
      var res = document.getElementById('pb-fs-result');
      if (res) { res.textContent = '도착 ' + num(idx) + ' · ' + num(ball.no) + '번 ' + ball.name; }
    };
    s.fsBoard.onDone = function () {
      var res = document.getElementById('pb-fs-result');
      if (res) { res.textContent = '마지막까지 남은 볼이 1등이에요'; }
    };
    s.fsBoard.start();
  }

  function openFs() {
    var s = S();
    if (!s.ev) { return; }
    s.fsOpen = true;
    s.fsReveal = (s.ev.status === 'closed' && !(s.pendingDrops && s.pendingDrops.length));
    fsShell();
    fsNode().hidden = false;
    document.body.classList.add('pb-fs-open');
    fsPaint();
    fsWatchStart();
    /* 마감된 방: 판 안쪽의 '남은 볼' 띠는 살아 있는 판처럼 보여서 감춘다(위 띠가 마감을 알려 준다) */
    window.setTimeout(function () {
      try {
        var fr = document.getElementById('pb-fs-oz');
        var doc = fr && fr.contentDocument;
        if (!doc) { return; }
        var closed = (S().ev || {}).status === 'closed';
        var st = doc.getElementById('pb-fs-hide-head');
        if (closed && !st) {
          st = doc.createElement('style');
          st.id = 'pb-fs-hide-head';
          st.textContent = '.status, .remain { display: none !important; }';
          doc.head.appendChild(st);
        } else if (!closed && st) {
          st.remove();
        }
      } catch (e) { /* 판 화면을 못 건드리면 그냥 둔다 */ }
    }, 900);
    window.setTimeout(function () { if (S().fsOpen) { mountFsBoard(); } }, 60);
    window.setTimeout(function () { if (S().fsOpen) { fitFsFrame(); } }, 400);
    window.setTimeout(function () { if (S().fsOpen) { fitFsFrame(); } }, 1600);
    if (!window.__pbFsFit) {
      window.__pbFsFit = true;
      window.addEventListener('resize', function () { if (S().fsOpen) { window.setTimeout(fitFsFrame, 120); } });
    }
    if (s.ev.status === 'running') {
      startPoll();
    }
  }

  /* 다시보기: 기록에 남은 볼들을 한꺼번에 다시 떨어뜨린다 */
  function finishReplayUi() {
    var s = S();
    s.replayPlaying = false; s.replayDone = true;
    if (s.fsOpen) { fsPaint(); }
    fsLivePaint();   /* v481: 재생이 끝나면 위쪽 배지를 원래 상태(라이브·마감)로 되돌린다 */
  }

  /* v483: 잠깐 떠 있는 안내. 결과 줄(#pb-fs-result)은 1초마다 다시 그려져서 안내가 지워진다. */
  var fsToastTimer = null;
  function fsToast(text) {
    var host = fsNode();
    if (!host) { return; }
    var el = document.getElementById('pb-fs-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'pb-fs-toast';
      el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:132px;z-index:60;max-width:86%;' +
        'padding:10px 14px;border-radius:12px;background:rgba(20,26,25,.95);border:1px solid rgba(127,209,189,.45);' +
        'color:#e9fbf4;font-size:13px;font-weight:700;text-align:center;box-shadow:0 6px 18px rgba(0,0,0,.45)';
      host.appendChild(el);
    }
    el.textContent = text;
    el.hidden = false;
    if (fsToastTimer) { window.clearTimeout(fsToastTimer); }
    fsToastTimer = window.setTimeout(function () { if (el) { el.hidden = true; } }, 3500);
  }

  function fsReplay() {
    var s = S();
    /* v482 (준형님 12/13 14:46): 라이브 진행 중에는 재생하지 않고 안내만 한다.
       (특히 라이브 도중에 들어온 사람이 다시보기를 누르면 라이브와 재생이 섞였다) */
    if (s.ev && s.ev.status === 'running') {
      fsToast('라이브 중이라 아직 재생이 안 됩니다');
      return;
    }
    s.replayPlaying = true; s.replayDone = false;
    var order = replayOrder();
    var fr = document.getElementById('pb-fs-oz');
    var win = fr && fr.contentWindow;
    var board = win && win.YM_OZ_PAGE;
    var res0 = document.getElementById('pb-fs-result');
    if (res0) { res0.textContent = '다시보기 재생 중…'; }
    if (board && board.replayFrames && s.api && s.api.recording) {
      s.api.recording(s.ev.id).then(function (rec) {
        var r = document.getElementById('pb-fs-result');
        if (rec && rec.status === 'complete' && rec.chunks && rec.chunks.length && board.replayFrames(rec)) {
          waitReplayEnd(win, function () {
            finishReplayUi();
            var r2 = document.getElementById('pb-fs-result');
            if (r2) { r2.textContent = '다시보기 끝 · 그날 판 화면 기록을 그대로 재생했어요'; }
          });
          return;
        }
        var note = (rec && rec.status === 'partial')
          ? '다시보기 끝 · 기록이 중간에 끊겨 등수로만 재생했어요'
          : '다시보기 끝 · 기록이 없어 등수로만 재생했어요';
        if (board.replayOrder && order.length) {
          board.replayOrder(order);
          waitReplayEnd(win, function () {
            finishReplayUi();
            var r3 = document.getElementById('pb-fs-result');
            if (r3) { r3.textContent = note; }
          });
        } else if (r) { r.textContent = note; }
      }).catch(function () {
        var r4 = document.getElementById('pb-fs-result');
        if (r4) { r4.textContent = '다시보기 끝 · 기록을 불러오지 못해 등수로만 재생했어요'; }
      });
      return;
    }
    if (board && board.replayOrder && order.length) {
      board.replayOrder(order);
      waitReplayEnd(win, function () {
        finishReplayUi();
        var r2 = document.getElementById('pb-fs-result');
        if (r2) { r2.textContent = '다시보기 끝 · 기록은 서버에 그대로 남아 있어요'; }
      });
      return;
    }
    var steps = (s.steps || []).filter(function (x) { return x.kind === 'drop'; });
    if (!steps.length) { return; }
    fsDrop(steps);
  }

  function closeFs() {
    var s = S();
    s.fsOpen = false;
    if (s.fsBoard && s.fsBoard.stop) { s.fsBoard.stop(); s.fsBoard = null; }
    stopFsAnim();
    document.body.classList.remove('pb-fs-open');
    var n = document.getElementById(FS_ID);
    if (n) { n.hidden = true; }
  }

  function stopFsAnim() {
    if (fsRaf) { window.cancelAnimationFrame(fsRaf); fsRaf = null; }
    fsBalls = [];
  }

  function fsRand(seed) {
    var x = (seed || 1) * 16807 % 2147483647;
    return function () { x = x * 16807 % 2147483647; return (x - 1) / 2147483646; };
  }

  /* 볼 여러 개가 한꺼번에 떨어져 장애물에 부딪히며 내려온다 */
  function fsDrop(steps) {
    var s = S();
    var field = document.getElementById('pb-fs-field');
    var lanesEl = document.getElementById('pb-fs-lanes');
    if (!field || !lanesEl || !steps || !steps.length) { return; }
    stopFsAnim();
    s.fsReveal = false;
    fsPaint();
    var W = field.clientWidth;
    var H = field.clientHeight;
    var floorY = H - lanesEl.offsetHeight - 6;
    var pinNodes = field.querySelectorAll('.pb-fs__pin');
    var pegs = [], i;
    for (i = 0; i < pinNodes.length; i++) {
      var pw = pinNodes[i].offsetWidth, ph = pinNodes[i].offsetHeight;
      pegs.push({ x: pinNodes[i].offsetLeft + pw / 2, y: pinNodes[i].offsetTop + ph / 2,
        r: Math.max(4, Math.min(pw, ph) / 2), bump: pinNodes[i].className.indexOf('is-bump') >= 0,
        el: pinNodes[i] });
    }
    var dia = Math.max(20, Math.min(58, Math.round(W * 0.045)));
    var br = dia / 2;
    var laneEls = lanesEl.children;
    var balls = [];
    for (i = 0; i < steps.length; i++) {
      var st = steps[i];
      var laneNode = null, q;
      for (q = 0; q < laneEls.length; q++) {
        var key = (st.payload && st.payload.ball) || st.member_key;
        if (laneEls[q].getAttribute && laneEls[q].getAttribute('data-lane') === key) { laneNode = laneEls[q]; break; }
      }
      var tx = laneNode ? (laneNode.offsetLeft + laneNode.offsetWidth / 2) : W / 2;
      var rnd = fsRand((st.seq || 1) * 7919 + i * 13);
      var el = document.createElement('div');
      el.className = 'pb-fs__ball';
      el.style.width = dia + 'px';
      el.style.height = dia + 'px';
      el.style.background = 'hsl(' + ((i * 47 + 188) % 360) + ' 88% 62%)';
      el.innerHTML = '<span class="pb-fs__tag">' + esc(st.nickname || '') + '</span>';
      el.style.setProperty('--tag-gap', (dia / 2 + 6) + 'px');
      field.appendChild(el);
      balls.push({ el: el, r: br, x: W / 2 + (i - (steps.length - 1) / 2) * (dia + 4), y: -dia - i * (dia + 12),
        vx: (rnd() - 0.5) * 2.2, vy: 0, tx: tx, rnd: rnd, land: false,
        gate: i * 18, lane: laneNode });
    }
    fsBalls = balls;
    fsFrame = 0;
    function step() {
      fsFrame++;
      var forceEnd = fsFrame > 600;
      var alive = 0, b, k;
      for (b = 0; b < fsBalls.length; b++) {
        var B = fsBalls[b];
        if (B.land) { continue; }
        alive++;
        B.vy = Math.min(4.8, B.vy + 0.055);
        B.vx += (B.tx - B.x) * 0.0019;
        B.vx *= 0.994;
        B.x += B.vx;
        B.y += B.vy;
        for (k = 0; k < pegs.length; k++) {
          var P = pegs[k];
          var dx = B.x - P.x, dy = B.y - P.y;
          var d = Math.sqrt(dx * dx + dy * dy) || 0.001;
          var minD = P.r + B.r;
          if (d < minD) {
            var nx = dx / d, ny = dy / d;
            B.x = P.x + nx * minD;
            B.y = P.y + ny * minD;
            var kick = P.bump ? 2.2 : 1.25;
            B.vx = nx * (kick + B.rnd() * 0.9);
            B.vy = Math.max(0.9, Math.abs(B.vy) * (P.bump ? 0.8 : 0.6));
            if (P.el && P.el.classList) {
              P.el.classList.add('is-hit');
              window.setTimeout((function (n) { return function () { n.classList.remove('is-hit'); }; })(P.el), 260);
            }
          }
        }
        if (B.x < B.r + 4) { B.x = B.r + 4; B.vx = Math.abs(B.vx) * 0.7; }
        if (B.x > W - B.r - 4) { B.x = W - B.r - 4; B.vx = -Math.abs(B.vx) * 0.7; }
        if (B.y >= floorY) {
          if (fsFrame >= B.gate || forceEnd) { B.y = floorY; B.land = true; }
          else { B.y = floorY - 2; B.vy = 0; }
        }
        B.el.style.transform = 'translate(' + (B.x - B.r) + 'px,' + (B.y - B.r) + 'px)';
      }
      if (alive > 0) {
        fsRaf = window.requestAnimationFrame(step);
      } else {
        fsRaf = null;
        for (var z = 0; z < fsBalls.length; z++) {
          if (fsBalls[z].lane && fsBalls[z].lane.classList) { fsBalls[z].lane.classList.add('is-hit'); }
        }
        window.setTimeout(function () {
          for (var y = 0; y < fsBalls.length; y++) {
            if (fsBalls[y].el && fsBalls[y].el.parentNode) { fsBalls[y].el.parentNode.removeChild(fsBalls[y].el); }
          }
          fsBalls = [];
          S().fsReveal = true;
          fsPaint();
        }, 700);
      }
    }
    fsRaf = window.requestAnimationFrame(step);
  }

  window.YM_PINBALL = {
    open: open,
    setApi: function (a) { S().api = a || S().api; },
    gate: gate,
    close: close,
    isOpen: function () { var n = document.getElementById(SHEET_ID); return !!(n && !n.hidden); }
  };
})();

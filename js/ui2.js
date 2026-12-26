/* v942 — 새 디자인 미리보기 스크립트
   html.ui2 가 붙은 계정에서만 동작합니다.
   v973: 하단 4탭 아이콘을 5차 시안(assets/v2/ui3/icons/tab-*.png)으로 바꿔 끼웁니다.
   v974: 홈 스크롤 중 hero 아래 끝 페이드(.is-scrolled) 토글.
   v975: 홈이 아닌 ui2 탭 7개(컨텐츠·도감·놀이·내방·계산기·문파원·내 정보) 맨 위에도 홈과 같은 A안 hero
     (.ui3-top.ui3-page-top — 수채화 hero + 이어짐 조각)를 넣습니다. html.ui2 일 때만, 꺼지면 지웁니다.
     톱니 → 내 정보(#ui2-gear 와 같은 동작) · 버전 글자/hero 빈 곳 → 새로고침(#refresh-app-btn) · 문파원 N = 홈 hero 와 같은 값.
     · html.ui2 클래스는 app.js 가 로그인·미리보기 확인 뒤에 붙였다 떼므로 class 변화와 화면 다시 그리기를 지켜봅니다.
   v981: 모바일 터치 기기에서만 하단 4탭(홈·도감·놀이·내방) 좌우 스와이프 전환 — 왼쪽 밀기 = 다음 탭, 오른쪽 밀기 = 이전 탭,
     끝단(홈에서 오른쪽·내방에서 왼쪽)은 그대로 · 전환은 하단 탭 버튼 클릭과 같은 경로(btn.click → switchTab)로 처리합니다.
     입력칸·캔버스·가로 스크롤 상자·열린 모달·마이홈 방(드래그)·미니게임 판 안에서 시작한 터치는 무시 · PC(비터치)·OFF 화면은 동작 없음. */
(function () {
  'use strict';
  var VER = 'v981';
  var TABS = { home: 'tab-home', codex: 'tab-codex', games: 'tab-games', myhome: 'tab-myhome' };
  var UI3_DIR = './assets/v2/ui3/icons/';
  var OLD_DIR = './assets/v2/';
  var PAGES = ['screen-contents', 'screen-codex', 'screen-games', 'screen-myhome', 'screen-dosul', 'screen-members', 'screen-me'];
  var GEAR_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="3.1"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.65 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01A1.7 1.7 0 0 0 10.05 3V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01c.26.63.87 1.05 1.56 1.05H21a2 2 0 1 1 0 4h-.09c-.69 0-1.3.42-1.51 1.03Z"/></svg>';
  var HERO_HTML = '<div class="ui3-top ui3-page-top" data-ui3-top>' +
    '<section class="ui3-hero ui3-hero--page" aria-label="연못 문파">' +
      '<img class="ui3-hero__title" src="./assets/v2/ui3/title_iconm.png" alt="연못 문파" width="315" height="97" decoding="async">' +
      '<img class="ui3-hero__sub" src="./assets/v2/ui3/subtitle_A.png" alt="함께하는 연못, 더 즐거운 문파" width="262" height="35" decoding="async">' +
      '<button type="button" class="ui3-hero__gear" data-ui3-act="gear" aria-label="내 정보 · 설정">' + GEAR_SVG + '</button>' +
      '<span class="ui3-hero__members" data-ui3-members aria-label="문파원 수">문파원 <b>–</b></span>' +
      '<button type="button" class="ui3-hero__ver" data-ui3-act="refresh" aria-label="연못 새로고침 — 누르면 최신 버전을 받아 새로고침해요">v976</button>' +
    '</section>' +
    '<div class="ui3-hero-art" aria-hidden="true"></div>' +
    '</div>';

  function applyTabIcons() {
    var on = document.documentElement.classList.contains('ui2');
    Object.keys(TABS).forEach(function (k) {
      var img = document.querySelector('.tabbar .tab[data-tab="' + k + '"] > .tab__ic');
      if (!img) { return; }
      var want = (on ? UI3_DIR : OLD_DIR) + TABS[k] + '.png';
      if (img.getAttribute('src') !== want) { img.setAttribute('src', want); }
    });
  }

  /* v974: 화면을 스크롤해 hero 가 sticky 로 맨 위에 붙어 있을 때만 .is-scrolled — hero 아래 끝을 한지색으로 부드럽게. */
  function syncHeroScroll(scr) {
    if (!scr) { return; }
    var hero = scr.querySelector('.ui3-hero');
    if (hero) { hero.classList.toggle('is-scrolled', scr.scrollTop > 2); }
  }

  function syncHeroData() {
    var homeMem = document.querySelector('#v2-pond-members b');
    var cnt = homeMem ? homeMem.textContent : '';
    var homeVer = document.getElementById('v2-pond-ver');
    var ver = (homeVer && homeVer.textContent.trim()) || window.APP_BUILD_VER || '';
    var m = document.querySelectorAll('.ui3-page-top [data-ui3-members] b');
    for (var i = 0; i < m.length; i++) { if (cnt && m[i].textContent !== cnt) { m[i].textContent = cnt; } }
    var v = document.querySelectorAll('.ui3-page-top .ui3-hero__ver');
    for (var j = 0; j < v.length; j++) { if (ver && v[j].textContent !== ver) { v[j].textContent = ver; } }
  }

  /* v975: 홈이 아닌 ui2 화면마다 맨 위에 같은 hero 를 한 번만 넣습니다(다시 그려져도 없으면 다시 넣음). */
  function ensurePageHeroes() {
    var on = document.documentElement.classList.contains('ui2');
    var i, scr, inner;
    for (i = 0; i < PAGES.length; i++) {
      scr = document.getElementById(PAGES[i]);
      if (!scr) { continue; }
      inner = scr.querySelector('.screen__inner');
      if (!inner) { continue; }
      var has = inner.firstElementChild && inner.firstElementChild.classList.contains('ui3-page-top');
      if (on) {
        if (!has) { inner.insertAdjacentHTML('afterbegin', HERO_HTML); }
      } else if (has) {
        inner.removeChild(inner.firstElementChild);
      }
    }
    if (on) { syncHeroData(); }
  }

  /* ── v981 — 하단 4탭 좌우 스와이프 (모바일 터치 + html.ui2 전용) ─────────────── */
  var SWIPE_TABS = ['home', 'codex', 'games', 'myhome'];
  /* 열려 있으면 스와이프를 막는 전체 화면 팝업·오버레이 (app.js 뒤로가기 가드와 같은 목록 + 모달) */
  var SWIPE_OVERLAYS = ['gyeongdan', 'sinsupang', 'sinsumoa', 'survival', 'duckrun', 'bobble', 'mole', 'gacha-sim', 'inner-path-sim',
    'ipath-sheet', 'gd-sheet', 'sp-sheet', 'sm-sheet', 'sv-sheet', 'dk-sheet', 'bb-sheet', 'ml-sheet', 'pb-sheet', 'wkrank', 'hof',
    'viewer', 'pb', 'mg-modal', 'coupon-modal', 'about-modal', 'modal'];
  /* 이 안에서 시작한 터치는 스와이프로 쓰지 않습니다: 입력칸·캔버스·대화상자·마이홈 방(꾸미기 드래그)·미니게임 판 */
  var SWIPE_SKIP_SEL = 'input, textarea, select, [contenteditable="true"], canvas, [role="dialog"], [aria-modal="true"],' +
    ' .dsd, .mh-sheet, .mh-confirm, .pc__dialog, .pc__backdrop, .codex-modal, .mh-room, .mh-stage,' +
    ' .gyeongdan__panel, .sinsupang__panel, .sinsumoa__panel, .survival__panel, .gacha__panel, .ipath__panel';

  /* 터치 기기이고 html.ui2 일 때만 — PC(마우스·비터치)와 일반 화면(OFF)은 그대로 */
  function swipeOn() {
    if (!document.documentElement.classList.contains('ui2')) { return false; }
    try {
      if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) { return true; }
    } catch (e) {}
    return (navigator.maxTouchPoints || 0) > 0 && window.innerWidth <= 900;
  }

  /* 지금 보이는 화면이 하단 4탭 중 하나면 그 순번(0~3), 아니면 -1 (컨텐츠·계산기·문파원·내 정보 등은 -1) */
  function swipeTabIndex() {
    var now = (document.body && document.body.getAttribute('data-tab-now')) || '';
    var i = SWIPE_TABS.indexOf(now);
    if (i < 0) { return -1; }
    var btn = document.querySelector('.tabbar .tab[data-tab="' + now + '"]');
    if (!btn || (btn.classList && btn.classList.contains('tab--ui2-hide'))) { return -1; }
    if (!btn.getClientRects || !btn.getClientRects().length) { return -1; }
    return i;
  }

  function swipeShown(el) {
    if (!el || el.hidden) { return false; }
    if (!el.getClientRects || !el.getClientRects().length) { return false; }
    try { if (window.getComputedStyle(el).visibility === 'hidden') { return false; } } catch (e) {}
    return true;
  }

  function swipeOverlayOpen() {
    for (var i = 0; i < SWIPE_OVERLAYS.length; i++) {
      if (swipeShown(document.getElementById(SWIPE_OVERLAYS[i]))) { return true; }
    }
    return false;
  }

  /* 입력칸·캔버스·드래그 영역, touch-action:none, 가로로 넘치는 스크롤 상자(overflow-x auto|scroll) 안이면 true */
  function swipeBlockedTarget(t) {
    if (!t || t.nodeType !== 1) { return true; }
    if (t.closest && t.closest(SWIPE_SKIP_SEL)) { return true; }
    for (var n = t; n && n.nodeType === 1 && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      var cs = null;
      try { cs = window.getComputedStyle(n); } catch (e) { cs = null; }
      if (!cs) { continue; }
      if (cs.touchAction === 'none') { return true; }
      if (/(auto|scroll)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 2) { return true; }
    }
    return false;
  }

  /* 하단 탭 버튼을 누른 것과 같은 경로(click → app.js switchTab)로 전환하고, 새 화면에 짧은 방향 페이드를 붙입니다 */
  function swipeGo(idx, dx) {
    var name = SWIPE_TABS[idx];
    var btn = document.querySelector('.tabbar .tab[data-tab="' + name + '"]');
    if (!btn) { return; }
    btn.click();
    var scr = document.getElementById('screen-' + name);
    if (!scr || !scr.classList) { return; }
    var cls = dx < 0 ? 'is-swipe-next' : 'is-swipe-prev';
    scr.classList.remove('is-swipe-next', 'is-swipe-prev');
    void scr.offsetWidth;
    scr.classList.add(cls);
    var done = function (ev) {
      if (ev && ev.target !== scr) { return; }
      scr.classList.remove('is-swipe-next', 'is-swipe-prev');
      scr.removeEventListener('animationend', done);
    };
    scr.addEventListener('animationend', done);
    setTimeout(function () { done(); }, 460);   /* prefers-reduced-motion(애니메이션 없음)에서도 클래스가 남지 않게 */
  }

  function bindSwipe() {
    if (bindSwipe.bound) { return; }
    bindSwipe.bound = true;
    var st = null;           /* 진행 중인 단일 터치 추적 */
    var swallowUntil = 0;    /* 스와이프 직후 브라우저가 보내는 합성 click 한 번을 막아 둡니다 */

    document.addEventListener('click', function (ev) {
      if (!ev.isTrusted) { return; }
      if (Date.now() < swallowUntil) { swallowUntil = 0; ev.stopPropagation(); ev.preventDefault(); }
    }, true);

    document.addEventListener('touchstart', function (e) {
      st = null;
      if (!swipeOn()) { return; }
      if (!e.touches || e.touches.length !== 1) { return; }        /* 멀티터치(핀치 등)는 추적하지 않음 */
      var idx = swipeTabIndex();
      if (idx < 0) { return; }                                     /* 하단 4탭 화면이 아니면 무시 */
      if (swipeOverlayOpen()) { return; }                          /* 모달·팝업이 열려 있으면 무시 */
      var t = e.target;
      if (t && t.nodeType !== 1) { t = t.parentElement; }
      if (swipeBlockedTarget(t)) { return; }
      var tt = e.touches[0];
      st = { id: tt.identifier, x: tt.clientX, y: tt.clientY, t: Date.now(), idx: idx };
    }, { passive: true, capture: true });

    document.addEventListener('touchmove', function (e) {
      if (!st) { return; }
      if (!e.touches || e.touches.length !== 1) { st = null; return; }   /* 멀티터치 → 즉시 취소 */
      var tt = e.touches[0];
      if (tt.identifier !== st.id) { st = null; return; }
      if (Math.abs(tt.clientY - st.y) > 40) { st = null; return; }       /* 세로 스크롤은 취소 */
    }, { passive: true, capture: true });

    document.addEventListener('touchcancel', function () { st = null; }, { passive: true, capture: true });

    document.addEventListener('touchend', function (e) {
      if (!st) { return; }
      var s = st;
      st = null;
      if (e.touches && e.touches.length) { return; }
      var tt = e.changedTouches && e.changedTouches[0];
      if (!tt) { return; }
      if (!swipeOn()) { return; }
      var dx = tt.clientX - s.x, dy = tt.clientY - s.y;
      var dt = Date.now() - s.t;
      if (dt > 500) { return; }                                   /* 너무 느린 드래그 */
      if (Math.abs(dy) > 40) { return; }
      if (Math.abs(dx) < 60) { return; }
      if (!(Math.abs(dx) > Math.abs(dy) * 1.5)) { return; }       /* 가로가 세로의 1.5배를 넘어야 */
      if (swipeTabIndex() !== s.idx) { return; }                  /* 그 사이 다른 화면으로 바뀜 */
      if (swipeOverlayOpen()) { return; }
      var next = s.idx + (dx < 0 ? 1 : -1);
      if (next < 0 || next >= SWIPE_TABS.length) { return; }      /* 끝단은 순환하지 않음 */
      swallowUntil = Date.now() + 320;
      swipeGo(next, dx);
    }, { passive: true, capture: true });
  }

  function boot() {
    if (window.YM_UI2) { window.YM_UI2.version = VER; } else { window.YM_UI2 = { version: VER }; }
    applyTabIcons();
    ensurePageHeroes();
    try { bindSwipe(); } catch (e) {}
    try {
      var mo = new MutationObserver(function () { applyTabIcons(); ensurePageHeroes(); });
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    } catch (e) {}
    try {
      /* 화면 내용이 다시 그려지면(renderXxx) hero 가 사라지므로 다시 넣고, 문파원 수·버전 글자도 홈 hero 와 맞춥니다 */
      var timer = null;
      var sched = function () {
        if (timer) { return; }
        timer = setTimeout(function () { timer = null; ensurePageHeroes(); }, 0);
      };
      var screens = document.getElementById('screens');
      if (screens) {
        new MutationObserver(sched).observe(screens, { childList: true, subtree: true });
      }
      var hb = document.getElementById('home-body');
      if (hb) {
        new MutationObserver(sched).observe(hb, { childList: true, subtree: true, characterData: true });
      }
    } catch (e) {}
    try {
      document.addEventListener('scroll', function (e) {
        var t = e.target;
        if (t && t.classList && t.classList.contains('screen')) { syncHeroScroll(t); }
      }, true);
    } catch (e) {}
    try {
      document.addEventListener('click', function (ev) {
        var t = ev.target;
        if (!t || !t.closest) { return; }
        var top = t.closest('.ui3-page-top');
        if (!top) { return; }
        var act = t.closest('[data-ui3-act]');
        if (act) {
          ev.stopPropagation();
          if (act.getAttribute('data-ui3-act') === 'gear') {
            var g = document.getElementById('ui2-gear');
            if (g) { g.click(); }
          } else {
            var rb = document.getElementById('refresh-app-btn');
            if (rb) { rb.click(); }
          }
          return;
        }
        if (t.closest('[data-ui3-members]')) { return; }
        if (t.closest('.ui3-hero')) {
          var rb2 = document.getElementById('refresh-app-btn');
          if (rb2) { rb2.click(); }
        }
      });
    } catch (e) {}
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();

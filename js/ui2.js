/* v942 — 새 디자인 미리보기 스크립트
   html.ui2 가 붙은 계정에서만 동작합니다.
   v973: 하단 4탭 아이콘을 5차 시안(assets/v2/ui3/icons/tab-*.png)으로 바꿔 끼웁니다.
   v974: 홈 스크롤 중 hero 아래 끝 페이드(.is-scrolled) 토글.
   v975: 홈이 아닌 ui2 탭 7개(컨텐츠·도감·놀이·내방·계산기·문파원·내 정보) 맨 위에도 홈과 같은 A안 hero
     (.ui3-top.ui3-page-top — 수채화 hero + 이어짐 조각)를 넣습니다. html.ui2 일 때만, 꺼지면 지웁니다.
     톱니 → 내 정보(#ui2-gear 와 같은 동작) · 버전 글자/hero 빈 곳 → 새로고침(#refresh-app-btn) · 문파원 N = 홈 hero 와 같은 값.
     · html.ui2 클래스는 app.js 가 로그인·미리보기 확인 뒤에 붙였다 떼므로 class 변화와 화면 다시 그리기를 지켜봅니다. */
(function () {
  'use strict';
  var VER = 'v980';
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

  function boot() {
    if (window.YM_UI2) { window.YM_UI2.version = VER; } else { window.YM_UI2 = { version: VER }; }
    applyTabIcons();
    ensurePageHeroes();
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

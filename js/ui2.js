/* v942 — 새 디자인 미리보기 스크립트
   html.ui2 가 붙은 계정에서만 동작합니다.
   v973: 하단 4탭 아이콘을 5차 시안(assets/v2/ui3/icons/tab-*.png)으로 바꿔 끼웁니다.
   v974: 홈 스크롤 중 hero 아래 끝 페이드(.is-scrolled) 토글.
     · html.ui2 일 때만 바꾸고, 스위치가 꺼지면 원래 v972 아이콘(src 그대로)으로 되돌립니다 → 일반 화면(OFF) DOM 은 v972 와 같습니다.
     · html.ui2 클래스는 app.js 가 로그인·미리보기 확인 뒤에 붙였다 떼므로 class 변화를 지켜봅니다. */
(function () {
  'use strict';
  var VER = 'v974';
  var TABS = { home: 'tab-home', codex: 'tab-codex', games: 'tab-games', myhome: 'tab-myhome' };
  var UI3_DIR = './assets/v2/ui3/icons/';
  var OLD_DIR = './assets/v2/';

  function applyTabIcons() {
    var on = document.documentElement.classList.contains('ui2');
    Object.keys(TABS).forEach(function (k) {
      var img = document.querySelector('.tabbar .tab[data-tab="' + k + '"] > .tab__ic');
      if (!img) { return; }
      var want = (on ? UI3_DIR : OLD_DIR) + TABS[k] + '.png';
      if (img.getAttribute('src') !== want) { img.setAttribute('src', want); }
    });
  }

  /* v974: 홈을 스크롤해 hero(#v2-pond)가 sticky 로 맨 위에 붙어 있을 때만 .is-scrolled —
     hero 아래 끝을 한지색으로 부드럽게 덮어(ui3.css .ui3-hero.is-scrolled::after) 스크롤 중 이음매를 자연스럽게.
     맨 위(scrollTop 0)에서는 붙지 않으므로 이어짐 조각(.ui3-hero-art)과의 경계에 아무것도 덮지 않습니다. */
  function syncHeroScroll() {
    var scr = document.getElementById('screen-home');
    if (!scr) { return; }
    var hero = scr.querySelector('.ui3-hero');
    if (!hero) { return; }
    hero.classList.toggle('is-scrolled', scr.scrollTop > 2);
  }

  function boot() {
    if (window.YM_UI2) { window.YM_UI2.version = VER; } else { window.YM_UI2 = { version: VER }; }
    applyTabIcons();
    try {
      var mo = new MutationObserver(function () { applyTabIcons(); syncHeroScroll(); });
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    } catch (e) {}
    try {
      document.addEventListener('scroll', function (e) {
        var t = e.target;
        if (t && t.id === 'screen-home') {
          var hero = t.querySelector('.ui3-hero');
          if (hero) { hero.classList.toggle('is-scrolled', t.scrollTop > 2); }
        }
      }, true);
    } catch (e) {}
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();

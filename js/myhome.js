/* 연못 마이홈 — 내 방 꾸미기 · 상점 · 복권 (뼈대)
 *
 *  · app.js 가 탭을 열 때 YM_MYHOME.mount(...) 로 그립니다.
 *  · 서버 호출은 YM_DB 의 myhome* 메서드만 씁니다 (RPC 는 supabase/migration-myhome-01~05.sql).
 *  · 아직 서버에 없는 기능(가구 배치 좌표 편집 · 방 배경 지정 RPC)은 화면에서 숨기지 않고
 *    「준비 중」으로 안내합니다.
 */
(function () {
  'use strict';

  var M = {
    body: null,
    api: null,
    toast: function (m) { window.alert(m); },
    myId: null,
    myNick: '',
    sub: 'room',           // room | shop | lottery
    shopTab: 'limited',    // limited | regular (v78)
    shopPage: 0,
    shopCat: 'all',        // 상시 판매 2단 칩 (v86)
    catalog: {},           // item_id -> shop_items row
    room: null,            // view_room 결과
    comments: [],
    draws: null
  };

  var CATEGORY_LABEL = {
    room: '방 배경', set: '세트', furniture: '가구', tree: '트리',
    avatar: '아바타', costume: '코스튬', acc_head: '머리 장식', acc_hand: '잡화'
  };
  var EQUIP_SLOT_BY_CATEGORY = { avatar: 'avatar', costume: 'costume', acc_head: 'acc_head', acc_hand: 'acc_hand' };
  var TIER_LABEL = { 1: '1등', 2: '2등', 3: '3등', 4: '4등', 5: '5등' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtP(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + 'P'; }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function assetOf(itemId) {
    var it = M.catalog[itemId];
    return it && it.asset_path ? './' + it.asset_path : null;
  }

  /* ---------- 내 방 ---------- */

  function renderRoom() {
    var wrap = $('#mh-room');
    if (!wrap) { return; }
    if (!M.room) {
      wrap.innerHTML = '<p class="mh-empty">내 방을 불러오는 중이에요…</p>';
      return;
    }
    if (M.room.error) {
      wrap.innerHTML = '<p class="mh-empty">' + esc(M.room.error) + '</p>';
      return;
    }
    var data = M.room.data;
    if (!data) {
      wrap.innerHTML = '<p class="mh-empty">아직 방이 만들어지지 않았어요. 잠시 뒤 다시 열어 주세요.</p>';
      return;
    }
    var bgId = data.room && data.room.bg_item_id;
    var bgSrc = bgId ? assetOf(bgId) : null;
    var placed = (data.items || []).filter(function (i) { return i.placed; });
    var worn = {};
    (data.items || []).forEach(function (i) { if (i.equipped_slot) { worn[i.equipped_slot] = i.item_id; } });

    var html = '<div class="mh-stage" role="img" aria-label="내 방">';
    if (bgSrc) { html += '<img class="mh-stage__bg" src="' + esc(bgSrc) + '" alt="">'; }
    placed.forEach(function (i) {
      var src = assetOf(i.item_id);
      if (!src) { return; }
      var left = (i.x == null ? 500 : i.x) / 10;
      var top = (i.y == null ? 500 : i.y) / 10;
      html += '<img class="mh-stage__item" src="' + esc(src) + '" alt="" style="left:' + left + '%;top:' + top + '%;z-index:' + (i.z || 0) + '">';
    });
    // 아바타(착용 코스튬·장식 포함) — 방 한가운데 아래
    html += '<div class="mh-stage__avatar">';
    ['avatar', 'costume', 'acc_head', 'acc_hand'].forEach(function (slot) {
      var src = worn[slot] ? assetOf(worn[slot]) : null;
      if (src) { html += '<img class="mh-stage__worn mh-stage__worn--' + slot + '" src="' + esc(src) + '" alt="">'; }
    });
    if (!worn.avatar && !worn.costume) { html += '<span class="mh-stage__avatar-fallback" aria-hidden="true">🦆</span>'; }
    html += '</div>';
    html += '</div>';

    html += '<div class="mh-room__meta">' +
      '<button type="button" class="mh-chip" id="mh-like">❤️ 좋아요</button>' +
      '<span class="mh-chip mh-chip--static" id="mh-visits">👣 방문 ' + fmtNum0(M.room.visits) + '</span>' +
      '</div>';

    html += '<section class="mh-comments" aria-label="일촌평">' +
      '<h3 class="mh-comments__title">일촌평</h3>' +
      '<form class="mh-comments__form" id="mh-comment-form">' +
      '<input class="mh-comments__input" id="mh-comment-input" maxlength="200" placeholder="한 줄 남기기 (최대 200자)">' +
      '<button class="mh-btn" type="submit">남기기</button>' +
      '</form>' +
      '<ul class="mh-comments__list" id="mh-comment-list"></ul>' +
      '</section>';

    wrap.innerHTML = html;
    renderCommentList();
    $('#mh-like').addEventListener('click', onLike);
    $('#mh-comment-form').addEventListener('submit', onComment);
  }

  function renderCommentList() {
    var ul = $('#mh-comment-list');
    if (!ul) { return; }
    if (!M.comments.length) {
      ul.innerHTML = '<li class="mh-comments__empty">첫 일촌평을 남겨 보세요!</li>';
      return;
    }
    ul.innerHTML = M.comments.map(function (c) {
      return '<li class="mh-comment"><b>' + esc(c.nickname || '문파원') + '</b> ' + esc(c.body) +
        ' <time>' + esc((c.created_at || '').slice(0, 10)) + '</time></li>';
    }).join('');
  }

  function fmtNum0(n) { var v = Number(n); return (n == null || isNaN(v)) ? '0' : v.toLocaleString(); }

  function onLike() {
    M.api.toggleLike(M.myId).then(function (r) {
      M.toast(r && r.liked ? '좋아요를 눌렀어요 ❤️' : '좋아요를 취소했어요');
    }).catch(showErr);
  }

  function onComment(ev) {
    ev.preventDefault();
    var input = $('#mh-comment-input');
    var body = (input.value || '').trim();
    if (!body) { return; }
    M.api.addComment(M.myId, body).then(function () {
      input.value = '';
      return loadComments();
    }).then(renderCommentList).catch(showErr);
  }

  /* ---------- 상점 ---------- */

  function renderShop() {
    var wrap = $('#mh-shop');
    if (!wrap) { return; }
    var items = Object.keys(M.catalog).map(function (k) { return M.catalog[k]; });
    if (!items.length) {
      wrap.innerHTML = '<p class="mh-empty">상점을 불러오는 중이에요…</p>';
      return;
    }
    var owned = {};
    (M.room && M.room.ownedAll || []).forEach(function (i) { owned[i.item_id] = i; });

    /* v77 — 상점 배치: 최상단 「시즌 한정 / 상시 판매」(is_limited) → 각 구분 안에서 세트 먼저, 그 아래 단품
       (방 배경 · 아바타 · 가구 · 잡화 · 반려동물). 코스튬→아바타, 트리→가구, 머리/손 장식→잡화로 묶음(가정) */
    var SINGLE_GROUPS = [
      { label: '방 배경', cats: ['room'] },
      { label: '아바타', cats: ['avatar', 'costume'] },
      { label: '가구', cats: ['furniture', 'tree'] },
      { label: '잡화', cats: ['acc_head', 'acc_hand'] },
      { label: '반려동물', cats: ['pet'] }
    ];
    /* v87 — 상시 상품 12월 20% 할인 표시(화면용). 서버 myhome_effective_price와 같은 규칙: 비한정, KST 2026-12-01~12-31, 내림. 결제 금액은 서버가 정함 */
    var DISC_FROM = Date.UTC(2026, 10, 30, 15, 0, 0);  /* 2026-12-01 00:00 KST */
    var DISC_TO = Date.UTC(2026, 11, 31, 15, 0, 0);    /* 2027-01-01 00:00 KST (미포함) */
    function discounted(it) {
      var now = Date.now();
      if (it.is_limited || now < DISC_FROM || now >= DISC_TO) { return null; }
      return Math.floor(it.price * 0.8);
    }
    function priceHtml(it) {
      var d = discounted(it);
      if (d === null) { return '<p class="mh-card__price">' + fmtP(it.price) + '</p>'; }
      return '<p class="mh-card__price"><s class="mh-card__was">' + fmtP(it.price) + '</s> <b class="mh-card__now">' + fmtP(d) + '</b> <small>12월 20%</small></p>';
    }
    function cardHtml(it, catLabel) {
      var mine = owned[it.id];
      var src = it.asset_path ? './' + it.asset_path : null;
      var h = '<article class="mh-card" data-item="' + esc(it.id) + '">' +
        (catLabel ? '<span class="mh-card__cat">' + esc(catLabel) + '</span>' : '') +
        (src ? '<img class="mh-card__img" src="' + esc(src) + '" alt="">' : '<div class="mh-card__img mh-card__img--empty">🎁</div>') +
        '<p class="mh-card__name">' + esc(it.name) + (it.is_limited ? ' <span class="mh-card__limited">한정</span>' : '') + '</p>' +
        priceHtml(it) +
        '<div class="mh-card__actions">';
      if (mine) {
        var slot = EQUIP_SLOT_BY_CATEGORY[it.category];
        if (slot) {
          h += '<button type="button" class="mh-btn mh-btn--ghost" data-equip="' + esc(it.id) + '" data-slot="' + slot + '">' +
            (mine.equipped_slot === slot ? '착용 해제' : '착용하기') + '</button>';
        } else {
          h += '<span class="mh-card__owned">보유 중</span>';
        }
      } else {
        h += '<button type="button" class="mh-btn" data-buy="' + esc(it.id) + '" data-cat="' + esc(it.category) + '">사기</button>';
      }
      return h + '</div></article>';
    }
    /* v78 — 상점: 위에서 「시즌 한정 / 상시 판매」 탭으로 나누고, 한 페이지에 6개(2열 × 3줄)씩 보여줍니다.
       탭 안 순서는 v77 그대로(세트 → 방 배경 · 아바타 · 가구 · 잡화 · 반려동물 → 기타) */
    var PER_PAGE = 6;
    var active = items.filter(function (it) { return it.active !== false; });
    if (M.shopTab !== 'regular') { M.shopTab = 'limited'; }
    var tabItems = active.filter(function (it) { return !!it.is_limited === (M.shopTab === 'limited'); });
    /* v86 — 상시 판매에만 2단 분류 칩(개수 배지). 시즌 한정은 칩 없이 전체 */
    var CHIPS = [
      { key: 'all', label: '전체', cats: null },
      { key: 'set', label: '세트', cats: ['set'] },
      { key: 'room', label: '방 배경', cats: ['room'] },
      { key: 'avatar', label: '아바타', cats: ['avatar', 'costume'] },
      { key: 'furniture', label: '가구', cats: ['furniture', 'tree'] },
      { key: 'acc', label: '잡화', cats: ['acc_head', 'acc_hand'] },
      { key: 'pet', label: '반려동물', cats: ['pet'] }
    ];
    function inChip(it, chip) { return !chip.cats || chip.cats.indexOf(it.category) >= 0; }
    var regularItems = tabItems;
    if (M.shopTab === 'regular') {
      var curChip = CHIPS.filter(function (c) { return c.key === M.shopCat; })[0] || CHIPS[0];
      M.shopCat = curChip.key;
      tabItems = regularItems.filter(function (it) { return inChip(it, curChip); });
    }
    var ordered = [];
    function pushGroup(label, list) { list.forEach(function (it) { ordered.push({ label: label, it: it }); }); }
    pushGroup('세트', tabItems.filter(function (it) { return it.category === 'set'; }));
    var usedCat = { set: true };
    SINGLE_GROUPS.forEach(function (g) {
      pushGroup(g.label, tabItems.filter(function (it) { return g.cats.indexOf(it.category) >= 0; }));
      g.cats.forEach(function (c) { usedCat[c] = true; });
    });
    /* 위 칸에 없는 새 카테고리가 생기면 숨기지 않고 맨 아래 「기타」로 보여줍니다 */
    pushGroup('기타', tabItems.filter(function (it) { return !usedCat[it.category]; }));
    var pages = Math.max(1, Math.ceil(ordered.length / PER_PAGE));
    M.shopPage = Math.max(0, Math.min(pages - 1, M.shopPage || 0));
    var nLim = active.filter(function (it) { return !!it.is_limited; }).length;
    var html = (M.showPoints ? '<p class="mh-bal">내 포인트 <b data-points>–</b></p>' : '') + '<div class="mh-shop__tabs" role="tablist">' +
      '<button type="button" class="mh-shop__tab' + (M.shopTab === 'limited' ? ' is-active' : '') + '" data-shoptab="limited" role="tab">🎄 시즌 한정 <small>' + nLim + '</small></button>' +
      '<button type="button" class="mh-shop__tab' + (M.shopTab === 'regular' ? ' is-active' : '') + '" data-shoptab="regular" role="tab">🛍️ 상시 판매 <small>' + (active.length - nLim) + '</small></button></div>';
    if (M.shopTab === 'regular') {
      html += '<div class="mh-shop__chips">' + CHIPS.map(function (c) {
        var n = regularItems.filter(function (it) { return inChip(it, c); }).length;
        return '<button type="button" class="mh-shop__chip' + (M.shopCat === c.key ? ' is-active' : '') + '" data-shopcat="' + c.key + '">' + c.label + ' <small>' + n + '</small></button>';
      }).join('') + '</div>';
    }
    if (!ordered.length) {
      html += '<p class="mh-empty">지금은 판매 중인 아이템이 없어요.</p>';
    } else {
      var slice = ordered.slice(M.shopPage * PER_PAGE, (M.shopPage + 1) * PER_PAGE);
      /* v79 — 한 페이지는 항상 2열 × 최대 3줄(6개) 한 덩어리 그리드. 분류 제목으로 그리드를 끊지 않고 카드 위 작은 표지로 보여줍니다 */
      html += '<div class="mh-shop__grid">';
      slice.forEach(function (row) { html += cardHtml(row.it, row.label); });
      html += '</div>';
      if (pages > 1) {
        html += '<div class="mh-shop__pager">' +
          '<button type="button" class="mh-btn mh-btn--ghost" data-shoppage="-1"' + (M.shopPage === 0 ? ' disabled' : '') + '>◀ 이전</button>' +
          '<span class="mh-shop__pageno">' + (M.shopPage + 1) + ' / ' + pages + '</span>' +
          '<button type="button" class="mh-btn mh-btn--ghost" data-shoppage="1"' + (M.shopPage >= pages - 1 ? ' disabled' : '') + '>다음 ▶</button></div>';
      }
    }
    wrap.innerHTML = html;
    if (M.showPoints && typeof window.YM_POINTS_PAINT === 'function') { window.YM_POINTS_PAINT(); }

    $$('[data-shoptab]', wrap).forEach(function (b) {
      b.addEventListener('click', function () { M.shopTab = b.getAttribute('data-shoptab'); M.shopPage = 0; M.shopCat = 'all'; renderShop(); });
    });
    $$('[data-shopcat]', wrap).forEach(function (b) {
      b.addEventListener('click', function () { M.shopCat = b.getAttribute('data-shopcat'); M.shopPage = 0; renderShop(); });
    });
    $$('[data-shoppage]', wrap).forEach(function (b) {
      b.addEventListener('click', function () { M.shopPage = (M.shopPage || 0) + Number(b.getAttribute('data-shoppage')); renderShop(); });
    });
    $$('[data-buy]', wrap).forEach(function (b) {
      b.addEventListener('click', function () { onBuy(b.getAttribute('data-buy'), b.getAttribute('data-cat')); });
    });
    $$('[data-equip]', wrap).forEach(function (b) {
      b.addEventListener('click', function () { onEquip(b.getAttribute('data-equip'), b.getAttribute('data-slot'), b); });
    });
  }

  function onBuy(itemId, cat) {
    var call = cat === 'set' ? M.api.purchaseSet(itemId) : M.api.purchase(itemId);
    call.then(function (r) {
      var msg = '샀어요! 🎉 (' + fmtP(r && r.price || 0) + ')';
      if (r && r.skipped) { msg += ' — 이미 가진 구성품 ' + r.skipped + '개는 건너뛰었어요'; }
      M.toast(msg);
      return refreshAll();
    }).catch(showErr);
  }

  function onEquip(itemId, slot, btn) {
    var unequip = btn.textContent.indexOf('해제') >= 0;
    var call = unequip ? M.api.unequip(itemId) : M.api.equip(itemId, slot);
    call.then(function () {
      M.toast(unequip ? '벗었어요' : '착용했어요 ✨');
      return refreshAll();
    }).catch(showErr);
  }

  /* ---------- 복권 ---------- */

  function renderLottery() {
    var wrap = $('#mh-lottery');
    if (!wrap) { return; }
    var html = '<section class="mh-lottery">' +
      '<h3 class="mh-lottery__title">🎟️ 주간 복권</h3>' +
      '<p class="mh-lottery__desc">1등 크리스마스 홈 세트 · 2등 크리스마스 빈 방 · 3등 코스튬 선택 · 4등 500P · 5등 100P</p>' +
      '<button type="button" class="mh-btn mh-btn--big" id="mh-lottery-buy">복권 사기</button>' +
      '<div class="mh-lottery__result" id="mh-lottery-result"></div>' +
      '</section>';
    wrap.innerHTML = html;
    $('#mh-lottery-buy').addEventListener('click', onLotteryBuy);
    if (M.draws) { showDraw(M.draws); }
  }

  function onLotteryBuy() {
    var btn = $('#mh-lottery-buy');
    if (btn) { btn.disabled = true; }
    M.api.lotteryBuy().then(function (r) {
      M.draws = r;
      showDraw(r);
    }).catch(function (e) {
      showErr(e);
    }).then(function () {
      if (btn) { btn.disabled = false; }
    });
  }

  function showDraw(r) {
    var box = $('#mh-lottery-result');
    if (!box || !r) { return; }
    var html = '';
    if (r.tier == null) {
      html = '<p class="mh-draw mh-draw--lose">꽝! 아쉬워요 😢 다음 기회에…</p>';
    } else if (r.pending) {
      html = '<p class="mh-draw">🎉 ' + esc(TIER_LABEL[r.tier] || (r.tier + '등')) + ' 당첨! 받을 코스튬을 골라 주세요:</p>' +
        '<div class="mh-draw__choices">' +
        (r.choices || []).map(function (c) {
          var it = M.catalog[c] || {};
          return '<button type="button" class="mh-btn" data-claim="' + r.draw_id + ':' + esc(c) + '">' + esc(it.name || c) + '</button>';
        }).join('') + '</div>';
    } else {
      var label = TIER_LABEL[r.tier] || (r.tier + '등');
      var what = r.points ? fmtP(r.points) : (M.catalog[r.item_id] ? M.catalog[r.item_id].name : r.item_id);
      html = '<p class="mh-draw">🎉 ' + esc(label) + ' 당첨! ' + esc(what || '') + '</p>';
      if (r.refunded) { html += '<p class="mh-draw mh-draw--refund">이미 가진 아이템이라 ' + fmtP(r.refunded) + ' 돌려받았어요.</p>'; }
    }
    if (r.remaining != null) { html += '<p class="mh-draw__remaining">이번 주 남은 복권: ' + esc(String(r.remaining)) + '장</p>'; }
    box.innerHTML = html;
    $$('[data-claim]', box).forEach(function (b) {
      b.addEventListener('click', function () {
        var parts = b.getAttribute('data-claim').split(':');
        M.api.lotteryClaim(Number(parts[0]), parts[1]).then(function (cr) {
          M.toast('수령 완료! 🎁');
          M.draws = null;
          $('#mh-lottery-result').innerHTML = '<p class="mh-draw">🎁 ' + esc((M.catalog[cr.item_id] || {}).name || cr.item_id) + ' 받았어요!</p>';
          return refreshAll();
        }).catch(showErr);
      });
    });
  }

  /* ---------- 불러오기 ---------- */

  function showErr(e) { M.toast((e && e.message) || '문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.'); }

  function loadCatalog() {
    return M.api.shopItems().then(function (rows) {
      M.catalog = {};
      (rows || []).forEach(function (r) { M.catalog[r.id] = r; });
    });
  }
  function loadRoom() {
    return M.api.viewRoom(M.myId).then(function (d) {
      M.room = { data: d, ownedAll: d && d.items ? d.items : [] };
    }).catch(function (e) {
      M.room = { error: (e && e.message) || '내 방을 불러오지 못했어요.' };
    });
  }
  function loadComments() {
    return M.api.listComments(M.myId).then(function (rows) {
      M.comments = rows || [];
    }).catch(function () { M.comments = []; });
  }
  function refreshAll() {
    return loadRoom().then(function () { renderRoom(); renderShop(); });
  }

  /* ---------- 뼈대 ---------- */

  function renderShell() {
    M.body.innerHTML =
      '<div class="mh-page">' +
      '<nav class="mh-tabs" role="tablist" aria-label="마이홈 메뉴">' +
      '<button type="button" class="mh-tab is-active" data-mh="room" role="tab">🏠 내 방</button>' +
      '<button type="button" class="mh-tab" data-mh="shop" role="tab">🛍️ 상점</button>' +
      '<button type="button" class="mh-tab" data-mh="lottery" role="tab">🎟️ 복권</button>' +
      '</nav>' +
      '<div id="mh-room" class="mh-panel"></div>' +
      '<div id="mh-shop" class="mh-panel" hidden></div>' +
      '<div id="mh-lottery" class="mh-panel" hidden></div>' +
      '<p class="mh-note">가구 배치 편집 · 방 배경 바꾸기는 준비 중이에요 (서버 기능이 먼저 필요해요).</p>' +
      '</div>';
    $$('.mh-tab', M.body).forEach(function (b) {
      b.addEventListener('click', function () { switchSub(b.getAttribute('data-mh')); });
    });
  }

  function switchSub(sub) {
    M.sub = sub;
    $$('.mh-tab', M.body).forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-mh') === sub);
    });
    $('#mh-room').hidden = sub !== 'room';
    $('#mh-shop').hidden = sub !== 'shop';
    $('#mh-lottery').hidden = sub !== 'lottery';
    if (sub === 'room') { renderRoom(); }
    if (sub === 'shop') { renderShop(); }
    if (sub === 'lottery') { renderLottery(); }
  }

  function mount(opts) {
    M.body = opts.body;
    M.api = opts.api;
    M.toast = opts.toast || M.toast;
    M.myId = opts.myId;
    M.myNick = opts.myNick || '';
    M.showPoints = !!opts.showPoints;
    renderShell();
    loadCatalog().then(function () {
      return Promise.all([loadRoom(), loadComments()]);
    }).then(function () {
      switchSub(M.sub);
    }).catch(showErr);
  }

  window.YM_MYHOME = { mount: mount, go: function (sub) { if (sub) { M.sub = sub; } } };
})();

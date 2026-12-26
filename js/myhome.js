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
    me: null,              // v949 V2.001 내방 프로필 카드 — { nickname, role, roleLabel, avatar }
    viewId: null,          // 보고 있는 방 주인(없으면 내 방). 방문 모드 = viewId가 있고 내 id와 다름
    viewNick: '',
    locked: false,
    pollTimer: null,
    pollFails: 0,
    pollWarned: false,
    sub: 'room',           // room | shop | lottery | visitlist
    fromList: false,       // 목록 화면에서 방문에 들어온 상태 (뒤로 가기 = 목록으로)
    vlist: null,           // 문파원 방문 목록 화면 상태 {loading, rows, fallback}
    shopTab: 'limited',    // limited | regular (v78)
    shopPage: 0,
    shopCat: 'all',        // 상시 판매 2단 칩 (v86)
    catalog: {},           // item_id -> shop_items row
    room: null,            // view_room 결과
    comments: [],
    editingComment: null,  // 수정 중인 일촌평 id
    lotteryKind: 'xmas',   // xmas | event (복권 메뉴 분리)
    draws: null,
    group: 'home',         // v103: 'home'(내 가방·복권·보유 포인트) | 'shop'(시즌 상점·상시 판매·보유 포인트)
    drawerOpen: false,     // 내 보관함(꾸미기 서랍) 열림
    drawerCat: 'all',      // 서랍 칩: all | room | avatar | furniture | wings | acc
    drawerPage: 0,
    drag: null,            // 스테이지 드래그 중인 아이템 상태
    pose: readPose()       // 'sit' | 'stand' — 앉은 포즈가 있는 아바타에서만 쓰입니다
  };

  var CATEGORY_LABEL = {
    room: '방 배경', set: '세트', furniture: '가구', tree: '트리',
    avatar: '아바타', costume: '코스튬', acc_head: '머리 장식', acc_hand: '잡화', wings: '날개'
  };
  var EQUIP_SLOT_BY_CATEGORY = { avatar: 'avatar', costume: 'costume', acc_head: 'acc_head', acc_hand: 'acc_hand', wings: 'acc_back' };
  /* 착용한 채로 크기를 바꿀 수 있는 슬롯 — 서버 myhome_set_item_scale 의 착용 허용 목록과 같아야 해요.
     아바타·머리 장식·잡화는 착용 중에도 4단계 크기를 쓰고, 코스튬은 전신 그림이라 크기를 두지 않습니다 (12/2) */
  var WORN_SCALABLE_SLOTS = ['avatar', 'acc_head', 'acc_hand', 'acc_back'];
  /* 방에 놓을 수 있는 카테고리 — 서버 myhome_place_item / myhome_set_item_scale 의 허용 목록과 같아야 해요.
     잡화(acc_head·acc_hand)·날개(wings)도 가구처럼 방에 놓는 오브젝트로 다룹니다 (12/2) */
  var PLACE_CATS = ['furniture', 'tree', 'avatar', 'pet', 'acc_head', 'acc_hand', 'wings'];
  function isPlaceable(cat) { return PLACE_CATS.indexOf(cat) >= 0; }
  /* 보관함 칩 → 실제 카테고리 (토르 확정 스펙: 전체/배경/아바타/가구/날개/잡화)
     날개는 아직 상품 카테고리가 없어서 먼저 칩만 두고, 생기면 자동으로 보입니다 */
  var DRAWER_CHIPS = [
    { key: 'all', label: '전체', cats: null },
    { key: 'room', label: '배경', cats: ['room'] },
    { key: 'avatar', label: '아바타', cats: ['avatar', 'costume'] },
    { key: 'furniture', label: '가구', cats: ['furniture', 'tree'] },
    { key: 'wings', label: '날개', cats: ['wings'] },
    { key: 'acc', label: '잡화', cats: ['acc_head', 'acc_hand'] }
  ];
  var SCALE_CLASS = { '아주 작게': 'xs', '작게': 's', '보통': 'm', '크게': 'l' };

  /* 앉은 포즈가 있는 아바타·코스튬 (12/3 시즌 한정 3종 + 12/4 상시 1차 5종 + 12/5 로코코 군복 av_23 + 12/5 세이지 로리타 av_24 + 12/5 핑크 페어리 av_25 + 12/6 실버 나이트 av_26 + 12/6 라벤더 한복 av_27 + 12/6 네이비 도포 av_28 + 12/6 잉크 연꽃 av_29 + 12/6 제국 사령관 av_30 + 12/6 대공 av_31 + 12/6 별빛 파자마 av_33 + 12/6 앨리스 로리타 av_34 + 12/6 별빛 가운 av_35 + 12/6 블루 파라솔 av_36 + 12/7 라일락 티아라 av_37 + 12/7 등불 소녀 av_38 + 12/7 판다 소녀 av_39 + 12/11 옥색 매화 av_40 + 12/11 연꽃 여신 av_41 + 12/11 목련 소년 av_42 + 12/11 벚꽃 사슴뿔 소년 av_43 + 12/15 작업복 아저씨 av_44 + 12/15 회색 정장 교수님 av_45 + 12/15 추리닝 장발 청년 av_46 + 12/15 파란 수건 목욕탕 청년 av_47 + 12/15 오리 잠옷 소년 av_48 + 12/15 오리 잠옷 소녀 av_49 + 12/15 판다 후드 겨울 소녀 av_50 + 12/15 분홍 토끼꽃 소녀 av_51 + 12/15 비취 흑화 소녀 av_52 + 12/15 홍우산 소년 av_53 + 12/15 판다 소년 av_54 + 12/15 튜토리얼 소년 av_55 + 12/15 빨간망토 소녀 av_01 + 12/15 별빛 마법사 av_02 + 12/15 연꽃 비단 한복 av_03 + 12/15 보라 도포 부채 선비 av_04 + 12/16 청룡 무사 도포 av_05 + 12/16 쪽빛 도포 안경 선비 av_06 + 12/16 겨울 목화 한복 소녀 av_07 + 12/16 백호 선비 갓 av_08 + 12/16 검은고양이 곰방대 선비 av_09 + 12/16 여우귀 두루마기 av_10 + 12/16 전모 베일 한복 av_11 + 12/16 흑의 검객 소년 av_12 + 12/16 보랏빛 꽃 엘프 소녀 av_13 + 12/16 흑단 모란 한복 소녀 av_14 + 12/16 전립 홍의 무관 소년 av_15 + 12/16 고양이 헤드폰 소년 av_16 + 12/16 연보라 유건 한복 소년 av_17 = 57종 · 전체 57종 완료). 짝 이미지는 서 있는 그림과 같은 이름 뒤에
     `_sit` 을 붙인 파일(av_32_snow_bunny.png → av_32_snow_bunny_sit.png)이라, 상품의 asset_path 에서
     그대로 만들어 씁니다 — 폴더가 바뀌어도 같이 따라갑니다. 같은 900px 캔버스에 발밑 기준선을
     맞춰 두어 포즈만 바꿔도 방 안 위치·크기가 그대로예요.
     여기 없는 나머지 아바타는 앉기 버튼이 아예 뜨지 않고 서 있는 그림을 그대로 씁니다. */
  var SITTING_AVATARS = { av_01: 1, av_02: 1, av_03: 1, av_04: 1, av_05: 1, av_06: 1, av_07: 1, av_08: 1, av_09: 1, av_10: 1, av_11: 1, av_12: 1, av_13: 1, av_14: 1, av_15: 1, av_16: 1, av_17: 1, av_18: 1, av_19: 1, av_20: 1, av_21: 1, av_22: 1, av_23: 1, av_24: 1, av_25: 1,
                          av_26: 1, av_27: 1, av_28: 1, av_29: 1, av_30: 1, av_31: 1, av_32: 1, av_33: 1,
                          av_34: 1, av_35: 1, av_36: 1, av_37: 1, av_38: 1, av_39: 1, av_40: 1,
                          av_41: 1, av_42: 1, av_43: 1, av_44: 1, av_45: 1, av_46: 1, av_47: 1,
                          av_48: 1, av_49: 1, av_50: 1, av_51: 1,
                          av_52: 1, av_53: 1, av_54: 1, av_55: 1,
                          av_56: 1, av_57: 1, av_58: 1, av_59: 1, av_60: 1, av_61: 1,
                          costume_xmas_f: 1, costume_xmas_m: 1 };
  /* 상품 id 가 av_18 처럼 짧은 형태이거나 av_18_sakura 처럼 파일 이름 형태여도 같은 아바타로 봅니다 */
  function sittingKey(itemId) {
    var m = /^av_\d+/.exec(itemId || '');
    return m ? m[0] : itemId;
  }
  function sitSrcOf(itemId) {
    var it = itemId ? M.catalog[itemId] : null;
    if (!SITTING_AVATARS[sittingKey(itemId)] || !it || !it.asset_path) { return null; }
    /* v758: asset_path 가 .webp(시즌 상점 경량화)여도 앉은 그림은 기존 _sit.png 를 그대로 씁니다 */
    return './' + String(it.asset_path).replace(/^\.\//, '').replace(/\.(png|webp)$/i, '') + '_sit.png';
  }

  /* v758 (준형 님 12/20): 시즌 상점 큰 PNG 6장을 WebP 로 줄였습니다.
     서버(shop_items.asset_path)가 아직 .png 경로를 보내와도 화면에서는 .webp 로 받도록 바꿔 줍니다. */
  var ASSET_WEBP = {
    'assets/myhome/rooms/set_xmas_2026.png': 'assets/myhome/rooms/set_xmas_2026.webp',
    'assets/myhome/rooms/bg_xmas_2026.png': 'assets/myhome/rooms/bg_xmas_2026.webp',
    'assets/myhome/avatars/av_32_snow_bunny.png': 'assets/myhome/avatars/av_32_snow_bunny.webp',
    'assets/myhome/avatars/costume_xmas_f.png': 'assets/myhome/avatars/costume_xmas_f.webp',
    'assets/myhome/avatars/costume_xmas_m.png': 'assets/myhome/avatars/costume_xmas_m.webp',
    'assets/myhome/furniture/furn_xmas_giftbox.png': 'assets/myhome/furniture/furn_xmas_giftbox.webp'
  };
  function assetPathOf(it) {
    var p = it && it.asset_path;
    if (!p) { return null; }
    p = String(p).replace(/^\.\//, '');
    return ASSET_WEBP[p] || p;
  }
  /* 포즈는 이 기기에만 저장합니다(서버 스키마 변경 없음). 새로고침해도 유지돼요. */
  var POSE_KEY = 'ym.mhpose';
  function readPose() {
    try { return window.localStorage.getItem(POSE_KEY) === 'sit' ? 'sit' : 'stand'; } catch (e) { return 'stand'; }
  }
  function writePose(v) {
    try { window.localStorage.setItem(POSE_KEY, v); } catch (e) { /* 사생활 보호 모드 */ }
  }

  /* 첫 입장 튜토리얼 (myhome-07): 낡은 방 위의 쓰레기 5개를 모두 눌러 치우면 완료를 한 번 저장하고 꾸미기가 열려요.
     쓰레기는 화면에서만 그리는 장식이에요(서버에는 완료 여부 1칸만 저장). 위치는 방 크기 대비 %. */
  var STARTER_BG = window.YM_MYHOME_STARTER_BG || './assets/img/myhome-starter.webp';
  // 튜토리얼이 끝난 뒤 기본 방: 그림 속 도깨비 캐릭터를 뺀 빈 방(배치한 아바타와 겹쳐 보이지 않게)
  var EMPTY_BG = window.YM_MYHOME_EMPTY_BG || './assets/img/myhome-starter-empty.webp';
  var TRASH = [
    { id: 't1', icon: '🥫', x: 22, y: 64 },
    { id: 't2', icon: '🧦', x: 64, y: 72 },
    { id: 't3', icon: '📦', x: 42, y: 46 },
    { id: 't4', icon: '🍂', x: 76, y: 50 },
    { id: 't5', icon: '🗞️', x: 30, y: 80 }
  ];
  var SCALE_LIST = ['아주 작게', '작게', '보통', '크게'];
  var TIER_LABEL = { 1: '1등', 2: '2등', 3: '3등', 4: '4등', 5: '5등' };

  /* ---------- 방문 모드 (draft v1) ---------- */
  function visiting() { return !!(M.viewId && M.viewId !== M.myId); }
  function roomOwnerId() { return visiting() ? M.viewId : M.myId; }
  function stopPoll() { if (M.pollTimer) { clearInterval(M.pollTimer); M.pollTimer = null; } }
  /* 방문 중인 방이 비공개로 바뀌면 안에 있는 방문자를 바로 내보내요(잠긴 방 화면). 20초마다 + 화면이 다시 보일 때 확인 */
  function startPoll() {
    stopPoll();
    if (!visiting()) { return; }
    M.pollTimer = setInterval(function () {
      if (!visiting() || !M.body || !M.body.isConnected) { stopPoll(); return; }
      if (document.hidden) { return; }
      checkLocked();
    }, 20000);
  }
  /* 화면이 다시 보일 때(앱 복귀) 바로 한 번 확인 */
  if (typeof document !== 'undefined' && !window.__mhVisBound) {
    window.__mhVisBound = true;
    document.addEventListener('visibilitychange', function () { if (!document.hidden && visiting()) { checkLocked(); } });
  }
  function checkLocked() {
    if (!visiting()) { return Promise.resolve(); }
    var id = M.viewId;
    return M.api.viewRoom(id).then(function (d) {
      if (!visiting() || M.viewId !== id) { return; }
      M.pollFails = 0; M.pollWarned = false;
      if (!d) { lockRoom(); }
    }).catch(function () {
      /* 확인 실패는 잠금이 아니에요(방 상태를 모름). 잠그지 않고, 연속 2번 실패하면 한 번만 알려요 */
      if (!visiting() || M.viewId !== id) { return; }
      M.pollFails = (M.pollFails || 0) + 1;
      if (M.pollFails >= 2 && !M.pollWarned) { M.pollWarned = true; M.toast('연결이 불안정해서 방 상태를 확인하지 못했어요'); }
    });
  }
  function lockRoom() {
    stopPoll();
    M.room = { locked: true };
    renderRoom();
  }
  /* 목록에서 들어온 방문의 뒤로 가기는 목록으로, 그 외(랜덤 방문 등)는 내 방으로 (myhome-08) */
  function leaveVisit() {
    stopPoll();
    var toList = !!M.fromList;
    M.fromList = false;
    M.viewId = null; M.viewNick = ''; M.sub = 'room'; M.drawerOpen = true;
    if (toList) { openVisitList(); return; }
    renderShell();
    Promise.all([loadRoom(), loadComments()]).then(function () { switchSub('room'); }).catch(showErr);
  }
  function enterVisit(ownerId, nick) {
    M.pollFails = 0; M.pollWarned = false;
    M.viewId = ownerId; M.viewNick = nick || ''; M.sub = 'room'; M.drawerOpen = false; M.group = 'home';
    renderShell();
    return loadRoom().then(function () {
      if (M.room && M.room.locked) { M.toast('지금은 놀러 갈 수 없는 방이에요'); leaveVisit(); return false; }   // 입장 시점의 null = 비공개 또는 방 없음(구분 안 함)
      if (!M.room || M.room.error || !M.room.data) {
        /* 방을 못 불러옴(네트워크 오류 등): 방문 기록·확인 타이머를 시작하지 않고 내 방으로 돌아가요 */
        M.toast((M.room && M.room.error) || '방을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.');
        leaveVisit(); return false;
      }
      return loadComments().then(function () {
        switchSub('room');
        startPoll();
        M.api.logVisit(ownerId).catch(function () { /* 방문 기록 실패는 화면에 영향 없음 */ });
        return true;
      });
    });
  }
  function visitRandom(candidates) {
    var pool = (candidates || []).filter(function (c) { return c && c.id && c.id !== M.myId; });
    for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
    pool = pool.slice(0, 6);   // 방 없는 회원이 많아서(11/30) 최대 6명까지 시도
    function next(k) {
      if (k >= pool.length) { M.toast('지금 놀러 갈 수 있는 방이 없어요'); return Promise.resolve(false); }
      return M.api.viewRoom(pool[k].id).then(function (d) {
        if (!d) { return next(k + 1); }
        return enterVisit(pool[k].id, pool[k].nick);
      }).catch(function () { return next(k + 1); });
    }
    return next(0);
  }

  /* ---------- 문파원 방문 목록 (myhome-08, draft) ----------
     방 행이 있는 문파원 전체(본인 제외). 최근에 "내 방"에 온 사람이 위에 오도록 서버(myhome_visit_list)가 정렬해 줍니다.
     서버에 RPC가 아직 없으면 앱에 이미 있는 문파원 목록으로 대체합니다(방 보유 여부·최근 방문 정렬은 서버 적용 뒤에 가능). */
  function openVisitList() {
    M.sub = 'visitlist';
    M.vlist = { loading: true, rows: [], fallback: false };
    renderShell();
    switchSub('visitlist');
    M.api.visitList().then(function (rows) {
      if (M.sub !== 'visitlist') { return; }
      M.vlist = { loading: false, rows: rows || [], fallback: false };
      renderVisitList();
    }).catch(function () {
      if (M.sub !== 'visitlist') { return; }
      var mem = M.members ? M.members() : [];
      M.vlist = {
        loading: false,
        rows: mem.map(function (m) { return { member_id: m.id, nickname: m.nick, last_visit_at: null }; }),
        fallback: true
      };
      renderVisitList();
    });
  }
  function renderVisitList() {
    var box = $('#mh-visitlist');
    if (!box) { return; }
    var v = M.vlist || { loading: true, rows: [] };
    var html = '<div class="mh-vlist__head"><h3 class="mh-vlist__title">문파원 방 놀러가기</h3>' +
      '<button type="button" class="mh-btn" id="mh-vlist-back">← 내 방으로</button></div>';
    if (v.loading) {
      html += '<p class="mh-empty">목록을 불러오는 중이에요…</p>';
    } else if (!v.rows.length) {
      html += '<p class="mh-empty">아직 놀러 갈 수 있는 방이 없어요.</p>';
    } else {
      if (v.fallback) { html += '<p class="mh-vlist__note">최근에 내 방에 온 문파원부터 보여 주는 정렬은 준비 중이에요.</p>'; }
      html += '<ul class="mh-vlist__rows">' + v.rows.map(function (r) {
        /* is_public을 모르면(RPC 실패 폴백·SQL 09 미적용) 방문 비활성화 + 안내 (myhome-09, 12/2 결정) */
        var unknown = typeof r.is_public !== 'boolean';
        return '<li><button type="button" class="mh-vlist__row" data-vid="' + esc(r.member_id) + '" data-vnick="' + esc(r.nickname) + '"' + (unknown ? ' disabled' : '') + '>' +
          '<span class="mh-vlist__nick">' + esc(r.nickname) + (r.is_public === false ? ' <span class="mh-vlist__lock" title="비공개 방">🔒</span>' : '') + '</span>' +
          (unknown ? '<span class="mh-vlist__unknown">공개 여부를 확인할 수 없음</span>' :
           (r.last_visit_at ? '<span class="mh-vlist__seen">최근 내 방에 다녀감</span>' : '')) +
          '</button></li>';
      }).join('') + '</ul>';
    }
    box.innerHTML = html;
    var back = $('#mh-vlist-back');
    if (back) { back.addEventListener('click', leaveList); }
    $$('.mh-vlist__row', box).forEach(function (b) {
      b.addEventListener('click', function () {
        M.fromList = true;
        enterVisit(b.getAttribute('data-vid'), b.getAttribute('data-vnick'));
      });
    });
  }
  /* 목록에서 내 방으로 돌아가기 */
  function leaveList() {
    M.sub = 'room'; M.drawerOpen = true;
    renderShell();
    Promise.all([loadRoom(), loadComments()]).then(function () { switchSub('room'); }).catch(showErr);
  }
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
    var p = assetPathOf(it);
    return p ? './' + p : null;
  }

  /* ---------- 착용 아바타 자리 (12/8 스펙, 서버: migration-myhome-avatar-pos.sql) ----------
     myhome_rooms 의 avatar_x/avatar_y(0~1000, 발밑 아래 가운데 기준)·avatar_layer(아바타 뒤에 깔리는 가구 수)·
     avatar_sit. room 에 avatar_x 키가 없으면(서버 SQL 미적용) 예전 고정 위치 그대로이고 드래그 기능은 꺼집니다.
     값이 null 이면 기본 자리(가운데 아래, 모든 가구 뒤) = 예전 모습. */
  var AV_DEFAULT_X = 500, AV_DEFAULT_Y = 920;   // 예전 CSS: left 50% · bottom 8%
  var AV_WIDTH_PCT = { xs: 11, s: 18, m: 28, l: 38 };
  var STAGE_RATIO = 724 / 543;                   // 스테이지 가로/세로 — 아바타는 정사각형이라 높이% = 폭% × 이 값
  function hasAvatarPos(data) { return !!(data && data.room && Object.prototype.hasOwnProperty.call(data.room, 'avatar_x')); }
  function avatarPosOf(data) {
    var r = (data && data.room) || {};
    return {
      x: r.avatar_x == null ? AV_DEFAULT_X : r.avatar_x,
      y: r.avatar_y == null ? AV_DEFAULT_Y : r.avatar_y,
      custom: r.avatar_x != null,
      layer: r.avatar_layer == null ? 0 : r.avatar_layer
    };
  }
  /* 화면 밖으로 나가지 않게 (왼쪽·오른쪽은 폭의 절반, 위는 아바타 높이만큼 아래에서) */
  function clampAvatar(xPct, yPct, scClass) {
    var w = AV_WIDTH_PCT[scClass] || 28, h = w * STAGE_RATIO;
    return { x: Math.max(w / 2, Math.min(100 - w / 2, xPct)), y: Math.max(Math.min(h, 100), Math.min(100, yPct)) };
  }
  /* 놓인 가구를 앞/뒤 순서(z 낮은 → 높은, 같으면 목록 순서)로 — placedList 와 같은 규칙 */
  function placedSorted(items) {
    return (items || []).map(function (i, idx) { return { i: i, idx: idx }; }).filter(function (o) { return o.i.placed; })
      .sort(function (a, b) { return ((a.i.z || 0) - (b.i.z || 0)) || (a.idx - b.idx); });
  }

  /* 방 그림(배경·가구·아바타) — 내 방 화면과 홈 카드가 같이 씁니다. tut=true 면 쓰레기를 얹습니다. */
  function stageHtml(data, tut, card) {
    var bgId = data.room && data.room.bg_item_id;
    var bgSrc = bgId ? assetOf(bgId) : null;
    if (!bgSrc) { bgSrc = tut ? STARTER_BG : EMPTY_BG; }
    var placed = (data.items || []).filter(function (i) { return i.placed; });
    var worn = {};
    var wornScale = {};
    (data.items || []).forEach(function (i) { if (i.equipped_slot) { worn[i.equipped_slot] = i.item_id; wornScale[i.equipped_slot] = i.scale; } });
    var html = '';
    var editing = !tut && !card && !visiting() && (M.drawerOpen || !!(M.room && M.room.isOwner));   // 본인 방이면 서랍을 열지 않아도 편집(드래그) 가능 (12/1 혜민 님 녹화: 서랍 닫힌 채 끌기 시도)
    var avPosOn = hasAvatarPos(data);
    var figSlot0 = worn.costume ? 'costume' : (worn.avatar ? 'avatar' : null);
    var avDrag = editing && avPosOn && !!figSlot0;
    html += '<div class="mh-stage' + (editing ? ' is-editing' : '') + (avDrag ? ' is-avatar-drag' : '') + (visiting() ? ' is-visiting' : '') + '" role="' + (tut ? 'group' : 'img') + '" aria-label="내 방">';
    if (bgSrc) { html += '<img class="mh-stage__bg" src="' + esc(bgSrc) + '" alt="">'; }
    if (tut) {
      TRASH.forEach(function (t) {
        if (M.tutorial.left.indexOf(t.id) < 0) { return; }
        html += '<button type="button" class="mh-trash" data-trash="' + t.id + '" aria-label="쓰레기 치우기" style="left:' + t.x + '%;top:' + t.y + '%">' + t.icon + '</button>';
      });
    }
    /* 아바타 자리 저장이 켜진 방(avatar_x 키 있음)은 가구 순서(rank)로 z-index 를 다시 매겨 아바타를 가구 사이에 끼웁니다:
       가구 = 502 + 2×rank, 아바타 = 501 + 2×k (k = 아바타 뒤에 깔리는 가구 수). 꺼진 방은 예전 계산(501 + z) 그대로 */
    var rankOf = {};
    if (avPosOn) { placedSorted(data.items).forEach(function (o, n) { rankOf[o.i.item_id] = n; }); }
    placed.forEach(function (i) {
      var src = assetOf(i.item_id);
      if (!src) { return; }
      var left = (i.x == null ? 500 : i.x) / 10;
      var top = (i.y == null ? 500 : i.y) / 10;
      var sc = SCALE_CLASS[i.scale] || 'm';
      var zi = avPosOn ? (502 + 2 * rankOf[i.item_id]) : (501 + Math.min(Math.max(i.z || 0, 0), 98));
      html += '<img class="mh-stage__item mh-stage__item--' + sc + '" src="' + esc(src) + '" alt="" draggable="false" data-placed="' + esc(i.item_id) + '" style="left:' + left + '%;top:' + top + '%;z-index:' + zi + '">';
    });
    // 아바타(착용 코스튬·장식 포함) — 방 한가운데 아래. 착용 아바타도 3단계 크기(토르 17:22)
    var avSc = SCALE_CLASS[wornScale.avatar] || 'm';
    /* 앉은 포즈: 입고 있는 전신 그림(코스튬이 있으면 코스튬, 없으면 아바타)에만 적용하고,
       남의 방(방문)에서는 방 주인 포즈를 모르니 항상 서 있는 그림으로 그립니다. */
    var figSlot = worn.costume ? 'costume' : (worn.avatar ? 'avatar' : null);
    /* 앉은 자세: 내 방·홈 카드는 이 기기 설정(M.pose), 방문 화면은 방 주인이 저장한 avatar_sit (12/8 확정 ④).
       avatar_sit 이 없으면(SQL 미적용·저장 전) 방문은 예전처럼 서 있는 그림 */
    var wantSit = visiting() ? (avPosOn && data.room.avatar_sit === true) : (M.pose === 'sit');
    var sitSrc = (wantSit && figSlot) ? sitSrcOf(worn[figSlot]) : null;
    var avStyle = '';
    if (avPosOn) {
      var ap = avatarPosOf(data);
      var nPlaced = placed.length;
      var k = Math.max(0, Math.min(nPlaced, ap.layer));
      var cl = clampAvatar(ap.x / 10, ap.y / 10, avSc);
      avStyle = 'z-index:' + (501 + 2 * k) + ';' + (ap.custom ? 'left:' + cl.x + '%;top:' + cl.y + '%;bottom:auto;transform:translate(-50%,-100%);' : '');
    }
    html += '<div class="mh-stage__avatar mh-stage__avatar--' + avSc + (sitSrc ? ' is-sitting' : '') + '"' + (avStyle ? ' style="' + avStyle + '"' : '') + '>';
    /* acc_back(날개)은 아바타보다 먼저 넣어 뒤에 깔리게 합니다 (12/2 날개 착용 슬롯) */
    ['acc_back', 'avatar', 'costume', 'acc_head', 'acc_hand'].forEach(function (slot) {
      /* 앉은 그림은 전신을 대신하므로, 그 그림이 앉은 쪽이면 반대쪽 몸 그림(아바타↔코스튬)은 그리지 않습니다 */
      if (sitSrc && figSlot !== slot && (slot === 'avatar' || slot === 'costume')) { return; }
      var src = (sitSrc && slot === figSlot) ? sitSrc : (worn[slot] ? assetOf(worn[slot]) : null);
      if (!src) { return; }
      /* 착용한 머리 장식·잡화·날개도 아이템에 저장된 크기(아주 작게~크게)를 그대로 반영합니다 (12/2 혜민 님 요청).
         기준 위치·폭은 CSS(.mh-stage__worn--acc_*)가 잡고, 배율만 --sc-* 클래스가 곱합니다 */
      var wornSc = (slot === 'acc_head' || slot === 'acc_hand' || slot === 'acc_back') ? (' mh-stage__worn--sc-' + (SCALE_CLASS[wornScale[slot]] || 'm')) : '';
      html += '<img class="mh-stage__worn mh-stage__worn--' + slot + wornSc + (sitSrc && slot === figSlot ? ' is-sit' : '') + '" src="' + esc(src) + '" alt="">';
    });
    html += '</div>';
    html += '</div>';

    return html;
  }

  /* 홈 탭 카드: 내 실제 방을 읽기 전용으로 그립니다(튜토리얼·쓰레기·서랍 없음). 실패하면 false 로 알려 주고 카드는 그대로 둡니다. */
  var cardCache = null;
  function renderCard(el, opts) {
    if (!el || !opts || !opts.api || !opts.myId) { return Promise.resolve(false); }
    function paint(html) {
      var slot = el.querySelector('[data-room-slot]');
      if (!slot) { return; }
      slot.innerHTML = html;
      slot.classList.add('is-room');
    }
    if (cardCache) { paint(cardCache); }
    var needCat = !M.catalog || !Object.keys(M.catalog).length;
    var cat = needCat ? opts.api.shopItems().then(function (rows) {
      M.catalog = {};
      (rows || []).forEach(function (r) { M.catalog[r.id] = r; });
    }) : Promise.resolve();
    return cat.then(function () { return opts.api.viewRoom(opts.myId); }).then(function (d) {
      if (!d || !d.room) { return false; }
      cardCache = stageHtml(d, false, true);
      paint(cardCache);
      return true;
    }).catch(function () { return false; });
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
    if (M.room.locked) {
      wrap.innerHTML = '<div class="mh-locked" role="status"><p class="mh-locked__icon" aria-hidden="true">🔒</p>' +
        '<p class="mh-locked__title">지금은 들어갈 수 없는 방이에요</p>' +
        '<p class="mh-locked__sub">방 주인이 방을 닫았어요.</p>' +
        '<button type="button" class="mh-btn" id="mh-leave-visit">' + (M.fromList ? '← 목록으로' : '← 내 방으로') + '</button></div>';
      $('#mh-leave-visit').addEventListener('click', leaveVisit);
      return;
    }
    var data = M.room.data;
    if (!data) {
      wrap.innerHTML = '<p class="mh-empty">아직 방이 만들어지지 않았어요. 잠시 뒤 다시 열어 주세요.</p>';
      return;
    }
    var bgId = data.room && data.room.bg_item_id;
    var bgSrc = bgId ? assetOf(bgId) : null;
    if (!bgSrc) { bgSrc = STARTER_BG; }   // 배경을 아직 안 정했으면 기본 낡은 방 그림 (빈 초록 바탕 방지)
    // 튜토리얼: 본인 방이고 서버가 tutorial_done=false 로 줄 때만 (값이 없으면 = 07 미적용이면 건너뜀)
    var tut = !!(M.room.isOwner && data.room && data.room.tutorial_done === false);
    if (tut && !M.tutorial) { M.tutorial = { left: TRASH.map(function (t) { return t.id; }), saving: false, error: '' }; }
    if (!tut) { M.tutorial = null; }
    var placed = (data.items || []).filter(function (i) { return i.placed; });
    var worn = {};
    var wornScale = {};
    (data.items || []).forEach(function (i) { if (i.equipped_slot) { worn[i.equipped_slot] = i.item_id; wornScale[i.equipped_slot] = i.scale; } });
    /* 앉기/서기 버튼을 띄울지: 지금 입고 있는 전신 그림(코스튬 우선)에 앉은 포즈가 있는지만 봅니다 */
    var wornFig = worn.costume || worn.avatar || null;
    var canSit = !!sitSrcOf(wornFig);

    var html = '';
    if (visiting()) {
      html += '<div class="mh-visitbar"><button type="button" class="mh-btn mh-visitbar__back" id="mh-leave-visit">' + (M.fromList ? '← 목록으로' : '← 내 방으로') + '</button>' +
        '<span class="mh-visitbar__who">' + esc(M.viewNick || '문파원') + ' 님의 방</span></div>';
    }
    if (tut) {
      var left = M.tutorial.left.length;
      html += '<div class="mh-tutorial" id="mh-tutorial" role="status">' +
        (M.tutorial.saving ? '<p class="mh-tutorial__msg">깨끗해졌어요! 저장하는 중이에요…</p>' :
         M.tutorial.error ? '<p class="mh-tutorial__msg">' + esc(M.tutorial.error) + '</p><button type="button" class="mh-btn" id="mh-tut-retry">다시 시도</button>' :
         /* v758: 「5개」가 두 줄로 갈라지지 않게 숫자와 「개」를 한 묶음으로 둡니다 */
         '<p class="mh-tutorial__msg">방이 많이 낡고 어질러져 있어요. 쓰레기를 눌러서 치워 보세요. <b>남은 쓰레기 <span class="mh-nw">' + left + '개</span></b></p>') +
        '</div>';
    }
    if (M.shopCard && !tut && !visiting()) {
      html += '<div class="mh-shopcard" id="mh-shopcard" role="region">' +
        '<p class="mh-shopcard__msg">상점에서 아바타·소품·배경을 사서 방을 꾸밀 수 있어요</p>' +
        shopCardRows() +
        '<div class="mh-shopcard__btns"><button type="button" class="mh-btn" id="mh-sc-shop">상점 구경하기</button>' +
        '<button type="button" class="mh-btn mh-btn--ghost" id="mh-sc-room">내 방 꾸미기</button></div></div>';
    }
    html += stageHtml(data, tut);
    html += avatarBarHtml(data, tut);

    html += '<span class="mh-room__ver" id="mh-room-ver" aria-hidden="true"></span>' +
      /* C안 그룹 정리 (12/2): 현황 줄(작은 표시) → 내 방 관리 → 놀러가기 → 내 보관함. 기능은 그대로, 위치만 정리 */
      '<div class="mh-room__meta mh-room__meta--status">' +
      '<button type="button" class="mh-status-like" id="mh-like" aria-pressed="false">🤍 좋아요</button>' +
      ((M.room.isOwner && !tut && !visiting() && canSit)
        ? '<button type="button" class="mh-status-pose' + (M.pose === 'sit' ? ' is-sit' : '') + '" id="mh-pose" aria-pressed="' +
          (M.pose === 'sit' ? 'true' : 'false') + '" aria-label="' + (M.pose === 'sit' ? '일어나기' : '앉기') + '">' +
          (M.pose === 'sit' ? '🧍 서기' : '🪑 앉기') + '</button>'
        : '') +
      '<span class="mh-status-item" id="mh-visits">👣 방문 ' + fmtNum0(M.room.visits) + '</span>' +
      (M.room.isOwner && !tut && !visiting() ? '<span class="mh-status-item" id="mh-pubstate">' + ((data.room && data.room.is_public === false) ? '🔒 비공개' : '🌐 공개 중') + '</span>' : '') +
      '</div>';
    if (M.room.isOwner && !tut && !visiting()) {
      var isPub = !(data.room && data.room.is_public === false);
      html += '<section class="mh-group" aria-label="내 방 관리"><h4 class="mh-group__title">내 방 관리</h4>' +
        '<label class="mh-switch"><span class="mh-switch__label">방 공개</span>' +
        '<input type="checkbox" id="mh-public" role="switch"' + (isPub ? ' checked' : '') + '><span class="mh-switch__track" aria-hidden="true"></span>' +
        '<span class="mh-switch__state" id="mh-public-state">' + (isPub ? '켜짐' : '꺼짐') + '</span></label>' +
        '<p class="mh-group__note">방을 비공개로 바꾸면 지금 놀러 온 문파원은 바로 나가요.</p></section>';
      html += '<section class="mh-group" aria-label="놀러가기"><h4 class="mh-group__title">놀러가기</h4><div class="mh-group__cards">' +
        (M.members ? '<button type="button" class="mh-gcard" id="mh-random-visit"><span class="mh-gcard__ico">🎲</span>아무 방이나<br>놀러가기</button>' : '') +
        '<button type="button" class="mh-gcard" id="mh-visit-list"><span class="mh-gcard__ico">👥</span>문파원 방<br>놀러가기<small>🔒는 비공개</small></button>' +
        '</div></section>';
    }
    if (M.room.isOwner && !tut) {
      var ownedNow = ownedItems();
      html += '<section class="mh-group" aria-label="내 보관함"><h4 class="mh-group__title">내 보관함</h4>' +
        '<div class="mh-drawer__chips" role="tablist">' + DRAWER_CHIPS.map(function (c) {
          var n = ownedNow.filter(function (i) { var it = M.catalog[i.item_id]; return it && (!c.cats || c.cats.indexOf(it.category) >= 0); }).length;
          return '<button type="button" class="mh-drawer__chip' + (M.drawerCat === c.key ? ' is-active' : '') + (n === 0 ? ' is-zero' : '') + '" data-dcat="' + c.key + '" role="tab">' + c.label + ' <small>' + n + '</small></button>';
        }).join('') + '</div>' +
        '<button type="button" class="mh-chip mh-chip--drawer' + (M.drawerOpen ? ' is-active' : '') + '" id="mh-drawer-toggle" aria-expanded="' + (M.drawerOpen ? 'true' : 'false') + '">🧺 ' + (M.drawerOpen ? '보관함 닫기' : '보관함 열고 꾸미기') + '</button></section>';
    }

    if (M.room.isOwner && !tut) {
      html += '<section class="mh-drawer" id="mh-drawer" aria-label="내 보관함"' + (M.drawerOpen ? '' : ' hidden') + '></section>';
    }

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
    var leaveBtn = $('#mh-leave-visit'); if (leaveBtn) { leaveBtn.addEventListener('click', leaveVisit); }
    var pubBox = $('#mh-public');
    if (pubBox) { pubBox.addEventListener('change', function () { onPublic(pubBox); }); }
    var rndBtn = $('#mh-random-visit');
    if (rndBtn) { rndBtn.addEventListener('click', function () { visitRandom(M.members()); }); }
    var vlistBtn = $('#mh-visit-list');
    if (vlistBtn) { vlistBtn.addEventListener('click', openVisitList); }
    $('#mh-like').addEventListener('click', onLike);
    var poseBtn = $('#mh-pose');
    if (poseBtn) { poseBtn.addEventListener('click', onPoseToggle); }
    var avBack = $('#mh-av-back'), avFront = $('#mh-av-front'), avReset = $('#mh-av-reset');
    if (avBack) { avBack.addEventListener('click', function () { onAvatarLayer('back'); }); }
    if (avFront) { avFront.addEventListener('click', function () { onAvatarLayer('front'); }); }
    if (avReset) { avReset.addEventListener('click', onAvatarReset); }
    $('#mh-comment-form').addEventListener('submit', onComment);
    $$('[data-dcat]', wrap).forEach(function (b) {
      b.addEventListener('click', function () { M.drawerCat = b.getAttribute('data-dcat'); M.drawerPage = 0; M.drawerOpen = true; renderRoom(); });
    });
    var drawerToggle = $('#mh-drawer-toggle');
    if (drawerToggle) {
      drawerToggle.addEventListener('click', function () {
        M.drawerOpen = !M.drawerOpen;
        renderRoom();
      });
    }
    $$('[data-trash]', wrap).forEach(function (b) {
      b.addEventListener('click', function () { onTrash(b.getAttribute('data-trash')); });
    });
    var scShop = $('#mh-sc-shop'), scRoom = $('#mh-sc-room');
    if (scShop) { scShop.addEventListener('click', function () { M.shopCard = false; M.group = 'shop'; M.sub = 'shop'; renderShell(); switchSub('shop'); }); }
    if (scRoom) { scRoom.addEventListener('click', function () { M.shopCard = false; renderRoom(); }); }
    var retry = $('#mh-tut-retry');
    if (retry) { retry.addEventListener('click', function () { M.tutorial.error = ''; finishTutorial(); }); }
    if (M.drawerOpen && M.room.isOwner && !tut) {
      renderDrawer();
    }
    if (M.room.isOwner && !tut) {
      wireStageDrag(wrap);   // 서랍 상태와 무관하게 본인 방에서는 항상 드래그 연결
    }
    /* 진단용: 이 기기가 실제로 쓰는 캐시 버전을 방 화면에 작게 표시 (12/1 드래그 디버깅 — 녹화만으로 버전 확인 가능) */
    var verEl = $('#mh-room-ver');
    if (verEl && window.caches && caches.keys) {
      caches.keys().then(function (keys) {
        var mine = keys.filter(function (k) { return k.indexOf('yeonmot-munpa-') === 0; }).sort();
        if (mine.length && verEl.isConnected) { verEl.textContent = mine[mine.length - 1].replace('yeonmot-munpa-', ''); }
      }).catch(function () { /* 표시 못 해도 방 기능에는 영향 없음 */ });
    }
  }

  /* ---------- 첫 입장 튜토리얼 ---------- */

  function onTrash(id) {
    var t = M.tutorial;
    if (!t || t.saving) { return; }
    t.left = t.left.filter(function (x) { return x !== id; });
    if (t.left.length > 0) { renderRoom(); return; }
    finishTutorial();
  }

  function finishTutorial() {
    var t = M.tutorial;
    if (!t || t.saving) { return; }
    t.saving = true;
    renderRoom();
    M.api.completeTutorial().then(function () {
      if (M.room && M.room.data && M.room.data.room) { M.room.data.room.tutorial_done = true; }
      M.tutorial = null;
      M.drawerOpen = true;   // 완료하면 꾸미기(보관함)가 바로 열려요
      M.shopCard = true;     // v227: 아바타샵 안내 카드 (화면에만 표시, 서버·DB 변경 없음)
      M.toast('방이 깨끗해졌어요! 이제 꾸며 보세요.');
      renderRoom();
    }).catch(function (e) {
      t.saving = false;
      t.error = (e && e.message) || '저장하지 못했어요. 다시 시도해 주세요.';
      renderRoom();
    });
  }

  /* ---------- 내 보관함(꾸미기 서랍) ---------- */

  function ownedItems() {
    return (M.room && M.room.ownedAll) || [];
  }

  function drawerItems() {
    var chip = DRAWER_CHIPS.filter(function (c) { return c.key === M.drawerCat; })[0] || DRAWER_CHIPS[0];
    M.drawerCat = chip.key;
    return ownedItems().filter(function (i) {
      var it = M.catalog[i.item_id];
      if (!it) { return false; }
      return !chip.cats || chip.cats.indexOf(it.category) >= 0;
    });
  }

  function renderDrawer() {
    var box = $('#mh-drawer');
    if (!box || !M.drawerOpen) { return; }
    var PER_PAGE = 6;   /* 토르 확정 스펙: 한 페이지 6개(3열×2행) + 페이지네이션 */
    var owned = ownedItems();
    var items = drawerItems();
    var pages = Math.max(1, Math.ceil(items.length / PER_PAGE));
    M.drawerPage = Math.max(0, Math.min(pages - 1, M.drawerPage || 0));
    var bgId = M.room && M.room.data && M.room.data.room && M.room.data.room.bg_item_id;

    var html = '';   /* 분류 칩은 방 화면의 「내 보관함」 그룹이 그립니다 */

    if (!owned.length) {
      html += '<p class="mh-empty">아직 가진 아이템이 없어요. 상점에서 골라 보세요!</p>';
    } else if (!items.length) {
      html += '<p class="mh-empty">이 분류에는 아직 아이템이 없어요.</p>';
    } else {
      html += '<div class="mh-drawer__grid">';
      items.slice(M.drawerPage * PER_PAGE, (M.drawerPage + 1) * PER_PAGE).forEach(function (i) {
        html += drawerCardHtml(i, bgId);
      });
      html += '</div>';
      if (pages > 1) {
        html += '<div class="mh-drawer__pager">' +
          '<button type="button" class="mh-btn mh-btn--ghost" data-dpage="-1"' + (M.drawerPage === 0 ? ' disabled' : '') + '>◀</button>' +
          '<span class="mh-drawer__pageno">' + (M.drawerPage + 1) + ' / ' + pages + '</span>' +
          '<button type="button" class="mh-btn mh-btn--ghost" data-dpage="1"' + (M.drawerPage >= pages - 1 ? ' disabled' : '') + '>▶</button></div>';
      }
      html += '<p class="mh-drawer__hint">배치한 가구는 방에서 손가락으로 끌어 옮길 수 있어요.</p>';
    }
    box.innerHTML = html;

    $$('[data-dpage]', box).forEach(function (b) {
      b.addEventListener('click', function () { M.drawerPage = (M.drawerPage || 0) + Number(b.getAttribute('data-dpage')); renderDrawer(); });
    });
    $$('[data-dplace]', box).forEach(function (b) {
      b.addEventListener('click', function () { onPlace(b.getAttribute('data-dplace')); });
    });
    $$('[data-dz]', box).forEach(function (b) {
      b.addEventListener('click', function () { onReorder(b.getAttribute('data-dzid'), b.getAttribute('data-dz')); });
    });
    $$('[data-dunplace]', box).forEach(function (b) {
      b.addEventListener('click', function () { onUnplace(b.getAttribute('data-dunplace')); });
    });
    $$('[data-dscale]', box).forEach(function (b) {
      b.addEventListener('click', function () { onScale(b.getAttribute('data-dscale'), b.getAttribute('data-scale')); });
    });
    $$('[data-dbg]', box).forEach(function (b) {
      b.addEventListener('click', function () { onSetBackground(b.getAttribute('data-dbg')); });
    });
    $$('[data-dresell]', box).forEach(function (b) {
      b.addEventListener('click', function () { onResell(b.getAttribute('data-dresell')); });
    });
    $$('[data-dpose]', box).forEach(function (b) {
      b.addEventListener('click', onPoseToggle);
    });
    $$('[data-dequip]', box).forEach(function (b) {
      b.addEventListener('click', function () { onEquip(b.getAttribute('data-dequip'), b.getAttribute('data-slot'), b); });
    });
  }

  /* 지금 방에 그려지는 전신 그림(코스튬 우선, 없으면 아바타)인 아이템인지 — 앉기 버튼은 이 카드에만 */
  function isWornFigure(itemId) {
    var items = (M.room && M.room.data && M.room.data.items) || [];
    var w = {};
    items.forEach(function (x) { if (x.equipped_slot) { w[x.equipped_slot] = x.item_id; } });
    return (w.costume || w.avatar || null) === itemId;
  }
  function drawerCardHtml(i, bgId) {
    var it = M.catalog[i.item_id] || {};
    var src = assetPathOf(it) ? './' + assetPathOf(it) : null;
    var badge = '';
    if (i.item_id === bgId) { badge = '<span class="mh-dcard__badge">배경 사용 중</span>'; }
    else if (i.placed) { badge = '<span class="mh-dcard__badge">배치됨</span>'; }
    else if (i.equipped_slot) { badge = '<span class="mh-dcard__badge">착용 중</span>'; }
    var h = '<article class="mh-dcard" data-item="' + esc(i.item_id) + '">' +
      badge +
      (src ? '<img class="mh-dcard__img" src="' + esc(src) + '" alt="">' : '<div class="mh-dcard__img mh-dcard__img--empty">🎁</div>') +
      '<p class="mh-dcard__name">' + esc(it.name || i.item_id) + '</p>' +
      '<div class="mh-dcard__actions">';
    var slot = EQUIP_SLOT_BY_CATEGORY[it.category];
    var scaleRow = '<div class="mh-dcard__scale">' + SCALE_LIST.map(function (s) {
      return '<button type="button" class="mh-dcard__scalebtn' + ((i.scale || '보통') === s ? ' is-active' : '') + '" data-dscale="' + esc(i.item_id) + '" data-scale="' + s + '">' + s + '</button>';
    }).join('') + '</div>';
    if (it.category === 'room') {
      h += i.item_id === bgId
        ? '<button type="button" class="mh-btn mh-btn--ghost" data-dbg="">기본 배경으로</button>'
        : '<button type="button" class="mh-btn" data-dbg="' + esc(i.item_id) + '">배경으로 쓰기</button>';
    } else if (isPlaceable(it.category) && i.placed) {
      /* 방에 놓인 상태 — 가구·펫·아바타·잡화 모두 같은 조작(크기 4단계 + 빼기).
         착용 슬롯이 있는 아이템은 서버가 배치와 착용을 함께 두지 않으므로 안내를 붙입니다 */
      if (slot) { h += '<span class="mh-dcard__hint">방에서 빼면 착용할 수 있어요</span>'; }
      var ord = placedOrder(), pos = ord.indexOf(i.item_id);
      h += scaleRow +
        '<div class="mh-dcard__order">' +
        '<button type="button" class="mh-dcard__orderbtn" data-dz="back" data-dzid="' + esc(i.item_id) + '"' + (pos <= 0 ? ' disabled' : '') + '>뒤로</button>' +
        '<button type="button" class="mh-dcard__orderbtn" data-dz="front" data-dzid="' + esc(i.item_id) + '"' + (pos < 0 || pos >= ord.length - 1 ? ' disabled' : '') + '>앞으로</button>' +
        '</div>' +
        '<button type="button" class="mh-btn mh-btn--ghost" data-dunplace="' + esc(i.item_id) + '">빼기</button>';
    } else if (slot) {
      /* 아직 방에 없음 — 착용(아바타·잡화)과 배치를 모두 고를 수 있어요
         착용 중이면 아바타처럼 잡화도 크기 버튼 줄을 보여 줍니다 (12/2 혜민 님 요청: 그랑죠·볼끼도 착용한 채로 조절) */
      if (i.equipped_slot === slot && WORN_SCALABLE_SLOTS.indexOf(slot) >= 0) { h += scaleRow; }
      /* 12/8 준형 님 요청: 입고 있는 전신 그림(코스튬 우선)에 앉은 그림이 있으면 그 카드 안에서도 앉기/서기. 상태 줄 버튼과 같은 onPoseToggle */
      if (i.equipped_slot === slot && isWornFigure(i.item_id) && sitSrcOf(i.item_id)) {
        h += '<button type="button" class="mh-btn mh-btn--ghost mh-dcard__pose' + (M.pose === 'sit' ? ' is-sit' : '') + '" data-dpose="1" aria-pressed="' +
          (M.pose === 'sit' ? 'true' : 'false') + '">' + (M.pose === 'sit' ? '🧍 서기' : '🪑 앉기') + '</button>';
      }
      h += '<button type="button" class="mh-btn mh-btn--ghost" data-dequip="' + esc(i.item_id) + '" data-slot="' + slot + '">' +
        (i.equipped_slot === slot ? '착용 해제' : '착용하기') + '</button>';
      if (isPlaceable(it.category)) {
        h += '<button type="button" class="mh-btn" data-dplace="' + esc(i.item_id) + '">배치하기</button>';
      }
    } else if (isPlaceable(it.category)) {
      h += '<button type="button" class="mh-btn" data-dplace="' + esc(i.item_id) + '">배치하기</button>';
    }
    if (!it.is_limited) {
      h += '<button type="button" class="mh-btn mh-btn--ghost mh-btn--resell" data-dresell="' + esc(i.item_id) + '">되팔기</button>';
    }
    return h + '</div></article>';
  }

  /* 되팔기: 서버 견적(myhome_resell_quote)의 숫자를 확인창에 그대로 보여 주고, 실제 환급은 서버(myhome_resell)가 정해요 */
  function onResell(itemId) {
    var it = M.catalog[itemId] || {};
    M.api.resellQuote(itemId).then(function (q) {
      if (!q || !q.ok) { M.toast((q && q.reason) || '지금은 되팔 수 없어요'); return; }
      var old = document.querySelector('.mh-confirm'); if (old) { old.remove(); }
      var ov = document.createElement('div');
      ov.className = 'mh-confirm'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
      var later = (q.refund_after < q.refund)
        ? '<p class="mh-confirm__note">12월 2일 0시부터는 산 가격의 30%(' + esc(fmtP(q.refund_after)) + ')만 돌려받아요.</p>' : '';
      ov.innerHTML = '<div class="mh-confirm__box">' +
        '<p class="mh-confirm__title">되팔겠습니까?</p>' +
        '<p class="mh-confirm__item">' + esc(it.name || itemId) + '</p>' +
        '<p class="mh-confirm__item">' + esc(fmtP(q.paid)) + '에 산 아이템을 팔면<br><b>' + esc(fmtP(q.refund)) + '</b>를 돌려받아요.</p>' +
        later +
        '<p class="mh-confirm__note">가방에서 제거돼요. 다시 가지려면 다시 사야 해요.</p>' +
        '<div class="mh-confirm__btns">' +
        '<button type="button" class="mh-btn mh-btn--ghost" data-no>취소</button>' +
        '<button type="button" class="mh-btn" data-yes>되팔기</button></div></div>';
      function close() { ov.remove(); }
      ov.addEventListener('click', function (e) { if (e.target === ov) { close(); } });
      ov.querySelector('[data-no]').addEventListener('click', close);
      ov.querySelector('[data-yes]').addEventListener('click', function () {
        this.disabled = true; close();
        M.api.resell(itemId).then(function (r) {
          M.toast('되팔았어요 (' + fmtP(r && r.refund || 0) + ' 환급)');
          return refreshAll();
        }).catch(showErr);
      });
      document.body.appendChild(ov);
    }).catch(showErr);
  }

  function afterRoomChange(promise, okMsg) {
    return promise.then(function () {
      if (okMsg) { M.toast(okMsg); }
      return loadRoom();
    }).then(function () { renderRoom(); }).catch(showErr);
  }

  function onPlace(itemId) {
    if (M.reordering) { M.toast('순서를 저장하는 중이에요. 잠깐만요'); return; }
    /* 착용 중인 아이템(아바타·잡화)은 서버가 배치를 거부하므로 먼저 착용을 풀고 놓습니다 */
    var mine = ownedItems().filter(function (o) { return o.item_id === itemId; })[0] || {};
    var p = mine.equipped_slot ? M.api.unequip(itemId) : Promise.resolve();
    /* 이미 놓인 아이템 수만큼 조금씩 비켜 놓기 — 여러 개를 놓을 때 같은 좌표(500,700)에 겹쳐
       한 개만 보이던 문제 방지 */
    var n = ((M.room && M.room.data && M.room.data.items) || []).filter(function (i) { return i.placed; }).length;
    var x = 380 + (n % 4) * 90;
    var y = 600 + (Math.floor(n / 4) % 3) * 70;
    p = p.then(function () { return M.api.placeItem(itemId, x, y, 0, '보통'); });
    return afterRoomChange(p, '방에 놓았어요! 손가락으로 끌어 자리를 잡아 주세요 🛋️').then(function () {
      if (M.sub === 'shop') { renderShop(); }
    });
  }
  /* 앞/뒤 순서 (12/2 혜민 님 결정, 뮤즈 전달): 놓인 아이템을 z 순서대로 세운 뒤 한 칸씩
     앞/뒤로 옮깁니다 (혜민 님 11:29 「한칸씩이 좋아」). z가 같은 아이템끼리도 순서가 분명해지도록 0부터 다시 번호를 매기고,
     값이 바뀐 아이템만 서버(myhome_move_item)로 보냅니다. x·y는 현재 값 그대로. */
  function placedList() {
    var items = (M.room && M.room.data && M.room.data.items) || [];
    return items.map(function (i, idx) { return { i: i, idx: idx }; }).filter(function (o) { return o.i.placed; })
      .sort(function (a, b) { return ((a.i.z || 0) - (b.i.z || 0)) || (a.idx - b.idx); });
  }
  function placedOrder() { return placedList().map(function (o) { return o.i.item_id; }); }
  function onReorder(itemId, dir) {
    if (M.reordering) { return; }
    var list = placedList();
    var cur = list.filter(function (o) { return o.i.item_id === itemId; })[0];
    if (!cur || list.length < 2 || list.length > 999) { return; }
    var at = list.indexOf(cur);
    var to = dir === 'front' ? at + 1 : at - 1;
    if (to < 0 || to >= list.length) { return; }
    var next = list.slice();
    next.splice(at, 1);
    next.splice(to, 0, cur);
    var jobs = [];
    next.forEach(function (o, n) {
      if ((o.i.z || 0) !== n) { jobs.push({ id: o.i.item_id, x: o.i.x == null ? 500 : o.i.x, y: o.i.y == null ? 500 : o.i.y, z: n }); }
    });
    if (!jobs.length) { return; }
    M.reordering = true;
    var chain = Promise.resolve();
    jobs.forEach(function (j) { chain = chain.then(function () { return M.api.moveItem(j.id, j.x, j.y, j.z); }); });
    chain.then(function () { return loadRoom(); }).then(function () {
      renderRoom();
      M.toast(dir === 'front' ? '한 칸 앞으로 보냈어요' : '한 칸 뒤로 보냈어요');
    }).catch(function (e) {
      showErr(e);
      /* 일부만 저장된 채 실패해도 서버 상태를 다시 읽어 화면을 맞춘 뒤에 잠금을 풉니다 (v151) */
      return loadRoom().then(function () { renderRoom(); }).catch(function () { /* 다시 읽기도 실패하면 그대로 */ });
    }).then(function () { M.reordering = false; });
  }
  function onUnplace(itemId) {
    if (M.reordering) { M.toast('순서를 저장하는 중이에요. 잠깐만요'); return; }
    afterRoomChange(M.api.unplaceItem(itemId), '치웠어요. 보관함에는 그대로 있어요');
  }
  function onScale(itemId, scale) {
    if (M.reordering) { M.toast('순서를 저장하는 중이에요. 잠깐만요'); return; }
    afterRoomChange(M.api.setItemScale(itemId, scale), null);
  }
  function onSetBackground(itemId) {
    if (M.reordering) { M.toast('순서를 저장하는 중이에요. 잠깐만요'); return; }
    afterRoomChange(M.api.setBackground(itemId || null), itemId ? '방 배경을 바꿨어요 🖼️' : '기본 배경으로 돌렸어요');
  }

  /* ---------- 착용 아바타 자리 저장 · 앞/뒤 · 초기화 ---------- */
  function avatarFigure(data) {
    var w = {};
    (data.items || []).forEach(function (i) { if (i.equipped_slot) { w[i.equipped_slot] = i.item_id; } });
    return w.costume || w.avatar || null;
  }
  /* 아바타 앞/뒤(한 칸씩) · 기본 자리 버튼 — 본인 방, 서버 SQL 적용됨, 입은 전신 그림이 있을 때만 */
  function avatarBarHtml(data, tut) {
    if (tut || visiting() || !(M.room && M.room.isOwner) || !hasAvatarPos(data) || !avatarFigure(data)) { return ''; }
    var ap = avatarPosOf(data);
    var n = placedSorted(data.items).length;
    var k = Math.max(0, Math.min(n, ap.layer));
    return '<div class="mh-avbar" role="group" aria-label="내 아바타 자리">' +
      '<span class="mh-avbar__label">내 아바타</span>' +
      '<button type="button" class="mh-dcard__orderbtn" id="mh-av-back"' + (k <= 0 ? ' disabled' : '') + '>뒤로</button>' +
      '<button type="button" class="mh-dcard__orderbtn" id="mh-av-front"' + (k >= n ? ' disabled' : '') + '>앞으로</button>' +
      '<button type="button" class="mh-dcard__orderbtn" id="mh-av-reset"' + (ap.custom || k > 0 ? '' : ' disabled') + '>기본 자리</button>' +
      '</div>';
  }
  /* 서버에 저장하고 방을 다시 읽어 그립니다. 실패하면 서버 값으로 되돌립니다. 저장 중엔 끌기·순서 변경을 막아요(M.reordering 재사용) */
  function saveAvatarPos(x, y, layer, sit, okMsg) {
    if (M.reordering) { renderRoom(); return Promise.resolve(); }
    M.reordering = true;
    return M.api.setAvatarPos(x, y, layer, sit).then(function () {
      cardCache = null;
      return loadRoom();
    }).then(function () {
      renderRoom();
      if (okMsg) { M.toast(okMsg); }
    }).catch(function (e) {
      showErr(e);
      return loadRoom().then(function () { renderRoom(); }).catch(function () { /* 다시 읽기도 실패하면 그대로 */ });
    }).then(function () { M.reordering = false; });
  }
  function onAvatarLayer(dir) {
    var data = M.room && M.room.data;
    if (!data || !hasAvatarPos(data)) { return; }
    var ap = avatarPosOf(data);
    var n = placedSorted(data.items).length;
    var k = Math.max(0, Math.min(n, ap.layer)) + (dir === 'front' ? 1 : -1);
    if (k < 0 || k > n) { return; }
    saveAvatarPos(ap.x, ap.y, k, M.pose === 'sit', dir === 'front' ? '아바타를 한 칸 앞으로 보냈어요' : '아바타를 한 칸 뒤로 보냈어요');
  }
  function onAvatarReset() {
    var data = M.room && M.room.data;
    if (!data || !hasAvatarPos(data)) { return; }
    /* 앉아 있으면 앉은 자세를 방문자에게도 보이게 하려고 기본 좌표를 명시해서 저장(서버는 좌표가 null 이면 avatar_sit 도 비웁니다) */
    var sit = M.pose === 'sit';
    saveAvatarPos(sit ? AV_DEFAULT_X : null, sit ? AV_DEFAULT_Y : null, sit ? 0 : null, sit ? true : null, '아바타를 기본 자리로 돌렸어요');
  }
  /* 앉은 채 놓으면: 발밑점이 들어 있는 가구 중 가장 앞(rank 가장 큰) 가구 바로 앞으로 (k = rank + 1). 없으면 null */
  function sitLayerAt(stage, px, py, data) {
    var order = placedSorted(data.items);
    var best = -1;
    $$('.mh-stage__item[data-placed]', stage).forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (px < r.left || px > r.right || py < r.top || py > r.bottom) { return; }
      var id = el.getAttribute('data-placed');
      for (var n = 0; n < order.length; n++) { if (order[n].i.item_id === id && n > best) { best = n; } }
    });
    return best < 0 ? null : best + 1;
  }
  /* 그림의 그 지점이 투명한지 (object-fit: contain 계산). 읽을 수 없으면 불투명으로 봅니다 */
  function figureOpaqueAt(img, px, py) {
    try {
      var r = img.getBoundingClientRect();
      var nw = img.naturalWidth, nh = img.naturalHeight;
      if (!nw || !nh) { return true; }
      var sc = Math.min(r.width / nw, r.height / nh);
      var ox = r.left + (r.width - nw * sc) / 2, oy = r.top + (r.height - nh * sc) / 2;
      var ix = Math.floor((px - ox) / sc), iy = Math.floor((py - oy) / sc);
      if (ix < 0 || iy < 0 || ix >= nw || iy >= nh) { return false; }
      var cv = document.createElement('canvas'); cv.width = 1; cv.height = 1;
      var cx = cv.getContext('2d');
      cx.drawImage(img, ix, iy, 1, 1, 0, 0, 1, 1);
      return cx.getImageData(0, 0, 1, 1).data[3] > 16;
    } catch (e) { return true; }
  }

  /* 스테이지 드래그 배치 — 본인 방이면 서랍이 닫혀 있어도 동작
     v114: iOS 사파리에서 pointerdown + setPointerCapture 조합이 pointermove를 주지 않는 사례
     (12/1 혜민 님 아이폰 녹화, 토르 분석)가 있어 touch·mouse 이벤트로 분리한다.
     move/end는 document에 한 번만 걸고 M.drag로 판정 — renderRoom이 반복돼도 중복 등록되지 않는다 */
  function dragPoint(ev) {
    if (ev.touches && ev.touches[0]) { return { x: ev.touches[0].clientX, y: ev.touches[0].clientY }; }
    if (ev.changedTouches && ev.changedTouches[0]) { return { x: ev.changedTouches[0].clientX, y: ev.changedTouches[0].clientY }; }
    return { x: ev.clientX, y: ev.clientY };
  }
  function dragStart(ev, el, stage) {
    ev.preventDefault();   /* 스크롤·이미지 끌기·텍스트 선택 차단 */
    if (M.reordering) { return; }   /* 앞/뒤 순서를 저장하는 동안은 끌기 막음 (v151) */
    var rect = stage.getBoundingClientRect();
    M.drag = {
      el: el, id: el.getAttribute('data-placed'), rect: rect,
      hw: (el.offsetWidth / 2) / rect.width * 100,
      hh: (el.offsetHeight / 2) / rect.height * 100
    };
    el.classList.add('is-dragging');
  }
  /* 착용 아바타 끌기 시작 — 그림의 투명한 곳을 누르면 아래에 있는 가구(또는 다른 아바타 그림) 쪽으로 넘깁니다 */
  function avatarDragStart(ev, img, stage) {
    var p = dragPoint(ev);
    var hits = document.elementsFromPoint ? document.elementsFromPoint(p.x, p.y) : [img];
    var picked = null;
    for (var n = 0; n < hits.length; n++) {
      var h = hits[n];
      if (!stage.contains(h)) { continue; }
      if (h.hasAttribute && h.hasAttribute('data-placed')) { picked = { kind: 'item', el: h }; break; }
      if (h.classList && (h.classList.contains('mh-stage__worn--avatar') || h.classList.contains('mh-stage__worn--costume')) && figureOpaqueAt(h, p.x, p.y)) { picked = { kind: 'avatar', el: h }; break; }
    }
    if (!picked) { return; }
    if (picked.kind === 'item') { dragStart(ev, picked.el, stage); return; }
    ev.preventDefault();
    if (M.reordering) { return; }
    var box = stage.querySelector('.mh-stage__avatar');
    if (!box) { return; }
    var rect = stage.getBoundingClientRect();
    var br = box.getBoundingClientRect();
    M.drag = {
      kind: 'avatar', el: box, id: null, rect: rect, stage: stage,
      hw: (box.offsetWidth / 2) / rect.width * 100,
      hh: box.offsetHeight / rect.height * 100,      // 발밑 기준이라 위쪽 여유 = 아바타 전체 높이
      offx: p.x - (br.left + br.width / 2), offy: p.y - br.bottom   // 잡은 자리와 발밑의 차이 — 처음에 튀지 않게
    };
    box.style.left = ((br.left + br.width / 2 - rect.left) / rect.width * 100) + '%';
    box.style.top = ((br.bottom - rect.top) / rect.height * 100) + '%';
    box.style.bottom = 'auto';
    box.style.transform = 'translate(-50%,-100%)';
    box.classList.add('is-dragging');
  }
  function dragMove(ev) {
    if (!M.drag) { return; }
    if (ev.cancelable) { ev.preventDefault(); }
    var p = dragPoint(ev);
    var r = M.drag.rect;
    var el = M.drag.el;
    if (M.drag.kind === 'avatar') {
      var aleft = Math.max(M.drag.hw, Math.min(100 - M.drag.hw, (p.x - M.drag.offx - r.left) / r.width * 100));
      var atop = Math.max(Math.min(M.drag.hh, 100), Math.min(100, (p.y - M.drag.offy - r.top) / r.height * 100));
      el.style.left = aleft + '%';
      el.style.top = atop + '%';
      M.drag.left = aleft; M.drag.top = atop;
      return;
    }
    var left = Math.max(M.drag.hw, Math.min(100 - M.drag.hw, (p.x - r.left) / r.width * 100));
    var top = Math.max(M.drag.hh, Math.min(100 - M.drag.hh, (p.y - r.top) / r.height * 100));
    el.style.left = left + '%';
    el.style.top = top + '%';
    M.drag.left = left; M.drag.top = top;
  }
  function dragEnd() {
    if (!M.drag) { return; }
    var d = M.drag;
    M.drag = null;
    d.el.classList.remove('is-dragging');
    if (d.kind === 'avatar') {
      if (d.left == null) { renderRoom(); return; }   // 눌렀다 뗀 것뿐이면 원래 그림으로
      var data = M.room && M.room.data;
      var ap = avatarPosOf(data);
      var sit = M.pose === 'sit';
      var layer = ap.layer;
      if (sit) {
        /* 앉기: 놓은 발밑점이 가구 위면 그 가구 바로 앞으로 얹기 (앉기 스냅 없음 — 12/8 확정 ③) */
        var fr = d.rect;
        var hit = sitLayerAt(d.stage, fr.left + d.left / 100 * fr.width, fr.top + d.top / 100 * fr.height, data);
        if (hit != null) { layer = hit; }
      }
      saveAvatarPos(Math.round(d.left * 10), Math.round(d.top * 10), layer, sit, null);
      return;
    }
    if (d.left == null) { return; }
    var x = Math.round(d.left * 10), y = Math.round(d.top * 10);
    M.api.moveItem(d.id, x, y, null).then(function () {
      return loadRoom();
    }).then(function () { renderRoom(); }).catch(function (e) {
      showErr(e);
      loadRoom().then(function () { renderRoom(); });
    });
  }
  var stageDocWired = false;
  /* root 안의 스테이지만 고른다 — document 전체에서 찾으면 홈 탭 카드의 읽기 전용 스테이지가
     먼저 잡혀 방 아이템에 리스너가 안 붙는다 (12/1 혜민 님 드래그 간헐 실패 원인, 토르 지적) */
  function wireStageDrag(root) {
    var stage = (root || document).querySelector('.mh-stage');
    if (!stage) { return; }
    $$('.mh-stage__item[data-placed]', stage).forEach(function (el) {
      el.addEventListener('touchstart', function (ev) { dragStart(ev, el, stage); }, { passive: false });
      el.addEventListener('mousedown', function (ev) { dragStart(ev, el, stage); });
    });
    if (stage.classList.contains('is-avatar-drag')) {
      $$('.mh-stage__worn--avatar, .mh-stage__worn--costume', stage).forEach(function (img) {
        img.setAttribute('draggable', 'false');
        img.addEventListener('touchstart', function (ev) { avatarDragStart(ev, img, stage); }, { passive: false });
        img.addEventListener('mousedown', function (ev) { avatarDragStart(ev, img, stage); });
      });
    }
    if (!stageDocWired) {
      stageDocWired = true;
      document.addEventListener('touchmove', dragMove, { passive: false });
      document.addEventListener('touchend', dragEnd);
      document.addEventListener('touchcancel', dragEnd);
      document.addEventListener('mousemove', dragMove);
      document.addEventListener('mouseup', dragEnd);
    }
  }

  function renderCommentList() {
    var ul = $('#mh-comment-list');
    if (!ul) { return; }
    if (!M.comments.length) {
      ul.innerHTML = '<li class="mh-comments__empty">첫 일촌평을 남겨 보세요!</li>';
      return;
    }
    var ownerIsMe = roomOwnerId() === M.myId;
    ul.innerHTML = M.comments.map(function (c) {
      var mine = !!(c.author_id && c.author_id === M.myId);
      var id = esc(c.id);
      var who = '<b>' + esc(c.author_nickname || c.nickname || '문파원') + '</b> ';
      var time = ' <time>' + esc((c.created_at || '').slice(0, 10)) + '</time>';
      if (M.editingComment != null && String(M.editingComment) === String(c.id) && mine) {
        return '<li class="mh-comment is-editing">' + who +
          '<input class="mh-comment__edit" id="mh-comment-edit" maxlength="200" value="' + esc(c.body) + '">' +
          '<span class="mh-comment__acts"><button type="button" class="mh-comment__btn" data-csave="' + id + '">저장</button>' +
          '<button type="button" class="mh-comment__btn" data-ccancel="1">취소</button></span></li>';
      }
      /* 수정은 작성자 본인만, 삭제는 작성자 본인 + 방 주인(남의 글) — 서버도 같은 규칙으로 판정 */
      var acts = (mine ? '<button type="button" class="mh-comment__btn" data-cedit="' + id + '">수정</button>' : '') +
        ((mine || ownerIsMe) ? '<button type="button" class="mh-comment__btn" data-cdel="' + id + '">삭제</button>' : '');
      return '<li class="mh-comment">' + who + esc(c.body) + time + (acts ? ' <span class="mh-comment__acts">' + acts + '</span>' : '') + '</li>';
    }).join('');
    $$('[data-cedit]', ul).forEach(function (b) { b.addEventListener('click', function () { M.editingComment = b.getAttribute('data-cedit'); renderCommentList(); var i = $('#mh-comment-edit'); if (i) { i.focus(); } }); });
    $$('[data-ccancel]', ul).forEach(function (b) { b.addEventListener('click', function () { M.editingComment = null; renderCommentList(); }); });
    $$('[data-csave]', ul).forEach(function (b) { b.addEventListener('click', function () { onCommentSave(b.getAttribute('data-csave')); }); });
    $$('[data-cdel]', ul).forEach(function (b) { b.addEventListener('click', function () { onCommentDelete(b.getAttribute('data-cdel')); }); });
  }

  function onCommentSave(id) {
    var inp = $('#mh-comment-edit');
    var body = inp ? (inp.value || '').trim() : '';
    if (!body) { M.toast('내용을 입력해 주세요'); return; }
    M.api.updateComment(id, body).then(function () {
      M.editingComment = null;
      M.toast('일촌평을 고쳤어요');
      return loadComments();
    }).then(renderCommentList).catch(actionErr);
  }
  function onCommentDelete(id) {
    if (!window.confirm('이 일촌평을 삭제할까요?')) { return; }
    M.api.deleteComment(id).then(function () {
      if (String(M.editingComment) === String(id)) { M.editingComment = null; }
      M.toast('일촌평을 삭제했어요');
      return loadComments();
    }).then(renderCommentList).catch(actionErr);
  }

  function fmtNum0(n) { var v = Number(n); return (n == null || isNaN(v)) ? '0' : v.toLocaleString(); }

  function onPublic(box) {
    var want = box.checked;
    box.disabled = true;
    M.api.setRoomPublic(want).then(function () {
      if (M.room && M.room.data && M.room.data.room) { M.room.data.room.is_public = want; }
      var st = $('#mh-public-state'); if (st) { st.textContent = want ? '켜짐' : '꺼짐'; }
      var ps = $('#mh-pubstate'); if (ps) { ps.textContent = want ? '🌐 공개 중' : '🔒 비공개'; }
      M.toast(want ? '방을 공개했어요' : '방을 비공개로 바꿨어요. 이제 다른 문파원은 들어올 수 없어요');
    }).catch(function (e) { box.checked = !want; showErr(e); }).then(function () { box.disabled = false; });
  }

  /* 서버가 「들어갈 수 없는 방」으로 거절하면(방이 막 비공개가 됨) 20초 확인을 기다리지 않고 바로 잠긴 방 화면 */
  function isLockedErr(e) { return !!(e && e.message && String(e.message).indexOf('들어갈 수 없는 방') >= 0); }
  function actionErr(e) { if (visiting() && isLockedErr(e)) { lockRoom(); } else { showErr(e); } }

  function onLike() {
    M.api.toggleLike(roomOwnerId()).then(function (r) {
      var on = !!(r && r.liked), lk = $('#mh-like');
      if (lk) { lk.textContent = on ? '❤️ 좋아요' : '🤍 좋아요'; lk.setAttribute('aria-pressed', on ? 'true' : 'false'); lk.classList.toggle('is-on', on); }
      M.toast(on ? '좋아요를 눌렀어요 ❤️' : '좋아요를 취소했어요');
    }).catch(actionErr);
  }

  /* 앉기 ↔ 서기 — 이 기기에만 저장하고 방 화면·홈 카드를 다시 그립니다 (서버 저장 없음) */
  function onPoseToggle() {
    M.pose = M.pose === 'sit' ? 'stand' : 'sit';
    writePose(M.pose);
    cardCache = null;   // 홈 탭 카드도 다음에 그릴 때 새 포즈로
    M.toast(M.pose === 'sit' ? '방바닥에 앉았어요 🪑' : '다시 일어섰어요 🧍');
    var data = M.room && M.room.data;
    if (data && hasAvatarPos(data) && M.room.isOwner && !visiting()) {
      /* 방문자에게도 앉은 자세가 보이도록 서버에 저장(12/8 확정 ④). 좌표가 없으면 기본 좌표를 같이 저장 — 서버는 좌표가 null 이면 avatar_sit 을 비워요 */
      var ap = avatarPosOf(data);
      if (!ap.custom && M.pose !== 'sit') { saveAvatarPos(null, null, null, null, null); return; }
      saveAvatarPos(ap.x, ap.y, ap.layer, M.pose === 'sit', null);
      return;
    }
    renderRoom();
  }

  function onComment(ev) {
    ev.preventDefault();
    var input = $('#mh-comment-input');
    var body = (input.value || '').trim();
    if (!body) { return; }
    M.api.addComment(roomOwnerId(), body).then(function () {
      input.value = '';
      return loadComments();
    }).then(renderCommentList).catch(actionErr);
  }

  /* ---------- 상점 ---------- */

  function renderShop() {
    var wrap = $('#mh-shop');
    if (!wrap) { return; }
    /* v963 — 비매품(active:false)은 상점 목록에 내지 않습니다. 이미 받은 케이크 등은 M.catalog·보관함·내 방에 그대로 남습니다. */
    var items = Object.keys(M.catalog).map(function (k) { return M.catalog[k]; })
      .filter(function (it) { return it && it.active !== false; });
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
      { label: '날개', cats: ['wings'] },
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
      var src = assetPathOf(it) ? './' + assetPathOf(it) : null;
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
        }
        if (isPlaceable(it.category)) {
          h += mine.placed
            ? '<span class="mh-card__owned">방에 배치됨</span>'
            : '<button type="button" class="mh-btn" data-place="' + esc(it.id) + '">배치하기</button>';
        } else if (!slot) {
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
    /* v948 — 시즌 한정은 판매 기간(한국 날짜 기준) 안에만 보여 줍니다. 서버 myhome_purchase 와 같은 기준이라
       기간이 지난 아이템을 눌렀을 때 「지금은 판매하지 않는 상품」 오류가 나지 않습니다.
       이미 가진 아이템은 기간이 지나도 보관함에서 꾸미기·착용을 할 수 있게 그대로 보여 줍니다. */
    function kstDayStart(v) { return v ? Date.parse(String(v).slice(0, 10) + 'T00:00:00+09:00') : null; }
    function onSaleNow(it) {
      if (it.active === false) { return false; }
      if (!it.is_limited) { return true; }
      var now = Date.now();
      var from = kstDayStart(it.sale_start), to = kstDayStart(it.sale_end);
      if (from !== null && now < from) { return false; }
      if (to !== null && now >= to + 86400000) { return false; }   /* sale_end 날짜까지 판매 */
      return true;
    }
    var active = items.filter(function (it) { return owned[it.id] ? true : onSaleNow(it); });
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
      { key: 'wings', label: '날개', cats: ['wings'] },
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
    var html = (M.showPoints ? '<p class="mh-bal">내 포인트 <b data-points>–</b></p>' : '');
    /* v962 V2.001(html.ui2): 상점 버튼 하나로 들어오므로 「시즌 상점 / 상시 판매」 전환은 상점 화면 안 서브탭 */
    if (isUi2()) {
      var regOn = M.shopTab === 'regular';
      html = '<div class="mh-shop__sub" role="tablist" aria-label="상점 구분">' +
        '<button type="button" class="mh-shop__subt' + (regOn ? '' : ' is-active') + '" data-shoptab="limited" role="tab" aria-selected="' + (!regOn) + '">🎄 시즌 상점</button>' +
        '<button type="button" class="mh-shop__subt' + (regOn ? ' is-active' : '') + '" data-shoptab="regular" role="tab" aria-selected="' + regOn + '">🛍️ 상시 판매</button>' +
        '</div>' + html;
    }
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
    $$('[data-place]', wrap).forEach(function (b) {
      b.addEventListener('click', function () { onPlace(b.getAttribute('data-place')); });
    });
  }

  /* 구매 확인 창 — 「사기」를 누르면 바로 사지 않고 한 번 더 물어봅니다 (실수 구매 방지) */
  function confirmBuy(itemId, onYes) {
    var it = M.catalog[itemId] || {};
    var card = M.body.querySelector('[data-item="' + itemId + '"]');
    var priceEl = card && (card.querySelector('.mh-card__now') || card.querySelector('.mh-card__price'));
    var priceTxt = priceEl ? priceEl.textContent.replace(/\s*12월 20%\s*$/, '').trim() : '';
    var old = M.body.querySelector('.mh-confirm'); if (old) { old.remove(); }
    var ov = document.createElement('div');
    ov.className = 'mh-confirm'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div class="mh-confirm__box">' +
      '<p class="mh-confirm__title">구매하시겠습니까?</p>' +
      '<p class="mh-confirm__item">' + esc(it.name || itemId) + (priceTxt ? ' · ' + esc(priceTxt) : '') + '</p>' +
      '<div class="mh-confirm__btns">' +
      '<button type="button" class="mh-btn mh-btn--ghost" data-no>취소</button>' +
      '<button type="button" class="mh-btn" data-yes>구매하기</button></div></div>';
    function close() { ov.remove(); }
    ov.addEventListener('click', function (e) { if (e.target === ov) { close(); } });
    ov.querySelector('[data-no]').addEventListener('click', close);
    ov.querySelector('[data-yes]').addEventListener('click', function () { this.disabled = true; close(); onYes(); });
    document.body.appendChild(ov);
  }

  function onBuy(itemId, cat) {
    confirmBuy(itemId, function () { doBuy(itemId, cat); });
  }

  function doBuy(itemId, cat) {
    var call = cat === 'set' ? M.api.purchaseSet(itemId) : M.api.purchase(itemId);
    call.then(function (r) {
      var msg = '샀어요! 🎉 (' + fmtP(r && r.price || 0) + ')';
      if (r && r.skipped) { msg += ' — 이미 가진 구성품 ' + r.skipped + '개는 건너뛰었어요'; }
      if (r && r.auto_placed > 0) { msg += ' — 방도 세트에 맞게 꾸며졌어요'; }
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

  /* ---------- 복권 (랜딩: 오즈 시안 기준 재배치, 서버 변경 없음) ---------- */

  /* 한 회차 200장의 고정 구성(규칙). 서버 판정과 같은 값이에요. */
  var LOTTERY_POOL = [
    { tier: 1, label: '1등', name: '겨울 온천 홈 세트 (두 세트 중 직접 선택)', cnt: 1, pct: '0.5%', cls: 'mhl-tier--1' },
    { tier: 2, label: '2등', name: '겨울 온천 빈 방 (두 방 중 직접 선택)', cnt: 3, pct: '1.5%', cls: 'mhl-tier--2' },
    { tier: 3, label: '3등', name: '겨울 온천 아바타 (여섯 중 직접 선택)', cnt: 6, pct: '3%', cls: 'mhl-tier--3' },
    { tier: 4, label: '4등', name: '500P 반환', cnt: 40, pct: '20%', cls: 'mhl-tier--4' },
    { tier: 5, label: '5등', name: '100P 위로상', cnt: 60, pct: '30%', cls: 'mhl-tier--5' },
    { tier: 0, label: '미당첨', name: '다음 기회에', cnt: 90, pct: '45%', cls: 'mhl-tier--miss' }
  ];

  var LOTTERY_RULES = [
    '복권은 1장 1,000P예요. 한 번에 1장씩만 뽑을 수 있고, 뽑는 순간 바로 결과를 확인하는 즉석 복권이에요.',
    '한 회차에 200장이 준비돼요. 회차마다 한 주에 5장까지 살 수 있고, 열린 회차가 두 개면 회차별로 각각 5장씩 살 수 있어요.',
    '1등·2등·3등이 모두 나오면 그 회차는 판매가 종료되고 새 회차가 바로 열려요. 1·2·3등이 안 나와도 매달 1일에 새 회차가 열려요.',
    '4등(500P)·5등(100P)은 당첨 즉시 포인트로 돌려받아요. 1~3등 아이템도 당첨 즉시 받아요. 1등은 홈 세트 두 가지, 2등은 빈 방 두 가지, 3등은 아바타 여섯 가지 중 당첨 화면에서 하나를 직접 골라요.',
    '복권은 할인 대상이 아니에요 (1장 1,000P 고정).',
    '새 회차가 열려도 마감 전까지는 지난 회차를 골라 살 수 있어요.',
    '1~3등 당첨자는 회차별로 이 페이지에서 누구나 볼 수 있어요.',
    '중복된 상품에 당첨되면 상점가 전액 환급해 드려요.'
  ];

  var LOTTERY_FAQ = [
    ['복권은 어떻게 뽑나요?', '위 「복권 뽑기」에서 회차를 고르고 [1장 뽑기]를 누르면 바로 추첨돼요. 1장에 1,000P예요.'],
    ['한 주에 몇 장까지 살 수 있나요?', '회차마다 한 주에 5장까지예요. 열린 회차가 두 개면 회차별로 각각 5장씩 살 수 있어요.'],
    ['새 회차는 언제 열리나요?', '1·2·3등이 모두 나오면 그 회차가 마감되고 바로 새 회차가 열려요. 1·2·3등이 안 나와도 매달 1일에 새 회차가 열려요.'],
    ['당첨 경품은 언제 받나요?', '4등·5등 포인트와 1~3등 아이템 모두 당첨 즉시 받아요. 1·2·3등은 당첨 화면에서 원하는 것으로 하나 골라 받아요.'],
    ['당첨자는 어디서 확인하나요?', '이 페이지 아래 「회차별 당첨자」에서 1~3등 당첨자를 누구나 볼 수 있어요.']
  ];

  function lotterySelectedRound() {
    var rounds = M.lotteryRounds || [];
    for (var i = 0; i < rounds.length; i++) { if (rounds[i].round === M.lotteryRoundSel) { return rounds[i]; } }
    return null;
  }

  /* 복권 메뉴 분리: ♨️ 겨울 온천 복권(상시 판매) / 🎁 이벤트 복권(운영진이 지급, 당첨 5,000~30,000P) */
  function renderLottery() {
    var wrap = $('#mh-lottery');
    if (!wrap) { return; }
    if (M.lotteryKind === 'event') { renderEventLottery(wrap); } else { renderXmasLottery(); }
    wrap.insertAdjacentHTML('afterbegin', '<div class="mhl-kind" role="tablist">' +
      '<button type="button" class="mhl-kind__btn' + (M.lotteryKind === 'event' ? '' : ' is-on') + '" data-lkind="xmas" role="tab">♨️ 겨울 온천 복권</button>' +
      '<button type="button" class="mhl-kind__btn' + (M.lotteryKind === 'event' ? ' is-on' : '') + '" data-lkind="event" role="tab">🎁 이벤트 복권</button></div>');
    $$('[data-lkind]', wrap).forEach(function (b) {
      b.addEventListener('click', function () { M.lotteryKind = b.getAttribute('data-lkind'); renderLottery(); });
    });
  }
  function fmtEvDate(s) { return String(s || '').slice(0, 10); }
  /* 만료 표시: KST 'M.D HH:MM' */
  function fmtEvUntil(iso) {
    var t = Date.parse(iso); if (isNaN(t)) { return ''; }
    var d = new Date(t + 9 * 3600000);
    var z = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getUTCMonth() + 1) + '.' + d.getUTCDate() + ' ' + z(d.getUTCHours()) + ':' + z(d.getUTCMinutes());
  }
  function evExpired(r) { return !r.drawn_at && (r.expired === true || (r.expires_at && Date.parse(r.expires_at) <= Date.now())); }
  function renderEventLottery(wrap) {
    wrap.innerHTML = '<section class="mhl-card"><div class="mhl-card__head"><h4 class="mhl-card__title">🎁 이벤트 복권</h4><span class="mhl-card__badge">운영진 지급</span></div>' +
      '<p class="mhl-muted">운영진이 이벤트로 나눠 주는 복권이에요. 사는 복권이 아니고, 받은 복권은 정해진 기간 안에 열어야 하고, 한 번 열면 복권 종류에 맞는 경품(큰 복권 5,000~30,000P, 작은 복권 500~3,000P, 아이템 복권은 정해진 아이템 중 하나)이 바로 지급돼요. 겨울 온천 복권과는 별개예요.</p>' +
      '<div id="mh-ev-list"><p class="mhl-muted">불러오는 중…</p></div></section>';
    function paint(rows) {
      var box = $('#mh-ev-list'); if (!box) { return; }
      if (!rows.length) { box.innerHTML = '<p class="mhl-muted">받은 이벤트 복권이 아직 없어요.</p>'; return; }
      box.innerHTML = rows.map(function (r) {
        return '<div class="mhl-ev" data-evrow="' + esc(r.lottery_id) + '"><div class="mhl-ev__t"><b>' + (r.kind === 'small' ? '🍀 작은 · ' : r.kind === 'item' ? '🎂 ' : '🎁 큰 · ') + esc(r.title) + '</b><small>' + esc(fmtEvDate(r.created_at)) + '</small>' +
          (r.drawn_at || !r.expires_at ? '' : '<small class="mhl-ev__until' + (evExpired(r) ? ' is-expired' : '') + '">' + (evExpired(r) ? '기간이 지났어요 (~' + esc(fmtEvUntil(r.expires_at)) + ')' : '~' + esc(fmtEvUntil(r.expires_at)) + '까지') + '</small>') + '</div>' +
          (r.drawn_at ? '<span class="mhl-ev__won">🎉 ' + esc(r.prize_item ? ((M.catalog[r.prize_item] || {}).name || '경품') : fmtP(r.prize)) + ' 받았어요</span>'
                      : evExpired(r) ? '<span class="mhl-ev__exp">만료됨</span>'
                      : '<button type="button" class="mhl-buy" data-evdraw="' + esc(r.lottery_id) + '">🎟️ 복권 열기</button>') + '</div>';
      }).join('');
      $$('[data-evdraw]', box).forEach(function (b) {
        b.addEventListener('click', function () {
          b.disabled = true;
          M.api.eventLotteryDraw(b.getAttribute('data-evdraw')).then(function (r) {
            if (r && r.item_id) {
              M.toast('🎉 ' + ((M.catalog[r.item_id] || {}).name || '경품') + ' 당첨! 내 가방에 들어갔어요');
              /* v749: 아이템 경품은 가방·방 목록에도 바로 보이도록 방 정보를 다시 읽습니다 */
              loadRoom().then(function () { renderRoom(); }).catch(function () { /* 다시 읽기 실패는 무시 */ });
            } else {
              M.toast('🎉 ' + fmtP(r && r.prize) + ' 당첨! 포인트가 들어왔어요');
              if (typeof window.YM_POINTS_PAINT === 'function') { window.YM_POINTS_PAINT(); }
            }
            return M.api.eventLotteryMy();
          }).then(function (rows2) { paint(rows2 || []); }).catch(function (e) { b.disabled = false; showErr(e); });
        });
      });
    }
    M.api.eventLotteryMy().then(function (rows) { paint(rows || []); })
      .catch(function () { var box = $('#mh-ev-list'); if (box) { box.innerHTML = '<p class="mhl-muted">이벤트 복권을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>'; } });
  }
  function renderXmasLottery() {
    var wrap = $('#mh-lottery');
    if (!wrap) { return; }
    wrap.innerHTML =
      /* v735: 탭 이름과 겹치는 eyebrow를 빼고, 히어로 통계는 중복을 덜어 한 줄로 정리 */
      '<section class="mhl-hero">' +
        '<h3 class="mhl-hero__title">♨️ 겨울 온천 복권</h3>' +
        '<p class="mhl-hero__desc">눈 내리는 창밖, 김 오르는 온천. 올겨울 마이홈은 따뜻하게 쉬어 가요.<br>뽑는 순간 바로 긁어서 당첨을 확인해요.</p>' +
        '<div class="mhl-hero__stats">' +
          '<div class="mhl-stat"><span class="mhl-stat__label">티켓 1장</span><b class="mhl-stat__value">1,000P</b><span class="mhl-stat__sub">1장씩 · 회차별 주 5장</span></div>' +
          '<div class="mhl-stat"><span class="mhl-stat__label">한 회차 구성</span><b class="mhl-stat__value">당첨 110장</b><span class="mhl-stat__sub">미당첨 90장</span></div>' +
        '</div>' +
      '</section>' +
      '<section class="mhl-card">' +
        '<div class="mhl-card__head"><h4 class="mhl-card__title">회차 선택</h4><span class="mhl-card__badge">회차별 판매</span></div>' +
        '<div id="mh-lottery-rounds" class="mhl-rounds"><p class="mhl-muted">불러오는 중…</p></div>' +
        '<div id="mh-lottery-roundinfo"></div>' +
      '</section>' +
      '<section class="mhl-card mhl-draw">' +
        '<div class="mhl-card__head"><h4 class="mhl-card__title">복권 뽑기</h4><span class="mhl-card__badge">즉석 추첨</span></div>' +
        '<div class="mhl-draw__row"><span>내 보유 포인트</span><b id="mh-lottery-bal2">–</b></div>' +
        '<div class="mhl-draw__row"><span>이번 주 구매 (이 회차)</span><span id="mh-lottery-weekdots" class="mhl-dots"></span></div>' +
        '<button type="button" class="mhl-buy" id="mh-lottery-buy">🎟️ <span id="mh-lottery-buy-label">1장 뽑기 · 1,000P</span></button>' +
        '<p class="mhl-draw__cap">한 번에 한 장씩만 뽑을 수 있어요 · 회차마다 한 주에 5장까지</p>' +
        '<div id="mh-lottery-result"></div>' +
      '</section>' +
      '<section class="mhl-card">' +
        '<div class="mhl-card__head"><h4 class="mhl-card__title">경품 한눈에 보기</h4></div>' +
        '<div class="mhl-prizes">' + LOTTERY_POOL.map(function (pp) {
          return '<div class="mhl-prize ' + pp.cls + '"><div class="mhl-prize__main"><b>' + esc(pp.label) + '</b><span>' + esc(pp.name) + '</span></div><span class="mhl-prize__cnt">전체 ' + pp.cnt + '장</span></div>';
        }).join('') + '</div>' +
      '</section>' +
      '<section class="mhl-card">' +
        '<div class="mhl-card__head"><h4 class="mhl-card__title">회차 풀 구성</h4><span class="mhl-card__badge">200장 고정</span></div>' +
        '<div class="mhl-poolbar">' + LOTTERY_POOL.map(function (pp) {
          return '<span class="mhl-poolbar__seg ' + pp.cls + '" style="flex-grow:' + pp.cnt + '"></span>';
        }).join('') + '</div>' +
        '<table class="mhl-table"><thead><tr><th>등수</th><th>경품</th><th>비율</th><th>전체</th></tr></thead><tbody>' +
        LOTTERY_POOL.map(function (pp) {
          return '<tr><td><span class="mhl-dot ' + pp.cls + '"></span>' + esc(pp.label) + '</td><td>' + esc(pp.name) + '</td><td>' + pp.pct + '</td><td>' + pp.cnt + '장</td></tr>';
        }).join('') +
        '</tbody></table>' +
        '<p class="mhl-muted mhl-table__note">구성 비율은 200장 기준이에요. 살 때마다 남은 장수 안에서 추첨하므로 실제 당첨 확률은 남은 당첨권 수에 따라 달라져요.</p>' +
      '</section>' +
      '<section class="mhl-card">' +
        '<div class="mhl-card__head"><h4 class="mhl-card__title">회차별 당첨자</h4><span class="mhl-card__badge">1~3등 공개</span></div>' +
        '<div id="mh-lottery-winners"><p class="mhl-muted">회차를 불러오면 함께 보여드릴게요.</p></div>' +
      '</section>' +
      /* v735: 긴 안내문은 접어 두고 필요할 때 펼칩니다 */
      '<section class="mhl-card">' +
        '<details class="mhl-fold"><summary class="mhl-fold__sum"><span class="mhl-card__title">꼭 알아둘 안내</span><span class="mhl-fold__more">펼쳐 보기</span></summary>' +
        '<ol class="mhl-rules">' + LOTTERY_RULES.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol>' +
        '</details>' +
      '</section>' +
      '<section class="mhl-card">' +
        '<div class="mhl-card__head"><h4 class="mhl-card__title">궁금한 점</h4></div>' +
        '<div class="mhl-faq">' + LOTTERY_FAQ.map(function (f) {
          return '<details class="mhl-faq__item"><summary>' + esc(f[0]) + '</summary><p>' + esc(f[1]) + '</p></details>';
        }).join('') + '</div>' +
      '</section>' +
      '<p class="mhl-footer">겨울 온천 복권 · 연못 — 도깨비의 세계</p>';
    $('#mh-lottery-buy').addEventListener('click', onLotteryBuy);
    if (M.draws) { showDraw(M.draws); }
    paintLotteryBalance();
    M.api.lotteryRounds().then(function (rounds) {
      M.lotteryRounds = rounds || [];
      if (M.lotteryRoundSel == null && M.lotteryRounds.length) {
        var open = M.lotteryRounds.filter(function (r) { return !r.closed; });
        M.lotteryRoundSel = open.length ? open[0].round : M.lotteryRounds[0].round;
      }
      renderLotteryRounds();
      renderLotteryWinners();
    }).catch(function () {
      var box = $('#mh-lottery-rounds');
      /* 회차 로드 실패 안내 (오둥이 요청 1줄) */
      if (box) { box.innerHTML = '<p class="mhl-error">회차를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.</p>'; }
    });
  }

  function paintLotteryBalance() {
    if (typeof M.api.myPoints !== 'function') { return; }
    M.api.myPoints(1).then(function (r) {
      M.lotteryBal = r && typeof r.balance === 'number' ? r.balance : null;
      paintLotteryDraw();
      var bal = r && typeof r.balance === 'number' ? fmtP(r.balance) : '–';
      var b1 = $('#mh-lottery-bal'); if (b1) { b1.textContent = bal; }
      var b2 = $('#mh-lottery-bal2'); if (b2) { b2.textContent = bal; }
    }).catch(function () {});
  }

  function renderLotteryRounds() {
    var box = $('#mh-lottery-rounds');
    if (!box) { return; }
    var rounds = M.lotteryRounds || [];
    if (!rounds.length) {
      box.innerHTML = '<p class="mhl-muted">아직 열린 회차가 없어요. 첫 구매가 1회차를 열어요.</p>';
      M.lotteryRoundSel = null;
      renderLotteryRoundInfo();
      return;
    }
    box.innerHTML = rounds.map(function (r) {
      return '<button type="button" class="mhl-round' + (r.round === M.lotteryRoundSel ? ' is-selected' : '') + '"' +
        (r.closed ? ' disabled' : '') + ' data-round="' + r.round + '">' +
        '<b>' + esc(String(r.round)) + '회차</b>' +
        '<span>' + (r.closed ? '마감' : esc(String(r.remaining)) + '장 남음') + '</span></button>';
    }).join('');
    $$('.mhl-round', box).forEach(function (b) {
      b.addEventListener('click', function () {
        M.lotteryRoundSel = Number(b.getAttribute('data-round'));
        renderLotteryRounds();
      });
    });
    renderLotteryRoundInfo();
  }

  function renderLotteryRoundInfo() {
    var info = $('#mh-lottery-roundinfo');
    var r = lotterySelectedRound();
    if (info) {
      if (!r) { info.innerHTML = ''; }
      else {
        var sold = 200 - (r.remaining || 0);
        var pct = Math.max(0, Math.min(100, Math.round(sold / 200 * 100)));
        info.innerHTML =
          '<div class="mhl-progress"><span class="mhl-progress__bar" style="width:' + pct + '%"></span></div>' +
          '<p class="mhl-progress__text">남은 복권 <b>' + esc(String(r.remaining)) + '/200장</b> · ' + esc(String(sold)) + '장 판매됨</p>' +
          (r.t1 === 0 ? '<p class="mhl-chip-row"><span class="mhl-badge mhl-badge--closed">1등 마감</span></p>' : '') +
          '<p class="mhl-chip">' + (r.t1 != null && r.t2 != null && r.t3 != null
            ? (r.t1 === 0
              ? '남은 2등 ' + esc(String(r.t2)) + '장 · 3등 ' + esc(String(r.t3)) + '장'
              : '남은 1등 ' + esc(String(r.t1)) + '장 · 2등 ' + esc(String(r.t2)) + '장 · 3등 ' + esc(String(r.t3)) + '장')
            : '남은 1~3등 ' + esc(String(r.hi_remaining != null ? r.hi_remaining : '–')) + '장') + '</p>';
      }
    }
    paintLotteryDraw();
  }

  function paintLotteryDraw() {
    var r = lotterySelectedRound();
    var dots = $('#mh-lottery-weekdots');
    var buy = $('#mh-lottery-buy');
    var label = $('#mh-lottery-buy-label');
    if (dots) {
      var used = r ? (r.my_week_count || 0) : 0;
      var html = '';
      for (var i = 0; i < 5; i++) { html += '<i class="mhl-dots__dot' + (i < used ? ' is-used' : '') + '"></i>'; }
      dots.innerHTML = html + '<b class="mhl-dots__count">' + used + '/5장</b>';
    }
    if (buy) {
      var sel = !!(r && !r.closed);
      var full = !!(r && (r.my_week_count || 0) >= 5);
      /* 보유 포인트를 알고 1,000P 미만일 때만 화면에서 막음 (서버 규칙은 그대로) */
      var poor = !!(sel && !full && typeof M.lotteryBal === 'number' && M.lotteryBal < 1000);
      buy.disabled = !sel || full || poor;
      if (label) {
        label.textContent = !r ? '1장 뽑기 · 1,000P'
          : full ? '이번 주 5장을 모두 샀어요'
          : poor ? '포인트 부족 · 1,000P 필요'
          : (String(r.round) + '회차 1장 뽑기 · 1,000P');
      }
    }
  }

  function renderLotteryWinners() {
    var box = $('#mh-lottery-winners');
    if (!box) { return; }
    var rounds = M.lotteryRounds || [];
    if (!rounds.length) { box.innerHTML = '<p class="mhl-muted">아직 회차가 없어요.</p>'; return; }
    box.innerHTML = rounds.map(function (r) {
      return '<div class="mhl-winround" data-winround="' + r.round + '">' +
        '<div class="mhl-winround__head"><b>' + esc(String(r.round)) + '회차 당첨자</b>' +
        '<span class="mhl-badge ' + (r.closed ? 'mhl-badge--closed' : 'mhl-badge--open') + '">' + (r.closed ? '마감' : '판매 중') + '</span></div>' +
        '<div class="mhl-winround__body"><p class="mhl-muted">불러오는 중…</p></div></div>';
    }).join('');
    rounds.forEach(function (r) {
      var body = box.querySelector('[data-winround="' + r.round + '"] .mhl-winround__body');
      M.api.lotteryRoundWinners(r.round).then(function (rows) {
        if (!body) { return; }
        if (!rows || !rows.length) { body.innerHTML = '<p class="mhl-muted">아직 당첨자가 없어요.</p>'; return; }
        body.innerHTML = '<ul class="mhl-winlist">' + rows.map(function (w) {
          var what = w.points ? fmtP(w.points) : (M.catalog[w.item_id] ? M.catalog[w.item_id].name : (w.item_id || '코스튬 선택'));
          return '<li><b>' + esc(w.name) + '</b><span>' + esc(TIER_LABEL[w.tier] || (w.tier + '등')) + '</span><span>' + esc(what || '') + '</span></li>';
        }).join('') + '</ul>';
      }).catch(function () {
        if (body) { body.innerHTML = '<p class="mhl-muted">당첨자를 불러오지 못했어요.</p>'; }
      });
    });
  }

  function onLotteryBuy() {
    var btn = $('#mh-lottery-buy');
    if (btn) { btn.disabled = true; }
    M.api.lotteryBuy(M.lotteryRoundSel).then(function (r) {
      M.draws = r;
      showDraw(r);
      paintLotteryBalance();
      return M.api.lotteryRounds().then(function (rounds) {
        M.lotteryRounds = rounds || [];
        renderLotteryRounds();
        renderLotteryWinners();
      });
    }).catch(function (e) {
      showErr(e);
    }).then(function () {
      paintLotteryDraw();
    });
  }

  function showDraw(r) {
    var box = $('#mh-lottery-result');
    if (!box || !r) { return; }
    var html = '';
    if (r.tier == null) {
      html = '<p class="mh-draw mh-draw--lose">꽝! 아쉬워요 😢 다음 기회에…</p>';
    } else if (r.pending) {
      html = '<p class="mh-draw">🎉 ' + esc(TIER_LABEL[r.tier] || (r.tier + '등')) + ' 당첨! 받을 경품을 골라 주세요:</p>' +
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
    if (r.remaining != null) { html += '<p class="mh-draw__remaining">남은 복권: ' + esc(String(r.remaining)) + '장' + (r.round ? ' (' + esc(String(r.round)) + '회차)' : '') + '</p>'; }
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
    var vid = roomOwnerId();
    return M.api.viewRoom(vid).then(function (d) {
      if (visiting() && !d) { M.room = { locked: true }; return; }
      /* myhome-06 이후: 보유 전체는 owned_items(본인일 때만 서버가 채움), 방 표시는 items(배치+장착).
         owned_items가 없으면(06 미적용 서버·방문자 화면) 옛 동작으로 items를 쓰되,
         서랍은 isOwner일 때만 열어 방문자에게 보관함이 보이지 않게 합니다. */
      var owned = d && d.owned_items;
      M.room = { data: d, isOwner: !!owned && !visiting(), ownedAll: owned || (d && d.items ? d.items : []), visits: (d && d.visits != null) ? d.visits : 0 };
    }).catch(function (e) {
      M.room = { error: (e && e.message) || '내 방을 불러오지 못했어요.' };
    });
  }
  function loadComments() {
    return M.api.listComments(roomOwnerId()).then(function (rows) {
      M.comments = rows || [];
    }).catch(function () { M.comments = []; });
  }
  function refreshAll() {
    return loadRoom().then(function () { renderRoom(); renderShop(); });
  }

  /* ---------- 뼈대 ---------- */

  /* v962 V2.001(html.ui2 전용): 내방 맨 위 버튼을 「내 가방 · 복권 · 상점 · 마이 포인트」 4개로.
     상점 안의 「시즌 상점 / 상시 판매」는 버튼 줄 아래 상점 화면 안 서브탭으로 내립니다(renderShop).
     일반 화면(html.ui2 OFF)은 v961 그대로 — 내 가방·복권(+보유 포인트) 3버튼과 상점 묶음 탭입니다. */
  function isUi2() { return document.documentElement.classList.contains('ui2'); }
  /* v103: 상단 버튼(마이홈/포인트 샵)별 탭 3칸. 보유 포인트는 운영진 한정(M.showPoints, 서버도 판정) */
  function tabDefs() {
    if (visiting()) { return [{ k: 'room', l: '🏠 방문 중' }]; }   // 방문 중에는 복권·보유 포인트·상점 탭 숨김
    if (isUi2()) {
      var t4 = [
        { k: 'room', l: '🧺 내 가방' },
        { k: 'lottery', l: '🎟️ 복권' },
        { k: 'shop', l: '🛍️ 상점' }
      ];
      if (M.showPoints) { t4.push({ k: 'points', l: '💰 마이 포인트' }); }
      return t4;
    }
    var t = M.group === 'shop' ? [
      { k: 'shop-limited', l: '🎄 시즌 상점' },
      { k: 'shop-regular', l: '🛍️ 상시 판매' }
    ] : [
      { k: 'room', l: '🧺 내 가방' },
      { k: 'lottery', l: '🎟️ 복권' }
    ];
    if (M.showPoints) { t.push({ k: 'points', l: '💰 보유 포인트' }); }
    return t;
  }
  function curTab() {
    if (isUi2()) {
      if (M.sub === 'shop') { return 'shop'; }
      return M.sub === 'lottery' || M.sub === 'points' ? M.sub : 'room';
    }
    if (M.group === 'shop') {
      if (M.sub === 'points') { return 'points'; }
      return M.shopTab === 'regular' ? 'shop-regular' : 'shop-limited';
    }
    return M.sub === 'lottery' || M.sub === 'points' ? M.sub : 'room';
  }

  /* v949 V2.001 — 내방 맨 위 프로필 카드(이름·직책 배지·포인트·「내 정보·설정」 단추). html.ui2 가 붙은 계정에만 보입니다 */
  function v2ProfileCard() {
    if (!document.documentElement.classList.contains('ui2')) { return ''; }
    if (visiting()) { return ''; }
    var me = M.me || {};
    var nm = me.nickname || M.myNick || '문파원';
    var av = (typeof me.avatar === 'string' && me.avatar.indexOf('data:image') === 0)
      ? '<img src="' + esc(me.avatar) + '" alt="">'
      : '<span class="v2-me__av-text" aria-hidden="true">' + esc(String(nm).slice(0, 1)) + '</span>';
    var rl = me.roleLabel || '';
    var badge = (rl && rl !== '문파원' && rl !== '체험') ? '<span class="v2-chip v2-chip--tag">' + esc(rl) + '</span>' : '';
    return '<section class="v2-card v2-me" aria-label="내 프로필">' +
      '<span class="v2-me__av">' + av + '</span>' +
      '<span class="v2-me__info"><b class="v2-me__nick">' + esc(nm) + '</b>' +
      (badge ? '<span class="v2-me__badges">' + badge + '</span>' : '') + '</span>' +
      (M.showPoints ? '<span class="v2-me__pt"><span>포인트</span><b data-points>–</b></span>' : '') +
      '<button type="button" class="v2-btn v2-me__set" id="mh-v2-settings">내 정보 · 설정</button>' +
      '</section>';
  }

  function renderShell() {
    M.body.innerHTML =
      '<div class="mh-page">' +
      v2ProfileCard() +
      '<nav class="mh-tabs' + (isUi2() ? ' mh-tabs--ui2' : '') + '" role="tablist" aria-label="마이홈 메뉴">' +
      tabDefs().map(function (t) { return '<button type="button" class="mh-tab" data-mh="' + t.k + '" role="tab">' + t.l + '</button>'; }).join('') +
      '</nav>' +
      '<div id="mh-room" class="mh-panel"></div>' +
      '<div id="mh-shop" class="mh-panel" hidden></div>' +
      '<div id="mh-lottery" class="mh-panel" hidden></div>' +
      '<div id="mh-points" class="mh-panel" hidden></div>' +
      '<div id="mh-visitlist" class="mh-panel" hidden></div>' +
      (visiting() ? '' : '<p class="mh-note" id="mh-note">🧺 내 가방에서 가구 배치 · 크기 · 방 배경을 바꿀 수 있어요.</p>') +
      '</div>';
    $$('.mh-tab', M.body).forEach(function (b) {
      b.addEventListener('click', function () { pickTab(b.getAttribute('data-mh')); });
    });
    /* v949 V2.001 프로필 카드 「내 정보·설정」 → 내 정보(me) 화면. me 탭은 V2.001 에서 하단 탭에서 숨겨져 있습니다 */
    var v2Set = $('#mh-v2-settings', M.body);
    if (v2Set) {
      v2Set.addEventListener('click', function () {
        var tab = document.querySelector('.tab[data-tab="me"]');
        if (tab) { tab.click(); }
      });
    }
  }

  function pickTab(k) {
    M.fromList = false;
    if (isUi2()) {
      /* v962: 4버튼 줄 — 「상점」은 상점 화면을 바로 열고 시즌/상시는 그 안 서브탭으로 고릅니다 */
      if (k === 'shop') { M.group = 'shop'; M.sub = 'shop'; M.shopPage = 0; switchSub('shop'); return; }
      M.group = 'home';
      if (k === 'room') {
        M.sub = 'room'; M.drawerOpen = true; switchSub('room');
        if (M.tutorial && !M.tutorial.saving) { M.toast('튜토리얼을 마치면 열려요'); }
        return;
      }
      M.sub = k;
      switchSub(M.sub);
      return;
    }
    if (k === 'shop-limited') { M.sub = 'shop'; M.shopTab = 'limited'; M.shopPage = 0; M.shopCat = 'all'; }
    else if (k === 'shop-regular') { M.sub = 'shop'; M.shopTab = 'regular'; M.shopPage = 0; M.shopCat = 'all'; }
    else if (k === 'room') { M.sub = 'room'; M.drawerOpen = true; }
    else { M.sub = k; }
    switchSub(M.sub);
    if (k === 'room' && M.tutorial && !M.tutorial.saving) { M.toast('튜토리얼을 마치면 열려요'); }   // v225: 튜토리얼 중에는 보관함이 닫혀 있어서 안내만 (혜민 12/6 승인)
  }

  /* 포인트 지급 기준 안내 — 설명만 보여 주는 바텀 시트(지급 규칙은 바꾸지 않음). 내용: 뮤즈 최종 문구(-P7j9M45l…) + 푸터(-P7jAzBJ7…) */
  var CRITERIA = [
    ['가입 축하', '10,000P', '가입 즉시 1회'],
    ['출석 체크', '500P / 일', '매일 1회 · 7일 연속 출석하면 보너스 +1,000P (7일을 채울 때마다 반복) · 하루라도 빠지면 연속 기록이 0일부터 다시 시작돼요'],
    ['공략글', '1,000P / 개', '주 최대 10개(주 최대 10,000P, 월요일부터 한 주) · 승인 없이 올릴 수 있어요\n운영진이 공략글이 아니라고 판단해 삭제하면 그 글로 받은 포인트가 차감돼요. 본인이 삭제해도 차감돼요. 삭제된 글은 주 10개에 포함되지 않아요'],
    ['문파 컨텐츠', '500P / 회', '직접 참여만 해당돼요 (분신 참여 제외)'],
    ['미니게임 달성 보상', '500~2,500P', '게임별 주 1회 · 점수 구간별 500 / 1,000 / 1,500 / 2,000 / 2,500P · 게임이 끝나고 10분 뒤 지급돼요\n누적 총액이고, 단계가 오르면 이미 받은 금액을 뺀 차액을 지급해요\n경단 3만 / 5만 / 10만 / 15만 / 30만+\n신수팡 5,000 / 7,000 / 8,000 / 10,000 / 15,000+\n신수모아 2만 / 4만 / 7만 / 10만 / 15만+\n생존기 10 / 20 / 30 / 40 / 50초+\n오리 대모험 초당점수 30 / 40 / 50 / 60 / 100+'],
    ['미니게임 랭킹 보상', '1,000~600P', '게임별 주간 1~5위 1,000 / 900 / 800 / 700 / 600P · 월요일 00:00부터 일요일 자정까지의 기록을 집계해요 · 월요일 새벽 4시에 지급돼요'],
    ['복권', '1,000P / 장', '1인 회차당 주 최대 5장 · 구매하면 바로 추첨돼요\n한 회차는 200장: 1등 1장 · 2등 3장 · 3등 6장 · 4등 40장 · 5등 60장 · 미당첨 90장\n살 때마다 남은 장수 안에서 추첨해요 (남은 당첨권 수에 따라 당첨 확률이 달라져요)\n1등 겨울 온천 홈 세트 (두 세트 중 직접 선택)\n2등 겨울 온천 빈 방 (두 방 중 직접 선택)\n3등 겨울 온천 아바타 (여섯 중 직접 선택)\n4등 500P 반환\n5등 100P 위로상\n1·2·3등이 모두 나오면 그 회차는 마감되고 새 회차가 바로 열려요\n1·2·3등이 안 나와도 매달 1일에 새 회차가 열려요\n복권은 할인 대상이 아니에요 (1장 1,000P 고정)\n새 회차가 열려도 마감 전까지는 지난 회차를 골라 살 수 있어요\n중복된 상품에 당첨되면 상점가 전액 환급해 드려요']
  ];

  function openCriteria() {
    var old = document.querySelector('.mh-sheet'); if (old) { old.remove(); }
    var ov = document.createElement('div');
    ov.className = 'mh-sheet'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', '포인트 지급 기준');
    ov.innerHTML = '<div class="mh-sheet__panel">' +
      '<div class="mh-sheet__head"><div><p class="mh-sheet__title">포인트 지급 기준</p>' +
      '<p class="mh-sheet__sub">2026년 12월 1일부터 적용</p></div>' +
      '<button type="button" class="mh-sheet__close" aria-label="닫기">✕</button></div>' +
      '<div class="mh-sheet__body"><p class="mh-sheet__sec">포인트 받는 법</p>' +
      CRITERIA.map(function (r) {
        return '<div class="mh-sheet__row"><div class="mh-sheet__rowtop"><b>' + esc(r[0]) + '</b><span>' + esc(r[1]) + '</span></div><p>' + esc(r[2]) + '</p></div>';
      }).join('') +
      '<p class="mh-sheet__foot">포인트 규칙은 2026년 12월 1일 00:00부터 적용됩니다.</p></div>' +
      '<div class="mh-sheet__actions"><button type="button" class="mh-btn mh-sheet__done">닫기</button></div></div>';
    function close() { ov.remove(); }
    ov.addEventListener('click', function (e) { if (e.target === ov) { close(); } });
    ov.querySelector('.mh-sheet__close').addEventListener('click', close);
    ov.querySelector('.mh-sheet__done').addEventListener('click', close);   // 하단 닫기 (12/1 혜민 님 요청)
    document.body.appendChild(ov);
  }

  function renderPointsPanel() {
    var box = $('#mh-points');
    if (!box) { return; }
    if (!M.showPoints) { box.innerHTML = '<p class="mh-empty">운영진만 볼 수 있어요.</p>'; return; }
    box.innerHTML = '<p class="mh-bal">보유 포인트 <b data-points>–</b></p>' +
      '<button type="button" class="mh-crit-btn" id="mh-crit-open" aria-haspopup="dialog">ⓘ 포인트 지급 기준 보기 <span aria-hidden="true">›</span></button>' +
      '<p class="mh-pts__title" data-points-title>포인트 내역</p>' +
      '<ul class="mh-pts" data-points-list><li><span>불러오는 중이에요…</span><span></span></li></ul>';
    $('#mh-crit-open').addEventListener('click', openCriteria);
    if (typeof window.YM_POINTS_PAINT === 'function') { window.YM_POINTS_PAINT(); }
  }

  function switchSub(sub) {
    if (sub === 'points' && !M.showPoints) { sub = 'room'; }
    if (visiting()) { sub = 'room'; }
    M.sub = sub;
    var cur = curTab();
    $$('.mh-tab', M.body).forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-mh') === cur);
    });
    $('#mh-room').hidden = sub !== 'room';
    $('#mh-shop').hidden = sub !== 'shop';
    $('#mh-lottery').hidden = sub !== 'lottery';
    $('#mh-points').hidden = sub !== 'points';
    $('#mh-visitlist').hidden = sub !== 'visitlist';
    /* v735: 「내 가방에서 가구 배치…」 안내는 내 가방 탭에서만 보입니다 */
    var mhNote = $('#mh-note', M.body);
    if (mhNote) { mhNote.hidden = sub !== 'room'; }
    if (sub === 'room') { renderRoom(); }
    if (sub === 'shop') { renderShop(); }
    if (sub === 'lottery') { renderLottery(); }
    if (sub === 'points') { renderPointsPanel(); }
    if (sub === 'visitlist') { renderVisitList(); }
  }

  function mount(opts) {
    M.body = opts.body;
    M.api = opts.api;
    M.toast = opts.toast || M.toast;
    M.myId = opts.myId;
    M.myNick = opts.myNick || '';
    M.me = opts.me || null;
    M.showPoints = !!opts.showPoints;
    /* M 을 만들 때는 POSE_KEY 가 아직 정해지기 전이라 저장된 포즈를 못 읽었어요(항상 서기로 시작). 여기서 다시 읽습니다 */
    M.pose = readPose();
    M.members = typeof opts.members === 'function' ? opts.members : null;
    stopPoll(); M.viewId = null; M.viewNick = ''; M.fromList = false; M.vlist = null;
    var pendingVisit = opts.visit && opts.visit.id && opts.visit.id !== M.myId ? opts.visit : null;
    renderShell();
    if (pendingVisit) {
      loadCatalog().then(function () { return enterVisit(pendingVisit.id, pendingVisit.nick); }).catch(showErr);
      return;
    }
    loadCatalog().then(function () {
      return Promise.all([loadRoom(), loadComments()]);
    }).then(function () {
      switchSub(M.sub);
    }).catch(showErr);
  }

  /* 상점 카드 미리보기 그림 — 회원용 카드와 체험용 카드가 같이 씁니다 (정적, DB 조회 없음) */
  function shopCardRows() {
    var sc = function (src, nm) { return '<figure class="mh-shopcard__it"><img src="./assets/myhome/' + src + '" alt=""><figcaption>' + nm + '</figcaption></figure>'; };
    return '<div class="mh-shopcard__row">' + sc('avatars/av_01_cute_1.png', '기본') + sc('avatars/av_56_onsen_bunny_pink.webp', '겨울 온천') + sc('avatars/av_27_lavender_hanok.png', '한복') + '</div>' +
      '<div class="mh-shopcard__row">' + sc('rooms/bg_30_onsen_attic.webp', '겨울 온천 빈 방') + sc('rooms/bg_17_lantern_market.png', '등불 야시장') + sc('rooms/bg_18_blossom_tearoom.png', '찻집') + '</div>';
  }

  /* 체험(미로그인) 마이홈의 읽기 전용 상점 카드 — 정적 정보만, 버튼은 가입 안내 토스트 (혜민 승인 A안) */
  function renderGuestShopCard(body, onToast) {
    body.innerHTML = '<div class="mh-shopcard" id="mh-shopcard" role="region">' +
      '<p class="mh-shopcard__msg">상점에서 아바타·소품·배경을 사서 방을 꾸밀 수 있어요</p>' +
      shopCardRows() +
      '<div class="mh-shopcard__btns"><button type="button" class="mh-btn" id="mh-sc-guest">상점 구경하기</button></div></div>';
    var btn = body.querySelector('#mh-sc-guest');
    if (btn) {
      btn.addEventListener('click', function () {
        if (typeof onToast === 'function') { onToast('문파원 가입 후에 만나요'); }
      });
    }
  }

  window.YM_MYHOME = { mount: mount, visitRandom: visitRandom, renderCard: renderCard, renderGuestShopCard: renderGuestShopCard, go: function (sub) {
    /* 상단 🏠 마이홈 → 내 가방 묶음, 🛍️ 포인트 샵 → 상점 묶음 */
    if (sub === 'shop') { M.group = 'shop'; M.sub = 'shop'; }
    else { M.group = 'home'; M.sub = 'room'; M.drawerOpen = true; }
  } };
})();

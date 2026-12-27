/* 연못 — 도깨비의 세계
 * 화면 로직: 체험 모드(이 기기 안에서만)와 실제 문파 모드(Supabase)를 같은 화면 코드로 그립니다.
 *
 *  · 체험 모드 : js/data.js 의 예시 데이터 + localStorage (로그인 없이 둘러보기)
 *  · 실제 모드 : js/db.js → Supabase RPC (가입 · 로그인 · 출석 · 채팅 · 앨범 · 쿠폰 · 관리자)
 *  · 개인정보 제로 원칙: 닉네임과 PIN 만 다루고, 이름 · 전화번호 · 이메일은 받지 않습니다.
 */
/* 빌드 버전 — 배포할 때 이 한 곳만 올립니다. 헤더 표시와 내정보 하단이 같은 값을 씁니다.
   sw.js 의 CACHE_NAME 도 같은 번호로 함께 올려 주세요. */
var APP_BUILD_VER = 'v984';

(function () {
  'use strict';

  var D = window.YM_DATA;
  var ART = window.YM_ART;
  var DB = window.YM_DB;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var AVATARS = [
    'linear-gradient(145deg,#a9e3d1,#4f9f8c)',
    'linear-gradient(145deg,#ffd7e2,#d98aa5)',
    'linear-gradient(145deg,#f0d9a5,#b9974f)',
    'linear-gradient(145deg,#b8d6e8,#5b8fa8)',
    'linear-gradient(145deg,#cfe6c0,#7aa86f)',
    'linear-gradient(145deg,#e6d0ea,#9a7bb0)'
  ];
  var ROLE_LABEL = { admin: '문주', officer: '운영진', member: '문파원', ai_admin: 'AI관리자', guest: '체험' };
  var ROLE_CLASS = { admin: 'role--master', officer: 'role--elder', member: '', ai_admin: '', guest: 'role--elite' };
  var CATEGORY = {
    '전체': null,
    '풍경': ['moon', 'firefly', 'reed'],
    '사냥': ['koi', 'wave'],
    '보스': ['boss'],
    '일상': ['group', 'lantern']
  };

  var store = {
    get: function (key, fallback) {
      try {
        var raw = window.localStorage.getItem('ym.' + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { window.localStorage.setItem('ym.' + key, JSON.stringify(value)); } catch (e) { /* private mode */ }
    },
    remove: function (key) {
      try { window.localStorage.removeItem('ym.' + key); } catch (e) { /* noop */ }
    }
  };

  var S = {
    mode: 'trial',        // 'trial' | 'live'
    ready: false,
    me: null,
    clan: null,
    notices: [],
    events: [],
    coupons: [],
    guides: [],
    guideOpen: false,
    guideHomeOpen: false,   // v972: 미리보기(html.ui2) 홈 「공략 영상」 더보기 펼침 상태 (기본 2개 → 나머지 이어서)
    couponOpen: false,     // v692: 홈 쿠폰 섹션 — 기본 숨김, 바로가기 「쿠폰」으로 펼침
    couponModalOpen: false, // v967: 미리보기(html.ui2) 바로가기 「쿠폰」 팝업 창(품앗이 창과 같은 .pc__ 모달)
    aboutModalOpen: false, // v968: 미리보기(html.ui2) 「연못 소개 · 개인정보 안내」 팝업 창
    absences: [],
    absUpcomingOpen: false, // v966: 미리보기(html.ui2) 문파원 화면 「예정」 자리비움 카드 접기/펼치기 상태
    members: [],
    pnoMap: {},
    album: [],
    albumImages: {},
    chat: [],
    tab: 'home',
    category: '전체',
    memberFilter: 'all',
    query: '',
    likes: {},
    attendance: null,
    installEvent: null,
    installHidden: store.get('installHidden', {}) || {},
    firstSendNoted: false,
    realtime: 'off',
    busy: false,
    eventPending: false,
    adminSettings: null
  };

  /* ============================================================
     유틸
     ============================================================ */
  function esc(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hash(str) {
    var h = 0;
    for (var i = 0; i < str.length; i++) { h = (h * 31 + str.charCodeAt(i)) % 9973; }
    return h;
  }
  function avatarStyle(name) { return AVATARS[hash(String(name || '연')) % AVATARS.length]; }
  function initial(name) { return String(name || '연').trim().charAt(0) || '연'; }

  /* ---------- 쿠폰 ----------
     화면에서는 코드와 마지막 날만 받습니다. DB(admin_create_coupon)는 내용·보상을 1~60자로
     요구하므로 빈 자리는 COUPON_BLANK('-') 로 채워 보내고, 카드에서는 '-' 를 빈 값으로 봅니다. */
  var COUPON_BLANK = '-';
  function couponText(value) {
    var text = String(value === null || value === undefined ? '' : value).trim();
    return (text === '' || text === COUPON_BLANK) ? '' : text;
  }

  var AVATAR_OPEN = false;
  var AVATAR_STYLE = null;   // v738: 프로필 그림 선택 창에서 고른 스타일 ('water' | 'cute')
  /* ---------- 프로필 그림 (v738: 한지 수채화 9종 + 동화 일러스트 9종 · 내 사진) ----------
     저장 값은 'preset:lotus' … 'preset:duck'(한지 수채화) / 'preset:lotus_cute' … 'preset:duck_cute'(동화 일러스트).
     그림은 assets/img/avatars/<kind>.webp — 200×200 원형 메달리온(바깥은 투명) 입니다. */
  var AVATAR_BASE = ['lotus', 'koi', 'frog', 'firefly', 'moon', 'leaf', 'turtle', 'lantern', 'duck'];
  var AVATAR_STYLES = {
    water: { label: '한지 수채화', emoji: '🎨', suffix: '' },
    cute: { label: '동화 일러스트', emoji: '🐣', suffix: '_cute' }
  };
  var AVATAR_PRESETS = AVATAR_BASE.concat(AVATAR_BASE.map(function (k) { return k + '_cute'; }));

  function presetName(value) {
    if (typeof value !== 'string' || value.indexOf('preset:') !== 0) { return null; }
    var kind = value.slice(7);
    return AVATAR_PRESETS.indexOf(kind) === -1 ? null : kind;
  }
  function avatarKindBase(kind) { return String(kind || '').replace(/_cute$/, ''); }
  function avatarKindStyle(kind) { return /_cute$/.test(String(kind || '')) ? 'cute' : 'water'; }
  function avatarKindLabel(kind) { return ART.avatarLabel[avatarKindBase(kind)] || avatarKindBase(kind); }
  function avatarSrc(kind) { return './assets/img/avatars/' + kind + '.webp'; }
  function isImageAvatar(value) {
    return typeof value === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
  }

  /* DB(update_my_avatar)가 아직 동화 일러스트 프리셋 키를 모를 때에는
     같은 그림을 webp data URL 로 대신 저장합니다 — SQL 마이그레이션 전에도 고를 수 있게 하는 길입니다.
     supabase/migration-avatar-cute.sql 을 실행해 DB가 새 키(preset:lotus_cute…)를 받아들이게 되면
     아래 AVATAR_CUTE_PRESET_SQL_READY 를 true 로 바꿔 주세요(그 전에는 거절 400 응답이 콘솔에 남지 않도록
     처음부터 data URL 로 저장하고, true 인데도 거절되면 그때 data URL 로 넘어갑니다). */
  var AVATAR_CUTE_PRESET_SQL_READY = false;
  var CUTE_DATA_URLS = {};
  var CUTE_DATA_URL_PROMISES = {};
  function cuteKindHint(avatar) {
    if (!isImageAvatar(avatar)) { return null; }
    var hint = store.get('avatarCuteHint', null);
    if (!hint) { return null; }
    var preset = presetName('preset:' + hint);
    return preset && avatarKindStyle(preset) === 'cute' ? preset : null;
  }
  function loadCuteDataUrl(kind) {
    if (CUTE_DATA_URLS[kind]) { return Promise.resolve(CUTE_DATA_URLS[kind]); }
    if (!CUTE_DATA_URL_PROMISES[kind]) {
      CUTE_DATA_URL_PROMISES[kind] = window.fetch(avatarSrc(kind)).then(function (res) {
        if (!res.ok) { throw new Error('그림을 불러오지 못했어요.'); }
        return res.blob();
      }).then(function (blob) {
        return new Promise(function (resolve, reject) {
          var reader = new FileReader();
          reader.onload = function () { CUTE_DATA_URLS[kind] = String(reader.result || ''); resolve(CUTE_DATA_URLS[kind]); };
          reader.onerror = function () { reject(new Error('그림을 읽지 못했어요.')); };
          reader.readAsDataURL(blob);
        });
      }).catch(function (err) { delete CUTE_DATA_URL_PROMISES[kind]; throw err; });
    }
    return CUTE_DATA_URL_PROMISES[kind];
  }

  function avatarInner(name, avatar) {
    var preset = presetName(avatar);
    if (preset) { return '<img class="avatar__img" src="' + avatarSrc(preset) + '" alt="" loading="lazy" decoding="async">'; }
    if (isImageAvatar(avatar)) { return '<img class="avatar__img" src="' + esc(avatar) + '" alt="">'; }
    return esc(initial(name));
  }
  /** 아바타 한 칸 — 일러스트/사진이 없으면 닉네임 첫 글자 */
  function avatarSpan(cls, name, avatar, inner) {
    var preset = presetName(avatar);
    var painted = !!preset || isImageAvatar(avatar);
    var medal = !!preset || !!cuteKindHint(avatar);
    return '<span class="' + cls + (painted ? ' avatar--art' : '') + (medal ? ' avatar--medal' : '') + '" aria-hidden="true"' +
      (painted ? '' : ' style="background:' + avatarStyle(name) + '"') + '>' +
      avatarInner(name, avatar) + (inner || '') + '</span>';
  }
  function myAvatarValue() {
    if (isLive()) { return S.me ? (S.me.avatar || null) : null; }
    return (S.user && S.user.avatar) || null;
  }
  function memberAvatarById(id) {
    if (!id) { return null; }
    var hit = S.members.filter(function (m) { return m.id === id; })[0];
    return hit ? (hit.avatar || null) : null;
  }
  function memberAvatarByName(nickname) {
    if (!nickname) { return null; }
    var hit = S.members.filter(function (m) { return m.nickname === nickname; })[0];
    return hit ? (hit.avatar || null) : null;
  }
  function fmtNum(n) { return String(n || 0).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  function dayStart(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  }
  function dayKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }
  function addDays(days) {
    var d = new Date();
    d.setDate(d.getDate() + days);
    return d;
  }
  /** 반복 요일 정리 — 0(일)~6(토) 밖의 값은 버리고, 중복을 지워 차례대로 (DB 규칙과 같습니다) */
  function repeatDays(value) {
    var list = Object.prototype.toString.call(value) === '[object Array]' ? value : [];
    var days = [];
    list.forEach(function (raw) {
      var d = Number(raw);
      if (d >= 0 && d <= 6 && days.indexOf(d) === -1) { days.push(d); }
    });
    return days.sort(function (a, b) { return a - b; });
  }
  /** '수·토' 처럼 요일 이름을 이어 붙입니다 */
  function weekdaysLabel(days) {
    return repeatDays(days).map(function (d) { return WEEKDAYS[d]; }).join('·');
  }
  /**
   * 매주 반복의 '다음 예정 시각' — 오늘이 그 요일이면 오늘로 보고,
   * 아니면 오늘부터 가장 가까운 그 요일로 넘어갑니다. (서버의 next_weekly_at 과 같은 셈)
   */
  function nextWeeklyFrom(days, hour, minute) {
    var list = repeatDays(days);
    var now = new Date();
    var hh = hour === undefined ? 20 : hour;
    var mm = minute === undefined ? 0 : minute;
    var base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
    if (list.indexOf(now.getDay()) !== -1 || !list.length) { return base; }
    for (var i = 1; i <= 7; i++) {
      var t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hh, mm, 0, 0);
      if (list.indexOf(t.getDay()) !== -1) { return t; }
    }
    return base;
  }
  /** 카드에 보여 줄 시각 — 매주 반복은 요일·시간으로 다음 예정 시각을 다시 계산합니다 */
  function eventMoment(ev) {
    var base = new Date(ev && ev.starts_at);
    if (!ev || !ev.repeat_weekly) { return base; }
    var days = repeatDays(ev.repeat_weekdays);
    if (!days.length) { return base; }
    var hh = isNaN(base.getTime()) ? 20 : base.getHours();
    var mm = isNaN(base.getTime()) ? 0 : base.getMinutes();
    return nextWeeklyFrom(days, hh, mm);
  }
  /** 오늘 열리는 문파컨텐츠인가 — 1회성은 오늘 날짜, 매주 반복은 오늘 요일이 들어 있으면 오늘 */
  function isTodayEvent(ev) {
    if (!ev) { return false; }
    if (ev.repeat_weekly) {
      return repeatDays(ev.repeat_weekdays).indexOf(new Date().getDay()) !== -1;
    }
    var at = new Date(ev.starts_at);
    if (isNaN(at.getTime())) { return false; }
    return dayKey(at) === dayKey(new Date());
  }
  function ddayOf(date) {
    var diff = Math.round((dayStart(date) - dayStart(new Date())) / 86400000);
    if (diff <= 0) { return '오늘'; }
    if (diff === 1) { return '내일'; }
    return 'D-' + diff;
  }
  function shortDate(value) {
    var m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? (Number(m[2]) + '.' + m[3]) : String(value || '');
  }
  /** ISO 시각 → <input type="datetime-local"> 값 (기기 시간대 그대로) */
  function toLocalInput(value) {
    var d = new Date(value);
    if (isNaN(d.getTime())) { return ''; }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  /** 쿠폰의 마지막 날 → <input type="date"> 값 (체험 예시는 '12.31' 같은 짧은 표기) */
  function couponDateValue(coupon) {
    if (!coupon) { return ''; }
    var iso = String(coupon.expires_on || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) { return iso; }
    var m = String(coupon.until || '').match(/^(\d{1,2})\.(\d{1,2})$/);
    if (!m) { return ''; }
    var now = new Date();
    var date = new Date(now.getFullYear(), Number(m[1]) - 1, Number(m[2]));
    if (date.getTime() < dayStart(now)) {
      date = new Date(now.getFullYear() + 1, Number(m[1]) - 1, Number(m[2]));
    }
    return dayKey(date);
  }
  /** 자리비움 배지 — 오늘이 기간 안이면 '자리비움 중', 아직이면 '예정' */
  function absenceState(absence) {
    var today = dayKey(new Date());
    var start = String(absence.start_date || '').slice(0, 10);
    return start > today ? '예정' : '자리비움 중';
  }
  function relDayLabel(value) {
    var d = new Date(value);
    if (isNaN(d.getTime())) { return ''; }
    return (d.getMonth() + 1) + '.' + d.getDate();
  }
  function timeLabel(value) {
    var d = new Date(value);
    if (isNaN(d.getTime())) { return ''; }
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function dateLabel(value) {
    var d = new Date(value);
    if (isNaN(d.getTime())) { return ''; }
    return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate());
  }
  function joinedLabel(value) {
    // null · undefined 는 new Date(null)=1970-01-01 로 읽히므로 먼저 걸러 냅니다.
    if (!value) { return ''; }
    var text = dateLabel(value);
    return text ? text + ' 가입' : '';
  }
  function seenLabel(value) {
    if (!value) { return '오랫동안 조용했어요'; }
    var d = new Date(value);
    var mins = Math.floor((Date.now() - d.getTime()) / 60000);
    if (isNaN(mins)) { return ''; }
    if (mins < 5) { return '지금 접속 중'; }
    if (mins < 60) { return mins + '분 전'; }
    if (mins < 60 * 24) { return Math.floor(mins / 60) + '시간 전'; }
    if (mins < 60 * 48) { return '어제'; }
    return (d.getMonth() + 1) + '.' + d.getDate();
  }
  function isOnline(value) {
    if (!value) { return false; }
    var d = new Date(value);
    return Date.now() - d.getTime() < 5 * 60 * 1000;
  }
  function paragraphs(text) {
    return String(text || '').split(/\n{2,}/).map(function (p) { return p.trim(); }).filter(Boolean);
  }

  /* v968 — 미리보기(html.ui2 전용) 섹션 헤더: 「제목  N개」 왼쪽 / 추가 버튼 오른쪽.
     일반 화면(html.ui2 OFF)은 v967 그대로의 마크업을 씁니다. */
  function ui2SecHead(titleId, title, count, haddHtml) {
    return '<div class="section__head"><h3 class="section__title"' + (titleId ? ' id="' + titleId + '"' : '') + '>' + title +
      (count ? '<span class="section__count">' + count + '</span>' : '') + '</h3>' +
      '<span class="section__hadd">' + (haddHtml || '') + '</span></div>';
  }

  /* v968 — 미리보기(html.ui2) 공지 미리보기·본문 마크다운: **굵게** → <strong> (먼저 esc 해서 XSS 안전 유지) */
  function mdInlineHtml(text) {
    var s = esc(text);
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    s = s.replace(/\*\*/g, '');
    return s;
  }

  /* v968 — 「이 연못에 대해」 안내 문구 (홈 맨 아래 팝업 · 일반 화면의 섹션 · 설정 화면이 함께 씁니다) */
  function aboutBodyHtml() {
    return isLive()
      ? '<p>연못 문파원이 함께 쓰는 공간이에요. 공지 · 문파컨텐츠 · 쿠폰은 문주가, 채팅 · 도술공유 · 공략 · 자리비움은 문파원 모두가 채웁니다.</p>' +
        '<p>이름 · 전화번호 · 이메일은 받지 않아요. 닉네임과 PIN 만 쓰고, PIN 은 되돌릴 수 없는 암호로만 저장돼요. 중복 가입 확인용으로 복원 불가능한 접속 식별값만 저장하며 실제 IP는 보관하지 않아요.</p>'
      : '<p>연못을 위한 작은 커뮤니티 앱의 체험 모드예요. 공지 · 문파컨텐츠 · 쿠폰 · 공략 · 자리비움 · 도술공유 · 대화는 예시로 채워져 있습니다.</p>' +
        '<p>입력한 닉네임과 기록은 이 기기에만 저장돼요.</p>';
  }

  /* ============================================================
     토스트 / 모달
     ============================================================ */
  var toastTimer = null;
  function toast(message) {
    var el = $('#toast');
    el.textContent = message;
    el.hidden = false;
    window.requestAnimationFrame(function () { el.classList.add('is-show'); });
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.classList.remove('is-show');
      window.setTimeout(function () { el.hidden = true; }, 260);
    }, 2800);
  }

  /* v49 — 🛍️ 포인트 샵 · 🏠 마이홈은 모양만 먼저. 누르면 이 안내만 띄웁니다 */
  var SOON_NOTICE = '아직 기능 준비 중입니다. 추후 업데이트에서 열릴 예정이에요!';
  function soonNotice() { toast(SOON_NOTICE); }

  function openModal(html) {
    var modal = $('#modal');
    $('#modal-body').innerHTML = html;
    modal.hidden = false;
    document.body.classList.add('is-locked');
    var panel = $('.modal__panel', modal);
    window.setTimeout(function () { panel.focus(); }, 30);
  }
  function closeModal() {
    var modal = $('#modal');
    if (modal.hidden) { return; }
    modal.hidden = true;
    $('#modal-body').innerHTML = '';
    document.body.classList.remove('is-locked');
  }

  function modalTitle(text) {
    return '<h3 class="lightbox__title" id="modal-title" style="margin-top:0">' + esc(text) + '</h3>';
  }

  function errorMessage(err) {
    if (!err) { return '알 수 없는 문제가 생겼어요.'; }
    return err.message || '알 수 없는 문제가 생겼어요.';
  }

  function isAuthError(err) {
    if (!err) { return false; }
    var code = String(err.code || '');
    var msg = String(err.message || '');
    if (code === '28000' || code === '28P01') { return true; }
    return msg.indexOf('다시 로그인') !== -1;
  }

  /* ============================================================
     권한 · 모드 도우미
     ============================================================ */
  function isLive() { return S.mode === 'live'; }
  function isAdmin() { return isLive() && S.me && S.me.role === 'admin'; }
  /* v898 — 가호 뽑기 시뮬레이터(운영진 미리보기): 문주·운영진·AI관리자만. 체험판·일반 문파원은 항상 false.
     renderAdminPage()·pinballApi().isStaff 와 같은 문주/운영진/AI관리자 판별을 그대로 씁니다. */
  function isGachaAdmin() {
    if (!isLive() || trialLinkFromUrl()) { return false; }
    if (document.body.classList.contains('is-trial') || document.body.classList.contains('is-trial-link')) { return false; }
    var r = myRole();
    return r === 'admin' || r === 'officer' || r === 'ai_admin';
  }
  /* v919 — 내면의 길은 12/24 문파원 공개(서버 게이트 admin_only=false). 로그인한 문파원이면 누구나 보고 들어갈 수 있고,
     체험판(?trial=1 · 체험 모드)과 로그인 전에는 열리지 않습니다. 가호 뽑기(운영진 미리보기)는 그대로 isGachaAdmin() 잠금입니다. */
  function isInnerPathAllowed() {
    if (!isLive() || trialLinkFromUrl()) { return false; }
    if (document.body.classList.contains('is-trial') || document.body.classList.contains('is-trial-link')) { return false; }
    return !!(S.me && S.me.id);
  }
  /* 미니게임 목록의 「가호 뽑기 시뮬레이션」 카드는 운영진에게만, 「내면의 길 시뮬레이션」 카드는 로그인한 문파원 모두에게 보이게 합니다. */
  function syncGachaCard() {
    var card = document.getElementById('gm-card-gacha');
    if (card) { card.hidden = !isGachaAdmin(); }
    var ip = document.getElementById('gm-card-innerpath');
    if (ip) { ip.hidden = !isInnerPathAllowed(); }
  }
  window.YM_GACHA_ADMIN_CHECK = isGachaAdmin;
  window.YM_INNERPATH_ALLOWED = isInnerPathAllowed;
  function myId() { return S.me ? S.me.id : null; }
  function myNick() { return S.me ? S.me.nickname : ''; }
  function myRole() { return S.me ? S.me.role : null; }
  /* 포인트 표시 가시성: 12/1 준형 님 승인으로 전체 공개(본인 데이터만). 운영진 전용 복귀 시 이 값만 true로 */
  var POINTS_STAFF_ONLY = false;
  function canSeePoints() {
    return isLive() && (!POINTS_STAFF_ONLY || myRole() === 'admin' || myRole() === 'officer');
  }
  function fmtPoints(n) { return String(Number(n) || 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' P'; }
  var POINT_REASON = { signup: '가입 보상', attendance: '출석 보상', attendance_streak: '연속 출석 보상', guide_retro: '공략 보상', purchase: '상점 구매', purchase_set: '세트 구매', lottery_buy: '복권 구매', lottery_prize: '복권 당첨', lottery_dup_refund: '복권 중복 환급', game_weekly: '미니게임 달성 보상', resale: '되팔기 환급', event_lottery: '이벤트 추첨 당첨', game_rank: '주간 순위 보상', game_participation: '미니게임 참여 보상', pinball_prize: '핀볼 경품', pinball_dup_item: '핀볼 중복 아이템 환급', inner_path_buy: '내면의 길 재화 구매' };
  /* v488 (준형님 12/14 08:30 지시): 포인트 내역에 '무엇으로 받았는지'를 적는다.
     원장의 reason·ref 만 읽어서 문구를 만들고 새로 저장하지 않는다. 사유를 모르면 추측하지 않는다. */
  var POINT_GAME = { gyeongdan: '경단만들기', sinsupang: '신수팡', sinsumoa: '신수모아', survival: '연못 생존기', duckrun: '오리 대모험', bobble: '연못보글', mole: '연못 두더지 뿅', battle: '연못배틀보글' };
  function pointReasonText(r) {
    var reason = String((r && r.reason) || '');
    var ref = String((r && r.ref) || '');
    var parts = ref.split(':');
    if (reason === 'game_rank') {
      var g = POINT_GAME[parts[1]] || '';
      var rank = parseInt(parts[2], 10);
      if (g && rank > 0) { return g + ' ' + rank + '등 보상'; }
      return POINT_REASON.game_rank;
    }
    if (reason === 'game_weekly') {
      var gw = POINT_GAME[parts[2]] || '';
      if (gw) { return gw + ' 달성 보상'; }
      return POINT_REASON.game_weekly;
    }
    if (reason === 'game_participation') { return POINT_REASON.game_participation; }
    /* v489 (준형님 12/14 14:21 지시): 핀볼 경품·중복 환급도 무엇으로 받았는지 적는다.
       원장 ref는 경품 id라 이름을 알 수 없다 — 이름이 담겨 오면 붙이고, 아니면 기본 문구. */
    if (reason === 'pinball_prize') {
      var isId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i.test(ref);
      return (ref && !isId) ? '핀볼 경품 ' + ref : POINT_REASON.pinball_prize;
    }
    if (reason === 'pinball_dup_item') { return POINT_REASON.pinball_dup_item; }
    if (reason === 'lottery_prize') {
      var rk = parseInt(parts[1], 10);
      if (rk > 0) { return '복권 ' + rk + '등 당첨'; }
      return POINT_REASON.lottery_prize;
    }
    if (POINT_REASON[reason]) { return POINT_REASON[reason]; }
    return Number(r && r.delta) < 0 ? '기타 사용' : '기타 지급';
  }
  function pointsDateKst(at) {
    var t = Date.parse(at);
    if (isNaN(t)) { return ''; }
    var d = new Date(t + 9 * 3600 * 1000);
    return ('0' + (d.getUTCMonth() + 1)).slice(-2) + '.' + ('0' + d.getUTCDate()).slice(-2);
  }
  function pointsRowHtml(r) {
    var d = Number(r.delta) || 0;
    var kind = d < 0 ? '사용' : '적립';
    var date = pointsDateKst(r.at);
    /* v501 (준형님 12/15 10:08 지시): 관리자 지급은 그때 적어 둔 사유 문구를 내역에 그대로 보여 준다.
       서버가 원장 ref 로 point_admin_grants.note 를 붙여 보낸다(없으면 지금까지처럼 기본 문구). */
    var label = (r && r.note) ? String(r.note) : pointReasonText(r);
    return '<li><span><em class="pt-kind pt-kind--' + (d < 0 ? 'use' : 'earn') + '">' + kind + '</em> ' + (date ? date + ' · ' : '') +
      esc(label) + '</span><span>' + (d > 0 ? '+' : (d < 0 ? '-' : '')) + fmtPoints(Math.abs(d)) + '</span></li>';
  }
  /** 화면의 [data-points] 자리를 서버 값으로 채움. 실패하면 숫자를 지어내지 않고 비워 둠 */
  function paintPoints() {
    var p = S.points;
    var st = S.pointsState || 'loading';
    /* v488 (준형님 12/14 08:30 지시): 목록 위에 제목 한 줄 — 사용이 섞이면 적립·사용으로 */
    var hasUse = !!(st === 'ok' && p && p.recent && p.recent.some(function (row) { return Number(row.delta) < 0; }));
    var titleText = st === 'ok' ? (hasUse ? '포인트 적립·사용 내역' : '포인트 적립 내역') : '포인트 내역';
    $$('[data-points-title]', document).forEach(function (el) { el.textContent = titleText; });
    var txt = st === 'ok' && p ? fmtPoints(p.balance) : '–';
    $$('[data-points]', document).forEach(function (el) { el.textContent = txt; });
    var rows = (st === 'ok' && S.pointsRows) ? S.pointsRows : (p && p.recent) || [];
    $$('[data-points-list]', document).forEach(function (el) {
      if (st === 'ok' && rows.length) {
        /* v490 (준형 님 12/14 16:44): 처음 5건, '더 보기'로 이어서 더 본다 */
        el.innerHTML = rows.map(pointsRowHtml).join('') +
          (p && p.more ? '<li class="points-card__more"><button type="button" class="btn btn--ghost btn--small" data-points-more' +
            (S.pointsLoadingMore ? ' disabled' : '') + '>' + (S.pointsLoadingMore ? '불러오는 중…' : '더 보기') + '</button></li>'
            : (rows.length >= 5 ? '<li class="points-card__end"><span>내역 끝</span><span></span></li>' : ''));
      }
      else if (st === 'ok') { el.innerHTML = '<li><span>아직 내역이 없어요</span><span></span></li>'; }
      else if (st === 'error') { el.innerHTML = '<li><span>포인트를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요</span><span></span></li>'; }
      else { el.innerHTML = '<li><span>불러오는 중이에요…</span><span></span></li>'; }
    });
  }
  window.YM_POINTS_PAINT = paintPoints;
  function loadPoints() {
    if (!canSeePoints()) { return; }
    S.pointsLoadingMore = false;
    DB.myhome.myPoints(5, 0).then(function (r) {
      S.points = r; S.pointsRows = (r && r.recent) || []; S.pointsState = 'ok'; paintPoints();
    }, function () { S.points = null; S.pointsRows = []; S.pointsState = 'error'; paintPoints(); });
  }
  /** v490: '더 보기' — 지금까지 받은 다음 20건을 이어 붙인다 */
  function loadMorePoints() {
    if (!canSeePoints() || S.pointsLoadingMore) { return; }
    var off = (S.pointsRows || []).length;
    S.pointsLoadingMore = true; paintPoints();
    DB.myhome.myPoints(20, off).then(function (r) {
      S.pointsRows = (S.pointsRows || []).concat((r && r.recent) || []);
      S.points = { balance: (S.points && S.points.balance), recent: S.pointsRows, more: !!(r && r.more) };
      S.pointsLoadingMore = false; S.pointsState = 'ok'; paintPoints();
    }, function () { S.pointsLoadingMore = false; paintPoints(); });
  }
  /** 자리비움 삭제는 운영진(문주·운영진)만 */
  function canDeleteAbsence() {
    return isLive() && (myRole() === 'admin' || myRole() === 'officer');
  }
  /** 다른 문파원 대신 자리비움을 올릴 수 있는가 — 운영진(문주·부문주)만 */
  function canProxyAbsence() {
    return isLive() && (myRole() === 'admin' || myRole() === 'officer');
  }
  /** 공략 삭제는 올린 본인 또는 운영진(문주·운영진)만 */
  function canDeleteGuide(guide) {
    if (!isLive() || !guide) { return false; }
    if (myRole() === 'admin' || myRole() === 'officer') { return true; }
    return !!guide.created_by && guide.created_by === myId();
  }

  /* ---------- 글 수정 권한 ----------
     공지 · 문파컨텐츠 · 쿠폰: 문주(만들기·지우기와 같은 권한)
     공략: 올린 본인 또는 운영진(삭제와 같은 권한)
     앨범: 올린 본인 또는 운영진 — 글만 고칩니다(사진은 그대로)
     자리비움: 수정 없음 — 기간·이유를 바꾸려면 지우고 다시 등록합니다. */
  /* v939 — 공지 쓰기: 서버(require_admin)는 이미 문주·AI관리자를 받는데 화면만 문주로 막혀 있었습니다.
     그래서 AI관리자 계정으로 들어가면 「+ 공지 추가」 버튼이 보이지 않았습니다(준형 님 12/24 지시로 맞춤). */
  function canWriteNotice() { return !isLive() || myRole() === 'admin' || myRole() === 'ai_admin'; }
  function canEditNotice() { return canWriteNotice(); }
  function canEditEvent() { return !isLive() || isAdmin(); }
  function canEditCoupon() { return !isLive() || isAdmin(); }
  function canEditGuide(guide) { return !isLive() || canDeleteGuide(guide); }
  function canEditAlbum(item) {
    if (!item) { return false; }
    if (!isLive()) { return true; }
    if (myRole() === 'admin' || myRole() === 'officer') { return true; }
    return !!item.author_id && item.author_id === myId();
  }

  /** 수정 RPC 가 아직 서버에 없을 때(마이그레이션 전) — 알아듣기 쉬운 안내로 바꿉니다 */
  function editErrorHint(err) {
    var msg = errorMessage(err);
    var code = String(err && err.code);
    if (code === 'PGRST202'
        || msg.indexOf('Could not find the function') !== -1
        || msg.indexOf('이 기능이 아직') !== -1) {
      var which = S.eventPending ? 'supabase/migration-clan-contents.sql' : 'supabase/migration-edit-posts.sql';
      S.eventPending = false;
      var hint = '서버에 이 기능이 아직 준비되지 않았어요. SQL Editor 에서 ' + which + ' 을(를) 한 번 실행해 주세요.';
      toast(hint);
      return hint;
    }
    return msg;
  }

  /* ============================================================
     체험 모드 데이터
     ============================================================ */
  function trialEventDate(ev) {
    if (ev.repeat_weekly || ev.type === 'weekly') {
      var days = repeatDays(ev.repeat_weekdays || [ev.weekday]);
      return nextWeeklyFrom(days.length ? days : [6], ev.hour, ev.minute);
    }
    var d = addDays(ev.days || 0);
    d.setHours(ev.hour === undefined ? 20 : ev.hour, ev.minute || 0, 0, 0);
    return d;
  }

  function buildTrialState() {
    var attendance = attendanceState();

    S.clan = {
      name: D.guild.name,
      motto: D.guild.motto,
      capacity: D.guild.capacity,
      member_count: D.guild.members,
      new_members_7d: D.guild.newMembers,
      today_waves: D.guild.weeklyAttendance,
      week_waves: D.guild.weeklyAttendance,
      level: D.guild.level
    };

    S.me = {
      id: 'guest',
      nickname: S.user.nick,
      role: 'guest',
      level: 0,
      avatar: S.user.avatar || null,
      joined_at: S.user.since,
      wave: { today_done: attendance.done, streak: attendance.streak, total: attendance.done ? attendance.streak : Math.max(0, attendance.streak) }
    };

    S.notices = D.notices.map(function (n, i) {
      return {
        id: n.id,
        title: n.title,
        body: n.body.join('\n\n'),
        tag: n.tag,
        pinned: !!n.pinned,
        author: n.author,
        roleLabel: n.role,
        created_at: addDays(-(n.daysAgo || i)).toISOString()
      };
    });

    S.events = mapEvents(D.events.map(function (ev, i) {
      return {
        id: 'e' + i,
        title: ev.title,
        place: ev.place,
        tag: ev.tag,
        note: ev.note,
        starts_at: trialEventDate(ev).toISOString(),
        ends_at: null,
        repeat_weekly: !!ev.repeat_weekly,
        repeat_weekdays: ev.repeat_weekly ? repeatDays(ev.repeat_weekdays) : []
      };
    }));

    S.coupons = D.coupons.map(function (c, i) {
      return { id: 'cp' + i, code: c.code, title: c.title, reward: c.reward, until: c.until, tone: c.tone };
    });

    S.guides = (D.guides || []).map(function (g) {
      return {
        id: g.id,
        title: g.title,
        video_id: g.videoId || null,
        youtube_url: g.videoId ? 'https://www.youtube.com/watch?v=' + g.videoId : null,
        created_by: null,
        kind: g.kind || 'moon'
      };
    });

    S.absences = (D.absences || []).map(function (a, i) {
      return {
        id: 'ab' + i,
        member_id: null,
        nickname: a.name,
        avatar: null,
        start_date: dayKey(addDays(a.fromDays || 0)),
        end_date: dayKey(addDays(a.toDays || 0)),
        reason: a.reason
      };
    }).sort(function (a, b) {
      return a.start_date < b.start_date ? -1 : (a.start_date > b.start_date ? 1 : 0);
    });

    S.members = D.members.map(function (m, i) {
      var role = m.role === '문주' ? 'admin' : (m.role === '문파원' ? 'member' : 'officer');
      return {
        id: 'm' + i,
        nickname: m.name,
        role: role,
        roleLabel: m.role,
        roleClass: m.role === '문주' ? 'role--master' : (m.role === '부문주' ? 'role--vice' : (m.role === '장로' ? 'role--elder' : (m.role === '정예' ? 'role--elite' : ''))),
        level: m.level,
        status: 'active',
        filterKey: m.status === 'on' ? 'on' : (m.status === 'away' ? 'away' : 'off'),
        online: m.status === 'on',
        lastLabel: m.last,
        statusLabel: m.status === 'on' ? '접속 중' : (m.status === 'away' ? '자리 비움' : '오프라인'),
        // 높은 등급일수록 오래전에 들어온 것으로 예시 날짜를 만듭니다.
        joined_at: addDays(-(410 - i * 17)).toISOString(),
        me: false
      };
    });
    S.members.unshift({
      id: 'guest',
      nickname: S.user.nick,
      role: 'guest',
      roleLabel: '체험',
      roleClass: 'role--elite',
      level: 0,
      status: 'active',
      filterKey: 'on',
      online: true,
      lastLabel: '지금 접속 중',
      statusLabel: '접속 중',
      joined_at: S.user.since,
      avatar: S.user.avatar || null,
      me: true
    });

    S.album = D.album.map(function (a) {
      return {
        id: a.id,
        title: a.title,
        caption: a.caption || '',
        author_id: null,
        author: a.author,
        author_role: '',
        kind: a.kind,
        likes: a.likes,
        liked: !!S.likes[a.id],
        created_at: addDays(-(a.daysAgo || 0)).toISOString()
      };
    });

    S.chat = loadTrialChat();
    S.ready = true;
  }

  function loadTrialChat() {
    var saved = store.get('chat', null);
    if (saved && saved.length) {
      return saved.map(function (m) {
        return {
          id: m.id,
          member_id: m.mine ? 'guest' : null,
          nickname: m.system ? null : m.name,
          roleLabel: m.system ? '' : (m.mine ? '체험' : (m.role || '')),
          kind: m.system ? 'system' : 'text',
          body: m.text,
          created_at: new Date(m.ts).toISOString(),
          mine: !!m.mine
        };
      });
    }
    var now = Date.now();
    var seeded = D.chatSeed.map(function (m, i) {
      return {
        id: 'seed-' + i,
        member_id: null,
        nickname: m.system ? null : m.name,
        roleLabel: m.system ? '' : (m.role || ''),
        kind: m.system ? 'system' : 'text',
        body: m.text,
        created_at: new Date(m.system ? now - 1000 * 60 * 180 : now - 1000 * 60 * (m.minutesAgo || 0)).toISOString(),
        mine: false
      };
    });
    store.set('chat', seeded.map(function (m) {
      return { id: m.id, name: m.nickname, role: m.roleLabel, text: m.body, ts: new Date(m.created_at).getTime(), system: m.kind === 'system', mine: false };
    }));
    return seeded;
  }

  function persistTrialChat() {
    store.set('chat', S.chat.map(function (m) {
      return {
        id: m.id,
        name: m.nickname,
        role: m.roleLabel,
        text: m.body,
        ts: new Date(m.created_at).getTime(),
        system: m.kind === 'system',
        mine: !!m.mine
      };
    }));
  }

  function attendanceState() {
    var saved = store.get('attendance', null);
    var today = dayKey(new Date());
    if (saved && saved.date === today) {
      return { done: true, streak: saved.streak || 1 };
    }
    return { done: false, streak: saved ? (saved.streak || 0) : 0 };
  }

  /* ============================================================
     실제 문파 데이터 불러오기
     ============================================================ */
  function mapNotice(n) {
    var author = S.members.filter(function (m) { return m.id === n.author_id; })[0];
    return {
      id: n.id,
      title: n.title,
      body: n.body || '',
      tag: n.tag || '공지',
      pinned: !!n.pinned,
      author: author ? author.nickname : '운영진',
      author_avatar: author ? (author.avatar || null) : null,
      roleLabel: author ? author.roleLabel : '',
      created_at: n.created_at
    };
  }

  /** 내 핀볼 번호(1~99). 없으면 null. */
  function myPno() {
    var id = myId();
    return (id && S.pnoMap && S.pnoMap[id]) || null;
  }

  function mapMember(m, fromAdmin) {
    var role = m.member_role || m.role || 'member';
    var online = isOnline(m.last_seen_at);
    return {
      id: m.id,
      nickname: m.nickname,
      role: role,
      roleLabel: ROLE_LABEL[role] || '문파원',
      roleClass: ROLE_CLASS[role] || '',
      level: m.member_level || m.level || 0,
      status: m.status || 'active',
      filterKey: m.status === 'kicked' ? 'kicked' : (m.status === 'banned' ? 'banned' : (online ? 'online' : 'offline')),
      online: online,
      lastLabel: seenLabel(m.last_seen_at),
      statusLabel: m.status === 'kicked' ? '내보냄' : (m.status === 'banned' ? '차단됨' : (online ? '접속 중' : '자리 비움')),
      last_seen_at: m.last_seen_at,
      wave_today: !!m.wave_today,
      joined_at: m.joined_at,
      avatar: m.avatar || null,
      pno: (S.pnoMap && S.pnoMap[m.id]) || null,
      me: m.id === myId()
    };
  }

  function mapChat(c) {
    return {
      id: c.id,
      member_id: c.member_id,
      nickname: c.nickname || (c.kind === 'system' ? null : '문파원'),
      roleLabel: c.kind === 'system' ? '' : (ROLE_LABEL[c.role] || ''),
      kind: c.kind || 'text',
      body: c.body,
      avatar: c.avatar || null,
      created_at: c.created_at,
      mine: !!c.member_id && c.member_id === myId()
    };
  }

  function mapGuide(g) {
    return {
      id: g.id,
      title: g.title,
      video_id: g.video_id || null,
      youtube_url: g.youtube_url || (g.video_id ? 'https://www.youtube.com/watch?v=' + g.video_id : 'https://www.youtube.com/'),
      created_by: g.created_by || null,
      kind: g.kind || 'moon',
      created_at: g.created_at
    };
  }

  function mapAbsence(a) {
    return {
      id: a.id,
      member_id: a.member_id || null,
      nickname: a.nickname || a.target_name || '문파원',
      avatar: a.avatar || null,
      target_name: a.target_name || null,
      is_proxy: !!a.is_proxy,
      proxy_by: a.proxy_by || null,
      start_date: String(a.start_date || '').slice(0, 10),
      end_date: String(a.end_date || '').slice(0, 10),
      reason: a.reason || '',
      created_at: a.created_at
    };
  }

  function mapAlbum(p) {
    return {
      id: p.id,
      title: p.title || '',
      caption: p.caption || '',
      author_id: p.author_id,
      author: p.author || '문파원',
      author_role: p.author_role || '',
      author_avatar: p.author_avatar || null,
      image_mime: p.image_mime,
      image_bytes: p.image_bytes,
      likes: p.likes || 0,
      liked: !!p.liked,
      created_at: p.created_at
    };
  }

  /* v577: 공지·공략 10분 로컬 캐시
     앱을 다시 열 때마다 같은 목록을 서버에서 또 받지 않습니다.
     · 새 글은 실시간 구독(onRealtimeClan)과 글쓰기·수정·삭제 직후 강제 조회로 바로 반영됩니다.
     · 캐시가 남아 있어도 10분이 지나면 서버에서 다시 받습니다.
     · 빈 목록은 캐시하지 않습니다(첫 공지를 기다리는 기기가 10분을 기다리지 않게). */
  var CLAN_CACHE_MS = 10 * 60 * 1000;
  var CLAN_CACHE_KEYS = { notices: 'ym.cache.notices.v1', guides: 'ym.cache.guides.v1' };

  function clanCacheRead(key) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) { return null; }
      var box = JSON.parse(raw);
      if (!box || !box.at || !box.rows || !box.rows.length) { return null; }
      if (Date.now() - box.at > CLAN_CACHE_MS) { return null; }
      return box.rows;
    } catch (e) { return null; }
  }

  function clanCacheWrite(key, rows) {
    try {
      if (!rows || !rows.length) { window.localStorage.removeItem(key); return; }
      window.localStorage.setItem(key, JSON.stringify({ at: Date.now(), rows: rows }));
    } catch (e) {}
  }

  function clanCacheClear() {
    try {
      window.localStorage.removeItem(CLAN_CACHE_KEYS.notices);
      window.localStorage.removeItem(CLAN_CACHE_KEYS.guides);
    } catch (e) {}
  }

  function fetchNotices(force) {
    if (!force) {
      var hit = clanCacheRead(CLAN_CACHE_KEYS.notices);
      if (hit) { return Promise.resolve(hit); }
    }
    return DB.listNotices().then(function (rows) {
      clanCacheWrite(CLAN_CACHE_KEYS.notices, rows || []);
      return rows || [];
    });
  }

  function fetchGuides(force) {
    if (!force) {
      var hit = clanCacheRead(CLAN_CACHE_KEYS.guides);
      if (hit) { return Promise.resolve(hit); }
    }
    return DB.listGuides().then(function (rows) {
      clanCacheWrite(CLAN_CACHE_KEYS.guides, rows || []);
      return rows || [];
    });
  }

  /* v942 — 새 디자인 미리보기 스위치.
     서버 값이 all 이면 모든 문파원, owner 이면 지정한 계정(준형 님)만 새 화면을 봅니다.
     값이 없거나 실패하면 예전 화면 그대로 둡니다(앱이 깨지지 않게). */
  /* v948 A안: 하단 탭에서 숙제(컨텐츠)·계산기를 숨깁니다 — 둘 다 홈에서 들어갑니다 */
  /* v949 V2.001: 하단 탭은 홈·도감·놀이·내방 4개 — 내정보(me)도 숨기고 홈 톱니·내방 프로필 단추로 들어갑니다 */
  function applyUi2Tabs(on) {
    ['contents', 'dosul', 'members', 'me'].forEach(function (tk) {
      var b = document.querySelector('.tab[data-tab="' + tk + '"]');
      if (b) { b.classList.toggle('tab--ui2-hide', !!on); }
    });
  }

  function applyUiPreview() {
    /* v948: 스위치가 켜지면 홈을 그 자리에서 다시 그립니다.
       (예전에는 스위치가 켜져도 홈을 다시 그리기 전까지 예전 카드가 남아 있었습니다) */
    function apply(on) {
      var root = document.documentElement;
      var changed = root.classList.contains('ui2') !== !!on;
      if (on) { root.classList.add('ui2'); } else { root.classList.remove('ui2'); }
      S.ui2 = !!on;
      /* v972: 미리보기(html.ui2) 컨텐츠 첫 구역은 「공지」 — 홈으로 돌아올 때도 switchTab 이 CSEG = 'notice' 로 되돌립니다.
         스위치가 꺼진 계정은 공지 구역이 없으니(구역 5개) 보던 구역이 없으면 기록으로. */
      if (on) { CSEG = 'notice'; S.guideHomeOpen = false; }
      else if (!CSEG_SECS[CSEG]) { CSEG = 'rec'; S.guideHomeOpen = false; }
      /* v948 A안: 탭 이름을 숙제로 바꾸고, 도감 위에 계산기 바로가기를 붙입니다 */
      /* v949 V2.001: 도감의 「도술 계산기 열기」 단추는 renderCodex 가 화면을 그릴 때 직접 넣습니다 */
      applyUi2Tabs(on);
      var oldCalc = document.getElementById('ui2-calc-link');
      if (!on && oldCalc) { oldCalc.remove(); }
      if (changed && S.ready && typeof renderHome === 'function') {
        var scr = document.getElementById('screen-home');
        if (!scr || !scr.hidden) { renderHome(); }
      }
      /* v960: 스위치가 켜진 계정은 앱을 켤 때 출석 체크를 자동으로 한 번 남깁니다(켜진 시점이 늦어도 여기서 한 번) */
      if (on) { v2AutoAttendance(); }
    }
    /* 개발용: 내 컴퓨터에서만(localhost) 주소 뒤에 ?ui2=1 을 붙이면 새 화면을 켜서 볼 수 있습니다. */
    var host = String(location.hostname || '');
    if ((host === 'localhost' || host === '127.0.0.1') && location.search.indexOf('ui2=1') >= 0) {
      apply(true);
      return;
    }
    if (!DB.uiPreview) { return; }
    DB.uiPreview().then(function (r) {
      apply(!!(r && (r.mode === 'all' || (r.mode === 'owner' && r.mine))));
    }, function () { apply(false); });
  }

  function loadLiveAll() {
    return DB.overview().then(function (data) {
      S.clan = data.clan;
      S.me = {
        id: data.me.id,
        nickname: data.me.nickname,
        role: data.me.role,
        level: data.me.level,
        avatar: data.me.avatar || null,
        joined_at: (S.me && S.me.joined_at) || data.me.joined_at || null,
        wave: { today_done: data.me.today_wave, streak: data.me.streak, total: data.me.total_waves }
      };
      return Promise.all([
        (DB.pinballNumbers ? DB.pinballNumbers() : Promise.resolve(null)).then(function (map) {
          S.pnoMap = map || {};
        }, function () { S.pnoMap = {}; }).then(function () {
          return DB.listMembers().then(function (rows) {
            S.members = (rows || []).map(function (m) { return mapMember(m, false); });
          }, function () { S.members = []; });
        }),
        fetchNotices(false).then(function (rows) {
          S.noticeRows = rows || [];
        }, function () { S.noticeRows = []; }),
        DB.listEvents().then(function (rows) {
          S.events = mapEvents(rows);
        }, function () { S.events = []; }),
        DB.listCoupons().then(function (rows) {
          S.coupons = (rows || []).map(function (c) {
            return { id: c.id, code: c.code, title: c.title, reward: c.reward, expires_on: c.expires_on, tone: c.tone || 'lotus' };
          });
        }, function () { S.coupons = []; }),
        fetchGuides(false).then(function (rows) {
          S.guides = (rows || []).map(mapGuide);
        }, function () { S.guides = []; }),
        DB.listAbsences().then(function (rows) {
          S.absences = (rows || []).map(mapAbsence);
        }, function () { S.absences = []; }),
        /* v575: 앨범·채팅은 화면이 없어(도술공유 탭 내림, v81 채팅 탭 대체) 부팅 때 받지 않습니다.
           전송량만 쓰고 보여 줄 곳이 없어 뺐습니다. 필요해지면 그때 다시 넣습니다. */
        Promise.resolve()
      ]);
    }).then(function () {
      S.notices = (S.noticeRows || []).map(mapNotice);
      S.ready = true;
      applyUiPreview();
      if (S.devTab && document.getElementById('screen-' + S.devTab)) { switchTab(S.devTab); }
    });
  }

  /** 관리자 화면용: 강퇴 · 차단까지 포함한 전체 목록 */
  function loadAdminMembers() {
    return DB.admin.listMembers().then(function (rows) {
      S.members = (rows || []).map(function (m) { return mapMember(m, true); });
      return S.members;
    });
  }

  /** 공지 · 문파컨텐츠는 공개 테이블에서 읽고, 작성자 닉네임은 문파원 목록으로 맞춥니다. */
  function reloadClanContent() {
    return Promise.all([
      fetchGuides(true).then(function (rows) { S.guides = (rows || []).map(mapGuide); }, function () {}),
      fetchNotices(true).then(function (rows) { S.noticeRows = rows || []; }, function () {}),
      DB.listEvents().then(function (rows) { S.events = mapEvents(rows); }, function () {})
    ]).then(function () {
      S.notices = (S.noticeRows || []).map(mapNotice);
    });
  }

  /* ============================================================
     배경 반딧불
     ============================================================ */
  function buildFireflies() {
    var host = $('#fireflies');
    if (!host) { return; }
    var html = '';
    for (var i = 0; i < 26; i++) {
      var left = (Math.random() * 100).toFixed(2);
      var top = (Math.random() * 100).toFixed(2);
      var delay = (Math.random() * 7).toFixed(2);
      var dur = (5 + Math.random() * 6).toFixed(2);
      var size = (2 + Math.random() * 2.4).toFixed(1);
      html += '<span style="left:' + left + '%;top:' + top + '%;width:' + size + 'px;height:' + size +
        'px;animation-delay:' + delay + 's;animation-duration:' + dur + 's"></span>';
    }
    host.innerHTML = html;
  }

  /* ============================================================
     시작
     ============================================================ */
  function init() {
    buildFireflies();

    /* v948 개발용: 내 컴퓨터(localhost)에서 주소 뒤에 ?ui2=1 을 붙이면 데이터를 불러오기 전에
       바로 새 화면으로 그립니다. (실제 서비스 주소에서는 아무 일도 없습니다) */
    (function () {
      var host = String(location.hostname || '');
      if ((host === 'localhost' || host === '127.0.0.1') && location.search.indexOf('tab=') >= 0) {
        var m = /[?&]tab=([a-z]+)/.exec(location.search);
        if (m) {
          S.devTab = m[1];
          /* 데이터 로드 경로와 상관없이 그 화면을 엽니다(로컬 시안 촬영용) */
          window.setTimeout(function () {
            if (document.getElementById('screen-' + S.devTab)) { switchTab(S.devTab); }
          }, 2500);
        }
      }
      if ((host === 'localhost' || host === '127.0.0.1') && location.search.indexOf('ui2=1') >= 0) {
        document.documentElement.classList.add('ui2');
        S.ui2 = true;
        applyUi2Tabs(true);
        /* 시안 확인용: ?d3d=1 이면 살짝 입체감을 준 변형으로 그립니다 (서비스 화면에는 영향 없음) */
        if (location.search.indexOf('d3d=1') >= 0) { document.documentElement.classList.add('ui2-d3d'); }
      }
    })();

    /* 🔗 외부 체험 링크(?guest=TOKEN) — 문파 자료를 하나도 불러오지 않고 체험 화면만 그립니다. */
    var guestToken = guestTokenFromUrl();
    if (guestToken) {
      startGuest(guestToken);
      return;
    }

    $('#auth-art').innerHTML = ART.hero();
    $('#auth-mark').innerHTML = ART.mark(40);
    /* v951: V2.001(html.ui2)에서는 연꽃+노란 오리 점토 그림이 로고 자리를 대신합니다 (CSS 가 svg 를 숨기고 img 를 보임) */
    $('#topbar-mark').innerHTML = ART.mark(32) +
      '<img class="topbar__mark-img ui2-only" src="./assets/v2/header-lotus-duck.png" alt="" width="38" height="38" decoding="async">';
    (function () {   /* 연못 글씨 옆 빌드 버전 — 값은 파일 최상단 APP_BUILD_VER 한 곳에서 옵니다 */
      var v = $('#topbar-ver');
      if (v) { v.textContent = APP_BUILD_VER; }
    })();

    bindAuth();
    bindTabs();
    bindChat();
    bindGlobal();

    /* v949 V2.001: 홈 우측 위 톱니 → 내 정보(설정) 화면. html.ui2 일 때만 보입니다 */
    (function () {
      var gear = $('#ui2-gear');
      if (gear) { gear.addEventListener('click', function () { switchTab('me'); }); }
    })();

    var settings = store.get('settings', null);
    if (settings && settings.theme === 'moon') { document.documentElement.setAttribute('data-theme', 'moon'); }

    S.likes = store.get('likes', {}) || {};
    S.attendance = store.get('attendance', null);

    var liveS = DB && DB.session ? DB.session() : null;
    if (trialLinkFromUrl() && !(liveS && liveS.token)) {
      document.body.classList.add('is-trial-link');
      enterTrial(false);
      return;
    }
    resume();
  }

  function resume() {
    var liveSession = DB && DB.session ? DB.session() : null;
    if (liveSession && liveSession.token) {
      S.mode = 'live';
      S.user = { nick: (liveSession.member && liveSession.member.nickname) || '문파원', guest: false };
      showMain(true);
      DB.profile().then(function (profile) {
        S.me = {
          id: profile.id,
          nickname: profile.nickname,
          role: profile.role,
          level: profile.level,
          avatar: profile.avatar || null,
          joined_at: profile.joined_at,
          wave: { today_done: profile.wave.today_done, streak: profile.wave.streak, total: profile.wave.total }
        };
        return loadLiveAll();
      }).then(function () {
        afterEnter();
      }).catch(function (err) {
        if (isAuthError(err)) {
          DB.clearSession();
          S.mode = 'trial';
          showAuth();
          showError('login-error', '로그인 시간이 지났어요. 다시 들어와 주세요.', ['#login-nick', '#login-pin']);
        } else {
          renderLoadError(errorMessage(err));
        }
      });
      return;
    }

    var session = store.get('session', null);
    if (session && session.nick) {
      S.mode = 'trial';
      S.user = { nick: session.nick, guest: !!session.guest, since: session.since, avatar: store.get('avatar', null) || null };
      setTrialBrowse(true);   /* v185: 이 기기에 남은 체험 세션도 내정보 탭·도술 아래 섹션을 그대로 가립니다 */
      showMain(true);
      buildTrialState();
      afterEnter();
    }
  }

  function showMain(loading) {
    $('#auth-view').hidden = true;
    $('#main-view').hidden = false;
    renderInstallBanners();
    S.user = S.user || {};
    if (loading && !S.ready) {
      S.ready = false;
      ['home', 'codex', 'members', 'me'].forEach(function (tab) {
        var host = $('#' + tab + '-body');
        if (host) {
          host.innerHTML = '<div class="empty">연못을 불러오는 중이에요…</div>';
        }
      });
    }
  }

  function showAuth() {
    $('#main-view').hidden = true;
    $('#auth-view').hidden = false;
    renderInstallBanners();
    window.scrollTo(0, 0);
    $('#auth-view').scrollTop = 0;
  }

  function afterEnter() {
    renderAll();
    updateTopbar();
    syncGachaCard();
    switchTab(S.tab || 'home', true);
    startRealtime();
    startChatPoll();
    /* v960: 로그인한 계정(미리보기 스위치 html.ui2 가 켜진 경우)은 오늘의 물결(출석 체크)을 자동으로 남깁니다 */
    v2AutoAttendance();
  }

  /** 서버에서 문파 자료를 끝까지 못 받았을 때 — 다시 시도할 수 있는 자리 */
  function renderLoadError(message) {
    var host = $('#home-body');
    if (!host) { return; }
    host.innerHTML = '<div class="empty">' + esc(message) +
      '<div style="margin-top:12px"><button type="button" class="btn btn--small btn--ghost" id="retry-load">다시 불러오기</button></div></div>';
    var btn = $('#retry-load');
    if (btn) { btn.addEventListener('click', retryLoad); }
  }

  function retryLoad() {
    showMain(true);
    DB.profile().then(function (profile) {
      S.me = {
        id: profile.id, nickname: profile.nickname, role: profile.role, level: profile.level,
        avatar: profile.avatar || null,
        joined_at: profile.joined_at,
        wave: { today_done: profile.wave.today_done, streak: profile.wave.streak, total: profile.wave.total }
      };
      return loadLiveAll();
    }).then(function () {
      afterEnter();
    }).catch(function (err) {
      if (isAuthError(err)) {
        DB.clearSession();
        S.mode = 'trial';
        showAuth();
        return;
      }
      renderLoadError(errorMessage(err));
    });
  }

  /* v539: 도술공유 탭을 내린 동안에는 앱을 켤 때 앨범을 그리지 않습니다.
     앨범 화면을 그리면 사진을 전부 서버에서 받아오기 때문에, 탭이 없는데도 켤 때마다 전송량이 나갑니다.
     탭을 다시 켤 때는 이 값을 true 로 바꾸고 index.html 의 탭 버튼을 되살리면 됩니다. */
  var ALBUM_TAB_VISIBLE = false;

  function renderAll() {
    renderHome();
    renderChat();
    if (ALBUM_TAB_VISIBLE) { renderAlbum(); }
    renderMembers();
    renderMe();
  }

  /* ============================================================
     실시간
     ============================================================ */
  function startRealtime() {
    if (!isLive()) { return; }
    var result = DB.startRealtime({
      onChat: onRealtimeChat,
      onClanChange: onRealtimeClan,
      onStatus: function (status) {
        S.realtime = status;
        updateLiveBadge();
      }
    });
    S.realtime = result.ok ? 'connecting' : 'off';
    updateLiveBadge();
  }

  function updateLiveBadge() {
    var label = $('#topbar-online');
    if (!label) { return; }
    if (isLive()) {
      var text = S.clan ? ('문파원 ' + (S.clan.member_count || 0) + '명') : '연결 중';
      if (S.realtime === 'live') { text += ' · 실시간'; }
      else if (S.realtime === 'down') { text += ' · 다시 연결 중'; }
      label.textContent = text;
    }
  }

  var clanRefreshTimer = null;
  function onRealtimeClan() {
    if (!isLive()) { return; }
    window.clearTimeout(clanRefreshTimer);
    clanRefreshTimer = window.setTimeout(function () {
      reloadClanContent().then(function () {
        if (S.tab === 'home') { renderHome(); }
      }).catch(function () {});
    }, 400);
  }

  function onRealtimeChat(payload) {
    if (!isLive() || !payload) { return; }
    var record = payload.new || payload.record || payload;
    if (!record || record.id === undefined) { return; }

    // 삭제는 본문이 비워진 UPDATE 로 옵니다.
    if (payload.eventType === 'UPDATE' && record.deleted_at) {
      var before = S.chat.length;
      S.chat = S.chat.filter(function (m) { return String(m.id) !== String(record.id); });
      if (before !== S.chat.length && S.tab === 'chat') { renderChat(); }
      return;
    }

    if (S.chat.some(function (m) { return String(m.id) === String(record.id); })) { return; }

    var known = S.members.filter(function (m) { return m.id === record.member_id; })[0];
    var msg = mapChat({
      id: record.id,
      member_id: record.member_id,
      nickname: known ? known.nickname : (record.member_id === myId() ? myNick() : null),
      role: known ? known.role : null,
      kind: record.kind,
      body: record.body,
      created_at: record.created_at
    });
    if (!msg.nickname && msg.kind !== 'system') { msg.nickname = '문파원'; }

    S.chat.push(msg);
    S.chat.sort(function (a, b) { return a.id - b.id; });

    if (S.tab === 'chat') {
      renderChat();
      scrollChat(true);
    } else {
      var tab = $('.tab[data-tab="chat"]');
      if (tab && !msg.mine) { tab.classList.add('has-news'); }
    }
  }

  var chatPollTimer = null;
  function startChatPoll() {
    window.clearInterval(chatPollTimer);
    if (!isLive()) { return; }
    // 실시간 구독이 끊긴 환경에서도 채팅 탭은 10초마다 새 소식을 확인합니다.
    chatPollTimer = window.setInterval(function () {
      if (!isLive() || S.tab !== 'chat' || S.realtime === 'live') { return; }
      refreshChat();
    }, 10000);
  }

  /* ============================================================
     로그인 / 가입
     ============================================================ */
  function bindAuth() {
    var segLogin = $('#seg-login');
    var segSignup = $('#seg-signup');

    segLogin.addEventListener('click', function () { switchAuth('login'); });
    segSignup.addEventListener('click', function () { switchAuth('signup'); });

    $('#login-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var nick = $('#login-nick').value.trim();
      var pin = $('#login-pin').value.trim();

      var problem = validateNick(nick) || validatePin(pin);
      showError('login-error', problem, ['#login-nick', '#login-pin']);
      if (problem) { return; }

      setFormBusy('login-form', true, '연못으로 들어가는 중…');
      S.mode = 'live';
      S.user = { nick: nick, guest: false };
      DB.login(nick, pin).then(function (res) {
        if (res && res.must_change_pin) { return forcePinChange(pin); }
      }).then(function () {
        showMain(true);
        return DB.profile();
      }).then(function (profile) {
        S.me = {
          id: profile.id,
          nickname: profile.nickname,
          role: profile.role,
          level: profile.level,
          avatar: profile.avatar || null,
          joined_at: profile.joined_at,
          wave: { today_done: profile.wave.today_done, streak: profile.wave.streak, total: profile.wave.total }
        };
        S.user = { nick: profile.nickname, guest: false };
        return loadLiveAll();
      }).then(function () {
        afterEnter();
        toast(profileGreeting());
      }).catch(function (err) {
        S.mode = 'trial';
        DB.clearSession();
        showError('login-error', errorMessage(err), ['#login-nick', '#login-pin']);
      }).then(function () {
        setFormBusy('login-form', false);
      });
    });

    $('#signup-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var nick = $('#signup-nick').value.trim();
      var pin = $('#signup-pin').value.trim();
      var pin2 = $('#signup-pin2').value.trim();
      var code = $('#signup-code').value.trim();

      var problem = validateNick(nick) || validatePin(pin) || validateCode(code);
      if (!problem && pin !== pin2) { problem = 'PIN이 서로 달라요. 같은 숫자를 두 번 입력해 주세요.'; }
      showError('signup-error', problem, ['#signup-nick', '#signup-pin', '#signup-pin2', '#signup-code']);
      if (problem) { return; }

      setFormBusy('signup-form', true, '문파원으로 들이는 중…');
      S.mode = 'live';
      DB.register(nick, pin, code).then(function (data) {
        S.user = { nick: nick, guest: false };
        showMain(true);
        return loadLiveAll().then(function () { return data; });
      }).then(function (data) {
        afterEnter();
        if (data && data.is_first_admin) {
          openModal(modalTitle('문주가 되셨어요 🪷') +
            '<p class="lightbox__meta">아직 문주가 없던 연못이라, 첫 가입자이신 ' + esc(nick) + ' 님이 자동으로 문주가 되었어요.</p>' +
            '<div class="privacy" style="margin-top:14px">' +
            '<p>· 홈에서 공지 · 문파컨텐츠 · 쿠폰을 만들고 지울 수 있어요.</p>' +
            '<p>· 문파원 탭에서 직위 변경 · 내보내기 · 차단을 할 수 있어요.</p>' +
            '<p>· 내정보의 <b>문파 관리</b>에서 초대 코드를 확인하고 바꿀 수 있어요.</p>' +
            '<p>· 처음 초대 코드는 <b>YEONMOT</b> 이에요. 문파원을 들이기 전에 새 코드로 바꿔 두세요.</p>' +
            '</div><div class="lightbox__actions"><button type="button" class="btn btn--primary" id="first-admin-ok">알겠어요</button></div>');
          var ok = $('#first-admin-ok');
          if (ok) { ok.addEventListener('click', closeModal); }
        } else {
          toast('연못에 오신 것을 환영해요, ' + nick + ' 님 🪷');
        }
      }).catch(function (err) {
        S.mode = 'trial';
        DB.clearSession();
        showError('signup-error', errorMessage(err), ['#signup-nick', '#signup-pin', '#signup-code']);
      }).then(function () {
        setFormBusy('signup-form', false);
      });
    });

    /* v249: 「체험 모드로 둘러보기」는 별도 체험판 앱(외부 홍보용, 정식 앱 코드 미노출)으로 보냅니다 */
    $('#trial-btn').addEventListener('click', function () { window.open('https://duck-mui1.github.io/yeonmot-trial/', '_blank', 'noopener'); });
    var exitBtn = $('#trial-exit');
    if (exitBtn) { exitBtn.addEventListener('click', function () { document.body.classList.remove('is-trial-link'); logout(); }); }
  }

  /** 체험 모드로 들어갑니다. persist=false(체험 링크)면 이 기기에 세션을 남기지 않아 다음에 열면 로그인 화면이 나옵니다. */
  function enterTrial(persist) {
    S.mode = 'trial';
    S.user = { nick: '연못손님', guest: true, since: new Date().toISOString(), avatar: store.get('avatar', null) || null };
    if (persist) { store.set('session', S.user); }
    setTrialBrowse(!!persist);   /* v185: 「체험 모드로 둘러보기」는 내정보 탭·도술 아래 섹션을 가림. ?trial=1 체험 링크(가림 범위가 더 넓음)는 그대로 둡니다 */
    showMain(true);
    buildTrialState();
    afterEnter();
    toast('체험 모드예요. 편하게 둘러보세요 🌿');
  }

  /** v185: 「체험 모드로 둘러보기」 전용 화면 표시 — body.is-trial 일 때만 내정보 탭·도술 아래 섹션을 CSS 로 가립니다. 실제 문파원 화면에는 붙지 않습니다. */
  function setTrialBrowse(on) {
    document.body.classList.toggle('is-trial', !!on);
  }

  /** v186: 「체험 모드로 둘러보기」인지 — body.is-trial 은 그 버튼으로 들어온 체험에만 붙습니다.
      ?trial=1 외부 체험 링크(body.is-trial-link)와 실제 문파원에게는 붙지 않으므로 미니게임을 막지 않습니다. */
  function isTrialBrowse() {
    return document.body.classList.contains('is-trial');
  }

  /** v186: 체험 모드에서 🎮 미니게임을 누르면 게임 목록·화면 대신 로그인(가입) 안내만 띄웁니다.
      포인트 샵·마이홈과 같은 톤(「문파원 로그인 후에 쓸 수 있어요」)에 맞췄습니다. */
  function trialMiniGameNotice() {
    openModal(modalTitle('🎮 미니게임') +
      '<p class="lightbox__meta">미니게임은 문파원 로그인(가입) 후에 이용할 수 있어요.</p>' +
      '<p class="lightbox__meta" style="margin-top:6px">지금은 연못 둘러보기로 열려 있어요. 가입하면 경단만들기 · 신수팡 · 신수모아 · 연못 생존기를 할 수 있어요.</p>' +
      '<div class="lightbox__actions">' +
      '<button type="button" class="btn btn--primary" id="trial-game-login">가입·로그인 하러 가기</button>' +
      '<button type="button" class="btn btn--ghost" data-close="1">계속 둘러보기</button>' +
      '</div>');
    var go = $('#trial-game-login');
    if (go) {
      go.addEventListener('click', function () {
        closeModal();
        var exit = $('#trial-exit');   /* v185 상단 「가입·로그인」과 같은 길 — 체험 표시를 떼고 로그인 화면으로 */
        if (exit) { exit.click(); } else { document.body.classList.remove('is-trial-link'); logout(); }
      });
    }
  }

  /** ?trial=1 체험 링크 — 문파원 로그인 세션이 있으면 무시합니다(실제 계정 유지). */
  function trialLinkFromUrl() {
    return window.__ymTrialLink === true;   /* index.html 맨 위에서 ?trial=1 이고 실제 로그인 세션이 없을 때만 켜짐 */
  }

  function profileGreeting() {
    var hour = new Date().getHours();
    if (hour < 6) { return myNick() + ' 님, 늦은 시간에도 연못에 들러 주셨네요 🪷'; }
    if (hour < 12) { return myNick() + ' 님, 좋은 아침이에요 ☀️'; }
    if (hour < 18) { return myNick() + ' 님, 다시 오셨네요 🪷'; }
    return myNick() + ' 님, 오늘 하루도 수고 많으셨어요 🌙';
  }

  function switchAuth(mode) {
    var isLogin = mode === 'login';
    $('#seg-login').classList.toggle('is-active', isLogin);
    $('#seg-signup').classList.toggle('is-active', !isLogin);
    $('#seg-login').setAttribute('aria-selected', String(isLogin));
    $('#seg-signup').setAttribute('aria-selected', String(!isLogin));
    $('#login-form').hidden = !isLogin;
    $('#signup-form').hidden = isLogin;
    showError('login-error', '', []);
    showError('signup-error', '', []);
  }

  function validateNick(nick) {
    if (!nick) { return '닉네임을 입력해 주세요.'; }
    if (!/^([가-힣a-zA-Z]|[가-힣a-zA-Z0-9_]{2,10})$/.test(nick)) {
      return '닉네임은 한글·영문·숫자 1~10자로 정해주세요. (숫자·_는 2자부터)';
    }
    return '';
  }
  function validatePin(pin) {
    if (!/^\d{4}$/.test(pin)) { return 'PIN은 숫자 4자리로 입력해 주세요.'; }
    return '';
  }
  function validateCode(code) {
    if (!code) { return '초대 코드를 입력해 주세요.'; }
    if (code.length < 4 || code.length > 20) { return '초대 코드는 4~20자예요. 운영진에게 확인해 주세요.'; }
    return '';
  }
  function showError(id, message, fields) {
    var el = $('#' + id);
    if (!el) { return; }
    el.textContent = message || '';
    el.hidden = !message;
    (fields || []).forEach(function (sel) {
      var input = $(sel);
      if (!input) { return; }
      if (message) { input.setAttribute('aria-invalid', 'true'); }
      else { input.removeAttribute('aria-invalid'); }
    });
  }

  function setFormBusy(formSel, busy, label) {
    var form = $(formSel);
    if (!form) { return; }
    var btn = $('button[type="submit"]', form);
    if (!btn) { return; }
    if (busy) {
      btn.dataset.label = btn.dataset.label || btn.textContent;
      btn.textContent = label || '잠시만요…';
      btn.disabled = true;
    } else {
      if (btn.dataset.label) { btn.textContent = btn.dataset.label; }
      btn.disabled = false;
    }
  }

  function logout() {
    var wasLive = isLive();
    var finish = function () {
      if (wasLive) { DB.stopRealtime(); }
      document.body.classList.remove('is-trial-link');
      setTrialBrowse(false);
      S.mode = 'trial';
      S.user = null;
      S.me = null;
      S.clan = null;
      v2AutoAttendTried = false;
      S.ready = false;
      S.notices = [];
      S.events = [];
      S.coupons = [];
      S.absences = [];
      S.members = [];
      S.album = [];
      S.albumImages = {};
      S.chat = [];
      S.realtime = 'off';
      store.remove('session');
      if (window.YM_GACHA_BLESSING && window.YM_GACHA_BLESSING.close) { window.YM_GACHA_BLESSING.close(); }
      if (window.YM_INNERPATH && window.YM_INNERPATH.close) { window.YM_INNERPATH.close(); }
      syncGachaCard();
      closeModal();
      showAuth();
      $('#login-pin').value = '';
      $('#signup-form').reset();
      $('#login-form').reset();
      toast('연못을 잠시 떠났어요. 다시 오시길 기다릴게요.');
    };

    if (wasLive) {
      /* v866 — 로그아웃 전에 계산기 설정의 남은 자동 저장을 한 번에 보내고 계정 표시를 떼어 둡니다 */
      var flushCalc = null;
      try {
        if (window.YM_DOSUL_UI && typeof window.YM_DOSUL_UI.detachAccount === 'function') {
          flushCalc = window.YM_DOSUL_UI.detachAccount();
        }
      } catch (e) { flushCalc = null; }
      Promise.resolve(flushCalc).then(function () { return DB.logout(); }, function () { return DB.logout(); })
        .then(finish, finish);
    } else {
      finish();
    }
  }

  /* ============================================================
     탭
     ============================================================ */
  function bindTabs() {
    $$('.tab').forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
    });
  }

  /** 🏠 마이홈 탭 — 내 방 꾸미기 · 상점 · 복권 (js/myhome.js) */
  function renderMyhome() {
    var body = $('#myhome-body');
    if (!body) { return; }
    if (!window.YM_MYHOME) {
      body.innerHTML = '<p class="mh-empty">마이홈을 불러오지 못했어요. 새로고침해 주세요.</p>';
      return;
    }
    if (!isLive()) {
      /* 체험(미로그인) 화면: 잠금 문구 대신 읽기 전용 상점 카드 (혜민 승인 A안, 정적 정보만) */
      if (typeof window.YM_MYHOME.renderGuestShopCard === 'function') {
        window.YM_MYHOME.renderGuestShopCard(body, toast);
      } else {
        body.innerHTML = '<p class="mh-empty">마이홈은 문파원 로그인 후에 쓸 수 있어요.</p>';
      }
      return;
    }
    window.YM_MYHOME.mount({
      body: body,
      api: DB.myhome,
      toast: toast,
      myId: myId(),
      myNick: myNick(),
      /* v949 V2.001 내방 맨 위 프로필 카드 — 이름·직책 배지·포인트·「내 정보·설정」 단추 */
      me: {
        nickname: (S.me && S.me.nickname) || myNick(),
        role: (S.me && S.me.role) || '',
        roleLabel: ROLE_LABEL[(S.me && S.me.role) || ''] || '문파원',
        avatar: (S.me && S.me.avatar) || null
      },
      showPoints: canSeePoints(),
      visit: (function () { var v = S.pendingVisit; S.pendingVisit = null; return v; })(),
      members: function () {
        return (S.members || []).filter(function (m) { return !m.me && m.status === 'active'; })
          .map(function (m) { return { id: m.id, nick: m.nickname }; });
      }
    });
    loadPoints();
  }

  /** ⚔️ 도술 탭 — 계산기 화면을 그립니다 (한 번만 뼈대를 만들고 이후엔 값만 다시 계산) */
  function renderDosul() {
    var D = window.YM_DOSUL_UI;
    if (!D) {
      var body = $('#dosul-body');
      if (body) { body.innerHTML = '<p class="ds-empty">계산기를 불러오지 못했어요. 새로고침해 주세요.</p>'; }
      return;
    }
    D.mount({
      live: isLive(),
      nickname: isLive() ? myNick() : '',
      /* v866 — 계정별 스펙·도술 설정 자동 저장은 문파원 id 로 한 사람 것을 구분합니다 */
      memberId: isLive() ? myId() : null,
      api: isLive() ? {
        list: function () {
          /* v575: 공유 조합은 5분 캐시 — 계산기 탭을 오갈 때마다 다시 받지 않습니다 */
          if (S.dosulBuilds && (Date.now() - (S.dosulBuildsAt || 0)) < 5 * 60 * 1000) {
            return Promise.resolve(S.dosulBuilds);
          }
          return DB.listDosulBuilds(40).then(function (rows) {
            S.dosulBuilds = rows || [];
            S.dosulBuildsAt = Date.now();
            return S.dosulBuilds;
          });
        },
        save: function (build) {
          S.dosulBuildsAt = 0;
          return DB.saveDosulBuild(build);
        },
        remove: function (id) {
          S.dosulBuildsAt = 0;
          return DB.deleteDosulBuild(id);
        },
        settingsGet: function () { return DB.dosulSettingsGet(); },
        settingsSet: function (state) { return DB.dosulSettingsSet(state); }
      } : null,
      toast: toast
    });
  }

  /* 운영진 전용 관리 화면 (js/admin.js). 서버가 admin/officer만 통과시키고, 화면은 그 위에 한 번 더 막아요. */
  function renderAdminPage() {
    var root = $('#admin-body');
    if (!root) { return; }
    if (!(isLive() && (myRole() === 'admin' || myRole() === 'officer' || myRole() === 'ai_admin')) || !window.AdminPage) {
      root.innerHTML = '<p class="section__note">운영진만 볼 수 있는 화면이에요.</p>';
      return;
    }
    window.AdminPage.render(root, {
      overview: function (from, to) { return DB.adminOverview(from, to); },
      weeklyList: function () { return DB.adminWeeklyList(); },
      weeklyGet: function (week) { return DB.adminWeeklyGet(week); },
      excuseList: function (week) { return DB.adminWeeklyExcuseList(week); },
      mgLog: function (days) { return DB.adminMgLog(days); },
      mgArchive: function () { return DB.mgArchive(); },
      excuseSet: function (week, key, memberId, on) { return DB.adminWeeklyExcuseSet(week, key, memberId, on); },
      grant: function (m, amt, note, req) { return DB.adminGrantPoints(m, amt, note, req); },
      grants: function (n) { return DB.adminListPointGrants(n); },
      aiList: function () { return DB.adminListAiAdmins(); },
      overlaps: function () { return DB.adminAccessOverlaps(); },
      eventGrant: function (member, title, kind, req) { return DB.adminEventLotteryGrant(member, title, kind, req); },
      eventList: function (n) { return DB.adminEventLotteryList(n); },
      sendPush: function (title, body, link) { return DB.adminSendPush(title, body, link); },
      renameLog: function () { openRenameLog(); },
      newId: function () { return (window.crypto && window.crypto.randomUUID) ? window.crypto.randomUUID() : null; }
    }, { aiAdmin: myRole() === 'ai_admin' });
  }

  function switchTab(tab, silent) {
    if (tab === 'chat') { tab = 'contents'; } /* v81: 문파채팅 탭은 컨텐츠 탭으로 대체 (채팅 기록은 그대로 보존) */
    if (tab !== 'codex') { dsd2dStop(); }
    /* v964: 미리보기(html.ui2)에서 홈으로 돌아오면 컨텐츠 구역(일정·숙제·공략) 선택·펼침 상태를 비워 둡니다 —
       뒤로가기로 홈에 온 뒤 어떤 바로가기를 눌러도 이전에 보던 구역이 남아 같은 화면이 보이지 않게. */
    if (S.ui2 && tab === 'home') { CSEG = 'notice'; HWS.seg = 'daily'; HWS.open = {}; S.guideOpen = false; S.guideHomeOpen = false; }
    S.tab = tab;
    document.body.setAttribute('data-tab-now', tab); /* v302: 반딧불은 홈에서만 (발열 — 준형 님 12/8) */
    $$('.tab').forEach(function (btn) {
      var on = btn.getAttribute('data-tab') === tab;
      btn.classList.toggle('is-active', on);
      if (on) { btn.setAttribute('aria-current', 'page'); }
      else { btn.removeAttribute('aria-current'); }
    });
    var activeTabBtn = $('.tab[data-tab="' + tab + '"]');
    if (activeTabBtn) { activeTabBtn.classList.remove('has-news'); }

    $$('.screen').forEach(function (screen) {
      screen.classList.toggle('is-active', screen.getAttribute('data-screen') === tab);
    });
    var active = $('#screen-' + tab);
    if (active) { active.scrollTop = 0; }
    if (tab === 'chat') {
      window.requestAnimationFrame(function () { scrollChat(false); });
      if (isLive() && !silent) { refreshChat(); }
    }
    if (tab === 'dosul') { renderDosul(); }
    if (tab === 'myhome') { renderMyhome(); }
    if (tab === 'admin') { renderAdminPage(); }
    if (tab === 'games') { syncGachaCard(); }
    if (tab === 'games' && window.YM_PINBALL) {
      if (window.YM_PINBALL.setApi) { window.YM_PINBALL.setApi(pinballApi()); }
      if (window.YM_PINBALL.gate) { window.YM_PINBALL.gate(); }
    }
    if (!silent) {
      if (tab === 'home') { renderHome(); }
      if (tab === 'contents') { renderHome(); }
      if (tab === 'members') { refreshMembers(); }
      if (tab === 'codex') { renderCodex(); }
      if (tab === 'album') { renderAlbum(); }
      if (tab === 'me') { renderMe(); }
    }
  }

  function updateTopbar() {
    var el = $('#topbar-online');
    if (!el) { return; }
    if (isLive()) {
      updateLiveBadge();
      return;
    }
    var online = S.members.filter(function (m) { return m.online; }).length;
    el.textContent = online + '명 접속';
  }

  /* ============================================================
     홈
     ============================================================ */
  /** 홈 바로가기 4버튼 — 공지 · 공략 · 쿠폰 · 자리비움 (각 섹션 개수 표시) */
  function shortcutBar() {
    var items = [
      /* v735: 「공지」가 마이홈 카드·공지 섹션과 겹쳐 바로가기는 「일정」(문파컨텐츠 일정 탭)으로 바꿉니다 */
      { target: 'sec-events', label: '일정', count: S.events.length,
        icon: '<rect x="4" y="5.4" width="16" height="14.6" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4 10h16M8.4 3.4v3.6M15.6 3.4v3.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' },
      { target: 'sec-guides', label: '공략', count: S.guides.length,
        icon: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10.2 8.7 16.2 12l-6 3.3z" fill="currentColor"/>' },
      { target: 'sec-coupons', label: '쿠폰', count: S.coupons.length,
        icon: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h13A1.5 1.5 0 0 1 20 8.5v1.9a1.9 1.9 0 0 0 0 3.7v1.9A1.5 1.5 0 0 1 18.5 17h-13A1.5 1.5 0 0 1 4 15.5v-1.9a1.9 1.9 0 0 0 0-3.7z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 9.2v5.6" stroke="currentColor" stroke-width="1.4" stroke-dasharray="1.4 1.8" stroke-linecap="round"/>' },
      /* v948 A안: 바로가기 4열×2줄(8칸) — 공지·마이홈·문파원을 더합니다 */
      { target: 'tab-shop', label: '포인트 샵', count: 0, noCount: true,
        icon: '<path d="M6 8.6h12l-1.2 9.4a1.6 1.6 0 0 1-1.6 1.4H8.8a1.6 1.6 0 0 1-1.6-1.4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 8.6V7a3 3 0 0 1 6 0v1.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' },
      { target: 'tab-myhome', label: '마이홈', count: 0, noCount: true,
        icon: '<path d="M4.6 11.2 12 4.8l7.4 6.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.6 10.2v8.4h10.8v-8.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M10.2 18.6v-4.4h3.6v4.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' },
      { target: 'tab-members', label: '문파원', count: S.members.length, noCount: true,
        icon: '<circle cx="9.5" cy="9" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4 19c0-3 2.5-4.6 5.5-4.6S15 16 15 19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="16.6" cy="9.8" r="2.3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M16.2 14.4c2.3.1 3.9 1 4.4 3.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' },
      /* v948: 탭에서 계산기를 빼더라도 홈에서 들어갈 길은 남깁니다 (준형 님: 계산기는 앱 핵심 기능) */
      { target: 'tab-dosul', label: '계산기', count: 0, noCount: true,
        icon: '<rect x="5" y="3.4" width="14" height="17.2" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8.2 7.6h7.6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M8.6 12h1.4M11.3 12h1.4M14 12h1.4M8.6 15.4h1.4M11.3 15.4h1.4M14 15.4h1.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' },
      /* v948 (준형 님 12/25 결정): 숙제는 하단 탭에서 빼고 홈에서 들어갑니다 */
      { target: 'tab-contents', label: '숙제', count: 0, noCount: true,
        icon: '<path d="M6 4.4h12v15.2H6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8.6 9.2l1.4 1.4 2.6-2.6M8.6 14.2l1.4 1.4 2.6-2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M14.4 9.6h2.2M14.4 14.6h2.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' },
      /* v948: 자리비움은 아래 「문파원 자리비움」 섹션에서 그대로 볼 수 있어 바로가기에서는 뺐습니다 */
    ];
    var html = '<nav class="shortcuts" aria-label="홈 바로가기">';
    items.forEach(function (it) {
      var isCoupon = it.target === 'sec-coupons';
      html += '<button type="button" class="shortcut' + (isCoupon && S.couponOpen ? ' is-open' : '') + '" data-jump="' + it.target + '" aria-controls="' + it.target + '"' +
        (isCoupon ? ' aria-expanded="' + (S.couponOpen ? 'true' : 'false') + '"' : '') + '>' +
        '<span class="shortcut__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17" focusable="false">' + it.icon + '</svg></span>' +
        '<span class="shortcut__label">' + esc(it.label) + '</span>' +
        (it.noCount ? '' : '<span class="shortcut__count' + (it.count ? '' : ' is-zero') + '">' + fmtNum(it.count) + '</span>') +
        '</button>';
    });
    html += '</nav>';
    return html;
  }

  /**
   * 오늘의 문파컨텐츠 — 오늘 열리는 것(1회성은 오늘 날짜, 매주 반복은 오늘 요일)만 홈 위쪽에.
   * 하나도 없으면 아무것도 그리지 않습니다.
   */
  function todayBar() {
    var today = S.events.filter(isTodayEvent).sort(function (a, b) {
      return eventMoment(a) - eventMoment(b);
    });
    if (!today.length) {
      /* 오즈 결정(12/25 00:21): 열리는 일정이 없어도 칸을 통째로 숨기지 않고 한 줄로 남깁니다 */
      if (!S.ui2) { return ''; }
      var D3 = hwData(); var st3 = hwLoad();
      var dList = (D3 && D3.daily) || []; var dDone = (st3.daily && st3.daily.done) || {};
      var dCnt = dList.filter(function (x) { return dDone[hwItemKey(x)]; }).length;
      return '<section class="today today--empty" id="today-contents" aria-labelledby="today-contents-title">' +
        '<p class="today__head"><span class="today__eyebrow" id="today-contents-title">오늘의 문파컨텐츠</span>' +
        '<span class="today__more">일정 보기 ›</span></p>' +
        '<p class="today__none"><span class="today__none-ico" aria-hidden="true">☾</span>' +
        '오늘 열리는 콘텐츠 없음 · 숙제 ' + fmtNum(dCnt) + '/' + fmtNum(dList.length) + '</p></section>';
    }

    var html = '<section class="today" id="today-contents" aria-labelledby="today-contents-title">' +
      '<p class="today__head"><span class="today__eyebrow" id="today-contents-title">🔥 오늘의 문파컨텐츠</span>' +
      '<span class="today__more">일정 보기 ›</span></p>' +
      '<div class="today__list">';
    today.forEach(function (ev) {
      var when = eventMoment(ev);
      var repeat = !!ev.repeat_weekly && repeatDays(ev.repeat_weekdays).length > 0;
      html += '<button type="button" class="today__item" data-jump="sec-events" aria-controls="sec-events">' +
        '<span class="today__time">오늘 ' + timeLabel(when) + '</span>' +
        '<span class="today__body">' +
        '<span class="today__title">' + esc(ev.title) +
        (repeat ? '<span class="today__weekly">매주</span>' : '') + '</span>' +
        '<span class="today__meta">' + esc(ev.place || '장소 미정') +
        (ev.tag ? ' · ' + esc(ev.tag) : '') + '</span>' +
        '</span></button>';
    });
    html += '</div></section>';
    return html;
  }

  /**
   * v729: 홈 마이홈 카드 오른쪽 3버튼(공지 · 숙제 · 만귀비경)의 상태 요약 글.
   * 공지 = 새 소식 개수 · 숙제 = 오늘 일일 숙제 완료 수 · 만귀비경 = 오늘 품앗이 파티 요약.
   */
  function mhCardSummary(kind) {
    if (kind === 'notice') {
      var n = (S.notices || []).length;
      return n ? ('새 소식 ' + fmtNum(n) + '개') : '공지 없음';
    }
    if (kind === 'hw') {
      /* v752 (준형님 12/20 16:49): 홈 숙제 칸은 개수 대신 일일·주간·매칭 퍼센트를 보여 줍니다.
         분모는 항목 목록 길이에서 그대로 오므로 하드코딩이 없습니다. */
      var D2 = hwData();
      var st = hwLoad();
      var parts = [];
      [['daily', '일일'], ['weekly', '주간'], ['server', '매칭']].forEach(function (r) {
        var list2 = (D2 && D2[r[0]]) || [];
        var done2 = (st[r[0]] && st[r[0]].done) || {};
        var c2 = list2.filter(function (x) { return done2[hwItemKey(x)]; }).length;
        var pct2 = list2.length ? Math.round(c2 / list2.length * 100) : 0;
        parts.push(r[1] + ' ' + pct2 + '%');
      });
      /* v753 (준형님 12/20 16:56): 한 줄로 나오게 합니다. 폭이 모자라면 아래 fitHwSummary 가 글자 크기를 줄입니다. */
      return parts.join(' · ');
    }
    if (kind === 'mg') {
      if (!isLive()) { return '품앗이 보기'; }
      if (MG.status === 'ok') {
        var parties = MG.parties || [];
        var people = 0;
        parties.forEach(function (p) { people += 1 + ((p.accepted || []).length); });
        if (!parties.length) { return '오늘 파티 없음'; }
        return '파티 ' + parties.length + '개 · 참여 ' + people + '명';
      }
      if (MG.status === 'loading' || MG.status === 'idle') { return '불러오는 중…'; }
      return '품앗이 보기';
    }
    return '';
  }
  /* 숙제 체크·서버 동기화·만귀비경 명단이 바뀌면 홈 마이홈 카드의 요약 글도 함께 갱신 */
  function updateMhCardSummary() {
    var strip = document.querySelector('[data-ui2-hw]');
    if (strip) { strip.textContent = mhCardSummary('hw'); }
    updateV2Homework();   /* v949 V2.001 오늘 카드 숙제 막대·숫자 */
    var card = $('#myhome-card');
    if (!card) { return; }
    $$('[data-mh-sum]', card).forEach(function (el) {
      el.textContent = mhCardSummary(el.getAttribute('data-mh-sum'));
      if (el.getAttribute('data-mh-sum') === 'hw') { fitHwSummary(el); }
    });
  }
  /* v753 (준형님 12/20 16:56): 홈 숙제 칸 퍼센트가 한 줄에 들어가도록 필요할 때만 글자를 줄입니다.
     11px에서 시작해 9px까지만 줄이고, 그래도 넘치면 말줄임 없이 그대로 둡니다. */
  function fitHwSummary(el) {
    if (!el) { return; }
    var sizes = [11, 10.5, 10, 9.5, 9];
    el.style.whiteSpace = 'nowrap';
    for (var i = 0; i < sizes.length; i++) {
      el.style.fontSize = sizes[i] + 'px';
      if (el.scrollWidth <= el.clientWidth) { return; }
    }
  }

  /**
   * 🏠 마이홈 카드 — v729: 왼쪽 1/4 크기 방 미리보기 + 오른쪽 공지·숙제·만귀비경 3버튼.
   * · 방을 한 번 누르면 3버튼이 숨고 방이 원래 크기(가로 100%, 4:3)로 확대됩니다.
   * · 확대된 상태에서 방을 다시 누르면 마이홈 화면으로 이동합니다.
   * · 확대 상태 우상단 「접기」로 작은 상태로 돌아갑니다.
   * v107: 로그인했으면 내 실제 방을 읽기 전용으로 보여 줍니다.
   */
  function myHomeCard() {
    /* v948 — A안 「맑은 연못」: 미리보기 스위치가 켜진 계정에서는 마이홈을 홈의 주인공으로 크게 보여 줍니다.
       스위치가 꺼진 문파원 화면은 지금 그대로입니다. */
    if (S.ui2) { return myHomeCardBig(); }
    /* v187: 「체험 모드로 둘러보기」(body.is-trial)에서만 크리스마스 세트 방 위에 버니 산타 아바타를
       오른쪽 구석에 세워 보여 줍니다. 실제 문파원(isLive)은 아래에서 renderCard()가 본인 방을 그리고,
       ?trial=1 외부 체험 링크는 is-trial 이 붙지 않으므로 둘 다 그대로입니다. */
    var trial = isTrialBrowse();
    var acts = [
      { kind: 'notice', label: '공지' },
      { kind: 'hw', label: '숙제' },
      { kind: 'mg', label: '만귀비경' }
    ];
    var side = '';
    acts.forEach(function (a) {
      side += '<button type="button" class="myhome__act" data-mh-act="' + a.kind + '">' +
        '<span class="myhome__act-k">' + a.label + '</span>' +
        '<span class="myhome__act-v" data-mh-sum="' + a.kind + '">' + esc(mhCardSummary(a.kind)) + '</span>' +
        '</button>';
    });
    return '<section class="myhome' + (trial ? ' myhome--xmas' : '') + '" id="myhome-card" aria-label="마이홈">' +
      '<div class="myhome__row">' +
      '<button type="button" class="myhome__roombtn" id="myhome-room" aria-label="내 마이홈 방 — 한 번 누르면 크게 보고, 다시 누르면 마이홈으로 이동해요">' +
      '<span class="myhome__room" data-room-slot>' +
      (trial
        ? '<img class="myhome__img" src="./assets/myhome/rooms/set_xmas_2026.webp" width="800" height="600" ' +
          'alt="연못 크리스마스 마이홈" loading="lazy" decoding="async">' +
          '<img class="myhome__xmas-avatar" src="./assets/myhome/avatars/av_32_snow_bunny.webp" width="739" height="900" ' +
          'alt="버니 산타 아바타" loading="lazy" decoding="async">'
        : '<img class="myhome__img" src="./assets/img/myhome-starter-empty.webp" width="724" height="543" ' +
          'alt="연못 마이홈" loading="lazy" decoding="async">') +
      '</span>' +
      '<span class="myhome__veil" aria-hidden="true"></span>' +
      /* v733 (준형님 12/19 11:01): 방 그림 위에 겹쳐 보이던 포인트 배지를 뺍니다. 카드 레이아웃은 그대로. */
      '</button>' +
      '<div class="myhome__side" id="myhome-side">' + side + '</div>' +
      '</div>' +
      '<button type="button" class="myhome__collapse" id="myhome-collapse" aria-label="작게 접기">' +
      '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" focusable="false"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>접기</button>' +
      '</section>';
  }

  /* v948 — A안 홈: 마이홈 카드를 16:10으로 크게. 방을 작은 썸네일로 줄이지 않고,
     아래쪽에 이름·배지와 「내 방 꾸미기」「놀러 가기」 버튼을 얹습니다. */
  function myHomeCardBig() {
    var trial = isTrialBrowse();
    var me = S.me || {};
    var nick = me.nickname || '내 방';
    /* 오즈 결정(12/25 00:21): 실제 성장 값이 아닌 Lv.0 은 빼고, 데이터에 있는 직책만 씁니다.
       값은 회원 정보의 role 하나이고, 화면에는 ROLE_LABEL 로 한국어 이름을 씁니다.
       일반 문파원·체험은 이름만 나옵니다. */
    var roleKey = String(me.role || '').trim();
    var roleTxt = ROLE_LABEL[roleKey] || (roleKey === '문주' || roleKey === '운영진' || roleKey === 'AI관리자' ? roleKey : '');
    var badge = (roleTxt && roleTxt !== '문파원' && roleTxt !== '체험') ? roleTxt : '';
    var side = '';
    [{ kind: 'notice', label: '공지' }, { kind: 'hw', label: '숙제' }, { kind: 'mg', label: '만귀비경' }].forEach(function (a) {
      side += '<button type="button" class="myhome__act" data-mh-act="' + a.kind + '">' +
        '<span class="myhome__act-k">' + a.label + '</span>' +
        '<span class="myhome__act-v" data-mh-sum="' + a.kind + '">' + esc(mhCardSummary(a.kind)) + '</span>' +
        '</button>';
    });
    return '<section class="myhome myhome--big' + (trial ? ' myhome--xmas' : '') + '" id="myhome-card" aria-label="마이홈">' +
      '<button type="button" class="myhome__roombtn" id="myhome-room" aria-label="내 마이홈 방 — 누르면 마이홈으로 이동해요">' +
      '<span class="myhome__room" data-room-slot>' +
      (trial
        ? '<img class="myhome__img" src="./assets/myhome/rooms/set_xmas_2026.webp" width="800" height="600" alt="연못 마이홈" loading="lazy" decoding="async">'
        : '<img class="myhome__img" src="./assets/img/myhome-starter-empty.webp" width="724" height="543" alt="연못 마이홈" loading="lazy" decoding="async">') +
      '</span>' +
      '<span class="myhome__veil" aria-hidden="true"></span>' +
      '<span class="myhome__meta">' +
      '<span class="myhome__hi">오늘도 반가워요</span>' +
      '<span class="myhome__nick">' + esc(nick) + '</span>' +
      (badge ? '<span class="myhome__lv">' + esc(badge) + '</span>' : '') +
      '</span>' +
      '</button>' +
      '<div class="myhome__cta">' +
      '<button type="button" class="myhome__btn myhome__btn--main" data-mh-go="room">내 방 꾸미기</button>' +
      '<button type="button" class="myhome__btn" data-mh-go="visit">놀러 가기</button>' +
      '</div>' +
      '<div class="myhome__side" id="myhome-side" hidden>' + side + '</div>' +
      '</section>';
  }

  /* v948 — A안 「오늘 한 줄」: 출석 · 포인트 · 숙제 3칸 얇은 띠. 출석 칸은 그대로 눌러서 남길 수 있습니다. */
  function todayStrip(wave) {
    var hw = mhCardSummary('hw');
    return '<section class="home-brief ui2-strip" id="home-brief" aria-label="오늘 한 줄">' +
      '<div class="ui2-strip__cell ui2-strip__cell--wave">' + waveBar(wave) + '</div>' +
      (canSeePoints()
        ? '<button type="button" class="ui2-strip__cell ui2-strip__cell--pt" data-ui2-points><span class="ui2-strip__k">포인트</span><span class="pt-chip">💰 <b data-points>–</b></span></button>'
        : '') +
      '<div class="ui2-strip__cell"><span class="ui2-strip__k">숙제</span><span class="ui2-strip__v" data-ui2-hw>' + esc(hw) + '</span></div>' +
      '</section>';
  }

  /* ============================================================
     v949 — V2.001 「맑은 연못 점토 3D」 홈 (미리보기 스위치가 켜진 계정에만)
     · 마이홈 카드(방 그림 + 좌상단 「마이홈」 라벨 + 우하단 「오늘의 물결」 알약)
     · 오늘 카드 2줄 — 윗줄: 오늘 콘텐츠(당일 일정 칩) / 아랫줄: 숙제 진행률 막대 + 완료/전체
     · 바로가기 4×2 — 오즈 점토 아이콘 8종(assets/v2/icon-*.png)
     · 공지 1줄 카드
     아래의 기존 섹션(공지 목록·만귀비경·자리비움 등)은 그대로 이어집니다.
     ============================================================ */
  function v2HomeworkStat() {
    var D = hwData();
    var st = hwLoad();
    var list = (D && D.daily) || [];
    var done = (st.daily && st.daily.done) || {};
    var cnt = list.filter(function (x) { return done[hwItemKey(x)]; }).length;
    return { done: cnt, total: list.length, pct: list.length ? Math.round(cnt / list.length * 100) : 0 };
  }

  /* v957: V2.001 홈 — 마이홈 방은 처음엔 접어 둡니다(위쪽이 깔끔하고 한 화면에 들어오도록).
     바로가기 「마이홈」 첫 탭 = 홈에서 마이홈 방을 펼침 · 펼친 상태에서 「마이홈」을 다시 누르거나
     펼쳐진 방을 누르면(2번째 탭) 마이홈 꾸미기 화면으로 갑니다(기존 handler 그대로).
     펼친 방 머리 오른쪽 위 「접기」로 다시 접을 수 있습니다.
     v958 (준형 님 12-25 22:43): 마이홈 방 카드는 바로가기 8칸 카드 **바로 아래**(「마이홈」 버튼 자리)에서
     펼쳐지고 접힙니다 — 공지 1줄·오늘 카드·바로가기 8칸은 그대로 자리에 있고, 펼침/접힘 어느 쪽도
     자동 스크롤(scrollIntoView)을 하지 않습니다(화면 위치 그대로).
     v960 (준형 님 12-25 23:30): 마이홈 카드를 바로가기 8칸 카드 **위**(오늘 카드 바로 아래)로 올립니다 —
     「마이홈」을 누르면 펼쳐진 방이 8칸 카드를 밑으로 밀어 내립니다(접힌 기본 화면은 v959 그대로).
     마이홈 카드 안 「오늘의 물결」 알약은 지웠습니다 — 출석 체크는 로그인하면 자동으로 남습니다(v2AutoAttendance). */
  var V2_MH_OPEN = false;
  var v2MhCloseTimer = 0;
  function v2MyHomeGoRoom() {
    V2_MH_OPEN = false;
    if (v2MhCloseTimer) { window.clearTimeout(v2MhCloseTimer); v2MhCloseTimer = 0; }
    if (window.YM_MYHOME && window.YM_MYHOME.go) { window.YM_MYHOME.go('room'); }
    switchTab('myhome');
  }
  function v2MyHomeSetOpen(open) {
    V2_MH_OPEN = !!open;
    var card = document.getElementById('myhome-card');
    var btn = document.querySelector('.v2-sc__btn[data-jump="v2-myhome"]');
    if (card) {
      if (v2MhCloseTimer) { window.clearTimeout(v2MhCloseTimer); v2MhCloseTimer = 0; }
      card.classList.remove('is-in', 'is-out');
      if (V2_MH_OPEN) {
        card.hidden = false;
        void card.offsetWidth;
        card.classList.add('is-in');
      } else if (!card.hidden) {
        /* v958: 접을 때도 제자리에서 부드럽게 사라진 뒤 hidden — 스크롤은 건드리지 않습니다 */
        card.classList.add('is-out');
        v2MhCloseTimer = window.setTimeout(function () {
          v2MhCloseTimer = 0;
          if (!V2_MH_OPEN) {
            card.hidden = true;
            card.classList.remove('is-out');
          }
        }, 200);
      } else {
        card.hidden = true;
      }
    }
    if (btn) {
      btn.classList.toggle('is-open', V2_MH_OPEN);
      btn.setAttribute('aria-expanded', V2_MH_OPEN ? 'true' : 'false');
    }
  }

  function v2MyHomeCard() {
    var trial = isTrialBrowse();
    return '<section class="v2-card v2-mh' + (trial ? ' myhome--xmas' : '') + '" id="myhome-card" aria-label="마이홈"' + (V2_MH_OPEN ? '' : ' hidden') + '>' +
      '<button type="button" class="v2-mh__room myhome__roombtn" id="myhome-room" aria-label="내 마이홈 방 — 누르면 마이홈으로 이동해요">' +
      '<span class="myhome__room" data-room-slot>' +
      (trial
        ? '<img class="myhome__img" src="./assets/myhome/rooms/set_xmas_2026.webp" width="800" height="600" alt="연못 마이홈" loading="lazy" decoding="async">'
        : '<img class="myhome__img" src="./assets/img/myhome-starter-empty.webp" width="724" height="543" alt="연못 마이홈" loading="lazy" decoding="async">') +
      '</span>' +
      '<span class="v2-mh__label">마이홈</span>' +
      '</button>' +
      '<button type="button" class="v2-mh__fold" id="v2-mh-fold" aria-label="마이홈 접기">' +
        '<span aria-hidden="true">접기</span>' +
        '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" focusable="false"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '</button>' +
      '</section>';
  }

  function v2TodayCard() {
    var today = (S.events || []).filter(isTodayEvent).sort(function (a, b) { return eventMoment(a) - eventMoment(b); });
    var chips = '';
    if (!today.length) {
      chips = '<button type="button" class="v2-chip v2-chip--none" data-jump="sec-events">오늘 예정 일정 없음</button>';
    } else {
      today.slice(0, 3).forEach(function (ev, i) {
        var when = eventMoment(ev);
        chips += '<button type="button" class="v2-chip v2-chip--event" data-jump="sec-events">' +
          esc(ev.title) + '<span>' + esc(timeLabel(when)) + '</span></button>';
        if (i === 0 && ev.tag) { chips += '<span class="v2-chip v2-chip--tag">' + esc(ev.tag) + '</span>'; }
      });
    }
    var hw = v2HomeworkStat();
    return '<section class="v2-card v2-today" id="v2-today" aria-label="오늘">' +
      '<div class="v2-today__row">' +
        '<span class="v2-today__k">오늘 콘텐츠</span>' +
        '<div class="v2-today__chips">' + chips + '</div>' +
      '</div>' +
      '<button type="button" class="v2-today__row v2-today__hw" id="v2-hw-row" aria-label="숙제 화면 열기">' +
        '<span class="v2-today__k">숙제</span>' +
        '<span class="v2-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + hw.total + '" aria-valuenow="' + hw.done + '">' +
          '<span class="v2-bar__fill" data-v2-hw-fill style="width:' + hw.pct + '%"></span></span>' +
        '<span class="v2-today__num" data-v2-hw-num>' + fmtNum(hw.done) + '/' + fmtNum(hw.total) + '</span>' +
      '</button>' +
      '</section>';
  }

  function v2ShortcutBar() {
    /* v957: 바로가기 8칸 순서 — 1줄: 마이홈 · 일정 · 숙제 · 품앗이 / 2줄: 계산기 · 공략 · 문파원 · 쿠폰 (상점 자리를 품앗이로) */
    var items = [
      { target: 'v2-myhome', label: '마이홈', icon: 'myhome' },
      { target: 'sec-events', label: '일정', icon: 'schedule' },
      { target: 'tab-contents', label: '숙제', icon: 'homework' },
      { target: 'v2-mg', label: '품앗이', icon: 'pumasi' },
      { target: 'tab-dosul', label: '계산기', icon: 'calc' },
      { target: 'sec-guides', label: '공략', icon: 'guide' },
      { target: 'tab-members', label: '문파원', icon: 'members' },
      { target: 'sec-coupons', label: '쿠폰', icon: 'coupon' }
    ];
    /* v973: 5차 시안 카드(.ui3-sc · css/ui3.css ②) — v972 점토 카드(.v2-card .v2-sc) 대신. 버튼 클래스 v2-sc__btn 는 그대로(핸들러·펼침 상태). */
    var html = '<nav class="ui3-sc" aria-label="홈 바로가기">';
    items.forEach(function (it) {
      var isMh = it.target === 'v2-myhome';
      html += '<button type="button" class="v2-sc__btn' + (isMh && V2_MH_OPEN ? ' is-open' : '') + '" data-jump="' + it.target + '"' +
        (isMh ? ' aria-controls="myhome-card" aria-expanded="' + (V2_MH_OPEN ? 'true' : 'false') + '"' : '') + '>' +
        '<img class="v2-sc__ic" src="assets/v2/ui3/icons/icon-' + it.icon + '.png" alt="" width="56" height="56" decoding="async">' +
        '<span class="v2-sc__lb">' + esc(it.label) + '</span></button>';
    });
    html += '</nav>';
    return html;
  }

  /* v952: 홈 맨 위 점토 연못 배너(오즈 그림, 연꽃·「연못 문파」·오리) + 문파원 수 · 톱니.
     v953: 배너는 상단 머리띠처럼 셸 맨 위·좌우 가장자리까지 꽉 채우고 각진 모서리(배치는 v2001.css).
     v954: 문파원 알약·톱니를 배너 안으로 옮기고(왼쪽 아래 · 오른쪽 위), 배너는 홈 스크롤 맨 위에 고정(sticky).
       배너는 #home-body 바로 아래 첫 자식이라 홈을 끝까지 스크롤해도 맨 위에 붙어 있습니다.
     v955: 오즈의 새 수평 정렬 배너(연꽃·「연못 문파」·흰 오리)로 교체 · 2200×474 슬림 띠(모바일 84px 높이) · 비홈 탭도 같은 배너.
     v956: 문파원 N 알약을 배너 오른쪽 톱니 바로 아래로(오른쪽 정렬) · 왼쪽 아래에 비홈 탭과 같은 작은 버전 글자(v956 = 새로고침 버튼) ·
           배너 빈 곳을 누르면 비홈 탭의 버전 글자/#refresh-app-btn 과 똑같은 새로고침(알약·톱니·버전 글자는 각자 동작하고 배너로 퍼지지 않음).
     문파원 수는 clan.member_count 실데이터이고, 톱니는 상단바 톱니(#ui2-gear)와 같은 내 정보(설정) 화면으로 갑니다. */
  function v2PondBanner(clan) {
    var count = (clan && clan.member_count != null) ? fmtNum(clan.member_count) : '–';
    return '<div class="v2-pond" id="v2-pond">' +
        '<img class="v2-pond__img" src="./assets/v2/pond-banner.webp" alt="연못 문파" width="2200" height="474" decoding="async">' +
        '<span class="v2-pond__pill" id="v2-pond-members" aria-label="문파원 수">문파원 <b>' + count + '</b></span>' +
        '<button type="button" class="topbar__gear v2-pond__gear" id="v2-home-gear" aria-label="내 정보 · 설정">' +
          '<img class="topbar__gear-img" src="./assets/v2/header-gear.png" alt="" width="24" height="24" decoding="async">' +
        '</button>' +
        '<button type="button" class="v2-pond__ver" id="v2-pond-ver" aria-label="연못 새로고침 — 누르면 최신 버전을 받아 새로고침해요">' + esc(APP_BUILD_VER) + '</button>' +
      '</div>';
  }

  function v2NoticeLine() {
    var top = (S.notices || [])[0];
    var title = top ? top.title : '아직 공지가 없어요';
    return '<button type="button" class="v2-card v2-nt" id="v2-notice-line" data-jump="sec-notices" aria-label="공지 — ' + esc(title) + '">' +
      '<span class="v2-nt__badge">공지</span>' +
      '<span class="v2-nt__text">' + esc(title) + '</span>' +
      '<span class="v2-nt__chev" aria-hidden="true">›</span>' +
      '</button>';
  }

  /* v973 — 홈 리디자인 「A안 상단 + 5차(오둥이) 아래」 혼합안 (미리보기 html.ui2 전용 · 일반 화면은 v972 그대로)
     ① 상단 블록(.ui3-top) = 혜민 님 A안: 수채화 hero(제목·부제 PNG + 낙관) → 공지 한 줄 띠 → 오늘 콘텐츠·숙제 카드.
        · 한 함수(ui3TopBlock) · 한 CSS 블록(css/ui3.css ①) · 한 상자(.ui3-top)로 묶어 두어, 나중에 A안 PNG 에셋이 오면
          이 함수와 CSS 블록만 통째로 갈아 끼우면 됩니다.
        · .ui3-top 은 display:contents — hero(#v2-pond)가 #home-body 기준 sticky 로 홈 끝까지 맨 위에 붙도록(상자 없음).
        · 기존 v972 핸들러 id 를 그대로 씁니다: v2-pond(빈 곳=새로고침) · v2-home-gear(설정) · v2-pond-members · v2-pond-ver(새로고침) ·
          v2-notice-line(공지 → 컨텐츠 공지) · v2-today · v2-hw-row(숙제) · [data-v2-hw-fill] · [data-v2-hw-num].
        · v974: hero 바로 아래 .ui3-hero-art(장식) — bg_A 수채화를 공지 띠·오늘 카드 뒤(앱 y 156..303)까지 이어 그림. */
  function ui3TopBlock(clan) {
    var count = (clan && clan.member_count != null) ? fmtNum(clan.member_count) : '–';
    return '<div class="ui3-top" id="ui3-top">' +
      '<section class="ui3-hero" id="v2-pond" aria-label="연못 문파">' +
        '<img class="ui3-hero__title" src="./assets/v2/ui3/title_iconm.png" alt="연못 문파" width="315" height="97" decoding="async">' +
        '<img class="ui3-hero__sub" src="./assets/v2/ui3/subtitle_A.png" alt="함께하는 연못, 더 즐거운 문파" width="262" height="35" decoding="async">' +
        '<button type="button" class="ui3-hero__gear" id="v2-home-gear" aria-label="내 정보 · 설정">' +
          '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="3.1"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.65 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01A1.7 1.7 0 0 0 10.05 3V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01c.26.63.87 1.05 1.56 1.05H21a2 2 0 1 1 0 4h-.09c-.69 0-1.3.42-1.51 1.03Z"/></svg>' +
        '</button>' +
        '<span class="ui3-hero__members" id="v2-pond-members" aria-label="문파원 수">문파원 <b>' + count + '</b></span>' +
        '<button type="button" class="ui3-hero__ver" id="v2-pond-ver" aria-label="연못 새로고침 — 누르면 최신 버전을 받아 새로고침해요">' + esc(APP_BUILD_VER) + '</button>' +
      '</section>' +
      /* v974: hero 바로 아래(공지 띠·오늘 카드 뒤)로 A안 수채화가 이어지는 조각 — 장식(읽을 것 없음) · 클릭 통과 */
      '<div class="ui3-hero-art" aria-hidden="true"></div>' +
      ui3NoticeLine() +
      ui3TodayCard() +
      '</div>';
  }

  function ui3NoticeLine() {
    var top = (S.notices || [])[0];
    var title = top ? top.title : '아직 공지가 없어요';
    return '<button type="button" class="ui3-notice" id="v2-notice-line" data-jump="sec-notices" aria-label="공지 — ' + esc(title) + '">' +
      '<span class="ui3-notice__badge">공지</span>' +
      '<svg class="ui3-notice__ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><ellipse cx="12" cy="19.6" rx="8.6" ry="2.5" fill="var(--primary-soft)"/><path d="M12 3.6c-2.2 3-2.6 6.2 0 9.2 2.6-3 2.2-6.2 0-9.2Z" fill="var(--accent)"/><path d="M12 12.8C8.4 11.6 6 9 6 5.9c3 .5 5.2 2.7 6 6.9Z" fill="var(--accent-soft)"/><path d="M12 12.8c3.6-1.2 6-3.8 6-6.9-3 .5-5.2 2.7-6 6.9Z" fill="var(--accent-soft)"/><path d="M12 13.4c-4 .4-7.6-1-9.2-3.7 3.2-.1 7 1 9.2 3.7Z" fill="var(--accent)" opacity=".8"/><path d="M12 13.4c4 .4 7.6-1 9.2-3.7-3.2-.1-7 1-9.2 3.7Z" fill="var(--accent)" opacity=".8"/></svg>' +
      '<span class="ui3-notice__text">' + esc(title) + '</span>' +
      '<span class="ui3-notice__chev" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M9 5.5 15.5 12 9 18.5"/></svg></span>' +
      '</button>';
  }

  function ui3TodayCard() {
    var today = (S.events || []).filter(isTodayEvent).sort(function (a, b) { return eventMoment(a) - eventMoment(b); });
    var chips = '';
    if (!today.length) {
      chips = '<button type="button" class="ui3-chip ui3-chip--none" data-jump="sec-events">' +
        '<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5V12l3 1.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' +
        '오늘 예정 일정 없음</button>';
    } else {
      today.slice(0, 3).forEach(function (ev, i) {
        var when = eventMoment(ev);
        chips += '<button type="button" class="ui3-chip ui3-chip--event" data-jump="sec-events">' +
          esc(ev.title) + '<span>' + esc(timeLabel(when)) + '</span></button>';
        if (i === 0 && ev.tag) { chips += '<span class="ui3-chip ui3-chip--alt">' + esc(ev.tag) + '</span>'; }
      });
    }
    var hw = v2HomeworkStat();
    return '<section class="ui3-today" id="v2-today" aria-label="오늘">' +
      '<div class="ui3-today__row ui3-today__row--top">' +
        '<svg class="ui3-today__ic ui3-today__ic--leaf" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><ellipse cx="12" cy="19.4" rx="8.8" ry="2.6" fill="var(--primary-soft)"/><path d="M12 3.4c-2.5 3.2-2.6 6.6 0 9.6 2.6-3 2.5-6.4 0-9.6Z" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 13c-3.8-1-6.2-3.6-6.4-6.8 3.2.5 5.4 2.8 6.4 6.8Z" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.4" stroke-linejoin="round"/><path d="M12 13c3.8-1 6.2-3.6 6.4-6.8-3.2.5-5.4 2.8-6.4 6.8Z" fill="var(--primary-soft)" stroke="var(--primary)" stroke-width="1.4" stroke-linejoin="round"/></svg>' +
        '<span class="ui3-today__k">오늘 콘텐츠</span>' +
        '<span class="ui3-today__chips">' + chips + '</span>' +
        '<span class="ui3-today__cloud" aria-hidden="true"><svg viewBox="0 0 56 30" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M13 24h31a6.5 6.5 0 0 0 .8-12.95A9 9 0 0 0 27.6 8.4 7.5 7.5 0 0 0 13.4 13 5.6 5.6 0 0 0 13 24Z"/><path d="M20 28.5h16"/></svg></span>' +
      '</div>' +
      '<div class="ui3-today__div" aria-hidden="true"></div>' +
      '<button type="button" class="ui3-today__row ui3-today__row--hw" id="v2-hw-row" aria-label="숙제 화면 열기">' +
        '<svg class="ui3-today__ic ui3-today__ic--hw" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><ellipse cx="12" cy="19.6" rx="8.6" ry="2.5" fill="var(--primary-soft)"/><path d="M12 3.6c-2.2 3-2.6 6.2 0 9.2 2.6-3 2.2-6.2 0-9.2Z" fill="var(--accent)"/><path d="M12 12.8C8.4 11.6 6 9 6 5.9c3 .5 5.2 2.7 6 6.9Z" fill="var(--accent-soft)"/><path d="M12 12.8c3.6-1.2 6-3.8 6-6.9-3 .5-5.2 2.7-6 6.9Z" fill="var(--accent-soft)"/><path d="M12 13.4c-4 .4-7.6-1-9.2-3.7 3.2-.1 7 1 9.2 3.7Z" fill="var(--accent)" opacity=".8"/><path d="M12 13.4c4 .4 7.6-1 9.2-3.7-3.2-.1-7 1-9.2 3.7Z" fill="var(--accent)" opacity=".8"/></svg>' +
        '<span class="ui3-today__lab">숙제</span>' +
        '<span class="ui3-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + hw.total + '" aria-valuenow="' + hw.done + '">' +
          '<span class="ui3-bar__fill" data-v2-hw-fill style="width:' + hw.pct + '%"></span></span>' +
        '<span class="ui3-today__num" data-v2-hw-num>' + fmtNum(hw.done) + ' / ' + fmtNum(hw.total) + '</span>' +
      '</button>' +
      '</section>';
  }

  function updateV2Homework() {
    var num = document.querySelector('[data-v2-hw-num]');
    var fill = document.querySelector('[data-v2-hw-fill]');
    if (!num && !fill) { return; }
    var hw = v2HomeworkStat();
    if (num) { num.textContent = fmtNum(hw.done) + ' / ' + fmtNum(hw.total); }
    if (fill) {
      fill.style.width = hw.pct + '%';
      if (fill.parentNode) { fill.parentNode.setAttribute('aria-valuenow', String(hw.done)); }
    }
  }

  /** v692: 쿠폰 섹션 펼치기/접기 — 홈 바로가기 「쿠폰」과 섹션 안 「접기」 버튼이 함께 씁니다
      (일반 화면 전용 · 미리보기 html.ui2 는 v967 부터 품앗이 창과 같은 팝업 창으로 엽니다) */
  function toggleCoupons(open) {
    S.couponOpen = !!open;
    var sec = document.getElementById('sec-coupons');
    QH('.shortcut').forEach(function (b) { b.classList.remove('is-active'); });
    if (sec) {
      sec.hidden = !S.couponOpen;
      if (S.couponOpen) {
        sec.classList.remove('is-flash');
        void sec.offsetWidth;
        sec.classList.add('is-flash');
        window.setTimeout(function () { sec.classList.remove('is-flash'); }, 1300);
        if (typeof sec.scrollIntoView === 'function') {
          sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    }
    QH('.shortcut[data-jump="sec-coupons"]').forEach(function (b) {
      b.classList.toggle('is-open', S.couponOpen);
      b.setAttribute('aria-expanded', String(S.couponOpen));
      if (!S.couponOpen && typeof b.scrollIntoView === 'function') {
        b.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }

  /* ── v967: 미리보기(html.ui2) 「쿠폰」 팝업 창 ──
     준형 님 12-26 「쿠폰누르면 반귀비경 창처럼 나오게해주고」 → 품앗이(#mg-modal) 창과 같은
     .pc__backdrop(배경 딤) + .pc__dialog(둥근 흰 카드 · 상단 제목+닫기 · 안쪽 스크롤) 구조 그대로.
     목록·복사·관리자 추가/수정/삭제는 홈 인라인 섹션과 같은 couponListHtml() 을 씁니다.
     body 에 붙였다 떼는 방식이라 뒤로가기(popstate)는 bindBackGuard 가 받아 창만 닫습니다. */
  function pcModalSyncLock() {
    var on = !!(document.getElementById('mg-modal') || document.getElementById('coupon-modal') || document.getElementById('about-modal'));
    document.body.classList.toggle('is-pc-modal', on);
  }
  function couponCardHtml(c) {
    var until = c.expires_on ? String(c.expires_on).replace(/-/g, '.').replace(/^(\d{4})\./, '') + '까지'
      : (c.until ? c.until + '까지' : '기한 없음');
    var title = couponText(c.title);
    var reward = couponText(c.reward);
    return '<article class="coupon">' +
      '<div class="coupon__head">' +
      (title ? '<span class="coupon__title">' + esc(title) + '</span>' : '') +
      '<span class="badge badge--lotus">' + esc(until) + '</span></div>' +
      (reward ? '<p class="coupon__reward">' + esc(reward) + '</p>' : '') +
      '<div class="coupon__code"><span>' + esc(c.code) + '</span>' +
      '<button type="button" class="coupon__copy" data-copy="' + esc(c.code) + '">복사</button></div>' +
      '<p class="coupon__until">게임 내 쿠폰 등록창에 입력해 보세요</p>' +
      (canEditCoupon() ? '<div class="item-tools">' +
        (isAdmin() ? '<button type="button" class="tool tool--danger" data-del-coupon="' + esc(c.id) + '">쿠폰 삭제</button>' : '') +
        '<button type="button" class="tool tool--edit" data-edit-coupon="' + esc(c.id) + '">수정</button></div>' : '') +
      '</article>';
  }
  function couponListHtml() {
    if (!S.coupons.length) { return '<div class="empty">지금은 쓸 수 있는 쿠폰이 없어요.</div>'; }
    var html = '<div class="coupons">';
    S.coupons.forEach(function (c) { html += couponCardHtml(c); });
    html += '</div>';
    if (!isLive()) { html += '<p class="section__note">체험 모드의 예시 쿠폰이에요. 실제 게임에서 쓰이는 코드가 아닙니다.</p>'; }
    return html;
  }
  function couponModalHtml() {
    if (!S.couponModalOpen) { return ''; }
    var n = S.coupons.length;
    var html = '<div class="pc__backdrop" data-coupon-close="1"></div>' +
      '<div class="pc__dialog" role="dialog" aria-modal="true" aria-labelledby="coupon-modal-title">' +
      '<div class="pc__dhead"><h3 class="pc__dtitle" id="coupon-modal-title">도깨비의 세계 쿠폰</h3>' +
      '<button type="button" class="pc__dclose" data-coupon-close="1">닫기</button></div>' +
      '<p class="pc__dsum">' + (n ? '쿠폰 ' + n + '개 · 코드를 복사해 게임 안 쿠폰 등록창에 붙여 넣어 주세요.' : '지금은 쓸 수 있는 쿠폰이 없어요.') + '</p>';
    if (isAdmin()) {
      html += '<div class="coupon-modal__tools"><button type="button" class="tool tool--add" data-add="coupon">+ 쿠폰 추가</button></div>';
    }
    html += couponListHtml();
    html += '</div>';
    return html;
  }
  function couponModalUpdate() {
    var el = document.getElementById('coupon-modal');
    var html = couponModalHtml();
    if (!html) {
      if (el) { el.parentNode.removeChild(el); }
      pcModalSyncLock();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'coupon-modal';
      document.body.appendChild(el);
    }
    el.innerHTML = html;
    document.body.classList.add('is-pc-modal');
    wireCouponModal();
  }
  function wireCouponModal() {
    var root = document.getElementById('coupon-modal');
    if (!root) { return; }
    $$('[data-coupon-close]', root).forEach(function (b) {
      b.addEventListener('click', function () { closeCouponModal(); });
    });
    $$('[data-copy]', root).forEach(function (btn) {
      btn.addEventListener('click', function () { copyCouponText(btn.getAttribute('data-copy')); });
    });
    $$('[data-add="coupon"]', root).forEach(function (btn) {
      btn.addEventListener('click', function () { openCouponForm(); });
    });
    $$('[data-edit-coupon]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-edit-coupon');
        var coupon = S.coupons.filter(function (x) { return x.id === id; })[0];
        if (coupon) { openCouponForm(coupon); }
      });
    });
    if (isAdmin()) {
      $$('[data-del-coupon]', root).forEach(function (btn) {
        btn.addEventListener('click', function () { confirmDeleteCoupon(btn.getAttribute('data-del-coupon')); });
      });
    }
  }
  function openCouponModal() {
    if (!S.ui2) { return; }
    S.couponModalOpen = true;
    couponModalUpdate();
  }
  function closeCouponModal() {
    if (!S.couponModalOpen && !document.getElementById('coupon-modal')) { return; }
    S.couponModalOpen = false;
    couponModalUpdate();
  }

  /* ── v968: 미리보기(html.ui2) 「연못 소개 · 개인정보 안내」 팝업 창 ──
     홈 맨 아래 한 줄 버튼(#about-open)과 설정 화면의 같은 줄(#about-row)에서 엽니다.
     품앗이·쿠폰 창과 같은 .pc__ 모달(뒤로가기 popstate 로 창만 닫힘)이고, 안내 문구는 예전 홈
     「이 연못에 대해」 카드와 같은 aboutBodyHtml() 입니다. */
  function aboutModalHtml() {
    if (!S.aboutModalOpen) { return ''; }
    return '<div class="pc__backdrop" data-about-close="1"></div>' +
      '<div class="pc__dialog" role="dialog" aria-modal="true" aria-labelledby="about-modal-title">' +
      '<div class="pc__dhead"><h3 class="pc__dtitle" id="about-modal-title">연못 소개 · 개인정보 안내</h3>' +
      '<button type="button" class="pc__dclose" data-about-close="1">닫기</button></div>' +
      '<div class="about-modal__body"><strong class="about-modal__lead">이 연못에 대해</strong>' + aboutBodyHtml() + '</div>' +
      '</div>';
  }
  function aboutModalUpdate() {
    var el = document.getElementById('about-modal');
    var html = aboutModalHtml();
    if (!html) {
      if (el) { el.parentNode.removeChild(el); }
      pcModalSyncLock();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'about-modal';
      document.body.appendChild(el);
    }
    el.innerHTML = html;
    document.body.classList.add('is-pc-modal');
    $$('[data-about-close]', el).forEach(function (b) { b.addEventListener('click', closeAboutModal); });
  }
  function openAboutModal() {
    if (!S.ui2) { return; }
    S.aboutModalOpen = true;
    aboutModalUpdate();
  }
  function closeAboutModal() {
    if (!S.aboutModalOpen && !document.getElementById('about-modal')) { return; }
    S.aboutModalOpen = false;
    aboutModalUpdate();
  }

  /** 바로가기 → 해당 섹션으로 부드럽게 스크롤 · 잠깐 테두리로 알려 줍니다 */
  function jumpToSection(btn) {
    var jump = btn.getAttribute('data-jump');
    /* v957: 「마이홈」 첫 탭 = 홈에서 마이홈 방 펼침 · 펼친 상태에서 다시 탭 = 마이홈 꾸미기 화면 */
    if (jump === 'v2-myhome') {
      if (V2_MH_OPEN) { v2MyHomeGoRoom(); }
      else { v2MyHomeSetOpen(true); }
      return;
    }
    /* v957: 「품앗이」 = 만귀비경 품앗이 모달 (홈 품앗이 카드·컨텐츠와 같은 기존 handler) */
    if (jump === 'v2-mg') { MG.open = true; mgLoad(); mgModalUpdate(); return; }
    /* v948: 「계산기」처럼 탭으로 바로 가는 바로가기 */
    if (jump === 'tab-shop') {
      if (window.YM_MYHOME && window.YM_MYHOME.go) { window.YM_MYHOME.go('shop'); }
      switchTab('myhome');
      return;
    }
    /* v964: 홈 바로가기 「숙제」(tab-contents) — 컨텐츠 화면의 숙제 구역(오늘의 숙제)을 바로 엽니다.
       예전에는 아래 tab- 분기로 switchTab('contents') 만 해서, 직전에 보던 구역(일정·공략)이 그대로 남았습니다. */
    if (jump === 'tab-contents') {
      HWS.seg = 'daily';
      HWS.open = {};
      CSEG = 'hw';
      switchTab('contents');
      setContentsSeg('hw');
      return;
    }
    if (jump && jump.indexOf('tab-') === 0) { switchTab(jump.slice(4)); return; }
    /* v972: 미리보기(html.ui2)에서 「공지」는 컨텐츠 탭의 첫 구역(공지)으로 — 홈 맨 위 「공지 한 줄 띠」와 마이홈 카드 「공지」 버튼이
       함께 씁니다(홈에는 #sec-notices 가 없어졌습니다). 일반 화면(OFF)은 지금처럼 홈의 공지 섹션으로 스크롤합니다. */
    if (jump === 'sec-notices' && S.ui2) {
      CSEG = 'notice';
      switchTab('contents');
      setContentsSeg('notice');
      return;
    }
    var segOf = { 'sec-pinned': 'rec', 'sec-events': 'events', 'sec-guides': 'guides' };
    if (segOf[jump]) {
      /* v81: 기록 · 일정 · 공략은 컨텐츠 탭으로 */
      /* v964: 「일정」「공략」도 누를 때마다 자기 구역으로 확실히 전환 — 공략 접힘 상태를 초기화하고
         컨텐츠 화면 구역 머리(맨 위)에서 시작합니다. */
      var segKey = segOf[jump];
      if (segKey === 'guides') { S.guideOpen = false; }
      CSEG = segKey;
      switchTab('contents');
      setContentsSeg(segKey);
      return;
    }
    /* v692: 쿠폰은 평소에 접혀 있어 「쿠폰」을 누르면 펼침 ↔ 다시 누르면 접힘
       v967: 미리보기(html.ui2)에서는 품앗이 창과 같은 팝업 창으로 열립니다 */
    if (jump === 'sec-coupons') {
      if (S.ui2) { openCouponModal(); return; }
      toggleCoupons(!S.couponOpen);
      return;
    }
    var target = document.getElementById(jump);
    if (!target) { return; }
    QH('.shortcut').forEach(function (b) { b.classList.remove('is-active'); });
    btn.classList.add('is-active');
    if (typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    target.classList.add('is-flash');
    window.setTimeout(function () {
      target.classList.remove('is-flash');
      btn.classList.remove('is-active');
    }, 1300);
  }

  /**
   * 🏠 홈 상단 — 연못 일러스트(연꽃·잉어·물결)를 제목 뒤 배경으로 은은하게 깔고,
   * 그 위에 「도깨비의 세계 · 문파 / 연못 / 물결이 모여…」를 놓습니다 (v50 시안).
   */
  /**
   * v735: 홈 대문 배너를 상단바에 합칩니다 — 슬로건은 상단바 둘째 줄, 문파원 배지는 오른쪽.
   * (준형 님 승인 시안 yeonmot_compact_header_mockup.png — 홈 첫 화면이 바로 오늘의 문파컨텐츠로 시작)
   */
  function paintTopbarHome(clan) {
    var motto = $('#topbar-motto');
    var pills = $('#topbar-pills');
    if (motto) { motto.textContent = (clan && clan.motto) || ''; }
    if (pills) {
      /* v949 V2.001: 문파 Lv.·문파원 수 칩 (실제 값) — 스위치가 꺼진 문파원은 예전 알약 그대로 */
      if (S.ui2) {
        /* v952: V2.001 홈은 점토 배너 아래 줄에서 문파원 수(실데이터)만 보여 줍니다 (문파 Lv. 칩 없음) */
        pills.innerHTML = (clan ? '<span class="pill">문파원 ' + fmtNum(clan.member_count) + '</span>' : '');
      } else {
        pills.innerHTML = (clan && clan.level ? '<span class="pill pill--gold">문파 레벨 ' + esc(clan.level) + '</span>' : '') +
          (clan ? '<span class="pill">문파원 ' + fmtNum(clan.member_count) + ' / ' + fmtNum(clan.capacity) + '</span>' : '');
      }
    }
  }

  /**
   * 🪷 오늘의 물결 — 예전 연못 배너 안에 있던 버튼을 통계 카드 아래 바로가기로 옮겼습니다.
   * 하는 일은 그대로 (누르면 오늘의 물결을 남기고 연속 일수를 알려 줌).
   */
  function waveBar(wave) {
    return '<button type="button" class="wave-btn wave-btn--bar' + (wave.today_done ? ' is-done' : '') + '" id="wave-btn"' +
      (wave.today_done ? ' aria-pressed="true"' : ' aria-pressed="false"') + '>' +
      '<span class="wave-btn__ring" aria-hidden="true"></span>' +
      '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">' +
      '<path d="M4 12.5c2.6 0 2.6-1.6 5.2-1.6s2.6 1.6 5.2 1.6 2.6-1.6 5.2-1.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M5.5 17.5c2.2 0 2.2-1.3 4.4-1.3s2.2 1.3 4.4 1.3 2.2-1.3 4.4-1.3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>' +
      '</svg>' +
      '<span id="wave-label">' + waveLabel(wave) + '</span></button>';
  }


  /* ---------------------------------------------------------------
     📌 고정 문파컨텐츠 4개 + 참여자 기록 (v80)
     · 요신 토벌령 · 결계지 방어 · 신기 쟁탈전 · 미혹의 정원은 날짜와 상관없이 항상 보입니다.
     · 참여자 이름·점수는 문파원 전용 기록(서버 함수 list_content_runs · get_content_run)에서만 읽습니다.
       체험 모드·마이그레이션 전에는 표를 보여 주지 않고 안내만 합니다.
     · 요신·결계지는 직접 참여 / 분신 참여를 나눠 보여 줍니다(영상 표기 그대로).
     --------------------------------------------------------------- */
  var PINNED = [
    /* v620 (준형님 지시 12/17): 이모지가 없는 글꼴에서 네모로 깨져, 모든 글꼴에 있는 기호로 바꿉니다. */
    { key: 'yosin',  title: '요신 토벌령', icon: '◆', split: true,  valueLabel: '기여도' },
    { key: 'gyegye', title: '결계지 방어', icon: '■', split: true,  valueLabel: '처치 점수' },
    { key: 'singi',  title: '신기 쟁탈전', icon: '▲', split: false, valueLabel: '기여 점수' },
    { key: 'mihok',  title: '미혹의 정원', icon: '●', split: false, valueLabel: '기여 점수' }
  ];
  var PC = { status: 'idle', runs: [], open: null, modal: null, week: '', runId: {}, filter: {}, detail: {}, detailErr: {} };

  function pcRunsOf(key) { return PC.runs.filter(function (r) { return r.key === key; }); }
  function pcMd(d) { var p = String(d || '').split('-'); return p.length === 3 ? Number(p[1]) + '.' + Number(p[2]) : ''; }
  function pcPeriod(r) { return pcMd(r.period_start) + '~' + pcMd(r.period_end); }
  /* 주간 회차 기준: 수요일~화요일 (사용자 지시). 영상에 적힌 원본 기간(period_start~end)은 그대로 두고, 그 기간이 속한 수~화 주를 계산해서 따로 보여 줍니다. */
  function pcWeek(r) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(r.period_start || ''));
    if (!m) { return ''; }
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    var back = (d.getUTCDay() - 3 + 7) % 7;
    var a = new Date(d.getTime() - back * 86400000);
    var b = new Date(a.getTime() + 6 * 86400000);
    var f = function (x) { return (x.getUTCMonth() + 1) + '.' + x.getUTCDate(); };
    return f(a) + '(수)~' + f(b) + '(화) 주';
  }
  /* v87 — 주 귀속을 사용자가 직접 확인한 기록만 수~화 주로 표시(2026-11-29 사용자 확인: 신기 쟁탈전·미혹의 정원 = 11.25~12.1 주).
     요신·결계지 등 다른 기록은 귀속이 확정되지 않아 영상 원본 기간만 그대로 보여 줍니다. 원본 기간은 항상 함께 표시. */
  /* 주차 번호: 시작일(수) 기준 (사용자 15:36 확정, 시작일의 일자 1~7일=1주차). 요신·결계지 11.18 기록 = 11.18(수) 주 (사용자 15:38 확인). */
  function pcWeekLabel(startIso) {
    var p = startIso.split('-'), a = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])), b = new Date(a.getTime() + 6 * 86400000);
    var f = function (x) { return (x.getUTCMonth() + 1) + '.' + x.getUTCDate(); };
    return (a.getUTCMonth() + 1) + '월 ' + Math.ceil(a.getUTCDate() / 7) + '주차 · ' + f(a) + '(수)~' + f(b) + '(화)';
  }
  var PC_WEEK_CONFIRMED = {
    'singi|2026-11-28': pcWeekLabel('2026-12-02'),
    'singi|2026-11-21': pcWeekLabel('2026-11-25'),
    'mihok|2026-11-22': pcWeekLabel('2026-11-25'),
    'mihok|2026-11-29': pcWeekLabel('2026-12-02'),
    'yosin|2026-11-18': pcWeekLabel('2026-11-18'),
    'gyegye|2026-11-18': pcWeekLabel('2026-11-18'),
    'yosin|2026-11-25': pcWeekLabel('2026-11-25'),
    'gyegye|2026-11-25': pcWeekLabel('2026-11-25'),
    'yosin|2026-12-02': pcWeekLabel('2026-12-02'),
    'gyegye|2026-12-02': pcWeekLabel('2026-12-02'),
    'singi|2026-12-05': pcWeekLabel('2026-12-09')
  };
  /* v476 (준형 님 12/12 지시): 콘텐츠 기록 기간은 영상 표기가 아니라 수~화 주차 창으로 넣는다.
     기간 시작일이 곧 그 주의 수요일이므로 확정 표에 없으면 시작일 기준 주차로 붙인다. */
  function pcWeekOf(r) {
    var w = PC_WEEK_CONFIRMED[String(r.key) + '|' + String(r.period_start)];
    if (w) { return w; }
    var st = pcIsoWed(r.period_start);
    return st ? pcWeekLabel(st) : '';
  }
  /* 컨텐츠 탭 — 월 탭 + 주차 탭 (사용자 16:25 요청). 주차는 시작일(수) 기준: 12.2(수)~ = 12월 1주차.
     주 귀속은 위 확정 표를 우선하고, 확정 안 된 기록은 영상 시작일이 속한 수~화 주로 둡니다. */
  var PC_WEEK_START = { 'singi|2026-11-28': '2026-12-02', 'singi|2026-11-21': '2026-11-25', 'mihok|2026-11-22': '2026-11-25', 'mihok|2026-11-29': '2026-12-02', 'yosin|2026-11-18': '2026-11-18', 'gyegye|2026-11-18': '2026-11-18', 'singi|2026-12-05': '2026-12-09' };
  function pcIsoWed(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) { return ''; }
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return new Date(d.getTime() - ((d.getUTCDay() - 3 + 7) % 7) * 86400000).toISOString().slice(0, 10);
  }
  function pcWeekStartOf(r) { return PC_WEEK_START[String(r.key) + '|' + String(r.period_start)] || pcIsoWed(r.period_start); }
  function pcWeekNo(startIso) { return Math.ceil(Number(startIso.slice(8, 10)) / 7); }
  function pcWeekList() {
    var seen = {}, out = [];
    PC.runs.forEach(function (r) { var w = pcWeekStartOf(r); if (w && !seen[w]) { seen[w] = 1; out.push(w); } });
    var t = pcIsoWed(new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10));
    if (t && !seen[t]) { out.push(t); }
    return out.sort();
  }
  function pcSelWeek() {
    var ws = pcWeekList();
    if (PC.week && ws.indexOf(PC.week) >= 0) { return PC.week; }
    var withRec = ws.filter(function (w) { return PC.runs.some(function (r) { return pcWeekStartOf(r) === w; }); });
    return withRec.length ? withRec[withRec.length - 1] : (ws[ws.length - 1] || '');
  }
  function pcRunFor(key) {
    var w = pcSelWeek();
    return pcRunsOf(key).filter(function (r) { return pcWeekStartOf(r) === w; })[0] || null;
  }
  function pcTabsHtml() {
    var ws = pcWeekList(); if (!ws.length) { return ''; }
    var sel = pcSelWeek(), selM = sel.slice(5, 7), months = [];
    ws.forEach(function (w) { var m = w.slice(5, 7); if (months.indexOf(m) < 0) { months.push(m); } });
    var f = function (iso) { return Number(iso.slice(5, 7)) + '.' + Number(iso.slice(8, 10)); };
    var html = '<div class="pc__mtabs" role="tablist" aria-label="월">' + months.map(function (m) {
      return '<button type="button" class="pc__mtab' + (m === selM ? ' is-on' : '') + '" role="tab" aria-selected="' + (m === selM ? 'true' : 'false') + '" data-pc-month="' + m + '">' + Number(m) + '월</button>';
    }).join('') + '</div><div class="pc__wtabs" role="tablist" aria-label="주차">' + ws.filter(function (w) { return w.slice(5, 7) === selM; }).map(function (w) {
      var e = new Date(Date.UTC(+w.slice(0, 4), +w.slice(5, 7) - 1, +w.slice(8, 10)) + 6 * 86400000).toISOString().slice(0, 10);
      return '<button type="button" class="pc__wtab' + (w === sel ? ' is-on' : '') + '" role="tab" aria-selected="' + (w === sel ? 'true' : 'false') + '" data-pc-week="' + w + '">' + pcWeekNo(w) + '주차<small>' + f(w) + '~' + f(e) + '</small></button>';
    }).join('') + '</div>';
    return html;
  }
  function pcRunLabel(r) {
    var w = pcWeekOf(r);
    if (!w) { return pcPeriod(r); }
    return String(pcIsoWed(r.period_start)) === String(r.period_start) ? w : w + ' (영상 ' + pcPeriod(r) + ')';
  }

  function pcSummary(def, r) {
    var w = pcWeekOf(r);
    var sameAsWeek = w && String(pcIsoWed(r.period_start)) === String(r.period_start);
    var parts = [w ? (sameAsWeek ? w : w + ' · 영상 표기 ' + pcPeriod(r)) : pcPeriod(r)];
    if (r.best_stage && r.best_score) { parts.push(r.best_stage + '단계 ' + fmtNum(r.best_score) + '점'); }
    if (r.clan_rank) { parts.push('문파 ' + r.clan_rank + '위'); }
    var who = '참여 ' + (r.total || 0) + '명';
    if (def.split && r.direct != null && r.split != null) { who += ' (직접 ' + r.direct + ' · 분신 ' + r.split + ')'; }
    parts.push(who);
    return parts.join(' · ');
  }

  function pcTable(def, run, rows) {
    var f = PC.filter[def.key] || 'all';
    var list = rows.filter(function (x) { return f === 'all' || x.type === (f === 'direct' ? 'direct' : 'split'); });
    var fmtVal = function (x) {
      if (x.value == null) { return '–'; }
      return x.kind === 'pct' ? String(x.value) + '%' : fmtNum(x.value);
    };
    var html = '';
    if (def.split) {
      html += '<div class="pc__chips" role="group" aria-label="참여 방식">' +
        [['all', '전체'], ['direct', '직접 참여'], ['split', '분신 참여']].map(function (c) {
          return '<button type="button" class="pc__chip' + (f === c[0] ? ' is-on' : '') + '" data-pc-filter="' + def.key + '" data-v="' + c[0] + '">' + c[1] + '</button>';
        }).join('') + '</div>';
    }
    html += '<div class="pc__tablewrap"><table class="pc__table"><thead><tr><th>순위</th><th>문파원</th>' +
      (def.split ? '<th>참여 방식</th>' : '') + '<th>' + def.valueLabel + '</th></tr></thead><tbody>';
    list.forEach(function (x) {
      html += '<tr><td>' + x.rank + '</td><td>' + esc(x.name) +
        '</td>' +
        (def.split ? '<td>' + (x.type === 'direct' ? '직접' : x.type === 'split' ? '분신' : '–') + '</td>' : '') +
        '<td>' + fmtVal(x) + '</td></tr>';
    });
    html += '</tbody></table></div>';
    var missing = (run.total || 0) - rows.length;
    if (missing > 0) { html += '<p class="pc__note">참여 ' + run.total + '명 중 ' + rows.length + '명만 기록돼 있어요.</p>'; }
    if (def.key === 'yosin' || def.key === 'gyegye') { html += '<p class="pc__note">최고 기록을 달성한 회차의 참여자만 표시돼요.</p>'; }
    return html;
  }



  /* ── 만귀비경 품앗이 (v635, 준형님 지시 12/17 · 오즈 총괄) ──
     한 사람이 파티를 만들면 다른 문파원이 신청하고, 파티장이 신청자의 티켓 여부를 보고 받습니다.
     4명 파티, 매일 한 번, 매일 05시에 새로 시작합니다(서버가 날짜 계산). */
  var MG = { status: 'idle', day: '', today: '', me: '', parties: [], open: false, busy: false, err: '', ticket: false, grade: null, view: 'list', joinParty: null };
  var MG_GRADE = [['normal', '일반'], ['rare', '희귀'], ['legend', '전설']];
  function mgGradeName(g) {
    var f = MG_GRADE.filter(function (x) { return x[0] === g; })[0];
    return f ? f[1] : '';
  }
  function mgGradeIcon(g, ready) {
    if (!g) { return '<span class="mg-ticket' + (ready ? ' is-on' : '') + '">' + (ready ? '티켓 준비' : '티켓 없음') + '</span>'; }
    return '<span class="mg-grade mg-grade--' + esc(g) + '"><img src="./assets/ticket/' + esc(g) + '.webp" alt="" loading="lazy">' +
      esc(mgGradeName(g)) + '</span>';
  }
  function mgJoinTarget() {
    return MG.parties.filter(function (x) { return x.id === MG.joinParty; })[0] || null;
  }
  function mgGradePick(area) {
    var lock = area === 'join' ? (mgJoinTarget() || {}).host_grade : null;
    return MG_GRADE.map(function (g) {
      var on = lock ? (g[0] === lock) : (MG.grade === g[0]);
      return '<label class="mg-gpick' + (lock && g[0] !== lock ? ' is-off' : '') + '"><input type="radio" name="mg-grade-' + area + '" data-mg-grade="' + g[0] + '"' +
        (on ? ' checked' : '') + (lock && g[0] !== lock ? ' disabled' : '') + '><img src="./assets/ticket/' + g[0] + '.webp" alt="" loading="lazy">' + g[1] + '</label>';
    }).join('');
  }
  function mgLoad(force) {
    if (!isLive()) { MG.status = 'local'; return; }
    if (!force && (MG.status === 'loading' || MG.status === 'ok')) { return; }
    MG.status = 'loading';
    DB.mgList().then(function (res) {
      MG.day = (res && res.day) || '';
      MG.today = (res && res.today) || '';
      MG.me = (res && res.me) || '';
      MG.parties = (res && res.parties) || [];
      MG.status = 'ok';
      mgRerender();
    }).catch(function (err) {
      MG.status = (err && (err.code === 'PGRST202' || err.status === 404)) ? 'none' : 'error';
      mgRerender();
    });
  }
  function mgDayLabel() {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(MG.day || '');
    return m ? (Number(m[2]) + '월 ' + Number(m[3]) + '일') : '오늘';
  }
  function mgMyParty() {
    return MG.parties.filter(function (p) {
      return p.host_id === MG.me || (p.accepted || []).some(function (a) { return a.member_id === MG.me; });
    })[0] || null;
  }
  function mgMyApp() {
    var found = null;
    MG.parties.forEach(function (p) {
      (p.pending || []).forEach(function (a) { if (a.member_id === MG.me) { found = { party: p, app: a }; } });
    });
    return found;
  }
  function mgSectionHtml() {
    var sub, people = 0, ok = false;
    if (!isLive()) { sub = '문파원으로 로그인하면 신청할 수 있어요'; }
    else if (MG.status === 'loading' || MG.status === 'idle') { sub = '명단을 불러오는 중이에요…'; }
    else if (MG.status === 'none') { sub = '품앗이 명단은 준비 중이에요'; }
    else if (MG.status === 'error') { sub = '명단을 불러오지 못했어요'; }
    else {
      ok = true;
      MG.parties.forEach(function (p) { people += 1 + (p.accepted || []).length; });
      sub = mgDayLabel() + ' · 파티 ' + MG.parties.length + '개 · 참여 ' + people + '명';
    }
    var mine = mgMyParty() || (mgMyApp() ? mgMyApp().party : null);
    /* v980 — 미리보기(html.ui2 전용): 「만귀비경」 구역 머리 + 「오늘의 만귀파티」 카드 + 내 만귀파티 + 열린 파티 목록.
       일반 화면(OFF)은 v979 그대로입니다. */
    if (S.ui2) { return mgSectionUi2Html(ok, sub, people); }
    return '<section class="section" id="sec-mg" aria-labelledby="mg-title">' +
      '<div class="section__head"><h3 class="section__title" id="mg-title">품앗이 파티</h3>' +
      '<span class="section__hadd"></span></div>' +
      '<button type="button" class="mg-card" data-mg-open="1">' +
      '<span class="mg-card__t">오늘 품앗이</span>' +
      '<span class="mg-card__s">' + esc(sub) + '</span>' +
      '<span class="mg-card__tag">' + (mine ? '참여 중인 파티 있음' : '파티 보기 · 만들기') + '</span>' +
      '</button></section>';
  }
  /* v980 — 미리보기(html.ui2 전용) 만귀비경 탭: 새 DB 호출·규칙 없이 기존 MG 상태와 위임 handler
     (data-mg-open · data-mg-new · data-mg-openjoin → #mg-modal)만 씁니다. */
  function mgSectionUi2Html(ok, sub, people) {
    var myP = mgMyParty();
    var html = '<section class="section mg-tab" id="sec-mg" aria-labelledby="mg-title">' +
      '<div class="section__head mg-tab__head"><h3 class="section__title" id="mg-title">만귀비경</h3>' +
      '<span class="section__hadd"><span class="mg-tab__day">' + esc(mgDayLabel()) + '</span></span></div>' +
      '<div class="mg-tab__card">' +
        '<p class="mg-tab__ct">오늘의 만귀파티</p>' +
        '<p class="mg-tab__sum">' + (ok ? (MG.parties.length ? ('파티 ' + MG.parties.length + '개 · 참여 ' + people + '명') : '아직 열린 파티가 없어요') : esc(sub)) + '</p>' +
        '<p class="mg-tab__note">4명이 한 파티 · 하루 한 번 · 매일 오전 5시에 새로 시작해요</p>' +
        '<div class="mg-tab__btns">' +
          '<button type="button" class="mg-tab__btn" data-mg-open="1">파티 보기</button>' +
          '<button type="button" class="mg-tab__btn mg-tab__btn--primary" data-mg-new="1">파티 만들기</button>' +
        '</div>' +
      '</div>';
    if (ok && myP) {
      var acc = myP.accepted || [];
      var pend = myP.pending || [];
      var total = 1 + acc.length;
      var mem = [{ n: myP.host_name || '문파원', u: !!myP.host_used }].concat(acc.map(function (a) {
        return { n: a.nickname || '문파원', u: !!a.ticket_used };
      }));
      var used = mem.filter(function (x) { return x.u; }).length;
      var dep = myP.depart_date
        ? (myP.depart_date === MG.today ? '오늘' : (myP.depart_date > MG.today ? '내일' : myP.depart_date))
        : '미정';
      html += '<button type="button" class="mg-tab__mine" data-mg-open="1" aria-label="내 만귀파티 보기">' +
        '<span class="mg-tab__mine-top"><span class="mg-tab__mine-t">내 만귀파티</span>' +
        '<span class="mg-tab__mine-n">' + total + '/4명' + (pend.length ? ' · 신청 대기 ' + pend.length + '명' : '') + '</span></span>' +
        '<span class="mg-tab__mine-p">' + esc(myP.host_name || '문파원') + ' 파티' + (myP.done ? ' · 완료' : '') + '</span>' +
        '<span class="mg-tab__mine-m">티켓 ' + used + '/' + total + ' 사용 · 출발일 ' + esc(dep) + '</span>' +
        '<span class="mg-tab__chips">' + mem.map(function (x) {
          return '<span class="mg-tab__chip' + (x.u ? ' is-used' : '') + '">' + (x.u ? '✓ ' : '') + esc(x.n) + '</span>';
        }).join('') + '</span></button>';
    }
    if (ok) {
      if (!MG.parties.length) {
        html += '<p class="mg-tab__empty">아직 열린 파티가 없어요. 첫 파티를 만들어 보세요.</p>';
      } else {
        html += '<div class="mg-tab__list"><div class="mg-tab__list-h"><span>열린 파티</span><span class="mg-tab__list-n">' + MG.parties.length + '개</span></div>' +
          MG.parties.map(function (p) {
            var acc2 = p.accepted || [];
            var pend2 = p.pending || [];
            var n = 1 + acc2.length;
            var iAmHost = p.host_id === MG.me;
            var iAmIn = iAmHost || acc2.some(function (a) { return a.member_id === MG.me; });
            var wait = pend2.some(function (a) { return a.member_id === MG.me; });
            var act;
            if (iAmIn) { act = '<span class="mg-tab__state is-in">' + (iAmHost ? '내 파티' : '참여 중') + '</span>'; }
            else if (wait) { act = '<span class="mg-tab__state">신청함</span>'; }
            else if (n >= 4) { act = '<span class="mg-tab__state">4/4명</span>'; }
            else { act = '<button type="button" class="mg-tab__join" data-mg-openjoin="' + esc(p.id) + '">신청</button>'; }
            return '<div class="mg-tab__row' + (iAmIn ? ' is-mine' : '') + '">' +
              '<span class="mg-tab__who"><b>' + esc(p.host_name || '문파원') + '</b>' + (iAmHost ? ' <small>파티장</small>' : '') + '</span>' +
              mgGradeIcon(p.host_grade, p.host_ticket) +
              '<span class="mg-tab__cnt">' + n + '/4명</span>' + act + '</div>';
          }).join('') + '</div>';
      }
    }
    html += '</section>';
    return html;
  }
  function mgTomorrow() {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(MG.today || '');
    if (!m) { return ''; }
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) + 86400000);
    return d.toISOString().slice(0, 10);
  }
  /* v839 (준형님 12/22): 파티장이 「티켓 4개 다 사용됨」으로 표시하면 ① 품앗이 파티가 끝났는지
     ② 목록에서 지울지 묻고, 둘 다 확인했을 때만 지웁니다. 확인 없이 자동으로 지우지 않습니다. */
  function mgUsedCount(p) {
    var n = (p && p.host_used) ? 1 : 0;
    ((p && p.accepted) || []).forEach(function (a) { if (a.ticket_used) { n += 1; } });
    return n;
  }
  function mgAllUsed(p) {
    if (!p) { return false; }
    return (1 + ((p.accepted || []).length)) >= 4 && mgUsedCount(p) >= 4;
  }
  function mgAskClose(pid) {
    var fin = window.confirm('품앗이 파티가 끝났나요?\n\n확인을 누르면 「티켓 4개 사용됨」으로 표시합니다.');
    if (!fin) { return Promise.resolve(); }
    var del = window.confirm('이 파티를 목록에서 지울까요?\n\n취소를 누르면 목록에 그대로 남습니다.');
    if (!del) { return Promise.resolve(); }
    return DB.mgCancel(pid);
  }
  function mgPartyHtml(p) {
    var accepted = p.accepted || [];
    var pending = p.pending || [];
    var isHost = p.host_id === MG.me;
    var mineAccepted = accepted.some(function (a) { return a.member_id === MG.me; });
    var iAmIn = isHost || mineAccepted;
    var slots = 4 - (1 + accepted.length);
    var html = '<div class="mg-party' + (p.done ? ' is-done' : '') + '">' +
      '<div class="mg-party__head">' +
      '<span class="mg-party__no">' + esc(p.host_name || '문파원') + ' 파티</span>' +
      '<span class="mg-party__meta">' + (1 + accepted.length) + '/4명' + (p.done ? ' · 완료' : (mgAllUsed(p) ? ' · 티켓 4개 사용됨' : '')) + '</span>' +
      (iAmIn ? '<button type="button" class="mg-btn mg-btn--sm' + (p.done ? ' is-on' : '') + '" data-mg-done="' + esc(p.id) + '" data-mg-done-val="' + (p.done ? '0' : '1') + '">' + (p.done ? '완료 취소' : '완료 체크') + '</button>' : '') +
      '</div>';
    html += '<div class="mg-rows">' +
      '<div class="mg-row is-me"><span class="mg-row__name">' + esc(p.host_name || '문파원') + ' <small>파티장</small></span>' +
      mgGradeIcon(p.host_grade, p.host_ticket) +
      (isHost
        ? '<button type="button" class="mg-used' + (p.host_used ? ' is-on' : '') + '" data-mg-used="' + esc(p.id) + '" data-mg-used-m="' + esc(p.host_id) + '" data-mg-used-val="' + (p.host_used ? '0' : '1') + '">' + (p.host_used ? '티켓 사용함' : '티켓 사용 체크') + '</button>'
        : (p.host_used ? '<span class="mg-used is-on">티켓 사용함</span>' : '')) + '</div>';
    accepted.forEach(function (a) {
      var meRow = a.member_id === MG.me;
      html += '<div class="mg-row' + (meRow ? ' is-me' : '') + '"><span class="mg-row__name">' + esc(a.nickname || '문파원') + '</span>' +
        mgGradeIcon(a.ticket_grade, a.ticket_ready) +
        (isHost
          ? '<button type="button" class="mg-used' + (a.ticket_used ? ' is-on' : '') + '" data-mg-used="' + esc(p.id) + '" data-mg-used-m="' + esc(a.member_id) + '" data-mg-used-val="' + (a.ticket_used ? '0' : '1') + '">' + (a.ticket_used ? '티켓 사용함' : '티켓 사용 체크') + '</button>'
          : (a.ticket_used ? '<span class="mg-used is-on">티켓 사용함</span>' : '')) + '</div>';
    });
    html += '</div>';
    if (pending.length) {
      html += '<div class="mg-pending"><div class="mg-pending__t">신청대기 ' + pending.length + '명</div>';
      pending.forEach(function (a) {
        html += '<div class="mg-row"><span class="mg-row__name">' + esc(a.nickname || '문파원') + '</span>' +
          mgGradeIcon(a.ticket_grade, a.ticket_ready) +
          (isHost
            ? '<button type="button" class="mg-btn mg-btn--sm" data-mg-accept="' + esc(a.app_id) + '" data-mg-accept-val="1">받기</button>' +
              '<button type="button" class="mg-btn mg-btn--sm mg-btn--ghost" data-mg-accept="' + esc(a.app_id) + '" data-mg-accept-val="0">거절</button>'
            : '') +
          '</div>';
      });
      html += '</div>';
    }
    if (!iAmIn && slots > 0) {
      var myApp = pending.filter(function (a) { return a.member_id === MG.me; })[0];
      html += '<div class="mg-join">' +
        (myApp
          ? '<span class="mg-join__wait">신청함 · 파티장 확인을 기다려요</span>' +
            '<button type="button" class="mg-btn mg-btn--sm mg-btn--ghost" data-mg-cancel="' + esc(p.id) + '">신청 취소</button>'
          : '<button type="button" class="mg-btn mg-btn--sm" data-mg-openjoin="' + esc(p.id) + '">이 파티에 신청</button>') +
        '</div>';
    }
    var full = (1 + accepted.length) >= 4;
    if (p.depart_date) {
      html += '<div class="mg-depart">출발일 ' + esc(p.depart_date === MG.today ? '오늘' : (p.depart_date > MG.today ? '내일' : p.depart_date)) + '</div>';
    } else if (full) {
      html += '<div class="mg-depart mg-depart--pick">' +
        (isHost
          ? '<span class="mg-depart__t">네 명이 모였어요. 출발일을 정해 주세요.</span>' +
            '<button type="button" class="mg-btn mg-btn--sm" data-mg-depart="' + esc(p.id) + '" data-mg-depart-val="' + esc(MG.today) + '">오늘 출발</button>' +
            '<button type="button" class="mg-btn mg-btn--sm" data-mg-depart="' + esc(p.id) + '" data-mg-depart-val="' + esc(mgTomorrow()) + '">내일 출발</button>'
          : '<span class="mg-depart__t">네 명이 모였어요. 파티장이 출발일을 정합니다.</span>') +
        '</div>';
    }
    if (isHost) {
      html += '<div class="mg-join"><button type="button" class="mg-btn mg-btn--sm mg-btn--ghost" data-mg-cancel="' + esc(p.id) + '">파티 없애기</button></div>';
    }
    html += '</div>';
    return html;
  }
  function mgModalHtml() {
    if (!MG.open) { return ''; }
    var html = '<div class="pc__backdrop" data-mg-close="1"></div>' +
      '<div class="pc__dialog" role="dialog" aria-modal="true" aria-labelledby="mg-modal-title">';
    if (!isLive()) {
      html += '<div class="pc__dhead"><h3 class="pc__dtitle" id="mg-modal-title">만귀비경 품앗이</h3>' +
        '<button type="button" class="pc__dclose" data-mg-close="1">닫기</button></div>' +
        '<p class="pc__note">체험 모드에서는 신청할 수 없어요. 문파원으로 로그인해 주세요.</p></div>';
      return html;
    }
    if (MG.view === 'create') {
      html += '<div class="pc__dhead"><h3 class="pc__dtitle" id="mg-modal-title">파티 만들기</h3>' +
        '<button type="button" class="pc__dclose" data-mg-close="1">닫기</button></div>' +
        '<p class="pc__dsum">내 티켓 등급을 고르고 티켓이 있음을 체크하면 파티를 만들 수 있어요.</p>' +
        '<div class="mg-grades">' + mgGradePick('create') +
        '<label class="mg-check"><input type="checkbox" data-mg-ticket="create"' + (MG.ticket ? ' checked' : '') + '> 내 티켓 있음</label></div>' +
        '<p class="mg-hint">' + (MG.grade && MG.ticket ? '이 티켓으로 파티를 만들 수 있어요.' : '티켓 등급을 고르고 내 티켓을 체크해야 만들 수 있어요.') + '</p>' +
        '<div class="mg-actions">' +
        '<button type="button" class="mg-btn mg-btn--ghost" data-mg-back="1">뒤로</button>' +
        '<button type="button" class="mg-btn" data-mg-create="1"' + (MG.grade && MG.ticket ? '' : ' disabled') + '>파티 만들기</button></div>';
      if (MG.err) { html += '<p class="pc__note mg-err">' + esc(MG.err) + '</p>'; }
      html += '</div>';
      return html;
    }
    if (MG.view === 'join') {
      var jp = MG.parties.filter(function (x) { return x.id === MG.joinParty; })[0];
      if (!jp) { MG.view = 'list'; MG.joinParty = null; return mgModalHtml(); }
      var jAcc = jp.accepted || [];
      html += '<div class="pc__dhead"><h3 class="pc__dtitle" id="mg-modal-title">' + esc(jp.host_name || '문파원') + ' 파티에 신청</h3>' +
        '<button type="button" class="pc__dclose" data-mg-close="1">닫기</button></div>' +
        '<p class="pc__dsum">' + (1 + jAcc.length) + '/4명 · ' + (jp.host_grade ? '같은 등급 티켓이 있으면 신청할 수 있어요.' : '내 티켓 등급을 고르고 티켓이 있음을 체크해야 신청할 수 있어요.') + '</p>' +
        '<div class="mg-rows">' +
        '<div class="mg-row"><span class="mg-row__name">' + esc(jp.host_name || '문파원') + ' <small>파티장</small></span>' + mgGradeIcon(jp.host_grade, jp.host_ticket) + '</div>';
      jAcc.forEach(function (a) {
        html += '<div class="mg-row"><span class="mg-row__name">' + esc(a.nickname || '문파원') + '</span>' + mgGradeIcon(a.ticket_grade, a.ticket_ready) + '</div>';
      });
      html += '</div><div class="mg-grades">' + mgGradePick('join') +
        '<label class="mg-check"><input type="checkbox" data-mg-ticket="join"' + (MG.ticket ? ' checked' : '') + '> 내 티켓 있음</label></div>' +
        '<p class="mg-hint">' + (jp.host_grade ? ('이 파티는 ' + mgGradeName(jp.host_grade) + ' 티켓 파티예요. 같은 등급 티켓이 있어야 신청할 수 있어요.') : '티켓 등급을 고르고 티켓이 있음을 체크해야 신청할 수 있어요.') + '</p>' +
        '<div class="mg-actions">' +
        '<button type="button" class="mg-btn mg-btn--ghost" data-mg-back="1">뒤로</button>' +
        '<button type="button" class="mg-btn" data-mg-join="' + esc(jp.id) + '"' + (MG.grade && MG.ticket ? '' : ' disabled') + '>이 파티에 신청</button></div>';
      if (MG.err) { html += '<p class="pc__note mg-err">' + esc(MG.err) + '</p>'; }
      html += '</div>';
      return html;
    }
    /* 목록 화면 */
    var mine = mgMyParty();
    var app = mgMyApp();
    html += '<div class="pc__dhead"><h3 class="pc__dtitle" id="mg-modal-title">만귀비경 품앗이</h3>' +
      '<button type="button" class="pc__dclose" data-mg-close="1">닫기</button></div>' +
      '<p class="pc__dsum">' + esc(mgDayLabel()) + ' · 파티 ' + MG.parties.length + '개 · 4명이 한 파티</p>';
    if (!mine && !app) {
      html += '<div class="mg-actions"><button type="button" class="mg-btn" data-mg-new="1">파티 만들기</button></div>';
    }
    if (!MG.parties.length) {
      html += '<p class="pc__note">아직 열린 파티가 없어요. 첫 파티를 만들어 보세요.</p>';
    } else {
      MG.parties.forEach(function (p) { html += mgPartyHtml(p); });
    }
    if (MG.err) { html += '<p class="pc__note mg-err">' + esc(MG.err) + '</p>'; }
    html += '</div>';
    return html;
  }

  function mgModalUpdate() {
    var el = document.getElementById('mg-modal');
    var html = mgModalHtml();
    if (!html) {
      if (el) { el.parentNode.removeChild(el); }
      pcModalSyncLock();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'mg-modal';
      document.body.appendChild(el);
    }
    el.innerHTML = html;
    document.body.classList.add('is-pc-modal');
    wireMgModal();
  }
  /* v740 (준형님 12/19, 오둥이 합의 B안): 홈 마이홈 카드 아래 만귀비경 파티 현황 카드.
     파티가 있을 때만 그리고, 티켓은 사람별 사용 여부(✓)와 「티켓 n/4 사용」이 항상 같이 움직입니다. */
  /* 준형님 12/19 14:18: 카드는 파티장·수락된 파티원에게만. 신청 대기자와 남의 파티는 홈에 뜨지 않습니다. */
  function mgHomeMyParties() {
    return (MG.parties || []).filter(function (p) {
      return p.host_id === MG.me || (p.accepted || []).some(function (a) { return a.member_id === MG.me; });
    });
  }
  function mgHomeParty() {
    return mgHomeMyParties()[0] || null;
  }
  function mgHomeCardInner() {
    if (!isLive() || MG.status !== 'ok') { return ''; }
    var p = mgHomeParty();
    if (!p) { return ''; }
    var acc = p.accepted || [];
    var pend = p.pending || [];
    var total = 1 + acc.length;
    var people = [{ n: p.host_name || '문파원', u: !!p.host_used }].concat(acc.map(function (a) {
      return { n: a.nickname || '문파원', u: !!a.ticket_used };
    }));
    var used = people.filter(function (x) { return x.u; }).length;
    var dep = p.depart_date
      ? (p.depart_date === MG.today ? '오늘' : (p.depart_date > MG.today ? '내일' : p.depart_date))
      : '미정';
    var extra = mgHomeMyParties().length - 1;
    /* 준형님 12/19 14:24: 이름에 테두리 상자를 두지 않고, 티켓을 쓴 사람만 배경을 채우고 ✓를 붙입니다. */
    var chips = people.map(function (x) {
      return '<span class="mg-home__who' + (x.u ? ' is-used' : '') + '">' + (x.u ? '✓ ' : '') + esc(x.n) + '</span>';
    }).join('');
    return '<button type="button" class="mg-home" id="mg-home-btn" aria-label="' + (S.ui2 ? '만귀파티 현황 보기' : '만귀비경 파티 현황 보기') + '">' +
      '<span class="mg-home__top"><span class="mg-home__t">' + (S.ui2 ? '만귀파티' : '만귀비경 파티') + '</span>' +
      '<span class="mg-home__n">' + total + '/4명' + (pend.length ? ' · 신청 대기 ' + pend.length + '명' : '') +
      (extra > 0 ? ' · 외 ' + extra + '개' : '') + '</span></span>' +
      '<span class="mg-home__party">' + esc(p.host_name || '문파원') + ' 파티</span>' +
      '<span class="mg-home__meta">티켓 ' + used + '/' + total + ' 사용 · 출발일 ' + esc(dep) + '</span>' +
      '<span class="mg-home__people">' + chips + '</span></button>';
  }
  function mgHomeCardPaint() {
    var el = $('#mg-home');
    if (!el) { return; }
    el.innerHTML = mgHomeCardInner();
    var b = $('#mg-home-btn');
    if (b) { b.addEventListener('click', function () { MG.open = true; mgLoad(); mgModalUpdate(); }); }
  }
  function mgRerender() {
    var el = $('#sec-mg');
    if (el) {
      var tmp = document.createElement('div');
      tmp.innerHTML = mgSectionHtml();
      el.parentNode.replaceChild(tmp.firstChild, el);
      wireMgSection();
    }
    mgModalUpdate();
    updateMhCardSummary();
    mgHomeCardPaint();
  }
  function mgAct(promise) {
    MG.busy = true;
    MG.err = '';
    promise.then(function () {
      MG.busy = false;
      MG.status = 'idle';
      MG.view = 'list';
      MG.joinParty = null;
      mgLoad(true);
    }).catch(function (err) {
      MG.busy = false;
      MG.err = (err && (err.message || err.error_description)) || '처리하지 못했어요.';
      mgModalUpdate();
    });
  }
  function mgTicketVal(root) {
    var cb = root ? $('[data-mg-myticket]', root) : null;
    return cb ? !!cb.checked : !!MG.ticket;
  }
  function wireMgSection() {
    var root = $('#sec-mg');
    if (!root) { return; }
    $$('[data-mg-open]', root).forEach(function (b) {
      b.addEventListener('click', function () { MG.open = true; mgLoad(); mgModalUpdate(); });
    });
    /* v980 — 미리보기(html.ui2) 만귀비경 탭의 「파티 만들기」·「신청」: 모달(#mg-modal)의 같은 data 속성과 같은 동작 */
    $$('[data-mg-new]', root).forEach(function (b) {
      b.addEventListener('click', function () { MG.open = true; MG.view = 'create'; MG.err = ''; MG.grade = null; MG.ticket = false; mgModalUpdate(); });
    });
    $$('[data-mg-openjoin]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var pid = b.getAttribute('data-mg-openjoin');
        var p = MG.parties.filter(function (x) { return x.id === pid; })[0];
        MG.open = true; MG.view = 'join'; MG.joinParty = pid; MG.err = '';
        MG.grade = (p && p.host_grade) || null; MG.ticket = false;
        mgModalUpdate();
      });
    });
  }
  function wireMgModal() {
    var root = document.getElementById('mg-modal');
    if (!root) { return; }
    $$('[data-mg-close]', root).forEach(function (b) {
      b.addEventListener('click', function () { MG.open = false; MG.view = 'list'; MG.joinParty = null; mgModalUpdate(); });
    });
    $$('[data-mg-ticket]', root).forEach(function (cb) {
      cb.addEventListener('change', function () { MG.ticket = !!cb.checked; mgModalUpdate(); });
    });
    $$('[data-mg-grade]', root).forEach(function (r) {
      r.addEventListener('change', function () { if (r.checked) { MG.grade = r.getAttribute('data-mg-grade'); mgModalUpdate(); } });
    });
    var nw = $('[data-mg-new]', root);
    if (nw) { nw.addEventListener('click', function () { MG.view = 'create'; MG.err = ''; MG.grade = null; MG.ticket = false; mgModalUpdate(); }); }
    $$('[data-mg-openjoin]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var pid = b.getAttribute('data-mg-openjoin');
        var p = MG.parties.filter(function (x) { return x.id === pid; })[0];
        MG.view = 'join'; MG.joinParty = pid; MG.err = '';
        MG.grade = (p && p.host_grade) || null; MG.ticket = false;
        mgModalUpdate();
      });
    });
    $$('[data-mg-back]', root).forEach(function (b) {
      b.addEventListener('click', function () { MG.view = 'list'; MG.joinParty = null; MG.err = ''; mgModalUpdate(); });
    });
    var create = $('[data-mg-create]', root);
    if (create) { create.addEventListener('click', function () { mgAct(DB.mgCreate(mgTicketVal(root), MG.grade)); }); }
    $$('[data-mg-join]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var pid = b.getAttribute('data-mg-join');
        var p = MG.parties.filter(function (x) { return x.id === pid; })[0];
        mgAct(DB.mgJoin(pid, mgTicketVal(root), (p && p.host_grade) || MG.grade));
      });
    });
    $$('[data-mg-cancel]', root).forEach(function (b) {
      b.addEventListener('click', function () { mgAct(DB.mgCancel(b.getAttribute('data-mg-cancel'))); });
    });
    $$('[data-mg-accept]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        mgAct(DB.mgAccept(b.getAttribute('data-mg-accept'), b.getAttribute('data-mg-accept-val') === '1'));
      });
    });
    $$('[data-mg-ticket]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        mgAct(DB.mgTicket(b.getAttribute('data-mg-ticket'), b.getAttribute('data-mg-ticket-val') === '1', MG.grade));
      });
    });
    $$('[data-mg-used]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        var pid = b.getAttribute('data-mg-used');
        var mid = b.getAttribute('data-mg-used-m');
        var used = b.getAttribute('data-mg-used-val') === '1';
        var p = (MG.parties || []).filter(function (x) { return x.id === pid; })[0];
        var isHost = !!(p && p.host_id === MG.me);
        /* v839: 이번 체크로 4명 전원 사용이 되는지 먼저 계산합니다. */
        var willAll = false;
        if (p && used) {
          var acc = p.accepted || [];
          var total = 1 + acc.length;
          var usedAfter;
          if (mid === p.host_id) {
            usedAfter = 1 + acc.filter(function (a) { return a.ticket_used; }).length;
          } else {
            usedAfter = (p.host_used ? 1 : 0) + acc.filter(function (a) { return a.member_id === mid ? used : a.ticket_used; }).length;
          }
          willAll = total >= 4 && usedAfter >= 4;
        }
        var work = DB.mgUsed(pid, mid, used);
        if (willAll && isHost) { mgAct(work.then(function () { return mgAskClose(pid); })); }
        else { mgAct(work); }
      });
    });
    $$('[data-mg-depart]', root).forEach(function (b) {
      b.addEventListener('click', function () { mgAct(DB.mgDepart(b.getAttribute('data-mg-depart'), b.getAttribute('data-mg-depart-val'))); });
    });
    $$('[data-mg-done]', root).forEach(function (b) {
      b.addEventListener('click', function () {
        mgAct(DB.mgPartyDone(b.getAttribute('data-mg-done'), b.getAttribute('data-mg-done-val') === '1'));
      });
    });
  }

  /* ── 숙제 칸 (v624, 준형님 지시 12/17) — 컨텐츠 화면 맨 위에 일일·주간 숙제 목록 ── */
  /* 숙제 칸 표시 스위치 — false 면 화면에서 숙제 칸이 통째로 빠집니다. 되살리려면 true 로 바꾸면 됩니다.
     숙제 데이터(js/homework-data.js)와 그리는 코드는 그대로 두었습니다. */
  var HW_ON = true;
  var HW_STORE = 'ym.hw.v1';
  /* v717 (준형님 12/18): 숙제 체크를 문파원마다 따로 저장합니다(같은 기기에서 닉네임별). */
  function hwStoreKey() {
    var nk = (typeof myNick === 'function') ? myNick() : '';
    return HW_STORE + (nk ? '.' + nk : '');
  }
  var HWS = { seg: 'daily', open: {} };
  function hwData() {
    return (typeof window !== 'undefined' && window.YM_HOMEWORK) || { daily: [], weekly: [], server: [] };
  }
  /* v750: 이름이 같은 항목(연단술 교환 5개)은 k 로 구분합니다. 화면에는 이름만 보입니다. */
  function hwItemKey(it) { return (it && it.k) ? it.k : (it && it.n) || ''; }
  function hwNow() { return new Date(Date.now() + 9 * 3600000); } /* KST 벽시계 */
  function hwPad2(n) { return (n < 10 ? '0' : '') + n; }
  function hwKeyOf(d) { return d.getUTCFullYear() + '-' + hwPad2(d.getUTCMonth() + 1) + '-' + hwPad2(d.getUTCDate()); }
  /* 매칭서버 주기 — 2026-12-30 05시에 한 번 초기화하고 2주마다 반복합니다(준형님 12/19).
     기준일은 그 2주 전 수요일인 2026-12-16 으로 잡아 계산합니다. */
  var HW_SERVER_ANCHOR = Date.UTC(2026, 11, 16);
  function hwPeriodKey(seg) {
    /* 일일은 매일 05시, 주간은 매주 수요일 05시, 매칭서버는 2주마다 수요일 05시에 새로 시작합니다. */
    var d = hwNow();
    d.setUTCHours(d.getUTCHours() - 5);
    if (seg === 'daily') { return hwKeyOf(d); }
    var back = (d.getUTCDay() - 3 + 7) % 7;
    var wed = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - back * 86400000);
    if (seg !== 'server') { return hwKeyOf(wed); }
    var weeks = Math.floor((wed.getTime() - HW_SERVER_ANCHOR) / (7 * 86400000));
    if (weeks % 2 !== 0) { weeks -= 1; }
    return hwKeyOf(new Date(HW_SERVER_ANCHOR + weeks * 7 * 86400000));
  }
  /* 이번 주기가 끝나고 체크가 비워지는 시각(KST 벽시계) */
  function hwNextReset(seg) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hwPeriodKey(seg));
    if (!m) { return null; }
    var span = seg === 'daily' ? 1 : (seg === 'server' ? 14 : 7);
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) + span * 86400000 + 5 * 3600000);
  }
  function hwResetLabel(seg) {
    var d = hwNextReset(seg);
    if (!d) { return ''; }
    var wd = ['일', '월', '화', '수', '목', '금', '토'][d.getUTCDay()];
    return '다음 초기화 ' + (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일(' + wd + ') 05:00';
  }
  /* 서버가 예전 형식(0 없는 날짜)으로 저장한 값과도 맞물리도록 숫자로 비교합니다. */
  function hwNormKey(v) {
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(v || ''));
    return m ? (+m[1]) + '-' + (+m[2]) + '-' + (+m[3]) : String(v || '');
  }
  function hwLoad() {
    var st = { daily: { key: '', done: {} }, weekly: { key: '', done: {} }, server: { key: '', done: {} } };
    try {
      var raw = window.localStorage.getItem(hwStoreKey());
      if (raw) {
        var o = JSON.parse(raw);
        ['daily', 'weekly', 'server'].forEach(function (k) {
          if (o && o[k] && typeof o[k] === 'object') {
            st[k] = { key: String(o[k].key || ''), done: o[k].done || {} };
          }
        });
      }
    } catch (e) { /* 저장소를 못 쓰면 체크 없이 보여 줍니다 */ }
    ['daily', 'weekly', 'server'].forEach(function (k) {
      var cur = hwPeriodKey(k);
      if (st[k].key !== cur) { st[k] = { key: cur, done: {} }; }
    });
    return st;
  }
  /* v724 (준형님 12/19): 체크를 서버에 저장해 다른 기기에서도 보이게 합니다. */
  var HW_SYNC = { loaded: false, loading: false, fail: 0 };
  function hwSyncLoad(force) {
    if (!isLive() || !window.YM_DB || !window.YM_DB.homeworkState) { return; }
    if (HW_SYNC.loading || (HW_SYNC.loaded && !force)) { return; }
    HW_SYNC.loading = true;
    window.YM_DB.homeworkState().then(function (rows) {
      HW_SYNC.loading = false;
      HW_SYNC.loaded = true;
      HW_SYNC.fail = 0;
      var st = hwLoad();
      var changed = false;
      (rows || []).forEach(function (r) {
        if (!r || !st[r.seg]) { return; }
        if (hwNormKey(r.period) !== hwNormKey(st[r.seg].key)) { return; }
        if (r.on && !st[r.seg].done[r.item]) { st[r.seg].done[r.item] = 1; changed = true; }
        if (!r.on && st[r.seg].done[r.item]) { delete st[r.seg].done[r.item]; changed = true; }
      });
      if (changed) { hwSave(st); hwRerender(); }
    }).catch(function () { HW_SYNC.loading = false; HW_SYNC.fail += 1; });
  }
  function hwSyncPush(seg, period, item, on) {
    if (!isLive() || !window.YM_DB || !window.YM_DB.homeworkSet) { return; }
    window.YM_DB.homeworkSet(seg, period, item, on).catch(function () {
      /* 한 번 실패하면 3초 뒤 다시 한 번 보냅니다. */
      window.setTimeout(function () {
        try { window.YM_DB.homeworkSet(seg, period, item, on).catch(function () { }); } catch (e) { }
      }, 3000);
    });
  }
  function hwSave(st) {
    try { window.localStorage.setItem(hwStoreKey(), JSON.stringify(st)); } catch (e) { /* 무시 */ }
  }
  /* 12/22 준형님: 「주황아이콘 단각교환 · 엽전아이콘 엽전」 — 아이템 아이콘은 구분 라벨 뒤, 이름 바로 앞. */
  function hwNameHtml(it) {
    var ic = it.ic2 ? '<img class="hw__ic hw__ic2" src="' + esc(it.ic2) + '" alt="" width="18" height="18">' : '';
    var n = String(it.n || '');
    if (!ic) { return esc(n); }
    var k = n.indexOf(' · ');
    if (k >= 0) { return esc(n.slice(0, k + 3)) + ic + esc(n.slice(k + 3)); }
    /* 12/22 준형님: 「연단술 요혼석 교환」처럼 구분 낱말이 앞에 붙은 줄은 그 낱말 뒤·이름 앞. */
    var pre = ['연단술'];
    for (var i = 0; i < pre.length; i++) {
      if (n.indexOf(pre[i] + ' ') === 0) { return esc(pre[i] + ' ') + ic + esc(n.slice(pre[i].length + 1)); }
    }
    return ic + esc(n);
  }
  function homeworkHtml() {
    if (!HW_ON) { return ''; }
    var D = hwData();
    var st = hwLoad();
    var seg = HWS.seg === 'server' ? 'server' : (HWS.seg === 'weekly' ? 'weekly' : 'daily');
    var list = D[seg] || [];
    var done = (st[seg] && st[seg].done) || {};
    var count = list.filter(function (x) { return done[hwItemKey(x)]; }).length;
    /* v735: 탭 이름 「숙제」와 같은 제목을 피하고, 구분별 제목으로 바꿈 · 하위탭 숫자는 제목 옆 완료 수만 남김 */
    var hwTitle = seg === 'weekly' ? '이번 주 숙제' : (seg === 'server' ? '매칭서버 숙제' : '오늘의 숙제');
    var html = '<section class="section" id="sec-homework" aria-labelledby="hw-title">' +
      (S.ui2
        ? ui2SecHead('hw-title', hwTitle, count + ' / ' + list.length, '')
        : '<div class="section__head"><h3 class="section__title" id="hw-title">' + hwTitle + '</h3>' +
          '<span class="section__hadd"><span class="section__more">' + count + ' / ' + list.length + '</span></span></div>') +
      '<div class="hw__seg" role="group" aria-label="숙제 구분">' +
      /* v736 (준형님 12/19 11:12): 세 구분 버튼 모두 「이름 + 개수」로 같은 표기를 씁니다. */
      '<button type="button" class="hw__segbtn' + (seg === 'daily' ? ' is-on' : '') + '" data-hw-seg="daily" aria-pressed="' + (seg === 'daily' ? 'true' : 'false') + '">일일 ' + (D.daily || []).length + '</button>' +
      '<button type="button" class="hw__segbtn' + (seg === 'weekly' ? ' is-on' : '') + '" data-hw-seg="weekly" aria-pressed="' + (seg === 'weekly' ? 'true' : 'false') + '">주간 ' + (D.weekly || []).length + '</button>' +
      '<button type="button" class="hw__segbtn' + (seg === 'server' ? ' is-on' : '') + '" data-hw-seg="server" aria-pressed="' + (seg === 'server' ? 'true' : 'false') + '">매칭서버 ' + (D.server || []).length + '</button>' +
      '</div>' +
      '<p class="hw__reset">' + esc(hwResetLabel(seg)) + '</p>';
    if (!list.length) {
      html += '<p class="hw__note" style="margin:0 0 8px;">' + (seg === 'server'
        ? '원본 임무 표에는 일일·주간 구분만 있고 매칭서버 구분이 없어, 여기에 넣을 항목을 아직 확인하지 못했어요.'
        : '아직 항목이 없어요.') + '</p></section>';
      return html;
    }
    html += '<div class="hw__list">';
    list.forEach(function (it) {
      var on = !!done[hwItemKey(it)];
      html += '<button type="button" class="hw__row' + (on ? ' is-done' : '') + '" data-hw-item="' + esc(hwItemKey(it)) + '" data-hw-seg="' + seg + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span class="hw__box" aria-hidden="true">' + (on ? '✓' : '') + '</span>' +
        (it.ic ? '<img class="hw__ic' + (it.glyph ? ' hw__ic--glyph' : '') + '" src="' + esc(it.ic) + '" alt="" width="22" height="22">' : '') +
        '<span class="hw__main"><span class="hw__name">' + hwNameHtml(it) + '</span>' +
        '<span class="hw__goal">' + esc(it.g) + '</span></span></button>';
      /* v717 (준형님 12/18): 일일 임무·주간 임무를 누르면 예전 16개 목록이 펼쳐집니다. */
      if (it.sub && HWS.open[it.n]) {
        var subList = D[it.sub] || [];
        var subDone = 0;
        html += '<div class="hw__sub">' +
          '<p class="hw__subhead">' + esc(it.n) + ' 세부 ' + subList.length + '개</p>';
        subList.forEach(function (x) {
          var k = 'sub:' + it.sub + ':' + x.n;
          var son = !!done[k];
          if (son) { subDone++; }
          html += '<button type="button" class="hw__row hw__row--sub' + (son ? ' is-done' : '') + '" data-hw-item="' + esc(k) + '" data-hw-seg="' + seg + '" aria-pressed="' + (son ? 'true' : 'false') + '">' +
            '<span class="hw__box" aria-hidden="true">' + (son ? '✓' : '') + '</span>' +
            '<span class="hw__main"><span class="hw__name">' + esc(x.n) + '</span>' +
            '<span class="hw__goal">' + esc(x.g) + '</span></span></button>';
        });
        html += '</div>';
      }
    });
    html += '</div>';
    /* v732 (준형님 12/19): 초기화 시점은 위 줄이 알려 주고, 체크는 v724부터 계정(서버)에 저장됩니다. */
    html += '<p class="hw__note">체크는 계정에 저장돼요. 다른 기기에서도 같게 보여요.</p>';
    html += '</section>';
    return html;
  }
  function hwRerender() {
    var el = $('#sec-homework');
    if (el) {
      var tmp = document.createElement('div');
      tmp.innerHTML = homeworkHtml();
      el.parentNode.replaceChild(tmp.firstChild, el);
      wireHomework();
    }
    updateMhCardSummary();
  }
  function wireHomework() {
    var root = $('#sec-homework');
    if (!root) { return; }
    $$('[data-hw-item]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var name = btn.getAttribute('data-hw-item') || '';
        var segNow = btn.getAttribute('data-hw-seg') || 'daily';
        var D2 = hwData();
        var found = null;
        (D2[segNow] || []).forEach(function (x) { if (hwItemKey(x) === name) { found = x; } });
        if (found && found.sub) {
          HWS.open[name] = !HWS.open[name];
          hwRerender();
        }
      });
    });
    $$('[data-hw-seg]', root).forEach(function (btn) {
      if (btn.classList.contains('hw__row')) { return; }
      btn.addEventListener('click', function () { HWS.seg = btn.getAttribute('data-hw-seg'); hwRerender(); });
    });
    $$('[data-hw-item]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var seg = btn.getAttribute('data-hw-seg') === 'weekly' ? 'weekly' : 'daily';
        var name = btn.getAttribute('data-hw-item');
        /* 세부 목록을 여는 항목(일일 임무·주간 임무)은 체크가 아니라 펼치기만 합니다. */
        var D3 = hwData();
        var hasSub = (D3[seg] || []).some(function (x) { return hwItemKey(x) === name && x.sub; });
        if (hasSub) { return; }
        var st = hwLoad();
        var nowOn;
        if (st[seg].done[name]) { delete st[seg].done[name]; nowOn = false; } else { st[seg].done[name] = 1; nowOn = true; }
        hwSave(st);
        hwSyncPush(seg, st[seg].key, name, nowOn);
        hwRerender();
      });
    });
  }

  function pinnedHtml() {
    var html = '<section class="section" id="sec-pinned" aria-labelledby="pinned-title">' +
      (S.ui2
        ? ui2SecHead('pinned-title', '고정 문파컨텐츠', PINNED.length + '개 · 참여자 기록', '')
        : '<div class="section__head"><h3 class="section__title" id="pinned-title">고정 문파컨텐츠</h3>' +
          '<span class="section__hadd"><span class="section__more">참여자 기록</span></span></div>');
    var msg = '';
    if (!isLive()) { msg = '체험 모드에서는 기록이 보이지 않아요'; }
    else if (PC.status === 'loading' || PC.status === 'idle') { msg = '기록을 불러오는 중이에요…'; }
    else if (PC.status === 'none') { msg = '기록 준비 중이에요'; }
    else if (PC.status === 'error') { msg = '기록을 불러오지 못했어요'; }
    html += '<div class="pc">';
    PINNED.forEach(function (def) {
      var run = pcRunFor(def.key);
      var open = PC.open === def.key;
      html += '<div class="pc__card' + (open ? ' is-open' : '') + '">' +
        '<span class="pc__bg" aria-hidden="true" style="background-image:url(./assets/content/' + esc(def.key) + '.webp)"></span>' +
        '<button type="button" class="pc__face" data-pc-open="' + def.key + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
        '<span class="pc__head"><span class="pc__icon" aria-hidden="true">' + def.icon + '</span>' +
        '<span class="pc__title">' + esc(def.title) + '</span></span>' +
        (open
          ? '<span class="pc__meta">' +
            '<span class="pc__week">' + esc(run ? pcWeekOnly(run) : (msg ? msg : '이 주에는 기록 없음')) + '</span>' +
            '<span class="pc__who">' + (run ? '참여 ' + (run.total || 0) + '명' : '') + '</span>' +
            '</span>' +
            '<span class="pc__more" data-pc-more="' + def.key + '">상세보기</span>'
          : '') +
        '</button></div>';
    });
    html += '</div></section>';
    return html;
  }

  function pcWeekOnly(r) {
    var w = pcWeekOf(r);
    if (!w) { return pcPeriod(r); }
    return String(w).split(' · ')[0];
  }

  function pcModalHtml() {
    if (!PC.modal) { return ''; }
    var def = PINNED.filter(function (d) { return d.key === PC.modal; })[0];
    if (!def) { return ''; }
    var run = pcRunFor(def.key);
    var rows = run && PC.detail[run.id];
    var body;
    if (!run) { body = '<p class="pc__note">이 주에는 기록이 아직 없어요.</p>'; }
    else if (rows) { body = pcTable(def, run, rows); }
    else if (PC.detailErr[run.id]) { body = '<p class="pc__note">참여자를 불러오지 못했어요. 다시 열어 주세요.</p>'; }
    else { body = '<p class="pc__note">불러오는 중이에요…</p>'; }
    return '<div class="pc__backdrop" data-pc-close="1"></div>' +
      '<div class="pc__dialog" role="dialog" aria-modal="true" aria-labelledby="pc-modal-title">' +
      '<div class="pc__dhead"><h3 class="pc__dtitle" id="pc-modal-title">' + esc(def.title) + '</h3>' +
      '<button type="button" class="pc__dclose" data-pc-close="1">닫기</button></div>' +
      (run ? '<p class="pc__dsum">' + esc(pcSummary(def, run)) + '</p>' : '') +
      pcTabsHtml() + body + '</div>';
  }

  function pcModalUpdate() {
    var el = document.getElementById('pc-modal');
    var html = pcModalHtml();
    if (!html) {
      if (el) { el.parentNode.removeChild(el); }
      document.body.classList.remove('is-pc-modal');
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'pc-modal';
      document.body.appendChild(el);
    }
    el.innerHTML = html;
    document.body.classList.add('is-pc-modal');
    wirePcModal();
  }

  function wirePcModal() {
    var root = document.getElementById('pc-modal');
    if (!root) { return; }
    $$('[data-pc-close]', root).forEach(function (b) {
      b.addEventListener('click', function () { PC.modal = null; pcRerender(); });
    });
    $$('[data-pc-filter]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        PC.filter[btn.getAttribute('data-pc-filter')] = btn.getAttribute('data-v');
        pcRerender();
      });
    });
    $$('[data-pc-week]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        PC.week = btn.getAttribute('data-pc-week');
        var rr = pcRunFor(PC.modal); pcLoadDetail(rr && rr.id);
        pcRerender();
      });
    });
    $$('[data-pc-month]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var m = btn.getAttribute('data-pc-month');
        var ws = pcWeekList().filter(function (w) { return w.slice(5, 7) === m; });
        PC.week = ws[ws.length - 1] || PC.week;
        var rr = pcRunFor(PC.modal); pcLoadDetail(rr && rr.id);
        pcRerender();
      });
    });
  }

  function pcRerender() {
    var el = $('#sec-pinned');
    if (el) {
      var tmp = document.createElement('div');
      tmp.innerHTML = pinnedHtml();
      el.parentNode.replaceChild(tmp.firstChild, el);
      wirePinned();
    }
    pcModalUpdate();
  }

  function pcLoadRuns() {
    if (!isLive() || PC.status === 'loading' || PC.status === 'ok' || PC.status === 'none') { return; }
    PC.status = 'loading';
    DB.listContentRuns().then(function (runs) {
      PC.runs = Array.isArray(runs) ? runs : [];
      PC.status = PC.runs.length ? 'ok' : 'none';
      pcRerender();
    }).catch(function (err) {
      PC.status = (err && (err.code === 'PGRST202' || err.status === 404)) ? 'none' : 'error';
      pcRerender();
    });
  }

  function pcLoadDetail(runId, retried) {
    if (!runId || PC.detail[runId]) { return; }
    delete PC.detailErr[runId];
    DB.getContentRun(runId).then(function (rows) {
      PC.detail[runId] = Array.isArray(rows) ? rows : [];
      pcRerender();
    }).catch(function () {
      /* 12/9 — 일시 끊김(자동 새로고침 경합·네트워크 순단)에는 1.5초 뒤 1회 자동 재시도 (준형 님 승인) */
      if (!retried) {
        setTimeout(function () { if (!PC.detail[runId]) { pcLoadDetail(runId, true); } }, 1500);
        return;
      }
      PC.detailErr[runId] = true; pcRerender();
    });
  }

  function wirePinned() {
    var root = $('#sec-pinned');
    if (!root) { return; }
    $$('[data-pc-open]', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-pc-open');
        PC.open = PC.open === key ? null : key;
        PC.modal = null;
        pcRerender();
      });
    });
    $$('[data-pc-more]', root).forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var key = btn.getAttribute('data-pc-more');
        PC.open = key;
        PC.modal = key;
        var rr = pcRunFor(key);
        pcLoadDetail(rr && rr.id);
        pcRerender();
      });
    });
  }

  /* v81: 홈 + 컨텐츠 탭 두 곳을 함께 찾는 도우미 */
  function QH(sel) { return $$(sel, $('#home-body')).concat($$(sel, $('#contents-body'))); }
  var CSEG = 'rec';
  function setContentsSeg(seg) {
    if (!csegSecs()[seg]) { seg = 'rec'; }
    CSEG = seg;
    var body = $('#contents-body');
    if (!body) { return; }
    var segs = $('.contents-segs', body);
    if (segs) { segs.setAttribute('data-seg', seg); }
    $$('[data-cseg]', body).forEach(function (b) {
      var on = b.getAttribute('data-cseg') === seg;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    applyContentsSeg();
    /* 구역을 바꾸면 그 구역 첫머리로 올려 줍니다 */
    var head = $('.contents-head', body);
    if (head && head.scrollIntoView) { head.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  }
  /* v723: 구역 버튼을 다섯으로 — 기록 · 숙제 · 만귀비경 · 일정 · 공략
     (준형님 지시: 숙제와 만귀비경도 버튼으로)
     v972: 미리보기(html.ui2)는 「공지」를 홈에서 옮겨 컨텐츠 탭의 첫 구역(맨 앞 버튼)으로 — 여섯 개
           (공지 · 기록 · 숙제 · 만귀비경 · 일정 · 공략). 일반 화면(html.ui2 OFF)은 다섯 그대로입니다. */
  var CSEG_SECS = {
    rec: ['sec-pinned'],
    hw: ['sec-homework'],
    mg: ['sec-mg'],
    events: ['sec-events'],
    guides: ['sec-guides']
  };
  var CSEG_SECS_UI2 = {
    notice: ['sec-notices'],
    rec: ['sec-pinned'],
    hw: ['sec-homework'],
    mg: ['sec-mg'],
    events: ['sec-events'],
    guides: ['sec-guides']
  };
  function csegSecs() { return S.ui2 ? CSEG_SECS_UI2 : CSEG_SECS; }
  function applyContentsSeg() {
    var body = $('#contents-body');
    if (!body) { return; }
    var secs = csegSecs();
    Object.keys(secs).forEach(function (k) {
      secs[k].forEach(function (id) {
        var el = $('#' + id, body);
        if (!el) { return; }
        el.style.display = (k === CSEG) ? '' : 'none';
      });
    });
  }
  function contentsShell(cNo, rec, ev, gd) {
    var segs = S.ui2
      ? [['notice', '공지'], ['rec', '기록'], ['hw', '숙제'], ['mg', '만귀비경'], ['events', '일정'], ['guides', '공략']]
      : [['rec', '기록'], ['hw', '숙제'], ['mg', '만귀비경'], ['events', '일정'], ['guides', '공략']];
    return '<header class="contents-head"><h2 class="screen__title">컨텐츠</h2>' +
      '<p class="screen__sub">문파의 기록·일정·공략을 모아 봐요.</p></header>' +
      '<div class="cseg' + (segs.length > 5 ? ' cseg--6' : '') + '" role="group" aria-label="컨텐츠 구분">' + segs.map(function (x) {
        return '<button type="button" class="cseg__btn' + (CSEG === x[0] ? ' is-on' : '') + '" data-cseg="' + x[0] + '" aria-pressed="' + (CSEG === x[0] ? 'true' : 'false') + '">' + x[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="contents-segs" data-seg="' + CSEG + '">' + (cNo || '') + rec + ev + gd + '</div>';
  }

  /* v966 — 자리비움 카드 한 장의 마크업(미리보기·일반 화면이 같은 카드를 씁니다) */
  function absenceCardHtml(a) {
    var state = absenceState(a);
    return '<article class="absence">' +
      avatarSpan('avatar--xs', a.nickname, a.avatar) +
      '<div class="absence__main">' +
      '<div class="absence__top"><span class="absence__name">' + esc(a.nickname) + '</span>' +
      '<span class="badge ' + (state === '자리비움 중' ? 'badge--lotus' : 'badge--jade') + '">' + state + '</span>' +
      (a.is_proxy ? '<span class="badge badge--proxy">대리</span>' : '') + '</div>' +
      '<div class="absence__period">' + esc(shortDate(a.start_date)) + ' ~ ' + esc(shortDate(a.end_date)) + '</div>' +
      '<p class="absence__reason">' + esc(a.reason) + '</p>' +
      (a.is_proxy && a.proxy_by ? '<p class="absence__proxy">' + esc(a.proxy_by) + ' 님이 대신 올렸어요</p>' : '') +
      '</div>' +
      (canDeleteAbsence() ? '<button type="button" class="absence__del" data-del-absence="' + esc(a.id) + '" aria-label="' + esc(a.nickname) + ' 자리비움 삭제">×</button>' : '') +
      '</article>';
  }

  /* v961 (준형 님 12-25 23:59 「문파원 자리비움 문파원안으로 들어가자」):
     「문파원 자리비움」 섹션(잠시 연못을 비우는 문파원 알림 · 수정 없음, 지우고 다시 등록).
     · 일반 화면(html.ui2 OFF): 예전처럼 홈 아래쪽(공략 다음 · 「이 연못에 대해」 앞)에 그대로 그립니다.
     · 미리보기(html.ui2 ON): 홈에서는 아예 빼고(아래 내용이 위로 올라옴) 문파원 화면 안에 그립니다.
     같은 함수 · 같은 마크업 · 같은 S.absences · 같은 DB 호출을 두 화면이 함께 씁니다. */
  function absenceSectionHtml() {
    /* v965 — 미리보기(html.ui2) 문파원 화면: 「문파원 자리비움 3건」처럼 건수를 제목 옆에 은은하게 두고,
       「+ 자리비움 등록」 버튼만 오른쪽 끝에 정렬합니다. 일반 화면(html.ui2 OFF)은 v964 그대로.
       v966 — 준형 님 12-26 「접었다 폈다로 해주는데 자리비움중 기간인 사람은 안접히게 해줘」:
       미리보기(html.ui2)에서는 「자리비움 중」 카드는 항상 보이고, 「예정」 카드는 기본 접힘 +
       「예정 N건 보기 ▾」 토글로 펼칩니다(펼치면 「예정 접기 ▴」). 펼침 상태는 S.absUpcomingOpen 에 기억해
       필터·검색·등록/삭제로 다시 그려도 유지됩니다. 일반 화면(html.ui2 OFF)은 v965 그대로입니다. */
    var absHeadHtml;
    if (S.ui2) {
      absHeadHtml = '<div class="section__head"><h3 class="section__title" id="home-absence-title">문파원 자리비움' +
        '<span class="abs-count">' + (S.absences.length ? S.absences.length + '건' : '지금은 모두 함께') + '</span></h3>' +
        '<span class="section__hadd">' + (isLive() ? '<button type="button" class="tool tool--add" data-add="absence">+ 자리비움 등록</button>' : '') + '</span></div>';
    } else {
      absHeadHtml = '<div class="section__head"><h3 class="section__title" id="home-absence-title">문파원 자리비움</h3>' +
        '<span class="section__hadd">' + (isLive() ? '<button type="button" class="tool tool--add" data-add="absence">+ 자리비움 등록</button>' : '') +
        '<span class="section__more">' + (S.absences.length ? S.absences.length + '건' : '지금은 모두 함께') + '</span></span></div>';
    }
    var html = '<section class="section" id="sec-absences" aria-labelledby="home-absence-title">' + absHeadHtml;

    if (!S.absences.length) {
      html += '<div class="empty">지금은 자리비움 중인 문파원이 없어요.' +
        (isLive() ? ' 위의 <b>+ 자리비움 등록</b>으로 잠시 비우는 기간을 알려 주세요.' : '') + '</div>';
    } else if (S.ui2) {
      var nowList = [], soonList = [];
      S.absences.forEach(function (a) {
        if (absenceState(a) === '예정') { soonList.push(a); } else { nowList.push(a); }
      });
      if (nowList.length) {
        html += '<div class="absences absences--now">' + nowList.map(absenceCardHtml).join('') + '</div>';
      }
      if (soonList.length) {
        var soonOpen = !!S.absUpcomingOpen;
        html += '<button type="button" class="abs-toggle" data-abs-toggle aria-expanded="' + (soonOpen ? 'true' : 'false') + '" aria-controls="absences-upcoming">' +
          '<span class="abs-toggle__label">' + (soonOpen ? '예정 접기' : '예정 ' + soonList.length + '건 보기') + '</span>' +
          '<span class="abs-toggle__chev" aria-hidden="true">' + (soonOpen ? '▴' : '▾') + '</span></button>' +
          '<div class="absences absences--upcoming" id="absences-upcoming"' + (soonOpen ? '' : ' hidden') + '>' + soonList.map(absenceCardHtml).join('') + '</div>';
      }
      if (!isLive()) {
        html += '<p class="section__note">체험 모드의 예시예요. 실제 문파에서는 로그인한 문파원 누구나 자리비움을 올리고, 삭제는 운영진만 할 수 있어요.</p>';
      }
    } else {
      html += '<div class="absences">' + S.absences.map(absenceCardHtml).join('') + '</div>';
      if (!isLive()) {
        html += '<p class="section__note">체험 모드의 예시예요. 실제 문파에서는 로그인한 문파원 누구나 자리비움을 올리고, 삭제는 운영진만 할 수 있어요.</p>';
      }
    }
    html += '</section>';
    return html;
  }

  /* v966: 미리보기(html.ui2) 「예정」 카드 접기/펼치기 — 화면을 다시 그리지 않고 그 자리에서 열고 닫습니다 */
  function toggleAbsUpcoming(btn) {
    var panel = document.getElementById('absences-upcoming');
    if (!panel) { return; }
    var willOpen = panel.hidden;
    panel.hidden = !willOpen;
    S.absUpcomingOpen = willOpen;
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    var label = btn.querySelector('.abs-toggle__label');
    var chev = btn.querySelector('.abs-toggle__chev');
    if (label) { label.textContent = willOpen ? '예정 접기' : '예정 ' + panel.querySelectorAll('.absence').length + '건 보기'; }
    if (chev) { chev.textContent = willOpen ? '▴' : '▾'; }
  }

  /* v961: 자리비움 섹션의 「+ 자리비움 등록」·「×」 버튼을 그 섹션이 그려진 화면(root) 안에서만 연결합니다.
     (홈의 QH 는 #home-body·#contents-body 만 보므로, 문파원 화면의 같은 버튼은 여기서 따로 연결합니다) */
  function wireAbsenceSection(root) {
    if (!root) { return; }
    $$('[data-add="absence"]', root).forEach(function (btn) {
      btn.addEventListener('click', function () { openAbsenceForm(); });
    });
    $$('[data-del-absence]', root).forEach(function (btn) {
      btn.addEventListener('click', function () { confirmDeleteAbsence(btn.getAttribute('data-del-absence')); });
    });
    $$('[data-abs-toggle]', root).forEach(function (btn) {
      btn.addEventListener('click', function () { toggleAbsUpcoming(btn); });
    });
  }

  /* v961: 자리비움을 등록·삭제한 뒤 지금 보고 있는 화면을 다시 그립니다.
     일반 화면은 홈(예전 그대로), 미리보기(html.ui2)에서 문파원 화면에 있을 때는 문파원 화면을 다시 그립니다. */
  function refreshAbsenceViews() {
    renderHome();
    if (S.ui2 && S.tab === 'members') { renderMembers(); }
  }

  /* v972 — 「공략 영상」 섹션: 미리보기(html.ui2) 홈(#home-guides · 2개 + 더보기)과 컨텐츠 공략 구역
     (#sec-guides · 4개 + 더보기)이 같은 데이터 S.guides·같은 카드·같은 핸들러를 씁니다.
     두 블록이 #home-body·#contents-body 에 함께 있으므로 id 는 서로 다르게 (home: home-guide-*, 컨텐츠: 기존 그대로).
     homeSection=true 면 기본 2개(2열 한 줄) + 「공략 더 보기 (N-2)」 → 펼침 S.guideHomeOpen, 컨텐츠는 4개 + S.guideOpen. */
  function guideSectionHtml(homeSection) {
    var secId = homeSection ? 'home-guides' : 'sec-guides';
    var titleId = homeSection ? 'home-guide-home-title' : 'home-guide-title';
    var gridId = homeSection ? 'home-guide-grid' : 'guide-grid';
    var moreId = homeSection ? 'home-guide-more' : 'guide-more';
    var limit = homeSection ? 2 : 4;
    var opened = homeSection ? !!S.guideHomeOpen : !!S.guideOpen;
    /* v973: 미리보기(html.ui2) 홈의 「공략 영상」 머리 — 5차 시안 그대로 연꽃 아이콘 + Gowun Batang 제목 + 민트 개수 + 목재 알약 버튼.
       컨텐츠 탭의 공략 구역(S.ui2 · homeSection=false)은 v972 그대로 ui2SecHead 를 씁니다. */
    var ui3HomeHead = '<div class="section__head ui3-sec-head">' +
        '<h3 class="section__title ui3-sec-title" id="' + titleId + '">' +
          '<svg class="ui3-sec-lotus" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><ellipse cx="16" cy="25.6" rx="12.4" ry="3.6" fill="#A9C9B4"/><path d="M16 23.6C9.2 22.2 5.8 17 6.6 12.2c4.6 1.6 8.3 5.4 9.4 11.4Z" fill="#F4C7C7"/><path d="M16 23.6c6.8-1.4 10.2-6.6 9.4-11.4-4.6 1.6-8.3 5.4-9.4 11.4Z" fill="#F4C7C7"/><path d="M16 24.6c-4.8-5.4-4.2-12.8 0-16.6 4.2 3.8 4.8 11.2 0 16.6Z" fill="#ECA6AA"/><path d="M16 23.4c-2-4.2-1.8-9.6 0-12.6 1.8 3 2 8.4 0 12.6Z" fill="#F9DBD8"/></svg>' +
          '<span class="ui3-sec-t">공략 영상</span>' +
          '<span class="section__count ui3-sec-n">' + (S.guides.length ? S.guides.length + '개' : '영상으로 보기') + '</span>' +
        '</h3>' +
        '<span class="section__hadd">' + (isLive() ? '<button type="button" class="tool tool--add ui3-sec-add" data-add="guide">+ 공략 추가</button>' : '') + '</span>' +
      '</div>';
    var html = '<section class="section" id="' + secId + '" aria-labelledby="' + titleId + '">' +
      (S.ui2
        ? (homeSection ? ui3HomeHead : ui2SecHead(titleId, '공략 영상', S.guides.length ? S.guides.length + '개' : '영상으로 보기',
            isLive() ? '<button type="button" class="tool tool--add" data-add="guide">+ 공략 추가</button>' : ''))
        : '<div class="section__head"><h3 class="section__title" id="' + titleId + '">공략 영상</h3>' +
          '<span class="section__hadd">' + (isLive() ? '<button type="button" class="tool tool--add" data-add="guide">+ 공략 추가</button>' : '') +
          '<span class="section__more">' + (S.guides.length ? S.guides.length + '개' : '영상으로 보기') + '</span></span></div>');

    if (!S.guides.length) {
      html += '<div class="empty">아직 올라온 공략 영상이 없어요.' +
        (isLive() ? ' 위의 <b>+ 공략 추가</b>에 유튜브 주소를 붙여 넣어 보세요.' : ' 문파원이 공략 영상을 올리면 이곳에서 볼 수 있어요.') + '</div>';
    } else {
      var shown = opened ? S.guides : S.guides.slice(0, limit);
      html += '<div class="guides" id="' + gridId + '">';
      shown.forEach(function (g) {
        var thumb = g.video_id ? 'https://i.ytimg.com/vi/' + g.video_id + '/hqdefault.jpg' : '';
        var open = g.youtube_url
          ? '<a class="guide__link" href="' + esc(g.youtube_url) + '" target="_blank" rel="noopener noreferrer" data-guide="' + esc(g.id) + '" aria-label="' + esc(g.title) + ' — 유튜브에서 열기">'
          : '<div class="guide__link guide__link--sample" role="button" tabindex="0" data-sample="' + esc(g.id) + '" aria-label="' + esc(g.title) + ' — 예시 카드">';
        html += '<div class="guide">' + open +
          '<span class="guide__thumb">' + ART.scene(g.kind || 'moon') +
          (thumb ? '<img class="guide__img" src="' + esc(thumb) + '" alt="" loading="lazy" decoding="async">' : '') +
          '<span class="guide__play" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" focusable="false"><path d="M9 6.4 18.6 12 9 17.6z" fill="currentColor"/></svg></span>' +
          '</span>' +
          '<span class="guide__title">' + esc(g.title) + '</span>' +
          (g.youtube_url ? '</a>' : '</div>') +
          (canDeleteGuide(g) ? '<button type="button" class="guide__del" data-del-guide="' + esc(g.id) + '" aria-label="공략 삭제">×</button>' : '') +
          (canEditGuide(g) ? '<button type="button" class="guide__edit" data-edit-guide="' + esc(g.id) + '" aria-label="공략 수정">' +
            '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" focusable="false"><path d="M4 20h4.2L19 9.2a2.1 2.1 0 0 0-3-3L5.2 17 4 20z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg></button>' : '') +
          '</div>';
      });
      html += '</div>';
      if (S.guides.length > limit) {
        html += '<button type="button" class="btn btn--ghost btn--small guides__more" id="' + moreId + '">' +
          (opened ? '접어 두기' : '공략 더 보기 (' + (S.guides.length - limit) + ')') + '</button>';
      }
      if (!isLive()) {
        html += '<p class="section__note">체험 모드의 예시 카드예요. 실제 문파에서는 문파원 누구나 유튜브 주소를 붙여 넣어 공략을 올릴 수 있어요.</p>';
      }
    }
    html += '</section>';
    return html;
  }

  function renderHome() {
    if (!S.ready || !S.clan) {
      $('#home-body').innerHTML = '<div class="empty">연못을 불러오는 중이에요…</div>';
      return;
    }

    var clan = S.clan;
    var wave = (S.me && S.me.wave) || { today_done: false, streak: 0, total: 0 };
    var admin = isAdmin();
    var html = '';

    /* v735: 상단 대문 배너는 상단바에 합쳐(슬로건·문파원 배지) 홈 첫 화면이 바로 오늘의 문파컨텐츠로 시작합니다 */
    paintTopbarHome(clan);

    /* v949 V2.001: 미리보기 스위치가 켜진 계정은 새 홈 배치
       v952: 점토 연못 배너(+문파원·톱니 줄) → 공지 1줄 → 마이홈 카드 → 오늘 카드(오늘 콘텐츠 2줄 + 숙제) → 바로가기 8칸 → (기존 섹션들)
       v957: 마이홈 카드는 기본 접힘(hidden) — 바로가기 「마이홈」 첫 탭에 펼침 · 다시 탭(또는 펼친 방) = 마이홈 꾸미기 화면 · 「접기」로 다시 접기
       v958: 마이홈 카드 자리를 오늘 카드 뒤 · 바로가기 8칸 카드 바로 아래로 — 「마이홈」 버튼 자리에서 펼쳐지고 접힘(자동 스크롤 없음)
       v960 (준형 님 12-25 23:30): 마이홈 카드를 오늘 카드 바로 아래 · 바로가기 8칸 카드 **위**로 — 「마이홈」을 누르면
         펼쳐진 방이 8칸 카드를 밑으로 밀어 내립니다(숨김 상태 기본 화면은 v959 그대로). 마이홈 카드 안 「오늘의 물결」 알약 삭제.
       (v952 홈에서는 v951 상단바를 접습니다 — 배너가 「연못 문파」 제목 자리를 대신해 글씨가 두 번 나오지 않습니다)
       스위치가 꺼진 계정은 예전 화면 그대로입니다. */
    if (S.ui2) {
      /* v954: 배너(#v2-pond)는 #home-body 바로 아래 첫 자식 — sticky 가 홈 스크롤 전체(#home-body) 높이 동안 맨 위에 붙도록
         .v2-home-top 바깥에 둡니다. 문파원·톱니는 배너 안으로 들어가고 그 아래 공지 1줄부터 이어집니다. */
      /* v973: 「A안 상단 + 5차(오둥이) 아래」 혼합안 — 상단 블록(.ui3-top · ui3TopBlock: hero → 공지 띠 → 오늘·숙제 카드).
         .ui3-top 은 display:contents 라 hero(#v2-pond)가 #home-body 직계일 때처럼 홈 스크롤 끝까지 sticky 로 맨 위에 붙습니다. */
      html += ui3TopBlock(clan);
      /* v960: 마이홈 카드(#myhome-card)는 오늘 카드 바로 아래 · 바로가기 8칸 카드 **위**에 둡니다 —
         「마이홈」을 누르면 펼쳐진 방이 8칸 카드를 밑으로 밀어 내리고, 접으면(기본 hidden) 8칸이 제자리입니다.
         자동 스크롤은 v958 그대로 하지 않습니다(scrollY 그대로). */
      /* v973: 그 아래 5차 시안 — 마이홈 카드(기본 hidden) + 8칸 바로가기(.ui3-sc) + 공략 영상(#home-guides) + 연못 소개 줄 */
      html += '<div class="v2-home-top ui3-below">' + v2MyHomeCard() + v2ShortcutBar() + '</div>';
    } else {
      /* 오늘의 문파컨텐츠 (없으면 통째로 숨김) */
      html += todayBar();
      /* 시안처럼 문파컨텐츠와 통계 사이에 마이홈 카드 (v691: 높이만 컴팩트하게 유지) */
      html += myHomeCard();
    }

    /* v740: 마이홈 카드 바로 아래 만귀비경 파티 현황 (파티가 있을 때만 내용이 채워집니다) */
    html += '<div id="mg-home"></div>';
    /* v949 V2.001: 오늘 콘텐츠는 위 오늘 카드의 윗줄에 이미 넣었습니다 (아래 todayBar 는 미리보기 OFF 분만) */
    var ui2TodayHtml = '';

    /* v691 — 문파 현황 + 오늘의 물결: 3칸 박스 + 큰 버튼 → 한 줄 요약 바 + 얇은 버튼 + 포인트 배지 한 묶음
       v693 — 준형님 지시: 숫자 요약 줄(오늘의 물결 · 이번 주 출석 · 새 문파원)은 빼고
              「오늘의 물결 남기기」 버튼과 포인트 배지만 한 줄로 남깁니다 */
    if (!S.ui2) {
      html += '<section class="home-brief" id="home-brief" aria-label="오늘의 문파 현황">' +
        '<div class="wave-row">' + waveBar(wave) + (canSeePoints() ? '<span class="pt-chip" aria-label="내 포인트">💰 <b data-points>–</b></span>' : '') + '</div>' +
        '</section>';
    }

    /* 바로가기 — 통계 카드 아래 · 공지 위에서 섹션으로 부드럽게 내려갑니다 (V2.001 은 위 8칸 그리드가 맡음) */
    if (!S.ui2) { html += shortcutBar(); }

    /* 공지 — v972: 미리보기(html.ui2)는 「공지」를 컨텐츠 탭의 첫 구역(맨 앞 버튼)으로 옮겼습니다.
       홈(#home-body)에는 넣지 않고 contentsShell 첫 구역(cNo)으로 넘깁니다. 일반 화면(OFF)은 예전처럼 홈에 그대로. */
    var noticeSec = '<section class="section" id="sec-notices" aria-labelledby="home-notice-title">' +
      (S.ui2
        ? ui2SecHead('home-notice-title', '공지', S.notices.length + '개',
            canWriteNotice() ? '<button type="button" class="tool tool--add" data-add="notice">+ 공지 추가</button>' : '')
        : '<div class="section__head"><h3 class="section__title" id="home-notice-title">공지</h3>' +
          '<span class="section__hadd">' + (canWriteNotice() ? '<button type="button" class="tool tool--add" data-add="notice">+ 공지 추가</button>' : '') +
          '<span class="section__more">' + S.notices.length + '개</span></span></div>');

    if (!S.notices.length) {
      noticeSec += '<div class="empty">아직 공지가 없어요.' + (canWriteNotice() ? ' 위의 <b>+ 공지 추가</b>로 첫 공지를 남겨 보세요.' : '') + '</div>';
    }

    var noticeList = S.noticeAll ? S.notices : S.notices.slice(0, 1);
    noticeList.forEach(function (n, i) {
      /* v691 — 홈 길이를 줄이려고 공지는 접힌 카드로 시작합니다(누르면 펼쳐짐) */
      var open = false;
      var body = '';
      paragraphs(n.body).forEach(function (p) { body += '<p>' + (S.ui2 ? mdInlineHtml(p).replace(/\n/g, '<br>') : esc(p)) + '</p>'; });
      noticeSec += '<article class="notice' + (open ? ' is-open' : '') + '">' +
        '<button type="button" class="notice__head" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="notice-body-' + esc(n.id) + '">' +
        '<span class="notice__pin" aria-hidden="true">' +
        (n.pinned
          ? '<svg viewBox="0 0 16 16" width="13" height="13" focusable="false"><path d="M5.2 1.6 10.8 7.2 9 9l2 4-4-2-1.8 1.8L1.5 7.3 5.2 1.6z" fill="currentColor" opacity=".85"/></svg>'
          : '<svg viewBox="0 0 16 16" width="13" height="13" focusable="false"><circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".55"/><circle cx="8" cy="8" r="2" fill="currentColor" opacity=".7"/></svg>') +
        '</span>' +
        '<span class="notice__main">' +
        '<span class="notice__title">' +
        (n.pinned ? '<span class="badge">고정</span>' : '') +
        '<span class="badge badge--jade">' + esc(n.tag) + '</span>' +
        esc(n.title) +
        '</span>' +
        '<span class="notice__meta">' + avatarSpan('avatar--xs', n.author, n.author_avatar) +
        '<span>' + esc(n.author) + (n.roleLabel ? ' · ' + esc(n.roleLabel) : '') + ' · ' + relDayLabel(n.created_at) + '</span></span>' +
        '<span class="notice__summary">' + (S.ui2 ? mdInlineHtml(String(n.body || '').split('\n')[0]) : esc(String(n.body || '').split('\n')[0])) + '</span>' +
        '</span>' +
        '<span class="notice__chevron" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" width="15" height="15" focusable="false"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        '</span></button>' +
        '<div class="notice__body" id="notice-body-' + esc(n.id) + '">' + body + '</div>' +
        (canEditNotice() ? '<div class="item-tools">' +
          (isAdmin() ? '<button type="button" class="tool" data-pin="' + esc(n.id) + '" data-pinned="' + (n.pinned ? '1' : '0') + '">' +
            (n.pinned ? '고정 해제' : '고정') + '</button>' +
            '<button type="button" class="tool tool--danger" data-del-notice="' + esc(n.id) + '">삭제</button>' : '') +
          '<button type="button" class="tool tool--edit" data-edit-notice="' + esc(n.id) + '">수정</button></div>' : '') +
        '</article>';
    });
    if (S.notices.length > 1) {
      noticeSec += '<button type="button" class="tool tool--edit notice-more" id="notice-more">' + (S.noticeAll ? '공지 접기' : '지난 공지 ' + (S.notices.length - 1) + '개 더 보기') + '</button>';
    }
    noticeSec += '</section>';
    var cNo = S.ui2 ? noticeSec : '';
    if (!S.ui2) { html += noticeSec; }

    /* 고정 문파컨텐츠 4개 + 참여자 기록 (v80) → v81: 컨텐츠 탭으로 이동 */
    var homeA = html;
    html = homeworkHtml() + mgSectionHtml() + pinnedHtml();
    var cRec = html;
    html = '';

    /* 문파컨텐츠 (예전 이름: 모임 일정) */
    html += '<section class="section" id="sec-events" aria-labelledby="home-event-title">' +
      (S.ui2
        ? ui2SecHead('home-event-title', '다가오는 일정', S.events.length + '개',
            admin ? '<button type="button" class="tool tool--add" data-add="event">+ 문파컨텐츠 추가</button>' : '')
        : '<div class="section__head"><h3 class="section__title" id="home-event-title">다가오는 일정</h3>' +
          '<span class="section__hadd">' + (admin ? '<button type="button" class="tool tool--add" data-add="event">+ 문파컨텐츠 추가</button>' : '') + '</span></div>');

    if (!S.events.length) {
      html += '<div class="empty">아직 올라온 문파컨텐츠가 없어요.' + (admin ? ' 위의 <b>+ 문파컨텐츠 추가</b>로 첫 컨텐츠를 남겨 보세요.' : '') + '</div>';
    } else {
      html += '<div class="events">';
      S.events.forEach(function (ev) {
        var days = repeatDays(ev.repeat_weekdays);
        var repeat = !!ev.repeat_weekly && days.length > 0;
        var when = eventMoment(ev);
        var date = isNaN(when.getTime()) ? new Date(ev.starts_at) : when;
        var dd = ddayOf(date);
        html += '<article class="event' + (repeat ? ' event--weekly' : '') + '">' +
          '<div class="event__main">' +
          '<div class="event__date"><span class="event__d">' + (date.getMonth() + 1) + '.' + date.getDate() + '</span>' +
          '<span class="event__m">' + WEEKDAYS[date.getDay()] + '</span></div>' +
          '<div class="event__info"><div class="event__title">' + esc(ev.title) + '</div>' +
          '<div class="event__meta">' +
          (repeat
            ? '<span class="event__weekly">매주</span><span>' + esc(weekdaysLabel(days)) + ' ' + timeLabel(when) + '</span>'
            : '<span>' + timeLabel(ev.starts_at) + '</span>') +
          '<span>·</span><span>' + esc(ev.place || '장소 미정') + '</span></div>' +
          (ev.note ? '<div class="event__meta"><span>' + esc(ev.note) + '</span></div>' : '') +
          '</div>' +
          '<span class="event__dday' + (dd === '오늘' || dd === '내일' ? ' is-soon' : '') + '">' + dd + '</span>' +
          '</div>' +
          (canEditEvent() ? '<div class="item-tools">' +
            (isAdmin() ? '<button type="button" class="tool tool--danger" data-del-event="' + esc(ev.id) + '">문파컨텐츠 삭제</button>' : '') +
            '<button type="button" class="tool tool--edit" data-edit-event="' + esc(ev.id) + '">수정</button></div>' : '') +
          '</article>';
      });
      html += '</div>';
    }
    html += '</section>';

    var cEv = html;
    html = homeA;

    /* 쿠폰 — v692: 평소엔 접어 두고 바로가기 「쿠폰」을 누르면 펼쳐집니다
       v967: 미리보기(html.ui2)는 홈 아래 인라인 섹션 대신 팝업 창(#coupon-modal) 하나로 일원화합니다. */
    if (!S.ui2) {
      html += '<section class="section" id="sec-coupons"' + (S.couponOpen ? '' : ' hidden') + ' aria-labelledby="home-coupon-title">' +
        '<div class="section__head"><h3 class="section__title" id="home-coupon-title">도깨비의 세계 쿠폰</h3>' +
        '<span class="section__hadd">' + (admin ? '<button type="button" class="tool tool--add" data-add="coupon">+ 쿠폰 추가</button>' : '') +
        '<button type="button" class="tool coupon-close" id="coupon-close" aria-controls="sec-coupons">접기</button>' +
        '<span class="section__more">옆으로 넘겨보세요</span></span></div>';
      html += couponListHtml();
      html += '</section>';
    }

    var homeB = html;
    /* 공략 — 유튜브 영상 2×2 (v81: 컨텐츠 탭)
       v972: 미리보기(html.ui2) 홈에도 「공략 영상」 2개 + 더보기를 그립니다(guideSectionHtml(true) → #home-guides).
       컨텐츠 탭의 공략 구역은 예전 그대로 4개 + 「공략 더 보기」입니다. */
    var cGd = guideSectionHtml(false);

    html = homeB;
    /* v972: 미리보기(html.ui2) 홈 — 예전 공지 자리(8칸 바로가기 아래 · 「연못 소개 · 개인정보 안내」 위)에 「공략 영상」 2개 + 더보기 */
    if (S.ui2) { html += guideSectionHtml(true); }

    /* v961: 미리보기(html.ui2) 홈에서는 「문파원 자리비움」을 아예 빼고 문파원 화면 안으로 옮겼습니다(renderMembers).
       일반 화면(OFF)은 예전처럼 바로 여기(공략 다음 · 「이 연못에 대해」 앞)에 그대로 둡니다 — 자리·마크업 그대로. */
    if (!S.ui2) { html += absenceSectionHtml(); }

    /* v968: 미리보기(html.ui2) 홈에서는 「이 연못에 대해」 6줄 카드를 빼고 맨 아래 한 줄 버튼으로 → 누르면 팝업(#about-modal).
       일반 화면(OFF)은 v967 그대로의 「이 연못에 대해」 섹션 카드를 둡니다. */
    if (S.ui2) {
      html += '<div class="ui2-about-line"><button type="button" class="ui2-about-btn" id="about-open" aria-haspopup="dialog">연못 소개 · 개인정보 안내</button></div>';
    } else {
      html += '<section class="section section--about"><div class="privacy"><strong>이 연못에 대해</strong>' +
        aboutBodyHtml() +
        '</div></section>';
    }

    if (S.ui2) { html += ui2TodayHtml; }
    $('#home-body').innerHTML = html;
    /* v952: 점토 배너 안 톱니 — 상단바 톱니(#ui2-gear)와 같은 내 정보(설정) 화면으로 (v956 배너 안 오른쪽 위)
       v956: 톱니·문파원 알약·버전 글자는 각자 동작하고 배너로 퍼지지 않음(stopPropagation).
             배너 빈 곳·버전 글자를 누르면 비홈 탭의 새로고침(#refresh-app-btn)과 똑같은 handler 를 그대로 부릅니다. */
    var v2HomeGear = $('#v2-home-gear');
    if (v2HomeGear) { v2HomeGear.addEventListener('click', function (ev) { if (ev && ev.stopPropagation) { ev.stopPropagation(); } switchTab('me'); }); }
    var v2PondMembers = $('#v2-pond-members');
    if (v2PondMembers) { v2PondMembers.addEventListener('click', function (ev) { ev.stopPropagation(); }); }
    var v2PondVer = $('#v2-pond-ver');
    if (v2PondVer) { v2PondVer.addEventListener('click', function (ev) { ev.stopPropagation(); var rb = $('#refresh-app-btn'); if (rb) { rb.click(); } }); }
    var v2PondEl = $('#v2-pond');
    if (v2PondEl) {
      v2PondEl.addEventListener('click', function (ev) {
        var t = ev.target;
        if (t && t.closest && t.closest('#v2-home-gear, #v2-pond-members, #v2-pond-ver')) { return; }
        var rb = $('#refresh-app-btn');
        if (rb) { rb.click(); }
      });
    }
    paintPoints(); loadPoints();
    $('#contents-body').innerHTML = contentsShell(cNo, cRec, cEv, cGd);
    wirePinned();
    wireHomework();
    hwSyncLoad(false);
    wireMgSection();
    mgLoad();
    mgHomeCardPaint();
    $$('[data-cseg]', $('#contents-body')).forEach(function (b) {
      b.addEventListener('click', function () { setContentsSeg(b.getAttribute('data-cseg')); });
    });
    applyContentsSeg();
    pcLoadRuns();

    var waveBtn = $('#wave-btn');
    if (waveBtn) {
      waveBtn.addEventListener('click', function () {
        waveBtn.classList.add('is-pulsing');
        window.setTimeout(function () { waveBtn.classList.remove('is-pulsing'); }, 950);
        markAttendance(waveBtn);
      });
    }

    var noticeMore = $('#notice-more');
    if (noticeMore) { noticeMore.addEventListener('click', function () { S.noticeAll = !S.noticeAll; renderHome(); }); }

    var myHomeEl = $('#myhome-card');
    var myHomeRoom = $('#myhome-room');
    if (myHomeEl && myHomeRoom) {
      /* v949 V2.001: 홈 마이홈 카드는 누르면 바로 마이홈(내방)으로 — 카드 자체가 공간을 다 보여 주므로 확대 단계 없음
         v957: V2.001 홈은 기본 접힘 — 펼쳐진 방(2번째 탭)을 누르면 마이홈 꾸미기 화면으로 (기존 handler 그대로) */
      myHomeRoom.addEventListener('click', function () {
        if (S.ui2) {
          v2MyHomeGoRoom();
          return;
        }
        /* v729: 첫 탭 = 확대(3버튼 숨김, 방 가로 100%·4:3 원래 크기) · 확대 상태에서 다시 탭 = 마이홈 화면으로 */
        if (!myHomeEl.classList.contains('is-expanded')) {
          myHomeEl.classList.add('is-expanded');
          myHomeRoom.setAttribute('aria-expanded', 'true');
          return;
        }
        if (window.YM_MYHOME && window.YM_MYHOME.go) { window.YM_MYHOME.go('room'); }
        switchTab('myhome');
      });
      /* v949 V2.001: 오늘 카드 아랫줄 「숙제」 → 숙제 화면(컨텐츠 탭 일일 숙제)으로 */
      var v2HwRow = $('#v2-hw-row');
      if (v2HwRow) {
        v2HwRow.addEventListener('click', function () {
          HWS.seg = 'daily';
          CSEG = 'hw';
          switchTab('contents');
          setContentsSeg('hw');
        });
      }
      /* v948 A안: 「오늘 한 줄」 포인트 칸을 누르면 내 정보의 포인트 내역으로 (오즈 결정 12/25) */
      var ptCell = document.querySelector('[data-ui2-points]');
      if (ptCell) {
        ptCell.addEventListener('click', function () {
          switchTab('me');
          var card = document.getElementById('points-card');
          if (card && typeof card.scrollIntoView === 'function') { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
        });
      }
      /* v948 A안 큰 카드: 「내 방 꾸미기」·「놀러 가기」 */
      $$('[data-mh-go]', myHomeEl).forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          var go = btn.getAttribute('data-mh-go');
          if (go === 'visit') {
            if (window.YM_MYHOME && window.YM_MYHOME.visitRandom) { window.YM_MYHOME.visitRandom(); switchTab('myhome'); }
            return;
          }
          if (window.YM_MYHOME && window.YM_MYHOME.go) { window.YM_MYHOME.go('room'); }
          switchTab('myhome');
        });
      });
      var mhCollapse = $('#myhome-collapse');
      if (mhCollapse) {
        mhCollapse.addEventListener('click', function (e) {
          e.stopPropagation();
          myHomeEl.classList.remove('is-expanded');
          myHomeRoom.setAttribute('aria-expanded', 'false');
        });
      }
      /* v957: 펼쳐진 마이홈 방 머리 오른쪽 위 「접기」 — 다시 접고 바로가기 「마이홈」 자리로 */
      var v2MhFold = $('#v2-mh-fold');
      if (v2MhFold) {
        v2MhFold.addEventListener('click', function (e) {
          e.stopPropagation();
          v2MyHomeSetOpen(false);
        });
      }
      /* 오른쪽 3버튼 — 공지: 공지 섹션으로 · 숙제: 컨텐츠 → 숙제 탭 · 만귀비경: 컨텐츠 → 만귀비경 탭 */
      $$('[data-mh-act]', myHomeEl).forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          var act = btn.getAttribute('data-mh-act');
          if (act === 'notice') {
            /* v972: 미리보기(html.ui2)는 「공지」가 컨텐츠 탭 첫 구역으로 옮겨졌으므로 그 화면으로 */
            if (S.ui2) { CSEG = 'notice'; switchTab('contents'); setContentsSeg('notice'); return; }
            var sec = document.getElementById('sec-notices');
            if (!sec) { return; }
            if (typeof sec.scrollIntoView === 'function') { sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
            sec.classList.remove('is-flash');
            void sec.offsetWidth;
            sec.classList.add('is-flash');
            window.setTimeout(function () { sec.classList.remove('is-flash'); }, 1300);
          } else if (act === 'hw') {
            HWS.seg = 'daily';
            CSEG = 'hw';
            switchTab('contents');
            setContentsSeg('hw');
          } else if (act === 'mg') {
            CSEG = 'mg';
            switchTab('contents');
            setContentsSeg('mg');
          }
        });
      });
      if (isLive() && myId() && window.YM_MYHOME && window.YM_MYHOME.renderCard) {
        window.YM_MYHOME.renderCard(myHomeEl, { api: DB.myhome, myId: myId() });
      }
    }

    QH('.notice__head').forEach(function (head) {
      head.addEventListener('click', function () {
        var card = head.parentNode;
        var open = card.classList.toggle('is-open');
        head.setAttribute('aria-expanded', String(open));
      });
    });

    QH('[data-copy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        copyCouponText(btn.getAttribute('data-copy'));
      });
    });

    var couponClose = $('#coupon-close');
    if (couponClose) {
      couponClose.addEventListener('click', function () { toggleCoupons(false); });
    }

    /* 공략 썸네일 — 외부 썸네일이 안 뜨면 연못 그림이 그대로 비치게 */
    QH('.guide__img').forEach(function (img) {
      img.addEventListener('error', function () { img.classList.add('is-broken'); });
      img.addEventListener('load', function () { img.classList.add('is-loaded'); });
      if (img.complete && img.naturalWidth) { img.classList.add('is-loaded'); }
    });

    /* v972: 컨텐츠 공략 「더보기」(#guide-more · S.guideOpen) · 홈 공략 「더보기」(#home-guide-more · S.guideHomeOpen) */
    [['#guide-more', 'guideOpen'], ['#home-guide-more', 'guideHomeOpen']].forEach(function (pair) {
      var more = $(pair[0]);
      if (!more) { return; }
      more.addEventListener('click', function () {
        S[pair[1]] = !S[pair[1]];
        renderHome();
      });
    });

    QH('.guide__link--sample').forEach(function (card) {
      var note = function () {
        toast('체험 모드의 예시 카드예요. 실제 문파에서는 올라온 유튜브 영상으로 열려요.');
      };
      card.addEventListener('click', note);
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); note(); }
      });
    });

    QH('[data-del-guide]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        confirmDeleteGuide(btn.getAttribute('data-del-guide'));
      });
    });

    /* 바로가기 · 글 수정 — 누를 수 있는 사람에게만 버튼이 그려져 있습니다 */
    QH('[data-jump]').forEach(function (btn) {
      btn.addEventListener('click', function () { jumpToSection(btn); });
    });

    /* v968: 미리보기(html.ui2) 홈 맨 아래 「연못 소개 · 개인정보 안내」 한 줄 버튼 → 팝업 창 */
    var aboutOpenBtn = $('#about-open');
    if (aboutOpenBtn) { aboutOpenBtn.addEventListener('click', openAboutModal); }

    QH('[data-edit-notice]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-edit-notice');
        var notice = S.notices.filter(function (x) { return x.id === id; })[0];
        if (notice) { openNoticeForm(notice); }
      });
    });

    QH('[data-edit-event]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-edit-event');
        var event = S.events.filter(function (x) { return x.id === id; })[0];
        if (event) { openEventForm(event); }
      });
    });

    QH('[data-edit-coupon]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-edit-coupon');
        var coupon = S.coupons.filter(function (x) { return x.id === id; })[0];
        if (coupon) { openCouponForm(coupon); }
      });
    });

    QH('[data-edit-guide]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var id = btn.getAttribute('data-edit-guide');
        var guide = S.guides.filter(function (x) { return x.id === id; })[0];
        if (guide) { openGuideForm(guide); }
      });
    });

    QH('[data-add]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-add');
        if (kind === 'notice') { openNoticeForm(); }
        else if (kind === 'event') { openEventForm(); }
        else if (kind === 'coupon') { openCouponForm(); }
        else if (kind === 'guide') { openGuideForm(); }
        else if (kind === 'absence') { openAbsenceForm(); }
      });
    });

    QH('[data-del-absence]').forEach(function (btn) {
      btn.addEventListener('click', function () { confirmDeleteAbsence(btn.getAttribute('data-del-absence')); });
    });

    if (admin) {
      QH('[data-del-notice]').forEach(function (btn) {
        btn.addEventListener('click', function () { confirmDeleteNotice(btn.getAttribute('data-del-notice')); });
      });
      QH('[data-pin]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          toggleNoticePin(btn.getAttribute('data-pin'), btn.getAttribute('data-pinned') === '1');
        });
      });
      QH('[data-del-event]').forEach(function (btn) {
        btn.addEventListener('click', function () { confirmDeleteEvent(btn.getAttribute('data-del-event')); });
      });
      QH('[data-del-coupon]').forEach(function (btn) {
        btn.addEventListener('click', function () { confirmDeleteCoupon(btn.getAttribute('data-del-coupon')); });
      });
    }
    /* v967: 미리보기(html.ui2) 쿠폰 팝업 창이 열려 있으면 목록을 새로 그립니다(추가·수정·삭제 뒤 renderHome 이 불릴 때) */
    if (S.ui2) { couponModalUpdate(); aboutModalUpdate(); }
  }

  function waveLabel(wave) {
    if (wave.today_done) { return '오늘의 물결 · ' + (wave.streak || 1) + '일째'; }
    if (wave.streak) { return '오늘의 물결 남기기 · ' + wave.streak + '일 이어가는 중'; }
    return '오늘의 물결 남기기';
  }

  function markAttendance(btn) {
    var wave = (S.me && S.me.wave) || { today_done: false, streak: 0 };
    if (wave.today_done) {
      toast('오늘은 이미 물결을 남기셨어요 · ' + (wave.streak || 1) + '일 연속');
      return;
    }

    if (isLive()) {
      DB.markAttendance().then(function (res) {
        S.me.wave = { today_done: true, streak: res.streak, total: res.total };
        if (S.clan) {
          S.clan.today_waves = (S.clan.today_waves || 0) + (res.already ? 0 : 1);
          S.clan.week_waves = (S.clan.week_waves || 0) + (res.already ? 0 : 1);
        }
        updateWaveButton(btn, S.me.wave);
        toast(res.already ? '오늘은 이미 물결을 남기셨어요 · ' + res.streak + '일 연속' : '물결을 남겼어요 · ' + res.streak + '일 연속 🪷');
      }).catch(function (err) {
        toast(errorMessage(err));
      });
      return;
    }

    var prev = store.get('attendance', null);
    var yesterday = dayKey(addDays(-1));
    var streak = prev && prev.date === yesterday ? (prev.streak || 1) + 1 : 1;
    store.set('attendance', { date: dayKey(new Date()), streak: streak });
    S.attendance = { date: dayKey(new Date()), streak: streak };
    S.me.wave = { today_done: true, streak: streak, total: streak };
    if (S.clan) { S.clan.today_waves = (S.clan.today_waves || 0) + 1; }
    updateWaveButton(btn, S.me.wave);
    toast(streak > 1 ? '물결을 남겼어요 · ' + streak + '일 연속 🪷' : '오늘의 첫 물결을 남겼어요 🪷');
  }

  function updateWaveButton(btn, wave) {
    if (!btn) { return; }
    btn.classList.add('is-done');
    btn.setAttribute('aria-pressed', 'true');
    var label = $('#wave-label', btn);
    if (label) { label.textContent = waveLabel(wave); }
  }

  /* v960 (준형 님 12-25 23:30): 로그인하면 「오늘의 물결」(출석 체크)을 자동으로 남깁니다.
     · 미리보기 스위치(html.ui2)가 켜진 계정에서만 동작합니다 — OFF 화면은 v959 그대로입니다.
     · 앱을 켜거나 로그인했을 때 한 번만 시도합니다(오늘 이미 남겼으면 아무 것도 안 함).
     · 성공하면 markAttendance 와 똑같이 S.me.wave · 문파 오늘/이번 주 물결 수를 갱신하고
       「출석 체크 완료 · N일 연속 🪷」 토스트를 한 번 보여 줍니다. 서버 오류는 조용히 넘어갑니다.
     · 체험 둘러보기(연못손님)는 실제 문파에 출석을 남기지 않습니다. */
  var v2AutoAttendTried = false;
  function v2AutoAttendance() {
    if (!S.ui2) { return; }
    if (!S.me || !S.me.wave) { return; }
    if (S.me.wave.today_done) { return; }
    if (v2AutoAttendTried) { return; }

    if (isLive()) {
      if (isTrialBrowse()) { return; }
      v2AutoAttendTried = true;
      DB.markAttendance().then(function (res) {
        var streak = (res && res.streak) || 1;
        S.me.wave = { today_done: true, streak: streak, total: (res && res.total) || streak };
        if (S.clan) {
          S.clan.today_waves = (S.clan.today_waves || 0) + (res && res.already ? 0 : 1);
          S.clan.week_waves = (S.clan.week_waves || 0) + (res && res.already ? 0 : 1);
        }
        var wb = document.getElementById('wave-btn');
        if (wb) { updateWaveButton(wb, S.me.wave); }
        if (document.body.getAttribute('data-tab-now') === 'me' && typeof renderMe === 'function') { renderMe(); }
        toast('출석 체크 완료 · ' + streak + '일 연속 🪷');
      }, function () { /* 조용히 — 다음에 열 때 다시 확인합니다 */ });
      return;
    }

    /* 로컬(체험 데이터)에서도 손님이 아닌 내 세션으로 들어와 있으면 이 기기의 출석부에 남깁니다 */
    if (!S.user || !S.user.nick || S.user.guest) { return; }
    v2AutoAttendTried = true;
    var prev = store.get('attendance', null);
    var yesterday = dayKey(addDays(-1));
    var streak = prev && prev.date === yesterday ? (prev.streak || 1) + 1 : 1;
    var today = dayKey(new Date());
    store.set('attendance', { date: today, streak: streak });
    S.attendance = { date: today, streak: streak };
    S.me.wave = { today_done: true, streak: streak, total: streak };
    if (S.clan) { S.clan.today_waves = (S.clan.today_waves || 0) + 1; }
    var wb2 = document.getElementById('wave-btn');
    if (wb2) { updateWaveButton(wb2, S.me.wave); }
    if (document.body.getAttribute('data-tab-now') === 'me' && typeof renderMe === 'function') { renderMe(); }
    toast('출석 체크 완료 · ' + streak + '일 연속 🪷');
  }

  /* v967: 아래 손님 초대 링크용 copyText 와 이름이 같아 이 함수가 가려지던 문제를 바로잡습니다 —
     (쿠폰 「복사」는 복사는 되었지만 「복사했어요」 토스트가 뜨지 않았습니다) */
  function copyCouponText(text) {
    var done = function () { toast('쿠폰 코드 ' + text + ' 를 복사했어요'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
    } else {
      fallbackCopy(text, done);
    }
  }
  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); }
    catch (e) { toast('복사가 안 되면 코드를 길게 눌러 선택해 주세요: ' + text); }
    document.body.removeChild(ta);
  }

  /* ============================================================
     채팅
     ============================================================ */
  function bindChat() {
    var form = $('#composer');
    var input = $('#chat-input');
    var chips = $('#chat-chips');

    D.quickChat.forEach(function (text) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'chip';
      btn.textContent = text;
      btn.addEventListener('click', function () {
        sendChat(text);
      });
      chips.appendChild(btn);
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      sendChat(input.value);
    });

    input.addEventListener('input', function () {
      $('#chat-send').disabled = input.value.trim().length === 0;
    });
    $('#chat-send').disabled = true;
  }

  function refreshChat() {
    if (!isLive()) { return; }
    DB.listChat(50).then(function (rows) {
      S.chat = (rows || []).map(mapChat).sort(function (a, b) { return a.id - b.id; });
      renderChat();
    }).catch(function () {});
  }

  function sendChat(raw) {
    var text = String(raw || '').trim().slice(0, 500);
    if (!text) { return; }

    if (isLive()) {
      var input = $('#chat-input');
      var send = $('#chat-send');
      send.disabled = true;
      DB.postChat(text).then(function (msg) {
        input.value = '';
        if (!S.chat.some(function (m) { return m.id === msg.id; })) {
          S.chat.push(mapChat({
            id: msg.id, member_id: msg.member_id, nickname: msg.nickname,
            role: msg.role, kind: 'text', body: msg.body, created_at: msg.created_at
          }));
          renderChat();
        }
        scrollChat(true);
      }).catch(function (err) {
        toast(errorMessage(err));
        send.disabled = false;
      });
      return;
    }

    var msg = {
      id: 'm-' + Date.now(),
      member_id: 'guest',
      nickname: S.user ? S.user.nick : '연못손님',
      roleLabel: '체험',
      kind: 'text',
      body: text,
      created_at: new Date().toISOString(),
      mine: true
    };
    S.chat.push(msg);

    if (!S.firstSendNoted && !store.get('firstSendNoted', false)) {
      S.chat.push({
        id: 'sys-' + Date.now(),
        member_id: null,
        nickname: null,
        roleLabel: '',
        kind: 'system',
        body: '체험 모드 안내 · 지금 보낸 메시지는 이 기기에만 남고 다른 문파원에게는 전달되지 않아요.',
        created_at: new Date(Date.now() + 1).toISOString(),
        mine: false
      });
      store.set('firstSendNoted', true);
      S.firstSendNoted = true;
    }

    persistTrialChat();
    renderChat();
    $('#chat-input').value = '';
    $('#chat-send').disabled = true;
    scrollChat(true);
  }

  function scrollChat(smooth) {
    var list = $('#chat-list');
    if (!list) { return; }
    window.requestAnimationFrame(function () {
      if (smooth && list.scrollTo) {
        list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
      } else {
        list.scrollTop = list.scrollHeight;
      }
    });
  }

  function renderChat() {
    var notice = $('#chat-notice');
    if (notice) {
      notice.textContent = isLive()
        ? '문파 채팅방이에요. 보낸 메시지는 문파원 모두에게 바로 보여요. 서로의 속도를 존중해 주세요.'
        : '체험용 대화방이에요. 보낸 메시지는 이 기기에만 저장되고 다른 사람에게는 전달되지 않아요.';
    }

    var list = $('#chat-list');
    if (!list) { return; }
    if (!S.chat.length) {
      list.innerHTML = '<div class="msg--system">아직 대화가 없어요. 먼저 인사 한마디 건네볼까요?</div>';
      return;
    }

    var admin = isAdmin();
    var html = '';
    S.chat.forEach(function (m) {
      if (m.kind === 'system') {
        html += '<div class="msg--system">' + esc(m.body) + '</div>';
        return;
      }
      var who = m.mine ? '나' : (m.nickname || '문파원');
      var chatAvatar = m.mine ? myAvatarValue() : (m.avatar || memberAvatarByName(m.nickname));
      html += '<div class="msg' + (m.mine ? ' msg--mine' : '') + '">' +
        avatarSpan('msg__avatar', m.nickname || '연', chatAvatar) +
        '<div class="msg__col">' +
        '<div class="msg__who"><span>' + esc(who) + '</span>' +
        (m.roleLabel ? '<span class="msg__role">' + esc(m.roleLabel) + '</span>' : '') +
        (admin ? '<button type="button" class="msg__del" data-del-msg="' + esc(m.id) + '" aria-label="메시지 지우기">지우기</button>' : '') +
        '</div>' +
        '<div class="msg__bubble">' + esc(m.body) + '</div>' +
        '<div class="msg__time">' + timeLabel(m.created_at) + '</div>' +
        '</div></div>';
    });
    list.innerHTML = html;
    scrollChat(false);

    if (admin) {
      $$('[data-del-msg]', list).forEach(function (btn) {
        btn.addEventListener('click', function () { confirmDeleteMessage(btn.getAttribute('data-del-msg')); });
      });
    }
  }

  /* ============================================================
     도감 (v538 — 무기·도술·가호 강화 / 사냥터·몹 자료를 한곳에)
     ============================================================ */
  var CODEX_SECTIONS = [
    { key: 'gear', title: '장비', sub: '강화 · 돌파 · 각성', mark: '검', ready: true },
    { key: 'dosul', title: '도술', sub: '도술 아이콘·등급·쿨', mark: '술', ready: true },
    { key: 'buff', title: '버프도감', sub: '버프·디버프 380종 · 아이콘', mark: '버', ready: true },
    { key: 'blessing', title: '가호', sub: '가호 100종 · 강화·개방·돌파', mark: '호', ready: true },
    { key: 'field', title: '사냥터', sub: '권장 전투력 · 몬스터 목록', mark: '터', ready: true },
    { key: 'monster', title: '몬스터', sub: '몬스터 능력치 · 아이콘', mark: '몬', ready: true },
    { key: 'treasure', title: '보물상자', sub: '지역 19곳 · 상자 91개', mark: '상', ready: true },
    { key: 'yeondan', title: '연단', sub: '개방 30 · Lv.300', mark: '단', ready: true }
  ];

  /* v540 — 도감 · 장비. 값은 클라이언트 표(fbdata*.bytes)에서 뽑아 js/codex-gear-data.js 에 넣었습니다.
     강화·개방·돌파는 도깨비툴·게임라운지 표와 대조해 일치했습니다. */
  var GEAR = (typeof window !== 'undefined' && window.CODEX_GEAR) || null;
  var CODEX = { gearOpen: false, dosulOpen: false, monOpen: false, monStyle: '전체', dosulStyle: '전체',
    gearTab: 'info', gearEnh: 0, gearItem: 0, gearTr: 0, kind: 'Weapon', enhRange: '전체', dosulTab: 'info', dosulRange: '전체', dosulSkill: null, dosulDetailTab: 'info', dosulLv: 0, dosulCalcCur: 0, dosulCalcGoal: 10, dosulTrans: 0, dosulChainOpen: false, blessingOpen: false, buffOpen: false, buffId: null, buffQ: '', buffFilter: '전체', yeondanOpen: false, ydGroup: 0, blessingId: null, blessingLv: 0, blessingTr: 0, blessTab: 'info', blessRange: '전체', blessGrade: '전설', monQ: '', blessSlot: '전체', blessMoon: '전체', fieldOpen: false, fieldZone: null, fieldQ: '', fieldStage: '전체', fieldDrop: null, fieldStageNo: null, nakwhaDrop: null, treasureOpen: false, treasureRegion: null, fieldCat: 'field', monName: null, fieldNoMon: false, ydCalcOpen: 0, ydCalcLv: 10, grade: 'Legendary', part: 'Sword', from: 0, to: 10 };
  var CODEX_CREDIT = '도감 내 게임 이미지의 저작권은 「도깨비의 세계」에 있습니다.<br>관리자 요청 시 즉시 삭제될 수 있습니다.';
  var GEAR_RATE_GROUP = { Normal: 'DefaultProb_Max1', Rare: 'DefaultProb_Max3', Heroic: 'DefaultProb_Max5', Legendary: 'DefaultProb' };
  var GEAR_MAT_KO = { '110000000': '요혼석', '110000040': '금강 요혼석' };


  /* v545 — 재료·엽전 아이콘. 이미지는 assets/mat/*.webp (도깨비툴 아이템 사전 이름 대조). */
  var MAT_ICON = {
    coin: './assets/mat/coin.webp',
    book_Normal: './assets/mat/book_normal.webp',
    book_Rare: './assets/mat/book_rare.webp',
    book_Heroic: './assets/mat/book_epic.webp',
    book_Legendary: './assets/mat/book_legend.webp',
    soul_common: './assets/mat/soul_common.webp',
    soul_heaven: './assets/mat/soul_heaven.webp',
    soul_diamond: './assets/mat/soul_diamond.webp',
    /* v643 — 12/18 오전 패치로 서광·청휘·하광의 곡옥이 「초승달 곡옥」 한 종류로 합쳐졌습니다.
       v759 — 초승달 곡옥 그림을 연단 상점의 「초승달 곡옥」 칸 아이콘(준형 님 12/18 게임 화면에서 확인한 그림)으로 바꿨습니다.
       은색 임시 그림을 쓰던 것을 초록 곡옥 그림으로 교체합니다. 세 키 모두 같은 그림을 가리킵니다. */
    orb_cheonghwi: './assets/mat/orb_crescent.png',
    orb_seogwang: './assets/mat/orb_crescent.png',
    orb_hagwang: './assets/mat/orb_crescent.png',
    /* 임시: 게임 화면에서 잘라낸 도술강화요령서 아이콘. 진짜 아이콘 리소스가 나오면 이 파일만 교체 */
    tmp_dosul_manual: './assets/mat/tmp_dosul_manual.webp'
  };

  function matImg(key, cls) {
    var src = MAT_ICON[key];
    if (!src) { return ''; }
    return '<img class="' + cls + '" src="' + src + '" alt="" loading="lazy">';
  }

  /* 아이콘 위 · 이름·수량 아래 */
  function matChip(key, name, value) {
    return '<span class="mat-chip">' + matImg(key, 'mat-chip__ic') +
      '<span class="mat-chip__name">' + esc(name) + '</span>' +
      (value ? '<span class="mat-chip__val">' + esc(value) + '</span>' : '') + '</span>';
  }

  /* 표 칸 안에서는 아이콘 옆에 글씨 */
  function matInline(key, text) {
    return '<span class="mat-inline">' + matImg(key, 'mat-inline__ic') + '<span>' + esc(text) + '</span></span>';
  }

  function gearMatKey(id) {
    var n = String(id);
    if (n === '110000000') { return 'soul_common'; }
    if (n === '110000040') { return 'soul_diamond'; }
    return null;
  }

  function gearMatChips(map) {
    if (!map) { return '—'; }
    var keys = Object.keys(map);
    if (!keys.length) { return '—'; }
    return keys.map(function (k) {
      var name = GEAR_MAT_KO[k] || ('재료 ' + k);
      return matInline(gearMatKey(k), name + ' ' + gearNum(map[k]) + '개');
    }).join(' ');
  }

  function matKeyTranscend(id) {
    if (id === 4) { return 'book_' + CODEX.grade; }
    if (id === 24) { return (CODEX.grade === 'Heroic' || CODEX.grade === 'Legendary') ? 'soul_heaven' : 'soul_common'; }
    if (id === 44) { return 'soul_common'; }
    return null;
  }

  function gearNum(n) {
    if (n === null || n === undefined || n === '') { return '—'; }
    return Number(n).toLocaleString('ko-KR');
  }

  function gearPartInfo(key) {
    if (!GEAR) { return null; }
    for (var i = 0; i < GEAR.parts.length; i += 1) {
      if (GEAR.parts[i].key === key) { return GEAR.parts[i]; }
    }
    return null;
  }

  function gearCostKey() {
    var part = gearPartInfo(CODEX.part);
    return 'Cost_' + CODEX.grade + '_' + (part ? part.kind : 'Weapon');
  }

  function gearEnhanceCost() {
    var part = gearPartInfo(CODEX.part);
    var key = CODEX.grade + '_' + (part ? part.kind : 'Weapon');
    return (GEAR && GEAR.enhanceCost[key]) || [];
  }

  function gearEnhanceStat() {
    return (GEAR && GEAR.enhanceStat[CODEX.part + '_' + CODEX.grade]) || [];
  }

  function gearOpenCostRow(step) {
    var costs = (GEAR && GEAR.openCost[gearCostKey()]) || [];
    for (var i = 0; i < costs.length; i += 1) {
      if (costs[i][0] === step) { return costs[i]; }
    }
    return null;
  }

  function gearOpenStepForLevel(lv) {
    return (lv > 0 && lv % 10 === 0) ? Math.floor(lv / 10) : 0;
  }

  function gearMaxLevel() {
    var rows = gearEnhanceCost();
    return rows.length ? rows[rows.length - 1][0] : 0;
  }

  /* 돌파 재료 이름 — 일반·희귀는 요혼석, 영웅·전설은 요혼석·천요석 (도깨비툴·게임라운지 표기) */
  function gearTranscendLabel(id) {
    if (id === 4) { return '강화 비법서'; }
    if (id === 24) { return (CODEX.grade === 'Heroic' || CODEX.grade === 'Legendary') ? '천요석' : '요혼석'; }
    if (id === 44) { return '요혼석'; }
    return '재료 ' + id;
  }

  function gearMatText(map) {
    if (!map) { return '—'; }
    var keys = Object.keys(map);
    if (!keys.length) { return '—'; }
    return keys.map(function (k) {
      var name = GEAR_MAT_KO[k] || ('재료 ' + k);
      return name + ' ' + gearNum(map[k]) + '개';
    }).join(' · ');
  }

  function gearTable(head, rows) {
    var html = '<div class="codex-table-wrap"><table class="codex-table"><thead><tr>';
    head.forEach(function (h) { html += '<th>' + esc(h) + '</th>'; });
    html += '</tr></thead><tbody>';
    rows.forEach(function (r) {
      var cells = (r && r.cells) ? r.cells : r;
      var attrs = (r && r.attrs) ? r.attrs : '';
      html += '<tr' + attrs + '>';
      cells.forEach(function (c, idx) {
        var inner = (c && typeof c === 'object' && c.raw !== undefined) ? c.raw : esc(String(c));
        var span = (c && typeof c === 'object' && c.span) ? ' colspan="' + c.span + '"' : '';
        html += '<td' + (idx === 0 ? ' class="codex-table__key"' : '') + span + '>' + inner + '</td>';
      });
      html += '</tr>';
    });
    html += '</tbody></table></div>';
    return html;
  }

  /* v664 — 연단 성장. 계열 이름은 준형 님 지시대로, 값은 원본 표에서 확인한 것만 채웁니다. */
  var YEONDAN = (typeof window !== 'undefined' && window.YM_YEONDAN) || null;
  function ydpNum(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function ydpAttr(v) {
    if (v === null || v === undefined) { return '미확인'; }
    return (Math.round(v * 100) / 100).toString();
  }
  function ydOpenData(n) {
    var lb = (YEONDAN && YEONDAN.lb) || [];
    var i = Math.max(0, Math.min(lb.length - 1, (n || 1) - 1));
    return lb[i] || null;
  }
  /* 개방 탭 드래그 중 가벼운 텍스트(구간·조건·개방 후) 갱신 */
  function paintOpenLight(n) {
    var body = $('#codex-body');
    if (!body) { return; }
    var lb = YEONDAN.lb || [];
    var canOpen = n < lb.length;
    var lo = n * 10 + 1, hi = n * 10 + 10;
    var cur = canOpen ? (lb[n] || {}) : {};
    var stg = $('[data-yd-stagelabel]', body);
    if (stg) { stg.textContent = '현재 ' + n + '개방'; }
    var stv = $('[data-yd-stagelv]', body);
    if (stv) { stv.textContent = '올리는 구간 Lv.' + lo + '~' + hi; }
    var cond = $('[data-yd-opencond]', body);
    if (cond) {
      var costTxt = (cur.count == null) ? '확인 중' : (YD_MAT.low + ' ' + ydpNum(cur.count) + '개');
      var coinTxt = (cur.coin == null) ? '확인 중' : ('엽전 ' + ydpNum(cur.coin));
      cond.innerHTML = '<span>' + (canOpen
          ? ('여섯 능력치 <b>Lv.' + hi + '</b> 채우면 <b>' + (n + 1) + '개방 가능</b>')
          : ('여섯 능력치 <b>Lv.' + hi + '</b>까지 · <b>마지막 구간</b>')) + '</span>' +
        (canOpen ? ('<span>비용: <b>' + costTxt + '</b> · <b>' + coinTxt + '</b></span>' +
          '<span>개방 후 <b>Lv.' + (hi + 1) + '</b></span>') : '');
    }
    var sub = $('[data-yd-lbsub]', body);
    if (sub) {
      sub.textContent = canOpen
        ? (n + '개방에서 개방하면 ' + (n + 1) + '개방이 됩니다. 값은 ' + (n + 1) + '회차 기준입니다.')
        : (n + '개방은 개방 없이 성장만 하는 구간입니다.');
    }
  }

  function renderYeondanScreen() {
    var ydTabs = [['growth', '성장'], ['table', '표'], ['shop', '상점']];
    var tab = 'growth';
    ydTabs.forEach(function (t) { if (CODEX.ydTab === t[0]) { tab = t[0]; } });
    /* v742 (준형 님 지시): 화살표 옆 한 줄 제목 「연단도감」 · 중복 큰 제목 제거 · 성장 안내 부제는 성장 탭에서만 */
    var ydSub = tab === 'growth' ? '<p class="screen__sub">연단 성장은 30단계(레벨 Lv.1~300)이고, 개방은 29회까지입니다. 능력치 여섯 가지를 따로 올립니다.</p>' : '';
    var html = '<div class="screen-bar">' + codexBack() + '<span class="screen-bar__kicker">연단도감</span></div>' +
      (ydSub ? '<header class="screen__head">' + ydSub + '</header>' : '');
    if (!YEONDAN || !YEONDAN.groups) {
      return html + '<p class="screen__sub">연단 자료를 불러오지 못했어요.</p>';
    }
    html += '<div class="yd-tabs">';
    ydTabs.forEach(function (t) {
      html += '<button type="button" class="yd-tab' + (tab === t[0] ? ' is-on' : '') + '" data-yd-tab="' + t[0] + '">' + t[1] + '</button>';
    });
    html += '</div>';
    if (tab === 'table') { return html + renderYeondanTable(); }
    if (tab === 'shop') { return html + renderYeondanShop(); }
    return html + renderYeondanGrowth();
  }
  /* 연단 개방 재료 이름 — 한 곳에서 바꾸면 화면 전체에 반영됩니다.
     v715(준형님 12/18): 1~19회차는 요혼석, 20~29회차는 금강요혼석.
     12/19 준형님 지시 「연단은 무결한 화금석」 반영 대기 — 아래 두 값만 바꾸면 됩니다. */
  var YD_MAT = {
    low: '요혼석',
    high: '금강요혼석',
    highNote: '20회차부터 개방 재료가 금강요혼석으로 바뀝니다.'
  };
  function ydOpenMatName(n) { return (n + 1) <= 19 ? YD_MAT.low : YD_MAT.high; }
  /* v906 (2026-12-24): 연단 등급 범위 — 하급 Lv.1~100 · 중급 Lv.101~200 · 상급 Lv.201~300 (클라이언트 표 기준) */
  function ydTierName(n) { return (n + 1) <= 10 ? '하급 연단고' : ((n + 1) <= 20 ? '중급 연단고' : '상급 연단고'); }
  function ydTierRange(n) { return (n + 1) <= 10 ? 'Lv.1~100' : ((n + 1) <= 20 ? 'Lv.101~200' : 'Lv.201~300'); }
  function ydOpenMatSummary() {
    var lb = YEONDAN.lb || [];
    var a = 0, b = 0;
    lb.forEach(function (x, i) { if ((i + 1) <= 19) { a += x.count || 0; } else { b += x.count || 0; } });
    return YD_MAT.low + ' ' + ydpNum(a) + '개 · ' + YD_MAT.high + ' ' + ydpNum(b) + '개';
  }

  /* v713 (준형님 12/18): 개방·계산 탭을 「성장」 하나로 합쳤습니다.
     두 바 → 조건 줄 → 다음 개방에서 오르는 능력치 → 여기까지 누적 능력치 → 필요한 재화 순서입니다. */
  function renderYeondanGrowth() {
    var lb = YEONDAN.lb || [];
    var stages = (YEONDAN.groups[0] && YEONDAN.groups[0].rows) ? YEONDAN.groups[0].rows.length : 30;
    var openMax = lb.length || (stages - 1);
    var N = Math.max(0, Math.min(openMax, (CODEX.ydCalcOpen == null ? 0 : CODEX.ydCalcOpen)));
    var M = Math.max(1, Math.min(10, CODEX.ydCalcLv || 10));
    var lo = N * 10 + 1;
    var lvAbs = lo + M - 1;
    var canOpen = N < openMax;
    var t = ydCalcTotals(N + 1, M);
    var html = '';

    html += '<div class="yd-openpick">' +
      '<div class="yd-openpick__row"><span class="yd-openpick__lab">개방</span>' +
      '<span class="yd-numwrap">' +
        '<button type="button" class="yd-step" data-yd-step="calcopen" data-dir="-1" aria-label="개방 하나 줄이기">−</button>' +
        '<input type="number" class="yd-numin" data-yd-calcopeninput inputmode="numeric" min="0" max="' + openMax + '" step="1" value="' + N + '" aria-label="개방"><span class="yd-numunit">개방</span>' +
        '<button type="button" class="yd-step" data-yd-step="calcopen" data-dir="1" aria-label="개방 하나 늘리기">+</button>' +
      '</span></div>' +
      '<input type="range" class="yd-range" min="0" max="' + openMax + '" step="1" value="' + N + '" data-yd-calcopen aria-label="개방">' +
      '<div class="yd-openpick__row" style="margin-top:10px"><span class="yd-openpick__lab">올리는 레벨</span>' +
      '<span class="yd-numwrap">' +
        '<button type="button" class="yd-step" data-yd-step="calclv" data-dir="-1" aria-label="레벨 하나 줄이기">−</button>' +
        '<span class="yd-numunit">Lv.</span><input type="number" class="yd-numin" data-yd-calclvinput inputmode="numeric" min="1" max="' + (stages * 10) + '" step="1" value="' + lvAbs + '" aria-label="올리는 레벨"><span class="yd-numsub" data-yd-calclvsub>(' + M + '/10)</span>' +
        '<button type="button" class="yd-step" data-yd-step="calclv" data-dir="1" aria-label="레벨 하나 늘리기">+</button>' +
      '</span></div>' +
      '<input type="range" class="yd-range" min="1" max="' + (stages * 10) + '" step="1" value="' + lvAbs + '" data-yd-calclv aria-label="올리는 레벨">' +
      '</div>';

    if (N >= 18) {
      html += '<p class="yd-matnote">' + YD_MAT.highNote + '</p>';
    }
    html += '<div class="yd-opencond"><span data-yd-calccond1>' + (canOpen
        ? ('여섯 능력치 <b>Lv.' + (lo + 9) + '</b> 채우면 <b>' + (N + 1) + '개방 가능</b>')
        : ('여섯 능력치 <b>Lv.' + (lo + 9) + '</b>까지 · <b>마지막 구간</b>')) + '</span>' +
      '<span data-yd-calccond2>' + (canOpen ? ('개방 후 <b>Lv.' + (lo + 10) + '</b>') : '') + '</span></div>';

    var prevIdx = canOpen ? (N - 1) : (openMax - 2);
    var prevVals = (prevIdx >= 0 && lb[prevIdx] && lb[prevIdx].vals) ? lb[prevIdx].vals : [0, 0, 0, 0, 0, 0];
    var showVals = canOpen
      ? ((lb[N] || {}).vals || [])
      : (((lb[openMax - 1] || {}).vals) || [0, 0, 0, 0, 0, 0]);
    html += '<div class="menu-card"><h3 class="menu-card__title">' + (canOpen ? '다음 개방에서 바뀌는 능력치' : (openMax + '개방 능력치')) + '</h3>' +
      '<p class="screen__sub" style="margin:0 0 6px">' + (canOpen
        ? ((N + 1) + '회차 개방 후 값입니다. 앞 숫자는 지금 ' + N + '개방 값이고, 괄호는 오르는 만큼입니다.')
        : ('개방 값은 회차마다 그 값으로 바뀌고 더하지 않습니다. 괄호는 직전 개방보다 오르는 만큼입니다.')) +
      ' <span class="yd-est">개방 능력치가 누적 표시값인지는 클라이언트 표에 표기가 없어 추정입니다.</span></p>';
    YEONDAN.names.forEach(function (nm, i) {
      var v = showVals[i] == null ? null : Math.round(showVals[i] * 100) / 100;
      var pv = prevVals[i] == null ? null : Math.round(prevVals[i] * 100) / 100;
      var inc = (v == null || pv == null) ? null : Math.round((v - pv) * 100) / 100;
      html += '<div class="yd-statrow"><span class="yd-statrow__nm">' + esc(nm) + '</span>' +
        '<span class="yd-statrow__val">' + ((canOpen && pv != null) ? '<span class="yd-statrow__from">' + ydpNum(pv) + ' →</span> ' : '') +
        '<b>' + (v == null ? '확인 중' : ydpNum(v)) + '</b>' +
        (inc == null ? '' : ' <span class="yd-statrow__from">(+' + ydpNum(inc) + ')</span>') + '</span></div>';
    });
    /* v735: 개방 1회 비용은 아래 「필요한 재화」 카드의 「다음 개방」 줄에 있어 여기서는 뺍니다 */
    html += '</div>';

    /* (3-2) 능력치 1레벨당 (steps 표 값) */
    var gr = (YEONDAN.groups[0] && YEONDAN.groups[0].rows) ? (YEONDAN.groups[0].rows[N] || {}) : {};
    var tierNm = ydTierName(N) + ' · ' + ydTierRange(N);
    html += '<div class="menu-card"><h3 class="menu-card__title">능력치 1레벨당 오르는 값</h3>' +
      '<p class="screen__sub" style="margin:0 0 6px">Lv.' + lo + '~' + (lo + 9) + ' 구간에서 한 칸 오를 때입니다. 클라이언트 표에 단위 표기가 없어, 이 값이 레벨마다 오르는 값인지 구간 합계인지는 추정입니다.</p>';
    YEONDAN.names.forEach(function (nm, i) {
      var g = YEONDAN.groups[i] || YEONDAN.groups[0];
      var row = (g && g.rows) ? (g.rows[N] || {}) : {};
      html += '<div class="yd-statrow"><span class="yd-statrow__nm">' + esc(nm) + '</span>' +
        '<span class="yd-statrow__val">+<b>' + (row.attr == null ? '확인 중' : ydpNum(row.attr)) + '</b></span></div>';
    });
    html += '<div class="yd-costline"><span>' + tierNm + ' ' + (gr.count == null ? '확인 중' : ydpNum(gr.count) + '개') + ' · 엽전 ' + (gr.cost == null ? '확인 중' : ydpNum(gr.cost)) + '</span></div>';
    html += '</div>';

    html += '<div class="menu-card"><h3 class="menu-card__title">여기까지 누적 능력치 <span class="codex-count">' + N + '개방 Lv.' + lvAbs + ' 기준</span></h3>' +
      '<p class="screen__sub" style="margin:0 0 6px" data-yd-calcsub>성장 능력치에 그 회차 개방 값을 더한 총합입니다. 개방 값은 회차마다 그 값으로 바뀝니다.</p>';
    YEONDAN.names.forEach(function (nm, i) {
      var grow = Math.round(t.attrs[i] * 100) / 100;
      var bonus = Math.round(t.openVals[i] * 100) / 100;
      html += '<div class="yd-statrow yd-statrow--calc"><span class="yd-statrow__nm">' + esc(nm) + '</span>' +
        '<span class="yd-statrow__val"><b>+' + ydpNum(Math.round((grow + bonus) * 100) / 100) + '</b>' +
        '<span class="yd-statrow__from">성장 +' + ydpNum(grow) + ' · 개방 ' + ydpNum(bonus) + '</span></span></div>';
    });
    html += '</div>';

    html += '<div class="menu-card"><h3 class="menu-card__title">필요한 재화 <span class="codex-count">' + N + '개방 Lv.' + lvAbs + ' 기준</span></h3>' +
      '<p class="screen__sub" style="margin:0 0 6px">위 누적 능력치와 같은 목표까지 드는 값입니다.</p>' +
      (t.openMatLow || t.openMatHigh
        ? ('<div class="yd-costline"><span>' +
            (t.openMatLow ? matInline('soul_common', '요혼석 ' + ydpNum(t.openMatLow) + '개') : '') +
            (t.openMatHigh ? ((t.openMatLow ? ' ' : '') + matInline('soul_diamond', '금강요혼석 ' + ydpNum(t.openMatHigh) + '개')) : '') +
            '</span><span class="yd-costline__note">개방 ' + (t.N - 1) + '회차까지</span></div>')
        : '') +
      '<div class="yd-costline"><span class="yd-costline__coin">엽전 ' + ydpNum(t.coinAll) + '</span>' +
      '<span class="yd-costline__note">성장 ' + ydpNum(t.coinGrow) + ' + 개방 ' + ydpNum(t.coinOpen) + '</span></div>' +
      '<div class="yd-costline"><span>하급 연단고 ' + ydpNum(t.mats.low) + '개</span>' +
      '<span>중급 연단고 ' + ydpNum(t.mats.mid) + '개</span>' +
      '<span>상급 연단고 ' + ydpNum(t.mats.high) + '개</span></div>';
    if (canOpen) {
      var nx = lb[N] || {};
      html += '<div class="yd-costline yd-costline--next"><span>다음 개방(' + (N + 1) + '회차): ' + ydOpenMatName(N) + ' ' + (nx.count == null ? '확인 중' : ydpNum(nx.count) + '개') + ' · 엽전 ' + (nx.coin == null ? '확인 중' : ydpNum(nx.coin)) + '</span></div>';
    }
    html += '</div>';
    return html;
  }

  function renderYeondanOpen() {
    var lb = YEONDAN.lb || [];
    /* v706 (준형님 12/18 확정): 개방 회차는 0개방에서 시작합니다.
       n개방의 올리는 구간은 Lv.(10n+1)~10(n+1)이고, 개방하면 Lv.10(n+1)+1이 됩니다.
       개방은 0~28개방에서 할 수 있고(비용·보상은 lb[n]), 29개방은 개방 없이 성장만 하는 구간입니다. */
    var growthStages = (YEONDAN.groups[0] && YEONDAN.groups[0].rows) ? YEONDAN.groups[0].rows.length : 30;
    var openMax = lb.length || (growthStages - 1);
    var open = Math.max(0, Math.min(openMax, CODEX.ydOpen || 0));
    var canOpen = open < openMax;
    var cur = canOpen ? (lb[open] || {}) : {};
    var lo = open * 10 + 1, hi = open * 10 + 10;
    var lv = Math.max(lo, Math.min(hi, CODEX.ydLv || hi));
    var html = '';
    html += '<div class="yd-openpick">' +
      '<div class="yd-openpick__row"><span class="yd-openpick__lab">개방 회차</span>' +
      '<span class="yd-numwrap">' +
        '<button type="button" class="yd-step" data-yd-step="open" data-dir="-1" aria-label="개방 하나 줄이기">−</button>' +
        '<input type="number" class="yd-numin" data-yd-openinput inputmode="numeric" min="0" max="' + openMax + '" step="1" value="' + open + '" aria-label="개방 회차"><span class="yd-numunit">개방</span>' +
        '<button type="button" class="yd-step" data-yd-step="open" data-dir="1" aria-label="개방 하나 늘리기">+</button>' +
      '</span></div>' +
      '<input type="range" class="yd-range" min="0" max="' + openMax + '" step="1" value="' + open + '" data-yd-openrange aria-label="개방 회차">' +
      '</div>';
    var sumVals = [0, 0, 0, 0, 0, 0], sumMat = 0, sumCoin = 0;
    lb.forEach(function (x) {
      (x.vals || []).forEach(function (v, i) { sumVals[i] += v; });
      sumMat += x.count || 0;
      sumCoin += x.coin || 0;
    });
    var vals = canOpen ? (cur.vals || []) : sumVals;
    html += '<div class="menu-card yd-lbcard"><h3 class="menu-card__title">' +
      (canOpen ? '개방 획득 능력치' : (open + '개방까지 개방 보상 합계')) + '</h3>' +
      '<p class="screen__sub" style="margin:0 0 6px" data-yd-lbsub>' + (canOpen
        ? (open + '개방에서 개방하면 ' + (open + 1) + '개방이 됩니다. 값은 ' + (open + 1) + '회차 기준입니다.')
        : (open + '개방은 마지막이라 더 개방이 없습니다. 위 값은 ' + lb.length + '번 개방해서 받은 보상 합계입니다.')) + '</p>';
    YEONDAN.names.forEach(function (nm, i) {
      var v = vals[i] == null ? null : Math.round(vals[i] * 100) / 100;
      var txt = (v == null) ? '확인 중' : ydpNum(v);
      html += '<div class="yd-statrow"><span class="yd-statrow__nm">' + esc(nm) + '</span>' +
        '<span class="yd-statrow__val">' + (canOpen ? '<span class="yd-statrow__from">0</span> → ' : '') +
        '<b data-yd-lbval="' + i + '">' + txt + '</b></span></div>';
    });
    if (!canOpen) {
      html += '<div class="yd-costline yd-costline--total"><span>개방 ' + lb.length + '회 총 필요: ' + ydOpenMatSummary() + ' · 엽전 ' + ydpNum(sumCoin) + '</span></div>';
    }
    html += '</div>';
    var afterLv = hi + 1;
    html += '<div class="yd-stage"><b data-yd-stagelabel>현재 ' + open + '개방</b> <span class="yd-lv" data-yd-stagelv>올리는 구간 Lv.' + lo + '~' + hi + '</span></div>';
    html += '<div class="yd-lvpick"><span class="yd-openpick__lab">올리는 레벨</span>' +
      '<span class="yd-numwrap">' +
        '<button type="button" class="yd-step" data-yd-step="lv" data-dir="-1" aria-label="레벨 하나 줄이기">−</button>' +
        '<span class="yd-numunit">Lv.</span><input type="number" class="yd-numin" data-yd-lvinput inputmode="numeric" min="' + lo + '" max="' + hi + '" step="1" value="' + lv + '" aria-label="올리는 레벨">' +
        '<button type="button" class="yd-step" data-yd-step="lv" data-dir="1" aria-label="레벨 하나 늘리기">+</button>' +
      '</span>' +
      '<input type="range" class="yd-range" min="' + lo + '" max="' + hi + '" step="1" value="' + lv + '" data-yd-lvrange aria-label="올리는 레벨">' +
      '</div>';
    var costTxt = (cur.count == null) ? '확인 중' : ('요혼석 ' + ydpNum(cur.count) + '개');
    var coinTxt = (cur.coin == null) ? '확인 중' : ('엽전 ' + ydpNum(cur.coin));
    html += '<div class="yd-opencond" data-yd-opencond><span>' + (canOpen
        ? ('여섯 능력치 <b>Lv.' + hi + '</b> 채우면 <b>' + (open + 1) + '개방 가능</b>')
        : ('여섯 능력치 <b>Lv.' + hi + '</b>까지 · <b>마지막 구간</b>')) + '</span>' +
      (canOpen ? ('<span>비용: <b>' + costTxt + '</b> · <b>' + coinTxt + '</b></span>' +
        '<span>개방 후 <b>Lv.' + afterLv + '</b></span>') : '') + '</div>';
    html += '<div class="yd-cards">';
    YEONDAN.names.forEach(function (nm, i) {
      var g = YEONDAN.groups[i] || YEONDAN.groups[0];
      var row = g && g.rows ? (g.rows[open] || {}) : {};
      var tier = (open + 1) <= 10 ? '하급' : ((open + 1) <= 20 ? '중급' : '상급');
      html += '<div class="yd-card"><div class="yd-card__nm">' + esc(nm) + '</div>' +
        '<div class="yd-card__lv" data-yd-cardlv="' + i + '">Lv.' + lv + '</div>' +
        '<div class="yd-card__up">능력치<br><b data-yd-cardup="' + i + '">+' + (row.attr == null ? '확인 중' : ydpNum(row.attr)) + '</b></div>' +
        '<div class="yd-card__cost">' + tier + ' 연단고 ' + (row.count == null ? '?' : ydpNum(row.count)) + '개 · 엽전 ' + (row.cost == null ? '?' : ydpNum(row.cost)) + '</div>' +
        '<div class="yd-card__prog"><span data-yd-cardprog="' + i + '">' + (lv - lo + 1) + '</span>/10</div>' +
        '<div class="yd-card__bar"><span data-yd-cardbar="' + i + '" style="width:' + ((lv - lo + 1) * 10) + '%"></span></div>' +
        '</div>';
    });
    html += '</div>';
    html += '<p class="screen__sub">개방은 레벨업 다음에 옵니다. 여섯 능력치를 그 회차 구간 끝(1개방은 Lv.10)까지 올린 뒤 개방을 누르면 Lv.11이 되고, 다음 구간은 Lv.11~20입니다. 능력치 값은 Lv 하나 오를 때 오르는 값입니다. 회차별 재화는 표 탭에서 볼 수 있어요.</p>';
    return html;
  }
  /* v683 (오즈 기준 12/18): 목표 개방·Lv까지 누적 능력치와 총 필요 재화를 셉니다.
     성장 능력치(단계별 Lv 값)와 개방 보상 능력치(개방 비용표 값)는 원본에서 따로 오는 값이라
     한 칸에 합치지 않고 나눠서 보여 줍니다. */
  function ydCalcTotals(openN, lvM) {
    var stages = (YEONDAN.groups[0] && YEONDAN.groups[0].rows) ? YEONDAN.groups[0].rows.length : 30;
    var N = Math.max(1, Math.min(stages, openN || 1));
    var M = Math.max(1, Math.min(10, lvM || 10));
    var attrs = [0, 0, 0, 0, 0, 0];
    var mats = { low: 0, mid: 0, high: 0 };
    var coinGrow = 0;
    YEONDAN.names.forEach(function (nm, i) {
      var g = YEONDAN.groups[i] || YEONDAN.groups[0];
      var rows = (g && g.rows) || [];
      for (var st = 1; st <= N; st += 1) {
        var r = rows[st - 1] || {};
        var lvs = (st < N) ? (r.slots || 10) : M;
        if (r.attr != null) { attrs[i] += r.attr * lvs; }
        if (r.count != null) {
          if (st <= 10) { mats.low += r.count * lvs; } else if (st <= 20) { mats.mid += r.count * lvs; } else { mats.high += r.count * lvs; }
        }
        if (r.cost != null) { coinGrow += r.cost * lvs; }
      }
    });
    var openMat = 0, openMatLow = 0, openMatHigh = 0, coinOpen = 0, openVals = [0, 0, 0, 0, 0, 0];
    /* v743 (준형 님 12/19, 오즈 클뜯 정정): 개방 능력치는 회차마다 「개방 후 값」으로 바뀝니다.
       원본 attributealchemygrowth는 개방 회차마다 묶음 하나만 가리키고(합산 아님),
       게임 화면도 1개방 25 → 2개방 30처럼 바뀌는 값으로 보여 줍니다.
       재료·엽전은 회차마다 드는 값이라 그대로 더합니다. */
    for (var k = 0; k < N - 1; k += 1) {
      var lb = (YEONDAN.lb || [])[k];
      if (!lb) { break; }
      openMat += lb.count || 0;
      /* v760 (준형님 12/20 지적): 개방 재료도 회차에 따라 요혼석(1~19회차)과 금강요혼석(20~29회차)으로 나눠 셉니다. */
      if ((k + 1) <= 19) { openMatLow += lb.count || 0; } else { openMatHigh += lb.count || 0; }
      coinOpen += lb.coin || 0;
    }
    if (N >= 2) {
      openVals = (((YEONDAN.lb || [])[N - 2] || {}).vals || [0, 0, 0, 0, 0, 0]).slice();
    }
    return { N: N, M: M, attrs: attrs, mats: mats, coinGrow: coinGrow, openMat: openMat, openMatLow: openMatLow, openMatHigh: openMatHigh, coinOpen: coinOpen, openVals: openVals, coinAll: coinGrow + coinOpen };
  }
  /* v709 (준형님 12/18): 드래그 중에도 조건 줄·설명 문장은 바로 갱신해 값이 어긋나 보이지 않게 합니다. */
  function paintCalcLight(N, M) {
    var body = $('#codex-body');
    if (!body) { return; }
    var lbLen = (YEONDAN.lb || []).length || 29;
    var lo = N * 10 + 1;
    var lvAbs = lo + M - 1;
    var canOpen = N < lbLen;
    var c1 = $('[data-yd-calccond1]', body);
    if (c1) {
      c1.innerHTML = canOpen
        ? ('여섯 능력치 <b>Lv.' + (lo + 9) + '</b> 채우면 <b>' + (N + 1) + '개방 가능</b>')
        : ('여섯 능력치 <b>Lv.' + (lo + 9) + '</b>까지 · <b>마지막 구간</b>');
    }
    var c2 = $('[data-yd-calccond2]', body);
    if (c2) { c2.innerHTML = canOpen ? ('개방 후 <b>Lv.' + (lo + 10) + '</b>') : ''; }
    var sub = $('[data-yd-calcsub]', body);
    if (sub) {
      sub.textContent = '성장 능력치에 그 회차 개방 값을 더한 총합입니다. 개방 값은 회차마다 그 값으로 바뀝니다.';
    }
  }

  function renderYeondanCalc() {
    var stages = (YEONDAN.groups[0] && YEONDAN.groups[0].rows) ? YEONDAN.groups[0].rows.length : 30;
    var openMax = (YEONDAN.lb || []).length || (stages - 1);   /* 개방은 29회까지 (v705) */
    var N = Math.max(0, Math.min(openMax, CODEX.ydCalcOpen || 0));   /* 0개방부터 (v706) */
    var M = Math.max(1, Math.min(10, CODEX.ydCalcLv || 10));
    var t = ydCalcTotals(N + 1, M);
    var lo = N * 10 + 1;
    var lvAbs = lo + M - 1;
    var canOpenC = N < openMax;
    var html = '<div class="yd-openpick">' +
      '<div class="yd-openpick__row"><span class="yd-openpick__lab">목표 개방</span>' +
      '<span class="yd-numwrap">' +
        '<button type="button" class="yd-step" data-yd-step="calcopen" data-dir="-1" aria-label="목표 개방 하나 줄이기">−</button>' +
        '<input type="number" class="yd-numin" data-yd-calcopeninput inputmode="numeric" min="0" max="' + openMax + '" step="1" value="' + N + '" aria-label="목표 개방"><span class="yd-numunit">개방</span>' +
        '<button type="button" class="yd-step" data-yd-step="calcopen" data-dir="1" aria-label="목표 개방 하나 늘리기">+</button>' +
      '</span></div>' +
      '<input type="range" class="yd-range" min="0" max="' + openMax + '" step="1" value="' + N + '" data-yd-calcopen aria-label="목표 개방">' +
      '<div class="yd-openpick__row" style="margin-top:8px"><span class="yd-openpick__lab">올리는 레벨</span>' +
      '<span class="yd-numwrap">' +
        '<button type="button" class="yd-step" data-yd-step="calclv" data-dir="-1" aria-label="레벨 하나 줄이기">−</button>' +
        '<span class="yd-numunit">Lv.</span><input type="number" class="yd-numin" data-yd-calclvinput inputmode="numeric" min="1" max="' + (stages * 10) + '" step="1" value="' + lvAbs + '" aria-label="올리는 레벨"><span class="yd-numsub" data-yd-calclvsub>(' + M + '/10)</span>' +
        '<button type="button" class="yd-step" data-yd-step="calclv" data-dir="1" aria-label="레벨 하나 늘리기">+</button>' +
      '</span></div>' +
      '<input type="range" class="yd-range" min="1" max="' + (stages * 10) + '" step="1" value="' + lvAbs + '" data-yd-calclv aria-label="올리는 레벨">' +
      '<div class="yd-opencond"><span data-yd-calccond1>' + (canOpenC
        ? ('여섯 능력치 <b>Lv.' + (lo + 9) + '</b> 채우면 <b>' + (N + 1) + '개방 가능</b>')
        : ('여섯 능력치 <b>Lv.' + (lo + 9) + '</b>까지 · <b>마지막 구간</b>')) + '</span>' +
      '<span data-yd-calccond2>' + (canOpenC ? ('개방 후 <b>Lv.' + (lo + 10) + '</b>') : '') + '</span></div>' +
      '</div>';
    /* v684 (오즈 기준 12/18): 개방 보상 능력치를 성장 능력치와 합쳐 총합으로 보여 줍니다. */
    html += '<div class="menu-card"><h3 class="menu-card__title">누적 능력치</h3>' +
      '<p class="screen__sub" style="margin:0 0 6px" data-yd-calcsub>' + N + '개방 Lv.' + lvAbs + '까지 여섯 능력치를 모두 올린 값입니다. 성장 능력치와 개방 보상 능력치를 더한 총합입니다.</p>';
    YEONDAN.names.forEach(function (nm, i) {
      var grow = Math.round(t.attrs[i] * 100) / 100;
      var bonus = Math.round(t.openVals[i] * 100) / 100;
      html += '<div class="yd-statrow yd-statrow--calc"><span class="yd-statrow__nm">' + esc(nm) + '</span>' +
        '<span class="yd-statrow__val"><b>+' + ydpNum(Math.round((grow + bonus) * 100) / 100) + '</b>' +
        '<span class="yd-statrow__from"> 성장 +' + ydpNum(grow) + ' · 개방 +' + ydpNum(bonus) + '</span></span></div>';
    });
    html += '<div class="yd-costline"><span>하급 연단고 ' + ydpNum(t.mats.low) + '개</span>' +
      '<span>중급 연단고 ' + ydpNum(t.mats.mid) + '개</span>' +
      '<span>상급 연단고 ' + ydpNum(t.mats.high) + '개</span></div>';
    html += '<div class="yd-costline"><span class="yd-costline__coin">엽전 ' + ydpNum(t.coinGrow) + '</span>' +
      '<span class="yd-costline__note">성장에 드는 엽전</span></div>';
    html += '</div>';
    html += '<div class="menu-card"><h3 class="menu-card__title">개방 비용 <span class="codex-count">' + (N - 1) + '회</span></h3>' +
      '<p class="screen__sub" style="margin:0 0 6px">' + N + '개방을 여는 데 드는 값입니다(1~' + (N - 1) + '개방).</p>';
    html += '<div class="yd-costline"><span>재료 ' + ydpNum(t.openMat) + '개</span>' +
      '<span class="yd-costline__coin">엽전 ' + ydpNum(t.coinOpen) + '</span></div>';
    html += '<div class="yd-costline"><span class="yd-costline__coin">엽전 합계 ' + ydpNum(t.coinAll) + '</span>' +
      '<span class="yd-costline__note">성장 + 개방</span></div>';
    html += '</div>';
    html += '<p class="screen__sub">누적 능력치는 성장 능력치와 개방 보상 능력치를 더한 총합이고, 줄마다 성장분과 개방분을 나눠 적었습니다. 엽전 합계는 성장 엽전과 개방 엽전을 더한 값입니다.</p>';
    return html;
  }

  /* v695 (오즈 시안 12/18): 연단 상점 — 화금석 3종 구역 표.
     시안 모양(품목·수량·가격·주간 한정 4칸 표)을 그대로 따르고, 글씨색만 앱의 밝은 배경에 맞춥니다. */
  function renderYeondanShop() {
    var shop = (typeof window !== 'undefined' && window.YM_YEONDAN_SHOP) || [];
    if (!shop.length) { return '<p class="screen__sub">연단 상점 자료를 불러오지 못했어요.</p>'; }
    function shopIcon(file, size) {
      return file ? '<img class="yd-shop__img" src="./assets/yeondan-shop/' + esc(file) + '" alt="" loading="lazy" width="' + size + '" height="' + size + '">' : '';
    }
    /* v735: 그룹 제목에 이미 재화 이름이 있어 범례 3종은 뺐습니다 */
    var html = '';
    shop.forEach(function (grp) {
      html += '<div class="yd-shop__group">' +
        '<div class="yd-shop__ghead">' + shopIcon(grp.icon, 22) + '<b>' + esc(grp.title) + '</b></div>' +
        '<div class="yd-shop__cols"><span>품목</span><span>수량</span><span>가격</span><span>주간 한정</span></div>';
      grp.items.forEach(function (it) {
        var qty = it.qty ? esc(it.qty) : '<i class="yd-shop__unk">미확인</i>';
        var price = (it.price === null || it.price === undefined)
          ? '<i class="yd-shop__unk">미확인</i>'
          : shopIcon(grp.icon, 15) + '<b>' + ydpNum(it.price) + '</b>';
        var week = it.week === 'none' ? '—'
          : ((it.week === null || it.week === undefined) ? '<i class="yd-shop__unk">미확인</i>' : ydpNum(it.week));
        var nmIcon = it.icon ? shopIcon(it.icon, 26)
          : '<span class="yd-shop__letter">' + esc((it.name || '?').slice(0, 1)) + '</span>';
        html += '<div class="yd-shop__row">' +
          '<span class="yd-shop__nm">' + nmIcon + '<span>' + esc(it.name) + '</span></span>' +
          '<span class="yd-shop__qty">' + qty + '</span>' +
          '<span class="yd-shop__price">' + price + '</span>' +
          '<span class="yd-shop__week">' + week + '</span>' +
          '</div>';
      });
      html += '</div>';
    });
    html += '<p class="screen__sub">가격·수량·주간 한정은 게임 화면에서 확인한 값입니다. 선녀의 행운 상자와 도술 강화 요령서는 확인이 덜 돼 「미확인」으로 적었습니다.</p>';
    return html;
  }

  function renderYeondanTable() {
    var first = YEONDAN.groups[0] && YEONDAN.groups[0].rows ? YEONDAN.groups[0].rows : [];
    var html = '<p class="screen__sub" style="margin:0 0 8px">한 줄이 한 개방 구간입니다. 칸 하나는 Lv 하나 기준입니다.</p>' +
      '<p class="screen__sub" style="margin:0 0 8px">등급 범위는 하급 Lv.1~100 · 중급 Lv.101~200 · 상급 Lv.201~300입니다. 클라이언트 표에 단위 표기가 없어, 성장 값이 레벨마다 오르는 값인지 구간 합계인지와 개방 능력치가 누적 표시값인지는 추정입니다.</p>';
    var lbLen = (YEONDAN.lb || []).length || (first.length - 1);
    for (var n = 0; n <= lbLen; n++) {
      var lo = n * 10 + 1, hi = n * 10 + 10;
      var base = first[n] || {};
      var canOpen = n < lbLen;
      var attrLine = YEONDAN.groups.map(function (g) {
        var r = g.rows[n] || {};
        return '<span class="yd-row__at"><i>' + esc(g.name) + '</i> +' + (r.attr == null ? '?' : ydpNum(r.attr)) + '</span>';
      }).join('');
      var matNm = ydTierName(n);
      var mat = (base.count === null || base.count === undefined) ? '미확인' : (matNm + ' ' + ydpNum(base.count) + '개');
      var coin = (base.cost === null || base.cost === undefined) ? '미확인' : ydpNum(base.cost);
      /* v711 (준형님 12/18): 각 행에 그 회차 개방 비용을 같이 적습니다. */
      var lbRow = canOpen ? ((YEONDAN.lb || [])[n] || {}) : null;
      var openCost = lbRow
        ? '<div class="yd-row__cost yd-row__cost--open">개방 비용: ' + ydOpenMatName(n) + ' ' + (lbRow.count == null ? '미확인' : ydpNum(lbRow.count) + '개') + ' · 엽전 ' + (lbRow.coin == null ? '미확인' : ydpNum(lbRow.coin)) + '</div>'
        : '';
      /* v743 (준형 님 12/19): 구간마다 개방 후 값과 그때 오르는 만큼을 함께 적습니다. */
      var prevLbRow = (n >= 1) ? (((YEONDAN.lb || [])[n - 1] || {}).vals || []) : [];
      var lbValLine = (lbRow && lbRow.vals)
        ? '<div class="yd-row__cost yd-row__cost--lb">개방 후 값: ' + lbRow.vals.map(function (v, i) {
            var pv = prevLbRow[i] == null ? 0 : prevLbRow[i];
            var inc = Math.round((v - pv) * 100) / 100;
            return esc(YEONDAN.names[i]) + ' ' + ydpNum(Math.round(v * 100) / 100) + ' (+' + ydpNum(inc) + ')';
          }).join(' · ') + '</div>'
        : '';
      if (n === 19) {
        html += '<p class="yd-matnote">여기부터 개방 재료가 금강요혼석으로 바뀝니다(20회차~).</p>';
      }
      html += '<div class="yd-row"><div class="yd-row__head"><b>' + n + '개방</b>' +
        ' <span class="yd-lv">올리는 구간 Lv.' + lo + '~' + hi + '</span>' +
        ' <span class="yd-lv">' + (canOpen ? ('개방 후 Lv.' + (hi + 1)) : '마지막 구간') + '</span></div>' +
        '<div class="yd-row__attrs">' + attrLine + '</div>' +
        '<div class="yd-row__cost">' + mat + ' · 엽전 ' + coin + '</div>' + openCost + lbValLine + '</div>';
    }
    html += '<p class="screen__sub">0개방부터 시작합니다. 각 회차 구간 끝(0개방은 Lv.10)까지 올리면 다음 개방이 가능해지고, 개방하면 레벨이 하나 올라갑니다(0개방 → Lv.11). 29개방은 Lv.291~300으로 더 개방이 없습니다.</p>';
    /* v735: 행마다 이미 「개방 비용」이 있으니 이 카드는 개방 보상 능력치만 보여 줍니다 */
    if (YEONDAN.lb && YEONDAN.lb.length) {
      html += '<div class="menu-card" style="margin-top:14px"><h3 class="menu-card__title">개방 값 <span class="codex-count">' + YEONDAN.lb.length + '회</span></h3>';
      html += '<p class="screen__sub" style="margin:0 0 6px">개방하면 그 회차 값으로 바뀝니다(더하지 않습니다). 괄호는 직전 개방보다 오르는 만큼입니다.</p>';
      YEONDAN.lb.forEach(function (x, xi) {
        var prev = (xi >= 1 && YEONDAN.lb[xi - 1].vals) ? YEONDAN.lb[xi - 1].vals : [];
        var stat = x.vals ? x.vals.map(function (v, i) {
          var pv = prev[i] == null ? 0 : prev[i];
          var inc = Math.round((v - pv) * 100) / 100;
          return YEONDAN.names[i] + ' ' + (Math.round(v * 100) / 100) + ' (+' + inc + ')';
        }).join(' · ') : '미확인';
        html += '<div class="yd-lb"><span class="yd-lb__n">' + x.n + '개방</span>' +
          '<span class="yd-lb__stat">' + esc(stat) + '</span></div>';
      });
      html += '</div>';
    }
    html += '<p class="screen__sub">성장 재료는 구간마다 하급·중급·상급 연단고로 바뀝니다.</p>';
    return html;
  }

  function bindYeondanScreen() {
    var body = $('#codex-body');
    if (!body) { return; }
    var back = $('[data-codex-back]', body);
    if (back) { back.addEventListener('click', function () { CODEX.yeondanOpen = false; renderCodex(); }); }
    $$('[data-yd-tab]', body).forEach(function (b) {
      b.addEventListener('click', function () {
        CODEX.ydTab = b.getAttribute('data-yd-tab');
        renderCodex();
      });
    });
    $$('[data-yd-group]', body).forEach(function (b) {
      b.addEventListener('click', function () {
        CODEX.ydGroup = Number(b.getAttribute('data-yd-group')) || 0;
        renderCodex();
      });
    });
    /* v708 (준형님 12/18): 드래그 중에는 라벨만 바꾸고, 손을 뗄 때 화면을 다시 그립니다(끊김 방지). */
    var openRange = $('[data-yd-openrange]', body);
    if (openRange) {
      openRange.addEventListener('input', function () {
        var n = Number(openRange.value) || 0;
        var oi = $('[data-yd-openinput]', body);
        if (oi) { oi.value = n; }
        paintOpenLight(n);
      });
      openRange.addEventListener('change', function () {
        var lbLen = (YEONDAN.lb || []).length || 29;
        var n = Math.max(0, Math.min(lbLen, Number(openRange.value) || 0));
        CODEX.ydOpen = n;
        CODEX.ydLv = null;
        renderCodex();
      });
    }
    /* v704 (준형님 12/18): 두 바를 맞물립니다.
       개방 바를 N으로 옮기면 목표 레벨이 그 구간 끝(10N), 레벨 바를 옮기면 그 레벨이 속한 회차로 개방이 따라옵니다. */
    var calcOpen = $('[data-yd-calcopen]', body);
    if (calcOpen) {
      calcOpen.addEventListener('input', function () {
        var n = Number(calcOpen.value) || 0;
        var oi = $('[data-yd-calcopeninput]', body);
        if (oi) { oi.value = n; }
        var li = $('[data-yd-calclvinput]', body);
        if (li) { li.value = n * 10 + 1; }
        var ls = $('[data-yd-calclvsub]', body);
        if (ls) { ls.textContent = '(1/10)'; }
        paintCalcLight(n, 1);
      });
      calcOpen.addEventListener('change', function () {
        var n = Number(calcOpen.value) || 0;
        CODEX.ydCalcOpen = n;
        CODEX.ydCalcLv = 1;              /* n개방을 마친 직후 = Lv.10n+1 (v707) */
        renderCodex();
      });
    }
    var calcLv = $('[data-yd-calclv]', body);
    if (calcLv) {
      calcLv.addEventListener('input', function () {
        var abs = Math.max(1, Math.min(300, Number(calcLv.value) || 1));
        var n = Math.min(29, Math.floor((abs - 1) / 10));
        var oi = $('[data-yd-calcopeninput]', body);
        if (oi) { oi.value = n; }
        var li = $('[data-yd-calclvinput]', body);
        if (li) { li.value = abs; }
        var ls = $('[data-yd-calclvsub]', body);
        if (ls) { ls.textContent = '(' + (((abs - 1) % 10) + 1) + '/10)'; }
        paintCalcLight(n, ((abs - 1) % 10) + 1);
      });
      calcLv.addEventListener('change', function () {
        var abs = Math.max(1, Math.min(300, Number(calcLv.value) || 1));
        var lbLen = (YEONDAN.lb || []).length || 29;
        var n = Math.min(lbLen, Math.floor((abs - 1) / 10));   /* 개방 = floor((레벨-1)/10) */
        CODEX.ydCalcOpen = n;
        CODEX.ydCalcLv = ((abs - 1) % 10) + 1;
        renderCodex();
      });
    }
    /* v710 (준형님 12/18): 값(개방·레벨)을 직접 입력하거나 −/+ 로 한 칸씩 움직일 수 있게. 슬라이더와 같은 상태를 씁니다. */
    function clampNum(v, lo, hi, dflt) {
      var n = Number(v);
      if (!isFinite(n)) { n = dflt; }
      n = Math.round(n);
      return Math.max(lo, Math.min(hi, n));
    }
    var lbLen2 = (YEONDAN.lb || []).length || 29;
    var openInput = $('[data-yd-openinput]', body);
    if (openInput) {
      openInput.addEventListener('input', function () { paintOpenLight(clampNum(openInput.value, 0, lbLen2, 0)); });
      openInput.addEventListener('change', function () {
        CODEX.ydOpen = clampNum(openInput.value, 0, lbLen2, 0);
        CODEX.ydLv = null;
        renderCodex();
      });
    }
    var lvInput = $('[data-yd-lvinput]', body);
    if (lvInput) {
      lvInput.addEventListener('change', function () {
        var lo2 = Number(lvInput.min) || 1, hi2 = Number(lvInput.max) || 10;
        CODEX.ydLv = clampNum(lvInput.value, lo2, hi2, hi2);
        renderCodex();
      });
    }
    var cOpenInput = $('[data-yd-calcopeninput]', body);
    if (cOpenInput) {
      cOpenInput.addEventListener('input', function () {
        paintCalcLight(clampNum(cOpenInput.value, 0, lbLen2, 0), 1);
      });
      cOpenInput.addEventListener('change', function () {
        CODEX.ydCalcOpen = clampNum(cOpenInput.value, 0, lbLen2, 0);
        CODEX.ydCalcLv = 1;
        renderCodex();
      });
    }
    var cLvInput = $('[data-yd-calclvinput]', body);
    if (cLvInput) {
      cLvInput.addEventListener('input', function () {
        var abs = clampNum(cLvInput.value, 1, 300, 1);
        paintCalcLight(Math.min(lbLen2, Math.floor((abs - 1) / 10)), ((abs - 1) % 10) + 1);
      });
      cLvInput.addEventListener('change', function () {
        var abs = clampNum(cLvInput.value, 1, 300, 1);
        var n = Math.min(lbLen2, Math.floor((abs - 1) / 10));
        CODEX.ydCalcOpen = n;
        CODEX.ydCalcLv = ((abs - 1) % 10) + 1;
        renderCodex();
      });
    }
    $$('[data-yd-step]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-yd-step');
        var dir = Number(btn.getAttribute('data-dir')) || 1;
        if (kind === 'open') {
          CODEX.ydOpen = Math.max(0, Math.min(lbLen2, (CODEX.ydOpen || 0) + dir));
          CODEX.ydLv = null;
        } else if (kind === 'lv') {
          var curOpen = Math.max(0, Math.min(lbLen2, CODEX.ydOpen || 0));
          var lo3 = curOpen * 10 + 1, hi3 = curOpen * 10 + 10;
          CODEX.ydLv = Math.max(lo3, Math.min(hi3, (CODEX.ydLv || hi3) + dir));
        } else if (kind === 'calcopen') {
          CODEX.ydCalcOpen = Math.max(0, Math.min(lbLen2, (CODEX.ydCalcOpen || 0) + dir));
          CODEX.ydCalcLv = 1;
        } else if (kind === 'calclv') {
          var n2 = Math.max(0, Math.min(lbLen2, CODEX.ydCalcOpen || 0));
          var abs2 = Math.max(1, Math.min(300, n2 * 10 + (CODEX.ydCalcLv || 1) + dir));
          var nn = Math.min(lbLen2, Math.floor((abs2 - 1) / 10));
          CODEX.ydCalcOpen = nn;
          CODEX.ydCalcLv = ((abs2 - 1) % 10) + 1;
        }
        renderCodex();
      });
    });
    var lvRange = $('[data-yd-lvrange]', body);
    if (lvRange) {
      lvRange.addEventListener('input', function () {
        var li = $('[data-yd-lvinput]', body);
        if (li) { li.value = lvRange.value; }
        $$('[data-yd-cardlv]', body).forEach(function (el) { el.textContent = 'Lv.' + lvRange.value; });
      });
      lvRange.addEventListener('change', function () {
        var lo = Number(lvRange.min) || 1, hi = Number(lvRange.max) || 10;
        CODEX.ydLv = Math.max(lo, Math.min(hi, Number(lvRange.value) || hi));
        renderCodex();
      });
    }
  }

  /* 도감 칸 아이콘 — 준형님 12/19 지시(오즈 전달): 보물상자 칸은 「선녀의 행운 상자」 아이콘,
     연단 칸은 「무결한 화금석」 아이콘으로 바꾸고, 재료 이름(요혼석·금강요혼석)은 그대로 둡니다. */
  var CODEX_ICON_TREASURE = '<img src="./assets/yeondan-shop/item_event_box_000002_thumb.png" alt="" width="30" height="30">';
  var CODEX_ICON_YEONDAN = '<img src="./assets/yeondan-shop/alchemy_ston_03.png" alt="" width="30" height="30">';

  function codexSectionIcon(key) {
    if (key === 'yeondan') { return CODEX_ICON_YEONDAN; }
    if (key === 'treasure') { return CODEX_ICON_TREASURE; }
    if (key === 'dosul') {
      var icons = (typeof window !== 'undefined' && window.YM_DOSUL_ICONS) || null;
      if (icons && icons.has && icons.has(1010020)) { return icons.html(1010020, { size: 42, lazy: true, label: '도술' }); }
      return '<span class="codex-item__emoji">🔮</span>';
    }
    if (key === 'monster') {
      return '<img src="./assets/mon/mon_cmn_000073_thumb.webp" alt="" width="34" height="34">';
    }
    /* v758 (준형 님 12/20): OS 이모지로 남아 있던 장비·가호·사냥터 카드 아이콘을 실제 게임 이미지로 바꿉니다.
       장비=전설 검, 가호=전설 봉황 가호, 사냥터=게임 지역 지도(타바로 성 상자 지도에서 범례를 뺀 부분). */
    if (key === 'gear') { return '<img src="./assets/gear/Sword_Legendary.webp" alt="" width="42" height="42">'; }
    if (key === 'buff') { return '<img src="./assets/buff/icon_buff_sword_master.webp" alt="" width="42" height="42">'; }
    if (key === 'blessing') { return '<img src="./assets/blessing/1AL.webp" alt="" width="42" height="42">'; }
    if (key === 'field') { return '<img src="./assets/img/codex/codex-field-map.webp" alt="" width="42" height="42">'; }
    return '<span class="codex-item__emoji">•</span>';
  }

  function codexBack(label) {
    return '<button type="button" class="screen-back" data-codex-back aria-label="도감으로">‹</button>';
  }

  /* v580 (준형님 12/17 신고): 도감 하위 화면에서 폰 뒤로가기가 도감이 아니라 홈으로 튀던 문제.
     하위 화면과 그 위 상세 창을 단계로 세어, 뒤로가기가 한 단계 위로 가게 합니다. */
  function codexDepth() {
    /* v698 (준형님 12/18 신고): 가호 화면이 목록에 빠져 있어 가호에서 폰 뒤로가기를 누르면 홈으로 튀었습니다. */
    if (!(CODEX.gearOpen || CODEX.dosulOpen || CODEX.monOpen || CODEX.fieldOpen || CODEX.treasureOpen || CODEX.yeondanOpen || CODEX.blessingOpen || CODEX.buffOpen)) { return 0; }
    var n = 1;                                   /* 하위 화면 자체 */
    if (CODEX.dosulSkill) { n += 1; }            /* 도술 상세 창 */
    if (CODEX.fieldZone) { n += 1; }             /* 사냥터 상세 창 */
    if (CODEX.fieldDrop) { n += 1; }             /* 사냥터 드랍 상세 창 */
    if (CODEX.monName) { n += 1; }               /* 사냥터 몬스터 상세 창 */
    if (CODEX.blessingId) { n += 1; }            /* 가호 상세 창 */
    if (CODEX.buffId) { n += 1; }                /* 버프 상세 창 */
    return n;
  }
  function codexBackOne() {
    if (CODEX.monName) { CODEX.monName = null; renderCodex(); return true; }
    if (CODEX.fieldDrop) { CODEX.fieldDrop = null; renderCodex(); return true; }
    if (CODEX.fieldZone) { CODEX.fieldZone = null; renderCodex(); return true; }
    if (CODEX.dosulSkill) { CODEX.dosulSkill = null; renderCodex(); return true; }
    if (CODEX.buffId) { CODEX.buffId = null; renderCodex(); return true; }
    if (CODEX.gearOpen) { CODEX.gearOpen = false; renderCodex(); return true; }
    if (CODEX.dosulOpen) { CODEX.dosulOpen = false; renderCodex(); return true; }
    if (CODEX.monOpen) { CODEX.monOpen = false; renderCodex(); return true; }
    if (CODEX.fieldOpen) { CODEX.fieldOpen = false; renderCodex(); return true; }
    if (CODEX.treasureRegion) { CODEX.treasureRegion = null; renderCodex(); return true; }
    if (CODEX.treasureOpen) { CODEX.treasureOpen = false; renderCodex(); return true; }
    if (CODEX.yeondanOpen) { CODEX.yeondanOpen = false; renderCodex(); return true; }
    if (CODEX.blessingId) { CODEX.blessingId = null; renderCodex(); return true; }
    if (CODEX.buffOpen) { CODEX.buffOpen = false; CODEX.buffId = null; renderCodex(); return true; }
    if (CODEX.blessingOpen) { CODEX.blessingOpen = false; renderCodex(); return true; }
    return false;
  }

  /* v809 — 도술도감 상세창 2D 허수아비 미리보기 정리 (창을 닫거나 다른 도술·탭으로 옮길 때 RAF·타이머 누수 방지) */
  function dsd2dStop() {
    try {
      if (typeof window !== 'undefined' && window.YM_DOSUL2D && window.YM_DOSUL2D.destroy) { window.YM_DOSUL2D.destroy(); }
    } catch (e) {}
  }

  function renderCodex() {
    var body = $('#codex-body');
    if (!body) { return; }
    dsd2dStop();
    if (CODEX.gearOpen) { body.innerHTML = renderGearScreen(); bindGearScreen(); return; }
    if (CODEX.dosulOpen) { body.innerHTML = renderDosulScreen(); bindDosulScreen(); return; }
    if (CODEX.blessingOpen) { body.innerHTML = renderBlessingScreen(); bindBlessingScreen(); return; }
    if (CODEX.buffOpen) { body.innerHTML = renderBuffScreen(); bindBuffScreen(); return; }
    if (CODEX.monOpen) { body.innerHTML = renderMonScreen(); bindMonScreen(); return; }
    if (CODEX.fieldOpen) { body.innerHTML = renderFieldScreen(); bindFieldScreen(); return; }
    if (CODEX.treasureOpen) { body.innerHTML = renderTreasureScreen(); bindTreasureScreen(); return; }
    if (CODEX.yeondanOpen) { body.innerHTML = renderYeondanScreen(); bindYeondanScreen(); return; }

    var html = '<header class="screen__head">' +
      '<h2 class="screen__title">연못 도감</h2>' +
      '<p class="screen__sub">강화 재료·사냥터·몬스터 자료를 한곳에 모읍니다. 확인되지 않은 값은 「미확인」으로 표시합니다.</p>' +
      '</header>';
    /* v949 V2.001: 도감 상단 「도술 계산기 열기」 알약 단추 (미리보기 스위치가 켜진 계정에만) */
    if (S.ui2) {
      html += '<button type="button" class="v2-btn v2-btn--ghost ui2-calc-link" id="ui2-calc-link">도술 계산기 열기 ›</button>';
    }

    html += '<div class="codex-list">';
    var dosulCnt = (typeof window !== 'undefined' && window.YM_DOSUL_DATA && window.YM_DOSUL_DATA.skills)
      ? window.YM_DOSUL_DATA.skills.length : 0;
    CODEX_SECTIONS.forEach(function (sec) {
      var secSub = sec.key === 'dosul' && dosulCnt
        ? ('도술 ' + dosulCnt + '종 아이콘·등급·쿨') : sec.sub;
      html += '<div class="codex-item' + (sec.ready ? ' is-ready' : '') + '" data-codex="' + esc(sec.key) + '"' +
        (sec.ready ? ' role="button" tabindex="0"' : '') + '>' +
        '<span class="codex-item__ic">' + codexSectionIcon(sec.key) + '</span>' +
        '<span class="codex-item__body">' +
        '<span class="codex-item__title">' + esc(sec.title) + '</span>' +
        '<span class="codex-item__sub">' + esc(secSub) + '</span>' +
        '</span>' +
        '<span class="codex-item__end">' + (sec.ready ? '›' : '<span class="codex-item__badge">준비 중</span>') + '</span>' +
        '</div>';
    });
    html += '</div>';
    html += '<p class="codex-credit">' + CODEX_CREDIT + '</p>';

    body.innerHTML = html;

    var codexCalcLink = $('#ui2-calc-link', body);
    if (codexCalcLink) { codexCalcLink.addEventListener('click', function () { switchTab('dosul'); }); }

    $$('[data-codex]', body).forEach(function (card) {
      var openCard = function () {
        var key = card.getAttribute('data-codex');
        if (key === 'gear') { CODEX.gearOpen = true; }
        else if (key === 'dosul') { CODEX.dosulOpen = true; }
        else if (key === 'buff') { CODEX.buffOpen = true; CODEX.buffId = null; CODEX.buffQ = ''; CODEX.buffFilter = '전체'; }
        else if (key === 'blessing') { CODEX.blessingOpen = true; }
        else if (key === 'monster') { CODEX.monOpen = true; }
        else if (key === 'field') { CODEX.fieldOpen = true; }
        else if (key === 'treasure') { CODEX.treasureOpen = true; }
        else if (key === 'yeondan') { CODEX.yeondanOpen = true; }
        else { return; }
        renderCodex();
      };
      card.addEventListener('click', openCard);
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCard(); }
      });
    });
  }

  /* ── 도감 · 버프도감 (v869) ──
     클라 원본 fbdatabuff · fbdatabuffaffect · fbdatastringbuffs + 도술 스킬 그래프 역매핑(오즈 추출).
     이름 있는 380종(이름 없는 내부·더미 37행 제외). 아이콘은 assets/buff/*.webp 78종, 아틀라스에 없는 2종은 빈 타일(?)로 둡니다. */
  var YMBUFF = (typeof window !== 'undefined' && window.YM_BUFF) || null;

  function buffKindLabel(b) {
    if (b.rawKind === 'CC') { return '군중제어'; }
    if (b.rawKind === 'ITEMBUFF') { return '아이템 버프'; }
    if (b.rawKind === 'INDIVIDUAL') { return '기타'; }
    if (b.rawKind === 'DEBUFF') { return '디버프'; }
    return '버프';
  }
  function buffDurText(ms) {
    var n = Number(ms);
    if (!isFinite(n) || n < 0) { return '지속 없음'; }
    if (n >= 86400000) { return '장기(' + (Math.round(n / 864000) / 100) + '일)'; }
    if (n >= 60000) { var m = Math.floor(n / 60000); var s = Math.round((n % 60000) / 1000); return m + '분' + (s ? ' ' + s + '초' : ''); }
    return (Math.round(n / 100) / 10) + '초';
  }
  function buffStackText(b) {
    var s = b.stack || '';
    var out = '교체';
    if (s === 'Stack') { out = '중첩'; }
    else if (s === 'StackLifeReset') { out = '중첩 · 지속시간 갱신'; }
    else if (s === 'Impossible') { out = '중첩 불가'; }
    else if (s === 'Individual') { out = '개별'; }
    if (b.maxStack && b.maxStack > 1) { out += ' · 최대 ' + b.maxStack + '중첩'; }
    return out;
  }
  function buffIconHtml(b, size) {
    var sh = size || 44;
    if (b.icon) {
      return '<span class="bf-ic" style="width:' + sh + 'px;height:' + sh + 'px">' +
        '<img src="./assets/buff/' + esc(b.icon) + '" alt="" width="' + sh + '" height="' + sh + '" loading="lazy"></span>';
    }
    var tip = b.iconName ? (' title="아이콘 미확인 · ' + esc(b.iconName) + '"') : ' title="아이콘 없음"';
    return '<span class="bf-ic bf-ic--none" style="width:' + sh + 'px;height:' + sh + 'px"' + tip + '>' +
      '<span class="bf-ic__q">' + (b.iconName ? '?' : '·') + '</span></span>';
  }
  function buffItem(id) {
    if (!YMBUFF || !YMBUFF.buffs) { return null; }
    for (var i = 0; i < YMBUFF.buffs.length; i++) {
      if (YMBUFF.buffs[i].id === id) { return YMBUFF.buffs[i]; }
    }
    return null;
  }
  function buffHay(b) {
    if (b._hay == null) {
      var parts = [b.name, b.desc || '', b.id, b.rawKind || '', buffKindLabel(b)];
      (b.effects || []).forEach(function (e) { parts.push(e.txt || '', e.raw || '', e.t || ''); });
      (b.linkedSkills || []).forEach(function (s) { parts.push(s.name || '', s.cond || ''); });
      b._hay = parts.join(' ').toLowerCase();
    }
    return b._hay;
  }
  function buffCounts(list) {
    var c = { '전체': list.length, '버프': 0, '디버프': 0, '도술 연계': 0 };
    list.forEach(function (b) {
      if (b.kind === 'BUFF') { c['버프'] += 1; }
      if (b.kind === 'DEBUFF') { c['디버프'] += 1; }
      if (b.linkedSkills && b.linkedSkills.length) { c['도술 연계'] += 1; }
    });
    return c;
  }
  function buffListHtml() {
    if (!YMBUFF || !YMBUFF.buffs) { return ''; }
    var q = String(CODEX.buffQ || '').trim().toLowerCase();
    var f = CODEX.buffFilter || '전체';
    var rows = YMBUFF.buffs.filter(function (b) {
      if (f === '버프' && b.kind !== 'BUFF') { return false; }
      if (f === '디버프' && b.kind !== 'DEBUFF') { return false; }
      if (f === '도술 연계' && !(b.linkedSkills && b.linkedSkills.length)) { return false; }
      if (q && buffHay(b).indexOf(q) < 0) { return false; }
      return true;
    });
    var html = '<div class="bf-count">' + rows.length + '종 표시' + (q ? ' · 「' + esc(String(CODEX.buffQ || '').trim()) + '」 검색' : '') + '</div>';
    if (!rows.length) {
      return html + '<p class="screen__sub">조건에 맞는 버프가 없습니다.</p>';
    }
    html += '<div class="bf-list">';
    rows.forEach(function (b) {
      var fx = (b.effects || []).map(function (e) { return e.txt; });
      var sum = fx.length ? (fx.slice(0, 2).join(' · ') + (fx.length > 2 ? ' 외 ' + (fx.length - 2) : '')) : (b.desc || '수치 효과 없음');
      var sk = (b.linkedSkills || []).map(function (s) { return s.name; });
      var meta = buffDurText(b.durationMs) + (sk.length ? ' · 도술 ' + sk.slice(0, 2).join(', ') + (sk.length > 2 ? ' 외 ' + (sk.length - 2) : '') : '');
      html += '<button type="button" class="bf-row" data-buff="' + esc(b.id) + '">' +
        buffIconHtml(b, 44) +
        '<span class="bf-row__body">' +
        '<span class="bf-row__top"><span class="bf-row__name">' + esc(b.name) + '</span>' +
        '<span class="bf-badge bf-badge--' + esc(b.rawKind) + '">' + esc(buffKindLabel(b)) + '</span>' +
        (b.inCalc2D ? '<span class="bf-badge bf-badge--c2d">2D 반영</span>' : '') +
        '</span>' +
        '<span class="bf-row__fx">' + esc(sum) + '</span>' +
        '<span class="bf-row__meta">' + esc(meta) + '</span>' +
        '</span><span class="bf-row__end">›</span></button>';
    });
    html += '</div>';
    return html;
  }
  function renderBuffScreen() {
    var html = '<div class="screen-bar">' + codexBack() + '<span class="screen-bar__kicker">버프도감</span></div>' +
      '<header class="screen__head">' +
      '<p class="screen__sub">클라이언트 원본 버프 표(fbdatabuff)에서 이름 있는 ' + (YMBUFF && YMBUFF.buffs ? YMBUFF.buffs.length : 0) +
      '종을 모았습니다. 효과 수치는 fbdatabuffaffect 기준이고, 아이콘 80종 중 78종을 넣었습니다(아틀라스에 없는 2종은 「?」 빈 타일).</p>' +
      '</header>';
    if (!YMBUFF || !YMBUFF.buffs || !YMBUFF.buffs.length) {
      return html + '<p class="screen__sub">버프 자료를 불러오지 못했어요.</p>';
    }
    var counts = buffCounts(YMBUFF.buffs);
    html += '<div class="codex-chips">';
    ['전체', '버프', '디버프', '도술 연계'].forEach(function (c) {
      html += '<button type="button" class="codex-chip' + (CODEX.buffFilter === c ? ' is-on' : '') + '" data-buff-filter="' + esc(c) + '">' +
        esc(c) + ' <span class="codex-count">' + counts[c] + '</span></button>';
    });
    html += '</div>';
    html += '<div class="codex-search"><input type="search" class="codex-search__input" data-buff-search placeholder="버프 이름 · 도술 이름으로 찾기" value="' + esc(CODEX.buffQ || '') + '" aria-label="버프 검색"></div>';
    html += '<div id="codex-bufflist">' + buffListHtml() + '</div>';
    html += '<p class="codex-credit">' + CODEX_CREDIT + '</p>';
    html += renderBuffDetail();
    return html;
  }
  function renderBuffDetail() {
    var b = buffItem(CODEX.buffId);
    if (!b) { return ''; }
    var html = '<div class="dsd" data-buff-close>' +
      '<div class="dsd__card" role="dialog" aria-modal="true" aria-label="' + esc(b.name) + ' 상세">' +
      '<div class="dsd__top"><div class="dsd__tabs dsd__tabs--one"><span class="dsd__tab is-on">버프 상세</span></div>' +
      '<button type="button" class="dsd__x" data-buff-close aria-label="닫기">×</button></div>' +
      '<div class="dsd__head">' + buffIconHtml(b, 62) +
      '<div class="dsd__id"><h3 class="dsd__name">' + esc(b.name) + '</h3>' +
      '<div class="dsd__badges">' +
      '<span class="dsd-badge bf-badge--' + esc(b.rawKind) + '">' + esc(buffKindLabel(b)) + '</span>' +
      '<span class="dsd-badge dsd-badge--pve">' + esc(buffDurText(b.durationMs)) + '</span>' +
      (b.inCalc2D ? '<span class="dsd-badge dsd-badge--grade is-top">2D 계산 반영</span>' : '') +
      (b.maxStack > 1 ? '<span class="dsd-badge dsd-badge--moon">최대 ' + b.maxStack + '중첩</span>' : '') +
      '</div></div></div>';
    if (b.desc) {
      html += '<p class="dsd__desc">' + esc(b.desc) + '</p>';
    } else {
      html += '<p class="dsd__desc dsd__sub">원본 버프 문자열 표에 설명이 없는 항목입니다.</p>';
    }
    html += '<div class="bf-facts">' +
      '<div><span>버프 ID</span><b>' + esc(b.id) + '</b></div>' +
      '<div><span>지속시간</span><b>' + esc(buffDurText(b.durationMs)) + '</b></div>' +
      '<div><span>종류</span><b>' + esc(b.rawKind) + '</b></div>' +
      '<div><span>중첩 방식</span><b>' + esc(buffStackText(b)) + '</b></div>' +
      '</div>';
    html += '<div class="dsd__dict"><div class="dsd__dict-t">효과</div>';
    if (b.effects && b.effects.length) {
      html += '<div class="bf-fx">';
      b.effects.forEach(function (e) {
        html += '<div class="bf-fx__row"><div class="bf-fx__txt">' + esc(e.txt) + '</div></div>';
      });
      html += '</div>';
    } else {
      html += '<p class="codex-modal__note">fbdatabuffaffect에 수치 효과 행이 없는 항목입니다(표식·상태·판정 전용).</p>';
    }
    html += '</div>';
    if (b.linkedSkills && b.linkedSkills.length) {
      html += '<div class="dsd__dict"><div class="dsd__dict-t">연결 도술</div><div class="bf-links">';
      b.linkedSkills.forEach(function (s) {
        html += '<div class="bf-link"><span class="bf-link__name">' + esc(s.name) + '</span>' +
          (s.cond ? '<span class="bf-link__cond">' + esc(s.cond) + '</span>' : '') + '</div>';
      });
      html += '</div></div>';
    }
    if (b.iconMissing || !b.icon) {
      html += '<p class="codex-modal__note">아이콘 미확인: ' + (b.iconName ? esc(b.iconName) : 'fbdatabuff 아이콘 열 없음') +
        ' — 아틀라스 스프라이트 목록에 없어 기본 타일로 표시합니다.</p>';
    }
    html += '</div></div>';
    return html;
  }
  function bindBuffScreen() {
    var body = $('#codex-body');
    if (!body) { return; }
    var back = $('[data-codex-back]', body);
    if (back) { back.addEventListener('click', function () { CODEX.buffOpen = false; CODEX.buffId = null; renderCodex(); }); }
    var search = $('[data-buff-search]', body);
    if (search) {
      var composing = false;
      var applyBuffSearch = function () {
        CODEX.buffQ = search.value;
        var box = document.getElementById('codex-bufflist');
        if (box) { box.innerHTML = buffListHtml(); bindBuffRows(box); }
      };
      search.addEventListener('compositionstart', function () { composing = true; });
      search.addEventListener('compositionend', function () { composing = false; applyBuffSearch(); });
      search.addEventListener('input', function (e) {
        if (composing || (e && e.isComposing)) { return; }
        applyBuffSearch();
      });
    }
    $$('[data-buff-filter]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.buffFilter = btn.getAttribute('data-buff-filter');
        $$('[data-buff-filter]', body).forEach(function (x) {
          x.classList.toggle('is-on', x.getAttribute('data-buff-filter') === CODEX.buffFilter);
        });
        var box = document.getElementById('codex-bufflist');
        if (box) { box.innerHTML = buffListHtml(); bindBuffRows(box); }
      });
    });
    bindBuffRows(body);
    $$('[data-buff-close]', body).forEach(function (el) {
      el.addEventListener('click', function (ev) {
        if (ev.target === el || el.classList.contains('dsd__x')) {
          CODEX.buffId = null;
          renderCodex();
        }
      });
    });
  }
  function bindBuffRows(root) {
    $$('[data-buff]', root).forEach(function (row) {
      row.addEventListener('click', function () {
        CODEX.buffId = row.getAttribute('data-buff');
        renderCodex();
      });
    });
  }

  /* ── 도감 · 보물상자 (v611) — 오즈 추출 상자 지도 19지역·91개 ── */
  /* 점 색은 원본 상자 지도 이미지의 범례를 그대로 따릅니다 — 일반 하늘 · 희귀 금색 · 전설 분홍. */
  function treasureGradeColor(g) {
    if (g === '전설') { return '#f050c0'; }
    if (g === '희귀') { return '#f0b020'; }
    return '#60c0f0';
  }
  function renderTreasureScreen() {
    var list = (typeof window !== 'undefined' && window.CODEX_TREASURE) || [];
    var html = '<div class="screen-bar">' + codexBack() + '<span class="screen-bar__kicker">보물상자도감</span></div>';
    if (!list.length) { return html + '<p class="screen__sub">상자 지도 자료를 불러오지 못했어요.</p>'; }
    var cur = null;
    if (CODEX.treasureRegion) {
      list.forEach(function (x) { if (x.i === CODEX.treasureRegion) { cur = x; } });
    }
    if (!cur) {
      var tot = 0;
      list.forEach(function (x) { tot += x.boxes.length; });
      /* v742: 중복 큰 제목 「보물상자」 제거 — 화살표 옆 「보물상자도감」 한 줄로 정리 */
      html += '<header class="screen__head">' +
        '<p class="screen__sub">지역 ' + list.length + '곳 · 상자 ' + tot + '개. 지역을 고르면 지도에 상자 자리가 나옵니다.</p>' +
        '</header>';
      html += '<div class="codex-mons">';
      list.forEach(function (x) {
        var cnt = {};
        x.boxes.forEach(function (b) { cnt[b.g] = (cnt[b.g] || 0) + 1; });
        var gOrder = ['일반', '희귀', '영웅', '전설'];
        var sum = Object.keys(cnt).sort(function (a, b) {
          var ia = gOrder.indexOf(a), ib = gOrder.indexOf(b);
          return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
        }).map(function (k) { return k + ' ' + cnt[k]; }).join(' · ');
        html += '<button type="button" class="codex-mon codex-mon--region" data-treasure="' + x.i + '">' +
          '<span class="codex-mon__body">' +
          '<span class="codex-mon__name">' + esc(x.name) + '</span>' +
          '<span class="codex-mon__sub">상자 ' + x.boxes.length + '개 · ' + esc(sum) + '</span>' +
          '</span><span class="codex-item__end">›</span></button>';
      });
      html += '</div>';
      return html;
    }
    html += '<header class="screen__head">' +
      '<h2 class="screen__title">' + esc(cur.name) + '</h2>' +
      '<p class="screen__sub">상자 ' + cur.boxes.length + '개 · 등급 색으로 구분합니다.</p>' +
      '</header>';
    html += '<div style="position:relative;width:100%;max-width:520px;margin:0 auto 12px;">' +
      '<img src="./assets/treasure/' + cur.img + '" alt="' + esc(cur.name) + ' 지도" style="width:100%;display:block;border-radius:12px;">';
    cur.boxes.forEach(function (b) {
      html += '<span style="position:absolute;left:' + (b.x * 100) + '%;top:' + (b.y * 100) + '%;transform:translate(-50%,-50%);' +
        'width:20px;height:20px;border-radius:50%;background:' + treasureGradeColor(b.g) + ';color:#fff;font-size:10px;font-weight:700;' +
        'display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.45);">' + b.no + '</span>';
    });
    html += '</div>';
    return html;
  }
  function bindTreasureScreen() {
    var body = $('#codex-body');
    /* v630 (준형님 지시 12/17): 보물상자 화면에서 뒤로가기가 반응하지 않던 문제 —
       지도 화면이면 지역 목록으로, 목록 화면이면 도감으로 돌아갑니다. */
    var back = body ? $('[data-codex-back]', body) : null;
    if (back) {
      back.addEventListener('click', function () {
        if (CODEX.treasureRegion) { CODEX.treasureRegion = null; renderCodex(); return; }
        CODEX.treasureOpen = false;
        renderCodex();
      });
    }
    $$('[data-treasure]').forEach(function (el) {
      el.addEventListener('click', function () {
        CODEX.treasureRegion = parseInt(el.getAttribute('data-treasure'), 10) || null;
        renderCodex();
      });
    });
  }

  /* ── 도감 · 도술 (v544) — 이미 있는 도술 아이콘(assets/dosul)을 그대로 씁니다 ── */
  function renderFieldScreen() {
    var list = (typeof window !== 'undefined' && window.CODEX_ZONE) || [];
    var html = '<div class="screen-bar">' + codexBack() + '<span class="screen-bar__kicker">사냥터도감</span></div>' +
      '<header class="screen__head">' +
      '<p class="screen__sub">지역별 권장 전투력입니다. 같은 이름은 단계가 다른 곳이고, 확인되지 않은 곳은 「미확인」으로 적습니다.</p>' +
      '</header>';
    if (!list.length) { return html + '<p class="screen__sub">사냥터 자료를 불러오지 못했어요.</p>'; }
    /* v588 (준형님 12/17): 사냥터를 필드 · 비경 · 낙화로 나눕니다. 클라 존 타입이 기준입니다. */
    /* v613: 원본 존 타입을 그대로 카테고리로 나눕니다. 퀘스트 던전·승천의 탑·레이드가
       필드에 섞이지 않게 타입별로 갈랐습니다. */
    /* v893 (준형님 12/23 16:55): 왼쪽 목록을 큰 묶음으로 접었다 펴지게 합니다.
       사냥터(이면)는 112곳이라 묶음 위에 단계 숫자 입력칸을 둡니다. */
    var GROUPS = [['field', '필드', ['field']], ['abyss', '사냥터', ['abyss']],
      ['nakwha', '낙화', ['nakwha']], ['dungeon', '비경', ['dungeon']],
      ['etc', '기타', ['quest', 'tower', 'raid', 'etc']]];
    function catOf(z) {
      var t = String(z.type || '');
      if (t === 'INTERSERVERBOSS') { return 'nakwha'; }
      if (t === 'HUNTINGFIELD') { return 'abyss'; }
      if (t === 'TIMEDUNGEON' || t === 'SecretDen') { return 'dungeon'; }
      if (t === 'QUESTDUNGEON') { return 'quest'; }
      if (t === 'ASCENSIONTOWER') { return 'tower'; }
      if (t === 'RAID' || t === 'FIELDBOSS') { return 'raid'; }
      if (t === 'FIELD') { return 'field'; }
      return 'etc';
    }
    function groupOfCat(cat) {
      for (var gi = 0; gi < GROUPS.length; gi++) { if (GROUPS[gi][2].indexOf(cat) >= 0) { return GROUPS[gi][0]; } }
      return 'etc';
    }
    if (CODEX.fieldCat === null || CODEX.fieldCat === undefined) { CODEX.fieldCat = 'abyss'; }
    var openGroup = CODEX.fieldCat ? groupOfCat(CODEX.fieldCat) : null;
    /* v895 (준형님 12/23 17:26): 접었다 펴는 모양이 버튼과 다를 게 없어서 가로 버튼 5개로 되돌립니다. */
    html += '<div class="field-cats">';
    GROUPS.forEach(function (g) {
      var open = (openGroup === g[0]);
      html += '<button type="button" class="field-cat' + (open ? ' is-on' : '') + '" data-field-group="' + g[0] + '" aria-pressed="' + (open ? 'true' : 'false') + '">' + g[1] + '</button>';
    });
    html += '</div>';
    if (openGroup) { html += '<div class="field-group__body">'; }
    var byName = {};
    var isAbyss = CODEX.fieldCat === 'abyss';
    var FDROP = (typeof window !== 'undefined' && window.CODEX_FIELD_DROP) || {};
    /* v890 (오둥이 결정 12/23): 이면 112곳은 검색·단계 필터로 좁혀 보고, 한 곳만 펼쳐 봅니다. */
    if (isAbyss) {
      html += '<div class="field-tools">' +
        '<input type="search" class="field-q" data-field-q placeholder="사냥터 이름 검색" value="' + esc(CODEX.fieldQ || '') + '" aria-label="사냥터 이름 검색">' +
        '<input type="number" class="field-no" data-field-no min="1" max="112" inputmode="numeric" placeholder="단계 숫자" value="' + esc(CODEX.fieldNo || '') + '" aria-label="사냥터 단계 숫자">' +
        '<select class="field-stage" data-field-stage aria-label="단계 구간">';
      [['전체', '단계 전체'], ['1-20', '1~20단계'], ['21-40', '21~40단계'], ['41-60', '41~60단계'],
       ['61-80', '61~80단계'], ['81-100', '81~100단계'], ['101-112', '101~112단계']].forEach(function (o) {
        html += '<option value="' + o[0] + '"' + ((CODEX.fieldStage || '전체') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      });
      html += '</select></div>';
    }
    function stageOk(step) {
      if (CODEX.fieldNo) {
        var nn = Number(CODEX.fieldNo);
        if (nn && Number(step) !== nn) { return false; }
      }
      var f = String(CODEX.fieldStage || '전체');
      if (f === '전체') { return true; }
      var p = f.split('-');
      return step >= Number(p[0]) && step <= Number(p[1]);
    }
    list.forEach(function (z) {
      if (groupOfCat(catOf(z)) !== openGroup) { return; }
      /* v592 (준형님 12/17): 이름이 확인되지 않은 지역은 행은 남기고 화면에서만 숨깁니다. 이름이 확인되면 hidden을 지우면 됩니다. */
      if (z.hidden) { return; }
      /* 이름이 표에서 확인되지 않은 지역은 임의로 이름을 붙이지 않고 「미확인」으로 표시합니다. */
      var base = z.ko || ('미확인 지역 (' + (z.key || z.id) + ')');
      /* v589 (준형님 12/17): 이면은 단계가 붙은 별개 목록입니다. */
      /* v614 (준형님 확인 12/17): 원본 이름이 이미 「이면 112단계 : …」 형태라
         앱에서 단계를 또 붙이면 두 번 겹칩니다. 이름에 단계가 있으면 그대로 씁니다. */
      var nm = base;
      if (isAbyss && !/^이면\s*\d+\s*단계/.test(base)) {
        nm = '이면 ' + (z.step || '?') + '단계: ' + base;
      }
      (byName[nm] = byName[nm] || []).push(z);
    });
    /* v582 (준형님 12/17): 권장 전투력 내림차순으로 전체를 한 줄로 정렬합니다.
       같은 값이면 이름 가나다순. 묶음 구분 없이 전체 기준입니다. */
    if (isAbyss) {
      var q = String(CODEX.fieldQ || '').trim();
      Object.keys(byName).forEach(function (nm) {
        var arr = byName[nm];
        var step = arr[0] && arr[0].step ? Number(arr[0].step) : 0;
        if (q && nm.indexOf(q) < 0) { delete byName[nm]; return; }
        if (!stageOk(step)) { delete byName[nm]; }
      });
    }
    var rows = Object.keys(byName).map(function (nm) {
      var arr = byName[nm].slice().sort(function (a, b) { return (a.power || 0) - (b.power || 0); });
      return { nm: nm, arr: arr, lo: arr[0].power || 0, no: (arr[0] && arr[0].step) ? Number(arr[0].step) : 0 };
    }).sort(function (a, b) {
      if ((b.lo || 0) !== (a.lo || 0)) { return (b.lo || 0) - (a.lo || 0); }
      /* v613: 숫자가 든 이름(승천의 탑 2층, 10층)은 숫자 크기 순으로 정렬합니다. */
      return a.nm.localeCompare(b.nm, 'ko', { numeric: true });
    });
    var monMap = (typeof window !== 'undefined' && window.CODEX_ZONE_MON) || {};
    /* v581: 몬스터 목록은 지역 id 또는 그 지역의 맵 번호(mk)로 찾습니다.
       낙화의 전장 심처처럼 맵 번호로만 연결된 지역도 목록이 나오게 하려는 것입니다. */
    rows.forEach(function (row) {
      var ids = [];
      row.arr.forEach(function (z) {
        [String(z.id), z.mk ? String(z.mk) : ''].forEach(function (k) {
          if (k && monMap[k] && ids.indexOf(k) < 0) { ids.push(k); }
        });
      });
      row.ids = ids;
    });
    /* v683 (오즈 기준 12/18): 비경 탭에서 몬스터 자료가 없는 구역은 목록 아래로 접어 둡니다. */
    var foldedRows = [];
    if (CODEX.fieldCat === 'dungeon') {
      rows = rows.filter(function (row) {
        if (row.ids.length) { return true; }
        foldedRows.push(row);
        return false;
      });
    }
    function fieldRowHtml(row) {
      var nm = row.nm, ids = row.ids || [];
      var pw = gearNum(row.lo);
      /* v896 (오즈 교차검증 12/23): 낙화의 전장 심처는 확정 9종 드랍표가 있어 줄을 누르면 상세가 열립니다. */
      var NDROP = (typeof window !== 'undefined' && window.CODEX_NAKWHA_DROP) || {};
      if (row.arr && row.arr[0] && NDROP[String(row.arr[0].id)]) {
        var nz = row.arr[0];
        var ng = NDROP[String(nz.id)].groups || [];
        var ncnt = ng.length ? (ng[0].d || []).length : 0;
        return '<div class="field-drop-row" data-nakwha-drop="' + esc(String(nz.id)) + '" data-zone-title="' + esc(nm) + '" role="button" tabindex="0">' +
          '<span class="codex-mon__name">' + esc(nm) + '</span>' +
          '<span class="codex-mon__cnt"><span class="drop-dot"></span>드랍 ' + ncnt + '종</span>' +
          '<span class="codex-mon__pt">권장 전투력 미확인</span>' +
          '</div>';
      }
      if (isAbyss && row.arr && row.arr[0] && FDROP[String(row.arr[0].id)]) {
        var dz = row.arr[0];
        var dn = (FDROP[String(dz.id)].d || []).length;
        return '<div class="field-drop-row" data-zone-drop="' + esc(String(dz.id)) + '"' +
          (ids.length ? ' data-zone-mon="' + esc(ids[0]) + '"' : '') +
          (row.no ? ' data-zone-stage="' + esc(String(row.no)) + '"' : '') +
          ' data-zone-title="' + esc(nm) + '" data-zone-power="' + esc(pw && pw !== '0' ? pw : '권장 전투력 미확인') + '" role="button" tabindex="0">' +
          '<span class="codex-mon__name">' + esc(nm) + '</span>' +
          '<span class="codex-mon__cnt"><span class="drop-dot"></span>드랍 ' + dn + '종</span>' +
          '<span class="codex-mon__pt">' + (pw && pw !== '0' ? pw : '권장 전투력 미확인') + '</span>' +
          '</div>';
      }
      var attr = ids.length ? ' data-zone-mon="' + ids[0] + '" data-zone-title="' + esc(nm) + '" data-zone-power="' + esc(pw && pw !== '0' ? pw : '권장 전투력 미확인') + '" role="button" tabindex="0"' : '';
      return '<div class="codex-mon"' + attr + '>' +
        '<span class="codex-mon__name">' + esc(nm) + '</span>' +
        (ids.length ? '<span class="codex-mon__cnt"><img class="codex-mon__cnt-ico" src="./assets/mon/mon_cmn_000073_thumb.webp" alt="" width="13" height="13" loading="lazy">몬스터</span>' : '<span class="codex-mon__cnt codex-mon__cnt--none">자료 없음</span>') +
        '<span class="codex-mon__pt">' + (pw && pw !== '0' ? pw : '권장 전투력 미확인') + '</span>' +
        '</div>';
    }
    html += '<div class="codex-mons">';
    rows.forEach(function (row) { html += fieldRowHtml(row); });
    html += '</div>';
    if (foldedRows.length) {
      html += '<button type="button" class="field-fold' + (CODEX.fieldNoMon ? ' is-on' : '') + '" data-field-nomon aria-expanded="' + (CODEX.fieldNoMon ? 'true' : 'false') + '">' +
        '몬스터 자료 없음 ' + foldedRows.length + '곳 <span class="field-fold__mark">' + (CODEX.fieldNoMon ? '접기' : '펼치기') + '</span></button>';
      if (CODEX.fieldNoMon) {
        html += '<div class="codex-mons codex-mons--folded">';
        foldedRows.forEach(function (row) { html += fieldRowHtml(row); });
        html += '</div>';
      }
    }
    if (openGroup) { html += '</div>'; }
    html += '<p class="codex-credit">' + CODEX_CREDIT + '</p>';
    html += renderNakwhaDropModal();
    html += renderFieldDropModal();
    html += renderZoneMonDetail();
    return html;
  }

  /* ── 사냥터 드랍 상세 (v890) — 이면 112곳의 몹·드랍을 한 화면에 ── */
  /* v896 — 낙화의 전장 심처 드랍 상세 (몹 묶음별 표) */
  function renderNakwhaDropModal() {
    if (!CODEX.nakwhaDrop) { return ''; }
    var N = (typeof window !== 'undefined' && window.CODEX_NAKWHA_DROP) || {};
    var z = N[String(CODEX.nakwhaDrop)];
    var nm = CODEX.fieldTitle || (z ? z.name : ('낙화 ' + CODEX.nakwhaDrop));
    var html = '<div class="fd-modal" data-nakwha-close>' +
      '<div class="fd-card" role="dialog" aria-modal="true">' +
      '<div class="fd-head"><h3 class="fd-title">' + esc(nm) +
      '<span class="fd-power">확정 9종</span></h3>' +
      '<button type="button" class="fd-x" data-nakwha-close aria-label="닫기">×</button></div>';
    if (!z) { return html + '<p class="zone-set__name">자료를 불러오지 못했어요.</p></div></div>'; }
    if (z.mobs && z.mobs.length) {
      html += '<div class="drop-mons">';
      z.mobs.forEach(function (m) { html += '<span class="drop-mon">' + esc(m) + '</span>'; });
      html += '</div>';
    }
    html += '<p class="drop-cap">확률은 한 마리당 확률입니다. 몹 묶음마다 드랍표가 다릅니다.</p>';
    (z.groups || []).forEach(function (g) {
      html += '<div class="drop-block"><p class="drop-cap"><b>' + esc(g.label) + '</b></p>' +
        '<table class="ds-hunt__tbl hp-tbl drop-tbl"><thead><tr><th>아이템</th><th>등급</th><th>개수</th><th>확률</th></tr></thead><tbody>';
      (g.d || []).forEach(function (it) {
        var p = it.p;
        html += '<tr><td class="hp-itname">' +
          (it.i ? '<img class="hp-itico" src="./assets/drop/' + esc(it.i) + '.webp" alt="" width="18" height="18" loading="lazy" onerror="this.style.visibility=\'hidden\'">' : '') +
          esc(it.n) + '</td><td>' + esc(it.g || '') + '</td><td>' + esc(it.q) + '개</td><td>' +
          (p < 0.0001 ? '0.000%' : (p < 0.001 ? p.toFixed(4) : p.toFixed(3)) + '%') + '</td></tr>';
      });
      html += '</tbody></table></div>';
    });
    html += '</div></div>';
    return html;
  }

  function renderFieldDropModal() {
    if (!CODEX.fieldDrop) { return ''; }
    /* v893: 지도가 있는 사냥터는 지역 상세 안에 맵 → 드랍표 순서로 붙이므로 따로 띄우지 않습니다. */
    if (CODEX.fieldZone) { return ''; }
    var FDROP = (typeof window !== 'undefined' && window.CODEX_FIELD_DROP) || {};
    var d = FDROP[String(CODEX.fieldDrop)];
    var nm = CODEX.fieldTitle || ('사냥터 ' + CODEX.fieldDrop);
    var pw = CODEX.fieldPower || '권장 전투력 미확인';
    var html = '<div class="fd-modal" data-drop-close>' +
      '<div class="fd-card" role="dialog" aria-modal="true">' +
      '<div class="fd-head"><h3 class="fd-title">' + esc(nm) +
      '<span class="fd-power">' + esc(pw) + '</span></h3>' +
      '<button type="button" class="fd-x" data-drop-close aria-label="닫기">×</button></div>';
    if (!d) { return html + '<p class="zone-set__name">드랍 자료를 불러오지 못했어요.</p></div></div>'; }
    if (d.m && d.m.length) {
      html += '<div class="drop-mons">';
      d.m.forEach(function (m) { html += '<span class="drop-mon">' + esc(m) + '</span>'; });
      html += '</div>';
    }
    html += '<p class="drop-cap">사냥터 전체 기준 · 드랍 ' + d.d.length + '종 · 확률은 한 번 사냥에 떨어질 기대값입니다.</p>';
    html += '<div class="drop-list">';
    d.d.forEach(function (it) {
      html += '<div class="drop-row">' +
        (it.i ? '<img class="drop-row__ic" src="./assets/drop/' + esc(it.i) + '.webp" alt="" loading="lazy" width="30" height="30">' : '<span class="drop-row__ic drop-row__ic--none">?</span>') +
        '<span class="drop-row__name">' + esc(it.n) + (it.g ? '<em class="drop-row__grade">' + esc(it.g) + '</em>' : '') + '</span>' +
        '<span class="drop-row__q">' + esc(it.q) + '개</span>' +
        '<span class="drop-row__p">' + (it.p < 0.0001 ? '0.000' : it.p.toFixed(4)) + '%</span>' +
        '</div>';
    });
    html += '</div></div></div>';
    return html;
  }

  /* v908 (준형님 12/24 지시): 사냥터 상세에서 몹을 고르면 그 몹이 주는 것을 보여 줍니다.
     자료 = 게임 클라이언트 표(fbdatadropitemgroup)에서 뽑은 몹별 드랍. 확률은 한 마리 잡았을 때이고,
     묶음 확률을 그 묶음의 서로 다른 아이템 수로 나눈 값입니다. 사냥터 단위 드랍표는 그대로 둡니다. */
  function monDropHtml(name) {
    var D = (typeof window !== 'undefined' && window.CODEX_MON_DROP) || null;
    if (!D || !name) { return ''; }
    var rows = D.mobs && D.mobs[name];
    var head = '<div class="drop-block drop-block--mon"><p class="drop-cap">이 몹이 주는 것';
    if (!rows || !rows.length) {
      return head + ' · 확률 자료 확인 중</p></div>';
    }
    var html = head + ' · ' + rows.length + '종</p>' +
      '<p class="drop-cap">이 몹 하나 기준 · 확률은 한 마리 잡았을 때입니다.</p>' +
      '<div class="drop-list">';
    rows.forEach(function (r) {
      var it = D.items[r[0]] || {};
      var p = Number(r[2]) || 0;
      html += '<div class="drop-row">' +
        (it.i ? '<img class="drop-row__ic" src="./assets/drop/' + esc(it.i) + '.webp" alt="" loading="lazy" width="30" height="30">' : '<span class="drop-row__ic drop-row__ic--none">?</span>') +
        '<span class="drop-row__name">' + esc(it.n || '?') + (it.g ? '<em class="drop-row__grade">' + esc(it.g) + '</em>' : '') + '</span>' +
        '<span class="drop-row__q">' + esc(r[1]) + '개</span>' +
        '<span class="drop-row__p">' + (p < 0.0001 ? '0.000' : p.toFixed(4)) + '%</span>' +
        '</div>';
    });
    html += '</div></div>';
    return html;
  }

  /* v893 (준형님 12/23 16:57): 사냥터를 고르면 맵이 먼저 보이고, 그 아래에 아이템 드랍표가 옵니다. */
  function dropTableHtml(zoneId) {
    var FDROP = (typeof window !== 'undefined' && window.CODEX_FIELD_DROP) || {};
    var d = FDROP[String(zoneId)];
    var API = (typeof window !== 'undefined' && window.YM_HUNT_PROFIT_API) || null;
    var stageNo = CODEX.fieldStageNo ? Number(CODEX.fieldStageNo) : 0;
    var rows = (API && API.dropRows && stageNo) ? API.dropRows(stageNo) : null;
    var pctTxt = function (p) { return p < 0.0001 ? '0.000%' : (p < 0.001 ? p.toFixed(4) : p.toFixed(3)) + '%'; };
    /* v895 (준형님 12/23 17:26): 수익계산기와 같은 순서(분류 묶음 → 확률 높은 순)와 같은 크기로 적습니다. */
    if (rows && rows.length) {
      var html = '<div class="drop-block">' +
        '<p class="drop-cap">사냥터 전체 기준 · 드랍 ' + rows.length + '종 · 확률은 한 마리당 확률입니다.</p>' +
        '<table class="ds-hunt__tbl hp-tbl drop-tbl"><thead><tr><th>아이템</th><th>분류</th><th>개수</th><th>확률</th></tr></thead><tbody>';
      var lastCls = null;
      rows.forEach(function (r) {
        if (r.c !== lastCls) { html += '<tr class="hp-tbl__grp"><td colspan="4">' + esc(r.c || '기타') + '</td></tr>'; lastCls = r.c; }
        var cnt = (r.lo === 1 && r.hi === 1) ? '1개' : (r.lo === r.hi ? r.lo + '개' : r.lo + '~' + r.hi + '개');
        html += '<tr><td class="hp-itname">' +
          (r.ico ? '<img class="hp-itico" src="' + esc(r.ico) + '" alt="" width="18" height="18" loading="lazy">' : '') +
          esc(r.n) + '</td><td>' + esc(r.c || '기타') + '</td><td>' + esc(cnt) + '</td><td>' + pctTxt(r.p) + '</td></tr>';
      });
      html += '</tbody></table></div>';
      return html;
    }
    if (!d || !d.d || !d.d.length) { return ''; }
    var html2 = '<div class="drop-block">' +
      '<p class="drop-cap">사냥터 전체 기준 · 드랍 ' + d.d.length + '종 · 확률은 한 번 사냥에 떨어질 기대값입니다.</p>' +
      '<div class="drop-list">';
    d.d.forEach(function (it) {
      html2 += '<div class="drop-row">' +
        (it.i ? '<img class="drop-row__ic" src="./assets/drop/' + esc(it.i) + '.webp" alt="" loading="lazy" width="30" height="30">' : '<span class="drop-row__ic drop-row__ic--none">?</span>') +
        '<span class="drop-row__name">' + esc(it.n) + (it.g ? '<em class="drop-row__grade">' + esc(it.g) + '</em>' : '') + '</span>' +
        '<span class="drop-row__q">' + esc(it.q) + '개</span>' +
        '<span class="drop-row__p">' + (it.p < 0.0001 ? '0.000' : it.p.toFixed(4)) + '%</span>' +
        '</div>';
    });
    html2 += '</div></div>';
    return html2;
  }

  function renderZoneMonDetail() {
    var groups = (typeof window !== 'undefined' && window.CODEX_ZONE_GROUPS) || {};
    var zoneList = (typeof window !== 'undefined' && window.CODEX_ZONE) || [];
    var list = groups[CODEX.fieldZone];
    if (!CODEX.fieldZone || !list || !list.length) { return ''; }
    var z = null;
    /* v595: 심처처럼 맵 번호(mk)로 연결된 지역도 제목 옆 값을 그대로 보여 줍니다. */
    zoneList.forEach(function (x) { if (String(x.id) === String(CODEX.fieldZone) || String(x.mk) === String(CODEX.fieldZone)) { z = x; } });
    var nm = z ? (z.ko || z.key || ('지역 ' + z.id)) : ('지역 ' + CODEX.fieldZone);
    if (CODEX.fieldTitle) { nm = CODEX.fieldTitle; }
    var powerTxt = CODEX.fieldPower || (z ? gearNum(z.power) : '');
    var sel = CODEX.monName;
    var selText = '';
    var html = '<div class="codex-modal" data-zone-close>' +
      '<div class="codex-modal__card" role="dialog" aria-modal="true">' +
      '<div class="codex-modal__head"><h3 class="codex-modal__title">' + esc(nm) +
      (z ? '<span class="codex-modal__power">' + powerTxt + '</span>' : '') + '</h3>' +
      '<button type="button" class="codex-modal__x" data-zone-close aria-label="닫기">×</button></div>';
    /* v595 (준형님 12/17): 낙화의 전장·심처는 화면에서 확인한 몬스터 목록을 그대로 보여 줍니다.
       rows 형식이면 등급 묶음 대신 이름·전투력·점수 한 줄씩 적습니다. */
    var rowsMode = (list.length === 1 && list[0].rows && list[0].rows.length);
    if (rowsMode) {
      html += '<div class="zone-rows">';
      list[0].rows.forEach(function (m, ri) {
        var meta = [];
        if (m.pw) { meta.push('전투력 ' + gearNum(m.pw)); }
        if (m.sc) { meta.push(m.sc + '점'); }
        if (!m.pw && m.hp !== null && m.hp !== undefined) {
          meta.push('체 ' + gearNum(m.hp) + (m.atk === null || m.atk === undefined ? '' : ' · 공 ' + gearNum(m.atk)));
        }
        /* v913 (준형님 12/24): 이 화면도 다른 사냥터처럼 몹을 누르면 그 몹이 주는 것이 나오게 */
        var rowOn = sel && sel.z === CODEX.fieldZone && sel.g === 0 && sel.l === 0 && sel.i === ri;
        html += '<button type="button" class="zone-row' + (rowOn ? ' is-on' : '') + '" data-zone-mon-name="0:0:' + ri + '" aria-label="' + esc(m.n) + '">' +
          (m.ic ? '<img class="zone-row__ic" src="./assets/mon/' + esc(m.ic) + '.webp" alt="" loading="lazy" width="28" height="28">'
                : '<span class="zone-row__ic zone-row__ic--none">' + esc((m.n || '?').slice(0, 1)) + '</span>') +
          '<span class="zone-row__name">' + esc(m.n) + '</span>' +
          '<span class="zone-row__meta">' + esc(meta.join(' · ')) + '</span>' +
          '</button>';
      });
      html += '</div>';
      var rowSel = (sel && sel.z === CODEX.fieldZone && sel.g === 0 && sel.l === 0 && list[0].rows[sel.i]) ? list[0].rows[sel.i].n : '';
      html += '<p class="zone-set__name">' + (rowSel ? esc(rowSel) : '몹을 누르면 그 몹이 주는 것이 나옵니다.') + '</p>';
      if (rowSel) { html += monDropHtml(rowSel); }
    }
    /* v781 (준형님 12/21): 지역 상세 순서 — 제목 → 지도 → 지도 조작 → 종족별 몹 아이콘 → 안내문 → 능력치.
       지도는 hunt-profit.js가 제목(head) 바로 뒤에 붙이고, 안내문은 아래 빈 칸(data-zone-notes)에 들어갑니다. */
    if (!rowsMode) {
      var gradeName = function (g) {
        var gradeKo = g.grade === 'Normal' ? '일반' : (g.grade === 'Elite' ? '희귀' : (g.grade || ''));
        return gradeKo + (g.lv ? ' Lv' + g.lv : '');
      };
      var multi = list.length > 1;
      html += '<div class="zone-fam">';
      list.forEach(function (g, gi) {
        g.lines.forEach(function (ln, li) {
          html += '<div class="zone-lin"><span class="zone-lin__name">' + esc(ln.lin) +
            (multi ? '<em class="zone-lin__grade">' + esc(gradeName(g)) + '</em>' : '') +
            '</span><div class="zone-icons">';
          ln.mons.forEach(function (m, mi) {
            var on = sel && sel.z === CODEX.fieldZone && sel.g === gi && sel.l === li && sel.i === mi;
            html += '<button type="button" class="zone-icon' + (on ? ' is-on' : '') + '" data-zone-mon-name="' + gi + ':' + li + ':' + mi + '" aria-label="' + esc(m.n) + '">' +
              (m.ic ? '<img src="./assets/mon/' + esc(m.ic) + '.webp" alt="" loading="lazy" width="34" height="34">' : '<span>' + esc((m.n || '?').slice(0, 1)) + '</span>') +
              '</button>';
            if (on) { selText = m.n; }
          });
          html += '</div></div>';
        });
      });
      html += '</div>';
      html += '<p class="zone-set__name">' + (selText ? esc(selText) : '아이콘을 누르면 이름이 나옵니다.') + '</p>';
      if (selText) { html += monDropHtml(selText); }
    }
    html += '<div class="zone-notes" data-zone-notes></div>';
    if (!rowsMode) {
      /* 능력치 — 등급·레벨과 일반 체·공·방은 맨 아래에 모아 적습니다 */
      html += '<div class="zone-stats">';
      list.forEach(function (g) {
        var statSpans = (g.hp === null || g.hp === undefined ? '' : '<span>체 ' + gearNum(g.hp) + '</span>') +
          (g.atk === null || g.atk === undefined ? '' : '<span>공 ' + gearNum(g.atk) + '</span>') +
          (g.def === null || g.def === undefined ? '' : '<span>방 ' + gearNum(g.def) + '</span>');
        html += '<p class="zone-set__line"><b>' + esc(gradeName(g)) + '</b>' + statSpans + '</p>';
      });
      html += '</div>';
    }
    if (CODEX.fieldDrop) { html += dropTableHtml(CODEX.fieldDrop); }
    html += '</div></div>';
    return html;
  }

  /* 강화 1~100 피해량 — 클뜯 계수 × (1+강화계수), 소수 첫째 자리 버림 */
  function dosulDmgRows(info, facArr) {
    var rows = [];
    for (var L = 1; L <= 100; L++) {
      var f = (facArr && facArr[L - 1]) || 0;
      var cells = ['+' + L];
      info.p.forEach(function (pr) {
        var v = Math.floor(pr[0] * 100 * (1 + f) * 10 + 1e-9) / 10;
        cells.push(v.toFixed(1) + '%');
      });
      rows.push(cells);
    }
    return rows;
  }

  /* ── 도감 · 도술 상세 (v597) — 게임 「도술 상세」와 같은 순서·표기 ──
     자료: js/dosul-desc-data.js(클라 설명문·등급·도술 조각) + js/dosul-dmg-data.js(계수·사거리·시전)
     숫자는 강화 단계에 따라 설명문 안에서 바로 바뀝니다. */
  var DSD_TABS = [['info', '정보'], ['enh', '증강'], ['trans', '돌파']];
  var DSD_ICO = {
    target: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="10" cy="10" r="3.2" fill="currentColor"/></svg>',
    cast: '<svg viewBox="0 0 20 20"><path d="M5.5 3h9M5.5 17h9M6.5 3c0 3.6 7 3.9 7 7s-7 3.4-7 7M13.5 3c0 3.6-7 3.9-7 7s7 3.4 7 7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    cd: '<svg viewBox="0 0 20 20"><path d="M3.6 10a6.4 6.4 0 1 1 2 4.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M3.4 6.2v4.2h4.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M10 6.4v3.9l2.8 1.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    range: '<svg viewBox="0 0 20 20"><path d="M3 10h3.4M13.6 10H17M10 3v3.4M10 13.6V17" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M10 6.6l1.5 2.6h-3z" fill="currentColor"/></svg>'
  };

  function dsdFacArr(id, kind) {
    var D = (typeof window !== 'undefined' && window.YM_DOSUL_DMG) || null;
    var DS = (typeof window !== 'undefined' && window.YM_DOSUL_DESC) || null;
    if (kind === 'h') { return (DS && DS.healFac) || null; }
    if (!D) { return null; }
    return (D.facAlt && D.facAlt[String(id)]) || D.fac || null;
  }
  /* 강화 0 = 기본값, 1~100 = 기본값 × (1+계수), 소수 첫째 자리 버림
     v881 — trPct: 돌파 누적 「모든 피해량 +N%」(fbdataskilltranscendparts trRow[3]). 게임 +N 툴팁처럼 기본 계수에 이 배수를 곱해
     소수 첫째 자리 버림 (돌풍 강격 6돌: 44.7→52.7 · 134.1→158.2 · 17.88→21) */
  function dsdVal(base, kind, id, L, trPct) {
    if (!kind) { return base; }
    var a = dsdFacArr(id, kind);
    var f = (a && L >= 1) ? (a[L - 1] || 0) : 0;
    var tm = 1 + (Number(trPct) || 0) / 100;
    return Math.floor(base * (1 + f) * tm * 10 + 1e-9) / 10;
  }
  function dsdFmt(v) {
    var s = (Math.round(v * 10) / 10).toFixed(1);
    return s.replace(/\.0$/, '');
  }
  /* v874 — 강화 효과 표 전용 소수 2자리 표시. dsdFmt(1자리)는 다른 12곳이 함께 쓰므로 건드리지 않습니다. */
  function dsdFmt2(v) {
    return (Math.round(v * 100) / 100).toFixed(2);
  }
  function dsdDelta(v, base) {
    var d = Math.round((v - base) * 10) / 10;
    return d ? '(▲' + dsdFmt(d) + '%)' : '';
  }

  function dsdDescHtml(rec, id, enh, trPct) {
    if (!rec || !rec.d) { return '도술 설명은 아직 확인하지 못했습니다.'; }
    return dsdSegsHtml(rec.d, id, enh, trPct);
  }

  function dsdSegsHtml(srcSegs, id, enh, trPct) {
    var L = CODEX.dosulLv || 0;
    var segs = srcSegs.map(function (s) { return s.slice(); });
    var out = '';
    for (var i = 0; i < segs.length; i++) {
      var seg = segs[i];
      if (seg[0] === 'n') {
        var base = Number(seg[1]);
        var kind = seg[2] || '';
        var v = dsdVal(base, kind, id, L, trPct);
        var pct = '';
        var nxt = segs[i + 1];
        if (nxt && nxt[0] === 't' && String(nxt[1]).charAt(0) === '%') {
          pct = '<span class="dsd-hl">%</span>';
          segs[i + 1] = ['t', String(nxt[1]).slice(1), nxt[2]];
        }
        out += '<span class="dsd-n" data-b="' + base + '" data-f="' + kind + '">' +
          '<span class="dsd-num">' + dsdFmt(v) + '</span>' + pct +
          (pct && enh ? '<span class="dsd-delta">' + (L > 0 ? dsdDelta(v, base) : '') + '</span>' : '') +
          '</span>';
        continue;
      }
      var txt = esc(String(seg[1] == null ? '' : seg[1])).replace(/\n/g, '<br>');
      out += seg[2] ? '<span class="dsd-hl">' + txt + '</span>' : txt;
    }
    return out;
  }

  function dsdFact(ico, k, v) {
    return '<div class="dsd-fact"><span class="dsd-fact__ico">' + ico + '</span><span>' +
      '<span class="dsd-fact__k">' + esc(k) + '</span><br><span class="dsd-fact__v">' + esc(v) + '</span></span></div>';
  }

  function renderDosulDetail() {
    var data = (typeof window !== 'undefined' && window.YM_DOSUL_DATA) || null;
    var D = (typeof window !== 'undefined' && window.YM_DOSUL_DMG) || null;
    var DS = (typeof window !== 'undefined' && window.YM_DOSUL_DESC) || null;
    if (!data || !data.skills || !CODEX.dosulSkill || !DS) { return ''; }
    var sk = null;
    data.skills.forEach(function (x) { if (String(x.id) === String(CODEX.dosulSkill)) { sk = x; } });
    if (!sk) { return ''; }
    var id = String(sk.id);
    var rec = DS.skills[id] || null;
    var info = (D && D.skills) ? D.skills[id] : null;
    var styleName = {};
    (data.styles || []).forEach(function (st) { styleName[st.key] = st.name; });
    var L = Math.max(0, Math.min(100, CODEX.dosulLv || 0));
    var effRec = (typeof window !== 'undefined' && window.YM_ENH_EFFECT && window.YM_ENH_EFFECT.skills)
      ? window.YM_ENH_EFFECT.skills[id] : null;
    var tab = CODEX.dosulDetailTab === 'enh' ? 'enh' : (CODEX.dosulDetailTab === 'trans' ? 'trans' : 'info');
    /* v735: 강화 효과 자료가 있는 도술에만 「증강」 탭을 보여 줍니다(없으면 정보 탭으로) */
    if (tab === 'enh' && !effRec) { tab = 'info'; }
    var icons = (typeof window !== 'undefined' && window.YM_DOSUL_ICONS) || null;
    var icon = (icons && icons.has && icons.has(sk.id))
      ? icons.html(sk.id, { size: 64, label: sk.n })
      : '<span class="dsd-ico__fallback">' + esc((sk.n || '?').slice(0, 1)) + '</span>';
    var grade = (rec && rec.g) || sk.g || '';
    var t = info ? info.t : null;
    var cdv = (rec && parseFloat(rec.cd)) || sk.cd || 0;
    var rgv = (rec && parseFloat(rec.r)) || (info && info.r) || 0;
    var pcv = rec ? (parseFloat(rec.pc) || 0) : 0;
    if (!pcv && info && info.c) { pcv = Number(info.c) || 0; }
    var hits = '';
    if (info && info.p && info.p.length) {
      hits = info.p.map(function (p, i) { return (i ? '추가 ' : '') + p[1] + '회'; }).join(' + ');
    }
    var html = '<div class="dsd" data-dosul-close>' +
      '<div class="dsd__card" role="dialog" aria-modal="true" aria-label="' + esc(sk.n) + ' 상세">' +
      '<div class="dsd__top">' +
      '<div class="dsd__tabs">';
    DSD_TABS.forEach(function (tb) {
      if (tb[0] === 'enh' && !effRec) { return; }
      html += '<button type="button" class="dsd__tab' + (tab === tb[0] ? ' is-on' : '') + '" data-dsd-tab="' + tb[0] + '">' + tb[1] + '</button>';
    });
    html += '</div><button type="button" class="dsd__x" data-dosul-close aria-label="닫기">×</button></div>' +
      '<div class="dsd__head">' +
      '<div class="dsd__ico">' + icon + '</div>' +
      '<div class="dsd__id">' +
      '<h3 class="dsd__name">' + esc(sk.n) + '</h3>' +
      '<div class="dsd__badges">' +
      '<span class="dsd-badge dsd-badge--grade' + (grade === '특별' ? ' is-top' : '') + '">' + esc(grade) + '</span>' +
      (rec && rec.hy ? '<span class="dsd-badge dsd-badge--hyun">현신</span>' : '') +
      '<span class="dsd-badge dsd-badge--pve"><i></i>PVE</span>' +
      '</div></div></div>';
    if (tab === 'trans') {
      /* 돌파 — 클라 fbdataskilltranscendparts 의 1~10단계 파츠. 자료 없는 도술은 「미확인」. */
      var trRows = (rec && rec.tr) || null;
      var hxsegs = (rec && rec.hx) || null;
      html += '<p class="dsd-translead">1단계부터 10단계까지, 그 단계까지 누적된 효과입니다.</p>';
      if (rec && rec.bp) {
        html += '<div class="dsd-t6"><div class="dsd-t6__k">돌파 보너스</div>' +
          '<div class="dsd-t6__v">' + esc(rec.bp) + '</div></div>';
      }
      html += '<div class="dsd-trans">';
      if (trRows) {
        for (var ti = 0; ti < trRows.length; ti++) {
          var st = trRows[ti];
          var ef = st ? esc(st[0] || '') : '';
          if (st && st[1]) {
            ef += (ef ? '<br>' : '') + '<span class="dsd-trans__b">' + esc(st[1]) + '</span>';
          }
          html += '<div class="dsd-trans__row"><span class="dsd-trans__st">' + (ti + 1) + '단계</span>' +
            '<span class="dsd-trans__ef">' + (ef || '미확인') + '</span></div>';
        }
      } else {
        html += '<div class="dsd-trans__row"><span class="dsd-trans__st">1~10단계</span>' +
          '<span class="dsd-trans__ef">미확인</span></div>';
      }
      html += '</div>';
      if (hxsegs) {
        html += '<div class="dsd-t6"><div class="dsd-t6__k">신식 개방</div>' +
          '<div class="dsd-t6__v">' + dsdSegsHtml(hxsegs, id, tab === 'enh') + '</div></div>';
      }
      html += '</div></div>';
      return html;
    }
    if (tab === 'enh') {
      html += '<div class="dsd-lv">' +
        '<button type="button" class="dsd-lv__b" data-dsd-lv="-10" aria-label="10 내리기">◀◀</button>' +
        '<button type="button" class="dsd-lv__b" data-dsd-lv="-1" aria-label="1 내리기">−</button>' +
        '<span class="dsd-lv__n">' + L + '강</span>' +
        '<button type="button" class="dsd-lv__b" data-dsd-lv="1" aria-label="1 올리기">+</button>' +
        '<button type="button" class="dsd-lv__b" data-dsd-lv="10" aria-label="10 올리기">▶</button>' +
        '</div>';
      html += '<div data-enheff="1">' + dsdEnhEffHtml(id, L) + '</div>';
    }
    var TR = Math.max(0, Math.min(10, CODEX.dosulTrans || 0));
    var trRow = (rec && rec.tr && TR >= 1) ? rec.tr[TR - 1] : null;
    var tgtBonus = trRow ? (trRow[2] || 0) : 0;
    if (tab === 'info') {
      /* v809 — 도술 이름·태그(일반 · PVE) 아래, 「돌파 - N단계 +」 바로 위에 2D 허수아비 미리보기.
         6돌파 이상(특별도술 has6)이면 미리보기도 6돌 이펙트·범위·타수로 자동 연동됩니다. */
      var pvInfo = (typeof window !== 'undefined' && window.YM_DOSUL2D && window.YM_DOSUL2D.info) ? window.YM_DOSUL2D.info(sk.id, TR >= 6) : null;
      var pvSix = !!(TR >= 6 && pvInfo && pvInfo.has6);
      /* v984 — V2.001(html.ui2 전용) 시트 B안 AI 스프라이트 미리보기 토글 — 도술 영상을 보낸 54종(+연계 2종=56)만 적용(영상 없는 도술은 기존 도령 그대로).
         일반 화면(html.ui2 OFF)은 이 줄 자체를 그리지 않습니다 */
      var dsdUi2 = !!(typeof document !== 'undefined' && document.documentElement && document.documentElement.classList.contains('ui2'));
      var dsdSdN = 0;
      try { if (window.YM_DOSUL2D && window.YM_DOSUL2D._sdMap) { dsdSdN = Object.keys(window.YM_DOSUL2D._sdMap()).length || 0; } } catch (e) {}
      var dsdSdBar = dsdUi2
        ? '<div class="dsd2d__sdbar" data-dsd2d-sdbar role="group" aria-label="2D 미리보기 캐릭터 스프라이트">' +
            '<span class="dsd2d__sdlab">캐릭터</span>' +
            '<button type="button" class="dsd2d__sdchip" data-dsd2d-sdmode="legacy" aria-pressed="false">기존 도령</button>' +
            '<button type="button" class="dsd2d__sdchip is-on" data-dsd2d-sdmode="sd" aria-pressed="true">시트 B안<small class="dsd2d__sdtag">' + (dsdSdN ? '영상 ' + dsdSdN + '종' : '영상 도술만') + '</small></button>' +
            '<span class="dsd2d__sdnote" data-dsd2d-sdnote></span>' +
          '</div>'
        : '';
      if (pvInfo && pvInfo.scares) {
        html += '<div class="dsd2d' + (pvSix ? ' is-six' : '') + '" data-dsd2d data-dsd2d-skill="' + esc(id) + '" data-dsd2d-six="' + (pvSix ? '1' : '0') + '">' +
          '<div class="dsd2d__head">' +
          '<span class="dsd2d__title">2D 허수아비 미리보기</span>' +
          (pvSix ? '<span class="dsd2d__badge dsd2d__badge--six">6돌 적용</span>' : '') +
          '<button type="button" class="dsd2d__replay" data-dsd2d-replay aria-label="다시보기">↻ 다시보기</button>' +
          '</div>' +
          dsdSdBar +
          '<div class="dsd2d-stage">' +
          '<canvas class="dsd2d__cv" aria-label="' + esc(sk.n) + ' 2D 허수아비 미리보기"></canvas>' +
          '<div class="dsd2d__hud">' +
          '<span class="dsd2d__pill">타수 <b data-dsd2d-hit>0</b>/<span data-dsd2d-hitmax>0</span></span>' +
          '<span class="dsd2d__pill">누적 <b data-dsd2d-dmg>0%</b></span>' +
          '</div>' +
          '</div>' +
          '<div class="dsd2d__chain" data-dsd2d-chain hidden></div>' +
          '<p class="dsd2d__note">점선 = 실제 타격 범위 · 1m 격자 · 허수아비 ' + pvInfo.scares + '마리' + (pvInfo.range ? ' (' + esc(pvInfo.range) + ')' : '') + '</p>' +
          '</div>';
      }
      html += '<div class="dsd-translv">' +
        '<span class="dsd-translv__k">돌파</span>' +
        '<button type="button" class="dsd-lv__b" data-dsd-tr="-1" aria-label="1 내리기">−</button>' +
        '<span class="dsd-translv__n">' + TR + '단계</span>' +
        '<button type="button" class="dsd-lv__b" data-dsd-tr="1" aria-label="1 올리기">+</button>' +
        (rec && rec.d6 ? '<span class="dsd-translv__hint">6단계에서 효과가 바뀝니다</span>' : '') +
        '</div>';
    }
    var descRec = rec;
    if (tab === 'info' && TR >= 6 && rec && rec.d6) {
      descRec = { d: rec.d6 };
    }
    /* v881 — 돌파 누적 「모든 피해량 +N%」·재사용 대기시간 −N초를 정보 탭의 설명 숫자·대기시간에 반영(인게임 +6 툴팁과 같은 값).
       · 0단계는 종전 그대로, 1단계 이상부터 trRow[3] 배수를 설명 숫자에 곱합니다(6돌 돌풍 강격 52.7%×3 · 158.2%×1 · 21%×6).
       · 강화(증강) 탭은 강화 계수만 보여 주는 표라 여기서는 돌파 배수를 넣지 않습니다. */
    var trPct = (tab === 'info' && TR >= 1 && trRow && trRow[3] !== null && trRow[3] !== undefined) ? (Number(trRow[3]) || 0) : 0;
    var trCd = (TR >= 1 && trRow && trRow[4] !== null && trRow[4] !== undefined) ? (Number(trRow[4]) || 0) : 0;
    html += '<p class="dsd__desc">' + dsdDescHtml(descRec, id, tab === 'enh', trPct) + '</p>';
    if (tab === 'info' && TR >= 1 && trRow) {
      var tl = [];
      if (trRow[3] !== null && trRow[3] !== undefined) { tl.push('모든 피해량 +' + dsdFmt(Number(trRow[3])) + '%'); }
      if (trRow[4] !== null && trRow[4] !== undefined) { tl.push('재사용 대기시간 −' + dsdFmt(Number(trRow[4])) + '초'); }
      if (trRow[1]) { tl.push(trRow[1]); }
      if (TR >= 6 && rec && rec.bp) {
        /* v881 — 6돌 보너스 문구 속 계수도 같은 돌파 배수로 바꿔 설명과 어긋나지 않게(17.88% → 21%) */
        var bpTxt = String(rec.bp).replace(/(\d+(?:\.\d+)?)\s*%/g, function (m, n) { return dsdFmt(Math.floor(Number(n) * (1 + trPct / 100) * 10 + 1e-9) / 10) + '%'; });
        tl.push(bpTxt);
      }
      if (tl.length) {
        html += '<p class="dsd-transnote">돌파 ' + TR + '단계 기준 · ' + esc(tl.join(' · ')) + '</p>';
      }
    }
    var tgtN = (t ? Number(t) : 1) + tgtBonus;
    /* v881 — 재사용 대기시간도 돌파 누적 감소(−trCd초) 반영 (돌풍 강격 6돌: 11 − 0.99 = 10.01 → 10초) */
    var cdShow = Math.max(0.1, (Number(cdv) || 0) - trCd);
    html += '<div class="dsd__facts">' +
      dsdFact(DSD_ICO.target, '대상', (!tgtN || tgtN === 1) ? '단일' : (tgtN + '명')) +
      dsdFact(DSD_ICO.cast, '시전 방식', pcv > 0 ? dsdFmt(pcv) + '초 시전' : '즉시 시전') +
      dsdFact(DSD_ICO.cd, '재사용 대기시간', dsdFmt(cdShow) + '초') +
      dsdFact(DSD_ICO.range, '사거리', dsdFmt(Number(rgv) || 0)) +
      '</div>';
    var ch = (DS.chain || {})[id] || null;
    if (ch) {
      var secs = ch.ms ? (ch.ms / 1000) : (ch.window || 0);
      var cnt = ch.count || ch.uses || 1;
      html += '<div class="dsd__sec">연계 도술</div>' +
        '<div class="dsd-chain">' +
        '<button type="button" class="dsd-chain__name" data-dsd-chain="' + (CODEX.dosulChainOpen ? '0' : '1') + '">' +
        esc(ch.name || '연계') + (CODEX.dosulChainOpen ? ' ▴' : ' ▾') + '</button>' +
        '<span class="dsd-chain__cond">' + esc(sk.n) + ' 사용 후 ' + dsdFmt(secs) + '초 안에 다시 쓰면 이어집니다 · 최대 ' + cnt + '회</span>' +
        '</div>';
      if (CODEX.dosulChainOpen) {
        var rows2 = [];
        rows2.push(['조건', esc(sk.n) + ' 사용 후 ' + dsdFmt(secs) + '초 이내 재사용']);
        rows2.push(['최대 연계', cnt + '회']);
        if (ch.per && ch.per.length) { rows2.push(['연계 계수', ch.per.join(' / ') + '%']); }
        if (ch.hits) { rows2.push(['연계 타격', ch.hits + '회']); }
        if (ch.cool) { rows2.push(['연계 후 대기', dsdFmt(ch.cool) + '초']); }
        html += gearTable(['항목', '값'], rows2);
      }
    }
    /* 사전 — 이름·설명·수치에 더해 어디서 나오는지까지 붙입니다 */
    /* v735: 등급은 배지에, 타격 수는 강화표 머리에 이미 있어 사전에서 뺍니다 */
    html += '<div class="dsd__dict"><div class="dsd__dict-t">사전</div><dl class="dsd__rows">';
    html += '<div><dt>계열</dt><dd>' + esc(styleName[sk.st] || sk.st || '미확인') + '</dd></div>';
    html += '<div><dt>획득</dt><dd>' + (rec && rec.pc_name
      ? esc(rec.pc_name) + (rec.pc_desc ? '<br><span class="dsd__sub">' + esc(rec.pc_desc) + '</span>' : '')
      : '미확인') + '</dd></div>';
    html += '</dl></div>';

    if (info && info.p && info.p.length) {
      var fac = dsdFacArr(id, 'd');
      var head = ['강화'];
      info.p.forEach(function (p, i) { head.push((i ? '추가 ' : '') + p[1] + '회'); });
      html += '<div class="dsd__sec">강화 1~100 수치</div>' +
        '<p class="codex-modal__note">소수 첫째 자리 버림입니다. 게임 화면에는 여기에 돌파·신식 배수가 더 곱해집니다.</p>' +
        gearTable(head, dosulDmgRows(info, fac));
      var tot = 0; var expr = [];
      info.p.forEach(function (p) { tot += p[0] * p[1]; expr.push(p[0] + '×' + p[1]); });
      var totTxt = (sk.c !== undefined && sk.c !== null) ? String(sk.c) : String(Math.floor(tot * 1000) / 10);
      html += '<p class="codex-modal__note">계수 ' + totTxt + '%는 1회 시전 총합입니다 (' + expr.join(' + ') + ').</p>';
    }
    html += '</div></div>';
    return html;
  }

  /* v874 — 강화 효과(공격력 증가·주는 피해 증가)를 클라 원본 계수로 표시합니다.
     값 = 기준 15.00 × (1 + fbdataskillfactor f5[레벨]) · 소수 2자리. 1~100강 전 레벨 확정입니다.
     v887 (준형님 승인 12/23) — 신식 개방 강화 효과도 같은 f5 계수로 1~100강 전부 표시합니다.
     값 = 기준 10.00 × (1 + f5[레벨]) · 소수 2자리. 0강 기준값은 화면 확인 전이라 「미확인」입니다. */
  function dsdEnhEffHtml(id, L) {
    var EFF = (typeof window !== 'undefined' && window.YM_ENH_EFFECT) || null;
    var rec = (EFF && EFF.skills) ? EFF.skills[String(id)] : null;
    if (!rec) { return ''; }
    var base = (rec.base != null ? rec.base : ((EFF && EFF.base) || 15));
    var openBase = (rec.openBase != null ? rec.openBase : 10);
    var f5 = rec.f5 || [];
    var valAt = function (lv) {
      if (!f5.length) { return null; }
      if (lv <= 0) { return base; }
      var i = Math.min(f5.length, Math.round(lv)) - 1;
      var c = Number(f5[i]);
      return isFinite(c) ? base * (1 + c) : null;
    };
    var openAt = function (lv) {
      if (!f5.length || lv <= 0) { return null; }
      var i = Math.min(f5.length, Math.round(lv)) - 1;
      var c = Number(f5[i]);
      return isFinite(c) ? openBase * (1 + c) : null;
    };
    var tag = function (v) {
      return (v == null) ? '미확인' : dsdFmt2(v) + '%';
    };
    var rows = [];
    rows.push([{ raw: '공격력 증가' }, { raw: tag(valAt(L)) + ' <span class="dsd__sub">· ' + rec.sec + '초</span>' }]);
    rows.push([{ raw: '주는 피해 증가' }, { raw: tag(valAt(L)) + ' <span class="dsd__sub">· ' + rec.sec + '초</span>' }]);
    if (rec.open || rec.openBase != null) { rows.push([{ raw: '신식 개방 강화 효과' }, { raw: tag(openAt(L)) }]); }
    return '<div class="dsd__sec">강화 효과 <span class="dsd__sub">' + L + '강 기준</span></div>' +
      '<p class="codex-modal__note">' + esc(rec.note || (EFF && EFF.note) || '') + '</p>' +
      gearTable(['효과', '값'], rows);
  }

  function dsdRefresh(card) {
    if (!card) { return; }
    var L = Math.max(0, Math.min(100, CODEX.dosulLv || 0));
    var id = String(CODEX.dosulSkill || '');
    var out = card.querySelector('.dsd-lv__n');
    if (out) { out.textContent = L + '강'; }
    var list = card.querySelectorAll('.dsd-n');
    for (var i = 0; i < list.length; i++) {
      var n = list[i];
      var base = Number(n.getAttribute('data-b'));
      var kind = n.getAttribute('data-f') || '';
      var v = dsdVal(base, kind, id, L);
      var num = n.querySelector('.dsd-num');
      if (num) { num.textContent = dsdFmt(v); }
      var dl = n.querySelector('.dsd-delta');
      if (dl) { dl.textContent = (L > 0 && kind) ? dsdDelta(v, base) : ''; }
    }
    var effBox = card.querySelector('[data-enheff]');
    if (effBox) { effBox.innerHTML = dsdEnhEffHtml(id, L); }
  }

  /* v759 (준형님 12/20 지시): 도술 강화 개방 재료는 강에 따라 다릅니다.
     원본 fbdataskilllimitbreakmaterial 10행에서 확인했습니다 —
     10~50강 개방은 요혼석(110000000), 60~100강 개방은 금강요혼석(110000040)이 듭니다.
     51~99강은 초승달 곡옥(110000030)이 함께 듭니다. */
  function dsdMatKind(oc) {
    var n = String(oc);
    if (n === '110000030') { return 'orb'; }
    if (n === '110000040') { return 'gold'; }
    return 'soul';
  }
  function dsdMatIcon(kind) { return kind === 'orb' ? 'orb_seogwang' : (kind === 'gold' ? 'soul_diamond' : 'soul_common'); }
  function dsdMatName(kind) { return kind === 'orb' ? '초승달 곡옥' : (kind === 'gold' ? '금강요혼석' : '요혼석'); }

  function renderDosulEnhance() {
    var rows = (typeof window !== 'undefined' && window.YM_DOSUL_ENH) || [];
    if (!rows.length) { return '<p class="screen__sub">도술 강화 자료를 불러오지 못했어요.</p>'; }
    var ranges = [['전체', 0, 999], ['1~10', 1, 10], ['11~50', 11, 50], ['51~100', 51, 100]];
    var cur = ranges[0];
    ranges.forEach(function (r) { if (r[0] === CODEX.dosulRange) { cur = r; } });
    var shown = rows.filter(function (r) { return r[0] >= cur[1] && r[0] <= cur[2]; });
    var chips = '<div class="codex-chips">';
    ranges.forEach(function (r) {
      chips += '<button type="button" class="codex-chip' + (CODEX.dosulRange === r[0] ? ' is-on' : '') + '" data-dosul-range="' + r[0] + '">' + r[0] + '</button>';
    });
    chips += '</div>';
    /* v612 (오즈 대조 확인 12/17): 51~99단계에는 초승달 곡옥(원본 110000030)이 함께 듭니다.
       수량은 원본 f9 그대로이고 51~99 합이 2,484개입니다. */
    /* v629 (오즈 대조 확인 12/17): 10단위 개방 행의 엽전은
       10단계 200,000 / 20단계 600,000 / 30단계 1,200,000 / 40단계 2,000,000 / 50단계 3,000,000 /
       60단계 10,500,000 / 70단계 29,000,000 / 80단계 64,000,000 / 90단계 125,000,000 / 100단계 210,000,000 입니다.
       v759: 개방 행도 재료 ID를 함께 들고 있어(요혼석·금강요혼석) 아래 공통 처리로 그립니다. */
    var body = shown.map(function (r) {
      var lv = r[0], book = r[1], coin = r[2], oc = r[3], os = r[4];
      var matCell = '';
      var coinVal = coin;
      if (oc && os) {
        var kind = dsdMatKind(oc);
        var nm = (lv % 10 === 0) ? dsdMatName(kind) + ' ' : '';
        matCell = { raw: matInline(dsdMatIcon(kind), nm + gearNum(os) + '개') };
      }
      var bookCell = book ? { raw: matInline('tmp_dosul_manual', gearNum(book) + '권') } : '';
      return ['+' + lv, bookCell, matCell, gearNum(coinVal)];
    });
    return '<div class="menu-card">' +
      '<p class="screen__sub" style="margin:0 0 6px">단계별로 드는 도술 강화 요령서·재료·엽전입니다. 10강 단위 개방은 10~50강이 요혼석, 60~100강이 금강요혼석과 엽전이 함께 들고, 51~99강은 초승달 곡옥이 함께 듭니다.</p>' +
      chips +
      gearTable(['강화', '도술 강화 요령서', '재료', '엽전'], body) +
      '</div>';
  }

  /* v758 (준형님 12/20 지시): 도감 → 도술 「계산기」 탭.
     현재 강화와 목표 강화를 넣으면 그 사이에 드는 도술 강화 요령서·재료·엽전을 구간별로 더해 보여 줍니다.
     값은 강화 탭과 같은 원본 표(window.YM_DOSUL_ENH)만 씁니다. 추측값을 넣지 않습니다. */
  function dsdCalcTotals(cur, goal) {
    var rows = (typeof window !== 'undefined' && window.YM_DOSUL_ENH) || [];
    var from = Math.max(0, Math.min(100, cur)) + 1;
    var to = Math.max(0, Math.min(100, goal));
    var blocks = [];
    var sum = { book: 0, soul: 0, gold: 0, orb: 0, coin: 0 };
    var b = null;
    rows.forEach(function (r) {
      var lv = r[0];
      if (lv < from || lv > to) { return; }
      var book = r[1] || 0;
      var coin = r[2] || 0;
      var oc = r[3] || 0;
      var os = r[4] || 0;
      var soul = 0, gold = 0, orb = 0;
      if (oc && os) {
        var kind = dsdMatKind(oc);
        if (kind === 'orb') { orb = os; } else if (kind === 'gold') { gold = os; } else { soul = os; }
      }
      var bi = Math.floor((lv - 1) / 10);
      if (!b || b.i !== bi) {
        b = { i: bi, from: lv, to: lv, book: 0, soul: 0, gold: 0, orb: 0, coin: 0 };
        blocks.push(b);
      }
      b.to = lv;
      b.book += book; b.soul += soul; b.gold += gold; b.orb += orb; b.coin += coin;
      sum.book += book; sum.soul += soul; sum.gold += gold; sum.orb += orb; sum.coin += coin;
    });
    return { blocks: blocks, sum: sum, from: from, to: to };
  }

  function dsdCalcMatCell(soul, gold, orb, compact) {
    var out = '';
    if (soul) { out += matInline('soul_common', (compact ? '' : '요혼석 ') + gearNum(soul) + '개'); }
    if (gold) { out += (out ? ' ' : '') + matInline('soul_diamond', (compact ? '' : '금강요혼석 ') + gearNum(gold) + '개'); }
    if (orb) { out += (out ? ' ' : '') + matInline('orb_seogwang', (compact ? '' : '초승달 곡옥 ') + gearNum(orb) + '개'); }
    return out || '—';
  }

  function renderDosulCalc() {
    var cur = Math.max(0, Math.min(99, CODEX.dosulCalcCur || 0));
    var goal = Math.max(1, Math.min(100, CODEX.dosulCalcGoal || 10));
    var t = dsdCalcTotals(cur, goal);
    var html = '<div class="menu-card">' +
      '<div class="yd-openpick">' +
      '<div class="yd-openpick__row"><span class="yd-openpick__lab">현재 강화</span>' +
      '<span class="yd-numwrap">' +
        '<button type="button" class="yd-step" data-dsd-calc-step="cur" data-dir="-1" aria-label="현재 강화 하나 줄이기">−</button>' +
        '<input type="number" class="yd-numin" data-dsd-calc-cur inputmode="numeric" min="0" max="99" step="1" value="' + cur + '" aria-label="현재 강화"><span class="yd-numunit">강</span>' +
        '<button type="button" class="yd-step" data-dsd-calc-step="cur" data-dir="1" aria-label="현재 강화 하나 늘리기">+</button>' +
      '</span></div>' +
      '<div class="yd-openpick__row" style="margin-top:8px"><span class="yd-openpick__lab">목표 강화</span>' +
      '<span class="yd-numwrap">' +
        '<button type="button" class="yd-step" data-dsd-calc-step="goal" data-dir="-1" aria-label="목표 강화 하나 줄이기">−</button>' +
        '<input type="number" class="yd-numin" data-dsd-calc-goal inputmode="numeric" min="1" max="100" step="1" value="' + goal + '" aria-label="목표 강화"><span class="yd-numunit">강</span>' +
        '<button type="button" class="yd-step" data-dsd-calc-step="goal" data-dir="1" aria-label="목표 강화 하나 늘리기">+</button>' +
      '</span></div>' +
      '</div></div>';
    if (!t.blocks.length) {
      return html + '<div class="menu-card"><p class="screen__sub">목표 강화를 현재 강화보다 높게 넣어 주세요.</p></div>';
    }
    var rows = t.blocks.map(function (b) {
      var lab = (b.from === b.to) ? (b.from + '강') : (b.from + '~' + b.to + '강');
      if (b.from >= 51) { lab += ' <span class="dsd__sub">†</span>'; }
      return [{ raw: lab },
        { raw: b.book ? matInline('tmp_dosul_manual', gearNum(b.book) + '권') : '—' },
        { raw: dsdCalcMatCell(b.soul, b.gold, b.orb, true) },
        gearNum(b.coin)];
    });
    html += '<div class="menu-card"><h3 class="menu-card__title">구간별 재료 <span class="codex-count">' + t.blocks.length + '구간</span></h3>' +
      gearTable(['구간', '도술 강화 요령서', '재료', '엽전'], rows) +
      '<p class="screen__sub" style="margin:8px 0 0">재료는 요혼석·금강요혼석·초승달 곡옥입니다. 10강 단위 칸은 개방 비용(10~50강 요혼석, 60~100강 금강요혼석 + 엽전)이 함께 든 구간입니다. † 표시한 51강 이상은 12/16 패치 뒤 값이라 확인 중입니다.</p>' +
      '</div>';
    var sumLines = '';
    if (t.sum.soul) { sumLines += '<div class="yd-costline"><span>' + matInline('soul_common', '요혼석 ' + gearNum(t.sum.soul) + '개') + '</span></div>'; }
    if (t.sum.gold) { sumLines += '<div class="yd-costline"><span>' + matInline('soul_diamond', '금강요혼석 ' + gearNum(t.sum.gold) + '개') + '</span></div>'; }
    if (t.sum.orb) { sumLines += '<div class="yd-costline"><span>' + matInline('orb_seogwang', '초승달 곡옥 ' + gearNum(t.sum.orb) + '개') + '</span></div>'; }
    html += '<div class="menu-card"><h3 class="menu-card__title">총합 <span class="codex-count">' + cur + '→' + goal + '강</span></h3>' +
      '<div class="yd-costline"><span>' + matInline('tmp_dosul_manual', '도술 강화 요령서 ' + gearNum(t.sum.book) + '권') + '</span></div>' +
      sumLines +
      '<div class="yd-costline"><span class="yd-costline__coin">엽전 ' + gearNum(t.sum.coin) + '</span>' +
      '<span class="yd-costline__note">강화 ' + (t.to - t.from + 1) + '회분</span></div>' +
      '</div>';
    return html;
  }

  function renderDosulScreen() {
    var data = (typeof window !== 'undefined' && window.YM_DOSUL_DATA) || null;
    var icons = (typeof window !== 'undefined' && window.YM_DOSUL_ICONS) || null;
    var html = '<div class="screen-bar">' + codexBack() +
      '<span class="screen-bar__kicker">도술도감</span></div>' +
      '<header class="screen__head">' +
      '<p class="screen__sub">' + (CODEX.dosulTab === 'enh'
        ? '단계별로 드는 도술 강화 요령서·재료·엽전입니다.'
        : (CODEX.dosulTab === 'calc'
          ? '현재 강화와 목표 강화 사이에 드는 재료와 엽전을 계산합니다.'
          : '계열별 도술의 이름·등급·재사용 대기시간입니다.')) + '</p>' +
      '</header>';
    if (!data || !data.skills) {
      return html + '<p class="screen__sub">도술 자료를 불러오지 못했어요.</p>';
    }
    html += '<div class="codex-tabs">' +
      '<button type="button" class="codex-tab' + (!CODEX.dosulTab || CODEX.dosulTab === 'info' ? ' is-active' : '') + '" data-dosul-tab="info">정보</button>' +
      '<button type="button" class="codex-tab' + (CODEX.dosulTab === 'enh' ? ' is-active' : '') + '" data-dosul-tab="enh">강화</button>' +
      '<button type="button" class="codex-tab' + (CODEX.dosulTab === 'calc' ? ' is-active' : '') + '" data-dosul-tab="calc">계산기</button>' +
      '</div>';
    if (CODEX.dosulTab === 'enh') {
      return html + renderDosulEnhance();
    }
    if (CODEX.dosulTab === 'calc') {
      return html + renderDosulCalc();
    }
    var byStyle = {};
    data.skills.forEach(function (sk) { (byStyle[sk.st] = byStyle[sk.st] || []).push(sk); });
    var styleName = {};
    var styleUlt = {};
    (data.styles || []).forEach(function (st) { styleName[st.key] = st.name; styleUlt[st.key] = st.ult; });
    html += '<div class="codex-chips codex-chips--scroll">';
    html += '<button type="button" class="codex-chip' + (CODEX.dosulStyle === '전체' ? ' is-on' : '') + '" data-dosul-style="전체">전체 <span class="codex-count">' + data.skills.length + '</span></button>';
    Object.keys(byStyle).forEach(function (key) {
      /* v758: 계열 칩에 그 계열 궁극기 아이콘(assets/dosul/<ult>.webp)을 붙입니다 */
      var ico = styleUlt[key] ? '<img class="codex-chip__ico" src="./assets/dosul/' + esc(String(styleUlt[key])) + '.webp" alt="" width="15" height="15" loading="lazy">' : '';
      html += '<button type="button" class="codex-chip' + (CODEX.dosulStyle === key ? ' is-on' : '') + '" data-dosul-style="' + esc(key) + '">' +
        ico + esc(styleName[key] || key) + ' <span class="codex-count">' + byStyle[key].length + '</span></button>';
    });
    html += '</div>';
    Object.keys(byStyle).forEach(function (key) {
      if (CODEX.dosulStyle !== '전체' && CODEX.dosulStyle !== key) { return; }
      var list = byStyle[key].slice().sort(function (a, b) { return (a.cd || 0) - (b.cd || 0); });
      html += '<div class="menu-card">' +
        '<h3 class="menu-card__title">' + esc(styleName[key] || key) + '</h3>' +
        '<div class="codex-skills">';
      list.forEach(function (sk) {
        var icon = icons && icons.has && icons.has(sk.id)
          ? icons.html(sk.id, { size: 40, lazy: true, label: sk.n })
          : '<span class="codex-skill__fallback">' + esc((sk.n || '?').slice(0, 1)) + '</span>';
        var gk = String(sk.g || '');
        var gcls = gk.indexOf('전설') >= 0 ? ' is-legend' : (gk.indexOf('영웅') >= 0 ? ' is-hero' : '');
        html += '<div class="codex-skill' + gcls + '" data-skill-id="' + esc(String(sk.id)) + '" role="button" tabindex="0">' + icon +
          '<span class="codex-skill__name">' + esc(sk.n) + '</span>' +
          '<span class="codex-skill__meta">' + esc(sk.g || '') + ' · ' + (sk.cd || 0) + '초</span>' +
          '</div>';
      });
      html += '</div></div>';
    });
    html += '<p class="codex-credit">' + CODEX_CREDIT + '</p>';
    html += renderDosulDetail();
    return html;
  }

  /* ── 도감 · 몬스터 (v546) — 클라이언트 표에서 뽑은 목록. 아이콘 없는 몹은 이름 첫 글자 타일 ── */
  var MON_STYLES = ['전체', '요수', '요마', '원귀', '요물', '인간'];
  function monStatText(m) {
    if (m.hp === null || m.hp === undefined) { return '능력치 미확인'; }
    var out = '체 ' + gearNum(m.hp);
    if (m.atk !== null && m.atk !== undefined) { out += ' · 공 ' + gearNum(m.atk); }
    if (m.def !== null && m.def !== undefined) { out += ' · 방 ' + gearNum(m.def); }
    return out;
  }

  function renderMonScreen() {
    var list = (typeof window !== 'undefined' && window.CODEX_MON) || [];
    var html = '<div class="screen-bar">' + codexBack() + '<span class="screen-bar__kicker">몬스터도감</span></div>' +
      '<header class="screen__head">' +
      '<p class="screen__sub">이름·속성·능력치(체력 · 공격 순)입니다. 방어력은 원본 표에서 확인되지 않아 뺐습니다.</p>' +
      '</header>';
    if (!list.length) { return html + '<p class="screen__sub">몬스터 자료를 불러오지 못했어요.</p>'; }

    html += '<div class="codex-chips">';
    MON_STYLES.forEach(function (st) {
      var n = st === '전체' ? list.length : list.filter(function (m) { return m.l === st; }).length;
      html += '<button type="button" class="codex-chip' + (CODEX.monStyle === st ? ' is-on' : '') + '" data-mon-style="' + esc(st) + '">' +
        esc(st) + ' <span class="codex-count">' + n + '</span></button>';
    });
    html += '</div>';

    html += '<div class="codex-search"><input type="search" class="codex-search__input" data-mon-search placeholder="몬스터 이름으로 찾기" value="' + esc(CODEX.monQ || '') + '" aria-label="몬스터 이름 검색"></div>';
    /* v781 (준형님 12/21): 검색 결과만 다시 그립니다. 화면 전체를 다시 그리면 입력칸이 새로 만들어져
       한글 조합 중인 글자가 「ㅇㅣㅁㅏㄴ」처럼 자모로 끊겼습니다. */
    html += '<div class="menu-card" id="codex-monlist">' + monListHtml() + '</div>';
    html += '<p class="codex-credit">' + CODEX_CREDIT + '</p>';
    return html;
  }

  /* 몬스터도감 검색 결과 — 칩(속성)과 검색어로 걸러 낸 목록만 만듭니다 */
  function monListHtml() {
    var list = (typeof window !== 'undefined' && window.CODEX_MON) || [];
    var q = String(CODEX.monQ || '').trim();
    var rows = CODEX.monStyle === '전체' ? list : list.filter(function (m) { return m.l === CODEX.monStyle; });
    if (q) { rows = rows.filter(function (m) { return String(m.n || '').indexOf(q) >= 0; }); }
    /* v735: 칩에 이미 개수가 있어 전체 목록 제목은 개수를 빼고, 검색 중일 때만 결과 수를 보여 줍니다 */
    var html = '<h3 class="menu-card__title">' + esc(CODEX.monStyle) + (q ? ' <span class="codex-count">' + rows.length + '종</span>' : '') + '</h3>' +
      '<div class="codex-mons">';
    rows.forEach(function (m) {
      var icon = m.ic
        ? '<img class="codex-mon__ic" src="./assets/mon/' + esc(m.ic) + '.webp" alt="" loading="lazy" width="30" height="30">'
        : '<span class="codex-mon__fallback">' + esc((m.n || '?').slice(0, 1)) + '</span>';
      html += '<div class="codex-mon">' + icon +
        '<span class="codex-mon__name">' + esc(m.n) + '</span>' +
        '<span class="codex-mon__meta">' + esc(monStatText(m)) + '</span>' +
        '</div>';
    });
    html += '</div>';
    return html;
  }

  function bindMonScreen() {
    var body = $('#codex-body');
    if (!body) { return; }
    var back = $('[data-codex-back]', body);
    if (back) { back.addEventListener('click', function () { CODEX.monOpen = false; renderCodex(); }); }
    var search = $('[data-mon-search]', body);
    if (search) {
      var composing = false;
      var applyMonSearch = function () {
        CODEX.monQ = search.value;
        var box = document.getElementById('codex-monlist');
        if (box) { box.innerHTML = monListHtml(); }
      };
      search.addEventListener('compositionstart', function () { composing = true; });
      search.addEventListener('compositionend', function () { composing = false; applyMonSearch(); });
      search.addEventListener('input', function (e) {
        if (composing || (e && e.isComposing)) { return; }
        applyMonSearch();
      });
    }
    $$('[data-mon-style]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.monStyle = btn.getAttribute('data-mon-style');
        renderCodex();
      });
    });
  }

  function bindFieldScreen() {
    var body = $('#codex-body');
    if (!body) { return; }
    var back = $('[data-codex-back]', body);
    if (back) { back.addEventListener('click', function () { CODEX.fieldOpen = false; renderCodex(); }); }
    $$('[data-field-group]', body).forEach(function (el) {
      el.addEventListener('click', function () {
        CODEX.fieldCat = el.getAttribute('data-field-group');
        CODEX.fieldZone = null;
        CODEX.fieldDrop = null;
        CODEX.monName = null;
        renderCodex();
      });
    });
    var fieldFold = $('[data-field-nomon]', body);
    if (fieldFold) {
      fieldFold.addEventListener('click', function () {
        CODEX.fieldNoMon = !CODEX.fieldNoMon;
        renderCodex();
      });
    }
    var fq = $('[data-field-q]', body);
    if (fq) {
      fq.addEventListener('input', function () {
        CODEX.fieldQ = fq.value || '';
        clearTimeout(bindFieldScreen._t);
        bindFieldScreen._t = setTimeout(function () { renderCodex(); var el = $('[data-field-q]', $('#codex-body')); if (el) { el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {} } }, 220);
      });
    }
    var fs = $('[data-field-stage]', body);
    if (fs) { fs.addEventListener('change', function () { CODEX.fieldStage = fs.value; renderCodex(); }); }
    var fno = $('[data-field-no]', body);
    if (fno) {
      fno.addEventListener('input', function () {
        CODEX.fieldNo = fno.value ? String(Number(fno.value)) : '';
        clearTimeout(bindFieldScreen._tn);
        bindFieldScreen._tn = setTimeout(function () { renderCodex(); var el2 = $('[data-field-no]', $('#codex-body')); if (el2) { el2.focus(); try { el2.setSelectionRange(el2.value.length, el2.value.length); } catch (e) {} } }, 260);
      });
    }
    $$('[data-nakwha-drop]', body).forEach(function (el) {
      el.addEventListener('click', function () {
        CODEX.nakwhaDrop = el.getAttribute('data-nakwha-drop');
        CODEX.fieldTitle = el.getAttribute('data-zone-title') || null;
        renderCodex();
      });
    });
    $$('[data-nakwha-close]', body).forEach(function (el) {
      el.addEventListener('click', function (ev) { if (ev.target === el || el.classList.contains('fd-x')) { CODEX.nakwhaDrop = null; renderCodex(); } });
    });
    $$('[data-zone-drop]', body).forEach(function (el) {
      el.addEventListener('click', function () {
        CODEX.fieldDrop = el.getAttribute('data-zone-drop');
        CODEX.fieldTitle = el.getAttribute('data-zone-title') || null;
        CODEX.fieldPower = el.getAttribute('data-zone-power') || null;
        var zid = el.getAttribute('data-zone-mon');
        if (zid) { CODEX.fieldZone = zid; CODEX.monName = null; }
        CODEX.fieldStageNo = el.getAttribute('data-zone-stage') || null;
        renderCodex();
      });
    });
    $$('[data-drop-close]', body).forEach(function (el) {
      el.addEventListener('click', function (ev) { if (ev.target === el || el.classList.contains('fd-x')) { CODEX.fieldDrop = null; renderCodex(); } });
    });
    $$('[data-zone-mon]', body).forEach(function (el) {
      el.addEventListener('click', function () {
        CODEX.fieldZone = el.getAttribute('data-zone-mon');
        /* v589: 이면처럼 단계가 붙은 줄은 상세 창 제목·전투력을 그 줄 값으로 보여 줍니다. */
        CODEX.fieldTitle = el.getAttribute('data-zone-title') || null;
        CODEX.fieldPower = el.getAttribute('data-zone-power') || null;
        renderCodex();
      });
    });
    $$('[data-zone-mon-name]', body).forEach(function (el) {
      el.addEventListener('click', function () {
        var parts = String(el.getAttribute('data-zone-mon-name')).split(':');
        var g = Number(parts[0]), l = Number(parts[1]), i = Number(parts[2]);
        var cur = CODEX.monName;
        CODEX.monName = (cur && cur.z === CODEX.fieldZone && cur.g === g && cur.l === l && cur.i === i) ? null : { z: CODEX.fieldZone, g: g, l: l, i: i };
        renderCodex();
      });
    });
    $$('[data-zone-close]', body).forEach(function (el) {
      el.addEventListener('click', function (ev) {
        if (ev.target === el || el.classList.contains('codex-modal__x')) {
          CODEX.fieldZone = null;
          CODEX.monName = null;
          renderCodex();
        }
      });
    });
  }

  function bindDosulScreen() {
    var body = $('#codex-body');
    if (!body) { return; }
    var back = $('[data-codex-back]', body);
    if (back) { back.addEventListener('click', function () { CODEX.dosulOpen = false; renderCodex(); }); }
    $$('[data-dosul-style]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.dosulStyle = btn.getAttribute('data-dosul-style');
        renderCodex();
      });
    });
    $$('[data-skill-id]', body).forEach(function (card) {
      card.addEventListener('click', function () {
        CODEX.dosulSkill = card.getAttribute('data-skill-id');
        CODEX.dosulChainOpen = false;
        renderCodex();
      });
    });
    $$('[data-dosul-close]', body).forEach(function (el) {
      el.addEventListener('click', function (ev) {
        if (ev.target === el || el.classList.contains('codex-modal__x') || el.classList.contains('dsd__x')) {
          CODEX.dosulSkill = null;
          renderCodex();
        }
      });
    });
    $$('[data-dosul-tab]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.dosulTab = btn.getAttribute('data-dosul-tab');
        renderCodex();
      });
    });
    $$('[data-dosul-range]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.dosulRange = btn.getAttribute('data-dosul-range');
        renderCodex();
      });
    });
    $$('[data-dsd-calc-step]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var which = btn.getAttribute('data-dsd-calc-step');
        var d = parseInt(btn.getAttribute('data-dir'), 10) || 0;
        if (which === 'cur') { CODEX.dosulCalcCur = Math.max(0, Math.min(99, (CODEX.dosulCalcCur || 0) + d)); }
        else { CODEX.dosulCalcGoal = Math.max(1, Math.min(100, (CODEX.dosulCalcGoal || 10) + d)); }
        renderCodex();
      });
    });
    $$('[data-dsd-calc-cur]', body).forEach(function (inp) {
      inp.addEventListener('change', function () {
        var v = parseInt(inp.value, 10);
        CODEX.dosulCalcCur = isNaN(v) ? 0 : Math.max(0, Math.min(99, v));
        renderCodex();
      });
    });
    $$('[data-dsd-calc-goal]', body).forEach(function (inp) {
      inp.addEventListener('change', function () {
        var v = parseInt(inp.value, 10);
        CODEX.dosulCalcGoal = isNaN(v) ? 10 : Math.max(1, Math.min(100, v));
        renderCodex();
      });
    });
    $$('[data-dsd-chain]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.dosulChainOpen = btn.getAttribute('data-dsd-chain') === '1';
        renderCodex();
      });
    });
    $$('[data-dsd-tab]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.dosulDetailTab = btn.getAttribute('data-dsd-tab');
        renderCodex();
      });
    });
    $$('[data-dsd-lv]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var d = parseInt(btn.getAttribute('data-dsd-lv'), 10) || 0;
        CODEX.dosulLv = Math.max(0, Math.min(100, (CODEX.dosulLv || 0) + d));
        dsdRefresh(btn.closest('.dsd__card'));
      });
    });
    $$('[data-dsd-tr]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var d = parseInt(btn.getAttribute('data-dsd-tr'), 10) || 0;
        CODEX.dosulTrans = Math.max(0, Math.min(10, (CODEX.dosulTrans || 0) + d));
        renderCodex();
      });
    });
    /* v809 — 도술 상세창이 열려 있으면 2D 허수아비 미리보기를 붙이고 바로 재생합니다 */
    var pvRoot = $('[data-dsd2d]', body);
    if (pvRoot && typeof window !== 'undefined' && window.YM_DOSUL2D && window.YM_DOSUL2D.mount) {
      window.YM_DOSUL2D.mount(pvRoot, {
        id: Number(pvRoot.getAttribute('data-dsd2d-skill') || 0),
        six: pvRoot.getAttribute('data-dsd2d-six') === '1'
      });
    }
  }

  function gearGradeKo(key) {
    var out = key;
    (GEAR ? GEAR.grades : []).forEach(function (g) { if (g.key === key) { out = g.ko; } });
    return out;
  }

  /* ── 도감 · 가호 (v599) ──
     수치: 클라이언트 표(fbdatablessings / fbdataattributeblessing 계열)
     이름: 공개 가호 도감 표기 (봉황·나비·도깨비·연꽃·토끼 × 칸) — 클라 문자열 표 미확보분 */
  var BLESS = (typeof window !== 'undefined' && window.YM_BLESSING) || null;

  function blPct(name) {
    return !!(BLESS && BLESS.pct && BLESS.pct.indexOf(name) >= 0);
  }
  function blVal(name, v) {
    var n = Number(v) || 0;
    if (blPct(name)) { return (n / 100).toFixed(2) + '%'; }
    return gearNum(Math.round(n));
  }
  function blItem(id) {
    if (!BLESS || !BLESS.items) { return null; }
    var out = null;
    BLESS.items.forEach(function (it) { if (it.id === id) { out = it; } });
    return out;
  }
  function blCurve(it) {
    if (!BLESS || !BLESS.curves || !it) { return null; }
    return BLESS.curves[it.curve] || null;
  }
  function blRows(obj) {
    var rows = [];
    Object.keys(obj || {}).forEach(function (k) { rows.push([k, blVal(k, obj[k])]); });
    rows.sort(function (a, b) { return (parseFloat(String(b[1]).replace(/[^\d.]/g, '')) || 0) - (parseFloat(String(a[1]).replace(/[^\d.]/g, '')) || 0); });
    return rows;
  }
  function blTop(it) {
    var cv = blCurve(it);
    if (!cv || !cv.base) { return ''; }
    var keys = Object.keys(cv.base);
    if (!keys.length) { return ''; }
    keys.sort(function (a, b) { return cv.base[b] - cv.base[a]; });
    return keys[0] + ' ' + blVal(keys[0], cv.base[keys[0]]);
  }

  /* v631 (오즈 대조 확인 12/17): 실제로 돌파할 수 있는 최대 단계는 등급마다 다릅니다.
     능력치 표에는 전 등급 0~10 행이 있지만 확률표 행이 있는 단계까지만 도달할 수 있어,
     일반 1 · 희귀 3 · 영웅 5 · 전설 10 까지만 씁니다. */
  var BLESS_TR_MAX = { '일반': 1, '희귀': 3, '영웅': 5, '전설': 10 };
  function blessTrMax(it, cv) {
    var g = it && it.grade;
    if (BLESS_TR_MAX[g] != null) { return BLESS_TR_MAX[g]; }
    var ks = cv ? Object.keys(cv.tr || {}).map(Number) : [];
    return ks.length ? Math.max.apply(null, ks) : 0;
  }

  function renderBlessingScreen() {
    var html = '<div class="screen-bar">' + codexBack() + '<span class="screen-bar__kicker">가호도감</span></div>' +
      '<header class="screen__head">' +
      '<p class="screen__sub">가호 장식 100종입니다. 무늬 5종 · 등급 4종 · 칸 5개이고, 기본 능력치는 칸과 상관없이 무늬와 등급으로 정해집니다.</p>' +
      '</header>';
    if (!BLESS || !BLESS.items) {
      return html + '<p class="screen__sub">가호 자료를 불러오지 못했어요.</p>';
    }
    var GR = ['전체', '전설', '영웅', '희귀', '일반'];
    var SL = ['전체', '1', '2', '3', '4', '5'];
    var MO = ['전체', '봉황', '도깨비', '나비', '연꽃', '토끼'];
    /* v758: 가호 종류 칩에도 카드에 쓰는 무늬 아이콘(전설 1번 칸)을 붙입니다 */
    var BLESS_MOON_ICO = { '봉황': './assets/blessing/1AL.webp', '도깨비': './assets/blessing/1CL.webp', '나비': './assets/blessing/1BL.webp', '연꽃': './assets/blessing/1DL.webp', '토끼': './assets/blessing/1EL.webp' };
    function chipRow(label, list, cur, kind) {
      var out = '<div class="bless-filter"><span class="bless-filter__k">' + label + '</span><div class="codex-chips">';
      list.forEach(function (v) {
        var ico = (kind === 'moon' && BLESS_MOON_ICO[v]) ? '<img class="codex-chip__ico" src="' + BLESS_MOON_ICO[v] + '" alt="" width="16" height="16" loading="lazy">' : '';
        out += '<button type="button" class="codex-chip' + (cur === v ? ' is-on' : '') + '" data-bless-filter="' + kind + '" data-bless-value="' + esc(v) + '">' + ico + esc(v) + '</button>';
      });
      return out + '</div></div>';
    }
    html += chipRow('등급', GR, CODEX.blessGrade, 'grade');
    html += chipRow('칸', SL, CODEX.blessSlot, 'slot');
    html += chipRow('종류', MO, CODEX.blessMoon, 'moon');
    var items = BLESS.items.filter(function (it) {
      if (CODEX.blessGrade !== '전체' && it.grade !== CODEX.blessGrade) { return false; }
      if (CODEX.blessSlot !== '전체' && String(it.slot) !== String(CODEX.blessSlot)) { return false; }
      if (CODEX.blessMoon !== '전체' && it.moon !== CODEX.blessMoon) { return false; }
      return true;
    });
    html += '<p class="codex-count bless-count">' + items.length + '종 표시</p>';
    if (!items.length) {
      html += '<p class="screen__sub">조건에 맞는 가호가 없습니다.</p>';
    }
    var bySlot = {};
    items.forEach(function (it) { (bySlot[it.slot] = bySlot[it.slot] || []).push(it); });
    Object.keys(bySlot).sort(function (a, b) { return Number(a) - Number(b); }).forEach(function (slot) {
      var list = bySlot[slot].slice().sort(function (a, b) {
        var g = ['일반', '희귀', '영웅', '전설'];
        return g.indexOf(a.grade) - g.indexOf(b.grade) || a.moon.localeCompare(b.moon);
      });
      html += '<div class="menu-card">' +
        '<h3 class="menu-card__title">' + esc(slot) + '번 칸 <span class="codex-count">' + list.length + '종</span></h3>' +
        '<div class="codex-skills">';
      list.forEach(function (it) {
        html += '<div class="codex-skill" data-bless="' + esc(it.id) + '" role="button" tabindex="0">' +
          '<span class="codex-skill__ic"><img src="./assets/blessing/' + esc(it.id) + '.webp" alt="" width="40" height="40"></span>' +
          '<span class="codex-skill__name">' + esc(it.name) + '</span>' +
          '<span class="codex-skill__meta">' + esc(it.grade) + ' · ' + esc(blTop(it)) + '</span>' +
          '</div>';
      });
      html += '</div></div>';
    });
    html += '<p class="codex-credit">' + CODEX_CREDIT + '</p>';
    html += renderBlessingDetail();
    return html;
  }

  function renderBlessingDetail() {
    var it = blItem(CODEX.blessingId);
    if (!it) { return ''; }
    var cv = blCurve(it);
    if (!cv) { return ''; }
    var maxEnh = cv.maxEnh || 50;
    var lv = Math.max(0, Math.min(maxEnh, CODEX.blessingLv || 0));
    var enh = cv.enh || {};
    var enhObj = lv > 0 ? (enh[String(lv)] || {}) : {};
    var lbKeys = Object.keys(cv.lb || {}).sort(function (a, b) { return Number(a) - Number(b); });
    var trKeys = Object.keys(cv.tr || {}).sort(function (a, b) { return Number(a) - Number(b); });
    var html = '<div class="dsd" data-bless-close>' +
      '<div class="dsd__card" role="dialog" aria-modal="true" aria-label="' + esc(it.name) + ' 상세">' +
      '<div class="dsd__top"><div class="dsd__tabs">' +
      [['info', '정보'], ['enh', '강화 비용'], ['trans', '돌파 비용']].map(function (tb) {
        return '<button type="button" class="dsd__tab' + (CODEX.blessTab === tb[0] ? ' is-on' : '') + '" data-bless-tab="' + tb[0] + '">' + tb[1] + '</button>';
      }).join('') +
      '</div>' +
      '<button type="button" class="dsd__x" data-bless-close aria-label="닫기">×</button></div>' +
      '<div class="dsd__head"><div class="dsd__ico"><img src="./assets/blessing/' + esc(it.id) + '.webp" alt="" width="62" height="62"></div>' +
      '<div class="dsd__id"><h3 class="dsd__name">' + esc(it.name) + '</h3>' +
      '<div class="dsd__badges">' +
      '<span class="dsd-badge dsd-badge--grade' + (it.grade === '전설' ? ' is-top' : '') + '">' + esc(it.grade) + '</span>' +
      '<span class="dsd-badge dsd-badge--moon">' + esc(it.moon) + '</span>' +
      '<span class="dsd-badge dsd-badge--pve"><i></i>' + esc(it.slot) + '번 칸</span>' +
      '</div></div></div>';
    if (CODEX.blessTab === 'enh' || CODEX.blessTab === 'trans') {
      var cost = BLESS.cost || {};
      var isTop = it.grade === '전설';
      /* 범위 칩은 그 등급에 값이 있는 단계까지만 — 강화 일반·희귀·영웅 50, 전설 100 / 돌파 일반·희귀·영웅 5, 전설 10 */
      var maxStep = CODEX.blessTab === 'enh' ? (isTop ? 100 : 50) : (BLESS_TR_MAX[it.grade] != null ? BLESS_TR_MAX[it.grade] : (isTop ? 10 : 5));
      var rangeList = [['전체', 0, 999]];
      if (maxStep > 10) { rangeList.push(['1~10', 1, 10]); }
      if (maxStep > 50) { rangeList.push(['11~50', 11, 50], ['51~100', 51, 100]); }
      else if (maxStep > 10) { rangeList.push(['11~' + maxStep, 11, maxStep]); }
      var curR = rangeList[0];
      rangeList.forEach(function (r) { if (r[0] === CODEX.blessRange) { curR = r; } });
      var chips = '';
      if (rangeList.length > 1) {
        chips = '<div class="codex-chips">';
        rangeList.forEach(function (r) {
          chips += '<button type="button" class="codex-chip' + (CODEX.blessRange === r[0] ? ' is-on' : '') + '" data-bless-range="' + r[0] + '">' + r[0] + '</button>';
        });
        chips += '</div>';
      }
      if (CODEX.blessTab === 'enh') {
        var eRows = ((cost.enh || {})[it.grade] || []).filter(function (r) { return r[0] >= curR[1] && r[0] <= curR[2]; });
        var eBody = eRows.map(function (r) {
          /* v735 (버그 수정): 전설 행은 [단계, 경험치, 엽전, 재료 id, 재료 수량] 순서입니다 —
             예전에는 r[3](재료 id '110000034')을 수량 칸에 그대로 찍어 「110,000,034개」로 보였습니다. 수량은 r[4]입니다. */
          if (isTop) { return ['+' + r[0], r[1] == null ? '미확인' : gearNum(r[1]), r[4] ? gearNum(r[4]) + '개' : '', gearNum(r[2])]; }
          return ['+' + r[0], r[1] == null ? '미확인' : gearNum(r[1]), gearNum(r[2])];
        });
        html += '<p class="codex-modal__note" style="margin-top:0">' + esc(it.grade) + ' 기준 · 가호 강화는 도술과 달리 도술 강화 요령서를 쓰지 않고, 경험치(가호 정수)와 엽전이 듭니다. 엽전은 ' + esc(it.grade) + ' 등급에서 단계와 상관없이 같은 값입니다. ' +
          (isTop ? '전설은 51단계부터 초승달 곡옥이 함께 듭니다.' : '초승달 곡옥은 들지 않습니다.') + '</p>' +
          chips + (isTop ? gearTable(['강화', '경험치', '초승달 곡옥', '엽전'], eBody) : gearTable(['강화', '경험치', '엽전'], eBody));
      } else {
        var lRows = ((cost.lb || {})[it.grade] || []).filter(function (r) { return r[0] >= curR[1] && r[0] <= curR[2]; });
        var lBody = lRows.map(function (r) {
          var isA = r[2] === '110000000';
          if (isTop) {
            return ['+' + r[0], isA && r[3] ? gearNum(r[3]) + '개' : '', !isA && r[3] ? gearNum(r[3]) + '개' : '', gearNum(r[1])];
          }
          return ['+' + r[0], r[3] ? gearNum(r[3]) + '개' : '', gearNum(r[1])];
        });
        html += '<p class="codex-modal__note" style="margin-top:0">' + esc(it.grade) + ' 기준 · 개방과 돌파가 같은 재료표를 씁니다. ' +
          (isTop ? '엽전과 요혼석이 들고, 6단계부터 금강 요혼석으로 바뀝니다.' : '엽전과 요혼석이 듭니다.') +
          ' 표에 있는 단계까지만 값이 있습니다.</p>' +
          chips + (isTop ? gearTable(['단계', '요혼석', '금강 요혼석', '엽전'], lBody) : gearTable(['단계', '요혼석', '엽전'], lBody));
      }
      html += '</div></div>';
      return html;
    }
    /* v615 (준형님 지시 12/17, 오즈 경유): 강화 단계를 올리면 기본 능력치에 강화분이 더해진 값으로 보이게 합니다.
       더한 값 뒤에 (+강화분)을 붙여 어디서 온 값인지 남깁니다. */
    var baseObj = cv.base || {};
    var merged = {};
    Object.keys(baseObj).forEach(function (k) { merged[k] = baseObj[k]; });
    if (lv > 0) {
      Object.keys(enhObj).forEach(function (k) {
        merged[k] = (Number(merged[k]) || 0) + (Number(enhObj[k]) || 0);
      });
    }
    /* v617 (준형님 지시 12/17): 개방은 따로 표로 보여 주지 않고, 10단위에 닿으면 자동으로 열리며
       그 상승분이 기본 능력치에 함께 더해집니다. 강화분과 개방분을 합쳐 (+N)으로 표시합니다. */
    var lbOn = lbKeys.filter(function (k) { return lv >= Number(k) * 10; });
    lbOn.forEach(function (k) {
      var o = cv.lb[String(k)] || {};
      Object.keys(o).forEach(function (ak) { merged[ak] = (Number(merged[ak]) || 0) + (Number(o[ak]) || 0); });
    });
    /* v618 (준형님 지시 12/17): 돌파도 단계를 올려 볼 수 있게 하고, 그 단계까지의 상승분을 기본 능력치에 더합니다.
       돌파 값은 원본이 단계별 누적값이라 그 단계 값 하나만 더합니다. 등급마다 값이 다릅니다. */
    var trMax = blessTrMax(it, cv);
    var trLv = Math.max(0, Math.min(trMax, CODEX.blessingTr || 0));
    var trObj = trLv > 0 ? (cv.tr[String(trLv)] || {}) : {};
    var enhSum = {};
    Object.keys(merged).forEach(function (k) { enhSum[k] = Number(merged[k]) || 0; });
    Object.keys(trObj).forEach(function (k) { merged[k] = (Number(merged[k]) || 0) + (Number(trObj[k]) || 0); });
    var baseRows = blRows(merged).map(function (r) {
      var add = (Number(enhSum[r[0]]) || 0) - (Number(baseObj[r[0]]) || 0);
      var tadd = Number(trObj[r[0]]) || 0;
      if (!add && !tadd) { return r; }
      var cell = esc(r[1]);
      if (add) { cell += ' <span class="dsd-add">(+' + esc(blVal(r[0], add)) + ')</span>'; }
      if (tadd) { cell += ' <span class="dsd-add-tr">(+' + esc(blVal(r[0], tadd)) + ')</span>'; }
      return [r[0], { raw: cell }];
    });
    var addNote = [];
    if (lv > 0) { addNote.push('강화 +' + lv); }
    if (lbOn.length) { addNote.push('개방 ' + lbOn.length + '단계'); }
    if (trLv > 0) { addNote.push('돌파 +' + trLv); }
    html += '<div class="dsd__sec">기본 능력치' + (addNote.length ? ' <span class="dsd__sub">' + addNote.join(' · ') + ' 반영</span>' : '') + '</div>' +
      gearTable(['능력치', '값'], baseRows);
    html += '<div class="dsd-lv">' +
      '<button type="button" class="dsd-lv__b" data-bless-lv="-10" aria-label="10 내리기">◀◀</button>' +
      '<button type="button" class="dsd-lv__b" data-bless-lv="-1" aria-label="1 내리기">−</button>' +
      '<span class="dsd-lv__n">' + (lv > 0 ? '+' + lv : '강화 0') + '</span>' +
      '<button type="button" class="dsd-lv__b" data-bless-lv="1" aria-label="1 올리기">+</button>' +
      '<button type="button" class="dsd-lv__b" data-bless-lv="10" aria-label="10 올리기">▶</button>' +
      '</div>';
    if (trMax > 0) {
      html += '<div class="dsd-lv dsd-lv--tr">' +
        '<span class="dsd-lv__k">돌파</span>' +
        '<button type="button" class="dsd-lv__b" data-bless-tr="-1" aria-label="돌파 1 내리기">−</button>' +
        '<span class="dsd-lv__n">' + (trLv > 0 ? '+' + trLv : '돌파 0') + '</span>' +
        '<button type="button" class="dsd-lv__b" data-bless-tr="1" aria-label="돌파 1 올리기">+</button>' +
        '</div>';
    }
    if (!lv) {
      html += '<p class="codex-modal__note">강화 단계를 올리면 그 단계까지 붙는 능력치가 기본 능력치에 더해져 나옵니다(1~' + maxEnh + '단계).</p>';
    }
    if (trKeys.length) {
      /* v633: 도달할 수 없는 단계 행은 표에서도 뺍니다(등급별 실제 최대까지만). */
      trKeys = trKeys.filter(function (k) { return Number(k) <= trMax; });
      /* v617: 능력치가 길어 오른쪽이 잘리던 문제 — 한 줄에 하나씩 줄바꿈해 전부 보이게 합니다. */
      var trRowsOut = [];
      trKeys.forEach(function (k) {
        trRowsOut.push(['+' + k, { raw: blRows(cv.tr[k]).map(function (r) { return esc(r[0] + ' ' + r[1]); }).join('<br>') }]);
      });
      /* v632 (준형님 지적 12/17): 등급이 전설인데도 설명이 일반 등급 문구로 고정돼 있었습니다.
         이제 그 가호 등급 곡선에서 실제로 값이 바뀌는 항목을 세어 문구를 만듭니다. */
      var trFirst = cv.tr[String(trKeys[0])] || {};
      var trKeysAll = Object.keys(trFirst);
      var trFixed = trKeysAll.filter(function (kk) {
        return !trKeys.some(function (st) { return Number(cv.tr[String(st)][kk]) !== Number(trFirst[kk]); });
      });
      var trMoves = trKeysAll.filter(function (kk) { return trFixed.indexOf(kk) < 0; });
      var trNote;
      if (!trMoves.length) {
        trNote = '이 등급(' + esc(it.grade) + ')은 1~' + trKeys.length + '단계 값이 모두 같습니다.';
      } else if (trMoves.length === 1) {
        trNote = '이 등급(' + esc(it.grade) + ')은 1~' + trKeys.length + '단계에서 ' + esc(trFixed.join('·')) +
          ' 값이 같고 ' + esc(trMoves[0]) + '만 늘어납니다.';
      } else {
        trNote = '이 등급(' + esc(it.grade) + ')은 1~' + trKeys.length + '단계까지 ' + esc(trMoves.join('·')) +
          ' 값이 단계마다 오릅니다.' + (trFixed.length ? ' (' + esc(trFixed.join('·')) + ' 값은 그대로)' : '');
      }
      html += '<div class="dsd__sec">돌파 옵션 ' + trKeys.length + '단계</div>' +
        '<p class="codex-modal__note">' + trNote + ' 표의 값은 ' + esc(it.grade) + ' 등급 기준입니다.</p>' +
        gearTable(['단계', '능력치'], trRowsOut);
    }
    html += '</div></div>';
    return html;
  }

  function bindBlessingScreen() {
    var body = $('#codex-body');
    if (!body) { return; }
    var back = $('[data-codex-back]', body);
    if (back) { back.addEventListener('click', function () { CODEX.blessingOpen = false; renderCodex(); }); }
    $$('[data-bless]', body).forEach(function (card) {
      card.addEventListener('click', function () {
        CODEX.blessingId = card.getAttribute('data-bless');
        CODEX.blessingLv = 0;
        CODEX.blessingTr = 0;
        renderCodex();
      });
    });
    $$('[data-bless-lv]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var d = parseInt(btn.getAttribute('data-bless-lv'), 10) || 0;
        var it2 = blItem(CODEX.blessingId); var cv2 = blCurve(it2);
        var mx = (cv2 && cv2.maxEnh) || 50;
        CODEX.blessingLv = Math.max(0, Math.min(mx, (CODEX.blessingLv || 0) + d));
        renderCodex();
      });
    });
    $$('[data-bless-tr]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var d = parseInt(btn.getAttribute('data-bless-tr'), 10) || 0;
        var it3 = blItem(CODEX.blessingId); var cv3 = blCurve(it3);
        var mx = blessTrMax(it3, cv3);
        CODEX.blessingTr = Math.max(0, Math.min(mx, (CODEX.blessingTr || 0) + d));
        renderCodex();
      });
    });
    $$('[data-bless-filter]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-bless-filter');
        var val = btn.getAttribute('data-bless-value');
        if (kind === 'grade') { CODEX.blessGrade = val; }
        else if (kind === 'slot') { CODEX.blessSlot = val; }
        else if (kind === 'moon') { CODEX.blessMoon = val; }
        renderCodex();
      });
    });
    $$('[data-bless-tab]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.blessTab = btn.getAttribute('data-bless-tab');
        renderCodex();
      });
    });
    $$('[data-bless-range]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.blessRange = btn.getAttribute('data-bless-range');
        renderCodex();
      });
    });
    $$('[data-bless-close]', body).forEach(function (el) {
      el.addEventListener('click', function (ev) {
        if (ev.target === el || el.classList.contains('dsd__x')) {
          CODEX.blessingId = null;
          renderCodex();
        }
      });
    });
  }

  /* v644 — 장비 부위 아이콘 (준형 님 지시: 장비마다 아이콘). 원본 아이콘 그림을 받으면
     part 키 → ./assets/gear/<파일>.webp 로 채웁니다. 비어 있으면 화면에는 글자만 나옵니다. */
  var GEAR_PART_ICON = {
    Sword: './assets/gear/Sword_Legendary.webp',
    Blade: './assets/gear/Blade_Legendary.webp',
    Staff: './assets/gear/Staff_Legendary.webp',
    Fan: './assets/gear/Fan_Legendary.webp',
    Bow: './assets/gear/Bow_Legendary.webp',
    Body: './assets/gear/Body_Legendary.webp',
    Helmet: './assets/gear/Helmet_Legendary.webp',
    Gloves: './assets/gear/Gloves_Legendary.webp',
    Shoes: './assets/gear/Shoes_Legendary.webp',
    Gaiter: './assets/gear/Gaiter_Legendary.webp',
    Belt: './assets/gear/Belt_Legendary.webp',
    Bracelet: './assets/gear/Bracelet_Legendary.webp',
    Earring: './assets/gear/Earring_Legendary.webp',
    Necklace: './assets/gear/Necklace_Legendary.webp',
    Ring: './assets/gear/Ring_Legendary.webp'
  };

  function renderGearScreen() {
    if (!GEAR) {
      return '<div class="screen-bar">' + codexBack() + '<span class="screen-bar__kicker">장비도감</span></div>' +
        '<header class="screen__head"><p class="screen__sub">자료를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p></header>' +
        '<button type="button" class="btn btn--ghost" data-gear-back>← 도감으로</button>';
    }
    var part = gearPartInfo(CODEX.part) || GEAR.parts[0];
    /* v742 (준형 님 지시): 화살표 옆 한 줄 제목 「장비도감」 — 아래 중복 큰 제목 「장비」 제거 */
    var html = '<div class="screen-bar">' + codexBack() +
      '<span class="screen-bar__kicker">장비도감</span></div>';

    html += '<div class="filters" role="group" aria-label="장비 등급">';
    /* v644 — 준형 님 지시: 등급은 전설이 먼저 보이게 (가호·도술과 같은 순서) */
    GEAR.grades.slice().reverse().forEach(function (g) {
      html += '<button type="button" class="chip' + (CODEX.grade === g.key ? ' is-active' : '') + '" data-gear-grade="' + esc(g.key) + '">' + esc(g.ko) + '</button>';
    });
    html += '</div>';

    var groups = [['무기', 'Weapon'], ['방어구', 'Armor'], ['장신구', 'Accessory']];
    /* v758: 대분류 칩에도 부위 칩과 같은 게임 장비 아이콘을 붙입니다 */
    var KIND_ICO = { Weapon: './assets/gear/Sword_Legendary.webp', Armor: './assets/gear/Body_Legendary.webp', Accessory: './assets/gear/Necklace_Legendary.webp' };
    html += '<div class="codex-kinds" role="group" aria-label="장비 대분류">';
    groups.forEach(function (grp) {
      html += '<button type="button" class="codex-kind' + (CODEX.kind === grp[1] ? ' is-active' : '') + '" data-gear-kind="' + grp[1] + '">' +
        (KIND_ICO[grp[1]] ? '<img class="codex-kind__ico" src="' + KIND_ICO[grp[1]] + '" alt="" width="19" height="19" loading="lazy">' : '') +
        grp[0] + '</button>';
    });
    html += '</div>';

    html += '<div class="codex-parts" role="group" aria-label="장비 부위">';
    GEAR.parts.forEach(function (pt) {
      if (pt.kind !== CODEX.kind) { return; }
      /* v644 — 부위 아이콘 자리. 아이콘 그림이 준비된 부위만 넣고, 없으면 글자만 보입니다. */
      var gico = GEAR_PART_ICON[pt.key];
      html += '<button type="button" class="codex-part' + (CODEX.part === pt.key ? ' is-active' : '') + '" data-gear-part="' + esc(pt.key) + '">' +
        (gico ? '<img class="codex-part__ico" src="' + gico + '" alt="" loading="lazy">' : '') +
        esc(pt.ko) + '</button>';
    });
    html += '</div>';

    var tabs = [['info', '정보'], ['calc', '강화 계산기'], ['enhance', '강화'], ['transcend', '돌파'], ['awaken', '각성']];
    html += '<div class="codex-tabs" role="tablist">';
    tabs.forEach(function (t) {
      html += '<button type="button" class="codex-tab' + (CODEX.gearTab === t[0] ? ' is-active' : '') + '" data-gear-tab="' + t[0] + '">' + t[1] + '</button>';
    });
    html += '</div>';

    if (CODEX.gearTab === 'info') { html += renderGearInfo(); }
    else if (CODEX.gearTab === 'calc') { html += renderGearCalc(); }
    else if (CODEX.gearTab === 'enhance') { html += renderGearEnhance(); }
    else if (CODEX.gearTab === 'transcend') { html += renderGearTranscend(); }
    else { html += renderGearAwaken(); }
    html += '<p class="codex-credit">' + CODEX_CREDIT + '</p>';
    return html;
  }

  /* v646 — 장비 정보 (준형 님 지시)
     · 부위·등급 안에서 장비(계열·세트)를 아이콘+이름으로 가로로 늘어놓고, 고른 장비의 능력치를 아래에 표시
     · 강화 게이지를 드래그하면 값이 바로 바뀜 (다시 그리지 않고 숫자만 갱신)
     · 무기는 강화로 공격력만 오르고, 방어구·장신구는 기본 능력치가 모두 오름 (이동 속도는 고정)
     · 퍼센트 능력치는 원본 1000 = 10% 로 표시 */
  var GEAR_ITEM_ICON_DIR = './assets/gear/items/';
  var GEAR_PCT_STATS = { MoveSpeedRateUp: 1, PetRidingSpeedRateUp: 1 };
  function gearAttrData() { return (typeof window !== 'undefined' && window.YM_GEAR_ATTR) ? window.YM_GEAR_ATTR : null; }
  function gearGradeRow(partKey, gradeKey) {
    var d = gearAttrData();
    if (!d) { return null; }
    var pt = null;
    d.parts.forEach(function (x) { if (x.part === partKey) { pt = x; } });
    if (!pt) { return null; }
    var gr = null;
    pt.grades.forEach(function (g) { if (g.grade === gradeKey) { gr = g; } });
    return gr;
  }
  function gearIsPct(k) { return !!GEAR_PCT_STATS[k] || /DamageUp$/.test(k); }
  function gearPct(v) {
    var n = (Number(v) || 0) / 100;
    var t = n.toFixed(2);
    if (/\.00$/.test(t)) { t = t.slice(0, -3); }
    else if (/0$/.test(t)) { t = t.slice(0, -1); }
    return t + '%';
  }
  function gearVal(k, v) { return gearIsPct(k) ? gearPct(v) : fmtNum(Math.round(Number(v) || 0)); }
  function gearVariant(key) {
    var d = gearAttrData();
    var hit = null;
    if (!d || !key) { return null; }
    (d.legendaryVariants || []).forEach(function (v) { if (v.key === key) { hit = v; } });
    return hit;
  }
  function gearInfoItems(part, grade) {
    var d = gearAttrData();
    return ((d && d.catalog) || {})[part] ? d.catalog[part].filter(function (it) { return it.grade === grade; }) : [];
  }
  function gearInfoSel(part, grade) {
    var items = gearInfoItems(part, grade);
    if (!items.length) { return null; }
    var idx = Math.max(0, Math.min(Number(CODEX.gearItem) || 0, items.length - 1));
    return items[idx];
  }
  function gearInfoBase(partKey, gradeKey, item) {
    var gr = gearGradeRow(partKey, gradeKey);
    if (item && item.variant) {
      var vv = gearVariant(item.variant);
      if (vv && vv.base) { return vv.base; }
    }
    return (gr && gr.base) || {};
  }
  function gearInfoTag(it) {
    if (!it) { return '기본'; }
    if (it.series) { return it.series + ' 계열'; }
    if (it.set) { return (it.setLabel || '') + ' 세트'; }
    return '기본';
  }
  /* v722 (준형님 12/18 확정): 개방은 강화에 붙어 있습니다.
     강화 10·20·…·100에서 그 단계 개방이 함께 열리고, 개방 = floor(강화/10)입니다.
     지금 값은 전설 무기 공격력만 확인됐습니다. */
  function gearOpenStats(part, grade, enh) {
    var out = {};
    if (grade !== 'Legendary' || !part || part.kind !== 'Weapon') { return out; }
    var step = Math.floor((Number(enh) || 0) / 10);
    if (step < 1 || step > 10) { return out; }
    var v = GEAR_OPEN_CUM_ATK[step];
    if (v) { out.Attack = v; }
    return out;
  }
  function gearOpenMax(part, grade) {
    if (grade !== 'Legendary' || !part || part.kind !== 'Weapon') { return 0; }
    return 10;
  }

  function gearInfoSync(root) {
    var d = gearAttrData();
    if (!d || !root) { return; }
    var part = gearPartInfo(CODEX.part) || { key: 'Sword', ko: '검', kind: 'Weapon' };
    var gr = gearGradeRow(part.key, CODEX.grade);
    if (!gr) { return; }
    var enh = Math.max(0, Math.min(Number(CODEX.gearEnh) || 0, gr.max || 0));
    var add = (enh > 0 && gr.enh[enh - 1]) ? gr.enh[enh - 1] : {};
    var base = gearInfoBase(part.key, CODEX.grade, gearInfoSel(part.key, CODEX.grade));
    var trMap = gearTranscendStats(part.key, CODEX.grade, CODEX.gearTr || 0);
    var opMap = gearOpenStats(part, CODEX.grade, enh);
    $$('[data-gear-cell]', root).forEach(function (td) {
      var k = td.getAttribute('data-k');
      var f = td.getAttribute('data-f');
      var b = Number(base[k]) || 0;
      var a2 = Number((add || {})[k]) || 0;
      var t2 = Number(trMap[k]) || 0;
      var o2 = Number(opMap[k]) || 0;
      if (f === 'base') { td.textContent = gearVal(k, b); }
      else if (f === 'add') { td.textContent = a2 > 0 ? '+' + gearVal(k, a2) : '-'; }
      else if (f === 'tr') { td.textContent = t2 > 0 ? '+' + gearVal(k, t2) : '-'; }
      else if (f === 'open') { td.textContent = o2 > 0 ? '+' + gearVal(k, o2) : '-'; }
      else { td.textContent = gearVal(k, b + a2 + t2 + o2); }
    });
    $$('[data-gear-openhead]', root).forEach(function (el) {
      el.textContent = '개방 ' + Math.min(10, Math.floor(enh / 10));
    });
    $$('[data-gear-enhlab]', root).forEach(function (el) { el.textContent = '+' + enh; });
    $$('[data-gear-enhhead]', root).forEach(function (el) { el.textContent = '강화 +' + enh; });
    /* v735: 0강(강화·돌파·개방 모두 0)일 때는 기본과 같은 값이 두 번 생기므로 강화·돌파·개방·합계 열을 숨깁니다 */
    var tbl = $('.gear-info__tbl', root);
    if (tbl) {
      var plain = !(enh > 0 || Object.keys(trMap).length || Object.keys(opMap).length);
      tbl.classList.toggle('is-plain', plain);
    }
  }
  function renderGearInfo() {
    var d = gearAttrData();
    if (!d) {
      return '<p class="screen__sub">장비 정보 자료를 불러오지 못했어요.</p>';
    }
    var part = gearPartInfo(CODEX.part) || { key: 'Sword', ko: '검', kind: 'Weapon' };
    var gr = gearGradeRow(part.key, CODEX.grade);
    if (!gr) { return '<p class="screen__sub">이 부위·등급 자료가 없어요.</p>'; }
    var max = gr.max || 0;
    var enh = Math.max(0, Math.min(Number(CODEX.gearEnh) || 0, max));
    var add = (enh > 0 && gr.enh[enh - 1]) ? gr.enh[enh - 1] : {};
    var trStepsAll = (GEAR.transcendCost && GEAR.transcendCost[gearCostKey()]) || [];
    var trCapAll = (d.trMaxStep || {})[CODEX.grade];
    var trVal = Math.max(0, Math.min(Number(CODEX.gearTr) || 0, trCapAll || trStepsAll.length));
    var items = gearInfoItems(part.key, CODEX.grade);
    var sel = gearInfoSel(part.key, CODEX.grade);
    var base = gearInfoBase(part.key, CODEX.grade, sel);

    var html = '<div class="ds-block gear-info">';

    /* 장비 고르기 — 아이콘 + 이름 가로 배치 */
    if (items.length) {
      html += '<p class="gear-info__sub">' + esc(part.ko) + ' ' + esc(gearGradeKo(CODEX.grade)) + ' ' + items.length + '종 — 눌러서 고르세요</p>' +
        '<div class="gear-pick" role="group" aria-label="장비 고르기">';
      items.forEach(function (it, i) {
        var icon = it.icon ? (GEAR_ITEM_ICON_DIR + it.icon) : GEAR_PART_ICON[part.key];
        html += '<button type="button" class="gear-pick__item' + (sel && sel.name === it.name ? ' is-active' : '') + '" data-gear-item="' + i + '">' +
          (icon ? '<img class="gear-pick__ico" src="' + icon + '" alt="" loading="lazy">' : '') +
          '<span class="gear-pick__name">' + esc(it.name) + '</span>' +
          (it.variant || it.set ? '<span class="gear-pick__tag">' + esc(it.series || it.setLabel || '') + '</span>' : '') +
          '</button>';
      });
      html += '</div>';
    } else {
      html += '<p class="gear-info__note">이 부위·등급의 장비 이름 자료가 아직 없습니다.</p>';
    }

    /* 고른 장비 — 강화 게이지와 능력치 */
    html += '<div class="gear-info__head">' +
      '<div><p class="ds-block__title">' + esc(sel ? sel.name : part.ko) + ' <span class="gear-item__tag">' + esc(gearInfoTag(sel)) + '</span></p>' +
      '<p class="screen__sub">' + esc(gearEnhNote(part.kind)) + '</p></div></div>';

    var keys = [];
    Object.keys(base).forEach(function (k) { if (keys.indexOf(k) < 0) { keys.push(k); } });
    Object.keys(add || {}).forEach(function (k) { if (keys.indexOf(k) < 0) { keys.push(k); } });
    Object.keys(gearTranscendStats(part, CODEX.grade, trVal)).forEach(function (k) { if (keys.indexOf(k) < 0) { keys.push(k); } });
    var trMap = gearTranscendStats(part, CODEX.grade, trVal);
    var openMaxStep = gearOpenMax(part, CODEX.grade);
    var openVal = Math.min(10, Math.floor(enh / 10));
    var opMap = gearOpenStats(part, CODEX.grade, enh);
    var rows = keys.map(function (k) {
      var b = Number(base[k]) || 0;
      var a2 = Number((add || {})[k]) || 0;
      var t2 = Number(trMap[k]) || 0;
      var o2 = Number(opMap[k]) || 0;
      return '<tr><th scope="row">' + esc(d.statNames[k] || k) + '</th>' +
        '<td data-gear-cell data-k="' + esc(k) + '" data-f="base">' + gearVal(k, b) + '</td>' +
        '<td class="gear-info__add" data-gear-cell data-k="' + esc(k) + '" data-f="add">' + (a2 > 0 ? '+' + gearVal(k, a2) : '-') + '</td>' +
        '<td class="gear-info__add" data-gear-cell data-k="' + esc(k) + '" data-f="tr">' + (t2 > 0 ? '+' + gearVal(k, t2) : '-') + '</td>' +
        (openMaxStep ? '<td class="gear-info__open" data-gear-cell data-k="' + esc(k) + '" data-f="open">' + (o2 > 0 ? '+' + gearVal(k, o2) : '-') + '</td>' : '') +
        '<td class="gear-info__tot"><b data-gear-cell data-k="' + esc(k) + '" data-f="tot">' + gearVal(k, b + a2 + t2 + o2) + '</b></td></tr>';
    }).join('');
    var plainTbl = !(enh > 0 || trVal > 0 || openVal > 0);
    html += '<div class="gear-info__tbl gear-info__tbl--wide' + (plainTbl ? ' is-plain' : '') + '"><table><thead><tr><th>능력치</th><th>기본</th><th class="gear-info__add" data-gear-enhhead>강화 +' + enh + '</th><th class="gear-info__add" data-gear-trhead>돌파 +' + trVal + '</th>' +
      (openMaxStep ? '<th class="gear-info__openhead" data-gear-openhead>개방 ' + openVal + '</th>' : '') +
      '<th class="gear-info__tot">합계</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>' +
      (openMaxStep && !plainTbl ? '<p class="gear-info__note gear-info__note--open">보라 칸이 개방입니다. 강화 10·20·…·100에서 1~10단계가 함께 열립니다(개방 값은 전설 무기 공격력만 확인됨).</p>' : '');

    /* 강화 9·19·…·99에서 개방 안내 (v722) */
    if (openMaxStep && enh % 10 === 9) {
      var nextStep = Math.floor(enh / 10) + 1;
      html += '<p class="gear-info__note gear-info__note--open">한 번 더 올려 개방하면 강화 ' + (enh + 1) + '이 되면서 ' + nextStep + '개방(공격력 ' + gearNum(GEAR_OPEN_CUM_ATK[nextStep]) + ')이 함께 열립니다.</p>';
    }

    /* 강화 게이지 — 능력치 아래 */
    html += '<label class="gear-info__range">강화 <b data-gear-enhlab>+' + enh + '</b> / +' + max +
      '<input type="range" min="0" max="' + max + '" step="1" value="' + enh + '" data-gear-enh></label>';

    /* 돌파 게이지 — 강화 아래 */
    var trSteps = (GEAR.transcendCost && GEAR.transcendCost[gearCostKey()]) || [];
    var trCap = (d.trMaxStep || {})[CODEX.grade];
    var trMax = trCap ? Math.min(trCap, trSteps.length) : trSteps.length;
    var tr = trVal;
    if (trMax) {
      var trRow = null;
      trSteps.forEach(function (c) { if (Number(c[0]) === tr) { trRow = c; } });
      var trGroup = GEAR_RATE_GROUP[CODEX.grade];
      var trRates = (GEAR.transcendRate && GEAR.transcendRate[trGroup]) || {};
      var trPity = (GEAR.transcendPity && GEAR.transcendPity[CODEX.grade]) || {};
      html += '<label class="gear-info__range">돌파 <b data-gear-trlab>+' + tr + '</b> / +' + trMax +
        '<input type="range" min="0" max="' + trMax + '" step="1" value="' + tr + '" data-gear-tr></label>';
      if (trRow) {
        var tmap = trRow[2] || {};
        var tmats = Object.keys(tmap).map(function (k) { return gearTranscendLabel(Number(k)) + ' ' + gearNum(tmap[k]) + '개'; }).join(' · ');
        html += '<p class="gear-info__note">' + tr + '단계 — 성공 ' + (trRates[tr] !== undefined ? trRates[tr] + '%' : '미공개') +
          (trPity[tr] ? ' · ' + trPity[tr] + '회 실패 시 확정' : '') + '<br>재료: 엽전 ' + gearNum(trRow[1]) + (tmats ? ' · ' + tmats : '') + '</p>';
      } else {
        html += '<p class="gear-info__note">돌파 전입니다.</p>';
      }
      var trList = Object.keys(trMap).map(function (k) {
        return (d.statNames[k] || k) + ' +' + gearVal(k, trMap[k]);
      });
      if (trList.length) {
        html += '<p class="gear-info__note">돌파 ' + tr + '단계 누적: ' + esc(trList.join(' · ')) + '</p>';
      }
    }

    /* 세트 — 방어구·장신구의 영웅·전설 */
    if (part.kind !== 'Weapon' && (CODEX.grade === 'Heroic' || CODEX.grade === 'Legendary')) {
      var kindKey = part.kind;
      var sets = ((d.setInfo || {}).sets || []).filter(function (st) {
        return st.grade === CODEX.grade && st.kind === kindKey;
      });
      if (sets.length) {
        html += '<p class="gear-info__sub">세트 ' + sets.length + '종 · ' + esc(((d.setInfo || {}).compositionNote) || '') + '</p>';
        sets.forEach(function (st) {
          var nm = (st.items || {})[part.key] || '';
          html += '<div class="gear-set"><b>' + esc(st.label) + '</b>' +
            '<span class="gear-item__tag">' + st.parts + '부위</span>' +
            (nm ? '<p class="gear-info__note">이 부위: ' + esc(nm) + '</p>' : '') +
            ((st.effects || []).length ? (st.effects || []).map(function (ef) {
              return '<p class="gear-info__note">' + ef.pieces + '부위 — ' + esc(ef.text) + '</p>';
            }).join('') : '') +
            (st.effectNote ? '<p class="gear-info__note">' + esc(st.effectNote) + '</p>' : '') +
            '</div>';
        });
        html += '<p class="gear-info__note">' + esc(((d.setInfo || {}).effectNote) || '') + '</p>';
      }
    }

    /* v735: 화면 아래 안내 4줄은 「자세한 안내」 접힘으로 넣습니다 */
    html += '<details class="gear-info__more"><summary>자세한 안내</summary>' +
      (sel && sel.series ? '<p class="gear-info__note">계열 전용 강화 표는 원본에 없어, 강화 곡선은 부위·등급 기본형 표를 씁니다(추정).</p>' : '') +
      '<p class="gear-info__note">그림이 없는 장비는 부위 대표 그림으로 표시합니다.</p>' +
      '<p class="gear-info__note">각성 수치는 확인된 자료가 없어 표시하지 않습니다.</p>' +
      '<p class="gear-info__note">추가 효과(전설 랜덤 옵션)는 표에 넣지 않습니다. 붙은 옵션에 따라 화면 총합과 조금 달라질 수 있습니다.</p>' +
      '</details>';
    html += '</div>';
    return html;
  }

  /* 돌파 누적 공격력 (오즈 전달값). 전설 무기는 단계별 값이 있고, 나머지는 최대 단계 값만 확인됨. */
  /* 돌파 누적 추가분: 부위·등급·단계별 능력치 (오즈 전달값, 12/18) */
  function gearTranscendStats(part, grade, step) {
    var d = gearAttrData();
    var all = (d && d.trStats) || {};
    var byGrade = all[part.key] || {};
    var stats = byGrade[grade] || {};
    var out = {};
    if (!step) { return out; }
    Object.keys(stats).forEach(function (k) {
      var arr = stats[k] || [];
      var v = arr[step - 1];
      if (v) { out[k] = v; }
    });
    return out;
  }

  function gearEnhNote(kind) {
    if (kind === 'Weapon') { return '강화하면 공격력이 오릅니다.'; }
    return '강화하면 이 장비의 기본 능력치가 함께 오릅니다. 강화로는 이동 속도가 오르지 않습니다(돌파로는 오릅니다).';
  }

  function renderGearCalc() {
    var max = gearMaxLevel();
    var from = Math.max(0, Math.min(CODEX.from, max));
    var to = Math.max(0, Math.min(CODEX.to, max));
    var rows = gearEnhanceCost();
    var coin = 0, mat = 0, exp = 0;
    var openCoin = 0, openMats = {}, openSteps = [];
    if (to > from) {
      for (var lv = from + 1; lv <= to; lv += 1) {
        var row = rows[lv - 1];
        if (!row) { continue; }
        var need = row[1] - (lv > 1 && rows[lv - 2] ? rows[lv - 2][1] : 0);
        if (need < 0) { need = 0; }
        exp += need;
        coin += need * row[2];
        mat += row[3];
        var ostep = gearOpenStepForLevel(lv);
        var ocost = ostep ? gearOpenCostRow(ostep) : null;
        if (ocost) {
          openSteps.push(ostep);
          openCoin += ocost[1];
          if (ocost[2]) {
            Object.keys(ocost[2]).forEach(function (k) { openMats[k] = (openMats[k] || 0) + ocost[2][k]; });
          }
        }
      }
    }
    var stat = gearEnhanceStat();
    var a = stat[from] || null;
    var b = stat[to] || null;
    var cols = gearStatCols();
    var statText = '—';
    if (a && b && cols.length) {
      statText = cols.map(function (c) { return c.name + ' +' + gearNum(b[1 + c.idx] - a[1 + c.idx]); }).join(' · ');
    }

    var html = '<div class="menu-card is-open">' +
      '<p class="screen__sub" style="margin:0 0 6px">지금 강화 단계에서 목표 단계까지 드는 비용입니다. 10단위 구간을 넘으면 그 구간 재료도 함께 더합니다.</p>' +
      '<div class="codex-calc">' +
      '<label class="codex-calc__field">지금 <select data-gear-from>' + gearLevelOptions(max, from) + '</select></label>' +
      '<label class="codex-calc__field">목표 <select data-gear-to>' + gearLevelOptions(max, to) + '</select></label>' +
      '</div>' +
      '<div class="codex-sum">' +
      '<div class="codex-sum__cell">' + matChip('coin', '엽전', gearNum(coin + openCoin)) + '</div>' +
      '<div class="codex-sum__cell">' + matChip('book_' + CODEX.grade, gearGradeKo(CODEX.grade) + ' 비법서', gearNum(exp) + '권') + '</div>' +
      (mat ? '<div class="codex-sum__cell">' + matChip('orb_cheonghwi', '초승달 곡옥', gearNum(mat) + '개') + '</div>' : '') +
      Object.keys(openMats).map(function (k) {
        return '<div class="codex-sum__cell">' + matChip(gearMatKey(k), GEAR_MAT_KO[k] || ('재료 ' + k), gearNum(openMats[k]) + '개') + '</div>';
      }).join('') +
      '</div>' +
      '<ul class="codex-calc__out">' +
      '<li>비법서 1권 = 경험치 1</li>' +
      '<li>능력치 <strong>' + esc(statText) + '</strong></li>' +
      '</ul>' +
      '</div>';
    return html;
  }

  function gearLevelOptions(max, sel) {
    var out = '';
    for (var i = 0; i <= max; i += 1) {
      out += '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + (i === 0 ? '0강 (강화 전)' : '+' + i + '강') + '</option>';
    }
    return out;
  }

  function gearStatCols() {
    var stat = gearEnhanceStat();
    if (!stat.length) { return []; }
    var last = stat[stat.length - 1];
    var out = [];
    for (var i = 1; i < last.length; i += 1) {
      if (last[i]) { out.push({ idx: i - 1, name: GEAR.statCols[i - 1] }); }
    }
    return out;
  }

  function renderGearEnhance() {
    var stat = gearEnhanceStat();
    var rows = gearEnhanceCost();
    var cols = gearStatCols();
    if (!stat.length || !rows.length) { return ''; }
    var hasGem = false;
    rows.forEach(function (r) { if (r[3]) { hasGem = true; } });
    var head = ['강화'].concat(cols.map(function (c) { return c.name; })).concat(['비법서', '요혼석', '초승달 곡옥', '엽전']);
    var body = [];
    for (var i = 0; i < stat.length; i += 1) {
      var lv = stat[i][0];
      var cost = rows[lv - 1];
      var needExp = cost ? (cost[1] - (lv > 1 && rows[lv - 2] ? rows[lv - 2][1] : 0)) : 0;
      if (needExp < 0) { needExp = 0; }
      var openStep = gearOpenStepForLevel(lv);
      var openCost = openStep ? gearOpenCostRow(openStep) : null;
      if (openCost) {
        var ocells = ['+' + lv];
        cols.forEach(function (c) { ocells.push(gearNum(stat[i][1 + c.idx])); });
        ocells.push('');
        var openMap = openCost[2] || {};
        ocells.push({ raw: Object.keys(openMap).map(function (k) {
          return matInline(gearMatKey(k), gearNum(openMap[k]) + '개');
        }).join(' ') });
        ocells.push('');
        ocells.push({ raw: matInline('coin', gearNum(openCost[1])) });
        body.push({ cells: ocells, attrs: ' class="codex-table__row--open"' });
        continue;
      }
      var r = ['+' + lv];
      cols.forEach(function (c) { r.push(gearNum(stat[i][1 + c.idx])); });
      r.push(cost ? { raw: matInline('book_' + CODEX.grade, gearNum(needExp) + '권') } : '—');
      r.push('');
      r.push(cost && cost[3] ? { raw: matInline('orb_cheonghwi', gearNum(cost[3]) + '개') } : '');
      r.push(cost ? { raw: matInline('coin', gearNum(needExp * cost[2])) } : '');
      body.push(r);
    }
    var ranges = [['전체', 0, 999], ['1~10강', 1, 10], ['11~50강', 11, 50], ['51~100강', 51, 100]];
    var cur = null;
    ranges.forEach(function (r) { if (r[0] === CODEX.enhRange) { cur = r; } });
    if (!cur) { cur = ranges[0]; }
    var shown = body.filter(function (row) {
      var key = (row && row.cells) ? row.cells[0] : row[0];
      var lv = Number(String(key).replace('+', ''));
      return lv >= cur[1] && lv <= cur[2];
    });
    var chips = '<div class="codex-chips">';
    ranges.forEach(function (r) {
      chips += '<button type="button" class="codex-chip' + (CODEX.enhRange === r[0] ? ' is-on' : '') + '" data-enh-range="' + r[0] + '">' + r[0] + '</button>';
    });
    chips += '</div>';
    /* v735: 탭 이름이 「강화」이므로 강화 표를 먼저, 개방 누적 카드를 그 아래에 둡니다 */
    return '<div class="menu-card">' +
      '<h3 class="menu-card__title">강화</h3>' +
      '<p class="screen__sub">단계별 누적 능력치와 한 단계 오르는 데 드는 비용입니다. 10단위 행은 엽전과 요혼석이 함께 들고, 누르면 해당 화면으로 갑니다.</p>' +
      chips +
      gearTable(head, shown) +
      '</div>' + renderGearOpenCum();
  }

  /* v719·v720 (준형님·오즈 12/18): 장비 도감 강화 탭 맨 위 「개방 단계 누적 공격력」 카드.
     전설 무기 1~10단계 값. 쓰지 않던 「개방 (강화 상한)」 카드 코드는 이 카드로 대체했습니다. */
  var GEAR_OPEN_CUM_ATK = { 1: 182, 2: 383, 3: 606, 4: 853, 5: 1127, 6: 1431, 7: 1767, 8: 2139, 9: 2552, 10: 3009 };

  function renderGearOpenCum() {
    if (CODEX.grade !== 'Legendary') { return ''; }
    var part = gearPartInfo(CODEX.part);
    if (!part || part.kind !== 'Weapon') { return ''; }
    var html = '<div class="menu-card menu-card--open">' +
      '<h3 class="menu-card__title">개방 단계 누적 공격력</h3>' +
      '<p class="screen__sub">개방으로 오르는 누적 공격력입니다.</p>' +
      '<div class="codex-rows">';
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].forEach(function (step) {
      html += '<div class="codex-row codex-row--open">' +
        '<div class="codex-row__head"><strong>개방 ' + step + '단계</strong>' +
        '<span>누적 공격력 ' + gearNum(GEAR_OPEN_CUM_ATK[step]) + '</span></div></div>';
    });
    html += '</div></div>';
    return html;
  }

  function renderGearTranscend() {
    var group = GEAR_RATE_GROUP[CODEX.grade];
    var rates = (GEAR.transcendRate && GEAR.transcendRate[group]) || {};
    var pity = (GEAR.transcendPity && GEAR.transcendPity[CODEX.grade]) || {};
    var costs = (GEAR.transcendCost && GEAR.transcendCost[gearCostKey()]) || [];
    if (!costs.length) { return ''; }
    var html = '<div class="menu-card">' +
      '<h3 class="menu-card__title">성공 확률과 비용</h3>' +
      '<p class="screen__sub">실패해도 단계는 그대로이고 재료만 사라집니다. 보장은 연속 실패 시 확정되는 횟수입니다.</p>' +
      '<div class="codex-rows">';
    costs.forEach(function (c) {
      var step = c[0];
      var map = c[2] || {};
      var mats = Object.keys(map).map(function (k) { return gearTranscendLabel(Number(k)) + ' ' + gearNum(map[k]) + '개'; }).join(' · ');
      html += '<div class="codex-row">' +
        '<div class="codex-row__head"><strong>' + step + '단계</strong>' +
        '<span>성공 ' + (rates[step] !== undefined ? rates[step] + '%' : '미공개') +
        (pity[step] ? ' · ' + pity[step] + '회 실패 시 확정' : '') + '</span></div>' +
        '<div class="codex-row__body mat-row">' + matChip('coin', '엽전', gearNum(c[1])) +
        Object.keys(map).map(function (k) {
          return matChip(matKeyTranscend(Number(k)), gearTranscendLabel(Number(k)), gearNum(map[k]) + '개');
        }).join('') + '</div>' +
        '</div>';
    });
    html += '</div></div>';
    return html;
  }

  function renderGearAwaken() {
    var rows = (GEAR.awakenCost || []).filter(function (r) { return r[0] === CODEX.grade; });
    if (!rows.length) { return ''; }
    var html = '<div class="menu-card">' +
      '<h3 class="menu-card__title">각성 재료와 효과</h3>' +
      '<p class="screen__sub">강화하지 않은 같은 장비를 재료로 씁니다. 실패 없이 100% 성공합니다.</p>' +
      '<div class="codex-rows">';
    rows.forEach(function (r) {
      html += '<div class="codex-row">' +
        '<div class="codex-row__head"><strong>' + r[1] + '단계</strong><span>같은 장비 ' + gearNum(r[2]) + '개</span></div>' +
        '<div class="codex-row__body mat-row">' + matChip('coin', '엽전', gearNum(r[3])) + '</div>' +
        '</div>';
    });
    html += '</div></div>';
    return html;
  }

  function bindGearScreen() {
    var body = $('#codex-body');
    if (!body) { return; }
    $$('[data-gear-back], [data-codex-back]', body).forEach(function (btn) {
      btn.addEventListener('click', function () { CODEX.gearOpen = false; renderCodex(); });
    });
    $$('[data-gear-grade]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.grade = btn.getAttribute('data-gear-grade');
        CODEX.from = 0;
        CODEX.to = Math.min(10, gearMaxLevel());
        renderCodex();
      });
    });
    $$('[data-gear-kind]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.kind = btn.getAttribute('data-gear-kind');
        var first = null;
        GEAR.parts.forEach(function (pt) { if (!first && pt.kind === CODEX.kind) { first = pt.key; } });
        if (first) { CODEX.part = first; }
        renderCodex();
      });
    });
    $$('[data-gear-part]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.part = btn.getAttribute('data-gear-part');
        renderCodex();
      });
    });
    var enhRange = $('[data-gear-enh]', body);
    if (enhRange) {
      /* 드래그 중에는 숫자만 갱신해서 게이지가 끊기지 않게 합니다. */
      var onSlide = function () {
        CODEX.gearEnh = Math.max(0, Math.round(Number(enhRange.value) || 0));
        gearInfoSync($('.gear-info', body));
      };
      enhRange.addEventListener('input', onSlide);
      enhRange.addEventListener('change', onSlide);
    }
    var trRange = $('[data-gear-tr]', body);
    if (trRange) {
      var onTr = function () {
        CODEX.gearTr = Math.max(0, Math.round(Number(trRange.value) || 0));
        renderCodex();
      };
      trRange.addEventListener('change', onTr);
      trRange.addEventListener('input', function () {
        var lab = $('[data-gear-trlab]', body);
        if (lab) { lab.textContent = '+' + Math.max(0, Math.round(Number(trRange.value) || 0)); }
      });
    }
    $$('[data-gear-item]', body).forEach(function (b) {
      b.addEventListener('click', function () {
        CODEX.gearItem = Number(b.getAttribute('data-gear-item')) || 0;
        renderCodex();
      });
    });
    $$('[data-gear-tab]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.gearTab = btn.getAttribute('data-gear-tab');
        renderCodex();
      });
    });
    $$('[data-enh-range]', body).forEach(function (btn) {
      btn.addEventListener('click', function () {
        CODEX.enhRange = btn.getAttribute('data-enh-range');
        renderCodex();
      });
    });
    var fromSel = $('[data-gear-from]', body);
    var toSel = $('[data-gear-to]', body);
    if (fromSel) { fromSel.addEventListener('change', function () { CODEX.from = Number(fromSel.value); renderCodex(); }); }
    if (toSel) { toSel.addEventListener('change', function () { CODEX.to = Number(toSel.value); renderCodex(); }); }
  }

  function renderAlbum() {
    var admin = isAdmin();
    var html = '<header class="screen__head">' +
      '<p class="kicker">도술공유</p>' +
      '<h2 class="screen__title">연못에 남긴 도술들</h2>' +
      '<p class="screen__sub">스크린샷과 추억을 함께 모아두는 곳이에요</p>' +
      '</header>';

    if (!isLive()) {
      html += '<div class="filters" role="group" aria-label="도술공유 분류">';
      Object.keys(CATEGORY).forEach(function (name) {
        html += '<button type="button" class="chip' + (S.category === name ? ' is-active' : '') +
          '" data-category="' + esc(name) + '" aria-pressed="' + (S.category === name) + '">' + esc(name) + '</button>';
      });
      html += '</div>';
    }

    // 체험 모드는 그림 종류로 나누고, 실제 문파 앨범은 올라온 사진을 그대로 보여 줍니다.
    var allowed = CATEGORY[S.category];
    var items = isLive() ? S.album : S.album.filter(function (item) {
      return !allowed || allowed.indexOf(item.kind) !== -1;
    });

    html += '<div class="gallery">';
    if (!S.ready) {
      html += '<div class="empty" style="grid-column:1/-1">도술공유를 불러오는 중이에요…</div>';
    } else if (!items.length) {
      html += '<div class="empty" style="grid-column:1/-1">아직 이곳에 남긴 장면이 없어요.</div>';
    }
    items.forEach(function (item) {
      var img = S.albumImages[item.id];
      var ready = img && img !== 'loading' && img !== 'failed';
      var text = albumText(item);
      var alt = text ? text.slice(0, 60) : '연못에 남긴 사진';
      var art = ready
        ? '<img class="shot__img" src="' + esc(img) + '" alt="' + esc(alt) + '" loading="lazy">'
        : ((item.image_mime && img !== 'failed')
          ? '<span class="shot__loading">사진을 불러오는 중…</span>'
          : ART.scene(item.kind || 'moon'));
      var canDelete = admin || (isLive() && item.author_id && item.author_id === myId());
      var authorAvatar = memberAvatarById(item.author_id) || item.author_avatar;
      html += '<div class="shot" role="button" tabindex="0" data-shot="' + esc(item.id) + '" aria-label="' + esc(text ? text.slice(0, 40) : '사진') + ' 크게 보기">' +
        '<span class="shot__art">' + art + '</span>' +
        (relDayLabel(item.created_at) === relDayLabel(new Date()) ? '<span class="shot__new">NEW</span>' : '') +
        (canDelete ? '<button type="button" class="shot__del" data-del-album="' + esc(item.id) + '" aria-label="사진 지우기">×</button>' : '') +
        '<span class="shot__meta">' +
        (text ? '<span class="shot__title' + (item.caption ? ' shot__title--body' : '') + '">' + esc(text) + '</span>' : '') +
        '<span class="shot__sub">' + '<span class="shot__author">' + avatarSpan('avatar--xs', item.author, authorAvatar) + '<span>' + esc(item.author) + '</span></span>' +
        '<span class="shot__like" data-like-count="' + esc(item.id) + '">' +
        heartSvg(item.liked) + ' ' + item.likes + '</span></span>' +
        '</span></div>';
    });
    html += '</div>';

    html += '<div class="section"><button type="button" class="btn btn--ghost" id="upload-btn">사진 올리기</button>' +
      '<p class="section__note">' + (isLive()
        ? '사진은 긴 변 1,280px · 800KB 이하로 자동으로 줄여서 올라가요. 하루 10장까지 올릴 수 있습니다. 글은 안 적어도 돼요.'
        : '체험 모드에서는 사진 올리기가 열려 있지 않아요. 실제 문파로 들어가면 문파원 모두가 올릴 수 있습니다.') +
      '</p></div>';

    $('#album-body').innerHTML = html;

    $$('[data-category]', $('#album-body')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        S.category = btn.getAttribute('data-category');
        renderAlbum();
      });
    });

    $$('[data-shot]', $('#album-body')).forEach(function (card) {
      var open = function () { openLightbox(card.getAttribute('data-shot')); };
      card.addEventListener('click', function (e) {
        if (e.target.closest && e.target.closest('[data-del-album]')) { return; }
        open();
      });
      card.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      });
    });

    if (isLive()) {
      $$('[data-del-album]', $('#album-body')).forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          confirmDeleteAlbum(btn.getAttribute('data-del-album'));
        });
      });
    }

    var upload = $('#upload-btn');
    if (upload) {
      upload.addEventListener('click', function () {
        if (!isLive()) {
          toast('체험 모드에서는 사진 올리기가 열려 있지 않아요. 실제 문파에서 올릴 수 있습니다.');
          return;
        }
        openAlbumForm();
      });
    }

    if (isLive()) { loadAlbumImages(items); }
  }

  function loadAlbumImages(items) {
    items.forEach(function (item) {
      if (!item.image_mime || S.albumImages[item.id]) { return; }
      S.albumImages[item.id] = 'loading';
      DB.albumImage(item.id).then(function (res) {
        S.albumImages[item.id] = res.data_url;
        var img = $('[data-shot="' + item.id + '"] .shot__art');
        if (img) {
          var text = albumText(item);
          img.innerHTML = '<img class="shot__img" src="' + esc(res.data_url) + '" alt="' + esc(text ? text.slice(0, 60) : '연못에 남긴 사진') + '" loading="lazy">';
        }
      }).catch(function () {
        S.albumImages[item.id] = 'failed';
        var img = $('[data-shot="' + item.id + '"] .shot__art');
        if (img) { img.innerHTML = ART.scene('moon'); }
      });
    });
  }

  function heartSvg(filled) {
    return '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 14S1.8 10.2 1.8 5.9A3.4 3.4 0 0 1 8 3.6a3.4 3.4 0 0 1 6.2 2.3C14.2 10.2 8 14 8 14z" fill="' +
      (filled ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.3"/></svg>';
  }

  function findAlbumItem(id) {
    return S.album.filter(function (a) { return a.id === id; })[0] || null;
  }

  /** 앨범 카드에 보여 줄 글 — 글이 있으면 글, 없으면 글 기능 이전에 올린 사진의 제목.
   *  둘 다 없으면 빈 글자를 돌려주고, 화면은 사진·작성자만 그립니다. */
  function albumText(item) {
    if (!item) { return ''; }
    return String(item.caption || item.title || '').replace(/\s+$/, '');
  }

  /** 서버(구버전 포함)는 제목 1~40자를 요구합니다. 글의 첫 줄을 제목 자리에 함께 보내
   *  화면에는 글만 보이게 하고, 글 없이 올리는 것은 새 스키마에서만 됩니다. */
  function albumTitleFor(text) {
    var lines = String(text || '').split('\n');
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i].trim();
      if (line) { return line.slice(0, 40); }
    }
    return '';
  }

  /* ------------------------------------------------------------
     사진 크게 보기 — 원본 해상도 그대로 띄우고, 확대·축소 / 끌어서 이동
     ------------------------------------------------------------ */
  var V = {
    open: false, scale: 1, base: 1, min: 1, max: 1, x: 0, y: 0,
    natW: 0, natH: 0, pointers: {}, pinch: null, drag: null,
    lastTap: 0, hintTimer: 0, bound: false
  };

  function stageBox() {
    var stage = $('#viewer-stage');
    var r = stage.getBoundingClientRect();
    return { w: r.width, h: r.height, left: r.left, top: r.top };
  }

  function localPoint(e) {
    var st = stageBox();
    return { x: e.clientX - st.left, y: e.clientY - st.top };
  }

  function openViewer(src, alt) {
    var el = $('#viewer');
    if (!src || !el) { return; }
    var img = $('#viewer-img');
    V.open = true;
    V.scale = 1; V.base = 1; V.min = 1; V.max = 1; V.x = 0; V.y = 0;
    V.natW = 0; V.natH = 0; V.pointers = {}; V.pinch = null; V.drag = null; V.lastTap = 0;
    img.classList.add('is-loading');
    img.setAttribute('alt', alt || '연못에 남긴 사진');
    el.hidden = false;
    document.body.classList.add('is-locked');
    bindViewer();
    showViewerHint();

    var loaded = function () {
      V.natW = img.naturalWidth || 1;
      V.natH = img.naturalHeight || 1;
      img.style.width = V.natW + 'px';
      img.style.height = V.natH + 'px';
      img.classList.remove('is-loading');
      fitViewer(true);
    };
    img.onload = loaded;
    img.onerror = function () {
      toast('사진을 열지 못했어요.');
      closeViewer();
    };
    img.removeAttribute('style');
    img.src = src;
    if (img.complete && img.naturalWidth > 0) { loaded(); }
  }

  function closeViewer() {
    var el = $('#viewer');
    if (!el || el.hidden) { return; }
    V.open = false;
    V.pointers = {}; V.pinch = null; V.drag = null;
    el.hidden = true;
    var img = $('#viewer-img');
    img.style.transform = '';
    img.removeAttribute('src');
    window.clearTimeout(V.hintTimer);
    if ($('#modal').hidden) { document.body.classList.remove('is-locked'); }
  }

  function showViewerHint() {
    var hint = $('#viewer-hint');
    if (!hint) { return; }
    hint.classList.remove('is-fade');
    window.clearTimeout(V.hintTimer);
    V.hintTimer = window.setTimeout(function () { hint.classList.add('is-fade'); }, 3600);
  }

  /** 화면에 꼭 맞는 크기를 기준(base)으로 삼고, 그 기준에서 6배까지 넓힐 수 있게 합니다. */
  function fitViewer(reset) {
    var st = stageBox();
    var pad = 14;
    var availW = Math.max(60, st.w - pad * 2);
    var availH = Math.max(60, st.h - pad * 2 - 64);   // 위 조작줄 자리
    var fit = Math.min(availW / V.natW, availH / V.natH);
    V.base = Math.min(fit, 1);          // 작은 사진은 늘리지 않고 원래 크기까지만
    V.min = V.base;
    V.max = Math.max(V.base * 6, 1);
    if (reset) { V.scale = fit; V.x = 0; V.y = 0; }
    V.scale = Math.min(V.max, Math.max(V.min, V.scale));
    clampViewer();
    applyViewer();
    updateViewerButtons();
  }

  function clampViewer() {
    var st = stageBox();
    var mx = Math.max(0, (V.natW * V.scale - st.w) / 2);
    var my = Math.max(0, (V.natH * V.scale - st.h) / 2);
    V.x = Math.min(mx, Math.max(-mx, V.x));
    V.y = Math.min(my, Math.max(-my, V.y));
  }

  function applyViewer() {
    var img = $('#viewer-img');
    /* 그림은 left/top 50%에 놓여 있어 왼쪽 위 모서리가 판 가운데에 있습니다.
       몸통(그림) 가운데가 (판 가운데 + 이동값)에 오도록 그만큼 되돌립니다. */
    var tx = V.x - (V.natW * V.scale) / 2;
    var ty = V.y - (V.natH * V.scale) / 2;
    img.style.transform = 'translate3d(' + tx + 'px,' + ty + 'px,0) scale(' + V.scale + ')';
  }

  function updateViewerButtons() {
    var outBtn = $('#viewer-out');
    var inBtn = $('#viewer-in');
    var pill = $('#viewer-fit');
    if (outBtn) { outBtn.disabled = V.scale <= V.min + 0.0005; }
    if (inBtn) { inBtn.disabled = V.scale >= V.max - 0.0005; }
    if (pill) { pill.textContent = V.scale < 0.999 ? '1:1' : '맞춤'; }
  }

  /** (ax, ay) 지점을 그 자리에 둔 채 배율만 바꿉니다. */
  function zoomViewerTo(next, ax, ay) {
    var st = stageBox();
    var s2 = Math.min(V.max, Math.max(V.min, next));
    if (Math.abs(s2 - V.scale) < 0.0008) { return; }
    var cx = st.w / 2, cy = st.h / 2;
    var px = (ax - cx - V.x) / V.scale;
    var py = (ay - cy - V.y) / V.scale;
    V.scale = s2;
    V.x = ax - cx - px * s2;
    V.y = ay - cy - py * s2;
    clampViewer();
    applyViewer();
    updateViewerButtons();
  }

  function viewerCenter() {
    var st = stageBox();
    return { x: st.w / 2, y: st.h / 2 };
  }

  function bindViewer() {
    if (V.bound) { return; }
    V.bound = true;
    var stage = $('#viewer-stage');
    stage.addEventListener('pointerdown', onViewerDown);
    stage.addEventListener('pointermove', onViewerMove);
    stage.addEventListener('pointerup', onViewerUp);
    stage.addEventListener('pointercancel', onViewerUp);
    stage.addEventListener('wheel', onViewerWheel, { passive: false });
    $('#viewer-close').addEventListener('click', closeViewer);
    $('#viewer-in').addEventListener('click', function () {
      var c = viewerCenter();
      zoomViewerTo(V.scale * 1.7, c.x, c.y);
    });
    $('#viewer-out').addEventListener('click', function () {
      var c = viewerCenter();
      zoomViewerTo(V.scale / 1.7, c.x, c.y);
    });
    $('#viewer-fit').addEventListener('click', function () {
      var c = viewerCenter();
      if (V.scale < 0.999) { zoomViewerTo(Math.min(V.max, 1), c.x, c.y); }
      else { zoomViewerTo(V.base, c.x, c.y); }
    });
    window.addEventListener('resize', function () {
      if (V.open && V.natW) { fitViewer(false); }
    });
  }

  function onViewerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) { return; }
    var p = localPoint(e);
    V.pointers[e.pointerId] = { x: p.x, y: p.y };
    try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ }
    var n = Object.keys(V.pointers).length;
    if (n === 1) {
      V.drag = { nx: p.x, ny: p.y, ox: V.x, oy: V.y, moved: 0, t: Date.now() };
      V.pinch = null;
    } else if (n === 2) {
      startPinch();
    }
    e.preventDefault();
  }

  function startPinch() {
    var ids = Object.keys(V.pointers);
    var a = V.pointers[ids[0]];
    var b = V.pointers[ids[1]];
    var d = Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2)) || 1;
    V.pinch = { d: d, s: V.scale, x: V.x, y: V.y, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    V.drag = null;
  }

  function onViewerMove(e) {
    if (!V.pointers[e.pointerId]) { return; }
    var p = localPoint(e);
    V.pointers[e.pointerId] = { x: p.x, y: p.y };
    var ids = Object.keys(V.pointers);

    if (ids.length >= 2 && V.pinch) {
      var a = V.pointers[ids[0]];
      var b = V.pointers[ids[1]];
      var d = Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2)) || 1;
      var mx = (a.x + b.x) / 2;
      var my = (a.y + b.y) / 2;
      var st = stageBox();
      var cx = st.w / 2, cy = st.h / 2;
      var s2 = Math.min(V.max, Math.max(V.min, V.pinch.s * (d / V.pinch.d)));
      var px = (V.pinch.mx - cx - V.pinch.x) / V.pinch.s;
      var py = (V.pinch.my - cy - V.pinch.y) / V.pinch.s;
      V.scale = s2;
      V.x = mx - cx - px * s2;
      V.y = my - cy - py * s2;
      clampViewer();
      applyViewer();
      updateViewerButtons();
      e.preventDefault();
      return;
    }

    if (V.drag) {
      var dx = p.x - V.drag.nx;
      var dy = p.y - V.drag.ny;
      V.drag.moved = Math.max(V.drag.moved, Math.abs(dx) + Math.abs(dy));
      if (V.scale > V.min + 0.0005) {
        V.x = V.drag.ox + dx;
        V.y = V.drag.oy + dy;
        clampViewer();
        applyViewer();
      }
      $('#viewer-stage').classList.add('is-dragging');
      if (V.drag.moved > 4) { e.preventDefault(); }
    }
  }

  function onViewerUp(e) {
    if (!V.pointers[e.pointerId]) { return; }
    var p = localPoint(e);
    var moved = V.drag ? V.drag.moved : 99;
    var started = V.drag ? V.drag.t : 0;
    delete V.pointers[e.pointerId];
    $('#viewer-stage').classList.remove('is-dragging');
    var ids = Object.keys(V.pointers);
    if (ids.length === 1) {
      var q = V.pointers[ids[0]];
      V.pinch = null;
      V.drag = { nx: q.x, ny: q.y, ox: V.x, oy: V.y, moved: 99, t: Date.now() };
      return;
    }
    if (ids.length > 1) { return; }
    V.pinch = null;
    V.drag = null;
    if (moved < 8 && Date.now() - started < 340) { tapViewer(p); }
  }

  /** 한 번 누르면 — 사진 밖은 닫기, 사진 안은 두 번 누르기로 확대/원래대로 */
  function tapViewer(p) {
    var st = stageBox();
    var dw = V.natW * V.scale;
    var dh = V.natH * V.scale;
    var left = st.w / 2 + V.x - dw / 2;
    var top = st.h / 2 + V.y - dh / 2;
    var onPhoto = p.x >= left && p.x <= left + dw && p.y >= top && p.y <= top + dh;
    if (!onPhoto) { closeViewer(); return; }
    var now = Date.now();
    if (now - V.lastTap < 320) {
      V.lastTap = 0;
      if (V.scale > V.base * 1.3) { zoomViewerTo(V.base, p.x, p.y); }
      else { zoomViewerTo(Math.min(V.max, V.base * 2.6), p.x, p.y); }
      return;
    }
    V.lastTap = now;
  }

  function onViewerWheel(e) {
    e.preventDefault();
    var p = localPoint(e);
    var f = Math.exp(-e.deltaY * 0.0016);
    zoomViewerTo(V.scale * f, p.x, p.y);
  }

  function openLightbox(id) {
    var item = findAlbumItem(id);
    if (!item) { return; }
    var image = S.albumImages[item.id];
    var text = albumText(item);
    var alt = text ? text.slice(0, 60) : '연못에 남긴 사진';
    var ready = image && image !== 'loading' && image !== 'failed';
    var art;
    if (ready) {
      /* 사진을 누르면 원본 해상도로 크게 보는 뷰어가 열립니다 */
      art = '<button type="button" class="lightbox__zoom" id="lightbox-zoom" aria-label="사진 원본 크게 보기">' +
        '<img class="shot__img" src="' + esc(image) + '" alt="' + esc(alt) + '">' +
        '<span class="lightbox__zoom-badge">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M15.5 15.5 21 21M10.5 7.5v6M7.5 10.5h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
        '크게 보기</span></button>';
    } else {
      art = (item.image_mime && image !== 'failed' ? '<span class="shot__loading">사진을 불러오는 중…</span>' : ART.scene(item.kind || 'moon'));
    }

    var canDelete = isAdmin() || (isLive() && item.author_id && item.author_id === myId());
    var canEdit = canEditAlbum(item);
    // 글이 있으면 글만, 글 기능 이전에 올린 사진은 제목을 그대로 머리말로 보여 줍니다.
    var heading = item.caption ? '연못의 장면' : (item.title || '연못의 장면');

    var html = '<div class="lightbox">' +
      '<div class="lightbox__art">' + art + '</div>' +
      modalTitle(heading) +
      '<p class="lightbox__meta">' + esc(item.author) + ' · ' + relDayLabel(item.created_at) + ' · 도술공유</p>' +
      (item.caption ? '<p class="lightbox__caption">' + esc(item.caption) + '</p>' : '') +
      '<div class="lightbox__actions">' +
      '<button type="button" class="like-btn" id="like-btn" aria-pressed="' + item.liked + '">' +
      heartSvg(item.liked) + '<span id="like-text">물결 ' + item.likes + '</span></button>' +
      '<span class="section__more">마음이 닿으면 한 번 눌러주세요</span>' +
      '</div>' +
      ((canEdit || canDelete)
        ? '<div class="item-tools" style="justify-content:flex-start;margin-top:12px">' +
          (canEdit ? '<button type="button" class="tool tool--edit" id="album-edit">글 고치기</button>' : '') +
          (canDelete ? '<button type="button" class="tool tool--danger" id="album-del">이 사진 지우기</button>' : '') +
          '</div>'
        : '') +
      '</div>';
    openModal(html);

    var zoomBtn = $('#lightbox-zoom');
    if (zoomBtn) {
      zoomBtn.addEventListener('click', function () { openViewer(image, alt); });
    }

    var likeBtn = $('#like-btn');
    likeBtn.addEventListener('click', function () {
      if (isLive()) {
        DB.toggleAlbumLike(item.id).then(function (res) {
          item.liked = res.liked;
          item.likes = res.likes;
          likeBtn.setAttribute('aria-pressed', String(item.liked));
          likeBtn.innerHTML = heartSvg(item.liked) + '<span id="like-text">물결 ' + item.likes + '</span>';
          var counter = $('[data-like-count="' + item.id + '"]');
          if (counter) { counter.innerHTML = heartSvg(item.liked) + ' ' + item.likes; }
        }).catch(function (err) { toast(errorMessage(err)); });
        return;
      }
      item.liked = !item.liked;
      item.likes += item.liked ? 1 : -1;
      S.likes[item.id] = item.liked;
      store.set('likes', S.likes);
      likeBtn.setAttribute('aria-pressed', String(item.liked));
      likeBtn.innerHTML = heartSvg(item.liked) + '<span id="like-text">물결 ' + item.likes + '</span>';
      var counter = $('[data-like-count="' + item.id + '"]');
      if (counter) { counter.innerHTML = heartSvg(item.liked) + ' ' + item.likes; }
    });

    var del = $('#album-del');
    if (del) {
      del.addEventListener('click', function () {
        closeModal();
        confirmDeleteAlbum(item.id);
      });
    }

    var edit = $('#album-edit');
    if (edit) {
      edit.addEventListener('click', function () { openAlbumTextForm(item); });
    }
  }

  /** 앨범 사진 글 고치기 — 사진은 그대로 두고 글만 바꿉니다. 비우면 사진만 남습니다. */
  function openAlbumTextForm(item) {
    var LIMIT = 300;
    var text = albumText(item);
    openModal(modalTitle('사진 글 고치기') +
      '<p class="lightbox__meta">사진은 그대로 두고 글만 바꿔요. 글을 비우면 사진만 남습니다.</p>' +
      '<form class="form" id="album-edit-form" novalidate style="margin-top:14px">' +
      '<label class="field"><span class="field__label">글 <span class="field__opt">(선택)</span></span>' +
      '<textarea class="field__input field__textarea" id="album-edit-caption" maxlength="' + LIMIT + '" rows="4" placeholder="남기고 싶은 말이 있으면 적어 주세요. 비워 두면 사진만 남아요.">' + esc(text) + '</textarea>' +
      '<span class="field__count" id="album-edit-count" aria-live="polite">' + text.length + ' / ' + LIMIT + '</span></label>' +
      '<p class="form__error" id="album-edit-error" role="alert" hidden></p>' +
      '<button type="submit" class="btn btn--primary">글 고치기</button>' +
      '</form>');

    var form = $('#album-edit-form');
    var captionEl = $('#album-edit-caption');
    var countEl = $('#album-edit-count');
    captionEl.addEventListener('input', function () {
      countEl.textContent = captionEl.value.length + ' / ' + LIMIT;
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var caption = captionEl.value.trim();
      var errEl = $('#album-edit-error');
      if (caption.length > LIMIT) {
        errEl.textContent = '글은 ' + LIMIT + '자까지 쓸 수 있어요.';
        errEl.hidden = false;
        return;
      }
      var btn = $('button[type="submit"]', form);
      btn.disabled = true;

      if (!isLive()) {
        item.caption = caption;
        item.title = albumTitleFor(caption);
        closeModal();
        toast('글을 고쳤어요.');
        renderAlbum();
        return;
      }

      DB.updateAlbumPostText(item.id, caption).then(function (res) {
        item.caption = (res && res.caption !== undefined) ? res.caption : caption;
        item.title = (res && res.title !== undefined) ? res.title : albumTitleFor(caption);
        closeModal();
        toast('글을 고쳤어요.');
        renderAlbum();
      }).catch(function (err) {
        btn.disabled = false;
        errEl.textContent = editErrorHint(err);
        errEl.hidden = false;
      });
    });
  }

  function openAlbumForm() {
    openModal(modalTitle('사진 올리기') +
      '<p class="lightbox__meta">스크린샷이나 연못에서 찍은 장면을 남겨 보세요. 글은 안 적어도 올라가요.</p>' +
      '<form class="form" id="album-form" novalidate style="margin-top:14px">' +
      '<label class="field"><span class="field__label">사진</span>' +
      '<input class="field__input field__file" type="file" accept="image/jpeg,image/png,image/webp" id="album-file">' +
      '</label>' +
      '<label class="field"><span class="field__label">글 <span class="field__opt">(선택)</span></span>' +
      '<textarea class="field__input field__textarea" id="album-caption" maxlength="300" rows="4" placeholder="남기고 싶은 말이 있으면 적어 주세요. 안 적어도 올라가요."></textarea>' +
      '<span class="field__count" id="album-count" aria-live="polite">0 / 300</span></label>' +
      '<p class="form__error" id="album-error" role="alert" hidden></p>' +
      '<button type="submit" class="btn btn--primary">연못에 남기기</button>' +
      '</form>');

    var form = $('#album-form');
    var captionEl = $('#album-caption');
    var countEl = $('#album-count');
    var LIMIT = 300;
    captionEl.addEventListener('input', function () {
      countEl.textContent = captionEl.value.length + ' / ' + LIMIT;
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fileInput = $('#album-file');
      var caption = captionEl.value.trim();
      var errEl = $('#album-error');
      var file = fileInput.files && fileInput.files[0];

      if (!file) {
        errEl.textContent = '사진을 골라 주세요.';
        errEl.hidden = false;
        return;
      }
      if (caption.length > LIMIT) {
        errEl.textContent = '글은 ' + LIMIT + '자까지 쓸 수 있어요.';
        errEl.hidden = false;
        return;
      }
      errEl.hidden = true;

      var btn = $('button[type="submit"]', form);
      btn.disabled = true;
      btn.textContent = '사진을 줄이는 중…';

      DB.compressPhoto(file).then(function (photo) {
        btn.textContent = '연못에 남기는 중…';
        return DB.createAlbumPost(albumTitleFor(caption), photo.dataUrl, caption, photo.mime).then(function (created) {
          if (created && created.id) { S.albumImages[created.id] = photo.dataUrl; }
          return created;
        });
      }).then(function () {
        closeModal();
        toast('사진을 남겼어요 🪷');
        return DB.listAlbum(12).then(function (rows) {
          S.album = (rows || []).map(mapAlbum);
          renderAlbum();
        });
      }).catch(function (err) {
        btn.disabled = false;
        btn.textContent = '연못에 남기기';
        var msg = errorMessage(err);
        // 서버가 아직 글 없는 사진을 받지 않을 때(제목 필수 스키마) — 화면에서는 글로 안내합니다.
        if (!caption && msg.indexOf('제목') !== -1) {
          msg = '지금은 글을 한 줄이라도 적어야 사진이 올라가요. 서버 준비가 끝나면 글 없이도 올라가요.';
        }
        errEl.textContent = msg;
        errEl.hidden = false;
      });
    });
  }

  /* ============================================================
     문파원
     ============================================================ */
  /* v575: 문파원 목록은 5분 캐시 — 탭을 오갈 때마다 11KB씩 다시 받지 않습니다.
     더 빨리 갱신하려면 문파원 화면의 새로고침 버튼을 누르거나 앱을 다시 엽니다. */
  var MEMBERS_CACHE_MS = 5 * 60 * 1000;
  function refreshMembers(force) {
    if (!isLive()) { renderMembers(); return; }
    if (!force && S.membersAt && (Date.now() - S.membersAt) < MEMBERS_CACHE_MS && (S.members || []).length) {
      renderMembers();
      return;
    }
    var numbers = (DB.pinballNumbers ? DB.pinballNumbers() : Promise.resolve(null)).then(function (map) {
      if (map) { S.pnoMap = map; }
    }, function () {});
    var job = numbers.then(function () {
      return isAdmin() ? loadAdminMembers() : DB.listMembers().then(function (rows) {
        S.members = (rows || []).map(function (m) { return mapMember(m, false); });
      });
    });
    job.then(function () { S.membersAt = Date.now(); }).then(renderMembers).catch(function (err) {
      toast(errorMessage(err));
      renderMembers();
    });
  }

  /* v484 (준형님 12/13 16:06): 검색어로 목록만 걸러낸다.
     화면을 통째로 다시 그리면 입력칸이 새로 만들어져 한글 조합이 끊긴다. */
  function applyMemberFilter() {
    var list = $('#member-list');
    if (!list) { renderMembers(); return; }
    var q = String(S.query || '').trim().toLowerCase();
    var shown = 0;
    $$('.member', list).forEach(function (el) {
      var nick = (el.getAttribute('data-nick') || '').toLowerCase();
      var ok = !q || nick.indexOf(q) !== -1;
      el.hidden = !ok;
      if (ok) { shown += 1; }
    });
    var empty = $('#member-empty');
    if (empty) { empty.hidden = shown > 0; }
  }

  function renderMembers() {
    var admin = isAdmin();
    if (S.pnoMap) {
      S.members.forEach(function (m) { if (!m.pno && S.pnoMap[m.id]) { m.pno = S.pnoMap[m.id]; } });
    }
    var all = S.members.slice();
    var online = all.filter(function (m) { return m.online; }).length;
    var activeCount = all.filter(function (m) { return m.status === 'active'; }).length;

    var html = '<header class="screen__head">' +
      '<h2 class="screen__title">함께 있는 사람들</h2>' +
      '<p class="screen__sub">연못을 함께 지키는 문파원입니다</p>' +
      '</header>';

    html += '<div class="member-stats">' +
      '<div class="stat"><strong>' + fmtNum(activeCount) + '</strong><span>전체 문파원</span></div>' +
      '<div class="stat"><strong>' + fmtNum(online) + '</strong><span>지금 접속</span></div>' +
      '<div class="stat"><strong>+' + fmtNum(S.clan ? S.clan.new_members_7d : 0) + '</strong><span>이번 주 새 식구</span></div>' +
      '</div>';

    /* v961: 미리보기(html.ui2)에서는 홈에서 빼 온 「문파원 자리비움」을 문파원 화면 안(통계 바로 아래)에 넣습니다.
       같은 섹션·같은 기능(등록 · 목록 · 삭제 · DB 호출)이고, 일반 화면(OFF)의 문파원 탭에는 넣지 않습니다. */
    if (S.ui2) { html += absenceSectionHtml(); }

    html += '<div class="member-tools">' +
      '<div class="search">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M15.6 15.6 20 20" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>' +
      '<input type="search" id="member-search" placeholder="닉네임으로 찾기" aria-label="문파원 닉네임 검색" value="' + esc(S.query) + '">' +
      '</div></div>';

    var filters = isLive()
      ? [['all', '전체'], ['online', '접속 중'], ['offline', '조용한 문파원']]
      : [['all', '전체'], ['on', '접속 중'], ['away', '자리 비움']];
    if (admin) { filters = filters.concat([['kicked', '내보냄'], ['banned', '차단']]); }

    html += '<div class="filters" role="group" aria-label="접속 상태 필터" style="margin-left:0;margin-right:0;padding-left:0;padding-right:0">';
    filters.forEach(function (pair) {
      html += '<button type="button" class="chip' + (S.memberFilter === pair[0] ? ' is-active' : '') +
        '" data-mfilter="' + pair[0] + '" aria-pressed="' + (S.memberFilter === pair[0]) + '">' + pair[1] + '</button>';
    });
    html += '</div>';

    var q = S.query.trim().toLowerCase();
    var rows = all.filter(function (m) {
      if (isLive() && m.status !== 'active' && S.memberFilter !== 'kicked' && S.memberFilter !== 'banned') { return false; }
      if (S.memberFilter !== 'all' && m.filterKey !== S.memberFilter && !(S.memberFilter === 'offline' && m.filterKey === 'off') && !(S.memberFilter === 'away' && m.filterKey === 'off')) { return false; }
      if (q && m.nickname.toLowerCase().indexOf(q) === -1) { return false; }
      return true;
    });

    html += '<div class="member-list" id="member-list">';
    if (!S.ready && isLive()) {
      html += '<div class="empty">문파원을 불러오는 중이에요…</div>';
    } else if (!rows.length) {
      html += '<div class="empty">조건에 맞는 문파원이 없어요.</div>';
    }
    rows.forEach(function (m) {
      var statusLabel = m.statusLabel || (m.online ? '접속 중' : '자리 비움');
      var metaRight = (m.online && m.status === 'active') ? '' : m.lastLabel;
      var joined = joinedLabel(m.joined_at);
      var statusClass = m.online ? 'on' : 'off';
      var tools = '';

      var staff = isLive() && (admin || myRole() === 'officer');
      var renameBtn = (staff && (admin || m.role !== 'admin')) ? '<button type="button" class="tool" data-rename="' + esc(m.id) + '">이름 변경</button>' : '';
      if (admin && m.me) {
        tools = '<div class="member__tools">' + renameBtn + '</div>';
      } else if (!admin && renameBtn) {
        tools = '<div class="member__tools">' + renameBtn + '</div>';
      }
      if (!admin && staff && !m.me && m.status === 'active' && m.role === 'member') {
        var pinBtn = '<button type="button" class="tool" data-pinreset="' + esc(m.id) + '">PIN 초기화</button>';
        tools = renameBtn ? tools.replace('</div>', pinBtn + '</div>') : '<div class="member__tools">' + pinBtn + '</div>';
      }
      if (admin && !m.me) {
        if (m.status === 'active') {
          tools = '<div class="member__tools">' +
            '<button type="button" class="tool" data-role="' + esc(m.id) + '" data-next="' + (m.role === 'officer' ? 'member' : 'officer') + '">' +
            (m.role === 'officer' ? '문파원으로' : '운영진으로') + '</button>' +
            renameBtn +
            '<button type="button" class="tool" data-pinreset="' + esc(m.id) + '">PIN 초기화</button>' +
            '<button type="button" class="tool" data-kick="' + esc(m.id) + '">내보내기</button>' +
            '<button type="button" class="tool tool--danger" data-ban="' + esc(m.id) + '">차단</button>' +
            '</div>';
        } else {
          tools = '<div class="member__tools">' + renameBtn +
            '<button type="button" class="tool" data-restore="' + esc(m.id) + '">다시 들이기</button>' +
            '</div>';
        }
      }

      var visitBtn = (isLive() && !m.me && m.status === 'active') ? '<button type="button" class="tool' + (S.ui2 ? ' member__visit' : '') + '" data-visit="' + esc(m.id) + '" data-visit-nick="' + esc(m.nickname) + '">🏠 놀러 가기</button>' : '';

      var faceHtml = '<span class="member__face">' +
        avatarSpan('member__avatar', m.nickname, m.avatar,
          '<span class="status status--' + statusClass + '"></span>') +
        '<span class="member__no"' + (m.pno ? '' : ' hidden') + '>' + (m.pno ? m.pno + '번' : '') + '</span>' +
        '</span>';
      var infoHtml = '<div class="member__info">' +
        '<div class="member__name"><span>' + esc(m.nickname) + '</span>' +
        (m.me ? '<span class="member__me-tag">나</span>' : '') +
        '<span class="role ' + (m.roleClass || '') + '">' + esc(m.roleLabel || '문파원') + '</span></div>' +
        '<div class="member__meta"><span>' + esc(statusLabel) + '</span>' +
        (metaRight ? '<span class="sep">·</span><span>' + esc(metaRight) + '</span>' : '') +
        (joined ? '<span class="sep">·</span><span class="member__joined">' + esc(joined) + '</span>' : '') +
        '</div>' +
        '</div>';
      var levelHtml = '<div class="member__level" title="연못 등급">' + (m.level ? 'Lv.' + m.level : 'Lv.–') + '</div>';

      /* v965 — 미리보기(html.ui2) 문파원 카드: 「🏠 놀러 가기」를 Lv. 오른쪽(뒤)에 나란히 두고,
         관리 버튼(역할 전환·이름 변경·PIN 초기화·내보내기·차단)은 「관리 ▾」 토글로 기본 접어 둡니다.
         일반 화면(html.ui2 OFF)은 아래 기존 배치 그대로입니다. */
      if (S.ui2) {
        var toolsInner = tools ? tools.slice('<div class="member__tools">'.length, -'</div>'.length) : '';
        var hasTools = !!toolsInner;
        var open = hasTools && !!(S.memberToolsOpen && S.memberToolsOpen[m.id]);
        html += '<article class="member' + (m.me ? ' member--me' : '') + (hasTools ? ' member--admin' : '') + (open ? ' member--open' : '') + '" data-nick="' + esc(m.nickname) + '">' +
          faceHtml + infoHtml +
          '<div class="member__right">' + levelHtml + visitBtn +
          (hasTools ? '<button type="button" class="tool member__manage" data-mtools="' + esc(m.id) + '" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="member-tools-' + esc(m.id) + '">' + (open ? '닫기 ▴' : '관리 ▾') + '</button>' : '') +
          '</div>' +
          (hasTools ? '<div class="member__tools" id="member-tools-' + esc(m.id) + '"' + (open ? '' : ' hidden') + '>' + toolsInner + '</div>' : '') +
          '</article>';
      } else {
        if (visitBtn) {
          if (tools) { tools = tools.replace('<div class="member__tools">', '<div class="member__tools">' + visitBtn); }
          else { tools = '<div class="member__tools">' + visitBtn + '</div>'; }
        }
        html += '<article class="member' + (m.me ? ' member--me' : '') + ((staff || visitBtn) ? ' member--admin' : '') + '" data-nick="' + esc(m.nickname) + '">' +
          faceHtml + infoHtml + levelHtml + tools +
          '</article>';
      }
    });
    if (rows.length) { html += '<div class="empty" id="member-empty" hidden>조건에 맞는 문파원이 없어요.</div>'; }
    html += '</div>';

    html += '<p class="section__note">' + (isLive()
      ? '연못 등급은 문파 안에서 정한 숫자예요. 접속 상태는 마지막으로 인사한 시각을 기준으로 보여 줍니다.'
      : '접속 상태와 등급은 체험용 예시 데이터예요.') + '</p>';

    if (isLive() && (admin || myRole() === 'officer')) {
      html += '<p class="section__note"><button type="button" class="tool" id="rename-log-open">이름 변경 기록 보기</button></p>';
    }

    $('#members-body').innerHTML = html;

    /* v961: 문파원 화면 안 「문파원 자리비움」의 등록·삭제 버튼 연결 (html.ui2 전용 · 다시 그릴 때마다 새 버튼에 다시 연결) */
    if (S.ui2) { wireAbsenceSection($('#members-body')); }

    /* v965: 미리보기(html.ui2) 문파원 카드의 「관리 ▾」 접기/펼치기 — 다시 그려도 열어 둔 카드는 열린 채로 */
    if (S.ui2) {
      $$('[data-mtools]', $('#members-body')).forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-mtools');
          var panel = document.getElementById('member-tools-' + id);
          if (!panel) { return; }
          var willOpen = panel.hidden;
          panel.hidden = !willOpen;
          btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
          btn.textContent = willOpen ? '닫기 ▴' : '관리 ▾';
          var card = btn.closest ? btn.closest('.member') : null;
          if (card) { card.classList.toggle('member--open', willOpen); }
          if (!S.memberToolsOpen) { S.memberToolsOpen = {}; }
          if (willOpen) { S.memberToolsOpen[id] = true; } else { delete S.memberToolsOpen[id]; }
        });
      });
    }

    $$('[data-visit]', $('#members-body')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-visit'), nick = btn.getAttribute('data-visit-nick');
        S.pendingVisit = { id: id, nick: nick };   // 마이홈 화면이 열리면서 이 방으로 바로 들어가요
        switchTab('myhome');
      });
    });

    $$('[data-mfilter]', $('#members-body')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        S.memberFilter = btn.getAttribute('data-mfilter');
        renderMembers();
      });
    });

    /* v484 (준형님 12/13 16:06): 검색어를 칠 때마다 화면을 다시 그려서 입력칸이 새로 만들어졌다.
       한글은 조합 중인 글자가 그 순간 끊겨 '오르가기'처럼 한 자씩 들어갔다.
       이제 조합 중에는 아무것도 건드리지 않고, 조합이 끝나면 목록만 걸러낸다(입력칸은 그대로 둔다). */
    var search = $('#member-search');
    if (search) {
      var composing = false;
      search.addEventListener('compositionstart', function () { composing = true; });
      search.addEventListener('compositionend', function () {
        composing = false;
        S.query = search.value;
        applyMemberFilter();
      });
      search.addEventListener('input', function (e) {
        if (composing || (e && e.isComposing)) { return; }
        S.query = search.value;
        applyMemberFilter();
      });
    }

    if (isLive() && (admin || myRole() === 'officer')) {
      $$('[data-rename]', $('#members-body')).forEach(function (btn) {
        btn.addEventListener('click', function () { openRenameModal(btn.getAttribute('data-rename')); });
      });
      var logBtn = $('#rename-log-open');
      if (logBtn) { logBtn.addEventListener('click', openRenameLog); }
    }

    if (isLive() && (admin || myRole() === 'officer')) {
      $$('[data-pinreset]', $('#members-body')).forEach(function (btn) {
        btn.addEventListener('click', function () { confirmPinReset(btn.getAttribute('data-pinreset')); });
      });
    }

    if (admin) {
      $$('[data-role]', $('#members-body')).forEach(function (btn) {
        btn.addEventListener('click', function () {
          changeRole(btn.getAttribute('data-role'), btn.getAttribute('data-next'));
        });
      });
      $$('[data-kick]', $('#members-body')).forEach(function (btn) {
        btn.addEventListener('click', function () { confirmMemberAction('kick', btn.getAttribute('data-kick')); });
      });
      $$('[data-ban]', $('#members-body')).forEach(function (btn) {
        btn.addEventListener('click', function () { confirmMemberAction('ban', btn.getAttribute('data-ban')); });
      });
      $$('[data-restore]', $('#members-body')).forEach(function (btn) {
        btn.addEventListener('click', function () { restoreMember(btn.getAttribute('data-restore')); });
      });
    }
  }

  function memberById(id) {
    return S.members.filter(function (m) { return m.id === id; })[0] || null;
  }

  function changeRole(id, nextRole) {
    var m = memberById(id);
    if (!m) { return; }
    DB.admin.setRole(id, nextRole).then(function () {
      toast(m.nickname + ' 님을 ' + (nextRole === 'officer' ? '운영진' : '문파원') + '으로 바꿨어요.');
      refreshMembers();
    }).catch(function (err) { toast(errorMessage(err)); });
  }

  function openRenameModal(id) {
    var m = memberById(id);
    if (!m) { return; }
    openModal(modalTitle(m.nickname + ' 님 이름 변경') +
      '<p class="lightbox__meta">바꾸면 이 문파원은 다음 로그인부터 새 닉네임으로 들어와야 해요. 명예의 전당·결석 표시·컨텐츠 기록의 이름도 함께 바뀌어요. (컨텐츠 기록은 옛 닉네임과 글자가 같은 기록이 모두 바뀌어요)</p>' +
      '<label class="field" style="margin-top:12px"><span class="field__label">새 닉네임 (한글·영문 1~10자, 숫자·_는 2자부터)</span>' +
      '<input class="field__input" type="text" id="rename-input" maxlength="10" autocomplete="off" value="' + esc(m.nickname) + '"></label>' +
      '<p class="form__error" id="rename-error" role="alert" hidden></p>' +
      '<div class="lightbox__actions">' +
      '<button type="button" class="btn btn--primary" id="rename-ok">이름 바꾸기</button>' +
      '<button type="button" class="btn btn--ghost" data-close="1">그대로 두기</button>' +
      '</div>');
    $('#rename-ok').addEventListener('click', function () {
      var btn = this;
      var next = $('#rename-input').value.trim();
      var problem = validateNick(next);
      if (!problem && next === m.nickname) { problem = '지금 닉네임과 같아요.'; }
      var err = $('#rename-error');
      if (problem) { err.textContent = problem; err.hidden = false; return; }
      btn.disabled = true;
      DB.admin.renameMember(id, next).then(function () {
        closeModal();
        toast(m.nickname + ' 님의 이름을 ' + next + '(으)로 바꿨어요.');
        refreshMembers();
      }).catch(function (e) {
        btn.disabled = false;
        err.textContent = errorMessage(e);
        err.hidden = false;
      });
    });
  }

  function openRenameLog() {
    DB.admin.listRenames().then(function (rows) {
      var list = (rows || []).map(function (r) {
        var when = r.created_at ? new Date(r.created_at).toLocaleString('ko-KR') : '';
        return '<li>' + esc(r.old || '') + ' → <b>' + esc(r.new || '') + '</b> <span class="lightbox__meta">' +
          esc(when) + (r.actor ? ' · ' + esc(r.actor) : '') + '</span></li>';
      }).join('');
      openModal(modalTitle('이름 변경 기록') +
        (list ? '<ul style="padding-left:18px;margin:8px 0">' + list + '</ul>' : '<p class="lightbox__meta">아직 이름을 바꾼 기록이 없어요.</p>') +
        '<div class="lightbox__actions"><button type="button" class="btn btn--ghost" data-close="1">닫기</button></div>');
    }).catch(function (e) { toast(errorMessage(e)); });
  }

  function confirmPinReset(id) {
    var m = memberById(id);
    var name = m ? m.nickname : '문파원';
    openModal(modalTitle(name + ' 님의 PIN을 초기화할까요?') +
      '<p class="lightbox__meta">임시 PIN으로 바뀌고, 이 문파원은 다음 로그인 때 새 PIN을 직접 정해야 앱을 쓸 수 있어요. 지금 로그인된 기기는 로그아웃되고, 틀린 횟수와 잠금도 풀립니다. 누가 언제 했는지 기록이 남아요.</p>' +
      '<p class="form__error" id="pinreset-error" role="alert" hidden></p>' +
      '<div class="lightbox__actions">' +
      '<button type="button" class="btn btn--primary" id="pinreset-ok">초기화하기</button>' +
      '<button type="button" class="btn btn--ghost" data-close="1">그만두기</button></div>');
    $('#pinreset-ok').addEventListener('click', function () {
      var btn = $('#pinreset-ok');
      btn.disabled = true;
      DB.admin.resetPin(id).then(function () {
        closeModal();
        toast(name + ' 님의 PIN을 초기화했어요. 임시 PIN은 운영진이 직접 알려 주세요.');
      }).catch(function (err) {
        btn.disabled = false;
        showError('pinreset-error', errorMessage(err), []);
      });
    });
  }

  /** 관리자가 PIN 을 초기화한 계정: 새 PIN 을 정해야 들어갈 수 있어요(서버도 막아 둠). 끝나면 resolve */
  function forcePinChange(tempPin) {
    return new Promise(function (resolve, reject) {
      openModal(modalTitle('새 PIN을 정해 주세요') +
        '<p class="lightbox__meta">운영진이 PIN을 초기화했어요. 숫자 4자리 새 PIN을 정해야 들어갈 수 있어요.</p>' +
        '<label class="field" style="margin-top:12px"><span class="field__label">새 PIN</span>' +
        '<input class="field__input" id="fp-new" type="password" inputmode="numeric" autocomplete="new-password" maxlength="4" placeholder="숫자 4자리"></label>' +
        '<label class="field"><span class="field__label">새 PIN 한 번 더</span>' +
        '<input class="field__input" id="fp-new2" type="password" inputmode="numeric" autocomplete="new-password" maxlength="4" placeholder="숫자 4자리"></label>' +
        '<p class="form__error" id="fp-error" role="alert" hidden></p>' +
        '<div class="lightbox__actions">' +
        '<button type="button" class="btn btn--primary" id="fp-ok">PIN 바꾸고 들어가기</button>' +
        '<button type="button" class="btn btn--ghost" id="fp-cancel">나중에 할게요</button></div>');
      var done = false;
      $('#fp-cancel').addEventListener('click', function () {
        if (done) { return; }
        done = true;
        closeModal();
        DB.clearSession();
        reject(new Error('새 PIN을 정해야 들어갈 수 있어요. 다시 로그인해 주세요.'));
      });
      $('#fp-ok').addEventListener('click', function () {
        var a = $('#fp-new').value.trim();
        var b = $('#fp-new2').value.trim();
        var problem = validatePin(a);
        if (!problem && a !== b) { problem = 'PIN이 서로 달라요. 같은 숫자를 두 번 입력해 주세요.'; }
        if (!problem && a === tempPin) { problem = '새 PIN은 지금 PIN과 다르게 정해 주세요.'; }
        showError('fp-error', problem, []);
        if (problem) { return; }
        $('#fp-ok').disabled = true;
        DB.changePin(tempPin, a).then(function () {
          done = true;
          closeModal();
          resolve();
        }).catch(function (err) {
          $('#fp-ok').disabled = false;
          showError('fp-error', errorMessage(err), []);
        });
      });
    });
  }

  function restoreMember(id) {
    var m = memberById(id);
    DB.admin.restore(id).then(function () {
      toast((m ? m.nickname + ' 님을' : '문파원을') + ' 다시 들였어요.');
      refreshMembers();
    }).catch(function (err) { toast(errorMessage(err)); });
  }

  function confirmMemberAction(kind, id) {
    var m = memberById(id);
    var name = m ? m.nickname : '문파원';
    var isBan = kind === 'ban';
    openModal(modalTitle(name + ' 님을 ' + (isBan ? '차단할까요?' : '내보낼까요?')) +
      '<p class="lightbox__meta">' + (isBan
        ? '차단하면 같은 닉네임으로 다시 가입할 수 없어요. 되돌리려면 다시 들이면 됩니다.'
        : '내보내면 바로 로그아웃되고 다시 들어올 수 없어요. 같은 닉네임은 다시 쓸 수 없습니다.') + '</p>' +
      '<label class="field" style="margin-top:12px"><span class="field__label">이유 (선택 · 본인에게는 보이지 않아요)</span>' +
      '<input class="field__input" type="text" id="member-reason" maxlength="200" placeholder="예) 오랫동안 함께하지 못했어요"></label>' +
      '<p class="form__error" id="member-error" role="alert" hidden></p>' +
      '<div class="lightbox__actions">' +
      '<button type="button" class="btn btn--primary" id="member-ok">' + (isBan ? '차단하기' : '내보내기') + '</button>' +
      '<button type="button" class="btn btn--ghost" data-close="1">그대로 두기</button>' +
      '</div>');

    $('#member-ok').addEventListener('click', function () {
      var btn = this;
      var reason = $('#member-reason').value.trim();
      btn.disabled = true;
      var job = isBan ? DB.admin.ban(id, reason) : DB.admin.kick(id, reason);
      job.then(function () {
        closeModal();
        toast(name + ' 님을 ' + (isBan ? '차단했어요.' : '내보냈어요.'));
        refreshMembers();
      }).catch(function (err) {
        btn.disabled = false;
        var errEl = $('#member-error');
        errEl.textContent = errorMessage(err);
        errEl.hidden = false;
      });
    });
  }

  /* ============================================================
     관리자: 공지 · 문파컨텐츠 · 쿠폰
     ============================================================ */
  function confirmDeleteNotice(id) {
    var n = S.notices.filter(function (x) { return x.id === id; })[0];
    confirmAction('공지를 지울까요?', '“' + (n ? n.title : '공지') + '”이 바로 내려가요. 되돌릴 수 없습니다.', '지우기', function () {
      return DB.admin.deleteNotice(id).then(function () {
        clanCacheClear();
        S.notices = S.notices.filter(function (x) { return x.id !== id; });
        S.noticeRows = (S.noticeRows || []).filter(function (x) { return x.id !== id; });
        renderHome();
        toast('공지를 지웠어요.');
      });
    });
  }

  function toggleNoticePin(id, pinned) {
    var row = null;
    (S.noticeRows || []).forEach(function (x) { if (x.id === id) { row = x; } });
    if (!row) { return; }
    row.pinned = !pinned;
    DB.rpc('admin_pin_notice', { p_token: DB.token(), p_notice_id: id, p_pinned: !pinned }).then(function () {
      clanCacheClear();
      S.notices = (S.noticeRows || []).map(mapNotice);
      renderHome();
      toast(!pinned ? '공지를 위로 고정했어요.' : '고정을 풀었어요.');
    }).catch(function (err) { toast(errorMessage(err)); });
  }

  function confirmDeleteEvent(id) {
    var ev = S.events.filter(function (x) { return x.id === id; })[0];
    confirmAction('문파컨텐츠를 지울까요?', '“' + (ev ? ev.title : '문파컨텐츠') + '”가 목록에서 사라져요.', '지우기', function () {
      return DB.admin.deleteEvent(id).then(function () {
        S.events = S.events.filter(function (x) { return x.id !== id; });
        renderHome();
        toast('문파컨텐츠를 지웠어요.');
      });
    });
  }

  function confirmDeleteCoupon(id) {
    var c = S.coupons.filter(function (x) { return x.id === id; })[0];
    confirmAction('쿠폰을 지울까요?', '“' + (c ? c.code : '쿠폰') + '”이 더 이상 보이지 않아요.', '지우기', function () {
      return DB.admin.deleteCoupon(id).then(function () {
        S.coupons = S.coupons.filter(function (x) { return x.id !== id; });
        renderHome();
        toast('쿠폰을 지웠어요.');
      });
    });
  }

  function confirmDeleteMessage(id) {
    confirmAction('이 메시지를 지울까요?', '지운 메시지는 내용이 바로 비워져 문파원 모두에게서 사라져요.', '지우기', function () {
      return DB.admin.deleteChatMessage(Number(id)).then(function () {
        S.chat = S.chat.filter(function (m) { return String(m.id) !== String(id); });
        renderChat();
        toast('메시지를 지웠어요.');
      });
    });
  }

  function confirmDeleteAlbum(id) {
    var item = findAlbumItem(id);
    var isMine = item && item.author_id && item.author_id === myId();
    var adminDeletingOther = isAdmin() && !isMine;
    confirmAction('이 사진을 지울까요?', '사진과 설명이 모두 사라지고 되돌릴 수 없어요.', '지우기', function () {
      var job = adminDeletingOther ? DB.admin.deleteAlbumPost(id) : DB.deleteOwnAlbumPost(id);
      return job.then(function () {
        S.album = S.album.filter(function (a) { return a.id !== id; });
        delete S.albumImages[id];
        closeModal();
        renderAlbum();
        toast('사진을 지웠어요.');
      });
    });
  }

  function confirmAction(title, text, okLabel, onOk) {
    openModal(modalTitle(title) +
      '<p class="lightbox__meta">' + esc(text) + '</p>' +
      '<p class="form__error" id="confirm-error" role="alert" hidden></p>' +
      '<div class="lightbox__actions">' +
      '<button type="button" class="btn btn--primary" id="confirm-ok">' + esc(okLabel) + '</button>' +
      '<button type="button" class="btn btn--ghost" data-close="1">그대로 두기</button>' +
      '</div>');

    $('#confirm-ok').addEventListener('click', function () {
      var btn = this;
      btn.disabled = true;
      Promise.resolve(onOk()).then(function () {
        closeModal();
      }).catch(function (err) {
        btn.disabled = false;
        var errEl = $('#confirm-error');
        if (!errEl) {
          toast(errorMessage(err));
          return;
        }
        errEl.textContent = errorMessage(err);
        errEl.hidden = false;
      });
    });
  }

  /** 공지 쓰기 · 수정 — notice 를 넘기면 기존 값이 채워진 수정 창이 열립니다 */
  function openNoticeForm(notice) {
    var editing = !!notice;
    openModal(modalTitle(editing ? '공지 수정' : '공지 쓰기') +
      '<form class="form" id="notice-form" novalidate style="margin-top:12px">' +
      '<label class="field"><span class="field__label">제목</span>' +
      '<input class="field__input" type="text" id="notice-title" maxlength="60" placeholder="예) 연꽃 등불 축제 단체 참가 신청" value="' + esc(notice ? notice.title : '') + '"></label>' +
      '<label class="field"><span class="field__label">내용</span>' +
      '<textarea class="field__input field__textarea" id="notice-body" rows="6" maxlength="4000" placeholder="문파원에게 전할 이야기를 적어 주세요">' + esc(notice ? notice.body : '') + '</textarea></label>' +
      '<div class="form__row">' +
      '<label class="field"><span class="field__label">태그</span>' +
      '<input class="field__input" type="text" id="notice-tag" maxlength="10" value="' + esc(notice ? (notice.tag || '공지') : '공지') + '"></label>' +
      '<label class="check"><input type="checkbox" id="notice-pinned"' + (notice && notice.pinned ? ' checked' : '') + '> 위에 고정</label>' +
      '</div>' +
      '<p class="form__error" id="notice-error" role="alert" hidden></p>' +
      '<button type="submit" class="btn btn--primary">' + (editing ? '공지 고치기' : '공지 올리기') + '</button>' +
      '</form>');

    $('#notice-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var title = $('#notice-title').value.trim();
      var body = $('#notice-body').value.trim();
      var tag = $('#notice-tag').value.trim() || '공지';
      var pinned = $('#notice-pinned').checked;
      var errEl = $('#notice-error');
      if (!title || !body) {
        errEl.textContent = '제목과 내용을 모두 적어 주세요.';
        errEl.hidden = false;
        return;
      }
      var btn = $('button[type="submit"]', this);
      btn.disabled = true;

      var job;
      if (!isLive()) {
        S.notices = S.notices.map(function (x) {
          return x.id === notice.id
            ? Object.assign({}, x, { title: title, body: body, tag: tag, pinned: pinned })
            : x;
        });
        job = Promise.resolve();
      } else if (editing) {
        job = DB.admin.updateNotice(notice.id, title, body, tag, pinned);
      } else {
        job = DB.admin.createNotice(title, body, tag, pinned);
      }

      job.then(function () {
        closeModal();
        clanCacheClear();
        toast(editing ? '공지를 고쳤어요.' : '공지를 올렸어요.');
        if (!isLive()) { renderHome(); return; }
        return reloadClanContent().then(function () { renderHome(); });
      }).catch(function (err) {
        btn.disabled = false;
        errEl.textContent = editErrorHint(err);
        errEl.hidden = false;
      });
    });
  }

  function mapEvents(rows) {
    return (rows || []).map(function (ev) {
      return {
        id: ev.id, title: ev.title, place: ev.place || '', tag: ev.tag || '모임',
        note: ev.note || '', starts_at: ev.starts_at, ends_at: ev.ends_at,
        repeat_weekly: !!ev.repeat_weekly,
        repeat_weekdays: ev.repeat_weekly ? repeatDays(ev.repeat_weekdays) : []
      };
    }).sort(function (a, b) { return eventMoment(a) - eventMoment(b); });
  }

  /** 폼이 만든 값 → 카드·목록이 쓰는 모양 (체험 모드에서 서버 없이 바로 반영) */
  function eventFromPayload(payload, id) {
    return {
      id: id, title: payload.title, place: payload.place || '', tag: payload.tag || '모임',
      note: payload.note || '', starts_at: payload.startsAt, ends_at: null,
      repeat_weekly: !!payload.repeatWeekly,
      repeat_weekdays: payload.repeatWeekly ? repeatDays(payload.repeatWeekdays) : []
    };
  }

  /** 문파컨텐츠 추가 · 수정 — event 를 넘기면 기존 값(한 번/매주·요일·시간)이 채워진 창이 열립니다 */
  function openEventForm(event) {
    var editing = !!event;
    var value = editing ? toLocalInput(event.starts_at) : '';
    if (!value) {
      var now = new Date();
      now.setMinutes(0, 0, 0);
      now.setHours(now.getHours() + 1);
      value = toLocalInput(now.toISOString());
    }
    var base = new Date(value);
    if (isNaN(base.getTime())) { base = new Date(); }
    var picked = editing ? repeatDays(event.repeat_weekdays) : [];
    var weekly = editing && !!event.repeat_weekly && picked.length > 0;
    var timeValue = pad(base.getHours()) + ':' + pad(base.getMinutes());

    /* 요일 칩 — 화면에는 월 … 일 순서, 값은 0=일 … 6=토 (DB 와 같습니다) */
    var chips = '';
    [1, 2, 3, 4, 5, 6, 0].forEach(function (d) {
      var on = picked.indexOf(d) !== -1;
      chips += '<button type="button" class="daychip' + (on ? ' is-on' : '') + '" data-day="' + d + '"' +
        ' aria-pressed="' + (on ? 'true' : 'false') + '">' + WEEKDAYS[d] + '</button>';
    });

    openModal(modalTitle(editing ? '문파컨텐츠 수정' : '문파컨텐츠 추가') +
      '<form class="form" id="event-form" novalidate style="margin-top:12px">' +
      '<label class="field"><span class="field__label">문파컨텐츠 이름</span>' +
      '<input class="field__input" type="text" id="event-title" maxlength="60" placeholder="예) 주간 보스 원정" value="' + esc(event ? event.title : '') + '"></label>' +
      '<div class="seg seg--repeat" role="tablist" aria-label="반복 설정" id="event-repeat">' +
      '<button type="button" class="seg__btn' + (weekly ? '' : ' is-active') + '" role="tab" aria-selected="' + (weekly ? 'false' : 'true') + '" id="event-repeat-off" data-repeat="off" aria-controls="event-once">한 번만</button>' +
      '<button type="button" class="seg__btn' + (weekly ? ' is-active' : '') + '" role="tab" aria-selected="' + (weekly ? 'true' : 'false') + '" id="event-repeat-on" data-repeat="on" aria-controls="event-weekly">매주 반복</button>' +
      '</div>' +
      '<label class="field" id="event-once"' + (weekly ? ' hidden' : '') + '><span class="field__label">날짜와 시간</span>' +
      '<input class="field__input" type="datetime-local" id="event-start" value="' + value + '"></label>' +
      '<div class="field" id="event-weekly"' + (weekly ? '' : ' hidden') + '>' +
      '<span class="field__label">반복할 요일 (여러 개 고를 수 있어요)</span>' +
      '<div class="daychips" id="event-days" role="group" aria-label="반복할 요일">' + chips + '</div>' +
      '<label class="field field--time"><span class="field__label">시작 시간</span>' +
      '<input class="field__input field__input--time" type="time" id="event-time" value="' + timeValue + '" step="300"></label>' +
      '</div>' +
      '<label class="field"><span class="field__label">모이는 곳</span>' +
      '<input class="field__input" type="text" id="event-place" maxlength="60" placeholder="예) 연못 입구 · 3구역" value="' + esc(event ? event.place : '') + '"></label>' +
      '<div class="form__row">' +
      '<label class="field"><span class="field__label">태그</span>' +
      '<input class="field__input" type="text" id="event-tag" maxlength="10" value="' + esc(event ? (event.tag || '모임') : '모임') + '"></label>' +
      '<label class="field"><span class="field__label">메모 (선택)</span>' +
      '<input class="field__input" type="text" id="event-note" maxlength="200" placeholder="예) 21:20까지 모여주세요" value="' + esc(event ? event.note : '') + '"></label>' +
      '</div>' +
      '<p class="form__error" id="event-error" role="alert" hidden></p>' +
      '<button type="submit" class="btn btn--primary">' + (editing ? '문파컨텐츠 고치기' : '문파컨텐츠 남기기') + '</button>' +
      '</form>');

    var form = $('#event-form');
    var errEl = $('#event-error');
    var onceBox = $('#event-once');
    var weeklyBox = $('#event-weekly');
    var mode = weekly ? 'on' : 'off';

    function pickedDays() {
      return $$('#event-days .daychip').filter(function (chip) {
        return chip.classList.contains('is-on');
      }).map(function (chip) { return Number(chip.getAttribute('data-day')); })
        .sort(function (a, b) { return a - b; });
    }

    function setMode(next) {
      if (next === mode) { return; }
      /* 한 번만 ↔ 매주 반복 — 고른 시간이 사라지지 않게 서로 넘겨 줍니다 */
      if (next === 'on') {
        var once = new Date($('#event-start').value);
        if (!isNaN(once.getTime())) {
          $('#event-time').value = pad(once.getHours()) + ':' + pad(once.getMinutes());
        }
        if (!pickedDays().length) { $('#event-time').value = $('#event-time').value || '21:00'; }
      } else {
        var parts = String($('#event-time').value || '').split(':');
        var hh = Number(parts[0]);
        var mm = Number(parts[1]);
        if (parts.length < 2 || isNaN(hh) || isNaN(mm)) { hh = 21; mm = 0; }
        var days = pickedDays();
        $('#event-start').value = toLocalInput(nextWeeklyFrom(days.length ? days : [1], hh, mm).toISOString());
      }
      mode = next;
      $$('#event-repeat [data-repeat]').forEach(function (btn) {
        var on = btn.getAttribute('data-repeat') === next;
        if (on) { btn.classList.add('is-active'); } else { btn.classList.remove('is-active'); }
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      onceBox.hidden = next === 'on';
      weeklyBox.hidden = next !== 'on';
      errEl.hidden = true;
    }

    $$('#event-repeat [data-repeat]').forEach(function (btn) {
      btn.addEventListener('click', function () { setMode(btn.getAttribute('data-repeat')); });
    });

    $$('#event-days .daychip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var on = chip.classList.toggle('is-on');
        chip.setAttribute('aria-pressed', on ? 'true' : 'false');
        errEl.hidden = true;
      });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var title = $('#event-title').value.trim();
      var weeklyOn = mode === 'on';
      var days = pickedDays();
      if (!title) {
        errEl.textContent = '문파컨텐츠 이름을 적어 주세요.';
        errEl.hidden = false;
        return;
      }
      var start = null;
      if (weeklyOn) {
        if (!days.length) {
          errEl.textContent = '매주 반복은 요일을 하나 이상 골라 주세요.';
          errEl.hidden = false;
          return;
        }
        var parts = String($('#event-time').value || '').split(':');
        var hh = Number(parts[0]);
        var mm = Number(parts[1]);
        if (parts.length < 2 || parts[0] === '' || parts[1] === '' || isNaN(hh) || isNaN(mm)) {
          errEl.textContent = '매주 반복할 시작 시간을 정해 주세요.';
          errEl.hidden = false;
          return;
        }
        start = nextWeeklyFrom(days, hh, mm);
      } else {
        var startRaw = $('#event-start').value;
        if (!startRaw) {
          errEl.textContent = '문파컨텐츠 이름과 날짜·시간을 정해 주세요.';
          errEl.hidden = false;
          return;
        }
        start = new Date(startRaw);
        if (isNaN(start.getTime())) {
          errEl.textContent = '날짜와 시간을 다시 확인해 주세요.';
          errEl.hidden = false;
          return;
        }
      }
      var btn = $('button[type="submit"]', form);
      btn.disabled = true;

      var payload = {
        title: title,
        startsAt: start.toISOString(),
        place: $('#event-place').value.trim(),
        tag: $('#event-tag').value.trim() || '모임',
        note: $('#event-note').value.trim(),
        repeatWeekly: weeklyOn,
        repeatWeekdays: weeklyOn ? days : []
      };

      if (!isLive()) {
        if (editing) {
          S.events = mapEvents(S.events.map(function (ev) {
            return ev.id === event.id ? eventFromPayload(payload, ev.id) : ev;
          }));
        } else {
          S.events = mapEvents(S.events.concat([eventFromPayload(payload, 'e' + Date.now())]));
        }
        closeModal();
        toast(editing ? '문파컨텐츠를 고쳤어요.' : '문파컨텐츠를 남겼어요.');
        renderHome();
        return;
      }

      S.eventPending = true;
      var job = editing ? DB.admin.updateEvent(event.id, payload) : DB.admin.createEvent(payload);
      job.then(function () {
        S.eventPending = false;
        closeModal();
        toast(editing ? '문파컨텐츠를 고쳤어요.' : '문파컨텐츠를 남겼어요.');
        return DB.listEvents().then(function (rows) { S.events = mapEvents(rows); });
      }).then(function () {
        renderHome();
      }).catch(function (err) {
        btn.disabled = false;
        errEl.textContent = editErrorHint(err);
        errEl.hidden = false;
      });
    });
  }

  function mapCoupons(rows) {
    return (rows || []).map(function (c) {
      return { id: c.id, code: c.code, title: c.title, reward: c.reward, expires_on: c.expires_on, tone: c.tone || 'lotus' };
    });
  }

  /** 쿠폰 만들기 · 수정 — coupon 을 넘기면 코드·유효기간이 채워진 수정 창이 열립니다 */
  function openCouponForm(coupon) {
    var editing = !!coupon;
    openModal(modalTitle(editing ? '쿠폰 수정' : '쿠폰 만들기') +
      '<form class="form" id="coupon-form" novalidate style="margin-top:12px">' +
      '<label class="field"><span class="field__label">쿠폰 코드</span>' +
      '<input class="field__input" type="text" id="coupon-code" maxlength="24" placeholder="한글·영문·숫자 3~24자 (예: 연꽃2026)" autocapitalize="characters" value="' + esc(coupon ? coupon.code : '') + '"></label>' +
      '<label class="field"><span class="field__label">유효기간 (선택 · 비우면 기한 없음)</span>' +
      '<input class="field__input" type="date" id="coupon-expires" value="' + esc(couponDateValue(coupon)) + '"></label>' +
      '<p class="form__error" id="coupon-error" role="alert" hidden></p>' +
      '<button type="submit" class="btn btn--primary">' + (editing ? '쿠폰 고치기' : '쿠폰 올리기') + '</button>' +
      '</form>');

    $('#coupon-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var code = $('#coupon-code').value.trim().toUpperCase();
      var expiresOn = $('#coupon-expires').value || null;
      var errEl = $('#coupon-error');
      if (!/^[가-힣A-Za-z0-9][가-힣A-Za-z0-9_-]{2,23}$/.test(code)) {
        errEl.textContent = '쿠폰 코드는 한글·영문·숫자·-·_ 3~24자로 정해 주세요.';
        errEl.hidden = false;
        return;
      }
      var btn = $('button[type="submit"]', this);
      btn.disabled = true;

      if (!isLive()) {
        S.coupons = S.coupons.map(function (c) {
          return c.id === coupon.id
            ? Object.assign({}, c, { code: code, expires_on: expiresOn, until: null })
            : c;
        });
        closeModal();
        toast('쿠폰을 고쳤어요.');
        renderHome();
        return;
      }

      var job = editing
        ? DB.updateCoupon(coupon.id, { code: code, expiresOn: expiresOn })
        : DB.admin.createCoupon({
          code: code,
          title: COUPON_BLANK,
          reward: COUPON_BLANK,
          expiresOn: expiresOn,
          tone: 'lotus'
        });

      job.then(function () {
        closeModal();
        toast(editing ? '쿠폰을 고쳤어요.' : '쿠폰을 올렸어요.');
        return DB.listCoupons().then(function (rows) { S.coupons = mapCoupons(rows); });
      }).then(function () {
        renderHome();
      }).catch(function (err) {
        btn.disabled = false;
        errEl.textContent = editErrorHint(err);
        errEl.hidden = false;
      });
    });
  }

  /* ============================================================
     공략 — 유튜브 영상
     ============================================================ */
  function youtubeId(value) {
    var text = String(value || '').trim();
    if (!text) { return null; }
    if (/^[A-Za-z0-9_-]{11}$/.test(text)) { return text; }
    var m = text.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/))([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  /** 공략 영상 추가 · 수정 — guide 를 넘기면 제목·주소가 채워진 수정 창이 열립니다 */
  function openGuideForm(guide) {
    var editing = !!guide;
    // 체험 모드의 예시 카드는 유튜브 주소가 없습니다 — 주소 없이 제목만 고칠 수 있게 둡니다.
    var sampleOnly = editing && !isLive() && !guide.youtube_url;
    openModal(modalTitle(editing ? '공략 수정' : '공략 영상 추가') +
      '<p class="lightbox__meta">유튜브 주소를 붙여 넣으면 썸네일과 함께 홈 <b>공략</b>에 2×2로 보여요.</p>' +
      '<form class="form" id="guide-form" novalidate style="margin-top:14px">' +
      '<label class="field"><span class="field__label">유튜브 주소</span>' +
      '<input class="field__input" type="text" id="guide-url" inputmode="url" autocomplete="off" placeholder="https://youtu.be/… 또는 youtube.com/watch?v=…" value="' + esc(guide ? (guide.youtube_url || '') : '') + '"></label>' +
      '<div class="guide-preview" id="guide-preview" hidden></div>' +
      '<label class="field"><span class="field__label">제목</span>' +
      '<input class="field__input" type="text" id="guide-title" maxlength="80" placeholder="예) 물그림자 2페이즈 물기둥 피하기" value="' + esc(guide ? guide.title : '') + '"></label>' +
      '<p class="form__error" id="guide-error" role="alert" hidden></p>' +
      '<button type="submit" class="btn btn--primary">' + (editing ? '공략 고치기' : '공략에 올리기') + '</button>' +
      '</form>');

    var urlInput = $('#guide-url');
    var preview = $('#guide-preview');

    var paint = function () {
      var vid = youtubeId(urlInput.value);
      if (!vid) {
        preview.hidden = true;
        preview.innerHTML = '';
        return;
      }
      preview.hidden = false;
      preview.innerHTML = '<span class="guide-preview__thumb">' +
        '<img src="' + esc('https://i.ytimg.com/vi/' + vid + '/hqdefault.jpg') + '" alt="" loading="lazy">' +
        '<span class="guide__play" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" focusable="false"><path d="M9 6.4 18.6 12 9 17.6z" fill="currentColor"/></svg></span></span>' +
        '<span class="guide-preview__text">영상 ID <b>' + esc(vid) + '</b><br>이 영상으로 올라가요</span>';
    };

    urlInput.addEventListener('input', paint);
    urlInput.addEventListener('paste', function () { window.setTimeout(paint, 0); });
    paint();

    $('#guide-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var title = $('#guide-title').value.trim();
      var url = urlInput.value.trim();
      var vid = youtubeId(url);
      var errEl = $('#guide-error');

      if (!vid && !sampleOnly) {
        errEl.textContent = '유튜브 주소를 확인해 주세요. youtu.be/… 또는 youtube.com/watch?v=… 를 붙여 넣어 주세요.';
        errEl.hidden = false;
        return;
      }
      if (!title) {
        errEl.textContent = '제목을 적어 주세요.';
        errEl.hidden = false;
        return;
      }
      errEl.hidden = true;

      var btn = $('button[type="submit"]', this);
      btn.disabled = true;

      if (!isLive()) {
        S.guides = S.guides.map(function (g) {
          if (g.id !== guide.id) { return g; }
          return Object.assign({}, g, {
            title: title,
            video_id: vid || null,
            youtube_url: vid ? 'https://www.youtube.com/watch?v=' + vid : null
          });
        });
        closeModal();
        toast('공략을 고쳤어요.');
        renderHome();
        return;
      }

      var job = editing ? DB.updateGuide(guide.id, title, url) : DB.createGuide(title, url);
      job.then(function () {
        closeModal();
        toast(editing ? '공략을 고쳤어요.' : '공략 영상을 올렸어요');
        clanCacheClear();
        return fetchGuides(true).then(function (rows) { S.guides = (rows || []).map(mapGuide); });
      }).then(function () {
        renderHome();
      }).catch(function (err) {
        btn.disabled = false;
        errEl.textContent = editErrorHint(err);
        errEl.hidden = false;
      });
    });
  }

  function confirmDeleteGuide(id) {
    var guide = S.guides.filter(function (g) { return g.id === id; })[0];
    confirmAction('공략을 지울까요?',
      (guide ? '“' + guide.title + '” 을(를) 홈 공략에서 내립니다. 영상 자체는 유튜브에 그대로 있어요.' : '홈 공략에서 내립니다.'),
      '공략 지우기',
      function () {
        return DB.deleteGuide(id).then(function () {
          clanCacheClear();
          S.guides = S.guides.filter(function (g) { return g.id !== id; });
          renderHome();
          toast('공략을 지웠어요.');
        });
      });
  }

  /* ============================================================
     문파원 자리비움 — 로그인한 문파원 누구나 등록 · 삭제는 운영진만
     ============================================================ */
  function reloadAbsences() {
    return DB.listAbsences().then(function (rows) {
      S.absences = (rows || []).map(mapAbsence);
    });
  }

  /** 자리비움 알리기 — 본인은 누구나, 다른 문파원 대신은 운영진(문주·부문주)만 */
  function absenceTargetOptions() {
    return S.members.filter(function (m) {
      return m && m.id && m.id !== myId() && m.status === 'active';
    });
  }

  function openAbsenceForm() {
    var today = dayKey(new Date());
    var proxyOk = canProxyAbsence();
    var targetHtml = '';

    if (proxyOk) {
      targetHtml =
        '<label class="field"><span class="field__label">대상 문파원</span>' +
        '<select class="field__input field__select" id="absence-target">' +
        '<option value="">나 (' + esc(myNick()) + ')</option>' +
        absenceTargetOptions().map(function (m) {
          return '<option value="' + esc(m.id) + '">' + esc(m.nickname) + '</option>';
        }).join('') +
        '<option value="__manual">직접 입력 (아직 사이트 미가입)</option>' +
        '</select>' +
        '<span class="field__hint">다른 문파원 대신 올리면 카드에 그 문파원 이름으로 보여요.</span></label>' +
        '<label class="field" id="absence-name-field" hidden><span class="field__label">대상 이름</span>' +
        '<input class="field__input" type="text" id="absence-target-name" maxlength="20" ' +
        'placeholder="예) 새벽이" autocomplete="off">' +
        '<span class="field__hint">아직 가입하지 않은 문파원은 이름을 직접 적어 주세요(2~20자).</span></label>';
    }

    openModal(modalTitle('자리비움 알리기') +
      '<form class="form" id="absence-form" novalidate style="margin-top:12px">' +
      targetHtml +
      '<div class="form__row">' +
      '<label class="field"><span class="field__label">시작일</span>' +
      '<input class="field__input" type="date" id="absence-start" min="' + today + '" value="' + today + '"></label>' +
      '<label class="field"><span class="field__label">종료일</span>' +
      '<input class="field__input" type="date" id="absence-end" min="' + today + '" value="' + today + '"></label>' +
      '</div>' +
      '<label class="field"><span class="field__label">이유</span>' +
      '<input class="field__input" type="text" id="absence-reason" maxlength="60" placeholder="예) 해외출장, 시험기간 등"></label>' +
      '<p class="form__error" id="absence-error" role="alert" hidden></p>' +
      '<button type="submit" class="btn btn--primary">자리비움 등록</button>' +
      '</form>');

    var targetSel = $('#absence-target');
    var nameField = $('#absence-name-field');
    if (targetSel && nameField) {
      targetSel.addEventListener('change', function () {
        var manual = targetSel.value === '__manual';
        nameField.hidden = !manual;
        if (manual) { $('#absence-target-name').focus(); }
        else { $('#absence-target-name').value = ''; }
      });
    }

    $('#absence-start').addEventListener('change', function () {
      var start = $('#absence-start').value || today;
      var end = $('#absence-end');
      end.min = start;
      if (!end.value || end.value < start) { end.value = start; }
    });

    $('#absence-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var start = $('#absence-start').value;
      var end = $('#absence-end').value;
      var reason = $('#absence-reason').value.trim();
      var errEl = $('#absence-error');
      var payload = { startDate: start, endDate: end, reason: reason };
      var targetName = '';

      if (!start || !end) {
        errEl.textContent = '시작일과 종료일을 정해 주세요.';
        errEl.hidden = false;
        return;
      }
      if (start < today) {
        errEl.textContent = '시작일은 오늘보다 빠를 수 없어요.';
        errEl.hidden = false;
        return;
      }
      if (end < start) {
        errEl.textContent = '종료일은 시작일과 같거나 뒤여야 해요.';
        errEl.hidden = false;
        return;
      }
      if (!reason || reason.length > 60) {
        errEl.textContent = '이유를 1~60자로 적어 주세요.';
        errEl.hidden = false;
        return;
      }

      if (targetSel) {
        if (targetSel.value === '__manual') {
          targetName = ($('#absence-target-name').value || '').trim();
          if (targetName.length < 2 || targetName.length > 20) {
            errEl.textContent = '대상 이름은 2~20자로 적어 주세요.';
            errEl.hidden = false;
            $('#absence-target-name').focus();
            return;
          }
          payload.targetName = targetName;
        } else if (targetSel.value) {
          payload.targetMemberId = targetSel.value;
        }
      }

      var btn = $('button[type="submit"]', this);
      btn.disabled = true;

      DB.createAbsence(payload).then(function () {
        closeModal();
        if (payload.targetName) { toast('“' + payload.targetName + '” 님의 자리비움을 대신 알렸어요.'); }
        else if (payload.targetMemberId) {
          var hit = S.members.filter(function (m) { return m.id === payload.targetMemberId; })[0];
          toast('“' + (hit ? hit.nickname : '문파원') + '” 님의 자리비움을 대신 알렸어요.');
        } else { toast('자리비움을 알렸어요.'); }
        return reloadAbsences();
      }).then(function () {
        /* v961: 홈(일반)은 홈을, 미리보기 문파원 화면은 문파원 화면을 다시 그립니다 */
        refreshAbsenceViews();
      }).catch(function (err) {
        btn.disabled = false;
        var msg = errorMessage(err);
        // 아직 v4 마이그레이션 전인 서버라면(대리 등록 인자를 모름) 알아보기 쉽게 알려 줍니다
        if ((payload.targetName || payload.targetMemberId) &&
            (String(err && err.code) === 'PGRST202' || msg.indexOf('Could not find') !== -1)) {
          msg = '지금은 내 자리비움만 등록할 수 있어요. 서버에 v4 마이그레이션(supabase/migration-v4.sql)을 먼저 적용해 주세요.';
        }
        errEl.textContent = msg;
        errEl.hidden = false;
      });
    });
  }

  function confirmDeleteAbsence(id) {
    var item = S.absences.filter(function (a) { return a.id === id; })[0];
    /* v961: 미리보기(html.ui2)에서는 자리비움이 문파원 화면 안에 있습니다 */
    var where = S.ui2 ? '문파원 화면' : '홈';
    confirmAction('자리비움을 지울까요?',
      (item
        ? '“' + item.nickname + '” 님의 자리비움(' + shortDate(item.start_date) + ' ~ ' + shortDate(item.end_date) + ')을 ' + where + '에서 내립니다.'
        : where + '에서 내립니다.'),
      '지우기',
      function () {
        return DB.deleteAbsence(id).then(function () {
          S.absences = S.absences.filter(function (a) { return a.id !== id; });
          refreshAbsenceViews();
          toast('자리비움을 지웠어요.');
        });
      });
  }

  /* ============================================================
     관리자: 초대 코드
     ============================================================ */
  function openInviteModal() {
    openModal(modalTitle('문파 관리') + '<p class="lightbox__meta">초대 코드를 불러오는 중이에요…</p>');

    DB.admin.getSettings().then(function (settings) {
      S.adminSettings = settings;
      var updated = settings.invite_code_updated_at ? dateLabel(settings.invite_code_updated_at) : '';
      openModal(modalTitle('문파 관리') +
        '<div class="privacy" style="margin-top:0">' +
        '<p><b>' + esc(settings.clan_name) + '</b> · 정원 ' + fmtNum(settings.member_capacity) + '명</p>' +
        '<p>문파원 ' + fmtNum(settings.member_count) + '명 · 내보냄 ' + fmtNum(settings.kicked_count) + '명 · 차단 ' + fmtNum(settings.banned_count) + '명</p>' +
        '</div>' +
        '<div class="invite">' +
        '<span class="invite__label">지금 초대 코드</span>' +
        '<div class="invite__code"><b id="invite-code-text">' + esc(settings.invite_code) + '</b>' +
        '<button type="button" class="coupon__copy" id="invite-copy">복사</button></div>' +
        (updated ? '<p class="invite__meta">' + esc(updated) + '에 바뀌었어요. 대소문자 구분 없이 입력해도 됩니다.</p>' : '<p class="invite__meta">대소문자 구분 없이 입력해도 됩니다.</p>') +
        '</div>' +
        '<form class="form" id="invite-form" novalidate style="margin-top:14px">' +
        '<label class="field"><span class="field__label">새 초대 코드</span>' +
        '<input class="field__input" type="text" id="invite-new" maxlength="20" placeholder="한글·영문·숫자 4~20자" autocapitalize="characters"></label>' +
        '<p class="form__error" id="invite-error" role="alert" hidden></p>' +
        '<button type="submit" class="btn btn--primary">초대 코드 바꾸기</button>' +
        '</form>' +
        '<p class="section__note">코드를 바꾸면 이전 코드로는 가입할 수 없어요. 이미 들어온 문파원은 그대로 남습니다.</p>');

      var copyBtn = $('#invite-copy');
      copyBtn.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(settings.invite_code).then(function () {
            toast('초대 코드를 복사했어요: ' + settings.invite_code);
          }, function () { fallbackCopy(settings.invite_code, function () { toast('초대 코드: ' + settings.invite_code); }); });
        } else {
          fallbackCopy(settings.invite_code, function () { toast('초대 코드: ' + settings.invite_code); });
        }
      });

      $('#invite-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var next = $('#invite-new').value.trim();
        var errEl = $('#invite-error');
        if (next.length < 4 || next.length > 20) {
          errEl.textContent = '초대 코드는 4~20자로 정해 주세요.';
          errEl.hidden = false;
          return;
        }
        var btn = $('button[type="submit"]', this);
        btn.disabled = true;
        DB.admin.updateInviteCode(next).then(function (res) {
          toast('초대 코드를 ' + res.invite_code + ' 로 바꿨어요.');
          var text = $('#invite-code-text');
          if (text) { text.textContent = res.invite_code; }
          $('#invite-new').value = '';
          btn.disabled = false;
        }).catch(function (err) {
          btn.disabled = false;
          errEl.textContent = errorMessage(err);
          errEl.hidden = false;
        });
      });
    }).catch(function (err) {
      openModal(modalTitle('문파 관리') +
        '<p class="lightbox__meta">' + esc(errorMessage(err)) + '</p>' +
        '<div class="lightbox__actions"><button type="button" class="btn btn--ghost" data-close="1">닫기</button></div>');
    });
  }

  /* ============================================================
     문주 도구: 전체 데이터 백업 (JSON)
     ------------------------------------------------------------
     · 내정보 → 문주 도구 → “📦 전체 데이터 백업 받기 (JSON)” — 문주에게만 보입니다.
       (체험 모드에서는 예시 데이터로 같은 버튼을 눌러 볼 수 있어요)
     · 화면 목록은 최근 30건까지만 읽지만, 백업은 공지 · 문파컨텐츠 전체와
       채팅 · 앨범을 p_before 로 끝까지 나눠 받아 모읍니다 — 지금 있는 조회 API 만 씁니다.
       (SQL 마이그레이션 없음 · 사용자가 실행할 것 없음)
     · PIN 해시 같은 인증 비밀값은 서버가 내려주지도 않고, 혹시 섞여 와도 withoutSecrets 가 지웁니다.
     ============================================================ */
  var BACKUP_KEY = 'lastBackup';
  var BACKUP_APP = '연못';
  var BACKUP_VERSION = '0.3';
  var BACKUP_CHAT_PAGE = 100;    // list_chat_messages 한 번에 받는 상한
  var BACKUP_ALBUM_PAGE = 30;    // list_album_posts 한 번에 받는 상한
  var BACKUP_MAX_PAGES = 40;     // 안전장치 — 채팅 4,000줄 · 앨범 1,200장까지
  var BACKUP_SECRET_KEY = /^(pin|pin_hash|pin_salt|hashed_pin|password|passwd|pwd|secret|token|api_key|.*_hash|.*_token|.*_secret)$/i;

  /** 백업에 담지 않을 열쇠 — 인증 비밀값(pin · hash · token …)은 모양이 어떻든 지웁니다. */
  function withoutSecrets(value) {
    if (Object.prototype.toString.call(value) === '[object Array]') {
      return value.map(withoutSecrets);
    }
    if (value && typeof value === 'object') {
      var out = {};
      Object.keys(value).forEach(function (key) {
        if (BACKUP_SECRET_KEY.test(key)) { return; }
        out[key] = withoutSecrets(value[key]);
      });
      return out;
    }
    return value;
  }

  function backupBytes(size) {
    if (!size) { return '0KB'; }
    if (size < 1024 * 1024) { return Math.max(1, Math.round(size / 1024)) + 'KB'; }
    return (size / (1024 * 1024)).toFixed(1) + 'MB';
  }

  function backupFileName() {
    return 'yeonmot-backup-' + dayKey(new Date()) + '.json';
  }

  function backupSummary(data) {
    return {
      members: data.members.length,
      notices: data.notices.length,
      events: data.events.length,
      coupons: data.coupons.length,
      guides: data.guides.length,
      absences: data.absences.length,
      album: data.album.length,
      album_images: data.album.filter(function (p) { return !!p.image; }).length,
      chat: data.chat.length
    };
  }

  /** 마지막 백업 시각 + 복구 안내 한 줄 */
  function backupNoteHtml() {
    var last = store.get(BACKUP_KEY, null);
    var when = last && last.at ? (dateLabel(last.at) + ' ' + timeLabel(last.at)) : '';
    var head = when
      ? '<b>마지막 백업:</b> ' + esc(when) + ' · ' + esc(backupBytes(last.bytes)) +
        (last.file ? ' <span class="backup__file">' + esc(last.file) + '</span>' : '') + '<br>'
      : '아직 백업 파일을 만든 적이 없어요.<br>';
    return '<p class="backup__note" id="backup-note">' + head +
      '새 프로젝트에서 복구할 때 이 파일을 사용해요.</p>';
  }

  function backupRowHtml(desc) {
    return '<button type="button" class="row row--action" id="admin-backup-row">' +
      '<span class="row__icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="M4 8.5h16v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path d="M3.4 4.5h17.2v4H3.4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path d="M12 11v5.4M9.9 14.2l2.1 2.2 2.1-2.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg></span>' +
      '<span class="row__text"><span class="row__label">📦 전체 데이터 백업 받기 (JSON)</span>' +
      '<span class="row__desc">' + esc(desc) + '</span></span>' +
      '<span class="row__chevron" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" focusable="false">' +
      '<path d="M12 5v9M9 11.6l3 3 3-3M5 18.5h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg></span>' +
      '</button>' + backupNoteHtml();
  }

  /** p_before 로 나눠 받기 — 짧은 쪽이 오거나 새 항목이 없으면(서버가 커서를 무시해도) 멈춥니다. */
  function pageThrough(fetchPage, pageSize, cursorOf, keyOf) {
    var rows = [];
    var seen = {};
    var before = null;
    var pages = 0;

    function step() {
      return fetchPage(pageSize, before).then(function (page) {
        var list = page || [];
        var fresh = list.filter(function (row) {
          var key = String(keyOf(row));
          if (seen[key]) { return false; }
          seen[key] = true;
          return true;
        });
        if (!fresh.length) { return { rows: rows, truncated: false }; }
        rows = rows.concat(fresh);
        pages += 1;
        var next = cursorOf(fresh);
        if (next === null || next === undefined || next === before || list.length < pageSize) {
          return { rows: rows, truncated: false };
        }
        if (pages >= BACKUP_MAX_PAGES) { return { rows: rows, truncated: true }; }
        before = next;
        return step();
      });
    }
    return step();
  }

  /** 앨범 사진은 글과 따로 받아 data URL 그대로 담습니다 — 복구할 때 사진까지 살아나도록. */
  function fillAlbumImages(items) {
    var failed = 0;
    function step(i) {
      if (i >= items.length) { return Promise.resolve(failed); }
      return DB.albumImage(items[i].id).then(function (res) {
        items[i].image = (res && res.data_url) || null;
        if (res && res.mime) { items[i].image_mime = res.mime; }
      }, function () {
        items[i].image = null;
        failed += 1;
      }).then(function () { return step(i + 1); });
    }
    return step(0);
  }

  function collectTrialBackup() {
    return {
      settings: S.clan ? {
        clan_name: S.clan.name,
        clan_motto: S.clan.motto,
        member_capacity: S.clan.capacity,
        member_count: S.clan.member_count,
        level: S.clan.level,
        mode: 'trial'
      } : null,
      members: S.members.map(function (m) {
        return {
          id: m.id, nickname: m.nickname, role: m.role, level: m.level,
          status: m.status, joined_at: m.joined_at || null, avatar: m.avatar || null
        };
      }),
      notices: S.notices.map(function (n) {
        return {
          id: n.id, title: n.title, body: n.body, tag: n.tag,
          pinned: !!n.pinned, author: n.author, created_at: n.created_at
        };
      }),
      events: S.events.map(function (ev) {
        return {
          id: ev.id, title: ev.title, place: ev.place, tag: ev.tag, note: ev.note,
          starts_at: ev.starts_at, ends_at: ev.ends_at || null,
          repeat_weekly: !!ev.repeat_weekly, repeat_weekdays: ev.repeat_weekdays || []
        };
      }),
      coupons: S.coupons.map(function (c) {
        return {
          id: c.id, code: c.code, title: c.title, reward: c.reward,
          expires_on: c.expires_on || c.until || null, tone: c.tone || null
        };
      }),
      guides: S.guides.map(function (g) {
        return {
          id: g.id, title: g.title, youtube_url: g.youtube_url || null,
          video_id: g.video_id || null, kind: g.kind || null, created_at: g.created_at || null
        };
      }),
      absences: S.absences.map(function (a) {
        return {
          id: a.id, member_id: a.member_id || null, nickname: a.nickname,
          target_name: a.target_name || null, is_proxy: !!a.is_proxy,
          start_date: a.start_date, end_date: a.end_date, reason: a.reason
        };
      }),
      album: S.album.map(function (a) {
        return {
          id: a.id, title: a.title, caption: a.caption, author: a.author,
          kind: a.kind || null, likes: a.likes || 0, created_at: a.created_at, image: null
        };
      }),
      chat: S.chat.map(function (m) {
        return {
          id: m.id, nickname: m.nickname, kind: m.kind, body: m.body, created_at: m.created_at
        };
      })
    };
  }

  function collectLiveBackup() {
    var data = {
      settings: null, members: [], notices: [], events: [],
      coupons: [], guides: [], absences: [], album: [], chat: []
    };

    return Promise.all([
      DB.admin.getSettings().then(function (settings) {
        /* 초대 코드는 빼고 챙깁니다 — 문파에 드는 사람을 정하는 인증값이라
         * 파일이 남에게 돌아가면 막을 수 없습니다. 복구할 때는 새 코드를 정하면 됩니다. */
        data.settings = settings ? {
          clan_name: settings.clan_name,
          clan_motto: settings.clan_motto,
          member_capacity: settings.member_capacity,
          member_count: settings.member_count,
          kicked_count: settings.kicked_count,
          banned_count: settings.banned_count
        } : null;
      }),
      DB.admin.listMembers().then(function (rows) { data.members = rows || []; }),
      DB.backup.notices().then(function (rows) { data.notices = rows || []; }),
      DB.backup.events().then(function (rows) { data.events = rows || []; }),
      DB.listCoupons().then(function (rows) { data.coupons = rows || []; }),
      fetchGuides(true).then(function (rows) { data.guides = rows || []; }),
      DB.listAbsences().then(function (rows) { data.absences = rows || []; })
    ]).then(function () {
      return Promise.all([
        pageThrough(function (limit, before) { return DB.listChat(limit, before); }, BACKUP_CHAT_PAGE,
          function (list) {
            var ids = list.map(function (m) { return Number(m.id); })
              .filter(function (n) { return !isNaN(n); });
            return ids.length ? Math.min.apply(null, ids) : null;
          },
          function (m) { return m.id; }),
        pageThrough(function (limit, before) { return DB.listAlbum(limit, before); }, BACKUP_ALBUM_PAGE,
          function (list) { return list.length ? list[list.length - 1].created_at : null; },
          function (p) { return p.id; })
      ]);
    }).then(function (paged) {
      data.chat = paged[0].rows.sort(function (a, b) { return Number(a.id) - Number(b.id); });
      data.album = paged[1].rows;
      return fillAlbumImages(data.album).then(function (failed) {
        return {
          data: data,
          note: failed ? '사진 ' + failed + '장은 서버에서 받지 못해 빈 채로 담았어요.' : ''
        };
      });
    });
  }

  function collectBackup() {
    return isLive() ? collectLiveBackup() : Promise.resolve({ data: collectTrialBackup(), note: '' });
  }

  /** Blob → 파일 내려받기 (다운로드 폴더로 바로 저장) */
  function downloadFile(name, text) {
    var blob = new window.Blob([text], { type: 'application/json;charset=utf-8' });
    var url = window.URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(function () {
      if (link.parentNode) { link.parentNode.removeChild(link); }
      window.URL.revokeObjectURL(url);
    }, 4000);
    return blob.size;
  }

  function saveBackup() {
    var btn = $('#admin-backup-row');
    if (!btn || btn.getAttribute('aria-busy') === 'true') { return; }
    var label = btn.querySelector('.row__label');
    var original = label ? label.textContent : '';
    btn.setAttribute('aria-busy', 'true');
    btn.setAttribute('disabled', 'disabled');
    if (label) { label.textContent = '백업 파일을 모으는 중…'; }

    collectBackup().then(function (result) {
      var payload = {
        exported_at: new Date().toISOString(),
        app: BACKUP_APP,
        version: BACKUP_VERSION,
        summary: backupSummary(result.data),
        data: withoutSecrets(result.data)
      };
      var name = backupFileName();
      var size = downloadFile(name, JSON.stringify(payload, null, 2));
      store.set(BACKUP_KEY, { at: payload.exported_at, file: name, bytes: size, summary: payload.summary });

      var note = $('#backup-note');
      if (note) { note.outerHTML = backupNoteHtml(); }

      var s = payload.summary;
      toast('백업 파일을 저장했어요 (공지 ' + fmtNum(s.notices) + '건 · 문파컨텐츠 ' + fmtNum(s.events) +
        '건 · 도술공유 ' + fmtNum(s.album) + '장 · 채팅 ' + fmtNum(s.chat) + '줄)');
      if (result.note) { window.setTimeout(function () { toast(result.note); }, 3000); }
    }).catch(function (err) {
      toast('백업 파일을 만들지 못했어요. ' + errorMessage(err));
    }).then(function () {
      btn.removeAttribute('aria-busy');
      btn.removeAttribute('disabled');
      if (label) { label.textContent = original; }
    });
  }

  /* ============================================================
     내정보
     ============================================================ */
  function renderMe() {
    if (!S.me && !S.user) { return; }
    var settings = store.get('settings', { theme: 'pond', notify: true });
    var name = S.me ? S.me.nickname : (S.user ? S.user.nick : '연못손님');
    var guest = !isLive();
    var roleLabel = S.me ? (ROLE_LABEL[S.me.role] || '문파원') : '체험';
    var roleClass = S.me ? (ROLE_CLASS[S.me.role] || '') : 'role--elite';
    var since = S.me && S.me.joined_at ? S.me.joined_at : (S.user ? S.user.since : new Date().toISOString());
    var sinceText = dateLabel(since);
    var wave = (S.me && S.me.wave) || { today_done: false, streak: 0, total: 0 };
    var level = S.me && S.me.level ? S.me.level : 0;
    var admin = isAdmin();

    var html = '<header class="screen__head">' +
      '<h2 class="screen__title">나의 연못</h2>' +
      '<p class="screen__sub">' + (guest ? '체험 모드로 둘러보고 있어요' : '닉네임과 문파 생활을 이곳에서 확인해요') + '</p>' +
      '</header>';

    /* 프로필 그림 — 한지 수채화 9종 · 동화 일러스트 9종 · 내 사진 · 기본 글자 */
    var currentAvatar = myAvatarValue();
    var presetNow = presetName(currentAvatar);
    var cuteNow = presetNow ? null : cuteKindHint(currentAvatar);
    var shownKind = presetNow || cuteNow;
    var photoNow = isImageAvatar(currentAvatar) && !cuteNow;
    var shownStyle = shownKind ? avatarKindStyle(shownKind) : null;
    if (!AVATAR_OPEN) { AVATAR_STYLE = shownStyle || 'water'; }
    else if (AVATAR_STYLE !== 'water' && AVATAR_STYLE !== 'cute') { AVATAR_STYLE = shownStyle || 'water'; }
    var shownTitle = shownKind ? (AVATAR_STYLES[avatarKindStyle(shownKind)].label + ' · ' + avatarKindLabel(shownKind)) : null;

    html += '<section class="profile">' +
      '<div class="profile__top">' +
      avatarSpan('profile__avatar', name, myAvatarValue()) +
      '<div><div class="profile__name"><strong>' + esc(name) + '</strong>' +
      '<span class="role ' + roleClass + '">' + esc(roleLabel) + '</span></div>' +
      '<p class="profile__now" id="avatar-now">' + (shownTitle ? esc(shownTitle) : photoNow ? '내 사진' : '기본 글자') + '</p>' +
      /* v700 (준형님 12/18): 줄이 바뀔 때 가운데점이 줄 끝에 홀로 남지 않게, 구분점을 다음 항목 앞에 붙입니다. */
      '<p class="profile__meta"><span>' + (guest ? '둘러보는 중' : '연못 문파원') + '</span><span class="pm">' + esc(sinceText) + '부터</span>' +
      (myPno() ? '<span class="pm profile__no">핀볼 번호 ' + myPno() + '번</span>' : '') + '</p>' +
      '</div>' +
      '<button type="button" class="btn btn--ghost btn--small avatar-card__edit" id="avatar-edit" aria-expanded="' + (AVATAR_OPEN ? 'true' : 'false') + '" aria-controls="avatar-body">' + (AVATAR_OPEN ? '접기' : '프로필 수정') + '</button></div>' +
      '<div class="avatar-card' + (AVATAR_OPEN ? ' is-open' : '') + '" id="avatar-card">' +
      '<div class="avatar-card__body" id="avatar-body"' + (AVATAR_OPEN ? '' : ' hidden') + '>' +
      '<div class="avatar-styles" role="tablist" aria-label="프로필 그림 스타일">' +
      ['water', 'cute'].map(function (st) {
        return '<button type="button" class="avatar-style" role="tab" data-avatar-style="' + st + '" aria-selected="false">' +
          AVATAR_STYLES[st].emoji + ' ' + AVATAR_STYLES[st].label + '</button>';
      }).join('') +
      '</div>' +
      '<div class="avatar-presets" id="avatar-presets" role="group" aria-label="연못 그림 고르기"></div>' +
      '<div class="avatar-actions">' +
      '<button type="button" class="btn btn--ghost btn--small" id="avatar-upload">내 사진 올리기</button>' +
      '<button type="button" class="btn btn--quiet btn--small" id="avatar-reset"' + (currentAvatar ? '' : ' disabled') + '>기본 글자로</button>' +
      '<input type="file" id="avatar-file" accept="image/*" hidden aria-label="프로필 사진 고르기">' +
      '</div>' +
      '<p class="section__note" id="avatar-note">사진은 가운데를 정사각형으로 잘라 128×128 · 10~25KB 로 줄여서 올라가요.</p>' +
      '</div>' +
      '</div>' +
      '<div class="profile__level">' +
      '<div class="profile__level-head"><span>오늘의 물결 <b>' + (wave.today_done ? '남겼어요' : '아직이에요') + '</b></span>' +
      '<span>' + (wave.streak ? wave.streak + '일 연속 · ' : '') + '모두 ' + fmtNum(wave.total) + '번</span></div>' +
      '<div class="progress"><div class="progress__bar" style="width:' + Math.min(100, Math.max(4, (wave.total || 0) * 4)) + '%"></div></div>' +
      '<p class="profile__hint">연못 등급 Lv.' + (level || '–') + '</p>' +
      '</div></section>';

    if (canSeePoints()) {
      html += '<section class="menu-card points-card" id="points-card"><h3 class="menu-card__title">내 포인트</h3>' +
        '<p class="points-card__bal"><b data-points>–</b></p>' +
        '<p class="points-card__title" data-points-title>포인트 내역</p>' +
        '<ul class="points-card__list" data-points-list></ul></section>';
    }



    if (isLive() && (myRole() === 'admin' || myRole() === 'officer' || myRole() === 'ai_admin')) {
      html += '<div class="menu-card"><h3 class="menu-card__title">운영진</h3>' +
        '<button type="button" class="row row--action" id="staff-page-row"><span class="row__icon" aria-hidden="true">🛡️</span>' +
        '<span class="row__text"><span class="row__label">운영진 전용 관리</span>' +
        '<span class="row__desc">' + (myRole() === 'ai_admin' ? '주간보고 · 참석 현황 보기' : '컨텐츠 참여 현황 · 포인트 수동 지급') + '</span></span></button></div>';
    }
    if (admin) {
      html += '<div class="menu-card">' +
        '<h3 class="menu-card__title">문주 도구</h3>' +
        '<button type="button" class="row row--action" id="admin-invite-row">' +
        '<span class="row__icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15.5 8.5a4 4 0 1 0-5.6 5.7l-2 2H5v2H3v2h4l2.4-2.4a4 4 0 0 0 5.5-5.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
        '<span class="row__text"><span class="row__label">초대 코드 확인 · 변경</span>' +
        '<span class="row__desc">새 문파원을 들일 때 알려 줄 코드예요</span></span>' +
        '<span class="row__chevron" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" focusable="false"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
        '</button>' +
        '<div class="row"><span class="row__icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="9" cy="9" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4 19c0-3 2.5-4.6 5.5-4.6S15 16 15 19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M18 8v6M15 11h6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></span>' +
        '<span class="row__text"><span class="row__label">지금 문파원 ' + fmtNum(S.clan ? S.clan.member_count : 0) + '명</span>' +
        '<span class="row__desc">문파원 탭에서 직위 · 내보내기 · 차단을 할 수 있어요</span></span></div>' +
        backupRowHtml('공지 · 문파컨텐츠 · 쿠폰 · 공략 · 자리비움 · 도술공유 · 채팅 · 문파 설정을 한 파일로') +
        '</div>';
    } else if (guest) {
      /* 체험 모드 — 같은 버튼을 예시 데이터로 눌러 볼 수 있습니다 (서버로 가지 않아요) */
      html += '<div class="menu-card">' +
        '<h3 class="menu-card__title">데이터 백업</h3>' +
        backupRowHtml('체험 데이터로 만드는 예시 파일이에요 (이 기기에서만)') +
        '</div>';
    }

    /* 🔗 외부 체험 링크 — 문주·운영진(그리고 체험 모드)만 */
    if (canManageGuestLinks()) { html += guestLinksCardHtml(); }

    html += '<div class="menu-card" id="install-card">' + installCardHtml() + '</div>';

    /* ! 게임 밖 알림 (연못 알리미) — 아이폰 홈 화면 앱에서 켭니다. 안드로이드는 알림 앱(APK)에서 켜요 */
    if (isLive() && S.me && window.YM_PUSH) { html += pushCardHtml(); }

    html += '<div class="menu-card">' +
      '<h3 class="menu-card__title">화면과 알림</h3>' +
      '<div class="row">' +
      '<span class="row__icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 14.5A2.5 2.5 0 0 1 17.5 12V9a5.5 5.5 0 1 0-11 0v3A2.5 2.5 0 0 1 4 14.5 1.5 1.5 0 0 0 4 17.5h3a5 5 0 0 0 10 0h3a1.5 1.5 0 0 0 0-3z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg></span>' +
      '<span class="row__text"><span class="row__label">달빛 모드</span><span class="row__desc">연못을 조금 더 푸른 밤빛으로</span></span>' +
      '<button type="button" class="switch" id="theme-switch" role="switch" aria-checked="' + (settings.theme === 'moon') + '" aria-pressed="' + (settings.theme === 'moon') + '" aria-label="달빛 모드"></button>' +
      '</div>' +
      '<div class="row">' +
      '<span class="row__icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 4v2M12 18v2M4 12h2M18 12h2M6.4 6.4l1.4 1.4M16.2 16.2l1.4 1.4M17.6 6.4l-1.4 1.4M7.8 16.2l-1.4 1.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></span>' +
      '<span class="row__text"><span class="row__label">새 소식 알림</span><span class="row__desc">공지와 원정 시간을 알려드려요</span></span>' +
      '<button type="button" class="switch" id="notify-switch" role="switch" aria-checked="' + (settings.notify !== false) + '" aria-pressed="' + (settings.notify !== false) + '" aria-label="새 소식 알림"></button>' +
      '</div>' +
      '<button type="button" class="row row--action" id="rules-row">' +
      '<span class="row__icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 4h9l4 4v12H6z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9 9h6M9 12.5h6M9 16h4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity=".75"/></svg></span>' +
      '<span class="row__text"><span class="row__label">문파 생활 안내</span><span class="row__desc">서로의 속도를 존중하는 몇 가지 약속</span></span>' +
      '<span class="row__chevron" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" focusable="false"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
      '</button>' +
      /* v968: 미리보기(html.ui2) 설정 화면에서도 「연못 소개 · 개인정보 안내」 팝업을 열 수 있게 */
      (S.ui2 ? '<button type="button" class="row row--action" id="about-row">' +
        '<span class="row__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" focusable="false"><path d="M12 21c0-6 2.5-12 8-16 .5 6-2 14-8 16z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 21C11 15 8 10 4 7c-.5 6 2 12 8 14z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" opacity=".7"/></svg></span>' +
        '<span class="row__text"><span class="row__label">연못 소개 · 개인정보 안내</span><span class="row__desc">이 연못이 어떤 공간이고 무엇을 받지 않는지</span></span>' +
        '<span class="row__chevron" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" focusable="false"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
      '</button>' : '') +
      '</div>';

    html += '<div class="privacy"><strong>개인정보를 모으지 않아요</strong>' +
      (isLive()
        ? '<p>닉네임과 PIN 만 문파 서버에 보내요. 이름 · 전화번호 · 이메일 · 주소는 받지 않습니다.</p>' +
          '<p>PIN 은 되돌릴 수 없는 암호(해시)로만 저장되고, 로그인 확인에만 쓰여요. 다섯 번 틀리면 잠시 잠깁니다.</p>' +
          '<p>중복 가입 확인용으로 복원 불가능한 접속 식별값만 저장하며 실제 IP는 보관하지 않습니다.</p>' +
          '<p>화면 설정 같은 기기 기록은 이 기기의 저장 공간에만 남아요.</p>'
        : '<p>체험 모드에서는 닉네임과 기록이 이 기기의 저장 공간에만 남고 서버로 보내지 않아요.</p>' +
          '<p>PIN 은 확인용으로만 쓰고 어디에도 저장하지 않습니다.</p>') +
      '</div>';

    html += '<div class="me-actions">' +
      '<button type="button" class="btn btn--quiet" id="logout-btn">로그아웃</button>' +
      '<button type="button" class="btn btn--quiet" id="reset-btn">기록 지우기</button>' +
      '</div>';

    html += '<p class="version">연못 · ' + APP_BUILD_VER + (isLive() ? ' · 실제 문파' : ' · 체험') + '</p>';

    $('#me-body').innerHTML = html;
    paintPoints(); loadPoints();

    var staffRow = $('#staff-page-row');
    if (staffRow) { staffRow.addEventListener('click', function () { switchTab('admin'); }); }
    var inviteRow = $('#admin-invite-row');
    if (inviteRow) { inviteRow.addEventListener('click', openInviteModal); }

    var backupRow = $('#admin-backup-row');
    if (backupRow) { backupRow.addEventListener('click', saveBackup); }

    if (canManageGuestLinks()) { bindGuestLinksCard(); }

    bindAvatarCard();

    $('#theme-switch').addEventListener('click', function () {
      var on = this.getAttribute('aria-pressed') !== 'true';
      this.setAttribute('aria-pressed', String(on));
      this.setAttribute('aria-checked', String(on));
      document.documentElement.setAttribute('data-theme', on ? 'moon' : 'pond');
      settings.theme = on ? 'moon' : 'pond';
      store.set('settings', settings);
      toast(on ? '달빛 모드로 바꿨어요 🌙' : '연못 모드로 돌아왔어요 🌿');
    });

    $('#notify-switch').addEventListener('click', function () {
      var on = this.getAttribute('aria-pressed') !== 'true';
      this.setAttribute('aria-pressed', String(on));
      this.setAttribute('aria-checked', String(on));
      settings.notify = on;
      store.set('settings', settings);
      toast(on ? '알림을 켜 둘게요' : '알림을 꺼 두었어요');
    });

    $('#rules-row').addEventListener('click', showRules);
    var aboutRow = $('#about-row');
    if (aboutRow) { aboutRow.addEventListener('click', openAboutModal); }
    bindInstallRow();
    bindPushCard();

    $('#logout-btn').addEventListener('click', function () {
      openModal(modalTitle('연못을 잠시 떠날까요?') +
        '<p class="lightbox__meta">' + (isLive()
          ? '이 기기에서만 로그아웃돼요. 다시 닉네임과 PIN 으로 들어올 수 있습니다.'
          : '언제든 다시 돌아오실 수 있어요.') + '</p>' +
        '<div class="lightbox__actions">' +
        '<button type="button" class="btn btn--primary" id="confirm-logout">로그아웃</button>' +
        '<button type="button" class="btn btn--ghost" data-close="1">머무르기</button>' +
        '</div>');
      $('#confirm-logout').addEventListener('click', logout);
    });

    $('#reset-btn').addEventListener('click', function () {
      openModal(modalTitle('이 기기의 기록을 지울까요?') +
        '<p class="lightbox__meta">' + (isLive()
          ? '이 기기에서 로그아웃되고 화면 설정도 지워집니다. 문파에 남긴 글과 사진은 그대로 있어요.'
          : '대화, 출석, 좋아요, 닉네임이 모두 지워집니다. 되돌릴 수 없어요.') + '</p>' +
        '<div class="lightbox__actions">' +
        '<button type="button" class="btn btn--primary" id="confirm-reset">모두 지우기</button>' +
        '<button type="button" class="btn btn--ghost" data-close="1">그대로 두기</button>' +
        '</div>');
      $('#confirm-reset').addEventListener('click', function () {
        try {
          Object.keys(window.localStorage).forEach(function (key) {
            if (key.indexOf('ym.') === 0) { window.localStorage.removeItem(key); }
          });
        } catch (e) { /* noop */ }
        closeModal();
        if (isLive()) { DB.stopRealtime(); }
        S.chat = [];
        S.likes = {};
        S.attendance = null;
        S.user = null;
        S.me = null;
        S.clan = null;
        S.ready = false;
        S.mode = 'trial';
        document.documentElement.removeAttribute('data-theme');
        showAuth();
        toast('이 기기의 기록을 지웠어요.');
      });
    });
  }

  /* ============================================================
     프로필 그림 바꾸기
     ============================================================ */
  function setAvatarLocal(value) {
    if (S.me) { S.me.avatar = value; }
    if (S.user) { S.user.avatar = value; }
    S.members.forEach(function (m) { if (m.me) { m.avatar = value; } });
  }

  function refreshAvatarViews() {
    if (S.noticeRows) { S.notices = (S.noticeRows || []).map(mapNotice); }
    renderHome();
    renderChat();
    renderAlbum();
    renderMembers();
    renderMe();
  }

  function isCutePresetValue(value) {
    var kind = presetName(value);
    return !!kind && avatarKindStyle(kind) === 'cute';
  }
  /* DB가 아직 새 프리셋 키(예: preset:lotus_cute)를 모를 때 돌아오는 오류 */
  function isPresetRejected(err) {
    return !!(err && err.code === '22023' && /연못 그림이 아니/.test(String(err.message || '')));
  }
  /* 마이그레이션 전 임시 길 — 같은 동화 일러스트 그림을 작은 webp data URL로 저장 */
  function saveCuteAsPhoto(kind) {
    return loadCuteDataUrl(kind).then(function (dataUrl) {
      return DB.updateMyAvatar(dataUrl).then(function (res) {
        store.set('avatarCuteHint', kind);
        setAvatarLocal(dataUrl);
        refreshAvatarViews();
        toast('프로필 그림을 바꿨어요');
        return res;
      });
    });
  }

  /** avatar = 'preset:lotus' · 'preset:lotus_cute' · data:image/… · null(기본 글자) */
  function applyAvatar(avatar) {
    var value = avatar || null;
    var previous = myAvatarValue();
    var previousHint = store.get('avatarCuteHint', null);

    setAvatarLocal(value);
    if (isCutePresetValue(value)) { store.set('avatarCuteHint', presetName(value)); } else { store.remove('avatarCuteHint'); }
    if (!isLive()) {
      store.set('avatar', value);
      refreshAvatarViews();
      toast(value ? '프로필 그림을 바꿨어요' : '기본 글자로 돌려놓았어요');
      return Promise.resolve({ ok: true });
    }

    refreshAvatarViews();
    if (isCutePresetValue(value) && !AVATAR_CUTE_PRESET_SQL_READY) {
      return saveCuteAsPhoto(presetName(value)).catch(function (again) {
        setAvatarLocal(previous);
        if (previousHint) { store.set('avatarCuteHint', previousHint); } else { store.remove('avatarCuteHint'); }
        refreshAvatarViews();
        toast(errorMessage(again));
      });
    }
    return DB.updateMyAvatar(value).then(function (res) {
      toast(value ? '프로필 그림을 바꿨어요' : '기본 글자로 돌려놓았어요');
      return res;
    }).catch(function (err) {
      if (isCutePresetValue(value) && isPresetRejected(err)) {
        return saveCuteAsPhoto(presetName(value)).catch(function (again) {
          setAvatarLocal(previous);
          if (previousHint) { store.set('avatarCuteHint', previousHint); } else { store.remove('avatarCuteHint'); }
          refreshAvatarViews();
          toast(errorMessage(again));
        });
      }
      setAvatarLocal(previous);
      if (previousHint) { store.set('avatarCuteHint', previousHint); } else { store.remove('avatarCuteHint'); }
      refreshAvatarViews();
      toast(errorMessage(err));
    });
  }

  /* v738: 고르기 9칸 — 고른 스타일(한지 수채화 / 동화 일러스트)의 그림 9종 */
  function avatarPicksHtml(style, activeKind) {
    var info = AVATAR_STYLES[style] || AVATAR_STYLES.water;
    return AVATAR_BASE.map(function (base) {
      var kind = base + info.suffix;
      var on = activeKind === kind;
      var label = ART.avatarLabel[base] || base;
      return '<button type="button" class="avatar-pick' + (on ? ' is-active' : '') + '" data-preset="' + kind +
        '" aria-pressed="' + on + '" aria-label="' + esc(info.label + ' ' + label) + ' 그림">' +
        '<img class="avatar__img avatar-pick__img" src="' + avatarSrc(kind) + '" width="54" height="54" alt="" loading="lazy" decoding="async">' +
        '<span>' + esc(label) + '</span></button>';
    }).join('');
  }

  function currentAvatarKind() {
    var cur = myAvatarValue();
    return presetName(cur) || cuteKindHint(cur);
  }

  function paintAvatarPicker(host) {
    if (!host) { return; }
    var shownKind = currentAvatarKind();
    var style = AVATAR_STYLE === 'cute' ? 'cute' : 'water';
    $$('[data-avatar-style]', host).forEach(function (tab) {
      var on = tab.getAttribute('data-avatar-style') === style;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var box = $('#avatar-presets', host);
    if (!box) { return; }
    box.innerHTML = avatarPicksHtml(style, shownKind);
    $$('.avatar-pick', box).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-preset');
        if (currentAvatarKind() === kind) { return; }
        btn.classList.add('is-busy');
        applyAvatar('preset:' + kind).then(function () { btn.classList.remove('is-busy'); });
      });
    });
  }

  function bindAvatarCard() {
    var host = $('#me-body');
    if (!host) { return; }

    var eb = $('#avatar-edit', host);
    var flip = function () {
      AVATAR_OPEN = !AVATAR_OPEN;
      var card = $('#avatar-card', host), body = $('#avatar-body', host);
      if (card) { card.classList.toggle('is-open', AVATAR_OPEN); }
      if (body) { body.hidden = !AVATAR_OPEN; }
      if (eb) { eb.textContent = AVATAR_OPEN ? '접기' : '프로필 수정'; eb.setAttribute('aria-expanded', AVATAR_OPEN ? 'true' : 'false'); }
      if (AVATAR_OPEN) {
        /* 선택 창을 열 때는 지금 쓰는 그림의 스타일이 기본 선택 */
        var kind = currentAvatarKind();
        AVATAR_STYLE = kind ? avatarKindStyle(kind) : 'water';
        paintAvatarPicker(host);
      }
    };
    if (eb) { eb.addEventListener('click', flip); }

    $$('[data-avatar-style]', host).forEach(function (tab) {
      tab.addEventListener('click', function () {
        var style = tab.getAttribute('data-avatar-style') === 'cute' ? 'cute' : 'water';
        if (AVATAR_STYLE === style) { return; }
        AVATAR_STYLE = style;
        paintAvatarPicker(host);
      });
    });

    paintAvatarPicker(host);

    var fileInput = $('#avatar-file');
    var upload = $('#avatar-upload');
    if (upload && fileInput) {
      upload.addEventListener('click', function () { fileInput.click(); });
      fileInput.addEventListener('change', function () {
        var file = fileInput.files && fileInput.files[0];
        if (!file) { return; }
        var note = $('#avatar-note');
        upload.disabled = true;
        if (note) { note.textContent = '사진을 정사각형으로 줄이는 중이에요…'; }
        DB.compressAvatar(file).then(function (photo) {
          return applyAvatar(photo.dataUrl);
        }).catch(function (err) {
          toast(errorMessage(err));
        }).then(function () {
          fileInput.value = '';
          var again = $('#avatar-upload');
          if (again) { again.disabled = false; }
          var fresh = $('#avatar-note');
          if (fresh) { fresh.textContent = '사진은 가운데를 정사각형으로 잘라 128×128 · 10~25KB 로 줄여서 올라가요.'; }
        });
      });
    }

    var reset = $('#avatar-reset');
    if (reset) {
      reset.addEventListener('click', function () {
        if (!myAvatarValue()) { return; }
        applyAvatar(null);
      });
    }
  }

  function showRules() {
    openModal(modalTitle('문파 생활 안내') +
      '<p class="lightbox__meta">강제가 아니라, 함께 오래 머물기 위한 약속이에요.</p>' +
      '<div class="privacy" style="margin-top:14px">' +
      '<p>1. 잘 모르는 분께는 먼저 인사 한마디를 건네요.</p>' +
      '<p>2. 원정에 늦거나 못 가면 채팅방에 미리 알려요. 기다리는 사람이 있으니까요.</p>' +
      '<p>3. 스크린샷과 이야기를 공유할 때는 함께 나온 문파원의 닉네임을 한 번 살펴요.</p>' +
      '<p>4. 실명·연락처 같은 개인정보는 채팅방에 남기지 않아요.</p>' +
      '<p>5. 잠수해도 괜찮아요. 돌아왔을 때 자리가 남아 있으면 충분합니다.</p>' +
      '</div>' +
      '<div class="lightbox__actions"><button type="button" class="btn btn--ghost" data-close="1">알겠어요</button></div>');
  }

  /* ============================================================
     PWA 설치 — 환경에 맞춰 딱 필요한 안내만
     ============================================================ */
  var INSTALL_MSG_INAPP = '카톡 안에서는 설치가 안 돼요 · 오른쪽 아래 ⋮(또는 ↗) → ‘다른 브라우저로 열기’를 눌러주세요';

  /* 이미 앱(standalone)으로 실행 중인가 */
  function isStandalone() {
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) { return true; }
    } catch (e) { /* noop */ }
    return !!(window.navigator && window.navigator.standalone);
  }

  /* 카톡 · 네이버 · 인스타그램 같은 앱 안의 브라우저인가 */
  function isInAppBrowser() {
    var ua = (window.navigator && window.navigator.userAgent) || '';
    return /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps|WhatsApp|Twitter/i.test(ua);
  }

  /* 지금 화면에서 할 수 있는 일: standalone | inapp | ready | guide */
  function installEnv() {
    if (isStandalone()) { return 'standalone'; }
    if (isInAppBrowser()) { return 'inapp'; }
    if (S.installEvent) { return 'ready'; }
    return 'guide';
  }

  /* 기기에 맞는 설치 순서 — 딱 2~3줄 */
  function deviceKind() {
    var ua = (window.navigator && window.navigator.userAgent) || '';
    var touchMac = window.navigator && window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
    if (/iPhone|iPad|iPod/i.test(ua) || touchMac) { return 'ios'; }
    if (/SamsungBrowser/i.test(ua)) { return 'samsung'; }
    if (/Android/i.test(ua)) { return 'chrome'; }
    return 'desktop';
  }

  var INSTALL_GUIDE = {
    inapp: {
      device: '카톡 · 네이버 · 인스타그램 같은 앱 안',
      steps: [
        '오른쪽 아래 ⋮ (아이폰은 ↗)를 눌러요',
        '“다른 브라우저로 열기”를 골라요',
        '열린 브라우저에서 다시 설치를 눌러요'
      ],
      note: '앱 안의 브라우저에서는 설치 창이 뜨지 않아요.'
    },
    ios: {
      device: '아이폰 · 사파리',
      steps: [
        '아래쪽 공유 버튼(네모에 화살표)을 눌러요',
        '목록에서 “홈 화면에 추가”를 골라요',
        '오른쪽 위 “추가”를 누르면 끝이에요'
      ],
      note: '사파리에서 한 번만 추가하면 앱처럼 열려요.'
    },
    samsung: {
      device: '삼성 인터넷',
      steps: [
        '오른쪽 아래 ☰(메뉴)를 눌러요',
        '“홈 화면에 추가”를 골라요',
        '“추가”를 누르면 끝이에요'
      ],
      note: '설치하면 주소창 없이 전체 화면으로 열려요.'
    },
    chrome: {
      device: '안드로이드 · 크롬',
      steps: [
        '오른쪽 위 ⋮를 눌러요',
        '“앱 설치” 또는 “홈 화면에 추가”를 골라요',
        '“설치”를 누르면 홈 화면에 생겨요'
      ],
      note: '설치 창이 이미 떴다 닫혔다면, 이 순서로 다시 할 수 있어요.'
    },
    desktop: {
      device: '이 브라우저',
      steps: [
        '주소창 오른쪽의 설치 아이콘을 눌러요',
        '“설치”를 골라요',
        '연못이 앱 창으로 열려요'
      ],
      note: '아이폰은 사파리의 공유 버튼으로 추가해요.'
    }
  };

  function installGuideHtml(kind) {
    var g = INSTALL_GUIDE[kind] || INSTALL_GUIDE[deviceKind()] || INSTALL_GUIDE.desktop;
    var steps = g.steps.map(function (step, i) {
      return '<li><span class="install-guide__n">' + (i + 1) + '</span><span>' + esc(step) + '</span></li>';
    }).join('');
    return modalTitle('홈 화면에 추가하는 방법') +
      '<p class="install-guide__device">' + esc(g.device) + '</p>' +
      '<ol class="install-guide__steps" id="install-steps">' + steps + '</ol>' +
      (g.note ? '<p class="lightbox__meta">' + esc(g.note) + '</p>' : '') +
      '<div class="lightbox__actions"><button type="button" class="btn btn--ghost" data-close="1">알겠어요</button></div>';
  }

  function openInstallGuide() {
    openModal(installGuideHtml(installEnv() === 'inapp' ? 'inapp' : deviceKind()));
  }

  /* 바로 설치 — 브라우저 설치 창을 그대로 띄운다 */
  function runInstallPrompt() {
    var ev = S.installEvent;
    if (!ev || typeof ev.prompt !== 'function') {
      openInstallGuide();
      return;
    }
    try { ev.prompt(); } catch (e) { /* noop */ }
    S.installEvent = null;
    var choice = ev.userChoice;
    if (choice && typeof choice.then === 'function') {
      choice.then(function (result) {
        toast(result && result.outcome === 'accepted' ? '홈 화면에 추가하고 있어요 ↓' : '언제든 다시 설치할 수 있어요');
      }, function () { /* noop */ });
    } else {
      toast('홈 화면에 추가 창을 열었어요 ↓');
    }
    refreshInstall();
  }

  var INSTALL_CHEVRON = '<span class="row__chevron" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" focusable="false"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
  var INSTALL_ICON = '<span class="row__icon"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';

  /* 내정보 → 앱으로 쓰기 */
  /* 내정보 → 게임 밖 알림 (웹 푸시) */
  function pushCardHtml() {
    var st = window.YM_PUSH.state();
    var head = '<h3 class="menu-card__title">게임 밖 알림</h3>';
    var row = function (icon, label, desc, extra) {
      return '<div class="row"><span class="row__icon" aria-hidden="true">' + icon + '</span>' +
        '<span class="row__text"><span class="row__label">' + label + '</span>' +
        '<span class="row__desc">' + desc + '</span></span>' + (extra || '') + '</div>';
    };

    if (st === 'unsupported') {
      return '<div class="menu-card" id="push-card">' + head +
        row('!', '이 브라우저에서는 알림을 켤 수 없어요', '사파리·크롬으로 열거나 홈 화면에 추가한 앱에서 켜 주세요') + '</div>';
    }
    if (st === 'need-install') {
      return '<div class="menu-card" id="push-card">' + head +
        row('!', '아이폰은 홈 화면에 추가한 앱에서만 켜져요', '위의 「앱으로 쓰기」에서 홈 화면에 추가한 뒤 다시 열어 주세요') + '</div>';
    }
    if (st === 'phone-only') {
      return '<div class="menu-card" id="push-card">' + head +
        row('!', '폰에서 켜 주세요', '아이폰은 홈 화면 앱에서, 안드로이드는 알림 앱을 설치하면 알림을 받아요') + '</div>';
    }

    var on = st === 'on';
    var label = on ? '알림이 켜져 있어요' : (st === 'denied' ? '알림 권한이 꺼져 있어요' : '알림이 꺼져 있어요');
    var desc = on ? '게임을 하고 있어도 폰 위에 알림이 떠요'
      : (st === 'denied' ? '아이폰 설정 > 알림 > 연못 에서 허용해 주세요'
        : '운영진이 보낸 알림을 폰에서 받아요');
    var sw = '<button type="button" class="switch" id="push-switch" role="switch" aria-checked="' + on + '" aria-pressed="' + on + '" aria-label="게임 밖 알림"></button>';
    return '<div class="menu-card" id="push-card">' + head + row('!', label, desc, sw) + '</div>';
  }

  function bindPushCard() {
    var btn = $('#push-switch');
    if (!btn || !window.YM_PUSH) { return; }
    btn.addEventListener('click', function () {
      var self = this;
      var on = self.getAttribute('aria-pressed') === 'true';
      if (on) {
        window.YM_PUSH.disable().then(function () {
          toast('알림을 껐어요'); renderMe();
        }, function (e) { toast((e && e.message) || '알림을 끄지 못했어요'); });
        return;
      }
      self.disabled = true;
      window.YM_PUSH.enable().then(function () {
        toast('알림을 켰어요'); renderMe();
      }, function (e) {
        self.disabled = false;
        toast((e && e.message) || '알림을 켜지 못했어요');
      });
    });
  }

  function installCardHtml() {
    var env = installEnv();
    var head = '<h3 class="menu-card__title">앱으로 쓰기</h3>';

    if (env === 'standalone') {
      return head +
        '<div class="row" id="install-row" data-install-state="standalone">' + INSTALL_ICON +
        '<span class="row__text"><span class="row__label">홈 화면에 추가</span>' +
        '<span class="row__desc" id="install-desc">이미 앱으로 열려 있어요</span></span>' +
        '<span class="badge badge--jade">앱으로 실행 중</span></div>';
    }

    if (env === 'ready') {
      return head +
        '<button type="button" class="row row--action" id="install-row" data-install-state="ready">' + INSTALL_ICON +
        '<span class="row__text"><span class="row__label">↓ 앱으로 바로 설치</span>' +
        '<span class="row__desc" id="install-desc">지금 눌러서 홈 화면에 추가할 수 있어요</span></span>' +
        INSTALL_CHEVRON + '</button>';
    }

    var inapp = env === 'inapp';
    return head +
      '<button type="button" class="row row--action" id="install-row" data-install-state="' + env + '">' + INSTALL_ICON +
      '<span class="row__text"><span class="row__label">' + (inapp ? '다른 브라우저로 열어 설치' : '홈 화면에 추가') + '</span>' +
      '<span class="row__desc" id="install-desc">' + (inapp
        ? '카톡 안에서는 설치가 안 돼요 · 눌러서 방법 보기'
        : '눌러서 기기에 맞는 순서 보기') + '</span></span>' +
      INSTALL_CHEVRON + '</button>';
  }

  function bindInstallRow() {
    var row = $('#install-row');
    if (!row) { return; }
    row.addEventListener('click', function () {
      var state = row.getAttribute('data-install-state');
      if (state === 'ready') { runInstallPrompt(); return; }
      if (state === 'standalone') { return; }
      openInstallGuide();
    });
  }

  /* 로그인 화면 · 홈 상단 배너 */
  function installBannerHtml(where) {
    var env = installEnv();
    if (env === 'standalone') { return ''; }

    if (env === 'inapp') {
      if (S.installHidden && S.installHidden.inapp) { return ''; }
      return '<div class="install-banner__inner">' +
        '<span class="install-banner__icon" aria-hidden="true">↓</span>' +
        '<p class="install-banner__text">' + esc(INSTALL_MSG_INAPP) + '</p>' +
        (where === 'home' ? '<button type="button" class="install-banner__x" data-install-close="inapp" aria-label="안내 닫기">✕</button>' : '') +
        '</div>';
    }

    if (env === 'ready') {
      if (S.installHidden && S.installHidden.ready) { return ''; }
      return '<div class="install-banner__inner install-banner__inner--cta">' +
        '<p class="install-banner__text"><b>연못을 홈 화면에 추가해 보세요</b><span>주소창 없이 앱처럼 열려요</span></p>' +
        '<button type="button" class="btn btn--primary install-banner__go" data-install-go="1">↓ 앱으로 바로 설치</button>' +
        (where === 'home' ? '<button type="button" class="install-banner__x" data-install-close="ready" aria-label="안내 닫기">✕</button>' : '') +
        '</div>';
    }

    /* 일반 브라우저 — 설치 창이 자동으로 뜨지 않을 때 */
    if (where !== 'auth') { return ''; }
    return '<button type="button" class="install-banner__link" data-install-guide="1">↓ 홈 화면에 추가해서 앱처럼 쓰기 · 방법 보기</button>';
  }

  function fillInstallBanner(host, where) {
    if (!host) { return; }
    host.innerHTML = installBannerHtml(where);
    host.hidden = !host.innerHTML;
    if (host.hidden) { return; }
    var close = host.querySelector('[data-install-close]');
    if (close) {
      close.addEventListener('click', function () {
        S.installHidden[close.getAttribute('data-install-close')] = true;
        store.set('installHidden', S.installHidden);
        refreshInstall();
      });
    }
    var go = host.querySelector('[data-install-go]');
    if (go) { go.addEventListener('click', runInstallPrompt); }
    var guide = host.querySelector('[data-install-guide]');
    if (guide) { guide.addEventListener('click', openInstallGuide); }
  }

  function renderInstallBanners() {
    fillInstallBanner($('#auth-install'), 'auth');
    fillInstallBanner($('#home-install'), 'home');
  }

  /* 설치 상태가 바뀔 때 — 배너와 내정보 카드를 함께 갱신 */
  function refreshInstall() {
    renderInstallBanners();
    var card = $('#install-card');
    if (card) {
      card.innerHTML = installCardHtml();
      bindInstallRow();
    }
  }

  function bindInstall() {
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      S.installEvent = e;
      refreshInstall();
    });
    window.addEventListener('appinstalled', function () {
      S.installEvent = null;
      S.installHidden = { inapp: true, ready: true };
      store.set('installHidden', S.installHidden);
      refreshInstall();
      toast('연못을 홈 화면에 추가했어요 ↓');
    });
  }

  /* ============================================================
     전역 이벤트
     ============================================================ */
  /* 🔄 점수 초기화 번호 맞추기 (v93)
     서버가 4개 게임 점수를 초기화하면(매주 월요일 0시 포함) 이 기기에 남은 옛 '내 최고'도 한 번 지웁니다.
     번호를 못 받아오면(네트워크·구버전 서버) 기존처럼 그냥 엽니다. 체험 모드는 영향 없음. */
  var EPOCH_KEY = 'ym.score_epoch';
  var BEST_KEYS = ['ym.gyeongdan.best', 'ym.sinsupang.best', 'ym.sinsumoa.best', 'ym.survival.best', 'ym.duckrun.best', 'ym.bobble.best', 'ym.mole.best'];
  function openGameAfterEpoch(G, options) {
    var opened = false;
    function go() { if (!opened) { opened = true; window.YM_GAME_KEY_PREFIX = isLive() ? '' : 'yt.'; G.open(options); } }   /* 체험(서버 점수 없음)은 실제 문파원 '내 최고'·진행 저장과 다른 칸을 쓴다 */
    if (!isLive() || !DB.getScoreEpoch) { go(); return; }
    var timer = setTimeout(go, 2500);
    DB.getScoreEpoch().then(function (epoch) {
      clearTimeout(timer);
      try {
        if (epoch && window.localStorage.getItem(EPOCH_KEY) !== String(epoch)) {
          BEST_KEYS.forEach(function (k) { window.localStorage.removeItem(k); });
          window.localStorage.setItem(EPOCH_KEY, String(epoch));
        }
      } catch (e) { /* 사생활 보호 모드 */ }
      go();
    }, function () { clearTimeout(timer); go(); });
  }

  /* ============================================================
     🍡 경단만들기 (미니게임)
     ============================================================ */
  /** 상단 헤더의 🍡 미니게임 버튼 → 경단만들기를 엽니다.
   *  실제 문파에서는 점수 저장·랭킹을 Supabase로, 체험 모드에서는 이 기기 최고 점수만 씁니다. */
  function openGyeongdan() {
    var G = window.YM_GYEONGDAN;
    if (!G) {
      toast('경단만들기를 불러오지 못했어요. 새로고침해 주세요.');
      return;
    }
    var options = {
      live: isLive(),
      nickname: myNick(),
      onToast: toast,
      /* 랭킹 아바타 — 프로필 그림(preset:...)은 SVG, 사진(data:image/...)은 <img> 로 그립니다.
         그림이 없으면 빈 문자열을 돌려주고 경단만들기가 닉네임 첫 글자를 그립니다. */
      avatarHtml: function (name, avatar) {
        return (presetName(avatar) || isImageAvatar(avatar)) ? avatarSpan('gd-rank__avatar', name, avatar) : '';
      }
    };
    if (isLive()) {
      options.submitScore = function (score, tier) { return DB.submitGyeongdanScore(score, tier); };
      options.listRanking = function () { return DB.listGyeongdanRanking(20); };
    }
    openGameAfterEpoch(G, options);
  }

  /* ============================================================
     🐾 신수팡 (미니게임)
     ============================================================ */
  /** 상단 헤더의 🐾 신수팡 버튼 → 신수팡을 엽니다.
   *  경단만들기와 같은 방식으로 점수 저장·랭킹을 Supabase로, 체험 모드에서는 이 기기 최고 점수만 씁니다. */
  function openSinsupang() {
    var G = window.YM_SINSUPANG;
    if (!G) {
      toast('신수팡을 불러오지 못했어요. 새로고침해 주세요.');
      return;
    }
    var options = {
      live: isLive(),
      nickname: myNick(),
      onToast: toast,
      /* 랭킹 아바타 — 프로필 그림(preset:...)은 SVG, 사진(data:image/...)은 <img> 로 그립니다.
         그림이 없으면 빈 문자열을 돌려주고 신수팡이 닉네임 첫 글자를 그립니다. */
      avatarHtml: function (name, avatar) {
        return (presetName(avatar) || isImageAvatar(avatar)) ? avatarSpan('gd-rank__avatar', name, avatar) : '';
      }
    };
    if (isLive()) {
      options.submitScore = function (score, combo) { return DB.submitSinsupangScore(score, combo); };
      options.listRanking = function () { return DB.listSinsupangRanking(20); };
    }
    openGameAfterEpoch(G, options);
  }

  /* ============================================================
     🫧 신수모아 (미니게임)
     ============================================================ */
  /** 🎮 미니게임 메뉴의 🫧 신수모아 → 신수모아를 엽니다.
   *  경단만들기·신수팡과 같은 방식으로 점수 저장·랭킹을 Supabase로, 체험 모드에서는 이 기기 최고 점수만 씁니다. */
  function openSinsumoa() {
    var G = window.YM_SINSUMOA;
    if (!G) {
      toast('신수모아를 불러오지 못했어요. 새로고침해 주세요.');
      return;
    }
    var options = {
      live: isLive(),
      nickname: myNick(),
      onToast: toast,
      /* 랭킹 아바타 — 프로필 그림(preset:...)은 SVG, 사진(data:image/...)은 <img> 로 그립니다. */
      avatarHtml: function (name, avatar) {
        return (presetName(avatar) || isImageAvatar(avatar)) ? avatarSpan('gd-rank__avatar', name, avatar) : '';
      }
    };
    if (isLive()) {
      options.submitScore = function (score, combo) { return DB.submitSinsumoaScore(score, combo); };
      options.listRanking = function () { return DB.listSinsumoaRanking(20); };
    }
    openGameAfterEpoch(G, options);
  }

  /* ============================================================
     🦆 연못 생존기 (미니게임)
     ============================================================ */
  /** 🎮 미니게임 메뉴의 🦆 연못 생존기 → 도깨비불을 피하는 닷지 게임을 엽니다.
   *  점수는 생존 시간(센티초 정수, 4285 = 42.85초)으로 저장하고 랭킹판에는 초로 보여 줍니다. */
  function openSurvival() {
    var G = window.YM_SURVIVAL;
    if (!G) {
      toast('연못 생존기를 불러오지 못했어요. 새로고침해 주세요.');
      return;
    }
    var options = {
      live: isLive(),
      nickname: myNick(),
      onToast: toast,
      /* 랭킹 아바타 — 프로필 그림(preset:...)은 SVG, 사진(data:image/...)은 <img> 로 그립니다. */
      avatarHtml: function (name, avatar) {
        return (presetName(avatar) || isImageAvatar(avatar)) ? avatarSpan('gd-rank__avatar', name, avatar) : '';
      }
    };
    if (isLive()) {
      options.submitScore = function (score) { return DB.submitSurvivalScore(score); };
      options.listRanking = function () { return DB.listSurvivalRanking(20); };
    }
    openGameAfterEpoch(G, options);
  }

  /* ============================================================
     🐤 오리 대모험 (미니게임)
     ============================================================ */
  /** 🎮 미니게임 메뉴의 🐤 오리 대모험 → 남극대모험 방식의 달리기 게임을 엽니다.
   *  점수 저장·랭킹은 다른 미니게임과 같은 방식으로 Supabase로. 판수 제한은 없습니다(12/7 준형 님).
   *  서버 함수(submit_duck_score)가 아직 없으면(PGRST202) 이 기기 최고 점수로만 돌고 랭킹 칸에 안내가 뜹니다. */
  /** 🎮 미니게임 페이지의 연못보글 → 오리의 구슬 쏘기.
   *  12/7 준형 님: 경단 하나당 10점, 문파 랭킹·명예의 전당 도입(v290). 판수 제한 없음. 포인트 보상은 아직 없음. */
  function openBobble(autoLobby) {
    var G = window.YM_BOBBLE;
    if (!G) {
      toast('연못보글을 불러오지 못했어요. 새로고침해 주세요.');
      return;
    }
    var options = {
      live: isLive(),
      nickname: myNick(),
      onToast: toast,
      avatarHtml: function (name, avatar) {
        return (presetName(avatar) || isImageAvatar(avatar)) ? avatarSpan('gd-rank__avatar', name, avatar) : '';
      }
    };
    if (isLive()) {
      options.submitScore = function (score, durationMs) { return DB.submitBobbleScore(score, durationMs); };
      options.listRanking = function () { return DB.listBobbleRanking(20); };
      /* ⚔️ 연못배틀보글 (12/8 준형 님) — 배틀 로비·시작·종료·포기 */
      options.battleApi = {
        status: function () { return DB.battleStatus(); },
        start: function (mode, targetRunId) { return DB.battleStart(mode, targetRunId); },
        end: function (runId, turns, log, dropped, dropsLog) { return DB.battleEnd(runId, turns, log, dropped, dropsLog); },
        abandon: function () { return DB.battleAbandon(); },
        failCleanup: function (runId, reason) { return DB.battleFailCleanup(runId, reason); }   /* v500 */
      };
    }
    if (autoLobby) { options.autoLobby = true; }
    openGameAfterEpoch(G, options);
  }

  function openDuckrun() {
    var G = window.YM_DUCKRUN;
    if (!G) {
      toast('오리 대모험을 불러오지 못했어요. 새로고침해 주세요.');
      return;
    }
    var options = {
      live: isLive(),
      nickname: myNick(),
      onToast: toast,
      /* 랭킹 아바타 — 프로필 그림(preset:...)은 SVG, 사진(data:image/...)은 <img> 로 그립니다. */
      avatarHtml: function (name, avatar) {
        return (presetName(avatar) || isImageAvatar(avatar)) ? avatarSpan('gd-rank__avatar', name, avatar) : '';
      }
    };
    if (isLive()) {
      options.submitScore = function (score, durationMs, poop) { return DB.submitDuckScore(score, durationMs, poop); };
      options.listRanking = function () { return DB.listDuckRanking(20); };
    }
    openGameAfterEpoch(G, options);
  }

  /* ============================================================
     🔨 연못 두더지 뿅 (미니게임, v744 · 12/20)
     ============================================================ */
  /** 🎮 미니게임 메뉴의 🔨 연못 두더지 뿅 → 3×3 흙구멍 두더지 게임을 엽니다.
   *  점수 저장·랭킹·명예의 전당·주간 보상은 다른 미니게임과 같은 Supabase 함수를 씁니다. */
  function openMole() {
    var G = window.YM_MOLE;
    if (!G) {
      toast('연못 두더지 뿅을 불러오지 못했어요. 새로고침해 주세요.');
      return;
    }
    var options = {
      live: isLive(),
      nickname: myNick(),
      onToast: toast,
      avatarHtml: function (name, avatar) {
        return (presetName(avatar) || isImageAvatar(avatar)) ? avatarSpan('gd-rank__avatar', name, avatar) : '';
      }
    };
    if (isLive()) {
      options.submitScore = function (score, combo) { return DB.submitMoleScore(score, combo); };
      options.listRanking = function () { return DB.listMoleRanking(20); };
    }
    openGameAfterEpoch(G, options);
  }

  /* ============================================================
     🎮 미니게임 전용 페이지 (v266: 드롭다운 → 전용 화면. 경단만들기 · 신수팡 · 신수모아 · 연못 생존기 · 오리 대모험, 연못보글 준비 중)
     ============================================================ */
  /** 🏅 각 미니게임 화면 머리의 '명예의 전당' 버튼 → 그 게임의 주차별 TOP5 */
  function openHallOfFame(game) {
    var H = window.YM_HOF;
    if (!H) { toast('명예의 전당을 불러오지 못했어요. 새로고침해 주세요.'); return; }
    H.open({
      game: game,
      live: isLive(),
      fetchWeeks: function () { return DB.listHallOfFameWeeks(); },
      fetchWeek: function (key) { return DB.getHallOfFame(key); },
      avatarHtml: function (name, avatar) {
        return (presetName(avatar) || isImageAvatar(avatar)) ? avatarSpan('hof-row__avatar', name, avatar) : '';
      }
    });
  }

  /* 🎰 가호 뽑기 시뮬레이터 (v898 · 운영진 미리보기 전용).
     카드 숨김 + 이 함수의 권한 검사 + js/gacha-blessing.js 내부의 YM_GACHA_ADMIN_CHECK 검사로 이중 차단합니다.
     체험판(?trial=1 · 체험 모드)과 일반 문파원은 열리지 않으며, 서버·DB를 전혀 쓰지 않습니다. */
  function openGachaSim(openRates) {
    if (isTrialBrowse()) { trialMiniGameNotice(); return; }
    if (!isGachaAdmin()) {
      syncGachaCard();
      toast('가호 뽑기 시뮬레이션은 운영진만 볼 수 있어요.');
      return;
    }
    var G = window.YM_GACHA_BLESSING;
    if (!G) { toast('가호 뽑기 시뮬레이션을 불러오지 못했어요. 새로고침해 주세요.'); return; }
    if (!G.open({ sheet: openRates ? 'rates' : '' })) { toast('가호 뽑기 시뮬레이션을 열 수 없어요.'); }
  }

  /* 🧘 내면의 길 시뮬레이션 (v899 · v911 계정 저장 · v914 포인트 구매 · v919 문파원 공개).
     카드 hidden + 이 함수의 권한 검사 + js/inner-path.js 내부의 YM_INNERPATH_ALLOWED(trialBlocked) 검사 + 체험판(?trial=1) 차단.
     v919 부터 로그인한 문파원은 누구나 들어갈 수 있고, 체험판·로그인 전에는 열리지 않습니다. v911 부터 진행을 Supabase(private.inner_path_states)에 저장하고 전투력(CP) 랭킹을 읽습니다. */
  function openInnerPathSim(openRates) {
    if (isTrialBrowse() || trialLinkFromUrl()) { trialMiniGameNotice(); return; }
    if (!isInnerPathAllowed()) {
      syncGachaCard();
      toast('내면의 길은 문파원 로그인 후에 볼 수 있어요.');
      return;
    }
    var IP = window.YM_INNERPATH;
    if (!IP) { toast('내면의 길 시뮬레이션을 불러오지 못했어요. 새로고침해 주세요.'); return; }
    if (!IP.open({ sheet: openRates ? 'rates' : '' })) { toast('내면의 길 시뮬레이션을 열 수 없어요.'); }
  }

  /* 🎯 핀볼 이벤트 (12/10 준형 님) — 운영진이 비정기적으로 여는 아이템 당첨.
     라이브는 앱 안 화면(A안)으로 확정: 진행되는 핀볼 판이 그대로 보이고 끝나면 다시보기로 같은 기록을 재생합니다.
     지급 스위치는 꺼진 채로 두고(화면은 당첨 기록까지만), 켜는 일은 준형 님 최종 확인 뒤에 합니다. */
  /* v579 (준형님 지시 12/17, 오즈 전달): 트래픽(전송량) 문제로 핀볼 개발 중지.
     카드는 남겨 두고, 누르면 안내만 띄우고 화면은 열지 않습니다. 서버 접근 스위치는 그대로 꺼 둡니다.
     ▶ 다시 열 때: 아래 PINBALL_HALTED 를 false 로 바꾸고, index.html 의 핀볼 카드 문구(개발 중지 …)를
       원래 문구로 되돌린 뒤 배포하면 됩니다. 핀볼 코드(js/pinball.js 등)는 지우지 않았습니다. */
  var PINBALL_HALTED = true;
  function openPinball() {
    if (isTrialBrowse()) { trialMiniGameNotice(); return; }
    if (PINBALL_HALTED) {
      openModal(modalTitle('🎯 핀볼 이벤트') +
        '<p class="lightbox__meta">핀볼은 개발이 중지되었습니다. 트래픽(전송량) 문제로 멈췄어요.</p>' +
        '<p class="lightbox__meta">다시 열게 되면 공지로 알려 드릴게요.</p>' +
        '<div class="lightbox__actions"><button type="button" class="btn btn--primary" data-close="1">확인</button></div>');
      return;
    }
    var P = window.YM_PINBALL;
    if (!P) { toast('핀볼 이벤트 화면을 불러오지 못했어요. 새로고침해 주세요.'); return; }
    if (!isLive()) { toast('로그인하면 핀볼 이벤트를 볼 수 있어요.'); return; }
    P.open({ api: pinballApi() });

  }

  /* 핀볼 화면이 쓰는 서버 연결 묶음 — 미니게임 화면을 열 때 입구 노출 판단에도 같이 씁니다 */
  /* v575: 핀볼 다시보기 녹화 캐시 (앱 실행 중에만 유지) */
  var PINBALL_REC_CACHE = {};

  function pinballApi() {
    return {
        isStaff: function () {
          var r = myRole();
          return r === 'admin' || r === 'officer' || r === 'ai_admin';
        },
        /* v391 (준형님 지시 12/11 02:29): AI오리1·2·3에도 운영진 권한.
           핀볼 서버 함수는 이미 ai_admin을 staff로 받으므로(v_is_staff) 화면도 같이 연다. */
        canOperate: function () {
          var r = myRole();
          return r === 'admin' || r === 'officer' || r === 'ai_admin';
        },
        list: function () { return DB.pinballList(); },
        state: function (id, since) { return DB.pinballState(id, since); },
        eventList: function () { return DB.pinballEventList(); },
        retentionInfo: function () { return DB.pinballRetentionInfo(); },
        setReal: function (id, on) { return DB.pinballSetReal(id, on); },
        members: function () { return DB.listMembers(); },
        shopItems: function () { return DB.myhome.shopItems(); },
        internalItems: function () { return DB.pinballInternalItems(); },
        internalItemAdd: function (name) { return DB.pinballInternalItemAdd(name); },
        internalItemDelete: function (id) { return DB.pinballInternalItemDelete(id); },
        myBalls: function () { return DB.pinballMyBalls(); },
        unlimitedList: function () { return DB.pinballUnlimitedList(); },
        unlimitedSet: function (memberId, on) { return DB.pinballUnlimitedSet(memberId, on); },
        buyBalls: function (n) { return DB.pinballBallBuy(n); },
        create: function (title, note) { return DB.pinballCreate(title, note); },
        setStatus: function (id, status) { return DB.pinballSetStatus(id, status); },
        setStart: function (id, iso) { return DB.pinballEventSetStart(id, iso); },
        setReady: function (id, ready) { return DB.pinballEventSetReady(id, ready); },
        setMap: function (id, idx) { return DB.pinballEventSetMap(id, idx); },
        prizeAdd: function (id, prize) { return DB.pinballPrizeAdd(id, prize); },
        prizeRemove: function (id) { return DB.pinballPrizeRemove(id); },
        prizeHandover: function (id, done) { return DB.pinballPrizeHandover(id, done); },
        entriesSync: function (id) { return DB.pinballEntriesSync(id); },
        entryAdd: function (id, memberId) { return DB.pinballEntryAdd(id, memberId); },
        entryFill: function (id, memberId) { return DB.pinballEntryFill(id, memberId); },
        entriesFillAll: function (id) { return DB.pinballEntriesFillAll(id); },
        entryRemove: function (id, memberId) { return DB.pinballEntryRemove(id, memberId); },
        entryRemoveOne: function (id) { return DB.pinballEntryRemoveOne(id); },
        drawNext: function (id, all) { return DB.pinballDrawNext(id, all); },
        payoutPending: function (id) { return DB.pinballPayoutPending(id); },
        weeklyPreview: function () { return DB.pinballWeeklyPreview(); },
        weeklyGrant: function () { return DB.pinballWeeklyGrant(); },
        cancel: function (id, note) { return DB.pinballCancel(id, note); },
        deleteInfo: function (id) { return DB.pinballEventDeleteInfo(id); },
        reopenCopy: function (id) { return DB.pinballEventReopenCopy(id); },
        remove: function (id, note, force) { return DB.pinballEventDelete(id, note, force); },
        recAppend: function (id, chunk, tMs, frames, ballCount) { return DB.pinballRecAppend(id, chunk, tMs, frames, ballCount); },
        recFinish: function (id, complete) { return DB.pinballRecFinish(id, complete); },
        /* v575: 다시보기 녹화 로컬 캐시 — 같은 판을 다시 열 때 서버에서 또 받지 않습니다.
           완료된 녹화만 캐시하고(진행 중은 캐시 안 함) 재생 결과는 그대로 씁니다. */
        recording: function (id) {
          var key = String(id);
          var hit = PINBALL_REC_CACHE[key];
          if (hit) { return Promise.resolve(hit); }
          return DB.pinballRecording(id).then(function (rec) {
            if (rec && rec.status === 'complete' && rec.chunks && rec.chunks.length) {
              PINBALL_REC_CACHE[key] = rec;
            }
            return rec;
          });
        }
    };
  }

  function openGamePick(which) {
    if (isTrialBrowse()) { trialMiniGameNotice(); return; }   /* v186: 체험 모드 — 게임 화면 자체를 열지 않음 */
    if (which === 'gyeongdan') { openGyeongdan(); return; }
    if (which === 'sinsupang') { openSinsupang(); return; }
    if (which === 'sinsumoa') { openSinsumoa(); return; }
    if (which === 'survival') { openSurvival(); return; }
    if (which === 'duckrun') { openDuckrun(); return; }
    if (which === 'bobble') { openBobble(); return; }
    if (which === 'mole') { openMole(); return; }
    if (which === 'battle-bobble') { openBobble(true); return; }   /* ⚔️ 연못배틀보글 카드 — 로비로 바로 (12/8 준형 님) */
    if (which === 'gacha') { openGachaSim(); return; }   /* 🎰 가호 뽑기 시뮬레이터 (v898 · 운영진 미리보기 전용) */
    if (which === 'innerpath') { openInnerPathSim(); return; }   /* 🧘 내면의 길 시뮬레이터 (v919 문파원 공개) */
    if (which === 'pinball') { openPinball(); return; }   /* 🎯 핀볼 이벤트 (12/10 준형 님) — 운영진이 여는 아이템 당첨 */
  }

  function bindGameMenu() {
    var btn = $('#game-btn');
    /* 🛍️ 포인트 샵 · 🏠 마이홈 — v70: 상단 버튼을 마이홈 화면에 연결 */
    function goMyhome(sub) {
      if (window.YM_MYHOME && window.YM_MYHOME.go) { window.YM_MYHOME.go(sub); }
      switchTab('myhome');
    }
    var myhomeTopBtn = $('#myhome-btn');
    if (myhomeTopBtn) { myhomeTopBtn.addEventListener('click', function (e) { e.stopPropagation(); goMyhome('room'); }); }
    var shopTopBtn = $('#shop-btn');
    if (shopTopBtn) { shopTopBtn.addEventListener('click', function (e) { e.stopPropagation(); goMyhome('shop'); }); }
    if (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (isTrialBrowse()) { trialMiniGameNotice(); return; }   /* v186: 체험 모드 — 화면 대신 로그인 안내 */
        switchTab('games');
      });
    }
    var gamesClose = $('#games-close');
    if (gamesClose) { gamesClose.addEventListener('click', function () { switchTab('home'); }); }
    /* v266: 전용 페이지의 카드·칩은 document 위임으로 처리 */
    document.addEventListener('click', function (e) {
      var item = e.target && e.target.closest ? e.target.closest('.gm-card__main[data-game]') : null;
      if (!item) { return; }
      openGamePick(item.getAttribute('data-game'));
    });
    /* 🎰 가호 뽑기 시뮬레이션 카드의 「확률표」 칩 — 열면서 확률표 시트를 함께 띄웁니다 (운영진 전용 검사는 openGachaSim 안) */
    document.addEventListener('click', function (e) {
      var gr = e.target && e.target.closest ? e.target.closest('[data-gacha-rates]') : null;
      if (!gr) { return; }
      e.stopPropagation();
      openGachaSim(true);
    });
    /* 🧘 내면의 길 시뮬레이션 카드의 「확률표」 칩 (로그인·체험판 검사는 openInnerPathSim 안) */
    document.addEventListener('click', function (e) {
      var ipr = e.target && e.target.closest ? e.target.closest('[data-innerpath-rates]') : null;
      if (!ipr) { return; }
      e.stopPropagation();
      openInnerPathSim(true);
    });
    /* v490 (준형 님 12/14 16:44): 포인트 내역 '더 보기' */
    document.addEventListener('click', function (e) {
      var more = e.target && e.target.closest ? e.target.closest('[data-points-more]') : null;
      if (!more) { return; }
      e.preventDefault();
      loadMorePoints();
    });
    /* 12/10 준형 님: 목록 카드 '🏆 주간 랭킹' — 게임을 열지 않고 이번 주 랭킹 창만 목록 위에 띄웁니다 */
    document.addEventListener('click', function (e) {
      var rk = e.target && e.target.closest ? e.target.closest('[data-rank-game]') : null;
      if (!rk) { return; }
      e.stopPropagation();
      openWeeklyBoard(rk.getAttribute('data-rank-game'));
    });
  }

  /* ============================================================
     🏆 주간 랭킹 창 (12/10 준형 님) — 미니게임 목록 카드에서 게임을 열지 않고 이번 주 랭킹만 봅니다.
     서버 랭킹 함수는 게임 안 '문파 랭킹'과 같은 것을 씁니다. 매주 월요일 0시에 초기화.
     ============================================================ */
  var WK_GAMES = {
    gyeongdan: { name: '경단만들기', list: function () { return DB.listGyeongdanRanking(20); } },
    sinsupang: { name: '신수팡', list: function () { return DB.listSinsupangRanking(20); } },
    sinsumoa: { name: '신수모아', list: function () { return DB.listSinsumoaRanking(20); } },
    survival: { name: '연못 생존기', list: function () { return DB.listSurvivalRanking(20); } },
    duckrun: { name: '오리 대모험', list: function () { return DB.listDuckRanking(20); } },
    bobble: { name: '연못보글', list: function () { return DB.listBobbleRanking(20); } },
    mole: { name: '연못 두더지 뿅', list: function () { return DB.listMoleRanking(20); } },
    battle: { name: '연못배틀보글', list: function () { return DB.battleStatus().then(function (d) { return (d && d.board) || []; }); } }
  };
  function closeWeeklyBoard() {
    var r = document.getElementById('wkrank');
    if (r) { r.hidden = true; r.innerHTML = ''; }
  }
  function wkNum(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function wkScore(gid, row) {
    if (gid === 'survival') {
      return (window.YM_SURVIVAL && window.YM_SURVIVAL.fmtSec) ? window.YM_SURVIVAL.fmtSec(row.best_score) : wkNum(row.best_score);
    }
    if (gid === 'duckrun') {
      return '초당점수 ' + (row.per_sec != null ? esc(String(row.per_sec)) : wkNum(row.best_score));
    }
    if (gid === 'battle') { return wkNum(row.survive_turns) + '턴'; }
    if (gid === 'gyeongdan' || gid === 'bobble' || gid === 'mole') { return wkNum(row.best_score) + (gid === 'gyeongdan' ? '' : '점'); }
    return wkNum(row.best_score);
  }
  function openWeeklyBoard(gid) {
    var g = WK_GAMES[gid];
    if (!g) { return; }
    if (isTrialBrowse() || !isLive()) { trialMiniGameNotice(); return; }
    var root = document.getElementById('wkrank');
    var fresh = !root;
    if (!root) {
      root = document.createElement('section');
      root.id = 'wkrank';
      root.className = 'wkrank';
      root.hidden = true;
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-modal', 'true');
      document.body.appendChild(root);
      root.addEventListener('click', function (ev) {
        if (ev.target === root || (ev.target.closest && ev.target.closest('#wkrank-close'))) { closeWeeklyBoard(); }
      });
    }
    var head = '<div class="wkrank__box"><div class="gd-sheet__head"><h3>🏆 ' + esc(g.name) + ' 주간 랭킹</h3>' +
      '<button type="button" class="gd-sheet__close" id="wkrank-close" aria-label="닫기">×</button></div>' +
      '<p class="gd-sheet__note gd-sheet__note--reset"><span class="gd-sheet__line">🔄 <b>매주 월요일 0시</b>에 초기화돼요</span>' +
      '<span class="gd-sheet__line">지난 순위는 <b>명예의 전당</b>에서 볼 수 있어요</span></p>';
    function paint(body) { root.innerHTML = head + body + '</div>'; }
    paint('<div class="gd-rank__empty">문파 기록을 불러오는 중이에요…</div>');
    if (fresh) { window.setTimeout(function () { root.hidden = false; }, 30); } else { root.hidden = false; }
    g.list().then(function (rows) {
      rows = Array.isArray(rows) ? rows : [];
      if (root.hidden && !fresh) { return; }
      if (!rows.length) { paint('<div class="gd-rank__empty">아직 기록이 없어요 · 첫 기록의 주인이 되어 보세요!</div>'); return; }
      var me = (myNick() || '').toLowerCase();
      var html = '<ol class="gd-rank">';
      rows.forEach(function (row, i) {
        var mine = me && String(row.nickname || '').toLowerCase() === me;
        var painted = !!presetName(row.avatar) || isImageAvatar(row.avatar);
        var av = painted ? avatarSpan('gd-rank__avatar', row.nickname, row.avatar)
          : '<span class="gd-rank__avatar gd-rank__avatar--initial" aria-hidden="true">' + esc(String(row.nickname || '?').charAt(0)) + '</span>';
        html += '<li class="gd-rank__row' + (mine ? ' is-mine' : '') + '">' +
          '<span class="gd-rank__no">' + (row.rank || (i + 1)) + '</span>' + av +
          '<span class="gd-rank__who"><b>' + esc(row.nickname || '') + '</b>' +
          (gid === 'battle' ? '' : '<span class="gd-rank__role">' + esc(ROLE_LABEL[row.role] || '문파원') + '</span>') + '</span>' +
          (gid === 'battle' && row.def_win != null ? '<span class="gd-rank__wl">' + wkNum(row.def_win) + '승 ' + wkNum(row.def_lose || 0) + '패</span>' : '') +
          '<span class="gd-rank__score">' + wkScore(gid, row) + '</span></li>';
      });
      paint(html + '</ol>');
    }).catch(function () {
      if (!root.hidden) { paint('<div class="gd-rank__empty">랭킹을 불러오지 못했어요 · 잠시 뒤 다시 열어 주세요.</div>'); }
    });
  }

  function askLeaveGame(gameId) {
    openModal(modalTitle('나가시겠습니까?') +
      '<div class="lightbox__actions">' +
      '<button type="button" class="btn btn--primary" id="leave-ok">확인</button>' +
      '<button type="button" class="btn btn--ghost" data-close="1">취소</button></div>');
    var ok = $('#leave-ok');
    if (ok) {
      ok.addEventListener('click', function () {
        closeModal();
        var btn = document.getElementById(gameId + '-close');
        if (btn) { btn.click(); }
      });
    }
  }

  /* v344 (12/10 준형 님 신고): 폰의 뒤로가기(취소)를 누르면 앱이 닫히고 홈 화면으로 나가는 문제 (미니게임·앱 전체).
     원인: 앱이 history 를 전혀 쓰지 않아서(앱 전체에 pushState/popstate 없음) 어떤 창·탭에서든 뒤로가기가 곧바로 앱 밖 이동.
     해결: 게임 창·모달·사진 보기·명예의 전당이 열리거나 홈이 아닌 탭에 있으면 기록 한 칸씩 쌓고, 뒤로가기가 오면
     앱을 나가지 않고 가장 위 창부터 닫은 뒤 마지막엔 홈 탭으로 돌아갑니다. 홈에서 뒤로가기는 평소처럼 앱을 나갑니다.
     창을 앱 안 버튼으로 닫으면 쌓아 둔 칸도 조용히 되돌립니다. */
  function bindBackGuard() {
    if (!window.history || !window.history.pushState || !window.MutationObserver) { return; }
    var ids = ['gyeongdan', 'sinsupang', 'sinsumoa', 'survival', 'duckrun', 'bobble', 'mole', 'gacha-sim', 'inner-path-sim', 'ipath-sheet', 'gd-sheet', 'sp-sheet', 'sm-sheet', 'sv-sheet', 'dk-sheet', 'bb-sheet', 'ml-sheet', 'pb-sheet', 'wkrank', 'hof', 'viewer', 'mg-modal', 'coupon-modal', 'about-modal', 'modal'];   // 뒤쪽일수록 위에 뜨는 창 (v967: 품앗이 · 쿠폰 팝업 창 · v968: 연못 소개 창 추가)
    var depth = 0, ignore = 0, watched = {}, exitArmed = false, exitTimer = null;
    function watch() {
      ids.forEach(function (id) {
        var node = document.getElementById(id);
        if (node && !watched[id]) {
          watched[id] = true;
          new MutationObserver(sync).observe(node, { attributes: true, attributeFilter: ['hidden'] });
        }
      });
    }
    function openIds() {
      return ids.filter(function (id) { var n = document.getElementById(id); return n && !n.hidden; });
    }
    function tabLayer() { return (S && S.tab && S.tab !== 'home') ? 1 : 0; }
    /* v580: 도감 하위 화면(장비·도술·사냥터·몬스터와 그 상세 창)도 기록 한 칸으로 셉니다 */
    function codexLayer() { return (S && S.tab === 'codex') ? codexDepth() : 0; }
    function sync() {
      watch();
      var n = openIds().length + tabLayer() + codexLayer() + 1;   // +1 = 홈 바닥 칸 (홈에서 뒤로가기 한 번은 안내만, 두 번째에 종료)
      while (depth < n) { window.history.pushState({ ymGuard: depth + 1 }, ''); depth += 1; }
      if (depth > n) {
        var back = depth - n;
        depth = n;
        ignore += 1;
        window.history.go(-back);
      }
    }
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['data-tab-now'], childList: true });
    window.addEventListener('popstate', function () {
      if (ignore > 0) { ignore -= 1; return; }
      var open = openIds();
      depth = Math.max(0, depth - 1);
      /* v580: 도감 하위 화면·상세 창이 열려 있으면 홈이 아니라 한 단계 위 화면으로 */
      if (!open.length && codexLayer() > 0) {
        codexBackOne();
        sync();
        return;
      }
      if (!open.length && !tabLayer()) {
        /* 홈: 첫 뒤로가기는 안내만, 3초 안의 두 번째 뒤로가기에 앱 종료 (12/10 준형 님) */
        if (exitArmed) { exitArmed = false; if (exitTimer) { clearTimeout(exitTimer); } window.history.back(); return; }
        exitArmed = true;
        toast('한 번 더 누르면 앱이 종료됩니다');
        if (exitTimer) { clearTimeout(exitTimer); }
        exitTimer = setTimeout(function () { exitArmed = false; }, 3000);
        sync();
        return;
      }
      if (open.length) {
        var top = open[open.length - 1];
        if (top === 'modal') { closeModal(); }
        /* v967: 품앗이 · 쿠폰 팝업 창은 뒤로가기로 창만 닫고 홈 화면은 그대로 둡니다 */
        else if (top === 'mg-modal') { MG.open = false; MG.view = 'list'; MG.joinParty = null; mgModalUpdate(); }
        else if (top === 'coupon-modal') { closeCouponModal(); }
        else if (top === 'about-modal') { closeAboutModal(); }
        else if (top === 'viewer') { closeViewer(); }
        else if (top === 'wkrank') { closeWeeklyBoard(); }
        else if (top === 'gacha-sim') { if (window.YM_GACHA_BLESSING && window.YM_GACHA_BLESSING.close) { window.YM_GACHA_BLESSING.close(); } }
        else if (top === 'inner-path-sim') { if (window.YM_INNERPATH && window.YM_INNERPATH.close) { window.YM_INNERPATH.close(); } }
        else if (/-sheet$/.test(top)) {   /* 게임 안 랭킹·도감 창: 뒤로가기는 창만 닫고 게임은 그대로 */
          var sc = document.querySelector('#' + top + ' [data-sheet-close]');
          if (sc) { sc.click(); }
        }
        else if (top === 'hof') {
          var hb = document.getElementById('hof-close');
          if (hb) { hb.click(); }
        } else {
          /* 12/10 준형 님: 미니게임 실행 화면에서 뒤로가기(취소)는 바로 닫지 않고 "나가시겠습니까?" 확인 */
          askLeaveGame(top);
        }
      } else {
        switchTab('home');
      }
      sync();
    });
    /* 게임 안 X(닫기) 버튼도 확인창을 먼저 (12/10 준형 님). 앱 코드가 부르는 자동 닫기(클릭 흉내)는 그대로 통과 */
    document.addEventListener('click', function (e) {
      if (!e.isTrusted) { return; }
      var t = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!t || !/-close$/.test(t.id || '')) { return; }
      var gid = t.id.replace(/-close$/, '');
      if (['gyeongdan', 'sinsupang', 'sinsumoa', 'survival', 'duckrun', 'bobble', 'mole'].indexOf(gid) < 0) { return; }
      e.stopPropagation(); e.preventDefault();
      askLeaveGame(gid);
    }, true);
    sync();
  }

  function bindGlobal() {
    $('#modal').addEventListener('click', function (e) {
      var target = e.target;
      var closer = target && target.closest ? target.closest('[data-close]') : null;
      if (closer) { closeModal(); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (V.open) { closeViewer(); return; }
        closeModal();
      }
    });
    bindGameMenu();
    bindBackGuard();
    document.addEventListener('click', function (e) {
      var hb = e.target && e.target.closest ? e.target.closest('[data-hof-game]') : null;
      if (hb) {
        e.stopPropagation();
        /* 연못배틀보글 판에선 명예의 전당이 배틀 순위로 (12/8 준형 님) */
        if (hb.getAttribute('data-hof-game') === 'bobble' && window.YM_BOBBLE && window.YM_BOBBLE.isBattle && window.YM_BOBBLE.isBattle()) { window.YM_BOBBLE.openBattle(); return; }
        openHallOfFame(hb.getAttribute('data-hof-game'));
      }
      /* ⚔️ 연못배틀보글 카드 칩 (12/8 준형 님) — 주간 랭킹은 배틀 로비(순위표)로, 설명서는 오즈 링크가 오면 연결 */
      var brk = e.target && e.target.closest ? e.target.closest('[data-hof-battle]') : null;
      if (brk) { e.stopPropagation(); openWeeklyBoard('battle'); }
      var bgd = e.target && e.target.closest ? e.target.closest('[data-battle-guide]') : null;
      if (bgd) {
        e.stopPropagation();
        /* 연못배틀보글 설명서 (12/9 오즈·준형 님) — 앱 안 고정 사본으로 연결 (외부 링크 아님) */
        window.open('battle-bobble-guide.html', '_blank', 'noopener');
      }
    });
  }

  /* ============================================================
     🔗 외부 체험 링크 (게스트 · ?guest=TOKEN)
     ------------------------------------------------------------
     · 링크를 연 사람에게는 문파 화면을 아예 그리지 않습니다.
       (로그인·공지·채팅·도술공유·문파원·문파 랭킹·초대 코드 모두 보이지 않고, 서버로도 묻지 않습니다)
     · 미니게임 4종과 '게스트 전용 랭킹'만 보여 줍니다.
     · 유효기간이 지나도 하던 놀이를 강제로 끊지 않습니다 — 타이머 글자만 '체험 시간이 끝났어요'로
       바뀌고, 새로 열거나 새로고침하면 그때 만료 안내가 뜹니다.
     ============================================================ */

  var GUEST_GAMES = [
    { key: 'gyeongdan', mark: '🍡', name: '경단만들기', desc: '경단을 쌓아 합치는 11단계' },
    { key: 'sinsupang', mark: '🐾', name: '신수팡', desc: '세 개를 맞추는 60초 퍼즐' },
    { key: 'sinsumoa', mark: '🫧', name: '신수모아', desc: '네 개 이상 모아 터뜨리는 60초 퍼즐' },
    { key: 'survival', mark: '🦆', name: '연못 생존기', desc: '도깨비불을 피하는 한 번의 목숨' }
  ];
  var GUEST_GAME_LABEL = { all: '전체 4종', gyeongdan: '경단만들기', sinsupang: '신수팡', sinsumoa: '신수모아', survival: '연못 생존기' };
  var GUEST_MINUTES = [10, 30, 60, 1440];
  var GUEST_MINUTE_LABEL = { 10: '10분', 30: '30분', 60: '1시간', 1440: '24시간' };

  var guest = null;                       /* { token, game, expiresAt, demo, timer } */
  var glPick = { game: 'all', minutes: 10 };
  var glTickTimer = null;
  var GUEST_NICK_DEFAULT = '';

  function guestTokenFromUrl() {
    var search = String(window.location.search || '');
    if (search.indexOf('guest=') === -1) { return null; }
    var token = null;
    try { token = new URLSearchParams(search).get('guest'); } catch (e) { token = null; }
    if (!token) { return null; }
    token = String(token).trim();
    return /^[A-Za-z0-9_-]{16,64}$/.test(token) ? token : null;
  }

  function guestLinkUrl(token) {
    var base = String(window.location.href || '').split('#')[0].split('?')[0];
    return base + '?guest=' + encodeURIComponent(token);
  }

  function formatGuestRemain(ms) {
    var sec = Math.max(0, Math.ceil(ms / 1000));
    var day = Math.floor(sec / 86400); sec -= day * 86400;
    var hour = Math.floor(sec / 3600); sec -= hour * 3600;
    var min = Math.floor(sec / 60); var rest = sec - min * 60;
    if (day > 0) { return day + '일 ' + hour + '시간'; }
    if (hour > 0) { return hour + '시간 ' + min + '분'; }
    if (min > 0) { return rest > 0 ? min + '분 ' + pad(rest) + '초' : min + '분'; }
    return rest + '초';
  }

  /* ---------- 체험 모드에서 만든 '연습용' 링크 (이 기기에만) ---------- */
  function demoGuestLinks() {
    var list = store.get('guestLinks', null);
    return Array.isArray(list) ? list : [];
  }
  function saveDemoGuestLinks(list) { store.set('guestLinks', list); }
  function demoGuestFind(token) {
    var found = null;
    demoGuestLinks().forEach(function (row) {
      if (row && row.token === token) { found = row; }
    });
    return found || null;
  }
  function demoToken() {
    var bytes = new Uint8Array(16);
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < 16; i++) { bytes[i] = Math.floor(Math.random() * 256); }
    }
    return Array.prototype.map.call(bytes, function (b) {
      return ('0' + b.toString(16)).slice(-2);
    }).join('');
  }

  /* ---------- 게스트 이름 (게스트 랭킹에 올릴 이름 · 이 기기에만) ---------- */
  function guestNickname() {
    var nick = store.get('guestNick', GUEST_NICK_DEFAULT);
    return String(nick || '').trim().slice(0, 12);
  }
  function setGuestNickname(nick) {
    store.set('guestNick', String(nick || '').trim().slice(0, 12));
  }

  function askGuestNickname() {
    return new Promise(function (resolve) {
      openModal(modalTitle('체험 랭킹에 올릴 이름') +
        '<p class="lightbox__meta">1~12자 · 이 이름으로 <b>게스트 랭킹</b>에 올라요. 연못 문파 랭킹과는 따로 쌓여요.</p>' +
        '<label class="field" style="margin-top:12px"><span class="field__label">이름</span>' +
        '<input class="field__input" id="gl-ask-nick" type="text" maxlength="12" placeholder="예: 연꽃손님" enterkeyhint="done"></label>' +
        '<div class="lightbox__actions">' +
        '<button type="button" class="btn btn--primary" id="gl-ask-ok">이 이름으로 올리기</button>' +
        '<button type="button" class="btn btn--ghost" id="gl-ask-cancel">그만두기</button>' +
        '</div>');
      var input = $('#gl-ask-nick');
      var finish = function (value) {
        closeModal();
        if (value) {
          setGuestNickname(value);
          var shown = $('#guest-nick');
          if (shown) { shown.value = value; }
        }
        resolve(value);
      };
      var ok = $('#gl-ask-ok');
      var cancel = $('#gl-ask-cancel');
      if (ok) {
        ok.addEventListener('click', function () {
          var value = String((input && input.value) || '').trim().slice(0, 12);
          if (!value) { if (input) { input.focus(); } return; }
          finish(value);
        });
      }
      if (cancel) { cancel.addEventListener('click', function () { finish(''); }); }
      if (input) {
        input.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') { e.preventDefault(); if (ok) { ok.click(); } }
        });
        window.setTimeout(function () { input.focus(); }, 60);
      }
    });
  }

  /* ---------- 게스트 점수 · 게스트 랭킹 ---------- */
  function guestMetaOf(gameKey, extra) {
    if (typeof extra === 'number') {
      return gameKey === 'gyeongdan' ? { tier: extra } : { combo: extra };
    }
    return (extra && typeof extra === 'object') ? extra : {};
  }

  function demoGuestScores(gameKey) {
    var all = store.get('guestScores', null) || {};
    return Array.isArray(all[gameKey]) ? all[gameKey] : [];
  }
  function demoGuestSubmit(gameKey, nick, score, meta) {
    var all = store.get('guestScores', null) || {};
    var rows = Array.isArray(all[gameKey]) ? all[gameKey] : [];
    var mine = null;
    rows.forEach(function (row) { if (row.nickname.toLowerCase() === nick.toLowerCase()) { mine = row; } });
    var isNew = false;
    if (!mine) {
      rows.push({ nickname: nick, score: score, meta: meta, at: Date.now() });
      isNew = score > 0;
    } else if (score > mine.score) {
      mine.score = score; mine.meta = meta; mine.at = Date.now(); isNew = true;
    }
    all[gameKey] = rows;
    store.set('guestScores', all);
    var best = 0;
    rows.forEach(function (row) { if (row.nickname.toLowerCase() === nick.toLowerCase()) { best = row.score; } });
    var rank = 1;
    rows.forEach(function (row) { if (row.score > best) { rank += 1; } });
    return { ok: true, nickname: nick, score: best, best_score: best, is_new_best: isNew, rank: rank };
  }
  function demoGuestRanking(gameKey) {
    var rows = demoGuestScores(gameKey).slice();
    rows.sort(function (a, b) {
      if (b.score !== a.score) { return b.score - a.score; }
      return (a.at || 0) - (b.at || 0);
    });
    return rows.slice(0, 20).map(function (row, index) {
      return { rank: index + 1, nickname: row.nickname, score: row.score, meta: row.meta || {}, created_at: new Date(row.at || Date.now()).toISOString() };
    });
  }

  function guestSubmitScore(gameKey, score, extra) {
    if (!guest || !guest.token) { return Promise.reject(new Error('체험 링크가 닫혔어요. 새 링크를 받아 주세요.')); }
    var send = function (nick) {
      if (!nick) { return Promise.reject(new Error('이름을 적지 않아 랭킹에 올리지 않았어요.')); }
      var meta = guestMetaOf(gameKey, extra);
      if (guest.demo) { return Promise.resolve(demoGuestSubmit(gameKey, nick, Math.floor(score), meta)); }
      return DB.guest.submitScore(guest.token, gameKey, nick, Math.floor(score), meta).then(function (res) {
        return res || null;
      });
    };
    var nick = guestNickname();
    return nick ? send(nick) : askGuestNickname().then(send);
  }

  function guestRanking(gameKey) {
    if (!guest || !guest.token) { return Promise.reject(new Error('체험 링크가 닫혔어요. 새 링크를 받아 주세요.')); }
    if (guest.demo) { return Promise.resolve(demoGuestRanking(gameKey)); }
    return DB.guest.ranking(guest.token, gameKey, 20).then(function (rows) {
      return Array.isArray(rows) ? rows : [];
    });
  }

  /* ---------- 게스트 화면 ---------- */
  function showGuestView() {
    $('#auth-view').hidden = true;
    $('#main-view').hidden = true;
    var view = $('#guest-view');
    if (view) { view.hidden = false; }
  }

  function renderGuestLoading() {
    var host = $('#guest-body');
    if (!host) { return; }
    host.innerHTML = '<div class="guest__card guest__card--loading">' +
      '<div class="guest__mark">' + ART.mark(44) + '</div>' +
      '<p class="guest__loading">체험 링크를 확인하는 중이에요…</p></div>';
  }

  function renderGuestClosed(reason) {
    var host = $('#guest-body');
    if (!host) { return; }
    var hint = {
      expired: '링크를 보내 준 분께 새 링크를 부탁해 주세요.',
      revoked: '이 링크는 더 이상 쓸 수 없어요 · 새 링크를 부탁해 주세요.',
      invalid: '주소가 잘못되었거나 지워진 링크예요.',
      error: '연결을 확인한 뒤 이 주소로 다시 열어 주세요.'
    }[reason] || '주소가 잘못되었거나 지워진 링크예요.';
    host.innerHTML = '<div class="guest__card guest__card--closed">' +
      '<div class="guest__mark">' + ART.mark(44) + '</div>' +
      '<p class="kicker">도깨비의 세계</p>' +
      '<h1 class="guest__title">체험 링크를 열 수 없어요</h1>' +
      '<p class="guest__closed-line">이 체험 링크는 기간이 만료되었거나<br>사용할 수 없어요.</p>' +
      '<p class="guest__closed-hint">' + hint + '</p>' +
      '</div>';
  }

  function guestGameCardsHtml(allowed) {
    var keys = allowed === 'all' ? GUEST_GAMES.map(function (g) { return g.key; }) : [allowed];
    var solo = keys.length === 1;
    return GUEST_GAMES.filter(function (g) { return keys.indexOf(g.key) !== -1; }).map(function (g) {
      return '<button type="button" class="guest-game' + (solo ? ' guest-game--solo' : '') + '" data-guest-game="' + g.key + '">' +
        '<span class="guest-game__mark" aria-hidden="true">' + g.mark + '</span>' +
        '<span class="guest-game__body"><b>' + esc(g.name) + '</b><em>' + esc(g.desc) + '</em></span>' +
        '<span class="guest-game__play">' + (solo ? '바로 시작' : '시작') + '</span>' +
        '</button>';
    }).join('');
  }

  function renderGuestHome() {
    var host = $('#guest-body');
    if (!host || !guest) { return; }
    var nick = guestNickname();
    host.innerHTML = '<div class="guest__card">' +
      '<div class="guest__mark">' + ART.mark(44) + '</div>' +
      '<p class="kicker">도깨비의 세계</p>' +
      '<h1 class="guest__title">연못 미니게임 체험</h1>' +
      '<p class="guest__sub">문파원이 아닌 분께 잠깐 열어 둔 놀이터예요</p>' +
      '<div class="guest__timer" id="guest-timer" role="timer" aria-live="off">' +
      '<span class="guest__timer-dot" aria-hidden="true"></span>' +
      '<span id="guest-remain">체험 시간을 확인하는 중이에요…</span></div>' +
      '<div class="guest__nick">' +
      '<label class="guest__nick-label" for="guest-nick">체험 랭킹에 올릴 이름</label>' +
      '<input class="guest__nick-input" id="guest-nick" type="text" maxlength="12" placeholder="예: 연꽃손님" value="' + esc(nick) + '" autocomplete="off" enterkeyhint="done">' +
      '<p class="guest__nick-hint">이 이름으로 <b>게스트 전용 랭킹</b>에 올라요 · 연못 문파 랭킹과는 따로 쌓여요</p>' +
      '</div>' +
      '<div class="guest__games">' + guestGameCardsHtml(guest.game) + '</div>' +
      '<p class="guest__note">연못 문파의 공지·채팅·도술공유·문파원·문파 랭킹은 보이지 않아요. 놀이 기록은 이 기기에만 임시로 남습니다.</p>' +
      '</div>';

    var input = $('#guest-nick');
    if (input) {
      input.addEventListener('change', function () { setGuestNickname(input.value); });
      input.addEventListener('blur', function () { setGuestNickname(input.value); });
    }
    $$('#guest-body [data-guest-game]').forEach(function (btn) {
      btn.addEventListener('click', function () { openGuestGame(btn.getAttribute('data-guest-game')); });
    });
    tickGuestTimer();
  }

  function tickGuestTimer() {
    var label = $('#guest-remain');
    if (!guest || !label) { return; }
    var wrap = $('#guest-timer');
    var left = guest.expiresAt - Date.now();
    if (left > 0) {
      label.textContent = '체험 종료까지 ' + formatGuestRemain(left) + ' 남음';
      if (wrap) { wrap.classList.remove('is-over'); }
    } else {
      label.textContent = '체험 시간이 끝났어요 · 하던 놀이는 이어서 할 수 있어요';
      if (wrap) { wrap.classList.add('is-over'); }
    }
  }

  function startGuestTimer() {
    if (guest && guest.timer) { window.clearInterval(guest.timer); }
    if (!guest) { return; }
    guest.timer = window.setInterval(tickGuestTimer, 1000);
    tickGuestTimer();
  }

  function openGuestSession(token, game, remainMs, demo) {
    guest = {
      token: token,
      game: (game === 'gyeongdan' || game === 'sinsupang' || game === 'sinsumoa' || game === 'survival') ? game : 'all',
      expiresAt: Date.now() + Math.max(0, Number(remainMs) || 0),
      demo: !!demo,
      timer: null
    };
    renderGuestHome();
    startGuestTimer();
  }

  function startGuest(token) {
    S.mode = 'guest';
    document.title = '연못 · 미니게임 체험';
    showGuestView();
    renderGuestLoading();

    var demo = demoGuestFind(token);
    var verified = (DB && DB.guest && typeof DB.guest.verify === 'function')
      ? DB.guest.verify(token)
      : Promise.reject(new Error('연결 없음'));

    verified.then(function (res) {
      if (res && res.valid === true) {
        openGuestSession(token, res.game, Math.max(1, Number(res.remaining_seconds) || 1) * 1000, false);
        return;
      }
      if (demo) {
        openGuestSession(token, demo.game, Math.max(0, Number(demo.expiresAt) - Date.now()), true);
        return;
      }
      renderGuestClosed(res && res.reason);
    }, function () {
      if (demo) {
        openGuestSession(token, demo.game, Math.max(0, Number(demo.expiresAt) - Date.now()), true);
        return;
      }
      renderGuestClosed('error');
    });
  }

  function guestGameOptions(gameKey) {
    return {
      live: false,
      guestMode: true,
      nickname: guestNickname(),
      onToast: toast,
      avatarHtml: function () { return ''; },
      submitGuestScore: function (score, extra) { return guestSubmitScore(gameKey, score, extra); },
      listGuestRanking: function () { return guestRanking(gameKey); }
    };
  }

  function openGuestGame(gameKey) {
    if (!guest || !guest.token) { return; }
    if (guest.game !== 'all' && guest.game !== gameKey) { return; }
    if (gameKey === 'gyeongdan') {
      var G = window.YM_GYEONGDAN;
      if (!G) { toast('경단만들기를 불러오지 못했어요. 새로고침해 주세요.'); return; }
      G.open(guestGameOptions('gyeongdan'));
      return;
    }
    if (gameKey === 'sinsupang') {
      var P = window.YM_SINSUPANG;
      if (!P) { toast('신수팡을 불러오지 못했어요. 새로고침해 주세요.'); return; }
      P.open(guestGameOptions('sinsupang'));
      return;
    }
    if (gameKey === 'sinsumoa') {
      var M = window.YM_SINSUMOA;
      if (!M) { toast('신수모아를 불러오지 못했어요. 새로고침해 주세요.'); return; }
      M.open(guestGameOptions('sinsumoa'));
      return;
    }
    if (gameKey === 'survival') {
      var V = window.YM_SURVIVAL;
      if (!V) { toast('연못 생존기를 불러오지 못했어요. 새로고침해 주세요.'); return; }
      V.open(guestGameOptions('survival'));
    }
  }

  /* ---------- 문주·운영진: 체험 링크 만들기 (내정보) ---------- */
  function canManageGuestLinks() {
    if (S.mode === 'guest') { return false; }
    if (!isLive()) { return true; }   /* 체험 모드 — 이 기기에서만 연습 */
    return !!(S.me && (S.me.role === 'admin' || S.me.role === 'officer'));
  }

  function guestLinksCardHtml() {
    var demo = !isLive();
    var gameChips = ['all', 'survival', 'sinsumoa', 'sinsupang', 'gyeongdan'].map(function (key) {
      var on = glPick.game === key;
      return '<button type="button" class="chip' + (on ? ' is-active' : '') + '" data-gl-game="' + key +
        '" aria-pressed="' + on + '">' + esc(GUEST_GAME_LABEL[key]) + '</button>';
    }).join('');
    var minChips = GUEST_MINUTES.map(function (min) {
      var on = glPick.minutes === min;
      return '<button type="button" class="chip' + (on ? ' is-active' : '') + '" data-gl-min="' + min +
        '" aria-pressed="' + on + '">' + esc(GUEST_MINUTE_LABEL[min]) + '</button>';
    }).join('');
    return '<div class="menu-card guest-links" id="guest-links-card">' +
      '<h3 class="menu-card__title">🔗 외부 체험 링크</h3>' +
      '<div class="guest-links__body">' +
      '<p class="guest-links__lead">문파원이 아닌 분께 <b>미니게임만</b> 보여 주는 기간제한 링크예요. 공지·채팅·도술공유·문파원·문파 랭킹은 링크로도 보이지 않아요.</p>' +
      '<div class="guest-links__field"><span class="guest-links__label">게임</span>' +
      '<div class="guest-links__chips" id="gl-games" role="group" aria-label="체험할 게임">' + gameChips + '</div></div>' +
      '<div class="guest-links__field"><span class="guest-links__label">기간</span>' +
      '<div class="guest-links__chips" id="gl-minutes" role="group" aria-label="링크 유효기간">' + minChips + '</div></div>' +
      '<button type="button" class="btn btn--primary btn--small guest-links__make" id="gl-make">링크 만들고 복사</button>' +
      (demo ? '<p class="guest-links__demo">체험 모드예요 · 이 기기에서만 만들어 보고 열어 볼 수 있어요.</p>' : '') +
      '<div class="guest-links__list" id="gl-list"><p class="guest-links__empty">아직 만든 링크가 없어요</p></div>' +
      '</div></div>';
  }

  function updateGuestLinkBadges() {
    $$('#gl-list .gl-item').forEach(function (item) {
      var badge = $('[data-gl-remain]', item);
      if (!badge || item.getAttribute('data-gl-dead') === '1') { return; }
      var until = Number(item.getAttribute('data-until') || 0);
      var left = until - Date.now();
      if (left > 0) {
        badge.textContent = formatGuestRemain(left) + ' 남음';
        badge.classList.remove('is-over');
        item.classList.remove('is-over');
      } else {
        badge.textContent = '만료됨';
        badge.classList.add('is-over');
        item.classList.add('is-over');
        var stop = $('[data-gl-revoke]', item);
        if (stop) {
          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'btn btn--quiet btn--small';
          delBtn.setAttribute('data-gl-del', '');
          delBtn.textContent = '삭제';
          stop.parentNode.replaceChild(delBtn, stop);
        }
      }
    });
  }

  function renderGuestLinkItems(rows) {
    var box = $('#gl-list');
    if (!box) { return; }
    if (!rows.length) {
      box.innerHTML = '<p class="guest-links__empty">아직 만든 링크가 없어요</p>';
      return;
    }
    box.innerHTML = rows.map(function (row) {
      var until = row.expires_at ? Date.parse(row.expires_at) : Number(row.expiresAt || 0);
      if (!until || isNaN(until)) { until = 0; }
      var dead = !!row.revoked || until <= Date.now();
      var url = guestLinkUrl(row.token);
      return '<div class="gl-item' + (dead ? ' is-over' : '') + '" data-gl-id="' + esc(row.id) +
        '" data-gl-token="' + esc(row.token) + '" data-until="' + until + '"' +
        (dead ? ' data-gl-dead="1"' : '') + '>' +
        '<div class="gl-item__top"><b class="gl-item__game">' + esc(GUEST_GAME_LABEL[row.game] || row.game) + '</b>' +
        '<span class="gl-item__badge' + (dead ? ' is-over' : '') + '" data-gl-remain>' +
        (dead ? '만료됨' : '확인 중') + '</span></div>' +
        '<p class="gl-item__url">' + esc(url) + '</p>' +
        '<div class="gl-item__acts">' +
        '<button type="button" class="btn btn--ghost btn--small" data-gl-copy>링크 복사</button>' +
        (dead
          ? '<button type="button" class="btn btn--quiet btn--small" data-gl-del>삭제</button>'
          : '<button type="button" class="btn btn--quiet btn--small" data-gl-revoke>만료시키기</button>') +
        '</div></div>';
    }).join('');
    updateGuestLinkBadges();
  }

  /** 체험 링크 기능이 아직 서버에 없을 때(PGRST202)는 실행할 SQL 파일을 알려 줍니다. */
  function guestLinkErrorMessage(err) {
    var code = String((err && err.code) || '');
    var msg = String((err && err.message) || '');
    if (code === 'PGRST202' || msg.indexOf('Could not find the function') !== -1
        || msg.indexOf('이 기능이 아직') !== -1) {
      return '서버에 체험 링크 기능이 아직 준비되지 않았어요 · supabase/migration-guest-links.sql 을 실행해 주세요.';
    }
    return errorMessage(err);
  }

  function refreshGuestLinkList() {
    var box = $('#gl-list');
    if (!box) { return; }
    if (!isLive()) { renderGuestLinkItems(demoGuestLinks()); return; }
    box.innerHTML = '<p class="guest-links__empty">링크를 불러오는 중이에요…</p>';
    DB.guest.list().then(function (rows) {
      renderGuestLinkItems(Array.isArray(rows) ? rows : []);
    }, function (err) {
      box.innerHTML = '<p class="guest-links__empty">' + esc(guestLinkErrorMessage(err)) + '</p>';
    });
  }

  function copyText(text) {
    return new Promise(function (resolve) {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(function () { resolve(true); }, function () { resolve(fallbackCopyText(text)); });
        return;
      }
      resolve(fallbackCopyText(text));
    });
  }
  function fallbackCopyText(text) {
    try {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', 'readonly');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(area);
      return !!ok;
    } catch (e) { return false; }
  }

  function showGuestLinkModal(url, minutes) {
    openModal(modalTitle('체험 링크가 만들어졌어요') +
      '<p class="lightbox__meta">' + esc(GUEST_MINUTE_LABEL[minutes] || '') + ' 동안 열려 있어요 · 링크를 길게 눌러 복사해 보내 주세요.</p>' +
      '<p class="gl-modal__url" id="gl-modal-url">' + esc(url) + '</p>' +
      '<div class="lightbox__actions">' +
      '<button type="button" class="btn btn--primary" id="gl-modal-copy">복사</button>' +
      '<button type="button" class="btn btn--ghost" data-close="1">닫기</button></div>');
    var btn = $('#gl-modal-copy');
    if (btn) {
      btn.addEventListener('click', function () {
        copyText(url).then(function (ok) {
          toast(ok ? '체험 링크를 복사했어요' : '길게 눌러 복사해 주세요');
        });
      });
    }
  }

  function createGuestLink() {
    var btn = $('#gl-make');
    if (!btn || btn.getAttribute('aria-busy') === 'true') { return; }
    var label = btn.textContent;
    btn.setAttribute('aria-busy', 'true');
    btn.textContent = '링크 만드는 중…';
    var done = function () {
      btn.removeAttribute('aria-busy');
      btn.textContent = label;
    };

    if (!isLive()) {
      var token = demoToken();
      var list = demoGuestLinks();
      list.unshift({
        id: token.slice(0, 8), token: token, game: glPick.game, minutes: glPick.minutes,
        createdAt: Date.now(), expiresAt: Date.now() + glPick.minutes * 60000, revoked: false
      });
      saveDemoGuestLinks(list);
      done();
      refreshGuestLinkList();
      copyText(guestLinkUrl(token)).then(function (ok) {
        if (!ok) { showGuestLinkModal(guestLinkUrl(token), glPick.minutes); }
        else { toast('체험 링크를 만들었어요 · ' + GUEST_MINUTE_LABEL[glPick.minutes] + ' 동안 열려요'); }
      });
      return;
    }

    DB.guest.create(glPick.game, glPick.minutes).then(function (res) {
      done();
      refreshGuestLinkList();
      var url = guestLinkUrl(res.token);
      copyText(url).then(function (ok) {
        if (!ok) { showGuestLinkModal(url, glPick.minutes); }
        else { toast('체험 링크를 만들었어요 · ' + GUEST_MINUTE_LABEL[glPick.minutes] + ' 동안 열려요 · 복사했어요'); }
      });
    }, function (err) {
      done();
      toast(guestLinkErrorMessage(err));
    });
  }

  function revokeGuestLink(id, token) {
    openModal(modalTitle('이 링크를 지금부터 못 쓰게 할까요?') +
      '<p class="lightbox__meta">기간이 남아 있어도 바로 닫혀요. 이미 들어와 놀고 있는 사람의 화면은 그대로 이어져요.</p>' +
      '<div class="lightbox__actions">' +
      '<button type="button" class="btn btn--primary" id="gl-revoke-ok">만료시키기</button>' +
      '<button type="button" class="btn btn--ghost" data-close="1">그대로 두기</button></div>');
    var ok = $('#gl-revoke-ok');
    if (!ok) { return; }
    ok.addEventListener('click', function () {
      ok.setAttribute('disabled', 'disabled');
      if (!isLive()) {
        var list = demoGuestLinks();
        list.forEach(function (row) { if (row.id === id || row.token === token) { row.revoked = true; } });
        saveDemoGuestLinks(list);
        closeModal();
        refreshGuestLinkList();
        toast('체험 링크를 만료시켰어요');
        return;
      }
      DB.guest.revoke(id).then(function () {
        closeModal();
        refreshGuestLinkList();
        toast('체험 링크를 만료시켰어요');
      }, function (err) {
        ok.removeAttribute('disabled');
        toast(guestLinkErrorMessage(err));
      });
    });
  }

  function deleteGuestLink(id) {
    openModal(modalTitle('만료된 링크를 목록에서 지울까요?') +
      '<p class="lightbox__meta">링크만 지워지고 게스트 랭킹 기록은 그대로 남아요. 한 번 지우면 되돌릴 수 없어요.</p>' +
      '<div class="lightbox__actions">' +
      '<button type="button" class="btn btn--primary" id="gl-del-ok">삭제하기</button>' +
      '<button type="button" class="btn btn--ghost" data-close="1">그대로 두기</button></div>');
    var ok = $('#gl-del-ok');
    if (!ok) { return; }
    ok.addEventListener('click', function () {
      ok.setAttribute('disabled', 'disabled');
      if (!isLive()) {
        var list = demoGuestLinks().filter(function (row) { return row.id !== id; });
        saveDemoGuestLinks(list);
        closeModal();
        refreshGuestLinkList();
        toast('만료된 체험 링크를 지웠어요');
        return;
      }
      DB.guest.del(id).then(function () {
        closeModal();
        refreshGuestLinkList();
        toast('만료된 체험 링크를 지웠어요');
      }, function (err) {
        ok.removeAttribute('disabled');
        closeModal();
        toast(guestLinkDeleteErrorMessage(err));
      });
    });
  }

  /** v63 삭제 RPC가 아직 서버에 없을 때(PGRST202)는 실행할 SQL 파일을 알려 줍니다. */
  function guestLinkDeleteErrorMessage(err) {
    var code = String((err && err.code) || '');
    var msg = String((err && err.message) || '');
    if (code === 'PGRST202' || msg.indexOf('Could not find the function') !== -1) {
      return '서버에 링크 삭제 기능이 아직 준비되지 않았어요 · supabase/migration-v63-delete-guest-link.sql 을 실행해 주세요.';
    }
    return guestLinkErrorMessage(err);
  }

  function bindGuestLinksCard() {
    if (!$('#guest-links-card')) { return; }

    var gameChips = $$('#gl-games .chip');
    gameChips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        glPick.game = chip.getAttribute('data-gl-game') || 'all';
        gameChips.forEach(function (c) {
          var on = c === chip;
          c.classList.toggle('is-active', on);
          c.setAttribute('aria-pressed', String(on));
        });
      });
    });

    var minChips = $$('#gl-minutes .chip');
    minChips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        glPick.minutes = Number(chip.getAttribute('data-gl-min')) || 10;
        minChips.forEach(function (c) {
          var on = c === chip;
          c.classList.toggle('is-active', on);
          c.setAttribute('aria-pressed', String(on));
        });
      });
    });

    var make = $('#gl-make');
    if (make) { make.addEventListener('click', createGuestLink); }

    var list = $('#gl-list');
    if (list) {
      list.addEventListener('click', function (e) {
        var target = e.target && e.target.closest ? e.target.closest('[data-gl-copy], [data-gl-revoke], [data-gl-del]') : null;
        if (!target) { return; }
        var item = target.closest('.gl-item');
        if (!item) { return; }
        var token = item.getAttribute('data-gl-token') || '';
        var id = item.getAttribute('data-gl-id') || '';
        if (target.hasAttribute('data-gl-copy')) {
          copyText(guestLinkUrl(token)).then(function (ok) {
            toast(ok ? '체험 링크를 복사했어요' : '길게 눌러 복사해 주세요');
          });
          return;
        }
        if (target.hasAttribute('data-gl-del')) {
          deleteGuestLink(id);
          return;
        }
        revokeGuestLink(id, token);
      });
    }

    window.clearInterval(glTickTimer);
    glTickTimer = window.setInterval(updateGuestLinkBadges, 1000);
    refreshGuestLinkList();
  }

  /* v64 — 상단 「🌸 연못」 누르면 최신 버전 캐시까지 받아 새로고침 (로그인 세션 localStorage 는 그대로) */
  var clearYeonmotCaches = function () {
    if (!('caches' in window)) { return Promise.resolve(); }
    return caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key.indexOf('yeonmot-munpa-') === 0) { return caches.delete(key); }
        return null;
      }));
    });
  };
  function bindAppRefresh() {
    var btn = $('#refresh-app-btn');
    if (!btn) { return; }
    btn.addEventListener('click', function () {
      if (btn.getAttribute('aria-busy') === 'true') { return; }
      btn.setAttribute('aria-busy', 'true');
      toast('최신 버전을 확인하고 있어요…');
      var reload = function () { location.reload(); };
      var finish = function () {
        /* 오프라인이면 캐시를 지우지 않고 그대로 새로고침 (설치된 앱이 깨지지 않게) */
        if (navigator.onLine === false) { reload(); return; }
        clearYeonmotCaches().then(reload, reload);
      };
      if (!('serviceWorker' in navigator)) { finish(); return; }
      navigator.serviceWorker.getRegistration().then(function (reg) {
        if (!reg) { finish(); return; }
        reg.update().then(function () {
          if (reg.waiting) { reg.waiting.postMessage({ type: 'SKIP_WAITING' }); }
          finish();
        }, finish);
      }, finish);
    });
  }

  if ('serviceWorker' in navigator && window.location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* offline is optional */ });
    });
  }

  /* v110 — 새 버전 감지 · 안내 배너 · 안전한 시점 자동 전환
     · 새 워커가 waiting이 되면 배너를 띄우고, 글 작성 중/게임 중/구매 등 RPC 진행 중이 아닐 때만 자동 전환
     · [지금 업데이트]도 진행 중 RPC는 끊지 않고, 작성/게임 중에는 손실을 알리는 확인을 한 번 더 거침
     · 다른 탭을 강제로 새로고침하지 않음(controllerchange 리스너를 두지 않음) */
  function bindAutoUpdate() {
    if (!('serviceWorker' in navigator) || window.location.protocol.indexOf('http') !== 0) { return; }
    var banner = $('#update-banner');
    if (!banner) { return; }
    var msgEl = $('#update-banner-msg');
    var waitingWorker = null;
    var pending = false;
    /* v123 — 버튼 없는 자동 전환 (준형 12/1): 안전할 때만 「5초 후 새로고침」 문구를 띄우고 5초 뒤 전환.
       글 작성·게임·서버 요청 중에는 문구가 거짓이 되지 않게 대기 안내만 띄우고 30초 주기가 다시 확인한다 */
    var MSG_WAIT = '✨ 새 버전이 도착했어요 · 지금 하는 일이 끝나면 자동으로 바뀔게요';
    var MSG_SOON = '✨ 새 버전이 도착했어요 · 5초 후 새로고침됩니다';

    function isWriting() {
      var modal = $('#modal');
      if (modal && !modal.hidden) { return true; }
      /* 포커스 여부와 무관하게, 화면에 보이는 글 입력칸에 내용이 있으면 작성 중으로 본다
         (긴 글을 쓰다 다른 곳을 눌러 포커스가 빠져도 잃지 않게) */
      var fields = document.querySelectorAll('textarea, input');
      for (var i = 0; i < fields.length; i++) {
        var f = fields[i];
        var t = (f.type || 'text').toLowerCase();
        if (t === 'password' || t === 'number' || t === 'checkbox' || t === 'radio' || t === 'hidden' || t === 'file') { continue; }
        if (f.readOnly || f.disabled) { continue; }
        if (f.offsetParent === null) { continue; }
        if ((f.value || '').length > 0) { return true; }
      }
      return false;
    }
    function unsafeReason() {
      if ((window.YM_RPC_BUSY || 0) > 0) { return 'rpc'; }
      if (window.YM_GAME_ACTIVE) { return 'game'; }
      if (isWriting()) { return 'write'; }
      return null;
    }
    var autoTimer = 0;
    function scheduleAuto() {
      if (!pending || autoTimer) { return; }
      /* 게임이 떠 있는 동안에는 배너 문구도 띄우지 않는다(화면 가림) — 게임이 닫히면 30초 주기가 다시 띄움 */
      if (window.YM_GAME_ACTIVE) { banner.hidden = true; return; }
      if (unsafeReason()) { banner.hidden = false; if (msgEl) { msgEl.textContent = MSG_WAIT; } return; }
      if (msgEl) { msgEl.textContent = MSG_SOON; }
      autoTimer = window.setTimeout(function () {
        autoTimer = 0;
        if (!pending) { return; }
        if (unsafeReason()) { if (msgEl) { msgEl.textContent = MSG_WAIT; } return; }
        applyUpdate(true);
      }, 5000);
    }
    function markPending() {
      pending = true;
      banner.hidden = !!window.YM_GAME_ACTIVE;   // 게임 중에는 숨긴 채 대기
      scheduleAuto();
    }
    var applying = false;
    var applyingOverlay = null;
    function showUpdatingNotice() {
      /* v112 — 「업데이트 중」 안내를 2.5초 실제로 보여 준 뒤 새로고침 (준형: 2~3초 노출 요청)
         기존에는 토스트 후 0.1초 만에 새로고침돼 안내가 보이지 않았다 */
      banner.hidden = true;
      applyingOverlay = document.createElement('div');
      applyingOverlay.className = 'update-overlay';
      applyingOverlay.setAttribute('role', 'alert');
      applyingOverlay.innerHTML = '<div class="update-overlay__card">' +
        '<p class="update-overlay__title">새 버전으로 업데이트 중이에요…</p>' +
        '<p class="update-overlay__sub">잠시 뒤 자동으로 새로고침돼요</p></div>';
      document.body.appendChild(applyingOverlay);
    }
    function applyUpdate(fromAuto) {
      if (applying) { return; }
      applying = true;
      showUpdatingNotice();
      /* 새 워커는 이미 활성화돼 새 캐시를 들고 있으므로 새로고침만으로 새 버전이 된다.
         (드물게 waiting 워커가 남아 있으면 깨운 뒤 새로고침) */
      if (waitingWorker) { waitingWorker.postMessage({ type: 'SKIP_WAITING' }); }
      window.setTimeout(function () {
        /* 자동 전환은 2.5초 사이에 다시 위험해졌으면(예: 그 사이 글 입력) 멈추고 배너로 되돌린다.
           수동 확인(손실 동의) 뒤에는 그대로 새로고침한다 */
        if (fromAuto && unsafeReason()) {
          applying = false;
          if (applyingOverlay) { applyingOverlay.remove(); applyingOverlay = null; }
          banner.hidden = false;
          if (msgEl) { msgEl.textContent = MSG_WAIT; }
          scheduleAuto();
          return;
        }
        location.reload();
      }, 2500);
    }

    /* ready는 활성 워커가 생기면 그 등록을 돌려준다 — 첫 방문에는 getRegistration()이
       아직 등록을 못 찾아(null) 안내가 영구히 꺼지는 경쟁을 피하기 위함 */
    navigator.serviceWorker.ready.then(function (reg) {
      if (!reg) { return; }
      /* 이미 대기 중인 새 워커가 있으면 바로 안내 (다른 탭이 받아둔 경우) */
      if (reg.waiting && navigator.serviceWorker.controller) {
        waitingWorker = reg.waiting;
        markPending();
      }
      reg.addEventListener('updatefound', function () {
        /* 첫 방문의 최초 설치는 업데이트가 아님 — 이 탭을 이미 지배하는 워커가 있을 때만 */
        if (!navigator.serviceWorker.controller) { return; }
        var w = reg.installing;
        if (!w) { return; }
        w.addEventListener('statechange', function () {
          /* 새 워커는 install 즉시 skipWaiting으로 활성화되므로 waiting 상태를 요구하지 않고,
             installed/activated 어느 쪽이든 감지되면 새 버전 도착으로 본다 */
          if ((w.state === 'installed' || w.state === 'activated') && !pending) {
            waitingWorker = reg.waiting;
            markPending();
          }
        });
      });
      /* 다른 탭이 먼저 새 버전을 적용하면 이 탭의 지배 워커도 바뀐다 —
         이 탭을 강제로 새로고침하지는 않고, 안내 뒤 이 탭이 안전해지면 스스로 새로고침.
         v116 — 첫 방문 오탐 수정: 이 탭을 지배하는 워커가 없던 상태에서의 최초 claim은
         「새 버전」이 아니라 최초 설치이므로 1회는 무시한다 (오둥이 12/1 지적) */
      var hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (!hadController) { hadController = true; return; }
        if (!pending) { markPending(); }
      });
      /* 탭으로 돌아올 때와 30분마다 새 버전 확인 */
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) { reg.update().catch(function () {}); }
        scheduleAuto();
      });
      window.setInterval(function () { reg.update().catch(function () {}); }, 30 * 60 * 1000);
      window.setInterval(scheduleAuto, 30 * 1000);
    }).catch(function () {});
  }

  bindInstall();
  bindAppRefresh();
  bindAutoUpdate();
  renderInstallBanners();

  document.addEventListener('DOMContentLoaded', init);
})();

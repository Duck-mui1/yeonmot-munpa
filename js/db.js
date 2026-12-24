/* 연못 — Supabase 연결 계층
 *
 *  · 앱에 필요한 모든 서버 호출(RPC · 조회 · 실시간 구독)을 이 파일 하나에 모았습니다.
 *  · 공개용(publishable) 키만 씁니다. 개인 식별 정보는 서버에 보내지 않습니다.
 *    (닉네임 · PIN → PIN 은 서버에서 bcrypt 해시로만 저장)
 *  · 화면 코드는 YM_DB 의 메서드만 부르고, 오류는 message 가 한국어인 Error 로 올라옵니다.
 *
 *  설정 바꾸기: 아래 SUPABASE_URL · SUPABASE_KEY 만 바꾸면 됩니다.
 */
(function () {
  'use strict';

  var SUPABASE_URL = 'https://cwkyvpummgwelylcaayy.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_UqsgxOOkRAmkL3tAqNQUdw_IfC5A9t2';

  // 테스트 · 다른 프로젝트로 옮길 때: <script>window.YM_SUPABASE = {url, key}</script> 를 먼저 두면 그 값이 우선합니다.
  var override = window.YM_SUPABASE || {};
  var BASE = String(override.url || SUPABASE_URL).replace(/\/+$/, '');
  var KEY = override.key || SUPABASE_KEY;

  var TIMEOUT = 20000;

  function failure(message, cause) {
    var err = new Error(message);
    if (cause) { err.cause = cause; }
    return err;
  }

  function request(path, options) {
    var opts = options || {};
    var controller = null;
    var timer = null;
    if (typeof window.AbortController === 'function') {
      controller = new window.AbortController();
      timer = window.setTimeout(function () { controller.abort(); }, TIMEOUT);
    }

    var headers = {
      'apikey': KEY,
      'Authorization': 'Bearer ' + KEY,
      'Accept': 'application/json'
    };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (opts.prefer) { headers['Prefer'] = opts.prefer; }

    return window.fetch(BASE + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      cache: 'no-store',
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (timer) { window.clearTimeout(timer); }
      return res.text().then(function (text) {
        var data = null;
        if (text) {
          try { data = JSON.parse(text); } catch (e) { data = null; }
        }
        if (!res.ok) {
          var message = data && (data.message || data.error_description || data.msg);
          if (!message) {
            message = res.status === 404
              ? '서버에 문파 자료가 아직 준비되지 않았어요. 관리자에게 알려 주세요.'
              : '연못과 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
          }
          if (res.status === 404 && data && data.code === 'PGRST202') {
            message = '서버에 이 기능이 아직 준비되지 않았어요. supabase/schema.sql 을 실행해 주세요.';
          }
          var err = failure(message);
          err.code = (data && data.code) || String(res.status);
          err.status = res.status;
          throw err;
        }
        return data;
      });
    }, function (err) {
      if (timer) { window.clearTimeout(timer); }
      if (err && err.name === 'AbortError') {
        throw failure('연못이 조용해서 응답이 없어요. 잠시 뒤 다시 시도해 주세요.', err);
      }
      throw failure('인터넷 연결을 확인해 주세요.', err);
    });
  }

  /* ---------------- RPC ---------------- */
  function rpc(name, args) {
    /* v110: 진행 중인 RPC(구매 등) 개수 — 자동 업데이트가 요청을 끊지 않게 하는 표시 */
    window.YM_RPC_BUSY = (window.YM_RPC_BUSY || 0) + 1;
    var done = function () { window.YM_RPC_BUSY = Math.max(0, (window.YM_RPC_BUSY || 1) - 1); };
    return request('/rest/v1/rpc/' + name, { method: 'POST', body: args || {} }).then(function (r) {
      done(); return r;
    }, function (e) { done(); throw e; });
  }

  /* ---------------- 공개 테이블 읽기 ----------------
   * notices / events 는 Realtime 구독 때문에 anon 읽기가 열려 있는 공개 내용입니다.
   * (개인정보 없음 — schema.sql 의 RLS 설계 참고)
   */
  function select(table, query, options) {
    var qs = query ? '?' + query : '';
    return request('/rest/v1/' + table + qs, { method: 'GET', prefer: options && options.prefer });
  }

  /* ---------------- 세션 보관 ---------------- */
  var SESSION_KEY = 'ym.live.session';

  function readSession() {
    try {
      var raw = window.localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function writeSession(session) {
    try {
      if (session) { window.localStorage.setItem(SESSION_KEY, JSON.stringify(session)); }
      else { window.localStorage.removeItem(SESSION_KEY); }
    } catch (e) { /* 저장 못 해도 이번 방문은 계속 */ }
  }
  function token() {
    var s = readSession();
    return s && s.token ? s.token : null;
  }
  function session() { return readSession(); }

  function withToken(promiseFactory) {
    var t = token();
    if (!t) { return Promise.reject(failure('로그인이 필요해요. 다시 로그인해 주세요.')); }
    return promiseFactory(t);
  }

  /* ---------------- 실시간 구독 ---------------- */
  var client = null;
  var channel = null;

  function ensureClient() {
    if (client) { return client; }
    if (!window.supabase || typeof window.supabase.createClient !== 'function') { return null; }
    try {
      client = window.supabase.createClient(BASE, KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });
    } catch (e) {
      client = null;
    }
    return client;
  }

  var realtimeHandlers = null;
  var realtimeTries = 0;

  /**
   * 실시간 구독 시작.
   *  handlers = { onChat(payload), onClanChange(), onStatus(status) }
   *    payload = { eventType: 'INSERT'|'UPDATE'|'DELETE', new, old } (supabase-js 형식)
   *  → { ok: true }  또는  { ok: false, reason }
   */
  function startRealtime(handlers) {
    stopRealtime();
    realtimeHandlers = handlers || {};
    var c = ensureClient();
    if (!c) { return { ok: false, reason: 'realtime-unavailable' }; }

    try {
      channel = c.channel('yeonmot-clan-' + Date.now().toString(36));
      channel.on('postgres_changes',
        { event: '*', schema: 'public', table: 'chat_messages' },
        function (payload) {
          if (realtimeHandlers && realtimeHandlers.onChat && payload) {
            realtimeHandlers.onChat(payload);
          }
        });
      channel.on('postgres_changes',
        { event: '*', schema: 'public', table: 'notices' },
        function () { if (realtimeHandlers && realtimeHandlers.onClanChange) { realtimeHandlers.onClanChange(); } });
      channel.on('postgres_changes',
        { event: '*', schema: 'public', table: 'events' },
        function () { if (realtimeHandlers && realtimeHandlers.onClanChange) { realtimeHandlers.onClanChange(); } });

      channel.subscribe(function (status) {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          realtimeTries += 1;
          if (realtimeHandlers && realtimeHandlers.onStatus) {
            realtimeHandlers.onStatus(realtimeTries > 2 ? 'down' : 'retrying');
          }
        } else if (status === 'SUBSCRIBED') {
          realtimeTries = 0;
          if (realtimeHandlers && realtimeHandlers.onStatus) { realtimeHandlers.onStatus('live'); }
        }
      });
      return { ok: true };
    } catch (e) {
      channel = null;
      return { ok: false, reason: 'realtime-error' };
    }
  }

  function stopRealtime() {
    if (channel && client) {
      try { client.removeChannel ? client.removeChannel(channel) : channel.unsubscribe(); } catch (e) { /* noop */ }
    }
    channel = null;
    realtimeHandlers = null;
  }

  /* ---------------- 앨범 사진 압축 ----------------
   * 서버는 data URL 1,130,000자 · 원본 800KB 이하만 받습니다.
   * 긴 변 1280px, JPEG 품질을 0.82 → 0.5 로 낮춰가며 한도를 맞춥니다.
   */
  var MAX_DATA_URL = 1080000;   // 여유를 둔 상한
  var MAX_SIDE = 1280;

  function readAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new window.FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(failure('사진을 읽지 못했어요. 다시 골라 주세요.')); };
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new window.Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(failure('이 사진은 열 수 없어요. 다른 사진으로 해 보세요.')); };
      img.src = src;
    });
  }

  function drawToDataUrl(img, maxSide, quality) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    if (!w || !h) { throw failure('사진 크기를 알 수 없어요.'); }
    var scale = Math.min(1, maxSide / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#061e21';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    return canvas.toDataURL('image/jpeg', quality);
  }

  /** 사진 파일 → { dataUrl, mime, bytes } (서버 한도에 맞춰 줄입니다) */
  function compressPhoto(file) {
    if (!file) { return Promise.reject(failure('사진을 골라 주세요.')); }
    if (file.type && ['image/jpeg', 'image/png', 'image/webp'].indexOf(file.type) === -1) {
      return Promise.reject(failure('JPEG · PNG · WebP 사진만 올릴 수 있어요.'));
    }
    return readAsDataUrl(file).then(function (raw) {
      return loadImage(raw).then(function (img) {
        var quality = 0.82;
        var side = MAX_SIDE;
        var dataUrl = drawToDataUrl(img, side, quality);

        while (dataUrl.length > MAX_DATA_URL && quality > 0.5) {
          quality -= 0.08;
          dataUrl = drawToDataUrl(img, side, quality);
        }
        while (dataUrl.length > MAX_DATA_URL && side > 480) {
          side = Math.round(side * 0.75);
          dataUrl = drawToDataUrl(img, side, 0.7);
        }
        if (dataUrl.length > MAX_DATA_URL) {
          throw failure('사진이 너무 커요. 조금 작은 사진으로 올려 주세요.');
        }
        var bytes = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
        return { dataUrl: dataUrl, mime: 'image/jpeg', bytes: bytes };
      });
    }, function (err) {
      // 이미지가 아니라 읽기 실패 → 위 메시지 그대로
      throw err;
    });
  }

  /* ---------------- 프로필 그림 압축 -------------
   * 서버는 avatar 65,000자 이하만 받습니다. 128×128 정사각형 JPEG 로
   * 가운데를 잘라(cover) 10~25KB 정도로 줄입니다.
   */
  var AVATAR_MAX_DATA_URL = 32000;   // ≈ 24KB 원본
  var AVATAR_SIDE = 128;

  function drawSquare(img, side, quality) {
    var w = img.naturalWidth || img.width;
    var h = img.naturalHeight || img.height;
    if (!w || !h) { throw failure('사진 크기를 알 수 없어요.'); }
    var s = Math.min(w, h);
    var sx = Math.round((w - s) / 2);
    var sy = Math.round((h - s) / 2);
    var canvas = document.createElement('canvas');
    canvas.width = side;
    canvas.height = side;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#06282a';
    ctx.fillRect(0, 0, side, side);
    ctx.drawImage(img, sx, sy, s, s, 0, 0, side, side);
    return canvas.toDataURL('image/jpeg', quality);
  }

  /** 프로필 사진 파일 → { dataUrl, mime, bytes } (128×128 정사각형 · 10~25KB) */
  function compressAvatar(file) {
    if (!file) { return Promise.reject(failure('사진을 골라 주세요.')); }
    if (file.type && file.type.indexOf('image/') !== 0) {
      return Promise.reject(failure('사진 파일만 올릴 수 있어요.'));
    }
    return readAsDataUrl(file).then(function (raw) {
      return loadImage(raw).then(function (img) {
        var side = AVATAR_SIDE;
        var quality = 0.8;
        var dataUrl = drawSquare(img, side, quality);

        while (dataUrl.length > AVATAR_MAX_DATA_URL && quality > 0.46) {
          quality -= 0.09;
          dataUrl = drawSquare(img, side, quality);
        }
        while (dataUrl.length > AVATAR_MAX_DATA_URL && side > 64) {
          side = Math.round(side * 0.8);
          dataUrl = drawSquare(img, side, 0.62);
        }
        if (dataUrl.length > AVATAR_MAX_DATA_URL) {
          throw failure('사진이 너무 커요. 다른 사진으로 해 보세요.');
        }
        var bytes = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
        return { dataUrl: dataUrl, mime: 'image/jpeg', bytes: bytes };
      });
    });
  }

  window.YM_DB = {
    url: BASE,
    key: KEY,
    configured: !!(BASE && KEY),
    rpc: rpc,
    select: select,
    token: token,
    session: session,
    setSession: writeSession,
    clearSession: function () { writeSession(null); },
    withToken: withToken,
    compressPhoto: compressPhoto,
    compressAvatar: compressAvatar,
    startRealtime: startRealtime,
    stopRealtime: stopRealtime,

    /* --- 가입 · 로그인 --- */
    register: function (nickname, pin, inviteCode) {
      return rpc('register_member', { p_nickname: nickname, p_pin: pin, p_invite_code: inviteCode })
        .then(function (data) {
          writeSession({ token: data.token, member: data.member, at: Date.now() });
          return data;
        });
    },
    login: function (nickname, pin) {
      return rpc('login_member', { p_nickname: nickname, p_pin: pin })
        .then(function (data) {
          // schema.sql 의 login_member 는 PIN 오입력 횟수를 남기려고 예외 대신 { ok:false, code, message } 를 돌려줍니다.
          if (!data || data.ok === false) {
            var err = failure((data && data.message) || '닉네임 또는 PIN이 맞지 않아요.');
            err.code = (data && data.code) || '28P01';
            throw err;
          }
          writeSession({ token: data.token, member: data.member, at: Date.now() });
          return data;
        });
    },
    logout: function () {
      var t = token();
      if (!t) { return Promise.resolve({ ok: true }); }
      return rpc('logout_member', { p_token: t }).catch(function () { return { ok: true }; })
        .then(function (res) { writeSession(null); return res; });
    },
    /** 관리자가 PIN 을 초기화한 계정의 첫 로그인 — 임시 PIN 을 현재 PIN 으로 넘겨 새 PIN 으로 바꿉니다 */
    /* v942 — 새 디자인 미리보기 스위치(서버 값). mode: off | owner | all, mine: 이 계정이 미리보기 대상인지 */
    uiPreview: function () {
      return withToken(function (t) { return rpc('ui_preview_get', { p_token: t }); })
        .catch(function () { return { mode: 'off', mine: false }; });
    },
    changePin: function (currentPin, newPin) {
      return withToken(function (t) { return rpc('change_pin', { p_token: t, p_current_pin: currentPin, p_new_pin: newPin }); });
    },
    profile: function () {
      return withToken(function (t) { return rpc('my_profile', { p_token: t }); });
    },
    /** 프로필 그림 바꾸기 — 'preset:lotus' · data:image/… · null(기본 글자) */
    updateMyAvatar: function (avatar) {
      return withToken(function (t) {
        return rpc('update_my_avatar', { p_token: t, p_avatar: avatar || null });
      });
    },

    /* --- 문파 --- */
    overview: function () {
      return withToken(function (t) { return rpc('clan_overview', { p_token: t }); });
    },
    markAttendance: function () {
      return withToken(function (t) { return rpc('mark_attendance', { p_token: t }); });
    },

    /* --- 채팅 --- */
    listChat: function (limit, before) {
      return withToken(function (t) {
        return rpc('list_chat_messages', { p_token: t, p_limit: limit || 50, p_before: before || null });
      });
    },
    postChat: function (body) {
      return withToken(function (t) { return rpc('post_chat_message', { p_token: t, p_body: body }); });
    },

    /* --- 앨범 --- */
    listAlbum: function (limit, before) {
      return withToken(function (t) {
        return rpc('list_album_posts', { p_token: t, p_limit: limit || 12, p_before: before || null });
      });
    },
    albumImage: function (postId) {
      return withToken(function (t) { return rpc('get_album_image', { p_token: t, p_post_id: postId }); });
    },
    createAlbumPost: function (title, dataUrl, caption, mime) {
      return withToken(function (t) {
        return rpc('create_album_post', {
          p_token: t, p_title: title, p_image_data: dataUrl,
          p_caption: caption || '', p_image_mime: mime || 'image/jpeg'
        });
      });
    },
    toggleAlbumLike: function (postId) {
      return withToken(function (t) { return rpc('toggle_album_like', { p_token: t, p_post_id: postId }); });
    },
    deleteOwnAlbumPost: function (postId) {
      return withToken(function (t) { return rpc('delete_own_album_post', { p_token: t, p_post_id: postId }); });
    },
    /** 앨범 글 고치기 — 올린 본인 또는 운영진(서버가 확인). 사진은 그대로, 글만 바뀝니다. */
    updateAlbumPostText: function (postId, caption) {
      return withToken(function (t) {
        return rpc('update_album_post_text', { p_token: t, p_post_id: postId, p_caption: caption || '' });
      });
    },

    /* --- 쿠폰 --- */
    listCoupons: function () {
      return withToken(function (t) { return rpc('list_coupons', { p_token: t }); });
    },
    /** 쿠폰 수정 — 문주만(만들기·지우기와 같은 권한). 코드·유효기간만 바뀝니다. */
    updateCoupon: function (couponId, payload) {
      return withToken(function (t) {
        return rpc('update_coupon', {
          p_token: t,
          p_coupon_id: couponId,
          p_code: payload.code,
          p_expires_on: payload.expiresOn || null
        });
      });
    },

    /* --- 공략 (유튜브 영상) ---
     *  올리기: 로그인한 문파원 누구나 · 삭제: 올린 본인 또는 운영진(서버가 확인)
     */
    listGuides: function () {
      return withToken(function (t) { return rpc('list_guides', { p_token: t }); });
    },
    createGuide: function (title, youtubeUrl) {
      return withToken(function (t) {
        return rpc('create_guide', { p_token: t, p_title: title, p_youtube_url: youtubeUrl });
      });
    },
    deleteGuide: function (guideId) {
      return withToken(function (t) { return rpc('delete_guide', { p_token: t, p_guide_id: guideId }); });
    },
    /** 공략 수정 — 올린 본인 또는 운영진(서버가 확인). 제목·유튜브 주소를 바꿉니다. */
    updateGuide: function (guideId, title, youtubeUrl) {
      return withToken(function (t) {
        return rpc('update_guide', {
          p_token: t, p_guide_id: guideId, p_title: title, p_youtube_url: youtubeUrl
        });
      });
    },

    /* --- 문파원 자리비움 ---
     *  등록: 본인은 로그인한 문파원 누구나 · 다른 문파원 대신은 운영진(문주·부문주)만(서버가 확인)
     *  삭제: 운영진(문주·운영진)만(서버가 확인)
     *  시작일은 한국 시간 오늘 이후, 종료일은 시작일과 같거나 뒤.
     *  · payload.targetMemberId — 가입한 문파원을 골라 대신 올릴 때
     *  · payload.targetName      — 아직 가입하지 않은 문파원의 이름을 직접 적을 때
     *  둘 다 없으면 예전과 같은 본인 등록입니다(서버 v4 부터 두 인자를 받습니다).
     */
    listAbsences: function () {
      return withToken(function (t) { return rpc('list_absences', { p_token: t }); });
    },
    createAbsence: function (payload) {
      return withToken(function (t) {
        var body = {
          p_token: t,
          p_start_date: payload.startDate,
          p_end_date: payload.endDate,
          p_reason: payload.reason
        };
        if (payload.targetMemberId) { body.p_target_member_id = payload.targetMemberId; }
        if (payload.targetName) { body.p_target_name = payload.targetName; }
        return rpc('create_absence', body);
      });
    },
    deleteAbsence: function (absenceId) {
      return withToken(function (t) { return rpc('delete_absence', { p_token: t, p_absence_id: absenceId }); });
    },

    /* --- 문파원 --- */
    /* v241: 명단은 로그인 뒤로 — 서버가 뷰의 anon 읽기를 닫았으므로, 회원 토큰 확인 RPC로만 읽습니다 (혜민 님 12/6 결정) */
    listMembers: function () {
      return withToken(function (t) { return rpc('list_members_public', { p_token: t }); });
    },

    /* --- 공지 · 문파컨텐츠 (공개 읽기) --- */
    listNotices: function () {
      return select('notices',
        'select=id,title,body,tag,pinned,author_id,created_at&deleted_at=is.null&order=pinned.desc,created_at.desc&limit=30');
    },
    listEvents: function () {
      var base = 'select=id,title,place,tag,note,starts_at,ends_at,created_by';
      var order = '&deleted_at=is.null&order=starts_at.asc&limit=30';
      return select('events', base + ',repeat_weekly,repeat_weekdays' + order).catch(function (err) {
        /* 마이그레이션 전 서버 — 새 칸이 없으면 예전 칸만으로 읽어 목록이 비지 않게 합니다 */
        var msg = String((err && err.message) || '');
        if (String(err && err.code) === '42703' || msg.indexOf('repeat_weekly') !== -1) {
          return select('events', base + order);
        }
        throw err;
      });
    },

    /* --- 백업용 전체 조회 (문주 도구의 “전체 데이터 백업”)
     *  화면 목록은 공지 · 문파컨텐츠를 30건까지만 읽지만, 백업은 빠짐없이 모아야 합니다.
     *  공지 · 일정은 Realtime 때문에 열려 있는 공개 테이블이라 넉넉한 limit 으로 바로 읽습니다
     *  (새 SQL 없이 지금 있는 규약만 씁니다 — DB 마이그레이션 필요 없음).
     *  채팅 · 앨범은 RPC 한 번에 100건 · 30건까지만 주므로 화면에서 p_before 로 나눠 받습니다.
     */
    backup: {
      /** 공지 전체 — 오래된 것부터 */
      notices: function (limit) {
        return select('notices',
          'select=id,title,body,tag,pinned,author_id,created_at&deleted_at=is.null&order=created_at.asc&limit=' +
          (limit || 1000));
      },
      /** 문파컨텐츠 전체 — 매주 반복 칸이 없는(마이그레이션 전) 서버면 예전 칸만으로 */
      events: function (limit) {
        var base = 'select=id,title,place,tag,note,starts_at,ends_at,created_by';
        var order = '&deleted_at=is.null&order=starts_at.asc&limit=' + (limit || 1000);
        return select('events', base + ',repeat_weekly,repeat_weekdays' + order).catch(function (err) {
          var msg = String((err && err.message) || '');
          if (String(err && err.code) === '42703' || msg.indexOf('repeat_weekly') !== -1) {
            return select('events', base + order);
          }
          throw err;
        });
      }
    },

    /* --- 🍡 경단만들기 ---
     *  점수는 한 사람당 최고 기록만 남깁니다(서버가 더 높은 점수일 때만 갱신).
     *  마이그레이션 전(PGRST202)에는 게임은 이 기기 최고 점수로 그대로 돌고, 랭킹 탭에만 안내가 나옵니다.
     */
    submitGyeongdanScore: function (score, maxTier) {
      return withToken(function (t) {
        return rpc('submit_gyeongdan_score', {
          p_token: t,
          p_score: Math.max(0, Math.floor(Number(score) || 0)),
          p_max_tier: Math.max(1, Math.floor(Number(maxTier) || 1))
        });
      });
    },
    /* --- 운영진 전용 관리 (초안, 서버 함수 적용 전엔 PGRST202) --- */
    // 문파 주간보고(운영진 전용, 주별 저장). 서버: migration mig-weekly-report-20.sql
    adminMgLog: function (days) {
      return withToken(function (t) { return rpc('admin_mg_log', { p_token: t, p_days: days || 30 }); });
    },
    /* v839 — 품앗이 파티 기록(운영진 전용). 지운 파티도 최근 순으로 남습니다. */
    mgArchive: function () {
      return withToken(function (t) { return rpc('admin_mg_archive', { p_token: t }); });
    },
    adminWeeklyList: function () {
      return withToken(function (t) { return rpc('admin_weekly_report_list', { p_token: t }); });
    },
    adminWeeklyGet: function (week) {
      return withToken(function (t) { return rpc('admin_weekly_report_get', { p_token: t, p_week: week || null }); });
    },
    // 주간보고 사전 불참 체크(운영진 전용, 컨텐츠별·주별). 서버: mig-weekly-excuse.sql
    adminWeeklyExcuseList: function (week) {
      return withToken(function (t) { return rpc('admin_weekly_excuse_list', { p_token: t, p_week: week }); });
    },
    adminWeeklyExcuseSet: function (week, key, memberId, on) {
      return withToken(function (t) { return rpc('admin_weekly_excuse_set', { p_token: t, p_week: week, p_key: key, p_member: memberId, p_on: !!on }); });
    },
    adminOverview: function (from, to) {
      return withToken(function (t) { return rpc('admin_attendance_overview', { p_token: t, p_from: from, p_to: to }); });
    },
    // 이벤트 복권 지급(개인 또는 가입자 전체, 운영진 전용; p_member null = 전체). 서버: migration-myhome-13-event-lottery.sql (draft)
    adminEventLotteryGrant: function (memberId, title, kind, requestId) {
      return withToken(function (t) { return rpc('admin_event_lottery_grant', { p_token: t, p_member: memberId || null, p_title: title, p_kind: kind || 'big', p_request: requestId }); });
    },
    adminEventLotteryList: function (limit) {
      return withToken(function (t) { return rpc('admin_event_lottery_list', { p_token: t, p_limit: limit || 10 }); });
    },
    adminGrantPoints: function (member, amount, note, requestId) {
      return withToken(function (t) { return rpc('admin_grant_points', { p_token: t, p_member: member, p_amount: amount, p_note: note, p_request: requestId }); });
    },
    adminAccessOverlaps: function () {
      return withToken(function (t) { return rpc('admin_access_overlaps', { p_token: t }); });
    },
    adminListAiAdmins: function () {
      return withToken(function (t) { return rpc('admin_list_ai_admins', { p_token: t }); });
    },
    adminListPointGrants: function (limit) {
      return withToken(function (t) { return rpc('admin_list_point_grants', { p_token: t, p_limit: limit || 20 }); });
    },
    /* --- 문파컨텐츠 참여 기록 (v80) — 문파원만. 마이그레이션(supabase/migration-content-records.sql) 전엔 PGRST202 --- */
    /* 숙제 체크 서버 저장 (v724, 준형님 12/19) — 기기가 아니라 계정에 저장합니다. */
    homeworkState: function () {
      return withToken(function (t) { return rpc('homework_state', { p_token: t }); });
    },
    homeworkSet: function (seg, period, item, on) {
      return withToken(function (t) { return rpc('homework_set', { p_token: t, p_seg: seg, p_period: period, p_item: item, p_on: !!on }); });
    },
    adminHomeworkState: function (seg, period) {
      return withToken(function (t) { return rpc('admin_homework_state', { p_token: t, p_seg: seg, p_period: period }); });
    },
    listContentRuns: function () {
      return withToken(function (t) { return rpc('list_content_runs', { p_token: t }); });
    },
    getContentRun: function (runId) {
      return withToken(function (t) { return rpc('get_content_run', { p_token: t, p_run: runId }); });
    },

    /* --- 만귀비경 품앗이 (v635) — 문파원만. 파티 만들기·신청·받기. 매일 05시 초기화 --- */
    mgList: function () {
      return withToken(function (t) { return rpc('list_mg_potluck', { p_token: t }); });
    },
    mgCreate: function (ticket, grade) {
      return withToken(function (t) { return rpc('create_mg_party', { p_token: t, p_ticket: !!ticket, p_grade: grade || null }); });
    },
    mgJoin: function (party, ticket, grade) {
      return withToken(function (t) { return rpc('join_mg_party', { p_token: t, p_party: party, p_ticket: !!ticket, p_grade: grade || null }); });
    },
    mgCancel: function (party) {
      return withToken(function (t) { return rpc('cancel_mg_party', { p_token: t, p_party: party }); });
    },
    mgAccept: function (app, ok) {
      return withToken(function (t) { return rpc('accept_mg_app', { p_token: t, p_app: app, p_ok: !!ok }); });
    },
    mgTicket: function (party, ready, grade) {
      return withToken(function (t) { return rpc('set_mg_ticket', { p_token: t, p_party: party, p_ready: !!ready, p_grade: grade || null }); });
    },
    mgUsed: function (party, member, used) {
      return withToken(function (t) { return rpc('set_mg_used', { p_token: t, p_party: party, p_member: member, p_used: !!used }); });
    },
    mgDepart: function (party, dateIso) {
      return withToken(function (t) { return rpc('set_mg_depart', { p_token: t, p_party: party, p_depart: dateIso }); });
    },
    mgPartyDone: function (party, done) {
      return withToken(function (t) { return rpc('set_mg_party_done', { p_token: t, p_party: party, p_done: !!done }); });
    },

    listGyeongdanRanking: function (limit) {
      return withToken(function (t) {
        return rpc('list_gyeongdan_ranking', { p_token: t, p_limit: limit || 20 });
      });
    },

    /* --- 🐾 신수팡 ---
     *  경단만들기와 같은 구조 — 한 사람당 최고 기록만 남기고, 서버가 더 높은 점수일 때만 갱신합니다.
     *  마이그레이션 전(PGRST202)에는 게임은 이 기기 최고 점수로 그대로 돌고, 랭킹 탭에만 안내가 나옵니다.
     */
    submitSinsupangScore: function (score, combo) {
      return withToken(function (t) {
        return rpc('submit_sinsupang_score', {
          p_token: t,
          p_score: Math.max(0, Math.floor(Number(score) || 0)),
          p_combo: Math.max(0, Math.floor(Number(combo) || 0))
        });
      });
    },
    listSinsupangRanking: function (limit) {
      return withToken(function (t) {
        return rpc('list_sinsupang_ranking', { p_token: t, p_limit: limit || 20 });
      });
    },

    /* --- 🫧 신수모아 ---
     *  신수팡과 같은 구조 — 한 사람당 최고 기록만 남기고, 서버가 더 높은 점수일 때만 갱신합니다.
     *  마이그레이션(supabase/migration-sinsumoa.sql) 전(PGRST202)에는 게임은 이 기기 최고 점수로 그대로 돌고,
     *  랭킹 탭에만 안내가 나옵니다.
     */
    submitSinsumoaScore: function (score, combo) {
      return withToken(function (t) {
        return rpc('submit_sinsumoa_score', {
          p_token: t,
          p_score: Math.max(0, Math.floor(Number(score) || 0)),
          p_combo: Math.max(0, Math.floor(Number(combo) || 0))
        });
      });
    },
    listSinsumoaRanking: function (limit) {
      return withToken(function (t) {
        return rpc('list_sinsumoa_ranking', { p_token: t, p_limit: limit || 20 });
      });
    },

    /* --- 🦆 연못 생존기 ---
     *  점수는 **생존 시간(센티초 정수)** 입니다 — 4285 = 42.85초. 화면·랭킹판에서만 초로 보여 줍니다.
     *  구조는 위 게임들과 같습니다 — 한 사람당 최고 기록만 남기고, 서버가 더 높은 점수일 때만 갱신합니다.
     *  마이그레이션(supabase/migration-survival.sql) 전(PGRST202)에는 게임은 그대로 돌고,
     *  랭킹 탭에만 안내가 나옵니다.
     */
    submitSurvivalScore: function (score) {
      return withToken(function (t) {
        return rpc('submit_survival_score', {
          p_token: t,
          p_score: Math.max(0, Math.floor(Number(score) || 0))
        });
      });
    },
    /* --- 미니게임 받은 보상 (v148, myhome_game_rewards 읽기 전용) — 본인 지급 기록만 돌려줘요 --- */
    gameRewards: function () {
      return withToken(function (t) { return rpc('myhome_game_rewards', { p_token: t }); });
    },
    /* --- 🔄 점수 초기화 번호 (v93) — 서버 점수 초기화 뒤 기기의 옛 '내 최고'를 지우기 위한 번호 --- */
    getScoreEpoch: function () {
      return withToken(function (t) { return rpc('get_score_epoch', { p_token: t }); });
    },
    /* --- 🏅 명예의 전당 (v92) — 문파원 전용. migration-hall-of-fame.sql 전엔 PGRST202 --- */
    listHallOfFameWeeks: function () {
      return withToken(function (t) { return rpc('list_hall_of_fame_weeks', { p_token: t }); });
    },
    getHallOfFame: function (weekKey) {
      return withToken(function (t) { return rpc('get_hall_of_fame', { p_token: t, p_week_key: weekKey }); });
    },
    listSurvivalRanking: function (limit) {
      return withToken(function (t) {
        return rpc('list_survival_ranking', { p_token: t, p_limit: limit || 20 });
      });
    },

    /* --- 🐤 오리 대모험 ---
     *  점수는 그 판 점수 정수(상한 999,999). p_duration_ms 는 그 판을 논 시간(밀리초)이고,
     *  서버가 초당 점수 상한(초당 200)을 검사합니다. 판수 제한은 없습니다(12/7 준형 님).
     *  마이그레이션 전(PGRST202)에는 게임은 이 기기 최고 점수로 그대로 돌고, 랭킹 칸에만 안내가 나옵니다.
     */
    submitDuckScore: function (score, durationMs, poop) {
      return withToken(function (t) {
        return rpc('submit_duck_score', {
          p_token: t,
          p_score: Math.max(0, Math.floor(Number(score) || 0)),
          p_duration_ms: Math.max(1, Math.floor(Number(durationMs) || 1)),
          p_poop: Math.max(0, Math.min(1000, Math.floor(Number(poop) || 0)))   /* 똥 개수: 서버가 초당점수 -10 × 개수를 반영 (12/8) */
        });
      });
    },
    /* --- 🫧 연못보글 (12/7 준형 님: 문파 랭킹·명예의 전당, 판수 제한 없음) ---
     *  점수는 그 판 점수(상한 999,999), p_duration_ms 는 그 판을 실제로 논 시간(밀리초). 서버가 초당 2000점 상한을 검사합니다. */
    submitBobbleScore: function (score, durationMs) {
      return withToken(function (t) {
        return rpc('submit_bobble_score', {
          p_token: t,
          p_score: Math.max(0, Math.floor(Number(score) || 0)),
          p_duration_ms: Math.max(1, Math.floor(Number(durationMs) || 1))
        });
      });
    },
    listBobbleRanking: function (limit) {
      return withToken(function (t) {
        return rpc('list_bobble_ranking', { p_token: t, p_limit: limit || 20 });
      });
    },
    /* --- 🔨 연못 두더지 뿅 (v744 · 12/20) ---
     *  점수는 그 판 점수(0 ~ 1억), p_combo 는 그 판 최고 콤보(0 ~ 9999).
     *  다른 미니게임과 같은 주간 랭킹·명예의 전당·구간 보상 구조를 씁니다. */
    submitMoleScore: function (score, combo) {
      return withToken(function (t) {
        return rpc('submit_mole_score', {
          p_token: t,
          p_score: Math.max(0, Math.floor(Number(score) || 0)),
          p_combo: Math.max(0, Math.floor(Number(combo) || 0))
        });
      });
    },
    listMoleRanking: function (limit) {
      return withToken(function (t) {
        return rpc('list_mole_ranking', { p_token: t, p_limit: limit || 20 });
      });
    },
    /* --- ⚔️ 연못배틀보글 (12/8 준형 님: 비동기 로그 대결, 상위 5명) ---
     *  서버 함수는 migration-battle-01·02. 점수는 일반 연못보글 기록과 따로 갑니다. */
    battleStatus: function () {
      return withToken(function (t) {
        return rpc('battle_status', { p_token: t });
      });
    },
    battleStart: function (mode, targetRunId) {
      return withToken(function (t) {
        return rpc('battle_start', {
          p_token: t,
          p_mode: mode,
          p_target_run_id: targetRunId ? Math.floor(Number(targetRunId)) : null
        });
      });
    },
    battleEnd: function (runId, turns, shotsLog, droppedTotal, dropsLog) {
      return withToken(function (t) {
        return rpc('battle_end', {
          p_token: t,
          p_run_id: Math.floor(Number(runId) || 0),
          p_survive_turns: Math.max(1, Math.floor(Number(turns) || 1)),
          p_shots_log: Array.isArray(shotsLog) ? shotsLog : [],
          p_dropped_total: droppedTotal == null ? null : Math.max(0, Math.floor(Number(droppedTotal) || 0)),
          p_drops_log: Array.isArray(dropsLog) ? dropsLog : null
        });
      });
    },
    battleAbandon: function () {
      return withToken(function (t) {
        return rpc('battle_abandon', { p_token: t });
      });
    },
    /* v500 — 기록 저장이 두 번 다 실패했을 때 그 판만 정리(포기와 같음). 순위·원장 영향 없음. */
    battleFailCleanup: function (runId, reason) {
      return withToken(function (t) {
        return rpc('battle_submit_failed', {
          p_token: t,
          p_run_id: Math.floor(Number(runId) || 0),
          p_reason: String(reason || '').slice(0, 300)
        });
      });
    },
    listDuckRanking: function (limit) {
      return withToken(function (t) {
        return rpc('list_duck_ranking', { p_token: t, p_limit: limit || 20 });
      });
    },

    /* --- 🎯 핀볼 이벤트 (12/10 준형 님: 비정기 아이템 당첨, 앱 안 라이브 화면) ---
     *  서버: supabase/mig-pinball-01-schema · 02-viewer · 03-balls.
     *  볼 1개 = 참가 자리 1개. 볼이 하나씩 떨어지는 탈락 서바이벌로 1~5등.
     *  지급은 스위치(pinball_settings.payout_enabled)가 켜져 있을 때만 서버가 실행합니다. */
    pinballList: function () {
      return withToken(function (t) { return rpc('pinball_public_list', { p_token: t }); });
    },
    pinballState: function (eventId, sinceSeq) {
      return withToken(function (t) {
        return rpc('pinball_state', {
          p_token: t,
          p_event_id: eventId,
          p_since_seq: Math.max(0, Math.floor(Number(sinceSeq) || 0))
        });
      });
    },
    /* 라이브 화면 기록(다시보기 원본) — 운영진 화면이 5초 묶음으로 올린다 */
    pinballRecAppend: function (eventId, chunk, tMs, frames, ballCount) {
      return withToken(function (t) {
        return rpc('pinball_rec_append', {
          p_token: t, p_event_id: eventId, p_chunk: Math.max(1, Math.floor(Number(chunk) || 1)),
          p_t_ms: Math.max(0, Math.floor(Number(tMs) || 0)), p_frames: frames || [],
          p_ball_count: Math.max(0, Math.floor(Number(ballCount) || 0))
        });
      });
    },
    pinballRecFinish: function (eventId, complete) {
      return withToken(function (t) {
        return rpc('pinball_rec_finish', { p_token: t, p_event_id: eventId, p_complete: complete !== false });
      });
    },
    pinballRecording: function (eventId) {
      return withToken(function (t) { return rpc('pinball_recording', { p_token: t, p_event_id: eventId }); });
    },
    pinballEventSetMap: function (eventId, mapIdx) {
      return withToken(function (t) {
        return rpc('pinball_event_set_map', { p_token: t, p_event_id: eventId, p_map: mapIdx });
      });
    },
    pinballEventSetReady: function (eventId, ready) {
      return withToken(function (t) {
        return rpc('pinball_event_set_ready', { p_token: t, p_event_id: eventId, p_ready: !!ready });
      });
    },
    pinballEventSetStart: function (eventId, iso) {
      return withToken(function (t) {
        return rpc('pinball_event_set_start', { p_token: t, p_event_id: eventId, p_starts_at: iso });
      });
    },
    pinballEventList: function () {
      return withToken(function (t) { return rpc('pinball_event_list', { p_token: t }); });
    },
    /** 기록 보관 현황 — 보관 중인 판·백업해 둔 판·남은 저장공간 (v458) */
    pinballRetentionInfo: function () {
      return withToken(function (t) { return rpc('pinball_retention_info', { p_token: t }); });
    },
    /** 한 사람의 보유 핀볼을 한 번에 넣기(최대 4개) — v466 */
    pinballEntryFill: function (eventId, memberId) {
      return withToken(function (t) { return rpc('pinball_entry_fill', { p_token: t, p_event_id: eventId, p_member_id: memberId }); });
    },
    /** 볼 가진 사람 전부 한 번에 넣기(각자 최대 4개) — v466 */
    pinballEntriesFillAll: function (eventId) {
      return withToken(function (t) { return rpc('pinball_entries_fill_all', { p_token: t, p_event_id: eventId }); });
    },
    /** 방을 실제 이벤트로 표시/해제 (v459) */
    pinballSetReal: function (eventId, on) {
      return withToken(function (t) { return rpc('pinball_event_set_real', { p_token: t, p_event_id: eventId, p_real: !!on }); });
    },
    /** 문파원 번호(1~50) — 목록·내정보에 보여 주기 위한 읽기 전용. 번호는 바꾸지 않습니다. */
    pinballNumbers: function () {
      return withToken(function (t) { return rpc('pinball_numbers', { p_token: t }); });
    },
    pinballUnlimitedList: function () {
      return withToken(function (t) { return rpc('pinball_unlimited_list', { p_token: t }); });
    },
    pinballUnlimitedSet: function (memberId, on) {
      return withToken(function (t) { return rpc('pinball_unlimited_set', { p_token: t, p_member_id: memberId, p_on: !!on }); });
    },
    pinballMyBalls: function () {
      return withToken(function (t) { return rpc('pinball_my_balls', { p_token: t }); });
    },
    pinballBallBuy: function (count) {
      return withToken(function (t) {
        return rpc('pinball_ball_buy', { p_token: t, p_count: Math.max(1, Math.floor(Number(count) || 1)) });
      });
    },
    pinballCreate: function (title, note) {
      return withToken(function (t) {
        return rpc('pinball_event_create', {
          p_token: t, p_title: String(title || ''), p_live_mode: 'app', p_note: String(note || '')
        });
      });
    },
    pinballSetStatus: function (eventId, status) {
      return withToken(function (t) {
        return rpc('pinball_event_set_status', { p_token: t, p_event_id: eventId, p_status: status });
      });
    },
    pinballEventDeleteInfo: function (eventId) {
      return withToken(function (t) {
        return rpc('pinball_event_delete_info', { p_token: t, p_event_id: eventId });
      });
    },
    pinballEventReopenCopy: function (eventId) {
      return withToken(function (t) {
        return rpc('pinball_event_reopen_copy', { p_token: t, p_event_id: eventId });
      });
    },
    pinballEventDelete: function (eventId, note, force) {
      return withToken(function (t) {
        return rpc('pinball_event_delete', { p_token: t, p_event_id: eventId, p_note: note || null, p_force: !!force });
      });
    },
    pinballPrizeAdd: function (eventId, prize) {
      var p = prize || {};
      return withToken(function (t) {
        return rpc('pinball_prize_add_v3', {
          p_token: t,
          p_event_id: eventId,
          p_position: Math.min(5, Math.max(1, Math.floor(Number(p.position) || 1))),
          p_kind: String(p.kind || 'item'),
          p_item_id: p.itemId ? String(p.itemId) : null,
          p_point_value: Math.max(0, Math.floor(Number(p.point) || 0)),
          p_note: String(p.note || '')
        });
      });
    },
    pinballInternalItems: function () {
      return withToken(function (t) { return rpc('pinball_internal_items', { p_token: t }); });
    },
    pinballInternalItemAdd: function (name) {
      return withToken(function (t) {
        return rpc('pinball_internal_item_add', { p_token: t, p_name: String(name || '') });
      });
    },
    pinballInternalItemDelete: function (itemId) {
      return withToken(function (t) {
        return rpc('pinball_internal_item_delete', { p_token: t, p_id: itemId });
      });
    },
    pinballPrizeRemove: function (prizeId) {
      return withToken(function (t) { return rpc('pinball_prize_remove', { p_token: t, p_prize_id: prizeId }); });
    },
    pinballPrizeHandover: function (prizeId, done) {
      return withToken(function (t) {
        return rpc('pinball_prize_handover', { p_token: t, p_prize_id: prizeId, p_done: !!done });
      });
    },
    pinballEntriesSync: function (eventId) {
      return withToken(function (t) { return rpc('pinball_entries_sync', { p_token: t, p_event_id: eventId }); });
    },
    pinballEntryAdd: function (eventId, memberId) {
      return withToken(function (t) {
        return rpc('pinball_entry_add', { p_token: t, p_event_id: eventId, p_member_id: memberId });
      });
    },
    pinballEntryRemove: function (eventId, memberId) {
      return withToken(function (t) {
        return rpc('pinball_entry_remove', { p_token: t, p_event_id: eventId, p_member_id: memberId });
      });
    },
    pinballEntryRemoveOne: function (entryId) {
      return withToken(function (t) {
        return rpc('pinball_entry_remove_one', { p_token: t, p_entry_id: entryId });
      });
    },
    pinballDrawNext: function (eventId, all) {
      return withToken(function (t) {
        return rpc('pinball_draw_next', { p_token: t, p_event_id: eventId, p_all: !!all });
      });
    },
    pinballPayoutPending: function (eventId) {
      return withToken(function (t) { return rpc('pinball_payout_pending', { p_token: t, p_event_id: eventId }); });
    },
    pinballWeeklyPreview: function () {
      return withToken(function (t) { return rpc('pinball_weekly_preview', { p_token: t }); });
    },
    pinballWeeklyGrant: function () {
      return withToken(function (t) { return rpc('pinball_weekly_grant', { p_token: t }); });
    },
    pinballCancel: function (eventId, note) {
      return withToken(function (t) {
        return rpc('pinball_event_cancel', { p_token: t, p_event_id: eventId, p_note: String(note || '') });
      });
    },

    /* --- ⚔️ 도술 계산기 · 문파 공유 조합 ---
     *  마이그레이션(supabase/migration-dosul.sql) 전에는 PGRST202 가 올라옵니다.
     *  화면은 그때 이 기기(localStorage)에만 저장하고 '아직 준비되지 않았어요' 라고 알려 줍니다.
     */
    saveDosulBuild: function (build) {
      return withToken(function (t) {
        return rpc('save_dosul_build', {
          p_token: t,
          p_title: String((build && build.title) || '').slice(0, 40),
          p_memo: String((build && build.memo) || '').slice(0, 200),
          p_slots: (build && build.slots) || [],
          p_config: (build && build.config) || {},
          p_idle_pct: Number((build && build.idlePct) || 0),
          p_dps: Number((build && build.dps) || 0)
        });
      });
    },
    listDosulBuilds: function (limit) {
      return withToken(function (t) {
        return rpc('list_dosul_builds', { p_token: t, p_limit: limit || 40 });
      });
    },
    deleteDosulBuild: function (buildId) {
      return withToken(function (t) {
        return rpc('delete_dosul_build', { p_token: t, p_build_id: buildId });
      });
    },

    /* --- 💾 계산기 「내 스펙·도술 설정」 계정 자동 저장 (v866) ---
     *  마이그레이션(supabase/migration-dosul-settings.sql) 전에는 PGRST202(404) 가 올라옵니다.
     *  화면은 그때 이 기기(localStorage)에만 저장하고 조용히 「이 기기에만 저장」으로 안내합니다.
     */
    dosulSettingsGet: function () {
      return withToken(function (t) { return rpc('dosul_settings_get', { p_token: t }); });
    },
    dosulSettingsSet: function (state) {
      return withToken(function (t) { return rpc('dosul_settings_set', { p_token: t, p_state: state || {} }); });
    },

    /* --- 🧘 내면의 길 계정 저장 · 전투력(CP) 랭킹 · 재화 구매 (v914) ---
     *  서버: supabase/mig-innerpath-01.sql · supabase/mig-innerpath-02-db.sql
     *  마이그레이션 전(PGRST202)에는 이 기기(localStorage)에만 저장하고 「DB 테이블 적용 대기 중」 배지를 보여 줍니다.
     *  inner_path_buy_currency(p_token, p_currency, p_qty) — 인자 이름은 서버 함수 정의(mig-innerpath-02-db.sql)와 같아야 합니다.
     *    p_currency = 재화 번호(정수) 110000000 요혼석 1P · 110000010 천요석 10P · 110000040 금강 요혼석 10P · p_qty 1~99
     *    → { ok, currency, qty, price, total, balance(남은 포인트), balances{ yohon, cheonyo, geumgang } }
     */
    innerPathStateGet: function () {
      return withToken(function (t) { return rpc('inner_path_state_get', { p_token: t }); });
    },
    innerPathStateSet: function (state, combatPower, normalCount, rareCount, legendaryCount, statsSummary, usedSummary, openCount, rerollCount, clientAt) {
      return withToken(function (t) {
        return rpc('inner_path_state_set', {
          p_token: t,
          p_state: state || {},
          p_combat_power: Math.max(0, Math.floor(Number(combatPower) || 0)),
          p_normal_count: Math.max(0, Math.floor(Number(normalCount) || 0)),
          p_rare_count: Math.max(0, Math.floor(Number(rareCount) || 0)),
          p_legendary_count: Math.max(0, Math.floor(Number(legendaryCount) || 0)),
          p_stats_summary: statsSummary || {},
          p_used_summary: usedSummary || {},
          p_open_count: Math.max(0, Math.floor(Number(openCount) || 0)),
          p_reroll_count: Math.max(0, Math.floor(Number(rerollCount) || 0)),
          p_client_at: clientAt || null
        });
      });
    },
    innerPathSpendCurrency: function (currencyId, qty) {
      return withToken(function (t) {
        return rpc('inner_path_spend_currency', { p_token: t, p_currency: Number(currencyId), p_qty: Math.max(1, Math.floor(Number(qty) || 1)) });
      });
    },
    innerPathRanking: function (limit) {
      return withToken(function (t) {
        return rpc('inner_path_ranking', { p_token: t, p_limit: Math.max(1, Math.min(200, Math.floor(Number(limit) || 50))) });
      });
    },
    innerPathBuyCurrency: function (currencyId, qty) {
      /* v926 — 한 번에 살 수 있는 양(준형님 12/24): 요혼석 1,000개 · 천요석 100개 · 금강 요혼석 100개 */
      var cid = Math.floor(Number(currencyId) || 0);
      var lim = (cid === 110000000) ? 1000 : 100;
      return withToken(function (t) {
        return rpc('inner_path_buy_currency', {
          p_token: t,
          p_currency: cid,
          p_qty: Math.max(1, Math.min(lim, Math.floor(Number(qty) || 1)))
        });
      });
    },
    /* v915 — 🧾 재화 획득 로그 (요혼석·천요석·금강 요혼석만 · 포인트 장부와 분리 · 본인 것만) */
    innerPathCurrencyLog: function (limit, offset) {
      return withToken(function (t) {
        return rpc('inner_path_currency_log', {
          p_token: t,
          p_limit: Math.max(1, Math.min(100, Math.floor(Number(limit) || 10))),
          p_offset: Math.max(0, Math.floor(Number(offset) || 0))
        });
      });
    },

    /* --- 🔗 외부 체험 링크(게스트) ---
     *  게스트는 로그인 토큰이 없습니다. verify · submitScore · ranking 은 링크 토큰만으로 부르고,
     *  서버가 그 토큰의 기간·회수·허용 게임을 다시 확인합니다.
     */
    guest: {
      /** 링크 확인 — 유효하면 { valid:true, game, expires_at, remaining_seconds } */
      verify: function (token) {
        return rpc('verify_guest_game_link', { p_token: token });
      },
      /** 링크 발급 — 문주·운영진만 (서버가 역할을 다시 확인) · 기간은 분 단위 */
      create: function (game, minutes) {
        return withToken(function (t) {
          return rpc('create_guest_game_link', { p_session: t, p_game: game, p_minutes: minutes });
        });
      },
      /** 최근 발급 목록 — 문주·운영진만 */
      list: function () {
        return withToken(function (t) { return rpc('list_guest_game_links', { p_session: t, p_limit: 20 }); });
      },
      /** 즉시 만료 — 문주·운영진만 */
      revoke: function (id) {
        return withToken(function (t) { return rpc('revoke_guest_game_link', { p_session: t, p_id: id }); });
      },
      /** 만료된 링크 삭제 — 문주·운영진만 (서버가 기간·회수 상태를 다시 확인, v63) */
      del: function (id) {
        return withToken(function (t) { return rpc('delete_guest_game_link', { p_session: t, p_id: id }); });
      },
      /** 게스트 점수 올리기 — 유효한 링크 토큰 + 그 링크가 허용한 게임만 */
      submitScore: function (token, game, nickname, score, meta) {
        return rpc('submit_guest_game_score', {
          p_token: token, p_game: game, p_nickname: nickname,
          p_score: score, p_meta: meta || {}
        });
      },
      /** 게스트 전용 랭킹 — 그 게임의 게스트 기록만 (문파원 정보 없음) */
      ranking: function (token, game, limit) {
        return rpc('list_guest_game_ranking', {
          p_token: token, p_game: game, p_limit: limit || 20
        });
      }
    },

    /* --- 알림 (연못 알리미) ---
     * 게임 밖 알림. supabase/mig-notify-01-schema-2026-12-15.sql 과
     * Edge Function push-send 가 먼저 배포돼야 동작합니다.
     * 보내기 권한은 서버(admin_send_push → require_staff)가 확인합니다.
     */
    adminSendPush: function (title, body, link) {
      return withToken(function (t) {
        return rpc('admin_send_push', { p_token: t, p_title: title, p_body: body, p_link: link || null })
          .then(function (notice) {
            /* 기록은 남았으니, 실제 발송이 실패해도 알림 자체는 되돌리지 않고 결과만 알려 줍니다 */
            return request('/functions/v1/push-send', { method: 'POST', body: { notice_id: notice.notice_id, token: t } })
              .then(function (res) { return { notice: notice, send: res }; },
                    function (err) { return { notice: notice, send: null, sendError: (err && err.message) || '발송 함수를 부르지 못했어요.' }; });
          });
      });
    },
    registerPushDevice: function (payload) {
      return withToken(function (t) {
        return rpc('register_push_device', {
          p_token: t,
          p_platform: payload.platform,
          p_fcm_token: payload.fcmToken || null,
          p_endpoint: payload.endpoint || null,
          p_p256dh: payload.p256dh || null,
          p_auth: payload.auth || null,
          p_app_version: payload.version || null
        });
      });
    },
    revokePushDevice: function (deviceId) {
      return withToken(function (t) { return rpc('revoke_push_device', { p_token: t, p_device_id: deviceId }); });
    },
    pushInbox: function (limit) {
      return withToken(function (t) { return rpc('list_push_inbox', { p_token: t, p_limit: limit || 30 }); });
    },
    /* 웹 푸시 공개 키(VAPID) — 발송 함수가 알려 줍니다. 비밀 값이 아닙니다. */
    pushPublicKey: function () {
      return request('/functions/v1/push-send?vapid=1', { method: 'GET' })
        .then(function (r) { return (r && r.key) || null; });
    },

    /* --- 관리자(문주) --- */
    admin: {
      getSettings: function () {
        return withToken(function (t) { return rpc('admin_get_settings', { p_token: t }); });
      },
      updateInviteCode: function (code) {
        return withToken(function (t) { return rpc('admin_update_invite_code', { p_token: t, p_new_code: code }); });
      },
      listMembers: function () {
        return withToken(function (t) { return rpc('admin_list_members', { p_token: t }); });
      },
      kick: function (memberId, reason) {
        return withToken(function (t) {
          return rpc('admin_kick_member', { p_token: t, p_member_id: memberId, p_reason: reason || null });
        });
      },
      ban: function (memberId, reason) {
        return withToken(function (t) {
          return rpc('admin_ban_member', { p_token: t, p_member_id: memberId, p_reason: reason || null });
        });
      },
      resetPin: function (memberId) {
        return withToken(function (t) { return rpc('admin_reset_member_pin', { p_token: t, p_member_id: memberId }); });
      },
      restore: function (memberId) {
        return withToken(function (t) { return rpc('admin_restore_member', { p_token: t, p_member_id: memberId }); });
      },
      renameMember: function (memberId, newNickname) {
        return withToken(function (t) {
          return rpc('admin_rename_member', { p_token: t, p_member_id: memberId, p_new_nickname: newNickname });
        });
      },
      listRenames: function () {
        return withToken(function (t) { return rpc('admin_list_renames', { p_token: t, p_limit: 100 }); });
      },
      setRole: function (memberId, role) {
        return withToken(function (t) {
          return rpc('admin_set_role', { p_token: t, p_member_id: memberId, p_role: role });
        });
      },
      createNotice: function (title, body, tag, pinned) {
        return withToken(function (t) {
          return rpc('admin_create_notice', {
            p_token: t, p_title: title, p_body: body,
            p_tag: tag || '공지', p_pinned: !!pinned
          });
        });
      },
      deleteNotice: function (noticeId) {
        return withToken(function (t) { return rpc('admin_delete_notice', { p_token: t, p_notice_id: noticeId }); });
      },
      updateNotice: function (noticeId, title, body, tag, pinned) {
        return withToken(function (t) {
          return rpc('admin_update_notice', {
            p_token: t, p_notice_id: noticeId, p_title: title, p_body: body,
            p_tag: tag || '공지', p_pinned: !!pinned
          });
        });
      },
      createEvent: function (payload) {
        return withToken(function (t) {
          return rpc('admin_create_event', {
            p_token: t,
            p_title: payload.title,
            p_starts_at: payload.startsAt,
            p_place: payload.place || '',
            p_tag: payload.tag || '모임',
            p_note: payload.note || '',
            p_ends_at: payload.endsAt || null,
            p_repeat_weekly: !!payload.repeatWeekly,
            p_repeat_weekdays: payload.repeatWeekly ? (payload.repeatWeekdays || []) : []
          });
        });
      },
      deleteEvent: function (eventId) {
        return withToken(function (t) { return rpc('admin_delete_event', { p_token: t, p_event_id: eventId }); });
      },
      updateEvent: function (eventId, payload) {
        return withToken(function (t) {
          return rpc('admin_update_event', {
            p_token: t,
            p_event_id: eventId,
            p_title: payload.title,
            p_starts_at: payload.startsAt,
            p_place: payload.place === undefined ? null : payload.place,
            p_tag: payload.tag || null,
            p_note: payload.note === undefined ? null : payload.note,
            p_ends_at: payload.endsAt || null,
            p_repeat_weekly: !!payload.repeatWeekly,
            p_repeat_weekdays: payload.repeatWeekly ? (payload.repeatWeekdays || []) : []
          });
        });
      },
      createCoupon: function (payload) {
        return withToken(function (t) {
          return rpc('admin_create_coupon', {
            p_token: t,
            p_code: payload.code,
            p_title: payload.title,
            p_reward: payload.reward,
            p_expires_on: payload.expiresOn || null,
            p_tone: payload.tone || 'lotus'
          });
        });
      },
      deleteCoupon: function (couponId) {
        return withToken(function (t) { return rpc('admin_delete_coupon', { p_token: t, p_coupon_id: couponId }); });
      },
      deleteChatMessage: function (messageId) {
        return withToken(function (t) {
          return rpc('admin_delete_chat_message', { p_token: t, p_message_id: messageId });
        });
      },
      deleteAlbumPost: function (postId) {
        return withToken(function (t) { return rpc('admin_delete_album_post', { p_token: t, p_post_id: postId }); });
      }
    },

    /* --- 마이홈 (supabase/migration-myhome-01~05.sql) --- */
    myhome: {
      // 본인 포인트 잔액 + 최근 내역(읽기 전용 RPC). 서버가 로그인 토큰으로 본인만 돌려줘요
      myPoints: function (limit, offset) {
        return withToken(function (t) {
          return rpc('myhome_my_points', { p_token: t, p_limit: limit || 5, p_offset: Math.max(0, Math.floor(Number(offset) || 0)) });
        });
      },
      /* 상점 카탈로그 — v578: 정적 목록(js/shop-items-data.js)에서 읽습니다.
         앱을 열 때마다 서버에서 157개(약 36KB)를 받지 않게 하려는 것입니다.
         아이템을 추가·수정·가격 변경하면 tools/gen-shop-items.py 로 파일을 다시 만들고 배포해야 합니다.
         (혜민님 결정 2026-12-17) 정적 파일을 못 읽은 기기에서는 예전처럼 서버에서 받습니다. */
      shopItems: function () {
        if (window.YM_SHOP_ITEMS && window.YM_SHOP_ITEMS.length) {
          return Promise.resolve(window.YM_SHOP_ITEMS);
        }
        return select('shop_items', 'select=*&order=price.asc');
      },
      // 방 보기: 공개 방은 비로그인도 가능, 내 방은 토큰을 같이 보내요
      viewRoom: function (ownerId) {
        var args = { p_owner: ownerId };
        var t = token();
        if (t) { args.p_token = t; }
        return rpc('myhome_view_room', args);
      },
      purchase: function (itemId) {
        return withToken(function (t) { return rpc('myhome_purchase', { p_token: t, p_item: itemId }); });
      },
      purchaseSet: function (setId) {
        return withToken(function (t) { return rpc('myhome_purchase_set', { p_token: t, p_set: setId }); });
      },
      resellQuote: function (itemId) {
        return withToken(function (t) { return rpc('myhome_resell_quote', { p_token: t, p_item: itemId }); });
      },
      resell: function (itemId) {
        return withToken(function (t) { return rpc('myhome_resell', { p_token: t, p_item: itemId }); });
      },
      equip: function (itemId, slot) {
        return withToken(function (t) { return rpc('myhome_equip', { p_token: t, p_item: itemId, p_slot: slot }); });
      },
      unequip: function (itemId) {
        return withToken(function (t) { return rpc('myhome_unequip', { p_token: t, p_item: itemId }); });
      },
      listComments: function (ownerId) {
        return rpc('myhome_list_comments', { p_owner: ownerId });
      },
      addComment: function (ownerId, body) {
        return withToken(function (t) { return rpc('myhome_add_comment', { p_token: t, p_owner: ownerId, p_body: body }); });
      },
      // 일촌평 수정(작성자 본인만) / 삭제(작성자 본인 + 방 주인). 서버: supabase/migration-myhome-11-comment-edit.sql (draft)
      updateComment: function (commentId, body) {
        return withToken(function (t) { return rpc('myhome_update_comment', { p_token: t, p_comment: commentId, p_body: body }); });
      },
      deleteComment: function (commentId) {
        return withToken(function (t) { return rpc('myhome_delete_comment', { p_token: t, p_comment: commentId }); });
      },
      // 이벤트 복권 (운영진 지급분): 내 복권 목록 / 열기. 서버: supabase/migration-myhome-13-event-lottery.sql (draft)
      eventLotteryMy: function () {
        return withToken(function (t) { return rpc('myhome_event_lottery_my', { p_token: t }); });
      },
      eventLotteryDraw: function (lotteryId) {
        return withToken(function (t) { return rpc('myhome_event_lottery_draw', { p_token: t, p_lottery: lotteryId }); });
      },
      // 내 방 공개/비공개(본인 방만). 서버 myhome_set_room_public (draft)
      setRoomPublic: function (pub) {
        return withToken(function (t) { return rpc('myhome_set_room_public', { p_token: t, p_public: !!pub }); });
      },
      toggleLike: function (ownerId) {
        return withToken(function (t) { return rpc('myhome_toggle_like', { p_token: t, p_owner: ownerId }); });
      },
      logVisit: function (ownerId) {
        return withToken(function (t) { return rpc('myhome_log_visit', { p_token: t, p_owner: ownerId }); });
      },
      // 문파원 방문 목록(방 있는 문파원 전체, 최근에 내 방에 온 사람 먼저). 서버 myhome_visit_list: supabase/migration-myhome-08-visitlist.sql (draft)
      visitList: function () {
        return withToken(function (t) { return rpc('myhome_visit_list', { p_token: t }); });
      },
      lotteryBuy: function (roundId) {
        return withToken(function (t) { return rpc('myhome_lottery_buy', { p_token: t, p_round_id: roundId || null }); });
      },
      lotteryRounds: function () {
        return withToken(function (t) { return rpc('myhome_lottery_rounds', { p_token: t }); });
      },
      lotteryRoundWinners: function (roundId) {
        return withToken(function (t) { return rpc('myhome_lottery_round_winners', { p_token: t, p_round_id: roundId }); });
      },
      lotteryClaim: function (drawId, itemId) {
        return withToken(function (t) { return rpc('myhome_lottery_claim', { p_token: t, p_draw_id: drawId, p_item: itemId }); });
      },
      /* --- 보관함(꾸미기 서랍): supabase/migration-myhome-06-drawer.sql 이 먼저 적용돼야 해요 --- */
      // 방 배경 바꾸기 (itemId null 이면 기본 배경)
      setBackground: function (itemId) {
        return withToken(function (t) { return rpc('myhome_set_background', { p_token: t, p_item: itemId }); });
      },
      // 가구 배치하기 (x,y 0~1000 · z · 크기 작게/보통/크게)
      placeItem: function (itemId, x, y, z, scale) {
        return withToken(function (t) { return rpc('myhome_place_item', { p_token: t, p_item: itemId, p_x: x, p_y: y, p_z: z || 0, p_scale: scale || '보통' }); });
      },
      // 착용 아바타 자리 저장(본인 방). x,y 0~1000 발밑 기준 · layer = 아바타 뒤에 깔리는 가구 수 · sit = 방문자에게 보일 앉은 자세. x,y 가 null 이면 기본 자리.
      // 서버: supabase/migration-myhome-avatar-pos.sql (draft)
      setAvatarPos: function (x, y, layer, sit) {
        return withToken(function (t) { return rpc('myhome_set_avatar_pos', { p_token: t, p_x: x, p_y: y, p_layer: (layer == null ? null : layer), p_sit: (sit == null ? null : sit) }); });
      },
      // 배치한 가구 위치 이동
      moveItem: function (itemId, x, y, z) {
        return withToken(function (t) { return rpc('myhome_move_item', { p_token: t, p_item: itemId, p_x: x, p_y: y, p_z: (z == null ? null : z) }); });
      },
      // 배치한 가구 크기 바꾸기
      setItemScale: function (itemId, scale) {
        return withToken(function (t) { return rpc('myhome_set_item_scale', { p_token: t, p_item: itemId, p_scale: scale }); });
      },
      // 배치한 가구 빼기 (보유는 유지)
      unplaceItem: function (itemId) {
        return withToken(function (t) { return rpc('myhome_unplace_item', { p_token: t, p_item: itemId }); });
      },
      // 첫 입장 튜토리얼 완료 저장 (본인 방, 한 번만 바뀜)
      completeTutorial: function () {
        return withToken(function (t) { return rpc('myhome_complete_tutorial', { p_token: t }); });
      }
    }
  };
})();

/* 연못 — 게임 밖 알림(웹 푸시) 켜기/끄기
 *
 *  · 아이폰: 홈 화면에 추가한 앱에서만 동작합니다(iOS 16.4+). 알림은 배너로 떠요.
 *    사파리 탭 상태에서는 아예 켤 수 없어서, 화면에서 그렇게 안내합니다.
 *  · 안드로이드는 알림 전용 앱(APK)이 따로 있어서 여기서는 켜지 않습니다.
 *  · 서버: register_push_device / revoke_push_device (Supabase RPC), 발송은 Edge Function push-send.
 *  · 권한 요청은 반드시 사용자가 누른 그 순간에 시작해야 합니다(iOS 규칙). enable() 첫 줄이 그 이유입니다.
 */
(function () {
  'use strict';

  var LS_DEVICE = 'ym.push.device';      /* { id, endpoint } — 이 기기의 구독 표시 */
  var PLATFORM = 'ios';                  /* 서버 표기: 'ios' = 웹 푸시(발송 함수가 웹 푸시 경로로 보냅니다) */

  function db() { return window.YM_DB || null; }

  function isIos() {
    var ua = (window.navigator && window.navigator.userAgent) || '';
    if (/iPad|iPhone|iPod/.test(ua)) { return true; }
    /* 아이패드 사파리는 맥으로 보입니다 */
    return (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  }

  function isStandalone() {
    if (window.navigator.standalone === true) { return true; }
    return !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  }

  function supported() {
    return !!(window.navigator && 'serviceWorker' in window.navigator &&
              window.PushManager && window.Notification && window.isSecureContext !== false);
  }

  function device() {
    try { return JSON.parse(window.localStorage.getItem(LS_DEVICE) || 'null'); }
    catch (e) { return null; }
  }

  function setDevice(d) {
    try {
      if (d) { window.localStorage.setItem(LS_DEVICE, JSON.stringify(d)); }
      else { window.localStorage.removeItem(LS_DEVICE); }
    } catch (e) { /* 저장 못 해도 동작에는 지장 없음 */ }
  }

  /* 화면에서 쓰는 상태
   *   'unsupported'  이 브라우저에서는 알림 자체를 못 씀
   *   'need-install' 아이폰인데 홈 화면 앱이 아님
   *   'phone-only'   PC 등 — 폰에서 켜야 함
   *   'denied'       권한이 꺼져 있음
   *   'on' / 'off'
   */
  function state() {
    if (!isIos()) { return 'phone-only'; }
    if (!supported()) { return isIos() && !isStandalone() ? 'need-install' : 'unsupported'; }
    if (!isStandalone()) { return 'need-install'; }
    if (window.Notification.permission === 'denied') { return 'denied'; }
    if (window.Notification.permission === 'granted' && device()) { return 'on'; }
    return 'off';
  }

  function b64ToU8(base64) {
    var pad = new Array(5 - (base64.length % 4)).join('=');
    var s = (base64 + pad).replace(/-/g, '+').replace(/_/g, '/');
    var raw = window.atob(s);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) { out[i] = raw.charCodeAt(i); }
    return out;
  }

  function fail(message) { var e = new Error(message); return e; }

  function enable() {
    /* ⚠️ 첫 줄에서 바로 권한을 물어야 합니다. 앞에 await 를 두면 iOS 가 거절합니다. */
    if (!supported()) {
      return Promise.reject(fail(isIos() && !isStandalone()
        ? '아이폰은 홈 화면에 추가한 앱에서만 알림을 켤 수 있어요.'
        : '이 브라우저에서는 알림을 켤 수 없어요.'));
    }
    if (!isIos()) { return Promise.reject(fail('안드로이드는 알림 앱(APK)에서 켜 주세요.')); }
    if (!isStandalone()) { return Promise.reject(fail('아이폰은 홈 화면에 추가한 앱에서만 알림을 켤 수 있어요.')); }

    var asked = window.Notification.requestPermission();

    return asked.then(function (perm) {
      if (perm !== 'granted') {
        throw fail(perm === 'denied'
          ? '알림 권한이 꺼져 있어요. 아이폰 설정 > 알림 > 연못 에서 허용해 주세요.'
          : '알림 권한을 허용해야 켜져요.');
      }
      return window.navigator.serviceWorker.ready;
    }).then(function (reg) {
      if (!reg || !reg.pushManager) { throw fail('이 기기에서는 알림을 준비하지 못했어요.'); }
      return db().pushPublicKey().then(function (key) {
        if (!key) { throw fail('서버에 알림 열쇠가 아직 없어요. 운영진에게 알려 주세요.'); }
        return reg.pushManager.getSubscription().then(function (sub) {
          if (sub) { return sub; }
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(key) });
        });
      });
    }).then(function (sub) {
      var j = sub.toJSON ? sub.toJSON() : {};
      var keys = j.keys || {};
      return db().registerPushDevice({
        platform: PLATFORM,
        endpoint: j.endpoint || sub.endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        version: window.APP_BUILD_VER || null
      }).then(function (r) {
        setDevice({ id: (r && r.device_id) || null, endpoint: j.endpoint || sub.endpoint });
        return { ok: true, device_id: r && r.device_id };
      });
    });
  }

  function disable() {
    var saved = device();
    var stop = function () {
      setDevice(null);
      return { ok: true };
    };
    if (!supported() || !window.navigator.serviceWorker) { return Promise.resolve(stop()); }

    return window.navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      var un = sub ? sub.unsubscribe().catch(function () { return false; }) : Promise.resolve(true);
      return un.then(function () {
        if (!saved || !saved.id) { return stop(); }
        return db().revokePushDevice(saved.id).then(stop, function () { return stop(); });
      });
    }, function () { return stop(); });
  }

  /* 앱을 다시 열었을 때 서버 쪽 기기 정보를 최신으로 맞춥니다(토큰이 바뀌는 경우 대비). 조용히 실패해도 됩니다. */
  function sync() {
    if (!isIos() || !isStandalone() || !supported()) { return Promise.resolve(null); }
    if (window.Notification.permission !== 'granted') { return Promise.resolve(null); }
    if (!device()) { return Promise.resolve(null); }
    return window.navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription();
    }).then(function (sub) {
      if (!sub) { setDevice(null); return null; }
      var j = sub.toJSON ? sub.toJSON() : {};
      var keys = j.keys || {};
      return db().registerPushDevice({
        platform: PLATFORM,
        endpoint: j.endpoint || sub.endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        version: window.APP_BUILD_VER || null
      }).then(function (r) {
        setDevice({ id: (r && r.device_id) || null, endpoint: j.endpoint || sub.endpoint });
        return r;
      });
    }).catch(function () { return null; });
  }

  window.YM_PUSH = {
    state: state,
    enable: enable,
    disable: disable,
    sync: sync,
    isIos: isIos,
    isStandalone: isStandalone
  };
})();

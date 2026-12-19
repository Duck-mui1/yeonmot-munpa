/* ============================================================
   🏅 명예의 전당 (v92) — 각 미니게임 화면에서 그 게임의 주차별 TOP5 를 봅니다.
   ------------------------------------------------------------
   · 문파원 전용 · 서버 RPC(list_hall_of_fame_weeks / get_hall_of_fame)에서 읽습니다.
   · 서버 SQL(migration-hall-of-fame.sql) 전에는 '아직 준비 중이에요'만 보여 줍니다.
   · 첫 기록(11월 5주차)은 누적 최고 기록 기준이라 화면에도 그렇게 적습니다.
   · 사용: YM_HOF.open({ game, live, guest, fetchWeeks, fetchWeek, avatarHtml, mock })
   ============================================================ */
(function () {
  'use strict';

  var GAMES = {
    gyeongdan: { name: '경단만들기', mark: '🍡' },
    sinsupang: { name: '신수팡', mark: '🐾' },
    sinsumoa: { name: '신수모아', mark: '🫧' },
    survival: { name: '연못 생존기', mark: '🦆' },
    duckrun: { name: '오리 대모험', mark: '🐤' },
    bobble: { name: '연못보글', mark: '🫧' },
    mole: { name: '연못 두더지 뿅', mark: '🔨' },   /* 12/20 준형 님 — 주간 순위·명예의 전당에 다른 미니게임과 함께 */
    battle: { name: '연못배틀보글', mark: '⚔️' }   /* 12/9 준형 님 — 배틀 주간 기록도 명예의 전당에 보관 */
  };
  var MEDAL = { 1: ['gold', '금'], 2: ['silver', '은'], 3: ['bronze', '동'] };
  var MEDAL_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M7 2h4l1 5-3 1zM17 2h-4l-1 5 3 1z" fill="currentColor" opacity=".6"/><circle cx="12" cy="15" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11.8l1.1 2.2 2.4.3-1.8 1.7.5 2.4-2.2-1.2-2.2 1.2.5-2.4-1.8-1.7 2.4-.3z" fill="currentColor"/></svg>';

  var root = null;
  var st = null;

  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function kst(iso, withTime) {
    if (!iso) { return ''; }
    var d = new Date(iso);
    if (isNaN(d.getTime())) { return ''; }
    try {
      var o = { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric', day: 'numeric' };
      if (withTime) { o.hour = '2-digit'; o.minute = '2-digit'; o.hour12 = false; }
      var parts = {};
      new Intl.DateTimeFormat('en-US', o).formatToParts(d).forEach(function (p) { parts[p.type] = p.value; });
      var s = parts.year + '.' + parts.month + '.' + parts.day;
      if (withTime) { s += ' ' + parts.hour.replace('24', '00') + ':' + parts.minute; }
      return s;
    } catch (e) { return ''; }
  }
  function shortDate(iso) {
    var k = kst(iso, false);
    var m = /^\d+\.(\d+)\.(\d+)$/.exec(k);
    return m ? (m[1] + '/' + m[2]) : '';
  }
  function dateOnly(s) {
    if (!s) { return ''; }
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
    return m ? (m[1] + '.' + Number(m[2]) + '.' + Number(m[3])) : '';
  }

  function scoreText(game, e) {
    var n = Number(e.score) || 0;
    if (game === 'survival') { return (n / 100).toFixed(2) + '초'; }
    if (game === 'battle') { return n.toLocaleString('ko-KR') + '턴'; }   /* 배틀: 생존 턴 */
    return n.toLocaleString('ko-KR') + '점';
  }
  function extraText(game, e) {
    if (e.extra === null || e.extra === undefined) {
      /* v478 (준형 님 12/13): 배틀은 승/패가 같이 보여야 한다. 값이 없는 옛 기록은 '기록 없음'으로 적는다. */
      return game === 'battle' ? '승/패 기록 없음' : '';
    }
    if (game === 'gyeongdan') { return '최고 ' + e.extra + '단계'; }
    if (game === 'sinsupang' || game === 'sinsumoa' || game === 'mole') { return '콤보 ' + e.extra; }
    if (game === 'battle') {   /* 배틀: extra = 방어승*1000+방어패 (서버 보관 규칙) */
      var w = Math.floor((Number(e.extra) || 0) / 1000), l = (Number(e.extra) || 0) % 1000;
      return w + '승 ' + l + '패';
    }
    return '';
  }

  function pad2(n) { n = String(n); return n.length < 2 ? '0' + n : n; }
  /* 월 탭 분류: 주간 기록(wk-YYYYMMDD)은 집계 끝날(period_end)이 속한 달, 그 밖의 날짜 키(pre08-YYYYMMDD)는 그 날짜의 달 */
  function weekMonth(w) {
    if (w._m) { return w._m; }
    var m = /^(\d{4})-(\d{1,2})-/.exec(String(w.week_key || ''));
    if (m) { return m[1] + '-' + (m[2].length < 2 ? '0' + m[2] : m[2]); }
    return 'etc';
  }
  function prepareWeeks(list) {
    var weekly = [];
    list.forEach(function (w) {
      w._m = ''; w._label = '';
      var key = String(w.week_key || '');
      var d = /^wk-(\d{4})(\d{2})(\d{2})$/.exec(key);
      if (d) {
        var pe = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(w.period_end || ''));
        w._m = pe ? (pe[1] + '-' + pe[2]) : (d[1] + '-' + d[2]);
        weekly.push(w);
        return;
      }
      var x = /^[a-z0-9]+-(\d{4})(\d{2})(\d{2})$/.exec(key);
      if (x) { w._m = x[1] + '-' + x[2]; }
    });
    /* 같은 달 안에서 오래된 주부터 1주차, 2주차 … */
    weekly.slice().sort(function (a, b) { return String(a.period_start || a.week_key) < String(b.period_start || b.week_key) ? -1 : 1; })
      .forEach(function (w) {
        var n = 0;
        weekly.forEach(function (o) { if (o._m === w._m && String(o.period_start || o.week_key) <= String(w.period_start || w.week_key)) { n += 1; } });
        w._label = Number(w._m.slice(5)) + '월 ' + n + '주차';
      });
    return list;
  }
  function monthLabel(key) {
    var m = /^(\d{4})-(\d{2})$/.exec(key);
    return m ? (Number(m[2]) + '월') : '기타';
  }

  function build() {
    if (root) { return; }
    root = document.createElement('section');
    root.id = 'hof';   /* v347: 뒤로가기 처리가 이 창을 찾을 수 있게 (v344 누락) */
    root.className = 'hof';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'hof-title');
    root.innerHTML =
      '<div class="hof__panel">' +
        '<header class="hof__head">' +
          '<p class="hof__title" id="hof-title"></p>' +
          '<button type="button" class="hof__close" id="hof-close" aria-label="명예의 전당 닫기">' +
            '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
          '</button>' +
        '</header>' +
        '<div class="hof__body" id="hof-body"></div>' +
      '</div>';
    document.body.appendChild(root);
    root.addEventListener('click', function (e) {
      var t = e.target;
      if (t === root || (t.closest && t.closest('#hof-close'))) { close(); return; }
      var m = t.closest ? t.closest('[data-hof-month]') : null;
      if (m) { st.month = m.getAttribute('data-hof-month'); pickFirstWeekOfMonth(); return; }
      var w = t.closest ? t.closest('[data-hof-week]') : null;
      if (w) { loadWeek(w.getAttribute('data-hof-week')); return; }
      if (t.closest && t.closest('[data-hof-retry]')) { loadWeeks(); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && root && !root.hidden) { e.stopPropagation(); close(); }
    }, true);
  }

  function close() {
    if (!root || root.hidden) { return; }
    root.hidden = true;
    document.body.classList.remove('is-locked-hof');
    if (st && st.returnFocus && st.returnFocus.focus) { try { st.returnFocus.focus(); } catch (e) {} }
  }

  function isMissing(err) {
    var code = String(err && err.code || '');
    var msg = String(err && err.message || '');
    return code === 'PGRST202' || code === '42883' || (err && err.status === 404) ||
      msg.indexOf('Could not find the function') !== -1;
  }

  function body() { return document.getElementById('hof-body'); }

  function paintShell(html) { body().innerHTML = html; }

  function notice(kind, html) {
    paintShell('<div class="hof__empty hof__empty--' + kind + '">' + html + '</div>');
  }

  function open(opts) {
    build();
    var g = GAMES[opts && opts.game] ? opts.game : 'gyeongdan';
    st = { opts: opts || {}, game: g, weeks: [], month: null, week: null, data: null, token: 0,
           returnFocus: document.activeElement };
    document.getElementById('hof-title').innerHTML =
      '<span class="hof__mark" aria-hidden="true">' + MEDAL_SVG + '</span>명예의 전당<em>' +
      esc(GAMES[g].name) + '</em>' + (st.opts.mock ? '<b class="hof__mock">MOCK</b>' : '');
    root.hidden = false;
    document.body.classList.add('is-locked-hof');
    if (st.opts.guest || !st.opts.live) {
      notice('info', '명예의 전당은 <b>연못 문파원</b>만 볼 수 있어요.<br>로그인한 문파에서 열어 주세요.');
      return;
    }
    loadWeeks();
  }

  function loadWeeks() {
    var my = ++st.token;
    notice('info', '기록을 불러오는 중이에요…');
    Promise.resolve().then(function () { return st.opts.fetchWeeks(); }).then(function (list) {
      if (my !== st.token) { return; }
      st.weeks = prepareWeeks(Array.isArray(list) ? list : []);
      if (!st.weeks.length) {
        notice('info', '아직 올라온 기록이 없어요.<br>첫 기록이 쌓이면 여기에 나와요.');
        return;
      }
      st.month = weekMonth(st.weeks[0]);
      loadWeek(st.weeks[0].week_key);
    }).catch(function (err) {
      if (my !== st.token) { return; }
      if (isMissing(err)) {
        notice('wait', '명예의 전당이 아직 준비 중이에요.<br>서버 준비가 끝나면 열려요.');
      } else {
        notice('err', '명예의 전당을 불러오지 못했어요.<br>' + esc(err && err.message || '') +
          '<br><button type="button" class="hof__retry" data-hof-retry="1">다시 시도</button>');
      }
    });
  }

  function pickFirstWeekOfMonth() {
    var list = st.weeks.filter(function (w) { return weekMonth(w) === st.month; });
    if (list.length) { loadWeek(list[0].week_key); }
  }

  function loadWeek(key) {
    var my = ++st.token;
    st.week = key;
    var cur = null;
    st.weeks.forEach(function (w) { if (w.week_key === key) { cur = w; } });
    if (cur) { st.month = weekMonth(cur); }
    paint(cur, null, true);
    Promise.resolve().then(function () { return st.opts.fetchWeek(key); }).then(function (res) {
      if (my !== st.token) { return; }
      st.data = res;
      paint(cur, res, false);
    }).catch(function (err) {
      if (my !== st.token) { return; }
      paint(cur, null, false, isMissing(err) ? '명예의 전당이 아직 준비 중이에요.' : (err && err.message || '불러오지 못했어요.'));
    });
  }

  function chips() {
    var months = [];
    st.weeks.forEach(function (w) {
      var m = weekMonth(w);
      if (months.indexOf(m) === -1) { months.push(m); }
    });
    var html = '<div class="hof__pick" role="group" aria-label="월 선택">';
    months.forEach(function (m) {
      html += '<button type="button" class="hof__chip' + (m === st.month ? ' is-on' : '') + '" data-hof-month="' + esc(m) +
        '" aria-pressed="' + (m === st.month ? 'true' : 'false') + '">' + esc(monthLabel(m)) + '</button>';
    });
    html += '</div><div class="hof__pick hof__pick--weeks" role="group" aria-label="주차 선택">';
    st.weeks.forEach(function (w) {
      if (weekMonth(w) !== st.month) { return; }
      html += '<button type="button" class="hof__chip hof__chip--week' + (w.week_key === st.week ? ' is-on' : '') +
        '" data-hof-week="' + esc(w.week_key) + '" aria-pressed="' + (w.week_key === st.week ? 'true' : 'false') + '">' +
        esc(w._label || w.label) + '</button>';
    });
    return html + '</div>';
  }

  function avatar(name, av) {
    var painted = '';
    if (typeof st.opts.avatarHtml === 'function') { painted = st.opts.avatarHtml(String(name || ''), av) || ''; }
    if (painted) { return painted; }
    return '<span class="hof-row__avatar hof-row__avatar--letter" aria-hidden="true">' + esc(String(name || '?').charAt(0)) + '</span>';
  }

  function paint(week, res, loading, errText) {
    var html = chips();
    if (week) {
      var span = (week.period_start && week.period_end)
        ? '집계 기간 ' + dateOnly(week.period_start) + ' ~ ' + dateOnly(week.period_end)
        : '집계 시각 ' + kst(week.captured_at, true);
      html += '<p class="hof__span">' + esc(span) + '</p>';
      if (week.basis === 'cumulative_first') {
        html += '<p class="hof__basis">첫 기록이에요 · 주간 기록이 아니라 <b>지금까지 쌓인 최고 점수</b> 기준이에요.</p>';
      }
    }
    if (loading) {
      html += '<div class="hof__empty hof__empty--info">불러오는 중이에요…</div>';
    } else if (errText) {
      html += '<div class="hof__empty hof__empty--err">' + esc(errText) + '</div>';
    } else {
      var rows = res && res.games && res.games[st.game] || [];
      if (!rows.length) {
        html += '<div class="hof__empty hof__empty--info">이 주차에는 ' + esc(GAMES[st.game].name) + ' 기록이 없어요.</div>';
      } else {
        html += '<ol class="hof__list">';
        rows.forEach(function (e) {
          var r = Number(e.rank) || 0;
          var medal = MEDAL[r];
          var sub = [extraText(st.game, e), e.achieved_at ? (shortDate(e.achieved_at) + ' 기록') : ''].filter(Boolean).join(' · ');
          html += '<li class="hof-row' + (medal ? ' hof-row--m' + r : '') + '">' +
            '<span class="hof-row__rank">' + (medal ? '<span class="hof-row__medal hof-row__medal--' + medal[0] + '" role="img" aria-label="' + medal[1] + '메달 ' + r + '위">' + r + '</span>' : '<span aria-label="' + r + '위">' + r + '</span>') + '</span>' +
            avatar(e.nickname, e.avatar) +
            '<span class="hof-row__who"><b>' + esc(e.nickname) + '</b>' + (sub ? '<em>' + esc(sub) + '</em>' : '') + '</span>' +
            '<span class="hof-row__score">' + esc(scoreText(st.game, e)) + '</span></li>';
        });
        html += '</ol>';
      }
    }
    paintShell(html);
  }

  window.YM_HOF = { open: open, close: close, _games: GAMES };
})();

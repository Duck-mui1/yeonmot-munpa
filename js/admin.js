/* 운영진 전용 관리 페이지 (로컬 초안, 미배포). api = { overview(from,to), save(date,key,ids) }.
 * 1) 주차별 참석 현황(컨텐츠 기록 자동 반영)  2) 개별 포인트 수동 지급. 참석 체크 칸 없음. */
(function () {
  'use strict';
  var KEYS = [
    { key: 'yosin', title: '요신 토벌령' }, { key: 'gyegye', title: '결계지 방어' },
    { key: 'singi', title: '신기 쟁탈전' }, { key: 'mihok', title: '미혹의 정원' }
  ];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ymd(d) { var z = new Date(d.getTime() + 9 * 3600000); return z.toISOString().slice(0, 10); }
  /* 주 기준: 수요일~화요일 (앱의 기존 문파컨텐츠 기록 화면과 같은 기준, app.js pcWeek) */
  function weekStart(date) {
    var p = date.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return new Date(d.getTime() - ((d.getUTCDay() - 3 + 7) % 7) * 86400000).toISOString().slice(0, 10);
  }
  function weekLabel(w) {
    var p = w.split('-'), a = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])), b = new Date(a.getTime() + 6 * 86400000);
    var f = function (x) { return (x.getUTCMonth() + 1) + '.' + x.getUTCDate(); };
    var n = Math.ceil(a.getUTCDate() / 7);
    return (a.getUTCMonth() + 1) + '월 ' + n + '주차 · ' + f(a) + '(수)~' + f(b) + '(화)';
  }
  function md(s) { var p = s.split('-'); return p[1] + '.' + p[2]; }

  function evUntilFmt(iso) {
    var t = Date.parse(iso); if (isNaN(t)) { return ''; }
    var d = new Date(t + 9 * 3600000), z = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getUTCMonth() + 1) + '.' + d.getUTCDate() + ' ' + z(d.getUTCHours()) + ':' + z(d.getUTCMinutes());
  }
  function evUntilText() { return evUntilFmt(new Date(Date.now() + 7 * 86400000).toISOString()); }
  function evHistoryHtml(list) {
    list = list || [];
    if (!list.length) { return '<p class="adm__note">아직 없어요</p>'; }
    return list.slice(0, 5).map(function (x) {
      var row = function (k, v) { return '<div class="adm__kv"><span>' + k + '</span><b>' + v + '</b></div>'; };
      return '<div class="adm__ev"><div class="adm__ev-head"><b>' + esc(x.title) + '</b><span>' + esc(String(x.created_at).slice(5, 10).replace('-', '.')) + '</span></div><div class="adm__ev-grid">' +
        row('복권 종류', x.kind === 'small' ? '작은 복권' : '큰 복권') +
        row('대상', x.scope === 'one' ? esc(x.target_nick || '개인') : '전체') +
        row('지급 장수', esc(String(x.tickets)) + '장') +
        row('연 장수', esc(String(x.drawn)) + '장') +
        (x.expires_at ? row('유효기간', '~' + esc(evUntilFmt(x.expires_at)) + (Date.parse(x.expires_at) <= Date.now() ? ' (만료됨)' : '까지')) : '') +
        (x.expired_unopened != null ? row('안 연 장수', esc(String(x.open_unopened || 0)) + '장 (만료 ' + esc(String(x.expired_unopened)) + '장)') : '') +
        row('나간 포인트', Number(x.paid || 0).toLocaleString() + 'P') +
        '</div></div>';
    }).join('');
  }
  function render(root, api, opts) {
    opts = opts || {};
    var MAXP = 5000;
    var st = { mg: { open: false, loaded: false, busy: false, rows: [], msg: '' }, mga: { open: true, loaded: false, busy: false, rows: [], msg: '' }, wr: { list: [], sel: '', rep: null, ex: {}, loaded: false, busy: false, msg: '', open: null }, attOpen: null, wkOpen: {}, exw: {}, tab: {}, grant: { member: '', amount: '', note: '', confirm: false, busy: false, msg: '', req: null }, grants: [], ev: { kind: 'big', member: 'ALL', title: '', confirm: false, busy: false, msg: '', req: null, list: [] }, date: opts.today || ymd(new Date()), key: 'yosin', data: null, checked: {}, busy: false, msg: '', push: { title: '', body: '', link: '', busy: false, msg: '', confirm: false } };
    function recs(date, key) { return (st.data.records || []).filter(function (r) { return r.date === date && r.key === key; }); }
    function loadChecked() {
      st.checked = {};

    }
    var WTITLE = { singi: '신기 쟁탈전', mihok: '미혹의 정원', gyegye: '결계지 방어', yosin: '요신 토벌령' };
    var NOSPLIT = { singi: true, mihok: true };  /* 사용자 지시(12/3): 신기·미혹은 분신이 없어 0점은 '0점'으로 표기 */
    var WSTAT = { direct: ['b-d', '직접'], split: ['b-b', '분신'], zero: ['b-b', '분신·0점'], miss: ['b-m', '미참여'], none: ['b-n', '-'], 'new': ['b-w', '신규'] };
    function weeklyHtml() {
      if (!api.weeklyList) { return ''; }
      var w = st.wr;
      if (w.open === null) { try { w.open = localStorage.getItem('adm-wr-open') === '1'; } catch (e) { w.open = false; } }
      var h = '<section class="adm__card adm__wr"><h3 class="adm__wr-h"><button type="button" id="adm-wr-toggle" class="adm__wr-tgl" aria-expanded="' + (w.open ? 'true' : 'false') + '">문파 주간보고<span class="adm__wr-ico">' + (w.open ? '▾' : '▸') + '</span></button></h3>';
      if (!w.open) { return h + '</section>'; }
      if (!w.loaded) { return h + '<p class="adm__note">' + esc(w.msg || '불러오는 중이에요…') + '</p></section>'; }
      if (!w.list.length) { return h + '<p class="adm__note">' + esc(w.msg || '아직 올라온 주간보고가 없어요. 매주 목요일 아침에 올라와요.') + '</p></section>'; }
      h += '<label class="adm__lbl">주 선택</label><select id="adm-wr-sel">' + w.list.map(function (x) {
        return '<option value="' + esc(x.week_start) + '"' + (x.week_start === w.sel ? ' selected' : '') + '>' + esc(weekLabel(x.week_start)) + '</option>'; }).join('') + '</select>';
      var r = w.rep && w.rep.data;
      if (!r) { return h + '<p class="adm__note">' + esc(w.busy ? '불러오는 중이에요…' : (w.msg || '보고를 불러오지 못했어요.')) + '</p></section>'; }
      h += '<h4 class="adm__week">이번 주 결과 · ' + esc(weekLabel(w.rep.week_start)) + '</h4><p class="adm__note">컨텐츠마다 직접 참여한 인원이에요. 아래 명단에서 이름별로 볼 수 있어요.</p>';
      (r.summary || []).forEach(function (c) {
        var tot = (c.direct || 0) + (c.split || 0) + (c.miss || 0) || 1, pct = function (n) { return (n * 100 / tot).toFixed(1); };
        h += '<div class="adm__rc"><div class="adm__rc-top"><b>' + esc(WTITLE[c.key] || c.title) + '</b><span><em>' + (c.direct || 0) + '</em>명 직접 · ' + Math.round((c.direct || 0) * 100 / tot) + '%</span></div>' +
          '<div class="adm__bar"><i class="b-d" style="width:' + pct(c.direct || 0) + '%"></i><i class="b-b" style="width:' + pct(c.split || 0) + '%"></i><i class="b-m" style="width:' + pct(c.miss || 0) + '%"></i></div>' +
          '<small>직접 ' + (c.direct || 0) + ' · ' + (NOSPLIT[c.key] ? '0점' : '분신') + ' ' + (c.split || 0) + ' · 미참여 ' + (c.miss || 0) + (api.excuseList ? ' · 사전 불참 ' + exCount(c.key) + '명' : '') + '</small></div>';
      });
      if (r.note) { h += '<p class="adm__note">' + esc(r.note) + '</p>'; }
      h += '<h4 class="adm__week">문파원 명단</h4><div class="adm__tbl"><table class="adm__wt"><thead><tr><th>이름</th>' + (r.runs || []).map(function (c) { return '<th>' + esc(WTITLE[c.key] || c.title) + '</th>'; }).join('') + '</tr></thead><tbody>';
      var grp = { active: '현역 문파원', ext: '앱 미연결 이름', 'new': '신규 가입(이번 주 제외)' }, last = '';
      (r.rows || []).forEach(function (m) {
        if (m.group !== last) { last = m.group; var n = (r.rows || []).filter(function (x) { return x.group === last; }).length; h += '<tr class="adm__wg"><td colspan="' + (1 + (r.runs || []).length) + '">' + esc(grp[last] || last) + ' · ' + n + '명</td></tr>'; }
        h += '<tr><th scope="row">' + esc(m.nick) + (m.tag ? ' <small>(' + esc(m.tag) + ')</small>' : '') + '</th>' + (m.st || []).map(function (x, i) { var b = WSTAT[x] || ['b-n', x]; var lbl = (x === 'zero' && r.runs && r.runs[i] && NOSPLIT[r.runs[i].key]) ? '0점' : b[1]; var ck = r.runs && r.runs[i] && r.runs[i].key; if (api.excuseList && ck && (x === 'miss' || x === null || x === undefined || (x === 'zero' && NOSPLIT[ck])) && st.wr.ex[ck + '|' + m.nick]) { return '<td><span class="adm__bd b-x">사전 불참</span></td>'; } return '<td><span class="adm__bd ' + b[0] + '">' + esc(lbl) + '</span></td>'; }).join('') + '</tr>';
      });
      h += '</tbody></table></div>' + (api.excuseList ? '<p class="adm__note">「사전 불참」은 컨텐츠 탭의 주차별 참석 현황 명단에서 표시해요. 여기서는 보기만 해요. 미참여 숫자는 그대로예요.</p>' : '') + '<p class="adm__note">직접 · 분신 · 미참여 · 신규. 신기 쟁탈전·미혹의 정원은 분신이 없어 0점으로 표시해요. 회색 -는 그 회차 기록 없음, (탈퇴)는 탈퇴한 사람, (앱미가입)은 게임엔 있고 앱 미가입이에요.</p></section>';
      return h;
    }
    function exCount(key) { var n = 0, k; for (k in st.wr.ex) { if (st.wr.ex[k] && k.indexOf(key + '|') === 0) { n++; } } return n; }
    function loadExcuses(week) {
      st.wr.ex = {};
      if (!api.excuseList || !week) { return; }
      api.excuseList(week).then(function (list) { var m = {}; (list || []).forEach(function (e) { m[e.key + '|' + e.nick] = true; }); if (st.wr.sel === week || !st.wr.sel) { st.wr.ex = m; draw(); } }, function () { /* 표시만 빠질 뿐 보고는 그대로 */ });
    }
    function exW(w) { return st.exw[w] || (st.exw[w] = { set: {}, loaded: false }); }
    function loadRosterExcuse(w) {
      var e = exW(w); if (e.loaded || !api.excuseList) { return; } e.loaded = true;
      api.excuseList(w).then(function (list) { e.set = {}; (list || []).forEach(function (x) { e.set[x.key + '|' + x.member_id] = true; }); draw(); }, function () { e.loaded = false; });
    }
    function toggleRosterExcuse(w, key, id) {
      if (!api.excuseSet || !w || !key || !id) { return; }
      var e = exW(w), k = key + '|' + id, on = !e.set[k];
      e.set[k] = on; draw();
      api.excuseSet(w, key, id, on).then(function () { /* 저장됨 */ }, function () { e.set[k] = !on; st.wr.msg = '사전 불참 표시를 저장하지 못했어요.'; draw(); });
    }
    function loadWeekly(week) {
      var w = st.wr; w.busy = true; w.msg = '';
      return api.weeklyGet(week || null).then(function (rep) { w.rep = rep || null; if (rep) { w.sel = rep.week_start; loadExcuses(rep.week_start); } w.busy = false; draw(); },
        function () { w.busy = false; w.msg = '주간보고를 불러오지 못했어요.'; draw(); });
    }
    function initWeekly() {
      if (!api.weeklyList) { return; }
      api.weeklyList().then(function (list) { st.wr.list = list || []; st.wr.loaded = true; if (st.wr.list.length) { return loadWeekly(st.wr.list[0].week_start); } draw(); },
        function () { st.wr.loaded = true; st.wr.msg = '주간보고를 불러오지 못했어요.'; draw(); });
    }
    function mgLogTimeValue(r) {
      var raw = String((r && r.ts) || ''), m = /^(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})$/.exec(raw);
      if (m) {
        var day = String((r && r.day) || ''), year = /^\d{4}/.test(day) ? Number(day.slice(0, 4)) : new Date().getFullYear();
        return Date.UTC(year, Number(m[1]) - 1, Number(m[2]), Number(m[3]) - 9, Number(m[4]));
      }
      var t = Date.parse(raw);
      return isNaN(t) ? 0 : t;
    }
    function mgLogIsDeleted(r) {
      return /지움|삭제|제거|delete|cancelled|canceled/i.test(String((r && r.kind) || ''));
    }
    function mgLogIsCreated(r) {
      return /파티 만들기|생성|개설|create|created/i.test(String((r && r.kind) || ''));
    }
    function mgLogEventLine(r) {
      var gr = r.grade === 'normal' ? '일반' : (r.grade === 'rare' ? '희귀' : (r.grade === 'legend' ? '전설' : ''));
      var pieces = [r.kind || '기록'];
      if (r.member) { pieces.push(r.member); }
      if (r.detail) { pieces.push(r.detail); }
      if (gr) { pieces.push(gr + ' 티켓'); }
      return '<li class="adm__mglog-event"><time>' + esc(r.ts || '-') + '</time><span>' + pieces.map(esc).join(' · ') + '</span></li>';
    }
    function mgLogGroups(rows) {
      /* admin_mg_log returns day, host, kind, member and minute-resolution ts, but no party ID.
         The server returns newest first. A create event closes that host/day group for older events. */
      var ordered = (rows || []).map(function (r, i) { return { row: r || {}, order: i }; }).sort(function (a, b) {
        var d = mgLogTimeValue(b.row) - mgLogTimeValue(a.row);
        return d || (a.order - b.order);
      });
      var groups = [], current = {}, groupNo = {}, index = 0;
      ordered.forEach(function (entry) {
        var r = entry.row, host = String(r.host || ''), day = String(r.day || ''), key, g;
        if (!host || !day) {
          groups.push({ key: 'unlinked:' + index++, host: host, day: day, events: [r], linked: false, unlinked: true });
          return;
        }
        key = host + '|' + day;
        g = current[key];
        if (!g) {
          var n = groupNo[key] || 0;
          groupNo[key] = n + 1;
          g = { key: key + '|' + n, host: host, day: day, events: [], linked: false };
          current[key] = g;
          groups.push(g);
        }
        g.events.push(r);
        if (mgLogIsCreated(r)) { current[key] = null; }
      });
      groups.forEach(function (item) {
        item.events.sort(function (a, b) {
          var d = mgLogTimeValue(a) - mgLogTimeValue(b);
          if (d) { return d; }
          if (mgLogIsCreated(a) !== mgLogIsCreated(b)) { return mgLogIsCreated(a) ? -1 : 1; }
          if (mgLogIsDeleted(a) !== mgLogIsDeleted(b)) { return mgLogIsDeleted(a) ? 1 : -1; }
          return 0;
        });
        item.last = item.events[item.events.length - 1] || {};
        item.deleted = item.events.some(mgLogIsDeleted);
        item.done = item.events.some(function (r) { return /완료|종료/.test(String(r.kind || '')); });
        var deletedEvents = item.events.filter(mgLogIsDeleted);
        item.deletedAt = deletedEvents.length ? deletedEvents[deletedEvents.length - 1].ts : '';
        var accepted = {};
        item.events.forEach(function (r) {
          var member = String(r.member || ''), kind = String(r.kind || ''), detail = String(r.detail || '').toLowerCase();
          if (!member) { return; }
          if (kind === '받기' && detail.indexOf('accepted') >= 0) { accepted[member] = true; }
          else if (/거절|신청 취소|취소|나가기|탈퇴|leave|reject|cancel/i.test(kind)) { delete accepted[member]; }
        });
        item.count = item.host ? 1 + Object.keys(accepted).length : null;
        item.status = item.deleted ? '삭제됨' : (item.done ? '완료' : '삭제 기록 없음');
      });
      return groups.sort(function (a, b) { return mgLogTimeValue(b.last) - mgLogTimeValue(a.last); });
    }
    /* v841 — 품앗이 로그는 파티별 한 줄로 묶고, 상세에서 기존 이벤트 전체를 시간순으로 봅니다. */
    function mgLogHtml() {
      if (!api.mgLog) { return ''; }
      var g = st.mg;
      var h = '<section class="adm__card adm__mglog"><h3 class="adm__wr-h"><button type="button" id="adm-mglog-toggle" class="adm__wr-tgl" aria-expanded="' + (g.open ? 'true' : 'false') + '">만귀비경 품앗이 로그<span class="adm__wr-ico">' + (g.open ? '▾' : '▸') + '</span></button></h3>';
      if (!g.open) { return h + '</section>'; }
      if (g.msg) { h += '<p class="adm__note">' + esc(g.msg) + '</p>'; }
      if (!g.rows.length) { return h + '<p class="adm__note">최근 30일 품앗이 기록이 없어요.</p></section>'; }
      var groups = mgLogGroups(g.rows);
      h += '<p class="adm__note">최근 30일 · 파티별로 묶었어요. 각 파티를 누르면 이벤트를 시간순으로 볼 수 있어요.</p>';
      h += '<p class="adm__note">기록에 파티 ID·상태값은 없어서 파티장·품앗이 날짜·파티 만들기 기록으로 묶었어요. 현재 인원은 파티장을 포함해 승인 기록에서 계산해요.</p>';
      h += '<div class="adm__mglog-groups">';
      groups.forEach(function (party) {
        var title = party.host || '파티장 확인 필요';
        var date = party.day ? md(String(party.day).slice(0, 10)) : '날짜 확인 필요';
        var count = party.count === null ? '현재 인원 확인 필요' : ('현재 ' + String(party.count) + '/4명');
        var lastTime = String((party.last && party.last.ts) || '-');
        var deletedInfo = party.deleted && party.deletedAt ? ' · ' + party.deletedAt : '';
        h += '<details class="adm__mglog-party"><summary><span class="adm__mglog-party-main"><b>' + esc(title) + '</b><small>' + esc(date) + ' · ' + esc(count) + '</small></span><span class="adm__mglog-state' + (party.deleted ? ' is-deleted' : '') + '">' + esc(party.status + deletedInfo) + '</span><span class="adm__mglog-last">마지막 ' + esc(lastTime) + '</span></summary>';
        if (party.unlinked) { h += '<p class="adm__note">파티장이나 품앗이 날짜가 없어 다른 기록과 묶지 못했어요.</p>'; }
        h += '<ol class="adm__mglog-events">' + party.events.map(mgLogEventLine).join('') + '</ol></details>';
      });
      return h + '</div></section>';
    }

    /* v839 (준형님 12/22): 품앗이 파티 기록 — 지운 파티도 운영진만 볼 수 있게 맨 아래에 남깁니다. */
    function mgArchiveHtml() {
      if (!api.mgArchive) { return ''; }
      var g = st.mga;
      var h = '<section class="adm__card adm__mgarc"><h3 class="adm__wr-h"><button type="button" id="adm-mgarc-toggle" class="adm__wr-tgl" aria-expanded="' + (g.open ? 'true' : 'false') + '">품앗이 파티 기록</button></h3>';
      if (!g.open) { return h + '</section>'; }
      if (g.msg) { h += '<p class="adm__note">' + esc(g.msg) + '</p>'; }
      if (!g.rows.length) { return h + '<p class="adm__note">아직 남은 파티 기록이 없어요.</p></section>'; }
      h += '<div class="adm__mglog-tbl"><table class="adm__wt"><thead><tr><th>등록</th><th>파티장</th><th>참여자</th><th>티켓</th><th>출발일</th><th>끝난 시각</th><th>지운 사람</th></tr></thead><tbody>';
      g.rows.forEach(function (r) {
        var people = (r.people || []).map(function (x) { return (x.ticket_used ? '✓ ' : '') + (x.nickname || ''); });
        people.unshift((r.host_used ? '✓ ' : '') + (r.host_name || '') + '(파티장)');
        var kind = r.deleted_kind === 'admin' ? '운영진' : (r.deleted_kind === 'host' ? '파티장 확인' : '');
        h += '<tr><td>' + esc(md(String(r.created_at || '').slice(0, 10))) + '</td><td>' + esc(r.host_name || '-') + '</td><td>' +
          esc(people.join(', ')) + '</td><td>' + esc((r.ticket_used_count || 0) + '/' + (r.people_count || 1) + ' 사용') + '</td><td>' +
          esc(r.depart_date ? md(String(r.depart_date)) : '미정') + '</td><td>' + esc(r.deleted_at ? String(r.deleted_at).slice(0, 16).replace('T', ' ') : '-') + '</td><td>' +
          esc((r.deleted_by_name || '-') + (kind ? ' · ' + kind : '')) + '</td></tr>';
      });
      return h + '</tbody></table></div></section>';
    }

    function draw() {
      var d = st.data, h = '';
      h += '<div class="adm"><header class="adm__head"><h2>🛡️ 운영진 전용 관리</h2><span class="adm__badge">' + (opts.aiAdmin ? 'AI관리자' : '운영진 전용') + '</span></header>';
      if (!d) { root.innerHTML = h + '<p class="adm__note">' + (st.msg || '불러오는 중이에요…') + '</p></div>'; return; }
      var nick = {}; d.members.forEach(function (m) { nick[m.id] = m.nickname; });
      var weeks = {}, ws;
      (d.records || []).forEach(function (r) {
        var w = weekStart(r.date); weeks[w] = weeks[w] || {};
        (weeks[w][r.member_id] = weeks[w][r.member_id] || {})[r.key] = true;
      });
      /* 영상 기록(content_runs) 연결: 주 귀속은 앱 기존 화면(app.js PC_WEEK_CONFIRMED)과 같이 사용자 확인된 것만 */
      var CONF = { 'singi|2026-11-28': '2026-12-02', 'singi|2026-11-21': '2026-11-25', 'mihok|2026-11-22': '2026-11-25', 'mihok|2026-11-29': '2026-12-02',
        'yosin|2026-11-18': '2026-11-18', 'gyegye|2026-11-18': '2026-11-18',
        'yosin|2026-11-25': '2026-11-25', 'gyegye|2026-11-25': '2026-11-25',
        'yosin|2026-12-02': '2026-12-02', 'gyegye|2026-12-02': '2026-12-02',
        'singi|2026-12-05': '2026-12-09' };  /* 12/9 영상 12.02~12.09도 시작일(수) 기준 귀속 */  /* 요신·결계지: 사용자 15:38 확인(시작일 기준 11.18(수) 주). 12/3 16:48 영상 11.25~12.02도 시작일 기준 11.25(수) 주로 확정 */
      var vids = {}, unconf = {};
      /* 신기 쟁탈전·미혹의 정원: 기록에 직접/분신 구분이 없고 모두 직접 참여(사용자 16:15). 점수 0이면 ○. 서버가 value를 안 주면 판정 보류(확인 필요) */
      (d.runs || []).forEach(function (r) {
        if ((r.key === 'singi' || r.key === 'mihok') && !r.join_type && r.value != null) { r.join_type = Number(r.value) === 0 ? 'split' : 'direct'; }
      });
      (d.runs || []).forEach(function (r) {
        /* v476: 기록 기간이 곧 수~화 주차 창이므로, 확정 표에 없으면 시작일 기준 주차로 붙인다 */
        var w = CONF[r.key + '|' + r.period_start] || weekStart(r.period_start);
        if (w) { (vids[w] = vids[w] || []).push(r); } else { var u = r.key + '|' + r.period_start + '|' + r.period_end; (unconf[u] = unconf[u] || []).push(r); }
      });
      var rec = {};  /* 영상 기록으로 자동 반영: 직접 참여 + 이름 확실 + 회원 일치 + 주 확정일 때만 */
      var pend = {};
      Object.keys(vids).forEach(function (w) {
        if (!weeks[w]) { weeks[w] = {}; }
        vids[w].forEach(function (r) {
          if ((r.join_type === 'direct' || r.join_type === 'split') && !r.uncertain && r.member_id) {
            (rec[w] = rec[w] || {}); (rec[w][r.member_id] = rec[w][r.member_id] || {});
            if (r.join_type === 'direct' || !rec[w][r.member_id][r.key]) { rec[w][r.member_id][r.key] = r.join_type; }
            if (!weeks[w][r.member_id]) { weeks[w][r.member_id] = {}; }
          } else if (r.join_type !== 'split') { (pend[w] = pend[w] || []).push(r); }
        });
      });
      ws = Object.keys(weeks).sort().reverse();
      var title = {}; KEYS.forEach(function (k) { title[k.key] = k.title; });
      h += weeklyHtml();
      if (st.attOpen === null) { try { st.attOpen = localStorage.getItem('adm-att-open') === '1'; } catch (e) { st.attOpen = false; } }
      h += '<section class="adm__card"><h3 class="adm__wr-h"><button type="button" id="adm-att-toggle" class="adm__wr-tgl" aria-expanded="' + (st.attOpen ? 'true' : 'false') + '"><b>1</b> 주차별 참석 현황<span class="adm__wr-ico">' + (st.attOpen ? '▾' : '▸') + '</span></button></h3>';
      if (!st.attOpen) { h += '</section>'; } else {
      if (!ws.length) { h += '<p class="adm__note">아직 기록이 없어요</p>'; }
      ws.forEach(function (w) {
        var present = {}; (vids[w] || []).forEach(function (r) { present[r.key] = true; });
        Object.keys(weeks[w]).forEach(function (id) { Object.keys(weeks[w][id]).forEach(function (kk) { present[kk] = true; }); });
        var cur = st.tab[w];
        if (!cur) { cur = (KEYS.filter(function (k) { return present[k.key]; })[0] || KEYS[0]).key; }
        var cnt = {}; KEYS.forEach(function (k) { cnt[k.key] = 0; });
        d.members.forEach(function (m) { KEYS.forEach(function (k) { if (weeks[w][m.id] && weeks[w][m.id][k.key] || (rec[w] && rec[w][m.id] && rec[w][m.id][k.key])) { cnt[k.key]++; } }); });
        var wOpen = st.wkOpen[w] === undefined ? (w === ws[0]) : st.wkOpen[w];
        h += '<h4 class="adm__week"><button type="button" class="adm__wk-tgl" data-wk="' + esc(w) + '" aria-expanded="' + (wOpen ? 'true' : 'false') + '">' + esc(weekLabel(w)) + '<span class="adm__wr-ico">' + (wOpen ? '▾' : '▸') + '</span></button></h4>';
        if (!wOpen) { return; }
        h += '<div class="adm__tabs">' + KEYS.map(function (k) {
          return '<button type="button" class="adm__tab' + (k.key === cur ? ' is-on' : '') + '" data-w="' + esc(w) + '" data-k="' + k.key + '">' + esc(k.title) + '<small>' + (present[k.key] ? cnt[k.key] + '명' : '기록 없음') + '</small></button>';
        }).join('') + '</div>';
        if (!present[cur]) { h += '<p class="adm__note">이 주에는 ' + esc(title[cur]) + ' 기록이 아직 없어요.</p>'; return; }
        var mem = d.members.slice().sort(function (a, b) { return String(a.nickname).localeCompare(String(b.nickname), 'ko'); });
        var exOn = !!api.excuseList; if (exOn) { loadRosterExcuse(w); }
        var exSet = exW(w).set, exN = 0;
        var syms = mem.map(function (m) { return (weeks[w][m.id] && weeks[w][m.id][cur]) ? '✓' : ((rec[w] && rec[w][m.id] && rec[w][m.id][cur]) ? (rec[w][m.id][cur] === 'direct' ? '●' : '○') : '-'); });
        if (exOn) { mem.forEach(function (m, i) { if (syms[i] === '-' && exSet[cur + '|' + m.id]) { exN++; } }); }
        if (exOn) { h += '<p class="adm__exsum">' + esc(title[cur]) + ' · 사전 불참 ' + exN + '명</p>'; }
        h += '<div class="adm__roster" style="grid-template-rows:repeat(' + Math.ceil(mem.length / 2) + ',auto)">' + mem.map(function (m, i) {
          var sym = syms[i];
          if (exOn && sym === '-') {
            var on = !!exSet[cur + '|' + m.id];
            return '<div class="adm__rrow' + (on ? ' is-ex' : ' is-off') + '"><span>' + esc(m.nickname) + '</span><button type="button" class="adm__rex' + (on ? ' is-on' : '') + '" data-ex-w="' + esc(w) + '" data-ex-key="' + esc(cur) + '" data-ex-id="' + esc(m.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + (on ? '사전 불참' : '-') + '</button></div>';
          }
          return '<div class="adm__rrow' + (sym === '-' ? ' is-off' : '') + '"><span>' + esc(m.nickname) + '</span><b>' + sym + '</b></div>';
        }).join('') + '</div><p class="adm__note">● 직접 참여 · ○ 분신 참여(신기 쟁탈전·미혹의 정원은 0점) · - 기록 없음 (컨텐츠 기록에서 자동 반영, 포인트와는 무관)' + (exOn ? '<br>미리 말씀해 주신 분은 - 칸을 눌러 「사전 불참」으로 표시해요. 다시 누르면 풀려요. 운영진에게만 보이고, 컨텐츠마다 그 주에만 적용돼요. 참여 숫자는 그대로예요.' : '') + '</p>';
        var vv = (pend[w] || []).filter(function (r) { return r.key === cur; });
        if (vv.length) {
          h += '<details class="adm__pend"><summary>확인 필요 ' + vv.length + '명 <span>(자동 반영 안 함 · 눌러서 펼치기)</span></summary><div class="adm__plist">' + vv.map(function (r) {
            return '<div><span>' + esc(r.nickname) + '</span><i>' + (r.uncertain ? '이름 불확실' : (r.member_id ? '회원 일치 · 판정 보류' : '회원 목록에 없음')) + '</i></div>'; }).join('') + '</div></details>';
        }
      });
      var uk = Object.keys(unconf);
      if (uk.length) {
        h += '<h4 class="adm__week">주 귀속 미확정 영상 기록</h4>';
        uk.forEach(function (u) {
          var a = unconf[u], p = u.split('|');
          h += '<p class="adm__note">' + esc(title[p[0]]) + ' (영상 ' + md(p[1]) + '~' + md(p[2]) + '): 직접 ' +
            a.filter(function (r) { return r.join_type === 'direct'; }).length + '명 · ' + (NOSPLIT[p[0]] ? '0점' : '분신') + ' ' + a.filter(function (r) { return r.join_type === 'split'; }).length + '명</p>';
        });
      }
      h += '</section>'; }
      var aiHtml = '';
      if (api.aiList) {
        var hh = h; h = '';
        h += '<section class="adm__card"><h3>AI관리자</h3><p class="adm__note">운영진과 같은 운영 기능을 쓸 수 있는 확인용 계정이에요. 문파원 수·랭킹·포인트에는 들어가지 않고, 하는 일은 감사 로그에 계정 이름으로 남아요.</p>';
        if (!(st.ai || []).length) { h += '<p class="adm__note">없어요</p>'; }
        (st.ai || []).forEach(function (x) {
          h += '<p class="adm__note"><b>' + esc(x.nickname) + '</b>' + (x.label ? ' (' + esc(x.label) + ')' : '') + ' <span class="adm__badge">AI관리자</span> · 마지막 접속 ' + (x.last_seen_at ? esc(new Date(x.last_seen_at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })) : '기록 없음') + '</p>';
        });
        h += '</section>';
        aiHtml = h; h = hh;
      }
      var ovHtml = '';
      if (api.overlaps) {
        ovHtml = '<section class="adm__card"><h3>접속 겹침 참고</h3><p class="adm__note">같은 와이파이·같은 기기를 쓰는 가족·친구도 겹쳐 보일 수 있어요. 참고만 하고, 이것만으로 중복 가입이라고 단정하지 마세요. 접속 정보는 되돌릴 수 없는 값으로만 저장하고 화면에는 겹침 여부만 보여요.</p>';
        if (st.ov === null || st.ov === undefined) { ovHtml += '<p class="adm__note">불러오는 중이에요…</p>'; }
        else if (!st.ov.length) { ovHtml += '<p class="adm__note">겹치는 계정이 아직 없어요. (기록은 이 기능이 켜진 뒤 가입·로그인부터 쌓여요.)</p>'; }
        else { st.ov.forEach(function (x, i) {
          ovHtml += '<p class="adm__note"><b>접속 겹침 참고(그룹 #' + (i + 1) + ')</b> · ' + x.members.map(function (m) { return esc(m.nickname); }).join(', ') + '</p>';
        }); }
        ovHtml += '</section>';
      }
      var g = st.grant;
      if (!opts.aiAdmin) {
      h += '<section class="adm__card"><h3><b>2</b> 개별 포인트 수동 지급</h3>' +
        '<p class="adm__note">자동 지급 규칙과 별개의 예외 지급이에요. 원장에는 "운영진 수동 지급"으로 따로 남아요. 1회 최대 ' + MAXP.toLocaleString() + 'P.</p>' +
        '<label class="adm__lbl">회원 선택</label><select id="adm-gm"><option value="">회원을 선택하세요</option>' +
        d.members.map(function (m) { return '<option value="' + esc(m.id) + '"' + (g.member === m.id ? ' selected' : '') + '>' + esc(m.nickname) + '</option>'; }).join('') + '</select>' +
        '<label class="adm__lbl">포인트</label><input type="number" id="adm-ga" min="1" max="' + MAXP + '" inputmode="numeric" placeholder="예) 500" value="' + esc(g.amount) + '">' +
        '<label class="adm__lbl">사유 (50자까지)</label><input type="text" id="adm-gn" maxlength="50" placeholder="사유 입력" value="' + esc(g.note) + '">' +
        '';
      if (g.confirm) {
        h += '<div class="adm__confirm"><b>' + esc(nick[g.member] || '') + '</b>님에게 <b>' + Number(g.amount).toLocaleString() + 'P</b> 지급할까요?<br>사유: ' + esc(g.note) +
          '<div class="adm__row"><button type="button" class="adm__btn adm__btn--ghost" id="adm-gc">돌아가기</button><button type="button" class="adm__btn" id="adm-gok"' + (g.busy ? ' disabled' : '') + '>맞아요, 지급</button></div></div>';
      } else {
        h += '<button type="button" class="adm__btn" id="adm-gnext">지급 확인</button>';
      }
      if (g.msg) { h += '<p class="adm__note">' + esc(g.msg) + '</p>'; }
      h += '<h4 class="adm__week">최근 지급 내역</h4>';
      if (!(st.grants || []).length) { h += '<p class="adm__note">아직 없어요</p>'; }
      (st.grants || []).slice(0, 10).forEach(function (x) {
        h += '<p class="adm__note">' + esc(String(x.created_at).slice(5, 10).replace('-', '.')) + ' · ' + esc(x.member) + ' +' + Number(x.amount).toLocaleString() + 'P · ' + esc(x.note) + ' (' + esc(x.by) + ')</p>';
      });
      /* 3) 이벤트 복권 지급 (draft): '2 개별 포인트 수동 지급'과 같은 형식. 회원 선택(전체 또는 1명) -> 지급 확인 */
      if (api.eventGrant) {
        var ev = st.ev, nMem = d.members.length, one = ev.member && ev.member !== 'ALL';
        h += '<section class="adm__card"><h3><b>3</b> 이벤트 복권 지급</h3>' +
          '<p class="adm__note">이벤트 복권을 지급해요. 받은 날부터 7일 안에 열어야 하고, 열면 큰 복권은 5,000~30,000P(1,000P 단위), 작은 복권은 500~3,000P(500P 단위) 중 하나가 같은 확률로 들어가요. 개인 1명 또는 가입 회원 전체를 고를 수 있어요.</p>' +
          '<label class="adm__lbl">지급 대상</label><select id="adm-evm"><option value="ALL"' + (one ? '' : ' selected') + '>가입 회원 전체 (' + nMem + '명)</option>' +
          d.members.map(function (m) { return '<option value="' + esc(m.id) + '"' + (ev.member === m.id ? ' selected' : '') + '>' + esc(m.nickname) + '</option>'; }).join('') + '</select>' +
          '<label class="adm__lbl">복권 종류</label><select id="adm-evk"><option value="big"' + (ev.kind === 'small' ? '' : ' selected') + '>큰 복권 (5,000~30,000P, 1,000P 단위)</option><option value="small"' + (ev.kind === 'small' ? ' selected' : '') + '>작은 복권 (500~3,000P, 500P 단위)</option></select>' +
          '<label class="adm__lbl">이벤트 이름 (30자까지)</label><input type="text" id="adm-evt" maxlength="30" placeholder="예) 12월 감사 이벤트" value="' + esc(ev.title) + '">';
        if (ev.confirm) {
          var cnt = one ? 1 : nMem, sm = ev.kind === 'small', lo = sm ? 500 : 5000, hi = sm ? 3000 : 30000, av = sm ? 1750 : 17500;
          h += '<div class="adm__confirm"><b>' + esc(one ? (nick[ev.member] || '') + '님' : '가입 회원 전체 ' + nMem + '명') + '</b>에게 <b>' + esc(ev.title) + '</b> ' + (sm ? '작은' : '큰') + ' 복권을 1장씩 지급할까요?<br>' +
            '<small>' + (one ? '' : '실제 인원은 서버가 지급 시점의 활성 회원 수로 정해요. ') + '유효기간은 지급 시각부터 7일(' + evUntilText() + '까지)이고, 기간이 지나면 열 수 없어요. ' + '당첨은 ' + lo.toLocaleString() + '~' + hi.toLocaleString() + 'P 균등, 총량 상한 없음. (' + cnt + '장 기준 기대 ' + (cnt * av).toLocaleString() + 'P, 최대 ' + (cnt * hi).toLocaleString() + 'P)</small>' +
            '<div class="adm__row"><button type="button" class="adm__btn adm__btn--ghost" id="adm-evc">돌아가기</button><button type="button" class="adm__btn" id="adm-evok"' + (ev.busy ? ' disabled' : '') + '>맞아요, 지급</button></div></div>';
        } else {
          h += '<button type="button" class="adm__btn" id="adm-evnext">지급 확인</button>';
        }
        if (ev.msg) { h += '<p class="adm__note">' + esc(ev.msg) + '</p>'; }
        h += '<h4 class="adm__week">최근 이벤트 복권 지급 내역</h4>' + evHistoryHtml(ev.list);
        h += '</section>';
      }
      /* 4) 알림 보내기 (연못 알리미) — 게임 밖 알림. 서버가 문주·운영진만 통과시켜요 */
      if (api.sendPush) {
        var p = st.push;
        h += '<section class="adm__card"><h3><b>4</b> 알림 보내기</h3>' +
          '<p class="adm__note">게임 밖에서도 문파원 폰에 알림이 떠요. 안드로이드는 화면 가운데로 슬라이드, 아이폰은 배너로 떠요. 알림은 1분에 1건, 하루 30건까지 보낼 수 있어요.</p>' +
          '<label class="adm__lbl">제목 (40자까지)</label><input type="text" id="adm-pt" maxlength="40" placeholder="예) 핀볼 이벤트 5분 뒤 시작" value="' + esc(p.title) + '">' +
          '<label class="adm__lbl">내용 (200자까지)</label><input type="text" id="adm-pb" maxlength="200" placeholder="예) 지금 앱에 들어오면 바로 볼 수 있어요" value="' + esc(p.body) + '">' +
          '<label class="adm__lbl">누르면 갈 곳 (선택)</label><input type="text" id="adm-pl" maxlength="300" placeholder="예) https://duck-mui1.github.io/yeonmot-munpa/" value="' + esc(p.link) + '">';
        if (p.confirm) {
          h += '<div class="adm__confirm"><b>' + esc(p.title) + '</b><br>' + esc(p.body) + '<br>이 알림을 문파원 폰으로 보낼까요?' +
            '<div class="adm__row"><button type="button" class="adm__btn adm__btn--ghost" id="adm-pc">돌아가기</button><button type="button" class="adm__btn" id="adm-pok"' + (p.busy ? ' disabled' : '') + '>맞아요, 보내기</button></div></div>';
        } else {
          h += '<button type="button" class="adm__btn" id="adm-pnext">보내기 확인</button>';
        }
        if (p.msg) { h += '<p class="adm__note">' + esc(p.msg) + '</p>'; }
        h += '</section>';
      }
      } else {
        h += '<section class="adm__card"><h3>포인트·복권 지급</h3><p class="adm__note">포인트 지급과 이벤트 복권 지급 화면은 AI관리자에게 열리지 않아요. 나머지 운영 기능은 운영진과 똑같이 쓸 수 있고, 하는 일은 감사 로그에 계정 이름으로 남아요.</p></section>' + (api.eventList ? '<section class="adm__card"><h3>이벤트 복권 지급 내역</h3>' + evHistoryHtml(st.ev.list) + '</section>' : '') + '<section>';
      }
      if (api.renameLog) { h += '<h4 class="adm__week">이름 변경</h4><p class="adm__note">문파원 이름 변경은 "문파원" 탭에서 하고, 변경 기록은 여기서도 볼 수 있어요.</p><button type="button" class="adm__btn adm__btn--ghost" id="adm-rename-log">이름 변경 기록 보기</button>'; }
      h += '</section>' + ovHtml + aiHtml + '</div>';
      h += mgLogHtml();
      h += mgArchiveHtml();
      root.innerHTML = h;
      var q = function (s) { return root.querySelector(s); };
      if (q('#adm-mglog-toggle')) {
        q('#adm-mglog-toggle').onclick = function () {
          var g = st.mg;
          g.open = !g.open;
          if (g.open && !g.loaded && !g.busy) {
            g.busy = true;
            api.mgLog(30).then(function (rows) { g.rows = rows || []; g.loaded = true; g.busy = false; draw(); },
              function (e) { g.msg = (e && e.message) || '로그를 불러오지 못했어요.'; g.busy = false; draw(); });
          }
          draw();
        };
      }
      if (q('#adm-mgarc-toggle')) {
        q('#adm-mgarc-toggle').onclick = function () {
          var g = st.mga;
          g.open = !g.open;
          if (g.open && !g.loaded && !g.busy && api.mgArchive) {
            g.busy = true;
            api.mgArchive().then(function (rows) { g.rows = rows || []; g.loaded = true; g.busy = false; draw(); },
              function (e) { g.msg = (e && e.message) || '파티 기록을 불러오지 못했어요.'; g.busy = false; draw(); });
          }
          draw();
        };
        if (st.mga.open && !st.mga.loaded && !st.mga.busy && api.mgArchive) {
          var g2 = st.mga;
          g2.busy = true;
          api.mgArchive().then(function (rows) { g2.rows = rows || []; g2.loaded = true; g2.busy = false; draw(); },
            function (e) { g2.msg = (e && e.message) || '파티 기록을 불러오지 못했어요.'; g2.busy = false; draw(); });
        }
      }
      if (q('#adm-rename-log')) { q('#adm-rename-log').onclick = function () { api.renameLog(); }; }
      var ps = st.push, pv = function () { var a = q('#adm-pt'), b = q('#adm-pb'), c = q('#adm-pl'); if (a) { ps.title = a.value; } if (b) { ps.body = b.value; } if (c) { ps.link = c.value; } };
      if (q('#adm-pt')) { q('#adm-pt').oninput = function () { pv(); }; }
      if (q('#adm-pb')) { q('#adm-pb').oninput = function () { pv(); }; }
      if (q('#adm-pl')) { q('#adm-pl').oninput = function () { pv(); }; }
      if (q('#adm-pnext')) { q('#adm-pnext').onclick = function () {
        pv();
        if (!ps.title.trim()) { ps.msg = '제목을 적어 주세요.'; draw(); return; }
        if (!ps.body.trim()) { ps.msg = '내용을 적어 주세요.'; draw(); return; }
        ps.msg = ''; ps.confirm = true; draw(); }; }
      if (q('#adm-pc')) { q('#adm-pc').onclick = function () { ps.confirm = false; draw(); }; }
      if (q('#adm-pok')) { q('#adm-pok').onclick = function () {
        if (ps.busy) { return; }
        pv(); ps.busy = true; ps.msg = ''; draw();
        api.sendPush(ps.title.trim(), ps.body.trim(), ps.link.trim()).then(function (r) {
          var s = r && r.send;
          ps.msg = s
            ? ('보냈어요. 기기 ' + (s.sent || 0) + '대 · 성공 ' + (s.ok_count || 0) + ' · 실패 ' + (s.fail_count || 0) + (s.note ? ' (' + s.note + ')' : ''))
            : ('알림 기록은 남았는데 발송이 안 됐어요. ' + ((r && r.sendError) || ''));
          ps.title = ''; ps.body = ''; ps.link = ''; ps.confirm = false; ps.busy = false; draw();
        }).catch(function (e) {
          ps.msg = (e && e.message) || '보내지 못했어요.'; ps.confirm = false; ps.busy = false; draw();
        }); }; }
      root.querySelectorAll('[data-ex-key]').forEach(function (b) { b.onclick = function () { toggleRosterExcuse(b.getAttribute('data-ex-w'), b.getAttribute('data-ex-key'), b.getAttribute('data-ex-id')); }; });
      if (q('#adm-wr-sel')) { q('#adm-wr-sel').onchange = function () { st.wr.sel = this.value; st.wr.rep = null; loadWeekly(this.value); }; }
      if (q('#adm-wr-toggle')) { q('#adm-wr-toggle').onclick = function () { st.wr.open = !st.wr.open; try { localStorage.setItem('adm-wr-open', st.wr.open ? '1' : '0'); } catch (e) { /* noop */ } draw(); }; }
      if (q('#adm-att-toggle')) { q('#adm-att-toggle').onclick = function () { st.attOpen = !st.attOpen; try { localStorage.setItem('adm-att-open', st.attOpen ? '1' : '0'); } catch (e) { /* noop */ } draw(); }; }
      Array.prototype.forEach.call(root.querySelectorAll('.adm__wk-tgl'), function (b) { b.onclick = function () { var qq = function (x) { return root.querySelector(x); }; if (qq('#adm-gm')) { st.grant.member = qq('#adm-gm').value; st.grant.amount = qq('#adm-ga').value; st.grant.note = qq('#adm-gn').value; } var w = b.getAttribute('data-wk'); st.wkOpen[w] = b.getAttribute('aria-expanded') !== 'true'; draw(); }; });
      Array.prototype.forEach.call(root.querySelectorAll('.adm__tab'), function (b) { b.onclick = function () { var qq = function (x) { return root.querySelector(x); }; st.grant.member = qq('#adm-gm').value; st.grant.amount = qq('#adm-ga').value; st.grant.note = qq('#adm-gn').value; st.tab[b.getAttribute('data-w')] = b.getAttribute('data-k'); draw(); }; });
      var gs = st.grant, gv = function () { gs.member = q('#adm-gm').value; gs.amount = q('#adm-ga').value; gs.note = q('#adm-gn').value; };
      if (q('#adm-gm')) { q('#adm-gm').onchange = function () { gv(); }; }
      if (q('#adm-ga')) { q('#adm-ga').oninput = function () { if (Number(this.value) > MAXP) { this.value = MAXP; gv(); gs.msg = '1회 최대 ' + MAXP.toLocaleString() + 'P까지예요.'; draw(); return; } gv(); }; }
      if (q('#adm-gn')) { q('#adm-gn').oninput = function () { gv(); }; }
      if (q('#adm-gnext')) { q('#adm-gnext').onclick = function () {
        gv(); var amt = Number(gs.amount);
        if (!gs.member) { gs.msg = '회원을 선택해 주세요.'; return draw(); }
        if (!(amt >= 1 && amt <= MAXP && Math.floor(amt) === amt)) { gs.msg = '포인트는 1~' + MAXP + ' 사이 정수로 적어 주세요.'; return draw(); }
        if (!gs.note.trim()) { gs.msg = '사유를 적어 주세요.'; return draw(); }
        gs.req = api.newId(); gs.confirm = true; gs.msg = ''; draw(); }; }
      if (api.eventGrant) {
        var es = st.ev;
        if (q('#adm-evt')) { q('#adm-evt').oninput = function () { es.title = this.value; }; }
        if (q('#adm-evm')) { q('#adm-evm').onchange = function () { es.member = this.value; }; }
        if (q('#adm-evk')) { q('#adm-evk').onchange = function () { es.kind = this.value; }; }
        if (q('#adm-evnext')) { q('#adm-evnext').onclick = function () {
          es.title = q('#adm-evt').value; es.member = q('#adm-evm').value; es.kind = q('#adm-evk').value;
          if (!es.title.trim()) { es.msg = '이벤트 이름을 적어 주세요.'; return draw(); }
          es.req = api.newId(); es.confirm = true; es.msg = ''; draw(); }; }
        if (q('#adm-evc')) { q('#adm-evc').onclick = function () { es.confirm = false; draw(); }; }
        if (q('#adm-evok')) { q('#adm-evok').onclick = function () {
          if (es.busy) { return; } es.busy = true; draw();
          api.eventGrant(es.member === 'ALL' ? null : es.member, es.title.trim(), es.kind, es.req).then(function (r) {
            es.msg = (r && r.status === 'already') ? '이미 처리된 지급이에요. 중복 지급은 없어요.' : ('지급했어요. ' + (r && r.tickets) + '명에게 1장씩.');
            es.title = ''; es.member = 'ALL'; es.kind = 'big'; es.confirm = false; es.busy = false; es.req = null;
            return api.eventList(5).then(function (x) { es.list = x || []; draw(); }); })
            .catch(function (e) { es.msg = (e && e.message) || '지급하지 못했어요. 지급됐는지 아래 내역을 확인한 뒤 다시 시도해 주세요.'; es.confirm = false; es.busy = false; draw(); }); }; }
      }
      if (q('#adm-gc')) { q('#adm-gc').onclick = function () { gs.confirm = false; draw(); }; }
      if (q('#adm-gok')) { q('#adm-gok').onclick = function () {
        if (gs.busy) { return; } gs.busy = true; draw();
        api.grant(gs.member, Number(gs.amount), gs.note.trim(), gs.req).then(function (r) {
          gs.msg = (r && r.status === 'already') ? '이미 처리된 지급이에요. 중복 지급은 없어요.' : '지급했어요.';
          gs.member = ''; gs.amount = ''; gs.note = ''; gs.confirm = false; gs.busy = false; gs.req = null;
          return api.grants(10).then(function (x) { st.grants = x; draw(); }); })
          .catch(function () { gs.msg = '지급하지 못했어요. 지급됐는지 최근 내역을 확인한 뒤 다시 시도해 주세요.'; gs.confirm = false; gs.busy = false; draw(); }); }; }
    }
    function refresh() {
      var from = new Date(Date.now() - 30 * 86400000);
      api.grants(10).then(function (x) { st.grants = x; });
      if (api.aiList) { api.aiList().then(function (x) { st.ai = x || []; draw(); }, function () {}); }
      if (api.overlaps) { api.overlaps().then(function (x) { st.ov = x || []; draw(); }, function () { st.ov = []; draw(); }); }
      if (api.eventList) { api.eventList(5).then(function (x) { st.ev.list = x || []; }, function () {}); }
      return api.overview(ymd(from), opts.today || ymd(new Date())).then(function (data) { st.data = data; st.busy = false; loadChecked(); draw(); })
        .catch(function () { st.msg = '불러오지 못했어요.'; st.busy = false; draw(); });
    }
    draw(); initWeekly(); refresh();
  }
  window.AdminPage = { render: render };
})();

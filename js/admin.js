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

  function render(root, api, opts) {
    opts = opts || {};
    var MAXP = 5000;
    var st = { grant: { member: '', amount: '', note: '', confirm: false, busy: false, msg: '', req: null }, grants: [], date: opts.today || ymd(new Date()), key: 'yosin', data: null, checked: {}, busy: false, msg: '' };
    function recs(date, key) { return (st.data.records || []).filter(function (r) { return r.date === date && r.key === key; }); }
    function loadChecked() {
      st.checked = {};

    }
    function draw() {
      var d = st.data, h = '';
      h += '<div class="adm"><header class="adm__head"><h2>🛡️ 운영진 전용 관리</h2><span class="adm__badge">운영진 전용</span></header>';
      if (!d) { root.innerHTML = h + '<p class="adm__note">' + (st.msg || '불러오는 중이에요…') + '</p></div>'; return; }
      var nick = {}; d.members.forEach(function (m) { nick[m.id] = m.nickname; });
      var weeks = {}, ws;
      (d.records || []).forEach(function (r) {
        var w = weekStart(r.date); weeks[w] = weeks[w] || {};
        (weeks[w][r.member_id] = weeks[w][r.member_id] || {})[r.key] = true;
      });
      /* 영상 기록(content_runs) 연결: 주 귀속은 앱 기존 화면(app.js PC_WEEK_CONFIRMED)과 같이 사용자 확인된 것만 */
      var CONF = { 'singi|2026-11-21': '2026-11-25', 'mihok|2026-11-22': '2026-11-25',
        'yosin|2026-11-18': '2026-11-18', 'gyegye|2026-11-18': '2026-11-18' };  /* 요신·결계지: 사용자 15:38 확인(시작일 기준 11.18(수) 주) */
      var vids = {}, unconf = {};
      (d.runs || []).forEach(function (r) {
        var w = CONF[r.key + '|' + r.period_start];
        if (w) { (vids[w] = vids[w] || []).push(r); } else { var u = r.key + '|' + r.period_start + '|' + r.period_end; (unconf[u] = unconf[u] || []).push(r); }
      });
      var rec = {};  /* 영상 기록으로 자동 반영: 직접 참여 + 이름 확실 + 회원 일치 + 주 확정일 때만 */
      var pend = {};
      Object.keys(vids).forEach(function (w) {
        if (!weeks[w]) { weeks[w] = {}; }
        vids[w].forEach(function (r) {
          if (r.join_type === 'direct' && !r.uncertain && r.member_id) {
            (rec[w] = rec[w] || {}); (rec[w][r.member_id] = rec[w][r.member_id] || {})[r.key] = true;
            if (!weeks[w][r.member_id]) { weeks[w][r.member_id] = {}; }
          } else if (r.join_type !== 'split') { (pend[w] = pend[w] || []).push(r); }
        });
      });
      ws = Object.keys(weeks).sort().reverse();
      var title = {}; KEYS.forEach(function (k) { title[k.key] = k.title; });
      h += '<section class="adm__card"><h3><b>1</b> 주차별 참석 현황</h3>';
      if (!ws.length) { h += '<p class="adm__note">아직 기록이 없어요</p>'; }
      ws.forEach(function (w) {
        var ids = Object.keys(weeks[w]).sort(function (a, b) { return String(nick[a]).localeCompare(String(nick[b]), 'ko'); });
        h += '<h4 class="adm__week">' + esc(weekLabel(w)) + '</h4><div class="adm__tbl"><table><thead><tr><th>이름</th>' +
          KEYS.map(function (k) { return '<th>' + esc(k.title) + '</th>'; }).join('') + '</tr></thead><tbody>';
        ids.forEach(function (id) {
          h += '<tr><td>' + esc(nick[id] || '(탈퇴)') + '</td>' +
            KEYS.map(function (k) { return '<td>' + (weeks[w][id][k.key] ? '✓' : ((rec[w] && rec[w][id] && rec[w][id][k.key]) ? '◎' : '-')) + '</td>'; }).join('') + '</tr>';
        });
        h += '</tbody></table></div>';
        var vv = pend[w] || [];
        h += '<p class="adm__note">◎ 컨텐츠 기록에서 자동 반영</p>';
        if (vv.length) {
          h += '<p class="adm__note">확인 필요(자동 반영 안 함, 이름 불확실 또는 회원과 일치 안 함): ' + vv.map(function (r) { return esc(title[r.key]) + ' ' + esc(r.nickname) + (r.uncertain ? '(이름 불확실)' : '(회원 불일치)'); }).join(', ') + '</p>';
        }
      });
      var uk = Object.keys(unconf);
      if (uk.length) {
        h += '<h4 class="adm__week">주 귀속 미확정 영상 기록</h4>';
        uk.forEach(function (u) {
          var a = unconf[u], p = u.split('|');
          h += '<p class="adm__note">' + esc(title[p[0]]) + ' (영상 ' + md(p[1]) + '~' + md(p[2]) + '): 직접 ' +
            a.filter(function (r) { return r.join_type === 'direct'; }).length + '명 · 분신 ' + a.filter(function (r) { return r.join_type === 'split'; }).length + '명</p>';
        });
      }
      h += '</section>';
      var g = st.grant;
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
      h += '</section></div>';
      root.innerHTML = h;
      var q = function (s) { return root.querySelector(s); };
      var gs = st.grant, gv = function () { gs.member = q('#adm-gm').value; gs.amount = q('#adm-ga').value; gs.note = q('#adm-gn').value; };
      q('#adm-gm').onchange = function () { gv(); };
      q('#adm-ga').oninput = function () { if (Number(this.value) > MAXP) { this.value = MAXP; gv(); gs.msg = '1회 최대 ' + MAXP.toLocaleString() + 'P까지예요.'; draw(); return; } gv(); };
      q('#adm-gn').oninput = function () { gv(); };
      if (q('#adm-gnext')) { q('#adm-gnext').onclick = function () {
        gv(); var amt = Number(gs.amount);
        if (!gs.member) { gs.msg = '회원을 선택해 주세요.'; return draw(); }
        if (!(amt >= 1 && amt <= MAXP && Math.floor(amt) === amt)) { gs.msg = '포인트는 1~' + MAXP + ' 사이 정수로 적어 주세요.'; return draw(); }
        if (!gs.note.trim()) { gs.msg = '사유를 적어 주세요.'; return draw(); }
        gs.req = api.newId(); gs.confirm = true; gs.msg = ''; draw(); }; }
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
      return api.overview(ymd(from), opts.today || ymd(new Date())).then(function (data) { st.data = data; st.busy = false; loadChecked(); draw(); })
        .catch(function () { st.msg = '불러오지 못했어요.'; st.busy = false; draw(); });
    }
    draw(); refresh();
  }
  window.AdminPage = { render: render };
})();

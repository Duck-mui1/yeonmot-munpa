/* 사냥터 수익 · 사냥터 드랍 (v765)
   · 이면 사냥터 112단계의 몹 능력치·화폐 드랍·아이템 드랍을 클라 표에서 그대로 읽어 보여 줍니다.
   · 자료: js/hunt-profit-data.js
   · 화면 두 곳: ① 계산기 탭 「사냥터 수익」 ② 도감 「사냥터 드랍」
   · 가정: 스팟 하나를 혼자 맡음(채널 인원 = 스팟 수) · 재출현 5초 → 1분 180마리(1시간 10,800) 상한
     · 4종 균등 · 드랍 확률은 클라 가중치로 낸 추정치
   · 모르는 값은 「미확인」으로 둡니다. */
(function () {
  var SHOW_ZONE_BLOCK = true;    /* 도감 이면 화면 지도 — 클라 배치 원본 좌표(구역 513·스폰 7,695) */
  var STAGE_WINDOW = 2;          /* 지금 단계 앞뒤로 보여 줄 단계 수 (2 → 5개 버튼) */
  var SPOT_CAP_PER_HOUR = 10800;
  var D = null;
  var state = { stage: 1, base: 60, killSec: 3, minutes: 60, expand: false, codexSaved: null, folds: {}, view: 'item',
    cols: [20, 40, 60, 80, 112], perMin: {}, tab: 'dan', unit: 'hour', itemPicks: [], hiddenMobs: {}, mapZoom: {}, mapPan: {}, mapFocus: {}, mapArea: {} };
  var CAP_PER_MIN = SPOT_CAP_PER_HOUR / 60;   /* 스팟 하나 분당 상한 = 180 */

  function num(n) {
    if (n === null || n === undefined || !isFinite(n)) { return '미확인'; }
    return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  /* 받침 유무로 조사 고르기 — josa('정기단','은','는') → '정기단은' */
  function josa(word, withFinal, withoutFinal) {
    var w = String(word || '');
    var c = w.charCodeAt(w.length - 1);
    var has = (c >= 0xAC00 && c <= 0xD7A3) ? ((c - 0xAC00) % 28) > 0 : false;
    return w + (has ? withFinal : withoutFinal);
  }

  function pct(v) {
    if (!isFinite(v)) { return '미확인'; }
    if (v >= 0.01) { return (v * 100).toFixed(1) + '%'; }
    if (v >= 0.00001) { return (v * 100).toFixed(3) + '%'; }
    return (v * 100).toFixed(4) + '%';
  }
  function expNum(v) {
    if (!isFinite(v)) { return '미확인'; }
    if (v >= 0.1) { return v.toFixed(2); }
    if (v >= 0.01) { return v.toFixed(3); }
    if (v >= 0.001) { return v.toFixed(4); }
    if (v >= 0.0001) { return v.toFixed(5); }
    return v.toFixed(6);
  }
  function stageOf(n) {
    if (!D) { return null; }
    for (var i = 0; i < D.stages.length; i++) { if (D.stages[i].s === n) { return D.stages[i]; } }
    return null;
  }

  /* 주로 가는 단계 기준 5단계 — 윗 2개 · 선택 · 아래 2개 (1·112 경계는 있는 만큼) */
  function colsFor(base) {
    var start = base - 2;
    if (start < 1) { start = 1; }
    if (start > 108) { start = 108; }
    var out = [];
    for (var n = start; n <= start + 4 && n <= 112; n++) { out.push(n); }
    return out;
  }

  /* 단계 버튼 줄 — 지금 단계 앞뒤 STAGE_WINDOW개, 양 끝은 있는 것만 */
  function stageBar() {
    var out = '<div class="hp-stages">';
    out += '<button type="button" class="hp-stage__nav" data-hp-stage="' + (state.stage - (STAGE_WINDOW + 1)) + '"' +
      (state.stage - STAGE_WINDOW <= 1 ? ' disabled' : '') + ' aria-label="더 앞 단계">‹</button>';
    for (var d = -STAGE_WINDOW; d <= STAGE_WINDOW; d++) {
      var s = state.stage + d;
      var st = stageOf(s);
      if (!st) { continue; }
      out += '<button type="button" class="hp-stage' + (d === 0 ? ' is-on' : '') + '" data-hp-stage="' + s + '">' +
        '<b>' + s + '</b></button>';
    }
    out += '<button type="button" class="hp-stage__nav" data-hp-stage="' + (state.stage + (STAGE_WINDOW + 1)) + '"' +
      (state.stage + STAGE_WINDOW >= 112 ? ' disabled' : '') + ' aria-label="더 뒤 단계">›</button>';
    out += '</div>';
    out += '<label class="hp-jump"><span>단계 직접 입력</span><input type="number" min="1" max="112" step="1" data-hp="stage" value="' + state.stage + '"></label>';
    return out;
  }

  function calc() {
    var st = stageOf(state.stage);
    if (!st) { return null; }
    var perHour = state.killSec > 0 ? 3600 / state.killSec : 0;
    var capped = perHour > SPOT_CAP_PER_HOUR;
    var rate = Math.min(perHour, SPOT_CAP_PER_HOUR);
    var kills = rate * (state.minutes / 60);
    var total = 0, i;
    for (i = 0; i < st.g.length; i++) { total += st.g[i][1] || 0; }
    var rows = [];
    for (i = 0; i < st.g.length; i++) {
      var gname = st.g[i][0], w = st.g[i][1] || 0;
      var p = w / DROP_DEN;
      var list = (D.groupItems && D.groupItems[gname]) || [];
      var each = list.length ? p / list.length : 0;
      for (var j = 0; j < list.length; j++) {
        var it = list[j];
        var lo = it[2] === null || it[2] === undefined ? 1 : it[2];
        var hi = it[3] === null || it[3] === undefined ? lo : it[3];
        rows.push({ id: it[0], name: it[1], lo: lo, hi: hi, p: each, count: kills * each * ((lo + hi) / 2) });
      }
    }
    rows.sort(function (a, b) { return b.count - a.count; });
    return { st: st, rate: rate, capped: capped, perHour: perHour, kills: kills, rows: rows };
  }

  /* v782 (준형님 12/21): 표를 10줄에서 끊지 않고 처음부터 전부 내려 보여 줍니다.
     「전체 보기 / 접기」 버튼은 없앴습니다(expandable 인자는 예전 호출부를 위해 남겨 둠). */
  function itemTable(rows, kills, expandable) {
    var out = '<table class="ds-hunt__tbl hp-tbl"><thead><tr><th>아이템</th><th>최소~최대</th><th>기대 개수</th><th>확률</th></tr></thead><tbody>';
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var cnt = kills === null ? '—' : (r.count >= 1 ? num(r.count) : r.count.toFixed(2));
      out += '<tr><td>' + r.name + '</td><td>' + r.lo + '~' + r.hi + '</td><td>' + cnt + '</td><td>' + pct(r.p) + '</td></tr>';
    }
    if (!rows.length) { out += '<tr><td colspan="4">표에 붙은 드랍이 없습니다</td></tr>'; }
    out += '</tbody></table>';
    return out;
  }

  /* 품목 분류 — 클라 드랍 묶음 이름으로 그 품목의 실제 분류를 냅니다 (v788: 거르지 않고 전부 표시) */
  var EQUIP_IDS = {10000001:1,10100001:1,10200001:1,10300001:1,10400001:1,11000001:1,11100001:1,11200001:1,11300001:1,11400001:1,11500001:1,10010011:1,10110011:1,10210011:1,10310011:1,10410011:1,11010011:1,11110011:1,11210011:1,11310011:1,11410011:1,11510011:1};
  function catOf(id, nm, g) {
    var gname = String(g || '');
    if (id >= 1040 && id <= 1043) { return '단'; }
    /* 묶음 이름 표기가 SKill·Equip 처럼 대소문자가 섞여 있어 대소문자 무시로 맞춥니다 */
    if (/^Field_GrowthMaterial_SKill_/i.test(gname)) { return '도술강화서'; }
    if (/^Field_GrowthMaterial_Equip_/i.test(gname)) { return '강화 주문서'; }
    if (/^Field_GrowthMaterial_/i.test(gname)) { return '재료'; }
    if (/^Equip_/i.test(gname) || EQUIP_IDS[id]) { return '장비'; }
    if (/Recipe/i.test(gname)) { return '제작 도안'; }
    /* v791 (준형님 12/21): 제작 재료·입장권·상자·가속권·수집품·기타는 「전리품」 한 구역으로 묶습니다. */
    /* v793 (준형님 12/21): 철광석·옷감 같은 제작 재료는 「제작 재료」 구역(희귀 장비 아래)으로, 신기 가루는 전리품으로. */
    if (/^Field_CraftMat/i.test(gname) || /^CraftMat_/i.test(gname)) { return '제작 재료'; }
    if (/^timedungeon_/i.test(gname)) { return '제작 재료'; }   /* 신기 가루 — 제작 재료 맨 아래 단독 줄 */
    if (/^SecretDen_Ticket/i.test(gname)) { return '전리품'; }
    if (/Box$/i.test(gname) || /Pouch$/i.test(gname)) { return '전리품'; }
    if (/^Field_Accel_/i.test(gname)) { return '전리품'; }
    if (/^Collection_/i.test(gname) || /^Field_Relic/i.test(gname)) { return '전리품'; }
    if (nm && nm.indexOf('도술') >= 0 && (nm.indexOf('요령서') >= 0 || nm.indexOf('강화') >= 0)) { return '도술강화서'; }
    if (nm && (nm.indexOf('비법서') >= 0 || nm.indexOf('주문서') >= 0)) { return '강화 주문서'; }
    return '전리품';
  }
  /* 분류 표시 순서 — 계산기 품목 표와 몹 드랍 표의 분류 줄에 같이 씁니다 */
  var CAT_ORDER = ['단', '재료', '강화 주문서', '도술강화서', '장비', '제작 도안', '제작 재료', '전리품'];

  /* v789 (준형님 12/21): 표가 길어져 정수·도안은 합계 줄 하나로 접어 둡니다(누르면 펼쳐짐).
     두 화면(계산기 품목 표 · 몹 상세 드랍 표)이 같은 규칙을 씁니다. */
  function isJeongsu(nm) { return /정수$/.test(nm) && nm !== '태양의 정수'; }
  /* v792 (준형님 12/21): 전리품 구역 순서 — 만귀령패(어려움→보통→쉬움) → 가속권(10분→5분) → 상자 → 나머지 */
  var LOOT_RANK = {
    '만귀령패 [어려움]': 0, '만귀령패 [보통]': 1, '만귀령패 [쉬움]': 2,
    '영기 수련 가속권 (10분)': 3, '영기 수련 가속권 (5분)': 4,
    '단이 담긴 상자': 5, '신기 가루가 담긴 상자': 6, '행운의 엽전 꾸러미': 7, '흑전이 담긴 상자': 8
  };
  function lootRank(nm) { return LOOT_RANK[nm] !== undefined ? LOOT_RANK[nm] : 20; }
  /* 재료 구역 순서 — 곡옥 → 천향 이슬 → 성심향 → 태양의 정수 → 정수 4종 → 제작 재료 → 그 밖의 재료 */
  /* 고급 제작 재료 묶음 (v793) */
  var CRAFT_HIGH = { '철 주괴': 1, '고급 옷감': 1, '강화 피혁': 1, '고급 보석': 1 };
  function craftRankOf(nm) {
    if (nm === '신기 가루') { return 2; }
    return CRAFT_HIGH[nm] ? 0 : 1;
  }
  var CRAFT_RANK = { '철 주괴': 0, '철광석': 1, '고급 옷감': 2, '옷감': 3, '강화 피혁': 4, '피혁': 5, '고급 보석': 6, '보석': 7, '신기 가루': 8 };
  function matOrder(r) {
    var MAT_RANK2 = { '초승달 곡옥': 0, '천향 이슬': 1, '성심향': 2, '태양의 정수': 3 };
    if (MAT_RANK2[r.label || r.name] !== undefined) { return MAT_RANK2[r.label || r.name]; }
    if (isJeongsu(r.label || r.name)) { return 4; }
    if (/^Field_CraftMat/i.test(r.g || '') || /^CraftMat_/i.test(r.g || '') || /^timedungeon_/i.test(r.g || '')) {
      /* 제작 재료 안에서는 상위 등급이 위 — 철 주괴 → 철광석, 고급 옷감 → 옷감 … (v792) */
      var cr = CRAFT_RANK[r.label || r.name];
      return 5 + (cr === undefined ? 0.9 : cr * 0.01);
    }
    return 6;
  }
  function foldKeyOf(cls, label, grade) {
    if (cls === '재료' && isJeongsu(label)) { return 'jeongsu'; }
    if (cls === '제작 도안' && grade === 4) { return 'recipeL'; }
    if (cls === '제작 도안' && grade === 3) { return 'recipeH'; }
    if (cls === '제작 재료') { return label === '신기 가루' ? null : (CRAFT_HIGH[label] ? 'craftHigh' : 'craftLow'); }
    return null;
  }
  function foldLabel(key, n) {
    if (key === 'jeongsu') { return '정수 4종'; }
    if (key === 'recipeL') { return '전설 도안 ' + n + '종'; }
    if (key === 'recipeH') { return '영웅 도안 ' + n + '종'; }
    if (key === 'loot') { return '전리품 ' + n + '종'; }
    if (key === 'craftHigh') { return '고급 제작 재료 ' + n + '종'; }
    if (key === 'craftLow') { return '일반 제작 재료 ' + n + '종'; }
    if (key === 'rareGear') { return '희귀 장비 합계'; }
    return '묶음';
  }

  var DAN_ROWS = [
    { id: 1040, label: '정기단' },
    { id: 1041, label: '영기단' },
    { id: 1042, label: '천지단' },
    { id: 1043, label: '조화단' }
  ];

  /* 사냥터 이름 — 도감 지역(CODEX_ZONE)의 이면 N단계 항목 */
  function zoneName(s) {
    var zone = '140' + ('00' + s).slice(-3);
    var list = (typeof window !== 'undefined' && window.CODEX_ZONE) || [];
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id) === zone && list[i].ko) {
        return String(list[i].ko).replace(/^이면\s*\d+단계\s*:\s*/, '');
      }
    }
    return null;
  }

  function stagePower(s) {
    var zone = '140' + ('00' + s).slice(-3);
    var list = (typeof window !== 'undefined' && window.CODEX_ZONE) || [];
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id) === zone || String(list[i].mk) === zone) {
        return list[i].power || 0;
      }
    }
    return 0;
  }

  /* 사냥터 이름을 뜻이 끊기지 않게 두 줄로 — 「동구밖 깊은 곳」 → 「동구밖」+「깊은 곳」 */
  function twoLine(name) {
    var w = String(name || '').split(' ').filter(function (x) { return x; });
    if (w.length < 2) { return name; }
    var best = 1, bestDiff = 1e9, total = name.length;
    for (var i = 1; i < w.length; i++) {
      var head = w.slice(0, i).join(' ').length;
      var diff = Math.abs(head - (total - head - 1));
      if (diff < bestDiff) { bestDiff = diff; best = i; }
    }
    return w.slice(0, best).join(' ') + '<br>' + w.slice(best).join(' ');
  }

  function killsPerHour(s) {
    var pm = state.perMin[s];
    if (!(pm > 0)) { return 0; }
    return Math.min(pm * 60, SPOT_CAP_PER_HOUR);
  }

  /* 그 단계에서 아이템 하나가 한 마리당 나올 확률 */
  var DROP_DEN = 100000000;   /* 가중치 ÷ 1억 = 한 마리당 확률 — 확률 분모 1억 확정(12/20, 깨비지지 대조: 0.3211%↔0.321%, 눈금 최대 100,000,000=100%) */
  function itemProb(st, itemId) {
    for (var i = 0; i < st.g.length; i++) {
      var list = (D.groupItems && D.groupItems[st.g[i][0]]) || [];
      var idx = -1;
      for (var j = 0; j < list.length; j++) { if (list[j][0] === itemId) { idx = j; } }
      if (idx >= 0) { return ((st.g[i][1] || 0) / DROP_DEN) / list.length; }
    }
    return null;   /* 이 단계 드랍 묶음에 없음 → 빈칸 (0과 구분) */
  }

  function curOf(st) { return st.cur || null; }

  /* v782 (준형님 12/21): 「단 / 엽전 / 아이템」 탭을 없애고 세 묶음을 한 화면에 이어 붙입니다.
     아이템 묶음은 그 5단계 드랍에 있는 품목 전부입니다(단은 위 묶음에서 따로 보여 중복 제외). */
  /* 등급 — 드랍 묶음 이름에 붙은 Normal·Rare·Heroic·Legendary 로 판정합니다.
     (예: Equip_Normal_Bind · Field_GrowthMaterial_Equip_Rare · Field_CraftMaterial_Recipe_Legendary)
     등급 표시가 없는 묶음은 등급 미확인(맨 뒤)으로 둡니다. */
  var ITEM_GRADE_RANK = { normal: 1, rare: 2, heroic: 3, legendary: 4 };
  var ITEM_GRADE_KO = { 1: '일반', 2: '희귀', 3: '영웅', 4: '전설', 5: '등급 미확인' };
  function itemGradeRank(id) {
    var gi = (D && D.groupItems) || {};
    var best = 5;
    Object.keys(gi).forEach(function (g) {
      var list = gi[g] || [];
      var hit = false;
      for (var i = 0; i < list.length; i++) { if (list[i][0] === id) { hit = true; break; } }
      if (!hit) { return; }
      var m = String(g).match(/(Normal|Rare|Heroic|Legendary)/i);
      if (!m) { return; }
      var r = ITEM_GRADE_RANK[m[1].toLowerCase()];
      if (r && r < best) { best = r; }
    });
    return best;
  }

  /* 같은 등급 안 정렬 기준 — 5단계 중 가장 많은 1시간 기대 개수 */
  function itemExpBest(id) {
    var best = 0;
    (state.cols || []).forEach(function (sn) {
      var st = stageOf(sn);
      if (!st) { return; }
      var p = itemProb(st, id);
      if (p === null || !(p > 0)) { return; }
      var v = killsPerHour(st.s) * p;
      if (v > best) { best = v; }
    });
    return best;
  }

  function allItemRows() {
    var cols = state.cols || [];
    var seen = {}, out = [];
    /* v788 (준형님 12/21): 거르지 않고 그 5단계 드랍에 있는 품목을 전부 넣습니다(단은 위 묶음에서 따로). */
    cols.forEach(function (sn) {
      var st = stageOf(sn);
      if (!st) { return; }
      st.g.forEach(function (g) {
        var gname = String(g[0] || '');
        ((D.groupItems && D.groupItems[g[0]]) || []).forEach(function (it) {
          if (seen[it[0]]) { return; }
          seen[it[0]] = 1;
          var cls = catOf(it[0], it[1], gname);
          if (cls === '단' || cls === '전리품') { return; }   /* 단은 위 묶음, 전리품은 「전리품」 탭에서 따로 */
          /* 같은 이름이 id만 달리해 두 번 들어 있는 품목(초승달 곡옥·철광석 등)은 한 줄로 */
          if (seen['n:' + it[1]]) { return; }
          seen['n:' + it[1]] = 1;
          out.push({ key: 'it' + it[0], label: it[1], itemId: it[0], cls: cls, g: gname,
            grade: itemGradeRank(it[0]), exp: itemExpBest(it[0]) });
        });
      });
    });
    /* 배치 순서 — 재료가 맨 위, 그 뒤 전설 → 영웅 → 희귀 → 일반, 등급을 못 읽은 품목은 맨 아래.
       같은 자리에서는 1시간 기대 개수 많은 순. */
    out.sort(function (a, b) {
      var ga = a.cls === '재료' ? -100 : (a.grade === 5 ? 99 : -a.grade);
      var gb = b.cls === '재료' ? -100 : (b.grade === 5 ? 99 : -b.grade);
      if (ga !== gb) { return ga - gb; }
      if (a.cls === '제작 재료' && b.cls === '제작 재료') {
        var ha = craftRankOf(a.label), hb = craftRankOf(b.label);
        if (ha !== hb) { return ha - hb; }
      }
      return b.exp - a.exp;
    });
    /* v789 (준형님 12/21): 재료 구역 순서 — 초승달 곡옥 → 천향 이슬 → 성심향 → 태양의 정수 → 정수 4종 묶음 → 나머지 재료 */
    var MAT_RANK = { '초승달 곡옥': 0, '천향 이슬': 1, '성심향': 2, '태양의 정수': 3 };
    var mats = out.filter(function (r) { return r.cls === '재료'; });
    var rest = out.filter(function (r) { return r.cls !== '재료'; });
    mats.sort(function (a, b) {
      var ra = matOrder(a), rb = matOrder(b);
      if (ra !== rb) { return ra - rb; }
      return b.exp - a.exp;
    });
    out = mats.concat(rest);
    /* 정수·도안은 합계 줄 하나로 접습니다 */
    var emitted = {};
    var folded = [];
    out.forEach(function (r) {
      var k = foldKeyOf(r.cls, r.label, r.grade);
      if (k) {
        r.fold = k;
        if (!emitted[k]) {
          emitted[k] = 1;
          var members = out.filter(function (x) { return foldKeyOf(x.cls, x.label, x.grade) === k; });
          folded.push({ type: 'sum', group: true, fold: k, label: foldLabel(k, members.length),
            members: members.map(function (x) { return x.itemId; }) });
        }
      }
      folded.push(r);
    });
    out = folded;
    /* 희귀 장비 묶음 — 등급 줄 하나에 단계별 합계 값을 같이 적고, 그 아래에 11종이 이어집니다. */
    var rare = out.filter(function (r) { return r.grade === 2 && r.cls === '장비'; });
    if (rare.length) {
      var first = out.indexOf(rare[0]);
      var last = out.indexOf(rare[rare.length - 1]);
      var withRows = out.slice(0, first);
      /* v793 (준형님 12/21): 희귀 장비도 다른 묶음처럼 접습니다(기본 접힘). */
      rare.forEach(function (r) { r.fold = 'rareGear'; });
      withRows.push({ type: 'sum', group: true, fold: 'rareGear', label: '희귀 장비 합계', members: rare.map(function (r) { return r.itemId; }) });
      withRows = withRows.concat(out.slice(first, last + 1));
      withRows = withRows.concat(out.slice(last + 1));
      return withRows;
    }
    return out;
  }

  /* 전리품 탭 — 그 5단계 드랍 중 「전리품」 분류만 모읍니다 (v791) */
  function lootRows() {
    var cols = state.cols || [];
    var seen = {}, out = [];
    cols.forEach(function (sn) {
      var st = stageOf(sn);
      if (!st) { return; }
      st.g.forEach(function (g) {
        var gname = String(g[0] || '');
        ((D.groupItems && D.groupItems[g[0]]) || []).forEach(function (it) {
          if (seen[it[0]]) { return; }
          seen[it[0]] = 1;
          if (catOf(it[0], it[1], gname) !== '전리품') { return; }
          if (seen['n:' + it[1]]) { return; }
          seen['n:' + it[1]] = 1;
          out.push({ key: 'it' + it[0], label: it[1], itemId: it[0], cls: '전리품',
            grade: itemGradeRank(it[0]), exp: itemExpBest(it[0]) });
        });
      });
    });
    out.sort(function (a, b) {
      var ra = lootRank(a.label), rb = lootRank(b.label);
      if (ra !== rb) { return ra - rb; }
      var ga = a.grade === 5 ? 99 : -a.grade, gb = b.grade === 5 ? 99 : -b.grade;
      if (ga !== gb) { return ga - gb; }
      return b.exp - a.exp;
    });
    return out;
  }

  /* 품목 아이콘 — js/item-icons.js 에 있는 것만 붙이고, 없으면 빈칸 */
  function itemIconOf(id) {
    var M = (typeof window !== 'undefined' && window.YM_ITEM_ICON) || {};
    var src = M[String(id)];
    if (!src) { return ''; }
    return '<img class="hp-itico" src="' + src + '" alt="" width="18" height="18" loading="lazy">';
  }

  /* 한 묶음 = 작은 제목 + 단계별 비교 표 */
  function cmpBlock(title, rows, cols, unit, withSummary) {
    var html = '<div class="hp-block' + (title === '엽전' ? ' hp-block--coin' : '') + '"><p class="hp-block__title">' + title + (title === '엽전' ? '<span class="hp-block__unit">만 단위</span>' : '') + '</p>';
    html += '<div class="hp-wrap-scroll"><table class="hp-cmp"><thead><tr><th class="hp-cmp__ico"></th><th class="hp-cmp__rowhead">품목</th>';
    for (var k = 0; k < cols.length; k++) {
      html += '<th data-hp-col="' + cols[k] + '"><b>' + cols[k] + '단계</b>' +
        '<em>' + (zoneName(cols[k]) ? twoLine(zoneName(cols[k])) : '미확인') + '</em>' +
        '</th>';
    }
    html += '</tr></thead><tbody>';
    if (!rows.length) {
      html += '<tr><td class="hp-cmp__ico"></td><td class="hp-cmp__rowhead">표시할 품목이 없습니다</td><td colspan="' + cols.length + '"></td></tr>';
    }
    rows.forEach(function (row) {
      if (row.type === 'group') {
        html += '<tr class="hp-cmp__grp"><td colspan="' + (cols.length + 2) + '">' + row.label + '</td></tr>';
        return;
      }
      if (row.type === 'sum') {
        var sums = cols.map(function (sn) {
          var st = stageOf(sn);
          if (!st) { return null; }
          var rate = 0;
          row.members.forEach(function (id) {
            var p2 = itemProb(st, id);
            if (p2 === null || !(p2 > 0)) { return; }
            rate += killsPerHour(st.s) * p2;
          });
          if (!(rate > 0)) { return 0; }
          return unit === 'hour' ? rate : 3600 / rate;
        });
        var sIdx = -1, sBest = null;
        sums.forEach(function (v, i) {
          /* v801 (준형님 12/21): 0으로 보이는 줄에도 초록은 한 칸 붙습니다 — 0을 빼고 고르면 강조가 사라집니다 */
          if (v === null || !isFinite(v) || v < 0) { return; }
          var dv = dispNum(fmt(v, unit), unit);
          if (dv === null) { return; }
          if (sBest === null) { sIdx = i; sBest = dv; return; }
          /* v800: 같으면 오른쪽(높은 단계)으로 밀어 줍니다 */
          if (unit === 'hour' ? dv >= sBest : dv <= sBest) { sIdx = i; sBest = dv; }
        });
        var open = row.fold ? !!state.folds[row.fold] : false;
        var foldAttr = row.fold ? ' data-hp-fold="' + row.fold + '"' : '';
        var mark = row.fold ? (open ? '▾ ' : '▸ ') : '';
        html += '<tr class="hp-cmp__sum' + (row.group ? ' hp-cmp__grp' : '') + (row.fold ? ' hp-cmp__fold' : '') + '"' + foldAttr + '><td class="hp-cmp__ico"></td><td class="hp-cmp__rowhead">' + mark + row.label + '</td>';
        for (var i3 = 0; i3 < cols.length; i3++) {
          var stx = fmt(sums[i3], unit);
          var wide2 = String(stx).length > 9 ? ' hp-cmp__cell--wide' : '';
          html += '<td class="' + (i3 === sIdx ? 'is-best' : '') + wide2 + '">' + stx + '</td>';
        }
        html += '</tr>';
        return;
      }
      var vals = cols.map(function (sn) { var st = stageOf(sn); return st ? cellValue(st, row, unit) : null; });
      var bestIdx = -1, best = null;
      vals.forEach(function (v, i) {
        if (v === null || v === BLANK) { return; }
        var dv = dispNum(fmt(v, unit), unit);
        /* v801 (준형님 12/21): 0.000으로 보이는 줄도 강조를 건너뛰지 않습니다 */
        if (dv === null) { return; }
        if (best === null) { bestIdx = i; best = dv; return; }
        /* v800: 같으면 오른쪽(높은 단계)으로 밀어 줍니다 */
        if (unit === 'hour' ? dv >= best : dv <= best) { bestIdx = i; best = dv; }
      });
      var rowHide = row.fold && !state.folds[row.fold];
      html += '<tr' + (row.fold ? ' data-hp-foldbody="' + row.fold + '"' : '') + (rowHide ? ' hidden' : '') + '><td class="hp-cmp__ico">' + itemIconOf(row.itemId) + '</td>' +
        '<td class="hp-cmp__rowhead" title="' + row.label + '">' + row.label + '</td>';
      for (var i2 = 0; i2 < cols.length; i2++) {
        var txt = fmt(vals[i2], unit);
        /* 엽전처럼 값이 길면 칸 안에서 두 줄로 접어 옆 칸을 침범하지 않게 합니다 (v782) */
        var wide = String(txt).length > 9 ? ' hp-cmp__cell--wide' : '';
        html += '<td class="' + (i2 === bestIdx ? 'is-best' : '') + wide + '">' + txt + '</td>';
      }
      html += '</tr>';
    });
    html += '</tbody></table></div>';
    if (withSummary && rows.length) {
      var bestRow = rows[0];
      var vals2 = cols.map(function (sn) { var st = stageOf(sn); return st ? cellValue(st, bestRow, unit) : null; });
      var bi = 0, bv = null, bDisp = null;
      vals2.forEach(function (v, i) {
        /* v801: 0으로 보이는 줄도 요약 대상입니다 */
        if (v === BLANK || v === null || !isFinite(v) || v < 0) { return; }
        var dv = dispNum(fmt(v, unit), unit);
        if (dv === null) { return; }
        if (bv === null) { bv = v; bi = i; bDisp = dv; return; }
        /* v800: 초록과 같은 기준 — 표시 숫자가 같으면 오른쪽(높은 단계) */
        if (unit === 'hour' ? dv >= bDisp : dv <= bDisp) { bv = v; bi = i; bDisp = dv; }
      });
      if (bv !== null) {
        html += '<p class="hp-summary">' + josa(bestRow.label, '은', '는') + ' <b>' + cols[bi] + '단계</b>가 가장 ' + (unit === 'hour' ? '많습니다' : '빠릅니다') + ' (' + fmt(bv, unit) + ')</p>';
      }
    }
    html += '</div>';
    return html;
  }

  function rowsFor(tab) {
    if (tab === 'dan') {
      return DAN_ROWS.map(function (r) { return { key: 'dan' + r.id, label: r.label + (r.note ? ' (' + r.note + ')' : ''), itemId: r.id }; });
    }
    if (tab === 'coin') { return [{ key: 'coin', label: '' }]; }   /* v797: 구역 제목과 겹쳐 이름 칸은 비웁니다 */
    var ids = state.itemPicks || [];
    return ids.map(function (id) {
      var nm = itemName(id);
      return { key: 'it' + id, label: nm, itemId: id };
    });
  }

  function itemName(id) {
    var st = stageOf(state.cols[0]) || D.stages[0];
    for (var i = 0; i < st.g.length; i++) {
      var list = (D.groupItems && D.groupItems[st.g[i][0]]) || [];
      for (var j = 0; j < list.length; j++) { if (list[j][0] === id) { return list[j][1]; } }
    }
    return '아이템 ' + id;
  }

  function cellValue(st, row, unit) {
    var kills = killsPerHour(st.s);
    if (row.key === 'coin') {
      var c = curOf(st);
      if (!c) { return null; }
      return { lo: kills * c[0], hi: kills * c[1] };
    }
    var p = itemProb(st, row.itemId);
    if (p === null) { return BLANK; }   /* 드랍 목록에 없음 → 빈칸 */
    if (!(p > 0)) { return 0; }
    if (unit === 'hour') { return kills * p; }
    return kills > 0 ? 3600 / (kills * p) : null;
  }

  var BLANK = { blank: true };
  /* v798 (준형님 12/21): 초록 강조는 「화면에 보이는 숫자」로 정합니다.
     v800 (준형님 12/21): 표시 숫자가 같으면 오른쪽(높은 단계) 하나만 초록입니다.
     드랍 시간 칸은 단위가 섞여(초·분·시간) 앞자리만 비교하면 같아 보이므로 초로 환산해 비교합니다. */
  function dispNum(txt, unit) {
    var t = String(txt || '').trim();
    if (!t || t === '미확인' || t === '—') { return null; }
    var m;
    if (unit === 'time') {
      m = t.match(/^([\d,\.]+)\s*시간/);
      if (m) { return parseFloat(m[1].replace(/,/g, '')) * 3600; }
      m = t.match(/^([\d,\.]+)\s*분/);
      if (m) { return parseFloat(m[1].replace(/,/g, '')) * 60; }
      m = t.match(/^([\d,\.]+)\s*초/);
      if (m) { return parseFloat(m[1].replace(/,/g, '')); }
      /* v801: 엽전 줄은 드랍 시간 탭에서도 만 단위 범위로 적히므로, 시간 단위가 없으면 범위로 읽습니다 */
    }
    m = t.match(/~\s*([\d,\.]+)만/);
    if (m) { return parseFloat(m[1].replace(/,/g, '')) * 10000; }
    m = t.match(/^([\d,\.]+)만/);
    if (m) { return parseFloat(m[1].replace(/,/g, '')) * 10000; }
    m = t.match(/^([\d,\.]+)/);
    return m ? parseFloat(m[1].replace(/,/g, '')) : null;
  }
  /* v788 (준형님 12/21): 엽전 구간은 만 단위로 줄여 적습니다 — 309,600 → 30.96만 */
  function man(n) {
    if (n === null || n === undefined || !isFinite(n)) { return '미확인'; }
    var m = n / 10000;
    var t = m >= 1000 ? m.toFixed(0) : (m >= 100 ? m.toFixed(1) : m.toFixed(2));
    return t + '만';
  }
  /* 권장 전투력 — 열 머리글처럼 좁은 곳에서는 만 단위로 줄여 적습니다 (740,000 → 74만) */
  function manNo(n) { return man(n).replace(/만$/, ''); }
  function powTxt(p) {
    if (!(p > 0)) { return '미확인'; }
    if (p >= 10000) {
      var m = p / 10000;
      return (m >= 100 ? String(Math.round(m)) : m.toFixed(1).replace(/\.0$/, '')) + '만';
    }
    return num(p);
  }
  function fmt(v, unit) {
    if (v === BLANK) { return ''; }
    if (v && typeof v === 'object') { return manNo(v.lo) + '~' + man(v.hi); }   /* 30.96~46.44만 — 만은 구간 끝에 한 번 */
    if (v === null || v === undefined || !isFinite(v)) { return '미확인'; }
    /* v799 (준형님 12/21): <0.001 표기는 모르는 사람이 있어 되돌립니다 — 아주 작은 값도 0.000으로 적습니다. */
    if (unit === 'hour') { return v >= 10 ? num(v) : (v >= 1 ? v.toFixed(2) : v.toFixed(3)); }
    if (v <= 0) { return '—'; }
    if (v < 60) { return Math.round(v) + '초'; }
    if (v < 3600) { return Math.round(v / 60) + '분'; }
    return (v / 3600).toFixed(1) + '시간';
  }

  function renderProfit() {
    var box = document.getElementById('hp-body');
    if (!box || !D) { return; }
    var unit = state.unit || 'hour';
    var tab = state.tab || 'dan';
    state.cols = colsFor(state.base);
    var cols = state.cols;
    /* v785 (준형님 12/21): 제목 옆 단계 표시가 열 범위를 따라가게 합니다(예전엔 처음 값에 고정). */
    var rangeHint = document.getElementById('hp-range-hint');
    if (rangeHint) {
      rangeHint.textContent = cols.length > 1
        ? ('이면 ' + cols[0] + '~' + cols[cols.length - 1] + '단계')
        : ('이면 ' + state.base + '단계');
    }
    var html = '';
    html += '<div class="hp-badge">분당 마릿수는 직접 입력한 <b>입력값</b> · 스팟 하나 혼자 · 상한 180마리/분 · 4종 균등 · 확률은 게임 자료의 드랍 가중치 기준</div>';

    /* 분당 마릿수 입력 */
    html += '<div class="hp-pm"><span>분당 마릿수</span>';
    for (var c = 0; c < cols.length; c++) {
      html += '<label class="hp-pm__f"><em>' + cols[c] + '단계</em><input type="number" min="1" max="600" step="1" data-hp-pm="' + cols[c] + '" value="' + (state.perMin[cols[c]] || '') + '"></label>';
    }
    html += '<button type="button" class="ds-link" data-hp-pm-all="1">모두 같은 값</button>';
    html += '<button type="button" class="ds-link" data-hp-pm-all="0">비우기</button></div>';
    /* v802 (12/21): 분당 마릿수는 게임 자료에 값이 없어 입력값으로 계산한다는 것을 화면에 밝힙니다 */
    html += '<p class="hp-zone__line">분당 마릿수는 게임 자료에 값이 없어 직접 입력한 <b>입력값</b>으로 계산합니다. 비워 두면 60마리/분으로 보고, 스팟 하나 상한은 180마리/분입니다.</p>';

    /* 주로 가는 단계 — 이걸 고르면 앞뒤 2단계까지 5단계가 자동으로 나옵니다 */
    html += '<div class="hp-base">';
    html += '<span class="hp-base__lbl">주로 가는 단계</span>';
    html += '<button type="button" class="hp-mstage__nav" data-hp-base="' + (state.base - 1) + '"' + (state.base <= 1 ? ' disabled' : '') + '>‹</button>';
    html += '<b class="hp-base__cur">' + state.base + '단계</b>';
    html += '<button type="button" class="hp-mstage__nav" data-hp-base="' + (state.base + 1) + '"' + (state.base >= 112 ? ' disabled' : '') + '>›</button>';
    html += '<input class="hp-mstage__in" type="number" min="1" max="112" value="' + state.base + '" data-hp-base-in="1" aria-label="주로 가는 단계">';
    html += '</div>';
    /* v788 (준형님 12/21): 단계를 고르는 곳에 그 단계 지역 이름과 권장 전투력을 같이 적습니다. */
    var baseZone = zoneName(state.base), basePow = stagePower(state.base);
    html += '<p class="hp-base__zone">' + state.base + '단계 · ' + (baseZone || '지역 미확인') + ' · 권장 전투력 ' + (basePow ? num(basePow) : '미확인') + '</p>';
    html += '<p class="hp-zone__line">' + cols[0] + '~' + cols[cols.length - 1] + '단계 5개를 한 줄로 비교합니다.</p>';

    /* 단위만 남기고 탭은 없앴습니다 — 세 묶음을 위에서 아래로 이어 붙입니다 (v782) */
    /* v797 (준형님 12/21): 탭을 나누지 않고 엽전 → 단 → 아이템 → 전리품을 한 흐름으로 이어 붙입니다. */
    html += '<div class="hp-tabs">';
    html += '<button type="button" class="hp-unit' + (unit === 'hour' ? ' is-on' : '') + '" data-hp-unit="hour">1시간 개수</button>';
    html += '<button type="button" class="hp-unit' + (unit === 'time' ? ' is-on' : '') + '" data-hp-unit="time">드랍 시간</button>';
    html += '</div>';

    html += cmpBlock('엽전', rowsFor('coin'), cols, unit, false);
    html += cmpBlock('단', rowsFor('dan'), cols, unit, true);
    html += cmpBlock('아이템', allItemRows(), cols, unit, false);
    html += cmpBlock('전리품', lootRows(), cols, unit, false);

    html += '<details class="hp-zone__fold"><summary>가정과 출처</summary>' +
      '<p class="ds-hunt__qnote">스팟 하나를 혼자 맡습니다(채널 인원 = 스팟 수). 스팟 하나는 재출현 5초라 1분 180마리·1시간 10,800마리 상한이고, 넘으면 상한으로 자릅니다. 한 단계 4종은 균등하게 나온다고 봤습니다. ' +
      '확률은 <b>한 마리당 확률</b>이며 클라 가중치 ÷ 1억으로 계산했습니다(묶음에 아이템이 여러 개면 아이템 수로 나눔). 깨비지지 화면 값 5개 조건과 0.1% 안에서 맞아 확정했습니다.</p>' +
      '<p class="ds-hunt__qnote">게임 클라이언트 자료 기준. ' +
      '권장 전투력은 도감 지역 자료. ' +
      '<b>표시 기준</b> — 그 단계 드랍 표에 있는 품목을 모두 표시합니다(단은 위 묶음에서 따로). 분류는 클라 드랍 묶음 이름으로 나눴습니다. ' +
      '그 단계 드랍 묶음에 없는 항목은 0이 아니라 빈칸입니다(0에 가까운 값과 구분).</p></details>';
    box.innerHTML = html;
  }

  /* 몹별 드랍 표 — 아이템 · 분류 · 확률 · 1마리 기대 개수 */
  function mobDropTable(rows) {
    var varied = rows.some(function (r) { return r.lo !== 1 || r.hi !== 1; });
    var span = varied ? 1 : 0;
    var out = '<table class="ds-hunt__tbl hp-tbl"><thead><tr><th>아이템</th><th>분류</th>' +
      (span ? '<th>개수</th>' : '') + '<th>확률</th><th>1마리 기대</th></tr></thead><tbody>';
    var cols = span ? 5 : 4, lastCls = null, emitted = {};
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      /* 분류별 묶음 줄 (v788) */
      if (r.cls !== lastCls) {
        out += '<tr class="hp-tbl__grp"><td colspan="' + cols + '">' + r.cls + '</td></tr>';
        lastCls = r.cls;
      }
      /* 정수·도안은 합계 줄 하나로 접습니다 (v789) — 확률 합과 1마리 기대 합을 같이 적습니다 */
      if (r.fold && !emitted[r.fold]) {
        emitted[r.fold] = 1;
        var mem = rows.filter(function (x) { return x.fold === r.fold; });
        var psum = 0, esum = 0;
        mem.forEach(function (x) { psum += x.p; esum += x.p * ((x.lo + x.hi) / 2); });
        var open = !!state.folds[r.fold];
        out += '<tr class="hp-tbl__grp hp-tbl__fold" data-hp-fold="' + r.fold + '"><td colspan="2">' +
          (open ? '▾ ' : '▸ ') + foldLabel(r.fold, mem.length) + '</td>' +
          (span ? '<td></td>' : '') + '<td>' + pct(psum) + '</td><td>' + expNum(esum) + '</td></tr>';
      }
      var hide = r.fold && !state.folds[r.fold];
      var exp = r.p * ((r.lo + r.hi) / 2);
      var ico = (window.YM_ITEM_ICON || {})[r.id];
      var nameCell = (ico ? '<img class="hp-itico" src="' + ico + '" alt="" width="18" height="18" loading="lazy">' : '') + r.name;
      out += '<tr' + (r.fold ? ' data-hp-foldbody="' + r.fold + '"' : '') + (hide ? ' hidden' : '') + '><td class="hp-itname">' + nameCell + '</td><td>' + (r.cls || '—') + '</td>' +
        (span ? '<td>' + r.lo + '~' + r.hi + '</td>' : '') +
        '<td>' + pct(r.p) + '</td><td>' + expNum(exp) + '</td></tr>';
    }
    if (!rows.length) { out += '<tr><td colspan="' + cols + '">드랍이 잡히지 않습니다</td></tr>'; }
    out += '</tbody></table>';
    return out;
  }
  function classLine(rows) {
    var order = CAT_ORDER, cnt = {}, out = [];
    rows.forEach(function (r) { if (r.cls) { cnt[r.cls] = (cnt[r.cls] || 0) + 1; } });
    order.forEach(function (k) { if (cnt[k]) { out.push(k + ' ' + cnt[k] + '종'); } });
    return out.join(' · ');
  }

  /* 한 단계의 드랍 줄 — 드랍 표에 있는 품목 전부 (v788) */
  function dropRows(stageNo) {
    var st = stageOf(stageNo);
    if (!st || !D) { return []; }
    var rows = [], i;
    for (i = 0; i < st.g.length; i++) {
      var gname = st.g[i][0], w = st.g[i][1] || 0;
      var p = w / DROP_DEN;
      var list = (D.groupItems && D.groupItems[gname]) || [];
      var each = list.length ? p / list.length : 0;
      for (var j = 0; j < list.length; j++) {
        var it = list[j];
        var lo = it[2] === null || it[2] === undefined ? 1 : it[2];
        var hi = it[3] === null || it[3] === undefined ? lo : it[3];
        rows.push({ id: it[0], name: it[1], lo: lo, hi: hi, p: each, count: 0, g: String(gname) });
      }
    }
    /* v788 (준형님 12/21): 거르지 않고 그 단계 드랍에 있는 품목을 전부 표시합니다.
       분류별로 묶고, 같은 분류 안에서는 확률 높은 순입니다. */
    rows.forEach(function (r) {
      r.cls = catOf(r.id, r.name, r.g);
      r.grade = itemGradeRank(r.id);
      r.fold = foldKeyOf(r.cls, r.name, r.grade);
    });
    /* 같은 이름이 id만 달리해 두 번 들어 있는 품목은 확률 높은 쪽 한 줄만 남깁니다 */
    var byName = {};
    rows.forEach(function (r) {
      var prev = byName[r.name];
      if (!prev || r.p > prev.p) { byName[r.name] = r; }
    });
    rows = Object.keys(byName).map(function (k) { return byName[k]; });
    /* 재료 구역 순서는 계산기 품목 표와 같게 — 곡옥 → 천향 이슬 → 성심향 → 태양의 정수 → 정수 4종 → 나머지 */
    function matRank(r) { return r.cls === '재료' ? matOrder({ label: r.name, g: r.g }) : 0; }
    rows.sort(function (a, b) {
      var ia = CAT_ORDER.indexOf(a.cls), ib = CAT_ORDER.indexOf(b.cls);
      if (ia < 0) { ia = 99; }
      if (ib < 0) { ib = 99; }
      if (ia !== ib) { return ia - ib; }
      var ma = matRank(a), mb = matRank(b);
      if (ma !== mb) { return ma - mb; }
      if (a.cls === '제작 재료' && b.cls === '제작 재료') {
        var ha2 = craftRankOf(a.name), hb2 = craftRankOf(b.name);
        if (ha2 !== hb2) { return ha2 - hb2; }
      }
      if (a.cls === '전리품') {
        var la = lootRank(a.name), lb = lootRank(b.name);
        if (la !== lb) { return la - lb; }
        var qa = a.grade === 5 ? 99 : -a.grade, qb = b.grade === 5 ? 99 : -b.grade;
        if (qa !== qb) { return qa - qb; }
      }
      return b.p - a.p;
    });
    return rows;
  }

  /* 지도 블록을 모달 제목(head) 바로 아래로 붙입니다 */
  function mountZoneNode(card, node) {
    var head = card.querySelector('.codex-modal__head');
    if (head && head.parentNode === card) { card.insertBefore(node, head.nextSibling); }
    else { card.appendChild(node); }
  }

  /* 사냥터도감 단계 창의 지도만 다시 그립니다 */
  function refreshZone(stageOverride) {
    var card = document.querySelector('.codex-modal__card');
    if (!card) { return; }
    if (!state.mobModal) {
      var stray = document.querySelectorAll('.hp-mobm');
      for (var si = 0; si < stray.length; si++) { stray[si].parentNode.removeChild(stray[si]); }
    }
    var stageNo = stageOverride || state.stage || stageFromModal();
    var old = card.querySelector('.hp-zone');
    if (old) { old.parentNode.removeChild(old); }
    if (!stageNo) { return; }
    state.stage = stageNo;
    var wrap = document.createElement('div');
    wrap.innerHTML = stageBlock(stageNo, { noNotes: true });
    mountZoneNode(card, wrap.firstChild);
    var bar = card.querySelector('.hp-zone [data-hp-bar]');
    if (bar) { bar.innerHTML = stageBar(); }
    var noteSlot = card.querySelector('[data-zone-notes]');
    if (noteSlot) { noteSlot.innerHTML = zoneNotesBlock(stageNo); }
    bindMapPan(card.querySelector('.hp-zone'), stageNo);
  }

  /* 몹 이름 → 나오는 단계 목록 (이면 112단계 배치 자료) */
  var MOB_INDEX = null;
  function mobIndex() {
    if (MOB_INDEX) { return MOB_INDEX; }
    var idx = {}, map = window.YM_HUNT_MAP || {};
    Object.keys(map).forEach(function (k) {
      var st = parseInt(k, 10), M = map[k];
      (M.mobs || []).forEach(function (m) {
        var nm = m[1];
        if (!nm) { return; }
        if (!idx[nm]) { idx[nm] = { stages: [], icon: null }; }
        if (idx[nm].stages.indexOf(st) < 0) { idx[nm].stages.push(st); }
        if (!idx[nm].icon && m[2]) { idx[nm].icon = m[2]; }
      });
    });
    Object.keys(idx).forEach(function (k) { idx[k].stages.sort(function (a, b) { return a - b; }); });
    MOB_INDEX = idx;
    return idx;
  }
  function mobIcon(name) {
    var idx = mobIndex()[name];
    if (idx && idx.icon) { return idx.icon; }
    var list = window.CODEX_MON || [];
    for (var i = 0; i < list.length; i++) { if (list[i].n === name && list[i].ic) { return list[i].ic; } }
    return null;
  }

  /* 몬스터 도감 몹 상세 — 이름·속성·능력치 + 출현 단계별 드랍 */
  function renderMobModal() {
    var sel = state.mobModal;
    if (!sel) { return ''; }
    var name = sel.name;
    var idx = mobIndex()[name];
    var stages = idx ? idx.stages : [];
    var stageNo = sel.stage && stages.indexOf(sel.stage) >= 0 ? sel.stage : (stages.length ? stages[0] : null);
    var rows = stageNo ? dropRows(stageNo) : [];
    var mon = null;
    (window.CODEX_MON || []).forEach(function (m) { if (!mon && m.n === name) { mon = m; } });
    var ico = mobIcon(name);
    var html = '<div class="hp-mobm" data-hp-mobm-close="1"><div class="hp-mobm__card" role="dialog" aria-modal="true">';
    html += '<div class="hp-mobm__head">' +
      (ico ? '<img class="hp-mobm__ic" src="./assets/mon/' + ico + '.webp" alt="" width="34" height="34">' : '') +
      '<b class="hp-mobm__name">' + name + '</b>' +
      '<button type="button" class="hp-mobm__x" data-hp-mobm-close="1" aria-label="닫기">×</button></div>';
    var meta = [];
    if (mon && mon.l) { meta.push(mon.l); }
    if (mon && mon.hp !== null && mon.hp !== undefined) { meta.push('체 ' + num(mon.hp)); }
    if (mon && mon.atk !== null && mon.atk !== undefined) { meta.push('공 ' + num(mon.atk)); }
    if (mon && mon.g) { meta.push(mon.g); }
    if (meta.length) { html += '<p class="hp-mobm__meta">' + meta.join(' · ') + '</p>'; }
    if (!stages.length) {
      html += '<p class="ds-hunt__qnote">이면 사냥터 드랍 자료 <b>미확인</b> — 이면 112단계 배치에 없는 몹입니다.</p>';
      html += '</div></div>';
      return html;
    }
    html += '<div class="hp-mobm__stages">';
    stages.forEach(function (s2) {
      html += '<button type="button" class="hp-mobsel__b' + (s2 === stageNo ? ' is-on' : '') + '" data-hp-mobstage="' + s2 + '">' + s2 + '단계</button>';
    });
    html += '</div>';
    html += '<p class="hp-mobm__ttl">' + stageNo + '단계 드랍 <em>' + rows.length + '종</em></p>';
    html += '<p class="ds-hunt__calc">' + classLine(rows) + '</p>';
    html += mobDropTable(rows);
    html += '<p class="ds-hunt__qnote">확률은 게임 클라이언트 자료의 드랍 가중치로 계산했습니다. 같은 몹이라도 단계마다 드랍이 다릅니다.</p>';
    html += '</div></div>';
    return html;
  }

  function openMobModal(name, stage) {
    state.mobModal = { name: name, stage: stage || null };
    var old = document.querySelector('.hp-mobm');
    if (old) { old.parentNode.removeChild(old); }
    var wrap = document.createElement('div');
    wrap.innerHTML = renderMobModal();
    document.body.appendChild(wrap.firstChild);
  }
  function closeMobModal() {
    state.mobModal = null;
    var el = document.querySelector('.hp-mobm');
    if (el) { el.parentNode.removeChild(el); }
  }

  /* 지도 끌어서 이동 · Ctrl+휠 확대 · 두 손가락 확대 */
  function bindMapPan(box, stageNo) {
    var svg = box.querySelector('.hp-map-svg');
    if (!svg) { return; }
    var drag = null;
    function scale() {
      var vb = svg.viewBox.baseVal;
      var r = svg.getBoundingClientRect();
      return r.width ? (vb.width / r.width) : 0;
    }
    function panBy(dxPx, dzPx) {
      var k = scale();
      if (!k) { return; }
      var cur = state.mapPan[stageNo] || { x: 0, z: 0 };
      var zoom = state.mapZoom[stageNo] || 1;
      if (zoom <= 1) { return; }
      state.mapPan[stageNo] = { x: cur.x - dxPx * k, z: cur.z - dzPx * k };
      applyView();
    }
    /* 끌 때마다 DOM을 다시 그리면 포인터 캡처가 끊겨 판이 조금만 움직입니다.
       그래서 끌기는 viewBox만 직접 옮깁니다. */
    function applyView() {
      var bx = parseFloat(svg.getAttribute('data-bx'));
      var bz = parseFloat(svg.getAttribute('data-bz'));
      var bw = parseFloat(svg.getAttribute('data-bw'));
      var bh = parseFloat(svg.getAttribute('data-bh'));
      if (!(bw > 0) || !(bh > 0)) { return; }
      var zoom = state.mapZoom[stageNo] || 1;
      var pan = state.mapPan[stageNo] || { x: 0, z: 0 };
      var w2 = bw / zoom, h2 = bh / zoom;
      var cx = bx + bw / 2 + pan.x, cz = bz + bh / 2 + pan.z;
      svg.setAttribute('viewBox', (cx - w2 / 2).toFixed(1) + ' ' + (cz - h2 / 2).toFixed(1) + ' ' + w2.toFixed(1) + ' ' + h2.toFixed(1));
    }
    svg.style.touchAction = 'none';
    var pts = {};
    var pinch = null;
    svg.addEventListener('pointerdown', function (e) {
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var ids = Object.keys(pts);
      if (ids.length === 2) {
        var a = pts[ids[0]], b = pts[ids[1]];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: state.mapZoom[stageNo] || 1 };
        drag = null;
        return;
      }
      if ((state.mapZoom[stageNo] || 1) <= 1) { return; }
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      try { svg.setPointerCapture(e.pointerId); } catch (err) {}
    });
    svg.addEventListener('pointermove', function (e) {
      if (pts[e.pointerId]) { pts[e.pointerId] = { x: e.clientX, y: e.clientY }; }
      var pids = Object.keys(pts);
      if (pinch && pids.length === 2) {
        var pa = pts[pids[0]], pb = pts[pids[1]];
        var d = Math.hypot(pa.x - pb.x, pa.y - pb.y);
        if (pinch.d > 0) {
          var nz = Math.min(Math.max(pinch.z * (d / pinch.d), 1), 8);
          if (Math.abs(nz - (state.mapZoom[stageNo] || 1)) > 0.02) {
            state.mapZoom[stageNo] = nz;
            if (nz === 1) { state.mapPan[stageNo] = { x: 0, z: 0 }; }
            refreshZone();
          }
        }
        return;
      }
      if (!drag || e.pointerId !== drag.id) { return; }
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) < 3 && Math.abs(dy) < 3) { return; }
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      panBy(dx, dy);
      svg = box.querySelector('.hp-map-svg') || svg;
    });
    svg.addEventListener('pointerup', function (e) { drag = null; if (e && pts[e.pointerId]) { delete pts[e.pointerId]; } if (Object.keys(pts).length < 2) { pinch = null; } });
    svg.addEventListener('pointercancel', function (e) { drag = null; pinch = null; if (e && pts[e.pointerId]) { delete pts[e.pointerId]; } });
    svg.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey) { return; }
      e.preventDefault();
      var cur = state.mapZoom[stageNo] || 1;
      cur = e.deltaY < 0 ? Math.min(cur * 1.2, 8) : Math.max(cur / 1.2, 1);
      state.mapZoom[stageNo] = cur;
      if (cur === 1) { state.mapPan[stageNo] = { x: 0, z: 0 }; }
      refreshZone();
    }, { passive: false });
  }

  function refreshModal() {
    var card = document.querySelector('.codex-modal__card');
    if (!card) { return; }
    var box = card.querySelector('.hp-zone');
    if (!box) { return; }
    var tmp = document.createElement('div');
    tmp.innerHTML = stageBlock(state.stage, { noNotes: true });
    var node = tmp.firstChild;
    var bar = node.querySelector('[data-hp-bar]');
    if (bar) { bar.innerHTML = stageBar(); }
    card.replaceChild(node, box);
    var noteSlot = card.querySelector('[data-zone-notes]');
    if (noteSlot) { noteSlot.innerHTML = zoneNotesBlock(state.stage); }
  }

  function render() {
    renderProfit();
    refreshZone();
    var bars = document.querySelectorAll('[data-hp-bar]');
    for (var i = 0; i < bars.length; i++) { bars[i].innerHTML = stageBar(); }
  }

  /* 단계 지도 배경 — 좌표 변환값이 확인된 지도만 깔립니다 */
  function mapBg(stageNo) {
    var B = window.YM_HUNT_MAPBG || {};
    var key = (B.stages || {})[String(stageNo)];
    var m = key && (B.maps || {})[key];
    if (!m) { return null; }
    var b = m.b;
    return {
      img: './assets/map/' + m.img + '.png',
      est: m.fit === 'est',
      x0: (0 - m.a) / b, x1: (m.w - m.a) / b,
      z0: (m.c - m.h) / b, z1: m.c / b
    };
  }
  function mapPending(stageNo) {
    var P = (window.YM_HUNT_MAPBG || {}).pending || {};
    for (var k in P) { if ((P[k] || []).indexOf(stageNo) >= 0) { return k; } }
    return null;
  }

  function stageBlock(stageNo, opts) {
    var noNotes = !!(opts && opts.noNotes);
    var st = stageOf(stageNo);
    if (!st) { return ''; }
    var M = (window.YM_HUNT_MAP || {})[stageNo] || null;
    var COLORS = ['#2f7d54', '#c9772e', '#3a6ea8', '#8e5aa8', '#b03a4a', '#4b8b8b', '#8a6d1f', '#5b5bb0'];
    var html = '<div class="hp-zone">';
    if (!M) {
      html += '<p class="hp-zone__line">지도 자료 <b>미확인</b> — 이 단계 배치 파일이 없습니다.</p>';
      html += '</div>';
      return html;
    }
    /* 좌표 범위 → SVG viewBox */
    var minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    M.areas.forEach(function (a) {
      minX = Math.min(minX, a.x - a.r); maxX = Math.max(maxX, a.x + a.r);
      minZ = Math.min(minZ, a.z - a.r); maxZ = Math.max(maxZ, a.z + a.r);
    });
    M.spots.forEach(function (p) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
    });
    var pad = 4;
    minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
    var bg = mapBg(stageNo);
    if (bg) { minX = bg.x0; maxX = bg.x1; minZ = bg.z0; maxZ = bg.z1; }
    var areaSel = state.mapArea[stageNo];
    if (areaSel !== undefined && areaSel !== null && M.areas[areaSel]) {
      var aa = M.areas[areaSel];
      var padA = Math.max(aa.r * 0.3, 3);
      minX = aa.x - aa.r - padA; maxX = aa.x + aa.r + padA;
      minZ = aa.z - aa.r - padA; maxZ = aa.z + aa.r + padA;
    }
    var baseX = minX, baseZ = minZ, baseW = maxX - minX, baseH = maxZ - minZ;
    var w = maxX - minX, h = maxZ - minZ;
    var zoom = state.mapZoom[stageNo] || 1;
    var pan = state.mapPan[stageNo] || { x: 0, z: 0 };
    if (zoom !== 1 || pan.x || pan.z) {
      var cx = (minX + maxX) / 2 + pan.x, cz = (minZ + maxZ) / 2 + pan.z;
      w = w / zoom; h = h / zoom;
      minX = cx - w / 2; minZ = cz - h / 2;
    }
    var aspect = h / (w || 1);
    var boxH = Math.round(Math.min(420, Math.max(bg ? 320 : 260, (bg ? 320 : 240) * aspect)));
    var boxStyle = bg ? ('aspect-ratio:' + (bg.x1 - bg.x0).toFixed(3) + '/' + (bg.z1 - bg.z0).toFixed(3) + ';height:auto') : ('height:' + boxH + 'px');
    html += '<div class="hp-mapbox' + (bg ? ' hp-mapbox--bg' : '') + '" style="' + boxStyle + '"><svg class="hp-map-svg" data-bx="' + (baseX).toFixed(1) + '" data-bz="' + (baseZ).toFixed(1) + '" data-bw="' + (baseW).toFixed(1) + '" data-bh="' + (baseH).toFixed(1) + '" viewBox="' + minX.toFixed(1) + ' ' + minZ.toFixed(1) + ' ' + w.toFixed(1) + ' ' + h.toFixed(1) + '" preserveAspectRatio="xMidYMid meet">';
    if (bg) {
      html += '<g transform="translate(' + bg.x0.toFixed(2) + ',' + bg.z1.toFixed(2) + ') scale(1,-1)">' +
        '<image x="0" y="0" width="' + (bg.x1 - bg.x0).toFixed(2) + '" height="' + (bg.z1 - bg.z0).toFixed(2) + '" preserveAspectRatio="none" href="' + bg.img + '"/></g>';
    }
    M.areas.forEach(function (a, ai) {
      html += '<circle cx="' + a.x + '" cy="' + a.z + '" r="' + a.r + '" fill="none" stroke="' + (bg ? '#fffdf6' : '#8a7b64') + '" stroke-opacity="' + (bg ? '0.95' : '1') + '" stroke-width="' + (w / 220).toFixed(2) + '" stroke-dasharray="' + (w / 90).toFixed(2) + '"/>';
      var lab = bg ? a.n.replace('MonsterArea', '') : a.n.replace('MonsterArea', '구역 ');
      var ly = a.z - a.r - (bg ? w / 55 : w / 90) - (bg && (ai % 2) ? w / 17 : 0);
      html += '<text x="' + a.x + '" y="' + ly.toFixed(2) + '" font-size="' + (bg ? (w / 62) : (w / 48)).toFixed(2) + '" fill="' + (bg ? '#2b2116' : '#6b5c46') + '" stroke="' + (bg ? '#fffdf6' : '#f7f3ea') + '" stroke-width="' + (bg ? (w / 130) : (w / 200)).toFixed(2) + '" paint-order="stroke" text-anchor="middle">' + lab + '</text>';
    });
    var hidden = state.hiddenMobs[stageNo] || {};
    var focus = state.mapFocus[stageNo];
    M.spots.forEach(function (p) {
      if (hidden[p[2]]) { return; }
      var c = COLORS[p[2] % COLORS.length];
      var op = (focus === undefined || focus === null || focus === p[2]) ? 0.9 : 0.12;
      html += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (bg ? (w / 80) : (w / 150)).toFixed(2) + '" fill="' + c + '"' + (bg ? ' stroke="#1b140c" stroke-opacity="0.55" stroke-width="' + (w / 620).toFixed(2) + '"' : '') + ' opacity="' + op + '"/>';
    });
    html += '</svg></div>';
    html += '<div class="hp-mapctl">';
    html += '<button type="button" data-hp-zoom="in">＋</button>';
    html += '<button type="button" data-hp-zoom="out">－</button>';
    html += '<button type="button" data-hp-zoom="reset">↺</button>';
    html += '</div>';
    html += '<div class="hp-mobpick">';
    html += '<button type="button" class="hp-mobpick__all" data-hp-moball="1">전부 켜기</button>';
    html += '<button type="button" class="hp-mobpick__all" data-hp-moball="0">전부 끄기</button>';
    html += '</div>';
    html += '<div class="hp-legend">';
    var counts = {};
    M.spots.forEach(function (p) { counts[p[2]] = (counts[p[2]] || 0) + 1; });
    M.mobs.forEach(function (m, i) {
      var off = hidden[i] ? ' is-off' : '';
      var ico = m[2] ? '<img class="hp-legend__ico" src="./assets/mon/' + m[2] + '.webp" alt="" width="20" height="20" loading="lazy">' : '';
      var on = (focus === i) ? ' is-focus' : '';
      html += '<button type="button" class="hp-legend__item' + off + on + '" data-hp-focus="' + i + '">' +
        '<i class="hp-legend__dot" data-hp-mob="' + i + '" title="숨기기/보이기" style="background:' + COLORS[i % COLORS.length] + '"></i>' + ico + (m[1] || ('이름 미확인 (' + m[0] + ')')) +
        ' <em>(' + (counts[i] || 0) + ')</em>' + (off ? ' <b>· 끔</b>' : '') + '</button>';
    });
    html += '</div>';
    html += '<div data-hp-bar="1"></div>';
    html += '<p class="hp-zone__line"><b>몹 배치</b> — 구역 ' + M.areas.length + '곳 · 스폰 지점 ' + M.spots.length + '개 · 몹 ' + M.mobs.length + '종</p>';
    html += '<div class="hp-marea">';
    html += '<button type="button" class="hp-marea__b' + ((areaSel === undefined || areaSel === null) ? ' is-on' : '') + '" data-hp-marea="all">전체</button>';
    M.areas.forEach(function (a2, ai) {
      html += '<button type="button" class="hp-marea__b' + (areaSel === ai ? ' is-on' : '') + '" data-hp-marea="' + ai + '">구역 ' + (ai + 1) + '</button>';
    });
    html += '</div>';
    if (!noNotes) { html += zoneNotesBlock(stageNo); }
    html += '</div>';
    return html;
  }

  /* 안내문 — 단계 화면에서는 지도 블록 안에, 지역 상세에서는 종족 아이콘 아래에 붙습니다 (v781) */
  function zoneNotesBlock(stageNo) {
    var M = (window.YM_HUNT_MAP || {})[stageNo] || null;
    if (!M) { return ''; }
    var bg = mapBg(stageNo);
    var html = '';
    if (bg) {
      /* v802 (12/21): 좌표 변환이 추정인 지도(쥐 굴·뱀 굴·초보 굴)에서는 「원본 좌표 그대로」라고 쓰지 않고 추정임을 앞세웁니다 */
      html += '<p class="hp-zone__line">지도 배경 — ' + (bg.est
        ? '지도 그림에 배치 좌표를 얹었습니다. 이 지도 그림의 <b>좌표 변환은 추정</b>입니다. 실제 위치가 확인되면 바로 고칩니다.'
        : '클라 지도 그림(1024×1024)에 클라 배치 좌표를 그대로 얹었습니다. 구역 원·스폰 점 위치는 원본 좌표 그대로입니다.') + '</p>';
    } else if (mapPending(stageNo)) {
      html += '<p class="hp-zone__line hp-zone__line--unk">지도 배경 <b>미확인</b> — 이 단계가 쓰는 지도 그림은 확보했지만 좌표 변환값이 아직 확인되지 않아 배경 없이 좌표만 표시합니다.</p>';
    }
    var named = M.mobs.filter(function (m) { return m[1]; }).length;
    html += '<p class="hp-zone__line hp-zone__line--unk">좌표 출처 — 클라 배치 원본(UnityFS 번들 district 자산)에서 직접 뽑았습니다. 구역 원 반경·스폰 지점 좌표 그대로입니다.';
    if (named < M.mobs.length) {
      html += ' 몹 ' + M.mobs.length + '종 중 ' + named + '종만 이름표에 있고 나머지는 <b>이름 미확인</b>입니다.';
    }
    html += '</p>';
    return html;
  }
  function profitShell() {
    var html = '';
    html += '<section class="ds-sec ds-sec--hunt" id="hp-sec">';
    html += '<div class="ds-sec__head"><span class="ds-sec__num">1</span><h3>사냥터 수익 비교</h3><span class="ds-hint" id="hp-range-hint">' +
      (function () {
        var c0 = colsFor(state.base);
        return c0.length > 1 ? ('이면 ' + c0[0] + '~' + c0[c0.length - 1] + '단계') : ('이면 ' + state.base + '단계');
      })() + '</span></div>';
    html += '<div id="hp-body"></div>';
    html += '</section>';
    return html;
  }

  function mountProfit() {
    var page = document.getElementById('dosul-body');
    if (!page || document.getElementById('hp-wrap')) { return; }
    var wrap = document.createElement('div');
    wrap.id = 'hp-wrap';
    wrap.style.display = 'none';
    wrap.innerHTML = profitShell();
    page.appendChild(wrap);
    render();
  }

  function showProfit(on) {
    /* v822 — 모드 전환·섹션 격리는 YM_DOSUL_UI.setMode 와 CSS 한 곳에서 처리합니다.
       여기서는 다른 스크립트가 직접 부를 때만 자기 화면만 보이게 합니다. */
    if (on && window.YM_DOSUL_UI && window.YM_DOSUL_UI.setMode) { window.YM_DOSUL_UI.setMode('profit'); return; }
    var wrap = document.getElementById('hp-wrap');
    if (wrap) { wrap.style.display = on ? '' : 'none'; }
  }

  function addProfitButton() {
    var mode = document.querySelector('.ds-mode');
    if (!mode || mode.querySelector('[data-calc-mode="profit"]')) { return; }
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ds-mode__btn';
    b.setAttribute('role', 'tab');
    b.setAttribute('data-calc-mode', 'profit');
    b.innerHTML = '<b>사냥터 수익</b><em>' + (document.documentElement.classList.contains('ui2') ? '<span>이면 단계</span> <span>시간당 벌이</span>' : '이면 단계 · 시간당 벌이') + '</em>';
    mode.appendChild(b);
  }

  /* 도감 — 사냥터 드랍 카드 */
  /* 지금 열린 도감 창이 「이면 N단계」면 그 단계 번호 */
  function stageFromModal() {
    var card = document.querySelector('.codex-modal__card');
    if (!card || !D) { return 0; }
    var title = (card.querySelector('.codex-modal__title') || card).innerText || '';
    var m = title.match(/이면\s*(\d+)\s*단계/);
    if (m) {
      var n = parseInt(m[1], 10);
      if (n >= 1 && n <= 112) { return n; }
    }
    return 0;
  }

  function injectIntoModal() {
    if (!SHOW_ZONE_BLOCK) { return; }
    var card = document.querySelector('.codex-modal__card');
    if (!card || !D) { return; }
    var stageNo = stageFromModal();
    var box = card.querySelector('.hp-zone');
    if (!stageNo) { if (box) { box.parentNode.removeChild(box); } return; }
    if (box) { return; }
    state.stage = stageNo;
    var wrap = document.createElement('div');
    wrap.innerHTML = stageBlock(stageNo, { noNotes: true });
    var node = wrap.firstChild;
    mountZoneNode(card, node);
    var bar = node.querySelector('[data-hp-bar]');
    if (bar) { bar.innerHTML = stageBar(); }
    var noteSlot = card.querySelector('[data-zone-notes]');
    if (noteSlot) { noteSlot.innerHTML = zoneNotesBlock(stageNo); }
    bindMapPan(node, stageNo);
    /* 지도 위에 남아 클릭을 가로채는 몹 상세 오버레이 정리 */
    if (!state.mobModal) {
      var stray = document.querySelectorAll('.hp-mobm');
      for (var si = 0; si < stray.length; si++) { stray[si].parentNode.removeChild(stray[si]); }
    }
  }

  function ensure() {
    addProfitButton();
    mountProfit();
  }

  function boot() {
    D = window.YM_HUNT_PROFIT || null;
    for (var i = 1; i <= 112; i++) { if (!(state.perMin[i] > 0)) { state.perMin[i] = 60; } }
    ensure();
    var page = document.getElementById('dosul-body');
    if (page && window.MutationObserver) {
      new MutationObserver(function () { ensure(); }).observe(page, { childList: true });
    }
    /* 사냥터도감 단계 창이 열리면 지도를 붙입니다 */
    var codex = document.getElementById('screen-codex');
    if (codex && window.MutationObserver) {
      new MutationObserver(function () { injectIntoModal(); }).observe(codex, { childList: true, subtree: true });
    }
    injectIntoModal();
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) { return; }
      var bnav = t.closest('[data-hp-base]');
      if (bnav && !bnav.disabled) {
        var bn = parseInt(bnav.getAttribute('data-hp-base'), 10);
        if (bn >= 1 && bn <= 112) { state.base = bn; render(); }
        e.preventDefault();
        return;
      }
      var zm = t.closest('[data-hp-zoom]');
      if (zm) {
        var mode = zm.getAttribute('data-hp-zoom');
        var stg2 = state.stage;
        if (mode === 'reset') { state.mapZoom[stg2] = 1; state.mapPan[stg2] = { x: 0, z: 0 }; }
        else {
          var cur = state.mapZoom[stg2] || 1;
          cur = mode === 'in' ? Math.min(cur * 1.5, 8) : Math.max(cur / 1.5, 1);
          state.mapZoom[stg2] = cur;
        }
        refreshZone();
        e.preventDefault();
        return;
      }
      var ma = t.closest('[data-hp-marea]');
      if (ma) {
        var mv = ma.getAttribute('data-hp-marea');
        state.mapArea[state.stage] = (mv === 'all') ? null : parseInt(mv, 10);
        state.mapZoom[state.stage] = 1; state.mapPan[state.stage] = { x: 0, z: 0 };
        refreshZone();
        e.preventDefault();
        return;
      }
      var mst = t.closest('[data-hp-mstage]');
      if (mst && !mst.disabled) {
        var nn = parseInt(mst.getAttribute('data-hp-mstage'), 10);
        if (nn >= 1 && nn <= 112) { state.stage = nn; refreshZone(nn); }
        e.preventDefault();
        return;
      }
      var fc = t.closest('[data-hp-focus]');
      if (fc) {
        /* 몹 한 종류씩 따로 켜고 끕니다(4종이면 4개 각각) */
        var fi = parseInt(fc.getAttribute('data-hp-focus'), 10);
        var stgL = state.stage;
        var curL = state.hiddenMobs[stgL] || {};
        if (curL[fi]) { delete curL[fi]; } else { curL[fi] = 1; }
        state.hiddenMobs[stgL] = curL;
        state.mapFocus[stgL] = null;
        refreshZone();
        e.preventDefault();
        return;
      }
      if (t.closest('.hp-mobm__x') || (t.closest('[data-hp-mobm-close]') && !t.closest('.hp-mobm__card'))) {
        closeMobModal();
        e.preventDefault();
        return;
      }
      var foldRow = t.closest('[data-hp-fold]');
      if (foldRow) {
        var fk = foldRow.getAttribute('data-hp-fold');
        state.folds[fk] = !state.folds[fk];
        renderProfit();
        if (state.mobModal) { openMobModal(state.mobModal.name, state.mobModal.stage); }
        e.preventDefault();
        return;
      }
      var mstageBtn = t.closest('[data-hp-mobstage]');
      if (mstageBtn) {
        var ms2 = parseInt(mstageBtn.getAttribute('data-hp-mobstage'), 10);
        if (state.mobModal && ms2) { openMobModal(state.mobModal.name, ms2); }
        e.preventDefault();
        return;
      }
      var monRow = t.closest('.codex-mon');
      /* 사냥터도감의 지역 줄도 .codex-mon 을 씁니다 — 몹 줄이 아니면 몹 상세를 열지 않습니다 */
      if (monRow && (monRow.hasAttribute('data-zone-mon') || monRow.hasAttribute('data-treasure'))) { monRow = null; }
      if (monRow && monRow.querySelector('.codex-mon__name')) {
        openMobModal(monRow.querySelector('.codex-mon__name').textContent.trim());
        e.preventDefault();
        return;
      }
      var mb = t.closest('[data-hp-mob]');
      if (mb) {
        var mi = parseInt(mb.getAttribute('data-hp-mob'), 10);
        var stg = state.stage;
        var cur = state.hiddenMobs[stg] || {};
        if (cur[mi]) { delete cur[mi]; } else { cur[mi] = 1; }
        state.hiddenMobs[stg] = cur;
        refreshZone();
        e.preventDefault();
        return;
      }
      var mba = t.closest('[data-hp-moball]');
      if (mba) {
        var on = mba.getAttribute('data-hp-moball') === '1';
        var MM = (window.YM_HUNT_MAP || {})[state.stage] || null;
        var hid = {};
        if (!on && MM) { MM.mobs.forEach(function (x, i2) { hid[i2] = 1; }); }
        state.hiddenMobs[state.stage] = hid;
        refreshZone();
        e.preventDefault();
        return;
      }
      var tab = t.closest('[data-hp-tab]');
      if (tab) { state.tab = tab.getAttribute('data-hp-tab'); render(); e.preventDefault(); return; }
      var un = t.closest('[data-hp-unit]');
      if (un) { state.unit = un.getAttribute('data-hp-unit'); render(); e.preventDefault(); return; }
      var all = t.closest('[data-hp-pm-all]');
      if (all) {
        var mode = all.getAttribute('data-hp-pm-all');
        if (mode === '1') {
          var first = state.perMin[state.cols[0]] || 60;
          state.cols.forEach(function (c) { state.perMin[c] = first; });
        } else {
          state.cols.forEach(function (c) { state.perMin[c] = ''; });
        }
        render();
        e.preventDefault();
        return;
      }
      var st = t.closest('[data-hp-stage]');
      if (st && !st.disabled) {
        var n = parseInt(st.getAttribute('data-hp-stage'), 10);
        if (n >= 1 && n <= 112) { state.stage = n; refreshZone(n); }
        e.preventDefault();
        return;
      }
      /* v822 — 계산기 모드 버튼은 YM_DOSUL_UI(#dosul-body)가 한 곳에서 처리합니다 */
    }, true);
    document.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) { return; }
      var pm = t.getAttribute('data-hp-pm');
      if (pm) {
        var sn = parseInt(pm, 10);
        var v = parseFloat(t.value);
        state.perMin[sn] = v > 0 ? Math.min(600, v) : '';
        render();
        return;
      }
      if (t.getAttribute('data-hp-itempick')) {
        var id = parseInt(t.value, 10);
        if (id && state.itemPicks.indexOf(id) < 0) { state.itemPicks = state.itemPicks.concat([id]); }
        state.tab = 'item';
        render();
        return;
      }
      if (t.getAttribute('data-hp-base-in')) {
        var bv = parseInt(t.value, 10);
        if (bv >= 1 && bv <= 112) { state.base = bv; render(); }
        return;
      }
      if (t.getAttribute('data-hp-mstage-in') !== null && t.getAttribute('data-hp-mstage-in') !== undefined && t.getAttribute('data-hp-mstage-in') !== '') {
        var sv3 = parseInt(t.value, 10);
        if (sv3 >= 1 && sv3 <= 112) { state.stage = sv3; refreshZone(sv3); }
        return;
      }
      var k = t.getAttribute('data-hp');
      if (!k) { return; }
      if (k === 'stage') {
        var sv = parseInt(t.value, 10) || 1;
        state.base = Math.max(1, Math.min(112, sv));
        state.stage = state.base;
        refreshZone(state.base);
      }
    });
  }

  /* ---------------------------------------------------------
     v807 — 2D 자사 시뮬레이션 결과 아래 「사냥터 수익 · 드랍템」 카드용 공개 계산
     · 선택한 이면 단계 + 시뮬레이션 분당 처치 수(마리/분) → 시간당 엽전·단·드랍템 기대 개수
     · 확률·가정은 「사냥터 수익」 탭과 같습니다 (스팟 하나 혼자 · 1시간 10,800마리 상한 · 클라 가중치 ÷ 1억)
     --------------------------------------------------------- */
  function revenueFor(stageNo, perMin) {
    var DD = (typeof window !== 'undefined' && window.YM_HUNT_PROFIT) || D;
    if (!DD) { return null; }
    var st = null;
    var n = Number(stageNo);
    for (var i = 0; i < DD.stages.length; i++) { if (DD.stages[i].s === n) { st = DD.stages[i]; break; } }
    if (!st) { return null; }
    var pm = Math.max(0, Number(perMin) || 0);
    var rawHour = pm * 60;
    var perHour = Math.min(rawHour, SPOT_CAP_PER_HOUR);
    var coin = st.cur ? { lo: perHour * st.cur[0], hi: perHour * st.cur[1], unit: st.cur } : null;
    var danMap = {}, items = [];
    for (var k = 0; k < st.g.length; k++) {
      var gname = String(st.g[k][0]), w = st.g[k][1] || 0;
      var p = w / DROP_DEN;
      var list = (DD.groupItems && DD.groupItems[gname]) || [];
      var each = list.length ? p / list.length : 0;
      for (var j = 0; j < list.length; j++) {
        var it = list[j];
        var lo = it[2] === null || it[2] === undefined ? 1 : it[2];
        var hi = it[3] === null || it[3] === undefined ? lo : it[3];
        var mid = (lo + hi) / 2;
        var expHour = perHour * each * mid;
        if (it[0] >= 1040 && it[0] <= 1043) {
          danMap[it[0]] = { id: it[0], name: it[1], perHour: expHour, p: each, lo: lo, hi: hi };
        } else {
          items.push({ id: it[0], name: it[1], cls: catOf(it[0], it[1], gname), grade: itemGradeRank(it[0]),
            perHour: expHour, p: each, lo: lo, hi: hi, group: gname });
        }
      }
    }
    var dan = DAN_ROWS.map(function (d) { return danMap[d.id] || { id: d.id, name: d.label, perHour: 0, p: 0, lo: 1, hi: 1 }; });
    /* v860 — 2D 결과 「사냥터 수익」 상단 핵심 요약 4종 (준형 님 확정 12/22)
       · 초승달 곡옥 = 일반(Field_GrowthMaterial_DawnJade · 110000061) + 거래(Field_GrowthMaterial_DawnJade_Trade · 110000060) 두 묶음 합산
       · 금옥석 = Field_GrowthMaterial_GoldJade (110000051)
       · 전설 장비 도안 = Field_CraftMaterial_Recipe_Legendary 묶음 전체(11종) 합산 — 한 마리당 묶음 확률 = 가중치 ÷ 1억
       · 전설 장비 강화 비법서 = Field_GrowthMaterial_Equip_Legendary (110100041)
       · 낮은 단계에 묶음 자체가 없으면 drop:false → 화면에서는 그 칸을 아예 그리지 않음 (준형 님 지시 12/22) */
    var CORE_DEFS = [
      { key: 'dawnjade', id: 110000061, name: '초승달 곡옥', groups: ['Field_GrowthMaterial_DawnJade', 'Field_GrowthMaterial_DawnJade_Trade'] },
      { key: 'goldjade', id: 110000051, name: '금옥석', groups: ['Field_GrowthMaterial_GoldJade'] },
      { key: 'recipe', id: 100000561, name: '전설 장비 도안', groups: ['Field_CraftMaterial_Recipe_Legendary'] },
      { key: 'legendbook', id: 110100041, name: '전설 장비 강화 비법서', groups: ['Field_GrowthMaterial_Equip_Legendary'] }
    ];
    var gWeight = {};
    for (var q = 0; q < st.g.length; q++) { gWeight[String(st.g[q][0])] = (st.g[q][1] || 0); }
    var core = CORE_DEFS.map(function (c) {
      var w = 0, has = false, qty = 1;
      for (var z = 0; z < c.groups.length; z++) {
        var gn = c.groups[z];
        if (!Object.prototype.hasOwnProperty.call(gWeight, gn)) { continue; }
        has = true;
        w += gWeight[gn];
        var cl = (DD.groupItems && DD.groupItems[gn]) || [];
        if (cl.length) {
          var it0 = cl[0];
          var lo0 = it0[2] === null || it0[2] === undefined ? 1 : it0[2];
          var hi0 = it0[3] === null || it0[3] === undefined ? lo0 : it0[3];
          qty = (lo0 + hi0) / 2;   /* 한 번에 나오는 수량 lo~hi 평균 — 핵심 4종 묶음은 모두 1 */
        }
      }
      var cp = has ? w / DROP_DEN : 0;
      return { key: c.key, id: c.id, name: c.name, drop: has && w > 0, p: cp, perHour: perHour * cp * qty };
    });
    /* 같은 이름이 id만 달리해 두 번 들어 있는 품목(날카로운 송곳니 등)은 큰 쪽 한 줄만 — 사냥터 수익 탭과 같게 */
    var byName = {};
    for (var r = 0; r < items.length; r++) {
      var prev = byName[items[r].name];
      if (!prev || items[r].perHour > prev.perHour) { byName[items[r].name] = items[r]; }
    }
    items = Object.keys(byName).map(function (k) { return byName[k]; });
    items.sort(function (a, b) { return b.perHour - a.perHour; });
    return {
      stage: st.s, zone: zoneName(st.s), power: stagePower(st.s), spots: st.spots || 0, mobs: st.mobs || [],
      perMin: pm, perHour: perHour, rawPerHour: rawHour, capped: rawHour > SPOT_CAP_PER_HOUR,
      coin: coin, dan: dan, core: core, items: items
    };
  }
  if (typeof window !== 'undefined') {
    window.YM_HUNT_PROFIT_API = { revenue: revenueFor, stageOf: stageOf, zoneName: zoneName, stagePower: stagePower,
    /* v895 (준형님 12/23): 도감 사냥터 드랍표를 수익계산기와 같은 순서·크기로 보여 주려고 드랍 줄을 넘겨줍니다. */
    dropRows: function (stageNo) {
      return dropRows(stageNo).map(function (r) {
        return { n: r.name, c: r.cls, p: r.p, lo: r.lo, hi: r.hi,
          ico: (window.YM_ITEM_ICON || {})[r.id] || null, fold: r.fold || null };
      });
    } };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

/* ============================================================================
   v988 — 도술도감 2D 허수아비 미리보기: 미니앱 「도술 연출 시뮬레이터」 56종 전용 이펙트 이식
   · 원본(읽기 전용): mini-apps/dosul-sim-preview/index.html — 영상 실측 타임라인 + DRAW 56탭(8그룹)
   · html.ui2(개편 미리보기) 전용 — 일반 문파원 화면(html.ui2 OFF)에서는 has/draw 모두 즉시 null(이펙트 로직 미실행)
   · 캐릭터(시트 B안 20모션·기존 도령)·타격 숫자·타수 스냅(tm)·시트 B안 재생 속도는 js/dosul2d.js 그대로 두고
     미니앱의 이펙트 함수(DRAW·헬퍼·팔레트·연출 타임라인)만 이식합니다.
   · 좌표: 미니앱 무대(전방 f·좌우 l, 1=1m) → 연못 도술도감(위=허수아비·아래=시전자)
       - 방향: 미니앱이 겨누는 방향(DIR) → 위(0,-1) · ATK_ANG = -π/2
       - 위치: 극좌표 워프(미니앱 허수아비 자리 → 연못 허수아비 자리, 앵커 사이 각·거리 보간)
       - 크기: 캐릭터 키 비율 — ks = H_연못(1.95m × 시트 B안 1.12) / H_미니앱(1.355U)
       - 바닥 도형: 연못 미리보기는 정투영 → W.PY = 1 (원)
   · 시각: 미니앱 타수 시각(tier.hits.at)을 연못 타수 시각(plan.hits.t · tm)에 앵커로 맞춘 구간 선형 워프
   · 레이어: DRAW 호출 순서의 첫 drawHero/drawAllDummies/drawDummyIdx 경계 앞=뒤(허수아비·주인공 아래) / 뒤=앞
   · 넉백(밀쳐내는 화살·방패 밀기·전투의 함성): drawDummyIdx 의 kb → 연못 허수아비 px·py(월드 m)로 실제 이동
   · API: window.YM_DOSUL_VFX = { ok, ui2(), ids(), has(id), draw(opt), meta(id, six), _err(), _map() }
   ========================================================================== */
(function () {
  'use strict';
  var docEl = (typeof document !== 'undefined') ? document.documentElement : null;
  function ui2on() { return !!(docEl && docEl.classList && docEl.classList.contains('ui2')); }

  /* ======================= utils (미니앱 원문) ======================= */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, k) => a + (b - a) * k;
const prog = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const eout = k => 1 - Math.pow(1 - k, 3);
const h1 = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function hexToRgb(h) {
  if (h.slice(0, 3) === 'rgb') { const m = h.match(/[\d.]+/g) || [0, 0, 0]; return [+m[0], +m[1], +m[2]]; }
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map(x => x + x).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function rgba(hex, a) { const [r, g, b] = hexToRgb(hex); return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; }
function mix(hexA, hexB, k) {
  const a = hexToRgb(hexA), b = hexToRgb(hexB);
  return 'rgb(' + Math.round(lerp(a[0], b[0], k)) + ',' + Math.round(lerp(a[1], b[1], k)) + ',' + Math.round(lerp(a[2], b[2], k)) + ')';
}
function rr(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

  /* ======================= 미니앱 56탭 데이터(축약: 티어별 총 길이·타수 시각·비트) ======================= */
  var SKILLS = [{"id":"jjirgi","name":"찌르기","cat":"jeol","tiers":[{"label":"0돌","total":0.45,"hits":[{"at":0.06,"hold":0.02},{"at":0.18,"hold":0.03}],"beats":[]}]},{"id":"yeonsok","name":"연속 찌르기","cat":"jeol","tiers":[{"label":"0돌","total":0.4,"hits":[{"at":0.04,"hold":0.02},{"at":0.12,"hold":0.03}],"beats":[]}]},{"id":"yakjeom","name":"약점 베기","cat":"jeol","tiers":[{"label":"0돌","total":0.62,"hits":[{"at":0.26,"hold":0.02},{"at":0.34,"hold":0.03},{"at":0.42,"hold":0.03}],"beats":[]}]},{"id":"samdan","name":"삼단 찌르기","cat":"jeol","tiers":[{"label":"0돌","total":0.7,"hits":[{"at":0.16,"hold":0.02},{"at":0.28,"hold":0.02},{"at":0.48,"hold":0.04}],"beats":[]}]},{"id":"naeryeo","name":"내려찍기","cat":"jeol","tiers":[{"label":"0돌","total":0.46,"hits":[{"at":0.13,"hold":0.04}],"beats":[{"at":0.08,"shake":3}]}]},{"id":"giseup","name":"기습","cat":"jeol","tiers":[{"label":"0돌","total":0.74,"hits":[{"at":0.4,"hold":0.05}],"beats":[{"at":0.06,"shake":3},{"at":0.2,"shake":2}]}]},{"id":"hwanyeong","name":"환영 참격","cat":"jeol","tiers":[{"label":"0돌","total":1.2,"hits":[{"at":0.24,"hold":0.015},{"at":0.345,"hold":0.015},{"at":0.45,"hold":0.015},{"at":0.555,"hold":0.015},{"at":0.66,"hold":0.015},{"at":0.765,"hold":0.015},{"at":0.87,"hold":0.015}],"beats":[{"at":0.21,"shake":4.5}]}]},{"id":"simjang","name":"심장 절단","cat":"jeol","tiers":[{"label":"0돌","total":0.78,"hits":[{"at":0.2,"hold":0.02},{"at":0.28,"hold":0.02},{"at":0.38,"hold":0.04}],"beats":[]}]},{"id":"eunsin","name":"은신","cat":"jeol","tiers":[{"label":"0돌","total":1,"hits":[{"at":0.42,"hold":0}],"beats":[{"at":0.34,"shake":2.2}]},{"label":"6돌","total":1.9,"hits":[{"at":1.52,"hold":0}],"beats":[{"at":1.4,"shake":3.5}]}]},{"id":"amsup","name":"암습","cat":"jeol","tiers":[{"label":"0돌","total":1.3,"hits":[{"at":0.32,"hold":0.025},{"at":0.44,"hold":0.025},{"at":0.56,"hold":0.025},{"at":0.68,"hold":0.06}],"beats":[]}]},{"id":"mukjikhan","name":"묵직한 주먹","cat":"yeon","tiers":[{"label":"0돌","total":0.7,"hits":[{"at":0.05,"hold":0.04},{"at":0.22,"hold":0.06}],"beats":[]}]},{"id":"pokju","name":"폭주","cat":"yeon","tiers":[{"label":"0돌","total":3.25,"hits":[{"at":0.42,"hold":0.025},{"at":0.55,"hold":0.025},{"at":0.68,"hold":0.025},{"at":0.81,"hold":0.025},{"at":0.94,"hold":0.025},{"at":1.07,"hold":0.025},{"at":1.2,"hold":0.025},{"at":1.33,"hold":0.025},{"at":1.46,"hold":0.025},{"at":1.59,"hold":0.025},{"at":2.12,"hold":0.1}],"beats":[]}]},{"id":"daegum","name":"대검 강타","cat":"gang","tiers":[{"label":"0돌","total":1.35,"hits":[{"at":0.48,"hold":0.04},{"at":0.7,"hold":0.07}],"beats":[]},{"label":"6돌","total":1.75,"hits":[{"at":0.55,"hold":0.05},{"at":0.82,"hold":0.09}],"beats":[]}]},{"id":"jipjung","name":"집중 연타","cat":"yeon","tiers":[{"label":"0돌","total":1.1,"hits":[{"at":0.1,"hold":0.015},{"at":0.18,"hold":0.015},{"at":0.23,"hold":0.015},{"at":0.3,"hold":0.015},{"at":0.36,"hold":0.015},{"at":0.8,"hold":0.12}],"beats":[{"at":0.64,"shake":2.5}]},{"label":"6돌","total":1.45,"hits":[{"at":0.27,"hold":0.015},{"at":0.38,"hold":0.015},{"at":0.45,"hold":0.015},{"at":0.51,"hold":0.015},{"at":0.56,"hold":0.015},{"at":1.02,"hold":0.12}],"beats":[{"at":0.86,"shake":3.4}]}]},{"id":"nanta","name":"난타","cat":"yeon","tiers":[{"label":"0돌","total":2.2,"hits":[{"at":0.3,"hold":0.012},{"at":0.4,"hold":0.012},{"at":0.5,"hold":0.012},{"at":0.6,"hold":0.012},{"at":0.7,"hold":0.012},{"at":0.8,"hold":0.012},{"at":0.9,"hold":0.012},{"at":1,"hold":0.012},{"at":1.1,"hold":0.012},{"at":1.2,"hold":0.012},{"at":1.3,"hold":0.012},{"at":1.96,"hold":0.05},{"at":2,"hold":0.015},{"at":2.04,"hold":0.015}],"beats":[{"at":1.52,"shake":3}]},{"label":"6돌","total":2.8,"hits":[{"at":0.155,"hold":0.012},{"at":0.255,"hold":0.012},{"at":0.355,"hold":0.012},{"at":0.455,"hold":0.012},{"at":0.555,"hold":0.012},{"at":0.655,"hold":0.012},{"at":0.755,"hold":0.012},{"at":0.855,"hold":0.012},{"at":0.955,"hold":0.012},{"at":1.055,"hold":0.012},{"at":1.155,"hold":0.012},{"at":1.53,"hold":0.05},{"at":1.78,"hold":0.012},{"at":1.83,"hold":0.012},{"at":1.88,"hold":0.012},{"at":1.93,"hold":0.012},{"at":1.98,"hold":0.012}],"beats":[{"at":2.45,"shake":16}]}]},{"id":"jumeok","name":"주먹 지르기","cat":"yeon","tiers":[{"label":"0돌","total":0.5,"hits":[{"at":0.15,"hold":0.02},{"at":0.2,"hold":0.02},{"at":0.275,"hold":0.02},{"at":0.375,"hold":0.03}],"beats":[]}]},{"id":"hwidul","name":"휘둘러 내려치기","cat":"yeon","tiers":[{"label":"0돌","total":0.42,"hits":[{"at":0.05,"hold":0.02},{"at":0.122,"hold":0.02},{"at":0.3,"hold":0.03}],"beats":[]}]},{"id":"yeonswae","name":"연쇄 타격","cat":"yeon","tiers":[{"label":"0돌","total":0.55,"hits":[{"at":0.07,"hold":0.02},{"at":0.12,"hold":0.02},{"at":0.245,"hold":0.02},{"at":0.32,"hold":0.02},{"at":0.45,"hold":0.04}],"beats":[]}]},{"id":"hoejeon","name":"회전 난격","cat":"yeon","tiers":[{"label":"0돌","total":1.45,"hits":[{"at":0.05,"hold":0.015},{"at":0.17,"hold":0.015},{"at":0.27,"hold":0.015},{"at":0.37,"hold":0.015},{"at":0.48,"hold":0.015},{"at":0.6,"hold":0.015},{"at":1.25,"hold":0.08}],"beats":[{"at":1.18,"shake":4}]}]},{"id":"cheonbeol","name":"천벌","cat":"gang","tiers":[{"label":"0돌","total":1.85,"hits":[{"at":1.03,"hold":0.14}],"beats":[{"at":0.12,"shake":3},{"at":0.98,"shake":4}]}]},{"id":"ilpil","name":"일필휘지","cat":"cheok","tiers":[{"label":"0돌","total":1.65,"hits":[{"at":0.26,"hold":0.04},{"at":0.34,"hold":0.04},{"at":0.73,"hold":0.03},{"at":1.21,"hold":0.08}],"beats":[]}]},{"id":"mokyeong","name":"묵영점정","cat":"cheok","tiers":[{"label":"0돌","total":1.5,"hits":[{"at":0.02,"hold":0.02},{"at":0.145,"hold":0.02},{"at":0.245,"hold":0.02},{"at":0.345,"hold":0.02},{"at":0.445,"hold":0.02},{"at":0.545,"hold":0.03},{"at":0.945,"hold":0.1}],"beats":[{"at":0.84,"shake":3}]},{"label":"6돌","total":1.6,"hits":[{"at":0.17,"hold":0.02},{"at":0.295,"hold":0.02},{"at":0.395,"hold":0.02},{"at":0.495,"hold":0.02},{"at":0.595,"hold":0.02},{"at":0.695,"hold":0.03},{"at":1.05,"hold":0.12}],"beats":[{"at":0.93,"shake":3.5}]}]},{"id":"yongsa","name":"용사비등","cat":"cheok","tiers":[{"label":"0돌","total":1.15,"hits":[{"at":0.3,"hold":0.08}],"beats":[{"at":0.2,"shake":3}]},{"label":"6돌","total":1.25,"hits":[{"at":0.35,"hold":0.05},{"at":0.45,"hold":0.02}],"beats":[{"at":0.25,"shake":3}]}]},{"id":"meokbegi","name":"먹 베기","cat":"cheok","tiers":[{"label":"0돌","total":0.7,"hits":[{"at":0.18,"hold":0.04},{"at":0.26,"hold":0.05}],"beats":[]}]},{"id":"sammuk","name":"삼묵법","cat":"cheok","tiers":[{"label":"0돌","total":1.5,"hits":[{"at":0.15,"hold":0.02},{"at":0.45,"hold":0.02},{"at":0.825,"hold":0.02},{"at":0.925,"hold":0.1}],"beats":[{"at":0.74,"shake":3}]}]},{"id":"musubul","name":"무수불축","cat":"cheok","tiers":[{"label":"0돌","total":1.1,"hits":[{"at":0.245,"hold":0.02},{"at":0.345,"hold":0.02},{"at":0.395,"hold":0.02},{"at":0.545,"hold":0.02},{"at":0.645,"hold":0.02},{"at":0.87,"hold":0.06}],"beats":[{"at":0.22,"shake":2.5}]}]},{"id":"pilryeok","name":"필력종횡","cat":"cheok","tiers":[{"label":"0돌","total":0.9,"hits":[{"at":0.33,"hold":0.04},{"at":0.64,"hold":0.06}],"beats":[]}]},{"id":"jeongjojun","name":"정조준","cat":"jeogyeok","tiers":[{"label":"0돌","total":1.6,"hits":[{"at":0.73,"hold":0.1}],"beats":[{"at":0.52,"shake":5}]}]},{"id":"hwangcheon","name":"황천의 부름","cat":"jusul","tiers":[{"label":"0돌","total":8.2,"hits":[{"at":1.05,"hold":0.02},{"at":2.05,"hold":0.02},{"at":3.05,"hold":0.02},{"at":4.05,"hold":0.02},{"at":5.05,"hold":0.02},{"at":6.05,"hold":0.02},{"at":7.05,"hold":0.02}],"beats":[]},{"label":"6돌","total":8.5,"hits":[{"at":1.1,"hold":0.02},{"at":2.1,"hold":0.02},{"at":3.1,"hold":0.02},{"at":4.1,"hold":0.02},{"at":5.1,"hold":0.02},{"at":6.1,"hold":0.02},{"at":7.1,"hold":0.02}],"beats":[]}]},{"id":"ggul","name":"꿰뚫는 저격","cat":"jeogyeok","tiers":[{"label":"0돌","total":1.05,"hits":[{"at":0.44,"hold":0},{"at":0.62,"hold":0}],"beats":[{"at":0.37,"shake":2.4}]},{"label":"6돌","total":1.75,"hits":[{"at":0.44,"hold":0},{"at":0.68,"hold":0},{"at":0.76,"hold":0}],"beats":[{"at":0.36,"shake":2.8}]}]},{"id":"sagyek","name":"사격","cat":"jeogyeok","tiers":[{"label":"0돌","total":0.58,"hits":[{"at":0.325,"hold":0}],"beats":[{"at":0.13,"shake":2}]}]},{"id":"ijung","name":"이중 사격","cat":"jeogyeok","tiers":[{"label":"0돌","total":0.62,"hits":[{"at":0.325,"hold":0},{"at":0.45,"hold":0}],"beats":[{"at":0.125,"shake":2}]}]},{"id":"bandong","name":"반동 사격","cat":"jeogyeok","tiers":[{"label":"0돌","total":0.9,"hits":[{"at":0.3,"hold":0}],"beats":[{"at":0.1,"shake":3}]}]},{"id":"milcheo","name":"밀쳐내는 화살","cat":"jeogyeok","tiers":[{"label":"0돌","total":0.68,"hits":[{"at":0.35,"hold":0}],"beats":[{"at":0.15,"shake":2.4}]}]},{"id":"soenoe","name":"쇠뇌 사격","cat":"jeogyeok","tiers":[{"label":"0돌","total":0.6,"hits":[{"at":0.375,"hold":0}],"beats":[{"at":0.13,"shake":2}]}]},{"id":"jipsagyeok","name":"집중 사격","cat":"jeogyeok","tiers":[{"label":"0돌","total":0.7,"hits":[{"at":0.45,"hold":0}],"beats":[{"at":0.25,"shake":2.4}]}]},{"id":"sswaegi","name":"쐐기 화살","cat":"jeogyeok","tiers":[{"label":"0돌","total":0.72,"hits":[{"at":0.575,"hold":0}],"beats":[{"at":0.425,"shake":2.6}]}]},{"id":"iljeom","name":"일점 저격","cat":"jeogyeok","tiers":[{"label":"0돌","total":1.4,"hits":[{"at":1.17,"hold":0}],"beats":[{"at":0.3,"shake":1.2},{"at":0.65,"shake":1.6},{"at":1,"shake":3.2}]}]},{"id":"pokbal","name":"폭발하는 화살","cat":"jeogyeok","tiers":[{"label":"0돌","total":1.3,"hits":[{"at":0.48,"hold":0},{"at":0.63,"hold":0},{"at":0.68,"hold":0}],"beats":[{"at":0.28,"shake":2.4}]}]},{"id":"chigi","name":"방패 치기","cat":"gangin","tiers":[{"label":"0돌","total":0.45,"hits":[{"at":0.05,"hold":0.02}],"beats":[{"at":0,"shake":1.4}]}]},{"id":"milgi","name":"방패 밀기","cat":"gangin","tiers":[{"label":"0돌","total":0.75,"hits":[{"at":0.03,"hold":0.02}],"beats":[{"at":0,"shake":1.5}]}]},{"id":"chongpa","name":"방패 충격파","cat":"gangin","tiers":[{"label":"0돌","total":0.85,"hits":[{"at":0.03,"hold":0.03}],"beats":[{"at":0,"shake":2.2}]}]},{"id":"uiji","name":"강인한 의지","cat":"gangin","tiers":[{"label":"0돌","total":0.8,"hits":[{"at":0.03,"hold":0.03}],"beats":[{"at":0,"shake":2}]}]},{"id":"tuham","name":"전투의 함성 0돌","cat":"gangin","tiers":[{"label":"0돌","total":0.85,"hits":[{"at":0.05,"hold":0.03}],"beats":[{"at":0,"shake":1.8}]}]},{"id":"tuham6","name":"전투의 함성 6돌","cat":"gangin","tiers":[{"label":"6돌","total":1,"hits":[{"at":0.25,"hold":0.03}],"beats":[{"at":0,"shake":1.6}]}]},{"id":"paene","name":"방패 내려찍기","cat":"gangin","tiers":[{"label":"0돌","total":0.95,"hits":[{"at":0.03,"hold":0.03}],"beats":[{"at":0,"shake":1.6}]}]},{"id":"panak","name":"방패 낙하","cat":"gangin","tiers":[{"label":"0돌","total":1.7,"hits":[{"at":0.52,"hold":0.12}],"beats":[{"at":0,"shake":1.8},{"at":0.52,"shake":6}]}]},{"id":"hwansang","name":"환상술","cat":"giman","tiers":[{"label":"0돌","total":2.5,"hits":[{"at":0.45,"hold":0.012},{"at":0.58,"hold":0.012},{"at":0.71,"hold":0.012},{"at":0.84,"hold":0.012},{"at":0.97,"hold":0.012},{"at":1.1,"hold":0.012},{"at":1.27,"hold":0.06}],"beats":[{"at":0,"shake":1.6},{"at":1.27,"shake":5}]}]},{"id":"hwansang6","name":"환상술 6돌","cat":"giman","tiers":[{"label":"6돌","total":2.9,"hits":[{"at":0.62,"hold":0.015},{"at":0.86,"hold":0.015},{"at":1.1,"hold":0.015},{"at":1.34,"hold":0.015},{"at":1.58,"hold":0.015},{"at":1.82,"hold":0.015},{"at":2.03,"hold":0.08}],"beats":[{"at":0,"shake":1.6},{"at":0.57,"shake":6.5},{"at":2.03,"shake":5}]}]},{"id":"seulbe","name":"슬쩍 베기","cat":"giman","tiers":[{"label":"0돌","total":0.95,"hits":[{"at":0.23,"hold":0.03}],"beats":[{"at":0,"shake":1.4}]}]},{"id":"eojireom","name":"어지럼 유발","cat":"giman","tiers":[{"label":"0돌","total":1,"hits":[{"at":0.27,"hold":0.03}],"beats":[{"at":0,"shake":1.4}]}]},{"id":"gwanggi","name":"광기의 칼놀림","cat":"giman","tiers":[{"label":"0돌","total":0.95,"hits":[{"at":0.3,"hold":0.012},{"at":0.45,"hold":0.012},{"at":0.6,"hold":0.012}],"beats":[{"at":0,"shake":1.4}]}]},{"id":"sotta","name":"솟아오르는 창","cat":"giman","tiers":[{"label":"0돌","total":1.45,"hits":[{"at":0.2,"hold":0.05}],"beats":[{"at":0,"shake":1.6}]}]},{"id":"gyeolgye","name":"공간 결계","cat":"giman","tiers":[{"label":"0돌","total":3.45,"hits":[{"at":0.2,"hold":0.02},{"at":0.95,"hold":0.02},{"at":1.7,"hold":0.02},{"at":2.45,"hold":0.02}],"beats":[{"at":0,"shake":1.6},{"at":0.2,"shake":5.5}]}]},{"id":"ganpa","name":"간파의 눈","cat":"giman","tiers":[{"label":"0돌","total":3,"hits":[],"beats":[{"at":0,"shake":1},{"at":0.13,"shake":2}]}]},{"id":"kalnal","name":"회전하는 칼날","cat":"giman","tiers":[{"label":"0돌","total":3.75,"hits":[{"at":0.4,"hold":0.008},{"at":0.635,"hold":0.008},{"at":0.87,"hold":0.008},{"at":1.105,"hold":0.008},{"at":1.34,"hold":0.008},{"at":1.575,"hold":0.008},{"at":1.81,"hold":0.008},{"at":2.045,"hold":0.008},{"at":2.28,"hold":0.008},{"at":2.515,"hold":0.008},{"at":2.75,"hold":0.008},{"at":2.985,"hold":0.008},{"at":3.22,"hold":0.008},{"at":3.455,"hold":0.008}],"beats":[{"at":0,"shake":1.8},{"at":0.4,"shake":4.5}]}]}];
  var BYID = {};
  SKILLS.forEach(function (s) { BYID[s.id] = s; });

  /* ======================= stage geometry (미니앱 원문 + v988 어댑터 치환) ======================= */
/* ======================= stage geometry ======================= */
/* v988 어댑터 — 미니앱 무대(전방 f·좌우 l)를 연못 도술도감(위=허수아비·아래=시전자)으로 회전 */
const P = [0, 0];
const DIR = [0, -1];     /* 전방 = 화면 위 */
const PERP = [1, 0];     /* 좌우 = 화면 오른쪽 */
const wpt = (f, l) => [P[0] + DIR[0] * f + PERP[0] * l, P[1] + DIR[1] * f + PERP[1] * l];
const DUM = {
  jjirgi: [wpt(1.7, 0)],
  yeonsok: [wpt(1.7, 0)],
  yakjeom: [wpt(1.7, 0)],
  samdan: [wpt(1.7, 0)],
  naeryeo: [wpt(1.7, 0)],
  giseup: [wpt(7.0, 0)],
  hwanyeong: [wpt(1.7, 0)],
  simjang: [wpt(1.7, 0)],
  eunsin: [wpt(1.7, 0)],
  amsup: [wpt(1.7, 0)],
  mukjikhan: [wpt(1.7, 0)],
  pokju: [wpt(1.6, -1.7), wpt(2.2, 0.15), wpt(1.6, 1.7)],
  daegum: [wpt(2.2, -1.2), wpt(3.7, 0.95), wpt(5.3, -0.25)],
  jipjung: [wpt(1.7, 0)],
  nanta: [wpt(1.6, -1.15), wpt(2.3, 0.05), wpt(1.75, 1.25)],
  jumeok: [wpt(1.7, 0)],
  hwidul: [wpt(1.7, 0)],
  yeonswae: [wpt(1.8, 0)],
  hoejeon: [wpt(1.3, -1.0), wpt(1.72, -0.05), wpt(1.0, 1.15)],
  cheonbeol: [wpt(1.7, -1.5), wpt(3.2, -1.0), wpt(2.3, 0.7)],
  ilpil: [wpt(1.7, 0)],
  mokyeong: [wpt(1.7, 0)],
  yongsa: [wpt(2.0, 0)],
  meokbegi: [wpt(1.7, 0)],
  sammuk: [wpt(1.7, 0)],
  musubul: [wpt(1.7, 0)],
  pilryeok: [wpt(1.7, 0)],
  jeongjojun: [wpt(9.0, 0)],
  hwangcheon: [wpt(2.6, -1.2), wpt(3.8, -0.2), wpt(3.0, 1.3)],
  ggul: [wpt(8.0, 0), wpt(7.6, -1.4), wpt(6.0, 1.4)],
  sagyek: [wpt(8.0, 0)],
  ijung: [wpt(8.0, 0)],
  bandong: [wpt(8.0, 0)],
  milcheo: [wpt(8.0, 0)],
  soenoe: [wpt(8.0, 0)],
  jipsagyeok: [wpt(8.0, 0)],
  sswaegi: [wpt(8.0, 0)],
  iljeom: [wpt(8.0, 0)],
  pokbal: [wpt(8.0, 0)],
  chigi: [wpt(1.7, 0)],
  milgi: [wpt(1.7, 0)],
  chongpa: [wpt(1.4, -0.45), wpt(2.3, -1.25), wpt(2.5, 0.35)],
  uiji: [wpt(1.4, -0.45), wpt(2.3, -1.25), wpt(2.5, 0.35)],
  tuham: [wpt(1.7, -0.7), wpt(2.4, -1.2), wpt(2.2, 0.25)],
  tuham6: [wpt(1.7, -0.7), wpt(2.4, -1.2), wpt(2.2, 0.25)],
  paene: [wpt(1.4, -0.45), wpt(2.3, -1.25), wpt(2.5, 0.35)],
  panak: [wpt(1.7, -0.7), wpt(2.4, -1.2), wpt(2.2, 0.25)],
  hwansang: [wpt(1.9, -1.0), wpt(2.95, -1.1), wpt(2.45, 0.4)],
  hwansang6: [wpt(1.9, -1.0), wpt(2.95, -1.1), wpt(2.45, 0.4)],
  seulbe: [wpt(2.2, -0.15)],
  eojireom: [wpt(1.9, -1.0), wpt(2.95, -1.1), wpt(2.45, 0.4)],
  gwanggi: [wpt(1.9, -1.0), wpt(2.95, -1.1), wpt(2.45, 0.4)],
  sotta: [wpt(1.9, -1.0), wpt(2.95, -1.1), wpt(2.45, 0.4)],
  gyeolgye: [wpt(1.9, -1.0), wpt(2.95, -1.1), wpt(2.45, 0.4)],
  ganpa: [],
  kalnal: [wpt(1.05, -0.55), wpt(1.35, 0.35), wpt(0.75, 0.55)]
};
const WARD_C = wpt(3.2, 0.0);          /* 황천의 부름 늪 중심 */
const SMASH_C = wpt(2.4, -0.6);         /* 천벌 강타 중심 (허수아비 3명 무리의 중심) */
const PANAK_C = wpt(1.1, -0.15);        /* 방패 낙하 조준 원 중심 */
const GIM_C = wpt(2.35, -0.55);         /* 기만 장판·허수아비 무리 중심 */

const W = { W: 390, H: 380, U: 30, UY: 30, ppm: 30, CX: 195, CY: 220, PY: 1, dpr: 1 };   /* v988: 필드는 draw 마다 연못 캔버스 값으로 채움 · PY=1(정투영) */
const ATK_ANG = -Math.PI / 2;   /* v988: 허수아비(위)를 향한 각 */
function sp(xy) {
  /* v988 어댑터: 미니앱 무대 좌표 [좌우 l, -전방 f] → 연못 화면 px (VFX.map 극좌표 워프) */
  const w = VFX.map.pt(-xy[1], xy[0]);
  return [VFX.ox + w.x * VFX.V, VFX.oy + w.y * VFX.V];
}


/* palettes sampled from the video frames */
const PALV = {
  vortex: { glow: '#c8aefb', mid: '#6048ac', bright: '#e9dcff' },
  slash: { glow: '#8f6cff', mid: '#b79cff', core: '#f0dbfd' },
  star: { core: '#f3e7fe', mid: '#a987ff', ray: '#cdb5ff', rays: 12, seed: 3 }
};
const PALA = {
  slash: { glow: '#6d45d8', mid: '#a987ff', core: '#e9dcff' },
  x: { glow: '#6d45d8', mid: '#b490ff', core: '#e2cfff' },
  star: { core: '#f3e7fe', mid: '#a987ff', ray: '#cdb5ff', rays: 16, seed: 5.5 }
};
const PALM = { burst: { core: '#fff1de', mid: '#ff7a2a', ray: '#ffb27a', rays: 10, seed: 9 } };
const PALP = { punch: { core: '#fff3d6', mid: '#ff9a3a', ray: '#ffd08a', rays: 8, seed: 17 } };
const PALG = {
  slash: { glow: '#d19a2a', mid: '#ffd76a', core: '#fff6d8' },
  fan: { core: '#fffbe6', mid: '#ffd76a', edge: '#c9911f', glow: '#ffb347', seed: 23 }
};
const PALG6 = {
  slash: { glow: '#b33d1e', mid: '#ffb347', core: '#fff2c0' },
  fan: { core: '#fff0c4', mid: '#ff7a2e', edge: '#9e180c', glow: '#e03a14', seed: 41 }
};
/* ---- 2회차 팔레트 (영상 프레임 색 추출) ---- */
const PAL_JIP = {
  arc: { glow: '#c23a2a', mid: '#ff8a4a', core: '#ffe6c8' },
  punch: { core: '#fff1de', mid: '#ff7a2a', ray: '#ffb27a', rays: 10, seed: 31 },
  big: { core: '#fff8e6', mid: '#ffb347', ray: '#ffd08a', rays: 16, seed: 37 },
  crimson: { glow: '#c0281a', mid: '#ff5a2a', core: '#ffe0b0' }
};
const PAL_JIP6 = {
  vortex: { glow: '#c8aefb', mid: '#6048ac', bright: '#f0e0ff' },
  arc: { glow: '#7c4fd8', mid: '#c884ff', core: '#fff0ff' },
  punch: { core: '#fff4ff', mid: '#a45cff', ray: '#e2c8ff', rays: 12, seed: 47 },
  big: { core: '#ffffff', mid: '#c884ff', ray: '#ffd0a0', rays: 16, seed: 53 },
  crimson: { glow: '#7c4fd8', mid: '#d9a0ff', core: '#fff0ff' }
};
const PAL_CHB = {
  big: { core: '#fffdf0', mid: '#ffd76a', ray: '#fff3c4', rays: 20, seed: 59 },
  arc: { glow: '#b88b2a', mid: '#ffd76a', core: '#fff8e0' }
};
const PAL_ILP = {
  cres: { glow: '#c9911f', mid: '#ffd76a', core: '#fffbe6' },
  thin: { glow: '#c9911f', mid: '#ffe08a', core: '#ffffff' },
  star: { core: '#fffbe6', mid: '#ffd76a', ray: '#ffe9a8', rays: 12, seed: 67 },
  gold: { glow: '#c9911f', mid: '#ffd76a', core: '#fffbe6', seed: 71 },
  ink: { glow: '#3a3226', mid: '#1a140e', core: '#8a7a5a', seed: 73 }
};
const PAL_JEONG = {
  beam: { glow: '#3aa02a', mid: '#7ee04a', core: '#f2ffe0' },
  spark: { core: '#f6ffe8', mid: '#7ee04a', ray: '#b7f07a', rays: 10, seed: 79 },
  burst: { core: '#f6ffe8', mid: '#7ee04a', ray: '#c9f79a', rays: 16, seed: 83 }
};
const PAL_HWANG = {
  tick: { core: '#fff3dc', mid: '#ff7a3a', ray: '#ffd07a', rays: 8, seed: 89 }
};

const PAL_JEOL = {
  thrust: { glow: '#6d45d8', mid: '#b79cff', core: '#f8f2ff' },
  star: { core: '#ffffff', mid: '#b490ff', ray: '#e2d4ff', rays: 12, seed: 101 },
  starBig: { core: '#ffffff', mid: '#c4a6ff', ray: '#f0e6ff', rays: 16, seed: 107 },
  slash: { glow: '#5b34c8', mid: '#a987ff', core: '#f3eaff' },
  sweep: { glow: '#3f229c', mid: '#7a52e0', core: '#efe4ff' },
  sweep2: { glow: '#4b2bb0', mid: '#8f6cff', core: '#ffffff' }
};

/* ---- 4회차 연타 팔레트 (영상 프레임 색 추출) ---- */
const PAL_YEON = {
  fist: { glow: '#e0531f', mid: '#ffb347', core: '#fff6dc' },
  star: { core: '#ffffff', mid: '#ffb347', ray: '#ffe0a0', rays: 10, seed: 131 },
  starBig: { core: '#ffffff', mid: '#ffc85a', ray: '#fff0c8', rays: 18, seed: 137 }
};
const PAL_Y6 = {
  vortex: { glow: '#c8aefb', mid: '#6048ac', bright: '#f0e0ff' },
  fist: { glow: '#6a3fd0', mid: '#c88cff', core: '#f6ecff' },
  star: { core: '#ffffff', mid: '#b490ff', ray: '#e2d4ff', rays: 10, seed: 141 },
  starRed: { core: '#ffffff', mid: '#ff8a5a', ray: '#ffd0a0', rays: 10, seed: 143 },
  gold: { glow: '#e08a1f', mid: '#ffd76a', core: '#fffbe8' },
  starBig: { core: '#ffffff', mid: '#ffc85a', ray: '#fff0c8', rays: 18, seed: 147 },
  pulse: { core: '#fff6dc', mid: '#ff8a3a', ray: '#ffd08a', rays: 8, seed: 149 }
};
const PAL_RED = {
  arc: { glow: '#c0281a', mid: '#ff5a2a', core: '#ffe0b0' },
  arcHot: { glow: '#ff5a2a', mid: '#ffb070', core: '#ffffff' },
  arcBig: { glow: '#e03a14', mid: '#ff8a4a', core: '#fff2dc' },
  star: { core: '#fff3e0', mid: '#ff7a3a', ray: '#ffd0a0', rays: 10, seed: 151 },
  starBig: { core: '#fff8ec', mid: '#ff6a2a', ray: '#ffc890', rays: 14, seed: 153 },
  fist: { glow: '#c0281a', mid: '#ff7a3a', core: '#fff0d8' }
};

/* ---- 5회차 척살 팔레트 (영상 프레임 색 추출 · 일필휘지 금빛+먹 톤에 맞춤) ---- */
const PAL_CHEOK = {
  pale: { glow: '#b88b2a', mid: '#ffe08a', core: '#fffdf0' },
  paleSlash: { glow: '#c9911f', mid: '#ffd76a', core: '#fffbe6' },
  orange: { glow: '#d9731a', mid: '#ffb347', core: '#fff3d6' },
  orangeSlash: { glow: '#c9561a', mid: '#ff9a3a', core: '#fff0d0' },
  straw: { core: '#fffbe6', mid: '#ffe08a', ray: '#fff3c4', rays: 12, seed: 161 },
  strawBig: { core: '#ffffff', mid: '#ffd76a', ray: '#fff0c0', rays: 18, seed: 163 },
  fire: { core: '#fff8e6', mid: '#ffb347', ray: '#ffd9a0', rays: 16, seed: 167 },
  fireBig: { core: '#ffffff', mid: '#ffb347', ray: '#ffd088', rays: 22, seed: 173 }
};

/* ---- 6회차 저격 팔레트 (영상 프레임 색 추출 · 초록 화살 + 금빛/불꽃) ---- */
const PAL_SNIPE = {
  bolt: { glow: '#2f8a2a', mid: '#7ee04a', core: '#f4ffe0' },
  boltHot: { glow: '#3aa02a', mid: '#a8f06a', core: '#ffffff' },
  ring: { glow: '#6a7a2a', mid: '#e8f28a', core: '#fefcc8' },
  star: { core: '#f2ffe4', mid: '#8ee04a', ray: '#c8f79a', rays: 10, seed: 191 },
  starBig: { core: '#ffffff', mid: '#b7f07a', ray: '#e2ffc0', rays: 14, seed: 193 },
  gold: { glow: '#c98a1f', mid: '#ffd76a', core: '#fffbe6' },
  goldStar: { core: '#fffef4', mid: '#ffe08a', ray: '#fff3c4', rays: 16, seed: 197 },
  fire: { glow: '#e0531f', mid: '#ffb347', core: '#fff6dc' },
  fireStar: { core: '#fffaf0', mid: '#ffb347', ray: '#ffd9a0', rays: 18, seed: 199 }
};

/* ---- 7회차 강인 팔레트 (영상 프레임 색 추출 · 청백 방패 + 물빛 충격파) ---- */
const PAL_GNG = {
  shield: { core: '#ffffff', mid: '#bfe6ff', glow: '#4d9be0', deep: '#1d5fa8' },
  star: { core: '#ffffff', mid: '#bfe6ff', ray: '#e8f6ff', rays: 12, seed: 211 },
  starBig: { core: '#ffffff', mid: '#a8dcff', ray: '#e8f6ff', rays: 16, seed: 217 },
  gold: { core: '#fffdf0', mid: '#ffe08a', ray: '#fff3c4', rays: 16, seed: 223 },
  goldBig: { core: '#fffef6', mid: '#ffd76a', ray: '#fff0c4', rays: 20, seed: 227 }
};


  /* ========================================================================
     v988 어댑터 — 미니앱 무대 ↔ 연못 도술도감 2D 좌표계
     · 미니앱: 전방(f)·좌우(l) 1단위=1m 무대 · 허수아비 자리 DUM · 주인공 P(원점)
     · 연못 : 시전자 (0,0) 아래 · 허수아비 위(−y) · 1m = V.s px · 정투영(바닥 원 = 원)
     · 위치: 극좌표 워프 — 미니앱 허수아비 자리(앵커)를 연못 허수아비 자리로 정확히 보내고,
             그 사이의 각·거리 배율은 앵커 사이를 선형 보간 (허수아비 개수가 다르면 정면 짝)
     · 크기: 캐릭터 키 H 비율 유지 — ks = H_연못(1.95m × 시트B안 1.12) / H_미니앱(1.355U)
     · 시각: 미니앱 타수 시각(tier.hits.at)을 연못 타수 시각(plan.hits.t · tm)에 앵커로 맞춘 구간 선형 워프
     · 레이어: DRAW 함수의 호출 순서 그대로, 첫 drawHero/drawAllDummies/drawDummyIdx 경계
               앞 = 뒤 레이어(허수아비·주인공보다 아래) / 뒤 = 앞 레이어
     ====================================================================== */
  var MINI_HERO_H = 1.355;      /* 미니앱 주인공 키 — 기본 duck 스킨 실측 37px ÷ U 27.31px */
  var VFX = { ox: 0, oy: 0, V: 30, ks: 1, map: null };
  var PASS = null;
  var MAP_CACHE = {}, WARP_CACHE = {};
  var VFX_ERR = { n: 0, last: '', id: 0 };
  var heroSkin = 'duck';
  /* 캔버스 밖으로 잘리지 않게 — 측정된 도술별(0/6돌) 크기 보정 계수(ks 에 곱) */
  var FIT_TBL = {"1010011|0":0.97,"1010012|0":0.97,"1010020|0":0.94,"1010030|0":0.94,"1010040|0":0.96,"1010050|0":0.97,"1010060|0":0.92,"1010070|0":0.79,"1020010|0":0.96,"1020011|0":0.95,"1020012|0":0.97,"1020013|0":0.91,"1020020|0":0.94,"1020030|0":0.81,"1020040|0":0.83,"1020050|0":0.82,"1020060|0":0.79,"1020070|0":0.8,"1020070|6":0.8,"1020080|0":0.78,"1030030|0":0.79,"1030050|0":0.79,"1030050|6":0.79,"1030070|0":0.9,"1030070|6":0.79,"1030080|0":0.76,"1040050|0":0.8,"1040050|6":0.8,"1040080|0":0.77,"1050070|6":0.92,"1080010|0":0.8,"1080020|0":0.79,"1080030|0":0.81,"1080040|0":0.95,"1080050|0":0.84,"1080080|0":0.78,"1100010|0":0.8,"1100020|0":0.84,"1100030|0":0.85,"1100040|0":0.75,"1100051|0":0.77,"1100060|0":0.78,"1100060|6":0.77,"1110010|0":0.79,"1110020|0":0.79,"1110030|0":0.78,"1110040|0":0.78,"1110050|0":0.78,"1110050|6":0.78,"1110060|0":0.78,"1110060|6":0.78,"1110070|0":0.94};
  var VFX_IDS = null;

  /* 레이어 프록시 — 변환·상태·save/restore 는 통과, 그리기 호출만 mute 로 막습니다 */
  var PASS_M = { save: 1, restore: 1, translate: 1, rotate: 1, scale: 1, setTransform: 1, transform: 1, resetTransform: 1,
                 setLineDash: 1, getLineDash: 1, createLinearGradient: 1, createRadialGradient: 1, createConicGradient: 1, measureText: 1 };
  function layerProxy(real, mute) {
    var st = { mute: !!mute };
    var px = new Proxy(real, {
      get: function (t, k) {
        var v = t[k];
        if (typeof v !== 'function') { return v; }
        if (PASS_M[k]) { return function () { return v.apply(t, arguments); }; }
        return function () { if (st.mute) { return undefined; } return v.apply(t, arguments); };
      },
      set: function (t, k, val) { t[k] = val; return true; }
    });
    return { proxy: px, st: st };
  }

  function boundaryHit() {
    if (PASS && !PASS.hit) { PASS.hit = true; PASS.st.mute = (PASS.pass === 'back'); }
  }
  /* 미니앱 캐릭터는 그리지 않습니다(연못 시트 B안/기존 도령이 캐릭터) — 레이어 경계 표시만 */
  function drawHero(c, x, y, o) { boundaryHit(); }
  function drawAllDummies(c, a, S) { boundaryHit(); }
  function drawDummy(c, x, y, o) { /* 밀쳐내는 화살 넉백 잔상용 미니앱 허수아비 — 연못 허수아비가 실제로 밀리므로 생략 */ }
  /* 허수아비 넉백(kb)을 연못 허수아비의 실제 이동(px·py, 월드 m)으로 넘깁니다 */
  function drawDummyIdx(c, a, S, di, kb) {
    boundaryHit();
    if (!kb || !PASS) { return; }
    var list = DUM[S.skill.id] || [];
    var d = list[di];
    if (!d) { return; }
    var L0 = Math.hypot(d[0] - P[0], d[1] - P[1]) || 1;
    var ux = (d[0] - P[0]) / L0, uy = (d[1] - P[1]) / L0;       /* 무대: x=좌우 · y=−전방 */
    var m = Math.hypot(kb.dx, kb.dy) / (W.ppm || 1);            /* 미니앱 m (PY=1) */
    var p0 = VFX.map.pt(-d[1], d[0]);
    var p1 = VFX.map.pt(-(d[1] + uy * m), d[0] + ux * m);
    PASS.knock = PASS.knock || [];
    PASS.knock[di] = { x: p1.x - p0.x, y: p1.y - p0.y };
  }

  /* 극좌표 워프 지도 만들기 — dummy(무대 f,l) → 연못 허수아비(F=−y, L=x) */
  function buildPolarMap(tabId, scares) {
    var dums = DUM[tabId] || [];
    var sc = [];
    for (var i = 0; i < scares.length; i++) { if (!scares[i].over) sc.push(scares[i]); }
    var pa = [];
    if (dums.length && sc.length) {
      var dl = dums.map(function (d) { var f = -d[1], l = d[0]; return { f: f, l: l, r: Math.hypot(f, l), th: Math.atan2(l, f) }; });
      var sl = sc.map(function (s) { var F = -s.y, L = s.x; return { F: F, L: L, R: Math.hypot(F, L), TH: Math.atan2(L, F) }; });
      dl.sort(function (a, b) { return a.th - b.th; });
      sl.sort(function (a, b) { return a.TH - b.TH; });
      var n = Math.min(dl.length, sl.length);
      if (dl.length === sl.length) {
        for (i = 0; i < n; i++) { pa.push({ d: dl[i], s: sl[i] }); }
      } else if (dl.length === 1) {
        var best = sl[0];
        for (i = 1; i < sl.length; i++) { if (Math.abs(sl[i].TH) < Math.abs(best.TH)) { best = sl[i]; } }
        pa.push({ d: dl[0], s: best });
      } else if (sl.length === 1) {
        var bd = dl[0];
        for (i = 1; i < dl.length; i++) { if (Math.abs(dl[i].th) < Math.abs(bd.th)) { bd = dl[i]; } }
        pa.push({ d: bd, s: sl[0] });
      } else {
        for (i = 0; i < n; i++) { pa.push({ d: dl[i], s: sl[Math.round(i * (sl.length - 1) / Math.max(1, n - 1))] }); }
      }
    }
    if (!pa.length) {
      return { pt: function (f, l) { return { x: l, y: -f }; } };
    }
    pa.sort(function (a, b) { return a.d.th - b.d.th; });
    var A = pa.map(function (x) { return { th: x.d.th, TH: x.s.TH, sc: x.s.R / Math.max(1e-3, x.d.r) }; });
    var nA = A.length;
    function interp(th) {
      if (nA === 1) { return { TH: A[0].TH + (th - A[0].th), sc: A[0].sc }; }
      for (var i = 0; i < nA; i++) {
        var a0 = A[i], a1 = A[(i + 1) % nA];
        var th0 = a0.th, th1 = a1.th + (i + 1 === nA ? Math.PI * 2 : 0);
        var t0 = th;
        while (t0 < th0) { t0 += Math.PI * 2; }
        while (t0 > th0 + Math.PI * 2) { t0 -= Math.PI * 2; }
        if (t0 >= th0 - 1e-9 && t0 <= th1 + 1e-9) {
          var k = (th1 - th0) > 1e-6 ? Math.max(0, Math.min(1, (t0 - th0) / (th1 - th0))) : 0;
          var TH0 = a0.TH, TH1 = a1.TH;
          if (i + 1 === nA) { while (TH1 < TH0 - 1e-9) { TH1 += Math.PI * 2; } }
          return { TH: TH0 + (TH1 - TH0) * k, sc: a0.sc + (a1.sc - a0.sc) * k };
        }
      }
      return { TH: th, sc: A[0].sc };
    }
    function pt(f, l) {
      var r = Math.hypot(f, l);
      if (r < 1e-6) { return { x: 0, y: 0 }; }
      var q = interp(Math.atan2(l, f));
      var r2 = r * q.sc;
      return { x: r2 * Math.sin(q.TH), y: -r2 * Math.cos(q.TH) };
    }
    return { pt: pt };
  }

  /* 타수 시각 워프 — 연못 타수 시각 E → 미니앱 타수 시각 A (구간 선형 · 마지막 뒤는 등속) */
  function warpFor(id, six, plan, tier, mode, segT0) {
    var hs = (plan.hits || []).map(function (h) { return h.t; });
    var key = id + '|' + (six ? 6 : 0) + '|' + mode + '|' + segT0 + '|' + hs.join(',');
    if (WARP_CACHE[key]) { return WARP_CACHE[key]; }
    var E = hs.slice();
    if (mode === 'chainGlobal') { for (var i = 0; i < E.length; i++) { E[i] += segT0; } }
    var A = (tier.hits || []).map(function (h) { return h.at; });
    var pts = [];
    if (E.length && A.length) {
      var n = Math.min(E.length, A.length), lastE = -1;
      for (i = 0; i < n; i++) {
        if (E[i] <= lastE + 1e-6) { continue; }      /* 같은 시각 중복 타격은 첫 것만 앵커 */
        pts.push([E[i], A[i]]); lastE = E[i];
      }
    }
    var sc = 1;
    if (!pts.length) {
      var pd = (plan.totalDur != null ? plan.totalDur : 1);
      sc = Math.max(0.25, Math.min(4, tier.total / Math.max(0.2, pd)));
    }
    var fn = function (e) {
      if (e < 0) { e = 0; }
      if (!pts.length) { return e * sc; }
      var p0 = pts[0];
      if (e <= p0[0]) { return p0[0] <= 1e-6 ? p0[1] : (e / p0[0]) * p0[1]; }
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], bq = pts[i];
        if (e <= bq[0]) { return a[1] + (bq[1] - a[1]) * (e - a[0]) / (bq[0] - a[0]); }
      }
      var Lp = pts[pts.length - 1];
      return Lp[1] + (e - Lp[0]);
    };
    WARP_CACHE[key] = fn;
    return fn;
  }

  /* 도술 id → 미니앱 탭 (SD_MAP 56종 전수 · 56탭 전부 사용) */
  var VFX_MAP = {
    1010010: { tab: 'jjirgi' },
    1010011: { tab: 'yeonsok' },
    1010012: { tab: 'yakjeom' },
    1010020: { tab: 'samdan' },
    1010030: { tab: 'naeryeo' },
    1010040: { tab: 'giseup' },
    1010050: { tab: 'hwanyeong' },
    1010060: { tab: 'simjang' },
    1010070: { tab: 'amsup' },
    1010080: { tab: 'eunsin', skip: true },
    1010081: { tab: 'eunsin', mode: 'chainGlobal' },
    1020010: { tab: 'sagyek' },
    1020011: { tab: 'ijung' },
    1020012: { tab: 'bandong' },
    1020013: { tab: 'milcheo' },
    1020020: { tab: 'soenoe' },
    1020030: { tab: 'jipsagyeok' },
    1020040: { tab: 'sswaegi' },
    1020050: { tab: 'iljeom' },
    1020060: { tab: 'pokbal' },
    1020070: { tab: 'ggul' },
    1020080: { tab: 'jeongjojun' },
    1030010: { tab: 'jumeok' },
    1030020: { tab: 'hwidul' },
    1030030: { tab: 'mukjikhan', mode: 'parentStop' },
    1030031: { tab: 'mukjikhan' },
    1030040: { tab: 'yeonswae' },
    1030050: { tab: 'jipjung' },
    1030060: { tab: 'hoejeon' },
    1030070: { tab: 'nanta' },
    1030080: { tab: 'pokju' },
    1040050: { tab: 'daegum' },
    1040080: { tab: 'cheonbeol' },
    1050070: { tab: 'hwangcheon' },
    1080010: { tab: 'chigi' },
    1080020: { tab: 'milgi' },
    1080030: { tab: 'chongpa' },
    1080040: { tab: 'paene' },
    1080050: { tab: 'uiji' },
    1080060: { tab: 'tuham', tab6: 'tuham6' },
    1080080: { tab: 'panak' },
    1100010: { tab: 'seulbe' },
    1100020: { tab: 'eojireom' },
    1100030: { tab: 'gwanggi' },
    1100040: { tab: 'sotta' },
    1100050: { tab: 'ganpa' },
    1100051: { tab: 'gyeolgye' },
    1100060: { tab: 'hwansang', tab6: 'hwansang6' },
    1100070: { tab: 'kalnal' },
    1110010: { tab: 'meokbegi' },
    1110020: { tab: 'sammuk' },
    1110030: { tab: 'musubul' },
    1110040: { tab: 'pilryeok' },
    1110050: { tab: 'mokyeong' },
    1110060: { tab: 'yongsa' },
    1110070: { tab: 'ilpil' }
  };
  function vfxHas(id) { return !!VFX_MAP[id]; }

  /* 이번 프레임 그리기 — opt: { layer, ctx, seg(plan 포함), es(세그먼트 경과 s), e(전역 s), si, nextT0, V{s,ox,oy}, cssW, cssH, dpr, hs(시트B안 1.12) } */
  function vfxDraw(opt) {
    if (!ui2on() || !opt || !opt.ctx || !opt.seg || !opt.seg.plan) { return null; }
    var plan = opt.seg.plan, it = plan.it;
    var ent = VFX_MAP[it.id];
    if (!ent || ent.skip) { return null; }
    var six = !!plan.six;
    var tabId = (six && ent.tab6) ? ent.tab6 : ent.tab;
    var sk = BYID[tabId];
    if (!sk) { return null; }
    var tierIdx = 0;
    if (!(six && ent.tab6) && sk.tiers.length > 1) { tierIdx = six ? 1 : 0; }
    var tier = sk.tiers[tierIdx];
    if (ent.mode === 'parentStop' && opt.nextT0 != null && opt.e >= opt.nextT0 - 1e-6) { return null; }
    var useE = (ent.mode === 'chainGlobal') ? opt.e : opt.es;
    var warp = warpFor(it.id, six, plan, tier, ent.mode || '', opt.seg.t0 || 0);
    var a = warp(useE);
    if (a < 0 || a > tier.total + 0.02) { return null; }
    var S = { skill: sk, tier: tier, tierIdx: tierIdx };
    var scares = plan.scares || [];
    var mkey = it.id + '|' + tabId + '|' + (six ? 6 : 0) + '|' + scares.map(function (s) { return s.x.toFixed(2) + ',' + s.y.toFixed(2) + ',' + (s.over ? 1 : 0); }).join(';');
    var map = MAP_CACHE[mkey] || (MAP_CACHE[mkey] = buildPolarMap(tabId, scares));
    var V = opt.V, cssW = opt.cssW, cssH = opt.cssH;
    var hsK = opt.hs || 1;
    var ks = (1.95 * hsK) / MINI_HERO_H;
    var fitK = FIT_TBL[it.id + '|' + (six ? '6' : '0')];
    if (fitK && fitK < 1) { ks *= fitK; }   /* v988: 도술별 캔버스 맞춤 보정 */
    W.W = cssW; W.H = cssH; W.dpr = opt.dpr || 1;
    W.U = W.UY = W.ppm = V.s * ks;
    W.CX = V.ox; W.CY = V.oy; W.PY = 1;
    VFX.V = V.s; VFX.ox = V.ox; VFX.oy = V.oy; VFX.ks = ks; VFX.map = map;
    var lp = layerProxy(opt.ctx, opt.layer === 'front');
    PASS = { pass: opt.layer, st: lp.st, hit: false, knock: null, map: map };
    FX.flash = 0; FX.flashCol = '#ffffff'; FX.chips.length = 0;
    var res = null;
    try {
      var fn = DRAW[tabId + (tierIdx === 1 ? '6' : '0')];
      if (fn) { fn(lp.proxy, a, S); res = { id: it.id, six: six, knock: PASS.knock, a: a, hit: PASS.hit, tab: tabId, tier: tierIdx, ks: ks }; }
    } catch (e) {
      VFX_ERR.n++; VFX_ERR.last = String((e && e.message) || e); VFX_ERR.id = it.id;
    }
    PASS = null;
    return opt.layer === 'back' ? res : res;
  }

  function vfxMeta(id, six) {
    var ent = VFX_MAP[id];
    if (!ent) { return null; }
    var tabId = (six && ent.tab6) ? ent.tab6 : ent.tab;
    var sk = BYID[tabId];
    var tierIdx = (!(six && ent.tab6) && sk && sk.tiers.length > 1) ? (six ? 1 : 0) : 0;
    return { id: id, tab: tabId, tier: tierIdx, skip: !!ent.skip, mode: ent.mode || '', drawKey: tabId + (tierIdx === 1 ? '6' : '0') };
  }


  /* ======================= effect helpers (미니앱 원문) ======================= */
/* ======================= effect helpers ======================= */
function addGlow(c, x, y, r, hex, a) {
  if (a <= 0 || r <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter';
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(hex, Math.min(1, a)));
  g.addColorStop(0.45, rgba(hex, Math.min(1, a * 0.45)));
  g.addColorStop(1, rgba(hex, 0));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  c.restore();
}
function starBurst(c, x, y, p, size, pal) {
  if (p < 0 || p > 1) return;
  const k = eout(Math.min(1, p / 0.22));
  const fade = Math.pow(1 - p, 1.5);
  const R = size * k;
  c.save(); c.globalCompositeOperation = 'lighter';
  c.globalAlpha = fade;
  const g = c.createRadialGradient(x, y, 0, x, y, R * 1.1);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, rgba(pal.core, 0.85));
  g.addColorStop(0.6, rgba(pal.mid, 0.35)); g.addColorStop(1, rgba(pal.mid, 0));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, R * 1.1, 0, TAU); c.fill();
  const n = pal.rays || 14;
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const ang = i * (TAU / n) + (h1(i + pal.seed) - 0.5) * 0.35 + p * 0.15;
    const len = R * (0.55 + 0.8 * h1(i * 3.7 + pal.seed));
    c.strokeStyle = rgba(i % 3 === 0 ? pal.core : pal.ray, 0.9);
    c.lineWidth = i % 3 === 0 ? 2.4 : 1.3;
    c.beginPath();
    c.moveTo(x + Math.cos(ang) * R * 0.1, y + Math.sin(ang) * R * 0.1);
    c.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    c.stroke();
  }
  c.fillStyle = 'rgba(255,255,255,0.95)';
  for (let i = 0; i < 4; i++) {
    const ang = i * Math.PI / 2 + (pal.rot || 0) + p * 0.25;
    const len = R * (i % 2 ? 0.9 : 1.22);
    const wid = R * 0.085;
    c.beginPath();
    c.moveTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    c.lineTo(x + Math.cos(ang + Math.PI / 2) * wid, y + Math.sin(ang + Math.PI / 2) * wid);
    c.lineTo(x + Math.cos(ang - Math.PI / 2) * wid, y + Math.sin(ang - Math.PI / 2) * wid);
    c.closePath(); c.fill();
  }
  c.restore();
}
function slashBeam(c, x0, y0, x1, y1, w, pal, alpha) {
  if (alpha <= 0) return;
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  c.save(); c.globalCompositeOperation = 'lighter';
  const layers = [[w * 2.6, pal.glow, 0.32 * alpha], [w * 1.6, pal.mid, 0.6 * alpha], [w * 0.8, pal.core, 0.95 * alpha], [w * 0.34, '#ffffff', alpha]];
  for (const L of layers) {
    const ww = L[0], col = L[1], al = L[2];
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, rgba(col, 0)); g.addColorStop(0.5, rgba(col, al * 0.5)); g.addColorStop(1, rgba(col, al));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x0 + nx * ww * 0.05, y0 + ny * ww * 0.05);
    c.lineTo(x1 + nx * ww * 0.5, y1 + ny * ww * 0.5);
    c.lineTo(x1 - nx * ww * 0.5, y1 - ny * ww * 0.5);
    c.lineTo(x0 - nx * ww * 0.05, y0 - ny * ww * 0.05);
    c.closePath(); c.fill();
  }
  c.restore();
}
function smoke(c, cx, cy, t, t0, dur, n, hex, baseR, spread, rise, seed, alphaK) {
  c.save();
  for (let i = 0; i < n; i++) {
    const start = t0 + dur * 0.28 * h1(i + seed);
    const k = (t - start) / dur;
    if (k <= 0 || k >= 1) continue;
    const ang = h1(i * 2.3 + seed) * TAU;
    const dist = spread * (0.25 + 0.75 * h1(i * 5.1 + seed)) * eout(Math.min(1, k * 1.5));
    const px = cx + Math.cos(ang) * dist * W.U;
    const py = cy + Math.sin(ang) * dist * W.U * W.PY - rise * W.U * k;
    const r = baseR * W.U * (0.5 + 0.7 * h1(i * 1.9 + seed)) * (0.55 + 0.6 * eout(k));
    const al = alphaK * Math.pow(Math.sin(Math.min(1, k) * Math.PI), 0.9);
    if (r <= 0 || al <= 0) continue;
    const g = c.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, rgba(hex, al)); g.addColorStop(0.6, rgba(hex, al * 0.55)); g.addColorStop(1, rgba(hex, 0));
    c.fillStyle = g; c.beginPath(); c.arc(px, py, r, 0, TAU); c.fill();
  }
  c.restore();
}
function sparks(c, cx, cy, t, t0, dur, n, cols, opts) {
  opts = opts || {};
  if (t < t0) return;
  const sp0 = opts.speed != null ? opts.speed : 4.5;
  const arc = opts.arc != null ? opts.arc : TAU;
  const dir = opts.dir || 0, grav = opts.grav || 0, size = opts.size || 2.2, seed = opts.seed || 0, up = opts.up || 0;
  c.save(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const k = (t - t0 - h1(i * 1.3 + seed) * dur * 0.25) / dur;
    if (k <= 0 || k >= 1) continue;
    const ang = dir + (h1(i * 2.9 + seed) - 0.5) * arc;
    const spd = sp0 * (0.35 + 0.85 * h1(i * 4.3 + seed));
    const px = cx + Math.cos(ang) * spd * W.U * k * 1.2 + (opts.drift || 0) * W.U * k;
    const py = cy + Math.sin(ang) * spd * W.U * k * 0.8 + (grav * k * k - up * k) * W.U;
    const al = (1 - k) * (opts.alpha != null ? opts.alpha : 0.95);
    if (al <= 0) continue;
    c.fillStyle = rgba(cols[i % cols.length], al);
    const r = size * (0.6 + 0.8 * h1(i * 6.7 + seed)) * (1 - k * 0.5);
    c.beginPath(); c.arc(px, py, r, 0, TAU); c.fill();
  }
  c.restore();
}
function chip(c, x, y, text, bg, fg, alpha) {
  if (alpha == null) alpha = 1;
  if (alpha <= 0 || !text) return;
  c.save(); c.globalAlpha = Math.min(1, alpha);
  c.font = '700 ' + Math.max(10, Math.round(W.U * 0.36)) + 'px Pretendard, \'Apple SD Gothic Neo\', sans-serif';
  const tw = c.measureText(text).width, ph = Math.round(W.U * 0.64), pw = tw + 16;
  c.fillStyle = rgba(bg, 0.9); rr(c, x - pw / 2, y - ph / 2, pw, ph, ph / 2); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 1; rr(c, x - pw / 2, y - ph / 2, pw, ph, ph / 2); c.stroke();
  c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y + 0.5);
  c.restore();
  if (alpha > 0.45 && FX.chips) FX.chips.push({ x: x, y: y, w: pw, h: ph });
}
function drawVortex(c, cx, cy, r, rot, alpha, pal) {
  if (alpha <= 0 || r <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter';
  c.translate(cx, cy); c.scale(1, 0.82);
  let g = c.createRadialGradient(0, 0, 0, 0, 0, r * 1.2);
  g.addColorStop(0, rgba(pal.glow, 0.5 * alpha)); g.addColorStop(0.55, rgba(pal.mid, 0.3 * alpha)); g.addColorStop(1, rgba(pal.mid, 0));
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 1.2, 0, TAU); c.fill();
  c.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const st = rot + i * TAU / 3;
    c.strokeStyle = rgba(pal.bright, Math.min(1, alpha * (0.9 - 0.2 * i)));
    c.lineWidth = r * (0.17 - 0.035 * i);
    c.beginPath(); c.arc(0, 0, r * (0.8 - i * 0.17), st, st + 1.9); c.stroke();
  }
  g = c.createRadialGradient(0, 0, 0, 0, 0, r * 0.45);
  g.addColorStop(0, rgba('#ffffff', 0.85 * alpha)); g.addColorStop(0.4, rgba(pal.bright, 0.6 * alpha)); g.addColorStop(1, rgba(pal.bright, 0));
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * 0.45, 0, TAU); c.fill();
  c.restore();
}
function drawVFlame(c, x, y, h, w, t, alpha) {
  if (alpha <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const fx = x + Math.sin(i * 1.9 + t * 10) * (w * 0.26);
    const fh = h * (0.72 + 0.28 * h1(i * 2.7 + 1));
    const g = c.createLinearGradient(0, y, 0, y - fh);
    g.addColorStop(0, rgba('#c8aefb', 0.55 * alpha)); g.addColorStop(0.45, rgba('#8b5cf6', 0.5 * alpha)); g.addColorStop(1, rgba('#3b1d78', 0));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(fx - w * 0.32, y);
    c.quadraticCurveTo(fx - w * 0.12, y - fh * 0.45, fx + Math.sin(t * 13 + i * 2) * w * 0.2, y - fh);
    c.quadraticCurveTo(fx + w * 0.14, y - fh * 0.45, fx + w * 0.32, y);
    c.closePath(); c.fill();
  }
  addGlow(c, x, y, w * 0.95, '#a987ff', 0.6 * alpha);
  c.restore();
}
function drawShadowPillar(c, x, y, h, t, alpha) {
  c.save();
  for (let i = 0; i < 8; i++) {
    const k = ((t * 0.5 + i / 8) % 1);
    const px = x + (h1(i * 3.3) - 0.5) * h * 0.34 + Math.sin(t * 2.2 + i) * h * 0.05;
    const py = y - (0.1 + 0.72 * k) * h;
    const r = h * (0.16 + 0.14 * k);
    const al = alpha * 0.6 * Math.sin(Math.min(1, k * 1.1) * Math.PI);
    if (al <= 0) continue;
    const g = c.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, rgba('#7a52e0', al)); g.addColorStop(0.55, rgba('#3a1d78', al * 0.85)); g.addColorStop(1, rgba('#1a0d3a', 0));
    c.fillStyle = g; c.beginPath(); c.arc(px, py, r, 0, TAU); c.fill();
  }
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const k = ((t * 0.9 + i / 4) % 1);
    c.strokeStyle = rgba('#7c5cf0', alpha * 0.35 * (1 - k)); c.lineWidth = 1.5;
    const bx = x + (h1(i * 7.1) - 0.5) * h * 0.4;
    c.beginPath(); c.moveTo(bx, y - k * h * 0.8);
    c.quadraticCurveTo(bx + 6, y - k * h * 0.8 - h * 0.15, bx + Math.sin(t * 6 + i) * 3, y - k * h * 0.8 - h * 0.3);
    c.stroke();
  }
  c.restore();
}
function crescent(c, cx, cy, R, angCenter, half, thick, p, pal) {
  if (p < 0 || p > 1) return;
  const fade = 1 - p;
  c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  c.translate(cx, cy); c.scale(1, 0.7);
  const a0 = angCenter - half, a1 = angCenter + half;
  const layers = [[thick * 1.9, pal.glow, 0.3 * fade], [thick, pal.mid, 0.75 * fade], [thick * 0.42, pal.core, 0.95 * fade]];
  for (const L of layers) {
    c.strokeStyle = rgba(L[1], L[2]); c.lineWidth = L[0] * (1 + 0.3 * p);
    c.beginPath(); c.arc(0, 0, R * (1 + 0.15 * p), a0, a1); c.stroke();
  }
  c.restore();
}
const PAL_CRESCENT = { glow: '#ff8a3a', mid: '#ffc46a', core: '#fff6dc' };
function drawFan(c, fx, fy, p, pal, U, opts) {
  if (p < 0 || p > 1) return;
  opts = opts || {};
  const kExp = eout(Math.min(1, p / 0.22));
  const fade = p < 0.45 ? 1 : 1 - (p - 0.45) / 0.55;
  if (fade <= 0) return;
  const ang = ATK_ANG;
  const spread = opts.spread != null ? opts.spread : 0.86;
  const lenScale = opts.len != null ? opts.len : 1;
  const N = opts.n != null ? opts.n : 26;
  const minLen = opts.minLen != null ? opts.minLen : 2.2;
  const widK = opts.wid != null ? opts.wid : 0.2;
  c.save(); c.globalCompositeOperation = 'lighter';
  addGlow(c, fx, fy, U * (0.55 + 1.25 * kExp) * lenScale, pal.core, 0.9 * fade);
  addGlow(c, fx, fy, U * (1.1 + 2.0 * kExp) * lenScale, pal.glow, 0.45 * fade);
  // thin radial rays
  for (let i = 0; i < 12; i++) {
    const aa = ang + (h1(i * 2.2 + pal.seed + 9) - 0.5) * spread * 2.2;
    const len = U * lenScale * (3 + 5.2 * h1(i * 6.1 + pal.seed)) * kExp;
    c.strokeStyle = rgba(pal.core, 0.65 * fade); c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(fx + Math.cos(aa) * U * 0.3, fy + Math.sin(aa) * U * 0.25);
    c.lineTo(fx + Math.cos(aa) * len, fy + Math.sin(aa) * len); c.stroke();
  }
  // leaf blades
  for (let i = 0; i < N; i++) {
    const hh = h1(i * 3.7 + pal.seed);
    const gOff = (h1(i * 1.9 + pal.seed * 2) - 0.5) * spread * 2;
    const aa = ang + gOff + Math.sin(p * 7 + i) * 0.035;
    const len = U * lenScale * (minLen + 5.4 * hh) * kExp;
    const w = U * (0.15 + 0.26 * h1(i * 5.3 + pal.seed)) * (1 - 0.25 * p) * (widK / 0.2);
    const dist = U * (opts.originR != null ? opts.originR : 0.3) * kExp;
    const x0 = fx + Math.cos(aa) * dist, y0 = fy + Math.sin(aa) * dist;
    const x1 = x0 + Math.cos(aa) * len, y1 = y0 + Math.sin(aa) * len;
    const nx = -Math.sin(aa), ny = Math.cos(aa);
    const mx = x0 + Math.cos(aa) * len * 0.45, my = y0 + Math.sin(aa) * len * 0.45;
    const gr = c.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, rgba(pal.core, 0.95 * fade));
    gr.addColorStop(pal.edge ? 0.42 : 0.45, rgba(pal.mid, 0.88 * fade));
    gr.addColorStop(1, rgba(pal.edge || pal.mid, (pal.edge ? 0.55 : 0.12) * fade));
    c.fillStyle = gr;
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo(mx + nx * w, my + ny * w, x1, y1);
    c.quadraticCurveTo(mx - nx * w, my - ny * w, x0, y0);
    c.closePath(); c.fill();
  }
  c.restore();
}

  /* ======================= skill draw functions (미니앱 원문 56탭) ======================= */
/* ======================= skill draw functions ======================= */
const FX = { flash: 0, flashCol: '#ffffff', chips: [] };

/* ---------- extra character/FX helpers ---------- */
function slashArc(c, cx, cy, R, angC, half, thick, p, pal, sq) {
  if (p <= 0 || p >= 1 || R <= 0) return;
  const fade = 1 - p;
  const k = eout(Math.min(1, p / 0.22));
  c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  c.translate(cx, cy); c.scale(1, sq != null ? sq : 0.82); c.rotate(angC);
  const layers = [[thick * 1.9, pal.glow, 0.28 * fade], [thick * 1.05, pal.mid, 0.7 * fade], [thick * 0.42, pal.core, 0.95 * fade]];
  for (const L of layers) {
    c.strokeStyle = rgba(L[1], Math.min(1, L[2])); c.lineWidth = L[0] * (0.85 + 0.35 * p);
    c.beginPath(); c.arc(0, 0, R * k, -half, half); c.stroke();
  }
  c.restore();
}
function dustPuff(c, x, y, t, t0, n, seed, spread, alphaK) {
  c.save();
  for (let i = 0; i < n; i++) {
    const k = (t - t0) / 0.42;
    if (k <= 0 || k >= 1) continue;
    const dir = -Math.PI / 2 + (h1(i * 2.3 + seed) - 0.5) * 2.6;
    const dsp = spread != null ? spread : 0.5;
    const px = x + Math.cos(dir) * dsp * W.U * eout(k) * (0.35 + 0.65 * h1(i + seed));
    const py = y + Math.abs(Math.sin(dir)) * dsp * W.U * 0.32 * eout(k) - k * W.U * 0.16;
    const r = W.U * (0.12 + 0.15 * h1(i * 3.3 + seed)) * (0.45 + 0.75 * k);
    const al = (alphaK != null ? alphaK : 0.5) * (1 - k) * Math.min(1, k * 8);
    if (al <= 0) continue;
    const g = c.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, 'rgba(226,208,172,' + al + ')'); g.addColorStop(1, 'rgba(150,130,95,0)');
    c.fillStyle = g; c.beginPath(); c.arc(px, py, r, 0, TAU); c.fill();
  }
  c.restore();
}
function drawPebbles(c, x, y, t, t0, dur, n, seed) {
  if (t < t0) return;
  c.save();
  for (let i = 0; i < n; i++) {
    const k = (t - t0) / dur - h1(i * 1.7 + seed) * 0.25;
    if (k <= 0 || k >= 1) continue;
    const ang = h1(i * 2.1 + seed) * TAU;
    const rad = (0.30 + 0.70 * h1(i * 3.3 + seed)) * W.U;
    const px = x + Math.cos(ang) * rad;
    const py = y + Math.sin(ang) * rad * W.PY - k * W.U * 1.5;
    const al = Math.min(1, k * 7) * (1 - k);
    const r = W.U * (0.032 + 0.036 * h1(i * 4.7 + seed));
    c.fillStyle = rgba('#4a3528', 0.9 * al);
    c.beginPath(); c.moveTo(px - r, py); c.lineTo(px, py - r * 1.25); c.lineTo(px + r, py); c.lineTo(px, py + r * 0.8); c.closePath(); c.fill();
    c.strokeStyle = rgba('#ffb347', 0.65 * al); c.lineWidth = 1; c.stroke();
  }
  c.restore();
}
function drawFirePillar(c, x, y, h, t, alpha) {
  if (alpha <= 0) return;
  c.save();
  for (let i = 0; i < 7; i++) {
    const fx = x + (i - 3) * h * 0.105 + Math.sin(t * 9 + i * 1.7) * h * 0.03;
    const fh = h * (0.55 + 0.45 * h1(i * 2.7 + 1));
    const w = h * (0.10 + 0.06 * h1(i * 4.1));
    const sway = Math.sin(t * 11 + i * 2) * w * 0.8;
    const g = c.createLinearGradient(0, y, 0, y - fh);
    g.addColorStop(0, rgba('#fff6d8', 0.95 * alpha));
    g.addColorStop(0.28, rgba('#ffc45a', 0.9 * alpha));
    g.addColorStop(0.62, rgba('#ff6a22', 0.78 * alpha));
    g.addColorStop(0.88, rgba('#c02a12', 0.42 * alpha));
    g.addColorStop(1, rgba('#6a0f08', 0));
    c.fillStyle = g;
    c.beginPath(); c.moveTo(fx - w, y);
    c.quadraticCurveTo(fx - w * 0.6, y - fh * 0.5, fx + sway, y - fh);
    c.quadraticCurveTo(fx + w * 0.6, y - fh * 0.5, fx + w, y);
    c.closePath(); c.fill();
  }
  c.restore();
  c.save(); c.globalCompositeOperation = 'lighter';
  addGlow(c, x, y - h * 0.3, h * 0.8, '#ff8a3a', 0.32 * alpha);
  c.restore();
}
function drawBlackShadow(c, x, y, t, k, U, skin) {
  if (k <= 0) return;
  skin = skin || heroSkin;
  c.save();
  c.globalAlpha = k;
  let g = c.createRadialGradient(x, y, 0, x, y, U * 0.95);
  g.addColorStop(0, 'rgba(22,9,54,0.8)'); g.addColorStop(0.6, 'rgba(32,13,74,0.38)'); g.addColorStop(1, 'rgba(20,8,50,0)');
  c.fillStyle = g; c.beginPath(); c.ellipse(x, y, U * 0.95, U * 0.95 * W.PY, 0, 0, TAU); c.fill();
  const pulse = 1 + 0.04 * Math.sin(t * 5.2);
  const bob = Math.sin(t * 2.4) * 0.03 * U;
  c.translate(x, y + bob); c.scale(pulse, pulse); c.scale(U, U); c.scale(1.08, 0.68);
  // hooded wraith cloak base
  c.beginPath();
  c.moveTo(0, -1.56);
  c.quadraticCurveTo(0.30, -1.54, 0.42, -1.14);
  c.quadraticCurveTo(0.50, -0.72, 0.40, -0.28);
  c.quadraticCurveTo(0.46, -0.08, 0.30, 0.0);
  c.lineTo(0.20, -0.07); c.lineTo(0.12, 0.0); c.lineTo(0.02, -0.08); c.lineTo(-0.08, 0.0); c.lineTo(-0.18, -0.08); c.lineTo(-0.30, 0.0);
  c.quadraticCurveTo(-0.46, -0.08, -0.40, -0.28);
  c.quadraticCurveTo(-0.54, -0.74, -0.40, -1.16);
  c.quadraticCurveTo(-0.28, -1.54, 0, -1.56);
  c.closePath();
  const bg = c.createLinearGradient(0, -1.52, 0, 0);
  bg.addColorStop(0, '#2a1660'); bg.addColorStop(0.45, '#130a30'); bg.addColorStop(1, '#07051a');
  c.fillStyle = bg; c.fill();
  const rim = (w) => { c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba('#8a6bff', 0.72); c.lineWidth = w || 0.045; c.stroke(); c.restore(); };
  const dark = (a, b) => { const gg = c.createLinearGradient(0, -1.78, 0, -0.94); gg.addColorStop(0, a || '#33206e'); gg.addColorStop(1, b || '#0b0624'); c.fillStyle = gg; c.fill(); };
  const glowEyes = (ex1, ey1, r1, ex2, ey2, r2) => {
    const eg = 0.85 + 0.15 * Math.sin(t * 9);
    for (const e of [[ex2, ey2, r2], [ex1, ey1, r1]]) {
      c.fillStyle = rgba('#b79cff', 0.32 * eg); c.beginPath(); c.ellipse(e[0], e[1], e[2] * 1.9, e[2] * 1.24, 0, 0, TAU); c.fill();
      c.fillStyle = rgba('#f3e7ff', eg); c.beginPath(); c.ellipse(e[0], e[1], e[2], e[2] * 0.64, 0.2, 0, TAU); c.fill();
    }
  };
  rim(0.05);

  /* ---- per-skin spectral silhouette ---- */
  if (skin === 'dosa') {
    // head under the gat
    c.beginPath(); c.ellipse(0.02, -1.24, 0.21, 0.21, 0, 0, TAU); dark(); rim();
    // gat crown
    c.beginPath();
    c.moveTo(-0.13, -1.40); c.quadraticCurveTo(-0.145, -1.62, -0.115, -1.70);
    c.quadraticCurveTo(0.02, -1.76, 0.16, -1.70); c.quadraticCurveTo(0.19, -1.62, 0.175, -1.40); c.closePath();
    dark('#3a2280', '#120a36'); rim();
    c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba('#6a4fd8', 0.6); c.lineWidth = 0.024;
    c.beginPath(); c.moveTo(-0.118, -1.54); c.quadraticCurveTo(0.02, -1.56, 0.165, -1.54); c.stroke();
    c.beginPath(); c.moveTo(-0.125, -1.63); c.quadraticCurveTo(0.02, -1.655, 0.17, -1.63); c.stroke(); c.restore();
    // wide gat brim
    c.beginPath(); c.ellipse(0.02, -1.40, 0.50, 0.095, -0.02, 0, TAU); dark('#33206e', '#0a0520'); rim();
    // gat-kkeun beaded cord
    c.save(); c.strokeStyle = rgba('#a98cff', 0.7); c.lineWidth = 0.022; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0.36, -1.34); c.quadraticCurveTo(0.30, -1.06, 0.10, -1.00); c.quadraticCurveTo(-0.14, -1.04, -0.28, -1.34); c.stroke(); c.restore();
    for (const bd of [[0.32, -1.24], [0.215, -1.045], [0.10, -1.00], [-0.03, -1.015], [-0.17, -1.10], [-0.27, -1.27]]) {
      c.beginPath(); c.arc(bd[0], bd[1], 0.028, 0, TAU); c.fillStyle = rgba('#c4a6ff', 0.9); c.fill();
    }
    glowEyes(0.11, -1.24, 0.05, -0.045, -1.235, 0.036);
  } else if (skin === 'hoodie') {
    // flowing mint scarf ribbon trailing left
    c.beginPath();
    c.moveTo(-0.30, -1.12);
    c.quadraticCurveTo(-0.58, -1.06 + Math.sin(t * 7) * 0.05, -0.72, -1.20 + Math.sin(t * 8.2) * 0.06);
    c.quadraticCurveTo(-0.56, -1.16, -0.30, -1.02);
    c.closePath(); dark('#2f1a6a', '#0b0624'); rim(0.035);
    // big round hood
    c.beginPath(); c.ellipse(0.02, -1.25, 0.305, 0.295, 0, 0, TAU); dark(); rim();
    // wing tufts on the hood sides
    for (const tf of [[-0.27, -1.22, Math.PI - 0.28, 0.15], [-0.27, -1.17, Math.PI + 0.20, 0.13], [0.28, -1.24, -0.26, 0.14], [0.28, -1.19, 0.24, 0.12]]) {
      const bx = tf[0], by = tf[1], fa = tf[2], fl = tf[3];
      const dx = Math.cos(fa), dy = Math.sin(fa), nx = -dy, ny = dx;
      c.beginPath();
      c.moveTo(bx + nx * 0.045, by + ny * 0.045);
      c.quadraticCurveTo(bx + dx * fl * 0.6 + nx * 0.06, by + dy * fl * 0.6 + ny * 0.06, bx + dx * fl, by + dy * fl);
      c.quadraticCurveTo(bx + dx * fl * 0.6 - nx * 0.06, by + dy * fl * 0.6 - ny * 0.06, bx - nx * 0.045, by - ny * 0.045);
      c.closePath(); dark('#30206a', '#0c0726'); rim(0.035);
    }
    // face opening
    c.beginPath(); c.ellipse(0.055, -1.185, 0.16, 0.16, 0, 0, TAU); c.fillStyle = '#05030f'; c.fill();
    // duck bill on top of the hood
    c.beginPath();
    c.moveTo(0.12, -1.43); c.quadraticCurveTo(0.33, -1.53, 0.44, -1.42);
    c.quadraticCurveTo(0.475, -1.36, 0.39, -1.34); c.quadraticCurveTo(0.25, -1.325, 0.12, -1.385); c.closePath();
    dark('#3a2280', '#150c38'); rim();
    // hood's duck eyes (violet glints)
    c.fillStyle = rgba('#b79cff', 0.95);
    c.beginPath(); c.arc(0.035, -1.47, 0.03, 0, TAU); c.fill();
    c.beginPath(); c.arc(0.142, -1.48, 0.025, 0, TAU); c.fill();
    // top feather tuft
    for (let i = 0; i < 3; i++) {
      const ba = -Math.PI / 2 - 0.42 + i * 0.36;
      const bx = -0.035 + i * 0.045, by = -1.53;
      const dx = Math.cos(ba), dy = Math.sin(ba), nx = -dy, ny = dx;
      c.beginPath();
      c.moveTo(bx + nx * 0.034, by + ny * 0.034);
      c.quadraticCurveTo(bx + dx * 0.07 + nx * 0.048, by + dy * 0.07 + ny * 0.048, bx + dx * 0.125, by + dy * 0.125);
      c.quadraticCurveTo(bx + dx * 0.07 - nx * 0.048, by + dy * 0.07 - ny * 0.048, bx - nx * 0.034, by - ny * 0.034);
      c.closePath(); dark('#30206a', '#0c0726'); rim(0.03);
    }
    glowEyes(0.125, -1.185, 0.05, -0.015, -1.19, 0.038);
  } else {
    // duck: tail feather fan + round head + bill + crest + headband tails
    for (let i = 0; i < 3; i++) {
      const a2 = Math.PI + 0.12 + i * 0.26;
      const dx = Math.cos(a2), dy = Math.sin(a2), nx = -dy, ny = dx;
      const ax = -0.22, ay = -0.55, len = 0.34;
      c.beginPath();
      c.moveTo(ax + nx * 0.04, ay + ny * 0.04);
      c.quadraticCurveTo(ax + dx * len * 0.55 + nx * 0.09, ay + dy * len * 0.55 + ny * 0.09, ax + dx * len, ay + dy * len);
      c.quadraticCurveTo(ax + dx * len * 0.55 - nx * 0.09, ay + dy * len * 0.55 - ny * 0.09, ax - nx * 0.04, ay - ny * 0.04);
      c.closePath(); dark('#30206a', '#0c0726'); rim(0.035);
    }
    // headband tails trailing left
    for (let i = 0; i < 2; i++) {
      const ba = Math.PI - 0.18 + i * 0.24;
      const dx = Math.cos(ba), dy = Math.sin(ba), nx = -dy, ny = dx;
      const ax = -0.20, ay = -1.33, len = 0.40 + i * 0.04;
      c.beginPath();
      c.moveTo(ax + nx * 0.04, ay + ny * 0.04);
      c.quadraticCurveTo(ax + dx * len * 0.5 + nx * (0.08 + Math.sin(t * 8 + i) * 0.05), ay + dy * len * 0.5 + ny * (0.08 + Math.sin(t * 8 + i) * 0.05), ax + dx * len, ay + dy * len);
      c.quadraticCurveTo(ax + dx * len * 0.5 - nx * 0.03, ay + dy * len * 0.5 - ny * 0.03, ax - nx * 0.04, ay - ny * 0.04);
      c.closePath(); dark('#33206e', '#0c0726'); rim(0.035);
    }
    // round duck head
    c.beginPath(); c.ellipse(0.03, -1.23, 0.262, 0.252, 0, 0, TAU); dark(); rim();
    // crest feathers
    for (let i = 0; i < 3; i++) {
      const ba = -Math.PI / 2 - 0.40 + i * 0.36;
      const bx = -0.03 + i * 0.045, by = -1.44;
      const dx = Math.cos(ba), dy = Math.sin(ba), nx = -dy, ny = dx;
      c.beginPath();
      c.moveTo(bx + nx * 0.034, by + ny * 0.034);
      c.quadraticCurveTo(bx + dx * 0.08 + nx * 0.05, by + dy * 0.08 + ny * 0.05, bx + dx * 0.14, by + dy * 0.14);
      c.quadraticCurveTo(bx + dx * 0.08 - nx * 0.05, by + dy * 0.08 - ny * 0.05, bx - nx * 0.034, by - ny * 0.034);
      c.closePath(); dark('#30206a', '#0c0726'); rim(0.03);
    }
    // big duck bill
    c.beginPath();
    c.moveTo(0.22, -1.275); c.quadraticCurveTo(0.42, -1.36, 0.55, -1.24);
    c.quadraticCurveTo(0.585, -1.17, 0.50, -1.145); c.quadraticCurveTo(0.34, -1.13, 0.22, -1.20); c.closePath();
    dark('#3a2280', '#150c38'); rim();
    glowEyes(0.15, -1.265, 0.055, -0.045, -1.255, 0.04);
  }

  // cloak folds + drifting wisps (lighter)
  c.save(); c.globalCompositeOperation = 'lighter';
  c.strokeStyle = rgba('#6a4fd8', 0.5); c.lineWidth = 0.03;
  c.beginPath(); c.moveTo(-0.22, -1.0); c.quadraticCurveTo(-0.30, -0.6, -0.22, -0.18); c.stroke();
  c.beginPath(); c.moveTo(0.22, -1.0); c.quadraticCurveTo(0.30, -0.6, 0.24, -0.18); c.stroke();
  for (let i = 0; i < 5; i++) {
    const kk = ((t * 0.42 + i / 5) % 1);
    const wx = (h1(i * 3.1) - 0.5) * 0.72 + Math.sin(t * 3 + i) * 0.06;
    const wy = -0.2 - kk * 1.55;
    const wa = 0.4 * (1 - kk) * Math.min(1, kk * 4);
    c.fillStyle = rgba('#8a6bff', wa);
    c.beginPath(); c.ellipse(wx, wy, 0.10 + 0.08 * kk, 0.17 + 0.14 * kk, 0, 0, TAU); c.fill();
  }
  c.restore();
  c.restore();
}


/* ---------- 2회차(집중 연타·천벌·일필휘지·정조준·황천의 부름) 헬퍼 ---------- */
function ellipseRing(c, x, y, r, col, alpha, lw) {
  if (alpha <= 0 || r <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter';
  c.strokeStyle = rgba(col, Math.min(1, alpha)); c.lineWidth = lw || 2;
  c.beginPath(); c.ellipse(x, y, r, r * W.PY, 0, 0, TAU); c.stroke();
  c.restore();
}
function lightPillar(c, x, y, h, w, alpha, c1, c2) {
  if (alpha <= 0 || h <= 0 || w <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter';
  const g = c.createLinearGradient(0, y, 0, y - h);
  g.addColorStop(0, rgba(c1, 0.95 * alpha)); g.addColorStop(0.35, rgba(c2, 0.75 * alpha)); g.addColorStop(1, rgba(c2, 0));
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(x - w, y); c.lineTo(x - w * 0.32, y - h); c.lineTo(x + w * 0.32, y - h); c.lineTo(x + w, y); c.closePath(); c.fill();
  c.restore();
}
function crossFlare(c, x, y, R, col, core, alpha, rot) {
  if (alpha <= 0 || R <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter'; c.translate(x, y); c.rotate(rot || 0);
  const ray = (len, wid, a, cc) => {
    c.fillStyle = rgba(cc, Math.min(1, a));
    c.beginPath(); c.moveTo(-len, 0); c.quadraticCurveTo(0, -wid, len, 0); c.quadraticCurveTo(0, wid, -len, 0); c.closePath(); c.fill();
  };
  ray(R * 1.5, R * 0.16, 0.75 * alpha, col);
  ray(R * 0.9, R * 0.1, 0.85 * alpha, col);
  c.rotate(Math.PI / 2); ray(R * 1.05, R * 0.12, 0.7 * alpha, col);
  c.rotate(-Math.PI / 4); ray(R * 0.55, R * 0.07, 0.6 * alpha, col);
  c.rotate(Math.PI / 2); ray(R * 0.55, R * 0.07, 0.6 * alpha, col);
  c.fillStyle = rgba(core, Math.min(1, 0.95 * alpha)); c.beginPath(); c.arc(0, 0, R * 0.22, 0, TAU); c.fill();
  c.restore();
}
function jagCracks(c, x, y, p, alpha, n, seed, R, col) {
  if (p <= 0 || alpha <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter'; c.lineJoin = 'round'; c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * TAU + (h1(i * 2.7 + seed) - 0.5) * 0.5;
    const len = R * (0.55 + 0.45 * h1(i * 3.3 + seed)) * eout(Math.min(1, p * 1.8));
    c.strokeStyle = rgba(col, Math.min(1, alpha * (0.55 + 0.4 * h1(i + seed))));
    c.lineWidth = Math.max(1, W.U * 0.075 * (1.3 - p * 0.6));
    c.beginPath();
    c.moveTo(x, y);
    const steps = 5;
    for (let s = 1; s <= steps; s++) {
      const k = s / steps;
      const j = (h1(i * 7.1 + s * 3.7 + seed) - 0.5) * 0.5;
      c.lineTo(x + Math.cos(ang + j) * len * k, y + Math.sin(ang + j) * len * k * W.PY);
    }
    c.stroke();
  }
  c.restore();
}
function inkSplash(c, x, y, p, R, seed, alpha) {
  if (p <= 0 || p >= 1 || alpha <= 0) return;
  c.save();
  const k = eout(Math.min(1, p * 2.5));
  for (let i = 0; i < 14; i++) {
    const ang = h1(i * 2.1 + seed) * TAU;
    const d = R * (0.25 + 0.75 * h1(i * 4.3 + seed)) * k;
    const r = R * (0.14 + 0.2 * h1(i * 1.7 + seed)) * (1 - p * 0.4);
    const px = x + Math.cos(ang) * d, py = y + Math.sin(ang) * d * 0.8;
    c.fillStyle = rgba('#14100c', Math.min(1, alpha * (0.75 - 0.35 * p)));
    c.beginPath();
    for (let s = 0; s < 8; s++) {
      const a2 = s / 8 * TAU;
      const rr2 = r * (0.7 + 0.5 * h1(i * 3.3 + s + seed));
      const qx = px + Math.cos(a2) * rr2, qy = py + Math.sin(a2) * rr2;
      if (s === 0) c.moveTo(qx, qy); else c.lineTo(qx, qy);
    }
    c.closePath(); c.fill();
  }
  c.restore();
}
function brushStroke(c, x0, y0, x1, y1, w, p, pal, alpha) {
  if (p <= 0 || alpha <= 0 || w <= 0) return;
  const k = eout(Math.min(1, p));
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L;
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  const layers = [[1.5, pal.glow, 0.35 * alpha], [1.0, pal.mid, 0.85 * alpha], [0.55, pal.core, 0.9 * alpha]];
  for (const Lr of layers) {
    c.strokeStyle = rgba(Lr[1], Math.min(1, Lr[2]));
    c.lineWidth = w * Lr[0];
    c.beginPath(); c.moveTo(x0, y0);
    for (let i = 1; i <= 6; i++) {
      const t = i / 6 * k;
      const wob = Math.sin(t * 9 + (pal.seed || 0)) * w * 0.18;
      c.lineTo(x0 + dx * t + nx * wob, y0 + dy * t + ny * wob);
    }
    c.stroke();
  }
  c.restore();
}
function drawCrossbow(c, x, y, ang, L, alpha) {
  if (alpha <= 0 || L <= 0) return;
  c.save(); c.translate(x, y); c.rotate(ang); c.globalAlpha = Math.min(1, alpha);
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = '#8a5a2a'; c.lineWidth = L * 0.13;
  c.beginPath(); c.moveTo(L * 0.12, -L * 0.46); c.quadraticCurveTo(-L * 0.28, 0, L * 0.12, L * 0.46); c.stroke();
  c.strokeStyle = '#e8c15a'; c.lineWidth = L * 0.05;
  c.beginPath(); c.moveTo(L * 0.12, -L * 0.46); c.quadraticCurveTo(-L * 0.28, 0, L * 0.12, L * 0.46); c.stroke();
  c.save(); c.globalCompositeOperation = 'lighter';
  c.strokeStyle = rgba('#7ee04a', 0.5); c.lineWidth = L * 0.2;
  c.beginPath(); c.moveTo(L * 0.12, -L * 0.46); c.quadraticCurveTo(-L * 0.28, 0, L * 0.12, L * 0.46); c.stroke();
  c.restore();
  c.strokeStyle = '#6a4a22'; c.lineWidth = L * 0.10;
  c.beginPath(); c.moveTo(-L * 0.30, 0); c.lineTo(L * 0.62, 0); c.stroke();
  c.strokeStyle = 'rgba(230,255,210,0.9)'; c.lineWidth = Math.max(1.2, L * 0.025);
  c.beginPath(); c.moveTo(L * 0.12, -L * 0.46); c.lineTo(-L * 0.30, 0); c.lineTo(L * 0.12, L * 0.46); c.stroke();
  c.strokeStyle = '#dfffc8'; c.lineWidth = L * 0.045;
  c.beginPath(); c.moveTo(-L * 0.30, 0); c.lineTo(L * 0.95, 0); c.stroke();
  c.fillStyle = '#f2ffe0';
  c.beginPath(); c.moveTo(L * 1.12, 0); c.lineTo(L * 0.86, -L * 0.09); c.lineTo(L * 0.86, L * 0.09); c.closePath(); c.fill();
  c.restore();
}
function drawFanProp(c, x, y, ang, r, alpha) {
  if (alpha <= 0 || r <= 0) return;
  c.save(); c.translate(x, y); c.rotate(ang); c.globalAlpha = Math.min(1, alpha);
  c.fillStyle = 'rgba(200,40,40,0.9)';
  c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, -0.95, 0.95); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,200,120,0.95)'; c.lineWidth = Math.max(1, r * 0.06);
  c.beginPath(); c.arc(0, 0, r, -0.95, 0.95); c.stroke();
  c.lineWidth = Math.max(1, r * 0.035); c.strokeStyle = 'rgba(255,220,160,0.7)';
  for (let i = -2; i <= 2; i++) {
    const a2 = i * 0.42;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a2) * r, Math.sin(a2) * r); c.stroke();
  }
  c.restore();
}

/* ---------- 3회차 절명 헬퍼 ---------- */
function jeolSweep(c, cx, cy, R, a0, a1, thick, p, pal, sq) {
  if (p <= 0 || p >= 1 || R <= 0) return;
  const k = eout(Math.min(1, p / 0.45));
  const fade = 1 - prog(p, 0.5, 1);
  const end = lerp(a0, a1, k);
  const N = 26;
  c.save(); c.globalCompositeOperation = 'lighter';
  c.translate(cx, cy); c.scale(1, sq != null ? sq : 0.82);
  const band = (widK, col, al) => {
    c.beginPath();
    for (let i = 0; i <= N; i++) {
      const f = i / N; const ang = lerp(a0, end, f);
      const w = thick * widK * Math.sin(Math.PI * f);
      const x = Math.cos(ang) * (R + w), y = Math.sin(ang) * (R + w);
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    for (let i = N; i >= 0; i--) {
      const f = i / N; const ang = lerp(a0, end, f);
      const w = thick * widK * Math.sin(Math.PI * f) * 0.55;
      c.lineTo(Math.cos(ang) * (R - w), Math.sin(ang) * (R - w));
    }
    c.closePath();
    c.fillStyle = rgba(col, Math.min(1, Math.max(0, al * fade)));
    c.fill();
  };
  band(1.55, pal.glow, 0.5);
  band(1.0, pal.mid, 0.8);
  band(0.45, pal.core, 0.95);
  c.restore();
}
function jeolShadow(c, x, y, s, rot, alpha, t, seed) {
  if (alpha <= 0 || s <= 0) return;
  c.save();
  c.translate(x, y); c.rotate(rot + Math.sin(t * 6 + seed) * 0.04);
  c.globalAlpha = Math.min(1, alpha);
  const sp0 = Math.sin(t * 7 + seed) * 0.06;
  c.beginPath();
  c.moveTo(-0.52 * s, 0);
  c.quadraticCurveTo(-0.62 * s, -0.48 * s, -0.22 * s, -0.86 * s);
  c.lineTo(-0.06 * s, -0.60 * s);
  c.lineTo(0.10 * s, -1.02 * s + sp0 * s);
  c.lineTo(0.30 * s, -0.58 * s);
  c.quadraticCurveTo(0.60 * s, -0.44 * s, 0.52 * s, 0);
  c.closePath();
  const g = c.createLinearGradient(0, 0, 0, -1.05 * s);
  g.addColorStop(0, '#1b0f42'); g.addColorStop(0.6, '#2f1a6e'); g.addColorStop(1, '#5b3bb8');
  c.fillStyle = g; c.fill();
  c.save(); c.globalCompositeOperation = 'lighter';
  c.strokeStyle = rgba('#c4a6ff', 0.85); c.lineWidth = Math.max(1.2, s * 0.035); c.lineJoin = 'round'; c.stroke();
  c.restore();
  c.strokeStyle = rgba('#8f6cff', 0.55); c.lineWidth = Math.max(1, s * 0.022); c.lineJoin = 'round';
  c.beginPath(); c.moveTo(-0.18 * s, -0.12 * s); c.lineTo(0.02 * s, -0.42 * s); c.lineTo(-0.08 * s, -0.62 * s); c.stroke();
  c.beginPath(); c.moveTo(0.14 * s, -0.10 * s); c.lineTo(0.30 * s, -0.40 * s); c.stroke();
  c.restore();
}

/* ---------- 집중 연타 (0돌 / 6돌) ---------- */
function jipjungDraw(c, a, S, six) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM.jipjung[0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const GAUNT = six ? '#c884ff' : '#ff7a2a';
  const TINT = six ? '#9a5cf0' : '#f2491f';
  const hits = S.tier.hits, q = hits.slice(0, 5), hf = hits[5];
  const tFirst = q[0].at, tLast = q[4].at, tFinal = hf.at, total = S.tier.total;
  const tFlurryEnd = tLast + 0.16;
  const tWind = tFinal - 0.16;
  const arc = six ? PAL_JIP6.arc : PAL_JIP.arc;
  const punch = six ? PAL_JIP6.punch : PAL_JIP.punch;
  const bigP = six ? PAL_JIP6.big : PAL_JIP.big;
  drawAllDummies(c, a, S);
  const tintK = prog(a, 0.01, 0.05) * (1 - prog(a, total - 0.25, total));
  // hero
  let hx0 = ox, hy0 = oy, st = 'charge', alpha = 1, glowK = 0.5;
  if (a < tFirst) {
    st = a < 0.03 ? 'boxer' : 'charge';
  } else if (a < tFlurryEnd) {
    let qi = 0; for (let i = 0; i < 5; i++) if (a >= q[i].at) qi = i;
    st = (qi % 2 === 0) ? 'flurryA' : 'flurryB';
    hx0 = ox + Math.cos(ATK_ANG) * U * 0.10; hy0 = oy + Math.sin(ATK_ANG) * U * 0.10;
    glowK = 0.75;
  } else if (a < tWind) {
    st = a < tFlurryEnd + 0.14 ? 'recoil' : 'poised'; glowK = 0.35;
  } else if (a < tFinal - 0.03) {
    const k = eout(prog(a, tWind, tFinal - 0.03));
    st = k < 0.5 ? 'charge' : 'lunge';
    hx0 = ox + Math.cos(ATK_ANG) * U * 0.55 * k; hy0 = oy + Math.sin(ATK_ANG) * U * 0.55 * k;
    glowK = 0.8;
  } else if (a < tFinal + 0.10) {
    st = 'punch1';
    hx0 = ox + Math.cos(ATK_ANG) * U * 0.55; hy0 = oy + Math.sin(ATK_ANG) * U * 0.55;
    alpha = 1 - prog(a, tFinal + 0.06, tFinal + 0.10);
    glowK = 0.9;
  } else {
    const kb = prog(a, tFinal + 0.12, tFinal + 0.24);
    st = 'poised'; alpha = kb; glowK = 0.3;
  }
  if (alpha > 0.01) drawHero(c, hx0, hy0, { stance: st, t: a * 5, alpha: alpha, tint: TINT, tintK: tintK * 0.75, gaunt: GAUNT, glowCol: six ? '#c884ff' : '#ff9a4a', glowK: glowK * (1 - prog(a, total - 0.2, total)) * alpha });
  // charge orb during windup
  const kc = prog(a, 0, tFirst);
  if (kc > 0 && kc < 1) {
    const R = U * (0.35 + 0.55 * eout(kc));
    addGlow(c, ox, oy - U * 0.6, R * 1.6, six ? '#a45cff' : '#ff7a2a', 0.6 * Math.sin(kc * Math.PI));
    ellipseRing(c, ox, oy, R, six ? '#c884ff' : '#ff9a4a', 0.7 * Math.sin(kc * Math.PI), 2.2);
    if (six) drawVortex(c, ox, oy - U * 0.55, R, a * 12, 0.35 * Math.sin(kc * Math.PI), PAL_JIP6.vortex);
    sparks(c, ox, oy - U * 0.5, a, 0, tFirst, 12, six ? ['#d9b8ff', '#a45cff', '#ffffff'] : ['#ffd27a', '#ff8a3a'], { speed: 1.2, up: 1.0, arc: 1.4, dir: -Math.PI / 2, size: 2, seed: 71 });
  }
  // windup crescent just before the first punch
  if (a >= tFirst - 0.05 && a < tFirst + 0.10) {
    const p = prog(a, tFirst - 0.05, tFirst + 0.10);
    crescent(c, ox + Math.cos(ATK_ANG) * U * 0.5, oy - U * 0.6 + Math.sin(ATK_ANG) * U * 0.2, U * 1.0, ATK_ANG, 0.85, U * 0.2, p, arc);
  }
  // five quick punches
  for (let i = 0; i < 5; i++) {
    const h = q[i]; const age = a - h.at;
    if (age < 0 || age > 0.20) continue;
    const p = age / 0.20;
    const side = (i % 2 === 0) ? 1 : -1;
    crescent(c, dx, dcy, U * (1.05 + 0.1 * (i % 2)), ATK_ANG + side * 0.75 + (p - 0.5) * 0.5, 0.78, U * 0.24, p, arc);
    starBurst(c, dx + (i % 2 ? 4 : -3), dcy, p, U * 0.82, punch);
    const kf = eout(Math.min(1, p * 3));
    const fx = lerp(ox + Math.cos(ATK_ANG) * U * 0.5, dx - Math.cos(ATK_ANG) * U * 0.5, kf);
    const fy = lerp(oy - U * 0.62, dcy, kf);
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    c.strokeStyle = rgba(six ? '#e2c8ff' : '#ffe2b0', 0.8 * (1 - p)); c.lineWidth = U * 0.11;
    c.beginPath(); c.moveTo(fx - Math.cos(ATK_ANG) * U * 0.5, fy - Math.sin(ATK_ANG) * U * 0.16); c.lineTo(fx, fy); c.stroke();
    c.strokeStyle = rgba('#ffffff', 0.55 * (1 - p)); c.lineWidth = U * 0.04;
    c.beginPath(); c.moveTo(fx - Math.cos(ATK_ANG) * U * 0.42, fy - Math.sin(ATK_ANG) * U * 0.13); c.lineTo(fx, fy); c.stroke();
    c.restore();
    sparks(c, dx, dcy, a, h.at, 0.20, 8, six ? ['#f0e0ff', '#c884ff', '#ffffff'] : ['#ffe9b0', '#ffb35a', '#ffffff'], { speed: 3.8, arc: 2.2, dir: ATK_ANG, size: 2, seed: i * 13 + 7 });
    addGlow(c, dx, dcy, U * (0.75 + 0.4 * p), six ? '#a45cff' : '#ff9a4a', 0.4 * (1 - p));
  }
  // lingering glow after the flurry
  if (a >= tLast && a < tFlurryEnd + 0.12) {
    const k = 1 - prog(a, tLast, tFlurryEnd + 0.12);
    if (k > 0) addGlow(c, dx, dcy, U * (0.9 + 0.2 * (1 - k)), six ? '#b07aff' : '#ffb066', 0.32 * k);
  }
  // final blow windup: flame orb hovers above the dummy + crescent comes in
  if (a >= tWind && a < tFinal + 0.02) {
    const kw = prog(a, tWind, tFinal);
    const ox2 = dx - Math.cos(ATK_ANG) * U * 0.25, oy2 = dcy - U * 0.25;
    const R = U * (0.3 + 0.55 * eout(kw));
    addGlow(c, ox2, oy2, R * 1.7, six ? '#e6d4ff' : '#ffca6a', 0.85 * (0.4 + 0.6 * kw));
    addGlow(c, ox2, oy2, R * 0.95, '#fff3d0', 0.8 * kw);
    for (let i = 0; i < 7; i++) {
      const fx = ox2 + (h1(i * 3.1 + 4) - 0.5) * R * 1.6;
      const fh = R * (0.9 + 0.9 * h1(i * 1.7 + 9)) * (0.5 + 0.5 * kw);
      const sway = Math.sin(a * 22 + i) * R * 0.12;
      const col = six ? (i % 2 ? '#c884ff' : '#f0e0ff') : (i % 2 ? '#ffd27a' : '#ff8a3a');
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.8 * kw;
      const fg = c.createLinearGradient(0, oy2, 0, oy2 - fh);
      fg.addColorStop(0, rgba(col, 0.9)); fg.addColorStop(1, rgba(col, 0));
      c.fillStyle = fg;
      c.beginPath(); c.moveTo(fx - R * 0.14, oy2 + R * 0.2);
      c.quadraticCurveTo(fx - R * 0.05, oy2 - fh * 0.5, fx + sway, oy2 - fh);
      c.quadraticCurveTo(fx + R * 0.06, oy2 - fh * 0.5, fx + R * 0.14, oy2 + R * 0.2);
      c.closePath(); c.fill(); c.restore();
    }
    const kcr = prog(a, tWind + 0.02, tFinal - 0.01);
    crescent(c, lerp(ox + Math.cos(ATK_ANG) * U * 1.0, dx, eout(kcr)), dcy + U * 0.1, U * 1.35, ATK_ANG, 1.0, U * 0.32, kcr, six ? PAL_JIP6.crimson : PAL_JIP.crimson);
    if (a >= tFinal - 0.03) addGlow(c, ox2, oy2, U * 2.2, '#ffffff', 0.7);
  }
  // final blast
  const age = a - tFinal;
  if (age >= 0) {
    FX.flash = Math.max(FX.flash, (six ? 0.18 : 0.16) * (1 - prog(age, 0, 0.10)));
    starBurst(c, dx, dcy, age / 0.34, U * (six ? 1.6 : 1.4), bigP);
    for (const off of [0, 0.07]) {
      const kr = prog(age, off, off + 0.32);
      if (kr > 0 && kr < 1) ellipseRing(c, dx, dy, U * (0.5 + 2.6 * eout(kr)), six ? '#e6d4ff' : '#ffd08a', 0.6 * (1 - kr), 3 * (1 - kr) + 1);
    }
    const ks = prog(age, 0.03, 0.10) * (1 - prog(age, total - tFinal - 0.08, total - tFinal));
    if (ks > 0) {
      const spR = U * (six ? 1.25 : 1.05) * eout(prog(age, 0.03, 0.14));
      c.save();
      const g = c.createRadialGradient(dx, dcy, spR * 0.1, dx, dcy, spR);
      g.addColorStop(0, rgba(six ? '#ffd0a0' : '#ffb060', 0.55 * ks));
      g.addColorStop(0.55, rgba(six ? '#7a1a10' : '#5a2010', 0.82 * ks));
      g.addColorStop(1, rgba('#1a0806', 0));
      c.fillStyle = g; c.beginPath(); c.arc(dx, dcy, spR, 0, TAU); c.fill();
      c.strokeStyle = rgba(six ? '#ff8a5a' : '#d86a3a', 0.6 * ks); c.lineWidth = 2;
      c.beginPath(); c.arc(dx, dcy, spR * 0.86, Math.PI * 0.1, Math.PI * 0.9); c.stroke();
      c.restore();
      if (six) {
        c.save(); c.fillStyle = rgba('#5a0f0a', 0.5 * ks * (1 - prog(age, 0.18, total - tFinal)));
        c.beginPath(); c.ellipse(dx, dy + U * 0.05, U * 1.5, U * 1.5 * W.PY, 0, 0, TAU); c.fill(); c.restore();
      }
    }
    sparks(c, dx, dcy, a, tFinal, 0.55, 34, six ? ['#f0e0ff', '#c884ff', '#ffb347', '#ffffff'] : ['#ffe9b0', '#ffb35a', '#ff6a2a', '#e0431f'], { speed: 5.8, arc: TAU, up: 1.6, size: 2.4, seed: 91 });
    smoke(c, dx, dy - U * 0.4, a, tFinal + 0.02, 0.5, 7, six ? '#4a2a6a' : '#8a2a18', 0.55, 1.1, 0.45, 51, 0.45);
  }
}

/* ---------- 황천의 부름 (0돌 / 6돌) ---------- */
function hwangDraw(c, a, S, six) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const C0 = sp(WARD_C); const cx = C0[0], cy = C0[1];
  const rM = six ? 6 : 4;
  const R = rM * U;
  const total = S.tier.total;
  const hits = S.tier.hits;
  const kin = prog(a, 0, 0.12);
  const kout = 1 - prog(a, total - 0.55, total);
  const env = Math.min(kin, kout);
  const rw = R * (0.45 + 0.55 * eout(kin)) * (0.92 + 0.08 * kout);
  /* v7: 바닥 장판(황천의 늪)은 캐릭터·허수아비보다 먼저(아래) 그려서 캐릭터를 가리지 않는다 */
  if (env > 0) {
    c.save();
    c.beginPath(); c.ellipse(cx, cy, rw, rw * W.PY, 0, 0, TAU);
    c.save(); c.clip();
    const g = c.createRadialGradient(cx, cy, rw * 0.05, cx, cy, rw);
    g.addColorStop(0, rgba('#2a0508', 0.86 * env)); g.addColorStop(0.55, rgba('#7a1210', 0.72 * env)); g.addColorStop(1, rgba('#c8381a', 0.55 * env));
    c.fillStyle = g; c.fillRect(cx - rw, cy - rw * W.PY, rw * 2, rw * 2 * W.PY);
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const rr2 = rw * (0.28 + i * 0.18);
      const st = a * (0.9 + i * 0.25) + i * 2.1;
      c.strokeStyle = rgba('#ff7a4a', 0.16 * env); c.lineWidth = U * 0.12;
      c.beginPath(); c.ellipse(cx, cy, rr2, rr2 * W.PY, 0, st, st + 1.2); c.stroke();
    }
    c.restore();
    c.globalCompositeOperation = 'lighter';
    for (const Lr of [[U * 0.42, '#ff5a2a', 0.28], [U * 0.2, '#ff8a3a', 0.55], [U * 0.07, '#ffe0a0', 0.9]]) {
      c.strokeStyle = rgba(Lr[1], Math.min(1, Lr[2] * env)); c.lineWidth = Lr[0];
      c.beginPath(); c.ellipse(cx, cy, rw, rw * W.PY, 0, 0, TAU); c.stroke();
    }
    for (let i = 0; i < 4; i++) {
      const ang = i * Math.PI / 2;
      const nx = cx + Math.cos(ang) * rw, ny = cy + Math.sin(ang) * rw * W.PY;
      c.save(); c.translate(nx, ny); c.rotate(Math.PI / 4 + Math.sin(a * 1.5 + i) * 0.15);
      const sz = U * (0.2 + 0.03 * Math.sin(a * 4 + i));
      c.fillStyle = rgba('#ffd07a', 0.9 * env); c.fillRect(-sz, -sz, sz * 2, sz * 2);
      c.restore();
      addGlow(c, nx, ny, U * 0.55, '#ff8a3a', 0.7 * env);
    }
    c.restore();
  }
  drawAllDummies(c, a, S);
  const kcast = prog(a, 0, 0.14) * (1 - prog(a, 0.5, 0.8));
  drawHero(c, ox, oy, { stance: a < 0.35 ? 'charge' : 'poised', t: a * 3.4, glowCol: '#ff5a3a', glowK: 0.35 * kcast + 0.12, tint: '#b02a30', tintK: 0.3 * kcast });
  if (a < 0.6) drawFanProp(c, ox + Math.cos(ATK_ANG) * U * 0.62, oy - U * 0.78 + Math.sin(ATK_ANG) * U * 0.2, ATK_ANG - 0.9, U * 0.55, prog(a, 0, 0.12) * (1 - prog(a, 0.4, 0.6)));
  if (env <= 0) return;
  for (let hi = 0; hi < hits.length; hi++) {
    const h = hits[hi]; const age = a - h.at;
    if (age < 0 || age > 0.5) continue;
    const p = age / 0.5;
    for (let d = 0; d < DUM.hwangcheon.length; d++) {
      const ds = sp(DUM.hwangcheon[d]);
      starBurst(c, ds[0], ds[1] - U * 0.85, p, U * (0.75 + 0.1 * (d % 2)), PAL_HWANG.tick);
    }
    const kr = prog(age, 0, 0.45);
    if (kr > 0 && kr < 1) {
      c.save(); c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rgba('#ffb35a', 0.45 * (1 - kr) * env); c.lineWidth = 2;
      c.beginPath(); c.ellipse(cx, cy, rw * (0.15 + 0.85 * eout(kr)), rw * (0.15 + 0.85 * eout(kr)) * W.PY, 0, 0, TAU); c.stroke();
      c.restore();
    }
    addGlow(c, cx, cy, rw * (0.6 + 0.4 * p), '#ff6a2a', 0.16 * (1 - p) * env);
    sparks(c, cx, cy, a, h.at, 0.45, 12, ['#ffd27a', '#ff8a3a', '#ff5a2a'], { speed: 2.2, arc: TAU, up: 1.4, size: 1.8, seed: hi * 9 + 3 });
  }
}

/* ---------- 4회차 연타 헬퍼 ---------- */
function fistStreak(c, x0, y0, x1, y1, w, alpha, col, core) {
  if (alpha <= 0 || w <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  c.strokeStyle = rgba(col, Math.min(1, 0.55 * alpha)); c.lineWidth = w;
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  c.strokeStyle = rgba(core || '#ffffff', Math.min(1, 0.8 * alpha)); c.lineWidth = w * 0.42;
  c.beginPath(); c.moveTo(lerp(x0, x1, 0.35), lerp(y0, y1, 0.35)); c.lineTo(x1, y1); c.stroke();
  c.restore();
}
/* 주먹 모양 이펙트 (연타 공용 헬퍼) — 손목 → 손등 → 손가락 마디 4개(앞쪽 너클) → 감긴 엄지 + 뒤로 늘어나는 불꽃·기 잔상.
   angle: 주먹이 꽂히는 방향(rad, 0=오른쪽) · size: 주먹 반지름(캐릭터 키 0.3~0.4배) · pal: { glow, mid, core } */
function drawFistEffect(c, x, y, angle, size, pal, alpha) {
  if (alpha <= 0 || size <= 0) return;
  const s = size, a = Math.min(1, alpha);
  const core = pal.core || '#fff6dc', mid = pal.mid || '#ffb347', glow = pal.glow || '#e0531f';
  const dark = mix(mix(glow, '#1a0604', 0.55), '#000000', 0.25);
  const deep = '#1c0705', hi = mix(core, '#ffffff', 0.35);
  const FING = [-0.57, -0.19, 0.19, 0.57];
  const edge = Math.max(0.8, s * 0.055);
  c.save();
  c.translate(x, y); c.rotate(angle || 0); c.globalAlpha = a;

  /* 1) 궤적 잔상: 진행 방향 반대쪽(-x)으로 길게 뻗는 불꽃·기 줄기 */
  c.save(); c.globalCompositeOperation = 'lighter';
  const bg = c.createRadialGradient(s * 0.1, 0, 0, s * 0.1, 0, s * 2.1);
  bg.addColorStop(0, rgba(mid, 0.42)); bg.addColorStop(0.45, rgba(glow, 0.26)); bg.addColorStop(1, rgba(glow, 0));
  c.fillStyle = bg; c.beginPath(); c.arc(s * 0.1, 0, s * 2.1, 0, TAU); c.fill();
  for (let i = 0; i < 3; i++) {
    const oy = (i - 1) * s * 0.46, w0 = s * (i === 1 ? 0.32 : 0.25);
    const len = s * (i === 1 ? 2.15 : 1.55);
    const ty2 = oy * 1.45;
    const g = c.createLinearGradient(-s * 0.55, 0, -s * 0.55 - len, 0);
    g.addColorStop(0, rgba(core, 0.8)); g.addColorStop(0.24, rgba(mid, 0.82)); g.addColorStop(0.6, rgba(glow, 0.55)); g.addColorStop(1, rgba(glow, 0));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-s * 0.5, oy - w0);
    c.quadraticCurveTo(-s * 0.5 - len * 0.5, oy - w0 * 0.5 + (ty2 - oy) * 0.4, -s * 0.5 - len, ty2);
    c.quadraticCurveTo(-s * 0.5 - len * 0.5, oy + w0 * 0.5 + (ty2 - oy) * 0.4, -s * 0.5, oy + w0);
    c.closePath(); c.fill();
  }
  c.fillStyle = rgba(hi, 0.8);
  for (const st of [[-0.31, 1.95, 0.055], [0.31, 1.7, 0.055], [0.0, 2.35, 0.07]]) {
    const yy = st[0] * s, ln = st[1] * s, hw = st[2] * s;
    c.beginPath(); c.moveTo(-s * 0.62, yy - hw); c.lineTo(-s * 0.62 - ln, yy * 1.35); c.lineTo(-s * 0.62, yy + hw); c.closePath(); c.fill();
  }
  c.restore();

  /* 2) 부위 경로: 손목 · 손등 · 손가락 4개 · 엄지 */
  const pathWrist = () => rr(c, -1.03 * s, -0.48 * s, 0.58 * s, 0.96 * s, 0.2 * s);
  const pathPalm = () => rr(c, -0.70 * s, -0.79 * s, 1.20 * s, 1.58 * s, 0.44 * s);
  const pathFinger = i => rr(c, 0.02 * s, (FING[i] - 0.16) * s, 0.86 * s, 0.32 * s, 0.16 * s);
  const thA = [-0.44 * s, 0.70 * s], thB = [0.46 * s, 0.50 * s], thR = 0.19 * s;
  const pathThumb = () => {
    const th = Math.atan2(thB[1] - thA[1], thB[0] - thA[0]);
    c.beginPath();
    c.arc(thB[0], thB[1], thR, th + Math.PI / 2, th - Math.PI / 2, false);
    c.arc(thA[0], thA[1], thR, th - Math.PI / 2, th + Math.PI / 2, false);
    c.closePath();
  };

  /* 3) 바깥 밝은 테두리(후광) */
  c.save(); c.globalCompositeOperation = 'lighter'; c.lineJoin = 'round';
  for (const pass of [[0.30, mid, 0.5], [0.14, core, 0.66]]) {
    c.lineWidth = pass[0] * s; c.strokeStyle = rgba(pass[1], pass[2]);
    pathWrist(); c.stroke(); pathPalm(); c.stroke();
    for (let i = 0; i < 4; i++) { pathFinger(i); c.stroke(); }
    pathThumb(); c.stroke();
  }
  c.restore();

  /* 4) 본체: 위=뜨거운 금빛 → 아래=그을린 붉은빛 */
  // 손목
  {
    const g = c.createLinearGradient(0, -0.5 * s, 0, 0.5 * s);
    g.addColorStop(0, mix(mid, glow, 0.25)); g.addColorStop(0.45, mix(glow, mid, 0.25)); g.addColorStop(1, mix(glow, deep, 0.55));
    c.fillStyle = g; pathWrist(); c.fill(); c.strokeStyle = rgba(deep, 0.8); c.lineWidth = edge; c.stroke();
    c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba(core, 0.55); c.lineWidth = Math.max(1, s * 0.06); c.lineCap = 'round';
    c.beginPath(); c.moveTo(-0.9 * s, -0.38 * s); c.lineTo(-0.54 * s, -0.38 * s); c.stroke();
    c.restore();
  }
  // 손등(팜)
  {
    const g = c.createLinearGradient(0, -0.8 * s, 0, 0.8 * s);
    g.addColorStop(0, mix(mid, core, 0.25)); g.addColorStop(0.5, mix(mid, glow, 0.55)); g.addColorStop(1, mix(glow, deep, 0.5));
    c.fillStyle = g; pathPalm(); c.fill(); c.strokeStyle = rgba(deep, 0.85); c.lineWidth = edge; c.stroke();
  }
  // 손가락 마디 4개 (앞쪽 너클)
  for (let i = 0; i < 4; i++) {
    const lit = [0.25, 0.12, 0.05, -0.15][i];
    const g = c.createLinearGradient(0, (FING[i] - 0.16) * s, 0, (FING[i] + 0.16) * s);
    g.addColorStop(0, mix(mid, core, 0.28 + lit * 0.42)); g.addColorStop(0.45, mix(mid, glow, 0.4)); g.addColorStop(1, mix(mix(glow, dark, 0.4), deep, 0.3));
    c.fillStyle = g; pathFinger(i); c.fill(); c.strokeStyle = rgba(deep, 0.85); c.lineWidth = edge; c.stroke();
  }
  // 엄지 (손가락 아래를 가로질러 감김)
  {
    const g = c.createLinearGradient(0, 0.4 * s, 0, 0.92 * s);
    g.addColorStop(0, mix(core, mid, 0.45)); g.addColorStop(0.5, mid); g.addColorStop(1, mix(glow, deep, 0.45));
    c.fillStyle = g; pathThumb(); c.fill(); c.strokeStyle = rgba(deep, 0.9); c.lineWidth = edge * 1.15; c.stroke();
  }

  /* 5) 뜨거운 코어 · 너클 하이라이트 · 손등 광택 */
  c.save(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const ky = FING[i] * s - 0.03 * s;
    const g = c.createRadialGradient(0.70 * s, ky, 0, 0.70 * s, ky, s * 0.22);
    g.addColorStop(0, rgba(hi, 0.76)); g.addColorStop(0.5, rgba(core, 0.34)); g.addColorStop(1, rgba(core, 0));
    c.fillStyle = g; c.beginPath(); c.ellipse(0.70 * s, ky, s * 0.18, s * 0.15, 0, 0, TAU); c.fill();
  }
  const hc = c.createRadialGradient(0.38 * s, -0.02 * s, 0, 0.38 * s, -0.02 * s, s * 0.95);
  hc.addColorStop(0, rgba('#ffffff', 0.24)); hc.addColorStop(0.4, rgba(core, 0.18)); hc.addColorStop(1, rgba(core, 0));
  c.fillStyle = hc; c.beginPath(); c.arc(0.38 * s, -0.02 * s, s * 0.95, 0, TAU); c.fill();
  c.lineCap = 'round';
  c.strokeStyle = rgba(hi, 0.55); c.lineWidth = Math.max(1, s * 0.07);
  c.beginPath(); c.moveTo(-0.55 * s, -0.55 * s); c.quadraticCurveTo(-0.1 * s, -0.72 * s, 0.25 * s, -0.62 * s); c.stroke();
  c.strokeStyle = rgba(core, 0.6);
  c.beginPath(); c.moveTo(-0.40 * s, 0.535 * s); c.lineTo(0.38 * s, 0.335 * s); c.stroke();
  c.restore();
  c.restore();
}
function clusterPt(list) {
  let x = 0, y = 0; for (const p of list) { x += p[0]; y += p[1]; }
  return [x / list.length, y / list.length];
}

/* ---------- 난타 (0돌) ---------- */
function nantaDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const DS = DUM.nanta.map(sp);
  const CC = clusterPt(DS); const ccx = CC[0], ccy = CC[1];
  const bcy = ccy - U * 0.62;
  const hits = S.tier.hits;       // 14 = 폭풍 11연타 + 마지막 폭발 3연타
  const total = S.tier.total;
  const tFirst = hits[0].at, tLast = hits[10].at, tFin = hits[11].at;
  drawAllDummies(c, a, S);
  // 주인공
  let hx = ox, hy = oy, st = 'charge', glowK = 0.5, tintK = 0;
  if (a < tFirst) {
    st = a < 0.05 ? 'boxer' : 'charge';
    glowK = 0.35 + 0.5 * prog(a, 0, tFirst);
    tintK = 0.5 * prog(a, 0.02, tFirst);
  } else if (a < tLast + 0.10) {
    let qi = 0; for (let i = 0; i < 11; i++) if (a >= hits[i].at) qi = i;
    st = (qi % 2 === 0) ? 'flurryA' : 'flurryB';
    hx = ox + Math.cos(ATK_ANG) * U * 0.10; hy = oy + Math.sin(ATK_ANG) * U * 0.10 * W.PY;
    glowK = 0.75; tintK = 0.55;
  } else if (a < tFin - 0.03) {
    st = a < tLast + 0.22 ? 'recoil' : 'windup';
    glowK = 0.3 + 0.55 * prog(a, 1.50, tFin - 0.03);
    tintK = 0.5 * (1 - prog(a, tLast + 0.10, tLast + 0.34));
  } else {
    const k = eout(prog(a, tFin - 0.03, tFin + 0.02));
    hx = ox + Math.cos(ATK_ANG) * U * 0.42 * k; hy = oy + Math.sin(ATK_ANG) * U * 0.42 * k * W.PY;
    st = a < tFin + 0.12 ? 'punch1' : 'poised';
    glowK = 0.8 * (1 - prog(a, tFin + 0.10, tFin + 0.22));
    tintK = 0.5 * (1 - prog(a, tFin + 0.08, tFin + 0.24));
  }
  drawHero(c, hx, hy, { stance: st, t: a * 5, tint: '#f2491f', tintK: tintK, gaunt: '#ff8a3a', glowCol: '#ff9a4a', glowK: glowK });
  // 기 모으기
  if (a < 0.30) {
    const kc = prog(a, 0, 0.30);
    addGlow(c, ox, oy - U * 0.6, U * (0.5 + 0.45 * eout(kc)), '#ff8a3a', 0.45 * Math.sin(Math.min(1, kc * 1.2) * Math.PI));
    if (a < 0.12) { FX.flash = Math.max(FX.flash, 0.25 * (1 - prog(a, 0, 0.10))); FX.flashCol = '#ffd08a'; }
    for (let i = 0; i < 2; i++) {
      const ang = a * 10 + i * Math.PI;
      const fx = ox + Math.cos(ang) * U * 0.40, fy = oy - U * 0.56 + Math.sin(ang) * U * 0.16;
      drawFistEffect(c, fx, fy, ang + Math.PI * 0.5, U * 0.17, PAL_YEON.fist, 0.5 + 0.5 * kc);
    }
    ellipseRing(c, ox, oy, U * (0.35 + 0.45 * eout(kc)), '#ffb347', 0.6 * Math.sin(Math.min(1, kc * 1.3) * Math.PI), 2);
  }
  // 폭풍 연타 11회
  for (let i = 0; i < 11; i++) {
    const h = hits[i]; const age = a - h.at;
    if (age < 0 || age > 0.17) continue;
    const p = age / 0.17;
    const di = i % 3; const ds = DS[di];
    const tx = ds[0] + (h1(i * 3.1 + 2) - 0.5) * U * 0.18, ty = ds[1] - U * (0.52 + 0.12 * h1(i * 1.7 + 5));
    const sx = ox + Math.cos(ATK_ANG) * U * 0.35, sy = oy - U * 0.62;
    const kf = eout(Math.min(1, age / 0.075));
    const fx = lerp(sx, tx, kf), fy = lerp(sy, ty, kf) - Math.sin(Math.PI * kf) * U * 0.12;
    const kb = Math.max(0, kf - 0.42);
    fistStreak(c, lerp(sx, tx, kb), lerp(sy, ty, kb), fx, fy, U * 0.16, (1 - p) * 0.9, '#ff8a3a', '#ffe6b0');
    starBurst(c, tx, ty, Math.min(1, p * 1.15), U * 0.27, PAL_YEON.star);
    addGlow(c, tx, ty, U * (0.42 + 0.28 * p), '#ff9a3a', 0.45 * (1 - p));
    drawFistEffect(c, fx, fy, Math.atan2(fy - sy, fx - sx) + (i % 2 ? 0.1 : -0.08), U * (0.20 + 0.03 * (i % 2)), PAL_YEON.fist, 1 - prog(p, 0.72, 1));
    sparks(c, tx, ty, a, h.at, 0.17, 5, ['#fff0c8', '#ffb347', '#ff7a2a'], { speed: 2.6, arc: 2.2, dir: ATK_ANG + Math.PI, up: 0.2, size: 1.5, seed: 31 + i * 7 });
  }
  // 정지·예비
  if (a >= 1.36 && a < tFin + 0.02) {
    const kw = prog(a, 1.44, tFin);
    if (kw > 0) {
      addGlow(c, hx + Math.cos(ATK_ANG) * U * 0.25, hy - U * 0.66, U * (0.3 + 0.45 * eout(kw)), '#ffca6a', 0.65 * kw);
      ellipseRing(c, ccx, ccy, U * lerp(1.7, 0.45, eout(kw)), '#ffd08a', 0.5 * kw, 2.2);
      sparks(c, ox, oy - U * 0.5, a, 1.44, 0.5, 12, ['#ffd27a', '#ff8a3a', '#fff0c8'], { speed: 1.0, up: 1.3, arc: 1.2, dir: -Math.PI / 2, size: 1.8, seed: 77 });
    }
  }
  // 마지막 폭발 (3연타)
  const fa = a - tFin;
  if (fa >= 0) {
    FX.flash = Math.max(FX.flash, 0.30 * (1 - prog(fa, 0, 0.09))); FX.flashCol = '#fff6d8';
    starBurst(c, ccx, bcy - U * 0.15, clamp(fa / 0.42, 0, 1), U * 1.45, PAL_YEON.starBig);
    addGlow(c, ccx, bcy - U * 0.15, U * (1.0 + 1.25 * eout(Math.min(1, fa * 5))), '#ffca6a', 0.9 * (1 - prog(fa, 0.10, 0.36)));
    addGlow(c, ccx, bcy - U * 0.15, U * (0.55 + 0.55 * eout(Math.min(1, fa * 6))), '#fffbe8', 0.85 * (1 - prog(fa, 0.06, 0.22)));
    for (const off of [0, 0.07]) {
      const kr = prog(fa, off, off + 0.20);
      if (kr > 0 && kr < 1) ellipseRing(c, ccx, ccy, U * (0.5 + 1.0 * eout(kr)), '#ffd08a', 0.6 * (1 - kr), 3 * (1 - kr) + 1);
    }
    for (let j = 12; j <= 13; j++) {
      const ha = a - hits[j].at;
      if (ha >= 0 && ha < 0.14) starBurst(c, ccx + (j === 12 ? -U * 0.35 : U * 0.30), bcy - U * 0.05, ha / 0.14, U * 0.70, PAL_YEON.star);
    }
    sparks(c, ccx, bcy, a, tFin, 0.42, 26, ['#fff0c8', '#ffca6a', '#ff8a3a', '#e0431f'], { speed: 4.6, arc: TAU, up: 1.2, size: 2.0, seed: 91 });
    smoke(c, ccx, ccy - U * 0.2, a, tFin + 0.04, 0.42, 7, '#8a4a22', 0.5, 1.0, 0.5, 51, 0.35);
  }
}

/* ---------- 난타 (6돌) ---------- */
function nanta6Draw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const DS = DUM.nanta.map(sp);
  const CC = clusterPt(DS); const ccx = CC[0], ccy = CC[1];
  const bcy = ccy - U * 0.62;
  const hits = S.tier.hits;       // 11연타 + 황금 강타 1 + 마무리 5연격
  const total = S.tier.total;
  const tFirst = hits[0].at, tLast = hits[10].at, tSmash = hits[11].at, tBlast = 2.45;
  drawAllDummies(c, a, S);
  // 주인공
  let hx = ox, hy = oy, st = 'charge', glowK = 0.5, tintK = 0;
  if (a < tFirst) {
    st = a < 0.04 ? 'boxer' : 'charge';
    glowK = 0.35 + 0.5 * prog(a, 0, tFirst); tintK = 0.55 * prog(a, 0.02, tFirst);
  } else if (a < tLast + 0.10) {
    let qi = 0; for (let i = 0; i < 11; i++) if (a >= hits[i].at) qi = i;
    st = (qi % 2 === 0) ? 'flurryA' : 'flurryB';
    hx = ox + Math.cos(ATK_ANG) * U * 0.10; hy = oy + Math.sin(ATK_ANG) * U * 0.10 * W.PY;
    glowK = 0.75; tintK = 0.6;
  } else if (a < tSmash - 0.04) {
    st = a < tLast + 0.2 ? 'recoil' : 'windup';
    glowK = 0.3 + 0.6 * prog(a, 1.30, tSmash - 0.04);
    tintK = 0.5 * (1 - prog(a, tLast + 0.10, tLast + 0.30));
  } else if (a < tSmash + 0.55) {
    st = 'punch1';
    glowK = 0.85 * (1 - prog(a, tSmash + 0.2, tSmash + 0.55));
    tintK = 0.5 * (1 - prog(a, tSmash + 0.2, tSmash + 0.5));
  } else {
    st = 'poised';
    glowK = 0.25 * (1 - prog(a, total - 0.3, total));
    tintK = 0.25 * (1 - prog(a, tSmash + 0.6, tSmash + 0.9));
  }
  drawHero(c, hx, hy, { stance: st, t: a * 5, tint: '#9a5cf0', tintK: tintK, gaunt: '#c884ff', glowCol: '#c884ff', glowK: glowK });
  // 기 모으기: 보라 소용돌이 + 황금 주먹 구체 2개
  if (a < 0.16) {
    const kc = prog(a, 0, 0.14);
    drawVortex(c, ox, oy - U * 0.10, U * (0.35 + 0.3 * eout(kc)), a * 14, 0.75 * Math.sin(Math.min(1, kc * 1.2) * Math.PI), PAL_Y6.vortex);
    if (a < 0.10) { FX.flash = Math.max(FX.flash, 0.3 * (1 - prog(a, 0, 0.08))); FX.flashCol = '#e6d4ff'; }
    for (let i = 0; i < 2; i++) {
      const ang = a * 16 + i * Math.PI;
      const fx = ox + Math.cos(ang) * U * 0.42, fy = oy - U * 0.58 + Math.sin(ang) * U * 0.18;
      drawFistEffect(c, fx, fy, ang + Math.PI * 0.5, U * 0.18, PAL_Y6.fist, 0.55 + 0.45 * kc);
    }
  }
  // 폭풍 연타 11회 (앞쪽 보라 → 뒤쪽 붉은색)
  for (let i = 0; i < 11; i++) {
    const h = hits[i]; const age = a - h.at;
    if (age < 0 || age > 0.17) continue;
    const p = age / 0.17;
    const di = i % 3; const ds = DS[di];
    const tx = ds[0] + (h1(i * 2.7 + 3) - 0.5) * U * 0.18, ty = ds[1] - U * (0.52 + 0.12 * h1(i * 1.3 + 8));
    const sx = ox + Math.cos(ATK_ANG) * U * 0.35, sy = oy - U * 0.62;
    const kf = eout(Math.min(1, age / 0.075));
    const fx = lerp(sx, tx, kf), fy = lerp(sy, ty, kf) - Math.sin(Math.PI * kf) * U * 0.12;
    const red = i >= 7;
    const stPal = red ? PAL_Y6.starRed : PAL_Y6.star;
    const kb = Math.max(0, kf - 0.46);
    fistStreak(c, lerp(sx, tx, kb), lerp(sy, ty, kb), fx, fy, U * 0.19, (1 - p) * 0.95, red ? '#ff7a3a' : '#b06aff', red ? '#ffe0c0' : '#f0e0ff');
    starBurst(c, tx, ty, Math.min(1, p * 1.15), U * 0.29, stPal);
    addGlow(c, tx, ty, U * (0.42 + 0.3 * p), red ? '#ff7a3a' : '#a45cff', 0.45 * (1 - p));
    drawFistEffect(c, fx, fy, Math.atan2(fy - sy, fx - sx) + (i % 2 ? 0.1 : -0.08), U * (0.21 + 0.03 * (i % 2)), red ? PAL_YEON.fist : PAL_Y6.fist, 1 - prog(p, 0.72, 1));
    sparks(c, tx, ty, a, h.at, 0.17, 5, red ? ['#fff0c8', '#ff9a3a', '#ff5a2a'] : ['#f0e0ff', '#c884ff', '#9a5cf0'], { speed: 2.6, arc: 2.2, dir: ATK_ANG + Math.PI, up: 0.2, size: 1.5, seed: 41 + i * 7 });
  }
  // 마무리 예비: 주먹에 황금빛 모으기
  if (a >= 1.24 && a < tSmash) {
    const kw = prog(a, 1.26, tSmash);
    addGlow(c, ox + Math.cos(ATK_ANG) * U * 0.25, oy - U * 0.66, U * (0.35 + 0.5 * eout(kw)), '#ffd76a', 0.7 * kw);
    ellipseRing(c, ccx, ccy, U * lerp(1.7, 0.5, eout(kw)), '#ffe2a0', 0.55 * kw, 2.2);
    sparks(c, ox, oy - U * 0.5, a, 1.26, 0.25, 10, ['#fff3c4', '#ffd76a', '#ffb347'], { speed: 1.1, up: 1.4, arc: 1.2, dir: -Math.PI / 2, size: 1.8, seed: 79 });
  }
  // 황금 거대 주먹 강타 + 마무리 연타 잔상 (1.44 ~ 2.42)
  if (a >= 1.44 && a < 2.42) {
    const kp = eout(prog(a, 1.44, tSmash));
    const kOut = 1 - prog(a, 1.78, 2.42);
    const kHold = a >= tSmash ? 1 : kp;
    const fx = ccx, fy = bcy + U * 0.02;
    // 하늘에서 내리꽂는 황금 기둥 (높이 ≈ 캐릭터 키 2.0배 = 2.6U)
    const pilA = (a < tSmash ? kp : 1 - prog(a, tSmash + 0.10, tSmash + 0.34));
    if (pilA > 0) lightPillar(c, fx, fy + U * 0.25, U * 2.6, U * 0.30 * (0.5 + 0.5 * pilA), pilA, '#fff6d8', '#ffb347');
    // 거대 주먹 크기 기준: 폭 ≈ 캐릭터 키 0.65배 = 0.85U → 반지름 0.42U (강타 순간 폭발 위에 실루엣이 보이도록 아래 강타 연출 뒤에 그린다)
    const drop = (1 - kHold) * U * 1.6;
    // 강타 순간: 황금 불꽃 + 별 폭발 + 충격파
    const age = a - tSmash;
    if (age >= 0 && age < 0.40) {
      const p = age / 0.40;
      if (age < 0.09) { FX.flash = Math.max(FX.flash, 0.24 * (1 - age / 0.09)); FX.flashCol = '#fff6d8'; }
      starBurst(c, fx, fy, Math.min(1, p * 1.2), U * 1.0, PAL_Y6.starBig);
      addGlow(c, fx, fy, U * (1.0 + 0.7 * p), '#ffca6a', 0.85 * (1 - p));
      ellipseRing(c, ccx, ccy, U * (0.5 + 1.1 * eout(Math.min(1, age / 0.22))), '#ffe2a0', 0.6 * (1 - p), 2.6);
      drawFirePillar(c, fx, fy + U * 0.22, U * 1.5, a * 1.2, (1 - p) * Math.min(1, age * 14) * 0.9);
      sparks(c, fx, fy, a, tSmash, 0.40, 24, ['#fff3c4', '#ffd76a', '#ffb347', '#ff7a2a'], { speed: 4.2, arc: TAU, up: 1.4, size: 2.0, seed: 93 });
    }
    if (kHold > 0.02) {
      drawFistEffect(c, fx, fy - drop, Math.PI * 0.5 + 0.30, U * 0.42, PAL_Y6.gold, Math.min(1, kHold) * (0.35 + 0.65 * kOut));
      addGlow(c, fx, fy, U * (0.8 + 0.5 * eout(Math.min(1, kHold))), '#ffb347', 0.5 * kHold * kOut);
    }
    // 마무리 5연격 (1.78~1.98): 허수아비마다 주황 별 섬광
    for (let j = 12; j < 17; j++) {
      const ha = a - hits[j].at;
      if (ha < 0 || ha > 0.14) continue;
      const q = ha / 0.14;
      for (let di = 0; di < 3; di++) {
        const ds = DS[di];
        starBurst(c, ds[0], ds[1] - U * 0.56, Math.min(1, q * 1.2), U * (0.26 + 0.06 * (j % 2)), PAL_Y6.pulse);
        addGlow(c, ds[0], ds[1] - U * 0.5, U * 0.42, '#ff8a3a', 0.40 * (1 - q));
      }
      sparks(c, fx, fy, a, hits[j].at, 0.14, 6, ['#fff0c8', '#ffb347', '#ff7a2a'], { speed: 2.8, arc: TAU, up: 0.3, size: 1.5, seed: 111 + j * 5 });
    }
  }
  // 최종 대폭발 (2.45)
  const ba = a - tBlast;
  if (ba >= 0) {
    FX.flash = Math.max(FX.flash, 0.34 * (1 - prog(ba, 0, 0.10))); FX.flashCol = '#fff6d8';
    starBurst(c, ccx, bcy - U * 0.10, clamp(ba / 0.30, 0, 1), U * 1.15, PAL_Y6.starBig);
    addGlow(c, ccx, bcy, U * (1.3 + 1.0 * eout(Math.min(1, ba * 5))), '#ffca6a', 0.95 * (1 - prog(ba, 0.10, total - tBlast)));
    addGlow(c, ccx, bcy, U * (0.8 + 0.6 * eout(Math.min(1, ba * 6))), '#ffffff', 0.95 * (1 - prog(ba, 0.08, 0.26)));
    for (const off of [0, 0.08]) {
      const kr = prog(ba, off, off + 0.22);
      if (kr > 0 && kr < 1) ellipseRing(c, ccx, ccy, U * (0.6 + 1.3 * eout(kr)), '#ffe2a0', 0.65 * (1 - kr), 3.2 * (1 - kr) + 1);
    }
    sparks(c, ccx, bcy, a, tBlast, 0.32, 30, ['#fff3c4', '#ffd76a', '#ffb347', '#ff7a2a'], { speed: 5.0, arc: TAU, up: 1.4, size: 2.2, seed: 131 });
    smoke(c, ccx, ccy - U * 0.2, a, tBlast + 0.03, 0.30, 7, '#9a5a22', 0.55, 1.1, 0.5, 57, 0.4);
  }
}

/* ---------- 주먹 지르기 ---------- */
function jumeokDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM.jumeok[0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.58;
  const hits = S.tier.hits, total = S.tier.total;
  drawAllDummies(c, a, S);
  let st = 'charge', glowK = 0.5, tintK = 0.5;
  if (a < hits[0].at) {
    st = a < 0.04 ? 'boxer' : 'charge';
    glowK = 0.35 + 0.55 * prog(a, 0, hits[0].at);
    tintK = 0.55 * prog(a, 0.02, hits[0].at);
  } else if (a < hits[3].at + 0.05) {
    let qi = 0; for (let i = 0; i < 4; i++) if (a >= hits[i].at) qi = i;
    st = (qi % 2 === 0) ? 'punch1' : 'upper';
    glowK = 0.85; tintK = 0.6;
  } else {
    st = 'poised';
    glowK = 0.35 * (1 - prog(a, hits[3].at + 0.05, total));
    tintK = 0.5 * (1 - prog(a, hits[3].at + 0.05, total));
  }
  drawHero(c, ox, oy, { stance: st, t: a * 6, tint: '#f2491f', tintK: tintK, gaunt: '#ff7a2a', glowCol: '#ff7a3a', glowK: glowK });
  if (a < 0.06) { FX.flash = Math.max(FX.flash, 0.18 * (1 - prog(a, 0, 0.05))); FX.flashCol = '#ffd0a0'; }
  addGlow(c, ox + Math.cos(ATK_ANG) * U * 0.45, oy - U * 0.62, U * 0.42, '#ff6a2a', 0.5 * prog(a, 0.01, hits[0].at) * (1 - prog(a, total - 0.12, total)));
  for (let i = 0; i < 4; i++) {
    const h = hits[i]; const age = a - h.at;
    if (age < 0 || age > 0.16) continue;
    const p = age / 0.16;
    const tx = dx + (i % 2 ? 3 : -3), ty = dcy + (i % 2 ? -U * 0.05 : U * 0.03);
    const sx = ox + Math.cos(ATK_ANG) * U * 0.45, sy = oy - U * 0.62;
    const kf = eout(Math.min(1, age / 0.05));
    fistStreak(c, lerp(sx, tx, kf * 0.45), lerp(sy, ty, kf * 0.45), lerp(sx, tx, kf), lerp(sy, ty, kf), U * 0.14, (1 - p), '#ff5a2a', '#ffe0b0');
    starBurst(c, tx, ty, Math.min(1, p * 1.2), U * 0.30, PAL_RED.star);
    addGlow(c, tx, ty, U * (0.45 + 0.25 * p), '#ff7a3a', 0.5 * (1 - p));
    drawFistEffect(c, lerp(sx, tx, kf), lerp(sy, ty, kf), Math.atan2(ty - sy, tx - sx) + (i % 2 ? 0.1 : -0.08), U * 0.17, PAL_YEON.fist, 1 - p);
    sparks(c, tx, ty, a, h.at, 0.16, 6, ['#fff0c8', '#ffb347', '#ff5a2a'], { speed: 2.8, arc: 2.4, dir: ATK_ANG + Math.PI, up: 0.15, size: 1.5, seed: 61 + i * 5 });
  }
}

/* ---------- 휘둘러 내려치기 ---------- */
function hwidulDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM.hwidul[0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.58;
  const hits = S.tier.hits, total = S.tier.total;
  drawAllDummies(c, a, S);
  let st = 'windup', glowK = 0.6, tintK = 0.5;
  if (a < hits[0].at) { st = 'windup'; glowK = 0.4 + 0.5 * prog(a, 0, hits[0].at); tintK = 0.5 * prog(a, 0.01, hits[0].at); }
  else if (a < hits[1].at) { st = 'slash'; glowK = 0.85; tintK = 0.6; }
  else if (a < hits[2].at - 0.05) { st = 'sweep'; glowK = 0.7; tintK = 0.55; }
  else if (a < hits[2].at) { st = 'windup'; glowK = 0.7; tintK = 0.55; }
  else if (a < total - 0.05) { st = 'slam'; glowK = 0.9; tintK = 0.6; }
  else { st = 'poised'; glowK = 0.3 * (1 - prog(a, total - 0.05, total)); tintK = 0.4 * (1 - prog(a, total - 0.07, total)); }
  drawHero(c, ox, oy, { stance: st, t: a * 6, tint: '#f2491f', tintK: tintK, gaunt: '#ff7a2a', glowCol: '#ff7a3a', glowK: glowK });
  if (a < 0.04) { FX.flash = Math.max(FX.flash, 0.16 * (1 - prog(a, 0, 0.04))); FX.flashCol = '#ffd0a0'; }
  // 1타: 짧은 붉은 궤적
  {
    const age = a - hits[0].at; const p = age / 0.18;
    if (p > 0 && p < 1) {
      slashBeam(c, ox + Math.cos(ATK_ANG) * U * 0.30, oy - U * 0.62, dx - Math.cos(ATK_ANG) * U * 0.15, dcy, U * 0.10, PAL_RED.arc, (1 - p));
      crescent(c, ox + Math.cos(ATK_ANG) * U * 0.35, oy - U * 0.58, U * 0.72, ATK_ANG - 0.5, 0.8, U * 0.15, p, PAL_RED.arc);
    }
  }
  // 2타: 머리 위 큰 반원
  {
    const age = a - hits[1].at; const p = age / 0.22;
    if (p > 0 && p < 1) {
      crescent(c, (ox + dx) * 0.5 - Math.cos(ATK_ANG) * U * 0.15, (oy + dy) * 0.5 - U * 0.55, U * 0.86, -Math.PI / 2 - 0.15 + (p - 0.5) * 0.5, 1.2, U * 0.19, p, PAL_RED.arcBig);
      crescent(c, (ox + dx) * 0.5 - Math.cos(ATK_ANG) * U * 0.15, (oy + dy) * 0.5 - U * 0.55, U * 0.86, -Math.PI / 2 - 0.15 + (p - 0.5) * 0.5, 1.05, U * 0.075, p, PAL_RED.arcHot);
    }
  }
  // 3타: 머리 위에서 내리꽂기 (가장 큰 반원 + 내려치는 선)
  {
    const age = a - hits[2].at; const p = age / 0.22;
    if (p > 0 && p < 1) {
      crescent(c, (ox + dx) * 0.5 - Math.cos(ATK_ANG) * U * 0.15, (oy + dy) * 0.5 - U * 0.50, U * 0.96, -Math.PI / 2 + (p - 0.5) * 0.7, 1.28, U * 0.22, p, PAL_RED.arcBig);
      crescent(c, (ox + dx) * 0.5 - Math.cos(ATK_ANG) * U * 0.15, (oy + dy) * 0.5 - U * 0.50, U * 0.96, -Math.PI / 2 + (p - 0.5) * 0.7, 1.12, U * 0.085, p, PAL_RED.arcHot);
      slashBeam(c, dx - Math.cos(ATK_ANG) * U * 0.2, dcy - U * 0.9, dx, dcy + U * 0.1, U * 0.12 * (1 - p * 0.5), PAL_RED.arcBig, (1 - p) * 0.9);
    }
  }
  for (let i = 0; i < 3; i++) {
    const h = hits[i]; const age = a - h.at;
    if (age < 0 || age > 0.16) continue;
    const p = age / 0.16;
    const tx = dx + (i === 1 ? 4 : -2), ty = dcy + (i === 1 ? -U * 0.05 : 0);
    starBurst(c, tx, ty, Math.min(1, p * 1.2), U * (i === 2 ? 0.36 : 0.28), i === 2 ? PAL_RED.starBig : PAL_RED.star);
    addGlow(c, tx, ty, U * (0.45 + 0.28 * p), '#ff7a3a', 0.5 * (1 - p));
    sparks(c, tx, ty, a, h.at, 0.16, 6, ['#fff0c8', '#ffb347', '#ff5a2a'], { speed: 2.8, arc: 2.4, dir: ATK_ANG + Math.PI, up: 0.15, size: 1.5, seed: 71 + i * 5 });
  }
}

/* ---------- 연쇄 타격 ---------- */
function yeonswaeDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM.yeonswae[0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.62;
  const hits = S.tier.hits, total = S.tier.total;
  const mx = (ox + dx) * 0.5, my = (oy + dy) * 0.5 - U * 0.55;
  drawAllDummies(c, a, S);
  let st = 'windup', glowK = 0.55, tintK = 0.45;
  if (a < hits[0].at) { st = 'windup'; glowK = 0.4 + 0.45 * prog(a, 0, hits[0].at); tintK = 0.45 * prog(a, 0.01, hits[0].at); }
  else if (a < hits[4].at) {
    let qi = 0; for (let i = 0; i < 4; i++) if (a >= hits[i].at) qi = i;
    st = (qi % 2 === 0) ? 'sweep' : 'slash'; glowK = 0.75; tintK = 0.55;
  } else if (a < total - 0.05) { st = 'slam'; glowK = 0.9; tintK = 0.6; }
  else { st = 'poised'; glowK = 0.3 * (1 - prog(a, total - 0.05, total)); tintK = 0.4 * (1 - prog(a, total - 0.07, total)); }
  drawHero(c, ox, oy, { stance: st, t: a * 6, tint: '#f2491f', tintK: tintK, gaunt: '#ff7a2a', glowCol: '#ff7a3a', glowK: glowK });
  if (a < 0.05) { FX.flash = Math.max(FX.flash, 0.15 * (1 - prog(a, 0, 0.05))); FX.flashCol = '#ffd0a0'; }
  // 1~4타: 붉은 초승달 궤적이 번갈아 휩쓸기
  for (let i = 0; i < 4; i++) {
    const h = hits[i]; const age = a - h.at;
    const p = age / 0.20;
    if (p <= 0 || p >= 1) continue;
    const side = (i % 2 === 0) ? 1 : -1;
    crescent(c, mx, my, U * (0.72 + 0.03 * i), -Math.PI / 2 + side * 0.45 + (p - 0.5) * 0.6, 1.10, U * 0.16, p, PAL_RED.arc);
    starBurst(c, dx + (i % 2 ? 3 : -3), dcy, Math.min(1, p * 1.2), U * 0.30, PAL_RED.star);
    addGlow(c, dx, dcy, U * (0.45 + 0.25 * p), '#ff7a3a', 0.45 * (1 - p));
    sparks(c, dx, dcy, a, h.at, 0.18, 6, ['#fff0c8', '#ffb347', '#ff5a2a'], { speed: 2.8, arc: 2.4, dir: ATK_ANG + Math.PI, up: 0.15, size: 1.5, seed: 81 + i * 5 });
  }
  // 5타(마무리): 큰 초승달 + 충격파 원 + 불꽃 파편
  {
    const h = hits[4]; const age = a - h.at;
    const p = age / 0.22;
    if (p > 0 && p < 1) {
      crescent(c, mx, my + U * 0.05, U * 0.88, -Math.PI / 2 + (p - 0.5) * 0.6, 1.25, U * 0.22, p, PAL_RED.arcBig);
      crescent(c, mx, my + U * 0.05, U * 0.88, -Math.PI / 2 + (p - 0.5) * 0.6, 1.10, U * 0.085, p, PAL_RED.arcHot);
      const kr = eout(Math.min(1, age / 0.16));
      ellipseRing(c, dx, dy - U * 0.40, U * (0.35 + 0.55 * kr), '#ff7a4a', 0.75 * (1 - prog(age, 0.10, 0.22)), 2.6);
      ellipseRing(c, dx, dy - U * 0.40, U * (0.25 + 0.50 * kr), '#fff0d0', 0.6 * (1 - prog(age, 0.08, 0.2)), 1.4);
      starBurst(c, dx, dcy, Math.min(1, p * 1.25), U * 0.40, PAL_RED.starBig);
      addGlow(c, dx, dcy, U * (0.6 + 0.45 * p), '#ff7a3a', 0.6 * (1 - p));
      // 위로 솟는 붉은 파편 (별 모양 spikes)
      c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba('#ff8a5a', 0.8 * (1 - p)); c.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const ang = -Math.PI / 2 + (i - 2) * 0.42;
        const len = U * (0.55 + 0.35 * h1(i * 3.3 + 5)) * kr;
        c.lineWidth = U * 0.09 * (1 - p * 0.5);
        c.beginPath(); c.moveTo(dx + Math.cos(ang) * U * 0.25, dcy + Math.sin(ang) * U * 0.2 - U * 0.2);
        c.lineTo(dx + Math.cos(ang) * (U * 0.25 + len), dcy + Math.sin(ang) * (U * 0.2 + len) - U * 0.2); c.stroke();
      }
      c.restore();
      sparks(c, dx, dcy, a, h.at, 0.24, 12, ['#fff0c8', '#ffb347', '#ff5a2a'], { speed: 3.4, arc: 2.8, dir: ATK_ANG + Math.PI, up: 0.4, size: 1.7, seed: 91 });
    }
  }
}

/* ---------- 회전 난격 ---------- */
function hoejeonDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const DS = DUM.hoejeon.map(sp);
  const CC = clusterPt(DS); const ccx = CC[0], ccy = CC[1];
  const hits = S.tier.hits, total = S.tier.total;
  const tFin = hits[6].at;                 // 1.25
  const R = 1.72 * U;                      // 회전 링 반지름 ≈ 캐릭터 키 1.32배
  // ---- 바닥 회전 링 (캐릭터·허수아비보다 먼저) ----
  const kIn = eout(prog(a, 0.10, 0.18));
  const kOut = 1 - prog(a, 1.10, 1.20);
  const env = (a >= 0.10 && a < 1.20) ? Math.max(0, Math.min(kIn, kOut)) : 0;
  if (env > 0.01) {
    const rw = R * (0.45 + 0.55 * kIn) * (0.94 + 0.06 * kOut);
    c.save();
    const g = c.createRadialGradient(ox, oy - U * 0.05, rw * 0.08, ox, oy - U * 0.05, rw);
    g.addColorStop(0, rgba('#4a0a08', 0.36 * env)); g.addColorStop(0.58, rgba('#a01812', 0.50 * env)); g.addColorStop(1, rgba('#ff4a22', 0.70 * env));
    c.fillStyle = g; c.beginPath(); c.ellipse(ox, oy, rw, rw * W.PY, 0, 0, TAU); c.fill();
    c.restore();
    c.save(); c.globalCompositeOperation = 'lighter';
    c.strokeStyle = rgba('#ff5a3a', 0.75 * env); c.lineWidth = U * 0.09;
    c.beginPath(); c.ellipse(ox, oy, rw * 0.98, rw * 0.98 * W.PY, 0, 0, TAU); c.stroke();
    c.restore();
    // 회전하는 밝은 초승달 호
    const rotA = a * 9.0;
    c.save(); c.globalCompositeOperation = 'lighter'; c.translate(ox, oy); c.scale(1, W.PY);
    const layers = [[U * 0.42, '#e0341a', 0.40], [U * 0.24, '#ff7a4a', 0.8], [U * 0.10, '#fff2e0', 0.95]];
    for (const L of layers) {
      c.strokeStyle = rgba(L[1], Math.min(1, L[2] * env)); c.lineWidth = L[0]; c.lineCap = 'round';
      c.beginPath(); c.arc(0, 0, rw * 0.94, rotA, rotA + 1.75); c.stroke();
    }
    c.strokeStyle = rgba('#ffb090', 0.45 * env); c.lineWidth = U * 0.08;
    c.beginPath(); c.arc(0, 0, rw * 0.94, rotA + Math.PI, rotA + Math.PI + 0.9); c.stroke();
    c.restore();
    // 링 가장자리 스파크
    for (let i = 0; i < 8; i++) {
      const ang = rotA * 0.5 + i * (TAU / 8);
      const sx = ox + Math.cos(ang) * rw * 0.98, sy = oy + Math.sin(ang) * rw * 0.98 * W.PY;
      addGlow(c, sx, sy, U * 0.18, '#ffb090', 0.5 * env);
    }
  }
  drawAllDummies(c, a, S);
  // 주인공
  let st = 'slash', glowK = 0.6, tintK = 0.45;
  if (a < 0.10) { st = a < 0.04 ? 'windup' : 'lunge'; glowK = 0.75; }
  else if (a < 1.10) { st = (Math.floor(a * 9) % 2 === 0) ? 'spin' : 'sweep'; glowK = 0.8; tintK = 0.6; }
  else if (a < tFin) { st = 'spin'; glowK = 0.7 + 0.3 * prog(a, 1.10, tFin); tintK = 0.55; }
  else if (a < tFin + 0.10) { st = 'lunge'; glowK = 0.9; tintK = 0.6; }
  else { st = 'poised'; glowK = 0.3 * (1 - prog(a, tFin + 0.10, total)); tintK = 0.4 * (1 - prog(a, tFin + 0.08, total)); }
  drawHero(c, ox, oy, { stance: st, t: a * 6, tint: '#f2491f', tintK: tintK, gaunt: '#ff7a2a', glowCol: '#ff7a3a', glowK: glowK });
  if (a < 0.05) { FX.flash = Math.max(FX.flash, 0.16 * (1 - prog(a, 0, 0.05))); FX.flashCol = '#ffd0a0'; }
  // 첫 휘두름 (0.05) 궤적
  {
    const age = a - hits[0].at; const p = age / 0.16;
    if (p > 0 && p < 1) {
      const d1 = DS[1];
      crescent(c, (ox + d1[0]) * 0.5, (oy + d1[1]) * 0.5 - U * 0.55, U * 0.85, -Math.PI / 2 + (p - 0.5) * 0.5, 1.1, U * 0.18, p, PAL_RED.arc);
      crescent(c, (ox + d1[0]) * 0.5, (oy + d1[1]) * 0.5 - U * 0.55, U * 0.85, -Math.PI / 2 + (p - 0.5) * 0.5, 0.95, U * 0.07, p, PAL_RED.arcHot);
    }
  }
  // 회전 링 타격 별 섬광 (0.17~0.60)
  for (let i = 1; i < 6; i++) {
    const h = hits[i]; const age = a - h.at;
    if (age < 0 || age > 0.15) continue;
    const q = age / 0.15;
    for (let di = 0; di < 3; di++) {
      const ds = DS[di];
      const oxx = ds[0] + (h1(i * 3.7 + di) - 0.5) * U * 0.22, oyy = ds[1] - U * (0.50 + 0.12 * h1(i * 1.9 + di));
      starBurst(c, oxx, oyy, Math.min(1, q * 1.2), U * (0.26 + 0.05 * (i % 2)), PAL_RED.star);
      addGlow(c, oxx, oyy, U * 0.42, '#ff7a3a', 0.42 * (1 - q));
    }
    sparks(c, DS[i % 3][0], DS[i % 3][1] - U * 0.5, a, h.at, 0.15, 5, ['#fff0c8', '#ffb347', '#ff5a2a'], { speed: 2.8, arc: 2.6, dir: ATK_ANG + Math.PI, up: 0.2, size: 1.5, seed: 101 + i * 5 });
  }
  // 마무리 예비: 링 재점화
  if (a >= 1.10 && a < tFin + 0.06) {
    const kp = prog(a, 1.10, tFin);
    ellipseRing(c, ox, oy, R * (0.55 + 0.45 * eout(kp)), '#ffb090', 0.65 * (1 - prog(a, tFin, tFin + 0.06)), 2.4);
    if (a >= tFin - 0.02) { FX.flash = Math.max(FX.flash, 0.18 * (1 - prog(a, tFin - 0.02, tFin + 0.06))); FX.flashCol = '#ffe0c0'; }
  }
  // 마무리 일격 (1.25): 3연 십자 섬광
  const fa = a - tFin;
  if (fa >= 0) {
    const fade = 1 - prog(fa, 0.10, 0.20);
    if (fade > 0) {
      addGlow(c, ccx, ccy - U * 0.5, U * 1.15, '#ff5a2a', 0.55 * fade);
      for (let di = 0; di < 3; di++) {
        const ds = DS[di];
        const cy2 = ds[1] - U * 0.52;
        const R2 = U * (0.30 + 0.25 * eout(Math.min(1, fa / 0.05)));
        crossFlare(c, ds[0], cy2, R2, '#ff4a2a', '#fff2e0', fade, -0.06 + di * 0.05);
        starBurst(c, ds[0], cy2, Math.min(1, fa / 0.14) * 0.9, U * 0.34, PAL_RED.starBig);
      }
    }
    sparks(c, ccx, ccy - U * 0.5, a, tFin, 0.22, 16, ['#fff0c8', '#ffb347', '#ff5a2a'], { speed: 3.6, arc: TAU, up: 0.4, size: 1.7, seed: 121 });
  }
}

/* ---------- 5회차 척살 헬퍼 (금빛 + 먹 · 일필휘지 톤에 맞춤) ---------- */
function cheokGhost(c, x, y, s, alpha, rot, t, pose, swordAng, rim, ink) {
  if (alpha <= 0.01) return;
  c.save(); c.translate(x, y); if (rot) c.rotate(rot);
  const base = { alpha: alpha, glowK: 0, noShadow: true, stance: pose || 'slash', t: t, weapon: 'greatsword', swordAng: swordAng != null ? swordAng : -1.25, blade: 'gold' };
  drawHero(c, 0, 0, Object.assign({}, base, { sil: rim || '#ffd76a', scale: s * 1.09 }));
  drawHero(c, 0, 0, Object.assign({}, base, { sil: ink || '#231910', alpha: alpha * 0.92, scale: s * 0.94 }));
  c.restore();
}
function cheokInkRays(c, x, y, n, R, rot, alpha, seed) {
  if (alpha <= 0.01 || R <= 0) return;
  c.save(); c.translate(x, y);
  for (let i = 0; i < n; i++) {
    const ang = rot + i * (TAU / n) + (h1(i * 3.1 + seed) - 0.5) * 0.4;
    const len = R * (0.5 + 0.5 * h1(i * 2.3 + seed));
    const w = R * 0.06 * (0.55 + 0.8 * h1(i * 5.7 + seed));
    const ex = Math.cos(ang) * len, ey = Math.sin(ang) * len * W.PY;
    const nx = -Math.sin(ang) * w, ny = Math.cos(ang) * w * W.PY;
    c.fillStyle = rgba('#17110b', Math.min(1, alpha * (0.6 + 0.35 * h1(i + seed))));
    c.beginPath(); c.moveTo(nx * 0.4, ny * 0.4);
    c.quadraticCurveTo(ex * 0.5 + nx, ey * 0.5 + ny, ex, ey);
    c.quadraticCurveTo(ex * 0.5 - nx, ey * 0.5 - ny, -nx * 0.4, -ny * 0.4);
    c.closePath(); c.fill();
  }
  c.restore();
}
function cheokInkSmear(c, x0, y0, x1, y1, w, p, alpha) {
  /* 바닥에 남는 검은 먹 자국 — 캐릭터·허수아비보다 먼저 그린다 */
  if (p <= 0 || alpha <= 0) return;
  const k = eout(Math.min(1, p * 2.2));
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
  const nx = -dy / L, ny = dx / L;
  c.save(); c.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const ww = w * (1.55 - i * 0.45);
    c.strokeStyle = rgba(i === 0 ? '#2a1e12' : (i === 1 ? '#120d08' : '#070504'), Math.min(1, alpha * (0.45 + i * 0.22)));
    c.lineWidth = ww;
    c.beginPath(); c.moveTo(x0, y0);
    for (let s = 1; s <= 6; s++) {
      const f = s / 6 * k;
      const wob = Math.sin(f * 8 + i * 1.7) * w * 0.25;
      c.lineTo(x0 + dx * f + nx * wob, y0 + dy * f + ny * wob);
    }
    c.stroke();
  }
  for (let i = 0; i < 7; i++) {
    const f = h1(i * 2.7 + 3), side = (h1(i * 5.1 + 1) - 0.5) * 2;
    const px = x0 + dx * f + nx * side * w * 1.3, py = y0 + dy * f + ny * side * w * 1.3;
    c.fillStyle = rgba('#0b0806', 0.75 * alpha * k);
    c.beginPath(); c.arc(px, py, w * (0.10 + 0.12 * h1(i * 1.9)), 0, TAU); c.fill();
  }
  c.restore();
}
function cheokBuffGlow(c, x, y, k, alpha) {
  /* 시전 뒤 주인공에게 차오르는 금빛 세로 기둥 + 짧은 금빛 막대 (용사비등 연출) */
  if (alpha <= 0.01 || k <= 0) return;
  const U = W.U;
  const h = U * (1.15 + 0.45 * eout(k));
  c.save(); c.globalCompositeOperation = 'lighter';
  const g = c.createLinearGradient(0, y - h, 0, y + U * 0.05);
  g.addColorStop(0, rgba('#ffd76a', 0)); g.addColorStop(0.45, rgba('#ffe08a', 0.42 * alpha)); g.addColorStop(0.85, rgba('#fffbe6', 0.75 * alpha)); g.addColorStop(1, rgba('#fffbe6', 0.2 * alpha));
  c.fillStyle = g;
  c.beginPath(); c.moveTo(x - U * 0.30, y); c.lineTo(x - U * 0.12, y - h); c.lineTo(x + U * 0.12, y - h); c.lineTo(x + U * 0.30, y); c.closePath(); c.fill();
  c.restore();
  c.save();
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1, j = i % 3;
    const bx = x + side * U * (0.42 + j * 0.13);
    const bh = U * (0.26 + 0.22 * h1(i * 2.3 + 1)) * (0.4 + 0.6 * eout(k));
    const by = y - U * (0.18 + j * 0.16) - k * U * 0.25;
    c.fillStyle = rgba('#ffe08a', 0.9 * alpha);
    rr(c, bx - U * 0.035, by - bh, U * 0.07, bh, U * 0.035); c.fill();
  }
  c.restore();
  addGlow(c, x, y - U * 0.55, U * 0.95, '#ffe08a', 0.55 * alpha);
}

/* ---------- 묵영점정 (0돌 / 6돌) ---------- */
function mokyeongDraw(c, a, S, six) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM[S.skill.id][0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const hits = S.tier.hits, total = S.tier.total;
  const tFin = hits[6].at;
  const GOLD = six ? '#ffb347' : '#ffd76a';
  const STAR = six ? PAL_CHEOK.fire : PAL_CHEOK.straw;
  const STARBIG = six ? PAL_CHEOK.fireBig : PAL_CHEOK.strawBig;
  const SLASH = six ? PAL_CHEOK.orangeSlash : PAL_CHEOK.paleSlash;

  // ---- 바닥 먹 자국 (캐릭터·허수아비보다 먼저) ----
  const kInkG = prog(a, 0.10, 0.32) * (1 - prog(a, total - 0.22, total));
  if (kInkG > 0) {
    c.save();
    c.fillStyle = rgba('#120c07', 0.34 * kInkG);
    c.beginPath(); c.ellipse(dx - U * 0.35, dy - U * 0.12, U * 1.25 * (0.6 + 0.4 * kInkG), U * 0.55 * (0.6 + 0.4 * kInkG), -0.14, 0, TAU); c.fill();
    c.restore();
  }

  drawAllDummies(c, a, S);

  // ---- 주인공 ----
  const hitSpanEnd = hits[5].at + 0.07;
  if (a < hits[0].at) {
    drawHero(c, ox, oy, { stance: 'charge', t: a * 5, glowCol: GOLD, glowK: 0.7, weapon: 'greatsword', swordAng: -1.3, blade: 'gold' });
    addGlow(c, ox, oy - U * 0.7, U * 0.7, GOLD, 0.5 * prog(a, 0, hits[0].at));
  } else if (a < hitSpanEnd) {
    // 발도할 때마다 허수아비 옆에 흰-금 실루엣이 번쩍인다
    const idx = clamp(Math.floor((a - hits[0].at) / 0.10), 0, 5);
    const side = idx % 2 ? -1 : 1;
    const gx = dx + side * U * (0.42 + 0.10 * (idx % 3)) - U * 0.15;
    const gy = dy + (idx % 2 ? U * 0.10 : 0);
    drawHero(c, gx, gy, { sil: six ? '#ffe2b0' : '#fff6dc', alpha: 0.84, noShadow: true, scale: 0.98, stance: idx % 2 ? 'slash' : 'dash', t: a * 9, weapon: 'greatsword', swordAng: ATK_ANG + (side < 0 ? -0.9 : 0.5), blade: 'gold' });
    // 잔상 2개
    for (let g = 1; g <= 2; g++) {
      const ag = a - g * 0.035;
      if (ag < hits[0].at) continue;
      const i2 = clamp(Math.floor((ag - hits[0].at) / 0.10), 0, 5);
      const s2 = i2 % 2 ? -1 : 1;
      drawHero(c, dx + s2 * U * (0.42 + 0.10 * (i2 % 3)) - U * 0.15, dy + (i2 % 2 ? U * 0.10 : 0), { sil: '#ffe9b8', alpha: 0.30 / g, noShadow: true, scale: 0.96, stance: i2 % 2 ? 'slash' : 'dash', t: ag * 9, weapon: 'greatsword', swordAng: ATK_ANG + (s2 < 0 ? -0.9 : 0.5), blade: 'gold' });
    }
    addGlow(c, dx, dcy, U * 0.9, GOLD, 0.22);
  } else if (a < tFin - 0.02) {
    drawHero(c, ox, oy, { stance: 'poised', t: a * 4, glowCol: GOLD, glowK: 0.3 * (1 - prog(a, tFin - 0.25, tFin)), weapon: 'greatsword', swordAng: -1.1, blade: 'gold' });
  } else if (a < tFin + 0.55) {
    drawHero(c, ox, oy, { stance: 'slash', t: a * 4, glowCol: GOLD, glowK: 0.85 * (1 - prog(a, tFin, tFin + 0.55)), weapon: 'greatsword', swordAng: ATK_ANG + 0.3, blade: 'gold' });
  } else {
    const kb = prog(a, tFin + 0.55, tFin + 0.80);
    drawHero(c, ox, oy, { stance: 'poised', t: a * 3.2, alpha: kb, weapon: 'greatsword', swordAng: -1.14, blade: 'gold' });
  }

  // ---- 연속 발도 섬광 6회 ----
  for (let i = 0; i < 6; i++) {
    const h = hits[i]; const age = a - h.at;
    const dur = 0.20;
    if (age < 0 || age > dur) continue;
    const p = age / dur;
    const jx = (h1(i * 3.7 + 1) - 0.5) * U * 0.34;
    const jy = (h1(i * 5.3 + 2) - 0.5) * U * 0.30;
    starBurst(c, dx + jx, dcy + jy, p, U * (six ? 1.55 : 1.20), STAR);
    crossFlare(c, dx + jx, dcy + jy, U * (six ? 0.95 : 0.78), GOLD, '#ffffff', 0.9 * (1 - p), (i % 2 ? 0.5 : -0.35));
    crescent(c, dx, dcy, U * (six ? 1.05 : 0.88), ATK_ANG + (i % 2 ? 0.7 : -0.5) + p * 0.3, 0.95, U * 0.16, p, SLASH);
    sparks(c, dx + jx, dcy + jy, a, h.at, 0.22, 8, ['#fffbe6', GOLD, '#ffb347'], { speed: 3.4, arc: TAU, up: 0.3, size: 1.6, seed: 200 + i * 7 });
    addGlow(c, dx + jx, dcy + jy, U * (six ? 1.5 : 1.15), GOLD, 0.5 * (1 - p));
  }

  // ---- 먹 획 잔상 (마지막 발도 뒤 ~ 최종 폭발 전) ----
  const ki = prog(a, hits[5].at + 0.03, hits[5].at + 0.15) * (1 - prog(a, tFin - 0.06, tFin + 0.02));
  if (ki > 0) {
    for (let i = 0; i < 3; i++) {
      const aa = ATK_ANG + (i - 1) * 0.55;
      brushStroke(c, dx - Math.cos(aa) * U * 0.9, dcy - Math.sin(aa) * U * 0.55, dx + Math.cos(aa) * U * 1.25, dcy + Math.sin(aa) * U * 0.8, U * (six ? 0.20 : 0.15), 1, PAL_ILP.ink, 0.78 * ki);
    }
  }

  // ---- 먹 그림자 4개 낙하 → 최종 폭발 뒤 회전하며 잦아듦 ----
  const kGhost = prog(a, tFin - 0.10, tFin + 0.02);
  if (kGhost > 0 && a < tFin + 0.95) {
    const fadeG = 1 - prog(a, tFin + 0.50, tFin + 0.95);
    const rotG = (a - tFin) * (six ? 0.7 : 0.45);
    for (let i = 0; i < 4; i++) {
      const ang = -2.35 + i * 1.18 + (i >= 2 ? 0.2 : 0) + rotG;
      const rr0 = lerp(2.6, 1.18, eout(Math.min(1, kGhost))) * (i % 2 ? 1.08 : 0.95);
      const gx = dx + Math.cos(ang) * U * rr0;
      const gy = dcy + Math.sin(ang) * U * rr0 * 0.72;
      cheokGhost(c, gx, gy, 0.74, 0.92 * fadeG * Math.min(1, kGhost * 2.4), ang * 0.5 + 0.3, a * 6, i % 2 ? 'slash' : 'poised', ATK_ANG + (i % 2 ? -0.7 : 0.5), six ? '#ffcf80' : '#ffe6a8', '#2a1d10');
    }
  }

  // ---- 최종 폭발 (172.9% / 265.1%) ----
  const fa = a - tFin;
  if (fa >= 0) {
    const fdur = six ? 0.75 : 0.70;
    const p = clamp(fa / fdur, 0, 1);
    const fade = 1 - prog(p, 0.5, 1);
    FX.flashCol = '#fff3d6';
    if (fa < 0.04) FX.flash = Math.max(FX.flash, (six ? 0.22 : 0.20) * (1 - fa / 0.04));
    const R0 = six ? 3.0 : 2.0;
    starBurst(c, dx, dcy, Math.min(1, fa / (six ? 0.34 : 0.30)), U * R0, STARBIG);
    crossFlare(c, dx, dcy, U * (six ? 2.5 : 1.7) * (0.7 + 0.3 * eout(Math.min(1, fa / 0.06))), GOLD, '#ffffff', fade, 0.2);
    addGlow(c, dx, dcy, U * (six ? 4.6 : 3.2) * (0.5 + 0.5 * eout(Math.min(1, p * 2))), '#fff3c4', 0.9 * fade);
    cheokInkRays(c, dx, dcy, six ? 18 : 14, U * (six ? 3.2 : 2.3) * (0.7 + 0.3 * eout(Math.min(1, p * 1.8))), 0.3 + p * 0.25, 0.85 * fade, six ? 211 : 199);
    if (six) {
      const kb = eout(Math.min(1, p * 2.4));
      for (let i = 0; i < 6; i++) {
        const ang = i * Math.PI / 3 + 0.35;
        const len = U * 3.30 * kb * (0.86 + 0.14 * h1(i * 2.1));
        c.save(); c.globalCompositeOperation = 'lighter'; c.translate(dx, dcy); c.rotate(ang); c.scale(1, 0.86);
        c.fillStyle = rgba('#ffd07a', 0.72 * fade);
        c.beginPath(); c.ellipse(len * 0.54, 0, len * 0.52, U * 0.50 * kb, 0, 0, TAU); c.fill();
        c.fillStyle = rgba('#fff6dc', 0.85 * fade);
        c.beginPath(); c.ellipse(len * 0.52, 0, len * 0.34, U * 0.22 * kb, 0, 0, TAU); c.fill();
        c.restore();
      }
    }
    sparks(c, dx, dcy, a, tFin, six ? 0.9 : 0.7, six ? 44 : 32, ['#fffbe6', GOLD, '#ffb347', '#ff8a3a'], { speed: six ? 7.0 : 5.6, arc: TAU, up: 1.2, size: 2.3, seed: six ? 227 : 219 });
    smoke(c, dx, dcy, a, tFin + 0.04, 0.7, 10, six ? '#8a4a16' : '#7a5a20', 0.6, 1.5, 0.45, 233, 0.42);
  }
}

/* ---------- 용사비등 (0돌 / 6돌) ---------- */
function yongsaDraw(c, a, S, six) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM[S.skill.id][0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const hits = S.tier.hits, total = S.tier.total;
  const tHit = hits[0].at;                 // 0돌 0.30 / 6돌 0.35
  const tHit2 = six ? hits[1].at : -1;     // 6돌 0.45
  const tSpin = six ? 0.25 : 0.20;         // 회전 예비 시작
  const GOLD = six ? '#ffb347' : '#ffe08a';
  const STAR = six ? PAL_CHEOK.fire : PAL_CHEOK.straw;
  const STARBIG = six ? PAL_CHEOK.fireBig : PAL_CHEOK.strawBig;
  const SLASH = six ? PAL_CHEOK.orangeSlash : PAL_CHEOK.paleSlash;
  const tBuff = six ? 1.00 : 0.92;

  // ---- 바닥 먹 자국 (캐릭터·허수아비보다 먼저) ----
  const kInkG = prog(a, tHit + 0.04, tHit + 0.22) * (1 - prog(a, total - 0.28, total - 0.03));
  if (kInkG > 0) {
    cheokInkSmear(c, dx - U * 0.55, dcy + U * 1.0, dx + U * 1.95, dcy + U * 0.25, U * 0.30, kInkG, 0.6 * kInkG);
    if (six) cheokInkSmear(c, dx - U * 0.35, dcy + U * 1.15, dx + U * 2.15, dcy + U * 1.35, U * 0.26, kInkG, 0.52 * kInkG);
  }

  drawAllDummies(c, a, S);

  // ---- 주인공 ----
  let st = 'poised', wAng = -1.25, glowK = 0.3, tilt = 0;
  if (a < tSpin) {
    st = a < tSpin * 0.55 ? 'charge' : 'windup';
    wAng = -1.25 - 0.5 * prog(a, 0, tSpin);
    glowK = 0.5 + 0.4 * prog(a, 0, tSpin);
  } else if (a < tHit + 0.02) {
    st = 'spin'; wAng = -0.3 - (a - tSpin) * 12; glowK = 0.85;
  } else if (!six) {
    if (a < tHit + 0.14) { st = 'sweep'; wAng = lerp(-2.3, 0.5, eout(prog(a, tHit, tHit + 0.14))); glowK = 0.9; tilt = 0.08; }
    else if (a < tHit + 0.30) { st = 'recoil'; wAng = 0.55; glowK = 0.55; }
    else { st = 'poised'; wAng = -1.2; glowK = 0.25 * (1 - prog(a, tHit + 0.3, tHit + 0.7)); }
  } else {
    if (a < tHit + 0.07) { st = 'sweep'; wAng = lerp(-1.9, -0.25, eout(prog(a, tHit, tHit + 0.07))); glowK = 0.95; tilt = 0.06; }
    else if (a < tHit2 + 0.10) { st = 'sweep'; wAng = lerp(-2.5, 0.55, eout(prog(a, tHit2 - 0.04, tHit2 + 0.10))); glowK = 1.0; tilt = 0.10; }
    else if (a < tHit2 + 0.28) { st = 'recoil'; wAng = 0.6; glowK = 0.55; }
    else { st = 'poised'; wAng = -1.2; glowK = 0.25 * (1 - prog(a, tHit2 + 0.28, total)); }
  }
  drawHero(c, ox, oy, { stance: st, t: a * 5.2, tilt: tilt, weapon: 'greatsword', swordAng: wAng, blade: 'gold', glowCol: GOLD, glowK: glowK });

  // 기 모으기: 발밑 먹 웅덩이 + 금빛 불티
  const kc = prog(a, 0, tSpin);
  if (kc > 0 && a < tSpin + 0.06) {
    const ka = (a < tSpin) ? kc : 1 - prog(a, tSpin, tSpin + 0.06);
    c.save();
    c.fillStyle = rgba('#120d08', 0.5 * ka);
    c.beginPath(); c.ellipse(ox, oy - U * 0.02, U * (0.42 + 0.22 * ka), U * (0.18 + 0.09 * ka), 0, 0, TAU); c.fill();
    c.restore();
    addGlow(c, ox, oy - U * 0.65, U * (0.45 + 0.35 * ka), GOLD, 0.6 * ka);
    sparks(c, ox, oy - U * 0.55, a, 0, tSpin + 0.06, 14, ['#fffbe6', GOLD, '#ffb347'], { speed: 1.1, up: 1.5, arc: 1.4, dir: -Math.PI / 2, size: 1.9, seed: 251 });
  }
  // 회전 링 (금빛 초승달 2겹 + 먹 궤적)
  const kspin = prog(a, tSpin, tHit + 0.02) * (1 - prog(a, tHit + 0.04, tHit + 0.16));
  if (kspin > 0) {
    const kr = eout(prog(a, tSpin, tSpin + 0.06));
    const R0 = U * (six ? 1.02 : 0.82) * kr;
    const lead = (a - tSpin) * 16;
    c.save(); c.globalCompositeOperation = 'lighter'; c.translate(ox, oy - U * 0.42); c.scale(1, 0.62); c.lineCap = 'round';
    const layers = [[U * (six ? 0.24 : 0.20), six ? '#c9561a' : '#c9911f', 0.45 * kspin], [U * 0.11, six ? '#ffb347' : '#ffd76a', 0.8 * kspin], [U * 0.045, '#fffbe6', 0.95 * kspin]];
    for (const L of layers) {
      c.strokeStyle = rgba(L[1], Math.min(1, L[2])); c.lineWidth = L[0];
      c.beginPath(); c.arc(0, 0, R0, lead, lead + 2.5); c.stroke();
      c.beginPath(); c.arc(0, 0, R0, lead + Math.PI, lead + Math.PI + 1.4); c.stroke();
    }
    c.restore();
    c.save(); c.strokeStyle = rgba('#1a120b', 0.45 * kspin); c.lineWidth = U * 0.12; c.lineCap = 'round';
    c.beginPath(); c.ellipse(ox, oy - U * 0.42, R0 * 1.06, R0 * 1.06 * 0.62, 0, lead + 2.7, lead + 4.4); c.stroke(); c.restore();
  }

  // ---- 참격 (0돌 1회 / 6돌 2회) ----
  for (let hi = 0; hi < (six ? 2 : 1); hi++) {
    const ht = hi === 0 ? tHit : tHit2;
    const age = a - ht;
    const dur = (six && hi === 0) ? 0.26 : 0.42;
    if (age < 0 || age > dur) continue;
    const p = age / dur;
    const fade = Math.pow(1 - p, 1.25);
    FX.flashCol = '#fff3d6';
    if (hi === 0 && !six) {
      // 0돌: 대각선 거대 참격 (왼쪽 위 → 오른쪽 아래) — 길이 ≈ 키 3.7배
      slashBeam(c, dx - U * 1.60, dcy - U * 1.15, dx + U * 2.80, dcy + U * 0.95, U * 0.52 * (0.75 + 0.25 * eout(Math.min(1, p * 4))), SLASH, fade);
      crescent(c, dx + U * 0.1, dcy, U * 1.30, -0.55, 1.15, U * 0.30, p, SLASH);
      addGlow(c, dx + U * 0.1, dcy + U * 0.15, U * 1.6, '#fff3c4', 0.7 * fade);
      starBurst(c, dx, dcy, Math.min(1, p * 1.1), U * 1.15, STAR);
      FX.flash = Math.max(FX.flash, 0.18 * (1 - prog(p, 0, 0.25)));
    } else if (hi === 0) {
      // 6돌 1타: 수평 참격 (왼쪽 → 오른쪽) — 길이 ≈ 키 4.5배
      slashBeam(c, dx - U * 2.3, dcy + U * 0.2, dx + U * 3.5, dcy - U * 0.15, U * 0.46, SLASH, fade);
      crescent(c, dx + U * 0.1, dcy, U * 1.55, -0.15, 1.25, U * 0.34, p, SLASH);
      addGlow(c, dx, dcy, U * 1.9, '#ffd9a0', 0.75 * fade);
      starBurst(c, dx - U * 0.1, dcy, Math.min(1, p * 1.2), U * 1.25, STAR);
      FX.flash = Math.max(FX.flash, 0.18 * (1 - prog(p, 0, 0.25)));
    } else {
      // 6돌 2타: 대각선 거대 참격 (왼쪽 위 → 오른쪽 아래) — 길이 ≈ 키 5.9배
      slashBeam(c, dx - U * 2.75, dcy - U * 2.65, dx + U * 4.05, dcy + U * 1.35, U * 0.62, SLASH, fade);
      crescent(c, dx + U * 0.2, dcy, U * 1.9, -0.4, 1.2, U * 0.40, p, SLASH);
      addGlow(c, dx, dcy, U * 2.6, '#fff3d6', 0.85 * fade);
      starBurst(c, dx, dcy, Math.min(1, p * 1.05), U * 2.0, STARBIG);
      cheokInkRays(c, dx, dcy, 12, U * 2.4, 0.2, 0.55 * fade, 271);
      FX.flash = Math.max(FX.flash, 0.22 * (1 - prog(p, 0, 0.25)));
    }
    sparks(c, dx, dcy, a, ht, 0.4, six ? 34 : 24, ['#fffbe6', GOLD, '#ffb347', '#ff8a3a'], { speed: six ? 6.6 : 5.2, arc: TAU, up: 0.8, size: 2.1, seed: 261 + hi * 13 });
    smoke(c, dx + U * 0.7, dcy + U * 0.4, a, ht + 0.03, 0.5, 8, six ? '#8a4a16' : '#7a5a20', 0.5, 1.2, 0.5, 281 + hi, 0.42);
  }

  // ---- 시전 뒤 금빛 버프 기둥 ----
  const kb = prog(a, tBuff, tBuff + 0.07) * (1 - prog(a, tBuff + 0.15, total));
  if (kb > 0) cheokBuffGlow(c, ox, oy, prog(a, tBuff, tBuff + 0.15), kb);
}

/* ---------- 먹 베기 ---------- */
function meokbegiDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM[S.skill.id][0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const hits = S.tier.hits, total = S.tier.total;
  const t1 = hits[0].at, t2 = hits[1].at;    // 0.18 / 0.26
  const GOLD = '#ffd76a';
  const SLASH = PAL_CHEOK.paleSlash;
  const STAR = PAL_CHEOK.straw;

  // ---- 바닥 먹 자국 (캐릭터·허수아비보다 먼저) ----
  const kInk = prog(a, t2, t2 + 0.10) * (1 - prog(a, total - 0.16, total));
  if (kInk > 0) cheokInkSmear(c, dx - U * 0.55, dcy + U * 0.95, dx + U * 1.35, dcy + U * 0.35, U * 0.24, kInk, 0.6 * kInk);

  drawAllDummies(c, a, S);

  // ---- 주인공: 먹을 머금고 단숨에 베어 올라갔다 내려온다 ----
  const dpos = sp(wpt(1.12, -0.42));
  if (a < t1) {
    const k = eout(prog(a, 0, t1));
    const hx = lerp(ox, dpos[0], k), hy = lerp(oy, dpos[1], k);
    const air = Math.sin(k * Math.PI) * U * 0.75;
    for (let g = 1; g <= 2; g++) {
      const kg = eout(prog(a, 0, t1) - g * 0.14);
      if (kg <= 0) continue;
      drawHero(c, lerp(ox, dpos[0], kg), lerp(oy, dpos[1], kg), { sil: '#fff6dc', alpha: 0.32 / g, noShadow: true, stance: 'dash', air: Math.sin(kg * Math.PI) * U * 0.75, t: a * 6, weapon: 'greatsword', swordAng: -2.0 });
    }
    drawHero(c, hx, hy, { stance: k < 0.7 ? 'dash' : 'leap', air: air, t: a * 6, glowCol: GOLD, glowK: 0.6, weapon: 'greatsword', swordAng: lerp(-2.4, -1.4, k), blade: 'gold' });
    if (a < 0.06) dustPuff(c, ox, oy, a, 0, 5, 23, 0.5, 0.5);
  } else if (a < t2 + 0.30) {
    const k = prog(a, t1, t2);
    const hx = lerp(dpos[0], dx - U * 0.15, eout(k)), hy = lerp(dpos[1], dy - U * 0.10, eout(k));
    const air = (1 - eout(k)) * U * 0.55;
    drawHero(c, hx, hy, { stance: 'slash', air: air, t: a * 7, glowCol: GOLD, glowK: 0.5 * (1 - prog(a, t2 + 0.1, t2 + 0.3)), weapon: 'greatsword', swordAng: lerp(-1.7, 0.55, eout(k)), blade: 'gold' });
  } else {
    const kk = eout(prog(a, t2 + 0.30, t2 + 0.44));
    const fadeK = 1 - prog(a, t2 + 0.30, t2 + 0.56);
    if (fadeK > 0) drawHero(c, lerp(dx - U * 0.15, ox, kk), lerp(dy - U * 0.10, oy, kk), { stance: 'poised', t: a * 3.2, alpha: fadeK, glowCol: GOLD, glowK: 0.2 * fadeK, weapon: 'greatsword', swordAng: -1.2, blade: 'gold' });
  }

  // ---- 1타: 먹을 머금은 발도 섬광 (0.18) ----
  {
    const age = a - t1;
    if (age >= 0 && age < 0.24) {
      const p = age / 0.24;
      const R = U * (1.0 + 0.65 * eout(Math.min(1, p * 2)));
      c.save(); c.globalCompositeOperation = 'lighter'; c.translate(dx, dy - U * 0.42); c.scale(1, 0.55);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, R);
      g.addColorStop(0, rgba('#fffbe6', 0.95 * (1 - p))); g.addColorStop(0.45, rgba('#ffd76a', 0.7 * (1 - p))); g.addColorStop(1, rgba('#c9911f', 0));
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fill(); c.restore();
      starBurst(c, dx, dcy, Math.min(1, p * 1.15), U * 1.25, STAR);
      crescent(c, dx - U * 0.1, dcy, U * 1.12, ATK_ANG - 0.3, 1.1, U * 0.24, p, SLASH);
      crescent(c, dpos[0], dpos[1] - U * 0.9, U * 0.75, -2.5 + p * 1.4, 1.0, U * 0.16, p, SLASH);
      addGlow(c, dx, dcy, U * 1.3, '#fff3c4', 0.6 * (1 - p));
      FX.flashCol = '#fff3d6';
      FX.flash = Math.max(FX.flash, 0.16 * (1 - prog(p, 0, 0.3)));
      sparks(c, dx, dcy, a, t1, 0.25, 16, ['#fffbe6', '#ffd76a', '#ffb347'], { speed: 4.2, arc: TAU, up: 0.5, size: 1.9, seed: 301 });
    }
  }
  // ---- 2타: 먹 그림 (0.26) — 위아래 두 금빛 초승달 + 검은 먹 획 ----
  {
    const age = a - t2;
    if (age >= 0 && age < 0.42) {
      const p = age / 0.42;
      const grow = eout(Math.min(1, p / 0.3));
      crescent(c, dx - U * 0.28, dcy - U * 0.42, U * (1.15 + 0.45 * grow), -2.2 + 0.75 * grow, 1.25, U * 0.22, p, SLASH);
      crescent(c, dx - U * 0.18, dcy + U * 0.42, U * (1.12 + 0.48 * grow), 2.3 - 0.6 * grow, 1.3, U * 0.22, p, SLASH);
      const inkA = 0.85 * (1 - prog(p, 0.62, 1));
      brushStroke(c, dx - U * 1.05, dcy - U * 0.35, dx + U * 1.45, dcy + U * 0.42, U * 0.34, Math.min(1, p * 3.4), PAL_ILP.ink, inkA);
      brushStroke(c, dx - U * 0.85, dcy + U * 0.45, dx + U * 1.30, dcy - U * 0.18, U * 0.22, Math.min(1, p * 3.0), PAL_ILP.ink, inkA * 0.8);
      addGlow(c, dx, dcy, U * 1.5, '#fff3c4', 0.55 * (1 - p));
      sparks(c, dx, dcy, a, t2, 0.35, 18, ['#fffbe6', '#ffd76a', '#3a3226'], { speed: 4.6, arc: TAU, up: 0.6, size: 1.8, seed: 313 });
    }
  }
}

/* ---------- 삼묵법 ---------- */
function sammukDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM[S.skill.id][0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const hits = S.tier.hits, total = S.tier.total;
  const t1 = hits[0].at, t2 = hits[1].at, t3 = hits[2].at, tFin = hits[3].at;   // 0.15 / 0.45 / 0.825 / 0.925
  const GOLD = '#ffd76a';
  const SLASH = PAL_CHEOK.paleSlash;
  const STAR = PAL_CHEOK.straw;
  const STARBIG = PAL_CHEOK.strawBig;

  // ---- 바닥 먹 자국 (캐릭터·허수아비보다 먼저) ----
  const kInkG = prog(a, t1, t1 + 0.12) * (1 - prog(a, total - 0.25, total - 0.03));
  if (kInkG > 0) cheokInkSmear(c, dx - U * 0.75, dcy + U * 0.85, dx + U * 1.1, dcy + U * 0.15, U * 0.26, kInkG, 0.55 * kInkG);

  drawAllDummies(c, a, S);

  // ---- 주인공 ----
  let st = 'poised', wAng = -1.2, glowK = 0.3;
  if (a < t1) { st = 'charge'; wAng = -1.2 - 0.5 * prog(a, 0, t1); glowK = 0.55 + 0.35 * prog(a, 0, t1); }
  else if (a < t1 + 0.12) { st = 'slash'; wAng = lerp(-2.2, 0.45, eout(prog(a, t1, t1 + 0.12))); glowK = 0.85; }
  else if (a < t2) { st = 'poised'; wAng = -1.15; glowK = 0.4; }
  else if (a < t2 + 0.14) { st = 'sweep'; wAng = lerp(-2.4, 0.5, eout(prog(a, t2, t2 + 0.14))); glowK = 0.9; }
  else if (a < t3 - 0.04) { st = 'poised'; wAng = -1.1; glowK = 0.3 * (1 - prog(a, t2 + 0.3, t3 - 0.04)); }
  else if (a < tFin + 0.10) { st = 'slash'; wAng = lerp(-1.8, 0.55, eout(prog(a, t3 - 0.04, tFin + 0.06))); glowK = 0.95; }
  else { st = 'poised'; wAng = -1.2; glowK = 0.3 * (1 - prog(a, tFin + 0.1, total)); }
  drawHero(c, ox, oy, { stance: st, t: a * 5, weapon: 'greatsword', swordAng: wAng, blade: 'gold', glowCol: GOLD, glowK: glowK });

  // ---- 1·2타: 금빛 별 섬광 + 먹선 (0.15 / 0.45) ----
  for (let hi = 0; hi < 2; hi++) {
    const ht = hi === 0 ? t1 : t2;
    const age = a - ht;
    const dur = 0.26;
    if (age < 0 || age > dur) continue;
    const p = age / dur;
    const fade = Math.pow(1 - p, 1.2);
    const dirA = hi === 0 ? -0.72 : 0.62;
    // 먹선 궤적
    brushStroke(c, dx - Math.cos(dirA) * U * 0.95, dcy - Math.sin(dirA) * U * 0.60, dx + Math.cos(dirA) * U * 1.20, dcy + Math.sin(dirA) * U * 0.80, U * 0.26, Math.min(1, p * 3.2), PAL_ILP.ink, 0.82 * fade);
    slashBeam(c, dx - Math.cos(dirA) * U * 0.9, dcy - Math.sin(dirA) * U * 0.58, dx + Math.cos(dirA) * U * 1.0, dcy + Math.sin(dirA) * U * 0.66, U * 0.20, SLASH, fade);
    starBurst(c, dx, dcy, Math.min(1, p * 1.12), U * (hi === 0 ? 1.05 : 1.15), STAR);
    crescent(c, dx + (hi ? U * 0.15 : -U * 0.1), dcy, U * (hi ? 1.15 : 0.92), ATK_ANG + (hi ? 0.35 : -0.45) + p * 0.35, 1.0, U * 0.18, p, SLASH);
    addGlow(c, dx, dcy, U * 1.25, '#fff3c4', 0.6 * fade);
    sparks(c, dx, dcy, a, ht, 0.26, 14, ['#fffbe6', GOLD, '#ffb347'], { speed: 4.0, arc: TAU, up: 0.4, size: 1.8, seed: 331 + hi * 11 });
  }

  // ---- 먹 그림자 낙하 (t3 - 0.12 → t3) — 위에서 검을 든 그림자가 내려온다 ----
  const kD = prog(a, t3 - 0.14, t3 + 0.02);
  if (kD > 0 && a < tFin + 0.55) {
    const fadeD = 1 - prog(a, tFin + 0.18, tFin + 0.55);
    const gy = lerp(dcy - U * 2.35, dcy - U * 0.55, eout(Math.min(1, kD)));
    const gx = dx + U * 0.45 * (1 - eout(Math.min(1, kD)));
    cheokGhost(c, gx, gy + U * 0.55, 0.80, 0.95 * fadeD * Math.min(1, kD * 3), -0.18, a * 6, 'windup', -1.15, '#ffe6a8', '#2a1d10');
  }

  // ---- 3타 (0.825): 먹 그림자의 세로 베기 ----
  {
    const age = a - t3;
    if (age >= 0 && age < 0.20) {
      const p = age / 0.20;
      const fade = 1 - p;
      slashBeam(c, dx + U * 0.50, dcy - U * 1.25, dx - U * 0.25, dcy + U * 0.72, U * 0.34, SLASH, fade);
      starBurst(c, dx, dcy, Math.min(1, p * 1.2), U * 1.15, STAR);
      crescent(c, dx + U * 0.05, dcy - U * 0.1, U * 1.05, 0.55, 0.95, U * 0.20, p, SLASH);
      addGlow(c, dx, dcy, U * 1.3, '#fff3c4', 0.65 * fade);
      sparks(c, dx, dcy, a, t3, 0.22, 14, ['#fffbe6', GOLD, '#3a3226'], { speed: 4.2, arc: TAU, up: 0.5, size: 1.8, seed: 347 });
    }
  }

  // ---- 완성된 먹 그림 폭발 (0.925) ----
  const fa = a - tFin;
  if (fa >= 0) {
    const fdur = total - tFin;
    const p = clamp(fa / fdur, 0, 1);
    const fade = 1 - prog(p, 0.45, 1);
    FX.flashCol = '#fff3d6';
    if (fa < 0.04) FX.flash = Math.max(FX.flash, 0.17 * (1 - fa / 0.04));
    // 위에서 내리긋는 검은 먹 획
    const inkP = Math.min(1, fa / 0.10);
    brushStroke(c, dx + U * 0.95, dcy - U * 2.75, dx - U * 0.10, dcy + U * 0.55, U * 0.46, inkP, PAL_ILP.ink, 0.86 * fade);
    starBurst(c, dx, dcy, Math.min(1, fa / 0.26), U * 1.70, STARBIG);
    crossFlare(c, dx, dcy, U * 1.5 * (0.7 + 0.3 * eout(Math.min(1, fa / 0.06))), GOLD, '#ffffff', fade, 0.15);
    crescent(c, dx, dcy, U * 1.15, -0.45, 1.2, U * 0.26, Math.min(1, fa / 0.4), SLASH);
    addGlow(c, dx, dcy, U * 3.0 * (0.5 + 0.5 * eout(Math.min(1, p * 2))), '#fff3c4', 0.85 * fade);
    // 검은 먹 꽃잎
    inkSplash(c, dx, dcy + U * 0.15, Math.min(1, fa / 0.45), U * 1.75, 7, fade);
    cheokInkRays(c, dx, dcy, 10, U * 1.9 * (0.7 + 0.3 * eout(Math.min(1, p * 1.8))), 0.4 + p * 0.3, 0.7 * fade, 353);
    sparks(c, dx, dcy, a, tFin, 0.6, 30, ['#fffbe6', GOLD, '#ffb347', '#3a3226'], { speed: 5.2, arc: TAU, up: 1.0, size: 2.1, seed: 359 });
    smoke(c, dx, dcy, a, tFin + 0.04, 0.55, 8, '#7a5a20', 0.5, 1.3, 0.45, 367, 0.38);
  }
}

/* ---------- 무수불축 ---------- */
function musubulDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM[S.skill.id][0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const hits = S.tier.hits, total = S.tier.total;
  const t1 = hits[0].at, tFin = hits[5].at;    // 0.245 / 0.87
  const GOLD = '#ffd76a';
  const SLASH = PAL_CHEOK.paleSlash;
  const STAR = PAL_CHEOK.straw;
  const STARBIG = PAL_CHEOK.strawBig;

  // ---- 바닥 먹 자국 (캐릭터·허수아비보다 먼저) ----
  const kInkG = prog(a, tFin - 0.05, tFin + 0.10) * (1 - prog(a, total - 0.18, total));
  if (kInkG > 0) cheokInkSmear(c, dx - U * 1.35, dcy + U * 0.55, dx + U * 1.05, dcy + U * 0.10, U * 0.26, kInkG, 0.6 * kInkG);

  // ---- 발밑 금빛 회전 링 (바닥) — 캐릭터·허수아비보다 먼저 ----
  const kRing = prog(a, t1 - 0.02, t1 + 0.05) * (1 - prog(a, tFin - 0.02, tFin + 0.10));
  if (kRing > 0.01) {
    const R0 = U * 1.55;
    c.save(); c.globalCompositeOperation = 'lighter'; c.translate(ox, oy - U * 0.2); c.scale(1, W.PY); c.lineCap = 'round';
    const rot = a * 5.5;
    for (let i = 0; i < 2; i++) {
      const st = rot + i * Math.PI;
      c.strokeStyle = rgba('#c9911f', 0.45 * kRing); c.lineWidth = U * 0.22;
      c.beginPath(); c.arc(0, 0, R0, st, st + 1.9); c.stroke();
      c.strokeStyle = rgba('#ffd76a', 0.85 * kRing); c.lineWidth = U * 0.10;
      c.beginPath(); c.arc(0, 0, R0, st, st + 1.7); c.stroke();
      c.strokeStyle = rgba('#fffbe6', 0.95 * kRing); c.lineWidth = U * 0.035;
      c.beginPath(); c.arc(0, 0, R0, st + 0.05, st + 1.5); c.stroke();
    }
    c.restore();
    ellipseRing(c, ox, oy - U * 0.2, R0, '#ffd76a', 0.30 * kRing, 1.6);
  }

  drawAllDummies(c, a, S);

  // ---- 주인공 ----
  let st = 'poised', wAng = -1.2, glowK = 0.3;
  if (a < t1 - 0.02) { st = 'charge'; wAng = -1.25 - 0.4 * prog(a, 0, t1); glowK = 0.55 + 0.35 * prog(a, 0, t1); }
  else if (a < tFin - 0.05) {
    const idx = clamp(Math.floor((a - hits[0].at) / 0.09), 0, 4);
    st = idx % 2 ? 'slash' : 'sweep';
    wAng = ATK_ANG + (idx % 2 ? 0.55 : -0.9) + Math.sin(a * 30) * 0.15;
    glowK = 0.85;
  } else if (a < tFin + 0.12) { st = 'sweep'; wAng = lerp(-2.5, 0.4, eout(prog(a, tFin - 0.05, tFin + 0.10))); glowK = 0.95; }
  else { st = 'poised'; wAng = -1.2; glowK = 0.3 * (1 - prog(a, tFin + 0.12, total)); }
  drawHero(c, ox, oy, { stance: st, t: a * 6, weapon: 'greatsword', swordAng: wAng, blade: 'gold', glowCol: GOLD, glowK: glowK });

  // ---- 발도 6회 ----
  for (let i = 0; i < 6; i++) {
    const h = hits[i]; const age = a - h.at;
    const isLast = i === 5;
    const dur = isLast ? 0.36 : 0.22;
    if (age < 0 || age > dur) continue;
    const p = age / dur;
    const fade = Math.pow(1 - p, 1.2);
    const jx = (h1(i * 4.1 + 3) - 0.5) * U * 0.26;
    const jy = (h1(i * 6.7 + 5) - 0.5) * U * 0.24;
    if (i === 0) {
      // 1타: 세로로 길게 꽂히는 금빛 별 (높이 ≈ 키 1.7배)
      crossFlare(c, dx, dcy, U * 0.80, GOLD, '#ffffff', 0.95 * fade, Math.PI / 2);
      starBurst(c, dx, dcy, Math.min(1, p * 1.1), U * 0.95, STAR);
    } else if (!isLast) {
      // 2~5타: 가로 발도선 + 작은 별
      const side = i % 2 ? 1 : -1;
      slashBeam(c, dx - Math.cos(ATK_ANG) * U * 1.15, dcy - Math.sin(ATK_ANG) * U * 0.4, dx + Math.cos(ATK_ANG) * U * 1.25, dcy + Math.sin(ATK_ANG) * U * 0.55 + side * U * 0.12, U * 0.20, SLASH, fade);
      starBurst(c, dx + jx, dcy + jy, Math.min(1, p * 1.15), U * (0.80 + 0.06 * (i % 2)), STAR);
      crescent(c, dx + jx, dcy + jy, U * 0.65, ATK_ANG + (side > 0 ? 0.5 : -0.5), 0.95, U * 0.14, p, SLASH);
      brushStroke(c, dx - U * 0.75, dcy + U * 0.25, dx + U * 0.65, dcy - U * 0.30, U * 0.13, Math.min(1, p * 3.2), PAL_ILP.ink, 0.55 * fade);
    } else {
      // 6타: 마무리 초승달 참격 (폭 ≈ 키 2.4배) + 검은 먹선
      crescent(c, ox + U * 0.55, oy - U * 0.55, U * 1.45, -1.05, 1.35, U * 0.34, p, SLASH);
      slashBeam(c, dx + U * 0.55, dcy - U * 1.15, dx - U * 0.45, dcy + U * 0.95, U * 0.40, SLASH, fade);
      brushStroke(c, dx + U * 0.50, dcy - U * 1.10, dx - U * 0.40, dcy + U * 0.90, U * 0.30, Math.min(1, p * 3), PAL_ILP.ink, 0.82 * fade);
      starBurst(c, dx, dcy, Math.min(1, p * 1.1), U * 1.25, STARBIG);
      addGlow(c, dx, dcy, U * 1.9, '#fff3c4', 0.75 * fade);
      FX.flashCol = '#fff3d6';
      FX.flash = Math.max(FX.flash, 0.16 * (1 - prog(p, 0, 0.3)));
    }
    addGlow(c, dx + jx, dcy + jy, U * (isLast ? 1.6 : 0.95), GOLD, 0.5 * fade);
    sparks(c, dx + jx, dcy + jy, a, h.at, dur, isLast ? 24 : 9, ['#fffbe6', GOLD, '#ffb347'], { speed: isLast ? 5.2 : 3.6, arc: TAU, up: 0.4, size: 1.8, seed: 371 + i * 7 });
  }
}

/* ---------- 필력종횡 ---------- */
function pilryeokDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM[S.skill.id][0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const hits = S.tier.hits, total = S.tier.total;
  const t1 = hits[0].at, t2 = hits[1].at;    // 0.33 / 0.64
  const GOLD = '#ffd76a';
  const SLASH = PAL_CHEOK.paleSlash;
  const STAR = PAL_CHEOK.straw;

  // ---- 바닥 먹 자국 (캐릭터·허수아비보다 먼저) ----
  const kInkG = prog(a, t1, t1 + 0.10) * (1 - prog(a, total - 0.20, total));
  if (kInkG > 0) cheokInkSmear(c, dx - U * 0.65, dcy + U * 0.85, dx + U * 1.15, dcy + U * 0.35, U * 0.22, kInkG, 0.55 * kInkG);

  drawAllDummies(c, a, S);

  // ---- 주인공 ----
  let st = 'poised', wAng = -1.2, glowK = 0.3;
  if (a < t1 - 0.04) { st = 'charge'; wAng = -1.25 - 0.35 * prog(a, 0, t1); glowK = 0.55 + 0.3 * prog(a, 0, t1 - 0.04); }
  else if (a < t1 + 0.10) { st = 'sweep'; wAng = lerp(-2.3, 0.35, eout(prog(a, t1 - 0.04, t1 + 0.08))); glowK = 0.85; }
  else if (a < t2 - 0.04) { st = 'poised'; wAng = -1.2; glowK = 0.45; }
  else if (a < t2 + 0.12) { st = 'slash'; wAng = lerp(-2.1, 0.6, eout(prog(a, t2 - 0.04, t2 + 0.10))); glowK = 0.95; }
  else { st = 'poised'; wAng = -1.2; glowK = 0.3 * (1 - prog(a, t2 + 0.12, total)); }
  drawHero(c, ox, oy, { stance: st, t: a * 5.4, weapon: 'greatsword', swordAng: wAng, blade: 'gold', glowCol: GOLD, glowK: glowK });

  // ---- 1타: 가로 초승달 → 가로 먹선 (0.33) ----
  {
    const kW = prog(a, 0.06, t1);
    if (kW > 0 && a < t1 + 0.02) {
      const fadeW = 1 - prog(a, t1 - 0.04, t1 + 0.02);
      crescent(c, (ox + dx) * 0.5 - U * 0.05, dcy + U * 0.15, U * 1.20 * (0.55 + 0.45 * eout(kW)), -0.35, 1.15, U * 0.24, 1 - kW, SLASH);
      addGlow(c, (ox + dx) * 0.5, dcy + U * 0.1, U * 1.2, '#ffd76a', 0.4 * eout(kW) * fadeW);
      void fadeW;
    }
    const age = a - t1;
    if (age >= 0 && age < 0.28) {
      const p = age / 0.28;
      const fade = Math.pow(1 - p, 1.2);
      // 허수아비를 가로지르는 가로 먹선 (길이 ≈ 키 2.1배)
      slashBeam(c, ox + U * 0.25, dcy + U * 0.28, dx + U * 1.55, dcy - U * 0.04, U * 0.24, SLASH, fade);
      brushStroke(c, ox + U * 0.30, dcy + U * 0.30, dx + U * 1.60, dcy - U * 0.02, U * 0.20, Math.min(1, p * 3.2), PAL_ILP.ink, 0.8 * fade);
      starBurst(c, dx, dcy, Math.min(1, p * 1.15), U * 1.0, STAR);
      crescent(c, (ox + dx) * 0.5, dcy + U * 0.15, U * 1.20, -0.35, 1.15, U * 0.20, p, SLASH);
      addGlow(c, dx, dcy, U * 1.3, '#fff3c4', 0.6 * fade);
      sparks(c, dx, dcy, a, t1, 0.26, 14, ['#fffbe6', GOLD, '#3a3226'], { speed: 4.0, arc: TAU, up: 0.4, size: 1.8, seed: 383 });
    }
  }

  // ---- 2타 준비: 위로 솟는 세로 초승달 (0.40 → 0.64) ----
  {
    const kB = prog(a, t1 + 0.08, t2);
    if (kB > 0 && a < t2 + 0.03) {
      const fadeB = 1 - prog(a, t2 - 0.05, t2 + 0.03);
      const grow = eout(kB);
      crescent(c, ox + U * 0.42, oy - U * 0.42, U * (0.70 + 0.58 * grow), -1.85, 1.25, U * 0.26, 1 - kB, SLASH);
      addGlow(c, ox + U * 0.42, oy - U * 0.50, U * (0.9 + 0.5 * grow), '#ffd76a', 0.35 * grow * fadeB);
    }
    const age = a - t2;
    if (age >= 0 && age < 0.26) {
      const p = age / 0.26;
      const fade = Math.pow(1 - p, 1.2);
      // 세로로 내리긋는 먹선 (높이 ≈ 키 1.9배)
      const x0 = dx + U * 0.48, y0 = dcy - U * 1.42, x1 = dx - U * 0.24, y1 = dcy + U * 1.12;
      brushStroke(c, x0, y0, x1, y1, U * 0.34, Math.min(1, p * 3.2), PAL_ILP.ink, 0.88 * fade);
      slashBeam(c, x0, y0, x1, y1, U * 0.22, SLASH, fade);
      brushStroke(c, x0, y0, x1, y1, U * 0.16, Math.min(1, p * 3.2), PAL_ILP.gold, 0.75 * fade);
      starBurst(c, dx, dcy, Math.min(1, p * 1.1), U * 1.15, STAR);
      crescent(c, ox + U * 0.42, oy - U * 0.42, U * 1.28, -1.85, 1.25, U * 0.22, p, SLASH);
      addGlow(c, dx, dcy, U * 1.5, '#fff3c4', 0.65 * fade);
      FX.flashCol = '#fff3d6';
      FX.flash = Math.max(FX.flash, 0.14 * (1 - prog(p, 0, 0.3)));
      sparks(c, dx, dcy, a, t2, 0.26, 18, ['#fffbe6', GOLD, '#3a3226'], { speed: 4.4, arc: TAU, up: 0.5, size: 1.9, seed: 397 });
    }
  }
}

/* ---------- 6회차 저격 헬퍼 (초록 화살 · 조준 고리 · 금빛 휘감김) ---------- */
function snipeBolt(c, x0, y0, x1, y1, w, alpha, pal) {
  if (alpha <= 0 || w <= 0) return;
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  c.save(); c.globalCompositeOperation = 'lighter';
  const g = c.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, rgba(pal.glow, 0)); g.addColorStop(0.55, rgba(pal.mid, 0.52 * alpha)); g.addColorStop(1, rgba(pal.core, 0.95 * alpha));
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1 - ux * w * 0.8 + nx * w * 0.30, y1 - uy * w * 0.8 + ny * w * 0.30);
  c.lineTo(x1 + ux * w * 0.1, y1 + uy * w * 0.1);
  c.lineTo(x1 - ux * w * 0.8 - nx * w * 0.30, y1 - uy * w * 0.8 - ny * w * 0.30);
  c.closePath(); c.fill();
  c.strokeStyle = rgba('#ffffff', 0.9 * alpha); c.lineWidth = Math.max(1, w * 0.26); c.lineCap = 'round';
  c.beginPath(); c.moveTo(lerp(x0, x1, 0.4), lerp(y0, y1, 0.4)); c.lineTo(x1 - ux * w * 0.45, y1 - uy * w * 0.45); c.stroke();
  c.fillStyle = rgba(pal.core, Math.min(1, alpha * 1.2));
  c.beginPath();
  c.moveTo(x1 + ux * w * 0.66, y1 + uy * w * 0.66);
  c.lineTo(x1 - ux * w * 0.5 + nx * w * 0.42, y1 - uy * w * 0.5 + ny * w * 0.42);
  c.lineTo(x1 - ux * w * 0.5 - nx * w * 0.42, y1 - uy * w * 0.5 - ny * w * 0.42);
  c.closePath(); c.fill();
  c.restore();
  addGlow(c, x1, y1, w * 2.6, pal.mid, 0.5 * alpha);
}
function snipeWedgeBolt(c, x0, y0, x1, y1, w, alpha, pal) {
  // 쐐기 화살 — 앞머리가 쐐기(역삼각) 모양인 굵은 화살
  if (alpha <= 0 || w <= 0) return;
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  c.save(); c.globalCompositeOperation = 'lighter';
  const g = c.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, rgba(pal.glow, 0)); g.addColorStop(0.5, rgba(pal.mid, 0.5 * alpha)); g.addColorStop(1, rgba(pal.core, 0.9 * alpha));
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1 - ux * w * 1.5 + nx * w * 0.22, y1 - uy * w * 1.5 + ny * w * 0.22);
  c.lineTo(x1 - ux * w * 0.35 + nx * w * 0.62, y1 - uy * w * 0.35 + ny * w * 0.62);
  c.lineTo(x1 + ux * w * 0.75, y1 + uy * w * 0.75);
  c.lineTo(x1 - ux * w * 0.35 - nx * w * 0.62, y1 - uy * w * 0.35 - ny * w * 0.62);
  c.lineTo(x1 - ux * w * 1.5 - nx * w * 0.22, y1 - uy * w * 1.5 - ny * w * 0.22);
  c.closePath(); c.fill();
  c.strokeStyle = rgba('#ffffff', 0.85 * alpha); c.lineWidth = Math.max(1, w * 0.22); c.lineCap = 'round';
  c.beginPath(); c.moveTo(lerp(x0, x1, 0.45), lerp(y0, y1, 0.45)); c.lineTo(x1 - ux * w * 0.5, y1 - uy * w * 0.5); c.stroke();
  c.restore();
  addGlow(c, x1, y1, w * 2.6, pal.mid, 0.5 * alpha);
}
function snipeGlowArrow(c, x, y, ang, L, k, col) {
  // 손에 쥔 빛나는 화살 모양 (조준·차지용)
  if (k <= 0 || L <= 0) return;
  const cc = col || '#dff8b8';
  c.save(); c.translate(x, y); c.rotate(ang); c.globalCompositeOperation = 'lighter';
  c.fillStyle = rgba(cc, 0.85 * k);
  c.beginPath();
  c.moveTo(-L * 0.5, -L * 0.045); c.lineTo(L * 0.30, -L * 0.045); c.lineTo(L * 0.30, -L * 0.17); c.lineTo(L * 0.64, 0);
  c.lineTo(L * 0.30, L * 0.17); c.lineTo(L * 0.30, L * 0.045); c.lineTo(-L * 0.5, L * 0.045); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,' + Math.min(1, 0.9 * k) + ')'; c.lineWidth = Math.max(1, L * 0.035);
  c.beginPath(); c.moveTo(-L * 0.4, 0); c.lineTo(L * 0.36, 0); c.stroke();
  c.restore();
  addGlow(c, x, y, L * 1.05, '#8ee04a', 0.42 * k);
}
function snipeGoldSwirl(c, cx, cy, R, t, alpha, seed) {
  // 착탄 뒤 허수아비 주변을 감도는 노란-초록 소용돌이 선
  if (alpha <= 0 || R <= 0) return;
  c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const a0 = t * 2.4 + i * 1.257 + seed;
    const rr = R * (0.52 + 0.48 * h1(i * 2.1 + seed));
    c.strokeStyle = rgba(i % 2 ? '#ffd76a' : '#e8f28a', 0.55 * alpha);
    c.lineWidth = Math.max(1, R * 0.06);
    c.beginPath();
    for (let s = 0; s <= 14; s++) {
      const k = s / 14;
      const ang = a0 + k * 2.1;
      const r2 = rr * (0.72 + 0.28 * Math.sin(k * 5.2 + i));
      const px = cx + Math.cos(ang) * r2, py = cy + Math.sin(ang) * r2 * 0.72;
      if (s === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.stroke();
  }
  c.restore();
}

/* ---------- 꿰뚫는 저격 (0돌 / 6돌) ---------- */
function ggulDraw(c, a, S, six) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM.ggul[0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const hits = S.tier.hits, total = S.tier.total;
  const t1 = hits[0].at, t2 = hits[1].at;
  const tDisc = six ? hits[2].at : 9;
  const tShot1 = t1 - 0.07, tShot2 = t2 - 0.07;
  const G = '#7ee04a', RING = '#e8f28a', GOLD = '#ffd76a';
  const handx = ox + Math.cos(ATK_ANG) * U * 0.58, handy = oy - U * 0.72 + Math.sin(ATK_ANG) * U * 0.28;

  // ---- 바닥 초록 파동 고리 (6돌 · 허수아비보다 먼저) ----
  if (six) {
    const kR = prog(a, tDisc - 0.02, tDisc + 0.16) * (1 - prog(a, 1.40, total));
    if (kR > 0) {
      const grow = eout(Math.min(1, prog(a, tDisc - 0.02, tDisc + 0.24)));
      const RR = U * (0.8 + 1.15 * grow);
      ellipseRing(c, dx, dy, RR, G, 0.6 * kR, Math.max(1.5, U * 0.07));
      ellipseRing(c, dx, dy, RR * 0.8, RING, 0.42 * kR, Math.max(1, U * 0.035));
      ellipseRing(c, dx, dy, U * 0.9, '#d8f79a', 0.32 * kR, Math.max(1, U * 0.03));
    }
  }
  // ---- 허수아비 ----
  if (six) drawAllDummies(c, a, S); else drawDummyIdx(c, a, S, 0);

  // ---- 주인공 ----
  let st = 'poised';
  if (a < 0.12) st = 'charge';
  else if (a < tShot1) st = 'windup';
  else if (a < tShot2) st = a < tShot1 + 0.10 ? 'recoil' : 'windup';
  else st = a < t2 + 0.12 ? 'recoil' : 'poised';
  drawHero(c, ox, oy, { stance: st, t: a * 4, glowCol: G, glowK: 0.45 * (1 - prog(a, 0.78, total)), tint: '#bfe8a0', tintK: 0.26 * (1 - prog(a, 0.30, 0.44)) });
  const kbow = prog(a, 0.01, 0.10) * (1 - prog(a, tShot2 + 0.02, tShot2 + 0.16));
  if (kbow > 0) drawCrossbow(c, handx, handy, ATK_ANG, U * 0.82 * eout(prog(a, 0.01, 0.22)), kbow);

  // 0–0.12 화살 집결 (작은 초록 화살 불빛)
  const kgl = prog(a, 0, 0.05) * (1 - prog(a, 0.10, 0.16));
  if (kgl > 0) snipeGlowArrow(c, handx, handy, ATK_ANG, U * 0.55, kgl);

  // 0.12 도착 섬광 (1.56초)
  {
    const age = a - 0.12;
    if (age >= 0 && age < 0.14) {
      const f = 1 - age / 0.14;
      crossFlare(c, handx, handy, U * 0.8, RING, '#ffffff', 0.85 * f, ATK_ANG);
    }
  }
  // ---- 녹색 고리 조준 (0.12 → 2번째 발사) ----
  const kRing = prog(a, 0.10, 0.22) * (1 - prog(a, tShot2 + 0.02, tShot2 + 0.12));
  if (kRing > 0) {
    const cxx = ox + U * 0.44, cyy = oy - U * 0.72;
    const b = 0.94 + 0.06 * Math.sin(a * 34);
    c.save(); c.globalCompositeOperation = 'lighter';
    c.strokeStyle = rgba(RING, 0.85 * kRing); c.lineWidth = Math.max(1.8, U * 0.075);
    c.beginPath(); c.ellipse(cxx, cyy, U * 0.40 * b, U * 0.86 * b, 0, 0, TAU); c.stroke();
    c.strokeStyle = rgba('#ffffff', 0.7 * kRing); c.lineWidth = Math.max(1, U * 0.028);
    c.beginPath(); c.ellipse(cxx, cyy, U * 0.40 * b, U * 0.86 * b, 0, 0, TAU); c.stroke();
    // 좌→우로 몰려드는 속도선
    c.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const ph = (a * 2.2 + i * 0.29) % 1;
      const yy = cyy + (h1(i * 2.3 + 5) - 0.5) * U * 1.7;
      const x1 = cxx - U * 0.52, x0 = x1 - U * (0.7 - 0.45 * ph);
      c.strokeStyle = rgba(RING, 0.6 * kRing * Math.sin(Math.PI * ph));
      c.lineWidth = Math.max(1, U * 0.035);
      c.beginPath(); c.moveTo(x0, yy); c.lineTo(x1, yy); c.stroke();
    }
    c.restore();
    addGlow(c, cxx, cyy, U * 1.15, G, 0.3 * kRing);
  }
  // ---- 발사 섬광 + 화살 비행 (1·2번째) ----
  for (const ts of [tShot1, tShot2]) {
    const dest = ts === tShot1 ? t1 : t2;
    const age = a - ts;
    if (age >= 0 && age < 0.14) {
      const f = 1 - age / 0.14;
      crossFlare(c, handx, handy, U * 0.85, G, '#f4ffe0', 0.9 * f, ATK_ANG);
      addGlow(c, handx, handy, U * 1.25, G, 0.55 * f);
      FX.flashCol = '#eaffd6'; FX.flash = Math.max(FX.flash, 0.08 * f);
    }
    if (a >= ts && a < dest + 0.02) {
      const kk = Math.min(1, prog(a, ts, dest));
      const hx = lerp(handx, dx, kk), hy = lerp(handy, dcy, kk);
      const tx = lerp(handx, hx, 0.42), ty = lerp(handy, hy, 0.42);
      snipeBolt(c, tx, ty, hx, hy, U * 0.34, Math.min(1, kk * 5) * (1 - prog(a, dest, dest + 0.02)), PAL_SNIPE.boltHot);
    }
  }
  // ---- 관통 궤적 (히트 뒤에도 남는 초록-금빛 선) ----
  const kLine = prog(a, tShot1, t1) * (1 - prog(a, six ? 1.02 : 0.94, total));
  if (kLine > 0) {
    c.save(); c.globalCompositeOperation = 'lighter';
    const lg = c.createLinearGradient(handx, handy, dx, dcy);
    lg.addColorStop(0, rgba(G, 0.10 * kLine)); lg.addColorStop(0.55, rgba('#d8f79a', 0.5 * kLine)); lg.addColorStop(1, rgba('#fffbe6', 0.8 * kLine));
    c.strokeStyle = lg; c.lineWidth = Math.max(1.2, U * 0.055);
    c.beginPath(); c.moveTo(handx, handy); c.lineTo(dx, dcy); c.stroke(); c.restore();
  }
  // ---- 착탄 별 섬광 1·2 ----
  {
    const age = a - t1;
    if (age >= 0 && age < 0.30) {
      const p = age / 0.30;
      starBurst(c, dx, dcy, p, U * (six ? 0.58 : 0.68), PAL_SNIPE.starBig);
      addGlow(c, dx, dcy, U * (six ? 1.3 : 1.35) * (0.55 + 0.45 * eout(Math.min(1, p * 3))), G, 0.5 * (1 - prog(p, 0.15, 0.85)));
      FX.flashCol = '#f2ffe0'; FX.flash = Math.max(FX.flash, (six ? 0.14 : 0.12) * (1 - prog(p, 0, 0.4)));
      sparks(c, dx, dcy, a, t1, 0.32, 16, ['#f2ffe0', '#b7f07a', G], { speed: 3.0, arc: TAU, up: 0.4, size: 1.4, seed: 401 });
    }
  }
  {
    const age = a - t2;
    if (age >= 0 && age < 0.34) {
      const p = age / 0.34;
      starBurst(c, dx, dcy, p, U * (six ? 0.86 : 0.82), six ? PAL_SNIPE.goldStar : PAL_SNIPE.starBig);
      addGlow(c, dx, dcy, U * (six ? 1.7 : 1.65) * (0.55 + 0.45 * eout(Math.min(1, p * 3))), six ? GOLD : G, 0.55 * (1 - prog(p, 0.15, 0.85)));
      FX.flashCol = six ? '#fff3d0' : '#f2ffe0'; FX.flash = Math.max(FX.flash, 0.15 * (1 - prog(p, 0, 0.4)));
      sparks(c, dx, dcy, a, t2, 0.38, 22, ['#fffbe6', '#ffe08a', '#b7f07a', G], { speed: 3.8, arc: TAU, up: 0.6, size: 1.6, seed: 409 });
    }
  }
  // ---- 금빛 휘감김 잔향 ----
  const kGn = prog(a, t2 + 0.02, t2 + 0.16) * (1 - prog(a, six ? 1.08 : 0.90, total));
  if (kGn > 0) {
    snipeGoldSwirl(c, dx, dcy, U * (six ? 1.25 : 1.0), a, kGn, 17);
    smoke(c, dx, dcy, a, t2 + 0.06, 0.55, 8, six ? '#8a7a3a' : '#5a7a3a', 0.42, 1.0, 0.5, 61, 0.45);
  }
  // ---- 6돌: 거대 황금 폭발 + 초록 파동 (0.76초) ----
  if (six) {
    const age = a - tDisc;
    if (age >= 0) {
      const p = clamp(age / (total - tDisc), 0, 1);
      const kd = eout(Math.min(1, p * 6 + 0.15));
      const Rd = U * (0.5 + 1.5 * kd);
      const da = 1 - prog(p, 0.10, 0.52);
      if (da > 0) {
        c.save(); c.globalCompositeOperation = 'lighter';
        c.translate(dx, dy - U * 0.15); c.scale(1, 0.56);
        const dg = c.createRadialGradient(0, 0, 0, 0, 0, Rd);
        dg.addColorStop(0, rgba('#ffffff', 0.98 * da)); dg.addColorStop(0.32, rgba('#fff6c8', 0.92 * da));
        dg.addColorStop(0.62, rgba('#ffd76a', 0.78 * da)); dg.addColorStop(0.86, rgba('#e8a020', 0.45 * da)); dg.addColorStop(1, rgba('#c9781a', 0));
        c.fillStyle = dg; c.beginPath(); c.arc(0, 0, Rd, 0, TAU); c.fill();
        c.strokeStyle = rgba('#fffbe6', 0.9 * da); c.lineWidth = Math.max(1.5, U * 0.07);
        c.beginPath(); c.arc(0, 0, Rd * 0.92, 0, TAU); c.stroke();
        c.restore();
        addGlow(c, dx, dy - U * 0.32, Rd * 1.55, '#ffd76a', 0.5 * da);
        lightPillar(c, dx, dy - U * 0.2, U * 4.2 * eout(Math.min(1, p * 5)), U * 0.62, 0.85 * da, '#fffbe6', '#ffd76a');
        jagCracks(c, dx, dy - U * 0.1, prog(age, 0, 0.25), 0.85 * (1 - prog(age, 0.3, 0.8)), 12, 5, U * 2.1, '#fff3c4');
        sparks(c, dx, dcy, a, tDisc, 0.6, 40, ['#fffbe6', '#ffe08a', '#ffb347', '#ffd76a'], { speed: 5.2, arc: TAU, up: 1.4, size: 2.0, seed: 421 });
        FX.flashCol = '#fff3d0'; FX.flash = Math.max(FX.flash, 0.22 * (1 - prog(age, 0, 0.18)));
      }
      const kg = prog(a, tDisc + 0.16, tDisc + 0.34) * (1 - prog(a, total - 0.42, total));
      if (kg > 0) {
        ellipseRing(c, dx, dy, U * 1.95, G, 0.6 * kg, Math.max(1.6, U * 0.07));
        ellipseRing(c, dx, dy, U * 1.62, RING, 0.45 * kg, Math.max(1, U * 0.04));
        lightPillar(c, dx, dy - U * 0.15, U * 4.2, U * 0.42, 0.55 * kg, '#eaffd6', '#7ee04a');
        sparks(c, dx, dcy, a, tDisc + 0.2, 0.9, 26, ['#eaffd6', '#b7f07a', G], { speed: 3.4, arc: TAU, up: 1.4, size: 1.7, seed: 431 });
      }
      smoke(c, dx, dcy, a, tDisc + 0.2, 0.7, 10, '#3a7a2a', 0.5, 1.3, 0.5, 53, 0.5);
    }
  }
}

/* ---------- 사격 · 이중 사격 · 쇠뇌 사격 · 집중 사격 · 쐐기 화살 공통 골격 ---------- */
function snipeShotDraw(c, a, S, o) {
  // o: { id, shots:[{ts,th}], starS:[..], boltLen, boltW, bowL, aimMode(0 none), aimColor }
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM[o.id][0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const total = S.tier.total;
  const G = '#7ee04a';
  const handx = ox + Math.cos(ATK_ANG) * U * 0.58, handy = oy - U * 0.72 + Math.sin(ATK_ANG) * U * 0.28;
  const shots = o.shots;             // [{ts, th}] 발사·착탄 시점
  const ts0 = shots[0].ts, th0 = shots[0].th;
  // o.kb: 착탄 넉백(밀쳐내는 화살 전용) — kb를 넘긴 도술만 허수아비가 밀려난다
  const kb = o.kb ? o.kb(a) : null;
  if (o.kbPre) o.kbPre(c, a, S, { U, dx, dy, dcy, total, kb });
  drawDummyIdx(c, a, S, 0, kb);

  // ---- 주인공 자세 ----
  let st = 'poised';
  if (a < ts0) st = a < 0.05 ? 'charge' : (o.aimSt || 'windup');
  else if (a < ts0 + 0.10) st = 'recoil';
  else if (a < th0 + 0.10) st = 'windup';
  else st = 'poised';
  drawHero(c, ox, oy, { stance: st, t: a * 4, glowCol: G, glowK: 0.42 * (1 - prog(a, total - 0.22, total)), tint: '#bfe8a0', tintK: 0.22 * (1 - prog(a, ts0 - 0.02, ts0 + 0.06)) });
  const kbow = prog(a, 0.005, 0.06) * (1 - prog(a, ts0 + 0.01, ts0 + 0.10));
  if (kbow > 0) drawCrossbow(c, handx, handy, ATK_ANG, (o.bowL || U * 0.8) * eout(prog(a, 0.005, Math.min(ts0, 0.12))), kbow);

  // ---- 조준 중 화살 빛 (aimMode: 1=화살, 2=차지 단계) ----
  if (o.aimMode === 1) {
    const ka = prog(a, 0, Math.min(0.10, ts0 * 0.6)) * (1 - prog(a, ts0 - 0.01, ts0 + 0.04));
    if (ka > 0) snipeGlowArrow(c, handx, handy, ATK_ANG, o.aimLen || U * (0.55 + 0.35 * prog(a, 0.05, ts0)), ka * (0.85 + 0.15 * Math.sin(a * 46)));
  }

  // ---- 발사 섬광 + 화살 비행 + 착탄 ----
  for (let si = 0; si < shots.length; si++) {
    const sh = shots[si];
    const mg = a - sh.ts;
    if (mg >= 0 && mg < 0.10) {
      const f = 1 - mg / 0.10;
      crossFlare(c, handx, handy, U * (o.muzzle || 0.72), G, '#f4ffe0', 0.9 * f, ATK_ANG);
      addGlow(c, handx, handy, U * 1.1, G, 0.55 * f);
      FX.flashCol = '#eaffd6'; FX.flash = Math.max(FX.flash, 0.08 * f);
    }
    if (a >= sh.ts && a < sh.th + 0.02) {
      const kk = Math.min(1, prog(a, sh.ts, sh.th));
      const hx = lerp(handx, dx, kk), hy = lerp(handy, dcy, kk);
      const BL = o.boltLen || U * 0.42, BW = o.boltW || U * 0.14;
      const tx = hx - Math.cos(ATK_ANG) * BL * (0.6 + 0.4 * kk), ty = hy - Math.sin(ATK_ANG) * BL * (0.6 + 0.4 * kk) * 0.8;
      if (o.wedge) snipeWedgeBolt(c, tx, ty, hx, hy, BW, Math.min(1, kk * 5) * (1 - prog(a, sh.th, sh.th + 0.02)), PAL_SNIPE.bolt);
      else snipeBolt(c, tx, ty, hx, hy, BW, Math.min(1, kk * 5) * (1 - prog(a, sh.th, sh.th + 0.02)), PAL_SNIPE.bolt);
    }
    const age = a - sh.th;
    const life = o.hitLife || 0.25;
    if (age >= 0 && age < life) {
      const p = age / life;
      const ss = (o.starS && o.starS[si]) || U * 0.36;
      starBurst(c, dx, dcy, p, ss, o.starPal || PAL_SNIPE.star);
      addGlow(c, dx, dcy, ss * 1.55 * (0.6 + 0.5 * eout(Math.min(1, p * 3))), o.glowCol || G, 0.45 * (1 - prog(p, 0.2, 0.9)));
      sparks(c, dx, dcy, a, sh.th, life * 1.05, o.sparkN || 12, ['#f2ffe4', '#c8f79a', G], { speed: o.sparkSpd || 2.8, arc: TAU, up: 0.3, size: 1.3, seed: 411 + si * 13 });
      FX.flashCol = '#f2ffe0'; FX.flash = Math.max(FX.flash, 0.05 * (1 - prog(p, 0, 0.4)));
    }
  }
  if (o.extra) o.extra(c, a, S, { U, ox, oy, dx, dy, dcy, handx, handy, G, kb });
}

function sagyekDraw(c, a, S) {
  snipeShotDraw(c, a, S, { id: 'sagyek', shots: [{ ts: 0.13, th: 0.325 }], starS: [W.U * 0.27], boltLen: W.U * 0.50, boltW: W.U * 0.14, bowL: W.U * 0.80 });
}
function ijungDraw(c, a, S) {
  snipeShotDraw(c, a, S, { id: 'ijung', shots: [{ ts: 0.125, th: 0.325 }, { ts: 0.22, th: 0.45 }], starS: [W.U * 0.24, W.U * 0.29], boltLen: W.U * 0.46, boltW: W.U * 0.13, bowL: W.U * 0.78 });
}
function soenoeDraw(c, a, S) {
  snipeShotDraw(c, a, S, { id: 'soenoe', shots: [{ ts: 0.13, th: 0.375 }], starS: [W.U * 0.35], boltLen: W.U * 0.92, boltW: W.U * 0.16, bowL: W.U * 0.82, hitLife: 0.24 });
}
/* ---------- 밀쳐내는 화살: 착탄 넉백 ----------
   착탄(0.35초) 순간 허수아비가 공격 방향(DIR)으로 약 1.05m 빠르게 밀려나 감속해 멈추고,
   0.48~0.52초 잠깐 멈춘 뒤 후딜(0.52~0.66초)에 원위치로 돌아온다. */
const MILCHEO_KB = { at: 0.35, outDur: 0.14, holdEnd: 0.52, backDur: 0.14, distM: 1.05 };
function milcheoKnock(a) {
  const K = MILCHEO_KB;
  const age = a - K.at;
  if (age < 0) return null;
  const pOut = clamp(age / K.outDur, 0, 1);
  const kOut = 1 - Math.pow(1 - pOut, 2.2);                      // 착탄 순간 빠르게 → 감속하며 정지
  const kRet = eout(prog(a, K.holdEnd, K.holdEnd + K.backDur));  // 후딜 끝 원위치 복귀
  const k = kOut * (1 - kRet);
  const m = K.distM * k;
  const vel = Math.pow(1 - pOut, 1.2) * (1 - kRet);              // 0..1 이동 속도(잔상·기울기용)
  const lean = (0.26 * vel + 0.09 * kOut * (1 - kRet)) * clamp(age / 0.025, 0, 1);
  return { k: k, m: m, dx: DIR[0] * m * W.ppm, dy: DIR[1] * m * W.ppm * W.PY, vel: vel, lean: lean, pOut: pOut, kOut: kOut, kRet: kRet, age: age };
}
function milcheoDraw(c, a, S) {
  const G = '#7ee04a', WHITE = '#eaffd6';
  snipeShotDraw(c, a, S, {
    id: 'milcheo', shots: [{ ts: 0.15, th: 0.35 }], starS: [W.U * 0.30], boltLen: W.U * 0.78, boltW: W.U * 0.20, bowL: W.U * 0.82, hitLife: 0.22,
    kb: milcheoKnock,
    kbPre(c, a, S, q) {
      const U = q.U, kb = q.kb;
      if (!kb) return;
      const age = kb.age;
      // 바닥 충격파 링 — 착탄 지점에서 초록-흰 고리 두 겹이 퍼짐 (0.35~0.53초)
      for (const off of [0, 0.05]) {
        const kq = prog(age, off - 0.03, off + 0.18);
        if (kq > 0 && kq < 1) ellipseRing(c, q.dx, q.dy, U * (0.28 + 0.80 * eout(kq)), G, 0.42 * (1 - kq), Math.max(1.2, U * 0.05 * (1 - kq) + 1));
      }
      // 밀쳐내는 충격파 — 착탄 지점에서 오른쪽(공격 방향)으로 부풀며 밀려가는 바닥의 초록-흰 호 (0.35~0.51초)
      const kA = prog(age, -0.02, 0.16);
      if (kA > 0 && kA < 1) {
        const aA = Math.pow(1 - kA, 0.7);
        const cxA = q.dx + kb.dx * 0.35, cyA = q.dy;
        const rx = U * (0.45 + 0.78 * eout(kA));
        c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
        c.strokeStyle = rgba(G, 0.65 * aA); c.lineWidth = Math.max(1.2, U * 0.085 * (1 - 0.5 * kA));
        c.beginPath(); c.ellipse(cxA, cyA, rx, rx * W.PY, 0, -0.95, 0.95); c.stroke();
        c.strokeStyle = rgba(WHITE, 0.80 * aA); c.lineWidth = Math.max(1.1, U * 0.05 * (1 - 0.5 * kA));
        c.beginPath(); c.ellipse(cxA, cyA, rx, rx * W.PY, 0, -1.05, 1.05); c.stroke();
        c.restore();
      }
      // 밀려나는 발밑 먼지
      dustPuff(c, q.dx + kb.dx * 0.55, q.dy + kb.dy * 0.55, a, 0.35, 5, 61, 0.5, 0.42);
    },
    extra(c, a, S, q) {
      const U = q.U, kb = q.kb, G = q.G;
      if (!kb) return;
      // 허수아비 이동 궤적 잔상 — 지나온 두 위치에 빛을 더해 그리는 반투명 허수아비(바람 잔상)
      const gv = clamp(Math.sqrt(Math.max(0, kb.vel)) * 1.0, 0, 1);
      if (gv > 0.03 && kb.k > 0.04) {
        for (const g of [[0.30, 0.24], [0.60, 0.40]]) {
          const gm = MILCHEO_KB.distM * kb.k * g[0];
          const gx = q.dx + DIR[0] * gm * W.ppm, gy = q.dy + DIR[1] * gm * W.ppm * W.PY;
          const ga = g[1] * gv;
          if (ga > 0.01) {
            c.save(); c.globalCompositeOperation = 'lighter';
            drawDummy(c, gx, gy, { alpha: ga, rot: kb.lean * g[0], flail: 0 });
            c.restore();
            addGlow(c, gx, gy - U * 0.62, U * 0.62, G, 0.14 * gv);
          }
        }
      }
      // 바람선 — 착탄 지점에서 허수아비 몸을 스쳐 공격 방향으로 날아가는 초록-흰 선
      const kW = prog(kb.age, 0, 0.14);
      if (kW > 0 && kW < 1) {
        const ux = Math.cos(ATK_ANG), uy = Math.sin(ATK_ANG), px = -uy, py = ux;
        const e = eout(kW), env = Math.pow(Math.sin(Math.PI * kW), 0.7);
        c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
        for (let i = 0; i < 7; i++) {
          const off = (h1(i * 3.1 + 23) - 0.5) * U * 1.7;
          const travel = U * (0.18 + 0.75 * e) * (0.8 + 0.4 * h1(i * 1.7 + 5));
          const len = U * (0.36 + 0.42 * h1(i * 2.3 + 11)) * (0.45 + 0.55 * env);
          const cx0 = q.dx + kb.dx * 0.5 + ux * travel + px * off * 0.35;
          const cy0 = q.dcy + kb.dy * 0.5 + uy * travel + py * off * 0.9;
          const al = env * (0.50 + 0.35 * h1(i * 4.1 + 9));
          if (al <= 0.02) continue;
          c.strokeStyle = rgba(i % 3 === 0 ? WHITE : G, al);
          c.lineWidth = Math.max(1.2, U * (i % 3 === 0 ? 0.055 : 0.042));
          c.beginPath(); c.moveTo(cx0 - ux * len * 0.5, cy0 - uy * len * 0.5); c.lineTo(cx0 + ux * len * 0.5, cy0 + uy * len * 0.5); c.stroke();
        }
        c.restore();
      }
    }
  });
}
function sswaegiDraw(c, a, S) {
  snipeShotDraw(c, a, S, {
    id: 'sswaegi', shots: [{ ts: 0.425, th: 0.575 }], starS: [W.U * 0.47], boltLen: W.U * 1.12, boltW: W.U * 0.22,
    bowL: W.U * 0.84, wedge: true, aimMode: 1, aimLen: W.U * 1.05, aimSt: 'windup', hitLife: 0.22, sparkN: 16,
    extra(c, a, S, q) {
      const U = q.U, dx = q.dx, dcy = q.dcy;
      // 착탄 뒤 초록 불꽃이 한 번 더 퍼짐 (2.40~2.45초)
      const age = a - 0.60;
      if (age >= 0 && age < 0.22) {
        const p = age / 0.22;
        sparks(c, dx, dcy, a, 0.60, 0.22, 22, ['#f2ffe4', '#b7f07a', '#7ee04a'], { speed: 4.6, arc: TAU, up: 0.4, size: 1.6, seed: 443 });
        addGlow(c, dx, dcy, U * 1.2 * (0.5 + 0.5 * eout(p)), '#8ee04a', 0.4 * (1 - p));
      }
    }
  });
}
function jipsagyeokDraw(c, a, S) {
  const U = W.U;
  snipeShotDraw(c, a, S, {
    id: 'jipsagyeok', shots: [{ ts: 0.25, th: 0.45 }], starS: [U * 0.31], boltLen: U * 0.56, boltW: U * 0.15, bowL: U * 0.80,
    aimMode: 1, aimLen: U * 1.0, aimSt: 'windup', hitLife: 0.27, sparkN: 14, sparkSpd: 3.2,
    extra(c, a, S, q) {
      const U = q.U, handx = q.handx, handy = q.handy;
      // 0.10~0.25 집중 조준 — 손끝에 맺히는 섬광과 작은 링
      const kf = prog(a, 0.10, 0.16) * (1 - prog(a, 0.25, 0.31));
      if (kf > 0) {
        addGlow(c, handx + U * 0.35, handy, U * (0.45 + 0.25 * kf), '#a8f06a', 0.5 * kf);
        crossFlare(c, handx + U * 0.5, handy, U * (0.34 + 0.1 * Math.sin(a * 50)), '#dff8b8', '#ffffff', 0.7 * kf, ATK_ANG);
      }
    }
  });
}
function iljeomDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM.iljeom[0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const total = S.tier.total, tShot = 1.00, tHit = 1.17;
  const G = '#7ee04a', RING = '#e8f28a';
  const handx = ox + Math.cos(ATK_ANG) * U * 0.58, handy = oy - U * 0.72 + Math.sin(ATK_ANG) * U * 0.28;
  drawDummyIdx(c, a, S, 0);
  let st = 'charge';
  if (a >= tShot && a < tShot + 0.10) st = 'recoil'; else if (a >= tShot + 0.10) st = 'poised';
  drawHero(c, ox, oy, { stance: st, t: a * 3.4, glowCol: G, glowK: 0.4 + 0.25 * prog(a, 0.3, 1.0) * (1 - prog(a, tShot, tShot + 0.2)), tint: '#bfe8a0', tintK: 0.24 * (1 - prog(a, tShot, tShot + 0.1)) });
  const kbow = prog(a, 0.005, 0.08) * (1 - prog(a, tShot + 0.01, tShot + 0.12));
  if (kbow > 0) drawCrossbow(c, handx, handy, ATK_ANG, U * 0.84 * eout(prog(a, 0.005, 0.14)), kbow);
  // 차지 1단 (0~0.30): 작은 화살 불빛
  const k1 = prog(a, 0, 0.08) * (1 - prog(a, 0.30, 0.40));
  if (k1 > 0) snipeGlowArrow(c, handx, handy, ATK_ANG, U * (0.55 + 0.15 * prog(a, 0, 0.30)), k1);
  // 차지 2·3단 (0.30~1.00): 세로로 큰 화살 모양 불빛 + 링
  const k2 = prog(a, 0.30, 0.42) * (1 - prog(a, tShot - 0.01, tShot + 0.04));
  if (k2 > 0) {
    const st3 = prog(a, 0.65, 0.78);           // 3단으로 갈수록 밝아짐
    const hh = U * (0.52 + 0.20 * st3);
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    // 세로 화살 (위·아래 깃)
    c.fillStyle = rgba('#dff8b8', 0.82 * k2);
    c.beginPath();
    c.moveTo(handx + U * 0.10, handy - hh); c.lineTo(handx + U * 0.42, handy - hh * 0.42); c.lineTo(handx + U * 0.16, handy - hh * 0.18);
    c.lineTo(handx + U * 0.16, handy + hh * 0.18); c.lineTo(handx + U * 0.42, handy + hh * 0.42); c.lineTo(handx + U * 0.10, handy + hh);
    c.lineTo(handx - U * 0.06, handy + hh * 0.34); c.lineTo(handx - U * 0.06, handy - hh * 0.34); c.closePath(); c.fill();
    c.strokeStyle = rgba('#ffffff', 0.85 * k2); c.lineWidth = Math.max(1.2, U * 0.05);
    c.beginPath(); c.moveTo(handx + U * 0.10, handy - hh * 0.74); c.lineTo(handx + U * 0.10, handy + hh * 0.74); c.stroke();
    c.restore();
    // 가로 화살 (오른쪽 조준)
    snipeGlowArrow(c, handx + U * 0.16, handy, ATK_ANG, U * (0.78 + 0.26 * st3), k2);
    // 3단 링
    if (st3 > 0) {
      const b = 0.92 + 0.08 * Math.sin(a * 38);
      c.save(); c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rgba(RING, 0.8 * k2 * st3); c.lineWidth = Math.max(1.4, U * 0.055);
      c.beginPath(); c.ellipse(handx + U * 0.25, handy, U * 0.52 * b, U * 0.9 * b, 0, 0, TAU); c.stroke();
      c.restore();
    }
    addGlow(c, handx + U * 0.15, handy, U * (1.15 + 0.35 * st3), G, 0.4 * k2);
    // 차지 단계 섬광 (0.30 · 0.65)
    for (const tc of [0.30, 0.65]) {
      const age = a - tc;
      if (age >= 0 && age < 0.16) crossFlare(c, handx + U * 0.15, handy, U * (0.5 + 0.4 * (1 - age / 0.16)), RING, '#ffffff', 0.8 * (1 - age / 0.16), ATK_ANG);
    }
  }
  // 발사 섬광
  const mg = a - tShot;
  if (mg >= 0 && mg < 0.12) {
    const f = 1 - mg / 0.12;
    crossFlare(c, handx, handy, U * 1.35, G, '#f4ffe0', 0.95 * f, ATK_ANG);
    addGlow(c, handx, handy, U * 1.7, G, 0.6 * f);
    FX.flashCol = '#eaffd6'; FX.flash = Math.max(FX.flash, 0.1 * f);
  }
  // 긴 초록 화살 비행 (길이 ≈ 키 1.5배)
  if (a >= tShot && a < tHit + 0.02) {
    const kk = Math.min(1, prog(a, tShot, tHit));
    const hx = lerp(handx, dx, kk), hy = lerp(handy, dcy, kk);
    const BL = U * 1.95;
    snipeBolt(c, hx - Math.cos(ATK_ANG) * BL, hy - Math.sin(ATK_ANG) * BL * 0.82, hx, hy, U * 0.26, Math.min(1, kk * 5) * (1 - prog(a, tHit, tHit + 0.02)), PAL_SNIPE.boltHot);
  }
  // 착탄 별 섬광 (≈ 키 0.9배)
  const age = a - tHit;
  if (age >= 0 && age < 0.24) {
    const p = age / 0.24;
    starBurst(c, dx, dcy, p, U * 0.42, PAL_SNIPE.starBig);
    addGlow(c, dx, dcy, U * 1.05 * (0.55 + 0.5 * eout(Math.min(1, p * 3))), G, 0.5 * (1 - prog(p, 0.15, 0.85)));
    sparks(c, dx, dcy, a, tHit, 0.24, 18, ['#f2ffe4', '#fffbe6', '#b7f07a', G], { speed: 3.8, arc: TAU, up: 0.5, size: 1.5, seed: 451 });
    FX.flashCol = '#f2ffe0'; FX.flash = Math.max(FX.flash, 0.1 * (1 - prog(p, 0, 0.4)));
  }
}

/* ---------- 반동 사격 ---------- */
function bandongDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM.bandong[0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const total = S.tier.total, tShot = 0.10, tHit = 0.30;
  const G = '#7ee04a';
  const kb0 = sp(wpt(-1.45, 0)); const kx = kb0[0], ky = kb0[1];
  const handx = ox + Math.cos(ATK_ANG) * U * 0.58, handy = oy - U * 0.72 + Math.sin(ATK_ANG) * U * 0.28;
  drawDummyIdx(c, a, S, 0);
  // 반동 이동: 0.08→0.26 뒤로, 0.68→0.88 원위치
  const kBack = eout(prog(a, 0.08, 0.26));
  const kRet = eout(prog(a, total - 0.22, total - 0.02));
  const kpos = kBack * (1 - kRet);
  const hx = lerp(ox, kx, kpos), hy = lerp(oy, ky, kpos);
  // 발사 자리에 남는 초록 잔상
  const kGhost = prog(a, tShot, tShot + 0.08) * (1 - prog(a, 0.36, 0.52));
  if (kGhost > 0) {
    drawHero(c, ox, oy, { sil: '#7ee04a', alpha: 0.78 * kGhost, noShadow: true, stance: 'recoil', t: a * 4 });
    addGlow(c, ox, oy - U * 0.55, U * 0.9, G, 0.35 * kGhost);
  }
  let st = 'poised';
  if (a < tShot) st = a < 0.04 ? 'charge' : 'windup'; else if (a < 0.30) st = 'recoil'; else if (kRet > 0) st = 'poised';
  drawHero(c, hx, hy, { stance: st, t: a * 4, glowCol: G, glowK: 0.42 * (1 - prog(a, 0.5, total)), tint: '#bfe8a0', tintK: 0.22 * (1 - prog(a, tShot - 0.02, tShot + 0.05)) });
  // 뛰어난 자리 먼지
  dustPuff(c, ox, oy, a, 0.09, 6, 41, 0.55, 0.55);
  const kbow = prog(a, 0.005, 0.05) * (1 - prog(a, tShot + 0.01, tShot + 0.09));
  if (kbow > 0) drawCrossbow(c, handx, handy, ATK_ANG, U * 0.8 * eout(prog(a, 0.005, 0.09)), kbow);
  const mg = a - tShot;
  if (mg >= 0 && mg < 0.12) {
    const f = 1 - mg / 0.12;
    crossFlare(c, handx, handy, U * 0.9, G, '#f4ffe0', 0.92 * f, ATK_ANG);
    addGlow(c, handx, handy, U * 1.3, G, 0.55 * f);
    FX.flashCol = '#eaffd6'; FX.flash = Math.max(FX.flash, 0.08 * f);
  }
  // 화살 비행 (발사 자리 손에서 출발)
  if (a >= tShot && a < tHit + 0.02) {
    const kk = Math.min(1, prog(a, tShot, tHit));
    const bx = lerp(handx, dx, kk), by = lerp(handy, dcy, kk);
    const BL = U * 0.60;
    snipeBolt(c, bx - Math.cos(ATK_ANG) * BL, by - Math.sin(ATK_ANG) * BL * 0.8, bx, by, U * 0.15, Math.min(1, kk * 5) * (1 - prog(a, tHit, tHit + 0.02)), PAL_SNIPE.bolt);
  }
  const age = a - tHit;
  if (age >= 0 && age < 0.26) {
    const p = age / 0.26;
    starBurst(c, dx, dcy, p, U * 0.25, PAL_SNIPE.star);
    addGlow(c, dx, dcy, U * (0.55 + 0.35 * eout(Math.min(1, p * 3))), G, 0.45 * (1 - prog(p, 0.2, 0.9)));
    sparks(c, dx, dcy, a, tHit, 0.26, 14, ['#f2ffe4', '#c8f79a', G], { speed: 3.0, arc: TAU, up: 0.3, size: 1.3, seed: 461 });
  }
}

/* ---------- 폭발하는 화살 ---------- */
function pokbalDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM.pokbal[0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const total = S.tier.total, tShot = 0.28;
  const hits = S.tier.hits; const t1 = hits[0].at, t2 = hits[1].at, t3 = hits[2].at;
  const G = '#7ee04a', FIRE = '#ff9a3a', GOLD = '#ffd76a';
  const handx = ox + Math.cos(ATK_ANG) * U * 0.58, handy = oy - U * 0.72 + Math.sin(ATK_ANG) * U * 0.28;
  drawDummyIdx(c, a, S, 0);
  let st = 'poised';
  if (a < tShot) st = a < 0.05 ? 'charge' : 'windup'; else if (a < tShot + 0.10) st = 'recoil'; else if (a < t1 + 0.1) st = 'windup'; else st = 'poised';
  drawHero(c, ox, oy, { stance: st, t: a * 4, glowCol: FIRE, glowK: 0.35 * (1 - prog(a, 0.5, total)), tint: '#e8c0a0', tintK: 0.22 * (1 - prog(a, tShot - 0.02, tShot + 0.06)) });
  const kbow = prog(a, 0.005, 0.08) * (1 - prog(a, tShot + 0.01, tShot + 0.12));
  if (kbow > 0) drawCrossbow(c, handx, handy, ATK_ANG, U * 0.8 * eout(prog(a, 0.005, 0.14)), kbow);
  // 불화살 장전 (0~0.28): 주황빛 화살 + 불티
  const ka = prog(a, 0, 0.07) * (1 - prog(a, tShot - 0.01, tShot + 0.04));
  if (ka > 0) {
    snipeGlowArrow(c, handx, handy, ATK_ANG, U * (0.58 + 0.15 * prog(a, 0.05, tShot)), ka, '#ffd9a0');
    for (let i = 0; i < 4; i++) {
      const ph = (a * 2.0 + i * 0.27) % 1;
      const px = handx + Math.cos(ATK_ANG) * U * 0.35 + (h1(i * 3.1 + 7) - 0.5) * U * 0.3;
      const py = handy - U * (0.15 + 0.55 * ph);
      c.save(); c.globalCompositeOperation = 'lighter';
      c.fillStyle = rgba(i % 2 ? '#ffb347' : '#ffd76a', 0.8 * ka * Math.sin(Math.PI * ph));
      c.beginPath(); c.arc(px, py, Math.max(1, U * 0.05), 0, TAU); c.fill(); c.restore();
    }
  }
  // 발사 섬광
  const mg = a - tShot;
  if (mg >= 0 && mg < 0.12) {
    const f = 1 - mg / 0.12;
    crossFlare(c, handx, handy, U * 0.85, '#ffb347', '#fff6dc', 0.9 * f, ATK_ANG);
    addGlow(c, handx, handy, U * 1.25, '#ff9a3a', 0.55 * f);
    FX.flashCol = '#fff0d0'; FX.flash = Math.max(FX.flash, 0.08 * f);
  }
  // 불화살 비행 (길이 ≈ 키 0.77배) + 불티 꼬리
  if (a >= tShot && a < t1 + 0.02) {
    const kk = Math.min(1, prog(a, tShot, t1));
    const hx = lerp(handx, dx, kk), hy = lerp(handy, dcy, kk);
    const BL = U * 0.92;
    snipeBolt(c, hx - Math.cos(ATK_ANG) * BL, hy - Math.sin(ATK_ANG) * BL * 0.8, hx, hy, U * 0.20, Math.min(1, kk * 5), PAL_SNIPE.fire);
    sparks(c, hx - Math.cos(ATK_ANG) * BL * 0.4, hy - Math.sin(ATK_ANG) * BL * 0.4, a, tShot, 0.26, 14, ['#fff0c8', '#ffb347', '#ff7a2a'], { speed: 2.2, arc: 1.4, dir: ATK_ANG + Math.PI, up: 0.2, size: 1.4, seed: 471 });
  }
  // 1타 — 황금 폭발 (키 1.7배)
  {
    const age = a - t1;
    if (age >= 0 && age < 0.34) {
      const p = age / 0.34;
      starBurst(c, dx, dcy, p, U * 1.0, PAL_SNIPE.goldStar);
      addGlow(c, dx, dcy, U * 1.85 * (0.5 + 0.6 * eout(Math.min(1, p * 4))), GOLD, 0.6 * (1 - prog(p, 0.1, 0.7)));
      FX.flashCol = '#fff6dc'; FX.flash = Math.max(FX.flash, 0.16 * (1 - prog(age, 0, 0.16)));
      sparks(c, dx, dcy, a, t1, 0.45, 30, ['#fffbe6', '#ffe08a', '#ffb347', '#ff7a2a'], { speed: 5.0, arc: TAU, up: 1.0, size: 1.8, seed: 481 });
    }
  }
  // 2·3타 — 붉은 주황 불꽃 (키 0.9~1.2배)
  for (const [ti, ss, sp0] of [[t2, 0.52, 3.8], [t3, 0.62, 4.4]]) {
    const age = a - ti;
    if (age >= 0 && age < 0.42) {
      const p = age / 0.42;
      const grow = eout(Math.min(1, p * 3));
      // 불덩이
      c.save(); c.globalCompositeOperation = 'lighter';
      const Rd = U * ss * (0.5 + 0.7 * grow) * (1 - prog(p, 0.55, 1) * 0.5);
      const dg = c.createRadialGradient(dx, dcy, 0, dx, dcy, Rd);
      dg.addColorStop(0, rgba('#fffae1', 0.95 * (1 - prog(p, 0.4, 1)))); dg.addColorStop(0.4, rgba('#ffb347', 0.85 * (1 - prog(p, 0.5, 1))));
      dg.addColorStop(0.78, rgba('#e0531f', 0.6 * (1 - prog(p, 0.5, 1)))); dg.addColorStop(1, rgba('#7a1b0e', 0));
      c.fillStyle = dg; c.beginPath(); c.arc(dx, dcy, Rd, 0, TAU); c.fill(); c.restore();
      starBurst(c, dx, dcy, Math.min(1, p * 1.6), U * ss * 0.78, PAL_SNIPE.fireStar);
      addGlow(c, dx, dcy, U * ss * 1.8, '#ff8a2a', 0.45 * (1 - prog(p, 0.2, 0.8)));
      sparks(c, dx, dcy, a, ti, 0.4, 18, ['#fffae1', '#ffb347', '#ff5a2a'], { speed: sp0, arc: TAU, up: 0.8, size: 1.6, seed: 485 + Math.round(ss * 100) });
      FX.flashCol = '#ffe6c0'; FX.flash = Math.max(FX.flash, 0.1 * (1 - prog(age, 0, 0.12)));
    }
  }
  // 불길·연기 잔향
  const ks = prog(a, t1 + 0.10, t1 + 0.24) * (1 - prog(a, total - 0.5, total - 0.05));
  if (ks > 0) {
    smoke(c, dx, dcy, a, t1 + 0.18, 0.62, 10, '#7a2a18', 0.5, 1.1, 0.4, 67, 0.55);
    smoke(c, dx, dcy, a, t1 + 0.22, 0.5, 8, '#ff7a2a', 0.32, 0.9, 0.75, 71, 0.35);
    for (let i = 0; i < 6; i++) {
      const ph = (a * 0.8 + i * 0.17) % 1;
      const px = dx + (h1(i * 2.7 + 3) - 0.5) * U * 1.5, py = dcy - U * 0.2 - U * 1.5 * ph;
      c.save(); c.globalCompositeOperation = 'lighter';
      c.fillStyle = rgba(i % 2 ? '#ffb347' : '#ffd76a', 0.7 * ks * Math.sin(Math.PI * ph));
      c.beginPath(); c.arc(px, py, Math.max(1, U * 0.045), 0, TAU); c.fill(); c.restore();
    }
  }
}

/* ======================= 7회차 · 강인 (방패) 헬퍼 ======================= */
const GNG = { blue: '#4d9be0', cyan: '#bfe6ff', white: '#f4fcff', deep: '#156da0', gold: '#ffd76a', goldHi: '#fffbe6' };

function gngShieldPath(c, rx, ry) {
  c.beginPath();
  c.moveTo(0, -ry);
  c.bezierCurveTo(rx * 0.86, -ry * 0.94, rx, -ry * 0.62, rx, -ry * 0.12);
  c.bezierCurveTo(rx, ry * 0.46, rx * 0.48, ry * 0.84, 0, ry);
  c.bezierCurveTo(-rx * 0.48, ry * 0.84, -rx, ry * 0.46, -rx, -ry * 0.12);
  c.bezierCurveTo(-rx, -ry * 0.62, -rx * 0.86, -ry * 0.94, 0, -ry);
  c.closePath();
}

/* 앞을 향한 빛나는 방패 (방패 치기 · 방패 내려찍기 · 방패 낙하) */
function gngShieldFront(c, x, y, rx, ry, alpha, hot) {
  if (alpha <= 0.01 || rx <= 0.5) return;
  addGlow(c, x, y, ry * 2.1, GNG.blue, 0.40 * alpha);
  addGlow(c, x, y, ry * 1.2, GNG.cyan, (0.42 + 0.42 * hot) * alpha);
  c.save(); c.translate(x, y);
  gngShieldPath(c, rx, ry);
  const g = c.createLinearGradient(0, -ry, 0, ry);
  g.addColorStop(0, rgba('#f2fcff', 0.96 * alpha));
  g.addColorStop(0.45, rgba('#8fd0f4', 0.95 * alpha));
  g.addColorStop(1, rgba('#3f86d4', 0.95 * alpha));
  c.fillStyle = g; c.fill();
  c.lineWidth = Math.max(1, rx * 0.16); c.strokeStyle = rgba('#f4fcff', 0.95 * alpha); c.stroke();
  // 가운데 문양
  c.beginPath(); c.ellipse(0, -ry * 0.04, rx * 0.40, ry * 0.28, 0, 0, TAU);
  c.fillStyle = rgba('#1d5fa8', 0.85 * alpha); c.fill();
  c.lineWidth = Math.max(1, rx * 0.10); c.strokeStyle = rgba('#dff4ff', 0.85 * alpha); c.stroke();
  if (hot > 0) {
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = rgba('#ffffff', Math.min(1, hot * 0.85 * alpha));
    c.beginPath(); c.ellipse(0, 0, rx * 0.86, ry * 0.92, 0, 0, TAU); c.fill();
  }
  c.restore();
}

/* 옆으로 내미는 긴 방패 (방패 밀기) */
function gngShieldSide(c, x, y, w, h, alpha, t) {
  if (alpha <= 0.01) return;
  addGlow(c, x, y, h * 0.95, GNG.blue, 0.38 * alpha);
  c.save(); c.translate(x, y);
  c.beginPath();
  c.moveTo(0, -h * 0.56);
  c.quadraticCurveTo(w * 0.62, -h * 0.40, w * 0.50, 0);
  c.quadraticCurveTo(w * 0.56, h * 0.36, 0, h * 0.56);
  c.quadraticCurveTo(-w * 0.56, h * 0.36, -w * 0.50, 0);
  c.quadraticCurveTo(-w * 0.62, -h * 0.40, 0, -h * 0.56);
  c.closePath();
  const g = c.createLinearGradient(0, -h * 0.56, 0, h * 0.56);
  g.addColorStop(0, rgba('#f2fcff', 0.95 * alpha));
  g.addColorStop(0.4, rgba('#7cc4ee', 0.92 * alpha));
  g.addColorStop(1, rgba('#2f7ac8', 0.92 * alpha));
  c.fillStyle = g; c.fill();
  c.lineWidth = Math.max(1.2, w * 0.10); c.strokeStyle = rgba('#f4fcff', 0.95 * alpha); c.stroke();
  c.beginPath(); c.ellipse(0, -h * 0.02, w * 0.25, h * 0.21, 0, 0, TAU);
  c.fillStyle = rgba('#144a78', 0.72 * alpha); c.fill();
  c.lineWidth = Math.max(1, w * 0.06); c.strokeStyle = rgba('#bfe6ff', 0.80 * alpha); c.stroke();
  c.globalCompositeOperation = 'lighter';
  const kp = 0.5 + 0.5 * Math.sin(t * 22);
  c.lineWidth = Math.max(1, w * 0.05); c.strokeStyle = rgba('#bfe6ff', 0.30 * alpha * (0.6 + 0.4 * kp));
  c.beginPath(); c.ellipse(0, -h * 0.02, w * 0.40, h * 0.30, 0, 0, TAU); c.stroke();
  c.restore();
}

/* 보호막 구체 (방패 밀기 · 방패 충격파) */
function gngBubble(c, x, y, r, alpha, t) {
  if (alpha <= 0.01 || r <= 1) return;
  c.save();
  const g = c.createRadialGradient(x - r * 0.25, y - r * 0.30, r * 0.1, x, y, r);
  g.addColorStop(0, rgba('#bfe6ff', 0.06 * alpha));
  g.addColorStop(0.72, rgba('#8fd0f4', 0.10 * alpha));
  g.addColorStop(0.92, rgba('#bfe6ff', 0.26 * alpha));
  g.addColorStop(1, rgba('#f4fcff', 0.55 * alpha));
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  c.lineWidth = Math.max(1.2, r * 0.045); c.strokeStyle = rgba('#cfeeff', 0.70 * alpha);
  c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
  c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  c.lineWidth = Math.max(1.4, r * 0.06); c.strokeStyle = rgba('#ffffff', 0.55 * alpha);
  c.beginPath(); c.arc(x, y, r * 0.86, Math.PI * 1.05, Math.PI * 1.38); c.stroke();
  c.strokeStyle = rgba('#bfe6ff', 0.35 * alpha);
  c.beginPath(); c.arc(x, y, r * 0.88, Math.PI * 0.80, Math.PI * 0.95); c.stroke();
  c.setLineDash([Math.max(2, r * 0.08), Math.max(1.5, r * 0.07)]);
  c.strokeStyle = rgba('#e8f8ff', 0.42 * alpha); c.lineWidth = Math.max(1, r * 0.035);
  c.beginPath(); c.arc(x, y, r * 0.97, Math.PI * 0.15, Math.PI * 0.85); c.stroke();
  c.setLineDash([]);
  c.restore();
}

/* 발밑 오른쪽에 떠 있는 물결 모양 '수호' 표식 */
function gngWaveMark(c, x, y, s, alpha, t) {
  if (alpha <= 0.01 || s <= 1) return;
  const w = s, h = s * 0.62;
  const bob = Math.sin(t * 2.4) * h * 0.05;
  c.save(); c.translate(x, y + bob);
  c.beginPath();
  c.moveTo(-w * 0.50, h * 0.12);
  c.quadraticCurveTo(-w * 0.42, -h * 0.30, -w * 0.22, -h * 0.24);
  c.quadraticCurveTo(-w * 0.10, -h * 0.62, w * 0.06, -h * 0.34);
  c.quadraticCurveTo(w * 0.22, -h * 0.46, w * 0.30, -h * 0.16);
  c.quadraticCurveTo(w * 0.48, -h * 0.24, w * 0.52, h * 0.02);
  c.quadraticCurveTo(w * 0.50, h * 0.42, w * 0.10, h * 0.44);
  c.quadraticCurveTo(-w * 0.34, h * 0.42, -w * 0.50, h * 0.12);
  c.closePath();
  c.fillStyle = rgba('#e8dfb4', 0.70 * alpha); c.fill();
  c.lineJoin = 'round';
  c.lineWidth = Math.max(1.4, s * 0.075); c.strokeStyle = rgba('#62ccff', 0.95 * alpha); c.stroke();
  c.lineWidth = Math.max(1, s * 0.028); c.strokeStyle = rgba('#eaf9ff', 0.45 * alpha); c.stroke();
  c.restore();
}

/* 강인한 의지 — 바닥에 번지는 깊은 물빛 기운의 장 */
function gngField(c, cx, cy, R, alpha, t) {
  if (alpha <= 0.01 || R <= 1) return;
  c.save();
  const g = c.createRadialGradient(cx, cy, R * 0.05, cx, cy, R);
  g.addColorStop(0, rgba('#dff4ff', 0.50 * alpha));
  g.addColorStop(0.22, rgba('#5fb0e8', 0.48 * alpha));
  g.addColorStop(0.62, rgba('#1d74b4', 0.50 * alpha));
  g.addColorStop(0.95, rgba('#156da0', 0.56 * alpha));
  g.addColorStop(1, rgba('#9fdcff', 0.68 * alpha));
  c.fillStyle = g;
  c.beginPath(); c.ellipse(cx, cy, R, R * W.PY, 0, 0, TAU); c.fill();
  c.globalCompositeOperation = 'lighter';
  c.lineWidth = Math.max(1.5, R * 0.022); c.strokeStyle = rgba('#dff4ff', 0.80 * alpha);
  c.beginPath(); c.ellipse(cx, cy, R, R * W.PY, 0, 0, TAU); c.stroke();
  c.lineWidth = Math.max(1, R * 0.012); c.strokeStyle = rgba('#8fd0f4', 0.42 * alpha);
  c.beginPath(); c.ellipse(cx, cy, R * 0.88, R * 0.88 * W.PY, 0, 0, TAU); c.stroke();
  c.beginPath(); c.ellipse(cx, cy, R * 0.68, R * 0.68 * W.PY, 0, 0, TAU); c.stroke();
  c.restore();
}

/* 전투의 함성 — 청백(6돌은 금빛) 반구 돔 */
function gngDome(c, cx, cy, R, p, t, six) {
  if (p < 0 || p > 1) return;
  const grow = eout(clamp(p / 0.09, 0, 1));
  const rr = R * (0.45 + 0.55 * grow), ry = rr * 0.58;
  const fadeIn = clamp(p / 0.04, 0, 1);
  const fillK = fadeIn * (1 - prog(p, 0.30, 0.72));
  const rimK = fadeIn * (1 - prog(p, 0.76, 1));
  addGlow(c, cx, cy, rr * 1.25, six ? '#e0a020' : '#4d9be0', 0.32 * rimK);
  c.save();
  if (fillK > 0.01) {
    const g = c.createRadialGradient(cx, cy - ry * 0.15, 0, cx, cy, rr);
    if (six) {
      g.addColorStop(0, rgba('#ffffff', 0.96 * fillK));
      g.addColorStop(0.25, rgba('#fff9e7', 0.95 * fillK));
      g.addColorStop(0.62, rgba('#ffe08a', 0.78 * fillK));
      g.addColorStop(0.92, rgba('#f0a83a', 0.42 * fillK));
      g.addColorStop(1, rgba('#e0a020', 0));
    } else {
      g.addColorStop(0, rgba('#ffffff', 0.96 * fillK));
      g.addColorStop(0.25, rgba('#eaf8ff', 0.94 * fillK));
      g.addColorStop(0.62, rgba('#a8dcff', 0.75 * fillK));
      g.addColorStop(0.92, rgba('#5fa8e8', 0.42 * fillK));
      g.addColorStop(1, rgba('#4d9be0', 0));
    }
    c.fillStyle = g; c.beginPath(); c.ellipse(cx, cy, rr, ry, 0, 0, TAU); c.fill();
    const streakK = fillK * (1 - prog(p, 0.16, 0.42));
    if (streakK > 0.01) {
      c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * TAU + (h1(i * 2.3 + 71) - 0.5) * 0.22;
        const r0 = rr * (0.16 + 0.12 * h1(i * 3.1 + 73)), r1 = rr * (0.56 + 0.38 * h1(i * 5.7 + 77));
        c.strokeStyle = rgba(six ? '#fffbe6' : '#ffffff', 0.75 * streakK);
        c.lineWidth = Math.max(1.4, rr * 0.026);
        c.beginPath(); c.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0 * 0.58);
        c.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 0.58); c.stroke();
      }
      c.globalCompositeOperation = 'source-over';
    }
  }
  if (rimK > 0.01) {
    c.globalCompositeOperation = 'lighter';
    c.lineWidth = Math.max(1.6, rr * 0.035); c.strokeStyle = rgba(six ? '#fff3c4' : '#eaf8ff', 0.85 * rimK);
    c.beginPath(); c.ellipse(cx, cy, rr, ry, 0, 0, TAU); c.stroke();
    c.lineWidth = Math.max(1, rr * 0.016); c.strokeStyle = rgba(six ? '#ffd76a' : '#8fd0f4', 0.55 * rimK);
    c.beginPath(); c.ellipse(cx, cy, rr * 0.92, ry * 0.92, 0, 0, TAU); c.stroke();
    c.globalCompositeOperation = 'source-over';
  }
  c.restore();
}

/* 방패 내려찍기 — 얼음·유리 깨진 듯한 지면 균열 그물 */
function gngCrackWeb(c, cx, cy, R, k, alpha, seed) {
  if (k <= 0 || alpha <= 0.01) return;
  const grow = eout(Math.min(1, k * 1.6));
  c.save(); c.translate(cx, cy); c.scale(1, W.PY); c.lineJoin = 'round'; c.lineCap = 'round';
  const NS = 9;
  const ring = (rr, lw, col, a) => {
    c.strokeStyle = rgba(col, Math.min(1, a)); c.lineWidth = lw;
    c.beginPath();
    for (let i = 0; i <= 64; i++) {
      const ang = i / 64 * TAU;
      const wob = 1 + 0.045 * Math.sin(ang * NS + seed) + 0.03 * Math.sin(ang * 3 + seed * 2);
      const x = Math.cos(ang) * rr * wob * grow, y = Math.sin(ang) * rr * wob * grow;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.stroke();
  };
  c.globalCompositeOperation = 'lighter';
  ring(R * 0.99, Math.max(2.4, R * 0.05), '#5fb0e8', 0.28 * alpha);
  ring(R * 0.62, Math.max(1.8, R * 0.034), '#5fb0e8', 0.26 * alpha);
  ring(R * 0.30, Math.max(1.4, R * 0.026), '#5fb0e8', 0.28 * alpha);
  c.globalCompositeOperation = 'source-over';
  ring(R * 0.99, Math.max(1.2, R * 0.020), '#f2fbff', 0.85 * alpha);
  ring(R * 0.62, Math.max(1, R * 0.014), '#e9f8ff', 0.68 * alpha);
  ring(R * 0.30, Math.max(1, R * 0.012), '#e9f8ff', 0.62 * alpha);
  for (let i = 0; i < NS; i++) {
    const base = i / NS * TAU + (h1(i * 3.1 + seed) - 0.5) * 0.28;
    const pts = []; const steps = 6;
    for (let s = 0; s <= steps; s++) {
      const kk = s / steps;
      const rr = R * kk * (0.95 + 0.05 * h1(i * 5.1 + s));
      const ang = base + (s > 0 ? (h1(i * 7.3 + s * 2.1 + seed) - 0.5) * 0.22 : 0);
      pts.push([Math.cos(ang) * rr * grow, Math.sin(ang) * rr * grow]);
    }
    for (const L of [[Math.max(2.4, R * 0.05), '#5fb0e8', 0.30 * alpha], [Math.max(1.2, R * 0.022), '#f2fbff', 0.92 * alpha]]) {
      c.strokeStyle = rgba(L[1], Math.min(1, L[2])); c.lineWidth = L[0];
      c.beginPath(); pts.forEach((q, j) => j ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.stroke();
    }
    for (let b = 0; b < 2; b++) {
      const j0 = 2 + Math.floor(h1(i * 4.7 + b * 2.9 + seed) * (steps - 2));
      const p0 = pts[j0];
      const ba = base * 1 + (b ? 0.42 : -0.42) * (0.7 + 0.5 * h1(i + b * 3 + seed));
      const bl = R * (0.16 + 0.16 * h1(i * 2.3 + b + seed)) * grow;
      c.strokeStyle = rgba('#e9f8ff', 0.80 * alpha); c.lineWidth = Math.max(1, R * 0.014);
      c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p0[0] + Math.cos(ba) * bl, p0[1] + Math.sin(ba) * bl); c.stroke();
    }
  }
  c.restore();
}

/* 방패 내려찍기 — 테두리에 솟은 빙결 파편 */
function gngShards(c, cx, cy, R, k, alpha, seed, hK) {
  if (alpha <= 0.01) return;
  c.save();
  for (let i = 0; i < 22; i++) {
    const ang = (i / 22) * TAU + (h1(i * 2.9 + seed) - 0.5) * 0.20;
    const rr = R * (0.90 + 0.14 * h1(i * 3.7 + seed));
    const bx = cx + Math.cos(ang) * rr, by = cy + Math.sin(ang) * rr * W.PY;
    const hh = R * (0.14 + 0.20 * h1(i * 5.1 + seed)) * hK;
    const ww = hh * (0.26 + 0.16 * h1(i * 1.7 + seed));
    if (hh < 1.5) continue;
    c.fillStyle = rgba('#cfeeff', 0.80 * alpha);
    c.beginPath(); c.moveTo(bx - ww, by); c.lineTo(bx - ww * 0.15, by - hh); c.lineTo(bx + ww, by); c.closePath(); c.fill();
    c.strokeStyle = rgba('#ffffff', 0.70 * alpha); c.lineWidth = Math.max(1, R * 0.010); c.stroke();
    addGlow(c, bx, by - hh * 0.5, hh * 0.9, '#8fd0f4', 0.22 * alpha);
  }
  c.restore();
}

/* 중심에서 흩어지는 짧은 흰 대시 파편 */
function gngDashes(c, cx, cy, R, k, alpha, t, seed, n) {
  if (alpha <= 0.01 || R <= 1) return;
  c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  const N = n || 16;
  for (let i = 0; i < N; i++) {
    const ang = h1(i * 2.7 + seed) * TAU;
    const rr = R * (0.30 + 0.64 * h1(i * 3.9 + seed));
    const len = R * (0.055 + 0.065 * h1(i * 5.3 + seed));
    const px = cx + Math.cos(ang) * rr, py = cy + Math.sin(ang) * rr * W.PY;
    const da = ang + 0.25 * (h1(i + seed * 3) - 0.5);
    const dx = Math.cos(da) * len, dy = Math.sin(da) * len * W.PY;
    const tw = 0.55 + 0.45 * Math.sin(t * 14 + i * 1.7);
    const al = alpha * (0.45 + 0.55 * h1(i * 1.3 + seed)) * (0.65 + 0.35 * tw);
    c.strokeStyle = rgba('#f4fcff', Math.min(1, al));
    c.lineWidth = Math.max(1.4, R * 0.022);
    c.beginPath(); c.moveTo(px, py); c.lineTo(px + dx, py + dy); c.stroke();
  }
  c.restore();
}

/* 금빛(또는 청백) 별빛 응축 — 전투의 함성 6돌 선딜 */
function gngSparkStar(c, x, y, R, k, t, gold) {
  if (R <= 0.3) return;
  c.save(); c.globalCompositeOperation = 'lighter'; c.translate(x, y);
  c.fillStyle = rgba(gold ? '#ffd76a' : '#bfe6ff', 0.85);
  const tw = 0.85 + 0.15 * Math.sin(t * 26);
  for (let i = 0; i < 10; i++) {
    const ang = i / 10 * TAU + 0.2 + t * 0.6;
    const len = R * (i % 2 === 0 ? 1.55 : 0.75) * tw;
    const wid = R * 0.22;
    c.beginPath();
    c.moveTo(Math.cos(ang) * len, Math.sin(ang) * len);
    c.lineTo(Math.cos(ang + Math.PI / 2) * wid, Math.sin(ang + Math.PI / 2) * wid);
    c.lineTo(Math.cos(ang - Math.PI / 2) * wid, Math.sin(ang - Math.PI / 2) * wid);
    c.closePath(); c.fill();
  }
  c.fillStyle = rgba('#ffffff', 0.95);
  c.beginPath(); c.arc(0, 0, R * 0.46, 0, TAU); c.fill();
  c.restore();
}

/* 넉백 (허수아비가 시전자 반대 방향으로 밀려남 · back 없으면 끝까지 유지) */
function gngKnockK(a, cfg) {
  const age = a - cfg.at;
  if (age < 0) return null;
  const pOut = clamp(age / cfg.out, 0, 1);
  const kOut = 1 - Math.pow(1 - pOut, 2.2);
  const kRet = cfg.back ? eout(prog(a, cfg.holdEnd, cfg.holdEnd + cfg.back)) : 0;
  const k = kOut * (1 - kRet);
  const vel = Math.pow(1 - pOut, 1.2) * (1 - kRet);
  return { k: k, vel: vel, lean: (0.24 * vel + 0.08 * kOut * (1 - kRet)) * clamp(age / 0.03, 0, 1) };
}
function gngDummies(c, a, S, cfg) {
  const list = DUM[S.skill.id]; const n = list.length;
  const order = []; for (let i = 0; i < n; i++) order.push(i);
  order.sort((p, q) => sp(list[p])[1] - sp(list[q])[1]);
  const kk = cfg ? gngKnockK(a, cfg) : null;
  for (const i of order) {
    let kb = null;
    if (kk) {
      const d = list[i];
      const ux = d[0] - P[0], uy = d[1] - P[1], L = Math.hypot(ux, uy) || 1;
      const m = cfg.dist * kk.k;
      kb = { dx: ux / L * m * W.ppm, dy: uy / L * m * W.ppm * W.PY, lean: kk.lean, squash: 1 - 0.06 * kk.k, flail: a * 14 };
    }
    drawDummyIdx(c, a, S, i, kb);
  }
}

/* ---------- 강인 1 · 방패 치기 ---------- */
function ganginChigiDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM.chigi[0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const hits = S.tier.hits; const tHit = hits[0].at;
  drawAllDummies(c, a, S);
  // 주인공: 방패를 앞세워 치고 들어갔다가 돌아온다
  const kAdv = prog(a, 0.0, 0.06) * (1 - prog(a, 0.16, 0.34));
  const hx = ox + (dx - ox) * 0.16 * kAdv, hy = oy + (dy - oy) * 0.16 * kAdv;
  let st = 'poised';
  if (a < 0.05) st = 'windup'; else if (a < 0.14) st = 'lunge'; else if (a < 0.26) st = 'slash';
  drawHero(c, hx, hy, { stance: st, t: a * 4.5, glowCol: '#7fc4f0', glowK: 0.35 * (1 - prog(a, 0.2, 0.4)) });
  // 방패 소환 → 치기
  const kSh = eout(prog(a, 0, 0.045));
  const shA = (0.25 + 0.75 * kSh) * (1 - prog(a, 0.16, 0.30));
  if (shA > 0.01) {
    const sx = hx + U * 0.34 + U * 0.26 * prog(a, 0.02, 0.07);
    const sy = hy - U * 0.47;
    const hot = prog(a, 0.03, tHit) * (1 - prog(a, 0.12, 0.26));
    gngShieldFront(c, sx, sy, U * 0.30 * (0.7 + 0.3 * kSh), U * 0.47 * (0.7 + 0.3 * kSh), shA, hot);
  }
  if (a < 0.09) addGlow(c, hx + U * 0.40, hy - U * 0.55, U * 0.85, '#bfe6ff', 0.55 * Math.sin(Math.PI * prog(a, 0, 0.09)));
  // 타격
  const age = a - tHit;
  if (age >= 0) {
    const p = clamp(age / 0.22, 0, 1);
    if (p < 1) {
      starBurst(c, dx, dcy, p, U * 0.27, PAL_GNG.star);
      addGlow(c, dx, dcy, U * (0.55 + 0.5 * eout(Math.min(1, p * 3))), '#8fd0f4', 0.5 * (1 - prog(p, 0.2, 0.85)));
      FX.flashCol = '#eaf8ff'; FX.flash = Math.max(FX.flash, 0.10 * (1 - prog(age, 0, 0.10)));
    }
    const pb = clamp(age / 0.26, 0, 1);
    if (pb > 0 && pb < 1) {
      c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const ang = ATK_ANG + (h1(i * 2.3 + 19) - 0.5) * 2.6;
        const r0 = U * (0.26 + 0.5 * eout(pb) * (0.5 + 0.5 * h1(i * 3.1 + 7)));
        const len = U * 0.18 * (1 - pb);
        c.strokeStyle = rgba('#eaf8ff', 0.85 * (1 - pb));
        c.lineWidth = Math.max(1.2, U * 0.05);
        c.beginPath(); c.moveTo(dx + Math.cos(ang) * r0, dcy + Math.sin(ang) * r0 * 0.9);
        c.lineTo(dx + Math.cos(ang) * (r0 + len), dcy + Math.sin(ang) * (r0 + len) * 0.9); c.stroke();
      }
      c.restore();
    }
    sparks(c, dx, dcy, a, tHit, 0.24, 12, ['#ffffff', '#d8f4ff', '#8fd0f4'], { speed: 3.4, arc: TAU, up: 0.35, size: 1.5, seed: 511 });
  }
  // 수호 표식
  const kw = prog(a, 0.14, 0.24);
  if (kw > 0) gngWaveMark(c, hx + U * 0.42, hy - U * 0.20, U * 0.82 * (0.5 + 0.5 * eout(kw)), kw, a);
}

/* ---------- 강인 2 · 방패 밀기 ---------- */
function ganginMilgiDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM.milgi[0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.85;
  const hits = S.tier.hits; const tHit = hits[0].at;
  // 허수아비 넉백 (0.7m · 공격 방향, 끝까지 유지 — 반복 재생 때 제자리로)
  gngDummies(c, a, S, { at: tHit, out: 0.20, dist: 0.7 });
  const kAdv = eout(prog(a, 0, 0.06)) * (1 - prog(a, 0.22, 0.42));
  const hx = ox + (dx - ox) * 0.15 * kAdv, hy = oy + (dy - oy) * 0.15 * kAdv;
  let st = 'poised';
  if (a < 0.05) st = 'windup'; else if (a < 0.22) st = 'lunge'; else if (a < 0.34) st = 'slash';
  drawHero(c, hx, hy, { stance: st, t: a * 4.5, glowCol: '#7fc4f0', glowK: 0.35 * (1 - prog(a, 0.25, 0.5)) });
  // 방패 — 0.00 소환, 0.01~0.16 밀고 나감, 0.32 소멸
  const kIn = eout(prog(a, 0, 0.03));
  const kPush = eout(prog(a, 0.01, 0.16));
  const shA = (0.30 + 0.70 * kIn) * (1 - prog(a, 0.20, 0.32));
  if (shA > 0.01) {
    const sx = hx + U * (0.52 + 0.42 * kPush);
    const sy = hy - U * 0.86;
    c.save(); c.globalCompositeOperation = 'lighter';
    const tg = c.createLinearGradient(hx + U * 0.2, 0, sx, 0);
    tg.addColorStop(0, rgba('#8fd0f4', 0)); tg.addColorStop(1, rgba('#bfe6ff', 0.42 * shA));
    c.fillStyle = tg;
    c.beginPath(); c.moveTo(hx + U * 0.25, sy - U * 0.34); c.lineTo(sx - U * 0.1, sy - U * 0.44);
    c.lineTo(sx - U * 0.1, sy + U * 0.44); c.lineTo(hx + U * 0.25, sy + U * 0.24); c.closePath(); c.fill();
    c.restore();
    gngShieldSide(c, sx, sy, U * 0.45, U * 1.06, shA, a);
  }
  const age = a - tHit;
  if (age >= 0) {
    const p = clamp(age / 0.20, 0, 1);
    if (p < 1) {
      starBurst(c, dx, dcy, p, U * 0.28, PAL_GNG.star);
      addGlow(c, dx, dcy, U * (0.55 + 0.5 * eout(Math.min(1, p * 3))), '#8fd0f4', 0.5 * (1 - prog(p, 0.2, 0.85)));
      FX.flashCol = '#eaf8ff'; FX.flash = Math.max(FX.flash, 0.10 * (1 - prog(age, 0, 0.10)));
    }
    const kr = clamp(age / 0.26, 0, 1);
    if (kr > 0 && kr < 1) {
      const rx = U * (0.5 + 0.95 * eout(kr));
      const rcx = hx + U * 0.86 + U * 0.4 * eout(kr);
      ellipseRing(c, rcx, hy, rx, '#bfe6ff', 0.7 * (1 - kr), Math.max(1.4, U * 0.07 * (1 - kr) + 0.6));
      ellipseRing(c, rcx, hy, rx * 0.72, '#8fd0f4', 0.45 * (1 - kr), Math.max(1.2, U * 0.05 * (1 - kr) + 0.6));
    }
    sparks(c, dx, dcy, a, tHit, 0.24, 12, ['#ffffff', '#d8f4ff', '#8fd0f4'], { speed: 3.4, arc: 2.6, dir: ATK_ANG, up: 0.35, size: 1.5, seed: 521 });
    dustPuff(c, dx + DIR[0] * 12, dy, a, tHit, 5, 31, 0.5, 0.45);
  }
  // 보호막 (0.06부터 끝까지)
  const kb2 = prog(a, 0.06, 0.18);
  if (kb2 > 0) gngBubble(c, hx, hy - U * 0.70, U * 0.84 * (0.72 + 0.28 * eout(kb2)), kb2, a);
  // 수호 표식
  const kw = prog(a, 0.10, 0.22);
  if (kw > 0) gngWaveMark(c, hx + U * 0.42, hy - U * 0.20, U * 0.82 * (0.5 + 0.5 * eout(kw)), kw, a);
}

/* ---------- 강인 3 · 방패 충격파 ---------- */
function ganginChongpaDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const hits = S.tier.hits; const tHit = hits[0].at;
  drawAllDummies(c, a, S);
  let st = 'poised';
  if (a < 0.05) st = 'windup'; else if (a < 0.16) st = 'spin';
  drawHero(c, ox, oy, { stance: st, t: a * 5, glowCol: '#7fc4f0', glowK: 0.5 * (1 - prog(a, 0.15, 0.45)) });
  // 방패 휘두르는 호 (0~0.08)
  const kArc = prog(a, 0, 0.08);
  if (kArc > 0 && kArc < 1) {
    slashArc(c, ox, oy - U * 0.15, U * 1.05, ATK_ANG, 1.1, U * 0.16, kArc, { glow: '#1d5fa8', mid: '#7fc4f0', core: '#f4fcff' }, 0.58);
  }
  const age = a - tHit;
  if (age >= 0) {
    // 중심 별 폭발 (키 1.6배 → 반지름 ≈ 1.1H ≈ 1.5U)
    const p0 = clamp(age / 0.16, 0, 1);
    if (p0 < 1) {
      starBurst(c, ox, oy - U * 0.55, p0, U * 1.15, PAL_GNG.starBig);
      addGlow(c, ox, oy - U * 0.45, U * 1.9 * (0.5 + 0.6 * eout(Math.min(1, p0 * 3))), '#bfe6ff', 0.55 * (1 - prog(p0, 0.2, 0.9)));
      FX.flashCol = '#f4fcff'; FX.flash = Math.max(FX.flash, 0.22 * (1 - prog(age, 0, 0.14)));
    }
    // 가운데 폭발 원판 (바닥 타원) — 반지름 0 → 1.67H(2.34U)
    const kw = clamp(age / 0.13, 0, 1);
    if (kw > 0 && kw < 1) {
      const R = U * 2.34 * eout(kw);
      c.save();
      const g = c.createRadialGradient(ox, oy, 0, ox, oy, R);
      g.addColorStop(0, rgba('#ffffff', 0.92 * (1 - kw)));
      g.addColorStop(0.45, rgba('#d8f4ff', 0.78 * (1 - kw)));
      g.addColorStop(0.85, rgba('#8fd0f4', 0.55 * (1 - kw)));
      g.addColorStop(1, rgba('#4d9be0', 0));
      c.fillStyle = g;
      c.beginPath(); c.ellipse(ox, oy, R, R * W.PY, 0, 0, TAU); c.fill();
      c.restore();
    }
    // 확산하는 충격파 고리들 (최대 2.3H = 3.2U)
    for (const q of [[0.0, 0.34, 2.32, 0.85], [0.06, 0.34, 3.2, 0.5]]) {
      const kq = (age - q[0]) / q[1];
      if (kq > 0 && kq < 1) {
        const R = U * q[2] * eout(kq);
        ellipseRing(c, ox, oy, R, '#eaf8ff', q[3] * (1 - kq), Math.max(1.6, U * 0.14 * (1 - kq) + 0.8));
        ellipseRing(c, ox, oy, R * 0.94, '#8fd0f4', q[3] * 0.55 * (1 - kq), Math.max(1.2, U * 0.08 * (1 - kq) + 0.6));
      }
    }
    const kd = clamp(age / 0.36, 0, 1);
    if (kd > 0 && kd < 1) gngDashes(c, ox, oy, U * 2.32 * eout(Math.min(1, kd * 1.6)), kd, 0.9 * (1 - kd), a, 541, 20);
    for (let i = 0; i < 3; i++) {
      const ds = sp(DUM[S.skill.id][i]);
      const ps = clamp(age / 0.2, 0, 1);
      if (ps < 1) starBurst(c, ds[0], ds[1] - U * 0.85, ps, U * 0.22, PAL_GNG.star);
    }
    sparks(c, ox, oy - U * 0.5, a, tHit, 0.3, 18, ['#ffffff', '#d8f4ff', '#8fd0f4'], { speed: 5.0, arc: TAU, up: 0.4, size: 1.6, seed: 531 });
  }
  // 보호막 (0.08부터 끝까지)
  const kb2 = prog(a, 0.08, 0.20);
  if (kb2 > 0) gngBubble(c, ox, oy - U * 0.70, U * 0.84 * (0.72 + 0.28 * eout(kb2)), kb2, a);
  // 수호 표식
  const kwm = prog(a, 0.14, 0.26);
  if (kwm > 0) gngWaveMark(c, ox + U * 0.42, oy - U * 0.20, U * 0.82 * (0.5 + 0.5 * eout(kwm)), kwm, a);
}

/* ---------- 강인 4 · 강인한 의지 ---------- */
function ganginUijiDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const hits = S.tier.hits; const tHit = hits[0].at;
  drawAllDummies(c, a, S);
  let st = 'poised';
  if (a < tHit) st = 'windup'; else if (a < 0.30) st = 'charge';
  drawHero(c, ox, oy, { stance: st, t: a * 4.5, glowCol: '#7fc4f0', glowK: 0.55 * (1 - prog(a, 0.3, 0.6)) });
  const age = a - tHit;
  if (age >= 0) {
    // 기운의 장 (점점 2.0H = 2.8U까지 번지고 0.44초에 소멸)
    const kGrow = eout(clamp(age / 0.13, 0, 1));
    const kFade = 1 - prog(age, 0.26, 0.46);
    const R = U * 2.8 * (0.5 + 0.5 * kGrow);
    if (kFade > 0.01) gngField(c, ox, oy, R, kFade, a);
    // 중심 흰 별 폭발 (반지름 ≈ 1.5H = 2.05U)
    const p0 = clamp(age / 0.18, 0, 1);
    if (p0 < 1) {
      starBurst(c, ox, oy - U * 0.55, p0, U * 1.45, PAL_GNG.starBig);
      addGlow(c, ox, oy - U * 0.45, U * 2.3 * (0.5 + 0.6 * eout(Math.min(1, p0 * 3))), '#bfe6ff', 0.55 * (1 - prog(p0, 0.2, 0.9)));
      FX.flashCol = '#f4fcff'; FX.flash = Math.max(FX.flash, 0.20 * (1 - prog(age, 0, 0.12)));
    }
    // 흰 대시 파편 (0.3H~2.0H 범위에 흩어져 빛남)
    const kd = clamp(age / 0.40, 0, 1);
    if (kd > 0 && kd < 1) gngDashes(c, ox, oy, R * 1.02, kd, 0.85 * (1 - prog(kd, 0.7, 1)), a, 561, 24);
    // 허수아비 별 섬광
    for (let i = 0; i < 3; i++) {
      const ds = sp(DUM[S.skill.id][i]);
      const ps = clamp(age / 0.22, 0, 1);
      if (ps < 1) starBurst(c, ds[0], ds[1] - U * 0.85, ps, U * 0.24, PAL_GNG.star);
    }
    sparks(c, ox, oy - U * 0.5, a, tHit, 0.3, 16, ['#ffffff', '#d8f4ff', '#8fd0f4'], { speed: 4.6, arc: TAU, up: 0.4, size: 1.6, seed: 571 });
  }
  const kw = prog(a, 0.06, 0.18);
  if (kw > 0) gngWaveMark(c, ox + U * 0.42, oy - U * 0.20, U * 0.82 * (0.5 + 0.5 * eout(kw)), kw, a);
}

/* ---------- 강인 5·6 · 전투의 함성 (0돌 / 6돌) ---------- */
function ganginHamseongDraw(c, a, S, six) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const hits = S.tier.hits; const tHit = hits[0].at;
  // 허수아비: 폭발 뒤 바깥으로 0.8m 밀려남 (유지)
  gngDummies(c, a, S, { at: tHit + 0.02, out: 0.20, dist: 0.8 });
  let st = 'poised';
  if (a < tHit - 0.02) st = six ? 'charge' : 'windup';
  else if (a < tHit + 0.20) st = 'landing';
  drawHero(c, ox, oy, { stance: st, t: a * 5, glowCol: six ? '#ffd76a' : '#7fc4f0', glowK: 0.6 * (1 - prog(a, tHit + 0.1, tHit + 0.45)) });
  // 선딜 응축
  if (a < tHit + 0.02) {
    const kc = clamp(a / Math.max(0.01, tHit), 0, 1);
    if (six) {
      addGlow(c, ox, oy - U * 0.72, U * (0.35 + 0.55 * kc), '#ffd76a', 0.25 + 0.6 * kc);
      gngSparkStar(c, ox, oy - U * 0.72, U * (0.15 + 0.34 * kc), kc, a, true);
    } else {
      addGlow(c, ox, oy - U * 0.72, U * (0.3 + 0.3 * kc), '#bfe6ff', 0.7 * kc);
      gngSparkStar(c, ox, oy - U * 0.72, U * (0.08 + 0.16 * kc), kc, a, false);
    }
  }
  // 함성 돔 (약 0.40초)
  const p = (a - tHit) / 0.40;
  if (p >= 0 && p <= 1) gngDome(c, ox, oy - U * 0.55, U * 2.33, p, a, six);
  if (p > 0 && p < 0.8) gngDashes(c, ox, oy - U * 0.55, U * 2.33 * (0.55 + 0.45 * eout(Math.min(1, p * 5))), p / 0.8, 0.9 * (1 - p / 0.8), a, six ? 561 : 551, 22);
  if (a >= tHit && a < tHit + 0.18) {
    const ps = (a - tHit) / 0.18;
    starBurst(c, ox, oy - U * 0.55, ps, U * 0.95, six ? PAL_GNG.goldBig : PAL_GNG.starBig);
    FX.flashCol = six ? '#fff9e7' : '#f4fcff'; FX.flash = Math.max(FX.flash, 0.24 * (1 - ps));
  }
  if (a >= tHit) dustPuff(c, ox, oy, a, tHit + 0.02, 8, 41, 0.9, 0.45);
  // 수호 표식
  const kw = prog(a, tHit + 0.12, tHit + 0.26);
  if (kw > 0) gngWaveMark(c, ox + U * 0.42, oy - U * 0.20, U * 0.82 * (0.5 + 0.5 * eout(kw)), kw, a);
}

/* ---------- 강인 7 · 방패 내려찍기 ---------- */
function ganginPaeneDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const hits = S.tier.hits; const tHit = hits[0].at;
  const age = a - tHit;
  // 바닥 균열 · 빙결 파편 (캐릭터·허수아비보다 먼저)
  if (age >= 0) {
    const kc = clamp(age / 0.08, 0, 1);
    const kf = 1 - prog(age, 0.30, 0.60);
    // 얼음빛으로 물든 바닥 판
    if (kf > 0.01) {
      const Rf = U * 2.72 * eout(Math.min(1, kc * 1.4));
      const gf = c.createRadialGradient(ox, oy, 0, ox, oy, Rf);
      gf.addColorStop(0, rgba('#dff4ff', 0.34 * kf));
      gf.addColorStop(0.6, rgba('#7cc0ec', 0.26 * kf));
      gf.addColorStop(1, rgba('#4d9be0', 0.10 * kf));
      c.save(); c.fillStyle = gf;
      c.beginPath(); c.ellipse(ox, oy, Rf, Rf * W.PY, 0, 0, TAU); c.fill(); c.restore();
      gngCrackWeb(c, ox, oy, U * 2.72, kc, kf, 611);
    }
    const ks = prog(age, 0.02, 0.08) * (1 - prog(age, 0.20, 0.34));
    if (ks > 0.01) gngShards(c, ox, oy, U * 2.72, kc, ks, 613, prog(age, 0.02, 0.14));
  }
  drawAllDummies(c, a, S);
  let st = 'poised';
  if (a < tHit) st = 'windup'; else if (a < tHit + 0.12) st = 'slam'; else if (a < 0.30) st = 'landing';
  drawHero(c, ox, oy, { stance: st, t: a * 4.5, glowCol: '#7fc4f0', glowK: 0.5 * (1 - prog(a, 0.25, 0.5)) });
  // 내려찍는 방패 (0 ~ 0.20)
  const ksh = eout(prog(a, 0, 0.04)) * (1 - prog(a, 0.10, 0.20));
  if (ksh > 0.01) gngShieldFront(c, ox + U * 0.46, oy - U * 0.26 + U * 0.10 * ksh, U * 0.20, U * 0.34, ksh, prog(a, 0.02, tHit) * (1 - prog(a, 0.08, 0.18)));
  if (age >= 0) {
    // 강타 섬광 (반지름 1.63H = 2.3U)
    const kf = clamp(age / 0.09, 0, 1);
    if (kf < 1) {
      const R = U * 2.3 * eout(Math.min(1, kf * 2.4));
      c.save();
      const g = c.createRadialGradient(ox, oy, 0, ox, oy, R);
      g.addColorStop(0, rgba('#ffffff', 0.95 * (1 - kf)));
      g.addColorStop(0.5, rgba('#e8f7ff', 0.85 * (1 - kf)));
      g.addColorStop(1, rgba('#8fd0f4', 0));
      c.fillStyle = g; c.beginPath(); c.ellipse(ox, oy, R, R * W.PY, 0, 0, TAU); c.fill();
      c.restore();
      FX.flashCol = '#f4fcff'; FX.flash = Math.max(FX.flash, 0.18 * (1 - kf));
    }
    const p0 = clamp(age / 0.16, 0, 1);
    if (p0 < 1) starBurst(c, ox, oy - U * 0.25, p0, U * 0.55, PAL_GNG.starBig);
    for (let i = 0; i < 3; i++) {
      const ds = sp(DUM[S.skill.id][i]);
      const ps = clamp(age / 0.2, 0, 1);
      if (ps < 1) starBurst(c, ds[0], ds[1] - U * 0.85, ps, U * 0.22, PAL_GNG.star);
    }
    const kd = clamp(age / 0.34, 0, 1);
    if (kd > 0 && kd < 1) gngDashes(c, ox, oy, U * 2.72 * eout(Math.min(1, kd * 1.8)), kd, 0.85 * (1 - kd), a, 617, 18);
    dustPuff(c, ox, oy, a, tHit, 7, 43, 0.7, 0.4);
  }
  const kw = prog(a, 0.28, 0.42);
  if (kw > 0) gngWaveMark(c, ox + U * 0.42, oy - U * 0.20, U * 0.82 * (0.5 + 0.5 * eout(kw)), kw, a);
}

/* ---------- 강인 8 · 방패 낙하 (궁극기) ---------- */
function ganginPanakDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const c0 = sp(PANAK_C); const cx0 = c0[0], cy0 = c0[1];
  const hits = S.tier.hits; const tHit = hits[0].at;
  const age = a - tHit;
  // ---- 조준 원 (바닥 · 0~0.95초) ----
  const kT = prog(a, 0, 0.14);
  const ta = Math.min(1, kT) * (1 - prog(a, 0.80, 0.95));
  if (ta > 0.01) {
    const pulse = 0.85 + 0.15 * Math.sin(a * 18);
    c.save();
    c.fillStyle = rgba('#4d9be0', 0.07 * ta);
    c.beginPath(); c.ellipse(cx0, cy0, U * 4.3, U * 4.3 * W.PY, 0, 0, TAU); c.fill();
    c.restore();
    ellipseRing(c, cx0, cy0, U * 4.3, '#5fa8e8', 0.85 * ta * pulse, Math.max(1.6, U * 0.055));
    ellipseRing(c, cx0, cy0, U * 3.5, '#5fa8e8', 0.65 * ta * pulse, Math.max(1.2, U * 0.04));
  }
  drawAllDummies(c, a, S);
  // 주인공: 시전 중 푸른 빛(슈퍼 아머)으로 물든다
  const glowK = 0.55 * (1 - prog(a, 1.15, 1.45));
  drawHero(c, ox, oy, { stance: a < tHit ? 'charge' : (a < tHit + 0.3 ? 'landing' : 'poised'), t: a * 4.5, glowCol: '#5fb8ff', glowK: glowK, tint: '#8fd0f4', tintK: 0.42 * (1 - prog(a, 1.05, 1.35)) });
  if (ta > 0.01) addGlow(c, ox, oy - U * 0.55, U * 1.0, '#5fb8ff', 0.35 * ta);
  // ---- 낙하하는 거대 방패 (tHit - 0.10 ~ tHit + 0.05) ----
  const kFall = prog(a, tHit - 0.10, tHit);
  if (kFall > 0 && a < tHit + 0.08) {
    const fy = lerp(cy0 - U * 5.2, cy0 - U * 0.55, kFall * kFall);
    const fallA = prog(a, tHit - 0.10, tHit - 0.06) * (1 - prog(a, tHit + 0.01, tHit + 0.08));
    gngShieldFront(c, cx0, fy, U * 0.58, U * 0.62, fallA, 0.5 + 0.5 * kFall);
    // 낙하 꼬리
    c.save(); c.globalCompositeOperation = 'lighter';
    const tg = c.createLinearGradient(0, fy - U * 1.6, 0, fy);
    tg.addColorStop(0, rgba('#5fa8e8', 0)); tg.addColorStop(1, rgba('#d8f4ff', 0.55 * fallA));
    c.fillStyle = tg; c.fillRect(cx0 - U * 0.22, fy - U * 1.6, U * 0.44, U * 1.6);
    c.restore();
  }
  if (age >= 0) {
    // 낙하 섬광 (반지름 2.37H = 3.3U)
    const kf = clamp(age / 0.16, 0, 1);
    if (kf < 1) {
      const R = U * 3.3 * eout(Math.min(1, kf * 2.6));
      c.save();
      const g = c.createRadialGradient(cx0, cy0, 0, cx0, cy0, R);
      g.addColorStop(0, rgba('#ffffff', 0.98 * (1 - kf * 0.55)));
      g.addColorStop(0.45, rgba('#e8f7ff', 0.90 * (1 - kf * 0.6)));
      g.addColorStop(0.82, rgba('#8fd0f4', 0.60 * (1 - kf)));
      g.addColorStop(1, rgba('#4d9be0', 0));
      c.fillStyle = g; c.beginPath(); c.ellipse(cx0, cy0, R, R * W.PY, 0, 0, TAU); c.fill();
      c.restore();
      FX.flashCol = '#f4fcff'; FX.flash = Math.max(FX.flash, 0.36 * (1 - kf));
    }
    // 하늘에서 내리꽂는 빛기둥 (0.52~1.1)
    const kb = prog(age, 0, 0.05) * (1 - prog(age, 0.42, 0.68));
    if (kb > 0) lightPillar(c, cx0, cy0, cy0 + 14, U * 0.42, kb, '#e6f7ff', '#5fa8e8');
    // 중심 별 폭발
    const p0 = clamp(age / 0.20, 0, 1);
    if (p0 < 1) starBurst(c, cx0, cy0 - U * 0.4, p0, U * 1.5, PAL_GNG.starBig);
    // 충격파 확산 고리 (최대 2.8H = 3.9U)
    const kr = clamp((age - 0.04) / 0.72, 0, 1);
    if (kr > 0 && kr < 1) {
      const R = U * 3.9 * eout(kr);
      ellipseRing(c, cx0, cy0, R, '#eaf8ff', 0.85 * (1 - kr), Math.max(1.8, U * 0.16 * (1 - kr) + 0.8));
      ellipseRing(c, cx0, cy0, R * 0.95, '#8fd0f4', 0.5 * (1 - kr), Math.max(1.3, U * 0.09 * (1 - kr) + 0.6));
    }
    // 흰 대시 파편
    const kd = clamp(age / 0.55, 0, 1);
    if (kd > 0 && kd < 1) gngDashes(c, cx0, cy0, U * 3.7 * eout(Math.min(1, kd * 1.5)), kd, 0.9 * (1 - prog(kd, 0.6, 1)), a, 631, 26);
    // 솟구치는 빛기둥들 (0.60~1.25)
    const kp = prog(age, 0.08, 0.22) * (1 - prog(age, 0.56, 0.80));
    if (kp > 0.01) {
      for (let i = 0; i < 14; i++) {
        const ang = h1(i * 2.7 + 31) * TAU;
        const rr = U * 4.0 * (0.30 + 0.64 * h1(i * 3.3 + 37));
        const px = cx0 + Math.cos(ang) * rr, py = cy0 + Math.sin(ang) * rr * W.PY;
        const ph = U * (1.2 + 1.3 * h1(i * 5.1 + 41)) * (0.5 + 0.5 * eout(prog(age, 0.08, 0.24)));
        lightPillar(c, px, py, ph, U * (0.10 + 0.10 * h1(i * 1.9 + 43)), kp * (0.5 + 0.5 * h1(i * 2.1 + 47)), '#eaf8ff', '#5fa8e8');
      }
    }
    // 떠다니는 얼음 파편 (0.62~1.3)
    const ks = prog(age, 0.06, 0.16) * (1 - prog(age, 0.58, 0.82));
    if (ks > 0.01) {
      for (let i = 0; i < 12; i++) {
        const ang = h1(i * 3.1 + 51) * TAU;
        const rr = U * 3.7 * (0.25 + 0.62 * h1(i * 4.3 + 53));
        const px = cx0 + Math.cos(ang) * rr, py = cy0 + Math.sin(ang) * rr * W.PY - U * (0.3 + 1.2 * h1(i * 2.1 + 57)) * prog(age, 0.06, 0.85);
        const sz = U * (0.10 + 0.11 * h1(i * 5.7 + 59));
        c.save(); c.translate(px, py); c.rotate(a * 2 + i);
        c.fillStyle = rgba('#cfeeff', 0.8 * ks);
        c.beginPath(); c.moveTo(-sz, 0); c.lineTo(0, -sz * 0.7); c.lineTo(sz, 0); c.lineTo(0, sz * 0.7); c.closePath(); c.fill();
        c.restore();
      }
    }
    sparks(c, cx0, cy0, a, tHit, 0.4, 22, ['#ffffff', '#d8f4ff', '#8fd0f4'], { speed: 6.5, arc: TAU, up: 0.6, size: 1.8, seed: 641 });
    smoke(c, cx0, cy0, a, tHit + 0.05, 0.8, 12, '#8fc4e8', 0.7, 1.5, 0.5, 61, 0.32);
    dustPuff(c, cx0, cy0, a, tHit + 0.02, 10, 47, 1.4, 0.5);
  }
  // 수호 표식
  const kw = prog(a, 1.05, 1.25);
  if (kw > 0) gngWaveMark(c, ox + U * 0.42, oy - U * 0.20, U * 0.82 * (0.5 + 0.5 * eout(kw)), kw, a);
}

/* ======================= 8회차 · 기만 (환영 단검) 헬퍼 ======================= */
const GIM = {
  violet: '#b454e4', deep: '#6c249c', purple: '#9c3ccc', lav: '#cc84e4', pale: '#e49cfc',
  hot: '#fccce4', pink: '#fc9ccc', pinkHi: '#fce4fc', white: '#fcfcfc',
  gold: '#fce4b4', orange: '#fc9c84', goldDeep: '#fccc9c', crimson: '#d24e8a'
};
const PAL_GIM = {
  star: { core: '#ffffff', mid: '#cc84e4', ray: '#e49cfc', rays: 10, seed: 301 },
  starBig: { core: '#ffffff', mid: '#b454e4', ray: '#e49cfc', rays: 16, seed: 307 },
  pink: { core: '#ffffff', mid: '#fc9ccc', ray: '#fccce4', rays: 14, seed: 311 },
  pinkBig: { core: '#ffffff', mid: '#f9a3cc', ray: '#fce4fc', rays: 20, seed: 313 },
  gold: { core: '#fffbe8', mid: '#fccc9c', ray: '#fce4b4', rays: 12, seed: 317 },
  deep: { core: '#ffffff', mid: '#843cb4', ray: '#cc84e4', rays: 14, seed: 319 },
  violet: { core: '#ffffff', mid: '#9c3ccc', ray: '#cc84e4', rays: 12, seed: 323 },
  goldBig: { core: '#fffdf2', mid: '#ffd08a', ray: '#fff0d0', rays: 18, seed: 331 }
};

/* 환영 단검 — (x,y)는 칼날 한가운데, ang는 칼끝 방향 */
function gimDagger(c, x, y, L, ang, alpha, opt) {
  if (alpha <= 0.01 || L <= 1) return;
  opt = opt || {};
  const hb = L * 0.42;
  c.save(); c.globalCompositeOperation = 'lighter';
  c.translate(x, y); c.rotate(ang);
  addGlow(c, 0, 0, L * 0.9, opt.glow || GIM.violet, 0.32 * alpha);
  const g = c.createLinearGradient(-hb, 0, hb, 0);
  g.addColorStop(0, rgba(opt.deep || GIM.deep, 0.75 * alpha));
  g.addColorStop(0.45, rgba(opt.mid || GIM.lav, 0.95 * alpha));
  g.addColorStop(1, rgba(opt.core || '#ffffff', alpha));
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(-hb, 0);
  c.lineTo(hb * 0.35, -L * 0.075);
  c.lineTo(hb, 0);
  c.lineTo(hb * 0.35, L * 0.075);
  c.closePath(); c.fill();
  c.strokeStyle = rgba('#ffffff', 0.80 * alpha); c.lineWidth = Math.max(1, L * 0.02);
  c.beginPath(); c.moveTo(-hb * 0.8, 0); c.lineTo(hb * 0.86, 0); c.stroke();
  if (opt.guard !== false) {
    const gx = -hb * 1.06;
    c.strokeStyle = rgba(GIM.pale, 0.95 * alpha); c.lineWidth = Math.max(1.4, L * 0.06); c.lineCap = 'round';
    c.beginPath(); c.moveTo(gx, -L * 0.16); c.lineTo(gx, L * 0.16); c.stroke();
    c.lineWidth = Math.max(1.2, L * 0.05);
    c.beginPath(); c.moveTo(gx, 0); c.lineTo(gx - L * 0.18, 0); c.stroke();
  }
  c.restore();
}

/* 지면에 열린 보라 장판 (타원 · 회전 소용돌이 · 테두리 고리) */
function gimField(c, cx, cy, R, alpha, t, opt) {
  if (alpha <= 0.01 || R <= 1) return;
  opt = opt || {};
  const PY = W.PY;
  if (!opt.noFill) {
    c.save();
    const g = c.createRadialGradient(cx, cy - R * PY * 0.15, R * 0.05, cx, cy, R);
    g.addColorStop(0, rgba(opt.core || '#f0d8ff', 0.50 * alpha));
    g.addColorStop(0.35, rgba(opt.mid || GIM.purple, 0.50 * alpha));
    g.addColorStop(0.82, rgba(opt.deep || GIM.deep, 0.58 * alpha));
    g.addColorStop(1, rgba(opt.deep || GIM.deep, 0.70 * alpha));
    c.fillStyle = g;
    c.beginPath(); c.ellipse(cx, cy, R, R * PY, 0, 0, TAU); c.fill();
    c.restore();
  }
  // 회전하는 소용돌이
  c.save(); c.globalCompositeOperation = 'lighter';
  c.translate(cx, cy); c.scale(1, PY); c.rotate((opt.spin != null ? opt.spin : 2.2) * t);
  const ns = opt.swirls || 3;
  for (let i = 0; i < ns; i++) {
    const rr = R * (0.80 - 0.62 * i / ns);
    const a0 = i * TAU / ns;
    c.strokeStyle = rgba(opt.swirl || GIM.pale, (0.50 - 0.06 * i) * alpha);
    c.lineWidth = R * (0.085 - 0.010 * i); c.lineCap = 'round';
    c.beginPath(); c.arc(0, 0, rr, a0, a0 + 1.65); c.stroke();
  }
  c.strokeStyle = rgba(opt.rimHi || '#fff2ff', 0.75 * alpha); c.lineWidth = Math.max(1.6, R * 0.035);
  c.beginPath(); c.arc(0, 0, R * 0.94, Math.PI * 0.9, Math.PI * 1.25); c.stroke();
  c.restore();
  if (!opt.noRim) {
    ellipseRing(c, cx, cy, R, opt.rim || GIM.lav, (opt.rimA != null ? opt.rimA : 0.75) * alpha, Math.max(1.5, R * 0.035));
    ellipseRing(c, cx, cy, R * 0.80, opt.rim2 || GIM.pale, 0.35 * alpha, Math.max(1, R * 0.02));
  }
}

/* 지면에서 뻗어 나가는 보라 균열(번개) — 환상술 6돌 · 공간 결계 */
function gimCracks(c, cx, cy, R, k, alpha, seed, n) {
  if (k <= 0 || alpha <= 0.01) return;
  const grow = eout(Math.min(1, k * 1.5));
  const N = n || 9;
  c.save(); c.translate(cx, cy); c.scale(1, W.PY); c.lineJoin = 'round'; c.lineCap = 'round';
  for (let i = 0; i < N; i++) {
    const base = i / N * TAU + (h1(i * 3.1 + seed) - 0.5) * 0.42;
    const steps = 5;
    const pts = [];
    for (let s = 0; s <= steps; s++) {
      const kk = s / steps;
      const rr = R * kk * (0.86 + 0.14 * h1(i * 5.1 + s + seed)) * grow;
      const ang = base + (s > 0 ? (h1(i * 7.3 + s * 2.1 + seed) - 0.5) * 0.34 : 0);
      pts.push([Math.cos(ang) * rr, Math.sin(ang) * rr]);
    }
    for (const L of [[Math.max(2.2, R * 0.05), GIM.violet, 0.42 * alpha], [Math.max(1.1, R * 0.022), '#ffe8ff', 0.92 * alpha]]) {
      c.save(); c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rgba(L[1], Math.min(1, L[2])); c.lineWidth = L[0];
      c.beginPath(); pts.forEach((q, j) => j ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.stroke();
      c.restore();
    }
    for (let b = 0; b < 2; b++) {
      const j0 = 1 + Math.floor(h1(i * 4.7 + b * 2.9 + seed) * (steps - 2));
      const p0 = pts[j0];
      const ba = base + (b ? 0.45 : -0.45) * (0.7 + 0.5 * h1(i + b * 3 + seed));
      const bl = R * (0.14 + 0.14 * h1(i * 2.3 + b + seed)) * grow;
      c.save(); c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rgba('#ffe8ff', 0.80 * alpha); c.lineWidth = Math.max(1, R * 0.016);
      c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p0[0] + Math.cos(ba) * bl, p0[1] + Math.sin(ba) * bl); c.stroke();
      c.restore();
    }
  }
  c.restore();
}

/* 솟아오르는 창 — 화려한 창끝이 달린 창 하나 (yBase에서 위로 h) */
function gimSpear(c, x, yBase, h, w, alpha, lean) {
  if (alpha <= 0.01 || h <= 1) return;
  c.save(); c.translate(x, yBase); c.rotate(lean || 0);
  addGlow(c, 0, -h * 0.55, h * 0.85, GIM.lav, 0.30 * alpha);
  c.globalCompositeOperation = 'lighter';
  const sg = c.createLinearGradient(0, 0, 0, -h);
  sg.addColorStop(0, rgba(GIM.purple, 0.0)); sg.addColorStop(0.25, rgba(GIM.lav, 0.55 * alpha)); sg.addColorStop(1, rgba('#ffffff', 0.95 * alpha));
  c.fillStyle = sg;
  c.beginPath(); c.moveTo(-w * 0.14, 0); c.lineTo(-w * 0.10, -h * 0.62); c.lineTo(w * 0.10, -h * 0.62); c.lineTo(w * 0.14, 0); c.closePath(); c.fill();
  c.fillStyle = rgba('#ffffff', 0.95 * alpha);
  c.beginPath();
  c.moveTo(0, -h);
  c.lineTo(w * 0.30, -h * 0.74);
  c.lineTo(w * 0.11, -h * 0.62);
  c.lineTo(-w * 0.11, -h * 0.62);
  c.lineTo(-w * 0.30, -h * 0.74);
  c.closePath(); c.fill();
  c.fillStyle = rgba(GIM.pale, 0.9 * alpha);
  for (const s of [-1, 1]) {
    c.beginPath();
    c.moveTo(s * w * 0.06, -h * 0.66);
    c.lineTo(s * w * 0.52, -h * 0.56);
    c.lineTo(s * w * 0.12, -h * 0.52);
    c.closePath(); c.fill();
  }
  c.restore();
}

/* 깃창(삼지창) — 공간 결계. yBase에서 위로 h까지, 머리 폭 ≈ 0.56h */
function gimTrident(c, x, yBase, h, alpha, t) {
  if (alpha <= 0.01 || h <= 1) return;
  const w = h * 0.56;
  c.save(); c.translate(x, yBase);
  addGlow(c, 0, -h * 0.72, h * 0.95, GIM.violet, 0.34 * alpha);
  c.save(); c.globalCompositeOperation = 'lighter';
  // 창대
  const sg = c.createLinearGradient(0, 0, 0, -h * 0.62);
  sg.addColorStop(0, rgba(GIM.purple, 0.25 * alpha)); sg.addColorStop(0.5, rgba(GIM.lav, 0.85 * alpha)); sg.addColorStop(1, rgba('#fff2ff', 0.98 * alpha));
  c.fillStyle = sg;
  c.fillRect(-w * 0.045, -h * 0.62, w * 0.09, h * 0.62);
  // 위로 이어지는 빛기둥
  const bg = c.createLinearGradient(0, -h, 0, -h * 2.2);
  bg.addColorStop(0, rgba('#f6dcff', 0.55 * alpha)); bg.addColorStop(1, rgba('#b454e4', 0));
  c.fillStyle = bg;
  c.beginPath(); c.moveTo(-w * 0.07, -h * 0.86); c.lineTo(-w * 0.16, -h * 2.2); c.lineTo(w * 0.16, -h * 2.2); c.lineTo(w * 0.07, -h * 0.86); c.closePath(); c.fill();
  // 가운데 창날
  const cb = c.createLinearGradient(0, -h, 0, -h * 0.55);
  cb.addColorStop(0, rgba('#ffffff', 0.98 * alpha)); cb.addColorStop(0.5, rgba(GIM.pale, 0.95 * alpha)); cb.addColorStop(1, rgba(GIM.purple, 0.9 * alpha));
  c.fillStyle = cb;
  c.beginPath();
  c.moveTo(0, -h);
  c.lineTo(w * 0.10, -h * 0.80);
  c.lineTo(w * 0.075, -h * 0.60);
  c.lineTo(-w * 0.075, -h * 0.60);
  c.lineTo(-w * 0.10, -h * 0.80);
  c.closePath(); c.fill();
  // 좌우 깃 모양 날
  for (const s of [-1, 1]) {
    c.fillStyle = rgba(GIM.pale, 0.92 * alpha);
    c.beginPath();
    c.moveTo(s * w * 0.06, -h * 0.62);
    c.quadraticCurveTo(s * w * 0.34, -h * 0.66, s * w * 0.50, -h * 0.84);
    c.quadraticCurveTo(s * w * 0.30, -h * 0.76, s * w * 0.06, -h * 0.74);
    c.closePath(); c.fill();
    c.fillStyle = rgba(GIM.lav, 0.85 * alpha);
    c.beginPath();
    c.moveTo(s * w * 0.08, -h * 0.70);
    c.quadraticCurveTo(s * w * 0.28, -h * 0.74, s * w * 0.40, -h * 0.90);
    c.quadraticCurveTo(s * w * 0.22, -h * 0.82, s * w * 0.08, -h * 0.80);
    c.closePath(); c.fill();
    c.fillStyle = rgba('#ffffff', 0.8 * alpha);
    c.beginPath();
    c.moveTo(s * w * 0.12, -h * 0.64); c.lineTo(s * w * 0.36, -h * 0.59); c.lineTo(s * w * 0.12, -h * 0.55); c.closePath(); c.fill();
  }
  // 머리 받침
  c.strokeStyle = rgba('#ffffff', 0.85 * alpha); c.lineWidth = Math.max(1.2, w * 0.035);
  c.beginPath(); c.moveTo(-w * 0.07, -h * 0.60); c.lineTo(w * 0.07, -h * 0.60); c.stroke();
  c.restore();
  c.restore();
}

/* 거대한 환영 검 — 환상술 6돌: 머리가 위(날이 아래로 꽂힌 모양) */
function gimGreatBlade(c, x, baseY, h, alpha, t) {
  if (alpha <= 0.01 || h <= 1) return;
  c.save(); c.translate(x, baseY);
  addGlow(c, 0, -h * 0.62, h * 0.72, GIM.violet, 0.36 * alpha);
  c.save(); c.globalCompositeOperation = 'lighter';
  // 아래로 꽂히는 검신
  const bg = c.createLinearGradient(0, 0, 0, -h * 0.60);
  bg.addColorStop(0, rgba('#ffffff', 0.95 * alpha)); bg.addColorStop(0.35, rgba(GIM.pink, 0.9 * alpha));
  bg.addColorStop(0.75, rgba(GIM.violet, 0.85 * alpha)); bg.addColorStop(1, rgba('#8a34c8', 0.85 * alpha));
  c.fillStyle = bg;
  c.beginPath();
  c.moveTo(0, -h * 0.02);
  c.lineTo(-h * 0.055, -h * 0.16); c.lineTo(-h * 0.075, -h * 0.54);
  c.lineTo(h * 0.075, -h * 0.54); c.lineTo(h * 0.055, -h * 0.16);
  c.closePath(); c.fill();
  // 가운데 머리 대(strut)
  c.fillStyle = rgba('#f6c8ea', 0.92 * alpha);
  c.beginPath();
  c.moveTo(-h * 0.16, -h * 0.54); c.lineTo(-h * 0.21, -h * 0.80); c.lineTo(h * 0.21, -h * 0.80); c.lineTo(h * 0.16, -h * 0.54); c.closePath(); c.fill();
  c.fillStyle = rgba('#6a2a9e', 0.55 * alpha);
  c.beginPath();
  c.moveTo(-h * 0.10, -h * 0.58); c.lineTo(-h * 0.13, -h * 0.76); c.lineTo(h * 0.13, -h * 0.76); c.lineTo(h * 0.10, -h * 0.58); c.closePath(); c.fill();
  // 좌우 날개(뿔) 모양 날
  for (const s of [-1, 1]) {
    c.fillStyle = rgba(GIM.pink, 0.90 * alpha);
    c.beginPath();
    c.moveTo(s * h * 0.16, -h * 0.56);
    c.quadraticCurveTo(s * h * 0.36, -h * 0.58, s * h * 0.46, -h * 0.88);
    c.quadraticCurveTo(s * h * 0.30, -h * 0.74, s * h * 0.16, -h * 0.74);
    c.closePath(); c.fill();
    c.fillStyle = rgba(GIM.pale, 0.88 * alpha);
    c.beginPath();
    c.moveTo(s * h * 0.13, -h * 0.70);
    c.quadraticCurveTo(s * h * 0.30, -h * 0.74, s * h * 0.36, -h * 0.98);
    c.quadraticCurveTo(s * h * 0.22, -h * 0.84, s * h * 0.12, -h * 0.82);
    c.closePath(); c.fill();
    c.fillStyle = rgba('#ffffff', 0.85 * alpha);
    c.beginPath();
    c.moveTo(s * h * 0.18, -h * 0.56); c.lineTo(s * h * 0.34, -h * 0.50); c.lineTo(s * h * 0.17, -h * 0.48); c.closePath(); c.fill();
  }
  // 꼭대기 가운데 뿔
  c.fillStyle = rgba('#ffffff', 0.95 * alpha);
  c.beginPath();
  c.moveTo(0, -h * 1.02); c.lineTo(h * 0.07, -h * 0.86); c.lineTo(h * 0.03, -h * 0.79); c.lineTo(-h * 0.03, -h * 0.79); c.lineTo(-h * 0.07, -h * 0.86);
  c.closePath(); c.fill();
  // 뿌리 불빛
  addGlow(c, 0, -h * 0.05, h * 0.30, '#ffffff', 0.6 * alpha);
  c.restore();
  c.restore();
}

/* 간파의 눈 — 머리 위 보라 눈 표식 (s = 눈 가로 반폭) */
function gimEye(c, x, y, s, alpha, t) {
  if (alpha <= 0.01 || s <= 0.5) return;
  c.save();
  addGlow(c, x, y, s * 2.6, GIM.violet, 0.42 * alpha);
  addGlow(c, x, y, s * 1.35, GIM.pale, 0.55 * alpha);
  // 위로 피어오르는 보라 연기
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const ph = (t * 0.9 + i * 0.33) % 1;
    const wx = x + Math.sin(t * 3 + i * 2) * s * 0.25 + (i - 1) * s * 0.42;
    const wy = y - s * (0.5 + ph * 1.6);
    const wa = alpha * (1 - ph) * 0.55;
    const g = c.createRadialGradient(wx, wy, 0, wx, wy, s * (0.42 + 0.3 * ph));
    g.addColorStop(0, rgba(GIM.pale, wa)); g.addColorStop(1, rgba(GIM.violet, 0));
    c.fillStyle = g; c.beginPath(); c.arc(wx, wy, s * (0.42 + 0.3 * ph), 0, TAU); c.fill();
  }
  // 눈 테두리 (가로로 긴 마름모)
  c.globalCompositeOperation = 'source-over';
  const ey = s * 0.56;
  c.beginPath();
  c.moveTo(x - s, y);
  c.quadraticCurveTo(x, y - ey * 1.9, x + s, y);
  c.quadraticCurveTo(x, y + ey * 1.9, x - s, y);
  c.closePath();
  c.fillStyle = rgba('#3c1466', 0.72 * alpha); c.fill();
  c.lineWidth = Math.max(1.3, s * 0.11); c.strokeStyle = rgba('#f0d8ff', 0.95 * alpha); c.stroke();
  // 홍채(세로 슬릿)
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = rgba(GIM.pale, 0.9 * alpha);
  c.beginPath(); c.ellipse(x, y, s * 0.32, s * 0.30, 0, 0, TAU); c.fill();
  c.fillStyle = rgba('#ffffff', 0.95 * alpha);
  c.beginPath(); c.ellipse(x, y, s * 0.10, s * 0.36, 0, 0, TAU); c.fill();
  c.strokeStyle = rgba('#f0d8ff', 0.9 * alpha); c.lineWidth = Math.max(1.2, s * 0.09); c.lineCap = 'round';
  c.beginPath(); c.moveTo(x, y - ey * 0.86); c.lineTo(x, y - ey * 1.6); c.moveTo(x, y + ey * 0.86); c.lineTo(x, y + ey * 1.6); c.stroke();
  c.restore();
}

/* 회전하는 칼날 — 보라 원판·금빛 고리(뒤 레이어) + 바깥 궤도를 도는 환영 검 2자루
   영상 실측(1280×590 · 30fps): 원판·고리·칼날 모두 시계 반대 방향 약 1.4바퀴/초(≈504°/s),
   환영 검은 180° 간격 2자루. 칼날은 중심에서 0.50R~0.95R 바깥 궤도만 지나 캐릭터·허수아비를 가리지 않는다. */
function gimBladeRingBack(c, cx, cy, R, rot, alpha, t) {
  if (alpha <= 0.01 || R <= 1) return;
  const PY = W.PY;
  // 1) 보라 원판 — 바닥에 깔리는 반투명 막 (캐릭터·허수아비보다 아래)
  c.save();
  const g = c.createRadialGradient(cx, cy, R * 0.04, cx, cy, R * 0.97);
  g.addColorStop(0, rgba('#8a48c8', 0.16 * alpha));
  g.addColorStop(0.55, rgba('#7a2cb8', 0.20 * alpha));
  g.addColorStop(0.80, rgba('#aa30c2', 0.30 * alpha));
  g.addColorStop(0.93, rgba('#b83a94', 0.30 * alpha));
  g.addColorStop(1, rgba('#4a167a', 0.00));
  c.fillStyle = g;
  c.beginPath(); c.ellipse(cx, cy, R * 0.97, R * 0.97 * PY, 0, 0, TAU); c.fill();
  c.restore();
  // 2) 금빛 고리 + 회전하는 밝은 호 2개(180° 간격)
  c.save(); c.globalCompositeOperation = 'lighter';
  c.strokeStyle = rgba('#f7bc7c', 0.76 * alpha); c.lineWidth = Math.max(2.0, R * 0.062);
  c.beginPath(); c.ellipse(cx, cy, R, R * PY, 0, 0, TAU); c.stroke();
  c.strokeStyle = rgba('#fde4a8', 0.55 * alpha); c.lineWidth = Math.max(1, R * 0.026);
  c.beginPath(); c.ellipse(cx, cy, R * 0.93, R * 0.93 * PY, 0, 0, TAU); c.stroke();
  c.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const a0 = rot + i * Math.PI;
    c.strokeStyle = rgba('#fdf2c4', 0.82 * alpha); c.lineWidth = Math.max(2, R * 0.085);
    c.beginPath(); c.ellipse(cx, cy, R * 0.985, R * 0.985 * PY, 0, a0, a0 + 0.8); c.stroke();
  }
  c.restore();
  // 3) 어두운 보라 소용돌이 궤적
  c.save(); c.globalCompositeOperation = 'lighter'; c.translate(cx, cy); c.scale(1, PY); c.rotate(rot * 0.55);
  for (let i = 0; i < 4; i++) {
    const a0 = i * TAU / 4;
    c.strokeStyle = rgba(GIM.violet, 0.22 * alpha); c.lineWidth = R * 0.09; c.lineCap = 'round';
    c.beginPath(); c.arc(0, 0, R * 0.74, a0, a0 + 1.15); c.stroke();
  }
  c.restore();
}

/* 도는 환영 검 — 안쪽 자루(0.50R)에서 바깥 칼끝(0.95R)까지, 궤도 뒤쪽으로 살짝 휜 칼날 2자루 */
function gimBladeRingBlades(c, cx, cy, R, rot, alpha, t) {
  if (alpha <= 0.01 || R <= 1) return;
  const PY = W.PY;
  c.save(); c.translate(cx, cy); c.scale(1, PY);
  for (let i = 0; i < 2; i++) {
    const ang = rot + i * Math.PI;
    c.save(); c.rotate(ang);
    const r0 = R * 0.50, r1 = R * 0.95, L = r1 - r0;
    const bow = L * 0.13;            // 궤도 뒤쪽(+y)으로 휘는 정도
    const NF = 22;
    const cl = [];
    for (let k = 0; k <= NF; k++) {
      const u = k / NF;
      const x = r0 + L * u;
      const y = bow * Math.sin(Math.PI * Math.min(1, u * 1.08));  // 살짝 뒤로 젖힌 호
      let hw;
      if (u < 0.075) hw = R * 0.052;             // 자루 끝 코등이
      else if (u < 0.175) hw = R * 0.018;        // 자루
      else if (u < 0.255) hw = R * 0.058;        // 칼자루 받침
      else { const q = (u - 0.255) / 0.745; hw = R * 0.062 * Math.pow(1 - q, 0.85) + R * 0.004; }
      cl.push([x, y, hw]);
    }
    // 은은한 보라·금빛 후광
    addGlow(c, r0 + L * 0.62, bow * 0.9, L * 0.72, '#f6c8a0', 0.30 * alpha);
    // 칼날 몸통 — 바깥쪽으로 갈수록 크림빛 흰색
    const bg = c.createLinearGradient(r0, 0, r1, 0);
    bg.addColorStop(0, rgba('#f0c8e4', 0.78 * alpha));
    bg.addColorStop(0.45, rgba('#ffeed2', 0.86 * alpha));
    bg.addColorStop(1, rgba('#fffbe8', 0.92 * alpha));
    c.fillStyle = bg;
    c.beginPath();
    cl.forEach((p, k) => k ? c.lineTo(p[0], p[1] - p[2]) : c.moveTo(p[0], p[1] - p[2]));
    for (let k = cl.length - 1; k >= 0; k--) c.lineTo(cl[k][0], cl[k][1] + cl[k][2]);
    c.closePath(); c.fill();
    // 칼날 가운데 밝은 심선
    c.strokeStyle = rgba('#ffffff', 0.55 * alpha); c.lineWidth = Math.max(1, R * 0.022); c.lineCap = 'round';
    c.beginPath();
    const k0 = Math.round(NF * 0.26);
    cl.forEach((p, k) => { if (k >= k0) k === k0 ? c.moveTo(p[0], p[1]) : c.lineTo(p[0], p[1]); });
    c.stroke();
    c.restore();
  }
  c.restore();
}

/* 슬쩍 베기 — 대상 위에 남는 보라 번개 균열 조각 */
function gimCrackMark(c, x, y, w, h, alpha, t, seed) {
  if (alpha <= 0.01) return;
  c.save(); c.translate(x, y); c.globalCompositeOperation = 'lighter';
  addGlow(c, 0, 0, w * 0.9, GIM.violet, 0.35 * alpha);
  const N = 7; const pts = [];
  for (let i = 0; i <= N; i++) {
    const k = i / N;
    pts.push([(k - 0.5) * w, (h1(i * 3.3 + seed) - 0.5) * h * (i === 0 || i === N ? 0.4 : 1)]);
  }
  const drawLine = (lw, col, a) => {
    c.strokeStyle = rgba(col, Math.min(1, a)); c.lineWidth = lw; c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke();
  };
  drawLine(Math.max(3, h * 0.34), GIM.purple, 0.55 * alpha);
  drawLine(Math.max(2, h * 0.20), GIM.pale, 0.85 * alpha);
  drawLine(Math.max(1.2, h * 0.08), '#ffffff', 0.95 * alpha);
  for (let i = 0; i < 3; i++) {
    const p = pts[1 + i];
    c.strokeStyle = rgba('#f0d8ff', 0.75 * alpha); c.lineWidth = Math.max(1, h * 0.07);
    c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0] + w * 0.12 * (i % 2 ? 1 : -1), p[1] + h * (i % 2 ? -0.5 : 0.5)); c.stroke();
  }
  c.restore();
}

/* ---------- 기만 1 · 환상술 (0돌) ---------- */
function gimanHwansangDraw(c, a, S) {
  const U = W.U, PY = W.PY;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const fc = sp(GIM_C); const fx = fc[0], fy = fc[1];
  const hits = S.tier.hits;
  const tBoom = hits[hits.length - 1].at;
  const Rf = U * 3.0;
  // 1) 환영 단검 장판 (0.43 ~ 1.35)
  const aF = prog(a, 0.43, 0.52) * (1 - prog(a, tBoom - 0.01, tBoom + 0.10));
  if (aF > 0.01) {
    const kg = eout(clamp((a - 0.43) / 0.18, 0, 1));
    gimField(c, fx, fy, Rf * (0.55 + 0.45 * kg), aF, a, { core: '#ffe6b0', mid: GIM.purple, deep: GIM.deep, rim: GIM.pale, swirl: GIM.pale, spin: 2.4 });
  }
  drawAllDummies(c, a, S);
  // 2) 주인공
  let st = 'poised', wAng = ATK_ANG - 1.05;
  if (a < 0.24) { st = 'windup'; wAng = ATK_ANG - 1.30 + 0.25 * prog(a, 0, 0.24); }
  else if (a < 0.50) { st = 'slash'; wAng = ATK_ANG + 0.05; }
  drawHero(c, ox, oy, { stance: st, t: a * 4.5, weapon: 'dagger', weaponAng: wAng, bladeCol: ['#f0d8ff', '#b454e4', '#6c249c'], glowCol: '#c86cf0', glowK: 0.35 + 0.45 * prog(a, 0, 0.06) * (1 - prog(a, 0.42, 0.62)) });
  if (a < 0.16) starBurst(c, ox + U * 0.22, oy - U * 1.02, clamp(a / 0.16, 0, 1), U * 0.42, PAL_GIM.star);
  const kSw = prog(a, 0.24, 0.48);
  if (kSw > 0 && kSw < 1) slashArc(c, ox + U * 0.2, oy - U * 0.55, U * 1.25, ATK_ANG, 1.15, U * 0.30, kSw, { glow: '#6c249c', mid: '#b454e4', core: '#f0d8ff' }, 0.72);
  // 3) 금빛 초승달이 장판을 휩쓴다 (0.30 · 0.80)
  for (const ts of [0.30, 0.80]) {
    const p = (a - ts) / 0.24;
    if (p > 0 && p < 1) jeolSweep(c, fx, fy - U * 0.1, U * 2.15, -2.5, 0.5, U * 0.46, p, { glow: '#c98a1f', mid: '#ffe08a', core: '#fffbe8' }, 0.56);
  }
  // 4) 환영 단검 6회 내려꽂힘
  const nD = DUM[S.skill.id].length;
  for (let hi = 0; hi < hits.length - 1; hi++) {
    const h = hits[hi]; const age = a - h.at;
    if (age < -0.10 || age > 0.16) continue;
    for (let di = 0; di < nD; di++) {
      const ds = sp(DUM[S.skill.id][di]);
      const fall = clamp((age + 0.10) / 0.10, 0, 1);
      const yy = lerp(ds[1] - U * 2.6, ds[1] - U * 0.55, fall * fall);
      const al = prog(age, -0.10, -0.05) * (1 - prog(age, 0.04, 0.15));
      gimDagger(c, ds[0], yy, U * 0.86, Math.PI / 2, al);
      if (age >= 0) starBurst(c, ds[0], ds[1] - U * 0.55, clamp(age / 0.14, 0, 1), U * 0.40, PAL_GIM.star);
    }
    sparks(c, fx, fy - U * 0.4, a, h.at, 0.18, 8, ['#ffffff', '#f0d8ff', '#cc84e4'], { speed: 3.0, arc: TAU, up: 0.25, size: 1.5, seed: 401 + hi * 7 });
  }
  // 5) 추가 폭발 (164.9%)
  const age = a - tBoom;
  if (age >= 0) {
    const pb = clamp(age / 0.26, 0, 1);
    if (pb < 1) {
      const Rb = U * 3.6 * (0.45 + 0.55 * eout(Math.min(1, pb * 2.2)));
      const g = c.createRadialGradient(fx, fy - U * 0.5, 0, fx, fy - U * 0.5, Rb);
      g.addColorStop(0, rgba('#ffffff', 0.98 * (1 - pb * 0.6)));
      g.addColorStop(0.35, rgba('#fce4fc', 0.92 * (1 - pb * 0.6)));
      g.addColorStop(0.7, rgba('#fc9ccc', 0.65 * (1 - pb)));
      g.addColorStop(1, rgba('#b454e4', 0));
      c.save(); c.fillStyle = g; c.beginPath(); c.arc(fx, fy - U * 0.5, Rb, 0, TAU); c.fill(); c.restore();
      starBurst(c, fx, fy - U * 0.5, pb, U * 1.9, PAL_GIM.pinkBig);
      FX.flashCol = '#fff0fb'; FX.flash = Math.max(FX.flash, 0.30 * (1 - pb));
    }
    if (age < 0.45) gngDashes(c, fx, fy - U * 0.2, U * 3.4 * eout(Math.min(1, age / 0.22)), age / 0.45, 0.9 * (1 - age / 0.45), a, 431, 26);
    smoke(c, fx, fy - U * 0.6, a, tBoom, 1.15, 16, '#f7a8d6', 0.95, 1.75, 0.55, 51, 0.5);
    addGlow(c, fx, fy - U * 0.7, U * (2.2 + 0.8 * pb), '#f7a8d6', 0.35 * (1 - prog(age, 0.2, 1.15)));
    const kc = prog(age, 0.0, 0.10) * (1 - prog(age, 0.75, 1.15));
    if (kc > 0.01) {
      const up = eout(prog(age, 0.0, 0.14));
      for (let i = 0; i < 7; i++) {
        const ang = -Math.PI / 2 + (i - 3) * 0.20 + (h1(i * 2.1 + 91) - 0.5) * 0.14;
        const bx = fx + (h1(i * 3.7 + 93) - 0.5) * U * 0.9;
        const by = fy - U * (0.15 + 0.55 * up) - (i % 2) * U * 0.18 * up;
        const L = U * (1.15 + 0.45 * h1(i * 5.3 + 95));
        gimDagger(c, bx + Math.cos(ang) * L * 0.5, by + Math.sin(ang) * L * 0.5, L, ang, kc * (0.7 + 0.3 * h1(i + 97)));
      }
      addGlow(c, fx, fy - U * 0.9, U * 1.6, '#ffffff', 0.35 * kc);
    }
    sparks(c, fx, fy - U * 0.5, a, tBoom, 0.5, 30, ['#ffffff', '#fce4fc', '#fc9ccc', '#b454e4'], { speed: 5.6, arc: TAU, up: 0.7, size: 2.0, seed: 441 });
    if (age < 0.25) dustPuff(c, fx, fy, a, tBoom, 10, 61, 1.5, 0.42);
  }
}

/* ---------- 기만 2 · 환상술 6돌 ---------- */
function gimanHwansang6Draw(c, a, S) {
  const U = W.U, PY = W.PY;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const fc = sp(GIM_C); const fx = fc[0], fy = fc[1];
  const hits = S.tier.hits;
  const tBurst = 0.57;
  const tBloom = hits[hits.length - 1].at;
  const Rf = U * 3.5;
  // 1) 홍색 테두리 장판 (0.12 ~ tBloom+0.1)
  const aF = prog(a, 0.12, 0.20) * (1 - prog(a, tBloom - 0.01, tBloom + 0.10));
  if (aF > 0.01) {
    const kg = eout(clamp((a - 0.12) / 0.20, 0, 1));
    const Rr = Rf * (0.5 + 0.5 * kg);
    gimField(c, fx, fy, Rr, aF, a, { core: '#f8c4e4', mid: '#8a34c8', deep: '#5a1e8c', rim: GIM.orange, rimA: 0.95, rim2: '#ffd0b0', swirl: GIM.pink, spin: 2.0, swirls: 4 });
    ellipseRing(c, fx, fy, Rr, '#ffd0b0', 0.75 * aF, Math.max(1.8, U * 0.07));
  }
  drawAllDummies(c, a, S);
  // 2) 주인공
  let st = 'poised', wAng = ATK_ANG - 1.05;
  if (a < 0.08) { st = 'windup'; wAng = ATK_ANG - 1.30 + a * 3; }
  else if (a < 0.30) { st = 'windup'; wAng = ATK_ANG - 1.10; }
  else if (a < 0.60) { st = 'slash'; wAng = ATK_ANG + 0.05; }
  drawHero(c, ox, oy, { stance: st, t: a * 4.5, weapon: 'dagger', weaponAng: wAng, bladeCol: ['#f0d8ff', '#b454e4', '#6c249c'], glowCol: '#e070d0', glowK: 0.35 + 0.45 * prog(a, 0, 0.06) * (1 - prog(a, 0.5, 0.7)) });
  if (a < 0.14) starBurst(c, ox + U * 0.22, oy - U * 1.02, clamp(a / 0.14, 0, 1), U * 0.44, PAL_GIM.pink);
  const kSw = prog(a, 0.30, 0.56);
  if (kSw > 0 && kSw < 1) slashArc(c, ox + U * 0.2, oy - U * 0.55, U * 1.35, ATK_ANG, 1.15, U * 0.32, kSw, { glow: '#8a2bb8', mid: '#d264e6', core: '#fce4fc' }, 0.72);
  // 3) 거대 환영 검 강림 + 지면 균열 (tBurst ~ tBloom)
  const age = a - tBurst;
  if (age >= -0.10) {
    const stickK = prog(age, -0.10, -0.04) * (1 - prog(age, 1.36, 1.52));
    if (stickK > 0.01) {
      const kFall = clamp((age + 0.10) / 0.10, 0, 1);
      const gy = fy - U * 0.05;
      const yTop = lerp(gy - U * 11, gy, kFall * kFall);
      if (age < 0.02) lightPillar(c, fx, gy, U * 5.4, U * 0.42, 0.5 * stickK, '#fce4fc', '#b454e4');
      gimGreatBlade(c, fx, yTop, U * 4.7, stickK, a);
    }
  }
  if (age >= 0) {
    // 강림 섬광
    const pb = clamp(age / 0.24, 0, 1);
    if (pb < 1) {
      const Rb = U * 3.6 * (0.45 + 0.55 * eout(Math.min(1, pb * 2.4)));
      const g = c.createRadialGradient(fx, fy - U * 0.6, 0, fx, fy - U * 0.6, Rb);
      g.addColorStop(0, rgba('#ffffff', 0.98 * (1 - pb * 0.55)));
      g.addColorStop(0.4, rgba('#fce4fc', 0.92 * (1 - pb * 0.6)));
      g.addColorStop(0.75, rgba('#f9a3cc', 0.65 * (1 - pb)));
      g.addColorStop(1, rgba('#b454e4', 0));
      c.save(); c.fillStyle = g; c.beginPath(); c.arc(fx, fy - U * 0.6, Rb, 0, TAU); c.fill(); c.restore();
      starBurst(c, fx, fy - U * 0.8, pb, U * 2.1, PAL_GIM.pinkBig);
      FX.flashCol = '#fff0fb'; FX.flash = Math.max(FX.flash, 0.34 * (1 - pb));
    }
    // 지면 균열 (0.02 ~ 1.50)
    const kc = 1 - prog(age, 1.15, 1.50);
    if (kc > 0.01) gimCracks(c, fx, fy, U * 3.7, clamp(age / 0.22, 0, 1), 0.85 * kc, 711, 13);
    // 떨어지는 흰 단검·파편 (0.0 ~ 0.55)
    const kp = 1 - prog(age, 0.30, 0.62);
    if (kp > 0.01) {
      for (let i = 0; i < 16; i++) {
        const ang = h1(i * 2.7 + 721) * TAU;
        const rr = U * 3.4 * (0.18 + 0.74 * h1(i * 3.9 + 723));
        const px = fx + Math.cos(ang) * rr, py0 = fy + Math.sin(ang) * rr * PY;
        const kk = clamp((age - 0.03 - 0.16 * h1(i * 1.7 + 725)) / 0.20, 0, 1);
        if (kk <= 0) continue;
        const py = lerp(py0 - U * 2.6, py0 - U * 0.55, kk * kk);
        gimDagger(c, px, py, U * (0.70 + 0.34 * h1(i + 727)), Math.PI / 2 + (h1(i * 4.1 + 729) - 0.5) * 0.5, kp * (1 - prog(kk, 0.86, 1)));
      }
    }
    // 6회 타격 별 섬광
    for (let hi = 0; hi < hits.length - 1; hi++) {
      const h = hits[hi]; const ag = a - h.at;
      if (ag < 0 || ag > 0.2) continue;
      const p = clamp(ag / 0.18, 0, 1);
      for (let di = 0; di < 3; di++) {
        const ds = sp(DUM[S.skill.id][di]);
        if (p < 1) starBurst(c, ds[0], ds[1] - U * 0.8, Math.min(1, p * 1.25), U * 0.48, PAL_GIM.pink);
      }
      sparks(c, fx, fy - U * 0.5, a, h.at, 0.22, 10, ['#ffffff', '#fce4fc', '#fc9ccc'], { speed: 4.0, arc: TAU, up: 0.5, size: 1.6, seed: 741 + hi * 7 });
    }
    sparks(c, fx, fy - U * 0.6, a, tBurst, 0.5, 30, ['#ffffff', '#fce4fc', '#fc9ccc', '#b454e4'], { speed: 6.2, arc: TAU, up: 0.9, size: 2.0, seed: 731 });
    if (age < 0.3) dustPuff(c, fx, fy, a, tBurst, 12, 63, 1.6, 0.44);
  }
  // 4) 마지막 분홍 폭발 (252.8%)
  const ageB = a - tBloom;
  if (ageB >= 0) {
    const pb = clamp(ageB / 0.30, 0, 1);
    if (pb < 1) {
      const Rb = U * 4.9 * (0.45 + 0.55 * eout(Math.min(1, pb * 2.2)));
      const g = c.createRadialGradient(fx, fy - U * 0.7, 0, fx, fy - U * 0.7, Rb);
      g.addColorStop(0, rgba('#ffffff', 0.98 * (1 - pb * 0.5)));
      g.addColorStop(0.3, rgba('#fce4fc', 0.95 * (1 - pb * 0.55)));
      g.addColorStop(0.68, rgba('#f9a3cc', 0.72 * (1 - pb)));
      g.addColorStop(1, rgba('#c85aa8', 0));
      c.save(); c.fillStyle = g; c.beginPath(); c.arc(fx, fy - U * 0.7, Rb, 0, TAU); c.fill(); c.restore();
      starBurst(c, fx, fy - U * 0.7, pb, U * 2.5, PAL_GIM.pinkBig);
      FX.flashCol = '#fff0fb'; FX.flash = Math.max(FX.flash, 0.40 * (1 - pb));
    }
    smoke(c, fx, fy - U * 0.7, a, tBloom, 0.85, 18, '#f9a8d0', 1.5, 2.1, 0.5, 57, 0.52);
    // 분홍 수정 파편
    const ks = prog(ageB, 0.0, 0.08) * (1 - prog(ageB, 0.42, 0.80));
    if (ks > 0.01) {
      for (let i = 0; i < 10; i++) {
        const ang = h1(i * 3.1 + 751) * TAU;
        const rr = U * 4.2 * (0.25 + 0.62 * h1(i * 4.3 + 753)) * eout(Math.min(1, ageB / 0.30));
        const px = fx + Math.cos(ang) * rr, py = fy - U * 0.6 + Math.sin(ang) * rr * PY * 0.9 - U * 0.8 * prog(ageB, 0, 0.8);
        const sz = U * (0.20 + 0.20 * h1(i * 5.7 + 755));
        c.save(); c.translate(px, py); c.rotate(ageB * 3 + i);
        c.fillStyle = rgba('#f9b4dc', 0.80 * ks);
        c.beginPath(); c.moveTo(-sz, 0); c.lineTo(0, -sz * 0.82); c.lineTo(sz, 0); c.lineTo(0, sz * 0.82); c.closePath(); c.fill();
        c.restore();
      }
    }
    sparks(c, fx, fy - U * 0.6, a, tBloom, 0.5, 34, ['#ffffff', '#fce4fc', '#fc9ccc', '#e070c0'], { speed: 7.0, arc: TAU, up: 1.0, size: 2.2, seed: 761 });
  }
}

/* ---------- 기만 3 · 슬쩍 베기 ---------- */
function gimanSeulbeDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const d0 = sp(DUM.seulbe[0]); const dx = d0[0], dy = d0[1];
  const dcy = dy - U * 0.82;
  const tHit = S.tier.hits[0].at;
  drawAllDummies(c, a, S);
  let st = 'poised', wAng = ATK_ANG - 1.1;
  if (a < 0.10) { st = 'windup'; wAng = ATK_ANG - 1.25; }
  else if (a < 0.22) { st = 'poised'; wAng = ATK_ANG - 0.95; }
  else if (a < 0.42) { st = 'slash'; wAng = ATK_ANG + 0.12; }
  drawHero(c, ox, oy, { stance: st, t: a * 4.5, weapon: 'dagger', weaponAng: wAng, bladeCol: ['#f0d8ff', '#b454e4', '#6c249c'], glowCol: '#c86cf0', glowK: 0.3 + 0.6 * prog(a, 0.02, 0.12) * (1 - prog(a, 0.4, 0.7)) });
  const kd = prog(a, 0.04, 0.12) * (1 - prog(a, 0.70, 0.90));
  if (kd > 0.01) addGlow(c, ox + U * 0.48, oy - U * 0.78, U * (0.55 + 0.2 * Math.sin(a * 16)), GIM.violet, 0.5 * kd);
  const ks = prog(a, 0.16, 0.42);
  if (ks > 0 && ks < 1) slashArc(c, ox + U * 0.22, oy - U * 0.5, U * 0.95, ATK_ANG, 1.1, U * 0.24, ks, { glow: '#6c1cd0', mid: '#9c66d2', core: '#f3e5fe' }, 0.72);
  const age = a - tHit;
  if (age >= -0.03) {
    const k1 = prog(age, -0.03, 0.02) * (1 - prog(age, 0.10, 0.20));
    if (k1 > 0.01) gimDagger(c, dx - U * 0.12, dcy - U * 0.42 - U * 0.18 * (1 - prog(age, -0.03, 0.03)), U * 1.25, Math.PI / 2 - 0.35, k1);
  }
  if (age >= 0) {
    const p = clamp(age / 0.22, 0, 1);
    if (p < 1) {
      jeolSweep(c, dx + U * 0.05, dcy, U * 0.95, -2.55, 0.35, U * 0.34, p, { glow: '#6c1cd0', mid: '#b48ccc', core: '#ffffff' }, 0.62);
      starBurst(c, dx, dcy + U * 0.08, Math.min(1, p * 1.2), U * 0.62, PAL_GIM.starBig);
      addGlow(c, dx, dcy, U * 1.3, '#b454e4', 0.45 * (1 - p));
      FX.flashCol = '#f4e8ff'; FX.flash = Math.max(FX.flash, 0.10 * (1 - prog(age, 0, 0.10)));
    }
    const km = prog(age, 0.04, 0.12) * (1 - prog(age, 0.45, 0.72));
    if (km > 0.01) gimCrackMark(c, dx - U * 0.45, dcy - U * 0.72, U * 1.05, U * 0.55, km, a, 27);
    sparks(c, dx, dcy, a, tHit, 0.26, 12, ['#ffffff', '#f3e5fe', '#b48ccc', '#6c1cd0'], { speed: 3.6, arc: TAU, up: 0.3, size: 1.6, seed: 471 });
  }
}

/* ---------- 기만 4 · 어지럼 유발 ---------- */
function gimanEojireomDraw(c, a, S) {
  const U = W.U, PY = W.PY;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const fc = sp(GIM_C); const fx = fc[0], fy = fc[1];
  const tHit = S.tier.hits[0].at;
  const R = U * 1.78;
  drawAllDummies(c, a, S);
  let st = 'poised', wAng = ATK_ANG - 1.05;
  if (a < 0.22) { st = 'windup'; wAng = ATK_ANG - 1.30 + 0.2 * prog(a, 0, 0.22); }
  else if (a < 0.52) { st = 'slash'; wAng = ATK_ANG + 0.08; }
  drawHero(c, ox, oy, { stance: st, t: a * 4.5, weapon: 'dagger', weaponAng: wAng, bladeCol: ['#f0d8ff', '#b454e4', '#6c249c'], glowCol: '#c86cf0', glowK: 0.3 + 0.55 * prog(a, 0.02, 0.22) * (1 - prog(a, 0.5, 0.8)) });
  if (a < 0.20) starBurst(c, ox + U * 0.20, oy - U * 1.0, clamp(a / 0.2, 0, 1), U * 0.36, PAL_GIM.star);
  const ks = prog(a, 0.20, 0.52);
  if (ks > 0 && ks < 1) slashArc(c, ox + U * 0.25, oy - U * 0.55, U * 1.05, ATK_ANG, 1.35, U * 0.30, ks, { glow: '#6c249c', mid: '#b454e4', core: '#fffbf1' }, 0.70);
  const age = a - tHit;
  if (age >= 0) {
    const kIn = eout(clamp(age / 0.07, 0, 1));
    const fade = 1 - prog(age, 0.30, 0.73);
    if (fade > 0.01) {
      const Rr = R * (0.6 + 0.4 * kIn);
      gimField(c, fx, fy, Rr, fade, a, { core: '#e2b4f8', mid: '#a44cdc', deep: '#7a2bb8', rim: '#e4b0f4', swirl: '#f6dcff', spin: 4.4, swirls: 4, rimA: 0.85, rim2: '#f6dcff' });
      ellipseRing(c, fx, fy, Rr * 1.12, '#e4c8f8', 0.32 * fade, Math.max(1, U * 0.03));
    }
    for (let di = 0; di < 3; di++) {
      const ds = sp(DUM[S.skill.id][di]);
      const ps = clamp(age / 0.18, 0, 1);
      if (ps < 1) starBurst(c, ds[0], ds[1] - U * 0.8, Math.min(1, ps * 1.2), U * 0.42, PAL_GIM.starBig);
    }
    if (age < 0.2) { FX.flashCol = '#f4e4ff'; FX.flash = Math.max(FX.flash, 0.14 * (1 - age / 0.2)); }
    sparks(c, fx, fy - U * 0.45, a, tHit, 0.34, 16, ['#ffffff', '#f6dcff', '#cc84e4', '#9c3ccc'], { speed: 4.2, arc: TAU, up: 0.4, size: 1.7, seed: 491 });
  }
}

/* ---------- 기만 5 · 광기의 칼놀림 ---------- */
function gimanGwanggiDraw(c, a, S) {
  const U = W.U, PY = W.PY;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const fc = sp(GIM_C); const fx = fc[0], fy = fc[1];
  const hits = S.tier.hits;
  const R = U * 2.27;
  const aF = prog(a, 0.25, 0.31) * (1 - prog(a, 0.72, 0.90));
  if (aF > 0.01) {
    const kg = eout(clamp((a - 0.25) / 0.12, 0, 1));
    gimField(c, fx, fy, R * (0.6 + 0.4 * kg), aF, a, { core: '#d29aec', mid: '#7a3fb0', deep: '#4e2278', rim: '#cc84e4', swirl: '#e49cfc', spin: 5.6, swirls: 4 });
  }
  drawAllDummies(c, a, S);
  let st = 'poised', wAng = ATK_ANG - 1.05;
  if (a < 0.20) { st = 'windup'; wAng = ATK_ANG - 1.30 + 0.2 * prog(a, 0, 0.20); }
  else if (a < 0.48) { st = 'slash'; wAng = ATK_ANG + 0.08; }
  drawHero(c, ox, oy, { stance: st, t: a * 4.5, weapon: 'dagger', weaponAng: wAng, bladeCol: ['#f0d8ff', '#b454e4', '#6c249c'], glowCol: '#c86cf0', glowK: 0.3 + 0.55 * prog(a, 0.02, 0.2) * (1 - prog(a, 0.6, 0.85)) });
  if (a < 0.18) starBurst(c, ox + U * 0.20, oy - U * 1.0, clamp(a / 0.18, 0, 1), U * 0.36, PAL_GIM.star);
  // 회전하는 거대 환영 검 2자루
  if (aF > 0.01) {
    const rot = (a - 0.25) * 8.6;
    for (let k = 0; k < 2; k++) {
      const ang = rot + k * Math.PI;
      const bx = fx + Math.cos(ang) * U * 0.35, by = fy + Math.sin(ang) * U * 0.35 * PY;
      gimDagger(c, bx + Math.cos(ang) * U * 1.15, by + Math.sin(ang) * U * 1.15 * PY, U * 2.6, Math.atan2(Math.sin(ang) * PY, Math.cos(ang)), 0.95 * aF, { mid: '#c46cf0', deep: '#5a1e94' });
    }
  }
  for (let hi = 0; hi < hits.length; hi++) {
    const age = a - hits[hi].at;
    if (age < 0 || age > 0.2) continue;
    const p = clamp(age / 0.18, 0, 1);
    for (let di = 0; di < 3; di++) {
      const ds = sp(DUM[S.skill.id][di]);
      if (p < 1) starBurst(c, ds[0], ds[1] - U * 0.82, Math.min(1, p * 1.25), U * 0.44, PAL_GIM.star);
    }
    if (p < 1) jeolSweep(c, fx, fy - U * 0.1, U * 1.65, (hi % 2 ? -1.0 : -2.4), (hi % 2 ? 1.4 : 0.5), U * 0.34, p, { glow: '#6c249c', mid: '#cc84e4', core: '#ffffff' }, 0.62);
    sparks(c, fx, fy - U * 0.45, a, hits[hi].at, 0.2, 10, ['#ffffff', '#f0d8ff', '#cc84e4'], { speed: 3.6, arc: TAU, up: 0.3, size: 1.5, seed: 481 + hi * 9 });
  }
}

/* ---------- 기만 6 · 솟아오르는 창 ---------- */
function gimanSottaDraw(c, a, S) {
  const U = W.U, PY = W.PY;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const fc = sp(GIM_C); const fx = fc[0], fy = fc[1];
  const tHit = S.tier.hits[0].at;
  const R = U * 2.37;
  const age = a - tHit;
  const aF = prog(a, tHit, tHit + 0.07) * (1 - prog(a, 1.10, 1.42));
  if (aF > 0.01) {
    const kg = eout(clamp(age / 0.14, 0, 1));
    gimField(c, fx, fy, R * (0.62 + 0.38 * kg), aF, a, { core: '#f0c4ff', mid: '#b05ce0', deep: '#7a2bb8', rim: '#e49cfc', swirl: '#f6dcff', spin: 1.4, swirls: 2 });
  }
  drawAllDummies(c, a, S);
  let st = 'poised', wAng = ATK_ANG - 1.05;
  if (a < 0.15) { st = 'windup'; wAng = ATK_ANG - 1.30 + 0.15 * prog(a, 0, 0.15); }
  else if (a < 0.42) { st = 'slash'; wAng = ATK_ANG + 0.08; }
  drawHero(c, ox, oy, { stance: st, t: a * 4.5, weapon: 'dagger', weaponAng: wAng, bladeCol: ['#f0d8ff', '#b454e4', '#6c249c'], glowCol: '#c86cf0', glowK: 0.3 + 0.55 * prog(a, 0.02, 0.15) * (1 - prog(a, 0.42, 0.9)) });
  if (a < 0.16) starBurst(c, ox + U * 0.20, oy - U * 1.0, clamp(a / 0.16, 0, 1), U * 0.38, PAL_GIM.star);
  const ks = prog(a, 0.13, 0.42);
  if (ks > 0 && ks < 1) slashArc(c, ox + U * 0.25, oy - U * 0.55, U * 1.05, ATK_ANG, 1.2, U * 0.28, ks, { glow: '#6c249c', mid: '#b454e4', core: '#f6dcff' }, 0.70);
  if (age >= 0) {
    const kFade = 1 - prog(age, 0.42, 0.86);
    if (kFade > 0.01) {
      const N = 28;
      for (let i = 0; i < N; i++) {
        const ang = h1(i * 2.7 + 511) * TAU;
        const rr = R * (0.08 + 0.88 * Math.sqrt(h1(i * 3.9 + 513)));
        const bx = fx + Math.cos(ang) * rr, by = fy + Math.sin(ang) * rr * PY;
        const hh = U * (0.95 + 0.62 * h1(i * 5.3 + 515));
        const delay = 0.06 * h1(i * 1.7 + 517);
        const kk = clamp((age - delay) / 0.12, 0, 1);
        if (kk <= 0) continue;
        gimSpear(c, bx, by, hh * eout(kk), U * (0.26 + 0.12 * h1(i + 519)), kFade * (0.55 + 0.45 * h1(i * 2.3 + 521)), (h1(i * 7.1 + 523) - 0.5) * 0.14);
      }
    }
    const pb = clamp(age / 0.18, 0, 1);
    if (pb < 1) {
      addGlow(c, fx, fy - U * 0.4, U * 1.9 * (0.5 + 0.5 * eout(pb)), '#e9b0ff', 0.6 * (1 - pb));
      FX.flashCol = '#f6dcff'; FX.flash = Math.max(FX.flash, 0.16 * (1 - pb));
      starBurst(c, fx, fy - U * 0.5, pb, U * 1.25, PAL_GIM.starBig);
    }
    for (let di = 0; di < 3; di++) {
      const ds = sp(DUM[S.skill.id][di]);
      const ps = clamp(age / 0.2, 0, 1);
      if (ps < 1) starBurst(c, ds[0], ds[1] - U * 0.82, ps, U * 0.5, PAL_GIM.star);
    }
    sparks(c, fx, fy - U * 0.3, a, tHit, 0.4, 22, ['#ffffff', '#f6dcff', '#cc84e4'], { speed: 4.4, arc: TAU, up: 0.8, size: 1.7, seed: 531 });
  }
}

/* ---------- 기만 7 · 공간 결계 ---------- */
function gimanGyeolgyeDraw(c, a, S) {
  const U = W.U, PY = W.PY;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const fc = sp(GIM_C); const fx = fc[0], fy = fc[1];
  const hits = S.tier.hits; const tDrop = hits[0].at;
  const R = U * 4.16;
  // 1) 금빛 테두리 결계 장판
  const aF = prog(a, tDrop - 0.04, tDrop + 0.06) * (1 - prog(a, 2.95, 3.42));
  if (aF > 0.01) {
    const kg = eout(clamp((a - tDrop + 0.04) / 0.16, 0, 1));
    const Rr = R * (0.55 + 0.45 * kg);
    c.save();
    const g = c.createRadialGradient(fx, fy - Rr * PY * 0.2, Rr * 0.05, fx, fy, Rr);
    g.addColorStop(0, rgba('#b454e4', 0.55 * aF));
    g.addColorStop(0.5, rgba('#7a2bb8', 0.62 * aF));
    g.addColorStop(0.9, rgba('#5a1a90', 0.72 * aF));
    g.addColorStop(1, rgba('#3c1068', 0.80 * aF));
    c.fillStyle = g;
    c.beginPath(); c.ellipse(fx, fy, Rr, Rr * PY, 0, 0, TAU); c.fill();
    c.restore();
    gimField(c, fx, fy, Rr, aF, a, { noFill: true, noRim: true, swirl: '#e49cfc', spin: 1.1, swirls: 4 });
    ellipseRing(c, fx, fy, Rr, '#f6c88a', 0.95 * aF, Math.max(2.2, U * 0.10));
    ellipseRing(c, fx, fy, Rr * 0.985, '#fff0d0', 0.65 * aF, Math.max(1, U * 0.03));
    ellipseRing(c, fx, fy, Rr * 0.80, '#cc84e4', 0.45 * aF, Math.max(1.2, U * 0.035));
  }
  drawAllDummies(c, a, S);
  // 2) 주인공
  let st = 'poised', wAng = ATK_ANG - 1.1;
  if (a < tDrop - 0.05) { st = 'windup'; wAng = ATK_ANG - 1.3; }
  else if (a < tDrop + 0.5) { st = 'slash'; wAng = ATK_ANG + 0.1; }
  drawHero(c, ox, oy, { stance: st, t: a * 4, weapon: 'dagger', weaponAng: wAng, bladeCol: ['#f0d8ff', '#b454e4', '#6c249c'], glowCol: '#c86cf0', glowK: 0.35 + 0.35 * (1 - prog(a, 0.4, 0.9)) });
  if (a < 0.12) starBurst(c, ox + U * 0.22, oy - U * 1.02, clamp(a / 0.14, 0, 1), U * 0.4, PAL_GIM.star);
  // 3) 깃창 내리꽂기
  const age = a - tDrop;
  if (age >= -0.10) {
    const kFall = prog(age, -0.10, 0.0);
    const stickK = 1 - prog(age, 2.70, 3.05);
    if (stickK > 0.01) {
      const gy = fy - U * 0.05;
      const yTop = lerp(gy - U * 9.5, gy, kFall * kFall);
      const al = prog(age, -0.10, -0.06) * stickK;
      if (age < 0.0) lightPillar(c, fx, gy, U * 4.6, U * 0.35, 0.45 * al, '#f6dcff', '#b454e4');
      gimTrident(c, fx, yTop, U * 3.3, al, a);
    }
  }
  if (age >= 0) {
    const pb = clamp(age / 0.2, 0, 1);
    if (pb < 1) {
      const Rb = U * 2.4 * (0.5 + 0.5 * eout(pb));
      addGlow(c, fx, fy - U * 0.5, Rb * 1.6, '#f6dcff', 0.55 * (1 - pb));
      starBurst(c, fx, fy - U * 0.55, pb, U * 1.4, PAL_GIM.starBig);
      FX.flashCol = '#f6e4ff'; FX.flash = Math.max(FX.flash, 0.22 * (1 - pb));
    }
    const kc = 1 - prog(age, 1.8, 2.9);
    if (kc > 0.01) gimCracks(c, fx, fy, R * 0.98, clamp(age / 0.25, 0, 1), 0.75 * kc, 631, 12);
    for (let hi = 0; hi < hits.length; hi++) {
      const ag = a - hits[hi].at;
      if (ag < 0 || ag > 0.3) continue;
      const p = clamp(ag / 0.24, 0, 1);
      for (let di = 0; di < 3; di++) {
        const ds = sp(DUM[S.skill.id][di]);
        if (p < 1) starBurst(c, ds[0], ds[1] - U * 0.8, Math.min(1, p * 1.2), U * 0.46, PAL_GIM.star);
      }
      if (p < 1) ellipseRing(c, fx, fy, R * (0.45 + 0.55 * eout(p)), '#fff0d0', 0.7 * (1 - p), Math.max(1.6, U * 0.07 * (1 - p)));
      sparks(c, fx, fy - U * 0.4, a, hits[hi].at, 0.28, 12, ['#ffffff', '#f6dcff', '#e49cfc', '#cc84e4'], { speed: 4.2, arc: TAU, up: 0.5, size: 1.6, seed: 641 + hi * 8 });
    }
  }
}

/* ---------- 기만 8 · 간파의 눈 ---------- */
function gimanGanpaDraw(c, a, S) {
  const U = W.U;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  let st = 'poised';
  if (a < 0.4) st = 'windup';
  drawHero(c, ox, oy, { stance: st, t: a * 3.6, glowCol: '#c86cf0', glowK: 0.25 + 0.5 * prog(a, 0, 0.15) * (1 - prog(a, 0.5, 1.0)) });
  const kIn = prog(a, 0.0, 0.13);
  const kOut = 1 - prog(a, 2.55, 3.0);
  const al = kIn * kOut;
  if (al > 0.01) {
    const ex = ox + U * 0.12, ey = oy - U * 1.30;
    const kw = prog(a, 0.0, 0.22) * (1 - prog(a, 0.45, 0.8));
    if (kw > 0.01) drawVFlame(c, ox + U * 0.02, oy - U * 0.95, U * (0.55 + 0.25 * kIn), U * 0.42, a, 0.7 * kw);
    const s = U * 0.19 * (0.7 + 0.3 * eout(kIn));
    gimEye(c, ex, ey, s, al, a);
    ellipseRing(c, ox + U * 0.05, oy - U * 0.7, U * 0.9, '#cc84e4', 0.22 * al, 1.4);
  }
}

/* ---------- 기만 9 · 회전하는 칼날 (궁극기) ---------- */
function gimanKalnalDraw(c, a, S) {
  const U = W.U, PY = W.PY;
  const o0 = sp(P); const ox = o0[0], oy = o0[1];
  const hits = S.tier.hits; const t0 = hits[0].at;
  const R = U * 2.6;
  const kIn = eout(clamp((a - t0) / 0.18, 0, 1));
  const kOut = 1 - prog(a, 3.35, 3.75);
  const al = (a >= t0 ? 1 : 0) * kIn * kOut;
  const rot = -(a - t0) * 8.8;        // 영상 실측: 시계 반대 방향 초당 약 1.4바퀴(≈504°/s)
  const ry = oy - U * 0.02;
  // 1) 보라 원판·금빛 고리 — 캐릭터·허수아비 발아래(뒤 레이어)에 먼저 그린다
  if (al > 0.01) gimBladeRingBack(c, ox, ry, R * (0.72 + 0.28 * kIn), rot, al, a);
  // 2) 바깥 궤도(0.50R~0.95R)를 도는 환영 검 2자루 — 캐릭터·허수아비 뒤를 지나 몸통을 가리지 않는다
  if (al > 0.01) gimBladeRingBlades(c, ox, ry, R * (0.72 + 0.28 * kIn), rot, al, a);
  drawAllDummies(c, a, S);
  let st = 'charge', wAng = ATK_ANG - 1.2;
  if (a < t0) { st = a < t0 - 0.15 ? 'windup' : 'charge'; }
  else { st = 'spin'; wAng = ATK_ANG + 0.4; }
  drawHero(c, ox, oy, { stance: st, t: a * (a < t0 ? 4 : 6), weapon: 'dagger', weaponAng: wAng, bladeCol: ['#f0d8ff', '#b454e4', '#6c249c'], glowCol: '#c86cf0', glowK: 0.3 + 0.5 * prog(a, 0, 0.2) * (1 - prog(a, 3.3, 3.6)) });
  for (let hi = 0; hi < hits.length; hi++) {
    const age = a - hits[hi].at;
    if (age < 0 || age > 0.16) continue;
    const p = clamp(age / 0.14, 0, 1);
    for (let di = 0; di < 3; di++) {
      const ds = sp(DUM[S.skill.id][di]);
      if (p < 1) starBurst(c, ds[0], ds[1] - U * 0.85, Math.min(1, p * 1.2), U * 0.40, PAL_GIM.star);
    }
    ellipseRing(c, ox, oy, R * (0.8 + 0.25 * eout(p)), '#fff2d0', 0.55 * (1 - p), Math.max(1.3, U * 0.06 * (1 - p)));
    if (hi % 3 === 0) sparks(c, ox, oy - U * 0.4, a, hits[hi].at, 0.2, 8, ['#ffffff', '#fce4b4', '#fc9c84', '#cc84e4'], { speed: 4.8, arc: TAU, up: 0.4, size: 1.4, seed: 651 + hi * 3 });
  }
  if (a >= t0 && a < t0 + 0.2) {
    const pb = (a - t0) / 0.2;
    addGlow(c, ox, oy - U * 0.5, U * 2.4 * (0.5 + 0.5 * eout(pb)), '#ffe8b0', 0.45 * (1 - pb));
    FX.flashCol = '#fff2d0'; FX.flash = Math.max(FX.flash, 0.12 * (1 - pb));
  }
}

const DRAW = {
  /* ---------- 3회차 · 절명 일반 8종 ---------- */
  jjirgi0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const d0 = sp(DUM.jjirgi[0]); const dx = d0[0], dy = d0[1];
    const cy = dy - U * 0.85;
    const hits = S.tier.hits;
    drawAllDummies(c, a, S);
    // hero: quick in-place stab with a tiny step forward
    const kIn = prog(a, 0.06, 0.12) * (1 - prog(a, 0.26, 0.36));
    const hx = ox + (dx - ox) * 0.15 * kIn, hy = oy + (dy - oy) * 0.15 * kIn;
    let st = 'poised', wAng = ATK_ANG - 1.05;
    if (a < 0.06) { st = 'windup'; wAng = ATK_ANG - 0.85 - a * 2.0; }
    else if (a < 0.30) { st = a < 0.13 ? 'lunge' : 'slash'; wAng = ATK_ANG + 0.04; }
    drawHero(c, hx, hy, { stance: st, t: a * 4.5, weapon: 'dagger', weaponAng: wAng, glowCol: '#b490ff', glowK: 0.22 + 0.55 * prog(a, 0.0, 0.06) * (1 - prog(a, 0.32, 0.45)) });
    if (a < 0.07) addGlow(c, hx + U * 0.18, hy - U * 0.7, U * 0.55, '#c4b5fd', 0.55 * Math.sin(Math.PI * prog(a, 0.0, 0.07)));
    for (let hi = 0; hi < hits.length; hi++) {
      const h = hits[hi]; const age = a - h.at;
      if (age < 0 || age > 0.2) continue;
      const p = age / 0.2;
      const sx = hx + U * 0.12, sy = hy - U * 0.72;
      const ang = ATK_ANG + (hi ? 0.10 : -0.06);
      const ex = dx + Math.cos(ang) * U * 0.26 * (hi ? -1 : 1), ey = cy + (hi ? -U * 0.10 : U * 0.08);
      slashBeam(c, sx, sy, ex, ey, U * (hi ? 0.085 : 0.07), PAL_JEOL.thrust, Math.pow(1 - p, 1.2));
      starBurst(c, dx, cy + (hi ? -U * 0.06 : 0), Math.min(1, p * 1.15), U * (hi ? 0.9 : 0.78), PAL_JEOL.star);
      sparks(c, dx, cy, a, h.at, 0.2, hi ? 12 : 8, ['#f4ecff', '#c4b5fd', '#8f6cff'], { speed: 3.6, arc: 2.8, dir: ATK_ANG + Math.PI, up: 0.3, size: 1.8, seed: 11 + hi * 7 });
      addGlow(c, dx, cy, U * (0.8 + 0.5 * p), '#8f6cff', 0.5 * (1 - p));
    }
  },

  yeonsok0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const d0 = sp(DUM.yeonsok[0]); const dx = d0[0], dy = d0[1];
    const cy = dy - U * 0.85;
    const hits = S.tier.hits;
    drawAllDummies(c, a, S);
    const kIn = eout(prog(a, 0.0, 0.06)) * (1 - prog(a, 0.28, 0.40));
    const hx = ox + (dx - ox) * 0.24 * kIn, hy = oy + (dy - oy) * 0.24 * kIn;
    let st = 'poised', wAng = ATK_ANG - 1.05;
    if (a < 0.04) { st = 'windup'; wAng = ATK_ANG - 0.8; }
    else if (a < 0.26) { st = (a < 0.10 || (a >= 0.14 && a < 0.20)) ? 'lunge' : 'slash'; wAng = ATK_ANG + 0.03; }
    drawHero(c, hx, hy, { stance: st, t: a * 5, weapon: 'dagger', weaponAng: wAng, glowCol: '#b490ff', glowK: 0.25 + 0.6 * prog(a, 0.0, 0.05) * (1 - prog(a, 0.28, 0.4)) });
    if (a >= 0.04 && a < 0.2) {
      drawHero(c, ox + (dx - ox) * 0.13, oy + (dy - oy) * 0.13, { sil: '#8f6cff', alpha: 0.4 * (1 - prog(a, 0.06, 0.2)), stance: 'lunge', weapon: 'dagger', weaponAng: ATK_ANG, noShadow: true });
    }
    for (let hi = 0; hi < hits.length; hi++) {
      const h = hits[hi]; const age = a - h.at;
      if (age < 0 || age > 0.22) continue;
      const p = age / 0.22;
      const sx = hx + U * 0.14, sy = hy - U * 0.72;
      const ang = ATK_ANG + (hi ? 0.09 : -0.05);
      const ex = dx + Math.cos(ang) * U * 0.3 * (hi ? -1 : 1), ey = cy + (hi ? -U * 0.1 : U * 0.06);
      slashBeam(c, sx, sy, ex, ey, U * 0.075, PAL_JEOL.thrust, Math.pow(1 - p, 1.2));
      starBurst(c, dx, cy, Math.min(1, p * 1.2), U * (hi ? 1.0 : 0.78), PAL_JEOL.starBig);
      sparks(c, dx, cy, a, h.at, 0.22, hi ? 14 : 8, ['#ffffff', '#e2d4ff', '#a987ff'], { speed: 4.0, arc: 3.2, dir: ATK_ANG + Math.PI, up: 0.25, size: 1.9, seed: 21 + hi * 9 });
      addGlow(c, dx, cy, U * (0.8 + 0.6 * p), '#8f6cff', 0.55 * (1 - p));
    }
  },

  yakjeom0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const d0 = sp(DUM.yakjeom[0]); const dx = d0[0], dy = d0[1];
    const cy = dy - U * 0.85;
    const hits = S.tier.hits;
    drawAllDummies(c, a, S);
    const kAdv = prog(a, 0.16, 0.30) * (1 - prog(a, 0.50, 0.62));
    const hx = ox + (dx - ox) * 0.10 * kAdv, hy = oy + (dy - oy) * 0.10 * kAdv;
    let st = 'poised', wAng = ATK_ANG - 1.05;
    if (a < 0.26) { st = 'windup'; wAng = ATK_ANG - 1.25 + 0.5 * prog(a, 0.0, 0.26); }
    else if (a < 0.50) { st = a < 0.34 ? 'slash' : 'spin'; wAng = ATK_ANG + 0.25; }
    drawHero(c, hx, hy, { stance: st, t: a * 4.5, weapon: 'dagger', weaponAng: wAng, glowCol: '#a987ff', glowK: 0.25 + 0.75 * prog(a, 0.02, 0.26) * (1 - prog(a, 0.5, 0.62)) });
    // 0.00–0.26 charge: purple glow + gathering arcs on the blade
    const kc = prog(a, 0.02, 0.26) * (1 - prog(a, 0.26, 0.34));
    if (kc > 0) {
      const bx = hx + U * 0.05, by = hy - U * 0.72;
      addGlow(c, bx, by, U * (0.35 + 0.45 * kc), '#8f6cff', 0.6 * kc);
      c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba('#d9c8ff', 0.75 * kc); c.lineWidth = 1.6;
      for (let i = 0; i < 2; i++) {
        const r0 = U * (0.62 - 0.3 * kc) * (1 - i * 0.3), s0 = a * 14 + i * 2.4;
        c.beginPath(); c.arc(bx, by, r0, s0, s0 + 1.5); c.stroke();
      }
      c.restore();
    }
    // 1타 베기 (0.26)
    {
      const age = a - hits[0].at; const p = age / 0.22;
      if (p > 0 && p < 1) {
        slashArc(c, dx - U * 0.1, cy, U * 0.95, ATK_ANG - 0.35, 0.95, U * 0.2, p, PAL_JEOL.slash, 0.82);
        starBurst(c, dx, cy, Math.min(1, p * 1.15), U * 0.82, PAL_JEOL.star);
      }
    }
    // 2타 큰 초승달 휘두르기 (0.34)
    {
      const age = a - hits[1].at; const p = age / 0.24;
      if (p > 0 && p < 1) {
        jeolSweep(c, hx, hy - U * 0.62, U * 1.55, -2.3, -5.9, U * 0.24, Math.min(1, p * 1.6), PAL_JEOL.sweep, 0.82);
        starBurst(c, dx, cy, Math.min(1, p * 1.15), U * 0.95, PAL_JEOL.starBig);
      }
    }
    // 3타 마무리 (0.42)
    {
      const age = a - hits[2].at; const p = age / 0.22;
      if (p > 0 && p < 1) {
        const L = U * 1.25;
        for (const s of [1, -1]) slashBeam(c, dx - s * L, cy - L * 0.42 * s, dx + s * L, cy + L * 0.42 * s, U * 0.08, PAL_JEOL.thrust, Math.pow(1 - p, 1.1));
        starBurst(c, dx, cy, Math.min(1, p * 1.15), U * 1.02, PAL_JEOL.starBig);
        addGlow(c, dx, cy, U * 1.2, '#a987ff', 0.5 * (1 - p));
      }
    }
    sparks(c, dx, cy, a, 0.26, 0.4, 18, ['#f4ecff', '#c4b5fd', '#8f6cff'], { speed: 4.6, arc: 3.6, dir: ATK_ANG + Math.PI, up: 0.3, size: 2.0, seed: 31 });
  },

  samdan0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const d0 = sp(DUM.samdan[0]); const dx = d0[0], dy = d0[1];
    const cy = dy - U * 0.85;
    const hits = S.tier.hits;
    drawAllDummies(c, a, S);
    // hero: crouch windup, three thrusts with a small advance
    const kAdv = eout(prog(a, 0.12, 0.30)) * (1 - prog(a, 0.56, 0.70));
    const hx = ox + (dx - ox) * 0.22 * kAdv, hy = oy + (dy - oy) * 0.22 * kAdv;
    let st = 'poised', wAng = ATK_ANG - 1.05;
    if (a < 0.16) { st = 'charge'; wAng = ATK_ANG - 1.35; }
    else if (a < 0.56) { st = (a >= 0.48 && a < 0.52) ? 'lunge' : 'slash'; wAng = ATK_ANG + 0.02; }
    drawHero(c, hx, hy, { stance: st, t: a * 5.5, weapon: 'dagger', weaponAng: wAng, glowCol: '#c4b5fd', glowK: 0.25 + 0.65 * prog(a, 0.02, 0.16) * (1 - prog(a, 0.56, 0.66)) });
    const kg = prog(a, 0.0, 0.16) * (1 - prog(a, 0.16, 0.22));
    if (kg > 0) addGlow(c, hx - U * 0.35, hy - U * 0.55, U * (0.4 + 0.5 * kg), '#d9c8ff', 0.6 * kg);
    for (let hi = 0; hi < hits.length; hi++) {
      const h = hits[hi]; const age = a - h.at;
      const life = hi === 2 ? 0.30 : 0.12;
      if (age < 0 || age > life) continue;
      const p = age / life;
      const sx = hx + U * 0.14, sy = hy - U * 0.70;
      const ang = ATK_ANG + (hi === 1 ? 0.06 : (hi === 2 ? 0 : -0.05));
      const reach = hi === 2 ? 1.25 : 0.36;
      const ex = dx + Math.cos(ang) * U * reach, ey = cy + Math.sin(ang) * U * reach * 0.5;
      slashBeam(c, sx, sy, ex, ey, U * (hi === 2 ? 0.11 : 0.07), PAL_JEOL.thrust, Math.pow(1 - p, 1.15));
      starBurst(c, dx, cy, Math.min(1, p * 1.2), U * (hi === 2 ? 1.15 : 0.72), hi === 2 ? PAL_JEOL.starBig : PAL_JEOL.star);
      if (hi === 2) {
        FX.flash = Math.max(FX.flash, 0.22 * (1 - prog(age, 0, 0.10))); FX.flashCol = '#efe6ff';
        addGlow(c, dx, cy, U * (1.0 + 0.9 * p), '#b490ff', 0.6 * (1 - p));
      }
      sparks(c, dx, cy, a, h.at, hi === 2 ? 0.3 : 0.16, hi === 2 ? 18 : 8, ['#ffffff', '#e2d4ff', '#a987ff'], { speed: hi === 2 ? 5.2 : 3.2, arc: 2.6, dir: ATK_ANG + Math.PI, up: 0.2, size: 1.8, seed: 41 + hi * 9 });
    }
    // 0.52–0.64 lingering dark-purple needle line
    const kl = prog(a, 0.52, 0.64);
    if (kl > 0 && kl < 1) {
      c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      c.strokeStyle = rgba('#6d45d8', 0.8 * (1 - kl)); c.lineWidth = U * 0.05;
      c.beginPath(); c.moveTo(hx + U * 0.1, hy - U * 0.72); c.lineTo(dx + U * 0.75, cy - U * 0.1); c.stroke();
      c.strokeStyle = rgba('#c4a6ff', 0.6 * (1 - kl)); c.lineWidth = U * 0.02;
      c.beginPath(); c.moveTo(hx + U * 0.1, hy - U * 0.72); c.lineTo(dx + U * 0.75, cy - U * 0.1); c.stroke();
      c.restore();
    }
  },

  naeryeo0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const d0 = sp(DUM.naeryeo[0]); const dx = d0[0], dy = d0[1];
    const cy = dy - U * 0.85;
    const hit = S.tier.hits[0];
    drawAllDummies(c, a, S);
    // hero: step in, small leap, overhead downward stab
    const kStep = eout(prog(a, 0.0, 0.10)) * (1 - prog(a, 0.30, 0.46));
    const hx = ox + (dx - ox) * 0.26 * kStep, hy = oy + (dy - oy) * 0.26 * kStep;
    let st = 'leap', wAng = ATK_ANG - 1.4, air = 0;
    if (a < 0.08) { st = 'leap'; air = Math.sin(prog(a, 0.0, 0.08) * Math.PI) * U * 0.28; wAng = ATK_ANG - 1.5 + a * 4; }
    else if (a < 0.25) { st = 'slam'; wAng = ATK_ANG + 0.55; }
    else if (a < 0.34) { st = 'landing'; wAng = ATK_ANG + 0.7; }
    else { st = 'poised'; wAng = ATK_ANG - 1.05; }
    drawHero(c, hx, hy, { stance: st, air: air, t: a * 4.5, weapon: 'dagger', weaponAng: wAng, glowCol: '#b490ff', glowK: 0.3 + 0.5 * (1 - prog(a, 0.3, 0.44)) });
    // big downward crescent (0.08–0.26)
    const kc = prog(a, 0.08, 0.26);
    if (kc > 0 && kc < 1) jeolSweep(c, hx + U * 0.12, hy - U * 0.74, U * 0.95, -1.15, 2.3, U * 0.22, kc, PAL_JEOL.sweep2, 0.85);
    // hit (0.13): burst + diagonal slash through the dummy
    const age = a - hit.at; const p = age / 0.30;
    if (p > 0 && p < 1) {
      const L = U * 1.05;
      slashBeam(c, dx - L * 0.55, cy - L * 0.72, dx + L * 0.5, cy + L * 0.62, U * 0.10, PAL_JEOL.thrust, Math.pow(1 - p, 1.1));
      slashBeam(c, dx + L * 0.22, cy - L * 0.9, dx - L * 0.16, cy + L * 0.9, U * 0.05, PAL_JEOL.thrust, Math.pow(1 - p, 1.4));
      starBurst(c, dx, cy, Math.min(1, p * 1.3), U * 1.15, PAL_JEOL.starBig);
      addGlow(c, dx, cy, U * (1.0 + 0.9 * p), '#8f6cff', 0.65 * (1 - p));
      FX.flash = Math.max(FX.flash, 0.18 * (1 - prog(age, 0, 0.09))); FX.flashCol = '#efe6ff';
    }
    sparks(c, dx, cy, a, hit.at, 0.3, 18, ['#ffffff', '#e2d4ff', '#a987ff'], { speed: 4.8, arc: 3.4, dir: ATK_ANG + Math.PI, up: 0.25, size: 2.0, seed: 51 });
    dustPuff(c, hx, hy, a, 0.13, 6, 17, 0.5, 0.5);
  },

  giseup0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const d0 = sp(DUM.giseup[0]); const dx = d0[0], dy = d0[1];
    const cy = dy - U * 0.85;
    const hit = S.tier.hits[0];
    // hero reappears just in front of the dummy and STAYS there
    const t0x = lerp(ox, dx, 0.90), t0y = lerp(oy, dy, 0.90);
    drawAllDummies(c, a, S);
    // origin: vanish in purple flame, then lingering vortex portal
    if (a < 0.06) drawHero(c, ox, oy, { stance: 'vanish', t: a * 4, alpha: 1 - prog(a, 0.02, 0.06), weapon: 'dagger', weaponAng: 2.6, glowCol: '#b490ff', glowK: 0.6 });
    const kf = prog(a, 0.0, 0.20);
    if (kf > 0 && kf < 1) drawVFlame(c, ox, oy - U * 0.2, U * 2.2, U * 0.6, a, Math.sin(Math.min(1, kf) * Math.PI));
    const kp = prog(a, 0.02, 0.16) * (1 - prog(a, 0.34, 0.56));
    if (kp > 0) {
      drawVortex(c, ox, oy - U * 0.15, lerp(0.25, 0.62, eout(Math.min(1, prog(a, 0.02, 0.16)))) * U, a * 7, kp, PALV.vortex);
      ellipseRing(c, ox, oy - U * 0.05, U * (0.5 + 0.35 * kp), '#c4b5fd', 0.7 * kp, 2);
      ellipseRing(c, ox, oy - U * 0.05, U * (0.3 + 0.2 * kp), '#8f6cff', 0.5 * kp, 5);
    }
    smoke(c, ox, oy - U * 0.4, a, 0.04, 0.42, 6, '#3b2580', 0.34, 0.55, 0.5, 15, 0.5);
    // hero at the target from 0.05 on
    const kA = prog(a, 0.04, 0.12);
    if (kA > 0) {
      let st = 'poised', wAng = ATK_ANG - 1.05;
      if (a < 0.40) { st = a < 0.20 ? 'dash' : 'slash'; wAng = ATK_ANG + 0.04; }
      else if (a < 0.56) { st = 'lunge'; wAng = ATK_ANG; }
      drawHero(c, t0x, t0y, { stance: st, t: a * 5, alpha: kA, weapon: 'dagger', weaponAng: wAng, glowCol: '#c4b5fd', glowK: 0.3 + 0.6 * (1 - prog(a, 0.44, 0.66)) });
      if (a < 0.2) addGlow(c, t0x, t0y - U * 0.6, U * 0.9, '#a987ff', 0.5 * (1 - prog(a, 0.04, 0.2)));
    }
    // 0.12–0.40 rapid thrust streaks piercing straight through the dummy
    for (let k = 0; k < 6; k++) {
      const ts = 0.12 + k * 0.045; const age = a - ts;
      const life = k === 5 ? 0.3 : 0.16;
      if (age < 0 || age > life) continue;
      const p = age / life;
      const off = (k - 2.5) * U * 0.1;
      const ang = ATK_ANG + (k - 2.5) * 0.05;
      const ex = dx + Math.cos(ang) * U * 0.95, ey = cy + off + Math.sin(ang) * U * 0.55;
      slashBeam(c, t0x - U * 0.3, t0y - U * 0.62 + off * 0.5, ex, ey, U * (k === 5 ? 0.085 : 0.055), PAL_JEOL.thrust, Math.pow(1 - p, 1.2));
      if (k % 2 === 0) starBurst(c, dx + (k - 2.5) * U * 0.06, cy + off * 0.6, Math.min(1, p * 1.5), U * 0.45, PAL_JEOL.star);
    }
    // 0.40 one strike — white star + crosshair ring
    {
      const age = a - hit.at; const p = age / 0.34;
      if (p > 0 && p < 1) {
        crossFlare(c, dx, cy, U * 1.1 * eout(Math.min(1, p * 3)), '#c4a6ff', '#ffffff', 0.9 * (1 - p), ATK_ANG);
        starBurst(c, dx, cy, Math.min(1, p * 1.2), U * 1.3, PAL_JEOL.starBig);
        addGlow(c, dx, cy, U * (1.0 + 1.0 * p), '#8f6cff', 0.65 * (1 - p));
        FX.flash = Math.max(FX.flash, 0.2 * (1 - prog(age, 0, 0.1))); FX.flashCol = '#efe6ff';
        c.save(); c.globalCompositeOperation = 'lighter';
        c.strokeStyle = rgba('#d9c8ff', 0.7 * (1 - p)); c.lineWidth = 1.6;
        c.beginPath(); c.ellipse(dx, cy, U * 0.78, U * 0.78 * W.PY, 0, 0, TAU); c.stroke();
        c.restore();
      }
      sparks(c, dx, cy, a, hit.at, 0.36, 22, ['#ffffff', '#e2d4ff', '#a987ff'], { speed: 5.4, arc: 3.6, dir: ATK_ANG + Math.PI, up: 0.2, size: 2.1, seed: 71 });
    }
    smoke(c, ox, oy - U * 0.3, a, 0.3, 0.5, 5, '#3b2580', 0.3, 0.5, 0.4, 19, 0.35);
  },

  hwanyeong0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const d0 = sp(DUM.hwanyeong[0]); const dx = d0[0], dy = d0[1];
    const cy = dy - U * 0.85;
    const hits = S.tier.hits;
    drawAllDummies(c, a, S);
    // shadow silhouettes around the dummy — 0.22 → 0.95
    const ks = prog(a, 0.18, 0.30) * (1 - prog(a, 0.86, 1.02));
    if (ks > 0) {
      const sh = [
        [-0.86, 0.10, 0.66, -0.30, 1.3], [0.92, 0.06, 0.68, 0.28, 2.7], [0.56, -0.52, 0.52, 0.42, 4.1],
        [-0.58, -0.44, 0.54, -0.46, 5.3], [0.06, -0.78, 0.5, 0.04, 6.9]
      ];
      for (const s of sh) {
        const wob = Math.sin(a * 9 + s[4]) * 0.05;
        jeolShadow(c, dx + s[0] * U, dy + s[1] * U, s[2] * U * (0.85 + 0.15 * ks), s[3] + wob, ks * 0.92, a, s[4]);
      }
      smoke(c, dx, dy - U * 0.3, a, 0.2, 0.95, 8, '#2f1a6e', 0.42, 0.85, 0.25, 23, 0.4 * ks);
    }
    // hero: steps in to mid-distance, slashes, steps back at the end
    const kin = eout(prog(a, 0.0, 0.20)) * (1 - eout(prog(a, 0.96, 1.16)));
    const hx = ox + (dx - ox) * 0.42 * kin, hy = oy + (dy - oy) * 0.42 * kin;
    let st = 'dash', wAng = ATK_ANG + 0.1;
    if (a >= 0.20 && a < 0.32) { st = 'slash'; wAng = ATK_ANG - 0.35; }
    else if (a >= 0.32 && a < 0.92) { st = (Math.floor((a - 0.24) / 0.105) % 2 === 0) ? 'slash' : 'sweep'; wAng = ATK_ANG + ((a * 14) % 1) * 1.2 - 0.5; }
    else if (a >= 0.92) { st = 'poised'; wAng = ATK_ANG - 1.05; }
    drawHero(c, hx, hy, { stance: st, t: a * 5, weapon: 'dagger', weaponAng: wAng, glowCol: '#b490ff', glowK: 0.3 + 0.5 * (1 - prog(a, 0.9, 1.1)) });
    // 0.21 first cut — white-violet X flash
    {
      const age = a - 0.21; const p = age / 0.2;
      if (p > 0 && p < 1) {
        for (const s of [1, -1]) slashBeam(c, dx - s * U * 1.35, cy - U * 0.8 * s, dx + s * U * 1.35, cy + U * 0.8 * s, U * 0.11, PAL_JEOL.thrust, Math.pow(1 - p, 1.05));
        addGlow(c, dx, cy, U * 1.3, '#c4a6ff', 0.6 * (1 - p));
        starBurst(c, dx, cy, Math.min(1, p * 1.3), U * 1.05, PAL_JEOL.starBig);
      }
    }
    // 7 shadow hits at 0.24 + i*0.105
    for (let hi = 0; hi < hits.length; hi++) {
      const h = hits[hi]; const age = a - h.at; const p = age / 0.20;
      if (p > 0 && p < 1) {
        const ang = ATK_ANG + (hi % 2 ? 0.5 : -0.5) * (0.7 + 0.25 * hi);
        slashArc(c, dx, cy, U * (0.62 + 0.06 * (hi % 3)), ang, 0.9, U * 0.19, p, PAL_JEOL.slash, 0.9);
        starBurst(c, dx + (h1(hi * 3.1) - 0.5) * U * 0.4, cy + (h1(hi * 5.7) - 0.5) * U * 0.3, Math.min(1, p * 1.4), U * 0.6, PAL_JEOL.star);
        addGlow(c, dx, cy, U * 0.9, '#8f6cff', 0.4 * (1 - p));
      }
      if (age >= 0 && age < 0.10) {
        const p2 = age / 0.10; const a2 = ATK_ANG + (hi % 2 ? 0.7 : -0.7);
        slashBeam(c, dx - Math.cos(a2) * U * 0.9, cy - Math.sin(a2) * U * 0.9, dx + Math.cos(a2) * U * 0.9, cy + Math.sin(a2) * U * 0.9, U * 0.075, PAL_JEOL.thrust, Math.pow(1 - p2, 1.1));
      }
    }
    sparks(c, dx, cy, a, 0.24, 0.8, 26, ['#ffffff', '#e2d4ff', '#a987ff'], { speed: 4.2, arc: 4.4, dir: ATK_ANG + Math.PI, up: 0.2, size: 1.8, seed: 81 });
    smoke(c, dx, dy - U * 0.4, a, 0.88, 0.34, 8, '#3a1d70', 0.44, 0.7, 0.5, 29, 0.6);
    smoke(c, dx, dy - U * 0.5, a, 0.92, 0.3, 5, '#6b3fd0', 0.3, 0.55, 0.6, 37, 0.4);
    // bleeding drops (debuff) 0.94–1.20
    sparks(c, dx, cy + U * 0.1, a, 0.94, 0.26, 12, ['#e04868', '#a01a34', '#ff6a80'], { speed: 1.5, arc: 1.9, dir: Math.PI / 2, up: 0.7, grav: 1.8, size: 2.0, seed: 43 });
    if (a >= 1.0) chip(c, dx, dy + U * 0.45, '출혈 10초', '#4a1424', '#ffb8c4', prog(a, 1.0, 1.12));
  },

  simjang0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const d0 = sp(DUM.simjang[0]); const dx = d0[0], dy = d0[1];
    const cy = dy - U * 0.85;
    const hits = S.tier.hits;
    drawAllDummies(c, a, S);
    const kIn = eout(prog(a, 0.10, 0.20)) * (1 - prog(a, 0.44, 0.60));
    const hx = ox + (dx - ox) * 0.22 * kIn, hy = oy + (dy - oy) * 0.22 * kIn;
    let st = 'poised', wAng = ATK_ANG - 1.05;
    if (a < 0.10) { st = 'charge'; wAng = ATK_ANG - 1.2 + a * 2.5; }
    else if (a < 0.20) { st = 'lunge'; wAng = ATK_ANG - 0.3; }
    else if (a < 0.50) { st = a < 0.32 ? 'slash' : (a < 0.44 ? 'spin' : 'sweep'); wAng = ATK_ANG + 0.15; }
    drawHero(c, hx, hy, { stance: st, t: a * 5, weapon: 'dagger', weaponAng: wAng, glowCol: '#b490ff', glowK: 0.25 + 0.6 * prog(a, 0.02, 0.20) * (1 - prog(a, 0.5, 0.62)) });
    // 0.00–0.20 purple sword-glow ring around the hero
    const kr = prog(a, 0.0, 0.16) * (1 - prog(a, 0.16, 0.22));
    if (kr > 0) {
      c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      const rot = a * 9;
      c.strokeStyle = rgba('#a987ff', 0.8 * kr); c.lineWidth = U * 0.085;
      c.beginPath(); c.arc(hx, hy - U * 0.62, U * 0.6, rot, rot + 2.2); c.stroke();
      c.strokeStyle = rgba('#f0e6ff', 0.85 * kr); c.lineWidth = U * 0.032;
      c.beginPath(); c.arc(hx, hy - U * 0.62, U * 0.62, rot + 0.15, rot + 1.5); c.stroke();
      addGlow(c, hx, hy - U * 0.62, U * 0.8, '#8f6cff', 0.45 * kr);
      c.restore();
    }
    // 1타 (0.20) · 2타 (0.28): big white-violet crescents
    for (let hi = 0; hi < 2; hi++) {
      const h = hits[hi]; const age = a - h.at; const p = age / 0.20;
      if (p > 0 && p < 1) {
        slashArc(c, dx - U * 0.02, cy + (hi ? -U * 0.04 : 0), U * (hi ? 1.08 : 0.98), ATK_ANG + (hi ? 0.28 : -0.22), hi ? 1.0 : 0.9, U * 0.24, p, PAL_JEOL.slash, 0.86);
        starBurst(c, dx, cy, Math.min(1, p * 1.25), U * (hi ? 1.0 : 0.88), PAL_JEOL.starBig);
        addGlow(c, dx, cy, U * (0.9 + 0.6 * p), '#a987ff', 0.55 * (1 - p));
      }
    }
    // 3타 (0.38): horizontal cut across the heart + radial burst
    {
      const h = hits[2]; const age = a - h.at; const p = age / 0.24;
      if (p > 0 && p < 1) {
        const L = U * 1.25;
        slashBeam(c, dx - L, cy + U * 0.04, dx + L, cy - U * 0.04, U * 0.10, PAL_JEOL.thrust, Math.pow(1 - p, 1.05));
        starBurst(c, dx, cy, Math.min(1, p * 1.25), U * 1.22, PAL_JEOL.starBig);
        addGlow(c, dx, cy, U * (1.0 + 0.9 * p), '#8f6cff', 0.6 * (1 - p));
        FX.flash = Math.max(FX.flash, 0.16 * (1 - prog(age, 0, 0.09))); FX.flashCol = '#efe6ff';
      }
    }
    const kl = prog(a, 0.42, 0.62);
    if (kl > 0 && kl < 1) {
      c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      const L = U * 1.1;
      c.strokeStyle = rgba('#6d45d8', 0.7 * (1 - kl)); c.lineWidth = U * 0.045;
      c.beginPath(); c.moveTo(dx - L, cy + U * 0.04); c.lineTo(dx + L, cy - U * 0.04); c.stroke();
      c.strokeStyle = rgba('#d9c8ff', 0.5 * (1 - kl)); c.lineWidth = U * 0.018;
      c.beginPath(); c.moveTo(dx - L * 0.6, cy + U * 0.024); c.lineTo(dx + L * 0.6, cy - U * 0.024); c.stroke();
      c.restore();
    }
    sparks(c, dx, cy, a, 0.20, 0.42, 22, ['#ffffff', '#e2d4ff', '#a987ff'], { speed: 5.0, arc: 3.6, dir: ATK_ANG + Math.PI, up: 0.25, size: 2.0, seed: 61 });
    if (a >= 0.58) chip(c, dx, dy + U * 0.45, '경직', '#3b2a7a', '#e8dcff', prog(a, 0.58, 0.70));
  },

  eunsin0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const d0 = sp(wpt(2.6, 0)); const dx = d0[0], dy = d0[1];
    const VIO = '#b79cff';
    drawAllDummies(c, a, S);
    // 0.00–0.30 crouch stealth posture → consumed by vortex
    const k0 = 1 - prog(a, 0.16, 0.30);
    if (k0 > 0) {
      const kst = prog(a, 0.01, 0.11);
      drawHero(c, ox, oy, {
        stance: kst > 0.45 ? 'vanish' : 'stealth', t: a * 3.4, alpha: k0,
        weapon: 'dagger', weaponAng: kst > 0.45 ? 2.7 : 2.25, twin: false,
        glowCol: VIO, glowK: 0.3 + 0.4 * kst
      });
    }
    // inward spiral wrapping the body
    const ksw = prog(a, 0.03, 0.30);
    if (ksw > 0 && ksw < 1) {
      c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const rr0 = U * (0.62 - 0.40 * ksw) * (1 - i * 0.22);
        const st = a * (10 + i * 2) + i * 2.1;
        c.strokeStyle = rgba('#b79cff', (0.5 - i * 0.1) * Math.sin(ksw * Math.PI)); c.lineWidth = U * (0.06 - i * 0.012);
        c.beginPath(); c.ellipse(ox, oy - U * (0.75 - 0.2 * ksw), rr0, rr0 * 0.85, 0, st, st + 1.7); c.stroke();
      }
      c.restore();
    }
    // vortex
    const kv = prog(a, 0.02, 0.34);
    if (kv > 0 && kv < 1) {
      drawVortex(c, ox, oy - U * 0.5, lerp(0.3, 1.0, eout(kv)) * U, a * 8, Math.sin(Math.min(1, kv) * Math.PI * 0.92 + 0.14), PALV.vortex);
    }
    const kg = prog(a, 0.04, 0.30) * (1 - prog(a, 0.24, 0.36));
    if (kg > 0) drawHero(c, ox, oy, { sil: '#8f6cff', alpha: kg * 0.55, glowCol: '#a987ff', glowK: kg * 0.5, noShadow: true, stance: 'vanish', weapon: 'dagger', weaponAng: 2.6 });
    smoke(c, ox, oy - U * 0.5, a, 0.14, 0.72, 7, '#3b2580', 0.42, 0.75, 0.45, 11, 0.55);

    // 0.30–0.40 순간이동 — 달려가는 대신 허수아비 뒤로 곧장 날아가는 빛줄기
    const kd = prog(a, 0.30, 0.38);
    if (kd > 0) {
      const al = 1 - prog(a, 0.40, 0.58);
      if (al > 0) {
        const e = eout(kd);
        const hx = lerp(ox, dx, e);
        const hy = lerp(oy - U * 0.55, dy - U * 0.55, e);
        c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
        const gr = c.createLinearGradient(ox, oy - U * 0.55, hx, hy);
        gr.addColorStop(0, rgba('#8f6cff', 0)); gr.addColorStop(0.6, rgba('#c4b5fd', al * 0.7)); gr.addColorStop(1, rgba('#ffffff', al));
        c.strokeStyle = gr; c.lineWidth = U * (0.07 + 0.09 * al);
        c.beginPath(); c.moveTo(ox, oy - U * 0.55); c.lineTo(hx, hy); c.stroke();
        c.strokeStyle = rgba('#ffffff', al * 0.85); c.lineWidth = U * 0.04;
        c.beginPath(); c.moveTo(ox, oy - U * 0.55); c.lineTo(hx, hy); c.stroke();
        c.restore();
        // reappear flash right behind the dummy
        drawHero(c, dx, dy, { sil: '#e4d8ff', alpha: 0.82 * al, stance: 'dash', weapon: 'dagger', weaponAng: ATK_ANG, noShadow: true, t: a });
      }
    }
    // crisp single blade lunge slash at target
    slashArc(c, dx - U * 0.05, dy - U * 0.85, U * 1.05, ATK_ANG - 0.15, 1.05, U * 0.3, prog(a, 0.31, 0.52), PALV.slash, 0.9);
    if (a >= 0.33 && a <= 0.66) starBurst(c, dx, dy - U * 0.85, prog(a, 0.33, 0.66), U * 1.05, PALV.star);
    // dramatic landing → poised
    const ka = prog(a, 0.40, 0.52);
    if (ka > 0) {
      const land = a < 0.66;
      const glowK = 0.9 - prog(a, 0.75, 0.98) * 0.55;
      drawHero(c, dx, dy, {
        stance: land ? 'landing' : 'poised', t: a * 3.2, alpha: ka,
        weapon: 'dagger', weaponAng: land ? ATK_ANG + 0.75 : ATK_ANG - 0.05,
        glowCol: '#c9b0ff', glowK: glowK
      });
      if (land) dustPuff(c, dx, dy, a, 0.40, 6, 5, 0.5, 0.5);
      const kr = prog(a, 0.64, 1.0);
      c.save(); c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rgba('#b79cff', 0.5 * (1 - kr)); c.lineWidth = 1.5;
      c.beginPath(); c.ellipse(dx, dy, (0.5 + 0.9 * eout(kr)) * U, (0.5 + 0.9 * eout(kr)) * U * W.PY, 0, 0, TAU); c.stroke(); c.restore();
    }
    if (a >= 0.72) chip(c, dx, dy - U * 2.0, '은신 10초 · 투명', '#3b2a7a', '#e8dcff', prog(a, 0.72, 0.86));
  },

  eunsin6(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const d0 = sp(wpt(3.8, 0)); const dx = d0[0], dy = d0[1];
    const VIO = '#b79cff';
    drawAllDummies(c, a, S);
    // vanish into vertical purple flame
    const k0 = 1 - prog(a, 0.03, 0.14);
    if (k0 > 0) {
      const kst = prog(a, 0.0, 0.08);
      drawHero(c, ox, oy, { stance: kst > 0.4 ? 'vanish' : 'stealth', t: a * 3.4, alpha: k0, weapon: 'dagger', weaponAng: 2.6, glowCol: VIO, glowK: 0.35 + 0.5 * kst });
    }
    const kf = prog(a, 0.02, 0.26);
    if (kf > 0 && kf < 1) drawVFlame(c, ox, oy - U * 0.15, U * 2.4, U * 0.55, a, Math.sin(Math.min(1, kf) * Math.PI));
    // 「검은 그림자」 hooded figure lingering
    const ks = prog(a, 0.10, 1.06) * (1 - prog(a, 1.02, 1.14));
    if (ks > 0) {
      drawShadowPillar(c, ox, oy, U * 2.3, a, ks);
      addGlow(c, ox, oy - U * 0.55, U * 1.5, '#7a52e0', 0.38 * ks);
      drawBlackShadow(c, ox, oy, a, ks, U);
      c.save(); c.translate(ox, oy); c.scale(1, W.PY);
      c.strokeStyle = rgba('#a98cff', 0.8 * ks); c.lineWidth = 2.2; c.setLineDash([6, 7]); c.lineDashOffset = -a * 30;
      c.beginPath(); c.arc(0, 0, U * 0.9, 0, TAU); c.stroke(); c.setLineDash([]);
      c.restore();
      chip(c, ox, oy - U * 2.35, '「검은 그림자」 이속 +10%', '#2a1450', '#e9dcff', Math.min(1, ks * 1.4) * (1 - prog(a, 1.0, 1.1)));
    }
    // second spiral emergence
    const kv = prog(a, 1.04, 1.36);
    if (kv > 0 && kv < 1) drawVortex(c, ox, oy - U * 0.45, lerp(0.4, 1.2, eout(kv)) * U, a * 9, Math.sin(Math.min(1, kv) * Math.PI * 0.92 + 0.14), PALV.vortex);
    if (a >= 1.30 && a <= 1.54) starBurst(c, ox, oy - U * 0.6, prog(a, 1.30, 1.54), U * 1.1, PALV.star);
    // 1.34–1.46 순간이동 — 달려가는 대신 허수아비 뒤로 곧장 날아가는 빛줄기
    const kd = prog(a, 1.34, 1.46);
    if (kd > 0) {
      const al = 1 - prog(a, 1.48, 1.82);
      if (al > 0) {
        const e = eout(kd);
        const hx = lerp(ox, dx, e);
        const hy = lerp(oy - U * 0.55, dy - U * 0.55, e);
        c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
        const gr = c.createLinearGradient(ox, oy - U * 0.55, hx, hy);
        gr.addColorStop(0, rgba('#8f6cff', 0)); gr.addColorStop(0.6, rgba('#c4b5fd', al * 0.75)); gr.addColorStop(1, rgba('#ffffff', al));
        c.strokeStyle = gr; c.lineWidth = U * (0.09 + 0.11 * al);
        c.beginPath(); c.moveTo(ox, oy - U * 0.55); c.lineTo(hx, hy); c.stroke();
        c.strokeStyle = rgba('#ffffff', al * 0.9); c.lineWidth = U * 0.05;
        c.beginPath(); c.moveTo(ox, oy - U * 0.55); c.lineTo(hx, hy); c.stroke();
        c.restore();
        // reappear flash right behind the dummy
        drawHero(c, dx, dy, { sil: '#e4d8ff', alpha: 0.84 * al, stance: 'dash', weapon: 'dagger', weaponAng: ATK_ANG, noShadow: true, t: a });
      }
    }
    slashArc(c, dx - U * 0.05, dy - U * 0.85, U * 1.25, ATK_ANG - 0.15, 1.12, U * 0.36, prog(a, 1.36, 1.58), PALV.slash, 0.9);
    if (a >= 1.40 && a <= 1.76) starBurst(c, dx, dy - U * 0.85, prog(a, 1.40, 1.76), U * 1.25, PALV.star);
    const ka = prog(a, 1.48, 1.62);
    if (ka > 0) {
      const land = a < 1.74;
      const glowK = 0.95 - prog(a, 1.82, 1.98) * 0.5;
      drawHero(c, dx, dy, {
        stance: land ? 'landing' : 'poised', t: a * 3.2, alpha: ka,
        weapon: 'dagger', weaponAng: land ? ATK_ANG + 0.7 : ATK_ANG - 0.05,
        glowCol: '#c9b0ff', glowK: glowK
      });
      if (land) dustPuff(c, dx, dy, a, 1.48, 7, 9, 0.6, 0.5);
      const kr = prog(a, 1.68, 1.9);
      c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba('#b79cff', 0.5 * (1 - kr)); c.lineWidth = 1.5;
      c.beginPath(); c.ellipse(dx, dy, (0.5 + 1.0 * eout(kr)) * U, (0.5 + 1.0 * eout(kr)) * U * W.PY, 0, 0, TAU); c.stroke(); c.restore();
    }
    if (a >= 1.78) {
      chip(c, dx, dy - U * 2.0, '은신 10초', '#3b2a7a', '#e8dcff', prog(a, 1.78, 1.9));
      chip(c, dx, dy - U * 2.55, '「검은 그림자」 이속 +10%', '#2a1450', '#e2d4ff', prog(a, 1.84, 1.94));
    }
  },

  amsup0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const d0 = sp(wpt(1.7, 0)); const dx = d0[0], dy = d0[1];
    const p0 = sp(wpt(0.72, 0)); const phx = p0[0], phy = p0[1];
    drawAllDummies(c, a, S);
    if (a < 0.10) drawHero(c, ox, oy, { stance: 'stealth', t: a * 3, alpha: 1 - prog(a, 0.05, 0.10), glowCol: '#b490ff', glowK: 0.3 });
    smoke(c, ox, oy - U * 0.6, a, 0.05, 0.5, 6, '#5b2ea8', 0.36, 0.5, 0.8, 5, 0.55);
    const kp = prog(a, 0.05, 0.14) * (1 - prog(a, 0.88, 1.04));
    if (kp > 0) {
      let px = phx, py = phy, air = 0;
      const kl = prog(a, 0.14, 0.30);
      let st = 'leap';
      if (kl < 1) {
        const e = eout(kl);
        px = lerp(ox, phx, e); py = lerp(oy, phy, e); air = Math.sin(kl * Math.PI) * U * 0.55;
        st = kl > 0.55 ? 'leap' : 'stealth';
      } else {
        // airborne during 4-hit constellation burst, then descend
        const kd2 = prog(a, 0.80, 0.98);
        air = (1 - eout(kd2)) * U * 0.35;
        if (a < 0.30) st = 'leap'; else if (a < 0.80) st = 'airX'; else st = 'landCross';
      }
      const hitIdx = a >= 0.32 ? Math.min(3, Math.floor((a - 0.32) / 0.12 + 0.001)) : -1;
      const airHit = (a >= 0.30 && a < 0.80);
      if (airHit) st = (hitIdx % 2 === 0) ? 'airX' : 'airX2';
      const w1 = st === 'airX2' ? ATK_ANG + 1.15 : ATK_ANG - 0.42;
      const w2 = st === 'airX2' ? ATK_ANG - 0.42 : ATK_ANG + 1.15;
      drawHero(c, px, py, {
        stance: st, t: a * 4.2, air: air, alpha: kp * 0.92,
        ghost: true, tint: '#7a52e0', tintK: 0.86, eyeCol: '#f3e7ff',
        weapon: 'dagger', twin: true, weaponAng: w1, weaponAng2: w2,
        glowCol: '#b490ff', glowK: 0.75 * kp, shadowK: 1 - air / (U * 2.4)
      });
      addGlow(c, px, py - U * 0.55 - air, U * 1.15, '#8b5cf6', 0.35 * kp);
      // cloak swirl during leap / air
      if (airHit || (a >= 0.14 && a < 0.30)) {
        c.save(); c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 2; i++) {
          const sw = a * 12 + i * 3.1;
          c.strokeStyle = rgba('#c4a6ff', 0.45 * kp); c.lineWidth = U * 0.07;
          c.beginPath(); c.ellipse(px, py - air - U * 0.5, U * (0.55 + i * 0.22), U * (0.26 + i * 0.1), 0.3, sw, sw + 1.8); c.stroke();
        }
        c.restore();
      }
    }
    // crossing dagger slashes 0.27–0.50
    const kx = prog(a, 0.27, 0.50);
    if (kx > 0 && kx < 1) {
      const al = (1 - kx) * 0.9;
      const cx = dx, cy = dy - U * 0.85;
      for (const s of [1, -1]) {
        const len = U * 1.25 * (0.4 + 0.6 * eout(Math.min(1, kx * 2)));
        slashBeam(c, cx - s * len, cy + len * 0.55 * s, cx + s * len, cy - len * 0.55 * s, U * 0.13, PALA.slash, al);
      }
    }
    // per-hit dagger streaks at target
    for (let hi = 0; hi < 4; hi++) {
      const h = S.tier.hits[hi]; const age = a - h.at;
      if (age < 0 || age > 0.2) continue;
      const p = age / 0.2;
      const dirA = ATK_ANG + (hi % 2 ? 0.55 : -0.55) * (hi < 2 ? 1 : 2.2);
      slashArc(c, dx + (hi % 2 ? 1 : -1) * U * 0.06, dy - U * 0.85, U * 0.86, dirA, 0.85, U * 0.2, p, PALA.slash, 0.95);
    }
    if (a >= 0.31 && a <= 0.95) starBurst(c, dx, dy - U * 0.85, prog(a, 0.31, 0.95), U * 1.9, PALA.star);
    const kk = prog(a, 0.50, 0.82);
    if (kk > 0 && kk < 1) {
      const al = 1 - prog(a, 0.70, 0.86);
      const cx = dx, cy = dy - U * 0.85; const L = U * 2.3 * eout(Math.min(1, kk * 1.6));
      for (const s of [1, -1]) slashBeam(c, cx - s * L, cy - L * 0.5, cx + s * L, cy + L * 0.5, U * 0.1, PALA.x, al);
      addGlow(c, cx, cy, U * 1.1, '#c19beb', 0.55 * al);
    }
    smoke(c, dx, dy - U * 0.4, a, 0.52, 0.74, 9, '#3a1d70', 0.55, 1.25, 0.35, 21, 0.6);
    smoke(c, dx, dy - U * 0.4, a, 0.55, 0.6, 6, '#7a4bd0', 0.32, 0.9, 0.7, 27, 0.4);
    sparks(c, dx, dy - U * 0.85, a, 0.32, 0.55, 22, ['#e9d5ff', '#c4a6ff', '#ffffff'], { speed: 5.2, seed: 3, size: 2.2 });
    // return to original spot
    const kh = prog(a, 1.02, 1.16);
    if (kh > 0) drawHero(c, ox, oy, { stance: 'poised', t: a * 3, alpha: kh });
  },

  mukjikhan0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const d0 = sp(wpt(1.7, 0)); const dx = d0[0], dy = d0[1];
    drawAllDummies(c, a, S);
    const mx0 = sp(wpt(0.62, 0)); const mx = mx0[0], my = mx0[1];
    const GAUNT = '#ff7a2a';
    // 3 red speed afterimages along the lunge path
    const ktr = 1 - prog(a, 0.05, 0.34);
    if (ktr > 0) {
      for (const f of [0.24, 0.48, 0.74]) {
        const g = sp(wpt(0.62 * f, 0));
        drawHero(c, g[0], g[1], { sil: '#c23a2a', alpha: 0.42 * ktr * (1 - f * 0.4), noShadow: true, stance: 'lunge', gaunt: '#e0431f', t: a });
      }
    }
    if (a < 0.05) {
      // lunge forward
      const k = eout(prog(a, 0, 0.05));
      const h = sp(wpt(0.62 * k, 0));
      drawHero(c, h[0], h[1], { stance: 'lunge', t: a * 4, gaunt: GAUNT, glowCol: '#ff9a4a', glowK: 0.65 });
    } else if (a < 0.46) {
      const tintK = 0.9 * (1 - prog(a, 0.12, 0.46));
      let st = 'punch1';
      if (a >= 0.13 && a < 0.32) st = 'upper';
      else if (a >= 0.32) st = 'recoil';
      const sq = a >= 0.045 && a < 0.13 ? 1 - 0.05 * (1 - prog(a, 0.045, 0.13)) : 1;
      drawHero(c, mx, my, { stance: st, t: a * 4, tint: '#ff5a2a', tintK: tintK, gaunt: GAUNT, glowCol: '#ff7a3a', glowK: 0.55 + 0.45 * tintK, squash: sq });
      // boot dust at hit timing
      dustPuff(c, mx, my, a, 0.05, 5, 13, 0.45, 0.55);
      dustPuff(c, mx, my, a, 0.22, 6, 19, 0.55, 0.55);
      // gauntlet embers
      sparks(c, mx + U * 0.55, my - U * 0.48, a, 0.045, 0.3, 8, ['#fff0c8', '#ffb27a', '#ff6a2a'], { speed: 2.2, arc: 2.4, dir: -0.4, up: 0.6, size: 1.8, seed: 41 });
    } else {
      const kh = prog(a, 0.48, 0.62);
      if (kh > 0) drawHero(c, ox, oy, { stance: 'poised', t: a * 3.2, alpha: kh, glowCol: '#ff9a4a', glowK: 0.35 * (1 - prog(a, 0.6, 0.7)) });
    }
    const cy = dy - U * 0.85;
    for (let hi = 0; hi < S.tier.hits.length; hi++) {
      const h = S.tier.hits[hi];
      const age = a - h.at;
      if (age < 0 || age > 0.34) continue;
      const p = age / 0.34;
      starBurst(c, dx + (hi === 0 ? -4 : 5), cy, p, U * (0.82 + 0.13 * (hi > 0 ? 1 : 0)), PALM.burst);
      addGlow(c, dx, cy, U * (0.9 + 0.6 * p), '#ff6a2a', 0.7 * (1 - p));
      // 묵직한 주먹 실루엣: 붉은 주먹이 주인공 손끝에서 허수아비까지 날아가 꽂힌다
      {
        const kf = eout(Math.min(1, age / 0.085));
        const hsx = mx + Math.cos(ATK_ANG) * U * 0.32, hsy = my - U * 0.56 + Math.sin(ATK_ANG) * U * 0.18;
        const fxp = lerp(hsx, dx, kf), fyp = lerp(hsy, cy, kf) - Math.sin(Math.PI * kf) * U * 0.06;
        drawFistEffect(c, fxp, fyp, Math.atan2(cy - hsy, dx - hsx), U * (hi === 0 ? 0.30 : 0.35), PAL_RED.fist, 1 - prog(p, 0.55, 1));
      }
      sparks(c, dx, cy, a, h.at, 0.34, 14, ['#ffd0a0', '#ff7a2a', '#e0431f'], { speed: 5.5, dir: -0.35, arc: 2.6, size: 2.4, seed: hi * 17 + 3, up: 0.2 });
    }
    smoke(c, dx, dy - U * 0.5, a, 0.10, 0.42, 5, '#7a2a1a', 0.34, 0.5, 0.4, 31, 0.45);
    if (a >= 0.56) chip(c, ox, oy - U * 2.2, '이동 속도 +15% · 5초', '#5b2a1a', '#ffd9c7', prog(a, 0.56, 0.68));
  },

  pokju0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const c0 = sp(wpt(2.0, 0.05)); const cx0 = c0[0], cy0 = c0[1];
    const sl0 = sp(wpt(1.25, 0.05)); const sx0 = sl0[0], sy0 = sl0[1];
    const GAUNT = '#ff7a2a';
    drawAllDummies(c, a, S);
    // hero pose timeline
    const tintK = prog(a, 0.04, 0.2) * (1 - prog(a, 2.95, 3.2));
    if (a < 2.70) {
      let hx0 = ox, hy0 = oy, air = 0, st = 'charge', sq = 1;
      if (a < 0.42) {
        st = a < 0.06 ? 'boxer' : 'charge';
        sq = 1 - 0.05 * prog(a, 0.06, 0.25);
      } else if (a < 1.60) {
        st = (Math.floor((a - 0.42) / 0.13) % 2 === 0) ? 'flurryA' : 'flurryB';
        hx0 = ox + Math.cos(ATK_ANG) * U * 0.10 * (0.5 + 0.5 * Math.sin((a - 0.42) * 24));
        hy0 = oy + Math.sin(ATK_ANG) * U * 0.10 * (0.5 + 0.5 * Math.sin((a - 0.42) * 24)) * W.PY;
      } else if (a < 2.00) {
        st = 'windup'; sq = 1 - 0.05 * prog(a, 1.62, 1.95);
      } else if (a < 2.16) {
        const k = prog(a, 2.00, 2.14);
        st = 'leap'; air = Math.sin(k * Math.PI) * U * 0.72;
        hx0 = lerp(ox, sx0, eout(k)); hy0 = lerp(oy, sy0, eout(k));
      } else if (a < 2.80) {
        st = 'slam'; hx0 = sx0; hy0 = sy0;
      } else {
        st = 'poised'; hx0 = sx0; hy0 = sy0;
      }
      const fadeSlam = 1 - prog(a, 2.72, 2.90);
      drawHero(c, hx0, hy0, {
        stance: st, t: a * 5, air: air, alpha: a >= 2.70 ? fadeSlam : 1, squash: sq,
        tint: '#f2491f', tintK: tintK, gaunt: GAUNT, glowCol: '#ff7a3a', glowK: 0.55 * tintK + (a >= 0.42 && a < 1.60 ? 0.25 : 0)
      });
      if (a >= 2.16 && a < 2.8) dustPuff(c, sx0, sy0, a, 2.14, 8, 33, 0.75, 0.55);
    }
    // return to start spot after the slam
    const kback = prog(a, 2.78, 2.96);
    if (kback > 0) drawHero(c, ox, oy, { stance: 'poised', t: a * 3.2, alpha: kback, tint: '#f2491f', tintK: 0.5 * (1 - prog(a, 2.95, 3.2)), gaunt: GAUNT, glowCol: '#ff7a3a', glowK: 0.25 * kback });
    // cast flash
    const kf = prog(a, 0, 0.14);
    if (kf < 1) addGlow(c, ox, oy - U * 0.8, U * 1.3, '#ffb066', 0.7 * (1 - kf));
    // charge aura, ground ring, floating pebbles
    const kc = prog(a, 0.04, 0.42);
    if (kc > 0 && kc < 1) {
      c.save(); c.globalCompositeOperation = 'lighter';
      c.strokeStyle = rgba('#ff7a3a', 0.5 * Math.sin(kc * Math.PI)); c.lineWidth = 2;
      c.beginPath(); c.ellipse(ox, oy, U * (0.5 + 0.5 * kc), U * (0.5 + 0.5 * kc) * W.PY, 0, 0, TAU); c.stroke(); c.restore();
      sparks(c, ox, oy - U * 0.4, a, 0.05, 0.4, 16, ['#ffd27a', '#ff8a3a'], { speed: 1.2, up: 1.6, arc: 1.6, dir: -Math.PI / 2, size: 2, seed: 44 });
      drawPebbles(c, ox, oy, a, 0.06, 0.42, 16, 7);
      drawPebbles(c, ox, oy, a, 0.16, 0.42, 10, 21);
    }
    // 10 flurry punches: golden fist arcs blurring across
    for (let i = 0; i < 10; i++) {
      const h = S.tier.hits[i];
      const age = a - h.at;
      if (age < 0 || age > 0.2) continue;
      const p = age / 0.2;
      const side = (i % 2 === 0) ? 1 : -1;
      crescent(c, ox + Math.cos(ATK_ANG) * U * 0.75, oy - U * 0.55 + Math.sin(ATK_ANG) * U * 0.25, U * 1.75, ATK_ANG + side * 0.5 + (p - 0.5) * 0.45, 0.7, U * 0.34, p, PAL_CRESCENT);
      // fist blur streak
      const fhx = ox + Math.cos(ATK_ANG) * U * (0.80 + 0.35 * p), fhy = oy - U * 0.55 + Math.sin(ATK_ANG) * U * 0.4;
      c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      c.strokeStyle = rgba('#ffe9b0', 0.75 * (1 - p)); c.lineWidth = U * 0.11;
      c.beginPath(); c.moveTo(fhx - Math.cos(ATK_ANG) * U * 0.9, fhy - Math.sin(ATK_ANG) * U * 0.38); c.lineTo(fhx, fhy); c.stroke();
      c.strokeStyle = rgba('#ffffff', 0.55 * (1 - p)); c.lineWidth = U * 0.04;
      c.beginPath(); c.moveTo(fhx - Math.cos(ATK_ANG) * U * 0.8, fhy - Math.sin(ATK_ANG) * U * 0.34); c.lineTo(fhx, fhy); c.stroke();
      c.restore();
      // 주먹 실루엣: 금빛 주먹이 궤적 끝에서 허수아비로 꽂힌다
      drawFistEffect(c, fhx, fhy, ATK_ANG, U * (0.24 + 0.02 * (i % 2)), PAL_YEON.fist, 1 - prog(p, 0.55, 1));
      for (let d = 0; d < 3; d++) {
        if ((i + d) % 3 !== 0) continue;
        const ds = sp(DUM.pokju[d]);
        starBurst(c, ds[0] + (h1(i * 3 + d) - 0.5) * U * 0.3, ds[1] - U * 0.9 + (h1(i * 7 + d) - 0.5) * U * 0.3, p, U * 0.72, PALP.punch);
      }
      sparks(c, cx0, cy0 - U * 0.85, a, h.at, 0.22, 10, ['#ffe9b0', '#ffb35a', '#ffffff'], { speed: 4.0, arc: 2.0, dir: ATK_ANG, size: 2, seed: i * 13 });
      addGlow(c, cx0, cy0 - U * 0.8, U * (0.7 + 0.5 * p), '#ff9a4a', 0.45 * (1 - p));
    }
    // pause / wind-up
    if (a >= 1.58 && a < 2.12) {
      sparks(c, ox, oy - U * 0.5, a, 1.58, 0.55, 14, ['#ff8a3a', '#ffd27a', '#c0281a'], { speed: 0.9, up: 1.4, arc: 1.2, dir: -Math.PI / 2, size: 2.1, seed: 77 });
      drawPebbles(c, ox, oy, a, 1.66, 0.48, 12, 37);
      const kw = prog(a, 1.62, 2.12);
      c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba('#ff5a2a', 0.35 + 0.4 * kw); c.lineWidth = 2.5;
      const R = U * lerp(2.6, 1.0, kw);
      c.beginPath(); c.ellipse(cx0, cy0, R, R * W.PY, 0, 0, TAU); c.stroke(); c.restore();
    }
    // final blow
    const hf = S.tier.hits[10];
    const age = a - hf.at;
    if (age >= 0 && age < 1.25) {
      const p = age / 1.25;
      const coreX = cx0, coreY = cy0 - U * 0.8;
      addGlow(c, coreX, coreY, U * lerp(1.4, 4.4, eout(Math.min(1, p * 3))), '#fff2c8', 0.95 * (1 - prog(p, 0.15, 0.9)));
      addGlow(c, coreX, coreY, U * lerp(1.2, 5.4, eout(Math.min(1, p * 2.2))), '#ff7a2a', 0.85 * (1 - prog(p, 0.2, 1.0)));
      const R = U * lerp(0.6, 3.7, eout(Math.min(1, p * 2.6)));
      c.save(); c.globalCompositeOperation = 'lighter';
      const g = c.createRadialGradient(coreX, coreY, 0, coreX, coreY, R);
      g.addColorStop(0, rgba('#fffbe8', 1 - p * 0.9));
      g.addColorStop(0.35, rgba('#ffd77a', 0.9 * (1 - p * 0.8)));
      g.addColorStop(0.7, rgba('#ff8a3a', 0.65 * (1 - p * 0.85)));
      g.addColorStop(1, rgba('#c0281a', 0));
      c.fillStyle = g; c.beginPath(); c.arc(coreX, coreY, R, 0, TAU); c.fill();
      c.restore();
      // red crescent halo
      const kh = Math.min(1, p * 3);
      c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      c.strokeStyle = rgba('#ff5a2a', 0.85 * (1 - prog(p, 0.25, 0.9))); c.lineWidth = U * 0.4 * (1 - p * 0.5);
      c.beginPath(); c.arc(coreX, coreY + U * 0.2, U * lerp(1.4, 2.5, eout(kh)), Math.PI * 1.08, Math.PI * 1.92); c.stroke();
      c.strokeStyle = rgba('#ffd27a', 0.8 * (1 - prog(p, 0.2, 0.6))); c.lineWidth = U * 0.12;
      c.beginPath(); c.arc(coreX, coreY + U * 0.2, U * lerp(1.4, 2.5, eout(kh)), Math.PI * 1.12, Math.PI * 1.88); c.stroke();
      c.restore();
      // flame tongues
      const kN = Math.min(1, p * 2.5);
      for (let i = 0; i < 18; i++) {
        const fx = coreX + (h1(i * 3.1) - 0.5) * U * 4.2 * (0.5 + 0.5 * kN);
        const fh = U * (0.9 + 2.2 * h1(i * 1.7 + 4)) * (0.5 + 0.5 * kN) * (1 - prog(p, 0.3, 0.9));
        if (fh <= 0) continue;
        const fw = U * (0.18 + 0.22 * h1(i * 5.5));
        const col = ['#fff2c0', '#ffd27a', '#ff9a3a', '#e0431f'][i % 4];
        c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = (1 - prog(p, 0.35, 0.95)) * 0.9;
        const fg = c.createLinearGradient(0, coreY + U * 0.1, 0, coreY + U * 0.1 - fh);
        fg.addColorStop(0, rgba(col, 0.9)); fg.addColorStop(1, rgba(col, 0));
        c.fillStyle = fg;
        const sway = Math.sin(age * 14 + i) * fw * 0.5;
        c.beginPath(); c.moveTo(fx - fw, coreY + U * 0.15);
        c.quadraticCurveTo(fx - fw * 0.3, coreY + U * 0.15 - fh * 0.5, fx + sway, coreY + U * 0.15 - fh);
        c.quadraticCurveTo(fx + fw * 0.4, coreY + U * 0.15 - fh * 0.5, fx + fw, coreY + U * 0.15);
        c.closePath(); c.fill(); c.restore();
      }
      // rising fire pillar from the impact point
      drawFirePillar(c, cx0, cy0 + U * 0.15, U * 3.5, a * 1.25, (1 - prog(p, 0.38, 0.92)) * Math.min(1, p * 10));
      // shockwave rings
      c.save(); c.globalCompositeOperation = 'lighter';
      for (const off of [0, 0.12]) {
        const kr = prog(age, off, off + 0.6);
        if (kr > 0 && kr < 1) {
          c.strokeStyle = rgba('#ffd08a', 0.6 * (1 - kr)); c.lineWidth = 3 * (1 - kr) + 1;
          c.beginPath(); c.ellipse(cx0, cy0, U * (0.6 + 3.4 * eout(kr)), U * (0.6 + 3.4 * eout(kr)) * W.PY, 0, 0, TAU); c.stroke();
        }
      }
      c.restore();
      sparks(c, cx0, cy0 - U * 0.8, a, hf.at, 1.1, 46, ['#ffe9b0', '#ffb35a', '#ff6a2a', '#e0431f'], { speed: 6.2, arc: TAU, up: 2.2, size: 2.6, seed: 91 });
      FX.flash = Math.max(FX.flash, 0.5 * (1 - prog(age, 0, 0.16)));
      smoke(c, cx0, cy0 - U * 0.4, a, hf.at + 0.04, 1.05, 10, '#8a2a18', 0.62, 1.7, 0.5, 51, 0.55);
      smoke(c, cx0, cy0 - U * 0.4, a, hf.at + 0.06, 0.8, 8, '#ff7a3a', 0.4, 1.2, 0.9, 57, 0.4);
      const ks = prog(a, hf.at, hf.at + 0.25) * (1 - prog(a, 2.85, 3.25));
      if (ks > 0) { c.save(); c.fillStyle = rgba('#5a140c', 0.45 * ks); c.beginPath(); c.ellipse(cx0, cy0, U * 1.9, U * 1.9 * W.PY, 0, 0, TAU); c.fill(); c.restore(); }
      // drifting embers
      sparks(c, cx0, cy0 - U * 0.6, a, hf.at + 0.15, 1.0, 20, ['#ffd27a', '#ff8a3a', '#ffb347'], { speed: 1.4, arc: TAU, up: 1.8, size: 1.5, seed: 123 });
    }
    if (a >= 2.85) chip(c, ox, oy - U * 2.2, '슈퍼 아머 3.4초', '#5b2a1a', '#ffd9c7', prog(a, 2.85, 3.05));
  },

  daegum0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    drawAllDummies(c, a, S);
    const spinning = (a >= 0.05 && a < 0.42);
    // hero: carry → spin → sweeping release with step → kickback recoil → grounded stance
    let hx0 = ox, hy0 = oy, st = 'spin', swordAng = -0.5 - (a - 0.05) * 3.6, tilt = 0;
    if (a < 0.05) {
      st = 'poised'; swordAng = -1.18;
    } else if (spinning) {
      st = 'spin'; tilt = Math.sin((a - 0.05) * 22) * 0.06;
    } else if (a < 0.60) {
      const k = eout(prog(a, 0.42, 0.52));
      st = 'sweep';
      hx0 = ox + Math.cos(ATK_ANG) * U * 0.36 * k; hy0 = oy + Math.sin(ATK_ANG) * U * 0.36 * k;
      swordAng = lerp(-2.2, 0.35, eout(prog(a, 0.42, 0.58)));
      tilt = 0.06 * k;
    } else if (a < 1.0) {
      const kb = eout(prog(a, 0.60, 0.72));
      st = 'recoil';
      hx0 = ox + Math.cos(ATK_ANG) * U * 0.36 * (1 - kb); hy0 = oy + Math.sin(ATK_ANG) * U * 0.36 * (1 - kb);
      swordAng = lerp(0.35, 0.55, prog(a, 0.6, 1.0));
      tilt = -0.10 * Math.sin(prog(a, 0.60, 0.98) * Math.PI);
    } else {
      st = a < 1.16 ? 'recoil' : 'poised'; swordAng = 0.62;
    }
    drawHero(c, hx0, hy0, {
      stance: st, t: a * 4.2, tilt: tilt,
      weapon: 'greatsword', swordAng: swordAng, blade: 'gold',
      glowCol: '#ffd76a', glowK: (a > 0.03 && a < 1.0) ? 0.6 : 0.25 * (1 - prog(a, 1.0, 1.35))
    });
    if (a >= 0.42 && a < 0.74) dustPuff(c, hx0, hy0, a, 0.42, 7, 15, 0.6, 0.5);
    // spin golden arc (blade trail)
    const ks = prog(a, 0.05, 0.42);
    if (ks > 0 && a < 0.56) {
      const fade = 1 - prog(a, 0.42, 0.56);
      const lead = -2.4 + ks * 9.5;
      const R = U * 1.55;
      c.save(); c.translate(ox, oy - U * 0.15); c.scale(1, 0.62);
      c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      const layers = [[U * 0.52, '#ffb347', 0.28 * fade], [U * 0.3, '#ffd76a', 0.65 * fade], [U * 0.11, '#fff6d8', 0.95 * fade]];
      for (const L of layers) {
        c.strokeStyle = rgba(L[1], L[2]); c.lineWidth = L[0];
        c.beginPath(); c.arc(0, 0, R, lead - 1.5, lead); c.stroke();
      }
      c.restore();
    }
    // launch streak
    const kd = prog(a, 0.34, 0.48);
    if (kd > 0 && a < 0.62) {
      const al = 1 - prog(a, 0.46, 0.6);
      const d0 = sp(wpt(3.2, 0));
      const hx = lerp(ox, d0[0], eout(kd)), hy = lerp(oy - U * 0.55, d0[1] - U * 0.55, eout(kd));
      slashBeam(c, lerp(ox, hx, 0.3), lerp(oy - U * 0.55, hy, 0.3), hx, hy, U * 0.16, PALG.slash, al);
    }
    // golden blade fan
    if (a >= 0.43 && a <= 1.02) {
      drawFan(c, ox + Math.cos(ATK_ANG) * U * 0.35, oy - U * 0.65 + Math.sin(ATK_ANG) * U * 0.2, prog(a, 0.43, 1.02), PALG.fan, U, {});
    }
    sparks(c, ox + Math.cos(ATK_ANG) * U * 3.2, oy - U * 1.2, a, 0.46, 0.65, 30, ['#fff3c4', '#ffd76a', '#ffb347'], { speed: 7, dir: ATK_ANG, arc: 1.5, size: 2.4, seed: 13 });
    sparks(c, ox + Math.cos(ATK_ANG) * U * 2.2, oy - U * 0.8, a, 0.62, 1.0, 16, ['#fff3c4', '#ffd76a'], { speed: 1.3, arc: TAU, up: 1.3, size: 1.5, seed: 113 });
    smoke(c, ox + Math.cos(ATK_ANG) * U * 2.5, oy - U * 0.9, a, 0.72, 0.55, 5, '#8a6a2a', 0.4, 1.0, 0.3, 61, 0.3);
  },

  daegum6(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    drawAllDummies(c, a, S);
    const spinning = (a >= 0.05 && a < 0.46);
    let hx0 = ox, hy0 = oy, st = 'spin', swordAng = -0.5 - (a - 0.05) * 4.2, tilt = 0;
    if (a < 0.05) {
      st = 'poised'; swordAng = -1.16;
    } else if (spinning) {
      st = 'spin'; tilt = Math.sin((a - 0.05) * 22) * 0.07;
    } else if (a < 0.74) {
      // double-step flaming sweep
      const step1 = eout(prog(a, 0.46, 0.56)), step2 = eout(prog(a, 0.62, 0.74));
      const adv = 0.34 * step1 + 0.34 * step2;
      st = 'sweep';
      hx0 = ox + Math.cos(ATK_ANG) * U * adv; hy0 = oy + Math.sin(ATK_ANG) * U * adv;
      swordAng = lerp(-2.3, 0.5, eout(prog(a, 0.46, 0.72)));
      tilt = 0.08 * (step1 + step2) * 0.5 + 0.04;
    } else if (a < 1.15) {
      const kb = eout(prog(a, 0.74, 0.96));
      st = 'recoil';
      const adv = 0.68 * (1 - kb);
      hx0 = ox + Math.cos(ATK_ANG) * U * adv; hy0 = oy + Math.sin(ATK_ANG) * U * adv;
      swordAng = lerp(0.5, 0.7, prog(a, 0.74, 1.15));
      tilt = -0.15 * Math.sin(prog(a, 0.74, 1.12) * Math.PI);
    } else {
      st = a < 1.30 ? 'recoil' : 'poised'; swordAng = 0.66;
    }
    drawHero(c, hx0, hy0, {
      stance: st, t: a * 4.6, tilt: tilt,
      weapon: 'greatsword', swordAng: swordAng, blade: 'crimson',
      glowCol: '#ff8a3a', glowK: (a > 0.03 && a < 1.15) ? 0.8 : 0.3 * (1 - prog(a, 1.15, 1.75))
    });
    dustPuff(c, hx0, hy0, a, 0.46, 6, 17, 0.5, 0.55);
    dustPuff(c, hx0, hy0, a, 0.62, 7, 23, 0.65, 0.55);
    dustPuff(c, hx0, hy0, a, 0.82, 7, 29, 0.75, 0.5);
    // spinning crimson-orange ring wind-up
    const ks = prog(a, 0.05, 0.44);
    if (ks > 0) {
      const fade = 1 - prog(a, 0.46, 0.62);
      if (fade > 0) {
        const lead = -2.0 + ks * 11;
        c.save(); c.translate(ox, oy - U * 0.1); c.scale(1, 0.62);
        c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
        const R = U * (1.5 + 0.75 * eout(ks));
        const layers = [[U * 0.95, '#c0281a', 0.36 * fade], [U * 0.62, '#ff6a2a', 0.6 * fade], [U * 0.36, '#ffb347', 0.75 * fade], [U * 0.13, '#fff2c0', 0.95 * fade]];
        for (const L of layers) {
          c.strokeStyle = rgba(L[1], L[2]); c.lineWidth = L[0];
          c.beginPath(); c.arc(0, 0, R, lead - 2.3, lead); c.stroke();
        }
        c.strokeStyle = rgba('#ff8a3a', 0.25 * fade); c.lineWidth = 2;
        c.beginPath(); c.arc(0, 0, R, 0, TAU); c.stroke();
        c.restore();
      }
    }
    const kd = prog(a, 0.40, 0.54);
    if (kd > 0 && a < 0.7) {
      const al = 1 - prog(a, 0.52, 0.68);
      const d0 = sp(wpt(3.6, 0));
      const hx = lerp(ox, d0[0], eout(kd)), hy = lerp(oy - U * 0.55, d0[1] - U * 0.55, eout(kd));
      slashBeam(c, lerp(ox, hx, 0.25), lerp(oy - U * 0.55, hy, 0.25), hx, hy, U * 0.2, PALG6.slash, al);
    }
    if (a >= 0.49 && a <= 1.2) {
      const p6 = prog(a, 0.49, 1.2);
      const fx6 = ox + Math.cos(ATK_ANG) * U * 0.4, fy6 = oy - U * 0.65 + Math.sin(ATK_ANG) * U * 0.25;
      const k6e = eout(Math.min(1, p6 / 0.22)), fd6b = p6 < 0.45 ? 1 : 1 - (p6 - 0.45) / 0.55;
      // crimson flame tongues behind the blades
      for (let i = 0; i < 12; i++) {
        const aa = ATK_ANG + (h1(i * 2.7 + 5) - 0.5) * 2.0;
        const len = U * (3.0 + 5.4 * h1(i * 4.1 + 3)) * 1.28 * k6e;
        const w = U * (0.3 + 0.34 * h1(i * 6.3));
        const gr6 = c.createLinearGradient(fx6, fy6, fx6 + Math.cos(aa) * len, fy6 + Math.sin(aa) * len);
        gr6.addColorStop(0, rgba('#ff6a2a', 0.6 * fd6b)); gr6.addColorStop(0.55, rgba('#c0281a', 0.55 * fd6b)); gr6.addColorStop(1, rgba('#6a0f08', 0));
        c.fillStyle = gr6;
        const ex6 = fx6 + Math.cos(aa) * len, ey6 = fy6 + Math.sin(aa) * len;
        const nx6 = -Math.sin(aa), ny6 = Math.cos(aa);
        c.beginPath();
        c.moveTo(fx6 + nx6 * w * 0.3, fy6 + ny6 * w * 0.3);
        c.lineTo(fx6 + Math.cos(aa) * len * 0.5 + nx6 * w, fy6 + Math.sin(aa) * len * 0.5 + ny6 * w);
        c.lineTo(ex6, ey6);
        c.lineTo(fx6 + Math.cos(aa) * len * 0.5 - nx6 * w, fy6 + Math.sin(aa) * len * 0.5 - ny6 * w);
        c.closePath(); c.fill();
      }
      drawFan(c, fx6, fy6, p6, PALG6.fan, U, { len: 1.2, spread: 1.02, n: 36, minLen: 2.6, wid: 0.26, originR: 0.3 });
      // crimson crescent halo around the blast
      const kk6 = eout(Math.min(1, p6 / 0.2)), fd6 = p6 < 0.45 ? 1 : 1 - (p6 - 0.45) / 0.55;
      c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      c.strokeStyle = rgba('#ff4a1a', 0.8 * fd6); c.lineWidth = U * 0.42 * kk6;
      c.beginPath(); c.arc(fx6, fy6, U * 2.35 * kk6, -1.95, 0.5); c.stroke();
      c.strokeStyle = rgba('#ffb347', 0.75 * fd6); c.lineWidth = U * 0.14 * kk6;
      c.beginPath(); c.arc(fx6, fy6, U * 2.35 * kk6, -1.8, 0.35); c.stroke();
      for (const off of [0, 0.1]) {
        const kr = prog(a, 0.55 + off, 1.05 + off);
        if (kr > 0 && kr < 1) {
          c.strokeStyle = rgba('#ff5a2a', 0.55 * (1 - kr)); c.lineWidth = 3 * (1 - kr) + 1;
          c.beginPath(); c.ellipse(ox, oy, U * (0.8 + 4.6 * eout(kr)), U * (0.8 + 4.6 * eout(kr)) * W.PY, 0, 0, TAU); c.stroke();
        }
      }
      c.restore();
      FX.flash = Math.max(FX.flash, 0.34 * (1 - prog(a, 0.55, 0.72)));
    }
    sparks(c, ox + Math.cos(ATK_ANG) * U * 3.4, oy - U * 1.2, a, 0.52, 0.85, 42, ['#fff2c0', '#ffb347', '#ff6a2a', '#d23a1c'], { speed: 7.6, dir: ATK_ANG, arc: 1.6, size: 2.6, seed: 19 });
    // drifting crimson embers
    sparks(c, ox + Math.cos(ATK_ANG) * U * 2.2, oy - U * 0.7, a, 0.5, 1.2, 26, ['#ffd27a', '#ff8a3a', '#ff5a2a'], { speed: 1.6, arc: TAU, up: 1.5, size: 1.6, seed: 137 });
    smoke(c, ox + Math.cos(ATK_ANG) * U * 2.6, oy - U * 0.9, a, 0.78, 0.8, 9, '#7a1b0e', 0.55, 1.4, 0.45, 71, 0.55);
    smoke(c, ox + Math.cos(ATK_ANG) * U * 2.0, oy - U * 0.75, a, 0.62, 0.5, 6, '#c0281a', 0.42, 1.0, 0.8, 77, 0.4);
    const ksc = prog(a, 0.8, 1.0) * (1 - prog(a, 1.55, 1.75));
    if (ksc > 0) {
      c.save(); c.fillStyle = rgba('#5a140c', 0.38 * ksc);
      c.beginPath(); c.ellipse(ox + Math.cos(ATK_ANG) * U * 2.4, oy - U * 0.2 + Math.sin(ATK_ANG) * U * 1.2, U * 1.8, U * 0.9, 0, 0, TAU); c.fill(); c.restore();
    }
  },

  jipjung0(c, a, S) { jipjungDraw(c, a, S, false); },
  jipjung6(c, a, S) { jipjungDraw(c, a, S, true); },
  hwangcheon0(c, a, S) { hwangDraw(c, a, S, false); },
  hwangcheon6(c, a, S) { hwangDraw(c, a, S, true); },

  cheonbeol0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const C0 = sp(SMASH_C); const cx = C0[0], cy = C0[1];
    const tHit = S.tier.hits[0].at, total = S.tier.total;
    const GOLD = '#ffd76a';
    drawAllDummies(c, a, S);
    const kg = prog(a, 0.20, tHit) * (1 - prog(a, tHit, tHit + 0.5));
    if (kg > 0) {
      ellipseRing(c, cx, cy, 4.5 * U, GOLD, 0.3 * kg, 2);
      ellipseRing(c, cx, cy, 4.5 * U, '#fff3c4', 0.16 * kg, 6);
    }
    if (a < 0.12) {
      const k = prog(a, 0, 0.12);
      drawHero(c, ox, oy, { stance: k < 0.5 ? 'charge' : 'vanish', t: a * 5, tint: '#f2c14a', tintK: 0.9, glowCol: GOLD, glowK: 0.5 + 0.5 * k, weapon: 'greatsword', swordAng: -1.9, blade: 'gold', scale: 1 + 0.06 * k });
      addGlow(c, ox, oy - U * 0.8, U * (0.8 + 0.7 * k), GOLD, 0.5 * k);
      sparks(c, ox, oy - U * 0.6, a, 0, 0.3, 14, ['#fff3c4', '#ffd76a'], { speed: 1.4, up: 1.4, arc: 1.2, dir: -Math.PI / 2, size: 2, seed: 15 });
    } else if (a < 0.30) {
      const k = prog(a, 0.12, 0.30);
      const e = eout(k);
      const hx = lerp(ox, ox - U * 0.3, e), hy = lerp(oy, oy - U * 4.6, e);
      drawHero(c, hx, hy, { stance: 'leap', t: a * 6, tint: '#f2c14a', tintK: 0.9, glowCol: GOLD, glowK: 0.85, weapon: 'greatsword', swordAng: -1.5 + k * 2.6, blade: 'gold', scale: 1.05, noShadow: true });
      c.save(); c.globalCompositeOperation = 'lighter';
      const lg = c.createLinearGradient(0, oy, 0, hy);
      lg.addColorStop(0, rgba(GOLD, 0)); lg.addColorStop(1, rgba('#fff3c4', 0.8));
      c.strokeStyle = lg; c.lineWidth = U * 0.5 * (1 - k * 0.5);
      c.beginPath(); c.moveTo(ox, oy - U * 0.3); c.lineTo(hx, hy - U * 0.4); c.stroke(); c.restore();
      dustPuff(c, ox, oy, a, 0.12, 8, 11, 0.8, 0.55);
    } else if (a < tHit) {
      const k = prog(a, 0.30, tHit);
      const hx = ox - U * 0.3 + Math.sin(k * 3.1) * U * 0.25;
      const hy = oy - U * 4.6 + Math.sin(k * 3.1) * U * 0.12 + k * U * 1.2 * prog(a, 0.90, tHit);
      drawHero(c, hx, hy, { stance: 'airX', t: a * 6, tint: '#ffe6a0', tintK: 0.85, glowCol: GOLD, glowK: 0.8, weapon: 'greatsword', swordAng: -1.6 + k * 7.5, blade: 'gold', noShadow: true });
      const rotC = -2.2 + k * 7.2;
      c.save(); c.translate(hx, hy - U * 0.25); c.scale(1, 0.86);
      c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
      const RR = U * 2.25;
      for (const Lr of [[U * 0.75, '#b88b2a', 0.3], [U * 0.42, GOLD, 0.7], [U * 0.16, '#fff6d8', 0.95]]) {
        c.strokeStyle = rgba(Lr[1], Lr[2]); c.lineWidth = Lr[0];
        c.beginPath(); c.arc(0, 0, RR, rotC - 1.9, rotC); c.stroke();
      }
      c.restore();
      ellipseRing(c, hx, hy - U * 0.25, U * 1.15, GOLD, 0.55, 2.2);
      addGlow(c, hx, hy - U * 0.3, U * 1.8, GOLD, 0.4);
      sparks(c, hx, hy - U * 0.3, a, 0.30, 0.9, 26, ['#fff3c4', GOLD, '#b88b2a'], { speed: 3.2, arc: TAU, up: 0.6, size: 2.2, seed: 33 });
      if (a >= 0.94) FX.flash = Math.max(FX.flash, 0.25 * prog(a, 0.94, tHit));
    }
    const age = a - tHit;
    if (age >= 0) {
      const p = clamp(age / (total - tHit + 0.1), 0, 1);
      FX.flash = Math.max(FX.flash, 0.22 * (1 - prog(age, 0, 0.12)));
      // golden fireball dome (expands fast like the video's hit frame)
      {
        const kd = eout(Math.min(1, p * 5.5 + 0.25));
        const Rd = U * (1.1 + 2.6 * kd);
        const da = 1 - prog(p, 0.12, 0.7);
        if (da > 0) {
          c.save(); c.globalCompositeOperation = 'lighter';
          const dg = c.createRadialGradient(cx, cy - U * 0.5, 0, cx, cy - U * 0.5, Rd);
          dg.addColorStop(0, rgba('#fffbe6', 0.95 * da)); dg.addColorStop(0.35, rgba('#ffd76a', 0.85 * da));
          dg.addColorStop(0.65, rgba('#ff8a2a', 0.6 * da)); dg.addColorStop(1, rgba('#c8381a', 0));
          c.fillStyle = dg; c.beginPath(); c.arc(cx, cy - U * 0.5, Rd, 0, TAU); c.fill(); c.restore();
        }
      }
      starBurst(c, cx, cy - U * 0.3, age / 0.5, U * 2.9, PAL_CHB.big);
      addGlow(c, cx, cy - U * 0.4, U * (1.8 + 2.4 * eout(Math.min(1, p * 3))), '#fff3c4', 0.72 * (1 - prog(p, 0.1, 0.75)));
      addGlow(c, cx, cy - U * 0.4, U * (2.0 + 3.0 * eout(Math.min(1, p * 2.2))), '#ff9a2a', 0.55 * (1 - prog(p, 0.15, 0.85)));
      const kp = prog(age, 0, 0.14) * (1 - prog(age, 0.30, 0.62));
      for (let i = 0; i < 12; i++) {
        const px = cx + (h1(i * 3.7 + 5) - 0.5) * U * 6.2;
        const py = cy + (h1(i * 1.9 + 9) - 0.5) * U * 1.6;
        const h = U * (2.2 + 2.8 * h1(i * 5.1 + 2)) * (0.5 + 0.5 * kp);
        lightPillar(c, px, py, h, U * (0.10 + 0.16 * h1(i * 2.3)), kp * 0.9, '#fff8dc', '#ffb347');
      }
      jagCracks(c, cx, cy, prog(age, 0.02, 0.4), 0.9 * (1 - prog(age, 0.5, total - tHit)), 11, 5, U * 4.3, '#ffe2a0');
      for (const off of [0, 0.08, 0.16]) {
        const kr = prog(age, off, off + 0.5);
        if (kr > 0 && kr < 1) ellipseRing(c, cx, cy, U * (0.6 + 4.2 * eout(kr)), '#ffd76a', 0.6 * (1 - kr), 3 * (1 - kr) + 1);
      }
      sparks(c, cx, cy - U * 0.4, a, tHit, 0.85, 56, ['#fff8dc', '#ffd76a', '#ffb347', '#ff8a2a'], { speed: 7.4, arc: TAU, up: 2.6, size: 2.8, seed: 71 });
      smoke(c, cx, cy - U * 0.4, a, tHit + 0.02, 0.75, 12, '#8a5a1a', 0.7, 1.8, 0.55, 63, 0.5);
      smoke(c, cx, cy - U * 0.4, a, tHit + 0.04, 0.55, 9, '#ffcf6a', 0.45, 1.2, 0.9, 67, 0.4);
      drawPebbles(c, cx, cy, a, tHit, 0.7, 26, 17);
    }
  },

  ilpil0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const d0 = sp(DUM.ilpil[0]); const dx = d0[0], dy = d0[1];
    const dcy = dy - U * 0.85;
    const hits = S.tier.hits, total = S.tier.total;
    const h1t = hits[0].at, h2t = hits[1].at, h3t = hits[2].at, h4t = hits[3].at;
    const GOLD = '#ffd76a';
    drawAllDummies(c, a, S);
    const dpos = sp(wpt(1.05, 0));
    if (a < 0.20) {
      const k = prog(a, 0, 0.20);
      drawHero(c, ox, oy, { stance: k < 0.6 ? 'charge' : 'stealth', t: a * 5, glowCol: '#fff0c8', glowK: 0.7 + 0.5 * k, weapon: 'greatsword', swordAng: -1.3, blade: 'gold' });
      addGlow(c, ox, oy - U * 0.7, U * (0.7 + 0.8 * k), '#fff0c8', 0.55 * k);
      crossFlare(c, ox, oy - U * 0.6, U * (0.5 + 0.5 * k), '#ffe2a0', '#ffffff', 0.8 * Math.sin(Math.min(1, k) * Math.PI));
      sparks(c, ox, oy - U * 0.6, a, 0, 0.4, 12, ['#fff3c4', GOLD], { speed: 1.2, up: 1.3, arc: 1.2, dir: -Math.PI / 2, size: 2, seed: 19 });
    } else if (a < h2t + 0.10) {
      const k = eout(prog(a, 0.20, h1t));
      const hx = lerp(ox, dpos[0], k), hy = lerp(oy, dpos[1], k);
      const kw = prog(a, 0.21, h1t);
      if (kw > 0 && kw < 1) brushStroke(c, ox + U * 0.2, oy - U * 0.75, dx - U * 0.2, dcy, U * 0.5, kw, { glow: '#6a5a3a', mid: '#15120e', core: '#3a3226', seed: 3 }, 0.85);
      drawHero(c, hx, hy, { stance: a < h1t ? 'dash' : 'slash', t: a * 6, glowCol: GOLD, glowK: 0.5, weapon: 'greatsword', swordAng: ATK_ANG + 0.4, blade: 'gold' });
      if (a < h1t) dustPuff(c, ox, oy, a, 0.20, 6, 23, 0.5, 0.5);
    } else if (a < 1.30) {
      drawHero(c, dpos[0], dpos[1], { stance: a < h3t ? 'poised' : (a < h4t ? 'stealth' : 'slash'), t: a * 4, glowCol: GOLD, glowK: 0.3 * (1 - prog(a, 1.1, 1.3)), weapon: 'greatsword', swordAng: a < h3t ? 0.4 : -1.0, blade: 'gold' });
    } else {
      const kb = prog(a, 1.30, 1.48);
      drawHero(c, ox, oy, { stance: 'poised', t: a * 3.2, alpha: kb, glowCol: GOLD, glowK: 0.2 * (1 - prog(a, 1.5, total)) });
    }
    {
      const age = a - h1t;
      if (age >= 0 && age < 0.34) {
        const p = age / 0.34;
        crescent(c, dx, dcy, U * 1.35, ATK_ANG - 0.25, 1.15, U * 0.42, p, PAL_ILP.cres);
        crescent(c, dx, dcy, U * 1.05, ATK_ANG - 0.25, 0.95, U * 0.16, Math.min(1, p * 1.4), PAL_ILP.thin);
        crossFlare(c, dx, dcy, U * 1.15, GOLD, '#ffffff', 0.95 * (1 - p));
        starBurst(c, dx, dcy, p, U * 1.1, PAL_ILP.star);
      }
    }
    {
      const age = a - h2t;
      if (age >= 0 && age < 0.40) {
        const p = age / 0.40;
        crescent(c, dx, dcy, U * 1.15, ATK_ANG + 0.35, 0.9, U * 0.14, p, PAL_ILP.thin);
        const inkP = Math.min(1, p * 2.4);
        brushStroke(c, dx - U * 0.1, dcy - U * 0.15, dx + Math.cos(ATK_ANG) * U * 2.6, dcy + U * 0.75, U * 0.34, inkP, { glow: '#6a4a2a', mid: '#2a1c12', core: '#6a5236', seed: 7 }, 0.8 * (1 - prog(p, 0.6, 1)));
        if (age < 0.12) addGlow(c, dx, dcy, U * 1.2, '#fff3c4', 0.5 * (1 - age / 0.12));
      }
    }
    {
      const ki = prog(a, h2t + 0.05, h2t + 0.15) * (1 - prog(a, h3t - 0.10, h3t + 0.02));
      if (ki > 0) brushStroke(c, dx - U * 0.3, dcy - U * 0.25, dx + Math.cos(ATK_ANG) * U * 2.9, dcy + U * 0.85, U * 0.3, 1, { glow: '#6a4a2a', mid: '#2a1c12', core: '#4a3a26', seed: 7 }, 0.55 * ki);
    }
    {
      const age = a - h3t;
      if (age >= 0 && age < 0.52) {
        const p = age / 0.52;
        inkSplash(c, dx, dcy, p, U * 1.55, 11, 1 - prog(p, 0.45, 1));
        if (age < 0.14) {
          crossFlare(c, dx, dcy, U * 1.0, '#ffd76a', '#ffffff', 0.95 * (1 - age / 0.14), 0.3);
          starBurst(c, dx, dcy, age / 0.14, U * 0.95, PAL_ILP.star);
        }
        for (let i = 0; i < 3; i++) {
          const aa = ATK_ANG + (i - 1) * 0.5;
          brushStroke(c, dx, dcy, dx + Math.cos(aa) * U * 1.4, dcy + Math.sin(aa) * U * 1.0, U * 0.09, Math.min(1, p * 2.5), { glow: '#6a4a2a', mid: '#1a140e', core: '#2a2218', seed: i * 3 }, 0.7 * (1 - p));
        }
      }
    }
    {
      const age = a - h4t;
      if (age >= 0 && age < total - h4t + 0.05) {
        const p = age / (total - h4t + 0.05);
        const gold = p < 0.30;
        const fade = 1 - prog(p, 0.55, 1);
        for (const s of [1, -1]) {
          brushStroke(c, dx, dcy, dx + s * U * 2.4, dcy - s * U * 1.0, U * 0.55, Math.min(1, p * 3), gold ? PAL_ILP.gold : PAL_ILP.ink, (gold ? 0.9 : 0.7) * fade);
        }
        brushStroke(c, dx - U * 1.8, dcy - U * 0.6, dx + U * 1.9, dcy + U * 0.5, U * 0.3, Math.min(1, p * 3), gold ? PAL_ILP.gold : PAL_ILP.ink, (gold ? 0.8 : 0.65) * fade);
        if (gold) {
          addGlow(c, dx, dcy, U * (1.6 + 1.2 * p), '#fff3c4', 0.6 * (1 - p * 2.6));
          crossFlare(c, dx, dcy, U * 1.5, GOLD, '#ffffff', 0.95 * (1 - p * 2.2));
        }
        sparks(c, dx, dcy, a, h4t, 0.5, 26, ['#fff3c4', GOLD, '#ffb347'], { speed: 5.5, arc: TAU, up: 1.2, size: 2.4, seed: 83 });
      }
    }
  },

  jeongjojun0(c, a, S) {
    const U = W.U;
    const o0 = sp(P); const ox = o0[0], oy = o0[1];
    const kb0 = sp(wpt(-1.8, 0)); const kx = kb0[0], ky = kb0[1];
    const d0 = sp(DUM.jeongjojun[0]); const dx = d0[0], dy = d0[1];
    const dcy = dy - U * 0.85;
    const tHit = S.tier.hits[0].at, total = S.tier.total;
    const tKnock = 0.50, tShot = 0.52, tFire = 0.58;
    const G = '#7ee04a';
    drawAllDummies(c, a, S);
    const ka = prog(a, 0, 0.10) * (1 - prog(a, 0.36, 0.50));
    if (ka > 0) {
      crossFlare(c, ox, oy - U * 0.95, U * (0.9 + 0.5 * prog(a, 0, 0.20)), G, '#f2ffe0', 0.9 * ka, 0);
      addGlow(c, ox, oy - U * 0.95, U * 1.4, G, 0.5 * ka);
    }
    let hx0 = ox, hy0 = oy, st = 'charge';
    if (a < tKnock) {
      st = a < 0.18 ? 'charge' : 'windup';
    } else if (a < 1.20) {
      const k = eout(prog(a, tKnock, tKnock + 0.07));
      hx0 = lerp(ox, kx, k); hy0 = lerp(oy, ky, k);
      st = a < tShot ? 'windup' : (a < 0.78 ? 'recoil' : 'poised');
    } else {
      const k = eout(prog(a, 1.20, 1.42));
      hx0 = lerp(kx, ox, k); hy0 = lerp(ky, oy, k); st = 'poised';
    }
    drawHero(c, hx0, hy0, { stance: st, t: a * 4, glowCol: G, glowK: (a < tShot ? 0.7 : 0.35) * (1 - prog(a, 0.7, 1.3)), tint: '#bfe8a0', tintK: 0.35 * (a < 0.25 ? 1 : 0) });
    const kbow = prog(a, 0.16, 0.30) * (1 - prog(a, tShot + 0.02, tShot + 0.14));
    if (kbow > 0) {
      const kk = eout(prog(a, tKnock, tKnock + 0.07));
      const bx = lerp(ox, kx, kk) + Math.cos(ATK_ANG) * U * 0.62;
      const by = lerp(oy, ky, kk) - U * 0.72 + Math.sin(ATK_ANG) * U * 0.3;
      drawCrossbow(c, bx, by, ATK_ANG, U * 0.95 * eout(prog(a, 0.16, 0.34)), kbow);
    }
    const kc = prog(a, 0.22, tShot);
    if (kc > 0 && a < tShot) {
      const kk = eout(prog(a, tKnock, tKnock + 0.07));
      const ccx = lerp(ox, kx, kk) + Math.cos(ATK_ANG) * U * 0.8;
      const ccy = lerp(oy, ky, kk) - U * 0.75 + Math.sin(ATK_ANG) * U * 0.25;
      addGlow(c, ccx, ccy, U * (0.3 + 0.6 * kc), G, 0.75 * kc);
      ellipseRing(c, ccx, ccy, U * (0.9 - 0.5 * kc), '#b7f07a', 0.5 * kc, 1.6);
      sparks(c, ccx, ccy, a, 0.22, tShot - 0.2, 16, ['#e6ffd0', G, '#b7f07a'], { speed: 1.4, arc: TAU, size: 1.8, seed: 29 });
    }
    const kf = prog(a, tShot, tShot + 0.03) * (1 - prog(a, tShot + 0.03, tShot + 0.16));
    if (kf > 0) {
      const fx0 = kx + Math.cos(ATK_ANG) * U * 0.85, fy0 = ky - U * 0.78 + Math.sin(ATK_ANG) * U * 0.3;
      crossFlare(c, fx0, fy0, U * 1.6, G, '#f2ffe0', kf, ATK_ANG);
      addGlow(c, fx0, fy0, U * 1.8, G, 0.7 * kf);
      FX.flash = Math.max(FX.flash, 0.16 * kf);
      dustPuff(c, kx, ky, a, tKnock, 6, 41, 0.5, 0.5);
    }
    const ktr = prog(a, tFire, tHit);
    const trailFade = 1 - prog(a, 1.20, total);
    if (a >= tFire && trailFade > 0) {
      const sx = kx + Math.cos(ATK_ANG) * U * 0.85, sy = ky - U * 0.78 + Math.sin(ATK_ANG) * U * 0.3;
      const ex = lerp(sx, dx, eout(ktr)), ey = lerp(sy, dcy, eout(ktr));
      slashBeam(c, sx, sy, ex, ey, U * 0.15, PAL_JEONG.beam, 0.85 * trailFade);
      if (ktr < 1) {
        addGlow(c, ex, ey, U * 0.7, G, 0.9);
        starBurst(c, ex, ey, 0.15, U * 0.45, PAL_JEONG.spark);
      } else {
        c.save(); c.globalCompositeOperation = 'lighter';
        const g = c.createLinearGradient(sx, sy, dx, dcy);
        g.addColorStop(0, rgba(G, 0)); g.addColorStop(0.5, rgba(G, 0.5 * trailFade)); g.addColorStop(1, rgba('#f2ffe0', 0.65 * trailFade));
        c.strokeStyle = g; c.lineWidth = U * 0.10 * (0.6 + 0.4 * trailFade);
        c.beginPath(); c.moveTo(lerp(sx, dx, 0.3), lerp(sy, dcy, 0.3)); c.lineTo(dx, dcy); c.stroke(); c.restore();
      }
    }
    const age = a - tHit;
    if (age >= 0) {
      const p = clamp(age / (total - tHit + 0.1), 0, 1);
      FX.flash = Math.max(FX.flash, 0.17 * (1 - prog(age, 0, 0.10)));
      starBurst(c, dx, dcy, age / 0.45, U * 1.9, PAL_JEONG.burst);
      addGlow(c, dx, dcy, U * (1.4 + 2.2 * eout(Math.min(1, p * 3))), G, 0.85 * (1 - prog(p, 0.15, 0.8)));
      const kr = prog(age, 0.02, 0.30) * (1 - prog(age, 0.34, 0.72));
      if (kr > 0) {
        c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
        for (let i = 0; i < 2; i++) {
          const s = i ? 1 : -1;
          c.strokeStyle = rgba('#c9f79a', 0.85 * kr); c.lineWidth = U * 0.10;
          c.beginPath(); c.moveTo(dx + s * U * 0.1, dcy + U * 0.15); c.quadraticCurveTo(dx + s * U * 0.55, dcy - U * 0.5, dx + s * U * 1.15, dcy - U * 1.1); c.stroke();
          c.lineWidth = U * 0.07;
          c.beginPath(); c.moveTo(dx + s * U * 0.5, dcy - U * 0.42); c.lineTo(dx + s * U * 0.95, dcy - U * 0.42); c.stroke();
          c.beginPath(); c.moveTo(dx + s * U * 0.78, dcy - U * 0.72); c.lineTo(dx + s * U * 1.25, dcy - U * 0.7); c.stroke();
        }
        c.restore();
      }
      for (const off of [0, 0.08]) {
        const kq = prog(age, off, off + 0.45);
        if (kq > 0 && kq < 1) ellipseRing(c, dx, dy, U * (0.4 + 1.9 * eout(kq)), G, 0.55 * (1 - kq), 2.5 * (1 - kq) + 1);
      }
      sparks(c, dx, dcy, a, tHit, 0.7, 34, ['#f2ffe0', '#b7f07a', G, '#3aa02a'], { speed: 5.4, arc: TAU, up: 1.4, size: 2.2, seed: 47 });
      smoke(c, dx, dcy, a, tHit + 0.05, 0.8, 10, '#3a7a2a', 0.55, 1.25, 0.5, 53, 0.45);
    }
  },

  /* ---------- 4회차 · 연타 신규 5종 (6영상) ---------- */
  nanta0(c, a, S) { nantaDraw(c, a, S); },
  nanta6(c, a, S) { nanta6Draw(c, a, S); },
  jumeok0(c, a, S) { jumeokDraw(c, a, S); },
  hwidul0(c, a, S) { hwidulDraw(c, a, S); },
  yeonswae0(c, a, S) { yeonswaeDraw(c, a, S); },
  hoejeon0(c, a, S) { hoejeonDraw(c, a, S); },

  /* ---------- 5회차 · 척살 신규 6종 (8영상) ---------- */
  mokyeong0(c, a, S) { mokyeongDraw(c, a, S, false); },
  mokyeong6(c, a, S) { mokyeongDraw(c, a, S, true); },
  yongsa0(c, a, S) { yongsaDraw(c, a, S, false); },
  yongsa6(c, a, S) { yongsaDraw(c, a, S, true); },
  meokbegi0(c, a, S) { meokbegiDraw(c, a, S); },
  sammuk0(c, a, S) { sammukDraw(c, a, S); },
  musubul0(c, a, S) { musubulDraw(c, a, S); },
  pilryeok0(c, a, S) { pilryeokDraw(c, a, S); },

  /* ---------- 6회차 · 저격 신규 10종 (11영상) ---------- */
  ggul0(c, a, S) { ggulDraw(c, a, S, false); },
  ggul6(c, a, S) { ggulDraw(c, a, S, true); },
  sagyek0(c, a, S) { sagyekDraw(c, a, S); },
  ijung0(c, a, S) { ijungDraw(c, a, S); },
  bandong0(c, a, S) { bandongDraw(c, a, S); },
  milcheo0(c, a, S) { milcheoDraw(c, a, S); },
  soenoe0(c, a, S) { soenoeDraw(c, a, S); },
  jipsagyeok0(c, a, S) { jipsagyeokDraw(c, a, S); },
  sswaegi0(c, a, S) { sswaegiDraw(c, a, S); },
  iljeom0(c, a, S) { iljeomDraw(c, a, S); },
  pokbal0(c, a, S) { pokbalDraw(c, a, S); },

  /* ---------- 7회차 · 강인 신규 8종 (8영상) ---------- */
  chigi0(c, a, S) { ganginChigiDraw(c, a, S); },
  milgi0(c, a, S) { ganginMilgiDraw(c, a, S); },
  chongpa0(c, a, S) { ganginChongpaDraw(c, a, S); },
  uiji0(c, a, S) { ganginUijiDraw(c, a, S); },
  tuham0(c, a, S) { ganginHamseongDraw(c, a, S, false); },
  tuham60(c, a, S) { ganginHamseongDraw(c, a, S, true); },
  paene0(c, a, S) { ganginPaeneDraw(c, a, S); },
  panak0(c, a, S) { ganginPanakDraw(c, a, S); },

  /* ---------- 8회차 · 기만 신규 9종 (9영상) ---------- */
  hwansang0(c, a, S) { gimanHwansangDraw(c, a, S); },
  hwansang60(c, a, S) { gimanHwansang6Draw(c, a, S); },
  seulbe0(c, a, S) { gimanSeulbeDraw(c, a, S); },
  eojireom0(c, a, S) { gimanEojireomDraw(c, a, S); },
  gwanggi0(c, a, S) { gimanGwanggiDraw(c, a, S); },
  sotta0(c, a, S) { gimanSottaDraw(c, a, S); },
  gyeolgye0(c, a, S) { gimanGyeolgyeDraw(c, a, S); },
  ganpa0(c, a, S) { gimanGanpaDraw(c, a, S); },
  kalnal0(c, a, S) { gimanKalnalDraw(c, a, S); }
};

  /* ======================= 공개 API ======================= */
  window.YM_DOSUL_VFX = {
    ok: true,
    ui2: ui2on,
    ids: function () { if (!VFX_IDS) { VFX_IDS = Object.keys(VFX_MAP).map(Number); } return VFX_IDS.slice(); },
    has: function (id) { return ui2on() && vfxHas(Number(id)); },
    draw: vfxDraw,
    meta: function (id, six) { return vfxMeta(Number(id), !!six); },
    _err: function () { return { n: VFX_ERR.n, last: VFX_ERR.last, id: VFX_ERR.id }; },
    _map: function () { return JSON.parse(JSON.stringify(VFX_MAP)); },
    _drawKeys: function () { return Object.keys(DRAW); }
  };
})();

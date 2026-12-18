/* 연단 성장 — 클라이언트 원본 표(fbdataalchemygrowth·growthtier·growthnode)에서 확인한 뼈대입니다.
   확인된 것: 연단 성장 탭 3종(공격·방어·유틸), 성장 단계 1~30.
   아직 확인 못 한 것: 단계별 능력치·재료 이름·엽전 값 → 화면에서 「미확인」으로 표시합니다. */
(function () {
  var steps = [];
  for (var i = 1; i <= 30; i += 1) { steps.push({ n: i }); }
  window.YM_YEONDAN = {
    tabs: ['공격', '방어', '유틸'],
    steps: steps,
    verified: { stepCount: 30, tabs: 3 },
    note: '단계별 능력치·재료·엽전은 원본 표와 대조 중입니다.'
  };
})();

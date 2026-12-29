/* real-info · 장소 상세 보조 동작 (M25)
   - 근거·출처 목록(장문)은 모바일에서 기본 접힘(<details> 기본 닫힘).
   - 데스크톱(641px 이상)에서는 처음부터 펼쳐 둔다 — 확인일은 접힘과 무관하게 위 섹션에 바로 노출된다.
   - 텍스트를 새로 만들지 않고, HTML 문자열을 주입하지 않는다. */
(function () {
  'use strict';

  var details = document.getElementById('evidence-details');
  if (!details) return;
  try {
    if (window.matchMedia && window.matchMedia('(min-width: 641px)').matches) {
      details.open = true;
    }
  } catch (e) { /* noop */ }
})();

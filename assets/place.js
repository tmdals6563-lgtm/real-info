/* real-info · 장소 상세 보조 동작 (M25 · M27)
   - M27: 상세로 들어오기 전 목록 화면의 스냅샷(sessionStorage)이 있거나 같은 출처에서 왔으면
     뒤로가기 링크가 history.back() 으로 보던 자리로 돌아간다. 아니면 원래 지역 주소로 이동한다.
   - 근거·출처 목록(장문)은 모바일에서 기본 접힘(<details> 기본 닫힘).
   - 데스크톱(641px 이상)에서는 처음부터 펼쳐 둔다 — 확인일은 접힘과 무관하게 위 섹션에 바로 노출된다.
   - 텍스트를 새로 만들지 않고, HTML 문자열을 주입하지 않는다. */
(function () {
  'use strict';

  var SNAP_KEY = 'realinfo.list.snapshot.v1';
  var back = document.getElementById('place-back-link') || document.querySelector('.place-nav .back-link');
  if (back) {
    back.addEventListener('click', function (ev) {
      var sameOriginRef = false;
      try {
        if (document.referrer) sameOriginRef = (new URL(document.referrer)).origin === window.location.origin;
      } catch (e) { sameOriginRef = false; }
      var hasSnap = false;
      try { hasSnap = !!window.sessionStorage.getItem(SNAP_KEY); } catch (e) { hasSnap = false; }
      if ((sameOriginRef || hasSnap) && window.history && window.history.length > 1) {
        ev.preventDefault();
        window.history.back();
      }
    });
  }

  var details = document.getElementById('evidence-details');
  if (!details) return;
  try {
    if (window.matchMedia && window.matchMedia('(min-width: 641px)').matches) {
      details.open = true;
    }
  } catch (e) { /* noop */ }
})();

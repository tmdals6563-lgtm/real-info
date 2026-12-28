/* real-info M15 — 푸터 브랜드 텍스트 5연속 탭(3초 안) 숨은 관리자 진입
   - 일반 방문자에게는 그냥 평범한 푸터 텍스트(.foot-brand)다: 링크·버튼·툴팁·포인터 표시·시각적 힌트 없음.
   - 자신이 내려받은 자산 경로(foot-tap.js)에서 base 를 계산해 <base>/admin/ 으로 이동한다.
   - 클릭/탭 이벤트만 사용하고, 3초 창을 벗어난 탭은 버린다. */
(function () {
  'use strict';

  var TAPS_REQUIRED = 5;
  var TAP_WINDOW_MS = 3000;
  var ASSET_RE = /^(https?:\/\/[^\/]+)?(.*\/)assets\/foot-tap\.js(?:[?#].*)?$/;

  function resolveAdminUrl() {
    var script = document.currentScript || document.querySelector('script[src*="/assets/foot-tap.js"]');
    var src = script && script.src ? String(script.src) : '';
    var m = ASSET_RE.exec(src);
    var base = m && m[2] ? m[2] : '/real-info/';
    return base + 'admin/';
  }

  function init() {
    var brand = document.querySelector('.site-footer .foot-brand');
    if (!brand) return;
    var adminUrl = resolveAdminUrl();
    var taps = [];
    brand.addEventListener('click', function () {
      var now = Date.now();
      taps.push(now);
      while (taps.length && now - taps[0] > TAP_WINDOW_MS) taps.shift();
      if (taps.length >= TAPS_REQUIRED) {
        taps = [];
        window.location.href = adminUrl;
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

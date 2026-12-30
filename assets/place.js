/* real-info · 장소 상세 보조 동작 (M25 · M27 · M28)
   - M27: 상세로 들어오기 전 목록 화면의 스냅샷(sessionStorage)이 있거나 같은 출처에서 왔으면
     뒤로가기 링크가 history.back() 으로 보던 자리로 돌아간다. 아니면 원래 지역 주소로 이동한다.
   - 근거·출처 목록(장문)은 모바일에서 기본 접힘(<details> 기본 닫힘).
   - 데스크톱(641px 이상)에서는 처음부터 펼쳐 둔다 — 확인일은 접힘과 무관하게 위 섹션에 바로 노출된다.
   - M28: '협찬·광고 제외 후기 N건 보기 ↓' 링크를 누르면 근거 목록을 펼치고 #reviews 로 이동한다.
     주소 해시가 #reviews 면 처음부터 펼쳐 이동한다.
   - M28: 후기 항목 필터 칩(전체·인용·주차·혼밥…)은 DOM의 hidden·aria-pressed·글자만 바꾼다.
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

  function openReviews() {
    details.open = true;
    var target = document.getElementById('reviews');
    if (target && target.scrollIntoView) {
      target.scrollIntoView({ block: 'start' });
    }
  }

  var jump = document.getElementById('reviews-jump');
  if (jump) {
    jump.addEventListener('click', function (ev) {
      ev.preventDefault();
      openReviews();
      try {
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, '', '#reviews');
        }
      } catch (e) { /* noop */ }
    });
  }
  try {
    if (window.location && window.location.hash === '#reviews') openReviews();
  } catch (e) { /* noop */ }

  /* M28: 후기 항목 필터(단일 선택) — data-review-families / data-review-has-quote 로 hidden 토글 */
  var filterBox = details.querySelector ? details.querySelector('.review-filters') : null;
  var list = document.getElementById('review-list');
  if (filterBox && list) {
    var chips = filterBox.querySelectorAll('.review-chip');
    var cards = list.querySelectorAll('.review-card');
    var countEl = document.getElementById('review-count');
    var emptyEl = document.getElementById('review-empty');

    function applyReviewFilter(key, name) {
      var shown = 0;
      for (var i = 0; i < cards.length; i++) {
        var c = cards[i];
        var ok = key === 'all';
        if (key === 'quote') {
          ok = c.getAttribute('data-review-has-quote') === 'true';
        } else if (key !== 'all') {
          var fams = (c.getAttribute('data-review-families') || '').split(' ');
          ok = fams.indexOf(key) !== -1;
        }
        c.hidden = !ok;
        if (ok) shown++;
      }
      if (countEl) {
        countEl.textContent = key === 'all' ? '전체 ' + shown + '건' : name + ' ' + shown + '건';
      }
      if (emptyEl) emptyEl.hidden = shown !== 0;
      for (var j = 0; j < chips.length; j++) {
        var on = chips[j].getAttribute('data-review-filter') === key;
        if (chips[j].classList) {
          chips[j].classList.toggle('is-active', on);
        }
        chips[j].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    }

    for (var k = 0; k < chips.length; k++) {
      (function (chip) {
        chip.addEventListener('click', function () {
          applyReviewFilter(
            chip.getAttribute('data-review-filter') || 'all',
            chip.getAttribute('data-review-name') || ''
          );
        });
      })(chips[k]);
    }
  }
})();

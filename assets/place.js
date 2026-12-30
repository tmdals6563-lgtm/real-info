/* real-info · 장소 상세 보조 동작 (M25 · M27 · M28 · M29)
   - M27: 상세로 들어오기 전 목록 화면의 스냅샷(sessionStorage)이 있거나 같은 출처에서 왔으면
     뒤로가기 링크가 history.back() 으로 보던 자리로 돌아간다. 아니면 원래 지역 주소로 이동한다.
   - 근거·출처 목록(장문)은 모바일에서 기본 접힘(<details> 기본 닫힘).
   - 데스크톱(641px 이상)에서는 처음부터 펼쳐 둔다 — 확인일은 접힘과 무관하게 위 섹션에 바로 노출된다.
   - M28: '협찬·광고 제외 후기 N건 보기 ↓' 링크를 누르면 근거 목록을 펼치고 #reviews 로 이동한다.
     주소 해시가 #reviews 면 처음부터 펼쳐 이동한다.
   - M28: 후기 항목 필터 칩(전체·인용·주차·혼밥…)은 DOM의 hidden·aria-pressed·글자만 바꾼다.
   - M29(P1-4): 후기는 처음 6건만 보이고 "후기 더 보기 (N건 남음)"로 10건씩 더 보여 준다.
     "후기 접기"로 처음 6건으로 되돌리고, "맨 위로"로 #reviews 꼭대로 올라간다. 필터를 바꾸면 다시 첫 6건부터.
   - M29(P1-3): '주소 복사'·'공유' 버튼(히어로 액션바 + 모바일 하단 고정 바) — 클립보드·navigator.share
     (없으면 URL 복사) + 토스트 안내. 외부 SDK 없음.
   - 텍스트를 새로 만들지 않고, HTML 문자열을 주입하지 않는다. */
(function () {
  'use strict';

  var SNAP_KEY = 'realinfo.list.snapshot.v1';
  var REVIEW_INITIAL = 6;
  var REVIEW_STEP = 10;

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

  /* ---------------- M29(P1-3): 토스트 · 주소 복사 · 공유 ---------------- */

  var toastEl = document.getElementById('toast');
  var toastTimer = null;
  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { toastEl.hidden = true; }, 3200);
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function copyText(text, okMessage, failMessage) {
    if (!text) {
      showToast(failMessage || '복사할 내용이 없어요.');
      return;
    }
    var done = function () { showToast(okMessage); };
    var fail = function () {
      if (legacyCopy(text)) showToast(okMessage);
      else showToast(failMessage || '복사하지 못했어요. 길게 눌러 복사해 주세요.');
    };
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(done, fail);
        return;
      }
    } catch (e) { /* noop */ }
    fail();
  }

  function onCopyAddressClick(ev) {
    var btn = ev.currentTarget || ev.target;
    var text = btn ? btn.getAttribute('data-copy-address') : '';
    copyText(text, '주소를 복사했어요', '주소를 복사하지 못했어요.');
  }

  function onShareClick(ev) {
    var btn = ev.currentTarget || ev.target;
    var url = (btn && btn.getAttribute('data-share-url')) || window.location.href;
    var title = (btn && btn.getAttribute('data-share-title')) || document.title;
    var fallback = function () {
      copyText(url, '링크를 복사했어요', '링크를 복사하지 못했어요. 주소창의 주소를 복사해 주세요.');
    };
    if (navigator.share) {
      try {
        navigator.share({ title: title, text: title, url: url }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          fallback();
        });
        return;
      } catch (e) { /* fallback */ }
    }
    fallback();
  }

  Array.prototype.forEach.call(document.querySelectorAll('.copy-address-btn'), function (btn) {
    btn.addEventListener('click', onCopyAddressClick);
  });
  Array.prototype.forEach.call(document.querySelectorAll('.share-btn'), function (btn) {
    btn.addEventListener('click', onShareClick);
  });

  /* ---------------- M28/M29: 근거 펼침 · 후기 필터 · 후기 페이징 ---------------- */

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

  /* M28: 후기 항목 필터(단일 선택) — data-review-families / data-review-has-quote 로 hidden 토글
     M29(P1-4): 필터 결과도 첫 6건부터 페이징("후기 더 보기 (N건 남음)") — 현재 필터와 함께 동작한다. */
  var filterBox = details.querySelector ? details.querySelector('.review-filters') : null;
  var list = document.getElementById('review-list');
  if (filterBox && list) {
    var chips = filterBox.querySelectorAll('.review-chip');
    var cards = list.querySelectorAll('.review-card');
    var countEl = document.getElementById('review-count');
    var emptyEl = document.getElementById('review-empty');
    var moreBtn = document.getElementById('review-more');
    var collapseBtn = document.getElementById('review-collapse');
    var topLink = document.getElementById('review-top');
    var activeKey = 'all';
    var activeName = '전체';
    var reviewLimit = REVIEW_INITIAL;

    function cardMatches(c, key) {
      if (key === 'all') return true;
      if (key === 'quote') return c.getAttribute('data-review-has-quote') === 'true';
      var fams = (c.getAttribute('data-review-families') || '').split(' ');
      return fams.indexOf(key) !== -1;
    }

    function updateReviewPaging() {
      var matched = 0;
      var shown = 0;
      for (var i = 0; i < cards.length; i++) {
        var c = cards[i];
        var ok = cardMatches(c, activeKey);
        if (ok) matched++;
        var visible = ok && shown < reviewLimit;
        c.hidden = !visible;
        if (visible) shown++;
      }
      if (countEl) {
        countEl.textContent = activeKey === 'all' ? '전체 ' + matched + '건' : activeName + ' ' + matched + '건';
      }
      if (emptyEl) emptyEl.hidden = matched !== 0;
      var remaining = matched - shown;
      if (moreBtn) {
        if (remaining > 0) {
          moreBtn.textContent = '후기 더 보기 (' + remaining + '건 남음)';
          moreBtn.hidden = false;
        } else {
          moreBtn.hidden = true;
        }
      }
      if (collapseBtn) {
        collapseBtn.hidden = !(reviewLimit > REVIEW_INITIAL && shown > REVIEW_INITIAL);
      }
      if (topLink) {
        topLink.hidden = matched === 0;
      }
    }

    function applyReviewFilter(key, name) {
      activeKey = key;
      activeName = name || '';
      reviewLimit = REVIEW_INITIAL;
      for (var j = 0; j < chips.length; j++) {
        var on = chips[j].getAttribute('data-review-filter') === key;
        if (chips[j].classList) {
          chips[j].classList.toggle('is-active', on);
        }
        chips[j].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      updateReviewPaging();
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

    if (moreBtn) {
      moreBtn.addEventListener('click', function () {
        reviewLimit += REVIEW_STEP;
        updateReviewPaging();
      });
    }
    if (collapseBtn) {
      collapseBtn.addEventListener('click', function () {
        reviewLimit = REVIEW_INITIAL;
        updateReviewPaging();
        var target = document.getElementById('reviews');
        if (target && target.scrollIntoView) {
          try { target.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { target.scrollIntoView({ block: 'start' }); }
        }
      });
    }
    if (topLink) {
      topLink.addEventListener('click', function (ev) {
        ev.preventDefault();
        var target = document.getElementById('reviews');
        if (target && target.scrollIntoView) {
          try { target.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { target.scrollIntoView({ block: 'start' }); }
        }
        try {
          if (window.history && window.history.replaceState) window.history.replaceState(null, '', '#reviews');
        } catch (e) { /* noop */ }
      });
    }

    updateReviewPaging();
  }
})();
